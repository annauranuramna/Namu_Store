# Namu Store — AI Agent Rules

Project: aplikasi gudang / stok / produksi desktop (Electron 45 + React 19 + TypeScript + Vite + Tailwind CSS v4 + Supabase).
Path source utama: `app/src/` (App.tsx, index.css, pages/, lib/).
Semua AI agent (Qoder, GitHub Copilot, dan lain-lain) **wajib membaca** file ini sebelum mengubah atau menambah UI, copy, atau tata letak.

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

## Arah desain (fokus tiga hal dulu)

Sebelum menyentuh UI, baca `DESIGN.md` bagian **14. Aturan Ketik: Gap, Ikon, Font**. Ketiganya wajib dipatuhi:
- **Gap antar objek** — pakai skala yang ada, tidak ada padding identik di setiap section.
- **Ukuran icon** — hanya `lucide-react`, ukuran sesuai tabel, tidak ada ukuran bebas.
- **Font** — hanya `Plus Jakarta Sans`, sentence case, tidak ada uppercase paksa.

`DESIGN.md` adalah sumber arah desain; skill antislop adalah filter di atasnya.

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
