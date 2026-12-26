const crypto = require('node:crypto')
const path = require('node:path')
const { statusAuth, masuk, keluar, minta, apiJson, hapusToken } = require('./google.cjs')
const { bacaSetelan, simpanSetelan, modeLokal, akarData, NAMA_FOLDER } = require('./penyimpanan.cjs')
const {
  MAKS_FOTO,
  MAKS_BYTE,
  namaFolderSku,
  daftarFotoLokal,
  tulisFotoBuffer,
  bacaFotoBerkas,
} = require('./foto.cjs')

const MIME_FOLDER = 'application/vnd.google-apps.folder'
const FIELDS_FOLDER = 'id,name,mimeType,appProperties,parents,modifiedTime'
const FIELDS_FILE = 'id,name,size,modifiedTime,appProperties,parents'

let akarTerverifikasi = { kunci: '', ids: null }
let indeks = { kunci: '', waktu: 0, map: new Map(), janji: null }
let folderSku = { kunci: '', map: new Map() }
let folderCadangan = { kunci: '', map: new Map() }

function duaAngka(n) {
  return String(n).padStart(2, '0')
}

function tanggalLokal(d = new Date()) {
  return `${d.getFullYear()}-${duaAngka(d.getMonth() + 1)}-${duaAngka(d.getDate())}`
}

function setelanDrive(userData) {
  const isi = bacaSetelan(userData)
  return isi.drive && typeof isi.drive === 'object' ? isi.drive : {}
}

async function simpanDrive(userData, bagian) {
  await simpanSetelan(userData, { drive: { ...setelanDrive(userData), ...bagian } })
  return setelanDrive(userData)
}

function kunciAkun(userData) {
  const s = setelanDrive(userData)
  return `${s.akun || ''}|${s.akarId || ''}|${modeLokal() ? 'uji' : 'drive'}`
}

function nilaiQ(nilai) {
  return String(nilai).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

function propertiQ(properti) {
  return Object.entries(properti)
    .map(([k, v]) => `appProperties has { key='${k}' and value='${nilaiQ(v)}' }`)
    .join(' and ')
}

async function daftarFile(userData, q, fields, batasHalaman = 30) {
  const hasil = []
  let pageToken = ''
  let halaman = 0
  do {
    const params = new URLSearchParams({
      q,
      spaces: 'drive',
      pageSize: '1000',
      fields: `nextPageToken,files(${fields})`,
    })
    if (pageToken) params.set('pageToken', pageToken)
    const isi = await apiJson(userData, `https://www.googleapis.com/drive/v3/files?${params}`)
    hasil.push(...(isi?.files || []))
    pageToken = isi?.nextPageToken || ''
    halaman++
  } while (pageToken && halaman < batasHalaman)
  return hasil
}

async function buatFolder(userData, nama, indukId, properti) {
  return apiJson(
    userData,
    'https://www.googleapis.com/drive/v3/files?fields=id,name,appProperties,parents',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: nama,
        mimeType: MIME_FOLDER,
        parents: [indukId],
        appProperties: properti,
      }),
    },
  )
}

async function pastikanFolder(userData, indukId, nama, properti) {
  const q = `'${indukId}' in parents and mimeType = '${MIME_FOLDER}' and trashed = false and ${propertiQ(properti)}`
  const ada = (await daftarFile(userData, q, FIELDS_FOLDER))[0]
  if (ada) return ada.id
  return (await buatFolder(userData, nama, indukId, properti)).id
}

