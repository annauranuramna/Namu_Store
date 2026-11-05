-- 0012_produksi.sql
-- Menu Produksi: template barang (resep bahan per 1 produk) dan catatan produksi harian.
-- Cara pakai bahan ditentukan di Daftar Bahan, bukan per template:
--   piece    = bahan dihitung per piece (triplek, stiker, baud); template yang menulis butuh berapa
--   kemasan  = bahan dipakai sedikit-sedikit (lem, tinta, lakban); di Daftar Bahan ditulis
--              "1 kemasan cukup untuk berapa produk", jadi tidak ada angka yang perlu ditebak per produk
-- Harga dan nama bahan dibekukan di produksi_bahan supaya laporan lama tidak berubah
-- saat harga bahan dikoreksi nanti.

alter table public.bahan add column satuan text not null default '';
alter table public.bahan add column cara_hitung text not null default 'piece'
  check (cara_hitung in ('piece', 'kemasan'));
-- 1 kemasan bahan ini cukup untuk berapa produk. Wajib terisi kalau cara_hitung = 'kemasan'.
alter table public.bahan add column produk_per_kemasan numeric(14, 3) not null default 0
  check (produk_per_kemasan >= 0);
alter table public.bahan add constraint bahan_kemasan_butuh_takaran
  check (cara_hitung = 'piece' or produk_per_kemasan > 0);

create table public.template (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  catatan text not null default '',
  dibuat_pada timestamptz not null default now(),
  constraint template_nama_ada check (nama <> '')
);

create unique index template_nama_unik on public.template (lower(nama));

create table public.template_bahan (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.template (id) on delete cascade,
  bahan_id uuid not null references public.bahan (id) on delete restrict,
  -- Butuh berapa satuan beli untuk 1 produk. Kosong untuk bahan berkemasan: angkanya
  -- sudah pasti dari produk_per_kemasan milik bahan itu.
  jumlah numeric(14, 3) check (jumlah is null or jumlah > 0),
  urutan int not null default 1,
  constraint template_bahan_unik unique (template_id, bahan_id)
);

create index template_bahan_template_idx on public.template_bahan (template_id);

create table public.produksi (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default current_date,
  template_id uuid not null references public.template (id) on delete restrict,
  template_nama text not null,
  jumlah int not null check (jumlah > 0),
  hpp_buah numeric(14, 2) not null default 0 check (hpp_buah >= 0),
  hpp_total numeric(16, 2) not null default 0 check (hpp_total >= 0),
  catatan text not null default '',
  pembuat_id uuid references public.profil (id),
  dibuat_pada timestamptz not null default now()
);

create index produksi_tanggal_idx on public.produksi (tanggal desc);

create table public.produksi_bahan (
  id uuid primary key default gen_random_uuid(),
  produksi_id uuid not null references public.produksi (id) on delete cascade,
  bahan_id uuid not null references public.bahan (id) on delete restrict,
  bahan_nama text not null,
  bahan_satuan text not null default '',
  harga numeric(14, 2) not null check (harga >= 0),
  -- Terpakai = yang dipotong dari stok, dalam satuan beli bahan itu (boleh pecahan: 0,333 kaleng lem).
  terpakai numeric(14, 3) not null default 0 check (terpakai >= 0),
  biaya numeric(16, 2) not null check (biaya >= 0),
  urutan int not null default 1
);

create index produksi_bahan_produksi_idx on public.produksi_bahan (produksi_id);

grant select, insert, update, delete on public.template, public.template_bahan to authenticated;
-- Catatan produksi hanya boleh lahir lewat fungsi catat_produksi, jadi tidak ada grant tulis.
grant select on public.produksi, public.produksi_bahan to authenticated;

alter table public.template enable row level security;
alter table public.template_bahan enable row level security;
alter table public.produksi enable row level security;
alter table public.produksi_bahan enable row level security;

create policy baca_template on public.template for select to authenticated using (true);
create policy tulis_template on public.template for insert to authenticated with check (true);
create policy ubah_template on public.template for update to authenticated using (true) with check (true);
create policy hapus_template on public.template for delete to authenticated using (true);

create policy baca_template_bahan on public.template_bahan for select to authenticated using (true);
create policy tulis_template_bahan on public.template_bahan for insert to authenticated with check (true);
create policy ubah_template_bahan on public.template_bahan for update to authenticated using (true) with check (true);
create policy hapus_template_bahan on public.template_bahan for delete to authenticated using (true);

create policy baca_produksi on public.produksi for select to authenticated using (true);
create policy baca_produksi_bahan on public.produksi_bahan for select to authenticated using (true);

-- Satu panggilan: periksa semua bahan, tolak dengan daftar lengkap kalau ada yang kurang,
-- baru potong stok dan tulis catatannya.

-- Angka pada pesan memakai koma, sama seperti yang dilihat user di seluruh aplikasi.
create or replace function fun.angka_id(n numeric) returns text
language sql immutable set search_path = public, fun as $$
  select replace(trim_scale(coalesce(n, 0))::text, '.', ',')
$$;

