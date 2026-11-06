-- 0017_pengiriman_harian.sql
-- Satu catatan kirim = satu hari berisi beberapa barang.
--
-- Bentuk lama menyuruh user menulis satu baris form untuk tiap produk: kirim 3 jenis barang
-- berarti 3 kali buka form dan 3 kali tekan simpan. Di lapangan yang terjadi sebaliknya —
-- satu hari, satu daftar barang, sekali simpan. Karena itu tabel `pengiriman` turun jabatan
-- jadi kop hari (tanggal + siapa yang mencatat) dan isi daftar pindah ke tabel baru,
-- `pengiriman_barang`.
--
-- Catatan return ikut pindah: sekarang menempel pada SATU BARIS barang, bukan pada seharian.
-- Nama produk berhenti disimpan di return_barang karena barisnya sudah menyimpan namanya —
-- satu angka, satu tempat.
--
-- Menulis hari tidak lagi boleh dilakukan langsung ke tabel. Semuanya lewat fungsi
-- catat_pengiriman / ubah_pengiriman / hapus_pengiriman supaya satu daftar diperiksa sampai
-- tuntas sebelum ada satu baris pun yang masuk, sama seperti catat_produksi.

-- Pemicu lama menempel pada bentuk lama; dilepas dulu supaya kolom-kolomnya boleh dipindah.
drop trigger if exists pengiriman_jaga_return on public.pengiriman;
drop function if exists fun.jaga_pengiriman();
drop trigger if exists pengiriman_jaga_stok on public.pengiriman;
drop function if exists fun.jaga_stok_jadi();
drop view if exists public.v_barang_jadi;

-- FK return masih menunjuk ke id lama. Id lama itulah yang nanti jadi id baris barang, jadi
-- constraint-nya dilepas sekarang dan dipasang lagi di kolom baru tanpa mengubah isinya.
drop index if exists public.return_barang_pengiriman_idx;
alter table public.return_barang drop constraint if exists return_barang_pengiriman_id_fkey;

create table public.pengiriman_barang (
  id uuid primary key default gen_random_uuid(),
  pengiriman_id uuid not null references public.pengiriman (id) on delete cascade,
  template_id uuid not null references public.template (id) on delete restrict,
  -- Nama dibekukan seperti di catatan produksi: mengganti nama template besok tidak mengubah
  -- apa yang sudah berangkat kemarin.
  template_nama text not null,
  jumlah int not null check (jumlah > 0),
  pembeli text not null default '',
  urutan int not null default 1,
  -- Satu produk untuk satu pembeli cukup ditulis sekali dalam sehari; kalau jumlahnya kurang,
  -- barisnya yang dinaikkan, bukan duplikatnya yang bertambah.
  constraint pengiriman_barang_baris_unik unique (pengiriman_id, template_id, pembeli)
);

create index pengiriman_barang_kirim_idx on public.pengiriman_barang (pengiriman_id);
create index pengiriman_barang_template_idx on public.pengiriman_barang (template_id);

-- === pindahkan isi catatan lama ===
-- Kolom lama dilonggarkan sebentar supaya kop hari (yang tidak punya produk) bisa masuk ke
-- tabel yang sama selama migrasi berjalan.
alter table public.pengiriman alter column template_id drop not null;
alter table public.pengiriman alter column template_nama drop not null;
alter table public.pengiriman alter column jumlah drop not null;

-- Satu kop per tanggal, memakai tanggal tertua hari itu sebagai tanggal dibuat.
insert into public.pengiriman (id, tanggal, dicatat_id, dibuat_pada)
select gen_random_uuid(), x.tanggal, x.dicatat_id, x.dibuat_pada
  from (
    select k.tanggal,
           (array_agg(k.dicatat_id) filter (where k.dicatat_id is not null))[1] as dicatat_id,
           min(k.dibuat_pada) as dibuat_pada
      from public.pengiriman k
     group by k.tanggal
  ) x;

-- Tiap catatan lama jadi satu baris barang; id-nya ikut dibawa supaya catatan return yang
-- sudah ada tetap menunjuk ke barang yang sama.
insert into public.pengiriman_barang
  (id, pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan)
