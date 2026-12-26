-- 0108: Simpan grup paket kiriman supaya varian dalam satu paket tetap terhubung setelah
-- kiriman dimuat ulang. Kapasitas template paket diperiksa dari total semua varian dalam
-- grup, bukan dari satu baris varian.

alter table public.pengiriman_barang
  add column if not exists paket_grup text;

comment on column public.pengiriman_barang.paket_grup is
  'Grup paket pada satu hari kirim; varian dengan grup sama memakai satu template dan jumlah paket.';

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
  v_grup_total int;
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
      -- Pembeli sengaja tidak ditulis di pesannya: kalau kolom pembelinya masih kosong,
      -- PostgreSQL menampilkan "<NULL>" dan itu bukan bahasa yang dimengerti di lapangan.
      raise exception 'Barang "%" ditulis dua kali dalam satu hari — satukan jumlahnya jadi satu baris.',
        v_nama;
    end if;
    v_terpakai := v_terpakai || v_kunci;

    if nullif(btrim(coalesce(v_baris.paket_grup, '')), '') is null then
      v_grup_kunci := 'baris-' || v_urut;
    else
      v_grup_kunci := btrim(v_baris.paket_grup);
    end if;

    -- Baris lama yang belum pernah punya format paket boleh tetap kosong: stok packing untuk
    -- kejadian itu tidak pernah dipotong, jadi tidak boleh dipotong sekarang.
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

  -- Kapasitas dan kebutuhan bekal dihitung sekali per paket dari jumlah seluruh variannya.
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
      select m.packing_id, m.jumlah * v_paket_ke as pakai
        from public.template_packing_bagian m
       where m.paket_id = (v_grup.value ->> 'paket_id')::uuid
    loop
      v_butuh := jsonb_set(
        v_butuh,
        array[v_bagian.packing_id::text],
        to_jsonb(coalesce((v_butuh ->> v_bagian.packing_id::text)::numeric, 0) + v_bagian.pakai),
        true
      );
    end loop;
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
  if exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_uid) then
    raise exception 'Tanggal % sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.',
      to_char(p_tanggal, 'YYYY-MM-DD');
  end if;

  v_daftar := fun.periksa_barang_kirim(p_barang, null);
  v_daftar := fun.bekukan_harga_kirim(p_barang, null, v_daftar);

  insert into public.pengiriman (tanggal, dicatat_id)
  values (p_tanggal, v_uid)
  returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int, harga_jual numeric, paket_grup text)
  loop
    insert into public.pengiriman_barang
      (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket,
       harga_jual, paket_grup)
    values (v_hasil.id, v_baris.template_id, v_baris.template_nama, v_baris.jumlah, v_baris.pembeli,
            v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket, v_baris.harga_jual,
            v_baris.paket_grup);
  end loop;

  return v_hasil;
end;
$$;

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
  v_daftar := fun.bekukan_harga_kirim(p_barang, p_id, v_daftar);

  update public.pengiriman
     set tanggal = p_tanggal,
         dicatat_id = v_uid,
         diubah_oleh = v_uid
   where id = p_id
  returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int, harga_jual numeric, paket_grup text)
  loop
    if v_baris.id is null then
      insert into public.pengiriman_barang
        (pengiriman_id, pemilik, template_id, template_nama, jumlah, pembeli, urutan, paket_id,
         jumlah_paket, harga_jual, paket_grup)
      values (p_id, v_hasil.pemilik, v_baris.template_id, v_baris.template_nama, v_baris.jumlah,
              v_baris.pembeli, v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket,
              v_baris.harga_jual, v_baris.paket_grup)
      returning id into v_baru;
      v_ke := v_ke || v_baru;
      continue;
    end if;

    v_ke := v_ke || v_baris.id;

    select b.template_id, b.jumlah, b.pembeli, b.urutan, b.paket_id, b.jumlah_paket,
           b.harga_jual, b.paket_grup into v_lama
      from public.pengiriman_barang b where b.id = v_baris.id;

    -- Baris yang persis sama dibiarkan tidak disentuh: pemicu pengaman menolak sentuhan pada
    -- baris yang sudah di-return, padahal di sini tidak ada yang diubah.
    if row(v_lama.template_id, v_lama.jumlah, v_lama.pembeli, v_lama.urutan, v_lama.paket_id,
           v_lama.jumlah_paket, v_lama.harga_jual, v_lama.paket_grup)
       is distinct from row(v_baris.template_id, v_baris.jumlah, v_baris.pembeli, v_baris.urutan,
                            v_baris.paket_id, v_baris.jumlah_paket, v_baris.harga_jual,
                            v_baris.paket_grup) then
      update public.pengiriman_barang
         set template_id = v_baris.template_id,
             template_nama = v_baris.template_nama,
             jumlah = v_baris.jumlah,
             pembeli = v_baris.pembeli,
             urutan = v_baris.urutan,
             paket_id = v_baris.paket_id,
             jumlah_paket = v_baris.jumlah_paket,
             harga_jual = v_baris.harga_jual,
             paket_grup = v_baris.paket_grup
       where id = v_baris.id;
    end if;
  end loop;

  -- Baris yang baru masuk tidak ada di daftar id tadi, jadi yang dibuang hanya baris yang
  -- memang tidak disebut lagi, bukan baris yang barusan disimpan.
  delete from public.pengiriman_barang b
   where b.pengiriman_id = p_id
     and not (b.id = any (v_ke));

  return v_hasil;
end;
$$;

revoke all on function public.catat_pengiriman(date, jsonb) from public, anon;
grant execute on function public.catat_pengiriman(date, jsonb) to authenticated;
revoke all on function public.ubah_pengiriman(uuid, date, jsonb) from public, anon;
grant execute on function public.ubah_pengiriman(uuid, date, jsonb) to authenticated;

notify pgrst, 'reload schema';
