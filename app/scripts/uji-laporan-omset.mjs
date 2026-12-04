import assert from 'node:assert/strict'
import { labelPeriodeOmset, pisahHppKirim } from '../src/lib/laporan-omset.ts'
import { tanggalTampil } from '../src/lib/format.ts'

const pembagian = pisahHppKirim({ jumlah: 2, hpp_buah: 100.25, hpp_total: 225 })
assert.deepEqual(pembagian, { barang: 200.5, packing: 24.5 })
assert.equal(pembagian.barang + pembagian.packing, 225, 'split harus sama dengan HPP total beku')

assert.deepEqual(
  pisahHppKirim({ jumlah: 3, hpp_buah: 100, hpp_total: 300 }),
  { barang: 300, packing: 0 },
  'packing boleh bernilai nol',
)
assert.equal(
  pisahHppKirim({ jumlah: 2, hpp_buah: 100, hpp_total: 199.99 }),
  null,
  'tolak total yang tidak cukup untuk HPP barang',
)
assert.equal(
  pisahHppKirim({ jumlah: 1, hpp_buah: 0, hpp_total: 25 }),
  null,
  'nol menandakan HPP barang tidak tercatat, bukan biaya produk yang diketahui',
)
assert.equal(pisahHppKirim({ jumlah: 1, hpp_buah: 100, hpp_total: null }), null)
assert.equal(pisahHppKirim({ jumlah: 0, hpp_buah: 100, hpp_total: 100 }), null)

assert.equal(
  labelPeriodeOmset('bulan', ['2026-11-01', '2026-11-30'], tanggalTampil),
  'Bulan ini (01/11/2026 s/d 30/11/2026)',
)
assert.equal(
  labelPeriodeOmset('sendiri', ['2026-10-01', '2026-10-31'], tanggalTampil),
  '01/10/2026 s/d 31/10/2026',
  'label cetak harus mengikuti rentang yang dipilih, bukan mengganti ke bulan ini',
)

console.log('LULUS: HPP barang dan packing terpisah, jumlahnya cocok dengan HPP beku, data tidak valid ditolak.')
