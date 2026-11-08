// Uji fondo di dalam proses (tanpa server, tanpa jendela).
// Postgres lokal tidak punya schema auth maupun pgcrypto, jadi harness.sql
// meniru keduanya dulu, baru migration dan skrip uji dijalankan berurutan.
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const baca = (...bagian) => fs.readFileSync(path.join(root, ...bagian), 'utf8')

const db = await PGlite.create()
const gagal = (pesan) => {
  console.error(`\nGAGAL: ${pesan}`)
  process.exit(1)
}

await db.exec(baca('supabase', 'local', 'harness.sql')).catch((e) => gagal(`harness: ${e.message}`))

for (const nama of fs.readdirSync(path.join(root, 'supabase', 'migrations')).sort()) {
  const sql = baca('supabase', 'migrations', nama).replace(
    /^create extension if not exists pgcrypto.*$/im,
    '-- pgcrypto ditiru harness.sql (hanya untuk uji lokal)',
  )
  await db.exec(sql).catch((e) => gagal(`${nama}: ${e.message}`))
  console.log(`migrasi ${nama} jalan`)
}

// Mulai 0020 setiap baris data wajib punya pemilik. Skrip uji menyiapkan data sebagai
// superuser tanpa klaim JWT, jadi beri klaim admin tetap agar kolom pemilik terisi dan
// baris itu terbaca lagi oleh uji yang memakai akun admin yang sama.
await db.exec(
  `select set_config(
     'request.jwt.claims',
     '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}',
     false)`,
)

await db.exec(baca('supabase', 'tests', 'fondo.sql')).catch((e) => gagal(`fondo.sql: ${e.message}`))

const { rows } = await db.query(`
  select urutan, nama, lulus, catatan from pg_temp.uji order by urutan
`)
for (const r of rows) {
  console.log(`${r.lulus ? 'LULUS' : 'GAGAL'}  ${String(r.urutan).padStart(2)}. ${r.nama}`)
  if (!r.lulus) console.log(`        ${r.catatan}`)
}

const buruk = rows.filter((r) => !r.lulus).length
const sisa = (await db.query(`
  select (select count(*) from public.mutasi)::int as mutasi,
         (select count(*) from public.barang)::int as barang,
         (select count(*) from public.gudang)::int as gudang,
         (select count(*) from auth.users)::int as akun
`)).rows[0]
console.log(`sisa data contoh: ${JSON.stringify(sisa)}`)
if (sisa.mutasi || sisa.barang || sisa.gudang || sisa.akun) {
  console.log('skrip uji tidak bersih-bersih dengan sempurna')
  process.exit(1)
}
console.log(`\n${rows.length} uji, ${rows.length - buruk} lulus, ${buruk} gagal`)
process.exit(buruk ? 1 : 0)
