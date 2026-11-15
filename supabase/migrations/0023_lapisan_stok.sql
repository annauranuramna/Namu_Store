-- 0023_lapisan_stok.sql
-- Harga stok per lapisan, bukan rata-rata.
--
-- Selama ini 10 permen @1.000 yang datang lagi 10 @2.000 langsung menjadi satu harga 1.500.
-- Pemilik toko tidak mau itu: yang 1.000 harus dipakai dulu sampai habis, baru yang 2.000.
-- Karena itu setiap kedatangan barang sekarang menjadi SATU LAPISAN sendiri:
--
--   * `lapisan_bahan` / `lapisan_packing` menyimpan tanggal masuk, jumlah awal, sisa, dan harga
--     beli lapisan itu;
--   * `bahan.kuantitas` tetap jadi angka stok yang dibaca layar, tapi isinya selalu jumlah sisa
--     semua lapisan — dijaga pemicu, jadi tulisan langsung (termasuk uji SQL) tetap konsisten;
--   * `bahan.harga` menampilkan harga lapisan tertua yang masih bersisa: itulah harga yang
--     sedang dipakai. Kalau lapisan itu habis, harganya otomatis bergeser ke lapisan berikutnya;
--   * produksi, rejeck, dan bekal kirim memotong lapisan tertua dulu dan menyimpan rincian
--     lapisan yang dipotong, sehingga biaya yang dibekukan benar-benar uang yang keluar;
--   * barang return masuk lagi di harga asal produksinya, bukan harga bahan hari ini.
--
-- Stok yang sudah ada saat migrasi ini dipasang dijadikan satu lapisan di harga rata-rata
-- terakhirnya. Catatan produksi, rejeck, dan kirim yang sudah lewat tidak dihitung ulang:
-- angkanya sudah dibekukan dan laporan lama tidak boleh bergeser.

-- === 1. Tabel lapisan ===
create table public.lapisan_bahan (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  bahan_id uuid not null references public.bahan (id) on delete cascade,
  tanggal date not null default current_date,
  jumlah_awal numeric(14, 3) not null check (jumlah_awal > 0),
  sisa numeric(14, 3) not null check (sisa >= 0),
  harga numeric(14, 2) not null check (harga >= 0),
  dibuat_pada timestamptz not null default now()
);

create index lapisan_bahan_bahan_idx on public.lapisan_bahan (bahan_id, tanggal, dibuat_pada);
create index lapisan_bahan_pemilik_idx on public.lapisan_bahan (pemilik);

create table public.lapisan_packing (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  packing_id uuid not null references public.packing (id) on delete cascade,
  tanggal date not null default current_date,
  jumlah_awal numeric(14, 3) not null check (jumlah_awal > 0),
  sisa numeric(14, 3) not null check (sisa >= 0),
  harga numeric(14, 2) not null check (harga >= 0),
  dibuat_pada timestamptz not null default now()
);

create index lapisan_packing_packing_idx on public.lapisan_packing (packing_id, tanggal, dibuat_pada);
create index lapisan_packing_pemilik_idx on public.lapisan_packing (pemilik);

-- Rincian lapisan yang dipotong ikut disimpan di catatan, supaya koreksi dan hapus bisa
-- mengembalikan barang ke lapisan asalnya — bukan menebak harga rata-rata.
alter table public.rejeck_bahan
  add column if not exists lapisan_rinci jsonb not null default '[]'::jsonb;

alter table public.pengiriman_barang
  add column if not exists bekal_rinci jsonb not null default '[]'::jsonb;

alter table public.return_bagian
  add column if not exists lapisan_id uuid references public.lapisan_bahan (id) on delete set null;

grant select, insert, update, delete on public.lapisan_bahan, public.lapisan_packing to authenticated;

alter table public.lapisan_bahan enable row level security;
alter table public.lapisan_packing enable row level security;

create policy baca_lapisan_bahan on public.lapisan_bahan for select to authenticated
  using (pemilik = auth.uid() or fun.adalah_admin());
create policy tambah_lapisan_bahan on public.lapisan_bahan for insert to authenticated
  with check (pemilik = auth.uid() or fun.adalah_admin());
create policy ubah_lapisan_bahan on public.lapisan_bahan for update to authenticated
  using (pemilik = auth.uid() or fun.adalah_admin())
  with check (pemilik = auth.uid() or fun.adalah_admin());
create policy hapus_lapisan_bahan on public.lapisan_bahan for delete to authenticated
  using (pemilik = auth.uid() or fun.adalah_admin());

create policy baca_lapisan_packing on public.lapisan_packing for select to authenticated
  using (pemilik = auth.uid() or fun.adalah_admin());
create policy tambah_lapisan_packing on public.lapisan_packing for insert to authenticated
  with check (pemilik = auth.uid() or fun.adalah_admin());
create policy ubah_lapisan_packing on public.lapisan_packing for update to authenticated
  using (pemilik = auth.uid() or fun.adalah_admin())
  with check (pemilik = auth.uid() or fun.adalah_admin());
create policy hapus_lapisan_packing on public.lapisan_packing for delete to authenticated
  using (pemilik = auth.uid() or fun.adalah_admin());

