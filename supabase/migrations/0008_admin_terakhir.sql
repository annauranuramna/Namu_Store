-- 0008: cegah admin terakhir menonaktifkan atau menurunkan dirinya sendiri dari aplikasi.
-- Perbaikan lewat SQL editor (tanpa login) tetap boleh, supaya pemilik bisa memulihkan akses.

create or replace function fun.jaga_admin_terakhir() returns trigger
language plpgsql security definer set search_path = public, fun as
$$
begin
  if auth.uid() is null then
    return new;
  end if;

  if old.peran = 'admin' and old.aktif and not (new.peran = 'admin' and new.aktif) then
    perform pg_advisory_xact_lock(74190002);
    if not exists (
      select 1 from public.profil p
       where p.id <> old.id and p.peran = 'admin' and p.aktif
    ) then
      raise exception 'Admin terakhir tidak bisa dinonaktifkan atau diturunkan'
        using hint = 'Angkat admin lain lewat menu Pengguna dulu, baru ubah akun ini.';
    end if;
  end if;

  return new;
end
$$;

revoke all on function fun.jaga_admin_terakhir() from public, anon, authenticated;

drop trigger if exists jaga_admin_terakhir on public.profil;
create trigger jaga_admin_terakhir before update on public.profil
for each row execute function fun.jaga_admin_terakhir();

-- Pembatalan dua kali yang berbarengan: kunci barisnya sebelum diperiksa.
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

  select * into o from public.mutasi where id = p_mutasi for update;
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
