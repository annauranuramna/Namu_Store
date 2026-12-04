-- 0053_faktur_pengiriman.sql
-- Faktur memakai harga jual yang berlaku saat barang dikirim. Harga template yang berubah
-- kemudiannya tidak boleh mengubah faktur lama.

-- Harga kiriman lama tidak bisa dipulihkan. Isi sekali saat kolom dibuat, lalu bekukan.
-- Kalau migrasi dijalankan ulang, harga yang sudah tersimpan tidak boleh ditimpa harga template.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'pengiriman_barang'
       and column_name = 'harga_jual'
  ) then
    alter table public.pengiriman_barang
      add column harga_jual numeric(14, 2) not null default 0;

    update public.pengiriman_barang b
       set harga_jual = round(coalesce(t.harga_jual, 0), 2)
      from public.template t
     where t.id = b.template_id;
  end if;
end;
$$;

comment on column public.pengiriman_barang.harga_jual is
  'Harga jual per barang yang dibekukan saat kirim; dipakai untuk rekap dan faktur.';

-- Pemeriksaan stok di 0042 tidak diubah. Fungsi ini hanya menyisipkan harga ke daftar yang
-- sudah lolos pemeriksaan, dengan prioritas: harga kiriman baru, harga tersimpan, harga template.
create or replace function fun.bekukan_harga_kirim(p_barang jsonb, p_hari uuid, p_daftar jsonb)
returns jsonb
language plpgsql
set search_path = public, fun
as $$
declare
  v_baris record;
  v_mentah jsonb;
  v_id uuid;
  v_eksplisit numeric;
  v_lama numeric;
  v_template numeric;
  v_harga numeric;
  v_hasil jsonb := '[]'::jsonb;
begin
  if p_daftar is null then
    return v_hasil;
  end if;

  for v_baris in select value from jsonb_array_elements(p_daftar)
  loop
    v_id := nullif(v_baris.value ->> 'id', '')::uuid;

    select m.value into v_mentah
      from jsonb_array_elements(coalesce(p_barang, '[]'::jsonb)) as m(value)
     where (v_id is not null and nullif(m.value ->> 'id', '')::uuid = v_id)
        or (v_id is null
            and m.value ->> 'template_id' = v_baris.value ->> 'template_id'
            and btrim(coalesce(m.value ->> 'pembeli', '')) =
                btrim(coalesce(v_baris.value ->> 'pembeli', '')))
     order by case when v_id is not null and nullif(m.value ->> 'id', '')::uuid = v_id then 0 else 1 end
     limit 1;

    if coalesce(v_mentah ? 'harga_jual', false)
       and nullif(btrim(v_mentah ->> 'harga_jual'), '') is not null then
      if btrim(v_mentah ->> 'harga_jual') !~ '^[0-9]+([.][0-9]+)?$' then
        raise exception 'Harga jual harus angka dan tidak minus.';
      end if;
      v_eksplisit := (v_mentah ->> 'harga_jual')::numeric;
      v_harga := round(v_eksplisit, 2);
    else
      select b.harga_jual into v_lama
        from public.pengiriman_barang b
       where b.id = v_id and (p_hari is null or b.pengiriman_id = p_hari);
      if found then
        v_harga := v_lama;
      else
        select t.harga_jual into v_template from public.template t where t.id = (v_baris.value ->> 'template_id')::uuid;
        v_harga := round(coalesce(v_template, 0), 2);
      end if;
    end if;

    v_hasil := v_hasil || jsonb_build_array(
      v_baris.value || jsonb_build_object('harga_jual', v_harga)
    );
  end loop;

  return v_hasil;
end;
$$;

revoke all on function fun.bekukan_harga_kirim(jsonb, uuid, jsonb) from public, anon;

create or replace function public.catat_pengiriman(p_tanggal date, p_barang jsonb)
returns public.pengiriman
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_daftar jsonb;
  v_hasil public.pengiriman;
