-- 0013_rejeck_bahan.sql
-- Menu Data Rejeck Bahan: bahan cacat/rusak dicatat berdiri sendiri, tidak menempel ke produksi.
-- Setiap catatan langsung memotong stok gudang dan menghitung kerugian rupiahnya, jadi
-- "berapa rugi bulan ini" bisa dibaca tanpa harus mencocokkan dengan catatan produksi.
--
-- Nama, satuan dan harga dibekukan di catatan, sama seperti produksi_bahan: mengoreksi harga
-- bahan hari ini tidak mengubah kerugian yang sudah dicatat minggu lalu.
--
-- Bahan yang dibeli per bungkus/kilo tidak mungkin ditulis "30 baud cacat" kecuali di Daftar
-- Bahan tertulis 1 bungkus/kilo berisi berapa biji (bahan.isi_per_kemasan). Dari situlah
-- potongan stok dihitung: 30 biji dari kaleng isi 100 = 0,3 kaleng.

-- Berapa biji yang muat di 1 satuan beli bahan ini. Nol = belum diketahui, catatan biji ditolak.
alter table public.bahan add column isi_per_kemasan numeric(14, 3) not null default 0
  check (isi_per_kemasan >= 0);

create table public.rejeck_bahan (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default current_date,
  bahan_id uuid not null references public.bahan (id) on delete restrict,
  bahan_nama text not null,
  bahan_satuan text not null default '',
  harga numeric(14, 2) not null check (harga >= 0),
  isi_per_kemasan numeric(14, 3) not null default 0 check (isi_per_kemasan >= 0),
  -- Berapa biji yang cacat, kalau user mencatatnya per biji. Isi_per_kemasan ikut disimpan
  -- supaya angka ini masih bisa dibaca ulang meski takaran bahan nanti dikoreksi.
  biji int check (biji is null or biji > 0),
  -- Yang dipotong dari gudang, dalam satuan beli bahan itu (boleh pecahan: 0,3 kaleng).
  jumlah numeric(14, 3) not null check (jumlah > 0),
  rugi numeric(16, 2) not null check (rugi >= 0),
  alasan text not null default '',
  pencatat_id uuid references public.profil (id),
  dibuat_pada timestamptz not null default now()
);

create index rejeck_bahan_tanggal_idx on public.rejeck_bahan (tanggal desc);
create index rejeck_bahan_bahan_idx on public.rejeck_bahan (bahan_id);

-- Catatan hanya boleh lahir/berubah lewat fungsi di bawah, jadi tidak ada grant tulis.
grant select on public.rejeck_bahan to authenticated;

alter table public.rejeck_bahan enable row level security;

create policy baca_rejeck_bahan on public.rejeck_bahan for select to authenticated using (true);

-- Berapa satuan beli yang dipotong untuk p_biji bahan yang cacat. Sudah dibulatkan ke 0,001,
-- supaya angka yang tampil di daftar (jumlah x harga) selalu sama dengan ruginya.
create or replace function fun.biji_ke_satuan(
  p_biji numeric,
  p_isi numeric,
  p_nama text,
  p_satuan text
) returns numeric
language plpgsql
stable
set search_path = public, fun
as $$
declare
  v_wadah text := case when p_satuan is null or p_satuan = '' then 'kemasan' else p_satuan end;
begin
  if p_isi is null or p_isi <= 0 then
    raise exception 'Bahan "%": tulis dulu 1 % isi berapa biji supaya bisa mencatat rejeck per biji.', p_nama, v_wadah;
  end if;
  return round(p_biji / p_isi, 3);
end;
$$;

-- Satu panggilan: kunci baris bahan, hitung potongannya, tolak kalau stok tidak cukup,
-- baru tulis catatan dan potong stok.
-- p_isi dipakai kalau isi satu bungkus/kali ini beda dari takaran biasa: angkanya dipakai untuk
-- catatan ini saja dan dibekukan di catatan itu, takaran bahan tidak tersentuh.
create or replace function public.catat_rejeck(
  p_bahan_id uuid,
  p_jumlah numeric default null,
  p_biji int default null,
  p_tanggal date default current_date,
  p_alasan text default '',
  p_isi numeric default null
)
returns public.rejeck_bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_jumlah numeric;
  v_isi numeric;
  v_satuan text;
  v_hasil public.rejeck_bahan;
