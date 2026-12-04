# HANDOFF (ARSIP, 17 Nov 2026) — Lanjutkan Pekerjaan Qoder (Namu Store)

> **ARSIP. Jangan dipakai sebagai petunjuk kerja.** Berkas ini mencatat satu sesi pada 17 Nov 2026 (versi 0.3.6, poin 8 dari 24). Kondisi proyek terbaru ada di [`CATATAN-PROYEK.md`](CATATAN-PROYEK.md) (4 Des 2026, versi 0.4.5, migrasi sampai 0068) dan status poin 13 sampai 24 di [`penjelasan-revisi-sistem.md`](penjelasan-revisi-sistem.md).
>
> Yang sudah tidak berlaku dari berkas ini:
> - **Langkah §5 dan prompt §9** (bump 0.3.7, build exe, smoke exe, memori Qoder): sudah lewat. Versi sekarang 0.4.5 dan rilis terakhir `app/rilis/Namu-Store-Setup-0.4.5.exe`.
> - **Tiga tingkat produksi**: kini empat tab proses (Proses Barang 1, 2, 3, lalu Template Barang). Tugas #36 dan `uji:lokal` 78/78 sudah usang; jumlah uji lokal bertambah.
> - **Aturan §0 "Template Barang hanya boleh hasil Proses Barang 2"**: sudah diganti. Migrasi `0040` (25 Nov) mengizinkan Template Barang memakai bahan dan packing langsung, dan komponen ½ jadinya hanya hasil Proses Barang 3 atau barang jadi beli. Catatan 25 Nov di §0 berkas ini sudah menyebutnya.
> - **Migrasi 0033 "belum diterapkan ke produksi" (§8)**: sudah terpasang; migrasi 0001 sampai 0042 tercatat terpasang per 25 Nov.
> - **Path `F:\Tools\Namu Store 1`**: folder proyek sekarang `F:\Tools\Namu Store`.
> - **Daftar poin yang "belum" (9 sampai 24)**: sebagian besar sudah dikerjakan, lihat tabel status di `CATATAN-PROYEK.md` bagian 7.
>
> Yang masih berguna sebagai sejarah: alasan di balik aturan aliran produksi bertingkat (§0, §4a) dan bahwa trigger database tidak boleh dilonggarkan demi membuat uji lama lolos. Aturan kerja umum (§7: antislop, Delivery Gate, jangan ubah rumus perhitungan, jangan commit tanpa diminta) tetap berlaku dan sebaiknya dibaca dari `AGENTS.md`.

---