select k.id, h.id, k.template_id, k.template_nama, k.jumlah, k.pembeli,
       row_number() over (partition by k.tanggal order by k.dibuat_pada, k.id)
  from public.pengiriman k
  join public.pengiriman h on h.tanggal = k.tanggal and h.template_id is null
 where k.template_id is not null;

delete from public.pengiriman where template_id is not null;

alter table public.pengiriman
  drop column template_id,
  drop column template_nama,
  drop column jumlah,
  drop column pembeli;

-- Satu hari cuma boleh punya satu catatan — itu inti bentuk baru ini.
drop index if exists public.pengiriman_tanggal_idx;
create unique index pengiriman_tanggal_unik on public.pengiriman (tanggal);

-- Return sekarang menempel pada baris barang.
alter table public.return_barang rename column pengiriman_id to pengiriman_barang_id;
alter table public.return_barang
  add constraint return_barang_pengiriman_barang_id_fkey
  foreign key (pengiriman_barang_id) references public.pengiriman_barang (id) on delete restrict;
alter table public.return_barang drop column template_nama;
create index return_barang_barang_idx on public.return_barang (pengiriman_barang_id);

-- === hanya fungsi yang boleh menulis ===
revoke insert, update, delete on public.pengiriman from authenticated;
grant select on public.pengiriman_barang to authenticated;

alter table public.pengiriman_barang enable row level security;
create policy baca_pengiriman_barang on public.pengiriman_barang for select to authenticated using (true);

drop policy if exists tambah_pengiriman on public.pengiriman;
drop policy if exists ubah_pengiriman on public.pengiriman;
drop policy if exists hapus_pengiriman on public.pengiriman;

-- Baris yang sudah punya catatan return tidak boleh diubah atau dihapus dari halaman lain:
-- hitungan "berapa yang balik" nyambung ke baris itu, bukan ke hari.
create or replace function fun.jaga_barang_kirim() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  -- Yang berubah cuma urutan tampil tidak menyentuh angka apa pun, jadi tetap boleh —
  -- misalnya hari itu disusun ulang tanpa mengubah satu jumlah pun.
  if tg_op = 'UPDATE'
     and new.jumlah = old.jumlah
     and new.template_id = old.template_id
     and new.pembeli = old.pembeli then
    return new;
  end if;
  if exists (select 1 from public.return_barang r where r.pengiriman_barang_id = old.id) then
    raise exception 'Barang ini sudah punya catatan return. Hapus catatan return-nya dulu kalau memang salah catat.';
  end if;
  -- Pada DELETE, NEW kosong, jadi yang harus dikembalikan OLD — kalau NEW, DELETE-nya malah
  -- dilewati diam-diam.
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger pengiriman_barang_jaga_return before update or delete on public.pengiriman_barang
  for each row execute function fun.jaga_barang_kirim();

-- Stok barang jadi tidak pernah disimpan; angkanya diturunkan dari catatan. Trigger ini
-- berdiri di baris barang supaya dua baris produk yang sama dalam satu hari tetap dihitung
-- bersama.
create or replace function fun.jaga_stok_jadi() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_diproduksi int;
  v_dikirim int;
  v_sisa int;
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
  v_sisa := v_diproduksi - v_dikirim;

  if new.jumlah > v_sisa then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
      v_nama, fun.angka_id(v_sisa::numeric), fun.angka_id(new.jumlah::numeric)
      using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
  end if;
  return new;
end;
$$;

create trigger pengiriman_barang_jaga_stok before insert or update on public.pengiriman_barang
  for each row execute function fun.jaga_stok_jadi();

-- View stok barang jadi: produksi memasukkan, daftar kirim mengeluarkan.
create view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) - coalesce(k.dikirim, 0))::int as stok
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
  ) k on k.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

