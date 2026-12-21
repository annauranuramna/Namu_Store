-- 0102_izin_hapus_kategori.sql
-- Staff tidak bisa menghapus kategori bahan atau kategori packing sendiri. Seperti hapus bahan,
-- permintaan dikirim lewat PanelIzin dan master yang memutuskan:
--   * kategori_bahan dan kategori_packing masuk daftar tabel yang boleh diminta izin;
--   * kategori hanya boleh diminta untuk dihapus, bukan diubah;
--   * persetujuan menolak kategori yang masih dipakai, lalu menghapusnya kalau sudah kosong.

alter table public.permintaan_izin_tabel
  drop constraint if exists permintaan_izin_tabel_tabel_check;
alter table public.permintaan_izin_tabel
  add constraint permintaan_izin_tabel_tabel_check
  check (tabel in ('bahan', 'packing', 'template', 'kategori_bahan', 'kategori_packing')) not valid;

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

  if p_tabel in ('pengiriman', 'return_barang', 'rejeck_bahan') then
    raise exception 'Catatan kirim, return, dan rejeck dikoreksi pemiliknya sendiri, tanpa permintaan izin.'
      using hint = 'Tekan Ubah atau Hapus di catatannya; master tetap bisa mengoreksi semua catatan.';
  end if;

  if p_tabel is null or p_tabel not in ('bahan', 'packing', 'template', 'kategori_bahan', 'kategori_packing') then
    raise exception 'Jenis data permintaan izin tidak dikenal.';
  end if;

  if p_aksi is null or p_aksi not in ('ubah', 'hapus') then
    raise exception 'Jenis permintaan izin tidak dikenal.';
  end if;

  if p_tabel in ('kategori_bahan', 'kategori_packing') and p_aksi <> 'hapus' then
    raise exception 'Kategori hanya bisa diminta izin untuk dihapus.';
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
      'bundling', 'harga_jual'
    ]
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
      if v_kunci not in ('potongan', 'komposisi', 'p_barang')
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
    -- bundling dan harga_jual ikut ditulis kalau diusulkan. Kalau tidak ada di usulan (aplikasi
    -- lama atau permintaan dari form template biasa), nilai yang sudah tersimpan dipertahankan.
    update public.template t
       set nama = coalesce(v_u->>'nama', t.nama),
           catatan = coalesce(v_u->>'catatan', ''),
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
