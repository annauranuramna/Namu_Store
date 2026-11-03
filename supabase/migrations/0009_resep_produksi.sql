-- 0009: resep produksi — daftar isi 1 barang jadi dan biaya pokoknya.
--
-- Satunya baris resep = "untuk membuat 1 produk ini, dipakai X bahan". Biaya 1 produk
-- adalah jumlah × harga modal bahan, jadi satuannya selalu per satu barang pokok,
-- bukan per dus. Varian (misal celengan merah dan biru) cukup dua baris barang yang
-- masing-masing punya resep sendiri; tidak perlu tabel khusus varian.
--
-- Perhitungan sengaja satu tingkat: setiap bahan adalah barang yang dibeli dari
-- pemasok, sehingga harganya pasti ada di barang_harga. Bahan yang sudah punya resep
-- sendiri ditolak supaya biaya tidak pernah dihitung dari angka yang salah.

create table public.resep (
  produk_id uuid not null references public.barang (id) on delete cascade,
  bahan_id uuid not null references public.barang (id) on delete restrict,
  jumlah numeric(14, 3) not null check (jumlah > 0),
  catatan text not null default '',
  diubah_pada timestamptz not null default now(),
  diubah_oleh uuid references auth.users (id) on delete set null,
  primary key (produk_id, bahan_id),
  constraint resep_bukan_diri check (produk_id <> bahan_id)
);

comment on table public.resep is 'Bahan pembentuk 1 unit barang jadi, beserta jumlahnya.';
comment on column public.resep.jumlah is 'Pemakaian bahan untuk 1 unit produk, dalam satuan pokok bahan.';

create index resep_bahan_idx on public.resep (bahan_id);

-- Menjaga agar satu produk tidak ikut menjadi bahannya sendiri dan agar rantainya
-- tetap satu tingkat, baik saat baris baru dibuat maupun saat dipindah.
create function fun.resep_datar() returns trigger
language plpgsql set search_path = public, fun as $$
begin
  if exists (select 1 from public.barang b where b.id = new.produk_id and b.jenis = 'jasa') then
    raise exception 'Jasa tidak bisa diberi resep produksi'
      using hint = 'Yang bisa diberi resep hanya barang yang punya stok.';
  end if;

  if exists (select 1 from public.resep r where r.produk_id = new.bahan_id) then
    raise exception 'Bahan ini sudah punya resep sendiri, jadi tidak bisa dipakai sebagai bahan'
      using hint = 'Pakai barang yang dibeli langsung dari pemasok sebagai bahan.';
  end if;

  if exists (select 1 from public.resep r where r.bahan_id = new.produk_id) then
    raise exception 'Barang ini sudah dipakai sebagai bahan di produk lain'
      using hint = 'Satu barang hanya boleh berada pada satu tingkat: jadi bahan, atau jadi produk.';
  end if;

  return new;
end $$;

create trigger a01_resep_datar before insert or update on public.resep
  for each row execute function fun.resep_datar();

-- Rincian isi satu produk, lengkap dengan harga dan biaya per baris bahan.
create view public.v_resep_bahan with (security_invoker = on) as
  select r.produk_id,
         r.bahan_id,
         b.kode_sku,
         b.nama,
         b.satuan,
         r.jumlah,
         r.catatan,
         coalesce(h.harga_modal, 0)::numeric(14, 2) as harga_modal,
         (r.jumlah * coalesce(h.harga_modal, 0))::numeric(16, 2) as biaya
    from public.resep r
    join public.barang b on b.id = r.bahan_id
    left join public.barang_harga h on h.barang_id = r.bahan_id;

-- Biaya pokok 1 unit untuk setiap barang yang sudah punya resep.
create view public.v_biaya_produk with (security_invoker = on) as
  select p.id as barang_id,
         p.kode_sku,
         p.nama,
         p.satuan,
         x.jumlah_bahan,
         x.biaya_satuan
    from public.barang p
    join (select v.produk_id,
                 count(*)::int as jumlah_bahan,
                 sum(v.biaya)::numeric(16, 2) as biaya_satuan
            from public.v_resep_bahan v
           group by v.produk_id) x on x.produk_id = p.id;

-- Semua isi view ini menurunkan harga modal barang, jadi hanya admin yang boleh
-- membacanya. Kebijakan baca pada resep juga admin-only karena rincian bahan
-- mengungkap biaya pokok produk.
grant select, insert, update, delete on public.resep to authenticated;
grant select on public.v_resep_bahan, public.v_biaya_produk to authenticated;

alter table public.resep enable row level security;

create policy baca_resep on public.resep for select to authenticated using (fun.adalah_admin());
create policy tambah_resep on public.resep for insert to authenticated with check (fun.adalah_admin());
create policy ubah_resep on public.resep for update to authenticated using (fun.adalah_admin());
create policy hapus_resep on public.resep for delete to authenticated using (fun.adalah_admin());

revoke all on function fun.resep_datar() from public, anon;
grant execute on function fun.resep_datar() to authenticated;
