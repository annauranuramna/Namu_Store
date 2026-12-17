# Namu Store — AI Agent Rules

Project: aplikasi gudang / stok / produksi desktop (Electron 45 + React 19 + TypeScript + Vite + Tailwind CSS v4 + Supabase).
Path source utama: `app/src/` (App.tsx, index.css, pages/, lib/).
Semua AI agent (Qoder, GitHub Copilot, dan lain-lain) **wajib membaca** file ini sebelum mengubah atau menambah UI, copy, atau tata letak.

## Batas kerja

- Commit setiap tugas atau perbaikan selesai, langsung di akhir pekerjaan, sebagai catatan riwayat. Jangan menunggu permintaan commit baru. Jangan push ke remote tanpa permintaan.
- Jangan commit folder alat agent (`.qoder/`), berkas cadangan (`*.bak-*`), atau dokumen sumber berformat biner.
- Jangan longgarkan trigger, tes database, atau aturan HPP/stok/cycle guard agar pemeriksaan lama lulus.
- Setiap aturan atau fitur baru yang dilihat pengguna wajib ditambahkan ke tutorial di `app/src/lib/tutorial.ts` (`PANDUAN`) pada tugas yang sama, dengan langkah berbahasa Indonesia yang bisa diikuti pengguna.
- Migrasi ke Supabase produksi hanya dengan izin eksplisit; uji dulu lewat `npm run uji:lokal` dari `app/`.

## Stack teknis yang harus diketahui AI

| Item | Nilai |
|------|-------|
| Framework UI | React 19 + TypeScript |
| Styling | Tailwind CSS v4 + CSS custom (`app/src/index.css`) |
| Font | `Plus Jakarta Sans Variable` (diimpor di `main.tsx`) |
| Ikon | `lucide-react` — satu library saja, tidak dicampur |
| Desktop | Electron 45 |
| Backend / DB | Supabase + PGlite lokal |
| Komponen | Semua custom CSS di `index.css`, tidak ada component library UI bawaan |

## Installed skills (baca yang cocok dengan tugas)

| Concern | Skill file |
|---------|------------|
| Core filter (wajib, baca dulu) | `skills/antislop/SKILL.md` |
| UI / visual (warna, tata letak, komponen, ukuran ikon, jarak/gap, radius, gerakan) | `skills/antislop-ui/SKILL.md` |
| Tata letak seluler / responsif (breakpoint, target sentuh, overflow, grid runtuh) | `skills/antislop-layoutmobile/SKILL.md` |
| Teks / copy (hapus pola AI dalam tulisan) | `skills/unslop/SKILL.md` |

### Cara memakai `unslop`

- Panduan `skills/unslop/SKILL.md` adalah versi ringkas dari Cursor Pstack dan sudah menjadi skill project ini. Semua AI agent wajib membacanya saat membuat atau mengubah teks yang terlihat oleh pengguna.
- Terapkan untuk label, bantuan, pesan status, tombol, judul, dan copy lain. Jaga arti, nada bahasa Indonesia, serta istilah produk seperti `rejeck` dan `return`.
- `unslop` memandu penulisan teks. Untuk komposisi visual, ukuran, ikon, dan jarak, ikuti `DESIGN.md`, `skills/antislop/SKILL.md`, dan `skills/antislop-ui/SKILL.md`.
- Jangan mengubah teks yang tidak terkait atau menulis ulang seluruh layar saat tugas hanya menyentuh layout.

## Arah desain (kerapian dan proporsi)

Sebelum menyentuh UI, baca `DESIGN.md` bagian **14. Aturan Ketik: Gap, Ikon, Font**. Aturan ini wajib dipatuhi bersama skala radius di bagian 7:
- **Gap antar objek** — pakai skala yang ada, tidak ada padding identik di setiap section.
- **Keterangan kolom** — letakkan teks bantuan di dalam kolom kontrol yang diterangkannya, bukan sebagai item grid lepas yang bisa bergeser.
- **Radius** — kontrol 8px, komponen 10px, panel 14px, dan cangkang 18px. Pil pakai hanya untuk chip dan avatar.
- **Ukuran icon** — hanya `lucide-react`, ukuran sesuai tabel, tidak ada ukuran bebas.
- **Font** — hanya `Plus Jakarta Sans`, teks bantuan minimal 0.75rem, sentence case, tidak ada uppercase paksa.

`DESIGN.md` adalah sumber arah desain; skill antislop adalah filter di atasnya.

## Build dan rilis

### PAKEM BUILD (WAJIB DIKUTI)
Setiap build exe installer **HARUS 1:1** dengan source code. Lihat `app/PAKEM-BUILD.md` untuk detail lengkap.

**Perintah build:**
```bash
npm run app:bangun   # Build + verifikasi otomatis
```

**Verifikasi:**
```bash
npm run verifikasi:build   # Cek konsistensi versi, hash, size
```

**Prinsip:**
- Versi di `package.json` = versi di `dist/` = versi di `latest.yml` = versi di exe
- `latest.yml` sha512 = hash exe yang sebenarnya
- `latest.yml` size = ukuran exe yang sebenarnya
- Build gagal = JANGAN upload ke GitHub
- Verifikasi gagal = JANGAN upload ke GitHub

