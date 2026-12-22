import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import type { Session } from '@supabase/supabase-js'
import {
  BookOpen,
  Boxes,
  CalendarDays,
  Calculator,
  Eye,
  Factory,
  Info,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Menu as MenuIkon,
  PackagePlus,
  PackageMinus,
  PackageX,
  RefreshCw,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  ShieldCheck,
  Truck,
  Undo2,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from './lib/supabase'
import { gagalTersambung, pesanGalat } from './lib/format'
import {
  aturPeranDemo,
  DEMO,
  DEMO_BAWAAN,
  KUNCI_DEMO,
  keluarDemo,
  mulaiDemo,
  peranDemo,
  type PeranDemo,
} from './lib/mode'
import { jalankanCadangan } from './lib/cadangan'
import { periksaPembaruanAndroid } from './lib/pembaruan-android'
import type { Peran } from './lib/izin'
import { muatUlangDenganKonfirmasi } from './lib/muat-ulang'
import { pasangTabelHp } from './lib/tabel-hp'
import type { Tab } from './lib/tab'
import { PANDUAN } from './lib/tutorial'
import DaftarBahan from './pages/DaftarBahan'
import KotakIzin from './components/KotakIzin'
import DataPengiriman from './pages/DataPengiriman'
import DataRejeck from './pages/DataRejeck'
import DataReturn from './pages/DataReturn'
import LaporanOmset from './pages/LaporanOmset'
import BiayaOperasional from './pages/BiayaOperasional'
import RekapGaji from './pages/RekapGaji'
import AbsensiKaryawan from './pages/AbsensiKaryawan'
import LaporanPembelian from './pages/LaporanPembelian'
import LaporanKeluar from './pages/LaporanKeluar'
import PengeluaranPacking from './pages/PengeluaranPacking'
import Produksi from './pages/Produksi'
import Tutorial from './pages/Tutorial'

type Profil = { nama: string; peran: 'admin' | 'staff'; aktif: boolean }

// Demo tidak punya login. Peran simulasi yang dipilih di bilah demo menentukan sesi tiruan,
// supaya profil dan hak yang dibaca halaman ikut berganti.
const SESI_DEMO = {
  user: {
    id: peranDemo() === 'staff' ? 'demo-staff' : 'demo-admin',
    email: peranDemo() === 'staff' ? 'staf@namustore.local' : 'demo@namustore.local',
  },
} as unknown as Session

const VERSI_APP = __VERSI_APP__

const TAB: { id: Tab; label: string; sub: string; ikon: LucideIcon }[] = [
  { id: 'bahan', label: 'Daftar Bahan', sub: 'Kategori, kode, harga', ikon: Boxes },
  { id: 'produksi', label: 'Produksi', sub: 'Template & catatan harian', ikon: Factory },
  { id: 'pengiriman', label: 'Data Pengiriman', sub: 'Barang berangkat ke pembeli', ikon: Truck },
  { id: 'return', label: 'Data Return', sub: 'Return, rugi, berhasil', ikon: Undo2 },
  { id: 'packing-keluar', label: 'Pengeluaran Packing', sub: 'Pemakaian manual & nilainya', ikon: PackageMinus },
  { id: 'rejeck', label: 'Data Rejeck Bahan', sub: 'Cacat, rusak, rugi', ikon: PackageX },
  { id: 'absensi', label: 'Absensi Karyawan', sub: 'Pegawai, kehadiran & gaji', ikon: CalendarDays },
  { id: 'biaya-operasional', label: 'Biaya Operasional', sub: 'Gaji & pengeluaran usaha', ikon: Receipt },
  { id: 'rekap-gaji', label: 'Rekap Gaji', sub: 'Rekap gaji bulanan karyawan', ikon: Receipt },
  { id: 'laporan-beli', label: 'Laporan Pembelian', sub: 'Barang masuk & nominal', ikon: PackagePlus },
  { id: 'keluar', label: 'Laporan Gabungan', sub: 'Pemakaian, kiriman, SO & rugi', ikon: PackageMinus },
  { id: 'laporan', label: 'Laporan Omset', sub: 'Omset, HPP, biaya usaha', ikon: Calculator },
  { id: 'tutorial', label: 'Tutorial', sub: 'Cara memakai aplikasi', ikon: BookOpen },
]

const TAB_HP: { id: Tab; label: string; ikon: LucideIcon }[] = [
  { id: 'bahan', label: 'Bahan', ikon: Boxes },
  { id: 'produksi', label: 'Produksi', ikon: Factory },
  { id: 'pengiriman', label: 'Kiriman', ikon: Truck },
  { id: 'laporan', label: 'Laporan', ikon: Calculator },
]

const KEPALA: Record<Tab, { eyebrow: string; judul: string; teks: string }> = {
  bahan: {
    eyebrow: 'Bahan produksi',
    judul: 'Daftar Bahan',
    teks: 'Isi kategori, nama, kode, harga dan kuantitas bahan. Setiap yang disimpan langsung muncul di daftar bawah.',
  },
  produksi: {
    eyebrow: 'Produksi harian',
    judul: 'Produksi',
    teks:
      'Buat template barang dari daftar bahan, lalu catat berapa yang jadi hari ini. Biaya pokok per barang dihitung sendiri.',
  },
  pengiriman: {
    eyebrow: 'Barang berangkat',
    judul: 'Data Pengiriman',
    teks:
      'Catat jumlah barang yang dikirim ke pembeli. Bahan yang dipilih di template packing akan dipotong dari stok sumbernya.',
  },
  return: {
    eyebrow: 'Return barang',
    judul: 'Data Return',
    teks:
      'Pilih kiriman dan jumlah barang return, lalu tentukan tindakan tiap bahan: simpan stok, buang, atau perbaiki. Komposisinya muncul sendiri dan yang dibuang tercatat di Data Rejeck Bahan.',
  },
  laporan: {
    eyebrow: 'Uang masuk',
    judul: 'Laporan Omset',
    teks:
      'Lihat omset, HPP, dan biaya operasional tercatat untuk 7 hari terakhir, bulan ini, atau rentang sendiri.',
  },
  absensi: {
    eyebrow: 'Karyawan & gaji',
    judul: 'Absensi Karyawan',
    teks: 'Atur nama, cara bayar, dan divisi pegawai. Catat kehadiran karyawan Bulanan dan Campuran setiap hari.'
  },
  'biaya-operasional': {
    eyebrow: 'Uang keluar',
    judul: 'Biaya Operasional',
    teks: 'Catat gaji dan biaya usaha. Gaji Bulanan dihitung dari absensi. Gaji Borongan, Harian, dan Campuran diisi nama dan nominalnya di sini.'
  },
  'rekap-gaji': {
    eyebrow: 'Gaji karyawan',
    judul: 'Rekap Gaji',
    teks: 'Rekap gaji bulanan per karyawan dari absensi dan catatan biaya operasional. Pilih bulan atau rentang tanggal untuk melihat rinciannya.'
  },
  'laporan-beli': {
    eyebrow: 'Uang keluar',
    judul: 'Laporan Pembelian',
    teks:
      'Lihat semua barang yang masuk dari Tambah Stok: jumlah dan nominalnya per hari, per minggu, atau per bulan.',
  },
  keluar: {
    eyebrow: 'Pergerakan stok',
    judul: 'Laporan Gabungan',
    teks:
      'Lihat pemakaian bahan dan packing, barang yang dikirim, penyesuaian stok, rejeck, dan rugi return dalam satu laporan. Pilih periode lalu unduh rincian untuk Excel.',
  },
  'packing-keluar': {
    eyebrow: 'Packing terpakai',
    judul: 'Pengeluaran Packing',
    teks:
      'Catat packing yang dipakai di luar template, kurangi stok packing, dan lihat nilainya per hari, minggu, atau bulan.',
  },
  rejeck: {
    eyebrow: 'Bahan cacat',
    judul: 'Data Rejeck Bahan',
    teks:
      'Catat bahan yang cacat atau dibuang. Stok gudang langsung terpotong dan ruginya dihitung dari harga bahan saat itu.',
  },
  tutorial: {
    eyebrow: 'Panduan penggunaan',
    judul: 'Tutorial',
    teks: 'Pilih poin untuk melihat langkah penggunaan dan membuka menu yang berkaitan.',
  },
}

function formatHariIni() {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date())
}

