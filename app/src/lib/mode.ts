export const KUNCI_DEMO = 'namu-demo-v1'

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

type HasilResetDemo = { ok: boolean }

declare global {
  interface Window {
    namuDemo?: { reset: () => Promise<HasilResetDemo>; contoh?: boolean; gudang?: boolean }
  }
}
