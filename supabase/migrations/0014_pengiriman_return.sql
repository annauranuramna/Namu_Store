-- 0014_pengiriman_return.sql
-- Menu Data Pengiriman + Data Return.
--
-- Pengiriman hanyalah pencacah: mencatat berapa buah dikirim ke pembeli tidak memotong stok
-- bahan sama sekali, karena yang punya stok di aplikasi ini baru bahan, belum barang jadi.
-- Angka itu dibutuhkan supaya "20 dikirim, 2 balik, berarti 18 berhasil" bisa dihitung, bukan
-- ditebak.
--
-- Satu return bisa membagi isi barang yang balik jadi tiga tindakan:
--   'stok'     = bagiannya masih bagus, masuk lagi ke stok gudang
--   'buang'    = rusak, jadi kerugian dan masuk Data Rejeck Bahan
--   'perbaiki' = disisihkan untuk diperbaiki: jumlahnya dicatat, stok tidak bergerak, rugi nol
--
-- Bagian yang 'buang' ditulis lewat rejeck_bahan supaya aturan lamanya tetap satu: setiap baris
-- rejeck memotong stok. Jadi stoknya dinaikkan dulu (barangnya memang fisik balik ke gudang),
-- lalu dipotong lagi oleh catatan rejeck — efeknya nol, tapi ruginya tercatat dan baris
-- rejeck-nya bisa dibaca seperti biasa.

create table public.pengiriman (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default current_date,
  template_id uuid not null references public.template (id) on delete restrict,
  template_nama text not null,
  jumlah int not null check (jumlah > 0),
  pembeli text not null default '',
  dicatat_id uuid references public.profil (id),
  dibuat_pada timestamptz not null default now()
);

create index pengiriman_tanggal_idx on public.pengiriman (tanggal desc);

grant select, insert, update, delete on public.pengiriman to authenticated;

alter table public.pengiriman enable row level security;

create policy baca_pengiriman on public.pengiriman for select to authenticated using (true);
create policy tulis_pengiriman on public.pengiriman for insert to authenticated with check (true);
create policy ubah_pengiriman on public.pengiriman for update to authenticated using (true) with check (true);
create policy hapus_pengiriman on public.pengiriman for delete to authenticated using (true);

-- Menghapus atau mengubah pengiriman yang sudah punya catatan return akan membuat hitungan
-- "berapa yang balik" tidak nyambung lagi dengan catatannya.
create or replace function fun.jaga_pengiriman() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if exists (select 1 from public.return_barang r where r.pengiriman_id = old.id) then
    raise exception 'Pengiriman ini sudah punya catatan return. Hapus catatan return-nya dulu kalau memang salah catat.';
  end if;
  -- Trigger ini dipakai untuk UPDATE dan DELETE. Pada DELETE, NEW kosong, jadi yang harus
  -- dikembalikan OLD — kalau NEW, DELETE-nya malah dilewati diam-diam.
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger pengiriman_jaga_return before update or delete on public.pengiriman
  for each row execute function fun.jaga_pengiriman();

create table public.return_barang (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default current_date,
  pengiriman_id uuid not null references public.pengiriman (id) on delete restrict,
  template_nama text not null,
  -- Berapa buah dari pengiriman itu yang ikut balik. Boleh lebih dari satu catatan selama
  -- totalnya tidak melewati jumlah yang dikirim.
  jumlah int not null check (jumlah > 0),
  -- Rupiah yang hilang dari bagian yang dibuang; rinciannya per bahan ada di return_bagian.
  rugi numeric(16, 2) not null default 0 check (rugi >= 0),
  catatan text not null default '',
  pencatat_id uuid references public.profil (id),
  dibuat_pada timestamptz not null default now()
);

create index return_barang_tanggal_idx on public.return_barang (tanggal desc);
create index return_barang_pengiriman_idx on public.return_barang (pengiriman_id);

create table public.return_bagian (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.return_barang (id) on delete cascade,
  bahan_id uuid not null references public.bahan (id) on delete restrict,
  -- Nama, satuan dan harga dibekukan seperti di catatan produksi dan rejeck: mengoreksi harga
  -- bahan hari ini tidak mengubah nilai barang yang balik bulan lalu.
  bahan_nama text not null,
  bahan_satuan text not null default '',
  harga numeric(14, 2) not null check (harga >= 0),
  -- Berapa satuan beli yang ikut balik, boleh pecahan (0,167 set baud dari 2 buah).
  jumlah numeric(14, 3) not null check (jumlah > 0),
  tindakan text not null check (tindakan in ('stok', 'buang', 'perbaiki')),
  -- Baris rejeck_bahan yang lahir dari bagian ini, kalau tindakannya 'buang'.
  rejeck_id uuid references public.rejeck_bahan (id) on delete restrict,
  rugi numeric(16, 2) not null default 0 check (rugi >= 0),
  urutan int not null default 1
);

create index return_bagian_return_idx on public.return_bagian (return_id);
create index return_bagian_bahan_idx on public.return_bagian (bahan_id);

grant select on public.return_barang, public.return_bagian to authenticated;

alter table public.return_barang enable row level security;
alter table public.return_bagian enable row level security;

create policy baca_return_barang on public.return_barang for select to authenticated using (true);
create policy baca_return_bagian on public.return_bagian for select to authenticated using (true);

-- Catatan rejeck yang lahir dari return tidak boleh diedit dari menu Data Rejeck Bahan:
-- angkanya harus tetap sama dengan bagian return yang memasukkannya ke gudang, kalau tidak,
-- menghapus return nanti meninggalkan selisih stok.
create or replace function fun.jaga_rejeck_return() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if exists (select 1 from public.return_bagian r where r.rejeck_id = old.id) then
    raise exception 'Catatan rejeck ini bagian dari Data Return. Perbaikinya lewat Data Return: hapus catatan return-nya, lalu catat ulang.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger rejeck_bahan_jaga_return before update or delete on public.rejeck_bahan
  for each row execute function fun.jaga_rejeck_return();

