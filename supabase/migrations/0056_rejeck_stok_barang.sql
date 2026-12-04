-- Rejeck barang jadi dan setengah jadi tetap menjadi catatan stok, bukan perubahan
-- langsung pada angka stok. Stok barang dihitung dari produksi, barang masuk, kiriman,
-- pemakaian komponen, stock opname, dan catatan rejeck.

create table public.rejeck_stok (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null references public.profil (id) default auth.uid(),
  template_id uuid not null references public.template (id) on delete restrict,
  template_nama text not null,
  template_jenis text not null check (template_jenis in ('jadi', 'setengah')),
  tanggal date not null default current_date,
  jumlah numeric(14, 3) not null check (jumlah > 0),
  harga numeric(14, 2) not null check (harga >= 0),
  rugi numeric(16, 2) generated always as (round(jumlah * harga, 2)) stored,
  alasan text not null default '',
  pencatat_id uuid not null default auth.uid() references public.profil (id),
  dibuat_pada timestamptz not null default now(),
  diubah_oleh uuid references public.profil (id),
  constraint rejeck_stok_jadi_bulat check (template_jenis <> 'jadi' or jumlah = trunc(jumlah))
);

create index rejeck_stok_tanggal_idx on public.rejeck_stok (tanggal desc);
create index rejeck_stok_template_idx on public.rejeck_stok (template_id);
create index rejeck_stok_pemilik_idx on public.rejeck_stok (pemilik, tanggal desc);

grant select on public.rejeck_stok to authenticated;
alter table public.rejeck_stok enable row level security;

create policy baca_rejeck_stok on public.rejeck_stok
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

create trigger jaga_pemilik before insert or update or delete on public.rejeck_stok
  for each row execute function fun.jaga_pemilik();
create trigger jaga_akun_aktif before insert or update or delete on public.rejeck_stok
  for each row execute function fun.jaga_akun_aktif();
create trigger jaga_rujukan_ruang before insert or update on public.rejeck_stok
  for each row execute function fun.jaga_rujukan_ruang('template', 'template_id');

-- View ini dipakai semua layar yang membaca stok barang. Pertahankan kolom lama dan
-- tambahkan rejeck di bagian akhir agar pemanggil yang memilih kolom tertentu tetap cocok.
create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0) - coalesce(r.dibuang, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       t.stok_minimum,
       coalesce(r.dibuang, 0) as rejeck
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
    select n.template_id, sum(n.jumlah) as dibuang
      from public.rejeck_stok n
     group by n.template_id
  ) r on r.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

-- Catatan rejeck ikut terlihat di laporan stok harian pada tanggalnya.
create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim,
       coalesce(s.terpakai, 0) as terpakai,
       coalesce(m.jumlah, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       coalesce(r.jumlah, 0) as rejeck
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
  ) r on r.tanggal = d.tanggal and r.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

-- Semua jalur keluar barang mengunci template yang sama sebelum menghitung stok.
-- Dengan begitu dua transaksi yang bersaing tidak bisa sama-sama memakai stok yang sama.
create or replace function fun.jaga_stok_jadi() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_sisa numeric;
begin
  select t.nama into v_nama
    from public.template t
   where t.id = new.template_id
   for update;
  if not found then
    return new;
  end if;

  select v.stok into v_sisa
    from public.v_barang_jadi v
   where v.template_id = new.template_id;
  if tg_op = 'UPDATE' and old.template_id = new.template_id then
    v_sisa := v_sisa + old.jumlah;
  end if;

  if new.jumlah > coalesce(v_sisa, 0) then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
      v_nama, fun.angka_id(coalesce(v_sisa, 0)), fun.angka_id(new.jumlah::numeric)
      using hint = 'Catat stok masuknya dulu, atau kurangi jumlah yang dikirim.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_stok_jadi() from public, anon;

