const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')

const NAMA_FOLDER = 'Namu Store'
const NAMA_SETELAN = 'setelan.json'
const AKAR_BAWAAN = 'D:\\Data Namu Store'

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
    tambah(akarIngat)
    if (driveDTersedia()) tambah(AKAR_BAWAAN)
  }
  tambah(path.join(userData, 'data'))

  if (!buat) {
    akarIngat = kandidat[0]
    return akarIngat
  }

  for (const akar of kandidat) {
    if (await bisaDipakai(akar)) {
      akarIngat = akar
      return akar
    }
  }
  akarIngat = kandidat[kandidat.length - 1]
  await pastikanFolder(akarIngat)
  return akarIngat
}

async function akarAtauGagal(userData) {
  return akarData(userData)
}

// --- Backup demo ke D: drive ---
const FOLDER_BACKUP_DEMO = 'D:\\Data Namu Store'
const BERKAS_BACKUP_DEMO = 'backup-demo-namu.json'

function pathBackupDemo() {
  return path.join(FOLDER_BACKUP_DEMO, BERKAS_BACKUP_DEMO)
}

async function demoBackupTulis(muatan) {
  try {
    await fsp.mkdir(FOLDER_BACKUP_DEMO, { recursive: true })
    // Simpan sebagai 1 file tunggal: envelope berisi versi, waktu, dan data demo.
    const envelope = {
      versi: 1,
      dibuat_pada: new Date().toISOString(),
      data: muatan,
    }
    await fsp.writeFile(pathBackupDemo(), JSON.stringify(envelope), 'utf8')
    return { ok: true }
  } catch (e) {
    return { ok: false, pesan: String(e?.message ?? e) }
  }
}

async function demoBackupBaca() {
  try {
    const mentah = await fsp.readFile(pathBackupDemo(), 'utf8')
    const envelope = JSON.parse(mentah)
    // Mendukung format lama (tanpa envelope) maupun format baru.
    const data = envelope && envelope.data ? envelope.data : envelope
    return { ok: true, data }
  } catch (e) {
    return { ok: false, pesan: String(e?.message ?? e), data: null }
  }
}

function demoBackupStatus() {
  try {
    const stat = fs.statSync(pathBackupDemo())
    return { ok: true, ada: true, waktu: stat.mtime.toISOString(), ukuran: stat.size }
  } catch {
    return { ok: true, ada: false }
  }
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
