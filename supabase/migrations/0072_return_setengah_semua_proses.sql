-- Snapshot return ½ jadi sekarang memuat SEMUA tingkat proses, bukan hanya komponen
-- langsung produk. Sebelumnya return hanya menulis baris `return_urai_bagian` untuk komponen
-- Proses 3, sehingga stok komponen Proses 1 dan Proses 2 tidak pernah bertambah walau
-- operator sudah mengisi kolom Baik di Data Return.
--
-- Isinya sama dengan snapshot demo (app/src/lib/demo.ts, snapshotSetengahKirim):
--   * rantai komponen ditelusuri ½ jadi 3 → ½ jadi 2 → ½ jadi 1, pengali menumpuk sepanjang
--     jalur, dan resep yang melingkar dihentikan;
--   * bahan/packing langsung produk ikut tercatat pada tingkat Proses 3;
--   * tiap baris membawa `proses` (1/2/3) supaya Data Return bisa memisahkan tabel per proses;
--   * `lengkap` tetap false kalau ada komponen yang tidak sah atau tidak punya resep.
create or replace function fun.snapshot_return_setengah(
  p_template_id uuid,
  p_pemilik uuid
) returns jsonb
language sql
stable
security definer
set search_path = public, fun
as $$
  with recursive
  rantai as (
    select m.komponen_id as id,
           coalesce(nullif(m.jumlah, 0), 1)::numeric as pengali,
           array[m.komponen_id] as jalur,
           1 as kedalaman
      from public.template_bahan m
     where m.template_id = p_template_id
       and m.komponen_id is not null
    union all
    select m.komponen_id,
           r.pengali * coalesce(nullif(m.jumlah, 0), 1),
           r.jalur || m.komponen_id,
           r.kedalaman + 1
      from rantai r
      join public.template_bahan m on m.template_id = r.id
     where m.komponen_id is not null
       and r.kedalaman < 10
       and not (m.komponen_id = any(r.jalur))
  ),
  komponen as (
    select r.id,
           round(sum(r.pengali), 3) as jumlah_per_barang,
           min(r.kedalaman) as kedalaman
      from rantai r
     group by r.id
  ),
  komponen_info as (
    select k.id,
           k.jumlah_per_barang,
           k.kedalaman,
           t.id as tervalid,
           t.nama,
           t.jenis,
           coalesce(
             (
               select p.hpp_buah
                 from public.produksi p
                where p.template_id = k.id
                  and p.pemilik = p_pemilik
                order by p.tanggal desc, p.dibuat_pada desc, p.id desc
                limit 1
             ),
             fun.hpp_komponen(k.id, 10)
           ) as harga,
           exists (
             select 1 from public.template_bahan m where m.template_id = k.id
           ) as beresep
      from komponen k
      left join public.template t
        on t.id = k.id
       and t.pemilik = p_pemilik
       and t.jenis in ('setengah', 'setengah2', 'setengah3')
  ),
  langsung as (
    select m.urutan,
           m.bahan_id,
           m.komponen_id,
           m.packing_id,
           (case when m.bahan_id is not null then 1 else 0 end
            + case when m.komponen_id is not null then 1 else 0 end
            + case when m.packing_id is not null then 1 else 0 end) as terisi,
           b.id as bahan_valid,
           b.nama as bahan_nama,
           b.satuan as bahan_satuan,
           b.harga as bahan_harga,
           b.isi_per_kemasan,
           pk.id as packing_valid,
           pk.nama as packing_nama,
           pk.satuan as packing_satuan,
           pk.harga as packing_harga,
           case
             when m.bahan_id is not null
              and b.id is not null
              and b.harga is not null
              and ((b.cara_hitung = 'kemasan'
                    and coalesce(m.per_kemasan, b.produk_per_kemasan, 0) > 0)
                   or (b.cara_hitung <> 'kemasan' and m.jumlah > 0))
               then fun.perlu_bahan(
                 b.cara_hitung, coalesce(m.per_kemasan, b.produk_per_kemasan),
                 m.jumlah, 1, b.nama
               )
             when m.packing_id is not null
              and pk.id is not null
              and pk.harga is not null
              and ((pk.cara_hitung = 'kemasan'
                    and coalesce(m.per_kemasan, pk.paket_per_kemasan, 0) > 0)
                   or (pk.cara_hitung <> 'kemasan' and m.jumlah > 0))
               then fun.perlu_bahan(
                 pk.cara_hitung, coalesce(m.per_kemasan, pk.paket_per_kemasan),
                 m.jumlah, 1, pk.nama
               )
             else null
           end as jumlah_per_barang
      from public.template_bahan m
      left join public.bahan b
        on b.id = m.bahan_id and b.pemilik = p_pemilik
      left join public.packing pk
        on pk.id = m.packing_id and pk.pemilik = p_pemilik
     where m.template_id = p_template_id
  ),
  items as (
    select 'setengah'::text as jenis,
           k.id as stok_id,
           k.nama,
           'buah'::text as satuan,
           k.jumlah_per_barang,
           k.harga,
           null::numeric as isi_per_kemasan,
           case k.jenis
             when 'setengah2' then 2
             when 'setengah3' then 3
             else 1
           end as proses,
           k.kedalaman as urutan
      from komponen_info k
    union all
    select 'bahan',
           l.bahan_id,
           l.bahan_nama,
           coalesce(l.bahan_satuan, ''),
           l.jumlah_per_barang,
           l.bahan_harga,
           l.isi_per_kemasan,
           3,
           1000 + l.urutan
      from langsung l
     where l.bahan_id is not null
    union all
    select 'packing',
           l.packing_id,
           l.packing_nama,
           coalesce(l.packing_satuan, ''),
           l.jumlah_per_barang,
           l.packing_harga,
           null::numeric,
           3,
           1000 + l.urutan
      from langsung l
     where l.packing_id is not null
  ),
  hasil as (
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'jenis', i.jenis,
                 'stok_id', i.stok_id,
                 'nama', i.nama,
                 'satuan', i.satuan,
                 'jumlah_per_barang', i.jumlah_per_barang,
                 'harga', i.harga,
                 'proses', i.proses,
                 'isi_per_kemasan', i.isi_per_kemasan
               ) order by i.urutan, i.jenis, i.stok_id
             ),
             '[]'::jsonb
           ) as items,
           count(*) as jumlah
      from items i
  ),
  sah as (
    select
      not exists (
        select 1
          from langsung l
         where l.terisi <> 1
            or (l.komponen_id is not null and not exists (
                  select 1
                    from komponen_info k
                   where k.id = l.komponen_id
                     and k.tervalid is not null
                     and k.jumlah_per_barang > 0
                     and coalesce(k.harga >= 0, false)
                     and k.beresep
                ))
            or (l.bahan_id is not null and (
                  l.bahan_valid is null
                  or not coalesce(l.jumlah_per_barang > 0, false)))
            or (l.packing_id is not null and (
                  l.packing_valid is null
                  or not coalesce(l.jumlah_per_barang > 0, false)))
      )
      and not exists (
        select 1
          from komponen_info k
         where k.tervalid is null
            or not (k.jumlah_per_barang > 0)
            or not coalesce(k.harga >= 0, false)
            or not k.beresep
      ) as ok
  )
  select jsonb_build_object(
           'versi', 1,
           'items', h.items,
           'lengkap', s.ok and h.jumlah > 0
         )
    from hasil h, sah s;
