# Catatan Proyek Namu Store

Dokumen ini menceritakan aplikasi Namu Store dari nol sampai kondisi **25 November 2026**: apa yang sudah jadi, cara memakainya, aturan hitungan yang tidak boleh diubah, dan di mana pekerjaan berhenti. Nomor versi di `app/package.json` masih **0.3.9**, sedangkan installer dan exe demo terakhir dibangun 20 November 2026. Artinya kode dan database sesudah tanggal itu sudah lebih baru daripada berkas rilis yang ada. Ditulis supaya AI atau pengembang berikutnya bisa langsung melanjutkan tanpa menggali ulang seluruh riwayat.

Untuk aturan kerja (commit, build, desain, teks) baca `AGENTS.md`, `DESIGN.md`, dan `skills/antislop/`. Untuk riwayat detail satu sesi pengembangan tertentu, lihat `HANDOFF.md`. Untuk 24 poin permintaan klien beserta statusnya, lihat `penjelasan-revisi-sistem.md`.

---

## 1. Aplikasi ini apa

Namu Store adalah aplikasi desktop Windows untuk gudang toko online. Isinya satu alur: bahan masuk → diolah lewat beberapa tingkat produksi → jadi barang → dikirim ke pembeli → kalau ada yang kembali, dicatat return atau rejeck. Semua angka stok **diturunkan dari catatan**, bukan diketik manual.

- Teknologi: Electron 45, React 19, TypeScript, Vite, Tailwind CSS v4, Supabase (Postgres + Auth).
- Ada dua mode jalan:
  - **Mode asli**: login Supabase, data toko sungguhan, tiap akun punya data sendiri (RLS), admin melihat semua.
  - **Mode demo**: login palsu, data contoh disimpan lokal lewat emulator PGlite di Electron. Dipakai untuk mengembangkan tampilan dan alur tanpa menyentuh data toko.
- Satu pemilik toko (admin) dan beberapa staf input. Akun pertama wajib memakai kode pemilik; akun berikutnya menunggu persetujuan admin.

---

## 2. Perjalanan dari nol sampai sekarang

Urutan ini mengikuti commit git yang sebenarnya, jadi bisa ditelusuri.

| Tahap | Isi | Bukti commit / versi |
|---|---|---|
| 1. Fondasi data | Tabel `mutasi` append-only (catatan tidak bisa dihapus, hanya ditambah), RLS admin/staff, login Supabase, alat migrasi + root CA. | `38dac6b`, `4fb8d31`, `1c2df32` |
| 2. Kerangka aplikasi | Klaim akun lewat RPC `klaim_akun` (bukan trigger di `auth.users`), halaman pertama, uji database dasar `fondo.sql`. | `af16637`, `0d04952` |
| 3. Alur bahan | Daftar bahan disederhanakan, cara pakai bahan (per produk / per kemasan), pemisahan bahan packing, kirim harian, format paket, return otomatis dari komposisi. | `a55934a`, `c19faec`, `ae89698` |
| 4. Multi akun & uang | Data tiap akun terpisah, cadangan lokal otomatis (mode asli), laporan omset. | `7e6b595` |
| 5. Stok pintar | Stok berlapis dengan HPP per kedatangan, pecahan kemasan, gerbang akun aktif, auto-update aplikasi. | `fde013b` |
| 6. Barang jadi yang dibeli | Barang jadi dari pemasok bisa masuk stok tanpa produksi, lengkap dengan modal, harga jual, riwayat, dan nota banyak baris. | `9e5477d`, `721f3c4`, `a482e9f`, `0035`–`0037` |
| 7. Produksi bertingkat | Bahan → Proses Barang 1 → 2 → 3 → Template Barang. Aturan tingkat ditegakkan trigger database dan HPP dihitung berlapis. | `0032`–`0034` |
| 8. Laporan keluar | Halaman **Barang Keluar**: semua stok yang berkurang dalam satu daftar. Packing dihitung dari bekal yang dibekukan saat kirim. | `fa54c5a`, `2f9eedf` |
| 9. Stock opname (poin 12) | Tabel `penyesuaian_stok_barang` + RPC `tambah_stok_barang_jadi`. SO plus/minus tercatat dengan nominal rupiah per hari, dan stok ikut menyesuaikan tanpa merusak catatan lama. | `2be1629`, `d37ccd2`, migrasi `0038` |
| 10. Perapian | Kuantitas wajib angka, tombol hapus kategori selalu bisa dipakai, versi 0.3.9, smoke demo diperbarui. | `d5b7b66`, `9ab62ba` |
| 11. Revisi SO dan penjagaan stok | SO bisa diubah dan dihapus, masuk Barang Keluar dan cadangan; Template Barang boleh memakai bahan langsung; cek stok saat kirim dan pemakaian ½ jadi ikut menghitung SO; baris template dikunci saat stok dibaca. | `e0fca8c`, `3ce293b`, `dd9d54e`, `fd2fcd7`, `ae46992`, migrasi `0039`–`0042` |

