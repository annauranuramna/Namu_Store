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

module.exports = {
  NAMA_FOLDER,
  bacaSetelan,
  simpanSetelan,
  modeLokal,
  pastikanFolder,
  akarData,
  akarAtauGagal,
}
