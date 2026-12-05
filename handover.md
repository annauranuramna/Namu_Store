# Handover Namu Store

Terakhir diperbarui: 5 Des 2026, versi 0.5.1.

## Sedang dikerjakan

- Perbaikan bagiCepat di Data Return: keputusan baik/rusak/buang hanya di Proses 3 (produk jadi); Proses 1 dan 2 mengikuti sisa turun, karena proses 1-2-3 adalah pembuatan 1 produk. `npx tsc --noEmit` lulus. Belum di-build/rilis.

- Laporan pemilik produk: di Data Return, barang yang sama tampil dua baris di Proses 1 dan 2 (bukti gambar `tangkapan-layar/double.jpg`, TUTUP BESAR LUBANG KUNCI: BODI BESAR, PEMBATAS BESAR, TUTUP BESAR KUNCI masing-masing muncul dua kali dengan Masuk 3 dan 4).
- Perbaikan sudah ditulis di commit setelah `0dd91ad`: baris dengan barang sama dalam satu proses digabung di layar, lalu angka yang diketik dibagi ke tiap jalur saat disimpan. `npx tsc --noEmit` bersih, `npm run build:demo` lulus, `node scripts/cek-seed-demo.mjs` SEMUA LULUS.
- Belum dilihat langsung di layar, karena data contoh seed dan Supabase produksi tidak punya komponen yang dipakai dua induk. Perlu data seperti punya pemilik produk untuk memastikan tampilannya.

## Selesai

### Rilis 0.5.0

- `app/package.json` dan `app/package-lock.json` naik dari 0.4.9 ke 0.5.0 (commit `0dd91ad`).
- Build `npm run app:bangun` lulus, `verifikasi:build` lulus: exe 122.128.530 byte, sha512 `latest.yml` cocok dengan exe.
- Push ke `origin/master` (dari `d988aee` ke `0dd91ad`).
- Rilis GitHub `v0.5.0` terbit di https://github.com/annauranuramna/Namu_Store/releases/tag/v0.5.0 dengan tiga aset: `Namu-Store-Setup-0.5.0.exe`, `.exe.blockmap`, `latest.yml`. Dicek ulang: `latest.yml` di GitHub identik dengan yang lokal, exe menjawab 200 dengan panjang 122.128.530 byte.

### Fitur return ½ jadi bertingkat (0.5.0)

- Commit `20fa3d3`: migrasi `0072_return_setengah_bertingkat.sql` (fungsi `fun.tree_return_setengah`, tabel `public.rincian_return_setengah`, `catat_return_setengah` cascade sisa turun).
- Commit `23b5b22`: migrasi `0073_return_buang_keuangan.sql` (`v_return_buang`, pelebaran constraint `rejeck_stok_template_jenis_check` ke `setengah2`/`setengah3`).
- Commit `241cbd5`: `app/src/pages/DataReturn.tsx` memakai `rincian_return_setengah`; kolom Masuk, Baik, Rusak, Buang, Sisa turun; fallback ke snapshot satu tingkat bila RPC tidak ada.
- Commit `af63415`: emulator demo (`treeSetengah`, `ujiKomponenBertingkat`, `rincianReturnSetengah`, cabang setengah di `catatReturnKomponen`).
- Commit `717e2d5`: bagian "Dibuang dari return" di `DataRejeck.tsx` membaca `v_return_buang`.
- Commit `a35b30e`: urutan grup proses di layar Data Return dibalik jadi Proses 3, 2, 1.
- Migrasi `0071`, `0072`, `0073` sudah terpasang di Supabase produksi (`public.migrasi` 72 baris, terakhir `0073`, tabel bisnis masih kosong).

## Status pemeriksaan

