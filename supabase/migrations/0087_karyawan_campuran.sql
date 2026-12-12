-- 0087: Karyawan campuran (harapan/borongan per hari) + jenis hari di absensi.
alter table public.karyawan
  drop constraint if exists karyawan_jenis_check;

alter table public.karyawan
  add constraint karyawan_jenis_check check (jenis in ('bulanan', 'borongan', 'harian', 'campuran'));

alter table public.absensi_karyawan
  add column if not exists jenis_hari text check (jenis_hari is null or jenis_hari in ('harian', 'borongan'));

-- Perbarui simpan_karyawan agar menerima 'campuran'.
create or replace function public.simpan_karyawan(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric default null,
  p_hari_kerja_terjadwal int default null,
  p_nik text default null,
  p_no_rekening text default null,
  p_nama_bank text default null,
  p_atas_nama_rekening text default null,
  p_foto_ktp text default null,
  p_npwp text default null,
  p_bpjs text default null,
  p_divisi text default null,
  p_gaji_harian numeric default null,
  p_is_supir boolean default false,
  p_uang_makan numeric default null
)
returns public.karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text := btrim(coalesce(p_nama, ''));
  v_lama public.karyawan;
  v_hasil public.karyawan;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan karyawan butuh akun aktif yang login.';
  end if;
  if v_nama = '' or char_length(v_nama) > 200 then
    raise exception 'Nama karyawan harus diisi dan maksimal 200 karakter.';
  end if;
  if p_jenis not in ('bulanan', 'borongan', 'harian', 'campuran') then
    raise exception 'Jenis pembayaran karyawan tidak dikenal.';
  end if;
  if p_jenis = 'bulanan' and (
    p_gaji_bulanan is null
    or p_gaji_bulanan <= 0
    or p_gaji_bulanan = 'NaN'::numeric
    or p_gaji_bulanan > 999999999999.99
    or p_hari_kerja_terjadwal is null
    or p_hari_kerja_terjadwal <= 0
  ) then
    raise exception 'Gaji bulanan dan hari kerja terjadwal harus lebih dari nol.';
  end if;
  if p_jenis in ('borongan', 'harian', 'campuran') and (p_gaji_bulanan is not null or p_hari_kerja_terjadwal is not null) then
    raise exception 'Rincian gaji bulanan tidak berlaku untuk karyawan borongan, harian, atau campuran.';
  end if;
  if p_gaji_harian is not null and (p_gaji_harian <= 0 or p_gaji_harian > 999999999999.99) then
    raise exception 'Gaji harian harus lebih dari nol.';
  end if;
  if p_uang_makan is not null and (p_uang_makan < 0 or p_uang_makan > 999999999999.99) then
    raise exception 'Uang makan tidak valid.';
  end if;

  if p_id is null then
    insert into public.karyawan (
      pemilik, nama, jenis, gaji_bulanan, hari_kerja_terjadwal,
      nik, no_rekening, nama_bank, atas_nama_rekening, foto_ktp, npwp, bpjs,
      divisi, gaji_harian, is_supir, uang_makan
    )
    values (
      auth.uid(),
      v_nama,
      p_jenis,
      case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
      case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end,
      nullif(btrim(coalesce(p_nik, '')), ''),
      nullif(btrim(coalesce(p_no_rekening, '')), ''),
      nullif(btrim(coalesce(p_nama_bank, '')), ''),
      nullif(btrim(coalesce(p_atas_nama_rekening, '')), ''),
      nullif(p_foto_ktp, ''),
      nullif(btrim(coalesce(p_npwp, '')), ''),
      nullif(btrim(coalesce(p_bpjs, '')), ''),
      nullif(btrim(coalesce(p_divisi, '')), ''),
      p_gaji_harian,
      coalesce(p_is_supir, false),
      p_uang_makan
    )
    returning * into v_hasil;
    return v_hasil;
  end if;

  select * into v_lama
    from public.karyawan
   where id = p_id and pemilik = auth.uid()
   for update;
  if not found then
    raise exception 'Karyawan tidak ditemukan pada akun ini.';
  end if;

  if lower(btrim(v_lama.nama)) <> lower(v_nama) then
    update public.absensi_karyawan
       set nama = v_nama
     where pemilik = auth.uid()
       and lower(btrim(nama)) = lower(btrim(v_lama.nama));
    update public.biaya_operasional
       set keterangan = v_nama
     where pemilik = auth.uid()
       and jenis = 'gaji_karyawan'
       and lower(btrim(keterangan)) = lower(btrim(v_lama.nama));
  end if;

  update public.karyawan
     set nama = v_nama,
         jenis = p_jenis,
         gaji_bulanan = case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
         hari_kerja_terjadwal = case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end,
         nik = coalesce(nullif(btrim(coalesce(p_nik, '')), ''), nik),
         no_rekening = coalesce(nullif(btrim(coalesce(p_no_rekening, '')), ''), no_rekening),
         nama_bank = coalesce(nullif(btrim(coalesce(p_nama_bank, '')), ''), nama_bank),
         atas_nama_rekening = coalesce(nullif(btrim(coalesce(p_atas_nama_rekening, '')), ''), atas_nama_rekening),
         foto_ktp = coalesce(nullif(p_foto_ktp, ''), foto_ktp),
         npwp = coalesce(nullif(btrim(coalesce(p_npwp, '')), ''), npwp),
         bpjs = coalesce(nullif(btrim(coalesce(p_bpjs, '')), ''), bpjs),
         divisi = coalesce(nullif(btrim(coalesce(p_divisi, '')), ''), divisi),
         gaji_harian = coalesce(p_gaji_harian, gaji_harian),
         is_supir = coalesce(p_is_supir, is_supir),
         uang_makan = coalesce(p_uang_makan, uang_makan)
   where id = p_id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

