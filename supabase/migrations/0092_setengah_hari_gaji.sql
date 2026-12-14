-- 0092: Simpan penanda setengah hari pada absensi dan kurangi gaji untuk setengah hari.
alter table public.absensi_karyawan
  add column if not exists setengah_hari boolean not null default false;

alter table public.biaya_operasional
  add column if not exists hari_setengah int not null default 0;

create or replace function public.catat_absensi_karyawan_banyak(
  p_tanggal date,
  p_baris jsonb
)
returns setof public.absensi_karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item jsonb;
  v_baris record;
  v_nama text;
  v_nama_normal text;
  v_nama_unik text[] := array[]::text[];
  v_status text;
  v_keterangan text;
  v_jam_lembur numeric;
  v_nominal_lembur numeric;
  v_tarif_lembur numeric;
  v_jenis_hari text;
  v_terlambat boolean;
  v_setengah_hari boolean;
  v_jam_masuk time;
  v_jam_keluar time;
  v_karyawan public.karyawan;
  v_baris_valid jsonb := '[]'::jsonb;
  v_hasil public.absensi_karyawan;
  v_jumlah int := 0;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat absensi butuh akun aktif yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal absensi belum diisi.';
  end if;
  if p_baris is null or jsonb_typeof(p_baris) is distinct from 'array' then
    raise exception 'Daftar absensi tidak valid.';
  end if;
  if jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan.';
  end if;

  for v_item in select value from jsonb_array_elements(p_baris)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Baris absensi % tidak terbaca.', v_jumlah;
    end if;
    v_nama := btrim(coalesce(v_item ->> 'nama', ''));
    if v_nama = '' then
      raise exception 'Isi nama karyawan pada baris %.', v_jumlah;
    end if;
    if char_length(v_nama) > 200 then
      raise exception 'Nama karyawan maksimal 200 karakter.';
    end if;

    v_nama_normal := lower(v_nama);
    if v_nama_normal = any(v_nama_unik) then
      raise exception 'Nama karyawan "%" tercatat lebih dari sekali pada tanggal ini.', v_nama;
    end if;
    v_nama_unik := array_append(v_nama_unik, v_nama_normal);

    v_status := v_item ->> 'status';
    if v_status is null or v_status not in ('hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan') then
      raise exception 'Status absensi untuk % tidak dikenal.', v_nama;
    end if;
    v_keterangan := nullif(btrim(coalesce(v_item ->> 'keterangan', '')), '');
    if v_status <> 'hadir' and v_keterangan is null then
      raise exception 'Isi keterangan untuk % yang tidak masuk.', v_nama;
    end if;
    if char_length(coalesce(v_keterangan, '')) > 500 then
      raise exception 'Keterangan absensi maksimal 500 karakter.';
    end if;

    select * into v_karyawan
      from public.karyawan
     where pemilik = auth.uid()
       and jenis in ('bulanan', 'borongan', 'harian', 'campuran')
       and lower(btrim(nama)) = v_nama_normal
     for share;
    if not found then
      raise exception 'Karyawan % tidak ditemukan pada daftar.', v_nama;
    end if;

    begin
      v_jam_lembur := coalesce(nullif(v_item ->> 'jam_lembur', '')::numeric, 0);
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Jam lembur untuk % tidak valid.', v_nama;
    end;
    if v_jam_lembur = 'NaN'::numeric
      or v_jam_lembur < 0
      or v_jam_lembur > 99999999.99
      or round(v_jam_lembur, 2) <> v_jam_lembur
    then
      raise exception 'Jam lembur untuk % harus berupa angka positif dengan maksimal dua angka desimal.', v_nama;
    end if;
    v_tarif_lembur := v_karyawan.tarif_lembur_per_jam;
    if v_jam_lembur > 0 and v_tarif_lembur is null then
      raise exception 'Atur tarif lembur per jam untuk % sebelum mencatat lembur.', v_nama;
    end if;
    v_nominal_lembur := round(v_jam_lembur * coalesce(v_tarif_lembur, 0), 2);
    if v_nominal_lembur > 999999999999.99 then
      raise exception 'Total lembur untuk % melewati batas nominal.', v_nama;
    end if;

    v_jenis_hari := nullif(btrim(coalesce(v_item ->> 'jenis_hari', '')), '');
    if v_jenis_hari is not null and v_jenis_hari not in ('harian', 'borongan') then
      raise exception 'Jenis hari untuk % tidak dikenal.', v_nama;
    end if;
    if v_karyawan.jenis = 'campuran' and v_status = 'hadir' and v_jenis_hari is null then
      raise exception 'Pilih jenis hari (harian/borongan) untuk % yang masuk.', v_nama;
    end if;

    begin
      v_terlambat := coalesce((v_item ->> 'terlambat')::boolean, false);
    exception when invalid_text_representation then
      v_terlambat := false;
    end;
    if v_status <> 'hadir' then
      v_terlambat := false;
    end if;

    begin
      v_setengah_hari := coalesce((v_item ->> 'setengah_hari')::boolean, false);
    exception when invalid_text_representation then
      v_setengah_hari := false;
    end;
    if v_status <> 'hadir' then
      v_setengah_hari := false;
    end if;

    begin
      v_jam_masuk := nullif(btrim(coalesce(v_item ->> 'jam_masuk', '')), '')::time;
    exception when invalid_text_representation then
      v_jam_masuk := null;
    end;
    begin
      v_jam_keluar := nullif(btrim(coalesce(v_item ->> 'jam_keluar', '')), '')::time;
    exception when invalid_text_representation then
      v_jam_keluar := null;
    end;
    if v_status <> 'hadir' then
      v_jam_masuk := null;
      v_jam_keluar := null;
    end if;

    v_baris_valid := v_baris_valid || jsonb_build_array(jsonb_build_object(
      'nama', v_nama,
      'status', v_status,
      'keterangan', v_keterangan,
      'jam_lembur', v_jam_lembur,
      'nominal_lembur', v_nominal_lembur,
      'jenis_hari', v_jenis_hari,
      'terlambat', v_terlambat,
      'setengah_hari', v_setengah_hari,
      'jam_masuk', v_jam_masuk,
      'jam_keluar', v_jam_keluar
    ));
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(v_baris_valid) as x(
      nama text,
      status text,
      keterangan text,
      jam_lembur numeric,
      nominal_lembur numeric,
      jenis_hari text,
      terlambat boolean,
      setengah_hari boolean,
      jam_masuk time,
      jam_keluar time
    )
  loop
    insert into public.absensi_karyawan (
      pemilik,
      nama,
      tanggal,
      status,
      keterangan,
      jam_lembur,
      nominal_lembur,
      jenis_hari,
      terlambat,
      setengah_hari,
      jam_masuk,
      jam_keluar
    )
    values (
      auth.uid(),
      v_baris.nama,
      p_tanggal,
      v_baris.status,
      v_baris.keterangan,
      v_baris.jam_lembur,
      v_baris.nominal_lembur,
      v_baris.jenis_hari,
      coalesce(v_baris.terlambat, false),
      coalesce(v_baris.setengah_hari, false),
      v_baris.jam_masuk,
      v_baris.jam_keluar
    )
    on conflict (pemilik, tanggal, (lower(btrim(nama))))
    do update set
      status = excluded.status,
      keterangan = excluded.keterangan,
      jam_lembur = excluded.jam_lembur,
      nominal_lembur = excluded.nominal_lembur,
      jenis_hari = excluded.jenis_hari,
      terlambat = excluded.terlambat,
      setengah_hari = excluded.setengah_hari,
      jam_masuk = excluded.jam_masuk,
      jam_keluar = excluded.jam_keluar
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

