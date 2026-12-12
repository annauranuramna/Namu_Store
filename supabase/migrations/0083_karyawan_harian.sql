-- 0083: Tambah jenis karyawan 'harian' (gaji per hari) terpisah dari 'borongan'.
-- Harian diperlakukan seperti borongan: tanpa rincian gaji bulanan/tarif lembur,
-- pembayarannya dicatat manual di Biaya Operasional.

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
      jenis in ('borongan', 'harian')
      and gaji_bulanan is null
      and hari_kerja_terjadwal is null
    )
  );

alter table public.karyawan
  drop constraint if exists karyawan_jenis_check;

alter table public.karyawan
  add constraint karyawan_jenis_check check (jenis in ('bulanan', 'borongan', 'harian'));

-- Perbarui simpan_karyawan (dari 0082) agar menerima 'harian'.
create or replace function public.simpan_karyawan(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric default null,
  p_hari_kerja_terjadwal int default null,
  p_nik text default null,
  p_no_rekening text default null,
  p_nama_bank text default null,
  p_atas_nama_rekening text default null,
  p_foto_ktp text default null,
  p_npwp text default null,
  p_bpjs text default null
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
  if p_jenis not in ('bulanan', 'borongan', 'harian') then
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
  if p_jenis in ('borongan', 'harian') and (p_gaji_bulanan is not null or p_hari_kerja_terjadwal is not null) then
    raise exception 'Rincian gaji bulanan tidak berlaku untuk karyawan borongan atau harian.';
  end if;

  if p_id is null then
    insert into public.karyawan (
      pemilik, nama, jenis, gaji_bulanan, hari_kerja_terjadwal,
      nik, no_rekening, nama_bank, atas_nama_rekening, foto_ktp, npwp, bpjs
    )
    values (
      auth.uid(),
      v_nama,
      p_jenis,
      case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
      case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end,
      nullif(btrim(coalesce(p_nik, '')), ''),
      nullif(btrim(coalesce(p_no_rekening, '')), ''),
      nullif(btrim(coalesce(p_nama_bank, '')), ''),
      nullif(btrim(coalesce(p_atas_nama_rekening, '')), ''),
      nullif(p_foto_ktp, ''),
      nullif(btrim(coalesce(p_npwp, '')), ''),
      nullif(btrim(coalesce(p_bpjs, '')), '')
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
         hari_kerja_terjadwal = case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end,
         nik = coalesce(nullif(btrim(coalesce(p_nik, '')), ''), nik),
         no_rekening = coalesce(nullif(btrim(coalesce(p_no_rekening, '')), ''), no_rekening),
         nama_bank = coalesce(nullif(btrim(coalesce(p_nama_bank, '')), ''), nama_bank),
         atas_nama_rekening = coalesce(nullif(btrim(coalesce(p_atas_nama_rekening, '')), ''), atas_nama_rekening),
         foto_ktp = coalesce(nullif(p_foto_ktp, ''), foto_ktp),
         npwp = coalesce(nullif(btrim(coalesce(p_npwp, '')), ''), npwp),
         bpjs = coalesce(nullif(btrim(coalesce(p_bpjs, '')), ''), bpjs)
   where id = p_id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

-- Perbarui simpan_karyawan_dengan_tarif_lembur.
create or replace function public.simpan_karyawan_dengan_tarif_lembur(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric default null,
  p_hari_kerja_terjadwal int default null,
  p_tarif_lembur_per_jam numeric default null,
  p_nik text default null,
  p_no_rekening text default null,
  p_nama_bank text default null,
  p_atas_nama_rekening text default null,
  p_foto_ktp text default null,
  p_npwp text default null,
  p_bpjs text default null
)
returns public.karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_hasil public.karyawan;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan karyawan butuh akun aktif yang login.';
  end if;
  if p_jenis = 'bulanan' and (
    p_tarif_lembur_per_jam is null
    or p_tarif_lembur_per_jam <= 0
    or p_tarif_lembur_per_jam = 'NaN'::numeric
    or p_tarif_lembur_per_jam > 999999999999.99
  ) then
    raise exception 'Tarif lembur per jam harus lebih dari nol.';
  end if;
  if p_jenis in ('borongan', 'harian') and p_tarif_lembur_per_jam is not null then
    raise exception 'Tarif lembur per jam tidak berlaku untuk karyawan Borongan atau Harian.';
  end if;

  v_hasil := public.simpan_karyawan(
    p_id, p_nama, p_jenis, p_gaji_bulanan, p_hari_kerja_terjadwal,
    p_nik, p_no_rekening, p_nama_bank, p_atas_nama_rekening, p_foto_ktp, p_npwp, p_bpjs
  );
  update public.karyawan
     set tarif_lembur_per_jam = p_tarif_lembur_per_jam
   where id = v_hasil.id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_karyawan(uuid, text, text, numeric, int, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.simpan_karyawan(uuid, text, text, numeric, int, text, text, text, text, text, text, text) to authenticated;

revoke all on function public.simpan_karyawan_dengan_tarif_lembur(uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.simpan_karyawan_dengan_tarif_lembur(uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
