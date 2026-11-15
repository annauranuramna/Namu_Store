-- 0022_stok_masuk_hpp.sql
-- Tiga hal yang saling berkaitan:
--
-- 1. Tambah stok tanpa menjumlah sendiri. User cuma menulis jumlah yang datang dan harga
--    belinya; harga bahan berubah jadi harga rata-rata (nilai stok lama + nilai barang datang,
--    dibagi seluruh jumlah). Ini yang membuat HPP produksi ikut menyesuaikan saat harga naik,
--    tanpa harus mengoreksi stok secara manual.
--
-- 2. HPP dibekukan di baris kirim. Sebelumnya laporan menghitung ulang HPP dengan harga hari
--    ini, jadi laporan bulan lalu berubah setiap harga bahan naik. Sekarang angka HPP dikunci
--    saat baris kirim lahir (barang + bekal packing) dan laporan tinggal membaca angka itu.
--
-- 3. View stok harian: produksi dan kirim per tanggal, untuk tab Stock Barang yang bisa
--    disaring 7 hari / sebulan / rentang sendiri.

-- === 1. Tambah stok dengan harga rata-rata ===
create or replace function public.tambah_stok_bahan(p_id uuid, p_jumlah numeric, p_harga numeric)
returns public.bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris public.bahan;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_harga numeric := round(coalesce(p_harga, 0), 2);
  v_total numeric;
  v_rata numeric;
begin
  if auth.uid() is null then
    raise exception 'Tambah stok butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang datang harus lebih dari nol.';
  end if;
  if v_harga < 0 then
    raise exception 'Harga beli tidak boleh minus.';
  end if;

  select * into v_baris
    from public.bahan
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
  end if;

  v_total := v_baris.kuantitas + v_jumlah;
  -- Nilai stok lama + nilai barang datang, dibagi seluruh jumlah. Dibulatkan ke sen supaya
  -- sama dengan kolom harganya; selisih pembulatan itu yang membuat 16.818,18 bisa dibaca.
  v_rata := case
    when v_total > 0 then round((v_baris.kuantitas * v_baris.harga + v_jumlah * v_harga) / v_total, 2)
    else v_baris.harga
  end;

  update public.bahan
     set kuantitas = v_total,
         harga = v_rata
   where id = p_id
  returning * into v_baris;

  return v_baris;
end;
$$;

create or replace function public.tambah_stok_packing(p_id uuid, p_jumlah numeric, p_harga numeric)
returns public.packing
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris public.packing;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_harga numeric := round(coalesce(p_harga, 0), 2);
  v_total numeric;
  v_rata numeric;
begin
  if auth.uid() is null then
    raise exception 'Tambah stok butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah barang datang harus lebih dari nol.';
  end if;
  if v_harga < 0 then
    raise exception 'Harga beli tidak boleh minus.';
  end if;

  select * into v_baris
    from public.packing
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan packing tidak ditemukan di daftar.';
  end if;

  v_total := v_baris.kuantitas + v_jumlah;
  v_rata := case
    when v_total > 0 then round((v_baris.kuantitas * v_baris.harga + v_jumlah * v_harga) / v_total, 2)
    else v_baris.harga
  end;

  update public.packing
     set kuantitas = v_total,
         harga = v_rata
   where id = p_id
  returning * into v_baris;

  return v_baris;
end;
$$;

revoke all on function public.tambah_stok_bahan(uuid, numeric, numeric) from public, anon;
grant execute on function public.tambah_stok_bahan(uuid, numeric, numeric) to authenticated;
revoke all on function public.tambah_stok_packing(uuid, numeric, numeric) from public, anon;
grant execute on function public.tambah_stok_packing(uuid, numeric, numeric) to authenticated;

-- === 2. HPP beku di baris kirim ===
alter table public.pengiriman_barang
  add column if not exists hpp_buah numeric(14, 2) not null default 0,
  add column if not exists hpp_total numeric(16, 2) not null default 0;

comment on column public.pengiriman_barang.hpp_buah is
  'HPP 1 barang bekas produksi, dibekukan saat baris kirim lahir.';
comment on column public.pengiriman_barang.hpp_total is
  'HPP seluruh baris kirim: hpp_buah x jumlah + bekal packing yang terpakai.';