-- Perbarui simpan_karyawan_dengan_tarif_lembur untuk campuran (tarif opsional).
create or replace function public.simpan_karyawan_dengan_tarif_lembur(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric default null,
  p_hari_kerja_terjadwal int default null,
  p_tarif_lembur_per_jam numeric default null,
  p_nik text default null,
  p_no_rekening text default null,
  p_nama_bank text default null,
  p_atas_nama_rekening text default null,
  p_foto_ktp text default null,
  p_npwp text default null,
  p_bpjs text default null,
  p_divisi text default null,
  p_gaji_harian numeric default null,
  p_is_supir boolean default false,
  p_uang_makan numeric default null
)
returns public.karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_hasil public.karyawan;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan karyawan butuh akun aktif yang login.';
  end if;
  if p_jenis = 'bulanan' and p_tarif_lembur_per_jam is not null and (
    p_tarif_lembur_per_jam <= 0
    or p_tarif_lembur_per_jam = 'NaN'::numeric
    or p_tarif_lembur_per_jam > 999999999999.99
  ) then
    raise exception 'Tarif lembur per jam harus lebih dari nol.';
  end if;

  v_hasil := public.simpan_karyawan(
    p_id, p_nama, p_jenis, p_gaji_bulanan, p_hari_kerja_terjadwal,
    p_nik, p_no_rekening, p_nama_bank, p_atas_nama_rekening, p_foto_ktp, p_npwp, p_bpjs,
    p_divisi, p_gaji_harian, p_is_supir, p_uang_makan
  );
  update public.karyawan
     set tarif_lembur_per_jam = p_tarif_lembur_per_jam
   where id = v_hasil.id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

-- Perbarui catat_absensi_karyawan_banyak agar menerima 'campuran' dan jenis_hari.
-- (Buat ulang fungsi dengan kolom jenis_hari opsional.)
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
       and jenis in ('bulanan', 'campuran')
       and lower(btrim(nama)) = v_nama_normal
     for share;
    if not found then
      raise exception 'Karyawan Bulanan/Campuran % tidak ditemukan pada daftar.', v_nama;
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

    v_baris_valid := v_baris_valid || jsonb_build_array(jsonb_build_object(
      'nama', v_nama,
      'status', v_status,
      'keterangan', v_keterangan,
      'jam_lembur', v_jam_lembur,
      'nominal_lembur', v_nominal_lembur,
      'jenis_hari', v_jenis_hari
    ));
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(v_baris_valid) as x(
      nama text,
      status text,
      keterangan text,
      jam_lembur numeric,
      nominal_lembur numeric,
      jenis_hari text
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
      jenis_hari
    )
    values (
      auth.uid(),
      v_baris.nama,
      p_tanggal,
      v_baris.status,
      v_baris.keterangan,
      v_baris.jam_lembur,
      v_baris.nominal_lembur,
      v_baris.jenis_hari
    )
    on conflict (pemilik, tanggal, (lower(btrim(nama))))
    do update set
      status = excluded.status,
      keterangan = excluded.keterangan,
      jam_lembur = excluded.jam_lembur,
      nominal_lembur = excluded.nominal_lembur,
      jenis_hari = excluded.jenis_hari
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

revoke all on function public.simpan_karyawan(uuid, text, text, numeric, int, text, text, text, text, text, text, text, text, numeric, boolean, numeric) from public, anon;
grant execute on function public.simpan_karyawan(uuid, text, text, numeric, int, text, text, text, text, text, text, text, text, numeric, boolean, numeric) to authenticated;

revoke all on function public.simpan_karyawan_dengan_tarif_lembur(uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text, text, numeric, boolean, numeric) from public, anon;
grant execute on function public.simpan_karyawan_dengan_tarif_lembur(uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text, text, numeric, boolean, numeric) to authenticated;

notify pgrst, 'reload schema';
