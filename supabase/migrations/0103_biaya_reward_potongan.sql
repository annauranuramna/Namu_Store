-- 0103: Tambah kategori biaya 'reward_masa_kerja', 'tunjangan_divisi', 'reward_kinerja', 'potongan_karyawan'.
alter table public.biaya_operasional
  drop constraint if exists biaya_operasional_jenis_check,
  drop constraint if exists biaya_operasional_keterangan_wajib;

do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    where t.relname = 'biaya_operasional'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%jenis in%'
  loop
    execute format('alter table public.biaya_operasional drop constraint if exists %I', r.conname);
  end loop;
end $$;

alter table public.biaya_operasional
  add constraint biaya_operasional_jenis_check check (jenis in (
    'gaji_karyawan', 'listrik', 'kuota_wifi', 'marketing_iklan', 'infaq_sedekah',
    'kendaraan', 'mesin_cetak', 'ongkir_bongkar', 'gaji_borongan',
    'uang_jalan_luar_kota', 'bangunan', 'admin_bank', 'lainnya', 'alat_produksi',
    'sewa', 'internet', 'transportasi', 'bonus_karyawan', 'thr_karyawan',
    'gaji_harian', 'reward_masa_kerja', 'tunjangan_divisi', 'reward_kinerja',
    'potongan_karyawan'
  ));

alter table public.biaya_operasional
  add constraint biaya_operasional_keterangan_wajib check (
    jenis not in ('lainnya', 'gaji_karyawan', 'bonus_karyawan', 'thr_karyawan',
      'reward_masa_kerja', 'tunjangan_divisi', 'reward_kinerja',
      'potongan_karyawan', 'alat_produksi') or btrim(keterangan) <> ''
  );

-- Perbarui fungsi catat_biaya_operasional agar mengenali jenis baru.
create or replace function public.catat_biaya_operasional(
  p_jenis text,
  p_keterangan text default '',
  p_tanggal date default current_date,
  p_nilai numeric default 0
)
returns public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_keterangan text := btrim(coalesce(p_keterangan, ''));
  v_nilai numeric := round(coalesce(p_nilai, 0), 2);
  v_hasil public.biaya_operasional;
begin
  if v_uid is null or fun.peran_saya() is null then
    raise exception 'Mencatat biaya operasional butuh akun aktif yang login.';
  end if;
  if p_jenis not in (
    'gaji_karyawan', 'listrik', 'kuota_wifi', 'marketing_iklan', 'infaq_sedekah',
    'kendaraan', 'mesin_cetak', 'ongkir_bongkar', 'gaji_borongan',
    'uang_jalan_luar_kota', 'bangunan', 'admin_bank', 'lainnya', 'alat_produksi',
    'sewa', 'internet', 'transportasi', 'bonus_karyawan', 'thr_karyawan',
    'gaji_harian', 'reward_masa_kerja', 'tunjangan_divisi', 'reward_kinerja',
    'potongan_karyawan'
  ) then
    raise exception 'Jenis biaya operasional tidak dikenal.';
  end if;
  if char_length(v_keterangan) > 200 then
    raise exception 'Keterangan biaya maksimal 200 karakter.';
  end if;
  if p_jenis = 'lainnya' and v_keterangan = '' then
    raise exception 'Isi keterangan untuk jenis biaya Lainnya.';
  end if;
  if p_jenis in ('gaji_karyawan', 'bonus_karyawan', 'thr_karyawan',
      'reward_masa_kerja', 'tunjangan_divisi', 'reward_kinerja',
      'potongan_karyawan', 'alat_produksi') and v_keterangan = '' then
    raise exception 'Nama atau keterangan wajib diisi untuk jenis biaya ini.';
  end if;
  if v_nilai <= 0 or v_nilai = 'NaN'::numeric then
    raise exception 'Nominal biaya harus lebih dari nol.';
  end if;

  insert into public.biaya_operasional (pemilik, jenis, keterangan, tanggal, nilai)
  values (v_uid, p_jenis, v_keterangan, coalesce(p_tanggal, current_date), v_nilai)
  returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.catat_biaya_operasional(text, text, date, numeric) from public, anon;
grant execute on function public.catat_biaya_operasional(text, text, date, numeric) to authenticated;

notify pgrst, 'reload schema';