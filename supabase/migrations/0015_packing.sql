-- 0015_packing.sql
-- Bahan packing dipisah dari Daftar Bahan.
--
-- Daftar Bahan isi komposisi: body, tutup, triplek, stiker — bahan yang HILANG saat barang
-- dibuat. Bahan packing isi bekal kirim: dus, lakban, bubble, stiker label — bahan yang
-- dipakai saat barang berangkat dan hampir pasti tidak kembali. Menyimpan keduanya di satu
-- tabel membuat wizard komposisi bisa salah pilih dus, dan angka rejeck bahan jadi kacau.
--
-- Kolomnya sengaja lebih sedikit daripada bahan: bahan packing tidak dihitung per biji dan
-- tidak masuk komposisi, jadi cara_hitung / produk_per_kemasan / isi_per_kemasan tidak
-- dibuat di sini supaya tidak ada dua kolom yang artinya sama di dua tempat.

create table public.kategori_packing (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  dibuat_pada timestamptz not null default now(),
  constraint kategori_packing_nama_ada check (nama <> '')
);

create unique index kategori_packing_nama_unik on public.kategori_packing (lower(nama));

create table public.packing (
  id uuid primary key default gen_random_uuid(),
  kategori text not null,
  nama text not null,
  kode text not null,
  satuan text not null default '',
  harga numeric(14, 2) not null default 0 check (harga >= 0),
  kuantitas numeric(14, 3) not null default 0 check (kuantitas >= 0),
  dibuat_pada timestamptz not null default now(),
  constraint packing_kode_unik unique (kode),
  constraint packing_kategori_ada check (kategori <> ''),
  constraint packing_nama_ada check (nama <> '')
);

create index packing_kategori_idx on public.packing (kategori);

grant select, insert, update, delete on public.kategori_packing to authenticated;
grant select, insert, update, delete on public.packing to authenticated;

alter table public.kategori_packing enable row level security;
alter table public.packing enable row level security;

create policy baca_kategori_packing on public.kategori_packing for select to authenticated using (true);
create policy tambah_kategori_packing on public.kategori_packing for insert to authenticated with check (true);
create policy ubah_kategori_packing on public.kategori_packing for update to authenticated using (true) with check (true);
create policy hapus_kategori_packing on public.kategori_packing for delete to authenticated using (true);

create policy baca_packing on public.packing for select to authenticated using (true);
create policy tambah_packing on public.packing for insert to authenticated with check (true);
create policy ubah_packing on public.packing for update to authenticated using (true) with check (true);
create policy hapus_packing on public.packing for delete to authenticated using (true);

-- Pindahkan isi kategori 'Kemasan' dari bahan ke packing. Kode dan namanya ikut dibawa agar
-- catatan lama yang menyebut namanya masih bisa dicocokkan oleh user.
do $$
begin
  if exists (
    select 1
      from public.bahan b
      join public.rejeck_bahan r on r.bahan_id = b.id
     where lower(b.kategori) = 'kemasan'
  ) then
    raise exception 'Bahan kategori Kemasan masih dipakai catatan rejeck. Hapus catatan rejeck bahan kemasan itu dulu, lalu jalankan migrasi ini lagi.';
  end if;

  if exists (
    select 1
      from public.bahan b
      join public.return_bagian r on r.bahan_id = b.id
     where lower(b.kategori) = 'kemasan'
  ) then
    raise exception 'Bahan kategori Kemasan masih dipakai catatan return. Hapus catatan return itu dulu, lalu jalankan migrasi ini lagi.';
  end if;

  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas, dibuat_pada)
  select b.id, b.kategori, b.nama, b.kode, b.satuan, b.harga, b.kuantitas, b.dibuat_pada
    from public.bahan b
   where lower(b.kategori) = 'kemasan';

  insert into public.kategori_packing (nama)
  select distinct p.kategori
    from public.packing p
   where lower(p.kategori) not in (select lower(k.nama) from public.kategori_packing k);

  delete from public.bahan where lower(kategori) = 'kemasan';
  delete from public.kategori_bahan where lower(nama) = 'kemasan';
end;
$$;
