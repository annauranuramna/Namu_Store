// Uji alur aplikasi tanpa membuka jendela: akun uji, klaim, buat gudang/rak/barang,
// catat mutasi lewat REST seperti yang dilakukan layar, lalu bersihkan.
// Pemakaian: node --env-file=../.env scripts/uji-alur.mjs
import process from 'node:process'

const url = process.env.VITE_SUPABASE_URL
const anon = process.env.VITE_SUPABASE_ANON_KEY
const ref = process.env.SUPABASE_PROJECT_REF
const pat = process.env.SUPABASE_ACCESS_TOKEN
if (!url || !anon || !ref || !pat) {
  console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY / SUPABASE_PROJECT_REF / SUPABASE_ACCESS_TOKEN belum lengkap di .env')
  process.exit(1)
}

const email = 'uji.alur@example.com'
const sandi = 'uji-alur-tidak-untuk-dipakai'
const hasil = []
const catat = (nama, lulus, catatan = '') => hasil.push({ nama, lulus, catatan })

async function sql(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${pat}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const t = await r.text()
  if (!r.ok) throw new Error(`SQL gagal: ${t}`)
  return t ? JSON.parse(t) : null
}

async function bersihkan() {
  await sql(`
    delete from public.mutasi where pembuat_id in (select id from auth.users where email = '${email}');
    delete from public.barang where kode_sku like 'UJI-%';
    delete from public.lokasi where kode like 'UJI-%';
    delete from public.gudang where kode like 'UJI-%';
    delete from public.profil where id in (select id from auth.users where email = '${email}');
    delete from auth.users where email = '${email}';
  `)
}

await bersihkan()

// GoTrue menolak domain email contoh, jadi akun uji dibuat langsung lewat SQL.
const uid = '00000000-0000-4000-8000-0000000000aa'
const kolom = (await sql(`
  select column_name from information_schema.columns
   where table_schema = 'auth' and table_name = 'users'
`)).map((k) => k.column_name)
const nilai = {
  id: `'${uid}'`,
  instance_id: `'00000000-0000-0000-0000-000000000000'`,
  aud: `'authenticated'`,
  role: `'authenticated'`,
  email: `'${email}'`,
  encrypted_password: `extensions.crypt('${sandi}', extensions.gen_salt('bf'))`,
  email_confirmed_at: 'now()',
  raw_app_meta_data: `'{"provider":"email","providers":["email"]}'`,
  raw_user_meta_data: `'{"nama":"Admin Uji Alur"}'`,
  created_at: 'now()',
  updated_at: 'now()',
}
// GoTrue membaca baris auth.users ke struct Go; kolom teks yang NULL bisa membuat
// login gagal "Database error querying schema", jadi diisi string kosong.
for (const k of [
  'confirmation_token',
  'recovery_token',
  'email_change',
  'email_change_token_new',
  'email_change_token_current',
  'phone_change',
  'phone_change_token',
  'reauthentication_token',
]) {
  if (kolom.includes(k)) nilai[k] = "''"
}
if (kolom.includes('email_change_confirm_status')) nilai.email_change_confirm_status = '0'

const dipakai = Object.keys(nilai).filter((k) => kolom.includes(k))
await sql(`insert into auth.users (${dipakai.join(', ')}) values (${dipakai.map((k) => nilai[k]).join(', ')})`)

const tokenRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: sandi }),
})
const token = await tokenRes.json()
if (!token.access_token) {
  console.error('login gagal:', token)
  process.exit(1)
}
const jwt = token.access_token
catat('akun uji bisa login', true)

