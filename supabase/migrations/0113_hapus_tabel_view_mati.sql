-- 0113: Hapus tabel dan view mati yang tidak dipakai aplikasi.
-- View dihapus lebih dulu karena masih membaca tabel lama lewat join.

drop view if exists public.v_biaya_produk;
drop view if exists public.v_resep_bahan;
drop view if exists public.v_stok_gudang;
drop view if exists public.v_stok_lokasi;

-- kolom kategori_id hanya menunjuk tabel kategori yang akan dihapus.
alter table public.barang drop constraint if exists barang_kategori_id_fkey;
alter table public.barang drop column if exists kategori_id;

drop table if exists public.barang_harga;
drop table if exists public.barang_satuan;
drop table if exists public.barang_pengganti;
drop table if exists public.kategori;

notify pgrst, 'reload schema';
