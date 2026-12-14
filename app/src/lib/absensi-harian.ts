export type ShiftHarian = 'pagi' | 'siang'

export type JamShift = { mulai: string; selesai: string }

export type PengaturanShift = Record<ShiftHarian, JamShift>

export type CatatanJam = { shift: ShiftHarian; masuk: string; keluar: string }

type Simpanan = {
  shift: PengaturanShift
  catatan: Record<string, Record<string, CatatanJam>>
}

export const JAM_KERJA_PENUH = 8

/** Jam bawaan dipakai sampai pemilik toko mengubahnya di panel jam shift. */
export const SHIFT_BAWAAN: PengaturanShift = {
  pagi: { mulai: '08:00', selesai: '16:00' },
  siang: { mulai: '16:00', selesai: '00:00' },
}

export const LABEL_SHIFT: Record<ShiftHarian, string> = {
  pagi: 'Pagi',
  siang: 'Siang',
}

export const LABEL_JENIS_KARYAWAN: Record<string, string> = {
  bulanan: 'Bulanan',
  borongan: 'Borongan',
  harian: 'Harian',
  campuran: 'Campuran',
}

const KUNCI_SIMPANAN = 'namu-absensi-harian-v1'

function jamValid(nilai: unknown): nilai is string {
  return typeof nilai === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(nilai)
}

function menit(jam: string) {
  if (!jamValid(jam)) return null
  const [jamBagian, menitBagian] = jam.split(':').map(Number)
  return jamBagian * 60 + menitBagian
}

/** Jam kerja satu hari. Shift siang yang selesai lewat tengah malam dihitung ke hari berikutnya. */
export function hitungJamKerja(masuk: string, keluar: string) {
  const awal = menit(masuk)
  const akhir = menit(keluar)
  if (awal === null || akhir === null) return null
  const selisih = akhir >= awal ? akhir - awal : akhir + 24 * 60 - awal
  if (selisih === 0) return null
  return Math.round((selisih / 60) * 100) / 100
}

export function jamTerlambat(masuk: string, mulaiShift: string) {
  const awal = menit(masuk)
  const batas = menit(mulaiShift)
  if (awal === null || batas === null) return false
  return awal > batas
}

export function jamTeks(jam: number) {
  return String(jam).replace('.', ',')
}

export function muatSimpanan(): Simpanan {
  const kosong: Simpanan = { shift: { ...SHIFT_BAWAAN }, catatan: {} }
  let teks: string | null = null
  try {
    teks = window.localStorage.getItem(KUNCI_SIMPANAN)
  } catch {
    return kosong
  }
  if (!teks) return kosong

  try {
    const data = JSON.parse(teks) as Partial<Simpanan>
    const shift: PengaturanShift = { ...SHIFT_BAWAAN }
    for (const nama of ['pagi', 'siang'] as const) {
      const nilai = data.shift?.[nama]
      if (nilai && jamValid(nilai.mulai) && jamValid(nilai.selesai)) {
        shift[nama] = { mulai: nilai.mulai, selesai: nilai.selesai }
      }
    }

    const catatan: Record<string, Record<string, CatatanJam>> = {}
    if (data.catatan && typeof data.catatan === 'object') {
      for (const [tanggal, isi] of Object.entries(data.catatan)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || !isi || typeof isi !== 'object') continue
        const perKaryawan: Record<string, CatatanJam> = {}
        for (const [karyawanId, nilai] of Object.entries(isi)) {
          if (!nilai || typeof nilai !== 'object') continue
          if (!jamValid(nilai.masuk) || !jamValid(nilai.keluar)) continue
          perKaryawan[karyawanId] = {
            shift: nilai.shift === 'siang' ? 'siang' : 'pagi',
            masuk: nilai.masuk,
            keluar: nilai.keluar,
          }
        }
        catatan[tanggal] = perKaryawan
      }
    }

    return { shift, catatan }
  } catch {
    return kosong
  }
}

export function simpanSimpanan(data: Simpanan) {
  try {
    window.localStorage.setItem(KUNCI_SIMPANAN, JSON.stringify(data))
  } catch {
    // Penyimpanan perangkat penuh atau diblokir: absensi tetap tersimpan di database.
  }
}
