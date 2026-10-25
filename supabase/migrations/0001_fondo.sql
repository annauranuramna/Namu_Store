-- Namu Store - fondo stok & mutasi
-- Semua saldo diturunkan dari tabel `mutasi`; tidak ada kolom jumlah yang diedit langsung.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists fun;

create type public.peran as enum ('admin', 'staff');
create type public.mutasi_jenis as enum ('masuk', 'keluar', 'pindah', 'retur_masuk', 'rusak', 'opname');

create table public.gudang (
  id uuid primary key default gen_random_uuid(),
  kode text not null unique,
  nama text not null,
  alamat text not null default '',
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now()
);

create table public.lokasi (
  id uuid primary key default gen_random_uuid(),
  gudang_id uuid not null references public.gudang (id) on delete restrict,
  kode text not null,
  label text not null default '',
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now(),
  unique (gudang_id, kode)
);

create table public.barang (
  id uuid primary key default gen_random_uuid(),
  kode_sku text not null unique,
  nama text not null,
  satuan text not null default 'pcs',
  barcode text unique,
  berat_gram integer check (berat_gram is null or berat_gram >= 0),
  lokasi_default_id uuid references public.lokasi (id) on delete set null,
  catatan text not null default '',
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now(),
  diubah_pada timestamptz not null default now()
);

-- Terpisah dari barang supaya staff tidak bisa membaca harga modal (RLS bekerja per baris).
create table public.barang_harga (
  barang_id uuid primary key references public.barang (id) on delete cascade,
  harga_modal numeric(14, 2) not null default 0 check (harga_modal >= 0),
  diubah_pada timestamptz not null default now(),
  diubah_oleh uuid references auth.users (id) on delete set null
);

create table public.profil (
  id uuid primary key references auth.users (id) on delete cascade,
  nama text not null default '',
  peran public.peran not null default 'staff',
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now()
);

create table public.mutasi (
  id uuid primary key default gen_random_uuid(),
  dibuat_pada timestamptz not null default now(),
  gudang_id uuid not null references public.gudang (id) on delete restrict,
  barang_id uuid not null references public.barang (id) on delete restrict,
  jenis public.mutasi_jenis not null,
  jumlah numeric(14, 3) not null check (jumlah > 0),
  dari_lokasi_id uuid references public.lokasi (id) on delete restrict,
  ke_lokasi_id uuid references public.lokasi (id) on delete restrict,
  alasan text not null default '',
  referensi text not null default '',
  pembuat_id uuid not null references public.profil (id) on delete restrict,
  balikan_terhadap uuid references public.mutasi (id) on delete restrict
);

create unique index mutasi_sudah_dibalikan on public.mutasi (balikan_terhadap);
create index mutasi_barang_waktu on public.mutasi (barang_id, gudang_id, dibuat_pada desc);
create index mutasi_waktu on public.mutasi (dibuat_pada desc);
create index mutasi_lokasi on public.mutasi (ke_lokasi_id, dari_lokasi_id);
create index lokasi_gudang on public.lokasi (gudang_id);

-- Satu baris mutasi bisa menghasilkan dua efek (pindah punya sisi keluar dan masuk).
-- Semua saldo diturunkan dari view ini supaya aturannya cuma tertulis satu kali.
create view fun.mutasi_efek with (security_invoker = on) as
  select m.id as mutasi_id, m.dibuat_pada, m.gudang_id, m.barang_id, m.jenis,
         m.referensi, m.alasan, m.pembuat_id, m.balikan_terhadap,
         m.ke_lokasi_id as lokasi_id, m.jumlah as delta
    from public.mutasi m
   where m.ke_lokasi_id is not null
  union all
  select m.id, m.dibuat_pada, m.gudang_id, m.barang_id, m.jenis,
         m.referensi, m.alasan, m.pembuat_id, m.balikan_terhadap,
         m.dari_lokasi_id, -m.jumlah
    from public.mutasi m
   where m.dari_lokasi_id is not null;

