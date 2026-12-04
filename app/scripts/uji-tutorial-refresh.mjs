import assert from 'node:assert/strict'
import fs from 'node:fs'
import { PANDUAN_24 } from '../src/lib/tutorial.ts'
import { TAB_IDS } from '../src/lib/tab.ts'
import { muatUlangDenganKonfirmasi } from '../src/lib/muat-ulang.ts'

assert.equal(PANDUAN_24.length, 24)
assert.deepEqual(
  PANDUAN_24.map(({ nomor }) => nomor),
  Array.from({ length: 24 }, (_, i) => i + 1),
)

for (const poin of PANDUAN_24) {
  assert.ok(poin.judul.trim(), `Poin ${poin.nomor} harus punya judul`)
  for (const langkah of poin.langkah) assert.ok(langkah.trim(), `Poin ${poin.nomor} punya langkah kosong`)
  if (poin.tujuan) {
    assert.ok(TAB_IDS.includes(poin.tujuan.tab), `Tujuan poin ${poin.nomor} harus mengarah ke menu yang ada`)
    assert.notEqual(poin.tujuan.tab, 'tutorial', `Poin ${poin.nomor} tidak boleh kembali ke Tutorial`)
  }
}

assert.equal(PANDUAN_24[22].status, 'Sebagian tersedia')
assert.equal(PANDUAN_24[23].status, 'Tersedia di kode/demo')
assert.ok(PANDUAN_24[23].langkah.some((langkah) => langkah.includes('Cetak laporan')))
assert.equal(PANDUAN_24[23].tujuan?.tab, 'laporan')
assert.deepEqual(TAB_IDS.slice(-6), [
  'absensi',
  'biaya-operasional',
  'laporan-beli',
  'keluar',
  'laporan',
  'tutorial',
])
assert.ok(PANDUAN_24[22].langkah.some((langkah) => langkah.includes('memasukkan beberapa nama')))
assert.ok(PANDUAN_24[22].langkah.some((langkah) => langkah.includes('Bulanan atau Borongan')))

const navigasi = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
assert.deepEqual(
  [...navigasi.matchAll(/\{ id: '([^']+)', label:/g)].map((cocok) => cocok[1]),
  [...TAB_IDS],
)

const panggilan = []
muatUlangDenganKonfirmasi(
  () => {
    panggilan.push('konfirmasi')
    return false
  },
  () => panggilan.push('muat ulang'),
)
assert.deepEqual(panggilan, ['konfirmasi'], 'Batal tidak boleh memuat ulang')

panggilan.length = 0
muatUlangDenganKonfirmasi(
  () => {
    panggilan.push('konfirmasi')
    return true
  },
  () => panggilan.push('muat ulang'),
)
assert.deepEqual(panggilan, ['konfirmasi', 'muat ulang'], 'Muat ulang hanya berjalan setelah disetujui')

console.log('Tutorial 24 poin dan konfirmasi refresh lulus.')