async function pastikanAkar(userData, paksa = false) {
  if (modeLokal()) return null
  const kunci = kunciAkun(userData)
  if (!paksa && akarTerverifikasi.kunci === kunci && akarTerverifikasi.ids) return akarTerverifikasi.ids

  const setelan = setelanDrive(userData)
  let akarId = setelan.akarId || ''

  if (akarId) {
    try {
      const berkas = await apiJson(userData, `https://www.googleapis.com/drive/v3/files/${akarId}?fields=id,trashed`)
      if (berkas?.trashed) throw Object.assign(new Error('Folder Namu Store sudah dihapus di Drive.'), { status: 404 })
    } catch (e) {
      if (e.status === 404 || e.status === 403) {
        akarId = ''
        await simpanDrive(userData, { akarId: '', fotoId: '', cadanganId: '' })
      } else {
        throw e
      }
    }
  }

  if (!akarId) {
    const q = `mimeType = '${MIME_FOLDER}' and trashed = false and ${propertiQ({ namu: 'akar' })}`
    const ada = (await daftarFile(userData, q, FIELDS_FOLDER))[0]
    const folder = ada || (await buatFolder(userData, NAMA_FOLDER, 'root', { namu: 'akar' }))
    akarId = folder.id
    await simpanDrive(userData, { akarId, fotoId: '', cadanganId: '' })
  }

  const sekarang = setelanDrive(userData)
  let fotoId = sekarang.fotoId || ''
  let cadanganId = sekarang.cadanganId || ''
  if (!fotoId) fotoId = await pastikanFolder(userData, akarId, 'foto', { namu: 'folder', jenis: 'foto' })
  if (!cadanganId) {
    cadanganId = await pastikanFolder(userData, akarId, 'cadangan', { namu: 'folder', jenis: 'cadangan' })
  }
  if (sekarang.fotoId !== fotoId || sekarang.cadanganId !== cadanganId) {
    await simpanDrive(userData, { fotoId, cadanganId })
  }

  const ids = { akarId, fotoId, cadanganId }
  akarTerverifikasi = { kunci: kunciAkun(userData), ids }
  return ids
}

function kosongkanCache() {
  akarTerverifikasi = { kunci: '', ids: null }
  indeks = { kunci: '', waktu: 0, map: new Map(), janji: null }
  folderSku = { kunci: '', map: new Map() }
  folderCadangan = { kunci: '', map: new Map() }
}

function isiIndeks(files) {
  const map = new Map()
  for (const f of files) {
    const sku = String(f.appProperties?.sku || '')
    const urutan = Number(f.appProperties?.urutan)
    if (!sku || !Number.isInteger(urutan) || urutan < 1 || urutan > MAKS_FOTO) continue
    const kunci = `${sku}|${urutan}`
    const ada = map.get(kunci)
    if (!ada || String(f.modifiedTime || '') > String(ada.modifiedTime || '')) {
      map.set(kunci, {
        id: f.id,
        sku,
        urutan,
        ukuran: Number(f.size || 0),
        modifiedTime: f.modifiedTime || '',
      })
    }
  }
  return map
}

async function indeksFoto(userData, paksa = false) {
  if (modeLokal()) return new Map()
  const kunci = kunciAkun(userData)
  if (paksa && indeks.janji) {
    try {
      await indeks.janji
    } catch {}
  }
  if (!paksa && indeks.kunci === kunci && Date.now() - indeks.waktu < 60000) return indeks.map
  if (indeks.janji && indeks.kunci === kunci) return indeks.janji

  if (indeks.kunci !== kunci) indeks = { kunci, waktu: 0, map: new Map(), janji: null }
  const janji = (async () => {
    const files = await daftarFile(
      userData,
      `trashed = false and ${propertiQ({ namu: 'foto' })}`,
      FIELDS_FILE,
    )
    const map = isiIndeks(files)
    indeks = { kunci, waktu: Date.now(), map, janji: null }
    return map
  })().catch((e) => {
    if (indeks.kunci === kunci) indeks.janji = null
    throw e
  })
  indeks.janji = janji
  return janji
}

async function pastikanFolderSku(userData, akar, sku) {
  const kunci = kunciAkun(userData)
  if (folderSku.kunci !== kunci) folderSku = { kunci, map: new Map() }
  const ada = folderSku.map.get(sku)
  if (ada) return ada
  const id = await pastikanFolder(userData, akar.fotoId, sku, { namu: 'folder-sku', sku })
  folderSku.map.set(sku, id)
  return id
}

