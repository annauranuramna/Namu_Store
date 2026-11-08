-- 0020_pemilik_akun.sql
-- Satu database, lima akun, data terpisah.
--
-- Sebelum ini semua kebijakan RLS berbunyi `true` atau sekadar `peran_saya() is not null`,
-- jadi akun siapa pun bisa membaca catatan akun lain. Sekarang setiap tabel data punya kolom
-- `pemilik`:
--
--   * staf hanya melihat dan menulis baris miliknya;
--   * master (profil admin yang aktif) melihat dan mengubah semua baris;
--   * fungsi RPC tetap SECURITY DEFINER, jadi dijaga trigger `fun.jaga_pemilik` karena fungsi
--     definer tidak melewati RLS;
--   * view ikut aturan RLS lewat `security_invoker`, termasuk view perantara `fun.mutasi_efek`.
--
-- Data lama, kalau ada, diserahkan ke admin aktif pertama supaya tidak ada yang hilang.

-- 1. Kolom pemilik dan indeksnya
do $$
declare
  v_admin uuid;
  t text;
  daftar text[] := array[
    'bahan',
    'barang',
    'barang_harga',
    'barang_pengganti',
    'barang_satuan',
    'gudang',
    'kategori',
    'kategori_bahan',
    'kategori_packing',
    'lokasi',
    'mutasi',
    'packing',
    'pengiriman',
    'pengiriman_barang',
    'produksi',
    'produksi_bahan',
    'rejeck_bahan',
    'resep',
    'return_barang',
    'return_bagian',
    'template',
    'template_bahan',
    'template_packing',
    'template_packing_bagian'];
begin
  select id into v_admin
    from public.profil
   where peran = 'admin' and aktif
   order by dibuat_pada
   limit 1;
  if v_admin is null then
    -- Pemasangan baru belum punya admin (pemilik diklaim lewat layar masuk). Baris yang
    -- sudah ada saat itu hanya contoh bawaan migrasi; beri pemilik netral supaya master
    -- tetap melihatnya setelah klaim, dan staf tidak melihat data akun lain.
    v_admin := '00000000-0000-0000-0000-000000000000';
  end if;

  foreach t in array daftar loop
    execute format('alter table public.%I add column if not exists pemilik uuid', t);
    execute format('update public.%I set pemilik = $1 where pemilik is null', t) using v_admin;
    execute format('alter table public.%I alter column pemilik set default auth.uid()', t);
    execute format('alter table public.%I alter column pemilik set not null', t);
    execute format('create index if not exists %I on public.%I (pemilik)', t || '_pemilik_idx', t);
  end loop;
end $$;

-- 2. Penjaga pemilik untuk jalur fungsi definer (RPC) dan SQL langsung dari klien
create or replace function fun.jaga_pemilik()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'fun'
as $$
declare
  v_uid uuid := auth.uid();
begin
  -- service key dan SQL langsung tidak punya auth.uid(); itu jalur tepercaya.
  if v_uid is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    if new.pemilik is null then new.pemilik := v_uid; end if;
    if not (new.pemilik = v_uid or fun.adalah_admin()) then
      raise exception 'Baris ini milik akun lain.'
        using hint = 'Data tiap akun disimpan terpisah.';
    end if;
  end if;

  if tg_op = 'UPDATE' or tg_op = 'DELETE' then
    if not (old.pemilik = v_uid or fun.adalah_admin()) then
      raise exception 'Baris ini milik akun lain.'
        using hint = 'Data tiap akun disimpan terpisah.';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function fun.jaga_pemilik() from public, anon;

