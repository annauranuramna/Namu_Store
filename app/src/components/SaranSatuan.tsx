import { useMemo } from 'react'
import { SATUAN_STANDAR } from '../lib/satuan'

type Props = {
  nilai: string
  pilihan: string[]
  label: string
  disabled?: boolean
  onGanti: (nilai: string) => void
}

export default function SaranSatuan({ nilai, pilihan, label, disabled, onGanti }: Props) {
  const opsi = useMemo(() => {
    const hasil: string[] = [...SATUAN_STANDAR]
    for (const s of pilihan) {
      const bersih = s.trim()
      if (bersih && !hasil.some((o) => o.toLowerCase() === bersih.toLowerCase())) hasil.push(bersih)
    }
    const bersih = nilai.trim()
    if (bersih && !hasil.some((o) => o.toLowerCase() === bersih.toLowerCase())) hasil.push(bersih)
    return hasil
  }, [pilihan, nilai])

  const terpilih = opsi.find((o) => o.toLowerCase() === nilai.trim().toLowerCase()) ?? ''

  return (
    <div className="ruas sm:col-span-4">
      <label className="label" htmlFor="satuan-saran">
        Satuan
      </label>
      <select
        id="satuan-saran"
        value={terpilih}
        onChange={(e) => onGanti(e.target.value)}
        aria-label={label}
        disabled={disabled}
        className="isian"
      >
        <option value="">Pilih satuan…</option>
        {opsi.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <p className="bantuan">Ketik 2 huruf untuk memilih, mis. le = Lembar.</p>
    </div>
  )
}