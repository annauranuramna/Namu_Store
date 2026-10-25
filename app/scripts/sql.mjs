import fs from 'node:fs/promises'
import { buka } from './db.mjs'

const arg = process.argv[2]
if (!arg) {
  console.error('pakai: node scripts/sql.mjs <berkas.sql>  atau  node scripts/sql.mjs "<teks SQL>"')
  process.exit(1)
}

const sql = await fs.readFile(arg, 'utf8').catch(() => arg)
const client = await buka()

try {
  const hasil = await client.query(sql)
  const rows = Array.isArray(hasil) ? hasil.at(-1).rows : hasil.rows
  console.log(JSON.stringify(rows ?? [], null, 2))
} catch (err) {
  console.error(`GAGAL: ${err.message}`)
  if (err.detail) console.error(err.detail)
  process.exitCode = 1
} finally {
  await client.end()
}
