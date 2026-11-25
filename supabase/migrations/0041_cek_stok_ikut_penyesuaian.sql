-- 0041_cek_stok_ikut_penyesuaian.sql
-- Sejak 0038 penyesuaian stock opname (SO) ikut dijumlahkan di v_barang_jadi, tetapi dua
-- gerbang stok masih memakai rumus lama:
--
--   * fun.jaga_stok_jadi()     — trigger pengiriman_barang
--   * fun.periksa_barang_kirim — pemeriksaan awal catat_pengiriman/ubah_pengiriman
--   * catat_produksi           — saat memakai barang ½ jadi sebagai komponen
--
-- Akibatnya SO minus tidak terlihat oleh gerbang: stok di layar 3, tetapi kirim 8 tetap
-- lolos dan stok menjadi minus. Sebaliknya SO plus membuat kiriman ditolak padahal layar
-- menunjukkan stoknya ada. Migrasi ini menyamakan ketiga gerbang dengan rumus v_barang_jadi:
--
--   sisa = produksi + barang masuk - kiriman - pemakaian ½ jadi + penyesuaian SO
--
-- Angka yang dipakai tetap diturunkan dari catatan; tidak ada kolom stok baru.

-- === 1. Trigger kirim ===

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
  v_penyesuaian numeric;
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
  -- Hitung ulang fisik (SO) mengurangi atau menambah stok yang benar-benar ada.
  select coalesce(sum(n.jumlah), 0) into v_penyesuaian
    from public.penyesuaian_stok_barang n
   where n.template_id = new.template_id;
  v_sisa := v_diproduksi - v_dikirim - v_terpakai + v_penyesuaian;

  if new.jumlah > v_sisa then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
      v_nama, fun.angka_id(v_sisa), fun.angka_id(new.jumlah::numeric)
      using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_stok_jadi() from public, anon;

-- === 2. Pemeriksaan awal daftar kirim ===
-- Isinya sama dengan 0032; yang berubah hanya rumus sisa stok per produk.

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
  v_penyesuaian_jadi numeric;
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
  -- tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat, belum terpakai, dan
  -- sudah dikoreksi lewat SO.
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
    select coalesce(sum(n.jumlah), 0) into v_penyesuaian_jadi
      from public.penyesuaian_stok_barang n
     where n.template_id = v_produk.template_id;
    v_sisa := v_diproduksi - v_dikirim - v_terpakai_jadi + v_penyesuaian_jadi;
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

-- === 3. Pemakaian barang ½ jadi saat produksi ===
-- Isinya sama dengan 0034; yang berubah hanya rumus sisa stok komponen.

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
    -- SO pada barang ½ jadi ikut menentukan berapa yang benar-benar masih ada.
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

notify pgrst, 'reload schema';
