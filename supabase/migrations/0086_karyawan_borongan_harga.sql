-- 0086: Harga per jenis barang untuk karyawan Borongan.
create table public.karyawan_borongan_harga (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  karyawan_id uuid not null references public.karyawan (id) on delete cascade,
  nama_barang text not null check (char_length(btrim(nama_barang)) between 1 and 200),
  harga numeric(14, 2) not null check (harga > 0 and harga <= 999999999999.99),
  dibuat_pada timestamptz not null default now()
);

create index karyawan_borongan_harga_pemilik_karyawan_idx
  on public.karyawan_borongan_harga (pemilik, karyawan_id);

grant select on public.karyawan_borongan_harga to authenticated;
revoke all on public.karyawan_borongan_harga from public, anon;

alter table public.karyawan_borongan_harga enable row level security;

create policy baca_karyawan_borongan_harga on public.karyawan_borongan_harga for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());

create trigger jaga_pemilik before insert or update or delete on public.karyawan_borongan_harga
  for each row execute function fun.jaga_pemilik();

create trigger jaga_akun_aktif before insert or update or delete on public.karyawan_borongan_harga
  for each row execute function fun.jaga_akun_aktif();

create or replace function public.simpan_karyawan_borongan_harga(
  p_karyawan_id uuid,
  p_nama_barang text,
  p_harga numeric
)
returns public.karyawan_borongan_harga
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text := btrim(coalesce(p_nama_barang, ''));
  v_hasil public.karyawan_borongan_harga;
  v_karyawan public.karyawan;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan harga borongan butuh akun aktif yang login.';
  end if;
  if v_nama = '' or char_length(v_nama) > 200 then
    raise exception 'Nama barang harus diisi dan maksimal 200 karakter.';
  end if;
  if p_harga is null or p_harga <= 0 or p_harga > 999999999999.99 then
    raise exception 'Harga per barang harus lebih dari nol.';
  end if;
  select * into v_karyawan
    from public.karyawan
   where id = p_karyawan_id and pemilik = auth.uid() and jenis = 'borongan';
  if not found then
    raise exception 'Karyawan borongan tidak ditemukan pada akun ini.';
  end if;

  insert into public.karyawan_borongan_harga (pemilik, karyawan_id, nama_barang, harga)
  values (auth.uid(), p_karyawan_id, v_nama, p_harga)
  returning * into v_hasil;
  return v_hasil;
end;
$$;

create or replace function public.hapus_karyawan_borongan_harga(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menghapus harga borongan butuh akun aktif yang login.';
  end if;
  delete from public.karyawan_borongan_harga
   where id = p_id and pemilik = auth.uid();
  if not found then
    raise exception 'Harga borongan tidak ditemukan pada akun ini.';
  end if;
end;
$$;

revoke all on function public.simpan_karyawan_borongan_harga(uuid, text, numeric) from public, anon;
grant execute on function public.simpan_karyawan_borongan_harga(uuid, text, numeric) to authenticated;

revoke all on function public.hapus_karyawan_borongan_harga(uuid) from public, anon;
grant execute on function public.hapus_karyawan_borongan_harga(uuid) to authenticated;

notify pgrst, 'reload schema';
