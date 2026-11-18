-- 0035_barang_jadi_beli.sql
-- Barang jadi yang dibeli dari produsen lain (mis. seragam sekolah) masuk ke gudang
-- lewat Input Barang Jadi, bukan lewat catatan produksi. Barang ini:
--
--   * template.jenis = 'jadi' dengan template.dibeli = true;
--   * stoknya bertambah dari baris public.produksi bersumber 'beli';
--   * bisa dikirim satuan seperti barang jadi biasa;
--   * bisa dipakai sebagai komponen bundel di Proses Barang 2, Proses Barang 3, dan
--     Template Barang, tetapi tidak boleh di Proses Barang 1.
--
-- Stok tetap dihitung dari catatan, sama seperti sebelumnya: v_barang_jadi menjumlah
-- produksi buatan + barang masuk, lalu dikurangi kiriman dan pemakaian komponen.
-- Tidak ada kolom stok yang disimpan, jadi angka lama tidak perlu dimigrasikan.

-- === 1. Penanda barang jadi yang dibeli ===

alter table public.template
  add column if not exists dibeli boolean not null default false;

comment on column public.template.dibeli is
  'true = barang jadi yang dibeli dari produsen lain; stoknya dari catatan barang masuk, '
  'bukan dari produksi, dan komposisinya harus kosong.';

-- === 2. Catatan barang masuk memakai tabel produksi ===

alter table public.produksi
  add column if not exists sumber text not null default 'buat';

alter table public.produksi drop constraint if exists produksi_sumber_check;
alter table public.produksi
  add constraint produksi_sumber_check check (sumber in ('buat', 'beli'));

comment on column public.produksi.sumber is
  'buat = hasil produksi sendiri; beli = barang jadi yang dibeli dan langsung masuk gudang.';

-- === 3. Stok memisahkan produksi sendiri dan barang masuk ===

create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk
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
  ) s on s.komponen_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim,
       coalesce(s.terpakai, 0) as terpakai,
       coalesce(m.jumlah, 0)::int as masuk
  from (
    select r.tanggal, r.template_id from public.produksi r
    union
    select g.tanggal, b.template_id
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
    union
    select r.tanggal, m.komponen_id
      from public.produksi_setengah m
      join public.produksi r on r.id = m.produksi_id
  ) d
  join public.template t on t.id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     where r.sumber = 'buat'
     group by r.tanggal, r.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     where r.sumber = 'beli'
     group by r.tanggal, r.template_id
  ) m on m.tanggal = d.tanggal and m.template_id = d.template_id
  left join (
    select g.tanggal, b.template_id, sum(b.jumlah) as jumlah
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
     group by g.tanggal, b.template_id
  ) k on k.tanggal = d.tanggal and k.template_id = d.template_id
  left join (
    select r.tanggal, m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
      join public.produksi r on r.id = m.produksi_id
     group by r.tanggal, m.komponen_id
  ) s on s.tanggal = d.tanggal and s.komponen_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

-- === 4. Barang jadi beli boleh menjadi komponen bundel ===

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

  -- Template barang jadi hanya merakit hasil Proses Barang 3 atau barang jadi beli.
  if new.bahan_id is not null and v_jenis_induk = 'jadi' then
    raise exception 'Template barang jadi cuma boleh memakai barang Proses Barang 3, bukan bahan langsung.'
      using hint = 'Pindahkan bahan dan packing-nya ke template Proses Barang 1, 2, atau 3.';
  end if;
  if new.packing_id is not null and v_jenis_induk = 'jadi' then
    raise exception 'Template barang jadi cuma boleh memakai barang Proses Barang 3, bukan bahan packing langsung.'
      using hint = 'Pindahkan packing-nya ke template Proses Barang 1, 2, atau 3.';
  end if;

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

-- === 5. Jenis barang beli tidak bisa diubah menjadi barang setengah jadi ===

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

  if new.jenis = 'jadi'
     and exists (
       select 1 from public.template_bahan m
        where m.template_id = new.id
          and (m.bahan_id is not null or m.packing_id is not null)
     ) then
    raise exception 'Template barang jadi cuma boleh memakai barang Proses Barang 3, jadi komposisinya tidak boleh berisi bahan langsung.'
      using hint = 'Pindahkan bahan dan packing-nya ke template Proses Barang 1, 2, atau 3.';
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

-- === 6. Catat barang jadi yang datang ===

create or replace function public.catat_barang_masuk(
  p_template_id uuid,
  p_jumlah int,
  p_harga numeric,
  p_tanggal date default current_date,
  p_catatan text default ''
)
returns public.produksi
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_template record;
  v_hasil public.produksi;
begin
  if v_uid is null then
    raise exception 'Catatan barang masuk butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah barang yang masuk harus lebih dari nol.';
  end if;

  if p_harga is null or p_harga < 0 then
    raise exception 'Harga beli tidak boleh negatif.';
  end if;

  select t.id, t.nama into v_template
    from public.template t
   where t.id = p_template_id
     and t.pemilik = v_uid
     and t.jenis = 'jadi'
     and t.dibeli;
  if not found then
    raise exception 'Barang jadi itu tidak ditemukan di daftar barang jadi.'
      using hint = 'Buat barangnya dulu di Input Barang Jadi.';
  end if;

  insert into public.produksi
    (tanggal, template_id, template_nama, jumlah, harga_jual, hpp_buah, hpp_total,
     catatan, pembuat_id, sumber, pemilik)
  values
    (coalesce(p_tanggal, current_date), v_template.id, v_template.nama, p_jumlah, null,
     round(p_harga, 2), round(p_harga * p_jumlah, 2), coalesce(p_catatan, ''),
     v_uid, 'beli', v_uid)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_barang_masuk(uuid, int, numeric, date, text) from public, anon;
grant execute on function public.catat_barang_masuk(uuid, int, numeric, date, text) to authenticated;

notify pgrst, 'reload schema';
