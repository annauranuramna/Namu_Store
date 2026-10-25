import fs from 'node:fs'
import tls from 'node:tls'
import pg from 'pg'

// Supabase memakai CA pribadi ("Supabase Root 2021 CA") yang tidak ada di daftar
// sertifikat kepercayaan Node, jadi root-nya dipin dari berkas, bukan verifikasi dimatikan.
function ssl() {
  const pin = process.env.SUPABASE_DB_CA
  if (!pin) return true
  return { ca: [...tls.rootCertificates, fs.readFileSync(pin, 'utf8')], servername: process.env.SUPABASE_DB_HOST }
}

export async function buka() {
  const client = new pg.Client({
    host: process.env.SUPABASE_DB_HOST,
    port: Number(process.env.SUPABASE_DB_PORT ?? 5432),
    user: process.env.SUPABASE_DB_USER,
    password: process.env.SUPABASE_DB_PASSWORD,
    database: process.env.SUPABASE_DB_NAME,
    ssl: ssl(),
  })
  await client.connect()
  return client
}
