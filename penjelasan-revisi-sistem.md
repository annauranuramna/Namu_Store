# Penjelasan Revisi Sistem

Dokumen ini menjelaskan poin 13 sampai 24 dari revisi klien di berkas `system tambahan.docx`. Nomor asli dipertahankan supaya mudah dirujuk saat diskusi. Status poin 1 sampai 12 ada di `CATATAN-PROYEK.md` bagian 7.

Status dicek ke kode dan database per 30 November 2026, lalu diselaraskan dengan `CATATAN-PROYEK.md` dan `app/src/lib/tutorial.ts` per 4 Desember 2026. Poin 13, 14, 15, 16, dan 18 aktif di aplikasi utama; migrasi `0051` sampai `0055` tercatat sudah diterapkan ke Supabase produksi pada 30 November. Poin 19, 20, 21, dan 24 sudah ada di kode/demo (poin 19 kini termasuk Return Urai), dan poin 22 ada di kode. Poin 17 masih menunggu keputusan klien dan poin 23 baru sebagian. **Penerapan migrasi sesudah `0055` ke Supabase produksi belum diverifikasi**; lihat bagian 8 `CATATAN-PROYEK.md` sebelum menyebut satu fitur "sudah di produksi".

Setiap poin punya empat bagian utama: Kata klien, Maksudnya, Analogi, dan Status. Bagian Status bisa juga berisi pertanyaan diskusi. Poin 13, 14, 15, 16, dan 18 juga punya tutorial pemakaian.

## 13. Pengeluaran Packing menggantikan template paket

**Kata klien.** "Template paket harus diganti dengan pengeluaran alat packing, dan ada laporan pengeluaran alat packing per periode dengan nominal rupiahnya. Karena sistem yang sekarang implementasi lapangan bakal susah dijalankan."

**Maksudnya.** Klien merasa hitungan template paket ribet dipakai sehari-hari. Maunya pemakaian alat packing dicatat langsung sebagai pengeluaran, dan ada laporannya per periode dengan nilai rupiah.

**Analogi.** Seperti catatan belanja dapur harian. Daripada memperkirakan pemakaian dari resep, catat saja yang benar-benar dipakai hari ini.

**Status.** Selesai diimplementasikan untuk pencatatan manual dan laporan periode. Menu **Pengeluaran Packing** mencatat tanggal, bahan packing, jumlah yang dipakai, dan catatan. Stok langsung berkurang dari lapisan FIFO, lalu nominal dibekukan berdasarkan harga lapisan yang benar-benar keluar. Laporan bisa dikelompokkan per hari, minggu, atau bulan dengan pilihan 7 hari terakhir, bulan ini, atau rentang sendiri. Catatan juga muncul di **Laporan Gabungan** (menu ini dulu bernama Barang Keluar) sebagai **Packing manual** dan ikut dalam cadangan. Migrasi `0051` dan `0052` sudah diterapkan ke Supabase. Tes database nomor 96, 96 tes lokal, pemeriksaan pesan galat, seed demo, build, dan smoke demo portable lulus. Demo: `app/rilis-demo-portabel/Namu-Store-Demo.exe`. Batasnya, pengiriman masih memakai Template Paket, catatan manual belum bisa diubah atau dihapus, dan integrasi catatan manual ke form pengiriman belum dibuat. Packing yang sudah dipotong otomatis lewat **Data Pengiriman** → **Template Paket** atau **Produksi** → **Catat produksi** tidak boleh dicatat lagi di sini.

### Tutorial menggunakan poin 13

**Coba di demo**

1. Buka shortcut desktop **Namu Store Demo**.
2. Klik menu **Pengeluaran Packing**.
3. Pada form **Catat packing terpakai**, isi **Tanggal pemakaian**, **Bahan packing**, dan **Jumlah yang dipakai**. Isi **Catatan** bila perlu. Sisa stok tampil pada pilihan **Bahan packing**.
4. Klik **Simpan pemakaian**. Pastikan muncul pesan bahwa pemakaian tersimpan dan stok packing sudah dikurangi.
5. Klik menu **Daftar Bahan**, lalu klik tab **Input Bahan Packing**. Cek kolom **Kuantitas** pada bahan yang dipakai. Angkanya harus berkurang sesuai jumlah yang disimpan.
6. Klik menu **Pengeluaran Packing** lagi. Pada **Laporan pemakaian packing**, pilih **7 hari terakhir**, **Bulan ini**, atau **Rentang sendiri**, lalu pilih **Per hari**, **Per minggu**, atau **Per bulan**. Pada **Riwayat pemakaian packing**, cek tanggal, nama packing, jumlah, nilai, dan catatan yang tersimpan.
7. Klik menu **Laporan Gabungan** (dulu bernama Barang Keluar). Cari baris pemakaian tersebut, lalu pastikan kolom **Jenis** berisi **Packing manual**.

**Kalau bahan packing belum ada atau stoknya kurang**

1. Klik menu **Daftar Bahan**, lalu klik tab **Input Bahan Packing**.
2. Untuk menambah bahan baru, isi form **Tambah bahan packing**, lalu klik **Simpan**.
3. Untuk menambah stok bahan yang sudah ada, klik **Tambah stok**.

