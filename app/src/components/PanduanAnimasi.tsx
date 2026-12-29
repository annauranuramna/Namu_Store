import { useEffect, useRef, useState } from 'react'

type Skenario = 'harian-supir' | 'campuran-borongan'

type Langkah = {
  teks: string
  target: string
  aksi?: 'klik' | 'ketik' | 'pilih'
  nilai?: string
  tunggu?: number
}

const LANGKAH: Record<Skenario, Langkah[]> = {
  'harian-supir': [
    {
      teks: 'Aplikasi membuka menu Absensi Karyawan sendiri lewat menu di kiri.',
      target: '[data-nav="absensi"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Pegawai harian ada di sini. Centang Supir / kernet untuk mengubahnya menjadi supir.',
      target: '[data-panduan="supir"]',
      aksi: 'klik',
      tunggu: 700,
    },
    {
      teks: 'Isi uang makan untuk hari dia bertugas sebagai supir.',
      target: '[data-panduan="uang-makan"]',
      aksi: 'ketik',
      nilai: '20000',
      tunggu: 900,
    },
    {
      teks: 'Tekan Simpan. Data contoh tidak benar-benar disimpan.',
      target: '[data-panduan="simpan"]',
      aksi: 'klik',
      tunggu: 1800,
    },
    {
      teks: 'Kembali ke halaman Tutorial.',
      target: '[data-nav="tutorial"]',
      aksi: 'klik',
      tunggu: 500,
    },
  ],
  'campuran-borongan': [
    {
      teks: 'Aplikasi membuka menu Absensi Karyawan sendiri lewat menu di kiri.',
      target: '[data-nav="absensi"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Untuk pegawai campuran, centang Borongan pada hari borongan.',
      target: '[data-panduan="borongan"]',
      aksi: 'klik',
      tunggu: 700,
    },
    {
      teks: 'Pilih barang borongan yang dikerjakan.',
      target: '[data-panduan="barang"]',
      aksi: 'pilih',
      nilai: 'dus',
      tunggu: 700,
    },
    {
      teks: 'Isi jumlah barang yang dikerjakan.',
      target: '[data-panduan="jumlah"]',
      aksi: 'ketik',
      nilai: '10',
      tunggu: 900,
    },
    {
      teks: 'Tekan Simpan. Data contoh tidak benar-benar disimpan.',
      target: '[data-panduan="simpan"]',
      aksi: 'klik',
      tunggu: 1800,
    },
    {
      teks: 'Kembali ke halaman Tutorial.',
      target: '[data-nav="tutorial"]',
      aksi: 'klik',
      tunggu: 500,
    },
  ],
}

const jeda = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

function terlihat(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

function cari(selector: string): HTMLElement | null {
  const semua = Array.from(document.querySelectorAll<HTMLElement>(selector))
  return semua.find(terlihat) ?? semua[0] ?? null
}

function setNilaiInput(el: HTMLInputElement | HTMLSelectElement, nilai: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, nilai)
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

export default function PanduanAnimasi({
  skenario,
  onSelesai,
}: {
  skenario: Skenario
  onSelesai?: () => void
}) {
  const selesaiRef = useRef(onSelesai)
  selesaiRef.current = onSelesai
  const [kursor, setKursor] = useState({ x: 24, y: 24, klik: false, tampil: false })
  const [teks, setTeks] = useState('')
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    let batal = false
    const langkah = LANGKAH[skenario]

    const jalankan = async () => {
      await jeda(300)
      for (const l of langkah) {
        if (batal) return
        let el: HTMLElement | null = null
        for (let i = 0; i < 40; i++) {
          el = cari(l.target)
          if (el && terlihat(el)) break
          if (batal) return
          await jeda(100)
        }
        if (batal) return
        setTeks(l.teks)
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' })
          await jeda(250)
          if (batal) return
          const r = el.getBoundingClientRect()
          setKursor({ x: r.left + r.width / 2, y: r.top + r.height / 2, klik: false, tampil: true })
        }
        await jeda(650)
        if (batal) return
        if (el && l.aksi === 'klik') {
          setKursor((k) => ({ ...k, klik: true }))
          await jeda(150)
          if (batal) return
          el.click()
          setKursor((k) => ({ ...k, klik: false }))
        }
        if (el && l.aksi === 'pilih') {
          setKursor((k) => ({ ...k, klik: true }))
          await jeda(150)
          setNilaiInput(el as HTMLSelectElement, l.nilai ?? '')
          setKursor((k) => ({ ...k, klik: false }))
        }
        if (el && l.aksi === 'ketik') {
          setKursor((k) => ({ ...k, klik: true }))
          await jeda(120)
          setKursor((k) => ({ ...k, klik: false }))
          ;(el as HTMLInputElement).focus()
          const nilai = l.nilai ?? ''
          let bagian = ''
          for (const huruf of nilai) {
            bagian += huruf
            setNilaiInput(el as HTMLInputElement, bagian)
            await jeda(90)
            if (batal) return
          }
        }
        if (l.target === '[data-panduan="simpan"]') {
          await jeda(400)
          if (batal) return
          setToast('Tersimpan (simulasi). Data tidak benar-benar disimpan')
        }
        await jeda(l.tunggu ?? 600)
      }
      if (batal) return
      selesaiRef.current?.()
    }

    void jalankan()
    return () => {
      batal = true
    }
  }, [skenario])

  return (
    <div className="pointer-events-none fixed inset-0 z-[10000]">
      {kursor.tampil && (
        <div
          className="absolute transition-all duration-500 ease-out"
          style={{ left: kursor.x, top: kursor.y, transform: 'translate(-4px, -4px)' }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 20 20"
            className={kursor.klik ? 'scale-90' : 'scale-100'}
            style={{ transition: 'transform 120ms' }}
          >
            <path d="M2 2 L2 16 L6 12 L9 19 L11 18 L8 11 L15 11 Z" fill="#ec4899" stroke="#fff" strokeWidth="1.5" />
          </svg>
        </div>
      )}

      <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-[var(--radius-component)] border border-[var(--garis)] bg-[var(--kaca)] px-3 py-1.5 text-xs font-semibold shadow">
        <span>Panduan berjalan: data tidak disimpan</span>
        <button
          type="button"
          className="tombol tombol-halus pointer-events-auto min-h-7 text-xs"
          onClick={() => onSelesai?.()}
        >
          Tutup
        </button>
      </div>

      {teks && (
        <div className="absolute bottom-4 left-1/2 w-[min(92vw,420px)] -translate-x-1/2 rounded-[var(--radius-component)] border border-[var(--garis)] bg-[var(--kaca)] px-4 py-3 text-sm font-semibold shadow-lg">
          {teks}
        </div>
      )}

      {toast && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-[var(--radius-component)] border border-[var(--garis)] bg-[var(--kaca)] px-4 py-2 text-sm font-semibold shadow">
          {toast}
        </div>
      )}
    </div>
  )
}