**Dibuat:** 2026-11-17 17:40 (WIB)
**Sumber:** sesi Qoder `0f5a4637-6091-47b2-af40-a85828786e28`, workspace `F:\Tools\Namu Store`
**Catatan (24 Nov 2026):** folder proyek sekarang `F:\Tools\Namu Store 1`. Path di bawah sudah disesuaikan; path di baris ini adalah lokasi folder saat sesi itu berjalan.
**Sebab berhenti:** kuota token Qoder habis — `inference.remoteChat.stream failed (403)` pada 2026-11-17 16:40:16, tepat saat memverifikasi langkah F smoke test (tugas #34). Bukan error kode.

---

## TL;DR untuk AI berikutnya

Fitur **produksi 3 tingkat** (bahan → Proses Barang 1 → Proses Barang 2 → Template Barang) **sudah ditulis dan konsisten di source**: migrasi, emulator demo, UI, seed demo, dan smoke test.

Yang **belum**: hanya exe demo (masih 0.3.6, target 0.3.7). Smoke Electron sudah **lulus** 17 Nov 19:08 (setelah sapuan teks penuh), `uji:lokal` **78/78** (§4), probe aturan aliran **12/12** (§4a).

Jangan mengulang dari nol. Kerjakan bagian **§5 Langkah Lanjutan** berurutan.

---

## 0. Maksud poin 8 — ini tambahan dari pemilik produk

Poin 8 di `penjelasan-revisi-sistem.md` hanya berbunyi "harus ada template barang setengah jadi". Yang dikerjakan hari ini adalah **tambahan** untuk poin itu, kata-kata pemilik produk:

> "setelah 'Input Bahan Barang', maka stoknya atau barangnya hanya bisa diolah untuk digunakan di 'Proses Barang', dan kita ganti namanya jadi 'Proses Barang 1', lalu buat lagi sebuah tab di sampingnya 'Proses Barang 2' yang mana proses barang 2 ini bisa akses 2 tempat yaitu data dari 'Input Bahan Barang' dan 'Proses Barang 1'. Dan setelah itu, barulah 'Template Barang' kini hanya bisa akses dari 'Proses Barang 2', rapihkan tabnya sesuai flow. Dan ini masih sementara, lakukan dulu sesuai instruksi dengan catatan pertahankan hal-hal yang penting, hal-hal yang berhubungan dengan perhitungan jaga baik-baik."

Artinya **bukan** sekadar menambah satu jenis barang, tapi mengunci aliran antar tab:

1. Bahan masuk → hanya dipakai di **Proses Barang 1**.
2. **Proses Barang 2** boleh memakai bahan **dan** hasil Proses Barang 1.
3. **Template Barang** hanya boleh memakai hasil Proses Barang 2.
4. Perhitungan (HPP bertingkat, stok, `terpakai`) tidak boleh berubah.
5. Statusnya **sementara** — jangan menambah arsitektur yang tidak diminta.

**Dikonfirmasi pemilik produk (17 Nov 2026):** Template Barang **selalu** harus lewat Proses Barang 2 — termasuk produk yang sama sekali tidak memakai P1. Contoh: gantungan kunci dari kayu + stiker, tanpa komponen setengah jadi, tetap wajib punya template `setengah2` dulu. P2 karena itu berfungsi sebagai **gerbang wajib** sebelum barang bisa jadi.

**Diperbarui 25 Nov 2026 (permintaan pemilik produk):** Template Barang kini boleh memakai **bahan langsung dari Input Bahan Barang** dan bahan packing, sama seperti Proses Barang 3. Komponen ½ jadinya tetap hanya hasil Proses Barang 3 atau barang jadi beli, dan gerbang P1 → P2 → P3 tidak berubah. Penegaknya `supabase/migrations/0040_template_barang_bahan.sql` dan `app/src/lib/demo.ts`; uji matriks tingkat ada di `supabase/tests/fondo.sql` nomor 79.

Konsekuensi yang sudah benar di UI: saat tab Template Barang belum punya kandidat, form menampilkan "Belum ada barang ½ jadi 2. Buat dulu di tab Proses Barang 2." (`Produksi.tsx` baris 1488–1491 dan 2408–2410). Jangan ubah teks itu menjadi pemilih kosong.

Aturan ini sudah ditegakkan di database, bukan cuma di UI. Buktinya di `0033_proses_barang_dua_tingkat.sql`:

| Aturan | Baris |
|---|---|
| `setengah` hanya boleh berisi bahan, komponen ditolak | 52–57 |
| `setengah2` boleh bahan + `setengah`; `setengah2` lain ditolak | 94–96 |
| `jadi` menolak bahan langsung | 37–42 |
| `jadi` hanya boleh komponen `setengah2` | 91–93 |
| Pindah `jenis` ditolak bila template masih dipakai sebagai komponen | 25–60 |

Karena itu **jangan melonggarkan trigger** untuk membuat test lama lolos. Test lama yang harus menyesuaikan diri.

---

## 1. Fitur yang sedang dikerjakan

Alur produksi dipecah tiga tingkat, masing-masing tab sendiri di menu Produksi:

| Tab | `template.jenis` | Boleh berisi |
|---|---|---|
| Proses Barang 1 | `setengah` | bahan saja |
| Proses Barang 2 | `setengah2` | bahan + barang ½ jadi (`setengah`) |
| Template Barang | `jadi` | hanya barang ½ jadi 2 (`setengah2`) |
| Catat produksi | — | satu tempat, optgroup per tingkat |
| Stok barang | — | segmen Semua / Barang jadi / ½ jadi / ½ jadi 2 |

Urutan tab: `Proses Barang 1, Proses Barang 2, Template Barang, Catat produksi, Stok barang` (dikunci di smoke `main.cjs`). Pindah tab wizard membatalkan draft dengan pesan. HPP dihitung bertingkat dengan penjaga siklus.

---

## 2. Status tugas Qoder

| # | Tugas | Status | Bukti |
|---|---|---|---|
| 31 | Baca kode & petakan perubahan 3 tingkat | selesai | — |
| 32 | Migrasi 0033 + emulator `demo.ts` jenis `setengah2` | selesai | `supabase/migrations/0033_proses_barang_dua_tingkat.sql` (14:28), `app/src/lib/demo.ts` (14:31) |
| 33 | `Produksi.tsx`: 5 tab + wizard per tingkat | selesai | `app/src/pages/Produksi.tsx` (15:33), `type TabProduksi = 'proses1'\|'proses2'\|'template'\|'catat'\|'stok'` |
| 34 | Perbarui smoke `main.cjs` untuk alur 3 tingkat | **selesai, LULUS** | `node scripts/uji-desktop.mjs --demo` → `SMOKE_DEMO_OK`, 17 Nov 18:36 (ulang setelah sapuan teks) |
| 35 | Perbarui `uji-lokal`/`cek-seed` & verifikasi penuh | **selesai** | `fondo.sql` 8 fixture diperbaiki → 78/78 (lihat §4) |
| 36 | Build exe 0.3.7 + smoke exe + Delivery Gate | **belum** | `app/package.json` masih `0.3.6` |

### Posisi di roadmap klien: baru poin 8 dari 24

Ini pekerjaan besar yang belum selesai. `penjelasan-revisi-sistem.md` memuat 24 poin revisi klien (`system tambahan.docx`).

| Poin | Isi | Status |
|---|---|---|
| 1–5 | kemasan, pencarian, riwayat, urut abjad, satu barang satu entri | selesai |
| 6 | total nominal rupiah di tiap daftar | selesai (tugas #8) |
| 7 | laporan pembelian per periode | selesai (tugas #18) |
| **8** | **template barang setengah jadi + aliran 3 tab** | **sedang dikerjakan** |
| 9–24 | nota input, tambah stok jadi, komposisi bebas, S.O., pengeluaran packing, cetak, dsb. | belum |

Catatan: status di `penjelasan-revisi-sistem.md` dibuat 16 Nov, jadi poin 6 dan 7 masih tertulis "belum" di sana padahal sudah jalan.

Poin yang **bergantung** pada poin 8 dan sebaiknya dikerjakan setelahnya: **19** (return masuk stok jadi/setengah jadi), **12** (S.O. untuk semua tingkat), **16** (pengingat stok per tingkat), **20** (rejeck dari semua jenis), **11** (komposisi dari mana saja — beririsan langsung dengan aturan aliran di atas, perlu keputusan sebelum menyentuh `template_bahan` lagi).

---

## 3. Hasil verifikasi terakhir (saya jalankan, bukan klaim Qoder)

| Perintah | Hasil | Catatan |
|---|---|---|
| `npx tsc --noEmit` | **PASS** (exit 0) | di `app/` |
| `npm run uji:galat` | **PASS** 25/25 | |
| `node scripts/cek-seed-demo.mjs` | **PASS semua**, exit 0 | 11 template (5 jadi + 3 ½ jadi + 3 ½ jadi 2), 20 batch produksi, semua stok konsisten, tidak ada stok minus |
| `npm run uji:lokal` | **PASS 78/78** | setelah 8 fixture `fondo.sql` diberi `jenis` yang benar (17 Nov 17:58) |
| Probe aturan aliran 3 tingkat | **PASS 12/12** | dijalankan 17 Nov pada PGlite + seluruh migrasi; lihat §4a |
| `node scripts/uji-desktop.mjs --demo` | **PASS**, exit 0 | `SMOKE_DEMO_OK` 17 Nov 19:08 (setelah sapuan teks penuh); HPP tetap 8.400 / 9.100 / 136.500 / 54.600; tab 5 urut; layar sempit `bocor:false` |
| `npm run build:demo` | **PASS** (exit 0, 3,7 detik) | `dist` 17 Nov 18:36; hanya peringatan ukuran chunk |
| Sapuan teks antislop (R-02) | **PASS** | 41 kalimat diganti di 12 berkas; pindai ulang: prosa 0 di `src` maupun `electron`; 6 ekspektasi `uji:galat` dan 5 ekspektasi smoke disesuaikan |

Artinya: kode TypeScript, build demo, dan emulator demo sehat. Yang rusak hanya suite Postgres lokal, karena test lama belum mengikuti aturan komposisi baru.

Exe demo yang ada sekarang: `app/rilis-demo-baru3/Namu-Store-Demo.exe`, 105,8 MB, **versi 0.3.6**, dibuat 13:24 — jadi **belum memuat fitur 3 tingkat**.

---

## §3b. Sapuan antislop 17 Nov 18:36, lanjutan 19:08 (R-02, R-39)

Mode: `during` (preferensi global `%APPDATA%\antislop\settings.json`). Gate dijalankan pada layar poin 8, lalu diperluas ke seluruh teks aplikasi.

**Yang diperbaiki:**

1. `app/src/index.css`: `.segmen button` diberi `cursor: pointer`. Tailwind v4 memakai `cursor: default` untuk button, dan `.segmen` belum pernah menunjuk sendiri, jadi kelima tab tidak menampilkan kursor tangan. Aturan lama tidak ditimpa, hanya ditambah.
2. **39 kalimat ber-em dash diganti** titik, titik dua, tanda kurung, atau pemisah `·`. Rincian: 9 di alur produksi (`App.tsx`, `lib/format.ts`, `lib/demo.ts`), lalu 30 di halaman lain (`DataPengiriman`, `DataRejeck`, `DataReturn`, `FormatPaket`, `InputBahanPacking`, `InputBahanBarang`, `TambahStok`) plus 2 di `electron/cadangan.cjs` dan `electron/google.cjs`. Hasil pindai ulang: **prosa 0, penanda-kosong 30, komentar 36**.
3. `scripts/uji-galat.mjs`: 6 ekspektasi teks disesuaikan. Tetap 25 uji, 25 lulus.
4. `electron/main.cjs`: 5 ekspektasi teks disesuaikan karena labelnya memang berubah (`Paku 3/8 x 40 mm · BHN-BBK-05`, dua label rekap `... · N barang`, dua teks rekap di blok paket) dan satu pemeriksaan huruf (`Takarannya belum diisi`). **Tidak ada angka, kolom, atau cakupan uji yang diubah.**

**Yang sengaja TIDAK diubah:**

- **Penanda sel kosong `—`** (30 tempat di 8 berkas). Ini glif nilai kosong, bukan tanda baca, dan smoke mengunci nilainya (mis. `bodi[4] === '—'` di `main.cjs:5565`). Mengubahnya berarti 30 call site + 8 assert demi nol manfaat bagi operator. Alasan dicatat di sini, bukan diubah diam-diam.
- **Istilah "½ jadi" / "½ jadi 2"**: dipakai konsisten di kode, smoke, dan emulator (60/68/35 kemunculan). Rename bukan perbaikan gate, dan akan mengubah istilah yang sudah dipakai smoke.
- **Komentar kode** yang memakai em dash (36 baris): bukan teks yang dibaca operator.

**Catatan gate:** R-32 (navigasi keyboard) dan klik manual per elemen belum dijalankan manusia; yang ada adalah click-through otomatis smoke 19:08. Jangan klaim PASS untuk dua item itu.

---

## 4. SELESAI — `uji:lokal` 78/78 (jangan diubah balik)

**Hasil:** `78 uji, 78 lulus, 0 gagal`. Backup sebelum perubahan: `supabase/tests/fondo.sql.bak-20261117-1745`.

**Yang diubah:** hanya kolom `jenis` pada 8 `insert into public.template` di `fondo.sql`, dari default `'jadi'` menjadi `'setengah'`:

| Baris (sebelum edit) | Template |
|---|---|
| 1149 | `Celengan Ka'bah` |
| 3142 | `Produk Kertas` |
| 3193 | `Produk Susu` |
| 3605 | `Produk Ruang A` |
| 3625 | `Produk Ruang B` |
| 3879 | `Produk Lem Dua Kali`, `Produk Lem Normal` |
| 3927 | `Produk Uji Jual` |
| 3986 | `Produk Lem Potongan 4`, `Produk Lem Potongan 3` |

**Yang TIDAK diubah:** tidak ada assert yang dihapus, tidak ada angka yang digeser, tidak ada trigger/migrasi yang dilonggarkan. Semua template itu memang berkomposisi bahan mentah, jadi `setengah` (Proses Barang 1) adalah klasifikasi yang benar — bukan kompromi. `catat_produksi` tetap menulis ke `produksi` + `produksi_bahan`, dan `jaga_stok_jadi` tidak memfilter `jenis`, sehingga angka stok/HPP di uji lama tidak bergeser.

### §4a. Bukti aturan aliran benar-benar ditegakkan (probe 17 Nov)

Dijalankan langsung ke PGlite + seluruh migrasi, 12 pemeriksaan, **12 sesuai**. Hasil penting:

| Percobaan | Hasil |
|---|---|
| P1 berisi bahan | diterima |
| P1 berisi komponen | ditolak — "Barang ½ jadi hanya boleh dipakai template Proses Barang 2" |
| P2 berisi bahan + P1 | diterima |
| P2 berisi P2 | ditolak — "Barang ½ jadi 2 hanya boleh dipakai template barang jadi" |
| Template Barang berisi P2 | diterima |
| Template Barang berisi bahan langsung | ditolak — "…bukan bahan langsung" |
| Template Barang berisi P1 langsung | ditolak |
| Pindah jenis P1/P2 yang sudah dipakai | ditolak — "masih dipakai sebagai komponen" |
| Produksi barang jadi sebelum P2 diproduksi | ditolak — "Stok belum cukup — P2 Probe: perlu 5 buah, sisa 0" |

Artinya lapisan database **sudah** sesuai instruksi pemilik produk. Yang belum terbukti hanya lapisan UI (smoke) dan exe.

Catatan lama (masih berlaku sebagai konteks) — kegagalan sebelum diperbaiki:

**Pesan:**
```
GAGAL: fondo.sql: Template barang jadi cuma boleh memakai barang ½ jadi 2, bukan bahan langsung.
```

**Sebab:** migrasi `0033` memasang trigger `fun.jaga_komposisi_template` pada `template_bahan`. Trigger menolak baris `bahan_id` bila template induk berjenis `jadi`. `fondo.sql` membuat template tanpa kolom `jenis` (default `'jadi'`) lalu menyisipkan bahan langsung.

**Titik yang harus diperbaiki** (template dibuat `insert into public.template (id, nama)`, lalu `template_bahan` berisi bahan):

| Baris `fondo.sql` | Template | Isi |
|---|---|---|
| 1149 + 1152 | `Celengan Ka'bah` (…071) | 4 bahan — **titik gagal pertama** |
| 3142 + 3143 | `Produk Kertas` (…073) | 1 bahan |
| 3193 + 3194 | `Produk Susu` (…072) | 1 bahan |
| 3605 + 3606 | `Produk Ruang A` (…0d2) | 1 bahan |
| 3625 + 3626 | `Produk Ruang B` (…0d5) | 1 bahan |
| 3879 + 3884 | `Produk Lem Dua Kali` / `Produk Lem Normal` (…0f8/0f9) | 1 bahan |
| 3927 + 3928 | `Produk Uji Jual` (…0fa) | 1 bahan |
| 3984 + 3988 | `Produk Lem Potongan 4` / `Potongan 3` (…0fb/0fc) | 1 bahan |

**Turunan yang ikut rusak:** baris 3765 menguji penolakan resep lintas akun dan mengharapkan pesan `%memakai data akun lain%`; dengan trigger baru pesannya bisa berubah menjadi penolakan komposisi, sehingga `v_tolak_bahan` jadi `false`.

**Bentuk fixture yang benar** (karena P2 adalah gerbang wajib, lihat §0): setiap "produk" uji butuh **dua** template:

1. `setengah2` berisi bahan langsung (untuk produk sederhana) atau berisi `setengah` (kalau ingin menguji rantai penuh),
2. `catat_produksi` di template `setengah2` itu,
3. `jadi` berisi komponen `setengah2` tadi, baru bisa diproduksi/dikirim.

Karena jumlah `catat_produksi` bertambah satu tahap, angka stok, HPP, dan total di assert lama ikut bergeser dan harus dihitung ulang per kasus. Jangan menyalin angka lama.

**Dua jalan keluar:**

- **A. Ikuti aturan produk (WAJIB).** Ubah fixture agar rantainya benar: buat template `setengah` berisi bahan → `catat_produksi` → template `jadi` berisi komponen `setengah2` (kalau perlu lewat `setengah2` dulu). Ini yang dimaksud tugas #35 ("sesuaikan yang menyentuh jenis"). Konsekuensi: angka HPP/stok di beberapa assert ikut berubah dan harus dihitung ulang — tetapi angka di **smoke Electron** (8.400 / 9.100 / 136.500 / 54.600) tidak boleh berubah, karena itu perhitungan yang diminta dipertahankan.
- **B. Longgarkan trigger.** ~~Cepat~~ **Jangan.** Aliran tab di §0 adalah instruksi eksplisit pemilik produk; melonggarkan trigger berarti UI bisa menyimpan komposisi yang tidak sesuai flow, dan aturan itu akan diuji ulang di poin 11/19/20.

Perbaiki satu blok, jalankan ulang, lalu lanjut ke kegagalan berikutnya — `fondo.sql` berhenti di error pertama, jadi masih mungkin ada temuan lanjutan setelah 1152 diperbaiki.

---

## 5. Langkah lanjutan (urut)

```powershell
cd 'F:\Tools\Namu Store 1\app'
```

1. ~~Perbaiki `..\supabase\tests\fondo.sql` sampai `npm run uji:lokal` hijau~~ — **sudah selesai 17 Nov, 78/78** (§4).
2. **Verifikasi penuh:**
   ```powershell
   npx tsc --noEmit
   npm run uji:lokal          # 78 uji rujukan lama
   npm run uji:galat          # 25/25
   node scripts/cek-seed-demo.mjs
   npm run build:demo
   ```
3. ~~Jalankan smoke Electron hasil rewrite (`node scripts/uji-desktop.mjs --demo`)~~ — **sudah lulus 17 Nov 18:36**. Kalau nanti ada perubahan UI, jalankan lagi.
4. **Naikkan versi + bangun exe demo (tugas #36):**
   ```powershell
   npm version 0.3.7 --no-git-tag-version    # package.json + lock
   npm run build:demo
   npx electron-builder --win portable --config electron-builder.demo-portable.json -c.directories.output="C:/Users/nizer/AppData/Local/Temp/namu-build"
   ```
   Lalu **tutup instance demo yang berjalan** (file exe terkunci) dan salin hasilnya menimpa:
   `app/rilis-demo-baru3/Namu-Store-Demo.exe` — pertahankan `contoh-data.flag`, `boot.log`, dan folder `data/`.
5. **Smoke di exe:**
   ```powershell
   node scripts/uji-desktop.mjs --demo --exe "F:\Tools\Namu Store 1\app\rilis-demo-baru3\Namu-Store-Demo.exe"
   ```
6. **Tangkapan layar + laporan Delivery Gate PASS/FAIL** (wajib, lihat §7).
7. **Perbarui memory** `C:\Users\nizer\.qoder\projects\F--Tools-Namu-Store\memory\rilis-state-pending.md`.

---

## 6. Peta file yang berubah hari ini

| File | Perubahan | Status |
|---|---|---|
| `supabase/migrations/0033_proses_barang_dua_tingkat.sql` | BARU. `jenis` menerima `setengah2`; trigger `jaga_jenis_template` & `jaga_komposisi_template` menegakkan aturan per tingkat; `notify pgrst, 'reload schema'` | selesai |
| `app/src/lib/demo.ts` | Emulator: seed 3 tingkat (11 template), `catatProduksi` potong stok per tingkat, `v_barang_jadi` kurangi `terpakai`, HPP bertingkat + penjaga siklus | selesai |
| `app/src/pages/Produksi.tsx` | 5 tab, wizard per tingkat, chip jenis, segmen stok, pemilih komponen tersaring per tingkat | selesai |
| `app/electron/main.cjs` | `SMOKE_DEMO_SETENGAH_JADI` ditulis ulang untuk rantai P1→P2→Template; assert 5 tab + layar sempit 1024x660 | **belum dijalankan** |
| `app/scripts/cek-seed-demo.mjs` | Assert seed 3 tingkat (11 template, 20 batch) | lulus |
| `supabase/tests/fondo.sql` | **BELUM disentuh** | gagal |
| `app/scripts/uji-lokal.mjs`, `uji-galat.mjs` | tidak berubah (uji-galat tetap lulus) | — |
| `app/src/pages/DataReturn.tsx` | tersentuh 16:06 (perbaikan sampingan saat tugas #34) | perlu dicek ulang saat smoke |

File turunan (jangan diedit manual): `app/scripts/.demo-emulator.cjs`, `.cek-seed-demo.cjs`, `.simulasi-potongan.cjs` — hasil bundel esbuild.

---

## 7. Aturan proyek yang WAJIB dipatuhi

Sumber: `F:\Tools\Namu Store\agents.md`.

- **Baca dulu** `agents.md`, `DESIGN.md` (khususnya bagian 7 radius & bagian 14 gap/ikon/font), dan `skills/antislop/SKILL.md` sebelum menyentuh UI/teks.
- **Mode antislop** harus diselesaikan dulu (instruksi sesi → preferensi global `%APPDATA%\antislop\settings.json` → tanya user). Umumkan `antislop active: <mode>` sekali.
- **Delivery Gate**: sebelum menyatakan selesai, jalankan gate dari `skills/antislop/SKILL.md` dan keluarkan laporan **PASS/FAIL dengan bukti konkret per item**. Tanpa itu pekerjaan dianggap belum selesai.
- **Perhitungan jangan diubah.** Ini pesan eksplisit: "hal-hal yang berhubungan dengan perhitungan jaga baik-baik". HPP bertingkat, stok = produksi − kirim − terpakai, dan penjaga siklus adalah bagian yang harus dipertahankan saat merapikan UI.
- **"Masih sementara."** Jangan menambah abstraksi, jenis barang baru, atau generalisasi untuk poin 9–24 sekarang. Kerjakan poin 8 sampai rapi dan terverifikasi dulu.
- **Build**: "build baru" = **exe demo portable**, bukan installer. Installer utama (`app/rilis/`) masih 0.3.3 dan **jangan diklaim** sudah memuat fitur ini.
- **Build di dalam workspace bisa gagal** (EBUSY/EPERM karena Qoder memegang `default_app.asar`). Selalu set `directories.output` ke luar workspace lalu salin.
- **Jangan commit git** tanpa permintaan eksplisit. Saat ini semua perubahan belum di-commit.
- Bahasa UI dan pesan: Indonesia, sentence case, istilah `rejeck` dan `return` dipertahankan.

---

## 8. Catatan lingkungan & jebakan

- Node `v26.13.1`, npm `11.20.0`. `git` **tidak ada di PATH** meski repo punya `.git`; jangan andalkan `git status`.
- Supabase remote butuh `SUPABASE_PROJECT_REF` + `SUPABASE_ACCESS_TOKEN` di `F:\Tools\Namu Store 1\.env`; terapkan migrasi dengan `node --env-file=../.env scripts/api-sql.mjs ..\supabase\migrations\0033_....sql`.
- **Migrasi 0033 BELUM diterapkan ke Supabase produksi** (dicek 17 Nov 18:12 lewat Management API). Bukti: `template_jenis_check` di produksi masih `CHECK (jenis = ANY (ARRAY['jadi','setengah']))`, fungsi `jaga_komposisi_template` tidak ada, dan trigger `template_bahan_jaga_komponen` masih menunjuk `jaga_komponen_setengah` (versi 0032). Tabel `produksi_setengah` dan index `template_bahan_komponen_unik` sudah ada → artinya produksi berhenti di **0032**.
  Akibatnya: build demo (emulator) bisa membuat `setengah2`, tetapi aplikasi mode Supabase **akan gagal** menyimpan template Proses Barang 2. Terapkan dengan `node --env-file=../.env scripts/api-sql.mjs ..\supabase\migrations\0033_proses_barang_dua_tingkat.sql` — **minta izin pemilik dulu**, ini database produksi.
- Smoke non-demo (login Supabase) gagal 400 karena kredensial lingkungan — bukan regresi kode. Jangan buang waktu di situ.
- Instance demo yang sedang terbuka mengunci file exe; tutup dulu sebelum menimpa.
- Watchdog shutdown yang dipasang pagi ini **sudah selesai tugasnya** (mati 10:42 setelah 26 tugas pertama selesai) dan **tidak berjalan lagi**. Tidak ada shutdown tertunda — sudah saya cek dengan `shutdown /a` (kode 1116).

---

## 9. Prompt siap tempel untuk AI berikutnya

> Lanjutkan pekerjaan di `F:\Tools\Namu Store 1`. Baca `HANDOFF.md` di root repo sampai habis, lalu `agents.md`, `DESIGN.md`, dan `skills/antislop/SKILL.md`.
>
> Konteks: **ini poin 8 dari 24 poin revisi klien** (`penjelasan-revisi-sistem.md`) — bukan akhir proyek. Poin 8 sendiri sudah diperluas dengan instruksi pemilik produk (lihat HANDOFF §0): bahan → Proses Barang 1 → Proses Barang 2 (boleh bahan + hasil P1) → Template Barang (hanya hasil P2). Fitur ini sudah selesai di source (`0033_proses_barang_dua_tingkat.sql`, `demo.ts`, `Produksi.tsx`, `main.cjs`). `tsc`, `uji:galat`, `cek-seed-demo`, dan `build:demo` hijau. Blocker saat ini: `npm run uji:lokal` gagal karena `supabase/tests/fondo.sql` masih membuat template `jadi` berisi bahan langsung, ditolak trigger `jaga_komposisi_template` (titik pertama baris 1152; daftar lengkap di HANDOFF §4).
>
> Kerjakan berurutan: (1) perbaiki `fondo.sql` mengikuti aliran per tingkat sampai `uji:lokal` hijau — **jangan** melonggarkan trigger migrasi, (2) jalankan verifikasi penuh, (3) jalankan `node scripts/uji-desktop.mjs --demo` untuk smoke yang belum pernah lulus, (4) bump 0.3.7, build exe portable ke temp lalu timpa `app/rilis-demo-baru3/Namu-Store-Demo.exe`, (5) smoke `--exe`, tangkapan layar, laporan Delivery Gate PASS/FAIL, (6) perbarui memory `rilis-state-pending.md`.
>
> Jangan mengubah rumus perhitungan (HPP bertingkat, stok = produksi − kirim − terpakai). Jangan commit git dan jangan bangun installer utama tanpa diminta.
