import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, Loader2, PackagePlus, Plus, Trash2, X } from 'lucide-react'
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

type BarisForm = {
  kunci: number
  cari: string | null
  pilihId: string
  bukaSaran: boolean
  sorot: number
  jumlah: string
  harga: string
}

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function kosongBaris(kunci: number): BarisForm {
  return { kunci, cari: null, pilihId: '', bukaSaran: false, sorot: 0, jumlah: '', harga: '' }
}

export default function TambahStok({ jenis, daftar, onTutup, onSelesai }: Props) {
  const [tanggal, setTanggal] = useState(hariIni())
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [baris, setBaris] = useState<BarisForm[]>(() => [kosongBaris(1)])
  const kunciBaris = useRef(1)
  const kotak = useRef<HTMLElement>(null)

  useEffect(() => {
    kotak.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  function ubahBaris(kunci: number, patch: Partial<BarisForm>) {
    setBaris((lama) => lama.map((b) => (b.kunci === kunci ? { ...b, ...patch } : b)))
  }

  function tambahBaris() {
    const kunci = ++kunciBaris.current
    setBaris((lama) => [...lama, kosongBaris(kunci)])
  }

  function hapusBaris(kunci: number) {
    setBaris((lama) => (lama.length > 1 ? lama.filter((b) => b.kunci !== kunci) : lama))
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const siap = baris
      .map((b) => {
        const pilih = daftar.find((x) => x.id === b.pilihId)
        const jml = b.jumlah.trim() ? numerik(b.jumlah) : NaN
        const hrg = b.harga.trim() ? numerik(b.harga) : 0
        return { baris: b, pilih, jml, hrg }
      })
      .filter(({ pilih, jml }) => Boolean(pilih) && jml > 0)
    if (!siap.length) {
      return setPesan({ nada: 'salah', teks: 'Pilih barang dan isi jumlahnya dulu.' })
    }
    for (const { jml, hrg } of siap) {
      if (Number.isNaN(jml) || !Number.isFinite(jml)) {
        return setPesan({ nada: 'salah', teks: 'Jumlah barang datang harus lebih dari nol.' })
      }
      if (Number.isNaN(hrg) || hrg < 0) {
        return setPesan({ nada: 'salah', teks: 'Harga beli harus angka dan tidak minus.' })
      }
    }
    if (!tanggal) return setPesan({ nada: 'salah', teks: 'Tanggal beli belum diisi.' })

    setSibuk(true)
    setPesan(null)
    let berhasil = 0
    try {
      for (const { pilih, jml, hrg } of siap) {
        if (!pilih) continue
        const rpcNama =
          jenis === 'bahan' ? 'tambah_stok_bahan' : jenis === 'packing' ? 'tambah_stok_packing' : 'tambah_stok_barang_jadi'
        const rpcArgs =
          jenis === 'jadi'
            ? { p_id: pilih.id, p_jumlah: jml, p_harga: hrg, p_tanggal: tanggal, p_catatan: '' }
            : { p_id: pilih.id, p_jumlah: jml, p_harga: hrg, p_tanggal: tanggal }
        const { error } = await supabase.rpc(rpcNama, rpcArgs)
        if (error) throw new Error(pesanGalat(error))
        berhasil += 1
      }
      setBaris([kosongBaris(++kunciBaris.current)])
      setPesan({ nada: 'ok', teks: `${berhasil} barang datang sudah dicatat.` })
      await onSelesai()
    } catch (e) {
      setPesan({ nada: 'salah', teks: `Stok gagal ditambah: ${String((e as { message?: string })?.message ?? e)}` })
    } finally {
      setSibuk(false)
    }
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

      <form className="flex flex-col gap-3.5" onSubmit={simpan}>
        <label className="ruas w-48 max-w-full">
          <span className="label">Tanggal beli</span>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            aria-label="Tanggal pembelian"
            className="isian"
          />
        </label>

        {baris.map((b, idx) => {
          const pilih = daftar.find((x) => x.id === b.pilihId)
          const kandidat =
            (b.cari ?? '').trim().length >= 2
              ? daftar.filter((x) => `${x.nama} ${x.kode}`.toLowerCase().includes((b.cari ?? '').trim().toLowerCase())).slice(0, 8)
              : []
          const teksCari = b.cari ?? (pilih ? `${pilih.nama} · ${pilih.kode}` : '')
          const saranTampil = b.bukaSaran && (b.cari ?? '').trim().length >= 2
          return (
            <fieldset key={b.kunci} className="grid gap-3.5 border-t border-[var(--garis)] pt-3.5 sm:grid-cols-12">
              <legend className="sr-only">Barang {idx + 1}</legend>
              <div className="flex items-center justify-between sm:col-span-12">
                <p className="label">Barang {idx + 1}</p>
                {baris.length > 1 && (
                  <button
                    type="button"
                    onClick={() => hapusBaris(b.kunci)}
                    disabled={sibuk}
                    className="tombol tombol-halus"
                    aria-label={`Hapus barang ${idx + 1}`}
                  >
                    <Trash2 size={14} />
                    Hapus
                  </button>
                )}
              </div>

              <div className="ruas relative sm:col-span-4">
                <span className="label">Cari barang</span>
                <input
                  value={teksCari}
                  onChange={(e) => ubahBaris(b.kunci, { cari: e.target.value, bukaSaran: true, sorot: 0, pilihId: '' })}
                  onBlur={() => ubahBaris(b.kunci, { bukaSaran: false, cari: null })}
                  onKeyDown={(e) => {
                    if (!saranTampil) return
                    if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      ubahBaris(b.kunci, { sorot: Math.min(b.sorot + 1, kandidat.length - 1) })
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault()
                      ubahBaris(b.kunci, { sorot: Math.max(b.sorot - 1, 0) })
                    } else if (e.key === 'Enter') {
                      e.preventDefault()
                      const row = kandidat[b.sorot]
                      if (row) {
                        ubahBaris(b.kunci, {
                          pilihId: row.id,
                          cari: null,
                          bukaSaran: false,
                          sorot: 0,
                          harga: row.harga ? angka(row.harga) : '',
                        })
                      }
                    } else if (e.key === 'Escape') {
                      ubahBaris(b.kunci, { bukaSaran: false })
                    }
                  }}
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
                          onClick={() =>
                            ubahBaris(b.kunci, {
                              pilihId: row.id,
                              cari: null,
                              bukaSaran: false,
                              sorot: 0,
                              harga: row.harga ? angka(row.harga) : '',
                            })
                          }
                          aria-label={`Pilih ${row.nama}`}
                          className={`flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-1.5 text-left ${
                            i === b.sorot ? 'bg-[color-mix(in_oklab,var(--color-masuk)_12%,white)]' : ''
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
                <span className="label">Jumlah datang</span>
                <input
                  value={b.jumlah}
                  onChange={(e) => ubahBaris(b.kunci, { jumlah: e.target.value })}
                  inputMode="decimal"
                  placeholder="Mis. 1000"
                  aria-label="Jumlah barang datang"
                  className="isian angka text-right"
                />
              </label>

              <label className="ruas sm:col-span-2">
                <span className="label">Harga beli per satuan (Rp)</span>
                <input
                  value={b.harga}
                  onChange={(e) => ubahBaris(b.kunci, { harga: e.target.value })}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label="Harga beli per satuan"
                  className="isian angka text-right"
                />
              </label>
            </fieldset>
          )
        })}

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:col-span-12">
          <button type="button" onClick={tambahBaris} disabled={sibuk} className="tombol tombol-halus">
            <Plus size={15} />
            Tambah baris
          </button>
          <div className="flex flex-wrap items-end gap-2.5">
            <button type="button" onClick={onTutup} disabled={sibuk} className="tombol tombol-halus">
              <X size={15} />
              Tutup
            </button>
            <button type="submit" disabled={sibuk} className="tombol tombol-utama">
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
