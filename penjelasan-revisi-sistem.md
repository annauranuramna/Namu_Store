# Penjelasan Revisi Sistem

Dokumen ini menjelaskan 24 poin revisi dari klien di berkas `system tambahan.docx` dengan bahasa sederhana dan analogi sehari-hari. Tujuannya supaya poin-poin itu mudah dipahami, dipelajari, dan jadi bahan diskusi sebelum dikerjakan.

Catatan penomoran: di dokumen asli poin pertama tidak diberi nomor, lalu sisanya diberi nomor 2 sampai 24. Di sini semua poin saya nomori urut 1 sampai 24. Status di bawah dicek ke kode dan database per 25 November 2026: poin 1–12 sudah ada; poin 15, 18, dan 23 baru sebagian; sisanya belum atau masih menunggu keputusan klien. Jadi dokumen ini bisa langsung dipakai saat bicara dengan klien.

Setiap poin punya empat bagian: Kata klien, Maksudnya, Analogi, dan Status. Bagian Status bisa juga berisi pertanyaan diskusi.

## 1. Hitungan bahan per kemasan

**Kata klien.** "Daftar bahan harus dihitung per kemasan. Tujuannya beberapa produk atau jumlah. Contoh: 150 pcs, 100 pcs, 50 pcs, 40 pcs, dan seterusnya."

**Maksudnya.** Satu bahan bisa datang dalam beberapa ukuran kemasan, misalnya isi 150, 100, atau 50 pcs. Aplikasi harus mencatat bahan per kemasan dan bisa menghitung pecahan pemakaiannya dengan benar.

**Analogi.** Seperti membeli kue kaleng. Satu kaleng isi 150 keping, tapi satu pesanan cuma butuh 30 keping. Aplikasi mencatat kalengnya utuh, lalu memotong pemakaian sesuai keperluan tanpa salah hitung.

**Status.** Sudah ada. Tiap barang di Input Bahan Barang dan Input Bahan Packing punya kolom **Cara pakai** dengan pilihan *Dihitung per produk* atau *Dihitung per kemasan*, ditambah **Isi per satuan**, mis. 1 dus = 150 pcs. Kalau satu bahan punya ukuran lain, isi di **Potongan lain (kalau ada)**, mis. 1 triplek juga jadi 5 bagian. Saat menyusun komposisi di menu Produksi, ukuran yang dipakai tinggal dipilih. Satu bahan boleh punya beberapa ukuran sekaligus.

## 2. Kolom pencarian bahan

**Kata klien.** "Di daftar bahan harus ada kolom untuk pencarian bahan, untuk mempermudah."

**Maksudnya.** Ada kotak pencarian di daftar bahan. Ketik nama atau kode barang, daftar langsung menyaring sendiri.

**Analogi.** Seperti mencari chat di WhatsApp. Ketik beberapa huruf, yang cocok langsung muncul.

**Status.** Sudah ada. Kotak **Cari bahan** ada di atas daftar Input Bahan Barang, dan **Cari bahan packing** di Input Bahan Packing. Pencarian mulai menyaring setelah dua huruf dan mencocokkan nama atau kode; sebelum itu daftar tampil utuh. Total aset di bawah tabel ikut daftar yang sedang tampil.

## 3. Riwayat bahan dipindah atau disembunyikan

**Kata klien.** "Tampilan daftar bahan jangan ada riwayat di bahan tersebut, tapi harus ada di lain tempat. Atau bisa disembunyikan kalau mau di nama barang tersebut."

**Maksudnya.** Daftar bahan tetap ringkas. Riwayat mutasi bahan jangan menumpuk di baris daftar. Pindahkan ke tempat sendiri, atau jadikan lipatan yang terbuka hanya saat dibutuhkan.

**Analogi.** Seperti lemari pajangan dan gudang. Barang yang sering dilihat ada di depan, arsip riwayat disimpan di belakang dan dibuka hanya saat perlu.

