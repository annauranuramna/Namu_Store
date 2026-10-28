const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')

const MAKS_FOTO = 4
const MAKS_BYTE = 4 * 1024 * 1024
const MAKS_NAMA = 80
const TERLARANG = /[<>:"/\\|?*\u0000-\u001f]/g
const NAMA_SISTEM = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

function namaFolderSku(kode) {
  let nama = String(kode ?? '')
    .trim()
    .replace(TERLARANG, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')

  if (!nama || /^[-_ .]+$/.test(nama)) {
    throw new Error('Kode barang kosong. Isi kode barang dulu sebelum menyimpan foto.')
  }
  if (nama.length > MAKS_NAMA) nama = nama.slice(0, MAKS_NAMA).replace(/[. ]+$/g, '')
  if (NAMA_SISTEM.test(nama)) nama = `${nama}_`
  return nama
}

function folderFoto(akar) {
  return path.join(akar, 'foto')
}

function jalurFoto(akar, kode, urutan) {
  if (!Number.isInteger(urutan) || urutan < 1 || urutan > MAKS_FOTO) {
    throw new Error('Nomor foto tidak valid')
  }
  const dasar = folderFoto(akar)
  const berkas = path.join(dasar, namaFolderSku(kode), `${urutan}.webp`)
  const relatif = path.relative(dasar, berkas)
  if (relatif.startsWith('..') || path.isAbsolute(relatif)) {
    throw new Error('Lokasi foto tidak valid')
  }
  return berkas
}

async function simpanFoto(akar, kode, urutan, dataUrl) {
  const cocok = /^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
  if (!cocok) throw new Error('Foto bukan WebP')
  const isi = Buffer.from(cocok[1], 'base64')
  if (isi.length === 0) throw new Error('Foto kosong')
  if (isi.length > MAKS_BYTE) throw new Error('Ukuran foto melewati batas')
  const berkas = jalurFoto(akar, kode, urutan)
  await fsp.mkdir(path.dirname(berkas), { recursive: true })
  await fsp.writeFile(berkas, isi)
  return { ukuran: isi.length, folder: path.dirname(berkas) }
}

async function tulisFotoBuffer(akar, kode, urutan, isi) {
  if (!Buffer.isBuffer(isi)) throw new Error('Isi foto tidak dikenali')
  if (isi.length === 0) throw new Error('Foto kosong')
  if (isi.length > MAKS_BYTE) throw new Error('Ukuran foto melewati batas')
  const berkas = jalurFoto(akar, kode, urutan)
  await fsp.mkdir(path.dirname(berkas), { recursive: true })
  await fsp.writeFile(berkas, isi)
  return { ukuran: isi.length, folder: path.dirname(berkas) }
}

async function bacaFotoBerkas(akar, kode, urutan) {
  return fsp.readFile(jalurFoto(akar, kode, urutan))
}

async function hapusFotoSatu(akar, kode, urutan) {
  const berkas = jalurFoto(akar, kode, urutan)
  try {
    await fsp.rm(berkas, { force: true })
  } catch {}
  try {
    const folder = path.dirname(berkas)
    if ((await fsp.readdir(folder)).length === 0) await fsp.rmdir(folder)
  } catch {}
}

async function daftarFotoLokal(akar) {
  const dasar = folderFoto(akar)
  let isi
  try {
    isi = await fsp.readdir(dasar, { withFileTypes: true })
  } catch {
    return []
  }
  const hasil = []
  for (const entri of isi) {
    if (!entri.isDirectory()) continue
    const folder = path.join(dasar, entri.name)
    let berkas
    try {
      berkas = await fsp.readdir(folder, { withFileTypes: true })
    } catch {
      continue
    }
    for (const b of berkas) {
      const cocok = /^([1-4])\.webp$/.exec(b.name)
      if (!cocok || !b.isFile()) continue
      try {
        const info = await fsp.stat(path.join(folder, b.name))
        hasil.push({
          sku: entri.name,
          urutan: Number(cocok[1]),
          ukuran: info.size,
          mtimeMs: info.mtimeMs,
        })
      } catch {}
    }
  }
  return hasil
}

async function daftarBerfoto(akar) {
  if (!akar) return []
  const dasar = folderFoto(akar)
  let isi
  try {
    isi = await fsp.readdir(dasar, { withFileTypes: true })
  } catch {
    return []
  }
  const hasil = []
  for (const entri of isi) {
    if (!entri.isDirectory()) continue
    try {
      const berkas = await fsp.readdir(path.join(dasar, entri.name))
      if (berkas.some((nama) => /^[1-4]\.webp$/.test(nama))) hasil.push(entri.name)
    } catch {}
  }
  return hasil
}

function adaFoto(akar, kode, urutan) {
  try {
    return fs.existsSync(jalurFoto(akar, kode, urutan))
  } catch {
    return false
  }
}

async function bacaFoto(akar, kode) {
  const hasil = []
  for (let urutan = 1; urutan <= MAKS_FOTO; urutan++) {
    try {
      const isi = await fsp.readFile(jalurFoto(akar, kode, urutan))
      if (!isi.length || isi.length > MAKS_BYTE) continue
      hasil.push({ urutan, ukuran: isi.length, dataUrl: `data:image/webp;base64,${isi.toString('base64')}` })
    } catch {}
  }
  return hasil
}

async function rapikanFoto(akar, kode, jumlah) {
  const simpan = Number(jumlah)
  if (!Number.isInteger(simpan) || simpan < 0 || simpan > MAKS_FOTO) {
    throw new Error('Jumlah foto tidak valid')
  }
  let dihapus = 0
  for (let urutan = simpan + 1; urutan <= MAKS_FOTO; urutan++) {
    try {
      await fsp.rm(jalurFoto(akar, kode, urutan), { force: true })
      dihapus++
    } catch {}
  }
  try {
    const folder = path.dirname(jalurFoto(akar, kode, 1))
    if ((await fsp.readdir(folder)).length === 0) await fsp.rmdir(folder)
  } catch {}
  return dihapus
}

module.exports = {
  MAKS_FOTO,
  MAKS_BYTE,
  namaFolderSku,
  folderFoto,
  jalurFoto,
  simpanFoto,
  tulisFotoBuffer,
  bacaFotoBerkas,
  bacaFoto,
  hapusFotoSatu,
  rapikanFoto,
  daftarFotoLokal,
  daftarBerfoto,
  adaFoto,
}
