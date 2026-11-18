-- 0032_setengah_jadi.sql
-- Template barang ½ jadi, dan komposisi yang boleh memakainya.
--
-- Alur lengkap: bahan masuk lewat Daftar Bahan, lalu "Proses Barang" mencatat produksi barang
-- ½ jadi (mis. body celengan dari 4 lembar triplek, lalu tutup, dan seterusnya), lalu template
-- barang jadi merakit ½ jadi itu menjadi 1 barang. Jadi komposisi template tidak lagi berisi
-- bahan saja: satu baris boleh menunjuk bahan ATAU template ½ jadi lain.
--
--   * template.jenis = 'jadi' (bawaan, data lama otomatis jadi) atau 'setengah'.
--   * template_bahan.komponen_id = baris komposisi yang menunjuk template ½ jadi (bahan_id
--     kosong). Angka pemakaian tetap di kolom jumlah yang sama: untuk komponen artinya berapa
--     buah ½ jadi untuk 1 produk.
--   * produksi_setengah = catatan pemotongan stok ½ jadi tiap produksi (nama dan biaya dibekukan,
--     seperti produksi_bahan). Stok ½ jadi dihitung dari catatan: produksi masuk, produksi lain
--     yang memakainya dan kiriman keluar.
--   * v_barang_jadi ikut menghitung "terpakai", jadi stok ½ jadi yang sudah dirakit tidak
--     terlihat masih ada; v_stok_harian ikut mencatat hari pemakaiannya.
--   * fun.hpp_komponen menghitung HPP 1 buah ½ jadi dari komposisinya (boleh bertingkat, siklus
--     ditolak) — dipakai hanya kalau ½ jadi itu belum pernah diproduksi.
--   * catat_produksi ikut memotong stok ½ jadi, dan menolak bila stoknya kurang.

-- === 1. Jenis template ===

alter table public.template
  add column if not exists jenis text not null default 'jadi'
  check (jenis in ('jadi', 'setengah'));

comment on column public.template.jenis is
  'jadi = produk siap kirim; setengah = barang ½ jadi yang dirakit template lain.';

-- Template yang masih dipakai sebagai komponen tidak boleh digeser menjadi barang jadi.
create or replace function fun.jaga_jenis_template() returns trigger
language plpgsql
set search_path = public, fun
as $$
begin
  if old.jenis = 'setengah' and new.jenis = 'jadi'
     and exists (select 1 from public.template_bahan m where m.komponen_id = new.id) then
    raise exception 'Template ini masih dipakai sebagai komponen ½ jadi, jadi tidak bisa diubah menjadi barang jadi.'
      using hint = 'Keluarkan dulu dari komposisi template lain.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_jenis_template() from public, anon;

create trigger template_jaga_jenis before update on public.template
  for each row execute function fun.jaga_jenis_template();

-- === 2. Baris komposisi boleh menunjuk template ½ jadi ===

alter table public.template_bahan drop constraint if exists template_bahan_unik;
alter table public.template_bahan alter column bahan_id drop not null;
alter table public.template_bahan
  add column if not exists komponen_id uuid references public.template (id) on delete restrict;

alter table public.template_bahan
  add constraint template_bahan_satu_sumber check ((bahan_id is null) <> (komponen_id is null));
alter table public.template_bahan
  add constraint template_bahan_bukan_diri check (template_id is distinct from komponen_id);

create unique index if not exists template_bahan_bahan_unik
  on public.template_bahan (template_id, bahan_id) where bahan_id is not null;
create unique index if not exists template_bahan_komponen_unik
  on public.template_bahan (template_id, komponen_id) where komponen_id is not null;

comment on column public.template_bahan.komponen_id is
  'Template ½ jadi yang dipakai baris ini (bahan_id kosong).';

-- Komponen harus barang ½ jadi; barang jadi tidak boleh masuk komposisi.
create or replace function fun.jaga_komponen_setengah() returns trigger
language plpgsql
set search_path = public, fun
as $$
declare
  v_nama text;
  v_jenis text;
begin
  if new.komponen_id is not null then
    select t.nama, t.jenis into v_nama, v_jenis
      from public.template t where t.id = new.komponen_id;
    if not found then
      raise exception 'Komponen tidak ditemukan di template Produksi.';
    end if;
    if v_jenis is distinct from 'setengah' then
      raise exception 'Hanya barang ½ jadi yang boleh menjadi komponen — "%" adalah barang jadi.', v_nama;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_komponen_setengah() from public, anon;

create trigger template_bahan_jaga_komponen before insert or update on public.template_bahan
  for each row execute function fun.jaga_komponen_setengah();

-- Rujukan kamar ikut mengawasi kolom baru; baris bahan biasa tidak terpengaruh karena
-- komponen_id yang kosong dilewati.
drop trigger if exists jaga_rujukan_ruang on public.template_bahan;
create trigger jaga_rujukan_ruang before insert or update on public.template_bahan
  for each row execute function fun.jaga_rujukan_ruang('template', 'template_id', 'bahan', 'bahan_id', 'template', 'komponen_id');

-- === 3. Catatan pemakaian ½ jadi ===

