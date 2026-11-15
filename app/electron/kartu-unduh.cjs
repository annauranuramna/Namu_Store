// Kartu progres unduhan pembaruan: jendela kecil tanpa tombol yang menempel di pojok kanan
// bawah jendela aplikasi. Tujuannya satu — operator bisa melihat sendiri bahwa versi baru
// sedang diunduh dan sudah sampai berapa persen, tanpa harus menebak atau menunggu diam-diam.
const { BrowserWindow } = require('electron')

const LEBAR = 340
const TINGGI = 126
const JARAK = 20

const HALAMAN = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #101a15; }
  .kartu {
    box-sizing: border-box; height: calc(100% - 12px); margin: 6px; padding: 15px 16px 14px;
    background: #ffffff; border: 1px solid rgba(16, 26, 21, 0.12);
    border-radius: 14px; box-shadow: 0 14px 34px rgba(16, 26, 21, 0.18);
    display: flex; flex-direction: column; gap: 9px;
  }
  .judul { margin: 0; font-size: 13.5px; font-weight: 650; letter-spacing: 0.01em; }
  .jalur { height: 6px; border-radius: 999px; background: rgba(16, 26, 21, 0.09); overflow: hidden; }
  .isi { height: 100%; width: 0; border-radius: 999px; background: #0f6b46; transition: width 0.25s ease; }
  .rinci { margin: 0; font-size: 12px; font-weight: 600; color: rgba(16, 26, 21, 0.66); font-variant-numeric: tabular-nums; }
  .kecil { margin: 0; margin-top: auto; font-size: 11px; color: rgba(16, 26, 21, 0.48); }
</style>
</head>
<body>
  <div class="kartu">
    <p class="judul" id="judul">Mengunduh versi baru</p>
    <div class="jalur"><div class="isi" id="isi"></div></div>
    <p class="rinci" id="rinci">Menyiapkan unduhan…</p>
    <p class="kecil">Aplikasi tetap bisa dipakai.</p>
  </div>
</body>
</html>`

let kartu = null
let indukDipakai = null
let tutupNanti = null

const mb = (byte) => {
  const n = Number(byte) / (1024 * 1024)
  if (!Number.isFinite(n) || n <= 0) return '0'
  return n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace('.', ',')
}

function tempatkan() {
  if (!kartu || kartu.isDestroyed() || !indukDipakai || indukDipakai.isDestroyed()) return
  const b = indukDipakai.getContentBounds()
  kartu.setBounds({
    x: Math.round(b.x + b.width - LEBAR - JARAK),
    y: Math.round(b.y + b.height - TINGGI - JARAK),
    width: LEBAR,
    height: TINGGI,
  })
}

function ikutiJendelaInduk(induk) {
  const geser = () => tempatkan()
  const kenaTutup = () => tutup()
  induk.on('resize', geser)
  induk.on('move', geser)
  induk.on('minimize', sembunyikan)
  induk.on('restore', tampilkanLagi)
  induk.once('closed', kenaTutup)
  return () => {
    if (induk.isDestroyed()) return
    induk.removeListener('resize', geser)
    induk.removeListener('move', geser)
    induk.removeListener('minimize', sembunyikan)
    induk.removeListener('restore', tampilkanLagi)
    induk.removeListener('closed', kenaTutup)
  }
}

function sembunyikan() {
  if (kartu && !kartu.isDestroyed()) kartu.hide()
}

function tampilkanLagi() {
  if (kartu && !kartu.isDestroyed()) kartu.showInactive()
}

let lepasIkatan = null

function tutup() {
  if (tutupNanti) {
    clearTimeout(tutupNanti)
    tutupNanti = null
  }
  try {
    lepasIkatan?.()
  } catch {}
  lepasIkatan = null
  const lama = kartu
  kartu = null
  indukDipakai = null
  if (lama && !lama.isDestroyed()) lama.destroy()
}

function buka(induk, versi) {
  if (kartu && !kartu.isDestroyed()) return
  if (!induk || induk.isDestroyed()) return
  indukDipakai = induk
  // Kartu tidak pernah mengambil fokus dan kliknya diteruskan ke jendela di bawahnya,
  // jadi mengetik atau mengklik di aplikasi tidak pernah terhalang oleh kartu ini.
  kartu = new BrowserWindow({
    width: LEBAR,
    height: TINGGI,
    parent: induk,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    acceptFirstMouse: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  })
  kartu.setIgnoreMouseEvents(true)
  const versiAman = String(versi ?? '').replace(/[^0-9A-Za-z.+_-]/g, '')
  kartu.webContents.once('did-finish-load', () => {
    if (!kartu || kartu.isDestroyed()) return
    tempatkan()
    kartu
      .webContents.executeJavaScript(
        `document.getElementById('judul').textContent = ${JSON.stringify(
          versiAman ? `Mengunduh versi baru ${versiAman}` : 'Mengunduh versi baru',
        )}`,
      )
      .catch(() => {})
    kartu.showInactive()
  })
  kartu.once('closed', () => {
    if (kartu && !kartu.isDestroyed()) return
    kartu = null
  })
  lepasIkatan = ikutiJendelaInduk(induk)
  kartu.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HALAMAN)).catch(() => tutup())
}

function perbarui(persen, diterima, total) {
  if (!kartu || kartu.isDestroyed()) return false
  const p = Math.max(0, Math.min(100, Number(persen) || 0))
  const byte = Number(total) > 0
    ? `${mb(diterima)} MB dari ${mb(total)} MB`
    : Number(diterima) > 0
      ? `${mb(diterima)} MB terunduh`
      : ''
  const teks = byte ? `${Math.round(p)}% · ${byte}` : 'Menyiapkan unduhan…'
  kartu.webContents
    .executeJavaScript(
      `document.getElementById('isi').style.width = ${JSON.stringify(p + '%')};
       document.getElementById('rinci').textContent = ${JSON.stringify(teks)};`,
    )
    .catch(() => {})
  return true
}

function gagal() {
  if (!kartu || kartu.isDestroyed()) return
  kartu.webContents
    .executeJavaScript(
      `document.getElementById('rinci').textContent = 'Unduhan terputus, dicoba lagi nanti.';`,
    )
    .catch(() => {})
  if (tutupNanti) clearTimeout(tutupNanti)
  tutupNanti = setTimeout(tutup, 2600)
  tutupNanti.unref?.()
}

module.exports = { buka, perbarui, gagal, tutup, aktif: () => !!kartu && !kartu.isDestroyed() }
