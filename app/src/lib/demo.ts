/*
 * Mode demo: data dan hasil input disimpan di perangkat ini saja (localStorage),
 * tidak pernah dikirim ke Supabase atau Google Drive. Build demo berisi contoh stok
 * Celengan Kaleng dan Celengan Kayu. Mode demo dari aplikasi utama tetap mulai kosong.
 * Fixture uji otomatis dimuat lewat window.namuDemo.contoh.
 */

import { DEMO_BAWAAN, KUNCI_DEMO, peranDemo } from './mode'

type Baris = Record<string, any>
type Galat = { message: string; code?: string } | null
type Hasil = { data: any; error: Galat }
type Filter = (baris: Baris) => boolean
type Urutan = { kolom: string; naik: boolean }
type Operasi = 'pilih' | 'tambah' | 'ubah' | 'hapus'

function buatGalat(pesan: string, kode?: string) {
  const galat = new Error(pesan) as Error & { code?: string }
  if (kode) galat.code = kode
  return galat
}

function bungkusGalat(e: unknown): Galat {
  const kode = e instanceof Error && 'code' in e ? String((e as Error & { code?: string }).code ?? '') : ''
  return {
    message: e instanceof Error ? e.message : 'Data demo gagal diproses.',
    ...(kode ? { code: kode } : {}),
  }
}

function salin(baris: Baris) {
  const hasil = { ...baris }
  // paket_sisa objek bersarang; salinan dangkal akan ikut berubah kalau aslinya disunting.
  if (hasil.paket_sisa && typeof hasil.paket_sisa === 'object') {
    hasil.paket_sisa = { ...hasil.paket_sisa }
  }
  return hasil
}

function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

// Pembulatan rupiah: dua desimal, sama seperti kolom numeric(16,2) di database.
function uang(n: number) {
  return Math.round(n * 100) / 100
}

// Angka di pesan memakai koma, seperti fun.angka_id() di database.
function angkaId(n: number) {
  return String(bulat(Math.round(n * 1e6) / 1e6)).replace('.', ',')
}

function banding(a: unknown, b: unknown, naik: boolean) {
  const kiri = a ?? ''
  const kanan = b ?? ''
  let hasil = 0
  if (typeof kiri === 'number' && typeof kanan === 'number') hasil = kiri - kanan
  else hasil = String(kiri).localeCompare(String(kanan), 'id')
  return naik ? hasil : -hasil
}

// Tanggal hari ini menurut jam perangkat, format kolom date.
function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

type SimpananDemo = {
  versi: 1
  contoh_sekolah?: boolean
  nomor: number
  profil: Baris[]
  // Tabel produksi belum ada di simpanan lama, jadi boleh hilang saat dibaca kembali.
  bahan?: Baris[]
  bahan_pecahan?: Baris[]
  kategori_bahan?: Baris[]
  lapisan_bahan?: Baris[]
  packing?: Baris[]
  packing_pecahan?: Baris[]
  kategori_packing?: Baris[]
  lapisan_packing?: Baris[]
  template_packing?: Baris[]
  template_packing_bagian?: Baris[]
  template?: Baris[]
  template_bahan?: Baris[]
  produksi?: Baris[]
  produksi_bahan?: Baris[]
  produksi_packing?: Baris[]
  produksi_setengah?: Baris[]
  rejeck_bahan?: Baris[]
  pengiriman?: Baris[]
  pengiriman_barang?: Baris[]
  return_barang?: Baris[]
  return_bagian?: Baris[]
  // Catatan stock opname (migrasi 0038). Simpanan lama belum punya kuncinya.
  penyesuaian_stok_barang?: Baris[]
  // Permintaan izin ubah/hapus SO (migrasi 0044). Simpanan lama belum punya kuncinya.
  permintaan_ubah_so?: Baris[]
  // Permintaan izin ubah/hapus tabel lain (migrasi 0046). Simpanan lama belum punya kuncinya.
  permintaan_izin_tabel?: Baris[]
}

function bacaSimpananDemo(): SimpananDemo | null {
  try {
    const mentah = localStorage.getItem(KUNCI_DEMO)
    if (!mentah) return null
    const data = JSON.parse(mentah) as SimpananDemo
    if (!data || data.versi !== 1 || !Number.isFinite(data.nomor)) return null
    if (!Array.isArray(data.profil)) return null
    return data
  } catch {
    return null
  }
}

