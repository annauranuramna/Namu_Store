# Catatan Proyek Namu Store

Dokumen ini menceritakan aplikasi Namu Store dari nol sampai kondisi **16 Desember 2026**: apa yang sudah jadi, cara memakainya, aturan hitungan yang tidak boleh diubah, dan di mana pekerjaan berhenti. Ditulis supaya AI atau pengembang berikutnya bisa langsung melanjutkan tanpa menggali ulang seluruh riwayat.

Versi di `app/package.json` adalah **0.5.26**. Installer 0.5.26 dan APK Android 0.5.26 dibangun 16 Desember 2026 (`app/rilis/latest.yml`, `app/rilis/android-latest.json`). Rilis GitHub terbaru `v0.5.26` (rilis lama dan tag sebelumnya sudah dihapus). Migrasi di repo sampai **0093**.

**Cara membaca status di dokumen ini.** Ada tiga tingkat kepastian. *Terverifikasi dari berkas* berarti isi kode, migrasi, atau berkas rilis dibaca langsung pada penulisan catatan ini. *Tercatat* berarti diambil dari dokumen proyek lain. *Belum diverifikasi* berarti belum dijalankan atau dicek ulang, dan ditandai jelas di §8. Catatan ini ditulis dengan membaca berkas saja; tidak ada tes, build, atau perintah git yang dijalankan.

Versi catatan sebelumnya (kondisi 25 Nov 2026, versi 0.3.9) tersimpan di `CATATAN-PROYEK.bak-20261203.md`.

Untuk aturan kerja (commit, build, desain, teks) baca `AGENTS.md`, `DESIGN.md`, dan `skills/antislop/`. `HANDOFF.md` adalah catatan sesi 17 Nov 2026, kini ditandai **arsip**; pakai hanya sebagai sejarah poin 8. `AUDIT-SISTEM.md` adalah audit 21 Nov 2026 pada versi 0.3.9, ditambah scan ulang 4 Des 2026 pada versi 0.4.5 di §8. `penjelasan-revisi-sistem.md` menjelaskan poin 13 sampai 24 beserta langkah pemakaian dan sudah diselaraskan dengan catatan ini pada 4 Des 2026. Status poin yang paling baru ada di `app/src/lib/tutorial.ts` dan §7 di bawah.

---

## 1. Aplikasi ini apa

Namu Store adalah aplikasi desktop Windows untuk gudang toko online. Isinya satu alur: bahan masuk → diolah lewat beberapa tingkat produksi → jadi barang → dikirim ke pembeli → kalau ada yang kembali, dicatat return atau rejeck. Di sampingnya ada sisi biaya usaha: absensi karyawan, gaji, dan biaya operasional. Semua angka stok **diturunkan dari catatan**, bukan diketik manual.

- Teknologi: Electron 45, React 19, TypeScript, Vite, Tailwind CSS v4, Supabase (Postgres + Auth).
- Ada dua mode jalan:
  - **Mode asli**: login Supabase, data toko sungguhan, tiap akun punya data sendiri (RLS), admin melihat semua.
  - **Mode demo**: login palsu, data contoh disimpan lokal lewat emulator di `app/src/lib/demo.ts`. Dipakai untuk mengembangkan tampilan dan alur tanpa menyentuh data toko. Bilah demo bisa berganti peran simulasi antara admin dan staff.
- Peran: satu pemilik toko (**master**, profil admin aktif) dan staf input. Akun pertama wajib memakai kode pemilik; akun berikutnya menunggu persetujuan admin.
- Foto produk per SKU dan cadangan bisa disinkronkan ke Google Drive lewat `app/electron/drive.cjs`, `google.cjs`, dan `foto.cjs`.

---

## 2. Perjalanan dari nol sampai sekarang

Tahap 1 sampai 11 mengikuti commit git (tercatat di versi lama catatan ini). Tahap 12 dan seterusnya disusun dari migrasi dan kode karena commit git terakhir berhenti di 27 Nov 2026.

