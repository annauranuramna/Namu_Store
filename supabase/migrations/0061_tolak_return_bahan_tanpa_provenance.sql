create or replace function fun.jaga_return_bahan_tanpa_provenance()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_jenis text;
begin
  if new.hasil_tipe <> 'bahan' then
    return new;
  end if;

  select t.jenis into v_jenis
    from public.pengiriman_barang b
    join public.template t on t.id = b.template_id
   where b.id = new.pengiriman_barang_id;

  if v_jenis = 'jadi' then
    raise exception 'Kiriman ini tidak menyimpan komposisi produksi atau rincian paket yang dipakai. Catat return barang jadi secara utuh.';
  end if;

  return new;
end;
$$;

revoke all on function fun.jaga_return_bahan_tanpa_provenance() from public, anon;

drop trigger if exists return_barang_jaga_provenance on public.return_barang;
create trigger return_barang_jaga_provenance
  before insert or update of pengiriman_barang_id, hasil_tipe on public.return_barang
  for each row execute function fun.jaga_return_bahan_tanpa_provenance();
