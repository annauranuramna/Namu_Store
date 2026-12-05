const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')

const NAMA_FOLDER = 'Namu Store'
const NAMA_SETELAN = 'setelan.json'
const AKAR_BAWAAN = 'D:\\Data Namu Store'
// Tanpa drive D, data ditaruh di drive sistem: satu folder yang gampang dicari pengguna
// dan tidak ikut hilang saat aplikasi di-uninstall.
const AKAR_CADANGAN = 'C:\\Data Namu Store'

let akarIngat = ''

function bacaSetelan(userData) {
  try {
    return JSON.parse(fs.readFileSync(path.join(userData, NAMA_SETELAN), 'utf8'))
  } catch {
    return {}
  }
}

async function simpanSetelan(userData, bagian) {
  const berkas = path.join(userData, NAMA_SETELAN)
  const baru = { ...bacaSetelan(userData), ...bagian }
  try {
    await fsp.mkdir(userData, { recursive: true })
    await fsp.writeFile(berkas, JSON.stringify(baru, null, 2))
  } catch {}
  return baru
}

function modeLokal() {
  return Boolean(String(process.env.NAMI_AKAR_DATA || '').trim())
}

function modeDemo() {
  if (process.env.NAMU_DEMO === '1') return true
  try {
    return require(path.join(__dirname, '..', 'package.json')).namuDemo === true
  } catch {
    return false
  }
}

async function pastikanFolder(akar) {
  await fsp.mkdir(path.join(akar, 'foto'), { recursive: true })
  await fsp.mkdir(path.join(akar, 'cadangan'), { recursive: true })
}

function driveDTersedia() {
  if (process.platform !== 'win32') return false
  try {
    return fs.statSync('D:\\').isDirectory()
  } catch {
    return false
  }
}

async function bisaDipakai(akar) {
  try {
    await pastikanFolder(akar)
    return true
  } catch {
    return false
  }
}

async function akarData(userData, opsi = {}) {
  const { buat = true } = opsi
  // Halaman foto memanggil ini untuk tiap gambar; lokasi yang sudah dipilih cukup dipakai
  // ulang selama prosesnya hidup.
  if (buat && akarIngat && profilIngat === userData) return akarIngat

  const kandidat = []
  const tambah = (akar) => {
    if (akar && !kandidat.includes(akar)) kandidat.push(akar)
  }
  const uji = String(process.env.NAMI_AKAR_DATA || '').trim()
  if (uji) {
    tambah(uji)
    tambah(akarIngat)
  } else if (modeDemo()) {
    // Demo menghapus foto dan cadangan setiap dibuka, jadi ia harus punya folder
    // sendiri dan tidak boleh menyentuh data asli di D:\Data Namu Store.
    tambah(path.join(userData, 'data-demo'))
  } else {
    // Drive D dipakai kalau ada. Tanpa D, data disimpan di drive sistem supaya tetap satu
    // folder yang gampang dicari dan tidak ikut hilang saat aplikasi di-uninstall.
    if (driveDTersedia()) tambah(AKAR_BAWAAN)
    tambah(AKAR_CADANGAN)
  }
  tambah(path.join(userData, 'data'))

  if (!buat) return kandidat[0]

  for (const akar of kandidat) {
    if (!(await bisaDipakai(akar))) continue
    if (!uji && !modeDemo() && !adopsiSelesai) {
      adopsiSelesai = true
      await adopsiDataLama(akar, kandidat)
    }
    akarIngat = akar
    profilIngat = userData
    return akar
  }
  akarIngat = kandidat[kandidat.length - 1]
  profilIngat = userData
  await pastikanFolder(akarIngat)
  return akarIngat
}

// Catatan toko ada di Supabase; folder data hanya menyimpan foto barang dan cadangan.
// Foto dan cadangan bisa tertinggal di lokasi lain: sebelum pembaruan isinya ada di
// %APPDATA%\Namu Store\data, dan saat drive D dicabut-pasang lokasinya berpindah antara
// D:\ dan C:\. Berkas yang belum ada di lokasi aktif disalin dari lokasi lain sekali per
// proses, jadi tidak ada foto yang hilang hanya karena foldernya berganti.
async function adopsiFolder(sumber, tujuan) {
  try {
    await fsp.cp(sumber, tujuan, { recursive: true, force: false, errorOnExist: false })
  } catch {}
}

