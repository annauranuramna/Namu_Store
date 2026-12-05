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
  const kandidat = []
  const tambah = (akar) => {
    if (akar && !kandidat.includes(akar)) kandidat.push(akar)
  }
  const uji = String(process.env.NAMI_AKAR_DATA || '').trim()
  const disimpan = String(bacaSetelan(userData).akar_data || '').trim()
  if (uji) {
    tambah(uji)
    tambah(akarIngat)
  } else if (modeDemo()) {
    // Demo menghapus foto dan cadangan setiap dibuka, jadi ia harus punya folder
    // sendiri dan tidak boleh menyentuh data asli di D:\Data Namu Store.
    tambah(path.join(userData, 'data-demo'))
  } else {
    // Akar yang sudah pernah dipakai didahulukan: mencabut-pasang flashdisk D: tidak
    // boleh membuat foto pindah folder.
    tambah(akarIngat)
    tambah(disimpan)
    if (driveDTersedia()) tambah(AKAR_BAWAAN)
    tambah(AKAR_CADANGAN)
  }
  tambah(path.join(userData, 'data'))

  if (!buat) {
    akarIngat = kandidat[0]
    return akarIngat
  }

  for (const akar of kandidat) {
    if (!(await bisaDipakai(akar))) continue
    akarIngat = akar
    if (!uji && !modeDemo() && disimpan !== akar) {
      await adopsiDataLama(userData, akar)
      await simpanSetelan(userData, { akar_data: akar })
    }
    return akar
  }
  akarIngat = kandidat[kandidat.length - 1]
  await pastikanFolder(akarIngat)
  return akarIngat
}

// Isi komputer ini: catatan toko (barang, produksi, dan seterusnya) ada di Supabase,
// sedangkan folder data menyimpan foto barang dan cadangan. Saat akar data pindah — mis.
// dari %APPDATA%\Namu Store\data ke C:\Data Namu Store pada pembaruan — foto dan cadangan
// lama disalin sekali supaya tetap terbaca di lokasi baru.
async function adopsiFolder(sumber, tujuan) {
  try {
    if ((await fsp.readdir(tujuan)).length > 0) return
  } catch {}
  try {
    await fsp.cp(sumber, tujuan, { recursive: true, force: false, errorOnExist: false })
  } catch {}
}

async function adopsiDataLama(userData, akar) {
  const lama = path.join(userData, 'data')
  if (path.resolve(lama) === path.resolve(akar)) return
  for (const nama of ['foto', 'cadangan']) {
    await adopsiFolder(path.join(lama, nama), path.join(akar, nama))
  }
}

async function akarAtauGagal(userData) {
  return akarData(userData)
}

// --- Backup demo: satu berkas JSON di drive D, atau di drive C kalau D tidak ada ---
const FOLDER_BACKUP_D = 'D:\\Data Namu Store'
const FOLDER_BACKUP_C = 'C:\\Data Namu Store'
const BERKAS_BACKUP_DEMO = 'backup-demo-namu.json'

function folderBackupDemo() {
  return driveDTersedia() ? FOLDER_BACKUP_D : FOLDER_BACKUP_C
}

// Folder utama dulu, lalu folder satunya: berkas dari versi lama tetap terbaca walau
// drive D sudah tidak dipasang, dan penulisan tetap jalan kalau satu folder terkunci.
function kandidatBackupDemo() {
  const utama = folderBackupDemo()
  return [utama, utama === FOLDER_BACKUP_D ? FOLDER_BACKUP_C : FOLDER_BACKUP_D]
}

function pathBackupDemo(folder = folderBackupDemo()) {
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
  let pesan = ''
  for (const folder of kandidatBackupDemo()) {
    try {
      const mentah = await fsp.readFile(pathBackupDemo(folder), 'utf8')
      const envelope = JSON.parse(mentah)
      // Mendukung format lama (tanpa envelope) maupun format baru.
      const data = envelope && envelope.data ? envelope.data : envelope
      return { ok: true, data, folder }
    } catch (e) {
      pesan = String(e?.message ?? e)
    }
  }
  return { ok: false, pesan, data: null }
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
  adopsiDataLama,
  demoBackupTulis,
  demoBackupBaca,
  demoBackupStatus,
  pathBackupDemo,
}
