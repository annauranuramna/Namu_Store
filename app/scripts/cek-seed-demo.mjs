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
const simpanan = new Map()
globalThis.localStorage = {
  getItem: (k) => simpanan.get(k) ?? null,
  setItem: (k, v) => simpanan.set(k, v),
  removeItem: (k) => simpanan.delete(k),
}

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
cek('template: 21 baris (15 gudang + 4 barang beli + 2 bundel)',
  template.length === 21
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
cek('produksi: 31 catatan (24 batch gudang + 5 pembelian + 2 batch bundel)',
  produksi.length === 31, `${produksi.length} baris`)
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

// Simulasi barang kulakan harus menggerakkan stok lewat pembelian dan perakitan,
// bukan sekadar menambah angka yang hanya tampil di tabel.
const beli = template.filter((t) => t.dibeli === true)
cek('barang beli: seragam, dasi, kaos kaki, topi', beli.length === 4)
const contohSekolah = [
  ['Seragam sekolah putih M', 30, 20, 60000, 90000],
  ['Dasi sekolah merah', 40, 30, 8000, 15000],
  ['Kaos kaki sekolah putih', 50, 40, 10000, 18000],
  ['Topi sekolah merah', 12, 12, 15000, 0],
]
for (const [nama, masuk, sisa, modal, jual] of contohSekolah) {
  const t = beli.find((t) => t.nama === nama)
  const s = jadi.find((s) => s.template_id === t?.id)
  const riwayat = produksi.filter((p) => p.template_id === t?.id && p.sumber === 'beli')
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
  cek(`${nama}: masuk ${masuk}, stok ${sisa}, modal ${modal}, jual ${jual}`,
    s?.masuk === masuk && s?.stok === sisa && s?.diproduksi === 0 &&
    riwayat[0]?.hpp_buah === modal && t?.harga_jual === jual, JSON.stringify(s))
}
cek('pembelian: 5 catatan, seragam punya dua harga', produksi.filter((p) => p.sumber === 'beli').length === 5)
const p3 = template.find((t) => t.nama === 'Paket seragam siap')
const paket = template.find((t) => t.nama === 'Paket sekolah lengkap')
const isi = await ambil('template_bahan')
cek('P3 berisi seragam + dasi + kaos kaki, masing-masing satu',
  p3?.jenis === 'setengah3' && isi.filter((m) => m.template_id === p3?.id).length === 3 &&
  isi.filter((m) => m.template_id === p3?.id).every((m) => m.jumlah === 1 && beli.some((t) => t.id === m.komponen_id)))
cek('bundel jadi: 8 paket, HPP 78.000, harga jual 115.000',
  paket?.harga_jual === 115000 && jadi.find((s) => s.template_id === paket?.id)?.stok === 8 &&
  produksi.find((p) => p.template_id === paket?.id)?.hpp_buah === 78000)
cek('P3 tersisa 2 paket setelah 8 dirakit jadi', jadi.find((s) => s.template_id === p3?.id)?.stok === 2)

// Buka ulang tidak boleh menambah contoh lagi atau mengganti isian pengguna.
const tersimpan = simpanan.get('namu-demo-v2')
buatKlienDemo()
cek('buka ulang tidak menggandakan data', simpanan.get('namu-demo-v2') === tersimpan)
const lama = JSON.parse(tersimpan)
const idSekolah = new Set([...beli.map((t) => t.id), p3?.id, paket?.id])
const idProduksiSekolah = new Set(lama.produksi.filter((p) => idSekolah.has(p.template_id)).map((p) => p.id))
lama.template = lama.template.filter((t) => !idSekolah.has(t.id))
lama.template_bahan = lama.template_bahan.filter((m) => !idSekolah.has(m.template_id))
lama.produksi = lama.produksi.filter((p) => !idSekolah.has(p.template_id))
lama.produksi_setengah = lama.produksi_setengah.filter((p) => !idProduksiSekolah.has(p.produksi_id))
delete lama.contoh_sekolah
lama.template[0].catatan = 'Catatan pengguna harus tetap ada'
const bahanLama = JSON.stringify(lama.bahan)
simpanan.set('namu-demo-v2', JSON.stringify(lama))
const diperbarui = buatKlienDemo()
cek('demo lama mendapat contoh barang beli tanpa reset',
  (await diperbarui.from('template')).data.filter((t) => t.dibeli).length === 4)
const hasilLama = JSON.parse(simpanan.get('namu-demo-v2'))
cek('catatan pengguna dan stok bahan lama tetap utuh',
  hasilLama.template[0].catatan === 'Catatan pengguna harus tetap ada' && JSON.stringify(hasilLama.bahan) === bahanLama)

// Nama contoh tidak boleh mengambil alih barang lama dengan nama yang sama.
const benturan = JSON.parse(JSON.stringify(lama))
benturan.template[0].nama = 'Seragam sekolah putih M'
simpanan.set('namu-demo-v2', JSON.stringify(benturan))
const klienBenturan = buatKlienDemo()
const templateBenturan = (await klienBenturan.from('template')).data
cek('nama contoh yang bentrok mendapat akhiran sendiri',
  templateBenturan.some((t) => t.dibeli && t.nama === 'Seragam sekolah putih M (contoh 1)'))
cek('barang lama bernama sama tetap utuh',
  JSON.stringify(templateBenturan.find((t) => t.id === benturan.template[0].id)) === JSON.stringify(benturan.template[0]))

// Setelah contoh dikenalkan, suntingan pengguna tidak boleh dikembalikan saat buka ulang.
const suntingan = JSON.parse(simpanan.get('namu-demo-v2'))
const topiSunting = suntingan.template.find((t) => t.dibeli && t.nama === 'Topi sekolah merah')
topiSunting.harga_jual = 27000
topiSunting.catatan = 'Harga dan catatan saya'
simpanan.set('namu-demo-v2', JSON.stringify(suntingan))
const bukaSuntingan = buatKlienDemo()
const topiBuka = (await bukaSuntingan.from('template')).data.find((t) => t.id === topiSunting.id)
cek('harga dan catatan contoh yang disunting tidak ditimpa',
  topiBuka.harga_jual === 27000 && topiBuka.catatan === 'Harga dan catatan saya')

// Fixture smoke dan demo kosong harus tetap terpisah dari data pratinjau gudang.
simpanan.clear()
window.namuDemo = { contoh: true }
const fixture = buatKlienDemo()
cek('fixture smoke tetap 15 template tanpa barang kulakan', (await fixture.from('template')).data.length === 15)
simpanan.clear()
window.namuDemo = {}
const kosong = buatKlienDemo()
cek('demo biasa tetap kosong', (await kosong.from('template')).data.length === 0)

const simpanBeli = (nilai) => kosong.rpc('simpan_barang_beli', {
  p_nama: 'Seragam satu form', p_varian: 'Putih M', p_satuan: 'pcs',
  p_harga_jual: 90000, p_jumlah: 10, p_harga: 60000, p_tanggal: '2026-11-10', ...nilai,
})
const pertama = await simpanBeli({})
cek('satu form tersedia dan menyimpan barang beserta pembelian', !pertama.error, pertama.error?.message)
if (!pertama.error) {
  const kedua = await simpanBeli({ p_jumlah: 2, p_harga: 62000, p_tanggal: '2026-11-12' })
  const varianL = await simpanBeli({ p_varian: 'Putih L', p_jumlah: 4 })
  const stokBeli = (await kosong.from('v_barang_jadi')).data.find(t => t.template_id === pertama.data.id)
  cek('pembelian ulang memakai ID sama, varian lain stok terpisah',
    kedua.data?.id === pertama.data.id && varianL.data?.id !== pertama.data.id && stokBeli.stok === 12)
  const ubah = await simpanBeli({ p_template_id: pertama.data.id, p_jumlah: null, p_harga: null, p_tanggal: null, p_harga_jual: 99000 })
  cek('ubah harga jual tidak menambah pembelian', !ubah.error && (await kosong.from('produksi')).data.length === 3)
  const sebelum = localStorage.getItem('namu-demo-v2')
  const salahUnit = await simpanBeli({ p_template_id: pertama.data.id, p_satuan: 'dus' })
  const salahHarga = await simpanBeli({ p_nama: 'Barang gagal atomik', p_harga: -1 })
  const pecahan = await simpanBeli({ p_nama: 'Barang pecahan', p_jumlah: 1.5 })
  cek('tolak pergantian satuan bertransaksi, harga minus, dan jumlah pecahan tanpa perubahan',
    !!salahUnit.error && !!salahHarga.error && !!pecahan.error && localStorage.getItem('namu-demo-v2') === sebelum)
  const buka = buatKlienDemo()
  const tersimpan = (await buka.from('template')).data.find(t => t.id === pertama.data.id)
  cek('nama, varian, satuan, dan harga bertahan saat dibuka ulang',
    tersimpan.nama_barang === 'Seragam satu form' && tersimpan.varian === 'Putih M' && tersimpan.satuan === 'pcs' && tersimpan.harga_jual === 99000)
}

console.log(gagal.length ? `GAGAL: ${gagal.length} pemeriksaan tidak lolos` : 'SEMUA LULUS')
process.exit(gagal.length ? 1 : 0)