-- Pemakaian barang setengah jadi juga harus membaca saldo setelah rejeck. Pemicu ini
-- memeriksa ulang sesudah mengunci barang, termasuk saat catat_produksi berjalan bersamaan.
create or replace function fun.jaga_stok_setengah_rejeck() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_sisa numeric;
begin
  select t.nama into v_nama
    from public.template t
   where t.id = new.komponen_id
   for update;
  if not found then
    return new;
  end if;

  select v.stok into v_sisa
    from public.v_barang_jadi v
   where v.template_id = new.komponen_id;
  if tg_op = 'UPDATE' and old.komponen_id = new.komponen_id then
    v_sisa := v_sisa + old.terpakai;
  end if;

  if new.terpakai > coalesce(v_sisa, 0) then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk memakai % buah di produksi.',
      v_nama, fun.angka_id(coalesce(v_sisa, 0)), fun.angka_id(new.terpakai)
      using hint = 'Kurangi jumlah produksi atau tambah stok barang setengah jadinya dulu.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_stok_setengah_rejeck() from public, anon;
create trigger produksi_setengah_jaga_stok_rejeck
  before insert or update on public.produksi_setengah
  for each row execute function fun.jaga_stok_setengah_rejeck();

-- Penyesuaian minus tidak boleh menghapus stok yang sudah dipakai. Pemicu mengulang
-- pemeriksaan setelah kunci barang didapat, bukan hanya mengandalkan pemeriksaan di RPC.
create or replace function fun.jaga_stok_penyesuaian_rejeck() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_sisa numeric;
begin
  select t.nama into v_nama
    from public.template t
   where t.id = new.template_id
   for update;
  if not found then
    return new;
  end if;

  select v.stok into v_sisa
    from public.v_barang_jadi v
   where v.template_id = new.template_id;
  if tg_op = 'UPDATE' and old.template_id = new.template_id then
    v_sisa := v_sisa + old.jumlah;
  end if;

  if coalesce(v_sisa, 0) + new.jumlah < 0 then
    raise exception 'Stok "%" tinggal %, penyesuaian % akan membuatnya minus.',
      v_nama, fun.angka_id(coalesce(v_sisa, 0)), fun.angka_id(new.jumlah::numeric)
      using hint = 'Kurangi angka penyesuaiannya.';
  end if;
  return new;
end;
$$;

revoke all on function fun.jaga_stok_penyesuaian_rejeck() from public, anon;
create trigger penyesuaian_stok_barang_jaga_stok_rejeck
  before insert or update on public.penyesuaian_stok_barang
  for each row execute function fun.jaga_stok_penyesuaian_rejeck();

create or replace function public.catat_rejeck_stok(
  p_template_id uuid,
  p_jumlah numeric,
  p_tanggal date default current_date,
  p_alasan text default ''
)
returns public.rejeck_stok
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_barang record;
  v_jumlah numeric;
  v_stok numeric;
  v_harga numeric;
  v_hasil public.rejeck_stok;
begin
  if v_uid is null then
    raise exception 'Catatan rejeck butuh akun yang login.';
  end if;
  if p_jumlah is null or p_jumlah::text in ('NaN', 'Infinity', '-Infinity') or p_jumlah <= 0 then
    raise exception 'Jumlah barang rejeck harus lebih dari nol.';
  end if;

  v_jumlah := round(p_jumlah, 3);
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang terlalu kecil. Minimal 0,001 buah.';
  end if;

  select t.id, t.nama, t.jenis, t.pemilik
    into v_barang
    from public.template t
   where t.id = p_template_id
     and t.pemilik = v_uid
   for update;
  if not found then
    raise exception 'Barang tidak ditemukan di stok gudang.';
  end if;

  if v_barang.jenis = 'jadi' then
    if v_jumlah <> trunc(v_jumlah) then
      raise exception 'Jumlah barang jadi rejeck harus angka utuh.';
    end if;
  elsif v_barang.jenis not in ('setengah', 'setengah2', 'setengah3') then
    raise exception 'Jenis barang ini tidak bisa dicatat sebagai rejeck.';
  end if;

  select coalesce(v.stok, 0) into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_barang.id;
  if v_stok < v_jumlah then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mencatat rejeck % buah.',
      v_barang.nama, fun.angka_id(v_stok), fun.angka_id(v_jumlah)
      using hint = 'Kurangi jumlah rejeck atau tambah stok barangnya dulu.';
  end if;

  -- Gunakan rata-rata HPP yang sama dengan barang yang keluar lewat Data Pengiriman.
  select round(sum(p.hpp_total) / nullif(sum(p.jumlah), 0), 2)
    into v_harga
    from public.produksi p
   where p.template_id = v_barang.id
     and p.pemilik = v_barang.pemilik;

  insert into public.rejeck_stok
    (pemilik, template_id, template_nama, template_jenis, tanggal, jumlah, harga, alasan, pencatat_id)
  values
    (v_barang.pemilik, v_barang.id, v_barang.nama,
     case when v_barang.jenis = 'jadi' then 'jadi' else 'setengah' end,
     coalesce(p_tanggal, current_date), v_jumlah, coalesce(v_harga, 0),
     trim(coalesce(p_alasan, '')), v_uid)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