| Tahap | Isi | Bukti |
|---|---|---|
| 1. Fondasi data | Tabel `mutasi` append-only, RLS admin/staff, login Supabase, alat migrasi + root CA. | migrasi `0001`, `certs/` |
| 2. Kerangka aplikasi | Klaim akun lewat RPC `klaim_akun`, halaman pertama, uji database `fondo.sql`. | `0006`–`0008` |
| 3. Alur bahan | Cara pakai bahan (per produk / per kemasan), pemisahan packing, kirim harian, format paket, return otomatis dari komposisi. | `0009`–`0018` |
| 4. Multi akun & uang | Data tiap akun terpisah, cadangan lokal otomatis, laporan omset. | `0020`, `0024`–`0027` |
| 5. Stok pintar | Stok berlapis dengan HPP per kedatangan, pecahan kemasan, gerbang akun aktif, auto-update. | `0022`, `0023`, `0025`, `0030` |
| 6. Barang jadi yang dibeli | Barang jadi dari pemasok masuk stok tanpa produksi, lengkap dengan modal, harga jual, riwayat, dan nota banyak baris. | `0035`–`0037` |
| 7. Produksi bertingkat | Bahan → Proses Barang 1 → 2 → 3 → Template Barang, ditegakkan trigger. | `0032`–`0034` |
| 8. Laporan keluar | Satu daftar semua stok yang berkurang; packing dihitung dari bekal yang dibekukan saat kirim. | commit `fa54c5a`, `2f9eedf` |
| 9. Stock opname (poin 12) | `penyesuaian_stok_barang` + RPC `tambah_stok_barang_jadi`. | `0038` |
| 10. Perapian | Kuantitas wajib angka, versi 0.3.9. | commit `d5b7b66`, `9ab62ba` |
| 11. Revisi SO dan penjagaan stok | SO ubah/hapus, Template Barang boleh bahan langsung, gerbang stok memperhitungkan SO, kunci baris template. | `0039`–`0042` |
| 12. Hak ubah/hapus hanya master | Semua isi tabel yang sudah ada hanya boleh diubah atau dihapus master; staff tetap boleh menambah, dan untuk koreksi mengirim **permintaan izin** lengkap dengan alasan. Berlaku di RPC harian, bukan hanya di kebijakan tabel. Dirilis sebagai 0.4.0 dan 0.4.1. | `0044`–`0051`, `0055`, commit 26 Nov 2026, versi 0.4.0 dan 0.4.1 |
| 13. Penanda pakai bahan di aplikasi asli | Centang "Dipakai di" (P1/P2/P3/Template Packing) ternyata hanya ada di demo; kolom `pakai_p1`, `pakai_p2`, `pakai_p3`, dan penanda template packing ditambahkan ke tabel `bahan`. | `0043` |
| 14. Pengeluaran Packing dan faktur | Catatan pemakaian packing manual berdiri sendiri; faktur kirim memakai **harga jual saat kirim** (dibekukan); Template Paket jadi opsional saat kirim. | `0052`, `0053`, `0058` |
| 15. Pengingat stok dan rejeck semua jenis | Stok minimum per barang (hanya peringatan); rejeck barang jadi dan setengah jadi sebagai catatan stok. | `0054`, `0056` |
| 16. Return ke stok dan Return Urai | Barang return utuh bisa masuk stok jadi atau ½ jadi; Return Urai menyimpan snapshot komposisi dan bekal kemasan saat kiriman dicatat; return bahan tanpa asal-usul (provenance) ditolak. | `0057`, `0061`, `0062` |
| 17. Keamanan dan HPP SO | Akses `anon` dicabut dari semua tabel publik; catatan SO baru wajib HPP lebih dari nol. | `0059`, `0060` |
| 18. Biaya usaha dan karyawan | Biaya Operasional, periode pemakaian, daftar Karyawan (Bulanan/Borongan), Absensi, lembur, gaji dihitung dari absensi. | `0063`–`0068` |
| 19. Laporan gabungan dan cetak | Laporan Gabungan dengan unduh CSV untuk Excel, tombol Muat ulang berkonfirmasi, cetak laporan omset, panduan 25 poin di dalam aplikasi. | `src/lib/laporan-gabungan.ts`, `muat-ulang.ts`, `tutorial.ts` |

| 20. Return Urai berlapis dan bundling | Return setengah jadi bertingkat, return packing berdiri sendiri, potongan untuk semua bahan, cara pakai barang setengah jadi, dan fitur bundling dengan permintaan izinnya. | `0069`–`0081` |
| 21. Karyawan dan absensi lengkap | Jenis karyawan Harian dan Campuran, detail karyawan, biaya bonus/THR, harga borongan per barang, jam masuk, absensi terlambat, setengah hari, dan borongan harian di Supabase. | `0082`–`0093` |
| 22. Aplikasi Android dan pembaruan | APK Android lewat Capacitor; pembaruan diam-diam terpasang lalu aplikasi terbuka ulang otomatis; PRD dan diagram alur kerja ditambahkan. | `app/PAKEM-APK.md`, `PRD.md` |

Versi rilis: 0.3.9 (20 Nov) → 0.4.0 dan 0.4.1 (26 dan 27 Nov, tercatat di git) → 0.4.2 sampai 0.4.5 (installer 0.4.3, 0.4.4, 0.4.5 ada di `app/rilis/`; isi per versi tidak tercatat di git) → 0.5.19 sampai 0.5.26 (installer dan APK ada di `app/rilis/`). Rilis terakhir: `app/rilis/Namu-Store-Setup-0.5.26.exe` dan `app/rilis/Namu-Store-0.5.26.apk`, tanggal rilis 16 Des 2026 pukul 10.20 UTC. Unggahan rilis: `annauranuramna/Namu_Store` tag `v0.5.26` (rilis sebelumnya dihapus).

---

## 3. Menu dan cara memakainya

Menu samping ada **dua belas**, urutannya tetap (dikunci smoke test): Daftar Bahan, Produksi, Data Pengiriman, Data Return, Pengeluaran Packing, Data Rejeck Bahan, Absensi Karyawan, Biaya Operasional, Laporan Pembelian, Laporan Gabungan, Laporan Omset, Tutorial 25 Poin.

### 3.1 Daftar Bahan

Tempat semua barang didaftarkan **sekali saja**, baik bahan mentah, packing, maupun barang jadi yang dibeli. Tiga tab: Input Bahan Barang, Input Bahan Packing, Input Barang Jadi.