**Coba di aplikasi utama**

Masuk ke aplikasi utama, lalu ikuti langkah **Coba di demo** mulai dari nomor 2. Data aplikasi utama tersimpan di Supabase, bukan di penyimpanan demo.

**Yang perlu diperhatikan**

- Jangan mencatat packing yang sudah dipotong otomatis lewat **Data Pengiriman** → **Template Paket** atau **Produksi** → **Catat produksi**. Stok bisa terpotong dua kali.
- Catatan manual yang salah input belum bisa diubah atau dihapus. Periksa tanggal, bahan, jumlah, dan catatan sebelum menyimpan.
- Perubahan pada demo tersimpan di komputer dan tidak masuk ke Supabase.

## 14. Daftar kirim ala nota yang bisa dicetak

**Kata klien.** "Daftar kirim diubah dengan secara langsung barang yang hari ini keluar dengan cara seperti nota atau faktur. Atau dibuat seperti contoh nomor 5, dan nota bisa dicetak."

**Maksudnya.** Input barang keluar harian dalam satu form gaya nota, dan notanya bisa dicetak sebagai faktur.

**Analogi.** Seperti faktur toko bangunan. Satu lembar berisi banyak barang yang keluar hari itu, bisa dicetak dan diberikan ke pembeli.

**Status.** Selesai diimplementasikan di kode dan demo. Menu **Data Pengiriman** → tab **Daftar Kirim** sekarang menyimpan harga jual per barang pada setiap baris kiriman. Harga itu dibekukan, jadi perubahan harga pada template produk tidak mengubah faktur lama. Tombol **Cetak faktur** membuat satu faktur lengkap untuk semua kiriman pada tanggal yang dipilih, berisi pembeli, produk, jumlah, harga satuan, jumlah harga, dan total. Faktur bisa dipratinjau dan dicetak pada kertas A4. Koreksi harga saja tidak menggerakkan stok barang atau stok packing. Tes database lokal 97/97, pemeriksaan pesan galat 25/25, seed demo, build, dan smoke demo portable lulus. Demo: `app/rilis-demo-portabel/Namu-Store-Demo.exe`. Migrasi `0053` sudah diterapkan dan diverifikasi di Supabase produksi. Fitur ini aktif di aplikasi utama.

### Tutorial menggunakan poin 14

**Coba di demo**

1. Buka shortcut desktop **Namu Store Demo**.
2. Klik menu **Data Pengiriman**, lalu tab **Daftar Kirim**.
3. Pilih tanggal kirim di kalender. Pada form **Catat kirim**, isi **Pembeli**, pilih **Produk**, isi **Jumlah barang yang dikirim** dan **Harga jual per barang (Rp)**. Pilih **Template paket** dan isi **Jumlah paket** bila barang memakai packing.
4. Klik **Tambah Barang Kirim** untuk menambah baris. Isi barang atau pembeli lain pada hari yang sama.
5. Klik **Simpan data kirim**. Setelah form kosong, isi baris berikutnya dan klik **Tambah kiriman** bila masih ada kiriman lain pada tanggal yang sama.
6. Pada **Rekap kirim**, klik **Cetak faktur**. Akan muncul **Pratinjau faktur** dengan judul **Faktur penjualan**, **Nomor faktur**, daftar produk, pembeli, jumlah, **Harga satuan**, **Jumlah harga**, dan total.
7. Klik **Cetak faktur** di dalam pratinjau, lalu pilih printer atau PDF pada dialog cetak Windows. Klik **Tutup** untuk kembali tanpa mencetak.
8. Untuk mengoreksi harga saja, buka tanggal kirim, klik **Muat daftar tersimpan** bila form kosong, ubah **Harga jual per barang (Rp)**, lalu klik **Simpan perubahan**. Stok barang dan packing tidak berubah.

**Yang perlu diperhatikan**

- Satu faktur berisi semua kiriman pada tanggal itu, bukan satu faktur terpisah untuk setiap pembeli.
- Harga satuan mengikuti harga yang disimpan saat barang dikirim. Faktur lama tetap sama meskipun harga produk di template berubah.
- Perubahan pada demo tersimpan di komputer dan tidak masuk ke Supabase.

## 15. Info sisa stok saat input barang keluar

**Kata klien.** "Penambahan informasi sisa stok ketika input barang keluar. Contohnya seperti di menu Produksi, Template Barang, Membuat Komposisi. Jadi ketika pemilihan bahan ada informasi sisa stok barang."

**Maksudnya.** Saat memilih barang di form keluar atau kirim, tampilkan sisa stoknya. Jangan sampai menjanjikan barang yang tidak ada.

**Analogi.** Seperti label sisa di rak toko. Sebelum mengambil, kamu lihat dulu masih ada berapa.