// Aplikasi gudang sering ditinggal menyala melewati tengah malam. Tanggal di kepala halaman
// harus ikut berganti sendiri, kalau tidak isian memakai hari baru sementara kepalanya
// masih menunjuk kemarin.
function pakaiHariIni() {
  const [hari, setHari] = useState(formatHariIni)
  useEffect(() => {
    const jeda = window.setInterval(() => setHari(formatHariIni()), 60 * 1000)
    return () => window.clearInterval(jeda)
  }, [])
  return hari
}

function Lambang() {
  return (
    <span className="merek-lambang" aria-hidden>
      N
    </span>
  )
}

function Merek({ sub = 'Gudang online shop' }: { sub?: string }) {
  return (
    <div className="merek">
      <Lambang />
      <div>
        <p className="merek-nama">Namu Store</p>
        <p className="merek-sub">{sub}</p>
      </div>
    </div>
  )
}

// Galat login yang tidak dikenal hampir selalu berarti servernya belum terjangkau. Operator
// cukup tahu harus mencoba lagi, tidak perlu membaca istilah teknis dari layanan akun.
const galatMasuk = (pesan: string) =>
  gagalTersambung(pesan) ? 'Server belum bisa dihubungi. Periksa koneksi lalu coba lagi.' : pesan

function pesanMasuk(pesan: string) {
  if (pesan.includes('Invalid login credentials')) return 'Email atau kata sandi salah.'
  if (pesan.includes('Email not confirmed')) return 'Email ini belum dikonfirmasi.'
  return galatMasuk(pesan)
}

