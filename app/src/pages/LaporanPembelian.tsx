import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, CircleAlert, Loader2, PackagePlus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'

type Rentang = '7hari' | 'bulan' | 'sendiri'
type Kelompok = 'hari' | 'minggu' | 'bulan'

// Satu baris mentah = satu lapisan masuk. Nominal dihitung dari harga beli saat itu, bukan
// harga hari ini, jadi laporan lama tidak bergeser kalau harga bahan naik.
type Masuk = {
  jenis: 'Bahan' | 'Packing'
  idBarang: string
  nama: string
  kategori: string
  satuan: string
  tanggal: string
  jumlah: number
  harga: number
}

type BarisLaporan = {
  kunci: string
  mentah: string
  label: string
  jenis: 'Bahan' | 'Packing'
  idBarang: string
  nama: string
  kategori: string
  satuan: string
  jumlah: number
  nominal: number
}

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

// Minggu dimulai Senin, kebiasaan laporan harian toko.
function awalMinggu(iso: string) {
  const [tahun, bulan, tanggal] = iso.split('-').map(Number)
  const utc = Date.UTC(tahun, bulan - 1, tanggal)
  const hariMinggu = new Date(utc).getUTCDay()
  const mundur = (hariMinggu + 6) % 7
  return tambahHari(iso, -mundur)
}

function kelompokkan(tanggal: string, kelompok: Kelompok): { kunci: string; mentah: string; label: string } {
  if (kelompok === 'hari') {
    return { kunci: tanggal, mentah: tanggal, label: tanggalTampil(tanggal) }
  }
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
    label: `${tanggalTampil(awal)} – ${tanggalTampil(tambahHari(awal, 6))}`,
  }
}

