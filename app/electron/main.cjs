const { app, BrowserWindow, Menu, shell, session, dialog, protocol, net, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const {
  jalurFoto,
  simpanFoto,
  tulisFotoBuffer,
  bacaFoto,
  bacaFotoBerkas,
  rapikanFoto,
  daftarBerfoto,
  adaFoto,
} = require('./foto.cjs')
const { akarAtauGagal, modeLokal, pastikanFolder } = require('./penyimpanan.cjs')
const { statusAuth, muatKonfigurasi, simpanKonfigurasi } = require('./google.cjs')
const {
  statusDrive,
  masukDrive,
  keluarDrive,
  daftarFotoDrive,
  unggahFoto,
  unduhFoto,
  hapusFotoDrive,
  tandaiHapus,
  lupakanHapus,
  sinkronFoto,
  bukaFolderDrive,
} = require('./drive.cjs')
const { statusCadangan, tulisCadangan, bukaCadangan } = require('./cadangan.cjs')

function muatEnvDev() {
  if (app.isPackaged) return
  try {
    const berkas = path.join(__dirname, '..', '..', '.env')
    for (const baris of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
      const pos = baris.indexOf('=')
      if (pos < 1 || baris.trimStart().startsWith('#')) continue
      const kunci = baris.slice(0, pos).trim()
      if (!kunci || process.env[kunci] !== undefined) continue
      process.env[kunci] = baris.slice(pos + 1).trim()
    }
  } catch {}
}

muatEnvDev()

function modeDemo() {
  if (process.env.NAMU_DEMO === '1') return true
  try {
    return require(path.join(__dirname, '..', 'package.json')).namuDemo === true
  } catch {
    return false
  }
}

const SMOKE = process.argv.includes('--smoke')
const DEMO = modeDemo()
const NAMA_APP = DEMO ? 'Namu Store Demo' : 'Namu Store'
// Aplikasi terpasang tidak boleh diarahkan ke alamat lain lewat variabel lingkungan.
const DEV_URL = app.isPackaged ? '' : process.env.NAMI_DEV_URL || ''
const SKEMA = 'namu'
const SKEMA_FOTO = 'namu-foto'
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: namu-foto:",
  "font-src 'self' data:",
  DEMO
    ? "connect-src 'self'"
    : "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

protocol.registerSchemesAsPrivileged([
  { scheme: SKEMA, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: SKEMA_FOTO, privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

app.setAppUserModelId(DEMO ? 'id.namustore.demo' : 'id.namustore.desktop')
app.setName(NAMA_APP)

if (DEMO) {
  // Build portable menaruh datanya di folder 'data' di sebelah exenya, jadi flashdisk
  // yang sama bisa dicolok ke laptop lain dan isinya tetap ikut.
  const folderPortabel = String(process.env.PORTABLE_EXECUTABLE_DIR || '').trim()
  const akar = folderPortabel
    ? path.join(folderPortabel, 'data')
    : path.join(app.getPath('appData'), 'Namu Store Demo')
  app.setPath('userData', akar)
  app.setPath('sessionData', akar)
}

if (SMOKE && process.env.NAMI_SMOKE_PROFIL) {
  app.setPath('userData', process.env.NAMI_SMOKE_PROFIL)
  app.setPath('sessionData', process.env.NAMI_SMOKE_PROFIL)
}

// Mesin uji memakai akar data sementara, sama seperti aturan di penyimpanan.cjs.
function akarFotoUji() {
  const uji = String(process.env.NAMI_AKAR_DATA || '').trim()
  return uji || path.join(process.env.NAMI_SMOKE_PROFIL || '', 'data')
}

if (!app.requestSingleInstanceLock() && !SMOKE) {
  app.quit()
}

function folderDist() {
  return path.join(__dirname, '..', 'dist')
}

function pasangProtokol() {
  const dasar = folderDist()
  protocol.handle(SKEMA, async (permintaan) => {
    const url = new URL(permintaan.url)
    if (url.host !== 'app') return new Response('Akses ditolak', { status: 403 })
    const jalur = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)
    const berkas = path.normalize(path.join(dasar, jalur))
    const relatif = path.relative(dasar, berkas)
    if (relatif.startsWith('..') || path.isAbsolute(relatif)) {
      return new Response('Akses ditolak', { status: 403 })
    }
    const res = await net.fetch(pathToFileURL(berkas).href).catch(() => null)
    if (!res || !res.ok) return new Response('Tidak ditemukan', { status: 404 })
    const headers = new Headers(res.headers)
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Referrer-Policy', 'no-referrer')
    if (/\.html$/i.test(berkas)) headers.set('Content-Security-Policy', CSP)
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  })
}

function pasangProtokolFoto() {
  protocol.handle(SKEMA_FOTO, async (permintaan) => {
    try {
      const url = new URL(permintaan.url)
      const cocok = /^\/([1-4])\.webp$/.exec(url.pathname)
      const kode = url.searchParams.get('sku') || ''
      if (url.hostname !== 'foto' || !cocok || !kode) {
        return new Response('Akses ditolak', { status: 403 })
      }
      const akar = await akarAtauGagal(app.getPath('userData'))
      const urutan = Number(cocok[1])
      if (!DEMO && !adaFoto(akar, kode, urutan) && !modeLokal()) {
        try {
          const isi = await unduhFoto(app.getPath('userData'), kode, urutan)
          if (isi) await tulisFotoBuffer(akar, kode, urutan, isi)
        } catch {}
      }
      if (!adaFoto(akar, kode, urutan)) {
        return new Response('Tidak ditemukan', { status: 404 })
      }
      return net.fetch(pathToFileURL(jalurFoto(akar, kode, urutan)).href)
    } catch {
      return new Response('Tidak ditemukan', { status: 404 })
    }
  })
}

function buatJendela() {
  const jendela = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1024,
    minHeight: 660,
    show: false,
    title: NAMA_APP,
    backgroundColor: '#e8eee9',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })

  jendela.removeMenu()
  jendela.once('ready-to-show', () => {
    if (!SMOKE) jendela.show()
  })

  jendela.webContents.setZoomFactor(1)
  jendela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const tolakPindah = (e, url) => {
    if (url !== jendela.webContents.getURL()) e.preventDefault()
  }
  jendela.webContents.on('will-navigate', tolakPindah)
  jendela.webContents.on('will-redirect', tolakPindah)

  if (SMOKE) {
    jendela.webContents.once('did-finish-load', () => {
      void jendela.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }')
      void uji(jendela)
    })
    jendela.webContents.on('console-message', (...info) => {
      const d = info[0] && typeof info[0] === 'object' && 'message' in info[0] ? info[0] : null
      console.log('SMOKE_KONSOL ' + (d ? d.level + ': ' + d.message : info.slice(1, 3).join(': ')))
    })
    jendela.webContents.on('did-fail-load', (_e, kode, teks, url) => {
      console.log('SMOKE_GAGAL_MUAT ' + kode + ' ' + teks + ' ' + url)
    })
  }

  if (DEV_URL) {
    jendela.loadURL(DEV_URL).catch(tampilkanGagal)
  } else {
    jendela.loadURL(`${SKEMA}://app/index.html`).catch(tampilkanGagal)
  }

  return jendela
}

function tampilkanGagal(e) {
  dialog.showErrorBox(
    `${NAMA_APP} tidak bisa dibuka`,
    `Berkas aplikasi tidak ditemukan atau rusak. Pasang ulang ${NAMA_APP}.\n\n` + String(e?.message ?? e),
  )
  app.quit()
}

const tunggu = (ms) => new Promise((r) => setTimeout(r, ms))

