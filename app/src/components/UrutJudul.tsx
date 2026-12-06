import { ArrowDown, ArrowUp } from 'lucide-react'

type Arah = 1 | -1

type Props = {
  label: string
  kunci: string
  urut: { kunci: string; arah: Arah }
  onKlik: (kunci: string) => void
}

// Judul kolom tabel yang bisa diklik. Klik pertama mengurutkan naik, klik lagi membalik arah.
// Ikon panah hanya tampil di kolom yang sedang aktif supaya deretan judul tetap tenang.
export default function UrutJudul({ label, kunci, urut, onKlik }: Props) {
  const sedang = urut.kunci === kunci
  return (
    <button
      type="button"
      onClick={() => onKlik(kunci)}
      title={sedang ? 'Klik untuk membalik urutan' : `Urutkan ${label.toLowerCase()}`}
      className={`urut-judul${sedang ? ' urut-judul-aktif' : ''}`}
    >
      {label}
      {sedang ? (urut.arah === 1 ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />) : null}
    </button>
  )
}

// Judul kolom No.: mengembalikan tabel ke urutan awalnya, bukan ikut diurutkan.
export function UrutNo({ onKlik }: { onKlik: () => void }) {
  return (
    <button type="button" onClick={onKlik} title="Kembali ke urutan awal" className="urut-judul">
      No.
    </button>
  )
}
