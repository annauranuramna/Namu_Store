-- Satu nota pembelian barang jadi dapat memuat beberapa baris.
-- Semua baris diproses dalam satu fungsi supaya transaksi batal seluruhnya bila satu baris salah.

create or replace function public.simpan_barang_beli_banyak(
  p_tanggal date,
  p_baris jsonb
) returns jsonb
language plpgsql security definer set search_path = public, fun as $$
declare
  v_baris jsonb;
  v_baris_ke int := 0;
  v_barang public.template;
  v_hasil jsonb := '[]'::jsonb;
begin
  if p_tanggal is null then
    raise exception 'Tanggal pembeliannya belum diisi.';
  end if;
  if jsonb_typeof(p_baris) is distinct from 'array' or jsonb_array_length(p_baris) = 0 then
    raise exception 'Tulis minimal satu barang di nota.';
  end if;

  for v_baris in select value from jsonb_array_elements(p_baris)
  loop
    v_baris_ke := v_baris_ke + 1;
    if jsonb_typeof(v_baris) is distinct from 'object' then
      raise exception 'Baris % tidak terbaca.', v_baris_ke;
    end if;
    begin
      v_barang := public.simpan_barang_beli(
        v_baris ->> 'nama',
        coalesce(v_baris ->> 'varian', ''),
        v_baris ->> 'satuan',
        (v_baris ->> 'harga_jual')::numeric,
        (v_baris ->> 'jumlah')::int,
        (v_baris ->> 'harga')::numeric,
        p_tanggal,
        null,
        null
      );
    exception when others then
      raise exception 'Baris %: %', v_baris_ke, sqlerrm;
    end;
    v_hasil := v_hasil || jsonb_build_array(jsonb_build_object('id', v_barang.id, 'nama', v_barang.nama));
  end loop;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_barang_beli_banyak(date, jsonb) from public, anon;
grant execute on function public.simpan_barang_beli_banyak(date, jsonb) to authenticated;

notify pgrst, 'reload schema';
