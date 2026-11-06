import { useState } from 'react'
import { Boxes, Package } from 'lucide-react'
import InputBahanBarang from './InputBahanBarang'
import InputBahanPacking from './InputBahanPacking'

/**
 * Satu menu, dua buku besar. Bahan barang habis saat produk dibuat, bahan packing habis
 * saat barang berangkat — dipisah supaya dus tidak mungkin nyasar jadi komposisi produksi.
 */
export default function DaftarBahan() {
  const [tab, setTab] = useState<'barang' | 'packing'>('barang')

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <div className="segmen" role="group" aria-label="Bagian daftar bahan">
        <button type="button" onClick={() => setTab('barang')} aria-pressed={tab === 'barang'}>
          <Boxes size={15} /> Input Bahan Barang
        </button>
        <button type="button" onClick={() => setTab('packing')} aria-pressed={tab === 'packing'}>
          <Package size={15} /> Input Bahan Packing
        </button>
      </div>

      {tab === 'barang' ? <InputBahanBarang /> : <InputBahanPacking />}
    </div>
  )
}
