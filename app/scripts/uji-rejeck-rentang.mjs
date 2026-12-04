import assert from 'node:assert/strict'
import { filterRejeckHistory } from '../src/lib/rejeck.ts'

const catatan = [
  { tanggal: '2026-11-01', bahan_nama: 'Baut kecil' },
  { tanggal: '2026-11-07', bahan_nama: 'Kabel' },
  { tanggal: '2026-11-08', bahan_nama: 'Baut besar' },
]

assert.deepEqual(
  filterRejeckHistory(catatan, '2026-11-01', '2026-11-07', ''),
  catatan.slice(0, 2),
  'tanggal awal dan akhir harus termasuk',
)
assert.deepEqual(filterRejeckHistory(catatan, '2026-11-04', '2026-11-06', ''), [])
assert.deepEqual(filterRejeckHistory(catatan, '2026-11-08', '2026-11-01', ''), [])
assert.deepEqual(filterRejeckHistory(catatan, '', '2026-11-07', ''), [])
assert.deepEqual(
  filterRejeckHistory(catatan, '2026-11-01', '2026-11-07', 'KABEL'),
  [catatan[1]],
  'pencarian tetap digabung dengan periode dan tidak peka huruf besar-kecil',
)

const setelahRefresh = [...catatan, { tanggal: '2026-11-05', bahan_nama: 'Kabel merah' }]
assert.deepEqual(
  filterRejeckHistory(setelahRefresh, '2026-11-01', '2026-11-07', 'kabel'),
  [catatan[1], setelahRefresh[3]],
  'hasil refresh mengikuti periode dan pencarian yang masih dipilih',
)

console.log('LULUS: batas inklusif, rentang kosong/tidak valid, pencarian, dan data setelah refresh.')
