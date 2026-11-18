-- Kolom tanggal beli di kotak Barang Datang. Laporan pembelian (poin 7) mengelompokkan
-- lapisan per tanggal, jadi input yang telat harus bisa membawa tanggal belinya sendiri.
-- Bila tanggal tidak diisi, tetap jatuh ke hari ini seperti sebelumnya.

-- Signature lama dijatuhkan dulu supaya tidak ada dua fungsi bernama sama (create or replace
-- tidak mengubah daftar argumen, jadi versi 3 argumen lama akan tetap ada dan membuat
-- pemanggilan jadi tidak unik).
drop function if exists public.tambah_stok_bahan(uuid, numeric, numeric);
drop function if exists public.tambah_stok_packing(uuid, numeric, numeric);

create or replace function public.tambah_stok_bahan(p_id uuid, p_jumlah numeric, p_harga numeric, p_tanggal date default null)
returns public.bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris public.bahan;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_harga numeric := round(coalesce(p_harga, 0), 2);
  v_tanggal date := coalesce(p_tanggal, current_date);
begin
  if auth.uid() is null then
    raise exception 'Tambah stok butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang datang harus lebih dari nol.';
  end if;
  if v_harga < 0 then
    raise exception 'Harga beli tidak boleh minus.';
  end if;

  select * into v_baris
    from public.bahan
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
  end if;

  insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
  values (v_baris.pemilik, p_id, v_tanggal, v_jumlah, v_jumlah, v_harga);

  perform fun.sinkron_bahan(p_id);

  select * into v_baris from public.bahan where id = p_id;
  return v_baris;
end;
$$;

create or replace function public.tambah_stok_packing(p_id uuid, p_jumlah numeric, p_harga numeric, p_tanggal date default null)
returns public.packing
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris public.packing;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_harga numeric := round(coalesce(p_harga, 0), 2);
  v_tanggal date := coalesce(p_tanggal, current_date);
begin
  if auth.uid() is null then
    raise exception 'Tambah stok butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang datang harus lebih dari nol.';
  end if;
  if v_harga < 0 then
    raise exception 'Harga beli tidak boleh minus.';
  end if;

  select * into v_baris
    from public.packing
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan packing tidak ditemukan di daftar.';
  end if;

  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values (v_baris.pemilik, p_id, v_tanggal, v_jumlah, v_jumlah, v_harga);

  perform fun.sinkron_packing(p_id);

  select * into v_baris from public.packing where id = p_id;
  return v_baris;
end;
$$;

revoke all on function public.tambah_stok_bahan(uuid, numeric, numeric, date) from public, anon;
grant execute on function public.tambah_stok_bahan(uuid, numeric, numeric, date) to authenticated;
revoke all on function public.tambah_stok_packing(uuid, numeric, numeric, date) from public, anon;
grant execute on function public.tambah_stok_packing(uuid, numeric, numeric, date) to authenticated;
