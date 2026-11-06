-- 0018_format_paket.sql
-- Format paket: bekal kirim yang dirakit sekali pilih.
--
-- Satu dus jarang jalan sendiri — paket isinya dus + lakban + bubble + label. Tanpa daftar itu,
-- user harus menghitung sendiri berapa roll lakban yang habis untuk 7 dus, dan stok packing
-- tidak pernah berkurang sama sekali. Karena itu packing dipotong lewat SATU TEMPELAN bekal
-- yang bisa dipakai ulang: format paket.
--
-- Kolom `muat` menjawab kejadian di lapangan: satu alamat beli 10 barang, Dus L cuma muat 7,
-- jadi diambil Dus L 1 + Dus M 1. Daftar kirim tetap satu baris per barang (tiga baris untuk
-- satu alamat malah membingungkan yang membaca), dan baris itu menyimpan paket apa + berapa
-- paket yang dipakai.
--
-- Stok packing (`packing.kuantitas`) dipotong dan dipulihkan oleh pemicu di baris kirim, jadi
-- catat / perbaiki / hapus hari / cascade semuanya ikut tanpa menyalin angka ke kolom baru.
-- Harga per paket tidak disimpan: angkanya turun dari `packing.harga`, satu tempat satu arti.

create table public.template_packing (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  -- Muat berapa barang untuk SATU paket. Wajib ditulis: tanpa angka ini aturan "berapa dus yang
  -- dibutuhkan" tidak bisa diperiksa.
  muat int not null check (muat > 0),
  dibuat_pada timestamptz not null default now(),
  constraint template_packing_nama_ada check (nama <> '')
);

create unique index template_packing_nama_unik on public.template_packing (lower(nama));

create table public.template_packing_bagian (
  id uuid primary key default gen_random_uuid(),
  paket_id uuid not null references public.template_packing (id) on delete cascade,
  packing_id uuid not null references public.packing (id) on delete restrict,
  -- Pemakaian untuk SATU paket, dalam satuan beli bahan packing itu (0,25 = seperempat roll
  -- lakban untuk satu dus).
  jumlah numeric(14, 3) not null check (jumlah > 0),
  urutan int not null default 1,
  constraint template_packing_bagian_unik unique (paket_id, packing_id)
);

create index template_packing_bagian_paket_idx on public.template_packing_bagian (paket_id);

grant select, insert, update, delete on public.template_packing, public.template_packing_bagian to authenticated;

alter table public.template_packing enable row level security;
alter table public.template_packing_bagian enable row level security;

create policy baca_paket on public.template_packing for select to authenticated using (true);
create policy tambah_paket on public.template_packing for insert to authenticated with check (true);
create policy ubah_paket on public.template_packing for update to authenticated using (true) with check (true);
create policy hapus_paket on public.template_packing for delete to authenticated using (true);

create policy baca_bagian_paket on public.template_packing_bagian for select to authenticated using (true);
create policy tambah_bagian_paket on public.template_packing_bagian for insert to authenticated with check (true);
create policy ubah_bagian_paket on public.template_packing_bagian for update to authenticated using (true) with check (true);
create policy hapus_bagian_paket on public.template_packing_bagian for delete to authenticated using (true);

-- Baris kirim menyimpan paket apa yang dipakai dan berapa paketnya. Kolomnya boleh kosong:
-- catatan kirim lama tidak pernah memotong stok packing, dan memaksa mereka berisi sekarang
-- berarti memotong stok untuk kejadian yang sudah lewat.
alter table public.pengiriman_barang
  add column paket_id uuid references public.template_packing (id) on delete restrict,
  add column jumlah_paket int not null default 1 check (jumlah_paket > 0);

create index pengiriman_barang_paket_idx on public.pengiriman_barang (paket_id);

-- Potong saat baris masuk, kembalikan saat baris berubah atau hilang. Pemicunya berdiri di
-- baris kirim, jadi menghapus seharian (cascade dari kop hari) mengembalikan semuanya.
create or replace function fun.stok_packing_barang() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
begin
  if tg_op <> 'INSERT' and old.paket_id is not null then
    for v_baris in
      select m.packing_id, m.jumlah * old.jumlah_paket as pakai
        from public.template_packing_bagian m
       where m.paket_id = old.paket_id
    loop
      update public.packing set kuantitas = kuantitas + v_baris.pakai where id = v_baris.packing_id;
    end loop;
  end if;

  if tg_op <> 'DELETE' and new.paket_id is not null then
    for v_baris in
      select m.packing_id, m.jumlah * new.jumlah_paket as pakai
        from public.template_packing_bagian m
       where m.paket_id = new.paket_id
    loop
      update public.packing set kuantitas = kuantitas - v_baris.pakai where id = v_baris.packing_id;
    end loop;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger pengiriman_barang_stok_packing after insert or update or delete on public.pengiriman_barang
  for each row execute function fun.stok_packing_barang();

-- Daftar kirim diperiksa sampai tuntas sebelum satu baris pun masuk: format paket wajib ada
-- untuk baris baru, muatannya cukup, dan stok packingnya masih ada.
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
  v_sisa numeric;
  v_tinggal numeric;
  v_satuan text;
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

    select t.nama into v_nama from public.template t where t.id = v_baris.template_id;
    if not found then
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
      select p.nama, p.muat into v_paket, v_muat
        from public.template_packing p where p.id = v_baris.paket_id;
      if not found then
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
    select p.nama, p.satuan,
           p.kuantitas + coalesce((v_kembali ->> v_bekal.packing_id::text)::numeric, 0)
      into v_paket, v_satuan, v_tinggal
      from public.packing p where p.id = v_bekal.packing_id;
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

-- Simpan satu hari sekaligus. p_barang isinya [{template_id, jumlah, pembeli, paket_id,
-- jumlah_paket}] — urutannya sama seperti yang dilihat user di layar.
create or replace function public.catat_pengiriman(p_tanggal date, p_barang jsonb)
returns public.pengiriman
language plpgsql
security definer
set search_path = public, fun
as $$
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
  if exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal) then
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
$$;

-- Perbaiki hari itu: daftar yang dikirim adalah kondisi akhir yang diinginkan. Baris dengan id
-- tetap dipakai, baris tanpa id baru masuk, baris yang tidak disebut hilang dari hari itu.
create or replace function public.ubah_pengiriman(
  p_id uuid,
  p_tanggal date,
  p_barang jsonb
)
returns public.pengiriman
language plpgsql
security definer
set search_path = public, fun
as $$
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
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if p_tanggal <> v_hasil.tanggal
     and exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal) then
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
$$;

revoke all on function fun.stok_packing_barang() from public, anon;
