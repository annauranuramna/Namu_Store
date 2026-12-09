import { useEffect, useState } from 'react'
import type { InputHTMLAttributes } from 'react'
import { angka } from '../lib/format'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  nilai: string
  onNilai: (nilai: string) => void
}

// Ubah nilai dari form ("100000", "100.000", "1.500,5", "1500000.00") menjadi
// teks ketikan: digit dan satu koma desimal. Titik selalu dibaca sebagai pemisah ribuan.
function keTeks(nilai: string): string {
  const teks = String(nilai ?? '').replace(/^Rp\.?/i, '').replace(/\s/g, '')
  if (!teks) return ''
  if (teks.includes(',')) {
    const [depan, ...belakang] = teks.replace(/\./g, '').split(',')
    const sisa = belakang.join('').slice(0, 3)
    // "1.000,000" atau "1000,000": tiga nol setelah koma bukan desimal yang masuk akal,
    // jadi komanya pemisah ribuan dan nilainya 1.000.000.
    if (sisa.length === 3 && !/[1-9]/.test(sisa)) return `${depan}${sisa}`
    return `${depan},${sisa}`
  }
  const titik = teks.match(/\./g)?.length ?? 0
  if (titik === 1) {
    const [depan, belakang] = teks.split('.')
    // "1.000" dan "12.345" bentuk tampilan: kelompok pertama paling banyak tiga angka.
    if (belakang.length === 3 && depan.length <= 3) return `${depan}${belakang}`
    // Selain itu titik adalah desimal dari penyimpanan, mis. "1000000.000" berarti 1.000.000.
    if (belakang) {
      const sisa = belakang.replace(/0+$/, '')
      return sisa ? `${depan},${sisa}` : depan
    }
  }
  return teks.replace(/\./g, '')
}

// Yang dikirim ke form selalu angka biasa dengan titik desimal.
function keNilai(teks: string): string {
  return teks.replace(',', '.')
}

function tampil(teks: string): string {
  if (!teks) return ''
  const [depan, ...belakang] = teks.split(',')
  const bulat = depan ? angka(Number(depan)) : '0'
  return `Rp.${bulat}${belakang.length ? `,${belakang.join('')}` : ''}`
}

// Isi kolom uang tampil sebagai "Rp.100.000". Ketikan disimpan terpisah dari tampilan,
// jadi menambah angka setelah titik ribuan tidak dibaca sebagai desimal.
export default function RupiahInput({ nilai, onNilai, className = '', placeholder = 'Rp.0', ...rest }: Props) {
  const [teks, setTeks] = useState(() => keTeks(nilai))

  useEffect(() => {
    const dariLuar = keTeks(nilai)
    setTeks((lama) => (keTeks(keNilai(lama)) === dariLuar ? lama : dariLuar))
  }, [nilai])

  function ubah(e: React.ChangeEvent<HTMLInputElement>) {
    let mentah = e.target.value.replace(/^Rp\.?/i, '').replace(/[^\d,]/g, '')
    const koma = mentah.indexOf(',')
    if (koma >= 0) {
      const depan = mentah.slice(0, koma).replace(/,/g, '')
      const belakang = mentah.slice(koma + 1).replace(/,/g, '').slice(0, 3)
      // Koma diikuti tepat tiga nol dibaca sebagai pemisah ribuan, bukan desimal.
      mentah = belakang.length === 3 && !/[1-9]/.test(belakang) ? `${depan}${belakang}` : `${depan},${belakang}`
    }
    setTeks(mentah)
    onNilai(keNilai(mentah))
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={tampil(teks)}
      placeholder={placeholder}
      onChange={ubah}
      className={`isian angka text-right ${className}`.trim()}
    />
  )
}
