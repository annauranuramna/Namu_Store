-- 0042_kunci_baris_template_stok.sql
-- Cek stok membaca jumlah lalu menulis. Tanpa kunci baris, dua transaksi bersamaan bisa
-- sama-sama membaca sisa yang sama dan sama-sama lolos:
--
--   * dua kiriman untuk produk yang sama,
--   * kirim bersamaan dengan SO minus,
--   * dua SO bersamaan pada produk yang sama.
--
-- catat_produksi sudah mengunci baris template komponennya. Jalur stok di bawah disamakan:
-- baris template dikunci lebih dulu (for update), baru jumlahnya dibaca dan ditulis. Urutan
-- kuncinya selalu template lebih dulu, sehingga transaksi kirim dan SO tidak saling menunggu
-- dengan urutan yang berlawanan.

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
  -- Kunci baris produk lebih dulu: dua kiriman bersamaan untuk produk yang sama harus
  -- mengantre, bukan membaca sisa yang sama. Template palsu tidak diproses di sini.
  select t.nama into v_nama
    from public.template t
   where t.id = new.template_id
     for update;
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
-- Isinya sama dengan 0041; yang berubah hanya kunci baris template sebelum sisa stok dibaca.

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

  -- Kunci semua produk lebih dulu dalam urutan yang sama untuk setiap transaksi, supaya dua
  -- daftar kirim yang memuat produk berbeda tidak saling menunggu berlawanan arah. Daftar yang
  -- lolos tidak bisa berubah angkanya sebelum barisnya ditulis.
  perform 1
    from public.template t
   where t.id in (select (kv.key)::uuid from jsonb_each_text(v_total) as kv)
   order by t.id
     for update;

  -- Sisa stok dicek per produk, bukan per baris: dua baris produk yang sama (beda pembeli)
  -- tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat, belum terpakai, dan
  -- sudah dikoreksi lewat SO.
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

-- === 3. Catat penyesuaian SO ===
-- Baris template dikunci sebelum stok dibaca, sama seperti jalur kirim.

create or replace function public.tambah_stok_barang_jadi(
  p_id uuid,
  p_jumlah int,
  p_harga numeric,
  p_tanggal date default null,
  p_catatan text default ''
)
returns public.penyesuaian_stok_barang
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_template record;
  v_stok numeric;
  v_hasil public.penyesuaian_stok_barang;
begin
  if v_uid is null then
    raise exception 'Penyesuaian stok butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah = 0 then
    raise exception 'Jumlah penyesuaian tidak boleh nol.'
      using hint = 'Tulis angka positif untuk menambah, negatif untuk mengurangi.';
  end if;

  if p_harga is null or p_harga < 0 then
    raise exception 'Harga per satuan tidak boleh minus.';
  end if;

  -- for update: SO minus yang berjalan bersamaan dengan kiriman harus mengantre, bukan
  -- membaca stok yang sama lalu sama-sama lolos.
  select t.id, t.nama, t.pemilik, t.jenis into v_template
    from public.template t
   where t.id = p_id
     and (t.pemilik = v_uid or fun.adalah_admin())
     for update;
  if not found then
    raise exception 'Barang itu tidak ditemukan di daftar barang jadi.'
      using hint = 'Buat barangnya dulu di Input Barang Jadi.';
  end if;

  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = p_id;

  if coalesce(v_stok, 0) + p_jumlah < 0 then
    raise exception 'Stok "%" tinggal %, penyesuaian % akan membuatnya minus.',
      v_template.nama, fun.angka_id(coalesce(v_stok, 0)), fun.angka_id(p_jumlah)
      using hint = 'Kurangi angka penyesuaiannya.';
  end if;

  insert into public.penyesuaian_stok_barang
    (pemilik, template_id, tanggal, jumlah, harga, catatan, pencatat_id)
  values
    (v_template.pemilik, p_id, coalesce(p_tanggal, current_date), p_jumlah,
     round(p_harga, 2), trim(coalesce(p_catatan, '')), v_uid)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.tambah_stok_barang_jadi(uuid, int, numeric, date, text) from public, anon;
grant execute on function public.tambah_stok_barang_jadi(uuid, int, numeric, date, text) to authenticated;

-- === 4. Ubah penyesuaian SO ===

create or replace function public.ubah_penyesuaian_stok_barang(
  p_id uuid,
  p_jumlah int,
  p_harga numeric,
  p_tanggal date default null,
  p_catatan text default ''
)
returns public.penyesuaian_stok_barang
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.penyesuaian_stok_barang;
  v_stok numeric;
  v_hasil public.penyesuaian_stok_barang;
begin
  if v_uid is null then
    raise exception 'Mengubah penyesuaian stok butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah = 0 then
    raise exception 'Jumlah penyesuaian tidak boleh nol.'
      using hint = 'Tulis angka positif untuk menambah, negatif untuk mengurangi.';
  end if;

  if p_harga is null or p_harga < 0 then
    raise exception 'Harga per satuan tidak boleh minus.';
  end if;

  -- Kunci baris SO-nya, lalu baris template dengan urutan yang sama seperti jalur lain.
  select * into v_lama from public.penyesuaian_stok_barang where id = p_id for update;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;
  if not (v_lama.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan penyesuaian ini bukan milik akun yang login.'
      using hint = 'Minta admin yang mencatatnya untuk mengoreksi.';
  end if;

  perform 1 from public.template t where t.id = v_lama.template_id for update;

  -- Stok saat ini sudah memuat angka lama; angka baru menggantikannya, bukan menambah.
  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;

  if coalesce(v_stok, 0) - v_lama.jumlah + p_jumlah < 0 then
    raise exception 'Stok tinggal %, perubahan ini akan membuatnya minus.',
      fun.angka_id(coalesce(v_stok, 0))
      using hint = 'Kurangi angka penyesuaiannya.';
  end if;

  update public.penyesuaian_stok_barang
     set jumlah = p_jumlah,
         harga = round(p_harga, 2),
         tanggal = coalesce(p_tanggal, tanggal),
         catatan = trim(coalesce(p_catatan, ''))
   where id = p_id
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.ubah_penyesuaian_stok_barang(uuid, int, numeric, date, text) from public, anon;
grant execute on function public.ubah_penyesuaian_stok_barang(uuid, int, numeric, date, text) to authenticated;

-- === 5. Hapus penyesuaian SO ===

create or replace function public.hapus_penyesuaian_stok_barang(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.penyesuaian_stok_barang;
  v_stok numeric;
begin
  if v_uid is null then
    raise exception 'Menghapus penyesuaian stok butuh akun yang login.';
  end if;

  select * into v_lama from public.penyesuaian_stok_barang where id = p_id for update;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;
  if not (v_lama.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan penyesuaian ini bukan milik akun yang login.'
      using hint = 'Minta admin yang mencatatnya untuk mengoreksi.';
  end if;

  perform 1 from public.template t where t.id = v_lama.template_id for update;

  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;

  if coalesce(v_stok, 0) - v_lama.jumlah < 0 then
    raise exception 'Stok tinggal %, menghapus penyesuaian % akan membuatnya minus.',
      fun.angka_id(coalesce(v_stok, 0)), fun.angka_id(v_lama.jumlah)
      using hint = 'Catat SO penambah dulu, baru hapus catatan ini.';
  end if;

  delete from public.penyesuaian_stok_barang where id = p_id;
end;
$$;

revoke all on function public.hapus_penyesuaian_stok_barang(uuid) from public, anon;
grant execute on function public.hapus_penyesuaian_stok_barang(uuid) to authenticated;

notify pgrst, 'reload schema';
