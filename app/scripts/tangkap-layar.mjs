// Tangkapan layar headless untuk memeriksa UI. Bukan bagian aplikasi.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const port = 9224
const alamat = 'http://127.0.0.1:5173'
const keluar = fileURLToPath(new URL('../../tangkapan-layar/', import.meta.url))
fs.mkdirSync(keluar, { recursive: true })

const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'namu-chrome-'))
const anak = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--force-device-scale-factor=1',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profil}`,
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const tunggu = (ms) => new Promise((r) => setTimeout(r, ms))

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`)
      const daftar = await r.json()
      const halaman = daftar.find((x) => x.type === 'page')
      if (halaman) return halaman.webSocketDebuggerUrl
    } catch {}
    await tunggu(250)
  }
  throw new Error('Chrome headless tidak bisa dihubungi')
}

const wsUrl = await target()
const ws = new WebSocket(wsUrl)
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = rej
})

let nomor = 0
const menunggu = new Map()
const kejadian = new Map()

ws.onmessage = (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && menunggu.has(msg.id)) {
    const { res, rej } = menunggu.get(msg.id)
    menunggu.delete(msg.id)
    if (msg.error) rej(new Error(JSON.stringify(msg.error)))
    else res(msg.result)
    return
  }
  if (msg.method && kejadian.has(msg.method)) {
    for (const f of kejadian.get(msg.method)) f(msg.params)
    kejadian.delete(msg.method)
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails
    console.log('  ! ' + (d.exception?.description ?? d.text))
  }
}

function kirim(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++nomor
    menunggu.set(id, { res, rej })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

function sekali(method, batas = 12000) {
  return new Promise((res, rej) => {
    const waktu = setTimeout(() => rej(new Error(`menunggu ${method} terlalu lama`)), batas)
    kejadian.set(method, [
      (p) => {
        clearTimeout(waktu)
        res(p)
      },
    ])
  })
}

async function nilai(ekspresi) {
  const r = await kirim('Runtime.evaluate', { expression: ekspresi, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) {
    const d = r.exceptionDetails.exception?.description ?? r.exceptionDetails.text
    throw new Error(d ?? 'evaluasi gagal')
  }
  return r.result?.value
}

async function tungguTeks(teks, batas = 15000) {
  await nilai(`new Promise((resolve, reject) => {
    const t0 = Date.now();
    const i = setInterval(() => {
      if (document.body.innerText.includes(${JSON.stringify(teks)})) { clearInterval(i); resolve(true); }
      else if (Date.now() - t0 > ${batas}) { clearInterval(i); reject(new Error('Teks tidak muncul: ${teks}')); }
    }, 150);
  })`)
}

async function layar(nama) {
  const r = await kirim('Page.captureScreenshot', { format: 'png', fromSurface: true })
  fs.writeFileSync(path.join(keluar, nama), Buffer.from(r.data, 'base64'))
  console.log(`  ${nama}`)
}

async function klikTeks(teks, hanyaNav = false) {
  const ok = await nilai(`(() => {
    const daftar = [...document.querySelectorAll(${hanyaNav ? "'button.nav-tombol'" : "'button'"})];
    const b = daftar.find((x) => x.textContent.includes(${JSON.stringify(teks)}));
    if (!b) return false;
    b.click();
    return true;
  })()`)
  if (!ok) throw new Error(`Tombol tidak ditemukan: ${teks}`)
}

async function pasangMetrik(width, height, mobile) {
  await kirim('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
    screenWidth: width,
    screenHeight: height,
  })
}

async function buka(url) {
  const load = sekali('Page.loadEventFired')
  await kirim('Page.navigate', { url })
  await load
  await nilai('document.fonts.ready.then(() => true)')
  await tunggu(1800)
}

try {
  await kirim('Page.enable')
  await kirim('Runtime.enable')
  await pasangMetrik(1440, 1000, false)

  console.log('membuka halaman masuk')
  await buka(alamat)
  await layar('01-masuk.png')

  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  const email = process.env.DEMO_EMAIL
  const sandi = process.env.DEMO_PASSWORD
  if (!url || !anon || !email || !sandi) throw new Error('env demo belum lengkap')

  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: sandi }),
  })
  const sesi = await res.json()
  if (!sesi.access_token) throw new Error(`login gagal: ${JSON.stringify(sesi).slice(0, 300)}`)
  sesi.expires_at = Math.floor(Date.now() / 1000) + Number(sesi.expires_in ?? 3600)
  const kunci = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`

  await nilai(`localStorage.setItem(${JSON.stringify(kunci)}, ${JSON.stringify(JSON.stringify(sesi))})`)
  console.log('masuk sebagai', sesi.user.email)
  await buka(alamat)
  await tungguTeks('Catatan terakhir')
  await layar('02-input.png')

  await klikTeks('Barang', true)
  await tungguTeks('Daftar stok')
  await tunggu(500)
  await layar('03-barang.png')

  await klikTeks('Barang baru')
  await tungguTeks('Simpan barang')
  await tunggu(350)
  await layar('04-barang-baru.png')

  await klikTeks('Tutup')
  await klikTeks('Gudang & rak', true)
  await tungguTeks('Daftar gudang')
  await tunggu(500)
  await layar('05-gudang.png')

  await klikTeks('Input stok', true)
  await tungguTeks('Catatan terakhir')
  await tunggu(400)

  await nilai(`(() => {
    const kolom = document.querySelector('input[aria-label="Ketik nama atau kode barang"]');
    kolom.focus();
    kolom.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  })()`)
  await kirim('Input.insertText', { text: 'Kaos' })
  await tunggu(400)
  await nilai(`(() => {
    const opsi = [...document.querySelectorAll('.saran-baris')].find((x) => x.innerText.includes('Kaos Katun'));
    if (!opsi) throw new Error('daftar saran barang tidak muncul');
    opsi.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  })()`)
  await tungguTeks('Kaos Katun Combed 30s')
  await tunggu(500)

  await nilai(`(() => {
    const angka = document.querySelector('input.isian-angka');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(angka, '2');
    angka.dispatchEvent(new Event('input', { bubbles: true }));
    const satuan = [...document.querySelectorAll('select')].find((s) =>
      [...s.options].some((o) => o.textContent.includes('isi 12')));
    if (satuan) {
      const setel = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setel.call(satuan, 'dus');
      satuan.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  })()`)
  await tunggu(700)
  await layar('06-input-terisi.png')

  const adaBatal = await nilai(`(() => {
    const b = document.querySelector('button[aria-label^="Batalkan catatan"]');
    if (!b) return false;
    b.click();
    return true;
  })()`)
  if (adaBatal) {
    await tungguTeks('Batalkan catatan?')
    await tunggu(350)
    await layar('07-dialog-batal.png')
    await nilai(`document.querySelector('button[aria-label="Tutup"]').click()`)
    await tunggu(300)
  }

  await pasangMetrik(390, 844, true)
  await buka(alamat)
  await tungguTeks('Input stok')
  await tunggu(800)
  await layar('08-hp-input.png')

  console.log('selesai')
} finally {
  try {
    await kirim('Browser.close')
  } catch {}
  await tunggu(500)
  try {
    anak.kill()
  } catch {}
  try {
    fs.rmSync(profil, { recursive: true, force: true })
  } catch {}
  ws.close()
}
