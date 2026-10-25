import fs from 'node:fs/promises'
import path from 'node:path'
import { buka } from './db.mjs'

const migrasi = path.resolve(import.meta.dirname, '../../supabase/migrations')

const client = await buka()
try {
  await client.query(
    `create table if not exists public.migrasi (
       nama text primary key,
       dijalankan_pada timestamptz not null default now()
     )`,
  )

  const sudah = new Set((await client.query('select nama from public.migrasi')).rows.map((r) => r.nama))
  const berkas = (await fs.readdir(migrasi)).filter((f) => f.endsWith('.sql')).sort()
  const menunggu = berkas.filter((f) => !sudah.has(f))

  if (menunggu.length === 0) {
    console.log(`tidak ada migrasi baru (${berkas.length} berkas sudah terpakai)`)
  }

  for (const nama of menunggu) {
    const sql = await fs.readFile(path.join(migrasi, nama), 'utf8')
    await client.query('begin')
    try {
      await client.query(sql)
      await client.query('insert into public.migrasi (nama) values ($1)', [nama])
      await client.query('commit')
      console.log(`terpakai: ${nama}`)
    } catch (err) {
      await client.query('rollback')
      console.error(`gagal: ${nama}\n${err.message}`)
      process.exitCode = 1
      break
    }
  }
} finally {
  await client.end()
}
