const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const crypto = require('node:crypto')
const { shell, safeStorage } = require('electron')

const BERKAS_TOKEN = 'google-drive.bin'
const BERKAS_KLIEN = 'google-client.bin'
const CAKUPAN = 'openid email https://www.googleapis.com/auth/drive.file'
const WAKTU_MASUK = 5 * 60 * 1000

let tokenMemori = null
let kredensial = null

function konfigurasi() {
  if (kredensial?.clientId && kredensial?.clientSecret) return { ...kredensial, sumber: 'tersimpan' }

  const dariEnv = {
    clientId: String(process.env.GOOGLE_CLIENT_ID || process.env.NAMI_GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.GOOGLE_CLIENT_SECRET || process.env.NAMI_GOOGLE_CLIENT_SECRET || '').trim(),
  }
  if (dariEnv.clientId && dariEnv.clientSecret) return { ...dariEnv, sumber: 'env' }

  try {
    const isi = JSON.parse(fs.readFileSync(path.join(__dirname, 'oauth.json'), 'utf8'))
    const clientId = String(isi.client_id || isi.clientId || '').trim()
    const clientSecret = String(isi.client_secret || isi.clientSecret || '').trim()
    if (clientId && clientSecret) return { clientId, clientSecret, sumber: 'berkas' }
  } catch {}

  return { clientId: '', clientSecret: '', sumber: '' }
}

function muatKonfigurasi(userData) {
  kredensial = null
  try {
    const tersandi = fs.readFileSync(path.join(userData, BERKAS_KLIEN), 'utf8').trim()
    if (!tersandi || !safeStorage.isEncryptionAvailable()) return
    const isi = JSON.parse(safeStorage.decryptString(Buffer.from(tersandi, 'base64')))
    const clientId = String(isi.clientId || '').trim()
    const clientSecret = String(isi.clientSecret || '').trim()
    if (clientId && clientSecret) kredensial = { clientId, clientSecret }
  } catch {}
}

function simpanKonfigurasi(userData, clientId, clientSecret) {
  const id = String(clientId || '').trim()
  const rahasia = String(clientSecret || '').trim()
  if (!id || !rahasia) throw new Error('Client ID dan Client Secret harus diisi.')
  if (!/\.apps\.googleusercontent\.com$/i.test(id)) {
    throw new Error('Client ID Google biasanya berakhiran .apps.googleusercontent.com. Periksa lagi.')
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Penyimpanan aman tidak tersedia di perangkat ini, jadi Client ID tidak bisa disimpan.')
  }
  const tersandi = safeStorage
    .encryptString(JSON.stringify({ clientId: id, clientSecret: rahasia }))
    .toString('base64')
  fs.mkdirSync(userData, { recursive: true })
  fs.writeFileSync(path.join(userData, BERKAS_KLIEN), tersandi, { mode: 0o600 })
  kredensial = { clientId: id, clientSecret: rahasia }
  hapusToken(userData)
}

function berkasToken(userData) {
  return path.join(userData, BERKAS_TOKEN)
}

function bacaToken(userData) {
  if (tokenMemori) return tokenMemori
  try {
    const tersandi = fs.readFileSync(berkasToken(userData), 'utf8').trim()
    if (!tersandi || !safeStorage.isEncryptionAvailable()) return null
    const teks = safeStorage.decryptString(Buffer.from(tersandi, 'base64'))
    const data = JSON.parse(teks)
    data.aman = true
    tokenMemori = data
    return data
  } catch {
    return null
  }
}

function simpanToken(userData, data) {
  tokenMemori = data
  try {
    if (!safeStorage.isEncryptionAvailable()) {
      data.aman = false
      return false
    }
    const tersandi = safeStorage.encryptString(JSON.stringify(data)).toString('base64')
    fs.mkdirSync(userData, { recursive: true })
    fs.writeFileSync(berkasToken(userData), tersandi, { mode: 0o600 })
    data.aman = true
    return true
  } catch {
    data.aman = false
    return false
  }
}

function hapusToken(userData) {
  tokenMemori = null
  try {
    fs.rmSync(berkasToken(userData), { force: true })
  } catch {}
}

function statusAuth(userData) {
  const cfg = konfigurasi()
  if (!cfg.clientId || !cfg.clientSecret) {
    return {
      siap: false,
      tersambung: false,
      akun: '',
      tersimpanAman: false,
      pesan: 'Google Drive belum diatur di aplikasi ini. Pemilik toko perlu memasang Client ID Google.',
    }
  }

  const t = bacaToken(userData)
  if (!t) {
    return {
      siap: true,
      tersambung: false,
      akun: '',
      tersimpanAman: false,
      pesan: 'Sambungkan akun Google untuk menyimpan foto dan cadangan di Drive.',
    }
  }

  const masihAdaAkses = Boolean(t.access_token) && Number(t.kedaluwarsa || 0) > Date.now() + 5000
  if (!t.refresh_token && !masihAdaAkses) {
    hapusToken(userData)
    return {
      siap: true,
      tersambung: false,
      akun: '',
      tersimpanAman: false,
      pesan: 'Sesi Google sudah berakhir. Sambungkan ulang akun Google.',
    }
  }

  return {
    siap: true,
    tersambung: true,
    akun: t.email || '',
    tersimpanAman: t.aman !== false,
    pesan: '',
  }
}

