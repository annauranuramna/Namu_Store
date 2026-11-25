-- 0040_template_barang_bahan.sql
-- ganti: Template Barang boleh memakai bahan langsung dari Input Bahan Barang dan bahan
-- packing, sama seperti Proses Barang 3. Komponen ½ jadinya tetap hanya hasil Proses Barang 3
-- atau barang jadi beli, dan barang jadi beli tetap tidak punya komposisi.
-- Perhitungan tidak berubah: hpp_komponen dan catat_produksi sudah membaca tiap baris menurut
-- sumbernya (bahan, packing, komponen) tanpa melihat jenis template.

create or replace function fun.jaga_komposisi_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
declare
  v_nama text;
  v_jenis text;
  v_dibeli boolean;
  v_jenis_induk text;
  v_dibeli_induk boolean;
begin
  select t.jenis, t.dibeli into v_jenis_induk, v_dibeli_induk
    from public.template t where t.id = new.template_id;
  if not found then
    raise exception 'Template tidak ditemukan.';
  end if;

  -- Barang jadi yang dibeli tidak punya resep: stoknya hanya dari barang masuk.
  if v_dibeli_induk then
    raise exception 'Barang jadi yang dibeli tidak memakai komposisi.'
      using hint = 'Catat stoknya lewat Input Barang Jadi, lalu pakai di bundel.';
  end if;

  -- Template barang jadi boleh merakit hasil Proses Barang 3, barang jadi beli, bahan
  -- langsung, dan packing. Baris bahan atau packing karena itu tidak ditolak lagi di sini.

  if new.komponen_id is null then
    return new;
  end if;

  select t.nama, t.jenis, t.dibeli into v_nama, v_jenis, v_dibeli
    from public.template t where t.id = new.komponen_id;
  if not found then
    raise exception 'Komponen tidak ditemukan di template Produksi.';
  end if;

  if v_jenis = 'jadi' and not v_dibeli then
    raise exception 'Hanya barang ½ jadi yang boleh menjadi komponen, "%" adalah barang jadi.', v_nama;
  end if;

  -- Barang jadi beli tidak punya resep sendiri, jadi rantainya berhenti di sini dan aman
  -- dipakai di tingkat mana pun kecuali Proses Barang 1.
  if v_dibeli then
    if v_jenis_induk = 'setengah' then
      raise exception 'Template Proses Barang 1 hanya boleh berisi bahan dan packing, tidak boleh memakai barang jadi.'
        using hint = 'Pakai barang jadi beli mulai dari Proses Barang 2 atau langsung di Template Barang.';
    end if;
    return new;
  end if;

  if v_jenis_induk = 'setengah' then
    raise exception 'Template Proses Barang 1 hanya boleh berisi bahan dan packing, tidak boleh memakai barang ½ jadi.'
      using hint = 'Pindahkan komponennya ke template Proses Barang 2 atau 3.';
  end if;
  if v_jenis_induk = 'setengah2' and v_jenis is distinct from 'setengah' then
    raise exception 'Proses Barang 2 hanya boleh memakai hasil Proses Barang 1. "%" tidak cocok di template ini.', v_nama
      using hint = 'Susun barang itu dulu di Proses Barang 1.';
  end if;
  if v_jenis_induk = 'setengah3' and v_jenis is distinct from 'setengah2' then
    raise exception 'Proses Barang 3 hanya boleh memakai hasil Proses Barang 2. "%" tidak cocok di template ini.', v_nama
      using hint = 'Susun barang itu dulu di Proses Barang 2.';
  end if;
  if v_jenis_induk = 'jadi' and v_jenis is distinct from 'setengah3' then
    raise exception 'Template barang jadi hanya boleh memakai hasil Proses Barang 3. "%" tidak cocok di template ini.', v_nama
      using hint = 'Susun barang itu dulu di Proses Barang 3.';
  end if;

  return new;
end;
$$;

revoke all on function fun.jaga_komposisi_template() from public, anon;

-- Pindah jenis tetap dikunci selama komposisinya tidak cocok per tingkat. Template yang
-- berisi bahan langsung sekarang boleh menjadi barang jadi, sama seperti Proses Barang 3.

create or replace function fun.jaga_jenis_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
begin
  if new.dibeli and new.jenis is distinct from 'jadi' then
    raise exception 'Barang jadi yang dibeli harus tetap berjenis barang jadi.'
      using hint = 'Kalau ingin diproduksi sendiri, matikan penanda beli di Input Barang Jadi.';
  end if;

  if new.dibeli
     and exists (select 1 from public.template_bahan m where m.template_id = new.id) then
    raise exception 'Barang jadi yang dibeli tidak boleh punya komposisi.'
      using hint = 'Kosongkan komposisinya dulu, atau matikan penanda beli.';
  end if;

  if old.jenis is not distinct from new.jenis
     and old.dibeli is not distinct from new.dibeli then
    return new;
  end if;

  if old.jenis is distinct from new.jenis
     and exists (select 1 from public.template_bahan m where m.komponen_id = new.id) then
    raise exception 'Template ini masih dipakai sebagai komponen ½ jadi di template lain, jadi jenisnya tidak bisa diubah.'
      using hint = 'Keluarkan dulu dari komposisi template lain.';
  end if;

  if new.jenis = 'setengah'
     and exists (select 1 from public.template_bahan m
                  where m.template_id = new.id and m.komponen_id is not null) then
    raise exception 'Template Proses Barang 1 hanya boleh berisi bahan dan packing, tidak boleh memakai barang ½ jadi.'
      using hint = 'Pindahkan komponennya ke template Proses Barang 2 atau 3.';
  end if;

  if new.jenis = 'setengah2'
     and exists (
       select 1 from public.template_bahan m
         join public.template t on t.id = m.komponen_id
        where m.template_id = new.id and t.jenis is distinct from 'setengah'
     ) then
    raise exception 'Template Proses Barang 2 cuma boleh memakai hasil Proses Barang 1.'
      using hint = 'Pindahkan komponen yang tidak cocok ke tingkat yang sesuai.';
  end if;

  if new.jenis = 'setengah3'
     and exists (
       select 1 from public.template_bahan m
         join public.template t on t.id = m.komponen_id
        where m.template_id = new.id and t.jenis is distinct from 'setengah2'
     ) then
    raise exception 'Template Proses Barang 3 cuma boleh memakai hasil Proses Barang 2.'
      using hint = 'Pindahkan komponen yang tidak cocok ke tingkat yang sesuai.';
  end if;

  return new;
end;
$$;

revoke all on function fun.jaga_jenis_template() from public, anon;