$$;

revoke all on function fun.snapshot_return_setengah(uuid, uuid) from public, anon;

-- Kiriman yang sudah tercatat masih memakai snapshot satu tingkat, sehingga return-nya cuma
-- punya tabel Proses 3. Bekukan ulang supaya return-nya bisa dipecah ke Proses 1/2/3 tanpa
-- mencatat ulang pengiriman. Baris yang resepnya sekarang tidak lengkap dibiarkan memakai
-- snapshot lamanya supaya return yang tadinya bisa tetap bisa.
--
-- Yang diubah hanya kolom snapshot: trigger baris kirim (penjaga stok, HPP, dan penjaga
-- return) dimatikan sebentar karena jumlah, template, dan pembeli tidak ikut berubah. Kalau
-- ada galat, trigger tetap hidup dan seluruh perubahan dibatalkan.
do $$
begin
  alter table public.pengiriman_barang disable trigger user;

  update public.pengiriman_barang b
     set komposisi_setengah_snapshot = fun.snapshot_return_setengah(b.template_id, b.pemilik)
   where coalesce(
           (fun.snapshot_return_setengah(b.template_id, b.pemilik) ->> 'lengkap')::boolean,
           false
         )
     and b.komposisi_setengah_snapshot is distinct from
         fun.snapshot_return_setengah(b.template_id, b.pemilik);

  alter table public.pengiriman_barang enable trigger user;
exception when others then
  begin
    alter table public.pengiriman_barang enable trigger user;
  exception when others then
    null;
  end;
  raise;
end;
$$;

notify pgrst, 'reload schema';
