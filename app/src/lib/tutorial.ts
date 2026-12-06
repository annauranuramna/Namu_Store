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

export const PANDUAN_24: readonly PoinTutorial[] = [
  {
    nomor: 1,
    judul: 'Menghitung bahan per kemasan',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan → Input Bahan Barang.',
      'Pada Cara pakai, pilih Dihitung per kemasan. Isi jumlah produk yang dihasilkan dari satu kemasan, lalu simpan.',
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
      'Ketik sedikitnya dua huruf pada Cari bahan. Untuk packing, pilih Input Bahan Packing dan gunakan Cari bahan packing.',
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
    ],
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 5,
    judul: 'Memakai satu entri untuk beberapa fungsi',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan → Input Bahan Barang dan pilih lokasi pemakaian di bagian Penggunaan barang.',
      'Gunakan entri bahan yang sama di komposisi produksi dan Template Paket jika stoknya harus menyatu.',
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
      'Buka Produksi dan pilih Proses Barang 1, 2, atau 3.',
      'Buat nama dan komposisi barang, lalu simpan prosesnya.',
      'Untuk menambah stok hasilnya, buka Catat produksi, isi tanggal dan jumlah, lalu simpan.',
    ],
    tujuan: { tab: 'produksi', label: 'Produksi' },
  },
  {
    nomor: 9,
    judul: 'Mencatat beberapa barang masuk sekaligus',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan, lalu pilih Input Bahan Barang, Input Bahan Packing, atau Input Barang Jadi.',
      'Isi satu barang. Tekan Tambah baris untuk menyiapkan barang berikutnya, lalu simpan.',
    ],
    catatan: 'Impor langsung dari Excel belum tersedia. Tambah stok untuk bahan atau packing tetap mencatat satu barang setiap kali.',
    tujuan: { tab: 'bahan', label: 'Daftar Bahan' },
  },
  {
    nomor: 10,
    judul: 'Menambah barang jadi beli tanpa produksi',
    status: 'Tersedia',
    langkah: [
      'Buka Daftar Bahan → Input Barang Jadi.',
      'Isi tanggal beli, nama, jumlah, harga beli/HPP, dan harga jual. Tekan Simpan.',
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
    catatan: 'Jenis komponen mengikuti tingkat proses; tidak semua sumber tersedia di setiap tingkat.',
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
      'Buka Pengeluaran Packing.',
      'Isi tanggal dan catatan, lalu pilih bahan serta jumlah pada tiap baris. Tekan Tambah baris untuk bahan lain.',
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
      'Buka Data Pengiriman → Daftar Kirim. Isi pembeli, produk, jumlah, harga jual, dan template paket bila dipakai.',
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
    status: 'Perlu diskusi',
    langkah: [
      'Untuk mencatat barang kembali, buka Data Return.',
      'Pilih kiriman dan jumlah barang return pada halaman tersebut.',
    ],
    catatan: 'Pertanyaan poin ini tentang posisi menu. Saat ini return tersedia di menu tersendiri, Data Return.',
    tujuan: { tab: 'return', label: 'Data Return' },
  },
  {
    nomor: 18,
    judul: 'Membagi barang return ke beberapa tindakan',
    status: 'Tersedia',
    langkah: [
      'Buka Data Return, pilih kiriman dan jumlah barang return.',
      'Untuk tiap bahan, bagi jumlahnya ke Simpan stok, Buang, atau Perbaiki. Pastikan total pembagian sama dengan jumlah total.',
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
      'Pilih Bahan setengah jadi bila barangnya cukup dicatat sebagai komponen ½ jadi, atau Bahan & kemasan (diurai sampai bahan) bila bahannya juga harus ikut tercatat. Keduanya membuka tabel Detail Return Barang.',
      'Contoh sederhana: kirim 3 Celengan Kaleng, semuanya balik. Di baris Celengan Kaleng isi Masuk 3, lalu bagi Baik 2, Buang 1, Sisa turun 0. Simpan. Isi di bawahnya tidak perlu diisi karena barangnya disimpan utuh.',
      'Kalau isinya juga mau dibuang, sisakan barangnya. Isi Baik 1, Buang 1, Sisa turun 1. Baris isi barang itu lalu muncul di bawah: 2 kaleng tipis dan 1 lem. Bagi lagi di baris itu, misalnya kaleng tipis Baik 2 dan lem Buang 1.',
      'Aturannya cuma dua: barang yang belum diputuskan turun satu tingkat ke bawah, dan tingkat paling bawah (bahan) wajib pas. Total Baik + Rusak + Buang harus sama dengan jumlah yang tersedia.',
      'Bagi Detail Return Kemasan dengan cara yang sama. Jumlah kemasan mengikuti catatan kiriman dan jumlah barang yang diretur.',
      'Tekan Simpan return. Baik masuk stok dengan HPP komponen yang tersimpan, Rusak menunggu perbaikan, dan Buang tercatat sebagai rejeck.',
    ],
    catatan:
      'Penguraian hanya tersedia jika komposisi lengkap tersimpan saat kiriman dicatat; tanpa itu pilihan yang tersisa hanya Barang setengah jadi (kiriman lama) atau barang jadi utuh. HPP komponen memakai catatan produksi terakhir saat kiriman dicatat, dan komponen ½ jadi tidak diurai lagi ke bahannya. Jumlah kemasan harus terbagi tepat sampai 0,001; sistem tidak membulatkan.',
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
      'Di Absensi Karyawan, tekan Tambah Baris untuk memasukkan beberapa nama. Pilih Bulanan atau Borongan. Untuk karyawan Bulanan, isi gaji, hari kerja sesuai jadwal sebulan, dan tarif lembur per jam. Tarif ini berlaku untuk semua nama pada baris; ubah rincian per orang dari daftar jika berbeda. Karyawan Borongan tidak perlu absensi.',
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
]
