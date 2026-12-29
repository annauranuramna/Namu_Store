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
  efek: string[]
  tujuan?: { tab: Tab; label: string }
  catatan?: string
  demo?: {
    id:
      | 'harian-supir'
      | 'harian-supir-naik'
      | 'harian-borongan'
      | 'campuran-borongan'
      | 'bahan-per-kemasan'
      | 'cari-bahan'
      | 'riwayat-stok'
      | 'urut-ubah-hapus'
      | 'penggunaan-bahan'
    label: string
  }[]
  tur?: {
    id: string
    label: string
  }[]
}

export const LANGKAH_AWAL: readonly { judul: string; teks: string; tab: Tab; label: string }[] = [
  {
    judul: 'Isi bahan dan stok',
    teks: 'Buka Daftar Bahan. Isi nama bahan, harga, dan jumlahnya. Setiap ada barang datang, tambahkan stoknya di sini.',
    tab: 'bahan',
    label: 'Daftar Bahan',
  },
  {
    judul: 'Susun produk lalu catat produksi',
    teks: 'Buka Produksi. Susun komposisi bahan untuk 1 produk, lalu catat berapa produk yang jadi hari ini.',
    tab: 'produksi',
    label: 'Produksi',
  },
  {
    judul: 'Catat kiriman dan return',
    teks: 'Buka Data Pengiriman untuk mencatat barang yang dikirim ke pembeli. Kalau ada barang balik, catat di Data Return.',
    tab: 'pengiriman',
    label: 'Data Pengiriman',
  },
  {
    judul: 'Catat absensi, gaji, dan biaya',
    teks: 'Buka Absensi Karyawan untuk kehadiran. Buka Biaya Operasional untuk pengeluaran usaha. Buka Rekap Gaji untuk menghitung gaji bulanan karyawan.',
    tab: 'rekap-gaji',
    label: 'Rekap Gaji',
  },
  {
    judul: 'Periksa laporan',
    teks: 'Buka Laporan Omset untuk melihat untung, Laporan Pembelian untuk barang masuk, dan Laporan Gabungan untuk pemakaian stok.',
    tab: 'laporan',
    label: 'Laporan Omset',
  },
]

export const ISTILAH: readonly { istilah: string; arti: string }[] = [
  {
    istilah: 'Akun aplikasi',
    arti: 'Akun dibuat oleh pemilik toko. Orang lain tidak bisa mendaftar sendiri. Minta email dan kata sandi ke pemilik toko.',
  },
  { istilah: 'HPP', arti: 'Harga pokok atau modal barang. Angka ini dipakai untuk menghitung untung.' },
  { istilah: 'Komposisi', arti: 'Daftar bahan dan jumlahnya untuk membuat 1 produk.' },
  { istilah: 'Template packing', arti: 'Daftar bahan pembungkus yang dipakai untuk 1 paket kiriman.' },
  { istilah: 'Rejeck', arti: 'Barang rusak atau dibuang. Dicatat sebagai rugi.' },
  { istilah: 'Return', arti: 'Barang yang sudah dikirim lalu dikembalikan pembeli.' },
  { istilah: 'SO', arti: 'Stock opname, yaitu penyesuaian jumlah stok setelah barang dihitung langsung di gudang.' },
  { istilah: 'Dana bonus bulanan', arti: 'Total bonus untuk karyawan dalam satu bulan. Dibagi ke tiap karyawan lewat persentase.' },
  { istilah: 'Rekap Absensi', arti: 'Tabel kehadiran dan upah harian karyawan.' },
  { istilah: 'Rekap Gaji', arti: 'Tabel gaji tiap karyawan untuk satu periode, termasuk reward dan potongan.' },
  { istilah: 'Master dan staff', arti: 'Akun master boleh mengubah dan menghapus data. Akun staff harus minta izin ke master untuk itu.' },
  { istilah: 'Mode demo', arti: 'Data contoh untuk mencoba aplikasi. Data hanya tersimpan di komputer itu dan tidak tersambung ke toko asli.' },
]

