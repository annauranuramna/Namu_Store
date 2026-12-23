import type { Tab } from './tab'

export type PoinTutorial = {
  nomor: number
  judul: string
  status:
    | 'Tersedia'
    | 'Aktif di aplikasi utama'
    | 'Perlu diskusi'
    | 'Tersedia di kode/demo'
    | 'Tersedia di kode'
    | 'Sebagian tersedia'
    | 'Belum tersedia'
  langkah: string[]
  tujuan?: { tab: Tab; label: string }
  catatan?: string
}

export const PANDUAN: readonly PoinTutorial[] = [
  {
    nomor: 1,
    judul: 'Menghitung bahan per kemasan',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan → Input Bahan Barang. Pilih kategori, isi nama bahan, harga (Rp), kuantitas, dan satuannya.',
      'Pada Cara pakai, biarkan Dihitung per produk untuk bahan yang dipakai utuh, mis. stiker atau baud. Pilih Dihitung per kemasan untuk bahan yang dipakai sedikit-sedikit, mis. lem, resin, atau tinta.',
      'Kalau memilih per kemasan, isi kolom 1 [satuan] untuk berapa produk. Contoh: 1 kg resin cukup untuk 150 produk. Lalu tekan Simpan.',
      'Kalau satu kemasan juga dipotong jadi ukuran lain, isi Potongan lain (kalau ada) lewat Tambah potongan lain. Contoh: 1 lembar triplek juga bisa dipakai untuk 5 produk. Nanti di Produksi tinggal pilih ukuran yang dipakai.',
      'Saat menyusun komposisi di Produksi, pilih ukuran kebutuhan bahan yang sesuai.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 2,
    judul: 'Mencari bahan',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan dan pilih Input Bahan Barang.',
      'Ketik sedikitnya dua huruf pada Cari bahan, dan daftar di bawahnya langsung menyaring. Untuk packing, pilih Input Bahan Packing dan gunakan Cari bahan packing, karena stoknya terpisah.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 3,
    judul: 'Melihat riwayat stok bahan',
    status: 'Tersedia',
    langkah: [
      'Pada daftar bahan, buka baris barang yang memiliki lebih dari satu harga.',
      'Periksa tanggal masuk, jumlah awal, harga, dan sisa tiap lapisan.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 4,
    judul: 'Mengurutkan kategori dan nama barang',
    status: 'Tersedia',
    langkah: [
      'Buka Input Bahan Barang atau Input Bahan Packing.',
      'Klik judul kolom untuk mengubah urutan. Klik No. untuk kembali ke urutan awal.',
      'Ikon pensil di ujung baris membuka isian bahan itu untuk diubah. Ikon tempat sampah menghapusnya. Bahan yang sudah dipakai di komposisi, template packing, produksi, rejeck, atau return tidak bisa dihapus, dan pesannya menyebut alasan itu.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 5,
    judul: 'Memakai satu entri untuk beberapa fungsi',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan → Input Bahan Barang dan pilih lokasi pemakaian di bagian Penggunaan barang. Pilihannya: Proses Barang 1, Proses Barang 2, Proses Barang 3, dan Template Packing.',
      'Bahan baru mulai dengan semua centang kosong, jadi centang dulu lokasi yang memakainya. Tanpa centang, bahan itu tidak muncul saat menyusun komposisi.',
      'Gunakan entri bahan yang sama di komposisi produksi dan template packing jika stoknya harus menyatu.',
    ],
    catatan: 'Bahan yang dimasukkan terpisah di Input Bahan Packing memiliki saldo sendiri.',
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 6,
    judul: 'Melihat nilai persediaan',
    status: 'Tersedia',
    langkah: [
      'Lihat Total aset bahan atau Total aset packing pada Daftar Bahan.',
      'Untuk barang jadi dan setengah jadi, buka Produksi → Stok barang. Pilih Nilai modal atau Nilai jual.',
    ],
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },
  {
    nomor: 7,
    judul: 'Melihat laporan pembelian per periode',
    status: 'Tersedia',
    langkah: [
      'Buka Laporan Pembelian, lalu pilih 7 hari terakhir, Bulan ini, atau Rentang sendiri.',
      'Pilih Per hari, Per minggu, atau Per bulan, lalu periksa ringkasan dan tabel.',
    ],
    catatan: 'Laporan ini mencakup pembelian bahan dan packing. Pembelian barang jadi belum tersedia di sini.',
    tujuan: { tab: 'laporan-beli', label: 'Laporan Pembelian' },
  },
  {
    nomor: 8,
    judul: 'Membuat barang setengah jadi',
    status: 'Tersedia',
    langkah: [
      'Istilahnya dulu: bahan mentah diolah bertahap sampai jadi. Contoh celengan: bahan (kaleng, cat) → Proses Barang 1 menghasilkan badan celengan → Proses 2 menghasilkan badan bertutup → Proses 3 menghasilkan yang sudah dicat → Template Barang merakitnya jadi celengan siap kirim.',
      'Buka Produksi, lalu pilih tab Proses Barang 1, 2, atau 3. Berjenjang: Proses 1 dari bahan, Proses 2 dari hasil Proses 1, Proses 3 dari hasil Proses 2. Setiap tahap punya stok dan HPP sendiri.',
      'Isi nama barangnya, lalu susun komposisi dari panel yang tersedia. Periksa kotak Komposisi 1 produk, lalu simpan. Barangnya langsung masuk daftar di tab itu.',
      'Untuk merakit hasil Proses 3 menjadi barang siap kirim, buka tab Template Barang.',
      'Untuk menambah stok hasilnya, buka Catat produksi: pilih barang, isi tanggal, jumlah produk, dan harga jual 1 pcs, lalu simpan. HPP dihitung dari komposisi saat itu.',
    ],
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },
  {
    nomor: 9,
    judul: 'Mencatat beberapa barang masuk sekaligus',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, lalu pilih Input Bahan Barang, Input Bahan Packing, atau Input Barang Jadi.',
      'Isi satu barang. Tekan Tambah baris untuk menyiapkan barang berikutnya. Satu tanggal dipakai untuk semua baris, dan tombol simpan menyebut jumlahnya, mis. Simpan 3 barang.',
      'Kalau barangnya sudah terdaftar dan cuma stoknya bertambah, pakai Tambah stok di kepala halaman. Muncul bagian Barang datang: isi tanggal beli, cari barang dengan dua huruf nama atau kode, isi jumlah datang dan harga beli, lalu tekan Tambah stok.',
      'Cara itu membuat lapisan harga baru. Stok lama tetap di harga lamanya, dan pemakaian mengambil lapisan paling tua dulu.',
    ],
    catatan: 'Impor langsung dari Excel belum tersedia, jadi semua baris diketik manual, satu baris satu barang.',
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 10,
    judul: 'Menambah barang jadi beli tanpa produksi',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan → Input Barang Jadi.',
      'Isi tanggal beli, nama barang, varian (boleh kosong), jumlah, satuan, harga beli/HPP, dan harga jual. Stok minimum boleh dikosongkan. Tekan Simpan.',
      'Satu nota bisa memuat beberapa barang: isi satu barang, tekan Tambah baris, lalu simpan sekaligus. Nama dan varian yang sama menambah stok barang itu.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 11,
    judul: 'Memilih sumber komposisi produk',
    status: 'Tersedia',
    langkah: [
      'Buka Produksi dan pilih tingkat proses yang akan dibuat.',
      'Pilih komponen yang tersedia untuk tingkat itu, isi kebutuhannya, lalu periksa Komposisi 1 produk sebelum menyimpan.',
    ],
    catatan:
      'Pilihan komponen mengikuti tab: Proses 1 hanya bahan, Proses 2 memakai hasil Proses 1 atau barang jadi yang dibeli, Proses 3 memakai hasil Proses 2, dan Template Barang memakai hasil Proses 3 atau barang jadi yang dibeli.',
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },
  {
    nomor: 12,
    judul: 'Mencatat penyesuaian stok (SO)',
    status: 'Tersedia',
    langkah: [
      'Buka Produksi → Stok barang, pilih Barang jadi atau Barang setengah jadi, lalu isi bagian Penyesuaian stok (SO).',
      'Pilih barang, isi jumlah positif untuk menambah atau negatif untuk mengurangi, tanggal, dan catatan bila perlu. HPP tampil otomatis dari produksi atau return terakhir. SO tidak bisa disimpan jika HPP belum tersedia atau Rp0.',
      'Tekan Tambah baris untuk mencatat barang lain, lalu Catat SO. Periksa riwayat setelah tersimpan.',
    ],
    catatan: 'SO hanya untuk barang jadi dan setengah jadi. Jika belum ada riwayat HPP, SO tidak bisa disimpan; koreksi memakai HPP catatan awal.',
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },
  {
    nomor: 13,
    judul: 'Mencatat pengeluaran packing',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Buka Pengeluaran Packing. Kalau daftarnya masih kosong, tambahkan dulu bahannya di Daftar Bahan → Input Bahan Packing.',
      'Pada Catat packing terpakai, isi tanggal pemakaian dan catatan, lalu pilih bahan serta jumlah yang dipakai pada tiap baris. Tekan Tambah baris untuk bahan lain.',
      'Tekan Simpan pemakaian. Jika ada baris gagal, periksa pesan dan riwayat sebelum mencoba lagi.',
    ],
    catatan: 'Bahan yang sama harus digabung dalam satu baris. Jangan catat ulang packing yang sudah dipotong otomatis.',
    tujuan: { tab: 'packing-keluar', label: 'Pengeluaran Packing' },
  },
  {
    nomor: 14,
    judul: 'Mencatat kiriman dan mencetak faktur',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Buka Data Pengiriman, pilih tab Daftar Kirim, lalu tekan tanggal kirimnya di Tujuh hari terakhir atau isi Buka tanggal lain.',
      'Isi pembeli. Pada Produk, ketik dua huruf nama barang lalu pilih dari saran; sisa stoknya ikut tampil. Isi jumlah barang yang dikirim dan harga jual per barang.',
      'Template paket opsional: pilih kalau bahan packingnya perlu ikut terpotong, lalu isi jumlah paket.',
      'Tekan Simpan data kirim. Pada Rekap kirim, tekan Cetak faktur untuk melihat pratinjau dan mencetaknya.',
    ],
    catatan: 'Template paket opsional. Tanpa template, stok packing tidak dipotong.',
    tujuan: { tab: 'pengiriman', label: 'Data Pengiriman' },
  },
  {
    nomor: 15,
    judul: 'Melihat sisa stok saat input barang keluar',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Buka Data Pengiriman → Daftar Kirim dan ketik sedikitnya dua huruf pada Produk.',
      'Periksa Sisa stok pada saran produk sebelum memilih jumlah kiriman.',
    ],
    catatan: 'Sisa stok adalah informasi. Database tetap menolak kiriman yang melebihi stok.',
    tujuan: { tab: 'pengiriman', label: 'Data Pengiriman' },
  },
  {
    nomor: 16,
    judul: 'Mendapat pengingat stok kurang',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Atur Stok minimum pada Daftar Bahan untuk bahan dan packing, atau pada Produksi/Input Barang Jadi untuk barang.',
      'Buka Produksi → Stok barang dan periksa peringatan saat stok sama dengan atau kurang dari batas minimum.',
    ],
    catatan: 'Peringatan tidak memblokir transaksi. Aturan stok yang sudah ada tetap berlaku.',
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },
  {
    nomor: 17,
    judul: 'Menemukan menu untuk return',
    status: 'Tersedia',
    langkah: [
      'Untuk mencatat barang kembali, buka Data Return. Dari Data Pengiriman juga bisa: tekan ikon panah balik di baris kiriman yang diretur.',
      'Pilih kiriman, isi tanggal return dan jumlah barang return, lalu lanjutkan di Catat return.',
    ],
    catatan:
      'Return punya menu sendiri karena satu kiriman bisa diretur berkali-kali dan jumlahnya bisa sebagian. Sisa kiriman yang belum diretur terlihat saat memilih kiriman.',
    tujuan: { tab: 'return', label: 'Data Return' },
  },
  {
    nomor: 18,
    judul: 'Membagi barang return ke beberapa tindakan',
    status: 'Tersedia',
    langkah: [
      'Buka Data Return, pilih kiriman dan jumlah barang return.',
      'Untuk tiap barang, bagi jumlahnya ke Simpan stok, Perbaiki, atau Buang. Pastikan total pembagian sama dengan jumlah total.',
      'Tekan Simpan return dan periksa rincian tindakannya.',
    ],
    catatan: 'Alokasi tindakan return tersedia di demo dan aplikasi utama.',
    tujuan: { tab: 'return', label: 'Data Return' },
  },
  {
    nomor: 19,
    judul: 'Mengurai barang jadi saat return',
    status: 'Tersedia',
    langkah: [
      'Buka Data Return, pilih kiriman dan jumlah barang yang diretur. Jumlahnya tidak boleh melebihi sisa kiriman.',
      'Pilih Urai ½ jadi (Proses 3 → 2 → 1) bila barangnya cukup dicatat sebagai komponen ½ jadi, atau Urai sampai bahan bila bahannya juga harus ikut tercatat. Keduanya membuka tabel Detail Return Barang.',
      'Contoh sederhana: kirim 3 Celengan Kaleng, semuanya balik. Di baris Celengan Kaleng isi Masuk 3, lalu bagi Baik 2, Buang 1, Sisa turun 0. Simpan. Isi di bawahnya tidak perlu diisi karena barangnya disimpan utuh.',
      'Kalau isinya juga mau dibuang, sisakan barangnya. Isi Baik 1, Buang 1, Sisa turun 1. Baris isi barang itu lalu muncul di bawah: 2 kaleng tipis dan 1 lem. Bagi lagi di baris itu, misalnya kaleng tipis Baik 2 dan lem Buang 1.',
      'Aturannya cuma dua: barang yang belum diputuskan turun satu tingkat ke bawah, dan tingkat paling bawah (bahan) wajib pas. Total Baik + Rusak + Buang harus sama dengan jumlah yang tersedia.',
      'Bagi Detail Return Kemasan dengan cara yang sama. Jumlah kemasan mengikuti catatan kiriman dan jumlah barang yang diretur.',
      'Tekan Simpan return. Baik masuk stok dengan HPP komponen yang tersimpan, Rusak menunggu perbaikan, dan Buang tercatat sebagai rejeck.',
    ],
    catatan:
      'Penguraian hanya tersedia jika komposisi lengkap tersimpan saat kiriman dicatat; tanpa itu pilihan yang tersisa hanya Masuk stok setengah jadi (kiriman lama) atau Barang jadi utuh. HPP komponen memakai catatan produksi terakhir saat kiriman dicatat, dan komponen ½ jadi tidak diurai lagi ke bahannya. Jumlah kemasan harus terbagi tepat sampai 0,001; sistem tidak membulatkan.',
    tujuan: { tab: 'return', label: 'Data Return' },
  },
  {
    nomor: 20,
    judul: 'Mencatat rejeck untuk berbagai jenis barang',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka Data Rejeck Bahan dan pilih Bahan, Barang jadi, atau Barang setengah jadi.',
      'Pilih barang, isi tanggal, jumlah, alasan, lalu periksa nilai rugi dan sisa stok.',
      'Tekan Simpan catatan. Untuk menyaring riwayat saja, pilih 7 hari terakhir, Bulan ini, atau Rentang sendiri.',
    ],
    catatan:
      'Filter waktu hanya menyaring riwayat, tidak mengubah transaksi atau ringkasan rugi bulan ini. Rejeck stok barang tersedia di kode/demo; migrasi poin 20 belum diterapkan di Supabase produksi.',
    tujuan: { tab: 'rejeck', label: 'Data Rejeck Bahan' },
  },
  {
    nomor: 21,
    judul: 'Melihat dan mengunduh laporan gabungan',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka Laporan Gabungan, pilih periode, lalu pilih pengelompokan per hari, minggu, atau bulan.',
      'Periksa ringkasan per jenis dan rincian. Tekan Unduh CSV untuk Excel untuk menyimpan berkas.',
    ],
    catatan: 'Nilai total pergerakan bukan laba/rugi atau nilai stok akhir. Rugi return menggantikan rejeck terkait.',
    tujuan: { tab: 'keluar', label: 'Laporan Gabungan' },
  },
  {
    nomor: 22,
    judul: 'Memuat ulang aplikasi',
    status: 'Tersedia di kode',
    langkah: [
      'Tekan Muat ulang pada bagian atas halaman.',
      'Baca peringatannya. Simpan atau salin isian yang masih diperlukan sebelum memilih Lanjutkan.',
      'Pilih OK untuk lanjut. Pilih Batal untuk tetap di halaman dan mempertahankan isian.',
    ],
    catatan: 'Tombol ini selalu meminta konfirmasi karena muat ulang membuang isian yang belum disimpan.',
  },
  {
    nomor: 23,
    judul: 'Memisahkan HPP, biaya usaha, dan laba di laporan omset',
    status: 'Sebagian tersedia',
    langkah: [
      'Buka Laporan Omset dan pilih periode.',
      'Periksa Omset, HPP barang, dan HPP packing. HPP barang memakai HPP per buah pada kiriman dikali jumlahnya.',
      'Di Absensi Karyawan, tekan Tambah Baris untuk memasukkan beberapa nama. Pilih Bulanan, Borongan, Harian, atau Campuran. Isi Divisi untuk semua jenis. Untuk karyawan Bulanan, isi gaji, hari kerja sesuai jadwal sebulan, dan tarif lembur per jam. Tarif ini berlaku untuk semua nama pada baris; ubah rincian per orang dari daftar jika berbeda. Absensi harian memuat semua karyawan. Untuk karyawan Borongan dan Campuran, harga per barang diisi lewat tombol Lihat pada daftar karyawan, lalu barang yang dikerjakan dipilih saat absensi.',
      'Pada bagian Absensi Harian, pilih tanggal dan Masuk Kerja. Cari nama dengan minimal dua huruf, lalu tekan Enter atau Space untuk menambahkannya. Nama yang sudah dipilih tidak muncul lagi. Buka Tidak Masuk untuk memeriksa sisa karyawan, pilih status dan isi keterangan untuk setiap orang. Jam lembur dihitung memakai tarif tersimpan. Ganti tanggal untuk memuat catatan hari itu; catatan sebelumnya tetap tersimpan.',
      'Di Biaya Operasional, cari karyawan Bulanan dengan mengetik minimal dua huruf, lalu pilih nama dan periode gaji. Jumlah hari kerja pada periode harus cocok dengan absensi. Potongan = gaji bulanan ÷ hari kerja per bulan × hari tanpa upah. Gaji dibayar = gaji bulanan − potongan + lembur sesuai tarif per jam. Izin/cuti dibayar tidak dipotong.',
      'Simpan gaji satu kali dari Biaya Operasional. Nilainya langsung tercatat sebagai biaya usaha; rincian lembur per tanggal bisa dibuka dari riwayat. Tidak perlu memasukkan gaji yang sama lagi.',
      'Untuk listrik, internet, atau biaya lain yang mencakup masa pemakaian, isi tanggal awal dan akhir periode. Aplikasi menghitung nominal ÷ jumlah hari kalender, termasuk tanggal awal dan akhir. Periode kosong tidak menghasilkan rata-rata.',
      'Satu pembayaran tetap menjadi satu catatan pada tanggal transaksi. Perhitungan rata-rata tidak membuat catatan harian. Catat bayaran pekerja Borongan di kategorinya sendiri, dan pembelian alat produksi di kategori terpisah.',
      'Kategori lain meliputi listrik, kuota/Wi-Fi, marketing/iklan, infaq/sedekah, kendaraan, mesin cetak, jasa ongkir/bongkar, uang jalan luar kota, bangunan, admin bank, dan lainnya.',
      'Lihat biaya operasional periode itu dan hasil setelah biaya tercatat. Jika HPP atau omset belum lengkap, laba kotor tidak ditampilkan.',
    ],
    catatan:
      'Laba kotor = omset − HPP barang − HPP packing, sebelum potongan return. HPP packing diambil dari selisih HPP total kiriman, jadi tidak dihitung dua kali. Setiap pembayaran operasional dicatat satu kali di ledger. Periode pemakaian hanya dipakai untuk rata-rata harian, bukan untuk membagi transaksi. Hasil setelah biaya tercatat belum dikurangi rugi return dan bukan laba bersih.',
    tujuan: { tab: 'laporan', label: 'Laporan Omset' },
  },
  {
    nomor: 24,
    judul: 'Mencetak laporan omset',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka Laporan Omset dan pilih Bulan ini untuk laporan berjalan, atau Rentang sendiri untuk bulan yang ingin diarsipkan.',
      'Periksa periode yang tertera, angka omset, HPP barang, HPP packing, biaya operasional, dan hasil setelah biaya tercatat. Biaya yang dimasukkan mencakup gaji, iklan, dan pembelian alat yang dicatat; rugi return belum dihitung, jadi angka ini bukan laba bersih.',
      'Tekan Cetak laporan, lalu pilih printer atau Simpan sebagai PDF.',
    ],
    catatan: 'Cetak mengikuti periode yang dipilih dan tidak mengubah perhitungan maupun angka pada laporan.',
    tujuan: { tab: 'laporan', label: 'Laporan Omset' },
  },
  {
    nomor: 25,
    judul: 'Fitur karyawan terbaru',
    status: 'Tersedia',
    langkah: [
      'Jenis karyawan kini ada empat: Bulanan, Borongan, Harian, dan Campuran. Pilih sesuai cara bayar pegawai.',
      'Karyawan Campuran bisa harian pada hari tertentu dan borongan pada hari lain. Saat absensi, pilih Jenis hari (Harian/Borongan) untuk setiap hari masuk.',
      'Centang Supir/kernet dan isi Uang makan untuk pegawai yang bisa bertugas sebagai supir/kernet. Nominal ini menjadi uang makan satu hari saat dia bertugas sebagai supir/kernet. Isi juga Gaji supir/kernet per hari bila upah supir berbeda dengan gaji harian biasa; kosongkan bila sama. Setelah data tersimpan, status Supir/kernet bisa dimatikan atau dihidupkan lagi lewat tombol di detail karyawan; nominal Uang makan dan Gaji supir/kernet tetap tersimpan.',
      'Isi Gaji harian dan Tarif lembur (opsional) untuk Borongan, Harian, dan Campuran. Tarif lembur berlaku jika ada jam lembur.',
      'Harga borongan per jenis barang diatur di Detail karyawan, bagian Harga per jenis barang.',
      'Saat absensi harian untuk karyawan Borongan atau Campuran dengan Jenis hari Borongan, pilih Barang borongan lalu isi Jumlah barang. Tekan Tambah barang untuk mencatat barang lain di hari yang sama. Nominal tiap barang dan totalnya tampil di bawah baris. Pilih Tanpa barang dikerjakan bila tidak ada hasil.',
      'Rincian absensi dibuka dari Rekap absensi: atur rentang tanggal, lalu tekan Lihat pada baris karyawan. Rincian muncul sebaris di bawah namanya, berisi tanggal, status, jam kerja, lembur, dan hasil borongan (barang × harga).',
      'Rekap absensi punya dua tampilan: Per karyawan dan Per tanggal. Pilih Per tanggal untuk melihat semua karyawan pada tiap tanggal dalam rentang itu, lengkap dengan status, jam kerja, lembur, dan keterangan. Tampilan Per karyawan tetap tersedia untuk melihat jumlah hari dan upah tiap karyawan.',
      'Tekan Unduh CSV untuk Excel di Rekap absensi untuk menyimpan rekap pada rentang tanggal terpilih. File berisi rincian per tanggal, rekap per karyawan, dan total upah serta lembur.',
      'Karyawan yang ditandai Supir/kernet bisa bertugas sebagai supir/kernet pada hari tertentu saja. Saat absensi harian dan karyawan itu masuk, centang Supir/kernet di barisnya untuk hari itu; biarkan kosong bila hari itu dia bekerja sebagai karyawan produksi. Upah hari itu memakai Gaji supir/kernet per hari bila diisi; bila kosong, upah memakai gaji harian biasa. Uang makan tetap ditambahkan terpisah. Uang makan hanya diberikan pada hari yang dicentang. Hari yang tidak hadir tidak mendapat uang makan.',
      'Rekap borongan (bagian Rekap borongan) menampilkan per karyawan berstatus Borongan jumlah barang yang dikerjakan dan upah borongannya (barang × harga per pcs) pada rentang tanggal Rekap absensi. Gaji harian terpisah di Rekap absensi.',
      'Rekap absensi juga menampilkan kolom Upah dan Lembur tiap karyawan pada rentang tanggal yang dipilih. Upah dihitung dari data karyawan dan absensi: Bulanan = gaji bulanan ÷ hari kerja, Harian = gaji harian, Borongan = hasil barang × harga, Campuran mengikuti jenis hari. Hari supir/kernet memakai Gaji supir/kernet per hari bila diisi, atau gaji harian biasa bila kosong. Hari setengah dihitung setengah upah, izin dibayar tetap dihitung, dan tanpa upah atau tidak dijadwalkan tidak dihitung. Uang makan dari hari supir/kernet ikut digabung ke Upah dan diberi keterangan "termasuk uang makan". Rincian tiap hari dan file CSV juga menandai hari supir/kernet beserta uang makannya. Baris Total memuat total upah (termasuk uang makan), lembur, dan total gaji pada rentang itu.',
      'Borongan kelompok diatur di bagian Borongan kelompok pada halaman Absensi Karyawan. Tekan Tambah kelompok, isi Nama kelompok dan nama tiap anggota, pilih satu Leader, lalu Simpan kelompok. Tekan Tambah anggota untuk menambah baris. Kelompok yang masih punya catatan mingguan tidak bisa dihapus; hapus catatan mingguannya dulu.',
      'Untuk upah kelompok, pilih Kelompok dan Bulan gajian. Isi Hari masuk dan Pendapatan tiap anggota sesuai laporan leader, lalu tekan Simpan upah kelompok. Total semua anggota tercatat.',
      'Satu kelompok hanya punya satu catatan untuk tiap bulan gajian. Simpan ulang pada bulan yang sama untuk memperbarui. Di Riwayat upah kelompok, tekan Lihat untuk melihat hari masuk dan pendapatan tiap anggota, atau Hapus untuk membatalkan catatan.',
      'Saat upah kelompok disimpan, totalnya otomatis tercatat di menu Biaya Operasional dengan kategori Gaji borongan pada tanggal akhir bulan gajian. Menyimpan ulang catatan upah memperbarui nominalnya, dan menghapus catatan upah ikut menghapus biaya itu. Catatan otomatis ini tidak perlu dihapus atau dicatat ulang manual.',
      'Bonus dan THR dicatat di Biaya Operasional dengan kategori bonus_karyawan dan thr_karyawan.',
      'Hari kerja sebulan bisa dihitung otomatis dengan tombol Hitung (26 hari + jumlah Minggu pada bulan itu).',
      'Absensi harian memuat semua karyawan. Gaji Borongan dan Harian dicatat lewat Biaya Operasional. Pencarian nama menampilkan daftar vertikal yang rapi, hanya nama.',
    ],
    catatan:
      'Upah borongan kelompok dicatat sekali per periode sebagai Gaji borongan, jadi jangan catat upah yang sama lagi secara manual.',
    tujuan: { tab: 'absensi', label: 'Absensi Karyawan' },
  },
  {
    nomor: 26,
    judul: 'Mengelola kategori bahan dan packing',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, pilih Input Bahan Barang atau Input Bahan Packing, lalu tekan Kelola kategori.',
      'Tekan ikon tempat sampah pada kategori yang belum dipakai, lalu pilih Hapus untuk menghapusnya. Periksa pesan di panel Kelola kategori setelah menghapus.',
      'Kategori yang masih dipakai bahan tidak meminta konfirmasi. Alasannya langsung tampil di panel Kelola kategori. Pindahkan atau hapus bahannya dulu, baru kategorinya bisa dihapus.',
      'Akun staff yang menekan hapus kategori membuka PanelIzin untuk mengirim permintaan ke master, sama seperti menghapus bahan. Perubahan baru berlaku setelah master menyetujui.',
      'Semua tombol Ubah dan Hapus pada data yang sudah ada hanya bisa dijalankan akun master. Staff menekan tombolnya untuk minta izin lewat PanelIzin; menambah data baru tetap boleh bagi staff.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 27,
    judul: 'Melihat rekap gaji bulanan',
    status: 'Tersedia',
    langkah: [
      'Buka menu Rekap Gaji, lalu pilih periode di bagian atas. Pilih Bulanan untuk satu bulan kalender, atau Rentang tanggal untuk periode gaji seperti 24 Oktober sampai 23 November.',
      'Bila memakai Rentang tanggal, isi Tanggal mulai dan Tanggal selesai. Aplikasi mengisi pola 24 bulan sebelumnya sampai 23 bulan terpilih; ubah tanggalnya bila periode toko berbeda. Dana bonus memakai bulan tanggal selesai. Periode yang sama tampil di tabel dan slip gaji.',
      'Periksa tabel per karyawan: gaji pokok, hari kerja, tanpa upah, setengah hari, hadir, izin dibayar, lembur, gaji dibayar, reward masa kerja, tunjangan divisi, Gaji TK, reward kinerja, potongan, total diterima, dan nominal yang tercatat di biaya operasional.',
      'Isi Dana bonus bulanan lalu tekan Simpan dana bonus. Reward MK, tunjangan divisi, dan Gaji TK dihitung otomatis dari dana bonus dikali persentase karyawan. Sisa dana bonus tampil di bawah kolom dana bonus.',
      'Atur Tanggal masuk dan persentase Reward MK, tunjangan divisi, serta Gaji TK di menu Absensi Karyawan pada bagian Pengaturan reward. Gaji TK hanya dihitung bila masa kerja lebih dari 6 bulan sejak tanggal masuk. Dana bonus yang sudah terisi hanya bisa diubah atau dihapus master.',
      'Gaji bulanan hanya tampil bila absensi pada bulan itu lengkap. Borongan, harian, dan campuran diambil dari catatan biaya operasional pada bulan yang sama.',
      'Kolom Total diterima menjumlahkan gaji dibayar (atau gaji tercatat untuk borongan, harian, dan campuran) ditambah reward masa kerja, tunjangan divisi, Gaji TK, reward kinerja, bonus, dan THR, lalu dikurangi potongan. Bila dana bonus belum diisi, reward memakai catatan biaya operasional.',
      'Catat gaji bulanan dan potongan karyawan di menu Rekap Gaji pada bagian Catat gaji dan potongan karyawan. Tekan Catat gaji karyawan bulanan untuk menyimpan gaji karyawan bulanan periode ini. Untuk potongan, pilih Karyawan dan Jenis potongan: Kasbon, Rokok, Warung, Terlambat, atau Lainnya, isi Nominal dan Tanggal, lalu tekan Catat potongan karyawan.',
      'Catat bonus, THR, reward masa kerja, tunjangan divisi, reward kinerja, gaji borongan, gaji harian, dan uang jalan di menu Rekap Gaji lewat bagian Catat biaya gaji dan perjalanan. Pilih Jenis, isi Nominal, Tanggal, dan Keterangan (nama karyawan bila perlu), lalu tekan Catat biaya. Kategori gaji dan perjalanan tidak ada di menu Biaya Operasional; catatan lama tetap tampil di riwayat.',
      'Tekan Slip pada baris karyawan untuk melihat rincian penghasilan dan potongan pada periode itu. Potongan tampil per jenis: Kasbon, Rokok, Warung, Terlambat, dan Potongan lain, ditambah potongan absensi bila ada. Di dalam slip, tekan Cetak untuk mencetak slip gaji. Tutup slip dengan tombol Tutup atau tombol Escape.',
      'Tekan Unduh CSV untuk menyimpan rekap bulan itu ke berkas. Berkas memuat kolom bonus, THR, Gaji TK, potongan, dan total diterima.',
      'Tekan Catat total gaji ke biaya operasional untuk menyimpan total diterima periode itu sebagai satu catatan biaya gaji karyawan di menu Biaya Operasional. Gunakan bila total gaji belum tercatat.',
    ],
    catatan: 'Dana bonus bulanan disimpan per bulan. Rentang tanggal hanya mengubah periode hitung, bukan data absensi atau biaya. Tombol Catat total gaji membuat satu catatan biaya gaji karyawan baru; gunakan bila total gaji belum tercatat.',
    tujuan: { tab: 'rekap-gaji', label: 'Rekap Gaji' },
  },
  {
    nomor: 28,
    judul: 'Mengimpor data payroll dari file Excel klien',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka menu Rekap Gaji dengan akun master, lalu tekan Impor Excel.',
      'Pilih file Excel .xlsx atau .xlsm milik klien. Aplikasi membaca sheet seperti Pembagian Gaji New, Absensi Kehadiran, dan Slip Gaji.',
      'Periksa Tanggal mulai, Tanggal selesai, dan Dana bonus. Hari ke-1 pada sheet absensi memakai Tanggal mulai, dan dana bonus disimpan untuk bulan Tanggal selesai.',
      'Periksa daftar karyawan, jumlah absensi, potongan, reward kinerja, dan peringatan. Aplikasi juga menampilkan perkiraan jumlah data lama yang akan diganti. Tekan Impor sekarang untuk menyimpan.',
      'Setelah selesai, aplikasi membuka periode tersebut di Rekap Gaji. Karyawan dengan nama sama diperbarui. Absensi, potongan, dan reward kinerja karyawan yang ada di file pada periode itu diganti dengan isi Excel: data lama dihapus lalu diisi ulang, jadi impor ulang tidak menggandakan nominal.',
      'Cadangan data lama disimpan saat impor berhasil. Tombol Pulihkan impor terakhir tersedia selama periode Rekap Gaji sama persis dengan periode impor.',
    ],
    catatan: 'Impor Excel mengganti data payroll periode itu untuk karyawan yang ada di file, bukan menambah. Isinya: karyawan (divisi, tanggal masuk, persentase Reward MK dari Reward MK 1 + Reward MK 2, tunjangan divisi, dan Gaji TK), absensi harian, dana bonus bulanan, potongan dari bagian POTONGAN di slip (Kasbon, Rokok, Warung, Terlambat, atau Potongan lain), dan Reward Kinerja dan Kehadiran. Data karyawan lain dan biaya operasional jenis lain tidak diubah, kecuali opsi ganti semua karyawan dicentang. File .xls lama harus disimpan ulang sebagai .xlsx. Impor hanya untuk akun master.',
    tujuan: { tab: 'rekap-gaji', label: 'Rekap Gaji' },
  },
]
