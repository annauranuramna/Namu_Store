-- 0100: Tambah nama barang dan jumlah barang per anggota borongan kelompok (untuk laporan).
-- Anggota kelompok dapat mencatat barang yang dikerjakan dan jumlahnya pada periode mingguan.

alter table public.borongan_kelompok_mingguan_anggota
  add column if not exists nama_barang text,
  add column if not exists jumlah_barang numeric(14, 2);

alter table public.borongan_kelompok_mingguan_anggota
  add constraint borongan_kelompok_mingguan_anggota_jumlah_barang_check
  check (jumlah_barang is null or (jumlah_barang >= 0 and jumlah_barang <= 999999999999.99));

-- Perbarui fungsi simpan (versi per-anggota upah, migrasi 0098) untuk menerima barang & jumlah.
create or replace function public.simpan_borongan_kelompok_mingguan(
  p_kelompok_id uuid,
  p_mulai date,
  p_selesai date,
  p_anggota jsonb
)
returns setof public.borongan_kelompok_mingguan_anggota
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_kelompok public.borongan_kelompok;
  v_item jsonb;
  v_nama text;
  v_hari_teks text;
  v_hari numeric;
  v_upah numeric;
  v_anggota public.borongan_kelompok_anggota;
  v_kunci text[] := array[]::text[];
  v_jumlah int := 0;
  v_cocok int := 0;
  v_total_kelompok int := 0;
  v_total_hari int := 0;
  v_total_uang numeric := 0;
  v_jumlah_hari int;
  v_mingguan_id uuid;
  v_barang text;
  v_jumlah_barang numeric;
  v_jumlah_barang_teks text;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan borongan kelompok butuh akun aktif yang login.';
  end if;
  if p_kelompok_id is null then
    raise exception 'Pilih kelompok borongan dulu.';
  end if;
  select * into v_kelompok
    from public.borongan_kelompok
   where id = p_kelompok_id and pemilik = auth.uid();
  if not found then
    raise exception 'Kelompok borongan tidak ditemukan pada akun ini.';
  end if;
  if p_mulai is null then
    raise exception 'Tanggal mulai periode belum diisi.';
  end if;
  if p_selesai is null then
    raise exception 'Tanggal selesai periode belum diisi.';
  end if;
  if p_selesai < p_mulai then
    raise exception 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
  end if;
  if p_selesai - p_mulai > 366 then
    raise exception 'Periode borongan maksimal 367 hari.';
  end if;
  v_jumlah_hari := (p_selesai - p_mulai) + 1;

  if p_anggota is null or jsonb_typeof(p_anggota) is distinct from 'array' then
    raise exception 'Daftar anggota kelompok tidak valid.';
  end if;
  if jsonb_array_length(p_anggota) = 0 then
    raise exception 'Tambahkan minimal satu anggota kelompok.';
  end if;
  if jsonb_array_length(p_anggota) > 50 then
    raise exception 'Anggota kelompok maksimal 50 orang.';
  end if;

  select count(*) into v_total_kelompok
    from public.borongan_kelompok_anggota
   where kelompok_id = p_kelompok_id and pemilik = auth.uid();
  if jsonb_array_length(p_anggota) <> v_total_kelompok then
    raise exception 'Anggota kelompok sudah berubah. Muat ulang halaman lalu simpan lagi.';
  end if;

  for v_item in select value from jsonb_array_elements(p_anggota)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Anggota kelompok baris % tidak terbaca.', v_jumlah;
    end if;
    v_nama := btrim(coalesce(v_item ->> 'nama', ''));
    if v_nama = '' then
      raise exception 'Isi nama anggota pada baris %.', v_jumlah;
    end if;
    if lower(v_nama) = any(v_kunci) then
      raise exception 'Anggota "%" tercatat lebih dari sekali.', v_nama;
    end if;
    v_kunci := array_append(v_kunci, lower(v_nama));

    select * into v_anggota
      from public.borongan_kelompok_anggota
     where kelompok_id = p_kelompok_id
       and pemilik = auth.uid()
       and lower(btrim(nama)) = lower(v_nama);
    if not found then
      raise exception 'Anggota % tidak ditemukan pada kelompok ini.', v_nama;
    end if;

    v_hari_teks := btrim(coalesce(v_item ->> 'hari_masuk', ''));
    if v_hari_teks = '' then
      v_hari_teks := '0';
    end if;
    begin
      v_hari := v_hari_teks::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Hari masuk % tidak valid.', v_anggota.nama;
    end;
    if v_hari = 'NaN'::numeric
      or v_hari < 0
      or v_hari > v_jumlah_hari
      or round(v_hari) <> v_hari
    then
      raise exception 'Hari masuk % harus bilangan bulat 0 sampai %.', v_anggota.nama, v_jumlah_hari;
    end if;

    begin
      v_upah := (v_item ->> 'upah')::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Pendapatan % tidak valid.', v_anggota.nama;
    end;
    if v_upah is null
      or v_upah = 'NaN'::numeric
      or v_upah < 0
      or v_upah > 999999999999.99
      or round(v_upah, 2) <> v_upah
    then
      raise exception 'Pendapatan % harus angka 0 atau lebih dengan maksimal dua desimal.', v_anggota.nama;
    end if;

    -- Barang (opsional)
    v_barang := nullif(btrim(coalesce(v_item ->> 'barang', '')), '');
    if v_barang is not null and char_length(v_barang) > 200 then
      raise exception 'Nama barang % maksimal 200 karakter.', v_anggota.nama;
    end if;

    v_jumlah_barang := null;
    v_jumlah_barang_teks := btrim(coalesce(v_item ->> 'jumlah', ''));
    if v_jumlah_barang_teks <> '' then
      begin
        v_jumlah_barang := v_jumlah_barang_teks::numeric;
      exception when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Jumlah barang % tidak valid.', v_anggota.nama;
      end;
      if v_jumlah_barang = 'NaN'::numeric
        or v_jumlah_barang < 0
        or v_jumlah_barang > 999999999999.99
        or round(v_jumlah_barang, 2) <> v_jumlah_barang
      then
        raise exception 'Jumlah barang % harus angka 0 atau lebih dengan maksimal dua desimal.', v_anggota.nama;
      end if;
    end if;

    v_total_hari := v_total_hari + v_hari::int;
    v_total_uang := v_total_uang + v_upah;
    v_cocok := v_cocok + 1;
  end loop;

  if v_cocok <> v_total_kelompok then
    raise exception 'Anggota kelompok sudah berubah. Muat ulang halaman lalu simpan lagi.';
  end if;
  if v_total_hari = 0 then
    raise exception 'Isi hari masuk minimal satu anggota.';
  end if;
  if v_total_uang <= 0 then
    raise exception 'Isi pendapatan lebih dari nol.';
  end if;

  insert into public.borongan_kelompok_mingguan
    (pemilik, kelompok_id, mulai, selesai, total_pendapatan, total_hari)
  values (
    auth.uid(),
    p_kelompok_id,
    p_mulai,
    p_selesai,
    round(v_total_uang, 2),
    v_total_hari
  )
  on conflict (kelompok_id, mulai) do update
    set selesai = excluded.selesai,
        total_pendapatan = excluded.total_pendapatan,
        total_hari = excluded.total_hari,
        diperbarui_pada = now()
  returning id into v_mingguan_id;

  delete from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id;

  for v_item in select value from jsonb_array_elements(p_anggota)
  loop
    v_nama := btrim(coalesce(v_item ->> 'nama', ''));
    select * into v_anggota
      from public.borongan_kelompok_anggota
     where kelompok_id = p_kelompok_id
       and pemilik = auth.uid()
       and lower(btrim(nama)) = lower(v_nama);
    v_hari_teks := btrim(coalesce(v_item ->> 'hari_masuk', ''));
    if v_hari_teks = '' then v_hari_teks := '0'; end if;
    v_hari := v_hari_teks::numeric;
    v_upah := (v_item ->> 'upah')::numeric;
    v_barang := nullif(btrim(coalesce(v_item ->> 'barang', '')), '');
    v_jumlah_barang_teks := btrim(coalesce(v_item ->> 'jumlah', ''));
    v_jumlah_barang := null;
    if v_jumlah_barang_teks <> '' then
      v_jumlah_barang := v_jumlah_barang_teks::numeric;
    end if;
    insert into public.borongan_kelompok_mingguan_anggota
      (pemilik, mingguan_id, nama, pemimpin, hari_masuk, upah, urutan, nama_barang, jumlah_barang)
    values
      (auth.uid(), v_mingguan_id, v_anggota.nama, v_anggota.pemimpin, v_hari::int, round(v_upah, 2), v_anggota.urutan,
       v_barang, v_jumlah_barang);
  end loop;

  return query
    select * from public.borongan_kelompok_mingguan_anggota
     where mingguan_id = v_mingguan_id
     order by urutan, nama;
end;
$$;

grant execute on function public.simpan_borongan_kelompok_mingguan(uuid, date, date, jsonb) to authenticated;
grant execute on function public.simpan_borongan_kelompok_mingguan(uuid, date, date, jsonb) to service_role;

notify pgrst, 'reload schema';
