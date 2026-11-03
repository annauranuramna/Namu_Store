import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  ArrowLeftRight,
  Boxes,
  Calculator,
  CalendarDays,
  Info,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from './lib/supabase'
import { DEMO, KUNCI_DEMO } from './lib/mode'
import { jalankanCadangan } from './lib/cadangan'
import InputMutasi from './pages/InputMutasi'
import DaftarBarang from './pages/DaftarBarang'
import DataProduksi from './pages/DataProduksi'
import PengaturanGudang from './pages/PengaturanGudang'

type Profil = { nama: string; peran: 'admin' | 'staff'; aktif: boolean }
type Tab = 'input' | 'barang' | 'produksi' | 'gudang'

const SESI_DEMO = {
  user: { id: 'demo-admin', email: 'demo@namustore.local' },
} as unknown as Session

const TAB: { id: Tab; label: string; sub: string; ikon: LucideIcon; adminSaja?: boolean }[] = [
  { id: 'input', label: 'Input stok', sub: 'Masuk, keluar, pindah', ikon: ArrowLeftRight },
  { id: 'barang', label: 'Barang', sub: 'Tambah, ubah, hapus', ikon: Boxes },
  { id: 'produksi', label: 'Data produksi', sub: 'Isi barang & biaya pokok', ikon: Calculator, adminSaja: true },
  { id: 'gudang', label: 'Gudang & rak', sub: 'Atur lokasi', ikon: Warehouse, adminSaja: true },
]

const KEPALA: Record<Tab, { eyebrow: string; judul: string; teks: string }> = {
  input: {
    eyebrow: 'Pergerakan stok',
    judul: 'Input stok',
    teks: 'Pilih barang, tentukan rak, lalu simpan. Setiap perubahan masuk ke riwayat.',
  },
  barang: {
    eyebrow: 'Master data',
    judul: 'Daftar barang',
    teks: 'Tambah barang, ubah datanya, atau hapus yang salah. Kode barang terkunci setelah dibuat.',
  },
  produksi: {
    eyebrow: 'Biaya pokok',
    judul: 'Data produksi',
    teks: 'Isi bahan pembentuk satu barang jadi. Biaya satu barang dihitung dari harga beli tiap bahan.',
  },
  gudang: {
    eyebrow: 'Lokasi',
    judul: 'Gudang & rak',
    teks: 'Atur gudang dan rak tempat barang disimpan. Hanya admin yang bisa mengubah.',
  },
}

const tanggalHariIni = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
}).format(new Date())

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

function pesanMasuk(pesan: string) {
  if (pesan.includes('Invalid login credentials')) return 'Email atau kata sandi salah.'
  if (pesan.includes('Email not confirmed')) return 'Email ini belum dikonfirmasi.'
  return pesan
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
  return pesan
}

export default function App() {
  const [session, setSession] = useState<Session | null>(DEMO ? SESI_DEMO : null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [cek, setCek] = useState<'memuat' | 'ada' | 'belum' | 'menunggu'>('memuat')
  const [tab, setTab] = useState<Tab>('barang')
  const [pesan, setPesan] = useState('')
  const [namaKlaim, setNamaKlaim] = useState('')
  const [kodePemilik, setKodePemilik] = useState('')
  const [mode, setMode] = useState<'masuk' | 'daftar'>('masuk')
  const [sibuk, setSibuk] = useState(false)
  const [mereset, setMereset] = useState(false)
  const versiProfil = useRef(0)

  useEffect(() => {
    if (DEMO) return
    let hidup = true
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      if (hidup) setSession(s)
    })
    void supabase.auth.getSession().then(({ data: d }) => {
      if (hidup) setSession((lama) => lama ?? d.session)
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
      setPesan(error.message)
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
      return setPesan(error.message)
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
                Namu Store mencatat setiap barang masuk, keluar, dan pindah rak. Angka stok dihitung dari riwayat,
                bukan diketik ulang.
              </p>
            </div>
            <ul className="masuk-poin">
              <li>
                <ShieldCheck size={16} /> Riwayat terkunci, tidak bisa dihapus
              </li>
              <li>
                <Layers size={16} /> Stok per rak dan per gudang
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
                <>
                  Belum punya akun?{' '}
                  <button type="button" onClick={() => gantiMode('daftar')} className="tautan tautan-netral">
                    Buat akun baru
                  </button>
                </>
              ) : (
                <>
                  Sudah punya akun?{' '}
                  <button type="button" onClick={() => gantiMode('masuk')} className="tautan tautan-netral">
                    Masuk di sini
                  </button>
                </>
              )}
            </p>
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
              Akun {session.user.email} sudah terdaftar, tetapi belum bisa membuka gudang. Minta admin toko
              menyetujui akunmu di menu <strong>Gudang &amp; rak → Pengguna</strong>.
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
  const nama = profil?.nama || session.user.email || 'Namu'
  const inisial = nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0])
    .join('')
    .toUpperCase()

  async function resetDemo() {
    if (mereset) return
    setMereset(true)
    try {
      localStorage.removeItem(KUNCI_DEMO)
      await window.namuDemo?.reset()
    } catch {}
    window.location.reload()
  }

  return (
    <div className="app-shell">
      <aside className="kaca rail" aria-label="Navigasi utama">
        <Merek sub={DEMO ? 'Gudang · demo' : 'Gudang'} />

        <nav className="rail-nav" aria-label="Halaman">
          {TAB.filter((t) => !t.adminSaja || admin).map((t) => {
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
              <Info size={13} /> Data contoh lokal
            </p>
          ) : (
            <button type="button" onClick={keluar} className="tombol tombol-halus tombol-keluar">
              <LogOut size={14} />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </aside>

      <main className="isi">
        {DEMO && (
          <div className="demo-banner" role="status">
            <div className="demo-banner-teks">
              <span className="demo-lencana">Mode demo</span>
              <p>
                Semua data dan foto yang kamu masukkan disimpan di perangkat ini saja, tidak ke Google Drive dan
                tidak tersambung ke toko asli. Tekan Reset data untuk kembali ke contoh awal.
              </p>
            </div>
            <button
              type="button"
              className="tombol tombol-halus"
              onClick={() => void resetDemo()}
              disabled={mereset}
            >
              {mereset ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} Reset data
            </button>
          </div>
        )}
        <header className="kepala-halaman">
          <div>
            <p className="eyebrow">{KEPALA[tab].eyebrow}</p>
            <h1 className="judul-halaman">{KEPALA[tab].judul}</h1>
            <p className="keterangan-halaman">{KEPALA[tab].teks}</p>
          </div>
          <p className="chip-tanggal tanggal-kepala">
            <CalendarDays size={14} /> {tanggalHariIni}
          </p>
        </header>

        <div key={tab} className="halaman-masuk">
          {tab === 'input' && <InputMutasi uid={session.user.id} admin={admin} />}
          {tab === 'barang' && (
            <DaftarBarang admin={admin} uid={session.user.id} onBukaGudang={() => setTab('gudang')} />
          )}
          {tab === 'produksi' && admin && <DataProduksi />}
          {tab === 'gudang' && admin && <PengaturanGudang uid={session.user.id} />}
        </div>
      </main>
    </div>
  )
}
