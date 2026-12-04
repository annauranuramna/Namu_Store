-- Batas minimal stok per barang. Nilai 0 tetap memperingatkan stok kosong.
-- Rumus stok, HPP, dan pemicu perlindungan stok tidak diubah.

alter table public.bahan
  add column if not exists stok_minimum numeric(14, 3) not null default 0;
alter table public.packing
  add column if not exists stok_minimum numeric(14, 3) not null default 0;
alter table public.template
  add column if not exists stok_minimum numeric(14, 3) not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bahan_stok_minimum_nonneg') then
    alter table public.bahan add constraint bahan_stok_minimum_nonneg check (stok_minimum >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'packing_stok_minimum_nonneg') then
    alter table public.packing add constraint packing_stok_minimum_nonneg check (stok_minimum >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'template_stok_minimum_nonneg') then
    alter table public.template add constraint template_stok_minimum_nonneg check (stok_minimum >= 0);
  end if;
end $$;

comment on column public.bahan.stok_minimum is 'Peringatan muncul saat kuantitas sama dengan atau kurang dari nilai ini.';
comment on column public.packing.stok_minimum is 'Peringatan muncul saat kuantitas sama dengan atau kurang dari nilai ini.';
comment on column public.template.stok_minimum is 'Peringatan muncul saat stok barang jadi atau setengah jadi sama dengan atau kurang dari nilai ini.';

-- Kolom lama dan rumus stok dipertahankan; minimum ditambahkan di ujung.
create or replace view public.v_barang_jadi with (security_invoker = on) as
select t.id as template_id,
       t.nama as template_nama,
       coalesce(p.diproduksi, 0)::int as diproduksi,
       coalesce(k.dikirim, 0)::int as dikirim,
       (coalesce(p.diproduksi, 0) + coalesce(m.masuk, 0)
        - coalesce(k.dikirim, 0) - coalesce(s.terpakai, 0)
        + coalesce(a.jumlah, 0)) as stok,
       coalesce(s.terpakai, 0) as terpakai,
       t.jenis,
       coalesce(m.masuk, 0)::int as masuk,
       coalesce(a.jumlah, 0)::int as penyesuaian,
       t.stok_minimum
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
  ) a on a.template_id = t.id;

grant select on public.v_barang_jadi to authenticated;
revoke all on public.v_barang_jadi from anon, public;

-- Signature lama diganti, bukan ditumpuk, supaya pemanggil 7–9 argumen tidak
-- menjadi ambigu. Argumen terakhir tetap boleh kosong; NULL mempertahankan minimum
-- barang yang sudah ada dan barang baru memakai 0.
drop function if exists public.simpan_barang_beli(text, text, text, numeric, int, numeric, date, uuid, text);

create or replace function public.simpan_barang_beli(
  p_nama text,
  p_varian text,
  p_satuan text,
  p_harga_jual numeric,
  p_jumlah int default null,
  p_harga numeric default null,
  p_tanggal date default null,
  p_template_id uuid default null,
  p_catatan text default null,
  p_stok_minimum numeric default null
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
  if p_stok_minimum is not null and p_stok_minimum < 0 then
    raise exception 'Stok minimum harus angka dan tidak minus.';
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

  v_label := v_nama || case when v_varian = '' then '' else ' (' || v_varian || ')' end;
  if v_barang.id is null then
    insert into public.template
      (nama, nama_barang, varian, satuan, harga_jual, catatan, jenis, dibeli, pemilik, stok_minimum)
    values
      (v_label, v_nama, v_varian, v_satuan, p_harga_jual,
       coalesce(p_catatan, ''), 'jadi', true, v_uid, coalesce(p_stok_minimum, 0))
    returning * into v_barang;
  else
    update public.template set nama = v_label, nama_barang = v_nama, varian = v_varian,
      satuan = v_satuan, harga_jual = p_harga_jual, catatan = coalesce(p_catatan, catatan),
      stok_minimum = coalesce(p_stok_minimum, stok_minimum)
    where id = v_barang.id returning * into v_barang;
  end if;
  if p_jumlah is not null then
    perform public.catat_barang_masuk(v_barang.id, p_jumlah, p_harga, p_tanggal, p_catatan);
  end if;
  return v_barang;
end;
$$;

revoke all on function public.simpan_barang_beli(text, text, text, numeric, int, numeric, date, uuid, text, numeric) from public, anon;
grant execute on function public.simpan_barang_beli(text, text, text, numeric, int, numeric, date, uuid, text, numeric) to authenticated;

create or replace function public.simpan_barang_beli_banyak(
  p_tanggal date,
  p_baris jsonb
) returns jsonb
language plpgsql security definer set search_path = public, fun as $$
declare
  v_baris jsonb;
  v_baris_ke int := 0;
  v_barang public.template;
  v_hasil jsonb := '[]'::jsonb;
begin
  if p_tanggal is null then
    raise exception 'Tanggal pembeliannya belum diisi.';
  end if;
  if jsonb_typeof(p_baris) is distinct from 'array' or jsonb_array_length(p_baris) = 0 then
    raise exception 'Tulis minimal satu barang di nota.';
  end if;

  for v_baris in select value from jsonb_array_elements(p_baris)
  loop
    v_baris_ke := v_baris_ke + 1;
    if jsonb_typeof(v_baris) is distinct from 'object' then
      raise exception 'Baris % tidak terbaca.', v_baris_ke;
    end if;
    begin
      v_barang := public.simpan_barang_beli(
        v_baris ->> 'nama',
        coalesce(v_baris ->> 'varian', ''),
        v_baris ->> 'satuan',
        (v_baris ->> 'harga_jual')::numeric,
        (v_baris ->> 'jumlah')::int,
        (v_baris ->> 'harga')::numeric,
        p_tanggal,
        null,
        null,
        (v_baris ->> 'stok_minimum')::numeric
      );
    exception when others then
      raise exception 'Baris %: %', v_baris_ke, sqlerrm;
    end;
    v_hasil := v_hasil || jsonb_build_array(jsonb_build_object('id', v_barang.id, 'nama', v_barang.nama));
  end loop;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_barang_beli_banyak(date, jsonb) from public, anon;
grant execute on function public.simpan_barang_beli_banyak(date, jsonb) to authenticated;

notify pgrst, 'reload schema';
