import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, Loader2, PackagePlus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, numerik, pesanGalat } from '../lib/format'

export type BarisStok = {
  id: string
  nama: string
  kode: string
  satuan: string
  harga: number
  kuantitas: number
}

type Props = {
  jenis: 'bahan' | 'packing' | 'jadi'
  daftar: BarisStok[]
  onTutup: () => void
  onSelesai: () => Promise<unknown> | unknown
}

type Pesan = { nada: 'ok' | 'salah'; teks: string }

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export default function TambahStok({ jenis, daftar, onTutup, onSelesai }: Props) {
  const [cari, setCari] = useState<string | null>(null)
  const [pilihId, setPilihId] = useState('')
  const [bukaSaran, setBukaSaran] = useState(false)
  const [sorot, setSorot] = useState(0)
  const [jumlah, setJumlah] = useState('')
  const [harga, setHarga] = useState('')
  const [tanggal, setTanggal] = useState(hariIni())
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const kotak = useRef<HTMLElement>(null)
  const kolomCari = useRef<HTMLInputElement>(null)

  useEffect(() => {
    kotak.current?.scrollIntoView({ block: 'nearest' })
    window.setTimeout(() => kolomCari.current?.focus(), 50)
  }, [])

  const pilih = daftar.find((x) => x.id === pilihId)

  const kandidat = useMemo(() => {
    const k = (cari ?? '').trim().toLowerCase()
    if (k.length < 2) return []
    return daftar.filter((x) => `${x.nama} ${x.kode}`.toLowerCase().includes(k)).slice(0, 8)
  }, [daftar, cari])

  const teksCari = cari ?? (pilih ? `${pilih.nama} · ${pilih.kode}` : '')
  const saranTampil = bukaSaran && (cari ?? '').trim().length >= 2

  function ambil(row: BarisStok) {
    setPilihId(row.id)
    setCari(null)
    setBukaSaran(false)
    setSorot(0)
    setHarga(row.harga ? angka(row.harga) : '')
    setPesan(null)
  }

  function tombolCari(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!saranTampil) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSorot((s) => Math.min(s + 1, kandidat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSorot((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (kandidat[sorot]) ambil(kandidat[sorot])
    } else if (e.key === 'Escape') {
      setBukaSaran(false)
    }
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (!pilih) return setPesan({ nada: 'salah', teks: 'Cari dan pilih barangnya dulu.' })
    const jml = jumlah.trim() ? numerik(jumlah) : NaN
    const hrg = harga.trim() ? numerik(harga) : 0
    if (!(jml > 0)) return setPesan({ nada: 'salah', teks: 'Jumlah barang datang harus lebih dari nol.' })
    if (Number.isNaN(hrg) || hrg < 0) {
      return setPesan({ nada: 'salah', teks: 'Harga beli harus angka dan tidak minus.' })
    }
    if (!tanggal) return setPesan({ nada: 'salah', teks: 'Tanggal beli belum diisi.' })

    setSibuk(true)
    setPesan(null)
    const rpcNama =
      jenis === 'bahan'
        ? 'tambah_stok_bahan'
        : jenis === 'packing'
          ? 'tambah_stok_packing'
          : 'tambah_stok_barang_jadi'
    const rpcArgs =
      jenis === 'jadi'
        ? { p_id: pilih.id, p_jumlah: jml, p_harga: hrg, p_tanggal: tanggal, p_catatan: '' }
        : { p_id: pilih.id, p_jumlah: jml, p_harga: hrg, p_tanggal: tanggal }
    const { data, error } = await supabase.rpc(rpcNama, rpcArgs)
    setSibuk(false)
    if (error) {
      return setPesan({ nada: 'salah', teks: `Stok gagal ditambah: ${pesanGalat(error)}` })
    }

    const hasil = (data ?? {}) as Record<string, unknown>
    const baru = Number(hasil.kuantitas ?? pilih.kuantitas + jml)
    const satuan = pilih.satuan ? ` ${pilih.satuan}` : ''
    setJumlah('')
    setHarga(hrg ? angka(hrg) : '')
    setPesan({
      nada: 'ok',
      teks:
        `${pilih.nama}: ${angka(pilih.kuantitas)} → ${angka(baru)}${satuan}. ` +
        (pilih.kuantitas > 0
          ? `${angka(jml)}${satuan} yang datang dicatat Rp ${angka(hrg)}; stok lama tetap Rp ${angka(pilih.harga)} sampai habis.`
          : `${angka(jml)}${satuan} masuk dengan harga Rp ${angka(hrg)} per satuan.`),
    })
    await onSelesai()
  }

  return (
    <section ref={kotak} className="kaca flex flex-col gap-4 p-4 sm:p-5">
      <div className="bagian-kepala">
        <div className="flex items-start gap-2.5">
          <span className="ikon-petak" aria-hidden>
            <PackagePlus size={15} />
          </span>
          <div>
            <h2 className="bagian-judul">Barang datang</h2>
            <p className="bagian-sub">
              Cari barangnya dulu, lalu tulis jumlah yang datang dan harga belinya. Tanggal beli boleh
              disesuaikan kalau inputnya telat. Barang datang dicatat sebagai lapisan baru, jadi stok
              lama tidak ikut berubah harganya.
            </p>
          </div>
        </div>
        <span className="chip chip-kaca">Form di atas ditutup sementara</span>
      </div>

      <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
        <div className="ruas relative sm:col-span-4">
          <span className="label">Cari barang</span>
          <input
            ref={kolomCari}
            value={teksCari}
            onChange={(e) => {
              setCari(e.target.value)
              setBukaSaran(true)
              setSorot(0)
              setPilihId('')
            }}
            onBlur={() => {
              setBukaSaran(false)
              setCari(null)
            }}
            onKeyDown={tombolCari}
            autoComplete="off"
            spellCheck={false}
            placeholder="Ketik 2 huruf nama atau kode"
            aria-label="Cari barang yang datang"
            className="isian"
          />
          {saranTampil && (
            <div
              className="saran absolute left-0 right-0 top-full z-20 mt-1.5 flex flex-col gap-1 p-1.5"
              onMouseDown={(e) => e.preventDefault()}
            >
              {kandidat.length === 0 ? (
                <p className="bantuan px-2 py-1">Tidak ada barang dengan nama atau kode itu.</p>
              ) : (
                kandidat.map((row, i) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => ambil(row)}
                    aria-label={`Pilih ${row.nama}`}
                    className={`flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-1.5 text-left ${
                      i === sorot ? 'bg-[color-mix(in_oklab,var(--color-masuk)_12%,white)]' : ''
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold leading-snug">{row.nama}</span>
                      <span className="mono block text-[0.7rem] text-[var(--tinta-lembut)]">{row.kode}</span>
                    </span>
                    <span className="angka shrink-0 text-right text-[0.72rem] text-[var(--tinta-samar)]">
                      stok {angka(row.kuantitas)} {row.satuan}
                      <span className="block">Rp {angka(row.harga)}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="ruas sm:col-span-2">
          <span className="label">Stok sekarang</span>
          <p className="isian-tetap angka text-right" aria-live="polite">
            {pilih ? `${angka(pilih.kuantitas)}${pilih.satuan ? ` ${pilih.satuan}` : ''}` : '—'}
          </p>
        </div>

        <label className="ruas sm:col-span-2">
          <span className="label">Tanggal beli</span>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            aria-label="Tanggal pembelian"
            className="isian"
          />
        </label>

        <label className="ruas sm:col-span-2">
          <span className="label">Jumlah datang</span>
          <input
            value={jumlah}
            onChange={(e) => setJumlah(e.target.value)}
            inputMode="decimal"
            placeholder="Mis. 1000"
            aria-label="Jumlah barang datang"
            className="isian angka text-right"
          />
        </label>

        <label className="ruas sm:col-span-2">
          <span className="label">Harga beli per satuan (Rp)</span>
          <input
            value={harga}
            onChange={(e) => setHarga(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            aria-label="Harga beli per satuan"
            className="isian angka text-right"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:col-span-12">
          <p className="bantuan max-w-xl">
            Harga ditulis per {pilih?.satuan || 'satuan'}, bukan total. Yang paling lama dipakai lebih dulu
            saat produksi, jadi harga beli lama dan baru tidak dicampur.
          </p>
          <div className="flex flex-wrap items-end gap-2.5">
            <button type="button" onClick={onTutup} disabled={sibuk} className="tombol tombol-halus">
              <X size={15} />
              Tutup
            </button>
            <button type="submit" disabled={sibuk || !pilih} className="tombol tombol-utama">
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk ? 'Menyimpan…' : 'Tambah stok'}
            </button>
          </div>
        </div>
      </form>

      {pesan && (
        <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
          {pesan.nada === 'ok' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          ) : (
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
          )}
          {pesan.teks}
        </p>
      )}
    </section>
  )
}
