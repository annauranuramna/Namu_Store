// Cek sementara seed data contoh mode demo: bundel demo.ts dengan esbuild,
// jalankan dengan window.namuDemo.gudang = true, lalu periksa angka pentingnya.
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const folderApp = fileURLToPath(new URL('..', import.meta.url))
const keluar = path.join(folderApp, 'scripts', '.cek-seed-demo.cjs')
const keluarTerpasang = path.join(folderApp, 'scripts', '.cek-seed-demo-terpasang.cjs')
const keluarDemoBawaan = path.join(folderApp, 'scripts', '.cek-seed-demo-bawaan.cjs')
process.on('exit', () => {
  fs.rmSync(keluar, { force: true })
  fs.rmSync(keluarTerpasang, { force: true })
  fs.rmSync(keluarDemoBawaan, { force: true })
})

const opsiBundel = {
  entryPoints: [path.join(folderApp, 'src', 'lib', 'demo.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  logLevel: 'silent',
}
await build({ ...opsiBundel, outfile: keluar, define: { 'import.meta.env.MODE': '"demo"' } })
await build({
  ...opsiBundel,
  outfile: keluarTerpasang,
  define: { 'import.meta.env.MODE': '"production"' },
})
await build({
  ...opsiBundel,
  outfile: keluarDemoBawaan,
  define: { 'import.meta.env.MODE': '"demo"' },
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
const bagianUrai = await ambil('return_urai_bagian')
const bagianPackingReturn = await ambil('return_packing_bagian')
const rejeck = await ambil('rejeck_bahan')
const jadi = await ambil('v_barang_jadi')
const pengeluaranPacking = await ambil('pengeluaran_packing')
const biayaOperasional = await ambil('biaya_operasional')
const absensiKaryawan = await ambil('absensi_karyawan')
const karyawan = await ambil('karyawan')
const penyesuaianStok = await ambil('penyesuaian_stok_barang')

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

cek('return: 4 catatan termasuk barang jadi utuh dan urai',
  kembali.length === 4 && kembali.filter((r) => r.hasil_tipe === 'barang_jadi').length === 3
  && kembali.filter((r) => r.hasil_tipe === 'urai').length === 1,
  `${kembali.length} baris`)
cek('return barang jadi: HPP kiriman tetap dibekukan',
  kembali.filter((r) => r.hasil_tipe === 'barang_jadi').every((r) => Number(r.hasil_hpp_buah) > 0),
  `${kembali.filter((r) => r.hasil_tipe === 'barang_jadi').length} baris`)
const returnUrai = kembali.find((r) => r.hasil_tipe === 'urai')
const kirimUrai = kirim.find((b) => String(b.id) === String(returnUrai?.pengiriman_barang_id))
const daunUrai = [
  ...bagian.filter((r) => String(r.return_id) === String(returnUrai?.id)),
  ...bagianPackingReturn.filter(
    (r) => String(r.return_id) === String(returnUrai?.id) && r.paket_id == null,
  ),
]
const rinciBekalUrai = bagianPackingReturn.filter(
  (r) => String(r.return_id) === String(returnUrai?.id) && r.paket_id != null,
)
const daunSnapshot = kirimUrai?.komposisi_snapshot?.items ?? []
const jumlahBekalSnapshot = (kirimUrai?.paket_snapshot?.paket ?? [])
  .reduce((total, paket) => total + (paket.items?.length ?? 0), 0)
const kunciDaun = (baris) => baris.map((r) => `${r.stok_id}|${r.harga}`).sort().join(',')
cek('return urai: daun dan bekal berasal dari snapshot kiriman',
  !!returnUrai && kirimUrai?.komposisi_snapshot?.lengkap === true
  && kirimUrai?.paket_snapshot?.lengkap === true
  && bagianUrai.length === 0
  && daunUrai.length === daunSnapshot.length
  && kunciDaun(daunUrai) === kunciDaun(daunSnapshot)
  && rinciBekalUrai.length === jumlahBekalSnapshot
  && [...daunUrai, ...rinciBekalUrai].every((r) => r.tindakan === 'stok'),
  `daun ${daunUrai.length}/${daunSnapshot.length}, antara ${bagianUrai.length}, ` +
    `bekal ${rinciBekalUrai.length}/${jumlahBekalSnapshot}`)

// Resep yang sama juga dibekukan satu tingkat: komponen ½ jadi apa adanya, tanpa daun di dalamnya.
const setengahSnapshot = kirimUrai?.komposisi_setengah_snapshot?.items ?? []
cek('return setengah jadi: snapshot berhenti di komponen ½ jadi, bukan daun bahan',
  !!returnUrai
  && kirimUrai?.komposisi_setengah_snapshot?.versi === 1
  && kirimUrai?.komposisi_setengah_snapshot?.lengkap === true
  && setengahSnapshot.length > 0
  && setengahSnapshot.length < daunSnapshot.length
  && setengahSnapshot.every((i) => i.jenis === 'setengah' && Number(i.harga) > 0)
  && daunSnapshot.every((i) => i.jenis !== 'setengah'),
  `½ jadi ${setengahSnapshot.length} (${setengahSnapshot.map((i) => i.nama).join(', ')}), ` +
    `daun ${daunSnapshot.length}`)

const bulat3 = (n) => Math.round(n * 1000) / 1000
const kirimSetengah = kirim.find((b) => b.pembeli === 'Pak Hendra')
const isiSetengah = kirimSetengah?.komposisi_setengah_snapshot?.items ?? []
const stokSetengahAwal = (await ambil('v_barang_jadi'))
  .find((b) => String(b.template_id) === String(setengahSnapshot[0]?.stok_id))?.stok
const bahanDaun = daunSnapshot.find((i) => i.jenis === 'bahan')
const bahanAwal = (await ambil('bahan')).find((b) => String(b.id) === String(bahanDaun?.stok_id))?.kuantitas
const kembaliSetengah = isiSetengah.length
  ? await klien.rpc('catat_return_setengah', {
      p_pengiriman_barang_id: kirimSetengah.id,
      p_jumlah: Number(kirimSetengah.jumlah),
      p_bagian: isiSetengah.map((i) => ({
        jenis: i.jenis,
        stok_id: i.stok_id,
        baik: bulat3(Number(i.jumlah_per_barang) * Number(kirimSetengah.jumlah)),
        perbaiki: 0,
        buang: 0,
      })),
      p_packing: (kirimSetengah.paket_snapshot?.paket ?? []).flatMap((p) =>
        (p.items ?? []).map((i) => ({
          paket_id: p.paket_id,
          jenis: i.jenis,
          stok_id: i.stok_id,
          baik: Number(i.jumlah),
          perbaiki: 0,
          buang: 0,
        })),
      ),
      p_tanggal: '2026-12-04',
      p_catatan: 'Uji return ½ jadi',
    })
  : { data: null, error: { message: 'snapshot ½ jadi kosong' } }
const stokSetengahSesudah = (await ambil('v_barang_jadi'))
  .find((b) => String(b.template_id) === String(setengahSnapshot[0]?.stok_id))?.stok
const bahanSesudah = (await ambil('bahan')).find((b) => String(b.id) === String(bahanDaun?.stok_id))?.kuantitas
const rinciSetengah = (await ambil('return_urai_bagian'))
  .filter((r) => String(r.return_id) === String(kembaliSetengah.data?.id))
cek('return setengah jadi: stok ½ jadi bertambah, bahan di dalamnya tidak bergerak',
  !kembaliSetengah.error
  && rinciSetengah.length === isiSetengah.length
  && rinciSetengah.every((r) => r.tindakan === 'stok' && Number(r.harga) > 0)
  && Number(stokSetengahSesudah) === Number(stokSetengahAwal) + Number(kirimSetengah?.jumlah)
  && Number(bahanSesudah) === Number(bahanAwal),
  `${kembaliSetengah.error?.message ?? 'ok'}; ½ jadi ${stokSetengahAwal} -> ${stokSetengahSesudah}, ` +
    `bahan ${bahanAwal} -> ${bahanSesudah}, baris ${rinciSetengah.length}/${isiSetengah.length}`)
if (kembaliSetengah.data) await klien.rpc('hapus_return', { p_id: kembaliSetengah.data.id })

// Alur bertingkat: Proses 3 boleh dibongkar sampai bawah, daun wajib pas.
const nPohon = Number(kirimSetengah?.jumlah ?? 1)
const rincianPohon = await klien.rpc('rincian_return_setengah', {
  p_pengiriman_barang_id: kirimSetengah.id,
  p_jumlah: nPohon,
})
const pohon = rincianPohon.data?.items ?? []
const masukPohon = new Map(pohon.map((i) => [String(i.jalur), Number(i.masuk)]))
const sisaPohon = new Map()
for (let tingkat = 1; tingkat <= 3; tingkat += 1) {
  for (const item of pohon.filter((x) => Number(x.tingkat) === tingkat)) {
    sisaPohon.set(String(item.jalur), Number(masukPohon.get(String(item.jalur)) ?? 0))
  }
  for (const item of pohon.filter((x) => Number(x.tingkat) === tingkat + 1)) {
    masukPohon.set(
      String(item.jalur),
      bulat3(Number(sisaPohon.get(String(item.induk)) ?? 0) * Number(item.jumlah_per_barang)),
    )
  }
}
cek('rincian bertingkat demo: pohon Proses 3/2/1 berjalur dengan sisa turun',
  !rincianPohon.error
    && pohon.length > 0
    && pohon.every((i) => i.jalur && [1, 2, 3].includes(Number(i.proses)) && Number(i.masuk) >= 0)
    && pohon.some((i) => i.daun)
    && pohon.some((i) => Number(i.tingkat) > 1),
  `${rincianPohon.error?.message ?? 'ok'}; ${pohon.length} baris, ` +
    `daun ${pohon.filter((i) => i.daun).length}, tingkat maks ${Math.max(...pohon.map((i) => Number(i.tingkat))) }`)

const barisPohon = (isiDaun) =>
  pohon.map((i) => ({
    jalur: i.jalur,
    baik: isiDaun && i.daun ? Number(masukPohon.get(String(i.jalur)) ?? 0) : 0,
    perbaiki: 0,
    buang: 0,
  }))
const bekalPohon = (kirimSetengah.paket_snapshot?.paket ?? []).flatMap((p) =>
  (p.items ?? []).map((i) => ({
    paket_id: p.paket_id,
    jenis: i.jenis,
    stok_id: i.stok_id,
    baik: Number(i.jumlah),
    perbaiki: 0,
    buang: 0,
  })),
)
const tolakPohon = await klien.rpc('catat_return_setengah', {
  p_pengiriman_barang_id: kirimSetengah.id,
  p_jumlah: nPohon,
  p_bagian: barisPohon(false),
  p_packing: bekalPohon,
  p_tanggal: '2026-12-04',
  p_catatan: 'Uji bongkar penuh',
})
const stokSebelum = new Map((await ambil('v_barang_jadi')).map((b) => [String(b.template_id), Number(b.stok)]))
const bahanSebelum = new Map((await ambil('bahan')).map((b) => [String(b.id), Number(b.kuantitas)]))
const bongkar = await klien.rpc('catat_return_setengah', {
  p_pengiriman_barang_id: kirimSetengah.id,
  p_jumlah: nPohon,
  p_bagian: barisPohon(true),
  p_packing: bekalPohon,
  p_tanggal: '2026-12-04',
  p_catatan: 'Uji bongkar penuh',
})
const stokSesudah = new Map((await ambil('v_barang_jadi')).map((b) => [String(b.template_id), Number(b.stok)]))
const bahanSesudah2 = new Map((await ambil('bahan')).map((b) => [String(b.id), Number(b.kuantitas)]))
const daunCocok = pohon
  .filter((i) => i.daun && (i.jenis === 'setengah' || i.jenis === 'bahan'))
  .every((i) => {
    const masuk = Number(masukPohon.get(String(i.jalur)) ?? 0)
    const sebelum =
      i.jenis === 'bahan' ? bahanSebelum.get(String(i.stok_id)) : stokSebelum.get(String(i.stok_id))
    const sesudah =
      i.jenis === 'bahan' ? bahanSesudah2.get(String(i.stok_id)) : stokSesudah.get(String(i.stok_id))
    return Math.abs(Number(sesudah) - Number(sebelum) - masuk) < 1e-6
  })
const indukTetap = pohon
  .filter((i) => !i.daun)
  .every((i) => {
    const sebelum = stokSebelum.get(String(i.stok_id)) ?? 0
    const sesudah = stokSesudah.get(String(i.stok_id)) ?? 0
    return Math.abs(Number(sesudah) - Number(sebelum)) < 1e-6
  })
cek('return bertingkat demo: daun wajib pas, bongkar penuh menambah stok di daun saja',
  !!tolakPohon.error
    && String(tolakPohon.error.message).includes('harus sama dengan jumlah')
    && !bongkar.error
    && daunCocok
    && indukTetap,
  `${tolakPohon.error?.message ?? 'tanpa galat'}; bongkar=${bongkar.error?.message ?? 'ok'}, ` +
    `daun ${pohon.filter((i) => i.daun).length}, induk ${pohon.filter((i) => !i.daun).length}`)
if (bongkar.data) await klien.rpc('hapus_return', { p_id: bongkar.data.id })

// Barang yang dibuang dari return muncul di v_return_buang beserta nilainya.
const akarPohon = pohon.filter((i) => !i.induk)
const buangUji = await klien.rpc('catat_return_setengah', {
  p_pengiriman_barang_id: kirimSetengah.id,
  p_jumlah: nPohon,
  p_bagian: pohon.map((i) => ({
    jalur: i.jalur,
    baik: 0,
    perbaiki: 0,
    buang: i.induk ? 0 : Number(masukPohon.get(String(i.jalur)) ?? i.masuk),
  })),
  p_packing: bekalPohon,
  p_tanggal: '2026-12-04',
  p_catatan: 'Uji buang return',
})
const viewBuang = (await ambil('v_return_buang')).filter(
  (r) => String(r.return_id) === String(buangUji.data?.id),
)
cek('view buang return demo: baris sesuai grade buang, rugi = jumlah x harga',
  !buangUji.error
    && viewBuang.length === akarPohon.length
    && viewBuang.every(
      (r) => Number(r.jumlah) > 0 && Math.abs(Number(r.rugi) - Number(r.jumlah) * Number(r.harga)) < 0.01,
    ),
  `${buangUji.error?.message ?? 'ok'}; ${viewBuang.length}/${akarPohon.length} baris`)
if (buangUji.data) await klien.rpc('hapus_return', { p_id: buangUji.data.id })

cek('rejeck: 5 catatan contoh bahan', rejeck.length === 5, `${rejeck.length} baris`)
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
cek('SO: satu contoh selisih fisik masuk lewat ledger dengan HPP',
  penyesuaianStok.length === 1 && penyesuaianStok[0]?.template_id === 'tpl-1'
  && Number(penyesuaianStok[0]?.jumlah) === 2 && Number(penyesuaianStok[0]?.harga) > 0
  && Number(penyesuaianStok[0]?.nilai) === Number(penyesuaianStok[0]?.harga) * 2,
  `${penyesuaianStok.length} baris, jumlah ${penyesuaianStok[0]?.jumlah}, HPP ${penyesuaianStok[0]?.harga}`)
cek('barang jadi kaleng: produksi 80, kirim 27, SO tambah 2, return 3, stok 58',
  Number(kalengJadi?.diproduksi) === 80 && Number(kalengJadi?.dikirim) === 27 && Number(kalengJadi?.stok) === 58,
  JSON.stringify(kalengJadi))
cek('barang jadi kayu: produksi 48, kirim 20, return 1, stok 29',
  Number(kayuJadi?.diproduksi) === 48 && Number(kayuJadi?.dikirim) === 20 && Number(kayuJadi?.stok) === 29,
  JSON.stringify(kayuJadi))
cek('barang jadi gantungan kunci: produksi 65, kirim 50, return 2, stok 17',
  Number(gantunganJadi?.diproduksi) === 65 && Number(gantunganJadi?.dikirim) === 50 && Number(gantunganJadi?.stok) === 17,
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
  ['Kaleng Motif Siap Rakit', 80, 0],
  ["Ka'bah 20 Siap Rakit", 48, 0],
  ['Mini 12 Siap Rakit', 65, 0],
  ['Kayu Siap Rakit', 20, 0],
]
for (const [nama, jumlah, kembali] of tingkat3) {
  const baris = jadi.find((b) => b.template_nama === nama)
  cek(`tingkat ½ jadi 3 ${nama}: produksi ${jumlah}, terpakai ${jumlah}, kembali ${kembali}`,
    Number(baris?.diproduksi) === jumlah && Number(baris?.terpakai) === jumlah
    && Number(baris?.dikembalikan) === kembali && Number(baris?.stok) === kembali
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
cek('packing dus 20: 250 + 100 - 105 terpakai + 1 return = 246',
  Number(dusKecil?.kuantitas) === 246, `kuantitas ${dusKecil?.kuantitas}`)

const manualSeed = pengeluaranPacking.find((p) => p.catatan === 'Packing ulang pesanan batal')
const rinciManual = Array.isArray(manualSeed?.lapisan_rinci) ? manualSeed.lapisan_rinci : []
const jumlahRinciManual = rinciManual.reduce((a, r) => a + Number(r.jumlah ?? 0), 0)
cek('packing manual: satu contoh dengan nilai lapisan beku',
  pengeluaranPacking.length === 1 && manualSeed?.packing_id === 'pkg-lk-02'
  && Number(manualSeed?.jumlah) === 2 && Number(manualSeed?.nilai) === 12000
  && rinciManual.length === 1 && jumlahRinciManual === 2,
  `nilai ${manualSeed?.nilai}, rinci ${rinciManual.length}, jumlah ${jumlahRinciManual}`)
const solasi = packing.find((p) => p.id === 'pkg-lk-02')
const sisaLapisanSolasi = lapisanPacking
  .filter((l) => l.packing_id === 'pkg-lk-02')
  .reduce((a, l) => a + Number(l.sisa ?? 0), 0)
cek('packing manual: stok layar cocok dengan lapisan sesudah dipotong',
  Number(solasi?.kuantitas) === 23 && sisaLapisanSolasi === 23,
  `layar ${solasi?.kuantitas}, lapisan ${sisaLapisanSolasi}`)
const jumlahBiayaAwal = biayaOperasional.length
const jenisBiayaContoh = new Set(biayaOperasional.map((b) => b.jenis))
const kategoriBiayaDiharapkan = [
  'gaji_karyawan', 'listrik', 'kuota_wifi', 'marketing_iklan', 'infaq_sedekah', 'kendaraan',
  'mesin_cetak', 'ongkir_bongkar', 'gaji_borongan', 'uang_jalan_luar_kota', 'bangunan',
  'admin_bank', 'lainnya', 'alat_produksi',
]
cek('biaya operasional: seluruh 14 kategori punya contoh',
  jumlahBiayaAwal === 15 && jenisBiayaContoh.size === 14
  && kategoriBiayaDiharapkan.every((jenis) => jenisBiayaContoh.has(jenis))
  && biayaOperasional.some((b) => b.jenis === 'kuota_wifi' && b.keterangan === 'Tagihan Wi-Fi gudang')
  && biayaOperasional.some((b) => b.jenis === 'listrik' && b.keterangan === 'Pemakaian listrik gudang')
  && biayaOperasional.some((b) => b.jenis === 'alat_produksi' && b.keterangan === 'Bor listrik'),
  `${jumlahBiayaAwal} catatan, ${jenisBiayaContoh.size} kategori`)
const gajiContoh = biayaOperasional.filter((b) => b.jenis === 'gaji_karyawan')
const gajiSari = gajiContoh.find((b) => b.keterangan === 'Budi Santoso')
const gajiBima = gajiContoh.find((b) => b.keterangan === 'Ani Lestari')
const absensiSari = absensiKaryawan.filter(
  (b) =>
    b.nama === gajiSari?.keterangan &&
    b.tanggal >= gajiSari?.periode_gaji_mulai &&
    b.tanggal <= gajiSari?.periode_gaji_selesai,
)
const absensiBima = absensiKaryawan.filter(
  (b) =>
    b.nama === gajiBima?.keterangan &&
    b.tanggal >= gajiBima?.periode_gaji_mulai &&
    b.tanggal <= gajiBima?.periode_gaji_selesai,
)
const hitungHariJadwal = (baris) => baris.filter((b) => b.status !== 'tidak_dijadwalkan').length
const hitungHariTanpaUpah = (baris) => baris.filter((b) => b.status === 'tanpa_upah').length

cek('gaji bulanan: absen tanpa upah dipotong, izin dibayar tidak dipotong',
  gajiContoh.length === 2 && !!gajiSari && !!gajiBima
  && gajiSari.hari_tanpa_upah === 3 && gajiBima.hari_tanpa_upah === 2
  && gajiSari.hari_kerja_terjadwal === hitungHariJadwal(absensiSari)
  && gajiBima.hari_kerja_terjadwal === hitungHariJadwal(absensiBima)
  && absensiSari.some((b) => b.status === 'tanpa_upah')
  && absensiBima.some((b) => b.status === 'izin_dibayar'),
  `gaji ${gajiSari?.nilai}/${gajiBima?.nilai}; absensi ${absensiKaryawan.length} baris`)
cek('daftar karyawan: pegawai contoh siap untuk absensi dan gaji',
  karyawan.length === 16
  && karyawan.filter((b) => b.jenis === 'bulanan').length === 4
  && karyawan.filter((b) => b.jenis === 'borongan').length === 4
  && karyawan.filter((b) => b.jenis === 'harian' && b.is_supir === true).length === 4
  && karyawan.filter((b) => b.jenis === 'campuran').length === 4
  && karyawan.filter((b) => b.jenis === 'harian').every((b) => Number(b.gaji_harian) > 0 && Number(b.uang_makan) > 0)
  && karyawan.filter((b) => b.jenis === 'bulanan').every((b) => Number(b.gaji_bulanan) > 0 && b.hari_kerja_terjadwal > 0)
  && karyawan.filter((b) => b.jenis === 'borongan').every((b) => b.gaji_bulanan === null && b.hari_kerja_terjadwal === null)
  && karyawan.some((b) => b.nama === 'Budi Santoso')
  && karyawan.some((b) => b.nama === 'Ani Lestari'),
  `${karyawan.length} pegawai`)
cek('absensi: status hadir, tanpa upah, izin dibayar, dan tidak dijadwalkan tersedia',
  ['hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan'].every((status) =>
    absensiKaryawan.some((b) => b.status === status),
  ),
  `${absensiKaryawan.length} baris`)
const biayaListrikContoh = biayaOperasional.find((b) => b.jenis === 'listrik')
const biayaInternetContoh = biayaOperasional.find((b) => b.jenis === 'kuota_wifi')
const jumlahHariPeriode = (b) =>
  (Date.parse(`${b.periode_selesai}T00:00:00Z`) - Date.parse(`${b.periode_mulai}T00:00:00Z`)) /
    86_400_000 +
  1
cek('listrik dan internet: nominal serta rentang pemakaian tersedia',
  !!biayaListrikContoh?.periode_mulai && !!biayaListrikContoh?.periode_selesai
  && !!biayaInternetContoh?.periode_mulai && !!biayaInternetContoh?.periode_selesai
  && Math.round(Number(biayaListrikContoh.nilai) / jumlahHariPeriode(biayaListrikContoh)) > 0
  && Math.round(Number(biayaInternetContoh.nilai) / jumlahHariPeriode(biayaInternetContoh)) > 0,
  `listrik ${biayaListrikContoh?.nilai}/${jumlahHariPeriode(biayaListrikContoh ?? {})} hari, internet ${biayaInternetContoh?.nilai}/${jumlahHariPeriode(biayaInternetContoh ?? {})} hari`)

const simpananSebelumGagal = localStorage.getItem('namu-demo-v2')
const stokSebelumGagal = Number(solasi?.kuantitas)
const riwayatSebelumGagal = pengeluaranPacking.length
const gagalStok = await klien.rpc('catat_pengeluaran_packing', {
  p_packing_id: 'pkg-lk-02', p_jumlah: 999, p_tanggal: manualSeed?.tanggal, p_catatan: 'Harus ditolak',
})
cek('packing manual: stok kurang ditolak tanpa mengubah stok, riwayat, atau simpanan',
  !!gagalStok.error && localStorage.getItem('namu-demo-v2') === simpananSebelumGagal
  && Number((await ambil('packing')).find((p) => p.id === 'pkg-lk-02')?.kuantitas) === stokSebelumGagal
  && (await ambil('pengeluaran_packing')).length === riwayatSebelumGagal,
  gagalStok.error?.message)

const tolakInsert = await klien.from('pengeluaran_packing').insert({ packing_id: 'pkg-lk-02', jumlah: 1 })
const tolakUpdate = await klien.from('pengeluaran_packing').update({ catatan: 'Tidak boleh' }).eq('id', manualSeed?.id)
const tolakDelete = await klien.from('pengeluaran_packing').delete().eq('id', manualSeed?.id)
cek('packing manual: insert, ubah, dan hapus langsung ditolak',
  tolakInsert.error?.code === '42501' && tolakUpdate.error?.code === '42501' && tolakDelete.error?.code === '42501'
  && localStorage.getItem('namu-demo-v2') === simpananSebelumGagal,
  `${tolakInsert.error?.code}/${tolakUpdate.error?.code}/${tolakDelete.error?.code}`)

const berhasil = await klien.rpc('catat_pengeluaran_packing', {
  p_packing_id: 'pkg-lk-02', p_jumlah: 1, p_tanggal: manualSeed?.tanggal, p_catatan: 'Uji RPC packing manual',
})
const packingSesudahRpc = (await ambil('packing')).find((p) => p.id === 'pkg-lk-02')
const riwayatSesudahRpc = await ambil('pengeluaran_packing')
const rpcTersimpan = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}').pengeluaran_packing
  ?.some((p) => p.id === berhasil.data?.id)
cek('packing manual: RPC valid mengurangi stok, membekukan nilai, dan tersimpan',
  !berhasil.error && Number(berhasil.data?.jumlah) === 1 && Number(berhasil.data?.nilai) === 6000
  && Number(packingSesudahRpc?.kuantitas) === stokSebelumGagal - 1
  && riwayatSesudahRpc.length === riwayatSebelumGagal + 1 && rpcTersimpan,
  `stok ${packingSesudahRpc?.kuantitas}, nilai ${berhasil.data?.nilai}, riwayat ${riwayatSesudahRpc.length}`)

const biayaBaru = await klien.rpc('catat_biaya_operasional', {
  p_jenis: 'gaji_karyawan', p_keterangan: 'Sari Wulandari', p_tanggal: '2026-12-02', p_nilai: 125000.5,
})
const biayaIklan = await klien.rpc('catat_biaya_operasional', {
  p_jenis: 'marketing_iklan', p_keterangan: 'Iklan marketplace', p_tanggal: '2026-12-02', p_nilai: 25000,
})
const biayaAlat = await klien.rpc('catat_biaya_operasional', {
  p_jenis: 'alat_produksi', p_keterangan: 'Bor listrik', p_tanggal: '2026-12-02', p_nilai: 500000,
})
const daftarBiaya = await ambil('biaya_operasional')
const biayaTersimpan = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}').biaya_operasional ?? []
const idBiayaBaru = [biayaBaru.data?.id, biayaIklan.data?.id, biayaAlat.data?.id]
cek('biaya operasional: gaji, iklan, dan alat tersimpan sebagai kategori terpisah di satu ledger',
  !biayaBaru.error && !biayaIklan.error && !biayaAlat.error
  && biayaBaru.data?.jenis === 'gaji_karyawan' && biayaBaru.data?.keterangan === 'Sari Wulandari'
  && biayaIklan.data?.jenis === 'marketing_iklan' && biayaAlat.data?.jenis === 'alat_produksi'
  && biayaBaru.data?.tanggal === '2026-12-02' && Number(biayaBaru.data?.nilai) === 125000.5
  && daftarBiaya.length === jumlahBiayaAwal + 3
  && idBiayaBaru.every((id) => biayaTersimpan.some((b) => b.id === id)))

const simpananSebelumBiayaGagal = localStorage.getItem('namu-demo-v2')
const gagalBiaya = await klien.rpc('catat_biaya_operasional', {
  p_jenis: 'lainnya', p_keterangan: '', p_tanggal: '2026-12-02', p_nilai: 0,
})
const gagalGaji = await klien.rpc('catat_biaya_operasional', {
  p_jenis: 'gaji_karyawan', p_keterangan: '', p_tanggal: '2026-12-02', p_nilai: 1000,
})
const gagalAlat = await klien.rpc('catat_biaya_operasional', {
  p_jenis: 'alat_produksi', p_keterangan: '', p_tanggal: '2026-12-02', p_nilai: 1000,
})
const tolakBiayaInsert = await klien.from('biaya_operasional').insert({ jenis: 'sewa', nilai: 1 })
const tolakBiayaUpdate = await klien.from('biaya_operasional').update({ keterangan: 'Tidak boleh' }).eq('id', biayaBaru.data?.id)
const tolakBiayaDelete = await klien.from('biaya_operasional').delete().eq('id', biayaBaru.data?.id)
cek('biaya operasional: validasi RPC dan penolakan tulis langsung',
  !!gagalBiaya.error && localStorage.getItem('namu-demo-v2') === simpananSebelumBiayaGagal
  && !!gagalGaji.error && !!gagalAlat.error
  && tolakBiayaInsert.error?.code === '42501' && tolakBiayaUpdate.error?.code === '42501'
  && tolakBiayaDelete.error?.code === '42501')

const bukaUlangBiaya = buatKlienDemo()
const biayaBukaUlang = (await bukaUlangBiaya.from('biaya_operasional')).data
cek('biaya operasional: catatan bertahan saat demo dibuka ulang',
  [biayaBaru.data?.id, biayaIklan.data?.id, biayaAlat.data?.id]
    .every((id) => biayaBukaUlang.some((b) => b.id === id)))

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
window.namuDemo = { kosong: true }
const kosong = buatKlienDemo()
cek('mode kosong tetap tanpa contoh data', (await kosong.from('template')).data.length === 0)

const windowDemo = globalThis.window
const localStorageDemo = globalThis.localStorage
const simpananTerpasang = new Map([['namu-mode-demo', 'demo']])
globalThis.window = { namuDemo: {} }
globalThis.localStorage = {
  getItem: (k) => simpananTerpasang.get(k) ?? null,
  setItem: (k, v) => simpananTerpasang.set(k, v),
  removeItem: (k) => simpananTerpasang.delete(k),
}
const { buatKlienDemo: buatKlienTerpasang } = require(keluarTerpasang)
const klienTerpasang = buatKlienTerpasang()
const contohTerpasang = {
  bahan: await klienTerpasang.from('bahan'),
  template: await klienTerpasang.from('template'),
  produksi: await klienTerpasang.from('produksi'),
  pengiriman: await klienTerpasang.from('pengiriman'),
  return: await klienTerpasang.from('return_barang'),
  biaya: await klienTerpasang.from('biaya_operasional'),
  absensi: await klienTerpasang.from('absensi_karyawan'),
  karyawan: await klienTerpasang.from('karyawan'),
}
cek('Coba demo di build terpasang memuat seluruh data latihan',
  contohTerpasang.bahan.data.length === 18
  && contohTerpasang.template.data.length === 21
  && contohTerpasang.produksi.data.length === 31
  && contohTerpasang.pengiriman.data.length === 4
  && contohTerpasang.return.data.some((r) => r.hasil_tipe === 'urai')
  && contohTerpasang.biaya.data.length === 15
  && contohTerpasang.absensi.data.length > 40
  && contohTerpasang.karyawan.data.length === 16
  && contohTerpasang.karyawan.data.filter((k) => k.is_supir).length === 4)

const windowSebelumnya = globalThis.window
const penyimpananSebelumnya = globalThis.localStorage
globalThis.window = { namuDemo: {} }
globalThis.localStorage = new Map()
const { buatKlienDemo: buatKlienDemoBawaan } = require(keluarDemoBawaan)
const demoStandalone = buatKlienDemoBawaan()
const dataDemoStandalone = {
  template: await demoStandalone.from('template'),
  biaya: await demoStandalone.from('biaya_operasional'),
  absensi: await demoStandalone.from('absensi_karyawan'),
  karyawan: await demoStandalone.from('karyawan'),
}
cek('build Demo membuka contoh lengkap tanpa flag uji',
  dataDemoStandalone.template.data.length === 21
  && dataDemoStandalone.biaya.data.length === 15
  && dataDemoStandalone.absensi.data.length > 40
  && dataDemoStandalone.karyawan.data.length === 16)
globalThis.window = windowSebelumnya
globalThis.localStorage = penyimpananSebelumnya

const dataDemoKosongLama = {
  versi: 1,
  nomor: 1000,
  profil: [{ id: 'demo-admin', nama: 'Sari Wulandari', peran: 'admin', aktif: true }],
  bahan: [],
  bahan_pecahan: [],
  kategori_bahan: [],
  lapisan_bahan: [],
  packing: [],
  packing_pecahan: [],
  kategori_packing: [],
  lapisan_packing: [],
  pengeluaran_packing: [],
  biaya_operasional: [],
  template_packing: [],
  template_packing_bagian: [],
  template: [],
  template_bahan: [],
  produksi: [],
  produksi_bahan: [],
  produksi_packing: [],
  produksi_setengah: [],
  rejeck_bahan: [],
  rejeck_stok: [],
  pengiriman: [],
  pengiriman_barang: [],
  return_barang: [],
  return_bagian: [],
  return_urai_bagian: [],
  return_packing_bagian: [],
  penyesuaian_stok_barang: [],
  permintaan_ubah_so: [],
  permintaan_izin_tabel: [],
}
simpananTerpasang.set('namu-demo-v2', JSON.stringify(dataDemoKosongLama))
const demoLamaKosong = buatKlienTerpasang()
cek('simpanan demo lama yang kosong dimigrasikan ke data latihan',
  (await demoLamaKosong.from('template')).data.length === 21
  && (await demoLamaKosong.from('biaya_operasional')).data.length === 15
  && (await demoLamaKosong.from('absensi_karyawan')).data.length > 40
  && (await demoLamaKosong.from('karyawan')).data.length === 23)

const dataDemoPengguna = {
  ...dataDemoKosongLama,
  contoh_operasional_payroll: true,
  bahan: [{
    id: 'bhn-pengguna',
    kategori: 'Milik pengguna',
    nama: 'Bahan demo pengguna',
    kode: 'BHN-PENGGUNA',
    harga: 1000,
    kuantitas: 2,
    satuan: 'lembar',
    cara_hitung: 'piece',
  }],
  absensi_karyawan: [{
    id: 'absensi-lama',
    pemilik: 'demo-admin',
    nama: 'Sari Wulandari (bulanan)',
    tanggal: '2026-01-02',
    status: 'hadir',
  }],
  biaya_operasional: [{
    id: 'gaji-lama',
    pemilik: 'demo-admin',
    jenis: 'gaji_karyawan',
    keterangan: 'Bima Pratama (bulanan)',
    nilai: 4500000,
    tanggal: '2026-01-31',
  }],
  karyawan: [
    {
      id: 'karyawan-pengguna',
      pemilik: 'demo-admin',
      nama: 'Karyawan Pengguna',
      jenis: 'bulanan',
      gaji_bulanan: 2750000,
      hari_kerja_terjadwal: 20,
      dibuat_pada: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'karyawan-sari-lama',
      pemilik: 'demo-admin',
      nama: 'Sari Wulandari (bulanan)',
      jenis: 'bulanan',
      gaji_bulanan: 3300000,
      hari_kerja_terjadwal: 22,
    },
    {
      id: 'karyawan-bima-lama',
      pemilik: 'demo-admin',
      nama: 'Bima Pratama (bulanan)',
      jenis: 'bulanan',
      gaji_bulanan: 4500000,
      hari_kerja_terjadwal: 22,
    },
  ],
}
simpananTerpasang.set('namu-demo-v2', JSON.stringify(dataDemoPengguna))
const demoDenganIsian = buatKlienTerpasang()
const karyawanDemoPengguna = (await demoDenganIsian.from('karyawan')).data
const absensiDemoPengguna = (await demoDenganIsian.from('absensi_karyawan')).data
const biayaDemoPengguna = (await demoDenganIsian.from('biaya_operasional')).data
cek('data demo pengguna yang sudah terisi tidak diganti saat pembaruan',
  (await demoDenganIsian.from('bahan')).data.some((b) => b.id === 'bhn-pengguna')
  && karyawanDemoPengguna.length === 24
  && karyawanDemoPengguna.some((b) =>
    b.id === 'karyawan-pengguna'
    && b.nama === 'Karyawan Pengguna'
    && Number(b.gaji_bulanan) === 2750000
    && b.hari_kerja_terjadwal === 20)
  && karyawanDemoPengguna.some((b) => b.id === 'karyawan-sari-lama' && b.nama === 'Sari Wulandari')
  && karyawanDemoPengguna.some((b) => b.id === 'karyawan-bima-lama' && b.nama === 'Bima Pratama')
  && absensiDemoPengguna.some((b) => b.id === 'absensi-lama' && b.nama === 'Sari Wulandari')
  && biayaDemoPengguna.some((b) => b.id === 'gaji-lama' && b.keterangan === 'Bima Pratama'))

const dataDemoVersiSatu = {
  ...dataDemoKosongLama,
  contoh_operasional_payroll: true,
  contoh_karyawan_versi: 1,
  karyawan: [
    {
      id: 'karyawan-sari-suntingan',
      pemilik: 'demo-admin',
      nama: 'Sari Wulandari',
      jenis: 'bulanan',
      gaji_bulanan: 2900000,
      hari_kerja_terjadwal: 20,
      dibuat_pada: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'karyawan-milik-pengguna',
      pemilik: 'demo-admin',
      nama: 'Karyawan Pengguna',
      jenis: 'borongan',
      gaji_bulanan: null,
      hari_kerja_terjadwal: null,
      dibuat_pada: '2026-01-02T00:00:00.000Z',
    },
  ],
  absensi_karyawan: [{
    id: 'absensi-sari-suntingan',
    pemilik: 'demo-admin',
    nama: 'Sari Wulandari',
    tanggal: '2026-01-02',
    status: 'izin_dibayar',
  }],
}
simpananTerpasang.set('namu-demo-v2', JSON.stringify(dataDemoVersiSatu))
const demoVersiSatu = buatKlienTerpasang()
const karyawanVersiSatu = (await demoVersiSatu.from('karyawan')).data
const absensiVersiSatu = (await demoVersiSatu.from('absensi_karyawan')).data
const simpananVersiDua = JSON.parse(simpananTerpasang.get('namu-demo-v2'))
const sariSuntingan = karyawanVersiSatu.find((b) => b.id === 'karyawan-sari-suntingan')
cek('simpanan versi 1 menambah contoh yang hilang tanpa menimpa data karyawan',
  karyawanVersiSatu.length === 18
  && sariSuntingan?.nama === 'Sari Wulandari'
  && sariSuntingan.gaji_bulanan === 2900000
  && sariSuntingan.hari_kerja_terjadwal === 20
  && karyawanVersiSatu.some((b) => b.id === 'karyawan-milik-pengguna' && b.nama === 'Karyawan Pengguna')
  && simpananVersiDua.contoh_karyawan_versi === 13,
  `${karyawanVersiSatu.length} pegawai`)
globalThis.window = windowDemo
globalThis.localStorage = localStorageDemo

const bahanMinimum = await kosong.from('bahan').insert({
  kategori: 'Uji', nama: 'Bahan Minimum Demo', kode: 'BHN-MIN-DEMO', satuan: 'lembar',
  harga: 1000, kuantitas: 2, cara_hitung: 'piece', stok_minimum: 1.5,
}).select().single()
const packingMinimum = await kosong.from('packing').insert({
  kategori: 'Uji', nama: 'Packing Minimum Demo', kode: 'PKG-MIN-DEMO', satuan: 'buah',
  harga: 1000, kuantitas: 2, cara_hitung: 'paket', stok_minimum: 2.5,
}).select().single()
const templateMinimum = await kosong.from('template').insert({
  nama: 'Setengah Minimum Demo', jenis: 'setengah', harga_jual: 0, stok_minimum: 3.25,
}).select().single()
const viewMinimum = (await kosong.from('v_barang_jadi')).data.find((t) => t.template_id === templateMinimum.data?.id)
cek('stok minimum demo tersimpan pada bahan, packing, template, dan view',
  !bahanMinimum.error && !packingMinimum.error && !templateMinimum.error
  && Number(bahanMinimum.data?.stok_minimum) === 1.5 && Number(packingMinimum.data?.stok_minimum) === 2.5
  && Number(viewMinimum?.stok_minimum) === 3.25,
  `${bahanMinimum.data?.stok_minimum}/${packingMinimum.data?.stok_minimum}/${viewMinimum?.stok_minimum}`)

const bahanMinimumUbah = await kosong.from('bahan').update({ nama: 'Bahan Minimum Demo Diubah' })
  .eq('id', bahanMinimum.data?.id).select().single()
cek('ubah data biasa tidak menghapus stok minimum demo',
  !bahanMinimumUbah.error && Number(bahanMinimumUbah.data?.stok_minimum) === 1.5)
const simpananMinimum = localStorage.getItem('namu-demo-v2')
const minusMinimum = [
  await kosong.from('bahan').insert({ kategori: 'Uji', nama: 'Bahan Minus Demo', kode: 'BHN-MINUS-DEMO', satuan: 'lembar', stok_minimum: -1 }),
  await kosong.from('packing').insert({ kategori: 'Uji', nama: 'Packing Minus Demo', kode: 'PKG-MINUS-DEMO', satuan: 'buah', stok_minimum: -1 }),
  await kosong.from('template').insert({ nama: 'Template Minus Demo', jenis: 'jadi', stok_minimum: -1 }),
]
cek('stok minimum minus ditolak pada bahan, packing, dan template demo',
  minusMinimum.every((h) => h.error?.code === '23514') && localStorage.getItem('namu-demo-v2') === simpananMinimum,
  minusMinimum.map((h) => h.error?.code).join('/'))

const simpanBeli = (nilai) => kosong.rpc('simpan_barang_beli', {
  p_nama: 'Seragam satu form', p_varian: 'Putih M', p_satuan: 'pcs',
  p_harga_jual: 90000, p_jumlah: 10, p_harga: 60000, p_tanggal: '2026-11-10', ...nilai,
})
const pertama = await simpanBeli({})
cek('satu form tersedia dan menyimpan barang beserta pembelian', !pertama.error, pertama.error?.message)
if (!pertama.error) {
  const kedua = await simpanBeli({ p_jumlah: 2, p_harga: 62000, p_tanggal: '2026-11-12', p_stok_minimum: 7.5 })
  const varianL = await simpanBeli({ p_varian: 'Putih L', p_jumlah: 4 })
  const stokBeli = (await kosong.from('v_barang_jadi')).data.find(t => t.template_id === pertama.data.id)
  cek('pembelian ulang memakai ID sama, varian lain stok terpisah',
    kedua.data?.id === pertama.data.id && varianL.data?.id !== pertama.data.id && stokBeli.stok === 12)
  cek('pembelian barang beli menyimpan stok minimum',
    Number(pertama.data?.stok_minimum) === 0 && Number(kedua.data?.stok_minimum) === 7.5
    && Number(stokBeli.stok_minimum) === 7.5)
  const ubah = await simpanBeli({ p_template_id: pertama.data.id, p_jumlah: null, p_harga: null, p_tanggal: null, p_harga_jual: 99000 })
  cek('ubah harga jual tidak menambah pembelian', !ubah.error && (await kosong.from('produksi')).data.length === 3)
  cek('minimum kosong mempertahankan stok minimum barang beli', Number(ubah.data?.stok_minimum) === 7.5)
  const sebelum = localStorage.getItem('namu-demo-v2')
  const salahUnit = await simpanBeli({ p_template_id: pertama.data.id, p_satuan: 'dus' })
  const salahHarga = await simpanBeli({ p_nama: 'Barang gagal atomik', p_harga: -1 })
  const pecahan = await simpanBeli({ p_nama: 'Barang pecahan', p_jumlah: 1.5 })
  const salahMinimum = await simpanBeli({ p_template_id: pertama.data.id, p_jumlah: null, p_harga: null, p_tanggal: null, p_stok_minimum: -1 })
  cek('tolak pergantian satuan bertransaksi, harga minus, jumlah pecahan, dan minimum minus tanpa perubahan',
    !!salahUnit.error && !!salahHarga.error && !!pecahan.error && !!salahMinimum.error
    && localStorage.getItem('namu-demo-v2') === sebelum)
  const buka = buatKlienDemo()
  const tersimpan = (await buka.from('template')).data.find(t => t.id === pertama.data.id)
  cek('nama, varian, satuan, harga, dan stok minimum bertahan saat dibuka ulang',
    tersimpan.nama_barang === 'Seragam satu form' && tersimpan.varian === 'Putih M' && tersimpan.satuan === 'pcs'
    && tersimpan.harga_jual === 99000 && Number(tersimpan.stok_minimum) === 7.5)

  const notaMinimum = await kosong.rpc('simpan_barang_beli_banyak', {
    p_tanggal: '2026-11-13',
    p_baris: [
      { nama: 'Seragam satu form', varian: 'Putih M', satuan: 'pcs', harga_jual: 90000, jumlah: 1, harga: 60000 },
      { nama: 'Dasi Minimum Nota', varian: 'Merah', satuan: 'pcs', harga_jual: 15000, jumlah: 4, harga: 8000, stok_minimum: 3.25 },
    ],
  })
  const templateNota = (await kosong.from('template')).data
  const dasiMinimum = templateNota.find((t) => t.nama_barang === 'Dasi Minimum Nota' && t.varian === 'Merah')
  const stokNota = (await kosong.from('v_barang_jadi')).data
  cek('nota banyak menyimpan minimum baru dan mempertahankan minimum lama',
    !notaMinimum.error && Number(templateNota.find((t) => t.id === pertama.data.id)?.stok_minimum) === 7.5
    && Number(dasiMinimum?.stok_minimum) === 3.25
    && Number(stokNota.find((s) => s.template_id === dasiMinimum?.id)?.stok) === 4)

  const sebelumNotaMinus = localStorage.getItem('namu-demo-v2')
  const notaMinus = await kosong.rpc('simpan_barang_beli_banyak', {
    p_tanggal: '2026-11-14',
    p_baris: [
      { nama: 'Barang Nota Valid', varian: '', satuan: 'pcs', harga_jual: 10000, jumlah: 2, harga: 7000, stok_minimum: 1 },
      { nama: 'Barang Nota Minus', varian: '', satuan: 'pcs', harga_jual: 10000, jumlah: 2, harga: 7000, stok_minimum: -1 },
    ],
  })
  const templateSesudahMinus = (await kosong.from('template')).data
  const produksiSesudahMinus = (await kosong.from('produksi')).data
  cek('baris minimum minus membatalkan seluruh nota banyak tanpa sisa data',
    !!notaMinus.error && localStorage.getItem('namu-demo-v2') === sebelumNotaMinus
    && !templateSesudahMinus.some((t) => ['Barang Nota Valid', 'Barang Nota Minus'].includes(t.nama_barang))
    && !produksiSesudahMinus.some((p) => ['Barang Nota Valid', 'Barang Nota Minus'].includes(p.template_nama)),
    notaMinus.error?.message)
}

const kelompokTanpaBarang = await kosong.rpc('simpan_borongan_kelompok', {
  p_nama: 'Kelompok Tanpa Barang',
  p_anggota: [{ nama: 'Anggota Tanpa Barang', pemimpin: true }],
})
const mingguanTanpaBarang = kelompokTanpaBarang.data
  ? await kosong.rpc('simpan_borongan_kelompok_mingguan', {
      p_kelompok_id: kelompokTanpaBarang.data.id,
      p_mulai: '2026-11-01',
      p_selesai: '2026-11-30',
      p_total: 100000,
      p_anggota: [{ nama: 'Anggota Tanpa Barang', hari_masuk: 10 }],
    })
  : { error: kelompokTanpaBarang.error }
const mingguanTersimpan = (await kosong.from('borongan_kelompok_mingguan')).data
  .find((m) => String(m.kelompok_id) === String(kelompokTanpaBarang.data?.id))
cek('upah kelompok demo bisa disimpan tanpa barang produksi',
  !mingguanTanpaBarang.error
  && Array.isArray(mingguanTersimpan?.barang_items)
  && mingguanTersimpan.barang_items.length === 0,
  mingguanTanpaBarang.error?.message || `barang_items=${JSON.stringify(mingguanTersimpan?.barang_items)}`)

console.log(gagal.length ? `GAGAL: ${gagal.length} pemeriksaan tidak lolos` : 'SEMUA LULUS')
process.exit(gagal.length ? 1 : 0)