- **Kategori** bisa ditambah dan dihapus. Nama barang, kode, harga, kuantitas, satuan.
- **Cara pakai**: *Dihitung per produk* atau *Dihitung per kemasan*. Kalau per kemasan, isi **Isi per satuan** (mis. 1 dus = 150 pcs). **Potongan lain** dipakai kalau satu barang punya beberapa ukuran sekaligus.
- **Penggunaan barang**: centang Proses Barang 1/2/3 atau Template Packing. Satu barang cukup satu entri walau fungsinya di beberapa tempat. Sejak `0043` penanda ini juga ada di aplikasi asli, bukan hanya demo. Bahan yang dimasukkan terpisah di Input Bahan Packing tetap punya saldo sendiri.
- **Stok minimum**: batas per bahan, packing, dan barang. Hanya memunculkan peringatan, tidak memblokir transaksi (`0054`).
- **Tambah stok**: mencatat kedatangan bahan/packing sebagai lapisan stok ber-HPP sendiri. Satu barang per simpan.
- **Tambah baris** (tiga tab input): menyiapkan beberapa barang ke daftar **Menunggu disimpan**, lalu semuanya ditulis sekali tekan. Kategori, satuan, cara pakai, dan penggunaan terbawa ke baris berikutnya; kalau satu baris ditolak, yang sudah masuk tetap tercatat dan sisanya tetap di daftar.
- **Input Barang Jadi**: tanggal beli, nama, varian, satuan, jumlah, harga beli, harga jual. Ada tombol **Tambah stok** dan panel **Barang datang** dengan Tambah baris. Satu simpan bisa banyak barang. Ada filter sumber data dan kotak cari di kiri.
- Kotak cari menyaring setelah dua huruf. Klik judul kolom untuk mengurutkan; tombol **No.** mengembalikan urutan awal. Total nilai aset tampil di kaki tabel dan ikut penyaringan.

### 3.2 Produksi

Enam tab, urutannya: **Proses Barang 1, Proses Barang 2, Proses Barang 3, Template Barang, Catat produksi, Stok barang**.

| Tab | Jenis | Boleh berisi |
|---|---|---|
| Proses Barang 1 | `setengah` | bahan dan packing saja |
| Proses Barang 2 | `setengah2` | bahan, packing, hasil P1 |
| Proses Barang 3 | `setengah3` | bahan, packing, hasil P2, barang jadi beli |
| Template Barang | `jadi` | bahan, packing, hasil P3, dan barang jadi beli |

Aturan ini **ditegakkan di database**, bukan hanya di layar: trigger menolak komposisi yang melompati tingkat, dan menolak barang yang masih dipakai dipindah jenisnya. Jangan melonggarkan trigger untuk membuat uji lama lulus.

- **Catat produksi**: pilih template, isi jumlah hasil, tambah beberapa baris sekaligus, simpan sekali. Tabel isi bahan disembunyikan sampai dibuka sendiri. HPP bertingkat dihitung otomatis dengan penjaga siklus (barang tidak boleh memakai dirinya sendiri).
- **Stok barang**: dua tabel terpisah, *Stok hasil produksi* dan *Stok barang jadi dibeli*. Ada segmen Semua / Barang jadi / ½ jadi, total nilai dengan dasar modal (HPP) atau jual, riwayat harian, peringatan stok minimum, dan tombol **Lihat riwayat**.
- **Penyesuaian stok (SO)**: form di tab Stok barang menerima beberapa barang sekaligus. HPP otomatis memakai catatan produksi atau return terakhir; jika belum ada sumber HPP atau HPP-nya Rp0, SO baru ditolak agar nilainya tidak ditebak (`0059`). Jumlah bertanda (plus menambah, minus mengurangi), nominal = jumlah × HPP, masuk ke stok serta laporan harian. Riwayat SO punya pilihan periode dan total nominal. **Ubah** dan **Hapus** SO hanya untuk master; staff mengirim permintaan izin. Hapus minta konfirmasi kedua, stok dihitung ulang dalam satu transaksi dan tidak boleh minus.

### 3.3 Data Pengiriman

Mencatat barang jadi yang berangkat ke pembeli.

- **Template Paket opsional**: jika dipilih, bahan packing di dalamnya dipotong dari stok dan biayanya dibekukan saat kirim (`0058`); tanpa template, stok packing tidak berubah.
- **Sisa stok** tampil pada saran produk setelah mengetik dua huruf. Itu informasi; database tetap menolak kiriman yang melebihi sisa, dengan rumus yang sama seperti layar (produksi + masuk − kiriman − pemakaian ½ jadi ± SO ± rejeck). Pemeriksaan mengunci baris template lebih dulu, sehingga dua kiriman bersamaan, atau kiriman bersamaan SO, mengantre.
- **Harga jual dibekukan** pada kiriman (`0053`), jadi mengubah harga template kemudian tidak mengubah faktur dan omset lama.
- **Cetak faktur** dari bagian Rekap kirim: pratinjau lalu cetak.
- Tombol **Return** di satu kiriman melompat ke Data Return dengan kiriman itu sudah terpilih.
- Kiriman juga menyimpan **snapshot komposisi dan bekal kemasan** (`0062`) supaya Return Urai tidak bergantung pada template yang mungkin sudah berubah.

### 3.4 Data Return

Pilih kiriman dan jumlah yang kembali, lalu tentukan tindakannya.

- Tiap bahan punya tindakan sendiri: **simpan stok, buang, atau perbaiki**; jumlah satu bahan sekarang bisa dibagi ke beberapa tindakan (tutorial poin 18).
- **Return Urai**: pilih *Barang setengah jadi* untuk membuka Detail Return Barang. Tiap komponen dibagi ke Baik, Rusak, atau Buang; Detail Return Kemasan dibagi dengan cara yang sama. Baik masuk stok dengan HPP komponen yang tersimpan, Rusak menunggu perbaikan, Buang tercatat sebagai rejeck. Penguraian hanya tersedia bila komposisi lengkap tersimpan saat kiriman dicatat; kiriman lama tanpa snapshot hanya bisa diretur utuh. Jumlah kemasan harus terbagi tepat sampai 0,001, sistem tidak membulatkan.
- Return bahan yang asal-usulnya tidak bisa dilacak ditolak (`0061`, `src/lib/return-provenance.ts`).
- Barang return utuh bisa masuk stok jadi atau dialihkan ke stok ½ jadi (`0057`).
- **Hapus return** mengembalikan stok dan rugi rejeck.

### 3.5 Pengeluaran Packing