function pesanOAuth(isi, status) {
  const kode = String(isi?.error || '')
  const teks = String(isi?.error_description || isi?.error?.message || '')
  if (kode === 'invalid_grant') return 'Sesi Google sudah berakhir. Sambungkan ulang akun Google.'
  if (kode === 'access_denied') return 'Izin Google Drive dibatalkan.'
  if (kode === 'invalid_client') return 'Client ID atau Client Secret Google tidak cocok. Periksa pengaturan aplikasi.'
  if (status === 429) return 'Terlalu banyak permintaan ke Google. Tunggu sebentar lalu coba lagi.'
  if (teks) return `Google menolak permintaan: ${teks}`
  return `Google mengembalikan kode ${status}. Coba lagi.`
}

async function bacaJson(res) {
  const teks = await res.text().catch(() => '')
  if (!teks) return null
  try {
    return JSON.parse(teks)
  } catch {
    return teks
  }
}

async function tokenAkses(userData, paksa = false) {
  const cfg = konfigurasi()
  if (!cfg.clientId || !cfg.clientSecret) throw new Error('Google Drive belum diatur di aplikasi ini.')

  const t = bacaToken(userData)
  if (!t) throw new Error('Google Drive belum tersambung. Sambungkan akun Google dulu.')

  if (!paksa && t.access_token && Number(t.kedaluwarsa || 0) > Date.now() + 60000) {
    return t.access_token
  }

  if (!t.refresh_token) {
    if (t.access_token && Number(t.kedaluwarsa || 0) > Date.now() + 5000) return t.access_token
    hapusToken(userData)
    throw new Error('Sesi Google sudah berakhir. Sambungkan ulang akun Google.')
  }

  let res
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: t.refresh_token,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(30000),
    })
  } catch (e) {
    throw new Error(`Tidak bisa menghubungi Google. Periksa internet. (${String(e?.message ?? e)})`)
  }

  const isi = await bacaJson(res)
  if (!res.ok || !isi?.access_token) {
    if (isi?.error === 'invalid_grant' || res.status === 400) hapusToken(userData)
    throw new Error(pesanOAuth(isi, res.status))
  }

  const baru = {
    ...t,
    access_token: isi.access_token,
    kedaluwarsa: Date.now() + (Number(isi.expires_in) || 3600) * 1000 - 60000,
  }
  simpanToken(userData, baru)
  return baru.access_token
}

async function minta(userData, url, init = {}) {
  const { timeout = 60000, ...sisa } = init
  const lakukan = async (token) => {
    const headers = new Headers(sisa.headers || {})
    headers.set('Authorization', `Bearer ${token}`)
    return fetch(url, {
      ...sisa,
      headers,
      signal: sisa.signal || AbortSignal.timeout(timeout),
    })
  }

  let token = await tokenAkses(userData)
  let res
  try {
    res = await lakukan(token)
  } catch (e) {
    throw new Error(`Tidak bisa menghubungi Google. Periksa internet. (${String(e?.message ?? e)})`)
  }

  if (res.status === 401) {
    token = await tokenAkses(userData, true)
    try {
      res = await lakukan(token)
    } catch (e) {
      throw new Error(`Tidak bisa menghubungi Google. Periksa internet. (${String(e?.message ?? e)})`)
    }
  }
  return res
}

async function apiJson(userData, url, init = {}) {
  const res = await minta(userData, url, init)
  const isi = await bacaJson(res)
  if (!res.ok) {
    const pesan = isi?.error?.message || isi?.error_description || (typeof isi === 'string' ? isi : '')
    const galat = new Error(pesan ? `Google Drive: ${pesan}` : pesanOAuth(isi, res.status))
    galat.status = res.status
    throw galat
  }
  return isi
}

function escapeHtml(nilai) {
  return String(nilai).replace(/[&<>"']/g, (huruf) => {
    if (huruf === '&') return '&amp;'
    if (huruf === '<') return '&lt;'
    if (huruf === '>') return '&gt;'
    if (huruf === '"') return '&quot;'
    return '&#39;'
  })
}