**Status.** Selesai diimplementasikan di kode dan demo. Pada menu **Data Pengiriman** → tab **Daftar Kirim**, setiap saran pada kolom **Produk** sekarang menampilkan **Sisa stok** dalam buah. Angka berasal dari `v_barang_jadi`, sama dengan stok yang dipakai di Produksi dan laporan stok. Stok nol atau negatif ditandai dengan warna merah. Angka ini menyegar setelah kiriman disimpan, diubah, atau dihapus. Tidak ada migrasi baru: fitur memakai view stok yang sudah ada. Migrasi `0041` menyelaraskan stok dengan penyesuaian stok, dan migrasi `0042` menjadi penjaga akhir dengan penguncian baris serta penolakan jumlah kiriman yang melebihi stok.

### Tutorial menggunakan poin 15

**Coba di demo**

1. Buka shortcut desktop **Namu Store Demo**.
2. Klik menu **Data Pengiriman**, lalu tab **Daftar Kirim**.
3. Pada form **Catat kirim**, isi **Pembeli**. Di kolom **Produk**, ketik minimal dua huruf nama produk.
4. Perhatikan setiap saran produk. Di bawah nama produk tampil **Sisa stok** beserta jumlah buah. Stok nol atau negatif berwarna merah. Klik produk yang ingin dikirim.
5. Isi **Jumlah barang yang dikirim**, **Harga jual per barang (Rp)**, dan **Template paket** bila barang memakai packing.
6. Klik **Simpan data kirim**. Jika jumlah yang diminta melebihi stok, simpanan ditolak dan muncul pesan yang menyebut sisa stok serta jumlah yang diminta. Kurangi jumlahnya atau catat produksinya lebih dulu.
7. Setelah tersimpan, buka lagi saran **Produk**. Angka **Sisa stok** harus sudah berkurang sesuai kiriman yang disimpan.
8. Untuk memperbaiki kiriman, buka tanggalnya, klik **Muat daftar tersimpan** bila form kosong, ubah produk atau jumlahnya, lalu klik **Simpan perubahan**.

**Yang perlu diperhatikan**

- **Sisa stok** adalah informasi stok fisik saat ini, bukan izin otomatis untuk menyimpan. Database tetap memeriksa total kiriman sebelum menyimpan.
- Saat mengedit kiriman yang sudah tersimpan, stok yang tampil adalah stok fisik sekarang. Sistem tetap menghitung ulang aturan stok untuk tanggal tersebut sebelum menyimpan.
- Jangan mengurangi atau melewati aturan stok di database. Pesan penolakan harus tetap muncul bila jumlah kiriman melebihi stok.
- Perubahan pada demo tersimpan di komputer dan tidak masuk ke Supabase.

## 16. Pengingat stok kurang

**Kata klien.** "Harus ada pengingat di kala stok kurang, baik stok bahan, bahan packing, barang setengah jadi, stok barang dan semua barang pokonya."

**Maksudnya.** Aplikasi memberi peringatan saat stok di bawah batas minimal, untuk semua jenis barang.

**Analogi.** Seperti lampu indikator bensin di motor. Begitu mendekati habis, lampu menyala dan kamu tahu saatnya isi.

**Status.** Selesai diimplementasikan di kode dan demo. Setiap bahan, bahan packing, template produksi, dan barang jadi punya **Stok minimum**. Peringatan **Stok kurang, minimum X** muncul di kolom stok saat angka stok sama dengan atau kurang dari X. Bahan dan packing diatur di **Daftar Bahan**. Barang hasil produksi, barang setengah jadi, dan barang jadi dibeli diatur di **Produksi** atau **Input Barang Jadi**, lalu diperiksa di **Produksi** → **Stok barang**. Nilai minimum bawaan adalah 0, jadi stok kosong tetap diperingatkan. Migrasi `0054` dan `0055` sudah diterapkan ke Supabase produksi. `0055` memperbaiki jalur permintaan izin staf agar `Stok minimum` bisa disetujui master. Fitur ini sudah aktif di aplikasi utama. Demo memakai aturan yang sama.

### Tutorial menggunakan poin 16

**Coba di demo**

1. Buka shortcut desktop **Namu Store Demo**.
2. Klik menu **Daftar Bahan**, lalu tab **Input Bahan Barang**. Buka **Tambah bahan** atau **Ubah bahan**, isi **Stok minimum**, lalu simpan. Di **Daftar bahan**, perhatikan kolom **Kuantitas**. Jika stok sama dengan atau kurang dari minimum, muncul tulisan **Stok kurang, minimum X** di bawah angka stok.
3. Klik tab **Input Bahan Packing**. Atur **Stok minimum** pada **Tambah bahan packing** atau **Ubah bahan packing**, lalu cek peringatan di **Daftar bahan packing**.
4. Klik menu **Produksi**, lalu buka **Proses Barang 1**, **Proses Barang 2**, **Proses Barang 3**, atau **Template Barang**. Saat membuat atau mengubah template, isi **Stok minimum**. Kolom ini berlaku untuk barang setengah jadi maupun barang jadi hasil produksi.
5. Klik menu **Daftar Bahan**, lalu tab **Input Barang Jadi**. Isi **Stok minimum** saat mencatat barang beli. Saat mengubah barang yang sudah ada, kosongkan kolom ini bila minimum lama ingin dipertahankan.
6. Klik menu **Produksi**, lalu tab **Stok barang**. Pilih **Barang jadi**, **½ jadi**, **½ jadi 2**, atau **½ jadi 3** pada **Jenis barang di stok**. Periksa kolom **Stok saat ini**. Peringatan tampil di sana untuk stok yang mencapai atau di bawah minimum.
7. Untuk mencoba batas peringatan, ubah minimum satu barang menjadi sama dengan stok yang sedang tampil, lalu simpan. Peringatan harus muncul. Naikkan stok lewat transaksi normal atau turunkan minimum, lalu pastikan peringatan hilang ketika stok sudah lebih besar dari minimum.