Versi rilis terakhir: **0.3.9**. Installer: `app/rilis/Namu-Store-Setup-0.3.9.exe` (20 Nov 2026). Exe demo yang dibuka peluncur `app/Namu Store Demo (contoh data).vbs`: `app/rilis-demo-baru3/Namu-Store-Demo.exe` (20 Nov 2026). Keduanya **belum** memuat pekerjaan 24–25 November, jadi tampilan SO yang diubah/dihapus, Template Barang berbahan langsung, dan gerbang stok baru hanya ada di kode sumber sampai exe dibangun ulang.

---

## 3. Menu dan cara memakainya

Menu samping ada delapan, urutannya tetap (dikunci smoke test): Daftar Bahan, Produksi, Data Pengiriman, Data Return, Laporan Omset, Laporan Pembelian, Barang Keluar, Data Rejeck Bahan.

### 3.1 Daftar Bahan

Tempat semua barang didaftarkan **sekali saja**, baik itu bahan mentah, packing, maupun barang setengah jadi.

- **Kategori** bisa ditambah dan dihapus. Nama barang, kode, harga, kuantitas, satuan.
- **Cara pakai**: *Dihitung per produk* atau *Dihitung per kemasan*. Kalau per kemasan, isi **Isi per satuan** (mis. 1 dus = 150 pcs). **Potongan lain** dipakai kalau satu barang punya beberapa ukuran sekaligus (mis. 1 triplek jadi 5 bagian).
- **Dipakai di**: centang Proses Barang 1/2/3 atau Template Packing. Satu barang cukup satu entri walau fungsinya di beberapa tempat.
- **Tambah stok**: mencatat kedatangan bahan/packing sebagai lapisan stok ber-HPP sendiri. Satu barang per simpan.
- **Tambah baris** (Input Bahan Barang dan Input Bahan Packing): menyiapkan beberapa barang ke daftar **Menunggu disimpan**, lalu semuanya ditulis sekali tekan. Kategori, satuan, cara pakai, dan penggunaan ikut terbawa ke baris berikutnya; kalau satu baris ditolak, yang sudah masuk tetap tercatat dan sisanya tetap di daftar.
- **Input Barang Jadi**: mencatat barang jadi yang dibeli dari pemasok (tanpa produksi) — nama, varian, satuan, jumlah, harga beli, harga jual, tanggal. Satu kali simpan bisa banyak barang.
- Kotak cari menyaring setelah dua huruf. Klik judul kolom untuk mengurutkan; tombol **No.** mengembalikan urutan awal. Total nilai aset tampil di kaki tabel dan ikut penyaringan.

### 3.2 Produksi

Enam tab, urutannya: **Proses Barang 1, Proses Barang 2, Proses Barang 3, Template Barang, Catat produksi, Stok barang**.

| Tab | Jenis | Boleh berisi |
|---|---|---|
| Proses Barang 1 | `setengah` | bahan dan packing saja |
| Proses Barang 2 | `setengah2` | bahan, packing, hasil P1 |
| Proses Barang 3 | `setengah3` | bahan, packing, hasil P1/P2, barang jadi beli |
| Template Barang | `jadi` | bahan, packing, hasil P3, dan barang jadi beli |

Aturan ini **ditegakkan di database**, bukan hanya di layar: trigger menolak komposisi yang melompati tingkat, dan menolak barang yang masih dipakai dipindah jenisnya. Jangan melonggarkan trigger untuk membuat uji lama lulus.