-- === periksa satu daftar barang sekali saja ===
-- Dipakai catat_pengiriman dan ubah_pengiriman supaya pesan yang muncul sama persis di kedua
-- jalan. Mengembalikan daftar yang sudah bersih: id (bila barisnya sudah ada), urutan, template,
-- nama beku, jumlah bulat, dan pembeli yang sudah dirapikan.
create or replace function fun.periksa_barang_kirim(p_barang jsonb, p_hari uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
  v_nama text;
  v_bulat int;
  v_kunci text;
  v_terpakai text[] := '{}';
  v_urut int := 0;
  v_daftar jsonb := '[]'::jsonb;
  v_total jsonb := '{}'::jsonb;
  v_diproduksi numeric;
  v_dikirim numeric;
  v_sisa numeric;
begin
  if p_barang is null or jsonb_typeof(p_barang) <> 'array' or jsonb_array_length(p_barang) = 0 then
    raise exception 'Tulis dulu daftar barang yang dikirim.';
  end if;

  for v_baris in
    select x.id, x.template_id, x.jumlah, x.pembeli
      from jsonb_to_recordset(p_barang) as x(id uuid, template_id uuid, jumlah numeric, pembeli text)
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
      'pembeli', btrim(coalesce(v_baris.pembeli, ''))
    ));
  end loop;

  -- Sisa stok dicek per produk, bukan per baris: dua baris produk yang sama (beda pembeli)
  -- tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat.
  for v_baris in
    select (kv.key)::uuid as template_id, kv.value::int as jumlah
      from jsonb_each_text(v_total) as kv
  loop
    select coalesce(sum(p.jumlah), 0) into v_diproduksi
      from public.produksi p where p.template_id = v_baris.template_id;
    select coalesce(sum(b.jumlah), 0) into v_dikirim
      from public.pengiriman_barang b
     where b.template_id = v_baris.template_id
       and (p_hari is null or b.pengiriman_id <> p_hari);
    v_sisa := v_diproduksi - v_dikirim;
    if v_baris.jumlah > v_sisa then
      select t.nama into v_nama from public.template t where t.id = v_baris.template_id;
      raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
        v_nama, fun.angka_id(v_sisa), fun.angka_id(v_baris.jumlah::numeric)
        using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
    end if;
  end loop;

  return v_daftar;
end;
$$;

-- Simpan satu hari sekaligus. p_barang isinya [{template_id, jumlah, pembeli}] — urutannya
-- sama seperti yang dilihat user di layar.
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
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text)
  loop
    insert into public.pengiriman_barang
      (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan)
    values (v_hasil.id, v_baris.template_id, v_baris.template_nama, v_baris.jumlah, v_baris.pembeli,
            v_baris.urutan);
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
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text)
  loop
    if v_baris.id is null then
      insert into public.pengiriman_barang
        (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan)
      values (p_id, v_baris.template_id, v_baris.template_nama, v_baris.jumlah, v_baris.pembeli,
              v_baris.urutan);
      continue;
    end if;

    select b.template_id, b.jumlah, b.pembeli, b.urutan into v_lama
      from public.pengiriman_barang b where b.id = v_baris.id;

    -- Baris yang persis sama dibiarkan tidak disentuh: pemicu pengaman menolak sentuhan pada
    -- baris yang sudah di-return, padahal di sini tidak ada yang diubah.
    if row(v_lama.template_id, v_lama.jumlah, v_lama.pembeli, v_lama.urutan)
       is distinct from row(v_baris.template_id, v_baris.jumlah, v_baris.pembeli, v_baris.urutan) then
      update public.pengiriman_barang
         set template_id = v_baris.template_id,
             template_nama = v_baris.template_nama,
             jumlah = v_baris.jumlah,
             pembeli = v_baris.pembeli,
             urutan = v_baris.urutan
       where id = v_baris.id;
    end if;
  end loop;

  delete from public.pengiriman_barang b
   where b.pengiriman_id = p_id
     and not exists (
       select 1 from jsonb_to_recordset(v_daftar) as x(id uuid) where x.id = b.id
     );

  return v_hasil;
end;
$$;

