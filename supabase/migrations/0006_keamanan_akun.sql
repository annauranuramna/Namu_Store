-- 0006: gerbang persetujuan akun + penguatan RLS.
-- Akun pertama (selama belum ada admin) langsung aktif sebagai admin.
-- Akun berikutnya dibuat nonaktif sampai disetujui admin lewat menu Pengguna.

create or replace function public.klaim_akun(p_nama text default '') returns public.peran
language plpgsql security definer set search_path = public, fun as
$$
declare
  v_uid uuid := auth.uid();
  v_nama text := nullif(left(trim(coalesce(p_nama, '')), 120), '');
  v_peran public.peran;
  v_jadi_admin boolean;
begin
  if v_uid is null then
    raise exception 'Harus login dulu sebelum mengklaim akun';
  end if;

  -- Serialkan pendaftaran supaya tidak mungkin ada dua admin pertama.
  perform pg_advisory_xact_lock(74190001);

  if exists (select 1 from public.profil p where p.id = v_uid) then
    select p.peran into v_peran from public.profil p where p.id = v_uid;
    if v_nama is not null and not exists (
      select 1 from public.profil p where p.id = v_uid and trim(p.nama) <> ''
    ) then
      update public.profil set nama = v_nama where id = v_uid;
    end if;
    return v_peran;
  end if;

  select not exists (select 1 from public.profil p where p.peran = 'admin') into v_jadi_admin;
  v_peran := case when v_jadi_admin then 'admin' else 'staff' end;

  insert into public.profil (id, nama, peran, aktif)
  values (v_uid, v_nama, v_peran, v_jadi_admin);

  return v_peran;
end
$$;

revoke all on function public.klaim_akun(text) from public, anon;
grant execute on function public.klaim_akun(text) to authenticated;

-- === baca data hanya untuk akun yang sudah aktif ===

drop policy if exists baca_gudang on public.gudang;
create policy baca_gudang on public.gudang for select to authenticated
  using (fun.peran_saya() is not null);

drop policy if exists baca_lokasi on public.lokasi;
create policy baca_lokasi on public.lokasi for select to authenticated
  using (fun.peran_saya() is not null);

drop policy if exists baca_barang on public.barang;
create policy baca_barang on public.barang for select to authenticated
  using (fun.peran_saya() is not null);

drop policy if exists baca_kategori on public.kategori;
create policy baca_kategori on public.kategori for select to authenticated
  using (fun.peran_saya() is not null);

drop policy if exists baca_satuan on public.barang_satuan;
create policy baca_satuan on public.barang_satuan for select to authenticated
  using (fun.peran_saya() is not null);

drop policy if exists baca_pengganti on public.barang_pengganti;
create policy baca_pengganti on public.barang_pengganti for select to authenticated
  using (fun.peran_saya() is not null);

drop policy if exists baca_mutasi on public.mutasi;
create policy baca_mutasi on public.mutasi for select to authenticated
  using (fun.peran_saya() is not null);

-- Profil sendiri tetap terlihat walau belum disetujui, supaya aplikasi bisa
-- menampilkan layar "menunggu persetujuan". Profil orang lain hanya untuk admin.
drop policy if exists baca_profil on public.profil;
create policy baca_profil on public.profil for select to authenticated
  using (id = auth.uid() or fun.adalah_admin());

-- Staff yang sudah aktif boleh menambah master barang; akun yang belum disetujui tidak.
drop policy if exists tambah_barang on public.barang;
create policy tambah_barang on public.barang for insert to authenticated
  with check (fun.peran_saya() is not null);

drop policy if exists tambah_satuan on public.barang_satuan;
create policy tambah_satuan on public.barang_satuan for insert to authenticated
  with check (fun.peran_saya() is not null);

drop policy if exists tambah_pengganti on public.barang_pengganti;
create policy tambah_pengganti on public.barang_pengganti for insert to authenticated
  with check (fun.peran_saya() is not null);

-- === riwayat stok: kolom sensitif hanya boleh diisi sistem ===

revoke insert, update, delete on public.mutasi from authenticated;
grant insert (
  gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id,
  alasan, referensi, pembuat_id, satuan_pakai, rasio_pakai
) on public.mutasi to authenticated;