drop trigger if exists jaga_pemilik on public.lapisan_bahan;
create trigger jaga_pemilik before insert or update or delete on public.lapisan_bahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.lapisan_packing;
create trigger jaga_pemilik before insert or update or delete on public.lapisan_packing
  for each row execute function fun.jaga_pemilik();

-- Stok lama menjadi satu lapisan di harga yang sedang tampil. Barang yang stoknya nol tidak
-- perlu lapisan: tidak ada sisa yang bisa dipotong.
insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
select b.pemilik, b.id, current_date, b.kuantitas, b.kuantitas, b.harga
  from public.bahan b
 where b.kuantitas > 0
   and not exists (select 1 from public.lapisan_bahan l where l.bahan_id = b.id);

insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
select p.pemilik, p.id, current_date, p.kuantitas, p.kuantitas, p.harga
  from public.packing p
 where p.kuantitas > 0
   and not exists (select 1 from public.lapisan_packing l where l.packing_id = p.id);

-- === 2. Penjaga angka stok ===
-- Menjaga dua hal sekaligus:
--   * menambah/mengurangi stok di luar fungsi (mis. tulisan langsung saat uji) tetap membuat
--     lapisan ikut bergerak, jadi jumlah sisa = kuantitas;
--   * barang yang dibuat dengan stok awal langsung punya lapisan.
-- Fungsi-fungsi di bawah memperbarui lapisannya dulu, baru kuantitasnya; karena jumlahnya sudah
-- sama, pemicu ini tidak melakukan apa-apa pada jalur itu.
create or replace function fun.jaga_lapisan_stok()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_tabel text := 'lapisan_' || tg_table_name;
  v_kolom text := case tg_table_name when 'bahan' then 'bahan_id' else 'packing_id' end;
  v_sisa numeric;
  v_beda numeric;
  v_ambil numeric;
  v_baris record;
