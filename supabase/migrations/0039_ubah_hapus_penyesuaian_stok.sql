-- 0039_ubah_hapus_penyesuaian_stok.sql
-- Salah input SO boleh dikoreksi. Sampai 0038 penyesuaian hanya bisa ditambah, jadi angka
-- yang keliru harus ditambal dengan SO baru atau lewat SQL manual.
--
-- Kedua fungsi di bawah menjaga aturan yang sama dengan tambah_stok_barang_jadi(): stok
-- tidak boleh menjadi minus. Karena stok berasal dari jumlah catatan, menghapus SO positif
-- mengurangi stok dan menghapus SO negatif menambah stok; keduanya dihitung ulang dulu di
-- dalam satu transaksi sebelum barisnya disentuh.

create or replace function public.ubah_penyesuaian_stok_barang(
  p_id uuid,
  p_jumlah int,
  p_harga numeric,
  p_tanggal date default null,
  p_catatan text default ''
)
returns public.penyesuaian_stok_barang
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.penyesuaian_stok_barang;
  v_stok numeric;
  v_hasil public.penyesuaian_stok_barang;
begin
  if v_uid is null then
    raise exception 'Mengubah penyesuaian stok butuh akun yang login.';
  end if;

  if p_jumlah is null or p_jumlah = 0 then
    raise exception 'Jumlah penyesuaian tidak boleh nol.'
      using hint = 'Tulis angka positif untuk menambah, negatif untuk mengurangi.';
  end if;

  if p_harga is null or p_harga < 0 then
    raise exception 'Harga per satuan tidak boleh minus.';
  end if;

  select * into v_lama from public.penyesuaian_stok_barang where id = p_id;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;
  if not (v_lama.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan penyesuaian ini bukan milik akun yang login.'
      using hint = 'Minta admin yang mencatatnya untuk mengoreksi.';
  end if;

  -- Stok saat ini sudah memuat angka lama; angka baru menggantikannya, bukan menambah.
  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;

  if coalesce(v_stok, 0) - v_lama.jumlah + p_jumlah < 0 then
    raise exception 'Stok tinggal %, perubahan ini akan membuatnya minus.',
      fun.angka_id(coalesce(v_stok, 0))
      using hint = 'Kurangi angka penyesuaiannya.';
  end if;

  update public.penyesuaian_stok_barang
     set jumlah = p_jumlah,
         harga = round(p_harga, 2),
         tanggal = coalesce(p_tanggal, tanggal),
         catatan = trim(coalesce(p_catatan, ''))
   where id = p_id
  returning * into v_hasil;

  return v_hasil;
end;
$$;

-- Menghapus SO mengembalikan stok ke angka sebelum SO itu dicatat.
create or replace function public.hapus_penyesuaian_stok_barang(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.penyesuaian_stok_barang;
  v_stok numeric;
begin
  if v_uid is null then
    raise exception 'Menghapus penyesuaian stok butuh akun yang login.';
  end if;

  select * into v_lama from public.penyesuaian_stok_barang where id = p_id;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;
  if not (v_lama.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan penyesuaian ini bukan milik akun yang login.'
      using hint = 'Minta admin yang mencatatnya untuk mengoreksi.';
  end if;

  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;

  if coalesce(v_stok, 0) - v_lama.jumlah < 0 then
    raise exception 'Stok tinggal %, menghapus penyesuaian % akan membuatnya minus.',
      fun.angka_id(coalesce(v_stok, 0)), fun.angka_id(v_lama.jumlah)
      using hint = 'Catat SO penambah dulu, baru hapus catatan ini.';
  end if;

  delete from public.penyesuaian_stok_barang where id = p_id;
end;
$$;

revoke all on function public.ubah_penyesuaian_stok_barang(uuid, int, numeric, date, text) from public, anon;
grant execute on function public.ubah_penyesuaian_stok_barang(uuid, int, numeric, date, text) to authenticated;
revoke all on function public.hapus_penyesuaian_stok_barang(uuid) from public, anon;
grant execute on function public.hapus_penyesuaian_stok_barang(uuid) to authenticated;

notify pgrst, 'reload schema';
