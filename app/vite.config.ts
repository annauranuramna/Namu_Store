import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => ({
  // Aset harus relatif supaya bisa dibuka dari berkas lokal oleh aplikasi desktop.
  base: './',
  plugins: [react(), tailwindcss()],
  // Mode demo sengaja tidak membaca .env utama supaya kunci Supabase tidak ikut terbangun.
  envDir:
    mode === 'demo'
      ? fileURLToPath(new URL('env-demo', import.meta.url))
      : fileURLToPath(new URL('..', import.meta.url)),
}))
