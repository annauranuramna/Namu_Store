alter table public.karyawan
  add column tarif_lembur_per_jam numeric(14, 2),
  add constraint karyawan_tarif_lembur_valid check (
    (
      jenis = 'bulanan'
      and (
        tarif_lembur_per_jam is null
        or (
          tarif_lembur_per_jam > 0
          and tarif_lembur_per_jam <> 'NaN'::numeric
          and tarif_lembur_per_jam <= 999999999999.99
        )
      )
    )
    or (jenis = 'borongan' and tarif_lembur_per_jam is null)
  );

alter table public.absensi_karyawan
  add column keterangan text;

create or replace function public.simpan_karyawan_dengan_tarif_lembur(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric,
  p_hari_kerja_terjadwal int,
  p_tarif_lembur_per_jam numeric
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
  if p_jenis = 'bulanan' and (
    p_tarif_lembur_per_jam is null
    or p_tarif_lembur_per_jam <= 0
    or p_tarif_lembur_per_jam = 'NaN'::numeric
    or p_tarif_lembur_per_jam > 999999999999.99
  ) then
    raise exception 'Tarif lembur per jam harus lebih dari nol.';
  end if;
  if p_jenis = 'borongan' and p_tarif_lembur_per_jam is not null then
    raise exception 'Tarif lembur per jam tidak berlaku untuk karyawan Borongan.';
  end if;

  v_hasil := public.simpan_karyawan(
    p_id, p_nama, p_jenis, p_gaji_bulanan, p_hari_kerja_terjadwal
  );
  update public.karyawan
     set tarif_lembur_per_jam = p_tarif_lembur_per_jam
   where id = v_hasil.id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_karyawan_dengan_tarif_lembur(uuid, text, text, numeric, int, numeric)
  from public, anon;
grant execute on function public.simpan_karyawan_dengan_tarif_lembur(uuid, text, text, numeric, int, numeric)
  to authenticated;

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
       and jenis = 'bulanan'
       and lower(btrim(nama)) = v_nama_normal
     for share;
    if not found then
      raise exception 'Karyawan Bulanan % tidak ditemukan pada daftar.', v_nama;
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

    v_baris_valid := v_baris_valid || jsonb_build_array(jsonb_build_object(
      'nama', v_nama,
      'status', v_status,
      'keterangan', v_keterangan,
      'jam_lembur', v_jam_lembur,
      'nominal_lembur', v_nominal_lembur
    ));
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(v_baris_valid) as x(
      nama text,
      status text,
      keterangan text,
      jam_lembur numeric,
      nominal_lembur numeric
    )
  loop
    insert into public.absensi_karyawan (
      pemilik,
      nama,
      tanggal,
      status,
      keterangan,
      jam_lembur,
      nominal_lembur
    )
    values (
      auth.uid(),
      v_baris.nama,
      p_tanggal,
      v_baris.status,
      v_baris.keterangan,
      v_baris.jam_lembur,
      v_baris.nominal_lembur
    )
    on conflict (pemilik, tanggal, (lower(btrim(nama))))
    do update set
      status = excluded.status,
      keterangan = excluded.keterangan,
      jam_lembur = excluded.jam_lembur,
      nominal_lembur = excluded.nominal_lembur
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

revoke all on function public.catat_absensi_karyawan_banyak(date, jsonb) from public, anon;
grant execute on function public.catat_absensi_karyawan_banyak(date, jsonb) to authenticated;

notify pgrst, 'reload schema';
