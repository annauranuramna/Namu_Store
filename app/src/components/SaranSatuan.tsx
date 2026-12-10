import { useMemo, useRef, useState } from 'react'
import { SATUAN_STANDAR } from '../lib/satuan'

type Props = {
  nilai: string
  pilihan: string[]
  label: string
  disabled?: boolean
  onGanti: (nilai: string) => void
}

export default function SaranSatuan({ nilai, pilihan, label, disabled, onGanti }: Props) {
  const [terbuka, setTerbuka] = useState(false)
  const [ketik, setKetik] = useState('')
  const [sorot, setSorot] = useState(0)
  const blurTimer = useRef<number | null>(null)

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

  const kandidat = useMemo(() => {
    const q = ketik.trim().toLowerCase()
    if (!q) return opsi
    return opsi.filter((s) => s.toLowerCase().includes(q))
  }, [opsi, ketik])

  const tampil = terbuka && !disabled

  const pilih = (s: string) => {
    onGanti(s)
    setKetik('')
    setTerbuka(false)
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!tampil) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSorot((v) => Math.min(v + 1, kandidat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSorot((v) => Math.max(v - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const row = kandidat[sorot]
      if (row) pilih(row)
    } else if (e.key === 'Escape') {
      setTerbuka(false)
      setKetik('')
    }
  }

  return (
    <div className="ruas relative sm:col-span-4">
      <span className="label">Satuan</span>
      <input
        value={terbuka ? ketik : nilai}
        onChange={(e) => {
          setKetik(e.target.value)
          setTerbuka(true)
          setSorot(0)
        }}
        onFocus={() => {
          setTerbuka(true)
          setKetik('')
          setSorot(0)
        }}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setTerbuka(false), 120)
        }}
        onKeyDown={onKey}
        placeholder="Pilih satuan…"
        aria-label={label}
        disabled={disabled}
        className="isian"
        autoComplete="off"
        spellCheck={false}
      />
      {tampil && (
        <div
          className="saran absolute left-0 right-0 top-full z-20 mt-1.5 flex max-h-48 flex-col gap-0.5 overflow-y-auto p-1"
          onMouseDown={(e) => e.preventDefault()}
        >
          {kandidat.length === 0 ? (
            <p className="bantuan px-2 py-1">Tidak ada satuan yang cocok.</p>
          ) : (
            kandidat.map((s, i) => (
              <button
                type="button"
                key={s}
                onClick={() => pilih(s)}
                className="rounded-md px-2 py-1 text-left text-sm hover:bg-[rgba(255,255,255,0.6)]"
                style={i === sorot ? { background: 'color-mix(in oklab, var(--color-masuk) 10%, white)' } : undefined}
              >
                {s}
              </button>
            ))
          )}
        </div>
      )}
      <p className="bantuan">Ketik untuk mencari, mis. le = Lembar.</p>
    </div>
  )
}