create table public.karyawan (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  nama text not null check (char_length(btrim(nama)) between 1 and 200),
  jenis text not null default 'bulanan' check (jenis in ('bulanan', 'borongan')),
  gaji_bulanan numeric(16, 2),
  hari_kerja_terjadwal int,
  dibuat_pada timestamptz not null default now(),
  constraint karyawan_rincian_gaji_valid check (
    (
      jenis = 'bulanan'
      and (
        (gaji_bulanan is null and hari_kerja_terjadwal is null)
        or (
          gaji_bulanan is not null
          and gaji_bulanan > 0
          and hari_kerja_terjadwal is not null
          and hari_kerja_terjadwal > 0
        )
      )
    )
    or (
      jenis = 'borongan'
      and gaji_bulanan is null
      and hari_kerja_terjadwal is null
    )
  )
);

create unique index karyawan_pemilik_nama_uidx
  on public.karyawan (pemilik, (lower(btrim(nama))));
create index karyawan_pemilik_jenis_nama_idx
  on public.karyawan (pemilik, jenis, nama);

insert into public.karyawan (pemilik, nama)
select distinct on (pemilik, lower(btrim(nama))) pemilik, btrim(nama)
from (
  select pemilik, nama from public.absensi_karyawan
  union all
  select pemilik, keterangan as nama
  from public.biaya_operasional
  where jenis = 'gaji_karyawan'
) nama_lama
where btrim(nama) <> ''
order by pemilik, lower(btrim(nama)), btrim(nama)
on conflict do nothing;

grant select on public.karyawan to authenticated;
revoke all on public.karyawan from public, anon;

alter table public.karyawan enable row level security;

create policy baca_karyawan on public.karyawan for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());

create trigger jaga_pemilik before insert or update or delete on public.karyawan
  for each row execute function fun.jaga_pemilik();

create trigger jaga_akun_aktif before insert or update or delete on public.karyawan
  for each row execute function fun.jaga_akun_aktif();

create or replace function public.simpan_karyawan(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric,
  p_hari_kerja_terjadwal int
)
returns public.karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text := btrim(coalesce(p_nama, ''));
  v_lama public.karyawan;
  v_hasil public.karyawan;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan karyawan butuh akun aktif yang login.';
  end if;
  if v_nama = '' or char_length(v_nama) > 200 then
    raise exception 'Nama karyawan harus diisi dan maksimal 200 karakter.';
  end if;
  if p_jenis not in ('bulanan', 'borongan') then
    raise exception 'Jenis pembayaran karyawan tidak dikenal.';
  end if;
  if p_jenis = 'bulanan' and (
    p_gaji_bulanan is null
    or p_gaji_bulanan <= 0
    or p_gaji_bulanan = 'NaN'::numeric
    or p_gaji_bulanan > 999999999999.99
    or p_hari_kerja_terjadwal is null
    or p_hari_kerja_terjadwal <= 0
  ) then
    raise exception 'Gaji bulanan dan hari kerja terjadwal harus lebih dari nol.';
  end if;
  if p_jenis = 'borongan' and (p_gaji_bulanan is not null or p_hari_kerja_terjadwal is not null) then
    raise exception 'Rincian gaji bulanan tidak berlaku untuk karyawan borongan.';
  end if;

  if p_id is null then
    insert into public.karyawan (pemilik, nama, jenis, gaji_bulanan, hari_kerja_terjadwal)
    values (
      auth.uid(),
      v_nama,
      p_jenis,
      case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
      case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end
    )
    returning * into v_hasil;
    return v_hasil;
  end if;

  select * into v_lama
    from public.karyawan
   where id = p_id and pemilik = auth.uid()
   for update;
  if not found then
    raise exception 'Karyawan tidak ditemukan pada akun ini.';
  end if;

  if lower(btrim(v_lama.nama)) <> lower(v_nama) then
    update public.absensi_karyawan
       set nama = v_nama
     where pemilik = auth.uid()
       and lower(btrim(nama)) = lower(btrim(v_lama.nama));
    update public.biaya_operasional
       set keterangan = v_nama
     where pemilik = auth.uid()
       and jenis = 'gaji_karyawan'
       and lower(btrim(keterangan)) = lower(btrim(v_lama.nama));
  end if;

  update public.karyawan
     set nama = v_nama,
         jenis = p_jenis,
         gaji_bulanan = case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
         hari_kerja_terjadwal = case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end
   where id = p_id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_karyawan(uuid, text, text, numeric, int) from public, anon;
grant execute on function public.simpan_karyawan(uuid, text, text, numeric, int) to authenticated;

create or replace function public.catat_gaji_karyawan_dengan_absensi_banyak(
  p_tanggal date,
  p_periode_mulai date,
  p_periode_selesai date,
  p_baris jsonb
)
returns setof public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_karyawan public.karyawan;
  v_ids uuid[] := array[]::uuid[];
  v_baris jsonb := '[]'::jsonb;
  v_jumlah int := 0;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat gaji karyawan butuh akun aktif yang login.';
  end if;
  if p_baris is null or jsonb_typeof(p_baris) is distinct from 'array' or jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan bulanan.';
  end if;

  for v_item in select value from jsonb_array_elements(p_baris)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Baris gaji % tidak terbaca.', v_jumlah;
    end if;
    begin
      v_id := nullif(v_item ->> 'karyawan_id', '')::uuid;
    exception when invalid_text_representation then
      raise exception 'Karyawan pada baris % tidak dikenal.', v_jumlah;
    end;
    if v_id is null then
      raise exception 'Pilih karyawan pada baris %.', v_jumlah;
    end if;
    if v_id = any(v_ids) then
      raise exception 'Karyawan yang sama dipilih lebih dari sekali.';
    end if;
    v_ids := array_append(v_ids, v_id);

    select * into v_karyawan
      from public.karyawan
     where id = v_id and pemilik = auth.uid();
    if not found or v_karyawan.jenis <> 'bulanan'
      or v_karyawan.gaji_bulanan is null or v_karyawan.hari_kerja_terjadwal is null then
      raise exception 'Pilih karyawan bulanan dengan rincian gaji yang sudah diatur.';
    end if;
    v_baris := v_baris || jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama,
      'gaji_pokok', v_karyawan.gaji_bulanan,
      'hari_kerja_terjadwal', v_karyawan.hari_kerja_terjadwal
    ));
  end loop;

  return query
    select * from public.catat_gaji_operasional_dengan_absensi_banyak(
      p_tanggal, p_periode_mulai, p_periode_selesai, v_baris
    );
end;
$$;

revoke all on function public.catat_gaji_karyawan_dengan_absensi_banyak(date, date, date, jsonb)
  from public, anon;
grant execute on function public.catat_gaji_karyawan_dengan_absensi_banyak(date, date, date, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