create view public.v_stok_lokasi with (security_invoker = on) as
  select e.gudang_id, e.lokasi_id, e.barang_id,
         coalesce(sum(e.delta), 0)::numeric(14, 3) as jumlah
    from fun.mutasi_efek e
   group by e.gudang_id, e.lokasi_id, e.barang_id;

create view public.v_stok_gudang with (security_invoker = on) as
  select e.gudang_id, e.barang_id,
         coalesce(sum(e.delta), 0)::numeric(14, 3) as jumlah
    from fun.mutasi_efek e
   group by e.gudang_id, e.barang_id;

create view public.v_stok_barang with (security_invoker = on) as
  select e.barang_id,
         coalesce(sum(e.delta), 0)::numeric(14, 3) as jumlah
    from fun.mutasi_efek e
   group by e.barang_id;

-- === fungsi bantu peran ===

create function fun.peran_saya() returns public.peran
language sql stable security definer set search_path = public, fun as
$$ select p.peran from public.profil p where p.id = auth.uid() and p.aktif $$;

create function fun.adalah_admin() returns boolean
language sql stable security definer set search_path = public, fun as
$$ select coalesce(fun.peran_saya() = 'admin', false) $$;

-- Akun pertama yang mengklaim dirinya jadi admin; sesudah itu staff.
-- Sengaja lewat fungsi yang dipanggil aplikasi, bukan pemicu pada auth.users:
-- Supabase kini membatasi modifications pada schema auth.
create function public.klaim_akun(p_nama text default '') returns public.peran
language plpgsql security definer set search_path = public, fun as
$$
declare
  v_uid uuid := auth.uid();
  v_peran public.peran;
begin
  if v_uid is null then
    raise exception 'Harus login dulu sebelum mengklaim akun';
  end if;

  if exists (select 1 from public.profil p where p.id = v_uid) then
    select p.peran into v_peran from public.profil p where p.id = v_uid;
    return v_peran;
  end if;

  v_peran := case
    when not exists (select 1 from public.profil where peran = 'admin') then 'admin'
    else 'staff'
  end;

  insert into public.profil (id, nama, peran)
  values (v_uid, nullif(trim(p_nama), ''), v_peran);

  return v_peran;
end
$$;

-- === aturan mutasi ===

create function fun.mutasi_valid() returns trigger
language plpgsql set search_path = public, fun as
$$
begin
  if new.jenis in ('masuk', 'retur_masuk') then
    if new.dari_lokasi_id is not null or new.ke_lokasi_id is null then
      raise exception 'Mutasi % wajib mengisi rak tujuan dan tidak boleh punya rak asal', new.jenis
        using hint = 'Pilih rak tempat barang diletakkan.';
    end if;
  elsif new.jenis in ('keluar', 'rusak') then
    if new.dari_lokasi_id is null or new.ke_lokasi_id is not null then
      raise exception 'Mutasi % wajib mengambil dari rak dan tidak boleh punya rak tujuan', new.jenis
        using hint = 'Pilih rak tempat barang diambil.';
    end if;
  elsif new.jenis = 'pindah' then
    if new.dari_lokasi_id is null or new.ke_lokasi_id is null then
      raise exception 'Mutasi pindah wajib punya rak asal dan rak tujuan'
        using hint = 'Pindah antar gudang dibuat sebagai keluar lalu masuk, bukan satu mutasi pindah.';
    elsif new.dari_lokasi_id = new.ke_lokasi_id then
      raise exception 'Rak asal dan rak tujuan tidak boleh sama';
    end if;
  else
    if new.dari_lokasi_id is not null and new.ke_lokasi_id is not null then
      raise exception 'Opname hanya satu arah: tambah bila fisik lebih banyak, kurangi bila lebih sedikit';
    elsif new.dari_lokasi_id is null and new.ke_lokasi_id is null then
      raise exception 'Opname wajib menyebut rak yang dihitung';
    end if;
  end if;

  if not exists (select 1 from public.gudang g where g.id = new.gudang_id and g.aktif) then
    raise exception 'Gudang tidak aktif atau tidak ada';
  end if;

  if not exists (select 1 from public.barang b where b.id = new.barang_id and b.aktif) then
    raise exception 'Barang tidak aktif atau tidak ada';
  end if;

  if new.dari_lokasi_id is not null and not exists (
    select 1 from public.lokasi l
     where l.id = new.dari_lokasi_id and l.gudang_id = new.gudang_id and l.aktif
  ) then
    raise exception 'Rak asal tidak berada di gudang ini atau tidak aktif';
  end if;

  if new.ke_lokasi_id is not null and not exists (
    select 1 from public.lokasi l
     where l.id = new.ke_lokasi_id and l.gudang_id = new.gudang_id and l.aktif
  ) then
    raise exception 'Rak tujuan tidak berada di gudang ini atau tidak aktif';
  end if;

  return new;