- **Catat produksi**: pilih template, isi jumlah hasil, tambah beberapa baris sekaligus, simpan sekali. HPP bertingkat dihitung otomatis dengan penjaga siklus (barang tidak boleh memakai dirinya sendiri).
- **Stok barang**: dua tabel terpisah — *Stok hasil produksi* dan *Stok barang jadi dibeli*. Ada segmen Semua / Barang jadi / ½ jadi, total nilai dengan dasar modal (HPP) atau jual, riwayat harian, dan tombol **Lihat riwayat**.
- **Penyesuaian stok (SO)**: form di tab Stok barang. Pilih barang jadi atau setengah jadi, isi jumlah (**angka saja**; positif menambah, negatif mengurangi) dan harga per satuan. Nominal rupiah SO = jumlah × harga, tersimpan per tanggal, dan masuk ke stok serta laporan harian. Riwayat SO punya pilihan periode dan total nominal; baris yang salah bisa **Ubah** atau **Hapus** (hapus minta konfirmasi kedua) dan stok dihitung ulang dalam satu transaksi tanpa boleh minus. SO juga muncul di **Barang Keluar**, ikut dihitung saat cek stok kirim dan pemakaian barang ½ jadi, serta ikut tercadang otomatis.

### 3.3 Data Pengiriman

Mencatat barang jadi yang berangkat ke pembeli. Bahan packing yang tercantum di **Format Paket** ikut terpotong dari stoknya, memakai harga bekal yang dibekukan saat kirim supaya angka lama tidak berubah ketika harga naik. Sebelum menyimpan, sisa stok diperiksa dengan rumus yang sama seperti layar (produksi + masuk − kiriman − pemakaian ½ jadi ± penyesuaian SO), jadi kiriman yang melebihi sisa ditolak. Pemeriksaan itu mengunci baris template lebih dulu, sehingga dua kiriman bersamaan atau kiriman bersamaan SO mengantre, bukan sama-sama lolos. Tombol **Return** di satu kiriman melompat ke Data Return dengan kiriman itu sudah terpilih.

### 3.4 Data Return

Pilih kiriman dan jumlah yang kembali, lalu tentukan tindakannya: simpan stok, buang, atau perbaiki. Komposisi barang muncul sendiri dan tiap bahan punya pilihan tindakannya masing-masing; yang dibuang tercatat di Data Rejeck Bahan beserta nilai ruginya. Batasnya: satu bahan hanya punya satu tindakan untuk seluruh jumlahnya. Kalau 10 barang return harus dipecah 8 masuk stok dan 2 dibuang, catat sebagai dua kali return.

### 3.5 Laporan Omset

Omset, HPP, dan untung untuk 7 hari terakhir, bulan ini, atau rentang sendiri.

### 3.6 Laporan Pembelian

Barang masuk dan nominalnya, per hari / per minggu (mulai Senin) / per bulan. Nominal memakai harga beli saat barang masuk, jadi laporan lama tidak bergeser. Batasnya: baru mencakup bahan dan packing, pembelian barang jadi belum masuk.

### 3.7 Barang Keluar

Satu daftar semua stok yang berkurang: kiriman barang jadi, bahan dan packing untuk produksi, barang ½ jadi, bahan rejeck, dan penyesuaian SO negatif. Ada pilihan periode dan pengelompokan per hari / minggu / bulan.

### 3.8 Data Rejeck Bahan

Bahan cacat atau dibuang. Stok langsung terpotong dan ruginya dihitung dari harga bahan saat itu.

### 3.9 Akun, cadangan, dan pembaruan

- Akun pertama memakai **kode pemilik** dan menjadi admin; akun lain masuk sebagai staff dan baru aktif setelah disetujui admin. Selama belum aktif, akun tidak bisa melihat data.
- Mode asli menjalankan cadangan otomatis tiap 30 menit ke `D:\Data Namu Store` (folder bisa diubah), hanya untuk admin.
- Aplikasi memeriksa pembaruan sendiri lewat menu di dalam aplikasi (auto-update dari GitHub release).

---

## 4. Aturan hitungan yang tidak boleh diubah

Ini bagian paling sensitif. Pesan pemilik produk: "hal-hal yang berhubungan dengan perhitungan jaga baik-baik".

