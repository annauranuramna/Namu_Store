import { supabase } from './supabase'

export type StatusCadangan = {
  tersambung: boolean
  hariIni: boolean
  tanggal: string
  folder: string
  terakhir: string
  jumlahHari: number
  pesan: string
  mode?: 'drive' | 'lokal'
  tujuan?: 'drive' | 'perangkat'
  akun?: string
  tautan?: string
}

export type HasilCadangan = {
  ok: boolean
  pesan: string
  folder: string
  tanggal: string
  baris: Record<string, number>
  dibersihkan: string[]
  tujuan?: 'drive' | 'perangkat'
  tautan?: string
}

type JembatanCadangan = {
  status: () => Promise<StatusCadangan>
  tulis: (muatan: { tabel: Record<string, unknown[]>; gagal: string[] }) => Promise<HasilCadangan>
  buka: () => Promise<{ ok: boolean; pesan: string }>
}

declare global {
  interface Window {
    namuCadangan?: JembatanCadangan
  }
}

const TABEL = [
  'gudang',
  'lokasi',
  'kategori',
  'barang',
  'barang_harga',
  'barang_satuan',
  'barang_pengganti',
  'resep',
  'mutasi',
  'profil',
  'v_stok_barang',
]

const HALAMAN = 1000

async function ambilSemua(tabel: string) {
  const semua: Record<string, unknown>[] = []
  for (let dari = 0; ; dari += HALAMAN) {
    const { data, error } = await supabase.from(tabel).select('*').range(dari, dari + HALAMAN - 1)
    if (error) throw new Error(error.message)
    semua.push(...(data ?? []))
    if (!data || data.length < HALAMAN) break
  }
  return semua
}

function hasilGagal(pesan: string): HasilCadangan {
  return { ok: false, pesan, folder: '', tanggal: '', baris: {}, dibersihkan: [] }
}

async function masihAdminAktif() {
  const { data: auth } = await supabase.auth.getUser()
  const id = auth.user?.id
  if (!id) return false
  const { data, error } = await supabase.from('profil').select('peran,aktif').eq('id', id).maybeSingle()
  return !error && data?.peran === 'admin' && data.aktif === true
}

async function prosesCadangan(paksa: boolean): Promise<HasilCadangan | null> {
  const jembatan = window.namuCadangan
  if (!jembatan) return null

  // Akun yang baru dinonaktifkan bisa saja masih membuka aplikasi; jangan biarkan
  // cadangan kosongnya menimpa cadangan yang sudah ada.
  if (!(await masihAdminAktif())) {
    return hasilGagal('Cadangan dihentikan: akun ini bukan admin aktif.')
  }

  const status = await jembatan.status()
  if (!status.tersambung) {
    return hasilGagal(status.pesan || 'Google Drive belum tersambung.')
  }
  if (status.hariIni && !paksa) {
    return {
      ok: true,
      pesan: 'Cadangan hari ini sudah ada.',
      folder: status.folder,
      tanggal: status.tanggal,
      baris: {},
      dibersihkan: [],
    }
  }

  const tabel: Record<string, unknown[]> = {}
  const gagal: string[] = []
  for (const nama of TABEL) {
    try {
      tabel[nama] = await ambilSemua(nama)
    } catch (e) {
      gagal.push(`${nama}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (gagal.length) {
    return hasilGagal(`Cadangan dibatalkan agar data lama tidak tertimpa. ${gagal.join('; ')}`)
  }
  // Periksa sekali lagi: akun bisa saja dinonaktifkan saat data sedang diambil.
  if (!(await masihAdminAktif())) {
    return hasilGagal('Cadangan dibatalkan: akun ini baru saja dinonaktifkan.')
  }
  return jembatan.tulis({ tabel, gagal })
}

let berjalan: Promise<HasilCadangan | null> | null = null

export function jalankanCadangan(paksa = false) {
  if (berjalan) return berjalan
  berjalan = prosesCadangan(paksa).finally(() => {
    berjalan = null
  })
  return berjalan
}

export async function statusCadangan() {
  if (!window.namuCadangan) return null
  try {
    return await window.namuCadangan.status()
  } catch {
    return null
  }
}

export async function bukaFolderCadangan() {
  if (!window.namuCadangan) return { ok: false, pesan: 'Hanya tersedia di aplikasi desktop.' }
  try {
    return await window.namuCadangan.buka()
  } catch {
    return { ok: false, pesan: 'Folder cadangan tidak bisa dibuka.' }
  }
}

export function tanggalIndonesia(tanggal: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return tanggal
  const [tahun, bulan, hari] = tanggal.split('-').map(Number)
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(tahun, bulan - 1, hari),
  )
}
