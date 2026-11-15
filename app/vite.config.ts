import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const versiApp = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
).version as string

export default defineConfig(({ mode }) => ({
  // Aset harus relatif supaya bisa dibuka dari berkas lokal oleh aplikasi desktop.
  base: './',
  plugins: [react(), tailwindcss()],
  // Nomor versi ikut dibekukan saat build, jadi layar selalu menunjukkan versi yang
  // benar-benar terpasang, bukan angka yang ditulis ulang manual di UI.
  define: {
    __VERSI_APP__: JSON.stringify(versiApp),
  },
  // Mode demo sengaja tidak membaca .env utama supaya kunci Supabase tidak ikut terbangun.
  envDir:
    mode === 'demo'
      ? fileURLToPath(new URL('env-demo', import.meta.url))
      : fileURLToPath(new URL('..', import.meta.url)),
}))
