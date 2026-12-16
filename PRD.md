# PRD — Namu Store

Versi dokumen: 16 Desember 2026 (aplikasi 0.5.26)

## 1. Ringkasan produk

Namu Store adalah aplikasi gudang dan produksi untuk toko online. Aplikasi mencatat satu alur kerja penuh: bahan masuk → produksi bertingkat → barang jadi → kirim ke pembeli → return atau rejeck. Di samping itu ada pencatatan karyawan, absensi, gaji, biaya usaha, dan laporan keuangan.

Semua angka stok dan HPP dihitung dari catatan transaksi, bukan diketik manual. Catatan lama tidak ditimpa.

Platform:

- **Windows** — aplikasi desktop Electron (installer NSIS, pembaruan otomatis dari GitHub Release).
- **Android** — APK (Capacitor, aset web sama, pembaruan lewat `android-latest.json`).
- **Mode demo** — data contoh tersimpan lokal, tanpa login dan tanpa menyentuh data toko.

## 2. Masalah yang diselesaikan

- Pemilik toko sulit tahu stok bahan, barang setengah jadi, dan barang jadi yang sebenarnya.
- HPP berubah-ubah karena harga bahan naik; nilai lama ikut bergeser.
- Pemakaian packing dan bahan sering tercampur dengan produksi.
- Return dan barang rusak tidak tercatat rapi sehingga rugi tidak terlihat.
- Gaji karyawan harian, borongan, dan bulanan dihitung manual dari absensi.
- Laporan omset, HPP, dan biaya usaha tersebar di beberapa catatan.

## 3. Tujuan

1. Satu sumber data untuk stok, produksi, pengiriman, return, rejeck, dan packing.
2. Stok dan HPP selalu cocok dengan catatan; koreksi lewat catatan baru atau izin master.
3. Gaji dan biaya usaha bisa dihitung dari absensi dan dibukukan sekali per pembayaran.
4. Pemilik bisa melihat omset, laba kotor, dan biaya tercatat per periode.
5. Data tiap akun terpisah dan aman; perubahan atau hapus catatan lama hanya oleh master.

## 4. Pengguna dan peran

| Peran | Hak |
|---|---|
| **Master** (pemilik) | Melihat semua data akun. Menambah, mengubah, menghapus semua catatan. Menyetujui akun staf dan permintaan izin koreksi. |
| **Staff** | Melihat data akunnya. Menambah catatan baru. Mengubah atau menghapus catatan lama hanya lewat permintaan izin ke master dengan alasan. |
| **Akun pertama** | Wajib memakai kode pemilik, otomatis jadi master. |
| **Akun berikutnya** | Menunggu persetujuan master sebelum bisa melihat data. |

## 5. Alur kerja utama

Alur inti aplikasi dari bahan masuk sampai laporan:

```mermaid
flowchart LR
  A[Tambah stok bahan/packing] --> B[Daftar Bahan]
  B --> C[Produksi P1]
  C --> D[Produksi P2]
  D --> E[Produksi P3]
  E --> F[Template Barang jadi]
  F --> G[Catat produksi]
  G --> H[Data Pengiriman]
  H --> I{Barang kembali?}
  I -- Ya --> J[Data Return]
  J --> K[Stok / Perbaiki / Rejeck]
  I -- Tidak --> L[Selesai]
  H --> M[Laporan Omset]
  A --> N[Laporan Pembelian]
  H --> O[Laporan Gabungan]
```

1. **Bahan masuk** — catat kedatangan di Daftar Bahan sebagai lapisan stok ber-HPP.
2. **Produksi bertingkat** — bahan dan packing diolah lewat Proses Barang 1, 2, 3, lalu Template Barang. HPP dihitung otomatis.
3. **Catat produksi** — catat jumlah hasil jadi; stok barang bertambah.
4. **Kirim** — catat kiriman ke pembeli. Harga jual dan packing dibekukan saat kirim; stok terpotong dan dicek tidak minus.
5. **Return atau rejeck** — bila ada barang kembali, catat di Data Return (simpan stok, buang, perbaiki, atau Return Urai). Barang cacat dicatat di Data Rejeck Bahan.
6. **Laporan** — Laporan Pembelian untuk barang masuk, Laporan Gabungan untuk pergerakan stok, Laporan Omset untuk omset, HPP, laba kotor, dan biaya usaha.

