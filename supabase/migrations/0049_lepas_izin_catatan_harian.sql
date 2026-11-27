-- 0049_lepas_izin_catatan_harian.sql
-- Catatan harian (kirim, return, rejeck, produksi) adalah pekerjaan orang yang mencatatnya sendiri.
-- Menahannya di balik izin master membuat koreksi salah ketik menunggu, padahal angka stok dan
-- uangnya sudah bergerak. Karena itu:
--
--   * RPC ubah/hapus catatan harian sekarang menerima pemilik barisnya, bukan hanya master;
--   * data induk yang dipakai bersama (bahan, bahan packing, template, dan template paket /
--     barang jadi) tetap hanya boleh diubah master, termasuk lewat permintaan izin 0046;
--   * setiap catatan harian menyimpan `diubah_oleh`: akun yang terakhir mengubahnya, supaya
--     koreksi staff tetap bisa ditelusuri master.
--
-- Penjagaan peran tidak dilepas dari API. Fungsi harian tetap memeriksa pemilik baris; yang
-- berubah hanya siapa yang boleh. Kebijakan tabel tetap master-only (0047), jadi tulisan
-- langsung ke tabel dari staff tetap ditolak — koreksi harus lewat RPC yang menjaga stok.

-- === 1. Jejak siapa yang terakhir mengubah ===
-- Default auth.uid() membuat baris baru langsung tercatat pembuatnya; baris lama diisi pemiliknya
-- sekali di sini karena saat migrasi berjalan belum ada akun yang login.

alter table public.pengiriman
  add column if not exists diubah_oleh uuid default auth.uid() references public.profil (id);
alter table public.return_barang
  add column if not exists diubah_oleh uuid default auth.uid() references public.profil (id);
alter table public.rejeck_bahan
  add column if not exists diubah_oleh uuid default auth.uid() references public.profil (id);
alter table public.produksi
  add column if not exists diubah_oleh uuid default auth.uid() references public.profil (id);

update public.pengiriman set diubah_oleh = coalesce(dicatat_id, pemilik) where diubah_oleh is null;
update public.return_barang set diubah_oleh = pemilik where diubah_oleh is null;
update public.rejeck_bahan set diubah_oleh = pemilik where diubah_oleh is null;
update public.produksi set diubah_oleh = coalesce(pembuat_id, pemilik) where diubah_oleh is null;

comment on column public.pengiriman.diubah_oleh is
  'Akun terakhir yang mengubah catatan kirim ini; diisi saat dibuat dan setiap kali diperbaiki.';
comment on column public.return_barang.diubah_oleh is
  'Akun terakhir yang mengubah catatan return ini; diisi saat dibuat dan setiap kali diperbaiki.';
comment on column public.rejeck_bahan.diubah_oleh is
  'Akun terakhir yang mengubah catatan rejeck ini; diisi saat dibuat dan setiap kali diperbaiki.';
comment on column public.produksi.diubah_oleh is
  'Akun terakhir yang mengubah catatan produksi ini; diisi saat dibuat dan setiap kali diperbaiki.';

-- === 2. Permintaan izin tinggal untuk data induk ===
-- Catatan harian tidak lagi punya jalur permintaan: pemiliknya bisa mengoreksi sendiri. Constraint
-- baru dipasang NOT VALID supaya permintaan lama yang masih menunggu tetap bisa diputuskan master;
-- permintaan baru untuk tabel harian ditolak.

alter table public.permintaan_izin_tabel
  drop constraint if exists permintaan_izin_tabel_tabel_check;
alter table public.permintaan_izin_tabel
  add constraint permintaan_izin_tabel_tabel_check
  check (tabel in ('bahan', 'packing', 'template')) not valid;

-- === 3. Hapus satu hari kirim: pemilik atau master ===