-- Satu panggilan untuk satu barang yang balik. p_bagian isinya array
-- [{bahan_id, jumlah, tindakan, alasan}] — urutannya sama seperti yang dilihat user di layar.
-- Semua bagian diperiksa dulu sebelum ada stok yang bergerak, supaya kalau ada yang salah
-- pesannya muncul lengkap, bukan satu per satu.
create or replace function public.catat_return(
  p_pengiriman_id uuid,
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
    raise exception 'Jumlah barang yang balik harus lebih dari nol.';
  end if;

  select k.jumlah, k.template_nama into v_kirim
    from public.pengiriman k
   where k.id = p_pengiriman_id
     for update;
  if not found then
    raise exception 'Pengiriman tidak ditemukan di Data Pengiriman.';
  end if;

  select coalesce(sum(r.jumlah), 0) into v_balik
    from public.return_barang r
   where r.pengiriman_id = p_pengiriman_id;
  v_sisa := v_kirim.jumlah - v_balik;
  if p_jumlah > v_sisa then
    raise exception 'Pengiriman ini % buah, sudah dicatat balik % buah, sisa yang boleh balik % buah.',
      v_kirim.jumlah, v_balik, v_sisa;
  end if;

  if p_bagian is null or jsonb_typeof(p_bagian) <> 'array' or jsonb_array_length(p_bagian) = 0 then
    raise exception 'Tulis dulu bagian mana saja yang ikut balik.';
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
      raise exception 'Jumlah bagian yang balik harus lebih dari nol.';
    end if;
    if not exists (select 1 from public.bahan b where b.id = v_baris.bahan_id) then
      raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
    end if;
  end loop;

  insert into public.return_barang (tanggal, pengiriman_id, template_nama, jumlah, catatan, pencatat_id)
  values (coalesce(p_tanggal, current_date), p_pengiriman_id, v_kirim.template_nama, p_jumlah,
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

    -- Yang menunggu perbaikan cuma ditulis: tidak ada stok yang bergerak dan tidak ada rugi,
    -- supaya jumlahnya bisa dibaca di daftar tanpa menggeser hitungan gudang.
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

-- Salah catat boleh dihapus. Stok yang tadi masuk gudang keluar lagi, dan catatan rejeck yang
-- lahir dari return ini ikut hilang beserta ruginya.
create or replace function public.hapus_return(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_bid uuid;
  v_b record;
  v_rj numeric;
  v_sisa numeric;
begin
  if v_uid is null then
    raise exception 'Menghapus catatan return butuh akun yang login.';
  end if;

  if not exists (select 1 from public.return_barang r where r.id = p_id) then
    raise exception 'Catatan return tidak ditemukan.';
  end if;

  -- Daftar bagian diambil sekali di depan, lalu tiap barisnya dihapus sebelum catatan rejeck
  -- ikut dihapus: pemicu pengaman di rejeck_bahan menahan penghapusan selama masih ada bagian
  -- return yang menunjuk ke sana.
  select array_agg(b.id order by b.urutan) into v_ids
    from public.return_bagian b
   where b.return_id = p_id;

  foreach v_bid in array coalesce(v_ids, '{}'::uuid[])
  loop
    select g.bahan_id, g.bahan_nama, g.jumlah, g.tindakan, g.rejeck_id into v_b
      from public.return_bagian g
     where g.id = v_bid;
    if not found then
      continue;
    end if;

    delete from public.return_bagian where id = v_bid;

    if v_b.rejeck_id is not null then
      select r.jumlah into v_rj from public.rejeck_bahan r where r.id = v_b.rejeck_id;
      delete from public.rejeck_bahan where id = v_b.rejeck_id;
      update public.bahan set kuantitas = kuantitas + v_rj where id = v_b.bahan_id;
    end if;

    -- Bagian 'stok' keluar lagi dari gudang (tadi ikut masuk), bagian 'buang' juga: baris di
    -- atas sudah mengembalikan potongan rejecknya, sekarang angka return-nya dilepas lagi
    -- supaya netnya persis seperti sebelum return dicatat. Bagian 'perbaiki' tidak punya apa-
    -- apa yang perlu dibatalkan — memang tidak ada stok yang pernah digerakkan.
    if v_b.tindakan = 'stok' or v_b.rejeck_id is not null then
      select b.kuantitas into v_sisa from public.bahan b where b.id = v_b.bahan_id for update;
      if not found then
        raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
      end if;
      if v_sisa < v_b.jumlah then
        raise exception 'Bahan "%": stok tinggal %, bagian return ini %, sudah terlanjur dipakai produksi — koreksi stoknya dulu.',
          v_b.bahan_nama, fun.angka_id(v_sisa), fun.angka_id(v_b.jumlah);
      end if;
      update public.bahan set kuantitas = kuantitas - v_b.jumlah where id = v_b.bahan_id;
    end if;
  end loop;

  delete from public.return_barang where id = p_id;
end;
$$;

revoke all on function public.catat_return(uuid, int, jsonb, date, text) from public, anon;
grant execute on function public.catat_return(uuid, int, jsonb, date, text) to authenticated;
revoke all on function public.hapus_return(uuid) from public, anon;
grant execute on function public.hapus_return(uuid) to authenticated;
revoke all on function fun.jaga_pengiriman() from public, anon;
revoke all on function fun.jaga_rejeck_return() from public, anon;
