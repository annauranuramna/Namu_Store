# Namu Store

Aplikasi desktop gudang dan produksi untuk toko online: bahan, produksi bertingkat, pengiriman, return, rejeck, dan laporan. Electron 45 + React 19 + TypeScript + Supabase.

- **PRD (Product Requirements Document):** [`PRD.md`](PRD.md)
- **Catatan lengkap proyek, riwayat, dan cara pakai fitur:** [`CATATAN-PROYEK.md`](CATATAN-PROYEK.md)
- **Aturan kerja untuk kontributor/AI:** [`AGENTS.md`](AGENTS.md)
- **Arah desain:** [`DESIGN.md`](DESIGN.md)
- **24 poin permintaan klien + status:** [`penjelasan-revisi-sistem.md`](penjelasan-revisi-sistem.md)

## Menjalankan

    cd app
    npm install
    npm run dev          # tampilan di browser
    npm run app:coba     # aplikasi Electron

## Menguji

    cd app
    npm run uji:lokal
    npm run uji:galat
    node scripts/uji-desktop.mjs --demo

## Membangun

    cd app
    npm run app:bangun                 # installer rilis ke app/rilis/
    npm run app:bangun-demo-portabel   # exe demo portable