export const PANDUAN: readonly PoinTutorial[] = [  {
    nomor: 1,
    judul: 'Menghitung bahan per kemasan',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, lalu pilih Input Bahan Barang. Pilih kategori, isi nama bahan, harga (Rp), kuantitas, dan satuannya.',
      'HPP artinya harga pokok atau modal bahan. Angka ini dipakai aplikasi untuk menghitung modal tiap produk.',
      'Pada kolom Cara pakai, pilih Dihitung per produk untuk bahan yang dipakai utuh, seperti stiker atau baud. Pilih Dihitung per kemasan untuk bahan yang dipakai sedikit-sedikit, seperti lem, resin, atau tinta.',
      'Kalau memilih Dihitung per kemasan, isi kolom 1 [satuan] untuk berapa produk. Contoh: 1 kg resin cukup untuk 150 produk. Lalu tekan Simpan.',
      'Kalau satu kemasan juga dipotong jadi ukuran lain, tekan Tambah potongan lain di bagian Potongan lain (kalau ada). Contoh: 1 lembar triplek juga bisa dipakai untuk 5 produk. Nanti di menu Produksi tinggal pilih ukuran yang dipakai.',
      'Saat menyusun komposisi di menu Produksi, pilih ukuran kebutuhan bahan yang sesuai.',
    ],
    efek: [
      'Biaya bahan per produk dibagi sesuai jumlah produk per kemasan. Contoh: 1 kg resin untuk 150 produk, maka HPP tiap produk memakai 1/150 kg.',
      'Potongan lain menambah pilihan ukuran di Produksi. Harga kemasan tidak berubah.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
    demo: [{ id: 'bahan-per-kemasan', label: 'Tonton panduan: menghitung bahan per kemasan' }],
  },  {
    nomor: 2,
    judul: 'Mencari bahan',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan dan pilih Input Bahan Barang.',
      'Ketik sedikitnya dua huruf pada kolom Cari bahan. Daftar di bawahnya langsung menyaring.',
      'Untuk bahan packing, pilih Input Bahan Packing lalu pakai kolom Cari bahan packing. Stok packing terpisah dari stok bahan barang.',
    ],
    efek: ['Pencarian hanya menyaring tampilan daftar. Stok, harga, dan HPP tidak berubah.'],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
    demo: [{ id: 'cari-bahan', label: 'Tonton panduan: mencari bahan' }],
  },  {
    nomor: 3,
    judul: 'Melihat riwayat stok bahan',
    status: 'Tersedia',
    langkah: [
      'Pada daftar bahan, klik baris barang yang punya lebih dari satu harga. Barisnya akan terbuka dan menampilkan rincian.',
      'Periksa tanggal masuk, jumlah awal, harga, dan sisa tiap lapisan harga.',
      'Lapisan harga adalah stok dari pembelian di waktu berbeda. Stok yang paling lama dipakai lebih dulu.',
    ],
    efek: [
      'Riwayat menunjukkan sisa stok di tiap lapisan harga. Pemakaian mengambil lapisan paling tua lebih dulu, jadi HPP mengikuti harga lapisan itu.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
    demo: [{ id: 'riwayat-stok', label: 'Tonton panduan: melihat riwayat stok bahan' }],
  },  {
    nomor: 4,
    judul: 'Mengurutkan daftar, mengubah, dan menghapus bahan',
    status: 'Tersedia',
    langkah: [
      'Buka Input Bahan Barang atau Input Bahan Packing.',
      'Klik judul kolom untuk mengubah urutan daftar. Klik No. untuk kembali ke urutan awal.',
      'Ikon pensil di ujung baris membuka isian bahan itu untuk diubah. Ikon tempat sampah menghapusnya.',
      'Bahan yang sudah dipakai di komposisi, template packing, produksi, rejeck, atau return tidak bisa dihapus. Pesan di layar akan menyebut alasannya.',
      'Mengubah dan menghapus data hanya bisa dilakukan akun master. Akun staff akan diminta mengirim permintaan izin ke master.',
    ],
    efek: [
      'Urutan kolom hanya mengubah tampilan daftar.',
      'Bahan yang masih dipakai tidak bisa dihapus, jadi komposisi dan HPP lama tetap utuh.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
    demo: [{ id: 'urut-ubah-hapus', label: 'Tonton panduan: mengurutkan, mengubah, dan menghapus bahan' }],
  },  {
    nomor: 5,
    judul: 'Memakai satu bahan untuk beberapa tempat',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, pilih Input Bahan Barang, lalu cari bagian Penggunaan barang.',
      'Centang lokasi yang memakai bahan ini: Proses Barang 1, Proses Barang 2, Proses Barang 3, atau Template Packing.',
      'Bahan baru mulai dengan semua centang kosong. Tanpa centang, bahan itu tidak muncul saat menyusun komposisi.',
      'Pakai entri bahan yang sama di komposisi produksi dan template packing bila stoknya harus menyatu.',
    ],
    efek: [
      'Centang Penggunaan barang menentukan bahan muncul saat menyusun komposisi di Proses 1 sampai 3 atau Template Packing.',
      'Bahan dengan entri sama memakai satu saldo stok. Bahan yang dimasukkan terpisah di Input Bahan Packing punya saldo sendiri.',
    ],
    catatan: 'Bahan yang dimasukkan terpisah di Input Bahan Packing memiliki saldo sendiri.',
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
    demo: [{ id: 'penggunaan-bahan', label: 'Tonton panduan: memakai satu bahan untuk beberapa tempat' }],
  },  {
    nomor: 6,
    judul: 'Melihat nilai persediaan',
    status: 'Tersedia',
    langkah: [
      'Lihat Total aset bahan atau Total aset packing di halaman Daftar Bahan, atau Total nilai bahan dan bahan packing di ringkasan Stok barang pada halaman Produksi.',
      'Nilai aset bahan dan packing dihitung dari jumlah sisa tiap lapisan harga yang masih aktif dikali harganya. Klik baris yang punya beberapa harga di Daftar Bahan untuk melihat rincian lapisannya.',
      'Untuk barang jadi dan setengah jadi, buka Produksi lalu pilih Stok barang. Pilih Nilai modal atau Nilai jual.',
    ],
    efek: ['Angka ini hanya ringkasan nilai persediaan. Tidak ada stok atau harga yang diubah.'],
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },  {
    nomor: 7,
    judul: 'Mencatat beberapa barang masuk sekaligus',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, lalu pilih Input Bahan Barang, Input Bahan Packing, atau Input Barang Jadi.',
      'Isi satu barang. Tekan Tambah baris untuk menyiapkan barang berikutnya. Satu tanggal dipakai untuk semua baris.',
      'Tekan tombol simpan. Tombolnya menyebut jumlah barang, mis. Simpan 3 barang.',
      'Kalau barangnya sudah terdaftar dan hanya stoknya yang bertambah, pakai tombol Tambah stok di kepala halaman. Muncul bagian Barang datang: isi tanggal beli, cari barang dengan dua huruf nama atau kode, isi jumlah datang dan harga beli, lalu tekan Tambah stok.',
      'Cara Tambah stok membuat lapisan harga baru. Stok lama tetap di harga lamanya, dan pemakaian mengambil lapisan paling tua lebih dulu.',
    ],
    efek: [
      'Simpan beberapa baris menambah stok dan lapisan harga untuk semua barang itu sekaligus.',
      'Tambah stok membuat lapisan harga baru. Stok lama tetap di harga lamanya dan pemakaian mengambil lapisan tertua lebih dulu.',
    ],
    catatan: 'Impor langsung dari Excel belum tersedia, jadi semua baris diketik manual, satu baris satu barang.',
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },  {
    nomor: 8,
    judul: 'Menambah barang jadi beli tanpa produksi',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, lalu pilih Input Barang Jadi.',
      'Isi tanggal beli, nama barang, varian (boleh kosong), jumlah, satuan, harga beli/HPP, dan harga jual. Stok minimum boleh dikosongkan. Tekan Simpan.',
      'Satu nota bisa memuat beberapa barang. Isi satu barang, tekan Tambah baris, lalu simpan sekaligus.',
      'Nama dan varian yang sama menambah stok barang itu. Nama atau varian berbeda membuat barang baru.',
    ],
    efek: [
      'Barang jadi beli langsung menambah stok barang jadi dengan HPP dan harga jual yang diisi.',
      'Nama dan varian yang sama menambah stok barang itu, bukan membuat barang baru.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },  {
    nomor: 9,
    judul: 'Mengelola kategori bahan dan packing',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, pilih Input Bahan Barang atau Input Bahan Packing, lalu tekan Kelola kategori.',
      'Tekan ikon tempat sampah pada kategori yang belum dipakai, lalu pilih Hapus. Periksa pesan di panel Kelola kategori setelah menghapus.',
      'Kategori yang masih dipakai bahan tidak meminta konfirmasi. Alasannya langsung tampil di panel Kelola kategori. Pindahkan atau hapus bahannya dulu, baru kategorinya bisa dihapus.',
      'Akun staff yang menekan hapus kategori membuka PanelIzin untuk mengirim permintaan ke master, sama seperti menghapus bahan. Perubahan baru berlaku setelah master menyetujui.',
      'Semua tombol Ubah dan Hapus pada data yang sudah ada hanya bisa dijalankan akun master. Staff menekan tombolnya untuk minta izin lewat PanelIzin. Menambah data baru tetap boleh bagi staff.',
    ],
    efek: [
      'Kategori hanya bisa dihapus bila tidak dipakai bahan. Bahan yang masih memakai kategori itu tetap aman.',
      'Perubahan dari akun staff baru berlaku setelah master menyetujui permintaan izin.',
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },  {
    nomor: 10,
    judul: 'Membuat barang setengah jadi',
    status: 'Tersedia',
    langkah: [
      'Istilahnya dulu: bahan mentah diolah bertahap sampai jadi. Contoh celengan: bahan (kaleng, cat) di Proses Barang 1 menghasilkan badan celengan. Proses 2 menghasilkan badan bertutup. Proses 3 menghasilkan yang sudah dicat. Template Barang merakitnya jadi celengan siap kirim.',
      'Buka Produksi, lalu pilih tab Proses Barang 1, 2, atau 3. Urutannya berjenjang: Proses 1 memakai bahan, Proses 2 memakai hasil Proses 1, dan Proses 3 memakai hasil Proses 2. Setiap tahap punya stok dan HPP sendiri.',
      'Isi nama barangnya, lalu susun komposisi dari panel yang tersedia. Isi kebutuhan tiap bahan, periksa kotak Komposisi 1 produk, lalu simpan. Barangnya langsung masuk daftar di tab itu.',
      'Untuk merakit hasil Proses 3 menjadi barang siap kirim, buka tab Template Barang.',
      'Untuk menambah stok hasilnya, buka Catat produksi. Pilih barang, isi tanggal, jumlah produk, dan harga jual 1 pcs, lalu simpan. HPP dihitung dari komposisi saat itu.',
    ],
    efek: [
      'Tiap tahap proses punya stok dan HPP sendiri, jadi HPP barang naik sesuai komposisi tahapnya.',
      'Catat produksi menambah stok barang jadi atau setengah jadi. HPP-nya dihitung dari komposisi saat produksi dicatat.',
      'Stok hasil Proses 1 sampai 3 menjadi pilihan komponen di tahap berikutnya atau di Template Barang.',
    ],
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },  {
    nomor: 11,
    judul: 'Memilih sumber komposisi produk',
    status: 'Tersedia',
    langkah: [
      'Buka Produksi dan pilih tingkat proses yang akan dibuat.',
      'Pilih komponen yang tersedia untuk tingkat itu, isi kebutuhannya, lalu periksa Komposisi 1 produk sebelum menyimpan.',
    ],
    efek: [
      'Pilihan komponen mengikuti tingkat proses, jadi komponen dari tingkat lain tidak bisa dipakai.',
      'HPP produk dihitung dari komponen dan kebutuhan yang tersimpan di komposisi.',
    ],
    catatan:
      'Pilihan komponen mengikuti tab: Proses 1 hanya memakai bahan. Proses 2 memakai hasil Proses 1 atau barang jadi yang dibeli. Proses 3 memakai hasil Proses 2. Template Barang memakai hasil Proses 3 atau barang jadi yang dibeli.',
    tujuan: { tab: 'produksi', label: 'Produksi' },
    tur: [{ id: 'tur-produksi', label: 'Tonton tur: gambaran menu Produksi' }],
  },  {
    nomor: 12,
    judul: 'Mencatat penyesuaian stok (SO)',
    status: 'Tersedia',
    langkah: [
      'Buka Produksi, pilih Stok barang, lalu pilih Barang jadi atau Barang setengah jadi.',
      'Buka bagian Penyesuaian stok (SO). Pilih barang, isi jumlah positif untuk menambah atau negatif untuk mengurangi, isi tanggal, dan catatan bila perlu.',
      'HPP tampil otomatis dari produksi atau return terakhir. SO tidak bisa disimpan jika HPP belum tersedia atau Rp0.',
      'Tekan Tambah baris untuk mencatat barang lain, lalu tekan Catat SO. Periksa riwayat setelah tersimpan.',
    ],
    efek: [
      'SO positif menambah stok, SO negatif mengurangi stok barang itu.',
      'Nilai SO memakai HPP produksi atau return terakhir. Jika HPP belum ada atau Rp0, SO ditolak.',
    ],
    catatan: 'SO hanya untuk barang jadi dan setengah jadi. Jika belum ada riwayat HPP, SO tidak bisa disimpan. Koreksi memakai HPP catatan awal.',
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },  {
    nomor: 13,
    judul: 'Mendapat pengingat stok kurang',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Atur Stok minimum di Daftar Bahan untuk bahan dan packing, atau di Produksi atau Input Barang Jadi untuk barang.',
      'Buka Produksi lalu pilih Stok barang. Periksa peringatan saat stok sama dengan atau kurang dari batas minimum.',
    ],
    efek: ['Peringatan tampil saat stok sama dengan atau kurang dari batas minimum. Transaksi tetap bisa disimpan.'],
    catatan: 'Peringatan tidak memblokir transaksi. Aturan stok yang sudah ada tetap berlaku.',
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },  {
    nomor: 14,
    judul: 'Melihat return, urai, dan rejeck di stok harian',
    status: 'Tersedia',
    langkah: [
      'Buka Produksi, pilih Stok barang, lalu pilih rentang tanggal di bagian Keluar-masuk barang per hari.',
      'Periksa kolom Return, Urai, dan Rejeck di tabel stok harian.',
      'Return menghitung bagian Baik dari return barang jadi dan seluruh jumlah return jenis lain. Urai menghitung jumlah hasil urai return yang tercatat di stok. Rejeck menghitung barang yang dicatat sebagai rejeck, termasuk bagian Buang dari return.',
    ],
    efek: [
      'Angka harian memakai aturan yang sama dengan stok barang jadi: return Baik menambah stok, bagian Rusak tidak menambah stok, dan bagian Buang masuk rejeck.',
    ],
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },  {
    nomor: 15,
    judul: 'Mencatat pengeluaran packing',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Buka Pengeluaran Packing. Kalau daftarnya masih kosong, tambahkan dulu bahannya di Daftar Bahan lalu pilih Input Bahan Packing.',
      'Pada bagian Catat packing terpakai, isi tanggal pemakaian dan catatan. Lalu pilih bahan dan jumlah yang dipakai pada tiap baris.',
      'Tekan Tambah baris untuk bahan lain. Tekan Simpan pemakaian untuk menyimpan.',
      'Jika ada baris yang gagal, periksa pesan di layar dan riwayat sebelum mencoba lagi.',
    ],
    efek: [
      'Simpan pemakaian mengurangi stok bahan packing sebesar jumlah terpakai.',
      'Pemakaian packing tercatat sebagai pengeluaran packing dan memengaruhi biaya di laporan.',
    ],
    catatan: 'Bahan yang sama harus digabung dalam satu baris. Jangan catat ulang packing yang sudah dipotong otomatis oleh template paket.',
    tujuan: { tab: 'packing-keluar', label: 'Pengeluaran Packing' },
  },  {
    nomor: 16,
    judul: 'Mencatat kiriman dan mencetak faktur',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Buka Data Pengiriman, pilih tab Daftar Kirim, lalu tekan tanggal kirim di bagian Tujuh hari terakhir atau isi Buka tanggal lain.',
      'Isi nama pembeli. Pada kolom Produk, ketik dua huruf nama barang lalu pilih dari saran. Sisa stok ikut tampil.',
      'Isi jumlah barang yang dikirim dan harga jual per barang.',
      'Template paket opsional. Pilih template kalau bahan packingnya perlu ikut terpotong, lalu isi jumlah paket.',
      'Untuk mengirim beberapa varian dalam satu paket, isi varian pertama lalu tekan Tambah Varian Barang. Pilih produk dan jumlah tiap varian. Pembeli dan template paket berlaku untuk seluruh paket, dan kapasitas paket dihitung dari total semua varian.',
      'Tekan Simpan data kirim. Pada bagian Rekap kirim, tekan Cetak faktur untuk melihat pratinjau lalu mencetaknya.',
    ],
    efek: [
      'Simpan data kirim mengurangi stok barang yang dikirim. Bila template paket dipilih, stok bahan packing ikut terpotong.',
      'HPP kiriman dikunci saat kiriman dicatat. Cetak faktur hanya mencetak dan tidak mengubah data.',
    ],
    catatan: 'Template paket opsional. Tanpa template, stok packing tidak dipotong.',
    tujuan: { tab: 'pengiriman', label: 'Data Pengiriman' },
    tur: [{ id: 'tur-pengiriman', label: 'Tonton tur: gambaran menu Data Pengiriman' }],
  },  {
    nomor: 17,
    judul: 'Melihat sisa stok saat input barang keluar',
    status: 'Aktif di aplikasi utama',
    langkah: [
      'Buka Data Pengiriman, pilih tab Daftar Kirim, lalu ketik sedikitnya dua huruf pada kolom Produk.',
      'Periksa Sisa stok pada saran produk sebelum memilih jumlah kiriman.',
    ],
    efek: ['Sisa stok hanya informasi untuk membantu mengisi jumlah. Database tetap menolak kiriman yang melebihi stok.'],
    catatan: 'Sisa stok adalah informasi. Database tetap menolak kiriman yang melebihi stok.',
    tujuan: { tab: 'pengiriman', label: 'Data Pengiriman' },
  },  {
    nomor: 18,
    judul: 'Mencatat barang return',
    status: 'Tersedia',
    langkah: [
      'Untuk mencatat barang kembali, buka Data Return. Dari Data Pengiriman juga bisa: tekan ikon panah balik di baris kiriman yang diretur.',
      'Pilih kiriman, isi tanggal return dan jumlah barang return, lalu lanjutkan di bagian Catat return.',
    ],
    efek: ['Return mengurangi sisa kiriman yang belum diretur. Kiriman yang sama bisa diretur beberapa kali sampai sisanya habis.'],
    catatan:
      'Return punya menu sendiri karena satu kiriman bisa diretur berkali-kali dan jumlahnya bisa sebagian. Sisa kiriman yang belum diretur terlihat saat memilih kiriman.',
    tujuan: { tab: 'return', label: 'Data Return' },
    tur: [{ id: 'tur-return', label: 'Tonton tur: gambaran menu Data Return' }],
  },  {
    nomor: 19,
    judul: 'Membagi barang return ke beberapa tindakan',
    status: 'Tersedia',
    langkah: [
      'Buka Data Return, pilih kiriman dan jumlah barang return.',
      'Untuk tiap barang, bagi jumlahnya ke Simpan stok, Perbaiki, atau Buang. Pastikan total pembagian sama dengan jumlah total.',
      'Tekan Simpan return dan periksa rincian tindakannya.',
    ],
    efek: [
      'Simpan stok menambah stok barang. Perbaiki mencatat barang rusak yang menunggu perbaikan. Buang tercatat sebagai rejeck.',
      'Total pembagian harus sama dengan jumlah return, jadi tidak ada barang yang hilang dari catatan.',
    ],
    catatan: 'Pembagian tindakan return tersedia di demo dan aplikasi utama.',
    tujuan: { tab: 'return', label: 'Data Return' },
  },  {
    nomor: 20,
    judul: 'Mengurai barang jadi saat return',
    status: 'Tersedia',
    langkah: [
      'Buka Data Return, pilih kiriman dan jumlah barang yang diretur. Jumlahnya tidak boleh melebihi sisa kiriman.',
      'Pilih Urai ½ jadi (Proses 3 → 2 → 1) bila barangnya cukup dicatat sebagai komponen setengah jadi. Pilih Urai sampai bahan bila bahannya juga harus ikut tercatat. Keduanya membuka tabel Detail Return Barang.',
      'Contoh: kirim 3 Celengan Kaleng, semuanya balik. Di baris Celengan Kaleng isi Masuk 3, lalu bagi Baik 2, Buang 1, Sisa turun 0. Simpan. Baris di bawahnya tidak perlu diisi karena barangnya disimpan utuh.',
      'Kalau isinya juga mau dibuang, sisakan barangnya. Isi Baik 1, Buang 1, Sisa turun 1. Baris isi barang itu lalu muncul di bawah: 2 kaleng tipis dan 1 lem. Bagi lagi di baris itu, misalnya kaleng tipis Baik 2 dan lem Buang 1.',
      'Aturannya hanya dua: barang yang belum diputuskan turun satu tingkat ke bawah, dan tingkat paling bawah (bahan) wajib pas. Total Baik + Rusak + Buang harus sama dengan jumlah yang tersedia.',
      'Bagi Detail Return Kemasan dengan cara yang sama. Jumlah kemasan mengikuti catatan kiriman dan jumlah barang yang diretur.',
      'Tekan Simpan return. Baik masuk stok dengan HPP komponen yang tersimpan, Rusak menunggu perbaikan, dan Buang tercatat sebagai rejeck.',
    ],
    efek: [
      'Baik masuk stok dengan HPP komponen yang tersimpan saat kiriman dicatat. Rusak menunggu perbaikan, dan Buang tercatat sebagai rejeck.',
      'Komponen setengah jadi tidak diurai lagi ke bahan. Jumlah kemasan harus terbagi tepat sampai 0,001.',
    ],
    catatan:
      'Penguraian hanya tersedia jika komposisi lengkap tersimpan saat kiriman dicatat. Tanpa itu pilihan yang tersisa hanya Masuk stok setengah jadi (kiriman lama) atau Barang jadi utuh. HPP komponen memakai catatan produksi terakhir saat kiriman dicatat. Komponen setengah jadi tidak diurai lagi ke bahannya. Jumlah kemasan harus terbagi tepat sampai 0,001; sistem tidak membulatkan.',
    tujuan: { tab: 'return', label: 'Data Return' },
  },  {
    nomor: 21,
    judul: 'Mencatat rejeck untuk berbagai jenis barang',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka Data Rejeck Bahan dan pilih Bahan, Barang jadi, atau Barang setengah jadi.',
      'Pilih barang, isi tanggal, jumlah, dan alasan. Periksa nilai rugi dan sisa stok.',
      'Tekan Simpan catatan. Untuk menyaring riwayat saja, pilih 7 hari terakhir, Bulan ini, atau Rentang sendiri.',
    ],
    efek: [
      'Catatan rejeck mengurangi stok barang dan tercatat sebagai nilai rugi.',
      'Filter 7 hari, Bulan ini, atau Rentang sendiri hanya menyaring riwayat. Ringkasan rugi bulan ini tidak berubah.',
    ],
    catatan:
      'Filter waktu hanya menyaring riwayat, tidak mengubah transaksi atau ringkasan rugi bulan ini. Rejeck stok barang tersedia di kode/demo; migrasi poin 20 belum diterapkan di Supabase produksi.',
    tujuan: { tab: 'rejeck', label: 'Data Rejeck Bahan' },
  },  {
    nomor: 22,
    judul: 'Melihat laporan pembelian per periode',
    status: 'Tersedia',
    langkah: [
      'Buka Laporan Pembelian, lalu pilih 7 hari terakhir, Bulan ini, atau Rentang sendiri.',
      'Pilih Per hari, Per minggu, atau Per bulan.',
      'Periksa ringkasan dan tabel di bawahnya.',
    ],
    efek: ['Laporan hanya menampilkan data pembelian yang sudah dicatat. Stok dan biaya tidak berubah.'],
    catatan: 'Laporan ini mencakup pembelian bahan dan packing. Pembelian barang jadi belum tersedia di sini.',
    tujuan: { tab: 'laporan-beli', label: 'Laporan Pembelian' },
  },  {
    nomor: 23,
    judul: 'Melihat dan mengunduh laporan gabungan',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka Laporan Gabungan, pilih periode, lalu pilih pengelompokan per hari, minggu, atau bulan.',
      'Periksa ringkasan per jenis dan rincian di bawahnya.',
      'Tekan Unduh CSV untuk Excel untuk menyimpan berkas.',
    ],
    efek: ['Laporan dan CSV hanya membaca data yang sudah tercatat. Stok, biaya, dan HPP tidak berubah.'],
    catatan: 'Nilai total pergerakan bukan laba/rugi atau nilai stok akhir. Rugi return menggantikan rejeck terkait.',
    tujuan: { tab: 'keluar', label: 'Laporan Gabungan' },
  },  {
    nomor: 24,
    judul: 'Memisahkan HPP, biaya usaha, dan laba di laporan omset',
    status: 'Sebagian tersedia',
    langkah: [
      'Buka Laporan Omset dan pilih periode. Omset artinya total penjualan.',
      'Periksa Omset, HPP barang, dan HPP packing. HPP barang memakai HPP per buah pada kiriman dikali jumlahnya.',
      'Untuk mengisi data karyawan, buka Absensi Karyawan lalu tekan Tambah Baris untuk memasukkan beberapa nama. Pilih jenis karyawan: Bulanan, Borongan, Harian, atau Campuran. Isi Divisi untuk semua jenis.',
      'Untuk karyawan Bulanan, isi gaji, hari kerja sesuai jadwal sebulan, dan tarif lembur per jam. Tarif ini berlaku untuk semua nama pada baris. Ubah rincian per orang dari daftar jika berbeda.',
      'Untuk karyawan Borongan dan Campuran, harga per barang diisi lewat tombol Lihat pada daftar karyawan. Barang yang dikerjakan dipilih saat absensi.',
      'Pada bagian Absensi Harian, pilih tanggal dan Masuk Kerja. Cari nama dengan minimal dua huruf, lalu tekan Enter atau Space untuk menambahkannya. Nama yang sudah dipilih tidak muncul lagi.',
      'Buka Tidak Masuk untuk memeriksa sisa karyawan. Pilih status dan isi keterangan untuk setiap orang. Jam lembur dihitung memakai tarif tersimpan. Ganti tanggal untuk memuat catatan hari itu; catatan sebelumnya tetap tersimpan.',
      'Di Rekap Gaji, pilih periode gaji. Jumlah hari kerja pada periode harus cocok dengan absensi. Potongan = gaji bulanan ÷ hari kerja per bulan × hari tanpa upah. Gaji dibayar = gaji bulanan − potongan + lembur sesuai tarif per jam. Izin atau cuti dibayar tidak dipotong. Bila absensi belum lengkap, kolom Gaji dibayar menampilkan upah harian yang sudah terkumpul.',
      'Simpan gaji ke Biaya Operasional lewat tombol Simpan ke Biaya Operasional di bagian paling bawah Rekap gaji bulanan. Aplikasi menyimpan gaji di rekap yang belum tercatat ke Biaya Operasional. Yang sudah tercatat dilewati, jadi tidak dobel. Lihat rincian lembur per tanggal bila perlu.',
      'Klik judul kolom pada tabel Rekap Gaji, Biaya Operasional, dan Absensi Karyawan untuk mengurutkan data sesuai kolom tersebut. Klik lagi untuk membalik urutan. Klik No. untuk kembali ke urutan awal.',
      'Untuk biaya seperti listrik atau internet yang mencakup masa pemakaian, isi tanggal awal dan akhir periode. Aplikasi menghitung nominal ÷ jumlah hari kalender, termasuk tanggal awal dan akhir. Periode kosong tidak menghasilkan rata-rata.',
      'Satu pembayaran tetap menjadi satu catatan pada tanggal transaksi. Perhitungan rata-rata tidak membuat catatan harian. Catat bayaran pekerja Borongan di kategorinya sendiri, dan pembelian alat produksi di kategori terpisah.',
      'Kategori lain meliputi listrik, kuota/Wi-Fi, marketing/iklan, infaq/sedekah, kendaraan, mesin cetak, jasa ongkir/bongkar, uang jalan luar kota, bangunan, admin bank, dan lainnya.',
      'Lihat biaya operasional periode itu dan hasil setelah biaya tercatat. Jika HPP atau omset belum lengkap, laba kotor tidak ditampilkan.',
    ],
    efek: [
      'Potongan gaji = gaji bulanan ÷ hari kerja per bulan × hari tanpa upah. Gaji dibayar = gaji bulanan − potongan + lembur. Izin atau cuti dibayar tidak dipotong.',
      'Menyimpan gaji karyawan menambah catatan biaya usaha di Biaya Operasional, jadi angka biaya operasional dan hasil setelah biaya di Laporan Omset ikut berubah.',
      'Biaya dengan periode pemakaian dibagi rata per hari kalender hanya untuk rata-rata harian. Catatan transaksi tetap satu pada tanggal bayar.',
      'Laba kotor = omset − HPP barang − HPP packing. Hasil setelah biaya = laba kotor − biaya operasional, belum dikurangi rugi return.',
    ],
    catatan:
      'Laba kotor = omset − HPP barang − HPP packing, sebelum potongan return. HPP packing diambil dari selisih HPP total kiriman, jadi tidak dihitung dua kali. Setiap pembayaran operasional dicatat satu kali di buku biaya. Periode pemakaian hanya dipakai untuk rata-rata harian, bukan untuk membagi transaksi. Hasil setelah biaya tercatat belum dikurangi rugi return dan bukan laba bersih.',
    tujuan: { tab: 'laporan', label: 'Laporan Omset' },
    tur: [{ id: 'tur-laporan-omset', label: 'Tonton tur: gambaran menu Laporan Omset' }],
  },  {
    nomor: 25,
    judul: 'Mencetak laporan omset',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Buka Laporan Omset dan pilih Bulan ini untuk laporan berjalan, atau Rentang sendiri untuk bulan yang ingin diarsipkan.',
      'Periksa periode yang tertera, angka omset, HPP barang, HPP packing, biaya operasional, dan hasil setelah biaya tercatat. Biaya yang dihitung mencakup gaji, iklan, dan pembelian alat yang dicatat. Rugi return belum dihitung, jadi angka ini bukan laba bersih.',
      'Tekan Cetak laporan, lalu pilih printer atau Simpan sebagai PDF.',
    ],
    efek: ['Cetak hanya membuat keluaran printer atau PDF dari periode yang dipilih. Angka laporan tidak berubah.'],
    catatan: 'Cetak mengikuti periode yang dipilih dan tidak mengubah perhitungan maupun angka pada laporan.',
    tujuan: { tab: 'laporan', label: 'Laporan Omset' },
  },  {
    nomor: 26,
    judul: 'Fitur karyawan terbaru',
    status: 'Tersedia di kode/demo',
    langkah: [
      'Jenis karyawan ada empat: Bulanan, Borongan, Harian, dan Campuran. Pilih sesuai cara bayar pegawai.',
      'Karyawan Campuran bisa harian pada hari tertentu dan borongan pada hari lain. Saat absensi, centang Borongan pada barisnya untuk hari borongan; biarkan kosong untuk hari harian. Karyawan campuran tidak bisa ditandai supir/kernet.',
      'Centang Supir/kernet dan isi Uang makan untuk pegawai yang bisa bertugas sebagai supir/kernet. Nominal ini menjadi uang makan satu hari saat dia bertugas sebagai supir/kernet.',
      'Ada dua tipe gaji supir/kernet. Tipe 1: gaji supir sama dengan gaji harian produksi. Contoh, gaji harian Rp10.000; saat menjadi supir, upahnya Rp10.000 ditambah uang makan. Kosongkan Gaji supir/kernet per hari untuk tipe ini. Tipe 2: gaji supir lebih besar dari gaji harian. Contoh, gaji harian Rp10.000 dan Gaji supir/kernet per hari diisi Rp20.000 (2 kali gaji harian); saat menjadi supir, upahnya Rp20.000 ditambah uang makan. Gaji harian tetap dipakai pada hari dia tidak bertugas sebagai supir. Setelah data tersimpan, status Supir/kernet bisa dimatikan atau dihidupkan lagi lewat tombol di detail karyawan. Nominal Uang makan dan Gaji supir/kernet tetap tersimpan.',
      'Isi Gaji harian dan Tarif lembur (opsional) untuk Borongan, Harian, dan Campuran. Tarif lembur berlaku jika ada jam lembur.',
      'Harga borongan per jenis barang diatur di Detail karyawan, bagian Harga per jenis barang. Isi Nama barang dan Harga (Rp), lalu tekan Tambah. Harga ini dipakai untuk absensi harian borongan, bukan untuk upah kelompok.',
      'Jenis karyawan bisa diganti lewat tombol Ubah pada daftar karyawan di Data karyawan. Pilih Jenis baru, misalnya Harian menjadi Borongan, lalu tekan Simpan. Untuk karyawan Harian yang menjadi Borongan, tambahkan dulu nama barang dan harganya di Harga per jenis barang.',
      'Saat absensi harian untuk karyawan Borongan atau Campuran dengan Jenis hari Borongan, pilih Barang borongan lalu isi Jumlah barang. Tekan Tambah barang untuk mencatat barang lain di hari yang sama.',
      'Nominal tiap barang dan totalnya tampil di bawah baris. Pilih Tanpa barang dikerjakan bila tidak ada hasil.',
      'Rincian absensi dibuka dari Rekap absensi. Atur rentang tanggal, lalu tekan Lihat pada baris karyawan. Rincian muncul sebaris di bawah namanya, berisi tanggal, status, jam kerja, lembur, dan hasil borongan (barang × harga).',
      'Rekap absensi punya dua tampilan: Per karyawan dan Per tanggal. Pilih Per tanggal untuk melihat semua karyawan pada tiap tanggal dalam rentang itu, lengkap dengan status, jam kerja, lembur, dan keterangan. Tampilan Per karyawan tetap tersedia untuk melihat jumlah hari dan upah tiap karyawan.',
      'Tekan Unduh CSV untuk Excel di Rekap absensi untuk menyimpan rekap pada rentang tanggal terpilih. File berisi rincian per tanggal, rekap per karyawan, dan total upah serta lembur.',
      'Karyawan yang ditandai Supir/kernet bisa bertugas sebagai supir/kernet pada hari tertentu saja. Saat absensi harian dan karyawan itu masuk, centang Supir/kernet di barisnya untuk hari itu. Biarkan kosong bila hari itu dia bekerja sebagai karyawan produksi.',
      'Upah hari itu memakai Gaji supir/kernet per hari bila diisi. Bila kosong, upah memakai gaji harian biasa. Uang makan tetap ditambahkan terpisah. Uang makan hanya diberikan pada hari yang dicentang. Hari yang tidak hadir tidak mendapat uang makan.',
      'Rekap borongan (bagian Rekap borongan) menampilkan per karyawan jumlah barang yang dikerjakan, hari borongan, dan upah borongannya pada rentang tanggal yang dipilih. Sumbernya absensi harian borongan dan upah kelompok mingguan yang periodenya beririsan. Gaji harian terpisah di Rekap absensi.',
      'Rekap absensi juga menampilkan kolom Upah dan Lembur tiap karyawan pada rentang tanggal yang dipilih. Upah dihitung dari data karyawan dan absensi: Bulanan = gaji bulanan ÷ hari kerja, Harian = gaji harian, Borongan = hasil barang × harga, Campuran mengikuti jenis hari.',
      'Hari supir/kernet memakai Gaji supir/kernet per hari bila diisi, atau gaji harian biasa bila kosong. Hari setengah dihitung setengah upah, izin dibayar tetap dihitung, dan tanpa upah atau tidak dijadwalkan tidak dihitung.',
      'Uang makan dari hari supir/kernet ikut digabung ke Upah dan diberi keterangan "termasuk uang makan". Rincian tiap hari dan file CSV juga menandai hari supir/kernet beserta uang makannya. Baris Total memuat total upah (termasuk uang makan), lembur, dan total gaji pada rentang itu.',
      'Borongan kelompok diatur di bagian Borongan kelompok pada halaman Absensi Karyawan. Tekan Tambah kelompok, isi Nama kelompok, lalu pilih anggota dari daftar karyawan dengan jenis Borongan atau Campuran (anggota harus terdaftar dulu di daftar karyawan), pilih satu Leader, lalu Simpan kelompok. Tekan Tambah anggota untuk menambah baris. Kelompok yang masih punya catatan mingguan tidak bisa dihapus; hapus catatan mingguannya dulu.',
      'Untuk upah kelompok, pilih Kelompok dan Bulan gajian. Isi Total pendapatan kelompok (Rp) untuk bulan itu. Bagian Barang produksi kelompok boleh dikosongkan; tekan Tambah barang bila ingin mencatat nama barang dan jumlah yang dikerjakan kelompok pada bulan itu, atau ikon tempat sampah untuk menghapus baris. Lalu isi Hari masuk tiap anggota. Upah tiap anggota dihitung otomatis: total pendapatan kelompok ÷ total hari masuk semua anggota × hari masuk anggota itu. Tekan Simpan upah kelompok.',
      'Sisa pembulatan upah (beberapa rupiah) dibebankan ke anggota terakhir yang punya hari masuk, jadi jumlah upah semua anggota selalu sama dengan total pendapatan kelompok.',
      'Setelah Simpan upah kelompok, hari masuk dan upah tiap anggota juga tampil di tabel Rekap borongan saat rentang tanggalnya beririsan dengan bulan gajian. Tekan Detail pada baris karyawan untuk melihat rinciannya.',
      'Satu kelompok hanya punya satu catatan untuk tiap bulan gajian. Simpan ulang pada bulan yang sama untuk memperbarui. Riwayat upah kelompok hanya menampilkan catatan kelompok yang sedang dipilih. Tekan Pilih pada kartu kelompok atau ganti Kelompok di formulir untuk melihat riwayat kelompok lain. Tekan Lihat untuk melihat barang produksi kelompok bila diisi, hari masuk, dan upah tiap anggota, atau Hapus untuk membatalkan catatan.',
      'Saat upah kelompok disimpan, totalnya otomatis tercatat di menu Biaya Operasional dengan kategori Gaji borongan pada tanggal akhir bulan gajian. Menyimpan ulang catatan upah memperbarui nominalnya, dan menghapus catatan upah ikut menghapus biaya itu. Catatan otomatis ini tidak perlu dihapus atau dicatat ulang manual.',
      'Bonus dan THR dicatat di Rekap Gaji pada bagian Catat gaji dan biaya karyawan dengan memilih Jenis Bonus karyawan atau THR karyawan. Di Biaya Operasional keduanya tampil sebagai bonus karyawan dan THR karyawan.',
      'Hari kerja sebulan bisa dihitung otomatis dengan tombol Hitung (26 hari + jumlah Minggu pada bulan itu).',
      'Absensi harian hanya menampilkan karyawan Bulanan, Harian, dan Campuran. Karyawan Borongan diabsen lewat Upah kelompok. Gaji Borongan dan Harian dicatat lewat Rekap Gaji. Pencarian nama menampilkan daftar vertikal yang rapi, hanya nama.',
      'Di halaman yang bagiannya bisa dibuka-tutup, semua bagian selalu mulai tertutup saat menu dibuka. Tekan judul bagian untuk membukanya. Membuka satu bagian menutup bagian lain.',
      'Total uang di Rekap Absensi dan Rekap Gaji bisa berbeda. Rekap Absensi hanya menghitung upah kehadiran, lembur, dan uang makan supir/kernet. Rekap Gaji menambah reward, tunjangan, bonus, THR, dan gaji tercatat, lalu mengurangi potongan. Gaji bulanan baru tampil bila absensi lengkap; bila belum lengkap, Rekap Gaji menampilkan upah harian yang sudah terkumpul pada kolom Gaji dibayar.',
    ],
    efek: [
      'Jenis karyawan menentukan cara upah dihitung: Bulanan = gaji bulanan ÷ hari kerja, Harian = gaji harian, Borongan = barang × harga per pcs, Campuran mengikuti Jenis hari.',
      'Persentase Reward MK, tunjangan divisi, dan Gaji TK yang diisi di Pengaturan reward dipakai di Rekap Gaji. Reward MK = dana bonus bulanan × persen Reward MK; tunjangan divisi = dana bonus × persen tunjangan divisi; Gaji TK = dana bonus × persen Gaji TK, hanya bila masa kerja lebih dari 6 bulan.',
      'Tarif lembur per jam menambah gaji dibayar sesuai jam lembur di absensi. Hari setengah dihitung setengah upah; tanpa upah tidak dihitung.',
      'Centang Supir/kernet menambah uang makan pada hari itu dan memakai Gaji supir/kernet per hari bila diisi. Hari tidak hadir tidak mendapat uang makan.',
      'Upah kelompok dihitung dari total pendapatan kelompok dibagi menurut hari masuk anggota. Totalnya tercatat otomatis di Biaya Operasional sebagai Gaji borongan pada tanggal akhir bulan gajian. Simpan ulang memperbarui nominal; hapus catatan upah ikut menghapus biaya itu. Upah kelompok juga ikut tampil di Rekap borongan per anggota.',
      'Bonus dan THR yang dicatat masuk ke Total diterima karyawan dengan nama yang sama di Rekap Gaji.',
      'Bagian yang mulai tertutup tidak menampilkan isinya sampai judulnya ditekan. Hanya satu bagian yang bisa terbuka sekaligus.',
      'Keterangan di bawah tabel Rekap Absensi dan Rekap Gaji menjelaskan perbedaan total uang keduanya.',
    ],
    catatan:
      'Upah borongan kelompok dicatat sekali per periode sebagai Gaji borongan, jadi jangan catat upah yang sama lagi secara manual.',
    tujuan: { tab: 'absensi', label: 'Absensi Karyawan' },
    demo: [
      { id: 'harian-supir', label: 'Tonton panduan: harian → supir, gaji sama dengan harian' },
      { id: 'harian-supir-naik', label: 'Tonton panduan: harian → supir, gaji supir 2 kali harian' },
      { id: 'harian-borongan', label: 'Tonton panduan: karyawan harian → borongan' },
      { id: 'campuran-borongan', label: 'Tonton panduan: karyawan campuran → borongan' },
    ],
  },  {
    nomor: 27,
    judul: 'Melihat rekap gaji bulanan',
    status: 'Tersedia',
    langkah: [
      'Buka menu Rekap Gaji, lalu pilih periode di bagian atas. Pilih Bulanan untuk satu bulan kalender, atau Rentang tanggal untuk periode gaji seperti 24 Oktober sampai 23 November.',
      'Bila memakai Rentang tanggal, isi Tanggal mulai dan Tanggal selesai. Aplikasi mengisi pola 24 bulan sebelumnya sampai 23 bulan terpilih; ubah tanggalnya bila periode toko berbeda. Dana bonus memakai bulan tanggal selesai. Periode yang sama tampil di tabel dan slip gaji.',
      'Periksa tabel per karyawan: gaji pokok, hari kerja, tanpa upah, setengah hari, hadir, izin dibayar, lembur, gaji dibayar, reward masa kerja, tunjangan divisi, Gaji TK, reward kinerja, potongan, total diterima, dan nominal yang tercatat di biaya operasional.',
      'Isi Total dana bonus bulanan (Rp) dengan total dana bonus untuk karyawan bulan itu, bukan per orang. Contoh: 10.000.000. Lalu tekan Simpan dana bonus. Reward MK, tunjangan divisi, dan Gaji TK dihitung otomatis dari dana bonus dikali persentase karyawan. Kalau tidak ada bonus, kolom dibiarkan kosong.',
      'Atur Tanggal masuk dan persentase Reward MK, tunjangan divisi, serta Gaji TK di menu Absensi Karyawan pada bagian Pengaturan reward. Gaji TK hanya dihitung bila masa kerja lebih dari 6 bulan sejak tanggal masuk. Dana bonus yang sudah terisi hanya bisa diubah atau dihapus master.',
      'Gaji bulanan, borongan, harian, dan campuran dihitung dari absensi pada periode itu. Gaji bulanan hanya tampil bila absensi lengkap; bila belum lengkap, kolom Gaji dibayar menampilkan upah yang sudah terkumpul. Borongan dihitung dari barang x harga, termasuk borongan kelompok per anggota.',
      'Anggota kelompok borongan harus karyawan terdaftar dengan jenis Borongan atau Campuran. Saat membuat kelompok, pilih anggota dari daftar karyawan, bukan ketik nama bebas. Upah kelompok per anggota baru muncul di Rekap Gaji bila namanya sama persis dengan karyawan terdaftar.',
      'Semua hasilnya bisa disimpan ke Biaya Operasional dengan tombol Simpan ke Biaya Operasional di bagian paling bawah Rekap Gaji.',
      'Kolom Total diterima menjumlahkan gaji dibayar (atau gaji tercatat untuk borongan, harian, dan campuran) ditambah reward masa kerja, tunjangan divisi, Gaji TK, reward kinerja, bonus, dan THR, lalu dikurangi potongan. Bila dana bonus belum diisi, reward memakai catatan biaya operasional.',
      'Bagian Catat gaji dan biaya karyawan ada di atas tabel rekap. Pilih Jenis, isi datanya, lalu tekan Simpan. Catatan yang disimpan tampil di tabel Rekap gaji bulanan di bawah. Untuk potongan, pilih Potongan Kasbon, Rokok, Warung, Terlambat, atau Potongan lain, pilih Karyawan, isi Nominal dan Tanggal, lalu tekan Simpan.',
      'Untuk bonus, THR, reward masa kerja, tunjangan divisi, reward kinerja, gaji borongan, gaji harian, dan uang jalan, pilih jenisnya di kolom Jenis yang sama. Pilih Karyawan bila perlu, isi Nominal, Tanggal, dan Keterangan (nama karyawan bila perlu), lalu tekan Simpan. Kategori gaji dan perjalanan tidak ada di menu Biaya Operasional; catatan lama tetap tampil di riwayat.',
      'Untuk menyimpan gaji di rekap ke Biaya Operasional, gulir ke bagian paling bawah Rekap gaji bulanan, lalu tekan tombol Simpan ke Biaya Operasional di bawah tabel dan keterangannya. Hanya gaji yang belum tercatat yang disimpan, jadi tidak dobel. Yang sudah tercatat penuh dilewati otomatis.',
      'Biaya Operasional menyimpan sisa gaji sebagai satu catatan bernama gaji karyawan. Input manual jenis Gaji & perjalanan tidak tersedia lagi di Biaya Operasional; gaji karyawan hanya disimpan otomatis dari Rekap Gaji.',
      'Bila catatan lama Gaji & perjalanan masih ada, nilainya terbaca sebagai gaji tercatat dan tidak digandakan dengan upah terakumulasi. Karyawan non-bulanan menampilkan gaji tercatat bila lebih dari 0, lalu upah terakumulasi pada kolom GAJI DIBAYAR.',
      'Tekan Slip pada baris karyawan untuk melihat rincian penghasilan dan potongan pada periode itu. Potongan tampil per jenis: Kasbon, Rokok, Warung, Terlambat, dan Potongan lain, ditambah potongan absensi bila ada. Di dalam slip, tekan Cetak untuk mencetak slip gaji. Tutup slip dengan tombol Tutup atau tombol Escape.',
    ],
    efek: [
      'Persentase Reward MK di Absensi Karyawan dikalikan dana bonus bulanan. Contoh: dana bonus Rp10.000.000 dan Reward MK 5% menghasilkan reward masa kerja Rp500.000 di Rekap Gaji.',
      'Persentase tunjangan divisi dikalikan dana bonus dan masuk ke tunjangan divisi. Persentase Gaji TK juga dikalikan dana bonus, tetapi hanya dihitung bila masa kerja lebih dari 6 bulan sejak tanggal masuk.',
      'Reward otomatis dari dana bonus menggantikan reward masa kerja atau tunjangan divisi yang tercatat manual bila nilainya lebih dari nol. Bila dana bonus belum diisi, reward memakai catatan biaya operasional.',
      'Gaji bulanan hanya dihitung bila jumlah hari kerja di absensi sama dengan hari kerja terjadwal. Potongan absensi = gaji bulanan − gaji kotor. Gaji dibayar = gaji kotor + lembur.',
      'Tombol Simpan ke Biaya Operasional menyimpan selisih antara Total diterima dan yang sudah tercatat ke Biaya Operasional untuk tiap karyawan. Karyawan yang sudah tercatat penuh dilewati. Angka biaya operasional ikut bertambah.',
      'Potongan karyawan mengurangi Total diterima karyawan dengan nama yang sama di Keterangan. Bila Keterangan kosong, nama karyawan yang dipilih yang dipakai. Potongan tidak dicatat sebagai biaya.',
      'Jenis bonus, THR, dan upah lain menambah kolom sesuai jenisnya untuk karyawan dengan nama di Keterangan. Bonus, THR, dan reward kinerja masuk Total diterima; gaji borongan, gaji harian, dan uang jalan masuk gaji tercatat; semua tercatat sebagai biaya operasional. Gaji karyawan dari Rekap Gaji disimpan sebagai satu catatan gaji karyawan di Biaya Operasional.',
      'Ganti periode mengubah perhitungan tanpa mengubah data absensi atau biaya. Dana bonus selalu memakai bulan tanggal selesai.',
    ],
    catatan:
      'Dana bonus bulanan disimpan per bulan. Rentang tanggal hanya mengubah periode hitung, bukan data absensi atau biaya. Tombol Simpan di bagian Catat gaji dan biaya karyawan dipakai untuk potongan dan biaya gaji lain. Tombol Simpan ke Biaya Operasional di bagian paling bawah Rekap gaji bulanan dipakai untuk menyimpan gaji rekap.',
    tujuan: { tab: 'rekap-gaji', label: 'Rekap Gaji' },
    tur: [
      { id: 'tur-rekap-gaji', label: 'Tonton tur: gambaran menu Rekap Gaji' },
      { id: 'tur-biaya-operasional', label: 'Tonton tur: gambaran menu Biaya Operasional' },
    ],
  },  {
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
    efek: [
      'Absensi, potongan, dan reward kinerja periode itu untuk karyawan di file diganti. Data lama dihapus lalu diisi ulang, jadi impor ulang tidak menggandakan nominal.',
      'Persentase Reward MK (Reward MK 1 + Reward MK 2), tunjangan divisi, Gaji TK, dan tanggal masuk ikut diperbarui, jadi perhitungan reward di Rekap Gaji memakai nilai baru.',
      'Dana bonus bulan tanggal selesai diganti. Kategori biaya lain dan karyawan di luar file tidak berubah.',
      'Pulihkan impor terakhir mengembalikan data lama hanya jika periode Rekap Gaji sama persis dengan periode impor.',
    ],
    catatan:
      'Impor Excel mengganti data payroll periode itu untuk karyawan yang ada di file, bukan menambah. Isinya: karyawan (divisi, tanggal masuk, persentase Reward MK dari Reward MK 1 + Reward MK 2, tunjangan divisi, dan Gaji TK), absensi harian, dana bonus bulanan, potongan dari bagian POTONGAN di slip (Kasbon, Rokok, Warung, Terlambat, atau Potongan lain), dan Reward Kinerja dan Kehadiran. Data karyawan lain dan biaya operasional jenis lain tidak diubah, kecuali opsi ganti semua karyawan dicentang. File .xls lama harus disimpan ulang sebagai .xlsx. Impor hanya untuk akun master.',
    tujuan: { tab: 'rekap-gaji', label: 'Rekap Gaji' },
  },  {
    nomor: 29,
    judul: 'Memuat ulang aplikasi',
    status: 'Tersedia di kode',
    langkah: [
      'Tekan Muat ulang pada bagian atas halaman.',
      'Baca peringatannya. Simpan atau salin isian yang masih diperlukan sebelum memilih Lanjutkan.',
      'Pilih OK untuk lanjut. Pilih Batal untuk tetap di halaman dan mempertahankan isian.',
    ],
    efek: ['Muat ulang membuang isian yang belum disimpan. Data yang sudah tersimpan tidak berubah.'],
    catatan: 'Tombol ini selalu meminta konfirmasi karena muat ulang membuang isian yang belum disimpan.',
  },  {
    nomor: 30,
    judul: 'Panduan animasi: aplikasi bergerak sendiri',
    status: 'Tersedia',
    langkah: [
      'Buka menu Tutorial, lalu buka poin yang punya tombol Tonton panduan, misalnya Poin 26 (Fitur karyawan terbaru), dan tekan tombolnya.',
      'Aplikasi lalu bergerak sendiri. Kursor pink membuka menu Absensi Karyawan, memilih karyawan dari daftar, lalu mengisi form Ubah karyawan atau Absensi harian langkah demi langkah.',
      'Panduan supir tipe 1 membiarkan Gaji supir/kernet per hari kosong (upah = gaji harian + uang makan), sedangkan panduan supir tipe 2 mengisi Gaji supir/kernet per hari 2 kali gaji harian (upah = gaji supir + uang makan). Keduanya mengisi Uang makan lalu mencentang Supir/kernet di absensi hari itu. Panduan harian ke borongan mengganti Jenis menjadi Borongan, menambah Nama barang dan Harga, lalu memilih barang dan Jumlah barang di absensi. Panduan campuran mencentang Borongan di absensi, memilih barang, dan mengisi jumlahnya.',
      'Di layar sempit, kursor membuka lembar Menu di bawah dulu untuk pindah ke Absensi Karyawan atau kembali ke Tutorial.',
      'Setelah selesai, kursor membuka menu Tutorial lagi dan panduan berhenti. Data contoh tidak benar-benar disimpan. Tekan Tutup kapan saja untuk menghentikan panduan.',
    ],
    efek: [
      'Pengguna bisa melihat contoh langkah langsung di dalam menu aplikasi tanpa mengubah data toko.',
    ],
    tujuan: { tab: 'absensi', label: 'Absensi Karyawan' },
  }
]
