-- 0016_stok_barang.sql
-- Stok barang jadi.
--
-- Angka stok TIDAK disimpan di kolom mana pun. Yang disimpan tetap catatannya:
-- produksi memasukkan, pengiriman mengeluarkan. Stok diturunkan dari kedua catatan itu
-- lewat satu view, jadi tidak ada kolom "jumlah" kedua yang bisa bocor dari catatan
-- aslinya dan tidak ada yang perlu dirutinkan supaya tetap cocok.
--
-- Barang yang balik lewat Data Return tidak menambah stok barang jadi: yang balik itu
-- dibongkar jadi bahan, jadi yang naik adalah stok bahan di Daftar Bahan (bagian yang
-- masih bagus) — bukan stok celengannya.

create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) - coalesce(k.dikirim, 0))::int as stok
  from public.template t
  left join (
    select r.template_id, sum(r.jumlah) as diproduksi
      from public.produksi r
     group by r.template_id
  ) p on p.template_id = t.id
  left join (
    select s.template_id, sum(s.jumlah) as dikirim
      from public.pengiriman s
     group by s.template_id
  ) k on k.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

-- Pengiriman tidak boleh menghabiskan stok: sama seperti rejeck bahan, yang boleh keluar
-- cuma sebanyak yang benar-benar ada di gudang. Sisa dihitung dari catatan lain untuk
-- template yang sama, jadi dua pengiriman di hari yang sama tidak bisa saling menembus.
create or replace function fun.jaga_stok_jadi() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
  v_diproduksi int := 0;
  v_dikirim int := 0;
  v_sisa int;
begin
  -- Template palsu tidak diproses di sini: foreign key di tabel pengiriman yang menolak,
  -- jadi pesannya tetap satu macam untuk semua tulisan yang menunjuk template kosong.
  select t.nama into v_nama from public.template t where t.id = new.template_id;
  if not found then
    return new;
  end if;

  select coalesce(sum(r.jumlah), 0) into v_diproduksi
    from public.produksi r where r.template_id = new.template_id;

  select coalesce(sum(s.jumlah), 0) into v_dikirim
    from public.pengiriman s
   where s.template_id = new.template_id and s.id <> new.id;

  v_sisa := v_diproduksi - v_dikirim;

  if new.jumlah > v_sisa then
    raise exception 'Stok "%" tinggal %, tidak cukup untuk mengirim % buah',
      v_nama, fun.angka_id(v_sisa::numeric), fun.angka_id(new.jumlah::numeric)
      using hint = 'Catat produksinya dulu, atau kurangi jumlah yang dikirim.';
  end if;

  return new;
end;
$$;

create trigger pengiriman_jaga_stok before insert or update on public.pengiriman
  for each row execute function fun.jaga_stok_jadi();

revoke all on function fun.jaga_stok_jadi() from public, anon;