Alur pendukung (karyawan dan biaya):

```mermaid
flowchart LR
  A[Data Karyawan] --> B[Absensi Harian]
  B --> C[Gaji Bulanan dari absensi]
  B --> D[Total borongan harian]
  D --> E[Biaya Operasional: Gaji borongan]
  C --> E
  F[Biaya usaha lain] --> E
  E --> G[Laporan Omset]
```

- Gaji Bulanan dihitung dari absensi pada satu periode (potongan hari tanpa upah, tambah lembur).
- Total borongan harian di Absensi bisa diambil ke Biaya Operasional kategori Gaji borongan.
- Semua uang keluar dicatat sekali di Biaya Operasional dan ikut Laporan Omset.

## 6. Ruang lingkup fitur

Menu samping ada 12, urutannya tetap:

1. Daftar Bahan
2. Produksi
3. Data Pengiriman
4. Data Return
5. Pengeluaran Packing
6. Data Rejeck Bahan
7. Absensi Karyawan
8. Biaya Operasional
9. Laporan Pembelian
10. Laporan Gabungan
11. Laporan Omset
12. Tutorial 25 Poin

### 6.1 Daftar Bahan

- Satu tempat daftar semua barang: bahan mentah, packing, barang jadi dibeli.
- Tiga tab input: Bahan Barang, Bahan Packing, Barang Jadi.
- Data: kategori, nama, kode, harga, kuantitas, satuan, stok minimum.
- Cara pakai: dihitung per produk atau per kemasan (isi per satuan, potongan lain).
- Penanda penggunaan: Proses Barang 1/2/3 atau Template Packing.
- Tambah stok mencatat kedatangan sebagai lapisan ber-HPP sendiri.
- Input banyak baris ("Tambah baris") untuk tiga tab input; barang jadi bisa satu simpan banyak barang.
- Cari, urut judul kolom, total nilai aset, peringatan stok minimum (hanya peringatan).

### 6.2 Produksi

- Enam tab: Proses Barang 1, Proses Barang 2, Proses Barang 3, Template Barang, Catat produksi, Stok barang.
- Tingkat komposisi ditegakkan di database: P1 dari bahan/packing, P2 boleh P1, P3 boleh P2 dan barang jadi beli, Template Barang boleh P3 dan barang jadi beli.
- HPP bertingkat dihitung otomatis dengan penjaga siklus.
- Catat produksi: pilih template, jumlah hasil, tambah beberapa baris sekaligus.
- Stok barang: stok hasil produksi dan stok barang jadi dibeli, riwayat, nilai modal/jual, peringatan minimum.
- Penyesuaian stok (SO): beberapa barang sekaligus, jumlah plus/minus, nominal = jumlah × HPP, HPP wajib > 0. Ubah/hapus SO hanya master (staff lewat izin).

### 6.3 Data Pengiriman

- Catat barang jadi yang dikirim ke pembeli. Template Paket opsional.
- Harga jual dibekukan saat kirim; faktur dan omset lama tidak berubah walau harga template berubah.
- Packing di dalam template dipotong dari stok; biaya dan komposisi dibekukan sebagai snapshot.
- Tolak kiriman yang melebihi sisa stok, dengan kunci baris agar kiriman bersamaan mengantre.
- Rekap kirim dan cetak faktur.

### 6.4 Data Return

- Pilih kiriman dan jumlah yang kembali; tiap bahan punya tindakan sendiri: simpan stok, buang, perbaiki. Satu bahan bisa dibagi ke beberapa tindakan.
- Return Urai untuk barang setengah jadi: tiap komponen dan kemasan dibagi ke Baik, Rusak, atau Buang, memakai snapshot saat kirim. Jumlah harus terbagi tepat sampai 0,001.
- Return utuh bisa masuk stok jadi atau dialihkan ke stok ½ jadi.
- Return bahan tanpa asal-usul yang bisa dilacak ditolak.
- Hapus return mengembalikan stok dan rugi rejeck.

### 6.5 Pengeluaran Packing