begin
  if v_uid is null then
    raise exception 'Catatan rejeck butuh akun yang login.';
  end if;

  if p_jumlah is not null and p_biji is not null then
    raise exception 'Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.';
  end if;
  if p_jumlah is null and p_biji is null then
    raise exception 'Tulis dulu berapa bahan yang dibuang, dalam satuan beli atau hitungan biji.';
  end if;
  if p_jumlah is not null and p_jumlah <= 0 then
    raise exception 'Jumlah rejeck harus lebih dari nol.';
  end if;
  if p_biji is not null and p_biji <= 0 then
    raise exception 'Hitungan biji yang rejeck harus lebih dari nol.';
  end if;
  if p_isi is not null and p_biji is null then
    raise exception 'Takaran sekali pakai cuma dipakai kalau mencatat per biji.';
  end if;

  select b.id, b.nama, b.satuan, b.harga, b.kuantitas, b.isi_per_kemasan
    into v_baris
    from public.bahan b
   where b.id = p_bahan_id
     for update;
  if not found then
    raise exception 'Bahan tidak ditemukan di Daftar Bahan.';
  end if;

  v_satuan := case when v_baris.satuan = '' then '' else ' ' || v_baris.satuan end;

  if p_biji is not null then
    v_isi := coalesce(p_isi, v_baris.isi_per_kemasan);
    v_jumlah := fun.biji_ke_satuan(p_biji, v_isi, v_baris.nama, v_baris.satuan);
  else
    v_isi := v_baris.isi_per_kemasan;
    v_jumlah := round(p_jumlah, 3);
  end if;

  if v_jumlah <= 0 then
    raise exception 'Bahan "%": rejeck % terlalu kecil untuk stok bahan ini, minimal 0,001%.',
      v_baris.nama,
      case when p_biji is not null then fun.angka_id(p_biji) || ' biji' else fun.angka_id(p_jumlah) || v_satuan end,
      case when v_satuan = '' then ' satu satuan beli' else v_satuan end;
  end if;

  if v_baris.kuantitas < v_jumlah then
    raise exception 'Bahan "%": rejeck %, sisa di gudang cuma %, stok akan jadi minus.',
      v_baris.nama, fun.angka_id(v_jumlah) || v_satuan,
      fun.angka_id(v_baris.kuantitas) || v_satuan;
  end if;

  insert into public.rejeck_bahan
    (tanggal, bahan_id, bahan_nama, bahan_satuan, harga, isi_per_kemasan, biji, jumlah, rugi, alasan, pencatat_id)
  values
    (coalesce(p_tanggal, current_date), v_baris.id, v_baris.nama, v_baris.satuan, v_baris.harga,
     coalesce(v_isi, 0), p_biji, v_jumlah, round(v_jumlah * v_baris.harga, 2),
     trim(coalesce(p_alasan, '')), v_uid)
  returning * into v_hasil;

  update public.bahan set kuantitas = kuantitas - v_jumlah where id = v_baris.id;

  return v_hasil;
end;
$$;

-- Koreksi catatan. Yang berubah hanya yang dikirim; harga tetap yang dibekukan saat catatan
-- dibuat, supaya mengoreksi jumlah tidak diam-diam mengubah harga tahun lalu. Takaran boleh
-- dikoreksi (p_isi) karena kadang bungkus yang ini isinya memang beda.
create or replace function public.ubah_rejeck(
  p_id uuid,
  p_jumlah numeric default null,
  p_biji int default null,
  p_tanggal date default null,
  p_alasan text default null,
  p_isi numeric default null
)
returns public.rejeck_bahan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.rejeck_bahan;
  v_sisa numeric;
  v_jumlah numeric;
  v_isi numeric;
  v_satuan text;
  v_hasil public.rejeck_bahan;
