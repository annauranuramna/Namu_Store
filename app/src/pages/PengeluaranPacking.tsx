import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, CircleAlert, Loader2, PackageMinus, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { angka, angkaSaja, numerik, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'

type Rentang = '7hari' | 'bulan' | 'sendiri'
type Kelompok = 'hari' | 'minggu' | 'bulan'
type Pesan = { nada: 'ok' | 'salah'; teks: string }

type Packing = {
  id: string
  nama: string
  satuan: string
  kuantitas: number
}

type Pemakaian = {
  id: string
  packing_id: string
  packing_nama: string
  satuan: string
  tanggal: string
  jumlah: number
  nilai: number
  catatan: string
  dibuat_pada: string
}

type BarisLaporan = {
  kunci: string
  mentah: string
  label: string
  packing_id: string
  nama: string
  satuan: string
  jumlah: number
  nilai: number
}

type BarisForm = { kunci: number; packing_id: string; jumlah: string }

type ReturnMasuk = {
  id: string
  tanggal: string
  packing_nama: string
  satuan: string
  baik: number
  catatan: string
}

const BARIS_KOSONG = (kunci: number): BarisForm => ({ kunci, packing_id: '', jumlah: '' })
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tanggalHilang(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tambahHari(iso: string, hari: number) {
  const [tahun, bulan, tanggal] = iso.split('-').map(Number)
  return new Date(Date.UTC(tahun, bulan - 1, tanggal + hari)).toISOString().slice(0, 10)
}

function awalMinggu(iso: string) {
  const [tahun, bulan, tanggal] = iso.split('-').map(Number)
  const utc = Date.UTC(tahun, bulan - 1, tanggal)
  const hariMinggu = new Date(utc).getUTCDay()
  return tambahHari(iso, -((hariMinggu + 6) % 7))
}

function kelompokkan(tanggal: string, kelompok: Kelompok): { kunci: string; mentah: string; label: string } {
  if (kelompok === 'hari') return { kunci: tanggal, mentah: tanggal, label: tanggalTampil(tanggal) }
  if (kelompok === 'bulan') {
    const [tahun, bulan] = tanggal.split('-')
    return {
      kunci: `${tahun}-${bulan}`,
      mentah: `${tahun}-${bulan}-01`,
      label: `${NAMA_BULAN[Number(bulan) - 1] ?? ''} ${tahun}`,
    }
  }
  const awal = awalMinggu(tanggal)
  return {
    kunci: awal,
    mentah: awal,
    label: `${tanggalTampil(awal)} s/d ${tanggalTampil(tambahHari(awal, 6))}`,
  }
}

export default function PengeluaranPacking() {
  const [packing, setPacking] = useState<Packing[]>([])
  const [riwayat, setRiwayat] = useState<Pemakaian[]>([])
  const [returnMasuk, setReturnMasuk] = useState<ReturnMasuk[]>([])
  const [baris, setBaris] = useState<BarisForm[]>([BARIS_KOSONG(0)])
  const [tanggal, setTanggal] = useState(hariIni())
  const [catatan, setCatatan] = useState('')
  const kunciBerikutnya = useRef(1)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [pesanBaca, setPesanBaca] = useState<string | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [menyimpan, setMenyimpan] = useState(false)
  const [rentang, setRentang] = useState<Rentang>('7hari')
  const [kelompok, setKelompok] = useState<Kelompok>('hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [bagianTerbuka, setBagianTerbuka] = useState<string | null>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    setPesanBaca(null)
    const [hPacking, hRiwayat, hReturn] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('packing')
          .select('id,nama,satuan,kuantitas')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('pengeluaran_packing')
          .select('id,packing_id,packing_nama,satuan,tanggal,jumlah,nilai,catatan,dibuat_pada')
          .order('tanggal', { ascending: false })
          .order('dibuat_pada', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('return_packing')
          .select('id,tanggal,packing_nama,satuan,baik,catatan')
          .gt('baik', 0)
          .order('tanggal', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
    ])
    setMemuat(false)
    const gagal = hPacking.error ?? hRiwayat.error ?? hReturn.error
    if (gagal) {
      setPesanBaca(`Data pengeluaran packing gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
      return false
    }
    setPacking(
      (hPacking.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        nama: String(p.nama ?? ''),
        satuan: String(p.satuan ?? ''),
        kuantitas: Number(p.kuantitas ?? 0),
      })),
    )
    setRiwayat(
      (hRiwayat.data ?? [])
        .map((r: Record<string, unknown>) => ({
          id: String(r.id),
          packing_id: String(r.packing_id ?? ''),
          packing_nama: String(r.packing_nama ?? ''),
          satuan: String(r.satuan ?? ''),
          tanggal: String(r.tanggal ?? ''),
          jumlah: Number(r.jumlah ?? 0),
          nilai: Number(r.nilai ?? 0),
          catatan: String(r.catatan ?? ''),
          dibuat_pada: String(r.dibuat_pada ?? ''),
        }))
        .sort(
          (a: Pemakaian, b: Pemakaian) =>
            b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada),
        ),
    )
    setReturnMasuk(
      (hReturn.data ?? []).map((r: Record<string, unknown>) => ({
        id: String(r.id),
        tanggal: String(r.tanggal ?? ''),
        packing_nama: String(r.packing_nama ?? ''),
        satuan: String(r.satuan ?? ''),
        baik: Number(r.baik ?? 0),
        catatan: String(r.catatan ?? ''),
      })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [`${hariIni().slice(0, 8)}01`, hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]

  const tanggalTidakBenar = rentang === 'sendiri' && Boolean(dari && sampai && dari > sampai)
  const riwayatPeriode = useMemo(
    () => (tanggalTidakBenar ? [] : riwayat.filter((r) => r.tanggal >= batas[0] && r.tanggal <= batas[1])),
    [riwayat, batas[0], batas[1], tanggalTidakBenar],
  )

  const laporan = useMemo(() => {
    const terkumpul = new Map<string, BarisLaporan>()
    for (const r of riwayatPeriode) {
      const ember = kelompokkan(r.tanggal, kelompok)
      const kunci = `${ember.kunci}|${r.packing_id}`
      const ada = terkumpul.get(kunci)
      if (ada) {
        ada.jumlah += r.jumlah
        ada.nilai = bulatUang(ada.nilai + r.nilai)
      } else {
        terkumpul.set(kunci, {
          kunci,
          mentah: ember.mentah,
          label: ember.label,
          packing_id: r.packing_id,
          nama: r.packing_nama,
          satuan: r.satuan,
          jumlah: r.jumlah,
          nilai: bulatUang(r.nilai),
        })
      }
    }
    return [...terkumpul.values()]
  }, [riwayatPeriode, kelompok])

  const { urut, klikUrut, ariaUrut } = useUrut('periode', -1)
  const laporanUrut = useMemo(
    () =>
      urutkan(laporan, urut, {
        periode: [(r) => r.mentah, (r) => r.nama],
        nama: [(r) => r.nama, (r) => r.mentah],
        jumlah: [(r) => r.jumlah, (r) => r.nama],
        nilai: [(r) => r.nilai, (r) => r.nama],
      }),
    [laporan, urut],
  )

  const totalNilai = bulatUang(laporan.reduce((a, r) => a + r.nilai, 0))
  const macamPacking = new Set(laporan.map((r) => r.packing_id)).size
  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`
  const labelKelompok = kelompok === 'hari' ? 'per hari' : kelompok === 'minggu' ? 'per minggu' : 'per bulan'
  const judulPeriode = kelompok === 'hari' ? 'Tanggal' : kelompok === 'minggu' ? 'Minggu' : 'Bulan'

  async function simpan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (menyimpan || memuat || pesanBaca) return
    if (!tanggal) return setPesan({ nada: 'salah', teks: 'Tanggal pemakaian belum diisi.' })
    const dipakai = baris
      .map((b, i) => ({ ...b, nomor: i + 1 }))
      .filter((b) => b.packing_id || b.jumlah.trim())
    if (dipakai.length === 0) return setPesan({ nada: 'salah', teks: 'Isi dulu bahan packing dan jumlahnya.' })
    const sudahDipilih = new Set<string>()
    const valid: { baris: BarisForm; packing: Packing; jumlah: number }[] = []
    for (const b of dipakai) {
      const bahan = packing.find((p) => p.id === b.packing_id)
      if (!bahan) {
        return setPesan({ nada: 'salah', teks: `Pilih bahan packing di baris ${b.nomor}.` })
      }
      if (sudahDipilih.has(b.packing_id)) {
        return setPesan({
          nada: 'salah',
          teks: `"${bahan.nama}" dipilih lebih dari sekali. Satukan jumlahnya dalam satu baris.`,
        })
      }
      sudahDipilih.add(b.packing_id)
      const jumlah = b.jumlah.trim() ? numerik(b.jumlah) : Number.NaN
      if (!Number.isFinite(jumlah) || jumlah <= 0) {
        return setPesan({ nada: 'salah', teks: `Jumlah di baris ${b.nomor} harus lebih dari nol.` })
      }
      if (jumlah > bahan.kuantitas) {
        return setPesan({
          nada: 'salah',
          teks: `Stok "${bahan.nama}" hanya ${angka(bahan.kuantitas)} ${bahan.satuan}. Kurangi jumlah di baris ${b.nomor}.`,
        })
      }
      valid.push({ baris: b, packing: bahan, jumlah })
    }

    setMenyimpan(true)
    setPesan(null)
    const tersimpan: number[] = []
    let gagal: { nomor: number; nama: string; teks: string } | null = null
    for (const item of valid) {
      const { error } = await supabase.rpc('catat_pengeluaran_packing', {
        p_packing_id: item.baris.packing_id,
        p_jumlah: item.jumlah,
        p_tanggal: tanggal,
        p_catatan: catatan.trim(),
      })
      if (error) {
        gagal = {
          nomor: item.baris.kunci,
          nama: item.packing.nama,
          teks: pesanGalat(error, 'tulis'),
        }
        break
      }
      tersimpan.push(item.baris.kunci)
    }
    setMenyimpan(false)
    if (tersimpan.length > 0) {
      setBaris((lama) => {
        const tertinggal = lama.filter((b) => !tersimpan.includes(b.kunci))
        return tertinggal.length ? tertinggal : [BARIS_KOSONG(kunciBerikutnya.current++)]
      })
    }
    if (tersimpan.length === valid.length) setCatatan('')
    const termuat = await muat()
    if (!termuat) {
      return setPesan({
        nada: 'salah',
        teks: `${tersimpan.length} baris tersimpan, tetapi daftar belum berhasil dimuat ulang. Buka menu lain lalu kembali ke halaman ini.`,
      })
    }
    if (gagal) {
      return setPesan({
        nada: 'salah',
        teks: `${tersimpan.length} baris tersimpan. Baris "${gagal.nama}" gagal: ${gagal.teks} Baris gagal dan setelahnya masih ada di formulir. Periksa laporan sebelum mencoba lagi.`,
      })
    }
    setPesan({
      nada: 'ok',
      teks: `${tersimpan.length} pemakaian tersimpan. Stok packing sudah dikurangi.`,
    })
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5 packing-keluar">
      <section
        className={`kaca flex flex-col gap-4 p-4 sm:p-5 ${bagianTerbuka === 'catat-packing' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'catat-packing' ? null : 'catat-packing'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageMinus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Catat packing terpakai
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'catat-packing' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Catat packing yang dipakai di luar template. Stok packing langsung berkurang dan nilainya dihitung
                dari harga lapisan yang benar-benar keluar.
              </p>
            </div>
          </div>
        </div>

        <p className="kaca-dalam flex items-start gap-2 px-3 py-2.5 text-xs leading-relaxed text-[var(--tinta-lembut)]">
          <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
          Jangan catat packing yang sudah dipotong otomatis lewat Template Paket atau template produksi. Catat di
          sini hanya pemakaian manual yang belum tercatat di tempat lain. Stok yang tampil sudah termasuk kemasan yang
          kembali dalam kondisi Baik dari Data Return.
        </p>

        <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
          <label className="ruas sm:col-span-3">
            <span className="label">Tanggal pemakaian</span>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              aria-label="Tanggal pemakaian packing"
              className="isian"
              disabled={memuat || menyimpan}
              required
            />
          </label>
          <label className="ruas sm:col-span-9">
            <span className="label">Catatan</span>
            <input
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Mis. packing ulang pesanan batal"
              aria-label="Catatan pemakaian packing"
              className="isian"
              disabled={memuat || menyimpan}
            />
          </label>
          <div className="grid gap-3 sm:col-span-12">
            {baris.map((b, i) => {
              const terpilih = packing.find((p) => p.id === b.packing_id)
              return (
                <div key={b.kunci} className="grid gap-3 rounded-[10px] border border-[var(--garis)] p-3 sm:grid-cols-12">
                  <label className="ruas sm:col-span-6">
                    <span className="label">Bahan packing · baris {i + 1}</span>
                    <select
                      value={b.packing_id}
                      onChange={(e) =>
                        setBaris((lama) =>
                          lama.map((x) => (x.kunci === b.kunci ? { ...x, packing_id: e.target.value } : x)),
                        )
                      }
                      aria-label={`Bahan packing baris ${i + 1}`}
                      className="isian"
                      disabled={memuat || menyimpan || packing.length === 0}
                    >
                      <option value="">Pilih bahan packing</option>
                      {packing.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nama} · sisa {angka(p.kuantitas)} {p.satuan}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ruas sm:col-span-4">
                    <span className="label">Jumlah yang dipakai</span>
                    <input
                      value={b.jumlah}
                      onChange={(e) =>
                        setBaris((lama) =>
                          lama.map((x) =>
                            x.kunci === b.kunci ? { ...x, jumlah: angkaSaja(e.target.value) } : x,
                          ),
                        )
                      }
                      inputMode="decimal"
                      placeholder="0"
                      aria-label={`Jumlah packing baris ${i + 1}`}
                      className="isian angka text-right"
                      disabled={memuat || menyimpan || !terpilih}
                    />
                    {terpilih && (
                      <p className="bantuan">
                        Sisa {angka(terpilih.kuantitas)} {terpilih.satuan || 'satuan'}.
                      </p>
                    )}
                  </label>
                  <div className="sm:col-span-2">
                    <span className="label invisible" aria-hidden>
                      Hapus
                    </span>
                    <button
                      type="button"
                      className="tombol tombol-halus w-full"
                      onClick={() =>
                        setBaris((lama) =>
                          lama.length > 1 ? lama.filter((x) => x.kunci !== b.kunci) : lama,
                        )
                      }
                      disabled={memuat || menyimpan || baris.length === 1}
                      aria-label={`Hapus baris ${i + 1}`}
                    >
                      <Trash2 size={15} />
                      Hapus
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-12">
            <button
              type="button"
              className="tombol tombol-halus"
              onClick={() => setBaris((lama) => [...lama, BARIS_KOSONG(kunciBerikutnya.current++)])}
              disabled={memuat || menyimpan || packing.length === 0}
            >
              <Plus size={15} />
              Tambah baris
            </button>
            <button
              type="submit"
              className="tombol tombol-utama"
              disabled={memuat || menyimpan || Boolean(pesanBaca) || packing.length === 0}
            >
              {menyimpan ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {menyimpan ? 'Menyimpan…' : 'Simpan pemakaian'}
            </button>
          </div>
        </form>

        {packing.length === 0 && !memuat && !pesanBaca && (
          <p className="bantuan">
            Belum ada bahan packing. Tambahkan dulu di Daftar Bahan → Input Bahan Packing.
          </p>
        )}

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

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'laporan-packing' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'laporan-packing' ? null : 'laporan-packing'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageMinus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Laporan pemakaian packing
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'laporan-packing' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Lihat nilai packing manual per hari, per minggu, atau per bulan. Nilainya tetap mengikuti harga
                saat packing dipakai, bukan harga terbaru.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="segmen" role="group" aria-label="Periode pengeluaran packing">
            <button type="button" onClick={() => setRentang('7hari')} aria-pressed={rentang === '7hari'}>
              7 hari terakhir
            </button>
            <button type="button" onClick={() => setRentang('bulan')} aria-pressed={rentang === 'bulan'}>
              Bulan ini
            </button>
            <button type="button" onClick={() => setRentang('sendiri')} aria-pressed={rentang === 'sendiri'}>
              Rentang sendiri
            </button>
          </div>
          <div className="segmen" role="group" aria-label="Kelompok pengeluaran packing">
            <button type="button" onClick={() => setKelompok('hari')} aria-pressed={kelompok === 'hari'}>
              Per hari
            </button>
            <button type="button" onClick={() => setKelompok('minggu')} aria-pressed={kelompok === 'minggu'}>
              Per minggu
            </button>
            <button type="button" onClick={() => setKelompok('bulan')} aria-pressed={kelompok === 'bulan'}>
              Per bulan
            </button>
          </div>
          {rentang === 'sendiri' && (
            <div className="flex flex-wrap items-end gap-2.5">
              <label className="ruas w-40">
                <span className="label">Dari tanggal</span>
                <input
                  type="date"
                  value={dari}
                  onChange={(e) => setDari(e.target.value)}
                  aria-label="Dari tanggal pengeluaran packing"
                  className="isian"
                />
              </label>
              <label className="ruas w-40">
                <span className="label">Sampai tanggal</span>
                <input
                  type="date"
                  value={sampai}
                  onChange={(e) => setSampai(e.target.value)}
                  aria-label="Sampai tanggal pengeluaran packing"
                  className="isian"
                />
              </label>
            </div>
          )}
        </div>

        {tanggalTidakBenar && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            Tanggal mulai tidak boleh setelah tanggal selesai.
          </p>
        )}

        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Nilai packing terpakai</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-keluar)]">Rp.{angka(totalNilai)}</p>
            <p className="bantuan mt-0.5">harga lapisan stok yang benar-benar dipakai</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Catatan pemakaian</p>
            <p className="angka mt-1 text-lg font-semibold">{angka(riwayatPeriode.length)}</p>
            <p className="bantuan mt-0.5">pemakaian manual pada periode ini</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Macam packing</p>
            <p className="angka mt-1 text-lg font-semibold">{angka(macamPacking)}</p>
            <p className="bantuan mt-0.5">bahan packing berbeda yang dipakai</p>
          </div>
        </div>

        <div className="kaca-dalam px-3 py-2.5">
          <span className="bantuan leading-relaxed">
            Periode {labelRentang} · {labelKelompok}.
          </span>
        </div>

        {pesanBaca && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesanBaca}
          </p>
        )}

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat pengeluaran packing…</p>
          </div>
        ) : laporan.length === 0 && !pesanBaca ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageMinus size={20} />
            </span>
            <p className="kosong-judul">Belum ada pemakaian packing {labelRentang.toLowerCase()}</p>
            <p className="kosong-teks">Catatan pemakaian manual yang tersimpan akan muncul di sini.</p>
          </div>
        ) : laporan.length > 0 ? (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-44" aria-sort={ariaUrut('periode')}>
                    <UrutJudul label={judulPeriode} kunci="periode" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th aria-sort={ariaUrut('nama')}>
                    <UrutJudul label="Nama packing" kunci="nama" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-28 text-right" aria-sort={ariaUrut('jumlah')}>
                    <UrutJudul label="Jumlah" kunci="jumlah" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="text-right" aria-sort={ariaUrut('nilai')}>
                    <UrutJudul label="Nilai" kunci="nilai" urut={urut} onKlik={klikUrut} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {laporanUrut.map((r) => (
                  <tr key={r.kunci}>
                    <td className="mono text-[0.75rem]">{r.label}</td>
                    <td className="font-semibold">{r.nama}</td>
                    <td className="angka text-right">
                      {angka(r.jumlah)} {r.satuan}
                    </td>
                    <td className="angka text-right">Rp.{angka(r.nilai)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="font-semibold">Total {laporan.length} baris</td>
                  <td />
                  <td className="text-right text-[var(--tinta-samar)]">Satuan berbeda</td>
                  <td className="angka text-right font-semibold">Rp.{angka(totalNilai)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'stok-return' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'stok-return' ? null : 'stok-return'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageMinus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Stok masuk dari return kemasan
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'stok-return' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Kemasan yang kembali dalam kondisi Baik (dari Data Return) masuk lagi ke stok packing. Angka desimal
                (pecahan) juga dicatat sesuai jumlah yang masih bisa dipakai.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{angka(returnMasuk.reduce((a, r) => a + r.baik, 0))} masuk</span>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat stok masuk…</p>
          </div>
        ) : returnMasuk.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageMinus size={20} />
            </span>
            <p className="kosong-judul">Belum ada kemasan Baik dari return</p>
            <p className="kosong-teks">Catat return kemasan di Data Return, bagian Baik akan muncul di sini.</p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-28">Tanggal</th>
                  <th>Kemasan</th>
                  <th className="w-24 text-right">Masuk stok</th>
                  <th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {returnMasuk.map((r) => (
                  <tr key={r.id}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td className="font-semibold">{r.packing_nama}</td>
                    <td className="angka text-right">
                      {angka(r.baik)} {r.satuan}
                    </td>
                    <td className="text-[var(--tinta-lembut)]">{r.catatan || 'Tanpa catatan'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'riwayat-packing' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'riwayat-packing' ? null : 'riwayat-packing'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageMinus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Riwayat pemakaian packing
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'riwayat-packing' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Satu baris untuk setiap catatan manual pada periode yang dipilih, lengkap dengan catatannya.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{angka(riwayatPeriode.length)} catatan</span>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat riwayat packing…</p>
          </div>
        ) : riwayatPeriode.length === 0 && !pesanBaca ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageMinus size={20} />
            </span>
            <p className="kosong-judul">Belum ada riwayat pada periode ini</p>
            <p className="kosong-teks">Ganti rentang tanggal atau catat pemakaian packing di form atas.</p>
          </div>
        ) : riwayatPeriode.length > 0 ? (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-32">Tanggal</th>
                  <th>Nama packing</th>
                  <th className="w-28 text-right">Jumlah</th>
                  <th className="w-32 text-right">Nilai</th>
                  <th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {riwayatPeriode.map((r) => (
                  <tr key={r.id}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td className="font-semibold">{r.packing_nama}</td>
                    <td className="angka text-right">
                      {angka(r.jumlah)} {r.satuan}
                    </td>
                    <td className="angka text-right">Rp.{angka(r.nilai)}</td>
                    <td className="text-[var(--tinta-lembut)]">{r.catatan || 'Tanpa catatan'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  )
}
