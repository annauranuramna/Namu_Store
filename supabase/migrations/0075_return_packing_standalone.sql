-- Return kemasan (packing) mandiri: catat pengembalian dus/box dsb. dari pembeli,
-- dibagi menjadi Baik (masuk stok packing), Rusak (menunggu perbaikan), dan
-- Buang (cost reject). Tidak terkait dengan pengiriman barang tertentu.

create table public.return_packing (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default current_date,
  packing_id uuid not null references public.packing (id) on delete restrict,
  packing_nama text not null,
  satuan text not null default '',
  harga numeric(14, 2) not null default 0 check (harga >= 0),
  jumlah int not null check (jumlah > 0),
  baik int not null default 0 check (baik >= 0),
  rusak int not null default 0 check (rusak >= 0),
  buang int not null default 0 check (buang >= 0),
  rugi numeric(14, 2) not null default 0 check (rugi >= 0),
  catatan text not null default '',
  pencatat_id uuid not null,
  pemilik uuid not null,
  dibuat_pada timestamptz not null default now(),
  constraint return_packing_total check (baik + rusak + buang = jumlah)
);

create index return_packing_packing_idx on public.return_packing (packing_id);
create index return_packing_pemilik_idx on public.return_packing (pemilik, tanggal desc);

grant select, insert, update, delete on public.return_packing to authenticated;

alter table public.return_packing enable row level security;

create policy baca_return_packing on public.return_packing
  for select to authenticated using (pemilik = auth.uid());
create policy tambah_return_packing on public.return_packing
  for insert to authenticated with check (pemilik = auth.uid());
create policy ubah_return_packing on public.return_packing
  for update to authenticated using (pemilik = auth.uid()) with check (pemilik = auth.uid());
create policy hapus_return_packing on public.return_packing
  for delete to authenticated using (pemilik = auth.uid());

-- Catat return kemasan dengan pembagian Baik/Rusak/Buang. Bagian Baik menambah stok packing.
create or replace function public.catat_return_packing(
  p_packing_id uuid,
  p_baik int default 0,
  p_rusak int default 0,
  p_buang int default 0,
  p_tanggal date default current_date,
  p_catatan text default ''
) returns public.return_packing
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_packing record;
  v_total int;
  v_hasil public.return_packing;
begin
  if v_uid is null then
    raise exception 'Catatan return kemasan butuh akun yang login.';
  end if;
  if coalesce(p_baik, 0) < 0 or coalesce(p_rusak, 0) < 0 or coalesce(p_buang, 0) < 0 then
    raise exception 'Jumlah Baik, Rusak, dan Buang tidak boleh minus.';
  end if;
  v_total := coalesce(p_baik, 0) + coalesce(p_rusak, 0) + coalesce(p_buang, 0);
  if v_total <= 0 then
    raise exception 'Tulis dulu jumlah yang di-return.';
  end if;

  select id, nama, satuan, harga, pemilik
    into v_packing
    from public.packing
   where id = p_packing_id
   for update;
  if not found then
    raise exception 'Kemasan tidak ditemukan di Daftar Bahan Packing.';
  end if;

  if coalesce(p_baik, 0) > 0 then
    update public.packing
       set kuantitas = kuantitas + coalesce(p_baik, 0)
     where id = p_packing_id;
  end if;

  insert into public.return_packing
    (tanggal, packing_id, packing_nama, satuan, harga, jumlah,
     baik, rusak, buang, rugi, catatan, pencatat_id, pemilik)
  values
    (coalesce(p_tanggal, current_date), p_packing_id, v_packing.nama, v_packing.satuan,
     v_packing.harga, v_total,
     coalesce(p_baik, 0), coalesce(p_rusak, 0), coalesce(p_buang, 0),
     round(coalesce(p_buang, 0) * v_packing.harga, 2),
     trim(coalesce(p_catatan, '')), v_uid, v_uid)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_return_packing(uuid, int, int, int, date, text) from public, anon;
grant execute on function public.catat_return_packing(uuid, int, int, int, date, text) to authenticated;

-- Hapus catatan return kemasan: stok packing yang masuk (Baik) keluar lagi.
create or replace function public.hapus_return_packing(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.return_packing;
  v_stok numeric;
begin
  select * into v_row from public.return_packing where id = p_id and pemilik = auth.uid() for update;
  if not found then
    raise exception 'Catatan return kemasan tidak ditemukan.';
  end if;

  if coalesce(v_row.baik, 0) > 0 then
    select kuantitas into v_stok from public.packing where id = v_row.packing_id for update;
    if v_stok is null then
      raise exception 'Kemasan sudah tidak ada di daftar.';
    end if;
    if v_stok - v_row.baik < 0 then
      raise exception 'Stok kemasan "%s" tinggal %s, bagian Baik %s sudah dipakai. Tambahkan stoknya dulu sebelum menghapus catatan.',
        v_row.packing_nama, v_stok, v_row.baik;
    end if;
    update public.packing set kuantitas = kuantitas - v_row.baik where id = v_row.packing_id;
  end if;

  delete from public.return_packing where id = p_id;
end;
$$;

revoke all on function public.hapus_return_packing(uuid) from public, anon;
grant execute on function public.hapus_return_packing(uuid) to authenticated;

notify pgrst, 'reload schema';