function multipart(metadata, isi, tipe) {
  const batas = `namu${crypto.randomBytes(12).toString('hex')}`
  const kepala = Buffer.from(
    `--${batas}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${batas}\r\nContent-Type: ${tipe}\r\n\r\n`,
  )
  const ekor = Buffer.from(`\r\n--${batas}--`)
  return {
    body: Buffer.concat([kepala, Buffer.isBuffer(isi) ? isi : Buffer.from(String(isi)), ekor]),
    contentType: `multipart/related; boundary=${batas}`,
  }
}

async function unggahFoto(userData, kode, urutan, isi) {
  const sku = namaFolderSku(kode)
  const nomor = Number(urutan)
  if (!Number.isInteger(nomor) || nomor < 1 || nomor > MAKS_FOTO) throw new Error('Nomor foto tidak valid')
  if (!Buffer.isBuffer(isi) || isi.length === 0) throw new Error('Foto kosong')
  if (isi.length > MAKS_BYTE) throw new Error('Ukuran foto melewati batas')

  const akar = await pastikanAkar(userData)
  const map = await indeksFoto(userData)
  const kunci = `${sku}|${nomor}`
  const ada = map.get(kunci)

  if (ada) {
    try {
      const hasil = await apiJson(
        userData,
        `https://www.googleapis.com/upload/drive/v3/files/${ada.id}?uploadType=media&fields=id,size,modifiedTime`,
        { method: 'PATCH', headers: { 'Content-Type': 'image/webp' }, body: isi },
      )
      map.set(kunci, {
        ...ada,
        ukuran: Number(hasil?.size || isi.length),
        modifiedTime: hasil?.modifiedTime || ada.modifiedTime,
      })
      return { id: ada.id, ukuran: isi.length, diperbarui: true }
    } catch (e) {
      if (e.status !== 404) throw e
      map.delete(kunci)
    }
  }

  const folderId = await pastikanFolderSku(userData, akar, sku)
  const metadata = {
    name: `${nomor}.webp`,
    parents: [folderId],
    mimeType: 'image/webp',
    appProperties: { namu: 'foto', sku, urutan: String(nomor) },
  }
  const isiMultipart = multipart(metadata, isi, 'image/webp')
  const hasil = await apiJson(
    userData,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,appProperties',
    {
      method: 'POST',
      headers: { 'Content-Type': isiMultipart.contentType },
      body: isiMultipart.body,
    },
  )
  map.set(kunci, {
    id: hasil.id,
    sku,
    urutan: nomor,
    ukuran: Number(hasil.size || isi.length),
    modifiedTime: hasil.modifiedTime || '',
  })
  return { id: hasil.id, ukuran: isi.length, diperbarui: false }
}

async function unduhFoto(userData, kode, urutan) {
  const sku = namaFolderSku(kode)
  const nomor = Number(urutan)
  if (!Number.isInteger(nomor) || nomor < 1 || nomor > MAKS_FOTO) return null

  let map = await indeksFoto(userData)
  let file = map.get(`${sku}|${nomor}`)
  if (!file) {
    map = await indeksFoto(userData, true)
    file = map.get(`${sku}|${nomor}`)
  }
  if (!file) return null

  const res = await minta(userData, `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, {
    timeout: 120000,
  })
  if (res.status === 404) {
    map.delete(`${sku}|${nomor}`)
    return null
  }
  if (!res.ok) {
    const teks = await res.text().catch(() => '')
    throw new Error(teks ? `Google Drive: ${teks.slice(0, 200)}` : `Google Drive menolak unduhan (${res.status}).`)
  }
  const isi = Buffer.from(await res.arrayBuffer())
  if (!isi.length) return null
  if (isi.length > MAKS_BYTE) throw new Error('Ukuran foto di Drive melewati batas')
  return isi
}

async function hapusFotoDrive(userData, kode, urutan) {
  const sku = namaFolderSku(kode)
  const nomor = urutan == null ? null : Number(urutan)
  if (nomor !== null && (!Number.isInteger(nomor) || nomor < 1 || nomor > MAKS_FOTO)) return 0

  let map = await indeksFoto(userData)
  let target = [...map.values()].filter((f) => f.sku === sku && (nomor === null || f.urutan === nomor))
  if (!target.length) {
    map = await indeksFoto(userData, true)
    target = [...map.values()].filter((f) => f.sku === sku && (nomor === null || f.urutan === nomor))
  }

  let dihapus = 0
  for (const f of target) {
    try {
      await apiJson(userData, `https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE' })
      dihapus++
    } catch (e) {
      if (e.status !== 404) throw e
      dihapus++
    }
    map.delete(`${f.sku}|${f.urutan}`)
  }
  return dihapus
}

