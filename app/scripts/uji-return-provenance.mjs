import assert from 'node:assert/strict'
import { bahanReturnDidukung, hasilReturnAwal } from '../src/lib/return-provenance.ts'

assert.equal(bahanReturnDidukung('jadi'), false)
assert.equal(hasilReturnAwal('jadi'), 'barang_jadi')
assert.equal(bahanReturnDidukung('setengah'), true)
assert.equal(bahanReturnDidukung('setengah2'), true)
assert.equal(bahanReturnDidukung('setengah3'), true)
assert.equal(bahanReturnDidukung(undefined), false)
assert.equal(hasilReturnAwal(undefined), 'barang_jadi')

console.log('LULUS: return barang jadi tanpa provenance diarahkan ke stok utuh; mode bahan hanya untuk jenis setengah.')
