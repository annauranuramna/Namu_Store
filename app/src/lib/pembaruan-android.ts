import { Capacitor, registerPlugin } from '@capacitor/core'
import { Dialog } from '@capacitor/dialog'
import { DEMO } from './mode'

type HasilPeriksa = {
  tersedia: boolean
  versiSekarang: string
  versi: string
  url: string
  sha256: string
}

type JembatanPembaruan = {
  periksa: () => Promise<HasilPeriksa>
  unduh: (opsi: { url: string; versi: string; sha256: string }) => Promise<void>
}

const NamuPembaruan = registerPlugin<JembatanPembaruan>('NamuPembaruan')

let berjalan = false

// APK memeriksa rilis terbaru di GitHub, seperti aplikasi desktop.
// Pemasangan tetap lewat layar izin Android; tidak ada pemasangan senyap.
export async function periksaPembaruanAndroid() {
  if (!Capacitor.isNativePlatform() || DEMO || berjalan) return
  berjalan = true
  try {
    const hasil = await NamuPembaruan.periksa()
    if (!hasil.tersedia) return

    const jawab = await Dialog.confirm({
      title: 'Versi baru tersedia',
      message: `Versi ${hasil.versi} sudah bisa dipakai. Unduh sekarang?`,
      okButtonTitle: 'Unduh',
      cancelButtonTitle: 'Nanti',
    })
    if (!jawab.value) return

    await NamuPembaruan.unduh({ url: hasil.url, versi: hasil.versi, sha256: hasil.sha256 })
  } catch (e) {
    console.warn('Pembaruan APK gagal: ' + (e instanceof Error ? e.message : String(e)))
  } finally {
    berjalan = false
  }
}
