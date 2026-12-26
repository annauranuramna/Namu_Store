const { app, BrowserWindow, Menu, shell, session, dialog, protocol, net, ipcMain, screen } = require('electron')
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
const { sambungkan: sambungkanPembaruan } = require('./pembaruan.cjs')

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
// Pratinjau gudang juga bisa dinyalakan lewat berkas penanda di samping exe, supaya demo
// yang dibuka dari pin taskbar (tanpa variabel lingkungan, karena pin dijalankan Explorer
// dengan lingkungan lama) tetap membawa data contoh. Uji otomatis (--smoke) tidak ikut:
// datanya dikalibrasi ke fixture uji, bukan ke dataset pratinjau gudang yang harganya beda.
if (DEMO && app.isPackaged && process.env.NAMI_DEMO_GUDANG !== '1' && !SMOKE) {
  try {
    // Portable dijalankan dari salinan yang diekstrak di %TEMP%, jadi process.execPath bukan
    // tempat exe yang sebenarnya. Folder exe asli diambil dari PORTABLE_EXECUTABLE_DIR (folder
    // yang sama dipakai menaruh data), lalu dari PORTABLE_EXECUTABLE_FILE, terakhir execPath.
    const folderKandidat = [
      process.env.PORTABLE_EXECUTABLE_DIR,
      process.env.PORTABLE_EXECUTABLE_FILE ? path.dirname(process.env.PORTABLE_EXECUTABLE_FILE) : '',
      path.dirname(process.execPath),
    ].filter(Boolean)
    if (folderKandidat.some((folder) => fs.existsSync(path.join(folder, 'contoh-data.flag')))) {
      process.env.NAMI_DEMO_GUDANG = '1'
    }
  } catch {}
}
// Mutasi process.env di proses utama tidak sampai ke preload renderer, jadi mode pratinjau
// gudang diteruskan lewat argumen tambahan yang dibaca preload dari process.argv.
const GUDANG_DEMO = process.env.NAMI_DEMO_GUDANG === '1'
// Launcher demo lokal: muat data dari cadangan D:\Data Namu Store saat pertama kali dibuka.
const PAKAI_BACKUP_DEMO = process.env.NAMI_DEMO_PAKAI_BACKUP === '1'
// Installer demo (terpasang) tanpa contoh-data.flag mulai kosong: client input data sendiri.
// Mode "Coba demo" di aplikasi utama tetap memakai contoh data.
const KOSONG_DEMO = DEMO && app.isPackaged && !GUDANG_DEMO
const NAMA_APP = DEMO ? 'Namu Store Demo' : 'Namu Store'
// Jendela utama disimpan supaya pembaruan bisa menempelkan kartu progres padanya dan
// memakai ikon taskbar-nya, tanpa salah pilih kalau ada jendela lain.
let jendelaUtama = null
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

// Kotak tanggal bawaan Chromium mengurutkan tahun-bulan-hari atau bulan-hari-tahun menurut
// bahasa antarmuka, bukan menurut isi datanya. Tanpa baris ini, komputer yang regionnya
// English (US) menampilkan 11/06/2026 di semua kotak tanggal aplikasi ini.
app.commandLine.appendSwitch('lang', 'id-ID')

if (DEMO) {
  // Build portable menaruh datanya di folder 'data' di sebelah exenya, jadi flashdisk
  // yang sama bisa dicolok ke laptop lain dan isinya tetap ikut.
  const folderPortabel = String(process.env.PORTABLE_EXECUTABLE_DIR || '').trim()
  // Launcher demo lokal memakai profil terpisah dari demo yang mungkin masih terbuka.
  const folderDataDemo = app.commandLine.getSwitchValue('user-data-dir').trim()
  const akar = folderPortabel
    ? path.join(folderPortabel, 'data')
    : folderDataDemo
      ? path.resolve(folderDataDemo)
      : path.join(app.getPath('appData'), 'Namu Store Demo')
  fs.mkdirSync(akar, { recursive: true })
  app.setPath('userData', akar)
  app.setPath('sessionData', akar)
}

if (SMOKE && process.env.NAMI_SMOKE_PROFIL) {
  app.setPath('userData', process.env.NAMI_SMOKE_PROFIL)
  app.setPath('sessionData', process.env.NAMI_SMOKE_PROFIL)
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
      const res = await net.fetch(pathToFileURL(jalurFoto(akar, kode, urutan)).href)
      const headers = new Headers(res.headers)
      headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
    } catch {
      return new Response('Tidak ditemukan', { status: 404 })
    }
  })
}

function buatJendela() {
  const areaKerja = screen.getPrimaryDisplay().workAreaSize
  const jendela = new BrowserWindow({
    width: Math.min(1360, areaKerja.width),
    height: Math.min(880, areaKerja.height),
    minWidth: Math.min(1024, areaKerja.width),
    minHeight: Math.min(660, areaKerja.height),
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
      additionalArguments: [
        ...(GUDANG_DEMO ? ['--namu-demo-gudang=1'] : []),
        ...(PAKAI_BACKUP_DEMO ? ['--namu-demo-pakai-backup=1'] : []),
        ...(KOSONG_DEMO ? ['--namu-demo-kosong=1'] : []),
      ],
    },
  })

  jendela.removeMenu()
  jendela.once('ready-to-show', () => {
    // Uji pembaruan berjalan tanpa jendela: tidak ada orang di depan layar saat itu.
    if (!SMOKE && process.env.NAMU_UJI_PEMBARUAN !== '1') jendela.show()
  })

  jendela.webContents.setZoomFactor(1)
  jendela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const tolakPindah = (e, url) => {
    if (url !== jendela.webContents.getURL()) e.preventDefault()
  }
  jendela.webContents.on('will-navigate', tolakPindah)
  jendela.webContents.on('will-redirect', tolakPindah)

  if (SMOKE) {
    catatUji('APP_VERSI ' + app.getVersion())
    jendela.webContents.once('did-finish-load', () => {
      void jendela.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }')
      void uji(jendela)
    })
    jendela.webContents.on('console-message', (...info) => {
      const d = info[0] && typeof info[0] === 'object' && 'message' in info[0] ? info[0] : null
      catatUji('SMOKE_KONSOL ' + (d ? d.level + ': ' + d.message : info.slice(1, 3).join(': ')))
    })
    jendela.webContents.on('did-fail-load', (_e, kode, teks, url) => {
      catatUji('SMOKE_GAGAL_MUAT ' + kode + ' ' + teks + ' ' + url)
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

function catatUji(teks) {
const tujuan = process.env.NAMI_UJI_LOG
if (tujuan) fs.appendFileSync(tujuan, teks + '\n')
}

async function teksHalaman(jendela) {
  return jendela.webContents.executeJavaScript('document.body ? document.body.innerText : ""')
}

const halamanSiap = (teks) => teks.includes('Daftar Bahan') && teks.includes('Tambah bahan')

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

// Jendela tersembunyi tidak menghasilkan bingkai baru. Menggeser ukuran 1 piksel
// memaksa Chromium menggambar ulang sebelum tangkapan layar diambil.
async function geserBingkai(jendela) {
  const [lebar, tinggi] = jendela.getContentSize()
  jendela.setContentSize(lebar - 1, tinggi)
  await tunggu(400)
  jendela.setContentSize(lebar, tinggi)
  await tunggu(700)
}

async function ujiDemo(jendela, keluar) {
  let kode = 1
  try {
    const tungguDemo = () => sampaiNilai(async () => halamanDemo(await teksHalaman(jendela)))

    if (!(await tungguDemo())) throw new Error('halaman demo tidak muncul')


    // Startup sudah membuang simpanan lama, jadi kunci dan folder foto yang sengaja
    // ditinggalkan run sebelumnya (lihat SMOKE_DEMO_WIPE_TINGGAL) harus sudah bersih.
    const akarDemo = await akarAtauGagal(app.getPath('userData'))
    const fotoDemo = await fsp.readdir(path.join(akarDemo, 'foto')).catch(() => [])
    const kunciLama = await jendela.webContents.executeJavaScript(`localStorage.getItem('namu-bukti-wipe')`)
    console.log('SMOKE_DEMO_WIPE ' + JSON.stringify({ kunciLama, buktiFoto: fotoDemo.includes('BUKTI-WIPE') }))
    if (kunciLama !== null) throw new Error('simpanan demo dari kunjungan lama tidak terhapus saat startup')
    if (fotoDemo.includes('BUKTI-WIPE')) throw new Error('folder foto demo dari kunjungan lama masih ada saat startup')

    const awal = await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 20000;
      while (Date.now() < batas) {
        if (document.querySelector('input[aria-label="Kode barang"]')) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      const teks = document.body.innerText;
      return {
        adaFormMasuk: !!document.querySelector('input[name="email"]'),
        adaSari: teks.includes('Sari Wulandari'),
        adaContoh: teks.includes('Resin Epoxy Set 1 kg'),
        menu: [...document.querySelectorAll('aside nav button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim()),
        judul: (document.querySelector('.judul-halaman') || {}).textContent || '',
        menuLama: ['Input stok', 'Data produksi', 'Gudang & rak'].filter((m) => teks.includes(m)),
        asing: performance.getEntriesByType('resource')
          .map((r) => r.name)
          .filter((n) => /supabase|googleapis|accounts\\.google/i.test(n)),
      }
    })()`)
    console.log('SMOKE_DEMO_AWAL ' + JSON.stringify(awal))
    if (awal.adaFormMasuk) throw new Error('form login masih muncul di mode demo')
    if (!awal.adaSari) throw new Error('profil admin demo tidak tampil')
    if (!awal.adaContoh) throw new Error('data contoh bahan tidak tampil')
    if (awal.judul !== 'Daftar Bahan') throw new Error('judul halaman bukan Daftar Bahan: ' + awal.judul)
    if (
      awal.menu.length !== 13 ||
      !awal.menu[0].includes('Daftar Bahan') ||
      !awal.menu[1].includes('Produksi') ||
      !awal.menu[2].includes('Data Pengiriman') ||
      !awal.menu[3].includes('Data Return') ||
      !awal.menu[4].includes('Pengeluaran Packing') ||
      !awal.menu[5].includes('Data Rejeck Bahan') ||
      !awal.menu[6].includes('Absensi Karyawan') ||
      !awal.menu[7].includes('Rekap Gaji') ||
      !awal.menu[8].includes('Biaya Operasional') ||
      !awal.menu[9].includes('Laporan Pembelian') ||
      !awal.menu[10].includes('Laporan Gabungan') ||
      !awal.menu[11].includes('Laporan Omset') ||
      !awal.menu[12].includes('Tutorial')
    ) {
      throw new Error(
        'urutan menu tidak sesuai alur: Daftar Bahan + Produksi + Data Pengiriman + Data Return + Pengeluaran Packing + Data Rejeck Bahan + Absensi Karyawan + Biaya Operasional + Laporan Pembelian + Laporan Gabungan + Laporan Omset + Tutorial: ' +
          JSON.stringify(awal.menu),
      )
    }
    if (awal.menuLama.length) throw new Error('halaman lama masih terbuka: ' + awal.menuLama.join(', '))
    if (awal.asing.length) throw new Error('mode demo menghubungi jaringan: ' + awal.asing.join(', '))

    const areaKerjaAwal = screen.getPrimaryDisplay().workAreaSize
    const ukuranJendelaAwal = jendela.getSize()
    const jendelaMuat = ukuranJendelaAwal[0] <= areaKerjaAwal.width && ukuranJendelaAwal[1] <= areaKerjaAwal.height
    console.log(
      'SMOKE_WINDOW_AREA ' +
        JSON.stringify({ area: areaKerjaAwal, ukuran: ukuranJendelaAwal, muat: jendelaMuat }),
    )
    if (!jendelaMuat) throw new Error('jendela awal melampaui area kerja layar')

    const ukuranAwal = jendela.getContentSize()
    const desktopUi = []
    const ukuranDesktop = [
      [1366, 768],
      [1024, 768],
      [1280, 720],
    ]
    jendela.setMinimumSize(1024, 660)
    try {
      for (const [lebar, tinggi] of ukuranDesktop) {
        jendela.setContentSize(lebar, tinggi)
        const ukuran = await sampaiNilai(() => {
          const aktual = jendela.getContentSize()
          return aktual[0] === lebar && aktual[1] === tinggi ? aktual : null
        }, { batas: 5000, jeda: 50 })
        if (!ukuran) throw new Error('jendela tidak berubah ke ukuran ' + lebar + 'x' + tinggi)
        const hasil = await sampaiNilai(
          () => jendela.webContents.executeJavaScript(`(() => {
            const root = document.documentElement;
            const nav = document.querySelector('.rail-nav');
            const kaki = document.querySelector('.rail-kaki');
            const hasil = {
              lebar: window.innerWidth,
              tinggi: window.innerHeight,
              dokumen: root.scrollWidth,
              konten: document.querySelector('.isi').scrollWidth,
              navScroll: getComputedStyle(nav).overflowY,
              kakiTerlihat: kaki.getBoundingClientRect().bottom <= window.innerHeight,
              menu: [...nav.querySelectorAll('.nav-tombol')].length,
              menuTerlihat: (() => {
                const kotak = nav.getBoundingClientRect();
                return [...nav.querySelectorAll('.nav-tombol')].filter((b) => {
                  const r = b.getBoundingClientRect();
                  return r.top >= kotak.top - 0.5 && r.bottom <= kotak.bottom + 0.5;
                }).length;
              })(),
            };
            return hasil.lebar === ${lebar} && hasil.tinggi === ${tinggi} ? hasil : null;
          })()`),
          { batas: 5000, jeda: 50 },
        )
        if (!hasil) throw new Error('halaman tidak menyesuaikan ke ukuran ' + lebar + 'x' + tinggi)
        desktopUi.push({
          target: [lebar, tinggi],
          ukuran,
          minimum: jendela.getMinimumSize(),
          ...hasil,
        })
      }
    } finally {
      jendela.setContentSize(ukuranAwal[0], ukuranAwal[1])
      await tunggu(500)
    }
    console.log('SMOKE_DEMO_DESKTOP ' + JSON.stringify(desktopUi))
    if (
      desktopUi.length !== ukuranDesktop.length ||
      desktopUi.some(
        (layar, i) =>
          layar.ukuran[0] !== ukuranDesktop[i][0] ||
          layar.ukuran[1] !== ukuranDesktop[i][1] ||
          layar.lebar !== ukuranDesktop[i][0] ||
          layar.tinggi !== ukuranDesktop[i][1] ||
          layar.dokumen > layar.lebar ||
          layar.konten > layar.lebar ||
          layar.navScroll !== 'auto' ||
          layar.menuTerlihat !== layar.menu ||
          !layar.kakiTerlihat,
      )
    )
      throw new Error('tampilan desktop kecil meluber atau terpotong: ' + JSON.stringify(desktopUi))

    jendela.setMinimumSize(390, 660)
    jendela.setContentSize(390, 844)
    await tunggu(500)
    let mobileUi
    try {
      mobileUi = await jendela.webContents.executeJavaScript(`(async () => {
        const sampaiUi = async (fn, label) => {
          const batas = Date.now() + 15000;
          while (Date.now() < batas) {
            const hasil = fn();
            if (hasil) return hasil;
            await new Promise((r) => setTimeout(r, 100));
          }
          const judul = document.querySelector('.judul-halaman')?.textContent.trim() || '';
          const pesan = document.querySelector('[role="alert"]')?.innerText.replace(/\\s+/g, ' ').trim() || '';
          throw new Error('waktu habis: ' + label + ' ' + JSON.stringify({
            judul,
            select: document.querySelectorAll('select').length,
            pesan,
            bagianAkhir: document.body.innerText.slice(-350),
          }));
        };
        const menu = (nama) => [...document.querySelectorAll('aside nav button')].find((b) =>
          b.innerText.replace(/\\s+/g, ' ').trim().startsWith(nama)
        );
        const ukur = (label) => {
          const root = document.documentElement;
          const isi = document.querySelector('.halaman-masuk');
          return {
            label,
            lebar: window.innerWidth,
            dokumen: root.scrollWidth,
            konten: isi ? isi.scrollWidth : 0,
          };
        };
        await sampaiUi(() => window.innerWidth === 390, 'lebar ponsel 390');
        const hasil = [];
        for (const [nama, tungguSampai] of [
          ['Data Rejeck Bahan', () => document.querySelector('input[aria-label="Alasan rejeck"]')],
          ['Absensi Karyawan', () => document.querySelector('.judul-halaman')?.textContent.trim() === 'Absensi Karyawan' && [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Tambah karyawan')],
          ['Biaya Operasional', () => document.querySelector('input[type="date"]') && document.querySelector('input[type="number"]') && document.querySelector('select')],
          ['Laporan Gabungan', () => document.querySelector('.judul-halaman')?.textContent.trim() === 'Laporan Gabungan'],
          ['Laporan Omset', () => document.querySelector('.judul-halaman')?.textContent.trim() === 'Laporan Omset'],
          ['Tutorial', () => document.querySelectorAll('details').length > 0],
        ]) {
          menu(nama).click();
          await sampaiUi(tungguSampai, 'halaman ' + nama);
          if (nama === 'Absensi Karyawan') {
            [...document.querySelectorAll('button')]
              .find((b) => b.innerText.trim() === 'Tambah karyawan')
              .click();
            await sampaiUi(
              () => document.querySelector('input[placeholder="Nama karyawan"]')
                && [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Tambah Baris'),
              'form tambah karyawan',
            );
          }
          hasil.push(ukur(nama));
        }
        return { ok: true, lebar: window.innerWidth, halaman: hasil };
      })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    } finally {
      jendela.setMinimumSize(1024, 660)
      jendela.setContentSize(ukuranAwal[0], ukuranAwal[1])
      await tunggu(500)
    }
    console.log('SMOKE_DEMO_MOBILE ' + JSON.stringify(mobileUi))
    if (
      !mobileUi.ok ||
      mobileUi.lebar !== 390 ||
      mobileUi.halaman.length !== 6 ||
      mobileUi.halaman.some((h) => h.dokumen > h.lebar || h.konten > h.lebar)
    )
      throw new Error('tampilan fitur baru melebar di ponsel: ' + JSON.stringify(mobileUi))

    const absensiUi = await jendela.webContents.executeJavaScript(`(async () => {
      const sampaiUi = async (fn, label) => {
        const batas = Date.now() + 15000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await new Promise((r) => setTimeout(r, 100));
        }
        throw new Error('waktu habis: ' + label + ' ' + JSON.stringify({
          judul: document.querySelector('.judul-halaman')?.textContent.trim() || '',
          tanggal: [...document.querySelectorAll('input[type="date"]')].map((x) => x.value),
          select: [...document.querySelectorAll('select')].map((x) => x.value),
          status: [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim()),
          alert: document.querySelector('[role="alert"]')?.innerText.trim() || '',
          bagianAkhir: document.body.innerText.slice(-400),
        }));
      };
      const setNilai = (el, nilai) => {
        if (!el) throw new Error('field tidak ditemukan untuk nilai ' + nilai + ': '
          + JSON.stringify({
            judul: document.querySelector('.judul-halaman')?.textContent.trim() || '',
            label: [...document.querySelectorAll('label .label')].map((e) => e.innerText.trim()),
            status: [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim()),
            bagianAkhir: document.body.innerText.slice(-250),
          }));
        const proto = el instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : el instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
        if (el instanceof HTMLInputElement && el.type === 'date') {
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      };
      const labelKontrol = (teks, tag) => [...document.querySelectorAll('label')]
        .find((l) => l.querySelector('.label')?.innerText.trim() === teks)
        ?.querySelector(tag);
      const statusKaryawan = (nama) => [...document.querySelectorAll('.kaca-dalam')]
        .find((baris) => baris.querySelector('p')?.innerText.trim() === nama)
        ?.querySelector('select');
      const kontrolAbsensi = (nama, label, tag) => {
        const baris = [...document.querySelectorAll('.kaca-dalam.grid')]
          .find((el) => el.querySelector('p')?.innerText.trim() === nama);
        return [...(baris?.querySelectorAll('label') || [])]
          .find((el) => el.querySelector('.label')?.innerText.trim() === label)
          ?.querySelector(tag);
      };
      const pesanCatatanTersimpan = () => 'catatan absensi tersimpan';
      const tombol = (teks) => {
        const hasil = [...document.querySelectorAll('button')]
          .find((b) => b.innerText.replace(/\\s+/g, ' ').trim() === teks);
        if (!hasil) throw new Error('tombol tidak ditemukan "' + teks + '": '
          + JSON.stringify({
            tombol: [...document.querySelectorAll('button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim()).slice(-12),
            tanggal: [...document.querySelectorAll('input[type="date"]')].map((el) => el.value),
            kartu: [...document.querySelectorAll('.kaca-dalam.grid')].map((k) => ({
              nama: k.querySelector('p')?.innerText.trim(),
              status: k.querySelector('select')?.value,
              tombol: k.querySelector('button')?.getAttribute('aria-label') || '',
            })),
          }));
        return hasil;
      };
      const adaTombol = (teks) => [...document.querySelectorAll('button')]
        .some((b) => b.innerText.replace(/\\s+/g, ' ').trim() === teks);
      const menu = (nama) => [...document.querySelectorAll('aside nav button')].find((b) =>
        b.innerText.replace(/\\s+/g, ' ').trim().startsWith(nama)
      );
      if (!menu('Absensi Karyawan')) throw new Error('menu Absensi Karyawan tidak ditemukan');
      menu('Absensi Karyawan').click();
      await sampaiUi(() => document.querySelector('.judul-halaman')?.textContent.trim() === 'Absensi Karyawan', 'halaman Absensi Karyawan');
      [...document.querySelectorAll('button')]
        .find((b) => b.innerText.trim() === 'Tambah karyawan')
        .click();
      await sampaiUi(() => document.querySelector('input[placeholder="Nama karyawan"]'), 'form tambah karyawan');
      setNilai(labelKontrol('Nama karyawan 1', 'input'), 'Uji Payroll Smoke');
      tombol('Tambah Baris').click();
      await sampaiUi(() => labelKontrol('Nama karyawan 2', 'input'), 'baris kedua karyawan');
      setNilai(labelKontrol('Nama karyawan 2', 'input'), 'Uji Payroll Batch');
      setNilai(labelKontrol('Gaji bulanan (Rp)', 'input'), '120000');
      setNilai(labelKontrol('Hari kerja per bulan', 'input'), '2');
      setNilai(labelKontrol('Tarif lembur per jam (Rp)', 'input'), '20000');
      tombol('Tambah 2 karyawan').click();
      await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim())
          .some((teks) => teks.includes('2 karyawan ditambahkan'))
          && [...document.querySelectorAll('button')]
            .some((b) => b.getAttribute('aria-label') === 'Lihat detail Uji Payroll Batch'),
        'tambah karyawan bulanan sekaligus',
      );
      const tombolUbahBatch = [...document.querySelectorAll('button')]
        .find((b) => b.getAttribute('aria-label') === 'Lihat detail Uji Payroll Batch');
      if (!tombolUbahBatch) throw new Error('tombol lihat karyawan batch tidak ditemukan');
      tombolUbahBatch.click();
      await sampaiUi(
        () => [...document.querySelectorAll('h3')].some((h) => h.innerText.trim() === 'Uji Payroll Batch')
          && adaTombol('Ubah'),
        'detail karyawan batch',
      );
      tombol('Ubah').click();
      await sampaiUi(() => labelKontrol('Gaji bulanan (Rp)', 'input'), 'form ubah karyawan batch');
      setNilai(labelKontrol('Gaji bulanan (Rp)', 'input'), '150000');
      setNilai(labelKontrol('Hari kerja per bulan', 'input'), '3');
      setNilai(labelKontrol('Tarif lembur per jam (Rp)', 'input'), '15000');
      tombol('Simpan perubahan').click();
      await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim())
          .some((teks) => teks.includes('Data Uji Payroll Batch tersimpan')),
        'simpan rincian karyawan satu per satu',
      );
      [...document.querySelectorAll('button')]
        .find((b) => b.innerText.trim() === 'Tambah karyawan')
        .click();
      await sampaiUi(() => document.querySelector('input[placeholder="Nama karyawan"]'), 'form karyawan baru lagi');
      setNilai(labelKontrol('Nama karyawan 1', 'input'), 'Uji Borongan Smoke');
      setNilai(labelKontrol('Cara dibayar', 'select'), 'borongan');
      if (labelKontrol('Gaji bulanan (Rp)', 'input')) throw new Error('form Borongan masih meminta gaji bulanan');
      tombol('Tambah 1 karyawan').click();
      await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim())
          .some((teks) => teks.includes('1 karyawan ditambahkan'))
          && [...document.querySelectorAll('button')]
            .some((b) => b.getAttribute('aria-label') === 'Lihat detail Uji Borongan Smoke'),
        'tambah karyawan Borongan tanpa absensi bulanan',
      );

      const tanggal = labelKontrol('Tanggal absensi', 'input');
      if (!tanggal) throw new Error('tanggal absensi tidak ditemukan');
      const tanggalHariIni = tanggal.value;
      const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const kemarin = new Date(tanggalHariIni + 'T00:00:00');
      kemarin.setDate(kemarin.getDate() - 1);

      const barisAbsensi = (nama) => [...document.querySelectorAll('.absensi-baris')]
        .find((b) => b.querySelector('.absensi-nama')?.innerText.trim() === nama);
      const cekMasuk = (nama) => document.querySelector('input[aria-label="Masuk ' + nama + '"]');
      const statusSelect = (nama) => {
        const baris = [...document.querySelectorAll('.absensi-baris')]
          .find((b) => b.querySelector('.absensi-nama')?.innerText.trim() === nama);
        return (baris && (baris.querySelector('select[aria-label="Status ' + nama + '"]')
          || [...baris.querySelectorAll('select')].find((sel) => sel.getAttribute('aria-label')?.startsWith('Status ')))) || null;
      };
      const jamLemburInput = (nama) => document.querySelector('input[aria-label="Jam lembur ' + nama + '"]');
      const keteranganInput = (nama) => document.querySelector('input[aria-label="Keterangan ' + nama + '"]');

      const muatTanggal = async (nilai, siap, label) => {
        setNilai(tanggal, nilai);
        await sampaiUi(
          () => tanggal.value === nilai && siap(),
          label,
        );
      };

      tombol('Simpan absensi').click();
      const validasi = await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim())
          .find((teks) => teks.includes('Centang karyawan yang masuk')) || null,
        'validasi status absensi',
      );

      const cariAbsensi = labelKontrol('Cari karyawan (absensi)', 'input');
      setNilai(cariAbsensi, 'Uji Payroll Smoke');
      await sampaiUi(() => {
        const rows = [...document.querySelectorAll('.absensi-baris')];
        return rows.length === 1 && rows[0].querySelector('.absensi-nama')?.innerText.trim() === 'Uji Payroll Smoke';
      }, 'filter pencarian absensi');
      setNilai(cariAbsensi, '');
      await sampaiUi(() => [...document.querySelectorAll('.absensi-baris')].length >= 2, 'bersihkan pencarian absensi');
      const ikonCariAbsensi = cariAbsensi.parentElement.querySelector('svg');
      const paddingCariAbsensi = parseFloat(getComputedStyle(cariAbsensi).paddingLeft);
      const jarakIkonCariAbsensi = ikonCariAbsensi.getBoundingClientRect().right - cariAbsensi.getBoundingClientRect().left;
      const ikonPunyaRuang = paddingCariAbsensi >= jarakIkonCariAbsensi + 4;

      const cekSmoke = cekMasuk('Uji Payroll Smoke');
      cekSmoke.click();
      await sampaiUi(() => cekSmoke.checked, 'centang masuk smoke');
      setNilai(jamLemburInput('Uji Payroll Smoke'), '1.5');

      const cekBatch = cekMasuk('Uji Payroll Batch');
      cekBatch.click();
      await sampaiUi(() => cekBatch.checked, 'centang masuk batch');
      setNilai(jamLemburInput('Uji Payroll Batch'), '2');
      cekBatch.click();
      await sampaiUi(() => !cekBatch.checked, 'hapus batch dari hadir');
      const lemburUntukYangTidakMasuk = jamLemburInput('Uji Payroll Batch');
      const lemburTersembunyi = !lemburUntukYangTidakMasuk || lemburUntukYangTidakMasuk.disabled;

      const selBatch = statusSelect('Uji Payroll Batch');
      setNilai(selBatch, 'izin_dibayar');
      await sampaiUi(() => keteranganInput('Uji Payroll Batch'), 'input keterangan batch');
      setNilai(keteranganInput('Uji Payroll Batch'), 'Izin');
      tombol('Simpan absensi').click();
      await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim())
          .find((teks) => teks.includes('catatan absensi tersimpan')) || null,
        'simpan absensi hari ini',
      );
      const absensiHariIni = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}').absensi_karyawan || [];
      const batchTidakMasuk = absensiHariIni.find((item) =>
        item.nama === 'Uji Payroll Batch' && item.tanggal === tanggalHariIni
      );

      await muatTanggal(
        tanggalHariIni,
        () => {
          const cek = cekMasuk('Uji Payroll Smoke');
          return Boolean(cek && cek.checked && jamLemburInput('Uji Payroll Smoke')?.value === '1.5');
        },
        'muat ulang absensi hari ini',
      );

      await muatTanggal(
        iso(kemarin),
        () => {
          const rows = [...document.querySelectorAll('.absensi-baris')];
          return rows.length >= 3 && rows.some((b) => b.querySelector('.absensi-nama')?.innerText.trim() === 'Uji Payroll Smoke');
        },
        'muat absensi hari sebelumnya',
      );
      await sampaiUi(() => statusSelect('Uji Payroll Smoke'), 'status select smoke kemarin');
      const cekSmokeKemarin = cekMasuk('Uji Payroll Smoke');
      if (cekSmokeKemarin && cekSmokeKemarin.checked) cekSmokeKemarin.click();
      if (cekSmokeKemarin && cekSmokeKemarin.checked) {
        await sampaiUi(() => !cekSmokeKemarin.checked, 'kosongkan smoke kemarin');
      }
      const selSmokeKemarin = statusSelect('Uji Payroll Smoke');
      if (!selSmokeKemarin) throw new Error('statusSelect null: ' + JSON.stringify([...document.querySelectorAll('.absensi-baris')].map((b) => ({ nama: b.querySelector('.absensi-nama')?.innerText.trim(), selects: [...b.querySelectorAll('select')].map((x) => x.getAttribute('aria-label')) }))));
      setNilai(selSmokeKemarin, 'tanpa_upah');
      await sampaiUi(() => keteranganInput('Uji Payroll Smoke'), 'keterangan smoke kemarin');
      setNilai(keteranganInput('Uji Payroll Smoke'), 'Tidak masuk');
      tombol('Simpan absensi').click();
      await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim())
          .find((teks) => teks.includes('catatan absensi tersimpan')) || null,
        'simpan absensi kemarin',
      );

      await muatTanggal(
        iso(kemarin),
        () => {
          const sel = statusSelect('Uji Payroll Smoke');
          const ket = keteranganInput('Uji Payroll Smoke');
          return Boolean(sel && sel.value === 'tanpa_upah' && ket && ket.value === 'Tidak masuk');
        },
        'muat ulang absensi kemarin',
      );

      await muatTanggal(
        tanggalHariIni,
        () => {
          const cek = cekMasuk('Uji Payroll Smoke');
          return Boolean(cek && cek.checked && jamLemburInput('Uji Payroll Smoke')?.value === '1.5');
        },
        'pulihkan absensi hari ini',
      );

      const rekapSection = [...document.querySelectorAll('h2.bagian-judul')]
        .some((h) => h.innerText.trim() === 'Rekap absensi');
      const rekapMulai = [...document.querySelectorAll('label .label')]
        .find((l) => l.innerText.trim() === 'Dari tanggal')?.parentElement?.querySelector('input[type="date"]');
      const rekapSelesai = [...document.querySelectorAll('label .label')]
        .find((l) => l.innerText.trim() === 'Sampai tanggal')?.parentElement?.querySelector('input[type="date"]');
      const rekapOk = rekapSection && Boolean(rekapMulai?.value) && Boolean(rekapSelesai?.value);

      menu('Biaya Operasional').click();
      await sampaiUi(() => document.querySelector('.judul-halaman')?.textContent.trim() === 'Biaya Operasional', 'halaman Biaya Operasional');
      setNilai(labelKontrol('Periode gaji, mulai', 'input'), iso(kemarin));
      setNilai(labelKontrol('Periode gaji, sampai', 'input'), tanggalHariIni);
      const pilihKaryawan = await sampaiUi(
        () => labelKontrol('Cari karyawan bulanan', 'input'),
        'pilihan karyawan untuk gaji',
      );
      setNilai(pilihKaryawan, 'Uji Payroll Smoke');
      await sampaiUi(
        () => [...document.querySelectorAll('p.angka')].some((p) => p.innerText.includes('Total gaji 1 karyawan:') && !p.innerText.includes('Lengkapi data')),
        'hitung gaji dari absensi',
      );
      tombol('Simpan gaji (1)').click();
      const pesanGaji = await sampaiUi(
        () => [...document.querySelectorAll('[role="status"]')].map((e) => e.innerText.trim()).find((teks) => teks.includes('1 gaji karyawan tersimpan')) || null,
        'simpan gaji dari absensi',
      );
      const biaya = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}').biaya_operasional || [];
      const gaji = biaya.filter((baris) => baris.jenis === 'gaji_karyawan' && baris.keterangan === 'Uji Payroll Smoke');
      const inputGaji = labelKontrol('Cari karyawan bulanan', 'input');
      setNilai(inputGaji, 'Uji Payroll Smoke');
      await sampaiUi(
        () => [...document.querySelectorAll('output')].some((output) => output.innerText.includes('Rp.90.000')),
        'hitung ulang gaji untuk percobaan duplikat',
      );
      tombol('Simpan gaji (1)').click();
      const pesanDuplikat = await sampaiUi(
        () => document.body.innerText.includes('sudah tercatat') ? true : null,
        'tolak pencatatan gaji duplikat',
      );
      const biayaSetelahUlang = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}').biaya_operasional || [];
      const gajiSetelahUlang = biayaSetelahUlang.filter(
        (baris) => baris.jenis === 'gaji_karyawan' && baris.keterangan === 'Uji Payroll Smoke',
      );
      return {
        ok: gaji.length === 1 && Number(gaji[0].nilai) === 90000
          && Number(gaji[0].jam_lembur) === 1.5
          && Number(gaji[0].nominal_lembur) === 30000
          && gaji[0].rincian_lembur?.length === 1
          && ikonPunyaRuang
          && lemburTersembunyi
          && Number(batchTidakMasuk?.jam_lembur) === 0
          && Number(batchTidakMasuk?.nominal_lembur) === 0
          && gajiSetelahUlang.length === 1
          && pesanDuplikat
          && rekapOk,
        ikonPunyaRuang,
        lemburTersembunyiUntukYangTidakMasuk: lemburTersembunyi,
        jamLemburTidakMasuk: batchTidakMasuk?.jam_lembur ?? null,
        nominalLemburTidakMasuk: batchTidakMasuk?.nominal_lembur ?? null,
        validasi: validasi.includes('Centang karyawan yang masuk'),
        gajiTersimpan: pesanGaji.includes('tersimpan'),
        jumlahGaji: gaji.length,
        nilaiGaji: gaji[0]?.nilai ?? null,
        jamLembur: gaji[0]?.jam_lembur ?? null,
        nominalLembur: gaji[0]?.nominal_lembur ?? null,
        jumlahSetelahPercobaanUlang: gajiSetelahUlang.length,
        tanggalHariIni,
        tanggalKemarin: iso(kemarin),
        rekapOk,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_ABSENSI ' + JSON.stringify(absensiUi))
    if (
      !absensiUi.ok ||
      !absensiUi.validasi ||
      !absensiUi.gajiTersimpan ||
      absensiUi.jumlahGaji !== 1 ||
      Number(absensiUi.nilaiGaji) !== 90000 ||
      Number(absensiUi.jamLembur) !== 1.5 ||
      Number(absensiUi.nominalLembur) !== 30000 ||
      !absensiUi.ikonPunyaRuang ||
      !absensiUi.lemburTersembunyiUntukYangTidakMasuk ||
      Number(absensiUi.jamLemburTidakMasuk) !== 0 ||
      Number(absensiUi.nominalLemburTidakMasuk) !== 0 ||
      absensiUi.jumlahSetelahPercobaanUlang !== 1
    )
      throw new Error('alur input absensi gagal: ' + JSON.stringify(absensiUi))

    const tutorialUi = await jendela.webContents.executeJavaScript(`(async () => {
      const sampaiUi = async (fn, label) => {
        const batas = Date.now() + 15000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await new Promise((r) => setTimeout(r, 100));
        }
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      };
      const menu = (nama) => [...document.querySelectorAll('aside nav button')].find((b) =>
        b.innerText.replace(/\\s+/g, ' ').trim().startsWith(nama)
      );
      menu('Tutorial').click();
      await sampaiUi(() => document.querySelectorAll('details').length > 0, 'poin tutorial');
      const jumlahPoin = document.querySelectorAll('details').length;
      let tautanDiuji = 0;
      for (let i = 0; i < jumlahPoin; i += 1) {
        const detail = [...document.querySelectorAll('details')][i];
        const ringkasan = detail && detail.querySelector('summary');
        if (!ringkasan) throw new Error('ringkasan poin ' + (i + 1) + ' tidak ada');
        ringkasan.click();
        if (!detail.open) throw new Error('poin ' + (i + 1) + ' tidak bisa dibuka');
        ringkasan.click();
        if (detail.open) throw new Error('poin ' + (i + 1) + ' tidak bisa ditutup');
        ringkasan.click();
        const aksi = detail.querySelector('button');
        if (!aksi) continue;
        const tujuan = aksi.innerText.replace(/^Buka\\s*/, '').trim();
        aksi.click();
        const halaman = await sampaiUi(() => {
          const judul = document.querySelector('.judul-halaman');
          return judul && judul.textContent.trim() === tujuan ? judul.textContent.trim() : null;
        }, 'tujuan tutorial ' + tujuan);
        if (halaman !== tujuan) throw new Error('tujuan tutorial salah: ' + halaman + ' bukan ' + tujuan);
        tautanDiuji += 1;
        if (i < jumlahPoin - 1) {
          menu('Tutorial').click();
          await sampaiUi(() => document.querySelectorAll('details').length === jumlahPoin, 'tutorial kembali');
        }
      }
      return { ok: true, poin: jumlahPoin, tautanDiuji };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_TUTORIAL ' + JSON.stringify(tutorialUi))
    if (!tutorialUi.ok || tutorialUi.poin < 1 || tutorialUi.tautanDiuji < Math.min(20, tutorialUi.poin))
      throw new Error('tutorial tidak lolos click-through: ' + JSON.stringify(tutorialUi))

    const refreshUi = await jendela.webContents.executeJavaScript(`(async () => {
      const sampaiUi = async (fn, label) => {
        const batas = Date.now() + 15000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await new Promise((r) => setTimeout(r, 100));
        }
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      };
      const tombol = (nama) => [...document.querySelectorAll('button')].find((b) =>
        b.innerText.replace(/\\s+/g, ' ').trim().startsWith(nama)
      );
      tombol('Data Rejeck Bahan').click();
      const alasan = await sampaiUi(
        () => document.querySelector('input[aria-label="Alasan rejeck"]'),
        'form rejeck',
      );
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(alasan, 'isian smoke belum disimpan');
      alasan.dispatchEvent(new Event('input', { bubbles: true }));
      alasan.dispatchEvent(new Event('change', { bubbles: true }));
      const konfirmasiAsli = window.confirm;
      let peringatan = '';
      window.confirm = (teks) => { peringatan = teks; return false; };
      try {
        tombol('Muat ulang').click();
      } finally {
        window.confirm = konfirmasiAsli;
      }
      const tetap = await sampaiUi(
        () => document.querySelector('input[aria-label="Alasan rejeck"]')?.value === 'isian smoke belum disimpan' ? true : null,
        'isian bertahan setelah batal',
      );
      tombol('Daftar Bahan').click();
      return { ok: true, tetap, peringatan };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REFRESH ' + JSON.stringify(refreshUi))
    if (
      !refreshUi.ok ||
      !refreshUi.tetap ||
      !refreshUi.peringatan.toLowerCase().includes('isian yang belum disimpan akan hilang')
    )
      throw new Error('konfirmasi muat ulang tidak melindungi isian: ' + JSON.stringify(refreshUi))

    const jembatan = await jendela.webContents.executeJavaScript(`Promise.all([
      window.namuFoto.status().then(() => 'foto terbuka').catch((e) => String((e && e.message) || e)),
      window.namuCadangan.status().then(() => 'cadangan terbuka').catch((e) => String((e && e.message) || e)),
      window.namuDrive.status().then(() => 'drive terbuka').catch((e) => String((e && e.message) || e)),
    ])`)
    console.log('SMOKE_DEMO_JEMBATAN ' + JSON.stringify(jembatan))
    if (!jembatan.every((x) => x.includes('dimatikan'))) throw new Error('jembatan Drive/cadangan masih terbuka')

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
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      }
      const setNilai = (el, nilai) => {
        if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLSelectElement)) {
          throw new Error('kolom untuk nilai "' + nilai + '" tidak ditemukan atau sudah diganti halaman');
        }
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const tombol = (label) => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(label));
      const isian = (nama) => document.querySelector('input[aria-label="' + nama + '"], select[aria-label="' + nama + '"]');
      const pilih = (nama) => document.querySelector('select[aria-label="' + nama + '"]');
      const barisBahan = () => [...document.querySelectorAll('tbody tr:not(.baris-lapisan)')];
      const bersih = (el) => el.innerText.replace(/\\s+/g, ' ').trim();
      const bacaStok = (td) => {
        const p = [...td.querySelectorAll('p')];
        return {
          jumlah: p.length ? bersih(p[0]) : bersih(td),
          peringatan: p.slice(1).map(bersih).join(' '),
        };
      };
      const kandidatBahan = (kata) =>
        [...document.querySelectorAll('button[aria-label^="Pilih bahan "]')].filter((x) => bersih(x).includes(kata));
      async function pilihBahan(kata) {
        setNilai(isian('Bahan yang rejeck'), kata);
        const b = await sampai(() => kandidatBahan(kata)[0], 10000, 'kandidat bahan ' + kata);
        b.click();
        return sampai(() => (isian('Bahan yang rejeck').value.includes(kata) ? true : null), 10000, 'bahan ' + kata + ' terpilih');
      }
      const tabelIsi = (kata) => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes(kata));
        if (!t) return [];
        return [...t.querySelectorAll('tbody tr')].map((tr) =>
          [...tr.children]
            .map((td) => {
              const o = td.querySelector('select');
              if (o) return o.options[o.selectedIndex].text.trim();
              const i = td.querySelector('input');
              if (i && i.type === 'checkbox') return i.checked ? 'centang' : '';
              if (i && i.value) return i.value;
              return bersih(td);
            })
            .join(' | '),
        );
      };
    `

    const isi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      await sampai(() => isian('Kode barang'), 20000, 'form bahan');
      const kategori = pilih('Kategori bahan');
      const nilaiOpsi = [...kategori.options].map((o) => o.value);
      const labelOpsi = [...kategori.options].map((o) => o.textContent.trim());

      // Kotak penggunaan harus mulai kosong; operator memilih sendiri lokasi pakai bahan.
      const kotakPakai = () =>
        ['Proses Barang 1', 'Proses Barang 2', 'Proses Barang 3', 'Template Packing'].map((label) => {
          const el = isian(label);
          return el ? el.checked : 'tidak ada';
        });
      const penggunaanAwal = kotakPakai();

      // Isian dibuka berurutan: tiap kolom baru bisa dipakai setelah kolom sebelumnya terisi.
      const terbuka = (nama) => {
        const el = isian(nama) || pilih(nama);
        return !!el && !el.disabled;
      };

      setNilai(kategori, 'Kaleng');
      await sampai(() => terbuka('Nama barang'), 8000, 'nama terbuka setelah kategori');
      setNilai(isian('Nama barang'), 'Bahan Smoke');
      await sampai(() => terbuka('Kode barang'), 8000, 'kode terbuka setelah nama');
      setNilai(isian('Kode barang'), 'BHN-SMOKE-01');
      await sampai(() => terbuka('Harga bahan') && terbuka('Proses Barang 1'), 8000, 'harga dan penggunaan terbuka setelah kode');
      setNilai(isian('Harga bahan'), '3.500');
      await sampai(() => terbuka('Kuantitas bahan'), 8000, 'kuantitas terbuka setelah harga');
      setNilai(isian('Kuantitas bahan'), '24');
      await sampai(() => terbuka('Satuan bahan'), 8000, 'satuan terbuka setelah kuantitas');
      setNilai(pilih('Satuan bahan'), 'Lembar');
      await sampai(() => terbuka('Cara pakai bahan'), 8000, 'cara pakai terbuka setelah satuan');
      // Bahan uji ini dipakai sebagai calon komposisi Proses Barang 1, jadi lokasi itu
      // dicentang dulu seperti operator sungguhan.
      const kotakP1 = isian('Proses Barang 1');
      if (!kotakP1.checked) kotakP1.click();
      await sampai(() => isian('Proses Barang 1').checked, 8000, 'penggunaan Proses Barang 1 tercentang');
      const simpan = await sampai(() => {
        const b = tombol('Simpan');
        return b && !b.disabled ? b : null;
      }, 8000, 'tombol simpan siap');
      simpan.click();
      const baris = await sampai(
        () => barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-01')),
        15000,
        'baris bahan muncul di daftar',
      );
      const kolom = [...baris.children].map(bersih);
      const kategoriTahan = kategori.value;
      const formKosong = isian('Nama barang').value === '' && isian('Kode barang').value === '';
      const penggunaanKosong = kotakPakai().every((x) => x === false);

      // Tambah kategori lewat pilihan paling atas: ganda dulu, lalu nama baru.
      setNilai(kategori, '+tambah');
      const panel = await sampai(
        () => document.querySelector('input[aria-label="Nama kategori baru"]'),
        8000,
        'panel tambah kategori muncul',
      );
      const kotak = panel.closest('.kaca-dalam').getBoundingClientRect();
      setNilai(panel, 'kaleng');
      tombol('Simpan kategori').click();
      const gandaKategori = await sampai(
        () => (teks().includes('Kategori “kaleng” sudah ada') ? true : null),
        8000,
        'kategori kembar beda huruf besar ditolak',
      );
      const barisSebelumGanda = barisBahan().length;
      setNilai(panel, 'Smoke');
      tombol('Simpan kategori').click();
      const masukDropdown = await sampai(
        () => ([...pilih('Kategori bahan').options].some((o) => o.value === 'Smoke') ? true : null),
        10000,
        'kategori baru masuk dropdown',
      );
      const langsungTerpilih = await sampai(() => (pilih('Kategori bahan').value === 'Smoke' ? true : null), 8000, 'kategori baru terpilih');
      const panelTutup = await sampai(
        () => (document.querySelector('input[aria-label="Nama kategori baru"]') ? null : true),
        8000,
        'panel tambah kategori tertutup lagi',
      );

      const isiTunggu = async (nama, nilai) => {
        const kolom = await sampai(() => isian(nama), 8000, 'kolom ' + nama + ' siap');
        setNilai(kolom, nilai);
      };
      await isiTunggu('Nama barang', 'Bahan Smoke Dua');
      await isiTunggu('Kode barang', 'BHN-SMOKE-02');
      await sampai(() => isian('Harga bahan') && !isian('Harga bahan').disabled, 8000, 'harga bahan kedua terbuka');
      await isiTunggu('Harga bahan', '1.000');
      await isiTunggu('Kuantitas bahan', '5');
      tombol('Simpan').click();
      await sampai(() => (barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02')) ? true : null), 15000, 'bahan kedua masuk daftar');

      return {
        ok: true,
        nilaiOpsi,
        labelOpsi,
        kolom,
        kategoriTahan,
        formKosong,
        penggunaanAwal,
        penggunaanKosong,
        jumlahBaris: barisBahan().length,
        palingAtas: barisBahan()[0].innerText.includes('BHN-SMOKE-01'),
        pesanSimpan: teks().includes('masuk daftar bahan'),
        gandaKategori: Boolean(gandaKategori),
        barisSebelumGanda,
        masukDropdown: Boolean(masukDropdown),
        langsungTerpilih: Boolean(langsungTerpilih),
        panelTutup: Boolean(panelTutup),
        kategoriAkhir: pilih('Kategori bahan').value,
        keluarLayar: kotak.right > innerWidth + 1 || kotak.bottom > innerHeight + 1,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), jejak: String((e && e.stack) || '').split('\\n').slice(0, 3).join(' | '), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_ISI ' + JSON.stringify(isi))
    if (!isi.ok) throw new Error('uji isi bahan demo gagal: ' + isi.pesan + ' ' + (isi.potongan || ''))
    if (isi.nilaiOpsi[0] !== '+tambah' || isi.labelOpsi[0] !== '+ Tambah kategori') {
      throw new Error('pilihan tambah kategori bukan di paling atas: ' + isi.labelOpsi.join(' / '))
    }
    if (isi.nilaiOpsi.slice(1).join(',') !== 'Bahan Baku,Cat,Cetak,Kaleng,Kayu') {
      throw new Error('isi dropdown kategori salah: ' + JSON.stringify(isi.nilaiOpsi))
    }
    const barisText = isi.kolom.join(' | ')
    if (!/Kaleng/.test(barisText) || !/BHN-SMOKE-01/.test(barisText)) throw new Error('kolom bahan tidak lengkap: ' + barisText)
    if (!/3\.500/.test(barisText)) throw new Error('harga 3.500 tidak terbaca sebagai rupiah: ' + barisText)
    if (!/Bahan Smoke/.test(barisText) || !/\| 24 \|/.test(barisText)) throw new Error('nama atau kuantitas salah tampil: ' + barisText)
    if (!/\| Lembar \|/.test(barisText)) throw new Error('satuan bahan tidak tampil di daftar: ' + barisText)
    if (isi.kategoriTahan !== '+tambah' || !isi.formKosong)
      throw new Error('setelah simpan form tidak kembali seperti awal: ' + JSON.stringify(isi))
    if (isi.penggunaanAwal.some((x) => x !== false))
      throw new Error('kotak penggunaan bahan tercentang sejak awal: ' + JSON.stringify(isi.penggunaanAwal))
    if (!isi.penggunaanKosong)
      throw new Error('kotak penggunaan tidak kosong lagi setelah bahan disimpan')
    if (isi.jumlahBaris !== 20) throw new Error('jumlah baris daftar bahan salah: ' + isi.jumlahBaris)
    if (!isi.palingAtas) throw new Error('urutan abjad salah: Bahan Smoke bukan baris pertama')
    if (!isi.pesanSimpan) throw new Error('pesan tersimpan tidak muncul')
    if (!isi.gandaKategori) throw new Error('kategori kembar beda huruf besar diterima')
    if (isi.barisSebelumGanda !== 19) throw new Error('kategori ganda ikut menambah bahan: ' + isi.barisSebelumGanda)
    if (!isi.masukDropdown) throw new Error('kategori baru tidak masuk dropdown')
    if (!isi.langsungTerpilih) throw new Error('kategori baru tidak otomatis terpilih: ' + isi.kategoriAkhir)
    if (isi.kategoriAkhir !== '+tambah') throw new Error('kategori masih terisi setelah bahan kedua disimpan: ' + isi.kategoriAkhir)
    if (!isi.panelTutup) throw new Error('panel tambah kategori tidak tertutup setelah disimpan')
    if (isi.keluarLayar) throw new Error('panel tambah kategori keluar dari layar')

    const kurang = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      setNilai(pilih('Kategori bahan'), 'Kaleng');
      setNilai(isian('Nama barang'), 'Bahan Smoke Tiga');
      setNilai(isian('Kode barang'), 'BHN-SMOKE-01');
      tombol('Simpan').click();
      const ganda = await sampai(() => (teks().includes('sudah dipakai bahan lain') ? true : null), 12000, 'kode ganda ditolak');
      setNilai(isian('Nama barang'), '');
      tombol('Simpan').click();
      const kosong = await sampai(() => (teks().includes('Nama barang belum diisi') ? true : null), 8000, 'nama kosong ditolak');
      return { ok: Boolean(ganda && kosong), jumlahBaris: barisBahan().length, adaBarisTiga: barisBahan().some((x) => x.innerText.includes('Bahan Smoke Tiga')) };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_GANDA ' + JSON.stringify(kurang))
    if (!kurang.ok) throw new Error('validasi bahan demo gagal: ' + kurang.pesan)
    if (kurang.jumlahBaris !== 20) throw new Error('kode ganda menambah baris baru: ' + kurang.jumlahBaris)
    if (kurang.adaBarisTiga) throw new Error('bahan dengan kode ganda ikut tersimpan')

    const ubah = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const baris = await sampai(() => barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02')), 12000, 'baris bahan kedua');
      baris.querySelector('button[aria-label^="Ubah"]').click();
      const modeUbah = await sampai(() => (teks().includes('Ubah bahan') && teks().includes('Simpan perubahan') ? true : null), 8000, 'form masuk mode ubah');
      const tersi = {
        kategori: pilih('Kategori bahan').value,
        nama: isian('Nama barang').value,
        kode: isian('Kode barang').value,
        harga: isian('Harga bahan').value,
        kuantitas: isian('Kuantitas bahan').value,
        satuan: pilih('Satuan bahan').value,
      };
      const sorot = document.querySelectorAll('tbody tr.baris-ubah').length;
      // Harga dan stok boleh dikoreksi dari form ubah; harga yang diketik berlaku untuk
      // lapisan yang paling tua karena itulah yang dipakai lebih dulu.
      const bisaDiubah = {
        harga: !isian('Harga bahan').matches(':disabled'),
        kuantitas: !isian('Kuantitas bahan').matches(':disabled'),
        petunjuk: teks().includes('Berlaku untuk stok paling lama'),
      };

      setNilai(isian('Kode barang'), 'BHN-SMOKE-01');
      tombol('Simpan perubahan').click();
      const ganda = await sampai(() => (teks().includes('sudah dipakai bahan lain') ? true : null), 8000, 'kode kembar saat ubah ditolak');
      const barisSaatGanda = barisBahan().length;

      setNilai(isian('Kode barang'), 'BHN-SMOKE-02');
      setNilai(isian('Nama barang'), 'Bahan Smoke Dua Baru');
      setNilai(pilih('Satuan bahan'), 'Roll');
      tombol('Simpan perubahan').click();
      const diperbarui = await sampai(() => (teks().includes('sudah diperbarui') ? true : null), 12000, 'pesan sudah diperbarui');
      const barisBaru = await sampai(
        () => barisBahan().find((x) => x.innerText.includes('Bahan Smoke Dua Baru')),
        12000,
        'hasil ubah muncul di daftar',
      );
      const kolomBaru = bersih(barisBaru);
      const kolomUbah = [...barisBaru.children].map(bersih);
      const balikTambah = !teks().includes('Simpan perubahan') && teks().includes('Tambah bahan');
      const sisaLama = barisBahan().some((x) => x.innerText.includes('Bahan Smoke Dua') && !x.innerText.includes('Dua Baru'));

      // Cara pakai kemasan: kolom takaran muncul, takaran kosong ditolak, angka tersimpan di daftar.
      const barisDua = barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02'));
      barisDua.querySelector('button[aria-label^="Ubah"]').click();
      await sampai(() => (isian('Nama barang').value === 'Bahan Smoke Dua Baru' ? true : null), 8000, 'form ubah siap untuk cara pakai');
      setNilai(pilih('Cara pakai bahan'), 'kemasan');
      const takaranMuncul = await sampai(() => (isian('Produk per kemasan') ? true : null), 8000, 'kolom takaran muncul');
      tombol('Simpan perubahan').click();
      const takaranKosong = await sampai(
        () => (teks().includes('Tulis dulu 1 kemasan bahan ini cukup untuk berapa produk') ? true : null),
        8000,
        'kemasan tanpa takaran ditolak',
      );
      const barisSaatTakaranKosong = barisBahan().length;
      setNilai(isian('Produk per kemasan'), '40');
      tombol('Simpan perubahan').click();
      const caraTersimpan = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02'));
        return b && bersih(b).includes('1 Roll untuk 40 produk') ? bersih(b) : null;
      }, 12000, 'takaran bahan tampil di daftar');

      // Batal tidak boleh mengubah apa pun.
      const barisSatu = barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-01'));
      barisSatu.querySelector('button[aria-label^="Ubah"]').click();
      await sampai(() => (isian('Nama barang').value === 'Bahan Smoke' ? true : null), 8000, 'form terisi saat ubah');
      tombol('Batal').click();
      const batalBersih = await sampai(
        () => (isian('Nama barang').value === '' && !teks().includes('Simpan perubahan') ? true : null),
        8000,
        'batal mengembalikan form tambah',
      );
      // Harga dan stok sekarang bisa dikoreksi lewat form ubah. Harga yang diketik pindah ke
      // lapisan paling tua; stok yang dikurangi memotong lapisan itu juga, jadi belum ada
      // lapisan kedua yang perlu ditampilkan.
      const barisHarga = barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02'));
      barisHarga.querySelector('button[aria-label^="Ubah"]').click();
      await sampai(
        () => (isian('Nama barang').value === 'Bahan Smoke Dua Baru' ? true : null),
        8000,
        'form ubah siap untuk harga',
      );
      setNilai(isian('Harga bahan'), '1.500');
      setNilai(isian('Kuantitas bahan'), '4');
      setNilai(isian('Stok minimum bahan'), '4');
      tombol('Simpan perubahan').click();
      let barisHargaTerakhir = 'tidak ada baris';
      const hargaStok = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02'));
        if (!b) return null;
        barisHargaTerakhir = bersih(b);
        const k = [...b.children].map(bersih);
        const stok = bacaStok(b.children[5]);
        return k[4] === 'Rp.1.500' && stok.jumlah === '4' && stok.peringatan.includes('Stok kurang, minimum 4')
          ? { harga: k[4], kuantitas: stok.jumlah, peringatan: stok.peringatan }
          : null;
      }, 12000, 'harga, stok, dan peringatan minimum bahan tampil').catch(() => null);
      if (!hargaStok) throw new Error('harga atau stok hasil ubah tidak sesuai: ' + barisHargaTerakhir);
      const lapisanGanda = document.querySelectorAll('tr.baris-lapisan').length;
      return {
        ok: true,
        modeUbah: Boolean(modeUbah),
        tersi,
        bisaDiubah,
        hargaStok,
        lapisanGanda,
        sorot,
        ganda: Boolean(ganda),
        barisSaatGanda,
        diperbarui: Boolean(diperbarui),
        kolomBaru,
        kolomUbah,
        balikTambah: Boolean(balikTambah),
        sisaLama,
        takaranMuncul: Boolean(takaranMuncul),
        takaranKosong: Boolean(takaranKosong),
        barisSaatTakaranKosong,
        caraTersimpan,
        batalBersih: Boolean(batalBersih),
        jumlahBaris: barisBahan().length,
        tombolUbah: document.querySelectorAll('button[aria-label^="Ubah"]').length,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_UBAH ' + JSON.stringify(ubah))
    if (!ubah.ok) throw new Error('ubah bahan demo gagal: ' + ubah.pesan + ' ' + (ubah.potongan || ''))
    if (!ubah.modeUbah) throw new Error('tombol Ubah tidak membuka form dalam mode ubah')
    if (
      ubah.tersi.nama !== 'Bahan Smoke Dua' ||
      ubah.tersi.kode !== 'BHN-SMOKE-02' ||
      ubah.tersi.kategori !== 'Smoke' ||
      ubah.tersi.harga !== 'Rp.1.000' ||
      ubah.tersi.kuantitas !== '5' || ubah.tersi.satuan !== ''
    ) {
      throw new Error('form ubah tidak terisi persis seperti barisnya: ' + JSON.stringify(ubah.tersi))
    }
    if (ubah.sorot !== 1) throw new Error('baris yang sedang diubah tidak disorot: ' + ubah.sorot)
    if (!ubah.ganda) throw new Error('kode kembar saat ubah diterima')
    if (ubah.barisSaatGanda !== 20) throw new Error('kode kembar saat ubah mengubah jumlah baris: ' + ubah.barisSaatGanda)
    if (!ubah.bisaDiubah.harga || !ubah.bisaDiubah.kuantitas || !ubah.bisaDiubah.petunjuk)
      throw new Error('harga/kuantitas tidak bisa diketik saat mengubah bahan: ' + JSON.stringify(ubah.bisaDiubah))
    if (!ubah.hargaStok || !ubah.hargaStok.peringatan.includes('Stok kurang, minimum 4'))
      throw new Error('harga, stok, atau peringatan minimum bahan hasil ubah salah: ' + JSON.stringify(ubah.hargaStok))
    if (ubah.lapisanGanda !== 0) throw new Error('baris lapisan muncul padahal baru satu harga: ' + ubah.lapisanGanda)
    if (!ubah.diperbarui) throw new Error('pesan sudah diperbarui tidak muncul')
    if (!/BHN-SMOKE-02/.test(ubah.kolomBaru) || !/Roll/.test(ubah.kolomBaru)) {
      throw new Error('hasil ubah tidak tersimpan: ' + ubah.kolomBaru)
    }
    if (ubah.kolomUbah[4] !== 'Rp.1.000' || ubah.kolomUbah[5] !== '5') {
      throw new Error('harga atau stok ikut berubah saat nama diubah: ' + JSON.stringify(ubah.kolomUbah))
    }
    if (!ubah.balikTambah || ubah.sisaLama) throw new Error('selesai ubah tidak kembali ke mode tambah: ' + JSON.stringify(ubah))
    if (!ubah.takaranMuncul) throw new Error('kolom takaran tidak muncul saat cara pakai diubah ke kemasan')
    if (!ubah.takaranKosong) throw new Error('bahan kemasan tanpa takaran bisa disimpan')
    if (ubah.barisSaatTakaranKosong !== 20) throw new Error('takaran yang ditolak mengubah daftar: ' + ubah.barisSaatTakaranKosong)
    if (!ubah.caraTersimpan) throw new Error('takaran bahan kemasan tidak tampil di daftar: ' + ubah.caraTersimpan)
    if (!ubah.batalBersih) throw new Error('tombol Batal tidak mengosongkan form')
    if (ubah.jumlahBaris !== 20) throw new Error('jumlah baris setelah ubah salah: ' + ubah.jumlahBaris)
    if (ubah.tombolUbah !== 20) throw new Error('tombol Ubah tidak ada di setiap baris: ' + ubah.tombolUbah)

    const muatTahan = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatTahan, tunggu(20000)])
    const tahan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const ada = await sampai(() => (document.body.innerText.includes('Bahan Smoke Dua Baru') ? true : null), 20000, 'bahan uji tetap ada setelah muat ulang');
      await sampai(() => (barisBahan().length === 20 ? true : null), 8000, 'daftar bahan lengkap');
      const kategoriBaruTahan = await sampai(
        () => ([...pilih('Kategori bahan').options].some((o) => o.value === 'Smoke') ? true : null),
        10000,
        'kategori Smoke tetap ada setelah muat ulang',
      );
      const b = barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02'));
      const stok = b ? bacaStok(b.children[5]) : null;
      const peringatanTahan = stok?.jumlah === '4' && stok.peringatan.includes('Stok kurang, minimum 4');
      return { ok: Boolean(ada && kategoriBaruTahan), jumlahBaris: barisBahan().length, peringatanTahan };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO TAHAN ' + JSON.stringify(tahan))
    if (!tahan.ok) throw new Error('data bahan atau kategori tidak bertahan setelah muat ulang: ' + tahan.pesan)
    if (tahan.jumlahBaris !== 20) throw new Error('jumlah baris setelah muat ulang salah: ' + tahan.jumlahBaris)
    if (!tahan.peringatanTahan) throw new Error('stok minimum bahan tidak bertahan setelah muat ulang')

    await tunggu(700)
    // Jendela tersembunyi tidak menghasilkan bingkai baru, jadi digeser 1 piksel
    // supaya Chromium benar-benar menggambar ulang sebelum difoto.
    await geserBingkai(jendela)
    const gambar = await jendela.webContents.capturePage()
    const png = gambar.toPNG()
    const keluarTerisi = keluar.replace(/\.png$/i, '-terisi.png')
    if (png.length > 1000) fs.writeFileSync(keluarTerisi, png)
    console.log('SMOKE_DEMO_LAYAR_TERISI ' + keluarTerisi + ' ukuran=' + png.length)

    // ---- Produksi: template barang -> catat produksi -> bahan kurang ditolak ----
    const wizardDemo = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const komposisi = () => tabelIsi('Biaya 1 produk');

      tombol('Produksi').click();
      await sampai(() => (isian('Nama template') ? true : null), 20000, 'form template produksi muncul');

      const centangBahan = async (kode, butuh) => {
        const k = await sampai(() => isian('Centang bahan ' + kode), 15000, 'kotak centang ' + kode);
        if (!k.checked) k.click();
        await sampai(() => (isian('Centang bahan ' + kode).checked ? true : null), 15000, kode + ' tersimpan centangnya');
        if (butuh === undefined) return;
        const c = await sampai(() => isian('Butuh 1 produk ' + kode), 15000, 'penghitung ' + kode);
        setNilai(c, butuh);
      };
      const kunci = async (jumlahBaru) => {
        const sebelum = komposisi().length;
        const b = await sampai(() => tombol('Pilih Bahan'), 15000, 'tombol Pilih Bahan muncul');
        b.click();
        await sampai(() => (komposisi().length === sebelum + jumlahBaru ? true : null), 15000, jumlahBaru + ' bahan masuk komposisi');
      };

      setNilai(isian('Nama template'), 'Celengan Smoke');
      setNilai(isian('Catatan template'), 'uji smoke');
      setNilai(pilih('Satuan barang'), 'Buah');

      setNilai(pilih('Kategori bahan template'), 'Kaleng');
      await centangBahan('BHN-KLK-01', '1');
      await centangBahan('BHN-KLK-02', '1');
      await kunci(2);

      setNilai(pilih('Kategori bahan template'), 'Cetak');
      await centangBahan('BHN-CTK-01', '2');
      await kunci(1);

      setNilai(pilih('Kategori bahan template'), 'Bahan Baku');
      await centangBahan('BHN-BBK-01');
      await kunci(1);

      const isiTabel = await sampai(() => (komposisi().length === 4 ? komposisi() : null), 15000, 'komposisi berisi empat bahan');
      const chipTemplate = await sampai(() => {
        const c = chip().find((t) => t.indexOf('HPP 1 produk Rp') === 0);
        return c || null;
      }, 15000, 'chip HPP komposisi muncul');
      const buatAktif = await sampai(() => {
        const b = tombol('Buat Proses Barang 1');
        return b && !b.disabled ? true : null;
      }, 15000, 'tombol Buat Proses Barang 1 aktif');

      return { ok: true, isiTabel, chipTemplate, buatAktif };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_WIZARD ' + JSON.stringify(wizardDemo))
    if (!wizardDemo.ok) throw new Error('wizard template gagal: ' + wizardDemo.pesan + ' ' + (wizardDemo.potongan || ''))
    if (!wizardDemo.buatAktif) throw new Error('tombol Buat Proses Barang 1 masih mati setelah empat bahan')
    if (wizardDemo.isiTabel.length !== 4) throw new Error('komposisi wizard tidak empat baris: ' + wizardDemo.isiTabel.join(' // '))
    if (!/ \| 1 \| — \| Rp.3\.000 \| Rp.3\.000 \| /.test(wizardDemo.isiTabel[0]))
      throw new Error('baris bahan per produk salah: ' + wizardDemo.isiTabel[0])
    if (!/ \| 2 \| — \| Rp.400 \| Rp.800 \| /.test(wizardDemo.isiTabel[2]))
      throw new Error('bahan 2 lembar tidak dihitung dua kali: ' + wizardDemo.isiTabel[2])
    if (!/ \| 1 set untuk 12 produk \| 1 \| Rp.85\.000 \| Rp.7\.083,33 \| /.test(wizardDemo.isiTabel[3]))
      throw new Error('bahan kemasan tidak dihitung dari takarannya: ' + wizardDemo.isiTabel[3])
    if (wizardDemo.chipTemplate !== 'HPP 1 produk Rp.12.083,33')
      throw new Error('HPP 1 produk komposisi salah: ' + wizardDemo.chipTemplate)

    await tunggu(400)
    await geserBingkai(jendela)
    const gambarWizard = await jendela.webContents.capturePage()
    const pngWizard = gambarWizard.toPNG()
    const keluarWizard = keluar.replace(/\.png$/i, '-wizard.png')
    if (pngWizard.length > 1000) fs.writeFileSync(keluarWizard, pngWizard)
    console.log('SMOKE_DEMO_LAYAR_WIZARD ' + keluarWizard + ' ukuran=' + pngWizard.length)

    const produksiDemo = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const alert = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const baca = () => {
        const s = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        const stok = (kode) => {
          const b = (s.bahan || []).find((x) => x.kode === kode) || {};
          return b.kuantitas;
        };
        return {
          template: (s.template || []).map((t) => t.nama),
          templateJual: (s.template || []).map((t) => t.nama + '=' + (t.harga_jual ?? '')),
          templateMinimum: (s.template || []).map((t) => t.nama + '=' + (t.stok_minimum ?? 0)),
          produksi: (s.produksi || []).map((p) => p.template_nama + '/' + p.jumlah + '/' + p.hpp_buah + '/' + p.hpp_total + '/' + p.catatan),
          jual: (s.produksi || []).map((p) => p.template_nama + '=' + (p.harga_jual ?? '')),
          rinci: (s.produksi_bahan || []).map((r) => [r.bahan_nama, r.terpakai, r.biaya, r.urutan].join('~')),
          stok: ['BHN-KLK-01', 'BHN-KLK-02', 'BHN-CTK-01', 'BHN-BBK-01'].map((k) => k + '=' + stok(k)),
        };
      };

      setNilai(isian('Stok minimum template'), '-1');
      tombol('Buat Proses Barang 1').click();
      const minimumTolak = await sampai(
        () => (alert().includes('Stok minimum harus angka dan tidak minus.') ? alert() : null),
        10000,
        'stok minimum minus ditolak',
      );
      setNilai(isian('Stok minimum template'), '5');
      tombol('Buat Proses Barang 1').click();
      const dibuat = await sampai(() => (alert().includes('dibuat dengan 4 bahan') ? alert() : null), 20000, 'template baru dibuat');
      await sampai(() => (isian('Nama template').value === '' && !chip().some((t) => t.indexOf('HPP 1 produk Rp') === 0) ? true : null), 15000, 'wizard dibersihkan');

      tombol('Catat produksi').click();
      await sampai(() => (isian('Jumlah produk') ? true : null), 15000, 'form catat produksi muncul');
      const kotakTpl = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template muncul');
      const opsi = [...kotakTpl.options].find((o) => o.textContent.trim().startsWith('Celengan Smoke'));
      const opsiSemua = [...kotakTpl.options].map((o) => o.textContent.trim());
      setNilai(kotakTpl, opsi.value);
      setNilai(isian('Jumlah produk'), '10');
      setNilai(isian('Catatan produksi'), 'lembur dua orang');
      setNilai(isian('Harga jual 1 pcs'), '-5');
      const jualTolak = await sampai(() => {
        const nilai = isian('Harga jual 1 pcs').value;
        return nilai.includes('-') ? null : { nilai };
      }, 15000, 'harga jual minus dibersihkan saat diketik');
      setNilai(isian('Harga jual 1 pcs'), '15000');
      const chipCatat = await sampai(() => {
        const c = chip();
        return c.some((t) => t.indexOf('Total HPP') === 0) && c.includes('Harga jual 1 pcs Rp.15.000') ? c : null;
      }, 15000, 'pratinjau HPP dan harga jual muncul');
      const simpanCatat = await sampai(() => {
        const b = tombol('Simpan catatan');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol Simpan catatan aktif');
      simpanCatat.click();
      const tercatat = await sampai(() => (alert().includes('barang tercatat') ? alert() : null), 25000, 'produksi tersimpan');
      const bersihForm =
        isian('Jumlah produk').value === '' &&
        isian('Catatan produksi').value === '' &&
        isian('Harga jual 1 pcs').value === '' &&
        pilih('Template produksi').value === '';
      const diRiwayat = await sampai(() => {
        const td = [...document.querySelectorAll('td')].find((x) => x.innerText.includes('lembur dua orang'));
        return td ? bersih(td.closest('tr')) : null;
      }, 15000, 'catatan produksi muncul di riwayat');
      const rincian = await sampai(() => document.querySelector('button[aria-label^="Rincian produksi"]'), 15000, 'tombol rincian ada');
      rincian.click();
      const rinciBuka = await sampai(() => {
        const td = document.querySelector('td[colspan]');
        return td ? bersih(td).replace(/\\s+/g, ' ') : null;
      }, 15000, 'rincian bahan terbuka');
      const sebelumTolak = baca();

      // Form kosong setelah simpan, jadi template dipilih lagi sebelum menguji bahan kurang.
      setNilai(kotakTpl, opsi.value);
      const jualIngat = await sampai(() => {
        const nilai = isian('Harga jual 1 pcs').value;
        return /15\.000$/.test(nilai) ? '15.000' : null;
      }, 15000, 'harga jual diingat per produk');
      setNilai(isian('Jumlah produk'), '100');
      const tolak = await sampai(() => {
        const b = tombol('Simpan catatan');
        const merah = chip().filter((t) => t.includes('kurang'));
        const sisa = [...document.querySelectorAll('td')].map(bersih).filter((t) => t.includes('(kurang'));
        return b.disabled && merah.length && sisa.length ? { merah, sisa } : null;
      }, 15000, 'pratinjau menolak bahan kurang');
      const sesudahTolak = baca();

      return {
        ok: true,
        dibuat,
        minimumTolak,
        opsiSemua,
        jualTolak,
        chipCatat,
        tercatat,
        bersihForm,
        diRiwayat,
        jualIngat,
        rinciBuka,
        sebelumTolak,
        tolak,
        sesudahTolak,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_PRODUKSI ' + JSON.stringify(produksiDemo))
    if (!produksiDemo.ok) throw new Error('alur produksi demo gagal: ' + produksiDemo.pesan + ' ' + (produksiDemo.potongan || ''))
    if (!produksiDemo.dibuat.includes('Celengan Smoke') || !produksiDemo.dibuat.includes('dibuat dengan 4 bahan'))
      throw new Error('pesan pembuatan template salah: ' + produksiDemo.dibuat)
    if (!produksiDemo.minimumTolak.includes('Stok minimum harus angka dan tidak minus.'))
      throw new Error('stok minimum minus tidak ditolak: ' + produksiDemo.minimumTolak)
    if (!produksiDemo.sebelumTolak.templateMinimum.includes('Celengan Smoke=5'))
      throw new Error('stok minimum template tidak tersimpan: ' + produksiDemo.sebelumTolak.templateMinimum.join(','))
    if (
      !produksiDemo.opsiSemua.some((t) => t.startsWith('Celengan Kaleng Motif')) ||
      !produksiDemo.opsiSemua.some((t) => t.startsWith('Celengan Smoke'))
    )
      throw new Error('template contoh atau baru hilang dari pilihan: ' + produksiDemo.opsiSemua.join(', '))
    if (!produksiDemo.chipCatat.includes('HPP 1 produk Rp.12.080,5'))
      throw new Error('pratinjau HPP per produk salah: ' + produksiDemo.chipCatat.join(' / '))
    if (!produksiDemo.chipCatat.includes('Total HPP Rp.120.805'))
      throw new Error('pratinjau total HPP salah: ' + produksiDemo.chipCatat.join(' / '))
    if (!produksiDemo.chipCatat.includes('Harga jual 1 pcs Rp.15.000') ||
      !produksiDemo.chipCatat.includes('Untung 1 pcs Rp.2.919,5') ||
      !produksiDemo.chipCatat.includes('Total jual Rp.150.000'))
      throw new Error('pratinjau harga jual atau untung salah: ' + produksiDemo.chipCatat.join(' / '))
    if (produksiDemo.jualTolak.nilai.includes('-') || produksiDemo.jualTolak.nilai !== 'Rp.5')
      throw new Error('harga jual minus tidak dibersihkan: ' + JSON.stringify(produksiDemo.jualTolak))
    if (produksiDemo.tercatat !== 'Celengan Smoke 10 barang tercatat. HPP 1 produk Rp.12.080,5, harga jual Rp.15.000, untung Rp.2.919,5. Stok bahan sudah dipotong.')
      throw new Error('pesan produksi tersimpan salah: ' + produksiDemo.tercatat)
    if (!produksiDemo.bersihForm) throw new Error('form produksi tidak dibersihkan setelah tersimpan')
    if (!produksiDemo.diRiwayat.includes('Rp.12.080,5') || !produksiDemo.diRiwayat.includes('Rp.120.805') ||
      !produksiDemo.diRiwayat.includes('Rp.15.000') || !produksiDemo.diRiwayat.includes('Rp.150.000'))
      throw new Error('riwayat produksi tidak menampilkan HPP dan harga jual: ' + produksiDemo.diRiwayat)
    if (produksiDemo.jualIngat !== '15.000')
      throw new Error('harga jual tidak diingat untuk produk itu: ' + produksiDemo.jualIngat)
    if (!produksiDemo.sebelumTolak.templateJual.includes('Celengan Smoke=15000'))
      throw new Error('harga jual tidak tersimpan di template: ' + produksiDemo.sebelumTolak.templateJual.join(', '))
    if (!produksiDemo.sebelumTolak.jual.includes('Celengan Smoke=15000'))
      throw new Error('harga jual tidak dibekukan di catatan produksi: ' + produksiDemo.sebelumTolak.jual.join(', '))
    if (!produksiDemo.rinciBuka.includes('10 buah × Rp.3.000 Rp.30.000'))
      throw new Error('rincian bahan per produk salah: ' + produksiDemo.rinciBuka)
    if (!produksiDemo.rinciBuka.includes('0,833 set × Rp.85.000 Rp.70.805'))
      throw new Error('rincian bahan kemasan salah: ' + produksiDemo.rinciBuka)
    if (produksiDemo.sebelumTolak.stok.join(',') !== 'BHN-KLK-01=86,BHN-KLK-02=230,BHN-CTK-01=980,BHN-BBK-01=5.167')
      throw new Error('stok bahan tidak dipotong benar: ' + produksiDemo.sebelumTolak.stok.join(','))
    if (produksiDemo.sebelumTolak.produksi.join('|') !== 'Celengan Smoke/10/12080.5/120805/lembur dua orang')
      throw new Error('baris produksi tersimpan salah: ' + produksiDemo.sebelumTolak.produksi.join('|'))
    if (produksiDemo.sebelumTolak.rinci.length !== 4)
      throw new Error('rincian produksi tidak utuh: ' + produksiDemo.sebelumTolak.rinci.join(' // '))
    if (produksiDemo.sebelumTolak.rinci[3] !== 'Resin Epoxy Set 1 kg~0.833~70805~4')
      throw new Error('bahan kemasan ikut memotong atau biayanya salah: ' + produksiDemo.sebelumTolak.rinci[3])
    if (produksiDemo.tolak.merah.join(' / ') !== '2 bahan kurang, lengkapi dulu')
      throw new Error('peringatan bahan kurang salah: ' + produksiDemo.tolak.merah.join(' / '))
    if (produksiDemo.tolak.sisa.join(' / ') !== '86 buah (kurang 14) / 5,167 set (kurang 3,166)')
      throw new Error('rincian sisa bahan kurang salah: ' + produksiDemo.tolak.sisa.join(' / '))
    if (JSON.stringify(produksiDemo.sesudahTolak) !== JSON.stringify(produksiDemo.sebelumTolak))
      throw new Error('pratinjau yang menolak sempat mengubah stok')

    // ---- Jalur Ubah: template tersimpan dimuat kembali ke wizard, bahan terpakai tersaring ----
    const ubahWizard = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const komposisi = () => tabelIsi('Biaya 1 produk');
      const calon = () => tabelIsi('Butuh untuk 1 produk');

      tombol('Proses Barang 1').click();
      const ubah = await sampai(() => document.querySelector('button[aria-label="Ubah Celengan Smoke"]'), 20000, 'tombol ubah template smoke');
      ubah.click();
      const namaTermuat = await sampai(() => (isian('Nama template').value === 'Celengan Smoke' ? true : null), 15000, 'nama template termuat lagi');
      const muat = await sampai(() => (komposisi().length === 4 ? { baris: komposisi(), chip: chip() } : null), 15000, 'komposisi lama termuat lagi');
      setNilai(pilih('Kategori bahan template'), 'Kaleng');
      const sisa = await sampai(() => (calon().length === 1 ? calon() : null), 15000, 'hanya bahan Kaleng yang belum dipakai');
      const simpanAktif = await sampai(() => {
        const b = tombol('Simpan perubahan');
        return b && !b.disabled ? true : null;
      }, 15000, 'tombol Simpan perubahan aktif');

      return { ok: true, namaTermuat, baris: muat.baris, chip: muat.chip, sisa, simpanAktif };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_WIZARD_UBAH ' + JSON.stringify(ubahWizard))
    if (!ubahWizard.ok) throw new Error('wizard jalur ubah gagal: ' + ubahWizard.pesan + ' ' + (ubahWizard.potongan || ''))
    if (!ubahWizard.baris[3].includes('1 set untuk 12 produk') || !ubahWizard.baris[3].includes('| Rp.7.083,33 |'))
      throw new Error('bahan takaran tidak ikut termuat saat ubah: ' + ubahWizard.baris[3])
    if (!ubahWizard.chip.includes('HPP 1 produk Rp.12.083,33'))
      throw new Error('chip HPP tidak muncul saat ubah: ' + ubahWizard.chip.join(' / '))
    if (ubahWizard.sisa.some((t) => t.includes('BHN-KLK-01')) || ubahWizard.sisa.some((t) => t.includes('BHN-KLK-02')))
      throw new Error('bahan yang sudah masuk komposisi masih ditawarkan: ' + ubahWizard.sisa.join(' // '))
    if (!ubahWizard.sisa[0].includes('BHN-SMOKE-01'))
      throw new Error('bahan Kaleng baru tidak muncul sebagai calon: ' + ubahWizard.sisa.join(' // '))
    if (!ubahWizard.simpanAktif) throw new Error('tombol Simpan perubahan mati padahal komposisi lengkap')

    await tunggu(400)
    await geserBingkai(jendela)
    const gambarUbah = await jendela.webContents.capturePage()
    const pngUbah = gambarUbah.toPNG()
    const keluarUbah = keluar.replace(/\.png$/i, '-wizard-ubah.png')
    if (pngUbah.length > 1000) fs.writeFileSync(keluarUbah, pngUbah)
    console.log('SMOKE_DEMO_LAYAR_WIZARD_UBAH ' + keluarUbah + ' ukuran=' + pngUbah.length)

    // ---- Regresi: biaya varian potongan ikut ukuran yang dipilih, bukan ukuran utama terus ----
    const potongWizard = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const komposisi = () => tabelIsi('Biaya 1 produk');

      // Triplek fixture: ukuran utama 10 (Rp.4.200 per produk), potongan lain 5 (Rp.8.400) dan 2 (Rp.21.000).
      setNilai(pilih('Kategori bahan template'), 'Kayu');
      const cek = await sampai(() => isian('Centang bahan BHN-KYU-01'), 15000, 'kotak centang triplek muncul');
      if (!cek.checked) cek.click();
      const potongan = await sampai(() => pilih('Ukuran potongan BHN-KYU-01'), 15000, 'pilihan potongan triplek muncul');
      setNilai(potongan, '5');
      const pilihBtn = await sampai(() => tombol('Pilih Bahan'), 15000, 'tombol Pilih Bahan muncul');
      pilihBtn.click();
      const barisLima = await sampai(() => {
        const r = komposisi().find((t) => t.includes('BHN-KYU-01'));
        return r && r.includes('| Rp.8.400 |') ? r : null;
      }, 15000, 'biaya potongan 5 muncul di komposisi');
      const chipLima = await sampai(() => {
        const c = chip().find((t) => t.indexOf('HPP 1 produk Rp') === 0);
        return c === 'HPP 1 produk Rp.20.483,33' ? c : null;
      }, 15000, 'chip HPP ikut potongan 5');
      const selKomposisi = await sampai(() => pilih('Ukuran potongan BHN-KYU-01'), 15000, 'pilihan potongan di komposisi muncul');
      setNilai(selKomposisi, '2');
      const barisDua = await sampai(() => {
        const r = komposisi().find((t) => t.includes('BHN-KYU-01'));
        return r && r.includes('| Rp.21.000 |') ? r : null;
      }, 15000, 'biaya potongan 2 muncul di komposisi');
      const chipDua = await sampai(() => {
        const c = chip().find((t) => t.indexOf('HPP 1 produk Rp') === 0);
        return c === 'HPP 1 produk Rp.33.083,33' ? c : null;
      }, 15000, 'chip HPP ikut potongan 2');
      setNilai(selKomposisi, '0');
      const barisUtama = await sampai(() => {
        const r = komposisi().find((t) => t.includes('BHN-KYU-01'));
        return r && r.includes('| Rp.4.200 |') ? r : null;
      }, 15000, 'biaya ukuran utama muncul lagi');
      const chipUtama = await sampai(() => {
        const c = chip().find((t) => t.indexOf('HPP 1 produk Rp') === 0);
        return c === 'HPP 1 produk Rp.16.283,33' ? c : null;
      }, 15000, 'chip HPP kembali ke ukuran utama');

      return { ok: true, barisLima, barisDua, barisUtama, chipLima, chipDua, chipUtama };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_POTONGAN_BIAYA ' + JSON.stringify(potongWizard))
    if (!potongWizard.ok) throw new Error('biaya varian potongan gagal: ' + potongWizard.pesan + ' ' + (potongWizard.potongan || ''))

    const batalWizard = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const b = await sampai(() => tombol('Batal'), 15000, 'tombol Batal muncul');
      b.click();
      await sampai(() => (isian('Nama template').value === '' ? true : null), 15000, 'wizard kosong setelah Batal');
      return { ok: true };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    if (!batalWizard.ok) throw new Error('Batal wizard gagal: ' + batalWizard.pesan)

    // ---- Simulasi data contoh: template Ka'bah 20 cm -> 50 produk -> 200 produk ditolak ----
    const kubah = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const alert = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const baca = () => {
        const s = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        const stok = (kode) => (((s.bahan || []).find((x) => x.kode === kode) || {}).kuantitas);
        return {
          stok: ['BHN-KYU-01', 'BHN-CTK-02', 'BHN-BBK-02', 'BHN-BBK-03', 'BHN-CTK-03'].map((k) => k + '=' + stok(k)),
          produksi: (s.produksi || []).map((p) => p.template_nama + '/' + p.jumlah + '/' + p.hpp_buah + '/' + p.hpp_total),
          jual: (s.produksi || []).map((p) => p.template_nama + '=' + (p.harga_jual ?? '')),
          rinci: (s.produksi_bahan || []).map((r) => [r.bahan_nama, r.terpakai, r.biaya].join('~')).slice(-5),
        };
      };

      tombol('Produksi').click();
      tombol('Catat produksi').click();
      const kotakTpl = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template produksi muncul');
      const opsi = [...kotakTpl.options].map((o) => o.textContent.trim());
      const target = [...kotakTpl.options].find((o) => o.textContent.trim().startsWith("Celengan Ka'bah 20 cm"));
      if (!target) throw new Error('template simulasi tidak ikut tertanam: ' + opsi.join(', '));
      const pilihTemplate = async (nama) => {
        const kotak = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template produksi muncul lagi');
        const o = [...kotak.options].find((x) => x.textContent.trim().startsWith(nama));
        if (!o) throw new Error('template tidak ada di pilihan: ' + nama);
        setNilai(kotak, o.value);
        setNilai(isian('Jumlah produk'), '50');
        // Isi bahan tertutup secara bawaan; dibuka supaya tabel pratinjau bisa dibaca uji ini.
        const tutup = await sampai(
          () => {
            const tabel = [...document.querySelectorAll('table.tabel')].filter((t) =>
              t.textContent.includes('Sisa di gudang'),
            );
            if (tabel.length && tabel.every((t) => t.getBoundingClientRect().height)) return true;
            for (const b of [...document.querySelectorAll('button')]) {
              if (bersih(b).includes('Tampilkan isi bahan')) b.click();
            }
            return null;
          },
          15000,
          'isi bahan terbuka untuk ' + nama,
        );
        await sampai(
          () => ![...document.querySelectorAll('button')].some((x) => bersih(x).includes('Tampilkan isi bahan')),
          8000,
          'isi bahan terbuka untuk ' + nama,
        );
        return o;
      };
      const pratinjau = () => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Sisa di gudang'));
        if (!t || !t.getBoundingClientRect().height) return [];
        return [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih).join(' | '));
      };
      const catat = async (nama) => {
        const b = await sampai(() => {
          const tom = tombol('Simpan catatan');
          return tom && !tom.disabled ? tom : null;
        }, 15000, 'tombol Simpan catatan aktif untuk ' + nama);
        b.click();
        return await sampai(() => (alert().includes(nama + ' 50 barang tercatat') ? alert() : null), 25000, 'produksi ' + nama + ' tersimpan');
      };

      // Tingkat 1: Proses Barang 1 -> Body Celengan Kayu (triplek + lem + baud).
      await pilihTemplate('Body Celengan Kayu');
      const barisBody = await sampai(() => (pratinjau().length === 3 ? pratinjau() : null), 15000, 'tiga bahan body muncul di pratinjau');
      const chipBody = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.9.919,88') && c.includes('Total HPP Rp.495.994') ? c : null;
      }, 15000, 'pratinjau HPP body kayu muncul');
      const tercatatBody = await catat('Body Celengan Kayu');

      // Tingkat 2: Proses Barang 2 -> Body Ka'bah 20 Siap (komponen body + stiker + duplex).
      await pilihTemplate("Body Ka'bah 20 Siap");
      const barisSiap = await sampai(() => (pratinjau().length === 3 ? pratinjau() : null), 15000, 'tiga baris body siap muncul di pratinjau');
      const chipSiap = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.14.419,88') && c.includes('Total HPP Rp.720.994') ? c : null;
      }, 15000, 'pratinjau HPP body siap muncul');
      const tercatatSiap = await catat("Body Ka'bah 20 Siap");

      // Tingkat 3: Proses Barang 3 -> Ka'bah 20 Siap Rakit (komponen body siap).
      await pilihTemplate("Ka'bah 20 Siap Rakit");
      const barisRakit = await sampai(() => (pratinjau().length === 1 ? pratinjau() : null), 15000, 'satu baris komponen P3 muncul di pratinjau');
      const chipRakit = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.14.419,88') && c.includes('Total HPP Rp.720.994') ? c : null;
      }, 15000, 'pratinjau HPP P3 muncul');
      const tercatatRakit = await catat("Ka'bah 20 Siap Rakit");

      // Tingkat 4: Template Barang -> Celengan Ka'bah 20 cm, harga jual 20.000 dari template.
      await pilihTemplate("Celengan Ka'bah 20 cm");
      setNilai(isian('Catatan produksi'), "simulasi ka'bah");
      const jualKubah = await sampai(
        () => (/20\.000$/.test(isian('Harga jual 1 pcs').value) ? '20.000' : null),
        15000,
        "harga jual Ka'bah terisi dari template",
      );
      const chipCatat = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.14.419,88') && c.includes('Total HPP Rp.720.994') &&
          c.includes('Harga jual 1 pcs Rp.20.000') && c.includes('Untung 1 pcs Rp.5.580,12') &&
          c.includes('Total jual Rp.1.000.000') ? c : null;
      }, 15000, "pratinjau HPP dan harga jual template Ka'bah muncul");
      const barisPratinjau = await sampai(() => (pratinjau().length === 1 ? pratinjau() : null), 15000, 'satu baris komponen muncul di pratinjau');
      const tercatat = await catat("Celengan Ka'bah 20 cm");
      const sesudah50 = baca();

      // Form kosong setelah simpan, jadi template dipilih lagi sebelum menguji 200 produk.
      await pilihTemplate("Celengan Ka'bah 20 cm");
      setNilai(isian('Jumlah produk'), '200');
      const tolak = await sampai(() => {
        const b = tombol('Simpan catatan');
        const merah = chip().filter((t) => t.includes('kurang'));
        const sisa = [...document.querySelectorAll('td')].map(bersih).filter((t) => t.includes('(kurang'));
        return b.disabled && merah.length === 1 && sisa.length === 1 ? { merah, sisa } : null;
      }, 15000, 'pratinjau menolak 200 produk');
      const sesudahTolak = baca();

      return { ok: true, opsi, jualKubah, chipBody, barisBody, tercatatBody, chipSiap, barisSiap, tercatatSiap, chipRakit, barisRakit, tercatatRakit, chipCatat, barisPratinjau, tercatat, sesudah50, tolak, sesudahTolak };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_SIMULASI_KUBAH ' + JSON.stringify(kubah))
    if (!kubah.ok) throw new Error('simulasi produksi Ka\'bah gagal: ' + kubah.pesan)
    if (!kubah.chipBody.includes('HPP 1 produk Rp.9.919,88') || !kubah.chipBody.includes('Total HPP Rp.495.994'))
      throw new Error('HPP body kayu simulasi salah: ' + kubah.chipBody.join(' / '))
    if (!/Triplek Lwp 3 mm 120x240 1 lembar untuk 5 produk \| 10 lembar \| 30 lembar \| Rp.420\.000/.test(kubah.barisBody[0]))
      throw new Error('baris triplek body salah: ' + kubah.barisBody[0])
    if (!/Lem Fox Putih 1 kg 1 kaleng untuk 150 produk \| 0,333 kaleng \| 8 kaleng \| Rp.5\.994/.test(kubah.barisBody[1]))
      throw new Error('potongan lem per 50 body salah: ' + kubah.barisBody[1])
    if (!/Baud 3\/8 x 2 cm \+ Mur \| 200 set \| 1\.200 set \| Rp.70\.000/.test(kubah.barisBody[2]))
      throw new Error('baris baud body salah: ' + kubah.barisBody[2])
    if (kubah.tercatatBody !== 'Body Celengan Kayu 50 barang tercatat. HPP 1 produk Rp.9.919,88, total Rp.495.994. Stok bahan sudah dipotong.')
      throw new Error('pesan produksi body kayu salah: ' + kubah.tercatatBody)
    if (!kubah.chipSiap.includes('HPP 1 produk Rp.14.419,88') || !kubah.chipSiap.includes('Total HPP Rp.720.994'))
      throw new Error('HPP body siap simulasi salah: ' + kubah.chipSiap.join(' / '))
    if (!/Body Celengan Kayu ½ jadi \| 50 pcs \| 50 pcs \| Rp.495\.994/.test(kubah.barisSiap[0]))
      throw new Error('baris komponen body siap salah: ' + kubah.barisSiap[0])
    if (!/Stiker Ka'bah Cutting 10 cm \| 100 lembar \| 600 lembar \| Rp.180\.000/.test(kubah.barisSiap[1]))
      throw new Error('baris stiker body siap salah: ' + kubah.barisSiap[1])
    if (!/Kertas Duplex Motif A3 \| 50 lembar \| 400 lembar \| Rp.45\.000/.test(kubah.barisSiap[2]))
      throw new Error('baris kertas duplex salah: ' + kubah.barisSiap[2])
    if (kubah.tercatatSiap !== "Body Ka'bah 20 Siap 50 barang tercatat. HPP 1 produk Rp.14.419,88, total Rp.720.994. Stok bahan dan ½ jadi sudah dipotong.")
      throw new Error('pesan produksi body siap salah: ' + kubah.tercatatSiap)
    if (!kubah.chipRakit.includes('HPP 1 produk Rp.14.419,88') || !kubah.chipRakit.includes('Total HPP Rp.720.994'))
      throw new Error('HPP P3 simulasi salah: ' + kubah.chipRakit.join(' / '))
    if (!/Body Ka'bah 20 Siap ½ jadi 2 \| 50 pcs \| 50 pcs \| Rp.720\.994/.test(kubah.barisRakit[0]))
      throw new Error('baris komponen P3 salah: ' + kubah.barisRakit[0])
    if (!kubah.tercatatRakit.includes("Ka'bah 20 Siap Rakit 50 barang tercatat") || !kubah.tercatatRakit.includes('Rp.14.419,88') || !kubah.tercatatRakit.includes('Rp.720.994'))
      throw new Error('pesan produksi P3 salah: ' + kubah.tercatatRakit)
    if (!kubah.chipCatat.includes('HPP 1 produk Rp.14.419,88'))
      throw new Error('HPP per produk simulasi salah: ' + kubah.chipCatat.join(' / '))
    if (!/Ka'bah 20 Siap Rakit ½ jadi 3 \| 50 pcs \| 50 pcs \| Rp.720\.994/.test(kubah.barisPratinjau[0]))
      throw new Error('baris pratinjau komponen Ka\'bah salah: ' + kubah.barisPratinjau[0])
    if (kubah.barisPratinjau.some((t) => t.includes('Kardus')))
      throw new Error('bahan packing ikut masuk komposisi produksi: ' + kubah.barisPratinjau.join(' // '))
    if (kubah.jualKubah !== '20.000')
      throw new Error("harga jual Ka'bah tidak terisi dari template: " + kubah.jualKubah)
    if (kubah.tercatat !== "Celengan Ka'bah 20 cm 50 barang tercatat. HPP 1 produk Rp.14.419,88, harga jual Rp.20.000, untung Rp.5.580,12. Stok bahan dan ½ jadi sudah dipotong.")
      throw new Error('pesan produksi simulasi salah: ' + kubah.tercatat)
    if (!kubah.sesudah50.jual.join('|').includes("Celengan Ka'bah 20 cm=20000"))
      throw new Error('harga jual simulasi tidak ikut tersimpan: ' + kubah.sesudah50.jual.join('|'))
    if (kubah.sesudah50.stok.join(',') !== 'BHN-KYU-01=20,BHN-CTK-02=500,BHN-BBK-02=7.667,BHN-BBK-03=1000,BHN-CTK-03=350')
      throw new Error('stok simulasi tidak terpotong benar: ' + kubah.sesudah50.stok.join(','))
    if (kubah.sesudah50.produksi.join('|') !== 'Celengan Smoke/10/12080.5/120805|Body Celengan Kayu/50/9919.88/495994|Body Ka\'bah 20 Siap/50/14419.88/720994|Ka\'bah 20 Siap Rakit/50/14419.88/720994|Celengan Ka\'bah 20 cm/50/14419.88/720994')
      throw new Error('riwayat produksi simulasi salah: ' + kubah.sesudah50.produksi.join('|'))
    if (kubah.sesudah50.rinci.join(' // ') !==
      "Triplek Lwp 3 mm 120x240~10~420000 // Lem Fox Putih 1 kg~0.333~5994 // Baud 3/8 x 2 cm + Mur~200~70000 // Stiker Ka'bah Cutting 10 cm~100~180000 // Kertas Duplex Motif A3~50~45000")
      throw new Error('rincian bahan simulasi salah: ' + kubah.sesudah50.rinci.join(' // '))
    if (kubah.tolak.merah.join(' / ') !== '1 bahan, packing, atau ½ jadi kurang, lengkapi dulu')
      throw new Error('peringatan bahan kurang simulasi salah: ' + kubah.tolak.merah.join(' / '))
    if (kubah.tolak.sisa.join(' / ') !== '0 pcs (kurang 200)')
      throw new Error('rincian sisa bahan kurang simulasi salah: ' + kubah.tolak.sisa.join(' / '))
    if (JSON.stringify(kubah.sesudahTolak) !== JSON.stringify(kubah.sesudah50))
      throw new Error('produksi 200 produk yang ditolak sempat mengubah stok')

    await tunggu(400)
    await geserBingkai(jendela)
    const gambarProduksi = await jendela.webContents.capturePage()
    const pngProduksi = gambarProduksi.toPNG()
    const keluarProduksi = keluar.replace(/\.png$/i, '-produksi.png')
    if (pngProduksi.length > 1000) fs.writeFileSync(keluarProduksi, pngProduksi)
    console.log('SMOKE_DEMO_LAYAR_PRODUKSI ' + keluarProduksi + ' ukuran=' + pngProduksi.length)

    const tolakHapus = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Daftar Bahan').click();
      const barisKotak = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-KLK-01');
        return b && b.querySelector('button[aria-label^="Hapus"]') ? b : null;
      }, 20000, 'baris bahan kaleng muncul');
      const kolom = [...barisKotak.children].map(bersih);
      barisKotak.querySelector('button[aria-label^="Hapus"]').click();
      const ditolak = await sampai(() => (alert().includes('jadi tidak bisa dihapus') ? alert() : null), 15000, 'hapus bahan bertemplate ditolak');
      return { ok: true, kolom, ditolak, jumlahBaris: barisBahan().length };
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_PRODUKSI_HAPUS ' + JSON.stringify(tolakHapus))
    if (!tolakHapus.ok) throw new Error('uji hapus bahan bertemplate gagal: ' + tolakHapus.pesan)
    if (tolakHapus.kolom[5] !== '86' || tolakHapus.kolom[6] !== 'Rp.258.000' || tolakHapus.kolom[7] !== 'buah')
      throw new Error('kolom kuantitas/nilai/satuan bahan salah setelah produksi: ' + tolakHapus.kolom.join(' | '))
    if (!tolakHapus.ditolak.includes('komposisi produksi') || !tolakHapus.ditolak.includes(tolakHapus.kolom[3]))
      throw new Error('bahan yang dipakai template bisa dihapus: ' + tolakHapus.ditolak)
    if (tolakHapus.jumlahBaris !== 20) throw new Error('hapus yang ditolak mengubah daftar: ' + tolakHapus.jumlahBaris)

    const hapus = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const pesanHapus = [];
      for (const kode of ['BHN-SMOKE-02', 'BHN-SMOKE-01']) {
        const baris = await sampai(() => barisBahan().find((x) => x.innerText.includes(kode)), 12000, 'baris bahan ' + kode);
        baris.querySelector('button[aria-label^="Hapus"]').click();
        await sampai(() => (document.body.innerText.includes(kode) ? null : true), 12000, kode + ' hilang setelah dihapus');
        pesanHapus.push(barisBahan().length);
      }
      return { ok: true, jumlahBaris: barisBahan().length, pesan: teks().includes('dihapus dari daftar'), pesanHapus };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_HAPUS ' + JSON.stringify(hapus))
    if (!hapus.ok) throw new Error('hapus bahan demo gagal: ' + hapus.pesan)
    if (hapus.jumlahBaris !== 18) throw new Error('jumlah baris setelah hapus salah: ' + hapus.jumlahBaris)
    if (!hapus.pesan) throw new Error('pesan hapus tidak muncul')

    const rejeckCatat = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
      const chipRugi = () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini'));
      function stokBahan(kode) {
        tombol('Daftar Bahan').click();
        return sampai(() => {
          const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === kode);
          return b ? bersih([...b.children][5]) : null;
        }, 20000, 'baris bahan ' + kode).finally(() => {
          tombol('Data Rejeck Bahan').click();
        });
      }

      tombol('Data Rejeck Bahan').click();
      const kotakBahan = await sampai(() => isian('Bahan yang rejeck'), 20000, 'form rejeck terbuka');
      const awal = await sampai(() => (chipRugi() ? { rugi: chipRugi(), baris: barisBahan().length } : null), 15000, 'daftar rejeck termuat');

      // 1) 30 biji paku cacat, padahal satuannya kilo: 1 kg isi 320 biji -> 0,094 kg x Rp.18.000.
      // Kolom Bahan dicari dengan diketik: 1 huruf belum menampilkan apa-apa, 2 huruf baru keluar.
      setNilai(kotakBahan, 'p');
      await tunggu(400);
      const satuHuruf = kandidatBahan('Paku').length;
      setNilai(kotakBahan, 'paku');
      const kandidat = await sampai(() => (kandidatBahan('Paku').length ? kandidatBahan('Paku') : null), 10000, 'daftar bahan muncul setelah 2 huruf');
      const kandidatInfo = bersih(kandidat[0]);
      kandidat[0].click();
      const terpilih = await sampai(
        () => (isian('Bahan yang rejeck').value.includes('BHN-BBK-05') ? isian('Bahan yang rejeck').value : null),
        10000,
        'paku terpilih',
      );
      setNilai(pilih('Cara menghitung rejeck'), 'biji');
      const kotakBiji = await sampai(() => isian('Biji yang cacat'), 10000, 'kotak biji muncul');
      setNilai(kotakBiji, '30');
      const tinjauPaku = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih);
        const potong = c.find((t) => t.startsWith('Potongan stok'));
        const rugi = c.find((t) => t.startsWith('Rugi Rp'));
        const harga = c.find((t) => t.startsWith('Harga Rp'));
        return potong && rugi ? { potong, rugi, harga } : null;
      }, 10000, 'pratinjau rejeck per biji');
      tombol('Simpan catatan').click();
      const pesanPaku = await sampai(() => (alert().includes('tercatat') ? alert() : null), 15000, 'catatan paku tersimpan');
      const barisPaku = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Paku 3/8 x 40 mm'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'baris rejeck paku muncul');

      // 2) 2 lembar kertas duplex dibuang, satuannya memang lembar jadi ditulis langsung.
      await pilihBahan('Kertas Duplex');
      setNilai(pilih('Cara menghitung rejeck'), 'satuan');
      const kotakJumlah = await sampai(() => isian('Jumlah bahan rejeck'), 10000, 'kotak jumlah muncul');
      setNilai(kotakJumlah, '2');
      const tinjauDuplex = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Potongan stok'));
        return c || null;
      }, 10000, 'pratinjau rejeck satuan');
      tombol('Simpan catatan').click();
      const pesanDuplex = await sampai(
        () => (alert().includes('Kertas Duplex Motif A3') && barisBahan().length === 2 ? alert() : null),
        15000,
        'catatan duplex tersimpan',
      );
      const sesudah = await sampai(() => (chipRugi() ? { rugi: chipRugi(), baris: barisBahan().length } : null), 15000, 'chip rugi diperbarui');

      // Stok bahan ikut terpotong di Daftar Bahan.
      const stokPaku = await stokBahan('BHN-BBK-05');
      const stokDuplex = await stokBahan('BHN-CTK-03');
      return { ok: true, satuHuruf, kandidatInfo, terpilih, awal, tinjauPaku, pesanPaku, barisPaku, tinjauDuplex, pesanDuplex, sesudah, stokPaku, stokDuplex };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_CATAT ' + JSON.stringify(rejeckCatat))
    if (!rejeckCatat.ok) throw new Error('catat rejeck gagal: ' + rejeckCatat.pesan)
    if (rejeckCatat.satuHuruf !== 0)
      throw new Error('satu huruf sudah menampilkan daftar bahan: ' + rejeckCatat.satuHuruf)
    if (!rejeckCatat.kandidatInfo.includes('Paku 3/8 x 40 mm') || !rejeckCatat.kandidatInfo.includes('BHN-BBK-05'))
      throw new Error('kandidat bahan tidak menyebut nama dan kode: ' + rejeckCatat.kandidatInfo)
    if (!rejeckCatat.kandidatInfo.includes('stok 12 kg') || !rejeckCatat.kandidatInfo.includes('Rp.18.000'))
      throw new Error('kandidat bahan tidak menyebut stok dan harga: ' + rejeckCatat.kandidatInfo)
    if (rejeckCatat.terpilih !== 'Paku 3/8 x 40 mm · BHN-BBK-05')
      throw new Error('kotak bahan tidak menampilkan pilihannya: ' + rejeckCatat.terpilih)
    if (rejeckCatat.awal.rugi !== 'Rugi bulan ini Rp.0' || rejeckCatat.awal.baris !== 0)
      throw new Error('daftar rejeck awal bukan kosong: ' + JSON.stringify(rejeckCatat.awal))
    if (rejeckCatat.tinjauPaku.potong !== 'Potongan stok 0,094 kg' || rejeckCatat.tinjauPaku.rugi !== 'Rugi Rp.1.692')
      throw new Error('pratinjau rejeck per biji salah: ' + JSON.stringify(rejeckCatat.tinjauPaku))
    if (rejeckCatat.tinjauPaku.harga !== 'Harga Rp.18.000 per kg')
      throw new Error('harga per satuan rejeck salah: ' + rejeckCatat.tinjauPaku.harga)
    if (!rejeckCatat.pesanPaku.includes('Rejeck Paku 3/8 x 40 mm 0,094 kg tercatat'))
      throw new Error('pesan simpan rejeck salah: ' + rejeckCatat.pesanPaku)
    if (!rejeckCatat.pesanPaku.includes('Rugi Rp.1.692') || !rejeckCatat.pesanPaku.includes('tinggal 11,906'))
      throw new Error('rugi atau sisa stok rejeck salah: ' + rejeckCatat.pesanPaku)
    if (rejeckCatat.barisPaku[2] !== '0,094 kg 30 biji' || rejeckCatat.barisPaku[3] !== 'Rp.18.000' || rejeckCatat.barisPaku[4] !== 'Rp.1.692')
      throw new Error('baris rejeck paku salah: ' + rejeckCatat.barisPaku.join(' | '))
    if (rejeckCatat.tinjauDuplex !== 'Potongan stok 2 lembar')
      throw new Error('pratinjau rejeck per satuan salah: ' + rejeckCatat.tinjauDuplex)
    if (!rejeckCatat.pesanDuplex.includes('Rugi Rp.1.800')) throw new Error('rugi duplex salah: ' + rejeckCatat.pesanDuplex)
    if (rejeckCatat.sesudah.rugi !== 'Rugi bulan ini Rp.3.492' || rejeckCatat.sesudah.baris !== 2)
      throw new Error('chip rugi bulan ini salah: ' + JSON.stringify(rejeckCatat.sesudah))
    if (rejeckCatat.stokPaku !== '11,906' || rejeckCatat.stokDuplex !== '348')
      throw new Error('stok bahan tidak terpotong: paku=' + rejeckCatat.stokPaku + ' duplex=' + rejeckCatat.stokDuplex)

    const rejeckSaran = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      await sampai(() => isian('Bahan yang rejeck'), 20000, 'form rejeck terbuka');
      setNilai(isian('Bahan yang rejeck'), 'lem');
      const daftar = await sampai(() => (kandidatBahan('Lem').length >= 2 ? kandidatBahan('Lem').map(bersih) : null), 10000, 'kandidat bahan muncul');
      return { ok: true, daftar, isian: isian('Bahan yang rejeck').value };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_SARAN ' + JSON.stringify(rejeckSaran))
    if (!rejeckSaran.ok) throw new Error('saran bahan gagal: ' + rejeckSaran.pesan)
    if (rejeckSaran.daftar.length !== 2) throw new Error('saran bahan tidak hanya yang cocok: ' + rejeckSaran.daftar.length)
    if (!rejeckSaran.daftar.every((t) => t.includes('stok') && t.includes('Rp')))
      throw new Error('saran bahan tidak menyebut stok dan harga: ' + rejeckSaran.daftar.join(' | '))

    await geserBingkai(jendela)
    const gambarSaran = await jendela.webContents.capturePage()
    const pngSaran = gambarSaran.toPNG()
    const keluarSaran = keluar.replace(/\.png$/i, '-rejeck-saran.png')
    if (pngSaran.length > 1000) fs.writeFileSync(keluarSaran, pngSaran)
    console.log('SMOKE_DEMO_LAYAR_REJECK_SARAN ' + keluarSaran + ' ukuran=' + pngSaran.length)

    const rejeckCari = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const chipRugi = () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini'));
      const namaBaris = () => barisBahan().map((b) => bersih([...b.children][1]));
      const kotakCari = await sampai(() => isian('Cari nama bahan atau barang'), 20000, 'kotak pencarian muncul');
      const semua = { baris: barisBahan().length, nama: namaBaris() };

      // Huruf besar/kecil tidak membedakan apa pun: 'PAKU' tetap menemukan paku.
      setNilai(kotakCari, 'PAKU');
      const sempit = await sampai(() => {
        const ket = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.includes('cocok dengan'));
        return barisBahan().length === 1 && ket ? { baris: 1, nama: namaBaris()[0], ket } : null;
      }, 15000, 'pencarian menyempitkan daftar');
      const rugiTetap = chipRugi();

      setNilai(kotakCari, 'zzz');
      const nol = await sampai(() => {
        const j = [...document.querySelectorAll('.kosong-judul')].map(bersih)
          .find((teks) => teks.includes('Tidak ada catatan rejeck'));
        return j ? { judul: j, baris: barisBahan().length } : null;
      }, 15000, 'kosong karena pencarian');

      setNilai(kotakCari, '');
      const pulih = await sampai(() => (barisBahan().length === semua.baris ? barisBahan().length : null), 15000, 'daftar pulih lagi');
      return { ok: true, semua, sempit, rugiTetap, nol, pulih };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_CARI ' + JSON.stringify(rejeckCari))
    if (!rejeckCari.ok) throw new Error('pencarian rejeck gagal: ' + rejeckCari.pesan)
    if (rejeckCari.semua.baris !== 2) throw new Error('daftar rejeck seharusnya dua baris: ' + JSON.stringify(rejeckCari.semua))
    if (rejeckCari.sempit.nama !== 'Paku 3/8 x 40 mm Bahan')
      throw new Error('pencarian nama bahan salah sasaran: ' + rejeckCari.sempit.nama)
    if (rejeckCari.sempit.ket !== '1 catatan cocok dengan pencarian dan periode 7 hari terakhir.')
      throw new Error('keterangan hasil pencarian salah: ' + rejeckCari.sempit.ket)
    if (rejeckCari.rugiTetap !== 'Rugi bulan ini Rp.3.492')
      throw new Error('chip rugi ikut tersaring: ' + rejeckCari.rugiTetap)
    if (!rejeckCari.nol.judul.includes('zzz') || rejeckCari.nol.baris !== 0)
      throw new Error('daftar kosong karena pencarian salah: ' + JSON.stringify(rejeckCari.nol))
    if (rejeckCari.pulih !== 2) throw new Error('pencarian dihapus tapi daftar tidak pulih: ' + rejeckCari.pulih)

    const rejeckTolakA = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
      await sampai(() => isian('Bahan yang rejeck'), 20000, 'form rejeck terbuka lagi');
      const sebelum = { rugi: [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini')), baris: barisBahan().length };

      // Baud satuan 'set' tanpa takaran biji: tidak boleh bisa dinilai per biji,
      // dan kotak takarannya harus muncul di halaman ini juga.
      await pilihBahan('Baud 3/8 x 2 cm');
      setNilai(pilih('Cara menghitung rejeck'), 'biji');
      const kotakBiji = await sampai(() => isian('Biji yang cacat'), 10000, 'kotak biji muncul');
      setNilai(kotakBiji, '5');
      const tanpaTakaran = await sampai(() => {
        const b = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.includes('Belum bisa hitung per biji'));
        return b || null;
      }, 10000, 'peringatan takaran muncul');
      const kotakTakaran = await sampai(() => isian('Isi biji per satuan'), 10000, 'kotak takaran muncul');
      tombol('Simpan catatan').click();
      const ditolakTakaran = await sampai(() => (alert().includes('kotak takaran') ? alert() : null), 15000, 'rejeck biji tanpa takaran ditolak');

      // Isi 1 bungkus jarang persis sama: takaran boleh dipakai untuk catatan ini saja,
      // tanpa menulis apa pun ke Daftar Bahan.
      setNilai(kotakTakaran, '50');
      const adaSekali = Boolean(tombol('Pakai sekali ini saja'));
      tombol('Pakai sekali ini saja').click();
      const tinjauSekali = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih);
        const potong = c.find((t) => t.startsWith('Potongan stok'));
        const rugi = c.find((t) => t.startsWith('Rugi Rp'));
        const pakai = c.find((t) => t.startsWith('Takaran catatan ini'));
        return potong === 'Potongan stok 0,1 set' && rugi === 'Rugi Rp.35' ? { pakai, potong, rugi } : null;
      }, 10000, 'pratinjau takaran sekali pakai');
      const pesanSekali = await sampai(() => {
        const b = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.includes('takaran sendiri'));
        return b || null;
      }, 10000, 'keterangan takaran sekali pakai');
      tombol('Batal takaran sendiri').click();
      const batalSekali = await sampai(() => {
        const b = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.includes('Belum bisa hitung per biji'));
        return b || null;
      }, 10000, 'kembali ke tanpa takaran');
      return { ok: true, sebelum, tanpaTakaran, kotakTakaran: Boolean(kotakTakaran), ditolakTakaran, adaSekali, tinjauSekali, pesanSekali, batalSekali };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_TOLAK ' + JSON.stringify(rejeckTolakA))
    if (!rejeckTolakA.ok) throw new Error('tolakan rejeck gagal: ' + rejeckTolakA.pesan)
    if (!rejeckTolakA.tanpaTakaran.includes('Takarannya belum diisi'))
      throw new Error('peringatan takaran biji salah: ' + rejeckTolakA.tanpaTakaran)
    if (!rejeckTolakA.kotakTakaran) throw new Error('kotak takaran biji tidak muncul di halaman rejeck')
    if (!rejeckTolakA.ditolakTakaran.includes('Tulis dulu 1 set isi berapa biji di kotak takaran'))
      throw new Error('pesan takaran biji saat simpan salah: ' + rejeckTolakA.ditolakTakaran)
    if (!rejeckTolakA.adaSekali) throw new Error('tombol Pakai sekali ini saja tidak ada')
    if (rejeckTolakA.tinjauSekali.pakai !== 'Takaran catatan ini 1 set = 50 biji')
      throw new Error('chip takaran sekali pakai salah: ' + rejeckTolakA.tinjauSekali.pakai)
    if (!rejeckTolakA.pesanSekali.includes('cuma berlaku untuk catatan ini'))
      throw new Error('keterangan takaran sekali pakai salah: ' + rejeckTolakA.pesanSekali)
    if (!rejeckTolakA.batalSekali) throw new Error('takaran sekali pakai tidak bisa dibatalkan')

    await geserBingkai(jendela)
    const gambarTakaran = await jendela.webContents.capturePage()
    const pngTakaran = gambarTakaran.toPNG()
    const keluarTakaran = keluar.replace(/\.png$/i, '-rejeck-takaran.png')
    if (pngTakaran.length > 1000) fs.writeFileSync(keluarTakaran, pngTakaran)
    console.log('SMOKE_DEMO_LAYAR_REJECK_TAKARAN ' + keluarTakaran + ' ukuran=' + pngTakaran.length)

    const rejeckTolak = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
      await sampai(() => isian('Bahan yang rejeck'), 20000, 'form rejeck masih terbuka');

      // Takaran disimpan permanen: pratinjau dihitung dari takaran bahan, kotaknya tetap ada
      // supaya bisa dikoreksi, tapi tombolnya berubah jadi Ganti takaran bahan.
      setNilai(await sampai(() => isian('Isi biji per satuan'), 10000, 'kotak takaran terisi'), '50');
      tombol('Simpan takaran').click();
      const pesanTakaran = await sampai(() => (alert().includes('Takaran tersimpan') ? alert() : null), 15000, 'takaran tersimpan');
      const tinjauSetelah = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih);
        const potong = c.find((t) => t.startsWith('Potongan stok'));
        const rugi = c.find((t) => t.startsWith('Rugi Rp'));
        const pakai = c.find((t) => t.startsWith('Takaran catatan ini'));
        return potong === 'Potongan stok 0,1 set' && rugi === 'Rugi Rp.35' && !pakai ? { potong, rugi } : null;
      }, 10000, 'pratinjau memakai takaran baru');
      const takaranNempel = await sampai(() => {
        const b = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.startsWith('Takaran Baud 3/8 x 2 cm'));
        return b && tombol('Ganti takaran bahan') ? b : null;
      }, 10000, 'takaran bahan dipakai lagi');

      // Jumlah melebihi sisa stok.
      await pilihBahan('Kertas Duplex');
      setNilai(pilih('Cara menghitung rejeck'), 'satuan');
      const kotakJumlah = await sampai(() => isian('Jumlah bahan rejeck'), 10000, 'kotak jumlah muncul');
      setNilai(kotakJumlah, '99999');
      const tinjauMinus = await sampai(() => {
        const b = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.includes('stok belum cukup untuk catatan sebesar itu'));
        return b || null;
      }, 10000, 'peringatan stok kurang muncul');
      tombol('Simpan catatan').click();
      const ditolakMinus = await sampai(() => (alert().includes('Kertas Duplex Motif A3 tidak cukup') ? alert() : null), 15000, 'rejeck melebihi stok ditolak');
      const sesudah = { rugi: [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini')), baris: barisBahan().length };
      return { ok: true, pesanTakaran, tinjauSetelah, takaranNempel, tinjauMinus, ditolakMinus, sesudah };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_TAKARAN ' + JSON.stringify(rejeckTolak))
    if (!rejeckTolak.ok) throw new Error('takaran rejeck gagal: ' + rejeckTolak.pesan)
    if (!rejeckTolak.pesanTakaran.includes('1 set = 50 biji'))
      throw new Error('pesan takaran tersimpan salah: ' + rejeckTolak.pesanTakaran)
    if (!rejeckTolak.takaranNempel.includes('1 set = 50 biji'))
      throw new Error('takaran bahan tidak dipakai setelah disimpan: ' + rejeckTolak.takaranNempel)
    if (!rejeckTolak.tinjauMinus.includes('Kurang 99.651 lembar'))
      throw new Error('peringatan stok kurang salah: ' + rejeckTolak.tinjauMinus)
    if (!rejeckTolak.ditolakMinus.includes('Stok tersedia 348 lembar'))
      throw new Error('penolakan stok minus salah: ' + rejeckTolak.ditolakMinus)
    if (JSON.stringify(rejeckTolak.sesudah) !== JSON.stringify(rejeckTolakA.sebelum))
      throw new Error('rejeck yang ditolak sempat mengubah daftar: ' + JSON.stringify(rejeckTolak))

    const rejeckKoreksi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
      const chipRugi = () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini'));
      function stokBahan(kode) {
        tombol('Daftar Bahan').click();
        return sampai(() => {
          const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === kode);
          return b ? bersih([...b.children][5]) : null;
        }, 20000, 'baris bahan ' + kode).finally(() => {
          tombol('Data Rejeck Bahan').click();
        });
      }

      // Perbaiki catatan paku: 30 biji jadi 60 biji, harga tetap beku.
      const barisPaku = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Paku 3/8 x 40 mm'));
        return b && b.querySelector('button[aria-label^="Ubah catatan"]') ? b : null;
      }, 20000, 'baris rejeck paku dengan tombol ubah');
      barisPaku.querySelector('button[aria-label^="Ubah catatan"]').click();
      const isianLama = await sampai(() => (isian('Biji yang cacat') && isian('Biji yang cacat').value === '30' ? true : null), 15000, 'form ubah terisi');
      const bahanKunci = isian('Bahan yang rejeck').disabled;
      setNilai(isian('Biji yang cacat'), '60');
      const tinjauUbah = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih);
        const potong = c.find((t) => t.startsWith('Potongan stok'));
        const rugi = c.find((t) => t.startsWith('Rugi Rp'));
        return potong === 'Potongan stok 0,188 kg' && rugi === 'Rugi Rp.3.384' ? { potong, rugi } : null;
      }, 10000, 'pratinjau koreksi');
      tombol('Simpan perubahan').click();
      const pesanUbah = await sampai(() => (alert().includes('diperbaiki') ? alert() : null), 15000, 'koreksi tersimpan');
      const barisUbah = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Paku 3/8 x 40 mm'));
        return b && [...b.children].map(bersih)[2] === '0,188 kg 60 biji' ? [...b.children].map(bersih) : null;
      }, 15000, 'baris rejeck terbaca hasil koreksi');
      const rugiUbah = await sampai(() => (chipRugi() === 'Rugi bulan ini Rp.5.184' ? chipRugi() : null), 15000, 'chip rugi hasil koreksi');
      const stokPakuUbah = await stokBahan('BHN-BBK-05');

      // Hapus catatan duplex: stok kembali, rugi bulan ini menyusut.
      const barisDuplex = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Kertas Duplex Motif A3'));
        return b && b.querySelector('button[aria-label^="Hapus catatan"]') ? b : null;
      }, 20000, 'baris rejeck duplex');
      barisDuplex.querySelector('button[aria-label^="Hapus catatan"]').click();
      const pesanHapus = await sampai(() => (alert().includes('kembali ke stok') ? alert() : null), 15000, 'catatan duplex terhapus');
      const sesudahHapus = await sampai(() => (barisBahan().length === 1 ? { baris: 1, rugi: chipRugi() } : null), 15000, 'daftar sisa satu baris');
      const stokDuplex = await stokBahan('BHN-CTK-03');

      // Bahan yang masih punya catatan tidak boleh dihapus dari Daftar Bahan.
      tombol('Daftar Bahan').click();
      const barisKotak = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-BBK-05');
        return b && b.querySelector('button[aria-label^="Hapus"]') ? b : null;
      }, 20000, 'baris bahan paku');
      const jumlahSebelum = barisBahan().length;
      barisKotak.querySelector('button[aria-label^="Hapus"]').click();
      const ditolakHapus = await sampai(() => (alert().includes('jadi tidak bisa dihapus') ? alert() : null), 15000, 'hapus bahan berrejeck ditolak');
      return {
        ok: true, isianLama, bahanKunci, tinjauUbah, pesanUbah, barisUbah, rugiUbah, stokPakuUbah,
        pesanHapus, sesudahHapus, stokDuplex, ditolakHapus, jumlahSisa: barisBahan().length, jumlahSebelum,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_KOREKSI ' + JSON.stringify(rejeckKoreksi))
    if (!rejeckKoreksi.ok) throw new Error('koreksi rejeck gagal: ' + rejeckKoreksi.pesan)
    if (!rejeckKoreksi.isianLama) throw new Error('form ubah tidak terisi catatan lama')
    if (!rejeckKoreksi.bahanKunci) throw new Error('bahan pada catatan yang diubah masih bisa diganti')
    if (!rejeckKoreksi.pesanUbah.includes('Rugi Rp.3.384')) throw new Error('pesan koreksi salah: ' + rejeckKoreksi.pesanUbah)
    if (rejeckKoreksi.barisUbah[3] !== 'Rp.18.000' || rejeckKoreksi.barisUbah[4] !== 'Rp.3.384')
      throw new Error('harga beku atau rugi setelah koreksi salah: ' + rejeckKoreksi.barisUbah.join(' | '))
    if (rejeckKoreksi.rugiUbah !== 'Rugi bulan ini Rp.5.184')
      throw new Error('chip rugi setelah koreksi salah: ' + rejeckKoreksi.rugiUbah)
    if (rejeckKoreksi.stokPakuUbah !== '11,812')
      throw new Error('stok paku tidak menyesuaikan koreksi: ' + rejeckKoreksi.stokPakuUbah)
    if (!rejeckKoreksi.pesanHapus.includes('2 lembar kembali ke stok'))
      throw new Error('pesan hapus rejeck salah: ' + rejeckKoreksi.pesanHapus)
    if (rejeckKoreksi.sesudahHapus.rugi !== 'Rugi bulan ini Rp.3.384')
      throw new Error('chip rugi setelah hapus salah: ' + rejeckKoreksi.sesudahHapus.rugi)
    if (rejeckKoreksi.stokDuplex !== '350') throw new Error('stok duplex tidak kembali: ' + rejeckKoreksi.stokDuplex)
    if (!rejeckKoreksi.ditolakHapus.includes('BHN-BBK-05') && !rejeckKoreksi.ditolakHapus.includes('Paku'))
      throw new Error('pesan hapus bahan berrejeck salah: ' + rejeckKoreksi.ditolakHapus)
    if (rejeckKoreksi.jumlahSisa !== rejeckKoreksi.jumlahSebelum)
      throw new Error('hapus yang ditolak mengubah daftar bahan: ' + rejeckKoreksi.jumlahSisa)

    const rejeckSekali = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
      const chipRugi = () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini'));
      function kolomBahan(kode, ke) {
        tombol('Daftar Bahan').click();
        return sampai(() => {
          const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === kode);
          return b ? bersih([...b.children][ke]) : null;
        }, 20000, 'baris bahan ' + kode).finally(() => {
          tombol('Data Rejeck Bahan').click();
        });
      }

      tombol('Data Rejeck Bahan').click();
      await sampai(() => isian('Bahan yang rejeck'), 20000, 'halaman rejeck terbuka lagi');
      const awal = await sampai(() => (chipRugi() ? { rugi: chipRugi(), baris: barisBahan().length } : null), 15000, 'daftar rejeck termuat');

      // Bungkus yang isinya kali ini beda dari takaran bahan: angka sendiri yang dipakai,
      // catatannya tersimpan dengan takaran itu, takaran bahan di Daftar Bahan tidak tersentuh.
      await pilihBahan('Baud 3/8 x 2 cm');
      setNilai(pilih('Cara menghitung rejeck'), 'biji');
      const kotakBiji = await sampai(() => isian('Biji yang cacat'), 10000, 'kotak biji muncul');
      setNilai(kotakBiji, '10');
      const kotakTakaran = await sampai(() => isian('Isi biji per satuan'), 10000, 'kotak takaran muncul');
      const takaranAwal = kotakTakaran.value;
      setNilai(kotakTakaran, '20');
      tombol('Pakai sekali ini saja').click();
      const tinjau = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih);
        const potong = c.find((t) => t.startsWith('Potongan stok'));
        const rugi = c.find((t) => t.startsWith('Rugi Rp'));
        const pakai = c.find((t) => t.startsWith('Takaran catatan ini'));
        return potong === 'Potongan stok 0,5 set' && rugi === 'Rugi Rp.175' ? { pakai, potong, rugi } : null;
      }, 10000, 'pratinjau takaran sekali pakai');
      tombol('Simpan catatan').click();
      const baris = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Baud 3/8 x 2 cm'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'baris rejeck baud muncul');
      const catatan = await sampai(() => (alert().includes('tercatat') ? alert() : null), 15000, 'pesan simpan muncul');
      const kotakSembunyi = await sampai(() => (isian('Isi biji per satuan') ? null : true), 10000, 'kotak takaran tertutup setelah simpan');
      // Form sudah bersih setelah simpan, jadi bahannya dipilih lagi dulu untuk melihat
      // takaran yang dipakai catatan baru berikutnya.
      await pilihBahan('Baud 3/8 x 2 cm');
      setNilai(pilih('Cara menghitung rejeck'), 'biji');
      const prefill = await sampai(() => {
        const k = isian('Isi biji per satuan');
        return k && k.value === '50' ? k.value : null;
      }, 10000, 'kotak takaran kembali ke takaran bahan');
      const sesudah = await sampai(() => (chipRugi() === 'Rugi bulan ini Rp.3.559' ? chipRugi() : null), 15000, 'chip rugi bertambah');
      const takaranBahan = await kolomBahan('BHN-BBK-03', 9);
      const stokBaud = await kolomBahan('BHN-BBK-03', 5);
      return { ok: true, awal, takaranAwal, tinjau, baris, catatan, kotakSembunyi, prefill, sesudah, takaranBahan, stokBaud };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_SEKALI ' + JSON.stringify(rejeckSekali))
    if (!rejeckSekali.ok) throw new Error('takaran sekali pakai gagal: ' + rejeckSekali.pesan)
    if (rejeckSekali.takaranAwal !== '50')
      throw new Error('kotak takaran tidak menampilkan takaran bahan yang tersimpan: ' + rejeckSekali.takaranAwal)
    if (rejeckSekali.tinjau.pakai !== 'Takaran catatan ini 1 set = 20 biji')
      throw new Error('chip takaran sekali pakai salah: ' + rejeckSekali.tinjau.pakai)
    if (rejeckSekali.baris[2] !== '0,5 set 10 biji' || rejeckSekali.baris[4] !== 'Rp.175')
      throw new Error('catatan dengan takaran sendiri salah hitung: ' + rejeckSekali.baris.join(' | '))
    if (!rejeckSekali.catatan.includes('Rejeck Baud 3/8 x 2 cm + Mur 0,5 set tercatat'))
      throw new Error('pesan simpan takaran sekali pakai salah: ' + rejeckSekali.catatan)
    if (!rejeckSekali.kotakSembunyi) throw new Error('kotak takaran masih tampil setelah catatan tersimpan')
    if (rejeckSekali.prefill !== '50')
      throw new Error('takaran sekali pakai masih menempel di form setelah simpan')
    if (rejeckSekali.sesudah !== 'Rugi bulan ini Rp.3.559')
      throw new Error('chip rugi setelah takaran sekali pakai salah: ' + rejeckSekali.sesudah)
    if (rejeckSekali.takaranBahan !== '50 biji')
      throw new Error('takaran bahan ikut berubah oleh catatan sekali pakai: ' + rejeckSekali.takaranBahan)
    if (rejeckSekali.stokBaud !== '999,5')
      throw new Error('stok baud tidak terpotong sesuai catatan: ' + rejeckSekali.stokBaud)

    await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim().includes('Data Rejeck Bahan'));
      if (b) b.click();
      return true;
    })()`)
    await tunggu(600)
    await geserBingkai(jendela)
    const gambarRejeck = await jendela.webContents.capturePage()
    const pngRejeck = gambarRejeck.toPNG()
    const keluarRejeck = keluar.replace(/\.png$/i, '-rejeck.png')
    if (pngRejeck.length > 1000) fs.writeFileSync(keluarRejeck, pngRejeck)
    console.log('SMOKE_DEMO_LAYAR_REJECK ' + keluarRejeck + ' ukuran=' + pngRejeck.length)

    await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim().includes('Daftar Bahan'));
      if (b) b.click();
      return true;
    })()`)
    await tunggu(600)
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
          // Kolom berisi tombol ikon saja tidak diukur: batasnya bukan teks.
          if (!c || tr.children[i].querySelector('button')) continue;
          kiri = Math.min(kiri, c[0]);
          kanan = Math.max(kanan, c[1]);
        }
        if (kiri === 1e9) return { judul: th.textContent.trim(), rata, selisih: 0 };
        return {
          judul: th.textContent.trim(),
          rata,
          selisih: Math.abs(rata === 'right' ? kanan - h[1] : kiri - h[0]),
        };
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
      throw new Error('teks nama bahan mulai di posisi berbeda: ' + jajar.mulaiNama.join(','))

    // --- Data Pengiriman + Data Return ---
    const navigasi = `
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
      const chip = (awal) => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith(awal));
      async function keKirim() {
        tombol('Data Pengiriman').click();
        // Tab pertama halaman ini template paket, jadi daftar kirim harus dibuka duluan.
        const tabKirim = await sampai(() => tombol('Daftar Kirim'), 20000, 'tab Daftar Kirim ada');
        tabKirim.click();
        await sampai(() => isian('Produk baris 1'), 20000, 'form pengiriman terbuka');
      }
      async function kePaket() {
        tombol('Data Pengiriman').click();
        const tabPaket = await sampai(() => tombol('Template Paket'), 20000, 'tab Template Paket ada');
        tabPaket.click();
        await sampai(() => isian('Nama template paket'), 20000, 'wizard template paket terbuka');
      }
      async function keReturn() {
        tombol('Data Return').click();
        await sampai(() => isian('Tanggal return'), 20000, 'form return terbuka');
      }
      async function keRejeck() {
        tombol('Data Rejeck Bahan').click();
        await sampai(() => isian('Bahan yang rejeck'), 20000, 'form rejeck terbuka');
      }
      async function keLaporan() {
        tombol('Laporan Omset').click();
        await sampai(() => tombol('7 hari terakhir'), 20000, 'halaman Laporan Omset terbuka');
      }
      async function stokBahan(kode) {
        tombol('Daftar Bahan').click();
        const hasil = await sampai(() => {
          const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === kode);
          return b ? bersih([...b.children][5]) : null;
        }, 20000, 'baris bahan ' + kode);
        return hasil;
      }
      const kursor = (baris, awal) => baris.querySelector('button[aria-label^="' + awal + '"]');
      // Satu kartu = satu paket dalam daftar kirim hari itu. Kalender dipindai lewat tombolnya
      // sendiri, jadi angka yang dilihat operator yang diuji, bukan isi database.
      const barisKirim = () =>
        [...document.querySelectorAll('.kaca-dalam')].filter((x) => x.querySelector('input[aria-label^="Jumlah barang yang dikirim baris "]'));
      // Isian tingkat paket (pembeli, format, jumlah paket) dicari dari kartu tempat barisnya
      // berada, bukan dari nomor urut global, supaya paket berisi banyak varian tetap terbaca.
      const kartuBaris = (nomor) => {
        const kotak = isian('Produk baris ' + nomor);
        return kotak ? kotak.closest('.kaca-dalam') : null;
      };
      const diKartu = (nomor, awalan, cariSisa) => {
        const k = kartuBaris(nomor);
        if (!k) return null;
        return [...k.querySelectorAll('input,select')].find((x) => {
          const a = x.getAttribute('aria-label') || '';
          if (!a.startsWith(awalan)) return false;
          return cariSisa ? a.includes('sisa') : !a.includes('sisa');
        }) || null;
      };
      const kalHari = () => [...document.querySelectorAll('.kalender > button')];
      const kalTerpilih = () => kalHari().find((b) => b.getAttribute('aria-pressed') === 'true');
      const kalBuah = (b) => {
        const s = b.querySelector('.kal-jumlah');
        return s ? bersih(s) : '';
      };
      const namaSaran = (b) => bersih(b.querySelector('.saran-produk-nama'));
      async function isiBaris(nomor, kata, buah, pembeli, format) {
        const kotak = isian('Produk baris ' + nomor);
        const halus = kata.toLowerCase();
        // Baris yang sedang ditulis bisa meninggalkan daftar sarannya terbuka; buka
        // baris berikutnya harus dari nol supaya yang diklik jelas milik baris ini.
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        setNilai(kotak, kata);
        const b = await sampai(() => {
          const k = [...document.querySelectorAll('button[aria-label^="Pilih produk "]')];
          return k.find((x) => namaSaran(x).toLowerCase().includes(halus)) || null;
        }, 10000, 'saran produk ' + kata);
        const nama = namaSaran(b);
        b.click();
        // Kotaknya baru dianggap terisi kalau isinya nama produk sungguhan, bukan ketikan
        // pencarian yang memang sama dengan sebagian nama itu.
        const terpilih = await sampai(() => (kotak.value === nama ? nama : null), 10000, 'produk baris ' + nomor + ' terpilih');
        setNilai(isian('Jumlah barang yang dikirim baris ' + nomor), buah);
        setNilai(diKartu(nomor, 'Pembeli paket'), pembeli);
        await pilihFormat(nomor, format);
        return terpilih;
      }
      // Template paket dipilih lewat isinya, bukan id-nya: id acak tidak boleh ikut dihafal uji.
      async function pilihFormat(nomor, kata) {
        const sel = diKartu(nomor, 'Template paket');
        const opsi = await sampai(
          () => [...sel.options].find((o) => o.text.toLowerCase().includes(kata.toLowerCase())),
          10000,
          'opsi format ' + kata,
        );
        setNilai(sel, opsi.value);
        return sampai(() => (sel.value === opsi.value ? opsi.text.trim() : null), 10000, 'format baris ' + nomor + ' terpilih');
      }
      // Blok sisa baru muncul setelah paket pertama tidak lagi memuat semua barang.
      async function pilihFormatSisa(nomor, kata) {
        const sel = await sampai(() => diKartu(nomor, 'Template paket sisa', true), 10000, 'blok sisa baris ' + nomor);
        const opsi = await sampai(
          () => [...sel.options].find((o) => o.text.toLowerCase().includes(kata.toLowerCase())),
          10000,
          'opsi format sisa ' + kata,
        );
        setNilai(sel, opsi.value);
        return sampai(() => (sel.value === opsi.value ? opsi.text.trim() : null), 10000, 'format sisa baris ' + nomor + ' terpilih');
      }
      const petunjukKirim = (nomor) => {
        const kartu = barisKirim()[nomor - 1];
        const p = [...kartu.querySelectorAll('p.bantuan')].map(bersih).find((t) => t.includes('per paket') || t.includes('template paket'));
        return p || '';
      };
      // Stok bahan packing dibaca dari tabnya sendiri, apa yang dilihat operator.
      async function stokPacking() {
        tombol('Daftar Bahan').click();
        await sampai(() => tombol('Input Bahan Packing'), 20000, 'tab bahan packing ada');
        tombol('Input Bahan Packing').click();
        return sampai(() => {
          const isi = {};
          for (const b of barisBahan()) {
            const k = [...b.children].map(bersih);
            if (k[2] && k[2].startsWith('PKG-')) isi[k[2]] = k[5];
          }
          return Object.keys(isi).length >= 5 ? isi : null;
        }, 20000, 'daftar bahan packing termuat');
      }
      const isiKirim = (nomor) => {
        const sel = diKartu(nomor, 'Template paket');
        const selSisa = diKartu(nomor, 'Template paket sisa', true);
        return {
          produk: (isian('Produk baris ' + nomor) || {}).value || '',
          buah: (isian('Jumlah barang yang dikirim baris ' + nomor) || {}).value || '',
          harga: (isian('Harga jual per barang baris ' + nomor) || {}).value || '',
          pembeli: (diKartu(nomor, 'Pembeli paket') || {}).value || '',
          paket: (diKartu(nomor, 'Jumlah paket') || {}).value || '',
          format: sel ? sel.options[sel.selectedIndex].text.trim() : '',
          sisaJumlah: (diKartu(nomor, 'Jumlah barang sisa', true) || {}).value || '',
          sisaPaket: (diKartu(nomor, 'Jumlah paket sisa', true) || {}).value || '',
          sisaFormat: selSisa ? selSisa.options[selSisa.selectedIndex].text.trim() : '',
        };
      };
      const barisRekap = () => {
        const judul = [...document.querySelectorAll('h2')].find((h) => h.innerText.includes('Rekap kirim'));
        const isi = judul && judul.closest('section') ? judul.closest('section').querySelector('tbody') : null;
        return isi ? [...isi.querySelectorAll('tr')].map((b) => [...b.children].map(bersih)) : [];
      };
    `

    const kirimCatat = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const sebelum = { paku: await stokBahan('BHN-BBK-05'), kayu: await stokBahan('BHN-KYU-01'), duplex: await stokBahan('BHN-CTK-03') };
      const packingSebelum = await stokPacking();
      await keKirim();

      // Kolom produk ikut diketik: 1 huruf belum menampilkan apa-apa, 2 huruf baru keluar.
      setNilai(isian('Produk baris 1'), 'c');
      await tunggu(400);
      const satuHuruf = [...document.querySelectorAll('button[aria-label^="Pilih produk "]')].length;
      setNilai(isian('Produk baris 1'), 'celengan');
      const kandidat = await sampai(() => {
        const k = [...document.querySelectorAll('button[aria-label^="Pilih produk "]')];
        return k.length ? k.map(bersih) : null;
      }, 10000, 'saran produk muncul');
      const pembandingBahaya = document.createElement('span');
      pembandingBahaya.style.color = 'var(--color-keluar)';
      document.body.appendChild(pembandingBahaya);
      const warnaBahaya = getComputedStyle(pembandingBahaya).color;
      pembandingBahaya.remove();
      const stokSaran = await sampai(() => {
        const k = [...document.querySelectorAll('button[aria-label^="Pilih produk "]')];
        return k.length ? {
          warnaBahaya,
          produk: k.map((b) => {
            const stok = b.querySelector('.saran-produk-stok');
            return {
              nama: namaSaran(b),
              stok: stok ? bersih(stok) : '',
              aria: b.getAttribute('aria-label') || '',
              warna: stok ? getComputedStyle(stok).color : '',
              tinggi: Math.round(b.getBoundingClientRect().height),
            };
          }),
        } : null;
      }, 10000, 'sisa stok pada saran produk muncul');

      // Satu hari satu daftar beberapa barang. Yang dikirim harus yang benar-benar punya
      // stok jadi: Ka'bah 20 cm (produksi 50) dan Celengan Smoke (produksi 10).
      // Dus 30x30 muat 12: 20 barang terisi 1 paket, kelebihan 8 barang membuka blok sisa
      // yang wajib dipilihkan format kedua (Dus 20x20 muat 6 -> 2 paket).
      const produk1 = await isiBaris(1, 'bah 20 cm', '20', 'Bu Rina', 'Dus 30x30');
      const sisa1 = await sampai(() => {
        const j = diKartu(1, 'Jumlah barang sisa', true);
        return j && j.value === '8' ? { jumlah: j.value, paket: diKartu(1, 'Jumlah paket sisa', true).value } : null;
      }, 10000, 'blok sisa 8 barang terbuka');
      const formatSisa1 = await pilihFormatSisa(1, 'Dus 20x20');
      const paket1 = await sampai(() => {
        const utama = diKartu(1, 'Jumlah paket').value;
        const sisa = diKartu(1, 'Jumlah paket sisa', true).value;
        return utama === '1' && sisa === '2' ? utama + '+' + sisa : null;
      }, 10000, 'paket pertama 1 + paket sisa 2 terisi sendiri');
      // Menambah paket pertama sampai seluruh barang tertampung harus menutup blok sisa;
      // menurunkannya lagi membuka sisa 8 barang yang sama.
      setNilai(diKartu(1, 'Jumlah paket'), '2');
      const sisaTertutup = await sampai(
        () => (diKartu(1, 'Jumlah barang sisa', true) ? null : true),
        10000,
        'blok sisa menutup saat paket pertama cukup',
      );
      setNilai(diKartu(1, 'Jumlah paket'), '1');
      await sampai(
        () => {
          const j = diKartu(1, 'Jumlah barang sisa', true);
          return j && j.value === '8' ? true : null;
        },
        10000,
        'blok sisa terbuka lagi setelah paket pertama dikurangi',
      );
      const formatSisaUlang = await pilihFormatSisa(1, 'Dus 20x20');

      // Produk yang terlanjur dipilih boleh diganti tanpa membuang barisnya: saran harus terbuka
      // lagi dan jumlah + pembeli yang sudah diketik tidak boleh ikut hilang.
      const kotak1 = isian('Produk baris 1');
      setNilai(kotak1, 'smoke');
      const saranGanti = await sampai(
        () =>
          [...document.querySelectorAll('button[aria-label^="Pilih produk "]')].find((b) => namaSaran(b).includes('Smoke')) ||
          null,
        10000,
        'saran produk terbuka lagi di baris yang sudah terisi',
      );
      const namaGanti = namaSaran(saranGanti);
      saranGanti.click();
      // Sama seperti mengisi baris: kotaknya baru dihitung berganti kalau isinya nama produk
      // sungguhan, bukan ketikan 'smoke' yang sedang dipakai mencari.
      const produkGanti = await sampai(() => (kotak1.value === namaGanti ? namaGanti : null), 10000, 'produk baris 1 berganti');
      const ikutTetap = isian('Jumlah barang yang dikirim baris 1').value + '/' + diKartu(1, 'Pembeli paket').value;
      setNilai(kotak1, '20 cm');
      const saranBalik = await sampai(
        () => [...document.querySelectorAll('button[aria-label^="Pilih produk "]')].find((b) => namaSaran(b).includes("Ka'bah 20 cm")) || null,
        10000,
        'saran produk terbuka lagi untuk kembali',
      );
      const namaBalik = namaSaran(saranBalik);
      saranBalik.click();
      const produkKembali = await sampai(() => (kotak1.value === namaBalik ? namaBalik : null), 10000, 'produk baris 1 kembali seperti semula');

      tombol('Tambah Barang Kirim').click();
      const duaBaris = await sampai(() => (barisKirim().length === 2 ? 2 : null), 10000, 'baris kedua muncul');
      const produk2 = await isiBaris(2, 'smoke', '5', 'Pak Yoyok', 'Dus 20x20');
      const petunjuk1 = petunjukKirim(1);

      // Judul isian nempel di kartunya sendiri, bukan baris judul yang melayang di atas daftar.
      const labelKirim = await sampai(() => {
        const kartu = barisKirim()[0];
        if (!kartu) return null;
        const judul = [...kartu.querySelectorAll('.label')];
        if (judul.length < 5) return null;
        const melayang = [...document.querySelectorAll('form .label')].filter((l) => !l.closest('.kaca-dalam')).map(bersih);
        const gagal = [];
        const nempel = judul.every((l) => {
          const kotak = l.nextElementSibling;
          if (!kotak) {
            gagal.push({ label: bersih(l), sebab: 'tanpa kendali' });
            return false;
          }
          const kendali = /^(INPUT|SELECT)$/.test(kotak.tagName)
            ? kotak
            : kotak.querySelector('input, select, [role="combobox"]');
          if (!kendali) {
            gagal.push({ label: bersih(l), sebab: 'tanpa input', tag: kotak.tagName });
            return false;
          }
          const seRuas = l.closest('.ruas') === kendali.closest('.ruas') && Boolean(l.closest('.ruas'));
          const sebelum = (l.compareDocumentPosition(kendali) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
          if (!seRuas || !sebelum) {
            gagal.push({ label: bersih(l), sebab: 'lepas dari kendali', seRuas, sebelum });
          }
          return seRuas && sebelum;
        });
        return { jumlah: judul.length, judul: judul.map(bersih), melayang, nempel, gagal };
      }, 15000, 'label kirim terbaca');
      tombol('Simpan data kirim').click();
      const pesanKirim = await sampai(
        () => (alert().includes('25 barang dari 2 produk (4 paket) tercatat') ? alert() : null),
        15000,
        'kirim hari ini tersimpan',
      );

      // Yang dilihat operator: kotak tanggal hari ini berisi totalnya, dan form isian sudah
      // kosong lagi. Daftar yang barusan disimpan dibuka lewat tombol "Muat daftar tersimpan".
      const formKosongSetelahKirim = isian('Produk baris 1').value === '' && barisKirim().length === 1;
      const tombolMuat = await sampai(
        () => (formKosongSetelahKirim ? tombol('Muat daftar tersimpan') : null),
        10000,
        'form kosong dan tombol muat daftar tersimpan muncul',
      );
      tombolMuat.click();
      const kalHariIni = await sampai(() => {
        const k = kalTerpilih();
        return k && kalBuah(k) === '25' ? kalBuah(k) : null;
      }, 15000, 'kalender menandai 25 barang hari ini');
      const chipKirim = await sampai(() => {
        const total = chip('25 barang minggu ini');
        const hari = chip('1 hari ada kirim');
        return total && hari ? { total, hari } : null;
      }, 15000, 'chip minggu terisi');
      const barisTersimpan = await sampai(() => {
        if (barisKirim().length !== 2) return null;
        const dua = [isiKirim(1), isiKirim(2)];
        return dua.every((d) => d.produk && d.buah) ? dua : null;
      }, 15000, 'daftar hari itu dua barang');
      const tombolSimpan = await sampai(() => (tombol('Simpan perubahan') ? bersih(tombol('Simpan perubahan')) : null), 15000, 'tombol ganti jadi Simpan perubahan');
      // Sisa stok yang tampil harus ikut segar setelah kiriman disimpan, bukan angka
      // dari saat halaman pertama dibuka.
      const harapanStok = {
        "Celengan Ka'bah 20 cm": 'Sisa stok: 30 buah',
        'Celengan Smoke': 'Sisa stok: 5 buah',
      };
      setNilai(isian('Produk baris 1'), 'celengan');
      const stokSetelahSimpan = await sampai(() => {
        const k = [...document.querySelectorAll('button[aria-label^="Pilih produk "]')];
        const peta = {};
        for (const nama of Object.keys(harapanStok)) {
          const b = k.find((x) => namaSaran(x) === nama);
          const stok = b ? b.querySelector('.saran-produk-stok') : null;
          if (!stok || bersih(stok) !== harapanStok[nama]) return null;
          peta[nama] = bersih(stok);
        }
        return peta;
      }, 10000, 'sisa stok segar setelah kiriman disimpan');
      isian('Produk baris 1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sampai(() => (!document.querySelector('.saran') ? true : null), 5000, 'saran stok ditutup');
      const adaReturn = barisKirim().every((b, i) => !!kursor(b, 'Return barang baris ' + (i + 1)));

      // Produk dan pembeli yang sama dalam satu hari bukan dua baris, tapi satu baris dinaikkan.
      tombol('Tambah Barang Kirim').click();
      await sampai(() => (barisKirim().length === 3 ? 3 : null), 10000, 'baris ketiga muncul');
      await isiBaris(3, 'bah 20 cm', '1', 'Bu Rina', 'Dus 20x20');
      tombol('Simpan perubahan').click();
      const tolakGanda = await sampai(() => (alert().includes('ditulis dua kali dalam satu hari') ? alert() : null), 15000, 'baris ganda ditolak');
      tombol('Batal').click();
      const bersihLagi = await sampai(() => (barisKirim().length === 2 ? 2 : null), 10000, 'Batal mengembalikan dua baris');

      // Order kembar: baris lengkap disalin, nama pembelinya saja yang kosong, dan salinannya
      // menempel tepat di bawah baris sumber supaya pembeli berikutnya tinggal diketik.
      const salinTombol = await sampai(() => {
        const b = barisKirim()[0];
        return b ? kursor(b, 'Salin baris 1') : null;
      }, 10000, 'tombol salin baris 1');
      salinTombol.click();
      const salinBaru = await sampai(() => (barisKirim().length === 3 ? isiKirim(2) : null), 10000, 'salinan menempel di bawah');
      const salinSumber = isiKirim(1);
      const salinHapus = await sampai(() => {
        const b = barisKirim()[1];
        return b ? kursor(b, 'Buang baris 2') : null;
      }, 10000, 'tombol buang salinan');
      salinHapus.click();
      const salinBersih = await sampai(() => (barisKirim().length === 2 ? 2 : null), 10000, 'salinan terbuang lagi');

      // Muat template paket diperiksakan: 7 barang tidak muat di 1 Dus 20x20 yang cuma menampung 6.
      // Blok sisa otomatis terbuka, lalu jumlah sisanya dikosongkan supaya aturan "muat" yang
      // lama ikut diuji — bukan jalur sisa yang baru.
      tombol('Tambah Barang Kirim').click();
      await sampai(() => (barisKirim().length === 3 ? 3 : null), 10000, 'baris ketiga muncul lagi');
      await isiBaris(3, 'bah 20 cm', '7', 'Bu Kopi', 'Dus 20x20');
      setNilai(diKartu(3, 'Jumlah paket'), '1');
      await sampai(() => (diKartu(3, 'Jumlah barang sisa', true) ? true : null), 10000, 'blok sisa baris 3 terbuka');
      setNilai(diKartu(3, 'Jumlah barang sisa', true), '');
      const petunjukKurang = await sampai(() => (petunjukKirim(3).includes('perlu 2 paket') ? petunjukKirim(3) : null), 10000, 'petunjuk kurang paket');
      tombol('Simpan perubahan').click();
      const tolakMuat = await sampai(() => (alert().includes('butuh paling sedikit 2 paket') ? alert() : null), 15000, 'paket terlalu sedikit ditolak');
      tombol('Batal').click();
      const muatTolakSisa = await sampai(() => (barisKirim().length === 2 ? 2 : null), 10000, 'daftar kembali dua baris');
      // Yang ditolak tidak boleh meninggalkan jejak: kalender tetap menunjukkan 25 barang.
      const kalTolakMuat = await sampai(
        () => (kalBuah(kalTerpilih()) === '25' ? kalBuah(kalTerpilih()) : null),
        10000,
        'kalender masih 25 barang setelah ditolak',
      );

      // Rekap kirim di bawah isian: per barang hari itu, baris terakhir totalnya.
      const rekap = await sampai(() => (barisRekap().length === 3 ? barisRekap() : null), 15000, 'rekap tiga baris');
      // Tanggal yang dibaca operator harus hari-bulan-tahun, bukan urutan Amerika.
      const tanggalLayar = await sampai(() => {
        const judul = [...document.querySelectorAll('h2')].find((h) => h.innerText.includes('Rekap kirim'));
        const sub = judul ? bersih(judul.parentElement.querySelector('p')) : '';
        const d = new Date();
        const rapi = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
        return sub.includes(rapi)
          ? { sub, bahasa: navigator.language, pendek: new Intl.DateTimeFormat(navigator.language, { dateStyle: 'short' }).format(d) }
          : null;
      }, 15000, 'rekap menulis tanggal dd/mm/yyyy');
      // Pencacah saja: mencatat pengiriman tidak boleh memotong stok bahan apa pun.
      const sesudah = { paku: await stokBahan('BHN-BBK-05'), kayu: await stokBahan('BHN-KYU-01'), duplex: await stokBahan('BHN-CTK-03') };
      const packingSesudah = await stokPacking();
      await keKirim();

      // Pindah tanggal di kalender tidak boleh membuang isian yang belum disimpen. Operator sering
      // ngecek hari kemarin di tengah menulis hari ini, jadi isian hari ini harus tetap ada.
      const btnIni = await sampai(() => document.querySelector('.kalender > button.kini'), 15000, 'kotak hari ini ada');
      const btnLain = await sampai(() => kalHari().find((b) => b !== btnIni), 15000, 'kotak tanggal lain ada');
      const kotakTahan = await sampai(() => diKartu(1, 'Pembeli paket'), 15000, 'kotak pembeli paket 1 ada');
      setNilai(kotakTahan, 'Uji Tahan');
      btnLain.click();
      const lainPindah = await sampai(
        () => (((diKartu(1, 'Pembeli paket') || {}).value) === '' ? 'pindah' : null),
        15000,
        'tanggal lain menampilkan daftarnya sendiri',
      );
      btnIni.click();
      const tahan = await sampai(
        () => (((diKartu(1, 'Pembeli paket') || {}).value) === 'Uji Tahan' ? 'Uji Tahan' : null),
        15000,
        'isian yang belum disimpan tetap ada saat balik ke hari ini',
      );
      const btnBatal = await sampai(() => tombol('Batal'), 15000, 'tombol Batal ada');
      btnBatal.click();
      const batalBersih = await sampai(
        () => (((diKartu(1, 'Pembeli paket') || {}).value) === 'Bu Rina' ? 'Bu Rina' : null),
        15000,
        'Batal membuang isian yang belum disimpan',
      );

      const tombolReturn = await sampai(() => {
        const b = barisKirim()[0];
        return b ? kursor(b, 'Return barang baris 1') : null;
      }, 15000, 'tombol Return di baris pertama');
      tombolReturn.click();
      const lompat = await sampai(
        () => (isian('Kiriman untuk return').value.includes('Bu Rina') ? isian('Kiriman untuk return').value : null),
        20000,
        'Data Return terbuka dengan kiriman terpilih',
      );
      const pesanLompat = await sampai(() => (alert().includes('Catat return sebagai barang jadi utuh') ? alert() : null), 10000, 'petunjuk return utuh muncul');
      const buahTerisi = isian('Jumlah barang return').value;
      return {
        ok: true, sebelum, sesudah, packingSebelum, packingSesudah, satuHuruf, kandidat, stokSaran, stokSetelahSimpan, produk1, produk2, paket1,
        sisa1, formatSisa1, sisaTertutup, formatSisaUlang, produkGanti, ikutTetap, produkKembali,
        petunjuk1, duaBaris, pesanKirim, formKosongSetelahKirim, kalHariIni, chipKirim, barisTersimpan, tombolSimpan, adaReturn, tolakGanda,
        bersihLagi, petunjukKurang, tolakMuat, muatTolakSisa, kalTolakMuat, lompat, pesanLompat, buahTerisi, rekap, tanggalLayar, labelKirim,
        lainPindah, tahan, batalBersih, salinBaru, salinSumber, salinBersih,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_KIRIM_CATAT ' + JSON.stringify(kirimCatat))
    if (!kirimCatat.ok) throw new Error('catat pengiriman gagal: ' + kirimCatat.pesan + ' ' + (kirimCatat.potongan || ''))
    if (kirimCatat.satuHuruf !== 0) throw new Error('satu huruf sudah menampilkan daftar produk: ' + kirimCatat.satuHuruf)
    if (!kirimCatat.kandidat.every((t) => t.includes('Celengan')))
      throw new Error('saran produk tidak hanya yang cocok: ' + kirimCatat.kandidat.join(' | '))
    const petaStokSaran = new Map(kirimCatat.stokSaran.produk.map((s) => [s.nama, s]))
    for (const [nama, jumlah] of [["Celengan Ka'bah 20 cm", 50], ['Celengan Smoke', 10]]) {
      const saran = petaStokSaran.get(nama)
      if (!saran || saran.stok !== `Sisa stok: ${jumlah} buah`)
        throw new Error('sisa stok awal salah untuk ' + nama + ': ' + JSON.stringify(saran))
      if (!saran.aria.includes(`sisa stok ${jumlah} buah`))
        throw new Error('label aksesibel tidak memuat sisa stok: ' + saran.aria)
      if (saran.tinggi < 44)
        throw new Error('target sentuh saran produk kurang dari 44px: ' + JSON.stringify(saran))
    }
    const stokNol = kirimCatat.stokSaran.produk.find((s) => s.stok === 'Sisa stok: 0 buah')
    if (!stokNol || stokNol.warna !== kirimCatat.stokSaran.warnaBahaya)
      throw new Error('stok kosong tidak ditandai dengan warna bahaya: ' + JSON.stringify(stokNol))
    for (const [nama, stok] of Object.entries(kirimCatat.stokSetelahSimpan)) {
      if (stok !== (nama === 'Celengan Smoke' ? 'Sisa stok: 5 buah' : 'Sisa stok: 30 buah'))
        throw new Error('sisa stok tidak segar setelah simpan untuk ' + nama + ': ' + stok)
    }
    if (!kirimCatat.labelKirim.nempel || kirimCatat.labelKirim.melayang.length)
      throw new Error('label isian kirim tidak nempel di kotaknya: ' + JSON.stringify(kirimCatat.labelKirim))
    if (
      kirimCatat.labelKirim.judul.join('|') !==
      'Pembeli|Produk|Jumlah barang yang dikirim|Harga jual per barang (Rp)|Template paket|Jumlah paket|Jumlah barang sisa|Template paket sisa|Jumlah paket sisa'
    )
      throw new Error('judul isian kirim salah: ' + kirimCatat.labelKirim.judul.join(' | '))
    if (kirimCatat.lainPindah !== 'pindah')
      throw new Error('pindah tanggal tidak menampilkan daftar hari yang diklik: ' + kirimCatat.lainPindah)
    if (kirimCatat.tahan !== 'Uji Tahan')
      throw new Error('isian yang belum disimpan hilang saat pindah tanggal: ' + JSON.stringify(kirimCatat.tahan))
    if (kirimCatat.batalBersih !== 'Bu Rina')
      throw new Error('Batal tidak membuang isian yang belum disimpan: ' + kirimCatat.batalBersih)
    if (!kirimCatat.salinBaru)
      throw new Error('tombol Salin baris tidak menghasilkan salinan: ' + JSON.stringify(kirimCatat.salinBaru))
    if (
      kirimCatat.salinBaru.produk !== "Celengan Ka'bah 20 cm" ||
      kirimCatat.salinBaru.buah !== '20' ||
      kirimCatat.salinBaru.paket !== '1' ||
      !kirimCatat.salinBaru.format.includes('Dus 30x30')
    )
      throw new Error('salinan tidak menyalin produk/jumlah/paket: ' + JSON.stringify(kirimCatat.salinBaru))
    if (
      kirimCatat.salinBaru.sisaJumlah !== '8' ||
      kirimCatat.salinBaru.sisaPaket !== '2' ||
      !kirimCatat.salinBaru.sisaFormat.includes('Dus 20x20')
    )
      throw new Error('blok sisa tidak ikut tersalin: ' + JSON.stringify(kirimCatat.salinBaru))
    if (kirimCatat.salinBaru.pembeli !== '')
      throw new Error('nama pembeli ikut tersalin, seharusnya dikosongkan: ' + kirimCatat.salinBaru.pembeli)
    if (kirimCatat.salinSumber.pembeli !== 'Bu Rina')
      throw new Error('baris sumber ikut berubah setelah disalin: ' + JSON.stringify(kirimCatat.salinSumber))
    if (kirimCatat.salinBersih !== 2) throw new Error('salinan tidak bisa dibuang lagi setelah dipakai')
    if (kirimCatat.produk1 !== "Celengan Ka'bah 20 cm") throw new Error('produk baris 1 salah: ' + kirimCatat.produk1)
    if (kirimCatat.produk2 !== 'Celengan Smoke') throw new Error('produk baris 2 salah: ' + kirimCatat.produk2)
    if (kirimCatat.produkGanti !== 'Celengan Smoke')
      throw new Error('produk lama tidak bisa diganti di baris yang sudah terisi: ' + kirimCatat.produkGanti)
    if (kirimCatat.ikutTetap !== '20/Bu Rina')
      throw new Error('jumlah + pembeli ikut hilang saat produk diganti: ' + kirimCatat.ikutTetap)
    if (kirimCatat.produkKembali !== "Celengan Ka'bah 20 cm")
      throw new Error('produk tidak bisa dipilih ulang: ' + kirimCatat.produkKembali)
    if (!kirimCatat.pesanKirim.includes('25 barang dari 2 produk (4 paket) tercatat'))
      throw new Error('pesan simpan kirim salah: ' + kirimCatat.pesanKirim)
    if (!kirimCatat.formKosongSetelahKirim)
      throw new Error('form kirim tidak dikosongkan setelah tersimpan')
    if (kirimCatat.paket1 !== '1+2')
      throw new Error('paket pertama + paket sisa tidak terisi sendiri jadi 1+2: ' + kirimCatat.paket1)
    if (!kirimCatat.sisa1 || kirimCatat.sisa1.jumlah !== '8')
      throw new Error('sisa barang tidak dihitung 8: ' + JSON.stringify(kirimCatat.sisa1))
    if (!kirimCatat.formatSisa1.includes('Dus 20x20'))
      throw new Error('template paket sisa tidak bisa dipilih: ' + kirimCatat.formatSisa1)
    if (kirimCatat.sisaTertutup !== true)
      throw new Error('blok sisa tidak menutup saat paket pertama ditambah')
    if (!kirimCatat.formatSisaUlang.includes('Dus 20x20'))
      throw new Error('format sisa tidak bisa dipilih ulang setelah blok dibuka lagi: ' + kirimCatat.formatSisaUlang)
    if (!kirimCatat.petunjuk1.includes('Kardus Box 30x30x30') || !kirimCatat.petunjuk1.includes('per paket'))
      throw new Error('petunjuk bekal paket tidak menyebut isi dusnya: ' + kirimCatat.petunjuk1)
    if (kirimCatat.kalHariIni !== '25') throw new Error('kalender tidak menandai 25 barang: ' + kirimCatat.kalHariIni)
    if (kirimCatat.chipKirim.total !== '25 barang minggu ini' || kirimCatat.chipKirim.hari !== '1 hari ada kirim')
      throw new Error('chip minggu salah: ' + JSON.stringify(kirimCatat.chipKirim))
    if (
      kirimCatat.barisTersimpan[0].produk !== "Celengan Ka'bah 20 cm" ||
      kirimCatat.barisTersimpan[0].buah !== '20' ||
      kirimCatat.barisTersimpan[0].pembeli !== 'Bu Rina'
    )
      throw new Error('baris pertama hari itu tidak sama dengan yang disimpan: ' + JSON.stringify(kirimCatat.barisTersimpan[0]))
    if (
      kirimCatat.barisTersimpan[1].produk !== 'Celengan Smoke' ||
      kirimCatat.barisTersimpan[1].buah !== '5' ||
      kirimCatat.barisTersimpan[1].pembeli !== 'Pak Yoyok'
    )
      throw new Error('baris kedua hari itu tidak sama dengan yang disimpan: ' + JSON.stringify(kirimCatat.barisTersimpan[1]))
    if (kirimCatat.tombolSimpan !== 'Simpan perubahan') throw new Error('tombol simpan hari yang sudah ada salah: ' + kirimCatat.tombolSimpan)
    if (kirimCatat.adaReturn !== true) throw new Error('tombol Return per barang tidak muncul di semua baris')
    if (!kirimCatat.tolakGanda.includes("Ka'bah 20 cm"))
      throw new Error('penolakan baris ganda tidak menyebut barang yang mana: ' + kirimCatat.tolakGanda)
    if (kirimCatat.bersihLagi !== 2) throw new Error('Batal tidak mengembalikan daftar hari itu')
    if (
      kirimCatat.barisTersimpan[0].paket !== '1' ||
      !kirimCatat.barisTersimpan[0].format.includes('Dus 30x30') ||
      kirimCatat.barisTersimpan[0].sisaJumlah !== '8' ||
      kirimCatat.barisTersimpan[0].sisaPaket !== '2' ||
      !kirimCatat.barisTersimpan[0].sisaFormat.includes('Dus 20x20') ||
      kirimCatat.barisTersimpan[1].paket !== '1' ||
      !kirimCatat.barisTersimpan[1].format.includes('Dus 20x20')
    )
      throw new Error('template paket hari itu tidak sama dengan yang disimpan: ' + JSON.stringify(kirimCatat.barisTersimpan))
    // Bekal satu paket Dus 30x30 + dua paket sisa Dus 20x20 + satu paket Dus 20x20 keluar dari
    // stok packing: DUS01 3, DUS02 1, BLB 0,15, LAK 0,7, LBL 0,015 (0,003 x 3 + 0,006).
    const potongPacking = {
      'PKG-DUS-01': '147',
      'PKG-DUS-02': '89',
      'PKG-BLB-01': '119,85',
      'PKG-LKB-01': '17,3',
      'PKG-LBL-01': '0,985',
    }
    for (const [kode, sisa] of Object.entries(potongPacking)) {
      if (kirimCatat.packingSesudah[kode] !== sisa)
        throw new Error(
          'stok bahan packing ' + kode + ' salah: ' + kirimCatat.packingSebelum[kode] + ' -> ' + kirimCatat.packingSesudah[kode] + ', seharusnya ' + sisa,
        )
    }
    if (!kirimCatat.petunjukKurang.includes('perlu 2 paket'))
      throw new Error('petunjuk paket kurang tidak menyebutkan angka yang benar: ' + kirimCatat.petunjukKurang)
    if (!kirimCatat.tolakMuat.includes('muat 6 barang') || !kirimCatat.tolakMuat.includes('butuh paling sedikit 2 paket'))
      throw new Error('penolakan muat paket tidak menyebut muatnya: ' + kirimCatat.tolakMuat)
    if (kirimCatat.muatTolakSisa !== 2) throw new Error('Batal setelah muat ditolak tidak membersihkan baris')
    if (kirimCatat.kalTolakMuat !== '25')
      throw new Error('kirim yang ditolak sempat mengubah kalender: ' + kirimCatat.kalTolakMuat)
    for (const k of ['paku', 'kayu', 'duplex']) {
      if (kirimCatat.sebelum[k] !== kirimCatat.sesudah[k])
        throw new Error('mencatat pengiriman memotong stok bahan ' + k + ': ' + kirimCatat.sebelum[k] + ' -> ' + kirimCatat.sesudah[k])
    }
    if (!kirimCatat.lompat.includes('Bu Rina')) throw new Error('tombol Return tidak membawa kirimannya: ' + kirimCatat.lompat)
    if (!kirimCatat.pesanLompat.includes('Catat return sebagai barang jadi utuh'))
      throw new Error('lompat dari daftar kirim tidak menyebut return utuh: ' + kirimCatat.pesanLompat)
    if (kirimCatat.buahTerisi !== '20') throw new Error('jumlah barang return tidak terisi sendiri: ' + kirimCatat.buahTerisi)
    const rekap1 = kirimCatat.rekap[0]
    const rekap2 = kirimCatat.rekap[1]
    const rekapTotal = kirimCatat.rekap[2]
    if (rekap1.length !== 8)
      throw new Error('rekap belum punya kolom HPP dan omset: ' + JSON.stringify(rekap1))
    if (
      rekap1[1] !== 'Dus 30x30 × 1 + Dus 20x20 × 2' ||
      rekap1[2] !== "Celengan Ka'bah 20 cm · 20 barang" ||
      rekap1[3] !== '20' ||
      rekap1[4] !== 'Rp.302.991,6' ||
      rekap1[5] !== 'Rp.400.000' ||
      rekap1[6] !== 'Bu Rina' ||
      rekap1[7] !== '—'
    )
      throw new Error('rekap baris 1 salah: ' + JSON.stringify(rekap1))
    if (
      rekap2[1] !== 'Dus 20x20 × 1' ||
      rekap2[2] !== 'Celengan Smoke · 5 barang' ||
      rekap2[3] !== '5' ||
      rekap2[4] !== 'Rp.64.363,5' ||
      rekap2[5] !== 'Rp.75.000' ||
      rekap2[6] !== 'Pak Yoyok' ||
      rekap2[7] !== '—'
    )
      throw new Error('rekap baris 2 salah: ' + JSON.stringify(rekap2))
    if (
      rekapTotal[1] !== '4 paket' ||
      rekapTotal[2] !== 'Total 2 paket · 2 varian' ||
      rekapTotal[3] !== '25' ||
      rekapTotal[4] !== 'Rp.367.355,1' ||
      rekapTotal[5] !== 'Rp.475.000' ||
      rekapTotal[7] !== '0'
    )
      throw new Error('baris total rekap salah: ' + JSON.stringify(rekapTotal))
    if (!kirimCatat.tanggalLayar.bahasa.startsWith('id'))
      throw new Error('bahasa antarmuka bukan Indonesia: ' + kirimCatat.tanggalLayar.bahasa)
    const potonganTanggal = kirimCatat.tanggalLayar.pendek.split('/')
    const hariIniUji = new Date()
    if (Number(potonganTanggal[0]) !== hariIniUji.getDate() || Number(potonganTanggal[1]) !== hariIniUji.getMonth() + 1)
      throw new Error('tanggal pendek tidak diawali hari: ' + kirimCatat.tanggalLayar.pendek)

    // Layar daftar kirim harian: kalender tujuh hari di atas, baris barang hari itu di bawah.
    await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await keKirim();
      await sampai(() => (barisKirim().length === 2 ? true : null), 15000, 'daftar hari itu terlihat');
    })()`)
    await tunggu(700)
    await geserBingkai(jendela)
    const gambarKirim = await jendela.webContents.capturePage()
    const pngKirim = gambarKirim.toPNG()
    const keluarKirim = keluar.replace(/\.png$/i, '-kirim.png')
    if (pngKirim.length > 1000) fs.writeFileSync(keluarKirim, pngKirim)
    console.log('SMOKE_DEMO_LAYAR_KIRIM ' + keluarKirim + ' ukuran=' + pngKirim.length)

    // Pilihan produk tetap terbaca dan bisa disentuh pada layar 390px. Panel saran tidak
    // boleh meluber keluar kartu atau membuat seluruh halaman bergulir ke samping.
    const debugStok = jendela.webContents.debugger
    let stokMobile
    debugStok.attach('1.1')
    try {
      await debugStok.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await tunggu(400)
      stokMobile = await jendela.webContents.executeJavaScript(`(async () => {
        ${alat}
        setNilai(isian('Produk baris 1'), 'celengan');
        await sampai(() => document.querySelector('.saran button[aria-label^="Pilih produk "]'), 10000, 'saran stok terbuka di layar sempit');
        const panel = document.querySelector('.saran');
        const r = panel.getBoundingClientRect();
        const hasil = {
          lebar: window.innerWidth,
          dokumen: document.documentElement.scrollWidth,
          badan: document.body.scrollWidth,
          panel: { kiri: Math.round(r.left), kanan: Math.round(r.right) },
          tombol: [...panel.querySelectorAll('button[aria-label^="Pilih produk "]')].map((b) => Math.round(b.getBoundingClientRect().height)),
        };
        isian('Produk baris 1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await sampai(() => (!document.querySelector('.saran') ? true : null), 5000, 'saran stok mobile ditutup');
        return hasil;
      })()`)
    } finally {
      await debugStok.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {})
      debugStok.detach()
    }
    console.log('SMOKE_DEMO_STOK_MOBILE ' + JSON.stringify(stokMobile))
    if (stokMobile.dokumen > stokMobile.lebar + 1 || stokMobile.badan > stokMobile.lebar + 1)
      throw new Error('halaman meluber ke samping saat saran stok dibuka: ' + JSON.stringify(stokMobile))
    if (stokMobile.panel.kiri < -1 || stokMobile.panel.kanan > stokMobile.lebar + 1)
      throw new Error('panel saran stok meluber keluar layar: ' + JSON.stringify(stokMobile.panel))
    if (stokMobile.tombol.some((tinggi) => tinggi < 44))
      throw new Error('target sentuh saran stok mobile kurang dari 44px: ' + JSON.stringify(stokMobile.tombol))

    // Faktur harian harus memuat semua kiriman pada tanggal yang dipilih, memakai harga yang
    // disimpan per baris. Tombol cetak diuji tanpa membuka dialog cetak asli Windows.
    await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await keKirim();
      await sampai(() => tombol('Cetak faktur'), 15000, 'tombol Cetak faktur ada');
      tombol('Cetak faktur').click();
      await sampai(() => document.querySelector('.faktur-dialog[open]'), 15000, 'pratinjau faktur terbuka');
      window.__smokePrintAsli = window.print;
      window.__smokePrint = 0;
      window.print = () => { window.__smokePrint += 1; };
    })()`)
    await tunggu(500)
    await geserBingkai(jendela)
    const gambarFaktur = await jendela.webContents.capturePage()
    const pngFaktur = gambarFaktur.toPNG()
    const keluarFaktur = keluar.replace(/\.png$/i, '-faktur.png')
    if (pngFaktur.length > 1000) fs.writeFileSync(keluarFaktur, pngFaktur)
    console.log('SMOKE_DEMO_LAYAR_FAKTUR ' + keluarFaktur + ' ukuran=' + pngFaktur.length)

    const fakturDemo = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const dialog = document.querySelector('.faktur-dialog[open]');
      const tombolDialog = (label) => [...dialog.querySelectorAll('button')].find((b) => bersih(b).includes(label));
      const baris = [...dialog.querySelectorAll('.faktur-tabel tbody tr')].map((tr) =>
        [...tr.children].map(bersih),
      );
      const pembeli = bersih(dialog.querySelector('.faktur-pembeli'));
      const total = bersih(dialog.querySelector('.faktur-tabel tfoot td:last-child'));
      const jumlah = bersih(dialog.querySelector('.faktur-tabel tfoot td:nth-child(2)'));
      const nomor = bersih(dialog.querySelector('.faktur-nomor strong'));
      const d = new Date();
      const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
      const nomorBenar = nomor === 'NS-' + ymd;
      const teksDialog = bersih(dialog);

      tombolDialog('Cetak faktur').click();
      await sampai(() => window.__smokePrint === 1, 5000, 'tombol cetak memanggil window.print');
      tombolDialog('Tutup').click();
      await sampai(() => !document.querySelector('.faktur-dialog[open]'), 5000, 'Tutup menutup faktur');

      tombol('Cetak faktur').click();
      await sampai(() => document.querySelector('.faktur-dialog[open]'), 5000, 'faktur dibuka lagi');
      document.querySelector('.faktur-dialog[open]').dispatchEvent(new Event('cancel', { cancelable: true }));
      await sampai(() => !document.querySelector('.faktur-dialog[open]'), 5000, 'cancel menutup faktur');

      tombol('Cetak faktur').click();
      await sampai(() => document.querySelector('.faktur-dialog[open]'), 5000, 'faktur dibuka untuk cek layar');
      return { teks: teksDialog, pembeli, total, jumlah, nomor, nomorBenar, baris, print: window.__smokePrint };
    })()`)
    console.log('SMOKE_DEMO_FAKTUR ' + JSON.stringify(fakturDemo))
    if (!fakturDemo.teks.includes('Pratinjau faktur') || !fakturDemo.teks.includes('Faktur penjualan'))
      throw new Error('judul pratinjau faktur salah: ' + fakturDemo.teks)
    if (!fakturDemo.nomorBenar) throw new Error('nomor faktur tidak mengikuti tanggal kirim: ' + fakturDemo.nomor)
    if (!fakturDemo.pembeli.includes('Bu Rina') || !fakturDemo.pembeli.includes('Pak Yoyok'))
      throw new Error('faktur tidak memuat semua pembeli hari itu: ' + fakturDemo.pembeli)
    if (fakturDemo.baris.length !== 2) throw new Error('faktur tidak memuat semua kiriman: ' + JSON.stringify(fakturDemo.baris))
    if (
      fakturDemo.baris[0].join('|') !== "1|Celengan Ka'bah 20 cm|Bu Rina|20|Rp.20.000|Rp.400.000" ||
      fakturDemo.baris[1].join('|') !== '2|Celengan Smoke|Pak Yoyok|5|Rp.15.000|Rp.75.000'
    )
      throw new Error('baris faktur atau harga beku salah: ' + JSON.stringify(fakturDemo.baris))
    if (fakturDemo.jumlah !== '25' || fakturDemo.total !== 'Rp.475.000')
      throw new Error('total faktur salah: jumlah=' + fakturDemo.jumlah + ' total=' + fakturDemo.total)
    if (fakturDemo.print !== 1) throw new Error('tombol cetak faktur tidak memanggil window.print')

    // Cek layar sempit dan media cetak lewat CDP Chromium, tanpa menambah dependensi browser.
    const debug = jendela.webContents.debugger
    debug.attach('1.1')
    try {
      await debug.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await tunggu(400)
      const fakturMobile = await jendela.webContents.executeJavaScript(`(() => {
        const dialog = document.querySelector('.faktur-dialog[open]');
        const gulir = dialog.querySelector('.faktur-tabel-gulir');
        return {
          lebar: window.innerWidth,
          dokumen: document.documentElement.scrollWidth,
          badan: document.body.scrollWidth,
          dialog: dialog.getBoundingClientRect().width,
          tabel: { lebar: gulir.clientWidth, isi: gulir.scrollWidth, overflow: getComputedStyle(gulir).overflowX },
          tombol: [...dialog.querySelectorAll('.faktur-aksi button')].map((b) => {
            const r = b.getBoundingClientRect();
            return { label: b.innerText.trim(), lebar: r.width, tinggi: r.height };
          }),
        };
      })()`)
      await debug.sendCommand('Emulation.clearDeviceMetricsOverride')
      await debug.sendCommand('Emulation.setEmulatedMedia', { media: 'print' })
      await tunggu(400)
      const fakturPrint = await jendela.webContents.executeJavaScript(`(() => {
        const shell = document.querySelector('.app-shell');
        const aksi = document.querySelector('.faktur-aksi');
        const kertas = document.querySelector('.faktur-kertas');
        const gulir = document.querySelector('.faktur-tabel-gulir');
        return {
          shell: shell ? getComputedStyle(shell).display : 'tidak ada',
          aksi: aksi ? getComputedStyle(aksi).display : 'tidak ada',
          kertas: kertas ? getComputedStyle(kertas).display : 'tidak ada',
          gulir: gulir ? getComputedStyle(gulir).overflowX : 'tidak ada',
        };
      })()`)
      await debug.sendCommand('Emulation.setEmulatedMedia', { media: '' })
      console.log('SMOKE_DEMO_FAKTUR_MOBILE ' + JSON.stringify(fakturMobile))
      console.log('SMOKE_DEMO_FAKTUR_PRINT ' + JSON.stringify(fakturPrint))
      if (fakturMobile.dokumen > fakturMobile.lebar + 1 || fakturMobile.badan > fakturMobile.lebar + 1)
        throw new Error('halaman meluber ke samping pada layar sempit: ' + JSON.stringify(fakturMobile))
      if (fakturMobile.dialog > fakturMobile.lebar + 1)
        throw new Error('dialog faktur lebih lebar dari layar: ' + JSON.stringify(fakturMobile))
      if (fakturMobile.tabel.overflow !== 'auto' || fakturMobile.tabel.isi <= fakturMobile.tabel.lebar)
        throw new Error('tabel faktur tidak bergulir di dalam kotaknya: ' + JSON.stringify(fakturMobile.tabel))
      if (fakturMobile.tombol.some((b) => b.lebar < 44 || b.tinggi < 44))
        throw new Error('target sentuh faktur kurang dari 44px: ' + JSON.stringify(fakturMobile.tombol))
      if (fakturPrint.shell !== 'none' || fakturPrint.aksi !== 'none' || fakturPrint.kertas !== 'block' || fakturPrint.gulir !== 'visible')
        throw new Error('CSS cetak faktur salah: ' + JSON.stringify(fakturPrint))
    } finally {
      await debug.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {})
      await debug.sendCommand('Emulation.setEmulatedMedia', { media: '' }).catch(() => {})
      debug.detach()
    }
    await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      if (window.__smokePrintAsli) window.print = window.__smokePrintAsli;
      delete window.__smokePrint;
      delete window.__smokePrintAsli;
      const dialog = document.querySelector('.faktur-dialog[open]');
      if (dialog) [...dialog.querySelectorAll('button')].find((b) => bersih(b).includes('Tutup')).click();
      await sampai(() => !document.querySelector('.faktur-dialog[open]'), 5000, 'faktur ditutup setelah cek');
    })()`)

    // --- Tahap D: tab Template Paket — daftar, buat, dan jaga format yang sudah terpakai ---
    const paketFormat = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await kePaket();
      // Wizard dan daftar sama-sama punya tabel; yang dibaca di bawah selalu tabel daftarnya.
      const tabelFormat = () => {
        const judul = [...document.querySelectorAll('h2')].find((h) => h.innerText.includes('Daftar template paket'));
        const kotak = judul ? judul.closest('section') : null;
        return kotak ? kotak.querySelector('table.tabel') : null;
      };
      const barisPaket = () => [...tabelFormat().querySelectorAll('tbody tr')];
      const teksPaket = () => barisPaket().map(bersih);
      const judul = await sampai(() => (tabelFormat() ? tabelFormat().querySelector('thead').textContent : null), 20000, 'daftar template paket termuat');
      const campuran = await sampai(() => teksPaket().find((t) => t.includes('Dus Besar + Isi Dus Kecil')) || null, 15000, 'format dua dus muncul');
      const terpakai = await sampai(() => teksPaket().find((t) => t.includes('3 Dus 30x30')) || null, 15000, 'format terpakai tercatat');

      // Alur wizard: kategori dulu, baru bahan packing kategori itu di-centang dan dikunci.
      const pakaiKategori = async (kat) => {
        const sel = pilih('Kategori bahan kemasan');
        const opsi = await sampai(() => [...sel.options].find((o) => o.text === kat), 10000, 'kategori ' + kat);
        setNilai(sel, opsi.value);
        return sampai(() => (sel.value === opsi.value ? kat : null), 10000, 'kategori ' + kat + ' terpilih');
      };
      const isiCentang = async (nama, jumlah) => {
        const k = document.querySelector('input[aria-label="Centang ' + nama + '"]');
        if (!k.checked) k.click();
        await sampai(() => (k.checked ? true : null), 10000, 'centang ' + nama);
        setNilai(isian('Jumlah ' + nama + ' untuk 1 paket'), jumlah);
        return sampai(() => (isian('Jumlah ' + nama + ' untuk 1 paket').value === jumlah ? true : null), 10000, 'jumlah ' + nama);
      };
      const kunciBekal = async (nama, jumlah) => {
        tombol('Pilih Bahan').click();
        const masuk = await sampai(() => {
          const e = isian('Jumlah ' + nama + ' di 1 paket');
          return e && e.value === jumlah ? true : null;
        }, 15000, nama + ' masuk tabel bekal');
        const keluar = await sampai(() => (document.querySelector('input[aria-label="Centang ' + nama + '"]') ? null : true), 15000, nama + ' hilang dari calon');
        const pesan = await sampai(() => (alert().includes('masuk daftar') ? alert() : null), 10000, 'petunjuk bekal masuk');
        return masuk && keluar && pesan;
      };
      setNilai(isian('Nama template paket'), 'Paket Smoke Uji');
      setNilai(isian('Muat berapa barang dalam satu paket'), '3');
      await pakaiKategori('Dus');
      await isiCentang('Kardus Box 20x20x20', '1');
      await kunciBekal('Kardus Box 20x20x20', '1');
      await pakaiKategori('Perekat');
      // Lakban dicentang saja dulu: jumlah untuk 1 paket harus terisi sendiri dari isian
      // "1 roll untuk berapa paket" di Input Bahan Packing (seed demo: 4 paket, jadi 0,25).
      const centangLakban = document.querySelector('input[aria-label="Centang Lakban Cokelat 2 inch"]');
      if (!centangLakban.checked) centangLakban.click();
      const isiOtomatis = await sampai(() => {
        const e = isian('Jumlah Lakban Cokelat 2 inch untuk 1 paket');
        return e && e.value === '0,25' ? e.value : null;
      }, 10000, 'lakban terisi sendiri 0,25');
      await isiCentang('Lakban Cokelat 2 inch', '0,5');
      await kunciBekal('Lakban Cokelat 2 inch', '0,5');
      const bekalChip = await sampai(() => chip('2 bekal'), 10000, 'chip bekal');
      const biayaBekal = await sampai(() => {
        const t = [...document.querySelectorAll('.bantuan')].map(bersih).find((x) => x.endsWith('per paket.'));
        return t || null;
      }, 10000, 'ringkasan biaya bekal');
      tombol('Simpan template paket').click();
      const pesanPaket = await sampai(() => (alert().includes('Paket Smoke Uji') ? alert() : null), 15000, 'template paket tersimpan');
      const masukDaftar = await sampai(() => teksPaket().find((t) => t.includes('Paket Smoke Uji')) || null, 15000, 'format baru muncul di daftar');

      // Format yang baru saja dibuat harus langsung bisa dipilih di tab Daftar Kirim. Tab
      // berpindah tanpa menyusun ulang halaman, jadi daftar format milik halaman ini ikut
      // terpakai — kalau tidak disegarkan, operator melihat formatnya hilang.
      await keKirim();
      const opsiSetelahBuat = await sampai(
        () => (diKartu(1, 'Template paket') ? [...diKartu(1, 'Template paket').options].map((o) => o.text.trim()) : null),
        15000,
        'dropdown kirim terbuka lagi',
      );
      const pakaiBaru = opsiSetelahBuat.some((t) => t.startsWith('Paket Smoke Uji'));
      // Menyegarkan daftar format tidak boleh menghapus baris kirim yang belum disimpan.
      setNilai(isian('Jumlah barang yang dikirim baris 1'), '7');
      await kePaket();

      // Nama ganda ditolak, dan pesannya menyebut nama yang sudah ada. Formnya sudah dibersihkan
      // setelah menyimpan, jadi bekalnya ditulis lagi.
      setNilai(isian('Nama template paket'), 'Dus 20x20');
      setNilai(isian('Muat berapa barang dalam satu paket'), '4');
      await pakaiKategori('Dus');
      await isiCentang('Kardus Box 20x20x20', '1');
      await kunciBekal('Kardus Box 20x20x20', '1');
      tombol('Simpan template paket').click();
      const tolakGanda = await sampai(() => (alert().includes('sudah ada') ? alert() : null), 15000, 'nama format ganda ditolak');

      // Kotak jumlah yang dikosongkan harus ditolak di tempat. Dulu NaN lolos karena
      // "NaN <= 0" itu false, bekal tanpa angka masuk daftar, dan database menolaknya dengan
      // pesan Inggris — formatnya sendiri sudah terlanjur dibuat tanpa bekal apa pun.
      const namaBekalKosong = 'Kardus Box 30x30x30';
      await pakaiKategori('Dus');
      const calonKosong = await sampai(
        () => document.querySelector('input[aria-label="Centang ' + namaBekalKosong + '"]'),
        10000,
        'calon bekal ' + namaBekalKosong,
      );
      if (!calonKosong.checked) calonKosong.click();
      await sampai(() => (calonKosong.checked ? true : null), 10000, 'centang bekal kosong');
      const kotakJumlah = isian('Jumlah ' + namaBekalKosong + ' untuk 1 paket');
      setNilai(kotakJumlah, '');
      await sampai(() => (kotakJumlah.value === '' ? true : null), 10000, 'jumlah bekal dikosongkan');
      const bekalSebelum = [...document.querySelectorAll('input[aria-label^="Jumlah "][aria-label$=" di 1 paket"]')].length;
      tombol('Pilih Bahan').click();
      const tolakKosong = await sampai(() => (alert().includes('belum ditulis') ? alert() : null), 10000, 'bekal kosong ditolak');
      const bekalSesudah = [...document.querySelectorAll('input[aria-label^="Jumlah "][aria-label$=" di 1 paket"]')].length;
      const calonTetap = document.querySelector('input[aria-label="Centang ' + namaBekalKosong + '"]') ? 1 : 0;

      // Tombol Ubah belum pernah ditekan di uji mana pun, padahal jalur inilah yang menulis nama
      // lebih dulu lalu menyusun ulang bekalnya. Bekal format contoh harus ikut terbawa ke form.
      const targetUbah = await sampai(() => {
        const b = barisPaket().find((x) => x.innerText.includes('Paket Smoke Uji'));
        return b ? kursor(b, 'Ubah ') : null;
      }, 15000, 'tombol ubah format uji');
      targetUbah.click();
      const bekalUbah = await sampai(() => {
        const n = [...document.querySelectorAll('input[aria-label^="Jumlah "][aria-label$=" di 1 paket"]')].length;
        return n === 2 ? 2 : null;
      }, 15000, 'bekal lama terbawa ke form ubah');
      setNilai(isian('Nama template paket'), 'Paket Smoke Ubah');
      tombol('Simpan perubahan').click();
      const pesanUbah = await sampai(
        () => (alert().includes('Paket Smoke Ubah') && alert().includes('diperbarui') ? alert() : null),
        15000,
        'format uji diperbarui',
      );
      const daftarUbah = await sampai(() => teksPaket().find((t) => t.includes('Paket Smoke Ubah')) || null, 15000, 'nama baru muncul di daftar');

      // Format yang sudah dipakai baris kirim tidak boleh dihapus dari layar ini.
      const targetPakai = await sampai(() => {
        const b = barisPaket().find((x) => x.innerText.includes('Dus 30x30'));
        return b ? kursor(b, 'Hapus ') : null;
      }, 15000, 'tombol hapus format terpakai');
      targetPakai.click();
      const tolakHapus = await sampai(() => (alert().includes('sudah dipakai') ? alert() : null), 15000, 'format terpakai ditolak hapus');

      // Format uji yang belum dipakai boleh dihapus — daftar kembali ke empat format contoh.
      const targetUji = await sampai(() => {
        const b = barisPaket().find((x) => x.innerText.includes('Paket Smoke Ubah'));
        return b ? kursor(b, 'Hapus ') : null;
      }, 15000, 'tombol hapus format uji');
      targetUji.click();
      const pesanBuang = await sampai(
        () => (alert().includes('Paket Smoke Ubah') && alert().includes('dihapus') ? alert() : null),
        15000,
        'format uji terhapus',
      );
      const sisa = await sampai(() => (teksPaket().length === 4 ? 4 : null), 15000, 'daftar kembali empat format');

      // Daftar kirim harus tetap bisa memilih formatnya lagi.
      tombol('Daftar Kirim').click();
      await sampai(() => (isian('Produk baris 1') ? true : null), 20000, 'kembali ke daftar kirim');
      const opsiFormat = await sampai(
        () => (diKartu(1, 'Template paket') ? [...diKartu(1, 'Template paket').options].map((o) => o.text.trim()) : null),
        15000,
        'pilihan format ikut kembali',
      );
      const nilaiTetap = isian('Jumlah barang yang dikirim baris 1').value;
      setNilai(isian('Jumlah barang yang dikirim baris 1'), '');
      return {
        ok: true,
        judul,
        campuran,
        terpakai,
        bekalChip,
        biayaBekal,
        isiOtomatis,
        pesanPaket,
        masukDaftar,
        pakaiBaru,
        opsiSetelahBuat,
        tolakGanda,
        tolakKosong,
        bekalSebelum,
        bekalSesudah,
        calonTetap,
        bekalUbah,
        pesanUbah,
        daftarUbah,
        tolakHapus,
        pesanBuang,
        sisa,
        opsiFormat,
        nilaiTetap,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_PAKET_FORMAT ' + JSON.stringify(paketFormat))
    if (!paketFormat.ok) throw new Error('tab template paket gagal: ' + paketFormat.pesan + ' ' + (paketFormat.potongan || ''))
    if (!paketFormat.pakaiBaru)
      throw new Error('template paket baru tidak ikut muncul di dropdown kirim: ' + JSON.stringify(paketFormat.opsiSetelahBuat))
    if (paketFormat.nilaiTetap !== '7')
      throw new Error('baris kirim yang belum disimpan ikut hilang saat daftar format disegarkan: ' + paketFormat.nilaiTetap)
    if (paketFormat.judul.replace(/\s+/g, '') !== 'No.TemplatepaketMuatBekal1paketBiaya1paketDipakaiUbahHapus')
      throw new Error('kolom daftar template paket salah: ' + paketFormat.judul)
    if (!paketFormat.campuran.includes('1 Kardus Box 20x20x20') || !paketFormat.campuran.includes('1 Kardus Box 30x30x30'))
      throw new Error('satu format tidak boleh memakai dua dus sekaligus: ' + paketFormat.campuran)
    if (!paketFormat.campuran.includes('Rp.10.672'))
      throw new Error('biaya 1 paket campuran salah: ' + paketFormat.campuran)
    if (!paketFormat.terpakai.includes('Dus 30x30') || !paketFormat.terpakai.includes('1 baris'))
      throw new Error('format yang dipakai belum tercatat 1 baris: ' + paketFormat.terpakai)
    if (paketFormat.bekalChip !== '2 bekal')
      throw new Error('chip bekal format baru salah: ' + paketFormat.bekalChip)
    if (paketFormat.biayaBekal !== '2 bekal · Rp.7.250 per paket.')
      throw new Error('ringkasan biaya bekal salah: ' + paketFormat.biayaBekal)
    if (paketFormat.isiOtomatis !== '0,25')
      throw new Error('lakban tidak terisi sendiri dari paket per kemasan: ' + paketFormat.isiOtomatis)
    if (!paketFormat.pesanPaket.includes('muat 3 barang, bekal 2 bahan, biaya Rp.7.250 per paket'))
      throw new Error('pesan simpan template paket salah: ' + paketFormat.pesanPaket)
    if (!paketFormat.masukDaftar.includes('3 barang') || !paketFormat.masukDaftar.includes('Paket Smoke Uji'))
      throw new Error('format baru tidak tampil benar di daftar: ' + paketFormat.masukDaftar)
    if (!paketFormat.tolakGanda.includes('Dus 20x20') || !paketFormat.tolakGanda.includes('sudah ada'))
      throw new Error('penolakan nama format ganda salah: ' + paketFormat.tolakGanda)
    if (!paketFormat.tolakKosong.includes('Kardus Box 30x30x30'))
      throw new Error('bekal tanpa angka tidak menyebut bahannya: ' + paketFormat.tolakKosong)
    if (paketFormat.bekalSebelum !== 1 || paketFormat.bekalSesudah !== 1)
      throw new Error(
        'bekal kosong masuk atau malah menghapus daftar bekal: sebelum=' + paketFormat.bekalSebelum + ' sesudah=' + paketFormat.bekalSesudah,
      )
    if (paketFormat.calonTetap !== 1)
      throw new Error('bekal yang ditolak hilang dari calon padahal belum masuk: ' + paketFormat.calonTetap)
    if (paketFormat.bekalUbah !== 2)
      throw new Error('form ubah tidak membawa bekal format yang lama: ' + paketFormat.bekalUbah)
    if (!paketFormat.pesanUbah.includes('muat 3 barang, bekal 2 bahan'))
      throw new Error('pesan ubah template paket salah: ' + paketFormat.pesanUbah)
    if (!paketFormat.daftarUbah.includes('Paket Smoke Ubah') || !paketFormat.daftarUbah.includes('3 barang'))
      throw new Error('daftar tidak ikut segar setelah format diubah: ' + paketFormat.daftarUbah)
    if (!paketFormat.tolakHapus.includes('sudah dipakai 1 baris kirim'))
      throw new Error('penolakan hapus format terpakai salah: ' + paketFormat.tolakHapus)
    if (paketFormat.sisa !== 4) throw new Error('format uji tidak hilang dari daftar')
    if (!paketFormat.opsiFormat.some((t) => t.startsWith('Dus 20x20 (muat 6 barang)')))
      throw new Error('pilihan format di daftar kirim tidak menyebut muatnya: ' + paketFormat.opsiFormat.join(' | '))
    if (paketFormat.opsiFormat.some((t) => t.includes('Paket Smoke')))
      throw new Error('format yang sudah dihapus masih muncul di daftar kirim: ' + paketFormat.opsiFormat.join(' | '))

    // --- Tahap B: stok barang jadi diturunkan dari catatan, pengiriman tidak boleh minus ---
    const stokJadi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      tombol('Produksi').click();
      const tabStok = await sampai(() => tombol('Stok barang'), 20000, 'tab Stok barang muncul');
      tabStok.click();
      const tabelStok = () => [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Diproduksi') && x.textContent.includes('Tanggal'));
      const ambilBaris = (t) => [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih));
      const angkaKolom = (t) => {
        const m = String(t).match(/[0-9][0-9.,]*/);
        if (!m) return 0;
        const v = m[0].replace(/\\./g, '').replace(/,/g, '.');
        const n = Number(v);
        return Number.isNaN(n) ? 0 : n;
      };
      await sampai(() => {
        const t = tabelStok();
        return t && t.querySelectorAll('tbody tr').length ? t : null;
      }, 20000, 'tabel stok harian muncul');
      const kolom = [...tabelStok().querySelectorAll('thead th')].map((th) => th.textContent.trim());
      const baris = ambilBaris(tabelStok());
      const jumlahKubah = baris
        .filter((b) => b[2].includes('bah 20 cm'))
        .reduce((a, b) => ({ produksi: a.produksi + angkaKolom(b[4]), kirim: a.kirim + angkaKolom(b[5]) }), { produksi: 0, kirim: 0 });
      const kaki = [...tabelStok().querySelectorAll('tfoot td')].map(bersih);
      const totalBaris = baris.reduce((a, b) => ({ produksi: a.produksi + angkaKolom(b[4]), kirim: a.kirim + angkaKolom(b[5]) }), { produksi: 0, kirim: 0 });
      const chipStok = await sampai(
        () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes('siap dikirim')),
        10000,
        'chip total siap dikirim muncul',
      );

      // Ringkasan per barang: harga satuan + stok sekarang, dibaca sebelum kotak cari dipakai.
      const tabelRingkas = () => [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('HPP per barang'));
      await sampai(() => {
        const t = tabelRingkas();
        return t && t.querySelectorAll('tbody tr').length ? t : null;
      }, 15000, 'tabel ringkasan per barang muncul');
      const kolomRingkas = [...tabelRingkas().querySelectorAll('thead th')].map((th) => th.textContent.trim());
      const barisRingkasDom = [...tabelRingkas().querySelectorAll('tbody tr')];
      const ringkasan = barisRingkasDom.map((tr) => {
        const kolomBaris = [...tr.children].map(bersih);
        kolomBaris[4] = bacaStok(tr.children[4]).jumlah;
        return kolomBaris;
      });
      const peringatanStok = barisRingkasDom.map((tr) => ({
        nama: bersih(tr.children[1]),
        peringatan: bacaStok(tr.children[4]).peringatan,
      }));

      // Kolom Nilai: tiap baris = dasar (awal modal = HPP) kali stok, dan baris total = jumlah nilai yang tampil.
      const angkaRp = (t) => {
        const v = t.replace(/[^0-9,-]/g, '').replace(/\\./g, '').replace(/,/g, '.');
        return v === '' || Number.isNaN(Number(v)) ? 0 : Number(v);
      };
      const kakiRingkas = [...tabelRingkas().querySelectorAll('tfoot td')].map(bersih);
      const labelRingkas = kakiRingkas[kakiRingkas.length - 2];
      const totalRingkas = angkaRp(kakiRingkas[kakiRingkas.length - 1]);
      const jumlahRingkas = ringkasan.reduce((a, b) => a + angkaRp(b[5]), 0);
      const nilaiKonsisten = ringkasan.every((b) => Math.abs(angkaRp(b[5]) - angkaRp(b[2]) * angkaKolom(b[4])) <= 1);

      // Cari barang: tabel harus menyisakan baris produk itu saja, totalnya ikut menyesuaikan.
      setNilai(isian('Cari barang di gudang'), "Ka'bah");
      await sampai(() => {
        const t = tabelStok();
        if (!t) return null;
        const b = ambilBaris(t);
        return b.length && b.every((x) => x[2].includes("Ka'bah")) ? t : null;
      }, 10000, 'tabel tersaring nama Ka\\'bah');
      const barisSaring = ambilBaris(tabelStok());
      const kakiSaring = [...tabelStok().querySelectorAll('tfoot td')].map(bersih);
      const totalSaring = barisSaring.reduce((a, b) => ({ produksi: a.produksi + angkaKolom(b[4]), kirim: a.kirim + angkaKolom(b[5]) }), { produksi: 0, kirim: 0 });
      const chipSaring = await sampai(
        () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes('Stok yang dicari')),
        10000,
        'chip stok pencarian muncul',
      );
      const rentangTampil = bersih(document.body).includes('Periode');

      // Dasar nilai bisa diganti lewat segmen. Tabel sedang tersaring "Ka'bah", jadi totalnya
      // hanya baris yang cocok, dan nilai jual Ka'bah = harga jual kali stok.
      const idfRingkas = (n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(n);
      const ringkasSaring = ambilBaris(tabelRingkas());
      const kakiSaringRingkas = [...tabelRingkas().querySelectorAll('tfoot td')].map(bersih);
      const labelSaringRingkas = kakiSaringRingkas[kakiSaringRingkas.length - 2];
      const totalSaringRingkas = angkaRp(kakiSaringRingkas[kakiSaringRingkas.length - 1]);
      const jumlahSaringRingkas = ringkasSaring.reduce((a, b) => a + angkaRp(b[5]), 0);
      const kubahModal = (ringkasSaring.find((x) => x[1].includes('bah 20 cm')) || [])[5] || '';
      const tombolJual = await sampai(
        () => [...document.querySelectorAll('.segmen button')].find((b) => bersih(b) === 'Nilai jual'),
        10000,
        'tombol Nilai jual muncul',
      );
      tombolJual.click();
      const jualAktif = await sampai(() => {
        const t = tabelRingkas();
        if (!t) return null;
        const b = ambilBaris(t);
        const k = b.find((x) => x[1].includes('bah 20 cm'));
        return k && k[5] === 'Rp.' + idfRingkas(20000 * 30) ? b : null;
      }, 15000, "nilai jual Ka'bah 20 cm muncul");
      const kakiJual = [...tabelRingkas().querySelectorAll('tfoot td')].map(bersih);
      const labelJual = kakiJual[kakiJual.length - 2];
      const totalJual = angkaRp(kakiJual[kakiJual.length - 1]);
      const jumlahJual = jualAktif.reduce((a, b) => a + angkaRp(b[5]), 0);
      const kubahJual = (jualAktif.find((x) => x[1].includes('bah 20 cm')) || [])[5] || '';
      const tombolModal = [...document.querySelectorAll('.segmen button')].find((b) => bersih(b) === 'Nilai modal');
      tombolModal.click();
      const modalBalik = await sampai(() => {
        const t = tabelRingkas();
        if (!t) return null;
        const b = ambilBaris(t);
        const k = b.find((x) => x[1].includes('bah 20 cm'));
        return k && k[5] === kubahModal ? b : null;
      }, 15000, 'nilai modal kembali');

      // Urut klik judul Nilai harus ikut dasar yang sedang aktif, bukan angka yang basi.
      // Di dasar modal nilai terbesar Ka'bah (432.596,4); di dasar jual juga Ka'bah (600.000).
      setNilai(isian('Cari barang di gudang'), '');
      await sampai(() => (ambilBaris(tabelRingkas()).length === 16 ? 16 : null), 10000, 'ringkasan kembali enam belas baris');
      const klikJudulNilaiRingkas = () => {
        const t = tabelRingkas();
        const b = [...t.querySelectorAll('thead .urut-judul')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim() === 'Nilai (Rp)');
        if (!b) throw new Error('judul Nilai ringkasan tidak ada');
        b.click();
      };
      const daftarNilaiRingkas = () => ambilBaris(tabelRingkas()).map((k) => angkaRp(k[5]));
      klikJudulNilaiRingkas();
      const ringkasNaikModal = await sampai(() => {
        const d = daftarNilaiRingkas();
        return d.length === 16 && d[15] === 432596.4 && d.every((v, i, a) => i === 0 || a[i - 1] <= v) ? d : null;
      }, 10000, 'ringkasan dasar modal urut naik');
      const tombolJualUrut = [...document.querySelectorAll('.segmen button')].find((b) => bersih(b) === 'Nilai jual');
      tombolJualUrut.click();
      const ringkasNaikJual = await sampai(() => {
        const d = daftarNilaiRingkas();
        return d.length === 16 && d[15] === 600000 && d.every((v, i, a) => i === 0 || a[i - 1] <= v) ? d : null;
      }, 10000, 'ringkasan dasar jual urut naik');
      const tombolModalUrut = [...document.querySelectorAll('.segmen button')].find((b) => bersih(b) === 'Nilai modal');
      tombolModalUrut.click();

      // Stok habis = bukan alasan mencatat pengiriman yang lebih besar dari isinya.
      await keKirim();
      const kalSebelum = await sampai(() => {
        const k = kalTerpilih();
        return k && kalBuah(k) === '25' ? bersih(k) : null;
      }, 15000, 'kalender masih 25 barang sebelum uji stok');
      tombol('Tambah Barang Kirim').click();
      await sampai(() => (barisKirim().length === 3 ? 3 : null), 10000, 'baris ketiga muncul untuk uji stok');
      await isiBaris(3, 'kaleng motif', '5', 'Uji Stok', 'Dus 30x30');
      tombol('Simpan perubahan').click();
      const pesanTolak = await sampai(
        () => (alert().includes('tidak cukup untuk mengirim') ? alert() : null),
        15000,
        'penolakan karena stok muncul',
      );
      tombol('Batal').click();
      const kalSesudah = await sampai(() => {
        const k = kalTerpilih();
        return k && kalBuah(k) === '25' ? bersih(k) : null;
      }, 15000, 'kalender tidak bergerak setelah ditolak');
      const barisSesudah = await sampai(() => (barisKirim().length === 2 ? 2 : null), 15000, 'daftar hari itu tetap dua barang');

      return {
        ok: true,
        kolom,
        baris,
        jumlahKubah,
        kaki,
        totalBaris,
        chipStok,
        kolomRingkas,
        ringkasan,
        labelRingkas,
        totalRingkas,
        jumlahRingkas,
        nilaiKonsisten,
        barisSaring,
        kakiSaring,
        totalSaring,
        chipSaring,
        rentangTampil,
        labelSaringRingkas,
        totalSaringRingkas,
        jumlahSaringRingkas,
        kubahModal,
        labelJual,
        totalJual,
        jumlahJual,
        kubahJual,
        modalBalik,
        ringkasNaikModal,
        ringkasNaikJual,
        kalSebelum,
        kalSesudah,
        barisSesudah,
        pesanTolak,
        peringatanStok,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_STOK_JADI ' + JSON.stringify(stokJadi))
    if (!stokJadi.ok) throw new Error('baca stok barang jadi gagal: ' + stokJadi.pesan + ' ' + stokJadi.potongan)
    if (stokJadi.kolom.join('|') !== 'No.|Tanggal|Produk|Masuk (beli)|Diproduksi|Dikirim|Terpakai|Penyesuaian SO')
      throw new Error('kolom stock barang salah: ' + stokJadi.kolom.join('|'))
    if (stokJadi.kaki[0] !== 'Total periode ini')
      throw new Error('baris total periode tidak ada: ' + JSON.stringify(stokJadi.kaki))
    if (Number(stokJadi.kaki[2]) !== stokJadi.totalBaris.produksi || Number(stokJadi.kaki[3]) !== stokJadi.totalBaris.kirim)
      throw new Error('total periode tidak sama dengan jumlah baris: ' + JSON.stringify({ kaki: stokJadi.kaki, total: stokJadi.totalBaris }))
    if (stokJadi.jumlahKubah.produksi !== 50 || stokJadi.jumlahKubah.kirim !== 20)
      throw new Error('baris harian Ka\'bah 20 cm salah: ' + JSON.stringify(stokJadi.baris))
    if (!stokJadi.rentangTampil) throw new Error('keterangan periode tidak tampil di bawah tabel')
    if (stokJadi.chipStok !== '35 barang siap dikirim') throw new Error('chip total siap dikirim salah: ' + stokJadi.chipStok)
    if (stokJadi.chipSaring !== 'Stok yang dicari 30 barang')
      throw new Error('chip stok hasil pencarian salah: ' + stokJadi.chipSaring)
    if (!stokJadi.barisSaring.length) throw new Error('pencarian produk mengosongkan tabel')
    if (Number(stokJadi.kakiSaring[2]) !== stokJadi.totalSaring.produksi || Number(stokJadi.kakiSaring[3]) !== stokJadi.totalSaring.kirim)
      throw new Error('total periode hasil pencarian salah: ' + JSON.stringify({ kaki: stokJadi.kakiSaring, total: stokJadi.totalSaring }))
    if (!stokJadi.pesanTolak || !stokJadi.pesanTolak.includes('tinggal 0, tidak cukup untuk mengirim 5 buah'))
      throw new Error('pengiriman di atas stok tidak ditolak dengan angka yang benar: ' + stokJadi.pesanTolak)
    if (!stokJadi.kalSesudah || stokJadi.kalSebelum !== stokJadi.kalSesudah || stokJadi.barisSesudah !== 2)
      throw new Error('pengiriman yang ditolak sempat tercatat: ' + stokJadi.kalSebelum + ' -> ' + stokJadi.kalSesudah)
    if (stokJadi.kolomRingkas.join('|') !== 'No.|Produk|HPP per barang|Harga jual|Stok saat ini|Nilai (Rp)')
      throw new Error('kolom ringkasan per barang salah: ' + stokJadi.kolomRingkas.join('|'))
    const kubahRingkas = stokJadi.ringkasan.find((b) => b[1].includes('bah 20 cm'))
    const smokeRingkas = stokJadi.ringkasan.find((b) => b[1].includes('Celengan Smoke'))
    if (!kubahRingkas || kubahRingkas[2] !== 'Rp.14.419,88' || kubahRingkas[3] !== 'Rp.20.000' || kubahRingkas[4] !== '30')
      throw new Error('ringkasan Ka\'bah 20 cm salah (HPP/jual/stok per barang): ' + JSON.stringify(kubahRingkas))
    if (!smokeRingkas || smokeRingkas[2] !== 'Rp.12.080,5' || smokeRingkas[3] !== 'Rp.15.000' || smokeRingkas[4] !== '5')
      throw new Error('ringkasan Celengan Smoke salah (HPP/jual/stok per barang): ' + JSON.stringify(smokeRingkas))
    const peringatanSmoke = stokJadi.peringatanStok.find((x) => x.nama.includes('Celengan Smoke'));
    if (!peringatanSmoke || !peringatanSmoke.peringatan.includes('Stok kurang, minimum 5'))
      throw new Error('peringatan stok minimum barang jadi belum tampil: ' + JSON.stringify(peringatanSmoke))

    const debugStokMinimum = jendela.webContents.debugger;
    debugStokMinimum.attach('1.1');
    let stokMinimumMobile;
    try {
      await debugStokMinimum.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await tunggu(400);
      stokMinimumMobile = await jendela.webContents.executeJavaScript(`(async () => {
        ${alat}
        ${navigasi}
        tombol('Produksi').click();
        await sampai(() => tombol('Stok barang'), 20000, 'tab Stok barang untuk cek minimum');
        const tabStok = tombol('Stok barang');
        tabStok.click();
        const tr = await sampai(() => {
          if (tabStok.getAttribute('aria-pressed') !== 'true') return null;
          const t = [...document.querySelectorAll('table.tabel')].find((x) =>
            x.textContent.includes('HPP per barang') && x.closest('.tabel-gulir'),
          );
          const baris = t && [...t.querySelectorAll('tbody tr')].find((x) => bersih(x.children[1]).includes('Celengan Smoke'));
          if (!baris) return null;
          const stokBaris = bacaStok(baris.children[4]);
          return stokBaris.jumlah === '5' && stokBaris.peringatan.includes('Stok kurang, minimum 5') ? baris : null;
        }, 15000, 'baris peringatan Celengan Smoke di layar sempit');
        const stok = bacaStok(tr.children[4]);
        const gulir = tr.closest('.tabel-gulir');
        const teksPeringatan = tr.children[4].querySelectorAll('p')[1];
        const tombolJenis = document.querySelector('[aria-label="Jenis barang di stok"] button');
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const dokumen = document.documentElement.scrollWidth;
        const badan = document.body.scrollWidth;
        const rantai = [];
        for (let el = gulir; el && el !== document.body; el = el.parentElement) {
          const gaya = getComputedStyle(el);
          rantai.push({
            kelas: String(el.className).slice(0, 100),
            client: el.clientWidth,
            scroll: el.scrollWidth,
            min: gaya.minWidth,
            overflow: gaya.overflowX,
          });
        }
        return {
          lebar: window.innerWidth,
          dokumen,
          badan,
          stok,
          overflow: gulir ? getComputedStyle(gulir).overflowX : '',
          ukuranPeringatan: teksPeringatan ? getComputedStyle(teksPeringatan).fontSize : '',
          tinggiTombol: tombolJenis ? tombolJenis.getBoundingClientRect().height : 0,
          rantai,
        };
      })()`);
    } finally {
      await debugStokMinimum.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {});
      debugStokMinimum.detach();
    }
    console.log('SMOKE_DEMO_STOK_MINIMUM_MOBILE ' + JSON.stringify(stokMinimumMobile));
    if (stokMinimumMobile.dokumen > stokMinimumMobile.lebar + 1 || stokMinimumMobile.badan > stokMinimumMobile.lebar + 1)
      throw new Error('halaman stok meluber di layar sempit: ' + JSON.stringify(stokMinimumMobile));
    if (stokMinimumMobile.overflow !== 'auto')
      throw new Error('tabel stok tidak bergulir di dalam kotaknya: ' + JSON.stringify(stokMinimumMobile));
    if (!stokMinimumMobile.stok.peringatan.includes('Stok kurang, minimum 5'))
      throw new Error('peringatan minimum hilang di layar sempit: ' + JSON.stringify(stokMinimumMobile.stok));
    if (parseFloat(stokMinimumMobile.ukuranPeringatan) < 12)
      throw new Error('teks peringatan minimum terlalu kecil: ' + stokMinimumMobile.ukuranPeringatan);
    if (stokMinimumMobile.tinggiTombol < 44)
      throw new Error('tombol jenis stok terlalu kecil untuk disentuh: ' + stokMinimumMobile.tinggiTombol);
    if (stokJadi.labelRingkas !== 'Total nilai modal')
      throw new Error('label total nilai modal ringkasan salah: ' + stokJadi.labelRingkas)
    if (Math.abs(stokJadi.totalRingkas - stokJadi.jumlahRingkas) > 1)
      throw new Error('total nilai modal tidak sama dengan jumlah barisnya: ' + JSON.stringify({ total: stokJadi.totalRingkas, jumlah: stokJadi.jumlahRingkas }))
    if (stokJadi.nilaiKonsisten !== true)
      throw new Error('nilai per baris tidak sama dengan HPP kali stok')
    if (stokJadi.labelSaringRingkas !== 'Total nilai modal')
      throw new Error('label total nilai saat dicari salah: ' + stokJadi.labelSaringRingkas)
    if (Math.abs(stokJadi.totalSaringRingkas - stokJadi.jumlahSaringRingkas) > 1)
      throw new Error('total nilai hasil pencarian tidak sama dengan barisnya: ' + JSON.stringify({ total: stokJadi.totalSaringRingkas, jumlah: stokJadi.jumlahSaringRingkas }))
    if (!(stokJadi.totalSaringRingkas > 0 && stokJadi.totalSaringRingkas < stokJadi.totalRingkas))
      throw new Error('total nilai tidak ikut mengecil saat dicari: ' + JSON.stringify({ saring: stokJadi.totalSaringRingkas, utuh: stokJadi.totalRingkas }))
    if (stokJadi.labelJual !== 'Total nilai jual')
      throw new Error('label total nilai jual salah: ' + stokJadi.labelJual)
    if (Math.abs(stokJadi.totalJual - stokJadi.jumlahJual) > 1)
      throw new Error('total nilai jual tidak sama dengan jumlah baris tersaring: ' + JSON.stringify({ total: stokJadi.totalJual, jumlah: stokJadi.jumlahJual }))
    if (stokJadi.kubahJual !== 'Rp.600.000')
      throw new Error("nilai jual Ka'bah 20 cm salah: " + stokJadi.kubahJual)
    if (!stokJadi.modalBalik)
      throw new Error('nilai modal tidak kembali setelah klik kembali')
    if (!stokJadi.ringkasNaikModal || stokJadi.ringkasNaikModal[15] !== 432596.4)
      throw new Error('ringkasan dasar modal tidak urut naik: ' + JSON.stringify(stokJadi.ringkasNaikModal))
    if (!stokJadi.ringkasNaikJual || stokJadi.ringkasNaikJual[15] !== 600000)
      throw new Error('ringkasan dasar jual tidak ikut dasar aktif: ' + JSON.stringify(stokJadi.ringkasNaikJual))

    // Tangkap layar ringkasan dengan kolom Nilai dan segmen dasar nilai, supaya perubahannya
    // bisa dicek visual sekalian. Setelah ini uji lanjut ke halaman return.
    await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Produksi').click();
      const tabStok = await sampai(() => tombol('Stok barang'), 20000, 'tab Stok barang muncul lagi');
      tabStok.click();
      await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('HPP per barang'));
        return t ? true : null;
      }, 15000, 'ringkasan per barang muncul lagi');
      const tabelNilai = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('HPP per barang'));
      tabelNilai.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 400));
      return true;
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    await tunggu(300)
    await geserBingkai(jendela)
    const gambarNilaiStok = await jendela.webContents.capturePage()
    const pngNilaiStok = gambarNilaiStok.toPNG()
    const keluarNilaiStok = keluar.replace(/\.png$/i, '-nilai-stok.png')
    if (pngNilaiStok.length > 1000) fs.writeFileSync(keluarNilaiStok, pngNilaiStok)
    console.log('SMOKE_DEMO_LAYAR_NILAI_STOK ' + keluarNilaiStok + ' ukuran=' + pngNilaiStok.length)

    const legacyReturnFixture = await jendela.webContents.executeJavaScript(`(() => {
      const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      const baris = (data.pengiriman_barang || []).find((b) =>
        String(b.pembeli || '').toLowerCase().includes('rina') && String(b.template_id) === 'tpl-2',
      );
      if (!baris) throw new Error('kiriman Rina untuk fixture legacy tidak ditemukan');
      baris.komposisi_snapshot = { versi: 1, items: [], lengkap: false };
      baris.paket_snapshot = { versi: 1, paket: [], lengkap: false };
      localStorage.setItem('namu-demo-v2', JSON.stringify(data));
      return { id: baris.id, jumlah: baris.jumlah, komposisiLengkap: baris.komposisi_snapshot.lengkap };
    })()`)
    const muatLegacyReturn = new Promise((resolve) => jendela.webContents.once('did-finish-load', resolve))
    await jendela.webContents.reload()
    await Promise.race([muatLegacyReturn, tunggu(20000)])
    if (!legacyReturnFixture || legacyReturnFixture.komposisiLengkap)
      throw new Error('fixture kiriman lama tanpa provenance tidak terbentuk')

    const returnCatat = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await sampai(() => (tombol('Data Return') ? true : null), 20000, 'menu demo siap setelah fixture legacy dimuat ulang');
      const sebelum = {
        kayu: await stokBahan('BHN-KYU-01'),
        stiker: await stokBahan('BHN-CTK-02'),
        baud: await stokBahan('BHN-BBK-03'),
        duplex: await stokBahan('BHN-CTK-03'),
      };
      const tersimpan = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      await keReturn();
      // Pindah menu = form baru, jadi kirimannya dipilih ulang lewat pencarian pembeli.
      setNilai(isian('Kiriman untuk return'), 'rina');
      const tombolKiriman = await sampai(
        () => document.querySelector('button[aria-label^="Pilih kiriman "]'),
        10000,
        'saran kiriman muncul',
      );
      tombolKiriman.click();
      // Batal berdiri di samping Simpan return, jadi harus tampil sebagai tombol bergaris —
      // bukan tulisan lepas yang bisa dikira teks biasa.
      const batalTampil = await sampai(() => {
        const b = tombol('Batal');
        if (!b) return null;
        const g = getComputedStyle(b);
        return { garis: g.borderTopColor, latar: g.backgroundColor, tinggi: Math.round(b.getBoundingClientRect().height) };
      }, 10000, 'tombol Batal di form return');
      setNilai(isian('Jumlah barang return'), '20');
      setNilai(isian('Jumlah barang return yang baik'), '20');
      const tujuanReturn = document.querySelector('select[aria-label="Barang return masuk ke"]');
      const kirimanLegacyId = ${JSON.stringify(legacyReturnFixture.id)};
      const kiriman = (tersimpan.pengiriman_barang || []).find((b) => String(b.id) === String(kirimanLegacyId));
      const opsiUrai = [...tujuanReturn.options].find((o) => o.value === 'urai');
      const bantuanProvenance = [...document.querySelectorAll('.bantuan')].some((x) =>
        bersih(x).includes('Snapshot daun produk atau kemasan belum lengkap. Return ini hanya bisa dicatat sebagai barang jadi utuh.'),
      );
      const tanpaDetail = !document.body.innerText.includes('Detail Return Barang') &&
        !document.body.innerText.includes('Detail Return Kemasan') &&
        document.querySelectorAll('table.return-komposisi').length === 0;
      if (!kiriman || kiriman.komposisi_snapshot?.lengkap === true || !bantuanProvenance ||
          tujuanReturn.value !== 'barang_jadi' || opsiUrai || !tanpaDetail) {
        throw new Error('kiriman tanpa provenance tidak terkunci ke retur barang utuh: ' + JSON.stringify({
          adaKiriman: !!kiriman,
          snapshotLengkap: kiriman?.komposisi_snapshot?.lengkap,
          bantuanProvenance,
          hasilTipe: tujuanReturn.value,
          opsiUrai: !!opsiUrai,
          tanpaDetail,
        }));
      }

      setNilai(isian('Catatan return'), 'return karena tutup pecah');
      tombol('Simpan return').click();
      const feedbackReturn = await sampai(() => {
        const ok = document.querySelector('.pesan-ok');
        const salah = document.querySelector('.pesan-salah');
        return ok || salah ? { ok: ok ? bersih(ok) : null, salah: salah ? bersih(salah) : null } : null;
      }, 20000, 'return tersimpan');
      if (!feedbackReturn.ok) throw new Error('RPC return ditolak: ' + feedbackReturn.salah);
      const pesanReturn = feedbackReturn.ok;
      const periode = await sampai(() => {
        const kirim = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes('barang dikirim'));
        const balik = chip('Return');
        const berhasil = chip('Berhasil');
        return kirim && balik && berhasil ? { kirim, balik, berhasil } : null;
      }, 15000, 'chip periode terisi');
      const barisReturn = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('return karena tutup pecah'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'baris return muncul di daftar');

      const sesudah = {
        kayu: await stokBahan('BHN-KYU-01'),
        stiker: await stokBahan('BHN-CTK-02'),
        baud: await stokBahan('BHN-BBK-03'),
        duplex: await stokBahan('BHN-CTK-03'),
      };
      const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      const catatan = (data.return_barang || []).filter((r) => r.catatan === 'return karena tutup pecah');
      const idsReturn = new Set(catatan.map((r) => String(r.id)));
      const bagianTersimpan = ['return_bagian', 'return_urai_bagian', 'return_packing_bagian']
        .flatMap((tabel) => data[tabel] || [])
        .filter((b) => idsReturn.has(String(b.return_id)));
      return {
        ok: true, sebelum, sesudah, batalTampil,
        jumlahReturn: '20', pesanReturn, periode, barisReturn,
        snapshotLengkap: kiriman.komposisi_snapshot?.lengkap === true,
        tanpaDetail, catatanReturn: { jumlah: catatan.length, hasilTipe: catatan[0]?.hasil_tipe, bagian: bagianTersimpan },
      };
    })().catch((e) => {
      const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      return {
        ok: false,
        pesan: String((e && e.message) || e),
        potongan: document.body.innerText.slice(-400),
        snapshots: (data.pengiriman_barang || []).map((b) => ({
          pembeli: b.pembeli,
          template_id: b.template_id,
          jumlah: b.jumlah,
          komposisi: b.komposisi_snapshot && {
            lengkap: b.komposisi_snapshot.lengkap,
            items: (b.komposisi_snapshot.items || []).map((x) => ({ nama: x.nama, harga: x.harga })),
          },
          paket: b.paket_snapshot && {
            lengkap: b.paket_snapshot.lengkap,
            paket: (b.paket_snapshot.paket || []).map((p) => ({
              nama: p.nama,
              items: (p.items || []).map((x) => ({ nama: x.nama, harga: x.harga })),
            })),
          },
        })),
      };
    })`)
    console.log('SMOKE_DEMO_RETURN_CATAT ' + JSON.stringify(returnCatat))
    if (!returnCatat.ok) throw new Error('catat return gagal: ' + returnCatat.pesan + ' ' + (returnCatat.potongan || ''))
    if (!returnCatat.batalTampil) throw new Error('tombol Batal tidak ditemukan di form return')
    if (/transparent|rgba\(0, 0, 0, 0\)/.test(returnCatat.batalTampil.garis))
      throw new Error('Batal tidak punya garis tepi, jadi tampil seperti tulisan biasa: ' + JSON.stringify(returnCatat.batalTampil))
    if (returnCatat.batalTampil.tinggi < 34)
      throw new Error('Batal terlalu pendek untuk tombol: ' + JSON.stringify(returnCatat.batalTampil))
    if (returnCatat.snapshotLengkap || !returnCatat.tanpaDetail)
      throw new Error('kiriman lama tanpa snapshot menampilkan detail penguraian')
    if (returnCatat.jumlahReturn !== '20') throw new Error('jumlah return utuh Rina salah: ' + returnCatat.jumlahReturn)
    if (!returnCatat.pesanReturn.includes('Return 20 barang tercatat.'))
      throw new Error('pesan simpan return salah: ' + returnCatat.pesanReturn)
    if (
      returnCatat.periode.kirim !== '25 barang dikirim' ||
      returnCatat.periode.balik !== 'Return 20 barang' ||
      returnCatat.periode.berhasil !== 'Berhasil 5 barang'
    )
      throw new Error('chip periode salah: ' + JSON.stringify(returnCatat.periode))
    if (!returnCatat.barisReturn.join(' | ').includes('20'))
      throw new Error('baris retur barang utuh tidak menampilkan jumlah 20: ' + returnCatat.barisReturn.join(' | '))
    if (returnCatat.catatanReturn.jumlah !== 1 ||
        returnCatat.catatanReturn.hasilTipe !== 'barang_jadi' ||
        returnCatat.catatanReturn.bagian.length !== 0)
      throw new Error('return tanpa provenance tidak tercatat sebagai barang utuh: ' + JSON.stringify(returnCatat.catatanReturn))
    for (const k of Object.keys(returnCatat.sebelum)) {
      if (returnCatat.sesudah[k] !== returnCatat.sebelum[k])
        throw new Error('return barang utuh mengubah stok bahan ' + k + ': ' + returnCatat.sebelum[k] + ' -> ' + returnCat.sesudah[k])
    }

    const returnKunci = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      // Kiriman Rina tanpa snapshot sudah di-return utuh; Yoyok tetap tersedia.
      // Tab dikirim dulu supaya form return benar-benar dari nol, bukan sisa isian sebelumnya.
      await keKirim();
      await keReturn();
      await sampai(() => (teks().includes('return karena tutup pecah') ? true : null), 15000, 'daftar return terlihat');
      setNilai(isian('Kiriman untuk return'), 'yoyok');
      const kandidatSisa = await sampai(
        () => document.querySelector('button[aria-label^="Pilih kiriman "]'),
        10000,
        'saran kiriman tanpa return muncul untuk cek sisa',
      );
      kandidatSisa.click();
      await sampai(() => (isian('Kiriman untuk return').disabled ? true : null), 10000, 'kiriman terpilih untuk cek sisa');
      const prefillSisa = isian('Jumlah barang return').value;

      await keKirim();
      // Barisnya tidak bisa diubah selama catatan returnnya masih ada, dan harinya pun belum
      // boleh dihapus — dua-duanya ditolak dengan pesan yang sama.
      setNilai(isian('Jumlah barang yang dikirim baris 1'), '21');
      tombol('Simpan perubahan').click();
      const tolakJumlah = await sampai(() => (alert().includes('sudah punya catatan return') ? alert() : null), 15000, 'perbaikan jumlah baris ber-return ditolak');
      tombol('Batal').click();
      const jumlahPulang = await sampai(() => (isian('Jumlah barang yang dikirim baris 1').value === '20' ? '20' : null), 10000, 'jumlah kembali seperti yang tersimpan');
      // Rekap ikut berubah: return penuh mengurangi jumlah yang berhasil.
      const rekapBalik = await sampai(() => (barisRekap().length === 3 ? barisRekap() : null), 15000, 'rekap tiga baris');

      const hapusHariAwal = await sampai(() => tombol('Hapus kirim'), 15000, 'tombol hapus hari muncul');
      hapusHariAwal.click();
      const sediaHapus = await sampai(
        () => (alert().includes('Tekan Hapus sekali lagi') ? alert() : null),
        15000,
        'hapus hari butuh konfirmasi kedua',
      );
      const hapusKunci = await sampai(
        () => (tombol('Yakin? Hapus kirim') && !tombol('Yakin? Hapus kirim').disabled ? tombol('Yakin? Hapus kirim') : null),
        15000,
        'tombol berubah jadi Yakin',
      );
      hapusKunci.click();
      const tolakHapus = await sampai(() => (alert().includes('sudah punya catatan return') ? alert() : null), 15000, 'hapus hari ditolak selama ada return');
      const hapusLepas = await sampai(
        () => (tombol('Yakin? Hapus kirim') ? null : tombol('Hapus kirim') ? 'lepas' : null),
        15000,
        'konfirmasi lepas lagi setelah ditolak',
      );

      await keReturn();
      const chipsSebelumHapus = await sampai(() => {
        const balik = chip('Return');
        return balik ? { balik, berhasil: chip('Berhasil') } : null;
      }, 10000, 'chip sebelum hapus');
      const hapusBalik = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('return karena tutup pecah'));
        return b ? kursor(b, 'Hapus return') : null;
      }, 15000, 'tombol hapus return');
      hapusBalik.click();
      const pesanHapus = await sampai(() => {
        const p = document.querySelector('.pesan-ok');
        return p && bersih(p).includes('dihapus') ? bersih(p) : null;
      }, 15000, 'return terhapus');
      const chipsSesudah = await sampai(() => {
        const berhasil = chip('Berhasil');
        return berhasil === 'Berhasil 25 barang' ? { berhasil, balik: chip('Return') } : null;
      }, 15000, 'berhasil kembali 25 barang');
      const kayu = await stokBahan('BHN-KYU-01');
      await keReturn();
      const kosong = await sampai(() => (teks().includes('Belum ada return') ? true : null), 15000, 'daftar return bersih lagi');
      await keRejeck();
      const turunanHilang = await sampai(
        () => (barisBahan().some((x) => x.innerText.includes('Bagian dari return')) ? null : true),
        15000,
        'rejeck turunan return ikut hilang',
      );

      await keKirim();
      const hapusHariLagi = await sampai(
        () => (tombol('Hapus kirim') && !tombol('Hapus kirim').disabled ? tombol('Hapus kirim') : null),
        15000,
        'hapus hari boleh lagi',
      );
      hapusHariLagi.click();
      const hapusHariPasti = await sampai(
        () => (tombol('Yakin? Hapus kirim') && !tombol('Yakin? Hapus kirim').disabled ? tombol('Yakin? Hapus kirim') : null),
        15000,
        'konfirmasi hapus hari muncul lagi',
      );
      hapusHariPasti.click();
      const pesanHari = await sampai(() => (alert().includes('dihapus') ? alert() : null), 15000, 'catatan hari itu terhapus');
      const kalKosong = await sampai(() => {
        const k = kalTerpilih();
        return k && !kalBuah(k) ? k.getAttribute('aria-label') : null;
      }, 15000, 'kalender kosong lagi');
      const chipKosong = await sampai(() => {
        const total = chip('0 barang minggu ini');
        const hari = chip('0 hari ada kirim');
        return total && hari ? { total, hari } : null;
      }, 15000, 'chip minggu kembali nol');
      const formKosongLagi = await sampai(
        () => (barisKirim().length === 1 && isian('Jumlah barang yang dikirim baris 1').value === '' ? 1 : null),
        15000,
        'form kembali satu baris kosong',
      );
      // Hari yang dihapus mengembalikan seluruh bekal packing persis seperti sebelum kirim.
      const packingPulang = await stokPacking();
      await keKirim();
      return {
        ok: true, prefillSisa, tolakJumlah, jumlahPulang, sediaHapus, hapusLepas, tolakHapus, chipsSebelumHapus, pesanHapus, chipsSesudah, kayu, kosong,
        turunanHilang, pesanHari, kalKosong, chipKosong, formKosongLagi, packingPulang, rekapBalik,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_RETURN_KUNCI ' + JSON.stringify(returnKunci))
    if (!returnKunci.ok) throw new Error('kunci return gagal: ' + returnKunci.pesan + ' ' + (returnKunci.potongan || ''))
    if (returnKunci.prefillSisa !== '5')
      throw new Error('pemilihan kiriman tidak menawarkan sisa kirim: ' + returnKunci.prefillSisa)
    if (!returnKunci.tolakJumlah.includes('Hapus catatan return-nya dulu'))
      throw new Error('pesan perbaikan jumlah baris salah: ' + returnKunci.tolakJumlah)
    if (returnKunci.jumlahPulang !== '20') throw new Error('Batal tidak mengembalikan jumlah baris: ' + returnKunci.jumlahPulang)
    if (!returnKunci.sediaHapus.includes('Tekan Hapus sekali lagi'))
      throw new Error('hapus hari langsung jalan tanpa konfirmasi kedua: ' + returnKunci.sediaHapus)
    if (!returnKunci.tolakHapus.includes('Hapus catatan return-nya dulu'))
      throw new Error('pesan hapus hari ditolak salah: ' + returnKunci.tolakHapus)
    if (returnKunci.hapusLepas !== 'lepas')
      throw new Error('hapus hari yang ditolak tidak lepas lagi dari mode yakin: ' + returnKunci.hapusLepas)
    if (returnKunci.chipsSebelumHapus.berhasil !== 'Berhasil 5 barang')
      throw new Error('chip sebelum hapus salah: ' + JSON.stringify(returnKunci.chipsSebelumHapus))
    if (!returnKunci.pesanHapus.includes('Stok dan rugi rejecknya kembali'))
      throw new Error('pesan hapus return salah: ' + returnKunci.pesanHapus)
    if (returnKunci.chipsSesudah.balik !== 'Return 0 barang') throw new Error('chip balik setelah hapus salah: ' + JSON.stringify(returnKunci.chipsSesudah))
    if (returnKunci.kayu !== returnCatat.sebelum.kayu)
      throw new Error('stok triplek tidak kembali persis: ' + returnCatat.sebelum.kayu + ' -> ' + returnKunci.kayu)
    if (returnKunci.turunanHilang !== true) throw new Error('rejeck turunan return tidak ikut hilang')
    if (!returnKunci.pesanHari.includes('Catatan kirim')) throw new Error('pesan hapus hari salah: ' + returnKunci.pesanHari)
    if (!returnKunci.kalKosong.includes('belum ada kirim')) throw new Error('kalender tidak kembali kosong: ' + returnKunci.kalKosong)
    if (returnKunci.chipKosong.total !== '0 barang minggu ini' || returnKunci.chipKosong.hari !== '0 hari ada kirim')
      throw new Error('chip minggu tidak kembali nol: ' + JSON.stringify(returnKunci.chipKosong))
    if (returnKunci.formKosongLagi !== 1) throw new Error('form hari tidak kembali kosong setelah hapus')
    if (!returnKunci.rekapBalik) throw new Error('rekap tidak muncul setelah return')
    if (returnKunci.rekapBalik.length !== 3 || returnKunci.rekapBalik.some((baris) => baris.length !== 8))
      throw new Error('bentuk rekap setelah return salah: ' + JSON.stringify(returnKunci.rekapBalik))
    if (!returnKunci.rekapBalik.some((baris) => baris.includes('Bu Rina') && baris[7] === '20'))
      throw new Error('rekap tidak mencatat jumlah return: ' + JSON.stringify(returnKunci.rekapBalik))
    const packingSemula = { 'PKG-DUS-01': '150', 'PKG-DUS-02': '90', 'PKG-BLB-01': '120', 'PKG-LKB-01': '18', 'PKG-LBL-01': '1' }
    for (const [kode, awal] of Object.entries(packingSemula)) {
      if (returnKunci.packingPulang[kode] !== awal)
        throw new Error('stok bahan packing ' + kode + ' tidak kembali setelah hari dihapus: ' + returnKunci.packingPulang[kode] + ' seharusnya ' + awal)
    }

    // --- Satu paket berisi beberapa varian: satu pembeli, satu template paket, satu potongan bekal ---
    const kirimVarian = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const packingSebelum = await stokPacking();
      await keKirim();
      // Paket 1: Ka'bah 20 cm 6 barang + Smoke 4 barang. Dus 30x30 muat 12, jadi seluruh
      // isi masuk satu paket tanpa blok sisa.
      await isiBaris(1, 'bah 20 cm', '6', '', 'Dus 30x30');
      const tambahVarian = await sampai(() => tombol('Tambah Varian Barang'), 10000, 'tombol tambah varian ada');
      tambahVarian.click();
      await sampai(() => isian('Produk baris 2'), 10000, 'varian kedua muncul di kartu yang sama');
      const satuKartu = barisKirim().length;
      await isiBaris(2, 'smoke', '4', '', 'Dus 30x30');
      const pilihanFormat = [...document.querySelectorAll('form select[aria-label^="Template paket "]')].length;
      const namaVarian = await sampai(() => {
        const a = isian('Produk baris 1');
        const b = isian('Produk baris 2');
        return a && b && a.value && b.value ? a.value + '|' + b.value : null;
      }, 10000, 'dua varian terisi');
      const jumlahPaket = diKartu(1, 'Jumlah paket').value;
      const labelPaket = await sampai(() => chip('Paket 1'), 10000, 'kepala paket menyebut variannya');
      const petunjuk = petunjukKirim(1);
      tombol('Simpan data kirim').click();
      const pesan = await sampai(
        () => (alert().includes('10 barang dari 2 produk (1 paket) tercatat') ? alert() : null),
        15000,
        'paket dua varian tersimpan',
      );
      const formKosong = isian('Produk baris 1').value === '' && barisKirim().length === 1;
      // Kiriman kedua di tanggal yang sama harus menambah, bukan mengganti paket pertama.
      await isiBaris(1, 'bah 20 cm', '2', 'Bu Rina', 'Dus 30x30');
      const tombolTambah = await sampai(() => tombol('Tambah kiriman'), 10000, 'tombol tambah kiriman');
      tombolTambah.click();
      const pesanTambah = await sampai(
        () => (alert().includes('ditambahkan ke kirim') ? alert() : null),
        15000,
        'kiriman kedua ditambahkan',
      );
      const packingSesudah = await stokPacking();
      await keKirim();
      const tersimpan = await sampai(() => {
        if (barisKirim().length !== 2) return null;
        const a = isian('Produk baris 1');
        const b = isian('Produk baris 2');
        const c = isian('Produk baris 3');
        return a && b && c && a.value && b.value && c.value
          ? { satu: a.value, dua: b.value, tiga: c.value }
          : null;
      }, 15000, 'dua paket terbaca lagi');
      const tombolReturn = [1, 2].map((n) => !!kursor(barisKirim()[0], 'Return barang baris ' + n));
      const rekap = await sampai(() => (barisRekap().length === 3 ? barisRekap() : null), 15000, 'rekap dua paket');
      // Membuang varian pertama tidak boleh menghapus template paket yang menempel di kartu.
      const buangVarian = await sampai(() => kursor(barisKirim()[0], 'Buang varian baris 1'), 10000, 'tombol buang varian 1');
      buangVarian.click();
      const sisaVarian = await sampai(() => {
        const a = isian('Produk baris 1');
        const b = isian('Produk baris 2');
        if (!a || !b || !a.value.includes('Smoke') || !b.value.includes("Ka'bah")) return null;
        if (barisKirim().length !== 2) return null;
        const sel = diKartu(1, 'Template paket');
        return sel && sel.value
          ? sel.options[sel.selectedIndex].text.trim() + '/' + diKartu(1, 'Jumlah paket').value
          : null;
      }, 10000, 'template paket tetap ada setelah varian pertama dibuang');
      tombol('Batal').click();
      await sampai(
        () => (isian('Produk baris 1') && isian('Produk baris 2') && isian('Produk baris 3') ? true : null),
        10000,
        'Batal mengembalikan dua paket',
      );
      const hapus = await sampai(() => tombol('Hapus kirim'), 15000, 'tombol hapus hari varian');
      hapus.click();
      const yakin = await sampai(() => tombol('Yakin? Hapus kirim'), 15000, 'konfirmasi hapus hari varian');
      yakin.click();
      const pesanHapus = await sampai(() => (alert().includes('dihapus') ? alert() : null), 15000, 'hari varian terhapus');
      const packingPulang = await stokPacking();
      // Kembali ke halaman kirim supaya uji berikutnya membuka Daftar Bahan dari tab awalnya.
      await keKirim();
      return {
        ok: true, packingSebelum, satuKartu, pilihanFormat, namaVarian, jumlahPaket, labelPaket, petunjuk, pesan,
        formKosong, pesanTambah, tersimpan, tombolReturn, rekap, packingSesudah, sisaVarian, pesanHapus, packingPulang,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_KIRIM_VARIAN ' + JSON.stringify(kirimVarian))
    if (!kirimVarian.ok) throw new Error('kirim paket varian gagal: ' + kirimVarian.pesan + ' ' + (kirimVarian.potongan || ''))
    if (kirimVarian.satuKartu !== 1)
      throw new Error('varian kedua tidak menumpang kartu paket yang sama: ' + kirimVarian.satuKartu)
    if (kirimVarian.pilihanFormat !== 1)
      throw new Error('paket punya lebih dari satu pilihan format: ' + kirimVarian.pilihanFormat)
    if (kirimVarian.namaVarian !== "Celengan Ka'bah 20 cm|Celengan Smoke")
      throw new Error('dua varian tidak terisi benar: ' + kirimVarian.namaVarian)
    if (kirimVarian.jumlahPaket !== '1')
      throw new Error('jumlah paket dihitung per varian, bukan per paket: ' + kirimVarian.jumlahPaket)
    if (kirimVarian.labelPaket !== 'Paket 1 · 2 varian')
      throw new Error('kepala paket tidak menyebut jumlah varian: ' + kirimVarian.labelPaket)
    if (!kirimVarian.petunjuk.includes('Kardus Box 30x30x30') || !kirimVarian.petunjuk.includes('per paket'))
      throw new Error('petunjuk bekal paket varian salah: ' + kirimVarian.petunjuk)
    if (!kirimVarian.pesan.includes('10 barang dari 2 produk (1 paket) tercatat'))
      throw new Error('pesan simpan paket varian salah: ' + kirimVarian.pesan)
    if (!kirimVarian.formKosong) throw new Error('form tidak dikosongkan setelah paket varian tersimpan')
    if (!kirimVarian.pesanTambah.includes('2 barang dari 1 produk (1 paket) ditambahkan ke kirim'))
      throw new Error('pesan tambah kiriman kedua salah: ' + kirimVarian.pesanTambah)
    if (!kirimVarian.tersimpan)
      throw new Error('dua paket tidak terbaca lagi dari data tersimpan: ' + JSON.stringify(kirimVarian.tersimpan))
    if (
      kirimVarian.tersimpan.satu !== "Celengan Ka'bah 20 cm" ||
      kirimVarian.tersimpan.dua !== 'Celengan Smoke' ||
      kirimVarian.tersimpan.tiga !== "Celengan Ka'bah 20 cm"
    )
      throw new Error('isi paket berubah setelah dimuat ulang: ' + JSON.stringify(kirimVarian.tersimpan))
    if (!kirimVarian.tombolReturn.every(Boolean))
      throw new Error('tombol return tidak muncul di semua varian: ' + JSON.stringify(kirimVarian.tombolReturn))
    const paket1 = kirimVarian.rekap[0]
    const paket2 = kirimVarian.rekap[1]
    const varianTotal = kirimVarian.rekap[2]
    if (kirimVarian.rekap[0].length !== 8)
      throw new Error('rekap tidak lagi delapan kolom: ' + JSON.stringify(kirimVarian.rekap[0]))
    if (
      paket1[1] !== 'Dus 30x30 × 1' ||
      paket1[2] !== "Celengan Ka'bah 20 cm · 6 barang Celengan Smoke · 4 barang" ||
      paket1[3] !== '10' ||
      paket1[4] !== 'Rp.141.513,28' ||
      paket1[5] !== 'Rp.180.000' ||
      paket1[6] !== '—' ||
      paket1[7] !== '—'
    )
      throw new Error('rekap paket varian pertama salah: ' + JSON.stringify(paket1))
    if (
      paket2[1] !== 'Dus 30x30 × 1' ||
      paket2[2] !== "Celengan Ka'bah 20 cm · 2 barang" ||
      paket2[3] !== '2' ||
      paket2[4] !== 'Rp.35.511,76' ||
      paket2[5] !== 'Rp.40.000' ||
      paket2[6] !== 'Bu Rina' ||
      paket2[7] !== '—'
    )
      throw new Error('rekap paket kedua (tambahan) salah: ' + JSON.stringify(paket2))
    if (
      varianTotal[1] !== '2 paket' ||
      varianTotal[2] !== 'Total 2 paket · 3 varian' ||
      varianTotal[3] !== '12' ||
      varianTotal[4] !== 'Rp.177.025,04' ||
      varianTotal[5] !== 'Rp.220.000' ||
      varianTotal[6] !== '' ||
      varianTotal[7] !== '0'
    )
      throw new Error('baris total rekap dua paket salah: ' + JSON.stringify(varianTotal))
    // Bekal dipotong sekali untuk satu paket, bukan sekali per varian.
    const potongVarian = { 'PKG-DUS-02': '88', 'PKG-BLB-01': '119,7', 'PKG-LKB-01': '17,5', 'PKG-LBL-01': '0,988' }
    for (const [kode, sisa] of Object.entries(potongVarian)) {
      if (kirimVarian.packingSesudah[kode] !== sisa)
        throw new Error(
          'bekal paket varian ' + kode + ' salah: ' + kirimVarian.packingSebelum[kode] + ' -> ' + kirimVarian.packingSesudah[kode] + ', seharusnya ' + sisa,
        )
    }
    if (kirimVarian.packingSesudah['PKG-DUS-01'] !== '150' || kirimVarian.packingSesudah['PKG-LBL-01'] !== '0,988')
      throw new Error('paket varian memotong bekal format lain: ' + JSON.stringify(kirimVarian.packingSesudah))
    if (!kirimVarian.sisaVarian || !kirimVarian.sisaVarian.includes('Dus 30x30') || !kirimVarian.sisaVarian.endsWith('/1'))
      throw new Error('template paket ikut hilang saat varian pertama dibuang: ' + JSON.stringify(kirimVarian.sisaVarian))
    if (!kirimVarian.pesanHapus.includes('dihapus')) throw new Error('kalender varian tidak bisa dibersihkan: ' + kirimVarian.pesanHapus)
    for (const [kode, awal] of Object.entries(packingSemula)) {
      if (kirimVarian.packingPulang[kode] !== awal)
        throw new Error('bekal paket varian tidak kembali sekali saja: ' + kode + ' = ' + kirimVarian.packingPulang[kode])
    }

    // --- Laporan Omset: angka yang sama dengan rekap, bisa dipotong per periode ---
    const laporan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const kartu = (judul) => {
        const lab = [...document.querySelectorAll('.kaca-dalam p.label')].find((p) => bersih(p) === judul);
        return lab && lab.parentElement ? bersih(lab.parentElement.querySelector('.angka')) : null;
      };
      const tabelLaporan = () => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Laba kotor'));
        return t ? [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih)) : [];
      };
      const isoTanggal = (d) => {
        const p = new Date(d);
        return p.getFullYear() + '-' + String(p.getMonth() + 1).padStart(2, '0') + '-' + String(p.getDate()).padStart(2, '0');
      };
      const tampilTanggal = (d) => {
        const p = new Date(d);
        return String(p.getDate()).padStart(2, '0') + '/' + String(p.getMonth() + 1).padStart(2, '0') + '/' + p.getFullYear();
      };

      // Kiriman hari ini: 6 Ka'bah + 4 Smoke dalam satu Dus 30x30.
      await keKirim();
      await isiBaris(1, 'bah 20 cm', '6', 'Laporan Uji', 'Dus 30x30');
      const tambahVarian = await sampai(() => tombol('Tambah Varian Barang'), 10000, 'tombol tambah varian laporan');
      tambahVarian.click();
      await sampai(() => isian('Produk baris 2'), 10000, 'varian laporan muncul');
      await isiBaris(2, 'smoke', '4', 'Laporan Uji', 'Dus 30x30');
      tombol('Simpan data kirim').click();
      const pesanSimpan = await sampai(
        () => (alert().includes('10 barang dari 2 produk (1 paket) tercatat') ? alert() : null),
        20000,
        'kiriman laporan tersimpan',
      );

      await keLaporan();
      const ringkas = await sampai(() => {
        const omset = kartu('Omset');
        const hppBarang = kartu('HPP barang');
        const hppPacking = kartu('HPP packing');
        const labaKotor = kartu('Laba kotor');
        const biayaOperasional = kartu('Biaya operasional');
        const setelahBiaya = kartu('Setelah biaya tercatat');
        return omset && hppBarang && hppPacking && labaKotor && biayaOperasional && setelahBiaya
          ? { omset, hppBarang, hppPacking, labaKotor, biayaOperasional, setelahBiaya }
          : null;
      }, 20000, 'ringkasan laporan terisi');
      const cetakAsli = window.print;
      let cetakDipanggil = false;
      window.print = () => { cetakDipanggil = true; };
      try {
        tombol('Cetak laporan').click();
      } finally {
        window.print = cetakAsli;
      }
      const chipPaket = chip('1 paket');
      const chipBarang = chip('10 barang dikirim');
      const periode7 = teks().includes('Periode 7 hari terakhir.');
      const baris7 = await sampai(() => (tabelLaporan().length === 2 ? tabelLaporan() : null), 15000, 'tabel laporan 7 hari');

      // Bulan ini: kiriman hari ini pasti masuk, angkanya tidak boleh berubah.
      tombol('Bulan ini').click();
      const bulanIni = await sampai(() => {
        const aktif = document.querySelector('.segmen button[aria-pressed="true"]');
        return aktif && bersih(aktif) === 'Bulan ini' && kartu('Omset') === 'Rp.180.000' ? kartu('Omset') : null;
      }, 15000, 'laporan bulan ini terhitung');
      const periodeBulan = teks().includes('Periode Bulan ini');

      // Rentang sendiri: besok belum ada kiriman, jadi layar kosong dan semua angka nol.
      tombol('Rentang sendiri').click();
      const kotakDari = await sampai(() => isian('Dari tanggal'), 10000, 'isian dari tanggal');
      const bawaanDari = kotakDari.value;
      const bawaanSampai = isian('Sampai tanggal').value;
      const besok = new Date();
      besok.setDate(besok.getDate() + 1);
      setNilai(isian('Dari tanggal'), isoTanggal(besok));
      setNilai(isian('Sampai tanggal'), isoTanggal(besok));
      const kosong = await sampai(() => {
        const t = [...document.querySelectorAll('.kosong-judul')].map(bersih).find((x) => x.startsWith('Belum ada kiriman'));
        return t
          ? {
              teks: t,
              omset: kartu('Omset'),
              hppBarang: kartu('HPP barang'),
              hppPacking: kartu('HPP packing'),
              labaKotor: kartu('Laba kotor'),
              biayaOperasional: kartu('Biaya operasional'),
              setelahBiaya: kartu('Setelah biaya tercatat'),
              tabel: tabelLaporan().length,
            }
          : null;
      }, 15000, 'laporan rentang kosong');

      // Hari ini saja: angkanya kembali persis seperti tujuh hari terakhir.
      setNilai(isian('Dari tanggal'), isoTanggal(new Date()));
      setNilai(isian('Sampai tanggal'), isoTanggal(new Date()));
      const sendiri = await sampai(() => {
        const baris = tabelLaporan();
        return baris.length === 2 && baris[0][3] === 'Rp.180.000' ? baris : null;
      }, 15000, 'laporan rentang hari ini');
      const labelSendiri = tampilTanggal(new Date()) + ' s/d ' + tampilTanggal(new Date());
      const periodeSendiri = teks().includes('Periode ' + labelSendiri);

      // Bersihkan lagi supaya sisa uji tidak terbawa ke blok berikutnya.
      await keKirim();
      tombol('Hapus kirim').click();
      const yakin = await sampai(() => tombol('Yakin? Hapus kirim'), 15000, 'konfirmasi hapus laporan');
      yakin.click();
      const pesanHapus = await sampai(() => (alert().includes('dihapus') ? alert() : null), 15000, 'hari laporan dibersihkan');
      return {
        ok: true, pesanSimpan, ringkas, cetakDipanggil, chipPaket, chipBarang, periode7, baris7, bulanIni, periodeBulan,
        bawaanDari, bawaanSampai, kosong, sendiri, periodeSendiri, pesanHapus,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_LAPORAN ' + JSON.stringify(laporan))
    if (!laporan.ok) throw new Error('laporan omset gagal: ' + laporan.pesan + ' ' + (laporan.potongan || ''))
    if (!laporan.pesanSimpan.includes('10 barang dari 2 produk (1 paket) tercatat'))
      throw new Error('pesan simpan kiriman laporan salah: ' + laporan.pesanSimpan)
    if (laporan.ringkas.omset !== 'Rp.180.000') throw new Error('omset laporan salah: ' + laporan.ringkas.omset)
    if (laporan.ringkas.hppBarang !== 'Rp.134.841,28')
      throw new Error('HPP barang laporan salah: ' + laporan.ringkas.hppBarang)
    if (laporan.ringkas.hppPacking !== 'Rp.6.672')
      throw new Error('HPP packing laporan salah: ' + laporan.ringkas.hppPacking)
    if (laporan.ringkas.labaKotor !== 'Rp.38.486,72')
      throw new Error('laba kotor laporan salah: ' + laporan.ringkas.labaKotor)
    if (laporan.ringkas.biayaOperasional !== 'Rp.90.000' || laporan.ringkas.setelahBiaya !== 'Rp.-51.513,28')
      throw new Error('ringkasan setelah biaya operasional salah: ' + JSON.stringify(laporan.ringkas))
    if (!laporan.cetakDipanggil) throw new Error('tombol Cetak laporan tidak membuka perintah cetak')
    if (laporan.chipPaket !== '1 paket' || laporan.chipBarang !== '10 barang dikirim')
      throw new Error('chip ringkasan laporan salah: ' + laporan.chipPaket + ' / ' + laporan.chipBarang)
    if (!laporan.periode7) throw new Error('label periode tujuh hari tidak tampil')
    const hariLaporan = laporan.baris7[0]
    const totalLaporan = laporan.baris7[1]
    const sekarang = new Date()
    const tglSekarang =
      String(sekarang.getDate()).padStart(2, '0') + '/' + String(sekarang.getMonth() + 1).padStart(2, '0') + '/' + sekarang.getFullYear()
    if (hariLaporan[0] !== tglSekarang)
      throw new Error('tanggal baris laporan harus hari ini: ' + hariLaporan[0] + ' seharusnya ' + tglSekarang)
    if (
      hariLaporan[1] !== '1' ||
      hariLaporan[2] !== '10' ||
      hariLaporan[3] !== 'Rp.180.000' ||
      hariLaporan[4] !== 'Rp.134.841,28' ||
      hariLaporan[5] !== 'Rp.6.672' ||
      hariLaporan[6] !== 'Rp.38.486,72'
    )
      throw new Error('baris harian laporan salah: ' + JSON.stringify(hariLaporan))
    if (
      totalLaporan[0] !== 'Total 1 hari' ||
      totalLaporan[1] !== '1' ||
      totalLaporan[2] !== '10' ||
      totalLaporan[3] !== 'Rp.180.000' ||
      totalLaporan[4] !== 'Rp.134.841,28' ||
      totalLaporan[5] !== 'Rp.6.672' ||
      totalLaporan[6] !== 'Rp.38.486,72'
    )
      throw new Error('baris total laporan salah: ' + JSON.stringify(totalLaporan))
    if (laporan.bulanIni !== 'Rp.180.000' || !laporan.periodeBulan)
      throw new Error('laporan bulan ini tidak sama dengan tujuh hari: ' + laporan.bulanIni)
    const mundur = new Date()
    mundur.setDate(mundur.getDate() - 6)
    const isoMundur =
      mundur.getFullYear() + '-' + String(mundur.getMonth() + 1).padStart(2, '0') + '-' + String(mundur.getDate()).padStart(2, '0')
    const isoSekarang =
      sekarang.getFullYear() + '-' + String(sekarang.getMonth() + 1).padStart(2, '0') + '-' + String(sekarang.getDate()).padStart(2, '0')
    if (laporan.bawaanDari !== isoMundur || laporan.bawaanSampai !== isoSekarang)
      throw new Error('rentang sendiri tidak mulai dari tujuh hari terakhir: ' + laporan.bawaanDari + ' s/d ' + laporan.bawaanSampai)
    if (!laporan.kosong) throw new Error('rentang kosong tidak menampilkan keadaan kosong')
    if (
      laporan.kosong.omset !== 'Rp.0' ||
      laporan.kosong.hppBarang !== 'Rp.0' ||
      laporan.kosong.hppPacking !== 'Rp.0' ||
      laporan.kosong.labaKotor !== 'Rp.0' ||
      laporan.kosong.biayaOperasional !== 'Rp.0' ||
      laporan.kosong.setelahBiaya !== 'Rp.0' ||
      laporan.kosong.tabel !== 0
    )
      throw new Error('angka rentang kosong tidak nol: ' + JSON.stringify(laporan.kosong))
    if (laporan.sendiri.length !== 2 || laporan.sendiri[1][0] !== 'Total 1 hari')
      throw new Error('rentang hari ini tidak kembali berisi: ' + JSON.stringify(laporan.sendiri))
    if (!laporan.periodeSendiri) throw new Error('label periode rentang sendiri tidak tampil')
    if (!laporan.pesanHapus.includes('dihapus')) throw new Error('hari laporan tidak bisa dibersihkan: ' + laporan.pesanHapus)

    const biayaUi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Biaya Operasional').click();
      await sampai(
        () =>
          document.querySelector('form input[type="date"]') &&
          document.querySelector('form select'),
        15000,
        'form biaya operasional',
      );
      const sekarang = new Date();
      const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const awalPeriodeGaji = new Date(sekarang);
      awalPeriodeGaji.setDate(awalPeriodeGaji.getDate() - 1);
      const nilaiRupiah = (teks) => Number(String(teks).replace(/[^\\d,]/g, '').replace(',', '.'));
      const totalBiaya = () => {
        const ringkasan = [...document.querySelectorAll('.kaca-dalam p.bantuan')].find((p) => p.innerText.includes('Total semua catatan:'));
        return ringkasan?.innerText.match(/Total semua catatan:\\s*(Rp\\s*[\\d.,]+)/)?.[1] || null;
      };
      const bacaRincianJenis = () => {
        const tabel = [...document.querySelectorAll('table.tabel')].find((t) => t.caption?.innerText.includes('Total menurut jenis biaya'));
        return Object.fromEntries(
          [...(tabel?.querySelectorAll('tbody tr') || [])].map((tr) => [bersih(tr.children[0]), nilaiRupiah(bersih(tr.children[1]))]),
        );
      };
      const cariInput = (judul) => {
        const label = [...document.querySelectorAll('form label')].find((l) => l.querySelector('.label')?.innerText.trim() === judul);
        return label?.querySelector('input') || null;
      };
      const cariSelect = (judul) => {
        const label = [...document.querySelectorAll('form label')].find((l) => l.querySelector('.label')?.innerText.trim() === judul);
        return label?.querySelector('select') || null;
      };
      const cariOutput = (judul) => {
        const ruas = [...document.querySelectorAll('form .ruas')].find((r) => r.querySelector('.label')?.innerText.trim() === judul);
        return ruas?.querySelector('output') || null;
      };
      const kategori = document.querySelector('form select');
      const kategoriTersedia = [...kategori.options].map((o) => o.value);
      if (kategoriTersedia.length !== 17 || !kategoriTersedia.includes('gaji_karyawan') || !kategoriTersedia.includes('gaji_harian') || !kategoriTersedia.includes('marketing_iklan') || !kategoriTersedia.includes('alat_produksi')) {
        throw new Error('kategori operasional tidak lengkap: ' + JSON.stringify(kategoriTersedia));
      }
      await sampai(
        () => totalBiaya() && !document.querySelector('.kosong-judul')?.innerText.includes('Memuat biaya operasional') ? true : null,
        15000,
        'riwayat biaya awal termuat',
      );
      const totalSebelum = nilaiRupiah(totalBiaya());
      const rincianSebelum = bacaRincianJenis();
      setNilai(document.querySelector('form input[type="date"]'), iso(sekarang));
      setNilai(kategori, 'gaji_karyawan');
      const tanggalMulaiGaji = cariInput('Periode gaji, mulai');
      const tanggalSelesaiGaji = cariInput('Periode gaji, sampai');
      const namaGaji = cariInput('Cari karyawan bulanan');
      if (!tanggalMulaiGaji || !tanggalSelesaiGaji || !namaGaji)
        throw new Error('form gaji belum menampilkan periode dan daftar karyawan bulanan');
      setNilai(tanggalMulaiGaji, iso(awalPeriodeGaji));
      setNilai(tanggalSelesaiGaji, iso(sekarang));
      setNilai(namaGaji, 'Uji Payroll Smoke');
      await sampai(
        () => /^\\d+$/.test(cariOutput('Hari kerja per bulan')?.innerText.trim() || ''),
        15000,
        'rincian gaji karyawan',
      );
      const jadwalGaji = Number(cariOutput('Hari kerja per bulan')?.innerText.trim());
      const ringkasanAwal = await sampai(
        () => {
          const teks = cariOutput('Absensi periode')?.innerText.trim() || '';
          return new RegExp('^\\\\d+/' + jadwalGaji + ' hari kerja, \\\\d+ tanpa upah$').test(teks) ? teks : null;
        },
        15000,
        'ringkasan absensi gaji',
      );
      const jumlahHariTerjadwal = Number(ringkasanAwal.match(/^(\\d+)\\//)?.[1]);
      if (!Number.isSafeInteger(jumlahHariTerjadwal) || jumlahHariTerjadwal < 1)
        throw new Error('tidak ada absensi Uji Payroll Smoke pada periode gaji uji: ' + ringkasanAwal);
      const ringkasanGaji = await sampai(
        () => {
          const absensi = cariOutput('Absensi periode')?.innerText.trim() || '';
          const dibayar = cariOutput('Gaji dibayar')?.innerText.trim() || '';
          return new RegExp('^' + jumlahHariTerjadwal + '/' + jumlahHariTerjadwal + ' hari kerja, \\\\d+ tanpa upah$').test(absensi) && dibayar.startsWith('Rp.')
            ? { absensi, dibayar }
            : null;
        },
        15000,
        'perhitungan gaji dari absensi',
      );
      const nilaiGajiDibayar = Number(ringkasanGaji.dibayar.replace(/[^\\d,]/g, '').replace(',', '.'));
      if (!Number.isFinite(nilaiGajiDibayar) || nilaiGajiDibayar <= 0)
        throw new Error('nilai gaji dibayar dari absensi tidak valid: ' + JSON.stringify(ringkasanGaji));
      setNilai(namaGaji, '');
      if (document.querySelector('form').checkValidity()) throw new Error('nama karyawan kosong masih dianggap valid');
      setNilai(namaGaji, 'Uji Payroll Smoke');
      if (!document.querySelector('form').checkValidity()) throw new Error('data gaji tidak melengkapi form wajib');
      tombol('Simpan gaji (1)').click();
      const pesanGaji = await sampai(
        () => document.body.innerText.includes('sudah tercatat') ? 'sudah tercatat' : null,
        15000,
        'pengulangan gaji ditolak',
      );
      const barisGaji = await sampai(
        () => [...document.querySelectorAll('table.tabel tbody tr')].find((tr) => tr.innerText.includes('Uji Payroll Smoke')),
        15000,
        'catatan gaji muncul',
      );
      if (!barisGaji.innerText.includes(ringkasanGaji.dibayar))
        throw new Error('nilai gaji tersimpan tidak cocok dengan hasil perhitungan: ' + bersih(barisGaji));
      setNilai(kategori, 'marketing_iklan');
      const nominalBiaya = () => [...document.querySelectorAll('form label.ruas')]
        .find((l) => l.querySelector('.label')?.innerText.trim() === 'Nominal (Rp)')
        ?.querySelector('input');
      await sampai(
        () => document.querySelector('form input[type="text"]') && nominalBiaya(),
        5000,
        'form biaya marketing',
      );
      setNilai(document.querySelector('form input[type="text"]'), 'Iklan marketplace');
      setNilai(nominalBiaya(), '250');
      tombol('Simpan biaya').click();
      const pesanIklan = await sampai(
        () => (document.querySelector('form [role="status"]')?.innerText.includes('tersimpan') ? document.querySelector('form [role="status"]').innerText : null),
        15000,
        'biaya iklan tersimpan',
      );
      const barisIklan = await sampai(
        () => [...document.querySelectorAll('table.tabel tbody tr')].find((tr) => tr.innerText.includes('Iklan marketplace')),
        15000,
        'catatan iklan muncul',
      );
      const totalBulan = await sampai(
        () => {
          const total = totalBiaya();
          return total && Math.abs(nilaiRupiah(total) - (totalSebelum + 250)) < 0.01 ? total : null;
        },
        15000,
        'total biaya setelah penolakan gaji duplikat',
      );
      const rincianJenis = bacaRincianJenis();
      const tambahanGaji = (rincianJenis['Gaji karyawan'] || 0) - (rincianSebelum['Gaji karyawan'] || 0);
      const tambahanIklan = (rincianJenis['Marketing / iklan'] || 0) - (rincianSebelum['Marketing / iklan'] || 0);
      if (Math.abs(tambahanGaji) >= 0.01 || Math.abs(tambahanIklan - 250) >= 0.01)
        throw new Error('subtotal berubah setelah pengulangan gaji ditolak: ' + JSON.stringify({ tambahanGaji, tambahanIklan, nilaiGajiDibayar }));
      const periode = [...document.querySelectorAll('[aria-label="Periode biaya operasional"] button')];
      let totalTujuhHari = null;
      let totalRentangAwal = null;
      for (const nama of ['7 hari terakhir', 'Bulan ini', 'Rentang sendiri']) {
        const tombolPeriode = periode.find((b) => bersih(b) === nama);
        tombolPeriode.click();
        const totalPeriode = await sampai(
          () => tombolPeriode.getAttribute('aria-pressed') === 'true' && totalBiaya() ? totalBiaya() : null,
          5000,
          'periode ' + nama,
        );
        if (nama === '7 hari terakhir') totalTujuhHari = totalPeriode;
        if (nama === 'Rentang sendiri') totalRentangAwal = totalPeriode;
      }
      if (nilaiRupiah(totalBulan) < nilaiRupiah(totalTujuhHari) || totalRentangAwal !== totalTujuhHari)
        throw new Error('filter periode tidak konsisten: ' + JSON.stringify({ totalTujuhHari, totalBulan, totalRentangAwal }));
      const besok = new Date();
      besok.setDate(besok.getDate() + 1);
      const labelFilter = [...document.querySelectorAll('label')].filter((l) => l.classList.contains('w-40'));
      const tanggalBiayaMulai = labelFilter.find((l) => l.querySelector('.label')?.innerText.trim() === 'Dari tanggal')?.querySelector('input[type="date"]');
      const tanggalBiayaSelesai = labelFilter.find((l) => l.querySelector('.label')?.innerText.trim() === 'Sampai tanggal')?.querySelector('input[type="date"]');
      if (!tanggalBiayaMulai || !tanggalBiayaSelesai) throw new Error('filter tanggal biaya tidak ditemukan');
      setNilai(tanggalBiayaMulai, iso(besok));
      setNilai(tanggalBiayaSelesai, iso(sekarang));
      const pesanRentangSalah = await sampai(
        () => document.querySelector('[role="alert"]')?.innerText.includes('Tanggal mulai tidak boleh') ? true : null,
        5000,
        'validasi rentang biaya',
      );
      setNilai(tanggalBiayaSelesai, iso(besok));
      await sampai(() => totalBiaya() === 'Rp.0', 5000, 'biaya di luar rentang');
      return {
        ok: true,
        kategoriTersedia,
        pesanGaji,
        pesanIklan,
        ringkasanGaji,
        barisGaji: bersih(barisGaji),
        barisIklan: bersih(barisIklan),
        totalSebelum,
        totalTujuhHari,
        totalBulan,
        tambahanGaji,
        tambahanIklan,
        pesanRentangSalah,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_BIAYA ' + JSON.stringify(biayaUi))
    if (
      !biayaUi.ok ||
      !biayaUi.pesanGaji.includes('sudah tercatat') ||
      !biayaUi.pesanIklan.includes('tersimpan') ||
      !biayaUi.barisGaji.includes('Gaji karyawan') ||
      !biayaUi.barisGaji.includes(biayaUi.ringkasanGaji.dibayar) ||
      !biayaUi.barisIklan.includes('Marketing / iklan') ||
      Math.abs(biayaUi.tambahanGaji) >= 0.01 ||
      Math.abs(biayaUi.tambahanIklan - 250) >= 0.01 ||
      !biayaUi.pesanRentangSalah
    )
      throw new Error('form biaya operasional gagal: ' + JSON.stringify(biayaUi))
    const biayaLaporan = await jendela.webContents.executeJavaScript(`(async () => {
      const menu = [...document.querySelectorAll('aside nav button')].find((b) =>
        b.innerText.replace(/\\s+/g, ' ').trim().startsWith('Laporan Omset')
      );
      menu.click();
      const sampaiLaporan = async (fn) => {
        const batas = Date.now() + 15000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await new Promise((r) => setTimeout(r, 100));
        }
        throw new Error('waktu habis: biaya masuk ke laporan omset');
      };
      return sampaiLaporan(() => {
        const label = [...document.querySelectorAll('.kaca-dalam p.label')].find((p) => p.innerText.trim() === 'Biaya operasional');
        return label?.parentElement?.querySelector('.angka')?.innerText.trim() || null;
      });
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    if (biayaLaporan !== biayaUi.totalTujuhHari)
      throw new Error('biaya operasional tidak masuk ke laporan omset: ' + JSON.stringify(biayaLaporan))

    const laporanCsv = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const sampaiCsv = async (fn, label) => {
        const batas = Date.now() + 15000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await new Promise((r) => setTimeout(r, 100));
        }
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      };
      tombol('Laporan Gabungan').click();
      await sampaiCsv(() => {
        const judul = document.querySelector('.judul-halaman');
        return judul && judul.textContent.trim() === 'Laporan Gabungan';
      }, 'halaman laporan gabungan');
      const ekspor = await sampaiCsv(() => {
        const b = tombol('Unduh CSV untuk Excel');
        return b && !b.disabled ? b : null;
      }, 'tombol CSV siap');
      const buatUrlAsli = URL.createObjectURL;
      const klikAsli = HTMLAnchorElement.prototype.click;
      let file = null;
      let nama = '';
      URL.createObjectURL = (blob) => { file = blob; return 'blob:smoke-laporan'; };
      HTMLAnchorElement.prototype.click = function () { nama = this.download; };
      try {
        ekspor.click();
      } finally {
        URL.createObjectURL = buatUrlAsli;
        HTMLAnchorElement.prototype.click = klikAsli;
      }
      const isi = file ? await file.text() : '';
      return { ok: true, nama, ukuran: file ? file.size : 0, isiAda: isi.length > 0 };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_LAPORAN_CSV ' + JSON.stringify(laporanCsv))
    if (!laporanCsv.ok || !/^laporan-gabungan-.+\.csv$/.test(laporanCsv.nama) || laporanCsv.ukuran === 0 || !laporanCsv.isiAda)
      throw new Error('ekspor CSV laporan gabungan gagal: ' + JSON.stringify(laporanCsv))

    const packingTab = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const alert = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      tombol('Daftar Bahan').click();
      await sampai(() => pilih('Kategori bahan'), 20000, 'tab bahan barang terbuka');
      const tabAwal = bersih(document.querySelector('.segmen button[aria-pressed="true"]'));
      const kolomBarang = [...document.querySelectorAll('table.tabel thead th')].map((th) => th.textContent.trim());

      tombol('Input Bahan Packing').click();
      await sampai(() => pilih('Kategori bahan packing'), 20000, 'tab bahan packing terbuka');
      const awal = await sampai(() => (barisBahan().length ? barisBahan().map((b) => [...b.children].map(bersih)) : null), 15000, 'daftar packing termuat');
      const kolomPacking = [...document.querySelectorAll('table.tabel thead th')].map((th) => th.textContent.trim());
      const opsiKategori = [...pilih('Kategori bahan packing').options].map((o) => o.value);
      const adaCaraPakai = !!pilih('Cara pakai bahan packing') && !isian('Produk per kemasan');

      // Mekanisme inputnya sama persis dengan bahan barang: pilih kategori, tulis, simpan.
      // Kolom packing juga dibuka berurutan, jadi tiap langkah ditunggu sebelum diisi.
      const terbuka = (nama) => {
        const el = isian(nama) || pilih(nama);
        return !!el && !el.disabled;
      };
      setNilai(pilih('Kategori bahan packing'), 'Dus');
      await sampai(() => terbuka('Nama barang'), 8000, 'nama packing terbuka setelah kategori');
      setNilai(isian('Nama barang'), 'Packing Smoke');
      await sampai(() => terbuka('Kode barang'), 8000, 'kode packing terbuka setelah nama');
      setNilai(isian('Kode barang'), 'PKG-SMOKE-01');
      await sampai(() => terbuka('Harga bahan packing'), 8000, 'harga packing terbuka setelah kode');
      setNilai(isian('Harga bahan packing'), '2.000');
      await sampai(() => terbuka('Kuantitas bahan packing'), 8000, 'kuantitas packing terbuka setelah harga');
      setNilai(isian('Kuantitas bahan packing'), '7');
      await sampai(() => terbuka('Stok minimum bahan packing'), 8000, 'stok minimum packing terbuka setelah kuantitas');
      setNilai(isian('Stok minimum bahan packing'), '7');
      await sampai(() => terbuka('Satuan bahan packing'), 8000, 'satuan packing terbuka setelah kuantitas');
      setNilai(pilih('Satuan bahan packing'), 'Lembar');
      await sampai(() => terbuka('Cara pakai bahan packing'), 8000, 'cara pakai packing terbuka setelah satuan');
      tombol('Simpan').click();
      const pesanSimpan = await sampai(() => {
        const a = document.querySelector('[role="alert"]');
        return a && a.innerText.includes('masuk daftar bahan packing') ? a.innerText.replace(/\\s+/g, ' ').trim() : null;
      }, 15000, 'bahan packing tersimpan');
      const barisBaru = await sampai(() => {
        if (barisBahan().length !== awal.length + 1) return null;
        const b = barisBahan().find((x) => x.innerText.includes('PKG-SMOKE-01'));
        if (!b) return null;
        const kolom = [...b.children].map(bersih);
        const stok = bacaStok(b.children[5]);
        kolom[5] = stok.jumlah;
        return { kolom, peringatan: stok.peringatan };
      }, 15000, 'baris packing baru muncul');

      // Cara pakai per kemasan: tanpanya, angka "1 roll untuk berapa paket" tidak boleh
      // tersimpan — Template Paket butuh angka itu untuk mengisi jumlah per paket sendiri.
      setNilai(pilih('Kategori bahan packing'), 'Perekat');
      setNilai(isian('Nama barang'), 'Packing Smoke Kemasan');
      setNilai(isian('Kode barang'), 'PKG-SMOKE-02');
      setNilai(pilih('Satuan bahan packing'), 'Roll');
      setNilai(pilih('Cara pakai bahan packing'), 'kemasan');
      const kolomTakaran = await sampai(() => (isian('Paket per kemasan') ? true : null), 10000, 'kolom paket per kemasan muncul');
      tombol('Simpan').click();
      const pesanTanpaTakaran = await sampai(() => (alert().includes('cukup untuk berapa paket') ? alert() : null), 10000, 'takaran kemasan kosong ditolak');
      setNilai(isian('Paket per kemasan'), '4');
      tombol('Simpan').click();
      const barisKemasan = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('PKG-SMOKE-02'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'baris packing kemasan muncul');

      // Kode ganda ditolak dengan pesan yang menyebut bahan packing, bukan bahan biasa.
      setNilai(pilih('Kategori bahan packing'), 'Dus');
      setNilai(isian('Nama barang'), 'Packing Smoke Dua');
      setNilai(isian('Kode barang'), 'PKG-SMOKE-01');
      tombol('Simpan').click();
      const pesanGanda = await sampai(() => {
        const a = document.querySelector('[role="alert"]');
        return a && a.innerText.includes('sudah dipakai bahan packing lain') ? a.innerText.replace(/\\s+/g, ' ').trim() : null;
      }, 15000, 'kode packing ganda ditolak');

      // Dua daftar yang terpisah: bahan packing tidak nyasar ke daftar bahan barang,
      // dan kategori packing tidak muncul di dropdown kategori bahan.
      tombol('Input Bahan Barang').click();
      await sampai(() => pilih('Kategori bahan'), 20000, 'kembali ke tab bahan barang');
      const bocor = await sampai(() => {
        const opsi = [...pilih('Kategori bahan').options].map((o) => o.value);
        return { kode: barisBahan().some((x) => x.innerText.includes('PKG-SMOKE-01')), dus: opsi.includes('Dus') };
      }, 15000, 'daftar bahan barang terbaca lagi');

      tombol('Input Bahan Packing').click();
      await sampai(() => pilih('Kategori bahan packing'), 20000, 'tab packing terbuka lagi');
      for (const kode of ['PKG-SMOKE-01', 'PKG-SMOKE-02']) {
        const target = await sampai(() => barisBahan().find((x) => x.innerText.includes(kode)), 15000, 'baris packing uji ' + kode);
        target.querySelector('button[aria-label^="Hapus"]').click();
        await sampai(() => (barisBahan().some((x) => x.innerText.includes(kode)) ? null : true), 15000, kode + ' terhapus');
      }
      const bersihLagi = await sampai(() => (barisBahan().length === awal.length ? barisBahan().length : null), 15000, 'baris packing uji terhapus');
      return { ok: true, tabAwal, kolomBarang, kolomPacking, opsiKategori, adaCaraPakai, awal, barisBaru, pesanSimpan, pesanGanda, kolomTakaran, pesanTanpaTakaran, barisKemasan, bocor, bersihLagi };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_PACKING_TAB ' + JSON.stringify(packingTab))
    if (!packingTab.ok) throw new Error('tab bahan packing gagal: ' + packingTab.pesan + ' ' + (packingTab.potongan || ''))
    if (packingTab.tabAwal !== 'Input Bahan Barang')
      throw new Error('Daftar Bahan tidak dibuka di tab bahan barang: ' + packingTab.tabAwal)
    if (packingTab.awal.length !== 8)
      throw new Error('contoh bahan packing setelah pemisahan salah: ' + packingTab.awal.map((b) => b[2]).join(','))
    if (!packingTab.awal.every((b) => b[2].startsWith('PKG-')))
      throw new Error('daftar packing berisi kode bahan: ' + packingTab.awal.map((b) => b[2]).join(','))
    if (packingTab.kolomPacking.join('|') !== 'No.|Kategori|Kode|Nama Barang|Harga (Rp)|Kuantitas|Nilai (Rp)|Satuan|Cara pakai|Ubah|Hapus')
      throw new Error('kolom daftar packing salah: ' + packingTab.kolomPacking.join('|'))
    if (packingTab.kolomBarang.join('|') !== 'No.|Kategori|Kode|Nama Barang|Harga (Rp)|Kuantitas|Nilai (Rp)|Satuan|Cara pakai|Isi per satuan|Aksi')
      throw new Error('kolom daftar bahan berubah: ' + packingTab.kolomBarang.join('|'))
    if (packingTab.adaCaraPakai !== true) throw new Error('form packing belum punya kolom cara pakai sendiri')
    if (packingTab.opsiKategori.join(',') !== '+tambah,Dus,Label,Pelindung,Perekat')
      throw new Error('kategori packing salah: ' + packingTab.opsiKategori.join(','))
    if (!packingTab.pesanSimpan.includes('Packing Smoke')) throw new Error('pesan simpan packing salah: ' + packingTab.pesanSimpan)
    const packingBaru = packingTab.barisBaru.kolom;
    if (packingBaru[1] !== 'Dus' || packingBaru[4] !== 'Rp.2.000' || packingBaru[5] !== '7' || packingBaru[6] !== 'Rp.14.000')
      throw new Error('baris packing baru salah: ' + packingBaru.join(' | '))
    if (!packingTab.barisBaru.peringatan.includes('Stok kurang, minimum 7'))
      throw new Error('peringatan stok minimum packing belum tampil: ' + packingTab.barisBaru.peringatan)
    if (packingBaru[8] !== 'Dihitung per paket')
      throw new Error('cara pakai packing per paket salah: ' + packingBaru.join(' | '))
    if (packingTab.kolomTakaran !== true) throw new Error('kolom paket per kemasan tidak muncul')
    if (!packingTab.pesanTanpaTakaran) throw new Error('bahan packing kemasan tanpa angka paket bisa disimpan')
    if (packingTab.barisKemasan[8] !== '1 Roll untuk 4 paket')
      throw new Error('cara pakai packing kemasan salah: ' + packingTab.barisKemasan.join(' | '))
    if (!packingTab.pesanGanda) throw new Error('kode packing ganda bisa disimpan')
    if (packingTab.bocor.kode || packingTab.bocor.dus)
      throw new Error('bahan packing bocor ke daftar bahan barang: ' + JSON.stringify(packingTab.bocor))
    if (packingTab.bersihLagi !== 8) throw new Error('bahan packing uji tidak terhapus: ' + packingTab.bersihLagi)

    // Dua form input (bahan barang & bahan packing) memakai grid 4/4/4 yang sama. Yang diukur
    // kotak isiannya sendiri: tinggi harus seragam dan kolom yang sebaris harus mulai di garis
    // yang sama. Label yang melipat akan menggeser isian, jadi ikut diperiksa.
    const bacaForm = `
      const ukurForm = () => {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        const ruas = [...document.querySelectorAll('form.grid fieldset > .ruas')];
        return ruas
          .map((r) => {
            const lab = r.querySelector(':scope > .label') || r.querySelector(':scope > label.label');
            const ctl = r.querySelector(':scope > .isian') || r.querySelector(':scope > .isian-tetap');
            if (!lab || !ctl) return null;
            const k = ctl.getBoundingClientRect();
            const l = lab.getBoundingClientRect();
            return {
              label: bersih(lab),
              labelAtas: Math.round(l.top),
              labelUkuran: getComputedStyle(lab).fontSize,
              terisi: Boolean(ctl.value),
              jenisKendali: ctl.tagName,
              atas: Math.round(k.top),
              tinggi: Math.round(k.height),
              lebar: Math.round(k.width),
            };
          })
          .filter(Boolean);
      };
      const bil = (t) => {
        let s = '';
        for (const c of String(t)) if ((c >= '0' && c <= '9') || c === ',' || c === '.' || c === '-') s += c;
        return Number(s.split('.').join('').replace(',', '.')) || 0;
      };
      const idf = (n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(n);
    `
    const ukurBarang = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      tombol('Daftar Bahan').click();
      await sampai(() => tombol('Input Bahan Barang'), 20000, 'halaman Daftar Bahan');
      tombol('Input Bahan Barang').click();
      await sampai(() => pilih('Kategori bahan'), 20000, 'tab bahan barang');
      await sampai(() => document.querySelector('form.grid fieldset > .ruas .isian'), 20000, 'form bahan barang siap');
      return { ok: true, ukur: ukurForm() };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_FORM_BARANG ' + JSON.stringify(ukurBarang))
    if (!ukurBarang.ok) throw new Error('form bahan barang tidak terbaca: ' + ukurBarang.pesan)
    await geserBingkai(jendela)
    const gambarFormBarang = await jendela.webContents.capturePage()
    fs.writeFileSync(keluar.replace(/\.png$/i, '-daftar-bahan.png'), gambarFormBarang.toPNG())
    console.log('SMOKE_DEMO_LAYAR_FORM_BARANG ' + keluar.replace(/\.png$/i, '-daftar-bahan.png'))

    const stokBarang = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      const kotak = () => document.querySelector('#kotak-tambah-stok');
      const buka = await sampai(() => [...document.querySelectorAll('button')].find((b) => bersih(b) === 'Tambah stok'), 15000, 'tombol Tambah stok');
      buka.click();
      const cariKolom = await sampai(() => kotak() && isian('Cari barang yang datang'), 15000, 'kotak tambah stok');
      const terkunci = {
        nama: isian('Nama barang').matches(':disabled'),
        simpan: document.querySelector('form.grid button[type="submit"]').matches(':disabled'),
      };
      const saranAwal = !!kotak().querySelector('.saran');
      setNilai(cariKolom, 'K');
      await new Promise((r) => setTimeout(r, 300));
      const saranSatuHuruf = !!kotak().querySelector('.saran');
      setNilai(cariKolom, 'Duplex');
      const opsi = await sampai(
        () => [...kotak().querySelectorAll('button[aria-label^="Pilih "]')].find((b) => bersih(b).includes('BHN-CTK-03')) || null,
        15000,
        'saran bahan duplex',
      );
      opsi.click();
      const stokTeks = await sampai(() => {
        const s = kotak().querySelector('.isian-tetap');
        return s && bersih(s) !== '—' ? bersih(s) : null;
      }, 10000, 'stok sekarang terisi');
      const lama = bil(stokTeks);
      const hargaAwal = bil(isian('Harga beli per satuan').value);
      setNilai(isian('Jumlah barang datang'), '0');
      kotak().querySelector('button[type="submit"]').click();
      const tolakNol = await sampai(
        () => {
          const p = kotak().querySelector('.pesan-salah');
          return p ? bersih(p) : null;
        },
        10000,
        'jumlah nol ditolak',
      );
      const hargaBaru = hargaAwal > 0 ? hargaAwal * 2 : 1000;
      setNilai(isian('Jumlah barang datang'), '10');
      setNilai(isian('Harga beli per satuan'), String(hargaBaru));
      kotak().querySelector('button[type="submit"]').click();
      const pesan = await sampai(
        () => {
          const p = kotak().querySelector('.pesan-ok');
          return p ? bersih(p) : null;
        },
        15000,
        'stok barang bertambah',
      );
      const baru = Math.round((lama + 10) * 1000) / 1000;
      // Lapisan baru tidak mencampur harga: harga stok berjalan tetap harga lapisan tertua
      // yang masih tersisa, dan pesan menyebut harga lapisan baru serta harga stok lama.
      const baris = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-CTK-03');
        if (!b) return null;
        const k = [...b.children].map(bersih);
        return k[5] === idf(baru) && k[4] === 'Rp.' + idf(hargaAwal) ? { harga: k[4], kuantitas: k[5] } : null;
      }, 15000, 'baris duplex ikut berubah');
      [...kotak().querySelectorAll('button')].find((b) => bersih(b) === 'Tutup').click();
      let namaTerkunci = false;
      const lepas = await sampai(
        () => {
          const kategori = pilih('Kategori bahan');
          const nama = isian('Nama barang');
          if (document.querySelector('#kotak-tambah-stok') || !kategori || !nama) return null;
          if (kategori.matches(':disabled')) return null;
          namaTerkunci = nama.matches(':disabled');
          return true;
        },
        15000,
        'form bahan terbuka lagi',
      );
      return { ok: true, terkunci, saranAwal, saranSatuHuruf, stokTeks, lama, hargaAwal, hargaBaru, baru, idfBaru: idf(baru), idfHargaAwal: idf(hargaAwal), idfHargaBaru: idf(hargaBaru), tolakNol, pesan, baris, lepas, namaTerkunci };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_STOK_BARANG ' + JSON.stringify(stokBarang))
    if (!stokBarang.ok) throw new Error('tambah stok bahan gagal: ' + stokBarang.pesan + ' ' + (stokBarang.potongan || ''))
    if (stokBarang.terkunci.nama !== true || stokBarang.terkunci.simpan !== true)
      throw new Error('form bahan tidak dikunci saat kotak tambah stok terbuka: ' + JSON.stringify(stokBarang.terkunci))
    if (stokBarang.saranAwal || stokBarang.saranSatuHuruf)
      throw new Error('saran barang datang muncul sebelum dua huruf: ' + JSON.stringify([stokBarang.saranAwal, stokBarang.saranSatuHuruf]))
    if (!stokBarang.tolakNol.includes('harus lebih dari nol'))
      throw new Error('jumlah nol tidak ditolak kotak tambah stok: ' + stokBarang.tolakNol)
    if (stokBarang.pesan !== '1 barang datang sudah dicatat.')
      throw new Error('pesan tambah stok bahan salah: ' + stokBarang.pesan)
    if (stokBarang.baris.kuantitas !== stokBarang.idfBaru || stokBarang.baris.harga !== 'Rp.' + stokBarang.idfHargaAwal)
      throw new Error('baris bahan tidak ikut berubah: ' + JSON.stringify(stokBarang.baris))
    if (stokBarang.lepas !== true) throw new Error('form bahan tidak terbuka lagi setelah kotak ditutup')
    if (stokBarang.namaTerkunci !== true)
      throw new Error('nama barang langsung aktif padahal kategori belum dipilih')

    // Lapisan harga barang tersembunyi sampai barisnya diklik; tanda "2 harga" menandai barang
    // dengan lebih dari satu harga. Pensil di baris lapisan mengubah harga lapisan itu; kalau
    // yang disunting lapisan paling tua, harga di baris induk ikut berganti.
    const lapisBarang = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      const kepala = () => barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-CTK-03');
      const sub = () => {
        const b = kepala();
        const hasil = [];
        let r = b && b.nextElementSibling;
        while (r && r.classList.contains('baris-lapisan')) {
          hasil.push([...r.children].map(bersih));
          r = r.nextElementSibling;
        }
        return hasil;
      };
      await sampai(() => (kepala() ? true : null), 15000, 'baris duplex tampil');
      const tertutup = !(kepala().nextElementSibling && kepala().nextElementSibling.classList.contains('baris-lapisan'));
      const tanda = kepala().querySelector('button[aria-label^="Lihat 2 harga"]');
      if (!tanda) throw new Error('tanda dua harga duplex tidak tampil');
      tanda.click();
      const dua = await sampai(() => (sub().length === 2 ? sub() : null), 15000, 'dua lapisan duplex tampil setelah diklik');
      const hargaAwal = bil(dua[0][4]);
      const hargaBaru = bil(dua[1][4]);
      const sisaLama = bil(dua[0][5]);
      const sisaBaru = bil(dua[1][5]);
      const kepalaAwal = [...kepala().children].map(bersih);
      const hargaUbah = hargaAwal + 500;
      const barisLama = kepala().nextElementSibling;
      barisLama.querySelector('button[aria-label^="Ubah harga lapisan"]').click();
      const kolom = await sampai(
        () => barisLama.querySelector('input[aria-label^="Harga lapisan"]'),
        8000,
        'pensil lapisan membuka isian harga',
      );
      setNilai(kolom, String(hargaUbah));
      barisLama.querySelector('button[aria-label^="Simpan harga lapisan"]').click();
      const kepalaAkhir = await sampai(() => {
        const k = [...kepala().children].map(bersih);
        return k[4] === 'Rp.' + idf(hargaUbah) ? k : null;
      }, 15000, 'harga lapisan tertua mengubah harga induk');
      const akhir = sub();
      return {
        ok: true,
        tertutup,
        hargaAwal,
        hargaBaru,
        sisaLama,
        sisaBaru,
        kepalaHarga: kepalaAwal[4],
        kepalaSisa: kepalaAwal[5],
        idfHargaAwal: idf(hargaAwal),
        idfHargaBaru: idf(hargaBaru),
        idfSisaLama: idf(sisaLama),
        idfSisaBaru: idf(sisaBaru),
        hargaUbah,
        idfHargaUbah: idf(hargaUbah),
        idfBaru: idf(${stokBarang.baru}),
        kepalaHargaAkhir: kepalaAkhir[4],
        akhir: akhir.map((k) => k.join(' | ')),
        adaHargaLama: akhir.some((k) => bil(k[4]) === hargaUbah && bil(k[5]) === sisaLama),
        adaHargaBaru: akhir.some((k) => bil(k[4]) === hargaBaru && bil(k[5]) === sisaBaru),
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_LAPISAN_BARANG ' + JSON.stringify(lapisBarang))
    if (!lapisBarang.ok)
      throw new Error('lapisan duplex tidak tampil: ' + lapisBarang.pesan + ' ' + (lapisBarang.potongan || ''))
    if (!lapisBarang.tertutup) throw new Error('lapisan duplex tidak tersembunyi sebelum baris diklik')
    if (lapisBarang.kepalaHarga !== 'Rp.' + lapisBarang.idfHargaAwal || lapisBarang.kepalaSisa !== lapisBarang.idfBaru)
      throw new Error('baris induk duplex tidak memakai harga lapisan tertua: ' + JSON.stringify(lapisBarang))
    if (!lapisBarang.adaHargaLama || !lapisBarang.adaHargaBaru)
      throw new Error('sisa per lapisan duplex salah: ' + JSON.stringify(lapisBarang.akhir))
    if (lapisBarang.kepalaHargaAkhir !== 'Rp.' + lapisBarang.idfHargaUbah)
      throw new Error('harga induk tidak ikut berubah setelah pensil lapisan: ' + lapisBarang.kepalaHargaAkhir)

    const ukurPacking = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      tombol('Input Bahan Packing').click();
      await sampai(() => pilih('Kategori bahan packing'), 20000, 'tab bahan packing');
      await sampai(() => document.querySelector('form.grid fieldset > .ruas .isian'), 20000, 'form bahan packing siap');
      window.scrollTo(0, 0);
      return { ok: true, ukur: ukurForm() };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_FORM_PACKING ' + JSON.stringify(ukurPacking))
    if (!ukurPacking.ok) throw new Error('form bahan packing tidak terbaca: ' + ukurPacking.pesan)
    await geserBingkai(jendela)
    const gambarFormPacking = await jendela.webContents.capturePage()
    fs.writeFileSync(keluar.replace(/\.png$/i, '-daftar-packing.png'), gambarFormPacking.toPNG())
    console.log('SMOKE_DEMO_LAYAR_FORM_PACKING ' + keluar.replace(/\.png$/i, '-daftar-packing.png'))

    const stokPacking = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      const kotak = () => document.querySelector('#kotak-tambah-stok');
      const buka = await sampai(() => [...document.querySelectorAll('button')].find((b) => bersih(b) === 'Tambah stok'), 15000, 'tombol Tambah stok packing');
      buka.click();
      const cariKolom = await sampai(() => kotak() && isian('Cari barang yang datang'), 15000, 'kotak tambah stok packing');
      const terkunci = {
        nama: isian('Nama barang').matches(':disabled'),
        simpan: document.querySelector('form.grid button[type="submit"]').matches(':disabled'),
      };
      setNilai(cariKolom, 'Kardus');
      const opsi = await sampai(
        () => [...kotak().querySelectorAll('button[aria-label^="Pilih "]')].find((b) => bersih(b).includes('PKG-DUS-01')) || null,
        15000,
        'saran packing dus',
      );
      opsi.click();
      const stokTeks = await sampai(() => {
        const s = kotak().querySelector('.isian-tetap');
        return s && bersih(s) !== '—' ? bersih(s) : null;
      }, 10000, 'stok packing sekarang terisi');
      const lama = bil(stokTeks);
      const hargaAwal = bil(isian('Harga beli per satuan').value);
      const hargaBaru = hargaAwal > 0 ? hargaAwal * 2 : 1000;
      setNilai(isian('Jumlah barang datang'), '25');
      setNilai(isian('Harga beli per satuan'), String(hargaBaru));
      kotak().querySelector('button[type="submit"]').click();
      const pesan = await sampai(
        () => {
          const p = kotak().querySelector('.pesan-ok');
          return p ? bersih(p) : null;
        },
        15000,
        'stok packing bertambah',
      );
      const baru = Math.round((lama + 25) * 1000) / 1000;
      const baris = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'PKG-DUS-01');
        if (!b) return null;
        const k = [...b.children].map(bersih);
        return k[5] === idf(baru) && k[4] === 'Rp.' + idf(hargaAwal) ? { harga: k[4], kuantitas: k[5] } : null;
      }, 15000, 'baris packing ikut berubah');
      [...kotak().querySelectorAll('button')].find((b) => bersih(b) === 'Tutup').click();
      let namaTerkunci = false;
      const lepas = await sampai(
        () => {
          const kategori = pilih('Kategori bahan packing');
          const nama = isian('Nama barang');
          if (document.querySelector('#kotak-tambah-stok') || !kategori || !nama) return null;
          if (kategori.matches(':disabled')) return null;
          namaTerkunci = nama.matches(':disabled');
          return true;
        },
        15000,
        'form packing terbuka lagi',
      );
      return { ok: true, terkunci, stokTeks, lama, hargaAwal, hargaBaru, baru, idfBaru: idf(baru), idfHargaAwal: idf(hargaAwal), idfHargaBaru: idf(hargaBaru), pesan, baris, lepas, namaTerkunci };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_STOK_PACKING ' + JSON.stringify(stokPacking))
    if (!stokPacking.ok) throw new Error('tambah stok packing gagal: ' + stokPacking.pesan + ' ' + (stokPacking.potongan || ''))
    if (stokPacking.terkunci.nama !== true || stokPacking.terkunci.simpan !== true)
      throw new Error('form packing tidak dikunci saat kotak tambah stok terbuka: ' + JSON.stringify(stokPacking.terkunci))
    if (stokPacking.pesan !== '1 barang datang sudah dicatat.')
      throw new Error('pesan tambah stok packing salah: ' + stokPacking.pesan)
    if (stokPacking.baris.kuantitas !== stokPacking.idfBaru || stokPacking.baris.harga !== 'Rp.' + stokPacking.idfHargaAwal)
      throw new Error('baris packing tidak ikut berubah: ' + JSON.stringify(stokPacking.baris))
    if (stokPacking.lepas !== true) throw new Error('form packing tidak terbuka lagi setelah kotak ditutup')
    if (stokPacking.namaTerkunci !== true)
      throw new Error('nama packing langsung aktif padahal kategori belum dipilih')

    const lapisPacking = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      const kepala = () => barisBahan().find((x) => [...x.children].map(bersih)[2] === 'PKG-DUS-01');
      const sub = () => {
        const b = kepala();
        const hasil = [];
        let r = b && b.nextElementSibling;
        while (r && r.classList.contains('baris-lapisan')) {
          hasil.push([...r.children].map(bersih));
          r = r.nextElementSibling;
        }
        return hasil;
      };
      await sampai(() => (kepala() ? true : null), 15000, 'baris dus tampil');
      const tertutup = !(kepala().nextElementSibling && kepala().nextElementSibling.classList.contains('baris-lapisan'));
      const tanda = kepala().querySelector('button[aria-label^="Lihat 2 harga"]');
      if (!tanda) throw new Error('tanda dua harga dus tidak tampil');
      tanda.click();
      const dua = await sampai(() => (sub().length === 2 ? sub() : null), 15000, 'dua lapisan packing tampil setelah diklik');
      const kepalaIsi = [...kepala().children].map(bersih);
      const hargaAwal = bil(dua[0][4]);
      const hargaBaru = bil(dua[1][4]);
      const sisaLama = bil(dua[0][5]);
      const sisaBaru = bil(dua[1][5]);
      return {
        ok: true,
        tertutup,
        kepalaHarga: kepalaIsi[4],
        kepalaSisa: kepalaIsi[5],
        hargaAwal,
        hargaBaru,
        sisaLama,
        sisaBaru,
        idfHargaAwal: idf(hargaAwal),
        dua: dua.map((k) => k.join(' | ')),
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_LAPISAN_PACKING ' + JSON.stringify(lapisPacking))
    if (!lapisPacking.ok)
      throw new Error('lapisan packing tidak tampil: ' + lapisPacking.pesan + ' ' + (lapisPacking.potongan || ''))
    if (!lapisPacking.tertutup) throw new Error('lapisan packing tidak tersembunyi sebelum baris diklik')
    if (lapisPacking.kepalaHarga !== 'Rp.' + lapisPacking.idfHargaAwal)
      throw new Error('baris induk packing tidak memakai harga lapisan tertua: ' + lapisPacking.kepalaHarga)
    if (
      lapisPacking.hargaAwal !== stokPacking.hargaAwal ||
      lapisPacking.hargaBaru !== stokPacking.hargaBaru ||
      lapisPacking.sisaLama !== stokPacking.lama ||
      lapisPacking.sisaBaru !== 25
    ) {
      throw new Error('harga atau sisa per lapisan packing salah: ' + JSON.stringify(lapisPacking.dua))
    }

    for (const [nama, ukur] of [
      ['bahan barang', ukurBarang.ukur],
      ['bahan packing', ukurPacking.ukur],
    ]) {
      if (ukur.length < 7) throw new Error(`form ${nama} kurang kolom: ${JSON.stringify(ukur)}`)
      const tinggi = [...new Set(ukur.map((x) => x.tinggi))]
      if (tinggi.length !== 1) throw new Error(`tinggi isian form ${nama} tidak seragam: ${tinggi.join(',')}`)
      // Label mengambang mengecil saat isian sudah berisi, jadi tiap keadaan dibandingkan sendiri.
      const kunciUkuran = new Set(ukur.map((x) => x.jenisKendali + '-' + x.terisi))
      for (const kunci of kunciUkuran) {
        const ukuranLabel = [...new Set(ukur.filter((x) => x.jenisKendali + '-' + x.terisi === kunci).map((x) => x.labelUkuran))]
        if (ukuranLabel.length > 1)
          throw new Error(`ukuran label form ${nama} tidak seragam pada ${kunci}: ${ukuranLabel.join(',')}`)
      }
      const perBaris = new Map()
      for (const x of ukur) perBaris.set(x.atas, [...(perBaris.get(x.atas) ?? []), x])
      for (const [atas, isi] of perBaris) {
        const perKeadaan = new Map()
        for (const x of isi) {
          const kunci = x.jenisKendali + '-' + x.terisi
          perKeadaan.set(kunci, [...(perKeadaan.get(kunci) ?? []), x])
        }
        for (const [kunci, kelompok] of perKeadaan) {
          if (kelompok.length > 1 && new Set(kelompok.map((x) => x.labelAtas)).size !== 1)
            throw new Error(`label form ${nama} tidak sebaris di y=${atas} (${kunci}): ${JSON.stringify(kelompok)}`)
        }
        if (isi.length > 1 && new Set(isi.map((x) => x.lebar)).size !== 1)
          throw new Error(`lebar isian form ${nama} tidak sama di y=${atas}: ${JSON.stringify(isi)}`)
      }
    }

    // ---- Total nominal: kolom Nilai dan baris total ikut daftar yang tampil ----
    const totalNominal = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const angkaKolom = (t) => {
        const v = t.replace(/[^0-9,-]/g, '').replace(/\\./g, '').replace(/,/g, '.');
        return v === '' || Number.isNaN(Number(v)) ? 0 : Number(v);
      };
      const bacaDaftar = () => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Kuantitas'));
        if (!t) return null;
        const baris = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih));
        const kaki = [...t.querySelectorAll('tfoot td')].map(bersih);
        if (!kaki.length) return null;
        const label = kaki.find((k) => k !== '') || '';
        const total = angkaKolom(kaki.find((k) => k.includes('Rp')) || '');
        const jumlah = baris.reduce((a, b) => a + angkaKolom(b[6]), 0);
        return { baris, kaki, total, jumlah, label };
      };
      tombol('Daftar Bahan').click();
      tombol('Input Bahan Packing').click();
      const packingAwal = await sampai(() => {
        const d = bacaDaftar();
        return d && d.label === 'Total aset packing' ? d : null;
      }, 15000, 'total packing muncul');
      setNilai(isian('Cari bahan packing'), 'dus');
      const packingSaring = await sampai(() => {
        const d = bacaDaftar();
        return d && d.label === 'Total aset packing' && d.total > 0 && d.total < packingAwal.total ? d : null;
      }, 15000, 'total packing ikut pencarian dus');
      setNilai(isian('Cari bahan packing'), '');
      const packingUtuh = await sampai(() => {
        const d = bacaDaftar();
        return d && d.label === 'Total aset packing' && Math.abs(d.total - packingAwal.total) <= 1 ? true : null;
      }, 15000, 'total packing kembali utuh');
      tombol('Input Bahan Barang').click();
      await sampai(() => isian('Cari bahan'), 15000, 'tab bahan barang terbuka');
      const bahanAwal = await sampai(() => {
        const d = bacaDaftar();
        return d && d.label === 'Total aset bahan' ? d : null;
      }, 15000, 'total bahan muncul');
      setNilai(isian('Cari bahan'), 'triplek');
      const bahanSaring = await sampai(() => {
        const d = bacaDaftar();
        return d && d.label === 'Total aset bahan' && d.total > 0 && d.total < bahanAwal.total ? d : null;
      }, 15000, 'total bahan ikut pencarian triplek');
      setNilai(isian('Cari bahan'), '');
      const bahanUtuh = await sampai(() => {
        const d = bacaDaftar();
        return d && d.label === 'Total aset bahan' && Math.abs(d.total - bahanAwal.total) <= 1 ? true : null;
      }, 15000, 'total bahan kembali utuh');
      // Urut klik judul kolom Nilai: sekali naik, sekali lagi turun, tombol No. mengembalikan awal.
      // Teks judul dibaca lewat textContent: innerText thead lengket bisa kosong di jendela uji
      // yang tidak pernah dicat.
      const klikJudulNilai = () => {
        const semua = [...document.querySelectorAll('table.tabel thead .urut-judul')];
        const b = semua.find((x) => x.textContent.replace(/\\s+/g, ' ').trim() === 'Nilai (Rp)');
        if (!b)
          throw new Error(
            'judul kolom Nilai tidak ada; ada: ' + semua.map((x) => x.textContent.replace(/\\s+/g, ' ').trim()).join(' | '),
          );
        b.click();
      };
      const daftarNilai = () => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Kuantitas'));
        return [...t.querySelectorAll('tbody tr:not(.baris-lapisan)')].map((tr) => angkaKolom(bersih([...tr.children][6])));
      };
      klikJudulNilai();
      const nilaiNaik = await sampai(() => {
        const d = daftarNilai();
        return d.length > 1 && d.every((v, i, a) => i === 0 || a[i - 1] <= v) ? d : null;
      }, 10000, 'kolom Nilai urut naik');
      klikJudulNilai();
      const nilaiTurun = await sampai(() => {
        const d = daftarNilai();
        return d.length > 1 && d.every((v, i, a) => i === 0 || a[i - 1] >= v) ? d : null;
      }, 10000, 'kolom Nilai urut turun');
      document.querySelector('table.tabel thead .urut-judul').click();
      const balikNama = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Kuantitas'));
        const nama = [...t.querySelectorAll('tbody tr:not(.baris-lapisan)')].map((tr) => bersih([...tr.children][3]));
        return nama.length > 1 && nama.every((v, i, a) => i === 0 || a[i - 1].localeCompare(v, 'id') <= 0) ? nama : null;
      }, 10000, 'urutan awal kembali setelah klik No.');
      // Geser label total supaya baris total terlihat utuh di tangkapan layar berikutnya.
      const labelTotal = document.querySelector('table.tabel tfoot td[colspan="2"]');
      if (labelTotal) labelTotal.scrollIntoView({ block: 'center' });
      await new Promise((r) => setTimeout(r, 400));
      return {
        ok: true,
        packing: { label: packingAwal.label, total: packingAwal.total, jumlah: packingAwal.jumlah },
        packingSaring: { total: packingSaring.total, jumlah: packingSaring.jumlah },
        packingUtuh,
        bahan: { label: bahanAwal.label, total: bahanAwal.total, jumlah: bahanAwal.jumlah },
        bahanSaring: { total: bahanSaring.total, jumlah: bahanSaring.jumlah },
        bahanUtuh,
        nilaiNaik,
        nilaiTurun,
        balikNama,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-400) }))`)
    console.log('SMOKE_DEMO_TOTAL_NOMINAL ' + JSON.stringify(totalNominal))
    if (!totalNominal.ok) throw new Error('total nominal daftar gagal: ' + totalNominal.pesan + ' ' + (totalNominal.potongan || ''))
    if (totalNominal.packing.label !== 'Total aset packing')
      throw new Error('label total packing salah: ' + totalNominal.packing.label)
    if (Math.abs(totalNominal.packing.total - totalNominal.packing.jumlah) > 2)
      throw new Error('total packing tidak sama dengan jumlah nilai baris: ' + JSON.stringify(totalNominal.packing))
    if (Math.abs(totalNominal.packingSaring.total - totalNominal.packingSaring.jumlah) > 2)
      throw new Error('total packing hasil pencarian tidak sama dengan barisnya: ' + JSON.stringify(totalNominal.packingSaring))
    if (!totalNominal.packingUtuh) throw new Error('total packing tidak kembali utuh setelah pencarian dihapus')
    if (totalNominal.bahan.label !== 'Total aset bahan')
      throw new Error('label total bahan salah: ' + totalNominal.bahan.label)
    if (Math.abs(totalNominal.bahan.total - totalNominal.bahan.jumlah) > 2)
      throw new Error('total bahan tidak sama dengan jumlah nilai baris: ' + JSON.stringify(totalNominal.bahan))
    if (Math.abs(totalNominal.bahanSaring.total - totalNominal.bahanSaring.jumlah) > 2)
      throw new Error('total bahan hasil pencarian tidak sama dengan barisnya: ' + JSON.stringify(totalNominal.bahanSaring))
    if (!totalNominal.bahanUtuh) throw new Error('total bahan tidak kembali utuh setelah pencarian dihapus')
    if (!totalNominal.nilaiNaik || totalNominal.nilaiNaik.length < 2)
      throw new Error('kolom Nilai tidak urut naik saat judul diklik: ' + JSON.stringify(totalNominal.nilaiNaik))
    if (!totalNominal.nilaiTurun || totalNominal.nilaiTurun.length < 2)
      throw new Error('kolom Nilai tidak urut turun saat judul diklik lagi: ' + JSON.stringify(totalNominal.nilaiTurun))
    if (!totalNominal.balikNama || totalNominal.balikNama.length < 2)
      throw new Error('urutan awal tidak kembali setelah klik No.: ' + JSON.stringify(totalNominal.balikNama))
    await tunggu(300)
    const keadaanTotal = await jendela.webContents.executeJavaScript(`(() => {
      const t = document.querySelector('table.tabel');
      const kaki = t ? t.querySelector('tfoot td[colspan="2"]') : null;
      return {
        teks: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 500),
        kakiTerlihat: kaki ? kaki.getBoundingClientRect().top >= 0 && kaki.getBoundingClientRect().bottom <= window.innerHeight : false,
      };
    })()`)
    console.log('SMOKE_DEMO_KEADAAN_TOTAL ' + JSON.stringify(keadaanTotal))
    await geserBingkai(jendela)
    const gambarTotal = await jendela.webContents.capturePage()
    const pngTotal = gambarTotal.toPNG()
    const keluarTotal = keluar.replace(/\.png$/i, '-total-nominal.png')
    if (pngTotal.length > 1000) fs.writeFileSync(keluarTotal, pngTotal)
    console.log('SMOKE_DEMO_LAYAR_TOTAL ' + keluarTotal + ' ukuran=' + pngTotal.length)

    // ---- Potongan kemasan: tambah ukuran di Daftar Bahan, pilih di wizard Produksi ----
    const potongan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const alert = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const baca = () => {
        const s = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        const kayu = (s.bahan || []).find((x) => x.kode === 'BHN-KYU-01') || {};
        const barisTpl = (s.template_bahan || []).find((x) => x.template_id === 'tpl-4' && x.bahan_id === 'bhn-tp-01') || {};
        return { stokKayu: kayu.kuantitas, perTersimpan: barisTpl.per_kemasan ?? 0, pecahan: (s.bahan_pecahan || []).map((p) => p.jumlah_bagian) };
      };

      // Triplek contoh sudah punya potongan 5 dan 2. Tambah ukuran 4 lewat form Ubah bahan.
      tombol('Input Bahan Barang').click();
      await sampai(() => barisBahan().some((x) => [...x.children].map(bersih)[2] === 'BHN-KYU-01'), 20000, 'daftar bahan barang terbuka');
      const barisTriplek = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-KYU-01');
      const caraAwal = bersih([...barisTriplek.children][8]);
      const ubahB = await sampai(() => barisTriplek.querySelector('button[aria-label^="Ubah"]'), 15000, 'tombol ubah triplek');
      ubahB.click();
      await sampai(() => (isian('Produk per kemasan')?.value === '10' ? true : null), 15000, 'takaran utama triplek termuat');
      const duaAwal = await sampai(() => {
        const p1 = isian('Ukuran potongan lain ke-1');
        const p2 = isian('Ukuran potongan lain ke-2');
        return p1 && p2 && p1.value === '5' && p2.value === '2' ? [p1.value, p2.value] : null;
      }, 15000, 'dua potongan lama termuat di form');
      tombol('Tambah potongan lain').click();
      setNilai(await sampai(() => isian('Ukuran potongan lain ke-3'), 15000, 'kotak potongan ketiga muncul'), '4');
      const simpanB = await sampai(() => {
        const b = tombol('Simpan perubahan');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol simpan perubahan bahan aktif');
      simpanB.click();
      const tersimpan = await sampai(() => (alert().includes('sudah diperbarui') ? alert() : null), 20000, 'bahan triplek tersimpan');
      const caraSetelah = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-KYU-01');
        return b && bersih([...b.children][8]).includes('(juga 5, 2, 4)') ? bersih([...b.children][8]) : null;
      }, 15000, 'suffix potongan baru tampil di daftar');

      // Body Celengan Kayu (Proses Barang 1) memakai potongan 5. Ganti ke 4 di wizard: HPP naik.
      tombol('Produksi').click();
      await sampai(() => tombol('Proses Barang 1'), 20000, 'halaman produksi terbuka');
      tombol('Proses Barang 1').click();
      const ubahT = await sampai(() => document.querySelector("button[aria-label=\\"Ubah Body Celengan Kayu\\"]"), 20000, "tombol ubah body kayu");
      ubahT.click();
      const pilihPotongan = await sampai(() => pilih('Ukuran potongan BHN-KYU-01'), 15000, 'pilihan potongan triplek muncul di komposisi');
      const awalPilih = pilihPotongan.options[pilihPotongan.selectedIndex].text.trim();
      const opsiPotongan = [...pilihPotongan.options].map((o) => o.textContent.trim());
      setNilai(pilihPotongan, '4');
      const hppBaru = await sampai(() => {
        const c = chip().find((t) => t.indexOf('HPP 1 produk Rp') === 0);
        return c === 'HPP 1 produk Rp.12.020' ? c : null;
      }, 15000, 'HPP wizard ikut potongan 4');
      const simpanT = await sampai(() => {
        const b = tombol('Simpan perubahan');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol simpan perubahan template aktif');
      simpanT.click();
      const pesanTemplate = await sampai(() => (alert().includes('diperbarui') ? alert() : null), 20000, 'template body kayu tersimpan');

      // Catat produksi rantai: body kayu 50 (potongan 4 -> HPP 12.019,88), body siap 50,
      // lalu Ka'bah 50 yang ikut HPP beku barunya. Duplex sengaja berlapis dua di uji lapisan
      // sebelumnya (350 tertua diganti 900 -> 1.400, 10 baru @1.800), jadi body siap memotong
      // 50 lembar tertua @1.400 = 70.000 -> total 850.994 (HPP 17.019,88), bukan 825.994.
      tombol('Catat produksi').click();
      const kotakTpl = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template produksi muncul');
      const pilihTemplate = async (nama) => {
        const kotak = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template produksi muncul lagi');
        const o = [...kotak.options].find((x) => x.textContent.trim().startsWith(nama));
        if (!o) throw new Error('template tidak ada di pilihan: ' + nama);
        setNilai(kotak, o.value);
        setNilai(isian('Jumlah produk'), '50');
        // Isi bahan tertutup secara bawaan; dibuka supaya tabel pratinjau bisa dibaca uji ini.
        const tutup = await sampai(
          () => {
            const tabel = [...document.querySelectorAll('table.tabel')].filter((t) =>
              t.textContent.includes('Sisa di gudang'),
            );
            if (tabel.length && tabel.every((t) => t.getBoundingClientRect().height)) return true;
            for (const b of [...document.querySelectorAll('button')]) {
              if (bersih(b).includes('Tampilkan isi bahan')) b.click();
            }
            return null;
          },
          15000,
          'isi bahan terbuka untuk ' + nama,
        );
        await sampai(
          () => ![...document.querySelectorAll('button')].some((x) => bersih(x).includes('Tampilkan isi bahan')),
          8000,
          'isi bahan terbuka untuk ' + nama,
        );
        return o;
      };
      const pratinjau = () => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Sisa di gudang'));
        if (!t || !t.getBoundingClientRect().height) return [];
        return [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih).join(' | '));
      };
      const catat = async (nama) => {
        const b = await sampai(() => {
          const tom = tombol('Simpan catatan');
          return tom && !tom.disabled ? tom : null;
        }, 15000, 'tombol simpan catatan aktif untuk ' + nama);
        b.click();
        return await sampai(() => (alert().includes(nama + ' 50 barang tercatat') ? alert() : null), 25000, 'produksi ' + nama + ' tersimpan');
      };
      await pilihTemplate('Body Celengan Kayu');
      const barisPratinjau = await sampai(() => (pratinjau().length === 3 ? pratinjau() : null), 15000, 'pratinjau tiga bahan body muncul');
      const chipBody = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.12.019,88') && c.includes('Total HPP Rp.600.994') ? c : null;
      }, 15000, 'pratinjau HPP body potongan 4 muncul');
      const tercatatBody = await catat('Body Celengan Kayu');
      await pilihTemplate("Body Ka'bah 20 Siap");
      const tercatatSiap = await catat("Body Ka'bah 20 Siap");
      await pilihTemplate("Ka'bah 20 Siap Rakit");
      const chipRakit = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.17.019,88') && c.includes('Total HPP Rp.850.994') ? c : null;
      }, 15000, 'pratinjau HPP P3 potongan 4 muncul');
      const tercatatRakit = await catat("Ka'bah 20 Siap Rakit");
      await pilihTemplate("Celengan Ka'bah 20 cm");
      const jualTerisi = await sampai(() => (/20\.000$/.test(isian('Harga jual 1 pcs').value) ? '20.000' : null), 15000, "harga jual Ka'bah terisi");
      const chipPratinjau = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp.17.019,88') && c.includes('Total HPP Rp.850.994') ? c : null;
      }, 15000, 'pratinjau HPP potongan 4 muncul');
      const tercatat = await catat("Celengan Ka'bah 20 cm");
      const sesudah = baca();
      return { ok: true, caraAwal, duaAwal, tersimpan, caraSetelah, awalPilih, opsiPotongan, hppBaru, pesanTemplate, barisPratinjau, chipBody, tercatatBody, tercatatSiap, chipRakit, tercatatRakit, jualTerisi, chipPratinjau, tercatat, sesudah };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_POTONGAN ' + JSON.stringify(potongan))
    if (!potongan.ok) throw new Error('alur potongan kemasan gagal: ' + potongan.pesan + ' ' + (potongan.potongan || ''))
    if (potongan.caraAwal !== '1 lembar untuk 10 produk (juga 5, 2)')
      throw new Error('kolom cara pakai triplek awal salah: ' + potongan.caraAwal)
    if (potongan.duaAwal.join(',') !== '5,2')
      throw new Error('potongan lama tidak termuat di form ubah: ' + potongan.duaAwal.join(','))
    if (!potongan.tersimpan.includes('Triplek Lwp 3 mm 120x240'))
      throw new Error('pesan simpan bahan potongan salah: ' + potongan.tersimpan)
    if (!potongan.caraSetelah.includes('(juga 5, 2, 4)'))
      throw new Error('suffix potongan baru salah: ' + potongan.caraSetelah)
    if (potongan.awalPilih !== '1 Lembar untuk 5 produk')
      throw new Error('potongan tersimpan di template tidak terpilih saat ubah: ' + potongan.awalPilih)
    if (potongan.opsiPotongan.join('|') !== '1 Lembar untuk 10 produk|1 Lembar untuk 2 produk|1 Lembar untuk 4 produk|1 Lembar untuk 5 produk')
      throw new Error('pilihan potongan di wizard salah: ' + potongan.opsiPotongan.join('|'))
    if (potongan.hppBaru !== 'HPP 1 produk Rp.12.020')
      throw new Error('HPP wizard tidak ikut potongan: ' + potongan.hppBaru)
    if (!potongan.pesanTemplate.includes('Rp.12.020'))
      throw new Error('pesan simpan template potongan salah: ' + potongan.pesanTemplate)
    if (!/Triplek Lwp 3 mm 120x240 1 Lembar untuk 4 produk \| 12,5 Lembar \| 20 Lembar \| Rp.525\.000/.test(potongan.barisPratinjau[0]))
      throw new Error('baris pratinjau triplek potongan 4 salah: ' + potongan.barisPratinjau[0])
    if (!potongan.chipBody.includes('HPP 1 produk Rp.12.019,88') || !potongan.chipBody.includes('Total HPP Rp.600.994'))
      throw new Error('HPP body potongan 4 salah: ' + potongan.chipBody.join(' / '))
    if (!potongan.tercatatBody.includes('HPP 1 produk Rp.12.019,88'))
      throw new Error('pesan produksi body potongan salah: ' + potongan.tercatatBody)
    if (!potongan.tercatatSiap.includes('HPP 1 produk Rp.17.019,88'))
      throw new Error('HPP beku tidak ikut ke body siap (duplex lapisan tertua 1.400): ' + potongan.tercatatSiap)
    if (!potongan.tercatatRakit.includes('HPP 1 produk Rp.17.019,88'))
      throw new Error('HPP beku tidak ikut ke P3 rakit: ' + potongan.tercatatRakit)
    if (potongan.jualTerisi !== '20.000')
      throw new Error("harga jual Ka'bah tidak terisi: " + potongan.jualTerisi)
    if (!potongan.chipPratinjau.includes('HPP 1 produk Rp.17.019,88') || !potongan.chipPratinjau.includes('Total HPP Rp.850.994'))
      throw new Error('pratinjau HPP potongan 4 salah: ' + potongan.chipPratinjau.join(' / '))
    if (!potongan.tercatat.includes('HPP 1 produk Rp.17.019,88'))
      throw new Error('pesan produksi potongan salah: ' + potongan.tercatat)
    if (potongan.sesudah.perTersimpan !== 4)
      throw new Error('ukuran potongan 4 tidak tersimpan di template: ' + potongan.sesudah.perTersimpan)
    if (potongan.sesudah.pecahan.join(',') !== '5,2,4')
      throw new Error('pecahan tidak tersimpan utuh: ' + potongan.sesudah.pecahan.join(','))
    if (potongan.sesudah.stokKayu !== 7.5)
      throw new Error('stok triplek tidak terpotong 12,5: ' + potongan.sesudah.stokKayu)

    // ---- Empat penyesuaian Daftar Bahan: saran satuan 1 huruf, cari min 2 huruf, lapisan ----
    // ---- tersembunyi + tanda, dan urut A-Z di kedua tabel. ----
    const rapih = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${bacaForm}
      tombol('Daftar Bahan').click();
      await sampai(() => isian('Nama barang'), 20000, 'halaman daftar bahan terbuka');

      const namaKolom = () => barisBahan().map((x) => bersih([...x.children][3].querySelector('p') || [...x.children][3]));
      const urut = (daftar) => daftar.every((n, i) => i === 0 || daftar[i - 1].localeCompare(n, 'id') <= 0);
      const abjadBarang = urut(namaKolom());
      const barisSemua = barisBahan().length;

      // Satuan berupa select standar: Lembar dan Roll tersedia, pilihan langsung terpakai.
      const satuanBarang = isian('Satuan bahan');
      await sampai(() => (satuanBarang && satuanBarang.options.length > 1 ? true : null), 10000, 'pilihan satuan bahan muncul');
      const opsiSatuan = [...satuanBarang.options].map((o) => o.value);
      setNilai(satuanBarang, 'Lembar');
      const terpakai = await sampai(() => (satuanBarang.value === 'Lembar' ? true : null), 8000, 'satuan lembar terpakai');
      const panelTutup = !document.querySelector('button[aria-label^="Pakai satuan"]');
      setNilai(satuanBarang, '');

      // Cari bahan: 1 huruf belum menyaring, 2 huruf menyaring, kosong kalau tidak cocok.
      const cari = isian('Cari bahan');
      const jarakIkon = parseFloat(getComputedStyle(cari).paddingLeft) >= 30;
      setNilai(cari, 'k');
      const satuHuruf = await sampai(() => (teks().includes('Satu huruf lagi') ? true : null), 8000, 'petunjuk satu huruf lagi');
      const barisSatuHuruf = barisBahan().length;
      setNilai(cari, 'ka');
      const tersaring = await sampai(
        () => (barisBahan().length > 0 && barisBahan().length < barisSemua ? true : null),
        8000,
        'daftar tersaring dua huruf',
      );
      const barisSaring = barisBahan().length;
      const cocok = barisBahan().every((x) => {
        const k = [...x.children].map(bersih);
        return (k[3] + ' ' + k[2]).toLowerCase().includes('ka');
      });
      const chipSaring = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes(' dari '));
      setNilai(cari, 'zz');
      const kosong = await sampai(
        () => (teks().includes('Tidak ada bahan yang cocok') && barisBahan().length === 0 ? true : null),
        8000,
        'keadaan kosong cari bahan',
      );
      const chipKosong = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes(' dari '));
      setNilai(cari, '');
      const balikPenuh = await sampai(() => (barisBahan().length === barisSemua ? true : null), 8000, 'daftar kembali utuh');

      // Lapisan duplex: tersembunyi, ada tanda, klik baris membuka, klik lagi menutup.
      const kepala = () => barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-CTK-03');
      const tandaSatu = document.querySelectorAll('button[aria-label^="Lihat 2 harga"]').length;
      const lapisTerlihat = () => {
        const b = kepala();
        let n = 0;
        let r = b && b.nextElementSibling;
        while (r && r.classList.contains('baris-lapisan')) { n++; r = r.nextElementSibling; }
        return n;
      };
      const sembunyiAwal = lapisTerlihat() === 0;
      [...kepala().children][2].click();
      const bukaKlik = await sampai(() => (lapisTerlihat() === 2 ? true : null), 8000, 'lapisan duplex terbuka dengan klik baris');
      [...kepala().children][2].click();
      const tutupKlik = await sampai(() => (lapisTerlihat() === 0 ? true : null), 8000, 'lapisan duplex tertutup dengan klik baris');

      // Tab packing: urut abjad, saran satuan, cari, tanda lapisan.
      tombol('Input Bahan Packing').click();
      await sampai(() => pilih('Kategori bahan packing'), 20000, 'tab bahan packing');
      const abjadPacking = urut(barisBahan().map((x) => bersih([...x.children][3].querySelector('p') || [...x.children][3])));
      const barisSemuaPk = barisBahan().length;
      setNilai(isian('Satuan bahan packing'), 'Roll');
      const terpakaiPk = await sampai(() => (isian('Satuan bahan packing').value === 'Roll' ? true : null), 8000, 'satuan roll terpakai');
      setNilai(isian('Satuan bahan packing'), '');
      const cariPk = isian('Cari bahan packing');
      const jarakIkonPk = parseFloat(getComputedStyle(cariPk).paddingLeft) >= 30;
      setNilai(cariPk, 'du');
      const tersaringPk = await sampai(
        () => (barisBahan().length > 0 && barisBahan().length < barisSemuaPk ? true : null),
        8000,
        'daftar packing tersaring',
      );
      const barisSaringPk = barisBahan().length;
      const cocokPk = barisBahan().every((x) => {
        const k = [...x.children].map(bersih);
        return (k[3] + ' ' + k[2]).toLowerCase().includes('du');
      });
      setNilai(cariPk, '');
      const balikPenuhPk = await sampai(() => (barisBahan().length === barisSemuaPk ? true : null), 8000, 'daftar packing kembali utuh');
      const kepalaPk = () => barisBahan().find((x) => [...x.children].map(bersih)[2] === 'PKG-DUS-01');
      const tandaSatuPk = document.querySelectorAll('button[aria-label^="Lihat 2 harga"]').length;
      const lapisTerlihatPk = () => {
        const b = kepalaPk();
        let n = 0;
        let r = b && b.nextElementSibling;
        while (r && r.classList.contains('baris-lapisan')) { n++; r = r.nextElementSibling; }
        return n;
      };
      const sembunyiAwalPk = lapisTerlihatPk() === 0;
      [...kepalaPk().children][2].click();
      const bukaKlikPk = await sampai(() => (lapisTerlihatPk() === 2 ? true : null), 8000, 'lapisan dus terbuka dengan klik baris');
      [...kepalaPk().children][2].click();
      const tutupKlikPk = await sampai(() => (lapisTerlihatPk() === 0 ? true : null), 8000, 'lapisan dus tertutup dengan klik baris');

      return {
        ok: true,
        jarakIkon,
        jarakIkonPk,
        abjadBarang,
        abjadPacking,
        barisSemua,
        barisSemuaPk,
        terpakai,
        terpakaiPk,
        opsiSatuan,
        panelTutup,
        satuHuruf,
        barisSatuHuruf,
        tersaring,
        tersaringPk,
        barisSaring,
        barisSaringPk,
        cocok,
        cocokPk,
        chipSaring,
        kosong,
        chipKosong,
        balikPenuh,
        balikPenuhPk,
        tandaSatu,
        tandaSatuPk,
        sembunyiAwal,
        sembunyiAwalPk,
        bukaKlik,
        tutupKlik,
        bukaKlikPk,
        tutupKlikPk,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_RAPIH ' + JSON.stringify(rapih))
    if (!rapih.ok) throw new Error('penyesuaian daftar bahan gagal: ' + rapih.pesan + ' ' + (rapih.potongan || ''))
    if (!rapih.jarakIkon) throw new Error('ikon kaca pembesar menimpa teks kotak cari bahan')
    if (!rapih.jarakIkonPk) throw new Error('ikon kaca pembesar menimpa teks kotak cari bahan packing')
    if (!rapih.abjadBarang) throw new Error('daftar bahan barang tidak urut A-Z')
    if (!rapih.abjadPacking) throw new Error('daftar bahan packing tidak urut A-Z')
    if (!rapih.terpakai) throw new Error('satuan lembar tidak bisa dipilih')
    if (!rapih.opsiSatuan.includes('Lembar') || !rapih.opsiSatuan.includes('Roll'))
      throw new Error('pilihan satuan standar tidak lengkap: ' + rapih.opsiSatuan.join('|'))
    if (!rapih.panelTutup) throw new Error('saran satuan masih muncul walau sudah sama persis')
    if (!rapih.terpakaiPk) throw new Error('satuan roll tidak bisa dipilih')
    if (!rapih.satuHuruf) throw new Error('petunjuk satu huruf lagi tidak muncul')
    if (rapih.barisSatuHuruf !== rapih.barisSemua)
      throw new Error('satu huruf sudah menyaring daftar: ' + rapih.barisSatuHuruf + ' dari ' + rapih.barisSemua)
    if (!rapih.tersaring) throw new Error('dua huruf tidak menyaring daftar bahan')
    if (!rapih.cocok) throw new Error('hasil saring bahan tidak cocok dengan kata cari')
    if (rapih.chipSaring !== rapih.barisSaring + ' dari ' + rapih.barisSemua + ' bahan')
      throw new Error('chip jumlah hasil saring bahan salah: ' + rapih.chipSaring)
    if (!rapih.kosong) throw new Error('keadaan kosong cari bahan tidak muncul')
    if (rapih.chipKosong !== '0 dari ' + rapih.barisSemua + ' bahan')
      throw new Error('chip kosong cari bahan salah: ' + rapih.chipKosong)
    if (!rapih.balikPenuh) throw new Error('daftar bahan tidak kembali utuh setelah cari dihapus')
    if (!rapih.tersaringPk) throw new Error('dua huruf tidak menyaring daftar packing')
    if (!rapih.cocokPk) throw new Error('hasil saring packing tidak cocok dengan kata cari')
    if (!rapih.balikPenuhPk) throw new Error('daftar packing tidak kembali utuh setelah cari dihapus')
    if (rapih.tandaSatu !== 1) throw new Error('tanda dua harga di tabel bahan harus tepat satu: ' + rapih.tandaSatu)
    if (rapih.tandaSatuPk !== 1) throw new Error('tanda dua harga di tabel packing harus tepat satu: ' + rapih.tandaSatuPk)
    if (!rapih.sembunyiAwal) throw new Error('lapisan duplex tidak tersembunyi saat daftar dibuka')
    if (!rapih.sembunyiAwalPk) throw new Error('lapisan dus tidak tersembunyi saat daftar dibuka')
    if (!rapih.bukaKlik || !rapih.tutupKlik) throw new Error('klik baris duplex tidak membuka/menutup lapisan')
    if (!rapih.bukaKlikPk || !rapih.tutupKlikPk) throw new Error('klik baris dus tidak membuka/menutup lapisan')
    if (rapih.barisSaringPk !== 3) throw new Error('hasil saring dus tidak tiga baris: ' + rapih.barisSaringPk)

    const muatReset = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    const diklik = await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('.demo-banner button')].find((x) => x.innerText.includes('Restore data'));
      if (!b) return false;
      b.click();
      return true;
    })()`)
    if (!diklik) throw new Error('tombol Reset data tidak ditemukan')
    await Promise.race([muatReset, tunggu(20000)])
    const reset = await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 15000;
      while (Date.now() < batas) {
        if (document.body.innerText.includes('Resin Epoxy Set 1 kg')) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return {
        adaContoh: document.body.innerText.includes('Resin Epoxy Set 1 kg'),
        adaUji: document.body.innerText.includes('BHN-SMOKE-01') || document.body.innerText.includes('Bahan Smoke Dua Baru'),
        baris: document.querySelectorAll('tbody tr').length,
        kategori: [...document.querySelectorAll('select[aria-label="Kategori bahan"] option')].map((o) => o.value),
        simpanan: !!localStorage.getItem('namu-demo-v2'),
      };
    })()`)
    console.log('SMOKE_DEMO_RESET ' + JSON.stringify(reset))
    if (!reset.adaContoh) throw new Error('data contoh tidak kembali setelah reset')
    if (reset.adaUji) throw new Error('bahan uji masih ada setelah reset')
    if (reset.baris !== 18) throw new Error('daftar contoh setelah reset tidak lengkap: ' + reset.baris)
    if (reset.kategori.join(',') !== '+tambah,Bahan Baku,Cat,Cetak,Kaleng,Kayu') {
      throw new Error('kategori uji masih ada setelah reset: ' + reset.kategori.join(','))
    }
    const produksiReset = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Produksi').click();
      await sampai(() => (isian('Nama template') ? true : null), 20000, 'tab template muncul setelah reset');
      tombol('Template Barang').click();
      const daftar = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.endsWith('template'));
        return c || null;
      }, 15000, 'chip jumlah template muncul');
      tombol('Catat produksi').click();
      const kotakTpl = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template muncul');
      const opsi = [...kotakTpl.options].map((o) => o.textContent.trim());
      const catatan = await sampai(() => {
        const c = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.endsWith('catatan'));
        return c || null;
      }, 15000, 'chip riwayat produksi muncul');
      tombol('Daftar Bahan').click();
      const stokKayu = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-KYU-01');
        return b ? bersih([...b.children][5]) : null;
      }, 20000, 'baris triplek muncul setelah reset');
      return { daftar, opsi, catatan, stokKayu };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_PRODUKSI_RESET ' + JSON.stringify(produksiReset))
    if (!produksiReset.opsi) throw new Error('menu Produksi tidak terbuka setelah reset: ' + produksiReset.pesan)
    if (produksiReset.daftar !== '4 template') throw new Error('daftar template setelah reset salah: ' + produksiReset.daftar)
    if (
      produksiReset.opsi.length !== 16 ||
      !produksiReset.opsi.some((t) => t.startsWith("Celengan Ka'bah 20 cm")) ||
      !produksiReset.opsi.some((t) => t.startsWith('Celengan Kaleng Motif')) ||
      !produksiReset.opsi.some((t) => t.startsWith('Body Celengan Kayu')) ||
      !produksiReset.opsi.some((t) => t.startsWith("Body Ka'bah 20 Siap"))
    )
      throw new Error('daftar template setelah reset salah: ' + produksiReset.opsi.join(', '))
    if (produksiReset.catatan !== '0 catatan')
      throw new Error('riwayat produksi tidak ikut dibersihkan saat reset: ' + produksiReset.catatan)
    if (produksiReset.stokKayu !== '30')
      throw new Error('stok triplek contoh tidak kembali setelah reset: ' + produksiReset.stokKayu)

    const rejeckReset = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Data Rejeck Bahan').click();
      const kosong = await sampai(
        () => (teks().includes('Belum ada catatan rejeck') ? [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini')) : null),
        20000,
        'daftar rejeck bersih setelah reset',
      );
      tombol('Daftar Bahan').click();
      const stokPaku = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-BBK-05');
        return b ? bersih([...b.children][5]) : null;
      }, 20000, 'baris paku setelah reset');
      const takaran = await sampai(() => {
        const b = barisBahan().find((x) => [...x.children].map(bersih)[2] === 'BHN-BBK-05');
        return b ? bersih([...b.children][9]) : null;
      }, 20000, 'takaran biji paku setelah reset');
      return { kosong, stokPaku, takaran };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_RESET ' + JSON.stringify(rejeckReset))
    if (rejeckReset.ok === false) throw new Error('daftar rejeck setelah reset gagal: ' + rejeckReset.pesan)
    if (rejeckReset.kosong !== 'Rugi bulan ini Rp.0')
      throw new Error('catatan rejeck tidak ikut dibersihkan saat reset: ' + rejeckReset.kosong)
    if (rejeckReset.stokPaku !== '12') throw new Error('stok paku tidak kembali setelah reset: ' + rejeckReset.stokPaku)
    if (rejeckReset.takaran !== '320 biji')
      throw new Error('takaran biji paku tidak tampil di daftar bahan: ' + rejeckReset.takaran)

    const kirimReset = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await keKirim();
      const kosong = await sampai(() => {
        const total = chip('0 barang minggu ini');
        const hari = chip('0 hari ada kirim');
        const tanpa = kalHari().every((b) => !kalBuah(b));
        return total && hari && tanpa ? { total, hari } : null;
      }, 20000, 'kalender kosong setelah reset');
      tombol('Data Return').click();
      const nol = await sampai(() => {
        const kirim = chip('0 barang dikirim');
        const balik = chip('Return 0 barang');
        const berhasil = chip('Berhasil 0 barang');
        return kirim && balik && berhasil ? { kirim, balik, berhasil } : null;
      }, 20000, 'chip return nol setelah reset');
      return { ok: true, kosong, nol };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_KIRIM_RESET ' + JSON.stringify(kirimReset))
    if (kirimReset.ok === false) throw new Error('Data Pengiriman/Return setelah reset gagal: ' + kirimReset.pesan)
    if (!kirimReset.kosong) throw new Error('daftar pengiriman tidak ikut dibersihkan saat reset')
    if (!kirimReset.nol) throw new Error('chip return tidak kembali nol setelah reset: ' + JSON.stringify(kirimReset.nol))

    // Cabang "belum diisi" kolom Nilai: template yang dibuat lewat wizard tidak pernah membawa
    // harga jual, jadi di dasar jual barisnya tampil "belum diisi" dan tetap dihitung nol di
    // total. Produksi tiga buah membuktikan cabang itu jalan dengan stok nyata, bukan hanya
    // baris stok nol; urut klik judul Nilai sudah diuji di STOK_JADI dengan angka bukan nol.
    const tanpaHarga = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const angkaRp = (t) => {
        const v = t.replace(/[^0-9,-]/g, '').replace(/\\./g, '').replace(/,/g, '.');
        return v === '' || Number.isNaN(Number(v)) ? 0 : Number(v);
      };
      const tabelRingkas = () =>
        [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('HPP per barang'));
      const barisRingkas = () => {
        const t = tabelRingkas();
        return t ? [...t.querySelectorAll('tbody tr')].map((tr) => {
          const kolom = [...tr.children].map(bersih);
          kolom[4] = bacaStok(tr.children[4]).jumlah;
          return kolom;
        }) : [];
      };
      const kakiRingkas = () => {
        const t = tabelRingkas();
        if (!t) return null;
        const kaki = [...t.querySelectorAll('tfoot td')].map(bersih);
        return { label: kaki.find((k) => k !== '') || '', total: angkaRp(kaki.find((k) => k.includes('Rp')) || '') };
      };
      const segmenNilai = (nama) =>
        [...document.querySelectorAll('.segmen[aria-label="Dasar nilai stok"] button')].find((b) => bersih(b) === nama);

      // Rantai tiga tingkat tanpa harga jual: Proses Barang 1 (bahan) -> Proses Barang 2
      // (komponen P1) -> Template Barang (komponen P2). Harga jual tetap kosong, jadi dasar
      // jual tetap menulis "belum diisi" dan dihitung nol di total.
      tombol('Produksi').click();
      const tabP1 = await sampai(() => tombol('Proses Barang 1'), 20000, 'tab Proses Barang 1 muncul');
      tabP1.click();
      setNilai(await sampai(() => isian('Nama template'), 20000, 'isian nama template muncul'), 'P1 Tanpa Harga');
      setNilai(isian('Stok minimum template'), '3');
      setNilai(pilih('Satuan barang'), 'Buah');
      const kotakKat = await sampai(() => pilih('Kategori bahan template'), 15000, 'pilihan kategori template muncul');
      const kat = [...kotakKat.options].find((o) => o.textContent.trim() === 'Cetak');
      if (!kat) throw new Error('kategori Cetak tidak ada di pilihan wizard');
      setNilai(kotakKat, kat.value);
      const centang = await sampai(
        () => document.querySelector('input[aria-label="Centang bahan BHN-CTK-01"]'),
        15000,
        'centang bahan Cetak muncul',
      );
      centang.click();
      setNilai(await sampai(() => isian('Butuh 1 produk BHN-CTK-01'), 15000, 'isian butuh bahan Cetak muncul'), '1');
      tombol('Pilih Bahan').click();
      await sampai(() => chip('1 bahan'), 10000, 'bahan terkunci di komposisi');
      tombol('Buat Proses Barang 1').click();
      const pesanP1 = await sampai(
        () => (alert().includes('P1 Tanpa Harga') && alert().includes('dibuat dengan 1 bahan') ? alert() : null),
        20000,
        'template P1 tanpa harga dibuat',
      );
      tombol('Proses Barang 2').click();
      await sampai(() => (isian('Nama template') ? true : null), 20000, 'wizard Proses Barang 2 muncul');
      setNilai(isian('Nama template'), 'P2 Tanpa Harga');
      setNilai(pilih('Satuan barang'), 'Buah');
      setNilai(isian('Stok minimum template'), '3');
      const centangKomponen = await sampai(
        () => document.querySelector('input[aria-label="Centang P1 P1 Tanpa Harga"]'),
        15000,
        'centang komponen P1 muncul',
      );
      centangKomponen.click();
      setNilai(await sampai(() => isian('Butuh 1 produk P1 Tanpa Harga'), 15000, 'isian butuh P1 muncul'), '1');
      tombol('Pilih P1').click();
      await sampai(() => chip('1 P1'), 10000, 'komponen P1 terkunci di komposisi');
      tombol('Buat Proses Barang 2').click();
      const pesanP2 = await sampai(
        () => (alert().includes('P2 Tanpa Harga') ? alert() : null),
        20000,
        'template P2 tanpa harga dibuat',
      );
      tombol('Proses Barang 3').click();
      await sampai(() => (isian('Nama template') ? true : null), 20000, 'wizard Proses Barang 3 muncul');
      setNilai(isian('Nama template'), 'P3 Tanpa Harga');
      setNilai(isian('Stok minimum template'), '3');
      const centangP3 = await sampai(
        () => document.querySelector('input[aria-label="Centang P2 P2 Tanpa Harga"]'),
        15000,
        'centang komponen P2 muncul',
      );
      centangP3.click();
      setNilai(await sampai(() => isian('Butuh 1 produk P2 Tanpa Harga'), 15000, 'isian butuh P2 muncul'), '1');
      tombol('Pilih P2').click();
      await sampai(() => chip('1 P2'), 10000, 'komponen P2 terkunci di komposisi');
      tombol('Buat Proses Barang 3').click();
      const pesanP3 = await sampai(
        () => (alert().includes('P3 Tanpa Harga') && alert().includes('dibuat dengan 1 P2') ? alert() : null),
        20000,
        'template P3 tanpa harga dibuat',
      );
      const tabTemplate = await sampai(() => tombol('Template Barang'), 20000, 'tab Template Barang muncul');
      tabTemplate.click();
      await sampai(() => (isian('Nama template') ? true : null), 20000, 'wizard Template Barang muncul');
      setNilai(isian('Nama template'), 'Uji Tanpa Harga');
      const centangKomponen2 = await sampai(
        () => document.querySelector('input[aria-label="Centang P3 P3 Tanpa Harga"]'),
        15000,
        'centang komponen P3 muncul',
      );
      centangKomponen2.click();
      setNilai(await sampai(() => isian('Butuh 1 produk P3 Tanpa Harga'), 15000, 'isian butuh P3 muncul'), '1');
      tombol('Pilih P3').click();
      await sampai(() => chip('1 P3'), 10000, 'komponen P2 terkunci di komposisi');
      tombol('Buat Template Barang').click();
      const pesanBuat = await sampai(
        () => (alert().includes('Uji Tanpa Harga') && alert().includes('dibuat dengan 1 P3') ? alert() : null),
        20000,
        'template tanpa harga dibuat',
      );

      const tabStok = await sampai(() => tombol('Stok barang'), 20000, 'tab Stok barang muncul');
      tabStok.click();
      await sampai(() => barisRingkas().some((k) => k[1] === 'Uji Tanpa Harga'), 20000, 'produk tanpa harga masuk ringkasan');
      const modalAwal = kakiRingkas();
      const barisModal = barisRingkas().find((k) => k[1] === 'Uji Tanpa Harga');
      segmenNilai('Nilai jual').click();
      const jualSetelah = await sampai(() => {
        const b = barisRingkas().find((k) => k[1] === 'Uji Tanpa Harga');
        return b && b[3] === 'belum diisi' && b[5] === 'belum diisi' ? b : null;
      }, 10000, 'nilai jual belum diisi muncul');
      const kakiJual = kakiRingkas();
      // Produk tanpa harga jual tetap bisa dicatat produksinya: dasar modal memakai HPP,
      // dasar jual menulis "belum diisi" dan tidak menghitung apa pun ke total. Stok tiga
      // buah memastikan cabang ini benar-benar jalan, bukan sekadar baris stok nol.
      segmenNilai('Nilai modal').click();
      await sampai(() => {
        const b = barisRingkas().find((k) => k[1] === 'Uji Tanpa Harga');
        return b && b[5] === 'Rp.0' ? b : null;
      }, 10000, 'kembali ke dasar modal');
      tombol('Catat produksi').click();
      const kotakTpl = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template catat produksi muncul');
      const opsiTpl = [...kotakTpl.options].find((o) => o.textContent.trim().startsWith('Uji Tanpa Harga'));
      if (!opsiTpl) throw new Error('template uji tidak ada di pilihan catat produksi');
      const catatProduksi = async (nama) => {
        const kotak = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template catat produksi muncul lagi');
        const o = [...kotak.options].find((x) => x.textContent.trim().startsWith(nama));
        if (!o) throw new Error('template tidak ada di pilihan catat produksi: ' + nama);
        setNilai(kotak, o.value);
        setNilai(isian('Jumlah produk'), '3');
        const b = await sampai(() => {
          const tom = tombol('Simpan catatan');
          return tom && !tom.disabled ? tom : null;
        }, 15000, 'tombol Simpan catatan aktif untuk ' + nama);
        b.click();
        return await sampai(() => (alert().includes(nama + ' 3 barang tercatat') ? alert() : null), 20000, 'produksi ' + nama + ' tercatat');
      };
      await catatProduksi('P1 Tanpa Harga');
      await catatProduksi('P2 Tanpa Harga');
      await catatProduksi('P3 Tanpa Harga');
      const pesanCatat = await catatProduksi('Uji Tanpa Harga');
      const tabStok3 = await sampai(() => tombol('Stok barang'), 20000, 'tab Stok barang muncul lagi');
      tabStok3.click();
      const stok3 = await sampai(() => {
        const b = barisRingkas().find((k) => k[1] === 'Uji Tanpa Harga');
        return b && b[4] === '3' && b[5] === 'Rp.1.200' ? b : null;
      }, 15000, 'stok 3 dengan nilai modal 1.200');
      const modalSetelah = kakiRingkas();
      segmenNilai('Nilai jual').click();
      const jualStok3 = await sampai(() => {
        const b = barisRingkas().find((k) => k[1] === 'Uji Tanpa Harga');
        return b && b[5] === 'belum diisi' ? b : null;
      }, 10000, 'stok 3 tetap belum diisi di dasar jual');
      const kakiJualSetelah = kakiRingkas();
      const peringatanSetengah = [];
      for (const [filter, nama] of [['½ jadi', 'P1 Tanpa Harga'], ['½ jadi 2', 'P2 Tanpa Harga'], ['½ jadi 3', 'P3 Tanpa Harga']]) {
        const grup = document.querySelector('[aria-label="Jenis barang di stok"]');
        const pilihanFilter = [...grup.querySelectorAll('button')].find((b) => bersih(b) === filter);
        pilihanFilter.click();
        const tr = await sampai(() => {
          if (pilihanFilter.getAttribute('aria-pressed') !== 'true') return null;
          const t = tabelRingkas();
          const baris = t && [...t.querySelectorAll('tbody tr')].find((x) => bersih(x.children[1]).startsWith(nama));
          if (!baris) return null;
          const stok = bacaStok(baris.children[4]);
          return stok.jumlah === '0' && stok.peringatan.includes('Stok kurang, minimum 3') ? baris : null;
        }, 15000, 'baris peringatan ' + nama);
        const stok = bacaStok(tr.children[4]);
        peringatanSetengah.push({ nama, jumlah: stok.jumlah, peringatan: stok.peringatan });
      }
      return {
        ok: true,
        pesanP1,
        pesanP2,
        pesanP3,
        pesanBuat,
        modalAwal,
        barisModal,
        jualSetelah,
        kakiJual,
        pesanCatat,
        stok3,
        modalSetelah,
        jualStok3,
        kakiJualSetelah,
        peringatanSetengah,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-400) }))`)
    console.log('SMOKE_DEMO_TANPA_HARGA ' + JSON.stringify(tanpaHarga))
    if (!tanpaHarga.ok) throw new Error('cabang belum diisi nilai gagal: ' + tanpaHarga.pesan + ' ' + (tanpaHarga.potongan || ''))
    if (!tanpaHarga.pesanP1.includes('P1 Tanpa Harga') || !tanpaHarga.pesanP1.includes('dibuat dengan 1 bahan'))
      throw new Error('pesan buat template P1 uji salah: ' + tanpaHarga.pesanP1)
    if (!tanpaHarga.pesanP2.includes('P2 Tanpa Harga') || !tanpaHarga.pesanP2.includes('dibuat dengan 1 P1'))
      throw new Error('pesan buat template P2 uji salah: ' + tanpaHarga.pesanP2)
    if (!tanpaHarga.pesanP3.includes('P3 Tanpa Harga') || !tanpaHarga.pesanP3.includes('dibuat dengan 1 P2'))
      throw new Error('pesan buat template P3 uji salah: ' + tanpaHarga.pesanP3)
    if (!tanpaHarga.pesanBuat.includes('Uji Tanpa Harga') || !tanpaHarga.pesanBuat.includes('dibuat dengan 1 P3'))
      throw new Error('pesan buat template uji salah: ' + tanpaHarga.pesanBuat)
    if (!tanpaHarga.modalAwal || tanpaHarga.modalAwal.label !== 'Total nilai modal' || tanpaHarga.modalAwal.total !== 0)
      throw new Error('total modal awal bukan nol, baseline setelah reset berubah: ' + JSON.stringify(tanpaHarga.modalAwal))
    if (!tanpaHarga.barisModal || tanpaHarga.barisModal[2] !== 'Rp.400' || tanpaHarga.barisModal[3] !== 'belum diisi' || tanpaHarga.barisModal[4] !== '0' || tanpaHarga.barisModal[5] !== 'Rp.0')
      throw new Error('baris tanpa harga di dasar modal salah: ' + JSON.stringify(tanpaHarga.barisModal))
    if (!tanpaHarga.jualSetelah || tanpaHarga.jualSetelah[3] !== 'belum diisi' || tanpaHarga.jualSetelah[5] !== 'belum diisi')
      throw new Error('kolom jual dan nilai dasar jual produk tanpa harga bukan "belum diisi": ' + JSON.stringify(tanpaHarga.jualSetelah))
    if (!tanpaHarga.kakiJual || tanpaHarga.kakiJual.label !== 'Total nilai jual' || tanpaHarga.kakiJual.total !== 0)
      throw new Error('total jual awal bukan nol, baseline setelah reset berubah: ' + JSON.stringify(tanpaHarga.kakiJual))
    if (!tanpaHarga.pesanCatat.includes('Uji Tanpa Harga 3 barang tercatat'))
      throw new Error('pesan catat produksi tanpa harga salah: ' + tanpaHarga.pesanCatat)
    if (!tanpaHarga.stok3 || tanpaHarga.stok3[4] !== '3' || tanpaHarga.stok3[5] !== 'Rp.1.200')
      throw new Error('stok 3 produk tanpa harga di dasar modal salah: ' + JSON.stringify(tanpaHarga.stok3))
    if (!tanpaHarga.modalSetelah || tanpaHarga.modalSetelah.label !== 'Total nilai modal' || Math.abs(tanpaHarga.modalSetelah.total - 1200) > 1)
      throw new Error('total nilai modal tidak menjadi 1.200 setelah produksi: ' + JSON.stringify({ awal: tanpaHarga.modalAwal, setelah: tanpaHarga.modalSetelah }))
    if (!tanpaHarga.jualStok3 || tanpaHarga.jualStok3[5] !== 'belum diisi')
      throw new Error('nilai dasar jual stok 3 bukan "belum diisi": ' + JSON.stringify(tanpaHarga.jualStok3))
    if (!tanpaHarga.kakiJualSetelah || tanpaHarga.kakiJualSetelah.label !== 'Total nilai jual' || tanpaHarga.kakiJualSetelah.total !== 0)
      throw new Error('total nilai jual berubah oleh produk tanpa harga: ' + JSON.stringify({ awal: tanpaHarga.kakiJual, setelah: tanpaHarga.kakiJualSetelah }))
    if (tanpaHarga.peringatanSetengah.length !== 3 || tanpaHarga.peringatanSetengah.some((x) =>
      x.jumlah !== '0' || !x.peringatan.includes('Stok kurang, minimum 3')))
      throw new Error('peringatan stok minimum barang setengah jadi salah: ' + JSON.stringify(tanpaHarga.peringatanSetengah))

    // Catatan produksi tidak bisa dihapus dari UI dan mengunci template-nya, jadi template
    // uji dibersihkan lewat Reset data. Reset memuat ulang halaman, maka klik dan pengecekan
    // dipisah dari blok di atas.
    const muatResetUji = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    const diklikUji = await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('.demo-banner button')].find((x) => x.innerText.includes('Restore data'));
      if (!b) return false;
      b.click();
      return true;
    })()`)
    if (!diklikUji) throw new Error('tombol Reset data tidak ditemukan untuk membersihkan template uji')
    await Promise.race([muatResetUji, tunggu(20000)])
    const resetUji = await jendela.webContents.executeJavaScript(`(async () => {
      const batas = Date.now() + 15000;
      while (Date.now() < batas) {
        if (document.body.innerText.includes('Resin Epoxy Set 1 kg')) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return {
        adaContoh: document.body.innerText.includes('Resin Epoxy Set 1 kg'),
        adaUji: document.body.innerText.includes('Uji Tanpa Harga'),
      };
    })()`)
    console.log('SMOKE_DEMO_TANPA_HARGA_RESET ' + JSON.stringify(resetUji))
    if (!resetUji.adaContoh) throw new Error('data contoh tidak kembali setelah reset template uji')
    if (resetUji.adaUji) throw new Error('template uji masih ada setelah reset')

    // Poin 7 — Laporan Pembelian. Setiap lapisan masuk membawa tanggal dan harga belinya
    // sendiri; laporan menjumlahkannya per periode. Baseline di sini sudah bersih (Reset data
    // barusan), jadi totalnya = nilai aset awal 18 bahan + 8 packing.
    const laporanBeli = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const uang = (t) => {
        const v = t.replace(/[^0-9,.-]/g, '').replace(/\\./g, '').replace(/,/g, '.');
        const n = Number(v);
        return Number.isFinite(n) ? n : NaN;
      };
      const sel = (t) => t.split(' | ');
      const barisNominal = () => tabelIsi('Nominal');
      const barisTotal = () => barisNominal().slice(-1)[0];
      const kartu = () => [...document.querySelectorAll('.kaca-dalam .angka')].map(bersih);
      const iso = (h) => {
        const d = new Date();
        d.setDate(d.getDate() + h);
        return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      };
      const NAMA = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const [thn, bln] = iso(0).split('-');
      const labelBulan = NAMA[Number(bln) - 1] + ' ' + thn;
      const tombolSegmen = (grup, nama) =>
        [...document.querySelectorAll('.segmen[aria-label="' + grup + '"] button')].find((b) => bersih(b) === nama);
      const barisResin = () => barisNominal().find((b) => sel(b)[1] === 'Resin Epoxy Set 1 kg');
      window.__langkah = 'awal';

      tombol('Laporan Pembelian').click();
      await sampai(() => barisNominal().length > 0, 20000, 'tabel laporan pembelian terisi');
      const awalBaris = barisNominal();
      const awalKartu = kartu();
      const resinAwal = barisResin();
      const barisAwalBulanIni = awalBaris.filter((b) => {
        const [hari, bulan, tahun] = sel(b)[0].split('/');
        return tahun + '-' + bulan === iso(0).slice(0, 7);
      });

      // Kelompok per bulan: label berganti, jumlah dan nominalnya tidak.
      tombolSegmen('Kelompok laporan pembelian', 'Per bulan').click();
      await sampai(() => barisNominal().some((b) => sel(b)[0] === labelBulan), 20000, 'label per bulan muncul');
      const bulanBaris = barisNominal();
      const resinBulan = barisResin();
      const totalBulan = barisTotal();

      tombolSegmen('Kelompok laporan pembelian', 'Per hari').click();
      await sampai(() => {
        const r = barisResin();
        return r && sel(r)[0] !== labelBulan ? true : null;
      }, 20000, 'kembali ke per hari');

      // Tanggal beli mundur: barang yang datang hari ini boleh dicatat di tanggal belinya.
      tombol('Daftar Bahan').click();
      await sampai(() => isian('Kode barang'), 20000, 'form bahan');
      (await sampai(() => tombol('Tambah stok'), 20000, 'tombol tambah stok')).click();
      const kotakCari = await sampai(() => isian('Cari barang yang datang'), 20000, 'kotak barang datang');
      setNilai(kotakCari, 'Stiker Logo');
      const saranStiker = await sampai(
        () => document.querySelector('button[aria-label="Pilih Stiker Logo Bundar 4 cm"]'),
        10000,
        'saran stiker muncul',
      );
      saranStiker.click();
      const mundur12 = iso(-12);
      setNilai(isian('Tanggal pembelian'), mundur12);
      setNilai(isian('Jumlah barang datang'), '5');
      setNilai(isian('Harga beli per satuan'), '1000');
      tombol('Tambah stok').click();
      const pesanStok = await sampai(
        () => [...document.querySelectorAll('p[role="alert"]')].map(bersih).join(' ') || null,
        20000,
        'pesan tambah stok muncul',
      );

      // Kembali ke laporan: pembelian 12 hari lalu tidak masuk jendela 7 hari.
      tombol('Laporan Pembelian').click();
      await sampai(() => barisNominal().length > 0, 20000, 'laporan kedua terisi');
      const keduaBaris = barisNominal();
      const keduaKartu = kartu();
      const totalKedua = barisTotal();

      // Rentang sendiri persis di tanggal mundur itu: satu baris Rp.5.000.
      tombol('Rentang sendiri').click();
      await sampai(() => isian('Dari tanggal'), 20000, 'kotak dari tanggal');
      setNilai(isian('Dari tanggal'), mundur12);
      setNilai(isian('Sampai tanggal'), mundur12);
      await sampai(() => barisNominal().length === 2 && barisTotal().includes('Total 1 catatan'), 20000, 'rentang sendiri satu baris');
      const sendiriBaris = barisNominal();
      const sendiriKartu = kartu();

      tombol('7 hari terakhir').click();
      await sampai(() => barisNominal().length > 0 && barisTotal().includes('Total 26 catatan'), 20000, 'kembali 7 hari');

      // Tanggal beli mundur di packing: tab packing punya Tambah Stok sendiri dengan
      // kolom tanggal yang sama.
      window.__langkah = 'daftar-bahan-2';
      tombol('Daftar Bahan').click();
      await sampai(() => isian('Kode barang'), 20000, 'form bahan');
      window.__langkah = 'tab-packing';
      tombol('Input Bahan Packing').click();
      await sampai(() => isian('Kode barang') && tombol('Tambah stok'), 20000, 'form packing');
      window.__langkah = 'buka-panel-packing';
      tombol('Tambah stok').click();
      const kotakCariP = await sampai(() => isian('Cari barang yang datang'), 20000, 'kotak barang datang packing');
      setNilai(kotakCariP, 'Kardus Box');
      const saranKardus = await sampai(
        () => document.querySelector('button[aria-label="Pilih Kardus Box 20x20x20"]'),
        10000,
        'saran kardus muncul',
      );
      saranKardus.click();
      const mundur9 = iso(-9);
      setNilai(isian('Tanggal pembelian'), mundur9);
      setNilai(isian('Jumlah barang datang'), '10');
      setNilai(isian('Harga beli per satuan'), '3000');
      window.__langkah = 'kirim-packing';
      tombol('Tambah stok').click();
      const pesanStokP = await sampai(
        () => [...document.querySelectorAll('p[role="alert"]')].map(bersih).join(' ') || null,
        20000,
        'pesan tambah stok packing muncul',
      );

      // Pembelian packing yang mundur juga tidak masuk jendela 7 hari.
      window.__langkah = 'laporan-3';
      tombol('Laporan Pembelian').click();
      await sampai(() => barisNominal().length > 0 && barisTotal().includes('Total 26 catatan'), 20000, 'laporan ketiga terisi');
      const ketigaKartu = kartu();
      const ketigaTotal = barisTotal();

      // Bulan ini: pembelian mundur ikut kalau tanggalnya masih bulan berjalan. Harapan
      // dihitung dari patokan 7 hari yang sudah terbukti di atas, jadi uji ini tidak
      // menempel ke satu tanggal kalender.
      const dalamBulanIni = (t) => t.slice(0, 7) === iso(0).slice(0, 7);
      const inB12 = dalamBulanIni(mundur12);
      const inB9 = dalamBulanIni(mundur9);
      const namaAwalBulanIni = new Set(barisAwalBulanIni.map((b) => sel(b)[1]));
      const barisBaruBulanIni = (inB12 ? 1 : 0) + (inB9 ? 1 : 0);
      const harapBarisBulanIni = barisAwalBulanIni.length + barisBaruBulanIni;
      const harapNominalBulanIni = barisAwalBulanIni.reduce((jumlah, b) => jumlah + uang(sel(b)[5]), 0) + (inB12 ? 5000 : 0) + (inB9 ? 30000 : 0);
      const harapJumlahBulanIni = barisAwalBulanIni.reduce((jumlah, b) => jumlah + uang(sel(b)[4]), 0) + (inB12 ? 5 : 0) + (inB9 ? 10 : 0);
      const harapMacamBulanIni = namaAwalBulanIni.size +
        (inB12 && !namaAwalBulanIni.has('Stiker Logo Bundar 4 cm') ? 1 : 0) +
        (inB9 && !namaAwalBulanIni.has('Kardus Box 20x20x20') ? 1 : 0);
      window.__langkah = 'rentang-bulan-ini';
      tombol('Bulan ini').click();
      let bulanIniBaris = null;
      let bulanIniKartu = null;
      let bulanIniTotal = null;
      let bulanIniStiker = null;
      let bulanIniKardus = null;
      let bulanIniKosong = null;
      let bulanIniBulanBaris = null;
      let bulanIniBulanTotal = null;
      let stikerBulan = null;
      let kardusBulan = null;
      if (harapBarisBulanIni > 0) {
        await sampai(() => teks().includes('Periode Bulan ini ('), 20000, 'label rentang bulan ini muncul');
        await sampai(() => barisNominal().length > 0 && barisTotal().includes('Total ' + harapBarisBulanIni + ' catatan'), 20000, 'laporan bulan ini terisi');
        bulanIniBaris = barisNominal();
        bulanIniKartu = kartu();
        bulanIniTotal = barisTotal();
        bulanIniStiker = inB12 || namaAwalBulanIni.has('Stiker Logo Bundar 4 cm')
          ? bulanIniBaris.find((b) => sel(b)[1] === 'Stiker Logo Bundar 4 cm' && sel(b)[4] === '5 lembar') || null
          : null;
        bulanIniKardus = inB9 || namaAwalBulanIni.has('Kardus Box 20x20x20')
          ? bulanIniBaris.find((b) => sel(b)[1] === 'Kardus Box 20x20x20' && sel(b)[4] === '10 buah') || null
          : null;

        // Kelompok per bulan di rentang Bulan ini: dua tanggal beli barang yang sama
        // menyatu jadi satu baris dengan jumlah dan nominal dijumlahkan.
        window.__langkah = 'kelompok-bulan';
        tombolSegmen('Kelompok laporan pembelian', 'Per bulan').click();
        await sampai(() => barisNominal().some((b) => sel(b)[0] === labelBulan), 20000, 'label per bulan bulan ini muncul');
        bulanIniBulanBaris = barisNominal();
        bulanIniBulanTotal = barisTotal();
        stikerBulan = bulanIniStiker
          ? bulanIniBulanBaris.find((b) => sel(b)[1] === 'Stiker Logo Bundar 4 cm') || null
          : null;
        kardusBulan = bulanIniKardus
          ? bulanIniBulanBaris.find((b) => sel(b)[1] === 'Kardus Box 20x20x20') || null
          : null;
      } else {
        await sampai(() => {
          const j = document.querySelector('.kosong-judul');
          return j && j.innerText.includes('Belum ada pembelian') ? true : null;
        }, 20000, 'laporan bulan ini kosong');
        bulanIniKosong = kartu();
      }

      // Kelompok per minggu: minggu mulai Senin, jumlah dan nominalnya tidak berubah.
      const plusHari = (tgl, n) => {
        const [t, b, h] = tgl.split('-').map(Number);
        return new Date(Date.UTC(t, b - 1, h + n)).toISOString().slice(0, 10);
      };
      const awalMinggu = (tgl) => {
        const [t, b, h] = tgl.split('-').map(Number);
        const hari = new Date(Date.UTC(t, b - 1, h)).getUTCDay();
        return plusHari(tgl, -((hari + 6) % 7));
      };
      const tampilTgl = (tgl) => {
        const [t, b, h] = tgl.split('-');
        return h + '/' + b + '/' + t;
      };
      const labelMinggu = (tgl) => tampilTgl(awalMinggu(tgl)) + ' – ' + tampilTgl(plusHari(awalMinggu(tgl), 6));
      let mingguBaris = null;
      let mingguTotal = null;
      let minggu12 = null;
      let minggu9 = null;
      if (harapBarisBulanIni > 0) {
        window.__langkah = 'kelompok-minggu';
        tombolSegmen('Kelompok laporan pembelian', 'Per minggu').click();
        await sampai(() => barisNominal().some((b) => sel(b)[0].includes(' – ')), 20000, 'label per minggu muncul');
        mingguBaris = barisNominal();
        mingguTotal = barisTotal();
        if (inB12) minggu12 = mingguBaris.find((b) => sel(b)[0] === labelMinggu(mundur12) && sel(b)[1] === 'Stiker Logo Bundar 4 cm') ? true : null;
        if (inB9) {
          const b9 = mingguBaris.find((b) => sel(b)[0] === labelMinggu(mundur9) && sel(b)[1] === 'Kardus Box 20x20x20');
          minggu9 = b9 ? sel(b9) : null;
        }
        tombolSegmen('Kelompok laporan pembelian', 'Per hari').click();
        await sampai(() => barisNominal().some((b) => /^\\d{2}\\/\\d{2}\\/\\d{4}$/.test(sel(b)[0])), 20000, 'kembali ke per hari');
      }

      // Rentang sendiri persis di tanggal mundur packing: satu baris Rp.30.000.
      window.__langkah = 'rentang-sendiri-packing';
      tombol('Rentang sendiri').click();
      await sampai(() => isian('Dari tanggal'), 20000, 'kotak dari tanggal');
      setNilai(isian('Dari tanggal'), mundur9);
      setNilai(isian('Sampai tanggal'), mundur9);
      await sampai(() => barisNominal().length === 2 && barisTotal().includes('Total 1 catatan'), 20000, 'rentang sendiri packing satu baris');
      const sendiriPB = barisNominal();
      const sendiriKP = kartu();

      // Rentang sendiri yang kosong: tabel hilang, muncul keadaan kosong dengan kartu nol.
      const mundur40 = iso(-40);
      setNilai(isian('Dari tanggal'), mundur40);
      setNilai(isian('Sampai tanggal'), mundur40);
      await sampai(() => {
        const j = document.querySelector('.kosong-judul');
        return j && j.innerText.includes('Belum ada pembelian') ? true : null;
      }, 20000, 'laporan kosong muncul');
      const kosongKartu = kartu();

      tombol('7 hari terakhir').click();
      await sampai(() => barisNominal().length > 0 && barisTotal().includes('Total 26 catatan'), 20000, 'kembali ke 7 hari');

      // Urut kolom Nominal: klik pertama naik (terkecil dulu), klik lagi turun. Judul
      // kolom tampil huruf besar lewat CSS, jadi dicari tanpa peduli besar-kecil.
      window.__langkah = 'urut-nominal';
      const tombolJudul = (nama) =>
        [...document.querySelectorAll('th button')].find((b) => b.innerText.trim().toLowerCase().includes(nama.toLowerCase()));
      const tombolNominal = tombolJudul('Nominal');
      if (!tombolNominal) {
        throw new Error('tombol Nominal tidak ada; tombol di halaman: ' + [...document.querySelectorAll('button')].map(bersih).slice(0, 40).join(' || '));
      }
      const nominalData = () => barisNominal().slice(0, -1).map((b) => uang(sel(b)[5]));
      const minNom = Math.min(...nominalData());
      const maxNom = Math.max(...nominalData());
      tombolNominal.click();
      await sampai(() => {
        const th = document.querySelector('th[aria-sort="ascending"]');
        return th && th.innerText.toLowerCase().includes('nominal') ? true : null;
      }, 10000, 'urut nominal naik');
      const urutNaik = barisNominal();
      tombolJudul('Nominal').click();
      await sampai(() => {
        const th = document.querySelector('th[aria-sort="descending"]');
        return th && th.innerText.toLowerCase().includes('nominal') ? true : null;
      }, 10000, 'urut nominal turun');
      const urutTurun = barisNominal();

      // Kembalikan tabel ke urutan awal (tanggal terbaru paling atas) untuk potret layar.
      window.__langkah = 'urut-tanggal';
      tombolJudul('Tanggal').click();
      await sampai(() => {
        const th = document.querySelector('th[aria-sort="ascending"]');
        return th && th.innerText.toLowerCase().includes('tanggal') ? true : null;
      }, 10000, 'urut tanggal naik');
      tombolJudul('Tanggal').click();
      await sampai(() => {
        const th = document.querySelector('th[aria-sort="descending"]');
        return th && th.innerText.toLowerCase().includes('tanggal') ? true : null;
      }, 10000, 'urut tanggal turun lagi');

      return {
        awal: { jumlahBaris: awalBaris.length, kartu: awalKartu, resin: resinAwal ? sel(resinAwal) : null, total: sel(barisTotal()) },
        awalBulanIni: barisAwalBulanIni,
        bulan: { jumlahBaris: bulanBaris.length, resin: resinBulan ? sel(resinBulan) : null, total: sel(totalBulan) },
        stok: { pesan: pesanStok, mundur12 },
        kedua: { jumlahBaris: keduaBaris.length, kartu: keduaKartu, total: sel(totalKedua) },
        sendiri: { baris: sendiriBaris, kartu: sendiriKartu },
        packing: { pesan: pesanStokP, mundur9 },
        ketiga: { kartu: ketigaKartu, total: sel(ketigaTotal) },
        bulanIni: {
          jumlahBaris: bulanIniBaris ? bulanIniBaris.length : null,
          kartu: bulanIniKartu,
          total: bulanIniTotal ? sel(bulanIniTotal) : null,
          stiker: bulanIniStiker ? sel(bulanIniStiker) : null,
          kardus: bulanIniKardus ? sel(bulanIniKardus) : null,
          kosong: bulanIniKosong,
          perBulan: {
            jumlahBaris: bulanIniBulanBaris ? bulanIniBulanBaris.length : null,
            total: bulanIniBulanTotal ? sel(bulanIniBulanTotal) : null,
            stiker: stikerBulan ? sel(stikerBulan) : null,
            kardus: kardusBulan ? sel(kardusBulan) : null,
          },
        },
        minggu: { jumlahBaris: mingguBaris ? mingguBaris.length : null, baris: mingguBaris, total: mingguTotal ? sel(mingguTotal) : null, ada12: minggu12, sembilan: minggu9 },
        sendiriPacking: { baris: sendiriPB, kartu: sendiriKP },
        kosong: { kartu: kosongKartu, mundur40 },
        urut: { minNom, maxNom, naik: urutNaik, turun: urutTurun },
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), langkah: window.__langkah, potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_LAPORAN_BELI ' + JSON.stringify(laporanBeli))
    if (!laporanBeli.awal) throw new Error('laporan pembelian gagal di langkah ' + laporanBeli.langkah + ': ' + laporanBeli.pesan + ' ' + (laporanBeli.potongan || ''))
    const uangNode = (t) => {
      const v = String(t).replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(/,/g, '.')
      const n = Number(v)
      return Number.isFinite(n) ? n : NaN
    }
    const labelNode = (iso) => {
      const [t, b, h] = String(iso).split('-')
      return h + '/' + b + '/' + t
    }
    const BELI = laporanBeli
    if (BELI.awal.jumlahBaris !== 27)
      throw new Error('jumlah baris 7 hari bukan 26 + total: ' + BELI.awal.jumlahBaris)
    if (
      !BELI.awal.total[0].includes('Total 26 catatan') ||
      uangNode(BELI.awal.total[4]) !== 4779 ||
      uangNode(BELI.awal.total[5]) !== 7753000
    )
      throw new Error('total laporan 7 hari salah: ' + JSON.stringify(BELI.awal.total))
    if (uangNode(BELI.awal.kartu[0]) !== 7753000 || uangNode(BELI.awal.kartu[1]) !== 4779 || uangNode(BELI.awal.kartu[2]) !== 26)
      throw new Error('kartu ringkasan 7 hari salah: ' + JSON.stringify(BELI.awal.kartu))
    const dKemarin = new Date()
    dKemarin.setDate(dKemarin.getDate() - 1)
    const harapKemarin = labelNode(new Date(dKemarin.getTime() - dKemarin.getTimezoneOffset() * 60000).toISOString().slice(0, 10))
    if (
      !BELI.awal.resin ||
      BELI.awal.resin[0] !== harapKemarin ||
      BELI.awal.resin[2] !== 'Bahan' ||
      BELI.awal.resin[3] !== 'Bahan Baku' ||
      BELI.awal.resin[4] !== '6 set' ||
      uangNode(BELI.awal.resin[5]) !== 510000
    )
      throw new Error('baris Resin 7 hari salah: ' + JSON.stringify({ resin: BELI.awal.resin, harap: harapKemarin }))
    const dIni = new Date()
    const harapBulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][dIni.getMonth()] + ' ' + dIni.getFullYear()
    if (
      BELI.bulan.jumlahBaris !== 27 ||
      !BELI.bulan.resin ||
      BELI.bulan.resin[0] !== harapBulan ||
      uangNode(BELI.bulan.resin[5]) !== 510000 ||
      uangNode(BELI.bulan.total[5]) !== 7753000
    )
      throw new Error('laporan per bulan salah: ' + JSON.stringify({ bulan: BELI.bulan, harap: harapBulan }))
    if (BELI.stok.pesan !== '1 barang datang sudah dicatat.')
      throw new Error('pesan tambah stok mundur salah: ' + BELI.stok.pesan)
    if (BELI.kedua.jumlahBaris !== 27 || uangNode(BELI.kedua.total[5]) !== 7753000 || uangNode(BELI.kedua.kartu[0]) !== 7753000)
      throw new Error('pembelian mundur ikut terhitung di 7 hari: ' + JSON.stringify(BELI.kedua))
    const [t12, b12, h12] = String(BELI.stok.mundur12).split('-')
    const harapLabel12 = h12 + '/' + b12 + '/' + t12
    const S = BELI.sendiri
    if (
      S.baris.length !== 2 ||
      S.baris[0].split(' | ')[1] !== 'Stiker Logo Bundar 4 cm' ||
      S.baris[0].split(' | ')[0] !== harapLabel12 ||
      S.baris[0].split(' | ')[4] !== '5 lembar' ||
      uangNode(S.baris[0].split(' | ')[5]) !== 5000
    )
      throw new Error('baris rentang sendiri salah: ' + JSON.stringify(S.baris))
    if (!S.baris[1].includes('Total 1 catatan') || uangNode(S.baris[1].split(' | ')[4]) !== 5 || uangNode(S.baris[1].split(' | ')[5]) !== 5000)
      throw new Error('total rentang sendiri salah: ' + JSON.stringify(S.baris))
    if (uangNode(S.kartu[0]) !== 5000 || uangNode(S.kartu[1]) !== 5 || uangNode(S.kartu[2]) !== 1)
      throw new Error('kartu rentang sendiri salah: ' + JSON.stringify(S.kartu))

    if (BELI.packing.pesan !== '1 barang datang sudah dicatat.')
      throw new Error('pesan tambah stok packing mundur salah: ' + BELI.packing.pesan)
    if (uangNode(BELI.ketiga.total[5]) !== 7753000 || uangNode(BELI.ketiga.kartu[0]) !== 7753000)
      throw new Error('pembelian packing mundur ikut terhitung di 7 hari: ' + JSON.stringify(BELI.ketiga))

    // Bulan ini dan per minggu: harapan dihitung dari tanggal sebenarnya (bukan satu
    // tanggal kalender) supaya uji ini tetap jalan di hari apa pun.
    const tambahHariNode = (iso, n) => {
      const [t, b, h] = String(iso).split('-').map(Number)
      return new Date(Date.UTC(t, b - 1, h + n)).toISOString().slice(0, 10)
    }
    const hariIniNode = () => new Date(new Date().getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    const dalamBulanNode = (iso) => String(iso).slice(0, 7) === hariIniNode().slice(0, 7)
    const awalMingguNode = (iso) => {
      const [t, b, h] = String(iso).split('-').map(Number)
      const hari = new Date(Date.UTC(t, b - 1, h)).getUTCDay()
      return tambahHariNode(iso, -((hari + 6) % 7))
    }
    const tampilNode = (iso) => {
      const [t, b, h] = String(iso).split('-')
      return h + '/' + b + '/' + t
    }
    const labelMingguNode = (iso) => {
      const awal = awalMingguNode(iso)
      return tampilNode(awal) + ' – ' + tampilNode(tambahHariNode(awal, 6))
    }
    const mundur9Node = String(BELI.packing.mundur9)
    const inB12Node = dalamBulanNode(String(BELI.stok.mundur12))
    const inB9Node = dalamBulanNode(mundur9Node)
    const formatBarisNode = (baris) => {
      const bagian = String(baris).split(' | ')
      const [hari, bulan, tahun] = String(bagian[0] || '').split('/')
      return {
        tanggal: tahun + '-' + bulan + '-' + hari,
        nama: bagian[1],
        jumlah: uangNode(bagian[4]),
        nominal: uangNode(bagian[5]),
      }
    }
    const pembelianAwalBulanNode = (BELI.awalBulanIni || []).map(formatBarisNode)
    const pembelianTambahanBulanNode = []
    if (inB12Node) pembelianTambahanBulanNode.push({ tanggal: String(BELI.stok.mundur12), nama: 'Stiker Logo Bundar 4 cm', jumlah: 5, nominal: 5000 })
    if (inB9Node) pembelianTambahanBulanNode.push({ tanggal: mundur9Node, nama: 'Kardus Box 20x20x20', jumlah: 10, nominal: 30000 })
    const pembelianBulanNode = [...pembelianAwalBulanNode, ...pembelianTambahanBulanNode]
    const ringkasItemBulanNode = (baris, nama) => baris
      .filter((b) => b.nama === nama)
      .reduce((hasil, b) => ({ jumlah: hasil.jumlah + b.jumlah, nominal: hasil.nominal + b.nominal }), { jumlah: 0, nominal: 0 })
    const namaBulanNode = new Set(pembelianBulanNode.map((b) => b.nama))
    const harapBarisBulanIniNode = (BELI.awalBulanIni || []).length + pembelianTambahanBulanNode.length
    const harapNominalBulanIniNode = pembelianBulanNode.reduce((jumlah, b) => jumlah + b.nominal, 0)
    const harapJumlahBulanIniNode = pembelianBulanNode.reduce((jumlah, b) => jumlah + b.jumlah, 0)
    const harapMacamBulanIniNode = namaBulanNode.size
    const BI = BELI.bulanIni
    if (harapBarisBulanIniNode > 0) {
      if (BI.jumlahBaris !== harapBarisBulanIniNode + 1)
        throw new Error('jumlah baris bulan ini bukan ' + harapBarisBulanIniNode + ' + total: ' + BI.jumlahBaris)
      if (!BI.total || uangNode(BI.total[5]) !== harapNominalBulanIniNode || uangNode(BI.total[4]) !== harapJumlahBulanIniNode)
        throw new Error('total bulan ini salah: ' + JSON.stringify({ total: BI.total, harap: [harapNominalBulanIniNode, harapJumlahBulanIniNode] }))
      if (uangNode(BI.kartu[0]) !== harapNominalBulanIniNode || uangNode(BI.kartu[1]) !== harapJumlahBulanIniNode || uangNode(BI.kartu[2]) !== harapMacamBulanIniNode)
        throw new Error('kartu bulan ini salah: ' + JSON.stringify({ kartu: BI.kartu, harap: [harapNominalBulanIniNode, harapJumlahBulanIniNode, harapMacamBulanIniNode] }))
      if (inB12Node && (!BI.stiker || uangNode(BI.stiker[5]) !== 5000 || BI.stiker[4] !== '5 lembar'))
        throw new Error('baris stiker mundur hilang dari bulan ini: ' + JSON.stringify(BI.stiker))
      if (inB9Node && (!BI.kardus || uangNode(BI.kardus[5]) !== 30000 || BI.kardus[4] !== '10 buah'))
        throw new Error('baris kardus mundur hilang dari bulan ini: ' + JSON.stringify(BI.kardus))
    } else if (!BI.kosong || uangNode(BI.kosong[0]) !== 0) {
      throw new Error('bulan ini seharusnya kosong: ' + JSON.stringify(BI))
    }

    // Kelompok per bulan di rentang Bulan ini: dua tanggal beli barang yang sama menyatu.
    const harapBarisPerBulanIni = harapMacamBulanIniNode
    const jumlahStikerBulan = ringkasItemBulanNode(pembelianBulanNode, 'Stiker Logo Bundar 4 cm')
    const jumlahKardusBulan = ringkasItemBulanNode(pembelianBulanNode, 'Kardus Box 20x20x20')
    const harapStikerBulan = namaBulanNode.has('Stiker Logo Bundar 4 cm')
      ? [jumlahStikerBulan.jumlah, jumlahStikerBulan.nominal]
      : null
    const harapKardusBulan = namaBulanNode.has('Kardus Box 20x20x20')
      ? [jumlahKardusBulan.jumlah, jumlahKardusBulan.nominal]
      : null
    const BPB = BI.perBulan
    if (harapBarisBulanIniNode > 0) {
      if (BPB.jumlahBaris !== harapBarisPerBulanIni + 1)
        throw new Error('jumlah baris per bulan bulan ini bukan ' + harapBarisPerBulanIni + ' + total: ' + BPB.jumlahBaris)
      if (!BPB.total || uangNode(BPB.total[5]) !== harapNominalBulanIniNode || uangNode(BPB.total[4]) !== harapJumlahBulanIniNode)
        throw new Error('total per bulan bulan ini berubah: ' + JSON.stringify(BPB.total))
      if (harapStikerBulan) {
        if (!BPB.stiker || uangNode(BPB.stiker[4]) !== harapStikerBulan[0] || uangNode(BPB.stiker[5]) !== harapStikerBulan[1])
          throw new Error('baris stiker per bulan salah: ' + JSON.stringify({ stiker: BPB.stiker, harap: harapStikerBulan }))
      } else if (BPB.stiker) {
        throw new Error('baris stiker per bulan seharusnya tidak ada: ' + JSON.stringify(BPB.stiker))
      }
      if (harapKardusBulan) {
        if (!BPB.kardus || uangNode(BPB.kardus[4]) !== harapKardusBulan[0] || uangNode(BPB.kardus[5]) !== harapKardusBulan[1])
          throw new Error('baris kardus per bulan salah: ' + JSON.stringify({ kardus: BPB.kardus, harap: harapKardusBulan }))
      } else if (BPB.kardus) {
        throw new Error('baris kardus per bulan seharusnya tidak ada: ' + JSON.stringify(BPB.kardus))
      }
    }

    const dataMingguBulanNode = new Map()
    for (const b of pembelianBulanNode) {
      const minggu = labelMingguNode(b.tanggal)
      const kunci = minggu + '|' + b.nama
      const ada = dataMingguBulanNode.get(kunci) || { minggu, nama: b.nama, jumlah: 0, nominal: 0 }
      ada.jumlah += b.jumlah
      ada.nominal += b.nominal
      dataMingguBulanNode.set(kunci, ada)
    }
    const MING = BELI.minggu
    if (harapBarisBulanIniNode > 0) {
      const harapBarisMingguNode = dataMingguBulanNode.size
      if (MING.jumlahBaris !== harapBarisMingguNode + 1)
        throw new Error('jumlah baris per minggu bukan ' + harapBarisMingguNode + ' + total: ' + JSON.stringify({ jumlah: MING.jumlahBaris, harap: harapBarisMingguNode }))
      if (!MING.total || uangNode(MING.total[5]) !== harapNominalBulanIniNode || uangNode(MING.total[4]) !== harapJumlahBulanIniNode)
        throw new Error('total per minggu berubah dari per hari: ' + JSON.stringify(MING.total))
      if (inB12Node && !MING.ada12)
        throw new Error('label minggu ' + labelMingguNode(String(BELI.stok.mundur12)) + ' tidak muncul')
      if (inB9Node) {
        if (!MING.sembilan || MING.sembilan[0] !== labelMingguNode(mundur9Node))
          throw new Error('label minggu kardus ' + labelMingguNode(mundur9Node) + ' tidak muncul: ' + JSON.stringify(MING.sembilan))
        const kardusMingguNode = dataMingguBulanNode.get(labelMingguNode(mundur9Node) + '|Kardus Box 20x20x20')
        if (!kardusMingguNode || uangNode(MING.sembilan[4]) !== kardusMingguNode.jumlah || uangNode(MING.sembilan[5]) !== kardusMingguNode.nominal)
          throw new Error('baris kardus mundur per minggu salah: ' + JSON.stringify({ baris: MING.sembilan, harap: kardusMingguNode }))
      }
    }

    const SP = BELI.sendiriPacking
    if (
      SP.baris.length !== 2 ||
      SP.baris[0].split(' | ')[1] !== 'Kardus Box 20x20x20' ||
      SP.baris[0].split(' | ')[4] !== '10 buah' ||
      uangNode(SP.baris[0].split(' | ')[5]) !== 30000
    )
      throw new Error('baris rentang sendiri packing salah: ' + JSON.stringify(SP.baris))
    if (!SP.baris[1].includes('Total 1 catatan') || uangNode(SP.baris[1].split(' | ')[4]) !== 10 || uangNode(SP.baris[1].split(' | ')[5]) !== 30000)
      throw new Error('total rentang sendiri packing salah: ' + JSON.stringify(SP.baris))
    if (uangNode(SP.kartu[0]) !== 30000 || uangNode(SP.kartu[1]) !== 10 || uangNode(SP.kartu[2]) !== 1)
      throw new Error('kartu rentang sendiri packing salah: ' + JSON.stringify(SP.kartu))

    // Keadaan kosong: kartu nol dan tidak ada tabel.
    if (uangNode(BELI.kosong.kartu[0]) !== 0 || uangNode(BELI.kosong.kartu[1]) !== 0 || uangNode(BELI.kosong.kartu[2]) !== 0)
      throw new Error('kartu keadaan kosong tidak nol: ' + JSON.stringify(BELI.kosong))
    if (String(BELI.kosong.mundur40) !== tambahHariNode(hariIniNode(), -40))
      throw new Error('tanggal rentang kosong tidak cocok: ' + JSON.stringify(BELI.kosong))

    // Urutan kolom Nominal: klik pertama naik, klik kedua turun.
    const URT = BELI.urut
    if (uangNode(URT.naik[0].split(' | ')[5]) !== URT.minNom || uangNode(URT.naik.slice(-2)[0].split(' | ')[5]) !== URT.maxNom)
      throw new Error('urut nominal naik salah: ' + JSON.stringify({ pertama: URT.naik[0], min: URT.minNom, max: URT.maxNom }))
    if (uangNode(URT.turun[0].split(' | ')[5]) !== URT.maxNom || uangNode(URT.turun.slice(-2)[0].split(' | ')[5]) !== URT.minNom)
      throw new Error('urut nominal turun salah: ' + JSON.stringify({ pertama: URT.turun[0], min: URT.minNom, max: URT.maxNom }))

    await tunggu(900)
    await geserBingkai(jendela)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-laporan-pembelian.png'), (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAYAR_LAPORAN_BELI ' + keluar.replace(/\.png$/i, '-laporan-pembelian.png'))

    // Jendela terkecil yang diizinkan aplikasi: laporan harus tetap utuh tanpa bocor ke
    // samping (tabel lebar punya guliran sendiri). Jendela uji kembali ke ukuran semula
    // setelahnya supaya bagian uji berikutnya tidak terpengaruh.
    const [lebarAsal, tinggiAsal] = jendela.getContentSize()
    jendela.setContentSize(1024, 660)
    await tunggu(900)
    await geserBingkai(jendela)
    const sempitBeli = await jendela.webContents.executeJavaScript(`(() => {
      const kartuTiga = [...document.querySelectorAll('.kaca-dalam .angka')].map((a) => {
        const r = a.getBoundingClientRect();
        return { atas: Math.round(r.top), kiri: Math.round(r.left), lebar: Math.round(r.width) };
      });
      return {
        bocor: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        pandang: document.documentElement.clientWidth,
        kartu: kartuTiga,
      };
    })()`)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-laporan-pembelian-sempit.png'), (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAPORAN_BELI_SEMPIT ' + JSON.stringify(sempitBeli))
    jendela.setContentSize(lebarAsal, tinggiAsal)
    await tunggu(900)
    if (sempitBeli.bocor)
      throw new Error('laporan pembelian bocor ke samping di jendela terkecil: ' + JSON.stringify(sempitBeli))
    // Ketiga kartu ringkasan sejajar dan muat seluruhnya di dalam jendela terkecil.
    if (
      sempitBeli.kartu.length !== 3 ||
      sempitBeli.kartu[0].atas !== sempitBeli.kartu[1].atas ||
      sempitBeli.kartu[2].kiri + sempitBeli.kartu[2].lebar > sempitBeli.pandang
    )
      throw new Error('kartu ringkasan tidak muat di jendela terkecil: ' + JSON.stringify(sempitBeli))

    // Poin 8 — barang ½ jadi tiga tingkat. Barang ½ jadi dibuat lewat tab Proses Barang sendiri (jenis
    // mengikuti tab), produksinya memotong stok bahan, lalu stoknya dipakai sebagai komponen
    // template tingkat seterusnya dan ikut terpotong. Tab yang terpisah membuktikan keduanya tampil beda;
    // pemilih komponen menyaring isi komposisi; hapus ditolak kalau masih dipakai.
    // Rantai: Proses Barang 1 (½ jadi) → Proses Barang 2 (½ jadi 2) → Proses Barang 3 (½ jadi 3)
    // → Template Barang (jadi, cuma dari ½ jadi 3). Angka dari bahan contoh: triplek 42.000/lembar
    // potongan 5 → HPP 1 bodi 8.400, baud 350/set → HPP bodi siap = 8.400 + 2 × 350 = 9.100,
    // bodi siap 3 = 9.100 (melewati P3 tanpa tambah biaya), rakit = 9.100.
    const setengahJadi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const segmenStok = (nama) =>
        [...document.querySelectorAll('.segmen[aria-label="Jenis barang di stok"] button')].find((b) => bersih(b) === nama);
      const nilaiTpl = (nama) => {
        const kotak = pilih('Template produksi');
        const o = [...kotak.options].find((x) => x.textContent.trim().startsWith(nama));
        return o ? o.value : null;
      };
      const tabelDaftar = () =>
        [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('HPP 1 Produk'));
      const barisDaftar = () => {
        const t = tabelDaftar();
        return t ? [...t.querySelectorAll('tbody tr')].map((tr) => bersih(tr)) : [];
      };

      // A — buat barang ½ jadi dari bahan di Proses Barang 1: triplek potongan 5, kali pakai 1 → HPP 8.400.
      // ½ jadi ditulis di tab Proses Barang 1; jenis mengikuti tab, bukan pilihan form.
      window.__langkah = 'setengah-a-buat-bodi';
      tombol('Produksi').click();
      const tabProses = await sampai(() => tombol('Proses Barang 1'), 20000, 'tab Proses Barang 1 muncul');
      tabProses.click();
      setNilai(await sampai(() => isian('Nama template'), 20000, 'form template terbuka'), 'Bodi Uji Setengah');
      setNilai(pilih('Satuan barang'), 'Buah');
      if (teks().includes('Pakai barang P2')) throw new Error('form Proses Barang 1 masih menawarkan pemilih P2');
      const kotakKat = await sampai(() => pilih('Kategori bahan template'), 15000, 'pilihan kategori template muncul');
      const kat = [...kotakKat.options].find((o) => o.textContent.trim() === 'Kayu');
      if (!kat) throw new Error('kategori Kayu tidak ada di pilihan wizard');
      setNilai(kotakKat, kat.value);
      const centangBodi = await sampai(
        () => document.querySelector('input[aria-label="Centang bahan BHN-KYU-01"]'),
        15000,
        'centang triplek muncul',
      );
      centangBodi.click();
      setNilai(await sampai(() => pilih('Ukuran potongan BHN-KYU-01'), 10000, 'pilihan potongan triplek muncul'), '5');
      setNilai(await sampai(() => isian('Kali pakai BHN-KYU-01'), 10000, 'isian kali pakai triplek muncul'), '1');
      tombol('Pilih Bahan').click();
      await sampai(() => chip('1 bahan'), 10000, 'triplek terkunci di komposisi');
      tombol('Buat Proses Barang 1').click();
      const pesanBodi = await sampai(
        () => (alert().includes('Bodi Uji Setengah') && alert().includes('dibuat dengan 1 bahan. HPP 1 produk Rp.8.400') ? alert() : null),
        20000,
        'template bodi uji dibuat',
      );

      // B — produksi 15 bodi: butuh 3 lembar triplek, stok bahan terpotong 30 → 27.
      window.__langkah = 'setengah-b-catat-bodi';
      tombol('Catat produksi').click();
      const kotakTpl = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template produksi muncul');
      const nilaiBodi = nilaiTpl('Bodi Uji Setengah');
      if (!nilaiBodi) throw new Error('Bodi Uji Setengah tidak ada di pilihan catat produksi');
      setNilai(kotakTpl, nilaiBodi);
      setNilai(await sampai(() => isian('Jumlah produk'), 15000, 'isian jumlah produk muncul'), '15');
      const pratinjauBodi = await sampai(() => {
        const b = tabelIsi('Sisa di gudang').find((x) => x.includes('3 lembar') && x.includes('Rp.126.000'));
        return b || null;
      }, 15000, 'pratinjau bodi butuh 3 lembar');
      tombol('Simpan catatan').click();
      const pesanBodiCatat = await sampai(
        () =>
          alert().includes('Bodi Uji Setengah 15 barang tercatat') &&
          alert().includes('total Rp.126.000') &&
          alert().includes('Stok bahan sudah dipotong')
            ? alert()
            : null,
        20000,
        'produksi bodi tercatat',
      );
      const tombolRinciBodi = await sampai(
        () => document.querySelector('button[aria-label^="Rincian produksi Bodi Uji Setengah"]'),
        15000,
        'tombol rincian bodi muncul',
      );
      tombolRinciBodi.click();
      const rinciBodi = await sampai(
        () => (teks().includes('3 lembar × Rp.42.000') && teks().includes('Rp.126.000') ? true : null),
        15000,
        'rincian bodi memakai 3 lembar triplek',
      );

      // C — Proses Barang 2: campuran baud 2 set + komponen bodi 1 → HPP bodi siap 9.100.
      window.__langkah = 'setengah-c-buat-bodisiap';
      tombol('Proses Barang 2').click();
      await sampai(() => isian('Nama template'), 20000, 'form template P2 terbuka');
      setNilai(isian('Nama template'), 'Bodi Siap Uji');
      setNilai(pilih('Satuan barang'), 'Buah');
      const kotakKat2 = await sampai(() => pilih('Kategori bahan template'), 15000, 'pilihan kategori template muncul lagi');
      const kat2 = [...kotakKat2.options].find((o) => o.textContent.trim() === 'Bahan Baku');
      if (!kat2) throw new Error('kategori Bahan Baku tidak ada di pilihan wizard');
      setNilai(kotakKat2, kat2.value);
      const centangBaud = await sampai(
        () => document.querySelector('input[aria-label="Centang bahan BHN-BBK-03"]'),
        15000,
        'centang baud muncul',
      );
      centangBaud.click();
      setNilai(await sampai(() => isian('Butuh 1 produk BHN-BBK-03'), 10000, 'isian butuh baud muncul'), '2');
      tombol('Pilih Bahan').click();
      await sampai(() => chip('1 bahan'), 10000, 'baud terkunci di komposisi');
      const barisPilihKomponen = await sampai(() => {
        const b = tabelIsi('HPP 1 buah (Rp)').find((x) => x.includes('Bodi Uji Setengah'));
        return b && b.includes('Rp.8.400') ? b : null;
      }, 15000, 'HPP bodi di pemilih komponen 8.400');
      const centangKomponen = await sampai(
        () => document.querySelector('input[aria-label="Centang P1 Bodi Uji Setengah"]'),
        15000,
        'centang komponen bodi muncul',
      );
      centangKomponen.click();
      setNilai(await sampai(() => isian('Butuh 1 produk Bodi Uji Setengah'), 10000, 'isian butuh bodi muncul'), '1');
      tombol('Pilih P1').click();
      await sampai(() => chip('1 bahan + 1 P1'), 10000, 'komposisi campuran terkunci');
      const hppRakit = await sampai(
        () => (teks().includes('Siap dibuat: 1 bahan + 1 P1, HPP 1 produk Rp.9.100') ? true : null),
        10000,
        'status HPP bodi siap 9.100',
      );
      tombol('Buat Proses Barang 2').click();
      const pesanRakit = await sampai(
        () =>
          alert().includes('Bodi Siap Uji') &&
          alert().includes('dibuat dengan 1 bahan + 1 P1. HPP 1 produk Rp.9.100')
            ? alert()
            : null,
        20000,
        'template bodi siap uji dibuat',
      );

      // C3 — Proses Barang 3: ½ jadi 2 jadi ½ jadi 3 tanpa tambah bahan, HPP ikut 9.100.
      window.__langkah = 'setengah-c3-buat-bodisiap3';
      tombol('Proses Barang 3').click();
      await sampai(() => isian('Nama template'), 20000, 'form template P3 terbuka');
      setNilai(isian('Nama template'), 'Bodi Siap 3 Uji');
      const barisPilihKomponen3 = await sampai(() => {
        const b = tabelIsi('HPP 1 buah (Rp)').find((x) => x.includes('Bodi Siap Uji'));
        return b && b.includes('Rp.9.100') ? b : null;
      }, 15000, 'HPP bodi siap di pemilih komponen P3 9.100');
      const centangKomponen3 = await sampai(
        () => document.querySelector('input[aria-label="Centang P2 Bodi Siap Uji"]'),
        15000,
        'centang komponen bodi siap muncul di P3',
      );
      centangKomponen3.click();
      setNilai(await sampai(() => isian('Butuh 1 produk Bodi Siap Uji'), 10000, 'isian butuh bodi siap muncul'), '1');
      tombol('Pilih P2').click();
      await sampai(() => chip('1 P2'), 10000, 'komposisi ½ jadi 2 terkunci di P3');
      const hppRakit3 = await sampai(
        () => (teks().includes('Siap dibuat: 1 P2, HPP 1 produk Rp.9.100') ? true : null),
        10000,
        'status HPP bodi siap 3 9.100',
      );
      tombol('Buat Proses Barang 3').click();
      const pesanRakit3 = await sampai(
        () =>
          alert().includes('Bodi Siap 3 Uji') &&
          alert().includes('dibuat dengan 1 P2. HPP 1 produk Rp.9.100')
            ? alert()
            : null,
        20000,
        'template bodi siap 3 uji dibuat',
      );

      // D — Template Barang: barang jadi hanya dari komponen ½ jadi 3 → HPP 9.100.
      window.__langkah = 'setengah-d-buat-rakit';
      tombol('Template Barang').click();
      await sampai(() => isian('Nama template'), 20000, 'form template jadi terbuka');
      setNilai(isian('Nama template'), 'Rakit Uji');
      const barisPilihKomponen2 = await sampai(() => {
        const b = tabelIsi('HPP 1 buah (Rp)').find((x) => x.includes('Bodi Siap 3 Uji'));
        return b && b.includes('Rp.9.100') ? b : null;
      }, 15000, 'HPP bodi siap 3 di pemilih komponen jadi 9.100');
      const centangKomponen2 = await sampai(
        () => document.querySelector('input[aria-label="Centang P3 Bodi Siap 3 Uji"]'),
        15000,
        'centang komponen bodi siap 3 muncul di jadi',
      );
      centangKomponen2.click();
      setNilai(await sampai(() => isian('Butuh 1 produk Bodi Siap 3 Uji'), 10000, 'isian butuh bodi siap 3 muncul'), '1');
      tombol('Pilih P3').click();
      await sampai(() => chip('1 P3'), 10000, 'komposisi ½ jadi 3 terkunci di jadi');
      tombol('Buat Template Barang').click();
      const pesanRakitJadi = await sampai(
        () =>
          alert().includes('Rakit Uji') &&
          alert().includes('dibuat dengan 1 P3. HPP 1 produk Rp.9.100')
            ? alert()
            : null,
        20000,
        'template rakit jadi dibuat',
      );

      // E — tab memisahkan daftar: P2 lima baris ½ jadi 2, P1 empat baris ½ jadi,
      // P3 lima baris ½ jadi 3, Template Barang lima baris jadi (empat contoh + Rakit Uji yang baru dibuat).
      window.__langkah = 'setengah-e-daftar-tab';
      tombol('Proses Barang 2').click();
      await sampai(() => (tombol('Proses Barang 2') ? true : null), 10000, 'tab Proses Barang 2 aktif');
      const daftarProses2Tab = await sampai(() => {
        const d = barisDaftar();
        return (
          d.length === 5 &&
          d.some((x) => x.includes('Bodi Siap Uji')) &&
          d.some((x) => x.includes("Body Ka'bah 20 Siap")) &&
          d.every((x) => !x.includes('Bodi Uji Setengah') && !x.includes('Body Celengan Kayu'))
        )
          ? d
          : null;
      }, 15000, 'daftar tab Proses Barang 2 lima baris');
      const tabProsesD = await sampai(() => tombol('Proses Barang 1'), 10000, 'tab Proses Barang 1 masih ada');
      tabProsesD.click();
      const daftarProsesTab = await sampai(() => {
        const d = barisDaftar();
        return (
          d.length === 4 &&
          d.some((x) => x.includes('Bodi Uji Setengah')) &&
          d.some((x) => x.includes('Body Celengan Kayu')) &&
          d.every((x) => !x.includes('Bodi Siap Uji') && !x.includes('Rakit Uji') && !x.includes('Celengan Kaleng Motif'))
        )
          ? d
          : null;
      }, 10000, 'daftar tab Proses Barang 1 empat baris');
      const tabProses3D = await sampai(() => tombol('Proses Barang 3'), 10000, 'tab Proses Barang 3 muncul');
      tabProses3D.click();
      const daftarProses3Tab = await sampai(() => {
        const d = barisDaftar();
        return (
          d.length === 5 &&
          d.some((x) => x.includes('Bodi Siap 3 Uji')) &&
          d.some((x) => x.includes("Ka'bah 20 Siap Rakit")) &&
          d.every((x) => !x.includes('Bodi Siap Uji') && !x.includes('Bodi Uji Setengah') && !x.includes('Rakit Uji'))
        )
          ? d
          : null;
      }, 15000, 'daftar tab Proses Barang 3 lima baris');
      const tabTemplateD = await sampai(() => tombol('Template Barang'), 10000, 'tab Template Barang masih ada');
      tabTemplateD.click();
      const daftarTemplateKembali = await sampai(() => {
        const d = barisDaftar();
        return (
          d.length === 5 &&
          d.every((x) => !x.includes('Bodi Uji Setengah') && !x.includes('Bodi Siap Uji') && !x.includes('Bodi Siap 3 Uji')) &&
          d.some((x) => x.includes("Celengan Ka'bah 20 cm")) &&
          d.some((x) => x.includes('Rakit Uji'))
        )
          ? d
          : null;
      }, 10000, 'daftar tab Template Barang lima baris');

      // E — produksi 15 bodi siap: butuh 15 bodi (sisa 15) dan 30 set baud, dua-duanya terpotong.
      window.__langkah = 'setengah-e-catat-bodisiap';
      tombol('Catat produksi').click();
      const kotakTpl2 = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template produksi muncul lagi');
      const nilaiSiap = nilaiTpl('Bodi Siap Uji');
      if (!nilaiSiap) throw new Error('Bodi Siap Uji tidak ada di pilihan catat produksi');
      setNilai(kotakTpl2, nilaiSiap);
      setNilai(await sampai(() => isian('Jumlah produk'), 15000, 'isian jumlah bodi siap muncul'), '15');
      const pratinjauRakit = await sampai(() => {
        const baris = tabelIsi('Sisa di gudang');
        const komponen = baris.find((x) => x.includes('Bodi Uji Setengah') && x.includes('15 buah') && x.includes('15 buah'));
        const baud = baris.find((x) => x.includes('30 set') && x.includes('1.200 set') && x.includes('Rp.10.500'));
        return komponen && baud ? { komponen, baud } : null;
      }, 15000, 'pratinjau bodi siap butuh 15 bodi dan 30 set baud');
      tombol('Simpan catatan').click();
      const pesanRakitCatat = await sampai(
        () =>
          alert().includes('Bodi Siap Uji 15 barang tercatat') &&
          alert().includes('total Rp.136.500') &&
          alert().includes('Stok bahan dan ½ jadi sudah dipotong')
            ? alert()
            : null,
        20000,
        'produksi bodi siap tercatat',
      );
      const tombolRinciRakit = await sampai(
        () => document.querySelector('button[aria-label^="Rincian produksi Bodi Siap Uji"]'),
        15000,
        'tombol rincian bodi siap muncul',
      );
      tombolRinciRakit.click();
      const rinciRakit = await sampai(
        () =>
          teks().includes('15 buah × Rp.8.400') &&
          teks().includes('Rp.126.000') &&
          teks().includes('30 set × Rp.350') &&
          teks().includes('Rp.10.500')
            ? true
            : null,
        15000,
        'rincian bodi siap memakai 15 bodi dan 30 set baud',
      );

      // E3 — produksi 15 bodi siap 3: butuh 15 bodi siap (sisa 15 → 0), HPP ikut 9.100.
      window.__langkah = 'setengah-e3-catat-bodisiap3';
      tombol('Catat produksi').click();
      const kotakTpl3b = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template produksi muncul lagi');
      const nilaiSiap3 = nilaiTpl('Bodi Siap 3 Uji');
      if (!nilaiSiap3) throw new Error('Bodi Siap 3 Uji tidak ada di pilihan catat produksi');
      setNilai(kotakTpl3b, nilaiSiap3);
      setNilai(await sampai(() => isian('Jumlah produk'), 15000, 'isian jumlah bodi siap 3 muncul'), '15');
      const pratinjauBodi3 = await sampai(() => {
        const baris = tabelIsi('Sisa di gudang');
        const komponen = baris.find((x) => x.includes('Bodi Siap Uji') && x.includes('15 buah') && x.includes('15 buah'));
        return komponen || null;
      }, 15000, 'pratinjau bodi siap 3 butuh 15 bodi siap');
      tombol('Simpan catatan').click();
      const pesanBodi3Catat = await sampai(
        () =>
          alert().includes('Bodi Siap 3 Uji 15 barang tercatat') &&
          alert().includes('total Rp.136.500') &&
          alert().includes('Stok bahan dan ½ jadi sudah dipotong')
            ? alert()
            : null,
        20000,
        'produksi bodi siap 3 tercatat',
      );

      // F — produksi 6 rakit jadi: komponen bodi siap 3 terpotong 15 → 9.
      window.__langkah = 'setengah-f-catat-rakit';
      tombol('Catat produksi').click();
      const kotakTpl4 = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template produksi muncul lagi');
      const nilaiRakit = nilaiTpl('Rakit Uji');
      if (!nilaiRakit) throw new Error('Rakit Uji tidak ada di pilihan catat produksi');
      setNilai(kotakTpl4, nilaiRakit);
      setNilai(await sampai(() => isian('Jumlah produk'), 15000, 'isian jumlah rakit muncul'), '6');
      const pratinjauRakitJadi = await sampai(() => {
        const baris = tabelIsi('Sisa di gudang');
        const komponen = baris.find((x) => x.includes('Bodi Siap 3 Uji'));
        return komponen || null;
      }, 15000, 'pratinjau rakit butuh 6 bodi siap 3');
      tombol('Simpan catatan').click();
      const pesanCatatRakit = await sampai(
        () =>
          alert().includes('Rakit Uji 6 barang tercatat') &&
          alert().includes('total Rp.54.600') &&
          alert().includes('Stok bahan dan ½ jadi sudah dipotong')
            ? alert()
            : null,
        20000,
        'produksi rakit tercatat',
      );

      // G — tab Stok: saringan ½ jadi 3 menampilkan 9 buah sisa, 6 terpakai, kolom Terpakai harian.
      window.__langkah = 'setengah-g-stok';
      tombol('Stok barang').click();
      const segmenSetengah = await sampai(() => segmenStok('½ jadi 3'), 15000, 'segmen jenis stok muncul');
      segmenSetengah.click();
      const chipSetengah = await sampai(() => chip('Stok ½ jadi 3 9 buah'), 10000, 'chip stok ½ jadi 3 sembilan');
      const tabelRingkas = () =>
        [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('HPP per barang'));
      const barisRingkas = () => {
        const t = tabelRingkas();
        return t ? [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih)) : [];
      };
      const ringkasSetengah = await sampai(() => {
        const b = barisRingkas();
        const bodi = b.find((x) => x[1].includes('Bodi Siap 3 Uji'));
        const kubah = b.find((x) => x[1].includes("Ka'bah 20 Siap Rakit"));
        return (
          b.length === 5 &&
          bodi &&
          kubah &&
          bodi[1].includes('½ jadi 3') &&
          bodi[4].includes('9') &&
          bodi[4].includes('6 terpakai')
        )
          ? { bodi, kubah }
          : null;
      }, 15000, 'ringkasan ½ jadi 3 dengan stok dan terpakai');
      const harianSetengah = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Diproduksi'));
        if (!t) return null;
        const baris = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih));
        const kaki = [...t.querySelectorAll('tfoot td')].map(bersih);
        const bodi = baris.find((x) => x[2].includes('Bodi Siap 3 Uji'));
        return (
          bodi &&
          kaki.length === 6 &&
          bodi[4] === '15' &&
          bodi[5] === '—' &&
          bodi[6] === '6' &&
          bodi[7] === '—' &&
          kaki[2] === '15' &&
          kaki[4] === '6' &&
          kaki[5] === '0'
        )
          ? { bodi, kaki }
          : null;
      }, 15000, 'tabel harian ½ jadi 3 dengan kolom Terpakai');
      const bantuanStok = teks().includes('Stok seluruh ½ jadi 3 di gudang sekarang 9 buah.');
      segmenStok('Semua').click();
      const chipSemua = await sampai(() => chip('15 barang siap dikirim'), 10000, 'chip semua kembali 15 barang');

      // G — form mengikuti tab: Proses Barang 1 menampilkan komposisi bodi tanpa pemilih ½ jadi;
      // saat mengubah Rakit Uji di tab Template Barang, pemilih ½ jadi 3 menyaring isi komposisi.
      window.__langkah = 'setengah-g-per-tab';
      const tabProsesG = await sampai(() => tombol('Proses Barang 1'), 10000, 'tab Proses Barang 1 terbuka');
      tabProsesG.click();
      const tombolUbahBodi = await sampai(
        () => document.querySelector('button[aria-label="Ubah Bodi Uji Setengah"]'),
        15000,
        'tombol ubah bodi muncul',
      );
      tombolUbahBodi.click();
      const komposisiBodi = await sampai(() => {
        const b = tabelIsi('Biaya 1 produk').find((x) => x.includes('BHN-KYU-01') && x.includes('Rp.8.400'));
        return b || null;
      }, 15000, 'komposisi bodi berisi triplek Rp.8.400');
      const tanpaPemilih = !teks().includes('Pakai barang P');
      tombol('Batal').click();
      const tabTemplateG = await sampai(() => tombol('Template Barang'), 10000, 'tab Template Barang terbuka');
      tabTemplateG.click();
      const tombolUbahRakit = await sampai(
        () => document.querySelector('button[aria-label="Ubah Rakit Uji"]'),
        15000,
        'tombol ubah rakit muncul',
      );
      tombolUbahRakit.click();
      // Pemilih komponen sudah tampil sebelum klik (wizard terbuka tanpa ubahT), jadi
      // tunggunya menunggu hasil saringan: empat baris (lima kandidat minus isi komposisi).
      const pemilihKomponen = await sampai(() => {
        const baris = tabelIsi('HPP 1 buah (Rp)');
        return baris.length === 4 && baris.every((x) => !x.includes('Bodi Siap Uji')) && baris.some((x) => x.includes("Ka'bah 20 Siap Rakit")) ? baris : null;
      }, 15000, 'pemilih komponen di form ubah tersaring');
      const judulBagian = [...document.querySelectorAll('h3.bagian-judul')].map(bersih);
      const posP3 = judulBagian.indexOf('Pakai barang P3 atau barang jadi beli');
      const posPacking = judulBagian.indexOf('Pakai bahan packing');
      const posKomposisi = judulBagian.indexOf('Komposisi 1 produk');
      if (posP3 < 0 || posPacking < 0 || posKomposisi < 0 || !(posP3 < posPacking && posPacking === posKomposisi - 1))
        throw new Error('urutan bagian form template salah: ' + judulBagian.join(' // '));
      tombol('Batal').click();

      // H — bodi yang sudah dipakai template lain tidak boleh dihapus (di tab Proses Barang 1).
      window.__langkah = 'setengah-h-hapus';
      const tabProsesH = await sampai(() => tombol('Proses Barang 1'), 10000, 'tab Proses Barang 1 terbuka lagi');
      tabProsesH.click();
      const tombolHapus = await sampai(
        () => document.querySelector('button[aria-label="Hapus Bodi Uji Setengah"]'),
        15000,
        'tombol hapus bodi muncul',
      );
      tombolHapus.click();
      const pesanTerpakai = await sampai(
        () =>
          alert().includes('Bodi Uji Setengah') &&
          alert().includes('masih terpakai') &&
          alert().includes('dipakai sebagai komponen di template lain')
            ? alert()
            : null,
        15000,
        'bodi uji menolak dihapus',
      );

      return {
        ok: true,
        pesanBodi,
        pesanBodiCatat,
        pratinjauBodi,
        rinciBodi,
        barisPilihKomponen,
        hppRakit,
        pesanRakit,
        barisPilihKomponen2,
        pesanRakitJadi,
        daftarProses2Tab,
        daftarProsesTab,
        daftarProses3Tab,
        daftarTemplateKembali,
        pratinjauRakit,
        pesanRakitCatat,
        rinciRakit,
        pratinjauRakitJadi,
        pesanCatatRakit,
        pesanRakit3,
        barisPilihKomponen3,
        hppRakit3,
        pratinjauBodi3,
        pesanBodi3Catat,
        chipSetengah,
        ringkasSetengah,
        harianSetengah,
        bantuanStok,
        chipSemua,
        komposisiBodi,
        tanpaPemilih,
        pemilihKomponen,
        pesanTerpakai,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), langkah: window.__langkah, potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-400) }))`)
    console.log('SMOKE_DEMO_SETENGAH_JADI ' + JSON.stringify(setengahJadi))
    if (!setengahJadi.ok)
      throw new Error('alur barang ½ jadi gagal (' + setengahJadi.langkah + '): ' + setengahJadi.pesan + ' ' + (setengahJadi.potongan || ''))
    if (!setengahJadi.pesanBodi || !setengahJadi.pesanBodi.includes('HPP 1 produk Rp.8.400'))
      throw new Error('pesan buat template ½ jadi salah: ' + setengahJadi.pesanBodi)
    if (
      !setengahJadi.pesanBodiCatat ||
      !setengahJadi.pesanBodiCatat.includes('15 barang tercatat') ||
      !setengahJadi.pesanBodiCatat.includes('Stok bahan sudah dipotong')
    )
      throw new Error('pesan catat produksi ½ jadi salah: ' + setengahJadi.pesanBodiCatat)
    if (!setengahJadi.pratinjauBodi || !setengahJadi.pratinjauBodi.includes('3 lembar') || !setengahJadi.pratinjauBodi.includes('30 lembar'))
      throw new Error('pratinjau produksi ½ jadi tidak menyebut 3 lembar dan sisa 30: ' + JSON.stringify(setengahJadi.pratinjauBodi))
    if (!setengahJadi.rinciBodi)
      throw new Error('rincian produksi ½ jadi tidak menampilkan 3 lembar × 42.000')
    if (!setengahJadi.barisPilihKomponen || !setengahJadi.barisPilihKomponen.includes('Rp.8.400'))
      throw new Error('HPP bodi di pemilih komponen bukan 8.400: ' + JSON.stringify(setengahJadi.barisPilihKomponen))
    if (!setengahJadi.hppRakit)
      throw new Error('status HPP bodi siap campuran bukan 9.100')
    if (!setengahJadi.pesanRakit || !setengahJadi.pesanRakit.includes('Bodi Siap Uji') || !setengahJadi.pesanRakit.includes('1 bahan + 1 P1') || !setengahJadi.pesanRakit.includes('Rp.9.100'))
      throw new Error('pesan buat template campuran salah: ' + setengahJadi.pesanRakit)
    if (!setengahJadi.barisPilihKomponen2 || !setengahJadi.barisPilihKomponen2.includes('Rp.9.100'))
      throw new Error('HPP bodi siap di pemilih komponen jadi bukan 9.100: ' + JSON.stringify(setengahJadi.barisPilihKomponen2))
    if (!setengahJadi.pesanRakitJadi || !setengahJadi.pesanRakitJadi.includes('Rakit Uji') || !setengahJadi.pesanRakitJadi.includes('1 P3') || !setengahJadi.pesanRakitJadi.includes('Rp.9.100'))
      throw new Error('pesan buat template jadi dari ½ jadi 3 salah: ' + setengahJadi.pesanRakitJadi)
    if (!setengahJadi.daftarProses2Tab || setengahJadi.daftarProses2Tab.length !== 5)
      throw new Error('daftar tab Proses Barang 2 bukan lima baris: ' + JSON.stringify(setengahJadi.daftarProses2Tab))
    if (
      !setengahJadi.daftarProsesTab ||
      setengahJadi.daftarProsesTab.length !== 4 ||
      !setengahJadi.daftarProsesTab.some((x) => x.includes('Bodi Uji Setengah')) ||
      !setengahJadi.daftarProsesTab.some((x) => x.includes('Body Celengan Kayu'))
    )
      throw new Error('daftar tab Proses Barang 1 bukan empat baris ½ jadi: ' + JSON.stringify(setengahJadi.daftarProsesTab))
    if (!setengahJadi.daftarTemplateKembali || setengahJadi.daftarTemplateKembali.length !== 5)
      throw new Error('daftar tab Template Barang bukan lima baris: ' + JSON.stringify(setengahJadi.daftarTemplateKembali))
    if (!setengahJadi.daftarProses3Tab || setengahJadi.daftarProses3Tab.length !== 5)
      throw new Error('daftar tab Proses Barang 3 bukan lima baris: ' + JSON.stringify(setengahJadi.daftarProses3Tab))
    if (!setengahJadi.pesanRakit3 || !setengahJadi.pesanRakit3.includes('Bodi Siap 3 Uji') || !setengahJadi.pesanRakit3.includes('1 P2') || !setengahJadi.pesanRakit3.includes('Rp.9.100'))
      throw new Error('pesan buat template P3 salah: ' + setengahJadi.pesanRakit3)
    if (!setengahJadi.barisPilihKomponen3 || !setengahJadi.barisPilihKomponen3.includes('Rp.9.100'))
      throw new Error('HPP bodi siap di pemilih komponen P3 bukan 9.100: ' + JSON.stringify(setengahJadi.barisPilihKomponen3))
    if (!setengahJadi.hppRakit3)
      throw new Error('status HPP bodi siap 3 bukan 9.100')
    if (!setengahJadi.pratinjauRakit)
      throw new Error('pratinjau bodi siap tidak memuat 15 bodi dan 30 set baud: ' + JSON.stringify(setengahJadi.pratinjauRakit))
    if (
      !setengahJadi.pesanRakitCatat ||
      !setengahJadi.pesanRakitCatat.includes('Rp.136.500') ||
      !setengahJadi.pesanRakitCatat.includes('Stok bahan dan ½ jadi sudah dipotong')
    )
      throw new Error('pesan catat produksi campuran salah: ' + setengahJadi.pesanRakitCatat)
    if (!setengahJadi.rinciRakit)
      throw new Error('rincian produksi campuran tidak menampilkan 15 bodi dan 30 set baud')
    if (!setengahJadi.pratinjauRakitJadi || !setengahJadi.pratinjauRakitJadi.includes('6 pcs'))
      throw new Error('pratinjau rakit jadi tidak memuat 6 bodi siap: ' + JSON.stringify(setengahJadi.pratinjauRakitJadi))
    if (
      !setengahJadi.pesanCatatRakit ||
      !setengahJadi.pesanCatatRakit.includes('Rp.54.600') ||
      !setengahJadi.pesanCatatRakit.includes('Stok bahan dan ½ jadi sudah dipotong')
    )
      throw new Error('pesan catat produksi rakit jadi salah: ' + setengahJadi.pesanCatatRakit)
    if (!setengahJadi.chipSetengah || !setengahJadi.chipSetengah.includes('Stok ½ jadi 3') || !setengahJadi.chipSetengah.includes('9 buah'))
      throw new Error('chip stok ½ jadi 3 bukan 9 buah: ' + setengahJadi.chipSetengah)
    if (!setengahJadi.ringkasSetengah)
      throw new Error('ringkasan ½ jadi 3 tidak menampilkan stok 9 dan 6 terpakai: ' + JSON.stringify(setengahJadi.ringkasSetengah))
    if (!setengahJadi.harianSetengah)
      throw new Error('tabel harian ½ jadi 3 tidak menampilkan kolom Terpakai: ' + JSON.stringify(setengahJadi.harianSetengah))
    if (!setengahJadi.bantuanStok)
      throw new Error('bantuan stok ½ jadi 3 tidak menyebut 9 buah')
    if (!setengahJadi.chipSemua || !setengahJadi.chipSemua.includes('15 barang siap dikirim'))
      throw new Error('chip semua setelah produksi bukan 15 barang: ' + setengahJadi.chipSemua)
    if (!setengahJadi.komposisiBodi)
      throw new Error('komposisi bodi di tab Proses Barang 1 tidak berisi triplek Rp.8.400: ' + JSON.stringify(setengahJadi.komposisiBodi))
    if (!setengahJadi.tanpaPemilih)
      throw new Error('form Proses Barang 1 masih menampilkan pemilih ½ jadi saat mengubah bodi')
    if (
      !setengahJadi.pemilihKomponen ||
      setengahJadi.pemilihKomponen.length !== 4 ||
      !setengahJadi.pemilihKomponen.some((x) => x.includes("Ka'bah 20 Siap Rakit")) ||
      setengahJadi.pemilihKomponen.some((x) => x.includes('Bodi Siap Uji'))
    )
      throw new Error('pemilih komponen saat ubah tidak menyaring lingkaran: ' + JSON.stringify(setengahJadi.pemilihKomponen))
    if (!setengahJadi.pesanTerpakai)
      throw new Error('template ½ jadi yang masih dipakai tidak menolak dihapus: ' + setengahJadi.pesanTerpakai)

    // Potret tab Proses Barang 1: daftar ½ jadi sendiri dan penolakan hapus yang masih tampak.
    await tunggu(600)
    await geserBingkai(jendela)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-proses-barang.png'), (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAYAR_PROSES_BARANG ' + keluar.replace(/\.png$/i, '-proses-barang.png'))

    // Potret tab Proses Barang 2: daftar ½ jadi 2 dengan Bodi Siap Uji di dalamnya.
    await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Proses Barang 2');
      if (b) b.click();
      return true;
    })()`)
    await tunggu(600)
    await geserBingkai(jendela)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-proses-barang2.png'), (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAYAR_PROSES_BARANG2 ' + keluar.replace(/\.png$/i, '-proses-barang2.png'))

    // Potret tab Proses Barang 3: daftar ½ jadi 3 dengan Bodi Siap 3 Uji di dalamnya.
    await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Proses Barang 3');
      if (b) b.click();
      return true;
    })()`)
    await tunggu(600)
    await geserBingkai(jendela)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-proses-barang3.png'), (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAYAR_PROSES_BARANG3 ' + keluar.replace(/\.png$/i, '-proses-barang3.png'))

    // Potret saringan ½ jadi 3 di tab Stock barang untuk laporan, lalu kembalikan saringan
    // ke Semua supaya uji berikutnya membaca tabel tanpa penyaring.
    await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Stok barang');
      if (b) b.click();
      return true;
    })()`)
    await tunggu(600)
    await jendela.webContents.executeJavaScript(`(() => {
      const s = [...document.querySelectorAll('.segmen[aria-label="Jenis barang di stok"] button')].find((x) => x.innerText.trim() === '½ jadi 2');
      if (s) s.click();
      return true;
    })()`)
    await tunggu(900)
    await geserBingkai(jendela)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-setengah-jadi.png'), (await jendela.webContents.capturePage()).toPNG())
    await jendela.webContents.executeJavaScript(`(() => {
      const s = [...document.querySelectorAll('.segmen[aria-label="Jenis barang di stok"] button')].find((x) => x.innerText.trim() === 'Semua');
      if (s) s.click();
      return true;
    })()`)
    await tunggu(600)

    // Jendela terkecil: lima tab produksi tetap muat tanpa bocor ke samping.
    const [lebarAsal2, tinggiAsal2] = jendela.getContentSize()
    jendela.setContentSize(1024, 660)
    await tunggu(900)
    await jendela.webContents.executeJavaScript(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Template Barang');
      if (b) b.click();
      return true;
    })()`)
    await tunggu(600)
    const sempitProduksi = await jendela.webContents.executeJavaScript(`(() => {
      const seg = document.querySelector('.segmen[aria-label="Bagian produksi"]');
      const r = seg ? seg.getBoundingClientRect() : null;
      return {
        bocor: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        pandang: document.documentElement.clientWidth,
        tab: seg ? [...seg.querySelectorAll('button')].map((b) => b.innerText.trim()) : [],
        segmen: r ? { kiri: Math.round(r.left), kanan: Math.round(r.right) } : null,
      };
    })()`)
    fs.writeFileSync(keluar.replace(/\.png$/i, '-produksi-sempit.png'), (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAYAR_PRODUKSI_SEMPIT ' + JSON.stringify(sempitProduksi))
    jendela.setContentSize(lebarAsal2, tinggiAsal2)
    await tunggu(900)
    if (sempitProduksi.bocor)
      throw new Error('menu Produksi bocor ke samping di jendela terkecil: ' + JSON.stringify(sempitProduksi))
    if (!sempitProduksi.segmen || sempitProduksi.segmen.kanan > sempitProduksi.pandang)
      throw new Error('segmen tab produksi tidak muat di jendela terkecil: ' + JSON.stringify(sempitProduksi))
    if (sempitProduksi.tab.join(',') !== 'Proses Barang 1,Proses Barang 2,Proses Barang 3,Template Barang,Catat produksi,Bundling,Stok barang')
      throw new Error('lima tab produksi tidak utuh di jendela terkecil: ' + JSON.stringify(sempitProduksi.tab))

    // Menghapus template barang harus ikut membersihkan tab Stock barang. Halaman Produksi
    // memakai satu state untuk tiga tab, jadi daftar stok yang tidak dimuat ulang masih
    // mengenali produk yang barusan dihapus. Tabelnya harian, jadi yang dibaca kotak cari:
    // sebelum dihapus namanya dikenali ("belum ada kiriman"), sesudahnya tidak ("tidak ada produk").
    const hapusStok = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      tombol('Produksi').click();
      const tabStok = await sampai(() => tombol('Stok barang'), 20000, 'tab Stok barang muncul');
      tabStok.click();
      const cari = await sampai(() => isian('Cari barang di gudang'), 20000, 'kotak cari stock barang');
      setNilai(cari, "Ka'bah Mini 12");
      const pesanKosong = () => [...document.querySelectorAll('.kosong-teks')].map(bersih);
      const sebelum = await sampai(() => {
        const t = pesanKosong().find((x) => x.startsWith('Tidak ada produksi atau kiriman') && x.includes("Ka'bah Mini 12"));
        return t || null;
      }, 20000, 'produk uji dikenali di tab Stock barang');
      tombol('Template Barang').click();
      const btnHapus = await sampai(
        () => document.querySelector('button[aria-label^="Hapus"][aria-label*="Mini 12"]'),
        20000,
        'tombol hapus template mini',
      );
      btnHapus.click();
      const pesanHapus = await sampai(
        () => (alert().startsWith('Template') && alert().includes('Mini') ? alert() : null),
        15000,
        'pesan template dihapus',
      );
      tabStok.click();
      const sesudah = await sampai(() => {
        const t = pesanKosong().find((x) => x.startsWith('Tidak ada produk bernama') && x.includes('Mini 12'));
        return t || null;
      }, 20000, 'produk yang dihapus hilang dari tab Stock barang');
      return { ok: true, sebelum, pesanHapus, sesudah };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_HAPUS_TEMPLATE ' + JSON.stringify(hapusStok))
    if (!hapusStok.ok) throw new Error('hapus template barang gagal: ' + hapusStok.pesan + ' ' + (hapusStok.potongan || ''))
    if (!hapusStok.sebelum)
      throw new Error('produk uji tidak dikenali tab Stock barang sebelum dihapus: ' + JSON.stringify(hapusStok.sebelum))
    if (!hapusStok.sesudah)
      throw new Error('produk yang dihapus masih tampil di tab Stock barang: ' + JSON.stringify(hapusStok.sebelum))
    if (!hapusStok.pesanHapus || !hapusStok.pesanHapus.includes('Mini'))
      throw new Error('pesan hapus template tidak menyebut produknya: ' + hapusStok.pesanHapus)

    // Catat produksi harus bisa menyimpan beberapa barang sekaligus: satu baris satu template,
    // lalu satu kali Simpan untuk semuanya.
    const catatBanyak = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const pesanAlat = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      tombol('Catat produksi').click();
      const tambah = await sampai(
        () => [...document.querySelectorAll('form button.tombol-batal')].find((x) => bersih(x).includes('Tambah baris')) || null,
        20000,
        'tombol Tambah baris muncul',
      );
      tambah.click();
      await sampai(() => (document.querySelectorAll('select[aria-label="Template produksi"]').length === 2 ? true : null), 15000, 'baris kedua muncul');
      const hapus2 = document.querySelector('button[aria-label="Hapus baris 2"]');
      if (!hapus2) throw new Error('tombol hapus baris 2 tidak punya aria-label');
      if (hapus2.innerText.trim()) throw new Error('tombol hapus baris masih bertulisan: ' + hapus2.innerText.trim());
      if (!hapus2.querySelector('svg')) throw new Error('tombol hapus baris tanpa ikon tong sampah');
      const kotakHapus = hapus2.getBoundingClientRect();
      if (kotakHapus.width < 44 || kotakHapus.height < 44)
        throw new Error('target tombol hapus baris kurang dari 44px: ' + kotakHapus.width + 'x' + kotakHapus.height);
      const kotak = [...document.querySelectorAll('select[aria-label="Template produksi"]')];
      const jumlah = [...document.querySelectorAll('input[aria-label="Jumlah produk"]')];
      const catatan = [...document.querySelectorAll('input[aria-label="Catatan produksi"]')];
      const pilihNama = (k, nama) => {
        const o = [...k.options].find((x) => x.textContent.trim().startsWith(nama));
        if (!o) throw new Error('template ' + nama + ' tidak ada di pilihan');
        setNilai(k, o.value);
      };
      pilihNama(kotak[0], 'Body Kaleng');
      setNilai(jumlah[0], '2');
      setNilai(catatan[0], 'nota pagi');
      pilihNama(kotak[1], 'Body Mini');
      setNilai(jumlah[1], '4');
      setNilai(catatan[1], 'nota sore');
      const siap = await sampai(() => {
        const b = tombol('Simpan catatan');
        const c = chip();
        return b && !b.disabled && c.some((t) => t.indexOf('2 baris, total Rp') === 0) ? c : null;
      }, 15000, 'dua baris siap disimpan');
      tombol('Simpan catatan').click();
      const pesan = await sampai(() => {
        const t = pesanAlat();
        return t.includes('Body Kaleng 2 barang tercatat') && t.includes('Body Mini 4 barang tercatat') ? t : null;
      }, 20000, 'dua barang tersimpan sekali simpan');
      const sisaBaris = document.querySelectorAll('select[aria-label="Template produksi"]').length;
      tombol('Stok barang').click();
      const cariStok = await sampai(() => isian('Cari barang di gudang'), 20000, 'kotak cari stok muncul');
      if (cariStok.value) setNilai(cariStok, '');
      const warna = await sampai(() => {
        const sel = document.querySelector('.tabel td.sel-nilai');
        const biasa = document.querySelector('.tabel tbody td:not(.sel-nilai)');
        if (!sel || !biasa) return null;
        return { nilai: getComputedStyle(sel).backgroundColor, biasa: getComputedStyle(biasa).backgroundColor };
      }, 20000, 'kolom nilai stok muncul');
      return { ok: true, siap, pesan, sisaBaris, warna };
    })().catch((e) => ({
      ok: false,
      pesan: String((e && e.message) || e),
      jejak: {
        chip: [...document.querySelectorAll('.chip')].map((x) => x.innerText.trim()),
        simpan: (document.querySelector('button[type="submit"]') || {}).disabled,
        pilih: [...document.querySelectorAll('select[aria-label="Template produksi"]')].map((x) => x.value),
        jumlah: [...document.querySelectorAll('input[aria-label="Jumlah produk"]')].map((x) => x.value),
      },
    }))`)
    console.log('SMOKE_DEMO_CATAT_BANYAK ' + JSON.stringify(catatBanyak))
    if (!catatBanyak.ok) throw new Error('catat produksi banyak baris gagal: ' + catatBanyak.pesan)
    if (catatBanyak.sisaBaris !== 1)
      throw new Error('form catat tidak kembali ke satu baris: ' + catatBanyak.sisaBaris)
    if (!catatBanyak.warna || catatBanyak.warna.nilai === catatBanyak.warna.biasa ||
      catatBanyak.warna.nilai === 'rgba(0, 0, 0, 0)')
      throw new Error('kolom nilai tidak diberi latar hijau muda: ' + JSON.stringify(catatBanyak.warna))

    // Barang jadi dari produsen lain: satu form di tab Input Barang Jadi mendaftarkan barang
    // sekaligus mencatat pembeliannya, lalu barang itu boleh dipakai sebagai komponen bundel.
    const jadiBeli = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const pesanAlat = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      const tabelBarang = () => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Harga jual'));
        return t ? [...t.querySelectorAll('tbody tr')].map((tr) => {
          const kolom = [...tr.children].map(bersih);
          kolom[3] = bacaStok(tr.children[3]).jumlah;
          return kolom;
        }) : [];
      };
      const peringatanBarang = (nama) => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Harga jual'));
        const tr = t ? [...t.querySelectorAll('tbody tr')].find((x) => bersih(x.children[1]) === nama) : null;
        return tr ? bacaStok(tr.children[3]).peringatan : '';
      };
      const kartu = (label) => {
        const p = [...document.querySelectorAll('.kaca-dalam .label')].find((x) => bersih(x) === label);
        const kotak = p ? p.parentElement : null;
        const nilai = kotak ? kotak.querySelector('.angka') : null;
        return nilai ? bersih(nilai) : '';
      };
      tombol('Daftar Bahan').click();
      const tabJadi = await sampai(() => tombol('Input Barang Jadi'), 15000, 'tab Input Barang Jadi muncul');
      tabJadi.click();
      await sampai(() => isian('Nama barang'), 15000, 'form barang jadi terbuka');
      const satuForm = document.querySelectorAll('.input-barang-jadi form').length === 1 &&
        ![...document.querySelectorAll('h2')].some((h) => bersih(h).toLowerCase().includes('barang datang'));
      const tanggalAwal = isian('Tanggal beli').value;
      setNilai(isian('Nama barang'), 'Seragam Uji Beli');
      setNilai(isian('Varian'), 'L');
      setNilai(isian('Jumlah'), '10');
      setNilai(isian('Satuan'), 'pcs');
      setNilai(isian('Harga beli per satuan'), '60.000');
      setNilai(isian('Harga jual per satuan'), '90.000');
      setNilai(isian('Stok minimum barang'), '10');
      document.querySelector('.input-barang-jadi form button[type="submit"]').click();
      const pesanMasuk = await sampai(() => {
        const t = pesanAlat();
        // Halaman ini menyimpan lewat nota, jadi pesannya bisa berbunyi "sudah masuk stok"
        // alih-alih menyebut satu barang. Rincian HPP-nya tetap diperiksa di baris tabel bawah.
        return t.includes('masuk') ? t : null;
      }, 20000, 'pesan barang baru masuk stok');
      if (!/masuk|tersimpan/.test(pesanMasuk)) throw new Error('pesan simpan tidak menyebut stok: ' + pesanMasuk);
      const barisSesudah = await sampai(() => {
        const r = tabelBarang().find((x) => x[1] === 'Seragam Uji Beli');
        return r && r[2] === 'L' && r[3] === '10' && r[4] === 'pcs' && r[5] === 'Rp.60.000' &&
          r[6] === 'Rp.90.000' && r[7].includes('Rp.30.000') && r[7].includes('33,3%') &&
          /^[0-9]{2}[/][0-9]{2}[/][0-9]{4}$/.test(r[8]) && r[9] === 'Ubah'
          ? r
          : null;
      }, 15000, 'baris barang jadi beli lengkap');
      const peringatanBeli = peringatanBarang('Seragam Uji Beli');
      const kartuBeli = await sampai(() => {
        const k = {
          modal: kartu('Modal stok'),
          jual: kartu('Nilai jual stok'),
          untung: kartu('Perkiraan untung'),
        };
        return k.modal === 'Rp.600.000' && k.jual === 'Rp.900.000' && k.untung === 'Rp.300.000' ? k : null;
      }, 15000, 'ringkasan modal dan nilai jual stok');
      if (document.querySelector('.tabel-riwayat-beli')) throw new Error('riwayat beli sudah terbuka sebelum diminta');
      tombol('Lihat riwayat (1)').click();
      const riwayat = await sampai(() => {
        const t = document.querySelector('.tabel-riwayat-beli');
        if (!t) return null;
        const r = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih));
        const isi = r.find((x) => x[2].includes('Seragam Uji Beli (L)'));
        return isi && isi[3] === '10 pcs' && isi[4] === 'Rp.60.000' && isi[5] === 'Rp.600.000' ? isi : null;
      }, 15000, 'riwayat pembelian tersimpan');
      tombol('Produksi').click();
      await sampai(() => tombol('Stok barang'), 15000, 'menu Produksi terbuka');
      tombol('Stok barang').click();
      await sampai(() => isian('Cari barang di gudang'), 15000, 'kotak cari stok muncul');
      const ringkasBeli = await sampai(() => {
        // Stok dibagi dua tabel: hasil produksi dan barang jadi dibeli. Barang beli ada di tabel kedua.
        const tabel = [...document.querySelectorAll('table.tabel')].filter((x) => x.textContent.includes('HPP per barang'));
        if (!tabel.length) return null;
        const r = tabel.flatMap((t) => [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih)));
        const isi = r.find((x) => x[1] === 'Seragam Uji Beli (L)');
        return isi && isi[2] === 'Rp.60.000' && isi[4].includes('10') ? isi : null;
      }, 15000, 'ringkasan stok barang jadi beli');
      const harianBeli = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Masuk (beli)'));
        if (!t) return null;
        const r = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih));
        const isi = r.find((x) => x[2].includes('Seragam Uji Beli'));
        return isi && isi[3] === '10' && isi[4] === '—' && isi[5] === '—' ? isi : null;
      }, 15000, 'baris masuk harian barang jadi beli');
      tombol('Template Barang').click();
      const ubahRakit = await sampai(
        () => document.querySelector('button[aria-label="Ubah Celengan Kayu Rakit"]'),
        15000,
        'tombol ubah template jadi muncul',
      );
      ubahRakit.click();
      const centangBeli = await sampai(() => {
        const c = document.querySelector('input[aria-label="Centang barang jadi beli Seragam Uji Beli (L)"]');
        if (!c) return null;
        const baris = bersih(c.closest('tr'));
        return baris.includes('Rp.60.000') && baris.includes('10 buah') ? { label: c.getAttribute('aria-label'), baris } : null;
      }, 15000, 'barang jadi beli muncul di pemilih komponen Template Barang');
      tombol('Daftar Bahan').click();
      const tabAkhir = await sampai(() => tombol('Input Barang Jadi'), 15000, 'kembali ke daftar bahan');
      tabAkhir.click();
      await sampai(() => isian('Nama barang'), 15000, 'tab barang jadi terbuka lagi');
      const lebar = {
        bocor: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        pandang: document.documentElement.clientWidth,
        gulirSendiri: [...document.querySelectorAll('.tabel-gulir')].every((x) => getComputedStyle(x).overflowX !== 'visible'),
      };
      return { ok: true, satuForm, tanggalAwal, pesanMasuk, barisSesudah, peringatanBeli, kartuBeli, riwayat, ringkasBeli, harianBeli, centangBeli, lebar };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_BARANG_JADI_BELI ' + JSON.stringify(jadiBeli))
    if (!jadiBeli.ok) throw new Error('barang jadi beli gagal: ' + jadiBeli.pesan + ' ' + (jadiBeli.potongan || ''))
    if (!jadiBeli.satuForm)
      throw new Error('Input Barang Jadi masih punya form barang datang terpisah')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jadiBeli.tanggalAwal))
      throw new Error('tanggal beli tidak terisi otomatis: ' + jadiBeli.tanggalAwal)
    if (jadiBeli.lebar.bocor)
      throw new Error('tab Input Barang Jadi bocor ke samping: ' + JSON.stringify(jadiBeli.lebar))
    if (!jadiBeli.peringatanBeli.includes('Stok kurang, minimum 10'))
      throw new Error('peringatan stok minimum barang jadi beli belum tampil: ' + jadiBeli.peringatanBeli)

    // ---- Template Barang: pemilih bahan langsung dipakai, template itu diproduksi ----
    const jadiBahan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const alert = () => {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      };
      const chip = () => [...document.querySelectorAll('.chip')].map(bersih);
      const komposisi = () => tabelIsi('Biaya 1 produk');
      const tabProduksi = (label) => [...document.querySelectorAll('button[aria-pressed]')].find((b) => bersih(b).includes(label));
      const baca = () => {
        const s = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        const bahan = (s.bahan || []).find((x) => x.kode === 'BHN-CTK-01') || {};
        const catatan = (s.produksi || []).filter((p) => p.template_nama === 'Cetak Jadi Smoke');
        const prd = catatan.length ? catatan[catatan.length - 1] : null;
        const rinci = (s.produksi_bahan || []).filter((r) => prd && r.produksi_id === prd.id);
        return {
          stok: Number(bahan.kuantitas ?? -1),
          rinci: rinci.map((r) => [r.terpakai, r.biaya].join('~')),
          template: (s.template || []).find((t) => t.nama === 'Cetak Jadi Smoke') || null,
          produksi: catatan.map((p) => [p.jumlah, p.hpp_buah, p.hpp_total].join('~')),
        };
      };

      tombol('Produksi').click();
      const tabTemplate = await sampai(() => tabProduksi('Template Barang'), 20000, 'tab Template Barang muncul');
      tabTemplate.click();
      const kategori = await sampai(() => pilih('Kategori bahan template'), 20000, 'pemilih bahan Template Barang muncul');
      setNilai(kategori, 'Cetak');
      const cek = await sampai(() => isian('Centang bahan BHN-CTK-01'), 15000, 'bahan Cetak muncul di pemilih Template Barang');
      if (!cek.checked) cek.click();
      await sampai(() => {
        const el = isian('Centang bahan BHN-CTK-01');
        return el && el.checked && el.closest('tr') && el.closest('tr').classList.contains('baris-ubah') ? true : null;
      }, 15000, 'bahan Cetak tercentang dan barisnya aktif');
      const kategoriTerpilih = await sampai(() => {
        const s = pilih('Kategori bahan template');
        return s && s.value === 'Cetak' ? s.value : null;
      }, 15000, 'kategori Cetak terpilih');
      const hargaTeks = [...isian('Centang bahan BHN-CTK-01').closest('tr').children].map(bersih)[2];
      const hargaSatuan = Number(hargaTeks.replace(/[^0-9]/g, ''));
      const biayaProduk = hargaSatuan * 2;
      const rupiah = (n) => 'Rp.' + n.toLocaleString('id-ID');
      const isianButuh = await sampai(() => {
        const el = isian('Butuh 1 produk BHN-CTK-01');
        return el && !el.disabled ? el : null;
      }, 15000, 'isian butuh bahan terbuka');
      setNilai(isianButuh, '2');
      await sampai(() => (isian('Butuh 1 produk BHN-CTK-01').value === '2' ? true : null), 15000, 'butuh dua lembar tersimpan');
      const klikPilihBahan = await sampai(() => tombol('Pilih Bahan'), 15000, 'tombol Pilih Bahan muncul');
      klikPilihBahan.click();
      let baris = null;
      try {
        baris = await sampai(() => {
          const r = komposisi().find((t) => t.includes('BHN-CTK-01'));
          return r && r.includes(' | 2 | — | ' + rupiah(hargaSatuan) + ' | ' + rupiah(biayaProduk) + ' | ') ? r : null;
        }, 15000, 'bahan langsung masuk komposisi Template Barang');
      } catch {
        const cekK = isian('Centang bahan BHN-CTK-01');
        const butuhK = isian('Butuh 1 produk BHN-CTK-01');
        throw new Error('pemilih bahan tidak menambah baris: ' + JSON.stringify({
          alert: alert(),
          tombolPilih: [...document.querySelectorAll('button')].filter((b) => bersih(b).includes('Pilih Bahan')).length,
          cek: cekK ? [cekK.checked, cekK.disabled] : null,
          butuh: butuhK ? [butuhK.value, butuhK.disabled] : null,
          kategori: (pilih('Kategori bahan template') || {}).value,
          komposisi: komposisi(),
          potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 700),
        }));
      }
      const chipBahan = await sampai(() => {
        const c = chip().find((t) => t.indexOf('HPP 1 produk Rp') === 0);
        return c === 'HPP 1 produk ' + rupiah(biayaProduk) ? c : null;
      }, 15000, 'HPP komposisi menghitung bahan langsung');

      setNilai(isian('Nama template'), 'Cetak Jadi Smoke');
      const simpan = await sampai(() => {
        const b = tombol('Buat Template Barang');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol Buat Template Barang aktif dari pemilih bahan');
      simpan.click();
      const dibuat = await sampai(() => {
        const a = alert();
        return a.includes('Cetak Jadi Smoke') && a.includes('dibuat dengan 1 bahan') && a.includes('HPP 1 produk ' + rupiah(biayaProduk)) ? a : null;
      }, 20000, 'template barang berisi bahan tersimpan');
      const diDaftar = await sampai(() => {
        const b = document.querySelector('button[aria-label="Ubah Cetak Jadi Smoke"]');
        return b ? bersih(b.closest('tr')) : null;
      }, 15000, 'template baru muncul di daftar Template Barang');

      tabProduksi('Catat produksi').click();
      const tpl = await sampai(() => pilih('Template produksi'), 20000, 'form catat produksi terbuka');
      const opsi = [...tpl.options].find((o) => o.textContent.trim().startsWith('Cetak Jadi Smoke'));
      if (!opsi) throw new Error('template bahan langsung tidak ada di pilihan produksi');
      setNilai(tpl, opsi.value);
      setNilai(isian('Jumlah produk'), '10');
      const chipCatat = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk ' + rupiah(biayaProduk)) && c.includes('Total HPP ' + rupiah(biayaProduk * 10)) ? c : null;
      }, 15000, 'pratinjau HPP produksi menghitung bahan langsung');
      const sebelum = baca();
      const tombolSimpan = await sampai(() => {
        const b = tombol('Simpan catatan');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol Simpan catatan aktif untuk template bahan langsung');
      tombolSimpan.click();
      const tercatat = await sampai(() => (alert().includes('Cetak Jadi Smoke 10 barang tercatat') ? alert() : null), 25000, 'produksi template bahan langsung tersimpan');
      const sesudah = baca();

      return { ok: true, kategori: kategoriTerpilih, hargaSatuan, biayaProduk, baris, chipBahan, dibuat, diDaftar, chipCatat, sebelum, tercatat, sesudah };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_TEMPLATE_BAHAN ' + JSON.stringify(jadiBahan))
    if (!jadiBahan.ok) throw new Error('template barang dengan bahan langsung gagal: ' + jadiBahan.pesan + ' ' + (jadiBahan.potongan || ''))
    const rp = (n) => 'Rp.' + new Intl.NumberFormat('id-ID').format(n)
    if (jadiBahan.kategori !== 'Cetak') throw new Error('kategori pemilih bahan tidak terpilih: ' + jadiBahan.kategori)
    if (!(jadiBahan.hargaSatuan > 0) || jadiBahan.biayaProduk !== jadiBahan.hargaSatuan * 2)
      throw new Error('harga bahan di pemilih tidak terbaca: ' + JSON.stringify({ harga: jadiBahan.hargaSatuan, biaya: jadiBahan.biayaProduk }))
    if (!jadiBahan.baris.includes(' | 2 | — | ' + rp(jadiBahan.hargaSatuan) + ' | ' + rp(jadiBahan.biayaProduk) + ' | '))
      throw new Error('baris bahan langsung di komposisi Template Barang salah: ' + jadiBahan.baris)
    if (jadiBahan.chipBahan !== 'HPP 1 produk ' + rp(jadiBahan.biayaProduk))
      throw new Error('HPP komposisi Template Barang tidak menghitung bahan: ' + jadiBahan.chipBahan)
    if (!jadiBahan.diDaftar.includes(rp(jadiBahan.biayaProduk)))
      throw new Error('template bahan langsung tidak tampil dengan HPP-nya: ' + jadiBahan.diDaftar)
    if (jadiBahan.sebelum.template?.jenis !== 'jadi')
      throw new Error('template dari tab Template Barang tidak tersimpan sebagai barang jadi: ' + JSON.stringify(jadiBahan.sebelum.template))
    if (!jadiBahan.chipCatat.includes('HPP 1 produk ' + rp(jadiBahan.biayaProduk)) || !jadiBahan.chipCatat.includes('Total HPP ' + rp(jadiBahan.biayaProduk * 10)))
      throw new Error('pratinjau produksi tidak menghitung bahan langsung: ' + jadiBahan.chipCatat.join(' / '))
    const [jmlHasil, hppBuah, hppTotal] = jadiBahan.sesudah.produksi.join('~').split('~').map(Number)
    if (jmlHasil !== 10 || !(hppBuah > 0) || hppTotal !== hppBuah * 10)
      throw new Error('catatan produksi template bahan langsung salah: ' + jadiBahan.sesudah.produksi.join('|'))
    if (!jadiBahan.tercatat.includes('HPP 1 produk ' + rp(hppBuah)) || !jadiBahan.tercatat.includes('total ' + rp(hppTotal)) || !jadiBahan.tercatat.includes('Stok bahan sudah dipotong'))
      throw new Error('pesan produksi template bahan langsung salah: ' + jadiBahan.tercatat)
    if (jadiBahan.sesudah.stok !== jadiBahan.sebelum.stok - 20)
      throw new Error('stok bahan langsung tidak terpotong 20: ' + jadiBahan.sebelum.stok + ' -> ' + jadiBahan.sesudah.stok)
    if (jadiBahan.sebelum.rinci.length !== 0 || jadiBahan.sesudah.rinci.join('|') !== '20~' + hppTotal)
      throw new Error('rincian produksi bahan langsung salah: ' + jadiBahan.sebelum.rinci.join('|') + ' -> ' + jadiBahan.sesudah.rinci.join('|'))

    // ---- Poin 13: packing manual dipotong dari lapisan, nilainya beku, lalu muncul di laporan ----
    const packingManual = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const data = () => JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      const catatan = () => data().pengeluaran_packing || [];
      const stok = () => Number((data().packing || []).find((p) => p.id === 'pkg-lk-02')?.kuantitas);
      const pesanForm = () => document.querySelector('[role="alert"]')?.innerText.replace(/\\s+/g, ' ').trim() || '';
      const segmen = (grup, nama) =>
        [...document.querySelectorAll('.segmen[aria-label="' + grup + '"] button')].find((b) => bersih(b) === nama);
      const tabel = () => [...document.querySelectorAll('.packing-keluar table.tabel')];
      const baris = (nomor) => tabel()[nomor] ? [...tabel()[nomor].querySelectorAll('tbody tr')].map(bersih) : [];

      tombol('Pengeluaran Packing').click();
      const pilihPacking = await sampai(() => {
        const s = pilih('Bahan packing baris 1');
        return s && !s.disabled && s.options.length > 1 ? s : null;
      }, 20000, 'form Pengeluaran Packing termuat');
      const opsi = [...pilihPacking.options].find((o) => o.textContent.includes('Solasi Bening 1 inch'));
      if (!opsi) throw new Error('bahan packing Solasi Bening tidak ada di pilihan');
      setNilai(pilihPacking, opsi.value);
      await sampai(() => pilih('Bahan packing baris 1').value === opsi.value, 10000, 'packing terpilih');

      const awal = { stok: stok(), riwayat: catatan().length, simpanan: localStorage.getItem('namu-demo-v2') };
      setNilai(isian('Jumlah packing baris 1'), '999');
      tombol('Simpan pemakaian').click();
      const pesanKurang = await sampai(
        () => pesanForm().includes('Kurangi jumlah di baris 1.') ? pesanForm() : null,
        15000,
        'jumlah melebihi stok ditolak di layar',
      );
      const tetap = localStorage.getItem('namu-demo-v2') === awal.simpanan
        && stok() === awal.stok && catatan().length === awal.riwayat;

      setNilai(isian('Jumlah packing baris 1'), '2');
      setNilai(isian('Catatan pemakaian packing'), 'Packing ulang smoke');
      tombol('Simpan pemakaian').click();
      const pesanSimpan = await sampai(
        () => alert().includes('tersimpan. Stok packing sudah dikurangi.') ? alert() : null,
        25000,
        'pemakaian packing manual tersimpan',
      );
      const sesudah = data();
      const row = catatan().find((p) => p.catatan === 'Packing ulang smoke');
      const rinci = Array.isArray(row?.lapisan_rinci) ? row.lapisan_rinci : [];
      const laporanMuncul = await sampai(
        () => baris(0).some((b) => b.includes('Solasi Bening 1 inch') && b.includes('Rp.12.000')) ? true : null,
        15000,
        'laporan packing manual tampil',
      );
      const riwayatMuncul = await sampai(
        () => baris(1).some((b) => b.includes('Solasi Bening 1 inch') && b.includes('Packing ulang smoke')) ? true : null,
        15000,
        'riwayat packing manual tampil',
      );

      segmen('Kelompok pengeluaran packing', 'Per minggu').click();
      const minggu = await sampai(
        () => baris(0).some((b) => b.includes('Solasi Bening 1 inch') && b.includes(' s/d ')) ? true : null,
        15000,
        'kelompok minggu tampil',
      );
      segmen('Kelompok pengeluaran packing', 'Per bulan').click();
      const bulan = await sampai(
        () => baris(0).some((b) => b.includes('Solasi Bening 1 inch') && /\\b[A-Z][a-z]{2} \\d{4}\\b/.test(b)) ? true : null,
        15000,
        'kelompok bulan tampil',
      );
      segmen('Kelompok pengeluaran packing', 'Per hari').click();
      segmen('Periode pengeluaran packing', 'Bulan ini').click();
      await sampai(() => baris(0).some((b) => b.includes('Solasi Bening 1 inch')) ? true : null, 15000, 'periode bulan ini tampil');
      segmen('Periode pengeluaran packing', 'Rentang sendiri').click();
      await sampai(
        () => isian('Dari tanggal pengeluaran packing') && isian('Sampai tanggal pengeluaran packing'),
        10000,
        'isian rentang sendiri tampil',
      );
      setNilai(isian('Dari tanggal pengeluaran packing'), row.tanggal);
      setNilai(isian('Sampai tanggal pengeluaran packing'), row.tanggal);
      await sampai(
        () => isian('Dari tanggal pengeluaran packing').value === row.tanggal
          && isian('Sampai tanggal pengeluaran packing').value === row.tanggal
          && baris(0).some((b) => b.includes('Solasi Bening 1 inch')) ? true : null,
        15000,
        'rentang sendiri memuat catatan',
      );
      setNilai(isian('Dari tanggal pengeluaran packing'), '2027-01-02');
      setNilai(isian('Sampai tanggal pengeluaran packing'), '2027-01-01');
      const tanggalSalah = await sampai(
        () => teks().includes('Tanggal mulai tidak boleh setelah tanggal selesai.') ? true : null,
        10000,
        'rentang terbalik ditolak',
      );
      setNilai(isian('Dari tanggal pengeluaran packing'), row.tanggal);
      setNilai(isian('Sampai tanggal pengeluaran packing'), row.tanggal);
      await sampai(() => !teks().includes('Tanggal mulai tidak boleh setelah tanggal selesai.') ? true : null,
        10000, 'rentang valid kembali');
      segmen('Periode pengeluaran packing', '7 hari terakhir').click();
      await sampai(
        () => baris(0).some((b) => b.includes('Solasi Bening 1 inch')) ? true : null,
        15000,
        'periode 7 hari tampil',
      );

      const urutAwal = [...tabel()[0].querySelectorAll('thead .urut-judul')];
      for (const b of urutAwal) {
        b.click();
        await sampai(() => b.closest('th').hasAttribute('aria-sort') ? true : null, 10000, 'urut ' + bersih(b));
      }
      return {
        ok: true, awal, tetap, pesanKurang, pesanSimpan, sesudah: { stok: stok(), riwayat: catatan().length },
        row: row ? { jumlah: Number(row.jumlah), nilai: Number(row.nilai), rinci: rinci.length } : null,
        laporanMuncul, riwayatMuncul, minggu, bulan, tanggalSalah, urut: urutAwal.length,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-600) }))`)
    console.log('SMOKE_DEMO_PACKING_MANUAL ' + JSON.stringify(packingManual))
    if (!packingManual.ok) throw new Error('pengeluaran packing manual gagal: ' + packingManual.pesan + ' ' + (packingManual.potongan || ''))
    if (!packingManual.tetap || packingManual.sesudah.stok !== packingManual.awal.stok - 2
      || packingManual.sesudah.riwayat !== packingManual.awal.riwayat + 1
      || packingManual.row?.jumlah !== 2 || packingManual.row?.nilai !== 12000 || packingManual.row?.rinci !== 1)
      throw new Error('stok atau nilai packing manual salah: ' + JSON.stringify(packingManual))
    if (!packingManual.laporanMuncul || !packingManual.riwayatMuncul || !packingManual.minggu
      || !packingManual.bulan || !packingManual.tanggalSalah || packingManual.urut !== 4)
      throw new Error('laporan atau kontrol packing manual belum bekerja: ' + JSON.stringify(packingManual))

    const [lebarPacking, tinggiPacking] = jendela.getContentSize()
    jendela.setMinimumSize(390, 660)
    jendela.setContentSize(390, 760)
    await tunggu(900)
    await geserBingkai(jendela)
    const sempitPacking = await jendela.webContents.executeJavaScript(`(() => {
      const tabel = [...document.querySelectorAll('.packing-keluar .tabel-gulir')];
      return {
        bocor: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        pandang: document.documentElement.clientWidth,
        tabel: tabel.map((x) => getComputedStyle(x).overflowX),
        tombol: [...document.querySelectorAll('.packing-keluar button')].map((b) => Math.round(b.getBoundingClientRect().height)),
      };
    })()`)
    const layarPacking = keluar.replace(/\.png$/i, '-pengeluaran-packing.png')
    fs.writeFileSync(layarPacking, (await jendela.webContents.capturePage()).toPNG())
    console.log('SMOKE_DEMO_LAYAR_PACKING ' + layarPacking + ' ' + JSON.stringify(sempitPacking))
    jendela.setContentSize(lebarPacking, tinggiPacking)
    jendela.setMinimumSize(1024, 660)
    await tunggu(900)
    if (sempitPacking.bocor || sempitPacking.tabel.some((x) => x === 'visible'))
      throw new Error('Pengeluaran Packing bocor di layar sempit: ' + JSON.stringify(sempitPacking))
    if (sempitPacking.tombol.some((x) => x < 44))
      throw new Error('target sentuh Pengeluaran Packing kurang dari 44px: ' + JSON.stringify(sempitPacking.tombol))

    await tunggu(900)
    await geserBingkai(jendela)
    const gambarReset = await jendela.webContents.capturePage()
    const pngReset = gambarReset.toPNG()
    if (pngReset.length > 1000) fs.writeFileSync(keluar, pngReset)
    console.log('SMOKE_DEMO_LAYAR ' + keluar + ' ukuran=' + pngReset.length)

    // Tinggalkan jejak yang sengaja harus hilang pada kunjungan berikutnya.
    await jendela.webContents.executeJavaScript(`localStorage.setItem('namu-bukti-wipe', 'ada'); 'ok'`)
    const folderBukti = path.join(akarDemo, 'foto', 'BUKTI-WIPE')
    await pastikanFolder(folderBukti)
    await fsp.writeFile(path.join(folderBukti, '1.webp'), 'bukti')
    console.log(
      'SMOKE_DEMO_WIPE_TINGGAL ' +
        JSON.stringify({
          kunci: await jendela.webContents.executeJavaScript(`localStorage.getItem('namu-bukti-wipe')`),
          foto: await fsp.readdir(path.join(akarDemo, 'foto')).catch(() => []),
        }),
    )

    console.log('SMOKE_DEMO_OK layar=' + keluar + ' terisi=' + keluarTerisi + ' ukuran=' + pngReset.length)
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

// Jalur "Coba demo" di build asli: layar masuk → data lokal tanpa akun → keluar demo.
async function ujiCobaDemo(jendela, keluar) {
  let kode = 1
  const cek = (skrip) => jendela.webContents.executeJavaScript(skrip).catch(() => false)
  // Jendela uji tidak pernah tampil, jadi kompositor kadang belum punya bingkai.
  // Tangkapan layar cuma bukti tambahan; coba lagi sebentar, jangan gagalkan uji.
  const potret = async () => {
    for (let i = 0; i < 8; i++) {
      try {
        return await jendela.webContents.capturePage()
      } catch {}
      await tunggu(500)
    }
    return null
  }
  try {
    const adaForm = await sampaiNilai(
      () => cek('!!document.querySelector(\'input[name="email"]\')'),
      { batas: 20000 },
    )
    if (!adaForm) throw new Error('form masuk tidak muncul di build asli')

    // Nomor versi di layar harus sama dengan versi yang benar-benar terpasang.
    const harapVersi = 'Versi ' + app.getVersion()
    const versiMasuk = await cek(
      `(document.querySelector('.masuk-versi') || {}).textContent || ''`,
    )
    console.log('SMOKE_COBA_DEMO_VERSI_MASUK ' + JSON.stringify(versiMasuk))
    if (versiMasuk !== harapVersi) {
      throw new Error(`versi di layar masuk tidak cocok: "${versiMasuk}" (harus "${harapVersi}")`)
    }

    await tunggu(500)
    await geserBingkai(jendela)
    const gambarMasuk = await potret()
    const pngMasuk = gambarMasuk ? gambarMasuk.toPNG() : Buffer.alloc(0)
    if (pngMasuk.length > 1000) fs.writeFileSync(keluar.replace(/\.png$/i, '') + '-masuk.png', pngMasuk)

    const klikMasuk = await cek(`(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Coba demo'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`)
    if (!klikMasuk) throw new Error('tombol Coba demo tidak ada di layar masuk')

    const siap = await sampaiNilai(
      () => cek(`(() => {
        const t = document.body.innerText;
        if (!t.includes('Daftar Bahan') || !/mode demo/i.test(t) || !t.includes('Belum ada bahan')) return false;
        return {
          profil: t.includes('Sari Wulandari'),
          kosong: document.querySelectorAll('tbody tr').length === 0,
          kategori: [...document.querySelectorAll('select[aria-label="Kategori bahan"] option')].map((o) => o.value),
          kotakKategori: !!document.querySelector('input[aria-label="Nama kategori baru"]'),
          menu: [...document.querySelectorAll('aside nav button')].length,
          versiRail: (document.querySelector('.rail-versi') || {}).textContent || '',
          banner: (document.querySelector('.demo-banner') || {}).innerText || '',
          mode: localStorage.getItem('namu-mode-demo'),
          sesiAsli: Object.keys(localStorage).filter((k) => k.endsWith('-auth-token')),
          asing: performance.getEntriesByType('resource').map((r) => r.name)
            .filter((n) => /supabase|googleapis|accounts\\.google/i.test(n)),
        };
      })()`),
      { batas: 25000 },
    )
    if (!siap) throw new Error('halaman demo lokal tidak muncul dari layar masuk')
    console.log('SMOKE_COBA_DEMO_MASUK ' + JSON.stringify(siap))
    if (!siap.profil) throw new Error('profil admin demo tidak termuat')
    if (siap.versiRail !== harapVersi) {
      throw new Error(`versi di sidebar tidak cocok: "${siap.versiRail}" (harus "${harapVersi}")`)
    }
    if (!siap.kosong) throw new Error('demo tidak mulai kosong')
    if (siap.kategori.join(',') !== '+tambah') throw new Error('kategori demo tidak kosong: ' + siap.kategori.join(','))
    if (!siap.kotakKategori) throw new Error('kotak kategori baru tidak terbuka saat daftar kosong')
    if (siap.menu !== 6) throw new Error('menu demo tidak lengkap: ' + siap.menu)
    if (!siap.banner.includes('Mode coba-coba')) throw new Error('banner tidak menjelaskan mode coba-coba: ' + siap.banner)
    if (siap.mode !== 'demo') throw new Error('pilihan demo tidak diingat di perangkat')
    if (siap.sesiAsli.length) throw new Error('sesi akun asli ikut tersimpan: ' + siap.sesiAsli.join(', '))
    if (siap.asing.length) throw new Error('mode demo menghubungi jaringan: ' + siap.asing.join(', '))

    // Semua halaman harus terbuka walau belum ada data sama sekali.
    const halamanKosong = await cek(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const menu = (nama) => [...document.querySelectorAll('aside nav button')]
        .find((b) => b.innerText.replace(/\\s+/g, ' ').includes(nama));
      const hasil = {};
      for (const nama of ['Produksi', 'Data Pengiriman', 'Data Return', 'Laporan Omset', 'Data Rejeck Bahan']) {
        const tombol = menu(nama);
        if (!tombol) { hasil[nama] = 'menu tidak ada'; continue; }
        tombol.click();
        await tunggu(900);
        hasil[nama] = (document.querySelector('.judul-halaman') || {}).textContent || '';
      }
      menu('Daftar Bahan').click();
      await tunggu(900);
      return hasil;
    })()`)
    console.log('SMOKE_COBA_DEMO_HALAMAN ' + JSON.stringify(halamanKosong))
    const judulHarap = {
      Produksi: 'Produksi',
      'Data Pengiriman': 'Data Pengiriman',
      'Data Return': 'Data Return',
      'Laporan Omset': 'Laporan Omset',
      'Data Rejeck Bahan': 'Data Rejeck Bahan',
    }
    for (const [nama, judul] of Object.entries(judulHarap)) {
      if (halamanKosong[nama] !== judul) {
        throw new Error(`halaman ${nama} tidak terbuka di demo kosong: ${halamanKosong[nama]}`)
      }
    }

    // Tab packing juga mulai tanpa kategori, jadi kotak kategori barunya harus terbuka.
    const packingKosong = await cek(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const tab = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Input Bahan Packing');
      if (!tab) return { ok: false, pesan: 'tab packing tidak ada' };
      tab.click();
      const batas = Date.now() + 15000;
      while (Date.now() < batas) {
        const pilih = document.querySelector('select[aria-label="Kategori bahan packing"]');
        if (pilih) {
          const opsi = [...pilih.options].map((o) => o.value)
          const kotak = !!document.querySelector('input[aria-label="Nama kategori baru"]')
          // Simpan satu kategori packing supaya nanti bisa diuji saat daftar sudah terisi
          // tapi form belum memilih kategori apa pun (kasus "+ Tambah kategori" tidak merespons).
          let dibuat = false
          const isian = document.querySelector('input[aria-label="Nama kategori baru"]')
          const tombol = [...document.querySelectorAll('button')].find(
            (b) => b.innerText.trim() === 'Simpan kategori' && b.offsetParent,
          )
          if (isian && tombol) {
            const setNilai = (el, nilai) => {
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, nilai)
              el.dispatchEvent(new Event('input', { bubbles: true }))
            }
            setNilai(isian, 'Packing Uji')
            await tunggu(100)
            tombol.click()
            while (Date.now() < batas) {
              if (pilih.value === 'Packing Uji') {
                dibuat = true
                break
              }
              await tunggu(200)
            }
          }
          return { ok: true, opsi, kotak, dibuat }
        }
        await tunggu(200);
      }
      return { ok: false, pesan: 'form packing tidak muncul' };
    })()`)
    console.log('SMOKE_COBA_DEMO_PACKING ' + JSON.stringify(packingKosong))
    if (!packingKosong || packingKosong.ok === false) throw new Error('tab packing kosong gagal: ' + (packingKosong && packingKosong.pesan))
    if (packingKosong.opsi.join(',') !== '+tambah') throw new Error('kategori packing tidak kosong: ' + packingKosong.opsi.join(','))
    if (!packingKosong.kotak) throw new Error('kotak kategori packing baru tidak terbuka')
    if (!packingKosong.dibuat) throw new Error('kategori packing pertama gagal dibuat')
    await cek(`(() => {
      const tab = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Input Bahan Barang');
      if (tab) tab.click();
      return true;
    })()`)
    await tunggu(600)

    // Pilihan disimpan, jadi muat ulang harus tetap di demo, bukan kembali ke login.
    const muatUlang = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatUlang, tunggu(15000)])
    const setelahMuat = await sampaiNilai(
      () => cek(`(() => {
        const t = document.body.innerText;
        if (!t.includes('Daftar Bahan')) return false;
        return { adaForm: !!document.querySelector('input[name="email"]'), mode: localStorage.getItem('namu-mode-demo') };
      })()`),
      { batas: 25000 },
    )
    if (!setelahMuat) throw new Error('muat ulang keluar dari mode demo')
    console.log('SMOKE_COBA_DEMO_MUAT ' + JSON.stringify(setelahMuat))
    if (setelahMuat.adaForm) throw new Error('muat ulang memunculkan form login padahal masih mode demo')
    if (setelahMuat.mode !== 'demo') throw new Error('pilihan demo hilang setelah muat ulang')

    // Isi dari nol: buat kategori pertama, lalu bahan pertama.
    const isiAwal = await cek(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const batas = Date.now() + 20000;
      const setNilai = (el, nilai) => {
        if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLSelectElement)) {
          throw new Error('kolom untuk nilai "' + nilai + '" tidak ditemukan atau sudah diganti halaman');
        }
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const isian = (nama) => document.querySelector('input[aria-label="' + nama + '"], select[aria-label="' + nama + '"]');
      const tombol = (teks) => [...document.querySelectorAll('button')]
        .find((b) => b.innerText.trim() === teks && b.offsetParent);
      while (Date.now() < batas && !isian('Nama kategori baru')) await tunggu(200);
      const kotak = isian('Nama kategori baru');
      if (!kotak) return { ok: false, pesan: 'kotak kategori baru tidak terbuka' };
      setNilai(kotak, 'Bahan Uji Demo');
      await tunggu(100);
      tombol('Simpan kategori').click();
      while (Date.now() < batas) {
        const pilih = document.querySelector('select[aria-label="Kategori bahan"]');
        if (pilih && pilih.value === 'Bahan Uji Demo') break;
        await tunggu(200);
      }
      const kategori = document.querySelector('select[aria-label="Kategori bahan"]');
      if (!kategori || kategori.value !== 'Bahan Uji Demo') return { ok: false, pesan: 'kategori baru tidak terpilih' };
      const terpilih = kategori.value;
      setNilai(isian('Nama barang'), 'Bahan Uji Kosong');
      setNilai(isian('Kode barang'), 'UJI-KOSONG-01');
      setNilai(isian('Harga bahan'), '1000');
      setNilai(isian('Kuantitas bahan'), '5');
      setNilai(isian('Satuan bahan'), 'buah');
      await tunggu(100);
      tombol('Simpan').click();
      while (Date.now() < batas) {
        if (document.body.innerText.includes('UJI-KOSONG-01')) {
          // Setelah simpan, form kosong lagi padahal kategori sudah ada. Kotak menampilkan
          // "+ Tambah kategori", jadi klik pertama harus langsung membuka isian kategori baru
          // tanpa perlu berpindah pilihan dulu (bug yang dilaporkan).
          const pilih = document.querySelector('select[aria-label="Kategori bahan"]');
          if (!pilih) return { ok: false, pesan: 'kotak kategori hilang setelah simpan' };
          pilih.click();
          await tunggu(300);
          const klikBuka = !!document.querySelector('input[aria-label="Nama kategori baru"]');
          setNilai(pilih, 'Bahan Uji Demo');
          await tunggu(300);
          const pilihTutup = !document.querySelector('input[aria-label="Nama kategori baru"]');
          return { ok: true, kategori: terpilih, klikBuka, pilihTutup };
        }
        await tunggu(200);
      }
      return { ok: false, pesan: document.body.innerText.slice(-300) };
    })()`)
    console.log('SMOKE_COBA_DEMO_ISI ' + JSON.stringify(isiAwal))
    if (!isiAwal || isiAwal.ok === false) throw new Error('input pertama di demo kosong gagal: ' + (isiAwal && isiAwal.pesan))
    if (isiAwal.kategori !== 'Bahan Uji Demo') throw new Error('kategori baru tidak terpilih: ' + isiAwal.kategori)
    if (!isiAwal.klikBuka) throw new Error('klik "+ Tambah kategori" tidak langsung membuka isian')
    if (!isiAwal.pilihTutup) throw new Error('pilih kategori sungguhan tidak menutup isian kategori baru')

    // Data yang diketik harus bertahan setelah aplikasi dimuat ulang.
    const muatIsi = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatIsi, tunggu(15000)])
    const tahan = await sampaiNilai(
      () => cek(`(() => {
        const t = document.body.innerText;
        if (!t.includes('Daftar Bahan')) return false;
        return { adaForm: !!document.querySelector('input[name="email"]'), adaIsi: t.includes('UJI-KOSONG-01') };
      })()`),
      { batas: 25000 },
    )
    if (!tahan) throw new Error('muat ulang setelah input keluar dari mode demo')
    console.log('SMOKE_COBA_DEMO_TAHAN ' + JSON.stringify(tahan))
    if (tahan.adaForm) throw new Error('muat ulang memunculkan form login')
    if (!tahan.adaIsi) throw new Error('isian demo hilang setelah muat ulang')

    // Kategori yang salah dibuat harus bisa dihapus: hilang dari dropdown lalu nama itu bisa
    // dibuat lagi. Kategori yang sudah dipakai barang tetap terkunci.
    const kelolaBahan = await cek(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const batas = Date.now() + 20000;
      const setNilai = (el, nilai) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const tombol = (teks) => [...document.querySelectorAll('button')]
        .find((b) => b.innerText.trim() === teks && b.offsetParent);
      const pilih = () => document.querySelector('select[aria-label="Kategori bahan"]');
      const opsi = () => [...document.querySelectorAll('select[aria-label="Kategori bahan"] option')].map((o) => o.value);

      pilih().click();
      while (Date.now() < batas && !document.querySelector('input[aria-label="Nama kategori baru"]')) await tunggu(100);
      const isian = document.querySelector('input[aria-label="Nama kategori baru"]');
      if (!isian) return { ok: false, pesan: 'kotak kategori baru tidak terbuka' };
      setNilai(isian, 'Kategori Sisa');
      await tunggu(100);
      tombol('Simpan kategori').click();
      while (Date.now() < batas && !opsi().includes('Kategori Sisa')) await tunggu(100);
      if (!opsi().includes('Kategori Sisa')) return { ok: false, pesan: 'kategori cadangan gagal dibuat' };

      tombol('Kelola kategori').click();
      await tunggu(300);
      const hapusUji = document.querySelector('button[aria-label="Hapus kategori Bahan Uji Demo"]');
      const hapusSisa = document.querySelector('button[aria-label="Hapus kategori Kategori Sisa"]');
      if (!hapusUji || !hapusSisa) return { ok: false, pesan: 'tombol hapus kategori tidak lengkap' };
      const bisaKlik = hapusUji.disabled !== true;
      hapusUji.click();
      await tunggu(300);
      const alertPakai = [...document.querySelectorAll('[role="alert"]')]
        .find((el) => el.innerText.includes('masih dipakai') && el.closest('.kaca-dalam'));
      const alasan = alertPakai ? alertPakai.innerText : '';
      const adaKonfirmPakai = !!tombol('Hapus');

      document.querySelector('button[aria-label="Hapus kategori Kategori Sisa"]').click();
      await tunggu(200);
      const konfirm = tombol('Hapus');
      if (!konfirm) return { ok: false, pesan: 'konfirmasi hapus tidak muncul', bisaKlik, alasan };
      konfirm.click();
      while (Date.now() < batas && opsi().includes('Kategori Sisa')) await tunggu(100);
      const hilang = !opsi().includes('Kategori Sisa');
      const alertHapus = [...document.querySelectorAll('[role="alert"]')]
        .find((el) => el.innerText.includes('Kategori Sisa') && el.innerText.includes('dihapus') && el.closest('.kaca-dalam'));

      tombol('Tutup daftar kategori').click();
      await tunggu(200);
      pilih().click();
      while (Date.now() < batas && !document.querySelector('input[aria-label="Nama kategori baru"]')) await tunggu(100);
      const isian2 = document.querySelector('input[aria-label="Nama kategori baru"]');
      if (!isian2) return { ok: false, pesan: 'kotak kategori baru tidak terbuka saat buat ulang', bisaKlik, alasan, hilang };
      setNilai(isian2, 'Kategori Sisa');
      await tunggu(100);
      tombol('Simpan kategori').click();
      while (Date.now() < batas && !opsi().includes('Kategori Sisa')) await tunggu(100);
      return {
        ok: true,
        bisaKlik,
        alasan,
        adaKonfirmPakai,
        hapusDiPanel: !!alertHapus,
        hilang,
        dibuatUlang: opsi().includes('Kategori Sisa'),
        opsi: opsi(),
      };
    })()`)
    console.log('SMOKE_COBA_DEMO_KELOLA_BAHAN ' + JSON.stringify(kelolaBahan))
    if (!kelolaBahan || kelolaBahan.ok === false) {
      throw new Error('kelola kategori bahan gagal: ' + (kelolaBahan && kelolaBahan.pesan))
    }
    if (!kelolaBahan.bisaKlik) throw new Error('tombol hapus kategori yang masih dipakai barang tidak bisa diklik')
    if (!kelolaBahan.alasan.includes('masih dipakai')) {
      throw new Error('alasan kategori terpakai tidak tampil di panel Kelola kategori bahan: ' + kelolaBahan.alasan)
    }
    if (kelolaBahan.adaKonfirmPakai) throw new Error('kategori terpakai bahan masih meminta konfirmasi hapus')
    if (!kelolaBahan.hapusDiPanel) throw new Error('pesan hapus kategori bahan tidak tampil di panel')
    if (!kelolaBahan.hilang) throw new Error('kategori kosong tidak hilang dari dropdown bahan')
    if (!kelolaBahan.dibuatUlang) throw new Error('kategori yang sudah dihapus tidak bisa dibuat lagi')

    // Kategori packing sudah ada, tapi form packing baru dibuka lagi (belum memilih apa pun).
    // Klik "+ Tambah kategori" di kotak itu juga harus langsung membuka isian kategori baru.
    const packingKlik = await cek(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const tab = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Input Bahan Packing');
      if (!tab) return { ok: false, pesan: 'tab packing tidak ada' };
      tab.click();
      const batas = Date.now() + 15000;
      let pilih = null;
      while (Date.now() < batas) {
        pilih = document.querySelector('select[aria-label="Kategori bahan packing"]');
        if (pilih) break;
        await tunggu(200);
      }
      if (!pilih) return { ok: false, pesan: 'form packing tidak muncul' };
      const opsi = [...pilih.options].map((o) => o.value);
      const awal = pilih.value;
      pilih.click();
      await tunggu(300);
      const kotak = !!document.querySelector('input[aria-label="Nama kategori baru"]');
      return { ok: true, opsi, awal, kotak };
    })()`)
    console.log('SMOKE_COBA_DEMO_KLIK_PACKING ' + JSON.stringify(packingKlik))
    if (!packingKlik || packingKlik.ok === false) {
      throw new Error('klik kategori packing gagal: ' + (packingKlik && packingKlik.pesan))
    }
    if (!packingKlik.opsi.includes('Packing Uji')) {
      throw new Error('kategori packing uji tidak tersimpan: ' + packingKlik.opsi.join(','))
    }
    if (packingKlik.awal !== '+tambah') throw new Error('form packing tidak mulai tanpa pilihan: ' + packingKlik.awal)
    if (!packingKlik.kotak) throw new Error('klik "+ Tambah kategori" packing tidak membuka isian')

    // Hapus kategori packing yang belum dipakai, lalu buat lagi dengan nama yang sama.
    const kelolaPacking = await cek(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const batas = Date.now() + 20000;
      const setNilai = (el, nilai) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const tombol = (teks) => [...document.querySelectorAll('button')]
        .find((b) => b.innerText.trim() === teks && b.offsetParent);
      const pilih = () => document.querySelector('select[aria-label="Kategori bahan packing"]');
      const opsi = () => [...document.querySelectorAll('select[aria-label="Kategori bahan packing"] option')].map((o) => o.value);

      tombol('Kelola kategori').click();
      await tunggu(300);
      const hapusDus = document.querySelector('button[aria-label="Hapus kategori Dus"]');
      if (!hapusDus) return { ok: false, pesan: 'kategori Dus tidak ada di panel packing' };
      const dusBisaKlik = hapusDus.disabled !== true;
      hapusDus.click();
      await tunggu(300);
      const alertDus = [...document.querySelectorAll('[role="alert"]')]
        .find((el) => el.innerText.includes('Kategori “Dus” masih dipakai') && el.closest('.kaca-dalam'));
      const alasanDus = alertDus ? alertDus.innerText : '';
      const konfirmDus = !!tombol('Hapus');

      const hapus = document.querySelector('button[aria-label="Hapus kategori Packing Uji"]');
      if (!hapus) return { ok: false, pesan: 'tombol hapus kategori packing tidak ada' };
      const bisaHapus = hapus.disabled !== true;
      hapus.click();
      await tunggu(200);
      const konfirm = tombol('Hapus');
      if (!konfirm) return { ok: false, pesan: 'konfirmasi hapus packing tidak muncul', bisaHapus, alasanDus };
      konfirm.click();
      while (Date.now() < batas && opsi().includes('Packing Uji')) await tunggu(100);
      const hilang = !opsi().includes('Packing Uji');
      const alertHapus = [...document.querySelectorAll('[role="alert"]')]
        .find((el) => el.innerText.includes('Packing Uji') && el.innerText.includes('dihapus') && el.closest('.kaca-dalam'));

      const tutup = tombol('Tutup daftar kategori');
      if (tutup) {
        tutup.click();
        await tunggu(200);
      }
      pilih().click();
      while (Date.now() < batas && !document.querySelector('input[aria-label="Nama kategori baru"]')) await tunggu(100);
      const isian = document.querySelector('input[aria-label="Nama kategori baru"]');
      if (!isian) return { ok: false, pesan: 'kotak kategori baru packing tidak terbuka saat buat ulang', bisaHapus, hilang };
      setNilai(isian, 'Packing Uji');
      await tunggu(100);
      tombol('Simpan kategori').click();
      while (Date.now() < batas && !opsi().includes('Packing Uji')) await tunggu(100);
      return {
        ok: true,
        bisaHapus,
        dusBisaKlik,
        alasanDus,
        konfirmDus,
        hapusDiPanel: !!alertHapus,
        hilang,
        dibuatUlang: opsi().includes('Packing Uji'),
        opsi: opsi(),
      };
    })()`)
    console.log('SMOKE_COBA_DEMO_KELOLA_PACKING ' + JSON.stringify(kelolaPacking))
    if (!kelolaPacking || kelolaPacking.ok === false) {
      throw new Error('kelola kategori packing gagal: ' + (kelolaPacking && kelolaPacking.pesan))
    }
    if (!kelolaPacking.dusBisaKlik) throw new Error('tombol hapus kategori packing yang masih dipakai tidak bisa diklik')
    if (!kelolaPacking.alasanDus.includes('masih dipakai')) {
      throw new Error('alasan kategori packing terpakai tidak tampil di panel Kelola kategori: ' + kelolaPacking.alasanDus)
    }
    if (kelolaPacking.konfirmDus) throw new Error('kategori packing terpakai masih meminta konfirmasi hapus')
    if (!kelolaPacking.hapusDiPanel) throw new Error('pesan hapus kategori packing tidak tampil di panel')
    if (!kelolaPacking.bisaHapus) throw new Error('kategori packing kosong tidak bisa dihapus')
    if (!kelolaPacking.hilang) throw new Error('kategori packing kosong tidak hilang dari dropdown')
    if (!kelolaPacking.dibuatUlang) throw new Error('kategori packing yang dihapus tidak bisa dibuat lagi')

    await cek(`(() => {
      const tab = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Input Bahan Barang');
      if (tab) tab.click();
      return true;
    })()`)
    await tunggu(600)

    // Simpan gambar panel kelola kategori supaya susunannya bisa diperiksa tanpa membuka app.
    const bukaPanel = await cek(`(() => {
      const btn = [...document.querySelectorAll('button')]
        .find((b) => b.innerText.trim() === 'Kelola kategori' && b.offsetParent);
      if (!btn) return false;
      btn.click();
      return true;
    })()`)
    if (bukaPanel) {
      await tunggu(1200)
      await geserBingkai(jendela)
      await tunggu(400)
      const panel = await potret()
      const pngPanel = panel ? panel.toPNG() : Buffer.alloc(0)
      if (pngPanel.length > 1000) fs.writeFileSync(keluar.replace(/\.png$/i, '') + '-kelola.png', pngPanel)
      await cek(`(() => {
        const btn = [...document.querySelectorAll('button')]
          .find((b) => b.innerText.trim() === 'Tutup daftar kategori' && b.offsetParent);
        if (btn) btn.click();
        return true;
      })()`)
      await tunggu(300)
    }

    await geserBingkai(jendela)
    const gambar = await potret()
    const png = gambar ? gambar.toPNG() : Buffer.alloc(0)
    if (png.length > 1000) fs.writeFileSync(keluar, png)

    // Reset data di mode coba-coba harus mengosongkan lagi, bukan kembali ke layar masuk.
    const muatReset = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    const klikReset = await cek(`(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Restore data'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`)
    if (!klikReset) throw new Error('tombol Reset data tidak ada di banner')
    await Promise.race([muatReset, tunggu(15000)])
    const setelahReset = await sampaiNilai(
      () => cek(`(() => {
        const t = document.body.innerText;
        if (!/mode demo/i.test(t) || !t.includes('Belum ada bahan')) return false;
        if (document.querySelector('input[name="email"]')) return false;
        return { kosong: document.querySelectorAll('tbody tr').length === 0, adaUji: t.includes('UJI-KOSONG-01') };
      })()`),
      { batas: 25000 },
    )
    if (!setelahReset) throw new Error('Reset data tidak mengosongkan demo')
    console.log('SMOKE_COBA_DEMO_RESET ' + JSON.stringify(setelahReset))
    if (!setelahReset.kosong || setelahReset.adaUji) throw new Error('Reset data tidak menghapus isian demo')

    const klikKeluar = await cek(`(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Keluar demo'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`)
    if (!klikKeluar) throw new Error('tombol Keluar demo tidak ada di banner')

    const balik = await sampaiNilai(
      () => cek(`(() => {
        if (!document.querySelector('input[name="email"]')) return false;
        return { mode: localStorage.getItem('namu-mode-demo') };
      })()`),
      { batas: 25000 },
    )
    if (!balik) throw new Error('Keluar demo tidak kembali ke layar masuk')
    if (balik.mode !== null) throw new Error('pilihan demo masih tersimpan setelah keluar')
    console.log('SMOKE_COBA_DEMO_KELUAR ' + JSON.stringify(balik))

    console.log('SMOKE_COBA_DEMO_OK layar=' + keluar + ' ukuran=' + png.length)
    kode = 0
  } catch (e) {
    console.error('SMOKE_GAGAL ' + String(e?.message ?? e))
    try {
      const info = await jendela.webContents.executeJavaScript(`(() => ({
        teks: document.body ? document.body.innerText.slice(0, 500) : '',
        kunci: Object.keys(localStorage),
      }))()`)
      console.error('SMOKE_INFO ' + JSON.stringify(info))
      const gambar = await jendela.webContents.capturePage()
      const png = gambar.toPNG()
      if (png.length > 1000) fs.writeFileSync(keluar.replace(/\.png$/i, '') + '-gagal.png', png)
    } catch {}
  } finally {
    app.exit(kode)
  }
}

async function ujiReturnUrai(jendela, keluar) {
  let kode = 1
  try {
    const hasil = await jendela.webContents.executeJavaScript(`(async () => {
      const sampai = async (fn, label) => {
        const batas = Date.now() + 20000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await new Promise((r) => setTimeout(r, 100));
        }
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      };
      await sampai(() => document.querySelector('input[aria-label="Kode barang"]'), 'halaman demo');
      const menu = [...document.querySelectorAll('aside nav button')].find((b) =>
        b.innerText.replace(/\\s+/g, ' ').trim().startsWith('Data Return')
      );
      if (!menu) throw new Error('menu Data Return tidak ditemukan');
      menu.click();
      const cari = await sampai(
        () => document.querySelector('input[aria-label="Kiriman untuk return"]'),
        'form Data Return',
      );
      const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      const template = new Map((data.template || []).map((t) => [String(t.id), t]));
      const sudahReturn = new Set((data.return_barang || []).map((r) => String(r.pengiriman_barang_id)));
      const jumlahMili = (value) => {
        const [utuh, pecahan = ''] = String(value).split('.');
        if (/[eE]/.test(String(value)) || /[1-9]/.test(pecahan.slice(3))) return null;
        return Number(utuh) * 1000 + Number((pecahan + '000').slice(0, 3));
      };
      const jumlahParsialTepat = (baris) => {
        const jumlahKirim = Number(baris.jumlah);
        const isiPaket = (baris.paket_snapshot?.paket || []).flatMap((p) => p.items || []);
        if (!Number.isInteger(jumlahKirim) || jumlahKirim < 2 || !isiPaket.length) return 0;
        for (let jumlah = 1; jumlah < jumlahKirim; jumlah++) {
          if (isiPaket.every((item) => {
            const totalMili = jumlahMili(item.jumlah);
            return totalMili !== null && totalMili * jumlah % jumlahKirim === 0;
          })) return jumlah;
        }
        return 0;
      };
      const kiriman = (data.pengiriman_barang || []).find((b) => {
        const t = template.get(String(b.template_id));
        return t?.jenis === 'jadi'
          && String(b.template_id) === 'tpl-1'
          && Number(b.jumlah) > 1
          && b.komposisi_snapshot?.versi === 2
          && b.komposisi_snapshot?.lengkap === true
          && b.paket_snapshot?.lengkap === true
          && (b.paket_snapshot?.paket || []).length > 0
          && jumlahParsialTepat(b) > 0
          && !sudahReturn.has(String(b.id));
      });
      if (!kiriman) throw new Error('tidak ada kiriman demo dengan snapshot lengkap dan belum pernah di-return');
      const jumlahParsial = jumlahParsialTepat(kiriman);
      const nama = String(template.get(String(kiriman.template_id)).nama);
      const daunWajib = [
        ['bahan', 'bhn-bb-01'],
        ['bahan', 'bhn-ct-01'],
        ['bahan', 'bhn-kl-01'],
        ['bahan', 'bhn-kl-02'],
        ['packing', 'pkg-bl-02'],
      ];
      if (daunWajib.some(([jenis, id]) =>
        !kiriman.komposisi_snapshot.items.some((x) => x.jenis === jenis && x.stok_id === id)
      ) || kiriman.komposisi_snapshot.items.some((x) => x.jenis === 'setengah')) {
        throw new Error('snapshot Celengan tidak berisi semua bahan dan packing daun saja');
      }
      const pembeli = String(kiriman.pembeli || '');
      const setNilai = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setNilai.call(cari, pembeli);
      cari.dispatchEvent(new Event('input', { bubbles: true }));
      cari.dispatchEvent(new Event('change', { bubbles: true }));
      const pilihan = await sampai(
        () => [...document.querySelectorAll('button[aria-label^="Pilih kiriman "]')].find((b) =>
          b.innerText.includes(nama) && b.innerText.includes(pembeli)
        ),
        'saran kiriman snapshot lengkap',
      );
      pilihan.click();
      const tujuan = await sampai(
        () => document.querySelector('select[aria-label="Barang return masuk ke"]'),
        'pilihan tujuan return',
      );
      const jumlahInput = () => document.querySelector('input[aria-label="Jumlah barang return"]');
      setNilai.call(jumlahInput(), String(jumlahParsial));
      jumlahInput().dispatchEvent(new Event('input', { bubbles: true }));
      jumlahInput().dispatchEvent(new Event('change', { bubbles: true }));
      const opsiUrai = [...tujuan.options].find((o) => o.value === 'urai');
      if (!opsiUrai || !opsiUrai.textContent.includes('Bahan')) {
        throw new Error('pilihan penguraian bahan tidak muncul untuk kiriman bersnapshot lengkap');
      }
      if (opsiUrai.disabled) throw new Error('opsi Urai tidak aktif untuk retur sebagian dengan snapshot lengkap');
      const opsiSetengah = [...tujuan.options].find((o) => o.value === 'urai_setengah');
      if (!opsiSetengah || !opsiSetengah.textContent.includes('Bahan setengah jadi')) {
        throw new Error('pilihan return ½ jadi tidak muncul untuk kiriman bersnapshot lengkap');
      }
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(tujuan, opsiUrai.value);
      tujuan.dispatchEvent(new Event('change', { bubbles: true }));
      const tabelKomponen = await sampai(
        () => [...document.querySelectorAll('table.tabel')].find((t) =>
          t.textContent.includes('Jumlah total') && t.textContent.includes('Baik')
        ),
        'tabel komponen return',
      );
      const barisKomponen = [...tabelKomponen.querySelectorAll('tbody tr')];
      const jumlahKomponen = kiriman.komposisi_snapshot.items.length;
      if (barisKomponen.length !== jumlahKomponen) {
        throw new Error('jumlah baris komponen ' + barisKomponen.length + ', snapshot ' + jumlahKomponen);
      }
      for (const baris of barisKomponen) {
        const label = baris.querySelector('td')?.innerText || '';
        const input = [...baris.querySelectorAll('input')].map((x) => x.getAttribute('aria-label') || '');
        if (!input.some((x) => x.startsWith('Baik ')) ||
            !input.some((x) => x.startsWith('Rusak ')) ||
            !input.some((x) => x.startsWith('Buang '))) {
          throw new Error('baris komponen tidak menyediakan Baik, Rusak, dan Buang: ' + label);
        }
      }
      const bagianPaket = [...document.querySelectorAll('.kaca-dalam')].find((bagian) =>
        bagian.textContent.includes('Detail Return Kemasan')
      );
      const bagianBarang = [...document.querySelectorAll('.kaca-dalam')].find((bagian) =>
        bagian.textContent.includes('Detail Return Barang')
      );
      if (!bagianBarang) throw new Error('judul Detail Return Barang tidak tampil');
      const barisPaketParsial = [...(bagianPaket?.querySelectorAll('tbody tr') || [])];
      const itemPaket = kiriman.paket_snapshot.paket.flatMap((p) =>
        p.items.map((item) => ({ ...item, nama_paket: p.nama }))
      );
      if (!bagianPaket?.textContent.includes('Jumlah bekal dihitung dari snapshot sesuai jumlah barang yang diretur') ||
          barisPaketParsial.length !== itemPaket.length) {
        throw new Error('retur sebagian tidak menampilkan Detail Return Kemasan dari snapshot');
      }
      for (const [i, item] of itemPaket.entries()) {
        const baris = barisPaketParsial[i];
        const totalMili = jumlahMili(item.jumlah);
        const tersedia = totalMili * jumlahParsial / Number(kiriman.jumlah) / 1000;
        const jumlah = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(tersedia);
        if (!baris.textContent.includes(item.nama_paket) ||
            !baris.textContent.includes(item.nama) ||
            baris.querySelector('td:nth-child(2)')?.textContent.trim() !== jumlah ||
            [...baris.querySelectorAll('input')].length !== 3 ||
            [...baris.querySelectorAll('input')].some((input) => input.disabled)) {
          throw new Error('jumlah bekal parsial tidak mengikuti snapshot yang diprorata atau kolomnya terkunci');
        }
      }
      const barisUjiPaket = barisPaketParsial[0];
      const inputBaikPaket = [...barisUjiPaket.querySelectorAll('input')].find((input) =>
        input.getAttribute('aria-label')?.startsWith('Baik ')
      );
      const jumlahPaketTersedia = Number(itemPaket[0].jumlah) * jumlahParsial / Number(kiriman.jumlah);
      if (!inputBaikPaket || jumlahMili(jumlahPaketTersedia) === null) {
        throw new Error('baris bekal uji tidak dapat dihitung tepat dari snapshot');
      }
      const simpanInput = async (input, value) => {
        const teks = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(value);
        setNilai.call(input, teks);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await sampai(() => input.value === teks, 'nilai klasifikasi tersimpan di form');
      };
      await simpanInput(inputBaikPaket, Math.max(0, jumlahPaketTersedia - 0.001));
      await sampai(
        () => barisUjiPaket.classList.contains('baris-salah') &&
          barisUjiPaket.textContent.includes('Kurang') &&
          document.querySelector('.return-form button[type="submit"]')?.disabled,
        'penolakan alokasi bekal yang kurang dari snapshot',
      ).catch(() => {
        const tombolSimpan = document.querySelector('.return-form button[type="submit"]');
        throw new Error('status alokasi kurang: ' + JSON.stringify({
          className: barisUjiPaket.className,
          text: barisUjiPaket.textContent,
          disabled: tombolSimpan?.disabled,
          value: inputBaikPaket.value,
          jumlahPaketTersedia,
        }));
      });
      await simpanInput(inputBaikPaket, jumlahPaketTersedia);
      await sampai(
        () => !barisUjiPaket.classList.contains('baris-salah') &&
          !document.querySelector('.return-form button[type="submit"]')?.disabled,
        'alokasi bekal lengkap sesuai snapshot',
      );
      await simpanInput(inputBaikPaket, jumlahPaketTersedia + 0.001);
      await sampai(
        () => barisUjiPaket.classList.contains('baris-salah') &&
          document.querySelector('.return-form button[type="submit"]')?.disabled,
        'penolakan alokasi bekal yang melebihi snapshot',
      );
      await simpanInput(inputBaikPaket, jumlahPaketTersedia);
      await sampai(
        () => !barisUjiPaket.classList.contains('baris-salah') &&
          !document.querySelector('.return-form button[type="submit"]')?.disabled,
        'alokasi bekal sesuai snapshot',
      );

      const jumlahUjiKomponen = jumlahParsial;
      const komponenLima = kiriman.komposisi_snapshot.items.find(
        (item) => Math.round(Number(item.jumlah_per_barang) * jumlahUjiKomponen * 1000) / 1000 >= 3
      );
      if (!komponenLima) throw new Error('fixture smoke tidak memiliki komponen untuk uji batas jumlah');
      const cariBarisKomponenLima = () => [...document.querySelectorAll('table.return-komposisi tbody tr')].find(
        (baris) => baris.querySelector('td')?.textContent.includes(komponenLima.nama)
      );
      const ubahIsian = async (label, nilai) => {
        const namaAria = label + ' ' + komponenLima.nama;
        const inputCari = () => [...(cariBarisKomponenLima()?.querySelectorAll('input') || [])].find(
          (x) => x.getAttribute('aria-label') === namaAria
        );
        const input = inputCari();
        if (!input) throw new Error('kolom ' + label + ' tidak ditemukan untuk ' + komponenLima.nama);
        setNilai.call(input, String(nilai));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await sampai(() => inputCari()?.value === String(nilai), 'nilai ' + label + ' tersimpan di form');
      };
      await sampai(
        () => cariBarisKomponenLima()?.querySelector('td:nth-child(2)')?.textContent.trim() ===
          new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
            .format(Math.round(Number(komponenLima.jumlah_per_barang) * jumlahUjiKomponen * 1000) / 1000),
        'baris komponen parsial',
      );
      const totalKomponen = Math.round(Number(komponenLima.jumlah_per_barang) * jumlahUjiKomponen * 1000) / 1000;
      await ubahIsian('Baik', totalKomponen - 1);
      await sampai(() => {
        const baris = cariBarisKomponenLima();
        const simpan = document.querySelector('.return-form button[type="submit"]');
        return baris?.classList.contains('baris-salah') &&
          baris.textContent.includes('Kurang 1') &&
          simpan?.disabled;
      }, 'penolakan pembagian komponen yang kurang dari total');
      await ubahIsian('Baik', totalKomponen);
      await ubahIsian('Rusak', 0);
      await ubahIsian('Buang', 0);
      await ubahIsian('Baik', totalKomponen - 2);
      await ubahIsian('Rusak', 2);
      await ubahIsian('Buang', 1);
      await sampai(() => {
        const baris = cariBarisKomponenLima();
        const simpan = document.querySelector('.return-form button[type="submit"]');
        return baris?.classList.contains('baris-salah') &&
          baris.textContent.includes('Lebih 1') &&
          simpan?.disabled;
      }, 'penolakan pembagian komponen yang melebihi total');
      await ubahIsian('Baik', totalKomponen);
      await ubahIsian('Rusak', 0);
      await ubahIsian('Buang', 0);
      const paket = kiriman.paket_snapshot.paket;
      const jumlahBekal = itemPaket.length;
      for (const p of paket) {
        if (!bagianPaket.textContent.includes(p.nama)) throw new Error('nama template paket tidak tampil: ' + p.nama);
      }
      return {
        produk: nama,
        pembeli,
        idKiriman: kiriman.id,
        jumlahKirim: kiriman.jumlah,
        jumlahReturnAwal: jumlahParsial,
        jumlahReturnDisimpan: jumlahParsial,
        jumlahBarisKomponen: barisKomponen.length,
        jumlahBarisBekal: barisPaketParsial.length,
        pembagianBerlebihDitolak: true,
        kolomKomponen: [...tabelKomponen.querySelectorAll('thead th')].map((x) => x.innerText.trim()),
        templatePaket: paket.map((p) => p.nama),
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_RETURN_URAI ' + JSON.stringify(hasil))
    if (hasil?.ok === false) throw new Error(hasil.pesan)
    if (hasil.kolomKomponen.join('|') !== 'Komponen|Jumlah total|Baik|Rusak|Buang') {
      throw new Error('kolom komponen salah: ' + hasil.kolomKomponen.join(' | '))
    }
    const debuggerReturn = jendela.webContents.debugger
    let returnMobile
    debuggerReturn.attach('1.1')
    try {
      await debuggerReturn.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await new Promise((resolve) => setTimeout(resolve, 700))
      returnMobile = await jendela.webContents.executeJavaScript(`(() => {
        const tabel = document.querySelector('.return-komposisi');
        const gulir = tabel && tabel.closest('.tabel-gulir');
        const baik = document.querySelector('[aria-label^="Baik "]');
        const tombol = [...document.querySelectorAll('.return-form .tombol')].map((b) => b.getBoundingClientRect().height);
        return {
          bocor: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          lebar: window.innerWidth,
          tabelBisaGulir: !!gulir && gulir.scrollWidth > gulir.clientWidth,
          tinggiIsian: baik ? Math.round(baik.getBoundingClientRect().height) : 0,
          tombolTerpendek: tombol.length ? Math.round(Math.min(...tombol)) : 0,
        };
      })()`)
    } finally {
      await debuggerReturn.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {})
      debuggerReturn.detach()
    }
    console.log('SMOKE_DEMO_RETURN_URAI_MOBILE ' + JSON.stringify(returnMobile))
    if (returnMobile.bocor || returnMobile.lebar !== 390 || !returnMobile.tabelBisaGulir)
      throw new Error('tabel Return Urai meluber pada layar sempit: ' + JSON.stringify(returnMobile))
    if (returnMobile.tinggiIsian < 44 || returnMobile.tombolTerpendek < 44)
      throw new Error('target sentuh Return Urai kurang dari 44px: ' + JSON.stringify(returnMobile))
    const simpanUrai = await jendela.webContents.executeJavaScript(`(async () => {
      const tombol = document.querySelector('.return-form button[type="submit"]');
      if (!tombol || tombol.disabled) throw new Error('tombol Simpan return tidak aktif');
      tombol.click();
      for (let i = 0; i < 120; i++) {
        const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        const catatan = (data.return_barang || []).find((r) =>
          String(r.pengiriman_barang_id) === ${JSON.stringify(String(hasil.idKiriman))} && r.hasil_tipe === 'urai'
        );
        if (catatan) {
          const jumlahBekalTercatat = (data.return_packing_bagian || []).filter((r) =>
            String(r.return_id) === String(catatan.id) && r.paket_id != null
          ).length;
          const jumlahDaunTercatat =
            (data.return_bagian || []).filter((r) => String(r.return_id) === String(catatan.id)).length +
            (data.return_packing_bagian || []).filter((r) =>
              String(r.return_id) === String(catatan.id) && r.paket_id == null
            ).length;
          return { tersimpan: true, jumlahBekalTercatat, jumlahDaunTercatat, jumlah: Number(catatan.jumlah) };
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('return urai atau rincian bekal tidak tersimpan');
    })()`)
    console.log('SMOKE_DEMO_RETURN_URAI_SIMPAN ' + JSON.stringify(simpanUrai))
    if (!simpanUrai.tersimpan ||
        simpanUrai.jumlahBekalTercatat !== hasil.jumlahBarisBekal ||
        simpanUrai.jumlahDaunTercatat !== hasil.jumlahBarisKomponen ||
        simpanUrai.jumlah !== hasil.jumlahReturnDisimpan)
      throw new Error('return urai tidak menyimpan seluruh daun produk dan bekal: ' + JSON.stringify(simpanUrai))

    // Fase 2: pilihan "Bahan setengah jadi" dipakai sampai tersimpan, bukan cuma dipastikan ada.
    // Jumlah komponen dibagi Baik dan Rusak, lalu stok ½ jadi serta stok bahan dibaca lagi dari
    // layar setelah simpan. Kiriman yang dipakai bukan yang barusan diurai, supaya dua jalur ini
    // tidak saling menutupi.
    const setengah = await jendela.webContents.executeJavaScript(`(async () => {
      const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
      const sampai = async (fn, label) => {
        const batas = Date.now() + 20000;
        while (Date.now() < batas) {
          const hasil = fn();
          if (hasil) return hasil;
          await tunggu(100);
        }
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      };
      const cariMenu = (awalan) => [...document.querySelectorAll('aside nav button')]
        .find((b) => b.textContent.trim().startsWith(awalan));
      const data = () => JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
      const bulat3 = (n) => Math.round(n * 1000) / 1000;
      const bacaAngka = (teks) => Number(String(teks || '').trim().split('.').join('').replace(',', '.'));
      const setNilai = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      // Koma, bukan titik: kotak angka membaca titik di depan tiga digit sebagai pemisah ribuan,
      // jadi "0.075" akan terbaca 75 oleh halaman.
      const isi = async (input, nilai) => {
        const teks = String(nilai).split('.').join(',');
        setNilai.call(input, teks);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await sampai(() => input.value === teks, 'isian ' + teks + ' tersimpan di form');
      };
      const jumlahMili = (nilai) => {
        const teks = String(nilai);
        const bagian = teks.split('.');
        const pecahan = bagian[1] || '';
        if (teks.toUpperCase().includes('E') || Number(pecahan.slice(3)) > 0) return null;
        return Number(bagian[0]) * 1000 + Number((pecahan + '000').slice(0, 3));
      };
      const jumlahParsialTepat = (baris) => {
        const jumlahKirim = Number(baris.jumlah);
        const isiPaket = (baris.paket_snapshot?.paket || []).flatMap((p) => p.items || []);
        if (!Number.isInteger(jumlahKirim) || jumlahKirim < 2 || !isiPaket.length) return 0;
        for (let jumlah = 1; jumlah < jumlahKirim; jumlah++) {
          if (isiPaket.every((item) => {
            const totalMili = jumlahMili(item.jumlah);
            return totalMili !== null && totalMili * jumlah % jumlahKirim === 0;
          })) return jumlah;
        }
        return 0;
      };
      // Stok ½ jadi dibaca dari tab Stok barang, angka yang sama dengan yang dilihat operator.
      const bacaStok = async (wajib) => {
        const tombol = cariMenu('Produksi');
        if (!tombol) throw new Error('menu Produksi tidak ditemukan');
        tombol.click();
        const tab = await sampai(
          () => [...document.querySelectorAll('[aria-label="Bagian produksi"] button')]
            .find((b) => b.textContent.includes('Stok barang')),
          'tab Stok barang',
        );
        tab.click();
        return sampai(() => {
          const tabel = [...document.querySelectorAll('table.tabel')].find((t) =>
            t.closest('.kaca-dalam') && t.closest('.kaca-dalam').textContent.includes('Stok hasil produksi')
          );
          if (!tabel) return false;
          const peta = new Map();
          for (const baris of tabel.querySelectorAll('tbody tr')) {
            const sel = baris.querySelector('td:nth-child(2) span');
            const nama = sel && sel.firstChild ? String(sel.firstChild.nodeValue).trim() : '';
            const stok = baris.querySelector('td:nth-child(5) p');
            if (!nama || !stok) continue;
            peta.set(nama, bacaAngka(stok.textContent));
          }
          return wajib.every((n) => peta.has(n)) ? peta : false;
        }, 'stok ' + wajib.join(', '));
      };

      const sebelum = data();
      const template = new Map((sebelum.template || []).map((t) => [String(t.id), t]));
      const bahanAwal = new Map((sebelum.bahan || []).map((b) => [String(b.id), Number(b.kuantitas)]));
      const sudahReturn = new Set((sebelum.return_barang || []).map((r) => String(r.pengiriman_barang_id)));
      const kandidat = (sebelum.pengiriman_barang || []).filter((b) => {
        const t = template.get(String(b.template_id));
        const snap = b.komposisi_setengah_snapshot;
        return t && t.jenis === 'jadi'
          && snap && snap.versi === 1 && snap.lengkap === true
          && Array.isArray(snap.items) && snap.items.length > 0
          && snap.items.every((i) => i.jenis === 'setengah' && Number(i.jumlah_per_barang) > 0 && Number(i.harga) > 0)
          && b.paket_snapshot && b.paket_snapshot.lengkap === true
          && (b.paket_snapshot.paket || []).length > 0
          && !sudahReturn.has(String(b.id));
      });
      if (!kandidat.length) {
        throw new Error('tidak ada kiriman demo dengan snapshot ½ jadi lengkap dan belum pernah di-return');
      }
      const bedaKiriman = kandidat.filter((b) => String(b.id) !== ${JSON.stringify(String(hasil.idKiriman))});
      const calon = (bedaKiriman.length ? bedaKiriman : kandidat)[0];
      const namaProduk = String(template.get(String(calon.template_id)).nama);
      const pembeli = String(calon.pembeli || '');
      const stokAwal = await bacaStok(
        calon.komposisi_setengah_snapshot.items.map((i) => String(i.nama)),
      );
      const sisa = Number(calon.jumlah) - (sebelum.return_barang || [])
        .filter((r) => String(r.pengiriman_barang_id) === String(calon.id))
        .reduce((total, r) => total + Number(r.jumlah || 0), 0);
      const parsial = jumlahParsialTepat(calon);
      const jumlah = parsial > 0 ? parsial : sisa;
      if (!(jumlah > 0)) throw new Error('sisa kiriman ½ jadi kosong: ' + String(calon.id));

      const menuReturn = cariMenu('Data Return');
      if (!menuReturn) throw new Error('menu Data Return tidak ditemukan');
      menuReturn.click();
      const cari = await sampai(
        () => document.querySelector('input[aria-label="Kiriman untuk return"]'),
        'form Data Return',
      );
      const teksCari = pembeli || namaProduk;
      setNilai.call(cari, teksCari);
      cari.dispatchEvent(new Event('input', { bubbles: true }));
      cari.dispatchEvent(new Event('change', { bubbles: true }));
      const saran = await sampai(
        () => [...document.querySelectorAll('button[aria-label^="Pilih kiriman "]')].find((b) =>
          b.innerText.includes(namaProduk) && b.innerText.includes(teksCari)
        ),
        'saran kiriman ½ jadi',
      );
      saran.click();
      const tujuan = await sampai(
        () => document.querySelector('select[aria-label="Barang return masuk ke"]'),
        'pilihan tujuan return',
      );
      const jumlahInput = () => document.querySelector('input[aria-label="Jumlah barang return"]');
      await sampai(() => jumlahInput() && jumlahInput().value, 'jumlah return terisi dari sisa kiriman');
      await isi(jumlahInput(), jumlah);
      const opsi = [...tujuan.options].find((o) => o.value === 'urai_setengah');
      if (!opsi || !opsi.textContent.includes('Bahan setengah jadi')) {
        throw new Error('pilihan "Bahan setengah jadi" tidak muncul untuk kiriman bersnapshot lengkap');
      }
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(tujuan, opsi.value);
      tujuan.dispatchEvent(new Event('change', { bubbles: true }));
      await sampai(
        () => [...document.querySelectorAll('.kaca-dalam')].find((k) =>
          k.textContent.includes('bahan di dalam komponen itu tidak diurai lagi')
        ),
        'keterangan return ½ jadi',
      );
      const tabel = await sampai(
        () => document.querySelector('table.return-komposisi'),
        'tabel komponen ½ jadi',
      );
      const barisKomponen = [...tabel.querySelectorAll('tbody tr')];
      const items = calon.komposisi_setengah_snapshot.items;
      if (barisKomponen.length !== items.length) {
        throw new Error('baris komponen ½ jadi ' + barisKomponen.length + ', snapshot ' + items.length);
      }
      for (const baris of barisKomponen) {
        if (!baris.textContent.includes('Komponen ½ jadi')) {
          throw new Error('baris ½ jadi tidak berlabel komponen: ' + baris.textContent.slice(0, 60));
        }
      }
      const rencana = items.map((item) => ({
        item,
        total: bulat3(Number(item.jumlah_per_barang) * jumlah),
      }));
      for (const r of rencana) r.baik = r.total;
      for (const r of rencana) r.rusak = 0;
      const pecah = rencana.find((r) => r.total >= 2);
      if (!pecah) throw new Error('komponen ½ jadi tidak bisa dibagi Baik dan Rusak: ' + rencana.map((r) => r.total).join(', '));
      pecah.baik = bulat3(pecah.total - 1);
      pecah.rusak = 1;
      for (const r of rencana) {
        const baris = barisKomponen.find((b) =>
          b.querySelector('td p') && b.querySelector('td p').textContent.trim() === String(r.item.nama)
        );
        if (!baris) throw new Error('baris komponen "' + r.item.nama + '" tidak ditemukan');
        const inputs = [...baris.querySelectorAll('input')];
        if (inputs.length !== 3) throw new Error('baris komponen tidak punya tiga kolom: ' + r.item.nama);
        await isi(inputs[0], r.baik);
        await isi(inputs[1], r.rusak);
        await isi(inputs[2], 0);
      }
      const kemasan = await sampai(
        () => [...document.querySelectorAll('.kaca-dalam')].find((k) => k.textContent.includes('Detail Return Kemasan')),
        'Detail Return Kemasan',
      );
      const barisKemasan = [...(kemasan.querySelectorAll('tbody tr') || [])];
      for (const baris of barisKemasan) {
        const tersedia = bacaAngka(baris.querySelector('td:nth-child(2)')?.textContent);
        const inputs = [...baris.querySelectorAll('input')];
        if (!Number.isFinite(tersedia) || inputs.length !== 3) {
          throw new Error('baris bekal ½ jadi tidak terbaca: ' + baris.textContent.slice(0, 60));
        }
        await isi(inputs[0], tersedia);
        await isi(inputs[1], 0);
        await isi(inputs[2], 0);
      }
      const tombolSimpan = await sampai(() => {
        const tombol = document.querySelector('.return-form button[type="submit"]');
        return tombol && !tombol.disabled ? tombol : false;
      }, 'tombol Simpan return ½ jadi aktif').catch(() => {
        const ringkas = (tabelUji) => [...(tabelUji ? tabelUji.querySelectorAll('tbody tr') : [])].map((b) => ({
          teks: b.textContent.slice(0, 120),
          kelas: b.className,
          nilai: [...b.querySelectorAll('input')].map((i) => i.value),
          salah: [...b.querySelectorAll('input')].map((i) => i.getAttribute('aria-invalid')),
        }));
        const tombol = document.querySelector('.return-form button[type="submit"]');
        throw new Error('tombol Simpan return ½ jadi tetap mati: ' + JSON.stringify({
          jumlah: jumlahInput() ? jumlahInput().value : null,
          mode: tujuan.value,
          komponen: ringkas(tabel),
          bekal: ringkas(kemasan.querySelector('table')),
          pesan: document.querySelector('.pesan') ? document.querySelector('.pesan').textContent : '',
          disabled: tombol ? tombol.disabled : null,
        }));
      });
      tombolSimpan.click();
      const catatan = await sampai(
        () => (data().return_barang || []).find((r) =>
          String(r.pengiriman_barang_id) === String(calon.id) && r.hasil_tipe === 'urai'
        ),
        'return ½ jadi tersimpan',
      );

      const sesudah = data();
      const rinci = (sesudah.return_urai_bagian || [])
        .filter((r) => String(r.return_id) === String(catatan.id));
      const harapan = [];
      for (const r of rencana) {
        if (r.baik > 0) harapan.push({ nama: String(r.item.nama), tindakan: 'stok', jumlah: r.baik });
        if (r.rusak > 0) harapan.push({ nama: String(r.item.nama), tindakan: 'perbaiki', jumlah: r.rusak });
      }
      if (rinci.length !== harapan.length) {
        throw new Error('rincian ½ jadi ' + rinci.length + ' baris, harapan ' + harapan.length);
      }
      for (const h of harapan) {
        const cocok = rinci.find((r) => String(r.template_nama) === h.nama && r.tindakan === h.tindakan);
        const hargaAsal = Number(rencana.find((r) => String(r.item.nama) === h.nama).item.harga);
        if (!cocok || Number(cocok.jumlah) !== h.jumlah || Number(cocok.harga) !== hargaAsal ||
            !String(cocok.template_jenis || '').startsWith('setengah')) {
          throw new Error('rincian ½ jadi tidak sesuai snapshot: ' + JSON.stringify({ h, hargaAsal, cocok }));
        }
      }
      const bahanSesudah = new Map((sesudah.bahan || []).map((b) => [String(b.id), Number(b.kuantitas)]));
      const bergerak = [...bahanAwal].filter(([id, n]) => bahanSesudah.get(id) !== n).map(([id]) => id);
      if (bergerak.length) throw new Error('stok bahan ikut bergerak: ' + bergerak.join(', '));

      const stokAkhir = await bacaStok(rencana.map((r) => String(r.item.nama)));
      const komponen = rencana.map((r) => {
        const nama = String(r.item.nama);
        const awal = stokAwal.get(nama);
        const akhir = stokAkhir.get(nama);
        return { nama, total: r.total, baik: r.baik, rusak: r.rusak, awal, akhir, tambah: bulat3(akhir - awal) };
      });
      return {
        ok: true,
        produk: namaProduk,
        pembeli,
        idKiriman: String(calon.id),
        jumlahKirim: Number(calon.jumlah),
        jumlah,
        jumlahParsial: parsial > 0,
        pakaiKirimanSama: bedaKiriman.length === 0,
        komponen,
        barisRinci: rinci.length,
        barisBekal: barisKemasan.length,
        bahanTetap: true,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_RETURN_SETENGAH ' + JSON.stringify(setengah))
    if (!setengah?.ok) throw new Error('return ½ jadi tidak terverifikasi: ' + JSON.stringify(setengah))
    if (setengah.pakaiKirimanSama) throw new Error('uji ½ jadi memakai kiriman yang sama dengan uji urai')
    if (!(setengah.jumlah > 0) || setengah.jumlah > setengah.jumlahKirim)
      throw new Error('jumlah return ½ jadi di luar sisa kiriman: ' + JSON.stringify(setengah))
    if (!setengah.komponen.some((k) => k.rusak > 0))
      throw new Error('pembagian ½ jadi tidak menguji Baik dan Rusak sekaligus: ' + JSON.stringify(setengah))
    for (const k of setengah.komponen) {
      if (Math.abs(k.tambah - k.baik) > 0.0005)
        throw new Error('stok ½ jadi "' + k.nama + '" tidak bertambah sebesar bagian Baik: ' + JSON.stringify(k))
    }
    if (!setengah.bahanTetap) throw new Error('stok bahan ikut bergerak padahal return berhenti di ½ jadi')
    console.log('SMOKE_DEMO_RETURN_SETENGAH_OK ' +
      setengah.komponen.map((k) => k.nama + ' ' + k.awal + '->' + k.akhir).join(', '))
    const gambar = await jendela.webContents.capturePage()
    const png = gambar.toPNG()
    if (png.length > 1000) fs.writeFileSync(keluar, png)
    console.log('SMOKE_DEMO_RETURN_URAI_OK ' + keluar)
    kode = 0
  } catch (e) {
    console.error('SMOKE_RETURN_URAI_GAGAL ' + String(e?.message ?? e))
    try {
      const info = await jendela.webContents.executeJavaScript(`(() => ({
        teks: document.body ? document.body.innerText.slice(0, 500) : '',
        menu: document.querySelectorAll('aside nav button').length,
        kunci: Object.keys(localStorage),
      }))()`)
      console.error('SMOKE_RETURN_URAI_INFO ' + JSON.stringify(info))
      const gambar = await jendela.webContents.capturePage()
      const png = gambar.toPNG()
      if (png.length > 1000) fs.writeFileSync(keluar, png)
    } catch {}
  } finally {
    app.exit(kode)
  }
}

async function ujiCobaDemoLatihan(jendela, keluar) {
  let kode = 1
  try {
    const halamanAwal = await sampaiNilai(
      () => jendela.webContents.executeJavaScript(`(() => {
        const masuk = !!document.querySelector('input[name="email"]');
        const demo = /mode demo/i.test(document.body.innerText) &&
          (document.querySelector('.judul-halaman') || {}).textContent === 'Daftar Bahan';
        return masuk || demo ? { masuk, demo } : null;
      })()`),
      { batas: 20000 },
    )
    if (!halamanAwal) throw new Error('halaman awal tidak siap')

    if (halamanAwal.masuk) {
      const dipilih = await jendela.webContents.executeJavaScript(`(() => {
        const tombol = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Coba demo'));
        if (!tombol) return false;
        tombol.click();
        return true;
      })()`)
      if (!dipilih) throw new Error('tombol Coba demo tidak ditemukan')
    } else if (!halamanAwal.demo) {
      throw new Error('profil lama tidak membuka halaman Demo yang dikenal')
    }

    const awal = await sampaiNilai(
      () => jendela.webContents.executeJavaScript(`(() => {
        const teks = document.body.innerText;
        if (!/mode demo/i.test(teks) || !teks.includes('Resin Epoxy Set 1 kg')) return false;
        const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        return {
          masuk: !!document.querySelector('input[name="email"]'),
          judul: (document.querySelector('.judul-halaman') || {}).textContent || '',
          menu: [...document.querySelectorAll('aside nav button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim()),
          mode: localStorage.getItem('namu-mode-demo'),
          profil: teks.includes('Sari Wulandari'),
          counts: {
            bahan: data.bahan?.length || 0,
            template: data.template?.length || 0,
            produksi: data.produksi?.length || 0,
            pengiriman: data.pengiriman?.length || 0,
            return: data.return_barang?.length || 0,
            biaya: data.biaya_operasional?.length || 0,
            jenisBiaya: [...new Set((data.biaya_operasional || []).map((b) => b.jenis))].length,
            absensi: data.absensi_karyawan?.length || 0,
          },
          sesiAsli: Object.keys(localStorage).filter((k) => k.endsWith('-auth-token')),
          asing: performance.getEntriesByType('resource').map((r) => r.name)
            .filter((n) => new URL(n, location.href).origin !== location.origin
              && /supabase|googleapis|accounts\\.google/i.test(n)),
        };
      })()`),
      { batas: 30000 },
    )
    if (!awal) throw new Error('data contoh tidak muncul setelah tombol Coba demo dipilih')
    catatUji('SMOKE_COBA_DEMO_LATIHAN_AWAL ' + JSON.stringify(awal))
    if (awal.masuk || awal.judul !== 'Daftar Bahan') throw new Error('demo tidak membuka Daftar Bahan')
    if (!awal.profil || awal.mode !== 'demo') throw new Error('profil atau pilihan demo tidak tersimpan')
    if (awal.menu.length !== 12) throw new Error('menu demo belum lengkap: ' + JSON.stringify(awal.menu))
    if (
      awal.counts.bahan !== 18 ||
      awal.counts.template !== 21 ||
      awal.counts.produksi !== 31 ||
      awal.counts.pengiriman !== 4 ||
      awal.counts.return !== 4 ||
      awal.counts.biaya < 15 ||
      awal.counts.jenisBiaya !== 14 ||
      awal.counts.absensi < 40
    ) {
      throw new Error('jumlah data contoh tidak sesuai: ' + JSON.stringify(awal.counts))
    }
    if (awal.sesiAsli.length) throw new Error('sesi akun asli ikut tersimpan')
    if (awal.asing.length) throw new Error('mode demo menghubungi jaringan: ' + awal.asing.join(', '))

    const halaman = await jendela.webContents.executeJavaScript(`(async () => {
      const tunggu = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const daftar = [
        ['Daftar Bahan', 'Daftar Bahan', 'Resin Epoxy Set 1 kg', true],
        ['Produksi', 'Produksi', 'Celengan Kaleng', true],
        ['Data Pengiriman', 'Data Pengiriman', 'Toko Barokah', true],
        ['Data Return', 'Data Return', 'Celengan Kaleng', true],
        ['Laporan Omset', 'Laporan Omset', 'Rp', true],
        ['Absensi Karyawan', 'Absensi Karyawan', 'Sari Wulandari', false],
        ['Biaya Operasional', 'Biaya Operasional', 'Tagihan Wi-Fi gudang', true],
        ['Laporan Pembelian', 'Laporan Pembelian', 'Seragam sekolah putih', true],
        ['Laporan Gabungan', 'Laporan Gabungan', 'Celengan Kaleng', true],
        ['Pengeluaran Packing', 'Pengeluaran Packing', 'Packing ulang pesanan batal', true],
        ['Data Rejeck Bahan', 'Data Rejeck Bahan', 'Kena noda minyak', true],
        ['Tutorial', 'Tutorial', 'Poin 1', false],
      ];
      const hasil = [];
      for (const [menu, judul, contoh, perluBaris] of daftar) {
        const tombol = [...document.querySelectorAll('aside nav button')].find((b) =>
          b.innerText.replace(/\\s+/g, ' ').trim().startsWith(menu)
        );
        if (!tombol) {
          hasil.push({ menu, gagal: 'menu tidak ditemukan' });
          continue;
        }
        tombol.click();
        await tunggu(700);
        const isi = document.querySelector('main.isi');
        const teks = isi?.innerText || '';
        hasil.push({
          menu,
          judul: (isi?.querySelector('.judul-halaman') || {}).textContent || '',
          contoh: teks.includes(contoh),
          baris: isi?.querySelectorAll('table tbody tr').length || 0,
          perluBaris,
        });
      }
      return hasil;
    })()`)
    catatUji('SMOKE_COBA_DEMO_LATIHAN_MENU ' + JSON.stringify(halaman))
    for (const h of halaman) {
      if (h.gagal || h.judul !== h.menu || (!h.contoh && !h.perluBaris) || (h.perluBaris && h.baris < 1)) {
        throw new Error('menu demo tidak menampilkan data yang bisa dipakai: ' + JSON.stringify(h))
      }
    }

    const interaksiAbsensi = await jendela.webContents.executeJavaScript(`(async () => {
      const tunggu = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const menu = [...document.querySelectorAll('aside nav button')].find((b) =>
        b.innerText.replace(/\\s+/g, ' ').trim().startsWith('Absensi Karyawan')
      );
      if (!menu) return { gagal: 'menu tidak ditemukan' };
      menu.click();
      await tunggu(700);
      const tombolMode = (mode) => [...document.querySelectorAll('[aria-label="Jenis absensi"] button')]
        .find((b) => b.innerText.replace(/\\s+/g, ' ').trim().startsWith(mode));
      const tombolMasuk = tombolMode('Masuk Kerja');
      const tombolTidakMasuk = tombolMode('Tidak Masuk');
      const cari = [...document.querySelectorAll('label')]
        .find((l) => l.querySelector('.label')?.innerText.trim() === 'Cari karyawan yang masuk')
        ?.querySelector('input');
      if (!tombolMasuk || !tombolTidakMasuk || !cari) return { gagal: 'kontrol absensi baru tidak tampil' };
      const card = () => [...document.querySelectorAll('.kaca-dalam.grid')];
      const kartuHadir = card().find((k) => k.querySelector('button[aria-label^="Hapus "]'));
      let nama = kartuHadir?.querySelector('p')?.innerText.trim();
      if (kartuHadir) {
        kartuHadir.querySelector('button[aria-label^="Hapus "]').click();
      } else {
        tombolTidakMasuk.click();
        await tunggu(80);
        const kartuTidakMasuk = card().find((k) =>
          [...k.querySelectorAll('label .label')].some((l) => l.innerText.trim() === 'Status tidak masuk')
        );
        nama = kartuTidakMasuk?.querySelector('p')?.innerText.trim();
        tombolMasuk.click();
      }
      if (!nama) return { gagal: 'tidak ada karyawan Bulanan untuk diuji' };
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const cariNama = (teks) => {
        setter.call(cari, teks);
        cari.dispatchEvent(new Event('input', { bubbles: true }));
      };
      cariNama(nama.slice(0, 1));
      await tunggu(80);
      const minimumDuaHuruf = !document.querySelector('[role="option"]');
      cariNama(nama);
      await tunggu(80);
      const hasilTersedia = [...document.querySelectorAll('[role="option"]')]
        .some((opsi) => opsi.innerText.trim() === nama);
      cari.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await tunggu(80);
      const dipilih = card().some((k) => k.querySelector('p')?.innerText.trim() === nama);
      cariNama(nama);
      await tunggu(80);
      const disembunyikan = !document.querySelector('[role="option"]');
      await tunggu(80);
      return { minimumDuaHuruf, hasilTersedia, dipilih, disembunyikan, nama };
    })()`)
    catatUji('SMOKE_COBA_DEMO_LATIHAN_ABSENSI ' + JSON.stringify(interaksiAbsensi))
    if (
      interaksiAbsensi.gagal ||
      !interaksiAbsensi.minimumDuaHuruf ||
      !interaksiAbsensi.hasilTersedia ||
      !interaksiAbsensi.dipilih ||
      !interaksiAbsensi.disembunyikan
    ) {
      throw new Error('pencarian absensi kolektif tidak berfungsi: ' + JSON.stringify(interaksiAbsensi))
    }

    const ukuranUji = [
      { width: 1366, height: 768 },
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ]
    const debuggerTampilan = jendela.webContents.debugger
    debuggerTampilan.attach('1.1')
    try {
      for (const ukuran of ukuranUji) {
        await debuggerTampilan.sendCommand('Emulation.setDeviceMetricsOverride', {
          ...ukuran,
          deviceScaleFactor: 1,
          mobile: false,
        })
        await tunggu(120)
        const hasilUkuran = []
        for (const h of halaman) {
          const namaMenu = h.menu
          const hasil = await jendela.webContents.executeJavaScript(`(async () => {
            const tombol = [...document.querySelectorAll('aside nav button')].find((b) =>
              b.innerText.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(namaMenu)})
            );
            if (!tombol) return { menu: ${JSON.stringify(namaMenu)}, gagal: 'menu tidak ditemukan' };
            tombol.click();
            await new Promise((resolve) => setTimeout(resolve, 80));
            const root = document.documentElement;
            const shell = document.querySelector('.app-shell')?.getBoundingClientRect();
            const main = document.querySelector('main.isi')?.getBoundingClientRect();
            return {
              menu: ${JSON.stringify(namaMenu)},
              lebarLayar: innerWidth,
              lebarDokumen: root.scrollWidth,
              shellKanan: shell ? shell.right : null,
              mainKanan: main ? main.right : null,
            };
          })()`)
          hasilUkuran.push(hasil)
        }
        const gagalUkuran = hasilUkuran.find(
          (hasil) =>
            hasil.gagal ||
            hasil.shellKanan === null ||
            hasil.mainKanan === null ||
            hasil.lebarDokumen > ukuran.width + 1 ||
            hasil.shellKanan > ukuran.width + 1 ||
            hasil.mainKanan > ukuran.width + 1,
        )
        if (gagalUkuran) {
          throw new Error(
            `layout overflow pada ${ukuran.width}x${ukuran.height}: ` + JSON.stringify(gagalUkuran),
          )
        }
        catatUji(`SMOKE_VIEWPORT ${ukuran.width}x${ukuran.height} ` + JSON.stringify(hasilUkuran))
      }
    } finally {
      await debuggerTampilan.sendCommand('Emulation.clearDeviceMetricsOverride')
      debuggerTampilan.detach()
    }

    const muatTahan = new Promise((resolve) => jendela.webContents.once('did-finish-load', resolve))
    await jendela.webContents.reload()
    await Promise.race([muatTahan, tunggu(20000)])
    const tahan = await sampaiNilai(
      () => jendela.webContents.executeJavaScript(`(() => {
        if (!/mode demo/i.test(document.body.innerText)) return false;
        const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
        return {
          mode: localStorage.getItem('namu-mode-demo'),
          bahan: data.bahan?.length || 0,
          template: data.template?.length || 0,
          return: data.return_barang?.length || 0,
          biaya: data.biaya_operasional?.length || 0,
          absensi: data.absensi_karyawan?.length || 0,
          biayaUji: data.biaya_operasional?.some((b) => b.keterangan === 'UJI PERSISTENSI 0.4.5') || false,
        };
      })()`),
      { batas: 20000 },
    )
      const modePersistensi = process.env.NAMI_SMOKE_UJI_PERSISTENSI || 'buat'
      if (modePersistensi === 'cek' && !tahan?.biayaUji) {
        throw new Error('catatan biaya Demo lama hilang setelah pemasangan versi baru: ' + JSON.stringify(tahan))
      }
      if (!tahan?.biayaUji && modePersistensi !== 'cek') {
        const pindahBiaya = await jendela.webContents.executeJavaScript(`(() => {
          const tombol = [...document.querySelectorAll('aside nav button')].find((b) =>
            b.innerText.replace(/\\s+/g, ' ').trim().startsWith('Biaya Operasional')
          );
          if (!tombol) return false;
          tombol.click();
          return true;
        })()`)
        if (!pindahBiaya) throw new Error('menu Biaya Operasional tidak ditemukan untuk input uji')
        const formSiap = await sampaiNilai(
          () => jendela.webContents.executeJavaScript(
            `!![...document.querySelectorAll('form')].find((f) => f.innerText.includes('Catat biaya operasional'))`,
          ),
          { batas: 15000 },
        )
        if (!formSiap) throw new Error('form biaya operasional tidak siap untuk input uji')
        const disimpan = await jendela.webContents.executeJavaScript(`(() => {
          const isi = (elemen, nilai) => {
            const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(elemen), 'value')?.set;
            if (!setter) return false;
            setter.call(elemen, nilai);
            elemen.dispatchEvent(new Event('input', { bubbles: true }));
            elemen.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          };
          const form = [...document.querySelectorAll('form')].find((f) =>
            f.innerText.includes('Catat biaya operasional')
          );
          if (!form) return { ok: false, alasan: 'form biaya tidak ditemukan' };
          const kategori = form.querySelector('select');
          if (!kategori || !isi(kategori, 'listrik')) return { ok: false, alasan: 'kategori tidak bisa dipilih' };
          const teks = form.querySelector('input[type="text"]');
          const angka = form.querySelector('input[type="number"]');
          const tanggal = [...form.querySelectorAll('input[type="date"]')];
          const hari = new Date();
          const hariIni = [
            hari.getFullYear(),
            String(hari.getMonth() + 1).padStart(2, '0'),
            String(hari.getDate()).padStart(2, '0'),
          ].join('-');
          if (!teks || !angka || tanggal.length < 3) return { ok: false, alasan: 'kolom biaya tidak lengkap' };
          if (!isi(teks, 'UJI PERSISTENSI 0.4.5') || !isi(angka, '12345')) {
            return { ok: false, alasan: 'kolom biaya tidak bisa diisi' };
          }
          for (const kolom of tanggal) if (!isi(kolom, hariIni)) return { ok: false, alasan: 'tanggal tidak bisa diisi' };
          const tombol = [...form.querySelectorAll('button[type="submit"]')].find((b) => b.innerText.includes('Simpan biaya'));
          if (!tombol) return { ok: false, alasan: 'tombol Simpan biaya tidak ditemukan' };
          tombol.click();
          return { ok: true, tanggal: hariIni };
        })()`)
        if (!disimpan?.ok) throw new Error('gagal mengisi biaya uji: ' + JSON.stringify(disimpan))
        const tersimpan = await sampaiNilai(
          () => jendela.webContents.executeJavaScript(`(() => {
            const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
            const baris = (data.biaya_operasional || []).find((b) => b.keterangan === 'UJI PERSISTENSI 0.4.5');
            return baris ? { jenis: baris.jenis, nilai: baris.nilai, periode_mulai: baris.periode_mulai, periode_selesai: baris.periode_selesai } : null;
          })()`),
          { batas: 20000, jeda: 200 },
        )
        if (!tersimpan || tersimpan.jenis !== 'listrik' || Number(tersimpan.nilai) !== 12345) {
          throw new Error('biaya uji tidak tersimpan: ' + JSON.stringify(tersimpan))
        }
        if (tersimpan.periode_mulai !== disimpan.tanggal || tersimpan.periode_selesai !== disimpan.tanggal) {
          throw new Error('periode biaya uji tidak tersimpan: ' + JSON.stringify(tersimpan))
        }
        const muatBiaya = new Promise((resolve) => jendela.webContents.once('did-finish-load', resolve))
        await jendela.webContents.reload()
        await Promise.race([muatBiaya, tunggu(20000)])
      }
      const tahanAkhir = await sampaiNilai(
        () => jendela.webContents.executeJavaScript(`(() => {
          if (!/mode demo/i.test(document.body.innerText)) return false;
          const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
          return {
            mode: localStorage.getItem('namu-mode-demo'),
            bahan: data.bahan?.length || 0,
            template: data.template?.length || 0,
            return: data.return_barang?.length || 0,
            biaya: data.biaya_operasional?.length || 0,
            absensi: data.absensi_karyawan?.length || 0,
            biayaUji: data.biaya_operasional?.some((b) => b.keterangan === 'UJI PERSISTENSI 0.4.5') || false,
          };
        })()`),
        { batas: 20000 },
      )
      if (!tahanAkhir || tahanAkhir.mode !== 'demo' || tahanAkhir.bahan !== 18 || tahanAkhir.template !== 21 ||
          tahanAkhir.return !== 4 || tahanAkhir.biaya < 15 || tahanAkhir.absensi < 40 || !tahanAkhir.biayaUji) {
        throw new Error('data contoh atau input pengguna hilang setelah aplikasi dibuka ulang: ' + JSON.stringify(tahanAkhir))
      }

      if (process.env.NAMI_SMOKE_KEEP_DEMO_DATA !== '1') {
        const muatReset = new Promise((resolve) => jendela.webContents.once('did-finish-load', resolve))
        const reset = await jendela.webContents.executeJavaScript(`(() => {
          const tombol = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Restore data'));
          if (!tombol) return false;
          tombol.click();
          return true;
        })()`)
        if (!reset) throw new Error('tombol Reset data tidak ditemukan')
        await Promise.race([muatReset, tunggu(20000)])
        const pulih = await sampaiNilai(
          () => jendela.webContents.executeJavaScript(`(() => {
            if (!/mode demo/i.test(document.body.innerText) || !document.body.innerText.includes('Resin Epoxy Set 1 kg')) return false;
            const data = JSON.parse(localStorage.getItem('namu-demo-v2') || '{}');
            return {
              mode: localStorage.getItem('namu-mode-demo'),
              bahan: data.bahan?.length || 0,
              template: data.template?.length || 0,
              produksi: data.produksi?.length || 0,
              return: data.return_barang?.length || 0,
              biaya: data.biaya_operasional?.length || 0,
              biayaUji: data.biaya_operasional?.some((b) => b.keterangan === 'UJI PERSISTENSI 0.4.5') || false,
            };
          })()`),
          { batas: 20000 },
        )
        if (
          !pulih ||
          pulih.mode !== 'demo' ||
          pulih.bahan !== 18 ||
          pulih.template !== 21 ||
          pulih.produksi !== 31 ||
          pulih.return !== 4 ||
          pulih.biaya !== 15 ||
          pulih.biayaUji
        ) {
          throw new Error('Reset data tidak mengembalikan contoh awal: ' + JSON.stringify(pulih))
        }
        catatUji('SMOKE_COBA_DEMO_LATIHAN_RESET ' + JSON.stringify(pulih))
      } else {
        catatUji('SMOKE_COBA_DEMO_LATIHAN_DATA_DIPERTAHANKAN ' + JSON.stringify(tahanAkhir))
      }

    await geserBingkai(jendela)
    const gambar = await jendela.webContents.capturePage()
    const png = gambar.toPNG()
    if (png.length > 1000) fs.writeFileSync(keluar, png)
    catatUji('SMOKE_COBA_DEMO_LATIHAN_OK layar=' + keluar)
    kode = 0
  } catch (e) {
    catatUji('SMOKE_COBA_DEMO_LATIHAN_GAGAL ' + String(e?.message ?? e))
    try {
      const info = await jendela.webContents.executeJavaScript(`(() => ({
        teks: document.body ? document.body.innerText.slice(0, 500) : '',
        menu: document.querySelectorAll('aside nav button').length,
        kunci: Object.keys(localStorage),
      }))()`)
      catatUji('SMOKE_COBA_DEMO_LATIHAN_INFO ' + JSON.stringify(info))
      const gambar = await jendela.webContents.capturePage()
      const png = gambar.toPNG()
      if (png.length > 1000) fs.writeFileSync(keluar.replace(/\.png$/i, '-gagal.png'), png)
    } catch {}
  } finally {
    app.exit(kode)
  }
}

async function uji(jendela) {
  const keluar =
    process.env.NAMI_SMOKE_OUT || path.join(app.getPath('temp'), DEMO ? 'namu-demo-smoke.png' : 'namu-smoke.png')
  if (DEMO && process.env.NAMI_SMOKE_RETURN_URAI === '1') return ujiReturnUrai(jendela, keluar)
  if (DEMO) return ujiDemo(jendela, keluar)
  if (process.env.NAMI_SMOKE_COBA_DEMO_LATIHAN === '1') return ujiCobaDemoLatihan(jendela, keluar)
  if (process.env.NAMI_SMOKE_COBA_DEMO === '1') return ujiCobaDemo(jendela, keluar)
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
      throw new Error('halaman daftar bahan tidak muncul. alert=' + info.alert + ' form=' + info.form)
    }

    if (process.env.NAMI_SMOKE_LOGIN_ONLY === '1') {
      const info = await jendela.webContents.executeJavaScript(`(() => ({
        judul: (document.querySelector('.judul-halaman') || {}).textContent || '',
        menu: [...document.querySelectorAll('aside nav button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim()),
        nama: (document.querySelector('.akun-nama') || {}).textContent || '',
        peran: (document.querySelector('.akun-peran') || {}).textContent || '',
        sesi: Object.keys(localStorage).filter((k) => k.endsWith('-auth-token')),
      }))()`)
      console.log('SMOKE_LOGIN_SAJA ' + JSON.stringify(info))
      if (info.judul !== 'Daftar Bahan') throw new Error('judul bukan Daftar Bahan: ' + info.judul)
      if (info.menu.length !== 6) throw new Error('menu tidak lengkap: ' + info.menu)
      if (!info.nama) throw new Error('nama akun tidak tampil di sidebar')
      if (!info.sesi.length) throw new Error('sesi akun tidak tersimpan')
      await tunggu(600)
      await geserBingkai(jendela)
      const gambarMasuk = await jendela.webContents.capturePage()
      const pngMasuk = gambarMasuk.toPNG()
      if (pngMasuk.length > 1000) fs.writeFileSync(keluar, pngMasuk)
      console.log('SMOKE_LOGIN_SAJA_OK ukuran=' + pngMasuk.length)
      kode = 0
      return
    }

    const kodeUji = 'BHN-SMOKE-' + Date.now()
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
        const pesanLayar = [...document.querySelectorAll('[role="alert"], [role="status"]')]
          .map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' // ').slice(0, 300);
        throw new Error('waktu habis: ' + label + ' | pesan: ' + pesanLayar + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(-400));
      }
      const setNilai = (el, nilai) => {
        if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLSelectElement)) {
          throw new Error('kolom untuk nilai "' + nilai + '" tidak ditemukan atau sudah diganti halaman');
        }
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const tombol = (label) => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(label));
      const isian = (nama) => document.querySelector('input[aria-label="' + nama + '"], select[aria-label="' + nama + '"]');
      const pilih = (nama) => document.querySelector('select[aria-label="' + nama + '"]');
      const barisBahan = () => [...document.querySelectorAll('tbody tr:not(.baris-lapisan)')];
      const bersih = (el) => el.innerText.replace(/\\s+/g, ' ').trim();
    `

    const tambah = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const kode = '${kodeUji}';
      await sampai(() => isian('Kode barang'), 25000, 'form bahan');
      setNilai(isian('Kategori bahan'), 'Uji Smoke');
      setNilai(isian('Nama barang'), 'Bahan Smoke Asli');
      setNilai(isian('Kode barang'), kode);
      setNilai(isian('Harga bahan'), '3.500');
      setNilai(isian('Kuantitas bahan'), '24');
      const simpan = await sampai(() => {
        const b = tombol('Simpan');
        return b && !b.disabled ? b : null;
      }, 10000, 'tombol simpan siap');
      simpan.click();
      const baris = await sampai(
        () => barisBahan().find((x) => x.innerText.includes(kode)),
        25000,
        'baris bahan muncul di server',
      );
      const kolom = [...baris.children].map(bersih);
      const atas = barisBahan()[0].innerText.includes(kode);

      setNilai(isian('Nama barang'), 'Bahan Smoke Kembar');
      tombol('Simpan').click();
      const ganda = await sampai(() => (teks().includes('sudah dipakai bahan lain') ? true : null), 20000, 'kode ganda ditolak');
      return {
        ok: true,
        kode,
        kolom,
        atas,
        disimpan: teks().includes('masuk daftar bahan'),
        ganda: Boolean(ganda),
        jumlahBaris: barisBahan().length,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_TAMBAH ' + JSON.stringify(tambah))
    if (!tambah.ok) throw new Error('tambah bahan asli gagal: ' + tambah.pesan + ' ' + (tambah.potongan || ''))
    const barisText = tambah.kolom.join(' | ')
    if (!/Uji Smoke/.test(barisText) || !/3\.500/.test(barisText) || !/\| 24 \|/.test(barisText)) {
      throw new Error('kolom bahan tidak sesuai isian: ' + barisText)
    }
    if (!tambah.atas) throw new Error('bahan baru tidak muncul paling atas: ' + barisText)
    if (!tambah.disimpan) throw new Error('pesan tersimpan dari server tidak muncul')
    if (!tambah.ganda) throw new Error('kode ganda tidak ditolak server: ' + barisText)

    const muatTahan = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatTahan, tunggu(25000)])
    const tahan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const ada = await sampai(
        () => (document.body.innerText.includes('${kodeUji}') ? true : null),
        25000,
        'bahan uji tetap ada setelah muat ulang',
      );
      return { ok: Boolean(ada), jumlahBaris: barisBahan().length };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_TAHAN ' + JSON.stringify(tahan))
    if (!tahan.ok) throw new Error('bahan tidak tersimpan di server: ' + tahan.pesan)

    await tunggu(700)
    await geserBingkai(jendela)
    const gambarIsi = await jendela.webContents.capturePage()
    const pngIsi = gambarIsi.toPNG()
    const keluarIsi = keluar.replace(/\.png$/i, '-terisi.png')
    if (pngIsi.length > 1000) fs.writeFileSync(keluarIsi, pngIsi)
    console.log('SMOKE_LAYAR_TERISI ' + keluarIsi + ' ukuran=' + pngIsi.length)

    const beres = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const baris = await sampai(
        () => barisBahan().find((x) => x.innerText.includes('${kodeUji}')),
        20000,
        'baris bahan uji ditemukan',
      );
      baris.querySelector('button[aria-label^="Hapus"]').click();
      const hilang = await sampai(
        () => (document.body.innerText.includes('${kodeUji}') ? null : true),
        20000,
        'baris bahan uji terhapus dari server',
      );
      return { ok: Boolean(hilang), jumlahBaris: barisBahan().length };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_BERSIH ' + JSON.stringify(beres))
    if (!beres.ok) throw new Error('bahan uji gagal dihapus dari server: ' + beres.pesan)

    const muatBersih = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatBersih, tunggu(25000)])
    await sampaiNilai(async () => halamanSiap(await teksHalaman(jendela)), { batas: 25000, jeda: 500 })

    await tunggu(900)
    await geserBingkai(jendela)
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
    // Saluran demo hanya berlaku di build demo; build asli tidak boleh menyentuh cadangan demo.
    if (!DEMO && /^demo:/.test(kanal)) {
      throw new Error('Fitur ini dimatikan di build ini.')
    }
    return fn(e, ...args)
  })
}

/**
 * Build demo biasanya dibuka sebagai lembar kosong. Pratinjau dengan NAMI_DEMO_GUDANG=1
 * mempertahankan localStorage supaya contoh stok bisa dilihat dan dipakai lintas buka.
 * Foto dan cadangan demo tetap dibersihkan saat mulai.
 */
async function bersihkanDataDemo() {
  if (process.env.NAMI_DEMO_GUDANG !== '1') {
    await session.defaultSession.clearStorageData({ storages: ['localstorage'] })
  }
  const akar = await akarAtauGagal(app.getPath('userData'))
  for (const nama of ['foto', 'cadangan']) {
    await fsp.rm(path.join(akar, nama), { recursive: true, force: true })
  }
  await pastikanFolder(akar)
  return akar
}

/**
 * Pembaruan dari rilis GitHub. Hanya build asli yang terpasang yang boleh memeriksa:
 * build demo dan jendela uji otomatis tidak menyentuh jaringan rilis sama sekali.
 */
function pasangPembaruan() {
  if (!app.isPackaged || DEMO || SMOKE) return
  let autoUpdater
  try {
    ;({ autoUpdater } = require('electron-updater'))
  } catch (e) {
    console.error('PEMBARUAN_GALAT pustaka: ' + String(e?.message ?? e))
    return
  }
  const kartu = require('./kartu-unduh.cjs')
  // Uji pembaruan dijalankan tanpa jendela, jadi jejaknya ditulis ke berkas yang
  // alamatnya diberikan penguji. Aplikasi biasa tidak pernah menulis berkas ini.
  const catat = (teks) => {
    console.log(teks)
    if (!process.env.NAMU_UJI_LOG) return
    try {
      fs.appendFileSync(process.env.NAMU_UJI_LOG, teks + '\n')
    } catch {}
  }
  autoUpdater.logger = console
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  const periksa = () => {
    autoUpdater.checkForUpdates().catch((e) => catat('PEMBARUAN_GALAT periksa: ' + String(e?.message ?? e)))
  }

  sambungkanPembaruan(autoUpdater, {
    dialog,
    induk: () => (jendelaUtama && !jendelaUtama.isDestroyed() ? jendelaUtama : null),
    catat,
    kartu,
    bolehKartu: () => process.env.NAMU_UJI_PEMBARUAN !== '1',
  })

  // Diperiksa sejak aplikasi dibuka, termasuk saat layar masuk masih tampil.
  periksa()
  const pengatur = setInterval(periksa, 6 * 60 * 60 * 1000)
  pengatur.unref?.()
}

app.whenReady().then(async () => {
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
    // Build asli yang sedang mencoba demo hanya membersihkan data contoh di layar;
    // file toko di folder data asli tidak boleh ikut tersentuh.
    if (!DEMO) return { ok: true }
    const akar = await akarAtauGagal(app.getPath('userData'))
    for (const nama of ['foto', 'cadangan']) {
      await fsp.rm(path.join(akar, nama), { recursive: true, force: true })
    }
    await pastikanFolder(akar)
    return { ok: true }
  })

  // --- Backup demo ke D: drive ---
  tangani('demo:backup', async (_e, muatan) => {
    const penyimpanan = require('./penyimpanan.cjs')
    return penyimpanan.demoBackupTulis(muatan)
  })

  tangani('demo:restore', async () => {
    const penyimpanan = require('./penyimpanan.cjs')
    return penyimpanan.demoBackupBaca()
  })

  tangani('demo:backup-status', async () => {
    const penyimpanan = require('./penyimpanan.cjs')
    return penyimpanan.demoBackupStatus()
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
  if (DEMO) {
    await bersihkanDataDemo()
  }
  jendelaUtama = buatJendela()
  pasangPembaruan()

  app.on('second-instance', () => {
    const j = jendelaUtama && !jendelaUtama.isDestroyed() ? jendelaUtama : null
    if (!j) return
    if (j.isMinimized()) j.restore()
    j.show()
    j.focus()
    if (DEMO && !app.isPackaged && !DEV_URL) j.webContents.reloadIgnoringCache()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) jendelaUtama = buatJendela()
  })
})

app.on('window-all-closed', () => {
  app.quit()
})