drop trigger if exists jaga_pemilik on public.bahan;
create trigger jaga_pemilik before insert or update or delete on public.bahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.barang;
create trigger jaga_pemilik before insert or update or delete on public.barang
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.barang_harga;
create trigger jaga_pemilik before insert or update or delete on public.barang_harga
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.barang_pengganti;
create trigger jaga_pemilik before insert or update or delete on public.barang_pengganti
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.barang_satuan;
create trigger jaga_pemilik before insert or update or delete on public.barang_satuan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.gudang;
create trigger jaga_pemilik before insert or update or delete on public.gudang
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.kategori;
create trigger jaga_pemilik before insert or update or delete on public.kategori
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.kategori_bahan;
create trigger jaga_pemilik before insert or update or delete on public.kategori_bahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.kategori_packing;
create trigger jaga_pemilik before insert or update or delete on public.kategori_packing
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.lokasi;
create trigger jaga_pemilik before insert or update or delete on public.lokasi
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.mutasi;
create trigger jaga_pemilik before insert or update or delete on public.mutasi
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.packing;
create trigger jaga_pemilik before insert or update or delete on public.packing
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.pengiriman;
create trigger jaga_pemilik before insert or update or delete on public.pengiriman
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.pengiriman_barang;
create trigger jaga_pemilik before insert or update or delete on public.pengiriman_barang
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.produksi;
create trigger jaga_pemilik before insert or update or delete on public.produksi
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.produksi_bahan;
create trigger jaga_pemilik before insert or update or delete on public.produksi_bahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.rejeck_bahan;
create trigger jaga_pemilik before insert or update or delete on public.rejeck_bahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.resep;
create trigger jaga_pemilik before insert or update or delete on public.resep
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.return_barang;
create trigger jaga_pemilik before insert or update or delete on public.return_barang
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.return_bagian;
create trigger jaga_pemilik before insert or update or delete on public.return_bagian
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.template;
create trigger jaga_pemilik before insert or update or delete on public.template
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.template_bahan;
create trigger jaga_pemilik before insert or update or delete on public.template_bahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.template_packing;
create trigger jaga_pemilik before insert or update or delete on public.template_packing
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.template_packing_bagian;
create trigger jaga_pemilik before insert or update or delete on public.template_packing_bagian
  for each row execute function fun.jaga_pemilik();

-- 3. Kode unik berlaku per akun, bukan per seluruh database
alter table public.bahan drop constraint if exists bahan_kode_unik;
alter table public.bahan add constraint bahan_pemilik_kode_unik unique (pemilik, kode);
alter table public.barang drop constraint if exists barang_barcode_key;
alter table public.barang add constraint barang_pemilik_barcode_unik unique (pemilik, barcode);
alter table public.barang drop constraint if exists barang_kode_sku_key;
alter table public.barang add constraint barang_pemilik_kode_sku_unik unique (pemilik, kode_sku);
alter table public.gudang drop constraint if exists gudang_kode_key;
alter table public.gudang add constraint gudang_pemilik_kode_unik unique (pemilik, kode);
alter table public.packing drop constraint if exists packing_kode_unik;
alter table public.packing add constraint packing_pemilik_kode_unik unique (pemilik, kode);

-- 4. Kebijakan: peran yang ada tetap berlaku, ditambah syarat pemilik