**Status.** Sudah ada. Tabel daftar bahan hanya memuat kategori, kode, nama, harga, kuantitas, nilai, satuan, cara pakai, dan isi per satuan. Tidak ada riwayat mutasi yang menumpuk di baris daftar. Kalau satu bahan punya lebih dari satu kedatangan, barisnya bisa diklik untuk membuka sisa per kedatangan, dan lapisan yang sudah habis tidak ditampilkan. Riwayat harian barang jadi dan ½ jadi ada di Produksi → Stok barang; return dan rejeck punya menu sendiri.

## 4. Urut abjad kategori lalu nama barang

**Kata klien.** "Semua daftar kategorinya harus sesuai abjad, dan nama barang harus sesuai abjad. Jadi yang sesuai abjad kategori terlebih dahulu, baru nama barang."

**Maksudnya.** Daftar bisa diurutkan A sampai Z, termasuk kategori dulu lalu nama barang di dalam kategori itu.

**Analogi.** Seperti daftar isi kamus. Huruf pertama dulu, baru huruf kedua.

**Status.** Sudah ada. Setiap tabel diurutkan dari judul kolomnya sendiri: tekan sekali untuk urut naik, tekan lagi untuk membalik arah, dan tombol **No.** mengembalikan urutan awal. Daftar bahan dibuka dengan urutan nama A-Z; tekan judul **Kategori** untuk urut kategori A-Z lalu nama barang di dalam kategori itu. Judul kolom lain, mis. kode, harga, kuantitas, atau nilai, juga bisa dipakai mengurutkan tabelnya masing-masing.

## 5. Satu jenis barang cukup satu entri

**Kata klien.** "Satu jenis barang harus satu meskipun beda tempat. Contoh: di daftar bahan ada Kardus Indorama, di daftar packing tidak perlu ada Kardus Indorama lagi meskipun butuh Indorama-nya. Ini harusnya cukup satu produk saja meskipun fungsi barangnya berbeda."

**Maksudnya.** Satu jenis barang didaftarkan sekali saja, tidak dobel di daftar bahan dan daftar packing. Fungsinya boleh berbeda, entrinya satu.

**Analogi.** Seperti satu orang satu KTP. Orang yang sama bisa jadi guru di sekolah dan pelatih di lapangan, tapi kartu identitasnya cuma satu.

**Status.** Sudah ada, lewat centang penggunaan. Barang didaftarkan sekali di Input Bahan Barang, lalu di formnya dicentang mau dipakai di mana: **Proses Barang 1**, **Proses Barang 2**, **Proses Barang 3**, atau **Template Packing**. Jadi kardus yang dipakai sebagai bahan sekaligus packing cukup satu entri dengan dua centang, tidak perlu didaftarkan ulang di Input Bahan Packing. Input Bahan Packing tetap ada untuk barang yang sejak awal hanya dipakai sebagai packing dan dihitung per paket, mis. dus atau lakban.

## 6. Total nominal rupiah di tiap daftar

**Kata klien.** "Harus ada total nominal rupiah daftar bahan, daftar alat packing, dan stok barang, untuk mengetahui jumlah aset bahan atau barang jadi pada saat ini."

**Maksudnya.** Di bawah setiap daftar tampilkan total nilai uangnya, yaitu jumlah stok dikali harga. Bukan cuma jumlah potong, tapi nilai asetnya.

**Analogi.** Seperti struk belanja. Di baris paling bawah ada total yang harus dibayar. Di aplikasi ini total itu berarti nilai aset yang tersimpan di gudang hari ini.

**Status.** Sudah ada. Total nilai rupiah ada di kaki tabel: **Total aset bahan** di Input Bahan Barang dan **Total aset packing** di Input Bahan Packing. Di Produksi → Stok barang ada **Total nilai** dengan pilihan dasar **modal** (HPP) atau **jual**. Bahan dan packing dihitung dari harga yang berlaku dikali sisa; barang jadi dan ½ jadi dari HPP atau harga jual dikali stok. Semua total mengikuti daftar yang sedang tampil, jadi ikut menyaring saat kotak cari dipakai.

## 7. Laporan pembelian per periode

**Kata klien.** "Harus ada laporan pembelian barang per periode, per hari, per minggu, per bulan, jumlah barang dan nominal rupiahnya."

**Maksudnya.** Laporan barang masuk atau pembelian dengan pilihan rentang harian, mingguan, bulanan. Isinya jumlah barang dan total rupiah.

