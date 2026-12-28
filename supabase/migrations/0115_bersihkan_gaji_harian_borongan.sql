-- 0115: Bersihkan gaji_harian yang tersisa pada karyawan borongan.
-- Karyawan borongan dibayar per barang (karyawan_borongan_harga), gaji_harian
-- tidak dipakai. Nilai lama (misal dari saat jenisnya harian) bisa membuat
-- tampilan "Gaji harian" muncul di detail karyawan borongan.

update public.karyawan
set gaji_harian = null
where jenis = 'borongan'
  and gaji_harian is not null;

notify pgrst, 'reload schema';