**Yang perlu diperhatikan**

- Peringatan muncul saat stok sama dengan atau kurang dari minimum, bukan hanya saat stok nol.
- Minimum 0 berarti barang kosong tetap ditandai. Isi angka yang sesuai kebutuhan gudang bila peringatan ingin muncul lebih awal.
- Peringatan ini tidak memblokir transaksi. Aturan stok, HPP, dan cycle guard yang sudah ada tetap berlaku.
- Perubahan pada demo tersimpan di komputer dan tidak masuk ke Supabase.
- Migrasi `0054` dan `0055` sudah diterapkan ke Supabase produksi pada 30 November 2026.

## 17. Return barang di menu mana

**Kata klien.** "Perbaiki return barangnya ke menu apa?"

**Maksudnya.** Ini pertanyaan klien, bukan permintaan fitur. Klien bingung return sebaiknya jadi menu sendiri atau digabung ke tempat lain.

**Analogi.** Seperti memilih loket di kantor. Return itu loket sendiri, atau antre di loket kiriman?

**Status.** Perlu diskusi. Sekarang return adalah menu sendiri.

## 18. Return dibagi ke beberapa tindakan

**Kata klien.** "Return tidak ada pilihan pembagian tindakan. Misal 10 kunci, yang dibuang 2, yang masuk stok 8."

**Maksudnya.** Satu barang return bisa dipecah jumlahnya ke beberapa tindakan. Sebagian dibuang, sebagian masuk stok, sebagian diperbaiki.

**Analogi.** Seperti memilah cucian kotor. Dari sepuluh baju, dua sobek dibuang, delapan masih bagus dilipat masuk lemari.

**Status.** Selesai di kode dan demo. Halaman **Data Return** sekarang punya kolom **Bahan**, **Jumlah total**, **Simpan stok**, **Buang**, dan **Perbaiki**. Jumlah total dihitung otomatis dari komposisi produk dikali jumlah barang return dan tidak bisa diketik. Secara bawaan, semua bahan masuk Simpan stok. Satu bahan bisa dibagi ke beberapa tindakan dalam satu catatan return. Jumlah ketiga tindakan harus sama dengan jumlah total. Jika kurang atau lebih, aplikasi menampilkan pesan dan tombol **Simpan return** nonaktif.

Porsi Simpan stok menambah stok bahan. Porsi Buang membuat catatan di Data Rejeck Bahan beserta ruginya. Porsi Perbaiki mencatat jumlah tanpa mengubah stok. Semua porsi tersimpan dalam satu catatan return. Fitur ini memakai tabel dan RPC return yang sudah ada, jadi tidak perlu migrasi database baru.

### Cara menggunakan poin 18

1. Buka menu **Data Return**.
2. Pilih kiriman pada **Kiriman untuk return**, isi **Jumlah barang return**, lalu biarkan **Barang return masuk ke** pada **Bahan, seperti biasa**.
3. Periksa tabel **Komposisi barang return**. Kolom **Jumlah total** terisi sendiri.
4. Isi jumlah pada kolom **Simpan stok**, **Buang**, atau **Perbaiki** untuk setiap bahan. Kolom yang tidak dipakai boleh tetap 0.
5. Contoh: jika total Stiker adalah 4 lembar, isi **Simpan stok** 2, **Buang** 2, dan **Perbaiki** 0.
6. Pastikan tidak ada pesan **Kurang** atau **Lebih** pada baris bahan. Tombol **Simpan return** baru bisa dipakai jika semua pembagian sudah pas.
7. Klik **Simpan return**. Satu bahan yang dibagi akan muncul sebagai beberapa bagian pada rincian catatan, misalnya 2 lembar Simpan stok dan 2 lembar Buang.
8. Cek stok bahan untuk porsi Simpan stok, **Data Rejeck Bahan** untuk porsi Buang, dan rincian Data Return untuk porsi Perbaiki.

Pembagian ini berlaku untuk return bahan. Jika barang utuh masuk ke stok barang jadi atau setengah jadi, gunakan tujuan poin 19.

## 19. Return masuk ke stok jadi atau setengah jadi

**Kata klien.** "Barang return harus bisa barangnya masuk ke proses setengah jadi atau stok barang."

**Maksudnya.** Hasil return tidak hanya balik ke bahan, tapi bisa masuk stok barang jadi atau diproses jadi barang setengah jadi.

**Analogi.** Seperti barang retur di toko. Unit yang masih layak bisa kembali sebagai barang utuh; membongkar barang perlu catatan asal dan biaya komponen yang tepat.

