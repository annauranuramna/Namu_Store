-- 0080_bundling.sql
-- Bundling: satu paket barang jadi yang disusun dari beberapa barang jadi lain.
-- Contoh: paket seragam = 1 seragam + 1 dasi + 1 topi.
--
-- Bundling tetap disimpan sebagai template berjenis 'jadi' dengan penanda `bundling = true`.
-- Jadi semua aturan barang jadi yang sudah ada (stok, kirim, return, rejeck, SO, HPP,
-- catat_produksi) langsung berlaku, tanpa jalur hitung baru.
--
-- Aturan isi bundling ditegakkan di database:
--   * isinya hanya barang jadi (buatan sendiri atau yang dibeli), tidak boleh bahan/packing;
--   * bundling tidak boleh berisi bundling lain, supaya tidak ada paket bertingkat;
--   * bundling tidak boleh dipakai sebagai komponen template lain;
--   * bundling tidak boleh ditandai sebagai barang yang dibeli.

alter table public.template
  add column if not exists bundling boolean not null default false;

comment on column public.template.bundling is
  'true = paket bundling berisi barang jadi. Jenisnya tetap jadi supaya stok dan kirim sama.';

create index if not exists template_bundling_idx on public.template (pemilik, bundling) where bundling;

-- === 1. Aturan isi komposisi ===

create or replace function fun.jaga_komposisi_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
declare
  v_nama text;
  v_jenis text;
  v_dibeli boolean;
  v_bundling boolean;
  v_jenis_induk text;
  v_dibeli_induk boolean;
  v_bundling_induk boolean;
begin
  select t.jenis, t.dibeli, t.bundling
    into v_jenis_induk, v_dibeli_induk, v_bundling_induk
    from public.template t where t.id = new.template_id;
  if not found then
    raise exception 'Template tidak ditemukan.';
  end if;

  -- Barang jadi yang dibeli tidak punya resep: stoknya hanya dari barang masuk.
  if v_dibeli_induk then
    raise exception 'Barang jadi yang dibeli tidak memakai komposisi.'
      using hint = 'Catat stoknya lewat Input Barang Jadi, lalu pakai di bundel.';
  end if;

  -- Bundling hanya berisi barang jadi, tanpa bahan atau packing.
  if v_bundling_induk then
    if new.bahan_id is not null then
      raise exception 'Bundling cuma boleh berisi barang jadi, bukan bahan langsung.'
        using hint = 'Keluarkan bahannya dari bundling ini.';
    end if;
    if new.packing_id is not null then
      raise exception 'Bundling cuma boleh berisi barang jadi, bukan bahan packing.'
        using hint = 'Keluarkan packing-nya dari bundling ini.';
    end if;
    if new.komponen_id is null then
      raise exception 'Bundling harus berisi barang jadi.';
    end if;

    select t.nama, t.jenis, t.bundling into v_nama, v_jenis, v_bundling
      from public.template t where t.id = new.komponen_id;
    if not found then
      raise exception 'Barang isi bundling tidak ditemukan.';
    end if;
    if v_bundling then
      raise exception 'Bundling tidak boleh berisi bundling lain: "%" sudah bundling.', v_nama
        using hint = 'Pakai barang jadi biasa sebagai isi bundling.';
    end if;
    if v_jenis is distinct from 'jadi' then
      raise exception 'Bundling cuma boleh berisi barang jadi. "%" masih ½ jadi.', v_nama
        using hint = 'Selesaikan barang itu jadi dulu, baru masukkan ke bundling.';
    end if;
    return new;
  end if;

  -- Barang jadi biasa tetap boleh merakit hasil Proses Barang 3, barang jadi beli, bahan
  -- langsung, dan packing, sama seperti migrasi 0040.
  if new.komponen_id is null then
    return new;
  end if;

  select t.nama, t.jenis, t.dibeli, t.bundling into v_nama, v_jenis, v_dibeli, v_bundling
    from public.template t where t.id = new.komponen_id;
  if not found then
    raise exception 'Komponen tidak ditemukan di template Produksi.';
  end if;
  if v_bundling then
    raise exception '"%" adalah bundling, jadi tidak bisa dipakai sebagai komponen template lain.', v_nama
      using hint = 'Bundling hanya bisa dicatat lewat menu Bundling.';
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