export function buatKlienDemo() {
  let nomor = 1000
  // Peran yang dipilih di bilah demo dipakai untuk meniru hak master dan staff.
  const adminSekarang = peranDemo() === 'admin'
  const uidSekarang = adminSekarang ? 'demo-admin' : 'demo-staff'
  const idBaru = (awalan: string) => `${awalan}-${++nomor}`
  const sekarang = Date.now()
  const hariLalu = (hari: number) => {
    const tanggal = new Date(sekarang - hari * 86_400_000)
    tanggal.setHours(9, 0, 0, 0)
    return tanggal.toISOString()
  }

  // Daftar bahan produksi: kategori bebas, kode unik, harga per satuan.
  const kategoriBahan: Baris[] = [
    { id: 'kbn-1', nama: 'Bahan Baku', dibuat_pada: hariLalu(6) },
    { id: 'kbn-6', nama: 'Cat', dibuat_pada: hariLalu(5) },
    { id: 'kbn-2', nama: 'Cetak', dibuat_pada: hariLalu(6) },
    { id: 'kbn-3', nama: 'Kaleng', dibuat_pada: hariLalu(6) },
    { id: 'kbn-5', nama: 'Kayu', dibuat_pada: hariLalu(4) },
  ]

  // Kategori bekal kirim dipisah dari kategori bahan produksi — dus, lakban dan label
  // tidak pernah masuk komposisi barang.
  const kategoriPacking: Baris[] = [
    { id: 'kpg-1', nama: 'Dus', dibuat_pada: hariLalu(5) },
    { id: 'kpg-2', nama: 'Pelindung', dibuat_pada: hariLalu(5) },
    { id: 'kpg-3', nama: 'Perekat', dibuat_pada: hariLalu(5) },
    { id: 'kpg-4', nama: 'Label', dibuat_pada: hariLalu(5) },
  ]

  // Cara pakai bahan ditentukan di sini, sama seperti kolom bahan di database:
  //   'piece'   = kebutuhannya per produk ditulis di template
  //   'kemasan' = satu kemasan dipakai sedikit-sedikit, di sini ditulis untuk berapa produk
  const bahan: Baris[] = [
    {
      id: 'bhn-kl-01',
      kategori: 'Kaleng',
      nama: 'Body Celengan Kaleng 10x12 cm',
      kode: 'BHN-KLK-01',
      harga: 3000,
      kuantitas: 96,
      satuan: 'buah',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(6),
    },
    {
      id: 'bhn-kl-02',
      kategori: 'Kaleng',
      nama: 'Tutup Kaleng Bundar 10 cm',
      kode: 'BHN-KLK-02',
      harga: 1200,
      kuantitas: 240,
      satuan: 'buah',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(6),
    },
    {
      id: 'bhn-ct-01',
      kategori: 'Cetak',
      nama: 'Stiker Logo Bundar 4 cm',
      kode: 'BHN-CTK-01',
      harga: 400,
      kuantitas: 1000,
      satuan: 'lembar',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(2),
    },
    {
      id: 'bhn-bb-01',
      kategori: 'Bahan Baku',
      nama: 'Resin Epoxy Set 1 kg',
      kode: 'BHN-BBK-01',
      harga: 85000,
      kuantitas: 6,
      satuan: 'set',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 12,
      dibuat_pada: hariLalu(1),
    },
    // Bahan simulasi celengan ka'bah: satu lembar triplek bisa dipotong jadi 10 bagian
    // (celengan mini), 5 bagian (bodi 20 cm), atau 2 bagian besar. Ukuran utama tersimpan
    // di kolom lama (10), ukuran lain di daftar pecahan di bawah.
    {
      id: 'bhn-tp-01',
      kategori: 'Kayu',
      nama: "Triplek Lwp 3 mm 120x240",
      kode: 'BHN-KYU-01',
      harga: 42000,
      kuantitas: 30,
      satuan: 'lembar',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 10,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-sk-01',
      kategori: 'Cetak',
      nama: "Stiker Ka'bah Cutting 10 cm",
      kode: 'BHN-CTK-02',
      harga: 1800,
      kuantitas: 600,
      satuan: 'lembar',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-lm-01',
      kategori: 'Bahan Baku',
      nama: 'Lem Fox Putih 1 kg',
      kode: 'BHN-BBK-02',
      harga: 18000,
      kuantitas: 8,
      satuan: 'kaleng',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 150,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-lm-02',
      kategori: 'Bahan Baku',
      nama: 'Lem Fox Putih 5 kg',
      kode: 'BHN-BBK-04',
      harga: 72000,
      kuantitas: 3,
      satuan: 'kaleng',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 750,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-bd-01',
      kategori: 'Bahan Baku',
      nama: 'Baud 3/8 x 2 cm + Mur',
      kode: 'BHN-BBK-03',
      harga: 350,
      kuantitas: 1200,
      satuan: 'set',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-pk-01',
      kategori: 'Bahan Baku',
      nama: 'Paku 3/8 x 40 mm',
      kode: 'BHN-BBK-05',
      harga: 18000,
      kuantitas: 12,
      satuan: 'kg',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      // Satuannya kilo tapi yang dibuang dihitung biji, jadi takaran ini yang
      // mengubah "30 paku cacat" jadi potongan stok 0,094 kg.
      isi_per_kemasan: 320,
      dibuat_pada: hariLalu(2),
    },
    {
      id: 'bhn-kd-01',
      kategori: 'Cetak',
      nama: 'Kertas Duplex Motif A3',
      kode: 'BHN-CTK-03',
      harga: 900,
      kuantitas: 400,
      satuan: 'lembar',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(3),
    },
    {
      id: 'bhn-cat-01',
      kategori: 'Cat',
      nama: 'Cat Air Merah 250 g',
      kode: 'BHN-CAT-01',
      harga: 12000,
      kuantitas: 14,
      satuan: 'kaleng',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 25,
      dibuat_pada: hariLalu(5),
    },
    {
      id: 'bhn-cat-02',
      kategori: 'Cat',
      nama: 'Cat Dasar Putih 250 g',
      kode: 'BHN-CAT-02',
      harga: 11000,
      kuantitas: 10,
      satuan: 'kaleng',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 25,
      dibuat_pada: hariLalu(5),
    },
    {
      id: 'bhn-cat-03',
      kategori: 'Cat',
      nama: 'Pernis Kayu 200 ml',
      kode: 'BHN-CAT-03',
      harga: 15000,
      kuantitas: 6,
      satuan: 'kaleng',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 20,
      dibuat_pada: hariLalu(5),
    },
    {
      id: 'bhn-gk-01',
      kategori: 'Kayu',
      nama: 'Gagang Kayu Silinder 8 cm',
      kode: 'BHN-KYU-02',
      harga: 1500,
      kuantitas: 80,
      satuan: 'buah',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(5),
    },
    {
      id: 'bhn-tl-01',
      kategori: 'Bahan Baku',
      nama: 'Tali Rami 3 mm',
      kode: 'BHN-BBK-06',
      harga: 8000,
      kuantitas: 20,
      satuan: 'roll',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 30,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-sk-02',
      kategori: 'Bahan Baku',
      nama: 'Sekrup Kecil 1 cm + Ring',
      kode: 'BHN-BBK-07',
      harga: 450,
      kuantitas: 500,
      satuan: 'set',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'bhn-fl-01',
      kategori: 'Bahan Baku',
      nama: 'Kain Flanel 30x30 cm',
      kode: 'BHN-BBK-08',
      harga: 3000,
      kuantitas: 60,
      satuan: 'lembar',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(3),
    },
  ]

  // Bekal kirim punya daftar sendiri: dipakai saat barang berangkat, hampir tidak pernah
  // kembali, dan tidak dihitung per biji seperti bahan produksi.
  const packing: Baris[] = [
    {
      id: 'pkg-du-01',
      kategori: 'Dus',
      nama: 'Kardus Box 20x20x20',
      kode: 'PKG-DUS-01',
      harga: 2500,
      kuantitas: 150,
      satuan: 'buah',
      cara_hitung: 'paket',
      paket_per_kemasan: 0,
      dibuat_pada: hariLalu(3),
    },
    {
      id: 'pkg-du-02',
      kategori: 'Dus',
      nama: 'Kardus Box 30x30x30',
      kode: 'PKG-DUS-02',
      harga: 4000,
      kuantitas: 90,
      satuan: 'buah',
      cara_hitung: 'paket',
      paket_per_kemasan: 0,
      dibuat_pada: hariLalu(3),
    },
    {
      id: 'pkg-bl-01',
      kategori: 'Pelindung',
      nama: 'Bubble Pack 50 cm',
      kode: 'PKG-BLB-01',
      harga: 1500,
      kuantitas: 120,
      satuan: 'roll',
      cara_hitung: 'kemasan',
      paket_per_kemasan: 6,
      dibuat_pada: hariLalu(5),
    },
    {
      id: 'pkg-la-01',
      kategori: 'Perekat',
      nama: 'Lakban Cokelat 2 inch',
      kode: 'PKG-LKB-01',
      harga: 9500,
      kuantitas: 18,
      satuan: 'roll',
      cara_hitung: 'kemasan',
      paket_per_kemasan: 4,
      dibuat_pada: hariLalu(3),
    },
    {
      id: 'pkg-lb-01',
      kategori: 'Label',
      nama: 'Label Thermal 100x150',
      kode: 'PKG-LBL-01',
      harga: 12000,
      kuantitas: 1,
      satuan: 'roll',
      cara_hitung: 'kemasan',
      paket_per_kemasan: 300,
      dibuat_pada: hariLalu(2),
    },
    {
      id: 'pkg-du-03',
      kategori: 'Dus',
      nama: 'Kardus Box 15x15x15',
      kode: 'PKG-DUS-03',
      harga: 2000,
      kuantitas: 60,
      satuan: 'buah',
      cara_hitung: 'paket',
      paket_per_kemasan: 0,
      dibuat_pada: hariLalu(3),
    },
    {
      id: 'pkg-bl-02',
      kategori: 'Pelindung',
      nama: 'Busa Lembaran 2 mm',
      kode: 'PKG-BLB-02',
      harga: 5000,
      kuantitas: 30,
      satuan: 'lembar',
      cara_hitung: 'kemasan',
      paket_per_kemasan: 10,
      dibuat_pada: hariLalu(4),
    },
    {
      id: 'pkg-lk-02',
      kategori: 'Perekat',
      nama: 'Solasi Bening 1 inch',
      kode: 'PKG-LKB-02',
      harga: 6000,
      kuantitas: 25,
      satuan: 'roll',
      cara_hitung: 'kemasan',
      paket_per_kemasan: 5,
      dibuat_pada: hariLalu(2),
    },
  ]

  // Template paket dirakit sekali, dipakai berkali-kali: "muat" isi satu paket, bagian-bagiannya
  // adalah bekal yang keluar tiap paket. Ada juga format campuran (dua ukuran dus sekaligus).
  const templatePacking: Baris[] = [
    { id: 'pkt-1', nama: 'Dus 20x20', muat: 6, dibuat_pada: hariLalu(3) },
    { id: 'pkt-2', nama: 'Dus 30x30', muat: 12, dibuat_pada: hariLalu(3) },
    { id: 'pkt-3', nama: 'Dus Besar + Isi Dus Kecil', muat: 18, dibuat_pada: hariLalu(2) },
    { id: 'pkt-4', nama: 'Dus 15x15', muat: 20, dibuat_pada: hariLalu(3) },
  ]

  const paketBagian: Baris[] = [
    { id: 'pkb-1', paket_id: 'pkt-1', packing_id: 'pkg-du-01', jumlah: 1, urutan: 1 },
    { id: 'pkb-2', paket_id: 'pkt-1', packing_id: 'pkg-la-01', jumlah: 0.15, urutan: 2 },
    // Label thermal 1 roll = 300 lembar: paket kecil (muat 6) cukup 1 lembar (0,003 roll),
    // paket besar (muat 12+) butuh 2 lembar (0,006 roll) — kali pakai 2 di template.
    { id: 'pkb-3', paket_id: 'pkt-1', packing_id: 'pkg-lb-01', jumlah: 0.003, urutan: 3 },
    { id: 'pkb-4', paket_id: 'pkt-2', packing_id: 'pkg-du-02', jumlah: 1, urutan: 1 },
    { id: 'pkb-5', paket_id: 'pkt-2', packing_id: 'pkg-bl-01', jumlah: 0.15, urutan: 2 },
    { id: 'pkb-6', paket_id: 'pkt-2', packing_id: 'pkg-la-01', jumlah: 0.25, urutan: 3 },
    { id: 'pkb-11', paket_id: 'pkt-2', packing_id: 'pkg-lb-01', jumlah: 0.006, urutan: 4 },
    { id: 'pkb-7', paket_id: 'pkt-3', packing_id: 'pkg-du-02', jumlah: 1, urutan: 1 },
    { id: 'pkb-8', paket_id: 'pkt-3', packing_id: 'pkg-du-01', jumlah: 1, urutan: 2 },
    { id: 'pkb-9', paket_id: 'pkt-3', packing_id: 'pkg-bl-01', jumlah: 0.2, urutan: 3 },
    { id: 'pkb-10', paket_id: 'pkt-3', packing_id: 'pkg-la-01', jumlah: 0.4, urutan: 4 },
    { id: 'pkb-12', paket_id: 'pkt-3', packing_id: 'pkg-lb-01', jumlah: 0.006, urutan: 5 },
    { id: 'pkb-13', paket_id: 'pkt-4', packing_id: 'pkg-du-03', jumlah: 1, urutan: 1 },
    { id: 'pkb-14', paket_id: 'pkt-4', packing_id: 'pkg-la-01', jumlah: 0.1, urutan: 2 },
    { id: 'pkb-15', paket_id: 'pkt-4', packing_id: 'pkg-lb-01', jumlah: 0.003, urutan: 3 },
  ]

  // Template contoh: kebutuhannya per produk hanya untuk bahan 'piece'. Bahan 'kemasan'
  // (resin, lem Fox) tidak menulis angka di template karena takarannya sudah ada di bahan —
  // kecuali bahan yang punya beberapa ukuran potongan: template menyimpan pilihannya di
  // per_kemasan (5 = seperlima lembar per produk, sama dengan 0,2 lembar seperti sebelumnya).
  // harga_jual = harga jual 1 pcs yang sudah diketahui pemilik, dipakai lagi di Catat produksi.
  // jenis bertingkat: 'jadi' (produk siap kirim: ½ jadi 3, bahan, packing, barang jadi beli), 'setengah3' (Proses
  // Barang 3: bahan/packing + ½ jadi 2), 'setengah2' (Proses Barang 2: bahan/packing + ½ jadi),
  // atau 'setengah' (Proses Barang 1: bahan/packing saja).
  const template: Baris[] = [
    { id: 'tpl-1', nama: 'Celengan Kaleng Motif', catatan: 'contoh template', jenis: 'jadi', harga_jual: 18000, dibuat_pada: hariLalu(1) },
    { id: 'tpl-2', nama: "Celengan Ka'bah 20 cm", catatan: 'body kayu siap + kardus', jenis: 'jadi', harga_jual: 20000, dibuat_pada: hariLalu(4) },
    { id: 'tpl-3', nama: "Celengan Ka'bah Mini 12 cm", catatan: 'varian kecil', jenis: 'jadi', harga_jual: 12000, dibuat_pada: hariLalu(4) },
    { id: 'tpl-4', nama: 'Body Celengan Kayu', catatan: '½ jadi: 1 lembar triplek jadi 5 bodi', jenis: 'setengah', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-5', nama: 'Celengan Kayu Rakit', catatan: 'rakit siap dari bodi ½ jadi 3', jenis: 'jadi', harga_jual: 28000, dibuat_pada: hariLalu(4) },
    { id: 'tpl-6', nama: 'Body Kaleng', catatan: '½ jadi: kaleng + tutup', jenis: 'setengah', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-7', nama: 'Kaleng Siap Motif', catatan: '½ jadi 2: body kaleng + stiker + busa', jenis: 'setengah2', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-8', nama: "Body Ka'bah 20 Siap", catatan: '½ jadi 2: body kayu + stiker + kardus', jenis: 'setengah2', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-9', nama: 'Body Mini', catatan: '½ jadi: 1 lembar triplek jadi 10 bodi', jenis: 'setengah', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-10', nama: 'Mini Siap', catatan: '½ jadi 2: body mini + stiker', jenis: 'setengah2', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-11', nama: 'Rakit Siap', catatan: '½ jadi 2: body kayu + stiker + baud', jenis: 'setengah2', harga_jual: 0, dibuat_pada: hariLalu(4) },
    // Proses Barang 3: merapikan hasil Proses Barang 2 sebelum dirakit jadi barang siap kirim.
    { id: 'tpl-12', nama: 'Kaleng Motif Siap Rakit', catatan: '½ jadi 3: kaleng siap motif', jenis: 'setengah3', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-13', nama: "Ka'bah 20 Siap Rakit", catatan: '½ jadi 3: body ka bah siap', jenis: 'setengah3', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-14', nama: 'Mini 12 Siap Rakit', catatan: '½ jadi 3: mini siap', jenis: 'setengah3', harga_jual: 0, dibuat_pada: hariLalu(4) },
    { id: 'tpl-15', nama: 'Kayu Siap Rakit', catatan: '½ jadi 3: rakit siap', jenis: 'setengah3', harga_jual: 0, dibuat_pada: hariLalu(4) },
  ]

  const templateBahan: Baris[] = [
    // Barang jadi merakit ½ jadi 3, tidak menyentuh bahan atau ½ jadi 2 langsung.
    { id: 'tbp-11', template_id: 'tpl-1', bahan_id: null, komponen_id: 'tpl-12', jumlah: 1, urutan: 1 },
    { id: 'tbp-12', template_id: 'tpl-2', bahan_id: null, komponen_id: 'tpl-13', jumlah: 1, urutan: 1 },
    { id: 'tbp-13', template_id: 'tpl-3', bahan_id: null, komponen_id: 'tpl-14', jumlah: 1, urutan: 1 },
    { id: 'tbp-51', template_id: 'tpl-5', bahan_id: null, komponen_id: 'tpl-15', jumlah: 1, urutan: 1 },
    // Proses Barang 1: body dari bahan saja.
    { id: 'tbp-41', template_id: 'tpl-4', bahan_id: 'bhn-tp-01', komponen_id: null, jumlah: null, per_kemasan: 5, urutan: 1 },
    { id: 'tbp-42', template_id: 'tpl-4', bahan_id: 'bhn-lm-01', komponen_id: null, jumlah: null, urutan: 2 },
    { id: 'tbp-43', template_id: 'tpl-4', bahan_id: 'bhn-bd-01', komponen_id: null, jumlah: 4, urutan: 3 },
    { id: 'tbp-61', template_id: 'tpl-6', bahan_id: 'bhn-kl-01', komponen_id: null, jumlah: 1, urutan: 1 },
    { id: 'tbp-62', template_id: 'tpl-6', bahan_id: 'bhn-kl-02', komponen_id: null, jumlah: 1, urutan: 2 },
    // Contoh bahan packing ikut masuk komposisi Proses Barang 1: busa 1 lembar untuk 10 body.
    { id: 'tbp-63', template_id: 'tpl-6', bahan_id: null, komponen_id: null, packing_id: 'pkg-bl-02', jumlah: 1, urutan: 3 },
    { id: 'tbp-91', template_id: 'tpl-9', bahan_id: 'bhn-tp-01', komponen_id: null, jumlah: null, per_kemasan: 10, urutan: 1 },
    { id: 'tbp-92', template_id: 'tpl-9', bahan_id: 'bhn-lm-01', komponen_id: null, jumlah: null, urutan: 2 },
    { id: 'tbp-93', template_id: 'tpl-9', bahan_id: 'bhn-bd-01', komponen_id: null, jumlah: 4, urutan: 3 },
    // Proses Barang 2: ½ jadi dari Proses Barang 1 + bahan finishing.
    { id: 'tbp-71', template_id: 'tpl-7', bahan_id: null, komponen_id: 'tpl-6', jumlah: 1, urutan: 1 },
    { id: 'tbp-72', template_id: 'tpl-7', bahan_id: 'bhn-ct-01', komponen_id: null, jumlah: 2, urutan: 2 },
    { id: 'tbp-73', template_id: 'tpl-7', bahan_id: 'bhn-bb-01', komponen_id: null, jumlah: null, urutan: 3 },
    { id: 'tbp-81', template_id: 'tpl-8', bahan_id: null, komponen_id: 'tpl-4', jumlah: 1, urutan: 1 },
    { id: 'tbp-82', template_id: 'tpl-8', bahan_id: 'bhn-sk-01', komponen_id: null, jumlah: 2, urutan: 2 },
    { id: 'tbp-83', template_id: 'tpl-8', bahan_id: 'bhn-kd-01', komponen_id: null, jumlah: 1, urutan: 3 },
    { id: 'tbp-101', template_id: 'tpl-10', bahan_id: null, komponen_id: 'tpl-9', jumlah: 1, urutan: 1 },
    { id: 'tbp-102', template_id: 'tpl-10', bahan_id: 'bhn-sk-01', komponen_id: null, jumlah: 1, urutan: 2 },
    { id: 'tbp-111', template_id: 'tpl-11', bahan_id: null, komponen_id: 'tpl-4', jumlah: 1, urutan: 1 },
    { id: 'tbp-112', template_id: 'tpl-11', bahan_id: 'bhn-sk-01', komponen_id: null, jumlah: 1, urutan: 2 },
    { id: 'tbp-113', template_id: 'tpl-11', bahan_id: 'bhn-bd-01', komponen_id: null, jumlah: 2, urutan: 3 },
    // Proses Barang 3: merapikan hasil Proses Barang 2.
    { id: 'tbp-121', template_id: 'tpl-12', bahan_id: null, komponen_id: 'tpl-7', jumlah: 1, urutan: 1 },
    { id: 'tbp-131', template_id: 'tpl-13', bahan_id: null, komponen_id: 'tpl-8', jumlah: 1, urutan: 1 },
    { id: 'tbp-141', template_id: 'tpl-14', bahan_id: null, komponen_id: 'tpl-10', jumlah: 1, urutan: 1 },
    { id: 'tbp-151', template_id: 'tpl-15', bahan_id: null, komponen_id: 'tpl-11', jumlah: 1, urutan: 1 },
  ]

  // Ukuran potongan tambahan untuk bahan/packing yang dihitung per kemasan. Ukuran utama
  // tetap kolom produk_per_kemasan / paket_per_kemasan di baris induk; yang di sini cuma
  // potongan-potongan lain (triplek: 10 utama, 5 dan 2 di sini).
  const bahanPecahan: Baris[] = [
    { id: 'bpc-1', bahan_id: 'bhn-tp-01', jumlah_bagian: 5, dibuat_pada: hariLalu(4) },
    { id: 'bpc-2', bahan_id: 'bhn-tp-01', jumlah_bagian: 2, dibuat_pada: hariLalu(4) },
  ]
  const packingPecahan: Baris[] = []

  const produksi: Baris[] = []
  const produksiBahan: Baris[] = []
  // Pemakaian bahan packing saat produksi (migrasi 0034). Dipotong dari lapisan packing,
  // sama seperti bekal kirim, dan biayanya ikut HPP.
  const produksiPacking: Baris[] = []
  // Catatan pemakaian ½ jadi per produksi: nama dan biaya dibekukan di barisnya, seperti
  // produksi_bahan. Stok ½ jadi = produksi masuk dikurangi baris ini dan kiriman.
  const produksiSetengah: Baris[] = []
  // Catatan bahan cacat/rusak. Seperti produksi_bahan, nama/satuan/harga dibekukan di barisnya.
  const rejeck: Baris[] = []
  // Satu catatan kirim = satu hari (kop-nya di `pengiriman`), isinya beberapa barang di
  // `pengirimanBarang`. Mencatat kirim tidak memotong stok bahan — yang dipotongnya stok
  // barang jadi, dan itu tidak disimpan di mana pun (lihat barangJadi() di bawah).
  const pengiriman: Baris[] = []
  const pengirimanBarang: Baris[] = []
  // Barang yang balik dari pembeli + tindakan per bahan.
  const returnBarang: Baris[] = []
  const returnBagian: Baris[] = []
  // Catatan stock opname barang jadi dan ½ jadi: jumlah bertanda plus nominalnya, sama
  // seperti tabel penyesuaian_stok_barang di database.
  const penyesuaianStok: Baris[] = []
  // Permintaan izin staff atas satu catatan SO; diputuskan master.
  const permintaanUbahSo: Baris[] = []
  // Permintaan izin ubah/hapus tabel lain (migrasi 0046).
  const permintaanIzinTabel: Baris[] = []

  // Stok disimpan sebagai lapisan: setiap kedatangan barang jadi satu lapisan dengan harganya
  // sendiri. Kuantitas dan harga di `bahan`/`packing` hanya angka yang dibaca layar — isinya
  // diturunkan dari lapisan, sama seperti pemicu di database. Yang paling tua dipakai lebih dulu.
  const lapisanBahan: Baris[] = []
  const lapisanPacking: Baris[] = []

  const profil: Baris[] = [
    { id: 'demo-admin', nama: 'Sari Wulandari', peran: 'admin', aktif: true },
    { id: 'demo-staff', nama: 'Bima Pratama', peran: 'staff', aktif: true },
    { id: 'demo-pending', nama: 'Nadia Putri', peran: 'staff', aktif: false },
  ]

  // Build demo punya contoh barang jadi yang siap dilihat. Mode "Coba demo" di aplikasi
  // utama tetap kosong agar pemilik bisa mulai mengisi datanya sendiri.
  const demoAwalDenganData = DEMO_BAWAAN && window.namuDemo?.gudang === true
  if (demoAwalDenganData) {
    template[0] = {
      ...template[0],
      nama: 'Celengan Kaleng',
      catatan: 'Kaleng 10 × 12 cm',
      harga_jual: 18000,
    }
    template[1] = {
      ...template[1],
      nama: 'Celengan Kayu',
      catatan: 'Kayu 20 cm',
      harga_jual: 25000,
    }
    // Template ketiga menjadi produk kecil: gantungan kunci kayu dengan tali rami.
    // Rantai tingkatnya ikut diganti: papan ½ jadi dari Proses Barang 1, lalu gantungan
    // siap ½ jadi 2 yang dirakit template barang jadi.
    template[2] = {
      ...template[2],
      nama: 'Gantungan Kunci Kayu',
      catatan: 'Kayu 5 cm + tali rami',
      harga_jual: 8000,
    }
    template[8] = {
      ...template[8],
      nama: 'Papan Gantungan',
      catatan: '½ jadi: 1 lembar triplek jadi 20 papan',
    }
    template[9] = {
      ...template[9],
      nama: 'Gantungan Siap',
      catatan: '½ jadi 2: papan + stiker + tali',
    }
    for (let i = templateBahan.length - 1; i >= 0; i--) {
      const id = String(templateBahan[i].template_id)
      if (id === 'tpl-9' || id === 'tpl-10') templateBahan.splice(i, 1)
    }
    templateBahan.push(
      { id: 'tbp-31', template_id: 'tpl-9', bahan_id: 'bhn-tp-01', komponen_id: null, jumlah: null, per_kemasan: 20, urutan: 1 },
      { id: 'tbp-32', template_id: 'tpl-9', bahan_id: 'bhn-lm-01', komponen_id: null, jumlah: null, urutan: 2 },
      { id: 'tbp-33', template_id: 'tpl-10', bahan_id: null, komponen_id: 'tpl-9', jumlah: 1, urutan: 1 },
      { id: 'tbp-34', template_id: 'tpl-10', bahan_id: 'bhn-ct-01', komponen_id: null, jumlah: 1, urutan: 2 },
      { id: 'tbp-35', template_id: 'tpl-10', bahan_id: 'bhn-tl-01', komponen_id: null, jumlah: 1, urutan: 3 },
      { id: 'tbp-36', template_id: 'tpl-10', bahan_id: 'bhn-sk-02', komponen_id: null, jumlah: 1, urutan: 4 },
    )
  } else if (window.namuDemo?.contoh !== true) {
    kategoriBahan.length = 0
    kategoriPacking.length = 0
    bahan.length = 0
    bahanPecahan.length = 0
    packing.length = 0
    packingPecahan.length = 0
    templatePacking.length = 0
    paketBagian.length = 0
    template.length = 0
    templateBahan.length = 0
    profil.splice(2)
  }

  const simpanan = bacaSimpananDemo()
  let contohSekolah = simpanan?.contoh_sekolah === true
  if (simpanan) {
    nomor = Math.max(1000, simpanan.nomor)
    profil.splice(0, profil.length, ...simpanan.profil)
    // Simpanan lama belum kenal bahan; kalau kuncinya tidak ada, biarkan contoh awal terpakai.
    if (Array.isArray(simpanan.bahan)) bahan.splice(0, bahan.length, ...simpanan.bahan)
    if (Array.isArray(simpanan.bahan_pecahan)) {
      bahanPecahan.splice(0, bahanPecahan.length, ...simpanan.bahan_pecahan)
    }
    if (Array.isArray(simpanan.kategori_bahan)) {
      kategoriBahan.splice(0, kategoriBahan.length, ...simpanan.kategori_bahan)
    }
    if (Array.isArray(simpanan.packing)) packing.splice(0, packing.length, ...simpanan.packing)
    if (Array.isArray(simpanan.packing_pecahan)) {
      packingPecahan.splice(0, packingPecahan.length, ...simpanan.packing_pecahan)
    }
    if (Array.isArray(simpanan.kategori_packing)) {
      kategoriPacking.splice(0, kategoriPacking.length, ...simpanan.kategori_packing)
    }
    if (Array.isArray(simpanan.template_packing)) {
      templatePacking.splice(0, templatePacking.length, ...simpanan.template_packing)
    }
    if (Array.isArray(simpanan.template_packing_bagian)) {
      paketBagian.splice(0, paketBagian.length, ...simpanan.template_packing_bagian)
    }
    if (Array.isArray(simpanan.template)) template.splice(0, template.length, ...simpanan.template)
    if (Array.isArray(simpanan.template_bahan)) {
      templateBahan.splice(0, templateBahan.length, ...simpanan.template_bahan)
    }
    if (Array.isArray(simpanan.produksi)) produksi.splice(0, produksi.length, ...simpanan.produksi)
    if (Array.isArray(simpanan.produksi_bahan)) {
      produksiBahan.splice(0, produksiBahan.length, ...simpanan.produksi_bahan)
    }
    if (Array.isArray(simpanan.produksi_packing)) {
      produksiPacking.splice(0, produksiPacking.length, ...simpanan.produksi_packing)
    }
    if (Array.isArray(simpanan.produksi_setengah)) {
      produksiSetengah.splice(0, produksiSetengah.length, ...simpanan.produksi_setengah)
    }
    if (Array.isArray(simpanan.rejeck_bahan)) rejeck.splice(0, rejeck.length, ...simpanan.rejeck_bahan)
    if (Array.isArray(simpanan.pengiriman)) pengiriman.splice(0, pengiriman.length, ...simpanan.pengiriman)
    if (Array.isArray(simpanan.pengiriman_barang)) {
      pengirimanBarang.splice(0, pengirimanBarang.length, ...simpanan.pengiriman_barang)
    }
    if (Array.isArray(simpanan.return_barang)) {
      returnBarang.splice(0, returnBarang.length, ...simpanan.return_barang)
    }
    if (Array.isArray(simpanan.return_bagian)) {
      returnBagian.splice(0, returnBagian.length, ...simpanan.return_bagian)
    }
    if (Array.isArray(simpanan.penyesuaian_stok_barang)) {
      penyesuaianStok.splice(0, penyesuaianStok.length, ...simpanan.penyesuaian_stok_barang)
    }
    if (Array.isArray(simpanan.permintaan_ubah_so)) {
      permintaanUbahSo.splice(0, permintaanUbahSo.length, ...simpanan.permintaan_ubah_so)
    }
    if (Array.isArray(simpanan.permintaan_izin_tabel)) {
      permintaanIzinTabel.splice(0, permintaanIzinTabel.length, ...simpanan.permintaan_izin_tabel)
    }
  }

  // Simpanan lama belum mengenal lapisan. Stok yang ada dijadikan satu lapisan di harga yang
  // sedang tampil, sama seperti backfill di migrasi 0023; sesudah itu semua stok bergerak lewat
  // lapisan, jadi barang lama tetap bisa dipakai dan angkanya tidak berubah sendiri.
  if (Array.isArray(simpanan?.lapisan_bahan)) {
    lapisanBahan.splice(0, lapisanBahan.length, ...simpanan.lapisan_bahan)
  } else {
    for (const b of bahan) {
      if (Number(b.kuantitas ?? 0) > 0) {
        lapisanBahan.push({
          id: `lpb-${String(b.id)}`,
          bahan_id: b.id,
          tanggal: String(b.dibuat_pada ?? hariIni()).slice(0, 10),
          jumlah_awal: Number(b.kuantitas),
          sisa: Number(b.kuantitas),
          harga: Number(b.harga ?? 0),
          dibuat_pada: String(b.dibuat_pada ?? new Date().toISOString()),
        })
      }
    }
  }
  if (Array.isArray(simpanan?.lapisan_packing)) {
    lapisanPacking.splice(0, lapisanPacking.length, ...simpanan.lapisan_packing)
  } else {
    for (const p of packing) {
      if (Number(p.kuantitas ?? 0) > 0) {
        lapisanPacking.push({
          id: `lpp-${String(p.id)}`,
          packing_id: p.id,
          tanggal: String(p.dibuat_pada ?? hariIni()).slice(0, 10),
          jumlah_awal: Number(p.kuantitas),
          sisa: Number(p.kuantitas),
          harga: Number(p.harga ?? 0),
          dibuat_pada: String(p.dibuat_pada ?? new Date().toISOString()),
        })
      }
    }
  }

  // Kiriman yang tersimpan sebelum fitur HPP beku ada belum punya angkanya. Lengkapi sekali
  // dari rata-rata produksi yang tercatat, sama seperti backfill di migrasi 0022.
  for (const b of pengirimanBarang) {
    if (b.hpp_buah !== undefined && b.hpp_total !== undefined) continue
    const hpp = hppRataProduksi(String(b.template_id))
    b.hpp_buah = hpp
    b.hpp_total = uang(hpp * Number(b.jumlah ?? 0) + biayaBekalBaris(b))
  }

  function simpanDemo() {
    try {
      const data: SimpananDemo = {
        versi: 1,
        contoh_sekolah: contohSekolah,
        nomor,
        profil,
        bahan,
        bahan_pecahan: bahanPecahan,
        kategori_bahan: kategoriBahan,
        lapisan_bahan: lapisanBahan,
        packing,
        packing_pecahan: packingPecahan,
        kategori_packing: kategoriPacking,
        lapisan_packing: lapisanPacking,
        template_packing: templatePacking,
        template_packing_bagian: paketBagian,
        template,
        template_bahan: templateBahan,
        produksi,
        produksi_bahan: produksiBahan,
        produksi_packing: produksiPacking,
        produksi_setengah: produksiSetengah,
        rejeck_bahan: rejeck,
        pengiriman,
        pengiriman_barang: pengirimanBarang,
        return_barang: returnBarang,
        return_bagian: returnBagian,
        penyesuaian_stok_barang: penyesuaianStok,
        permintaan_ubah_so: permintaanUbahSo,
        permintaan_izin_tabel: permintaanIzinTabel,
      }
      localStorage.setItem(KUNCI_DEMO, JSON.stringify(data))
    } catch {}
  }

  function tabelData(nama: string) {
    if (nama === 'bahan') return bahan
    if (nama === 'bahan_pecahan') return bahanPecahan
    if (nama === 'kategori_bahan') return kategoriBahan
    if (nama === 'lapisan_bahan') return lapisanBahan
    if (nama === 'packing') return packing
    if (nama === 'packing_pecahan') return packingPecahan
    if (nama === 'kategori_packing') return kategoriPacking
    if (nama === 'lapisan_packing') return lapisanPacking
    if (nama === 'template_packing') return templatePacking
    if (nama === 'template_packing_bagian') return paketBagian
    if (nama === 'template') return template
    if (nama === 'template_bahan') return templateBahan
    if (nama === 'produksi') return produksi
    if (nama === 'produksi_bahan') return produksiBahan
    if (nama === 'produksi_packing') return produksiPacking
    if (nama === 'produksi_setengah') return produksiSetengah
    if (nama === 'rejeck_bahan') return rejeck
    if (nama === 'pengiriman') return pengiriman
    if (nama === 'pengiriman_barang') return pengirimanBarang
    if (nama === 'return_barang') return returnBarang
    if (nama === 'return_bagian') return returnBagian
    if (nama === 'penyesuaian_stok_barang') return penyesuaianStok
    if (nama === 'permintaan_ubah_so') return permintaanUbahSo
    if (nama === 'permintaan_izin_tabel') return permintaanIzinTabel
    if (nama === 'profil') return profil
    return null
  }

  function barisDasar(nama: string): Baris[] {
    if (nama === 'v_barang_jadi') return barangJadi()
    if (nama === 'v_stok_harian') return stokHarian()
    return tabelData(nama) ?? []
  }

  type JenisStok = 'bahan' | 'packing'

  const tabelStok = (jenis: JenisStok) => (jenis === 'bahan' ? bahan : packing)
  const kolomLapisan = (jenis: JenisStok) => (jenis === 'bahan' ? 'bahan_id' : 'packing_id')
  const daftarLapisan = (jenis: JenisStok) => (jenis === 'bahan' ? lapisanBahan : lapisanPacking)

  // Urutan pemakaian sama dengan database: tanggal masuk, lalu urutan pencatatan, lalu id.
  function lapisanMilik(jenis: JenisStok, id: unknown) {
    const kolom = kolomLapisan(jenis)
    return daftarLapisan(jenis)
      .filter((l) => String(l[kolom]) === String(id))
      .sort(
        (a, b) =>
          String(a.tanggal ?? '').localeCompare(String(b.tanggal ?? '')) ||
          String(a.dibuat_pada ?? '').localeCompare(String(b.dibuat_pada ?? '')) ||
          String(a.id).localeCompare(String(b.id)),
      )
  }

  // Kedatangan barang = satu lapisan baru. Harganya tidak dicampur dengan lapisan lama.
  function buatLapisan(jenis: JenisStok, id: unknown, jumlah: number, harga: number, tanggal = hariIni()) {
    const row: Baris = {
      id: idBaru(jenis === 'bahan' ? 'lpb' : 'lpp'),
      [kolomLapisan(jenis)]: id,
      tanggal,
      jumlah_awal: bulat(jumlah),
      sisa: bulat(jumlah),
      harga: uang(harga),
      dibuat_pada: new Date().toISOString(),
    }
    daftarLapisan(jenis).push(row)
    return row
  }

  // Angka yang dibaca layar: kuantitas = jumlah sisa semua lapisan, harga = lapisan tertua yang
  // masih bersisa. Kalau semua habis, harga terakhir dipertahankan.
  function sinkronLapisan(jenis: JenisStok, id: unknown) {
    const daftar = lapisanMilik(jenis, id)
    const row = tabelStok(jenis).find((x) => String(x.id) === String(id))
    if (!row) return
    row.kuantitas = bulat(daftar.reduce((a, l) => a + Number(l.sisa ?? 0), 0))
    const berlaku = daftar.find((l) => Number(l.sisa) > 0) ?? daftar[daftar.length - 1]
    if (berlaku) row.harga = Number(berlaku.harga)
  }

  // Potong lapisan tertua lebih dulu dan kembalikan rinciannya, persis
  // fun.pakai_lapisan_bahan()/pakai_lapisan_packing(). Rincian ini yang dibekukan di catatan.
  function pakaiLapisan(jenis: JenisStok, id: unknown, butuh: number) {
    let sisa = bulat(butuh)
    const rinci: Baris[] = []
    if (!(sisa > 0)) return rinci
    for (const l of lapisanMilik(jenis, id)) {
      if (!(Number(l.sisa) > 0)) continue
      const ambil = bulat(Math.min(Number(l.sisa), sisa))
      l.sisa = bulat(Number(l.sisa) - ambil)
      rinci.push({
        lapisan_id: l.id,
        [kolomLapisan(jenis)]: String(id),
        jumlah: ambil,
        harga: Number(l.harga),
      })
      sisa = bulat(sisa - ambil)
      if (!(sisa > 0)) break
    }
    if (sisa > 0) {
      const row = tabelStok(jenis).find((x) => String(x.id) === String(id))
      throw buatGalat(`Stok "${String(row?.nama ?? 'barang ini')}" tidak cukup untuk dipakai sebanyak itu.`)
    }
    return rinci
  }

  function biayaRinci(rinci: Baris[]) {
    return uang(rinci.reduce((a, x) => a + Number(x.jumlah) * Number(x.harga), 0))
  }

  // Kembalikan barang ke lapisan asalnya. Catatan lama tanpa rincian masuk sebagai lapisan baru
  // di harga yang dibekukan, sama seperti fun.kembalikan_lapisan_*().
  function kembalikanLapisan(jenis: JenisStok, id: unknown, rinci: unknown) {
    if (!Array.isArray(rinci)) return
    for (const x of rinci) {
      const jumlah = Number(x?.jumlah ?? 0)
      if (!(jumlah > 0)) continue
      const l = daftarLapisan(jenis).find((row) => String(row.id) === String(x.lapisan_id))
      if (l) l.sisa = bulat(Number(l.sisa) + jumlah)
      else buatLapisan(jenis, id, jumlah, Number(x.harga ?? 0))
    }
    sinkronLapisan(jenis, id)
  }

  // Menulis kuantitas langsung (mis. layar Ubah bahan) tetap membuat lapisan ikut bergerak,
  // sama seperti pemicu fun.jaga_lapisan_stok(). Harga yang ditulis dibiarkan apa adanya.
  function jagaLapisan(jenis: JenisStok, id: unknown) {
    const row = tabelStok(jenis).find((x) => String(x.id) === String(id))
    if (!row || Number(row.kuantitas) < 0) return
    const daftar = lapisanMilik(jenis, id)
    const beda = bulat(Number(row.kuantitas) - daftar.reduce((a, l) => a + Number(l.sisa ?? 0), 0))
    if (beda > 0) {
      buatLapisan(jenis, id, beda, Number(row.harga ?? 0))
    } else if (beda < 0) {
      let ambilSisa = -beda
      for (const l of daftar) {
        if (!(Number(l.sisa) > 0)) continue
        const ambil = Math.min(Number(l.sisa), ambilSisa)
        l.sisa = bulat(Number(l.sisa) - ambil)
        ambilSisa = bulat(ambilSisa - ambil)
        if (!(ambilSisa > 0)) break
      }
    }
    row.kuantitas = bulat(daftar.reduce((a, l) => a + Number(l.sisa ?? 0), 0))
  }

  // Menghapus barang ikut menghapus lapisannya (di database lewat on delete cascade).
  function hapusLapisanBarang(jenis: JenisStok, id: unknown) {
    const kolom = kolomLapisan(jenis)
    const daftar = daftarLapisan(jenis)
    for (let i = daftar.length - 1; i >= 0; i--) {
      if (String(daftar[i][kolom]) === String(id)) daftar.splice(i, 1)
    }
  }

  function bahanDibersihkan(calon: Baris, sendiri?: Baris) {
    const kategori = String(calon.kategori ?? '').trim()
    const nama = String(calon.nama ?? '').trim()
    const kode = String(calon.kode ?? '').trim()
    const satuan = String(calon.satuan ?? '').trim()
    const harga = Number(calon.harga ?? 0)
    const kuantitas = Number(calon.kuantitas ?? 0)
    const cara = String(calon.cara_hitung ?? 'piece')
    const perKemasan = Number(calon.produk_per_kemasan ?? 0)
    const isi = Number(calon.isi_per_kemasan ?? 0)
    const penggunaan = (kunci: string, bawaan: boolean) => {
      const nilai = calon[kunci]
      if (nilai === undefined || nilai === null) return bawaan
      if (typeof nilai !== 'boolean') throw buatGalat('Pilihan penggunaan barang tidak sah.', '23514')
      return nilai
    }
    if (!kategori) throw buatGalat('Kategori wajib diisi.', '23514')
    if (!nama) throw buatGalat('Nama barang wajib diisi.', '23514')
    if (!kode) throw buatGalat('Kode barang wajib diisi.')
    if (bahan.some((b) => b !== sendiri && String(b.kode) === kode)) {
      throw buatGalat('Kode barang itu sudah dipakai bahan lain.', '23505')
    }
    if (!Number.isFinite(harga) || harga < 0) throw buatGalat('Harga tidak boleh negatif.', '23514')
    if (!Number.isFinite(kuantitas) || kuantitas < 0) throw buatGalat('Kuantitas tidak boleh negatif.', '23514')
    if (cara !== 'piece' && cara !== 'kemasan') throw buatGalat('Cara pakai bahan tidak dikenal.', '23514')
    if (!Number.isFinite(perKemasan) || perKemasan < 0) throw buatGalat('Takaran kemasan tidak boleh negatif.', '23514')
    if (cara === 'kemasan' && perKemasan <= 0) {
      throw buatGalat('Tulis dulu 1 kemasan bahan ini untuk berapa produk.', '23514')
    }
    if (!Number.isFinite(isi) || isi < 0) throw buatGalat('Isi per kemasan tidak boleh negatif.', '23514')
    return {
      kategori,
      nama,
      kode,
      harga,
      kuantitas,
      satuan,
      cara_hitung: cara,
      produk_per_kemasan: bulat(perKemasan),
      isi_per_kemasan: bulat(isi),
      pakai_p1: penggunaan('pakai_p1', true),
      pakai_p2: penggunaan('pakai_p2', true),
      pakai_p3: penggunaan('pakai_p3', true),
      pakai_template_kemasan: penggunaan('pakai_template_kemasan', false),
    }
  }

  function tambahBahan(muatan: Baris) {
    const row: Baris = {
      id: idBaru('bhn'),
      dibuat_pada: new Date().toISOString(),
      ...bahanDibersihkan(muatan),
    }
    bahan.push(row)
    if (Number(row.kuantitas) > 0) buatLapisan('bahan', row.id, Number(row.kuantitas), Number(row.harga))
    return row
  }

  function tambahKategoriBahan(muatan: Baris) {
    const nama = String(muatan.nama ?? '').trim()
    if (!nama) throw buatGalat('Nama kategori wajib diisi.', '23514')
    if (kategoriBahan.some((k) => String(k.nama).trim().toLowerCase() === nama.toLowerCase())) {
      throw buatGalat('Kategori dengan nama itu sudah ada.', '23505')
    }
    const row: Baris = { id: idBaru('kbn'), nama, dibuat_pada: new Date().toISOString() }
    kategoriBahan.push(row)
    return row
  }

  // Bahan packing punya daftar sendiri. Cara pakainya cuma dua: per paket (dus, label) atau
  // per kemasan (lakban, bubble) — yang disimpan berapa paket bisa dilayani 1 satuan beli.
  function packingDibersihkan(calon: Baris, sendiri?: Baris) {
    const kategori = String(calon.kategori ?? '').trim()
    const nama = String(calon.nama ?? '').trim()
    const kode = String(calon.kode ?? '').trim()
    const satuan = String(calon.satuan ?? '').trim()
    const harga = Number(calon.harga ?? 0)
    const kuantitas = Number(calon.kuantitas ?? 0)
    const cara = String(calon.cara_hitung ?? 'paket')
    const perKemasan = Number(calon.paket_per_kemasan ?? 0)
    if (!kategori) throw buatGalat('Kategori wajib diisi.', '23514')
    if (!nama) throw buatGalat('Nama barang wajib diisi.', '23514')
    if (!kode) throw buatGalat('Kode barang wajib diisi.')
    if (packing.some((p) => p !== sendiri && String(p.kode) === kode)) {
      throw buatGalat('Kode barang itu sudah dipakai bahan packing lain.', '23505')
    }
    if (!Number.isFinite(harga) || harga < 0) throw buatGalat('Harga tidak boleh negatif.', '23514')
    if (!Number.isFinite(kuantitas) || kuantitas < 0) throw buatGalat('Kuantitas tidak boleh negatif.', '23514')
    if (cara !== 'paket' && cara !== 'kemasan') throw buatGalat('Cara pakai bahan packing tidak dikenal.', '23514')
    if (!Number.isFinite(perKemasan) || perKemasan < 0) {
      throw buatGalat('Isian paket per kemasan tidak boleh negatif.', '23514')
    }
    if (cara === 'kemasan' && perKemasan <= 0) {
      throw buatGalat('Tulis dulu 1 kemasan bahan ini cukup untuk berapa paket.', '23514')
    }
    return {
      kategori,
      nama,
      kode,
      harga,
      kuantitas,
      satuan,
      cara_hitung: cara,
      paket_per_kemasan: bulat(perKemasan),
    }
  }

  function tambahPacking(muatan: Baris) {
    const row: Baris = {
      id: idBaru('pkg'),
      dibuat_pada: new Date().toISOString(),
      ...packingDibersihkan(muatan),
    }
    packing.push(row)
    if (Number(row.kuantitas) > 0) buatLapisan('packing', row.id, Number(row.kuantitas), Number(row.harga))
    return row
  }

  function tambahKategoriPacking(muatan: Baris) {
    const nama = String(muatan.nama ?? '').trim()
    if (!nama) throw buatGalat('Nama kategori wajib diisi.', '23514')
    if (kategoriPacking.some((k) => String(k.nama).trim().toLowerCase() === nama.toLowerCase())) {
      throw buatGalat('Kategori dengan nama itu sudah ada.', '23505')
    }
    const row: Baris = { id: idBaru('kpg'), nama, dibuat_pada: new Date().toISOString() }
    kategoriPacking.push(row)
    return row
  }

  // Ukuran potongan tambahan untuk bahan/packing per kemasan. Ukuran utama tetap di kolom
  // induk, jadi ukuran yang sama dengan induk atau dobel dengan baris lain ditolak.
  function pecahanDibersihkan(jenis: JenisStok, calon: Baris, sendiri?: Baris) {
    const kolomInduk = kolomLapisan(jenis)
    const kolomPer = jenis === 'bahan' ? 'produk_per_kemasan' : 'paket_per_kemasan'
    const daftar = jenis === 'bahan' ? bahanPecahan : packingPecahan
    const indukId = String(calon[kolomInduk] ?? '')
    const jumlah = Math.round(Number(calon.jumlah_bagian ?? 0))
    const induk = tabelStok(jenis).find((x) => String(x.id) === indukId)
    if (!induk) {
      throw buatGalat(jenis === 'bahan' ? 'Bahan tidak ditemukan.' : 'Bahan packing tidak ditemukan.', '23503')
    }
    if (!(jumlah > 0)) throw buatGalat('Jumlah potongan harus lebih dari nol.', '23514')
    if (jumlah === Math.round(Number(induk[kolomPer] ?? 0))) {
      throw buatGalat('Ukuran itu sudah jadi ukuran utama, jadi tidak perlu ditulis lagi.', '23505')
    }
    if (
      daftar.some(
        (p) => p !== sendiri && String(p[kolomInduk]) === indukId && Number(p.jumlah_bagian) === jumlah,
      )
    ) {
      throw buatGalat('Ukuran potongan itu sudah ada di daftar.', '23505')
    }
    return { [kolomInduk]: indukId, jumlah_bagian: jumlah }
  }

  function tambahPecahan(jenis: JenisStok, muatan: Baris) {
    const daftar = jenis === 'bahan' ? bahanPecahan : packingPecahan
    const row: Baris = {
      id: idBaru(jenis === 'bahan' ? 'bpc' : 'ppc'),
      dibuat_pada: new Date().toISOString(),
      ...pecahanDibersihkan(jenis, muatan),
    }
    daftar.push(row)
    return row
  }

  // Template paket dirakit sekali lalu dipakai berulang kali di daftar kirim. "muat" adalah
  // berapa barang yang naik di satu paket, jadi jumlah paket minimal bisa dihitung.
  function paketDibersihkan(calon: Baris, sendiri?: Baris) {
    const nama = String(calon.nama ?? '').trim()
    const muat = Math.round(Number(calon.muat ?? 0))
    if (!nama) throw buatGalat('Nama template paket wajib diisi.', '23514')
    if (
      templatePacking.some(
        (p) => p !== sendiri && String(p.nama).trim().toLowerCase() === nama.toLowerCase(),
      )
    ) {
      throw buatGalat('Template paket dengan nama itu sudah ada.', '23505')
    }
    if (!(muat > 0)) throw buatGalat('Tulis dulu 1 paket ini muat berapa barang.', '23514')
    return { nama, muat }
  }

  function tambahPaket(muatan: Baris) {
    const row: Baris = {
      id: idBaru('pkt'),
      dibuat_pada: new Date().toISOString(),
      ...paketDibersihkan(muatan),
    }
    templatePacking.push(row)
    return row
  }

  function bagianPaketDibersihkan(calon: Baris, sendiri?: Baris) {
    const paketId = String(calon.paket_id ?? '')
    const bahanId = String(calon.bahan_id ?? '')
    const packingId = String(calon.packing_id ?? '')
    const jumlah = Number(calon.jumlah ?? 0)
    const mentahPer = calon.per_kemasan
    const perKemasan =
      mentahPer === null || mentahPer === undefined || String(mentahPer).trim() === ''
        ? null
        : Number(String(mentahPer).replace(',', '.'))
    if (!templatePacking.some((p) => String(p.id) === paketId)) {
      throw buatGalat('Template paketnya tidak ditemukan.', '23503')
    }
    if (Boolean(bahanId) === Boolean(packingId)) {
      throw buatGalat('Pilih satu sumber bahan untuk template packing.', '23514')
    }
    if (bahanId) {
      const b = bahan.find((row) => String(row.id) === bahanId)
      if (!b) throw buatGalat('Bahan tidak ditemukan.', '23503')
      if (b.pakai_template_kemasan !== true) {
        throw buatGalat('Bahan ini belum dipilih untuk Template Packing.', '23514')
      }
    } else if (!packing.some((p) => String(p.id) === packingId)) {
      throw buatGalat('Bahan packingnya tidak ditemukan.', '23503')
    }
    if (!(jumlah > 0)) throw buatGalat('Jumlah pemakaian harus lebih dari nol.', '23514')
    if (perKemasan !== null && (!Number.isFinite(perKemasan) || perKemasan <= 0)) {
      throw buatGalat('Ukuran potongan yang dipilih tidak sah.', '23514')
    }
    if (
      paketBagian.some(
        (m) =>
          m !== sendiri &&
          String(m.paket_id) === paketId &&
          (bahanId ? String(m.bahan_id ?? '') === bahanId : String(m.packing_id ?? '') === packingId),
      )
    ) {
      throw buatGalat('Bahan itu sudah ada di template paket ini.', '23505')
    }
    return {
      paket_id: paketId,
      bahan_id: bahanId || null,
      packing_id: packingId || null,
      jumlah: bulat(jumlah),
      per_kemasan: perKemasan === null ? null : bulat(perKemasan),
      urutan: Number(calon.urutan ?? 1),
    }
  }

  function tambahBagianPaket(muatan: Baris) {
    const row: Baris = { id: idBaru('pkb'), ...bagianPaketDibersihkan(muatan) }
    paketBagian.push(row)
    return row
  }

  function templateDibersihkan(calon: Baris, sendiri?: Baris) {
    const nama = String(calon.nama ?? '').trim()
    const catatan = String(calon.catatan ?? '')
    const jenisMentah = String(calon.jenis ?? '')
    const jenis =
      jenisMentah === 'setengah' || jenisMentah === 'setengah2' || jenisMentah === 'setengah3'
        ? jenisMentah
        : 'jadi'
    const dibeli = calon.dibeli === true
    const mentahJual = calon.harga_jual
    const hargaJual =
      mentahJual === null || mentahJual === undefined || String(mentahJual).trim() === ''
        ? sendiri
          ? Number(sendiri.harga_jual ?? 0)
          : 0
        : Number(String(mentahJual).replace(',', '.'))
    if (!Number.isFinite(hargaJual) || hargaJual < 0) {
      throw buatGalat('Harga jual tidak boleh negatif.', '23514')
    }
    if (!nama) throw buatGalat('Nama template wajib diisi.', '23514')
    if (template.some((t) => t !== sendiri && String(t.nama).trim().toLowerCase() === nama.toLowerCase())) {
      throw buatGalat('Template dengan nama itu sudah ada.', '23505')
    }
    // Sama dengan fun.jaga_jenis_template() di database: barang jadi yang dibeli tetap
    // berjenis jadi, dan karena tidak punya resep komposisinya harus kosong.
    if (dibeli && jenis !== 'jadi') {
      throw buatGalat('Barang jadi yang dibeli harus tetap berjenis barang jadi.')
    }
    if (dibeli && sendiri && templateBahan.some((m) => String(m.template_id) === String(sendiri.id))) {
      throw buatGalat('Barang jadi yang dibeli tidak boleh punya komposisi.')
    }
    // Template yang masih dipakai sebagai komponen tidak boleh digeser jenisnya, dan pindah
    // jenis tidak boleh membuat komposisinya melanggar aturan tingkat.
    if (sendiri && String(sendiri.jenis) !== jenis) {
      if (templateBahan.some((m) => String(m.komponen_id ?? '') === String(sendiri.id))) {
        throw buatGalat('Template ini masih dipakai sebagai komponen ½ jadi di template lain, jadi jenisnya tidak bisa diubah.')
      }
      const isiSendiri = templateBahan.filter((m) => String(m.template_id) === String(sendiri.id))
      if (jenis === 'setengah' && isiSendiri.some((m) => String(m.komponen_id ?? '') !== '')) {
        throw buatGalat('Template Proses Barang 1 hanya boleh berisi bahan dan packing, tidak boleh memakai barang ½ jadi.')
      }
      const wajibKomponen =
        jenis === 'setengah2' ? 'setengah' : jenis === 'setengah3' ? 'setengah2' : null
      if (
        wajibKomponen &&
        isiSendiri.some(
          (m) =>
            String(m.komponen_id ?? '') !== '' &&
            String(template.find((t) => String(t.id) === String(m.komponen_id))?.jenis ?? '') !== wajibKomponen,
        )
      ) {
        throw buatGalat(
          jenis === 'setengah2'
            ? 'Template Proses Barang 2 cuma boleh memakai hasil Proses Barang 1.'
            : 'Template Proses Barang 3 cuma boleh memakai hasil Proses Barang 2.',
        )
      }
    }
    const teksAtau = (v: unknown, cadangan: string) => (v === null || v === undefined ? cadangan : String(v).trim())
    const satuan = teksAtau(calon.satuan, 'pcs').toLowerCase() || 'pcs'
    // Sama dengan fun.jaga_satuan_barang_beli(): stok lama tidak boleh berganti arti satuan.
    if (
      sendiri?.dibeli === true &&
      String(sendiri.satuan ?? 'pcs') !== satuan &&
      produksi.some((p) => String(p.template_id) === String(sendiri.id))
    ) {
      throw buatGalat('Satuan barang yang sudah memiliki transaksi tidak boleh diubah.')
    }
    return {
      nama,
      catatan,
      jenis,
      dibeli,
      harga_jual: uang(hargaJual),
      nama_barang: teksAtau(calon.nama_barang, dibeli ? nama : ''),
      varian: teksAtau(calon.varian, ''),
      satuan,
    }
  }

  function tambahTemplate(muatan: Baris) {
    const row: Baris = {
      id: idBaru('tpl'),
      dibuat_pada: new Date().toISOString(),
      ...templateDibersihkan(muatan),
    }
    template.push(row)
    return row
  }

  // Apakah template `dari` memakai template `cari` lewat komponen (langsung atau bertingkat)?
  // Dipakai untuk menolak komposisi melingkar, sama seperti penjaga p_sisa di fun.hpp_komponen().
  function memakaiKomponen(dari: string, cari: string, sisa = 20): boolean {
    if (sisa <= 0) return true
    return templateBahan
      .filter((m) => String(m.template_id) === dari && String(m.komponen_id ?? '') !== '')
      .some((m) => String(m.komponen_id) === cari || memakaiKomponen(String(m.komponen_id), cari, sisa - 1))
  }

  function bahanTemplateDibersihkan(calon: Baris, sendiri?: Baris) {
    const templateId = String(calon.template_id ?? '')
    const teks = (v: unknown) => (v === null || v === undefined || String(v) === '' ? null : String(v))
    const angka = (v: unknown) =>
      v === null || v === undefined || String(v).trim() === ''
        ? null
        : Number(String(v).replace(',', '.'))
    const bahanId = teks(calon.bahan_id)
    const komponenId = teks(calon.komponen_id)
    const packingId = teks(calon.packing_id)
    const mentah = angka(calon.jumlah)
    // Dibulatkan lebih dulu, baru dinilai. Kolom database numeric(14,3) juga membulatkan
    // sebelum CHECK-nya bekerja, jadi angka 0,0001 tidak pernah benar-benar masuk. Tanpa
    // urutan ini, demo menyimpan 0 diam-diam dan produksi berikutnya tidak memotong stok.
    const utuh = mentah === null ? null : bulat(mentah)
    const mentahPer = angka(calon.per_kemasan)
    const perKemasan = mentahPer === null ? null : bulat(mentahPer)
    const induk = template.find((t) => String(t.id) === templateId)
    if (!induk) throw buatGalat('Template tidak ditemukan.')
    const jenisInduk = String(induk.jenis ?? '')
    if (induk.dibeli === true) {
      throw buatGalat('Barang jadi yang dibeli tidak memakai komposisi.')
    }
    const b = bahanId === null ? undefined : bahan.find((x) => String(x.id) === bahanId)
    const p = packingId === null ? undefined : packing.find((x) => String(x.id) === packingId)
    const k = komponenId === null ? undefined : template.find((x) => String(x.id) === komponenId)

    // Tepat satu sumber per baris: bahan barang, bahan packing, atau template ½ jadi.
    const sumber = [bahanId, packingId, komponenId].filter((x) => x !== null).length
    if (sumber === 0) {
      throw buatGalat('Baris komposisi belum diisi bahan, packing, atau komponennya.', '23514')
    }
    if (sumber > 1) {
      throw buatGalat('Satu baris komposisi cuma boleh berisi satu sumber: bahan, packing, atau komponen.', '23514')
    }
    if (utuh !== null && (!Number.isFinite(utuh) || utuh <= 0)) {
      throw buatGalat('Jumlah pemakaian harus lebih dari nol.', '23514')
    }
    if (perKemasan !== null && (!Number.isFinite(perKemasan) || perKemasan <= 0)) {
      throw buatGalat('Ukuran potongan yang dipilih tidak sah.', '23514')
    }

    // Sama seperti pemicu jaga_komposisi_template di database: template barang jadi boleh
    // memakai bahan dan packing langsung, sama seperti Proses Barang 3.
    if (bahanId !== null) {
      if (!b) throw buatGalat('Bahan tidak ditemukan.', '23503')
      if (utuh === null && String(b?.cara_hitung) !== 'kemasan') {
        throw buatGalat('Tulis dulu kebutuhan bahan ini untuk 1 produk.', '23514')
      }
      if (
        templateBahan.some(
          (m) => m !== sendiri && String(m.template_id) === templateId && String(m.bahan_id) === bahanId,
        )
      ) {
        throw buatGalat('Bahan itu sudah ada di template ini.', '23505')
      }
    } else if (packingId !== null) {
      if (!p) throw buatGalat('Bahan packing tidak ditemukan.', '23503')
      if (utuh === null && String(p?.cara_hitung) !== 'kemasan') {
        throw buatGalat('Tulis dulu kebutuhan packing ini untuk 1 produk.', '23514')
      }
      if (
        templateBahan.some(
          (m) => m !== sendiri && String(m.template_id) === templateId && String(m.packing_id) === packingId,
        )
      ) {
        throw buatGalat('Bahan packing itu sudah ada di template ini.', '23505')
      }
    } else {
      // Sampai di sini tepat satu sumber terisi; bentuk begini sekalian menyempitkan tipe
      // komponenId supaya baris berikutnya aman.
      if (komponenId === null || !k) throw buatGalat('Komponen tidak ditemukan.', '23503')
      if (utuh === null) {
        throw buatGalat('Tulis dulu kebutuhan komponen ini untuk 1 produk.', '23514')
      }
      // Kecocokan komponen diperiksa per tingkat: P1 hanya bahan/packing, P2 hanya hasil P1,
      // P3 hanya hasil P2, barang jadi hanya hasil P3. Barang jadi buatan sendiri tidak boleh
      // menjadi komponen, tetapi barang jadi yang dibeli boleh karena rantainya berhenti di situ.
      const jenisKomponen = String(k?.jenis ?? '')
      const dibeliKomponen = k?.dibeli === true
      if (jenisKomponen === 'jadi' && !dibeliKomponen) {
        throw buatGalat(`Hanya barang ½ jadi yang boleh menjadi komponen, "${k?.nama}" adalah barang jadi.`)
      }
      if (dibeliKomponen) {
        if (jenisInduk === 'setengah') {
          throw buatGalat(
            'Template Proses Barang 1 hanya boleh berisi bahan dan packing, tidak boleh memakai barang jadi.',
          )
        }
      } else {
        const wajib =
          jenisInduk === 'setengah2'
            ? 'setengah'
            : jenisInduk === 'setengah3'
              ? 'setengah2'
              : jenisInduk === 'jadi'
                ? 'setengah3'
                : null
        if (jenisInduk === 'setengah') {
          throw buatGalat('Template Proses Barang 1 hanya boleh berisi bahan dan packing, tidak boleh memakai barang ½ jadi.')
        }
        if (wajib && jenisKomponen !== wajib) {
          // Kalimatnya disamakan dengan fun.jaga_komposisi_template() supaya pesan di demo dan
          // di aplikasi asli tidak berbeda.
          const induk =
            jenisInduk === 'setengah2'
              ? 'Proses Barang 2 hanya boleh memakai hasil Proses Barang 1.'
              : jenisInduk === 'setengah3'
                ? 'Proses Barang 3 hanya boleh memakai hasil Proses Barang 2.'
                : 'Template barang jadi hanya boleh memakai hasil Proses Barang 3.'
          throw buatGalat(`${induk} "${k?.nama}" tidak cocok di template ini.`)
        }
      }
      if (komponenId === templateId) {
        throw buatGalat('Template tidak boleh memakai dirinya sendiri sebagai komponen.', '23514')
      }
      if (memakaiKomponen(komponenId, templateId)) {
        throw buatGalat('Komposisi melingkar: komponen ini pada akhirnya memakai template ini.', '23514')
      }
      if (
        templateBahan.some(
          (m) => m !== sendiri && String(m.template_id) === templateId && String(m.komponen_id) === komponenId,
        )
      ) {
        throw buatGalat('Komponen itu sudah ada di template ini.', '23505')
      }
    }
    return {
      template_id: templateId,
      bahan_id: bahanId,
      komponen_id: komponenId,
      packing_id: packingId,
      jumlah: utuh,
      per_kemasan: perKemasan,
      urutan: Number(calon.urutan ?? 1),
    }
  }

  function tambahTemplateBahan(muatan: Baris) {
    const row: Baris = { id: idBaru('tbp'), ...bahanTemplateDibersihkan(muatan) }
    templateBahan.push(row)
    return row
  }

  // Stok barang jadi tidak pernah disimpan di kolom mana pun — sama seperti di database,
  // angkanya diturunkan dari catatan: produksi memasukkan, daftar kirim mengeluarkan.
  function jumlahProduksi(templateId: string) {
    return produksi
      .filter((p) => String(p.template_id) === templateId)
      .reduce((a, p) => a + Number(p.jumlah ?? 0), 0)
  }

  // Baris bersumber 'beli' adalah barang jadi yang datang dari produsen lain. Stoknya ikut
  // dihitung bersama produksi sendiri, tetapi ditampilkan di kolom Masuk, bukan Diproduksi.
  function jumlahMasuk(templateId: string) {
    return produksi
      .filter((p) => String(p.template_id) === templateId && String(p.sumber ?? 'buat') === 'beli')
      .reduce((a, p) => a + Number(p.jumlah ?? 0), 0)
  }

  // `kecuali` dipakai waktu memperbaiki sebuah hari: baris milik hari itu tidak dihitung dua
  // kali, persis seperti p_hari di fun.periksa_barang_kirim().
  function jumlahKirim(templateId: string, kecuali?: (baris: Baris) => boolean) {
    return pengirimanBarang
      .filter((b) => String(b.template_id) === templateId && !(kecuali && kecuali(b)))
      .reduce((a, b) => a + Number(b.jumlah ?? 0), 0)
  }

  // Berapa buah ½ jadi yang sudah dirakit produksi lain (keluar dari stoknya).
  function jumlahTerpakai(templateId: string) {
    return produksiSetengah
      .filter((s) => String(s.komponen_id) === templateId)
      .reduce((a, s) => a + Number(s.terpakai ?? 0), 0)
  }

  // Penyesuaian stock opname: positif menambah stok, negatif mengurangi. Sama seperti
  // view v_barang_jadi di migrasi 0038, angkanya dijumlahkan dari catatannya, bukan
  // ditulis ke stok.
  function jumlahPenyesuaian(templateId: string) {
    return penyesuaianStok
      .filter((n) => String(n.template_id) === templateId)
      .reduce((a, n) => a + Number(n.jumlah ?? 0), 0)
  }

  function barangJadi(): Baris[] {
    return template.map((t) => {
      const total = jumlahProduksi(String(t.id))
      const masuk = jumlahMasuk(String(t.id))
      const diproduksi = total - masuk
      const dikirim = jumlahKirim(String(t.id))
      const terpakai = jumlahTerpakai(String(t.id))
      const penyesuaian = jumlahPenyesuaian(String(t.id))
      return {
        template_id: t.id,
        template_nama: t.nama,
        diproduksi,
        dikirim,
        stok: bulat(total - dikirim - terpakai + penyesuaian),
        terpakai,
        penyesuaian,
        jenis:
          String(t.jenis) === 'setengah' || String(t.jenis) === 'setengah2' || String(t.jenis) === 'setengah3'
            ? String(t.jenis)
            : 'jadi',
        masuk,
      }
    })
  }

  // Sama seperti v_stok_harian di database: satu baris per tanggal + produk, berisi angka
  // produksi, kirim, dan pemakaian ½ jadi hari itu. Tanggal yang cuma punya salah satunya
  // tetap muncul.
  function stokHarian(): Baris[] {
    const peta = new Map<string, Baris>()
    const ambil = (tanggal: string, templateId: string) => {
      const kunci = `${tanggal}|${templateId}`
      let row = peta.get(kunci)
      if (!row) {
        const tpl = template.find((t) => String(t.id) === templateId)
        if (!tpl) return null
        row = {
          tanggal,
          template_id: templateId,
          template_nama: tpl.nama,
          diproduksi: 0,
          masuk: 0,
          dikirim: 0,
          terpakai: 0,
          penyesuaian: 0,
        }
        peta.set(kunci, row)
      }
      return row
    }
    for (const p of produksi) {
      const row = ambil(String(p.tanggal), String(p.template_id))
      if (!row) continue
      if (String(p.sumber ?? 'buat') === 'beli') {
        row.masuk = Number(row.masuk) + Number(p.jumlah ?? 0)
      } else {
        row.diproduksi = Number(row.diproduksi) + Number(p.jumlah ?? 0)
      }
    }
    for (const b of pengirimanBarang) {
      const hari = pengiriman.find((k) => String(k.id) === String(b.pengiriman_id))
      if (!hari) continue
      const row = ambil(String(hari.tanggal), String(b.template_id))
      if (row) row.dikirim = Number(row.dikirim) + Number(b.jumlah ?? 0)
    }
    for (const s of produksiSetengah) {
      const p = produksi.find((pr) => String(pr.id) === String(s.produksi_id))
      if (!p) continue
      const row = ambil(String(p.tanggal), String(s.komponen_id))
      if (row) row.terpakai = Number(row.terpakai) + Number(s.terpakai ?? 0)
    }
    for (const n of penyesuaianStok) {
      const row = ambil(String(n.tanggal), String(n.template_id))
      if (row) row.penyesuaian = Number(row.penyesuaian) + Number(n.jumlah ?? 0)
    }
    return [...peta.values()]
  }

  // HPP 1 barang untuk HPP beku di baris kirim: rata-rata catatan produksi produk itu,
  // bukan harga bahan hari ini. Sama dengan pemicu fun.isi_hpp_kirim().
  function hppRataProduksi(templateId: string) {
    const rows = produksi.filter((p) => String(p.template_id) === templateId)
    const total = rows.reduce((a, p) => a + Number(p.hpp_total ?? 0), 0)
    const jumlah = rows.reduce((a, p) => a + Number(p.jumlah ?? 0), 0)
    return jumlah > 0 ? uang(total / jumlah) : 0
  }

  function biayaBekalBaris(baris: Baris) {
    let total = 0
    for (const x of bekalBaris(baris)) {
      const p = tabelStok(x.jenis).find((row) => String(row.id) === x.id)
      total += x.pakai * Number(p?.harga ?? 0)
    }
    return uang(total)
  }

  // Bekal yang keluar untuk sejumlah paket, seperti template_packing_bagian × jumlah_paket.
  function bekalPaket(paketId: unknown, jumlahPaket: number) {
    return paketBagian
      .filter((m) => String(m.paket_id) === String(paketId))
      .map((m) => {
        const bahanId = String(m.bahan_id ?? '')
        const packingId = String(m.packing_id ?? '')
        const jenis: JenisStok = bahanId ? 'bahan' : 'packing'
        return {
          jenis,
          id: bahanId || packingId,
          pakai: bulat(Number(m.jumlah) * jumlahPaket),
        }
      })
      .filter((x) => Boolean(x.id) && tabelStok(x.jenis).some((p) => String(p.id) === x.id))
  }

  function jumlahPaketDari(baris: Baris) {
    return Math.max(1, Math.round(Number(baris.jumlah_paket ?? 1)))
  }

  // Satu baris kirim bisa memakai dua format sekaligus (paket utama + paket sisa), jadi
  // bekal keduanya dijumlahkan per bahan sebelum menyentuh stok.
  function bekalBaris(baris: Baris) {
    const hasil = new Map<string, { jenis: JenisStok; id: string; pakai: number }>()
    const tambah = (paketId: unknown, paketKe: number) => {
      if (!paketId) return
      for (const x of bekalPaket(paketId, paketKe)) {
        const kunci = `${x.jenis}:${x.id}`
        const sebelumnya = hasil.get(kunci)
        hasil.set(kunci, { ...x, pakai: bulat((sebelumnya?.pakai ?? 0) + x.pakai) })
      }
    }
    if (baris.paket_id) tambah(baris.paket_id, jumlahPaketDari(baris))
    const sisa = baris.paket_sisa
    if (sisa && typeof sisa === 'object' && sisa.paket_id) {
      tambah(sisa.paket_id, Math.max(1, Math.round(Number(sisa.jumlah_paket ?? 1))))
    }
    return [...hasil.values()]
  }

  // Pemicu fun.isi_hpp_kirim() di database: bekal memotong lapisan packing tertua saat baris
  // masuk, rinciannya dibekukan di baris, dan HPP-nya ikut beku. Bekal kembali ke lapisan
  // asalnya saat barisnya diubah atau dihapus.
  function tulisBekalKirim(baris: Baris) {
    const rinci: Baris[] = []
    for (const x of bekalBaris(baris)) {
      rinci.push(...pakaiLapisan(x.jenis, x.id, x.pakai))
      sinkronLapisan(x.jenis, x.id)
    }
    baris.bekal_rinci = rinci
    baris.hpp_buah = Number(baris.hpp_buah ?? hppRataProduksi(String(baris.template_id)))
    baris.hpp_total = uang(baris.hpp_buah * Number(baris.jumlah ?? 0) + biayaRinci(rinci))
    return baris
  }

  function kembalikanBekalKirim(baris: Baris) {
    if (Array.isArray(baris.bekal_rinci) && baris.bekal_rinci.length) {
      const perJenis = new Map<string, { jenis: JenisStok; id: string; rinci: Baris[] }>()
      for (const x of baris.bekal_rinci) {
        const bahanId = String(x.bahan_id ?? '')
        const jenis: JenisStok = bahanId ? 'bahan' : 'packing'
        const id = bahanId || String(x.packing_id ?? '')
        if (!id) continue
        const kunci = `${jenis}:${id}`
        const sebelumnya = perJenis.get(kunci)
        perJenis.set(kunci, { jenis, id, rinci: [...(sebelumnya?.rinci ?? []), x] })
      }
      for (const x of perJenis.values()) kembalikanLapisan(x.jenis, x.id, x.rinci)
      return
    }
    // Baris lama belum punya rincian lapisan: barangnya masuk sebagai lapisan baru di harga
    // yang sedang tampil, sama seperti pemicu di database.
    for (const x of bekalBaris(baris)) {
      const p = tabelStok(x.jenis).find((row) => String(row.id) === x.id)
      if (!p) continue
      buatLapisan(x.jenis, p.id, x.pakai, Number(p.harga ?? 0))
      sinkronLapisan(x.jenis, p.id)
    }
  }

  // HPP beku hanya dihitung ulang kalau angka yang menentukan pemakaian bekal berubah.
  function bedaBekalKirim(lama: Baris, baru: Baris) {
    return (
      String(lama.template_id) !== String(baru.template_id) ||
      Number(lama.jumlah) !== Number(baru.jumlah) ||
      String(lama.paket_id ?? '') !== String(baru.paket_id ?? '') ||
      jumlahPaketDari(lama) !== jumlahPaketDari(baru) ||
      kunciSisa(lama.paket_sisa) !== kunciSisa(baru.paket_sisa)
    )
  }

  function kunciSisa(sisa: unknown) {
    if (!sisa || typeof sisa !== 'object') return ''
    const s = sisa as Baris
    if (!s.paket_id) return ''
    return `${String(s.paket_id)}|${Math.max(1, Math.round(Number(s.jumlah_paket ?? 1)))}|${Math.round(Number(s.jumlah ?? 0))}`
  }

  // Sama seperti uji `row(...) is distinct from ...` di ubah_pengiriman: baris yang isinya
  // persis sama tidak disentuh, jadi stok packing juga tidak bergerak dua kali.
  function bedaBarisKirim(lama: Baris, baru: Baris) {
    return (
      String(lama.template_id) !== String(baru.template_id) ||
      Number(lama.jumlah) !== Number(baru.jumlah) ||
      String(lama.pembeli ?? '') !== String(baru.pembeli ?? '') ||
      Number(lama.urutan) !== Number(baru.urutan) ||
      String(lama.paket_id ?? '') !== String(baru.paket_id ?? '') ||
      jumlahPaketDari(lama) !== jumlahPaketDari(baru) ||
      kunciSisa(lama.paket_sisa) !== kunciSisa(baru.paket_sisa)
    )
  }

  // Pemicu fun.jaga_barang_kirim() hanya menahan baris ber-return kalau ANGKA-nya yang berubah.
  // Menyusun ulang urutan atau mengganti dusnya tetap boleh, jadi mode demo tidak boleh
  // menolak hal yang di database asli diterima.
  function ubahAngkaKirim(lama: Baris, baru: Baris) {
    return (
      String(lama.template_id) !== String(baru.template_id) ||
      Number(lama.jumlah) !== Number(baru.jumlah) ||
      String(lama.pembeli ?? '') !== String(baru.pembeli ?? '')
    )
  }

  // Satukan dengan fun.periksa_barang_kirim(): seluruh daftar diperiksa sampai tuntas sebelum
  // ada satu baris pun yang masuk. Mengembalikan daftar yang sudah dibersihkan.
  //
  // Sejak satu paket boleh berisi beberapa varian, baris satu paket datang dengan paket_grup
  // yang sama. Pembeli dan template paketnya diputuskan sekali untuk grup itu, dan hanya baris
  // pertama yang membawa angka paket — supaya stok packing terpotong sekali per paket, bukan
  // sekali per varian.
  function susunBarangKirim(mentah: unknown, hari?: Baris) {
    if (!Array.isArray(mentah) || mentah.length === 0) {
      throw buatGalat('Tulis dulu daftar barang yang dikirim.')
    }
    type Rincian = {
      templateId: string
      templateNama: string
      jumlah: number
      pembeli: string
      idBaris: string | null
      kunciGrup: string
    }
    type GrupKirim = {
      pembeli: string
      jumlah: number
      nama: string
      paketMentah: Baris | null
      sisaMentah: Baris | null
      semuaLama: boolean
    }
    const kunci = new Set<string>()
    const total = new Map<string, number>()
    const butuh = new Map<string, { jenis: JenisStok; id: string; pakai: number }>()
    const tambahButuh = (x: { jenis: JenisStok; id: string; pakai: number }) => {
      const kunciStok = `${x.jenis}:${x.id}`
      const sebelumnya = butuh.get(kunciStok)
      butuh.set(kunciStok, { ...x, pakai: bulat((sebelumnya?.pakai ?? 0) + x.pakai) })
    }
    const rincian: Rincian[] = []
    const grup = new Map<string, GrupKirim>()
    const urutanGrup: string[] = []

    ;(mentah as Baris[]).forEach((calon, i) => {
      const templateId = String(calon.template_id ?? '')
      const tpl = template.find((t) => String(t.id) === templateId)
      if (!tpl) throw buatGalat('Produk tidak ditemukan di template Produksi.')
      const jumlah = Math.round(Number(calon.jumlah ?? 0))
      if (!(jumlah > 0)) throw buatGalat(`Tulis dulu jumlah barang "${tpl.nama}" yang dikirim di baris ${i + 1}, misalnya 10.`)
      const idBaris =
        calon.id === null || calon.id === undefined || String(calon.id) === '' ? null : String(calon.id)
      if (
        idBaris &&
        !pengirimanBarang.some((b) => String(b.id) === idBaris && String(b.pengiriman_id) === String(hari?.id))
      ) {
        throw buatGalat('Baris kirim yang dipilih bukan milik hari ini.')
      }
      const pembeli = String(calon.pembeli ?? '').trim()
      const tanda = `${templateId}|${pembeli.toLowerCase()}`
      if (kunci.has(tanda)) {
        throw buatGalat(`Barang "${tpl.nama}" ditulis dua kali dalam satu hari. Satukan jumlahnya jadi satu baris.`)
      }
      kunci.add(tanda)
      total.set(templateId, (total.get(templateId) ?? 0) + jumlah)

      // Baris tanpa paket_grup (data lama atau mode asli) diperlakukan sebagai paket sendiri.
      const kunciGrup = calon.paket_grup ? String(calon.paket_grup) : `baris-${i + 1}`
      const sudah = grup.get(kunciGrup)
      if (!sudah) {
        grup.set(kunciGrup, {
          pembeli,
          jumlah,
          nama: String(tpl.nama),
          paketMentah: calon.paket_id ? calon : null,
          sisaMentah: null,
          semuaLama: Boolean(idBaris),
        })
        urutanGrup.push(kunciGrup)
      } else {
        if (sudah.pembeli !== pembeli) {
          throw buatGalat('Semua varian dalam satu paket harus untuk pembeli yang sama.')
        }
        sudah.jumlah += jumlah
        sudah.semuaLama = sudah.semuaLama && Boolean(idBaris)
        if (calon.paket_id) {
          if (sudah.paketMentah) throw buatGalat('Satu paket hanya boleh memakai satu template paket.')
          sudah.paketMentah = calon
        }
      }
      const g = grup.get(kunciGrup) as GrupKirim
      if (calon.paket_sisa && typeof calon.paket_sisa === 'object') g.sisaMentah = calon.paket_sisa

      rincian.push({
        templateId,
        templateNama: String(tpl.nama),
        jumlah,
        pembeli,
        idBaris,
        kunciGrup,
      })
    })

    // Muat dan bekal dinilai dari jumlah seluruh varian satu paket, bukan per baris.
    const paketGrup = new Map<string, { paketId: string; paketKe: number; sisa: Baris | null }>()
    for (const kunciGrup of urutanGrup) {
      const g = grup.get(kunciGrup) as GrupKirim
      const paketId = g.paketMentah ? String(g.paketMentah.paket_id) : ''
      if (!paketId) {
        // Baris lama yang belum pernah punya template paket boleh tetap kosong: stok packing untuk
        // kejadian itu tidak pernah dipotong, jadi tidak boleh dipotong sekarang.
        if (!g.semuaLama) throw buatGalat(`Template paket untuk barang "${g.nama}" belum dipilih.`)
        paketGrup.set(kunciGrup, { paketId: '', paketKe: 1, sisa: null })
        continue
      }
      const paket = templatePacking.find((p) => String(p.id) === paketId)
      if (!paket) throw buatGalat('Template paket tidak ditemukan di menu Template Paket.')
      const muat = Math.round(Number(paket.muat ?? 0))
      const paketKe = Math.max(1, Math.round(Number(g.paketMentah?.jumlah_paket ?? 1)))
      // Paket kedua menampung kelebihan barang yang tidak masuk format pertama.
      const sisaMentah = g.sisaMentah && typeof g.sisaMentah === 'object' ? g.sisaMentah : null
      const sisaJumlah = sisaMentah ? Math.round(Number(sisaMentah.jumlah ?? 0)) : 0
      let paketSisa: Baris | null = null
      if (sisaMentah && sisaJumlah > 0) {
        const utama = g.jumlah - sisaJumlah
        if (utama <= 0) {
          throw buatGalat(`Jumlah sisa "${g.nama}" harus lebih kecil dari jumlah yang dikirim.`)
        }
        const sisaPaket = templatePacking.find((p) => String(p.id) === String(sisaMentah.paket_id ?? ''))
        if (!sisaPaket) throw buatGalat('Template paket sisa tidak ditemukan di menu Template Paket.')
        const muatSisa = Math.round(Number(sisaPaket.muat ?? 0))
        const sisaKe = Math.max(1, Math.round(Number(sisaMentah.jumlah_paket ?? 1)))
        if (utama > paketKe * muat) {
          throw buatGalat(
            `Template paket "${paket.nama}" hanya memuat ${angkaId(paketKe * muat)} barang, ` +
              `sedangkan ${angkaId(utama)} barang harus masuk ke sana.`,
          )
        }
        if (sisaKe * muatSisa < sisaJumlah) {
          throw buatGalat(
            `Template paket sisa "${sisaPaket.nama}" muat ${angkaId(muatSisa)} barang. Barang ${angkaId(sisaJumlah)} buah ` +
              `butuh paling sedikit ${angkaId(Math.ceil(sisaJumlah / muatSisa))} paket.`,
          )
        }
        for (const x of bekalBaris({
          paket_id: paketId,
          jumlah_paket: paketKe,
          paket_sisa: { paket_id: String(sisaPaket.id), jumlah_paket: sisaKe, jumlah: sisaJumlah },
        })) {
          tambahButuh(x)
        }
        paketSisa = { paket_id: String(sisaPaket.id), jumlah_paket: sisaKe, jumlah: sisaJumlah }
      } else {
        if (paketKe * muat < g.jumlah) {
          throw buatGalat(
            `Template paket "${paket.nama}" muat ${angkaId(muat)} barang. Barang ${angkaId(g.jumlah)} buah ` +
              `butuh paling sedikit ${angkaId(Math.ceil(g.jumlah / muat))} paket.`,
          )
        }
        for (const x of bekalPaket(paketId, paketKe)) {
          tambahButuh(x)
        }
      }
      paketGrup.set(kunciGrup, { paketId, paketKe, sisa: paketSisa })
    }

    // Hanya baris pertama tiap paket yang membawa format dan angka paketnya.
    const daftar: Baris[] = []
    const ketuaTerpakai = new Set<string>()
    rincian.forEach((r, i) => {
      const p = paketGrup.get(r.kunciGrup) as { paketId: string; paketKe: number; sisa: Baris | null }
      const ketua = !ketuaTerpakai.has(r.kunciGrup)
      ketuaTerpakai.add(r.kunciGrup)
      daftar.push({
        id: r.idBaris,
        urutan: i + 1,
        template_id: r.templateId,
        template_nama: r.templateNama,
        jumlah: r.jumlah,
        pembeli: r.pembeli,
        paket_id: ketua && p.paketId ? p.paketId : null,
        jumlah_paket: ketua ? p.paketKe : 1,
        ...(ketua && p.sisa ? { paket_sisa: p.sisa } : {}),
        paket_grup: r.kunciGrup,
        // HPP dan bekalnya baru dibekukan saat barisnya ditulis, karena bekal memotong lapisan
        // packing yang ada pada hari itu.
        hpp_buah: hppRataProduksi(r.templateId),
      })
    })

    // Sisa stok dicek per produk, bukan per baris: dua baris produk yang sama (beda pembeli)
    // tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat.
    const saring = hari ? (b: Baris) => String(b.pengiriman_id) === String(hari.id) : undefined
    for (const [templateId, jumlah] of total) {
      // Sama seperti fun.jaga_stok_jadi dan fun.periksa_barang_kirim: yang boleh dikirim adalah
      // produksi - kiriman lain - pemakaian ½ jadi + penyesuaian SO.
      const sisa =
        jumlahProduksi(templateId) -
        jumlahKirim(templateId, saring) -
        jumlahTerpakai(templateId) +
        jumlahPenyesuaian(templateId)
      if (jumlah > sisa) {
        const nama = String(template.find((t) => String(t.id) === templateId)?.nama ?? '')
        throw buatGalat(
          `Stok "${nama}" tinggal ${angkaId(sisa)}, tidak cukup untuk mengirim ${angkaId(jumlah)} buah`,
        )
      }
    }

    // Bekal kirim dicek per barang sumber, bukan per baris: yang dihitung tersedia adalah stok
    // di rak ditambah bekal yang sedang dipegang hari itu, karena barisnya nanti disesuaikan.
    const kembali = new Map<string, number>()
    if (hari) {
      for (const b of barisKirimHarian(hari.id)) {
        for (const x of bekalBaris(b)) {
          const kunciStok = `${x.jenis}:${x.id}`
          kembali.set(kunciStok, bulat((kembali.get(kunciStok) ?? 0) + x.pakai))
        }
      }
    }
    for (const x of butuh.values()) {
      const kunciStok = `${x.jenis}:${x.id}`
      const p = tabelStok(x.jenis).find((row) => String(row.id) === x.id)
      if (!p) continue
      const tersedia = bulat(Number(p.kuantitas) + (kembali.get(kunciStok) ?? 0))
      if (x.pakai > tersedia) {
        const satuan = String(p.satuan ?? '').trim()
        const label = x.jenis === 'bahan' ? 'bahan' : 'bahan packing'
        throw buatGalat(
          `Stok ${label} "${p.nama}" tinggal ${angkaId(tersedia)}, ` +
            `tidak cukup untuk memakai ${angkaId(x.pakai)}${satuan ? ` ${satuan}` : ''}`,
        )
      }
    }
    return daftar
  }

  function barisKirimHarian(hariId: unknown) {
    return pengirimanBarang.filter((b) => String(b.pengiriman_id) === String(hariId))
  }

  // Simpan satu hari sekaligus: kop hari lahir lebih dulu, lalu daftar barangnya.
  function catatPengiriman(args: Record<string, any>) {
    const tanggal = String(args.p_tanggal ?? '').trim()
    if (!tanggal) throw buatGalat('Tanggal kirim belum dipilih.')
    if (pengiriman.some((k) => String(k.tanggal) === tanggal)) {
      throw buatGalat(
        `Tanggal ${tanggal} sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.`,
      )
    }
    const daftar = susunBarangKirim(args.p_barang)
    const hari: Baris = {
      id: idBaru('krm'),
      tanggal,
      dicatat_id: uidSekarang,
      dibuat_pada: new Date().toISOString(),
    }
    pengiriman.push(hari)
    for (const b of daftar) {
      const row: Baris = { ...b, id: idBaru('krb'), pengiriman_id: hari.id }
      pengirimanBarang.push(row)
      tulisBekalKirim(row)
    }
    return salin(hari)
  }

  // Perbaiki hari itu: daftar yang dikirim adalah kondisi akhirnya. Baris ber-id tetap dipakai,
  // baris tanpa id baru masuk, baris yang tidak disebut lagi hilang dari hari itu.
  function ubahPengiriman(args: Record<string, any>) {
    const hari = pengiriman.find((k) => String(k.id) === String(args.p_id ?? ''))
    if (!hari) throw buatGalat('Catatan kirim hari itu tidak ditemukan.')
    const tanggal = String(args.p_tanggal ?? '').trim()
    if (!tanggal) throw buatGalat('Tanggal kirim belum dipilih.')
    if (tanggal !== String(hari.tanggal) && pengiriman.some((k) => String(k.tanggal) === tanggal)) {
      throw buatGalat(
        `Tanggal ${tanggal} sudah punya catatan kirim. Buka hari itu di kalender, lalu perbaiki daftarnya.`,
      )
    }

    const daftar = susunBarangKirim(args.p_barang, hari)
    const disebut = new Set(daftar.filter((b) => b.id).map((b) => String(b.id)))
    // Emulator tidak punya rollback seperti transaksi database, jadi semua baris yang akan
    // disentuh diperiksa lebih dulu — kalau ada yang ditolak, tidak ada angka yang keburu bergerak.
    for (const b of barisKirimHarian(hari.id)) {
      if (disebut.has(String(b.id))) continue
      if (punyaReturn(b.id)) throw buatGalat(PESAN_KIRIM_PUNYA_RETURN)
    }
    for (const b of daftar) {
      if (!b.id) continue
      const lama = pengirimanBarang.find((x) => String(x.id) === String(b.id))
      if (!lama) continue
      if (ubahAngkaKirim(lama, b) && punyaReturn(lama.id)) throw buatGalat(PESAN_KIRIM_PUNYA_RETURN)
    }

    hari.tanggal = tanggal
    hari.dicatat_id = 'demo-admin'
    // Yang bertahan termasuk baris yang barusan masuk: tanpa daftar ini, baris baru langsung
    // terhapus lagi oleh penyapu di bawah.
    const kekal = new Set<string>()
    for (const b of daftar) {
      if (!b.id) {
        const row: Baris = { ...b, id: idBaru('krb'), pengiriman_id: hari.id }
        pengirimanBarang.push(row)
        kekal.add(String(row.id))
        tulisBekalKirim(row)
        continue
      }
      const lama = pengirimanBarang.find((x) => String(x.id) === String(b.id))
      if (!lama) continue
      kekal.add(String(lama.id))
      if (!bedaBarisKirim(lama, b)) continue
      // HPP beku tidak bergeser kalau yang berubah cuma pembeli atau urutannya, sama seperti
      // pemicu di database. Kalau jumlah/paketnya berubah, bekal lama dilepas dulu ke lapisan
      // asalnya baru yang baru dipotong.
      if (bedaBekalKirim(lama, b)) {
        kembalikanBekalKirim(lama)
        Object.assign(lama, b, { pengiriman_id: hari.id })
        tulisBekalKirim(lama)
      } else {
        const beku = { hpp_buah: lama.hpp_buah, hpp_total: lama.hpp_total, bekal_rinci: lama.bekal_rinci }
        Object.assign(lama, b, { pengiriman_id: hari.id }, beku)
      }
    }
    for (let i = pengirimanBarang.length - 1; i >= 0; i--) {
      const b = pengirimanBarang[i]
      if (String(b.pengiriman_id) === String(hari.id) && !kekal.has(String(b.id))) {
        kembalikanBekalKirim(b)
        pengirimanBarang.splice(i, 1)
      }
    }
    return salin(hari)
  }

  // Menghapus hari = menghapus kop beserta daftar barangnya, seperti cascade di database.
  function hapusPengiriman(args: Record<string, any>) {
    const hari = pengiriman.find((k) => String(k.id) === String(args.p_id ?? ''))
    if (!hari) throw buatGalat('Catatan kirim hari itu tidak ditemukan.')
    for (const b of barisKirimHarian(hari.id)) {
      if (punyaReturn(b.id)) throw buatGalat(PESAN_KIRIM_PUNYA_RETURN)
    }
    for (let i = pengirimanBarang.length - 1; i >= 0; i--) {
      if (String(pengirimanBarang[i].pengiriman_id) === String(hari.id)) {
        kembalikanBekalKirim(pengirimanBarang[i])
        pengirimanBarang.splice(i, 1)
      }
    }
    pengiriman.splice(pengiriman.indexOf(hari), 1)
  }

  // Bahan yang tersusun di sebuah template, urut seperti di database. Baris packing punya
  // jalurnya sendiri di bawah.
  function susunBahanTemplate(templateId: string) {
    return templateBahan
      .filter(
        (m) =>
          String(m.template_id) === templateId &&
          String(m.komponen_id ?? '') === '' &&
          String(m.packing_id ?? '') === '',
      )
      .map((m) => ({ m, b: bahan.find((x) => String(x.id) === String(m.bahan_id)) }))
      .filter((x): x is { m: Baris; b: Baris } => Boolean(x.b))
      .sort(
        (a, b) =>
          Number(a.m.urutan ?? 1) - Number(b.m.urutan ?? 1) ||
          String(a.b.nama).localeCompare(String(b.b.nama), 'id'),
      )
  }

  // Bahan packing yang tersusun di sebuah template (migrasi 0034), urut seperti di database.
  function susunPackingTemplate(templateId: string) {
    return templateBahan
      .filter((m) => String(m.template_id) === templateId && String(m.packing_id ?? '') !== '')
      .map((m) => ({ m, p: packing.find((x) => String(x.id) === String(m.packing_id)) }))
      .filter((x): x is { m: Baris; p: Baris } => Boolean(x.p))
      .sort(
        (a, b) =>
          Number(a.m.urutan ?? 1) - Number(b.m.urutan ?? 1) ||
          String(a.p.nama).localeCompare(String(b.p.nama), 'id'),
      )
  }

  // Komponen ½ jadi yang tersusun di sebuah template, urut seperti di database.
  function susunKomponenTemplate(templateId: string) {
    return templateBahan
      .filter((m) => String(m.template_id) === templateId && String(m.komponen_id ?? '') !== '')
      .map((m) => ({ m, k: template.find((x) => String(x.id) === String(m.komponen_id)) }))
      .filter((x): x is { m: Baris; k: Baris } => Boolean(x.k))
      .sort(
        (a, b) =>
          Number(a.m.urutan ?? 1) - Number(b.m.urutan ?? 1) ||
          String(a.k.nama).localeCompare(String(b.k.nama), 'id'),
      )
  }

  // HPP 1 buah ½ jadi yang belum pernah diproduksi: harga bahan hari ini menurut komposisinya,
  // boleh bertingkat. Siklus ditolak lewat sisa — sama seperti fun.hpp_komponen() di database.
  function hppKomponen(templateId: string, sisa = 10): number {
    const tpl = template.find((t) => String(t.id) === templateId)
    if (!tpl) throw buatGalat('Komponen tidak ditemukan di template Produksi.')
    if (sisa <= 0) {
      throw buatGalat(`Komposisi "${tpl.nama}" melingkar: ada ½ jadi yang memakai dirinya sendiri lewat komposisi.`)
    }
    let total = 0
    for (const { m, b } of susunBahanTemplate(templateId)) {
      total += perluBahan(b, m, 1) * Number(b.harga ?? 0)
    }
    for (const { m, p } of susunPackingTemplate(templateId)) {
      total += perluPacking(p, m, 1) * Number(p.harga ?? 0)
    }
    for (const { m, k } of susunKomponenTemplate(templateId)) {
      const terakhir = produksiTerakhir(String(k.id))
      const hpp = terakhir ? Number(terakhir.hpp_buah ?? 0) : hppKomponen(String(k.id), sisa - 1)
      total += hpp * Number(m.jumlah ?? 0)
    }
    return uang(total)
  }

  // Catatan produksi terakhir sebuah template: HPP-nya yang dibekukan saat template itu
  // dipakai sebagai komponen, sama seperti catat_produksi di database.
  function produksiTerakhir(templateId: string) {
    return produksi
      .filter((p) => String(p.template_id) === templateId)
      .sort(
        (a, b) =>
          String(b.tanggal ?? '').localeCompare(String(a.tanggal ?? '')) ||
          String(b.dibuat_pada ?? '').localeCompare(String(a.dibuat_pada ?? '')),
      )[0]
  }

  // Satukan dengan fun.perlu_bahan() di database: satuan beli bahan yang habis untuk
  // sejumlah produk. Bahan berkemasan memakai angka kali pakai di template (kosong/0
  // dibaca sebagai sekali).
  function perluBahan(b: Baris, m: Baris, jumlah: number) {
    if (String(b.cara_hitung) === 'kemasan') {
      // Ukuran potongan yang dipilih template menang atas ukuran utama di Daftar Bahan;
      // kosong berarti ikut ukuran utama, jadi baris template lama tetap sah.
      const perKemasan = Number(m.per_kemasan ?? b.produk_per_kemasan ?? 0)
      if (!(perKemasan > 0)) {
        throw buatGalat(`Bahan "${b.nama}": tulis dulu 1 kemasan untuk berapa produk di Daftar Bahan.`)
      }
      const mentah = Number(m.jumlah ?? 0)
      const kali = Number.isFinite(mentah) && mentah > 0 ? mentah : 1
      return bulat((jumlah * kali) / perKemasan)
    }
    const pemakaian = Number(m.jumlah ?? 0)
    if (!(pemakaian > 0)) throw buatGalat(`Bahan "${b.nama}": tulis dulu kebutuhannya untuk 1 produk.`)
    return bulat(pemakaian * jumlah)
  }

  // Satukan dengan fun.perlu_bahan() untuk bahan packing: satu satuan beli cukup untuk
  // paket_per_kemasan paket. Ukuran potongan template menang atas ukuran utama.
  function perluPacking(p: Baris, m: Baris, jumlah: number) {
    if (String(p.cara_hitung) === 'kemasan') {
      const perKemasan = Number(m.per_kemasan ?? p.paket_per_kemasan ?? 0)
      if (!(perKemasan > 0)) {
        throw buatGalat(
          `Bahan packing "${p.nama}": tulis dulu 1 kemasan untuk berapa paket di Input Bahan Packing.`,
        )
      }
      const mentah = Number(m.jumlah ?? 0)
      const kali = Number.isFinite(mentah) && mentah > 0 ? mentah : 1
      return bulat((jumlah * kali) / perKemasan)
    }
    const pemakaian = Number(m.jumlah ?? 0)
    if (!(pemakaian > 0)) {
      throw buatGalat(`Bahan packing "${p.nama}": tulis dulu kebutuhannya untuk 1 produk.`)
    }
    return bulat(pemakaian * jumlah)
  }

  function catatProduksi(args: Record<string, any>) {
    const templateId = String(args.p_template_id ?? '')
    const jumlah = Number(args.p_jumlah ?? 0)
    const tpl = template.find((t) => String(t.id) === templateId)
    if (!tpl) throw buatGalat('Template tidak ditemukan.')
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
      throw buatGalat('Jumlah produk yang dibuat harus lebih dari nol.')
    }
    const isi = susunBahanTemplate(templateId)
    const isiPacking = susunPackingTemplate(templateId)
    const isiKomponen = susunKomponenTemplate(templateId)
    if (!isi.length && !isiPacking.length && !isiKomponen.length) {
      throw buatGalat('Template ini belum punya komposisi, jadi tidak bisa diproduksi.')
    }

    const kurang: string[] = []
    for (const { m, b } of isi) {
      const perlu = perluBahan(b, m, jumlah)
      if (Number(b.kuantitas) < perlu) {
        const satuan = b.satuan ? ` ${String(b.satuan)}` : ''
        kurang.push(
          `${b.nama}: perlu ${angkaId(perlu)}${satuan}, sisa ${angkaId(Number(b.kuantitas))}${satuan}, ` +
            `kurang ${angkaId(perlu - Number(b.kuantitas))}${satuan}`,
        )
      }
    }
    for (const { m, p } of isiPacking) {
      const perlu = perluPacking(p, m, jumlah)
      if (Number(p.kuantitas) < perlu) {
        const satuan = p.satuan ? ` ${String(p.satuan)}` : ''
        kurang.push(
          `${p.nama}: perlu ${angkaId(perlu)}${satuan}, sisa ${angkaId(Number(p.kuantitas))}${satuan}, ` +
            `kurang ${angkaId(perlu - Number(p.kuantitas))}${satuan}`,
        )
      }
    }
    let adaKomponen = false
    for (const { m, k } of isiKomponen) {
      adaKomponen = true
      const mentah = Number(m.jumlah ?? 0)
      if (!(mentah > 0)) throw buatGalat(`Komponen "${k.nama}": tulis dulu kebutuhannya untuk 1 produk.`)
      const perlu = bulat(mentah * jumlah)
      const sisa =
        jumlahProduksi(String(k.id)) -
        jumlahKirim(String(k.id)) -
        jumlahTerpakai(String(k.id)) +
        jumlahPenyesuaian(String(k.id))
      if (sisa < perlu) {
        kurang.push(
          `${k.nama}: perlu ${angkaId(perlu)} buah, sisa ${angkaId(sisa)} buah, ` +
            `kurang ${angkaId(perlu - sisa)} buah`,
        )
      }
    }
    if (kurang.length) {
      throw buatGalat(
        `${adaKomponen || isiPacking.length ? 'Stok belum cukup' : 'Bahan belum cukup'}: ${kurang.join('; ')}`,
      )
    }

    // Harga jual boleh kosong. Kalau diisi, simpan ke catatan produksi dan template agar
    // harga terakhir muncul saat template dipilih lagi.
    const jualMentah = args.p_harga_jual
    const jual =
      jualMentah === null || jualMentah === undefined || String(jualMentah) === ''
        ? null
        : Number(String(jualMentah).replace(',', '.'))
    if (jual !== null && (!Number.isFinite(jual) || jual < 0)) {
      throw buatGalat('Harga jual tidak boleh negatif.', '23514')
    }

    const row: Baris = {
      id: idBaru('prd'),
      tanggal: args.p_tanggal ? String(args.p_tanggal) : new Date().toISOString().slice(0, 10),
      template_id: templateId,
      template_nama: String(tpl.nama),
      jumlah,
      harga_jual: jual === null ? null : uang(jual),
      hpp_buah: 0,
      hpp_total: 0,
      catatan: String(args.p_catatan ?? ''),
      pembuat_id: uidSekarang,
      dibuat_pada: new Date().toISOString(),
    }
    if (jual !== null) tpl.harga_jual = row.harga_jual
    produksi.push(row)

    let total = 0
    let urut = 0
    for (const { m, b } of isi) {
      urut += 1
      const terpakai = perluBahan(b, m, jumlah)
      // Yang dipotong lapisan tertua lebih dulu, dan biayanya dijumlah dari lapisan yang benar-benar
      // keluar. Jadi 5 dari stok 1.000 dan 5 dari stok 2.000 berbiaya 15.000, bukan 10 x 1.500.
      const rinci = pakaiLapisan('bahan', b.id, terpakai)
      const biaya = biayaRinci(rinci)
      sinkronLapisan('bahan', b.id)
      const harga = terpakai > 0 ? uang(biaya / terpakai) : 0

      total += biaya
      produksiBahan.push({
        id: idBaru('prb'),
        produksi_id: row.id,
        bahan_id: b.id,
        bahan_nama: String(b.nama),
        bahan_satuan: String(b.satuan ?? ''),
        harga,
        terpakai,
        biaya: uang(biaya),
        urutan: urut,
      })
    }

    // Bahan packing dipotong sesudah bahan, lewat lapisan packing yang sama dengan bekal
    // kirim. Biayanya ikut HPP, jadi hasil produksi tidak pernah lebih murah dari bahannya.
    for (const { m, p } of isiPacking) {
      urut += 1
      const terpakai = perluPacking(p, m, jumlah)
      const rinci = pakaiLapisan('packing', p.id, terpakai)
      const biaya = biayaRinci(rinci)
      sinkronLapisan('packing', p.id)
      const harga = terpakai > 0 ? uang(biaya / terpakai) : 0

      total += biaya
      produksiPacking.push({
        id: idBaru('prp'),
        produksi_id: row.id,
        packing_id: p.id,
        packing_nama: String(p.nama),
        packing_satuan: String(p.satuan ?? ''),
        harga,
        terpakai,
        biaya: uang(biaya),
        urutan: urut,
      })
    }

    // Komponen ½ jadi dipotong sesudah bahan. HPP per buahnya dari catatan produksi terakhir
    // komponen itu; kalau belum pernah diproduksi, dihitung dari komposisinya — sama seperti
    // fun.hpp_komponen() di database. Angkanya dibekukan di baris produksi_setengah.
    for (const { m, k } of isiKomponen) {
      urut += 1
      const terpakai = bulat(Number(m.jumlah ?? 0) * jumlah)
      const terakhir = produksiTerakhir(String(k.id))
      const hpp = terakhir ? Number(terakhir.hpp_buah ?? 0) : hppKomponen(String(k.id), 10)
      const biaya = uang(terpakai * hpp)
      total += biaya
      produksiSetengah.push({
        id: idBaru('prs'),
        produksi_id: row.id,
        komponen_id: k.id,
        komponen_nama: String(k.nama),
        terpakai,
        biaya,
        urutan: urut,
      })
    }

    // hpp_total menampung total mentah yang baru dibulatkan sekali (sama seperti kolom
    // numeric(16,2)), dan hpp_buah membagi total mentah itu — bukan total yang sudah dibulatkan.
    row.hpp_total = uang(total)
    row.hpp_buah = uang(total / jumlah)
    return salin(row)
  }

  // Satukan dengan fun.biji_ke_satuan() di database: biji yang cacat dinilai dengan takaran
  // "1 satuan beli isi berapa biji" yang disimpan lewat menu Data Rejeck Bahan.
  function bijiKeSatuan(biji: number, isi: number, nama: string, satuan: string) {
    if (!(isi > 0)) {
      throw buatGalat(
        `Bahan "${nama}": tulis dulu 1 ${satuan || 'kemasan'} isi berapa biji ` +
          'supaya bisa mencatat rejeck per biji.',
      )
    }
    return bulat(biji / isi)
  }

  function satuanTeks(satuan: unknown) {
    return String(satuan ?? '') === '' ? '' : ` ${String(satuan)}`
  }

  function isiPunya(args: Record<string, any>) {
    return args.p_isi !== null && args.p_isi !== undefined && String(args.p_isi) !== ''
  }

  // Catatan rejeck yang lahir dari Data Return tidak boleh dikoreksi dari halaman rejeck:
  // stok dan rugi catatan return itu dihitung dari baris apa adanya.
  const PESAN_REJECK_DARI_RETURN =
    'Catatan rejeck ini bagian dari Data Return. Perbaikinya lewat Data Return: hapus catatan return-nya, lalu catat ulang.'
  const dariReturn = (rejeckId: unknown) =>
    returnBagian.some((x) => String(x.rejeck_id ?? '') === String(rejeckId))

  // Bahan yang dibuang tidak nyambung ke produksi mana pun: potong stok, bekukan harga,
  // simpan ruginya. Sama seperti catat_rejeck() di database.
  function catatRejeck(args: Record<string, any>) {
    const bahanId = String(args.p_bahan_id ?? '')
    const punyaJumlah = args.p_jumlah !== null && args.p_jumlah !== undefined && String(args.p_jumlah) !== ''
    const punyaBiji = args.p_biji !== null && args.p_biji !== undefined && String(args.p_biji) !== ''
    const jumlah = punyaJumlah ? Number(String(args.p_jumlah).replace(',', '.')) : null
    const biji = punyaBiji ? Number(args.p_biji) : null

    if (punyaJumlah && punyaBiji) {
      throw buatGalat('Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.')
    }
    if (!punyaJumlah && !punyaBiji) {
      throw buatGalat('Tulis dulu berapa bahan yang dibuang, dalam satuan beli atau hitungan biji.')
    }
    if (punyaJumlah && (!Number.isFinite(jumlah) || jumlah! <= 0)) {
      throw buatGalat('Jumlah rejeck harus lebih dari nol.')
    }
    if (punyaBiji && (!Number.isFinite(biji) || biji! <= 0)) {
      throw buatGalat('Hitungan biji yang rejeck harus lebih dari nol.')
    }
    if (isiPunya(args) && !punyaBiji) {
      throw buatGalat('Takaran sekali pakai cuma dipakai kalau mencatat per biji.')
    }

    const b = bahan.find((x) => String(x.id) === bahanId)
    if (!b) throw buatGalat('Bahan tidak ditemukan di Daftar Bahan.')

    const satuan = satuanTeks(b.satuan)
    const takaranBahan = Number(b.isi_per_kemasan ?? 0)
    const takaran = punyaBiji ? (isiPunya(args) ? Number(args.p_isi) : takaranBahan) : takaranBahan
    const potong = punyaBiji
      ? bijiKeSatuan(biji!, takaran, String(b.nama), String(b.satuan ?? ''))
      : bulat(jumlah!)

    if (!(potong > 0)) {
      throw buatGalat(
        `Bahan "${b.nama}": rejeck ${punyaBiji ? `${angkaId(biji!)} biji` : `${angkaId(jumlah!)}${satuan}`} ` +
          `terlalu kecil untuk stok bahan ini, minimal 0,001${satuan || ' satu satuan beli'}.`,
      )
    }
    if (Number(b.kuantitas) < potong) {
      throw buatGalat(
        `Bahan "${b.nama}": rejeck ${angkaId(potong)}${satuan}, sisa di gudang cuma ` +
          `${angkaId(Number(b.kuantitas))}${satuan}, stok akan jadi minus.`,
      )
    }

    // Potongan diambil dari lapisan tertua, jadi ruginya memakai harga lapisan yang benar-benar
    // keluar. Harga di catatan = rata-rata ruginya per satuan (sama seperti catat_rejeck()).
    const rinci = pakaiLapisan('bahan', b.id, potong)
    const rugi = biayaRinci(rinci)

    const row: Baris = {
      id: idBaru('rjb'),
      tanggal: args.p_tanggal ? String(args.p_tanggal) : new Date().toISOString().slice(0, 10),
      bahan_id: b.id,
      bahan_nama: String(b.nama),
      bahan_satuan: String(b.satuan ?? ''),
      harga: uang(rugi / potong),
      isi_per_kemasan: bulat(takaran > 0 ? takaran : 0),
      biji: punyaBiji ? biji : null,
      jumlah: potong,
      rugi,
      alasan: String(args.p_alasan ?? '').trim(),
      pencatat_id: uidSekarang,
      dibuat_pada: new Date().toISOString(),
      lapisan_rinci: rinci,
    }
    rejeck.push(row)
    sinkronLapisan('bahan', b.id)
    return salin(row)
  }

  // Koreksi catatan: harga dan takaran tetap yang dibekukan saat catatan dibuat.
  function ubahRejeck(args: Record<string, any>) {
    const baris = rejeck.find((x) => String(x.id) === String(args.p_id ?? ''))
    if (!baris) throw buatGalat('Catatan rejeck tidak ditemukan.')
    if (dariReturn(baris.id)) throw buatGalat(PESAN_REJECK_DARI_RETURN)

    const punyaJumlah = args.p_jumlah !== null && args.p_jumlah !== undefined && String(args.p_jumlah) !== ''
    const punyaBiji = args.p_biji !== null && args.p_biji !== undefined && String(args.p_biji) !== ''
    if (punyaJumlah && punyaBiji) {
      throw buatGalat('Isi salah satu saja: jumlah dalam satuan beli, atau hitungan bijinya.')
    }
    if (isiPunya(args) && !punyaBiji) {
      throw buatGalat('Takaran sekali pakai cuma dipakai kalau mencatat per biji.')
    }

    const satuan = satuanTeks(baris.bahan_satuan)
    const takaranLama = Number(baris.isi_per_kemasan ?? 0)

    // Hanya memperbaiki tanggal/alasan: angka, harga, dan lapisannya tidak disentuh.
    if (!punyaJumlah && !punyaBiji) {
      if (args.p_tanggal) baris.tanggal = String(args.p_tanggal)
      if (args.p_alasan !== null && args.p_alasan !== undefined) baris.alasan = String(args.p_alasan).trim()
      return salin(baris)
    }

    let takaran: number
    let potong: number
    if (punyaBiji) {
      const biji = Number(args.p_biji)
      if (!Number.isFinite(biji) || biji <= 0) throw buatGalat('Hitungan biji yang rejeck harus lebih dari nol.')
      takaran = isiPunya(args) ? Number(args.p_isi) : takaranLama
      potong = bijiKeSatuan(biji, takaran, String(baris.bahan_nama), String(baris.bahan_satuan))
    } else {
      const jumlah = Number(String(args.p_jumlah).replace(',', '.'))
      if (!Number.isFinite(jumlah) || jumlah <= 0) throw buatGalat('Jumlah rejeck harus lebih dari nol.')
      takaran = takaranLama
      potong = bulat(jumlah)
    }

    if (!(potong > 0)) {
      throw buatGalat(
        `Bahan "${baris.bahan_nama}": rejeck ${punyaBiji ? `${angkaId(Number(args.p_biji))} biji` : `${angkaId(Number(args.p_jumlah))}${satuan}`} ` +
          `terlalu kecil untuk stok bahan ini, minimal 0,001${satuan || ' satu satuan beli'}.`,
      )
    }

    const b = bahan.find((x) => String(x.id) === String(baris.bahan_id))
    if (!b) throw buatGalat('Bahan dari catatan ini sudah dihapus dari Daftar Bahan.')

    // Potongan lama dilepas dulu ke lapisannya, jadi sisa yang diperiksa sama dengan angka lama
    // yang kembali. Diperiksa sebelum lapisan disentuh karena mode demo tidak bisa dibatalkan.
    const sisa = Number(b.kuantitas) + Number(baris.jumlah)
    if (sisa < potong) {
      throw buatGalat(
        `Bahan "${baris.bahan_nama}": rejeck ${angkaId(potong)}${satuan}, sisa di gudang cuma ` +
          `${angkaId(sisa)}${satuan}, stok akan jadi minus.`,
      )
    }

    if (Array.isArray(baris.lapisan_rinci) && baris.lapisan_rinci.length) {
      kembalikanLapisan('bahan', b.id, baris.lapisan_rinci)
    } else {
      buatLapisan('bahan', b.id, Number(baris.jumlah), Number(baris.harga), String(baris.tanggal))
      sinkronLapisan('bahan', b.id)
    }

    const rinci = pakaiLapisan('bahan', b.id, potong)
    const rugi = biayaRinci(rinci)
    baris.jumlah = potong
    baris.isi_per_kemasan = bulat(takaran > 0 ? takaran : 0)
    baris.harga = uang(rugi / potong)
    baris.rugi = rugi
    baris.lapisan_rinci = rinci
    if (punyaBiji) baris.biji = Number(args.p_biji)
    else baris.biji = null
    if (args.p_tanggal) baris.tanggal = String(args.p_tanggal)
    if (args.p_alasan !== null && args.p_alasan !== undefined) baris.alasan = String(args.p_alasan).trim()
    sinkronLapisan('bahan', b.id)
    return salin(baris)
  }

  function hapusRejeck(args: Record<string, any>) {
    const posisi = rejeck.findIndex((x) => String(x.id) === String(args.p_id ?? ''))
    if (posisi < 0) throw buatGalat('Catatan rejeck tidak ditemukan.')
    if (dariReturn(rejeck[posisi].id)) throw buatGalat(PESAN_REJECK_DARI_RETURN)
    const baris = rejeck[posisi]
    const b = bahan.find((x) => String(x.id) === String(baris.bahan_id))
    rejeck.splice(posisi, 1)
    if (!b) return
    if (Array.isArray(baris.lapisan_rinci) && baris.lapisan_rinci.length) {
      kembalikanLapisan('bahan', b.id, baris.lapisan_rinci)
    } else {
      buatLapisan('bahan', b.id, Number(baris.jumlah), Number(baris.harga), String(baris.tanggal))
      sinkronLapisan('bahan', b.id)
    }
  }

  // Baris kirim yang sudah punya catatan return tidak boleh diubah atau dihapus dari halaman
  // lain: hitungan "berapa yang balik" nyambung ke baris itu, bukan ke seharian.
  const PESAN_KIRIM_PUNYA_RETURN =
    'Barang ini sudah punya catatan return. Hapus catatan return-nya dulu kalau memang salah catat.'
  const punyaReturn = (barisId: unknown) =>
    returnBarang.some((r) => String(r.pengiriman_barang_id) === String(barisId))

  // Satu panggilan untuk satu barang yang balik. p_bagian berisi
  // [{bahan_id, jumlah, tindakan, alasan}] — semua bagian diperiksa dulu sebelum stok bergerak,
  // sama seperti catat_return() di database.
  function catatReturn(args: Record<string, any>) {
    const barisId = String(args.p_pengiriman_barang_id ?? '')
    const jumlah = Math.round(Number(args.p_jumlah ?? Number.NaN))
    if (!Number.isFinite(jumlah) || jumlah <= 0) {
      throw buatGalat('Jumlah return harus lebih dari nol.')
    }

    const k = pengirimanBarang.find((x) => String(x.id) === barisId)
    if (!k) throw buatGalat('Barang kiriman tidak ditemukan di Data Pengiriman.')

    const sudah = returnBarang
      .filter((r) => String(r.pengiriman_barang_id) === barisId)
      .reduce((a, r) => a + Number(r.jumlah), 0)
    const sisa = Number(k.jumlah) - sudah
    if (jumlah > sisa) {
      throw buatGalat(
        `Pengiriman ini ${angkaId(Number(k.jumlah))} buah, sudah dicatat return ${angkaId(sudah)} buah, ` +
          `sisa yang bisa di-return ${angkaId(sisa)} buah.`,
      )
    }

    const mentah = Array.isArray(args.p_bagian)
      ? args.p_bagian
      : typeof args.p_bagian === 'string' && args.p_bagian.trim() !== ''
        ? JSON.parse(args.p_bagian)
        : null
    if (!Array.isArray(mentah) || mentah.length === 0) {
      throw buatGalat('Tulis dulu bahan yang ikut dalam return.')
    }

    const diperiksa = mentah.map((bagian: Baris) => {
      const tindakan = String(bagian.tindakan ?? '')
      if (tindakan !== 'stok' && tindakan !== 'buang' && tindakan !== 'perbaiki') {
        throw buatGalat(`Tindakan bagian bahan tidak dikenal: ${tindakan || 'kosong'}`)
      }
      const potong = bulat(Number(String(bagian.jumlah ?? '').replace(',', '.')))
      if (!(potong > 0)) throw buatGalat('Jumlah bahan return harus lebih dari nol.')
      const b = bahan.find((x) => String(x.id) === String(bagian.bahan_id))
      if (!b) throw buatGalat('Bahan tidak ditemukan di Daftar Bahan.')
      return { bagian, tindakan, potong, b }
    })

    const tanggal = args.p_tanggal ? String(args.p_tanggal) : new Date().toISOString().slice(0, 10)
    const row: Baris = {
      id: idBaru('rtm'),
      tanggal,
      pengiriman_barang_id: k.id,
      jumlah,
      rugi: 0,
      catatan: String(args.p_catatan ?? '').trim(),
      pencatat_id: uidSekarang,
      dibuat_pada: new Date().toISOString(),
    }
    returnBarang.push(row)

    let rugi = 0
    diperiksa.forEach((d, i) => {
      // Harga asal: rata-rata biaya bahan ini di semua produksi template yang barangnya dikirim.
      // Uang yang sudah keluar itulah yang dipakai menilai barang yang balik, bukan harga hari ini.
      let biayaAsal = 0
      let terpakaiAsal = 0
      for (const pb of produksiBahan) {
        if (String(pb.bahan_id) !== String(d.b.id)) continue
        const p = produksi.find((x) => String(x.id) === String(pb.produksi_id))
        if (!p || String(p.template_id) !== String(k.template_id)) continue
        biayaAsal += Number(pb.biaya ?? 0)
        terpakaiAsal += Number(pb.terpakai ?? 0)
      }
      const asal =
        terpakaiAsal > 0 ? uang(biayaAsal / terpakaiAsal) : Number(d.b.harga ?? 0)

      const baris: Baris = {
        id: idBaru('rbg'),
        return_id: row.id,
        bahan_id: d.b.id,
        bahan_nama: String(d.b.nama),
        bahan_satuan: String(d.b.satuan ?? ''),
        harga: asal,
        jumlah: d.potong,
        tindakan: d.tindakan,
        rejeck_id: null,
        lapisan_id: null,
        rugi: 0,
        urutan: i + 1,
      }
      // Bagian yang menunggu perbaikan hanya disimpan: tidak ada stok yang bergerak.
      if (d.tindakan === 'perbaiki') {
        returnBagian.push(baris)
        return
      }
      // Barang yang balik menjadi lapisan baru di harga asal produksi. Bagian yang dibuang
      // langsung menghabiskan lapisan itu sendiri, jadi ruginya memakai harga yang sama dan
      // stok tidak terpotong dua kali.
      const lapisan = buatLapisan('bahan', d.b.id, d.potong, asal, tanggal)
      baris.lapisan_id = lapisan.id
      if (d.tindakan === 'buang') {
        const catatan: Baris = {
          id: idBaru('rjb'),
          tanggal,
          bahan_id: d.b.id,
          bahan_nama: String(d.b.nama),
          bahan_satuan: String(d.b.satuan ?? ''),
          harga: asal,
          isi_per_kemasan: bulat(Number(d.b.isi_per_kemasan ?? 0)),
          biji: null,
          jumlah: d.potong,
          rugi: uang(d.potong * asal),
          alasan: String(d.bagian.alasan ?? '').trim() || `Bagian dari return ${k.template_nama}`,
          pencatat_id: uidSekarang,
          dibuat_pada: new Date().toISOString(),
          lapisan_rinci: [{ lapisan_id: lapisan.id, jumlah: d.potong, harga: asal }],
        }
        rejeck.push(catatan)
        lapisan.sisa = 0
        rugi = uang(rugi + Number(catatan.rugi))
        baris.rejeck_id = catatan.id
        baris.rugi = catatan.rugi
      }
      sinkronLapisan('bahan', d.b.id)
      returnBagian.push(baris)
    })
    row.rugi = rugi

    return salin(row)
  }

  // Salah catat boleh dihapus: stok yang tadi masuk keluar lagi dan catatan rejeck yang lahir
  // dari return ini ikut hilang beserta ruginya. Sama seperti hapus_return() di database.
  function hapusReturn(args: Record<string, any>) {
    const id = String(args.p_id ?? '')
    const row = returnBarang.find((r) => String(r.id) === id)
    if (!row) throw buatGalat('Catatan return tidak ditemukan.')

    const bagian = returnBagian
      .filter((b) => String(b.return_id) === id)
      .sort((a, b) => Number(a.urutan) - Number(b.urutan))

    // Semua stok dihitung dulu sampai tuntas, baru ditulis — supaya kalau ada bahan yang
    // stoknya sudah terpakai, tidak ada satu pun angka yang keburu bergerak.
    const akan = new Map<string, number>()
    const lepas = new Map<string, string[]>()
    for (const b of bagian) {
      const bahanRow = bahan.find((x) => String(x.id) === String(b.bahan_id))
      if (!bahanRow) throw buatGalat('Bahan dari catatan ini sudah dihapus dari Daftar Bahan.')
      const idBahan = String(bahanRow.id)

      // Catatan baru menunjuk lapisan yang dibuatnya sendiri. Bagian 'stok' yang sudah terpakai
      // produksi tidak boleh dihapus diam-diam: barangnya sudah berubah jadi produk lain.
      if (b.lapisan_id) {
        const lapisan = lapisanBahan.find((l) => String(l.id) === String(b.lapisan_id))
        if (lapisan && b.tindakan === 'stok' && Number(lapisan.sisa) < Number(b.jumlah)) {
          throw buatGalat(
            `Bahan "${b.bahan_nama}": stok tinggal ${angkaId(Number(lapisan.sisa))}, ` +
              `bagian return ini ${angkaId(Number(b.jumlah))}, sudah terlanjur dipakai produksi. Koreksi stoknya dulu.`,
          )
        }
        lepas.set(idBahan, [...(lepas.get(idBahan) ?? []), String(b.lapisan_id)])
        continue
      }

      const keluar = b.tindakan === 'stok' || Boolean(b.rejeck_id)
      if (!keluar) continue
      const potonganRejeck = b.rejeck_id
        ? rejeck.find((x) => String(x.id) === String(b.rejeck_id))
        : null
      const sekarang = akan.get(idBahan) ?? Number(bahanRow.kuantitas)
      const balik = bulat(sekarang + Number(potonganRejeck?.jumlah ?? 0))
      if (balik < Number(b.jumlah)) {
        throw buatGalat(
          `Bahan "${b.bahan_nama}": stok tinggal ${angkaId(balik)}, ` +
            `bagian return ini ${angkaId(Number(b.jumlah))}, sudah terlanjur dipakai produksi. Koreksi stoknya dulu.`,
        )
      }
      akan.set(idBahan, bulat(balik - Number(b.jumlah)))
    }

    for (const b of bagian) {
      const posisiBagian = returnBagian.indexOf(b)
      if (posisiBagian >= 0) returnBagian.splice(posisiBagian, 1)
      // Catatan rejeck bagian return dihapus tanpa menyentuh lapisannya: lapisan return-nya yang
      // dilepas di bawah, jadi stok tidak dikembalikan dua kali.
      if (b.rejeck_id) {
        const posisiRejeck = rejeck.findIndex((x) => String(x.id) === String(b.rejeck_id))
        if (posisiRejeck >= 0) rejeck.splice(posisiRejeck, 1)
      }
      if (b.lapisan_id) {
        const posisiLapisan = lapisanBahan.findIndex((l) => String(l.id) === String(b.lapisan_id))
        if (posisiLapisan >= 0) lapisanBahan.splice(posisiLapisan, 1)
      }
    }
    for (const [idBahan, kuantitas] of akan) {
      const bahanRow = bahan.find((x) => String(x.id) === idBahan)
      if (!bahanRow) continue
      // Catatan return lama (sebelum ada lapisan): stoknya jatuh seperti dulu, lalu lapisan
      // disusulkan supaya angka layar dan isi lapisan tetap sama.
      bahanRow.kuantitas = kuantitas
      jagaLapisan('bahan', idBahan)
    }
    for (const idBahan of lepas.keys()) sinkronLapisan('bahan', idBahan)
    returnBarang.splice(returnBarang.indexOf(row), 1)
  }

  // Barang datang selalu menjadi lapisan baru dengan harganya sendiri, sama seperti
  // tambah_stok_bahan / tambah_stok_packing. Stok lama tidak ikut berubah harga.
  // Tanggal beli boleh dipilih; kalau kosong jatuh ke hari ini seperti database.
  function tambahStok(jenis: JenisStok, args: Record<string, any>, pesanCari: string) {
    const row = tabelStok(jenis).find((x) => String(x.id) === String(args.p_id ?? ''))
    if (!row) throw buatGalat(pesanCari)
    const jumlah = bulat(Number(args.p_jumlah ?? 0))
    const harga = uang(Number(args.p_harga ?? 0))
    const tanggal = String(args.p_tanggal ?? '').trim() || hariIni()
    if (!(jumlah > 0)) throw buatGalat('Jumlah barang datang harus lebih dari nol.')
    if (!Number.isFinite(harga) || harga < 0) throw buatGalat('Harga beli tidak boleh minus.')
    buatLapisan(jenis, row.id, jumlah, harga, tanggal)
    sinkronLapisan(jenis, row.id)
    return salin(row)
  }

  // Barang jadi yang dibeli dicatat sebagai baris produksi bersumber 'beli'. Stoknya ikut
  // v_barang_jadi dan HPP-nya jadi harga beli, sama seperti catat_barang_masuk().
  function catatBarangMasuk(args: Record<string, any>) {
    const tpl = template.find((t) => String(t.id) === String(args.p_template_id ?? ''))
    const jumlah = bulat(Number(args.p_jumlah ?? 0))
    const harga = uang(Number(args.p_harga ?? 0))
    if (!(jumlah > 0)) throw buatGalat('Jumlah barang yang masuk harus lebih dari nol.')
    if (!Number.isFinite(harga) || harga < 0) throw buatGalat('Harga beli tidak boleh negatif.')
    if (!tpl || String(tpl.jenis) !== 'jadi' || tpl.dibeli !== true) {
      throw buatGalat('Barang jadi itu tidak ditemukan di daftar barang jadi. Buat barangnya dulu di Input Barang Jadi.')
    }
    const row: Baris = {
      id: idBaru('prd'),
      tanggal: String(args.p_tanggal ?? '').trim() || hariIni(),
      template_id: tpl.id,
      template_nama: String(tpl.nama),
      jumlah,
      harga_jual: null,
      hpp_buah: harga,
      hpp_total: uang(harga * jumlah),
      catatan: String(args.p_catatan ?? ''),
      pembuat_id: uidSekarang,
      sumber: 'beli',
      dibuat_pada: new Date().toISOString(),
    }
    produksi.push(row)
    return salin(row)
  }

  // Tiruan simpan_barang_beli(): semua isian diperiksa sebelum ada data yang berubah.
  function simpanBarangBeli(args: Record<string, any>) {
    const kosong = (v: unknown) => v === null || v === undefined || String(v).trim() === ''
    const namaBarang = String(args.p_nama ?? '').trim()
    const varian = String(args.p_varian ?? '').trim()
    const satuan = String(args.p_satuan ?? '').trim().toLowerCase()
    const hargaJual = Number(args.p_harga_jual)
    const adaBeli = !kosong(args.p_jumlah)
    const jumlah = Number(args.p_jumlah)
    const harga = Number(args.p_harga)
    if (!namaBarang) throw buatGalat('Nama barangnya belum diisi.')
    if (!satuan) throw buatGalat('Satuan barangnya belum diisi.')
    if (kosong(args.p_harga_jual) || !Number.isFinite(hargaJual) || hargaJual < 0) {
      throw buatGalat('Harga jual harus angka dan tidak minus.')
    }
    if (adaBeli) {
      if (!Number.isInteger(jumlah) || jumlah <= 0) throw buatGalat('Jumlah masuk harus bilangan bulat lebih dari nol.')
      if (kosong(args.p_harga) || !Number.isFinite(harga) || harga < 0) throw buatGalat('Harga beli harus angka dan tidak minus.')
      if (kosong(args.p_tanggal)) throw buatGalat('Tanggal pembeliannya belum diisi.')
    } else if (kosong(args.p_template_id)) {
      throw buatGalat('Jumlah masuk harus lebih dari nol.')
    }
    const cocok = (t: Baris) => t.dibeli === true && String(t.jenis) === 'jadi'
    const sendiri = kosong(args.p_template_id)
      ? template.find(
          (t) =>
            cocok(t) &&
            String(t.nama_barang ?? t.nama).toLowerCase() === namaBarang.toLowerCase() &&
            String(t.varian ?? '').toLowerCase() === varian.toLowerCase(),
        )
      : template.find((t) => cocok(t) && String(t.id) === String(args.p_template_id))
    if (!kosong(args.p_template_id) && !sendiri) throw buatGalat('Barang beli tidak ditemukan.')
    const muatan = {
      ...(sendiri ?? {}),
      nama: namaBarang + (varian ? ` (${varian})` : ''),
      nama_barang: namaBarang,
      varian,
      satuan,
      harga_jual: hargaJual,
      catatan: args.p_catatan === null || args.p_catatan === undefined ? String(sendiri?.catatan ?? '') : String(args.p_catatan),
      jenis: 'jadi',
      dibeli: true,
    }
    const bersih = templateDibersihkan(muatan, sendiri)
    let tpl: Baris
    if (sendiri) {
      Object.assign(sendiri, bersih)
      tpl = sendiri
    } else {
      tpl = { id: idBaru('tpl'), dibuat_pada: new Date().toISOString(), ...bersih }
      template.push(tpl)
    }
    if (adaBeli) {
      catatBarangMasuk({ p_template_id: tpl.id, p_jumlah: jumlah, p_harga: harga, p_tanggal: args.p_tanggal, p_catatan: args.p_catatan })
    }
    return salin(tpl)
  }

  function simpanBarangBeliBanyak(args: Record<string, any>) {
    const baris = args.p_baris
    const tanggal = String(args.p_tanggal ?? '').trim()
    if (!tanggal) throw buatGalat('Tanggal pembeliannya belum diisi.')
    if (!Array.isArray(baris) || baris.length === 0) throw buatGalat('Tulis minimal satu barang di nota.')
    const templateSebelum = template.map(salin)
    const produksiSebelum = produksi.map(salin)
    const hasil: Baris[] = []
    try {
      for (let i = 0; i < baris.length; i++) {
        const isi = baris[i]
        if (!isi || typeof isi !== 'object' || Array.isArray(isi)) throw buatGalat(`Baris ${i + 1} tidak terbaca.`)
        try {
          hasil.push(simpanBarangBeli({
            p_nama: isi.nama,
            p_varian: isi.varian,
            p_satuan: isi.satuan,
            p_harga_jual: isi.harga_jual,
            p_jumlah: isi.jumlah,
            p_harga: isi.harga,
            p_tanggal: tanggal,
          }))
        } catch (e) {
          throw buatGalat(`Baris ${i + 1}: ${String((e as { message?: string })?.message ?? e)}`)
        }
      }
    } catch (e) {
      template.splice(0, template.length, ...templateSebelum)
      produksi.splice(0, produksi.length, ...produksiSebelum)
      throw e
    }
    return hasil.map(salin)
  }

  // Tiruan tambah_stok_barang_jadi() di migrasi 0038: penyesuaian hanya dicatat, stok tidak
  // ditimpa. Angka stok yang dibaca layar ikut berubah karena v_barang_jadi menjumlahkannya.
  function tambahStokBarangJadi(args: Record<string, any>) {
    const ketik = Number(args.p_jumlah ?? Number.NaN)
    if (!Number.isFinite(ketik) || !Number.isInteger(ketik)) {
      throw buatGalat('Jumlah penyesuaian harus angka utuh.')
    }
    if (ketik === 0) throw buatGalat('Jumlah penyesuaian tidak boleh nol.')
    const harga = Number(args.p_harga ?? 0)
    if (!Number.isFinite(harga) || harga < 0) {
      throw buatGalat('Harga per satuan tidak boleh minus.')
    }

    const tpl = template.find((t) => String(t.id) === String(args.p_id ?? ''))
    if (!tpl) throw buatGalat('Barang itu tidak ditemukan di daftar barang jadi.')

    const stok = Number(
      barangJadi().find((b) => String(b.template_id) === String(tpl.id))?.stok ?? 0,
    )
    if (stok + ketik < 0) {
      throw buatGalat(
        `Stok "${String(tpl.nama)}" tinggal ${angkaId(stok)}, penyesuaian ${angkaId(ketik)} ` +
          'akan membuatnya minus.',
      )
    }

    const hargaBulat = uang(harga)
    const row: Baris = {
      id: idBaru('psb'),
      pemilik: uidSekarang,
      template_id: tpl.id,
      tanggal: String(args.p_tanggal ?? '').trim() || hariIni(),
      jumlah: ketik,
      harga: hargaBulat,
      nilai: uang(ketik * hargaBulat),
      catatan: String(args.p_catatan ?? '').trim(),
      pencatat_id: uidSekarang,
      dibuat_pada: new Date().toISOString(),
    }
    penyesuaianStok.push(row)
    return salin(row)
  }

  // Tiruan ubah_penyesuaian_stok_barang() di migrasi 0039: angka baru menggantikan angka
  // lama, dan stok hasil akhirnya tidak boleh minus.
  function ubahStokBarangJadi(args: Record<string, any>) {
    const i = penyesuaianStok.findIndex((n) => String(n.id) === String(args.p_id ?? ''))
    if (i < 0) throw buatGalat('Catatan penyesuaian tidak ditemukan.')
    const lama = penyesuaianStok[i]

    const ketik = Number(args.p_jumlah ?? Number.NaN)
    if (!Number.isFinite(ketik) || !Number.isInteger(ketik)) {
      throw buatGalat('Jumlah penyesuaian harus angka utuh.')
    }
    if (ketik === 0) throw buatGalat('Jumlah penyesuaian tidak boleh nol.')
    const harga = Number(args.p_harga ?? 0)
    if (!Number.isFinite(harga) || harga < 0) {
      throw buatGalat('Harga per satuan tidak boleh minus.')
    }

    const tpl = template.find((t) => String(t.id) === String(lama.template_id))
    if (!tpl) throw buatGalat('Barang itu tidak ditemukan di daftar barang jadi.')

    const stok = Number(
      barangJadi().find((b) => String(b.template_id) === String(tpl.id))?.stok ?? 0,
    )
    if (stok - Number(lama.jumlah ?? 0) + ketik < 0) {
      throw buatGalat(
        `Stok "${String(tpl.nama)}" tinggal ${angkaId(stok)}, perubahan ini akan membuatnya minus.`,
      )
    }

    const hargaBulat = uang(harga)
    const row: Baris = {
      ...lama,
      tanggal: String(args.p_tanggal ?? '').trim() || String(lama.tanggal ?? hariIni()),
      jumlah: ketik,
      harga: hargaBulat,
      nilai: uang(ketik * hargaBulat),
      catatan: String(args.p_catatan ?? '').trim(),
    }
    penyesuaianStok[i] = row
    return salin(row)
  }

  // Tiruan hapus_penyesuaian_stok_barang() di migrasi 0039: menghapus SO mengembalikan
  // stok ke angka sebelum SO itu dicatat.
  function hapusStokBarangJadi(args: Record<string, any>) {
    const i = penyesuaianStok.findIndex((n) => String(n.id) === String(args.p_id ?? ''))
    if (i < 0) throw buatGalat('Catatan penyesuaian tidak ditemukan.')
    const lama = penyesuaianStok[i]
    const tpl = template.find((t) => String(t.id) === String(lama.template_id))
    if (!tpl) throw buatGalat('Barang itu tidak ditemukan di daftar barang jadi.')

    const stok = Number(
      barangJadi().find((b) => String(b.template_id) === String(tpl.id))?.stok ?? 0,
    )
    if (stok - Number(lama.jumlah ?? 0) < 0) {
      throw buatGalat(
        `Stok "${String(tpl.nama)}" tinggal ${angkaId(stok)}, menghapus penyesuaian ` +
          `${angkaId(Number(lama.jumlah ?? 0))} akan membuatnya minus.`,
      )
    }

    penyesuaianStok.splice(i, 1)
  }

  // Tiruan minta_ubah_so() di migrasi 0044. Mode demo memakai satu kumpulan data, jadi
  // kepemilikan baris tidak diperiksa seperti di database; yang ditiru adalah hak peran.
  function mintaUbahSo(args: Record<string, any>) {
    if (adminSekarang) {
      throw buatGalat('Akun master bisa mengubah SO langsung.')
    }
    const aksi = String(args.p_aksi ?? '')
    if (aksi !== 'ubah' && aksi !== 'hapus') throw buatGalat('Jenis permintaan izin tidak dikenal.')
    const alasan = String(args.p_alasan ?? '').trim()
    if (!alasan) throw buatGalat('Tulis dulu alasan permintaan izinnya.')

    const so = penyesuaianStok.find((n) => String(n.id) === String(args.p_so_id ?? ''))
    if (!so) throw buatGalat('Catatan penyesuaian tidak ditemukan.')
    if (permintaanUbahSo.some((q) => String(q.so_id) === String(so.id) && q.status === 'menunggu')) {
      throw buatGalat('SO ini sudah punya permintaan izin yang menunggu keputusan master.')
    }

    let jumlah: number | null = null
    let harga: number | null = null
    let tanggal: string | null = null
    let catatan: string | null = null
    if (aksi === 'ubah') {
      jumlah = Number(args.p_jumlah ?? Number.NaN)
      if (!Number.isFinite(jumlah) || !Number.isInteger(jumlah)) {
        throw buatGalat('Jumlah usulan harus angka utuh.')
      }
      if (jumlah === 0) throw buatGalat('Jumlah usulan tidak boleh nol.')
      harga = Number(args.p_harga ?? Number.NaN)
      if (!Number.isFinite(harga) || harga < 0) throw buatGalat('Harga usulan tidak boleh minus.')
      tanggal = String(args.p_tanggal ?? '').trim() || String(so.tanggal ?? hariIni())
      catatan = String(args.p_catatan ?? '').trim()
    }

    const row: Baris = {
      id: idBaru('pso'),
      pemilik: so.pemilik,
      so_id: so.id,
      pemohon_id: uidSekarang,
      aksi,
      jumlah,
      harga,
      tanggal,
      catatan,
      lama_jumlah: Number(so.jumlah ?? 0),
      lama_harga: Number(so.harga ?? 0),
      lama_tanggal: String(so.tanggal ?? ''),
      lama_catatan: String(so.catatan ?? ''),
      alasan,
      status: 'menunggu',
      catatan_keputusan: '',
      diputuskan_id: null,
      diputuskan_pada: null,
      dibuat_pada: new Date().toISOString(),
    }
    permintaanUbahSo.push(row)
    return salin(row)
  }

  // Tiruan putuskan_ubah_so() di migrasi 0044: master yang mengeksekusi, dan persetujuan
  // ditolak kalau SO sudah berubah sejak izin diminta.
  function putuskanUbahSo(args: Record<string, any>) {
    if (!adminSekarang) throw buatGalat('Hanya akun master yang bisa memutuskan permintaan SO.')
    const q = permintaanUbahSo.find((n) => String(n.id) === String(args.p_id ?? ''))
    if (!q) throw buatGalat('Permintaan izin tidak ditemukan.')
    if (q.status !== 'menunggu') throw buatGalat('Permintaan ini sudah diputuskan sebelumnya.')

    const catatanKeputusan = String(args.p_catatan ?? '').trim()
    const tutup = (status: string, catatan: string) => {
      q.status = status
      q.catatan_keputusan = catatan
      q.diputuskan_id = uidSekarang
      q.diputuskan_pada = new Date().toISOString()
      return salin(q)
    }

    if (args.p_setuju !== true) return tutup('ditolak', catatanKeputusan || 'Ditolak master.')

    const so = penyesuaianStok.find((n) => String(n.id) === String(q.so_id))
    if (!so) return tutup('ditolak', 'SO-nya sudah dihapus, jadi tidak ada yang bisa diubah.')

    const berubah =
      Number(so.jumlah ?? 0) !== Number(q.lama_jumlah ?? 0) ||
      Number(so.harga ?? 0) !== Number(q.lama_harga ?? 0) ||
      String(so.tanggal ?? '') !== String(q.lama_tanggal ?? '') ||
      String(so.catatan ?? '').trim() !== String(q.lama_catatan ?? '').trim()
    if (berubah) return tutup('ditolak', 'SO sudah berubah sejak izin diminta. Minta izin ulang.')

    if (q.aksi === 'ubah') {
      ubahStokBarangJadi({
        p_id: q.so_id,
        p_jumlah: q.jumlah,
        p_harga: q.harga,
        p_tanggal: q.tanggal,
        p_catatan: q.catatan ?? '',
      })
    } else {
      hapusStokBarangJadi({ p_id: q.so_id })
    }
    return tutup('disetujui', catatanKeputusan || 'Disetujui master.')
  }

  // Tiruan minta_izin_tabel() di migrasi 0046: staff mengirim nilai usulan dan alasannya untuk
  // tabel mana pun, dan master yang menjalankan perubahannya.
  function mintaIzinTabel(args: Record<string, any>) {
    if (adminSekarang) throw buatGalat('Akun master bisa mengubah data langsung.')
    const tabel = String(args.p_tabel ?? '')
    const aksi = String(args.p_aksi ?? '')
    const alasan = String(args.p_alasan ?? '').trim()
    const tabelIzin = ['bahan', 'packing', 'template', 'pengiriman', 'return_barang', 'rejeck_bahan']
    if (!tabelIzin.includes(tabel)) throw buatGalat('Jenis data permintaan izin tidak dikenal.')
    if (aksi !== 'ubah' && aksi !== 'hapus') throw buatGalat('Jenis permintaan izin tidak dikenal.')
    if (!alasan) throw buatGalat('Tulis dulu alasan permintaan izinnya.')
    const daftar = tabelData(tabel)
    if (!daftar) throw buatGalat(`Tabel ${tabel} tidak tersedia di mode demo.`)
    const row = daftar.find((n) => String(n.id) === String(args.p_baris_id ?? ''))
    if (!row) throw buatGalat('Data yang mau diubah tidak ditemukan.')
    if (
      permintaanIzinTabel.some(
        (q) =>
          String(q.tabel) === tabel &&
          String(q.baris_id) === String(row.id) &&
          String(q.aksi) === aksi &&
          q.status === 'menunggu',
      )
    ) {
      throw buatGalat('Data ini sudah punya permintaan izin yang menunggu keputusan master.')
    }

    const baru: Baris = {
      id: idBaru('piz'),
      pemilik: row.pemilik ?? uidSekarang,
      tabel,
      baris_id: row.id,
      aksi,
      usulan: aksi === 'ubah' ? { ...(args.p_usulan ?? {}) } : {},
      lama: salin(row),
      ringkas: String(args.p_ringkas ?? ''),
      alasan,
      status: 'menunggu',
      catatan_keputusan: '',
      diputuskan_id: null,
      diputuskan_pada: null,
      dibuat_pada: new Date().toISOString(),
    }
    permintaanIzinTabel.push(baru)
    return salin(baru)
  }

  // Tiruan putuskan_izin_tabel(): persetujuan menjalankan perubahan yang sama seperti tombol
  // master, dan ditolak kalau nilai yang diusulkan sudah berubah sejak izin diminta.
  function putuskanIzinTabel(args: Record<string, any>) {
    if (!adminSekarang) throw buatGalat('Hanya akun master yang bisa memutuskan permintaan izin.')
    const q = permintaanIzinTabel.find((n) => String(n.id) === String(args.p_id ?? ''))
    if (!q) throw buatGalat('Permintaan izin tidak ditemukan.')
    if (q.status !== 'menunggu') throw buatGalat('Permintaan ini sudah diputuskan sebelumnya.')

    const catatanKeputusan = String(args.p_catatan ?? '').trim()
    const tutup = (status: string, catatan: string) => {
      q.status = status
      q.catatan_keputusan = catatan
      q.diputuskan_id = uidSekarang
      q.diputuskan_pada = new Date().toISOString()
      return salin(q)
    }

    if (args.p_setuju !== true) return tutup('ditolak', catatanKeputusan || 'Ditolak master.')

    const tabel = String(q.tabel)
    const daftar = tabelData(tabel)
    const row = daftar?.find((n) => String(n.id) === String(q.baris_id))
    if (!row || !daftar) {
      return tutup('ditolak', 'Data-nya sudah dihapus, jadi tidak ada yang bisa diubah.')
    }

    const usulan = (q.usulan ?? {}) as Baris
    if (q.aksi === 'ubah') {
      for (const kunci of Object.keys(usulan)) {
        if (kunci === 'potongan' || kunci === 'komposisi' || kunci === 'p_barang') continue
        if (String((q.lama as Baris)?.[kunci] ?? '') !== String(row[kunci] ?? '')) {
          return tutup('ditolak', 'Data sudah berubah sejak izin diminta. Minta izin ulang.')
        }
      }
    }

    // Nilai anak (potongan, komposisi, barang kirim) tidak ikut disalin ke baris induk.
    const nilai: Baris = { ...usulan }
    delete nilai.potongan
    delete nilai.komposisi
    delete nilai.p_barang

    if (q.aksi === 'ubah' && tabel === 'bahan') {
      Object.assign(row, bahanDibersihkan({ ...row, ...nilai }, row))
      const sisa = bahanPecahan.filter((p) => String(p.bahan_id) !== String(row.id))
      bahanPecahan.splice(0, bahanPecahan.length, ...sisa)
      for (const n of (usulan.potongan as unknown[]) ?? []) {
        bahanPecahan.push({ id: idBaru('bpc'), bahan_id: row.id, jumlah_bagian: Number(n) })
      }
      jagaLapisan('bahan', row.id)
    } else if (q.aksi === 'ubah' && tabel === 'packing') {
      Object.assign(row, packingDibersihkan({ ...row, ...nilai }, row))
      const sisa = packingPecahan.filter((p) => String(p.packing_id) !== String(row.id))
      packingPecahan.splice(0, packingPecahan.length, ...sisa)
      for (const n of (usulan.potongan as unknown[]) ?? []) {
        packingPecahan.push({ id: idBaru('ppc'), packing_id: row.id, jumlah_bagian: Number(n) })
      }
      jagaLapisan('packing', row.id)
    } else if (q.aksi === 'ubah' && tabel === 'template') {
      Object.assign(row, templateDibersihkan({ ...row, ...nilai }, row))
      if ('komposisi' in usulan) {
        const sisa = templateBahan.filter((m) => String(m.template_id) !== String(row.id))
        templateBahan.splice(0, templateBahan.length, ...sisa)
        const isi = (usulan.komposisi as Baris[]) ?? []
        isi.forEach((m, i) => {
          templateBahan.push({ id: idBaru('tbi'), ...m, template_id: row.id, urutan: m.urutan ?? i + 1 })
        })
      }
    } else if (q.aksi === 'ubah' && tabel === 'pengiriman') {
      ubahPengiriman({ p_id: q.baris_id, p_tanggal: usulan.p_tanggal, p_barang: usulan.p_barang })
    } else if (q.aksi === 'ubah' && tabel === 'rejeck_bahan') {
      ubahRejeck({
        p_id: q.baris_id,
        p_jumlah: usulan.p_jumlah ?? null,
        p_biji: usulan.p_biji ?? null,
        p_isi: usulan.p_isi ?? null,
        p_tanggal: usulan.p_tanggal ?? null,
        p_alasan: usulan.p_alasan ?? '',
      })
    } else if (q.aksi === 'hapus' && tabel === 'bahan') {
      if (
        templateBahan.some((m) => String(m.bahan_id) === String(row.id)) ||
        rejeck.some((x) => String(x.bahan_id) === String(row.id)) ||
        returnBagian.some((x) => String(x.bahan_id) === String(row.id)) ||
        produksiBahan.some((x) => String(x.bahan_id) === String(row.id)) ||
        paketBagian.some((m) => String(m.bahan_id ?? '') === String(row.id))
      ) {
        throw buatGalat(`Bahan "${String(row.nama)}" masih dipakai, jadi tidak bisa dihapus.`, '23503')
      }
      daftar.splice(daftar.indexOf(row), 1)
      hapusLapisanBarang('bahan', row.id)
    } else if (q.aksi === 'hapus' && tabel === 'packing') {
      if (
        paketBagian.some((m) => String(m.packing_id) === String(row.id)) ||
        templateBahan.some((m) => String(m.packing_id) === String(row.id))
      ) {
        throw buatGalat(
          `Bahan packing "${String(row.nama)}" masih dipakai, jadi tidak bisa dihapus.`,
          '23503',
        )
      }
      daftar.splice(daftar.indexOf(row), 1)
      hapusLapisanBarang('packing', row.id)
    } else if (q.aksi === 'hapus' && tabel === 'template') {
      if (
        produksi.some((p) => String(p.template_id) === String(row.id)) ||
        pengirimanBarang.some((p) => String(p.template_id) === String(row.id)) ||
        templateBahan.some((m) => String(m.komponen_id) === String(row.id))
      ) {
        throw buatGalat(`Template "${String(row.nama)}" masih terpakai, jadi tidak bisa dihapus.`, '23503')
      }
      const sisa = templateBahan.filter((m) => String(m.template_id) !== String(row.id))
      templateBahan.splice(0, templateBahan.length, ...sisa)
      daftar.splice(daftar.indexOf(row), 1)
    } else if (q.aksi === 'hapus' && tabel === 'pengiriman') {
      hapusPengiriman({ p_id: q.baris_id })
    } else if (q.aksi === 'hapus' && tabel === 'return_barang') {
      hapusReturn({ p_id: q.baris_id })
    } else if (q.aksi === 'hapus' && tabel === 'rejeck_bahan') {
      hapusRejeck({ p_id: q.baris_id })
    } else {
      throw buatGalat('Permintaan izin ini tidak bisa dijalankan.')
    }

    return tutup('disetujui', catatanKeputusan || 'Disetujui master.')
  }

  function jalankanRpc(nama: string, args: Record<string, any>): Hasil {
    try {
      if (nama === 'klaim_akun') return { data: null, error: null }
      if (nama === 'simpan_barang_beli') {
        const hasil = simpanBarangBeli(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'simpan_barang_beli_banyak') {
        const hasil = simpanBarangBeliBanyak(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'tambah_stok_bahan') {
        const hasil = tambahStok('bahan', args, 'Bahan tidak ditemukan di Daftar Bahan.')
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'tambah_stok_packing') {
        const hasil = tambahStok('packing', args, 'Bahan packing tidak ditemukan di daftar.')
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'catat_produksi') {
        const hasil = catatProduksi(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'catat_barang_masuk') {
        const hasil = catatBarangMasuk(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'catat_rejeck') {
        const hasil = catatRejeck(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'ubah_rejeck') {
        if (!adminSekarang) throw buatGalat('Mengubah catatan rejeck hanya bisa dilakukan akun master.')
        const hasil = ubahRejeck(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'hapus_rejeck') {
        if (!adminSekarang) throw buatGalat('Menghapus catatan rejeck hanya bisa dilakukan akun master.')
        hapusRejeck(args)
        simpanDemo()
        return { data: null, error: null }
      }
      if (nama === 'catat_pengiriman') {
        const hasil = catatPengiriman(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'ubah_pengiriman') {
        if (!adminSekarang) throw buatGalat('Mengubah catatan kirim hanya bisa dilakukan akun master.')
        const hasil = ubahPengiriman(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'hapus_pengiriman') {
        if (!adminSekarang) throw buatGalat('Menghapus catatan kirim hanya bisa dilakukan akun master.')
        hapusPengiriman(args)
        simpanDemo()
        return { data: null, error: null }
      }
      if (nama === 'catat_return') {
        const hasil = catatReturn(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'hapus_return') {
        if (!adminSekarang) throw buatGalat('Menghapus catatan return hanya bisa dilakukan akun master.')
        hapusReturn(args)
        simpanDemo()
        return { data: null, error: null }
      }
      if (nama === 'tambah_stok_barang_jadi') {
        const hasil = tambahStokBarangJadi(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'ubah_penyesuaian_stok_barang') {
        if (!adminSekarang) throw buatGalat('Mengubah SO hanya bisa dilakukan akun master.')
        const hasil = ubahStokBarangJadi(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'hapus_penyesuaian_stok_barang') {
        if (!adminSekarang) throw buatGalat('Menghapus SO hanya bisa dilakukan akun master.')
        hapusStokBarangJadi(args)
        simpanDemo()
        return { data: null, error: null }
      }
      if (nama === 'minta_ubah_so') {
        const hasil = mintaUbahSo(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'putuskan_ubah_so') {
        const hasil = putuskanUbahSo(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'minta_izin_tabel') {
        const hasil = mintaIzinTabel(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'putuskan_izin_tabel') {
        const hasil = putuskanIzinTabel(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      return { data: null, error: { message: 'Fungsi ' + nama + ' tidak tersedia di mode demo.' } }
    } catch (e) {
      return { data: null, error: bungkusGalat(e) }
    }
  }

  class DemoQuery implements PromiseLike<Hasil> {
    tabel: string
    operasi: Operasi = 'pilih'
    muatan: Baris | Baris[] | null = null
    filter: Filter[] = []
    urutan: Urutan[] = []
    rentang: [number, number] | null = null
    mode: 'banyak' | 'satu' | 'mungkin' = 'banyak'
    ambilData = false

    constructor(tabel: string) {
      this.tabel = tabel
    }

    select(_kolom = '*') {
      if (this.operasi !== 'pilih') this.ambilData = true
      return this
    }

    eq(kolom: string, nilai: unknown) {
      this.filter.push((b) => b[kolom] === nilai)
      return this
    }

    // Dipakai tabel lapisan untuk membaca yang masih bersisa saja.
    gt(kolom: string, nilai: number) {
      this.filter.push((b) => Number(b[kolom] ?? 0) > nilai)
      return this
    }

    order(kolom: string, opsi?: { ascending?: boolean }) {
      this.urutan.push({ kolom, naik: opsi?.ascending !== false })
      return this
    }

    range(dari: number, sampai: number) {
      this.rentang = [dari, sampai]
      return this
    }

    insert(muatan: Baris | Baris[]) {
      this.operasi = 'tambah'
      this.muatan = muatan
      return this
    }

    update(muatan: Baris) {
      this.operasi = 'ubah'
      this.muatan = muatan
      return this
    }

    delete() {
      this.operasi = 'hapus'
      return this
    }

    single() {
      this.mode = 'satu'
      return this
    }

    maybeSingle() {
      this.mode = 'mungkin'
      return this
    }

    then<TResult1 = Hasil, TResult2 = never>(
      onfulfilled?: ((value: Hasil) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return Promise.resolve(this.jalankan()).then(onfulfilled, onrejected)
    }

    jalankan(): Hasil {
      try {
        if (this.operasi === 'pilih') return this.pilih()
        const hasil = this.operasi === 'hapus' ? this.hapus() : this.tulis()
        if (!hasil.error) simpanDemo()
        return hasil
      } catch (e) {
        return { data: null, error: bungkusGalat(e) }
      }
    }

    pilih(): Hasil {
      let rows = barisDasar(this.tabel)
      for (const saring of this.filter) rows = rows.filter(saring)
      if (this.urutan.length) {
        for (let i = this.urutan.length - 1; i >= 0; i--) {
          const { kolom, naik } = this.urutan[i]
          rows = [...rows].sort((a, b) => banding(a[kolom], b[kolom], naik))
        }
      }
      if (this.rentang) rows = rows.slice(this.rentang[0], this.rentang[1] + 1)

      if (this.mode === 'satu') {
        if (!rows.length) {
          return { data: null, error: { message: 'Data demo tidak ditemukan.', code: 'PGRST116' } }
        }
        return { data: salin(rows[0]), error: null }
      }
      if (this.mode === 'mungkin') {
        return { data: rows[0] ? salin(rows[0]) : null, error: null }
      }
      return { data: rows.map(salin), error: null }
    }

    tulis(): Hasil {
      if (this.operasi === 'tambah') {
        const daftar = Array.isArray(this.muatan) ? this.muatan : this.muatan ? [this.muatan] : []
        if (daftar.length < 2) return this.balikkan(daftar.map((m) => this.tambahSatu(m)))
        // Satu insert banyak baris itu semua-atau-gagal di database. Mode demo menyisipkan
        // barisnya satu per satu, jadi baris yang sudah masuk harus ditarik lagi kalau baris
        // berikutnya ditolak — kalau tidak, layar yang menghapus lalu menulis ulang bekal
        // akan meninggalkan separuh daftar baru di samping bekal lama yang dikembalikan.
        const tabel = tabelData(this.tabel)
        if (!tabel) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
        const sebelum = tabel.slice()
        try {
          return this.balikkan(daftar.map((m) => this.tambahSatu(m)))
        } catch (galat) {
          tabel.splice(0, tabel.length, ...sebelum)
          throw galat
        }
      }

      if (this.operasi === 'ubah') {
        // Semua tabel: baris yang sudah ada hanya boleh diubah akun master, tanpa terkecuali.
        if (!adminSekarang) throw buatGalat('Mengubah data tabel hanya bisa dilakukan akun master.')
        const daftar = tabelData(this.tabel)
        if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
        const target = daftar.filter((b) => this.filter.every((saring) => saring(b)))
        for (const row of target) {
          if (this.tabel === 'bahan') {
            Object.assign(row, bahanDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
            // Menulis kuantitas langsung tetap menggerakkan lapisan, sama seperti pemicu
            // fun.jaga_lapisan_stok() di database.
            jagaLapisan('bahan', row.id)
          } else if (this.tabel === 'packing') {
            Object.assign(row, packingDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
            jagaLapisan('packing', row.id)
          } else if (this.tabel === 'template') {
            Object.assign(row, templateDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else if (this.tabel === 'template_bahan') {
            Object.assign(row, bahanTemplateDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else if (this.tabel === 'template_packing') {
            Object.assign(row, paketDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else if (this.tabel === 'template_packing_bagian') {
            Object.assign(row, bagianPaketDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else {
            Object.assign(row, this.muatan)
          }
        }
        return this.balikkan(target)
      }

      return { data: null, error: { message: 'Operasi demo tidak dikenal.' } }
    }

    tambahSatu(muatan: Baris) {
      if (this.tabel === 'bahan') return tambahBahan(muatan)
      if (this.tabel === 'bahan_pecahan') return tambahPecahan('bahan', muatan)
      if (this.tabel === 'kategori_bahan') return tambahKategoriBahan(muatan)
      if (this.tabel === 'packing') return tambahPacking(muatan)
      if (this.tabel === 'packing_pecahan') return tambahPecahan('packing', muatan)
      if (this.tabel === 'kategori_packing') return tambahKategoriPacking(muatan)
      if (this.tabel === 'template') return tambahTemplate(muatan)
      if (this.tabel === 'template_bahan') return tambahTemplateBahan(muatan)
      if (this.tabel === 'template_packing') return tambahPaket(muatan)
      if (this.tabel === 'template_packing_bagian') return tambahBagianPaket(muatan)

      const daftar = tabelData(this.tabel)
      if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
      const row: Baris = {
        id: idBaru('baris'),
        ...muatan,
      }
      daftar.push(row)
      return row
    }

    hapus(): Hasil {
      // Semua tabel: menghapus baris lama juga butuh akun master.
      if (!adminSekarang) throw buatGalat('Menghapus data tabel hanya bisa dilakukan akun master.')
      const daftar = tabelData(this.tabel)
      if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
      const target = daftar.filter((b) => this.filter.every((saring) => saring(b)))
      for (const row of target) {
        if (this.tabel === 'bahan' && templateBahan.some((m) => String(m.bahan_id) === String(row.id))) {
          throw buatGalat(`Bahan "${row.nama}" masih dipakai di template produksi.`, '23503')
        }
        if (this.tabel === 'bahan' && rejeck.some((x) => String(x.bahan_id) === String(row.id))) {
          throw buatGalat(`Bahan "${row.nama}" masih punya catatan rejeck.`, '23503')
        }
        if (this.tabel === 'bahan' && returnBagian.some((x) => String(x.bahan_id) === String(row.id))) {
          throw buatGalat(`Bahan "${row.nama}" masih punya catatan return.`, '23503')
        }
        // Di database asli produksi_bahan dibatasi on delete restrict, jadi mode demo harus
        // menolak hal yang sama: kalau tidak, bahan bisa hilang sementara catatan produksinya tetap ada.
        if (this.tabel === 'bahan' && produksiBahan.some((x) => String(x.bahan_id) === String(row.id))) {
          throw buatGalat(`Bahan "${row.nama}" masih terpakai di catatan produksi.`, '23503')
        }
        if (this.tabel === 'pengiriman_barang' && punyaReturn(row.id)) {
          throw buatGalat(PESAN_KIRIM_PUNYA_RETURN, '23503')
        }
        if (this.tabel === 'bahan' && paketBagian.some((m) => String(m.bahan_id ?? '') === String(row.id))) {
          throw buatGalat(`Bahan "${row.nama}" masih dipakai di template packing.`, '23503')
        }
        if (this.tabel === 'packing' && paketBagian.some((m) => String(m.packing_id) === String(row.id))) {
          throw buatGalat(`Bahan packing "${row.nama}" masih dipakai di template paket.`, '23503')
        }
        // Bahan packing sekarang juga bisa jadi komponen produksi (migrasi 0034). Database
        // menahan penghapusannya lewat on delete restrict, jadi demo harus menolak juga.
        if (this.tabel === 'packing' && templateBahan.some((m) => String(m.packing_id) === String(row.id))) {
          throw buatGalat(`Bahan packing "${row.nama}" masih dipakai di template produksi.`, '23503')
        }
        if (this.tabel === 'packing' && produksiPacking.some((x) => String(x.packing_id) === String(row.id))) {
          throw buatGalat(`Bahan packing "${row.nama}" masih terpakai di catatan produksi.`, '23503')
        }
        if (this.tabel === 'template_packing') {
          if (pengirimanBarang.some((b) => String(b.paket_id) === String(row.id))) {
            throw buatGalat(`Template paket "${row.nama}" sudah terpakai di Data Pengiriman.`, '23503')
          }
          for (let i = paketBagian.length - 1; i >= 0; i--) {
            if (String(paketBagian[i].paket_id) === String(row.id)) paketBagian.splice(i, 1)
          }
        }
        if (this.tabel === 'template') {
          if (pengirimanBarang.some((b) => String(b.template_id) === String(row.id))) {
            throw buatGalat(`Template "${row.nama}" sudah tercatat di Data Pengiriman.`, '23503')
          }
          if (produksiSetengah.some((s) => String(s.komponen_id) === String(row.id))) {
            throw buatGalat(`Template "${row.nama}" sudah dipakai sebagai komponen di template lain.`, '23503')
          }
          if (produksi.some((p) => String(p.template_id) === String(row.id))) {
            throw buatGalat(`Template "${row.nama}" sudah punya catatan produksi, jadi tidak bisa dihapus.`, '23503')
          }
          for (let i = templateBahan.length - 1; i >= 0; i--) {
            if (String(templateBahan[i].template_id) === String(row.id)) templateBahan.splice(i, 1)
          }
        }
        const posisi = daftar.indexOf(row)
        if (posisi >= 0) daftar.splice(posisi, 1)
        if (this.tabel === 'bahan') {
          hapusLapisanBarang('bahan', row.id)
          for (let i = bahanPecahan.length - 1; i >= 0; i--) {
            if (String(bahanPecahan[i].bahan_id) === String(row.id)) bahanPecahan.splice(i, 1)
          }
        }
        if (this.tabel === 'packing') {
          hapusLapisanBarang('packing', row.id)
          for (let i = packingPecahan.length - 1; i >= 0; i--) {
            if (String(packingPecahan[i].packing_id) === String(row.id)) packingPecahan.splice(i, 1)
          }
        }
      }
      return { data: null, error: null }
    }

    balikkan(rows: Baris[]): Hasil {
      if (this.mode === 'satu' && !rows.length) {
        return { data: null, error: { message: 'Data demo tidak ditemukan.', code: 'PGRST116' } }
      }
      let data: any = null
      if (this.ambilData) {
        data = this.mode === 'banyak' ? rows.map(salin) : rows[0] ? salin(rows[0]) : null
      }
      return { data, error: null }
    }
  }

  const profilSekarang = profil.find((p) => String(p.id) === uidSekarang)
  const pengguna = {
    id: uidSekarang,
    email: adminSekarang ? 'demo@namustore.local' : 'staf@namustore.local',
    aud: 'authenticated',
    role: 'authenticated',
    user_metadata: { nama: String(profilSekarang?.nama ?? 'Staf Demo') },
    app_metadata: { provider: 'email' },
    created_at: hariLalu(120),
  }
  const sesi = {
    access_token: 'demo-lokal',
    refresh_token: 'demo-lokal',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(sekarang / 1000) + 3600,
    user: pengguna,
  }

  const auth = {
    getSession: async () => ({ data: { session: sesi }, error: null }),
    getUser: async () => ({ data: { user: pengguna }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithPassword: async () => ({ data: { user: pengguna, session: sesi }, error: null }),
    signUp: async () => ({ data: { user: pengguna, session: sesi }, error: null }),
    signOut: async () => ({ error: null }),
  }

  // Data contoh pratinjau gudang: semua catatan lahir dari fungsi yang sama dengan input
  // pengguna (tambahStok, catatProduksi, catatPengiriman, catatReturn, catatRejeck), jadi
  // stok bahan, lapisan biaya, HPP beku, rugi return, dan stok barang jadi tetap cocok.
  if (demoAwalDenganData && !simpanan) {
    const hariLaluTanggal = (hari: number) =>
      new Date(sekarang - hari * 86_400_000).toISOString().slice(0, 10)

    // Barang datang hari ini dengan harga beli baru: sebagian naik, sebagian turun,
    // jadi tanda "2 harga" dan riwayat lapisan mudah ditemukan di Daftar Bahan.
    tambahStok('bahan', { p_id: 'bhn-kl-01', p_jumlah: 40, p_harga: 3100 }, 'Bahan contoh tidak ditemukan.')
    tambahStok('bahan', { p_id: 'bhn-ct-01', p_jumlah: 500, p_harga: 380 }, 'Bahan contoh tidak ditemukan.')
    tambahStok('bahan', { p_id: 'bhn-pk-01', p_jumlah: 5, p_harga: 19000 }, 'Bahan contoh tidak ditemukan.')
    tambahStok('bahan', { p_id: 'bhn-bb-01', p_jumlah: 4, p_harga: 88000 }, 'Bahan contoh tidak ditemukan.')
    tambahStok('packing', { p_id: 'pkg-du-01', p_jumlah: 100, p_harga: 2600 }, 'Bahan packing contoh tidak ditemukan.')
    tambahStok('packing', { p_id: 'pkg-la-01', p_jumlah: 10, p_harga: 9800 }, 'Bahan packing contoh tidak ditemukan.')

    // Rantai empat tingkat disiapkan dulu: produksi Proses Barang 1, 2, dan 3 persis
    // sejumlah yang dirakit barang jadi, supaya stok tingkat antara habis dan
    // kembali ke nol. Bodi kayu sengaja disisakan 24 buah (batch 10 + 14 di bawah) supaya
    // baris "terpakai" di ringkasan stok langsung kelihatan.
    catatProduksi({ p_template_id: 'tpl-6', p_jumlah: 80, p_tanggal: hariLaluTanggal(13), p_catatan: 'Body kaleng untuk celengan' })
    catatProduksi({ p_template_id: 'tpl-7', p_jumlah: 80, p_tanggal: hariLaluTanggal(12), p_catatan: 'Kaleng siap motif' })
    catatProduksi({ p_template_id: 'tpl-4', p_jumlah: 68, p_tanggal: hariLaluTanggal(13), p_catatan: 'Bodi celengan kayu' })
    catatProduksi({ p_template_id: 'tpl-8', p_jumlah: 48, p_tanggal: hariLaluTanggal(8), p_catatan: "Bodi ka'bah 20 siap rakit" })
    catatProduksi({ p_template_id: 'tpl-11', p_jumlah: 20, p_tanggal: hariLaluTanggal(7), p_catatan: 'Rakit siap celengan kayu' })
    catatProduksi({ p_template_id: 'tpl-9', p_jumlah: 65, p_tanggal: hariLaluTanggal(13), p_catatan: 'Papan gantungan kunci' })
    catatProduksi({ p_template_id: 'tpl-10', p_jumlah: 65, p_tanggal: hariLaluTanggal(12), p_catatan: 'Gantungan siap dengan stiker dan tali' })

    // Proses Barang 3: merapikan hasil Proses Barang 2 jadi ½ jadi 3, persis sejumlah yang
    // dibutuhkan barang jadi, supaya stok tingkat antara kembali ke nol.
    catatProduksi({ p_template_id: 'tpl-12', p_jumlah: 80, p_tanggal: hariLaluTanggal(11), p_catatan: 'Kaleng motif siap rakit' })
    catatProduksi({ p_template_id: 'tpl-13', p_jumlah: 48, p_tanggal: hariLaluTanggal(7), p_catatan: "Ka'bah 20 siap rakit" })
    catatProduksi({ p_template_id: 'tpl-14', p_jumlah: 65, p_tanggal: hariLaluTanggal(11), p_catatan: 'Mini 12 siap rakit' })
    catatProduksi({ p_template_id: 'tpl-15', p_jumlah: 20, p_tanggal: hariLaluTanggal(6), p_catatan: 'Kayu siap rakit' })

    // Produksi tersebar dua belas hari supaya riwayat produksi dan laporan omset terasa hidup.
    catatProduksi({ p_template_id: 'tpl-1', p_jumlah: 18, p_tanggal: hariLaluTanggal(12), p_harga_jual: 18000, p_catatan: 'Produksi contoh celengan kaleng' })
    catatProduksi({ p_template_id: 'tpl-1', p_jumlah: 24, p_tanggal: hariLaluTanggal(10), p_harga_jual: 18000, p_catatan: 'Tambah stok celengan kaleng' })
    catatProduksi({ p_template_id: 'tpl-2', p_jumlah: 16, p_tanggal: hariLaluTanggal(8), p_harga_jual: 25000, p_catatan: 'Produksi contoh celengan kayu' })
    catatProduksi({ p_template_id: 'tpl-3', p_jumlah: 40, p_tanggal: hariLaluTanggal(7), p_harga_jual: 8000, p_catatan: 'Produksi contoh gantungan kunci' })
    catatProduksi({ p_template_id: 'tpl-2', p_jumlah: 10, p_tanggal: hariLaluTanggal(5), p_harga_jual: 25000, p_catatan: 'Pesanan minggu ini' })
    // Satu batch dengan harga jual beda, supaya riwayat produksi dan laporan omset
    // punya lebih dari satu angka untuk dibandingkan.
    catatProduksi({ p_template_id: 'tpl-1', p_jumlah: 8, p_tanggal: hariLaluTanggal(3), p_harga_jual: 17000, p_catatan: 'Uji coba harga baru' })
    catatProduksi({ p_template_id: 'tpl-1', p_jumlah: 30, p_tanggal: hariLaluTanggal(2), p_harga_jual: 18000, p_catatan: 'Produksi contoh celengan kaleng' })
    catatProduksi({ p_template_id: 'tpl-3', p_jumlah: 25, p_tanggal: hariLaluTanggal(2), p_harga_jual: 8000, p_catatan: 'Tambah stok gantungan kunci' })
    catatProduksi({ p_template_id: 'tpl-2', p_jumlah: 22, p_tanggal: hariIni(), p_harga_jual: 25000, p_catatan: 'Produksi contoh celengan kayu' })
    // Alur ½ jadi: dua batch bodi ekstra jadi stok cadangan yang belum terpakai.
    catatProduksi({ p_template_id: 'tpl-4', p_jumlah: 10, p_tanggal: hariLaluTanggal(6), p_catatan: 'Bodi celengan kayu' })
    catatProduksi({ p_template_id: 'tpl-4', p_jumlah: 14, p_tanggal: hariLaluTanggal(4), p_catatan: 'Tambah bodi celengan kayu' })
    catatProduksi({ p_template_id: 'tpl-5', p_jumlah: 12, p_tanggal: hariLaluTanggal(3), p_harga_jual: 28000, p_catatan: 'Rakit celengan kayu' })
    catatProduksi({ p_template_id: 'tpl-5', p_jumlah: 8, p_tanggal: hariLaluTanggal(1), p_harga_jual: 28000, p_catatan: 'Rakit pesanan minggu ini' })

    // Rejeck murni: satuan beli (stiker, cat, flanel) dan per biji (paku memakai
    // takaran isi_per_kemasan yang tersimpan di Daftar Bahan).
    catatRejeck({ p_bahan_id: 'bhn-fl-01', p_jumlah: 6, p_tanggal: hariLaluTanggal(6), p_alasan: 'Kena noda minyak' })
    catatRejeck({ p_bahan_id: 'bhn-cat-02', p_jumlah: 1, p_tanggal: hariLaluTanggal(5), p_alasan: 'Menggumpal di dalam kaleng' })
    catatRejeck({ p_bahan_id: 'bhn-pk-01', p_biji: 25, p_tanggal: hariLaluTanggal(3), p_alasan: 'Ujung paku tumpul' })
    catatRejeck({ p_bahan_id: 'bhn-ct-01', p_jumlah: 50, p_tanggal: hariLaluTanggal(1), p_alasan: 'Warna pudar kena sinar matahari' })
    catatRejeck({ p_bahan_id: 'bhn-pk-01', p_biji: 30, p_tanggal: hariLaluTanggal(1), p_alasan: 'Kepala paku bengkok' })

    // Empat hari kirim: ada paket utama + paket sisa, ada dua pembeli dalam satu hari,
    // dan tiga template produk ikut semua.
    catatPengiriman({
      p_tanggal: hariLaluTanggal(6),
      p_barang: [
        { template_id: 'tpl-1', jumlah: 12, pembeli: 'Toko Anugerah', paket_id: 'pkt-1', jumlah_paket: 2 },
      ],
    })
    catatPengiriman({
      p_tanggal: hariLaluTanggal(4),
      p_barang: [
        { template_id: 'tpl-2', jumlah: 8, pembeli: 'Kios Pak Slamet', paket_id: 'pkt-2', jumlah_paket: 1 },
        { template_id: 'tpl-3', jumlah: 20, pembeli: 'Toko Sumber Rezeki', paket_id: 'pkt-4', jumlah_paket: 1 },
      ],
    })
    catatPengiriman({
      p_tanggal: hariLaluTanggal(1),
      p_barang: [
        {
          template_id: 'tpl-1',
          jumlah: 10,
          pembeli: 'Toko Barokah',
          paket_id: 'pkt-1',
          jumlah_paket: 1,
          paket_sisa: { paket_id: 'pkt-1', jumlah_paket: 1, jumlah: 4 },
        },
        {
          template_id: 'tpl-3',
          jumlah: 30,
          pembeli: 'Toko Barokah',
          paket_id: 'pkt-4',
          jumlah_paket: 1,
          paket_sisa: { paket_id: 'pkt-4', jumlah_paket: 1, jumlah: 10 },
        },
      ],
    })
    catatPengiriman({
      p_tanggal: hariIni(),
      p_barang: [
        { template_id: 'tpl-2', jumlah: 12, pembeli: 'Bu Rina', paket_id: 'pkt-2', jumlah_paket: 1 },
        { template_id: 'tpl-1', jumlah: 5, pembeli: 'Pak Hendra', paket_id: 'pkt-1', jumlah_paket: 1 },
      ],
    })

    // Tiga catatan return dari kiriman di atas: tindakan per bahan mencakup ketiganya —
    // stok kembali ke lapisan, buang jadi catatan rejeck, perbaiki cuma tercatat.
    const kirimKaleng = pengirimanBarang.find(
      (b) => String(b.template_id) === 'tpl-1' && String(b.pembeli) === 'Toko Barokah',
    )
    if (!kirimKaleng) throw buatGalat('Baris kirim contoh kaleng tidak ditemukan.')
    catatReturn({
      p_pengiriman_barang_id: kirimKaleng.id,
      p_jumlah: 3,
      p_tanggal: hariIni(),
      p_catatan: 'Dua kaleng lecet, satu bodi penyok',
      p_bagian: [
        { bahan_id: 'bhn-kl-01', jumlah: 1, tindakan: 'buang', alasan: 'Bodi penyok, tidak bisa dipakai' },
        { bahan_id: 'bhn-kl-02', jumlah: 1, tindakan: 'stok' },
        { bahan_id: 'bhn-ct-01', jumlah: 2, tindakan: 'perbaiki' },
      ],
    })
    const kirimKayu = pengirimanBarang.find(
      (b) => String(b.template_id) === 'tpl-2' && String(b.pembeli) === 'Bu Rina',
    )
    if (!kirimKayu) throw buatGalat('Baris kirim contoh kayu tidak ditemukan.')
    catatReturn({
      p_pengiriman_barang_id: kirimKayu.id,
      p_jumlah: 1,
      p_tanggal: hariIni(),
      p_catatan: 'Kayu retak di sambungan',
      p_bagian: [
        { bahan_id: 'bhn-tp-01', jumlah: 0.2, tindakan: 'buang', alasan: 'Sambungan retak, tidak bisa dipakai' },
        { bahan_id: 'bhn-sk-01', jumlah: 2, tindakan: 'stok' },
        { bahan_id: 'bhn-bd-01', jumlah: 4, tindakan: 'stok' },
      ],
    })
    const kirimGantungan = pengirimanBarang.find(
      (b) => String(b.template_id) === 'tpl-3' && String(b.pembeli) === 'Toko Sumber Rezeki',
    )
    if (!kirimGantungan) throw buatGalat('Baris kirim contoh gantungan kunci tidak ditemukan.')
    catatReturn({
      p_pengiriman_barang_id: kirimGantungan.id,
      p_jumlah: 2,
      p_tanggal: hariLaluTanggal(2),
      p_catatan: 'Dua gantungan kunci kembali karena kayu retak',
      p_bagian: [
        { bahan_id: 'bhn-tp-01', jumlah: 0.1, tindakan: 'buang', alasan: 'Kayu retak, tidak bisa dipakai' },
        { bahan_id: 'bhn-ct-01', jumlah: 2, tindakan: 'buang', alasan: 'Stiker lecet terkelupas' },
        { bahan_id: 'bhn-sk-02', jumlah: 2, tindakan: 'stok' },
      ],
    })
    // Potongan triplek ke-3 (1 lembar untuk 20 produk) dipakai template gantungan kunci,
    // jadi hanya ada di pratinjau gudang — daftar potongan contoh tetap 5 dan 2.
    bahanPecahan.push({ id: 'bpc-3', bahan_id: 'bhn-tp-01', jumlah_bagian: 20, dibuat_pada: hariLaluTanggal(3) })
    simpanDemo()
  }

  // Tambahkan sekali ke demo gudang, termasuk simpanan lama. Gunakan catatan baru
  // agar stok, nama, dan isian pengguna tidak ditimpa saat contoh ini diperkenalkan.
  if (demoAwalDenganData && !contohSekolah) {
    const tanggalLalu = (hari: number) => {
      const d = new Date(sekarang)
      d.setDate(d.getDate() - hari)
      return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
    }
    const buatContoh = (nama: string, jenis: string, hargaJual: number, dibeli = false, rinci: Baris = {}) => {
      let unik = nama
      let urutan = 1
      while (template.some((t) => String(t.nama).trim().toLowerCase() === unik.toLowerCase())) {
        unik = `${nama} (contoh ${urutan++})`
      }
      return tambahTemplate({ nama: unik, jenis, harga_jual: hargaJual, dibeli, catatan: 'Simulasi paket sekolah', ...rinci })
    }
    const seragam = buatContoh('Seragam sekolah putih M', 'jadi', 90000, true, { nama_barang: 'Seragam sekolah putih', varian: 'M' })
    const dasi = buatContoh('Dasi sekolah merah', 'jadi', 15000, true)
    const kaosKaki = buatContoh('Kaos kaki sekolah putih', 'jadi', 18000, true, { satuan: 'pasang' })
    const topi = buatContoh('Topi sekolah merah', 'jadi', 0, true)
    const pembelian = [
      { barang: seragam, jumlah: 20, harga: 55000, hari: 8 },
      { barang: seragam, jumlah: 10, harga: 60000, hari: 5 },
      { barang: dasi, jumlah: 40, harga: 8000, hari: 8 },
      { barang: kaosKaki, jumlah: 50, harga: 10000, hari: 8 },
      { barang: topi, jumlah: 12, harga: 15000, hari: 5 },
    ]
    for (const p of pembelian) {
      catatBarangMasuk({
        p_template_id: p.barang.id, p_jumlah: p.jumlah, p_harga: p.harga,
        p_tanggal: tanggalLalu(p.hari), p_catatan: 'Simulasi pembelian dari produsen',
      })
    }
    const siap = buatContoh('Paket seragam siap', 'setengah3', 0)
    for (const [urutan, barang] of [seragam, dasi, kaosKaki].entries()) {
      tambahTemplateBahan({ template_id: siap.id, komponen_id: barang.id, jumlah: 1, urutan })
    }
    catatProduksi({ p_template_id: siap.id, p_jumlah: 10, p_tanggal: tanggalLalu(3), p_catatan: 'Simulasi P3: seragam, dasi, kaos kaki' })
    const paket = buatContoh('Paket sekolah lengkap', 'jadi', 115000)
    tambahTemplateBahan({ template_id: paket.id, komponen_id: siap.id, jumlah: 1, urutan: 0 })
    catatProduksi({ p_template_id: paket.id, p_jumlah: 8, p_tanggal: tanggalLalu(2), p_harga_jual: 115000, p_catatan: 'Simulasi bundel siap dijual' })
    contohSekolah = true
    simpanDemo()
  }

  return {
    auth,
    from: (tabel: string) => new DemoQuery(tabel),
    rpc: (nama: string, args?: Record<string, any>) => Promise.resolve(jalankanRpc(nama, args ?? {})),
  }
}