- Mencatat pemakaian packing manual di luar template: tanggal, catatan, bahan, jumlah, beberapa baris.
- Stok packing terpotong dan nilainya masuk laporan.

### 6.6 Data Rejeck Bahan

- Mencatat bahan, barang jadi, atau barang setengah jadi yang cacat atau dibuang.
- Stok terpotong, rugi dihitung dari harga saat itu.
- Filter waktu hanya menyaring riwayat.

### 6.7 Absensi Karyawan

- Daftar karyawan: nama, cara bayar (**Bulanan, Harian, Borongan, Campuran**), divisi, data gaji (gaji bulanan, hari kerja terjadwal, tarif lembur, jam masuk, gaji harian, tarif setengah hari).
- Karyawan borongan/campuran punya daftar harga borongan per barang: nama barang, jumlah, harga. Barang borongan hanya muncul untuk karyawan yang punya data harga tersebut.
- Absensi harian: pilih tanggal, jam masuk terisi mengikuti pengaturan jam masuk karyawan, tanda terlambat, setengah hari, jam lembur, borongan harian (barang + jumlah + harga), keterangan wajib bila tidak masuk.
- Centang semua untuk menambah karyawan sekaligus; status tidak masuk: tanpa upah, izin dibayar, atau tidak dijadwalkan.
- Rekap absensi: rentang tanggal bebas (Dari tanggal – Sampai tanggal), total per periode, detail per tanggal di bawah tabel.
- Karyawan Harian dan Borongan tanpa absensi tetap bisa dicatat gajinya di Biaya Operasional.

### 6.8 Biaya Operasional

- Buku besar uang keluar: satu pembayaran = satu catatan pada tanggal transaksi.
- Gaji Bulanan dihitung dari absensi: hari absensi harus cocok dengan hari kerja terjadwal; potongan = gaji ÷ hari kerja × hari tanpa upah; gaji dibayar = gaji − potongan + lembur. Satu nama satu periode tidak bisa dicatat dua kali.
- Kategori lain: listrik, kuota/Wi-Fi, marketing, infaq, kendaraan, mesin cetak, ongkir/bongkar, gaji borongan, uang jalan, bangunan, admin bank, alat produksi, lainnya.
- Periode pemakaian untuk biaya yang mencakup masa tertentu: rata-rata harian = nominal ÷ jumlah hari kalender, tanpa membuat catatan harian.
- Panel "Ambil dari absensi borongan": pilih karyawan borongan/campuran dan periode, total borongan harian dihitung dari absensi dan langsung mengisi keterangan serta nominal.

### 6.9 Laporan Pembelian

- Barang masuk dan nominal per hari, minggu (mulai Senin), atau bulan.
- Nominal memakai harga beli saat barang masuk.
- Cakupan: bahan dan packing. Barang jadi yang dibeli belum masuk laporan.

### 6.10 Laporan Gabungan

- Satu laporan untuk pemakaian bahan dan packing, kiriman, SO, rejeck, dan rugi return per hari/minggu/bulan.
- Unduh CSV untuk Excel.
- Nilai total adalah total pergerakan, bukan laba/rugi atau nilai stok akhir.

### 6.11 Laporan Omset

- Omset, HPP barang, HPP packing, dan biaya operasional untuk 7 hari terakhir, bulan ini, atau rentang sendiri.
- Laba kotor = omset − HPP barang − HPP packing (belum dikurangi rugi return). Tidak ditampilkan bila HPP atau omset belum lengkap.
- Setelah biaya tercatat = hasil sesudah biaya operasional, belum termasuk rugi return.
- Omset memakai harga jual yang dibekukan saat kirim.
- Cetak laporan mengikuti periode terpilih.

### 6.12 Tutorial 25 Poin

- Panduan di dalam aplikasi: langkah per poin, status, tombol pintas ke menu terkait.
- Menjadi sumber status poin yang paling baru.

### 6.13 Akun, izin, cadangan, pembaruan

- Login Supabase; data tiap akun terpisah (RLS); master melihat semua.
- Permintaan izin untuk staff: nilai usulan dan alasan, diputuskan master.
- Cadangan otomatis tiap 30 menit untuk admin di folder lokal (bawaan `D:\Data Namu Store`, cadangan `C:\Data Namu Store`), foto dan cadangan bisa ke Google Drive.
- Muat ulang selalu minta konfirmasi.
- Pembaruan otomatis Windows (GitHub Release, cek saat buka dan tiap 6 jam) dan Android (cek `android-latest.json`, unduh, verifikasi SHA-256).