async function daftarFotoDrive(userData) {
  if (modeLokal()) return []
  const map = await indeksFoto(userData)
  return [...map.values()]
}

function daftarTombstone(userData) {
  const isi = bacaSetelan(userData).fotoDihapus
  return Array.isArray(isi) ? isi.map(String) : []
}

async function simpanTombstone(userData, daftar) {
  await simpanSetelan(userData, { fotoDihapus: [...new Set(daftar)] })
}

async function tandaiHapus(userData, kode, urutan) {
  const kunci = `${namaFolderSku(kode)}|${Number(urutan)}`
  const daftar = new Set(daftarTombstone(userData))
  daftar.add(kunci)
  await simpanTombstone(userData, [...daftar])
}

async function lupakanHapus(userData, kode, urutan) {
  const kunci = `${namaFolderSku(kode)}|${Number(urutan)}`
  const daftar = daftarTombstone(userData).filter((x) => x !== kunci)
  await simpanTombstone(userData, daftar)
}

async function sinkronFoto(userData, akarLokal) {
  if (modeLokal()) {
    return { ok: true, mode: 'lokal', pesan: '', diunduh: 0, diunggah: 0, dihapus: 0, total: 0 }
  }
  const auth = statusAuth(userData)
  if (!auth.tersambung) {
    return { ok: false, mode: 'drive', pesan: auth.pesan || 'Google Drive belum tersambung.', diunduh: 0, diunggah: 0, dihapus: 0, total: 0 }
  }

  await pastikanAkar(userData)
  const map = await indeksFoto(userData, true)
  const lokal = await daftarFotoLokal(akarLokal)
  const setLokal = new Map(lokal.map((f) => [`${f.sku}|${f.urutan}`, f]))
  const tombstone = new Set(daftarTombstone(userData))

  let diunduh = 0
  let diunggah = 0
  let dihapus = 0
  let gagalUnduh = 0
  let gagalUnggah = 0

  for (const kunci of [...tombstone]) {
    const [sku, nomor] = kunci.split('|')
    try {
      await hapusFotoDrive(userData, sku, Number(nomor))
      tombstone.delete(kunci)
      dihapus++
    } catch {}
  }

  for (const f of map.values()) {
    const kunci = `${f.sku}|${f.urutan}`
    if (setLokal.has(kunci) || tombstone.has(kunci)) continue
    try {
      const isi = await unduhFoto(userData, f.sku, f.urutan)
      if (isi) {
        await tulisFotoBuffer(akarLokal, f.sku, f.urutan, isi)
        diunduh++
      }
    } catch {
      gagalUnduh++
    }
  }

  for (const f of lokal) {
    const kunci = `${f.sku}|${f.urutan}`
    if (map.has(kunci) || tombstone.has(kunci)) continue
    try {
      const isi = await bacaFotoBerkas(akarLokal, f.sku, f.urutan)
      await unggahFoto(userData, f.sku, f.urutan, isi)
      diunggah++
    } catch {
      gagalUnggah++
    }
  }

  await simpanTombstone(userData, [...tombstone])
  const masalah = []
  if (gagalUnduh) masalah.push(`${gagalUnduh} foto gagal diunduh`)
  if (gagalUnggah) masalah.push(`${gagalUnggah} foto gagal diunggah`)
  return {
    ok: !masalah.length,
    mode: 'drive',
    pesan: masalah.length ? `${masalah.join('; ')}. Coba lagi nanti.` : '',
    diunduh,
    diunggah,
    dihapus,
    total: map.size,
  }
}

