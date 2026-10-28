-- 0003: kolom tambahan untuk form input barang, diambil dari kolom berisi
-- pada export "Barang & Jasa". Harga jual dan minimum beli ikut di barang_harga
-- supaya hanya admin yang bisa membaca (RLS barang_harga sudah admin-only).

alter table public.barang_harga
  add column if not exists harga_jual numeric(14, 2) not null default 0 check (harga_jual >= 0),
  add column if not exists minimum_beli numeric(14, 3) not null default 1 check (minimum_beli > 0);

comment on column public.barang_harga.harga_jual is 'Harga jual default untuk satu satuan pokok.';
comment on column public.barang_harga.minimum_beli is 'Jumlah minimal saat membeli dari pemasok.';

-- Tujuh kategori yang benar-benar dipakai di file Excel.
insert into public.kategori (nama)
values ('Alas kue'), ('Alat paking'), ('Celengan'), ('Fashion'), ('Kemerdekaan'), ('Lain-Lain'), ('Miniatur')
on conflict do nothing;
