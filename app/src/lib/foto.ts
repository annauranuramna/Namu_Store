export const FOTO_MAKS = 4
const SISI_MAKS = 1200
const MUTU_WEBP = 0.82
const TERLARANG = /[<>:"/\\|?*\u0000-\u001f]/g
const NAMA_SISTEM = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export type FotoSiap = {
  dataUrl: string
  nama: string
  asli: number
  hasil: number
  tersimpan?: boolean
}

export type FotoTersimpan = { urutan: number; ukuran: number; dataUrl: string }

export type StatusDrive = {
  tersambung: boolean
  akar: string
  foto: string
  cadangan: string
  pesan: string
  siap?: boolean
  mode?: 'drive' | 'lokal'
  akun?: string
  tersimpanAman?: boolean
}

export type HasilSimpanFoto =
  | { ok: true; ukuran: number; folder: string; peringatan?: string }
  | { ok: false; pesan: string }

export type HasilBacaFoto = { ok: true; foto: FotoTersimpan[] } | { ok: false; pesan: string }
export type HasilRapikanFoto =
  | { ok: true; dihapus: number; peringatan?: string }
  | { ok: false; pesan: string }

export type JembatanFoto = {
  simpan: (kode: string, urutan: number, dataUrl: string) => Promise<HasilSimpanFoto>
  baca: (kode: string) => Promise<HasilBacaFoto>
  rapikan: (kode: string, jumlah: number) => Promise<HasilRapikanFoto>
  hapus: (kode: string) => Promise<HasilRapikanFoto>
  daftar: () => Promise<string[]>
  status: () => Promise<StatusDrive>
}

declare global {
  interface Window {
    namuFoto?: JembatanFoto
  }
}

export function kodeFolder(kode: string) {
  let nama = kode
    .trim()
    .replace(TERLARANG, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
  if (nama.length > 80) nama = nama.slice(0, 80).replace(/[. ]+$/g, '')
  return NAMA_SISTEM.test(nama) ? `${nama}_` : nama
}

export function urlFoto(kode: string, urutan = 1) {
  return `namu-foto://foto/${urutan}.webp?sku=${encodeURIComponent(kodeFolder(kode))}`
}

export function ukuranByte(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0).replace('.', ',')} KB`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

export async function siapkanFoto(berkas: File): Promise<FotoSiap> {
  if (!berkas.type.startsWith('image/')) throw new Error('Berkas itu bukan gambar.')

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(berkas, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Format foto tidak didukung. Pakai JPG, PNG, atau WebP.')
  }

  try {
    const sisi = Math.min(bitmap.width, bitmap.height)
    if (!sisi) throw new Error('Foto tidak punya ukuran yang bisa dibaca.')
    const x = (bitmap.width - sisi) / 2
    const y = (bitmap.height - sisi) / 2
    const target = Math.min(sisi, SISI_MAKS)

    const kanvas = document.createElement('canvas')
    kanvas.width = target
    kanvas.height = target
    const konteks = kanvas.getContext('2d')
    if (!konteks) throw new Error('Foto gagal disiapkan di perangkat ini.')
    konteks.imageSmoothingEnabled = true
    konteks.imageSmoothingQuality = 'high'
    konteks.drawImage(bitmap, x, y, sisi, sisi, 0, 0, target, target)

    const blob = await new Promise<Blob | null>((selesai) => kanvas.toBlob(selesai, 'image/webp', MUTU_WEBP))
    if (!blob) throw new Error('Foto gagal dikompres.')

    const dataUrl = await new Promise<string>((selesai, gagal) => {
      const pembaca = new FileReader()
      pembaca.onload = () => selesai(String(pembaca.result))
      pembaca.onerror = () => gagal(new Error('Foto gagal dibaca.'))
      pembaca.readAsDataURL(blob)
    })

    return { dataUrl, nama: berkas.name, asli: berkas.size, hasil: blob.size }
  } finally {
    bitmap.close()
  }
}