- `npm run uji:lokal` (PGlite): 121/121 lulus, terakhir sebelum rilis 0.5.0.
- `npm run build:demo`: lulus.
- `node scripts/cek-seed-demo.mjs`: SEMUA LULUS, terakhir sebelum rilis 0.5.0.
- `node scripts/uji-desktop.mjs --demo`: **GAGAL** pada langkah reset, 5 Des 2026. Pesan: `kategori uji masih ada setelah reset: +tambah,Bahan Baku,Cat,Cetak,Kaleng,Kayu,Smoke`. Data bahan kembali ke 18 baris dan bahan uji hilang, hanya kategori `Smoke` tersisa di pilihan kategori bahan. Belum ditelusuri akar masalahnya. Dugaan awal: tombol di banner demo sekarang bernama "Restore data" (skrip smoke mencari teks itu) dan pemulihan cadangan membawa kategori buatan pengguna, sementara skrip smoke mengharapkan kategori persis seed.
- Folder data demo lama dipindahkan ke `%LOCALAPPDATA%\namu-demo-lokal-cadangan-<tanggal>` saat menelusuri galat di atas, isinya bisa dibuang.

## Langkah berikutnya

- Minta pemilik produk mencoba ulang return yang tadi dobel, lalu pastikan tiap barang muncul sekali per proses dan angkanya tetap pas setelah disimpan.
- Perbaikan cadangan demo: `demo:backup`, `demo:restore`, dan `demo:backup-status` di `app/electron/main.cjs` tidak lagi diblokir oleh flag build-time `DEMO`, sehingga "Coba demo" di build asli (instalasi produksi) ikut menulis `backup-demo-namu.json` ke `C:\Data Namu Store` / `D:\Data Namu Store` dan bisa dipulihkan. `demo:reset` tetap dibatasi agar data toko asli tidak ikut terhapus.
- Kalau masih dobel, periksa apakah `rincian_return_setengah` mengembalikan `stok_id` berbeda untuk barang yang namanya sama (dua template kembar), karena penggabungan memakai `jenis` + `stok_id`.

## Catatan untuk AI berikutnya

- `dist/` saat ini berisi build demo. Untuk rilis wajib `npm run app:bangun` dari `app/`, yang membangun ulang `dist` mode produksi.
- Migrasi ke Supabase produksi hanya lewat izin eksplisit. `.env` hanya punya `SUPABASE_ACCESS_TOKEN` dan `SUPABASE_PROJECT_REF`, jadi migrasi dikirim lewat `POST https://api.supabase.com/v1/projects/{ref}/database/query`.
- `HANDOFF.md` di akar repo adalah arsip 17 Nov 2026 dan tidak berlaku; `CATATAN-PROYEK.md` yang lebih baru.
- Aturan Delivery Gate dan antislop ada di `AGENTS.md` dan `skills/antislop/SKILL.md`.

## Rilis 0.5.1 (5 Des 2026)
- Perbaikan backup demo di build produksi (commit `52132d7`), push `master`, rilis `v0.5.1` terbit dengan 3 aset; verifikasi build lulus.

## Alat portable pengumpul data demo (5 Des 2026)
- Folder `alat-backup-demo/`: `Jalankan-Ambil-Data.bat` + `Ambil-Data-Demo.ps1` + `README.txt`.
- Mengumpulkan `%APPDATA%\Namu Store`, `%APPDATA%\Namu Store Demo`, backup C/D, dan folder portable `data` ke ZIP di Desktop.
- Dipakai jika backup otomatis gagal, agar data asli klien bisa dikirim ke pengembang.

## Analisis data backup demo (5 Des 2026)
- Sumber: `D:\Data Namu Store\backup-demo-namu.json` (1 pengiriman, 25 "BRI BESAR KUNCI" ke BORO).
- Snapshot komposisi memiliki 13 bahan, status `lengkap:false`.
- Data Return mode "bahan" (urai) meminta pembagian per bahan: Simpan stok (Baik) + Buang + Perbaiki harus sama dengan jumlah bahan dari komposisi × jumlah return.
- Kebingungan pengguna kemungkinan dari banyak baris bahan dan input tiga kolom. Opsi: gunakan mode "barang jadi" jika produk utuh masuk stok, atau biarkan kolom "Simpan stok" terisi otomatis dari sisa (Buang+Perbaiki) untuk mengurangi input manual.