export default function LaporanPembelian() {
  const [masuk, setMasuk] = useState<Masuk[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [rentang, setRentang] = useState<Rentang>('7hari')
  const [kelompok, setKelompok] = useState<Kelompok>('hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [bagianTerbuka, setBagianTerbuka] = useState<string | null>(null)

  // Jendela tanggal dihitung ulang tiap render supaya "7 hari terakhir" ikut bergulir kalau
  // aplikasi ditinggal menyala melewati tengah malam.
  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [hariIni().slice(0, 8) + '01', hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]

  useEffect(() => {
    let hidup = true
    void (async () => {
      const [hLapisB, hLapisP, hBahan, hPacking] = await Promise.all([
        bacaSemua((dari, sampai) =>
          supabase
            .from('lapisan_bahan')
            .select('id,bahan_id,tanggal,jumlah_awal,harga')
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaSemua((dari, sampai) =>
          supabase
            .from('lapisan_packing')
            .select('id,packing_id,tanggal,jumlah_awal,harga')
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaSemua((dari, sampai) =>
          supabase
            .from('bahan')
            .select('id,kategori,nama,satuan')
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaSemua((dari, sampai) =>
          supabase
            .from('packing')
            .select('id,kategori,nama,satuan')
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
      ])
      if (!hidup) return
      setMemuat(false)
      const gagal = hLapisB.error ?? hLapisP.error ?? hBahan.error ?? hPacking.error
      if (gagal) {
        setPesan(`Laporan pembelian gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
        return
      }

      const namaBahan = new Map<string, { nama: string; kategori: string; satuan: string }>()
      for (const b of hBahan.data ?? []) {
        namaBahan.set(String(b.id), {
          nama: String(b.nama ?? ''),
          kategori: String(b.kategori ?? ''),
          satuan: String(b.satuan ?? ''),
        })
      }
      const namaPacking = new Map<string, { nama: string; kategori: string; satuan: string }>()
      for (const p of hPacking.data ?? []) {
        namaPacking.set(String(p.id), {
          nama: String(p.nama ?? ''),
          kategori: String(p.kategori ?? ''),
          satuan: String(p.satuan ?? ''),
        })
      }

      const daftar: Masuk[] = []
      const himpun = (lapisan: Record<string, unknown>[], jenis: 'Bahan' | 'Packing', peta: Map<string, { nama: string; kategori: string; satuan: string }>) => {
        for (const l of lapisan) {
          const idBarang = String(l[jenis === 'Bahan' ? 'bahan_id' : 'packing_id'] ?? '')
          const info = peta.get(idBarang)
          daftar.push({
            jenis,
            idBarang,
            // Barang yang sudah dihapus tidak lagi ada di daftar, tapi uang pembeliannya
            // tetap nyata — barisnya tetap tampil dengan nama jatuh ini.
            nama: info?.nama ?? '(barang sudah dihapus)',
            kategori: info?.kategori ?? '—',
            satuan: info?.satuan ?? '',
            tanggal: String(l.tanggal ?? ''),
            jumlah: Number(l.jumlah_awal ?? 0),
            harga: Number(l.harga ?? 0),
          })
        }
      }
      himpun((hLapisB.data ?? []) as Record<string, unknown>[], 'Bahan', namaBahan)
      himpun((hLapisP.data ?? []) as Record<string, unknown>[], 'Packing', namaPacking)
      setMasuk(daftar)
    })()
    return () => {
      hidup = false
    }
  }, [])

  const [batasDari, batasSampai] = batas
  const tampil = useMemo(() => {
    const terkumpul = new Map<string, BarisLaporan>()
    for (const m of masuk) {
      if (m.tanggal < batasDari || m.tanggal > batasSampai) continue
      const ember = kelompokkan(m.tanggal, kelompok)
      const kunci = `${ember.kunci}|${m.jenis}|${m.idBarang}`
      const ada = terkumpul.get(kunci)
      if (ada) {
        ada.jumlah += m.jumlah
        ada.nominal = bulatUang(ada.nominal + m.jumlah * m.harga)
      } else {
        terkumpul.set(kunci, {
          kunci,
          mentah: ember.mentah,
          label: ember.label,
          jenis: m.jenis,
          idBarang: m.idBarang,
          nama: m.nama,
          kategori: m.kategori,
          satuan: m.satuan,
          jumlah: m.jumlah,
          nominal: bulatUang(m.jumlah * m.harga),
        })
      }
    }
    return [...terkumpul.values()]
  }, [masuk, batasDari, batasSampai, kelompok])

  // Klik judul kolom mengurutkan ulang; yang terbaru ada paling atas saat tabel muncul.
  const { urut, klikUrut, ariaUrut } = useUrut('periode', -1)
  const tampilUrut = useMemo(
    () =>
      urutkan(tampil, urut, {
        periode: [(r) => r.mentah, (r) => r.nama],
        nama: [(r) => r.nama, (r) => r.mentah],
        jenis: [(r) => r.jenis, (r) => r.nama],
        kategori: [(r) => r.kategori, (r) => r.nama],
        jumlah: [(r) => r.jumlah, (r) => r.nama],
        nominal: [(r) => r.nominal, (r) => r.nama],
      }),
    [tampil, urut],
  )

  const totalNominal = bulatUang(tampil.reduce((a, r) => a + r.nominal, 0))
  const totalJumlah = tampil.reduce((a, r) => a + r.jumlah, 0)
  const macam = new Set(tampil.map((r) => `${r.jenis}|${r.idBarang ?? r.nama}`))
  const macamBahan = new Set(tampil.filter((r) => r.jenis === 'Bahan').map((r) => r.nama))
  const macamPacking = new Set(tampil.filter((r) => r.jenis === 'Packing').map((r) => r.nama))

  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`
  const labelKelompok = kelompok === 'hari' ? 'per hari' : kelompok === 'minggu' ? 'per minggu' : 'per bulan'
  const judulPeriode = kelompok === 'hari' ? 'Tanggal' : kelompok === 'minggu' ? 'Minggu' : 'Bulan'

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'pembelian-gabungan' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'pembelian-gabungan' ? null : 'pembelian-gabungan'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackagePlus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Pembelian bahan &amp; packing
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'pembelian-gabungan' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Semua barang masuk tercatat otomatis dari Tambah Stok, lengkap dengan tanggal dan harga
                belinya. Pilih periodenya, lalu kelompokkan per hari, minggu, atau bulan.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="segmen" role="group" aria-label="Periode laporan pembelian">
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
          <div className="segmen" role="group" aria-label="Kelompok laporan pembelian">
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
                  aria-label="Dari tanggal"
                  className="isian"
                />
              </label>
              <label className="ruas w-40">
                <span className="label">Sampai tanggal</span>
                <input
                  type="date"
                  value={sampai}
                  onChange={(e) => setSampai(e.target.value)}
                  aria-label="Sampai tanggal"
                  className="isian"
                />
              </label>
            </div>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Total pembelian</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-masuk)]">Rp.{angka(totalNominal)}</p>
            <p className="bantuan mt-0.5">harga beli barang masuk di periode ini</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Jumlah barang</p>
            <p className="angka mt-1 text-lg font-semibold">{angka(totalJumlah)}</p>
            <p className="bantuan mt-0.5">satuan utuh: set, pcs, lembar</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Macam barang</p>
            <p className="angka mt-1 text-lg font-semibold">{angka(macam.size)}</p>
            <p className="bantuan mt-0.5">barang berbeda yang masuk</p>
          </div>
        </div>

        <div className="kaca-dalam flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="chip chip-kaca">{angka(macamBahan.size)} macam bahan</span>
          <span className="chip chip-kaca">{angka(macamPacking.size)} macam packing</span>
          <span className="bantuan min-w-40 flex-1 leading-relaxed">
            Periode {labelRentang} · {labelKelompok}.
          </span>
        </div>
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'rincian-pembelian' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'rincian-pembelian' ? null : 'rincian-pembelian'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackagePlus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Rincian pembelian
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'rincian-pembelian' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Satu baris per barang. Nominal memakai harga beli saat barang masuk, jadi tidak ikut
                berubah kalau harganya naik belakangan. Baris terakhir totalnya.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{tampil.length} catatan</span>
        </div>

        {pesan && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesan}
          </p>
        )}

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat laporan pembelian…</p>
          </div>
        ) : tampil.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackagePlus size={20} />
            </span>
            <p className="kosong-judul">Belum ada pembelian {labelRentang.toLowerCase()}</p>
            <p className="kosong-teks">Barang masuk muncul di sini setelah ada Tambah Stok di periode ini.</p>
          </div>
        ) : (
          <>
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-44" aria-sort={ariaUrut('periode')}>
                      <UrutJudul label={judulPeriode} kunci="periode" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th aria-sort={ariaUrut('nama')}>
                      <UrutJudul label="Nama barang" kunci="nama" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-20" aria-sort={ariaUrut('jenis')}>
                      <UrutJudul label="Jenis" kunci="jenis" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th aria-sort={ariaUrut('kategori')}>
                      <UrutJudul label="Kategori" kunci="kategori" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-24 text-right" aria-sort={ariaUrut('jumlah')}>
                      <UrutJudul label="Jumlah" kunci="jumlah" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('nominal')}>
                      <UrutJudul label="Nominal" kunci="nominal" urut={urut} onKlik={klikUrut} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tampilUrut.map((r) => (
                    <tr key={r.kunci}>
                      <td className="mono text-[0.75rem]">{r.label}</td>
                      <td className="font-semibold">{r.nama}</td>
                      <td>{r.jenis}</td>
                      <td className="text-[var(--tinta-lembut)]">{r.kategori}</td>
                      <td className="angka text-right">
                        {angka(r.jumlah)}
                        {r.satuan ? ` ${r.satuan}` : ''}
                      </td>
                      <td className="angka text-right">Rp.{angka(r.nominal)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold">Total {tampil.length} catatan</td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td className="angka text-right font-semibold">{angka(totalJumlah)}</td>
                    <td className="angka text-right font-semibold">Rp.{angka(totalNominal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="bantuan">
              Jumlah menjumlahkan satuan utuh tiap barang (set, pcs, lembar) tanpa membedakan satuannya.
            </p>
          </>
        )}
      </section>
    </div>
  )
}