**Analogi.** Seperti buku kas pengeluaran belanja. Akhir minggu atau akhir bulan kamu tahu persis belanja bahan berapa, tanpa menjumlah manual.

**Status.** Sudah ada. Menu **Laporan Pembelian**. Rentangnya **7 hari terakhir**, **Bulan ini**, atau **Rentang sendiri**; kelompoknya **Per hari**, **Per minggu** (mulai Senin), atau **Per bulan**. Tiap baris memuat jenis, kategori, jumlah, dan nominal, ditambah kartu **Total pembelian**. Nominal memakai harga beli saat barang masuk, jadi laporan lama tidak bergeser ketika harga naik. Batasnya: laporan ini baru mencakup bahan dan packing, pembelian barang jadi belum masuk.

## 8. Template barang setengah jadi

**Kata klien.** "Harus ada template barang setengah jadi."

**Maksudnya.** Ada jenis barang antara, yaitu barang setengah jadi. Barang ini punya resep sendiri seperti produk, dan hasilnya bisa dipakai sebagai bahan di resep lain.

**Analogi.** Seperti adonan dasar kue. Adonan bukan tepung mentah, tapi juga belum kue jadi. Sekali bikin adonan, bisa dipakai untuk banyak jenis kue.

**Status.** Sudah ada, tiga tingkat. Tab **Proses Barang 1** membuat ½ jadi, **Proses Barang 2** mengolahnya menjadi ½ jadi 2, **Proses Barang 3** menjadi ½ jadi 3, lalu **Template Barang** menyelesaikannya jadi barang jadi. Tiap tingkat punya komposisi sendiri dan HPP berlapis, sedangkan stok ½ jadi dihitung dari produksi dikurangi kiriman dan pemakaian. ½ jadi wajib lewat tingkat berikutnya sebelum jadi produk; sistem menolak kalau tingkatnya dilewati.

## 9. Input barang sekaligus ala nota

**Kata klien.** "Catatan produksi input barang atau bahan harus sekalian, jangan satu-satu. Kalau bisa langsung oleh format Microsoft Excel. Contoh: hari ini datang stiker BCA 10, BRI 10, BNI 10, di input barang dibuat satu nota. Barang masuk bahan, barang masuk packing, barang masuk barang jadi. Tanggal, nama barang, jumlah, harga, dan seterusnya, lalu langsung simpan."

**Maksudnya.** Satu form bisa diisi lebih dari satu barang sekaligus, lalu disimpan sekali. Tidak perlu menyimpan satu barang per form.

**Analogi.** Seperti daftar belanja. Satu lembar berisi beberapa barang, bukan satu lembar untuk tiap barang.

**Status.** Sudah ada di empat menu input barang.

- **Produksi → Catat produksi:** tombol **Tambah baris** membuat satu baris untuk tiap produk, lalu semuanya disimpan sekali tekan. Validasi dan pesan galatnya menyebut nomor barisnya.
- **Input Barang Jadi:** tombol **Tambah baris** menambah baris barang yang tetap bisa diperbaiki sebelum disimpan. Tombol Simpan berubah jadi **Simpan N barang** dan menulis semua baris dalam satu transaksi. Nama dan varian yang sama menambah stok barang itu, dan baris yang masih kosong dilewati.
- **Input Bahan Barang dan Input Bahan Packing:** tombol **Tambah baris** menyiapkan barang satu per satu ke daftar **Menunggu disimpan** di bawah form. Kategori, satuan, cara pakai, dan penggunaan yang sudah dipilih ikut terbawa ke baris berikutnya, sedangkan nama, kode, harga, dan kuantitas dikosongkan. Tombol Simpan menulis semua baris sekaligus dan berubah jadi **Simpan N barang**.

Satu hal yang perlu diketahui: tiap baris tetap tersimpan sebagai catatan sendiri. Tiga barang dalam satu kali simpan tampil sebagai tiga entri di daftar, dan di Catat produksi juga tiga entri di Riwayat produksi. Kalau satu baris ditolak penyimpanan, barang yang sudah masuk tetap tercatat dan baris yang belum tersimpan tetap ada di daftar menunggu supaya bisa diperbaiki lalu disimpan lagi.