begin
  if v_uid is null then
    raise exception 'Mengubah catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama from public.rejeck_bahan where id = p_id;
  if not found then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;

  if p_jumlah is not null and p_biji is not null then
    raise exception 'Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.';
  end if;
  if p_isi is not null and p_biji is null then
    raise exception 'Takaran sekali pakai cuma dipakai kalau mencatat per biji.';
  end if;

  if p_jumlah is null and p_biji is null then
    -- Hanya memperbaiki tanggal/alasan: angka dan harga tidak tersentuh.
    v_jumlah := v_lama.jumlah;
    v_isi := v_lama.isi_per_kemasan;
  elsif p_biji is not null then
    if p_biji <= 0 then
      raise exception 'Hitungan biji yang rejeck harus lebih dari nol.';
    end if;
    v_isi := coalesce(p_isi, v_lama.isi_per_kemasan);
    v_jumlah := fun.biji_ke_satuan(p_biji, v_isi, v_lama.bahan_nama, v_lama.bahan_satuan);
  else
    if p_jumlah <= 0 then
      raise exception 'Jumlah rejeck harus lebih dari nol.';
    end if;
    v_isi := v_lama.isi_per_kemasan;
    v_jumlah := round(p_jumlah, 3);
  end if;

  v_satuan := case when v_lama.bahan_satuan = '' then '' else ' ' || v_lama.bahan_satuan end;

  if v_jumlah <= 0 then
    raise exception 'Bahan "%": rejeck % terlalu kecil untuk stok bahan ini, minimal 0,001%.',
      v_lama.bahan_nama,
      case when p_biji is not null then fun.angka_id(p_biji) || ' biji' else fun.angka_id(p_jumlah) || v_satuan end,
      case when v_satuan = '' then ' satu satuan beli' else v_satuan end;
  end if;

  select b.kuantitas into v_sisa
    from public.bahan b
   where b.id = v_lama.bahan_id
     for update;
  if not found then
    raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
  end if;

  -- Stok berjalan + potongan lama dibayar kembali, lalu dipotong dengan angka baru.
  if v_sisa + v_lama.jumlah < v_jumlah then
    raise exception 'Bahan "%": rejeck %, sisa di gudang cuma %, stok akan jadi minus.',
      v_lama.bahan_nama, fun.angka_id(v_jumlah) || v_satuan,
      fun.angka_id(v_sisa + v_lama.jumlah) || v_satuan;
  end if;

  update public.bahan
     set kuantitas = kuantitas + v_lama.jumlah - v_jumlah
   where id = v_lama.bahan_id;

  update public.rejeck_bahan
     set tanggal = coalesce(p_tanggal, tanggal),
         alasan = coalesce(trim(p_alasan), alasan),
         biji = case
                  when p_biji is not null then p_biji
                  when p_jumlah is not null then null
                  else biji
                end,
         isi_per_kemasan = v_isi,
         jumlah = v_jumlah,
         rugi = round(v_jumlah * harga, 2)
   where id = p_id
  returning * into v_hasil;

  return v_hasil;
end;
$$;

-- Salah catat boleh dihapus; bahan yang terlanjur terpotong kembali ke gudang.
create or replace function public.hapus_rejeck(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_lama public.rejeck_bahan;
begin
  if auth.uid() is null then
    raise exception 'Menghapus catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama from public.rejeck_bahan where id = p_id;
  if not found then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;

  delete from public.rejeck_bahan where id = p_id;

  update public.bahan set kuantitas = kuantitas + v_lama.jumlah where id = v_lama.bahan_id;
end;
$$;

revoke all on function public.catat_rejeck(uuid, numeric, int, date, text, numeric) from public, anon;
grant execute on function public.catat_rejeck(uuid, numeric, int, date, text, numeric) to authenticated;
revoke all on function public.ubah_rejeck(uuid, numeric, int, date, text, numeric) from public, anon;
grant execute on function public.ubah_rejeck(uuid, numeric, int, date, text, numeric) to authenticated;
revoke all on function public.hapus_rejeck(uuid) from public, anon;
grant execute on function public.hapus_rejeck(uuid) to authenticated;
revoke all on function fun.biji_ke_satuan(numeric, numeric, text, text) from public, anon;
grant execute on function fun.biji_ke_satuan(numeric, numeric, text, text) to authenticated;
