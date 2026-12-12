import { useState } from 'react'
import { Boxes, Package, ShoppingBag } from 'lucide-react'
import type { Peran } from '../lib/izin'
import InputBahanBarang from './InputBahanBarang'
import InputBahanPacking from './InputBahanPacking'
import InputBarangJadi from './InputBarangJadi'

/**
 * Satu menu, tiga buku besar. Bahan barang habis saat produk dibuat, bahan packing habis
 * saat barang berangkat, dan barang jadi beli disimpan tanpa resep — dipisah supaya dus
 * tidak mungkin nyasar jadi komposisi produksi dan barang beli tidak tertukar dengan
 * hasil produksi sendiri.
 */
export default function DaftarBahan({ peran }: { peran: Peran }) {
  const [tab, setTab] = useState<'barang' | 'packing' | 'jadi'>('barang')

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <div className="segmen segmen-tab" role="group" aria-label="Bagian daftar bahan">
        <button type="button" onClick={() => setTab('barang')} aria-pressed={tab === 'barang'}>
          <Boxes size={15} /> Input Bahan Barang
        </button>
        <button type="button" onClick={() => setTab('packing')} aria-pressed={tab === 'packing'}>
          <Package size={15} /> Input Bahan Packing
        </button>
        <button type="button" onClick={() => setTab('jadi')} aria-pressed={tab === 'jadi'}>
          <ShoppingBag size={15} /> Input Barang Jadi
        </button>
      </div>

      {tab === 'barang' ? (
        <InputBahanBarang peran={peran} />
      ) : tab === 'packing' ? (
        <InputBahanPacking peran={peran} />
      ) : (
        <InputBarangJadi peran={peran} />
      )}
    </div>
  )
}