// Urutan kandidat menentukan berkas mana yang dipertahankan kalau namanya sama: folder
// drive lain lebih dulu, %APPDATA%\Namu Store\data (sisa versi lama) paling akhir.
async function adopsiDataLama(akar, kandidat) {
  const sudah = new Set()
  for (const dari of kandidat) {
    const kunci = path.resolve(dari)
    if (kunci === path.resolve(akar) || sudah.has(kunci)) continue
    sudah.add(kunci)
    for (const nama of ['foto', 'cadangan']) {
      await adopsiFolder(path.join(dari, nama), path.join(akar, nama))
    }
  }
}

let adopsiSelesai = false
let profilIngat = ''

async function akarAtauGagal(userData) {
  return akarData(userData)
}

// --- Backup demo: satu berkas JSON di drive D, atau di drive C kalau D tidak ada ---
const BERKAS_BACKUP_DEMO = 'backup-demo-namu.json'

// Folder aktif dulu, lalu folder satunya: berkas dari versi lama tetap terbaca walau
// drive D sudah tidak dipasang, dan penulisan tetap jalan kalau satu folder terkunci.
function kandidatBackupDemo() {
  return driveDTersedia() ? [AKAR_BAWAAN, AKAR_CADANGAN] : [AKAR_CADANGAN, AKAR_BAWAAN]
}

function pathBackupDemo(folder = kandidatBackupDemo()[0]) {
  return path.join(folder, BERKAS_BACKUP_DEMO)
}

async function demoBackupTulis(muatan) {
  // Simpan sebagai 1 file tunggal: envelope berisi versi, waktu, dan data demo.
  const isi = JSON.stringify({
    versi: 1,
    dibuat_pada: new Date().toISOString(),
    data: muatan,
  })
  let pesan = ''
  for (const folder of kandidatBackupDemo()) {
    try {
      await fsp.mkdir(folder, { recursive: true })
      await fsp.writeFile(pathBackupDemo(folder), isi, 'utf8')
      return { ok: true, folder }
    } catch (e) {
      pesan = String(e?.message ?? e)
    }
  }
  return { ok: false, pesan }
}

async function demoBackupBaca() {
  // Yang dipakai berkas paling baru, supaya isi yang dipulihkan sama dengan yang
  // dilaporkan demoBackupStatus saat backup pernah ditulis di dua folder.
  let terbaru = null
  for (const folder of kandidatBackupDemo()) {
    try {
      const stat = await fsp.stat(pathBackupDemo(folder))
      if (!terbaru || stat.mtimeMs > terbaru.mtimeMs) terbaru = { folder, mtimeMs: stat.mtimeMs }
    } catch {}
  }
  if (!terbaru) return { ok: false, pesan: 'Belum ada backup demo.', data: null }
  try {
    const mentah = await fsp.readFile(pathBackupDemo(terbaru.folder), 'utf8')
    const envelope = JSON.parse(mentah)
    // Mendukung format lama (tanpa envelope) maupun format baru.
    const data = envelope && envelope.data ? envelope.data : envelope
    return { ok: true, data, folder: terbaru.folder }
  } catch (e) {
    return { ok: false, pesan: String(e?.message ?? e), data: null }
  }
}

function demoBackupStatus() {
  let terbaru = null
  for (const folder of kandidatBackupDemo()) {
    try {
      const stat = fs.statSync(pathBackupDemo(folder))
      if (!terbaru || stat.mtimeMs > terbaru.mtimeMs) {
        terbaru = { mtimeMs: stat.mtimeMs, waktu: stat.mtime.toISOString(), ukuran: stat.size }
      }
    } catch {}
  }
  if (!terbaru) return { ok: true, ada: false }
  return { ok: true, ada: true, waktu: terbaru.waktu, ukuran: terbaru.ukuran }
}

module.exports = {
  NAMA_FOLDER,
  bacaSetelan,
  simpanSetelan,
  modeLokal,
  pastikanFolder,
  akarData,
  akarAtauGagal,
  demoBackupTulis,
  demoBackupBaca,
  demoBackupStatus,
  pathBackupDemo,
}
