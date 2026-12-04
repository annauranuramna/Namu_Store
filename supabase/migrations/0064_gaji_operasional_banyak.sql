alter table public.biaya_operasional
  add column periode_mulai date,
  add column periode_selesai date,
  add constraint biaya_operasional_periode_valid check (
    (periode_mulai is null and periode_selesai is null)
    or (periode_mulai is not null and periode_selesai is not null and periode_selesai >= periode_mulai)
  );

create or replace function public.catat_biaya_operasional_dengan_periode(
  p_jenis text,
  p_keterangan text,
  p_tanggal date,
  p_nilai numeric,
  p_periode_mulai date,
  p_periode_selesai date
)
returns public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_hasil public.biaya_operasional;
begin
  if (p_periode_mulai is null) <> (p_periode_selesai is null) then
    raise exception 'Isi tanggal awal dan akhir periode penggunaan.';
  end if;
  if p_periode_mulai is not null and p_periode_selesai < p_periode_mulai then
    raise exception 'Periode penggunaan tidak valid. Tanggal akhir harus sama atau setelah tanggal awal.';
  end if;
  if p_jenis in ('listrik', 'kuota_wifi') and btrim(coalesce(p_keterangan, '')) = '' then
    raise exception 'Isi rincian untuk biaya listrik atau kuota/Wi-Fi.';
  end if;

  v_hasil := public.catat_biaya_operasional(p_jenis, p_keterangan, p_tanggal, p_nilai);
  update public.biaya_operasional
     set periode_mulai = p_periode_mulai,
         periode_selesai = p_periode_selesai
   where id = v_hasil.id
   returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.catat_biaya_operasional_dengan_periode(text, text, date, numeric, date, date)
  from public, anon;
grant execute on function public.catat_biaya_operasional_dengan_periode(text, text, date, numeric, date, date)
  to authenticated;

create or replace function public.catat_gaji_operasional_banyak(
  p_tanggal date,
  p_baris jsonb
)
returns setof public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
  v_nama text;
  v_nama_normal text;
  v_nama_unik text[] := array[]::text[];
  v_gaji numeric;
  v_potongan numeric;
  v_dibayar numeric;
  v_jumlah int := 0;
  v_hasil public.biaya_operasional;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat gaji karyawan butuh akun aktif yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal gaji belum diisi.';
  end if;
  if jsonb_typeof(p_baris) is distinct from 'array' or jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan.';
  end if;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(
      nama text,
      gaji_pokok numeric,
      hari_kerja_terjadwal int,
      hari_tanpa_upah int
    )
  loop
    v_jumlah := v_jumlah + 1;
    v_nama := btrim(coalesce(v_baris.nama, ''));
    if v_nama = '' then
      raise exception 'Isi nama karyawan pada baris %.', v_jumlah;
    end if;
    if char_length(v_nama) > 200 then
      raise exception 'Nama karyawan maksimal 200 karakter.';
    end if;

    v_nama_normal := lower(v_nama);
    if v_nama_normal = any(v_nama_unik) then
      raise exception 'Nama karyawan "%" tercatat lebih dari sekali.', v_nama;
    end if;
    v_nama_unik := array_append(v_nama_unik, v_nama_normal);

    v_gaji := v_baris.gaji_pokok;
    if v_gaji is null or v_gaji <= 0 or v_gaji = 'NaN'::numeric or v_gaji > 999999999999.99 then
      raise exception 'Gaji bulanan untuk % harus lebih dari nol.', v_nama;
    end if;
    if v_baris.hari_kerja_terjadwal is null or v_baris.hari_kerja_terjadwal <= 0 then
      raise exception 'Hari kerja terjadwal untuk % harus lebih dari nol.', v_nama;
    end if;
    if v_baris.hari_tanpa_upah is null or v_baris.hari_tanpa_upah < 0 then
      raise exception 'Hari tanpa upah untuk % tidak boleh kurang dari nol.', v_nama;
    end if;
    if v_baris.hari_tanpa_upah > v_baris.hari_kerja_terjadwal then
      raise exception 'Hari tanpa upah untuk % tidak boleh melebihi hari kerja terjadwal.', v_nama;
    end if;
    v_potongan := round(
      v_gaji * v_baris.hari_tanpa_upah / v_baris.hari_kerja_terjadwal,
      2
    );
    v_dibayar := round(v_gaji - v_potongan, 2);
    if v_dibayar <= 0 then
      raise exception 'Gaji % setelah potongan harus lebih dari nol.', v_nama;
    end if;
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(
      nama text,
      gaji_pokok numeric,
      hari_kerja_terjadwal int,
      hari_tanpa_upah int
    )
  loop
    v_nama := btrim(v_baris.nama);
    v_gaji := v_baris.gaji_pokok;
    v_potongan := round(
      v_gaji * v_baris.hari_tanpa_upah / v_baris.hari_kerja_terjadwal,
      2
    );
    v_dibayar := round(v_gaji - v_potongan, 2);

    insert into public.biaya_operasional (pemilik, jenis, keterangan, tanggal, nilai)
    values (auth.uid(), 'gaji_karyawan', v_nama, p_tanggal, v_dibayar)
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

revoke all on function public.catat_gaji_operasional_banyak(date, jsonb) from public, anon;
grant execute on function public.catat_gaji_operasional_banyak(date, jsonb) to authenticated;

notify pgrst, 'reload schema';