**Masih satu per satu:** **Tambah stok** (barang datang untuk barang yang sudah terdaftar) tetap menambah satu barang per simpan.

## 10. Tambah stok barang jadi tanpa produksi

**Kata klien.** "Harus bisa menambahkan barang baru di stok barang tanpa harus catat produksi."

**Maksudnya.** Ada dua sumber stok barang jadi. Yang pertama barang yang dibuat sendiri lewat produksi, misalnya celengan dari bahan sampai jadi. Yang kedua barang jadi yang dibeli dari produsen lain, misalnya seragam sekolah, topi, dan dasi. Barang yang dibeli itu tidak melewati produksi, jadi harus bisa masuk stok lewat catatan pembelian saja.

**Analogi.** Seperti toko yang kadang kulakan barang jadi dari tempat lain lalu dijual lagi. Barang masuk tanpa harus bikin sendiri.

**Status.** Sudah ada. Menu **Daftar Bahan → Input Barang Jadi** mencatat barang jadi yang dibeli: nama barang, varian, satuan, jumlah masuk, harga beli (HPP), harga jual, dan tanggal pembelian. Tombol **Tambah barang** memuat beberapa barang dalam satu kali simpan, dan nama atau varian yang sama menambah stok barang itu. Di atas daftar ada ringkasan modal stok, nilai jual stok, dan perkiraan untung; tombol **Lihat riwayat** membuka daftar pembelian per tanggal beserta HPP dan totalnya. Barang yang sudah ada bisa diperbaiki lewat tombol **Ubah**.

Stok barang ini hanya bertambah dari pembelian, tanpa catatan produksi, dan barangnya tidak punya komposisi. Barang jadi beli bisa dipakai sebagai komponen di **Proses Barang 2**, **Proses Barang 3**, dan **Template Barang**, tetapi tidak di **Proses Barang 1**; barangnya juga bisa dikirim lewat **Data Pengiriman** seperti barang jadi lain. Di **Produksi → Stok barang**, barang ini punya tabel sendiri, **Stok barang jadi dibeli**, terpisah dari tabel hasil produksi. Yang belum ada: pembelian barang jadi belum ikut dihitung di **Laporan Pembelian**.

## 11. Komposisi boleh dari mana saja

**Kata klien.** "Harus bisa menambahkan komposisi produk dari mana saja. Contoh: dari bahan bisa, dari bahan setengah jadi bisa, dari bahan packing bisa, dari stok barang bisa."

**Maksudnya.** Saat menyusun resep, barang yang boleh masuk mengikuti tingkatnya:

- **Proses Barang 1:** bahan dan bahan packing saja.
- **Proses Barang 2:** bahan, bahan packing, dan hasil Proses Barang 1.
- **Proses Barang 3:** bahan, bahan packing, hasil Proses Barang 2, dan barang jadi yang dibeli. Tingkat ini dibuat lentur karena dipakai untuk menyusun bundel.
- **Template Barang:** bahan, bahan packing (sejak migrasi `0040`), hasil Proses Barang 3, dan barang jadi yang dibeli.

**Analogi.** Seperti dapur yang boleh memakai bahan mentah, lauk setengah matang, atau lauk yang sudah matang, asal tidak ada bahan yang masuk dua kali ke dirinya sendiri.

**Status.** Sudah ada. Setiap tingkat punya daftar sumber sendiri: Proses Barang 1 memakai bahan dan packing, Proses Barang 2 menambah hasil Proses Barang 1, Proses Barang 3 menambah hasil Proses Barang 2, dan Template Barang memakai hasil Proses Barang 3. Barang jadi yang dibeli boleh dipakai mulai Proses Barang 2 sampai Template Barang karena rantainya berhenti di situ. Sejak migrasi `0040`, Template Barang juga boleh memakai bahan dan bahan packing langsung, sehingga satu resep bisa berisi bahan mentah sekaligus hasil Proses Barang 3.

Rantainya tetap satu arah. Tingkat yang lebih tinggi tidak boleh dipakai di tingkat yang lebih rendah, dan barang jadi hasil produksi sendiri adalah hasil akhir, bukan komponen. Aturan ini ditegakkan trigger database, bukan hanya di layar, supaya komposisi tidak pernah melingkar dan HPP bertingkat tetap bisa dihitung.

