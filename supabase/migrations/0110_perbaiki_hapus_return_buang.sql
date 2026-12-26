-- Pisahkan pembersihan rejeck_stok dari pemicu jaga_stok_return.
-- Sebelumnya jaga_stok_return (BEFORE DELETE) menghapus rejeck_stok yang ditunjuk
-- return_barang.rejeck_stok_id. FK rejeck_stok_id ON DELETE SET NULL lalu mengubah baris
-- return_barang yang sedang dihapus, sehingga Postgres menolak penghapusan.
-- Pemeriksaan stok tetap di BEFORE DELETE; penghapusan rejeck dipindah ke AFTER DELETE.

create or replace function fun.jaga_stok_return()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_stok numeric;
begin
  if old.hasil_template_id is null then
    return old;
  end if;

  select t.nama into v_nama
    from public.template t
   where t.id = old.hasil_template_id
     and t.pemilik = old.pemilik
   for update;
  if not found then
    raise exception 'Barang tujuan return sudah tidak ada di template.';
  end if;

  select coalesce(v.stok, 0) into v_stok
    from public.v_barang_jadi v
   where v.template_id = old.hasil_template_id;
  if v_stok - coalesce(old.baik, old.jumlah) < 0 then
    raise exception 'Stok "%" tinggal %, barang return ini % sudah dipakai atau dikirim. Tambahkan stoknya dulu sebelum menghapus catatan.',
      v_nama, fun.angka_id(v_stok), fun.angka_id(coalesce(old.baik, old.jumlah)::numeric)
      using hint = 'Catat stok masuk atau koreksi pemakaiannya sebelum menghapus return.';
  end if;
  return old;
end;
$$;

revoke all on function fun.jaga_stok_return() from public, anon;

create or replace function fun.hapus_rejeck_return()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if old.rejeck_stok_id is not null then
    delete from public.rejeck_stok where id = old.rejeck_stok_id;
  end if;
  return old;
end;
$$;

revoke all on function fun.hapus_rejeck_return() from public, anon;

drop trigger if exists return_barang_hapus_rejeck on public.return_barang;
create trigger return_barang_hapus_rejeck
  after delete on public.return_barang
  for each row execute function fun.hapus_rejeck_return();

notify pgrst, 'reload schema';