**Status.** Return utuh ke stok jadi atau setengah jadi tersedia di kode/demo, belum di Supabase produksi. Pada Data Return, pilih **Bahan, seperti biasa**, **Stok barang jadi**, atau **Barang setengah jadi**. Barang jadi hanya tersedia untuk kiriman barang jadi. Untuk tujuan setengah jadi, pilih barang yang menerima return. Stok bertambah lewat catatan return, memakai HPP kiriman yang tersimpan. Return tidak bisa melebihi jumlah kiriman, dan catatan tidak bisa dihapus setelah stoknya dipakai atau dikirim. **Return Urai** (penguraian barang jadi ke komponen) kini tersedia di kode/demo lewat migrasi `0061` dan `0062`. Kiriman menyimpan snapshot komposisi dan bekal kemasan saat dicatat, jadi return tidak bergantung pada template yang mungkin sudah berubah, dan return bahan tanpa asal-usul ditolak. Snapshot itu bukan bukti batch produksi fisik: pengiriman tetap tidak menyimpan asal batch dan barang tidak bisa dipilih berdasarkan tanggal produksinya. Kiriman lama tanpa snapshot lengkap tetap hanya bisa diretur utuh. Aplikasi tidak boleh menebak dengan FIFO atau resep terbaru; jika asalnya tidak terbukti, gunakan jalur barang utuh. HPP komponen memakai catatan produksi terakhir saat kiriman dicatat, dan jumlah kemasan harus terbagi tepat sampai 0,001 tanpa pembulatan. Per 30 November migrasi poin 19 belum di produksi; status `0057`, `0061`, dan `0062` di produksi belum diverifikasi.

### Cara menggunakan poin 19

1. Buka **Data Return**, pilih kiriman pada **Kiriman untuk return**, lalu isi **Jumlah barang return**.
2. Pada **Barang return masuk ke**, pilih **Stok barang jadi** atau **Barang setengah jadi**.
3. Jika memilih **Barang setengah jadi** dan kolom **Pilih barang setengah jadi** muncul, pilih barang tujuannya. Untuk kiriman barang jadi yang snapshot komposisinya lengkap, pilihan yang sama membuka **Return Urai** dan kolom itu tidak muncul; lihat langkah Return Urai di bawah.
4. Tekan **Simpan return**. Periksa stok tujuan dan catatan di **Daftar return**.

**Stok barang jadi** hanya bisa dipilih untuk kiriman barang jadi. Barang utuh menambah stok tujuan, sedangkan bahan komposisinya tidak ditambahkan lagi. Untuk setengah jadi, pilih tujuan dari daftar yang tersedia. Jalur di atas mengembalikan unit secara utuh, bukan mengurai komponennya.

**Return Urai (kiriman barang jadi dengan snapshot lengkap)**

1. Buka **Data Return**, pilih kiriman, lalu isi **Jumlah barang return**. Jumlahnya tidak boleh melebihi sisa kiriman.
2. Pada **Barang return masuk ke**, pilih **Barang setengah jadi**. Tabel **Detail Return Barang** muncul.
3. Untuk tiap komponen, bagi jumlah tersedia ke **Baik**, **Rusak**, atau **Buang**. Totalnya harus sama dengan jumlah tersedia.
4. Bagi **Detail Return Kemasan** dengan cara yang sama. Jumlah kemasan mengikuti snapshot paket dan jumlah barang yang diretur.
5. Tekan **Simpan return**. Baik masuk stok dengan HPP komponen yang tersimpan, Rusak menunggu perbaikan, dan Buang tercatat sebagai rejeck beserta nilai ruginya.

Jika snapshot komposisi belum lengkap, aplikasi menampilkan pesan bahwa return hanya bisa dicatat sebagai barang jadi utuh. Migrasi poin 19 belum diterapkan ke Supabase produksi per 30 November; cek ulang statusnya sebelum menjanjikan fitur ini di aplikasi utama.

## 20. Rijek dari semua jenis barang

**Kata klien.** "Data rijek harus bisa dari mana saja. Misal rijek stok barang atau setengah jadi."

**Maksudnya.** Pencatatan barang rusak tidak hanya untuk bahan, tapi juga barang jadi dan barang setengah jadi.

**Analogi.** Seperti satu tempat sampah terpusat di rumah. Rusak apa pun, dari dapur atau dari gudang, dibuang dan dicatat di tempat yang sama.

**Status.** Sudah diterapkan di kode/demo. Data Rejeck mencatat bahan, barang jadi, dan barang setengah jadi. Untuk stok barang, jumlah rejeck mengurangi saldo dan nilainya memakai HPP produksi serta return. Stok kurang ditolak. Riwayat dapat disaring dengan **7 hari terakhir**, **Bulan ini**, atau **Rentang sendiri**; filter tidak mengubah transaksi atau ringkasan rugi bulan ini. Migrasi belum diterapkan ke produksi.

### Cara menggunakan poin 20

