-- 0011_kategori_bahan.sql
-- Kategori untuk layar Daftar Bahan sekarang dipilih dari daftar, bukan diketik bebas.
-- Nama tetap disalin ke bahan.kategori supaya riwayat tidak ikut berubah kalau suatu saat
-- nama kategorinya diperbaiki.

create table public.kategori_bahan (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  dibuat_pada timestamptz not null default now(),
  constraint kategori_bahan_nama_ada check (nama <> '')
);

create unique index kategori_bahan_nama_unik on public.kategori_bahan (lower(nama));

-- Kategori yang sudah terlanjur dipakai bahan lama ikut dipindahkan ke daftar baru.
insert into public.kategori_bahan (nama)
select distinct b.kategori
  from public.bahan b
 where lower(b.kategori) not in (select lower(k.nama) from public.kategori_bahan k);

grant select, insert, update, delete on public.kategori_bahan to authenticated;

alter table public.kategori_bahan enable row level security;

create policy baca_kategori_bahan on public.kategori_bahan for select to authenticated using (true);
create policy tambah_kategori_bahan on public.kategori_bahan for insert to authenticated with check (true);
create policy ubah_kategori_bahan on public.kategori_bahan for update to authenticated using (true) with check (true);
create policy hapus_kategori_bahan on public.kategori_bahan for delete to authenticated using (true);
