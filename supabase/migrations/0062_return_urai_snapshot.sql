-- Return Urai menyimpan komposisi barang setengah jadi dan bekal kemasan saat kiriman
-- dicatat. Kiriman lama tidak direkonstruksi dari template yang mungkin sudah berubah.

alter table public.pengiriman_barang
  add column komposisi_snapshot jsonb,
  add column paket_snapshot jsonb;

create or replace function fun.simpan_snapshot_pengiriman_barang()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_pemilik uuid := coalesce(new.pemilik, auth.uid());
  v_items jsonb := '[]'::jsonb;
  v_lengkap boolean := false;
  v_paket_items jsonb := '[]'::jsonb;
  v_paket_lengkap boolean := false;
  v_paket jsonb := '[]'::jsonb;
  v_tahan_komposisi boolean := false;
  v_tahan_paket boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_tahan_komposisi := old.komposisi_snapshot is null
      or coalesce(old.komposisi_snapshot ->> 'lengkap', 'false') <> 'true';
    v_tahan_paket := old.paket_snapshot is null
      or coalesce(old.paket_snapshot ->> 'lengkap', 'false') <> 'true';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'jenis', 'setengah',
               'stok_id', c.id,
               'nama', c.nama,
               'satuan', 'buah',
               'jumlah_per_barang', coalesce(nullif(m.jumlah, 0), 1),
               'harga', h.hpp_buah
             ) order by m.urutan
           ) filter (where m.komponen_id is not null),
           '[]'::jsonb
         ),
         count(*) > 0 and bool_and(
           m.komponen_id is not null
           and c.id is not null
           and c.jenis in ('setengah', 'setengah2', 'setengah3')
           and h.hpp_buah is not null
         )
    into v_items, v_lengkap
    from public.template_bahan m
    left join public.template c on c.id = m.komponen_id and c.pemilik = v_pemilik
    left join lateral (
      select p.hpp_buah
        from public.produksi p
       where p.template_id = c.id
         and p.pemilik = v_pemilik
       order by p.tanggal desc, p.dibuat_pada desc, p.id desc
       limit 1
    ) h on true
   where m.template_id = new.template_id;

  if not v_tahan_komposisi then
    new.komposisi_snapshot := jsonb_build_object(
      'versi', 1,
      'items', v_items,
      'lengkap', coalesce(v_lengkap, false)
    );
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
drop trigger if exists pengiriman_barang_zz_snapshot on public.pengiriman_barang;
create trigger pengiriman_barang_zz_snapshot
  before insert or update of template_id, jumlah, paket_id, jumlah_paket
  on public.pengiriman_barang
  for each row execute function fun.simpan_snapshot_pengiriman_barang();

alter table public.return_barang
  drop constraint if exists return_barang_hasil_tipe_check,
  drop constraint if exists return_barang_hasil_sesuai;

alter table public.return_barang
  add constraint return_barang_hasil_tipe_check
    check (hasil_tipe in ('bahan', 'barang_jadi', 'setengah', 'urai')),
  add constraint return_barang_hasil_sesuai check (
    (hasil_tipe = 'bahan' and hasil_template_id is null and hasil_template_nama = '')
    or
    (hasil_tipe = 'urai' and hasil_template_id is null and hasil_template_nama = '')
    or
    (hasil_tipe in ('barang_jadi', 'setengah')
      and hasil_template_id is not null and hasil_template_nama <> '')
  );

create table public.return_urai_bagian (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.return_barang (id) on delete cascade,
  template_id uuid not null references public.template (id) on delete restrict,
  template_nama text not null,
  template_satuan text not null default 'buah',
  template_jenis text not null check (template_jenis in ('setengah', 'setengah2', 'setengah3')),
  harga numeric(14, 2) not null check (harga >= 0),
  jumlah numeric(14, 3) not null check (jumlah > 0),
  tindakan text not null check (tindakan in ('stok', 'buang', 'perbaiki')),
  rugi numeric(16, 2) generated always as (
    case when tindakan = 'buang' then round(jumlah * harga, 2) else 0 end
  ) stored,
  urutan int not null default 1
);

create index return_urai_bagian_return_idx on public.return_urai_bagian (return_id, urutan);
create index return_urai_bagian_template_idx on public.return_urai_bagian (template_id);

