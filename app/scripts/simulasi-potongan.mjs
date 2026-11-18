// Bundel demo.ts lalu simulasikan rantai produksi + return untuk menelusuri HPP.
import { build } from 'esbuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const folderApp = fileURLToPath(new URL('..', import.meta.url))
const keluar = path.join(folderApp, 'scripts', '.demo-emulator.cjs')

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
globalThis.document = undefined

import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { buatKlienDemo } = require(keluar)
const klien = buatKlienDemo()
const rpc = (nama, args) => klien.rpc(nama, args)
const jalankan = async (nama, args) => {
  const hasil = await rpc(nama, args)
  if (hasil.error) throw new Error(`${nama}: ${hasil.error.message}`)
  return hasil
}
const ambil = async (tabel) => (await klien.from(tabel)).data

const produksi = await ambil('produksi')
const prb = await ambil('produksi_bahan')
const prs = await ambil('produksi_setengah')

// Data contoh gudang sudah memakai sebagian triplek untuk produksi awal. Tambah lagi
// supaya dua rantai simulasi di bawah punya bahan cukup.
await jalankan('tambah_stok_bahan', { p_id: 'bhn-tp-01', p_jumlah: 30, p_harga: 42000 })

const ringkas = async (label) => {
  console.log(`--- ${label} ---`)
  const daftarProduksi = await ambil('produksi')
  const daftarPrb = await ambil('produksi_bahan')
  const daftarPrs = await ambil('produksi_setengah')
  for (const p of daftarProduksi) {
    const b = daftarPrb
      .filter((x) => String(x.produksi_id) === String(p.id))
      .map((x) => `${x.bahan_nama}:${x.terpakai}@${x.harga}=${x.biaya}`)
    const s = daftarPrs
      .filter((x) => String(x.produksi_id) === String(p.id))
      .map((x) => `${x.komponen_nama}:${x.terpakai}=${x.biaya}`)
    console.log(`${p.template_nama} ${p.jumlah} hpp=${p.hpp_buah} total=${p.hpp_total} bahan=[${b.join(' ')}] komp=[${s.join(' ')}]`)
  }
}

// 1. Rantai KUBAH.
await jalankan('catat_produksi', { p_template_id: 'tpl-4', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'kubah' })
await jalankan('catat_produksi', { p_template_id: 'tpl-8', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'kubah' })
await jalankan('catat_produksi', { p_template_id: 'tpl-13', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'kubah' })
await jalankan('catat_produksi', { p_template_id: 'tpl-2', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'kubah', p_harga_jual: 20000 })

// 2. Return 2 barang Ka'bah (kiriman Bu Rina yang sudah ada di data contoh), lalu hapus.
const kirim = await ambil('pengiriman_barang')
const rina = kirim.find((b) => String(b.template_id) === 'tpl-2' && String(b.pembeli) === 'Bu Rina')
console.log('kiriman rina:', rina && { id: rina.id, jumlah: rina.jumlah })
const hasilReturn = await jalankan('catat_return', {
  p_pengiriman_barang_id: rina.id,
  p_jumlah: 2,
  p_bagian: [
    { bahan_id: 'bhn-tp-01', jumlah: 0.4, tindakan: 'stok' },
    { bahan_id: 'bhn-lm-01', jumlah: 0.013, tindakan: 'stok' },
    { bahan_id: 'bhn-sk-01', jumlah: 4, tindakan: 'buang' },
    { bahan_id: 'bhn-bd-01', jumlah: 8, tindakan: 'perbaiki' },
  ],
  p_tanggal: '2026-11-17',
  p_catatan: 'return karena tutup pecah',
})
console.log('return tercatat rugi:', hasilReturn.data && hasilReturn.data.rugi)
await jalankan('hapus_return', { p_id: hasilReturn.data.id })
const bahan = await ambil('bahan')
const kayu = bahan.find((x) => x.kode === 'BHN-KYU-01')
console.log('stok kayu sebelum potongan-4:', kayu.kuantitas)
const ubah = klien.from('template_bahan').update({ per_kemasan: 4 }).eq('template_id', 'tpl-4').eq('bahan_id', 'bhn-tp-01')
const hasilUbah = await ubah
console.log('ubah per_kemasan:', JSON.stringify(hasilUbah && hasilUbah.data ? hasilUbah.data.map((x) => ({ id: x.id, per: x.per_kemasan })) : hasilUbah))

// 4. Rantai POTONGAN.
await jalankan('catat_produksi', { p_template_id: 'tpl-4', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'potongan' })
await jalankan('catat_produksi', { p_template_id: 'tpl-8', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'potongan' })
await jalankan('catat_produksi', { p_template_id: 'tpl-13', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'potongan' })
await jalankan('catat_produksi', { p_template_id: 'tpl-2', p_jumlah: 50, p_tanggal: '2026-11-17', p_catatan: 'potongan', p_harga_jual: 20000 })

await ringkas("akhir")
const kayuAkhir = (await ambil('bahan')).find((x) => x.kode === 'BHN-KYU-01')
console.log('stok kayu akhir:', kayuAkhir.kuantitas)
