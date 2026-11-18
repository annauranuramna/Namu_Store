alter table public.template
  add column nama_barang text not null default '',
  add column varian text not null default '',
  add column satuan text not null default 'pcs';

update public.template set nama_barang = nama where dibeli;

create or replace function fun.jaga_satuan_barang_beli() returns trigger
language plpgsql security definer set search_path = public, fun as $$
begin
  if old.dibeli and new.satuan is distinct from old.satuan
     and exists (select 1 from public.produksi where template_id = old.id) then
    raise exception 'Satuan barang yang sudah memiliki transaksi tidak boleh diubah.';
  end if;
  return new;
end;
$$;
revoke all on function fun.jaga_satuan_barang_beli() from public, anon;
create trigger jaga_satuan_barang_beli before update on public.template
for each row execute function fun.jaga_satuan_barang_beli();

create or replace function public.simpan_barang_beli(
  p_nama text,
  p_varian text,
  p_satuan text,
  p_harga_jual numeric,
  p_jumlah int default null,
  p_harga numeric default null,
  p_tanggal date default null,
  p_template_id uuid default null,
  p_catatan text default null
) returns public.template
language plpgsql security definer set search_path = public, fun as $$
declare
  v_uid uuid := auth.uid();
  v_barang public.template;
  v_nama text := btrim(coalesce(p_nama, ''));
  v_varian text := btrim(coalesce(p_varian, ''));
  v_satuan text := lower(btrim(coalesce(p_satuan, '')));
  v_label text;
begin
  if v_uid is null then
    raise exception 'Catatan barang beli butuh akun yang login.';
  end if;
  if v_nama = '' then raise exception 'Nama barangnya belum diisi.'; end if;
  if v_satuan = '' then raise exception 'Satuan barangnya belum diisi.'; end if;
  if p_harga_jual is null or p_harga_jual < 0 then
    raise exception 'Harga jual harus angka dan tidak minus.';
  end if;
  if p_jumlah is not null then
    if p_jumlah <= 0 then raise exception 'Jumlah masuk harus lebih dari nol.'; end if;
    if p_harga is null or p_harga < 0 then raise exception 'Harga beli harus angka dan tidak minus.'; end if;
    if p_tanggal is null then raise exception 'Tanggal pembeliannya belum diisi.'; end if;
  elsif p_template_id is null then
    raise exception 'Jumlah masuk harus lebih dari nol.';
  end if;

  if p_template_id is not null then
    select * into v_barang from public.template
     where id = p_template_id and pemilik = v_uid and dibeli and jenis = 'jadi'
     for update;
    if not found then raise exception 'Barang beli tidak ditemukan.'; end if;
  else
    select * into v_barang from public.template
     where pemilik = v_uid and dibeli and jenis = 'jadi'
       and lower(nama_barang) = lower(v_nama) and lower(varian) = lower(v_varian)
     for update;
  end if;

  -- Nama lengkap tetap dipakai pemilih komponen dan snapshot pengiriman agar varian tidak tertukar.
  v_label := v_nama || case when v_varian = '' then '' else ' (' || v_varian || ')' end;
  if v_barang.id is null then
    insert into public.template(nama, nama_barang, varian, satuan, harga_jual, catatan, jenis, dibeli, pemilik)
    values(v_label, v_nama, v_varian, v_satuan, p_harga_jual, coalesce(p_catatan, ''), 'jadi', true, v_uid)
    returning * into v_barang;
  else
    update public.template set nama = v_label, nama_barang = v_nama, varian = v_varian,
      satuan = v_satuan, harga_jual = p_harga_jual, catatan = coalesce(p_catatan, catatan)
    where id = v_barang.id returning * into v_barang;
  end if;
  if p_jumlah is not null then
    perform public.catat_barang_masuk(v_barang.id, p_jumlah, p_harga, p_tanggal, p_catatan);
  end if;
  return v_barang;
end;
$$;
revoke all on function public.simpan_barang_beli(text, text, text, numeric, int, numeric, date, uuid, text) from public, anon;
grant execute on function public.simpan_barang_beli(text, text, text, numeric, int, numeric, date, uuid, text) to authenticated;
notify pgrst, 'reload schema';
