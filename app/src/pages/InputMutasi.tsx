import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Layers,
  Loader2,
  Search,
  Undo2,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, jam } from '../lib/format'

type Jenis = 'masuk' | 'keluar' | 'pindah'
type Barang = { id: string; kode_sku: string; nama: string; satuan: string; jenis: string }
type Tier = { satuan: string; rasio: number }
type Riwayat = {
  id: string
  jenis: Jenis
  jumlah: number
  satuan_pakai: string | null
  rasio_pakai: number | null
  dibuat_pada: string
  pembuat_id: string
  nama: string
  satuan: string
  dari: string
  ke: string
}

const LABEL: Record<Jenis, string> = { masuk: 'Masuk', keluar: 'Keluar', pindah: 'Pindah rak' }
const WARNA: Record<Jenis, string> = {
  masuk: 'text-[var(--color-masuk)]',
  keluar: 'text-[var(--color-keluar)]',
  pindah: 'text-[var(--color-pindah)]',
}
const JENIS: { id: Jenis; ikon: LucideIcon }[] = [
  { id: 'masuk', ikon: ArrowDownToLine },
  { id: 'keluar', ikon: ArrowUpFromLine },
  { id: 'pindah', ikon: ArrowLeftRight },
]

function IkonJenis({ jenis, size = 15 }: { jenis: Jenis; size?: number }) {
  const Ikon = JENIS.find((j) => j.id === jenis)?.ikon ?? ArrowLeftRight
  return <Ikon size={size} />
}

