-- Return ½ jadi bertingkat: Proses 3 → 2 → 1.
-- Aturan: yang masuk ke sebuah proses = sisa dari proses di atasnya. Grade (baik/perbaiki/buang)
-- mengurangi jumlah masuk, sisanya turun ke proses bawah. Proses 1 dan bahan/packing (daun)
-- wajib pas karena tidak ada tempat lagi untuk sisanya.
-- Isi Proses 2/1 dibaca dari resep saat return dicatat, bukan dari snapshot kiriman, jadi kiriman
-- lama (snapshot versi 1) tetap bisa di-return tanpa migrasi data.

create or replace function fun.tree_return_setengah(
  p_komposisi jsonb,
  p_pemilik uuid,
  p_jumlah int
) returns jsonb
language sql
stable
security definer
set search_path = public, fun
as $$
  with recursive akar as (
    select
      (i.value ->> 'jenis') || '|' || (i.value ->> 'stok_id') as jalur,
      null::text as induk,
      coalesce(
        nullif(i.value ->> 'proses', '')::int,
        case when t.jenis = 'setengah2' then 2
             when t.jenis = 'setengah3' then 3
             when t.jenis = 'setengah' then 1
             else 3 end
      ) as proses,
      i.value ->> 'jenis' as jenis,
      (i.value ->> 'stok_id')::uuid as stok_id,
      coalesce(i.value ->> 'nama', '') as nama,
      coalesce(i.value ->> 'satuan', '') as satuan,
      (i.value ->> 'jumlah_per_barang')::numeric as jumlah_per_barang,
      (i.value ->> 'harga')::numeric as harga,
      nullif(i.value ->> 'isi_per_kemasan', '')::numeric as isi_per_kemasan,
      1 as tingkat
    from jsonb_array_elements(coalesce(p_komposisi -> 'items', '[]'::jsonb)) i(value)
    left join public.template t
      on t.id = (i.value ->> 'stok_id')::uuid and t.pemilik = p_pemilik
  ),
  pohon as (
    select * from akar
    union all
    select
      n.jalur || '/' ||
        case when m.komponen_id is not null then 'setengah'
             when m.bahan_id is not null then 'bahan'
             else 'packing' end || '|' ||
        coalesce(m.komponen_id, m.bahan_id, m.packing_id)::text,
      n.jalur,
      case when m.komponen_id is not null
           then case coalesce(tk.jenis, 'setengah')
                  when 'setengah2' then 2 when 'setengah3' then 3 else 1 end
           else n.proses end,
      case when m.komponen_id is not null then 'setengah'
           when m.bahan_id is not null then 'bahan'
           else 'packing' end,
      coalesce(m.komponen_id, m.bahan_id, m.packing_id),
      coalesce(tk.nama, b.nama, pk.nama, ''),
      case when m.komponen_id is not null then 'buah'
           else coalesce(b.satuan, pk.satuan, '') end,
      case when m.komponen_id is not null then coalesce(nullif(m.jumlah, 0), 1)
           when b.id is not null and b.harga is not null
             then fun.perlu_bahan(b.cara_hitung, coalesce(m.per_kemasan, b.produk_per_kemasan),
                                  m.jumlah, 1, b.nama)
           when pk.id is not null and pk.harga is not null
             then fun.perlu_bahan(pk.cara_hitung, coalesce(m.per_kemasan, pk.paket_per_kemasan),
                                  m.jumlah, 1, pk.nama)
           else null end,
      case when m.komponen_id is not null then coalesce(
             (
               select p.hpp_buah
                 from public.produksi p
                where p.template_id = m.komponen_id and p.pemilik = p_pemilik
                order by p.tanggal desc, p.dibuat_pada desc, p.id desc
                limit 1
             ),
             fun.hpp_komponen(m.komponen_id, 10)
           )
           when m.bahan_id is not null then b.harga
           else pk.harga end,
      case when m.bahan_id is not null then b.isi_per_kemasan else null end,
      n.tingkat + 1
    from pohon n
    join public.template_bahan m on m.template_id = n.stok_id
    left join public.template tk on tk.id = m.komponen_id and tk.pemilik = p_pemilik
    left join public.bahan b on b.id = m.bahan_id and b.pemilik = p_pemilik
    left join public.packing pk on pk.id = m.packing_id and pk.pemilik = p_pemilik
    where n.jenis = 'setengah' and n.proses between 2 and 3 and n.tingkat < 3
  ),
  rincian as (
    select jalur, induk, proses, jenis, stok_id, nama, satuan, isi_per_kemasan,
           sum(jumlah_per_barang) as jumlah_per_barang,
           max(harga) as harga,
           max(tingkat) as tingkat
      from pohon
     group by jalur, induk, proses, jenis, stok_id, nama, satuan, isi_per_kemasan
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'jalur', r.jalur,
               'induk', r.induk,
               'tingkat', r.tingkat,
               'proses', r.proses,
               'jenis', r.jenis,
               'stok_id', r.stok_id,
               'nama', r.nama,
               'satuan', r.satuan,
               'jumlah_per_barang', r.jumlah_per_barang,
               'harga', r.harga,
               'isi_per_kemasan', r.isi_per_kemasan,
               'masuk', case when r.induk is null
                             then round(r.jumlah_per_barang * p_jumlah, 3)
                             else 0 end,
               'daun', c.ada is null
             ) order by r.proses desc, r.jalur
           ),
           '[]'::jsonb
         )
    from rincian r
    left join lateral (
      select 1 as ada from rincian x where x.induk = r.jalur limit 1
    ) c on true;
