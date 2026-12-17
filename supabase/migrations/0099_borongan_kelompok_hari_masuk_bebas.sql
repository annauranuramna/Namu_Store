-- 0099: Hari masuk anggota borongan kelompok mengikuti periode bebas (maksimal 367 hari).
-- Constraint lama masih membatasi 0..7 hari, sehingga periode lebih dari 7 hari gagal disimpan.

alter table public.borongan_kelompok_mingguan_anggota
  drop constraint if exists borongan_kelompok_mingguan_anggota_hari_masuk_check;

alter table public.borongan_kelompok_mingguan_anggota
  add constraint borongan_kelompok_mingguan_anggota_hari_masuk_check
  check (hari_masuk between 0 and 367);

notify pgrst, 'reload schema';
