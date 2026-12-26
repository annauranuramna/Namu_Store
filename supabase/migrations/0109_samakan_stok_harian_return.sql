-- v_stok_harian memakai aturan return yang sama dengan v_barang_jadi:
-- return barang jadi hanya menambah dikembalikan sebesar bagian Baik. Bagian Rusak tidak
-- menambah stok, dan bagian Buang tercatat lewat rejeck_stok. Return jenis lain tetap
-- memakai seluruh jumlah. Baris harian return hanya dibuat bila ada jumlah yang menambah stok.

create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim,
       coalesce(s.terpakai, 0) as terpakai,
       coalesce(m.jumlah, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       coalesce(r.jumlah, 0) as rejeck,
       coalesce(i.jumlah, 0)::int as dikembalikan,
       coalesce(u.jumlah, 0) as urai_masuk
  from (
    select x.tanggal, x.template_id from public.produksi x
    union
    select g.tanggal, b.template_id
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
    union
    select x.tanggal, m.komponen_id
      from public.produksi_setengah m
      join public.produksi x on x.id = m.produksi_id
    union
    select n.tanggal, n.template_id from public.penyesuaian_stok_barang n
    union
    select n.tanggal, n.template_id from public.rejeck_stok n
    union
    select n.tanggal, n.hasil_template_id
      from public.return_barang n
     where n.hasil_template_id is not null
       and (case when n.hasil_tipe = 'barang_jadi'
                 then coalesce(n.baik, n.jumlah)
                 else n.jumlah end) > 0
    union
    select r.tanggal, n.template_id
      from public.return_urai_bagian n
      join public.return_barang r on r.id = n.return_id
     where n.tindakan in ('stok', 'buang')
  ) d
  join public.template t on t.id = d.template_id
  left join (
    select x.tanggal, x.template_id, sum(x.jumlah) as jumlah
      from public.produksi x
     where x.sumber = 'buat'
     group by x.tanggal, x.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
  left join (
    select x.tanggal, x.template_id, sum(x.jumlah) as jumlah
      from public.produksi x
     where x.sumber = 'beli'
     group by x.tanggal, x.template_id
  ) m on m.tanggal = d.tanggal and m.template_id = d.template_id
  left join (
    select g.tanggal, b.template_id, sum(b.jumlah) as jumlah
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
     group by g.tanggal, b.template_id
  ) k on k.tanggal = d.tanggal and k.template_id = d.template_id
  left join (
    select x.tanggal, m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
      join public.produksi x on x.id = m.produksi_id
     group by x.tanggal, m.komponen_id
  ) s on s.tanggal = d.tanggal and s.komponen_id = d.template_id
  left join (
    select n.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.tanggal, n.template_id
  ) a on a.tanggal = d.tanggal and a.template_id = d.template_id
  left join (
    select n.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.rejeck_stok n
     group by n.tanggal, n.template_id
  ) r on r.tanggal = d.tanggal and r.template_id = d.template_id
  left join (
    select n.tanggal, n.hasil_template_id as template_id,
           sum(case when n.hasil_tipe = 'barang_jadi'
                    then coalesce(n.baik, n.jumlah)
                    else n.jumlah end) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.tanggal, n.hasil_template_id
  ) i on i.tanggal = d.tanggal and i.template_id = d.template_id
  left join (
    select r.tanggal, n.template_id, sum(n.jumlah) as jumlah
      from public.return_urai_bagian n
      join public.return_barang r on r.id = n.return_id
     where n.tindakan in ('stok', 'buang')
     group by r.tanggal, n.template_id
  ) u on u.tanggal = d.tanggal and u.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

notify pgrst, 'reload schema';
