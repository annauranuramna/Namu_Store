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

export const supabase: SupabaseClient = DEMO
  ? (buatKlienDemo() as unknown as SupabaseClient)
  : buatKlien()