1. Buka **Data Rejeck Bahan**, lalu pada **Jenis barang rejeck** pilih **Bahan**, **Barang jadi**, atau **Barang setengah jadi**.
2. Pilih bahan atau barang yang rusak. Untuk bahan, ketik nama bahan; untuk barang, pilih dari daftar stok.
3. Isi tanggal, jumlah rejeck, dan **Alasan rejeck**. Jika muncul **Cara menghitung rejeck**, pilih **Satuan beli** atau **Hitungan biji** sesuai jumlah yang dibuang.
4. Periksa nilai rugi dan sisa stok yang ditampilkan, lalu tekan **Simpan catatan**.
5. Untuk menyaring riwayat, pilih **7 hari terakhir**, **Bulan ini**, atau **Rentang sendiri**. Filter ini tidak mengubah transaksi maupun ringkasan rugi bulan ini.

Pencatatan stok barang jadi dan setengah jadi tersedia di kode/demo. Migrasi poin 20 belum diterapkan ke Supabase produksi.

## 21. Laporan gabungan dengan ekspor Excel

**Kata klien.** "Ada laporan All yang bisa ditarik data, format tarik data memakai Excel atau sejenisnya. Contoh kebutuhan laporan: jumlah bahan yang keluar beserta nominal rupiahnya, jumlah alat packing yang keluar atau dipakai beserta nominalnya, jumlah barang jadi yang keluar beserta nominalnya, jumlah nominal rupiah SO plus minus berapa, total rugi barang return, dan seterusnya."

**Maksudnya.** Satu laporan gabungan berisi semua angka penting, dan bisa diekspor ke Excel untuk dibawa ke pembukuan.

**Analogi.** Seperti laporan kas bulanan untuk akuntan. Semua pemasukan dan pengeluaran dalam satu berkas yang bisa dikirim.

**Status.** Selesai di kode/demo, tanpa migrasi database baru. Menu **Laporan Gabungan** merangkum bahan dan packing yang dipakai, barang yang dikirim, barang setengah jadi yang dipakai, penyesuaian SO, rejeck, dan rugi return. Rugi return menggantikan catatan rejeck bahan yang terkait, jadi tidak dihitung dua kali. Ringkasan memisahkan SO tambah dan SO kurang. Laporan bisa diunduh sebagai CSV berformat UTF-8 yang dapat dibuka di Excel. Nilai total menggabungkan pergerakan di tahap berbeda, jadi bukan angka laba/rugi atau nilai stok akhir.

### Cara menggunakan poin 21

1. Buka menu **Laporan Gabungan**.
2. Pilih **7 hari terakhir**, **Bulan ini**, atau **Rentang sendiri**. Untuk rentang sendiri, isi tanggal awal dan akhir.
3. Pilih tampilan **Per hari**, **Per minggu**, atau **Per bulan**.
4. Lihat ringkasan nominal per jenis. **SO tambah** dan **SO kurangi** ditampilkan terpisah; rugi return juga punya baris sendiri.
5. Periksa tabel rincian untuk melihat tanggal/periode, nama barang, jenis transaksi, jumlah, dan nilai rupiahnya.
6. Tekan **Unduh CSV untuk Excel** untuk menyimpan laporan sesuai periode dan pengelompokan yang dipilih. Buka berkas `.csv` itu di Excel.

Nilai pada **Rugi return** menggantikan rejeck bahan yang terkait. Nilai total bukan laba/rugi karena bahan yang dipakai untuk produksi dan barang jadi yang dikirim adalah pergerakan pada tahap berbeda. Data rejeck barang jadi/setengah jadi membutuhkan migrasi poin 20 yang belum diterapkan ke Supabase produksi.

## 22. Tombol refresh

**Kata klien.** "Di aplikasi tambah menu refresh, menghindari aplikasi blank."

**Maksudnya.** Tombol muat ulang aplikasi agar layar dapat dimuat ulang saat tampak kosong atau tidak merespons.

**Analogi.** Seperti menekan F5 di browser saat halaman macet.

**Status.** Selesai di kode, tanpa migrasi database. Tombol **Muat ulang** tersedia di bagian atas halaman. Sebelum halaman dimuat ulang, aplikasi meminta konfirmasi dan memperingatkan bahwa isian yang belum disimpan akan hilang. Pilih **Batal** untuk kembali tanpa mengubah isian. Jangan memilih lanjut sebelum menyimpan atau menyalin isian yang masih diperlukan.

### Cara menggunakan poin 22

1. Tekan **Muat ulang** di bagian atas halaman.
2. Baca peringatannya. Simpan atau salin isian yang masih diperlukan.
3. Pilih **OK** untuk memuat ulang, atau **Batal** untuk tetap di halaman dan mempertahankan isian.

## 23. HPP dan laba dipisah di laporan omset

**Kata klien.** "Dashboard laporan omset, HPP barang dan bekas packing dipisah, laba bersih dan laba kotor dipisah."

**Maksudnya.** Di laporan omset, HPP barang dan HPP packing ditampilkan terpisah. Laba kotor dan laba bersih juga dibedakan.

**Analogi.** Seperti laporan keuangan toko. Modal beli barang dan modal beli perlengkapan dipisah, supaya terlihat untung sebenarnya setelah semua biaya.

