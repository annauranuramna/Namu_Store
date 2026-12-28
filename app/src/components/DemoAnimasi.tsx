import { useEffect, useRef, useState } from 'react'

type Skenario = 'harian-supir' | 'campuran-borongan'

type Langkah = {
  target: string
  aksi: 'pindah' | 'klik' | 'ketik' | 'pilih' | 'tunggu' | 'toast'
  nilai?: string
  durasi?: number
}

const LANGKAH: Record<Skenario, Langkah[]> = {
  'harian-supir': [
    { target: 'judul', aksi: 'pindah', durasi: 600 },
    { target: 'jenis', aksi: 'pindah', durasi: 700 },
    { target: 'jenis', aksi: 'klik', durasi: 400 },
    { target: 'supir', aksi: 'pindah', durasi: 700 },
    { target: 'supir', aksi: 'klik', durasi: 500 },
    { target: 'uang-makan', aksi: 'pindah', durasi: 700 },
    { target: 'uang-makan', aksi: 'ketik', nilai: '20000', durasi: 900 },
    { target: 'simpan', aksi: 'pindah', durasi: 700 },
    { target: 'simpan', aksi: 'klik', durasi: 500 },
    { target: 'toast', aksi: 'toast', durasi: 1800 },
  ],
  'campuran-borongan': [
    { target: 'judul', aksi: 'pindah', durasi: 600 },
    { target: 'borongan', aksi: 'pindah', durasi: 700 },
    { target: 'borongan', aksi: 'klik', durasi: 500 },
    { target: 'barang', aksi: 'pindah', durasi: 700 },
    { target: 'barang', aksi: 'pilih', nilai: 'dus', durasi: 600 },
    { target: 'jumlah', aksi: 'pindah', durasi: 700 },
    { target: 'jumlah', aksi: 'ketik', nilai: '10', durasi: 700 },
    { target: 'simpan', aksi: 'pindah', durasi: 700 },
    { target: 'simpan', aksi: 'klik', durasi: 500 },
    { target: 'toast', aksi: 'toast', durasi: 1800 },
  ],
}

