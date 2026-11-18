// Cek sementara seed data contoh mode demo: bundel demo.ts dengan esbuild,
// jalankan dengan window.namuDemo.gudang = true, lalu periksa angka pentingnya.
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const folderApp = fileURLToPath(new URL('..', import.meta.url))
const keluar = path.join(folderApp, 'scripts', '.cek-seed-demo.cjs')

await build({
  entryPoints: [path.join(folderApp, 'src', 'lib', 'demo.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  outfile: keluar,
  define: { 'import.meta.env.MODE': '"demo"' },
  logLevel: 'silent',
})

globalThis.window = { namuDemo: { gudang: true } }
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }

const { buatKlienDemo } = require(keluar)
const klien = buatKlienDemo()
const ambil = async (tabel) => (await klien.from(tabel)).data

const gagal = []
const cek = (nama, syarat, detail = '') => {
  const baris = syarat ? 'LULUS' : 'GAGAL'
  console.log(`${baris} ${nama}${detail ? ' — ' + detail : ''}`)
  if (!syarat) gagal.push(nama)
}

const template = await ambil('template')
cek('template: 15 baris (4 jadi + 3 ½ jadi + 4 ½ jadi 2 + 4 ½ jadi 3)',
  template.length === 15
  && template[0]?.nama === 'Celengan Kaleng'
  && template[1]?.nama === 'Celengan Kayu'
  && template[2]?.nama === 'Gantungan Kunci Kayu'
  && template[3]?.nama === 'Body Celengan Kayu' && template[3]?.jenis === 'setengah'
  && template[4]?.nama === 'Celengan Kayu Rakit' && template[4]?.jenis === 'jadi'
  && template[5]?.nama === 'Body Kaleng' && template[5]?.jenis === 'setengah'
  && template[6]?.nama === 'Kaleng Siap Motif' && template[6]?.jenis === 'setengah2'
  && template[7]?.nama === "Body Ka'bah 20 Siap" && template[7]?.jenis === 'setengah2'
  && template[8]?.nama === 'Papan Gantungan' && template[8]?.jenis === 'setengah'
  && template[9]?.nama === 'Gantungan Siap' && template[9]?.jenis === 'setengah2'
  && template[10]?.nama === 'Rakit Siap' && template[10]?.jenis === 'setengah2'
  && template[11]?.nama === 'Kaleng Motif Siap Rakit' && template[11]?.jenis === 'setengah3'
  && template[12]?.nama === "Ka'bah 20 Siap Rakit" && template[12]?.jenis === 'setengah3'
  && template[13]?.nama === 'Mini 12 Siap Rakit' && template[13]?.jenis === 'setengah3'
  && template[14]?.nama === 'Kayu Siap Rakit' && template[14]?.jenis === 'setengah3')

const bahan = await ambil('bahan')
const packing = await ambil('packing')
const produksi = await ambil('produksi')
const pengiriman = await ambil('pengiriman')
const kirim = await ambil('pengiriman_barang')
const kembali = await ambil('return_barang')
const bagian = await ambil('return_bagian')
const rejeck = await ambil('rejeck_bahan')
const jadi = await ambil('v_barang_jadi')

cek('bahan: 18 barang contoh', bahan.length === 18, `${bahan.length} baris`)
cek('packing: 8 bahan packing contoh', packing.length === 8, `${packing.length} baris`)
cek('produksi: 24 batch (11 produk jadi + 2 bodi cadangan + 11 alur tingkat)',
  produksi.length === 24, `${produksi.length} baris`)
cek('pengiriman: 4 hari', pengiriman.length === 4, `${pengiriman.length} baris`)
cek('pengiriman: 7 baris barang', kirim.length === 7, `${kirim.length} baris`)

const kKaleng = kirim.find((b) => b.pembeli === 'Toko Barokah' && b.template_nama === 'Celengan Kaleng')
cek('kirim kaleng: HPP beku terisi', Number(kKaleng?.hpp_buah) > 0 && Number(kKaleng?.hpp_total) > 0,
  `hpp_buah ${kKaleng?.hpp_buah}`)
cek('kirim kaleng: paket sisa 4 barang', Number(kKaleng?.paket_sisa?.jumlah) === 4)

cek('return: 3 catatan', kembali.length === 3, `${kembali.length} baris`)
cek('return: 9 bagian bahan', bagian.length === 9, `${bagian.length} baris`)
const tindakan = bagian.reduce((a, b) => ({ ...a, [b.tindakan]: (a[b.tindakan] ?? 0) + 1 }), {})
cek('return: mencakup stok, buang, perbaiki',
  tindakan.stok >= 1 && tindakan.buang >= 1 && tindakan.perbaiki >= 1, JSON.stringify(tindakan))
const rugiReturn = kembali.reduce((a, r) => a + Number(r.rugi ?? 0), 0)
cek('return: rugi lebih dari nol', rugiReturn > 0, `rugi ${rugiReturn}`)

cek('rejeck: 5 murni + 4 dari return = 9 catatan', rejeck.length === 9, `${rejeck.length} baris`)
const paku = rejeck.find((r) => Number(r.biji) === 30)
cek('rejeck paku: 30 biji jadi 0,094 kg', Number(paku?.biji) === 30 && Math.abs(Number(paku?.jumlah) - 0.094) < 1e-9,
  `biji ${paku?.biji}, jumlah ${paku?.jumlah}`)
const pakuTumpul = rejeck.find((r) => Number(r.biji) === 25)
cek('rejeck paku tumpul: 25 biji tercatat', Number(pakuTumpul?.biji) === 25, `jumlah ${pakuTumpul?.jumlah}`)
const stiker = rejeck.find((r) => r.bahan_nama.includes('Stiker Logo'))
cek('rejeck stiker: 50 lembar', Number(stiker?.jumlah) === 50)

const kalengJadi = jadi.find((b) => b.template_nama === 'Celengan Kaleng')
const kayuJadi = jadi.find((b) => b.template_nama === 'Celengan Kayu')
const gantunganJadi = jadi.find((b) => b.template_nama === 'Gantungan Kunci Kayu')
cek('barang jadi kaleng: produksi 80, kirim 27, stok 53',
  Number(kalengJadi?.diproduksi) === 80 && Number(kalengJadi?.dikirim) === 27 && Number(kalengJadi?.stok) === 53,
  JSON.stringify(kalengJadi))
cek('barang jadi kayu: produksi 48, kirim 20, stok 28',
  Number(kayuJadi?.diproduksi) === 48 && Number(kayuJadi?.dikirim) === 20 && Number(kayuJadi?.stok) === 28,
  JSON.stringify(kayuJadi))
cek('barang jadi gantungan kunci: produksi 65, kirim 50, stok 15',
  Number(gantunganJadi?.diproduksi) === 65 && Number(gantunganJadi?.dikirim) === 50 && Number(gantunganJadi?.stok) === 15,
  JSON.stringify(gantunganJadi))
const bodiJadi = jadi.find((b) => b.template_nama === 'Body Celengan Kayu')
cek('½ jadi bodi: produksi 92, terpakai 68, stok 24',
  Number(bodiJadi?.diproduksi) === 92 && Number(bodiJadi?.terpakai) === 68 && Number(bodiJadi?.stok) === 24
  && bodiJadi?.jenis === 'setengah',
  JSON.stringify(bodiJadi))
const rakitJadi = jadi.find((b) => b.template_nama === 'Celengan Kayu Rakit')
cek('barang jadi rakit: produksi 20, stok 20, jenis jadi',
  Number(rakitJadi?.diproduksi) === 20 && Number(rakitJadi?.stok) === 20 && rakitJadi?.jenis === 'jadi',
  JSON.stringify(rakitJadi))

const tingkat2 = [
  ['Body Kaleng', 80, 'setengah'],
  ['Kaleng Siap Motif', 80, 'setengah2'],
  ["Body Ka'bah 20 Siap", 48, 'setengah2'],
  ['Papan Gantungan', 65, 'setengah'],
  ['Gantungan Siap', 65, 'setengah2'],
  ['Rakit Siap', 20, 'setengah2'],
]
for (const [nama, jumlah, jenis] of tingkat2) {
  const baris = jadi.find((b) => b.template_nama === nama)
  cek(`tingkat ${jenis === 'setengah' ? '½ jadi' : '½ jadi 2'} ${nama}: produksi ${jumlah}, terpakai ${jumlah}, stok 0`,
    Number(baris?.diproduksi) === jumlah && Number(baris?.terpakai) === jumlah && Number(baris?.stok) === 0
    && baris?.jenis === jenis,
    JSON.stringify(baris))
}

const tingkat3 = [
  ['Kaleng Motif Siap Rakit', 80],
  ["Ka'bah 20 Siap Rakit", 48],
  ['Mini 12 Siap Rakit', 65],
  ['Kayu Siap Rakit', 20],
]
for (const [nama, jumlah] of tingkat3) {
  const baris = jadi.find((b) => b.template_nama === nama)
  cek(`tingkat ½ jadi 3 ${nama}: produksi ${jumlah}, terpakai ${jumlah}, stok 0`,
    Number(baris?.diproduksi) === jumlah && Number(baris?.terpakai) === jumlah && Number(baris?.stok) === 0
    && baris?.jenis === 'setengah3',
    JSON.stringify(baris))
}

const lapisanBahan = await ambil('lapisan_bahan')
const perBahan = new Map()
for (const l of lapisanBahan) perBahan.set(String(l.bahan_id), (perBahan.get(String(l.bahan_id)) ?? 0) + Number(l.sisa))
let cocok = 0
let beda = []
for (const b of bahan) {
  const total = Math.round((perBahan.get(String(b.id)) ?? 0) * 1000) / 1000
  if (Math.abs(total - Number(b.kuantitas)) < 1e-9) cocok++
  else beda.push(`${b.nama}: layar ${b.kuantitas} vs lapisan ${total}`)
}
cek('bahan: kuantitas layar cocok dengan lapisan stok', cocok === bahan.length, beda.join('; ') || `${cocok}/${bahan.length}`)

const lapisanPacking = await ambil('lapisan_packing')
const perPacking = new Map()
for (const l of lapisanPacking) perPacking.set(String(l.packing_id), (perPacking.get(String(l.packing_id)) ?? 0) + Number(l.sisa))
let cocokP = 0
for (const p of packing) {
  const total = Math.round((perPacking.get(String(p.id)) ?? 0) * 1000) / 1000
  if (Math.abs(total - Number(p.kuantitas)) < 1e-9) cocokP++
}
cek('packing: kuantitas layar cocok dengan lapisan stok', cocokP === packing.length, `${cocokP}/${packing.length}`)

const dusKecil = packing.find((p) => p.nama.includes('20x20x20'))
cek('packing dus 20: 250 + 100 - 105 terpakai = 245', Number(dusKecil?.kuantitas) === 245, `kuantitas ${dusKecil?.kuantitas}`)

const minusBahan = bahan.filter((b) => Number(b.kuantitas) < 0).length
const minusPacking = packing.filter((p) => Number(p.kuantitas) < 0).length
cek('tidak ada stok minus', minusBahan === 0 && minusPacking === 0)

console.log(gagal.length ? `GAGAL: ${gagal.length} pemeriksaan tidak lolos` : 'SEMUA LULUS')
process.exit(gagal.length ? 1 : 0)
