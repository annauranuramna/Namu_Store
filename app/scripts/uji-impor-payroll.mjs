import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import {
  bacaDataPayrollExcel,
  bacaWorkbookXlsx,
  rencanaImporPayroll,
  tanggalIsoValid,
} from '../src/lib/impor-payroll-excel.ts'
import { ringkasanGajiKaryawan } from '../src/lib/biaya-operasional.ts'

const shared = []
const indeksShared = new Map()
function teksShared(teks) {
  if (!indeksShared.has(teks)) {
    indeksShared.set(teks, shared.length)
    shared.push(teks)
  }
  return indeksShared.get(teks)
}

function escXml(teks) {
  return String(teks)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function refSel(col, row) {
  let s = ''
  let n = col + 1
  while (n > 0) {
    const sisa = (n - 1) % 26
    s = String.fromCharCode(65 + sisa) + s
    n = Math.floor((n - 1) / 26)
  }
  return `${s}${row + 1}`
}

function buatSheetXml(rows, merges = []) {
  let xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
  rows.forEach((row, r) => {
    if (!row) return
    xml += `<row r="${r + 1}">`
    row.forEach((val, c) => {
      if (val === null || val === undefined) return
      const rng = refSel(c, r)
      if (val instanceof Date) {
        const serial = Math.round(
          (Date.UTC(val.getUTCFullYear(), val.getUTCMonth(), val.getUTCDate()) -
            Date.UTC(1899, 11, 30)) /
            86_400_000,
        )
        xml += `<c r="${rng}" s="1"><v>${serial}</v></c>`
      } else if (typeof val === 'number') {
        xml += `<c r="${rng}"><v>${val}</v></c>`
      } else if (typeof val === 'boolean') {
        xml += `<c r="${rng}" t="b"><v>${val ? 1 : 0}</v></c>`
      } else {
        xml += `<c r="${rng}" t="s"><v>${teksShared(String(val))}</v></c>`
      }
    })
    xml += '</row>'
  })
  xml += '</sheetData>'
  if (merges.length) {
    xml += `<mergeCells count="${merges.length}">`
    for (const m of merges) xml += `<mergeCell ref="${m}"/>`
    xml += '</mergeCells>'
  }
  xml += '</worksheet>'
  return xml
}

function barisGaji(no, nama, lama, divisi, pct, hadir, nilai) {
  const row = new Array(25).fill(null)
  row[0] = no
  row[1] = nama
  row[2] = lama
  row[3] = divisi
  for (let i = 0; i < 6; i++) row[4 + i] = pct[i] ?? null
  row[10] = hadir
  row[11] = 1150
  row[12] = 34001
  row[13] = 1569
  row[14] = 2250000
  row[15] = 35046800
  for (let i = 0; i < 9; i++) row[16 + i] = nilai[i] ?? null
  return row
}

function barisAbsensi(no, nama, marks, jumlah, rata, pendapatan, samping = []) {
  const row = new Array(40).fill(null)
  row[0] = no
  row[1] = nama
  marks.forEach((m, i) => {
    if (m !== undefined) row[2 + i] = m
  })
  row[33] = jumlah
  row[34] = rata
  row[35] = pendapatan
  samping.forEach(([c, v]) => {
    row[c] = v
  })
  return row
}

const RATA = 58303.95955882353

function buatXlsxUji() {
  const kepala = [
    'No',
    'Nama Karyawan',
    'Lama Kerja',
    'Bagian/Divisi',
    'Presentase 100%',
    'Presentase 100%',
    'Presentase 100%',
    'Presentase 100%',
    'Presentase 100%',
    'Presentase 100%',
    null,
    'Harga Per Pcs',
    'Jumlah Masuk',
    'Return',
    'Gaji Siti Soleha',
    'Sub Total',
    'Reward Masa Kerja 1',
    'Reward Masa Kerja 2',
    'Tunjangan Divisi',
    'Gaji TK lama > 6 Bln',
    'Gaji TK  ALL',
    'Reward Kinerja dan Kehadiran',
    'Total Gaji',
    'Jumlah Hari',
    'Gaji Perhari',
  ]
  const subKepala = new Array(25).fill(null)
  subKepala[0] = 'No'
  subKepala[1] = 'Nama Karyawan'
  subKepala[2] = 'Lama Kerja'
  subKepala[3] = 'Bagian/Divisi'
  ;['Reward MK 1', 'Reward MK 2', 'Tunjangan Divisi', 'Gaji TK lama > 6 Bln', 'Gaji TK  ALL', 'Reward Kinerja dan Kehadiran'].forEach((t, i) => {
    subKepala[4 + i] = t
  })
  subKepala[10] = 'Jumlah Hadir'
  for (let i = 11; i <= 24; i++) subKepala[i] = kepala[i]

  const gaji = [
    ['No', 'Nama Karyawan', 'Lama Kerja', 'Bagian/Divisi', 'Presentase 100%', null, null, null, null, null, ...kepala.slice(10)],
    kepala.slice(),
    kepala.slice(),
    subKepala,
    [null, 'Nama Karyawan', null, null, 0.4, 0.3, 2.8, 1.6, null, 'Reward Kinerja dan Kehadiran', 'Jumlah Hadir'],
    barisGaji(1, 'Rahmat Darmawan', '2023', 'Mesin', [0.2, null, 0.2, 0.1, null, null], 27, [
      70093.6,
      null,
      70093.6,
      35046.8,
      1574206.9080882354,
      180000,
      1929440.9080882354,
      27,
      71460.77437363834,
    ]),
    barisGaji(2, 'Tiara Anjani', '2024', 'Stiker Tutup', [null, 0.1, 0.05, 0.1, null, null], 24, [
      null,
      35046.8,
      17523.4,
      35046.8,
      1399295.0294117648,
      null,
      1486912.0294117648,
      24,
      61954.66789215687,
    ]),
    barisGaji(3, 'Euis Irmayanti', new Date(Date.UTC(2025, 4, 1)), 'Packing', [0.2, null, 0.2, 0.1, null, null], 19.5, [
      70093.6,
      null,
      70093.6,
      35046.8,
      1136927.2113970588,
      null,
      1312161.2113970587,
      19.5,
      67290.3185331825,
    ]),
    barisGaji(4, 'Rizki Maulana', 'Agustus 2025', 'Packing', [null, null, 0.15, 0.1, null, null], 25.5, [
      null,
      null,
      52570.2,
      35046.8,
      1486750.96875,
      null,
      1574367.96875,
      25.5,
      61739.92034313725,
    ]),
    [null, 'Jumlah', null, null, 0.4, 0.3, 2.8, 1.6, null, null, null, null, null, null, null, 35046800],
  ]

  const hariKe = (n, panjang = 31) => Array.from({ length: panjang }, (_, i) => (i < n ? 1 : 'x'))
  const absensi = [
    ['No', 'Nama Karyawan', ...Array(31).fill('Hari'), 'Jumlah Hari', 'Rata Rata Harian', 'Jumlah Pendapatan Perorang'],
    ['No', 'Nama Karyawan', ...Array.from({ length: 31 }, (_, i) => i + 1), 'Jumlah Hari', 'Rata Rata Harian', 'Jumlah Pendapatan Perorang'],
    barisAbsensi(1, 'Rahmat Darmawan', hariKe(27), 27, RATA, 1574206.9080882354),
    barisAbsensi(2, 'Tiara Anjani', hariKe(24), 24, RATA, 1399295.0294117648),
    barisAbsensi(3, 'Euis Irmayanti', Array.from({ length: 31 }, (_, i) => (i < 19 ? 1 : i === 19 ? 0.5 : 'x')), 19.5, RATA, 1136927.2113970588, [
      [37, 'Warung'],
      [39, 357500],
    ]),
    barisAbsensi(4, 'Rizki Maulana', Array.from({ length: 31 }, (_, i) => (i < 25 ? 1 : i === 25 ? 0.5 : 'x')), 25.5, RATA, 1486750.96875),
    [null, 'Jumlah', null, null],
  ]

  const slip = []
  slip[1] = [null, null, 'SLIP GAJI 24 Oktober - 23 November 2026', null]
  slip[2] = [null, null, 'Nama', 'Rizki Maulana']
  slip[3] = [null, null, 'Divisi/Bagian', 'Packing']
  slip[4] = [null, null, 'Jumlah Masuk (Hari)', 25.5]
  slip[5] = [null, null, 'PENGHASILAN', null]
  slip[6] = [null, null, 'Reward Masa Kerja 1', null]
  slip[7] = [null, null, 'Reward Masa Kerja 2', null]
  slip[8] = [null, null, 'Tunjangan Divisi', 52570.2]
  slip[9] = [null, null, 'Gaji TK <6 Bulan', 35046.8]
  slip[10] = [null, null, 'Gaji Poko Harian', 1486750.96875]
  slip[11] = [null, null, 'Reward Kinerja ( Jam Lebih dan Angkut Barang )', null]
  slip[12] = [null, null, 'POTONGAN', null]
  slip[13] = [null, null, 'Terlambat Masuk / Istirahat 16 Hari ( 1 Hari x 10.000 )', 100000]
  slip[14] = [null, null, 'Kurang Jam Kerja 0 Jam (1 Jam x 5000)', null]
  slip[15] = [null, null, 'Kasbon', 100000]
  slip[16] = [null, null, 'GAJI YANG DI TERIMA', 1374367.96875]
  // Data samping di kolom J..Q tidak boleh terbaca sebagai potongan.
  slip[1][11] = 900000
  slip[1][12] = 3
  slip[2][11] = 100000
  // Blok slip kedua untuk menguji Roko dan Warung.
  slip[19] = [null, null, 'SLIP GAJI 24 Oktober - 23 November 2026', null]
  slip[20] = [null, null, 'Nama', 'Tiara Anjani']
  slip[21] = [null, null, 'POTONGAN', null]
  slip[22] = [null, null, 'Roko', 25000]
  slip[23] = [null, null, 'Warung', 40000]
  slip[24] = [null, null, 'GAJI YANG DI TERIMA', 1399000]

  const sheet1 = buatSheetXml(gaji, ['E1:J1'])
  const sheet2 = buatSheetXml(absensi)
  const sheet3 = buatSheetXml(slip, ['C2:D2', 'C20:D20'])

  const sharedXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' +
    shared.length +
    '" uniqueCount="' +
    shared.length +
    '">' +
    shared.map((t) => `<si><t xml:space="preserve">${escXml(t)}</t></si>`).join('') +
    '</sst>'
  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="0"/><sheets><sheet name="Pembagian Gaji New" sheetId="1" r:id="rId1"/><sheet name="Absensi Kehadiran" sheetId="2" r:id="rId2"/><sheet name="Slip Gaji" sheetId="3" r:id="rId3"/></sheets></workbook>'
  const relsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>'
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd mmmm yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>'

  return buatZip([
    { nama: 'xl/workbook.xml', data: workbookXml },
    { nama: 'xl/_rels/workbook.xml.rels', data: relsXml },
    { nama: 'xl/sharedStrings.xml', data: sharedXml },
    { nama: 'xl/styles.xml', data: stylesXml },
    { nama: 'xl/worksheets/sheet1.xml', data: sheet1 },
    { nama: 'xl/worksheets/sheet2.xml', data: sheet2 },
    { nama: 'xl/worksheets/sheet3.xml', data: sheet3 },
  ])
}

const tabelCrc = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = tabelCrc[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function buatZip(entri) {
  const bagian = []
  const pusat = []
  let offset = 0
  for (const e of entri) {
    const nama = Buffer.from(e.nama, 'utf8')
    const isi = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8')
    const kompresi = zlib.deflateRawSync(isi)
    const crc = crc32(isi)
    const lokal = Buffer.alloc(30)
    lokal.writeUInt32LE(0x04034b50, 0)
    lokal.writeUInt16LE(20, 4)
    lokal.writeUInt16LE(0x0800, 6)
    lokal.writeUInt16LE(8, 8)
    lokal.writeUInt32LE(crc, 14)
    lokal.writeUInt32LE(kompresi.length, 18)
    lokal.writeUInt32LE(isi.length, 22)
    lokal.writeUInt16LE(nama.length, 26)
    bagian.push(lokal, nama, kompresi)
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(8, 10)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(kompresi.length, 20)
    cd.writeUInt32LE(isi.length, 24)
    cd.writeUInt16LE(nama.length, 28)
    cd.writeUInt32LE(offset, 42)
    pusat.push(cd, nama)
    offset += 30 + nama.length + kompresi.length
  }
  const dataPusat = Buffer.concat(pusat)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entri.length, 8)
  eocd.writeUInt16LE(entri.length, 10)
  eocd.writeUInt32LE(dataPusat.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...bagian, dataPusat, eocd])
}