const api = async (path, init = {}) => {
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: anon,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
  const teks = await r.text()
  let isi = null
  try {
    isi = teks ? JSON.parse(teks) : null
  } catch {
    isi = teks
  }
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(isi)}`)
  return isi
}

try {
  const peran = await api('rpc/klaim_akun', {
    method: 'POST',
    body: JSON.stringify({ p_nama: 'Admin Uji Alur', p_kode: process.env.NAMI_KODE_PEMILIK || null }),
  })
  catat('klaim akun pertama jadi admin', peran === 'admin', `peran=${peran}`)

  const [gudang] = await api('gudang', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ kode: 'UJI-G1', nama: 'Gudang Uji' }),
  })
  const [rak] = await api('lokasi', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ gudang_id: gudang.id, kode: 'UJI-A1', label: 'Rak uji' }),
  })
  catat('buat gudang & rak', Boolean(gudang.id && rak.id))

  const [barang] = await api('barang', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ kode_sku: 'UJI-1', nama: 'Barang Uji', satuan: 'pcs', stok_min: 5 }),
  })
  await api('barang_satuan', {
    method: 'POST',
    body: JSON.stringify({ barang_id: barang.id, urutan: 2, satuan: 'dus', rasio: 12 }),
  })
  catat('buat barang + satuan dus (isi 12)', true)

  const [mutasi] = await api('mutasi', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      gudang_id: gudang.id,
      barang_id: barang.id,
      jenis: 'masuk',
      jumlah: 36,
      ke_lokasi_id: rak.id,
      pembuat_id: uid,
      satuan_pakai: 'dus',
      rasio_pakai: 12,
      referensi: 'uji alur',
    }),
  })
  catat('catat masuk 3 dus = 36 pcs', Number(mutasi.jumlah) === 36, `tersimpan=${mutasi.jumlah}`)

  const [stokBarang] = await api(`v_stok_barang?barang_id=eq.${barang.id}&select=jumlah,di_bawah_min,satuan`)
  catat(
    'stok barang jadi 36 pcs',
    Number(stokBarang.jumlah) === 36 && stokBarang.di_bawah_min === false,
    `jumlah=${stokBarang.jumlah}, di_bawah_min=${stokBarang.di_bawah_min}`,
  )

  const [stokRak] = await api(`v_stok_lokasi?lokasi_id=eq.${rak.id}&barang_id=eq.${barang.id}&select=jumlah`)
  catat('stok di rak jadi 36', Number(stokRak.jumlah) === 36, `jumlah=${stokRak.jumlah}`)

  const keluarTerlalu = await api('mutasi', {
    method: 'POST',
    body: JSON.stringify({
      gudang_id: gudang.id,
      barang_id: barang.id,
      jenis: 'keluar',
      jumlah: 40,
      dari_lokasi_id: rak.id,
      pembuat_id: uid,
    }),
  }).then(
    () => null,
    (e) => e,
  )
  catat('keluar melebihi stok ditolak', keluarTerlalu instanceof Error, String(keluarTerlalu?.message ?? '').slice(0, 90))

  await api('rpc/batalkan_mutasi', {
    method: 'POST',
    body: JSON.stringify({ p_mutasi: mutasi.id, p_alasan: 'uji alur' }),
  })
  const [stokBatal] = await api(`v_stok_barang?barang_id=eq.${barang.id}&select=jumlah`)
  catat('pembatalan mengembalikan stok ke 0', Number(stokBatal.jumlah) === 0, `jumlah=${stokBatal.jumlah}`)

  const diBawahMin = await api(`v_stok_barang?barang_id=eq.${barang.id}&select=di_bawah_min`)
  catat('barang di bawah minimum ditandai', diBawahMin[0].di_bawah_min === true, `di_bawah_min=${diBawahMin[0].di_bawah_min}`)
} finally {
  await bersihkan()
}

for (const h of hasil) console.log(`${h.lulus ? 'LULUS' : 'GAGAL'}  ${h.nama}${h.catatan ? ` — ${h.catatan}` : ''}`)
const gagal = hasil.filter((h) => !h.lulus).length
console.log(`\n${hasil.length} uji alur, ${hasil.length - gagal} lulus, ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
