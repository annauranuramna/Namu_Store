import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // .env dipakai bersama dari akar project, bukan dari app/
  envDir: fileURLToPath(new URL('..', import.meta.url)),
})
