const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')

const NAMA_FOLDER = 'Namu Store'
const NAMA_SETELAN = 'setelan.json'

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

async function pastikanFolder(akar) {
  await fsp.mkdir(path.join(akar, 'foto'), { recursive: true })
  await fsp.mkdir(path.join(akar, 'cadangan'), { recursive: true })
}

async function akarData(userData, opsi = {}) {
  const { buat = true } = opsi
  const uji = String(process.env.NAMI_AKAR_DATA || '').trim()
  const akar = uji || akarIngat || path.join(userData, 'data')
  akarIngat = akar
  if (buat) await pastikanFolder(akar)
  return akar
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
