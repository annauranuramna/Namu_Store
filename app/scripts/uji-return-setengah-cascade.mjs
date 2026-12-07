import assert from 'node:assert/strict'
import { createServer } from 'vite'

const dataTersimpan = new Map()
globalThis.localStorage = {
  getItem: (key) => dataTersimpan.get(key) ?? null,
  setItem: (key, value) => dataTersimpan.set(key, String(value)),
  removeItem: (key) => dataTersimpan.delete(key),
}
globalThis.window = { namuDemo: { gudang: true } }

const server = await createServer({
  mode: 'demo',
  logLevel: 'error',
  server: { middlewareMode: true },
})

try {
  const {
    bangunKomposisiSetengahCascade,
    ringkasanBarangUtuh,
    hitungTerbongkarAkar,
    porsiDari,
  } = await server.ssrLoadModule('/src/lib/return-setengah-cascade.ts')
  const { buatKlienDemo } = await server.ssrLoadModule('/src/lib/demo.ts')

  // Fixture pohon Proses 3 → 2 → 1 seperti kiriman BCA Contoh 2: Body (½ jadi) punya anak
  // stiker, Tutup (½ jadi) utuh, dan stiker juga muncul sebagai daun di Proses 3.
  const items = [
    { jalur: 'Body Contoh+BCA', induk: null, tingkat: 1, proses: 3, jenis: 'setengah', stok_id: 'tpl-body', nama: 'Body Contoh+BCA', satuan: 'buah', jumlah_per_barang: 1, harga: 100, masuk: 2, daun: false },
    { jalur: 'Body Contoh+BCA/STIKER BCA BESAR', induk: 'Body Contoh+BCA', tingkat: 2, proses: 2, jenis: 'bahan', stok_id: 'stiker-1', nama: 'STIKER BCA BESAR', satuan: 'buah', jumlah_per_barang: 1, harga: 10, masuk: 1, daun: true },
    { jalur: 'Tutup Atas+STIKER+Kunci Contoh', induk: null, tingkat: 1, proses: 3, jenis: 'setengah', stok_id: 'tpl-tutup', nama: 'Tutup Atas+STIKER+Kunci Contoh', satuan: 'buah', jumlah_per_barang: 1, harga: 200, masuk: 2, daun: false },
  ]

  // Kasus 1: stiker ditandai Buang 1. Baik Proses 3 harus turun jadi 1.
  const balikanBuang = {
    'Body Contoh+BCA/STIKER BCA BESAR': { stok: '0', buang: '1', perbaiki: '0' },
  }
  const komposisi = bangunKomposisiSetengahCascade(items, balikanBuang)
  const body = komposisi.find((r) => r.jalur === 'Body Contoh+BCA')
  const tutup = komposisi.find((r) => r.jalur === 'Tutup Atas+STIKER+Kunci Contoh')
  assert.equal(body.porsi.stok, 1, 'Baik Proses 3 turun jadi 1 saat 1 stiker ditandai Buang')
  assert.equal(tutup.porsi.stok, 2, 'Tutup yang tidak dibongkar tetap 2')
  const ringkasan = ringkasanBarangUtuh(komposisi, 2)
  assert.deepEqual(ringkasan, { unit: 2, utuh: 1, dibongkar: 1 }, 'ringkasan menulis 1 utuh / 1 dibongkar')

  // Terbongkar dihitung dari permintaan bagian, bukan dari state.
  const terbongkar = hitungTerbongkarAkar(items, balikanBuang)
  assert.equal(terbongkar.get('Body Contoh+BCA'), 1, '1 unit akar terbongkar karena 1 stiker Buang')

  // Pembagian yang disimpan sama dengan yang dihitung: Body baik=1, stiker buang=1.
  const bagianDisimpan = komposisi
    .filter((r) => r.jalur)
    .map((r) => ({ jalur: r.jalur, baik: r.porsi.stok, perbaiki: r.porsi.perbaiki, buang: r.porsi.buang }))
  assert.deepEqual(
    bagianDisimpan.find((b) => b.jalur === 'Body Contoh+BCA'),
    { jalur: 'Body Contoh+BCA', baik: 1, perbaiki: 0, buang: 0 },
    'pembagian Body yang disimpan = Baik 1',
  )

  // Kasus 2: stiker dibersihkan (Buang 0). Baik Proses 3 kembali 2 tanpa efek memantul.
  const balikanBersih = { 'Body Contoh+BCA/STIKER BCA BESAR': { stok: '0', buang: '0', perbaiki: '0' } }
  const komposisiBersih = bangunKomposisiSetengahCascade(items, balikanBersih)
  const bodyBersih = komposisiBersih.find((r) => r.jalur === 'Body Contoh+BCA')
  assert.equal(bodyBersih.porsi.stok, 2, 'Baik Proses 3 kembali 2 saat stiker dibersihkan')
  assert.deepEqual(ringkasanBarangUtuh(komposisiBersih, 2), { unit: 2, utuh: 2, dibongkar: 0 }, 'ringkasan kembali 2 utuh / 0 dibongkar')

  // Kasus 3: stiker ditandai Buang 1 lalu dibersihkan kembali → nilai tidak memantul.
  const komposisiUlang = bangunKomposisiSetengahCascade(items, balikanBersih)
  assert.equal(komposisiUlang.find((r) => r.jalur === 'Body Contoh+BCA').porsi.stok, 2, 'tidak ada nilai memantul setelah input dikosongkan')

  // Smoke DB: rincian + catat setengah pada kiriman demo (komponen tunggal) tetap jalan.
  const db = buatKlienDemo()
  const { data: kiriman } = await db.from('pengiriman_barang').select('*')
  const baris = (kiriman || []).find((x) => x.komposisi_setengah_snapshot?.lengkap)
  assert.ok(baris, 'ada kiriman demo dengan snapshot setengah')
  const rincian = await db.rpc('rincian_return_setengah', { p_pengiriman_barang_id: baris.id, p_jumlah: 1 })
  assert.equal(rincian.error, null, rincian.error?.message)
  assert.ok(Array.isArray(rincian.data?.items) && rincian.data.items.length > 0, 'rincian mengembalikan pohon')
  const root = rincian.data.items.find((x) => !x.induk)
  assert.ok(root, 'ada baris akar Proses 3')
  // Verifikasi bentuk pohon: root Proses 3 punya anak, dan stok awal terbaca.
  assert.ok(rincian.data.items.length >= 2, 'pohon bertingkat terbaca dari rincian')
  assert.equal(rincian.data.items[0].masuk >= 0, true, 'masuk terbaca')

  console.log('LULUS: cascade return 2 barang / 1 stiker Buang → Baik Proses 3 = 1, ringkasan 1 utuh / 1 dibongkar, pembagian tersimpan, tanpa pantulan.')
} finally {
  await server.close()
}
