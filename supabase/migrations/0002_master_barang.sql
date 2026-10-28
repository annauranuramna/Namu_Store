-- 0002: melengkapi master barang dengan kolom dari export "Barang & Jasa" milik user.
-- Semua perubahan bersifat menambah; data yang sudah ada tidak diubah.

create type public.barang_jenis as enum ('barang', 'jasa');

create table public.kategori (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  urutan integer not null default 0,
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now()
);
create unique index kategori_nama_unik on public.kategori (lower(nama));

alter table public.barang
  add column kategori_id uuid references public.kategori (id) on delete set null,
  add column jenis public.barang_jenis not null default 'barang',
  add column merek text not null default '',
  add column panjang_cm numeric(8, 2) check (panjang_cm is null or panjang_cm > 0),
  add column lebar_cm numeric(8, 2) check (lebar_cm is null or lebar_cm > 0),
  add column tinggi_cm numeric(8, 2) check (tinggi_cm is null or tinggi_cm > 0),
  add column stok_min numeric(14, 3) not null default 0 check (stok_min >= 0),
  add column pakai_seri boolean not null default false,
  add column pakai_kadaluarsa boolean not null default false;

create index barang_kategori_idx on public.barang (kategori_id);

-- Satuan pokok = barang.satuan (rasio 1). 1 dus isi 12 pcs disimpan sebagai rasio 12.
create table public.barang_satuan (
  barang_id uuid not null references public.barang (id) on delete cascade,
  urutan smallint not null check (urutan between 2 and 5),
  satuan text not null,
  rasio numeric(14, 3) not null check (rasio > 0),
  primary key (barang_id, urutan),
  constraint barang_satuan_nama_unik unique (barang_id, satuan)
);

create table public.barang_pengganti (
  barang_id uuid not null references public.barang (id) on delete cascade,
  pengganti_id uuid not null references public.barang (id) on delete cascade,
  primary key (barang_id, pengganti_id),
  constraint barang_pengganti_bukan_diri check (barang_id <> pengganti_id)
);

-- Jumlah mutasi selalu satuan pokok; dua kolom ini menyimpan cara staff mengetiknya
-- (misal jumlah 36 pcs dengan satuan_pakai 'dus' dan rasio_pakai 12 berarti 3 dus).
alter table public.mutasi
  add column satuan_pakai text,
  add column rasio_pakai numeric(14, 3) check (rasio_pakai is null or rasio_pakai > 0);

-- Barang jasa tidak punya stok, jadi tidak boleh muncul di buku mutasi.
create function fun.bukan_jasa() returns trigger
language plpgsql set search_path = public, fun as $$
begin
  if exists (select 1 from public.barang b where b.id = new.barang_id and b.jenis = 'jasa') then
    raise exception 'Barang jasa tidak punya stok, jadi tidak bisa dicatat sebagai mutasi'
      using hint = 'Ubah dulu jenis barangnya jadi "barang" kalau memang punya stok.';
  end if;
  return new;
end $$;

create trigger a05_bukan_jasa before insert on public.mutasi
  for each row execute function fun.bukan_jasa();

-- Daftar stok harus memuat barang yang belum pernah bergerak (saldo 0), karena itu
-- barang baru dan barang habis tetap perlu muncul.
create or replace view public.v_stok_barang with (security_invoker = on) as
  select b.id as barang_id,
         coalesce(s.jumlah, 0)::numeric(14, 3) as jumlah,
         b.kode_sku,
         b.nama,
         b.satuan,
         b.stok_min,
         b.aktif,
         b.jenis,
         coalesce(s.jumlah, 0) < b.stok_min as di_bawah_min
    from public.barang b
    left join (select e.barang_id, sum(e.delta) as jumlah
                 from fun.mutasi_efek e
                group by e.barang_id) s on s.barang_id = b.id;

grant select, insert, update, delete
  on public.kategori, public.barang_satuan, public.barang_pengganti
  to authenticated;

alter table public.kategori enable row level security;
alter table public.barang_satuan enable row level security;
alter table public.barang_pengganti enable row level security;

create policy baca_kategori on public.kategori for select to authenticated using (true);
create policy tambah_kategori on public.kategori for insert to authenticated with check (fun.adalah_admin());
create policy ubah_kategori on public.kategori for update to authenticated using (fun.adalah_admin());
create policy hapus_kategori on public.kategori for delete to authenticated using (fun.adalah_admin());

create policy baca_satuan on public.barang_satuan for select to authenticated using (true);
create policy tambah_satuan on public.barang_satuan for insert to authenticated with check (true);
create policy ubah_satuan on public.barang_satuan for update to authenticated using (fun.adalah_admin());
create policy hapus_satuan on public.barang_satuan for delete to authenticated using (fun.adalah_admin());

create policy baca_pengganti on public.barang_pengganti for select to authenticated using (true);
create policy tambah_pengganti on public.barang_pengganti for insert to authenticated with check (true);
create policy hapus_pengganti on public.barang_pengganti for delete to authenticated using (fun.adalah_admin());