Menu sendiri untuk pemakaian packing manual. Isi tanggal dan catatan, pilih bahan dan jumlah per baris, **Tambah baris** untuk bahan lain, lalu **Simpan pemakaian**. Bahan yang sama harus digabung dalam satu baris. Jangan catat ulang packing yang sudah terpotong otomatis lewat Template Paket. Kalau satu baris gagal di tengah simpan, baris yang sudah masuk dilepas dari formulir; periksa pesan dan riwayat sebelum mencoba lagi (`0052`).

### 3.6 Data Rejeck Bahan

Bahan atau barang yang cacat atau dibuang. Pilih **Bahan, Barang jadi, atau Barang setengah jadi**. Stok terpotong dan ruginya dihitung dari harga saat itu. Bahan bisa dicatat per satuan beli atau per biji (butuh takaran isi per kemasan). Rejeck barang jadi dan ½ jadi disimpan sebagai catatan stok (`0056`), bukan menimpa angka stok. Filter waktu hanya menyaring riwayat.

### 3.7 Absensi Karyawan

- **Daftar karyawan**: **Tambah Baris** untuk beberapa nama sekaligus; pilih **Bulanan**, **Borongan**, **Harian**, atau **Campuran** (`0083`, `0087`). Karyawan Bulanan butuh gaji bulanan, hari kerja terjadwal sebulan, dan tarif lembur per jam. Karyawan Borongan dan Harian tidak memakai absensi. Karyawan Campuran dicatat lewat absensi dengan jenis hari Harian atau Borongan. Harga borongan per jenis barang diatur di Detail karyawan (`0086`); bonus/THR ada di `0085`.
- **Absensi Harian**: pilih tanggal dan **Masuk Kerja**. Cari nama (minimal dua huruf), Enter atau Space untuk menambahkan. Buka **Tidak Masuk** untuk sisa karyawan; status: tanpa upah, izin dibayar, atau tidak dijadwalkan, dan **keterangan wajib** untuk yang tidak masuk (`0068`). Jam masuk, terlambat, setengah hari, dan lembur dicatat per hari (`0090`–`0092`); jam lembur dikalikan tarif tersimpan. Borongan harian disimpan di Supabase (`0093`) dan totalnya bisa diambil ke Biaya Operasional. Satu nama satu catatan per tanggal; mengganti tanggal memuat catatan hari itu.
- Nama karyawan yang diubah ikut memperbarui absensi dan catatan gaji lamanya (`0066`).

### 3.8 Biaya Operasional

Ledger uang keluar usaha. **Satu pembayaran = satu catatan** pada tanggal transaksi.

- **Gaji karyawan Bulanan** dihitung dari absensi: pilih nama dan periode gaji; jumlah hari absensi pada periode harus **cocok persis** dengan hari kerja terjadwal. Potongan = gaji bulanan ÷ hari kerja terjadwal × hari tanpa upah. Gaji dibayar = gaji bulanan − potongan + lembur. Izin dibayar tidak dipotong. Gaji untuk nama dan periode yang sama tidak bisa dicatat dua kali. Rincian lembur per tanggal bisa dibuka dari riwayat (`0065`, `0067`).
- **Gaji borongan**: panel borongan di Biaya Operasional bisa menarik total hasil borongan harian dari Absensi ke kategori gaji borongan.
- **Kategori lain**: listrik, kuota/Wi-Fi, marketing/iklan, infaq/sedekah, kendaraan, mesin cetak, jasa ongkir/bongkar, gaji borongan, uang jalan luar kota, bangunan, admin bank, lainnya, dan **alat produksi** (pembelian alat dicatat di kategori terpisah). Skema menerima juga `sewa`, `internet`, `transportasi` (`0063`).
- **Periode pemakaian** (`0064`): untuk listrik, internet, dan biaya yang mencakup masa tertentu, isi tanggal awal dan akhir. Aplikasi menghitung rata-rata harian = nominal ÷ jumlah hari kalender (awal dan akhir ikut). Rata-rata itu tidak membuat catatan harian.

### 3.9 Laporan Pembelian

Barang masuk dan nominalnya, per hari / per minggu (mulai Senin) / per bulan. Nominal memakai harga beli saat barang masuk, jadi laporan lama tidak bergeser. Batasnya: baru mencakup bahan dan packing; pembelian barang jadi belum masuk.

### 3.10 Laporan Gabungan

Menggantikan halaman "Barang Keluar" lama. Satu laporan untuk pemakaian bahan dan packing, kiriman, penyesuaian SO, rejeck, dan rugi return, per hari / minggu / bulan. Tombol **Unduh CSV untuk Excel**. Nilai totalnya adalah total pergerakan, **bukan** laba/rugi atau nilai stok akhir. Rugi return menggantikan rejeck terkait supaya tidak terhitung dua kali.

### 3.11 Laporan Omset

Omset, HPP barang, HPP packing, dan biaya operasional untuk 7 hari terakhir, bulan ini, atau rentang sendiri.

- **Laba kotor** = omset − HPP barang − HPP packing, sebelum potongan return. HPP packing diambil dari selisih HPP total kiriman, jadi tidak dihitung dua kali. Jika HPP atau omset belum lengkap, laba kotor tidak ditampilkan.
- **Setelah biaya tercatat** = hasil sesudah biaya operasional. Ini **bukan laba bersih** karena rugi return belum dikurangkan.
- Omset memakai harga jual yang dibekukan pada kiriman (`0053`), bukan harga template hari ini.
- Tombol **Cetak laporan** mengikuti periode terpilih (pilih printer atau Simpan sebagai PDF) dan tidak mengubah angka.

### 3.12 Tutorial 25 Poin

