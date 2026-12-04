-- Return ½ jadi: resep produk dibekukan satu tingkat saja, jadi barang yang balik masuk ke stok
-- komponen ½ jadinya tanpa diurai lagi sampai bahan.

alter table public.pengiriman_barang
  add column komposisi_setengah_snapshot jsonb;

create or replace function fun.snapshot_return_setengah(
  p_template_id uuid,
  p_pemilik uuid
) returns jsonb
language sql
stable
security definer
set search_path = public, fun
as $$
  with rincian as (
    select m.urutan, m.jumlah as pemakaian, m.komponen_id, m.bahan_id, m.packing_id,
           t.id as komponen_valid, t.jenis as komponen_jenis, t.nama as komponen_nama,
           b.id as bahan_valid, b.nama as bahan_nama, b.satuan as bahan_satuan,
           b.harga as bahan_harga,
           b.isi_per_kemasan,
           pk.id as packing_valid, pk.nama as packing_nama, pk.satuan as packing_satuan,
           pk.harga as packing_harga,
           case
             when m.komponen_id is null then null
             else coalesce(
               (
                 select p.hpp_buah
                   from public.produksi p
                  where p.template_id = m.komponen_id
                    and p.pemilik = p_pemilik
                  order by p.tanggal desc, p.dibuat_pada desc, p.id desc
                  limit 1
               ),
               fun.hpp_komponen(m.komponen_id, 10)
             )
           end as komponen_hpp,
           case
             when m.bahan_id is not null
              and b.id is not null
              and b.harga is not null
              and ((b.cara_hitung = 'kemasan'
                    and coalesce(m.per_kemasan, b.produk_per_kemasan, 0) > 0)
                   or (b.cara_hitung <> 'kemasan' and m.jumlah > 0))
               then fun.perlu_bahan(
                 b.cara_hitung, coalesce(m.per_kemasan, b.produk_per_kemasan),
                 m.jumlah, 1, b.nama
               )
             when m.packing_id is not null
              and pk.id is not null
              and pk.harga is not null
              and ((pk.cara_hitung = 'kemasan'
                    and coalesce(m.per_kemasan, pk.paket_per_kemasan, 0) > 0)
                   or (pk.cara_hitung <> 'kemasan' and m.jumlah > 0))
               then fun.perlu_bahan(
                 pk.cara_hitung, coalesce(m.per_kemasan, pk.paket_per_kemasan),
                 m.jumlah, 1, pk.nama
               )
             else null
           end as jumlah_per_barang
      from public.template_bahan m
      left join public.template t
        on t.id = m.komponen_id and t.pemilik = p_pemilik
      left join public.bahan b
        on b.id = m.bahan_id and b.pemilik = p_pemilik
      left join public.packing pk
        on pk.id = m.packing_id and pk.pemilik = p_pemilik
     where m.template_id = p_template_id
  ),
  tervalidasi as (
    select r.*,
           case
             when r.komponen_id is not null then
               r.komponen_valid is not null
               and r.komponen_jenis in ('setengah', 'setengah2', 'setengah3')
               and coalesce(nullif(r.pemakaian, 0), 1) > 0
               and coalesce(r.komponen_hpp >= 0, false)
               and exists (
                 select 1 from public.template_bahan m where m.template_id = r.komponen_id
               )
             when r.bahan_id is not null then
               r.bahan_valid is not null and coalesce(r.jumlah_per_barang > 0, false)
             when r.packing_id is not null then
               r.packing_valid is not null and coalesce(r.jumlah_per_barang > 0, false)
             else false
           end as valid
      from rincian r
  ),
  items as (
    select case
             when komponen_id is not null then 'setengah'
             when bahan_id is not null then 'bahan'
             else 'packing'
           end as jenis,
           coalesce(komponen_id, bahan_id, packing_id) as stok_id,
           coalesce(komponen_nama, bahan_nama, packing_nama) as nama,
           case
             when komponen_id is not null then 'buah'
             else coalesce(bahan_satuan, packing_satuan, '')
           end as satuan,
           round(
             sum(
               case
                 when komponen_id is not null then coalesce(nullif(pemakaian, 0), 1)
                 else jumlah_per_barang
               end
             ),
             3
           ) as jumlah_per_barang,
           max(
             case
               when komponen_id is not null then komponen_hpp
               when bahan_id is not null then bahan_harga
               else packing_harga
             end
           ) as harga,
           max(case when bahan_id is not null then isi_per_kemasan else null end) as isi_per_kemasan,
           min(lpad(urutan::text, 10, '0')) as urutan_awal
      from tervalidasi
     group by 1, 2, 3, 4
  ),
  hasil as (
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'jenis', jenis, 'stok_id', stok_id, 'nama', nama, 'satuan', satuan,
                 'jumlah_per_barang', jumlah_per_barang, 'harga', harga,
                 'isi_per_kemasan', isi_per_kemasan
               ) order by urutan_awal, jenis, stok_id
             ),
             '[]'::jsonb
           ) as items,
           coalesce(
             count(*) > 0
             and (select coalesce(count(*) > 0 and bool_and(valid), false) from tervalidasi),
             false
           ) as lengkap
      from items
  )
  select jsonb_build_object(
           'versi', 1,
           'items', hasil.items,
           'lengkap', hasil.lengkap and jsonb_array_length(hasil.items) > 0
         )
    from hasil;