-- Berapa satuan beli bahan ini habis untuk p_jumlah produk. Bahan berkemasan memakai takaran
-- yang ditulis di Daftar Bahan; bahan per piece memakai angka kebutuhan per produk dari template.
create or replace function fun.perlu_bahan(
  p_cara text,
  p_per_kemasan numeric,
  p_pemakaian numeric,
  p_jumlah int,
  p_nama text
) returns numeric
language plpgsql
stable
set search_path = public, fun
as $$
begin
  if p_cara = 'kemasan' then
    if p_per_kemasan is null or p_per_kemasan <= 0 then
      raise exception 'Bahan "%": tulis dulu 1 kemasan untuk berapa produk di Daftar Bahan.', p_nama;
    end if;
    return round(p_jumlah / p_per_kemasan, 3);
  end if;
  if p_pemakaian is null or p_pemakaian <= 0 then
    raise exception 'Bahan "%": tulis dulu kebutuhannya untuk 1 produk.', p_nama;
  end if;
  return trim_scale(p_pemakaian * p_jumlah);
end;
$$;

create or replace function public.catat_produksi(
  p_template_id uuid,
  p_jumlah int,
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
  v_baris record;
  v_template record;
  v_perlu numeric;
  v_biaya numeric;
  v_total numeric := 0;
  v_kurang text := '';
  v_satuan text;
  v_urut int := 0;
  v_hasil public.produksi;
begin
  if v_uid is null then
    raise exception 'Catatan produksi butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah produk yang dibuat harus lebih dari nol.';
  end if;

  select t.id, t.nama into v_template from public.template t where t.id = p_template_id;
  if not found then
    raise exception 'Template tidak ditemukan.';
  end if;

  -- Periksa dulu tanpa mengubah apa pun, supaya semua bahan yang kurang muncul sekaligus.
  for v_baris in
    select b.id, b.nama, b.satuan, b.kuantitas, b.cara_hitung, b.produk_per_kemasan, m.jumlah as pemakaian
      from public.template_bahan m
      join public.bahan b on b.id = m.bahan_id
     where m.template_id = p_template_id
     order by m.urutan, b.nama
     for update of b
  loop
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.produk_per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);
    if v_baris.kuantitas < v_perlu then
      v_satuan := case when v_baris.satuan = '' then '' else ' ' || v_baris.satuan end;
      v_kurang := v_kurang || case when v_kurang = '' then '' else '; ' end
        || v_baris.nama || ': perlu ' || fun.angka_id(v_perlu) || v_satuan
        || ', sisa ' || fun.angka_id(v_baris.kuantitas) || v_satuan
        || ', kurang ' || fun.angka_id(v_perlu - v_baris.kuantitas) || v_satuan;
    end if;
  end loop;

  if v_kurang <> '' then
    raise exception 'Bahan belum cukup — %', v_kurang;
  end if;

  insert into public.produksi (tanggal, template_id, template_nama, jumlah, catatan, pembuat_id)
  values (coalesce(p_tanggal, current_date), v_template.id, v_template.nama, p_jumlah, coalesce(p_catatan, ''), v_uid)
  returning * into v_hasil;

  for v_baris in
    select b.id, b.nama, b.satuan, b.harga, b.cara_hitung, b.produk_per_kemasan, m.jumlah as pemakaian
      from public.template_bahan m
      join public.bahan b on b.id = m.bahan_id
     where m.template_id = p_template_id
     order by m.urutan, b.nama
  loop
    v_urut := v_urut + 1;
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.produk_per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);
    -- Biaya bahan berkemasan dihitung dari pecahan aslinya, bukan dari terpakai yang sudah dibulatkan,
    -- supaya 50 produk dari takaran 150 produk/kaleng tetap menghasilkan Rp 100 per produk.
    if v_baris.cara_hitung = 'kemasan' then
      v_biaya := round(p_jumlah / v_baris.produk_per_kemasan * v_baris.harga, 2);
    else
      v_biaya := trim_scale(v_perlu * v_baris.harga);
    end if;

    update public.bahan set kuantitas = kuantitas - v_perlu where id = v_baris.id;

    v_total := v_total + v_biaya;

    insert into public.produksi_bahan
      (produksi_id, bahan_id, bahan_nama, bahan_satuan, harga, terpakai, biaya, urutan)
    values
      (v_hasil.id, v_baris.id, v_baris.nama, v_baris.satuan, v_baris.harga, v_perlu, v_biaya, v_urut);
  end loop;

  update public.produksi
     set hpp_total = v_total,
         hpp_buah = round(v_total / p_jumlah, 2)
   where id = v_hasil.id
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_produksi(uuid, int, date, text) from public, anon;
grant execute on function public.catat_produksi(uuid, int, date, text) to authenticated;
revoke all on function fun.angka_id(numeric) from public, anon;
grant execute on function fun.angka_id(numeric) to authenticated;
revoke all on function fun.perlu_bahan(text, numeric, numeric, int, text) from public, anon;
grant execute on function fun.perlu_bahan(text, numeric, numeric, int, text) to authenticated;