async function teksHalaman(jendela) {
  return jendela.webContents.executeJavaScript('document.body ? document.body.innerText : ""')
}

const halamanSiap = (teks) =>
  teks.includes('Daftar stok') && teks.includes('Barang baru')

const halamanDemo = (teks) => /mode demo/i.test(teks) && halamanSiap(teks)

// Jalankan terus sampai sebuah cek bernilai benar, lalu kembalikan hasilnya.
// Nilainya null kalau waktu habis, jadi pemanggil yang memutuskan galatnya.
async function sampaiNilai(cek, { batas = 25000, jeda = 400 } = {}) {
  const akhir = Date.now() + batas
  while (Date.now() < akhir) {
    const hasil = await cek()
    if (hasil) return hasil
    await tunggu(jeda)
  }
  return null
}

async function ujiDemo(jendela, keluar) {
  let kode = 1
  try {
    const tungguDemo = () => sampaiNilai(async () => halamanDemo(await teksHalaman(jendela)))

    // Profil uji bisa dipakai ulang dari run yang gagal; bersihkan dulu supaya setiap run
    // mulai dari data contoh yang utuh dan kode barang uji tidak tabrakan.
    if (process.env.NAMI_SMOKE_PROFIL) {
      if (await tungguDemo()) {
        await jendela.webContents.executeJavaScript(`(() => {
          localStorage.removeItem('namu-demo-v1');
          return window.namuDemo.reset();
        })()`)
        await jendela.webContents.reload()
      }
    }
    if (!(await tungguDemo())) throw new Error('halaman demo tidak muncul')

    const awal = await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 15000;
      while (Date.now() < batas) {
        if (document.body.innerText.includes('Alas Kue 15 cm')) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return {
        adaFormMasuk: !!document.querySelector('input[name="email"]'),
        adaSari: document.body.innerText.includes('Sari Wulandari'),
        adaContoh: document.body.innerText.includes('Alas Kue 15 cm'),
        asing: performance.getEntriesByType('resource')
          .map((r) => r.name)
          .filter((n) => /supabase|googleapis|accounts\\.google/i.test(n)),
      }
    })()`)
    console.log('SMOKE_DEMO_AWAL ' + JSON.stringify(awal))
    if (awal.adaFormMasuk) throw new Error('form login masih muncul di mode demo')
    if (!awal.adaSari) throw new Error('profil admin demo tidak tampil')
    if (!awal.adaContoh) throw new Error('data contoh barang tidak tampil')
    if (awal.asing.length) throw new Error('mode demo menghubungi jaringan: ' + awal.asing.join(', '))

    const jembatan = await jendela.webContents.executeJavaScript(`Promise.all([
      window.namuFoto.status().then(() => 'foto terbuka').catch((e) => String((e && e.message) || e)),
      window.namuCadangan.status().then(() => 'cadangan terbuka').catch((e) => String((e && e.message) || e)),
      window.namuDrive.status().then(() => 'drive terbuka').catch((e) => String((e && e.message) || e)),
    ])`)
    console.log('SMOKE_DEMO_JEMBATAN ' + JSON.stringify(jembatan))
    if (!jembatan.every((x) => x.includes('dimatikan'))) throw new Error('jembatan Drive/cadangan masih terbuka')

    const daftarAwal = await jendela.webContents.executeJavaScript(
      `window.namuFoto.daftar().then((x) => ({ ok: true, daftar: x })).catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`,
    )
    console.log('SMOKE_DEMO_FOTO_AWAL ' + JSON.stringify(daftarAwal))
    if (!daftarAwal.ok) throw new Error('daftar foto lokal demo tidak bisa dibuka: ' + daftarAwal.pesan)

    const alat = `
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const teks = () => document.body.innerText;
      async function sampai(cek, batas, label) {
        const akhir = Date.now() + batas;
        while (Date.now() < akhir) {
          try {
            const hasil = await cek();
            if (hasil) return hasil;
          } catch {}
          await tunggu(200);
        }
        throw new Error('waktu habis: ' + label);
      }
      const setNilai = (el, nilai) => {
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const tombol = (label) => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(label));
      const nav = (label) => [...document.querySelectorAll('aside button')].find((b) => b.innerText.includes(label));
    `

    const tambah = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      await sampai(() => tombol('Barang baru'), 8000, 'tombol barang baru');
      tombol('Barang baru').click();
      const form = await sampai(
        () => [...document.querySelectorAll('form')].find((f) => f.querySelector('input[placeholder="Mis. AK-0003"]')),
        8000,
        'form barang',
      );
      setNilai(form.querySelector('input[placeholder="Mis. AK-0003"]'), 'DEMO-UJI-01');
      setNilai(form.querySelector('input[placeholder="Mis. Alas Kue 15 cm"]'), 'Barang Demo Uji');
      setNilai(form.querySelector('input[aria-label="Jumlah stok awal"]'), '25');
      await sampai(() => form.querySelector('select[aria-label="Rak stok awal"]'), 8000, 'pilihan rak stok awal');
      const pilihGudang = form.querySelector('select[aria-label="Gudang stok awal"]');
      const pilihRak = form.querySelector('select[aria-label="Rak stok awal"]');
      const tempat = {
        gudang: pilihGudang.options[pilihGudang.selectedIndex]?.text ?? '',
        rak: pilihRak.options[pilihRak.selectedIndex]?.text ?? '',
        jumlahRak: pilihRak.options.length,
      };
      await tunggu(150);

      const kanvas = document.createElement('canvas');
      kanvas.width = 80;
      kanvas.height = 60;
      const konteks = kanvas.getContext('2d');
      konteks.fillStyle = '#0f6b46';
      konteks.fillRect(0, 0, 80, 60);
      konteks.fillStyle = '#f4d06f';
      konteks.fillRect(12, 12, 32, 32);
      const blob = await new Promise((r) => kanvas.toBlob(r, 'image/webp', 0.9));
      const berkas = new File([blob], 'demo-uji.webp', { type: 'image/webp' });
      const dt = new DataTransfer();
      dt.items.add(berkas);
      const inputFoto = form.querySelector('input[type=file]');
      inputFoto.files = dt.files;
      inputFoto.dispatchEvent(new Event('change', { bubbles: true }));
      await sampai(() => /1 dari 4 foto/i.test(teks()), 12000, 'foto demo diproses');
      await sampai(() => {
        const b = tombol('Simpan barang');
        return b && !b.disabled;
      }, 12000, 'tombol simpan siap');
      tombol('Simpan barang').click();
      await sampai(() => teks().includes('Barang tersimpan di data demo.'), 15000, 'pesan barang tersimpan');
      await sampai(() => teks().includes('Stok awal 25 pcs masuk ke'), 8000, 'pesan stok awal');
      await sampai(() => teks().includes('Foto tersimpan di perangkat demo ini'), 8000, 'catatan foto lokal');
      const barisDemo = await sampai(
        () => [...document.querySelectorAll('tbody tr')].find((x) => x.innerText.includes('DEMO-UJI-01')),
        8000,
        'baris demo di tabel',
      );
      return { ok: true, tempat, baris: barisDemo.innerText.replace(/\\s+/g, ' ').trim() };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_TAMBAH ' + JSON.stringify(tambah))
    if (!tambah.ok) throw new Error('uji tambah barang demo gagal: ' + tambah.pesan)
    if (!tambah.tempat || tambah.tempat.jumlahRak < 1) throw new Error('pilihan rak stok awal kosong: ' + JSON.stringify(tambah.tempat))
    if (!/\b25\b/.test(tambah.baris)) throw new Error('stok awal tidak masuk ke tabel: ' + tambah.baris)

    const fotoSimpan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const daftar = await window.namuFoto.daftar();
      const gambar = new Image();
      const tampil = await new Promise((r) => {
        gambar.onload = () => r(true);
        gambar.onerror = () => r(false);
        gambar.src = 'namu-foto://foto/1.webp?sku=' + encodeURIComponent('DEMO-UJI-01');
      });
      const baris = await sampai(
        () => {
          const tr = [...document.querySelectorAll('tbody tr')].find((x) => x.innerText.includes('DEMO-UJI-01'));
          return tr && tr.querySelector('img') ? tr : null;
        },
        8000,
        'gambar baris demo',
      );
      return {
        ok: true,
        daftar,
        tampil,
        terdaftar: daftar.some((k) => String(k).toLowerCase() === 'demo-uji-01'),
        adaGambar: !!baris.querySelector('img'),
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_FOTO_SIMPAN ' + JSON.stringify(fotoSimpan))
    if (!fotoSimpan.ok) throw new Error('uji foto demo gagal: ' + fotoSimpan.pesan)
    if (!fotoSimpan.terdaftar) throw new Error('foto demo tidak terdaftar di daftar foto lokal')
    if (!fotoSimpan.tampil) throw new Error('foto demo tidak bisa dibuka lewat namu-foto://')
    if (!fotoSimpan.adaGambar) throw new Error('gambar barang demo tidak tampil di daftar')

    if (process.env.NAMI_SMOKE_PROFIL) {
      const berkasFoto = path.join(akarFotoUji(), 'foto', 'DEMO-UJI-01', '1.webp')
      if (!fs.existsSync(berkasFoto)) throw new Error('berkas foto demo tidak ada di perangkat')
      const ukuran = fs.statSync(berkasFoto).size
      console.log('SMOKE_DEMO_FOTO_BERKAS ' + berkasFoto + ' ukuran=' + ukuran)
      if (!ukuran) throw new Error('berkas foto demo kosong')
    }

    const muatUlang = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatUlang, tunggu(15000)])
    const ulang = await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 15000;
      let baris = null;
      let adaGambar = false;
      while (Date.now() < batas) {
        baris = [...document.querySelectorAll('tbody tr')].find((tr) => tr.innerText.includes('DEMO-UJI-01'));
        adaGambar = !!(baris && baris.querySelector('img'));
        if (baris && adaGambar) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      const daftar = await window.namuFoto.daftar();
      return {
        adaBarang: !!baris,
        adaGambar,
        adaFoto: daftar.some((k) => String(k).toLowerCase() === 'demo-uji-01'),
        simpanan: !!localStorage.getItem('namu-demo-v1'),
        potongan: document.body.innerText.slice(0, 300),
      };
    })()`)
    console.log('SMOKE_DEMO_MUAT_ULANG ' + JSON.stringify(ulang))
    if (!ulang.adaBarang) throw new Error('barang demo hilang setelah aplikasi dimuat ulang: ' + ulang.potongan)
    if (!ulang.adaFoto) throw new Error('foto demo hilang setelah aplikasi dimuat ulang')
    if (!ulang.adaGambar) throw new Error('gambar demo tidak tampil setelah aplikasi dimuat ulang')
    if (!ulang.simpanan) throw new Error('data demo tidak tersimpan di perangkat')

    const saran = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const menu = await sampai(() => nav('Input stok'), 8000, 'menu input stok');
      menu.click();
      const cari = await sampai(
        () => document.querySelector('input[aria-label="Ketik nama atau kode barang"]'),
        8000,
        'kolom cari barang',
      );
      // Jendela headless tidak pernah benar-benar menjadi jendela aktif, jadi peristiwa
      // fokus dikirim manual memakai jenis event yang memang didengar React (focusin/focusout).
      cari.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await tunggu(80);
      cari.focus();
      cari.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await tunggu(150);
      const sariSaatFokus = !!document.querySelector('.saran-barang');
      const fokus = document.activeElement === cari;
      setNilai(cari, 'A');
      await tunggu(150);
      const sariSatuHuruf = !!document.querySelector('.saran-barang');
      setNilai(cari, 'Alas Kue');
      await sampai(
        () => [...document.querySelectorAll('.saran-baris')].some((x) => x.innerText.includes('AK-1001')),
        8000,
        'daftar saran barang',
      );
      const kotak = document.querySelector('.saran-barang');
      const wadah = document.querySelector('.kotak-cari');
      const a = wadah.getBoundingClientRect();
      const b = kotak.getBoundingClientRect();
      return {
        klik: { saatFokus: sariSaatFokus, fokus, satuHuruf: sariSatuHuruf },
        saran: [...document.querySelectorAll('.saran-baris')].map((x) => x.innerText.replace(/\\s+/g, ' ').trim()),
        kotak: {
          geser: Math.round(Math.abs(a.left - b.left)),
          lebarSelisih: Math.round(a.width - b.width),
          celah: Math.round(b.top - a.bottom),
          tinggi: Math.round(b.height),
          keluarLayar: b.right > innerWidth + 1 || b.bottom > innerHeight + 1,
          baris: [...document.querySelectorAll('.saran-baris')].map((x) => Math.round(x.getBoundingClientRect().height)),
        },
      };
    })().catch((e) => String((e && e.message) || e))`)
    console.log('SMOKE_DEMO_SARAN ' + JSON.stringify(saran))
    if (!Array.isArray(saran?.saran)) throw new Error('pencarian barang manual gagal: ' + JSON.stringify(saran))
    const tataSaran = saran.kotak
    if (tataSaran.geser > 1 || tataSaran.lebarSelisih > 1) {
      throw new Error('daftar saran tidak sejajar dengan kolom cari: ' + JSON.stringify(tataSaran))
    }
    if (tataSaran.celah < 4 || tataSaran.celah > 8) throw new Error('jarak daftar saran ke kolom cari salah: ' + JSON.stringify(tataSaran))
    if (tataSaran.keluarLayar) throw new Error('daftar saran keluar dari layar: ' + JSON.stringify(tataSaran))
    if (tataSaran.baris.some((t) => t < 34 || t > 60)) throw new Error('tinggi baris saran tidak konsisten: ' + JSON.stringify(tataSaran))
    if (!saran.klik.fokus) throw new Error('kolom cari gagal difokuskan saat diuji')
    if (saran.klik.saatFokus) throw new Error('daftar saran muncul hanya karena kolom diklik')
    if (saran.klik.satuHuruf) throw new Error('daftar saran muncul padahal baru satu huruf')

    const mutasi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const opsi = [...document.querySelectorAll('.saran-baris')].find((x) => x.innerText.includes('AK-1001'));
      if (!opsi) throw new Error('daftar saran barang tertutup sebelum diklik');
      opsi.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      await sampai(() => /stok total/i.test(teks()), 10000, 'kartu barang');
      if (document.querySelector('.saran-barang')) throw new Error('daftar saran muncul lagi padahal sudah memilih barang');
      const jumlah = document.querySelector('input.isian-angka');
      setNilai(jumlah, '2');
      await tunggu(120);
      const simpan = await sampai(() => {
        const b = tombol('Simpan masuk');
        return b && !b.disabled ? b : null;
      }, 8000, 'tombol simpan masuk');
      simpan.click();
      await sampai(() => teks().includes('Masuk: Alas Kue 15 cm 2 pcs'), 10000, 'pesan masuk');
      await sampai(() => teks().includes('Catatan terakhir') && teks().includes('+2 pcs'), 8000, 'riwayat masuk');
      return { ok: true };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_MUTASI ' + JSON.stringify(mutasi))
    if (!mutasi.ok) throw new Error('uji input stok demo gagal: ' + mutasi.pesan)

    const stok = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const menu = await sampai(() => nav('Barang'), 8000, 'menu barang');
      menu.click();
      await sampai(() => teks().includes('Daftar stok'), 8000, 'halaman barang');
      const baris = await sampai(
        () => [...document.querySelectorAll('tbody tr')].find((tr) => tr.innerText.includes('AK-1001')),
        10000,
        'baris AK-1001',
      );
      return { ok: baris.innerText.includes('60'), baris: baris.innerText.replace(/\\s+/g, ' ').trim() };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_STOK ' + JSON.stringify(stok))
    if (!stok.ok) throw new Error('stok demo tidak bertambah: ' + (stok.baris || stok.pesan))

    const gudang = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const menu = await sampai(() => nav('Gudang & rak'), 8000, 'menu gudang');
      menu.click();
      await sampai(() => teks().includes('Google Drive dimatikan di mode demo'), 10000, 'catatan demo gudang');
      return {
        ok: true,
        adaDrive: teks().includes('Akun Google Drive') || teks().includes('Cadangan Google Drive'),
        adaGudang: teks().includes('Gudang utama') && teks().includes('GDG-CABANG'),
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_GUDANG ' + JSON.stringify(gudang))
    if (!gudang.ok) throw new Error('uji gudang demo gagal: ' + gudang.pesan)
    if (gudang.adaDrive) throw new Error('kartu Google Drive masih tampil di mode demo')
    if (!gudang.adaGudang) throw new Error('gudang contoh tidak tampil')

    const produksi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      // Halaman ini punya dua tabel begitu resep dibuka, jadi setiap pencarian baris
      // harus dikunci ke tabel yang benar lewat judul kolomnya.
      const tabel = (ket) => [...document.querySelectorAll('table')].find(
        (t) => ((t.querySelector('thead') || {}).textContent || '').toLowerCase().includes(ket),
      );
      const barisBahan = () => { const t = tabel('harga (rp)'); return t ? [...t.querySelectorAll('tbody tr')] : []; };
      const barisResep = () => { const t = tabel('biaya 1 (rp)'); return t ? [...t.querySelectorAll('tbody tr')] : []; };
      const bersih = (el) => el.innerText.replace(/\\s+/g, ' ').trim();

      const menu = await sampai(() => nav('Data produksi'), 8000, 'menu data produksi');
      menu.click();
      await sampai(() => teks().includes('Barang yang dibuat sendiri'), 8000, 'halaman data produksi');
      const daftar = await sampai(
        () => barisResep().find((tr) => tr.innerText.includes('Celengan Kaleng Polos')),
        10000,
        'baris resep contoh',
      );
      const ringkas = bersih(daftar);
      daftar.querySelector('button').click();
      await sampai(() => teks().includes('Isi 1 Celengan Kaleng Polos'), 10000, 'rincian bahan');
      const isi = await sampai(() => (barisBahan().length === 4 ? barisBahan() : null), 8000, 'daftar bahan resep');
      const bahan = isi.map(bersih);
      const totalAwal = teks().includes('Rp 6.500');
      const layarProduksi = teks().includes('Biaya 1 Celengan Kaleng Polos');
      const satuanDipakai = teks().includes('per pcs');

      const cariBahan = await sampai(() => document.querySelector('input[aria-label="Cari bahan"]'), 8000, 'kolom cari bahan');
      cariBahan.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await tunggu(80);
      cariBahan.focus();
      cariBahan.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      await tunggu(150);
      const saatFokus = !!document.querySelector('.saran-barang');
      setNilai(cariBahan, 'P');
      await tunggu(150);
      const satuHuruf = !!document.querySelector('.saran-barang');
      setNilai(cariBahan, 'Celengan');
      const bahanBerresep = await (async () => {
        try {
          await sampai(() => (/Tidak ada bahan yang cocok/.test(teks()) ? true : null), 4000, 'penolakan bahan berresep');
        } catch {}
        return [...document.querySelectorAll('.saran-baris')].some((x) => x.innerText.includes('CG-6001'));
      })();

      setNilai(cariBahan, 'Pita');
      const opsi = await sampai(
        () => [...document.querySelectorAll('.saran-baris')].find((x) => x.innerText.includes('AK-1003')),
        8000,
        'saran bahan pita',
      );
      setNilai(document.querySelector('input[aria-label="Jumlah bahan untuk satu produk"]'), '2');
      await tunggu(120);
      opsi.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      await sampai(() => teks().includes('Rp 12.500'), 10000, 'total setelah bahan ditambah');
      const daftarBaru = await sampai(() => barisBahan().find((tr) => tr.innerText.includes('AK-1003')), 8000, 'baris bahan baru');
      const biayaBaru = bersih(daftarBaru);
      daftarBaru.querySelector('button[aria-label^="Keluarkan"]').click();
      await sampai(() => teks().includes('Rp 6.500'), 10000, 'total setelah bahan dihapus');
      const kembali = await sampai(() => barisBahan().length === 4, 8000, 'resep kembali');

      // Jumlah bisa diedit langsung di tabel: stiker 1 -> 2 lembar (naik 800) lalu kembalikan.
      const kolomStiker = async () =>
        (await sampai(() => barisBahan().find((tr) => tr.innerText.includes('Stiker')), 8000, 'baris stiker')).querySelector('input');
      const kolom1 = await kolomStiker();
      setNilai(kolom1, '2');
      kolom1.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await sampai(() => teks().includes('Rp 7.300'), 10000, 'total setelah jumlah diubah');
      const ikut = await sampai(
        () => barisResep().find((tr) => tr.innerText.includes('Celengan Kaleng Polos') && tr.innerText.includes('7.300')),
        8000,
        'daftar resep ikut berubah',
      );
      const biayaIkut = bersih(ikut);
      const kolom2 = await kolomStiker();
      setNilai(kolom2, '1');
      kolom2.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await sampai(() => teks().includes('Rp 6.500'), 10000, 'jumlah stiker dikembalikan');

      return {
        ok: true,
        ringkas,
        bahan,
        totalAwal,
        layarProduksi,
        satuanDipakai,
        saatFokus,
        satuHuruf,
        bahanBerresep,
        biayaBaru,
        kembali,
        biayaIkut,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_PRODUKSI ' + JSON.stringify(produksi))
    if (!produksi.ok) throw new Error('uji data produksi demo gagal: ' + produksi.pesan)
    if (!produksi.ringkas.includes('6.500')) throw new Error('biaya 1 produk contoh tidak tampil: ' + produksi.ringkas)
    if (produksi.bahan.length !== 4) throw new Error('isi resep contoh tidak lengkap: ' + produksi.bahan.length)
    if (!produksi.totalAwal || !produksi.layarProduksi) throw new Error('rincian bahan atau angka biaya tidak muncul')
    if (!produksi.satuanDipakai) throw new Error('satuan produk tidak ikut tampil di angka biaya')
    if (produksi.saatFokus) throw new Error('daftar saran bahan muncul hanya karena kolom difokuskan')
    if (produksi.satuHuruf) throw new Error('daftar saran bahan muncul padahal baru satu huruf')
    if (produksi.bahanBerresep) throw new Error('barang yang sudah punya resep masih bisa dipakai sebagai bahan')
    if (!produksi.biayaBaru.includes('6.000')) throw new Error('bahan baru tidak ikut dihitung: ' + produksi.biayaBaru)
    if (!produksi.kembali) throw new Error('bahan gagal dikeluarkan lagi')
    if (!produksi.biayaIkut.includes('7.300')) throw new Error('perubahan jumlah tidak tersimpan: ' + produksi.biayaIkut)

    // Tangkapan layar diambil lewat muat ulang: di jendela tersembunyi Chromium bisa
    // mengirim bingkai lama, jadi angka pada gambar belum tentu keadaan terkini.
    const muatProduksi = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatProduksi, tunggu(15000)])
    const gambarProduksiSiap = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const tabelResep = () => {
        const t = [...document.querySelectorAll('table')].find((x) =>
          ((x.querySelector('thead') || {}).textContent || '').toLowerCase().includes('biaya 1 (rp)'),
        );
        return t ? [...t.querySelectorAll('tbody tr')] : [];
      };
      const menu = await sampai(() => nav('Data produksi'), 15000, 'menu data produksi setelah muat ulang');
      menu.click();
      const baris = await sampai(() => tabelResep().find((tr) => tr.innerText.includes('Celengan Kaleng Polos')), 15000, 'resep tersimpan');
      const angka = baris.innerText.replace(/\\s+/g, ' ').trim();
      baris.querySelector('button').click();
      await sampai(() => teks().includes('Isi 1 Celengan Kaleng Polos') && teks().includes('Rp 6.500'), 15000, 'resep terbuka utuh');
      window.scrollTo(0, 0);
      document.querySelector('.kaca').scrollIntoView({ block: 'start' });
      return { ok: true, angka };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_PRODUKSI_TERKHIR ' + JSON.stringify(gambarProduksiSiap))
    if (!gambarProduksiSiap.ok) throw new Error('resep tidak utuh setelah muat ulang: ' + gambarProduksiSiap.pesan)
    if (!gambarProduksiSiap.angka.includes('6.500'))
      throw new Error('biaya tersimpan tidak kembali ke angka awal: ' + gambarProduksiSiap.angka)

    await tunggu(700)
    // Jendela tersembunyi tidak menghasilkan bingkai baru, jadi digeser 1 piksel
    // supaya Chromium benar-benar menggambar ulang sebelum difoto.
    const [lebarAwal, tinggiAwal] = jendela.getContentSize()
    jendela.setContentSize(lebarAwal - 1, tinggiAwal)
    await tunggu(400)
    jendela.setContentSize(lebarAwal, tinggiAwal)
    await tunggu(700)
    const gambarProduksi = (await jendela.webContents.capturePage()).toPNG()
    const keluarProduksi = keluar.replace(/\.png$/i, '-produksi.png')
    if (gambarProduksi.length > 1000) fs.writeFileSync(keluarProduksi, gambarProduksi)
    console.log('SMOKE_DEMO_PRODUKSI_LAYAR ' + keluarProduksi + ' ukuran=' + gambarProduksi.length)

    const muatLayar = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatLayar, tunggu(15000)])
    await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 12000;
      while (Date.now() < batas) {
        if (document.body.innerText.includes('Daftar barang') && document.body.innerText.includes('DEMO-UJI-01')) {
          if (document.querySelector('tbody tr img')) return;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      throw new Error('halaman daftar barang tidak siap untuk tangkapan layar');
    })()`)
    await tunggu(1200)

    const jajar = await jendela.webContents.executeJavaScript(`(() => {
      const tabel = document.querySelector('table.tabel');
      if (!tabel) throw new Error('tabel tidak ditemukan');
      const area = (el) => {
        const rg = document.createRange();
        rg.selectNodeContents(el);
        const b = rg.getBoundingClientRect();
        return b.width > 0 ? [Math.round(b.left), Math.round(b.right)] : null;
      };
      const ths = [...tabel.querySelectorAll('thead th')];
      const baris = [...tabel.querySelectorAll('tbody tr')];
      const kolom = ths.map((th, i) => {
        const h = area(th);
        const rata = getComputedStyle(th).textAlign;
        let kiri = 1e9, kanan = -1e9;
        for (const tr of baris) {
          const c = area(tr.children[i]);
          if (!c) continue;
          kiri = Math.min(kiri, c[0]);
          kanan = Math.max(kanan, c[1]);
        }
        if (kiri === 1e9) return { judul: th.innerText, rata, selisih: 0 };
        return { judul: th.innerText, rata, selisih: Math.abs(rata === 'right' ? kanan - h[1] : kiri - h[0]) };
      });
      const kiriNama = [...new Set(baris.map((tr) => {
        const sel = [...tr.children].find((td) => td.querySelector('p'));
        return Math.round(sel.querySelector('p').getBoundingClientRect().left);
      }))];
      return { jumlahBaris: baris.length, kolom, miring: kolom.filter((k) => k.selisih > 3), mulaiNama: kiriNama };
    })()`)
    console.log('SMOKE_DEMO_JAJAR ' + JSON.stringify(jajar))
    if (jajar.miring.length) throw new Error('judul kolom tidak sejajar dengan isinya: ' + JSON.stringify(jajar.miring))
    if (jajar.jumlahBaris > 1 && jajar.mulaiNama.length > 1)
      throw new Error('teks nama barang mulai di posisi berbeda: ' + jajar.mulaiNama.join(','))

    const gambar = await jendela.webContents.capturePage()
    const png = gambar.toPNG()
    if (png.length > 1000) fs.writeFileSync(keluar, png)
    console.log('SMOKE_DEMO_LAYAR ' + keluar + ' ukuran=' + png.length)

    const muatReset = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    const diklik = await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('.demo-banner button')].find((x) => x.innerText.includes('Reset data'));
      if (!b) return false;
      b.click();
      return true;
    })()`)
    if (!diklik) throw new Error('tombol Reset data tidak ditemukan')
    await Promise.race([muatReset, tunggu(20000)])
    const reset = await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 15000;
      while (Date.now() < batas) {
        if (document.body.innerText.includes('Alas Kue 15 cm')) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      let daftar = [];
      try {
        daftar = await window.namuFoto.daftar();
      } catch {}
      return {
        adaContoh: document.body.innerText.includes('Alas Kue 15 cm'),
        adaUji: document.body.innerText.includes('DEMO-UJI-01'),
        foto: daftar,
        simpanan: !!localStorage.getItem('namu-demo-v1'),
      };
    })()`)
    console.log('SMOKE_DEMO_RESET ' + JSON.stringify(reset))
    if (!reset.adaContoh) throw new Error('data contoh tidak kembali setelah reset')
    if (reset.adaUji) throw new Error('barang uji masih ada setelah reset')
    if (reset.foto.length) throw new Error('foto demo masih terdaftar setelah reset')
    if (reset.simpanan) throw new Error('simpanan localStorage demo tidak terhapus')
    if (process.env.NAMI_SMOKE_PROFIL) {
      const folderFoto = path.join(akarFotoUji(), 'foto', 'DEMO-UJI-01')
      if (fs.existsSync(folderFoto)) throw new Error('folder foto demo masih ada setelah reset')
    }

    await tunggu(900)
    const gambarReset = await jendela.webContents.capturePage()
    const pngReset = gambarReset.toPNG()
    const keluarReset = keluar.replace(/\.png$/i, '-reset.png')
    if (pngReset.length > 1000) fs.writeFileSync(keluarReset, pngReset)
    console.log('SMOKE_DEMO_OK layar=' + keluar + ' reset=' + keluarReset + ' ukuran=' + pngReset.length)
    kode = 0
  } catch (e) {
    console.error('SMOKE_GAGAL ' + String(e?.message ?? e))
    try {
      const info = await jendela.webContents.executeJavaScript(`(() => ({
        teks: document.body ? document.body.innerText.slice(0, 500) : '',
        kunci: Object.keys(localStorage),
        isi: document.getElementById('root') ? document.getElementById('root').children.length : -1,
      }))()`)
      console.error('SMOKE_INFO ' + JSON.stringify(info))
      const gambar = await jendela.webContents.capturePage()
      const png = gambar.toPNG()
      const keluarGagal = keluar.replace(/\.png$/i, '')
      if (png.length > 1000) fs.writeFileSync(keluarGagal + '-gagal.png', png)
    } catch {}
  } finally {
    app.exit(kode)
  }
}