$$;

revoke all on function fun.snapshot_return_setengah(uuid, uuid) from public, anon;

create or replace function fun.simpan_snapshot_pengiriman_barang()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_pemilik uuid := coalesce(new.pemilik, auth.uid());
  v_snapshot jsonb;
  v_paket_items jsonb := '[]'::jsonb;
  v_paket_lengkap boolean := false;
  v_paket jsonb := '[]'::jsonb;
  v_tahan_komposisi boolean := false;
  v_tahan_paket boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_tahan_komposisi := old.template_id is not distinct from new.template_id;
    v_tahan_paket := old.paket_id is not distinct from new.paket_id
      and (
        old.paket_snapshot is null
        or coalesce(old.paket_snapshot ->> 'lengkap', 'false') <> 'true'
        or old.jumlah_paket is not distinct from new.jumlah_paket
      );
  end if;

  if not v_tahan_komposisi then
    v_snapshot := fun.snapshot_return_urai(new.template_id, v_pemilik);
    new.komposisi_snapshot := v_snapshot;
    new.komposisi_setengah_snapshot := fun.snapshot_return_setengah(new.template_id, v_pemilik);
  end if;

  if new.paket_id is null then
    if not v_tahan_paket then
      new.paket_snapshot := jsonb_build_object('versi', 1, 'paket', '[]'::jsonb, 'lengkap', true);
    end if;
    return new;
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'jenis', 'packing',
               'stok_id', p.id,
               'nama', p.nama,
               'satuan', p.satuan,
               'jumlah', m.jumlah * new.jumlah_paket,
               'harga', h.hpp
             ) order by m.urutan
           ),
           '[]'::jsonb
         ),
         count(*) > 0 and bool_and(p.id is not null and h.hpp is not null)
    into v_paket_items, v_paket_lengkap
    from public.template_packing_bagian m
    left join public.packing p on p.id = m.packing_id and p.pemilik = v_pemilik
    left join lateral (
      select round(
               sum((x.value ->> 'jumlah')::numeric * (x.value ->> 'harga')::numeric)
               / nullif(sum((x.value ->> 'jumlah')::numeric), 0),
               2
             ) as hpp
        from jsonb_array_elements(coalesce(new.bekal_rinci, '[]'::jsonb)) x(value)
       where x.value ->> 'packing_id' = p.id::text
    ) h on true
   where m.paket_id = new.paket_id;

  select jsonb_build_array(
           jsonb_build_object(
             'paket_id', k.id,
             'nama', k.nama,
             'jumlah_paket', new.jumlah_paket,
             'items', v_paket_items
           )
         )
    into v_paket
    from public.template_packing k
   where k.id = new.paket_id;

  if not v_tahan_paket then
    new.paket_snapshot := jsonb_build_object(
      'versi', 1,
      'paket', coalesce(v_paket, '[]'::jsonb),
      'lengkap', coalesce(v_paket_lengkap, false)
    );
  end if;
  return new;
end;
$$;

revoke all on function fun.simpan_snapshot_pengiriman_barang() from public, anon;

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
      as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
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
         harga, jumlah, tindakan, lapisan_id, urutan)
      values (v_hasil.id, null, 'Packing produksi', v_stok_id, v_item ->> 'nama',
              coalesce(v_item ->> 'satuan', ''), v_harga, v_tindakan.jumlah,
              v_tindakan.nama, v_lapisan, v_urut);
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
      select x.baik, x.perbaiki, x.buang into v_baris
        from jsonb_to_recordset(p_packing)
          as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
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
           harga, jumlah, tindakan, lapisan_id, urutan)
        select v_hasil.id, v_paket_id, v_paket ->> 'nama', p.id, p.nama, p.satuan,
               v_harga, v_packing_row.jumlah, v_packing_row.nama, v_lapisan, v_urut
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
$$;

revoke all on function public.catat_return_setengah(uuid, int, jsonb, jsonb, date, text) from public, anon;
grant execute on function public.catat_return_setengah(uuid, int, jsonb, jsonb, date, text) to authenticated;

notify pgrst, 'reload schema';
