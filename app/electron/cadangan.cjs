const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const { akarAtauGagal, modeLokal } = require('./penyimpanan.cjs')
const { statusAuth } = require('./google.cjs')
const {
  unggahCadangan,
  statusCadanganDrive,
  bersihkanCadanganDrive,
  bukaFolderDrive,
} = require('./drive.cjs')

const SIMPAN_HARI = 30
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/

const NAMA_BERKAS = {
  gudang: 'gudang.csv',
  lokasi: 'rak.csv',
  kategori: 'kategori.csv',
  barang: 'barang.csv',
  barang_harga: 'harga.csv',
  barang_satuan: 'satuan.csv',
  barang_pengganti: 'pengganti.csv',
  resep: 'resep.csv',
  bahan: 'bahan.csv',
  kategori_bahan: 'kategori-bahan.csv',
  packing: 'packing.csv',
  lapisan_packing: 'lapisan-packing.csv',
  pengeluaran_packing: 'pengeluaran-packing.csv',
  kategori_packing: 'kategori-packing.csv',
  template: 'template.csv',
  template_bahan: 'isi-template.csv',
  template_packing: 'format-paket.csv',
  template_packing_bagian: 'isi-format-paket.csv',
  penyesuaian_stok_barang: 'penyesuaian-stok.csv',
  produksi: 'produksi.csv',
  produksi_bahan: 'rincian-produksi.csv',
  produksi_packing: 'rincian-packing.csv',
  produksi_setengah: 'rincian-setengah.csv',
  rejeck_bahan: 'rejeck-bahan.csv',
  pengiriman: 'kirim-hari.csv',
  pengiriman_barang: 'isi-kirim.csv',
  return_barang: 'barang-return.csv',
  return_bagian: 'isi-return.csv',
  mutasi: 'mutasi.csv',
  profil: 'pengguna.csv',
  v_stok_barang: 'stok.csv',
}

function duaAngka(n) {
  return String(n).padStart(2, '0')
}

function tanggalLokal(d = new Date()) {
  return `${d.getFullYear()}-${duaAngka(d.getMonth() + 1)}-${duaAngka(d.getDate())}`
}

function waktuLokal(d = new Date()) {
  return `${tanggalLokal(d)} ${duaAngka(d.getHours())}:${duaAngka(d.getMinutes())}`
}

