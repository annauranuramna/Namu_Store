-- 0033_proses_barang_dua_tingkat.sql
-- Alur produksi tiga tingkat. Bahan masuk lewat Daftar Bahan, lalu diolah bertingkat:
--
--   Proses Barang 1 -> template.jenis = 'setengah'  : komposisi bahan saja.
--   Proses Barang 2 -> template.jenis = 'setengah2' : bahan + barang ½ jadi (setengah).
--   Template Barang -> template.jenis = 'jadi'      : hanya barang ½ jadi 2 (setengah2).
--
-- Perhitungan tidak berubah: catat_produksi, v_barang_jadi, v_stok_harian, dan
-- fun.hpp_komponen sudah generik terhadap jenis. Yang diperketat hanya nilai kolom
-- jenis dan aturan komposisi lewat pemicu di bawah.

-- === 1. Kolom jenis menerima 'setengah2' ===

alter table public.template drop constraint if exists template_jenis_check;
alter table public.template
  add constraint template_jenis_check check (jenis in ('jadi', 'setengah', 'setengah2'));

comment on column public.template.jenis is
  'jadi = produk siap kirim; setengah = barang Proses Barang 1; setengah2 = barang Proses Barang 2.';

-- === 2. Pindah jenis: template yang masih dipakai tidak boleh digeser ===

-- Pemicu lama cuma menahan setengah -> jadi. Sekarang setiap pindah jenis diperiksa,
-- supaya rantai tingkat tidak bisa dibuat miring lewat perubahan jenis.
create or replace function fun.jaga_jenis_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
begin
  if old.jenis is not distinct from new.jenis then
    return new;
  end if;
  if exists (select 1 from public.template_bahan m where m.komponen_id = new.id) then
    raise exception 'Template ini masih dipakai sebagai komponen ½ jadi, jadi tidak bisa diubah menjadi barang jadi.'
      using hint = 'Keluarkan dulu dari komposisi template lain.';
  end if;
  if new.jenis = 'jadi'
     and exists (select 1 from public.template_bahan m
                  where m.template_id = new.id and m.bahan_id is not null) then
    raise exception 'Template barang jadi cuma boleh memakai barang ½ jadi 2, jadi komposisinya tidak boleh berisi bahan langsung.'
      using hint = 'Pindahkan bahannya ke template Proses Barang 2.';
  end if;
  if new.jenis = 'setengah2'
     and exists (
       select 1 from public.template_bahan m
         join public.template t on t.id = m.komponen_id
        where m.template_id = new.id and t.jenis is distinct from 'setengah'
     ) then
    raise exception 'Template Proses Barang 2 cuma boleh memakai barang ½ jadi dari Proses Barang 1.'
      using hint = 'Pindahkan komponen yang tidak cocok ke tingkat yang sesuai.';
  end if;
  if new.jenis = 'setengah'
     and exists (select 1 from public.template_bahan m
                  where m.template_id = new.id and m.komponen_id is not null) then
    raise exception 'Template Proses Barang 1 hanya boleh berisi bahan, tidak boleh memakai barang ½ jadi lain.'
      using hint = 'Pindahkan komponennya ke template Proses Barang 2.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_jenis_template() from public, anon;

-- === 3. Aturan komposisi per tingkat ===

-- Pemicu lama hanya menolak komponen yang bukan ½ jadi. Sekarang cocoknya diperiksa
-- per tingkat, dan baris bahan pada template barang jadi ikut ditolak.
drop trigger if exists template_bahan_jaga_komponen on public.template_bahan;
drop function if exists fun.jaga_komponen_setengah();

create or replace function fun.jaga_komposisi_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
declare
  v_nama text;
  v_jenis text;
  v_jenis_induk text;
begin
  select t.jenis into v_jenis_induk
    from public.template t where t.id = new.template_id;
  if not found then
    raise exception 'Template tidak ditemukan.';
  end if;
  if new.komponen_id is not null then
    select t.nama, t.jenis into v_nama, v_jenis
      from public.template t where t.id = new.komponen_id;
    if not found then
      raise exception 'Komponen tidak ditemukan di template Produksi.';
    end if;
    if v_jenis = 'jadi' then
      raise exception 'Hanya barang ½ jadi yang boleh menjadi komponen — "%" adalah barang jadi.', v_nama;
    end if;
    if v_jenis = 'setengah2' and v_jenis_induk is distinct from 'jadi' then
      raise exception 'Barang ½ jadi 2 hanya boleh dipakai template barang jadi. "%" tidak cocok di template ini.', v_nama;
    end if;
    if v_jenis = 'setengah' and v_jenis_induk is distinct from 'setengah2' then
      raise exception 'Barang ½ jadi hanya boleh dipakai template Proses Barang 2. "%" tidak cocok di template ini.', v_nama;
    end if;
  end if;
  if new.bahan_id is not null and v_jenis_induk = 'jadi' then
    raise exception 'Template barang jadi cuma boleh memakai barang ½ jadi 2, bukan bahan langsung.'
      using hint = 'Pindahkan bahannya ke template Proses Barang 2.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_komposisi_template() from public, anon;

create trigger template_bahan_jaga_komponen before insert or update on public.template_bahan
  for each row execute function fun.jaga_komposisi_template();

-- Notify PostgREST supaya perubahan skema terbaca aplikasi tanpa buka-tutup.
notify pgrst, 'reload schema';
