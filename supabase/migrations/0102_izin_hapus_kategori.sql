-- 0102_izin_hapus_kategori.sql
-- Semua tombol ubah dan hapus data yang sudah ada hanya boleh dijalankan akun master.
-- Staff mengirim permintaan lewat PanelIzin dan master yang memutuskan. Cakupannya:
--   * data induk: bahan, bahan packing, template/bundling, template paket, kategori;
--   * harga lapisan bahan dan bahan packing;
--   * catatan harian: kirim, return, return kemasan, rejeck bahan, rejeck barang;
--   * data karyawan: karyawan, harga borongan, kelompok borongan, borongan mingguan.
-- Menambah data baru tetap boleh dilakukan staff.

alter table public.permintaan_izin_tabel
  drop constraint if exists permintaan_izin_tabel_tabel_check;
alter table public.permintaan_izin_tabel
  add constraint permintaan_izin_tabel_tabel_check
  check (tabel in (
    'bahan', 'packing', 'template', 'kategori_bahan', 'kategori_packing',
    'lapisan_bahan', 'lapisan_packing', 'template_packing',
    'pengiriman', 'return_barang', 'return_packing',
    'rejeck_bahan', 'rejeck_stok',
    'karyawan', 'karyawan_borongan_harga',
    'borongan_kelompok', 'borongan_kelompok_mingguan'
  )) not valid;

create or replace function public.minta_izin_tabel(
  p_tabel text,
  p_baris_id uuid,
  p_aksi text,
  p_usulan jsonb default '{}'::jsonb,
  p_ringkas text default '',
  p_alasan text default ''
)
returns public.permintaan_izin_tabel
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_usulan jsonb := coalesce(p_usulan, '{}'::jsonb);
  v_lama jsonb;
  v_kolom text[];
  v_kunci text;
  v_hasil public.permintaan_izin_tabel;
