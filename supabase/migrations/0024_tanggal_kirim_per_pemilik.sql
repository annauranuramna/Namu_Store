-- 0024_tanggal_kirim_per_pemilik.sql
-- Tanggal kirim unik per akun, bukan per database.
--
-- 0017 memasang satu index unik pada `pengiriman (tanggal)` saat semua data masih satu toko.
-- 0020 lalu mengganti pemeriksaan tanggal kembar di `catat_pengiriman`/`ubah_pengiriman`
-- menjadi per pemilik, tetapi index lamanya tidak pernah dilepas: akun kedua yang mengirim di
-- tanggal yang sudah dipakai akun lain lolos pemeriksaan, lalu ditolak index dengan pesan
-- `pengiriman_tanggal_unik`. Index pengganti menyimpan aturan yang sama untuk tiap akun:
-- satu catatan kirim per hari per akun, tanpa menahan akun lain.

drop index if exists public.pengiriman_tanggal_unik;

create unique index if not exists pengiriman_pemilik_tanggal_unik
  on public.pengiriman (pemilik, tanggal);
