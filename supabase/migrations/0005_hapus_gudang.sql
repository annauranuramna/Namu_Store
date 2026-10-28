-- Gudang tanpa riwayat stok boleh dihapus permanen beserta raknya.
-- Gudang yang sudah punya mutasi hanya dinonaktifkan agar riwayat tidak hilang.

create function public.hapus_gudang(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, fun as
$$
declare
  v_kode text;
  v_mutasi bigint;
  v_rak bigint;
begin
  if not fun.adalah_admin() then
    raise exception 'Hanya admin yang bisa menghapus gudang';
  end if;

  select kode into v_kode from public.gudang where id = p_id;
  if not found then
    raise exception 'Gudang tidak ditemukan';
  end if;

  select count(*) into v_mutasi from public.mutasi where gudang_id = p_id;
  select count(*) into v_rak from public.lokasi where gudang_id = p_id;

  if v_mutasi > 0 then
    update public.gudang set aktif = false where id = p_id;
    return jsonb_build_object('dihapus', false, 'rak', v_rak, 'mutasi', v_mutasi);
  end if;

  delete from public.lokasi where gudang_id = p_id;
  delete from public.gudang where id = p_id;
  return jsonb_build_object('dihapus', true, 'rak', v_rak, 'mutasi', 0);
end
$$;

revoke all on function public.hapus_gudang(uuid) from public, anon;
grant execute on function public.hapus_gudang(uuid) to authenticated;