## 12. Penyesuaian stok untuk stock opname

**Kata klien.** "Harus bisa kurangi atau tambah stok barang jadi atau barang setengah jadi, kebutuhan S.O. Dan nominal plus minus S.O harus ada nominal rupiahnya. Contoh: hari ini ada SO dan barang lebih 2, di stok barang di-update, dan nominal rupiah SO hari ini plus 20.000, atau sebaliknya jadi nominal SO hari ini minus 20.000."

**Maksudnya.** Penyesuaian stok manual untuk stock opname. Selisih antara catatan dan kenyataan bisa ditambah atau dikurang, dan selisih itu tercatat nilainya dalam rupiah per hari.

**Analogi.** Seperti hitung fisik kas di akhir hari. Kalau uang di laci lebih banyak dari catatan, ada selisih lebih. Kalau kurang, ada selisih kurang. Keduanya dicatat dan dihitung nilainya.

**Status.** Sudah ada. Form **Penyesuaian stok** di Produksi → Stok barang: pilih barang jadi atau ½ jadi, isi jumlah (positif menambah, negatif mengurangi) dan harga per satuan. Nominal SO = jumlah × harga, tersimpan per tanggal, dan stok langsung menyesuaikan tanpa menimpa catatan lama. Riwayat SO punya pilihan periode dan total nominal, serta tombol **Ubah** dan **Hapus** untuk SO yang salah input. SO ikut dihitung saat cek stok kirim dan pemakaian barang ½ jadi, ikut tampil di **Barang Keluar**, dan ikut tercadang otomatis. Batasnya: satu form untuk satu barang; SO banyak barang sekaligus belum ada.

## 13. Pengeluaran alat packing menggantikan template paket

**Kata klien.** "Template paket harus diganti dengan pengeluaran alat packing, dan ada laporan pengeluaran alat packing per periode dengan nominal rupiahnya. Karena sistem yang sekarang implementasi lapangan bakal susah dijalankan."

**Maksudnya.** Klien merasa hitungan template paket ribet dipakai sehari-hari. Maunya pemakaian alat packing dicatat langsung sebagai pengeluaran, dan ada laporannya per periode dengan nilai rupiah.

**Analogi.** Seperti catatan belanja dapur harian. Daripada memperkirakan pemakaian dari resep, catat saja yang benar-benar dipakai hari ini.

**Status.** Belum ada. Pertanyaan diskusi: template paket dibuang total, atau tetap ada tapi berdampingan dengan catatan manual?

## 14. Daftar kirim ala nota yang bisa dicetak

**Kata klien.** "Daftar kirim diubah dengan secara langsung barang yang hari ini keluar dengan cara seperti nota atau faktur. Atau dibuat seperti contoh nomor 5, dan nota bisa dicetak."

**Maksudnya.** Input barang keluar harian dalam satu form gaya nota, dan notanya bisa dicetak sebagai faktur.

**Analogi.** Seperti faktur toko bangunan. Satu lembar berisi banyak barang yang keluar hari itu, bisa dicetak dan diberikan ke pembeli.

**Status.** Sebagian ada. Form kirim sudah mencatat barang per hari, tapi belum berbentuk nota dan belum bisa dicetak.

## 15. Info sisa stok saat input barang keluar

**Kata klien.** "Penambahan informasi sisa stok ketika input barang keluar. Contohnya seperti di menu Produksi, Template Barang, Membuat Komposisi. Jadi ketika pemilihan bahan ada informasi sisa stok barang."

**Maksudnya.** Saat memilih barang di form keluar atau kirim, tampilkan sisa stoknya. Jangan sampai menjanjikan barang yang tidak ada.

**Analogi.** Seperti label sisa di rak toko. Sebelum mengambil, kamu lihat dulu masih ada berapa.

**Status.** Sebagian ada. Polanya sudah dipakai di pembuat komposisi (sisa bahan tampil saat dipilih), tinggal ditiru di form kirim. Yang sudah berjalan: kiriman yang melebihi sisa stok sekarang ditolak dengan pesan (migrasi `0041`), jadi stok tidak bisa jadi minus. Yang belum: sisa stok belum tampil di daftar pilihan produk saat mengisi kiriman.

