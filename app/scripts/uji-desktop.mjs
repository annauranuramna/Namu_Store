// Uji aplikasi desktop tanpa jendela terlihat.
// Pemakaian: node scripts/uji-desktop.mjs [--dev | --exe "F:\...\Namu Store.exe"] [--demo]
// --demo dipakai untuk build demo: Drive dan cadangan memang dimatikan di build itu.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const akar = fileURLToPath(new URL('../../', import.meta.url))
const folderApp = fileURLToPath(new URL('..', import.meta.url))
const envPath = path.join(akar, '.env')

const arg = process.argv.slice(2)
const modeDev = arg.includes('--dev')
const demo = arg.includes('--demo')
const returnUrai = arg.includes('--return-urai')
const demoEntry = arg.includes('--demo-entry')
const iExe = arg.indexOf('--exe')
const exe = iExe >= 0 ? arg[iExe + 1] : ''
if (iExe >= 0 && !exe) {
  console.error('Sebutkan lokasi .exe setelah --exe')
  process.exit(1)
}
if (demoEntry && !exe) {
  console.error('--demo-entry perlu dijalankan dengan --exe agar menguji build terpasang')
  process.exit(1)
}

if (!fs.existsSync(envPath)) {
  console.error('.env tidak ditemukan')
  process.exit(1)
}

const env = {}
for (const baris of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const pos = baris.indexOf('=')
  if (pos < 1 || baris.trimStart().startsWith('#')) continue
  env[baris.slice(0, pos).trim()] = baris.slice(pos + 1).trim()
}
if (!env.DEMO_EMAIL || !env.DEMO_PASSWORD) {
  console.error('DEMO_EMAIL / DEMO_PASSWORD tidak ada di .env')
  process.exit(1)
}

const layar = returnUrai
  ? path.join(os.tmpdir(), 'namu-return-urai-smoke.png')
  : demoEntry
    ? path.join(os.tmpdir(), 'namu-demo-entry-smoke.png')
    : path.join(akar, 'tangkapan-layar', modeDev ? 'desktop-dev.png' : 'desktop.png')
const profilDiberikan = process.env.NAMI_SMOKE_PROFIL
const profil = profilDiberikan
  ? path.resolve(profilDiberikan)
  : fs.mkdtempSync(path.join(os.tmpdir(), 'namu-desktop-'))
const kelolaProfil = !profilDiberikan
const driveUji = fs.mkdtempSync(path.join(os.tmpdir(), 'namu-drive-'))
const logUji = path.join(driveUji, 'smoke.log')
const fotoUji = path.join(driveUji, 'foto', 'UJI-FOTO-01', '1.webp')
const tanggalUji = new Date()
const tanggalFolder = `${tanggalUji.getFullYear()}-${String(tanggalUji.getMonth() + 1).padStart(2, '0')}-${String(
  tanggalUji.getDate(),
).padStart(2, '0')}`
const cadanganUji = path.join(driveUji, 'cadangan', tanggalFolder, 'lengkap.json')
const perintah = exe || require('electron')
const argumen = exe ? ['--smoke', '--disable-gpu', '--disable-gpu-compositing'] : ['.', '--smoke', '--disable-gpu', '--disable-gpu-compositing']
const pakaiEnv = {
  ...process.env,
  DEMO_EMAIL: env.DEMO_EMAIL,
  DEMO_PASSWORD: env.DEMO_PASSWORD,
  NAMI_SMOKE_OUT: layar,
  NAMI_SMOKE_PROFIL: profil,
  NAMI_AKAR_DATA: driveUji,
  VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
}
if (modeDev) pakaiEnv.NAMI_DEV_URL = process.env.NAMI_DEV_URL || 'http://127.0.0.1:5173'
if (demoEntry) {
  pakaiEnv.NAMI_SMOKE_COBA_DEMO_LATIHAN = '1'
  pakaiEnv.NAMI_UJI_LOG = logUji
  delete pakaiEnv.NAMI_SMOKE_COBA_DEMO
  delete pakaiEnv.NAMI_SMOKE_DEMO_KOSONG
}
if (pakaiEnv.NAMI_SMOKE_COBA_DEMO === '1') pakaiEnv.NAMI_SMOKE_DEMO_KOSONG = '1'
if (demo) {
  pakaiEnv.NAMU_DEMO = '1'
  if (returnUrai) {
    pakaiEnv.NAMI_DEMO_GUDANG = '1'
    delete pakaiEnv.NAMI_SMOKE_CONTOH
    pakaiEnv.NAMI_SMOKE_RETURN_URAI = '1'
  } else {
    // Fixture smoke menjaga angka dasar alur gudang tetap terukur.
    pakaiEnv.NAMI_SMOKE_CONTOH = '1'
    delete pakaiEnv.NAMI_SMOKE_RETURN_URAI
  }
}

console.log('menjalankan', exe ? path.basename(exe) : 'electron (hasil build)', modeDev ? 'mode dev' : 'mode berkas lokal')

const anak = spawn(perintah, argumen, {
  cwd: folderApp,
  env: pakaiEnv,
  stdio: 'inherit',
  windowsHide: true,
})

// Alur demo penuh butuh lebih dari 150 detik di komputer yang tidak sekencang mesin build,
// jadi batasnya diberi ruang: tanpa ini uji yang sebenarnya lolos ikut dihentikan.
const waktu = setTimeout(() => {
  console.error('uji desktop melewati 300 detik, dihentikan')
  anak.kill()
  process.exit(1)
}, 300000)

anak.on('exit', (kode) => {
  clearTimeout(waktu)
  if (fs.existsSync(logUji)) process.stdout.write(fs.readFileSync(logUji, 'utf8'))
  const adaFoto = demo || demoEntry || fs.existsSync(fotoUji)
  let adaCadangan = demo || demoEntry || fs.existsSync(cadanganUji)
  if (!demo && !demoEntry && adaCadangan) {
    try {
      const isi = JSON.parse(fs.readFileSync(cadanganUji, 'utf8'))
      if (!isi.tabel || !Array.isArray(isi.tabel.barang) || !Array.isArray(isi.tabel.mutasi)) adaCadangan = false
    } catch {
      adaCadangan = false
    }
  }
  try {
    if (kelolaProfil) fs.rmSync(profil, { recursive: true, force: true })
    fs.rmSync(driveUji, { recursive: true, force: true })
    if (returnUrai || demoEntry) fs.rmSync(layar, { force: true })
  } catch {}
  if (kode !== 0) {
    console.error('uji desktop gagal, kode', kode)
    process.exit(kode ?? 1)
  }
  if (!adaFoto || !adaCadangan) {
    if (!adaFoto) console.error('foto uji tidak ditemukan di', fotoUji)
    if (!adaCadangan) console.error('cadangan uji tidak lengkap di', cadanganUji)
    process.exit(1)
  }
  console.log('layar tersimpan di', layar)
  if (!demo) {
    console.log('foto uji tersimpan di Drive tiruan:', fotoUji)
    console.log('cadangan uji tersimpan di', cadanganUji)
  }
})
