-- 0111: Bahan barang yang dicentang Template Packing bisa dipakai di mode asli.
--
-- Sebelumnya template_packing_bagian hanya menyimpan packing_id (NOT NULL), jadi bahan
-- barang yang dicentang pakai_template_kemasan tidak bisa disimpan di mode asli. Kolom
-- bahan_id ditambahkan, packing_id dibuat nullable, dan pemicu stok/HPP kirim diperluas
-- agar bekal bahan ikut memotong lapisan bahan.

-- 1. Skema: bahan_id nullable, packing_id nullable, sumber tunggal.
alter table public.template_packing_bagian
  add column if not exists bahan_id uuid references public.bahan (id) on delete restrict;

alter table public.template_packing_bagian
  alter column packing_id drop not null;

alter table public.template_packing_bagian
  drop constraint if exists template_packing_bagian_unik;

alter table public.template_packing_bagian
  add constraint template_packing_bagian_sumber check (
    (bahan_id is not null) <> (packing_id is not null)
  );

create unique index if not exists template_packing_bagian_paket_bahan_unik
  on public.template_packing_bagian (paket_id, bahan_id) where bahan_id is not null;

create unique index if not exists template_packing_bagian_paket_packing_unik
  on public.template_packing_bagian (paket_id, packing_id) where packing_id is not null;

create index if not exists template_packing_bagian_bahan_idx
  on public.template_packing_bagian (bahan_id);

-- 2. pakai_lapisan_bahan menyertakan bahan_id di rincian supaya kembalikan bisa merutekan.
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
      'lapisan_id', v_baris.id, 'bahan_id', p_bahan_id,
      'jumlah', v_ambil, 'harga', v_baris.harga));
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

-- 3. Helper kembalikan bekal rinci campuran (packing + bahan).
create or replace function fun.kembalikan_bekal_rinci(p_rinci jsonb)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item record;
  v_ids uuid[] := '{}';
  v_bahan_ids uuid[] := '{}';
  v_id uuid;
  v_bid uuid;
begin
  for v_item in
    select * from jsonb_to_recordset(coalesce(p_rinci, '[]'::jsonb))
      as x(lapisan_id uuid, packing_id uuid, bahan_id uuid, jumlah numeric, harga numeric)
  loop
    if coalesce(v_item.jumlah, 0) <= 0 then
      continue;
    end if;

    if v_item.packing_id is not null then
      update public.lapisan_packing set sisa = sisa + v_item.jumlah
       where id = v_item.lapisan_id;
      if not found then
        insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
        select p.pemilik, p.id, current_date, v_item.jumlah, v_item.jumlah, coalesce(v_item.harga, p.harga)
          from public.packing p where p.id = v_item.packing_id;
      end if;
      if not (v_item.packing_id = any (v_ids)) then
        v_ids := v_ids || v_item.packing_id;
      end if;
    else
      v_bid := v_item.bahan_id;
      if v_bid is null then
        select bahan_id into v_bid from public.lapisan_bahan where id = v_item.lapisan_id;
      end if;
      update public.lapisan_bahan set sisa = sisa + v_item.jumlah
       where id = v_item.lapisan_id;
      if not found and v_bid is not null then
        insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
        select b.pemilik, b.id, current_date, v_item.jumlah, v_item.jumlah, coalesce(v_item.harga, b.harga)
          from public.bahan b where b.id = v_bid;
      end if;
      if v_bid is not null and not (v_bid = any (v_bahan_ids)) then
        v_bahan_ids := v_bahan_ids || v_bid;
      end if;
    end if;
  end loop;

  foreach v_id in array v_ids loop
    perform fun.sinkron_packing(v_id);
  end loop;
  foreach v_id in array v_bahan_ids loop
    perform fun.sinkron_bahan(v_id);
  end loop;
end;
$$;

revoke all on function fun.kembalikan_bekal_rinci(jsonb) from public, anon;