create table public.return_packing_bagian (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.return_barang (id) on delete cascade,
  paket_id uuid not null references public.template_packing (id) on delete restrict,
  paket_nama text not null,
  packing_id uuid not null references public.packing (id) on delete restrict,
  bahan_nama text not null,
  bahan_satuan text not null default '',
  harga numeric(14, 2) not null check (harga >= 0),
  jumlah numeric(14, 3) not null check (jumlah > 0),
  tindakan text not null check (tindakan in ('stok', 'buang', 'perbaiki')),
  lapisan_id uuid references public.lapisan_packing (id) on delete set null,
  rugi numeric(16, 2) generated always as (
    case when tindakan = 'buang' then round(jumlah * harga, 2) else 0 end
  ) stored,
  urutan int not null default 1
);

create index return_packing_bagian_return_idx on public.return_packing_bagian (return_id, urutan);
create index return_packing_bagian_packing_idx on public.return_packing_bagian (packing_id);

grant select on public.return_urai_bagian, public.return_packing_bagian to authenticated;
alter table public.return_urai_bagian enable row level security;
alter table public.return_packing_bagian enable row level security;

create policy baca_return_urai_bagian on public.return_urai_bagian
  for select to authenticated
  using (exists (
    select 1 from public.return_barang r
     where r.id = return_id and (r.pemilik = auth.uid() or fun.adalah_admin())
  ));
create policy baca_return_packing_bagian on public.return_packing_bagian
  for select to authenticated
  using (exists (
    select 1 from public.return_barang r
     where r.id = return_id and (r.pemilik = auth.uid() or fun.adalah_admin())
  ));

alter table public.rejeck_stok
  add column return_urai_bagian_id uuid
    references public.return_urai_bagian (id) on delete set null;
create index rejeck_stok_return_urai_idx
  on public.rejeck_stok (return_urai_bagian_id) where return_urai_bagian_id is not null;

create or replace function fun.isi_harga_rejeck_dengan_return()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_harga numeric;
begin
  if new.return_urai_bagian_id is not null then
    select u.harga into v_harga
      from public.return_urai_bagian u
     where u.id = new.return_urai_bagian_id;
    if not found then
      raise exception 'Komponen return tidak ditemukan untuk catatan rejeck.';
    end if;
    new.harga := v_harga;
    return new;
  end if;

  select round(sum(x.nilai) / nullif(sum(x.jumlah), 0), 2)
    into v_harga
    from (
      select p.hpp_total as nilai, p.jumlah
        from public.produksi p
       where p.template_id = new.template_id
         and p.pemilik = new.pemilik
      union all
      select r.jumlah * r.hasil_hpp_buah as nilai, r.jumlah
        from public.return_barang r
       where r.hasil_template_id = new.template_id
         and r.pemilik = new.pemilik
    ) x;
  new.harga := coalesce(v_harga, 0);
  return new;
end;
$$;

create or replace function fun.jaga_rejeck_return_urai()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if old.return_urai_bagian_id is not null
     and exists (
       select 1 from public.return_urai_bagian u
        where u.id = old.return_urai_bagian_id
     ) then
    raise exception 'Catatan rejeck ini bagian dari Data Return; koreksi atau hapus return-nya.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_rejeck_return_urai() from public, anon;
drop trigger if exists rejeck_stok_jaga_return_urai on public.rejeck_stok;
create trigger rejeck_stok_jaga_return_urai
  before update or delete on public.rejeck_stok
  for each row execute function fun.jaga_rejeck_return_urai();

