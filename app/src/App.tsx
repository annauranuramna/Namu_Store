import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

type Cek = 'sedang' | 'siap' | 'belum-migrasi' | 'gagal'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [cek, setCek] = useState<Cek | null>(null)
  const [pesan, setPesan] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    return supabase.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription.unsubscribe()
  }, [])

  async function masuk(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')),
      password: String(form.get('password')),
    })
    setPesan(error ? error.message : '')
  }

  async function periksaFondo() {
    setCek('sedang')
    const { error } = await supabase.from('gudang').select('id', { count: 'exact', head: true })
    if (!error) setCek('siap')
    else if (error.code === 'PGRST205') setCek('belum-migrasi')
    else setCek('gagal')
    setPesan(error ? `${error.code} — ${error.message}` : 'Fondo siap. Tabel sudah ada.')
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
        <div>
          <h1 className="text-2xl font-semibold">Namu Store</h1>
          <p className="text-sm opacity-70">Gudang online shop</p>
        </div>
        <form className="kaca flex flex-col gap-3 p-5" onSubmit={masuk}>
          <label className="flex flex-col gap-1 text-sm">
            Email
            <input name="email" type="email" required autoComplete="username" className="kerta px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Kata sandi
            <input name="password" type="password" required autoComplete="current-password" className="kerta px-3 py-2" />
          </label>
          {pesan && <p role="alert" className="text-sm text-[var(--color-keluar)]">{pesan}</p>}
          <button className="kerta px-3 py-2 font-medium hover:bg-neutral-50" type="submit">
            Masuk
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 p-6">
      <header className="kaca flex items-center justify-between p-5">
        <p>
          Masuk sebagai <strong>{session.user.email}</strong>
        </p>
        <button className="kerta px-3 py-2 text-sm" onClick={() => supabase.auth.signOut()}>
          Keluar
        </button>
      </header>
      <section className="kaca flex flex-col gap-3 p-5">
        <p className="text-sm">
          Cek fondasi database.{' '}
          <span className="angka">{cek === 'siap' ? 'Tabel sudah terpasang' : cek ?? 'belum dicek'}</span>
        </p>
        <button className="kerta px-3 py-2 font-medium" onClick={periksaFondo}>
          Periksa fondo
        </button>
        {pesan && <p className="text-sm opacity-80">{pesan}</p>}
      </section>
    </main>
  )
}