const bytes = buatXlsxUji()
if (process.argv[2]) {
  fs.writeFileSync(process.argv[2], bytes)
}

await assert.rejects(() => bacaWorkbookXlsx(new Uint8Array([1, 2, 3])), /bukan file Excel/)
assert.equal(tanggalIsoValid('2026-11-23'), true)
assert.equal(tanggalIsoValid('2026-02-30'), false)

const buku = await bacaWorkbookXlsx(new Uint8Array(bytes))
assert.deepEqual(
  buku.lembar.map((l) => l.nama),
  ['Pembagian Gaji New', 'Absensi Kehadiran', 'Slip Gaji'],
)
assert.equal(
  buku.lembar[2].baris[1][3],
  'SLIP GAJI 24 Oktober - 23 November 2026',
  'sel gabungan C2:D2 terisi teks slip',
)

const data = bacaDataPayrollExcel(buku)
assert.deepEqual(data.periodeExcel, { mulai: '2026-10-24', selesai: '2026-11-23' })
assert.equal(data.poolTerdeteksi, 35046800)
assert.equal(data.karyawan.length, 4)
const perNama = Object.fromEntries(data.karyawan.map((k) => [k.nama, k]))
assert.equal(perNama['Rizki Maulana'].tanggalMasuk, '2025-08-01')
assert.equal(perNama['Euis Irmayanti'].tanggalMasuk, '2025-05-01', 'sel tanggal dengan format khusus terbaca')
assert.equal(perNama['Tiara Anjani'].tanggalMasuk, '2024-01-01')
assert.equal(perNama['Rahmat Darmawan'].tanggalMasuk, '2023-01-01')
assert.equal(perNama['Rahmat Darmawan'].divisi, 'Mesin')
assert.equal(perNama['Rahmat Darmawan'].persenRewardMk, 0.2)
assert.equal(perNama['Tiara Anjani'].persenRewardMk, 0.1, 'Reward MK 1 + Reward MK 2 dijumlahkan')
assert.equal(perNama['Tiara Anjani'].persenTunjanganDivisi, 0.05)
assert.equal(perNama['Rizki Maulana'].persenTunjanganDivisi, 0.15)
assert.equal(perNama['Rizki Maulana'].persenGajiTk, 0.1)
assert.equal(perNama['Rahmat Darmawan'].rewardKinerja, 180000)
assert.equal(perNama['Euis Irmayanti'].rataHarian, RATA)
assert.equal(data.potongan.length, 4)
assert.deepEqual(
  data.potongan.map((p) => [p.nama, p.jenis, p.nilai]),
  [
    ['Rizki Maulana', 'terlambat', 100000],
    ['Rizki Maulana', 'kasbon', 100000],
    ['Tiara Anjani', 'rokok', 25000],
    ['Tiara Anjani', 'warung', 40000],
  ],
)