1. **Mutasi append-only.** Catatan lama tidak ditimpa dan tidak dihapus; koreksi dilakukan dengan catatan baru.
2. **Stok barang jadi** = produksi + barang masuk/beli − kiriman − pemakaian sebagai komponen ± penyesuaian SO.
3. **Stok bahan/packing** memakai lapisan per kedatangan (HPP per lapisan), dan pemakaian memotong lapisan yang tersedia.
4. **HPP bertingkat**: HPP barang ½ jadi dihitung dari komposisinya, lalu dipakai sebagai modal tingkat berikutnya. Ada penjaga siklus supaya barang tidak memakai dirinya sendiri.
5. **Packing dibekukan saat kirim**, bukan dihitung dengan harga hari ini.
6. **SO tidak menimpa stok.** Penyesuaian disimpan sebagai baris `penyesuaian_stok_barang` (jumlah bertanda, harga, `nilai` = jumlah × harga) dan `v_barang_jadi` yang menjumlahkannya. Ubah dan hapus SO juga tidak menimpa catatan lain: stok dihitung ulang di dalam satu transaksi dan tidak boleh menjadi minus.
7. **Baca stok lalu tulis wajib berurutan.** Jalur kirim, pemakaian ½ jadi, dan tambah/ubah/hapus SO mengunci baris template (`for update`) sebelum jumlah dibaca, dengan urutan kunci selalu template lebih dulu. Tanpa itu, dua transaksi bersamaan bisa membaca sisa yang sama dan sama-sama lolos.

---

## 5. Struktur berkas penting

```
F:\Tools\Namu Store 1
├─ app/                     aplikasi Electron + React
│  ├─ src/App.tsx           login, klaim akun, kerangka menu, mode demo
│  ├─ src/pages/            8 halaman: DaftarBahan, Produksi, DataPengiriman,
│  │                        DataReturn, LaporanOmset, LaporanPembelian,
│  │                        LaporanKeluar, DataRejeck, InputBarangJadi, dll.
│  ├─ src/lib/demo.ts       emulator database untuk mode demo (seed + semua RPC)
│  ├─ src/lib/hpp.ts        perhitungan HPP bertingkat + penjaga siklus
│  ├─ src/lib/format.ts     format rupiah, angkaSaja, pesan galat
│  ├─ electron/main.cjs     jendela, menu, cadangan, auto-update, smoke test
│  ├─ scripts/              uji-lokal, uji-galat, uji-desktop, cek-seed-demo, api-sql
│  ├─ rilis/                installer NSIS (diabaikan git)
│  ├─ rilis-demo-portabel/  keluaran `app:bangun-demo-portabel` (diabaikan git)
│  └─ rilis-demo-baru3/     exe demo yang dibuka peluncur .vbs (diabaikan git)
├─ supabase/migrations/     0001–0042, skema + trigger + RPC
├─ supabase/tests/fondo.sql uji database (dijalankan lewat uji:lokal)
├─ AGENTS.md                aturan kerja AI
├─ DESIGN.md                arah desain
├─ CATATAN-PROYEK.md        dokumen ini
├─ HANDOFF.md               catatan handoff sesi 17 Nov
└─ penjelasan-revisi-sistem.md  24 poin klien + status
```

Catatan: seluruh migrasi **0001–0042** sudah terpasang di Supabase produksi, terakhir 0042 pada 25 Nov 2026 pukul 11.34 UTC. Setiap migrasi yang diterapkan dicatat di tabel `public.migrasi`, jadi tidak ada migrasi tertunda per 25 Nov 2026. Rincian empat migrasi terakhir:

- **0039**: SO yang salah input bisa diubah dan dihapus lewat RPC, stok dihitung ulang lebih dulu dan tidak boleh minus.
- **0040**: Template Barang boleh memakai bahan dan packing langsung (sama seperti Proses Barang 3); komponen ½ jadinya tetap hasil P3 atau barang jadi beli.
- **0041**: cek stok saat kirim dan pemakaian barang ½ jadi ikut menghitung penyesuaian SO, supaya SO minus tidak bisa ditembus kiriman.
- **0042**: baris template dikunci (`for update`) di lima fungsi jalur stok sebelum jumlah dibaca, sehingga kirim dan SO yang berjalan bersamaan mengantre. Sudah diperiksa langsung di produksi: kelima fungsi `security definer` dengan `search_path=public, fun`, kunci ada di dalam definisinya, dan hanya `authenticated` yang boleh memanggil tiga RPC SO.

