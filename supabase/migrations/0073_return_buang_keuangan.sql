-- Rejeck stok dari return bisa berisi komponen Proses 2 atau 3; labelnya harus sama dengan
-- template.jenis (seperti return_urai_bagian), bukan hanya 'jadi'/'setengah'.
alter table public.rejeck_stok drop constraint if exists rejeck_stok_template_jenis_check;
alter table public.rejeck_stok add constraint rejeck_stok_template_jenis_check
  check (template_jenis in ('jadi', 'setengah', 'setengah2', 'setengah3'));

-- Daftar barang yang dibuang dari return, siap dipakai hitungan kerugian di keuangan.
-- Setengah dan bahan sudah tercatat di rejeck_stok/rejeck_bahan; packing sebelumnya hanya
-- menambah return_barang.rugi tanpa baris sendiri, jadi satu view ini menyatukan ketiganya.
-- Jangan dijumlah bersama rejeck_stok/rejeck_bahan: isinya baris yang sama untuk return.

create or replace view public.v_return_buang with (security_invoker = on) as
select r.pemilik,
       r.id as return_id,
       r.tanggal,
       r.catatan,
       'setengah'::text as jenis,
       u.template_id as stok_id,
       u.template_nama as nama,
       u.template_satuan as satuan,
       u.jumlah,
       u.harga,
       round(u.jumlah * u.harga, 2) as rugi
  from public.return_urai_bagian u
  join public.return_barang r on r.id = u.return_id
 where u.tindakan = 'buang'
union all
select r.pemilik,
       r.id,
       r.tanggal,
       r.catatan,
       'bahan'::text,
       b.bahan_id,
       b.bahan_nama,
       b.bahan_satuan,
       b.jumlah,
       b.harga,
       round(b.jumlah * b.harga, 2)
  from public.return_bagian b
  join public.return_barang r on r.id = b.return_id
 where b.tindakan = 'buang'
union all
select r.pemilik,
       r.id,
       r.tanggal,
       r.catatan,
       'packing'::text,
       p.packing_id,
       p.bahan_nama,
       p.bahan_satuan,
       p.jumlah,
       p.harga,
       round(p.jumlah * p.harga, 2)
  from public.return_packing_bagian p
  join public.return_barang r on r.id = p.return_id
 where p.tindakan = 'buang';

revoke all on public.v_return_buang from public, anon;
grant select on public.v_return_buang to authenticated;

notify pgrst, 'reload schema';