**Status.** Tersedia sebagian di kode/demo. Laporan **Laporan Omset** memisahkan HPP barang dari HPP packing berdasarkan angka pada kiriman: HPP barang dihitung dari `hpp_buah × jumlah`, sedangkan HPP packing adalah `hpp_total - HPP barang`. Nilainya harus kembali sama dengan `hpp_total`, yang sudah mencakup barang dan packing. Jika HPP barang tidak tercatat atau angkanya tidak cocok dengan HPP total, laporan menandainya belum lengkap dan tidak menampilkan laba kotor yang menyesatkan. Omset memakai `harga_jual` yang tersimpan pada kiriman, bukan harga template saat ini. Untuk kiriman sebelum kolom HPP beku dibuat, migrasi `0022` mengisi HPP dari rata-rata catatan produksi dan harga packing saat migrasi. Migrasi `0053` mengisi harga jual kiriman lama dari harga template saat itu. Karena itu, nilai keuangan untuk kiriman lama tidak selalu sama dengan angka aslinya pada tanggal kirim dan tidak bisa dipulihkan dari catatan yang tersedia. Laba kotor mengikuti definisi yang disetujui: omset dikurangi HPP barang dan HPP packing, sebelum potongan return. Menu **Biaya Operasional** mencatat 13 kategori usaha: gaji karyawan (nama wajib), listrik, kuota/Wi-Fi, marketing/iklan, infaq/sedekah, kendaraan, mesin cetak, jasa ongkir/bongkar barang, gaji borongan, uang jalan luar kota, bangunan, admin bank, dan lainnya. Pembelian alat produksi juga dicatat sebagai kategori tambahan pada menu dan ledger yang sama, bukan halaman atau ledger baru. Kategori gaji dan marketing/iklan berbeda, sehingga transaksi tercatat satu kali. Riwayat dan jumlah per kategori dapat difilter menurut periode. **Laporan Omset** menampilkan total pengeluaran yang dicatat dan nilai setelah pengeluaran untuk periode yang sama; pembelian alat produksi juga masuk dalam total tersebut. Angka ini bukan laba bersih karena biaya return belum dihitung. Migrasi `0063` menambahkan tabel serta RPC untuk akun aktif; daftar kategori pada migrasi lokal belum diterapkan ke Supabase produksi.

**Pembaruan 4 Desember 2026: gaji karyawan Bulanan kini dihitung dari absensi.** Uraian kategori di atas masih berlaku, tetapi sisi gaji sudah lebih lengkap. Menu **Absensi Karyawan** menyimpan daftar karyawan (**Bulanan** atau **Borongan**, `0066`), kehadiran harian dengan status hadir, tanpa upah, izin dibayar, atau tidak dijadwalkan (keterangan wajib bila tidak masuk), dan lembur dengan tarif per jam per karyawan (`0065`, `0067`, `0068`). Gaji karyawan Bulanan dicatat dari **Biaya Operasional** dengan memilih karyawan dan periode, bukan diketik nominalnya. Jumlah hari absensi pada periode harus sama dengan hari kerja terjadwal. Potongan = gaji bulanan ÷ hari kerja terjadwal × hari tanpa upah, lalu gaji dibayar = gaji bulanan − potongan + lembur. Izin dibayar tidak dipotong, dan gaji untuk nama dan periode yang sama tidak bisa dicatat dua kali. Karyawan Borongan tidak memakai absensi; bayarannya dicatat di kategori gaji borongan. Biaya yang mencakup masa pemakaian (listrik, internet) bisa diberi tanggal awal dan akhir untuk rata-rata harian = nominal ÷ jumlah hari kalender (`0064`); satu pembayaran tetap satu catatan. Status penerapan `0064` sampai `0068` ke Supabase produksi belum diverifikasi.

Laba bersih belum tersedia. Aplikasi belum mencatat seluruh biaya usaha di luar HPP. Pengeluaran packing manual dan rugi tertentu memang tercatat, tetapi itu bukan daftar lengkap semua biaya; menguranginya saja akan menghasilkan laba bersih yang keliru. Packing yang sudah masuk dalam HPP kiriman juga tidak boleh dikurangi untuk kedua kalinya.

### Cara menggunakan poin 23

1. Buka **Biaya Operasional**, pilih tanggal dan kategori, lalu isi nominal. Untuk **Gaji karyawan**, masukkan nama karyawan; untuk **Lainnya** dan **Pembelian alat produksi**, isi keterangannya.
2. Pada **Rincian biaya operasional**, pilih **7 hari terakhir**, **Bulan ini**, atau **Rentang sendiri** untuk memeriksa total per kategori serta setiap transaksi.
3. Buka **Laporan Omset** dan pilih periode yang sama. Periksa **Omset**, **HPP barang**, **HPP packing**, **Laba kotor**, dan **Biaya operasional**.
4. Gaji, marketing/iklan, dan pembelian alat dicatat sebagai kategori berbeda di ledger yang sama, masing-masing satu kali. HPP packing tetap dicatat di Pengeluaran Packing dan tidak dihitung dua kali.
5. **Setelah biaya tercatat** bukan laba bersih; potongan dan rugi return belum dihitung, dan hanya transaksi yang sudah dicatat yang masuk ke laporan.
6. **Laba bersih** belum tersedia.