-- === pembatalan mutasi juga menolak akun yang belum disetujui ===

create or replace function public.batalkan_mutasi(p_mutasi uuid, p_alasan text default 'pembatalan')
returns uuid
language plpgsql security definer set search_path = public, fun as
$$
declare
  o public.mutasi;
  v_jenis public.mutasi_jenis;
  v_dari uuid;
  v_ke uuid;
  v_baru uuid;
begin
  if fun.peran_saya() is null then
    raise exception 'Akun belum disetujui admin atau sudah dinonaktifkan';
  end if;

  select * into o from public.mutasi where id = p_mutasi;
  if not found then
    raise exception 'Mutasi % tidak ditemukan', p_mutasi;
  end if;

  if o.balikan_terhadap is not null then
    raise exception 'Mutasi ini sendiri sudah merupakan pembatalan';
  end if;

  if exists (select 1 from public.mutasi m where m.balikan_terhadap = p_mutasi) then
    raise exception 'Mutasi ini sudah dibatalkan sebelumnya';
  end if;

  -- Staff boleh membatalkan kesalahannya sendiri selama 24 jam; selain itu butuh admin.
  if not fun.adalah_admin() then
    if o.pembuat_id is distinct from auth.uid() then
      raise exception 'Hanya admin yang bisa membatalkan mutasi buatan orang lain'
        using hint = 'Staff bisa membatalkan mutasinya sendiri dalam 24 jam.';
    end if;
    if o.dibuat_pada < now() - interval '24 hours' then
      raise exception 'Mutasi lebih dari 24 jam hanya bisa dibatalkan oleh admin';
    end if;
  end if;

  if o.jenis in ('masuk', 'retur_masuk') then
    v_jenis := 'keluar'; v_dari := o.ke_lokasi_id; v_ke := null;
  elsif o.jenis in ('keluar', 'rusak') then
    v_jenis := 'masuk'; v_dari := null; v_ke := o.dari_lokasi_id;
  elsif o.jenis = 'pindah' then
    v_jenis := 'pindah'; v_dari := o.ke_lokasi_id; v_ke := o.dari_lokasi_id;
  else
    if o.ke_lokasi_id is not null then
      v_jenis := 'keluar'; v_dari := o.ke_lokasi_id; v_ke := null;
    else
      v_jenis := 'masuk'; v_dari := null; v_ke := o.dari_lokasi_id;
    end if;
  end if;

  insert into public.mutasi (
    gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id,
    alasan, referensi, pembuat_id, balikan_terhadap
  ) values (
    o.gudang_id, o.barang_id, v_jenis, o.jumlah, v_dari, v_ke,
    p_alasan, o.referensi, auth.uid(), p_mutasi
  ) returning id into v_baru;

  return v_baru;
end
$$;

revoke all on function public.batalkan_mutasi(uuid, text) from public, anon;
grant execute on function public.batalkan_mutasi(uuid, text) to authenticated;

-- === kunci saldo: cegah dua transaksi bersamaan membuat stok minus ===

create or replace function fun.stok_cukup() returns trigger
language plpgsql set search_path = public, fun as
$$
declare
  ada numeric;
  barang_nama text;
  rak_kode text;
begin
  if new.dari_lokasi_id is null then
    return new;
  end if;

  -- Kunci per rak + barang; transaksi lain yang menyentuh saldo yang sama menunggu.
  perform pg_advisory_xact_lock(hashtext(new.dari_lokasi_id::text), hashtext(new.barang_id::text));

  select coalesce(sum(e.delta), 0) into ada
    from fun.mutasi_efek e
   where e.lokasi_id = new.dari_lokasi_id and e.barang_id = new.barang_id;

  if ada < new.jumlah then
    select b.nama into barang_nama from public.barang b where b.id = new.barang_id;
    select l.kode into rak_kode from public.lokasi l where l.id = new.dari_lokasi_id;
    raise exception 'Stok "%" di rak % tinggal %, tidak cukup untuk % %',
      barang_nama, rak_kode, ada, new.jenis, new.jumlah
      using hint = 'Kalau stok fisiknya memang masih ada, jalankan opname dulu untuk rak itu.';
  end if;

  return new;
end
$$;