end
$$;

create trigger a00_mutasi_valid before insert on public.mutasi
for each row execute function fun.mutasi_valid();

-- Saldo tidak pernah boleh jadi minus: penjaga anti-oversell di tingkat database.
create function fun.stok_cukup() returns trigger
language plpgsql set search_path = public, fun as
$$
declare
  ada numeric;
  barang_nama text;
  rak_kode text;
begin
  if new.dari_lokasi_id is null then
    return new;
  end if;

  select coalesce(sum(e.delta), 0) into ada
    from fun.mutasi_efek e
   where e.lokasi_id = new.dari_lokasi_id and e.barang_id = new.barang_id;

  if ada < new.jumlah then
    select b.nama into barang_nama from public.barang b where b.id = new.barang_id;
    select l.kode into rak_kode from public.lokasi l where l.id = new.dari_lokasi_id;
    raise exception 'Stok "%" di rak % tinggal %, tidak cukup untuk % %',
      barang_nama, rak_kode, ada, new.jenis, new.jumlah
      using hint = 'Kalau stok fisiknya memang masih ada, jalankan opname dulu untuk rak itu.';
  end if;

  return new;
end
$$;

create trigger a10_stok_cukup before insert on public.mutasi
for each row execute function fun.stok_cukup();

create function fun.barang_diubah() returns trigger
language plpgsql set search_path = public, fun as
$$
begin
  new.diubah_pada := now();
  return new;
end
$$;

create trigger barang_diubah before update on public.barang
for each row execute function fun.barang_diubah();

-- === membatalkan = menambah baris pembalik, bukan menghapus ===

create function public.batalkan_mutasi(p_mutasi uuid, p_alasan text default 'pembatalan')
returns uuid
language plpgsql security definer set search_path = public, fun as
$$
declare
  o public.mutasi;
  v_jenis public.mutasi_jenis;
  v_dari uuid;
  v_ke uuid;
  v_baru uuid;
begin
  select * into o from public.mutasi where id = p_mutasi;
  if not found then
    raise exception 'Mutasi % tidak ditemukan', p_mutasi;
  end if;

  if o.balikan_terhadap is not null then
    raise exception 'Mutasi ini sendiri sudah merupakan pembatalan';
  end if;

  if exists (select 1 from public.mutasi m where m.balikan_terhadap = p_mutasi) then
    raise exception 'Mutasi ini sudah dibatalkan sebelumnya';
  end if;

  -- Staff boleh membatalkan kesalahannya sendiri selama 24 jam; selain itu butuh admin.
  if not fun.adalah_admin() then
    if o.pembuat_id is distinct from auth.uid() then
      raise exception 'Hanya admin yang bisa membatalkan mutasi buatan orang lain'
        using hint = 'Staff bisa membatalkan mutasinya sendiri dalam 24 jam.';
    end if;
    if o.dibuat_pada < now() - interval '24 hours' then
      raise exception 'Mutasi lebih dari 24 jam hanya bisa dibatalkan oleh admin';
    end if;
  end if;

  if o.jenis in ('masuk', 'retur_masuk') then
    v_jenis := 'keluar'; v_dari := o.ke_lokasi_id; v_ke := null;
  elsif o.jenis in ('keluar', 'rusak') then
    v_jenis := 'masuk'; v_dari := null; v_ke := o.dari_lokasi_id;
  elsif o.jenis = 'pindah' then
    v_jenis := 'pindah'; v_dari := o.ke_lokasi_id; v_ke := o.dari_lokasi_id;
  else
    if o.ke_lokasi_id is not null then
      v_jenis := 'keluar'; v_dari := o.ke_lokasi_id; v_ke := null;
    else
      v_jenis := 'masuk'; v_dari := null; v_ke := o.dari_lokasi_id;
    end if;
  end if;

  insert into public.mutasi (
    gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id,
    alasan, referensi, pembuat_id, balikan_terhadap
  ) values (
    o.gudang_id, o.barang_id, v_jenis, o.jumlah, v_dari, v_ke,
    p_alasan, o.referensi, auth.uid(), p_mutasi
  ) returning id into v_baru;

  return v_baru;
