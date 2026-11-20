-- 0038_penyesuaian_stok_barang_jadi.sql
-- Penyesuaian stok (stock opname) untuk barang jadi dan barang setengah jadi.
--
-- Stok barang di v_barang_jadi selalu diturunkan dari catatan: produksi + barang masuk
-- - kiriman - pemakaian komponen. Karena itu penyesuaian SO disimpan sebagai catatan
-- sendiri, bukan dengan menimpa angka stok:
--
--   * `penyesuaian_stok_barang` menyimpan satu baris per penyesuaian: tanggal, jumlah
--     bertanda (positif menambah, negatif mengurangi), harga per satuan, dan nilai
--     rupiahnya (jumlah x harga) sehingga nominal SO tercatat per hari;
--   * v_barang_jadi ikut menjumlahkan penyesuaian itu, jadi stok yang dibaca layar
--     langsung berubah tanpa menyentuh catatan produksi/kirim yang sudah lewat;
--   * v_stok_harian memuat penyesuaian pada tanggalnya, jadi laporan harian tetap utuh.
--
-- Tabel `lapisan_bahan` dari 0023 tidak dipakai di sini: tabel itu menyimpan lapisan
-- harga bahan/packing (kolom bahan_id dan pemilik), bukan stok barang jadi.

-- === 1. Catatan penyesuaian ===

create table public.penyesuaian_stok_barang (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  template_id uuid not null references public.template (id) on delete cascade,
  tanggal date not null default current_date,
  jumlah int not null check (jumlah <> 0),
  harga numeric(14, 2) not null check (harga >= 0),
  -- Nominal rupiah SO: negatif kalau stok dikurangi, positif kalau ditambah.
  nilai numeric(14, 2) generated always as (jumlah * harga) stored,
  catatan text not null default '',
  pencatat_id uuid not null default auth.uid() references public.profil (id),
  dibuat_pada timestamptz not null default now()
);

create index penyesuaian_stok_barang_pemilik_idx on public.penyesuaian_stok_barang (pemilik, tanggal);
create index penyesuaian_stok_barang_template_idx on public.penyesuaian_stok_barang (template_id, tanggal);

comment on table public.penyesuaian_stok_barang is
  'Catatan stock opname barang jadi dan setengah jadi. jumlah bertanda, nilai = jumlah x harga.';

grant select, insert, update, delete on public.penyesuaian_stok_barang to authenticated;

alter table public.penyesuaian_stok_barang enable row level security;

create policy baca_penyesuaian_stok_barang on public.penyesuaian_stok_barang
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy tambah_penyesuaian_stok_barang on public.penyesuaian_stok_barang
  for insert to authenticated
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy ubah_penyesuaian_stok_barang on public.penyesuaian_stok_barang
  for update to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));
create policy hapus_penyesuaian_stok_barang on public.penyesuaian_stok_barang
  for delete to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop trigger if exists jaga_pemilik on public.penyesuaian_stok_barang;
create trigger jaga_pemilik before insert or update or delete on public.penyesuaian_stok_barang
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.penyesuaian_stok_barang;
create trigger jaga_akun_aktif before insert or update or delete on public.penyesuaian_stok_barang
  for each row execute function fun.jaga_akun_aktif();

-- === 2. Stok barang jadi ikut menghitung penyesuaian ===
-- Kolom lama dipertahankan persis (urutan dan jenisnya sama); `penyesuaian` ditambahkan
-- di ujung supaya aplikasi yang memilih kolom tertentu tidak berubah.

create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian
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
  ) a on a.template_id = t.id;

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
       coalesce(a.jumlah, 0)::int as penyesuaian
  from (
    select r.tanggal, r.template_id from public.produksi r
    union
    select g.tanggal, b.template_id
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
    union
    select r.tanggal, m.komponen_id
      from public.produksi_setengah m
      join public.produksi r on r.id = m.produksi_id
    union
    select n.tanggal, n.template_id
      from public.penyesuaian_stok_barang n
  ) d
  join public.template t on t.id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     where r.sumber = 'buat'
     group by r.tanggal, r.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     where r.sumber = 'beli'
     group by r.tanggal, r.template_id
  ) m on m.tanggal = d.tanggal and m.template_id = d.template_id
  left join (
    select g.tanggal, b.template_id, sum(b.jumlah) as jumlah
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
     group by g.tanggal, b.template_id
  ) k on k.tanggal = d.tanggal and k.template_id = d.template_id
  left join (
    select r.tanggal, m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
      join public.produksi r on r.id = m.produksi_id
     group by r.tanggal, m.komponen_id
  ) s on s.tanggal = d.tanggal and s.komponen_id = d.template_id
  left join (
    select n.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.tanggal, n.template_id
  ) a on a.tanggal = d.tanggal and a.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

-- === 3. Catat penyesuaian ===
-- Dipanggil dari form Penyesuaian Stok. p_id adalah template_id barang (jadi atau
-- setengah jadi). Stok tidak boleh menjadi minus, sama seperti aturan kirim.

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

  select t.id, t.nama, t.pemilik, t.jenis into v_template
    from public.template t
   where t.id = p_id
     and (t.pemilik = v_uid or fun.adalah_admin());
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

notify pgrst, 'reload schema';