const rencana = rencanaImporPayroll(data, {
  periodeMulai: '2026-10-24',
  periodeSelesai: '2026-11-23',
  pool: data.poolTerdeteksi,
  karyawanLama: [],
})
assert.equal(rencana.valid, true)
assert.equal(rencana.poolBulan, '2026-11-01')
assert.equal(rencana.karyawan.length, 4)
assert.equal(rencana.absensi.length, 27 + 24 + 20 + 26)
assert.equal(rencana.tanggalAbsensi.length, 27)
assert.equal(rencana.tanggalAbsensi[0], '2026-10-24')
assert.equal(rencana.tanggalAbsensi[26], '2026-11-19')
assert.deepEqual(
  rencana.absensi.filter((a) => a.tanggal === '2026-10-24').map((a) => a.nama),
  ['Euis Irmayanti', 'Rahmat Darmawan', 'Rizki Maulana', 'Tiara Anjani'],
)
const euisSetengah = rencana.absensi.find((a) => a.nama === 'Euis Irmayanti' && a.setengahHari)
assert.equal(euisSetengah?.tanggal, '2026-11-12')
assert.equal(euisSetengah?.status, 'hadir')
assert.equal(rencana.potongan.length, 4)
assert.deepEqual(rencana.rewardKinerja, [{ nama: 'Rahmat Darmawan', nilai: 180000 }])