-- Diisi oleh pemicu supaya catat_pengiriman, ubah_pengiriman, dan tulisan langsung memakai
-- aturan yang sama. Baris yang angkanya tidak berubah tidak dihitung ulang — HPP yang sudah
-- dibekukan tidak boleh bergeser cuma karena urutan atau dusnya disusun ulang.
create or replace function fun.isi_hpp_kirim() returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_hpp numeric;
  v_bekal numeric := 0;
begin
  if tg_op = 'UPDATE'
     and new.template_id = old.template_id
     and new.jumlah = old.jumlah
     and new.paket_id is not distinct from old.paket_id
     and new.jumlah_paket = old.jumlah_paket then
    new.hpp_buah := old.hpp_buah;
    new.hpp_total := old.hpp_total;
    return new;
  end if;

  -- Harga pokok yang benar-benar keluar dari gudang: rata-rata semua catatan produksi produk
  -- ini, bukan harga bahan hari ini. Produksi yang sudah lewat tidak berubah angkanya.
  select round(sum(p.hpp_total) / nullif(sum(p.jumlah), 0), 2)
    into v_hpp
    from public.produksi p
   where p.template_id = new.template_id
     and p.pemilik = coalesce(new.pemilik, auth.uid());

  if new.paket_id is not null then
    select coalesce(sum(m.jumlah * pk.harga), 0) * new.jumlah_paket
      into v_bekal
      from public.template_packing_bagian m
      join public.packing pk on pk.id = m.packing_id
     where m.paket_id = new.paket_id;
  end if;

  new.hpp_buah := coalesce(v_hpp, 0);
  new.hpp_total := round(coalesce(v_hpp, 0) * new.jumlah + coalesce(v_bekal, 0), 2);
  return new;
end;
$$;

drop trigger if exists pengiriman_barang_isi_hpp on public.pengiriman_barang;
create trigger pengiriman_barang_isi_hpp before insert or update on public.pengiriman_barang
  for each row execute function fun.isi_hpp_kirim();

revoke all on function fun.isi_hpp_kirim() from public, anon;

-- Sekali saja: kiriman yang sudah ada diberi HPP dari rata-rata produksi dan harga packing
-- yang berlaku sekarang. Setelah ini baris itu tidak dihitung ulang lagi.
update public.pengiriman_barang b
   set hpp_buah = coalesce((
         select round(sum(p.hpp_total) / nullif(sum(p.jumlah), 0), 2)
           from public.produksi p
          where p.template_id = b.template_id
            and p.pemilik = b.pemilik
       ), 0)
 where b.hpp_buah = 0
   and b.hpp_total = 0;

update public.pengiriman_barang b
   set hpp_total = round(
         b.hpp_buah * b.jumlah
         + coalesce((
             select sum(m.jumlah * pk.harga) * b.jumlah_paket
               from public.template_packing_bagian m
               join public.packing pk on pk.id = m.packing_id
              where m.paket_id = b.paket_id
           ), 0),
         2)
 where b.hpp_total = 0;

-- === 3. Stok harian per produk ===
-- Satu baris = satu tanggal + satu produk, berisi yang diproduksi dan yang dikirim hari itu.
-- Tanggal yang cuma punya salah satunya tetap muncul dengan angka 0 di sisi lainnya.
create or replace view public.v_stok_harian with (security_invoker = on) as
select d.tanggal,
       d.template_id,
       t.nama as template_nama,
       coalesce(p.jumlah, 0)::int as diproduksi,
       coalesce(k.jumlah, 0)::int as dikirim
  from (
    select r.tanggal, r.template_id from public.produksi r
    union
    select g.tanggal, b.template_id
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
  ) d
  join public.template t on t.id = d.template_id
  left join (
    select r.tanggal, r.template_id, sum(r.jumlah) as jumlah
      from public.produksi r
     group by r.tanggal, r.template_id
  ) p on p.tanggal = d.tanggal and p.template_id = d.template_id
  left join (
    select g.tanggal, b.template_id, sum(b.jumlah) as jumlah
      from public.pengiriman_barang b
      join public.pengiriman g on g.id = b.pengiriman_id
     group by g.tanggal, b.template_id
  ) k on k.tanggal = d.tanggal and k.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;