begin
  if v_uid is null then
    raise exception 'Permintaan izin butuh akun yang login.';
  end if;

  if fun.adalah_admin() then
    raise exception 'Akun master bisa mengubah data langsung.'
      using hint = 'Pakai tombol Ubah atau Hapus di baris datanya.';
  end if;

  if p_tabel is null or p_tabel not in (
    'bahan', 'packing', 'template', 'kategori_bahan', 'kategori_packing',
    'lapisan_bahan', 'lapisan_packing', 'template_packing',
    'pengiriman', 'return_barang', 'return_packing',
    'rejeck_bahan', 'rejeck_stok',
    'karyawan', 'karyawan_borongan_harga',
    'borongan_kelompok', 'borongan_kelompok_mingguan'
  ) then
    raise exception 'Jenis data permintaan izin tidak dikenal.';
  end if;

  if p_aksi is null or p_aksi not in ('ubah', 'hapus') then
    raise exception 'Jenis permintaan izin tidak dikenal.';
  end if;

  if p_tabel in ('kategori_bahan', 'kategori_packing', 'return_barang', 'return_packing',
                 'karyawan_borongan_harga', 'borongan_kelompok_mingguan') and p_aksi <> 'hapus' then
    raise exception 'Jenis data ini hanya bisa diminta izin untuk dihapus.';
  end if;

  if p_tabel in ('lapisan_bahan', 'lapisan_packing') and p_aksi <> 'ubah' then
    raise exception 'Harga lapisan hanya bisa diminta izin untuk diubah.';
  end if;

  if v_alasan = '' then
    raise exception 'Tulis dulu alasan permintaan izinnya.'
      using hint = 'Alasan ini yang dibaca master sebelum memutuskan.';
  end if;

  if jsonb_typeof(v_usulan) <> 'object' then
    raise exception 'Nilai usulan permintaan izin tidak dikenal.';
  end if;

  if p_aksi = 'hapus' and v_usulan <> '{}'::jsonb then
    raise exception 'Permintaan hapus tidak membawa nilai usulan.';
  end if;

  v_kolom := case p_tabel
    when 'bahan' then array[
      'kategori', 'nama', 'kode', 'harga', 'kuantitas', 'satuan', 'cara_hitung',
      'produk_per_kemasan', 'isi_per_kemasan', 'pakai_p1', 'pakai_p2', 'pakai_p3',
      'pakai_template_kemasan', 'potongan', 'stok_minimum'
    ]
    when 'packing' then array[
      'kategori', 'nama', 'kode', 'harga', 'kuantitas', 'satuan', 'cara_hitung',
      'paket_per_kemasan', 'potongan', 'stok_minimum'
    ]
    when 'template' then array[
      'nama', 'catatan', 'jenis', 'komposisi', 'stok_minimum',
      'satuan', 'cara_hitung', 'produk_per_kemasan', 'potongan',
      'bundling', 'harga_jual', 'nama_barang', 'varian', 'stok_masuk'
    ]
    when 'lapisan_bahan' then array['harga']
    when 'lapisan_packing' then array['harga']
    when 'template_packing' then array['nama', 'muat', 'bagian']
    when 'pengiriman' then array['p_tanggal', 'p_barang']
    when 'rejeck_bahan' then array['p_jumlah', 'p_biji', 'p_isi', 'p_tanggal', 'p_alasan']
    when 'rejeck_stok' then array['p_jumlah', 'p_tanggal', 'p_alasan']
    when 'karyawan' then array[
      'nama', 'jenis', 'gaji_bulanan', 'hari_kerja_terjadwal', 'tarif_lembur_per_jam',
      'nik', 'no_rekening', 'nama_bank', 'atas_nama_rekening', 'foto_ktp', 'npwp', 'bpjs',
      'divisi', 'gaji_harian', 'is_supir', 'uang_makan', 'jam_masuk', 'upah_supir'
    ]
    when 'borongan_kelompok' then array['nama', 'anggota']
    else '{}'::text[]
  end;

  if p_aksi = 'ubah' then
    if v_usulan = '{}'::jsonb then
      raise exception 'Permintaan ubah tidak membawa nilai baru.';
    end if;
    for v_kunci in select jsonb_object_keys(v_usulan) loop
      if not (v_kunci = any (v_kolom)) then
        raise exception 'Kolom % tidak boleh diusulkan lewat permintaan izin.', v_kunci;
      end if;
    end loop;
  end if;

  execute format('select to_jsonb(t) from public.%I t where t.id = $1 for update', p_tabel)
    into v_lama using p_baris_id;

  if v_lama is null then
    raise exception 'Data yang mau diubah tidak ditemukan.';
  end if;

  if v_lama ? 'pemilik' and (v_lama->>'pemilik')::uuid <> v_uid then
    raise exception 'Data ini bukan milik akun yang login.';
  end if;

  if exists (
    select 1 from public.permintaan_izin_tabel q
     where q.tabel = p_tabel and q.baris_id = p_baris_id
       and q.aksi = p_aksi and q.status = 'menunggu'
  ) then
    raise exception 'Data ini sudah punya permintaan izin yang menunggu keputusan master.'
      using hint = 'Tunggu keputusannya sebelum mengirim permintaan baru.';
  end if;

  insert into public.permintaan_izin_tabel (tabel, baris_id, aksi, usulan, lama, ringkas, alasan)
  values (p_tabel, p_baris_id, p_aksi, v_usulan, v_lama, btrim(coalesce(p_ringkas, '')), v_alasan)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.minta_izin_tabel(text, uuid, text, jsonb, text, text) from public, anon;
grant execute on function public.minta_izin_tabel(text, uuid, text, jsonb, text, text) to authenticated;

create or replace function public.putuskan_izin_tabel(
  p_id uuid,
  p_setuju boolean,
  p_catatan text default ''
)
returns public.permintaan_izin_tabel
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_q public.permintaan_izin_tabel;
  v_kini jsonb;
  v_u jsonb;
  v_kunci text;
  v_lapis uuid;
  v_harga numeric;
  v_induk uuid;
  v_tertua uuid;
  v_pemilik uuid;
  v_keputusan text := trim(coalesce(p_catatan, ''));