create or replace function public.hapus_pengiriman(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_pemilik uuid;
begin
  if v_uid is null then
    raise exception 'Hapus catatan kirim butuh akun yang login.';
  end if;

  select k.pemilik into v_pemilik from public.pengiriman k where k.id = p_id;
  if not found then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if not (v_pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;

  delete from public.pengiriman where id = p_id;
end;
$$;

-- === 4. Perbaiki daftar satu hari kirim ===

create or replace function public.ubah_pengiriman(p_id uuid, p_tanggal date, p_barang jsonb)
returns public.pengiriman
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris record;
  v_lama record;
  v_baru uuid;
  v_ke uuid[] := '{}';
  v_daftar jsonb;
  v_hasil public.pengiriman;
begin
  if v_uid is null then
    raise exception 'Perbaiki catatan kirim butuh akun yang login.';
  end if;

  select * into v_hasil from public.pengiriman k where k.id = p_id for update;
  if not found then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if not (v_hasil.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan kirim hari itu tidak ditemukan.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal kirim belum dipilih.';
  end if;
  if p_tanggal <> v_hasil.tanggal
     and exists (select 1 from public.pengiriman k where k.tanggal = p_tanggal and k.pemilik = v_hasil.pemilik) then
    raise exception 'Tanggal % sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.',
      to_char(p_tanggal, 'YYYY-MM-DD');
  end if;

  v_daftar := fun.periksa_barang_kirim(p_barang, p_id);

  update public.pengiriman
     set tanggal = p_tanggal,
         dicatat_id = v_uid,
         diubah_oleh = v_uid
   where id = p_id
  returning * into v_hasil;

  for v_baris in
    select * from jsonb_to_recordset(v_daftar)
      as x(id uuid, urutan int, template_id uuid, template_nama text, jumlah int, pembeli text,
           paket_id uuid, jumlah_paket int)
  loop
    if v_baris.id is null then
      insert into public.pengiriman_barang
        (pengiriman_id, pemilik, template_id, template_nama, jumlah, pembeli, urutan, paket_id, jumlah_paket)
      values (p_id, v_hasil.pemilik, v_baris.template_id, v_baris.template_nama, v_baris.jumlah,
              v_baris.pembeli, v_baris.urutan, v_baris.paket_id, v_baris.jumlah_paket)
      returning id into v_baru;
      v_ke := v_ke || v_baru;
      continue;
    end if;

    v_ke := v_ke || v_baris.id;

    select b.template_id, b.jumlah, b.pembeli, b.urutan, b.paket_id, b.jumlah_paket into v_lama
      from public.pengiriman_barang b where b.id = v_baris.id;

    -- Baris yang persis sama dibiarkan tidak disentuh: pemicu pengaman menolak sentuhan pada
    -- baris yang sudah di-return, padahal di sini tidak ada yang diubah.
    if row(v_lama.template_id, v_lama.jumlah, v_lama.pembeli, v_lama.urutan, v_lama.paket_id, v_lama.jumlah_paket)
       is distinct from row(v_baris.template_id, v_baris.jumlah, v_baris.pembeli, v_baris.urutan,
                            v_baris.paket_id, v_baris.jumlah_paket) then
      update public.pengiriman_barang
         set template_id = v_baris.template_id,
             template_nama = v_baris.template_nama,
             jumlah = v_baris.jumlah,
             pembeli = v_baris.pembeli,
             urutan = v_baris.urutan,
             paket_id = v_baris.paket_id,
             jumlah_paket = v_baris.jumlah_paket
       where id = v_baris.id;
    end if;
  end loop;

  -- Baris yang baru masuk tidak ada di daftar id tadi, jadi yang dibuang hanya baris yang
  -- memang tidak disebut lagi — bukan baris yang barusan disimpan.
  delete from public.pengiriman_barang b
   where b.pengiriman_id = p_id
     and not (b.id = any (v_ke));

  return v_hasil;
end;
$$;

-- === 5. Perbaiki catatan rejeck ===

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
  v_rinci jsonb;
  v_rugi numeric;
  v_harga numeric;
  v_hasil public.rejeck_bahan;
begin
  if v_uid is null then
    raise exception 'Mengubah catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama from public.rejeck_bahan where id = p_id for update;
  if not found then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;
  if not (v_lama.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;

  if p_jumlah is not null and p_biji is not null then
    raise exception 'Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.';
  end if;
  if p_isi is not null and p_biji is null then
    raise exception 'Takaran sekali pakai cuma dipakai kalau mencatat per biji.';
  end if;

  -- Hanya memperbaiki tanggal/alasan: angka, harga, dan lapisannya tidak disentuh.
  if p_jumlah is null and p_biji is null then
    update public.rejeck_bahan
       set tanggal = coalesce(p_tanggal, tanggal),
           alasan = coalesce(trim(p_alasan), alasan),
           diubah_oleh = v_uid
     where id = p_id
    returning * into v_hasil;
    return v_hasil;
  end if;

  if p_biji is not null then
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

  -- Potongan lama dilepas dulu ke lapisan asalnya, baru angka barunya dipotong.
  if jsonb_array_length(coalesce(v_lama.lapisan_rinci, '[]'::jsonb)) > 0 then
    perform fun.kembalikan_lapisan_bahan(v_lama.bahan_id, v_lama.lapisan_rinci);
  else
    insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
    select b.pemilik, v_lama.bahan_id, v_lama.tanggal, v_lama.jumlah, v_lama.jumlah, v_lama.harga
      from public.bahan b where b.id = v_lama.bahan_id;
  end if;
  perform fun.sinkron_bahan(v_lama.bahan_id);

  select b.kuantitas into v_sisa
    from public.bahan b
   where b.id = v_lama.bahan_id
     for update;
  if not found then
    raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
  end if;

  if v_sisa < v_jumlah then
    raise exception 'Bahan "%": rejeck %, sisa di gudang cuma %, stok akan jadi minus.',
      v_lama.bahan_nama, fun.angka_id(v_jumlah) || v_satuan,
      fun.angka_id(v_sisa) || v_satuan;
  end if;

  v_rinci := fun.pakai_lapisan_bahan(v_lama.bahan_id, v_jumlah);
  select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0)
    into v_rugi
    from jsonb_array_elements(v_rinci) x;
  v_rugi := round(v_rugi, 2);
  v_harga := round(v_rugi / v_jumlah, 2);

  update public.rejeck_bahan
     set tanggal = coalesce(p_tanggal, tanggal),
         alasan = coalesce(trim(p_alasan), alasan),
         biji = case
                  when p_biji is not null then p_biji
                  when p_jumlah is not null then null
                  else biji
                end,
         isi_per_kemasan = v_isi,
         harga = v_harga,
         jumlah = v_jumlah,
         rugi = v_rugi,
         lapisan_rinci = v_rinci,
         diubah_oleh = v_uid
   where id = p_id
  returning * into v_hasil;

  perform fun.sinkron_bahan(v_lama.bahan_id);

  return v_hasil;
end;
$$;

-- === 6. Hapus catatan rejeck: pemilik atau master ===

create or replace function public.hapus_rejeck(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.rejeck_bahan;
begin
  if v_uid is null then
    raise exception 'Menghapus catatan rejeck butuh akun yang login.';
  end if;

  select * into v_lama from public.rejeck_bahan where id = p_id for update;
  if not found then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;
  if not (v_lama.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Catatan rejeck tidak ditemukan.';
  end if;

  delete from public.rejeck_bahan where id = p_id;

  if jsonb_array_length(coalesce(v_lama.lapisan_rinci, '[]'::jsonb)) > 0 then
    perform fun.kembalikan_lapisan_bahan(v_lama.bahan_id, v_lama.lapisan_rinci);
  else
    insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
    select b.pemilik, v_lama.bahan_id, v_lama.tanggal, v_lama.jumlah, v_lama.jumlah, v_lama.harga
      from public.bahan b where b.id = v_lama.bahan_id;
  end if;

  perform fun.sinkron_bahan(v_lama.bahan_id);
end;
$$;

-- === 7. Hapus catatan return: pemilik atau master ===

create or replace function public.hapus_return(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_bid uuid;
  v_b record;
  v_rj numeric;
  v_sisa numeric;
  v_lap numeric;
begin
  if v_uid is null then
    raise exception 'Menghapus catatan return butuh akun yang login.';
  end if;

  if not exists (
    select 1 from public.return_barang r
     where r.id = p_id and (r.pemilik = v_uid or fun.adalah_admin())
  ) then
    raise exception 'Catatan return tidak ditemukan.';
  end if;

  -- Daftar bagian diambil sekali di depan, lalu tiap barisnya dihapus sebelum catatan rejeck
  -- ikut dihapus: pemicu pengaman di rejeck_bahan menahan penghapusan selama masih ada bagian
  -- return yang menunjuk ke sana.
  select array_agg(b.id order by b.urutan) into v_ids
    from public.return_bagian b
   where b.return_id = p_id;

  foreach v_bid in array coalesce(v_ids, '{}'::uuid[])
  loop
    select g.bahan_id, g.bahan_nama, g.jumlah, g.tindakan, g.rejeck_id, g.lapisan_id into v_b
      from public.return_bagian g
     where g.id = v_bid;
    if not found then
      continue;
    end if;

    delete from public.return_bagian where id = v_bid;

    if v_b.rejeck_id is not null then
      select r.jumlah into v_rj from public.rejeck_bahan r where r.id = v_b.rejeck_id;
      -- Catatan rejeck bagian return dihapus tanpa menyentuh lapisan: lapisan return-nya yang
      -- akan dilepas di bawah, jadi stok tidak dikembalikan dua kali.
      delete from public.rejeck_bahan where id = v_b.rejeck_id;
    end if;

    if v_b.lapisan_id is not null then
      select l.sisa into v_lap from public.lapisan_bahan l where l.id = v_b.lapisan_id;
      if found then
        -- Bagian 'stok' yang sudah terpakai produksi tidak boleh dihapus diam-diam: barangnya
        -- sudah berubah jadi produk lain. Bagian 'buang' memang sudah habis (sisa 0).
        if v_b.tindakan = 'stok' and v_lap < v_b.jumlah then
          raise exception 'Bahan "%": stok tinggal %, bagian return ini %, sudah terlanjur dipakai produksi — koreksi stoknya dulu.',
            v_b.bahan_nama, fun.angka_id(v_lap), fun.angka_id(v_b.jumlah);
        end if;
        delete from public.lapisan_bahan where id = v_b.lapisan_id;
      end if;
    elsif v_b.tindakan = 'stok' or v_b.rejeck_id is not null then
      -- Catatan return lama (sebelum ada lapisan): jatuhkan stoknya seperti dulu.
      select b.kuantitas into v_sisa from public.bahan b where b.id = v_b.bahan_id for update;
      if not found then
        raise exception 'Bahan dari catatan ini sudah dihapus dari Daftar Bahan.';
      end if;
      if v_b.rejeck_id is not null then
        update public.bahan set kuantitas = kuantitas + v_rj where id = v_b.bahan_id;
      end if;
      select b.kuantitas into v_sisa from public.bahan b where b.id = v_b.bahan_id for update;
      if v_sisa < v_b.jumlah then
        raise exception 'Bahan "%": stok tinggal %, bagian return ini %, sudah terlanjur dipakai produksi — koreksi stoknya dulu.',
          v_b.bahan_nama, fun.angka_id(v_sisa), fun.angka_id(v_b.jumlah);
      end if;
      update public.bahan set kuantitas = kuantitas - v_b.jumlah where id = v_b.bahan_id;
    end if;

    perform fun.sinkron_bahan(v_b.bahan_id);
  end loop;

  delete from public.return_barang where id = p_id;
end;
$$;

revoke all on function public.ubah_pengiriman(uuid, date, jsonb) from public, anon;
grant execute on function public.ubah_pengiriman(uuid, date, jsonb) to authenticated;
revoke all on function public.hapus_pengiriman(uuid) from public, anon;
grant execute on function public.hapus_pengiriman(uuid) to authenticated;
revoke all on function public.ubah_rejeck(uuid, numeric, int, date, text, numeric) from public, anon;
grant execute on function public.ubah_rejeck(uuid, numeric, int, date, text, numeric) to authenticated;
revoke all on function public.hapus_rejeck(uuid) from public, anon;
grant execute on function public.hapus_rejeck(uuid) to authenticated;
revoke all on function public.hapus_return(uuid) from public, anon;
grant execute on function public.hapus_return(uuid) to authenticated;

notify pgrst, 'reload schema';