function pesanDaftar(pesan: string) {
  const teks = pesan.toLowerCase()
  if (teks.includes('already registered')) return 'Email ini tidak bisa dipakai. Coba masuk atau pakai email lain.'
  if (teks.includes('password should be at least') || teks.includes('weak_password')) {
    return 'Kata sandi minimal 8 karakter.'
  }
  if (teks.includes('email_address_invalid') || teks.includes('unable to validate email')) {
    return 'Format email tidak valid.'
  }
  if (teks.includes('rate limit')) return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.'
  return galatMasuk(pesan)
}

export default function App() {
  const [session, setSession] = useState<Session | null>(DEMO ? SESI_DEMO : null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [cek, setCek] = useState<'memuat' | 'ada' | 'belum' | 'menunggu'>('memuat')
  const [tab, setTab] = useState<Tab>('bahan')
  const [kirimanAwal, setKirimanAwal] = useState<string | null>(null)
  const [pesan, setPesan] = useState('')

  useEffect(() => pasangTabelHp(), [])
  const [namaKlaim, setNamaKlaim] = useState('')
  const [kodePemilik, setKodePemilik] = useState('')
  // Naik setiap keputusan izin disimpan, supaya halaman yang sedang terbuka memuat ulang datanya.
  // Ditaruh bersama state lain, sebelum layar masuk yang punya early return.
  const [versiIzin, setVersiIzin] = useState(0)
  const [tutorialBaru, setTutorialBaru] = useState(false)
  const [mode, setMode] = useState<'masuk' | 'daftar'>('masuk')
  const [sibuk, setSibuk] = useState(false)
  const [merestore, setMerestore] = useState(false)
  const [menuHp, setMenuHp] = useState(false)
  // APK Android tidak punya jembatan cadangan Electron, jadi "Restore data" tidak bisa dipakai.
  const diAndroid = Capacitor.isNativePlatform()
  const tutupMenuHp = useRef<HTMLButtonElement>(null)
  const tanggalHariIni = pakaiHariIni()

  useEffect(() => {
    try {
      const terakhir = Number(localStorage.getItem('namu-tutorial-terakhir') || '0')
      if (terakhir < PANDUAN.length) setTutorialBaru(true)
    } catch {}
  }, [])

  useEffect(() => {
    if (tab !== 'tutorial') return
    try {
      localStorage.setItem('namu-tutorial-terakhir', String(PANDUAN.length))
    } catch {}
    setTutorialBaru(false)
  }, [tab])
  const versiProfil = useRef(0)

  // Menu ponsel ditutup dengan Escape dan mengunci gulir latar selama terbuka.
  useEffect(() => {
    if (!menuHp) return
    tutupMenuHp.current?.focus()
    const tekan = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuHp(false)
    }
    const gulir = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', tekan)
    return () => {
      document.body.style.overflow = gulir
      window.removeEventListener('keydown', tekan)
    }
  }, [menuHp])

  // Tombol Return di Data Pengiriman melompat ke Data Return dengan pengiriman itu terpilih.
  const bukaReturn = useCallback((id: string) => {
    setKirimanAwal(id)
    setTab('return')
  }, [])
  const kirimanSudahDipakai = useCallback(() => setKirimanAwal(null), [])

  // Launcher demo lokal: muat data dari cadangan D:\Data Namu Store saat pertama kali dibuka.
  useEffect(() => {
    if (!DEMO) return
    if (!window.namuDemo?.pakaiBackup) return
    try {
      if (sessionStorage.getItem('namu-demo-pakai-backup') === '1') return
    } catch {}
    let adaData = false
    try {
      adaData = !!localStorage.getItem(KUNCI_DEMO)
    } catch {}
    try {
      sessionStorage.setItem('namu-demo-pakai-backup', '1')
    } catch {}
    if (adaData) return
    void (async () => {
      try {
        const hasil = await window.namuDemo?.restore?.()
        if (hasil?.ok && hasil.data) {
          localStorage.setItem(KUNCI_DEMO, JSON.stringify(hasil.data))
          window.location.reload()
        }
      } catch {}
    })()
  }, [])

  useEffect(() => {
    if (DEMO) return
    let hidup = true
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      if (hidup && !DEMO) setSession(s)
    })
    void supabase.auth.getSession().then(({ data: d }) => {
      if (hidup && !DEMO) setSession((lama) => lama ?? d.session)
    })
    return () => {
      hidup = false
      data.subscription.unsubscribe()
    }
  }, [])

  const muatProfil = useCallback(async (uid: string) => {
    const versi = ++versiProfil.current
    setCek('memuat')
    const { data, error } = await supabase.from('profil').select('nama,peran,aktif').eq('id', uid).maybeSingle()
    if (versi !== versiProfil.current) return
    if (error) {
      setPesan(pesanGalat(error, 'baca'))
      setCek('belum')
      return
    }
    setProfil(data as Profil | null)
    setCek(!data ? 'belum' : data.aktif ? 'ada' : 'menunggu')
  }, [])

  useEffect(() => {
    if (session) void muatProfil(session.user.id)
  }, [session, muatProfil])

  useEffect(() => {
    if (DEMO) return
    if (!profil?.aktif || profil.peran !== 'admin') return
    void jalankanCadangan()
    const jeda = window.setInterval(() => void jalankanCadangan(), 30 * 60 * 1000)
    return () => window.clearInterval(jeda)
  }, [profil])

  // APK memeriksa rilis baru sejak dibuka dan tiap 6 jam, sama seperti aplikasi desktop.
  // Di Electron dan peramban fungsi ini berhenti sendiri.
  useEffect(() => {
    void periksaPembaruanAndroid()
    const jeda = window.setInterval(() => void periksaPembaruanAndroid(), 6 * 60 * 60 * 1000)
    return () => window.clearInterval(jeda)
  }, [])

  async function masuk(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPesan('')
    setSibuk(true)
    const form = new FormData(e.currentTarget)
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')),
      password: String(form.get('password')),
    })
    setSibuk(false)
    setPesan(error ? pesanMasuk(error.message) : '')
  }

  async function daftar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPesan('')
    const form = new FormData(e.currentTarget)
    const nama = String(form.get('nama') || '').trim()
    const email = String(form.get('email') || '').trim()
    const sandi = String(form.get('password') || '')
    const ulangi = String(form.get('ulangi') || '')
    if (!nama) return setPesan('Isi namamu dulu.')
    if (sandi.length < 8) return setPesan('Kata sandi minimal 8 karakter.')
    if (sandi !== ulangi) return setPesan('Ulangi kata sandi belum sama.')

    setSibuk(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: sandi,
        options: { data: { nama } },
      })
      if (error) return setPesan(pesanDaftar(error.message))
      if (!data.session) {
        setMode('masuk')
        setPesan('Akun dibuat. Cek email untuk konfirmasi, lalu masuk.')
        return
      }
      if (!data.user) return setPesan('Akun dibuat, tetapi data pengguna tidak terbaca. Coba masuk.')
      setNamaKlaim(nama)
      await muatProfil(data.user.id)
    } catch (err) {
      setPesan(err instanceof Error ? err.message : 'Akun gagal dibuat.')
    } finally {
      setSibuk(false)
    }
  }

  function gantiMode(baru: 'masuk' | 'daftar') {
    setPesan('')
    setMode(baru)
  }

  function cobaDemo() {
    setPesan('')
    setSibuk(false)
    setCek('memuat')
    mulaiDemo()
    setSession(SESI_DEMO)
  }

  async function klaim(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPesan('')
    setSibuk(true)
    const { error } = await supabase.rpc('klaim_akun', {
      p_nama: namaKlaim.trim(),
      p_kode: kodePemilik.trim() || null,
    })
    setSibuk(false)
    if (error) {
      const teks = error.message.toLowerCase()
      if (teks.includes('kode pemilik salah')) return setPesan('Kode pemilik salah. Periksa lagi.')
      if (teks.includes('butuh kode pemilik')) return setPesan('Akun pertama butuh kode pemilik.')
      if (teks.includes('belum diatur')) return setPesan('Kode pemilik belum diatur di server.')
      return setPesan(pesanGalat(error))
    }
    setKodePemilik('')
    if (session) void muatProfil(session.user.id)
  }

  function keluar() {
    setPesan('')
    setProfil(null)
    setCek('memuat')
    setNamaKlaim('')
    setKodePemilik('')
    setMode('masuk')
    setSibuk(false)
    void supabase.auth.signOut()
  }

  if (!session) {
    return (
      <main className="masuk-layar">
        <div className="masuk-bingkai">
          <section className="masuk-cerita">
            <Merek />
            <div>
              <p className="eyebrow">Gudang online shop</p>
              <h1>
                Stok rapi,
                <br />
                pesanan <em>lancar.</em>
              </h1>
              <p className="pembuka">
                Namu Store mencatat bahan, produksi, pengiriman, return, dan rejeck. Angka stok dihitung dari catatan
                itu, bukan diketik ulang.
              </p>
            </div>
            <ul className="masuk-poin">
              <li>
                <ShieldCheck size={16} /> Catatan produksi permanen, tidak bisa dihapus
              </li>
              <li>
                <Layers size={16} /> Stok bahan, stok packing, dan stok barang jadi terpisah rapi
              </li>
              <li>
                <Search size={16} /> Pilih barang cukup dengan mengetik nama atau kode
              </li>
            </ul>
          </section>

          <section className="kaca masuk-kartu">
            <div className="masuk-merek-hp">
              <Merek sub="Gudang online shop" />
            </div>
            <div>
              <h2>{mode === 'masuk' ? 'Masuk ke gudang' : 'Buat akun baru'}</h2>
              <p className="masuk-sub">
                {mode === 'masuk'
                  ? 'Gunakan akun yang diberikan admin toko.'
                  : 'Pemilik toko memakai kode pemilik untuk akun admin pertama. Akun lain menunggu persetujuan admin.'}
              </p>
            </div>

            {mode === 'masuk' ? (
              <form className="flex flex-col gap-3" onSubmit={masuk}>
                <label className="ruas">
                  <span className="label">Email</span>
                  <input
                    name="email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="username"
                    placeholder="nama@toko.com"
                    className="isian"
                  />
                </label>
                <label className="ruas">
                  <span className="label">Kata sandi</span>
                  <input
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="isian"
                  />
                </label>
                {pesan && (
                  <p role="alert" className="pesan pesan-salah">
                    {pesan}
                  </p>
                )}
                <button className="tombol tombol-utama mt-1 w-full" type="submit" disabled={sibuk}>
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
                  {sibuk ? 'Memeriksa…' : 'Masuk'}
                </button>
              </form>
            ) : (
              <form className="flex flex-col gap-3" onSubmit={daftar}>
                <label className="ruas">
                  <span className="label">Nama lengkap</span>
                  <input
                    name="nama"
                    required
                    autoFocus
                    autoComplete="name"
                    placeholder="Mis. Sari"
                    className="isian"
                  />
                </label>
                <label className="ruas">
                  <span className="label">Email</span>
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="nama@toko.com"
                    className="isian"
                  />
                </label>
                <label className="ruas">
                  <span className="label">Kata sandi</span>
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter"
                    className="isian"
                  />
                </label>
                <label className="ruas">
                  <span className="label">Ulangi kata sandi</span>
                  <input
                    name="ulangi"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Ketik ulang kata sandi"
                    className="isian"
                  />
                </label>
                {pesan && (
                  <p role="alert" className="pesan pesan-salah">
                    {pesan}
                  </p>
                )}
                <button className="tombol tombol-utama mt-1 w-full" type="submit" disabled={sibuk}>
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                  {sibuk ? 'Membuat akun…' : 'Buat akun'}
                </button>
              </form>
            )}

            <p className="masuk-catatan">
              {mode === 'masuk' ? (
                'Akun dibuat oleh pemilik toko. Minta email dan sandi kepadanya.'
              ) : (
                <>
                  Sudah punya akun?{' '}
                  <button type="button" onClick={() => gantiMode('masuk')} className="tautan tautan-netral">
                    Masuk di sini
                  </button>
                </>
              )}
            </p>

            {mode === 'masuk' && (
              <>
                <div className="masuk-pisah" aria-hidden>
                  <span>atau</span>
                </div>
                <button type="button" className="tombol tombol-halus w-full" onClick={cobaDemo}>
                  <Eye size={16} />
                  Coba demo tanpa akun
                </button>
                <p className="masuk-catatan">
                  Demo berisi data contoh. Perubahan hanya tersimpan di perangkat ini dan tidak tersambung ke data toko.
                </p>
              </>
            )}

            <p className="masuk-catatan masuk-versi">Versi {VERSI_APP}</p>
          </section>
        </div>
      </main>
    )
  }

  if (cek === 'memuat') {
    return (
      <main className="masuk-layar">
        <section className="kaca masuk-kartu w-full max-w-sm items-center text-center">
          <Lambang />
          <div>
            <h2>Menyiapkan gudang</h2>
            <p className="masuk-sub">Sebentar, akunmu sedang dimuat.</p>
          </div>
          <Loader2 size={20} className="animate-spin self-center text-[var(--color-masuk)]" aria-label="Memuat akun" />
        </section>
      </main>
    )
  }

  if (cek === 'belum') {
    return (
      <main className="masuk-layar">
        <section className="kaca masuk-kartu w-full max-w-md">
          <Merek sub="Akun baru" />
          <div>
            <p className="eyebrow">Satu langkah lagi</p>
            <h1 className="mt-1">Daftarkan akun ini</h1>
            <p className="masuk-sub">
              {session.user.email} sudah bisa masuk. Isi namamu untuk menyelesaikan pendaftaran.
            </p>
          </div>
          <p className="kaca-dalam px-3 py-2.5 text-xs leading-relaxed text-[var(--tinta-lembut)]">
            Kalau belum ada admin sama sekali, akun pertama wajib memakai <strong>kode pemilik</strong> dan langsung
            menjadi <strong>admin</strong>. Akun lain masuk sebagai <strong>staff</strong> dan baru bisa dipakai setelah
            disetujui admin.
          </p>
          <form className="flex flex-col gap-3" onSubmit={klaim}>
            <label className="ruas">
              <span className="label">Nama lengkap</span>
              <input
                required
                autoFocus
                value={namaKlaim}
                onChange={(e) => setNamaKlaim(e.target.value)}
                className="isian"
                placeholder="Mis. Sari"
              />
            </label>
            <label className="ruas">
              <span className="label">Kode pemilik (khusus admin pertama)</span>
              <input
                value={kodePemilik}
                onChange={(e) => setKodePemilik(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="isian mono"
                placeholder="Kosongkan bila akun staff"
              />
            </label>
            {pesan && (
              <p role="alert" className="pesan pesan-salah">
                {pesan}
              </p>
            )}
            <button type="submit" className="tombol tombol-utama w-full" disabled={sibuk}>
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
              {sibuk ? 'Mendaftarkan…' : 'Daftarkan akun'}
            </button>
          </form>
          <button type="button" onClick={keluar} className="tautan tautan-netral self-center">
            <LogOut size={13} /> Pakai akun lain
          </button>
        </section>
      </main>
    )
  }

  if (cek === 'menunggu') {
    return (
      <main className="masuk-layar">
        <section className="kaca masuk-kartu w-full max-w-md">
          <Merek sub="Menunggu persetujuan" />
          <div>
            <p className="eyebrow">Akun belum aktif</p>
            <h1 className="mt-1">Tunggu persetujuan admin</h1>
            <p className="masuk-sub">
              Akun {session.user.email} sudah terdaftar, tetapi belum diaktifkan. Minta pemilik toko mengaktifkan
              akunnya, lalu tekan <strong>Periksa lagi</strong> di bawah.
            </p>
          </div>
          <p className="kaca-dalam px-3 py-2.5 text-xs leading-relaxed text-[var(--tinta-lembut)]">
            Selama menunggu, akun ini belum bisa melihat atau mengubah data stok.
          </p>
          {pesan && (
            <p role="alert" className="pesan pesan-salah">
              {pesan}
            </p>
          )}
          <button
            type="button"
            onClick={() => void muatProfil(session.user.id)}
            className="tombol tombol-utama w-full"
          >
            <RefreshCw size={16} /> Periksa lagi
          </button>
          <button type="button" onClick={keluar} className="tautan tautan-netral self-center">
            <LogOut size={13} /> Keluar
          </button>
        </section>
      </main>
    )
  }

  const admin = profil?.peran === 'admin'
  const peranAktif: Peran = admin ? 'admin' : 'staff'
  const nama = profil?.nama || session.user.email || 'Namu'
  const inisial = nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0])
    .join('')
    .toUpperCase()

  async function restoreDemo() {
    if (merestore) return
    setMerestore(true)
    try {
      if (window.namuDemo?.pakaiBackup) {
        // Launcher demo lokal memakai cadangan sebagai sumber data, jadi tombol ini
        // memuat ulang dari cadangan terakhir.
        const hasil = await window.namuDemo?.restore?.()
        if (hasil?.ok && hasil.data) localStorage.setItem(KUNCI_DEMO, JSON.stringify(hasil.data))
      } else {
        // Demo biasa: kembalikan data contoh awal. Berkas foto dibersihkan, lalu data
        // simpanan dibuang supaya contoh dimuat ulang dari nol.
        await window.namuDemo?.reset?.()
        localStorage.removeItem(KUNCI_DEMO)
      }
    } catch {}
    window.location.reload()
  }

  function gantiPeranDemo(peran: PeranDemo) {
    if (peranDemo() === peran) return
    aturPeranDemo(peran)
    window.location.reload()
  }

  function keluarModeDemo() {
    keluarDemo()
    window.location.reload()
  }

  function muatUlangAplikasi() {
    muatUlangDenganKonfirmasi(
      () =>
        window.confirm(
          'Muat ulang aplikasi? Isian yang belum disimpan akan hilang. Simpan atau salin isian terlebih dahulu. Pilih Batal untuk tetap di halaman.',
        ),
      () => window.location.reload(),
    )
  }

  function resetDataDemo() {
    if (
      !window.confirm(
        'Reset data demo? Semua data bawaan (barang, karyawan, operasional, pengiriman, dll.) akan dikosongkan. Data yang Anda input tetap bisa dipulihkan lewat "Restore data". Lanjutkan?',
      )
    )
      return
    try {
      localStorage.setItem('namu-demo-kosong', '1')
      localStorage.removeItem(KUNCI_DEMO)
    } catch {}
    window.location.reload()
  }

  return (
    <div className={tab === 'laporan' ? 'app-shell cetak-laporan-omset' : 'app-shell'}>
      <aside className="kaca rail" aria-label="Navigasi utama">
        <Merek sub={DEMO ? 'Gudang · demo' : 'Gudang'} />

        <nav className="rail-nav" aria-label="Halaman">
          {TAB.map((t) => {
            const Ikon = t.ikon
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="nav-tombol"
                aria-current={tab === t.id ? 'page' : undefined}
              >
                <Ikon size={17} />
                <span className="min-w-0">
                  <span className="nav-label">{t.label}</span>
                  <span className="nav-sub">{t.sub}</span>
                </span>
                {t.id === 'tutorial' && tutorialBaru && (
                  <span className="chip chip-utama ml-auto text-xs">Baru</span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="rail-kaki">
          <div className="akun">
            <span className="avatar" aria-hidden>
              {inisial}
            </span>
            <div className="akun-teks min-w-0">
              <p className="akun-nama">{profil?.nama || session.user.email}</p>
              <span className="akun-peran">{admin ? 'Admin' : 'Staff input'}</span>
            </div>
          </div>
          {DEMO ? (
            <p className="demo-chip">
              <Info size={13} /> Demo lokal
            </p>
          ) : (
            <button type="button" onClick={keluar} className="tombol tombol-halus tombol-keluar">
              <LogOut size={14} />
              <span>Keluar</span>
            </button>
          )}
          <p className="rail-versi">Versi {VERSI_APP}</p>
        </div>
      </aside>

      <main className="isi">
        {DEMO && (
          <div className="demo-banner" role="status">
            <div className="demo-banner-teks">
              <span className="demo-lencana">Mode demo</span>
              <p>
                {DEMO_BAWAAN
                  ? 'Data contoh siap dipakai. Perubahan hanya tersimpan di perangkat ini dan tidak tersambung ke toko asli. Restore data mengembalikan data contoh awal.'
                  : diAndroid
                    ? 'Mode coba-coba berisi data contoh. Perubahan hanya tersimpan di HP ini dan tidak tersambung ke toko asli. Keluar demo kembali ke layar masuk.'
                    : 'Mode coba-coba berisi data contoh. Perubahan hanya tersimpan di perangkat ini dan tidak tersambung ke toko asli. Keluar demo kembali ke layar masuk; Restore data mengembalikan data contoh awal.'}
              </p>
            </div>
            <div className="demo-banner-aksi">
              <div className="flex items-center gap-1.5" role="group" aria-label="Peran simulasi demo">
                <button
                  type="button"
                  onClick={() => gantiPeranDemo('admin')}
                  aria-pressed={peranDemo() === 'admin'}
                  className={
                    peranDemo() === 'admin'
                      ? 'tombol tombol-utama tombol-kecil'
                      : 'tombol tombol-halus tombol-kecil'
                  }
                >
                  Master
                </button>
                <button
                  type="button"
                  onClick={() => gantiPeranDemo('staff')}
                  aria-pressed={peranDemo() === 'staff'}
                  className={
                    peranDemo() === 'staff'
                      ? 'tombol tombol-utama tombol-kecil'
                      : 'tombol tombol-halus tombol-kecil'
                  }
                >
                  Staff
                </button>
              </div>
              {!diAndroid && (
                <button
                  type="button"
                  className="tombol tombol-halus"
                  onClick={() => void restoreDemo()}
                  disabled={merestore}
                >
                  {merestore ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} Restore data
                </button>
              )}
              {!DEMO_BAWAAN && (
                <button type="button" className="tombol tombol-halus" onClick={keluarModeDemo}>
                  <LogOut size={14} /> Keluar demo
                </button>
              )}
            </div>
          </div>
        )}
        <header className="kepala-halaman">
          <div>
            <p className="eyebrow">{KEPALA[tab].eyebrow}</p>
            <h1 className="judul-halaman">{KEPALA[tab].judul}</h1>
            <p className="keterangan-halaman">{KEPALA[tab].teks}</p>
          </div>
          <div className="kepala-aksi flex flex-wrap items-center gap-2">
            <button type="button" className="tombol tombol-halus min-h-11" onClick={muatUlangAplikasi}>
              <RefreshCw size={16} /> Muat ulang
            </button>
            {DEMO && (
              <button type="button" className="tombol tombol-halus min-h-11" onClick={resetDataDemo}>
                <Trash2 size={16} /> Reset data
              </button>
            )}
            <p className="chip-tanggal tanggal-kepala">
              <CalendarDays size={14} /> {tanggalHariIni}
            </p>
          </div>
        </header>

        {!admin && (
          <p className="bantuan flex items-start gap-1.5">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" />
            Semua tombol Ubah dan Hapus hanya bisa dijalankan akun master; tekan tombolnya untuk minta izin lewat
            panel izin. Anda tetap bisa menambah catatan baru seperti kirim, return, rejeck, pemakaian packing manual,
            dan biaya operasional.
          </p>
        )}

        <KotakIzin peran={peranAktif} onSelesai={() => setVersiIzin((v) => v + 1)} />

        <div key={`${tab}-${versiIzin}`} className="halaman-masuk">
          {tab === 'bahan' && <DaftarBahan peran={peranAktif} />}
          {tab === 'produksi' && <Produksi peran={peranAktif} />}
          {tab === 'pengiriman' && <DataPengiriman bukaReturn={bukaReturn} peran={peranAktif} />}
          {tab === 'return' && (
            <DataReturn kirimanAwal={kirimanAwal} kirimanSudahDipakai={kirimanSudahDipakai} peran={peranAktif} />
          )}
          {tab === 'laporan' && <LaporanOmset />}
          {tab === 'absensi' && <AbsensiKaryawan peran={peranAktif} />}
          {tab === 'biaya-operasional' && <BiayaOperasional />}
          {tab === 'rekap-gaji' && <RekapGaji peran={peranAktif} onBukaMenu={(menu) => setTab(menu)} />}
          {tab === 'laporan-beli' && <LaporanPembelian />}
          {tab === 'keluar' && <LaporanKeluar />}
          {tab === 'packing-keluar' && <PengeluaranPacking />}
          {tab === 'rejeck' && <DataRejeck peran={peranAktif} />}
          {tab === 'tutorial' && <Tutorial onBukaMenu={(menu) => setTab(menu)} />}
        </div>
      </main>

      <nav className="nav-hp" aria-label="Navigasi cepat">
        {TAB_HP.map((t) => {
          const Ikon = t.ikon
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
            >
              <Ikon size={17} />
              <span>{t.label}</span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setMenuHp(true)}
          aria-expanded={menuHp}
          aria-controls="menu-hp"
          aria-haspopup="dialog"
        >
          <MenuIkon size={17} />
          <span>Menu</span>
        </button>
      </nav>

      {menuHp && (
        <div className="menu-hp" onClick={() => setMenuHp(false)}>
          <div
            id="menu-hp"
            className="menu-hp-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="menu-hp-judul"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="menu-hp-kepala">
              <h2 id="menu-hp-judul" className="bagian-judul">
                Semua menu
              </h2>
              <button
                ref={tutupMenuHp}
                type="button"
                className="tombol tombol-halus"
                onClick={() => setMenuHp(false)}
                aria-label="Tutup menu"
              >
                <X size={16} /> Tutup
              </button>
            </div>
            <div className="menu-hp-daftar">
              {TAB.map((t) => {
                const Ikon = t.ikon
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="nav-tombol"
                    aria-current={tab === t.id ? 'page' : undefined}
                    onClick={() => {
                      setTab(t.id)
                      setMenuHp(false)
                    }}
                  >
                    <Ikon size={17} />
                    <span className="nav-label">{t.label}</span>
                    {t.id === 'tutorial' && tutorialBaru && (
                      <span className="chip chip-utama ml-auto text-xs">Baru</span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