end
$$;

-- === hak akses + RLS ===

grant usage on schema public, fun to authenticated;

revoke all on schema public from anon;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all tables in schema fun from anon, authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema fun to authenticated;

alter table public.gudang enable row level security;
alter table public.lokasi enable row level security;
alter table public.barang enable row level security;
alter table public.barang_harga enable row level security;
alter table public.profil enable row level security;
alter table public.mutasi enable row level security;

create policy baca_gudang on public.gudang for select to authenticated using (true);
create policy tambah_gudang on public.gudang for insert to authenticated with check (fun.adalah_admin());
create policy ubah_gudang on public.gudang for update to authenticated using (fun.adalah_admin());
create policy hapus_gudang on public.gudang for delete to authenticated using (fun.adalah_admin());

create policy baca_lokasi on public.lokasi for select to authenticated using (true);
create policy tambah_lokasi on public.lokasi for insert to authenticated with check (fun.adalah_admin());
create policy ubah_lokasi on public.lokasi for update to authenticated using (fun.adalah_admin());
create policy hapus_lokasi on public.lokasi for delete to authenticated using (fun.adalah_admin());

create policy baca_barang on public.barang for select to authenticated using (true);
create policy tambah_barang on public.barang for insert to authenticated with check (true);
create policy ubah_barang on public.barang for update to authenticated using (fun.adalah_admin());
create policy hapus_barang on public.barang for delete to authenticated using (fun.adalah_admin());

create policy baca_harga on public.barang_harga for select to authenticated using (fun.adalah_admin());
create policy tambah_harga on public.barang_harga for insert to authenticated with check (fun.adalah_admin());
create policy ubah_harga on public.barang_harga for update to authenticated using (fun.adalah_admin());
create policy hapus_harga on public.barang_harga for delete to authenticated using (fun.adalah_admin());

create policy baca_profil on public.profil for select to authenticated using (true);
create policy ubah_profil on public.profil for update to authenticated using (fun.adalah_admin());

create policy baca_mutasi on public.mutasi for select to authenticated using (true);

-- Staff hanya bisa mencatat atas nama dirinya sendiri. Sengaja tidak ada policy update dan
-- delete pada mutasi: riwayat tidak bisa diubah atau dihapus siapa pun, termasuk admin.
create policy catat_mutasi on public.mutasi for insert to authenticated
  with check (pembuat_id = auth.uid() and fun.peran_saya() is not null);

revoke all on function public.batalkan_mutasi(uuid, text) from public, anon;
revoke all on function public.klaim_akun(text) from public, anon;
revoke all on function fun.adalah_admin(), fun.peran_saya() from public, anon;
grant execute on function public.batalkan_mutasi(uuid, text) to authenticated;
grant execute on function public.klaim_akun(text) to authenticated;
grant execute on function fun.adalah_admin(), fun.peran_saya() to authenticated;
