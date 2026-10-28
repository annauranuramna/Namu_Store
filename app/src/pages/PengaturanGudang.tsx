import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  CheckCircle2,
  CircleAlert,
  Cloud,
  CloudOff,
  ExternalLink,
  FolderOpen,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Warehouse,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { DEMO } from '../lib/mode'
import { angka } from '../lib/format'
import { bukaFolderCadangan, jalankanCadangan, statusCadangan, tanggalIndonesia } from '../lib/cadangan'
import type { StatusCadangan } from '../lib/cadangan'
import {
  bukaFolderGoogleDrive,
  putuskanGoogleDrive,
  sambungkanGoogleDrive,
  simpanKonfigurasiGoogleDrive,
  sinkronFotoDrive,
  statusGoogleDrive,
} from '../lib/drive'
import type { StatusGoogleDrive } from '../lib/drive'

type Gudang = { id: string; kode: string; nama: string; alamat: string; aktif: boolean }
type Lokasi = { id: string; gudang_id: string; kode: string; label: string }
type Pengguna = { id: string; nama: string; peran: 'admin' | 'staff'; aktif: boolean }
type Pesan = { nada: 'ok' | 'salah'; teks: string }
type CalonHapus = { g: Gudang; rak: number; mutasi: number }

export default function PengaturanGudang({ uid }: { uid: string }) {
  const [gudang, setGudang] = useState<Gudang[]>([])
  const [lokasi, setLokasi] = useState<Lokasi[]>([])
  const [pengguna, setPengguna] = useState<Pengguna[]>([])
  const [g, setG] = useState({ kode: '', nama: '', alamat: '' })
  const [l, setL] = useState({ gudang_id: '', kode: '', label: '' })
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [cadangan, setCadangan] = useState<StatusCadangan | null>(null)
  const [pesanCadangan, setPesanCadangan] = useState<Pesan | null>(null)
  const [sibukCadangan, setSibukCadangan] = useState(false)
  const [drive, setDrive] = useState<StatusGoogleDrive | null>(null)
  const [pesanDrive, setPesanDrive] = useState<Pesan | null>(null)
  const [sibukDrive, setSibukDrive] = useState<'masuk' | 'keluar' | 'sinkron' | 'folder' | 'simpan' | ''>('')
  const [kredensial, setKredensial] = useState({ id: '', secret: '' })
  const [calonHapus, setCalonHapus] = useState<CalonHapus | null>(null)
  const [sibukHapus, setSibukHapus] = useState(false)
  const [memeriksaHapus, setMemeriksaHapus] = useState('')
  const [mengaktifkan, setMengaktifkan] = useState('')
  const [pesanPengguna, setPesanPengguna] = useState<Pesan | null>(null)
  const [sibukPengguna, setSibukPengguna] = useState('')

  const muat = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('gudang').select('id,kode,nama,alamat,aktif').order('kode'),
      supabase.from('lokasi').select('id,gudang_id,kode,label').order('kode'),
      supabase.from('profil').select('id,nama,peran,aktif').order('nama'),
    ])
    if (a.error) return setPesan({ nada: 'salah', teks: a.error.message })
    if (b.error) return setPesan({ nada: 'salah', teks: b.error.message })
    if (c.error) return setPesan({ nada: 'salah', teks: c.error.message })
    setGudang(a.data ?? [])
    setLokasi(b.data ?? [])
    setPengguna((c.data ?? []) as Pengguna[])
    setL((lama) => {
      const aktif = (a.data ?? []).filter((x) => x.aktif)
      const masih = aktif.some((x) => x.id === lama.gudang_id)
      return { ...lama, gudang_id: masih ? lama.gudang_id : (aktif[0]?.id ?? '') }
    })
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const muatStatusCadangan = useCallback(async () => {
    if (DEMO) return
    setCadangan(await statusCadangan())
  }, [])

  useEffect(() => {
    void muatStatusCadangan()
  }, [muatStatusCadangan])

  useEffect(() => {
    if (DEMO) return
    let hidup = true
    void statusGoogleDrive().then((s) => {
      if (hidup) setDrive(s)
    })
    return () => {
      hidup = false
    }
  }, [])

  async function simpanKredensial(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (sibukDrive) return
    setSibukDrive('simpan')
    setPesanDrive(null)
    const hasil = await simpanKonfigurasiGoogleDrive(kredensial.id, kredensial.secret)
    if (hasil.status) setDrive(hasil.status)
    else setDrive(await statusGoogleDrive())
    if (hasil.ok) {
      setKredensial({ id: '', secret: '' })
      setPesanDrive({ nada: 'ok', teks: 'Client ID tersimpan. Sekarang sambungkan akun Google Drive.' })
    } else {
      setPesanDrive({ nada: 'salah', teks: hasil.pesan })
    }
    await muatStatusCadangan()
    setSibukDrive('')
  }

  async function sambungkanDrive() {
    if (sibukDrive) return
    setSibukDrive('masuk')
    setPesanDrive(null)
    const hasil = await sambungkanGoogleDrive()
    if (hasil.status) setDrive(hasil.status)
    else setDrive(await statusGoogleDrive())
    if (!hasil.ok) {
      setPesanDrive({ nada: 'salah', teks: hasil.pesan })
    } else if (hasil.pesan) {
      setPesanDrive({ nada: 'salah', teks: hasil.pesan })
    } else {
      setPesanDrive({ nada: 'ok', teks: 'Google Drive tersambung.' })
      window.dispatchEvent(new Event('namu-foto-siap'))
    }
    await muatStatusCadangan()
    setSibukDrive('')
  }

  async function putuskanDrive() {
    if (sibukDrive) return
    setSibukDrive('keluar')
    setPesanDrive(null)
    const hasil = await putuskanGoogleDrive()
    if (hasil.status) setDrive(hasil.status)
    else setDrive(await statusGoogleDrive())
    setPesanDrive({
      nada: hasil.ok ? 'ok' : 'salah',
      teks: hasil.ok ? 'Akun Google sudah diputuskan. Foto di Drive tetap aman.' : hasil.pesan || 'Google Drive gagal diputuskan.',
    })
    await muatStatusCadangan()
    setSibukDrive('')
  }

  async function sinkronkanFoto() {
    if (sibukDrive) return
    setSibukDrive('sinkron')
    setPesanDrive(null)
    const hasil = await sinkronFotoDrive()
    setPesanDrive({
      nada: hasil.ok ? 'ok' : 'salah',
      teks: hasil.ok
        ? `Sinkron selesai. ${hasil.diunduh} foto diunduh, ${hasil.diunggah} diunggah.`
        : hasil.pesan,
    })
    setDrive(await statusGoogleDrive())
    window.dispatchEvent(new Event('namu-foto-siap'))
    setSibukDrive('')
  }

  async function bukaDrive(jenis: 'akar' | 'foto' | 'cadangan') {
    if (sibukDrive) return
    setSibukDrive('folder')
    setPesanDrive(null)
    const hasil = await bukaFolderGoogleDrive(jenis)
    if (!hasil.ok) setPesanDrive({ nada: 'salah', teks: hasil.pesan })
    setSibukDrive('')
  }

  async function cadangkanSekarang() {
    if (sibukCadangan) return
    setSibukCadangan(true)
    setPesanCadangan(null)
    try {
      const hasil = await jalankanCadangan(true)
      if (!hasil) {
        setPesanCadangan({ nada: 'salah', teks: 'Cadangan hanya bisa dijalankan dari aplikasi desktop.' })
      } else {
        setPesanCadangan({ nada: hasil.ok ? 'ok' : 'salah', teks: hasil.pesan })
      }
    } catch (e) {
      setPesanCadangan({
        nada: 'salah',
        teks: e instanceof Error ? e.message : 'Cadangan gagal dijalankan.',
      })
    }
    await muatStatusCadangan()
    setSibukCadangan(false)
  }

  async function bukaCadangan() {
    const hasil = await bukaFolderCadangan()
    if (!hasil.ok) setPesanCadangan({ nada: 'salah', teks: hasil.pesan })
  }

  async function tambahGudang(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPesan(null)
    const { error } = await supabase.from('gudang').insert({
      kode: g.kode.trim().toUpperCase(),
      nama: g.nama.trim(),
      alamat: g.alamat.trim(),
    })
    if (error) {
      return setPesan({
        nada: 'salah',
        teks: error.code === '23505' ? 'Kode gudang itu sudah dipakai.' : error.message,
      })
    }
    setG({ kode: '', nama: '', alamat: '' })
    setPesan({ nada: 'ok', teks: 'Gudang tersimpan.' })
    void muat()
  }

  async function tambahLokasi(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPesan(null)
    if (!l.gudang_id) return setPesan({ nada: 'salah', teks: 'Pilih gudang dulu.' })
    const { error } = await supabase.from('lokasi').insert({
      gudang_id: l.gudang_id,
      kode: l.kode.trim().toUpperCase(),
      label: l.label.trim(),
    })
    if (error) {
      return setPesan({
        nada: 'salah',
        teks: error.code === '23505' ? 'Kode rak itu sudah dipakai di gudang ini.' : error.message,
      })
    }
    setL({ ...l, kode: '', label: '' })
    setPesan({ nada: 'ok', teks: 'Rak tersimpan.' })
    void muat()
  }

  async function mintaHapus(x: Gudang) {
    if (memeriksaHapus || sibukHapus) return
    setPesan(null)
    setMemeriksaHapus(x.id)
    try {
      const { count, error } = await supabase
        .from('mutasi')
        .select('id', { count: 'exact', head: true })
        .eq('gudang_id', x.id)
      if (error) {
        return setPesan({ nada: 'salah', teks: `Riwayat stok gagal diperiksa: ${error.message}` })
      }
      setCalonHapus({ g: x, rak: lokasi.filter((r) => r.gudang_id === x.id).length, mutasi: count ?? 0 })
    } finally {
      setMemeriksaHapus('')
    }
  }

  async function konfirmasiHapus() {
    if (!calonHapus || sibukHapus) return
    const { g, mutasi } = calonHapus
    setSibukHapus(true)
    setPesan(null)
    const { data, error } = await supabase.rpc('hapus_gudang', { p_id: g.id })
    setSibukHapus(false)
    setCalonHapus(null)
    if (error) {
      return setPesan({ nada: 'salah', teks: `Gudang gagal diproses: ${error.message}` })
    }
    const hasil = data as { dihapus?: boolean; rak?: number; mutasi?: number } | null
    if (hasil?.dihapus) {
      const rak = hasil.rak ?? 0
      setPesan({
        nada: 'ok',
        teks: rak ? `Gudang “${g.kode}” dan ${angka(rak)} rak dihapus permanen.` : `Gudang “${g.kode}” dihapus permanen.`,
      })
    } else {
      setPesan({
        nada: 'ok',
        teks: `Gudang “${g.kode}” dinonaktifkan. ${angka(hasil?.mutasi ?? mutasi)} catatan stoknya tetap utuh.`,
      })
    }
    void muat()
  }

  async function aktifkan(x: Gudang) {
    if (mengaktifkan) return
    setPesan(null)
    setMengaktifkan(x.id)
    const { error } = await supabase.from('gudang').update({ aktif: true }).eq('id', x.id)
    setMengaktifkan('')
    if (error) return setPesan({ nada: 'salah', teks: `Gudang gagal diaktifkan: ${error.message}` })
    setPesan({ nada: 'ok', teks: `Gudang “${x.kode}” aktif lagi.` })
    void muat()
  }

  async function ubahAktifPengguna(x: Pengguna, aktif: boolean) {
    if (sibukPengguna || (x.id === uid && !aktif)) return
    setPesanPengguna(null)
    setSibukPengguna(x.id)
    const { error } = await supabase.from('profil').update({ aktif }).eq('id', x.id)
    setSibukPengguna('')
    if (error) {
      return setPesanPengguna({ nada: 'salah', teks: `Akun gagal diubah: ${error.message}` })
    }
    setPesanPengguna({
      nada: 'ok',
      teks: aktif ? `Akun ${x.nama || 'itu'} disetujui.` : `Akun ${x.nama || 'itu'} dinonaktifkan.`,
    })
    void muat()
  }

  async function jadikanAdmin(x: Pengguna) {
    if (sibukPengguna || x.peran === 'admin' || !x.aktif) return
    setPesanPengguna(null)
    setSibukPengguna(x.id)
    const { error } = await supabase.from('profil').update({ peran: 'admin' }).eq('id', x.id)
    setSibukPengguna('')
    if (error) {
      return setPesanPengguna({ nada: 'salah', teks: `Akun gagal dijadikan admin: ${error.message}` })
    }
    setPesanPengguna({ nada: 'ok', teks: `Akun ${x.nama || 'itu'} sekarang admin.` })
    void muat()
  }

  const menunggu = pengguna.filter((x) => !x.aktif).length
  const penggunaUrut = [...pengguna].sort(
    (a, b) => Number(a.aktif) - Number(b.aktif) || (a.nama || '').localeCompare(b.nama || '', 'id'),
  )

  return (
    <div className="grid content-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-3">
      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div>
            <h2 className="bagian-judul">
              <Warehouse size={16} /> Daftar gudang
            </h2>
            <p className="bagian-sub">
              {gudang.length} gudang · {lokasi.length} rak terdaftar.
            </p>
          </div>
        </div>

        {gudang.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Warehouse size={20} />
            </span>
            <p className="kosong-judul">Belum ada gudang</p>
            <p className="kosong-teks">Buat gudang pertama, lalu tambahkan rak tempat barang disimpan.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {gudang.map((x) => {
              const rak = lokasi.filter((r) => r.gudang_id === x.id)
              return (
                <li key={x.id} className="kaca-dalam p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Warehouse size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold">
                          {x.kode}{' '}
                          <span className="font-medium text-[var(--tinta-lembut)]">— {x.nama}</span>
                        </p>
                        {x.alamat && (
                          <p className="mt-0.5 flex items-start gap-1 text-[0.7rem] text-[var(--tinta-samar)]">
                            <MapPin size={11} className="mt-0.5 flex-none" /> {x.alamat}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!x.aktif && <span className="chip chip-selisih">Nonaktif</span>}
                      <span className="chip chip-kaca">{rak.length} rak</span>
                      <button
                        type="button"
                        onClick={() => void mintaHapus(x)}
                        disabled={Boolean(memeriksaHapus) || sibukHapus}
                        className="tautan-ikon tautan-bahaya"
                        title="Hapus atau nonaktifkan gudang"
                        aria-label={`Hapus atau nonaktifkan gudang ${x.kode}`}
                      >
                        {memeriksaHapus === x.id ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <Trash2 size={15} />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {rak.length === 0 ? (
                      <p className="bantuan">Belum ada rak. Tambahkan lewat formulir di samping.</p>
                    ) : (
                      rak.map((r) => (
                        <span key={r.id} className="chip-rak">
                          <span className="mono font-semibold">{r.kode}</span>
                          {r.label && <span className="opacity-65">{r.label}</span>}
                        </span>
                      ))
                    )}
                  </div>
                  {!x.aktif && (
                    <button
                      type="button"
                      onClick={() => void aktifkan(x)}
                      disabled={Boolean(mengaktifkan)}
                      className="tautan mt-2"
                    >
                      {mengaktifkan === x.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <RotateCcw size={12} />
                      )}
                      {mengaktifkan === x.id ? 'Mengaktifkan…' : 'Aktifkan lagi'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-4 self-start xl:sticky xl:top-6 2xl:col-span-2">
        {pesan && (
          <p role="status" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
            {pesan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
            {pesan.teks}
          </p>
        )}

        <div className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Users size={15} />
              </span>
              <div>
                <h3 className="bagian-judul">Pengguna</h3>
                <p className="bagian-sub">Akun baru harus disetujui sebelum bisa membuka gudang.</p>
              </div>
            </div>
            <span className={`chip ${menunggu ? 'chip-selisih' : 'chip-masuk'}`}>
              {menunggu ? `${menunggu} menunggu` : 'Semua aktif'}
            </span>
          </div>

          {pesanPengguna && (
            <p role="status" className={`pesan ${pesanPengguna.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
              {pesanPengguna.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {pesanPengguna.teks}
            </p>
          )}

          {pengguna.length === 0 ? (
            <p className="bantuan">Belum ada akun.</p>
          ) : (
            <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
              {penggunaUrut.map((x) => (
                <li key={x.id} className="kaca-dalam flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {x.nama || 'Tanpa nama'}
                      {x.id === uid && (
                        <span className="ml-1.5 text-[0.68rem] font-medium text-[var(--tinta-samar)]">(kamu)</span>
                      )}
                    </p>
                    <p className="bantuan mt-0.5">
                      {x.peran === 'admin' ? 'Admin' : 'Staff input'} ·{' '}
                      {x.aktif ? 'Aktif' : 'Menunggu persetujuan'}
                    </p>
                  </div>
                  {x.id === uid ? (
                    <span className="chip chip-kaca">Akun ini</span>
                  ) : x.aktif ? (
                    sibukPengguna === x.id ? (
                      <span className="tautan">
                        <Loader2 size={13} className="animate-spin" /> Menyimpan…
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {x.peran === 'staff' && (
                          <button type="button" onClick={() => void jadikanAdmin(x)} className="tautan">
                            <ShieldCheck size={13} /> Jadikan admin
                          </button>
                        )}
                        <button type="button" onClick={() => void ubahAktifPengguna(x, false)} className="tautan">
                          <UserX size={13} /> Nonaktifkan
                        </button>
                      </div>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => void ubahAktifPengguna(x, true)}
                      disabled={Boolean(sibukPengguna)}
                      className="tombol tombol-utama tombol-mini"
                    >
                      {sibukPengguna === x.id ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />}
                      Setujui
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {DEMO && (
          <div className="kaca flex items-start gap-3 p-4 sm:p-5">
            <span className="ikon-petak" aria-hidden>
              <CloudOff size={15} />
            </span>
            <div>
              <h3 className="bagian-judul">Google Drive dimatikan di mode demo</h3>
              <p className="bagian-sub">
                Foto barang disimpan di perangkat demo ini saja. Cadangan dan unggahan ke Google Drive dimatikan, dan
                aplikasi ini tidak tersambung ke database toko asli.
              </p>
            </div>
          </div>
        )}

        {!DEMO && (
        <div className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Link2 size={15} />
              </span>
              <div>
                <h3 className="bagian-judul">Akun Google Drive</h3>
                <p className="bagian-sub">Foto dan cadangan disimpan di akun Google milik toko.</p>
              </div>
            </div>
            <span
              className={`chip ${
                !drive
                  ? 'chip-kaca'
                  : drive.mode === 'lokal'
                    ? 'chip-kaca'
                    : drive.tersambung
                      ? 'chip-masuk'
                      : 'chip-selisih'
              }`}
            >
              {!drive
                ? 'Memeriksa…'
                : drive.mode === 'lokal'
                  ? 'Mode uji'
                  : !drive.siap
                    ? 'Belum diatur'
                    : drive.tersambung
                      ? 'Tersambung'
                      : 'Belum tersambung'}
            </span>
          </div>

          {pesanDrive && (
            <p role="status" className={`pesan ${pesanDrive.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
              {pesanDrive.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {pesanDrive.teks}
            </p>
          )}

          {!drive ? (
            <p className="bantuan">Memeriksa sambungan Google Drive…</p>
          ) : drive.mode === 'lokal' ? (
            <p className="bantuan">
              Mode uji memakai folder lokal. Di aplikasi terpasang, foto dan cadangan masuk ke akun Google Drive.
            </p>
          ) : !drive.siap ? (
            <form onSubmit={(e) => void simpanKredensial(e)} className="flex flex-col gap-3">
              <p className="pesan pesan-salah">
                <CircleAlert size={15} />
                Google Drive belum diatur. Buat Client ID di Google Cloud, lalu tempel di bawah ini.
              </p>
              <label className="ruas">
                <span className="label">Client ID Google</span>
                <input
                  required
                  value={kredensial.id}
                  onChange={(e) => setKredensial({ ...kredensial, id: e.target.value })}
                  placeholder="xxxxx.apps.googleusercontent.com"
                  className="isian mono"
                  spellCheck={false}
                  autoComplete="off"
                />
              </label>
              <label className="ruas">
                <span className="label">Client Secret Google</span>
                <input
                  required
                  type="password"
                  value={kredensial.secret}
                  onChange={(e) => setKredensial({ ...kredensial, secret: e.target.value })}
                  placeholder="GOCSPX-…"
                  className="isian mono"
                  autoComplete="off"
                />
              </label>
              <button type="submit" disabled={sibukDrive === 'simpan'} className="tombol tombol-utama">
                {sibukDrive === 'simpan' ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
                {sibukDrive === 'simpan' ? 'Menyimpan…' : 'Simpan Client ID'}
              </button>
              <p className="bantuan">
                Disimpan terenkripsi di perangkat ini. Setelah tersimpan, tombol sambung akun Google akan muncul.
              </p>
            </form>
          ) : !drive.tersambung ? (
            <>
              <p className="bantuan">
                {drive.pesan || 'Sambungkan akun Google untuk menyimpan foto dan cadangan di Drive.'}
              </p>
              <button
                type="button"
                onClick={() => void sambungkanDrive()}
                disabled={Boolean(sibukDrive)}
                className="tombol tombol-utama"
              >
                {sibukDrive === 'masuk' ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />}
                {sibukDrive === 'masuk' ? 'Menunggu izin di browser…' : 'Sambungkan Google Drive'}
              </button>
              <p className="bantuan">
                Browser akan terbuka. Pilih akun Google toko, izinkan Namu Store, lalu kembali ke aplikasi ini.
              </p>
            </>
          ) : (
            <>
              <div className="kaca-dalam px-3 py-2.5">
                <p className="label">Akun tersambung</p>
                <p className="break-all text-sm font-semibold">{drive.akun || 'Akun Google'}</p>
                {drive.tersimpanAman === false && (
                  <p className="bantuan mt-1">
                    Sesi Google tidak bisa disimpan aman di perangkat ini. Sambungkan ulang setelah aplikasi ditutup.
                  </p>
                )}
              </div>
              <p className="bantuan flex items-start gap-1.5">
                <ShieldCheck size={13} className="mt-0.5 flex-none" />
                Aplikasi hanya bisa membuka file yang dibuatnya sendiri di Drive. Foto dan cadangan lain tidak
                tersentuh.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void bukaDrive('akar')}
                  disabled={Boolean(sibukDrive)}
                  className="tombol tombol-kaca"
                >
                  {sibukDrive === 'folder' ? <Loader2 size={15} className="animate-spin" /> : <ExternalLink size={15} />}
                  Buka Drive
                </button>
                <button
                  type="button"
                  onClick={() => void sinkronkanFoto()}
                  disabled={Boolean(sibukDrive)}
                  className="tombol tombol-kaca"
                >
                  {sibukDrive === 'sinkron' ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
                  {sibukDrive === 'sinkron' ? 'Menyinkronkan…' : 'Sinkronkan foto'}
                </button>
                <button
                  type="button"
                  onClick={() => void putuskanDrive()}
                  disabled={Boolean(sibukDrive)}
                  className="tombol tombol-halus"
                >
                  <CloudOff size={15} /> Putuskan
                </button>
              </div>
            </>
          )}
        </div>
        )}

        {!DEMO && (
        <div className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Cloud size={15} />
              </span>
              <div>
                <h3 className="bagian-judul">Cadangan Google Drive</h3>
                <p className="bagian-sub">Salinan data harian ke Drive, otomatis saat admin membuka aplikasi.</p>
              </div>
            </div>
            <span
              className={`chip ${
                !cadangan
                  ? 'chip-kaca'
                  : cadangan.mode === 'lokal'
                    ? 'chip-kaca'
                    : cadangan.tersambung
                      ? cadangan.hariIni
                        ? 'chip-masuk'
                        : 'chip-kaca'
                      : 'chip-selisih'
              }`}
            >
              {!cadangan
                ? 'Memeriksa…'
                : cadangan.mode === 'lokal'
                  ? 'Mode uji'
                  : !cadangan.tersambung
                    ? 'Belum tersambung'
                    : cadangan.hariIni
                      ? 'Hari ini siap'
                      : 'Belum hari ini'}
            </span>
          </div>

          {pesanCadangan && (
            <p role="status" className={`pesan ${pesanCadangan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
              {pesanCadangan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {pesanCadangan.teks}
            </p>
          )}

          {!cadangan ? (
            <p className="bantuan">Memeriksa folder cadangan…</p>
          ) : !cadangan.tersambung ? (
            <p className="pesan pesan-salah">
              <CloudOff size={15} />
              {cadangan.pesan || 'Google Drive belum tersambung.'}
            </p>
          ) : (
            <>
              {cadangan.pesan && (
                <p className="pesan pesan-salah">
                  <CircleAlert size={15} />
                  {cadangan.pesan}
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="kaca-dalam px-3 py-2.5">
                  <p className="label">Cadangan terakhir</p>
                  <p className="text-sm font-semibold">
                    {cadangan.terakhir ? tanggalIndonesia(cadangan.terakhir) : 'Belum ada'}
                  </p>
                </div>
                <div className="kaca-dalam px-3 py-2.5">
                  <p className="label">Tersimpan</p>
                  <p className="text-sm font-semibold">{cadangan.jumlahHari} hari</p>
                </div>
              </div>
              <p className="bantuan">
                Isi: barang, harga, stok, mutasi, gudang, rak, kategori, dan pengguna. Menyimpan 30 hari terakhir.
                {cadangan.tujuan === 'perangkat' ? ' Tersimpan di perangkat (mode uji).' : ' Tersimpan di Google Drive.'}
              </p>
              <p className="bantuan break-all">
                Folder hari ini: <span className="mono">{cadangan.folder}</span>
              </p>
            </>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void cadangkanSekarang()}
              disabled={sibukCadangan || !cadangan?.tersambung}
              className="tombol tombol-utama"
            >
              {sibukCadangan ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              {sibukCadangan ? 'Mencadangkan…' : 'Cadangkan sekarang'}
            </button>
            <button
              type="button"
              onClick={() => void bukaCadangan()}
              disabled={!cadangan?.tersambung}
              className="tombol tombol-kaca"
            >
              <FolderOpen size={15} /> Buka folder
            </button>
          </div>
        </div>
        )}

        <div className="grid gap-4 2xl:grid-cols-2">
          <form className="kaca flex flex-col gap-3 p-4 sm:p-5" onSubmit={tambahGudang}>
            <div className="bagian-kepala">
              <div>
                <h3 className="bagian-judul">
                  <Plus size={15} /> Gudang baru
                </h3>
                <p className="bagian-sub">Satu gudang bisa punya banyak rak.</p>
              </div>
            </div>
            <label className="ruas">
              <span className="label">Kode gudang</span>
              <input
                required
                value={g.kode}
                onChange={(e) => setG({ ...g, kode: e.target.value })}
                placeholder="UTAMA"
                className="isian mono uppercase"
              />
            </label>
            <label className="ruas">
              <span className="label">Nama gudang</span>
              <input
                required
                value={g.nama}
                onChange={(e) => setG({ ...g, nama: e.target.value })}
                placeholder="Gudang utama"
                className="isian"
              />
            </label>
            <label className="ruas">
              <span className="label">Alamat (opsional)</span>
              <input
                value={g.alamat}
                onChange={(e) => setG({ ...g, alamat: e.target.value })}
                placeholder="Boleh kosong"
                className="isian"
              />
            </label>
            <button type="submit" className="tombol tombol-utama w-full">
              <CheckCircle2 size={15} /> Simpan gudang
            </button>
          </form>

          <form className="kaca flex flex-col gap-3 p-4 sm:p-5" onSubmit={tambahLokasi}>
            <div className="bagian-kepala">
              <div>
                <h3 className="bagian-judul">
                  <Plus size={15} /> Rak baru
                </h3>
                <p className="bagian-sub">Kode rak muncul di setiap catatan stok.</p>
              </div>
            </div>
            <label className="ruas">
              <span className="label">Gudang</span>
              <select
                value={l.gudang_id}
                onChange={(e) => setL({ ...l, gudang_id: e.target.value })}
                className="isian"
              >
                <option value="">— pilih gudang —</option>
                {gudang
                  .filter((x) => x.aktif)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.kode} — {x.nama}
                    </option>
                  ))}
              </select>
            </label>
            <label className="ruas">
              <span className="label">Kode rak</span>
              <input
                required
                value={l.kode}
                onChange={(e) => setL({ ...l, kode: e.target.value })}
                placeholder="A-01-1"
                className="isian mono uppercase"
              />
            </label>
            <label className="ruas">
              <span className="label">Keterangan (opsional)</span>
              <input
                value={l.label}
                onChange={(e) => setL({ ...l, label: e.target.value })}
                placeholder="Mis. Rak depan"
                className="isian"
              />
            </label>
            <button type="submit" className="tombol tombol-utama w-full">
              <CheckCircle2 size={15} /> Simpan rak
            </button>
          </form>
        </div>
      </div>

      {calonHapus &&
        createPortal(
          <div
            className="modal-latar"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !sibukHapus) setCalonHapus(null)
            }}
          >
            <div className="kaca modal-panel" role="dialog" aria-modal="true" aria-labelledby="judul-hapus-gudang">
              <div className="bagian-kepala">
                <div className="min-w-0 flex-1">
                  <h2 id="judul-hapus-gudang" className="text-lg font-bold tracking-[-0.02em]">
                    {calonHapus.mutasi > 0
                      ? calonHapus.g.aktif
                        ? 'Nonaktifkan gudang?'
                        : 'Gudang sudah nonaktif'
                      : 'Hapus gudang permanen?'}
                  </h2>
                  <p className="bagian-sub">
                    {calonHapus.mutasi > 0
                      ? calonHapus.g.aktif
                        ? 'Riwayat stok tetap utuh. Gudang tidak bisa dipilih lagi saat input stok.'
                        : 'Riwayat stok tetap utuh. Aktifkan lagi bila gudang ini dipakai kembali.'
                      : 'Gudang dan raknya akan dihapus dan tidak bisa dikembalikan. Barang tidak ikut terhapus.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !sibukHapus && setCalonHapus(null)}
                  className="tautan-ikon"
                  aria-label="Tutup"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="kaca-dalam mt-3 p-3">
                <p className="text-sm font-semibold">
                  {calonHapus.g.kode} — {calonHapus.g.nama}
                </p>
                <p className="bantuan mt-1.5">
                  {calonHapus.mutasi > 0
                    ? `${angka(calonHapus.mutasi)} catatan stok tersimpan di gudang ini.`
                    : 'Belum ada catatan stok, jadi aman dihapus permanen.'}
                </p>
                {calonHapus.mutasi === 0 && calonHapus.rak > 0 && (
                  <p className="bantuan mt-1">{angka(calonHapus.rak)} rak ikut dihapus.</p>
                )}
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCalonHapus(null)}
                  disabled={sibukHapus}
                  className="tombol tombol-kaca"
                >
                  Batal
                </button>
                {calonHapus.mutasi > 0 && !calonHapus.g.aktif ? (
                  <button
                    type="button"
                    onClick={() => {
                      const x = calonHapus.g
                      setCalonHapus(null)
                      void aktifkan(x)
                    }}
                    className="tombol tombol-utama"
                  >
                    <RotateCcw size={15} /> Aktifkan lagi
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void konfirmasiHapus()}
                    disabled={sibukHapus}
                    className={`tombol ${calonHapus.mutasi > 0 ? 'tombol-utama' : 'tombol-bahaya'}`}
                  >
                    {sibukHapus ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : calonHapus.mutasi > 0 ? (
                      <Lock size={15} />
                    ) : (
                      <Trash2 size={15} />
                    )}
                    {sibukHapus ? 'Memproses…' : calonHapus.mutasi > 0 ? 'Nonaktifkan' : 'Hapus permanen'}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
