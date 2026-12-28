import { supabase } from './supabase'

type StatusCadangan = {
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

type HasilCadangan = {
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
  'bahan',
  'kategori_bahan',
  'lapisan_bahan',
  'packing',
  'kategori_packing',
  'lapisan_packing',
  'pengeluaran_packing',
  'template',
  'template_bahan',
  'template_packing',
  'template_packing_bagian',
  'penyesuaian_stok_barang',
  // Rincian produksi menyusul induknya supaya pemulihan tidak menabrak foreign key.
  'produksi',
  'produksi_bahan',
  'produksi_packing',
  'produksi_setengah',
  'rejeck_bahan',
  'rejeck_stok',
  'pengiriman',
  'pengiriman_barang',
  'return_barang',
  'return_bagian',
  'return_packing',
  'return_packing_bagian',
  'mutasi',
  'profil',
  'karyawan',
  'karyawan_borongan_harga',
  'absensi_karyawan',
  'biaya_operasional',
  'borongan_kelompok',
  'borongan_kelompok_anggota',
  'borongan_kelompok_mingguan',
  'borongan_kelompok_mingguan_anggota',
  'v_stok_barang',
]

const HALAMAN = 1000

// Baris lama (sebelum migrasi 0112) belum punya barang_items di borongan_kelompok_mingguan.
// Kolom lama per anggota (nama_barang, jumlah_barang, barang_items) dibiarkan apa adanya
// supaya restore cadangan lama tetap bisa membaca barang dari data anggota.
function rapikanBaris(tabel: string, baris: Record<string, unknown>[]) {
  if (tabel !== 'borongan_kelompok_mingguan') return baris
  return baris.map((satu) => ({
    ...satu,
    barang_items: Array.isArray(satu.barang_items) ? satu.barang_items : [],
  }))
}

async function ambilSemua(tabel: string) {
  // Halaman berikutnya adalah permintaan tersendiri, jadi tanpa urutan yang tetap database boleh
  // saja mengembalikan baris yang sama dua kali atau melewatkan yang lain. Cadangan separuh itu
  // tercatat berhasil dan yang utuh sudah dibuang retensi. Kolom urutannya diambil dari satu
  // baris contoh supaya view tanpa kolom id (mis. v_stok_barang) ikut terurut.
  const contoh = await supabase.from(tabel).select('*').limit(1)
  if (contoh.error) throw new Error(contoh.error.message)
  let urut = supabase.from(tabel).select('*', { count: 'exact' })
  for (const kolom of contoh.data?.length ? Object.keys(contoh.data[0]) : []) urut = urut.order(kolom)

  const semua: Record<string, unknown>[] = []
  let jumlah: number | null = null
  for (let dari = 0; ; dari += HALAMAN) {
    const { data, error, count } = await urut.range(dari, dari + HALAMAN - 1)
    if (error) throw new Error(error.message)
    if (jumlah === null) jumlah = count ?? 0
    semua.push(...(data ?? []))
    if (!data || data.length === 0) break
    if (jumlah !== null && semua.length >= jumlah) break
  }
  if (semua.length !== jumlah) throw new Error(`baris yang terbaca ${semua.length}, seharusnya ${jumlah}`)
  return rapikanBaris(tabel, semua)
}

function hasilGagal(pesan: string): HasilCadangan {
  return { ok: false, pesan, folder: '', tanggal: '', baris: {}, dibersihkan: [] }
}

async function penggunaAktif() {
  const { data: auth } = await supabase.auth.getUser()
  const id = auth.user?.id
  if (!id) return false
  const { data, error } = await supabase.from('profil').select('peran,aktif').eq('id', id).maybeSingle()
  return !error && data?.aktif === true
}

async function prosesCadangan(paksa: boolean): Promise<HasilCadangan | null> {
  const jembatan = window.namuCadangan
  if (!jembatan) return null

  // Akun yang baru dinonaktifkan bisa saja masih membuka aplikasi; jangan biarkan
  // cadangan kosongnya menimpa cadangan yang sudah ada.
  if (!(await penggunaAktif())) {
    return hasilGagal('Cadangan dihentikan: akun ini bukan admin aktif.')
  }

  const status = await jembatan.status()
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
  if (!(await penggunaAktif())) {
    return hasilGagal('Cadangan dibatalkan: akun ini baru saja dinonaktifkan.')
  }
  return jembatan.tulis({ tabel, gagal })
}

let berjalan: Promise<HasilCadangan | null> | null = null

export function jalankanCadangan(paksa = false) {
  if (berjalan) return berjalan
  berjalan = prosesCadangan(paksa)
    .catch((e) => hasilGagal(`Cadangan gagal: ${e instanceof Error ? e.message : String(e)}`))
    .finally(() => {
      berjalan = null
    })
  return berjalan
}