Panduan di dalam aplikasi (`src/pages/Tutorial.tsx`, isi di `src/lib/tutorial.ts`): langkah per poin, status, dan tombol pintas ke menu terkait. **Sumber status poin yang paling baru**, jadi perbarui `tutorial.ts` setiap status poin berubah.

### 3.13 Akun, izin, cadangan, dan pembaruan

- Akun pertama memakai **kode pemilik** dan menjadi admin/master; akun lain masuk sebagai staff dan baru aktif setelah disetujui admin. Selama belum aktif, akun tidak bisa melihat data.
- **Aturan koreksi**: staff boleh **menambah** catatan baru (barang datang, kirim, produksi, rejeck, return, stok). Mengubah atau menghapus baris yang sudah ada hanya untuk master. Tombol ubah/hapus tetap bisa ditekan staff supaya alasannya jelas; yang muncul adalah **permintaan izin** berisi nilai usulan dan alasan, yang diputuskan master (`PanelIzin`, `KotakIzin`). Catatan harian yang dikoreksi dikembalikan ke pemiliknya dengan jejak `diubah_oleh`.
- Mode asli menjalankan **cadangan otomatis** tiap 30 menit, hanya untuk admin. Folder bawaan `D:\Data Namu Store`; kalau drive D tidak ada, dipakai `C:\Data Namu Store` (bisa diubah lewat `NAMI_AKAR_DATA`). Saat lokasinya berganti, foto dan cadangan yang belum ada di folder aktif disalin dari `%APPDATA%\Namu Store\data` maupun folder drive satunya, sekali per proses. Cadangan dan foto produk juga bisa ke Google Drive.
- Tombol **Muat ulang** di kepala halaman selalu minta konfirmasi, karena muat ulang membuang isian yang belum disimpan.
- Aplikasi memeriksa pembaruan sendiri lewat menu di dalam aplikasi (auto-update dari GitHub release `annauranuramna/Namu_Store`).

---

## 4. Aturan hitungan yang tidak boleh diubah

Ini bagian paling sensitif. Pesan pemilik produk: "hal-hal yang berhubungan dengan perhitungan jaga baik-baik".

1. **Mutasi append-only.** Catatan lama tidak ditimpa dan tidak dihapus; koreksi dilakukan dengan catatan baru.
2. **Stok barang jadi** = produksi + barang masuk/beli − kiriman − pemakaian sebagai komponen ± penyesuaian SO ± rejeck + return yang masuk stok.
3. **Stok bahan/packing** memakai lapisan per kedatangan (HPP per lapisan), dan pemakaian memotong lapisan tertua lebih dulu.
4. **HPP bertingkat**: HPP barang ½ jadi dihitung dari komposisinya, lalu dipakai sebagai modal tingkat berikutnya. Ada penjaga siklus supaya barang tidak memakai dirinya sendiri. HPP di layar dan HPP yang disimpan memakai jalur berbeda yang sengaja dibuat sama hasilnya.
5. **Packing dibekukan saat kirim**, bukan dihitung dengan harga hari ini.
6. **Harga jual dibekukan saat kirim** (`0053`). Harga template yang berubah kemudian tidak boleh mengubah faktur atau omset lama. Harga kiriman sebelum `0053` tidak bisa dipulihkan; kolomnya diisi sekali lalu dibekukan.
7. **SO tidak menimpa stok.** Penyesuaian disimpan sebagai baris `penyesuaian_stok_barang` (jumlah bertanda, harga, `nilai` = jumlah × harga) dan `v_barang_jadi` yang menjumlahkannya. Ubah dan hapus SO dihitung ulang di dalam satu transaksi dan tidak boleh membuat stok minus.
8. **Baca stok lalu tulis wajib berurutan.** Jalur kirim, pemakaian ½ jadi, dan tambah/ubah/hapus SO mengunci baris template (`for update`) sebelum jumlah dibaca, dengan urutan kunci selalu template lebih dulu.
9. **Komposisi return dibekukan saat kirim** (`0062`). Return Urai memakai snapshot itu, bukan template terbaru.
10. **Gaji dari absensi**: hari absensi pada periode harus sama dengan hari kerja terjadwal; potongan = gaji ÷ hari kerja × hari tanpa upah; lembur = jam × tarif tersimpan; satu nama satu periode satu catatan. Pembulatan 2 desimal.
11. **Satu pembayaran operasional dicatat sekali.** Periode pemakaian hanya untuk rata-rata harian, tidak membagi transaksi. HPP packing tidak dihitung dua kali.
12. **Hak ubah/hapus**: semua koreksi pada catatan yang sudah ada hanya lewat master, dan ditegakkan di RPC maupun kebijakan tabel, bukan hanya di tombol.

---

## 5. Struktur berkas penting

