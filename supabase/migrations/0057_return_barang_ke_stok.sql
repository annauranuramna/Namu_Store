-- Barang return utuh bisa kembali ke stok barang jadi atau dialihkan ke stok ½ jadi.
-- Saldo tetap dihitung dari catatan return, bukan dari angka stok yang ditulis langsung.

alter table public.return_barang
  add column hasil_tipe text not null default 'bahan'
    check (hasil_tipe in ('bahan', 'barang_jadi', 'setengah')),
  add column hasil_template_id uuid references public.template (id) on delete restrict,
  add column hasil_template_nama text not null default '',
  add column hasil_hpp_buah numeric(14, 2) not null default 0 check (hasil_hpp_buah >= 0),
  add constraint return_barang_hasil_sesuai check (
    (hasil_tipe = 'bahan' and hasil_template_id is null and hasil_template_nama = '')
    or
    (hasil_tipe <> 'bahan' and hasil_template_id is not null and hasil_template_nama <> '')
  );

create index return_barang_hasil_template_idx
  on public.return_barang (hasil_template_id) where hasil_template_id is not null;

-- Return menambah saldo barang sesuai jenis dan tujuan yang dicatat.
create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0) + coalesce(i.jumlah, 0) - coalesce(r.dibuang, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       t.stok_minimum,
       coalesce(r.dibuang, 0) as rejeck,
       coalesce(i.jumlah, 0)::int as dikembalikan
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
    select n.hasil_template_id as template_id, sum(n.jumlah) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.hasil_template_id
  ) i on i.template_id = t.id
  left join (
    select n.template_id, sum(n.jumlah) as dibuang
      from public.rejeck_stok n
     group by n.template_id
  ) r on r.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

-- Return barang ikut tercatat pada laporan stok harian.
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
       coalesce(i.jumlah, 0)::int as dikembalikan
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
    select n.tanggal, n.hasil_template_id as template_id, sum(n.jumlah) as jumlah
      from public.return_barang n
     where n.hasil_template_id is not null
     group by n.tanggal, n.hasil_template_id
  ) i on i.tanggal = d.tanggal and i.template_id = d.template_id;

grant select on public.v_stok_harian to authenticated;
revoke all on public.v_stok_harian from anon, public;

create or replace function public.catat_return_stok(
  p_pengiriman_barang_id uuid,
  p_jumlah int,
  p_hasil_tipe text,
  p_template_tujuan uuid default null,
  p_tanggal date default current_date,
  p_catatan text default ''
)
returns public.return_barang
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_kirim record;
  v_tujuan_id uuid;
  v_tujuan_nama text;
  v_balik int;
  v_hasil public.return_barang;
begin
  if v_uid is null then
    raise exception 'Catatan return butuh akun yang login.';
  end if;
  if p_jumlah is null or p_jumlah <= 0 then
    raise exception 'Jumlah return harus lebih dari nol.';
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

  select coalesce(sum(r.jumlah), 0)::int into v_balik
    from public.return_barang r
   where r.pengiriman_barang_id = p_pengiriman_barang_id;
  if p_jumlah > v_kirim.jumlah - v_balik then
    raise exception 'Pengiriman ini % buah, sudah dicatat return % buah, sisa yang bisa di-return % buah.',
      v_kirim.jumlah, v_balik, v_kirim.jumlah - v_balik;
  end if;

  if p_hasil_tipe = 'barang_jadi' then
    if v_kirim.jenis <> 'jadi' then
      raise exception 'Barang yang dikirim bukan barang jadi.';
    end if;
    v_tujuan_id := v_kirim.template_id;
    v_tujuan_nama := v_kirim.template_nama;
  elsif p_hasil_tipe = 'setengah' then
    if p_template_tujuan is null then
      raise exception 'Pilih barang setengah jadi yang akan menerima barang return.';
    end if;
    select t.id, t.nama into v_tujuan_id, v_tujuan_nama
      from public.template t
     where t.id = p_template_tujuan
       and t.pemilik = v_uid
       and t.jenis in ('setengah', 'setengah2', 'setengah3')
     for update;
    if not found then
      raise exception 'Barang tujuan tidak ditemukan atau bukan barang setengah jadi.';
    end if;
  else
    raise exception 'Pilih hasil return: barang jadi atau barang setengah jadi.';
  end if;

  insert into public.return_barang
    (tanggal, pengiriman_barang_id, jumlah, catatan, pencatat_id, pemilik,
     hasil_tipe, hasil_template_id, hasil_template_nama, hasil_hpp_buah)
  values
    (coalesce(p_tanggal, current_date), p_pengiriman_barang_id, p_jumlah,
     trim(coalesce(p_catatan, '')), v_uid, v_kirim.pemilik,
     p_hasil_tipe, v_tujuan_id, v_tujuan_nama, v_kirim.hpp_buah)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_return_stok(uuid, int, text, uuid, date, text) from public, anon;
grant execute on function public.catat_return_stok(uuid, int, text, uuid, date, text) to authenticated;

-- Jangan izinkan catatan return dihapus jika barangnya sudah dipakai atau dikirim lagi.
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
  if v_stok - old.jumlah < 0 then
    raise exception 'Stok "%" tinggal %, barang return ini % sudah dipakai atau dikirim. Tambahkan stoknya dulu sebelum menghapus catatan.',
      v_nama, fun.angka_id(v_stok), fun.angka_id(old.jumlah::numeric)
      using hint = 'Catat stok masuk atau koreksi pemakaiannya sebelum menghapus return.';
  end if;
  return old;
end;
$$;

revoke all on function fun.jaga_stok_return() from public, anon;
create trigger return_barang_jaga_stok
  before delete on public.return_barang
  for each row execute function fun.jaga_stok_return();

-- Rejeck berikutnya memakai HPP yang sama dengan barang hasil produksi dan barang return.
-- Nilai harga tetap dibekukan di catatan rejeck.
create or replace function fun.isi_harga_rejeck_dengan_return()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_harga numeric;
begin
  select round(sum(x.nilai) / nullif(sum(x.jumlah), 0), 2)
    into v_harga
    from (
      select p.hpp_total as nilai, p.jumlah
        from public.produksi p
       where p.template_id = new.template_id
         and p.pemilik = new.pemilik
      union all
      select r.jumlah * r.hasil_hpp_buah as nilai, r.jumlah
        from public.return_barang r
       where r.hasil_template_id = new.template_id
         and r.pemilik = new.pemilik
    ) x;
  new.harga := coalesce(v_harga, 0);
  return new;
end;
$$;

revoke all on function fun.isi_harga_rejeck_dengan_return() from public, anon;
create trigger rejeck_stok_hpp_return
  before insert on public.rejeck_stok
  for each row execute function fun.isi_harga_rejeck_dengan_return();

notify pgrst, 'reload schema';