function selCsv(nilai) {
  if (nilai === null || nilai === undefined) return ''
  const teks = typeof nilai === 'object' ? JSON.stringify(nilai) : String(nilai)
  // Cegah teks dari data pengguna dijalankan sebagai rumus saat CSV dibuka di Excel. Hanya teks
  // yang diberi awalan petik: "-4" yang ikut dipetik jadi tidak bisa dijumlahkan lagi.
  const aman = typeof nilai === 'string' && /^[=+\-@\t\r]/.test(teks) ? `'${teks}` : teks
  return /[";\r\n]/.test(aman) ? `"${aman.replace(/"/g, '""')}"` : aman
}

function csv(baris) {
  if (!baris.length) return '\uFEFF'
  const kolom = []
  const terlihat = new Set()
  for (const satu of baris) {
    for (const kunci of Object.keys(satu)) {
      if (!terlihat.has(kunci)) {
        terlihat.add(kunci)
        kolom.push(kunci)
      }
    }
  }
  const garis = [kolom.join(';')]
  for (const satu of baris) garis.push(kolom.map((kunci) => selCsv(satu[kunci])).join(';'))
  return `\uFEFF${garis.join('\r\n')}\r\n`
}

function folderCadangan(lokal, tanggal) {
  return path.join(lokal, 'cadangan', tanggal)
}

async function daftarCadangan(lokal) {
  try {
    const isi = await fsp.readdir(path.join(lokal, 'cadangan'), { withFileTypes: true })
    return isi
      .filter((entri) => entri.isDirectory() && !entri.isSymbolicLink() && POLA_TANGGAL.test(entri.name))
      .map((entri) => entri.name)
      .sort()
      .reverse()
  } catch {
    return []
  }
}

async function statusLokal(lokal) {
  const tanggal = tanggalLokal()
  const folder = folderCadangan(lokal, tanggal)
  const hariIni = fs.existsSync(path.join(folder, 'lengkap.json'))
  const semua = await daftarCadangan(lokal)
  const lengkap = semua.filter((nama) => fs.existsSync(path.join(folderCadangan(lokal, nama), 'lengkap.json')))
  return {
    hariIni,
    tanggal,
    folder,
    terakhir: lengkap[0] || '',
    jumlahHari: lengkap.length,
  }
}

async function statusCadangan(userData) {
  const lokal = await akarAtauGagal(userData)
  const isiLokal = await statusLokal(lokal)

  if (modeLokal()) {
    return {
      ...isiLokal,
      tersambung: true,
      mode: 'lokal',
      tujuan: 'perangkat',
      akun: 'Mode uji',
      tautan: '',
      pesan: '',
    }
  }

  const auth = statusAuth(userData)
  if (!auth.siap) {
    return {
      ...isiLokal,
      tersambung: false,
      mode: 'drive',
      tujuan: 'drive',
      akun: '',
      tautan: '',
      pesan: 'Google Drive belum diatur di aplikasi ini.',
    }
  }
  if (!auth.tersambung) {
    return {
      ...isiLokal,
      tersambung: false,
      mode: 'drive',
      tujuan: 'drive',
      akun: '',
      tautan: '',
      pesan: auth.pesan || 'Sambungkan akun Google untuk menyimpan cadangan di Drive.',
    }
  }

  try {
    const remote = await statusCadanganDrive(userData)
    return {
      tersambung: true,
      hariIni: remote.hariIni,
      tanggal: remote.tanggal,
      folder: `Google Drive › Namu Store › cadangan › ${remote.tanggal}`,
      terakhir: remote.terakhir,
      jumlahHari: remote.jumlahHari,
      pesan: '',
      mode: 'drive',
      tujuan: 'drive',
      akun: auth.akun,
      tautan: `https://drive.google.com/drive/folders/${remote.folderId || remote.cadanganId}`,
    }
  } catch (e) {
    return {
      ...isiLokal,
      tersambung: true,
      mode: 'drive',
      tujuan: 'drive',
      akun: auth.akun,
      tautan: '',
      pesan: `Daftar cadangan di Drive belum terbaca: ${String(e?.message ?? e)}`,
    }
  }
}

async function bersihkanLama(lokal) {
  const semua = await daftarCadangan(lokal)
  const buang = semua.slice(SIMPAN_HARI)
  const terhapus = []
  for (const nama of buang) {
    try {
      await fsp.rm(folderCadangan(lokal, nama), { recursive: true, force: true })
      terhapus.push(nama)
    } catch {}
  }
  return terhapus
}

async function tulisCadangan(userData, muatan) {
  let folder = ''
  let tanggal = tanggalLokal()
  try {
    const tabel = muatan?.tabel
    const tabelGagal = Array.isArray(muatan?.gagal) ? muatan.gagal.map(String) : []
    if (!tabel || typeof tabel !== 'object' || Array.isArray(tabel)) {
      return { ok: false, pesan: 'Data cadangan tidak dikenali.', folder: '', tanggal: '', baris: {}, dibersihkan: [] }
    }
    if (tabelGagal.length) {
      return {
        ok: false,
        pesan: `Cadangan dibatalkan agar data lama tidak tertimpa: ${tabelGagal.join('; ')}`,
        folder: '',
        tanggal: '',
        baris: {},
        dibersihkan: [],
      }
    }

    const lokal = await akarAtauGagal(userData)
    tanggal = tanggalLokal()
    folder = folderCadangan(lokal, tanggal)
    await fsp.mkdir(folder, { recursive: true })

    const berkas = []
    const baris = {}
    for (const [nama, isi] of Object.entries(tabel)) {
      if (!NAMA_BERKAS[nama] || !Array.isArray(isi)) continue
      const teks = csv(isi)
      await fsp.writeFile(path.join(folder, NAMA_BERKAS[nama]), teks, 'utf8')
      berkas.push({ nama: NAMA_BERKAS[nama], isi: teks })
      baris[nama] = isi.length
    }

    const ringkas = [
      'Cadangan Namu Store',
      `Dibuat: ${waktuLokal()}`,
      `Folder: ${folder}`,
      '',
      ...Object.entries(baris).map(([nama, jumlah]) => `${NAMA_BERKAS[nama]}: ${jumlah} baris`),
      '',
      'Berkas CSV bisa dibuka dengan Excel atau Google Sheets.',
      'lengkap.json berisi seluruh data sebagai arsip, untuk ditelusuri manual bila perlu.',
      `Cadangan disimpan maksimal ${SIMPAN_HARI} hari.`,
      '',
    ].join('\r\n')
    await fsp.writeFile(path.join(folder, 'ringkasan.txt'), ringkas, 'utf8')
    berkas.push({ nama: 'ringkasan.txt', isi: ringkas })

    const lengkap = JSON.stringify({ dibuat: new Date().toISOString(), aplikasi: 'Namu Store', tabel }, null, 2)
    await fsp.writeFile(path.join(folder, 'lengkap.json'), lengkap, 'utf8')
    berkas.push({ nama: 'lengkap.json', isi: lengkap })

    let tautan = ''
    let tujuan = 'perangkat'
    let catatan = ''
    if (!modeLokal()) {
      const auth = statusAuth(userData)
      if (!auth.tersambung) {
        catatan = 'Cadangan tersimpan di perangkat. Salinan Google Drive dilewati karena belum tersambung.'
      } else {
        try {
          const unggah = await unggahCadangan(userData, tanggal, berkas)
          tautan = `https://drive.google.com/drive/folders/${unggah.folderId}`
          tujuan = 'drive'
        } catch (e) {
          catatan = `Cadangan tersimpan di perangkat. Salinan Google Drive gagal: ${String(e?.message ?? e)}`
        }
      }
    }

    const dibersihkan = await bersihkanLama(lokal)
    if (tujuan === 'drive') {
      try {
        const remote = await statusCadanganDrive(userData)
        await bersihkanCadanganDrive(userData, remote.tanggalSemua.slice(SIMPAN_HARI))
      } catch {}
    }

    return {
      ok: true,
      pesan: catatan || 'Cadangan tersimpan.',
      folder,
      tanggal,
      baris,
      dibersihkan,
      tujuan,
      tautan,
    }
  } catch (e) {
    return {
      ok: false,
      pesan: `Cadangan gagal disimpan: ${String(e?.message ?? e)}`,
      folder,
      tanggal,
      baris: {},
      dibersihkan: [],
      tujuan: modeLokal() ? 'perangkat' : 'drive',
      tautan: '',
    }
  }
}

async function bukaCadangan(userData) {
  const lokal = await akarAtauGagal(userData)
  if (modeLokal()) {
    return { ok: true, jalur: path.join(lokal, 'cadangan'), tautan: '' }
  }
  const auth = statusAuth(userData)
  if (!auth.tersambung) {
    return { ok: true, jalur: path.join(lokal, 'cadangan'), tautan: '' }
  }
  const tautan = await bukaFolderDrive(userData, 'cadangan')
  return { ok: true, jalur: '', tautan }
}

module.exports = {
  SIMPAN_HARI,
  NAMA_BERKAS,
  csv,
  tanggalLokal,
  statusCadangan,
  tulisCadangan,
  bukaCadangan,
}