begin
  if v_uid is null then
    raise exception 'Keputusan permintaan izin butuh akun yang login.';
  end if;

  if not fun.adalah_admin() then
    raise exception 'Hanya akun master yang bisa memutuskan permintaan izin.';
  end if;

  select * into v_q from public.permintaan_izin_tabel where id = p_id for update;
  if not found then
    raise exception 'Permintaan izin tidak ditemukan.';
  end if;
  if v_q.status <> 'menunggu' then
    raise exception 'Permintaan ini sudah diputuskan sebelumnya.';
  end if;

  if not coalesce(p_setuju, false) then
    update public.permintaan_izin_tabel
       set status = 'ditolak',
           catatan_keputusan = coalesce(nullif(v_keputusan, ''), 'Ditolak master.'),
           diputuskan_id = v_uid,
           diputuskan_pada = now()
     where id = p_id
    returning * into v_q;
    return v_q;
  end if;

  execute format('select to_jsonb(t) from public.%I t where t.id = $1 for update', v_q.tabel)
    into v_kini using v_q.baris_id;

  if v_kini is null then
    update public.permintaan_izin_tabel
       set status = 'ditolak',
           catatan_keputusan = 'Data-nya sudah dihapus, jadi tidak ada yang bisa diubah.',
           diputuskan_id = v_uid,
           diputuskan_pada = now()
     where id = p_id
    returning * into v_q;
    return v_q;
  end if;

  if v_q.aksi = 'ubah' then
    for v_kunci in select jsonb_object_keys(v_q.usulan) loop
      if v_kunci not in ('potongan', 'komposisi', 'p_barang', 'bagian', 'stok_masuk', 'anggota')
         and (v_q.lama->>v_kunci) is distinct from (v_kini->>v_kunci) then
        update public.permintaan_izin_tabel
           set status = 'ditolak',
               catatan_keputusan = 'Data sudah berubah sejak izin diminta. Minta izin ulang.',
               diputuskan_id = v_uid,
               diputuskan_pada = now()
         where id = p_id
        returning * into v_q;
        return v_q;
      end if;
    end loop;
  end if;

  v_u := v_q.usulan;

  if v_q.aksi = 'ubah' and v_q.tabel = 'bahan' then
    update public.bahan b
       set kategori = v_u->>'kategori',
           nama = v_u->>'nama',
           kode = v_u->>'kode',
           satuan = v_u->>'satuan',
           cara_hitung = v_u->>'cara_hitung',
           produk_per_kemasan = coalesce((v_u->>'produk_per_kemasan')::numeric, 0),
           isi_per_kemasan = coalesce((v_u->>'isi_per_kemasan')::numeric, 0),
           harga = coalesce((v_u->>'harga')::numeric, b.harga),
           kuantitas = coalesce((v_u->>'kuantitas')::numeric, b.kuantitas),
           stok_minimum = coalesce((v_u->>'stok_minimum')::numeric, b.stok_minimum),
           pakai_p1 = coalesce((v_u->>'pakai_p1')::boolean, b.pakai_p1),
           pakai_p2 = coalesce((v_u->>'pakai_p2')::boolean, b.pakai_p2),
           pakai_p3 = coalesce((v_u->>'pakai_p3')::boolean, b.pakai_p3),
           pakai_template_kemasan = coalesce((v_u->>'pakai_template_kemasan')::boolean, b.pakai_template_kemasan)
     where b.id = v_q.baris_id;

    delete from public.bahan_pecahan where bahan_id = v_q.baris_id;
    insert into public.bahan_pecahan (bahan_id, jumlah_bagian, pemilik)
      select v_q.baris_id, x::numeric, (v_kini->>'pemilik')::uuid
        from jsonb_array_elements_text(coalesce(v_u->'potongan', '[]'::jsonb)) as t(x);

    v_harga := (v_u->>'harga')::numeric;
    if v_harga is not null and v_harga <> coalesce((v_q.lama->>'harga')::numeric, -1) then
      select l.id into v_lapis from public.lapisan_bahan l
       where l.bahan_id = v_q.baris_id and l.sisa > 0
       order by l.tanggal, l.dibuat_pada, l.id limit 1;
      if v_lapis is null then
        select l.id into v_lapis from public.lapisan_bahan l
         where l.bahan_id = v_q.baris_id
         order by l.tanggal desc, l.dibuat_pada desc, l.id desc limit 1;
      end if;
      if v_lapis is not null then
        update public.lapisan_bahan set harga = v_harga where id = v_lapis;
      end if;
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'packing' then
    update public.packing p
       set kategori = v_u->>'kategori',
           nama = v_u->>'nama',
           kode = v_u->>'kode',
           satuan = v_u->>'satuan',
           cara_hitung = v_u->>'cara_hitung',
           paket_per_kemasan = coalesce((v_u->>'paket_per_kemasan')::numeric, 0),
           harga = coalesce((v_u->>'harga')::numeric, p.harga),
           kuantitas = coalesce((v_u->>'kuantitas')::numeric, p.kuantitas),
           stok_minimum = coalesce((v_u->>'stok_minimum')::numeric, p.stok_minimum)
     where p.id = v_q.baris_id;

    delete from public.packing_pecahan where packing_id = v_q.baris_id;
    insert into public.packing_pecahan (packing_id, jumlah_bagian, pemilik)
      select v_q.baris_id, x::numeric, (v_kini->>'pemilik')::uuid
        from jsonb_array_elements_text(coalesce(v_u->'potongan', '[]'::jsonb)) as t(x);

    v_harga := (v_u->>'harga')::numeric;
    if v_harga is not null and v_harga <> coalesce((v_q.lama->>'harga')::numeric, -1) then
      select l.id into v_lapis from public.lapisan_packing l
       where l.packing_id = v_q.baris_id and l.sisa > 0
       order by l.tanggal, l.dibuat_pada, l.id limit 1;
      if v_lapis is null then
        select l.id into v_lapis from public.lapisan_packing l
         where l.packing_id = v_q.baris_id
         order by l.tanggal desc, l.dibuat_pada desc, l.id desc limit 1;
      end if;
      if v_lapis is not null then
        update public.lapisan_packing set harga = v_harga where id = v_lapis;
      end if;
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'template' then
    update public.template t
       set nama = coalesce(v_u->>'nama', t.nama),
           nama_barang = coalesce(v_u->>'nama_barang', t.nama_barang),
           varian = coalesce(v_u->>'varian', t.varian),
           catatan = coalesce(v_u->>'catatan', t.catatan),
           jenis = coalesce(v_u->>'jenis', t.jenis),
           stok_minimum = coalesce((v_u->>'stok_minimum')::numeric, t.stok_minimum),
           satuan = coalesce(v_u->>'satuan', t.satuan),
           cara_hitung = coalesce(v_u->>'cara_hitung', t.cara_hitung),
           produk_per_kemasan = coalesce((v_u->>'produk_per_kemasan')::numeric, t.produk_per_kemasan),
           bundling = coalesce((v_u->>'bundling')::boolean, t.bundling),
           harga_jual = coalesce((v_u->>'harga_jual')::numeric, t.harga_jual),
           potongan = case
             when v_u ? 'potongan' then array(
               select p.x::numeric from jsonb_array_elements_text(v_u->'potongan') as p(x)
             )
             else t.potongan
           end
     where t.id = v_q.baris_id;

    if v_u ? 'komposisi' then
      delete from public.template_bahan where template_id = v_q.baris_id;
      insert into public.template_bahan
        (template_id, bahan_id, komponen_id, packing_id, jumlah, per_kemasan, urutan, pemilik)
      select v_q.baris_id, r.bahan_id, r.komponen_id, r.packing_id,
             r.jumlah, r.per_kemasan, r.urutan, (v_kini->>'pemilik')::uuid
        from jsonb_to_recordset(v_u->'komposisi') as r(
          bahan_id uuid, komponen_id uuid, packing_id uuid,
          jumlah numeric, per_kemasan numeric, urutan int
        );
    end if;

    if v_u ? 'stok_masuk' and jsonb_typeof(v_u->'stok_masuk') = 'object'
       and coalesce((v_kini->>'dibeli')::boolean, false) then
      insert into public.produksi
        (tanggal, template_id, template_nama, jumlah, harga_jual, hpp_buah, hpp_total,
         catatan, pembuat_id, sumber, pemilik)
      values (
        coalesce(nullif(v_u->'stok_masuk'->>'tanggal', '')::date, current_date),
        v_q.baris_id,
        coalesce(v_u->>'nama', v_kini->>'nama'),
        (v_u->'stok_masuk'->>'jumlah')::int,
        null,
        round((v_u->'stok_masuk'->>'harga')::numeric, 2),
        round((v_u->'stok_masuk'->>'harga')::numeric * (v_u->'stok_masuk'->>'jumlah')::int, 2),
        '',
        v_uid,
        'beli',
        (v_kini->>'pemilik')::uuid
      );
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'lapisan_bahan' then
    v_harga := (v_u->>'harga')::numeric;
    if v_harga is null or v_harga < 0 then
      raise exception 'Harga lapisan harus angka dan tidak minus.';
    end if;
    update public.lapisan_bahan l set harga = v_harga where l.id = v_q.baris_id
      returning l.bahan_id into v_induk;
    select l.id into v_tertua from public.lapisan_bahan l
     where l.bahan_id = v_induk
     order by l.tanggal, l.dibuat_pada, l.id limit 1;
    if v_tertua = v_q.baris_id then
      update public.bahan b set harga = v_harga where b.id = v_induk;
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'lapisan_packing' then
    v_harga := (v_u->>'harga')::numeric;
    if v_harga is null or v_harga < 0 then
      raise exception 'Harga lapisan harus angka dan tidak minus.';
    end if;
    update public.lapisan_packing l set harga = v_harga where l.id = v_q.baris_id
      returning l.packing_id into v_induk;
    select l.id into v_tertua from public.lapisan_packing l
     where l.packing_id = v_induk
     order by l.tanggal, l.dibuat_pada, l.id limit 1;
    if v_tertua = v_q.baris_id then
      update public.packing p set harga = v_harga where p.id = v_induk;
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'template_packing' then
    update public.template_packing p
       set nama = coalesce(nullif(btrim(v_u->>'nama'), ''), p.nama),
           muat = coalesce((v_u->>'muat')::int, p.muat)
     where p.id = v_q.baris_id;

    if v_u ? 'bagian' then
      delete from public.template_packing_bagian where paket_id = v_q.baris_id;
      insert into public.template_packing_bagian
        (paket_id, packing_id, jumlah, per_kemasan, urutan, pemilik)
      select v_q.baris_id,
             (b->>'packing_id')::uuid,
             (b->>'jumlah')::numeric,
             nullif(b->>'per_kemasan', '')::numeric,
             coalesce((b->>'urutan')::int, ord::int),
             (v_kini->>'pemilik')::uuid
        from jsonb_array_elements(v_u->'bagian') with ordinality as t(b, ord)
       where coalesce(b->>'packing_id', '') <> '';
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'pengiriman' then
    perform public.ubah_pengiriman(
      v_q.baris_id,
      (v_u->>'p_tanggal')::date,
      v_u->'p_barang'
    );

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'rejeck_bahan' then
    perform public.ubah_rejeck(
      v_q.baris_id,
      nullif(v_u->>'p_jumlah', '')::numeric,
      nullif(v_u->>'p_biji', '')::int,
      nullif(v_u->>'p_tanggal', '')::date,
      coalesce(v_u->>'p_alasan', ''),
      nullif(v_u->>'p_isi', '')::numeric
    );

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'rejeck_stok' then
    perform public.ubah_rejeck_stok(
      v_q.baris_id,
      nullif(v_u->>'p_jumlah', '')::numeric,
      nullif(v_u->>'p_tanggal', '')::date,
      coalesce(v_u->>'p_alasan', '')
    );

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'karyawan' then
    update public.karyawan k
       set nama = coalesce(nullif(btrim(v_u->>'nama'), ''), k.nama),
           jenis = coalesce(v_u->>'jenis', k.jenis),
           gaji_bulanan = case
             when coalesce(v_u->>'jenis', k.jenis) = 'bulanan'
               then coalesce(nullif(v_u->>'gaji_bulanan', '')::numeric, k.gaji_bulanan)
             else null
           end,
           hari_kerja_terjadwal = case
             when coalesce(v_u->>'jenis', k.jenis) = 'bulanan'
               then coalesce(nullif(v_u->>'hari_kerja_terjadwal', '')::int, k.hari_kerja_terjadwal)
             else null
           end,
           tarif_lembur_per_jam = case
             when v_u ? 'tarif_lembur_per_jam' then nullif(v_u->>'tarif_lembur_per_jam', '')::numeric
             else k.tarif_lembur_per_jam
           end,
           nik = case when v_u ? 'nik' then nullif(btrim(coalesce(v_u->>'nik', '')), '') else k.nik end,
           no_rekening = case when v_u ? 'no_rekening' then nullif(btrim(coalesce(v_u->>'no_rekening', '')), '') else k.no_rekening end,
           nama_bank = case when v_u ? 'nama_bank' then nullif(btrim(coalesce(v_u->>'nama_bank', '')), '') else k.nama_bank end,
           atas_nama_rekening = case when v_u ? 'atas_nama_rekening' then nullif(btrim(coalesce(v_u->>'atas_nama_rekening', '')), '') else k.atas_nama_rekening end,
           foto_ktp = case when v_u ? 'foto_ktp' then nullif(v_u->>'foto_ktp', '') else k.foto_ktp end,
           npwp = case when v_u ? 'npwp' then nullif(btrim(coalesce(v_u->>'npwp', '')), '') else k.npwp end,
           bpjs = case when v_u ? 'bpjs' then nullif(btrim(coalesce(v_u->>'bpjs', '')), '') else k.bpjs end,
           divisi = case when v_u ? 'divisi' then nullif(btrim(coalesce(v_u->>'divisi', '')), '') else k.divisi end,
           gaji_harian = case when v_u ? 'gaji_harian' then nullif(v_u->>'gaji_harian', '')::numeric else k.gaji_harian end,
           is_supir = coalesce((v_u->>'is_supir')::boolean, k.is_supir),
           uang_makan = case when v_u ? 'uang_makan' then nullif(v_u->>'uang_makan', '')::numeric else k.uang_makan end,
           upah_supir = case when v_u ? 'upah_supir' then nullif(v_u->>'upah_supir', '')::numeric else k.upah_supir end,
           jam_masuk = case when v_u ? 'jam_masuk' then nullif(v_u->>'jam_masuk', '') else k.jam_masuk end
     where k.id = v_q.baris_id;

    if lower(btrim(coalesce(v_u->>'nama', v_kini->>'nama'))) <> lower(btrim(v_kini->>'nama')) then
      update public.absensi_karyawan a
         set nama = btrim(v_u->>'nama')
       where a.pemilik = (v_kini->>'pemilik')::uuid
         and lower(btrim(a.nama)) = lower(btrim(v_kini->>'nama'));
      update public.biaya_operasional b
         set keterangan = btrim(v_u->>'nama')
       where b.pemilik = (v_kini->>'pemilik')::uuid
         and b.jenis = 'gaji_karyawan'
         and lower(btrim(b.keterangan)) = lower(btrim(v_kini->>'nama'));
    end if;

  elsif v_q.aksi = 'ubah' and v_q.tabel = 'borongan_kelompok' then
    if jsonb_typeof(v_u->'anggota') is distinct from 'array'
       or jsonb_array_length(v_u->'anggota') = 0 then
      raise exception 'Daftar anggota kelompok tidak valid.';
    end if;
    if (select count(*) from jsonb_array_elements(v_u->'anggota') a
         where coalesce((a->>'pemimpin')::boolean, false)) <> 1 then
      raise exception 'Pilih satu anggota sebagai leader kelompok.';
    end if;
    v_pemilik := (v_kini->>'pemilik')::uuid;
    update public.borongan_kelompok k
       set nama = coalesce(nullif(btrim(v_u->>'nama'), ''), k.nama)
     where k.id = v_q.baris_id;
    delete from public.borongan_kelompok_anggota where kelompok_id = v_q.baris_id;
    insert into public.borongan_kelompok_anggota (pemilik, kelompok_id, nama, pemimpin, urutan)
    select v_pemilik, v_q.baris_id, btrim(a->>'nama'),
           coalesce((a->>'pemimpin')::boolean, false),
           coalesce((a->>'urutan')::int, ord::int)
      from jsonb_array_elements(v_u->'anggota') with ordinality as t(a, ord);

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'bahan' then
    delete from public.bahan where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'packing' then
    delete from public.packing where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'template' then
    delete from public.template where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'kategori_bahan' then
    if exists (
      select 1 from public.bahan b
       where lower(btrim(b.kategori)) = lower(btrim(v_kini->>'nama'))
    ) then
      raise exception 'Kategori masih dipakai bahan, jadi tidak bisa dihapus.';
    end if;
    delete from public.kategori_bahan where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'kategori_packing' then
    if exists (
      select 1 from public.packing p
       where lower(btrim(p.kategori)) = lower(btrim(v_kini->>'nama'))
    ) then
      raise exception 'Kategori masih dipakai bahan packing, jadi tidak bisa dihapus.';
    end if;
    delete from public.kategori_packing where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'template_packing' then
    delete from public.template_packing where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'pengiriman' then
    perform public.hapus_pengiriman(v_q.baris_id);

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'return_barang' then
    perform public.hapus_return(v_q.baris_id);

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'return_packing' then
    perform public.hapus_return_packing(v_q.baris_id);

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'rejeck_bahan' then
    perform public.hapus_rejeck(v_q.baris_id);

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'rejeck_stok' then
    perform public.hapus_rejeck_stok(v_q.baris_id);

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'karyawan_borongan_harga' then
    delete from public.karyawan_borongan_harga where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'borongan_kelompok' then
    if exists (
      select 1 from public.borongan_kelompok_mingguan m
       where m.kelompok_id = v_q.baris_id
    ) then
      raise exception 'Kelompok masih punya catatan borongan mingguan. Hapus catatan mingguannya dulu.';
    end if;
    delete from public.borongan_kelompok where id = v_q.baris_id;

  elsif v_q.aksi = 'hapus' and v_q.tabel = 'borongan_kelompok_mingguan' then
    delete from public.borongan_kelompok_mingguan where id = v_q.baris_id;

  else
    raise exception 'Permintaan izin ini tidak bisa dijalankan.';
  end if;

  update public.permintaan_izin_tabel
     set status = 'disetujui',
         catatan_keputusan = coalesce(nullif(v_keputusan, ''), 'Disetujui master.'),
         diputuskan_id = v_uid,
         diputuskan_pada = now()
   where id = p_id
  returning * into v_q;

  return v_q;
end;
$$;

revoke all on function public.putuskan_izin_tabel(uuid, boolean, text) from public, anon;
grant execute on function public.putuskan_izin_tabel(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
