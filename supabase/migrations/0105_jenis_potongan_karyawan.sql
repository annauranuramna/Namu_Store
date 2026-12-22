-- 0105: Jenis potongan karyawan (kasbon, rokok, warung, terlambat) untuk rincian slip gaji.
-- Kolom jenis_potongan hanya dipakai baris berjenis 'potongan_karyawan'. Baris lama boleh
-- null dan dibaca aplikasi sebagai Potongan lain.

alter table public.biaya_operasional
  add column if not exists jenis_potongan text;

alter table public.biaya_operasional
  drop constraint if exists biaya_operasional_jenis_potongan_check,
  drop constraint if exists biaya_operasional_jenis_potongan_konsisten;

alter table public.biaya_operasional
  add constraint biaya_operasional_jenis_potongan_check check (
    jenis_potongan is null
    or jenis_potongan in ('kasbon', 'rokok', 'warung', 'terlambat', 'lainnya')
  ),
  add constraint biaya_operasional_jenis_potongan_konsisten check (
    jenis_potongan is null or jenis = 'potongan_karyawan'
  );

create or replace function public.catat_potongan_karyawan(
  p_keterangan text,
  p_tanggal date default current_date,
  p_nilai numeric default 0,
  p_jenis_potongan text default 'lainnya',
  p_periode_mulai date default null,
  p_periode_selesai date default null
)
returns public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_keterangan text := btrim(coalesce(p_keterangan, ''));
  v_jenis text := lower(btrim(coalesce(p_jenis_potongan, '')));
  v_hasil public.biaya_operasional;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat potongan karyawan butuh akun aktif yang login.';
  end if;
  if v_jenis not in ('kasbon', 'rokok', 'warung', 'terlambat', 'lainnya') then
    raise exception 'Jenis potongan karyawan tidak dikenal.';
  end if;
  if (p_periode_mulai is null) <> (p_periode_selesai is null) then
    raise exception 'Isi tanggal awal dan akhir periode penggunaan.';
  end if;
  if p_periode_mulai is not null and p_periode_selesai < p_periode_mulai then
    raise exception 'Periode penggunaan tidak valid. Tanggal akhir harus sama atau setelah tanggal awal.';
  end if;

  v_hasil := public.catat_biaya_operasional('potongan_karyawan', v_keterangan, p_tanggal, p_nilai);
  update public.biaya_operasional
     set jenis_potongan = v_jenis,
         periode_mulai = p_periode_mulai,
         periode_selesai = p_periode_selesai
   where id = v_hasil.id
   returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.catat_potongan_karyawan(text, date, numeric, text, date, date) from public, anon;
grant execute on function public.catat_potongan_karyawan(text, date, numeric, text, date, date) to authenticated;

notify pgrst, 'reload schema';
