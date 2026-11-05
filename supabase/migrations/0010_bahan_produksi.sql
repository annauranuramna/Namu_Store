-- 0010_bahan_produksi.sql
-- Satu layar input untuk client: daftar bahan produksi.
-- Kategori disimpan sebagai teks bebas, bukan tabel terpisah, supaya user bisa bikin
-- kategori baru langsung dari form tanpa harus mengelola master dulu.

create table public.bahan (
  id uuid primary key default gen_random_uuid(),
  kategori text not null,
  nama text not null,
  kode text not null,
  harga numeric(14, 2) not null default 0 check (harga >= 0),
  kuantitas numeric(14, 3) not null default 0 check (kuantitas >= 0),
  dibuat_pada timestamptz not null default now(),
  constraint bahan_kode_unik unique (kode),
  constraint bahan_kategori_ada check (kategori <> ''),
  constraint bahan_nama_ada check (nama <> '')
);

create index bahan_kategori_idx on public.bahan (kategori);

grant select, insert, update, delete on public.bahan to authenticated;

alter table public.bahan enable row level security;

-- Semua akun yang login boleh melihat dan mengisi daftar ini.
create policy baca_bahan on public.bahan for select to authenticated using (true);
create policy tambah_bahan on public.bahan for insert to authenticated with check (true);
create policy ubah_bahan on public.bahan for update to authenticated using (true) with check (true);
create policy hapus_bahan on public.bahan for delete to authenticated using (true);
