-- 0089: Karyawan campuran boleh punya gaji harian dan harga borongan per barang.
-- Constraint lama hanya mengizinkan bulanan, borongan, dan harian.

alter table public.karyawan
  drop constraint if exists karyawan_rincian_gaji_valid;

alter table public.karyawan
  add constraint karyawan_rincian_gaji_valid check (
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
      jenis in ('borongan', 'harian', 'campuran')
      and gaji_bulanan is null
      and hari_kerja_terjadwal is null
    )
  );

-- Harga borongan per barang juga berlaku untuk karyawan campuran.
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
   where id = p_karyawan_id
     and pemilik = auth.uid()
     and jenis in ('borongan', 'campuran');
  if not found then
    raise exception 'Karyawan borongan atau campuran tidak ditemukan pada akun ini.';
  end if;

  insert into public.karyawan_borongan_harga (pemilik, karyawan_id, nama_barang, harga)
  values (auth.uid(), p_karyawan_id, v_nama, p_harga)
  returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_karyawan_borongan_harga(uuid, text, numeric) from public, anon;
grant execute on function public.simpan_karyawan_borongan_harga(uuid, text, numeric) to authenticated;

notify pgrst, 'reload schema';
