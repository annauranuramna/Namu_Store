-- 0034_proses_barang_tiga_tingkat.sql
-- Alur produksi empat tingkat. Bahan masuk lewat Input Bahan Barang dan Input Bahan Packing,
-- lalu diolah bertingkat:
--
--   Proses Barang 1 -> template.jenis = 'setengah'  : bahan barang + bahan packing.
--   Proses Barang 2 -> template.jenis = 'setengah2' : bahan + packing + hasil Proses Barang 1.
--   Proses Barang 3 -> template.jenis = 'setengah3' : bahan + packing + hasil Proses Barang 2.
--   Template Barang -> template.jenis = 'jadi'      : hanya hasil Proses Barang 3.
--
-- Rantainya tetap satu arah: tingkat yang lebih tinggi tidak boleh dipakai tingkat di bawahnya,
-- dan barang jadi tidak boleh menjadi komponen (belum dibuka).
--
-- Perhitungan tidak berubah: HPP tetap penjumlahan komponen. Yang ditambah hanya sumber bahan
-- packing (template_bahan.packing_id), dan pemotongannya memakai lapisan packing yang sudah ada
-- (fun.pakai_lapisan_packing / fun.sinkron_packing), sama seperti bahan.

-- === 1. Kolom jenis menerima 'setengah3' ===

alter table public.template drop constraint if exists template_jenis_check;
alter table public.template
  add constraint template_jenis_check check (jenis in ('jadi', 'setengah', 'setengah2', 'setengah3'));

comment on column public.template.jenis is
  'jadi = produk siap kirim; setengah = Proses Barang 1; setengah2 = Proses Barang 2; '
  'setengah3 = Proses Barang 3.';

-- === 2. Baris komposisi boleh menunjuk bahan packing ===

alter table public.template_bahan
  add column if not exists packing_id uuid references public.packing (id) on delete restrict;

-- Tepat satu sumber per baris: bahan barang, bahan packing, atau template.
alter table public.template_bahan drop constraint if exists template_bahan_satu_sumber;
alter table public.template_bahan
  add constraint template_bahan_satu_sumber check (
    (bahan_id is not null)::int
    + (komponen_id is not null)::int
    + (packing_id is not null)::int = 1
  );

create unique index if not exists template_bahan_packing_unik
  on public.template_bahan (template_id, packing_id) where packing_id is not null;

comment on column public.template_bahan.packing_id is
  'Bahan packing yang dipakai baris ini (bahan_id dan komponen_id kosong).';
comment on column public.template_bahan.per_kemasan is
  'Ukuran potongan yang dipilih template ini (null = ukuran utama di Input Bahan Barang/Packing).';

-- Rujukan kamar ikut mengawasi kolom baru.
drop trigger if exists jaga_rujukan_ruang on public.template_bahan;
create trigger jaga_rujukan_ruang before insert or update on public.template_bahan
  for each row execute function fun.jaga_rujukan_ruang(
    'template', 'template_id',
    'bahan', 'bahan_id',
    'template', 'komponen_id',
    'packing', 'packing_id'
  );

-- === 3. Aturan komposisi per tingkat ===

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

  -- Template barang jadi hanya merakit hasil Proses Barang 3.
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

  select t.nama, t.jenis into v_nama, v_jenis
    from public.template t where t.id = new.komponen_id;
  if not found then
    raise exception 'Komponen tidak ditemukan di template Produksi.';
  end if;
  if v_jenis = 'jadi' then
    raise exception 'Hanya barang ½ jadi yang boleh menjadi komponen, "%" adalah barang jadi.', v_nama;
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

-- === 4. Pindah jenis: template yang masih dipakai tidak boleh digeser ===

create or replace function fun.jaga_jenis_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
begin
  if old.jenis is not distinct from new.jenis then
    return new;
  end if;

  if exists (select 1 from public.template_bahan m where m.komponen_id = new.id) then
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

-- === 5. Catatan pemakaian bahan packing di produksi ===