---

## 6. Cara menjalankan, menguji, dan membangun

Semua perintah npm dijalankan dari folder `app/`.

```bash
npm install                # sekali saja
npm run dev                # Vite untuk pengembangan tampilan di browser
npm run app:coba           # jalankan Electron langsung
npm run build && npm run app:bangun        # installer rilis ke app/rilis/
npm run app:bangun-demo-portabel           # exe demo portable (bukan installer)
```

Verifikasi:

```bash
npm run uji:lokal          # migrasi + logika database di PGlite (90 uji)
npm run uji:galat          # pesan galat (25 uji)
node scripts/cek-seed-demo.mjs        # konsistensi seed demo
node scripts/uji-desktop.mjs --demo   # smoke Electron untuk build demo
```

Catatan lingkungan:

- Kredensial ada di `F:\Tools\Namu Store 1\.env` (jangan di-commit): `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `DEMO_EMAIL`, `DEMO_PASSWORD`.
- `npm run db:migrate` tidak jalan di mesin ini (tidak ada variabel `SUPABASE_DB_*`). Jalur resmi: `node --env-file=../.env scripts/api-sql.mjs <berkas.sql>` — dan itu menulis ke **produksi**, jadi minta izin pemilik dulu.
- Build bisa gagal EBUSY/EPERM kalau editor memegang `default_app.asar`; kalau begitu arahkan output ke luar workspace lalu salin hasilnya.
- Smoke mode rilis butuh login Supabase dan akan berhenti di layar masuk kalau `DEMO_PASSWORD` di `.env` tidak cocok. Smoke mode demo tidak butuh kredensial.
- Smoke harus dijalankan ke exe di `win-unpacked`, bukan exe portable, karena pembungkus portable tidak meneruskan stdout.

---

## 7. Status 24 poin klien

| Poin | Isi | Status |
|---|---|---|
| 1 | Hitungan bahan per kemasan | Selesai |
| 2 | Kolom pencarian bahan | Selesai |
| 3 | Riwayat bahan dipindah/dilipat | Selesai |
| 4 | Urut abjad kategori lalu nama | Selesai |
| 5 | Satu jenis barang satu entri | Selesai |
| 6 | Total nominal rupiah tiap daftar | Selesai |
| 7 | Laporan pembelian per periode | Selesai (bahan & packing) |
| 8 | Template barang setengah jadi | Selesai, tiga tingkat |
| 9 | Input banyak barang ala nota | Selesai di empat menu input; Tambah stok masih satu barang |
| 10 | Tambah stok barang jadi tanpa produksi | Selesai |
| 11 | Komposisi boleh dari mana saja | Sebagian: Template Barang sudah boleh bahan langsung (`0040`); P3 belum boleh mengambil hasil P1 langsung |
| 12 | Stock opname dengan nominal rupiah | **Selesai** (`0038`–`0042`: form SO, nominal per tanggal, riwayat, ubah/hapus, gerbang stok) |
| 13 | Pengeluaran alat packing + laporan | Belum, perlu keputusan klien |
| 14 | Daftar kirim ala nota + cetak | Sebagian |
| 15 | Info sisa stok saat input keluar | Sebagian |
| 16 | Pengingat stok kurang | Belum |
| 17 | Posisi menu return | Pertanyaan klien |
| 18 | Return dipecah beberapa tindakan | Sebagian: tiap bahan punya tindakan stok/buang/perbaiki, tetapi satu bahan belum bisa dipecah jumlahnya |
| 19 | Return masuk stok jadi/setengah jadi | Belum |
| 20 | Rejeck dari semua jenis barang | Belum |
| 21 | Laporan gabungan + ekspor Excel | Belum |
| 22 | Tombol refresh | Belum |
| 23 | HPP dan laba dipisah | Sebagian, perlu definisi |
| 24 | Cetak laporan omset | Belum |

---

## 8. Di mana pekerjaan berhenti (25 Nov 2026)

- **Kode** ada di commit `978e4d8`, belum di-push ke `annauranuramna/Namu_Store`.
- **Database produksi** memuat 0001–0042 dan tidak ada migrasi tertunda. Migrasi terakhir 0042, diterapkan 25 Nov 2026 pukul 11.34 UTC dan sudah diperiksa langsung di produksi.
- **Uji lokal lulus penuh**: `uji:lokal` 90/90 (tiga uji terakhir khusus SO: gerbang stok saat kirim, pemakaian ½ jadi, dan kunci baris template) dan `uji:galat` 25/25.
- **Berkas rilis masih yang lama**: installer 0.3.9 dan exe demo dibangun 20 Nov, sebelum perubahan 24–25 Nov, jadi belum memuat Template Barang berbahan langsung, SO ubah/hapus, Barang Keluar ber-SO, dan gerbang stok baru. Peluncur `app/Namu Store Demo (contoh data).vbs` membaca `app/rilis-demo-baru3/Namu-Store-Demo.exe`, sedangkan `npm run app:bangun-demo-portabel` menulis ke `app/rilis-demo-portabel/`; dua jalur ini belum disamakan.
- **Belum diuji dengan mata manusia**: form SO dan riwayatnya (termasuk Ubah/Hapus), tinggi kartu Barang Keluar, dan tampilan return dengan tindakan per bahan.
- **Belum diuji**: kontensi dua koneksi sungguhan. PGlite hanya punya satu koneksi, jadi uji 90 membuktikan kunci ada di definisi fungsi, bukan bahwa dua transaksi bersamaan benar-benar mengantre. Itu perlu Postgres/Supabase nyata.
- **Celah yang diketahui**: sejak `0038`, tabel `penyesuaian_stok_barang` masih memberi hak insert/update/delete langsung ke `authenticated`, sehingga RPC bisa dilewati dan stok tidak ikut dijaga trigger. Belum ditutup karena belum ada keputusan.
- **Belum selesai**: smoke rilis ke exe terpasang berhenti di login karena `DEMO_PASSWORD` di `.env` tidak cocok. Perbaiki `.env` dulu (jangan minta sandi lewat chat), lalu jalankan `node scripts/uji-desktop.mjs --exe "C:\Users\nizer\AppData\Local\Programs\Namu Store\Namu Store.exe"`.
- **Sengaja dibiarkan belum di-commit**: `Buka Namu Store.bat` (terhapus, belum dicatat), `.qoder/`, `app/Namu Store Demo.lnk`, `app/rilis-demo-portabel/`, berkas `*.bak-*` (`.claude/skills/graphify/SKILL.md.bak`, `.gemini/settings.json.graphify-bak`, `supabase/tests/fondo.sql.bak-20261117-1745`), dan `system tambahan.docx`.

## 9. Langkah berikutnya yang wajar

1. Bangun ulang rilis: naikkan versi (mis. 0.4.0), jalankan `npm run app:bangun` dan `npm run app:bangun-demo-portabel`, lalu samakan peluncur `.vbs` dengan folder keluaran demo supaya yang dibuka bukan exe 20 Nov.
2. Uji manual di demo: SO +5 / −3 dengan harga, Ubah dan Hapus SO, kecocokan barisnya di `penyesuaian_stok_barang`, daftar Barang Keluar, dan return bertindakan.
3. Uji kontensi di Postgres/Supabase nyata dengan dua koneksi (kirim vs SO, dua SO, dua kiriman). Ini satu-satunya cara membuktikan 0042 bekerja di lapangan.
4. Putuskan celah DML langsung `penyesuaian_stok_barang`: cabut grant insert/update/delete untuk `authenticated`, sisakan RPC.
5. Lanjutkan 24 poin: 16 (pengingat stok kurang), 20 (rejeck semua jenis), atau 22 (tombol refresh) — kecil dan tidak menyentuh rumus. Poin 14, 21, 24 (nota, ekspor, cetak) sebaiknya digarap satu paket karena sama-sama soal keluaran laporan.
6. Sebelum menyentuh UI: baca `AGENTS.md`, `DESIGN.md`, dan skill antislop; sesudahnya jalankan Delivery Gate.