create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0) + coalesce(i.jumlah, 0) + coalesce(u.jumlah, 0)
        - coalesce(r.dibuang, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       t.stok_minimum,
       coalesce(r.dibuang, 0) as rejeck,
       coalesce(i.jumlah, 0)::int as dikembalikan,
       coalesce(u.jumlah, 0) as urai_masuk
  from public.template t
  left join (
    select r.template_id, sum(r.jumlah) as diproduksi
      from public.produksi r
     where r.sumber = 'buat'
     group by r.template_id
  ) p on p.template_id = t.id
  left join (
    select r.template_id, sum(r.jumlah) as masuk
      from public.produksi r
     where r.sumber = 'beli'
     group by r.template_id
  ) m on m.template_id = t.id
  left join (
    select b.template_id, sum(b.jumlah) as dikirim
      from public.pengiriman_barang b
     group by b.template_id
  ) k on k.template_id = t.id
  left join (
    select m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
     group by m.komponen_id
  ) s on s.komponen_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.template_id
  ) a on a.template_id = t.id
  left join (
    select n.hasil_template_id as template_id, sum(n.jumlah) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.hasil_template_id
  ) i on i.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as jumlah
      from public.return_urai_bagian n
     where n.tindakan in ('stok', 'buang')
     group by n.template_id
  ) u on u.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as dibuang
      from public.rejeck_stok n
     group by n.template_id
  ) r on r.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim,
       coalesce(s.terpakai, 0) as terpakai,
       coalesce(m.jumlah, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       coalesce(r.jumlah, 0) as rejeck,
       coalesce(i.jumlah, 0)::int as dikembalikan,
       coalesce(u.jumlah, 0) as urai_masuk
  from (
    select x.tanggal, x.template_id from public.produksi x
    union
    select g.tanggal, b.template_id
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
    union
    select x.tanggal, m.komponen_id
      from public.produksi_setengah m
      join public.produksi x on x.id = m.produksi_id
    union
    select n.tanggal, n.template_id from public.penyesuaian_stok_barang n
    union
    select n.tanggal, n.template_id from public.rejeck_stok n
    union
    select n.tanggal, n.hasil_template_id
      from public.return_barang n
     where n.hasil_template_id is not null
    union
    select r.tanggal, n.template_id
      from public.return_urai_bagian n
      join public.return_barang r on r.id = n.return_id
     where n.tindakan in ('stok', 'buang')
  ) d
  join public.template t on t.id = d.template_id
  left join (
    select x.tanggal, x.template_id, sum(x.jumlah) as jumlah
      from public.produksi x
     where x.sumber = 'buat'
     group by x.tanggal, x.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
  left join (
    select x.tanggal, x.template_id, sum(x.jumlah) as jumlah
      from public.produksi x
     where x.sumber = 'beli'
     group by x.tanggal, x.template_id
  ) m on m.tanggal = d.tanggal and m.template_id = d.template_id
  left join (
    select g.tanggal, b.template_id, sum(b.jumlah) as jumlah
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
     group by g.tanggal, b.template_id
  ) k on k.tanggal = d.tanggal and k.template_id = d.template_id
  left join (
    select x.tanggal, m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
      join public.produksi x on x.id = m.produksi_id
     group by x.tanggal, m.komponen_id
  ) s on s.tanggal = d.tanggal and s.komponen_id = d.template_id
  left join (
    select n.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.tanggal, n.template_id
  ) a on a.tanggal = d.tanggal and a.template_id = d.template_id
  left join (
    select n.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.rejeck_stok n
     group by n.tanggal, n.template_id
  ) r on r.tanggal = d.tanggal and r.template_id = d.template_id
  left join (
    select n.tanggal, n.hasil_template_id as template_id, sum(n.jumlah) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.tanggal, n.hasil_template_id
  ) i on i.tanggal = d.tanggal and i.template_id = d.template_id
  left join (
    select r.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.return_urai_bagian n
      join public.return_barang r on r.id = n.return_id
     where n.tindakan in ('stok', 'buang')
     group by r.tanggal, n.template_id
  ) u on u.tanggal = d.tanggal and u.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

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
  v_urai_id uuid;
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
   where b.id = p_pengiriman_barang_id
     and b.pemilik = v_uid
   for update of b, t;
  if not found then
    raise exception 'Barang kiriman tidak ditemukan di Data Pengiriman.';
  end if;
  if v_kirim.jenis <> 'jadi' then
    raise exception 'Penguraian hanya tersedia untuk kiriman barang jadi.';
  end if;
  if coalesce(v_kirim.komposisi_snapshot ->> 'lengkap', 'false') <> 'true'
     or jsonb_typeof(v_kirim.komposisi_snapshot -> 'items') <> 'array'
     or jsonb_array_length(v_kirim.komposisi_snapshot -> 'items') = 0 then
    raise exception 'Snapshot komposisi belum lengkap. Catat return barang jadi utuh.';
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
    raise exception 'Pembagian komponen harus sesuai snapshot kiriman.';
  end if;

  for v_item in
    select value from jsonb_array_elements(v_kirim.komposisi_snapshot -> 'items')
  loop
    v_jenis := v_item ->> 'jenis';
    v_stok_id := nullif(v_item ->> 'stok_id', '')::uuid;
    v_harga := nullif(v_item ->> 'harga', '')::numeric;
    v_jumlah := nullif(v_item ->> 'jumlah_per_barang', '')::numeric;
    if v_jenis is distinct from 'setengah' or v_stok_id is null or v_harga is null or v_harga < 0
       or v_jumlah is null or v_jumlah <= 0 then
      raise exception 'Snapshot komponen tidak lengkap. Catat return barang jadi utuh.';
    end if;

    select count(*) into v_jumlah_cocok
      from jsonb_to_recordset(p_bagian) as x(jenis text, stok_id uuid)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;
    if v_jumlah_cocok <> 1 then
      raise exception 'Komponen "%" harus dipilih tepat satu kali.', coalesce(v_item ->> 'nama', 'komponen');
    end if;

    select x.baik, x.perbaiki, x.buang into v_baris
      from jsonb_to_recordset(p_bagian) as x(jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;
    v_baik := coalesce(v_baris.baik, 0);
    v_perbaiki := coalesce(v_baris.perbaiki, 0);
    v_buang := coalesce(v_baris.buang, 0);
    if v_baik < 0 or v_perbaiki < 0 or v_buang < 0
       or round(v_baik, 3) <> v_baik
       or round(v_perbaiki, 3) <> v_perbaiki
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

    if not exists (
      select 1 from public.template t
       where t.id = v_stok_id and t.pemilik = v_uid
         and t.jenis in ('setengah', 'setengah2', 'setengah3')
    ) then
      raise exception 'Komponen setengah jadi pada snapshot sudah tidak tersedia.';
    end if;
  end loop;

  if p_packing is null or jsonb_typeof(p_packing) <> 'array' then
    raise exception 'Pembagian kemasan harus berupa daftar.';
  end if;
  if jsonb_array_length(p_packing) > 0
     and coalesce(v_kirim.paket_snapshot ->> 'lengkap', 'false') <> 'true' then
    raise exception 'Snapshot bekal kirim belum lengkap.';
  end if;

  if coalesce(v_kirim.paket_snapshot ->> 'lengkap', 'false') = 'true'
     and jsonb_typeof(v_kirim.paket_snapshot -> 'paket') = 'array' then
    if jsonb_array_length(p_packing) <> (
      select count(*)
        from jsonb_array_elements(v_kirim.paket_snapshot -> 'paket') p(value)
        cross join lateral jsonb_array_elements(p.value -> 'items') i(value)
       where i.value ->> 'jenis' = 'packing'
    ) then
      raise exception 'Pembagian bekal harus sesuai snapshot kiriman.';
    end if;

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
      if not exists (select 1 from public.packing p where p.id = v_baris.stok_id and p.pemilik = v_uid) then
        raise exception 'Barang packing pada snapshot sudah tidak tersedia.';
      end if;
      v_expected := v_jumlah * p_jumlah / v_kirim.jumlah;
      if round(v_expected, 3) <> v_expected then
        raise exception 'Snapshot "%" tidak terbagi tepat sampai 0,001 untuk jumlah return ini.',
          coalesce(v_baris.stok_id::text, 'kemasan');
      end if;
      v_baik := coalesce(v_baris.baik, 0);
      v_perbaiki := coalesce(v_baris.perbaiki, 0);
      v_buang := coalesce(v_baris.buang, 0);
      if v_baik < 0 or v_perbaiki < 0 or v_buang < 0
         or round(v_baik, 3) <> v_baik
         or round(v_perbaiki, 3) <> v_perbaiki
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
  elsif jsonb_array_length(p_packing) > 0 then
    raise exception 'Snapshot bekal kirim belum lengkap.';
  end if;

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
      from jsonb_to_recordset(p_bagian) as x(jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
     where x.jenis = v_jenis and x.stok_id = v_stok_id;

    for v_packing_row in
      select * from (values
        ('stok'::text, coalesce(v_baris.baik, 0)),
        ('perbaiki'::text, coalesce(v_baris.perbaiki, 0)),
        ('buang'::text, coalesce(v_baris.buang, 0))
      ) as tindakan(nama, jumlah)
    loop
      if v_packing_row.jumlah <= 0 then
        continue;
      end if;
      v_urut := v_urut + 1;
      insert into public.return_urai_bagian
        (return_id, template_id, template_nama, template_satuan, template_jenis,
         harga, jumlah, tindakan, urutan)
      select v_hasil.id, t.id, t.nama, 'buah', t.jenis,
             v_harga, v_packing_row.jumlah, v_packing_row.nama, v_urut
        from public.template t
       where t.id = v_stok_id and t.pemilik = v_uid
      returning id into v_urai_id;

      if v_packing_row.nama = 'buang' then
        insert into public.rejeck_stok
          (pemilik, template_id, template_nama, template_jenis, tanggal, jumlah, harga,
           alasan, pencatat_id, return_urai_bagian_id)
        select v_uid, t.id, t.nama, 'setengah', coalesce(p_tanggal, current_date),
               v_packing_row.jumlah, v_harga,
               'Bagian dari return ' || v_kirim.template_nama,
               v_uid, v_urai_id
          from public.template t
         where t.id = v_stok_id;
        v_rugi := v_rugi + round(v_packing_row.jumlah * v_harga, 2);
      end if;
    end loop;
  end loop;

  if coalesce(v_kirim.paket_snapshot ->> 'lengkap', 'false') = 'true' then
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
          from jsonb_to_recordset(p_packing) as x(paket_id uuid, jenis text, stok_id uuid, baik numeric, perbaiki numeric, buang numeric)
         where x.paket_id = v_paket_id and x.jenis = 'packing' and x.stok_id = v_stok_id;
        if not found then
          continue;
        end if;

        for v_packing_row in
          select * from (values
            ('stok'::text, coalesce(v_baris.baik, 0)),
            ('perbaiki'::text, coalesce(v_baris.perbaiki, 0)),
            ('buang'::text, coalesce(v_baris.buang, 0))
          ) as tindakan(nama, jumlah)
        loop
          if v_packing_row.jumlah <= 0 then
            continue;
          end if;
          v_urut := v_urut + 1;
          v_lapisan := null;
          if v_packing_row.nama in ('stok', 'buang') then
            insert into public.lapisan_packing
              (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
            values
              (v_uid, v_stok_id, coalesce(p_tanggal, current_date),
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
            from public.packing p
           where p.id = v_stok_id and p.pemilik = v_uid;
          if v_packing_row.nama = 'buang' then
            v_rugi := v_rugi + round(v_packing_row.jumlah * v_harga, 2);
          end if;
        end loop;
      end loop;
    end loop;
  end if;

  update public.return_barang
     set rugi = v_rugi
   where id = v_hasil.id
  returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.catat_return_urai(uuid, int, jsonb, jsonb, date, text) from public, anon;
grant execute on function public.catat_return_urai(uuid, int, jsonb, jsonb, date, text) to authenticated;

create or replace function fun.hapus_rincian_return_urai()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
  v_ids uuid[];
  v_rejeck_ids uuid[];
  v_stok numeric;
  v_sisa numeric;
begin
  for v_baris in
    select u.template_id, sum(u.jumlah) as jumlah, max(u.template_nama) as nama
      from public.return_urai_bagian u
     where u.return_id = old.id and u.tindakan = 'stok'
     group by u.template_id
  loop
    perform 1 from public.template t where t.id = v_baris.template_id for update;
    select coalesce(v.stok, 0) into v_stok
      from public.v_barang_jadi v
     where v.template_id = v_baris.template_id;
    if coalesce(v_stok, 0) - v_baris.jumlah < 0 then
      raise exception 'Stok "%" tinggal %, bagian return ini % sudah dipakai atau dikirim. Koreksi stoknya dulu.',
        v_baris.nama, fun.angka_id(coalesce(v_stok, 0)), fun.angka_id(v_baris.jumlah);
    end if;
  end loop;

  for v_baris in
    select b.id, b.packing_id, b.bahan_nama, b.jumlah, b.tindakan, b.lapisan_id,
           l.sisa
      from public.return_packing_bagian b
      left join public.lapisan_packing l on l.id = b.lapisan_id
     where b.return_id = old.id
     for update of b
  loop
    if v_baris.tindakan = 'stok' and v_baris.lapisan_id is not null then
      select l.sisa into v_sisa from public.lapisan_packing l where l.id = v_baris.lapisan_id for update;
      if coalesce(v_sisa, 0) < v_baris.jumlah then
        raise exception 'Bekal "%" dari return ini sudah dipakai. Koreksi stoknya dulu.',
          v_baris.bahan_nama;
      end if;
    end if;
  end loop;

  select array_agg(u.id) into v_ids
    from public.return_urai_bagian u
   where u.return_id = old.id;
  if coalesce(array_length(v_ids, 1), 0) > 0 then
    select array_agg(r.id) into v_rejeck_ids
      from public.rejeck_stok r
     where r.return_urai_bagian_id = any(v_ids);
    delete from public.return_urai_bagian where id = any(v_ids);
    if coalesce(array_length(v_rejeck_ids, 1), 0) > 0 then
      delete from public.rejeck_stok where id = any(v_rejeck_ids);
    end if;
  end if;

  for v_baris in
    select b.id, b.packing_id, b.lapisan_id
      from public.return_packing_bagian b
     where b.return_id = old.id
  loop
    if v_baris.lapisan_id is not null then
      delete from public.lapisan_packing where id = v_baris.lapisan_id;
      perform fun.sinkron_packing(v_baris.packing_id);
    end if;
    delete from public.return_packing_bagian where id = v_baris.id;
  end loop;
  return old;
end;
$$;

revoke all on function fun.hapus_rincian_return_urai() from public, anon;
drop trigger if exists return_barang_hapus_rincian_urai on public.return_barang;
create trigger return_barang_hapus_rincian_urai
  before delete on public.return_barang
  for each row execute function fun.hapus_rincian_return_urai();

notify pgrst, 'reload schema';