create table if not exists public.produksi_packing (
  id uuid primary key default gen_random_uuid(),
  produksi_id uuid not null references public.produksi (id) on delete cascade,
  packing_id uuid not null references public.packing (id) on delete restrict,
  packing_nama text not null,
  packing_satuan text not null default '',
  harga numeric(14, 2) not null check (harga >= 0),
  terpakai numeric(14, 3) not null check (terpakai > 0),
  biaya numeric(16, 2) not null check (biaya >= 0),
  urutan int not null default 1,
  pemilik uuid not null default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create index if not exists produksi_packing_produksi_idx on public.produksi_packing (produksi_id);
create index if not exists produksi_packing_packing_idx on public.produksi_packing (packing_id);
create index if not exists produksi_packing_pemilik_idx on public.produksi_packing (pemilik);

alter table public.produksi_packing enable row level security;

-- Ditulis hanya lewat catat_produksi, jadi hanya ada grant baca.
grant select on public.produksi_packing to authenticated;

drop policy if exists baca_packing_produksi on public.produksi_packing;
create policy baca_packing_produksi on public.produksi_packing
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop trigger if exists jaga_pemilik on public.produksi_packing;
create trigger jaga_pemilik before insert or update or delete on public.produksi_packing
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.produksi_packing;
create trigger jaga_akun_aktif before insert or update or delete on public.produksi_packing
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_rujukan_ruang on public.produksi_packing;
create trigger jaga_rujukan_ruang before insert or update on public.produksi_packing
  for each row execute function fun.jaga_rujukan_ruang('produksi', 'produksi_id', 'packing', 'packing_id');

-- === 6. HPP ikut menghitung bahan packing ===

create or replace function fun.hpp_komponen(p_id uuid, p_sisa int default 10)
returns numeric
language plpgsql
stable
set search_path = public, fun
as $$
declare
  v_nama text;
  v_total numeric := 0;
  v_baris record;
  v_hpp numeric;
  v_perlu numeric;
begin
  select t.nama into v_nama from public.template t where t.id = p_id;
  if v_nama is null then
    raise exception 'Komponen tidak ditemukan di template Produksi.';
  end if;

  if p_sisa <= 0 then
    raise exception 'Komposisi "%" melingkar: ada ½ jadi yang memakai dirinya sendiri lewat komposisi.', v_nama;
  end if;

  for v_baris in
    select m.bahan_id, m.komponen_id, m.packing_id, m.jumlah, m.per_kemasan,
           b.nama as bahan_nama, b.harga, b.cara_hitung, b.produk_per_kemasan,
           pk.nama as packing_nama, pk.harga as packing_harga,
           pk.cara_hitung as packing_cara, pk.paket_per_kemasan
      from public.template_bahan m
      left join public.bahan b on b.id = m.bahan_id
      left join public.packing pk on pk.id = m.packing_id
     where m.template_id = p_id
  loop
    if v_baris.komponen_id is not null then
      -- HPP per buah: catatan produksi terakhir komponen itu; kalau belum pernah diproduksi,
      -- hitung dari komposisinya sendiri (boleh bertingkat, siklus ditolak lewat p_sisa).
      select p.hpp_buah into v_hpp
        from public.produksi p
       where p.template_id = v_baris.komponen_id
       order by p.tanggal desc, p.dibuat_pada desc
       limit 1;
      if v_hpp is null then
        v_hpp := fun.hpp_komponen(v_baris.komponen_id, p_sisa - 1);
      end if;
      v_total := v_total + v_hpp * coalesce(v_baris.jumlah, 0);
    elsif v_baris.packing_id is not null then
      v_perlu := fun.perlu_bahan(
        v_baris.packing_cara,
        coalesce(v_baris.per_kemasan, v_baris.paket_per_kemasan),
        v_baris.jumlah,
        1,
        v_baris.packing_nama
      );
      v_total := v_total + v_perlu * coalesce(v_baris.packing_harga, 0);
    else
      v_perlu := fun.perlu_bahan(
        v_baris.cara_hitung,
        case when v_baris.cara_hitung = 'kemasan'
             then coalesce(v_baris.per_kemasan, v_baris.produk_per_kemasan)
             else null end,
        v_baris.jumlah,
        1,
        v_baris.bahan_nama
      );
      v_total := v_total + v_perlu * coalesce(v_baris.harga, 0);
    end if;
  end loop;

  return round(v_total, 2);
end;
$$;

revoke all on function fun.hpp_komponen(uuid, int) from public, anon;

-- === 7. catat_produksi memotong stok bahan packing ===

drop function if exists public.catat_produksi(uuid, int, date, text, numeric);

create function public.catat_produksi(
  p_template_id uuid,
  p_jumlah int,
  p_tanggal date default current_date,
  p_catatan text default '',
  p_harga_jual numeric default null
)
returns public.produksi
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_template record;
  v_perlu numeric;
  v_biaya numeric;
  v_harga numeric;
  v_rinci jsonb;
  v_total numeric := 0;
  v_kurang text := '';
  v_satuan text;
  v_urut int := 0;
  v_hasil public.produksi;
  v_hpp_piece numeric;
  v_sisa numeric;
  v_diproduksi_k numeric;
  v_dikirim_k numeric;
  v_terpakai_k numeric;
  v_ada_komponen boolean := false;
  v_ada_packing boolean := false;
begin
  if v_uid is null then
    raise exception 'Catatan produksi butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah produk yang dibuat harus lebih dari nol.';
  end if;

  if p_harga_jual is not null and p_harga_jual < 0 then
    raise exception 'Harga jual tidak boleh negatif.';
  end if;

  select t.id, t.nama into v_template from public.template t where t.id = p_template_id
     and t.pemilik = v_uid;
  if not found then
    raise exception 'Template tidak ditemukan.';
  end if;

  -- Periksa dulu tanpa mengubah apa pun, supaya semua bahan yang kurang muncul sekaligus.
  for v_baris in
    select b.id, b.nama, b.satuan, b.kuantitas, b.cara_hitung,
           case when b.cara_hitung = 'kemasan'
                then coalesce(m.per_kemasan, b.produk_per_kemasan)
                else null end as per_kemasan,
           m.jumlah as pemakaian
      from public.template_bahan m
      join public.bahan b on b.id = m.bahan_id
     where m.template_id = p_template_id
     order by m.urutan, b.nama
     for update of b
  loop
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);
    if v_baris.kuantitas < v_perlu then
      v_satuan := case when v_baris.satuan = '' then '' else ' ' || v_baris.satuan end;
      v_kurang := v_kurang || case when v_kurang = '' then '' else '; ' end
        || v_baris.nama || ': perlu ' || fun.angka_id(v_perlu) || v_satuan
        || ', sisa ' || fun.angka_id(v_baris.kuantitas) || v_satuan
        || ', kurang ' || fun.angka_id(v_perlu - v_baris.kuantitas) || v_satuan;
    end if;
  end loop;

  -- Bahan packing diperiksa dengan takaran yang sama seperti di Input Bahan Packing.
  for v_baris in
    select pk.id, pk.nama, pk.satuan, pk.kuantitas, pk.cara_hitung,
           case when pk.cara_hitung = 'kemasan'
                then coalesce(m.per_kemasan, pk.paket_per_kemasan)
                else null end as per_kemasan,
           m.jumlah as pemakaian
      from public.template_bahan m
      join public.packing pk on pk.id = m.packing_id
     where m.template_id = p_template_id
     order by m.urutan, pk.nama
     for update of pk
  loop
    v_ada_packing := true;
    if v_baris.cara_hitung = 'kemasan'
       and (v_baris.per_kemasan is null or v_baris.per_kemasan <= 0) then
      raise exception 'Bahan packing "%": isi dulu 1 kemasan untuk berapa paket di Input Bahan Packing.', v_baris.nama;
    end if;
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);
    if v_baris.kuantitas < v_perlu then
      v_satuan := case when v_baris.satuan = '' then '' else ' ' || v_baris.satuan end;
      v_kurang := v_kurang || case when v_kurang = '' then '' else '; ' end
        || v_baris.nama || ': perlu ' || fun.angka_id(v_perlu) || v_satuan
        || ', sisa ' || fun.angka_id(v_baris.kuantitas) || v_satuan
        || ', kurang ' || fun.angka_id(v_perlu - v_baris.kuantitas) || v_satuan;
    end if;
  end loop;

  -- Komponen ½ jadi diperiksa sesudah bahan, dan baris template komponennya dikunci supaya dua
  -- produksi yang memakai ½ jadi yang sama tidak bisa sama-sama lolos lalu menembus stok.
  for v_baris in
    select t.id, t.nama, m.jumlah as pemakaian
      from public.template_bahan m
      join public.template t on t.id = m.komponen_id
     where m.template_id = p_template_id
     order by m.urutan, t.nama
     for update of t
  loop
    v_ada_komponen := true;
    if v_baris.pemakaian is null or v_baris.pemakaian <= 0 then
      raise exception 'Komponen "%": tulis dulu kebutuhannya untuk 1 produk.', v_baris.nama;
    end if;

    v_perlu := trim_scale(v_baris.pemakaian * p_jumlah);
    select coalesce(sum(p.jumlah), 0) into v_diproduksi_k
      from public.produksi p where p.template_id = v_baris.id;
    select coalesce(sum(b.jumlah), 0) into v_dikirim_k
      from public.pengiriman_barang b where b.template_id = v_baris.id;
    select coalesce(sum(s.terpakai), 0) into v_terpakai_k
      from public.produksi_setengah s where s.komponen_id = v_baris.id;
    v_sisa := v_diproduksi_k - v_dikirim_k - v_terpakai_k;

    if v_sisa < v_perlu then
      v_kurang := v_kurang || case when v_kurang = '' then '' else '; ' end
        || v_baris.nama || ': perlu ' || fun.angka_id(v_perlu) || ' buah'
        || ', sisa ' || fun.angka_id(v_sisa) || ' buah'
        || ', kurang ' || fun.angka_id(v_perlu - v_sisa) || ' buah';
    end if;
  end loop;

  if v_kurang <> '' then
    if v_ada_komponen or v_ada_packing then
      raise exception 'Stok belum cukup — %', v_kurang;
    end if;
    raise exception 'Bahan belum cukup — %', v_kurang;
  end if;

  insert into public.produksi (tanggal, template_id, template_nama, jumlah, harga_jual, catatan, pembuat_id)
  values (coalesce(p_tanggal, current_date), v_template.id, v_template.nama, p_jumlah,
          case when p_harga_jual is null then null else round(p_harga_jual, 2) end,
          coalesce(p_catatan, ''), v_uid)
  returning * into v_hasil;

  for v_baris in
    select b.id, b.nama, b.satuan, b.cara_hitung,
           case when b.cara_hitung = 'kemasan'
                then coalesce(m.per_kemasan, b.produk_per_kemasan)
                else null end as per_kemasan,
           m.jumlah as pemakaian
      from public.template_bahan m
      join public.bahan b on b.id = m.bahan_id
     where m.template_id = p_template_id
     order by m.urutan, b.nama
  loop
    v_urut := v_urut + 1;
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);

    -- Yang dipotong adalah lapisan tertua lebih dulu, dan biayanya dijumlah dari lapisan yang
    -- benar-benar keluar. Jadi 5 dari stok 1.000 dan 5 dari stok 2.000 berbiaya 15.000, bukan
    -- 10 x 1.500.
    v_rinci := fun.pakai_lapisan_bahan(v_baris.id, v_perlu);
    select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0)
      into v_biaya
      from jsonb_array_elements(v_rinci) x;
    v_biaya := round(v_biaya, 2);
    v_harga := case when v_perlu > 0 then round(v_biaya / v_perlu, 2) else 0 end;

    perform fun.sinkron_bahan(v_baris.id);

    v_total := v_total + v_biaya;

    insert into public.produksi_bahan
      (produksi_id, bahan_id, bahan_nama, bahan_satuan, harga, terpakai, biaya, urutan)
    values
      (v_hasil.id, v_baris.id, v_baris.nama, v_baris.satuan, v_harga, v_perlu, v_biaya, v_urut);
  end loop;

  -- Bahan packing memakai lapisan yang sama seperti bekal kirim, jadi harga yang dibekukan di
  -- catatan produksi adalah harga lapisan yang benar-benar keluar.
  for v_baris in
    select pk.id, pk.nama, pk.satuan, pk.cara_hitung,
           case when pk.cara_hitung = 'kemasan'
                then coalesce(m.per_kemasan, pk.paket_per_kemasan)
                else null end as per_kemasan,
           m.jumlah as pemakaian
      from public.template_bahan m
      join public.packing pk on pk.id = m.packing_id
     where m.template_id = p_template_id
     order by m.urutan, pk.nama
  loop
    v_urut := v_urut + 1;
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);

    v_rinci := fun.pakai_lapisan_packing(v_baris.id, v_perlu);
    select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0)
      into v_biaya
      from jsonb_array_elements(v_rinci) x;
    v_biaya := round(v_biaya, 2);
    v_harga := case when v_perlu > 0 then round(v_biaya / v_perlu, 2) else 0 end;

    perform fun.sinkron_packing(v_baris.id);

    v_total := v_total + v_biaya;

    insert into public.produksi_packing
      (produksi_id, packing_id, packing_nama, packing_satuan, harga, terpakai, biaya, urutan)
    values
      (v_hasil.id, v_baris.id, v_baris.nama, v_baris.satuan, v_harga, v_perlu, v_biaya, v_urut);
  end loop;

  for v_baris in
    select t.id, t.nama, m.jumlah as pemakaian
      from public.template_bahan m
      join public.template t on t.id = m.komponen_id
     where m.template_id = p_template_id
     order by m.urutan, t.nama
  loop
    v_urut := v_urut + 1;
    v_perlu := trim_scale(v_baris.pemakaian * p_jumlah);

    -- HPP per buah: catatan produksi terakhir komponen itu; kalau belum pernah diproduksi,
    -- dihitung dari komposisinya. Angkanya dibekukan di baris produksi_setengah.
    select p.hpp_buah into v_hpp_piece
      from public.produksi p
     where p.template_id = v_baris.id
     order by p.tanggal desc, p.dibuat_pada desc
     limit 1;
    if v_hpp_piece is null then
      v_hpp_piece := fun.hpp_komponen(v_baris.id, 10);
    end if;

    v_biaya := round(v_perlu * v_hpp_piece, 2);
    v_total := v_total + v_biaya;

    insert into public.produksi_setengah
      (produksi_id, komponen_id, komponen_nama, terpakai, biaya, urutan)
    values
      (v_hasil.id, v_baris.id, v_baris.nama, v_perlu, v_biaya, v_urut);
  end loop;

  update public.produksi
     set hpp_total = v_total,
         hpp_buah = round(v_total / p_jumlah, 2)
   where id = v_hasil.id
  returning * into v_hasil;

  if p_harga_jual is not null then
    update public.template set harga_jual = round(p_harga_jual, 2) where id = v_template.id;
  end if;

  return v_hasil;
end;
$$;

revoke all on function public.catat_produksi(uuid, int, date, text, numeric) from public, anon;
grant execute on function public.catat_produksi(uuid, int, date, text, numeric) to authenticated;

-- Notify PostgREST supaya perubahan skema terbaca aplikasi tanpa buka-tutup.
notify pgrst, 'reload schema';