-- Update gaji calculation to reduce pay for half-day attendance.
create or replace function public.catat_gaji_operasional_dengan_absensi_banyak(
  p_tanggal date,
  p_periode_mulai date,
  p_periode_selesai date,
  p_baris jsonb
)
returns setof public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
  v_nama text;
  v_nama_normal text;
  v_nama_unik text[] := array[]::text[];
  v_gaji numeric;
  v_potongan numeric;
  v_dibayar numeric;
  v_hari_tercatat bigint;
  v_hari_tanpa_upah bigint;
  v_hari_setengah bigint;
  v_jam_lembur numeric;
  v_nominal_lembur numeric;
  v_rincian_lembur jsonb;
  v_total_dibayar numeric;
  v_jumlah int := 0;
  v_hasil public.biaya_operasional;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat gaji karyawan butuh akun aktif yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal gaji belum diisi.';
  end if;
  if p_periode_mulai is null or p_periode_selesai is null or p_periode_selesai < p_periode_mulai then
    raise exception 'Periode gaji harus diisi dan tanggal akhir tidak boleh sebelum tanggal awal.';
  end if;
  perform pg_advisory_xact_lock(
    hashtext(auth.uid()::text),
    hashtext(p_periode_mulai::text || ':' || p_periode_selesai::text)
  );
  if p_baris is null or jsonb_typeof(p_baris) is distinct from 'array' then
    raise exception 'Daftar gaji tidak valid.';
  end if;
  if jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan.';
  end if;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(
      nama text,
      gaji_pokok numeric,
      hari_kerja_terjadwal int
    )
  loop
    v_jumlah := v_jumlah + 1;
    v_nama := btrim(coalesce(v_baris.nama, ''));
    if v_nama = '' then
      raise exception 'Isi nama karyawan pada baris %.', v_jumlah;
    end if;
    if char_length(v_nama) > 200 then
      raise exception 'Nama karyawan maksimal 200 karakter.';
    end if;

    v_nama_normal := lower(v_nama);
    if v_nama_normal = any(v_nama_unik) then
      raise exception 'Nama karyawan "%" tercatat lebih dari sekali.', v_nama;
    end if;
    v_nama_unik := array_append(v_nama_unik, v_nama_normal);
    if exists (
      select 1
        from public.biaya_operasional
       where pemilik = auth.uid()
         and jenis = 'gaji_karyawan'
         and lower(btrim(keterangan)) = v_nama_normal
         and periode_gaji_mulai = p_periode_mulai
         and periode_gaji_selesai = p_periode_selesai
    ) then
      raise exception 'Gaji % untuk periode ini sudah tercatat.', v_nama;
    end if;

    v_gaji := v_baris.gaji_pokok;
    if v_gaji is null or v_gaji <= 0 or v_gaji = 'NaN'::numeric or v_gaji > 999999999999.99 then
      raise exception 'Gaji bulanan untuk % harus lebih dari nol.', v_nama;
    end if;
    if v_baris.hari_kerja_terjadwal is null or v_baris.hari_kerja_terjadwal <= 0 then
      raise exception 'Hari kerja terjadwal untuk % harus lebih dari nol.', v_nama;
    end if;

    select count(*) filter (where status <> 'tidak_dijadwalkan'),
           count(*) filter (where status = 'tanpa_upah'),
           count(*) filter (where status = 'hadir' and setengah_hari = true)
      into v_hari_tercatat, v_hari_tanpa_upah, v_hari_setengah
      from public.absensi_karyawan
     where pemilik = auth.uid()
       and lower(btrim(nama)) = v_nama_normal
       and tanggal between p_periode_mulai and p_periode_selesai;
    if v_hari_tercatat <> v_baris.hari_kerja_terjadwal then
      raise exception 'Absensi % hari untuk % tidak cocok dengan % hari kerja terjadwal.',
        v_hari_tercatat, v_nama, v_baris.hari_kerja_terjadwal;
    end if;

    v_potongan := round(
      (v_gaji * v_hari_tanpa_upah / v_baris.hari_kerja_terjadwal)
      + (v_gaji * v_hari_setengah * 0.5 / v_baris.hari_kerja_terjadwal),
      2
    );
    v_dibayar := round(v_gaji - v_potongan, 2);
    if v_dibayar <= 0 then
      raise exception 'Gaji % setelah potongan harus lebih dari nol.', v_nama;
    end if;

    select coalesce(sum(jam_lembur), 0),
           coalesce(sum(nominal_lembur), 0),
           coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'tanggal', tanggal,
                 'jam_lembur', jam_lembur,
                 'nominal_lembur', nominal_lembur
               )
               order by tanggal
             ) filter (where jam_lembur > 0),
             '[]'::jsonb
           )
      into v_jam_lembur, v_nominal_lembur, v_rincian_lembur
      from public.absensi_karyawan
     where pemilik = auth.uid()
       and lower(btrim(nama)) = v_nama_normal
       and tanggal between p_periode_mulai and p_periode_selesai;
    if v_jam_lembur > 99999999.99 or v_nominal_lembur > 999999999999.99 then
      raise exception 'Total lembur untuk % melewati batas nominal.', v_nama;
    end if;
    v_total_dibayar := round(v_dibayar + v_nominal_lembur, 2);
    if v_total_dibayar > 999999999999.99 then
      raise exception 'Total gaji termasuk lembur untuk % melewati batas nominal.', v_nama;
    end if;
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(
      nama text,
      gaji_pokok numeric,
      hari_kerja_terjadwal int
    )
  loop
    v_nama := btrim(v_baris.nama);
    v_nama_normal := lower(v_nama);
    v_gaji := v_baris.gaji_pokok;
    select count(*) filter (where status = 'tanpa_upah'),
           count(*) filter (where status = 'hadir' and setengah_hari = true)
      into v_hari_tanpa_upah, v_hari_setengah
      from public.absensi_karyawan
     where pemilik = auth.uid()
       and lower(btrim(nama)) = v_nama_normal
       and tanggal between p_periode_mulai and p_periode_selesai;
    v_potongan := round(
      (v_gaji * v_hari_tanpa_upah / v_baris.hari_kerja_terjadwal)
      + (v_gaji * v_hari_setengah * 0.5 / v_baris.hari_kerja_terjadwal),
      2
    );
    v_dibayar := round(v_gaji - v_potongan, 2);

    select coalesce(sum(jam_lembur), 0),
           coalesce(sum(nominal_lembur), 0),
           coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'tanggal', tanggal,
                 'jam_lembur', jam_lembur,
                 'nominal_lembur', nominal_lembur
               )
               order by tanggal
             ) filter (where jam_lembur > 0),
             '[]'::jsonb
           )
      into v_jam_lembur, v_nominal_lembur, v_rincian_lembur
      from public.absensi_karyawan
     where pemilik = auth.uid()
       and lower(btrim(nama)) = v_nama_normal
       and tanggal between p_periode_mulai and p_periode_selesai;
    v_total_dibayar := round(v_dibayar + v_nominal_lembur, 2);

    insert into public.biaya_operasional (
      pemilik,
      jenis,
      keterangan,
      tanggal,
      nilai,
      periode_gaji_mulai,
      periode_gaji_selesai,
      hari_kerja_terjadwal,
      hari_tanpa_upah,
      hari_setengah,
      jam_lembur,
      nominal_lembur,
      rincian_lembur
    )
    values (
      auth.uid(),
      'gaji_karyawan',
      v_nama,
      p_tanggal,
      v_total_dibayar,
      p_periode_mulai,
      p_periode_selesai,
      v_baris.hari_kerja_terjadwal,
      v_hari_tanpa_upah::int,
      v_hari_setengah::int,
      v_jam_lembur,
      v_nominal_lembur,
      v_rincian_lembur
    )
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