export default function InputMutasi({ uid, admin }: { uid: string; admin: boolean }) {
  const [gudang, setGudang] = useState<{ id: string; kode: string; nama: string }[]>([])
  const [gudangId, setGudangId] = useState('')
  const [lokasi, setLokasi] = useState<{ id: string; kode: string; label: string }[]>([])
  const [dari, setDari] = useState('')
  const [ke, setKe] = useState('')
  const [jenis, setJenis] = useState<Jenis>('masuk')
  const [cari, setCari] = useState('')
  const [daftarBarang, setDaftarBarang] = useState<Barang[]>([])
  const [stokBarang, setStokBarang] = useState<Map<string, number>>(new Map())
  const [cariFokus, setCariFokus] = useState(false)
  const [barang, setBarang] = useState<Barang | null>(null)
  const [tier, setTier] = useState<Tier[]>([])
  const [satuan, setSatuan] = useState('')
  const [jumlah, setJumlah] = useState('')
  const [referensi, setReferensi] = useState('')
  const [stokRak, setStokRak] = useState<number | null>(null)
  const [stokTotal, setStokTotal] = useState<number | null>(null)
  const [pesan, setPesan] = useState<{ nada: 'ok' | 'salah'; teks: string } | null>(null)
  const [sibuk, setSibuk] = useState(false)
  const [riwayat, setRiwayat] = useState<Riwayat[]>([])
  const [versi, setVersi] = useState(0)
  const [batalTarget, setBatalTarget] = useState<Riwayat | null>(null)
  const [alasan, setAlasan] = useState('')
  const [pesanBatal, setPesanBatal] = useState('')
  const [sibukBatal, setSibukBatal] = useState(false)

  const cariRef = useRef<HTMLInputElement>(null)
  const jumlahRef = useRef<HTMLInputElement>(null)

  const muatBarang = useCallback(async () => {
    const [b, s] = await Promise.all([
      supabase
        .from('barang')
        .select('id,kode_sku,nama,satuan,jenis')
        .eq('aktif', true)
        .eq('jenis', 'barang')
        .order('nama'),
      supabase.from('v_stok_barang').select('barang_id,jumlah'),
    ])
    setDaftarBarang(b.data ?? [])
    setStokBarang(new Map((s.data ?? []).map((x) => [x.barang_id, Number(x.jumlah)] as [string, number])))
  }, [])

  const muatGudang = useCallback(async () => {
    const { data } = await supabase
      .from('gudang')
      .select('id,kode,nama')
      .eq('aktif', true)
      .order('dibuat_pada')
      .order('kode')
    const isi = data ?? []
    setGudang(isi)
    setGudangId((lama) => lama || isi[0]?.id || '')
  }, [])

  const muatRiwayat = useCallback(async () => {
    if (!gudangId) return setRiwayat([])
    const { data } = await supabase
      .from('mutasi')
      .select('id,jenis,jumlah,satuan_pakai,rasio_pakai,dibuat_pada,pembuat_id,barang_id,dari_lokasi_id,ke_lokasi_id')
      .eq('gudang_id', gudangId)
      .order('dibuat_pada', { ascending: false })
      .limit(8)
    const baris = data ?? []
    if (baris.length === 0) return setRiwayat([])

    const idBarang = [...new Set(baris.map((m) => m.barang_id))]
    const idLokasi = [...new Set(baris.flatMap((m) => [m.dari_lokasi_id, m.ke_lokasi_id]).filter(Boolean))]
    const [b, l] = await Promise.all([
      supabase.from('barang').select('id,nama,satuan').in('id', idBarang),
      idLokasi.length ? supabase.from('lokasi').select('id,kode').in('id', idLokasi) : Promise.resolve({ data: [] }),
    ])
    const infoBarang = new Map((b.data ?? []).map((x) => [x.id, x]))
    const kodeRak = new Map((l.data ?? []).map((x) => [x.id, x.kode]))

    setRiwayat(
      baris.map((m) => ({
        id: m.id,
        jenis: m.jenis,
        jumlah: Number(m.jumlah),
        satuan_pakai: m.satuan_pakai,
        rasio_pakai: m.rasio_pakai === null ? null : Number(m.rasio_pakai),
        dibuat_pada: m.dibuat_pada,
        pembuat_id: m.pembuat_id,
        nama: infoBarang.get(m.barang_id)?.nama ?? '(barang terhapus)',
        satuan: infoBarang.get(m.barang_id)?.satuan ?? '',
        dari: m.dari_lokasi_id ? kodeRak.get(m.dari_lokasi_id) ?? '?' : '',
        ke: m.ke_lokasi_id ? kodeRak.get(m.ke_lokasi_id) ?? '?' : '',
      })),
    )
  }, [gudangId])

  useEffect(() => {
    void muatGudang()
    void muatBarang()
  }, [muatGudang, muatBarang])

  useEffect(() => {
    void muatRiwayat()
  }, [muatRiwayat])

  useEffect(() => {
    if (!gudangId) {
      setLokasi([])
      return
    }
    let batal = false
    supabase
      .from('lokasi')
      .select('id,kode,label')
      .eq('gudang_id', gudangId)
      .eq('aktif', true)
      .order('kode')
      .then(({ data }) => {
        if (batal) return
        const isi = data ?? []
        setLokasi(isi)
        setDari(isi[0]?.id ?? '')
        setKe(isi[0]?.id ?? '')
      })
    return () => {
      batal = true
    }
  }, [gudangId])

  useEffect(() => {
    if (!barang) {
      setStokRak(null)
      setStokTotal(null)
      return
    }
    let batal = false
    const rakId = jenis === 'masuk' ? ke : dari
    void (async () => {
      const total = await supabase.from('v_stok_barang').select('jumlah').eq('barang_id', barang.id).maybeSingle()
      const rak = rakId
        ? await supabase.from('v_stok_lokasi').select('jumlah').eq('lokasi_id', rakId).eq('barang_id', barang.id).maybeSingle()
        : { data: null }
      if (batal) return
      setStokTotal(total.data ? Number(total.data.jumlah) : 0)
      setStokRak(rak.data ? Number(rak.data.jumlah) : 0)
    })()
    return () => {
      batal = true
    }
  }, [barang, jenis, dari, ke, versi])

  useEffect(() => {
    if (!batalTarget) return
    const dengar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sibukBatal) setBatalTarget(null)
    }
    window.addEventListener('keydown', dengar)
    return () => window.removeEventListener('keydown', dengar)
  }, [batalTarget, sibukBatal])

  useEffect(() => {
    if (jenis === 'pindah' && dari && ke === dari && lokasi[1]) setKe(lokasi[1].id)
  }, [jenis, dari, ke, lokasi])

  function gagal(teks: string) {
    setPesan({ nada: 'salah', teks })
  }

  const kataCari = cari.trim().toLowerCase()
  const cukupHuruf = kataCari.length >= 2
  const saran = cukupHuruf
    ? daftarBarang.filter((b) => b.nama.toLowerCase().includes(kataCari) || b.kode_sku.toLowerCase().includes(kataCari))
    : []
  const bukaSaran = cariFokus && !barang && (cukupHuruf || daftarBarang.length === 0)

  // Daftar saran diatur sendiri oleh fokus kolom, jadi state ini tidak perlu disentuh dari tempat lain.
  async function pilih(item: Barang) {
    const { data: tambahan } = await supabase
      .from('barang_satuan')
      .select('satuan,rasio')
      .eq('barang_id', item.id)
      .order('urutan')

    setBarang(item)
    setTier([{ satuan: item.satuan, rasio: 1 }].concat((tambahan ?? []).map((t) => ({ satuan: t.satuan, rasio: Number(t.rasio) }))))
    setSatuan(item.satuan)
    setCari('')
    setPesan(null)
    requestAnimationFrame(() => jumlahRef.current?.focus())
  }

  function gantiBarang() {
    setBarang(null)
    setTier([])
    setJumlah('')
    setCari('')
    setPesan(null)
    cariRef.current?.focus()
  }

  const rasioAktif = tier.find((t) => t.satuan === satuan)?.rasio ?? 1
  const n = Number(jumlah.replace(',', '.'))
  const total = Number.isFinite(n) && n > 0 ? Math.round(n * rasioAktif * 1000) / 1000 : null

  async function simpan() {
    if (sibuk) return
    if (!barang) return gagal('Pilih barang dulu')
    if (!gudangId) return gagal('Belum ada gudang')
    const rakAsal = jenis === 'masuk' ? null : dari || null
    const rakTujuan = jenis === 'keluar' ? null : ke || null
    if (jenis !== 'masuk' && !rakAsal) return gagal('Pilih rak asal')
    if (jenis !== 'keluar' && !rakTujuan) return gagal('Pilih rak tujuan')
    if (jenis === 'pindah' && rakAsal === rakTujuan) return gagal('Rak asal dan tujuan tidak boleh sama')
    if (!total) return gagal('Jumlah harus lebih dari nol')

    setSibuk(true)
    const { error } = await supabase.from('mutasi').insert({
      gudang_id: gudangId,
      barang_id: barang.id,
      jenis,
      jumlah: total,
      dari_lokasi_id: rakAsal,
      ke_lokasi_id: rakTujuan,
      pembuat_id: uid,
      referensi: referensi.trim(),
      satuan_pakai: satuan,
      rasio_pakai: rasioAktif,
    })
    setSibuk(false)
    if (error) return gagal(error.message)

    setPesan({
      nada: 'ok',
      teks: `${LABEL[jenis]}: ${barang.nama} ${angka(n)} ${satuan}${rasioAktif > 1 ? ` = ${angka(total)} ${barang.satuan}` : ''}`,
    })
    setCari('')
    setBarang(null)
    setTier([])
    setJumlah('')
    setReferensi('')
    setVersi((v) => v + 1)
    void muatRiwayat()
    void muatBarang()
    cariRef.current?.focus()
  }

  function mintaBatal(m: Riwayat) {
    setBatalTarget(m)
    setAlasan('')
    setPesanBatal('')
  }

  function tutupBatal() {
    if (sibukBatal) return
    setBatalTarget(null)
    setAlasan('')
    setPesanBatal('')
  }

  async function konfirmasiBatal() {
    if (!batalTarget || sibukBatal || !alasan.trim()) return
    setSibukBatal(true)
    setPesanBatal('')
    const { error } = await supabase.rpc('batalkan_mutasi', { p_mutasi: batalTarget.id, p_alasan: alasan.trim() })
    setSibukBatal(false)
    if (error) return setPesanBatal(`Gagal membatalkan: ${error.message}`)
    const nama = batalTarget.nama
    setBatalTarget(null)
    setAlasan('')
    setPesan({ nada: 'ok', teks: `Catatan ${nama} dibatalkan. Riwayat asli tetap tersimpan.` })
    setVersi((v) => v + 1)
    void muatRiwayat()
  }

  const bolehBatal = (m: Riwayat) =>
    admin || (m.pembuat_id === uid && Date.now() - new Date(m.dibuat_pada).getTime() < 24 * 3600 * 1000)

  const gudangAktif = gudang.find((g) => g.id === gudangId)

  if (gudang.length === 0) {
    return (
      <section className="kaca flex flex-col p-5">
        <div className="kosong flex-1 justify-center">
          <span className="kosong-ikon">
            <Warehouse size={20} />
          </span>
          <p className="kosong-judul">Belum ada gudang</p>
          <p className="kosong-teks">
            {admin
              ? 'Buka menu Gudang & rak untuk membuat gudang dan rak pertamamu.'
              : 'Minta admin membuat gudang dan rak terlebih dahulu.'}
          </p>
        </div>
      </section>
    )
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22.5rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex flex-col gap-4">
        <section className="kaca flex flex-col gap-3 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="segmen" role="group" aria-label="Jenis pergerakan">
              {JENIS.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  data-nada={j.id}
                  aria-pressed={jenis === j.id}
                  onClick={() => setJenis(j.id)}
                >
                  <IkonJenis jenis={j.id} size={15} />
                  {LABEL[j.id]}
                </button>
              ))}
            </div>
            <label className="flex w-full items-center gap-2 text-xs font-semibold text-[var(--tinta-lembut)] sm:w-auto">
              <Warehouse size={15} className="opacity-70" aria-hidden />
              <span className="sr-only">Gudang</span>
              <select
                value={gudangId}
                onChange={(e) => setGudangId(e.target.value)}
                className="isian isian-gudang flex-1 sm:flex-none"
                aria-label="Gudang"
              >
                {gudang.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.kode} — {g.nama}
                  </option>
                ))}
              </select>
              <span className="chip chip-kaca whitespace-nowrap">{lokasi.length} rak</span>
            </label>
          </div>

          <div className={`grid gap-3 ${jenis === 'pindah' ? 'sm:grid-cols-2' : ''}`}>
            {jenis !== 'masuk' && (
              <label className="ruas">
                <span className="label">Dari rak</span>
                <select value={dari} onChange={(e) => setDari(e.target.value)} className="isian">
                  <option value="">— pilih rak —</option>
                  {lokasi.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.kode} — {l.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {jenis !== 'keluar' && (
              <label className="ruas">
                <span className="label">Ke rak</span>
                <select value={ke} onChange={(e) => setKe(e.target.value)} className="isian">
                  <option value="">— pilih rak —</option>
                  {lokasi.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.kode} — {l.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <p className="bantuan">
            {jenis === 'masuk'
              ? 'Stok bertambah di rak tujuan.'
              : jenis === 'keluar'
                ? 'Stok berkurang dari rak asal.'
                : 'Stok berpindah antar rak tanpa mengubah total gudang.'}
          </p>
        </section>

        <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div>
              <h2 className="bagian-judul">
                <Search size={16} /> Pilih barang
              </h2>
              <p className="bagian-sub">Ketik minimal 2 huruf nama atau kode barang, saran muncul otomatis di bawah kolom.</p>
            </div>
            {barang && (
              <button type="button" onClick={gantiBarang} className="tautan tautan-netral">
                <X size={13} /> Ganti barang
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (saran.length === 1) void pilih(saran[0])
            }}
          >
            <div className="kotak-cari">
              <Search size={19} aria-hidden />
              <input
                ref={cariRef}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                onFocus={() => setCariFokus(true)}
                onBlur={() => setCariFokus(false)}
                placeholder="Ketik minimal 2 huruf…"
                aria-label="Ketik nama atau kode barang"
                role="combobox"
                aria-expanded={bukaSaran}
                className="isian isian-cari"
              />
              {bukaSaran && (
                <div className="saran-barang" role="listbox" aria-label="Daftar barang">
                  {saran.length === 0 ? (
                    <p className="saran-kosong">
                      {daftarBarang.length === 0
                        ? 'Belum ada barang. Tambahkan dulu di menu Barang.'
                        : 'Tidak ada barang yang cocok dengan tulisan itu.'}
                    </p>
                  ) : (
                    saran.slice(0, 60).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          void pilih(b)
                        }}
                        className="saran-baris"
                      >
                        <span className="saran-text">
                          <span className="saran-nama">{b.nama}</span>
                          <span className="saran-kode mono">{b.kode_sku}</span>
                        </span>
                        <span className="saran-stok angka">
                          {angka(stokBarang.get(b.id) ?? 0)} <span className="saran-satuan">{b.satuan}</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </form>

          {barang && (
            <div className="kartu-barang">
              <div className="min-w-0">
                <p className="barang-nama">{barang.nama}</p>
                <p className="barang-kode mono">{barang.kode_sku}</p>
              </div>
              <div className="stok-dua">
                <div className="stok-sel">
                  <p className="stok-label">Stok total</p>
                  <p className="stok-nilai">
                    {angka(stokTotal ?? 0)} <span className="satuan">{barang.satuan}</span>
                  </p>
                </div>
                <div className="stok-sel">
                  <p className="stok-label">{jenis === 'masuk' ? 'Di rak tujuan' : 'Di rak asal'}</p>
                  <p className="stok-nilai">
                    {angka(stokRak ?? 0)} <span className="satuan">{barang.satuan}</span>
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[7.5rem_9.5rem_minmax(0,1fr)]">
            <label className="ruas">
              <span className="label">Jumlah</span>
              <input
                ref={jumlahRef}
                value={jumlah}
                onChange={(e) => setJumlah(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void simpan()
                  }
                }}
                inputMode="decimal"
                disabled={!barang}
                placeholder="0"
                className="isian isian-angka"
              />
            </label>
            <label className="ruas">
              <span className="label">Satuan</span>
              <select
                value={satuan}
                onChange={(e) => setSatuan(e.target.value)}
                disabled={!barang}
                className="isian"
              >
                {tier.map((t) => (
                  <option key={t.satuan} value={t.satuan}>
                    {t.satuan}
                    {t.rasio > 1 ? ` (isi ${angka(t.rasio)})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="ruas">
              <span className="label">Catatan / no. pesanan</span>
              <input
                value={referensi}
                onChange={(e) => setReferensi(e.target.value)}
                disabled={!barang}
                className="isian"
                placeholder="Boleh kosong"
              />
            </label>
          </div>

          {barang && rasioAktif > 1 && (
            <p className="konversi">
              <Layers size={12} />1 {satuan} = {angka(rasioAktif)} {barang.satuan}
              {total ? ` · total ${angka(total)} ${barang.satuan}` : ''}
            </p>
          )}

          {pesan && (
            <p role="status" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
              {pesan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {pesan.teks}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="bantuan hidden sm:block">Tekan Enter di kolom jumlah untuk menyimpan.</p>
            <button
              type="button"
              onClick={() => void simpan()}
              disabled={!barang || sibuk}
              className="tombol tombol-utama w-full sm:w-auto"
            >
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk ? 'Menyimpan…' : `Simpan ${LABEL[jenis].toLowerCase()}`}
            </button>
          </div>
        </section>
      </div>

      <section className="kaca flex flex-col p-4 sm:p-5 xl:sticky xl:top-6">
        <div className="bagian-kepala">
          <div>
            <h2 className="bagian-judul">
              <Clock3 size={16} /> Catatan terakhir
            </h2>
            <p className="bagian-sub">
              {riwayat.length > 0
                ? `${riwayat.length} pergerakan terbaru${gudangAktif ? ` di ${gudangAktif.kode}` : ''}.`
                : `Belum ada pergerakan${gudangAktif ? ` di ${gudangAktif.kode}` : ''}.`}
            </p>
          </div>
        </div>

        {riwayat.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Clock3 size={18} />
            </span>
            <p className="kosong-judul">Belum ada catatan</p>
            <p className="kosong-teks">Pergerakan stok pertama akan muncul di sini.</p>
          </div>
        ) : (
          <ul className="riwayat mt-2">
            {riwayat.map((m) => (
              <li key={m.id}>
                <span className="riwayat-ikon" data-jenis={m.jenis} aria-hidden>
                  <IkonJenis jenis={m.jenis} size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="riwayat-nama">
                    <span className={`font-bold ${WARNA[m.jenis]}`}>{LABEL[m.jenis]}</span> {m.nama}
                  </p>
                  <p className="riwayat-meta">
                    <span className="angka">
                      {m.jenis === 'masuk' ? '+' : m.jenis === 'keluar' ? '−' : ''}
                      {angka(m.jumlah)} {m.satuan}
                    </span>
                    {m.rasio_pakai && m.rasio_pakai > 1 && (
                      <span>({angka(m.jumlah / m.rasio_pakai)} {m.satuan_pakai})</span>
                    )}
                    <span className="pisah">·</span>
                    <span>
                      {m.jenis === 'pindah' ? `${m.dari} → ${m.ke}` : m.jenis === 'masuk' ? `ke ${m.ke}` : `dari ${m.dari}`}
                    </span>
                    <span className="pisah">·</span>
                    <span>{jam(m.dibuat_pada)}</span>
                  </p>
                </div>
                {bolehBatal(m) && (
                  <button
                    type="button"
                    onClick={() => mintaBatal(m)}
                    className="tautan-ikon"
                    aria-label={`Batalkan catatan ${m.nama}`}
                    title="Batalkan catatan"
                  >
                    <Undo2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {batalTarget &&
        createPortal(
          <div className="modal-latar" onMouseDown={(e) => e.target === e.currentTarget && tutupBatal()}>
          <div className="kaca modal-panel" role="dialog" aria-modal="true" aria-labelledby="judul-batal">
            <div className="bagian-kepala">
              <div className="min-w-0 flex-1">
                <h2 id="judul-batal" className="text-lg font-bold tracking-[-0.02em]">
                  Batalkan catatan?
                </h2>
                <p className="bagian-sub">Catatan asli tidak dihapus. Sistem membuat catatan pembalik.</p>
              </div>
              <button type="button" onClick={tutupBatal} className="tautan-ikon" aria-label="Tutup">
                <X size={16} />
              </button>
            </div>

            <div className="kaca-dalam mt-3 p-3">
              <p className="text-sm font-semibold">{batalTarget.nama}</p>
              <p className="bantuan mt-0.5">
                {LABEL[batalTarget.jenis]} {angka(batalTarget.jumlah)} {batalTarget.satuan} ·{' '}
                {jam(batalTarget.dibuat_pada)}
              </p>
            </div>

            <label className="ruas mt-3">
              <span className="label">Alasan pembatalan</span>
              <input
                autoFocus
                value={alasan}
                onChange={(e) => setAlasan(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void konfirmasiBatal()
                  }
                }}
                placeholder="Mis. salah pilih rak"
                className="isian"
              />
            </label>

            {pesanBatal && (
              <p role="alert" className="pesan pesan-salah mt-2">
                <CircleAlert size={15} />
                {pesanBatal}
              </p>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={tutupBatal} disabled={sibukBatal} className="tombol tombol-kaca">
                Jangan
              </button>
              <button
                type="button"
                onClick={() => void konfirmasiBatal()}
                disabled={!alasan.trim() || sibukBatal}
                className="tombol tombol-bahaya"
              >
                {sibukBatal ? <Loader2 size={15} className="animate-spin" /> : <Undo2 size={15} />}
                Batalkan
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