create or replace function public.ubah_rejeck_stok(
  p_id uuid,
  p_jumlah numeric default null,
  p_tanggal date default null,
  p_alasan text default null
)
returns public.rejeck_stok
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.rejeck_stok;
  v_stok numeric;
  v_jumlah numeric;
  v_hasil public.rejeck_stok;
begin
  if v_uid is null then
    raise exception 'Mengubah catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama
    from public.rejeck_stok r
   where r.id = p_id
     and (r.pemilik = v_uid or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Catatan rejeck barang tidak ditemukan.';
  end if;

  perform 1
    from public.template t
   where t.id = v_lama.template_id
   for update;
  if not found then
    raise exception 'Barang dari catatan rejeck ini sudah tidak ada di template.';
  end if;

  v_jumlah := coalesce(round(p_jumlah, 3), v_lama.jumlah);
  if p_jumlah is not null and
     (p_jumlah::text in ('NaN', 'Infinity', '-Infinity') or p_jumlah <= 0) then
    raise exception 'Jumlah barang rejeck harus lebih dari nol.';
  end if;
  if v_lama.template_jenis = 'jadi' and v_jumlah <> trunc(v_jumlah) then
    raise exception 'Jumlah barang jadi rejeck harus angka utuh.';
  end if;

  select coalesce(v.stok, 0) into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;
  v_stok := v_stok + v_lama.jumlah;
  if v_stok < v_jumlah then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mencatat rejeck % buah.',
      v_lama.template_nama, fun.angka_id(v_stok), fun.angka_id(v_jumlah)
      using hint = 'Kurangi jumlah rejeck atau tambah stok barangnya dulu.';
  end if;

  update public.rejeck_stok
     set jumlah = v_jumlah,
         tanggal = coalesce(p_tanggal, tanggal),
         alasan = coalesce(trim(p_alasan), alasan),
         diubah_oleh = v_uid
   where id = p_id
  returning * into v_hasil;
  return v_hasil;
end;
$$;

create or replace function public.hapus_rejeck_stok(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.rejeck_stok;
begin
  if v_uid is null then
    raise exception 'Menghapus catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama
    from public.rejeck_stok r
   where r.id = p_id
     and (r.pemilik = v_uid or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Catatan rejeck barang tidak ditemukan.';
  end if;

  perform 1 from public.template t where t.id = v_lama.template_id for update;
  delete from public.rejeck_stok where id = p_id;
end;
$$;

revoke all on function public.catat_rejeck_stok(uuid, numeric, date, text) from public, anon;
grant execute on function public.catat_rejeck_stok(uuid, numeric, date, text) to authenticated;
revoke all on function public.ubah_rejeck_stok(uuid, numeric, date, text) from public, anon;
grant execute on function public.ubah_rejeck_stok(uuid, numeric, date, text) to authenticated;
revoke all on function public.hapus_rejeck_stok(uuid) from public, anon;
grant execute on function public.hapus_rejeck_stok(uuid) to authenticated;

notify pgrst, 'reload schema';