## 7. Aturan bisnis wajib

1. Mutasi append-only; koreksi memakai catatan baru atau izin master.
2. Stok barang jadi = produksi + barang masuk − kiriman − pemakaian komponen ± SO ± rejeck + return masuk stok.
3. Stok bahan/packing memakai lapisan per kedatangan; pemakaian memotong lapisan tertua dulu.
4. HPP bertingkat dari komposisi, dengan penjaga siklus.
5. Harga beli, harga jual, packing, dan komposisi dibekukan saat transaksi (kirim/return).
6. SO disimpan sebagai baris penyesuaian, tidak menimpa stok; ubah/hapus dihitung ulang dalam satu transaksi dan stok tidak boleh minus.
7. Baca stok lalu tulis wajib berurutan dengan kunci baris.
8. Gaji dari absensi: hari absensi = hari kerja terjadwal; pembulatan 2 desimal.
9. Satu pembayaran operasional dicatat sekali; periode pemakaian hanya untuk rata-rata harian.
10. Hak ubah/hapus catatan lama hanya master, ditegakkan di RPC dan kebijakan tabel.

## 8. Kebutuhan non-fungsional

- **Tampilan**: React 19 + Tailwind CSS v4 + CSS custom; font Plus Jakarta Sans; ikon lucide-react; responsif sampai lebar 390px; aturan radius, gap, dan ikon mengikuti `DESIGN.md` dan skill antislop.
- **Bahasa**: seluruh teks aplikasi berbahasa Indonesia, singkat dan jelas.
- **Keamanan**: tidak ada akses `anon` ke tabel publik; kredensial tidak ikut commit; RLS per akun.
- **Keandalan**: build rilis diverifikasi terhadap hash, ukuran, dan versi sebelum unggah; migrasi diuji dulu di PGlite lokal.
- **Kinerja**: pencarian menyaring setelah dua huruf; data besar disaring per periode.

## 9. Arsitektur dan teknis

- Frontend: Electron 45 + React 19 + TypeScript + Vite.
- Backend: Supabase (Postgres + Auth + RPC + trigger + RLS). Migrasi di `supabase/migrations/` (sampai 0093).
- Demo: emulator lokal di `app/src/lib/demo.ts` yang mencerminkan migration.
- Uji: `npm run uji:lokal` (PGlite), `npm run uji:galat`, smoke Electron demo, `npm run verifikasi:build`.
- Rilis: `npm run app:bangun` (installer Windows ke `app/rilis/`), `npm run apk:bangun` (APK). Unggah ke GitHub Release `annauranuramna/Namu_Store`; hapus rilis dan tag versi sebelumnya setiap rilis baru.

## 10. Di luar ruang lingkup (saat ini)

- Impor Excel.
- Pembelian barang jadi di Laporan Pembelian.
- Tambah stok bahan/packing banyak barang dalam satu simpan.
- Laba bersih yang sudah dikurangi rugi return.
- Fotocopy/foto produk, cadangan folder, dan Google Drive di Android.
- Multi-toko atau multi-gudang.

## 11. Ukuran keberhasilan

- Stok dan HPP di aplikasi cocok dengan catatan fisik setelah SO.
- Tidak ada catatan ganda untuk gaji dan pembayaran operasional.
- Pemilik bisa melihat omset, laba kotor, dan biaya per periode tanpa hitung manual.
- Waktu hitung gaji dan total borongan turun karena langsung diambil dari absensi.
- Aplikasi terpasang bisa memperbarui diri tanpa memasang ulang manual.

## 12. Rencana lanjutan

1. Definisi laba bersih dengan rugi return.
2. Laporan Pembelian mencakup barang jadi.
3. Impor Excel dan tambah stok banyak barang.
4. Poin klien 17 (posisi menu return) menunggu keputusan klien.
5. Uji kontensi di Postgres nyata dan uji manual cetak/Return Urai.
6. Merapikan uji lama yang sudah usang.