begin
  -- Batasan kuantitas >= 0 yang menolak, supaya pesannya tetap pesan yang dikenal.
  if new.kuantitas < 0 then
    return new;
  end if;

  execute format('select coalesce(sum(sisa), 0) from public.%I where %I = $1', v_tabel, v_kolom)
    into v_sisa using new.id;

  v_beda := new.kuantitas - v_sisa;
  if v_beda = 0 then
    return new;
  end if;

  if v_beda > 0 then
    execute format(
      'insert into public.%I (pemilik, %I, tanggal, jumlah_awal, sisa, harga)
       values ($1, $2, current_date, $3, $3, $4)',
      v_tabel, v_kolom)
      using coalesce(new.pemilik, auth.uid()), new.id, v_beda, new.harga;
    return new;
  end if;

  v_sisa := -v_beda;
  for v_baris in execute format(
      'select id, sisa from public.%I
        where %I = $1 and sisa > 0
        order by tanggal, dibuat_pada, id
        for update', v_tabel, v_kolom)
    using new.id
  loop
    v_ambil := least(v_baris.sisa, v_sisa);
    execute format('update public.%I set sisa = sisa - $1 where id = $2', v_tabel)
      using v_ambil, v_baris.id;
    v_sisa := v_sisa - v_ambil;
    exit when v_sisa <= 0;
  end loop;

  return new;
end;
$$;

-- Barang yang dibuat dengan stok awal butuh lapisan pertamanya. Pemicunya AFTER INSERT karena
-- tabel lapisan menunjuk ke baris bahan/packing yang baru lahir.
create or replace function fun.isi_lapisan_awal()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if new.kuantitas > 0 then
    if tg_table_name = 'bahan' then
      insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
      values (new.pemilik, new.id, current_date, new.kuantitas, new.kuantitas, new.harga);
    else
      insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
      values (new.pemilik, new.id, current_date, new.kuantitas, new.kuantitas, new.harga);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists bahan_jaga_lapisan on public.bahan;
create trigger bahan_jaga_lapisan before update on public.bahan
  for each row execute function fun.jaga_lapisan_stok();

drop trigger if exists bahan_isi_lapisan_awal on public.bahan;
create trigger bahan_isi_lapisan_awal after insert on public.bahan
  for each row execute function fun.isi_lapisan_awal();

drop trigger if exists packing_jaga_lapisan on public.packing;
create trigger packing_jaga_lapisan before update on public.packing
  for each row execute function fun.jaga_lapisan_stok();

drop trigger if exists packing_isi_lapisan_awal on public.packing;
create trigger packing_isi_lapisan_awal after insert on public.packing
  for each row execute function fun.isi_lapisan_awal();

-- Menyamakan angka yang dibaca layar dengan isi lapisan: kuantitas = jumlah sisa, harga = harga
-- lapisan tertua yang masih bersisa. Kalau semua lapisan habis, harga terakhir dipertahankan
-- supaya kotak Tambah Stok masih punya angka awal.
create or replace function fun.sinkron_bahan(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_total numeric;
  v_harga numeric;
begin
  select coalesce(sum(sisa), 0) into v_total
    from public.lapisan_bahan where bahan_id = p_id;

  select harga into v_harga
    from public.lapisan_bahan
   where bahan_id = p_id and sisa > 0
   order by tanggal, dibuat_pada, id
   limit 1;

  if v_harga is null then
    select harga into v_harga
      from public.lapisan_bahan
     where bahan_id = p_id
     order by tanggal desc, dibuat_pada desc, id desc
     limit 1;
  end if;

  update public.bahan
     set kuantitas = v_total,
         harga = coalesce(v_harga, harga)
   where id = p_id;
end;
$$;

create or replace function fun.sinkron_packing(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_total numeric;
  v_harga numeric;
begin
  select coalesce(sum(sisa), 0) into v_total
    from public.lapisan_packing where packing_id = p_id;

  select harga into v_harga
    from public.lapisan_packing
   where packing_id = p_id and sisa > 0
   order by tanggal, dibuat_pada, id
   limit 1;

  if v_harga is null then
    select harga into v_harga
      from public.lapisan_packing
     where packing_id = p_id
     order by tanggal desc, dibuat_pada desc, id desc
     limit 1;
  end if;

  update public.packing
     set kuantitas = v_total,
         harga = coalesce(v_harga, harga)
   where id = p_id;
end;
$$;

-- === 3. Potong dan kembalikan lapisan ===
-- Yang paling tua dipotong dulu. Hasilnya rincian [{lapisan_id, jumlah, harga}] yang dibekukan
-- di catatan, jadi rugi/biaya = jumlah x harga lapisan yang benar-benar keluar.
create or replace function fun.pakai_lapisan_bahan(p_bahan_id uuid, p_jumlah numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_butuh numeric := round(coalesce(p_jumlah, 0), 3);
  v_ambil numeric;
  v_baris record;
  v_rinci jsonb := '[]'::jsonb;
  v_nama text;
  v_satuan text;
  v_total numeric;
begin
  if v_butuh <= 0 then
    return v_rinci;
  end if;

  for v_baris in
    select l.id, l.sisa, l.harga
      from public.lapisan_bahan l
     where l.bahan_id = p_bahan_id and l.sisa > 0
     order by l.tanggal, l.dibuat_pada, l.id
     for update
  loop
    v_ambil := least(v_baris.sisa, v_butuh);
    update public.lapisan_bahan set sisa = sisa - v_ambil where id = v_baris.id;
    v_rinci := v_rinci || jsonb_build_array(jsonb_build_object(
      'lapisan_id', v_baris.id, 'jumlah', v_ambil, 'harga', v_baris.harga));
    v_butuh := v_butuh - v_ambil;
    exit when v_butuh <= 0;
  end loop;

  if v_butuh > 0 then
    select b.nama, b.satuan,
           (select coalesce(sum(sisa), 0) from public.lapisan_bahan l where l.bahan_id = b.id)
      into v_nama, v_satuan, v_total
      from public.bahan b where b.id = p_bahan_id;
    raise exception 'Bahan "%": perlu %, sisa di lapisan cuma %',
      coalesce(v_nama, 'ini'), fun.angka_id(round(p_jumlah, 3)),
      fun.angka_id(coalesce(v_total, 0) + v_butuh)
      using hint = 'Catat dulu barang datangnya lewat Tambah Stok.';
  end if;

  return v_rinci;
end;
$$;

create or replace function fun.pakai_lapisan_packing(p_packing_id uuid, p_jumlah numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_butuh numeric := round(coalesce(p_jumlah, 0), 3);
  v_ambil numeric;
  v_baris record;
  v_rinci jsonb := '[]'::jsonb;
  v_nama text;
  v_satuan text;
  v_total numeric;
begin
  if v_butuh <= 0 then
    return v_rinci;
  end if;

  for v_baris in
    select l.id, l.sisa, l.harga
      from public.lapisan_packing l
     where l.packing_id = p_packing_id and l.sisa > 0
     order by l.tanggal, l.dibuat_pada, l.id
     for update
  loop
    v_ambil := least(v_baris.sisa, v_butuh);
    update public.lapisan_packing set sisa = sisa - v_ambil where id = v_baris.id;
    v_rinci := v_rinci || jsonb_build_array(jsonb_build_object(
      'lapisan_id', v_baris.id, 'packing_id', p_packing_id,
      'jumlah', v_ambil, 'harga', v_baris.harga));
    v_butuh := v_butuh - v_ambil;
    exit when v_butuh <= 0;
  end loop;

  if v_butuh > 0 then
    select p.nama, p.satuan into v_nama, v_satuan
      from public.packing p where p.id = p_packing_id;
    select coalesce(sum(sisa), 0) into v_total
      from public.lapisan_packing l where l.packing_id = p_packing_id;
    raise exception 'Stok bahan packing "%" tinggal %, tidak cukup untuk memakai %',
      coalesce(v_nama, 'ini'), fun.angka_id(v_total),
      fun.angka_id(round(p_jumlah, 3))
      || case when btrim(coalesce(v_satuan, '')) = '' then '' else ' ' || btrim(v_satuan) end
      using hint = 'Isi stoknya dulu di Input Bahan Packing, atau kurangi jumlah paketnya.';
  end if;

  return v_rinci;
end;
$$;

-- Mengembalikan barang ke lapisan asalnya. Catatan lama yang belum punya rincian tetap bisa
-- dikoreksi: barangnya masuk sebagai lapisan baru di harga yang dibekukan di catatan itu.
create or replace function fun.kembalikan_lapisan_bahan(p_bahan_id uuid, p_rinci jsonb)
returns numeric
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item record;
  v_total numeric := 0;
  v_pemilik uuid;
begin
  select pemilik into v_pemilik from public.bahan where id = p_bahan_id;

  for v_item in
    select * from jsonb_to_recordset(coalesce(p_rinci, '[]'::jsonb))
      as x(lapisan_id uuid, jumlah numeric, harga numeric)
  loop
    if coalesce(v_item.jumlah, 0) <= 0 then
      continue;
    end if;

    update public.lapisan_bahan set sisa = sisa + v_item.jumlah
     where id = v_item.lapisan_id and bahan_id = p_bahan_id;

    if not found then
      insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
      values (v_pemilik, p_bahan_id, current_date, v_item.jumlah, v_item.jumlah,
              coalesce(v_item.harga, 0));
    end if;

    v_total := v_total + v_item.jumlah;
  end loop;

  return v_total;
end;
$$;

create or replace function fun.kembalikan_lapisan_packing(p_rinci jsonb)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item record;
  v_ids uuid[] := '{}';
  v_id uuid;
begin
  for v_item in
    select * from jsonb_to_recordset(coalesce(p_rinci, '[]'::jsonb))
      as x(lapisan_id uuid, packing_id uuid, jumlah numeric, harga numeric)
  loop
    if coalesce(v_item.jumlah, 0) <= 0 then
      continue;
    end if;

    update public.lapisan_packing set sisa = sisa + v_item.jumlah
     where id = v_item.lapisan_id;

    if not found then
      insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
      select p.pemilik, p.id, current_date, v_item.jumlah, v_item.jumlah, coalesce(v_item.harga, p.harga)
        from public.packing p where p.id = v_item.packing_id;
    end if;

    if v_item.packing_id is not null and not (v_item.packing_id = any (v_ids)) then
      v_ids := v_ids || v_item.packing_id;
    end if;
  end loop;

  foreach v_id in array v_ids loop
    perform fun.sinkron_packing(v_id);
  end loop;
end;
$$;

-- === 4. Tambah stok = lapisan baru ===
create or replace function public.tambah_stok_bahan(p_id uuid, p_jumlah numeric, p_harga numeric)
returns public.bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris public.bahan;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_harga numeric := round(coalesce(p_harga, 0), 2);
begin
  if auth.uid() is null then
    raise exception 'Tambah stok butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang datang harus lebih dari nol.';
  end if;
  if v_harga < 0 then
    raise exception 'Harga beli tidak boleh minus.';
  end if;

  select * into v_baris
    from public.bahan
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
  end if;

  insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
  values (v_baris.pemilik, p_id, current_date, v_jumlah, v_jumlah, v_harga);

  perform fun.sinkron_bahan(p_id);

  select * into v_baris from public.bahan where id = p_id;
  return v_baris;
end;
$$;

create or replace function public.tambah_stok_packing(p_id uuid, p_jumlah numeric, p_harga numeric)
returns public.packing
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris public.packing;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_harga numeric := round(coalesce(p_harga, 0), 2);
begin
  if auth.uid() is null then
    raise exception 'Tambah stok butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang datang harus lebih dari nol.';
  end if;
  if v_harga < 0 then
    raise exception 'Harga beli tidak boleh minus.';
  end if;

  select * into v_baris
    from public.packing
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan packing tidak ditemukan di daftar.';
  end if;

  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values (v_baris.pemilik, p_id, current_date, v_jumlah, v_jumlah, v_harga);

  perform fun.sinkron_packing(p_id);

  select * into v_baris from public.packing where id = p_id;
  return v_baris;
end;
$$;

revoke all on function public.tambah_stok_bahan(uuid, numeric, numeric) from public, anon;
grant execute on function public.tambah_stok_bahan(uuid, numeric, numeric) to authenticated;
revoke all on function public.tambah_stok_packing(uuid, numeric, numeric) from public, anon;
grant execute on function public.tambah_stok_packing(uuid, numeric, numeric) to authenticated;

-- === 5. Produksi memotong lapisan tertua ===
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
  v_harga numeric;
  v_rinci jsonb;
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
    select b.id, b.nama, b.satuan, b.cara_hitung, b.produk_per_kemasan, m.jumlah as pemakaian
      from public.template_bahan m
      join public.bahan b on b.id = m.bahan_id
     where m.template_id = p_template_id
     order by m.urutan, b.nama
  loop
    v_urut := v_urut + 1;
    v_perlu := fun.perlu_bahan(v_baris.cara_hitung, v_baris.produk_per_kemasan, v_baris.pemakaian, p_jumlah, v_baris.nama);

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

  update public.produksi
     set hpp_total = v_total,
         hpp_buah = round(v_total / p_jumlah, 2)
   where id = v_hasil.id
  returning * into v_hasil;

  return v_hasil;
end;
$$;

-- === 6. Rejeck memotong lapisan tertua ===
create or replace function public.catat_rejeck(
  p_bahan_id uuid,
  p_jumlah numeric default null,
  p_biji int default null,
  p_tanggal date default current_date,
  p_alasan text default '',
  p_isi numeric default null
)
returns public.rejeck_bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_jumlah numeric;
  v_isi numeric;
  v_satuan text;
  v_rinci jsonb;
  v_rugi numeric;
  v_harga numeric;
  v_hasil public.rejeck_bahan;
begin
  if v_uid is null then
    raise exception 'Catatan rejeck butuh akun yang login.';
  end if;

  if p_jumlah is not null and p_biji is not null then
    raise exception 'Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.';
  end if;
  if p_jumlah is null and p_biji is null then
    raise exception 'Tulis dulu berapa bahan yang dibuang, dalam satuan beli atau hitungan biji.';
  end if;
  if p_jumlah is not null and p_jumlah <= 0 then
    raise exception 'Jumlah rejeck harus lebih dari nol.';
  end if;
  if p_biji is not null and p_biji <= 0 then
    raise exception 'Hitungan biji yang rejeck harus lebih dari nol.';
  end if;
  if p_isi is not null and p_biji is null then
    raise exception 'Takaran sekali pakai cuma dipakai kalau mencatat per biji.';
  end if;

  select b.id, b.nama, b.satuan, b.harga, b.kuantitas, b.isi_per_kemasan, b.pemilik
    into v_baris
    from public.bahan b
   where b.id = p_bahan_id
     for update;
  if not found then
    raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
  end if;

  v_satuan := case when v_baris.satuan = '' then '' else ' ' || v_baris.satuan end;

  if p_biji is not null then
    v_isi := coalesce(p_isi, v_baris.isi_per_kemasan);
    v_jumlah := fun.biji_ke_satuan(p_biji, v_isi, v_baris.nama, v_baris.satuan);
  else
    v_isi := v_baris.isi_per_kemasan;
    v_jumlah := round(p_jumlah, 3);
  end if;

  if v_jumlah <= 0 then
    raise exception 'Bahan "%": rejeck % terlalu kecil untuk stok bahan ini, minimal 0,001%.',
      v_baris.nama,
      case when p_biji is not null then fun.angka_id(p_biji) || ' biji' else fun.angka_id(p_jumlah) || v_satuan end,
      case when v_satuan = '' then ' satu satuan beli' else v_satuan end;
  end if;

  if v_baris.kuantitas < v_jumlah then
    raise exception 'Bahan "%": rejeck %, sisa di gudang cuma %, stok akan jadi minus.',
      v_baris.nama, fun.angka_id(v_jumlah) || v_satuan,
      fun.angka_id(v_baris.kuantitas) || v_satuan;
  end if;

  v_rinci := fun.pakai_lapisan_bahan(v_baris.id, v_jumlah);
  select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0)
    into v_rugi
    from jsonb_array_elements(v_rinci) x;
  v_rugi := round(v_rugi, 2);
  v_harga := round(v_rugi / v_jumlah, 2);

  insert into public.rejeck_bahan
    (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan, biji, jumlah, rugi,
     alasan, pencatat_id, lapisan_rinci)
  values
    (coalesce(p_tanggal, current_date), v_baris.id, v_baris.nama, v_baris.satuan, v_harga,
     coalesce(v_isi, 0), p_biji, v_jumlah, v_rugi, trim(coalesce(p_alasan, '')), v_uid, v_rinci)
  returning * into v_hasil;

  perform fun.sinkron_bahan(v_baris.id);

  return v_hasil;
end;
$$;

create or replace function public.ubah_rejeck(
  p_id uuid,
  p_jumlah numeric default null,
  p_biji int default null,
  p_tanggal date default null,
  p_alasan text default null,
  p_isi numeric default null
)
returns public.rejeck_bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.rejeck_bahan;
  v_sisa numeric;
  v_jumlah numeric;
  v_isi numeric;
  v_satuan text;
  v_rinci jsonb;
  v_rugi numeric;
  v_harga numeric;
  v_hasil public.rejeck_bahan;
begin
  if v_uid is null then
    raise exception 'Mengubah catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama from public.rejeck_bahan where id = p_id for update;
  if not found then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;

  if p_jumlah is not null and p_biji is not null then
    raise exception 'Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.';
  end if;
  if p_isi is not null and p_biji is null then
    raise exception 'Takaran sekali pakai cuma dipakai kalau mencatat per biji.';
  end if;

  -- Hanya memperbaiki tanggal/alasan: angka, harga, dan lapisannya tidak disentuh.
  if p_jumlah is null and p_biji is null then
    update public.rejeck_bahan
       set tanggal = coalesce(p_tanggal, tanggal),
           alasan = coalesce(trim(p_alasan), alasan)
     where id = p_id
    returning * into v_hasil;
    return v_hasil;
  end if;

  if p_biji is not null then
    if p_biji <= 0 then
      raise exception 'Hitungan biji yang rejeck harus lebih dari nol.';
    end if;
    v_isi := coalesce(p_isi, v_lama.isi_per_kemasan);
    v_jumlah := fun.biji_ke_satuan(p_biji, v_isi, v_lama.bahan_nama, v_lama.bahan_satuan);
  else
    if p_jumlah <= 0 then
      raise exception 'Jumlah rejeck harus lebih dari nol.';
    end if;
    v_isi := v_lama.isi_per_kemasan;
    v_jumlah := round(p_jumlah, 3);
  end if;

  v_satuan := case when v_lama.bahan_satuan = '' then '' else ' ' || v_lama.bahan_satuan end;

  if v_jumlah <= 0 then
    raise exception 'Bahan "%": rejeck % terlalu kecil untuk stok bahan ini, minimal 0,001%.',
      v_lama.bahan_nama,
      case when p_biji is not null then fun.angka_id(p_biji) || ' biji' else fun.angka_id(p_jumlah) || v_satuan end,
      case when v_satuan = '' then ' satu satuan beli' else v_satuan end;
  end if;

  select b.kuantitas into v_sisa
    from public.bahan b
   where b.id = v_lama.bahan_id
     for update;
  if not found then
    raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
  end if;

  -- Potongan lama dilepas dulu ke lapisan asalnya, baru angka barunya dipotong.
  if jsonb_array_length(coalesce(v_lama.lapisan_rinci, '[]'::jsonb)) > 0 then
    perform fun.kembalikan_lapisan_bahan(v_lama.bahan_id, v_lama.lapisan_rinci);
  else
    insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
    select b.pemilik, v_lama.bahan_id, v_lama.tanggal, v_lama.jumlah, v_lama.jumlah, v_lama.harga
      from public.bahan b where b.id = v_lama.bahan_id;
  end if;
  perform fun.sinkron_bahan(v_lama.bahan_id);

  select b.kuantitas into v_sisa
    from public.bahan b
   where b.id = v_lama.bahan_id
     for update;
  if not found then
    raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
  end if;

  if v_sisa < v_jumlah then
    raise exception 'Bahan "%": rejeck %, sisa di gudang cuma %, stok akan jadi minus.',
      v_lama.bahan_nama, fun.angka_id(v_jumlah) || v_satuan,
      fun.angka_id(v_sisa) || v_satuan;
  end if;

  v_rinci := fun.pakai_lapisan_bahan(v_lama.bahan_id, v_jumlah);
  select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0)
    into v_rugi
    from jsonb_array_elements(v_rinci) x;
  v_rugi := round(v_rugi, 2);
  v_harga := round(v_rugi / v_jumlah, 2);

  update public.rejeck_bahan
     set tanggal = coalesce(p_tanggal, tanggal),
         alasan = coalesce(trim(p_alasan), alasan),
         biji = case
                  when p_biji is not null then p_biji
                  when p_jumlah is not null then null
                  else biji
                end,
         isi_per_kemasan = v_isi,
         harga = v_harga,
         jumlah = v_jumlah,
         rugi = v_rugi,
         lapisan_rinci = v_rinci
   where id = p_id
  returning * into v_hasil;

  perform fun.sinkron_bahan(v_lama.bahan_id);

  return v_hasil;
end;
$$;

create or replace function public.hapus_rejeck(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_lama public.rejeck_bahan;
begin
  if auth.uid() is null then
    raise exception 'Menghapus catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama from public.rejeck_bahan where id = p_id for update;
  if not found then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;

  delete from public.rejeck_bahan where id = p_id;

  if jsonb_array_length(coalesce(v_lama.lapisan_rinci, '[]'::jsonb)) > 0 then
    perform fun.kembalikan_lapisan_bahan(v_lama.bahan_id, v_lama.lapisan_rinci);
  else
    insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
    select b.pemilik, v_lama.bahan_id, v_lama.tanggal, v_lama.jumlah, v_lama.jumlah, v_lama.harga
      from public.bahan b where b.id = v_lama.bahan_id;
  end if;

  perform fun.sinkron_bahan(v_lama.bahan_id);
end;
$$;

revoke all on function public.catat_rejeck(uuid, numeric, int, date, text, numeric) from public, anon;
grant execute on function public.catat_rejeck(uuid, numeric, int, date, text, numeric) to authenticated;
revoke all on function public.ubah_rejeck(uuid, numeric, int, date, text, numeric) from public, anon;
grant execute on function public.ubah_rejeck(uuid, numeric, int, date, text, numeric) to authenticated;
revoke all on function public.hapus_rejeck(uuid) from public, anon;
grant execute on function public.hapus_rejeck(uuid) to authenticated;

-- === 7. Return masuk di harga asal produksi ===
-- Isi gudang yang dulu dipotong produksi berasal dari lapisan-lapisan tertentu. Saat barang balik,
-- harganya diambil dari rata-rata biaya bahan itu di catatan produksi template yang bersangkutan,
-- jadi rugi return dihitung dengan uang yang memang sudah keluar — bukan harga bahan hari ini.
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
  v_asal numeric;
  v_lapisan uuid;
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

  select b.jumlah, b.template_id, b.template_nama into v_kirim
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

    select b.nama, b.satuan, b.harga, b.isi_per_kemasan, b.pemilik into v_bahan
      from public.bahan b
     where b.id = v_baris.bahan_id
       for update;

    -- Harga asal: rata-rata biaya bahan ini di semua produksi template yang barangnya dikirim.
    select round(sum(pb.biaya) / nullif(sum(pb.terpakai), 0), 2) into v_asal
      from public.produksi_bahan pb
      join public.produksi p on p.id = pb.produksi_id
     where p.template_id = v_kirim.template_id
       and pb.bahan_id = v_baris.bahan_id
       and p.pemilik = v_bahan.pemilik;
    v_asal := coalesce(v_asal, v_bahan.harga);

    if v_baris.tindakan = 'perbaiki' then
      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_asal,
              v_jumlah, 'perbaiki', 0, v_urut);
      continue;
    end if;

    -- Barang yang balik menjadi lapisan baru di harga asal produksi. Bagian yang dibuang
    -- langsung memotong lapisan itu sendiri, jadi ruginya memakai harga yang sama.
    insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
    values (v_bahan.pemilik, v_baris.bahan_id, coalesce(p_tanggal, current_date),
            v_jumlah, v_jumlah, v_asal)
    returning id into v_lapisan;

    if v_baris.tindakan = 'buang' then
      v_rejeck_rugi := round(v_jumlah * v_asal, 2);

      insert into public.rejeck_bahan
        (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan, biji, jumlah, rugi,
         alasan, pencatat_id, lapisan_rinci)
      values (coalesce(p_tanggal, current_date), v_baris.bahan_id, v_bahan.nama, v_bahan.satuan,
              v_asal, v_bahan.isi_per_kemasan, null, v_jumlah, v_rejeck_rugi,
              case
                when trim(coalesce(v_baris.alasan, '')) <> '' then trim(v_baris.alasan)
                else 'Bagian dari return ' || v_kirim.template_nama
              end,
              v_uid,
              jsonb_build_array(jsonb_build_object(
                'lapisan_id', v_lapisan, 'jumlah', v_jumlah, 'harga', v_asal)))
      returning id into v_rejeck;

      update public.lapisan_bahan set sisa = 0 where id = v_lapisan;
      v_rugi := v_rugi + v_rejeck_rugi;

      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rejeck_id,
         lapisan_id, rugi, urutan)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_asal,
              v_jumlah, 'buang', v_rejeck, v_lapisan, v_rejeck_rugi, v_urut);
    else
      insert into public.return_bagian
        (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, lapisan_id,
         rugi, urutan)
      values (v_hasil.id, v_baris.bahan_id, v_bahan.nama, v_bahan.satuan, v_asal,
              v_jumlah, 'stok', v_lapisan, 0, v_urut);
    end if;

    perform fun.sinkron_bahan(v_baris.bahan_id);
  end loop;

  update public.return_barang set rugi = v_rugi where id = v_hasil.id returning * into v_hasil;

  return v_hasil;
end;
$$;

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
  v_lap numeric;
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
    select g.bahan_id, g.bahan_nama, g.jumlah, g.tindakan, g.rejeck_id, g.lapisan_id into v_b
      from public.return_bagian g
     where g.id = v_bid;
    if not found then
      continue;
    end if;

    delete from public.return_bagian where id = v_bid;

    if v_b.rejeck_id is not null then
      select r.jumlah into v_rj from public.rejeck_bahan r where r.id = v_b.rejeck_id;
      -- Catatan rejeck bagian return dihapus tanpa menyentuh lapisan: lapisan return-nya yang
      -- akan dilepas di bawah, jadi stok tidak dikembalikan dua kali.
      delete from public.rejeck_bahan where id = v_b.rejeck_id;
    end if;

    if v_b.lapisan_id is not null then
      select l.sisa into v_lap from public.lapisan_bahan l where l.id = v_b.lapisan_id;
      if found then
        -- Bagian 'stok' yang sudah terpakai produksi tidak boleh dihapus diam-diam: barangnya
        -- sudah berubah jadi produk lain. Bagian 'buang' memang sudah habis (sisa 0).
        if v_b.tindakan = 'stok' and v_lap < v_b.jumlah then
          raise exception 'Bahan "%": stok tinggal %, bagian return ini %, sudah terlanjur dipakai produksi — koreksi stoknya dulu.',
            v_b.bahan_nama, fun.angka_id(v_lap), fun.angka_id(v_b.jumlah);
        end if;
        delete from public.lapisan_bahan where id = v_b.lapisan_id;
      end if;
    elsif v_b.tindakan = 'stok' or v_b.rejeck_id is not null then
      -- Catatan return lama (sebelum ada lapisan): jatuhkan stoknya seperti dulu.
      select b.kuantitas into v_sisa from public.bahan b where b.id = v_b.bahan_id for update;
      if not found then
        raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
      end if;
      if v_b.rejeck_id is not null then
        update public.bahan set kuantitas = kuantitas + v_rj where id = v_b.bahan_id;
      end if;
      select b.kuantitas into v_sisa from public.bahan b where b.id = v_b.bahan_id for update;
      if v_sisa < v_b.jumlah then
        raise exception 'Bahan "%": stok tinggal %, bagian return ini %, sudah terlanjur dipakai produksi — koreksi stoknya dulu.',
          v_b.bahan_nama, fun.angka_id(v_sisa), fun.angka_id(v_b.jumlah);
      end if;
      update public.bahan set kuantitas = kuantitas - v_b.jumlah where id = v_b.bahan_id;
    end if;

    perform fun.sinkron_bahan(v_b.bahan_id);
  end loop;

  delete from public.return_barang where id = p_id;
end;
$$;

revoke all on function public.catat_return(uuid, int, jsonb, date, text) from public, anon;
grant execute on function public.catat_return(uuid, int, jsonb, date, text) to authenticated;
revoke all on function public.hapus_return(uuid) from public, anon;
grant execute on function public.hapus_return(uuid) to authenticated;

-- === 8. Bekal kirim memotong lapisan packing ===
-- Pemicu lama memotong `packing.kuantitas` langsung, sedangkan HPP dihitung pemicu lain dengan
-- harga yang berlaku saat itu. Keduanya digabung di sini supaya baris kirim menyimpan rincian
-- lapisan bekal yang benar-benar dipakai, dan mengembalikannya persis saat baris diubah/dihapus.
drop trigger if exists pengiriman_barang_stok_packing on public.pengiriman_barang;
drop trigger if exists pengiriman_barang_isi_hpp on public.pengiriman_barang;
drop function if exists fun.stok_packing_barang();

create or replace function fun.isi_hpp_kirim() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_hpp numeric;
  v_bekal numeric := 0;
  v_rinci jsonb := '[]'::jsonb;
  v_bagian record;
  v_rinci_bagian jsonb;
begin
  -- Baris yang angkanya tidak berubah tidak dihitung ulang — HPP yang sudah dibekukan tidak
  -- boleh bergeser cuma karena urutan atau pembelinya disusun ulang.
  if tg_op = 'UPDATE'
     and new.template_id = old.template_id
     and new.jumlah = old.jumlah
     and new.paket_id is not distinct from old.paket_id
     and new.jumlah_paket = old.jumlah_paket then
    new.hpp_buah := old.hpp_buah;
    new.hpp_total := old.hpp_total;
    new.bekal_rinci := old.bekal_rinci;
    return new;
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    if jsonb_array_length(coalesce(old.bekal_rinci, '[]'::jsonb)) > 0 then
      perform fun.kembalikan_lapisan_packing(old.bekal_rinci);
    elsif old.paket_id is not null then
      -- Baris lama belum punya rincian lapisan: kembalikan sebanyak pemakaian format paketnya
      -- di harga packing yang sedang tampil.
      for v_bagian in
        select m.packing_id, m.jumlah * old.jumlah_paket as pakai
          from public.template_packing_bagian m
         where m.paket_id = old.paket_id
      loop
        insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
        select p.pemilik, p.id, current_date, v_bagian.pakai, v_bagian.pakai, p.harga
          from public.packing p where p.id = v_bagian.packing_id;
        perform fun.sinkron_packing(v_bagian.packing_id);
      end loop;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  -- Harga pokok yang benar-benar keluar dari gudang: rata-rata semua catatan produksi produk
  -- ini, bukan harga bahan hari ini. Produksi yang sudah lewat tidak berubah angkanya.
  select round(sum(p.hpp_total) / nullif(sum(p.jumlah), 0), 2)
    into v_hpp
    from public.produksi p
   where p.template_id = new.template_id
     and p.pemilik = coalesce(new.pemilik, auth.uid());

  if new.paket_id is not null then
    for v_bagian in
      select m.packing_id, m.jumlah * new.jumlah_paket as pakai
        from public.template_packing_bagian m
       where m.paket_id = new.paket_id
    loop
      v_rinci_bagian := fun.pakai_lapisan_packing(v_bagian.packing_id, v_bagian.pakai);
      v_rinci := v_rinci || v_rinci_bagian;
      perform fun.sinkron_packing(v_bagian.packing_id);
    end loop;

    select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0)
      into v_bekal
      from jsonb_array_elements(v_rinci) x;
    v_bekal := round(v_bekal, 2);
  end if;

  new.bekal_rinci := v_rinci;
  new.hpp_buah := coalesce(v_hpp, 0);
  new.hpp_total := round(coalesce(v_hpp, 0) * new.jumlah + coalesce(v_bekal, 0), 2);
  return new;