```
F:\Tools\Namu Store
├─ app/                          aplikasi Electron + React
│  ├─ src/App.tsx                login, klaim akun, kerangka menu, mode demo
│  ├─ src/pages/                 16 halaman: AbsensiKaryawan, BiayaOperasional, DaftarBahan,
│  │                             DataPengiriman, DataRejeck, DataReturn, FormatPaket,
│  │                             InputBahanBarang, InputBahanPacking, InputBarangJadi,
│  │                             LaporanKeluar (Laporan Gabungan), LaporanOmset,
│  │                             LaporanPembelian, PengeluaranPacking, Produksi, Tutorial
│  ├─ src/components/            KotakIzin, PanelIzin, PotonganKemasan, SaranSatuan,
│  │                             TambahStok, UrutJudul
│  ├─ src/lib/                   demo.ts (emulator), hpp.ts, format.ts, izin.ts, mode.ts,
│  │                             tab.ts, tutorial.ts, urut.ts, supabase.ts, cadangan.ts,
│  │                             laporan-omset.ts, laporan-gabungan.ts, biaya-operasional.ts,
│  │                             absensi-karyawan.ts, return-provenance.ts, rejeck.ts,
│  │                             muat-ulang.ts
│  ├─ electron/                  main.cjs (jendela, menu, smoke test), cadangan.cjs, drive.cjs,
│  │                             google.cjs, foto.cjs, kartu-unduh.cjs, pembaruan.cjs,
│  │                             penyimpanan.cjs, preload.cjs
│  ├─ scripts/                   uji-lokal, uji-galat, uji-desktop, cek-seed-demo, api-sql,
│  │                             dan uji khusus (barang beli, biaya, laporan, rejeck, return, dll.)
│  ├─ rilis/                     installer NSIS dan APK sampai 0.5.26 (diabaikan git)
│  ├─ rilis-candidate/           kandidat rilis, termasuk 0.4.5 (build 3 Des lebih awal)
│  ├─ rilis-demo-portabel/       keluaran `app:bangun-demo-portabel`
│  └─ env-demo/                  penanda mode demo
├─ supabase/migrations/          0001-0093 (nomor 0019 tidak ada), skema + trigger + RPC
├─ supabase/tests/fondo.sql      uji database (dijalankan lewat uji:lokal)
├─ supabase/local/harness.sql    harness uji lokal
├─ AGENTS.md, DESIGN.md          aturan kerja AI dan arah desain
├─ CATATAN-PROYEK.md             dokumen ini (cadangan: CATATAN-PROYEK.bak-20261203.md)
├─ HANDOFF.md                    handoff sesi 17 Nov (arsip)
├─ AUDIT-SISTEM.md               audit 21 Nov pada versi 0.3.9
└─ penjelasan-revisi-sistem.md   penjelasan poin 13-24 + cara pakai (diselaraskan 4 Des)
```

Berkas yang **tidak boleh di-commit atau dibagikan**: `.env`, `AKUN-Namu-Store.txt`, `app/electron/oauth.json` (sudah dikecualikan dari paket build di `package.json`, tetapi pastikan juga ada di `.gitignore`).

### 5.1 Migrasi sejak 0043

| Migrasi | Isi |
|---|---|
| 0043 | Kolom `pakai_p1`, `pakai_p2`, `pakai_p3`, penanda template packing di tabel `bahan` |
| 0044 | Ubah/hapus SO hanya master; staff lewat permintaan izin |
| 0045 | Aturan umum: isi tabel yang ada hanya boleh diubah/dihapus master |
| 0046, 0047 | Izin ubah per tabel; kunci ubah/hapus di semua tabel |
| 0048 | Cek peran master di dalam RPC harian |
| 0049, 0050 | Lepas izin catatan harian dari alur permintaan; penolakan izin harian dengan kalimat jelas |
| 0051 | Pulihkan stok harian SO |
| 0052 | `pengeluaran_packing`: pemakaian packing manual berdiri sendiri |
| 0053 | Faktur pengiriman: harga jual dibekukan saat kirim |
| 0054, 0055 | Stok minimum per barang; izin untuk mengubahnya |
| 0056 | `rejeck_stok`: rejeck barang jadi dan ½ jadi sebagai catatan stok |
| 0057 | Return utuh bisa masuk stok jadi atau ½ jadi (`hasil_tipe`, `hasil_template_id`) |
| 0058 | Template Paket opsional untuk kiriman baru |
| 0059 | HPP pada SO baru harus lebih dari nol |
| 0060 | Cabut semua hak `anon` di tabel publik, termasuk default privileges |
| 0061 | Tolak return bahan tanpa provenance |
| 0062 | Snapshot komposisi dan paket di kiriman (Return Urai) |
| 0063 | `biaya_operasional` (13+ jenis) |
| 0064 | Periode pemakaian di biaya operasional (rata-rata harian) |
| 0065 | `absensi_karyawan`, rincian gaji, RPC gaji dari absensi |
| 0066 | `karyawan` (Bulanan/Borongan) + `simpan_karyawan`, gaji dari daftar karyawan |
| 0067 | Lembur di absensi dan gaji; gaji satu periode tidak bisa dobel; kunci advisory |
| 0068 | Tarif lembur per karyawan, absensi kolektif, keterangan wajib bila tidak masuk |
| 0069 | Snapshot daun Return Urai |
| 0070 | Snapshot return setengah jadi |
| 0071–0076 | Return packing kembali, return setengah bertingkat, return buang ke keuangan, return barang jadi baik/rusak/buang, return packing berdiri sendiri dan keamanannya |
| 0077–0079 | Potongan untuk semua bahan, cara pakai barang setengah jadi, cara pakai komponen setengah |
| 0080, 0081 | Bundling dan izin bundling |
| 0082–0085 | Detail karyawan, karyawan Harian, data karyawan lengkap, biaya bonus/THR |
| 0086 | Harga borongan per jenis barang |
| 0087 | Karyawan Campuran |
| 0088, 0089 | Absensi semua karyawan, harga divisi untuk karyawan Campuran |
| 0090–0092 | Jam masuk karyawan, absensi terlambat, gaji setengah hari |
| 0093 | Absensi borongan harian |

Status penerapan ke Supabase produksi: lihat §8. Setiap migrasi yang diterapkan dicatat di tabel `public.migrasi`.

---

## 6. Cara menjalankan, menguji, dan membangun

Semua perintah npm dijalankan dari folder `app/` (tidak ada `package.json` di akar repo).

