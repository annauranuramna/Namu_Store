// Menjalankan SQL ke project Supabase lewat Management API.
// Dipakai karena password database tidak bisa dipakai; cukup Personal Access Token.
// Pemakaian: node --env-file=../.env scripts/api-sql.mjs <berkas.sql | "SQL"> [berkas-tambahan.sql]
// Untuk SQL panjang, pipe lewat stdin dan gunakan argumen -.
import fs from 'node:fs'
import process from 'node:process'

const ref = process.env.SUPABASE_PROJECT_REF
const token = process.env.SUPABASE_ACCESS_TOKEN
if (!ref || !token) {
  console.error('SUPABASE_PROJECT_REF / SUPABASE_ACCESS_TOKEN belum diisi di .env')
  process.exit(1)
}

const arg = process.argv[2]
if (!arg) {
  console.error('pakai: api-sql.mjs <berkas.sql | "SQL"> [berkas-tambahan.sql], atau api-sql.mjs - untuk stdin')
  process.exit(1)
}
const bagian = [arg === '-' ? fs.readFileSync(0, 'utf8') : arg.endsWith('.sql') ? fs.readFileSync(arg, 'utf8') : arg]
if (process.argv[3]) bagian.push(fs.readFileSync(process.argv[3], 'utf8'))

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: bagian.join('\n;\n') }),
})
const teks = await res.text()
if (!res.ok) {
  console.error(`HTTP ${res.status}\n${teks}`)
  process.exit(1)
}

let hasil
try {
  hasil = JSON.parse(teks)
} catch {
  console.log(teks)
  process.exit(0)
}
if (!Array.isArray(hasil) || hasil.length === 0) {
  console.log('selesai, tanpa baris keluaran')
  process.exit(0)
}
console.log(JSON.stringify(hasil, null, 1))
