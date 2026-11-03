/*
 * Mode demo: data contoh dan hasil input disimpan di perangkat ini saja
 * (localStorage), tidak pernah dikirim ke Supabase atau Google Drive.
 * Tekan "Reset data" untuk kembali ke contoh awal.
 */

import { KUNCI_DEMO } from './mode'

type Baris = Record<string, any>
type Galat = { message: string; code?: string } | null
type Hasil = { data: any; error: Galat; count?: number | null }
type Filter = (baris: Baris) => boolean
type Urutan = { kolom: string; naik: boolean }
type Operasi = 'pilih' | 'tambah' | 'ubah' | 'hapus' | 'upsert'
type JenisMutasi = 'masuk' | 'keluar' | 'pindah'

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
  return { ...baris }
}

function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

function banding(a: unknown, b: unknown, naik: boolean) {
  const kiri = a ?? ''
  const kanan = b ?? ''
  let hasil = 0
  if (typeof kiri === 'number' && typeof kanan === 'number') hasil = kiri - kanan
  else hasil = String(kiri).localeCompare(String(kanan), 'id')
  return naik ? hasil : -hasil
}

type SimpananDemo = {
  versi: 1
  nomor: number
  gudang: Baris[]
  lokasi: Baris[]
  kategori: Baris[]
  barang: Baris[]
  harga: Baris[]
  satuan: Baris[]
  profil: Baris[]
  mutasi: Baris[]
  stok: [string, [string, number][]][]
  // Belum ada di simpanan lama, jadi tetap boleh hilang saat dibaca kembali.
  resep?: Baris[]
}

function bacaSimpananDemo(): SimpananDemo | null {
  try {
    const mentah = localStorage.getItem(KUNCI_DEMO)
    if (!mentah) return null
    const data = JSON.parse(mentah) as SimpananDemo
    if (!data || data.versi !== 1 || !Number.isFinite(data.nomor)) return null
    const daftar = ['gudang', 'lokasi', 'kategori', 'barang', 'harga', 'satuan', 'profil', 'mutasi', 'stok'] as const
    for (const nama of daftar) {
      if (!Array.isArray(data[nama])) return null
    }
    return data
  } catch {
    return null
  }
}

