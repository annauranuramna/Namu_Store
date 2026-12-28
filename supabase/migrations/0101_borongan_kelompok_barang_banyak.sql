-- 0101: Borongan kelompok mendukung banyak barang per anggota.
-- Tambah kolom barang_items (array {nama, jumlah}) dan perbarui RPC simpan.
-- nama_barang/jumlah_barang tetap diisi dari barang pertama agar data lama tetap terbaca.

alter table public.borongan_kelompok_mingguan_anggota
  add column if not exists barang_items jsonb not null default '[]'::jsonb;

alter table public.borongan_kelompok_mingguan_anggota
  add constraint borongan_kelompok_mingguan_anggota_barang_items_check
  check (jsonb_typeof(barang_items) = 'array');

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
  v_items jsonb;
  v_items_out jsonb;
  v_it jsonb;
  v_nama_item text;
  v_jumlah_item numeric;
  v_jumlah_item_teks text;
  v_pertama_nama text;
  v_pertama_jumlah numeric;
  v_anggota_valid jsonb := '[]'::jsonb;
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

    -- Barang: utamakan array items, fallback ke barang/jumlah tunggal (format lama).
    v_items := v_item -> 'items';
    v_items_out := '[]'::jsonb;
    v_pertama_nama := null;
    v_pertama_jumlah := null;

    if v_items is not null and jsonb_typeof(v_items) = 'array' then
      if jsonb_array_length(v_items) > 50 then
        raise exception 'Barang untuk % maksimal 50 baris.', v_anggota.nama;
      end if;
      for v_it in select value from jsonb_array_elements(v_items)
      loop
        if jsonb_typeof(v_it) is distinct from 'object' then
          raise exception 'Baris barang % tidak valid.', v_anggota.nama;
        end if;
        v_nama_item := btrim(coalesce(v_it ->> 'nama', ''));
        v_jumlah_item_teks := btrim(coalesce(v_it ->> 'jumlah', ''));
        -- Lewati baris kosong.
        if v_nama_item = '' and v_jumlah_item_teks = '' then
          continue;
        end if;
        if v_nama_item = '' then
          continue;
        end if;
        if char_length(v_nama_item) > 200 then
          raise exception 'Nama barang % maksimal 200 karakter.', v_anggota.nama;
        end if;
        v_jumlah_item := 0;
        if v_jumlah_item_teks <> '' then
          begin
            v_jumlah_item := v_jumlah_item_teks::numeric;
          exception when invalid_text_representation or numeric_value_out_of_range then
            raise exception 'Jumlah barang % tidak valid.', v_anggota.nama;
          end;
          if v_jumlah_item = 'NaN'::numeric
            or v_jumlah_item < 0
            or v_jumlah_item > 999999999999.99
            or round(v_jumlah_item, 2) <> v_jumlah_item
          then
            raise exception 'Jumlah barang % harus angka 0 atau lebih dengan maksimal dua desimal.', v_anggota.nama;
          end if;
        end if;
        v_items_out := v_items_out || jsonb_build_array(
          jsonb_build_object('nama', v_nama_item, 'jumlah', v_jumlah_item)
        );
        if v_pertama_nama is null then
          v_pertama_nama := v_nama_item;
          v_pertama_jumlah := v_jumlah_item;
        end if;
      end loop;
    else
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
      if v_barang is not null then
        v_items_out := jsonb_build_array(
          jsonb_build_object('nama', v_barang, 'jumlah', coalesce(v_jumlah_barang, 0))
        );
        v_pertama_nama := v_barang;
        v_pertama_jumlah := v_jumlah_barang;
      end if;
    end if;

    v_total_hari := v_total_hari + v_hari::int;
    v_total_uang := v_total_uang + v_upah;
    v_cocok := v_cocok + 1;
    v_anggota_valid := v_anggota_valid || jsonb_build_array(jsonb_build_object(
      'nama', v_anggota.nama,
      'pemimpin', v_anggota.pemimpin,
      'hari_masuk', v_hari::int,
      'upah', round(v_upah, 2),
      'urutan', v_anggota.urutan,
      'barang_items', v_items_out,
      'nama_barang', v_pertama_nama,
      'jumlah_barang', v_pertama_jumlah
    ));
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

  for v_item in select value from jsonb_array_elements(v_anggota_valid)
  loop
    insert into public.borongan_kelompok_mingguan_anggota
      (pemilik, mingguan_id, nama, pemimpin, hari_masuk, upah, urutan,
       nama_barang, jumlah_barang, barang_items)
    values
      (auth.uid(),
       v_mingguan_id,
       v_item ->> 'nama',
       (v_item ->> 'pemimpin')::boolean,
       (v_item ->> 'hari_masuk')::int,
       (v_item ->> 'upah')::numeric,
       (v_item ->> 'urutan')::int,
       nullif(v_item ->> 'nama_barang', ''),
       nullif(v_item ->> 'jumlah_barang', '')::numeric,
       coalesce(v_item -> 'barang_items', '[]'::jsonb));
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
