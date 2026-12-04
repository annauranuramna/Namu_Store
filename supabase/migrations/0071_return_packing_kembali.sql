-- Backend: simpan field kembali pada return_packing_bagian (migrasi 0071).
-- Menambah kolom kembali dan memperbarui RPC catat_return_urai / catat_return_setengah.

alter table public.return_packing_bagian
  add column if not exists kembali boolean not null default false;

create or replace function public.catat_return_urai(
  p_pengiriman_barang_id uuid,
  p_jumlah int,
  p_bagian jsonb,
  p_packing jsonb default '[]'::jsonb,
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
  v_item jsonb;
  v_paket jsonb;
  v_baris record;
  v_hasil public.return_barang;
  v_harga numeric;
  v_jumlah numeric;
  v_expected numeric;
  v_baik numeric;
  v_perbaiki numeric;
  v_buang numeric;
  v_jenis text;
  v_stok_id uuid;
  v_paket_id uuid;
  v_key text;
  v_keys text[] := '{}';
  v_urut int := 0;
  v_rugi numeric := 0;
  v_lapisan uuid;
  v_rejeck uuid;
  v_rejeck_rugi numeric;
  v_bahan record;
  v_packing_row record;
  v_jumlah_cocok int := 0;
begin
  if v_uid is null then
    raise exception 'Catatan return butuh akun yang login.';
  end if;
  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah return harus lebih dari nol.';
  end if;
  if p_bagian is null or jsonb_typeof(p_bagian) <> 'array' then
    raise exception 'Pembagian komponen belum diisi.';
  end if;

  select b.jumlah, b.template_id, b.template_nama, b.komposisi_snapshot, b.paket_snapshot,
         b.pemilik, t.jenis
    into v_kirim
    from public.pengiriman_barang b
    join public.template t on t.id = b.template_id
   where b.id = p_pengiriman_barang_id and b.pemilik = v_uid
   for update of b, t;
  if not found then
    raise exception 'Barang kiriman tidak ditemukan di Data Pengiriman.';
  end if;
  if v_kirim.jenis <> 'jadi' then
    raise exception 'Penguraian hanya tersedia untuk kiriman barang jadi.';
  end if;
  if coalesce(v_kirim.komposisi_snapshot ->> 'versi', '0') <> '2'
     or coalesce(v_kirim.komposisi_snapshot ->> 'lengkap', 'false') <> 'true'
     or jsonb_typeof(v_kirim.komposisi_snapshot -> 'items') <> 'array'
     or jsonb_array_length(v_kirim.komposisi_snapshot -> 'items') = 0 then
    raise exception 'Snapshot daun produk belum lengkap. Catat return barang jadi utuh.';
  end if;
  if coalesce(v_kirim.paket_snapshot ->> 'lengkap', 'false') <> 'true'
     or jsonb_typeof(v_kirim.paket_snapshot -> 'paket') <> 'array' then
    raise exception 'Snapshot kemasan belum lengkap. Catat return barang jadi utuh.';
  end if;

  select coalesce(sum(r.jumlah), 0)::int into v_balik
    from public.return_barang r
   where r.pengiriman_barang_id = p_pengiriman_barang_id;
  v_sisa := v_kirim.jumlah - v_balik;
  if p_jumlah > v_sisa then
    raise exception 'Pengiriman ini % buah, sudah dicatat return % buah, sisa yang bisa di-return % buah.',
      v_kirim.jumlah, v_balik, v_sisa;
  end if;
  if jsonb_array_length(p_bagian) <> jsonb_array_length(v_kirim.komposisi_snapshot -> 'items') then
    raise exception 'Pembagian daun produk harus sesuai snapshot kiriman.';
  end if;

  for v_item in
    select value from jsonb_array_elements(v_kirim.komposisi_snapshot -> 'items')
  loop
    v_jenis := v_item ->> 'jenis';
    v_stok_id := nullif(v_item ->> 'stok_id', '')::uuid;
    v_harga := nullif(v_item ->> 'harga', '')::numeric;
    v_jumlah := nullif(v_item ->> 'jumlah_per_barang', '')::numeric;
    if v_jenis is null or v_jenis not in ('bahan', 'packing') or v_stok_id is null
       or v_harga is null or v_harga < 0 or v_jumlah is null or v_jumlah <= 0 then
      raise exception 'Snapshot daun produk tidak lengkap. Catat return barang jadi utuh.';
    end if;

    select count(*) into v_jumlah_cocok
      from jsonb_to_recordset(p_bagian) as x(jenis text, stok_id uuid)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;
    if v_jumlah_cocok <> 1 then
      raise exception 'Daun "%" harus dipilih tepat satu kali.', coalesce(v_item ->> 'nama', 'produk');
    end if;
    select x.baik, x.perbaiki, x.buang into v_baris
      from jsonb_to_recordset(p_bagian)
        as x(jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;
    v_key := v_jenis || '|' || v_stok_id::text;
    if v_key = any(v_keys) then
      raise exception 'Daun produk terduplikasi.';
    end if;
    v_keys := array_append(v_keys, v_key);

    if (v_jenis = 'bahan' and not exists (
          select 1 from public.bahan b where b.id = v_stok_id and b.pemilik = v_uid
        ))
       or (v_jenis = 'packing' and not exists (
          select 1 from public.packing p where p.id = v_stok_id and p.pemilik = v_uid
        )) then
      raise exception 'Daun "%" pada snapshot sudah tidak tersedia.', coalesce(v_item ->> 'nama', v_stok_id::text);
    end if;
    v_baik := coalesce(v_baris.baik, 0);
    v_perbaiki := coalesce(v_baris.perbaiki, 0);
    v_buang := coalesce(v_baris.buang, 0);
    if v_baik < 0 or v_perbaiki < 0 or v_buang < 0
       or round(v_baik, 3) <> v_baik or round(v_perbaiki, 3) <> v_perbaiki
       or round(v_buang, 3) <> v_buang then
      raise exception 'Pembagian daun harus angka tidak negatif dengan ketelitian maksimal 0,001.';
    end if;
    v_expected := v_jumlah * p_jumlah;
    if round(v_expected, 3) <> v_expected then
      raise exception 'Jumlah daun pada snapshot tidak dapat dihitung tepat.';
    end if;
    if v_baik + v_perbaiki + v_buang > v_expected then
      raise exception 'Jumlah daun "%" tidak boleh melebihi %.', v_item ->> 'nama', fun.angka_id(v_expected);
    end if;
    if v_baik + v_perbaiki + v_buang <> v_expected then
      raise exception 'Pembagian daun "%" harus sama dengan jumlah %.', v_item ->> 'nama', fun.angka_id(v_expected);
    end if;
  end loop;

  if p_packing is null or jsonb_typeof(p_packing) <> 'array' then
    raise exception 'Pembagian kemasan harus berupa daftar.';
  end if;
  if jsonb_array_length(p_packing) <> (
    select count(*)
      from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket') p(value)
      cross join lateral jsonb_array_elements(p.value -> 'items') i(value)
     where i.value ->> 'jenis' = 'packing'
  ) then
    raise exception 'Pembagian bekal harus sesuai snapshot kiriman.';
  end if;

  v_keys := '{}';
  for v_baris in
    select * from jsonb_to_recordset(p_packing)
      as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric, kembali boolean)
  loop
    if v_baris.jenis is distinct from 'packing' or v_baris.paket_id is null or v_baris.stok_id is null then
      raise exception 'Baris bekal kirim tidak dikenal.';
    end if;
    v_key := v_baris.paket_id::text || '|' || v_baris.stok_id::text;
    if v_key = any(v_keys) then
      raise exception 'Baris bekal kirim terduplikasi.';
    end if;
    v_keys := array_append(v_keys, v_key);

    select (i.value ->> 'jumlah')::numeric into v_jumlah
      from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket') p(value)
      cross join lateral jsonb_array_elements(p.value -> 'items') i(value)
     where p.value ->> 'paket_id' = v_baris.paket_id::text
       and i.value ->> 'jenis' = 'packing'
       and i.value ->> 'stok_id' = v_baris.stok_id::text;
    if not found then
      raise exception 'Bekal kirim tidak ada pada snapshot.';
    end if;
    if not exists (
      select 1 from public.packing p where p.id = v_baris.stok_id and p.pemilik = v_uid
    ) then
      raise exception 'Barang packing pada snapshot sudah tidak tersedia.';
    end if;
    v_expected := v_jumlah * p_jumlah / v_kirim.jumlah;
    if round(v_expected, 3) <> v_expected then
      raise exception 'Snapshot "%" tidak terbagi tepat sampai 0,001 untuk jumlah return ini.',
        v_baris.stok_id;
    end if;
    v_baik := coalesce(v_baris.baik, 0);
    v_perbaiki := coalesce(v_baris.perbaiki, 0);
    v_buang := coalesce(v_baris.buang, 0);
    if v_baik < 0 or v_perbaiki < 0 or v_buang < 0
       or round(v_baik, 3) <> v_baik or round(v_perbaiki, 3) <> v_perbaiki
       or round(v_buang, 3) <> v_buang then
      raise exception 'Pembagian bekal harus angka tidak negatif dengan ketelitian maksimal 0,001.';
    end if;
    if v_baik + v_perbaiki + v_buang > v_expected then
      raise exception 'Jumlah bekal pada paket "%" tidak boleh melebihi %.',
        v_baris.paket_id, fun.angka_id(v_expected);
    end if;
    if v_baik + v_perbaiki + v_buang <> v_expected then
      raise exception 'Pembagian bekal pada paket "%" harus sama dengan jumlah %.',
        v_baris.paket_id, fun.angka_id(v_expected);
    end if;
  end loop;

  insert into public.return_barang
    (tanggal, pengiriman_barang_id, jumlah, catatan, pencatat_id, pemilik,
     hasil_tipe, hasil_template_id, hasil_template_nama, hasil_hpp_buah)
  values
    (coalesce(p_tanggal, current_date), p_pengiriman_barang_id, p_jumlah,
     trim(coalesce(p_catatan, '')), v_uid, v_uid, 'urai', null, '', 0)
  returning * into v_hasil;

  for v_item in
    select value from jsonb_array_elements(v_kirim.komposisi_snapshot -> 'items')
  loop
    v_jenis := v_item ->> 'jenis';
    v_stok_id := (v_item ->> 'stok_id')::uuid;
    v_harga := (v_item ->> 'harga')::numeric;
    select x.baik, x.perbaiki, x.buang into v_baris
      from jsonb_to_recordset(p_bagian)
        as x(jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;

    if v_jenis = 'bahan' then
      select b.pemilik, b.isi_per_kemasan into v_bahan
        from public.bahan b where b.id = v_stok_id and b.pemilik = v_uid for update;
    else
      perform 1 from public.packing p where p.id = v_stok_id and p.pemilik = v_uid for update;
    end if;

    for v_packing_row in
      select * from (values
        ('stok'::text, coalesce(v_baris.baik, 0)),
        ('perbaiki'::text, coalesce(v_baris.perbaiki, 0)),
        ('buang'::text, coalesce(v_baris.buang, 0))
      ) as tindakan(nama, jumlah)
    loop
      if v_packing_row.jumlah <= 0 then continue; end if;
      v_urut := v_urut + 1;
      v_lapisan := null;
      v_rejeck := null;

      if v_packing_row.nama = 'perbaiki' then
        if v_jenis = 'bahan' then
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_item ->> 'nama', coalesce(v_item ->> 'satuan', ''),
                  v_harga, v_packing_row.jumlah, 'perbaiki', 0, v_urut);
        else
          insert into public.return_packing_bagian
            (return_id, paket_id, paket_nama, packing_id, bahan_nama, bahan_satuan,
             harga, jumlah, tindakan, lapisan_id, kembali, urutan)
          values (v_hasil.id, null, 'Packing produksi', v_stok_id, v_item ->> 'nama',
                  coalesce(v_item ->> 'satuan', ''), v_harga, v_packing_row.jumlah,
                  'perbaiki', null, v_urut);
        end if;
        continue;
      end if;

      if v_jenis = 'bahan' then
        insert into public.lapisan_bahan
          (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
        values (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
                v_packing_row.jumlah, v_packing_row.jumlah, v_harga)
        returning id into v_lapisan;
        if v_packing_row.nama = 'buang' then
          v_rejeck_rugi := round(v_packing_row.jumlah * v_harga, 2);
          insert into public.rejeck_bahan
            (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan,
             biji, jumlah, rugi, alasan, pencatat_id, lapisan_rinci)
          values (coalesce(p_tanggal, current_date), v_stok_id, v_item ->> 'nama',
                  coalesce(v_item ->> 'satuan', ''), v_harga,
                  coalesce(nullif(v_item ->> 'isi_per_kemasan', '')::numeric, v_bahan.isi_per_kemasan),
                  null, v_packing_row.jumlah, v_rejeck_rugi,
                  'Bagian dari return ' || v_kirim.template_nama, v_uid,
                  jsonb_build_array(jsonb_build_object(
                    'lapisan_id', v_lapisan, 'jumlah', v_packing_row.jumlah, 'harga', v_harga)))
          returning id into v_rejeck;
          update public.lapisan_bahan set sisa = 0 where id = v_lapisan;
          v_rugi := v_rugi + v_rejeck_rugi;
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan,
             rejeck_id, lapisan_id, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_item ->> 'nama', coalesce(v_item ->> 'satuan', ''),
                  v_harga, v_packing_row.jumlah, 'buang', v_rejeck, v_lapisan,
                  v_rejeck_rugi, v_urut);
        else
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan,
             lapisan_id, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_item ->> 'nama', coalesce(v_item ->> 'satuan', ''),
                  v_harga, v_packing_row.jumlah, 'stok', v_lapisan, 0, v_urut);
        end if;
        perform fun.sinkron_bahan(v_stok_id);
      else
        insert into public.lapisan_packing
          (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
        values (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
                v_packing_row.jumlah,
                case when v_packing_row.nama = 'stok' then v_packing_row.jumlah else 0 end,
                v_harga)
        returning id into v_lapisan;
        insert into public.return_packing_bagian
          (return_id, paket_id, paket_nama, packing_id, bahan_nama, bahan_satuan,
           harga, jumlah, tindakan, lapisan_id, kembali, urutan)
        values (v_hasil.id, null, 'Packing produksi', v_stok_id, v_item ->> 'nama',
                coalesce(v_item ->> 'satuan', ''), v_harga, v_packing_row.jumlah,
                v_packing_row.nama, v_lapisan, false, v_urut);
        if v_packing_row.nama = 'buang' then
          v_rugi := v_rugi + round(v_packing_row.jumlah * v_harga, 2);
        end if;
        perform fun.sinkron_packing(v_stok_id);
      end if;
    end loop;
  end loop;

  for v_paket in
    select value from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket')
  loop
    for v_item in
      select value from jsonb_array_elements(v_paket -> 'items')
    loop
      v_paket_id := (v_paket ->> 'paket_id')::uuid;
      v_stok_id := (v_item ->> 'stok_id')::uuid;
      v_harga := (v_item ->> 'harga')::numeric;
      v_jumlah := (v_item ->> 'jumlah')::numeric;
      select x.baik, x.perbaiki, x.buang, x.kembali into v_baris
        from jsonb_to_recordset(p_packing)
          as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric, kembali boolean)
       where x.paket_id = v_paket_id and x.jenis = 'packing' and x.stok_id = v_stok_id;
      for v_packing_row in
        select * from (values
          ('stok'::text, coalesce(v_baris.baik, 0)),
          ('perbaiki'::text, coalesce(v_baris.perbaiki, 0)),
          ('buang'::text, coalesce(v_baris.buang, 0))
        ) as tindakan(nama, jumlah)
      loop
        if v_packing_row.jumlah <= 0 then continue; end if;
        v_urut := v_urut + 1;
        v_lapisan := null;
        if v_packing_row.nama in ('stok', 'buang') then
          insert into public.lapisan_packing
            (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
          values (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
                  v_packing_row.jumlah,
                  case when v_packing_row.nama = 'stok' then v_packing_row.jumlah else 0 end,
                  v_harga)
          returning id into v_lapisan;
          perform fun.sinkron_packing(v_stok_id);
        end if;
        insert into public.return_packing_bagian
          (return_id, paket_id, paket_nama, packing_id, bahan_nama, bahan_satuan,
           harga, jumlah, tindakan, lapisan_id, kembali, urutan)
        select v_hasil.id, v_paket_id, v_paket ->> 'nama', p.id, p.nama, p.satuan,
               v_harga, v_packing_row.jumlah, v_packing_row.nama, v_lapisan, coalesce(v_baris.kembali, false), v_urut
          from public.packing p where p.id = v_stok_id and p.pemilik = v_uid;
        if v_packing_row.nama = 'buang' then
          v_rugi := v_rugi + round(v_packing_row.jumlah * v_harga, 2);
        end if;
      end loop;
    end loop;
  end loop;

  update public.return_barang set rugi = v_rugi where id = v_hasil.id returning * into v_hasil;
  return v_hasil;
end;
$$;;

revoke all on function public.catat_return_urai(uuid, int, jsonb, jsonb, date, text) from public, anon;
grant execute on function public.catat_return_urai(uuid, int, jsonb, jsonb, date, text) to authenticated;
create or replace function public.catat_return_setengah(
  p_pengiriman_barang_id uuid,
  p_jumlah int,
  p_bagian jsonb,
  p_packing jsonb default '[]'::jsonb,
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
  v_item jsonb;
  v_paket jsonb;
  v_baris record;
  v_hasil public.return_barang;
  v_harga numeric;
  v_jumlah numeric;
  v_expected numeric;
  v_baik numeric;
  v_perbaiki numeric;
  v_buang numeric;
  v_jenis text;
  v_stok_id uuid;
  v_paket_id uuid;
  v_key text;
  v_keys text[] := '{}';
  v_urut int := 0;
  v_rugi numeric := 0;
  v_lapisan uuid;
  v_rejeck uuid;
  v_rejeck_rugi numeric;
  v_setengah record;
  v_bahan record;
  v_porsi record;
  v_tindakan record;
  v_packing_row record;
  v_urai_id uuid;
  v_jumlah_cocok int := 0;
begin
  if v_uid is null then
    raise exception 'Catatan return butuh akun yang login.';
  end if;
  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah return harus lebih dari nol.';
  end if;
  if p_bagian is null or jsonb_typeof(p_bagian) <> 'array' then
    raise exception 'Pembagian komponen belum diisi.';
  end if;

  select b.jumlah, b.template_id, b.template_nama, b.komposisi_setengah_snapshot,
         b.paket_snapshot, b.pemilik, t.jenis
    into v_kirim
    from public.pengiriman_barang b
    join public.template t on t.id = b.template_id
   where b.id = p_pengiriman_barang_id and b.pemilik = v_uid
   for update of b, t;
  if not found then
    raise exception 'Barang kiriman tidak ditemukan di Data Pengiriman.';
  end if;
  if v_kirim.jenis <> 'jadi' then
    raise exception 'Penguraian hanya tersedia untuk kiriman barang jadi.';
  end if;
  if coalesce(v_kirim.komposisi_setengah_snapshot ->> 'versi', '0') <> '1'
     or coalesce(v_kirim.komposisi_setengah_snapshot ->> 'lengkap', 'false') <> 'true'
     or jsonb_typeof(v_kirim.komposisi_setengah_snapshot -> 'items') <> 'array'
     or jsonb_array_length(v_kirim.komposisi_setengah_snapshot -> 'items') = 0 then
    raise exception 'Snapshot komponen ½ jadi belum lengkap. Catat return barang jadi utuh.';
  end if;
  if coalesce(v_kirim.paket_snapshot ->> 'lengkap', 'false') <> 'true'
     or jsonb_typeof(v_kirim.paket_snapshot -> 'paket') <> 'array' then
    raise exception 'Snapshot kemasan belum lengkap. Catat return barang jadi utuh.';
  end if;

  select coalesce(sum(r.jumlah), 0)::int into v_balik
    from public.return_barang r
   where r.pengiriman_barang_id = p_pengiriman_barang_id;
  v_sisa := v_kirim.jumlah - v_balik;
  if p_jumlah > v_sisa then
    raise exception 'Pengiriman ini % buah, sudah dicatat return % buah, sisa yang bisa di-return % buah.',
      v_kirim.jumlah, v_balik, v_sisa;
  end if;
  if jsonb_array_length(p_bagian) <> jsonb_array_length(v_kirim.komposisi_setengah_snapshot -> 'items') then
    raise exception 'Pembagian komponen harus sesuai snapshot kiriman.';
  end if;

  for v_item in
    select value from jsonb_array_elements(v_kirim.komposisi_setengah_snapshot -> 'items')
  loop
    v_jenis := v_item ->> 'jenis';
    v_stok_id := nullif(v_item ->> 'stok_id', '')::uuid;
    v_harga := nullif(v_item ->> 'harga', '')::numeric;
    v_jumlah := nullif(v_item ->> 'jumlah_per_barang', '')::numeric;
    if v_jenis is null or v_jenis not in ('setengah', 'bahan', 'packing') or v_stok_id is null
       or v_harga is null or v_harga < 0 or v_jumlah is null or v_jumlah <= 0 then
      raise exception 'Snapshot komponen ½ jadi tidak lengkap. Catat return barang jadi utuh.';
    end if;

    select count(*) into v_jumlah_cocok
      from jsonb_to_recordset(p_bagian) as x(jenis text, stok_id uuid)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;
    if v_jumlah_cocok <> 1 then
      raise exception 'Komponen "%" harus dipilih tepat satu kali.', coalesce(v_item ->> 'nama', 'komponen');
    end if;
    v_key := v_jenis || '|' || v_stok_id::text;
    if v_key = any(v_keys) then
      raise exception 'Komponen return terduplikasi.';
    end if;
    v_keys := array_append(v_keys, v_key);

    if (v_jenis = 'setengah' and not exists (
          select 1 from public.template t
           where t.id = v_stok_id and t.pemilik = v_uid
             and t.jenis in ('setengah', 'setengah2', 'setengah3')
        ))
       or (v_jenis = 'bahan' and not exists (
          select 1 from public.bahan b where b.id = v_stok_id and b.pemilik = v_uid
        ))
       or (v_jenis = 'packing' and not exists (
          select 1 from public.packing p where p.id = v_stok_id and p.pemilik = v_uid
        )) then
      raise exception 'Komponen "%" pada snapshot sudah tidak tersedia.', coalesce(v_item ->> 'nama', v_stok_id::text);
    end if;

    select x.baik, x.perbaiki, x.buang into v_baris
      from jsonb_to_recordset(p_bagian)
        as x(jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;
    v_baik := coalesce(v_baris.baik, 0);
    v_perbaiki := coalesce(v_baris.perbaiki, 0);
    v_buang := coalesce(v_baris.buang, 0);
    if v_baik < 0 or v_perbaiki < 0 or v_buang < 0
       or round(v_baik, 3) <> v_baik or round(v_perbaiki, 3) <> v_perbaiki
       or round(v_buang, 3) <> v_buang then
      raise exception 'Pembagian komponen harus angka tidak negatif dengan ketelitian maksimal 0,001.';
    end if;
    v_expected := v_jumlah * p_jumlah;
    if round(v_expected, 3) <> v_expected then
      raise exception 'Jumlah komponen pada snapshot tidak dapat dihitung tepat.';
    end if;
    if v_baik + v_perbaiki + v_buang > v_expected then
      raise exception 'Jumlah komponen "%" tidak boleh melebihi %.', v_item ->> 'nama', fun.angka_id(v_expected);
    end if;
    if v_baik + v_perbaiki + v_buang <> v_expected then
      raise exception 'Pembagian komponen "%" harus sama dengan jumlah %.', v_item ->> 'nama', fun.angka_id(v_expected);
    end if;
  end loop;

  if p_packing is null or jsonb_typeof(p_packing) <> 'array' then
    raise exception 'Pembagian kemasan harus berupa daftar.';
  end if;
  if jsonb_array_length(p_packing) <> (
    select count(*)
      from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket') p(value)
      cross join lateral jsonb_array_elements(p.value -> 'items') i(value)
     where i.value ->> 'jenis' = 'packing'
  ) then
    raise exception 'Pembagian bekal harus sesuai snapshot kiriman.';
  end if;

  v_keys := '{}';
  for v_baris in
    select * from jsonb_to_recordset(p_packing)
      as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric, kembali boolean)
  loop
    if v_baris.jenis is distinct from 'packing' or v_baris.paket_id is null or v_baris.stok_id is null then
      raise exception 'Baris bekal kirim tidak dikenal.';
    end if;
    v_key := v_baris.paket_id::text || '|' || v_baris.stok_id::text;
    if v_key = any(v_keys) then
      raise exception 'Baris bekal kirim terduplikasi.';
    end if;
    v_keys := array_append(v_keys, v_key);

    select (i.value ->> 'jumlah')::numeric into v_jumlah
      from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket') p(value)
      cross join lateral jsonb_array_elements(p.value -> 'items') i(value)
     where p.value ->> 'paket_id' = v_baris.paket_id::text
       and i.value ->> 'jenis' = 'packing'
       and i.value ->> 'stok_id' = v_baris.stok_id::text;
    if not found then
      raise exception 'Bekal kirim tidak ada pada snapshot.';
    end if;
    if not exists (
      select 1 from public.packing p where p.id = v_baris.stok_id and p.pemilik = v_uid
    ) then
      raise exception 'Barang packing pada snapshot sudah tidak tersedia.';
    end if;
    v_expected := v_jumlah * p_jumlah / v_kirim.jumlah;
    if round(v_expected, 3) <> v_expected then
      raise exception 'Snapshot "%" tidak terbagi tepat sampai 0,001 untuk jumlah return ini.', v_baris.stok_id;
    end if;
    v_baik := coalesce(v_baris.baik, 0);
    v_perbaiki := coalesce(v_baris.perbaiki, 0);
    v_buang := coalesce(v_baris.buang, 0);
    if v_baik < 0 or v_perbaiki < 0 or v_buang < 0
       or round(v_baik, 3) <> v_baik or round(v_perbaiki, 3) <> v_perbaiki
       or round(v_buang, 3) <> v_buang then
      raise exception 'Pembagian bekal harus angka tidak negatif dengan ketelitian maksimal 0,001.';
    end if;
    if v_baik + v_perbaiki + v_buang > v_expected then
      raise exception 'Jumlah bekal pada paket "%" tidak boleh melebihi %.',
        v_baris.paket_id, fun.angka_id(v_expected);
    end if;
    if v_baik + v_perbaiki + v_buang <> v_expected then
      raise exception 'Pembagian bekal pada paket "%" harus sama dengan jumlah %.',
        v_baris.paket_id, fun.angka_id(v_expected);
    end if;
  end loop;

  insert into public.return_barang
    (tanggal, pengiriman_barang_id, jumlah, catatan, pencatat_id, pemilik,
     hasil_tipe, hasil_template_id, hasil_template_nama, hasil_hpp_buah)
  values
    (coalesce(p_tanggal, current_date), p_pengiriman_barang_id, p_jumlah,
     trim(coalesce(p_catatan, '')), v_uid, v_uid, 'urai', null, '', 0)
  returning * into v_hasil;

  for v_item in
    select value from jsonb_array_elements(v_kirim.komposisi_setengah_snapshot -> 'items')
  loop
    v_jenis := v_item ->> 'jenis';
    v_stok_id := (v_item ->> 'stok_id')::uuid;
    v_harga := (v_item ->> 'harga')::numeric;
    select x.baik, x.perbaiki, x.buang into v_porsi
      from jsonb_to_recordset(p_bagian)
        as x(jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;

    if v_jenis = 'setengah' then
      select t.id, t.nama, t.satuan, t.jenis into v_setengah
        from public.template t
       where t.id = v_stok_id and t.pemilik = v_uid
       for update;
      for v_tindakan in
        select * from (values
          ('stok'::text, coalesce(v_porsi.baik, 0)),
          ('perbaiki'::text, coalesce(v_porsi.perbaiki, 0)),
          ('buang'::text, coalesce(v_porsi.buang, 0))
        ) as tindakan(nama, jumlah)
      loop
        if v_tindakan.jumlah <= 0 then continue; end if;
        v_urut := v_urut + 1;
        v_urai_id := null;
        insert into public.return_urai_bagian
          (return_id, template_id, template_nama, template_satuan, template_jenis,
           harga, jumlah, tindakan, urutan)
        values (v_hasil.id, v_stok_id, v_setengah.nama, coalesce(v_setengah.satuan, 'buah'),
                v_setengah.jenis, v_harga, v_tindakan.jumlah, v_tindakan.nama, v_urut)
        returning id into v_urai_id;
        if v_tindakan.nama = 'buang' then
          v_rejeck_rugi := round(v_tindakan.jumlah * v_harga, 2);
          insert into public.rejeck_stok
            (pemilik, template_id, template_nama, template_jenis, tanggal, jumlah, harga,
             alasan, pencatat_id, return_urai_bagian_id)
          values (v_uid, v_stok_id, v_setengah.nama, v_setengah.jenis,
                  coalesce(p_tanggal, current_date), v_tindakan.jumlah, v_harga,
                  'Bagian dari return ' || v_kirim.template_nama, v_uid, v_urai_id);
          v_rugi := v_rugi + v_rejeck_rugi;
        end if;
      end loop;
      continue;
    end if;

    if v_jenis = 'bahan' then
      select b.isi_per_kemasan into v_bahan
        from public.bahan b where b.id = v_stok_id and b.pemilik = v_uid for update;
      for v_tindakan in
        select * from (values
          ('stok'::text, coalesce(v_porsi.baik, 0)),
          ('perbaiki'::text, coalesce(v_porsi.perbaiki, 0)),
          ('buang'::text, coalesce(v_porsi.buang, 0))
        ) as tindakan(nama, jumlah)
      loop
        if v_tindakan.jumlah <= 0 then continue; end if;
        v_urut := v_urut + 1;
        v_lapisan := null;
        v_rejeck := null;
        if v_tindakan.nama = 'perbaiki' then
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_item ->> 'nama', coalesce(v_item ->> 'satuan', ''),
                  v_harga, v_tindakan.jumlah, 'perbaiki', 0, v_urut);
          continue;
        end if;

        insert into public.lapisan_bahan
          (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
        values (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
                v_tindakan.jumlah, v_tindakan.jumlah, v_harga)
        returning id into v_lapisan;
        if v_tindakan.nama = 'buang' then
          v_rejeck_rugi := round(v_tindakan.jumlah * v_harga, 2);
          insert into public.rejeck_bahan
            (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan,
             biji, jumlah, rugi, alasan, pencatat_id, lapisan_rinci)
          values (coalesce(p_tanggal, current_date), v_stok_id, v_item ->> 'nama',
                  coalesce(v_item ->> 'satuan', ''), v_harga,
                  coalesce(nullif(v_item ->> 'isi_per_kemasan', '')::numeric, v_bahan.isi_per_kemasan),
                  null, v_tindakan.jumlah, v_rejeck_rugi,
                  'Bagian dari return ' || v_kirim.template_nama, v_uid,
                  jsonb_build_array(jsonb_build_object(
                    'lapisan_id', v_lapisan, 'jumlah', v_tindakan.jumlah, 'harga', v_harga)))
          returning id into v_rejeck;
          update public.lapisan_bahan set sisa = 0 where id = v_lapisan;
          v_rugi := v_rugi + v_rejeck_rugi;
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan,
             rejeck_id, lapisan_id, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_item ->> 'nama', coalesce(v_item ->> 'satuan', ''),
                  v_harga, v_tindakan.jumlah, 'buang', v_rejeck, v_lapisan, v_rejeck_rugi, v_urut);
        else
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan,
             lapisan_id, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_item ->> 'nama', coalesce(v_item ->> 'satuan', ''),
                  v_harga, v_tindakan.jumlah, 'stok', v_lapisan, 0, v_urut);
        end if;
        perform fun.sinkron_bahan(v_stok_id);
      end loop;
      continue;
    end if;

    perform 1 from public.packing p where p.id = v_stok_id and p.pemilik = v_uid for update;
    for v_tindakan in
      select * from (values
        ('stok'::text, coalesce(v_porsi.baik, 0)),
        ('perbaiki'::text, coalesce(v_porsi.perbaiki, 0)),
        ('buang'::text, coalesce(v_porsi.buang, 0))
      ) as tindakan(nama, jumlah)
    loop
      if v_tindakan.jumlah <= 0 then continue; end if;
      v_urut := v_urut + 1;
      v_lapisan := null;
      if v_tindakan.nama in ('stok', 'buang') then
        insert into public.lapisan_packing
          (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
        values (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
                v_tindakan.jumlah,
                case when v_tindakan.nama = 'stok' then v_tindakan.jumlah else 0 end,
                v_harga)
        returning id into v_lapisan;
        perform fun.sinkron_packing(v_stok_id);
      end if;
      insert into public.return_packing_bagian
        (return_id, paket_id, paket_nama, packing_id, bahan_nama, bahan_satuan,
         harga, jumlah, tindakan, lapisan_id, kembali, urutan)
      values (v_hasil.id, null, 'Packing produksi', v_stok_id, v_item ->> 'nama',
              coalesce(v_item ->> 'satuan', ''), v_harga, v_tindakan.jumlah,
              v_tindakan.nama, v_lapisan, false, v_urut);
      if v_tindakan.nama = 'buang' then
        v_rugi := v_rugi + round(v_tindakan.jumlah * v_harga, 2);
      end if;
    end loop;
  end loop;

  for v_paket in
    select value from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket')
  loop
    for v_item in
      select value from jsonb_array_elements(v_paket -> 'items')
    loop
      v_paket_id := (v_paket ->> 'paket_id')::uuid;
      v_stok_id := (v_item ->> 'stok_id')::uuid;
      v_harga := (v_item ->> 'harga')::numeric;
      v_jumlah := (v_item ->> 'jumlah')::numeric;
      select x.baik, x.perbaiki, x.buang, x.kembali into v_baris
        from jsonb_to_recordset(p_packing)
          as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric, kembali boolean)
       where x.paket_id = v_paket_id and x.jenis = 'packing' and x.stok_id = v_stok_id;
      for v_packing_row in
        select * from (values
          ('stok'::text, coalesce(v_baris.baik, 0)),
          ('perbaiki'::text, coalesce(v_baris.perbaiki, 0)),
          ('buang'::text, coalesce(v_baris.buang, 0))
        ) as tindakan(nama, jumlah)
      loop
        if v_packing_row.jumlah <= 0 then continue; end if;
        v_urut := v_urut + 1;
        v_lapisan := null;
        if v_packing_row.nama in ('stok', 'buang') then
          insert into public.lapisan_packing
            (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
          values (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
                  v_packing_row.jumlah,
                  case when v_packing_row.nama = 'stok' then v_packing_row.jumlah else 0 end,
                  v_harga)
          returning id into v_lapisan;
          perform fun.sinkron_packing(v_stok_id);
        end if;
        insert into public.return_packing_bagian
          (return_id, paket_id, paket_nama, packing_id, bahan_nama, bahan_satuan,
           harga, jumlah, tindakan, lapisan_id, kembali, urutan)
        select v_hasil.id, v_paket_id, v_paket ->> 'nama', p.id, p.nama, p.satuan,
               v_harga, v_packing_row.jumlah, v_packing_row.nama, v_lapisan, coalesce(v_baris.kembali, false), v_urut
          from public.packing p where p.id = v_stok_id and p.pemilik = v_uid;
        if v_packing_row.nama = 'buang' then
          v_rugi := v_rugi + round(v_packing_row.jumlah * v_harga, 2);
        end if;
      end loop;
    end loop;
  end loop;

  update public.return_barang set rugi = v_rugi where id = v_hasil.id returning * into v_hasil;
  return v_hasil;
end;
$$;;

revoke all on function public.catat_return_setengah(uuid, int, jsonb, jsonb, date, text) from public, anon;
grant execute on function public.catat_return_setengah(uuid, int, jsonb, jsonb, date, text) to authenticated;

notify pgrst, 'reload schema';