export function buatKlienDemo() {
  let nomor = 1000
  const idBaru = (awalan: string) => `${awalan}-${++nomor}`
  const sekarang = Date.now()
  const menitLalu = (menit: number) => new Date(sekarang - menit * 60_000).toISOString()
  const hariLalu = (hari: number) => {
    const tanggal = new Date(sekarang - hari * 86_400_000)
    tanggal.setHours(9, 0, 0, 0)
    return tanggal.toISOString()
  }

  const gudang: Baris[] = [
    {
      id: 'gdg-utama',
      kode: 'GDG-UTAMA',
      nama: 'Gudang utama',
      alamat: 'Jl. Melati No. 12, Jakarta',
      aktif: true,
      dibuat_pada: hariLalu(120),
    },
    {
      id: 'gdg-cabang',
      kode: 'GDG-CABANG',
      nama: 'Gudang cabang',
      alamat: 'Ruko Bekasi Mas Blok C',
      aktif: true,
      dibuat_pada: hariLalu(80),
    },
  ]

  const lokasi: Baris[] = [
    { id: 'rak-a01', gudang_id: 'gdg-utama', kode: 'A-01', label: 'Rak depan', aktif: true },
    { id: 'rak-a02', gudang_id: 'gdg-utama', kode: 'A-02', label: 'Rak tengah', aktif: true },
    { id: 'rak-b01', gudang_id: 'gdg-utama', kode: 'B-01', label: 'Rak belakang', aktif: true },
    { id: 'rak-c01', gudang_id: 'gdg-cabang', kode: 'C-01', label: 'Rak cabang', aktif: true },
  ]

  const kategori: Baris[] = [
    { id: 'kat-kemasan', nama: 'Kemasan & kado', aktif: true },
    { id: 'kat-alat-tulis', nama: 'Alat tulis', aktif: true },
    { id: 'kat-elektronik', nama: 'Elektronik', aktif: true },
    { id: 'kat-rumah', nama: 'Perawatan rumah', aktif: true },
  ]

  const barang: Baris[] = [
    {
      id: 'brg-ak-1001',
      kode_sku: 'AK-1001',
      barcode: '8990001000011',
      nama: 'Alas Kue 15 cm',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-kemasan',
      stok_min: 20,
      aktif: true,
      dibuat_pada: hariLalu(100),
    },
    {
      id: 'brg-ak-1002',
      kode_sku: 'AK-1002',
      barcode: '8990001000028',
      nama: 'Alas Kue 20 cm',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-kemasan',
      stok_min: 15,
      aktif: true,
      dibuat_pada: hariLalu(100),
    },
    {
      id: 'brg-ak-1003',
      kode_sku: 'AK-1003',
      barcode: '8990001000035',
      nama: 'Pita Kado 2 cm',
      satuan: 'roll',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-kemasan',
      stok_min: 10,
      aktif: true,
      dibuat_pada: hariLalu(95),
    },
    {
      id: 'brg-at-2001',
      kode_sku: 'AT-2001',
      barcode: '8990002000010',
      nama: 'Kertas HVS A4 80 gsm',
      satuan: 'rim',
      satuan_beli: 'dus',
      jenis: 'barang',
      kategori_id: 'kat-alat-tulis',
      stok_min: 10,
      aktif: true,
      dibuat_pada: hariLalu(90),
    },
    {
      id: 'brg-at-2002',
      kode_sku: 'AT-2002',
      barcode: '8990002000027',
      nama: 'Pulpen Gel Hitam',
      satuan: 'pcs',
      satuan_beli: 'box',
      jenis: 'barang',
      kategori_id: 'kat-alat-tulis',
      stok_min: 24,
      aktif: true,
      dibuat_pada: hariLalu(90),
    },
    {
      id: 'brg-at-2003',
      kode_sku: 'AT-2003',
      barcode: '8990002000034',
      nama: 'Spidol Papan Putih',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-alat-tulis',
      stok_min: 12,
      aktif: true,
      dibuat_pada: hariLalu(85),
    },
    {
      id: 'brg-el-3001',
      kode_sku: 'EL-3001',
      barcode: '8990003000019',
      nama: 'Kabel USB-C 1 m',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-elektronik',
      stok_min: 10,
      aktif: true,
      dibuat_pada: hariLalu(70),
    },
    {
      id: 'brg-el-3002',
      kode_sku: 'EL-3002',
      barcode: '8990003000026',
      nama: 'Adaptor 20 W',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-elektronik',
      stok_min: 8,
      aktif: true,
      dibuat_pada: hariLalu(70),
    },
    {
      id: 'brg-el-3003',
      kode_sku: 'EL-3003',
      barcode: '8990003000033',
      nama: 'Baterai AA',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-elektronik',
      stok_min: 30,
      aktif: true,
      dibuat_pada: hariLalu(65),
    },
    {
      id: 'brg-el-3004',
      kode_sku: 'EL-3004',
      barcode: '8990003000040',
      nama: 'Lampu LED 9 W',
      satuan: 'pcs',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-elektronik',
      stok_min: 6,
      aktif: false,
      dibuat_pada: hariLalu(60),
    },
    {
      id: 'brg-pr-4001',
      kode_sku: 'PR-4001',
      barcode: '8990004000018',
      nama: 'Sabun Cuci Piring 800 ml',
      satuan: 'botol',
      satuan_beli: 'dus',
      jenis: 'barang',
      kategori_id: 'kat-rumah',
      stok_min: 12,
      aktif: true,
      dibuat_pada: hariLalu(45),
    },
    {
      id: 'brg-pr-4002',
      kode_sku: 'PR-4002',
      barcode: '8990004000025',
      nama: 'Tisu Gulung',
      satuan: 'roll',
      satuan_beli: 'pack',
      jenis: 'barang',
      kategori_id: 'kat-rumah',
      stok_min: 24,
      aktif: true,
      dibuat_pada: hariLalu(45),
    },
    {
      id: 'brg-js-5001',
      kode_sku: 'JS-5001',
      barcode: '',
      nama: 'Jasa Bungkus Kado',
      satuan: 'jasa',
      satuan_beli: 'jasa',
      jenis: 'jasa',
      kategori_id: 'kat-kemasan',
      stok_min: 0,
      aktif: true,
      dibuat_pada: hariLalu(30),
    },
    {
      id: 'brg-cg-6001',
      kode_sku: 'CG-6001',
      barcode: '8990006000017',
      nama: 'Celengan Kaleng Polos',
      satuan: 'pcs',
      satuan_beli: 'pcs',
      jenis: 'barang',
      kategori_id: 'kat-rumah',
      stok_min: 5,
      aktif: true,
      dibuat_pada: hariLalu(20),
    },
    {
      id: 'brg-bh-7001',
      kode_sku: 'BH-7001',
      barcode: '',
      nama: 'Badan Kaleng Kosong',
      satuan: 'pcs',
      satuan_beli: 'lusin',
      jenis: 'barang',
      kategori_id: 'kat-rumah',
      stok_min: 24,
      aktif: true,
      dibuat_pada: hariLalu(20),
    },
    {
      id: 'brg-bh-7002',
      kode_sku: 'BH-7002',
      barcode: '',
      nama: 'Stiker Pembungkus Kaleng',
      satuan: 'lembar',
      satuan_beli: 'roll',
      jenis: 'barang',
      kategori_id: 'kat-kemasan',
      stok_min: 50,
      aktif: true,
      dibuat_pada: hariLalu(20),
    },
    {
      id: 'brg-bh-7003',
      kode_sku: 'BH-7003',
      barcode: '',
      nama: 'Tutup Celengan Plastik',
      satuan: 'pcs',
      satuan_beli: 'lusin',
      jenis: 'barang',
      kategori_id: 'kat-rumah',
      stok_min: 24,
      aktif: true,
      dibuat_pada: hariLalu(20),
    },
    {
      id: 'brg-bh-7004',
      kode_sku: 'BH-7004',
      barcode: '',
      nama: 'Pack Kiriman Bubble',
      satuan: 'pcs',
      satuan_beli: 'bal',
      jenis: 'barang',
      kategori_id: 'kat-kemasan',
      stok_min: 20,
      aktif: true,
      dibuat_pada: hariLalu(20),
    },
  ]

  const harga: Baris[] = [
    ['brg-ak-1001', 1200, 2000, 10],
    ['brg-ak-1002', 1500, 2500, 10],
    ['brg-ak-1003', 3000, 5500, 12],
    ['brg-at-2001', 48000, 58000, 5],
    ['brg-at-2002', 2500, 4000, 12],
    ['brg-at-2003', 6500, 9500, 12],
    ['brg-el-3001', 18000, 32000, 6],
    ['brg-el-3002', 85000, 135000, 6],
    ['brg-el-3003', 3500, 5500, 24],
    ['brg-el-3004', 14000, 24000, 6],
    ['brg-pr-4001', 14500, 21000, 6],
    ['brg-pr-4002', 4200, 6500, 10],
    ['brg-js-5001', 0, 5000, 1],
    ['brg-cg-6001', 6500, 15000, 1],
    ['brg-bh-7001', 3000, 0, 12],
    ['brg-bh-7002', 800, 0, 50],
    ['brg-bh-7003', 1200, 0, 12],
    ['brg-bh-7004', 1500, 0, 25],
  ].map(([barang_id, harga_modal, harga_jual, minimum_beli]) => ({
    id: `hrg-${String(barang_id).slice(4)}`,
    barang_id,
    harga_modal,
    harga_jual,
    minimum_beli,
    akun_persediaan: '110401',
    akun_beban_pokok_penjualan: '5101',
    akun_retur_penjualan: '400003',
    akun_retur_pembelian: '110401',
  }))

  // Contoh satu barang jadi dan bahan pembentuknya, sama seperti aturan tabel resep di database.
  const resep: Baris[] = [
    { produk_id: 'brg-cg-6001', bahan_id: 'brg-bh-7001', jumlah: 1, catatan: '', diubah_pada: hariLalu(4) },
    { produk_id: 'brg-cg-6001', bahan_id: 'brg-bh-7002', jumlah: 1, catatan: 'dua sisi', diubah_pada: hariLalu(4) },
    { produk_id: 'brg-cg-6001', bahan_id: 'brg-bh-7003', jumlah: 1, catatan: '', diubah_pada: hariLalu(4) },
    { produk_id: 'brg-cg-6001', bahan_id: 'brg-bh-7004', jumlah: 1, catatan: '', diubah_pada: hariLalu(4) },
  ]

  const satuan: Baris[] = [
    { id: 'sat-1', barang_id: 'brg-ak-1001', satuan: 'pack', rasio: 10, urutan: 1 },
    { id: 'sat-2', barang_id: 'brg-at-2001', satuan: 'dus', rasio: 5, urutan: 1 },
    { id: 'sat-3', barang_id: 'brg-at-2002', satuan: 'pack', rasio: 12, urutan: 1 },
    { id: 'sat-4', barang_id: 'brg-at-2002', satuan: 'box', rasio: 144, urutan: 2 },
    { id: 'sat-5', barang_id: 'brg-el-3003', satuan: 'pack', rasio: 4, urutan: 1 },
    { id: 'sat-6', barang_id: 'brg-pr-4002', satuan: 'pack', rasio: 10, urutan: 1 },
  ]

  const profil: Baris[] = [
    { id: 'demo-admin', nama: 'Sari Wulandari', peran: 'admin', aktif: true },
    { id: 'demo-staff', nama: 'Bima Pratama', peran: 'staff', aktif: true },
    { id: 'demo-pending', nama: 'Nadia Putri', peran: 'staff', aktif: false },
  ]

  const mutasi: Baris[] = [
    {
      id: 'mut-1',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-ak-1001',
      jenis: 'masuk',
      jumlah: 20,
      dari_lokasi_id: null,
      ke_lokasi_id: 'rak-a01',
      pembuat_id: 'demo-admin',
      referensi: 'PO-2601',
      satuan_pakai: 'pack',
      rasio_pakai: 10,
      dibuat_pada: menitLalu(18),
    },
    {
      id: 'mut-2',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-at-2002',
      jenis: 'keluar',
      jumlah: 6,
      dari_lokasi_id: 'rak-a02',
      ke_lokasi_id: null,
      pembuat_id: 'demo-staff',
      referensi: 'SO-1042',
      satuan_pakai: 'pcs',
      rasio_pakai: 1,
      dibuat_pada: menitLalu(52),
    },
    {
      id: 'mut-3',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-el-3001',
      jenis: 'pindah',
      jumlah: 4,
      dari_lokasi_id: 'rak-b01',
      ke_lokasi_id: 'rak-c01',
      pembuat_id: 'demo-admin',
      referensi: 'Pindah rak',
      satuan_pakai: 'pcs',
      rasio_pakai: 1,
      dibuat_pada: menitLalu(125),
    },
    {
      id: 'mut-4',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-pr-4002',
      jenis: 'masuk',
      jumlah: 10,
      dari_lokasi_id: null,
      ke_lokasi_id: 'rak-b01',
      pembuat_id: 'demo-staff',
      referensi: 'PO-2598',
      satuan_pakai: 'pack',
      rasio_pakai: 10,
      dibuat_pada: menitLalu(180),
    },
    {
      id: 'mut-5',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-el-3002',
      jenis: 'keluar',
      jumlah: 2,
      dari_lokasi_id: 'rak-b01',
      ke_lokasi_id: null,
      pembuat_id: 'demo-staff',
      referensi: 'SO-1041',
      satuan_pakai: 'pcs',
      rasio_pakai: 1,
      dibuat_pada: menitLalu(300),
    },
    {
      id: 'mut-6',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-ak-1002',
      jenis: 'masuk',
      jumlah: 12,
      dari_lokasi_id: null,
      ke_lokasi_id: 'rak-a01',
      pembuat_id: 'demo-admin',
      referensi: 'PO-2590',
      satuan_pakai: 'pack',
      rasio_pakai: 10,
      dibuat_pada: hariLalu(1),
    },
    {
      id: 'mut-7',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-at-2003',
      jenis: 'keluar',
      jumlah: 8,
      dari_lokasi_id: 'rak-a02',
      ke_lokasi_id: null,
      pembuat_id: 'demo-staff',
      referensi: 'SO-1038',
      satuan_pakai: 'pcs',
      rasio_pakai: 1,
      dibuat_pada: hariLalu(1),
    },
    {
      id: 'mut-8',
      gudang_id: 'gdg-utama',
      barang_id: 'brg-ak-1001',
      jenis: 'pindah',
      jumlah: 5,
      dari_lokasi_id: 'rak-a01',
      ke_lokasi_id: 'rak-c01',
      pembuat_id: 'demo-admin',
      referensi: 'Pindah rak',
      satuan_pakai: 'pcs',
      rasio_pakai: 1,
      dibuat_pada: hariLalu(2),
    },
    {
      id: 'mut-9',
      gudang_id: 'gdg-cabang',
      barang_id: 'brg-ak-1001',
      jenis: 'masuk',
      jumlah: 10,
      dari_lokasi_id: null,
      ke_lokasi_id: 'rak-c01',
      pembuat_id: 'demo-admin',
      referensi: 'PO-CAB-01',
      satuan_pakai: 'pack',
      rasio_pakai: 10,
      dibuat_pada: menitLalu(240),
    },
    {
      id: 'mut-10',
      gudang_id: 'gdg-cabang',
      barang_id: 'brg-at-2001',
      jenis: 'keluar',
      jumlah: 3,
      dari_lokasi_id: 'rak-c01',
      ke_lokasi_id: null,
      pembuat_id: 'demo-staff',
      referensi: 'SO-CAB-08',
      satuan_pakai: 'rim',
      rasio_pakai: 1,
      dibuat_pada: hariLalu(1),
    },
    {
      id: 'mut-11',
      gudang_id: 'gdg-cabang',
      barang_id: 'brg-el-3001',
      jenis: 'masuk',
      jumlah: 8,
      dari_lokasi_id: null,
      ke_lokasi_id: 'rak-c01',
      pembuat_id: 'demo-admin',
      referensi: 'PO-CAB-02',
      satuan_pakai: 'pcs',
      rasio_pakai: 1,
      dibuat_pada: hariLalu(2),
    },
  ]

  const stok = new Map<string, Map<string, number>>()

  function aturStok(barangId: string, lokasiId: string, jumlah: number) {
    let peta = stok.get(barangId)
    if (!peta) {
      peta = new Map()
      stok.set(barangId, peta)
    }
    peta.set(lokasiId, bulat(jumlah))
  }

  aturStok('brg-ak-1001', 'rak-a01', 48)
  aturStok('brg-ak-1001', 'rak-c01', 10)
  aturStok('brg-ak-1002', 'rak-a01', 12)
  aturStok('brg-ak-1003', 'rak-a01', 25)
  aturStok('brg-at-2001', 'rak-a02', 18)
  aturStok('brg-at-2001', 'rak-c01', 4)
  aturStok('brg-at-2002', 'rak-a02', 60)
  aturStok('brg-at-2003', 'rak-a02', 8)
  aturStok('brg-el-3001', 'rak-b01', 22)
  aturStok('brg-el-3001', 'rak-c01', 8)
  aturStok('brg-el-3002', 'rak-b01', 5)
  aturStok('brg-el-3003', 'rak-b01', 80)
  aturStok('brg-pr-4001', 'rak-a01', 30)
  aturStok('brg-pr-4002', 'rak-b01', 36)
  aturStok('brg-cg-6001', 'rak-b01', 14)
  aturStok('brg-bh-7001', 'rak-a02', 96)
  aturStok('brg-bh-7002', 'rak-a02', 400)
  aturStok('brg-bh-7003', 'rak-a02', 84)
  aturStok('brg-bh-7004', 'rak-a02', 120)

  const simpanan = bacaSimpananDemo()
  if (simpanan) {
    nomor = Math.max(1000, simpanan.nomor)
    gudang.splice(0, gudang.length, ...simpanan.gudang)
    lokasi.splice(0, lokasi.length, ...simpanan.lokasi)
    kategori.splice(0, kategori.length, ...simpanan.kategori)
    barang.splice(0, barang.length, ...simpanan.barang)
    harga.splice(0, harga.length, ...simpanan.harga)
    satuan.splice(0, satuan.length, ...simpanan.satuan)
    profil.splice(0, profil.length, ...simpanan.profil)
    mutasi.splice(0, mutasi.length, ...simpanan.mutasi)
    resep.splice(0, resep.length, ...(simpanan.resep ?? []))
    stok.clear()
    for (const [barangId, isi] of simpanan.stok) {
      if (typeof barangId !== 'string' || !Array.isArray(isi)) continue
      const peta = new Map<string, number>()
      for (const [lokasiId, jumlah] of isi) {
        if (typeof lokasiId === 'string' && Number.isFinite(jumlah)) peta.set(lokasiId, jumlah)
      }
      if (peta.size) stok.set(barangId, peta)
    }
  }

  function simpanDemo() {
    try {
      const data: SimpananDemo = {
        versi: 1,
        nomor,
        gudang,
        lokasi,
        kategori,
        barang,
        harga,
        satuan,
        profil,
        mutasi,
        resep,
        stok: [...stok].map(([barangId, peta]) => [barangId, [...peta]]),
      }
      localStorage.setItem(KUNCI_DEMO, JSON.stringify(data))
    } catch {}
  }

  function stokDi(barangId: string, lokasiId: string) {
    return stok.get(barangId)?.get(lokasiId) ?? 0
  }

  function totalStok(barangId: string) {
    let total = 0
    for (const jumlah of stok.get(barangId)?.values() ?? []) total += jumlah
    return bulat(total)
  }

  function ubahStok(barangId: string, lokasiId: string, selisih: number) {
    const baru = bulat(stokDi(barangId, lokasiId) + selisih)
    if (baru < -0.0005) {
      const namaRak = lokasi.find((l) => l.id === lokasiId)?.kode ?? 'rak asal'
      throw buatGalat(`Stok di ${namaRak} tidak cukup. Tersedia ${stokDi(barangId, lokasiId)}.`)
    }
    let peta = stok.get(barangId)
    if (!peta) {
      peta = new Map()
      stok.set(barangId, peta)
    }
    if (baru <= 0.0005) peta.delete(lokasiId)
    else peta.set(lokasiId, baru)
    if (peta.size === 0) stok.delete(barangId)
  }

  function tabelData(nama: string) {
    if (nama === 'gudang') return gudang
    if (nama === 'lokasi') return lokasi
    if (nama === 'kategori') return kategori
    if (nama === 'barang') return barang
    if (nama === 'barang_harga') return harga
    if (nama === 'barang_satuan') return satuan
    if (nama === 'resep') return resep
    if (nama === 'mutasi') return mutasi
    if (nama === 'profil') return profil
    return null
  }

  function stokBarang() {
    return barang.map((b) => {
      const jumlah = b.jenis === 'jasa' ? 0 : totalStok(String(b.id))
      const minimum = Number(b.stok_min ?? 0)
      return {
        barang_id: b.id,
        kode_sku: b.kode_sku,
        nama: b.nama,
        satuan: b.satuan,
        jenis: b.jenis,
        jumlah,
        stok_min: minimum,
        aktif: b.aktif,
        di_bawah_min: Boolean(b.aktif) && b.jenis === 'barang' && jumlah < minimum,
      }
    })
  }

  function stokLokasi() {
    const hasil: Baris[] = []
    for (const [barangId, peta] of stok) {
      for (const [lokasiId, jumlah] of peta) {
        if (jumlah > 0) hasil.push({ barang_id: barangId, lokasi_id: lokasiId, jumlah })
      }
    }
    return hasil
  }

  function resepBahan() {
    return resep.map((r) => {
      const bahan = barang.find((b) => String(b.id) === String(r.bahan_id))
      const hargaBahan = Number(harga.find((h) => String(h.barang_id) === String(r.bahan_id))?.harga_modal ?? 0)
      const jumlah = Number(r.jumlah)
      return {
        produk_id: r.produk_id,
        bahan_id: r.bahan_id,
        kode_sku: bahan?.kode_sku ?? '',
        nama: bahan?.nama ?? '',
        satuan: bahan?.satuan ?? 'pcs',
        jumlah,
        catatan: r.catatan ?? '',
        harga_modal: hargaBahan,
        biaya: Math.round(jumlah * hargaBahan * 100) / 100,
      }
    })
  }

  function biayaProduk() {
    const peta = new Map<string, { jumlah_bahan: number; biaya_satuan: number }>()
    for (const r of resepBahan()) {
      const kunci = String(r.produk_id)
      const lama = peta.get(kunci)
      peta.set(kunci, {
        jumlah_bahan: (lama?.jumlah_bahan ?? 0) + 1,
        biaya_satuan: Math.round(((lama?.biaya_satuan ?? 0) + Number(r.biaya)) * 100) / 100,
      })
    }
    return barang
      .filter((b) => peta.has(String(b.id)))
      .map((b) => {
        const ringkas = peta.get(String(b.id))!
        return {
          barang_id: b.id,
          kode_sku: b.kode_sku,
          nama: b.nama,
          satuan: b.satuan,
          jumlah_bahan: ringkas.jumlah_bahan,
          biaya_satuan: ringkas.biaya_satuan,
        }
      })
  }

  function barisDasar(nama: string): Baris[] {
    if (nama === 'v_stok_barang') return stokBarang()
    if (nama === 'v_stok_lokasi') return stokLokasi()
    if (nama === 'v_resep_bahan') return resepBahan()
    if (nama === 'v_biaya_produk') return biayaProduk()
    return tabelData(nama) ?? []
  }

  function tambahBarang(muatan: Baris) {
    const kode = String(muatan.kode_sku ?? '').trim()
    if (!kode) throw buatGalat('Kode barang wajib diisi.')
    if (barang.some((b) => b.kode_sku === kode)) {
      throw buatGalat('Kode barang itu sudah dipakai barang lain.', '23505')
    }
    const row: Baris = {
      id: idBaru('brg'),
      barcode: kode,
      nama: '',
      satuan: 'pcs',
      satuan_beli: 'pcs',
      jenis: 'barang',
      kategori_id: null,
      stok_min: 0,
      aktif: true,
      dibuat_pada: new Date().toISOString(),
      ...muatan,
      kode_sku: kode,
    }
    barang.push(row)
    return row
  }

  function tambahGudang(muatan: Baris) {
    const kode = String(muatan.kode ?? '').trim().toUpperCase()
    if (!kode) throw buatGalat('Kode gudang wajib diisi.')
    if (gudang.some((g) => String(g.kode).toUpperCase() === kode)) {
      throw buatGalat('Kode gudang itu sudah dipakai.', '23505')
    }
    const row: Baris = {
      id: idBaru('gdg'),
      nama: '',
      alamat: '',
      aktif: true,
      dibuat_pada: new Date().toISOString(),
      ...muatan,
      kode,
    }
    gudang.push(row)
    return row
  }

  function tambahLokasi(muatan: Baris) {
    const gudangId = String(muatan.gudang_id ?? '')
    if (!gudang.some((g) => g.id === gudangId)) throw buatGalat('Gudang tidak ditemukan.')
    const kode = String(muatan.kode ?? '').trim().toUpperCase()
    if (!kode) throw buatGalat('Kode rak wajib diisi.')
    if (lokasi.some((l) => l.gudang_id === gudangId && String(l.kode).toUpperCase() === kode)) {
      throw buatGalat('Kode rak itu sudah dipakai di gudang ini.', '23505')
    }
    const row: Baris = {
      id: idBaru('rak'),
      gudang_id: gudangId,
      label: '',
      aktif: true,
      ...muatan,
      kode,
    }
    lokasi.push(row)
    return row
  }

  function tambahMutasi(muatan: Baris) {
    const item = barang.find((b) => b.id === muatan.barang_id)
    if (!item) throw buatGalat('Barang tidak ditemukan di data demo.')
    if (item.jenis === 'jasa') throw buatGalat('Jasa tidak punya stok.')
    const jenis = String(muatan.jenis) as JenisMutasi
    if (jenis !== 'masuk' && jenis !== 'keluar' && jenis !== 'pindah') {
      throw buatGalat('Jenis pergerakan tidak dikenal.')
    }
    const jumlah = bulat(Number(muatan.jumlah))
    if (!Number.isFinite(jumlah) || jumlah <= 0) throw buatGalat('Jumlah harus lebih dari nol.')

    const dari = muatan.dari_lokasi_id ? String(muatan.dari_lokasi_id) : null
    const ke = muatan.ke_lokasi_id ? String(muatan.ke_lokasi_id) : null
    const gudangId = String(muatan.gudang_id ?? '')
    if (!gudang.some((g) => g.id === gudangId)) throw buatGalat('Gudang tidak ditemukan.')
    if (jenis !== 'masuk' && !dari) throw buatGalat('Rak asal wajib dipilih.')
    if (jenis !== 'keluar' && !ke) throw buatGalat('Rak tujuan wajib dipilih.')
    if (jenis === 'pindah' && dari === ke) throw buatGalat('Rak asal dan tujuan tidak boleh sama.')

    if (jenis !== 'masuk' && dari && stokDi(String(item.id), dari) < jumlah) {
      const rak = lokasi.find((l) => l.id === dari)?.kode ?? 'rak asal'
      throw buatGalat(`Stok di ${rak} tidak cukup. Tersedia ${stokDi(String(item.id), dari)}.`)
    }

    if (jenis === 'masuk' && ke) ubahStok(String(item.id), ke, jumlah)
    if (jenis === 'keluar' && dari) ubahStok(String(item.id), dari, -jumlah)
    if (jenis === 'pindah' && dari && ke) {
      ubahStok(String(item.id), dari, -jumlah)
      ubahStok(String(item.id), ke, jumlah)
    }

    const row: Baris = {
      id: idBaru('mut'),
      gudang_id: gudangId,
      barang_id: item.id,
      jenis,
      jumlah,
      dari_lokasi_id: dari,
      ke_lokasi_id: ke,
      pembuat_id: muatan.pembuat_id ?? 'demo-admin',
      referensi: String(muatan.referensi ?? ''),
      satuan_pakai: muatan.satuan_pakai ?? item.satuan,
      rasio_pakai: muatan.rasio_pakai ?? 1,
      dibuat_pada: new Date().toISOString(),
    }
    mutasi.push(row)
    return row
  }

  function tambahResep(muatan: Baris) {
    const produkId = String(muatan.produk_id ?? '')
    const bahanId = String(muatan.bahan_id ?? '')
    const jumlah = Number(String(muatan.jumlah ?? '').replace(',', '.'))
    const produk = barang.find((b) => String(b.id) === produkId)
    const bahan = barang.find((b) => String(b.id) === bahanId)
    if (!produk || !bahan) throw buatGalat('Produk atau bahan tidak ditemukan.')
    if (produkId === bahanId) throw buatGalat('Produk tidak bisa menjadi bahannya sendiri.')
    if (produk.jenis === 'jasa') throw buatGalat('Jasa tidak bisa diberi resep produksi.')
    if (!Number.isFinite(jumlah) || jumlah <= 0) throw buatGalat('Jumlah bahan harus lebih dari nol.', '23514')
    if (resep.some((r) => String(r.produk_id) === produkId && String(r.bahan_id) === bahanId)) {
      throw buatGalat('Bahan itu sudah ada di resep ini.', '23505')
    }
    if (resep.some((r) => String(r.produk_id) === bahanId)) {
      throw buatGalat('Bahan ini sudah punya resep sendiri, jadi tidak bisa dipakai sebagai bahan.')
    }
    if (resep.some((r) => String(r.bahan_id) === produkId)) {
      throw buatGalat('Barang ini sudah dipakai sebagai bahan di produk lain.')
    }
    const row: Baris = {
      produk_id: produkId,
      bahan_id: bahanId,
      jumlah: bulat(jumlah),
      catatan: String(muatan.catatan ?? ''),
      diubah_pada: new Date().toISOString(),
    }
    resep.push(row)
    return row
  }

  function hapusBarang(barangId: string) {
    if (resep.some((r) => String(r.bahan_id) === barangId)) {
      throw buatGalat('Barang ini masih dipakai sebagai bahan di resep produksi.', '23503')
    }
    for (let i = resep.length - 1; i >= 0; i--) {
      if (resep[i].produk_id === barangId) resep.splice(i, 1)
    }
    for (let i = harga.length - 1; i >= 0; i--) {
      if (harga[i].barang_id === barangId) harga.splice(i, 1)
    }
    for (let i = satuan.length - 1; i >= 0; i--) {
      if (satuan[i].barang_id === barangId) satuan.splice(i, 1)
    }
    stok.delete(barangId)
  }

  function batalkanMutasi(mutasiId: string, alasan: string) {
    const asal = mutasi.find((m) => m.id === mutasiId)
    if (!asal) throw buatGalat('Catatan stok tidak ditemukan.')
    if (!alasan.trim()) throw buatGalat('Alasan pembatalan wajib diisi.')

    const barangId = String(asal.barang_id)
    const jumlah = Number(asal.jumlah)
    const dari = asal.dari_lokasi_id ? String(asal.dari_lokasi_id) : null
    const ke = asal.ke_lokasi_id ? String(asal.ke_lokasi_id) : null
    const jenis = String(asal.jenis) as JenisMutasi

    if ((jenis === 'masuk' || jenis === 'pindah') && ke && stokDi(barangId, ke) < jumlah) {
      throw buatGalat('Stok sudah berubah, jadi catatan ini belum bisa dibatalkan.')
    }
    if (jenis === 'keluar' && dari) ubahStok(barangId, dari, jumlah)
    if (jenis === 'masuk' && ke) ubahStok(barangId, ke, -jumlah)
    if (jenis === 'pindah' && dari && ke) {
      ubahStok(barangId, ke, -jumlah)
      ubahStok(barangId, dari, jumlah)
    }

    const kebalikan: JenisMutasi = jenis === 'masuk' ? 'keluar' : jenis === 'keluar' ? 'masuk' : 'pindah'
    mutasi.push({
      id: idBaru('mut'),
      gudang_id: asal.gudang_id,
      barang_id: barangId,
      jenis: kebalikan,
      jumlah,
      dari_lokasi_id: jenis === 'masuk' ? ke : jenis === 'pindah' ? ke : null,
      ke_lokasi_id: jenis === 'keluar' ? dari : jenis === 'pindah' ? dari : null,
      pembuat_id: 'demo-admin',
      referensi: `Pembatalan: ${alasan.trim()}`,
      satuan_pakai: asal.satuan_pakai,
      rasio_pakai: asal.rasio_pakai,
      dibuat_pada: new Date().toISOString(),
    })
  }

  function hapusGudang(gudangId: string) {
    const target = gudang.find((g) => g.id === gudangId)
    if (!target) throw buatGalat('Gudang tidak ditemukan.')
    const rak = lokasi.filter((l) => l.gudang_id === gudangId)
    const jumlahMutasi = mutasi.filter((m) => m.gudang_id === gudangId).length
    if (jumlahMutasi > 0) {
      target.aktif = false
      return { dihapus: false, rak: rak.length, mutasi: jumlahMutasi }
    }

    for (const l of rak) {
      for (const peta of stok.values()) peta.delete(String(l.id))
    }
    for (const [barangId, peta] of [...stok]) {
      if (peta.size === 0) stok.delete(barangId)
    }
    for (let i = lokasi.length - 1; i >= 0; i--) {
      if (lokasi[i].gudang_id === gudangId) lokasi.splice(i, 1)
    }
    const posisi = gudang.findIndex((g) => g.id === gudangId)
    if (posisi >= 0) gudang.splice(posisi, 1)
    return { dihapus: true, rak: rak.length, mutasi: 0 }
  }

  function jalankanRpc(nama: string, args: Record<string, any>): Hasil {
    try {
      if (nama === 'klaim_akun') return { data: null, error: null }
      if (nama === 'batalkan_mutasi') {
        batalkanMutasi(String(args.p_mutasi ?? ''), String(args.p_alasan ?? ''))
        simpanDemo()
        return { data: null, error: null }
      }
      if (nama === 'hapus_gudang') {
        const hasil = hapusGudang(String(args.p_id ?? ''))
        simpanDemo()
        return { data: hasil, error: null }
      }
      return { data: null, error: { message: `Fungsi ${nama} tidak tersedia di mode demo.` } }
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
    batas: number | null = null
    rentang: [number, number] | null = null
    hitung = false
    kepala = false
    mode: 'banyak' | 'satu' | 'mungkin' = 'banyak'
    ambilData = false
    konflik = ''

    constructor(tabel: string) {
      this.tabel = tabel
    }

    select(_kolom = '*', opsi?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
      if (this.operasi !== 'pilih') this.ambilData = true
      if (opsi?.count) this.hitung = true
      if (opsi?.head) this.kepala = true
      return this
    }

    eq(kolom: string, nilai: unknown) {
      this.filter.push((b) => b[kolom] === nilai)
      return this
    }

    in(kolom: string, nilai: unknown[]) {
      const kumpulan = new Set(nilai)
      this.filter.push((b) => kumpulan.has(b[kolom]))
      return this
    }

    or(ekspresi: string) {
      const syarat = ekspresi
        .split(',')
        .map((bagian) => {
          const posisi = bagian.indexOf('.eq.')
          if (posisi < 1) return null
          return { kolom: bagian.slice(0, posisi), nilai: bagian.slice(posisi + 4) }
        })
        .filter((x): x is { kolom: string; nilai: string } => Boolean(x))
      this.filter.push((b) => syarat.some(({ kolom, nilai }) => String(b[kolom] ?? '') === nilai))
      return this
    }

    order(kolom: string, opsi?: { ascending?: boolean }) {
      this.urutan.push({ kolom, naik: opsi?.ascending !== false })
      return this
    }

    limit(jumlah: number) {
      this.batas = jumlah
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

    upsert(muatan: Baris | Baris[], opsi?: { onConflict?: string }) {
      this.operasi = 'upsert'
      this.muatan = muatan
      if (opsi?.onConflict) this.konflik = opsi.onConflict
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
      const jumlah = rows.length
      if (this.urutan.length) {
        for (let i = this.urutan.length - 1; i >= 0; i--) {
          const { kolom, naik } = this.urutan[i]
          rows = [...rows].sort((a, b) => banding(a[kolom], b[kolom], naik))
        }
      }
      if (this.rentang) rows = rows.slice(this.rentang[0], this.rentang[1] + 1)
      if (this.batas !== null) rows = rows.slice(0, this.batas)

      if (this.kepala) return { data: null, error: null, count: jumlah }
      if (this.mode === 'satu') {
        if (!rows.length) {
          return { data: null, error: { message: 'Data demo tidak ditemukan.', code: 'PGRST116' }, count: 0 }
        }
        return { data: salin(rows[0]), error: null, count: this.hitung ? jumlah : null }
      }
      if (this.mode === 'mungkin') {
        return { data: rows[0] ? salin(rows[0]) : null, error: null, count: this.hitung ? jumlah : null }
      }
      return { data: rows.map(salin), error: null, count: this.hitung ? jumlah : null }
    }

    tulis(): Hasil {
      if (this.operasi === 'tambah') {
        const daftar = Array.isArray(this.muatan) ? this.muatan : this.muatan ? [this.muatan] : []
        const hasil = daftar.map((m) => this.tambahSatu(m))
        return this.balikkan(hasil)
      }

      if (this.operasi === 'ubah') {
        const daftar = tabelData(this.tabel)
        if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
        const target = daftar.filter((b) => this.filter.every((saring) => saring(b)))
        for (const row of target) Object.assign(row, this.muatan)
        return this.balikkan(target)
      }

      if (this.operasi === 'upsert') {
        const daftar = tabelData(this.tabel)
        if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
        const muatan = Array.isArray(this.muatan) ? this.muatan : this.muatan ? [this.muatan] : []
        const hasil: Baris[] = []
        for (const m of muatan) {
          const kunci = this.konflik || 'id'
          const ketemu = m[kunci] !== undefined ? daftar.find((row) => row[kunci] === m[kunci]) : undefined
          if (ketemu) {
            Object.assign(ketemu, m)
            hasil.push(ketemu)
          } else {
            hasil.push(this.tambahSatu(m))
          }
        }
        return this.balikkan(hasil)
      }

      return { data: null, error: { message: 'Operasi demo tidak dikenal.' } }
    }

    tambahSatu(muatan: Baris) {
      if (this.tabel === 'mutasi') return tambahMutasi(muatan)
      if (this.tabel === 'resep') return tambahResep(muatan)
      if (this.tabel === 'barang') return tambahBarang(muatan)
      if (this.tabel === 'gudang') return tambahGudang(muatan)
      if (this.tabel === 'lokasi') return tambahLokasi(muatan)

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
      const daftar = tabelData(this.tabel)
      if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
      const target = daftar.filter((b) => this.filter.every((saring) => saring(b)))
      for (const row of target) {
        if (this.tabel === 'barang') hapusBarang(String(row.id))
        const posisi = daftar.indexOf(row)
        if (posisi >= 0) daftar.splice(posisi, 1)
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

  const pengguna = {
    id: 'demo-admin',
    email: 'demo@namustore.local',
    aud: 'authenticated',
    role: 'authenticated',
    user_metadata: { nama: 'Sari Wulandari' },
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

  return {
    auth,
    from: (tabel: string) => new DemoQuery(tabel),
    rpc: (nama: string, args?: Record<string, any>) => Promise.resolve(jalankanRpc(nama, args ?? {})),
  }
}