const kRizki = rencana.karyawan.find((k) => k.nama === 'Rizki Maulana')
const kEuis = rencana.karyawan.find((k) => k.nama === 'Euis Irmayanti')
const kRahmat = rencana.karyawan.find((k) => k.nama === 'Rahmat Darmawan')
assert.equal(kRizki.gajiBulanan, 1515902.95)
assert.equal(kRizki.hariKerjaTerjadwal, 26)
assert.equal(kEuis.gajiBulanan, 1166079.19)
assert.equal(kEuis.hariKerjaTerjadwal, 20)
assert.equal(kRahmat.gajiBulanan, 1574206.91)
assert.equal(kRahmat.hariKerjaTerjadwal, 27)

function karyawanGaji(k) {
  return {
    id: k.nama,
    pemilik: 'u',
    nama: k.nama,
    jenis: 'bulanan',
    gaji_bulanan: k.gajiBulanan,
    hari_kerja_terjadwal: k.hariKerjaTerjadwal,
    tarif_lembur_per_jam: null,
    divisi: k.divisi,
    gaji_harian: null,
    jam_masuk: null,
    is_supir: false,
    uang_makan: null,
    upah_supir: null,
    nik: null,
    no_rekening: null,
    nama_bank: null,
    atas_nama_rekening: null,
    foto_ktp: null,
    npwp: null,
    bpjs: null,
    tanggal_masuk: k.tanggalMasuk,
    persen_reward_mk: k.persenRewardMk,
    persen_tunjangan_divisi: k.persenTunjanganDivisi,
    persen_gaji_tk: k.persenGajiTk,
  }
}

