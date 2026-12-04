create table public.biaya_operasional (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  jenis text not null check (jenis in (
    'gaji_karyawan', 'listrik', 'kuota_wifi', 'marketing_iklan', 'infaq_sedekah',
    'kendaraan', 'mesin_cetak', 'ongkir_bongkar', 'gaji_borongan',
    'uang_jalan_luar_kota', 'bangunan', 'admin_bank', 'lainnya', 'alat_produksi',
    'sewa', 'internet', 'transportasi'
  )),
  keterangan text not null default '' check (char_length(btrim(keterangan)) <= 200),
  tanggal date not null default current_date,
  nilai numeric(14, 2) not null check (nilai > 0),
  dibuat_pada timestamptz not null default now(),
  constraint biaya_operasional_keterangan_wajib check (
    jenis not in ('lainnya', 'gaji_karyawan', 'alat_produksi') or btrim(keterangan) <> ''
  )
);

create index biaya_operasional_tanggal_idx on public.biaya_operasional (tanggal, jenis);
create index biaya_operasional_pemilik_idx on public.biaya_operasional (pemilik);

grant select on public.biaya_operasional to authenticated;
revoke all on public.biaya_operasional from public, anon;

alter table public.biaya_operasional enable row level security;

create policy baca_biaya_operasional on public.biaya_operasional for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

create trigger jaga_pemilik before insert or update or delete on public.biaya_operasional
  for each row execute function fun.jaga_pemilik();

create trigger jaga_akun_aktif before insert or update or delete on public.biaya_operasional
  for each row execute function fun.jaga_akun_aktif();

create or replace function public.catat_biaya_operasional(
  p_jenis text,
  p_keterangan text default '',
  p_tanggal date default current_date,
  p_nilai numeric default 0
)
returns public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_keterangan text := btrim(coalesce(p_keterangan, ''));
  v_nilai numeric := round(coalesce(p_nilai, 0), 2);
  v_hasil public.biaya_operasional;
begin
  if v_uid is null or fun.peran_saya() is null then
    raise exception 'Mencatat biaya operasional butuh akun aktif yang login.';
  end if;
  if p_jenis not in (
    'gaji_karyawan', 'listrik', 'kuota_wifi', 'marketing_iklan', 'infaq_sedekah',
    'kendaraan', 'mesin_cetak', 'ongkir_bongkar', 'gaji_borongan',
    'uang_jalan_luar_kota', 'bangunan', 'admin_bank', 'lainnya', 'alat_produksi',
    'sewa', 'internet', 'transportasi'
  ) then
    raise exception 'Jenis biaya operasional tidak dikenal.';
  end if;
  if char_length(v_keterangan) > 200 then
    raise exception 'Keterangan biaya maksimal 200 karakter.';
  end if;
  if p_jenis = 'lainnya' and v_keterangan = '' then
    raise exception 'Isi keterangan untuk jenis biaya Lainnya.';
  end if;
  if p_jenis in ('gaji_karyawan', 'alat_produksi') and v_keterangan = '' then
    raise exception 'Nama atau keterangan wajib diisi untuk jenis biaya ini.';
  end if;
  if v_nilai <= 0 or v_nilai = 'NaN'::numeric then
    raise exception 'Nominal biaya harus lebih dari nol.';
  end if;

  insert into public.biaya_operasional (pemilik, jenis, keterangan, tanggal, nilai)
  values (v_uid, p_jenis, v_keterangan, coalesce(p_tanggal, current_date), v_nilai)
  returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.catat_biaya_operasional(text, text, date, numeric) from public, anon;
grant execute on function public.catat_biaya_operasional(text, text, date, numeric) to authenticated;

notify pgrst, 'reload schema';
