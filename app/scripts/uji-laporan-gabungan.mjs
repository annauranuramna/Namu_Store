import assert from 'node:assert/strict'
import { buatCsvExcel, ringkasMenurutJenis, rugiReturnDariBagian } from '../src/lib/laporan-gabungan.ts'

const baris = [
  { label: '01/11/2026', nama: 'Kain; "katun"', jenis: 'Bahan', jumlah: 1.25, satuan: 'meter', nilai: 100.5 },
  { label: '01/11/2026', nama: 'Kancing', jenis: 'Bahan', jumlah: 2, satuan: 'buah', nilai: 0.2 },
  { label: '01/11/2026', nama: 'SO masuk', jenis: 'SO tambah', jumlah: 1, satuan: '', nilai: 50 },
  { label: '01/11/2026', nama: 'SO keluar', jenis: 'SO kurangi', jumlah: -1, satuan: '', nilai: -30 },
  { label: '01/11/2026', nama: '=HYPERLINK("https://contoh.invalid")', jenis: 'Rugi return', jumlah: 1, satuan: 'buah', nilai: 25 },
]

assert.deepEqual(ringkasMenurutJenis(baris).map((r) => [r.jenis, r.nilai]), [
  ['Bahan', 100.7],
  ['SO tambah', 50],
  ['SO kurangi', -30],
  ['Rugi return', 25],
])

const rugiReturn = rugiReturnDariBagian(
  [
    { return_id: 'ret-1', rejeck_id: 'rej-1', bahan_id: 'bahan-1', bahan_nama: 'Kain', bahan_satuan: 'meter', jumlah: 2, tindakan: 'buang', rugi: 25 },
    { return_id: 'ret-1', rejeck_id: null, bahan_id: 'bahan-2', bahan_nama: 'Kancing', bahan_satuan: 'buah', jumlah: 3, tindakan: 'stok', rugi: 0 },
  ],
  new Map([['ret-1', '01/11/2026']]),
)
assert.equal(rugiReturn.baris.length, 1, 'hanya bagian return yang dibuang masuk sebagai rugi')
assert.equal(rugiReturn.baris[0].rugi, 25)
assert.ok(rugiReturn.rejeckIds.has('rej-1'), 'catatan rejeck asal return dikecualikan agar tidak dihitung dua kali')

const csv = buatCsvExcel(baris, ringkasMenurutJenis(baris), '01/11/2026 s/d 01/11/2026')
assert.ok(csv.startsWith('\uFEFF'), 'CSV menyertakan BOM UTF-8 untuk Excel')
assert.ok(csv.includes('"Kain; ""katun"""'), 'kolom berisi pemisah dan tanda kutip tetap utuh')
assert.ok(csv.includes('"-1";"";"-30"'), 'nilai penyesuaian stok tetap bertanda minus')
assert.ok(csv.includes('"SO masuk";"SO tambah";"1";"";"50"'), 'rincian SO tambah tercatat')
assert.ok(csv.includes('"SO kurangi"'), 'ringkasan SO kurang dipisah')
assert.ok(csv.includes('"\'=HYPERLINK(""https://contoh.invalid"")"'), 'teks yang menyerupai rumus spreadsheet dinetralkan')
assert.ok(csv.includes('"Ringkasan jenis"'), 'ekspor menyertakan ringkasan per jenis')
console.log('LULUS: total per jenis, SO bertanda, CSV Excel, dan pengamanan teks spreadsheet')