## 16. Pengingat stok kurang

**Kata klien.** "Harus ada pengingat di kala stok kurang, baik stok bahan, bahan packing, barang setengah jadi, stok barang."

**Maksudnya.** Aplikasi memberi peringatan saat stok di bawah batas minimal, untuk semua jenis barang.

**Analogi.** Seperti lampu indikator bensin di motor. Begitu mendekati habis, lampu menyala dan kamu tahu saatnya isi.

**Status.** Belum ada. Perlu ditambah batas minimal per barang sebagai patokan.

## 17. Return barang di menu mana

**Kata klien.** "Perbaiki return barangnya ke menu apa?"

**Maksudnya.** Ini pertanyaan klien, bukan permintaan fitur. Klien bingung return sebaiknya jadi menu sendiri atau digabung ke tempat lain.

**Analogi.** Seperti memilih loket di kantor. Return itu loket sendiri, atau antre di loket kiriman?

**Status.** Perlu diskusi. Sekarang return adalah menu sendiri.

## 18. Return dibagi ke beberapa tindakan

**Kata klien.** "Return tidak ada pilihan pembagian tindakan. Misal 10 kunci, yang dibuang 2, yang masuk stok 8."

**Maksudnya.** Satu barang return bisa dipecah jumlahnya ke beberapa tindakan. Sebagian dibuang, sebagian masuk stok, sebagian diperbaiki.

**Analogi.** Seperti memilah cucian kotor. Dari sepuluh baju, dua sobek dibuang, delapan masih bagus dilipat masuk lemari.

**Status.** Sebagian ada. Tiap bahan hasil return sekarang punya pilihan tindakan sendiri: **simpan stok**, **buang**, atau **perbaiki**. Yang dibuang otomatis tercatat di Data Rejeck Bahan beserta nilai ruginya. Yang belum: satu bahan belum bisa dipecah jumlahnya ke beberapa tindakan dalam satu catatan. Untuk kasus 10 barang dengan 2 dibuang dan 8 masuk stok, catat sebagai dua kali return.

## 19. Return masuk ke stok jadi atau setengah jadi

**Kata klien.** "Barang return harus bisa barangnya masuk ke proses setengah jadi atau stok barang."

**Maksudnya.** Hasil return tidak hanya balik ke bahan, tapi bisa masuk stok barang jadi atau diproses jadi barang setengah jadi.

**Analogi.** Seperti barang retur di toko elektronik. Yang masih bagus dijual lagi, yang rusak dibongkar dan bagiannya dipakai lagi.

**Status.** Belum ada. Barang setengah jadi sudah ada (poin 8), tetapi return masih mengembalikan **bahan**: tindakan *simpan stok* menambah stok bahan, *buang* masuk Data Rejeck Bahan, dan *perbaiki* menunggu perbaikan. Return belum bisa diarahkan ke stok barang jadi atau stok ½ jadi.

## 20. Rijek dari semua jenis barang

**Kata klien.** "Data rijek harus bisa dari mana saja. Misal rijek stok barang atau setengah jadi."

**Maksudnya.** Pencatatan barang rusak tidak hanya untuk bahan, tapi juga barang jadi dan barang setengah jadi.

**Analogi.** Seperti satu tempat sampah terpusat di rumah. Rusak apa pun, dari dapur atau dari gudang, dibuang dan dicatat di tempat yang sama.

**Status.** Belum ada. Sekarang rijek hanya untuk bahan.

## 21. Laporan gabungan dengan ekspor Excel

**Kata klien.** "Ada laporan All yang bisa ditarik data, format tarik data memakai Excel atau sejenisnya. Contoh kebutuhan laporan: jumlah bahan yang keluar beserta nominal rupiahnya, jumlah alat packing yang keluar atau dipakai beserta nominalnya, jumlah barang jadi yang keluar beserta nominalnya, jumlah nominal rupiah SO plus minus berapa, total rugi barang return, dan seterusnya."

**Maksudnya.** Satu laporan gabungan berisi semua angka penting, dan bisa diekspor ke Excel untuk dibawa ke pembukuan.

