-- 0076_setengah_pecahan_dan_yield.sql
-- Stok Proses Barang 1 (½ jadi) bisa dibagi untuk beberapa produk, seperti bahan
-- kemasan (lem: 1 blek untuk 1500 atau 3000 pcs). Tabel setengah_pecahan menyimpan
-- daftar ukuran potongan alternatif tiap template ½ jadi, dan kolom template_bahan.
-- per_kemasan (yang sudah ada) kini juga dipakai untuk baris komponen ½ jadi:
--   per_kemasan > 0  => 1 unit stok melayani per_kemasan produk (yield), jumlah = kali pakai
--   per_kemasan null/0 => perilaku lama: jumlah = unit per produk.
-- Data lama tetap sah karena per_kemasan default null.

-- === 1. Tabel yield alternatif untuk ½ jadi ===

create table if not exists public.setengah_pecahan (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.template(id) on delete cascade,
  jumlah_bagian int not null check (jumlah_bagian > 0),
  pemilik uuid not null default auth.uid(),
  dibuat_pada timestamptz not null default now()
);

create index if not exists setengah_pecahan_template_idx on public.setengah_pecahan (template_id);
create index if not exists setengah_pecahan_pemilik_idx on public.setengah_pecahan (pemilik);
create unique index if not exists setengah_pecahan_ukuran_idx on public.setengah_pecahan (template_id, jumlah_bagian);

alter table public.setengah_pecahan enable row level security;

grant select, insert, update, delete on public.setengah_pecahan to authenticated;

drop policy if exists baca_pecahan_setengah on public.setengah_pecahan;
create policy baca_pecahan_setengah on public.setengah_pecahan
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists tambah_pecahan_setengah on public.setengah_pecahan;
create policy tambah_pecahan_setengah on public.setengah_pecahan
  for insert to authenticated
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists ubah_pecahan_setengah on public.setengah_pecahan;
create policy ubah_pecahan_setengah on public.setengah_pecahan
  for update to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
drop policy if exists hapus_pecahan_setengah on public.setengah_pecahan;
create policy hapus_pecahan_setengah on public.setengah_pecahan
  for delete to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop trigger if exists jaga_pemilik on public.setengah_pecahan;
create trigger jaga_pemilik before insert or update or delete on public.setengah_pecahan
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.setengah_pecahan;
create trigger jaga_akun_aktif before insert or update or delete on public.setengah_pecahan
  for each row execute function fun.jaga_akun_aktif();

drop trigger if exists jaga_rujukan_ruang on public.setengah_pecahan;
create trigger jaga_rujukan_ruang before insert or update on public.setengah_pecahan
  for each row execute function fun.jaga_rujukan_ruang('template', 'template_id');

-- === 2. hpp_komponen: komponen ½ jadi menghormati per_kemasan (yield) ===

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
      select p.hpp_buah into v_hpp
        from public.produksi p
       where p.template_id = v_baris.komponen_id
       order by p.tanggal desc, p.dibuat_pada desc
       limit 1;
      if v_hpp is null then
        v_hpp := fun.hpp_komponen(v_baris.komponen_id, p_sisa - 1);
      end if;
      if v_baris.per_kemasan is not null and v_baris.per_kemasan > 0 then
        v_total := v_total + v_hpp * coalesce(nullif(v_baris.jumlah, 0), 1) / v_baris.per_kemasan;
      else
        v_total := v_total + v_hpp * coalesce(v_baris.jumlah, 0);
      end if;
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

-- === 3. catat_produksi: komponen ½ jadi menghormati per_kemasan (yield) ===
-- Salinan dari 0041, hanya bagian komponen (pemeriksaan stok + pemotongan) yang berubah.

create or replace function public.catat_produksi(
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
  v_penyesuaian_k numeric;
  v_ada_komponen boolean := false;
  v_ada_packing boolean := false;
  v_faktor numeric;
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

  -- Komponen ½ jadi: per_kemasan > 0 berarti yield (1 unit melayani N produk).
  for v_baris in
    select t.id, t.nama, m.jumlah as pemakaian, m.per_kemasan
      from public.template_bahan m
      join public.template t on t.id = m.komponen_id
     where m.template_id = p_template_id
     order by m.urutan, t.nama
     for update of t
  loop
    v_ada_komponen := true;
    if v_baris.per_kemasan is not null and v_baris.per_kemasan > 0 then
      v_faktor := coalesce(nullif(v_baris.pemakaian, 0), 1);
      if v_baris.per_kemasan <= 0 then
        raise exception 'Komponen "%": ukuran potongan tidak boleh nol.', v_baris.nama;
      end if;
    else
      if v_baris.pemakaian is null or v_baris.pemakaian <= 0 then
        raise exception 'Komponen "%": tulis dulu kebutuhannya untuk 1 produk.', v_baris.nama;
      end if;
      v_faktor := v_baris.pemakaian;
    end if;

    if v_baris.per_kemasan is not null and v_baris.per_kemasan > 0 then
      v_perlu := trim_scale(v_faktor * p_jumlah / v_baris.per_kemasan);
    else
      v_perlu := trim_scale(v_faktor * p_jumlah);
    end if;

    select coalesce(sum(p.jumlah), 0) into v_diproduksi_k
      from public.produksi p where p.template_id = v_baris.id;
    select coalesce(sum(b.jumlah), 0) into v_dikirim_k
      from public.pengiriman_barang b where b.template_id = v_baris.id;
    select coalesce(sum(s.terpakai), 0) into v_terpakai_k
      from public.produksi_setengah s where s.komponen_id = v_baris.id;
    select coalesce(sum(n.jumlah), 0) into v_penyesuaian_k
      from public.penyesuaian_stok_barang n where n.template_id = v_baris.id;
    v_sisa := v_diproduksi_k - v_dikirim_k - v_terpakai_k + v_penyesuaian_k;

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
    select t.id, t.nama, m.jumlah as pemakaian, m.per_kemasan
      from public.template_bahan m
      join public.template t on t.id = m.komponen_id
     where m.template_id = p_template_id
     order by m.urutan, t.nama
  loop
    v_urut := v_urut + 1;
    if v_baris.per_kemasan is not null and v_baris.per_kemasan > 0 then
      v_faktor := coalesce(nullif(v_baris.pemakaian, 0), 1);
      v_perlu := trim_scale(v_faktor * p_jumlah / v_baris.per_kemasan);
    else
      v_perlu := trim_scale(coalesce(v_baris.pemakaian, 0) * p_jumlah);
    end if;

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

notify pgrst, 'reload schema';