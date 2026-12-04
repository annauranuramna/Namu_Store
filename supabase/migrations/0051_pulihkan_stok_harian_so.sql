-- Stok harian harus memuat penyesuaian stock opname pada tanggalnya. Tanpa kolom ini,
-- halaman Produksi gagal dimuat karena v_stok_harian yang dibaca aplikasi tidak cocok.

create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim,
       coalesce(s.terpakai, 0) as terpakai,
       coalesce(m.jumlah, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian
  from (
    select r.tanggal, r.template_id from public.produksi r
    union
    select g.tanggal, b.template_id
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
    union
    select r.tanggal, m.komponen_id
      from public.produksi_setengah m
      join public.produksi r on r.id = m.produksi_id
    union
    select n.tanggal, n.template_id
      from public.penyesuaian_stok_barang n
  ) d
  join public.template t on t.id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     where r.sumber = 'buat'
     group by r.tanggal, r.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     where r.sumber = 'beli'
     group by r.tanggal, r.template_id
  ) m on m.tanggal = d.tanggal and m.template_id = d.template_id
  left join (
    select g.tanggal, b.template_id, sum(b.jumlah) as jumlah
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
     group by g.tanggal, b.template_id
  ) k on k.tanggal = d.tanggal and k.template_id = d.template_id
  left join (
    select r.tanggal, m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
      join public.produksi r on r.id = m.produksi_id
     group by r.tanggal, m.komponen_id
  ) s on s.tanggal = d.tanggal and s.komponen_id = d.template_id
  left join (
    select n.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.tanggal, n.template_id
  ) a on a.tanggal = d.tanggal and a.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

notify pgrst, 'reload schema';
