// Kunci naik ke v2 saat alur produksi jadi tiga tingkat (Proses Barang 1 -> Proses Barang 2
// -> Template Barang). Simpanan v1 memakai struktur lama yang tidak cocok dengan aturan baru,
// jadi data contoh dibuat ulang dari awal saat pertama dibuka.
export const KUNCI_DEMO = 'namu-demo-v2'

// Build demo bawaan selalu demo. Build asli mulai dari login, tetapi tombol "Coba demo"
// di layar masuk boleh membawanya ke data lokal; pilihan itu diingat supaya muat ulang
// tidak melempar operator kembali ke layar login.
const KUNCI_MODE = 'namu-mode-demo'
const BAWAAN_DEMO = import.meta.env.MODE === 'demo'

export const DEMO_BAWAAN = BAWAAN_DEMO

function pilihDemoAwal() {
  if (BAWAAN_DEMO) return true
  try {
    return localStorage.getItem(KUNCI_MODE) === 'demo'
  } catch {
    return false
  }
}

export let DEMO = pilihDemoAwal()

export function mulaiDemo() {
  DEMO = true
  try {
    localStorage.setItem(KUNCI_MODE, 'demo')
  } catch {}
}

export function keluarDemo() {
  DEMO = false
  try {
    localStorage.removeItem(KUNCI_MODE)
  } catch {}
}

// Build demo tidak punya login, jadi peran master dan staff dipilih dari bilah demo untuk
// mencoba alur izin SO. Pilihan disimpan di perangkat dan halaman dimuat ulang supaya sesi
// tiruan ikut berganti.
const KUNCI_PERAN_DEMO = 'namu-demo-peran'

export type PeranDemo = 'admin' | 'staff'

export function peranDemo(): PeranDemo {
  try {
    return localStorage.getItem(KUNCI_PERAN_DEMO) === 'staff' ? 'staff' : 'admin'
  } catch {
    return 'admin'
  }
}

export function aturPeranDemo(peran: PeranDemo) {
  try {
    localStorage.setItem(KUNCI_PERAN_DEMO, peran)
  } catch {}
}

type HasilResetDemo = { ok: boolean }
type HasilBackupDemo = { ok: boolean; pesan?: string }
type HasilRestoreDemo = { ok: boolean; pesan?: string; data?: any }

declare global {
  interface Window {
    namuDemo?: {
      reset: () => Promise<HasilResetDemo>
      backup: (muatan: any) => Promise<HasilBackupDemo>
      restore: () => Promise<HasilRestoreDemo>
      backupStatus: () => Promise<{ ok: boolean; ada: boolean; waktu?: string; ukuran?: number }>
      contoh?: boolean
      gudang?: boolean
      kosong?: boolean
      pakaiBackup?: boolean
    }
  }
}
