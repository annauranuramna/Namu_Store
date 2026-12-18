-- 0100: Penanda supir/kernet per hari pada absensi.
-- Satu karyawan bisa menjadi supir/kernet pada hari tertentu dan karyawan produksi pada hari lain.
-- Uang makan dihitung dari data karyawan saat hari itu ditandai supir/kernet.
alter table public.absensi_karyawan
  add column if not exists is_supir boolean not null default false;

create or replace function public.catat_absensi_karyawan_banyak(
  p_tanggal date,
  p_baris jsonb
)
returns setof public.absensi_karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item jsonb;
  v_baris record;
  v_nama text;
  v_nama_normal text;
  v_nama_unik text[] := array[]::text[];
  v_status text;
  v_keterangan text;
  v_jam_lembur numeric;
  v_nominal_lembur numeric;
  v_tarif_lembur numeric;
  v_jenis_hari text;
  v_terlambat boolean;
  v_setengah_hari boolean;
  v_is_supir boolean;
  v_jam_masuk time;
  v_jam_keluar time;
  v_borongan_id uuid;
  v_borongan_jumlah numeric;
  v_id_item uuid;
  v_jumlah_item numeric;
  v_borongan_data public.karyawan_borongan_harga;
  v_borongan_nama text;
  v_borongan_harga numeric;
  v_borongan_item jsonb;
  v_borongan_masuk jsonb;
  v_borongan_kunci text[];
  v_elemen jsonb;
  v_karyawan public.karyawan;
  v_baris_valid jsonb := '[]'::jsonb;
  v_hasil public.absensi_karyawan;
  v_jumlah int := 0;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat absensi butuh akun aktif yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal absensi belum diisi.';
  end if;
  if p_baris is null or jsonb_typeof(p_baris) is distinct from 'array' then
    raise exception 'Daftar absensi tidak valid.';
  end if;
  if jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan.';
  end if;

  for v_item in select value from jsonb_array_elements(p_baris)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Baris absensi % tidak terbaca.', v_jumlah;
    end if;
    v_nama := btrim(coalesce(v_item ->> 'nama', ''));
    if v_nama = '' then
      raise exception 'Isi nama karyawan pada baris %.', v_jumlah;
    end if;
    if char_length(v_nama) > 200 then
      raise exception 'Nama karyawan maksimal 200 karakter.';
    end if;

    v_nama_normal := lower(v_nama);
    if v_nama_normal = any(v_nama_unik) then
      raise exception 'Nama karyawan "%" tercatat lebih dari sekali pada tanggal ini.', v_nama;
    end if;
    v_nama_unik := array_append(v_nama_unik, v_nama_normal);

    v_status := v_item ->> 'status';
    if v_status is null or v_status not in ('hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan') then
      raise exception 'Status absensi untuk % tidak dikenal.', v_nama;
    end if;
    v_keterangan := nullif(btrim(coalesce(v_item ->> 'keterangan', '')), '');
    if v_status <> 'hadir' and v_keterangan is null then
      raise exception 'Isi keterangan untuk % yang tidak masuk.', v_nama;
    end if;
    if char_length(coalesce(v_keterangan, '')) > 500 then
      raise exception 'Keterangan absensi maksimal 500 karakter.';
    end if;

    select * into v_karyawan
      from public.karyawan
     where pemilik = auth.uid()
       and jenis in ('bulanan', 'borongan', 'harian', 'campuran')
       and lower(btrim(nama)) = v_nama_normal
     for share;
    if not found then
      raise exception 'Karyawan % tidak ditemukan pada daftar.', v_nama;
    end if;

    begin
      v_jam_lembur := coalesce(nullif(v_item ->> 'jam_lembur', '')::numeric, 0);
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Jam lembur untuk % tidak valid.', v_nama;
    end;
    if v_jam_lembur = 'NaN'::numeric
      or v_jam_lembur < 0
      or v_jam_lembur > 99999999.99
      or round(v_jam_lembur, 2) <> v_jam_lembur
    then
      raise exception 'Jam lembur untuk % harus berupa angka positif dengan maksimal dua angka desimal.', v_nama;
    end if;
    v_tarif_lembur := v_karyawan.tarif_lembur_per_jam;
    if v_jam_lembur > 0 and v_tarif_lembur is null then
      raise exception 'Atur tarif lembur per jam untuk % sebelum mencatat lembur.', v_nama;
    end if;
    v_nominal_lembur := round(v_jam_lembur * coalesce(v_tarif_lembur, 0), 2);
    if v_nominal_lembur > 999999999999.99 then
      raise exception 'Total lembur untuk % melewati batas nominal.', v_nama;
    end if;

    v_jenis_hari := nullif(btrim(coalesce(v_item ->> 'jenis_hari', '')), '');
    if v_jenis_hari is not null and v_jenis_hari not in ('harian', 'borongan') then
      raise exception 'Jenis hari untuk % tidak dikenal.', v_nama;
    end if;
    if v_karyawan.jenis = 'campuran' and v_status = 'hadir' and v_jenis_hari is null then
      raise exception 'Pilih jenis hari (harian/borongan) untuk % yang masuk.', v_nama;
    end if;

    begin
      v_terlambat := coalesce((v_item ->> 'terlambat')::boolean, false);
    exception when invalid_text_representation then
      v_terlambat := false;
    end;
    if v_status <> 'hadir' then
      v_terlambat := false;
    end if;

    begin
      v_setengah_hari := coalesce((v_item ->> 'setengah_hari')::boolean, false);
    exception when invalid_text_representation then
      v_setengah_hari := false;
    end;
    if v_status <> 'hadir' then
      v_setengah_hari := false;
    end if;

    begin
      v_is_supir := coalesce((v_item ->> 'is_supir')::boolean, false);
    exception when invalid_text_representation then
      v_is_supir := false;
    end;
    if v_status <> 'hadir' then
      v_is_supir := false;
    end if;

    begin
      v_jam_masuk := nullif(btrim(coalesce(v_item ->> 'jam_masuk', '')), '')::time;
    exception when invalid_text_representation then
      v_jam_masuk := null;
    end;
    begin
      v_jam_keluar := nullif(btrim(coalesce(v_item ->> 'jam_keluar', '')), '')::time;
    exception when invalid_text_representation then
      v_jam_keluar := null;
    end;
    if v_status <> 'hadir' then
      v_jam_masuk := null;
      v_jam_keluar := null;
    end if;

    v_borongan_nama := null;
    v_borongan_harga := null;
    v_borongan_id := null;
    v_borongan_jumlah := null;
    v_borongan_item := null;
    v_borongan_masuk := null;
    v_borongan_kunci := array[]::text[];
    if v_status = 'hadir' then
      if v_item ? 'borongan_item' then
        if jsonb_typeof(v_item -> 'borongan_item') is distinct from 'array' then
          raise exception 'Data barang borongan untuk % tidak valid.', v_nama;
        end if;
        if jsonb_array_length(v_item -> 'borongan_item') > 50 then
          raise exception 'Barang borongan untuk % maksimal 50 baris.', v_nama;
        end if;
        if jsonb_array_length(v_item -> 'borongan_item') > 0
          and v_karyawan.jenis <> 'borongan'
          and not (v_karyawan.jenis = 'campuran' and v_jenis_hari = 'borongan')
        then
          raise exception 'Data borongan hanya untuk karyawan borongan atau karyawan campuran dengan jenis hari borongan.';
        end if;

        for v_elemen in select value from jsonb_array_elements(v_item -> 'borongan_item')
        loop
          if jsonb_typeof(v_elemen) is distinct from 'object' then
            raise exception 'Baris barang borongan untuk % tidak valid.', v_nama;
          end if;
          begin
            v_id_item := nullif(btrim(coalesce(v_elemen ->> 'borongan_harga_id', '')), '')::uuid;
          exception when invalid_text_representation then
            raise exception 'Barang borongan untuk % tidak valid.', v_nama;
          end;
          begin
            v_jumlah_item := nullif(btrim(coalesce(v_elemen ->> 'borongan_jumlah', '')), '')::numeric;
          exception when invalid_text_representation or numeric_value_out_of_range then
            raise exception 'Jumlah barang borongan untuk % tidak valid.', v_nama;
          end;
          if v_id_item is null or v_jumlah_item is null then
            raise exception 'Lengkapi barang dan jumlah barang borongan untuk %.', v_nama;
          end if;
          if v_jumlah_item = 'NaN'::numeric
            or v_jumlah_item <= 0
            or v_jumlah_item > 999999999999.99
            or round(v_jumlah_item, 2) <> v_jumlah_item
          then
            raise exception 'Jumlah barang borongan untuk % harus lebih dari nol dengan maksimal dua angka desimal.', v_nama;
          end if;
          select * into v_borongan_data
            from public.karyawan_borongan_harga
           where id = v_id_item
             and karyawan_id = v_karyawan.id
             and pemilik = auth.uid();
          if not found then
            raise exception 'Barang borongan untuk % tidak ditemukan pada data karyawan.', v_nama;
          end if;
          if v_borongan_data.id::text = any(v_borongan_kunci) then
            raise exception 'Barang borongan % untuk % dipilih lebih dari sekali.', v_borongan_data.nama_barang, v_nama;
          end if;
          v_borongan_kunci := array_append(v_borongan_kunci, v_borongan_data.id::text);
          v_borongan_masuk := coalesce(v_borongan_masuk, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
            'borongan_harga_id', v_borongan_data.id,
            'nama_barang', v_borongan_data.nama_barang,
            'harga', v_borongan_data.harga,
            'jumlah', v_jumlah_item
          ));
          if v_borongan_nama is null then
            v_borongan_nama := v_borongan_data.nama_barang;
            v_borongan_harga := v_borongan_data.harga;
            v_borongan_jumlah := v_jumlah_item;
            v_borongan_id := v_borongan_data.id;
          end if;
        end loop;
        v_borongan_item := v_borongan_masuk;
      else
        begin
          v_borongan_id := nullif(btrim(coalesce(v_item ->> 'borongan_harga_id', '')), '')::uuid;
        exception when invalid_text_representation then
          raise exception 'Barang borongan untuk % tidak valid.', v_nama;
        end;
        begin
          v_borongan_jumlah := nullif(btrim(coalesce(v_item ->> 'borongan_jumlah', '')), '')::numeric;
        exception when invalid_text_representation or numeric_value_out_of_range then
          raise exception 'Jumlah barang borongan untuk % tidak valid.', v_nama;
        end;

        if v_borongan_id is not null or v_borongan_jumlah is not null then
          if v_karyawan.jenis <> 'borongan'
            and not (v_karyawan.jenis = 'campuran' and v_jenis_hari = 'borongan')
          then
            raise exception 'Data borongan hanya untuk karyawan borongan atau karyawan campuran dengan jenis hari borongan.';
          end if;
          if v_borongan_id is null or v_borongan_jumlah is null then
            raise exception 'Lengkapi barang dan jumlah barang borongan untuk %.', v_nama;
          end if;
          if v_borongan_jumlah = 'NaN'::numeric
            or v_borongan_jumlah <= 0
            or v_borongan_jumlah > 999999999999.99
            or round(v_borongan_jumlah, 2) <> v_borongan_jumlah
          then
            raise exception 'Jumlah barang borongan untuk % harus lebih dari nol dengan maksimal dua angka desimal.', v_nama;
          end if;
          select * into v_borongan_data
            from public.karyawan_borongan_harga
           where id = v_borongan_id
             and karyawan_id = v_karyawan.id
             and pemilik = auth.uid();
          if not found then
            raise exception 'Barang borongan untuk % tidak ditemukan pada data karyawan.', v_nama;
          end if;
          v_borongan_nama := v_borongan_data.nama_barang;
          v_borongan_harga := v_borongan_data.harga;
          v_borongan_item := jsonb_build_array(jsonb_build_object(
            'borongan_harga_id', v_borongan_data.id,
            'nama_barang', v_borongan_data.nama_barang,
            'harga', v_borongan_data.harga,
            'jumlah', v_borongan_jumlah
          ));
        end if;
      end if;
    end if;

    v_baris_valid := v_baris_valid || jsonb_build_array(jsonb_build_object(
      'nama', v_nama,
      'status', v_status,
      'keterangan', v_keterangan,
      'jam_lembur', v_jam_lembur,
      'nominal_lembur', v_nominal_lembur,
      'jenis_hari', v_jenis_hari,
      'terlambat', v_terlambat,
      'setengah_hari', v_setengah_hari,
      'is_supir', v_is_supir,
      'jam_masuk', v_jam_masuk,
      'jam_keluar', v_jam_keluar,
      'borongan_harga_id', v_borongan_id,
      'borongan_nama_barang', v_borongan_nama,
      'borongan_harga', v_borongan_harga,
      'borongan_jumlah', v_borongan_jumlah,
      'borongan_item', v_borongan_item
    ));
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(v_baris_valid) as x(
      nama text,
      status text,
      keterangan text,
      jam_lembur numeric,
      nominal_lembur numeric,
      jenis_hari text,
      terlambat boolean,
      setengah_hari boolean,
      is_supir boolean,
      jam_masuk time,
      jam_keluar time,
      borongan_harga_id uuid,
      borongan_nama_barang text,
      borongan_harga numeric,
      borongan_jumlah numeric,
      borongan_item jsonb
    )
  loop
    insert into public.absensi_karyawan (
      pemilik,
      nama,
      tanggal,
      status,
      keterangan,
      jam_lembur,
      nominal_lembur,
      jenis_hari,
      terlambat,
      setengah_hari,
      is_supir,
      jam_masuk,
      jam_keluar,
      borongan_harga_id,
      borongan_nama_barang,
      borongan_harga,
      borongan_jumlah,
      borongan_item
    )
    values (
      auth.uid(),
      v_baris.nama,
      p_tanggal,
      v_baris.status,
      v_baris.keterangan,
      v_baris.jam_lembur,
      v_baris.nominal_lembur,
      v_baris.jenis_hari,
      coalesce(v_baris.terlambat, false),
      coalesce(v_baris.setengah_hari, false),
      coalesce(v_baris.is_supir, false),
      v_baris.jam_masuk,
      v_baris.jam_keluar,
      v_baris.borongan_harga_id,
      v_baris.borongan_nama_barang,
      v_baris.borongan_harga,
      v_baris.borongan_jumlah,
      v_baris.borongan_item
    )
    on conflict (pemilik, tanggal, (lower(btrim(nama))))
    do update set
      status = excluded.status,
      keterangan = excluded.keterangan,
      jam_lembur = excluded.jam_lembur,
      nominal_lembur = excluded.nominal_lembur,
      jenis_hari = excluded.jenis_hari,
      terlambat = excluded.terlambat,
      setengah_hari = excluded.setengah_hari,
      is_supir = excluded.is_supir,
      jam_masuk = excluded.jam_masuk,
      jam_keluar = excluded.jam_keluar,
      borongan_harga_id = excluded.borongan_harga_id,
      borongan_nama_barang = excluded.borongan_nama_barang,
      borongan_harga = excluded.borongan_harga,
      borongan_jumlah = excluded.borongan_jumlah,
      borongan_item = excluded.borongan_item
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