function tipeBerkas(nama) {
  if (/\.json$/i.test(nama)) return 'application/json; charset=utf-8'
  if (/\.xlsx$/i.test(nama)) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  if (/\.csv$/i.test(nama)) return 'text/csv; charset=utf-8'
  return 'text/plain; charset=utf-8'
}

async function pastikanFolderCadangan(userData, akar, tanggal) {
  const kunci = kunciAkun(userData)
  if (folderCadangan.kunci !== kunci) folderCadangan = { kunci, map: new Map() }
  const ada = folderCadangan.map.get(tanggal)
  if (ada) return ada
  const id = await pastikanFolder(userData, akar.cadanganId, tanggal, {
    namu: 'folder-cadangan',
    tanggal,
  })
  folderCadangan.map.set(tanggal, id)
  return id
}

async function unggahCadangan(userData, tanggal, berkas) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) throw new Error('Tanggal cadangan tidak valid')
  const akar = await pastikanAkar(userData)
  const folderId = await pastikanFolderCadangan(userData, akar, tanggal)

  const ada = new Map()
  for (const f of await daftarFile(
    userData,
    `'${folderId}' in parents and trashed = false`,
    FIELDS_FILE,
  )) {
    ada.set(f.name, f)
  }

  const daftar = Array.isArray(berkas) ? [...berkas] : []
  const urut = [
    ...daftar.filter((f) => f.nama !== 'lengkap.json'),
    ...daftar.filter((f) => f.nama === 'lengkap.json'),
  ]

  let diunggah = 0
  for (const f of urut) {
    if (!f || !f.nama) continue
    const isi = Buffer.isBuffer(f.isi) ? f.isi : Buffer.from(String(f.isi ?? ''), 'utf8')
    const tipe = tipeBerkas(f.nama)
    const lama = ada.get(f.nama)
    if (lama) {
      try {
        await apiJson(
          userData,
          `https://www.googleapis.com/upload/drive/v3/files/${lama.id}?uploadType=media&fields=id,size,modifiedTime`,
          { method: 'PATCH', headers: { 'Content-Type': tipe }, body: isi },
        )
        diunggah++
        continue
      } catch (e) {
        if (e.status !== 404) throw e
        ada.delete(f.nama)
      }
    }
    const isiMultipart = multipart(
      {
        name: f.nama,
        parents: [folderId],
        mimeType: tipe.split(';')[0],
        appProperties: { namu: 'cadangan', tanggal, berkas: f.nama },
      },
      isi,
      tipe,
    )
    await apiJson(
      userData,
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime',
      {
        method: 'POST',
        headers: { 'Content-Type': isiMultipart.contentType },
        body: isiMultipart.body,
      },
    )
    diunggah++
  }

  return { folderId, jumlah: diunggah }
}

async function statusCadanganDrive(userData) {
  const akar = await pastikanAkar(userData)
  const files = await daftarFile(
    userData,
    `trashed = false and ${propertiQ({ namu: 'cadangan', berkas: 'lengkap.json' })}`,
    FIELDS_FILE,
  )
  const tanggal = [...new Set(files.map((f) => String(f.appProperties?.tanggal || '')))]
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t))
    .sort()
    .reverse()
  const hariIni = tanggalLokal()
  const fileHariIni = files.find((f) => String(f.appProperties?.tanggal || '') === hariIni)
  const folderHariIni = fileHariIni?.parents?.[0] || akar.cadanganId
  return {
    hariIni: Boolean(fileHariIni),
    tanggal: hariIni,
    terakhir: tanggal[0] || '',
    jumlahHari: tanggal.length,
    folderId: folderHariIni,
    tanggalSemua: tanggal,
    akarId: akar.akarId,
    cadanganId: akar.cadanganId,
  }
}