create table public.produksi_setengah (
  id uuid primary key default gen_random_uuid(),
  produksi_id uuid not null references public.produksi (id) on delete cascade,
  komponen_id uuid not null references public.template (id) on delete restrict,
  komponen_nama text not null,
  terpakai numeric(14, 3) not null check (terpakai > 0),
  biaya numeric(16, 2) not null check (biaya >= 0),
  urutan int not null default 1,
  pemilik uuid not null default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create index produksi_setengah_produksi_idx on public.produksi_setengah (produksi_id);
create index produksi_setengah_komponen_idx on public.produksi_setengah (komponen_id);
create index produksi_setengah_pemilik_idx on public.produksi_setengah (pemilik);

alter table public.produksi_setengah enable row level security;

-- Ditulis hanya lewat catat_produksi, jadi hanya ada grant baca — sama seperti produksi_bahan.
grant select on public.produksi_setengah to authenticated;

create policy baca_setengah on public.produksi_setengah
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop trigger if exists jaga_pemilik on public.produksi_setengah;
create trigger jaga_pemilik before insert or update or delete on public.produksi_setengah
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.produksi_setengah;
create trigger jaga_akun_aktif before insert or update or delete on public.produksi_setengah
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_rujukan_ruang on public.produksi_setengah;
create trigger jaga_rujukan_ruang before insert or update on public.produksi_setengah
  for each row execute function fun.jaga_rujukan_ruang('produksi', 'produksi_id', 'template', 'komponen_id');

-- === 4. Stok barang jadi dan ½ jadi ikut dikurangi yang terpakai ===

-- Kolom stok berubah dari bilangan bulat menjadi pecahan (½ jadi boleh terpakai 0,5 buah),
-- dan create or replace tidak boleh mengubah tipe kolom, jadi view ini dibuang lalu dibuat
-- ulang. Tidak ada view lain yang bergantung padanya.
drop view if exists public.v_barang_jadi;

create view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis
  from public.template t
  left join (
    select r.template_id, sum(r.jumlah) as diproduksi
      from public.produksi r
     group by r.template_id
  ) p on p.template_id = t.id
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

-- Stok harian ikut mencatat hari pemakaian ½ jadi, supaya tabel harian tidak diam saja saat
-- ½ jadi dirakit menjadi barang.
create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim,
       coalesce(s.terpakai, 0) as terpakai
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
     group by r.tanggal, r.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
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

-- === 5. Pengiriman tidak boleh menembus stok yang sudah terpakai ===

create or replace function fun.jaga_stok_jadi() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_diproduksi numeric;
  v_dikirim numeric;
  v_terpakai numeric;
  v_sisa numeric;
begin
  -- Template palsu tidak diproses di sini: foreign key di tabel pengiriman_barang yang
  -- menolak, supaya pesannya tetap satu dan tidak dobel dengan pesan stok.
  select t.nama into v_nama from public.template t where t.id = new.template_id;
  if not found then
    return new;
  end if;

  select coalesce(sum(p.jumlah), 0) into v_diproduksi
    from public.produksi p where p.template_id = new.template_id;
  select coalesce(sum(b.jumlah), 0) into v_dikirim
    from public.pengiriman_barang b
   where b.template_id = new.template_id
     and b.id <> new.id;
  select coalesce(sum(s.terpakai), 0) into v_terpakai
    from public.produksi_setengah s
   where s.komponen_id = new.template_id;
  v_sisa := v_diproduksi - v_dikirim - v_terpakai;

  if new.jumlah > v_sisa then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
      v_nama, fun.angka_id(v_sisa), fun.angka_id(new.jumlah::numeric)
      using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_stok_jadi() from public, anon;

create or replace function fun.periksa_barang_kirim(p_barang jsonb, p_hari uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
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
  v_terpakai_jadi numeric;
  v_sisa numeric;
  v_tinggal numeric;
  v_satuan text;
  v_pemilik uuid;
  v_pemilik_ruang uuid;
begin
  if p_barang is null or jsonb_typeof(p_barang) <> 'array' or jsonb_array_length(p_barang) = 0 then
    raise exception 'Tulis dulu daftar barang yang dikirim.';
  end if;

  -- Rujukan harus berada di kamar yang sama dengan hari yang sedang ditulis. Admin yang
  -- mengubah hari akun lain memakai resep dan paket kamar akun itu, bukan kamar admin sendiri.
  select k.pemilik into v_pemilik_ruang from public.pengiriman k where k.id = p_hari;
  v_pemilik_ruang := coalesce(v_pemilik_ruang, auth.uid());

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
    if not found or v_pemilik <> v_pemilik_ruang then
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
      if not found or v_pemilik <> v_pemilik_ruang then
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
  -- tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat dan belum terpakai.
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
    select coalesce(sum(s.terpakai), 0) into v_terpakai_jadi
      from public.produksi_setengah s
     where s.komponen_id = v_produk.template_id;
    v_sisa := v_diproduksi - v_dikirim - v_terpakai_jadi;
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
    if not found or v_pemilik <> v_pemilik_ruang then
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
$$;

revoke all on function fun.periksa_barang_kirim(jsonb, uuid) from public, anon;

-- === 6. HPP ½ jadi dihitung dari komposisinya bila belum pernah diproduksi ===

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
    select m.bahan_id, m.komponen_id, m.jumlah, m.per_kemasan,
           b.nama as bahan_nama, b.harga, b.cara_hitung, b.produk_per_kemasan
      from public.template_bahan m
      left join public.bahan b on b.id = m.bahan_id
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

-- === 7. catat_produksi memotong stok ½ jadi ===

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
    if v_ada_komponen then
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

-- Notify PostgREST supaya kolom/tabel baru terbaca aplikasi tanpa buka-tutup.
notify pgrst, 'reload schema';
