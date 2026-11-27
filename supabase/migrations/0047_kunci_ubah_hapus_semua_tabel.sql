-- 0047_kunci_ubah_hapus_semua_tabel.sql
-- Perbaikan 0045. Pemeriksaan 0045 memakai "kalau syaratnya belum menyebut adalah_admin", sehingga
-- kebijakan yang berbunyi "pemilik baris atau master" dianggap sudah aman padahal staff tetap
-- boleh mengubah barisnya sendiri lewat API tabel. Sekarang setiap kebijakan UPDATE dan DELETE
-- di schema public dibungkus ulang tanpa syarat dengan fun.adalah_admin().
--
-- Membungkus dua kali tidak mengubah arti: (syarat and admin) and admin = syarat and admin.
-- Kebijakan SELECT dan INSERT tidak disentuh, jadi staff tetap bisa membaca daftar dan menambah
-- catatan baru lewat layar. Perubahan dari staff sekarang hanya berjalan lewat permintaan izin
-- (0046), yang dieksekusi master.

do $$
declare
  r record;
  syarat text;
begin
  for r in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and cmd in ('UPDATE', 'DELETE')
  loop
    syarat := coalesce(r.qual, 'true');
    execute format(
      'alter policy %I on %I.%I using ((%s) and fun.adalah_admin())',
      r.policyname, r.schemaname, r.tablename, syarat
    );

    if r.cmd = 'UPDATE' then
      execute format(
        'alter policy %I on %I.%I with check ((%s) and fun.adalah_admin())',
        r.policyname, r.schemaname, r.tablename, coalesce(r.with_check, syarat)
      );
    end if;
  end loop;
end $$;

-- Pemeriksaan: tidak boleh ada lagi kebijakan ubah/hapus yang lolos untuk staff. Perilakunya
-- sendiri diuji di supabase/tests/fondo.sql nomor 92 (staff mengubah baris miliknya ditolak).
do $$
declare
  sisa text;
begin
  select string_agg(tablename || '.' || policyname, ', ')
    into sisa
  from pg_policies
  where schemaname = 'public'
    and cmd in ('UPDATE', 'DELETE')
    and position('adalah_admin' in coalesce(qual, 'true')) = 0;

  if sisa is not null then
    raise exception 'Masih ada kebijakan ubah/hapus tanpa izin master: %', sisa;
  end if;
end $$;

notify pgrst, 'reload schema';
