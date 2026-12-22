// Pembaca file Excel (.xlsx/.xlsm) dan penyusun rencana impor payroll klien.
// Semua fungsi di sini murni (tanpa akses jaringan) supaya mudah diuji.

import type { JenisPotonganKaryawan } from './biaya-operasional'

export type SelExcel = string | number | Date | boolean | null
export type LembarExcel = { nama: string; baris: SelExcel[][] }
export type BukuKerjaExcel = { lembar: LembarExcel[] }

// ---------- Pembaca ZIP + XML Excel ----------

function dekodeXml(teks: string) {
  return teks.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (utuh, kode: string) => {
    const k = kode.toLowerCase()
    if (k === 'amp') return '&'
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'quot') return '"'
    if (k === 'apos') return "'"
    if (k.startsWith('#x')) {
      const n = Number.parseInt(k.slice(2), 16)
      return Number.isFinite(n) ? String.fromCodePoint(n) : utuh
    }
    if (k.startsWith('#')) {
      const n = Number.parseInt(k.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : utuh
    }
    return utuh
  })
}

function atribut(tag: string, nama: string) {
  const aman = nama.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const cocok = tag.match(new RegExp(`(?:^|\\s)${aman}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`))
  return cocok ? dekodeXml(cocok[1] ?? cocok[2] ?? '') : ''
}

function kolomDariRef(ref: string) {
  const huruf = (ref.match(/^[A-Za-z]+/)?.[0] ?? 'A').toUpperCase()
  let n = 0
  for (const ch of huruf) n = n * 26 + (ch.charCodeAt(0) - 64)
  return Math.max(0, n - 1)
}

function barisDariRef(ref: string) {
  const angka = ref.match(/\d+/)?.[0]
  return angka ? Math.max(0, Number(angka) - 1) : 0
}

function serialKeTanggal(serial: number, mode1904: boolean) {
  const hari = Math.floor(serial)
  const ms = mode1904
    ? Date.UTC(1904, 0, 1) + hari * 86_400_000
    : Date.UTC(1899, 11, 30) + hari * 86_400_000
  return new Date(ms)
}

function adalahFormatTanggal(id: number, kode?: string) {
  if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true
  if (!kode) return false
  const bersih = kode.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '')
  return /[dmyhs]/i.test(bersih) && !/^[#0.,%\s]+$/.test(bersih)
}

type EntriZip = { nama: string; metode: number; kompresi: number; ukuran: number; offset: number }

