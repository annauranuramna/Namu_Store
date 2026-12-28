-- 0114: Hapus kolom barang yang tidak dipakai aplikasi (hasil audit silang).
-- Kolom-kolom ini hanya didefinisikan di migrasi awal, tidak direferensikan
-- oleh kode aplikasi, view, fungsi, trigger, maupun tes. Aman dihapus.

alter table public.barang drop column if exists lokasi_default_id;
alter table public.barang drop column if exists pakai_seri;
alter table public.barang drop column if exists pakai_kadaluarsa;
alter table public.barang drop column if exists satuan_beli;
alter table public.barang drop column if exists panjang_cm;
alter table public.barang drop column if exists lebar_cm;
alter table public.barang drop column if exists tinggi_cm;

notify pgrst, 'reload schema';