begin
  if v_uid is null then
    raise exception 'Catat kirim butuh akun yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_uid) then
    raise exception 'Tanggal % sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.',
      to_char(p_tanggal, 'YYYY-MM-DD');
  end if;

  v_daftar := fun.periksa_barang_kirim(p_barang, null);
  v_daftar := fun.bekukan_harga_kirim(p_barang, null, v_daftar);

  insert into public.pengiriman (tanggal, dicatat_id)
  values (p_tanggal, v_uid)
  returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int, harga_jual numeric)
  loop
    insert into public.pengiriman_barang
      (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket, harga_jual)
    values (v_hasil.id, v_baris.template_id, v_baris.template_nama, v_baris.jumlah, v_baris.pembeli,
            v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket, v_baris.harga_jual);
  end loop;

  return v_hasil;
end;
$$;

create or replace function public.ubah_pengiriman(p_id uuid, p_tanggal date, p_barang jsonb)
returns public.pengiriman
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_lama record;
  v_baru uuid;
  v_ke uuid[] := '{}';
  v_daftar jsonb;
  v_hasil public.pengiriman;
begin
  if v_uid is null then
    raise exception 'Perbaiki catatan kirim butuh akun yang login.';
  end if;

  select * into v_hasil from public.pengiriman k where k.id = p_id for update;
  if not found then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if not (v_hasil.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if p_tanggal <> v_hasil.tanggal
     and exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_hasil.pemilik) then
    raise exception 'Tanggal % sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.',
      to_char(p_tanggal, 'YYYY-MM-DD');
  end if;

  v_daftar := fun.periksa_barang_kirim(p_barang, p_id);
  v_daftar := fun.bekukan_harga_kirim(p_barang, p_id, v_daftar);

  update public.pengiriman
     set tanggal = p_tanggal,
         dicatat_id = v_uid,
         diubah_oleh = v_uid
   where id = p_id
   returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int, harga_jual numeric)
  loop
    if v_baris.id is null then
      insert into public.pengiriman_barang
        (pengiriman_id, pemilik, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket, harga_jual)
      values (p_id, v_hasil.pemilik, v_baris.template_id, v_baris.template_nama, v_baris.jumlah,
              v_baris.pembeli, v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket, v_baris.harga_jual)
      returning id into v_baru;
      v_ke := v_ke || v_baru;
      continue;
    end if;

    v_ke := v_ke || v_baris.id;

    select b.template_id, b.jumlah, b.pembeli, b.urutan, b.paket_id, b.jumlah_paket, b.harga_jual into v_lama
      from public.pengiriman_barang b where b.id = v_baris.id;

    -- Baris yang persis sama dibiarkan tidak disentuh: pemicu pengaman menolak sentuhan pada
    -- baris yang sudah di-return, padahal di sini tidak ada yang diubah.
    if row(v_lama.template_id, v_lama.jumlah, v_lama.pembeli, v_lama.urutan, v_lama.paket_id,
           v_lama.jumlah_paket, v_lama.harga_jual)
       is distinct from row(v_baris.template_id, v_baris.jumlah, v_baris.pembeli, v_baris.urutan,
                            v_baris.paket_id, v_baris.jumlah_paket, v_baris.harga_jual) then
      update public.pengiriman_barang
         set template_id = v_baris.template_id,
             template_nama = v_baris.template_nama,
             jumlah = v_baris.jumlah,
             pembeli = v_baris.pembeli,
             urutan = v_baris.urutan,
             paket_id = v_baris.paket_id,
             jumlah_paket = v_baris.jumlah_paket,
             harga_jual = v_baris.harga_jual
       where id = v_baris.id;
    end if;
  end loop;

  -- Baris yang baru masuk tidak ada di daftar id tadi, jadi yang dibuang hanya baris yang
  -- memang tidak disebut lagi, bukan baris yang barusan disimpan.
  delete from public.pengiriman_barang b
   where b.pengiriman_id = p_id
     and not (b.id = any (v_ke));

  return v_hasil;
end;
$$;

revoke all on function public.catat_pengiriman(date, jsonb) from public, anon;
grant execute on function public.catat_pengiriman(date, jsonb) to authenticated;
revoke all on function public.ubah_pengiriman(uuid, date, jsonb) from public, anon;
grant execute on function public.ubah_pengiriman(uuid, date, jsonb) to authenticated;

notify pgrst, 'reload schema';
