-- 0007: kode pemilik untuk admin pertama.
-- Selama belum ada admin aktif, pendaftar pertama wajib menyertakan kode pemilik.
-- Yang disimpan hanya sidik SHA-256 dari kode tanpa tanda hubung; kode aslinya tidak ada di database.
-- Kode berlaku sekali: hash dihapus begitu admin pertama terbentuk.

create table if not exists public.pengaturan (
  kunci text primary key,
  nilai text not null
);

alter table public.pengaturan enable row level security;
revoke all on public.pengaturan from public, anon, authenticated;

insert into public.pengaturan (kunci, nilai)
select 'kode_pemilik_hash', 'b27e7a243b76cbdefcbed5bab22fdb7917012bf76db4cedd9a92ace5d932b741'
where not exists (select 1 from public.profil p where p.peran = 'admin' and p.aktif)
on conflict (kunci) do nothing;

-- Tanda tangan lama (satu parameter) dibuang supaya tidak ada dua versi fungsi.
drop function if exists public.klaim_akun(text);

create or replace function public.klaim_akun(p_nama text default '', p_kode text default null)
returns public.peran
language plpgsql security definer set search_path = public, fun as
$$
declare
  v_uid uuid := auth.uid();
  v_nama text := nullif(left(trim(coalesce(p_nama, '')), 120), '');
  v_kode text := upper(regexp_replace(coalesce(p_kode, ''), '[^a-zA-Z0-9]', '', 'g'));
  v_hash text;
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

  -- Admin yang sudah dinonaktifkan tidak bisa menyetujui siapa pun, jadi kode
  -- pemilik tetap dibutuhkan selama belum ada admin yang aktif.
  select not exists (
    select 1 from public.profil p where p.peran = 'admin' and p.aktif
  ) into v_jadi_admin;

  if v_jadi_admin then
    select p.nilai into v_hash from public.pengaturan p where p.kunci = 'kode_pemilik_hash';
    if v_hash is null or trim(v_hash) = '' then
      raise exception 'Kode pemilik belum diatur di server'
        using hint = 'Isi baris kode_pemilik_hash di tabel public.pengaturan.';
    end if;
    if v_kode = '' then
      raise exception 'Akun pertama butuh kode pemilik'
        using hint = 'Kode pemilik diberikan saat toko dipasang.';
    end if;
    if encode(sha256(convert_to(v_kode, 'UTF8')), 'hex') <> lower(trim(v_hash)) then
      raise exception 'Kode pemilik salah';
    end if;
  end if;

  v_peran := case when v_jadi_admin then 'admin' else 'staff' end;

  insert into public.profil (id, nama, peran, aktif)
  values (v_uid, coalesce(v_nama, ''), v_peran, v_jadi_admin);

  if v_jadi_admin then
    delete from public.pengaturan where kunci = 'kode_pemilik_hash';
  end if;

  return v_peran;
end
$$;

revoke all on function public.klaim_akun(text, text) from public, anon;
grant execute on function public.klaim_akun(text, text) to authenticated;