drop policy if exists "baca_bahan" on public.bahan;
create policy "baca_bahan" on public.bahan
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_bahan" on public.bahan;
create policy "hapus_bahan" on public.bahan
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_bahan" on public.bahan;
create policy "tambah_bahan" on public.bahan
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_bahan" on public.bahan;
create policy "ubah_bahan" on public.bahan
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_barang" on public.barang;
create policy "baca_barang" on public.barang
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_barang" on public.barang;
create policy "hapus_barang" on public.barang
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_barang" on public.barang;
create policy "tambah_barang" on public.barang
  for insert to authenticated
  with check (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_barang" on public.barang;
create policy "ubah_barang" on public.barang
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_harga" on public.barang_harga;
create policy "baca_harga" on public.barang_harga
  for select to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_harga" on public.barang_harga;
create policy "hapus_harga" on public.barang_harga
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_harga" on public.barang_harga;
create policy "tambah_harga" on public.barang_harga
  for insert to authenticated
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = barang_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
drop policy if exists "ubah_harga" on public.barang_harga;
create policy "ubah_harga" on public.barang_harga
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = barang_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

drop policy if exists "baca_pengganti" on public.barang_pengganti;
create policy "baca_pengganti" on public.barang_pengganti
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_pengganti" on public.barang_pengganti;
create policy "hapus_pengganti" on public.barang_pengganti
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_pengganti" on public.barang_pengganti;
create policy "tambah_pengganti" on public.barang_pengganti
  for insert to authenticated
  with check (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = barang_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

drop policy if exists "baca_satuan" on public.barang_satuan;
create policy "baca_satuan" on public.barang_satuan
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_satuan" on public.barang_satuan;
create policy "hapus_satuan" on public.barang_satuan
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_satuan" on public.barang_satuan;
create policy "tambah_satuan" on public.barang_satuan
  for insert to authenticated
  with check (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = barang_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
drop policy if exists "ubah_satuan" on public.barang_satuan;
create policy "ubah_satuan" on public.barang_satuan
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = barang_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

drop policy if exists "baca_gudang" on public.gudang;
create policy "baca_gudang" on public.gudang
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_gudang" on public.gudang;
create policy "hapus_gudang" on public.gudang
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_gudang" on public.gudang;
create policy "tambah_gudang" on public.gudang
  for insert to authenticated
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_gudang" on public.gudang;
create policy "ubah_gudang" on public.gudang
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_kategori" on public.kategori;
create policy "baca_kategori" on public.kategori
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_kategori" on public.kategori;
create policy "hapus_kategori" on public.kategori
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_kategori" on public.kategori;
create policy "tambah_kategori" on public.kategori
  for insert to authenticated
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_kategori" on public.kategori;
create policy "ubah_kategori" on public.kategori
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_kategori_bahan" on public.kategori_bahan;
create policy "baca_kategori_bahan" on public.kategori_bahan
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_kategori_bahan" on public.kategori_bahan;
create policy "hapus_kategori_bahan" on public.kategori_bahan
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_kategori_bahan" on public.kategori_bahan;
create policy "tambah_kategori_bahan" on public.kategori_bahan
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_kategori_bahan" on public.kategori_bahan;
create policy "ubah_kategori_bahan" on public.kategori_bahan
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_kategori_packing" on public.kategori_packing;
create policy "baca_kategori_packing" on public.kategori_packing
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_kategori_packing" on public.kategori_packing;
create policy "hapus_kategori_packing" on public.kategori_packing
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_kategori_packing" on public.kategori_packing;
create policy "tambah_kategori_packing" on public.kategori_packing
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_kategori_packing" on public.kategori_packing;
create policy "ubah_kategori_packing" on public.kategori_packing
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_lokasi" on public.lokasi;
create policy "baca_lokasi" on public.lokasi
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_lokasi" on public.lokasi;
create policy "hapus_lokasi" on public.lokasi
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_lokasi" on public.lokasi;
create policy "tambah_lokasi" on public.lokasi
  for insert to authenticated
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_lokasi" on public.lokasi;
create policy "ubah_lokasi" on public.lokasi
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_mutasi" on public.mutasi;
create policy "baca_mutasi" on public.mutasi
  for select to authenticated
  using (((fun.peran_saya() IS NOT NULL)) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "catat_mutasi" on public.mutasi;
create policy "catat_mutasi" on public.mutasi
  for insert to authenticated
  with check ((((pembuat_id = auth.uid()) AND (fun.peran_saya() IS NOT NULL))) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_packing" on public.packing;
create policy "baca_packing" on public.packing
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_packing" on public.packing;
create policy "hapus_packing" on public.packing
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_packing" on public.packing;
create policy "tambah_packing" on public.packing
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_packing" on public.packing;
create policy "ubah_packing" on public.packing
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_pengiriman" on public.pengiriman;
create policy "baca_pengiriman" on public.pengiriman
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tulis_pengiriman" on public.pengiriman;
create policy "tulis_pengiriman" on public.pengiriman
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_pengiriman_barang" on public.pengiriman_barang;
create policy "baca_pengiriman_barang" on public.pengiriman_barang
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_produksi" on public.produksi;
create policy "baca_produksi" on public.produksi
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_produksi_bahan" on public.produksi_bahan;
create policy "baca_produksi_bahan" on public.produksi_bahan
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_rejeck_bahan" on public.rejeck_bahan;
create policy "baca_rejeck_bahan" on public.rejeck_bahan
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_resep" on public.resep;
create policy "baca_resep" on public.resep
  for select to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_resep" on public.resep;
create policy "hapus_resep" on public.resep
  for delete to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_resep" on public.resep;
create policy "tambah_resep" on public.resep
  for insert to authenticated
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = produk_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
drop policy if exists "ubah_resep" on public.resep;
create policy "ubah_resep" on public.resep
  for update to authenticated
  using ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((fun.adalah_admin()) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.barang z where z.id = produk_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

drop policy if exists "baca_return_barang" on public.return_barang;
create policy "baca_return_barang" on public.return_barang
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_return_bagian" on public.return_bagian;
create policy "baca_return_bagian" on public.return_bagian
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_template" on public.template;
create policy "baca_template" on public.template
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_template" on public.template;
create policy "hapus_template" on public.template
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tulis_template" on public.template;
create policy "tulis_template" on public.template
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_template" on public.template;
create policy "ubah_template" on public.template
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_template_bahan" on public.template_bahan;
create policy "baca_template_bahan" on public.template_bahan
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_template_bahan" on public.template_bahan;
create policy "hapus_template_bahan" on public.template_bahan
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tulis_template_bahan" on public.template_bahan;
create policy "tulis_template_bahan" on public.template_bahan
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template z where z.id = template_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
drop policy if exists "ubah_template_bahan" on public.template_bahan;
create policy "ubah_template_bahan" on public.template_bahan
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template z where z.id = template_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

drop policy if exists "baca_paket" on public.template_packing;
create policy "baca_paket" on public.template_packing
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_paket" on public.template_packing;
create policy "hapus_paket" on public.template_packing
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_paket" on public.template_packing;
create policy "tambah_paket" on public.template_packing
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "ubah_paket" on public.template_packing;
create policy "ubah_paket" on public.template_packing
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists "baca_bagian_paket" on public.template_packing_bagian;
create policy "baca_bagian_paket" on public.template_packing_bagian
  for select to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "hapus_bagian_paket" on public.template_packing_bagian;
create policy "hapus_bagian_paket" on public.template_packing_bagian
  for delete to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists "tambah_bagian_paket" on public.template_packing_bagian;
create policy "tambah_bagian_paket" on public.template_packing_bagian
  for insert to authenticated
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template_packing z where z.id = paket_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
drop policy if exists "ubah_bagian_paket" on public.template_packing_bagian;
create policy "ubah_bagian_paket" on public.template_packing_bagian
  for update to authenticated
  using ((true) and (pemilik = auth.uid() or fun.adalah_admin()))
  with check ((true) and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template_packing z where z.id = paket_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

-- 5. View ikut membaca dengan hak pemanggil, bukan hak pembuat view
alter view public.v_barang_jadi set (security_invoker = true);
alter view public.v_biaya_produk set (security_invoker = true);
alter view public.v_resep_bahan set (security_invoker = true);
alter view public.v_stok_barang set (security_invoker = true);
alter view public.v_stok_gudang set (security_invoker = true);
alter view public.v_stok_lokasi set (security_invoker = true);
alter view fun.mutasi_efek set (security_invoker = true);

-- 6. Fungsi yang menyentuh data akun lain
--    a) tanggal kirim unik per pemilik, bukan per database
--    b) template / format paket / bahan packing harus milik akun yang sama
--    c) catatan return dan pembatalan mutasi mewarisi pemilik catatan induknya

CREATE OR REPLACE FUNCTION public.catat_pengiriman(p_tanggal date, p_barang jsonb)
 RETURNS pengiriman
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'fun'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_daftar jsonb;
  v_hasil public.pengiriman;
begin
  if v_uid is null then
    raise exception 'Catat kirim butuh akun yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_uid) then
    raise exception 'Tanggal % sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.',
      to_char(p_tanggal, 'YYYY-MM-DD');
  end if;

  v_daftar := fun.periksa_barang_kirim(p_barang, null);

  insert into public.pengiriman (tanggal, dicatat_id)
  values (p_tanggal, v_uid)
  returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int)
  loop
    insert into public.pengiriman_barang
      (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket)
    values (v_hasil.id, v_baris.template_id, v_baris.template_nama, v_baris.jumlah, v_baris.pembeli,
            v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket);
  end loop;

  return v_hasil;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ubah_pengiriman(p_id uuid, p_tanggal date, p_barang jsonb)
 RETURNS pengiriman
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'fun'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_lama record;
  v_baru uuid;
  v_ke uuid[] := '{}';
  v_daftar jsonb;
  v_hasil public.pengiriman;
begin
  if v_uid is null then
    raise exception 'Perbaiki catatan kirim butuh akun yang login.';
  end if;

  select * into v_hasil from public.pengiriman k where k.id = p_id for update;
  if not found then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if not (v_hasil.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if p_tanggal <> v_hasil.tanggal
     and exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_uid) then
    raise exception 'Tanggal % sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.',
      to_char(p_tanggal, 'YYYY-MM-DD');
  end if;

  v_daftar := fun.periksa_barang_kirim(p_barang, p_id);

  update public.pengiriman
     set tanggal = p_tanggal, dicatat_id = v_uid
   where id = p_id
  returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int)
  loop
    if v_baris.id is null then
      insert into public.pengiriman_barang
        (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket)
      values (p_id, v_baris.template_id, v_baris.template_nama, v_baris.jumlah, v_baris.pembeli,
              v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket)
      returning id into v_baru;
      v_ke := v_ke || v_baru;
      continue;
    end if;

    v_ke := v_ke || v_baris.id;

    select b.template_id, b.jumlah, b.pembeli, b.urutan, b.paket_id, b.jumlah_paket into v_lama
      from public.pengiriman_barang b where b.id = v_baris.id;

    -- Baris yang persis sama dibiarkan tidak disentuh: pemicu pengaman menolak sentuhan pada
    -- baris yang sudah di-return, padahal di sini tidak ada yang diubah.
    if row(v_lama.template_id, v_lama.jumlah, v_lama.pembeli, v_lama.urutan, v_lama.paket_id, v_lama.jumlah_paket)
       is distinct from row(v_baris.template_id, v_baris.jumlah, v_baris.pembeli, v_baris.urutan,
                            v_baris.paket_id, v_baris.jumlah_paket) then
      update public.pengiriman_barang
         set template_id = v_baris.template_id,
             template_nama = v_baris.template_nama,
             jumlah = v_baris.jumlah,
             pembeli = v_baris.pembeli,
             urutan = v_baris.urutan,
             paket_id = v_baris.paket_id,
             jumlah_paket = v_baris.jumlah_paket
       where id = v_baris.id;
    end if;
  end loop;

  -- Baris yang baru masuk tidak ada di daftar id tadi, jadi yang dibuang hanya baris yang
  -- memang tidak disebut lagi — bukan baris yang barusan disimpan.
  delete from public.pengiriman_barang b
   where b.pengiriman_id = p_id
     and not (b.id = any (v_ke));

  return v_hasil;
end;
$function$;

CREATE OR REPLACE FUNCTION fun.periksa_barang_kirim(p_barang jsonb, p_hari uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'fun'
AS $function$
declare
  v_baris record;
  v_bagian record;
  v_bekal record;
  v_produk record;
  v_nama text;
  v_bulat int;
  v_paket text;
  v_paket_ke int;
  v_muat int;
  v_kunci text;
  v_terpakai text[] := '{}';
  v_urut int := 0;
  v_daftar jsonb := '[]'::jsonb;
  v_total jsonb := '{}'::jsonb;
  v_butuh jsonb := '{}'::jsonb;
  v_kembali jsonb := '{}'::jsonb;
  v_diproduksi numeric;
  v_dikirim numeric;
  v_sisa numeric;
  v_tinggal numeric;
  v_satuan text;
  v_pemilik uuid;
begin
  if p_barang is null or jsonb_typeof(p_barang) <> 'array' or jsonb_array_length(p_barang) = 0 then
    raise exception 'Tulis dulu daftar barang yang dikirim.';
  end if;

  -- Hari yang sedang diperbaiki sudah memotong stok packing. Angka itu boleh dipakai lagi oleh
  -- daftar baru, jadi dikembalikan dulu sebelum dibandingkan dengan yang dibutuhkan.
  if p_hari is not null then
    select coalesce(jsonb_object_agg(x.packing_id, x.pakai), '{}'::jsonb) into v_kembali
      from (
        select m.packing_id, sum(m.jumlah * b.jumlah_paket) as pakai
          from public.pengiriman_barang b
          join public.template_packing_bagian m on m.paket_id = b.paket_id
         where b.pengiriman_id = p_hari
         group by m.packing_id
      ) x;
  end if;

  for v_baris in
    select x.id, x.template_id, x.jumlah, x.pembeli, x.paket_id, x.jumlah_paket
      from jsonb_to_recordset(p_barang)
        as x(id uuid, template_id uuid, jumlah numeric, pembeli text, paket_id uuid, jumlah_paket numeric)
  loop
    v_urut := v_urut + 1;

    select t.nama, t.pemilik into v_nama, v_pemilik from public.template t where t.id = v_baris.template_id;
    if not found or not (v_pemilik = auth.uid() or fun.adalah_admin()) then
      raise exception 'Produk tidak ditemukan di template Produksi.';
    end if;

    v_bulat := round(coalesce(v_baris.jumlah, 0))::int;
    if v_bulat <= 0 then
      raise exception 'Tulis dulu berapa buah "%" yang dikirim, misalnya 10.', v_nama;
    end if;

    if v_baris.id is not null and not exists (
      select 1 from public.pengiriman_barang b
       where b.id = v_baris.id and b.pengiriman_id = p_hari
    ) then
      raise exception 'Baris kirim yang dipilih bukan milik hari ini.';
    end if;

    v_kunci := concat(v_baris.template_id, '|', lower(btrim(coalesce(v_baris.pembeli, ''))));
    if v_kunci = any (v_terpakai) then
      -- Pembeli sengaja tidak ditulis di pesannya: kalau kolom pembelinya masih kosong,
      -- PostgreSQL menampilkan "<NULL>" dan itu bukan bahasa yang dimengerti di lapangan.
      raise exception 'Barang "%" ditulis dua kali dalam satu hari — satukan jumlahnya jadi satu baris.',
        v_nama;
    end if;
    v_terpakai := v_terpakai || v_kunci;

    -- Baris lama yang belum pernah punya format paket boleh tetap kosong: stok packing untuk
    -- kejadian itu tidak pernah dipotong, jadi tidak boleh dipotong sekarang.
    if v_baris.paket_id is null then
      if v_baris.id is null then
        raise exception 'Format paket untuk barang "%" belum dipilih.', v_nama
          using hint = 'Buat dulu formatnya di menu Format Paket, lalu pilih di baris ini.';
      end if;
      v_paket_ke := 1;
    else
      select p.nama, p.muat, p.pemilik into v_paket, v_muat, v_pemilik
        from public.template_packing p where p.id = v_baris.paket_id;
      if not found or not (v_pemilik = auth.uid() or fun.adalah_admin()) then
        raise exception 'Format paket tidak ditemukan di menu Format Paket.';
      end if;

      v_paket_ke := greatest(round(coalesce(v_baris.jumlah_paket, 1))::int, 1);
      if v_paket_ke * v_muat < v_bulat then
        raise exception 'Format paket "%" muat % barang. Barang % buah butuh paling sedikit % paket.',
          v_paket, v_muat, v_bulat, ceil(v_bulat::numeric / v_muat)::int
          using hint = 'Perbesar jumlah paketnya, atau pilih format paket yang lebih besar.';
      end if;

      for v_bagian in
        select m.packing_id, m.jumlah * v_paket_ke as pakai
          from public.template_packing_bagian m
         where m.paket_id = v_baris.paket_id
      loop
        v_butuh := jsonb_set(
          v_butuh,
          array[v_bagian.packing_id::text],
          to_jsonb(coalesce((v_butuh ->> v_bagian.packing_id::text)::numeric, 0) + v_bagian.pakai),
          true
        );
      end loop;
    end if;

    v_total := jsonb_set(
      v_total,
      array[v_baris.template_id::text],
      to_jsonb(coalesce((v_total ->> v_baris.template_id::text)::int, 0) + v_bulat),
      true
    );

    v_daftar := v_daftar || jsonb_build_array(jsonb_build_object(
      'id', v_baris.id,
      'urutan', v_urut,
      'template_id', v_baris.template_id,
      'template_nama', v_nama,
      'jumlah', v_bulat,
      'pembeli', btrim(coalesce(v_baris.pembeli, '')),
      'paket_id', v_baris.paket_id,
      'jumlah_paket', v_paket_ke
    ));
  end loop;

  -- Sisa stok dicek per produk, bukan per baris: dua baris produk yang sama (beda pembeli)
  -- tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat.
  for v_produk in
    select (kv.key)::uuid as template_id, kv.value::int as jumlah
      from jsonb_each_text(v_total) as kv
  loop
    select coalesce(sum(p.jumlah), 0) into v_diproduksi
      from public.produksi p where p.template_id = v_produk.template_id;
    select coalesce(sum(b.jumlah), 0) into v_dikirim
      from public.pengiriman_barang b
     where b.template_id = v_produk.template_id
       and (p_hari is null or b.pengiriman_id <> p_hari);
    v_sisa := v_diproduksi - v_dikirim;
    if v_produk.jumlah > v_sisa then
      select t.nama into v_nama from public.template t where t.id = v_produk.template_id;
      raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
        v_nama, fun.angka_id(v_sisa), fun.angka_id(v_produk.jumlah::numeric)
        using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
    end if;
  end loop;

  -- Bekal kirim dicek per bahan packing, bukan per baris: dua baris yang memakai dus yang sama
  -- dihitung bersama sejak awal, jadi yang gagal adalah seluruh daftar — bukan sebagian.
  for v_bekal in
    select (kv.key)::uuid as packing_id, kv.value::numeric as butuh
      from jsonb_each_text(v_butuh) as kv
  loop
    select p.nama, p.satuan, p.pemilik,
           p.kuantitas + coalesce((v_kembali ->> v_bekal.packing_id::text)::numeric, 0)
      into v_paket, v_satuan, v_pemilik, v_tinggal
      from public.packing p where p.id = v_bekal.packing_id;
    if not (v_pemilik = auth.uid() or fun.adalah_admin()) then
      raise exception 'Stok bahan packing "%" tidak ditemukan di Input Bahan Packing.', v_paket;
    end if;
    if v_bekal.butuh > v_tinggal then
      raise exception 'Stok bahan packing "%" tinggal %, tidak cukup untuk memakai %',
        v_paket, fun.angka_id(v_tinggal),
        fun.angka_id(v_bekal.butuh)
        || case when btrim(coalesce(v_satuan, '')) = '' then '' else ' ' || btrim(v_satuan) end
        using hint = 'Isi stoknya dulu di Input Bahan Packing, atau kurangi jumlah paketnya.';
    end if;
  end loop;

  return v_daftar;
end;
$function$;

CREATE OR REPLACE FUNCTION public.catat_return(p_pengiriman_barang_id uuid, p_jumlah integer, p_bagian jsonb, p_tanggal date DEFAULT CURRENT_DATE, p_catatan text DEFAULT ''::text)
 RETURNS return_barang
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'fun'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_kirim record;
  v_balik int;
  v_sisa int;
  v_baris record;
  v_bahan record;
  v_jumlah numeric;
  v_rugi numeric := 0;
  v_urut int := 0;
  v_rejeck uuid;
  v_rejeck_rugi numeric;
  v_hasil public.return_barang;
begin
  if v_uid is null then
    raise exception 'Catatan return butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah return harus lebih dari nol.';
  end if;

  select b.jumlah, b.template_nama, k.pemilik into v_kirim
    from public.pengiriman_barang b
    join public.pengiriman k on k.id = b.pengiriman_id
   where b.id = p_pengiriman_barang_id
     for update of b;
  if not found then
    raise exception 'Barang kiriman tidak ditemukan di Data Pengiriman.';
  end if;

  select coalesce(sum(r.jumlah), 0) into v_balik
    from public.return_barang r
   where r.pengiriman_barang_id = p_pengiriman_barang_id;
  v_sisa := v_kirim.jumlah - v_balik;
  if p_jumlah > v_sisa then
    raise exception 'Pengiriman ini % buah, sudah dicatat return % buah, sisa yang bisa di-return % buah.',
      v_kirim.jumlah, v_balik, v_sisa;
  end if;

  if p_bagian is null or jsonb_typeof(p_bagian) <> 'array' or jsonb_array_length(p_bagian) = 0 then
    raise exception 'Tulis dulu bahan yang ikut dalam return.';
  end if;

  -- Periksa semuanya sebelum menyentuh stok.
  for v_baris in
    select x.bahan_id, x.jumlah, x.tindakan
      from jsonb_to_recordset(p_bagian) as x(bahan_id uuid, jumlah numeric, tindakan text)
  loop
    if v_baris.tindakan is null or v_baris.tindakan not in ('stok', 'buang', 'perbaiki') then
      raise exception 'Tindakan bagian bahan tidak dikenal: %', coalesce(v_baris.tindakan, 'kosong');
    end if;
    if v_baris.jumlah is null or round(v_baris.jumlah, 3) <= 0 then
      raise exception 'Jumlah bahan return harus lebih dari nol.';
    end if;
    if not exists (select 1 from public.bahan b where b.id = v_baris.bahan_id) then
      raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
    end if;
  end loop;

  insert into public.return_barang
    (tanggal, pengiriman_barang_id, jumlah, catatan, pencatat_id, pemilik)
  values (coalesce(p_tanggal, current_date), p_pengiriman_barang_id, p_jumlah,
          trim(coalesce(p_catatan, '')), v_uid, v_kirim.pemilik)
  returning * into v_hasil;

  for v_baris in
    select x.bahan_id, x.jumlah, x.tindakan, x.alasan
      from jsonb_to_recordset(p_bagian) as x(bahan_id uuid, jumlah numeric, tindakan text, alasan text)
  loop
    v_urut := v_urut + 1;
    v_jumlah := round(v_baris.jumlah, 3);

    select b.nama, b.satuan, b.harga, b.isi_per_kemasan into v_bahan
      from public.bahan b
     where b.id = v_baris.bahan_id
       for update;

    if v_baris.tindakan = 'perbaiki' then
      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan, pemilik)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_jumlah, 'perbaiki', 0, v_urut, v_kirim.pemilik);
      continue;
    end if;

    -- Barangnya fisik masuk gudang dulu; bagian yang dibuang langsung dipotong lagi lewat
    -- catatan rejeck, jadi ruginya tercatat tanpa membuat stok jadi dobel.
    update public.bahan set kuantitas = kuantitas + v_jumlah where id = v_baris.bahan_id;

    if v_baris.tindakan = 'buang' then
      insert into public.rejeck_bahan
        (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan, biji, jumlah, rugi, alasan, pencatat_id, pemilik)
      values (coalesce(p_tanggal, current_date), v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_bahan.isi_per_kemasan, null, v_jumlah, round(v_jumlah * v_bahan.harga, 2),
              case
                when trim(coalesce(v_baris.alasan, '')) <> '' then trim(v_baris.alasan)
                else 'Bagian dari return ' || v_kirim.template_nama
              end,
              v_uid, v_kirim.pemilik)
      returning id, rugi into v_rejeck, v_rejeck_rugi;

      update public.bahan set kuantitas = kuantitas - v_jumlah where id = v_baris.bahan_id;
      v_rugi := v_rugi + v_rejeck_rugi;

      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rejeck_id, rugi, urutan, pemilik)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_jumlah, 'buang', v_rejeck, v_rejeck_rugi, v_urut, v_kirim.pemilik);
    else
      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan, pemilik)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_jumlah, 'stok', 0, v_urut, v_kirim.pemilik);
    end if;
  end loop;

  update public.return_barang set rugi = v_rugi where id = v_hasil.id returning * into v_hasil;

  return v_hasil;
