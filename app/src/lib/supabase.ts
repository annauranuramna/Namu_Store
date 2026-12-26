import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEMO } from './mode'
import { buatKlienDemo } from './demo'

function buatKlien() {
  const url = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!url || !anonKey) {
    throw new Error('Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di berkas .env pada folder Namu Store')
  }

  return createClient(url, anonKey)
}

// Mode bisa berpindah saat aplikasi berjalan (tombol demo di layar masuk), jadi klien
// dipilih saat dipakai, bukan saat berkas ini dimuat.
let klienAsli: SupabaseClient | null = null
let klienDemo: SupabaseClient | null = null

function klienAktif(): SupabaseClient {
  if (DEMO) {
    klienDemo ??= buatKlienDemo() as unknown as SupabaseClient
    return klienDemo
  }
  klienAsli ??= buatKlien()
  return klienAsli
}

// Penjadwalan cadangan otomatis: setiap mutasi (insert/update/delete/upsert) atau panggilan rpc
// menjadwalkan cadangan (Excel ke D:/C:) dengan jeda 3 detik, supaya beberapa perubahan beruntun
// digabung menjadi satu cadangan dan data sudah tersimpan sebelum dibaca ulang.
declare global {
  interface Window {
    jadwalkanCadangan?: () => void
  }
}
let timerCadangan: ReturnType<typeof setTimeout> | null = null
function jadwalkanCadangan() {
  if (typeof window === 'undefined') return
  if (timerCadangan) clearTimeout(timerCadangan)
  timerCadangan = setTimeout(() => {
    timerCadangan = null
    try {
      window.jadwalkanCadangan?.()
    } catch {}
  }, 3000)
}

const METODE_MUTASI = new Set(['insert', 'update', 'delete', 'upsert'])

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_sasaran, kunci) {
    const klien = klienAktif() as unknown as Record<string | symbol, unknown>
    const nilai = klien[kunci]
    if (kunci === 'from') {
      return (tabel: string) => {
        const builder = (klien.from as (t: string) => unknown)(tabel) as Record<string | symbol, unknown>
        return new Proxy(builder, {
          get(b, prop) {
            const v = b[prop]
            if (typeof v === 'function' && METODE_MUTASI.has(String(prop))) {
              return (...args: unknown[]) => {
                jadwalkanCadangan()
                return (v as (...a: unknown[]) => unknown).apply(b, args)
              }
            }
            return typeof v === 'function' ? (v as Function).bind(b) : v
          },
        })
      }
    }
    if (kunci === 'rpc') {
      return (...args: unknown[]) => {
        jadwalkanCadangan()
        return (nilai as (...a: unknown[]) => unknown).apply(klien, args)
      }
    }
    return typeof nilai === 'function' ? (nilai as Function).bind(klien) : nilai
  },
})