function halamanSelesai(berhasil, pesan) {
  const judul = berhasil ? 'Google Drive tersambung' : 'Google Drive gagal disambungkan'
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${judul}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e8eee9;color:#1d2a24;font-family:system-ui,sans-serif}.k{max-width:26rem;padding:2rem;border-radius:1.25rem;background:#fff;box-shadow:0 20px 60px rgba(15,60,40,.12);text-align:center}h1{font-size:1.25rem}p{line-height:1.6;color:#4c5c54}.t{font-size:.8rem;color:#7b8a82}</style></head>
<body><div class="k"><h1>${judul}</h1><p>${escapeHtml(pesan)}</p><p class="t">Tab ini boleh ditutup.</p></div></body></html>`
}

async function masuk(userData) {
  const cfg = konfigurasi()
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Google Drive belum diatur di aplikasi ini. Pemilik toko perlu memasang Client ID Google.')
  }

  const server = http.createServer()
  await new Promise((selesai, gagal) => {
    server.once('error', gagal)
    server.listen(0, '127.0.0.1', selesai)
  })

  const port = server.address().port
  const alamatKembali = `http://127.0.0.1:${port}`
  const state = crypto.randomBytes(24).toString('base64url')
  const verifier = crypto.randomBytes(48).toString('base64url')
  const tantangan = crypto.createHash('sha256').update(verifier).digest('base64url')

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('redirect_uri', alamatKembali)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', CAKUPAN)
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent select_account')
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', tantangan)
  url.searchParams.set('code_challenge_method', 'S256')

  const kode = await new Promise((selesai, gagal) => {
    let beres = false
    const tutup = () => {
      if (beres) return false
      beres = true
      clearTimeout(waktu)
      server.close()
      return true
    }
    const waktu = setTimeout(() => {
      if (tutup()) gagal(new Error('Waktu masuk Google habis. Coba sambungkan lagi.'))
    }, WAKTU_MASUK)

    server.on('request', (req, res) => {
      let tujuan
      try {
        tujuan = new URL(req.url || '/', alamatKembali)
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Permintaan tidak dikenal.')
        return
      }
      if (tujuan.pathname !== '/' && tujuan.pathname !== '/oauth2callback') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Tidak ditemukan.')
        return
      }
      if (tujuan.searchParams.get('state') !== state) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(halamanSelesai(false, 'Pemeriksaan keamanan gagal. Silakan mulai lagi dari aplikasi.'))
        return
      }

      const galat = tujuan.searchParams.get('error')
      const kodeBalik = tujuan.searchParams.get('code')
      if (galat) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          halamanSelesai(
            false,
            galat === 'access_denied' ? 'Izin dibatalkan. Foto dan cadangan belum bisa disimpan ke Drive.' : `Google: ${galat}`,
          ),
        )
        if (tutup()) gagal(new Error(galat === 'access_denied' ? 'Izin Google Drive dibatalkan.' : `Google: ${galat}`))
        return
      }
      if (!kodeBalik) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(halamanSelesai(false, 'Google tidak mengirim kode izin. Silakan mulai lagi.'))
        return
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(halamanSelesai(true, 'Izin diterima. Namu Store sedang menyelesaikan sambungan — silakan kembali ke aplikasi.'))
      if (tutup()) selesai(kodeBalik)
    })

    shell.openExternal(url.toString()).catch(() => {
      if (tutup()) gagal(new Error('Browser tidak bisa dibuka. Coba sambungkan lagi.'))
    })
  }).finally(() => {
    try {
      server.close()
    } catch {}
  })

  let res
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: kode,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: alamatKembali,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(30000),
    })
  } catch (e) {
    throw new Error(`Izin diterima, tetapi Google tidak bisa dihubungi. (${String(e?.message ?? e)})`)
  }

  const isi = await bacaJson(res)
  if (!res.ok || !isi?.access_token) throw new Error(pesanOAuth(isi, res.status))

  let email = ''
  try {
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${isi.access_token}` },
      signal: AbortSignal.timeout(15000),
    })
    if (info.ok) email = String((await info.json()).email || '')
  } catch {}

  const data = {
    access_token: isi.access_token,
    refresh_token: isi.refresh_token || '',
    kedaluwarsa: Date.now() + (Number(isi.expires_in) || 3600) * 1000 - 60000,
    email,
    cakupan: isi.scope || CAKUPAN,
    dibuat: Date.now(),
  }
  const aman = simpanToken(userData, data)
  return { email, tersimpanAman: aman, adaRefresh: Boolean(data.refresh_token) }
}

async function keluar(userData) {
  const t = bacaToken(userData)
  const token = t?.refresh_token || t?.access_token || ''
  hapusToken(userData)
  if (!token) return
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10000),
    })
  } catch {}
}

module.exports = {
  CAKUPAN,
  konfigurasi,
  muatKonfigurasi,
  simpanKonfigurasi,
  statusAuth,
  masuk,
  keluar,
  tokenAkses,
  minta,
  apiJson,
  hapusToken,
}