end;
$function$;

CREATE OR REPLACE FUNCTION public.batalkan_mutasi(p_mutasi uuid, p_alasan text DEFAULT 'pembatalan'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'fun'
AS $function$
declare
  o public.mutasi;
  v_jenis public.mutasi_jenis;
  v_dari uuid;
  v_ke uuid;
  v_baru uuid;
begin
  if fun.peran_saya() is null then
    raise exception 'Akun belum disetujui admin atau sudah dinonaktifkan';
  end if;

  select * into o from public.mutasi where id = p_mutasi for update;
  if not found then
    raise exception 'Mutasi % tidak ditemukan', p_mutasi;
  end if;

  if o.balikan_terhadap is not null then
    raise exception 'Mutasi ini sendiri sudah merupakan pembatalan';
  end if;

  if exists (select 1 from public.mutasi m where m.balikan_terhadap = p_mutasi) then
    raise exception 'Mutasi ini sudah dibatalkan sebelumnya';
  end if;

  -- Staff boleh membatalkan kesalahannya sendiri selama 24 jam; selain itu butuh admin.
  if not fun.adalah_admin() then
    if o.pembuat_id is distinct from auth.uid() then
      raise exception 'Hanya admin yang bisa membatalkan mutasi buatan orang lain'
        using hint = 'Staff bisa membatalkan mutasinya sendiri dalam 24 jam.';
    end if;
    if o.dibuat_pada < now() - interval '24 hours' then
      raise exception 'Mutasi lebih dari 24 jam hanya bisa dibatalkan oleh admin';
    end if;
  end if;

  if o.jenis in ('masuk', 'retur_masuk') then
    v_jenis := 'keluar'; v_dari := o.ke_lokasi_id; v_ke := null;
  elsif o.jenis in ('keluar', 'rusak') then
    v_jenis := 'masuk'; v_dari := null; v_ke := o.dari_lokasi_id;
  elsif o.jenis = 'pindah' then
    v_jenis := 'pindah'; v_dari := o.ke_lokasi_id; v_ke := o.dari_lokasi_id;
  else
    if o.ke_lokasi_id is not null then
      v_jenis := 'keluar'; v_dari := o.ke_lokasi_id; v_ke := null;
    else
      v_jenis := 'masuk'; v_dari := null; v_ke := o.dari_lokasi_id;
    end if;
  end if;

  insert into public.mutasi (
    gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id,
    alasan, referensi, pembuat_id, balikan_terhadap, pemilik
  ) values (
    o.gudang_id, o.barang_id, v_jenis, o.jumlah, v_dari, v_ke,
    p_alasan, o.referensi, auth.uid(), p_mutasi, o.pemilik
  ) returning id into v_baru;

  return v_baru;
end
$function$;
