-- 0027_satu_kamar_untuk_setiap_rujukan.sql
-- Setiap catatan baru hanya boleh memakai resep, paket, bahan, dan baris kiriman dari kamar
-- akun yang mencatat. Sebelum ini, fungsi penulis berjalan dengan hak sistem sehingga bisa
-- membaca bahkan memakai data akun lain kalau id-nya diketahui:
--   * catat_produksi memakai template akun lain (dan pesan "bahan belum cukup" ikut
--     menyebut nama serta sisa bahan akun itu);
--   * catat_return bisa menempel ke baris kirim akun lain, sehingga sisa return akun itu
--     menyusut dan harga bahannya ikut tersalin;
--   * catat_rejeck bisa memotong bahan akun lain;
--   * resep dan isi paket bisa merujuk bahan/packing akun lain;
--   * admin bisa mencatat hari sendiri memakai resep akun lain.
--
-- Dua lapis:
--   1. Pemeriksaan di depan pada fungsi pencatat, supaya pesannya jelas dan tidak menyebut
--      data kamar lain ("tidak ditemukan", sama seperti id yang memang tidak ada).
--   2. Pemicu "satu kamar" pada tabel anak: pemilik baris harus sama dengan pemilik baris
--      induk dan barang rujukannya. Ini menutup jalur tulis langsung ke tabel juga.
--
-- Admin tetap boleh melihat semua kamar. Saat mengubah hari milik akun lain, rujukannya
-- memakai kamar akun itu — bukan kamar admin — sehingga tidak ada dua kamar yang bercampur.

-- === 1. Pemicu satu kamar ===

create or replace function fun.jaga_rujukan_ruang() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  i int;
  v_nilai uuid;
  v_pemilik uuid;
begin
  -- Pasangan argumen: nama tabel rujukan, nama kolom kunci di baris ini.
  for i in 0 .. (array_length(tg_argv, 1) / 2) - 1 loop
    v_nilai := (to_jsonb(new) ->> tg_argv[i * 2 + 1])::uuid;
    if v_nilai is null then
      continue;
    end if;
    execute format('select r.pemilik from public.%I r where r.id = $1', tg_argv[i * 2])
      into v_pemilik using v_nilai;
    if v_pemilik is null or v_pemilik <> new.pemilik then
      raise exception 'Baris ini memakai data akun lain.'
        using hint = 'Data tiap akun disimpan terpisah.';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function fun.jaga_rujukan_ruang() from public, anon;

-- === 2. Fungsi pencatat memeriksa kamar di depan ===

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

  select t.id, t.nama into v_template from public.template t where t.id = p_template_id
     and t.pemilik = v_uid;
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
     and b.pemilik = v_uid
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
     and b.pemilik = v_uid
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
    if not exists (select 1 from public.bahan b where b.id = v_baris.bahan_id and b.pemilik = v_uid) then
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

create or replace function fun.periksa_barang_kirim(p_barang jsonb, p_hari uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'fun'
AS $function$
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
$function$;

-- === 3. Baris kirim mengikuti kamar harinya ===

-- Admin yang menambah baris pada hari akun lain menulis baris tanpa kolom pemilik, sehingga
-- pemicu jaga_pemilik mengisinya dengan akun admin. Akibatnya baris itu tidak lagi terlihat
-- oleh pemilik hari. Sekarang fungsi ini menulis pemilik harinya sendiri, dan baris lama yang
-- sudah telanjur dimiliki akun lain dirapikan sekali di sini. Pemicu dimatikan sebentar hanya
-- untuk perbaikan ini: pemicu pengaman menolak sentuhan pada baris yang sudah di-return,
-- padahal yang berubah cuma kolom pemilik.

create or replace function public.ubah_pengiriman(p_id uuid, p_tanggal date, p_barang jsonb)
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
  if not (v_hasil.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if p_tanggal <> v_hasil.tanggal
     and exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_hasil.pemilik) then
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
        (pengiriman_id, pemilik, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket)
      values (p_id, v_hasil.pemilik, v_baris.template_id, v_baris.template_nama, v_baris.jumlah,
              v_baris.pembeli, v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket)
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

alter table public.pengiriman_barang disable trigger user;
update public.pengiriman_barang b
   set pemilik = k.pemilik
  from public.pengiriman k
 where k.id = b.pengiriman_id
   and b.pemilik <> k.pemilik;
alter table public.pengiriman_barang enable trigger user;

-- === 4. Pemasangan pemicu ===

drop trigger if exists jaga_rujukan_ruang on public.pengiriman_barang;
create trigger jaga_rujukan_ruang before insert or update on public.pengiriman_barang
  for each row execute function fun.jaga_rujukan_ruang('pengiriman', 'pengiriman_id', 'template', 'template_id', 'template_packing', 'paket_id');

drop trigger if exists jaga_rujukan_ruang on public.produksi;
create trigger jaga_rujukan_ruang before insert or update on public.produksi
  for each row execute function fun.jaga_rujukan_ruang('template', 'template_id');

drop trigger if exists jaga_rujukan_ruang on public.produksi_bahan;
create trigger jaga_rujukan_ruang before insert or update on public.produksi_bahan
  for each row execute function fun.jaga_rujukan_ruang('produksi', 'produksi_id', 'bahan', 'bahan_id');

drop trigger if exists jaga_rujukan_ruang on public.rejeck_bahan;
create trigger jaga_rujukan_ruang before insert or update on public.rejeck_bahan
  for each row execute function fun.jaga_rujukan_ruang('bahan', 'bahan_id');

drop trigger if exists jaga_rujukan_ruang on public.return_barang;
create trigger jaga_rujukan_ruang before insert or update on public.return_barang
  for each row execute function fun.jaga_rujukan_ruang('pengiriman_barang', 'pengiriman_barang_id');

drop trigger if exists jaga_rujukan_ruang on public.return_bagian;
create trigger jaga_rujukan_ruang before insert or update on public.return_bagian
  for each row execute function fun.jaga_rujukan_ruang('return_barang', 'return_id', 'bahan', 'bahan_id');

drop trigger if exists jaga_rujukan_ruang on public.lapisan_bahan;
create trigger jaga_rujukan_ruang before insert or update on public.lapisan_bahan
  for each row execute function fun.jaga_rujukan_ruang('bahan', 'bahan_id');

drop trigger if exists jaga_rujukan_ruang on public.lapisan_packing;
create trigger jaga_rujukan_ruang before insert or update on public.lapisan_packing
  for each row execute function fun.jaga_rujukan_ruang('packing', 'packing_id');

drop trigger if exists jaga_rujukan_ruang on public.template_bahan;
create trigger jaga_rujukan_ruang before insert or update on public.template_bahan
  for each row execute function fun.jaga_rujukan_ruang('template', 'template_id', 'bahan', 'bahan_id');

drop trigger if exists jaga_rujukan_ruang on public.template_packing_bagian;
create trigger jaga_rujukan_ruang before insert or update on public.template_packing_bagian
  for each row execute function fun.jaga_rujukan_ruang('template_packing', 'paket_id', 'packing', 'packing_id');