**Gaji karyawan Bulanan dari absensi**

1. Buka **Absensi Karyawan**. Tekan **Tambah Baris** untuk memasukkan beberapa nama, pilih **Bulanan** atau **Borongan**. Untuk karyawan Bulanan, isi gaji, hari kerja sesuai jadwal sebulan, dan tarif lembur per jam.
2. Pada **Absensi Harian**, pilih tanggal dan **Masuk Kerja**. Cari nama dengan minimal dua huruf, lalu tekan Enter atau Space untuk menambahkannya. Buka **Tidak Masuk** untuk memeriksa sisa karyawan, pilih status, dan isi keterangan untuk setiap orang. Isi jam lembur bila ada.
3. Buka **Biaya Operasional**, cari karyawan Bulanan (minimal dua huruf), lalu pilih nama dan periode gaji. Jumlah hari kerja pada periode harus cocok dengan absensi.
4. Simpan gaji satu kali. Nilainya langsung tercatat sebagai biaya usaha, dan rincian lembur per tanggal bisa dibuka dari riwayat. Jangan memasukkan gaji yang sama lagi.

## 24. Laporan omset bisa dicetak

**Kata klien.** "Laporan omset bisa dicetak untuk arsip per bulan, untuk laporan per bulan."

**Maksudnya.** Tombol cetak di laporan omset supaya hasilnya bisa diarsipkan per bulan.

**Analogi.** Seperti laporan bulanan yang dicetak dan disimpan di map untuk pemilik atau pajak.

**Status.** Tersedia di kode/demo. Di **Laporan Omset**, tombol **Cetak laporan** membuka dialog cetak perangkat. Hasil cetak menampilkan periode yang sedang dipilih, ringkasan omset, HPP, biaya operasional, dan nilai setelah biaya tercatat. Gaji, iklan, dan pembelian alat produksi masuk jika dicatat pada periode itu; potongan/rugi return belum dihitung. Nilai ini bukan laba bersih. Navigasi, pengaturan periode, dan kontrol urut tabel tidak ikut dicetak. Tombol tidak mengganti atau mengubah rentang tanggal.

### Cara menggunakan poin 24

1. Buka **Laporan Omset**.
2. Pilih **Bulan ini** untuk laporan bulan berjalan. Untuk bulan lain, pilih **Rentang sendiri**, lalu masukkan tanggal awal dan akhir bulan.
3. Pastikan periode yang tercetak di bagian atas laporan sudah benar. Periksa omset, HPP barang, HPP packing, biaya operasional, dan nilai setelah biaya tercatat. Nilai ini bukan laba bersih karena potongan/rugi return belum dihitung.
4. Tekan **Cetak laporan**. Di dialog perangkat, pilih printer atau **Simpan sebagai PDF** untuk arsip digital.

### Cara menggunakan menu Tutorial 24 poin

1. Buka menu **Tutorial 24 Poin**.
2. Pilih nomor poin untuk melihat langkah dan status fiturnya.
3. Jika tombol **Buka ...** tersedia, tekan untuk pindah ke menu yang berkaitan. Tutorial tidak menyimpan, mengubah, atau menghapus data.
4. Jika statusnya **Sebagian tersedia**, **Perlu diskusi**, atau **Belum tersedia**, baca catatan batasnya. Tutorial tidak menampilkan tombol mencoba fitur yang belum dibuat.

## Ringkasan status

| Nomor | Inti singkat | Status |
|-------|--------------|--------|
| 13 | Pengeluaran Packing plus laporan | Selesai, catatan manual dan laporan periode |
| 14 | Daftar kirim ala nota plus cetak | Selesai di kode/demo dan produksi |
| 15 | Info sisa stok saat input keluar | Selesai di kode/demo, tanpa migrasi baru |
| 16 | Pengingat stok kurang | Selesai di kode/demo, migrasi `0054` dan `0055` sudah diterapkan ke produksi |
| 17 | Posisi menu return | Pertanyaan klien, perlu diskusi |
| 18 | Return dipecah beberapa tindakan | Selesai di kode/demo |
| 19 | Return masuk stok jadi/setengah jadi, plus Return Urai | Selesai di kode/demo (utuh dan Return Urai); kiriman lama tanpa snapshot hanya bisa utuh; status di produksi belum diverifikasi |
| 20 | Rijek dari semua jenis barang | Selesai di kode/demo, migrasi belum diterapkan ke produksi |
| 21 | Laporan gabungan plus ekspor Excel | Selesai di kode/demo, CSV untuk Excel |
| 22 | Tombol refresh | Selesai di kode, memakai konfirmasi sebelum memuat ulang |
| 23 | HPP dan laba dipisah | Sebagian tersedia di kode/demo; laba bersih belum bisa dihitung; gaji kini dari absensi (`0065` sampai `0068`), status di produksi belum diverifikasi |
| 24 | Cetak laporan omset | Tersedia di kode/demo, mengikuti periode yang dipilih |

Dokumen ini adalah tafsiran saya atas tulisan klien, bukan keputusan akhir. Bagian yang bertanda perlu keputusan sebaiknya dibahas dulu dengan klien sebelum dikerjakan.
