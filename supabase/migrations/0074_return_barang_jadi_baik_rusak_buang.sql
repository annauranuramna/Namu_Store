-- Return barang jadi utuh bisa dibagi menjadi Baik (masuk stok), Rusak (menunggu perbaikan),
-- dan Buang (cost reject). Sebelumnya return barang jadi hanya menambah stok utuh.

alter table public.return_barang
  add column if not exists baik int check (baik >= 0),
  add column if not exists rusak int not null default 0 check (rusak >= 0),
  add column if not exists buang int not null default 0 check (buang >= 0),
  add column if not exists rejeck_stok_id uuid references public.rejeck_stok (id) on delete set null;

-- Baris lama: seluruh jumlah dianggap Baik.
update public.return_barang
   set baik = jumlah
 where hasil_tipe = 'barang_jadi'
   and (baik is null or (baik = 0 and jumlah > 0))
   and jumlah > 0;

-- Stok view hanya menambah bagian Baik dari return barang jadi.
drop view if exists public.v_barang_jadi;
create view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0) + coalesce(i.jumlah, 0) + coalesce(u.jumlah, 0)
        - coalesce(r.dibuang, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       t.stok_minimum,
       coalesce(r.dibuang, 0) as rejeck,
       coalesce(i.jumlah, 0)::int as dikembalikan,
       coalesce(u.jumlah, 0) as urai_masuk
  from public.template t
  left join (
    select r.template_id, sum(r.jumlah) as diproduksi
      from public.produksi r
     where r.sumber = 'buat'
     group by r.template_id
  ) p on p.template_id = t.id
  left join (
    select r.template_id, sum(r.jumlah) as masuk
      from public.produksi r
     where r.sumber = 'beli'
     group by r.template_id
  ) m on m.template_id = t.id
  left join (
    select b.template_id, sum(b.jumlah) as dikirim
      from public.pengiriman_barang b
     group by b.template_id
  ) k on k.template_id = t.id
  left join (
    select m.komponen_id, sum(m.terpakai) as terpakai
      from public.produksi_setengah m
     group by m.komponen_id
  ) s on s.komponen_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as jumlah
      from public.penyesuaian_stok_barang n
     group by n.template_id
  ) a on a.template_id = t.id
  left join (
    select n.hasil_template_id as template_id,
           sum(case when n.hasil_tipe = 'barang_jadi' then coalesce(n.baik, n.jumlah) else n.jumlah end) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.hasil_template_id
  ) i on i.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as jumlah
      from public.return_urai_bagian n
     where n.tindakan in ('stok', 'buang')
     group by n.template_id
  ) u on u.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as dibuang
      from public.rejeck_stok n
     group by n.template_id
  ) r on r.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

-- Catat return barang jadi dengan pembagian Baik/Rusak/Buang.
create or replace function public.catat_return_barang_jadi(
  p_pengiriman_barang_id uuid,
  p_baik int default 0,
  p_rusak int default 0,
  p_buang int default 0,
  p_tanggal date default current_date,
  p_catatan text default ''
) returns public.return_barang
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_kirim record;
  v_balik int;
  v_sisa int;
  v_total int;
  v_hpp numeric;
  v_rejeck_id uuid;
  v_hasil public.return_barang;
begin
  if v_uid is null then
    raise exception 'Catatan return butuh akun yang login.';
  end if;
  if coalesce(p_baik, 0) < 0 or coalesce(p_rusak, 0) < 0 or coalesce(p_buang, 0) < 0 then
    raise exception 'Jumlah Baik, Rusak, dan Buang tidak boleh minus.';
  end if;
  v_total := coalesce(p_baik, 0) + coalesce(p_rusak, 0) + coalesce(p_buang, 0);
  if v_total <= 0 then
    raise exception 'Tulis dulu jumlah yang di-return.';
  end if;

  select b.jumlah, b.template_id, b.template_nama, coalesce(b.hpp_buah, 0) as hpp_buah,
         b.pemilik, t.jenis
    into v_kirim
    from public.pengiriman_barang b
    join public.template t on t.id = b.template_id
   where b.id = p_pengiriman_barang_id
     and b.pemilik = v_uid
   for update of b, t;
  if not found then
    raise exception 'Barang kiriman tidak ditemukan di Data Pengiriman.';
  end if;
  if v_kirim.jenis <> 'jadi' then
    raise exception 'Pembagian Baik/Rusak/Buang hanya untuk kiriman barang jadi.';
  end if;

  select coalesce(sum(r.jumlah), 0)::int into v_balik
    from public.return_barang r
   where r.pengiriman_barang_id = p_pengiriman_barang_id;
  v_sisa := v_kirim.jumlah - v_balik;
  if v_total > v_sisa then
    raise exception 'Pengiriman ini % buah, sudah dicatat return % buah, sisa yang bisa di-return % buah.',
      v_kirim.jumlah, v_balik, v_sisa;
  end if;

  v_hpp := v_kirim.hpp_buah;

  if coalesce(p_buang, 0) > 0 then
    insert into public.rejeck_stok
      (pemilik, template_id, template_nama, template_jenis, tanggal, jumlah, harga, alasan, pencatat_id)
    values
      (v_kirim.pemilik, v_kirim.template_id, v_kirim.template_nama, 'jadi',
       coalesce(p_tanggal, current_date), p_buang, v_hpp,
       case when trim(coalesce(p_catatan, '')) <> '' then trim(p_catatan)
            else 'Bagian dari return ' || v_kirim.template_nama end,
       v_uid)
    returning id into v_rejeck_id;
  end if;

  insert into public.return_barang
    (tanggal, pengiriman_barang_id, jumlah, catatan, pencatat_id, pemilik,
     hasil_tipe, hasil_template_id, hasil_template_nama, hasil_hpp_buah,
     baik, rusak, buang, rugi, rejeck_stok_id)
  values
    (coalesce(p_tanggal, current_date), p_pengiriman_barang_id, v_total,
     trim(coalesce(p_catatan, '')), v_uid, v_kirim.pemilik,
     'barang_jadi', v_kirim.template_id, v_kirim.template_nama, v_hpp,
     coalesce(p_baik, 0), coalesce(p_rusak, 0), coalesce(p_buang, 0),
     round(coalesce(p_buang, 0) * v_hpp, 2), v_rejeck_id)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_return_barang_jadi(uuid, int, int, int, date, text) from public, anon;
grant execute on function public.catat_return_barang_jadi(uuid, int, int, int, date, text) to authenticated;

-- Pemicu pengaman: abaikan baris return tanpa barang tujuan (perbaiki/rejeck).

-- Pemicu pengaman: hapus rejeck_stok terkait saat return dihapus.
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
    if old.rejeck_stok_id is not null then
      delete from public.rejeck_stok where id = old.rejeck_stok_id;
    end if;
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
  if old.rejeck_stok_id is not null then
    delete from public.rejeck_stok where id = old.rejeck_stok_id;
  end if;
  return old;
end;
$$;

revoke all on function fun.jaga_stok_return() from public, anon;

notify pgrst, 'reload schema';
