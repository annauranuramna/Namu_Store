import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di berkas .env pada folder Namu Store')
}

export const supabase = createClient(url, anonKey)
