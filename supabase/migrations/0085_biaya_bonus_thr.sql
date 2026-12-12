-- 0085: Tambah kategori biaya 'bonus_karyawan' dan 'thr_karyawan'.
alter table public.biaya_operasional
  drop constraint if exists biaya_operasional_jenis_check,
  drop constraint if exists biaya_operasional_keterangan_wajib;

-- Nama constraint asli dari 0063 tidak punya nama eksplisit untuk jenis; hapus constraint check generik.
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
    'sewa', 'internet', 'transportasi', 'bonus_karyawan', 'thr_karyawan'
  ));

alter table public.biaya_operasional
  add constraint biaya_operasional_keterangan_wajib check (
    jenis not in ('lainnya', 'gaji_karyawan', 'bonus_karyawan', 'thr_karyawan', 'alat_produksi') or btrim(keterangan) <> ''
  );

notify pgrst, 'reload schema';