-- 4. HPP kirim: bekal bahan ikut potong lapisan bahan.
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
      perform fun.kembalikan_bekal_rinci(old.bekal_rinci);
    elsif old.paket_id is not null then
      for v_bagian in
        select m.bahan_id, m.packing_id, m.jumlah * old.jumlah_paket as pakai
          from public.template_packing_bagian m
         where m.paket_id = old.paket_id
      loop
        if v_bagian.bahan_id is not null then
          insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
          select b.pemilik, b.id, current_date, v_bagian.pakai, v_bagian.pakai, b.harga
            from public.bahan b where b.id = v_bagian.bahan_id;
          perform fun.sinkron_bahan(v_bagian.bahan_id);
        else
          insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
          select p.pemilik, p.id, current_date, v_bagian.pakai, v_bagian.pakai, p.harga
            from public.packing p where p.id = v_bagian.packing_id;
          perform fun.sinkron_packing(v_bagian.packing_id);
        end if;
      end loop;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  select round(sum(p.hpp_total) / nullif(sum(p.jumlah), 0), 2)
    into v_hpp
    from public.produksi p
   where p.template_id = new.template_id
     and p.pemilik = coalesce(new.pemilik, auth.uid());

  if new.paket_id is not null then
    for v_bagian in
      select m.bahan_id, m.packing_id, m.jumlah * new.jumlah_paket as pakai
        from public.template_packing_bagian m
       where m.paket_id = new.paket_id
    loop
      if v_bagian.bahan_id is not null then
        v_rinci_bagian := fun.pakai_lapisan_bahan(v_bagian.bahan_id, v_bagian.pakai);
        perform fun.sinkron_bahan(v_bagian.bahan_id);
      else
        v_rinci_bagian := fun.pakai_lapisan_packing(v_bagian.packing_id, v_bagian.pakai);
        perform fun.sinkron_packing(v_bagian.packing_id);
      end if;
      v_rinci := v_rinci || v_rinci_bagian;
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