$$;

revoke all on function fun.tree_return_setengah(jsonb, uuid, int) from public, anon;

create or replace function public.rincian_return_setengah(
  p_pengiriman_barang_id uuid,
  p_jumlah int
) returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_kirim record;
  v_balik int;
  v_sisa int;
begin
  if v_uid is null then
    raise exception 'Catatan return butuh akun yang login.';
  end if;
  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah return harus lebih dari nol.';
  end if;

  select b.jumlah, b.komposisi_setengah_snapshot, b.pemilik, t.jenis
    into v_kirim
    from public.pengiriman_barang b
    join public.template t on t.id = b.template_id
   where b.id = p_pengiriman_barang_id and b.pemilik = v_uid;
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

  select coalesce(sum(r.jumlah), 0)::int into v_balik
    from public.return_barang r
   where r.pengiriman_barang_id = p_pengiriman_barang_id;
  v_sisa := v_kirim.jumlah - v_balik;
  if p_jumlah > v_sisa then
    raise exception 'Pengiriman ini % buah, sudah dicatat return % buah, sisa yang bisa di-return % buah.',
      v_kirim.jumlah, v_balik, v_sisa;
  end if;

  return jsonb_build_object(
    'kirim', v_kirim.jumlah,
    'balik', v_balik,
    'sisa', v_sisa,
    'jumlah', p_jumlah,
    'items', fun.tree_return_setengah(v_kirim.komposisi_setengah_snapshot, v_uid, p_jumlah)
  );
end;
$$;