function hitung(k) {
  const absensi = rencana.absensi
    .filter((a) => a.nama === k.nama)
    .map((a) => ({
      nama: a.nama,
      tanggal: a.tanggal,
      status: a.status,
      jam_lembur: 0,
      nominal_lembur: 0,
      setengah_hari: a.setengahHari,
    }))
  const biaya = [
    ...rencana.potongan
      .filter((p) => p.nama === k.nama)
      .map((p, i) => ({
        id: `p${i}`,
        jenis: 'potongan_karyawan',
        keterangan: p.nama,
        tanggal: rencana.periodeSelesai,
        nilai: p.nilai,
        jenis_potongan: p.jenis,
        dibuat_pada: '',
      })),
    ...rencana.rewardKinerja
      .filter((r) => r.nama === k.nama)
      .map((r, i) => ({
        id: `r${i}`,
        jenis: 'reward_kinerja',
        keterangan: r.nama,
        tanggal: rencana.periodeSelesai,
        nilai: r.nilai,
        jenis_potongan: null,
        dibuat_pada: '',
      })),
  ]
  return ringkasanGajiKaryawan(
    karyawanGaji(k),
    absensi,
    biaya,
    rencana.periodeMulai,
    rencana.periodeSelesai,
    rencana.pool,
  )
}

const hasilRizki = hitung(kRizki)
assert.equal(hasilRizki.absensiLengkap, true, 'absensi Rizki lengkap (26 hari termasuk 1 setengah hari)')
assert.equal(hasilRizki.hariKerja, 26)
assert.equal(hasilRizki.hadir, 26)
assert.equal(hasilRizki.hariSetengah, 1)
assert.equal(hasilRizki.gajiDibayar, 1486750.97, 'gaji pokok Rizki sama dengan Excel')
assert.equal(hasilRizki.tunjanganDivisiOtomatis, 52570.2)
assert.equal(hasilRizki.gajiTkOtomatis, 35046.8)
assert.equal(hasilRizki.rewardKinerja, 0)
assert.equal(hasilRizki.potongan, 200000)
assert.deepEqual(
  hasilRizki.potonganPerJenis.map((p) => [p.jenis, p.nilai]),
  [
    ['kasbon', 100000],
    ['terlambat', 100000],
  ],
)
assert.equal(hasilRizki.totalDiterima, 1374367.97, 'gaji diterima Rizki sama dengan slip Excel')

const hasilEuis = hitung(kEuis)
assert.equal(hasilEuis.absensiLengkap, true)
assert.equal(hasilEuis.gajiDibayar, 1136927.21, 'gaji Euis dengan 1 hari setengah sama dengan Excel')
assert.equal(hasilEuis.rewardMkOtomatis, 70093.6)
assert.equal(hasilEuis.tunjanganDivisiOtomatis, 70093.6)
assert.equal(hasilEuis.gajiTkOtomatis, 35046.8)
assert.equal(hasilEuis.totalDiterima, 1312161.21)

const hasilRahmat = hitung(kRahmat)
assert.equal(hasilRahmat.rewardKinerja, 180000)
assert.equal(hasilRahmat.gajiDibayar, 1574206.91)
assert.equal(hasilRahmat.rewardMkOtomatis, 70093.6)
assert.equal(hasilRahmat.totalDiterima, 1929440.91, 'total diterima Rahmat sama dengan Total Gaji Excel')