function bacaDaftarZip(data: Uint8Array): EntriZip[] {
  if (data.length < 22) throw new Error('Berkas bukan file Excel .xlsx/.xlsm yang valid.')
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let eocd = -1
  const batas = Math.max(0, data.length - 65_557)
  for (let i = data.length - 22; i >= batas; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('Berkas bukan file Excel .xlsx/.xlsm yang valid.')
  const jumlah = dv.getUint16(eocd + 10, true)
  let ptr = dv.getUint32(eocd + 16, true)
  const hasil: EntriZip[] = []
  for (let i = 0; i < jumlah; i++) {
    if (ptr + 46 > data.length || dv.getUint32(ptr, true) !== 0x02014b50) break
    const metode = dv.getUint16(ptr + 10, true)
    const kompresi = dv.getUint32(ptr + 20, true)
    const ukuran = dv.getUint32(ptr + 24, true)
    const panjangNama = dv.getUint16(ptr + 28, true)
    const panjangExtra = dv.getUint16(ptr + 30, true)
    const panjangKomentar = dv.getUint16(ptr + 32, true)
    const offset = dv.getUint32(ptr + 42, true)
    const nama = new TextDecoder().decode(data.subarray(ptr + 46, ptr + 46 + panjangNama))
    ptr += 46 + panjangNama + panjangExtra + panjangKomentar
    if (offset + 30 <= data.length && dv.getUint32(offset, true) === 0x04034b50) {
      hasil.push({ nama: nama.replace(/\\/g, '/'), metode, kompresi, ukuran, offset })
    }
  }
  return hasil
}

async function bacaIsiZip(data: Uint8Array, entri: EntriZip): Promise<Uint8Array> {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const panjangNama = dv.getUint16(entri.offset + 26, true)
  const panjangExtra = dv.getUint16(entri.offset + 28, true)
  const mulai = entri.offset + 30 + panjangNama + panjangExtra
  const mentah = data.subarray(mulai, mulai + entri.kompresi)
  if (entri.metode === 0) return mentah.slice()
  if (entri.metode !== 8) throw new Error('File Excel memakai kompresi yang belum didukung.')
  const salinan = new Uint8Array(mentah.byteLength)
  salinan.set(mentah)
  const aliran = new Blob([salinan]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(aliran).arrayBuffer())
}

function bacaSharedStrings(xml: string | undefined) {
  const hasil: string[] = []
  if (!xml) return hasil
  for (const si of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    let teks = ''
    for (const t of si[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) teks += dekodeXml(t[1])
    hasil.push(teks)
  }
  return hasil
}

function bacaGayaTanggal(xml: string | undefined) {
  const hasil: boolean[] = []
  if (!xml) return hasil
  const kustom = new Map<number, string>()
  for (const m of xml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(atribut(m[0], 'numFmtId'))
    if (Number.isFinite(id)) kustom.set(id, atribut(m[0], 'formatCode'))
  }
  const xfs = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)
  if (!xfs) return hasil
  for (const m of xfs[1].matchAll(/<xf\b[^>]*>/g)) {
    const id = Number(atribut(m[0], 'numFmtId') || '0')
    hasil.push(adalahFormatTanggal(Number.isFinite(id) ? id : 0, kustom.get(id)))
  }
  return hasil
}

function bacaLembarXml(
  xml: string,
  shared: string[],
  gayaTanggal: boolean[],
  mode1904: boolean,
): SelExcel[][] {
  const baris: SelExcel[][] = []
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const no = Number(atribut(rm[0], 'r'))
    const indeksBaris = Number.isFinite(no) && no > 0 ? no - 1 : baris.length
    while (baris.length <= indeksBaris) baris.push([])
    const isiBaris = baris[indeksBaris]
    for (const cm of rm[1].matchAll(/<c\b[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = cm[0].slice(0, cm[0].indexOf('>') + 1)
      const ref = atribut(tag, 'r')
      const kolom = ref ? kolomDariRef(ref) : isiBaris.length
      const tipe = atribut(tag, 't')
      const gaya = Number(atribut(tag, 's') || '-1')
      const isi = cm[1] ?? ''
      let nilai: SelExcel = null
      if (tipe === 'inlineStr') {
        let teks = ''
        for (const tm of isi.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) teks += dekodeXml(tm[1])
        nilai = teks
      } else {
        const vm = isi.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)
        if (vm) {
          const mentah = dekodeXml(vm[1])
          if (tipe === 's') {
            const idx = Number(mentah)
            nilai = Number.isInteger(idx) ? (shared[idx] ?? null) : null
          } else if (tipe === 'str') {
            nilai = mentah
          } else if (tipe === 'b') {
            nilai = mentah === '1'
          } else if (tipe === 'e') {
            nilai = null
          } else {
            const angka = Number(mentah)
            if (!Number.isFinite(angka)) nilai = mentah
            else if (gaya >= 0 && gayaTanggal[gaya]) nilai = serialKeTanggal(angka, mode1904)
            else nilai = angka
          }
        }
      }
      while (isiBaris.length <= kolom) isiBaris.push(null)
      isiBaris[kolom] = nilai
    }
  }
  for (const b of baris) {
    for (let c = 0; c < b.length; c++) if (b[c] === undefined) b[c] = null
  }

  for (const mm of xml.matchAll(/<mergeCell\b[^>]*>/g)) {
    const ref = atribut(mm[0], 'ref')
    const [awal, akhir] = ref.split(':')
    if (!awal || !akhir) continue
    const r1 = barisDariRef(awal)
    const c1 = kolomDariRef(awal)
    const r2 = barisDariRef(akhir)
    const c2 = kolomDariRef(akhir)
    const sumber = baris[r1]?.[c1] ?? null
    if (sumber === null) continue
    for (let r = r1; r <= r2; r++) {
      while (baris.length <= r) baris.push([])
      const br = baris[r]
      for (let c = c1; c <= c2; c++) {
        while (br.length <= c) br.push(null)
        if (br[c] === null || br[c] === undefined) br[c] = sumber
      }
    }
  }

  let maks = 0
  for (const b of baris) maks = Math.max(maks, b.length)
  for (const b of baris) while (b.length < maks) b.push(null)
  return baris
}

export async function bacaWorkbookXlsx(data: Uint8Array): Promise<BukuKerjaExcel> {
  const entri = bacaDaftarZip(data)
  const peta = new Map(entri.map((e) => [e.nama.replace(/^\//, ''), e]))
  const ambilTeks = async (nama: string) => {
    const e = peta.get(nama)
    if (!e) return undefined
    return new TextDecoder().decode(await bacaIsiZip(data, e))
  }
  const wbXml = await ambilTeks('xl/workbook.xml')
  if (!wbXml) throw new Error('File Excel tidak memiliki workbook yang bisa dibaca.')
  const relsXml = await ambilTeks('xl/_rels/workbook.xml.rels')
  const relasi = new Map<string, string>()
  if (relsXml) {
    for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = atribut(m[0], 'Id')
      const target = atribut(m[0], 'Target')
      if (id && target) relasi.set(id, target)
    }
  }
  const shared = bacaSharedStrings(await ambilTeks('xl/sharedStrings.xml'))
  const gayaTanggal = bacaGayaTanggal(await ambilTeks('xl/styles.xml'))
  const pr = wbXml.match(/<workbookPr\b[^>]*>/)?.[0] ?? ''
  const mode1904 = atribut(pr, 'date1904') === '1' || atribut(pr, 'date1904').toLowerCase() === 'true'

  const lembar: LembarExcel[] = []
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const nama = atribut(m[0], 'name')
    const rid = atribut(m[0], 'r:id')
    const target = relasi.get(rid)
    if (!nama || !target) continue
    let jalur = target.replace(/^\//, '')
    if (!jalur.startsWith('xl/')) jalur = `xl/${jalur.replace(/^\.\//, '')}`
    const xml = await ambilTeks(jalur)
    if (!xml) continue
    lembar.push({ nama, baris: bacaLembarXml(xml, shared, gayaTanggal, mode1904) })
  }
  if (lembar.length === 0) throw new Error('Sheet Excel tidak ditemukan di dalam berkas.')
  return { lembar }
}

// ---------- Baca data payroll klien ----------

const BULAN: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agu: 8,
  agt: 8,
  aug: 8,
  september: 9,
  sept: 9,
  sep: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nopember: 11,
  nov: 11,
  desember: 12,
  des: 12,
  dec: 12,
}

const POLA_BULAN =
  'januari|februari|agustus|september|nopember|november|desember|oktober|maret|april|juni|juli|may|aug|oct|dec|jan|feb|agu|agt|sept|sep|okt|nop|nov|des|mar|apr|jun|jul'

export type KaryawanExcel = {
  nama: string
  divisi: string | null
  tanggalMasuk: string | null
  persenRewardMk: number
  persenTunjanganDivisi: number
  persenGajiTk: number
  rewardKinerja: number
  hariAbsensi: Map<number, 0 | 0.5 | 1>
  jumlahHariExcel: number | null
  rataHarian: number | null
  pendapatanExcel: number | null
  basePayExcel: number | null
  gajiPerhariExcel: number | null
  asal: 'gaji' | 'absensi'
}

export type PotonganExcel = {
  nama: string
  jenis: JenisPotonganKaryawan
  label: string
  nilai: number
}

export type DataPayrollExcel = {
  periodeExcel: { mulai: string | null; selesai: string | null }
  poolTerdeteksi: number | null
  karyawan: KaryawanExcel[]
  potongan: PotonganExcel[]
  peringatan: string[]
}

function kunciNama(teks: string) {
  return teks.trim().toLowerCase().replace(/\s+/g, ' ')
}

function teksSel(sel: SelExcel | undefined) {
  if (sel === null || sel === undefined) return ''
  if (sel instanceof Date) {
    return Number.isNaN(sel.getTime()) ? '' : sel.toISOString().slice(0, 10)
  }
  if (typeof sel === 'number') return String(sel)
  if (typeof sel === 'boolean') return sel ? 'TRUE' : 'FALSE'
  return String(sel).replace(/\s+/g, ' ').trim()
}

function normalTeks(sel: SelExcel | undefined) {
  return teksSel(sel).toLowerCase()
}

function parseAngka(mentah: SelExcel | undefined): number | null {
  if (typeof mentah === 'number') return Number.isFinite(mentah) ? mentah : null
  if (typeof mentah !== 'string') return null
  let teks = mentah.replace(/\u00a0/g, ' ').replace(/rp\.?/gi, '').replace(/\s/g, '').trim()
  if (!teks) return null
  const negatif = /^\(.*\)$/.test(teks)
  teks = teks.replace(/[()]/g, '')
  let n: number
  if (teks.includes(',') && teks.includes('.')) {
    teks = teks.replace(/\./g, '').replace(',', '.')
    n = Number(teks)
  } else if (teks.includes(',')) {
    n = Number(teks.replace(',', '.'))
  } else if (teks.includes('.')) {
    const bagian = teks.split('.')
    if (bagian.length > 2 || (bagian[1]?.length === 3 && bagian[0].length <= 3)) {
      n = Number(teks.replace(/\./g, ''))
    } else {
      n = Number(teks)
    }
  } else {
    n = Number(teks)
  }
  if (!Number.isFinite(n)) return null
  return negatif ? -n : n
}

function angkaPositif(sel: SelExcel | undefined) {
  const n = parseAngka(sel)
  return n !== null && n > 0 ? n : null
}

function parsePersen(sel: SelExcel | undefined) {
  let n: number | null = null
  if (typeof sel === 'number') n = Number.isFinite(sel) ? sel : null
  else if (typeof sel === 'string') {
    const teks = sel.replace(/\s/g, '').replace('%', '')
    n = parseAngka(teks)
  }
  if (n === null || !Number.isFinite(n) || n < 0 || n > 100) return 0
  return Math.round(n * 1000) / 1000
}

function isoTanggal(tahun: number, bulan: number, hari: number): string | null {
  if (!Number.isInteger(tahun) || !Number.isInteger(bulan) || !Number.isInteger(hari)) return null
  if (tahun < 2000 || tahun > 2100 || bulan < 1 || bulan > 12 || hari < 1 || hari > 31) return null
  const d = new Date(Date.UTC(tahun, bulan - 1, hari))
  if (d.getUTCFullYear() !== tahun || d.getUTCMonth() !== bulan - 1 || d.getUTCDate() !== hari) return null
  return d.toISOString().slice(0, 10)
}

function tanggalValidIso(teks: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return false
  const d = new Date(`${teks}T00:00:00.000Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === teks
}
export { tanggalValidIso as tanggalIsoValid }

function parseTanggalMasuk(sel: SelExcel | undefined, tahunAcuan: number): string | null {
  if (sel === null || sel === undefined) return null
  if (sel instanceof Date) {
    if (Number.isNaN(sel.getTime())) return null
    return isoTanggal(sel.getUTCFullYear(), sel.getUTCMonth() + 1, sel.getUTCDate())
  }
  if (typeof sel === 'number') {
    if (Number.isInteger(sel) && sel >= 2000 && sel <= 2100) return isoTanggal(sel, 1, 1)
    if (sel > 20_000 && sel < 100_000) {
      const d = serialKeTanggal(sel, false)
      return isoTanggal(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    }
    return null
  }
  if (typeof sel !== 'string') return null
  const teks = sel.trim()
  if (!teks) return null
  let m = teks.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return isoTanggal(Number(m[1]), Number(m[2]), Number(m[3]))
  m = teks.match(/^(\d{4})$/)
  if (m) return isoTanggal(Number(m[1]), 1, 1)
  m = teks.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    const tahun = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3])
    return isoTanggal(tahun, a > 12 ? b : a, a > 12 ? a : b)
  }
  const token = teks.toLowerCase().replace(/,/g, ' ').split(/\s+/).filter(Boolean)
  const idxBulan = token.findIndex((t) => BULAN[t.replace(/\.$/, '')] !== undefined)
  if (idxBulan >= 0) {
    const bulan = BULAN[token[idxBulan].replace(/\.$/, '')]
    const tahunToken = token.find((t) => /^(19|20|21)\d{2}$/.test(t))
    const tahun = tahunToken ? Number(tahunToken) : tahunAcuan
    let hari = 1
    for (const calon of [token[idxBulan - 1], token[idxBulan + 1]]) {
      if (calon && /^\d{1,2}$/.test(calon)) {
        const n = Number(calon)
        if (n >= 1 && n <= 31) {
          hari = n
          break
        }
      }
    }
    return isoTanggal(tahun, bulan, hari)
  }
  const waktu = new Date(teks)
  if (!Number.isNaN(waktu.getTime())) {
    return isoTanggal(waktu.getUTCFullYear(), waktu.getUTCMonth() + 1, waktu.getUTCDate())
  }
  return null
}

function parsePeriodeSlip(teks: string) {
  const m = teks.match(
    new RegExp(
      `(?:^|\\D)(\\d{1,2})\\s+(${POLA_BULAN})\\.?\\s*(\\d{4})?\\s*(?:s\\/d|sampai|[-–—])\\s*(\\d{1,2})\\s+(${POLA_BULAN})\\.?\\s+(\\d{4})`,
      'i',
    ),
  )
  if (!m) return null
  const bulan1 = BULAN[m[2].toLowerCase()]
  const bulan2 = BULAN[m[5].toLowerCase()]
  if (!bulan1 || !bulan2) return null
  const tahun2 = Number(m[6])
  const tahun1 = m[3] ? Number(m[3]) : tahun2
  const mulai = isoTanggal(tahun1, bulan1, Number(m[1]))
  const selesai = isoTanggal(tahun2, bulan2, Number(m[4]))
  if (!mulai || !selesai || selesai < mulai) return null
  return { mulai, selesai }
}

type AbsensiExcel = {
  nama: string
  hari: Map<number, 0 | 0.5 | 1>
  jumlahHari: number | null
  rataHarian: number | null
  pendapatan: number | null
}

function bacaLembarGaji(lembar: LembarExcel) {
  const baris = lembar.baris
  let headerRow = -1
  for (let r = 0; r < Math.min(baris.length, 25); r++) {
    const n = baris[r].map(normalTeks)
    if (
      n.includes('nama karyawan') &&
      n.includes('lama kerja') &&
      n.some((t) => t.includes('sub total'))
    ) {
      headerRow = r
      break
    }
  }
  if (headerRow < 0) {
    for (let r = 0; r < Math.min(baris.length, 25); r++) {
      const n = baris[r].map(normalTeks)
      if (n.includes('nama karyawan') && n.some((t) => t.includes('total gaji'))) {
        headerRow = r
        break
      }
    }
  }
  if (headerRow < 0) return null

  const n = baris[headerRow].map(normalTeks)
  const cari = (cocok: (t: string) => boolean) => n.findIndex(cocok)
  const colNama = cari((t) => t === 'nama karyawan')
  if (colNama < 0) return null
  const colLama = cari((t) => t === 'lama kerja')
  const colDivisi = cari((t) => t.includes('bagian') || t === 'divisi')
  const colHadir = cari((t) => t === 'jumlah hadir')
  const colSubTotal = cari((t) => t.includes('sub total'))
  const colJumlahHari =
    n.findIndex((t, i) => t === 'jumlah hari' && i > colHadir) >= 0
      ? n.findIndex((t, i) => t === 'jumlah hari' && i > colHadir)
      : cari((t) => t === 'jumlah hari')
  const colGajiPerhari = cari((t) => t.includes('gaji perhari') || t.includes('gaji per hari'))

  let pctRow = -1
  for (let r = headerRow; r < Math.min(baris.length, headerRow + 10); r++) {
    const sel = baris[r].map(normalTeks)
    if (sel.some((t) => /^reward mk 1\b/.test(t)) && sel.some((t) => t.includes('tunjangan divisi'))) {
      pctRow = r
      break
    }
  }
  const pct = pctRow >= 0 ? baris[pctRow].map(normalTeks) : []
  const colPctReward1 = pct.findIndex((t) => /^reward mk 1\b/.test(t))
  const colPctReward2 = pct.findIndex((t) => /^reward mk 2\b/.test(t))
  const colPctTunjangan = pct.findIndex((t) => t === 'tunjangan divisi')
  const colPctGajiTk: number[] = []
  pct.forEach((t, i) => {
    if (/^gaji tk\b/.test(t)) colPctGajiTk.push(i)
  })

  let colRewardKinerja = -1
  for (let r = headerRow; r < Math.min(baris.length, headerRow + 8); r++) {
    baris[r].forEach((sel, i) => {
      const t = normalTeks(sel)
      if (t.includes('reward kinerja') && (colSubTotal < 0 || i > colSubTotal) && i > colRewardKinerja) {
        colRewardKinerja = i
      }
    })
  }
  const colBasePay =
    colRewardKinerja > 0 && /^gaji tk\b/.test(n[colRewardKinerja - 1] ?? '') ? colRewardKinerja - 1 : -1

  const peringatan: string[] = []
  const daftar: KaryawanExcel[] = []
  const kunciTerpakai = new Set<string>()
  let pool: number | null = null
  let tahunAcuan = new Date().getFullYear()

  const baca = (tahunPeriode: number) => {
    tahunAcuan = tahunPeriode
    for (let r = headerRow + 1; r < baris.length; r++) {
      const row = baris[r]
      if (!row) continue
      const no = parseAngka(row[0])
      if (no === null) continue
      const nama = teksSel(row[colNama])
      if (!nama) continue
      if (/^(nama karyawan|no|jumlah|total|sub total|grand total)\b/i.test(nama)) continue
      const kunci = kunciNama(nama)
      if (kunciTerpakai.has(kunci)) {
        peringatan.push(`Baris ${nama} muncul lebih dari sekali di sheet gaji; baris berikutnya dilewati.`)
        continue
      }
      kunciTerpakai.add(kunci)
      if (pool === null && colSubTotal >= 0) {
        const p = angkaPositif(row[colSubTotal])
        if (p !== null) pool = p
      }
      const divisi = colDivisi >= 0 ? teksSel(row[colDivisi]) || null : null
      const selLama = colLama >= 0 ? row[colLama] : null
      const tanggalMasuk = parseTanggalMasuk(selLama, tahunAcuan)
      if (!tanggalMasuk && teksSel(selLama)) {
        peringatan.push(`Tanggal masuk ${nama} ("${teksSel(selLama)}") tidak terbaca; isi manual setelah impor.`)
      }
      const persenRewardMk =
        Math.round(((colPctReward1 >= 0 ? parsePersen(row[colPctReward1]) : 0) + (colPctReward2 >= 0 ? parsePersen(row[colPctReward2]) : 0)) * 1000) / 1000
      const persenTunjanganDivisi = colPctTunjangan >= 0 ? parsePersen(row[colPctTunjangan]) : 0
      let persenGajiTk = 0
      for (const c of colPctGajiTk) persenGajiTk += parsePersen(row[c])
      persenGajiTk = Math.round(persenGajiTk * 1000) / 1000
      const rewardKinerja = colRewardKinerja >= 0 ? (angkaPositif(row[colRewardKinerja]) ?? 0) : 0
      const basePayExcel = colBasePay >= 0 ? angkaPositif(row[colBasePay]) : null
      const jumlahHariExcel =
        (colJumlahHari >= 0 ? angkaPositif(row[colJumlahHari]) : null) ??
        (colHadir >= 0 ? angkaPositif(row[colHadir]) : null)
      const gajiPerhariExcel = colGajiPerhari >= 0 ? angkaPositif(row[colGajiPerhari]) : null

      daftar.push({
        nama,
        divisi,
        tanggalMasuk,
        persenRewardMk,
        persenTunjanganDivisi,
        persenGajiTk,
        rewardKinerja,
        hariAbsensi: new Map(),
        jumlahHariExcel,
        rataHarian: null,
        pendapatanExcel: null,
        basePayExcel,
        gajiPerhariExcel,
        asal: 'gaji',
      })
    }
    return pool
  }

  return { daftar, peringatan, baca, pctRow }
}

function bacaLembarAbsensi(lembar: LembarExcel) {
  const baris = lembar.baris
  let headerRow = -1
  let hariCols = new Map<number, number>()
  let colNama = -1
  for (let r = 0; r < Math.min(baris.length, 20); r++) {
    const row = baris[r]
    if (!row) continue
    const peta = new Map<number, number>()
    row.forEach((sel, c) => {
      let hari: number | null = null
      if (typeof sel === 'number' && Number.isInteger(sel)) hari = sel
      else if (typeof sel === 'string' && /^\d{1,2}$/.test(sel.trim())) hari = Number(sel.trim())
      if (hari !== null && hari >= 1 && hari <= 31 && !peta.has(hari)) peta.set(hari, c)
    })
    if (peta.size < 5) continue
    const cariNama = (rr: number) => baris[rr]?.findIndex((s) => normalTeks(s) === 'nama karyawan') ?? -1
    let cn = cariNama(r)
    for (let k = r - 1; k >= 0 && cn < 0; k--) cn = cariNama(k)
    if (cn >= 0) {
      headerRow = r
      hariCols = peta
      colNama = cn
      break
    }
  }
  if (headerRow < 0 || colNama < 0) return null

  const cariKolom = (cocok: (t: string) => boolean) => {
    for (let r = headerRow; r >= Math.max(0, headerRow - 2); r--) {
      const idx = baris[r]?.findIndex((s) => cocok(normalTeks(s))) ?? -1
      if (idx >= 0) return idx
    }
    return -1
  }
  const colJumlah = cariKolom((t) => t === 'jumlah hari')
  const colRata = cariKolom((t) => t.includes('rata rata harian'))
  const colPendapatan = cariKolom((t) => t.includes('jumlah pendapatan perorang'))

  const hasil: AbsensiExcel[] = []
  const terpakai = new Set<string>()
  for (let r = headerRow + 1; r < baris.length; r++) {
    const row = baris[r]
    if (!row) continue
    const nama = teksSel(row[colNama])
    if (!nama) continue
    if (/^(nama karyawan|no|jumlah|total)\b/i.test(nama)) continue
    const kunci = kunciNama(nama)
    if (terpakai.has(kunci)) continue
    const hari = new Map<number, 0 | 0.5 | 1>()
    for (const [nomorHari, c] of hariCols) {
      const sel = row[c]
      if (sel === null || sel === undefined) continue
      let tanda: 0 | 0.5 | 1 | null = null
      if (typeof sel === 'number') {
        if (sel === 1 || sel === 0.5 || sel === 0) tanda = sel
      } else if (typeof sel === 'string') {
        const t = sel.trim().toLowerCase().replace(',', '.')
        if (t === '1' || t === '1.0') tanda = 1
        else if (t === '0.5' || t === '½') tanda = 0.5
        else if (t === '0' || t === '0.0') tanda = 0
      }
      if (tanda !== null) hari.set(nomorHari, tanda)
    }
    if (hari.size === 0) continue
    terpakai.add(kunci)
    const jumlahHari = colJumlah >= 0 ? angkaPositif(row[colJumlah]) : null
    const rataHarian = colRata >= 0 ? angkaPositif(row[colRata]) : null
    const pendapatan = colPendapatan >= 0 ? angkaPositif(row[colPendapatan]) : null
    hasil.push({
      nama,
      hari,
      jumlahHari,
      rataHarian,
      pendapatan:
        pendapatan ??
        (jumlahHari !== null && rataHarian !== null ? jumlahHari * rataHarian : null),
    })
  }
  return hasil
}

type BlokSlip = {
  periode: { mulai: string; selesai: string } | null
  nama: string
  potongan: PotonganExcel[]
}

function bacaSlipDariLembar(lembar: LembarExcel, peringatan: string[]) {
  const baris = lembar.baris
  const anchorRows: { row: number; col: number }[] = []
  for (let r = 0; r < baris.length; r++) {
    const row = baris[r]
    if (!row) continue
    let col = -1
    for (let c = 0; c < row.length; c++) {
      if (/^slip\s+gaji\b/i.test(teksSel(row[c]))) {
        col = c
        break
      }
    }
    if (col >= 0) anchorRows.push({ row: r, col })
  }
  if (anchorRows.length === 0) return []

  const hasil: BlokSlip[] = []
  for (let i = 0; i < anchorRows.length; i++) {
    const { row: r0, col: c0 } = anchorRows[i]
    const r1 = Math.min(baris.length - 1, (anchorRows[i + 1]?.row ?? baris.length) - 1)
    const c1 = c0 + 5
    const rowAnchor = baris[r0] ?? []
    const judul = teksSel(rowAnchor[c0])
    const periode = parsePeriodeSlip(judul)
    let nama = ''
    for (let r = r0; r <= Math.min(r1, r0 + 15); r++) {
      const row = baris[r]
      if (!row) continue
      for (let c = c0; c <= Math.min(c1, row.length - 1); c++) {
        const t = normalTeks(row[c])
        if (t !== 'nama' && t !== 'nama karyawan') continue
        for (let k = c + 1; k <= Math.min(c1, row.length - 1); k++) {
          const calon = teksSel(row[k])
          if (calon && normalTeks(row[k]) !== t) {
            nama = calon
            break
          }
        }
        if (!nama && baris[r + 1]) {
          for (let k = c; k <= Math.min(c1, baris[r + 1].length - 1); k++) {
            const calon = teksSel(baris[r + 1][k])
            if (calon) {
              nama = calon
              break
            }
          }
        }
        if (nama) break
      }
      if (nama) break
    }
    if (!nama) {
      peringatan.push('Ada slip gaji tanpa nama di sheet Slip Gaji; potongannya dilewati.')
      continue
    }
    let barisPotongan = -1
    for (let r = r0; r <= r1; r++) {
      const row = baris[r]
      if (!row) continue
      for (let c = c0; c <= Math.min(c0 + 2, row.length - 1); c++) {
        if (normalTeks(row[c]) === 'potongan') {
          barisPotongan = r
          break
        }
      }
      if (barisPotongan >= 0) break
    }
    const potongan: PotonganExcel[] = []
    if (barisPotongan >= 0) {
      for (let r = barisPotongan + 1; r <= r1; r++) {
        const row = baris[r]
        if (!row) continue
        let label = ''
        let kolomLabel = -1
        for (let c = c0; c <= Math.min(c0 + 2, row.length - 1); c++) {
          const t = teksSel(row[c])
          if (t && /[a-zA-Z]/.test(t)) {
            label = t
            kolomLabel = c
            break
          }
        }
        if (!label) continue
        const lower = label.toLowerCase()
        if (lower.includes('gaji yang di terima') || lower.includes('gaji yang diterima')) break
        let nilai: number | null = null
        for (let c = kolomLabel + 1; c <= Math.min(c1, row.length - 1); c++) {
          const sel = row[c]
          if (typeof sel === 'number' && Number.isFinite(sel)) {
            nilai = sel
            break
          }
          if (typeof sel === 'string' && /^[\d.,\s]+$/.test(sel.trim())) {
            const n = parseAngka(sel)
            if (n !== null) {
              nilai = n
              break
            }
          }
        }
        if (nilai === null || nilai <= 0) continue
        let jenis: JenisPotonganKaryawan = 'lainnya'
        if (lower.includes('kasbon')) jenis = 'kasbon'
        else if (lower.includes('rokok') || lower.includes('roko')) jenis = 'rokok'
        else if (lower.includes('warung')) jenis = 'warung'
        else if (lower.includes('terlambat')) jenis = 'terlambat'
        potongan.push({
          nama,
          jenis,
          label: jenis === 'lainnya' ? 'Potongan lain' : label,
          nilai: Math.round(nilai * 100) / 100,
        })
      }
    }
    hasil.push({ periode, nama, potongan })
  }
  return hasil
}

export function bacaDataPayrollExcel(buku: BukuKerjaExcel): DataPayrollExcel {
  const peringatan: string[] = []
  const lembarSlip = buku.lembar.filter((l) => l.nama.toLowerCase().includes('slip'))
  const slipCandidates = lembarSlip.length > 0 ? lembarSlip : buku.lembar
  let periodeExcel: { mulai: string | null; selesai: string | null } = { mulai: null, selesai: null }
  const potongan: PotonganExcel[] = []
  for (const lembar of slipCandidates) {
    for (const blok of bacaSlipDariLembar(lembar, peringatan)) {
      if (blok.periode && periodeExcel.mulai === null) {
        periodeExcel = blok.periode
      }
      potongan.push(...blok.potongan)
    }
  }

  const lembarGaji = buku.lembar
    .map((lembar) => bacaLembarGaji(lembar))
    .find((hasil) => hasil !== null)
  if (!lembarGaji) {
    throw new Error(
      'Sheet gaji tidak ditemukan. Pastikan file memiliki sheet seperti "Pembagian Gaji New" dengan kolom Nama Karyawan, Sub Total, dan Total Gaji.',
    )
  }
  const tahunAcuan = periodeExcel.selesai ? Number(periodeExcel.selesai.slice(0, 4)) : new Date().getFullYear()
  const pool = lembarGaji.baca(tahunAcuan)
  const daftar = lembarGaji.daftar
  peringatan.push(...lembarGaji.peringatan)
  if (lembarGaji.pctRow < 0) {
    peringatan.push('Kolom persentase Reward MK dan tunjangan divisi tidak ditemukan; persentase diisi 0.')
  }
  if (pool === null) {
    peringatan.push('Nilai dana bonus tidak ditemukan di kolom Sub Total. Isi kolom dana bonus secara manual.')
  }

  const absensi = buku.lembar
    .map((lembar) => bacaLembarAbsensi(lembar))
    .find((hasil) => hasil !== null)
  const petaKaryawan = new Map<string, KaryawanExcel>()
  for (const k of daftar) petaKaryawan.set(kunciNama(k.nama), k)
  if (absensi) {
    for (const a of absensi) {
      const kunci = kunciNama(a.nama)
      const ada = petaKaryawan.get(kunci)
      if (ada) {
        ada.hariAbsensi = a.hari
        if (a.jumlahHari !== null) ada.jumlahHariExcel = a.jumlahHari
        ada.rataHarian = a.rataHarian
        ada.pendapatanExcel = a.pendapatan
      } else {
        const baru: KaryawanExcel = {
          nama: a.nama,
          divisi: null,
          tanggalMasuk: null,
          persenRewardMk: 0,
          persenTunjanganDivisi: 0,
          persenGajiTk: 0,
          rewardKinerja: 0,
          hariAbsensi: a.hari,
          jumlahHariExcel: a.jumlahHari,
          rataHarian: a.rataHarian,
          pendapatanExcel: a.pendapatan,
          basePayExcel: null,
          gajiPerhariExcel: null,
          asal: 'absensi',
        }
        daftar.push(baru)
        petaKaryawan.set(kunci, baru)
        peringatan.push(
          `${a.nama} hanya ada di sheet Absensi Kehadiran; divisi, tanggal masuk, dan persentase diisi 0.`,
        )
      }
    }
  } else {
    peringatan.push('Sheet absensi tidak ditemukan; data absensi tidak bisa diimpor.')
  }

  return {
    periodeExcel,
    poolTerdeteksi: pool,
    karyawan: daftar,
    potongan,
    peringatan,
  }
}

// ---------- Rencana impor ----------

export type KaryawanLamaImpor = { nama: string }

export type OpsiRencanaImpor = {
  periodeMulai: string
  periodeSelesai: string
  pool: number | null
  karyawanLama?: readonly KaryawanLamaImpor[]
}

export type BarisKaryawanImpor = {
  nama: string
  divisi: string | null
  tanggalMasuk: string | null
  gajiBulanan: number
  hariKerjaTerjadwal: number
  persenRewardMk: number
  persenTunjanganDivisi: number
  persenGajiTk: number
  adaDiAplikasi: boolean
}

export type BarisAbsensiImpor = {
  nama: string
  tanggal: string
  status: 'hadir' | 'tanpa_upah'
  setengahHari: boolean
  keterangan: string | null
}

export type BarisPotonganImpor = PotonganExcel
export type BarisRewardKinerjaImpor = { nama: string; nilai: number }

export type RencanaImporPayroll =
  | { valid: false; pesan: string }
  | {
      valid: true
      periodeMulai: string
      periodeSelesai: string
      poolBulan: string
      pool: number | null
      karyawan: BarisKaryawanImpor[]
      absensi: BarisAbsensiImpor[]
      tanggalAbsensi: string[]
      potongan: BarisPotonganImpor[]
      rewardKinerja: BarisRewardKinerjaImpor[]
      peringatan: string[]
    }

function tambahHari(iso: string, jumlah: number) {
  const d = new Date(`${iso}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + jumlah)
  return d.toISOString().slice(0, 10)
}

function selisihHari(mulai: string, selesai: string) {
  return Math.round((Date.parse(`${selesai}T00:00:00.000Z`) - Date.parse(`${mulai}T00:00:00.000Z`)) / 86_400_000)
}

export function rencanaImporPayroll(data: DataPayrollExcel, opsi: OpsiRencanaImpor): RencanaImporPayroll {
  const { periodeMulai, periodeSelesai } = opsi
  if (!tanggalValidIso(periodeMulai) || !tanggalValidIso(periodeSelesai)) {
    return { valid: false, pesan: 'Isi tanggal mulai dan tanggal selesai periode.' }
  }
  if (selisihHari(periodeMulai, periodeSelesai) < 0) {
    return { valid: false, pesan: 'Tanggal selesai harus sama atau setelah tanggal mulai.' }
  }
  if (selisihHari(periodeMulai, periodeSelesai) + 1 > 366) {
    return { valid: false, pesan: 'Rentang periode gaji maksimal 366 hari.' }
  }
  const poolBulan = `${periodeSelesai.slice(0, 7)}-01`
  const peringatan = [...data.peringatan]
  const pool =
    opsi.pool !== null && Number.isFinite(opsi.pool) && opsi.pool > 0
      ? Math.round(opsi.pool * 100) / 100
      : null
  if (pool === null) {
    peringatan.push('Dana bonus belum diisi. Isi kolom dana bonus bila ingin reward otomatis dihitung.')
  }

  const karyawanLama = opsi.karyawanLama ?? []
  const kunciLama = new Set(karyawanLama.map((k) => kunciNama(k.nama)))
  const karyawan: BarisKaryawanImpor[] = []
  const absensi: BarisAbsensiImpor[] = []
  const namaTerpakai = new Set<string>()
  const namaDikenal = new Set<string>([...kunciLama])

  for (const k of data.karyawan) {
    const kunci = kunciNama(k.nama)
    if (namaTerpakai.has(kunci)) continue
    const hariPeriode: { tanggal: string; tanda: 0 | 0.5 | 1 }[] = []
    let diLuar = 0
    const urutHari = [...k.hariAbsensi.entries()].sort((a, b) => a[0] - b[0])
    for (const [nomorHari, tanda] of urutHari) {
      const tanggal = tambahHari(periodeMulai, nomorHari - 1)
      if (tanggal > periodeSelesai) {
        diLuar++
        continue
      }
      hariPeriode.push({ tanggal, tanda })
    }
    if (diLuar > 0) {
      peringatan.push(`${diLuar} hari absensi ${k.nama} berada di luar periode dan diabaikan.`)
    }
    if (hariPeriode.length === 0) {
      peringatan.push(`Absensi ${k.nama} tidak ditemukan pada periode ini; karyawan dilewati.`)
      continue
    }
    const hariKerja = hariPeriode.length
    if (k.jumlahHariExcel !== null && k.jumlahHariExcel !== hariKerja) {
      peringatan.push(
        `Jumlah hari ${k.nama} di Excel (${k.jumlahHariExcel}) berbeda dengan absensi yang diimpor (${hariKerja}).`,
      )
    }
    const bobotHadir = hariPeriode.reduce((jumlah, item) => jumlah + item.tanda, 0)
    let dailyRate: number | null = null
    if (k.rataHarian !== null && k.rataHarian > 0) dailyRate = k.rataHarian
    else if (k.pendapatanExcel !== null && k.pendapatanExcel > 0 && bobotHadir > 0) {
      dailyRate = k.pendapatanExcel / bobotHadir
    } else if (k.basePayExcel !== null && k.basePayExcel > 0 && bobotHadir > 0) {
      dailyRate = k.basePayExcel / bobotHadir
    }
    if (dailyRate === null || !Number.isFinite(dailyRate) || dailyRate <= 0) {
      peringatan.push(`Upah harian ${k.nama} tidak ditemukan; karyawan dilewati.`)
      continue
    }
    const gajiBulanan = Math.round(dailyRate * hariKerja * 100) / 100
    if (gajiBulanan <= 0) {
      peringatan.push(`Gaji bulanan ${k.nama} tidak valid; karyawan dilewati.`)
      continue
    }
    namaTerpakai.add(kunci)
    namaDikenal.add(kunci)
    karyawan.push({
      nama: k.nama,
      divisi: k.divisi,
      tanggalMasuk: k.tanggalMasuk,
      gajiBulanan,
      hariKerjaTerjadwal: hariKerja,
      persenRewardMk: k.persenRewardMk,
      persenTunjanganDivisi: k.persenTunjanganDivisi,
      persenGajiTk: k.persenGajiTk,
      adaDiAplikasi: kunciLama.has(kunci),
    })
    for (const item of hariPeriode) {
      const tanpaUpah = item.tanda === 0
      absensi.push({
        nama: k.nama,
        tanggal: item.tanggal,
        status: tanpaUpah ? 'tanpa_upah' : 'hadir',
        setengahHari: item.tanda === 0.5,
        keterangan: tanpaUpah ? 'Impor Excel' : null,
      })
    }
  }
  absensi.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.nama.localeCompare(b.nama))
  const tanggalAbsensi = [...new Set(absensi.map((a) => a.tanggal))].sort()

  const potongan: BarisPotonganImpor[] = []
  for (const p of data.potongan) {
    if (!namaDikenal.has(kunciNama(p.nama))) {
      peringatan.push(
        `${p.label} untuk ${p.nama} dilewati karena nama karyawan tidak ditemukan di daftar.`,
      )
      continue
    }
    potongan.push(p)
  }

  const rewardKinerja: BarisRewardKinerjaImpor[] = []
  for (const k of data.karyawan) {
    if (!(k.rewardKinerja > 0)) continue
    const kunci = kunciNama(k.nama)
    if (!namaDikenal.has(kunci)) {
      peringatan.push(
        `Reward kinerja untuk ${k.nama} dilewati karena nama karyawan tidak ditemukan di daftar.`,
      )
      continue
    }
    rewardKinerja.push({ nama: k.nama, nilai: Math.round(k.rewardKinerja * 100) / 100 })
  }

  return {
    valid: true,
    periodeMulai,
    periodeSelesai,
    poolBulan,
    pool,
    karyawan,
    absensi,
    tanggalAbsensi,
    potongan,
    rewardKinerja,
    peringatan,
  }
}
