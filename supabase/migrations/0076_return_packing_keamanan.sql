-- 0076: rapikan keamanan tabel return_packing (0075).
-- Masalah pada 0075:
--   * kebijakan RLS hanya memakai `pemilik = auth.uid()` tanpa gerbang akun aktif,
--     jadi akun yang belum disetujui bisa baca/tulis/hapus return_packing miliknya;
--   * tidak ada pemicu jaga_pemilik dan jaga_akun_aktif, sehingga SQL langsung dari
--     klien tidak dijaga pemilik/akun aktif;
--   * RPC catat_return_packing tidak memeriksa akun aktif dan tidak memeriksa pemilik
--     kemasan, sehingga pemanggil bisa menyentuh stok kemasan milik akun lain;
--   * hapus_return_packing tidak memeriksa akun aktif dan admin tidak bisa menghapus
--     catatan milik akun lain.
-- Perbaikan: samakan dengan pola tabel lain (akun aktif + pemilik atau admin).

-- === 1. Kebijakan RLS ===
drop policy if exists baca_return_packing on public.return_packing;
create policy baca_return_packing on public.return_packing
  for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists tambah_return_packing on public.return_packing;
create policy tambah_return_packing on public.return_packing
  for insert to authenticated
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists ubah_return_packing on public.return_packing;
create policy ubah_return_packing on public.return_packing
  for update to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()))
  with check (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

drop policy if exists hapus_return_packing on public.return_packing;
create policy hapus_return_packing on public.return_packing
  for delete to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

-- === 2. Pemicu pemilik + akun aktif ===
drop trigger if exists jaga_pemilik on public.return_packing;
create trigger jaga_pemilik before insert or update or delete on public.return_packing
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.return_packing;
create trigger jaga_akun_aktif before insert or update or delete on public.return_packing
  for each row execute function fun.jaga_akun_aktif();

-- === 3. RPC catat_return_packing: akun aktif + pemilik kemasan ===
create or replace function public.catat_return_packing(
  p_packing_id uuid,
  p_baik int default 0,
  p_rusak int default 0,
  p_buang int default 0,
  p_tanggal date default current_date,
  p_catatan text default ''
) returns public.return_packing
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_packing record;
  v_total int;
  v_hasil public.return_packing;
begin
  if v_uid is null or fun.peran_saya() is null then
    raise exception 'Catatan return kemasan butuh akun aktif yang login.';
  end if;
  if coalesce(p_baik, 0) < 0 or coalesce(p_rusak, 0) < 0 or coalesce(p_buang, 0) < 0 then
    raise exception 'Jumlah Baik, Rusak, dan Buang tidak boleh minus.';
  end if;
  v_total := coalesce(p_baik, 0) + coalesce(p_rusak, 0) + coalesce(p_buang, 0);
  if v_total <= 0 then
    raise exception 'Tulis dulu jumlah yang di-return.';
  end if;

  select id, nama, satuan, harga, pemilik
    into v_packing
    from public.packing
   where id = p_packing_id
   for update;
  if not found then
    raise exception 'Kemasan tidak ditemukan di Daftar Bahan Packing.';
  end if;
  if not (v_packing.pemilik = v_uid or fun.adalah_admin()) then
    raise exception 'Kemasan ini milik akun lain.';
  end if;

  if coalesce(p_baik, 0) > 0 then
    update public.packing
       set kuantitas = kuantitas + coalesce(p_baik, 0)
     where id = p_packing_id
       and (pemilik = v_uid or fun.adalah_admin());
  end if;

  insert into public.return_packing
    (tanggal, packing_id, packing_nama, satuan, harga, jumlah,
     baik, rusak, buang, rugi, catatan, pencatat_id, pemilik)
  values
    (coalesce(p_tanggal, current_date), p_packing_id, v_packing.nama, v_packing.satuan,
     v_packing.harga, v_total,
     coalesce(p_baik, 0), coalesce(p_rusak, 0), coalesce(p_buang, 0),
     round(coalesce(p_buang, 0) * v_packing.harga, 2),
     trim(coalesce(p_catatan, '')), v_uid, v_uid)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.catat_return_packing(uuid, int, int, int, date, text) from public, anon;
grant execute on function public.catat_return_packing(uuid, int, int, int, date, text) to authenticated;

-- === 4. RPC hapus_return_packing: akun aktif + admin ===
create or replace function public.hapus_return_packing(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.return_packing;
  v_stok numeric;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menghapus catatan return kemasan butuh akun aktif yang login.';
  end if;

  select * into v_row
    from public.return_packing
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Catatan return kemasan tidak ditemukan.';
  end if;

  if coalesce(v_row.baik, 0) > 0 then
    select kuantitas into v_stok from public.packing where id = v_row.packing_id for update;
    if v_stok is null then
      raise exception 'Kemasan sudah tidak ada di daftar.';
    end if;
    if v_stok - v_row.baik < 0 then
      raise exception 'Stok kemasan "%s" tinggal %s, bagian Baik %s sudah dipakai. Tambahkan stoknya dulu sebelum menghapus catatan.',
        v_row.packing_nama, v_stok, v_row.baik;
    end if;
    update public.packing
       set kuantitas = kuantitas - v_row.baik
     where id = v_row.packing_id
       and (pemilik = v_row.pemilik or fun.adalah_admin());
  end if;

  delete from public.return_packing
   where id = p_id
     and (pemilik = auth.uid() or fun.adalah_admin());
end;
$$;

revoke all on function public.hapus_return_packing(uuid) from public, anon;
grant execute on function public.hapus_return_packing(uuid) to authenticated;

notify pgrst, 'reload schema';