revoke all on function public.rincian_return_setengah(uuid, int) from public, anon;
grant execute on function public.rincian_return_setengah(uuid, int) to authenticated;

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
  v_node record;
  v_nama text;
  v_masuk numeric;
  v_dibagi numeric;
  v_tingkat int;
  v_n_baris int := 0;
  v_n_grade int := 0;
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

  -- Pohon komponen: Proses 3 dari snapshot, Proses 2/1 dari resep komponennya.
  create temp table if not exists tmp_return_node (
    jalur text primary key,
    induk text,
    tingkat int,
    proses int,
    jenis text,
    stok_id uuid,
    nama text,
    satuan text,
    jumlah_per_barang numeric,
    harga numeric,
    isi_per_kemasan numeric,
    masuk numeric,
    daun boolean
  ) on commit drop;
  truncate tmp_return_node;

  insert into tmp_return_node
    (jalur, induk, tingkat, proses, jenis, stok_id, nama, satuan,
     jumlah_per_barang, harga, isi_per_kemasan, masuk, daun)
  select x.jalur, x.induk, x.tingkat, x.proses, x.jenis, x.stok_id, x.nama, x.satuan,
         x.jumlah_per_barang, x.harga, x.isi_per_kemasan, round(coalesce(x.masuk, 0), 3), x.daun
    from jsonb_to_recordset(
           fun.tree_return_setengah(v_kirim.komposisi_setengah_snapshot, v_uid, p_jumlah)
         ) as x(jalur text, induk text, tingkat int, proses int, jenis text, stok_id uuid,
                nama text, satuan text, jumlah_per_barang numeric, harga numeric,
                isi_per_kemasan numeric, masuk numeric, daun boolean);
  if not found then
    raise exception 'Snapshot komponen ½ jadi belum lengkap. Catat return barang jadi utuh.';
  end if;
  if exists (
    select 1 from tmp_return_node
     where stok_id is null or jenis not in ('setengah', 'bahan', 'packing')
        or jumlah_per_barang is null or jumlah_per_barang <= 0
        or coalesce(harga, -1) < 0
  ) then
    raise exception 'Snapshot komponen ½ jadi tidak lengkap. Catat return barang jadi utuh.';
  end if;

  create temp table if not exists tmp_return_grade (
    jalur text primary key,
    baik numeric,
    perbaiki numeric,
    buang numeric
  ) on commit drop;
  truncate tmp_return_grade;

  select count(*) into v_n_baris from jsonb_array_elements(p_bagian);
  if exists (
    select 1 from jsonb_to_recordset(p_bagian) as x(jalur text, jenis text, stok_id uuid)
     where coalesce(nullif(x.jalur, ''), x.jenis || '|' || x.stok_id::text) is null
  ) then
    raise exception 'Pembagian komponen tidak sesuai snapshot kiriman.';
  end if;
  insert into tmp_return_grade (jalur, baik, perbaiki, buang)
  select coalesce(nullif(x.jalur, ''), x.jenis || '|' || x.stok_id::text),
         coalesce(x.baik, 0), coalesce(x.perbaiki, 0), coalesce(x.buang, 0)
    from jsonb_to_recordset(p_bagian)
      as x(jalur text, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
  on conflict (jalur) do nothing;
  select count(*) into v_n_grade from tmp_return_grade;
  if v_n_grade <> v_n_baris then
    raise exception 'Komponen return terduplikasi atau tidak lengkap.';
  end if;
  if exists (
    select 1 from tmp_return_grade g
     where not exists (select 1 from tmp_return_node n where n.jalur = g.jalur)
  ) then
    raise exception 'Pembagian komponen tidak sesuai snapshot kiriman.';
  end if;
  if exists (
    select 1 from tmp_return_grade
     where baik < 0 or perbaiki < 0 or buang < 0
        or round(baik, 3) <> baik or round(perbaiki, 3) <> perbaiki or round(buang, 3) <> buang
  ) then
    raise exception 'Pembagian komponen harus angka tidak negatif dengan ketelitian maksimal 0,001.';
  end if;

  -- Sisa tiap tingkat turun ke komponen di bawahnya.
  for v_tingkat in 1..3 loop
    select n.nama, n.masuk
      into v_nama, v_masuk
      from tmp_return_node n
      left join tmp_return_grade g on g.jalur = n.jalur
     where n.tingkat = v_tingkat
       and coalesce(g.baik, 0) + coalesce(g.perbaiki, 0) + coalesce(g.buang, 0) > n.masuk
     order by n.jalur
     limit 1;
    if found then
      raise exception 'Jumlah komponen "%" tidak boleh melebihi %.', v_nama, fun.angka_id(v_masuk);
    end if;

    select n.nama, n.masuk
      into v_nama, v_masuk
      from tmp_return_node n
      left join tmp_return_grade g on g.jalur = n.jalur
     where n.tingkat = v_tingkat
       and not exists (select 1 from tmp_return_node c where c.induk = n.jalur)
       and coalesce(g.baik, 0) + coalesce(g.perbaiki, 0) + coalesce(g.buang, 0) <> n.masuk
     order by n.jalur
     limit 1;
    if found then
      raise exception 'Pembagian komponen "%" harus sama dengan jumlah % karena sudah di proses paling bawah.',
        v_nama, fun.angka_id(v_masuk);
    end if;

    update tmp_return_node c
       set masuk = round(
             (n.masuk - coalesce(g.baik, 0) - coalesce(g.perbaiki, 0) - coalesce(g.buang, 0))
             * c.jumlah_per_barang,
             3
           )
      from tmp_return_node n
      left join tmp_return_grade g on g.jalur = n.jalur
     where c.induk = n.jalur and n.tingkat = v_tingkat;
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
    v_jumlah := coalesce(v_baris.baik, 0);
    if v_jumlah < 0 or coalesce(v_baris.perbaiki, 0) < 0 or coalesce(v_baris.buang, 0) < 0
       or round(v_jumlah, 3) <> v_jumlah
       or round(coalesce(v_baris.perbaiki, 0), 3) <> coalesce(v_baris.perbaiki, 0)
       or round(coalesce(v_baris.buang, 0), 3) <> coalesce(v_baris.buang, 0) then
      raise exception 'Pembagian bekal harus angka tidak negatif dengan ketelitian maksimal 0,001.';
    end if;
    if v_jumlah + coalesce(v_baris.perbaiki, 0) + coalesce(v_baris.buang, 0) > v_expected then
      raise exception 'Jumlah bekal pada paket "%" tidak boleh melebihi %.',
        v_baris.paket_id, fun.angka_id(v_expected);
    end if;
    if v_jumlah + coalesce(v_baris.perbaiki, 0) + coalesce(v_baris.buang, 0) <> v_expected then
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

  for v_node in
    select n.*,
           coalesce(g.baik, 0) as baik,
           coalesce(g.perbaiki, 0) as perbaiki,
           coalesce(g.buang, 0) as buang
      from tmp_return_node n
      left join tmp_return_grade g on g.jalur = n.jalur
     where coalesce(g.baik, 0) + coalesce(g.perbaiki, 0) + coalesce(g.buang, 0) > 0
     order by n.tingkat, n.jalur
  loop
    v_jenis := v_node.jenis;
    v_stok_id := v_node.stok_id;
    v_harga := v_node.harga;

    if v_jenis = 'setengah' then
      select t.id, t.nama, t.satuan, t.jenis into v_setengah
        from public.template t
       where t.id = v_stok_id and t.pemilik = v_uid
       for update;
      if not found then
        raise exception 'Komponen "%" pada snapshot sudah tidak tersedia.', v_node.nama;
      end if;

      for v_tindakan in
        select * from (values
          ('stok'::text, v_node.baik),
          ('perbaiki'::text, v_node.perbaiki),
          ('buang'::text, v_node.buang)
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
      if not found then
        raise exception 'Komponen "%" pada snapshot sudah tidak tersedia.', v_node.nama;
      end if;

      for v_tindakan in
        select * from (values
          ('stok'::text, v_node.baik),
          ('perbaiki'::text, v_node.perbaiki),
          ('buang'::text, v_node.buang)
        ) as tindakan(nama, jumlah)
      loop
        if v_tindakan.jumlah <= 0 then continue; end if;
        v_urut := v_urut + 1;
        v_lapisan := null;
        v_rejeck := null;
        if v_tindakan.nama = 'perbaiki' then
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_node.nama, coalesce(v_node.satuan, ''),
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
          values (coalesce(p_tanggal, current_date), v_stok_id, v_node.nama,
                  coalesce(v_node.satuan, ''), v_harga,
                  coalesce(v_node.isi_per_kemasan, v_bahan.isi_per_kemasan),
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
          values (v_hasil.id, v_stok_id, v_node.nama, coalesce(v_node.satuan, ''),
                  v_harga, v_tindakan.jumlah, 'buang', v_rejeck, v_lapisan, v_rejeck_rugi, v_urut);
        else
          insert into public.return_bagian
            (return_id, bahan_id, bahan_nama, bahan_satuan, harga, jumlah, tindakan,
             lapisan_id, rugi, urutan)
          values (v_hasil.id, v_stok_id, v_node.nama, coalesce(v_node.satuan, ''),
                  v_harga, v_tindakan.jumlah, 'stok', v_lapisan, 0, v_urut);
        end if;
        perform fun.sinkron_bahan(v_stok_id);
      end loop;
      continue;
    end if;

    perform 1 from public.packing p where p.id = v_stok_id and p.pemilik = v_uid for update;
    if not found then
      raise exception 'Komponen "%" pada snapshot sudah tidak tersedia.', v_node.nama;
    end if;
    for v_tindakan in
      select * from (values
        ('stok'::text, v_node.baik),
        ('perbaiki'::text, v_node.perbaiki),
        ('buang'::text, v_node.buang)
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
      values (v_hasil.id, null, 'Packing produksi', v_stok_id, v_node.nama,
              coalesce(v_node.satuan, ''), v_harga, v_tindakan.jumlah,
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
$$;

revoke all on function public.catat_return_setengah(uuid, int, jsonb, jsonb, date, text) from public, anon;
grant execute on function public.catat_return_setengah(uuid, int, jsonb, jsonb, date, text) to authenticated;

notify pgrst, 'reload schema';
