-- 0030_pecahan_kemasan.sql
-- Satu bahan/packing yang dihitung per kemasan boleh punya beberapa ukuran potongan.
--
-- Contoh: 1 lembar triplek bisa dipotong jadi 10 bagian kecil (tutup celengan), 5 bagian
-- sedang (bodi kecil), atau 2 bagian besar (bodi besar). Sebelum ini Daftar Bahan hanya
-- menyimpan satu angka (produk_per_kemasan / paket_per_kemasan), jadi potongan lain harus
-- dihitung manual lewat "kali pakai".
--
--   * bahan_pecahan / packing_pecahan = daftar ukuran potongan tambahan tiap bahan.
--     Ukuran utama tetap kolom lama di baris induk, supaya data lama tidak berubah arti.
--   * template_bahan.per_kemasan / template_packing_bagian.per_kemasan = ukuran yang dipilih
--     template itu (null = pakai ukuran utama). Angkanya dibekukan di baris template, jadi
--     menghapus ukuran dari daftar tidak mengubah template yang sudah memakainya — sama
--     seperti HPP yang dibekukan.

-- === 1. Daftar ukuran potongan ===

create table public.bahan_pecahan (
  id uuid primary key default gen_random_uuid(),
  bahan_id uuid not null references public.bahan(id) on delete cascade,
  jumlah_bagian int not null check (jumlah_bagian > 0),
  pemilik uuid not null default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create index bahan_pecahan_bahan_idx on public.bahan_pecahan (bahan_id);
create index bahan_pecahan_pemilik_idx on public.bahan_pecahan (pemilik);
create unique index bahan_pecahan_ukuran_idx on public.bahan_pecahan (bahan_id, jumlah_bagian);

create table public.packing_pecahan (
  id uuid primary key default gen_random_uuid(),
  packing_id uuid not null references public.packing(id) on delete cascade,
  jumlah_bagian int not null check (jumlah_bagian > 0),
  pemilik uuid not null default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create index packing_pecahan_packing_idx on public.packing_pecahan (packing_id);
create index packing_pecahan_pemilik_idx on public.packing_pecahan (pemilik);
create unique index packing_pecahan_ukuran_idx on public.packing_pecahan (packing_id, jumlah_bagian);

alter table public.bahan_pecahan enable row level security;
alter table public.packing_pecahan enable row level security;

grant select, insert, update, delete on public.bahan_pecahan to authenticated;
grant select, insert, update, delete on public.packing_pecahan to authenticated;

-- === 2. Ukuran yang dipilih template ===

alter table public.template_bahan
  add column if not exists per_kemasan numeric(14, 3)
  check (per_kemasan is null or per_kemasan > 0);

alter table public.template_packing_bagian
  add column if not exists per_kemasan numeric(14, 3)
  check (per_kemasan is null or per_kemasan > 0);

comment on column public.template_bahan.per_kemasan is
  'Ukuran potongan yang dipilih template ini (null = ukuran utama di Daftar Bahan).';
comment on column public.template_packing_bagian.per_kemasan is
  'Ukuran potongan yang dipilih bekal paket ini (null = ukuran utama di Input Bahan Packing).';

-- === 3. Keamanan: kamar akun, akun aktif, rujukan sekamar ===

create policy baca_pecahan_bahan on public.bahan_pecahan
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy tambah_pecahan_bahan on public.bahan_pecahan
  for insert to authenticated
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy ubah_pecahan_bahan on public.bahan_pecahan
  for update to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy hapus_pecahan_bahan on public.bahan_pecahan
  for delete to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

create policy baca_pecahan_packing on public.packing_pecahan
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy tambah_pecahan_packing on public.packing_pecahan
  for insert to authenticated
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy ubah_pecahan_packing on public.packing_pecahan
  for update to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy hapus_pecahan_packing on public.packing_pecahan
  for delete to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop trigger if exists jaga_pemilik on public.bahan_pecahan;
create trigger jaga_pemilik before insert or update or delete on public.bahan_pecahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_pemilik on public.packing_pecahan;
create trigger jaga_pemilik before insert or update or delete on public.packing_pecahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.bahan_pecahan;
create trigger jaga_akun_aktif before insert or update or delete on public.bahan_pecahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_akun_aktif on public.packing_pecahan;
create trigger jaga_akun_aktif before insert or update or delete on public.packing_pecahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_rujukan_ruang on public.bahan_pecahan;
create trigger jaga_rujukan_ruang before insert or update on public.bahan_pecahan
  for each row execute function fun.jaga_rujukan_ruang('bahan', 'bahan_id');

drop trigger if exists jaga_rujukan_ruang on public.packing_pecahan;
create trigger jaga_rujukan_ruang before insert or update on public.packing_pecahan
  for each row execute function fun.jaga_rujukan_ruang('packing', 'packing_id');

-- === 4. catat_produksi memakai ukuran yang dipilih template ===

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

  -- Ukuran potongan template menang atas ukuran utama di Daftar Bahan; kosong berarti ikut
  -- ukuran utama, jadi data lama tetap sah.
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

  if v_kurang <> '' then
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
