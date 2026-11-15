import { Plus, X } from 'lucide-react'

// Ukuran potongan tambahan untuk bahan/packing yang dihitung per kemasan. Ukuran utama
// tetap diketik di kotak takaran; yang di sini cuma potongan-potongan lain (1 triplek bisa
// juga jadi 5 bagian). Dipakai bareng di Input Bahan Barang dan Input Bahan Packing.
export default function PotonganKemasan({
  daftar,
  setDaftar,
  satuan,
  sebutan,
  disabled,
}: {
  daftar: string[]
  setDaftar: (berikut: string[]) => void
  satuan: string
  sebutan: 'produk' | 'paket'
  disabled: boolean
}) {
  const ganti = (i: number, nilai: string) => {
    setDaftar(daftar.map((lama, j) => (j === i ? nilai : lama)))
  }
  const buang = (i: number) => {
    setDaftar(daftar.filter((_, j) => j !== i))
  }
  return (
    <div className="ruas flex flex-col gap-1.5 sm:col-span-4">
      <span className="label">Potongan lain (kalau ada)</span>
      {daftar.map((nilai, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="bantuan shrink-0">1 {satuan} untuk</span>
          <input
            value={nilai}
            onChange={(e) => ganti(i, e.target.value)}
            inputMode="decimal"
            placeholder="mis. 5"
            aria-label={`Ukuran potongan lain ke-${i + 1}`}
            className="isian angka text-right"
            disabled={disabled}
          />
          <span className="bantuan shrink-0">{sebutan}</span>
          <button
            type="button"
            onClick={() => buang(i)}
            disabled={disabled}
            title={`Hapus ukuran potongan ke-${i + 1}`}
            aria-label={`Hapus ukuran potongan ke-${i + 1}`}
            className="tautan-ikon"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => setDaftar([...daftar, ''])}
        disabled={disabled}
        className="tautan tautan-netral flex items-center gap-1 self-start"
      >
        <Plus size={13} />
        Tambah potongan lain
      </button>
      <p className="bantuan">
        Contoh: 1 lembar triplek bisa juga dipotong jadi 5 bagian untuk produk lain. Tulis
        ukuran-ukurannya di sini; nanti di menu Produksi tinggal pilih mau pakai yang mana.
      </p>
    </div>
  )
}