async function bersihkanCadanganDrive(userData, tanggalList) {
  const akar = await pastikanAkar(userData)
  const dibersihkan = []
  for (const tanggal of tanggalList) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) continue
    try {
      const files = await daftarFile(
        userData,
        `trashed = false and ${propertiQ({ namu: 'cadangan', tanggal })}`,
        'id,name',
      )
      for (const f of files) {
        try {
          await apiJson(userData, `https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE' })
        } catch (e) {
          if (e.status !== 404) throw e
        }
      }
      const folders = await daftarFile(
        userData,
        `'${akar.cadanganId}' in parents and mimeType = '${MIME_FOLDER}' and trashed = false and ${propertiQ({ namu: 'folder-cadangan', tanggal })}`,
        FIELDS_FOLDER,
      )
      for (const f of folders) {
        try {
          await apiJson(userData, `https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE' })
        } catch (e) {
          if (e.status !== 404) throw e
        }
      }
      folderCadangan.map.delete(tanggal)
      dibersihkan.push(tanggal)
    } catch {}
  }
  return dibersihkan
}

async function statusDrive(userData) {
  if (modeLokal()) {
    const akar = await akarData(userData, { buat: false })
    return {
      tersambung: true,
      siap: true,
      akun: 'Mode uji',
      mode: 'lokal',
      akar,
      foto: path.join(akar, 'foto'),
      cadangan: path.join(akar, 'cadangan'),
      tersimpanAman: true,
      pesan: '',
    }
  }

  const auth = statusAuth(userData)
  if (!auth.tersambung) {
    return {
      tersambung: false,
      siap: auth.siap,
      akun: auth.akun || '',
      mode: 'drive',
      akar: '',
      foto: '',
      cadangan: '',
      tersimpanAman: auth.tersimpanAman,
      pesan: auth.pesan,
    }
  }

  return {
    tersambung: true,
    siap: true,
    akun: auth.akun || setelanDrive(userData).akun || '',
    mode: 'drive',
    akar: `Google Drive › ${NAMA_FOLDER}`,
    foto: `Google Drive › ${NAMA_FOLDER} › foto`,
    cadangan: `Google Drive › ${NAMA_FOLDER} › cadangan`,
    tersimpanAman: auth.tersimpanAman,
    pesan: '',
  }
}

async function masukDrive(userData) {
  if (modeLokal()) {
    return { ok: true, pesan: 'Mode uji memakai folder lokal.', status: await statusDrive(userData) }
  }
  const hasil = await masuk(userData)
  const lama = setelanDrive(userData)
  if (lama.akun && hasil.email && lama.akun !== hasil.email) {
    await simpanSetelan(userData, { drive: { akun: hasil.email }, fotoDihapus: [] })
  } else {
    await simpanDrive(userData, { akun: hasil.email || lama.akun || '' })
  }
  kosongkanCache()

  let peringatan = ''
  try {
    await pastikanAkar(userData)
  } catch (e) {
    peringatan = `Akun tersambung, tetapi folder Drive belum siap: ${String(e?.message ?? e)}`
  }
  return { ok: true, pesan: peringatan, status: await statusDrive(userData) }
}

async function keluarDrive(userData) {
  if (!modeLokal()) await keluar(userData)
  else hapusToken(userData)
  await simpanSetelan(userData, { drive: {}, fotoDihapus: [] })
  kosongkanCache()
  return { ok: true, status: await statusDrive(userData) }
}

async function bukaFolderDrive(userData, jenis = 'akar') {
  if (modeLokal()) return ''
  const akar = await pastikanAkar(userData)
  let id = akar.akarId
  if (jenis === 'foto') id = akar.fotoId
  if (jenis === 'cadangan') {
    const status = await statusCadanganDrive(userData)
    id = status.folderId || akar.cadanganId
  }
  return `https://drive.google.com/drive/folders/${id}`
}

module.exports = {
  statusDrive,
  masukDrive,
  keluarDrive,
  pastikanAkar,
  daftarFotoDrive,
  unggahFoto,
  unduhFoto,
  hapusFotoDrive,
  tandaiHapus,
  lupakanHapus,
  sinkronFoto,
  unggahCadangan,
  statusCadanganDrive,
  bersihkanCadanganDrive,
  bukaFolderDrive,
}