## Pembagian cepat Data Return (5 Des 2026)
- Panel "Pembagian cepat (per barang)" + tombol "Bagi ke semua bahan" di Data Return (commit 585307b).
- Operator memasukkan jumlah barang baik/rusak/buang; sistem membagi setiap bahan/komponen proporsional; hasil tetap bisa disesuaikan per baris.

## Demo lokal memakai data dari D:\Data Namu Store (5 Des 2026)
- Launcher `app/Luncurkan Demo Lokal.bat` kini menyetel `NAMI_DEMO_PAKAI_BACKUP=1`.
- `app/electron/main.cjs`: flag diteruskan lewat argumen `--namu-demo-pakai-backup=1` saat mode demo.
- `app/electron/preload.cjs`: `window.namuDemo.pakaiBackup` mengekspos flag.
- `app/src/App.tsx`: saat demo dan flag aktif serta localStorage kosong, otomatis memanggil `restore()` (baca `D:\Data Namu Store\backup-demo-namu.json`), menulis ke localStorage, lalu reload. Guard sessionStorage mencegah loop.
- `app/src/lib/mode.ts`: tambah `pakaiBackup?` di tipe Window.
- Smoke test tetap memakai seed (flag tidak disetel), jadi tidak terpengaruh.
- Verifikasi: `npx tsc --noEmit` lulus, `npm run build:demo` lulus.

## Audit sistem (5 Des 2026)
- Audit alur input bahan → data return; artifact "Audit Sistem Namu Store: Input Bahan → Data Return". Uji lokal 121/121 + uji galat 25/25 lulus; migrasi produksi sampai 0073. E2E/akun asli tidak diuji.

## Uji lokal (5 Des 2026)
- `npm run uji:lokal`: 121/121 lulus (PGlite). Logika input/simpan lokal berjalan.

## Review lanjutan (5 Des 2026)
- Ekstraksi helper Supabase generik ditunda: pola query berbeda per halaman, abstraksi tambahan tidak diminta dan berisiko. Tetap ponytail.

## Review/simplify DataReturn (5 Des 2026)
- Hapus mode hasil 'urai' yang tidak pernah dipakai (tipe, cabang UI, modeKomponen). Tersisa mode bahan/barang_jadi/setengah/urai_setengah. tsc + build:demo lulus.

## Audit bloat (5 Des 2026)
- Audit seluruh project: 3 file terbesar `lib/demo.ts` (6.151), `pages/Produksi.tsx` (4.881), `pages/DataReturn.tsx` (2.138). Tidak ada console.log/TODO/impur tak terpakai. Laporan di artifact "Audit Bloat Project Namu Store". Tidak ada perubahan kode.

## Revert Data Return ke versi 0.5.1 (5 Des 2026)
- Panel "Pembagian cepat (per barang)" + `bagiCepat` di `app/src/pages/DataReturn.tsx` dihapus; cara olah Data Return kembali seperti installer 0.5.1.
- `npx tsc --noEmit` lulus.

## Catatan demo lokal & data klien (5 Des 2026)
- Auto-restore dari D:\Data Namu Store\backup-demo-namu.json berjalan (terverifikasi: localStorage memuat data Celengan).
- File backup D: saat ini berisi data contoh (Celengan Kaleng/Kayu, dll.), BUKAN data "BRI BESAR KUNCI" yang disebut sebelumnya. Data BRI kemungkinan sudah tertimpa oleh auto-backup demo sebelumnya, atau tidak pernah tersimpan di mesin ini.
- Untuk memuat data BRI, user perlu menyediakan file backup asli (backup-demo-namu.json berisi BRI) — taruh di D:\Data Namu Store\ (timpa file sekarang), lalu Reset data + muat ulang, atau hapus folder %LOCALAPPDATA%\namu-demo-lokal.
- Perlindungan: mode pakaiBackup sekarang TIDAK menimpa file D: saat data diedit (simpanDemo tidak memanggil backup() dalam mode pakaiBackup). Ini mencegah data klien tertimpa lagi.
- Verifikasi: tsc --noEmit lulus, build:demo lulus.
