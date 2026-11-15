-- 0025_gerbang_akun_aktif.sql
-- Akun yang belum disetujui (atau sudah dinonaktifkan) tidak boleh menyentuh data toko.
--
-- 0006 sudah memasang gerbang `fun.peran_saya() is not null` pada sebagian kebijakan, tetapi
-- 0020 dan 0023 menulis ulang banyak kebijakan hanya dengan syarat pemilik. Akun yang belum
-- aktif lalu tetap bisa menulis daftar bahan packing, format paket, dan lapisan stok, serta
-- memanggil fungsi penulis yang berjalan sebagai pemilik tabel.
--
-- Dua lapis penjagaan di sini:
--   1. Pemicu `jaga_akun_aktif` menolak setiap tulis dari akun yang perannya tidak terbaca
--      (profil belum ada atau aktif = false). Pemicu berlaku juga di dalam fungsi SECURITY
--      DEFINER, jadi semua jalur tulis tertutup.
--   2. Kebijakan baca/tulis diberi syarat yang sama, supaya akun menunggu tidak bisa membaca
--      data akun mana pun. Profil sendiri tetap terbaca lewat kebijakan 0006, cukup untuk layar
--      "menunggu persetujuan".
--
-- Admin dan staf aktif tidak berubah: `fun.peran_saya()` mengembalikan peran mereka.

-- === 1. Pemicu penjaga akun aktif ===

create or replace function fun.jaga_akun_aktif() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  -- service key dan SQL langsung tidak punya auth.uid(); itu jalur tepercaya, sama seperti
  -- `fun.jaga_pemilik`.
  if auth.uid() is not null and fun.peran_saya() is null then
    raise exception 'Akun belum disetujui admin atau sudah dinonaktifkan.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function fun.jaga_akun_aktif() from public, anon;

-- Hanya tabel yang kebijakannya belum memakai gerbang akun. Tabel yang sudah dijaga kebijakan
-- 0006 (gudang, lokasi, barang, kategori, mutasi, resep) tidak perlu pemicu tambahan.
drop trigger if exists jaga_akun_aktif on public.bahan;
create trigger jaga_akun_aktif before insert or update or delete on public.bahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.kategori_bahan;
create trigger jaga_akun_aktif before insert or update or delete on public.kategori_bahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.kategori_packing;
create trigger jaga_akun_aktif before insert or update or delete on public.kategori_packing
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.packing;
create trigger jaga_akun_aktif before insert or update or delete on public.packing
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.template;
create trigger jaga_akun_aktif before insert or update or delete on public.template
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.template_bahan;
create trigger jaga_akun_aktif before insert or update or delete on public.template_bahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.template_packing;
create trigger jaga_akun_aktif before insert or update or delete on public.template_packing
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.template_packing_bagian;
create trigger jaga_akun_aktif before insert or update or delete on public.template_packing_bagian
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.pengiriman;
create trigger jaga_akun_aktif before insert or update or delete on public.pengiriman
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.pengiriman_barang;
create trigger jaga_akun_aktif before insert or update or delete on public.pengiriman_barang
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.produksi;
create trigger jaga_akun_aktif before insert or update or delete on public.produksi
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.produksi_bahan;
create trigger jaga_akun_aktif before insert or update or delete on public.produksi_bahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.rejeck_bahan;
create trigger jaga_akun_aktif before insert or update or delete on public.rejeck_bahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.return_barang;
create trigger jaga_akun_aktif before insert or update or delete on public.return_barang
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.return_bagian;
create trigger jaga_akun_aktif before insert or update or delete on public.return_bagian
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.lapisan_bahan;
create trigger jaga_akun_aktif before insert or update or delete on public.lapisan_bahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.lapisan_packing;
create trigger jaga_akun_aktif before insert or update or delete on public.lapisan_packing
  for each row execute function fun.jaga_akun_aktif();

-- === 2. Kebijakan: pemilik + akun aktif ===

alter policy baca_bahan on public.bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_bahan on public.bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_bahan on public.bahan
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_bahan on public.bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_kategori_bahan on public.kategori_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_kategori_bahan on public.kategori_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_kategori_bahan on public.kategori_bahan
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_kategori_bahan on public.kategori_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_kategori_packing on public.kategori_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_kategori_packing on public.kategori_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_kategori_packing on public.kategori_packing
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_kategori_packing on public.kategori_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_packing on public.packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_packing on public.packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_packing on public.packing
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_packing on public.packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_pengiriman on public.pengiriman
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tulis_pengiriman on public.pengiriman
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_pengiriman_barang on public.pengiriman_barang
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_produksi on public.produksi
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_produksi_bahan on public.produksi_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_rejeck_bahan on public.rejeck_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_return_barang on public.return_barang
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_return_bagian on public.return_bagian
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_template on public.template
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_template on public.template
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tulis_template on public.template
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_template on public.template
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_template_bahan on public.template_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_template_bahan on public.template_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tulis_template_bahan on public.template_bahan
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template z where z.id = template_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
alter policy ubah_template_bahan on public.template_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template z where z.id = template_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

alter policy baca_paket on public.template_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_paket on public.template_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_paket on public.template_packing
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_paket on public.template_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_bagian_paket on public.template_packing_bagian
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_bagian_paket on public.template_packing_bagian
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_bagian_paket on public.template_packing_bagian
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template_packing z where z.id = paket_id and (z.pemilik = auth.uid() or fun.adalah_admin())));
alter policy ubah_bagian_paket on public.template_packing_bagian
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin())
      and exists (select 1 from public.template_packing z where z.id = paket_id and (z.pemilik = auth.uid() or fun.adalah_admin())));

-- Kebijakan lapisan stok (0023) hanya memakai syarat pemilik; samakan gerbangnya.
alter policy baca_lapisan_bahan on public.lapisan_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_lapisan_bahan on public.lapisan_bahan
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_lapisan_bahan on public.lapisan_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_lapisan_bahan on public.lapisan_bahan
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

alter policy baca_lapisan_packing on public.lapisan_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy tambah_lapisan_packing on public.lapisan_packing
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy ubah_lapisan_packing on public.lapisan_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
alter policy hapus_lapisan_packing on public.lapisan_packing
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
