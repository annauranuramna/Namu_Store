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
  return { ...baris }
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
  template?: Baris[]
  template_bahan?: Baris[]
  produksi?: Baris[]
  produksi_bahan?: Baris[]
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
    { id: 'kbn-4', nama: 'Kemasan', dibuat_pada: hariLalu(5) },
    { id: 'kbn-5', nama: 'Kayu', dibuat_pada: hariLalu(4) },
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
      id: 'bhn-km-01',
      kategori: 'Kemasan',
      nama: 'Bubble Pack 50 cm',
      kode: 'BHN-KMS-01',
      harga: 1500,
      kuantitas: 120,
      satuan: 'lembar',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(5),
    },
    {
      id: 'bhn-km-02',
      kategori: 'Kemasan',
      nama: 'Lakban Cokelat 2 inch',
      kode: 'BHN-KMS-02',
      harga: 9500,
      kuantitas: 18,
      satuan: 'roll',
      cara_hitung: 'kemasan',
      produk_per_kemasan: 50,
      dibuat_pada: hariLalu(3),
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
      id: 'bhn-kr-01',
      kategori: 'Kemasan',
      nama: 'Kardus Box 20x20x20',
      kode: 'BHN-KMS-03',
      harga: 2500,
      kuantitas: 150,
      satuan: 'buah',
      cara_hitung: 'piece',
      produk_per_kemasan: 0,
      dibuat_pada: hariLalu(3),
    },
  ]

  // Template contoh: kebutuhannya per produk hanya untuk bahan 'piece'. Bahan 'kemasan'
  // (resin, lem Fox) tidak menulis angka di template karena takarannya sudah ada di bahan.
  const template: Baris[] = [
    { id: 'tpl-1', nama: 'Celengan Kaleng Motif', catatan: 'contoh template', dibuat_pada: hariLalu(1) },
    { id: 'tpl-2', nama: "Celengan Ka'bah 20 cm", catatan: 'triplek + stiker + lem + baud', dibuat_pada: hariLalu(4) },
    { id: 'tpl-3', nama: "Celengan Ka'bah Mini 12 cm", catatan: 'varian kecil', dibuat_pada: hariLalu(4) },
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
    { id: 'tbp-16', template_id: 'tpl-2', bahan_id: 'bhn-kr-01', jumlah: 1, urutan: 6 },
    { id: 'tbp-21', template_id: 'tpl-3', bahan_id: 'bhn-tp-01', jumlah: 0.1, urutan: 1 },
    { id: 'tbp-22', template_id: 'tpl-3', bahan_id: 'bhn-sk-01', jumlah: 1, urutan: 2 },
    { id: 'tbp-23', template_id: 'tpl-3', bahan_id: 'bhn-lm-01', jumlah: null, urutan: 3 },
    { id: 'tbp-24', template_id: 'tpl-3', bahan_id: 'bhn-bd-01', jumlah: 4, urutan: 4 },
    { id: 'tbp-25', template_id: 'tpl-3', bahan_id: 'bhn-kr-01', jumlah: 1, urutan: 5 },
  ]

  const produksi: Baris[] = []
  const produksiBahan: Baris[] = []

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
    if (Array.isArray(simpanan.template)) template.splice(0, template.length, ...simpanan.template)
    if (Array.isArray(simpanan.template_bahan)) {
      templateBahan.splice(0, templateBahan.length, ...simpanan.template_bahan)
    }
    if (Array.isArray(simpanan.produksi)) produksi.splice(0, produksi.length, ...simpanan.produksi)
    if (Array.isArray(simpanan.produksi_bahan)) {
      produksiBahan.splice(0, produksiBahan.length, ...simpanan.produksi_bahan)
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
        template,
        template_bahan: templateBahan,
        produksi,
        produksi_bahan: produksiBahan,
      }
      localStorage.setItem(KUNCI_DEMO, JSON.stringify(data))
    } catch {}
  }

  function tabelData(nama: string) {
    if (nama === 'bahan') return bahan
    if (nama === 'kategori_bahan') return kategoriBahan
    if (nama === 'template') return template
    if (nama === 'template_bahan') return templateBahan
    if (nama === 'produksi') return produksi
    if (nama === 'produksi_bahan') return produksiBahan
    if (nama === 'profil') return profil
    return null
  }

  function barisDasar(nama: string): Baris[] {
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
    return {
      kategori,
      nama,
      kode,
      harga,
      kuantitas,
      satuan,
      cara_hitung: cara,
      produk_per_kemasan: bulat(perKemasan),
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
    if (!template.some((t) => String(t.id) === templateId)) throw buatGalat('Template tidak ditemukan.')
    if (!b) throw buatGalat('Bahan tidak ditemukan.', '23503')
    if (jumlah !== null && (!Number.isFinite(jumlah) || jumlah <= 0)) {
      throw buatGalat('Jumlah pemakaian harus lebih dari nol.', '23514')
    }
    if (jumlah === null && String(b.cara_hitung) !== 'kemasan') {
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
      jumlah: jumlah === null ? null : bulat(jumlah),
      urutan: Number(calon.urutan ?? 1),
    }
  }

  function tambahTemplateBahan(muatan: Baris) {
    const row: Baris = { id: idBaru('tbp'), ...bahanTemplateDibersihkan(muatan) }
    templateBahan.push(row)
    return row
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
  // sama seperti di catat_produksi.
  function biayaBahan(b: Baris, jumlah: number, perlu: number) {
    const harga = Number(b.harga ?? 0)
    if (String(b.cara_hitung) === 'kemasan') return uang((jumlah / Number(b.produk_per_kemasan)) * harga)
    return uang(perlu * harga)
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

    const row: Baris = {
      id: idBaru('prd'),
      tanggal: args.p_tanggal ? String(args.p_tanggal) : new Date().toISOString().slice(0, 10),
      template_id: templateId,
      template_nama: String(tpl.nama),
      jumlah,
      hpp_buah: 0,
      hpp_total: 0,
      catatan: String(args.p_catatan ?? ''),
      pembuat_id: 'demo-admin',
      dibuat_pada: new Date().toISOString(),
    }
    produksi.push(row)

    let total = 0
    let urut = 0
    for (const { m, b } of isi) {
      urut += 1
      const harga = Number(b.harga ?? 0)
      const terpakai = perluBahan(b, m, jumlah)
      const biaya = biayaBahan(b, jumlah, terpakai)
      b.kuantitas = bulat(Number(b.kuantitas) - terpakai)
      total = uang(total + biaya)
      produksiBahan.push({
        id: idBaru('prb'),
        produksi_id: row.id,
        bahan_id: b.id,
        bahan_nama: String(b.nama),
        bahan_satuan: String(b.satuan ?? ''),
        harga,
        terpakai,
        biaya,
        urutan: urut,
      })
    }

    row.hpp_total = total
    row.hpp_buah = uang(total / jumlah)
    return salin(row)
  }

  function jalankanRpc(nama: string, args: Record<string, any>): Hasil {
    try {
      if (nama === 'klaim_akun') return { data: null, error: null }
      if (nama === 'catat_produksi') {
        const hasil = catatProduksi(args)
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
        const hasil = daftar.map((m) => this.tambahSatu(m))
        return this.balikkan(hasil)
      }

      if (this.operasi === 'ubah') {
        const daftar = tabelData(this.tabel)
        if (!daftar) throw buatGalat(`Tabel ${this.tabel} tidak tersedia di mode demo.`)
        const target = daftar.filter((b) => this.filter.every((saring) => saring(b)))
        for (const row of target) {
          if (this.tabel === 'bahan') {
            Object.assign(row, bahanDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else if (this.tabel === 'template') {
            Object.assign(row, templateDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
          } else if (this.tabel === 'template_bahan') {
            Object.assign(row, bahanTemplateDibersihkan({ ...row, ...(this.muatan as Baris) }, row))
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
      if (this.tabel === 'template') return tambahTemplate(muatan)
      if (this.tabel === 'template_bahan') return tambahTemplateBahan(muatan)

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
        if (this.tabel === 'template') {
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
