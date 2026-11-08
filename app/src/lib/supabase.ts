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

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_sasaran, kunci) {
    const klien = klienAktif() as unknown as Record<string | symbol, unknown>
    const nilai = klien[kunci]
    return typeof nilai === 'function' ? nilai.bind(klien) : nilai
  },
})
