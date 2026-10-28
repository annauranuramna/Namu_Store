-- 0004: kolom form input barang yang belum ada di database.
-- Satuan beli cukup di barang karena bukan data uang. Empat kode akun ikut
-- di barang_harga supaya hanya admin yang bisa membaca dan mengubahnya.

alter table public.barang
  add column if not exists satuan_beli text not null default '';

comment on column public.barang.satuan_beli is 'Satuan saat membeli dari pemasok; kosong berarti sama dengan satuan pokok.';

alter table public.barang_harga
  add column if not exists akun_persediaan text not null default '',
  add column if not exists akun_beban_pokok_penjualan text not null default '',
  add column if not exists akun_retur_penjualan text not null default '',
  add column if not exists akun_retur_pembelian text not null default '';

comment on column public.barang_harga.akun_persediaan is 'Kode akun persediaan barang ini.';
comment on column public.barang_harga.akun_beban_pokok_penjualan is 'Kode akun beban pokok penjualan barang ini.';
comment on column public.barang_harga.akun_retur_penjualan is 'Kode akun retur penjualan barang ini.';
comment on column public.barang_harga.akun_retur_pembelian is 'Kode akun retur pembelian barang ini.';
