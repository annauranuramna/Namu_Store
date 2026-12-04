-- Template Paket opsional untuk kiriman baru. Pertahankan pemeriksaan stok dan kepemilikan
-- yang lain dari helper 0042; ubah hanya guard yang sebelumnya menolak paket_id kosong.
do $$
declare
  v_definisi text;
  v_lama text := $lama$
if v_baris.paket_id is null then
      if v_baris.id is null then
        raise exception 'Format paket untuk barang "%" belum dipilih.', v_nama
          using hint = 'Buat dulu formatnya di menu Format Paket, lalu pilih di baris ini.';
      end if;
      v_paket_ke := 1;
    else
$lama$;
  v_baru text := $baru$
if v_baris.paket_id is null then
      v_paket_ke := 1;
    else
$baru$;
begin
  v_lama := replace(btrim(v_lama, E'\r\n'), E'\r\n', E'\n');
  v_baru := replace(btrim(v_baru, E'\r\n'), E'\r\n', E'\n');
  v_definisi := pg_get_functiondef('fun.periksa_barang_kirim(jsonb, uuid)'::regprocedure);
  if position(v_lama in v_definisi) = 0 then
    raise exception 'Guard Template Paket 0042 tidak ditemukan; migrasi opsional tidak diterapkan.';
  end if;
  execute replace(v_definisi, v_lama, v_baru);
end;
$$;