-- === 2. Penjagaan saat jenis atau penanda bundling diubah ===

create or replace function fun.jaga_jenis_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
begin
  if new.dibeli and new.jenis is distinct from 'jadi' then
    raise exception 'Barang jadi yang dibeli harus tetap berjenis barang jadi.'
      using hint = 'Kalau ingin diproduksi sendiri, matikan penanda beli di Input Barang Jadi.';
  end if;

  if new.dibeli and new.bundling then
    raise exception 'Bundling tidak boleh ditandai sebagai barang yang dibeli.'
      using hint = 'Bundling disusun dari barang jadi yang sudah ada.';
  end if;

  if new.bundling and new.jenis is distinct from 'jadi' then
    raise exception 'Bundling harus berjenis barang jadi.'
      using hint = 'Buat bundling lewat menu Produksi > Bundling.';
  end if;

  if new.bundling
     and exists (
       select 1 from public.template_bahan m
        where m.template_id = new.id
          and (m.bahan_id is not null or m.packing_id is not null)
     ) then
    raise exception 'Bundling cuma boleh berisi barang jadi, jadi komposisinya tidak boleh berisi bahan atau packing.'
      using hint = 'Keluarkan bahan dan packing dari bundling ini.';
  end if;

  if new.dibeli
     and exists (select 1 from public.template_bahan m where m.template_id = new.id) then
    raise exception 'Barang jadi yang dibeli tidak boleh punya komposisi.'
      using hint = 'Kosongkan komposisinya dulu, atau matikan penanda beli.';
  end if;

  if old.jenis is not distinct from new.jenis
     and old.dibeli is not distinct from new.dibeli
     and old.bundling is not distinct from new.bundling then
    return new;
  end if;

  if old.jenis is distinct from new.jenis
     and exists (select 1 from public.template_bahan m where m.komponen_id = new.id) then
    raise exception 'Template ini masih dipakai sebagai komponen ½ jadi di template lain, jadi jenisnya tidak bisa diubah.'
      using hint = 'Keluarkan dulu dari komposisi template lain.';
  end if;

  if new.bundling
     and exists (select 1 from public.template_bahan m where m.komponen_id = new.id) then
    raise exception 'Barang ini masih dipakai sebagai isi template lain, jadi tidak bisa dijadikan bundling.'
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

-- === 3. Stok barang jadi ikut membawa penanda bundling ===
-- Halaman Produksi membaca `bundling` dari v_barang_jadi, jadi view 0074 dibuat ulang
-- dengan satu kolom tambahan. Angka stoknya tidak berubah.

drop view if exists public.v_barang_jadi;
create view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0) + coalesce(i.jumlah, 0) + coalesce(u.jumlah, 0)
        - coalesce(r.dibuang, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       t.stok_minimum,
       coalesce(r.dibuang, 0) as rejeck,
       coalesce(i.jumlah, 0)::int as dikembalikan,
       coalesce(u.jumlah, 0) as urai_masuk,
       t.bundling
  from public.template t
  left join (
    select r.template_id, sum(r.jumlah) as diproduksi
      from public.produksi r
     where r.sumber = 'buat'
     group by r.template_id
  ) p on p.template_id = t.id
  left join (
    select r.template_id, sum(r.jumlah) as masuk
      from public.produksi r
     where r.sumber = 'beli'
     group by r.template_id
  ) m on m.template_id = t.id
  left join (
    select b.template_id, sum(b.jumlah) as dikirim
      from public.pengiriman_barang b
     group by b.template_id
  ) k on k.template_id = t.id
  left join (
    select m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
     group by m.komponen_id
  ) s on s.komponen_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.template_id
  ) a on a.template_id = t.id
  left join (
    select n.hasil_template_id as template_id,
           sum(case when n.hasil_tipe = 'barang_jadi' then coalesce(n.baik, n.jumlah) else n.jumlah end) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.hasil_template_id
  ) i on i.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as jumlah
      from public.return_urai_bagian n
     where n.tindakan in ('stok', 'buang')
     group by n.template_id
  ) u on u.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as dibuang
      from public.rejeck_stok n
     group by n.template_id
  ) r on r.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

notify pgrst, 'reload schema';
