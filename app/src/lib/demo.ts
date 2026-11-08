/*
 * Mode demo: data contoh dan hasil input disimpan di perangkat ini saja
 * (localStorage), tidak pernah dikirim ke Supabase atau Google Drive.
 * Tekan "Reset data" untuk kembali ke contoh awal.
 */

import { KUNCI_DEMO } from './mode'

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

type SimpananDemo = {
  versi: 1
  nomor: number
  profil: Baris[]
  // Tabel produksi belum ada di simpanan lama, jadi boleh hilang saat dibaca kembali.
  bahan?: Baris[]
  kategori_bahan?: Baris[]
  packing?: Baris[]
  kategori_packing?: Baris[]
  template_packing?: Baris[]
  template_packing_bagian?: Baris[]
  template?: Baris[]
  template_bahan?: Baris[]
  produksi?: Baris[]
  produksi_bahan?: Baris[]
  rejeck_bahan?: Baris[]
  pengiriman?: Baris[]
  pengiriman_barang?: Baris[]
  return_barang?: Baris[]
  return_bagian?: Baris[]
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
    // Bahan simulasi celengan ka'bah: satu lembar triplek jadi ±5 badan, lem dipakai
    // dikit-dikit sehingga satu kalengnya dihitung untuk ratusan produk.
    {
      id: 'bhn-tp-01',
      kategori: 'Kayu',
      nama: "Triplek Lwp 3 mm 120x240",
      kode: 'BHN-KYU-01',
      harga: 42000,
      kuantitas: 25,
      satuan: 'lembar',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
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
      dibuat_pada: hariLalu(3),
    },
    {
      id: 'pkg-lb-01',
      kategori: 'Label',
      nama: 'Label Thermal 100x150',
      kode: 'PKG-LBL-01',
      harga: 12000,
      kuantitas: 6,
      satuan: 'roll',
      dibuat_pada: hariLalu(2),
    },
  ]

  // Format paket dirakit sekali, dipakai berkali-kali: "muat" isi satu paket, bagian-bagiannya
  // adalah bekal yang keluar tiap paket. Ada juga format campuran (dua ukuran dus sekaligus).
  const templatePacking: Baris[] = [
    { id: 'pkt-1', nama: 'Dus 20x20', muat: 6, dibuat_pada: hariLalu(3) },
    { id: 'pkt-2', nama: 'Dus 30x30', muat: 12, dibuat_pada: hariLalu(3) },
    { id: 'pkt-3', nama: 'Dus Besar + Isi Dus Kecil', muat: 18, dibuat_pada: hariLalu(2) },
  ]

  const paketBagian: Baris[] = [
    { id: 'pkb-1', paket_id: 'pkt-1', packing_id: 'pkg-du-01', jumlah: 1, urutan: 1 },
    { id: 'pkb-2', paket_id: 'pkt-1', packing_id: 'pkg-la-01', jumlah: 0.15, urutan: 2 },
    { id: 'pkb-3', paket_id: 'pkt-1', packing_id: 'pkg-lb-01', jumlah: 0.2, urutan: 3 },
    { id: 'pkb-4', paket_id: 'pkt-2', packing_id: 'pkg-du-02', jumlah: 1, urutan: 1 },
    { id: 'pkb-5', paket_id: 'pkt-2', packing_id: 'pkg-bl-01', jumlah: 0.15, urutan: 2 },
    { id: 'pkb-6', paket_id: 'pkt-2', packing_id: 'pkg-la-01', jumlah: 0.25, urutan: 3 },
    { id: 'pkb-7', paket_id: 'pkt-3', packing_id: 'pkg-du-02', jumlah: 1, urutan: 1 },
    { id: 'pkb-8', paket_id: 'pkt-3', packing_id: 'pkg-du-01', jumlah: 1, urutan: 2 },
    { id: 'pkb-9', paket_id: 'pkt-3', packing_id: 'pkg-bl-01', jumlah: 0.2, urutan: 3 },
    { id: 'pkb-10', paket_id: 'pkt-3', packing_id: 'pkg-la-01', jumlah: 0.4, urutan: 4 },
  ]

  // Template contoh: kebutuhannya per produk hanya untuk bahan 'piece'. Bahan 'kemasan'
  // (resin, lem Fox) tidak menulis angka di template karena takarannya sudah ada di bahan.
  // harga_jual = harga jual 1 pcs yang sudah diketahui pemilik, dipakai lagi di Catat produksi.
  const template: Baris[] = [
    { id: 'tpl-1', nama: 'Celengan Kaleng Motif', catatan: 'contoh template', harga_jual: 18000, dibuat_pada: hariLalu(1) },
    { id: 'tpl-2', nama: "Celengan Ka'bah 20 cm", catatan: 'triplek + stiker + lem + baud', harga_jual: 20000, dibuat_pada: hariLalu(4) },
    { id: 'tpl-3', nama: "Celengan Ka'bah Mini 12 cm", catatan: 'varian kecil', harga_jual: 12000, dibuat_pada: hariLalu(4) },
  ]

  const templateBahan: Baris[] = [
    { id: 'tbp-1', template_id: 'tpl-1', bahan_id: 'bhn-kl-01', jumlah: 1, urutan: 1 },
    { id: 'tbp-2', template_id: 'tpl-1', bahan_id: 'bhn-kl-02', jumlah: 1, urutan: 2 },
    { id: 'tbp-3', template_id: 'tpl-1', bahan_id: 'bhn-ct-01', jumlah: 2, urutan: 3 },
    { id: 'tbp-4', template_id: 'tpl-1', bahan_id: 'bhn-bb-01', jumlah: null, urutan: 4 },
    { id: 'tbp-11', template_id: 'tpl-2', bahan_id: 'bhn-tp-01', jumlah: 0.2, urutan: 1 },
    { id: 'tbp-12', template_id: 'tpl-2', bahan_id: 'bhn-sk-01', jumlah: 2, urutan: 2 },
    { id: 'tbp-13', template_id: 'tpl-2', bahan_id: 'bhn-lm-01', jumlah: null, urutan: 3 },
    { id: 'tbp-14', template_id: 'tpl-2', bahan_id: 'bhn-bd-01', jumlah: 4, urutan: 4 },
    { id: 'tbp-15', template_id: 'tpl-2', bahan_id: 'bhn-kd-01', jumlah: 1, urutan: 5 },
    { id: 'tbp-21', template_id: 'tpl-3', bahan_id: 'bhn-tp-01', jumlah: 0.1, urutan: 1 },
    { id: 'tbp-22', template_id: 'tpl-3', bahan_id: 'bhn-sk-01', jumlah: 1, urutan: 2 },
    { id: 'tbp-23', template_id: 'tpl-3', bahan_id: 'bhn-lm-01', jumlah: null, urutan: 3 },
    { id: 'tbp-24', template_id: 'tpl-3', bahan_id: 'bhn-bd-01', jumlah: 4, urutan: 4 },
  ]

  const produksi: Baris[] = []
  const produksiBahan: Baris[] = []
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

  const profil: Baris[] = [
    { id: 'demo-admin', nama: 'Sari Wulandari', peran: 'admin', aktif: true },
    { id: 'demo-staff', nama: 'Bima Pratama', peran: 'staff', aktif: true },
    { id: 'demo-pending', nama: 'Nadia Putri', peran: 'staff', aktif: false },
  ]

  const simpanan = bacaSimpananDemo()
  if (simpanan) {
    nomor = Math.max(1000, simpanan.nomor)
    profil.splice(0, profil.length, ...simpanan.profil)
    // Simpanan lama belum kenal bahan; kalau kuncinya tidak ada, biarkan contoh awal terpakai.
    if (Array.isArray(simpanan.bahan)) bahan.splice(0, bahan.length, ...simpanan.bahan)
    if (Array.isArray(simpanan.kategori_bahan)) {
      kategoriBahan.splice(0, kategoriBahan.length, ...simpanan.kategori_bahan)
    }
    if (Array.isArray(simpanan.packing)) packing.splice(0, packing.length, ...simpanan.packing)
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
  }

  function simpanDemo() {
    try {
      const data: SimpananDemo = {
        versi: 1,
        nomor,
        profil,
        bahan,
        kategori_bahan: kategoriBahan,
        packing,
        kategori_packing: kategoriPacking,
        template_packing: templatePacking,
        template_packing_bagian: paketBagian,
        template,
        template_bahan: templateBahan,
        produksi,
        produksi_bahan: produksiBahan,
        rejeck_bahan: rejeck,
        pengiriman,
        pengiriman_barang: pengirimanBarang,
        return_barang: returnBarang,
        return_bagian: returnBagian,
      }
      localStorage.setItem(KUNCI_DEMO, JSON.stringify(data))
    } catch {}
  }

  function tabelData(nama: string) {
    if (nama === 'bahan') return bahan
    if (nama === 'kategori_bahan') return kategoriBahan
    if (nama === 'packing') return packing
    if (nama === 'kategori_packing') return kategoriPacking
    if (nama === 'template_packing') return templatePacking
    if (nama === 'template_packing_bagian') return paketBagian
    if (nama === 'template') return template
    if (nama === 'template_bahan') return templateBahan
    if (nama === 'produksi') return produksi
    if (nama === 'produksi_bahan') return produksiBahan
    if (nama === 'rejeck_bahan') return rejeck
    if (nama === 'pengiriman') return pengiriman
    if (nama === 'pengiriman_barang') return pengirimanBarang
    if (nama === 'return_barang') return returnBarang
    if (nama === 'return_bagian') return returnBagian
    if (nama === 'profil') return profil
    return null
  }

  function barisDasar(nama: string): Baris[] {
    if (nama === 'v_barang_jadi') return barangJadi()
    return tabelData(nama) ?? []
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
    }
  }

  function tambahBahan(muatan: Baris) {
    const row: Baris = {
      id: idBaru('bhn'),
      dibuat_pada: new Date().toISOString(),
      ...bahanDibersihkan(muatan),
    }
    bahan.push(row)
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

  // Bahan packing punya daftar sendiri. Kolomnya lebih sedikit daripada bahan produksi:
  // tidak ada cara pakai/takaran karena packing tidak masuk komposisi.
  function packingDibersihkan(calon: Baris, sendiri?: Baris) {
    const kategori = String(calon.kategori ?? '').trim()
    const nama = String(calon.nama ?? '').trim()
    const kode = String(calon.kode ?? '').trim()
    const satuan = String(calon.satuan ?? '').trim()
    const harga = Number(calon.harga ?? 0)
    const kuantitas = Number(calon.kuantitas ?? 0)
    if (!kategori) throw buatGalat('Kategori wajib diisi.', '23514')
    if (!nama) throw buatGalat('Nama barang wajib diisi.', '23514')
    if (!kode) throw buatGalat('Kode barang wajib diisi.')
    if (packing.some((p) => p !== sendiri && String(p.kode) === kode)) {
      throw buatGalat('Kode barang itu sudah dipakai bahan packing lain.', '23505')
    }
    if (!Number.isFinite(harga) || harga < 0) throw buatGalat('Harga tidak boleh negatif.', '23514')
    if (!Number.isFinite(kuantitas) || kuantitas < 0) throw buatGalat('Kuantitas tidak boleh negatif.', '23514')
    return { kategori, nama, kode, harga, kuantitas, satuan }
  }

  function tambahPacking(muatan: Baris) {
    const row: Baris = {
      id: idBaru('pkg'),
      dibuat_pada: new Date().toISOString(),
      ...packingDibersihkan(muatan),
    }
    packing.push(row)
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

  // Format paket dirakit sekali lalu dipakai berulang kali di daftar kirim. "muat" adalah
  // berapa barang yang naik di satu paket, jadi jumlah paket minimal bisa dihitung.
  function paketDibersihkan(calon: Baris, sendiri?: Baris) {
    const nama = String(calon.nama ?? '').trim()
    const muat = Math.round(Number(calon.muat ?? 0))
    if (!nama) throw buatGalat('Nama format paket wajib diisi.', '23514')
    if (
      templatePacking.some(
        (p) => p !== sendiri && String(p.nama).trim().toLowerCase() === nama.toLowerCase(),
      )
    ) {
      throw buatGalat('Format paket dengan nama itu sudah ada.', '23505')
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
    const packingId = String(calon.packing_id ?? '')
    const jumlah = Number(calon.jumlah ?? 0)
    if (!templatePacking.some((p) => String(p.id) === paketId)) {
      throw buatGalat('Format paketnya tidak ditemukan.', '23503')
    }
    if (!packing.some((p) => String(p.id) === packingId)) {
      throw buatGalat('Bahan packingnya tidak ditemukan.', '23503')
    }
    if (!(jumlah > 0)) throw buatGalat('Jumlah pemakaian harus lebih dari nol.', '23514')
    if (
      paketBagian.some(
        (m) => m !== sendiri && String(m.paket_id) === paketId && String(m.packing_id) === packingId,
      )
    ) {
      throw buatGalat('Bahan packing itu sudah ada di format paket ini.', '23505')
    }
    return { paket_id: paketId, packing_id: packingId, jumlah: bulat(jumlah), urutan: Number(calon.urutan ?? 1) }
  }

  function tambahBagianPaket(muatan: Baris) {
    const row: Baris = { id: idBaru('pkb'), ...bagianPaketDibersihkan(muatan) }
    paketBagian.push(row)
    return row
  }

  function templateDibersihkan(calon: Baris, sendiri?: Baris) {
    const nama = String(calon.nama ?? '').trim()
    const catatan = String(calon.catatan ?? '')
    if (!nama) throw buatGalat('Nama template wajib diisi.', '23514')
    if (template.some((t) => t !== sendiri && String(t.nama).trim().toLowerCase() === nama.toLowerCase())) {
      throw buatGalat('Template dengan nama itu sudah ada.', '23505')
    }
    return { nama, catatan }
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

  function bahanTemplateDibersihkan(calon: Baris, sendiri?: Baris) {
    const templateId = String(calon.template_id ?? '')
    const bahanId = String(calon.bahan_id ?? '')
    const mentah = calon.jumlah
    const jumlah =
      mentah === null || mentah === undefined || String(mentah).trim() === ''
        ? null
        : Number(String(mentah).replace(',', '.'))
    const b = bahan.find((x) => String(x.id) === bahanId)
    // Dibulatkan lebih dulu, baru dinilai. Kolom database numeric(14,3) juga membulatkan
    // sebelum CHECK-nya bekerja, jadi angka 0,0001 tidak pernah benar-benar masuk. Tanpa
    // urutan ini, demo menyimpan 0 diam-diam dan produksi berikutnya tidak memotong stok.
    const utuh = jumlah === null ? null : bulat(jumlah)
    if (!template.some((t) => String(t.id) === templateId)) throw buatGalat('Template tidak ditemukan.')
    if (!b) throw buatGalat('Bahan tidak ditemukan.', '23503')
    if (utuh !== null && (!Number.isFinite(utuh) || utuh <= 0)) {
      throw buatGalat('Jumlah pemakaian harus lebih dari nol.', '23514')
    }
    if (utuh === null && String(b.cara_hitung) !== 'kemasan') {
      throw buatGalat('Tulis dulu kebutuhan bahan ini untuk 1 produk.', '23514')
    }
    if (
      templateBahan.some(
        (m) => m !== sendiri && String(m.template_id) === templateId && String(m.bahan_id) === bahanId,
      )
    ) {
      throw buatGalat('Bahan itu sudah ada di template ini.', '23505')
    }
    return {
      template_id: templateId,
      bahan_id: bahanId,
      jumlah: utuh,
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

  // `kecuali` dipakai waktu memperbaiki sebuah hari: baris milik hari itu tidak dihitung dua
  // kali, persis seperti p_hari di fun.periksa_barang_kirim().
  function jumlahKirim(templateId: string, kecuali?: (baris: Baris) => boolean) {
    return pengirimanBarang
      .filter((b) => String(b.template_id) === templateId && !(kecuali && kecuali(b)))
      .reduce((a, b) => a + Number(b.jumlah ?? 0), 0)
  }

  function barangJadi(): Baris[] {
    return template.map((t) => {
      const diproduksi = jumlahProduksi(String(t.id))
      const dikirim = jumlahKirim(String(t.id))
      return {
        template_id: t.id,
        template_nama: t.nama,
        diproduksi,
        dikirim,
        stok: diproduksi - dikirim,
      }
    })
  }

  // Bekal yang keluar untuk sejumlah paket, seperti template_packing_bagian × jumlah_paket.
  function bekalPaket(paketId: unknown, jumlahPaket: number) {
    return paketBagian
      .filter((m) => String(m.paket_id) === String(paketId))
      .map((m) => ({ id: String(m.packing_id), pakai: bulat(Number(m.jumlah) * jumlahPaket) }))
      .filter((x) => packing.some((p) => String(p.id) === x.id))
  }

  function jumlahPaketDari(baris: Baris) {
    return Math.max(1, Math.round(Number(baris.jumlah_paket ?? 1)))
  }

  // Satu baris kirim bisa memakai dua format sekaligus (paket utama + paket sisa), jadi
  // bekal keduanya dijumlahkan per bahan sebelum menyentuh stok.
  function bekalBaris(baris: Baris) {
    const hasil = new Map<string, number>()
    const tambah = (paketId: unknown, paketKe: number) => {
      if (!paketId) return
      for (const x of bekalPaket(paketId, paketKe)) {
        hasil.set(x.id, bulat((hasil.get(x.id) ?? 0) + x.pakai))
      }
    }
    if (baris.paket_id) tambah(baris.paket_id, jumlahPaketDari(baris))
    const sisa = baris.paket_sisa
    if (sisa && typeof sisa === 'object' && sisa.paket_id) {
      tambah(sisa.paket_id, Math.max(1, Math.round(Number(sisa.jumlah_paket ?? 1))))
    }
    return [...hasil].map(([id, pakai]) => ({ id, pakai }))
  }

  // Pemicu pengiriman_barang_stok_packing di database: bekal terpakai saat baris masuk,
  // kembali saat barisnya diubah atau dihapus.
  function geserStokPacking(baris: Baris, arah: 1 | -1) {
    for (const x of bekalBaris(baris)) {
      const p = packing.find((row) => String(row.id) === x.id)
      if (p) p.kuantitas = bulat(Number(p.kuantitas) - arah * x.pakai)
    }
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
  // yang sama. Pembeli dan format paketnya diputuskan sekali untuk grup itu, dan hanya baris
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
    const butuh = new Map<string, number>()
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
        throw buatGalat(`Barang "${tpl.nama}" ditulis dua kali dalam satu hari — satukan jumlahnya jadi satu baris.`)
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
          if (sudah.paketMentah) throw buatGalat('Satu paket hanya boleh memakai satu format paket.')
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
        // Baris lama yang belum pernah punya format paket boleh tetap kosong: stok packing untuk
        // kejadian itu tidak pernah dipotong, jadi tidak boleh dipotong sekarang.
        if (!g.semuaLama) throw buatGalat(`Format paket untuk barang "${g.nama}" belum dipilih.`)
        paketGrup.set(kunciGrup, { paketId: '', paketKe: 1, sisa: null })
        continue
      }
      const paket = templatePacking.find((p) => String(p.id) === paketId)
      if (!paket) throw buatGalat('Format paket tidak ditemukan di menu Format Paket.')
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
        if (!sisaPaket) throw buatGalat('Format paket sisa tidak ditemukan di menu Format Paket.')
        const muatSisa = Math.round(Number(sisaPaket.muat ?? 0))
        const sisaKe = Math.max(1, Math.round(Number(sisaMentah.jumlah_paket ?? 1)))
        if (utama > paketKe * muat) {
          throw buatGalat(
            `Format paket "${paket.nama}" hanya memuat ${angkaId(paketKe * muat)} barang, ` +
              `sedangkan ${angkaId(utama)} barang harus masuk ke sana.`,
          )
        }
        if (sisaKe * muatSisa < sisaJumlah) {
          throw buatGalat(
            `Format paket sisa "${sisaPaket.nama}" muat ${angkaId(muatSisa)} barang. Barang ${angkaId(sisaJumlah)} buah ` +
              `butuh paling sedikit ${angkaId(Math.ceil(sisaJumlah / muatSisa))} paket.`,
          )
        }
        for (const x of bekalBaris({
          paket_id: paketId,
          jumlah_paket: paketKe,
          paket_sisa: { paket_id: String(sisaPaket.id), jumlah_paket: sisaKe, jumlah: sisaJumlah },
        })) {
          butuh.set(x.id, bulat((butuh.get(x.id) ?? 0) + x.pakai))
        }
        paketSisa = { paket_id: String(sisaPaket.id), jumlah_paket: sisaKe, jumlah: sisaJumlah }
      } else {
        if (paketKe * muat < g.jumlah) {
          throw buatGalat(
            `Format paket "${paket.nama}" muat ${angkaId(muat)} barang. Barang ${angkaId(g.jumlah)} buah ` +
              `butuh paling sedikit ${angkaId(Math.ceil(g.jumlah / muat))} paket.`,
          )
        }
        for (const x of bekalPaket(paketId, paketKe)) {
          butuh.set(x.id, bulat((butuh.get(x.id) ?? 0) + x.pakai))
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
      })
    })

    // Sisa stok dicek per produk, bukan per baris: dua baris produk yang sama (beda pembeli)
    // tetap hanya boleh keluar sebanyak yang benar-benar sudah dibuat.
    const saring = hari ? (b: Baris) => String(b.pengiriman_id) === String(hari.id) : undefined
    for (const [templateId, jumlah] of total) {
      const sisa = jumlahProduksi(templateId) - jumlahKirim(templateId, saring)
      if (jumlah > sisa) {
        const nama = String(template.find((t) => String(t.id) === templateId)?.nama ?? '')
        throw buatGalat(
          `Stok "${nama}" tinggal ${angkaId(sisa)}, tidak cukup untuk mengirim ${angkaId(jumlah)} buah`,
        )
      }
    }

    // Bekal kirim dicek per bahan packing, bukan per baris: yang dihitung tersedia adalah stok
    // di rak ditambah bekal yang sedang dipegang hari itu, karena barisnya nanti disesuaikan.
    const kembali = new Map<string, number>()
    if (hari) {
      for (const b of barisKirimHarian(hari.id)) {
        for (const x of bekalBaris(b)) {
          kembali.set(x.id, bulat((kembali.get(x.id) ?? 0) + x.pakai))
        }
      }
    }
    for (const [packingId, perlu] of butuh) {
      const p = packing.find((x) => String(x.id) === packingId)
      if (!p) continue
      const tersedia = bulat(Number(p.kuantitas) + (kembali.get(packingId) ?? 0))
      if (perlu > tersedia) {
        const satuan = String(p.satuan ?? '').trim()
        throw buatGalat(
          `Stok bahan packing "${p.nama}" tinggal ${angkaId(tersedia)}, ` +
            `tidak cukup untuk memakai ${angkaId(perlu)}${satuan ? ` ${satuan}` : ''}`,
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
      dicatat_id: 'demo-admin',
      dibuat_pada: new Date().toISOString(),
    }
    pengiriman.push(hari)
    for (const b of daftar) {
      const row: Baris = { ...b, id: idBaru('krb'), pengiriman_id: hari.id }
      pengirimanBarang.push(row)
      geserStokPacking(row, 1)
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
        geserStokPacking(row, 1)
        continue
      }
      const lama = pengirimanBarang.find((x) => String(x.id) === String(b.id))
      if (!lama) continue
      kekal.add(String(lama.id))
      if (bedaBarisKirim(lama, b)) {
        geserStokPacking(lama, -1)
        Object.assign(lama, b, { pengiriman_id: hari.id })
        geserStokPacking(lama, 1)
      }
    }
    for (let i = pengirimanBarang.length - 1; i >= 0; i--) {
      const b = pengirimanBarang[i]
      if (String(b.pengiriman_id) === String(hari.id) && !kekal.has(String(b.id))) {
        geserStokPacking(b, -1)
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
        geserStokPacking(pengirimanBarang[i], -1)
        pengirimanBarang.splice(i, 1)
      }
    }
    pengiriman.splice(pengiriman.indexOf(hari), 1)
  }

  // Bahan yang tersusun di sebuah template, urut seperti di database.
  function susunBahanTemplate(templateId: string) {
    return templateBahan
      .filter((m) => String(m.template_id) === templateId)
      .map((m) => ({ m, b: bahan.find((x) => String(x.id) === String(m.bahan_id)) }))
      .filter((x): x is { m: Baris; b: Baris } => Boolean(x.b))
      .sort(
        (a, b) =>
          Number(a.m.urutan ?? 1) - Number(b.m.urutan ?? 1) ||
          String(a.b.nama).localeCompare(String(b.b.nama), 'id'),
      )
  }

  // Satukan dengan fun.perlu_bahan() di database: satuan beli bahan yang habis untuk
  // sejumlah produk. Bahan berkemasan tidak butuh angka dari template.
  function perluBahan(b: Baris, m: Baris, jumlah: number) {
    if (String(b.cara_hitung) === 'kemasan') {
      const perKemasan = Number(b.produk_per_kemasan ?? 0)
      if (!(perKemasan > 0)) {
        throw buatGalat(`Bahan "${b.nama}": tulis dulu 1 kemasan untuk berapa produk di Daftar Bahan.`)
      }
      return bulat(jumlah / perKemasan)
    }
    const pemakaian = Number(m.jumlah ?? 0)
    if (!(pemakaian > 0)) throw buatGalat(`Bahan "${b.nama}": tulis dulu kebutuhannya untuk 1 produk.`)
    return bulat(pemakaian * jumlah)
  }

  // Bahan berkemasan dinilai dari pecahan aslinya, bukan dari terpakai yang sudah dibulatkan,
  // sama seperti di catat_produksi. Bahan per butir sengaja TIDAK dibulatkan dua desimal di sini:
  // database baru membulatkan saat angkanya masuk kolom, jadi total sebuah catatan dibulatkan
  // sekali di akhir — bukan tiap baris. Kalau tiap baris dibulatkan, tiga bahan receh bisa
  // menghasilkan HPP yang beda sepersen dari toko asli.
  function biayaBahan(b: Baris, jumlah: number, perlu: number) {
    const harga = Number(b.harga ?? 0)
    if (String(b.cara_hitung) === 'kemasan') return uang((jumlah / Number(b.produk_per_kemasan)) * harga)
    return perlu * harga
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
    if (!isi.length) throw buatGalat('Template ini belum punya bahan, jadi tidak bisa diproduksi.')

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
    if (kurang.length) throw buatGalat(`Bahan belum cukup — ${kurang.join('; ')}`)

    // Harga jual 1 pcs boleh kosong (belum diketahui). Di mode asli kolom ini tidak ada, jadi
    // hanya dikirim dari layar demo; template menyimpannya supaya tidak perlu diketik ulang.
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
      pembuat_id: 'demo-admin',
      dibuat_pada: new Date().toISOString(),
    }
    if (jual !== null) tpl.harga_jual = row.harga_jual
    produksi.push(row)

    let total = 0
    let urut = 0
    for (const { m, b } of isi) {
      urut += 1
      const harga = Number(b.harga ?? 0)
      const terpakai = perluBahan(b, m, jumlah)
      const biaya = biayaBahan(b, jumlah, terpakai)
      b.kuantitas = bulat(Number(b.kuantitas) - terpakai)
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

    const row: Baris = {
      id: idBaru('rjb'),
      tanggal: args.p_tanggal ? String(args.p_tanggal) : new Date().toISOString().slice(0, 10),
      bahan_id: b.id,
      bahan_nama: String(b.nama),
      bahan_satuan: String(b.satuan ?? ''),
      harga: Number(b.harga ?? 0),
      isi_per_kemasan: bulat(takaran > 0 ? takaran : 0),
      biji: punyaBiji ? biji : null,
      jumlah: potong,
      rugi: uang(potong * Number(b.harga ?? 0)),
      alasan: String(args.p_alasan ?? '').trim(),
      pencatat_id: 'demo-admin',
      dibuat_pada: new Date().toISOString(),
    }
    rejeck.push(row)
    b.kuantitas = bulat(Number(b.kuantitas) - potong)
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
    let takaran: number
    let potong: number
    if (!punyaJumlah && !punyaBiji) {
      takaran = takaranLama
      potong = Number(baris.jumlah)
    } else if (punyaBiji) {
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

    const sisa = Number(b.kuantitas) + Number(baris.jumlah)
    if (sisa < potong) {
      throw buatGalat(
        `Bahan "${baris.bahan_nama}": rejeck ${angkaId(potong)}${satuan}, sisa di gudang cuma ` +
          `${angkaId(sisa)}${satuan}, stok akan jadi minus.`,
      )
    }

    b.kuantitas = bulat(Number(b.kuantitas) + Number(baris.jumlah) - potong)
    baris.jumlah = potong
    baris.isi_per_kemasan = bulat(takaran > 0 ? takaran : 0)
    baris.rugi = uang(potong * Number(baris.harga))
    if (punyaBiji) baris.biji = Number(args.p_biji)
    else if (punyaJumlah) baris.biji = null
    if (args.p_tanggal) baris.tanggal = String(args.p_tanggal)
    if (args.p_alasan !== null && args.p_alasan !== undefined) baris.alasan = String(args.p_alasan).trim()
    return salin(baris)
  }

  function hapusRejeck(args: Record<string, any>) {
    const posisi = rejeck.findIndex((x) => String(x.id) === String(args.p_id ?? ''))
    if (posisi < 0) throw buatGalat('Catatan rejeck tidak ditemukan.')
    if (dariReturn(rejeck[posisi].id)) throw buatGalat(PESAN_REJECK_DARI_RETURN)
    const baris = rejeck[posisi]
    const b = bahan.find((x) => String(x.id) === String(baris.bahan_id))
    rejeck.splice(posisi, 1)
    if (b) b.kuantitas = bulat(Number(b.kuantitas) + Number(baris.jumlah))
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
      pencatat_id: 'demo-admin',
      dibuat_pada: new Date().toISOString(),
    }
    returnBarang.push(row)

    let rugi = 0
    diperiksa.forEach((d, i) => {
      const baris: Baris = {
        id: idBaru('rbg'),
        return_id: row.id,
        bahan_id: d.b.id,
        bahan_nama: String(d.b.nama),
        bahan_satuan: String(d.b.satuan ?? ''),
        harga: Number(d.b.harga ?? 0),
        jumlah: d.potong,
        tindakan: d.tindakan,
        rejeck_id: null,
        rugi: 0,
        urutan: i + 1,
      }
      // Bagian yang menunggu perbaikan hanya disimpan: tidak ada stok yang bergerak.
      if (d.tindakan === 'perbaiki') {
        returnBagian.push(baris)
        return
      }
      // Fisiknya masuk gudang dulu; bagian yang dibuang dipotong lagi lewat catatan rejeck,
      // jadi ruginya tercatat tanpa membuat stok jadi dobel.
      d.b.kuantitas = bulat(Number(d.b.kuantitas) + d.potong)
      if (d.tindakan === 'buang') {
        const catatan: Baris = {
          id: idBaru('rjb'),
          tanggal,
          bahan_id: d.b.id,
          bahan_nama: String(d.b.nama),
          bahan_satuan: String(d.b.satuan ?? ''),
          harga: Number(d.b.harga ?? 0),
          isi_per_kemasan: bulat(Number(d.b.isi_per_kemasan ?? 0)),
          biji: null,
          jumlah: d.potong,
          rugi: uang(d.potong * Number(d.b.harga ?? 0)),
          alasan: String(d.bagian.alasan ?? '').trim() || `Bagian dari return ${k.template_nama}`,
          pencatat_id: 'demo-admin',
          dibuat_pada: new Date().toISOString(),
        }
        rejeck.push(catatan)
        d.b.kuantitas = bulat(Number(d.b.kuantitas) - d.potong)
        rugi = uang(rugi + Number(catatan.rugi))
        baris.rejeck_id = catatan.id
        baris.rugi = catatan.rugi
      }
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
    for (const b of bagian) {
      const bahanRow = bahan.find((x) => String(x.id) === String(b.bahan_id))
      if (!bahanRow) throw buatGalat('Bahan dari catatan ini sudah dihapus dari Daftar Bahan.')
      const idBahan = String(bahanRow.id)
      const potonganRejeck = b.rejeck_id
        ? rejeck.find((x) => String(x.id) === String(b.rejeck_id))
        : null
      const keluar = b.tindakan === 'stok' || Boolean(b.rejeck_id)
      const sekarang = akan.get(idBahan) ?? Number(bahanRow.kuantitas)
      const jadi = bulat(sekarang + Number(potonganRejeck?.jumlah ?? 0) - Number(b.jumlah))
      if (keluar && bulat(sekarang + Number(potonganRejeck?.jumlah ?? 0)) < Number(b.jumlah)) {
        throw buatGalat(
          `Bahan "${b.bahan_nama}": stok tinggal ${angkaId(bulat(sekarang + Number(potonganRejeck?.jumlah ?? 0)))}, ` +
            `bagian return ini ${angkaId(Number(b.jumlah))}, sudah terlanjur dipakai produksi — koreksi stoknya dulu.`,
        )
      }
      akan.set(idBahan, keluar ? jadi : bulat(sekarang))
    }

    for (const b of bagian) {
      const posisiBagian = returnBagian.indexOf(b)
      if (posisiBagian >= 0) returnBagian.splice(posisiBagian, 1)
      if (b.rejeck_id) {
        const posisiRejeck = rejeck.findIndex((x) => String(x.id) === String(b.rejeck_id))
        if (posisiRejeck >= 0) rejeck.splice(posisiRejeck, 1)
      }
    }
    for (const [idBahan, kuantitas] of akan) {
      const bahanRow = bahan.find((x) => String(x.id) === idBahan)
      if (bahanRow) bahanRow.kuantitas = kuantitas
    }
    returnBarang.splice(returnBarang.indexOf(row), 1)
  }

  function jalankanRpc(nama: string, args: Record<string, any>): Hasil {
    try {
      if (nama === 'klaim_akun') return { data: null, error: null }
      if (nama === 'catat_produksi') {
        const hasil = catatProduksi(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'catat_rejeck') {
        const hasil = catatRejeck(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'ubah_rejeck') {
        const hasil = ubahRejeck(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'hapus_rejeck') {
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
        const hasil = ubahPengiriman(args)
        simpanDemo()
        return { data: hasil, error: null }
      }
      if (nama === 'hapus_pengiriman') {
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
        hapusReturn(args)
        simpanDemo()
        return { data: null, error: null }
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
        const daftar = tabelData(this.tabel)
        if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
        const target = daftar.filter((b) => this.filter.every((saring) => saring(b)))
        for (const row of target) {
          if (this.tabel === 'bahan') {
            Object.assign(row, bahanDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else if (this.tabel === 'packing') {
            Object.assign(row, packingDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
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
      if (this.tabel === 'kategori_bahan') return tambahKategoriBahan(muatan)
      if (this.tabel === 'packing') return tambahPacking(muatan)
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
        if (this.tabel === 'packing' && paketBagian.some((m) => String(m.packing_id) === String(row.id))) {
          throw buatGalat(`Bahan packing "${row.nama}" masih dipakai di format paket.`, '23503')
        }
        if (this.tabel === 'template_packing') {
          if (pengirimanBarang.some((b) => String(b.paket_id) === String(row.id))) {
            throw buatGalat(`Format paket "${row.nama}" sudah terpakai di Data Pengiriman.`, '23503')
          }
          for (let i = paketBagian.length - 1; i >= 0; i--) {
            if (String(paketBagian[i].paket_id) === String(row.id)) paketBagian.splice(i, 1)
          }
        }
        if (this.tabel === 'template') {
          if (pengirimanBarang.some((b) => String(b.template_id) === String(row.id))) {
            throw buatGalat(`Template "${row.nama}" sudah tercatat di Data Pengiriman.`, '23503')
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
