-- Tolak HPP nol pada catatan baru, tetapi biarkan koreksi catatan lama mempertahankan HPP-nya.
create or replace function fun.jaga_hpp_so_positif()
returns trigger
language plpgsql
set search_path = public, fun
as $$
begin
  if new.harga is null or new.harga <= 0 then
    raise exception 'HPP per satuan harus lebih dari nol.';
  end if;
  return new;
end;
$$;

drop trigger if exists jaga_hpp_so_positif on public.penyesuaian_stok_barang;
create trigger jaga_hpp_so_positif
  before insert on public.penyesuaian_stok_barang
  for each row execute function fun.jaga_hpp_so_positif();