```bash
npm install                # sekali saja
npm run dev                # Vite untuk pengembangan tampilan di browser
npm run app:coba           # jalankan Electron langsung
npm run app:bangun         # installer rilis ke app/rilis/ (menjalankan build dulu)
npm run app:bangun-demo-portabel   # exe demo portable (bukan installer)
```

Verifikasi:

```bash
npx tsc --noEmit
npm run uji:lokal          # migrasi + logika database di PGlite
npm run uji:galat          # pesan galat
node scripts/cek-seed-demo.mjs        # konsistensi seed demo
node scripts/uji-desktop.mjs --demo   # smoke Electron untuk build demo
```

Catatan lingkungan:

- Kredensial ada di `.env` di akar repo (jangan di-commit): `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `DEMO_EMAIL`, `DEMO_PASSWORD`.
- `npm run db:migrate` tidak jalan di mesin ini (tidak ada variabel `SUPABASE_DB_*`). Jalur resmi: `node --env-file=../.env scripts/api-sql.mjs <berkas.sql>`, dan itu menulis ke **produksi**, jadi minta izin pemilik dulu.
- Build bisa gagal EBUSY/EPERM kalau editor memegang `default_app.asar`; arahkan output ke luar workspace lalu salin hasilnya.
- Smoke mode rilis butuh login Supabase dan berhenti di layar masuk kalau `DEMO_PASSWORD` tidak cocok. Smoke mode demo tidak butuh kredensial.
- Smoke harus dijalankan ke exe di `win-unpacked`, bukan exe portable, karena pembungkus portable tidak meneruskan stdout.
- Setiap fitur baru wajib ditulis **dua kali**: di migrasi dan di emulator `demo.ts`. Fitur yang hanya ada di salah satunya akan mati di sisi lain (pelajaran dari audit 21 Nov).

---

## 7. Status 24 poin klien

Status mengikuti `app/src/lib/tutorial.ts` (status terbaru diperiksa 16 Des 2026).

| Poin | Isi | Status |
|---|---|---|
| 1 | Hitungan bahan per kemasan | Selesai |
| 2 | Kolom pencarian bahan | Selesai |
| 3 | Riwayat bahan dipindah/dilipat | Selesai |
| 4 | Urut abjad kategori lalu nama | Selesai |
| 5 | Satu jenis barang satu entri | Selesai (penanda pakai bahan juga di aplikasi asli sejak `0043`) |
| 6 | Total nominal rupiah tiap daftar | Selesai |
| 7 | Laporan pembelian per periode | Selesai untuk bahan dan packing; barang jadi belum |
| 8 | Template barang setengah jadi | Selesai, tiga tingkat |
| 9 | Input banyak barang ala nota | Selesai di tiga menu input; Tambah stok bahan/packing masih satu barang; impor Excel belum ada |
| 10 | Tambah stok barang jadi tanpa produksi | Selesai |
| 11 | Komposisi boleh dari mana saja | Selesai: tiap tingkat punya sumber sendiri |
| 12 | Stock opname dengan nominal rupiah | Selesai (ubah/hapus hanya master) |
| 13 | Pengeluaran alat packing + laporan | Aktif di aplikasi utama (menu Pengeluaran Packing) |
| 14 | Daftar kirim ala nota + cetak | Aktif di aplikasi utama (cetak faktur) |
| 15 | Info sisa stok saat input keluar | Aktif di aplikasi utama |
| 16 | Pengingat stok kurang | Aktif di aplikasi utama (peringatan saja) |
| 17 | Posisi menu return | **Perlu diskusi** dengan klien; saat ini menu tersendiri |
| 18 | Return dipecah beberapa tindakan | Selesai (demo dan aplikasi utama) |
| 19 | Return masuk stok jadi/setengah jadi; Return Urai | Selesai; kiriman lama tanpa snapshot hanya bisa diretur utuh |
| 20 | Rejeck dari semua jenis barang | Tersedia di kode/demo; **tutorial mencatat migrasi poin 20 belum di produksi** |
| 21 | Laporan gabungan + ekspor Excel | Tersedia di kode/demo (CSV untuk Excel) |
| 22 | Tombol refresh | Tersedia di kode |
| 23 | HPP dan laba dipisah | **Sebagian**; laba kotor ada, laba bersih belum (rugi return belum dikurangkan) |
| 24 | Cetak laporan omset | Tersedia di kode/demo |

---

## 8. Di mana pekerjaan berhenti (16 Des 2026)

### Terverifikasi dari berkas

- **Versi dan rilis**: `app/package.json` 0.5.26. `app/rilis/latest.yml` 0.5.26, rilis 16 Des 2026 pukul 10.20 UTC, `Namu-Store-Setup-0.5.26.exe` 122 MB. `app/rilis/android-latest.json` 0.5.26 untuk `Namu-Store-0.5.26.apk` (3,6 MB).
- **Migrasi di repo**: 0001 sampai 0093 (nomor 0019 tidak ada).
- **Git**: pekerjaan sampai 0.5.26 sudah tercatat commit (commit terakhir sebelum PRD: "Naikkan versi ke 0.5.26", `04b2180`). Commit dokumen sesudahnya (aturan rilis, PRD, tautan PRD, alur kerja) masih lokal dan belum di-push.
- **Menu**: 12 menu di `App.tsx` dan `tab.ts`, cocok dengan §3.
- **Temuan audit 21 Nov yang sudah tertangani di kode/migrasi**: B4 (omset memakai harga jual hari ini) lewat `0053`; B10 (penanda pakai bahan hanya di demo) lewat `0043`; B1, B2, B3, B5, B6, B7, B9 diperbaiki pada audit itu sendiri.

### Tercatat, belum dicek ulang

- **Penerapan ke Supabase produksi**: catatan lama menyebut 0001 sampai 0042 terpasang (25 Nov), dan `penjelasan-revisi-sistem.md` mencatat `0051` sampai `0055` terpasang pada 30 Nov. Pemakaian fitur 0.5.26 (absensi borongan dan lainnya) berarti migrasi sampai `0093` sudah terpasang, tetapi isi `public.migrasi` **belum dicek** untuk catatan ini. Cek lewat jalur resmi (§6) dengan izin pemilik.
- **Uji otomatis**: terakhir tercatat `uji:lokal` 90/90 dan `uji:galat` 25/25 pada 25 Nov. Jumlahnya hampir pasti bertambah karena migrasi baru; **belum dijalankan ulang** untuk catatan ini.
- **Temuan review Qoder 18 Nov** (`.qoder/better-harness-runs/2026-11-18-review/findings.json`): seed demo gagal karena stok bahan kurang, `cek-seed-demo.mjs` masih memakai bentuk lama (11 template padahal sekarang lebih), smoke Electron melewati Proses Barang 3, dan `AGENTS.md` belum memuat perintah uji. Status perbaikannya belum dicek.
- **Celah `penyesuaian_stok_barang`** (insert/update/delete langsung ke `authenticated` sejak `0038`): `0045` sampai `0047` memperketat ubah/hapus ke master, jadi sebagian celah tampaknya tertutup. Apakah **insert langsung** masih bisa melewati RPC belum dicek.
- **Belum diuji dengan mata manusia**: form SO dan riwayatnya, layar Absensi dan Biaya Operasional, cetak faktur, Return Urai, dan tinggi kartu pada layar sempit.
- **Belum diuji**: kontensi dua koneksi sungguhan (kunci baris `for update` dan `pg_advisory_xact_lock` pada gaji). PGlite hanya satu koneksi, jadi uji lokal membuktikan kunci ada di definisi fungsi, bukan bahwa dua transaksi benar-benar mengantre. Perlu Postgres/Supabase nyata.
- **Smoke rilis ke exe terpasang**: sebelumnya berhenti di login karena `DEMO_PASSWORD` di `.env` tidak cocok. Perbaiki `.env` dulu (jangan minta sandi lewat chat).
- **Peluncur demo**: `app/Namu Store Demo (contoh data).vbs` dulu membaca `app/rilis-demo-baru3/Namu-Store-Demo.exe`, sedangkan `app:bangun-demo-portabel` menulis ke `app/rilis-demo-portabel/`. Folder `rilis-demo-baru3` tidak ada lagi di pohon berkas; **belum dicek** peluncur menunjuk ke mana sekarang.
- **Rilis GitHub**: `v0.5.26` sudah diunggah ke `annauranuramna/Namu_Store` dengan 5 aset (installer, blockmap, `latest.yml`, APK, `android-latest.json`). Rilis dan tag sebelumnya sudah dihapus.

### Kebersihan folder

Banyak berkas sementara di akar repo: `debug.log`, `vite-*.log`, `app/dev-server*.log`, `tangkapan-layar/` (sekitar 130 gambar), `graphify-out/` (graf per tanggal, 1.964 simpul pada 3 Des), `.cloud-attachments/`, `.freebuff/`, `cadangan-demo/`, dan berkas `*.bak`/`*.graphify-bak`. Tidak berbahaya, tetapi menyulitkan navigasi. Hapus hanya dengan persetujuan pemilik.

---

## 9. Langkah berikutnya yang wajar

1. **Pastikan kode aman**: jalankan `git status`; commit pekerjaan 27 Nov sampai 3 Des (dengan izin pemilik) supaya tidak hanya hidup di folder kerja. Periksa `.gitignore` untuk `.env`, `AKUN-Namu-Store.txt`, dan `oauth.json`.
2. **Cocokkan database dan aplikasi**: cek `public.migrasi` di produksi, terapkan migrasi yang belum ada (minta izin pemilik dulu), lalu baru bagikan installer 0.5.26.
3. **Jalankan verifikasi penuh** dan catat angka barunya di §8: `tsc`, `uji:lokal`, `uji:galat`, `cek-seed-demo`, `build:demo`, smoke demo.
4. **Uji manual di demo dan exe**: SO plus/minus dengan harga, Ubah/Hapus SO sebagai master dan permintaan izin sebagai staff, Absensi dan gaji dengan lembur, cetak faktur, Return Urai, rejeck barang jadi.
5. **Uji kontensi** di Postgres/Supabase nyata dengan dua koneksi (kirim vs SO, dua SO, dua gaji untuk periode yang sama).
6. **Tutup celah yang masih terbuka**: periksa hak insert langsung `penyesuaian_stok_barang`; rapikan peluncur demo `.vbs` dan folder keluaran demo.
7. **Poin klien yang tersisa**: 17 (butuh keputusan klien), 20 (migrasi ke produksi), 23 (definisi laba bersih dan rugi return), pembelian barang jadi di Laporan Pembelian, Tambah stok banyak barang, dan impor Excel. Poin 21, 22, 24 sudah ada di kode; tinggal diuji dan diterapkan.
8. **Rapikan dokumen**: `HANDOFF.md` sudah ditandai arsip dan `penjelasan-revisi-sistem.md` sudah diselaraskan (4 Des). Yang masih perlu: perbarui bagian status migrasi di `penjelasan-revisi-sistem.md` setelah cek produksi (langkah 2), dan perbarui §8 dokumen ini setiap selesai sesi.
9. Sebelum menyentuh UI: baca `AGENTS.md`, `DESIGN.md`, dan skill antislop; sesudahnya jalankan Delivery Gate.