-- 5. periksa_barang_kirim: cek stok bahan bekal juga.
-- (disalin dari 0108 dengan tambahan v_butuh_bahan / v_kembali_bahan)
create or replace function fun.periksa_barang_kirim(p_barang jsonb, p_hari uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
  v_grup record;
  v_bagian record;
  v_bekal record;
  v_produk record;
  v_nama text;
  v_bulat int;
  v_paket text;
  v_paket_ke int;
  v_muat int;
  v_kunci text;
  v_grup_kunci text;
  v_pembeli text;
  v_terpakai text[] := '{}';
  v_urut int := 0;
  v_daftar jsonb := '[]'::jsonb;
  v_paket_grup jsonb := '{}'::jsonb;
  v_isi_grup jsonb;
  v_total jsonb := '{}'::jsonb;
  v_butuh jsonb := '{}'::jsonb;
  v_butuh_bahan jsonb := '{}'::jsonb;
  v_kembali jsonb := '{}'::jsonb;
  v_kembali_bahan jsonb := '{}'::jsonb;
  v_diproduksi numeric;
  v_dikirim numeric;
  v_terpakai_jadi numeric;
  v_penyesuaian_jadi numeric;
  v_sisa numeric;
  v_tinggal numeric;
  v_satuan text;
  v_pemilik uuid;
  v_pemilik_ruang uuid;
  v_grup_total int;
  v_bahan_nama text;
begin
  if p_barang is null or jsonb_typeof(p_barang) <> 'array' or jsonb_array_length(p_barang) = 0 then
    raise exception 'Tulis dulu daftar barang yang dikirim.';
  end if;

  select k.pemilik into v_pemilik_ruang from public.pengiriman k where k.id = p_hari;
  v_pemilik_ruang := coalesce(v_pemilik_ruang, auth.uid());

  if p_hari is not null then
    select coalesce(jsonb_object_agg(x.packing_id, x.pakai), '{}'::jsonb) into v_kembali
      from (
        select m.packing_id, sum(m.jumlah * b.jumlah_paket) as pakai
          from public.pengiriman_barang b
          join public.template_packing_bagian m on m.paket_id = b.paket_id
         where b.pengiriman_id = p_hari and m.packing_id is not null
         group by m.packing_id
      ) x;
    select coalesce(jsonb_object_agg(x.bahan_id, x.pakai), '{}'::jsonb) into v_kembali_bahan
      from (
        select m.bahan_id, sum(m.jumlah * b.jumlah_paket) as pakai
          from public.pengiriman_barang b
          join public.template_packing_bagian m on m.paket_id = b.paket_id
         where b.pengiriman_id = p_hari and m.bahan_id is not null
         group by m.bahan_id
      ) x;
  end if;

  for v_baris in
    select x.id, x.template_id, x.jumlah, x.pembeli, x.paket_id, x.jumlah_paket,
           x.paket_grup
      from jsonb_to_recordset(p_barang)
        as x(id uuid, template_id uuid, jumlah numeric, pembeli text, paket_id uuid,
             jumlah_paket numeric, paket_grup text)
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

    v_pembeli := btrim(coalesce(v_baris.pembeli, ''));
    v_kunci := concat(v_baris.template_id, '|', lower(v_pembeli));
    if v_kunci = any (v_terpakai) then
      raise exception 'Barang "%" ditulis dua kali dalam satu hari — satukan jumlahnya jadi satu baris.',
        v_nama;
    end if;
    v_terpakai := v_terpakai || v_kunci;

    if nullif(btrim(coalesce(v_baris.paket_grup, '')), '') is null then
      v_grup_kunci := 'baris-' || v_urut;
    else
      v_grup_kunci := btrim(v_baris.paket_grup);
    end if;

    v_paket := null;
    v_muat := null;
    if v_baris.paket_id is null then
      v_paket_ke := 1;
    else
      select p.nama, p.muat, p.pemilik into v_paket, v_muat, v_pemilik
        from public.template_packing p where p.id = v_baris.paket_id;
      if not found or v_pemilik <> v_pemilik_ruang then
        raise exception 'Format paket tidak ditemukan di menu Format Paket.';
      end if;
      v_paket_ke := greatest(round(coalesce(v_baris.jumlah_paket, 1))::int, 1);
    end if;

    v_isi_grup := v_paket_grup -> v_grup_kunci;
    if v_isi_grup is null then
      v_paket_grup := jsonb_set(
        v_paket_grup,
        array[v_grup_kunci],
        jsonb_build_object(
          'pembeli', v_pembeli,
          'total', v_bulat,
          'paket_id', v_baris.paket_id,
          'paket_nama', v_paket,
          'muat', v_muat,
          'jumlah_paket', v_paket_ke
        ),
        true
      );
    else
      if btrim(coalesce(v_isi_grup ->> 'pembeli', '')) <> v_pembeli then
        raise exception 'Semua varian dalam satu paket harus untuk pembeli yang sama.';
      end if;
      if v_baris.paket_id is not null and nullif(v_isi_grup ->> 'paket_id', '') is not null then
        raise exception 'Satu paket hanya boleh memakai satu template paket.';
      end if;
      v_isi_grup := v_isi_grup || jsonb_build_object(
        'total', coalesce((v_isi_grup ->> 'total')::int, 0) + v_bulat
      );
      if v_baris.paket_id is not null then
        v_isi_grup := v_isi_grup || jsonb_build_object(
          'paket_id', v_baris.paket_id,
          'paket_nama', v_paket,
          'muat', v_muat,
          'jumlah_paket', v_paket_ke
        );
      end if;
      v_paket_grup := jsonb_set(v_paket_grup, array[v_grup_kunci], v_isi_grup, true);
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
      'pembeli', v_pembeli,
      'paket_id', v_baris.paket_id,
      'jumlah_paket', v_paket_ke,
      'paket_grup', v_grup_kunci
    ));
  end loop;

  for v_grup in select key, value from jsonb_each(v_paket_grup)
  loop
    if nullif(v_grup.value ->> 'paket_id', '') is null then
      continue;
    end if;
    v_paket_ke := coalesce((v_grup.value ->> 'jumlah_paket')::int, 1);
    v_paket := coalesce(v_grup.value ->> 'paket_nama', '');
    v_muat := coalesce((v_grup.value ->> 'muat')::int, 0);
    v_grup_total := coalesce((v_grup.value ->> 'total')::int, 0);
    if v_paket_ke * v_muat < v_grup_total then
      raise exception 'Format paket "%" muat % barang. Barang % buah butuh paling sedikit % paket.',
        v_paket, v_muat, v_grup_total, ceil(v_grup_total::numeric / v_muat)::int
        using hint = 'Perbesar jumlah paketnya, atau pilih format paket yang lebih besar.';
    end if;
    for v_bagian in
      select m.bahan_id, m.packing_id, m.jumlah * v_paket_ke as pakai
        from public.template_packing_bagian m
       where m.paket_id = (v_grup.value ->> 'paket_id')::uuid
    loop
      if v_bagian.bahan_id is not null then
        v_butuh_bahan := jsonb_set(
          v_butuh_bahan,
          array[v_bagian.bahan_id::text],
          to_jsonb(coalesce((v_butuh_bahan ->> v_bagian.bahan_id::text)::numeric, 0) + v_bagian.pakai),
          true
        );
      else
        v_butuh := jsonb_set(
          v_butuh,
          array[v_bagian.packing_id::text],
          to_jsonb(coalesce((v_butuh ->> v_bagian.packing_id::text)::numeric, 0) + v_bagian.pakai),
          true
        );
      end if;
    end loop;
  end loop;

  perform 1
    from public.template t
   where t.id in (select (kv.key)::uuid from jsonb_each_text(v_total) as kv)
   order by t.id
     for update;

  for v_produk in
    select (kv.key)::uuid as template_id, kv.value::int as jumlah
      from jsonb_each_text(v_total) as kv
  loop
    select t.nama into v_nama from public.template t where t.id = v_produk.template_id;

    select coalesce(sum(p.jumlah), 0) into v_diproduksi
      from public.produksi p where p.template_id = v_produk.template_id;
    select coalesce(sum(b.jumlah), 0) into v_dikirim
      from public.pengiriman_barang b
     where b.template_id = v_produk.template_id
       and (p_hari is null or b.pengiriman_id <> p_hari);
    select coalesce(sum(s.terpakai), 0) into v_terpakai_jadi
      from public.produksi_setengah s
     where s.komponen_id = v_produk.template_id;
    select coalesce(sum(n.jumlah), 0) into v_penyesuaian_jadi
      from public.penyesuaian_stok_barang n
     where n.template_id = v_produk.template_id;
    v_sisa := v_diproduksi - v_dikirim - v_terpakai_jadi + v_penyesuaian_jadi;
    if v_produk.jumlah > v_sisa then
      raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
        v_nama, fun.angka_id(v_sisa), fun.angka_id(v_produk.jumlah::numeric)
        using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
    end if;
  end loop;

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

  for v_bekal in
    select (kv.key)::uuid as bahan_id, kv.value::numeric as butuh
      from jsonb_each_text(v_butuh_bahan) as kv
  loop
    select b.nama, b.satuan, b.pemilik,
           b.kuantitas + coalesce((v_kembali_bahan ->> v_bekal.bahan_id::text)::numeric, 0)
      into v_bahan_nama, v_satuan, v_pemilik, v_tinggal
      from public.bahan b where b.id = v_bekal.bahan_id;
    if not found or v_pemilik <> v_pemilik_ruang then
      raise exception 'Stok bahan "%" tidak ditemukan di Input Bahan Barang.', v_bahan_nama;
    end if;
    if v_bekal.butuh > v_tinggal then
      raise exception 'Stok bahan "%" tinggal %, tidak cukup untuk memakai %',
        v_bahan_nama, fun.angka_id(v_tinggal),
        fun.angka_id(v_bekal.butuh)
        || case when btrim(coalesce(v_satuan, '')) = '' then '' else ' ' || btrim(v_satuan) end
        using hint = 'Isi stoknya dulu di Input Bahan Barang, atau kurangi jumlah paketnya.';
    end if;
  end loop;

  return v_daftar;
end;
$$;

revoke all on function fun.periksa_barang_kirim(jsonb, uuid) from public, anon;

notify pgrst, 'reload schema';