// Karyawan lama dikenali, catatan yatim dilewati dengan peringatan.
const rencanaLama = rencanaImporPayroll(data, {
  periodeMulai: '2026-10-24',
  periodeSelesai: '2026-11-23',
  pool: 35046800,
  karyawanLama: [{ nama: 'rizki maulana' }],
})
assert.equal(rencanaLama.valid, true)
assert.equal(rencanaLama.karyawan.find((k) => k.nama === 'Rizki Maulana').adaDiAplikasi, true)
assert.equal(rencanaLama.karyawan.find((k) => k.nama === 'Rahmat Darmawan').adaDiAplikasi, false)
const dataAsing = {
  ...data,
  potongan: [...data.potongan, { nama: 'Orang Asing', jenis: 'kasbon', label: 'Kasbon', nilai: 5000 }],
}
const rencanaAsing = rencanaImporPayroll(dataAsing, {
  periodeMulai: '2026-10-24',
  periodeSelesai: '2026-11-23',
  pool: 35046800,
})
assert.equal(rencanaAsing.valid, true)
assert.equal(rencanaAsing.potongan.some((p) => p.nama === 'Orang Asing'), false)
assert.ok(rencanaAsing.peringatan.some((p) => p.includes('Orang Asing')))

// Periode lebih pendek: hari di luar periode diabaikan.
const rencanaPendek = rencanaImporPayroll(data, {
  periodeMulai: '2026-10-24',
  periodeSelesai: '2026-11-12',
  pool: 35046800,
})
assert.equal(rencanaPendek.valid, true)
assert.ok(rencanaPendek.peringatan.some((p) => p.includes('di luar periode')))
assert.equal(rencanaPendek.absensi.some((a) => a.tanggal > '2026-11-12'), false)

assert.equal(
  rencanaImporPayroll(data, { periodeMulai: '2026-11-23', periodeSelesai: '2026-10-24', pool: null }).valid,
  false,
)
assert.equal(
  rencanaImporPayroll(data, { periodeMulai: '', periodeSelesai: '2026-11-23', pool: null }).valid,
  false,
)
const tanpaPool = rencanaImporPayroll(data, {
  periodeMulai: '2026-10-24',
  periodeSelesai: '2026-11-23',
  pool: null,
})
assert.equal(tanpaPool.valid, true)
assert.equal(tanpaPool.pool, null)
assert.ok(tanpaPool.peringatan.some((p) => p.includes('Dana bonus belum diisi')))


// Pemeriksaan sambungan layar dan tutorial.
const halamanRekapGaji = fs.readFileSync(new URL('../src/pages/RekapGaji.tsx', import.meta.url), 'utf8')
assert.match(halamanRekapGaji, /Impor Excel/)
assert.match(halamanRekapGaji, /<ImporPayrollExcel/)
const komponen = fs.readFileSync(new URL('../src/components/ImporPayrollExcel.tsx', import.meta.url), 'utf8')
assert.match(komponen, /bacaWorkbookXlsx/)
assert.match(komponen, /rencanaImporPayroll/)
assert.match(komponen, /simpan_karyawan_dengan_tarif_lembur/)
assert.match(komponen, /simpan_pool_gaji/)
assert.match(komponen, /ganti_data_payroll_excel/)
assert.doesNotMatch(komponen, /sudah ada dilewati/)
assert.doesNotMatch(komponen, /catat_absensi_karyawan_banyak/)
assert.match(komponen, /role="dialog"/)
assert.match(komponen, /Impor sekarang/)
const migrasi = fs.readFileSync(
  new URL('../../supabase/migrations/0106_ganti_data_payroll_excel.sql', import.meta.url),
  'utf8',
)
assert.match(migrasi, /create or replace function public\.ganti_data_payroll_excel/)
assert.match(migrasi, /delete from public\.absensi_karyawan/)
assert.match(migrasi, /delete from public\.biaya_operasional/)
assert.match(migrasi, /jenis in \('potongan_karyawan', 'reward_kinerja'\)/)
const demo = fs.readFileSync(new URL('../src/lib/demo.ts', import.meta.url), 'utf8')
assert.match(demo, /function gantiDataPayrollExcel/)
assert.match(demo, /nama === 'ganti_data_payroll_excel'/)
const tutorial = fs.readFileSync(new URL('../src/lib/tutorial.ts', import.meta.url), 'utf8')
assert.match(tutorial, /Mengimpor data payroll dari file Excel klien/)
assert.match(tutorial, /Pembagian Gaji New, Absensi Kehadiran, dan Slip Gaji/)
assert.match(tutorial, /Reward MK 1 \+ Reward MK 2/)
assert.match(tutorial, /data lama dihapus lalu diisi ulang/)

console.log('LULUS: impor payroll Excel (baca .xlsx, karyawan, absensi, pool, potongan, reward kinerja).')