**Analogi.** Seperti laporan kas bulanan untuk akuntan. Semua pemasukan dan pengeluaran dalam satu berkas yang bisa dikirim.

**Status.** Belum ada. Aplikasi belum punya fitur ekspor sama sekali.

## 22. Tombol refresh

**Kata klien.** "Di aplikasi tambah menu refresh, menghindari aplikasi blank."

**Maksudnya.** Tombol muat ulang data agar layar tidak kosong saat ada gangguan.

**Analogi.** Seperti menekan F5 di browser saat halaman macet.

**Status.** Belum ada.

## 23. HPP dan laba dipisah di laporan omset

**Kata klien.** "Dashboard laporan omset, HPP barang dan bekas packing dipisah, laba bersih dan laba kotor dipisah."

**Maksudnya.** Di laporan omset, biaya pokok bahan dan biaya alat packing ditampilkan terpisah. Laba kotor dan laba bersih juga terpisah.

**Analogi.** Seperti laporan keuangan toko. Modal beli barang dan modal beli perlengkapan dipisah, supaya terlihat untung sebenarnya setelah semua biaya.

**Status.** Sebagian ada. Laporan omset sudah ada, tapi belum memisah seperti ini. Pertanyaan diskusi: laba kotor itu omset dikurangi HPP bahan saja, atau termasuk packing? Definisi ini perlu disepakati dulu.

## 24. Laporan omset bisa dicetak

**Kata klien.** "Laporan omset bisa dicetak untuk arsip per bulan, untuk laporan per bulan."

**Maksudnya.** Tombol cetak di laporan omset supaya hasilnya bisa diarsipkan per bulan.

**Analogi.** Seperti laporan bulanan yang dicetak dan disimpan di map untuk pemilik atau pajak.

**Status.** Belum ada. Aplikasi belum punya fitur cetak.

## Ringkasan status

| Nomor | Inti singkat | Status |
|-------|--------------|--------|
| 1 | Hitungan bahan per kemasan | Sudah ada, ukuran bisa lebih dari satu |
| 2 | Kolom pencarian bahan | Sudah ada, bahan dan packing |
| 3 | Riwayat dipindah atau disembunyikan | Sudah ada, rincian kedatangan terlipat |
| 4 | Urut abjad kategori lalu nama | Sudah ada, kategori lewat klik judul |
| 5 | Satu barang cukup satu entri | Sudah ada, lewat centang penggunaan |
| 6 | Total nilai aset di tiap daftar | Sudah ada, bahan, packing, stok barang |
| 7 | Laporan pembelian per periode | Sudah ada, bahan dan packing |
| 8 | Template barang setengah jadi | Sudah ada, tiga tingkat |
| 9 | Input banyak barang sekaligus | Sudah ada, empat menu input barang |
| 10 | Tambah stok barang jadi langsung | Sudah ada, lewat Input Barang Jadi |
| 11 | Komposisi dari mana saja | Sudah ada, tiap tingkat punya sumber sendiri |
| 12 | Stock opname dengan nilai rupiah | Sudah ada, SO plus/minus, riwayat, ubah/hapus |
| 13 | Pengeluaran alat packing plus laporan | Belum ada, perlu keputusan |
| 14 | Daftar kirim ala nota plus cetak | Sebagian ada |
| 15 | Info sisa stok saat input keluar | Sebagian ada |
| 16 | Pengingat stok kurang | Belum ada |
| 17 | Posisi menu return | Pertanyaan klien, perlu diskusi |
| 18 | Return dipecah beberapa tindakan | Sebagian, tindakan per bahan sudah ada |
| 19 | Return masuk stok jadi atau setengah jadi | Belum ada |
| 20 | Rijek dari semua jenis barang | Belum ada |
| 21 | Laporan gabungan plus ekspor Excel | Belum ada |
| 22 | Tombol refresh | Belum ada |
| 23 | HPP dan laba dipisah | Sebagian ada, perlu definisi |
| 24 | Cetak laporan omset | Belum ada |

Dokumen ini adalah tafsiran saya atas tulisan klien, bukan keputusan akhir. Bagian yang bertanda perlu keputusan sebaiknya dibahas dulu dengan klien sebelum dikerjakan.
