import { useMemo, useState } from 'react'

type Props = {
  nilai: string
  pilihan: string[]
  label: string
  placeholder: string
  disabled?: boolean
  onGanti: (nilai: string) => void
}

// Kotak Satuan yang menawarkan satuan yang sudah pernah dipakai begitu 1 huruf diketik.
// Mengetik bebas tetap boleh: satuan baru tidak wajib ada di daftar saran.
export default function SaranSatuan({ nilai, pilihan, label, placeholder, disabled, onGanti }: Props) {
  const [buka, setBuka] = useState(false)

  const kandidat = useMemo(() => {
    const k = nilai.trim().toLowerCase()
    if (!k) return []
    return pilihan.filter((s) => s.toLowerCase().startsWith(k) && s.toLowerCase() !== k).slice(0, 6)
  }, [pilihan, nilai])

  const tampil = buka && kandidat.length > 0

  return (
    <div className="ruas relative sm:col-span-4">
      <label className="label" htmlFor="satuan-saran">
        Satuan
      </label>
      <input
        id="satuan-saran"
        value={nilai}
        onChange={(e) => {
          onGanti(e.target.value)
          setBuka(true)
        }}
        onBlur={() => setBuka(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setBuka(false)
        }}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
        className="isian"
      />
      {tampil && (
        <div
          className="saran absolute left-0 right-0 top-full z-20 mt-1.5 flex flex-col gap-1 p-1.5"
          onMouseDown={(e) => e.preventDefault()}
        >
          {kandidat.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                onGanti(s)
                setBuka(false)
              }}
              aria-label={`Pakai satuan ${s}`}
              className="rounded-[8px] px-2.5 py-1.5 text-left font-semibold leading-snug"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