export default function DemoAnimasi({ skenario }: { skenario: Skenario }) {
  const wadahRef = useRef<HTMLDivElement>(null)
  const [kursor, setKursor] = useState({ x: 20, y: 20, klik: false })
  const [jenis, setJenis] = useState('harian')
  const [supir, setSupir] = useState(false)
  const [uangMakan, setUangMakan] = useState('')
  const [borongan, setBorongan] = useState(false)
  const [barang, setBarang] = useState('')
  const [jumlah, setJumlah] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [berjalan, setBerjalan] = useState(false)
  const [selesai, setSelesai] = useState(false)

  const reset = () => {
    setJenis('harian')
    setSupir(false)
    setUangMakan('')
    setBorongan(false)
    setBarang('')
    setJumlah('')
    setToast(null)
    setSelesai(false)
    setKursor({ x: 20, y: 20, klik: false })
  }

  const mulai = () => {
    reset()
    setBerjalan(true)
  }

  useEffect(() => {
    if (!berjalan) return
    const langkah = LANGKAH[skenario]
    let i = 0
    let timer: number | null = null
    let dibatalkan = false

    const jalankan = () => {
      if (dibatalkan || i >= langkah.length) {
        setBerjalan(false)
        if (!dibatalkan) setSelesai(true)
        return
      }
      const l = langkah[i]
      i++
      const el = wadahRef.current?.querySelector(`[data-demo="${l.target}"]`) as HTMLElement | null
      if (el) {
        const rect = el.getBoundingClientRect()
        const wadah = wadahRef.current!.getBoundingClientRect()
        setKursor((k) => ({ ...k, x: rect.left - wadah.left + rect.width / 2, y: rect.top - wadah.top + rect.height / 2 }))
      }
      timer = window.setTimeout(() => {
        if (dibatalkan) return
        if (l.aksi === 'klik') setKursor((k) => ({ ...k, klik: true }))
        if (l.aksi === 'ketik' && l.target === 'uang-makan') setUangMakan(l.nilai ?? '')
        if (l.aksi === 'ketik' && l.target === 'jumlah') setJumlah(l.nilai ?? '')
        if (l.aksi === 'pilih' && l.target === 'barang') setBarang(l.nilai ?? '')
        if (l.aksi === 'klik' && l.target === 'supir') setSupir((v) => !v)
        if (l.aksi === 'klik' && l.target === 'borongan') setBorongan((v) => !v)
        if (l.aksi === 'klik' && l.target === 'simpan') {
          // simulasi, tidak menyimpan
        }
        if (l.aksi === 'toast') setToast('Tersimpan (simulasi) — data tidak benar-benar disimpan')
        timer = window.setTimeout(() => {
          setKursor((k) => ({ ...k, klik: false }))
          jalankan()
        }, 120)
      }, l.durasi ?? 600)
    }

    jalankan()
    return () => {
      dibatalkan = true
      if (timer) window.clearTimeout(timer)
    }
  }, [berjalan, skenario])

  const judul =
    skenario === 'harian-supir'
      ? 'Demo: karyawan harian → supir/kernet'
      : 'Demo: karyawan campuran → borongan individu'

  return (
    <div className="kaca flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{judul}</h3>
        <div className="flex gap-2">
          <button type="button" className="tombol tombol-halus min-h-9" onClick={mulai} disabled={berjalan}>
            {berjalan ? 'Memutar…' : selesai ? 'Ulangi demo' : 'Putar demo'}
          </button>
          <button type="button" className="tombol min-h-9" onClick={reset} disabled={berjalan}>
            Reset
          </button>
        </div>
      </div>
      <p className="bantuan">
        Demo animasi ini hanya simulasi. Kursor bergerak sendiri dan seolah-olah menyimpan, tetapi data tidak benar-benar
        berubah.
      </p>

      <div ref={wadahRef} className="relative overflow-hidden rounded-[var(--radius-component)] border border-[var(--garis)] bg-[var(--kaca)] p-3">
        {/* kursor animasi */}
        <div
          className="pointer-events-none absolute z-20 transition-all duration-500 ease-out"
          style={{ left: kursor.x, top: kursor.y, transform: 'translate(-4px, -4px)' }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" className={kursor.klik ? 'scale-90' : 'scale-100'} style={{ transition: 'transform 120ms' }}>
            <path d="M2 2 L2 16 L6 12 L9 19 L11 18 L8 11 L15 11 Z" fill="#1f2937" stroke="#fff" strokeWidth="1" />
          </svg>
        </div>

        {skenario === 'harian-supir' ? (
          <div className="flex flex-col gap-2">
            <p data-demo="judul" className="text-sm font-semibold">
              Data karyawan — Joko Widodo (Harian)
            </p>
            <label className="ruas min-w-0">
              <span className="label">Cara dibayar</span>
              <select value={jenis} onChange={(e) => setJenis(e.target.value)} className="isian" disabled>
                <option value="harian">Harian</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input data-demo="supir" type="checkbox" checked={supir} onChange={(e) => setSupir(e.target.checked)} />
              Supir / kernet
            </label>
            <label className="ruas min-w-0">
              <span className="label">Uang makan (Rp)</span>
              <input data-demo="uang-makan" type="text" value={uangMakan} onChange={(e) => setUangMakan(e.target.value)} className="isian" />
            </label>
            <button data-demo="simpan" type="button" className="tombol min-h-9 self-start">
              Simpan
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p data-demo="judul" className="text-sm font-semibold">
              Absensi harian — Mega Puspita (Campuran)
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked disabled />
              Masuk
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input data-demo="borongan" type="checkbox" checked={borongan} onChange={(e) => setBorongan(e.target.checked)} />
              Borongan · hari ini borongan
            </label>
            <label className="ruas min-w-0">
              <span className="label">Barang borongan</span>
              <select data-demo="barang" value={barang} onChange={(e) => setBarang(e.target.value)} className="isian">
                <option value="">Tanpa barang dikerjakan</option>
                <option value="dus">Dus NHK (Rp.5000)</option>
              </select>
            </label>
            <label className="ruas min-w-0">
              <span className="label">Jumlah</span>
              <input data-demo="jumlah" type="text" value={jumlah} onChange={(e) => setJumlah(e.target.value)} className="isian" />
            </label>
            <button data-demo="simpan" type="button" className="tombol min-h-9 self-start">
              Simpan
            </button>
          </div>
        )}

        {toast && (
          <div className="absolute bottom-2 left-2 right-2 rounded-[var(--radius-component)] border border-[var(--garis)] bg-[var(--kaca)] px-3 py-2 text-sm font-semibold shadow">
            {toast}
          </div>
        )}
      </div>
    </div>
  )
}
