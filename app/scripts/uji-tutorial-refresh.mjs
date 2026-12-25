import assert from 'node:assert/strict'
import fs from 'node:fs'
import { PANDUAN } from '../src/lib/tutorial.ts'
import { TAB_IDS } from '../src/lib/tab.ts'
import { muatUlangDenganKonfirmasi } from '../src/lib/muat-ulang.ts'

assert.ok(PANDUAN.length >= 25, 'Tutorial minimal 25 poin')
assert.deepEqual(
  PANDUAN.map(({ nomor }) => nomor),
  Array.from({ length: PANDUAN.length }, (_, i) => i + 1),
)

for (const poin of PANDUAN) {
  assert.ok(poin.judul.trim(), `Poin ${poin.nomor} harus punya judul`)
  for (const langkah of poin.langkah) assert.ok(langkah.trim(), `Poin ${poin.nomor} punya langkah kosong`)
  assert.ok(poin.efek.length > 0, `Poin ${poin.nomor} harus punya efek`)
  for (const efek of poin.efek) assert.ok(efek.trim(), `Poin ${poin.nomor} punya efek kosong`)
  if (poin.tujuan) {
    assert.ok(TAB_IDS.includes(poin.tujuan.tab), `Tujuan poin ${poin.nomor} harus mengarah ke menu yang ada`)
    assert.notEqual(poin.tujuan.tab, 'tutorial', `Poin ${poin.nomor} tidak boleh kembali ke Tutorial`)
  }
}

assert.equal(PANDUAN[22].status, 'Sebagian tersedia')
assert.equal(PANDUAN[23].status, 'Tersedia di kode/demo')
assert.ok(PANDUAN[23].langkah.some((langkah) => langkah.includes('Cetak laporan')))
assert.equal(PANDUAN[23].tujuan?.tab, 'laporan')
assert.deepEqual(TAB_IDS.slice(-7), [
  'absensi',
  'biaya-operasional',
  'rekap-gaji',
  'laporan-beli',
  'keluar',
  'laporan',
  'tutorial',
])
assert.ok(PANDUAN[22].langkah.some((langkah) => langkah.includes('memasukkan beberapa nama')))
assert.ok(PANDUAN[22].langkah.some((langkah) => langkah.includes('Bulanan, Borongan, Harian, atau Campuran')))
assert.ok(PANDUAN[24].langkah.some((langkah) => langkah.includes('Tambah barang')))
assert.ok(PANDUAN[24].langkah.some((langkah) => langkah.includes('Borongan kelompok')))
assert.ok(PANDUAN[24].langkah.some((langkah) => langkah.includes('Simpan upah kelompok')))
assert.ok(PANDUAN[24].langkah.some((langkah) => langkah.includes('Bulan gajian')))
assert.ok(PANDUAN[24].langkah.some((langkah) => langkah.includes('otomatis tercatat di menu Biaya Operasional')))
assert.ok(PANDUAN[26].efek.some((efek) => efek.includes('dana bonus bulanan')))

const navigasi = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const menuUtama = navigasi.slice(navigasi.indexOf('const TAB:'), navigasi.indexOf('const TAB_HP'))
assert.ok(menuUtama, 'daftar menu utama harus ditemukan di App.tsx')
assert.deepEqual(
  [...menuUtama.matchAll(/\{ id: '([^']+)', label:/g)].map((cocok) => cocok[1]),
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

console.log('Tutorial dan konfirmasi refresh lulus.')