-- Menghapus hari = menghapus kop-nya; barisnya ikut terhapus karena cascade. Baris yang sudah
-- punya catatan return ditahan pemicu, sehingga seluruh penghapusan batal dan tidak ada hari
-- yang tinggal setengah.
create or replace function public.hapus_pengiriman(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if auth.uid() is null then
    raise exception 'Hapus catatan kirim butuh akun yang login.';
  end if;
  if not exists (select 1 from public.pengiriman k where k.id = p_id) then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  delete from public.pengiriman where id = p_id;
end;
$$;

-- Return sekarang menunjuk satu baris barang, jadi kolom nama produknya tidak diperlukan lagi.
-- Parameter pertama ikut berganti nama, dan PostgreSQL tidak boleh mengganti nama parameter dari
-- fungsi yang sudah ada — jadi fungsinya dihapus dulu, lalu dibuat ulang.
drop function if exists public.catat_return(uuid, int, jsonb, date, text);

create or replace function public.catat_return(
  p_pengiriman_barang_id uuid,
  p_jumlah int,
  p_bagian jsonb,
  p_tanggal date default current_date,
  p_catatan text default ''
)
returns public.return_barang
language plpgsql
security definer
set search_path = public, fun
as $$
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

  select b.jumlah, b.template_nama into v_kirim
    from public.pengiriman_barang b
   where b.id = p_pengiriman_barang_id
     for update;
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
    (tanggal, pengiriman_barang_id, jumlah, catatan, pencatat_id)
  values (coalesce(p_tanggal, current_date), p_pengiriman_barang_id, p_jumlah,
          trim(coalesce(p_catatan, '')), v_uid)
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
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_jumlah, 'perbaiki', 0, v_urut);
      continue;
    end if;

    -- Barangnya fisik masuk gudang dulu; bagian yang dibuang langsung dipotong lagi lewat
    -- catatan rejeck, jadi ruginya tercatat tanpa membuat stok jadi dobel.
    update public.bahan set kuantitas = kuantitas + v_jumlah where id = v_baris.bahan_id;

    if v_baris.tindakan = 'buang' then
      insert into public.rejeck_bahan
        (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan, biji, jumlah, rugi, alasan, pencatat_id)
      values (coalesce(p_tanggal, current_date), v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_bahan.isi_per_kemasan, null, v_jumlah, round(v_jumlah * v_bahan.harga, 2),
              case
                when trim(coalesce(v_baris.alasan, '')) <> '' then trim(v_baris.alasan)
                else 'Bagian dari return ' || v_kirim.template_nama
              end,
              v_uid)
      returning id, rugi into v_rejeck, v_rejeck_rugi;

      update public.bahan set kuantitas = kuantitas - v_jumlah where id = v_baris.bahan_id;
      v_rugi := v_rugi + v_rejeck_rugi;

      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rejeck_id, rugi, urutan)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_jumlah, 'buang', v_rejeck, v_rejeck_rugi, v_urut);
    else
      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_bahan.harga,
              v_jumlah, 'stok', 0, v_urut);
    end if;
  end loop;

  update public.return_barang set rugi = v_rugi where id = v_hasil.id returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_pengiriman(date, jsonb) from public, anon;
grant execute on function public.catat_pengiriman(date, jsonb) to authenticated;
revoke all on function public.ubah_pengiriman(uuid, date, jsonb) from public, anon;
grant execute on function public.ubah_pengiriman(uuid, date, jsonb) to authenticated;
revoke all on function public.hapus_pengiriman(uuid) from public, anon;
grant execute on function public.hapus_pengiriman(uuid) to authenticated;
revoke all on function fun.periksa_barang_kirim(jsonb, uuid) from public, anon;
revoke all on function fun.jaga_barang_kirim() from public, anon;
revoke all on function fun.jaga_stok_jadi() from public, anon;
revoke all on function public.catat_return(uuid, int, jsonb, date, text) from public, anon;
grant execute on function public.catat_return(uuid, int, jsonb, date, text) to authenticated;
revoke all on function public.hapus_return(uuid) from public, anon;
grant execute on function public.hapus_return(uuid) to authenticated;