async function uji(jendela) {
  const keluar =
    process.env.NAMI_SMOKE_OUT || path.join(app.getPath('temp'), DEMO ? 'namu-demo-smoke.png' : 'namu-smoke.png')
  if (DEMO) return ujiDemo(jendela, keluar)
  const email = process.env.DEMO_EMAIL || ''
  const sandi = process.env.DEMO_PASSWORD || ''
  let kode = 1
  try {
    if (!email || !sandi) throw new Error('DEMO_EMAIL / DEMO_PASSWORD tidak tersedia')

    const asal = await jendela.webContents.executeJavaScript('location.origin')
    console.log('SMOKE_ORIGIN ' + asal)

    if (process.env.NAMI_SMOKE_PROFIL) {
      const jembatan = await jendela.webContents.executeJavaScript(`(async () => {
        if (!window.namuFoto) return { ada: false };
        const kanvas = document.createElement('canvas');
        kanvas.width = 8; kanvas.height = 8;
        const konteks = kanvas.getContext('2d');
        konteks.fillStyle = '#0f6b46'; konteks.fillRect(0, 0, 8, 8);
        const kode = 'UJI-FOTO-01';
        try {
          const status = await window.namuFoto.status();
          const simpan = await window.namuFoto.simpan(kode, 1, kanvas.toDataURL('image/webp', 0.8));
          if (!simpan.ok) return { ada: true, status, galat: simpan.pesan };
          const daftar = await window.namuFoto.daftar();
          const gambar = new Image();
          const tampil = await new Promise((res) => {
            gambar.onload = () => res(true);
            gambar.onerror = () => res(false);
            gambar.src = 'namu-foto://foto/1.webp?sku=' + encodeURIComponent(kode);
          });
          return { ada: true, status, ukuran: simpan.ukuran, folder: simpan.folder, terdaftar: daftar.includes(kode), tampil };
        } catch (e) {
          return { ada: true, galat: String(e) };
        }
      })()`)
      console.log('SMOKE_FOTO ' + JSON.stringify(jembatan))
    }

    if (process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY) {
      const hasil = await jendela.webContents.executeJavaScript(`fetch(
        ${JSON.stringify(process.env.VITE_SUPABASE_URL)} + '/auth/v1/health',
        { headers: { apikey: ${JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY)} } }
      ).then(r => ({ ok: r.ok, status: r.status })).catch(e => ({ ok: false, error: String(e) }))`)
      console.log('SMOKE_FETCH ' + JSON.stringify(hasil))
    }

    const adaForm = await sampaiNilai(
      () => jendela.webContents.executeJavaScript('!!document.querySelector(\'input[name="email"]\')'),
      { batas: 20000 },
    )
    if (!adaForm) throw new Error('form masuk tidak muncul')

    const isi = await jendela.webContents.executeJavaScript(`(() => {
      const set = (el, v) => {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        s.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const e = document.querySelector('input[name="email"]');
      const p = document.querySelector('input[name="password"]');
      if (!e || !p) return false;
      set(e, ${JSON.stringify(email)});
      set(p, ${JSON.stringify(sandi)});
      e.form.requestSubmit();
      return true;
    })()`)
    if (!isi) throw new Error('form masuk tidak ditemukan')

    await tunggu(2500)
    const loginMentah = await jendela.webContents.executeJavaScript(`fetch(
      ${JSON.stringify(process.env.VITE_SUPABASE_URL)} + '/auth/v1/token?grant_type=password',
      {
        method: 'POST',
        headers: { apikey: ${JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY)}, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ${JSON.stringify(email)}, password: ${JSON.stringify(sandi)} }),
      },
    ).then(async r => ({ status: r.status, isi: (await r.json()).access_token ? 'ada sesi' : 'tanpa sesi' }))
     .catch(e => ({ status: 0, isi: String(e) }))`)
    console.log('SMOKE_LOGIN_MENTAH ' + JSON.stringify(loginMentah))

    const simpanan = await jendela.webContents.executeJavaScript(`(() => {
      const k = Object.keys(localStorage).find(x => x.endsWith('-auth-token'));
      if (!k) return null;
      try {
        const v = JSON.parse(localStorage.getItem(k));
        return { email: v.user ? v.user.email : '', adaAkses: !!v.access_token, kedaluwarsa: v.expires_at };
      } catch { return 'tidak terbaca' }
    })()`)
    console.log('SMOKE_SIMPANAN ' + JSON.stringify(simpanan))

    const kunci = await jendela.webContents.executeJavaScript(`new Promise(res => {
      if (!navigator.locks) return res('tidak ada');
      const t = setTimeout(() => res('macet'), 2000);
      navigator.locks.request('uji-namu', async () => { clearTimeout(t); res('ok') });
    })`)
    console.log('SMOKE_LOCK ' + kunci)

    const masuk = await sampaiNilai(async () => halamanSiap(await teksHalaman(jendela)), { jeda: 500 })
    if (!masuk) {
      const info = await jendela.webContents.executeJavaScript(`(() => {
        const a = document.querySelector('[role="alert"]');
        return { alert: a ? a.innerText : '', form: !!document.querySelector('form') };
      })()`)
      throw new Error('halaman barang tidak muncul. alert=' + info.alert + ' form=' + info.form)
    }

    const kodeUji = 'UJI-CRUD-' + Date.now()
    const namaUji = 'Barang Uji CRUD'
    const namaUbah = 'Barang Uji CRUD Ubah'
    const alat = `
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const teks = () => document.body.innerText;
      async function sampai(cek, batas, label) {
        const akhir = Date.now() + batas;
        while (Date.now() < akhir) {
          try {
            const hasil = await cek();
            if (hasil) return hasil;
          } catch {}
          await tunggu(250);
        }
        throw new Error('waktu habis: ' + label);
      }
      const setNilai = (el, nilai) => {
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const tombol = (label) => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(label));
    `

    const crudAwal = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      await sampai(() => teks().includes('Daftar stok') && tombol('Barang baru'), 20000, 'halaman barang');
      tombol('Barang baru').click();
      const form = await sampai(() => document.querySelector('form'), 8000, 'form barang');
      const isianKode = form.querySelector('input[placeholder="Mis. AK-0003"]');
      const isianNama = form.querySelector('input[placeholder="Mis. Alas Kue 15 cm"]');
      if (!isianKode || !isianNama) throw new Error('isian form tidak ditemukan');
      setNilai(isianKode, ${JSON.stringify(kodeUji)});
      setNilai(isianNama, ${JSON.stringify(namaUji)});
      await tunggu(120);

      const kanvas = document.createElement('canvas');
      kanvas.width = 64;
      kanvas.height = 48;
      const konteks = kanvas.getContext('2d');
      konteks.fillStyle = '#0f6b46';
      konteks.fillRect(0, 0, 64, 48);
      const blob = await new Promise((r) => kanvas.toBlob(r, 'image/webp', 0.9));
      const berkas = new File([blob], 'uji-crud.webp', { type: 'image/webp' });
      const dt = new DataTransfer();
      dt.items.add(berkas);
      const inputFoto = form.querySelector('input[type=file]');
      inputFoto.files = dt.files;
      inputFoto.dispatchEvent(new Event('change', { bubbles: true }));
      await sampai(() => teks().includes('1 dari 4 foto'), 12000, 'foto diproses');
      await sampai(() => {
        const b = tombol('Simpan barang');
        return b && !b.disabled;
      }, 12000, 'tombol simpan siap');
      tombol('Simpan barang').click();

      await sampai(() => teks().includes('Barang dan 1 foto tersimpan.'), 25000, 'barang tersimpan');
      const ubah = await sampai(
        () => document.querySelector('button[aria-label="Ubah ' + ${JSON.stringify(namaUji)} + '"]'),
        15000,
        'tombol ubah',
      );
      ubah.click();
      await sampai(() => teks().includes('Ubah barang'), 12000, 'form ubah');
      await sampai(() => teks().includes('Tersimpan di Drive'), 15000, 'foto lama terbaca');

      const formUbah = document.querySelector('form');
      const kodeUbah = formUbah.querySelector('input[placeholder="Mis. AK-0003"]');
      const namaUbahEl = formUbah.querySelector('input[placeholder="Mis. Alas Kue 15 cm"]');
      if (!kodeUbah || !namaUbahEl) throw new Error('form ubah tidak lengkap');
      if (!kodeUbah.disabled) throw new Error('kode barang tidak terkunci saat ubah');
      if (kodeUbah.value !== ${JSON.stringify(kodeUji)}) throw new Error('kode barang berubah');
      setNilai(namaUbahEl, ${JSON.stringify(namaUbah)});
      await tunggu(150);
      return { ok: true };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_CRUD_AWAL ' + JSON.stringify(crudAwal))
    if (!crudAwal.ok) throw new Error('uji tambah/ubah gagal: ' + crudAwal.pesan)

    await tunggu(800)
    const gambarUbah = await jendela.webContents.capturePage()
    const pngUbah = gambarUbah.toPNG()
    const keluarUbah = path.join(path.dirname(keluar), 'desktop-ubah.png')
    if (pngUbah.length > 1000) fs.writeFileSync(keluarUbah, pngUbah)
    console.log('SMOKE_LAYAR_UBAH ' + keluarUbah + ' ukuran=' + pngUbah.length)

    const crudAkhir = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      await sampai(() => tombol('Simpan perubahan'), 8000, 'tombol simpan perubahan');
      tombol('Simpan perubahan').click();
      await sampai(() => teks().includes('Perubahan tersimpan dengan 1 foto.'), 25000, 'perubahan tersimpan');
      const hapus = await sampai(
        () => document.querySelector('button[aria-label="Hapus ' + ${JSON.stringify(namaUbah)} + '"]'),
        15000,
        'tombol hapus',
      );
      hapus.click();
      await sampai(() => teks().includes('Hapus permanen?'), 12000, 'dialog hapus');
      const konfirmasi = [...document.querySelectorAll('[role="dialog"] button')].find((b) =>
        b.innerText.includes('Hapus permanen'),
      );
      if (!konfirmasi) throw new Error('tombol konfirmasi hapus tidak ada');
      konfirmasi.click();
      await sampai(
        () => !document.querySelector('[role="dialog"]') && !teks().includes(${JSON.stringify(kodeUji)}),
        25000,
        'barang hilang dari daftar',
      );
      if (!teks().includes('dihapus permanen.')) throw new Error('pesan hapus permanen tidak muncul');
      return { ok: true };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_CRUD_AKHIR ' + JSON.stringify(crudAkhir))
    if (!crudAkhir.ok) throw new Error('uji ubah/hapus gagal: ' + crudAkhir.pesan)

    try {
      const akarUji = await akarAtauGagal(app.getPath('userData'))
      if (fs.existsSync(path.join(akarUji, 'foto', kodeUji))) throw new Error('folder foto uji masih ada')
      console.log('SMOKE_CRUD_FOTO folder foto terhapus')
    } catch (e) {
      throw new Error('foto uji tidak bersih: ' + String(e?.message ?? e))
    }

    const cadangan = await jendela.webContents.executeJavaScript(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const teks = () => document.body.innerText;
      const nav = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Gudang & rak'));
      if (!nav) return { ok: false, pesan: 'menu gudang tidak ada' };
      nav.click();
      const batasKartu = Date.now() + 12000;
      while (Date.now() < batasKartu && !teks().includes('Cadangan Google Drive')) await tunggu(300);
      if (!teks().includes('Cadangan Google Drive')) return { ok: false, pesan: 'kartu cadangan tidak muncul' };
      const tombol = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Cadangkan sekarang'));
      if (!tombol) return { ok: false, pesan: 'tombol cadangkan tidak ada' };
      const batasTombol = Date.now() + 15000;
      while (Date.now() < batasTombol && tombol.disabled) await tunggu(300);
      if (tombol.disabled) return { ok: false, pesan: 'tombol cadangkan tetap nonaktif' };
      tombol.click();
      const batasAkhir = Date.now() + 40000;
      while (Date.now() < batasAkhir) {
        const t = teks();
        if (t.includes('Cadangan tersimpan.')) return { ok: true };
        if (t.includes('Cadangan gagal') || t.includes('Cadangan dibatalkan') || t.includes('Cadangan hanya bisa')) {
          return { ok: false, pesan: t.slice(-300) };
        }
        await tunggu(400);
      }
      return { ok: false, pesan: 'cadangan melewati batas waktu' };
    })()`)
    console.log('SMOKE_CADANGAN ' + JSON.stringify(cadangan))
    if (!cadangan.ok) throw new Error('uji cadangan gagal: ' + cadangan.pesan)

    await tunggu(900)
    const gambar = await jendela.webContents.capturePage()
    const png = gambar.toPNG()
    if (png.length > 1000) fs.writeFileSync(keluar, png)
    console.log('SMOKE_OK layar=' + keluar + ' ukuran=' + png.length)
    kode = 0
  } catch (e) {
    console.error('SMOKE_GAGAL ' + String(e?.message ?? e))
    try {
      const info = await jendela.webContents.executeJavaScript(`(() => ({
        teks: document.body ? document.body.innerText.slice(0, 500) : '',
        kunci: Object.keys(localStorage),
        isi: document.getElementById('root') ? document.getElementById('root').children.length : -1,
      }))()`)
      console.error('SMOKE_INFO ' + JSON.stringify(info))
      const gambar = await jendela.webContents.capturePage()
      const png = gambar.toPNG()
      const keluarGagal = (process.env.NAMI_SMOKE_OUT || path.join(app.getPath('temp'), 'namu-smoke.png')).replace(
        /\.png$/i,
        '',
      )
      if (png.length > 1000) fs.writeFileSync(keluarGagal + '-gagal.png', png)
    } catch {}
  } finally {
    app.exit(kode)
  }
}

function dariAplikasi(e) {
  try {
    const url = new URL(e.senderFrame?.url || e.sender.getURL())
    if (url.protocol === `${SKEMA}:` && url.host === 'app') return true
    if (!app.isPackaged && DEV_URL && url.origin === new URL(DEV_URL).origin) return true
  } catch {}
  return false
}

function tangani(kanal, fn) {
  ipcMain.handle(kanal, (e, ...args) => {
    if (!dariAplikasi(e)) throw new Error('Permintaan ditolak: halaman asal tidak dikenal.')
    if (DEMO && /^(drive|cadangan):/.test(kanal)) {
      throw new Error('Fitur ini dimatikan di mode demo.')
    }
    return fn(e, ...args)
  })
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  session.defaultSession.setPermissionRequestHandler((_wc, _izin, balas) => balas(false))
  if (!DEMO) muatKonfigurasi(app.getPath('userData'))
  tangani('foto:simpan', async (_e, kode, urutan, dataUrl) => {
    const userData = app.getPath('userData')
    try {
      const akar = await akarAtauGagal(userData)
      const simpan = await simpanFoto(akar, kode, urutan, dataUrl)
      let peringatan = ''
      if (!DEMO && !modeLokal()) {
        const auth = statusAuth(userData)
        if (!auth.tersambung) {
          peringatan = auth.pesan || 'Google Drive belum tersambung. Foto tersimpan di perangkat.'
        } else {
          try {
            const isi = await bacaFotoBerkas(akar, kode, urutan)
            await unggahFoto(userData, kode, urutan, isi)
            await lupakanHapus(userData, kode, urutan)
          } catch (e) {
            peringatan = `Foto tersimpan di perangkat, tetapi gagal diunggah ke Google Drive: ${String(e?.message ?? e)}`
          }
        }
      }
      return { ok: true, ...simpan, peringatan }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('foto:baca', async (_e, kode) => {
    const userData = app.getPath('userData')
    try {
      const akar = await akarAtauGagal(userData)
      if (!DEMO && !modeLokal()) {
        const auth = statusAuth(userData)
        if (!auth.tersambung) {
          return { ok: false, pesan: auth.pesan || 'Google Drive belum tersambung. Foto lama belum bisa dibuka.' }
        }
        for (let urutan = 1; urutan <= 4; urutan++) {
          if (adaFoto(akar, kode, urutan)) continue
          try {
            const isi = await unduhFoto(userData, kode, urutan)
            if (isi) await tulisFotoBuffer(akar, kode, urutan, isi)
          } catch (e) {
            return {
              ok: false,
              pesan: `Foto lama belum bisa diunduh dari Google Drive: ${String(e?.message ?? e)}`,
            }
          }
        }
      }
      return { ok: true, foto: await bacaFoto(akar, kode) }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('foto:rapikan', async (_e, kode, jumlah) => {
    const userData = app.getPath('userData')
    try {
      const akar = await akarAtauGagal(userData)
      const simpan = Number(jumlah)
      if (!Number.isInteger(simpan) || simpan < 0 || simpan > 4) throw new Error('Jumlah foto tidak valid')

      let peringatan = ''
      if (!DEMO && !modeLokal()) {
        const auth = statusAuth(userData)
        if (!auth.tersambung) {
          return { ok: false, pesan: auth.pesan || 'Google Drive belum tersambung.' }
        }
        for (let urutan = simpan + 1; urutan <= 4; urutan++) {
          await tandaiHapus(userData, kode, urutan)
          try {
            await hapusFotoDrive(userData, kode, urutan)
            await lupakanHapus(userData, kode, urutan)
          } catch (e) {
            peringatan = `Foto lebih di perangkat sudah dibuang, tetapi Drive belum bisa dirapikan: ${String(e?.message ?? e)}`
          }
        }
      }

      const dihapus = await rapikanFoto(akar, kode, simpan)
      return { ok: true, dihapus, peringatan }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('foto:hapus', async (_e, kode) => {
    const userData = app.getPath('userData')
    try {
      const akar = await akarAtauGagal(userData)
      let peringatan = ''
      if (!DEMO && !modeLokal()) {
        const auth = statusAuth(userData)
        if (!auth.tersambung) {
          return { ok: false, pesan: auth.pesan || 'Google Drive belum tersambung.' }
        }
        for (let urutan = 1; urutan <= 4; urutan++) await tandaiHapus(userData, kode, urutan)
        try {
          await hapusFotoDrive(userData, kode, null)
          for (let urutan = 1; urutan <= 4; urutan++) await lupakanHapus(userData, kode, urutan)
        } catch (e) {
          peringatan = `Foto di perangkat sudah dibuang, tetapi Drive belum bisa dirapikan: ${String(e?.message ?? e)}`
        }
      }
      const dihapus = await rapikanFoto(akar, kode, 0)
      return { ok: true, dihapus, peringatan }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('foto:daftar', async () => {
    const userData = app.getPath('userData')
    try {
      const akar = await akarAtauGagal(userData)
      const lokal = await daftarBerfoto(akar)
      if (DEMO || modeLokal()) return lokal
      try {
        const remote = await daftarFotoDrive(userData)
        return [...new Set([...lokal, ...remote.map((f) => f.sku)])]
      } catch {
        return lokal
      }
    } catch {
      return []
    }
  })

  tangani('demo:reset', async () => {
    if (!DEMO) throw new Error('Reset demo hanya tersedia di mode demo.')
    const akar = await akarAtauGagal(app.getPath('userData'))
    for (const nama of ['foto', 'cadangan']) {
      await fsp.rm(path.join(akar, nama), { recursive: true, force: true })
    }
    await pastikanFolder(akar)
    return { ok: true }
  })

  tangani('drive:status', () => statusDrive(app.getPath('userData')))

  tangani('drive:simpan-konfigurasi', async (_e, clientId, clientSecret) => {
    const userData = app.getPath('userData')
    try {
      simpanKonfigurasi(userData, clientId, clientSecret)
      const bersih = await keluarDrive(userData)
      return { ok: true, pesan: '', status: bersih.status }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('drive:masuk', async () => {
    try {
      return await masukDrive(app.getPath('userData'))
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('drive:keluar', async () => {
    try {
      return await keluarDrive(app.getPath('userData'))
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('drive:sinkron', async () => {
    const userData = app.getPath('userData')
    try {
      return await sinkronFoto(userData, await akarAtauGagal(userData))
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e), diunduh: 0, diunggah: 0, dihapus: 0 }
    }
  })

  tangani('drive:buka-folder', async (_e, jenis = 'akar') => {
    const userData = app.getPath('userData')
    try {
      if (modeLokal()) {
        const akar = await akarAtauGagal(userData)
        const folder = jenis === 'cadangan' ? path.join(akar, 'cadangan') : path.join(akar, 'foto')
        const galat = await shell.openPath(folder)
        return { ok: !galat, pesan: galat }
      }
      const tautan = await bukaFolderDrive(userData, jenis)
      if (!tautan) return { ok: false, pesan: 'Folder Drive belum siap.' }
      await shell.openExternal(tautan)
      return { ok: true, pesan: '', tautan }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })

  tangani('cadangan:status', () => statusCadangan(app.getPath('userData')))
  tangani('cadangan:tulis', (_e, muatan) => tulisCadangan(app.getPath('userData'), muatan))
  tangani('cadangan:buka', async () => {
    try {
      const hasil = await bukaCadangan(app.getPath('userData'))
      if (!hasil.ok) return { ok: false, pesan: hasil.pesan }
      if (hasil.tautan) {
        await shell.openExternal(hasil.tautan)
        return { ok: true, pesan: '' }
      }
      const galat = await shell.openPath(hasil.jalur)
      return { ok: !galat, pesan: galat }
    } catch (e) {
      return { ok: false, pesan: String(e?.message ?? e) }
    }
  })
  pasangProtokolFoto()
  if (!DEV_URL) pasangProtokol()
  buatJendela()

  app.on('second-instance', () => {
    const [j] = BrowserWindow.getAllWindows()
    if (!j) return
    if (j.isMinimized()) j.restore()
    j.show()
    j.focus()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) buatJendela()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})
