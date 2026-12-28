-- 0112: Upah borongan kelompok kembali dihitung dari total pendapatan kelompok
-- dibagi total hari masuk semua anggota, lalu dikali hari masuk tiap anggota.
-- Barang produksi dicatat satu kali untuk kelompok pada kolom barang_items
-- di borongan_kelompok_mingguan.

alter table public.borongan_kelompok_mingguan
  add column if not exists barang_items jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'borongan_kelompok_mingguan_barang_items_check'
       and conrelid = 'public.borongan_kelompok_mingguan'::regclass
  ) then
    alter table public.borongan_kelompok_mingguan
      add constraint borongan_kelompok_mingguan_barang_items_check
      check (jsonb_typeof(barang_items) = 'array');
  end if;
end $$;

drop function if exists public.simpan_borongan_kelompok_mingguan(uuid, date, date, jsonb);
drop function if exists public.simpan_borongan_kelompok_mingguan(uuid, date, date, numeric, jsonb);

create function public.simpan_borongan_kelompok_mingguan(
  p_kelompok_id uuid,
  p_mulai date,
  p_selesai date,
  p_total numeric,
  p_anggota jsonb,
  p_barang_items jsonb default '[]'::jsonb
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
  v_anggota public.borongan_kelompok_anggota;
  v_kunci text[] := array[]::text[];
  v_jumlah int := 0;
  v_cocok int := 0;
  v_total_kelompok int := 0;
  v_total_hari int := 0;
  v_jumlah_hari int;
  v_mingguan_id uuid;
  v_baris jsonb := '[]'::jsonb;
  v_baris_upah jsonb := '[]'::jsonb;
  v_elemen jsonb;
  v_upah numeric;
  v_jumlah_upah numeric;
  v_selisih numeric;
  v_indeks int;
  v_items_out jsonb := '[]'::jsonb;
  v_it jsonb;
  v_nama_item text;
  v_jumlah_teks text;
  v_jumlah_item numeric;
  v_nomor int := 0;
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

  if p_total is null
    or p_total <> p_total
    or p_total <= 0
    or p_total > 999999999999.99
  then
    raise exception 'Total pendapatan kelompok harus lebih dari nol.';
  end if;
  if round(p_total, 2) <> p_total then
    raise exception 'Total pendapatan kelompok maksimal dua angka desimal.';
  end if;

  if p_anggota is null or jsonb_typeof(p_anggota) is distinct from 'array' then
    raise exception 'Daftar anggota kelompok tidak valid.';
  end if;
  if jsonb_array_length(p_anggota) = 0 then
    raise exception 'Tambahkan minimal satu anggota kelompok.';
  end if;
  if jsonb_array_length(p_anggota) > 50 then
    raise exception 'Anggota kelompok maksimal 50 orang.';
  end if;

  -- Barang produksi opsional. Null atau daftar kosong disimpan sebagai '[]'.
  if p_barang_items is null or jsonb_typeof(p_barang_items) = 'null' then
    p_barang_items := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_barang_items) is distinct from 'array' then
    raise exception 'Daftar barang produksi kelompok tidak valid.';
  end if;
  if jsonb_array_length(p_barang_items) > 50 then
    raise exception 'Barang produksi kelompok maksimal 50 baris.';
  end if;
  for v_it in select value from jsonb_array_elements(p_barang_items)
    loop
      if jsonb_typeof(v_it) is distinct from 'object' then
        raise exception 'Baris barang produksi kelompok tidak valid.';
      end if;
      v_nama_item := btrim(coalesce(v_it ->> 'nama', ''));
      v_jumlah_teks := btrim(coalesce(v_it ->> 'jumlah', ''));
      if v_nama_item = '' and v_jumlah_teks = '' then
        continue;
      end if;
      if v_nama_item = '' then
        raise exception 'Isi nama barang produksi kelompok pada baris %.', v_nomor + 1;
      end if;
      if char_length(v_nama_item) > 200 then
        raise exception 'Nama barang produksi kelompok maksimal 200 karakter.';
      end if;
      v_jumlah_item := 0;
      if v_jumlah_teks <> '' then
        begin
          v_jumlah_item := v_jumlah_teks::numeric;
        exception when invalid_text_representation or numeric_value_out_of_range then
          raise exception 'Jumlah barang % harus angka 0 atau lebih.', v_nama_item;
        end;
        if v_jumlah_item = 'NaN'::numeric
          or v_jumlah_item < 0
          or v_jumlah_item > 999999999999.99
          or round(v_jumlah_item, 2) <> v_jumlah_item
        then
          raise exception 'Jumlah barang % harus angka 0 atau lebih dengan maksimal dua desimal.', v_nama_item;
        end if;
      end if;
      v_nomor := v_nomor + 1;
      v_items_out := v_items_out || jsonb_build_array(
        jsonb_build_object('nama', v_nama_item, 'jumlah', v_jumlah_item)
      );
  end loop;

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

    v_baris := v_baris || jsonb_build_array(jsonb_build_object(
      'nama', v_anggota.nama,
      'pemimpin', v_anggota.pemimpin,
      'hari_masuk', v_hari::int,
      'urutan', v_anggota.urutan
    ));
    v_total_hari := v_total_hari + v_hari::int;
    v_cocok := v_cocok + 1;
  end loop;

  if v_cocok <> v_total_kelompok then
    raise exception 'Anggota kelompok sudah berubah. Muat ulang halaman lalu simpan lagi.';
  end if;
  if v_total_hari = 0 then
    raise exception 'Isi hari masuk minimal satu anggota.';
  end if;

  -- Upah = total pendapatan kelompok x hari masuk anggota / total hari masuk semua anggota.
  for v_elemen in select value from jsonb_array_elements(v_baris)
  loop
    v_upah := round(p_total * (v_elemen ->> 'hari_masuk')::numeric / v_total_hari, 2);
    v_baris_upah := v_baris_upah || jsonb_build_array(v_elemen || jsonb_build_object('upah', v_upah));
  end loop;

  -- Sisa pembulatan dibebankan ke anggota terakhir yang punya hari masuk.
  select coalesce(sum((value ->> 'upah')::numeric), 0)
    into v_jumlah_upah
    from jsonb_array_elements(v_baris_upah);
  v_selisih := round(p_total - v_jumlah_upah, 2);
  if v_selisih <> 0 then
    for v_indeks in reverse (jsonb_array_length(v_baris_upah) - 1)..0
    loop
      if ((v_baris_upah -> v_indeks) ->> 'hari_masuk')::int > 0 then
        v_baris_upah := jsonb_set(
          v_baris_upah,
          array[v_indeks::text, 'upah'],
          to_jsonb(((v_baris_upah -> v_indeks) ->> 'upah')::numeric + v_selisih)
        );
        exit;
      end if;
    end loop;
  end if;

  insert into public.borongan_kelompok_mingguan
    (pemilik, kelompok_id, mulai, selesai, total_pendapatan, total_hari, barang_items)
  values (
    auth.uid(),
    p_kelompok_id,
    p_mulai,
    p_selesai,
    round(p_total, 2),
    v_total_hari,
    v_items_out
  )
  on conflict (kelompok_id, mulai) do update
    set selesai = excluded.selesai,
        total_pendapatan = excluded.total_pendapatan,
        total_hari = excluded.total_hari,
        barang_items = excluded.barang_items,
        diperbarui_pada = now()
    where public.borongan_kelompok_mingguan.pemilik = auth.uid()
  returning id into v_mingguan_id;

  if v_mingguan_id is null then
    raise exception 'Catatan borongan kelompok tidak bisa disimpan.';
  end if;

  delete from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id;

  for v_elemen in select value from jsonb_array_elements(v_baris_upah)
  loop
    insert into public.borongan_kelompok_mingguan_anggota
      (pemilik, mingguan_id, nama, pemimpin, hari_masuk, upah, urutan,
       nama_barang, jumlah_barang, barang_items)
    values (
      auth.uid(),
      v_mingguan_id,
      v_elemen ->> 'nama',
      coalesce((v_elemen ->> 'pemimpin') = 'true', false),
      (v_elemen ->> 'hari_masuk')::int,
      (v_elemen ->> 'upah')::numeric,
      coalesce((v_elemen ->> 'urutan')::int, 0),
      null,
      null,
      '[]'::jsonb
    );
  end loop;

  return query
    select *
      from public.borongan_kelompok_mingguan_anggota
     where mingguan_id = v_mingguan_id
     order by urutan, nama;
end;
$$;

revoke all on function public.simpan_borongan_kelompok_mingguan(uuid, date, date, numeric, jsonb, jsonb) from public, anon;
grant execute on function public.simpan_borongan_kelompok_mingguan(uuid, date, date, numeric, jsonb, jsonb) to authenticated;
grant execute on function public.simpan_borongan_kelompok_mingguan(uuid, date, date, numeric, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