Semua perintah npm di bagian ini dijalankan dari folder `app/`.

- **Satu-satunya build** — installer NSIS untuk rilis GitHub: `npm run app:bangun`, versi di `app/package.json`, artefak di `app/rilis/`. Tidak ada build demo, portable, atau config electron-builder tambahan.
- **Demo tidak dibuild jadi exe.** Demo dijalankan langsung dari source lewat `app/Luncurkan Demo Lokal.bat` (menjalankan `build:demo` lalu Electron `dist` dengan `NAMI_DEMO_GUDANG=1`, data di `%LOCALAPPDATA%\namu-demo-lokal`).
- **Rilis + pembaruan** — `app/rilis/` menghasilkan `Namu-Store-Setup-<versi>.exe`, `.exe.blockmap`, dan `latest.yml`. Unggah ketiganya ke GitHub Release `annauranuramna/Namu_Store`; aplikasi terpasang memeriksa `latest.yml` sejak dibuka dan tiap 6 jam lewat `electron-updater` (build demo dan smoke tidak pernah menyentuh jaringan rilis). Naikkan `version` di `app/package.json` sebelum build rilis. **Hapus rilis dan tag versi sebelumnya di GitHub setiap kali unggah rilis baru**; sisakan hanya rilis terbaru.
- **Build di dalam workspace bisa gagal** (EBUSY/EPERM): Qoder memegang `default_app.asar` lewat pemantau folder. Jalankan electron-builder dengan output di luar workspace (`-c.directories.output="C:/Users/<user>/AppData/Local/Temp/namu-build"`) lalu salin hasilnya masuk.

## Verifikasi

Jalankan dari folder `app/`:

- `npm run uji:lokal` — migrasi dan logika database di PGlite.
- `npm run uji:galat` — pemeriksaan pesan galat.
- `node scripts/uji-desktop.mjs --demo` — smoke Electron untuk build demo.
- `node scripts/cek-seed-demo.mjs` — seed data contoh gudang.

Ulangi cek yang terkait perubahan, bukan hanya typecheck.

## Two Usage Modes (antislop core)

Sebelum memulai pekerjaan UI/copy/tata letak, atasi mode dalam urutan ketat ini:

1. **Instruksi sesi eksplisit** — jika Anda secara eksplisit memilih `during` atau `after` dalam obrolan ini, itu menang. Sampaikan `antislop active: <mode> (session override).` sekali.
2. **Preferensi global** — baca `%APPDATA%\antislop\settings.json` (Windows) atau `~/.config/antislop/settings.json` (Linux/macOS), hanya field `mode` (`during`, `after`, atau `ask`). Sampaikan `antislop active: <mode> (global preference).` sekali.
3. **Tanya jika belum teratasi** — jika belum ada mode yang teratasi, tanya: "Kapan Anda ingin menggunakan antislop? 1. SELAMA proyek saat bekerja. 2. SETELAH proyek selesai." Akhiri tanggapan dan tunggu jawaban sebelum review, perencanaan, atau konsep UI.

Instruksi sesi selalu menang atas preferensi tersimpan. Jangan biarkan file pengganti mode yang dipilih dalam obrolan saat ini.

## Delivery Gate

Sebelum menyampaikan hasil pekerjaan UI/copy, jalankan Delivery Gate dari `skills/antislop/SKILL.md` dan keluarkan laporan PASS/FAIL dengan bukti konkret per item. Hasil yang disampaikan tanpa ini belum selesai.

<!-- antislop:start -->
## antislop
Untuk pekerjaan UI, copy, tata letak seluler, atau teks, baca `skills/antislop/SKILL.md` (core) lalu skill yang sesuai:
- UI / visual: `skills/antislop-ui/SKILL.md`
- Teks & copy: `skills/unslop/SKILL.md`
- Tata letak seluler / responsif: `skills/antislop-layoutmobile/SKILL.md`
Sebelum memulai, ikuti "Two Usage Mode" dari core dalam urutan ketat: instruksi sesi eksplisit dulu, lalu preferensi global, lalu tanya. Instruksi sesi selalu menang. Untuk mode yang teratasi, katakan `antislop active: <mode> (session override).` atau `antislop active: <mode> (global preference).` sekali sebelum menyajikan temuan atau melakukan perubahan, gunakan mode dan sumber sebenarnya.
Jika mode belum teratasi, tanya during/after dan akhiri tanggapan; tunggu jawaban sebelum review, perencanaan, atau konsep UI apa pun. Untuk tugas baca-saja, letakkan pemberitahuan mode aktif hanya di awal tangkapan akhir, tidak dalam pesan progres. Untuk tugas edit, sampaikan sebelum edit pertama dan abaikan di tangkapan akhir.
Untuk memperbarui antislop nanti: unduh `antislop.md` lagi, atau salin ulang folder skill dari rilis yang sama dengan core ini.
<!-- antislop:end -->