end;
$$;

create trigger pengiriman_barang_stok_hpp before insert or update or delete on public.pengiriman_barang
  for each row execute function fun.isi_hpp_kirim();

revoke all on function fun.isi_hpp_kirim() from public, anon;

-- HPP bekal baris lama tidak dihitung ulang. Hanya baris tanpa angka HPP yang diisi, sama seperti
-- migrasi 0022; lapisannya tidak bisa direkonstruksi untuk kejadian yang sudah lewat.
update public.pengiriman_barang b
   set hpp_buah = coalesce((
         select round(sum(p.hpp_total) / nullif(sum(p.jumlah), 0), 2)
           from public.produksi p
          where p.template_id = b.template_id
            and p.pemilik = b.pemilik
       ), 0)
 where b.hpp_buah = 0
   and b.hpp_total = 0;

update public.pengiriman_barang b
   set hpp_total = round(
         b.hpp_buah * b.jumlah
         + coalesce((
             select sum(m.jumlah * pk.harga) * b.jumlah_paket
               from public.template_packing_bagian m
               join public.packing pk on pk.id = m.packing_id
              where m.paket_id = b.paket_id
           ), 0),
         2)
 where b.hpp_total = 0;

revoke all on function fun.jaga_lapisan_stok() from public, anon;
revoke all on function fun.isi_lapisan_awal() from public, anon;
revoke all on function fun.sinkron_bahan(uuid) from public, anon;
revoke all on function fun.sinkron_packing(uuid) from public, anon;
revoke all on function fun.pakai_lapisan_bahan(uuid, numeric) from public, anon;
revoke all on function fun.pakai_lapisan_packing(uuid, numeric) from public, anon;
revoke all on function fun.kembalikan_lapisan_bahan(uuid, jsonb) from public, anon;
revoke all on function fun.kembalikan_lapisan_packing(jsonb) from public, anon;
grant execute on function fun.pakai_lapisan_bahan(uuid, numeric) to authenticated;
grant execute on function fun.pakai_lapisan_packing(uuid, numeric) to authenticated;
