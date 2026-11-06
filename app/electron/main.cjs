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

// Kotak tanggal bawaan Chromium mengurutkan tahun-bulan-hari atau bulan-hari-tahun menurut
// bahasa antarmuka, bukan menurut isi datanya. Tanpa baris ini, komputer yang regionnya
// English (US) menampilkan 11/06/2026 di semua kotak tanggal aplikasi ini.
app.commandLine.appendSwitch('lang', 'id-ID')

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
      awal.menu.length !== 5 ||
      !awal.menu[0].includes('Daftar Bahan') ||
      !awal.menu[1].includes('Produksi') ||
      !awal.menu[2].includes('Data Pengiriman') ||
      !awal.menu[3].includes('Data Return') ||
      !awal.menu[4].includes('Data Rejeck Bahan')
    ) {
      throw new Error(
        'menu samping bukan Daftar Bahan + Produksi + Data Pengiriman + Data Return + Data Rejeck Bahan: ' +
          JSON.stringify(awal.menu),
      )
    }
    if (awal.menuLama.length) throw new Error('halaman lama masih terbuka: ' + awal.menuLama.join(', '))
    if (awal.asing.length) throw new Error('mode demo menghubungi jaringan: ' + awal.asing.join(', '))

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
        throw new Error('waktu habis: ' + label);
      }
      const setNilai = (el, nilai) => {
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const tombol = (label) => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(label));
      const isian = (nama) => document.querySelector('input[aria-label="' + nama + '"]');
      const pilih = (nama) => document.querySelector('select[aria-label="' + nama + '"]');
      const barisBahan = () => [...document.querySelectorAll('tbody tr')];
      const bersih = (el) => el.innerText.replace(/\\s+/g, ' ').trim();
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

      setNilai(kategori, 'Kaleng');
      setNilai(isian('Nama barang'), 'Bahan Smoke');
      setNilai(isian('Kode barang'), 'BHN-SMOKE-01');
      setNilai(isian('Harga bahan'), '3.500');
      setNilai(isian('Kuantitas bahan'), '24');
      setNilai(isian('Satuan bahan'), 'lembar');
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

      setNilai(isian('Nama barang'), 'Bahan Smoke Dua');
      setNilai(isian('Kode barang'), 'BHN-SMOKE-02');
      setNilai(isian('Harga bahan'), '1.000');
      setNilai(isian('Kuantitas bahan'), '5');
      tombol('Simpan').click();
      await sampai(() => (barisBahan().find((x) => x.innerText.includes('BHN-SMOKE-02')) ? true : null), 15000, 'bahan kedua masuk daftar');

      return {
        ok: true,
        nilaiOpsi,
        labelOpsi,
        kolom,
        kategoriTahan,
        formKosong,
        jumlahBaris: barisBahan().length,
        palingAtas: barisBahan()[0].innerText.includes('BHN-SMOKE-02'),
        pesanSimpan: teks().includes('masuk daftar bahan'),
        gandaKategori: Boolean(gandaKategori),
        barisSebelumGanda,
        masukDropdown: Boolean(masukDropdown),
        langsungTerpilih: Boolean(langsungTerpilih),
        panelTutup: Boolean(panelTutup),
        kategoriAkhir: pilih('Kategori bahan').value,
        keluarLayar: kotak.right > innerWidth + 1 || kotak.bottom > innerHeight + 1,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-500) }))`)
    console.log('SMOKE_DEMO_ISI ' + JSON.stringify(isi))
    if (!isi.ok) throw new Error('uji isi bahan demo gagal: ' + isi.pesan + ' ' + (isi.potongan || ''))
    if (isi.nilaiOpsi[0] !== '+tambah' || isi.labelOpsi[0] !== '+ Tambah kategori') {
      throw new Error('pilihan tambah kategori bukan di paling atas: ' + isi.labelOpsi.join(' / '))
    }
    if (isi.nilaiOpsi.slice(1).join(',') !== 'Bahan Baku,Cetak,Kaleng,Kayu') {
      throw new Error('isi dropdown kategori salah: ' + JSON.stringify(isi.nilaiOpsi))
    }
    const barisText = isi.kolom.join(' | ')
    if (!/Kaleng/.test(barisText) || !/BHN-SMOKE-01/.test(barisText)) throw new Error('kolom bahan tidak lengkap: ' + barisText)
    if (!/3\.500/.test(barisText)) throw new Error('harga 3.500 tidak terbaca sebagai rupiah: ' + barisText)
    if (!/Bahan Smoke/.test(barisText) || !/\| 24 \|/.test(barisText)) throw new Error('nama atau kuantitas salah tampil: ' + barisText)
    if (!/\| lembar \|/.test(barisText)) throw new Error('satuan bahan tidak tampil di daftar: ' + barisText)
    if (!isi.kategoriTahan || !isi.formKosong) throw new Error('setelah simpan kategori tidak ditahan atau form tidak bersih: ' + JSON.stringify(isi))
    if (isi.jumlahBaris !== 13) throw new Error('jumlah baris daftar bahan salah: ' + isi.jumlahBaris)
    if (!isi.palingAtas) throw new Error('bahan baru tidak muncul paling atas')
    if (!isi.pesanSimpan) throw new Error('pesan tersimpan tidak muncul')
    if (!isi.gandaKategori) throw new Error('kategori kembar beda huruf besar diterima')
    if (isi.barisSebelumGanda !== 12) throw new Error('kategori ganda ikut menambah bahan: ' + isi.barisSebelumGanda)
    if (!isi.masukDropdown) throw new Error('kategori baru tidak masuk dropdown')
    if (!isi.langsungTerpilih || isi.kategoriAkhir !== 'Smoke') throw new Error('kategori baru tidak otomatis terpilih: ' + isi.kategoriAkhir)
    if (!isi.panelTutup) throw new Error('panel tambah kategori tidak tertutup setelah disimpan')
    if (isi.keluarLayar) throw new Error('panel tambah kategori keluar dari layar')

    const kurang = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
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
    if (kurang.jumlahBaris !== 13) throw new Error('kode ganda menambah baris baru: ' + kurang.jumlahBaris)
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
        satuan: isian('Satuan bahan').value,
      };
      const sorot = document.querySelectorAll('tbody tr.baris-ubah').length;

      setNilai(isian('Kode barang'), 'BHN-SMOKE-01');
      tombol('Simpan perubahan').click();
      const ganda = await sampai(() => (teks().includes('sudah dipakai bahan lain') ? true : null), 8000, 'kode kembar saat ubah ditolak');
      const barisSaatGanda = barisBahan().length;

      setNilai(isian('Kode barang'), 'BHN-SMOKE-02');
      setNilai(isian('Nama barang'), 'Bahan Smoke Dua Baru');
      setNilai(isian('Kuantitas bahan'), '7,5');
      setNilai(isian('Satuan bahan'), 'karung');
      tombol('Simpan perubahan').click();
      const diperbarui = await sampai(() => (teks().includes('sudah diperbarui') ? true : null), 12000, 'pesan sudah diperbarui');
      const barisBaru = await sampai(
        () => barisBahan().find((x) => x.innerText.includes('Bahan Smoke Dua Baru')),
        12000,
        'hasil ubah muncul di daftar',
      );
      const kolomBaru = bersih(barisBaru);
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
        return b && bersih(b).includes('1 karung untuk 40 produk') ? bersih(b) : null;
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
      return {
        ok: true,
        modeUbah: Boolean(modeUbah),
        tersi,
        sorot,
        ganda: Boolean(ganda),
        barisSaatGanda,
        diperbarui: Boolean(diperbarui),
        kolomBaru,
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
      ubah.tersi.harga !== '1.000' ||
      ubah.tersi.kuantitas !== '5' || ubah.tersi.satuan !== ''
    ) {
      throw new Error('form ubah tidak terisi persis seperti barisnya: ' + JSON.stringify(ubah.tersi))
    }
    if (ubah.sorot !== 1) throw new Error('baris yang sedang diubah tidak disorot: ' + ubah.sorot)
    if (!ubah.ganda) throw new Error('kode kembar saat ubah diterima')
    if (ubah.barisSaatGanda !== 13) throw new Error('kode kembar saat ubah mengubah jumlah baris: ' + ubah.barisSaatGanda)
    if (!ubah.diperbarui) throw new Error('pesan sudah diperbarui tidak muncul')
    if (!/BHN-SMOKE-02/.test(ubah.kolomBaru) || !/7,5/.test(ubah.kolomBaru) || !/karung/.test(ubah.kolomBaru)) {
      throw new Error('hasil ubah tidak tersimpan: ' + ubah.kolomBaru)
    }
    if (!ubah.balikTambah || ubah.sisaLama) throw new Error('selesai ubah tidak kembali ke mode tambah: ' + JSON.stringify(ubah))
    if (!ubah.takaranMuncul) throw new Error('kolom takaran tidak muncul saat cara pakai diubah ke kemasan')
    if (!ubah.takaranKosong) throw new Error('bahan kemasan tanpa takaran bisa disimpan')
    if (ubah.barisSaatTakaranKosong !== 13) throw new Error('takaran yang ditolak mengubah daftar: ' + ubah.barisSaatTakaranKosong)
    if (!ubah.caraTersimpan) throw new Error('takaran bahan kemasan tidak tampil di daftar: ' + ubah.caraTersimpan)
    if (!ubah.batalBersih) throw new Error('tombol Batal tidak mengosongkan form')
    if (ubah.jumlahBaris !== 13) throw new Error('jumlah baris setelah ubah salah: ' + ubah.jumlahBaris)
    if (ubah.tombolUbah !== 13) throw new Error('tombol Ubah tidak ada di setiap baris: ' + ubah.tombolUbah)

    const muatTahan = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatTahan, tunggu(20000)])
    const tahan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const ada = await sampai(() => (document.body.innerText.includes('Bahan Smoke Dua Baru') ? true : null), 20000, 'bahan uji tetap ada setelah muat ulang');
      await sampai(() => (barisBahan().length === 13 ? true : null), 8000, 'daftar bahan lengkap');
      const kategoriBaruTahan = await sampai(
        () => ([...pilih('Kategori bahan').options].some((o) => o.value === 'Smoke') ? true : null),
        10000,
        'kategori Smoke tetap ada setelah muat ulang',
      );
      return { ok: Boolean(ada && kategoriBaruTahan), jumlahBaris: barisBahan().length };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO TAHAN ' + JSON.stringify(tahan))
    if (!tahan.ok) throw new Error('data bahan atau kategori tidak bertahan setelah muat ulang: ' + tahan.pesan)
    if (tahan.jumlahBaris !== 13) throw new Error('jumlah baris setelah muat ulang salah: ' + tahan.jumlahBaris)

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
        const b = tombol('Buat Template');
        return b && !b.disabled ? true : null;
      }, 15000, 'tombol Buat Template aktif');

      return { ok: true, isiTabel, chipTemplate, buatAktif };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.replace(/\\s+/g, ' ').slice(-600) }))`)
    console.log('SMOKE_DEMO_WIZARD ' + JSON.stringify(wizardDemo))
    if (!wizardDemo.ok) throw new Error('wizard template gagal: ' + wizardDemo.pesan + ' ' + (wizardDemo.potongan || ''))
    if (!wizardDemo.buatAktif) throw new Error('tombol Buat Template masih mati setelah empat bahan')
    if (wizardDemo.isiTabel.length !== 4) throw new Error('komposisi wizard tidak empat baris: ' + wizardDemo.isiTabel.join(' // '))
    if (!/ \| 1 \| Rp 3\.000 \| Rp 3\.000 \| /.test(wizardDemo.isiTabel[0]))
      throw new Error('baris bahan per produk salah: ' + wizardDemo.isiTabel[0])
    if (!/ \| 2 \| Rp 400 \| Rp 800 \| /.test(wizardDemo.isiTabel[2]))
      throw new Error('bahan 2 lembar tidak dihitung dua kali: ' + wizardDemo.isiTabel[2])
    if (!/ \| 1 set untuk 12 produk \| Rp 85\.000 \| Rp 7\.083,33 \| /.test(wizardDemo.isiTabel[3]))
      throw new Error('bahan kemasan tidak dihitung dari takarannya: ' + wizardDemo.isiTabel[3])
    if (wizardDemo.chipTemplate !== 'HPP 1 produk Rp 12.083,33')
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
        const s = JSON.parse(localStorage.getItem('namu-demo-v1') || '{}');
        const stok = (kode) => {
          const b = (s.bahan || []).find((x) => x.kode === kode) || {};
          return b.kuantitas;
        };
        return {
          template: (s.template || []).map((t) => t.nama),
          produksi: (s.produksi || []).map((p) => p.template_nama + '/' + p.jumlah + '/' + p.hpp_buah + '/' + p.hpp_total + '/' + p.catatan),
          rinci: (s.produksi_bahan || []).map((r) => [r.bahan_nama, r.terpakai, r.biaya, r.urutan].join('~')),
          stok: ['BHN-KLK-01', 'BHN-KLK-02', 'BHN-CTK-01', 'BHN-BBK-01'].map((k) => k + '=' + stok(k)),
        };
      };

      tombol('Buat Template').click();
      const dibuat = await sampai(() => (alert().includes('dibuat dengan 4 bahan') ? alert() : null), 20000, 'template baru dibuat');
      await sampai(() => (isian('Nama template').value === '' && !chip().some((t) => t.indexOf('HPP 1 produk Rp') === 0) ? true : null), 15000, 'wizard dibersihkan');

      tombol('Catat produksi').click();
      await sampai(() => (isian('Jumlah produk') ? true : null), 15000, 'form catat produksi muncul');
      const kotakTpl = await sampai(() => pilih('Template produksi'), 15000, 'pilihan template muncul');
      const opsi = [...kotakTpl.options].find((o) => o.textContent.trim() === 'Celengan Smoke');
      const opsiSemua = [...kotakTpl.options].map((o) => o.textContent.trim());
      setNilai(kotakTpl, opsi.value);
      setNilai(isian('Jumlah produk'), '10');
      setNilai(isian('Catatan produksi'), 'lembur dua orang');
      const chipCatat = await sampai(() => {
        const c = chip();
        return c.some((t) => t.indexOf('Total HPP') === 0) ? c : null;
      }, 15000, 'pratinjau HPP muncul');
      const simpanCatat = await sampai(() => {
        const b = tombol('Simpan catatan');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol Simpan catatan aktif');
      simpanCatat.click();
      const tercatat = await sampai(() => (alert().includes('buah tercatat') ? alert() : null), 25000, 'produksi tersimpan');
      const bersihForm = isian('Jumlah produk').value === '' && isian('Catatan produksi').value === '';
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
        opsiSemua,
        chipCatat,
        tercatat,
        bersihForm,
        diRiwayat,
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
    if (!produksiDemo.opsiSemua.includes('Celengan Kaleng Motif') || !produksiDemo.opsiSemua.includes('Celengan Smoke'))
      throw new Error('template contoh atau baru hilang dari pilihan: ' + produksiDemo.opsiSemua.join(', '))
    if (!produksiDemo.chipCatat.includes('HPP 1 produk Rp 12.083,33'))
      throw new Error('pratinjau HPP per produk salah: ' + produksiDemo.chipCatat.join(' / '))
    if (!produksiDemo.chipCatat.includes('Total HPP Rp 120.833,33'))
      throw new Error('pratinjau total HPP salah: ' + produksiDemo.chipCatat.join(' / '))
    if (produksiDemo.tercatat !== 'Celengan Smoke 10 buah tercatat. HPP 1 buah Rp 12.083,33, total Rp 120.833,33. Stok bahan sudah dipotong.')
      throw new Error('pesan produksi tersimpan salah: ' + produksiDemo.tercatat)
    if (!produksiDemo.bersihForm) throw new Error('form produksi tidak dibersihkan setelah tersimpan')
    if (!produksiDemo.diRiwayat.includes('Rp 12.083,33') || !produksiDemo.diRiwayat.includes('Rp 120.833,33'))
      throw new Error('riwayat produksi tidak menampilkan HPP: ' + produksiDemo.diRiwayat)
    if (!produksiDemo.rinciBuka.includes('10 buah × Rp 3.000 Rp 30.000'))
      throw new Error('rincian bahan per produk salah: ' + produksiDemo.rinciBuka)
    if (!produksiDemo.rinciBuka.includes('0,833 set × Rp 85.000 Rp 70.833,33'))
      throw new Error('rincian bahan kemasan salah: ' + produksiDemo.rinciBuka)
    if (produksiDemo.sebelumTolak.stok.join(',') !== 'BHN-KLK-01=86,BHN-KLK-02=230,BHN-CTK-01=980,BHN-BBK-01=5.167')
      throw new Error('stok bahan tidak dipotong benar: ' + produksiDemo.sebelumTolak.stok.join(','))
    if (produksiDemo.sebelumTolak.produksi.join('|') !== 'Celengan Smoke/10/12083.33/120833.33/lembur dua orang')
      throw new Error('baris produksi tersimpan salah: ' + produksiDemo.sebelumTolak.produksi.join('|'))
    if (produksiDemo.sebelumTolak.rinci.length !== 4)
      throw new Error('rincian produksi tidak utuh: ' + produksiDemo.sebelumTolak.rinci.join(' // '))
    if (produksiDemo.sebelumTolak.rinci[3] !== 'Resin Epoxy Set 1 kg~0.833~70833.33~4')
      throw new Error('bahan kemasan ikut memotong atau biayanya salah: ' + produksiDemo.sebelumTolak.rinci[3])
    if (produksiDemo.tolak.merah.join(' / ') !== '2 bahan kurang — lengkapi dulu')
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

      tombol('Template barang').click();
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
    if (!ubahWizard.baris[3].includes('1 set untuk 12 produk') || !ubahWizard.baris[3].includes('| Rp 7.083,33 |'))
      throw new Error('bahan takaran tidak ikut termuat saat ubah: ' + ubahWizard.baris[3])
    if (!ubahWizard.chip.includes('HPP 1 produk Rp 12.083,33'))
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
        const s = JSON.parse(localStorage.getItem('namu-demo-v1') || '{}');
        const stok = (kode) => (((s.bahan || []).find((x) => x.kode === kode) || {}).kuantitas);
        return {
          stok: ['BHN-KYU-01', 'BHN-CTK-02', 'BHN-BBK-02', 'BHN-BBK-03', 'BHN-CTK-03'].map((k) => k + '=' + stok(k)),
          produksi: (s.produksi || []).map((p) => p.template_nama + '/' + p.jumlah + '/' + p.hpp_buah + '/' + p.hpp_total),
          rinci: (s.produksi_bahan || []).map((r) => [r.bahan_nama, r.terpakai, r.biaya].join('~')).slice(-5),
        };
      };

      tombol('Produksi').click();
      tombol('Catat produksi').click();
      const kotakTpl = await sampai(() => pilih('Template produksi'), 20000, 'pilihan template produksi muncul');
      const opsi = [...kotakTpl.options].map((o) => o.textContent.trim());
      const target = [...kotakTpl.options].find((o) => o.textContent.trim() === "Celengan Ka'bah 20 cm");
      if (!target) throw new Error('template simulasi tidak ikut tertanam: ' + opsi.join(', '));
      setNilai(kotakTpl, target.value);
      setNilai(isian('Jumlah produk'), '50');
      setNilai(isian('Catatan produksi'), "simulasi ka'bah");

      const chipCatat = await sampai(() => {
        const c = chip();
        return c.includes('HPP 1 produk Rp 14.420') && c.includes('Total HPP Rp 721.000') ? c : null;
      }, 15000, "pratinjau HPP template Ka'bah muncul");
      const barisPratinjau = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Sisa di gudang'));
        const b = t ? [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih).join(' | ')) : [];
        return b.length === 5 ? b : null;
      }, 15000, 'lima bahan simulasi muncul di pratinjau');
      const simpan = await sampai(() => {
        const b = tombol('Simpan catatan');
        return b && !b.disabled ? b : null;
      }, 15000, 'tombol Simpan catatan aktif untuk 50 produk');
      simpan.click();
      const tercatat = await sampai(
        () => (alert().includes("Ka'bah 20 cm 50 buah tercatat") ? alert() : null),
        25000,
        "produksi 50 produk Ka'bah tersimpan",
      );
      const sesudah50 = baca();

      setNilai(isian('Jumlah produk'), '200');
      const tolak = await sampai(() => {
        const b = tombol('Simpan catatan');
        const merah = chip().filter((t) => t.includes('kurang'));
        const sisa = [...document.querySelectorAll('td')].map(bersih).filter((t) => t.includes('(kurang'));
        return b.disabled && merah.length === 1 && sisa.length === 1 ? { merah, sisa } : null;
      }, 15000, 'pratinjau menolak 200 produk');
      const sesudahTolak = baca();

      return { ok: true, opsi, chipCatat, barisPratinjau, tercatat, sesudah50, tolak, sesudahTolak };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_SIMULASI_KUBAH ' + JSON.stringify(kubah))
    if (!kubah.ok) throw new Error('simulasi produksi Ka\'bah gagal: ' + kubah.pesan)
    if (!kubah.chipCatat.includes('HPP 1 produk Rp 14.420'))
      throw new Error('HPP per produk simulasi salah: ' + kubah.chipCatat.join(' / '))
    if (!kubah.barisPratinjau[2].includes('Lem Fox Putih 1 kg') || !kubah.barisPratinjau[2].includes('1 kaleng untuk 150 produk'))
      throw new Error('lem takaran tidak tampil dengan takaran dari bahan: ' + kubah.barisPratinjau[2])
    if (!/Lem Fox Putih 1 kg 1 kaleng untuk 150 produk \| 0,333 kaleng \| 8 kaleng \| Rp 6\.000/.test(kubah.barisPratinjau[2]))
      throw new Error('potongan lem per 50 produk salah: ' + kubah.barisPratinjau[2])
    if (!/Triplek Lwp 3 mm 120x240 \| 10 lembar \| 25 lembar \| Rp 420\.000/.test(kubah.barisPratinjau[0]))
      throw new Error('baris triplek salah: ' + kubah.barisPratinjau[0])
    if (!/Kertas Duplex Motif A3 \| 50 lembar \| 400 lembar \| Rp 45\.000/.test(kubah.barisPratinjau[4]))
      throw new Error('baris kertas duplex salah: ' + kubah.barisPratinjau[4])
    if (kubah.barisPratinjau.some((t) => t.includes('Kardus')))
      throw new Error('bahan packing ikut masuk komposisi produksi: ' + kubah.barisPratinjau.join(' // '))
    if (kubah.tercatat !== "Celengan Ka'bah 20 cm 50 buah tercatat. HPP 1 buah Rp 14.420, total Rp 721.000. Stok bahan sudah dipotong.")
      throw new Error('pesan produksi simulasi salah: ' + kubah.tercatat)
    if (kubah.sesudah50.stok.join(',') !== 'BHN-KYU-01=15,BHN-CTK-02=500,BHN-BBK-02=7.667,BHN-BBK-03=1000,BHN-CTK-03=350')
      throw new Error('stok simulasi tidak terpotong benar: ' + kubah.sesudah50.stok.join(','))
    if (kubah.sesudah50.produksi.join('|') !== 'Celengan Smoke/10/12083.33/120833.33|Celengan Ka\'bah 20 cm/50/14420/721000')
      throw new Error('riwayat produksi simulasi salah: ' + kubah.sesudah50.produksi.join('|'))
    if (kubah.sesudah50.rinci.join(' // ') !==
      "Triplek Lwp 3 mm 120x240~10~420000 // Stiker Ka'bah Cutting 10 cm~100~180000 // Lem Fox Putih 1 kg~0.333~6000 // Baud 3/8 x 2 cm + Mur~200~70000 // Kertas Duplex Motif A3~50~45000")
      throw new Error('rincian bahan simulasi salah: ' + kubah.sesudah50.rinci.join(' // '))
    if (kubah.tolak.merah.join(' / ') !== '1 bahan kurang — lengkapi dulu')
      throw new Error('peringatan bahan kurang simulasi salah: ' + kubah.tolak.merah.join(' / '))
    if (kubah.tolak.sisa.join(' / ') !== '15 lembar (kurang 25)')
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
      const ditolak = await sampai(() => (teks().includes('masih dipakai di template produksi') ? alert() : null), 15000, 'hapus bahan bertemplate ditolak');
      return { ok: true, kolom, ditolak, jumlahBaris: barisBahan().length };
      function alert() {
        const a = document.querySelector('[role="alert"]');
        return a ? a.innerText.replace(/\\s+/g, ' ').trim() : '';
      }
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_PRODUKSI_HAPUS ' + JSON.stringify(tolakHapus))
    if (!tolakHapus.ok) throw new Error('uji hapus bahan bertemplate gagal: ' + tolakHapus.pesan)
    if (tolakHapus.kolom[5] !== '86' || tolakHapus.kolom[6] !== 'buah')
      throw new Error('kolom kuantitas/satuan bahan salah setelah produksi: ' + tolakHapus.kolom.join(' | '))
    if (!tolakHapus.ditolak.includes('masih dipakai di template produksi'))
      throw new Error('bahan yang dipakai template bisa dihapus: ' + tolakHapus.ditolak)
    if (tolakHapus.jumlahBaris !== 13) throw new Error('hapus yang ditolak mengubah daftar: ' + tolakHapus.jumlahBaris)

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
    if (hapus.jumlahBaris !== 11) throw new Error('jumlah baris setelah hapus salah: ' + hapus.jumlahBaris)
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

      // 1) 30 biji paku cacat, padahal satuannya kilo: 1 kg isi 320 biji -> 0,094 kg x Rp 18.000.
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
    if (!rejeckCatat.kandidatInfo.includes('stok 12 kg') || !rejeckCatat.kandidatInfo.includes('Rp 18.000'))
      throw new Error('kandidat bahan tidak menyebut stok dan harga: ' + rejeckCatat.kandidatInfo)
    if (rejeckCatat.terpilih !== 'Paku 3/8 x 40 mm — BHN-BBK-05')
      throw new Error('kotak bahan tidak menampilkan pilihannya: ' + rejeckCatat.terpilih)
    if (rejeckCatat.awal.rugi !== 'Rugi bulan ini Rp 0' || rejeckCatat.awal.baris !== 0)
      throw new Error('daftar rejeck awal bukan kosong: ' + JSON.stringify(rejeckCatat.awal))
    if (rejeckCatat.tinjauPaku.potong !== 'Potongan stok 0,094 kg' || rejeckCatat.tinjauPaku.rugi !== 'Rugi Rp 1.692')
      throw new Error('pratinjau rejeck per biji salah: ' + JSON.stringify(rejeckCatat.tinjauPaku))
    if (rejeckCatat.tinjauPaku.harga !== 'Harga Rp 18.000 per kg')
      throw new Error('harga per satuan rejeck salah: ' + rejeckCatat.tinjauPaku.harga)
    if (!rejeckCatat.pesanPaku.includes('Rejeck Paku 3/8 x 40 mm 0,094 kg tercatat'))
      throw new Error('pesan simpan rejeck salah: ' + rejeckCatat.pesanPaku)
    if (!rejeckCatat.pesanPaku.includes('Rugi Rp 1.692') || !rejeckCatat.pesanPaku.includes('tinggal 11,906'))
      throw new Error('rugi atau sisa stok rejeck salah: ' + rejeckCatat.pesanPaku)
    if (rejeckCatat.barisPaku[2] !== '0,094 kg 30 biji' || rejeckCatat.barisPaku[3] !== 'Rp 18.000' || rejeckCatat.barisPaku[4] !== 'Rp 1.692')
      throw new Error('baris rejeck paku salah: ' + rejeckCatat.barisPaku.join(' | '))
    if (rejeckCatat.tinjauDuplex !== 'Potongan stok 2 lembar')
      throw new Error('pratinjau rejeck per satuan salah: ' + rejeckCatat.tinjauDuplex)
    if (!rejeckCatat.pesanDuplex.includes('Rugi Rp 1.800')) throw new Error('rugi duplex salah: ' + rejeckCatat.pesanDuplex)
    if (rejeckCatat.sesudah.rugi !== 'Rugi bulan ini Rp 3.492' || rejeckCatat.sesudah.baris !== 2)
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
      const kotakCari = await sampai(() => isian('Cari nama bahan'), 20000, 'kotak pencarian muncul');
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
        const j = [...document.querySelectorAll('.kosong-judul')].map(bersih)[0];
        return j && j.includes('Tidak ada catatan rejeck') ? { judul: j, baris: barisBahan().length } : null;
      }, 15000, 'kosong karena pencarian');

      setNilai(kotakCari, '');
      const pulih = await sampai(() => (barisBahan().length === semua.baris ? barisBahan().length : null), 15000, 'daftar pulih lagi');
      return { ok: true, semua, sempit, rugiTetap, nol, pulih };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_CARI ' + JSON.stringify(rejeckCari))
    if (!rejeckCari.ok) throw new Error('pencarian rejeck gagal: ' + rejeckCari.pesan)
    if (rejeckCari.semua.baris !== 2) throw new Error('daftar rejeck seharusnya dua baris: ' + JSON.stringify(rejeckCari.semua))
    if (rejeckCari.sempit.nama !== 'Paku 3/8 x 40 mm')
      throw new Error('pencarian nama bahan salah sasaran: ' + rejeckCari.sempit.nama)
    if (rejeckCari.sempit.ket !== '1 dari 2 catatan cocok dengan “PAKU”.')
      throw new Error('keterangan hasil pencarian salah: ' + rejeckCari.sempit.ket)
    if (rejeckCari.rugiTetap !== 'Rugi bulan ini Rp 3.492')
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
        return potong === 'Potongan stok 0,1 set' && rugi === 'Rugi Rp 35' ? { pakai, potong, rugi } : null;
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
    if (!rejeckTolakA.tanpaTakaran.includes('takarannya belum diisi'))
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
        return potong === 'Potongan stok 0,1 set' && rugi === 'Rugi Rp 35' && !pakai ? { potong, rugi } : null;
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
        const b = [...document.querySelectorAll('.bantuan')].map(bersih).find((t) => t.includes('stok bahan ini belum cukup'));
        return b || null;
      }, 10000, 'peringatan stok kurang muncul');
      tombol('Simpan catatan').click();
      const ditolakMinus = await sampai(() => (alert().includes('stok akan jadi minus') ? alert() : null), 15000, 'rejeck melebihi stok ditolak');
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
    if (!rejeckTolak.ditolakMinus.includes('rejeck 99999 lembar, sisa di gudang cuma 348 lembar, stok akan jadi minus'))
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
        return potong === 'Potongan stok 0,188 kg' && rugi === 'Rugi Rp 3.384' ? { potong, rugi } : null;
      }, 10000, 'pratinjau koreksi');
      tombol('Simpan perubahan').click();
      const pesanUbah = await sampai(() => (alert().includes('diperbaiki') ? alert() : null), 15000, 'koreksi tersimpan');
      const barisUbah = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Paku 3/8 x 40 mm'));
        return b && [...b.children].map(bersih)[2] === '0,188 kg 60 biji' ? [...b.children].map(bersih) : null;
      }, 15000, 'baris rejeck terbaca hasil koreksi');
      const rugiUbah = await sampai(() => (chipRugi() === 'Rugi bulan ini Rp 5.184' ? chipRugi() : null), 15000, 'chip rugi hasil koreksi');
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
      const ditolakHapus = await sampai(() => (alert().includes('masih punya catatan rejeck') ? alert() : null), 15000, 'hapus bahan berrejeck ditolak');
      return {
        ok: true, isianLama, bahanKunci, tinjauUbah, pesanUbah, barisUbah, rugiUbah, stokPakuUbah,
        pesanHapus, sesudahHapus, stokDuplex, ditolakHapus, jumlahSisa: barisBahan().length, jumlahSebelum,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_KOREKSI ' + JSON.stringify(rejeckKoreksi))
    if (!rejeckKoreksi.ok) throw new Error('koreksi rejeck gagal: ' + rejeckKoreksi.pesan)
    if (!rejeckKoreksi.isianLama) throw new Error('form ubah tidak terisi catatan lama')
    if (!rejeckKoreksi.bahanKunci) throw new Error('bahan pada catatan yang diubah masih bisa diganti')
    if (!rejeckKoreksi.pesanUbah.includes('Rugi Rp 3.384')) throw new Error('pesan koreksi salah: ' + rejeckKoreksi.pesanUbah)
    if (rejeckKoreksi.barisUbah[3] !== 'Rp 18.000' || rejeckKoreksi.barisUbah[4] !== 'Rp 3.384')
      throw new Error('harga beku atau rugi setelah koreksi salah: ' + rejeckKoreksi.barisUbah.join(' | '))
    if (rejeckKoreksi.rugiUbah !== 'Rugi bulan ini Rp 5.184')
      throw new Error('chip rugi setelah koreksi salah: ' + rejeckKoreksi.rugiUbah)
    if (rejeckKoreksi.stokPakuUbah !== '11,812')
      throw new Error('stok paku tidak menyesuaikan koreksi: ' + rejeckKoreksi.stokPakuUbah)
    if (!rejeckKoreksi.pesanHapus.includes('2 lembar kembali ke stok'))
      throw new Error('pesan hapus rejeck salah: ' + rejeckKoreksi.pesanHapus)
    if (rejeckKoreksi.sesudahHapus.rugi !== 'Rugi bulan ini Rp 3.384')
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
        return potong === 'Potongan stok 0,5 set' && rugi === 'Rugi Rp 175' ? { pakai, potong, rugi } : null;
      }, 10000, 'pratinjau takaran sekali pakai');
      tombol('Simpan catatan').click();
      const baris = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Baud 3/8 x 2 cm'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'baris rejeck baud muncul');
      const catatan = await sampai(() => (alert().includes('tercatat') ? alert() : null), 15000, 'pesan simpan muncul');
      const kotakSembunyi = await sampai(() => (isian('Isi biji per satuan') ? null : true), 10000, 'kotak takaran tertutup setelah simpan');
      setNilai(pilih('Cara menghitung rejeck'), 'biji');
      const prefill = await sampai(() => {
        const k = isian('Isi biji per satuan');
        return k && k.value === '50' ? k.value : null;
      }, 10000, 'kotak takaran kembali ke takaran bahan');
      const sesudah = await sampai(() => (chipRugi() === 'Rugi bulan ini Rp 3.559' ? chipRugi() : null), 15000, 'chip rugi bertambah');
      const takaranBahan = await kolomBahan('BHN-BBK-03', 8);
      const stokBaud = await kolomBahan('BHN-BBK-03', 5);
      return { ok: true, awal, takaranAwal, tinjau, baris, catatan, kotakSembunyi, prefill, sesudah, takaranBahan, stokBaud };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_SEKALI ' + JSON.stringify(rejeckSekali))
    if (!rejeckSekali.ok) throw new Error('takaran sekali pakai gagal: ' + rejeckSekali.pesan)
    if (rejeckSekali.takaranAwal !== '50')
      throw new Error('kotak takaran tidak menampilkan takaran bahan yang tersimpan: ' + rejeckSekali.takaranAwal)
    if (rejeckSekali.tinjau.pakai !== 'Takaran catatan ini 1 set = 20 biji')
      throw new Error('chip takaran sekali pakai salah: ' + rejeckSekali.tinjau.pakai)
    if (rejeckSekali.baris[2] !== '0,5 set 10 biji' || rejeckSekali.baris[4] !== 'Rp 175')
      throw new Error('catatan dengan takaran sendiri salah hitung: ' + rejeckSekali.baris.join(' | '))
    if (!rejeckSekali.catatan.includes('Rejeck Baud 3/8 x 2 cm + Mur 0,5 set tercatat'))
      throw new Error('pesan simpan takaran sekali pakai salah: ' + rejeckSekali.catatan)
    if (!rejeckSekali.kotakSembunyi) throw new Error('kotak takaran masih tampil setelah catatan tersimpan')
    if (rejeckSekali.prefill !== '50')
      throw new Error('takaran sekali pakai masih menempel di form setelah simpan')
    if (rejeckSekali.sesudah !== 'Rugi bulan ini Rp 3.559')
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
        // Tab pertama halaman ini format paket, jadi daftar kirim harus dibuka duluan.
        const tabKirim = await sampai(() => tombol('Daftar Kirim'), 20000, 'tab Daftar Kirim ada');
        tabKirim.click();
        await sampai(() => isian('Produk baris 1'), 20000, 'form pengiriman terbuka');
      }
      async function kePaket() {
        tombol('Data Pengiriman').click();
        const tabPaket = await sampai(() => tombol('Format Paket'), 20000, 'tab Format Paket ada');
        tabPaket.click();
        await sampai(() => isian('Nama format paket'), 20000, 'wizard format paket terbuka');
      }
      async function keReturn() {
        tombol('Data Return').click();
        await sampai(() => isian('Tanggal return'), 20000, 'form return terbuka');
      }
      async function keRejeck() {
        tombol('Data Rejeck Bahan').click();
        await sampai(() => isian('Bahan yang rejeck'), 20000, 'form rejeck terbuka');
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
      // Satu kartu = satu barang dalam daftar kirim hari itu. Kalender dipindai lewat tombolnya
      // sendiri, jadi angka yang dilihat operator yang diuji, bukan isi database.
      const barisKirim = () =>
        [...document.querySelectorAll('.kaca-dalam')].filter((x) => x.querySelector('input[aria-label^="Jumlah buah baris "]'));
      const kalHari = () => [...document.querySelectorAll('.kalender > button')];
      const kalTerpilih = () => kalHari().find((b) => b.getAttribute('aria-pressed') === 'true');
      const kalBuah = (b) => {
        const s = b.querySelector('.kal-jumlah');
        return s ? bersih(s) : '';
      };
      async function isiBaris(nomor, kata, buah, pembeli, format) {
        const kotak = isian('Produk baris ' + nomor);
        const halus = kata.toLowerCase();
        // Baris yang sedang ditulis bisa meninggalkan daftar sarannya terbuka; buka
        // baris berikutnya harus dari nol supaya yang diklik jelas milik baris ini.
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        setNilai(kotak, kata);
        const b = await sampai(() => {
          const k = [...document.querySelectorAll('button[aria-label^="Pilih produk "]')];
          return k.find((x) => bersih(x).toLowerCase().includes(halus)) || null;
        }, 10000, 'saran produk ' + kata);
        const nama = bersih(b);
        b.click();
        // Kotaknya baru dianggap terisi kalau isinya nama produk sungguhan, bukan ketikan
        // pencarian yang memang sama dengan sebagian nama itu.
        const terpilih = await sampai(() => (kotak.value === nama ? nama : null), 10000, 'produk baris ' + nomor + ' terpilih');
        setNilai(isian('Jumlah buah baris ' + nomor), buah);
        setNilai(isian('Nama pembeli baris ' + nomor), pembeli);
        await pilihFormat(nomor, format);
        return terpilih;
      }
      // Format paket dipilih lewat isinya, bukan id-nya: id acak tidak boleh ikut dihafal uji.
      async function pilihFormat(nomor, kata) {
        const sel = pilih('Format paket baris ' + nomor);
        const opsi = await sampai(
          () => [...sel.options].find((o) => o.text.toLowerCase().includes(kata.toLowerCase())),
          10000,
          'opsi format ' + kata,
        );
        setNilai(sel, opsi.value);
        return sampai(() => (sel.value === opsi.value ? opsi.text.trim() : null), 10000, 'format baris ' + nomor + ' terpilih');
      }
      const petunjukKirim = (nomor) => {
        const kartu = barisKirim()[nomor - 1];
        const p = [...kartu.querySelectorAll('p.bantuan')].map(bersih).find((t) => t.includes('per paket') || t.includes('format paket'));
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
        const sel = pilih('Format paket baris ' + nomor);
        return {
          produk: (isian('Produk baris ' + nomor) || {}).value || '',
          buah: (isian('Jumlah buah baris ' + nomor) || {}).value || '',
          pembeli: (isian('Nama pembeli baris ' + nomor) || {}).value || '',
          paket: (isian('Jumlah paket baris ' + nomor) || {}).value || '',
          format: sel ? sel.options[sel.selectedIndex].text.trim() : '',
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

      // Satu hari satu daftar beberapa barang. Yang dikirim harus yang benar-benar punya
      // stok jadi: Ka'bah 20 cm (produksi 50) dan Celengan Smoke (produksi 10).
      // Dus 30x30 muat 12, jadi 20 buah terisi sendiri jadi 2 paket; Dus 20x20 muat 6 untuk 5 buah.
      const produk1 = await isiBaris(1, 'bah 20 cm', '20', 'Bu Rina', 'Dus 30x30');
      const paket1 = await sampai(() => (isian('Jumlah paket baris 1').value === '2' ? '2' : null), 10000, 'jumlah paket terisi sendiri');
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
        const nempel = judul.every((l) => {
          const kotak = l.nextElementSibling;
          if (!kotak || !/^(INPUT|SELECT)$/.test(kotak.tagName)) return false;
          const a = l.getBoundingClientRect();
          const z = kotak.getBoundingClientRect();
          return a.bottom <= z.top + 1 && a.left >= z.left - 2 && a.right <= z.right + 2;
        });
        return { jumlah: judul.length, judul: judul.map(bersih), melayang, nempel };
      }, 15000, 'label kirim terbaca');
      tombol('Simpan data kirim').click();
      const pesanKirim = await sampai(
        () => (alert().includes('buah dari 2 barang (3 paket) tercatat') ? alert() : null),
        15000,
        'kirim hari ini tersimpan',
      );

      // Yang dilihat operator: kotak tanggal hari ini berisi totalnya, dan formnya langsung
      // menampilkan dua barang yang barusan disimpan.
      const kalHariIni = await sampai(() => {
        const k = kalTerpilih();
        return k && kalBuah(k) === '25 bh' ? bersih(k) : null;
      }, 15000, 'kalender menandai 25 buah hari ini');
      const chipKirim = await sampai(() => {
        const total = chip('25 buah minggu ini');
        const hari = chip('1 hari ada kirim');
        return total && hari ? { total, hari } : null;
      }, 15000, 'chip minggu terisi');
      const barisTersimpan = await sampai(() => {
        if (barisKirim().length !== 2) return null;
        const dua = [isiKirim(1), isiKirim(2)];
        return dua.every((d) => d.produk && d.buah) ? dua : null;
      }, 15000, 'daftar hari itu dua barang');
      const tombolSimpan = await sampai(() => (tombol('Simpan perubahan') ? bersih(tombol('Simpan perubahan')) : null), 15000, 'tombol ganti jadi Simpan perubahan');
      const adaReturn = barisKirim().every((b, i) => !!kursor(b, 'Return barang baris ' + (i + 1)));

      // Produk dan pembeli yang sama dalam satu hari bukan dua baris, tapi satu baris dinaikkan.
      tombol('Tambah Barang Kirim').click();
      await sampai(() => (barisKirim().length === 3 ? 3 : null), 10000, 'baris ketiga muncul');
      await isiBaris(3, 'bah 20 cm', '1', 'Bu Rina', 'Dus 20x20');
      tombol('Simpan perubahan').click();
      const tolakGanda = await sampai(() => (alert().includes('ditulis dua kali dalam satu hari') ? alert() : null), 15000, 'baris ganda ditolak');
      tombol('Batal').click();
      const bersihLagi = await sampai(() => (barisKirim().length === 2 ? 2 : null), 10000, 'Batal mengembalikan dua baris');

      // Muat format paket diperiksakan: 7 buah tidak muat di 1 Dus 20x20 yang cuma menampung 6.
      tombol('Tambah Barang Kirim').click();
      await sampai(() => (barisKirim().length === 3 ? 3 : null), 10000, 'baris ketiga muncul lagi');
      await isiBaris(3, 'bah 20 cm', '7', 'Bu Kopi', 'Dus 20x20');
      setNilai(isian('Jumlah paket baris 3'), '1');
      const petunjukKurang = await sampai(() => (petunjukKirim(3).includes('perlu 2 paket') ? petunjukKirim(3) : null), 10000, 'petunjuk kurang paket');
      tombol('Simpan perubahan').click();
      const tolakMuat = await sampai(() => (alert().includes('butuh paling sedikit 2 paket') ? alert() : null), 15000, 'paket terlalu sedikit ditolak');
      tombol('Batal').click();
      const muatTolakSisa = await sampai(() => (barisKirim().length === 2 ? 2 : null), 10000, 'daftar kembali dua baris');
      // Yang ditolak tidak boleh meninggalkan jejak: kalender tetap menunjukkan 25 buah.
      const kalTolakMuat = await sampai(
        () => (kalBuah(kalTerpilih()) === '25 bh' ? bersih(kalTerpilih()) : null),
        10000,
        'kalender masih 25 buah setelah ditolak',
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
      const pesanLompat = await sampai(() => (alert().includes('Komposisi bahannya sudah muncul') ? alert() : null), 10000, 'petunjuk komposisi muncul');
      const terkirimText = await sampai(() => {
        const el = document.querySelector('[aria-label="Jumlah Barang terkirim"]');
        return el ? bersih(el) : null;
      }, 10000, 'jumlah barang terkirim muncul');
      const buahTerisi = isian('Jumlah barang return').value;
      return {
        ok: true, sebelum, sesudah, packingSebelum, packingSesudah, satuHuruf, kandidat, produk1, produk2, paket1,
        petunjuk1, duaBaris, pesanKirim, kalHariIni, chipKirim, barisTersimpan, tombolSimpan, adaReturn, tolakGanda,
        bersihLagi, petunjukKurang, tolakMuat, muatTolakSisa, kalTolakMuat, lompat, pesanLompat, terkirimText, buahTerisi, rekap, tanggalLayar, labelKirim,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_KIRIM_CATAT ' + JSON.stringify(kirimCatat))
    if (!kirimCatat.ok) throw new Error('catat pengiriman gagal: ' + kirimCatat.pesan + ' ' + (kirimCatat.potongan || ''))
    if (kirimCatat.satuHuruf !== 0) throw new Error('satu huruf sudah menampilkan daftar produk: ' + kirimCatat.satuHuruf)
    if (!kirimCatat.kandidat.every((t) => t.includes('Celengan')))
      throw new Error('saran produk tidak hanya yang cocok: ' + kirimCatat.kandidat.join(' | '))
    if (!kirimCatat.labelKirim.nempel || kirimCatat.labelKirim.melayang.length)
      throw new Error('label isian kirim tidak nempel di kotaknya: ' + JSON.stringify(kirimCatat.labelKirim))
    if (kirimCatat.labelKirim.judul.join('|') !== 'Produk|Jumlah buah|Pembeli|Format paket|Jumlah paket')
      throw new Error('judul isian kirim salah: ' + kirimCatat.labelKirim.judul.join(' | '))
    if (kirimCatat.produk1 !== "Celengan Ka'bah 20 cm") throw new Error('produk baris 1 salah: ' + kirimCatat.produk1)
    if (kirimCatat.produk2 !== 'Celengan Smoke') throw new Error('produk baris 2 salah: ' + kirimCatat.produk2)
    if (!kirimCatat.pesanKirim.includes('25 buah dari 2 barang (3 paket) tercatat'))
      throw new Error('pesan simpan kirim salah: ' + kirimCatat.pesanKirim)
    if (kirimCatat.paket1 !== '2') throw new Error('jumlah paket tidak terisi sendiri jadi 2: ' + kirimCatat.paket1)
    if (!kirimCatat.petunjuk1.includes('Kardus Box 30x30x30') || !kirimCatat.petunjuk1.includes('per paket'))
      throw new Error('petunjuk bekal paket tidak menyebut isi dusnya: ' + kirimCatat.petunjuk1)
    if (!kirimCatat.kalHariIni.includes('25 bh')) throw new Error('kalender tidak menandai 25 buah: ' + kirimCatat.kalHariIni)
    if (kirimCatat.chipKirim.total !== '25 buah minggu ini' || kirimCatat.chipKirim.hari !== '1 hari ada kirim')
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
      kirimCatat.barisTersimpan[0].paket !== '2' ||
      !kirimCatat.barisTersimpan[0].format.includes('Dus 30x30') ||
      kirimCatat.barisTersimpan[1].paket !== '1' ||
      !kirimCatat.barisTersimpan[1].format.includes('Dus 20x20')
    )
      throw new Error('format paket hari itu tidak sama dengan yang disimpan: ' + JSON.stringify(kirimCatat.barisTersimpan))
    // Bekal dua paket Dus 30x30 + satu paket Dus 20x20 keluar dari stok packing; bahan produksi aman.
    const potongPacking = {
      'PKG-DUS-01': '149',
      'PKG-DUS-02': '88',
      'PKG-BLB-01': '116',
      'PKG-LKB-01': '17,35',
      'PKG-LBL-01': '5,8',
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
    if (!kirimCatat.kalTolakMuat.includes('25 bh'))
      throw new Error('kirim yang ditolak sempat mengubah kalender: ' + kirimCatat.kalTolakMuat)
    for (const k of ['paku', 'kayu', 'duplex']) {
      if (kirimCatat.sebelum[k] !== kirimCatat.sesudah[k])
        throw new Error('mencatat pengiriman memotong stok bahan ' + k + ': ' + kirimCatat.sebelum[k] + ' -> ' + kirimCatat.sesudah[k])
    }
    if (!kirimCatat.lompat.includes('Bu Rina')) throw new Error('tombol Return tidak membawa kirimannya: ' + kirimCatat.lompat)
    if (!kirimCatat.pesanLompat.includes('Komposisi bahannya sudah muncul'))
      throw new Error('lompat dari daftar kirim tidak menyebut komposisinya: ' + kirimCatat.pesanLompat)
    if (kirimCatat.terkirimText !== '20') throw new Error('jumlah barang terkirim salah: ' + kirimCatat.terkirimText)
    if (kirimCatat.buahTerisi !== '20') throw new Error('jumlah barang return tidak terisi sendiri: ' + kirimCatat.buahTerisi)
    const rekap1 = kirimCatat.rekap[0]
    const rekap2 = kirimCatat.rekap[1]
    const rekapTotal = kirimCatat.rekap[2]
    if (rekap1.length !== 6)
      throw new Error('rekap masih punya kolom sisa berhasil: ' + JSON.stringify(rekap1))
    if (rekap1[2] !== '20' || rekap1[3] !== 'Dus 30x30 × 2' || rekap1[4] !== 'Bu Rina' || rekap1[5] !== '—')
      throw new Error('rekap baris 1 salah: ' + JSON.stringify(rekap1))
    if (rekap2[2] !== '5' || rekap2[3] !== 'Dus 20x20 × 1' || rekap2[4] !== 'Pak Yoyok' || rekap2[5] !== '—')
      throw new Error('rekap baris 2 salah: ' + JSON.stringify(rekap2))
    if (rekapTotal[1] !== 'Total 2 barang' || rekapTotal[2] !== '25' || rekapTotal[3] !== '3 paket' ||
        rekapTotal[5] !== '0')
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

    // --- Tahap D: tab Format Paket — daftar, buat, dan jaga format yang sudah terpakai ---
    const paketFormat = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await kePaket();
      // Wizard dan daftar sama-sama punya tabel; yang dibaca di bawah selalu tabel daftarnya.
      const tabelFormat = () => {
        const judul = [...document.querySelectorAll('h2')].find((h) => h.innerText.includes('Daftar format paket'));
        const kotak = judul ? judul.closest('section') : null;
        return kotak ? kotak.querySelector('table.tabel') : null;
      };
      const barisPaket = () => [...tabelFormat().querySelectorAll('tbody tr')];
      const teksPaket = () => barisPaket().map(bersih);
      const judul = await sampai(() => (tabelFormat() ? tabelFormat().querySelector('thead').textContent : null), 20000, 'daftar format paket termuat');
      const campuran = await sampai(() => teksPaket().find((t) => t.includes('Dus Besar + Isi Dus Kecil')) || null, 15000, 'format dua dus muncul');
      const terpakai = await sampai(() => teksPaket().find((t) => t.includes('2 Dus 30x30')) || null, 15000, 'format terpakai tercatat');

      // Alur wizard: kategori dulu, baru bahan packing kategori itu di-centang dan dikunci.
      const pakaiKategori = async (kat) => {
        const sel = pilih('Kategori bahan packing');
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
      setNilai(isian('Nama format paket'), 'Paket Smoke Uji');
      setNilai(isian('Muat berapa barang dalam satu paket'), '3');
      await pakaiKategori('Dus');
      await isiCentang('Kardus Box 20x20x20', '1');
      await kunciBekal('Kardus Box 20x20x20', '1');
      await pakaiKategori('Perekat');
      await isiCentang('Lakban Cokelat 2 inch', '0,5');
      await kunciBekal('Lakban Cokelat 2 inch', '0,5');
      const bekalChip = await sampai(() => chip('2 bekal'), 10000, 'chip bekal');
      const biayaBekal = await sampai(() => {
        const t = [...document.querySelectorAll('.bantuan')].map(bersih).find((x) => x.endsWith('per paket.'));
        return t || null;
      }, 10000, 'ringkasan biaya bekal');
      tombol('Simpan format paket').click();
      const pesanPaket = await sampai(() => (alert().includes('Paket Smoke Uji') ? alert() : null), 15000, 'format paket tersimpan');
      const masukDaftar = await sampai(() => teksPaket().find((t) => t.includes('Paket Smoke Uji')) || null, 15000, 'format baru muncul di daftar');

      // Nama ganda ditolak, dan pesannya menyebut nama yang sudah ada. Formnya sudah dibersihkan
      // setelah menyimpan, jadi bekalnya ditulis lagi.
      setNilai(isian('Nama format paket'), 'Dus 20x20');
      setNilai(isian('Muat berapa barang dalam satu paket'), '4');
      await pakaiKategori('Dus');
      await isiCentang('Kardus Box 20x20x20', '1');
      await kunciBekal('Kardus Box 20x20x20', '1');
      tombol('Simpan format paket').click();
      const tolakGanda = await sampai(() => (alert().includes('sudah ada') ? alert() : null), 15000, 'nama format ganda ditolak');

      // Format yang sudah dipakai baris kirim tidak boleh dihapus dari layar ini.
      const targetPakai = await sampai(() => {
        const b = barisPaket().find((x) => x.innerText.includes('Dus 30x30'));
        return b ? kursor(b, 'Hapus ') : null;
      }, 15000, 'tombol hapus format terpakai');
      targetPakai.click();
      const tolakHapus = await sampai(() => (alert().includes('sudah dipakai') ? alert() : null), 15000, 'format terpakai ditolak hapus');

      // Format uji yang belum dipakai boleh dihapus — daftar kembali ke tiga format contoh.
      const targetUji = await sampai(() => {
        const b = barisPaket().find((x) => x.innerText.includes('Paket Smoke Uji'));
        return b ? kursor(b, 'Hapus ') : null;
      }, 15000, 'tombol hapus format uji');
      targetUji.click();
      const pesanBuang = await sampai(
        () => (alert().includes('Paket Smoke Uji') && alert().includes('dihapus') ? alert() : null),
        15000,
        'format uji terhapus',
      );
      const sisa = await sampai(() => (teksPaket().length === 3 ? 3 : null), 15000, 'daftar kembali tiga format');

      // Daftar kirim harus tetap bisa memilih formatnya lagi.
      tombol('Daftar Kirim').click();
      await sampai(() => (isian('Produk baris 1') ? true : null), 20000, 'kembali ke daftar kirim');
      const opsiFormat = await sampai(
        () => (pilih('Format paket baris 1') ? [...pilih('Format paket baris 1').options].map((o) => o.text.trim()) : null),
        15000,
        'pilihan format ikut kembali',
      );
      return { ok: true, judul, campuran, terpakai, bekalChip, biayaBekal, pesanPaket, masukDaftar, tolakGanda, tolakHapus, pesanBuang, sisa, opsiFormat };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_PAKET_FORMAT ' + JSON.stringify(paketFormat))
    if (!paketFormat.ok) throw new Error('tab format paket gagal: ' + paketFormat.pesan + ' ' + (paketFormat.potongan || ''))
    if (paketFormat.judul.replace(/\s+/g, '') !== 'No.FormatpaketMuatBekal1paketBiaya1paketDipakaiUbahHapus')
      throw new Error('kolom daftar format paket salah: ' + paketFormat.judul)
    if (!paketFormat.campuran.includes('1 Kardus Box 20x20x20') || !paketFormat.campuran.includes('1 Kardus Box 30x30x30'))
      throw new Error('satu format tidak boleh memakai dua dus sekaligus: ' + paketFormat.campuran)
    if (!paketFormat.campuran.includes('Rp 14.800'))
      throw new Error('biaya 1 paket campuran salah: ' + paketFormat.campuran)
    if (!paketFormat.terpakai.includes('Dus 30x30') || !paketFormat.terpakai.includes('1 baris'))
      throw new Error('format yang dipakai belum tercatat 1 baris: ' + paketFormat.terpakai)
    if (paketFormat.bekalChip !== '2 bekal')
      throw new Error('chip bekal format baru salah: ' + paketFormat.bekalChip)
    if (paketFormat.biayaBekal !== '2 bekal · Rp 7.250 per paket.')
      throw new Error('ringkasan biaya bekal salah: ' + paketFormat.biayaBekal)
    if (!paketFormat.pesanPaket.includes('muat 3 barang, bekal 2 bahan, biaya Rp 7.250 per paket'))
      throw new Error('pesan simpan format paket salah: ' + paketFormat.pesanPaket)
    if (!paketFormat.masukDaftar.includes('3 bh') || !paketFormat.masukDaftar.includes('Paket Smoke Uji'))
      throw new Error('format baru tidak tampil benar di daftar: ' + paketFormat.masukDaftar)
    if (!paketFormat.tolakGanda.includes('Dus 20x20') || !paketFormat.tolakGanda.includes('sudah ada'))
      throw new Error('penolakan nama format ganda salah: ' + paketFormat.tolakGanda)
    if (!paketFormat.tolakHapus.includes('sudah dipakai 1 baris kirim'))
      throw new Error('penolakan hapus format terpakai salah: ' + paketFormat.tolakHapus)
    if (paketFormat.sisa !== 3) throw new Error('format uji tidak hilang dari daftar')
    if (!paketFormat.opsiFormat.some((t) => t.startsWith('Dus 20x20 (muat 6 bh)')))
      throw new Error('pilihan format di daftar kirim tidak menyebut muatnya: ' + paketFormat.opsiFormat.join(' | '))
    if (paketFormat.opsiFormat.some((t) => t.includes('Paket Smoke Uji')))
      throw new Error('format yang sudah dihapus masih muncul di daftar kirim: ' + paketFormat.opsiFormat.join(' | '))

    // --- Tahap B: stok barang jadi diturunkan dari catatan, pengiriman tidak boleh minus ---
    const stokJadi = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      tombol('Produksi').click();
      const tabStok = await sampai(() => tombol('Stock barang'), 20000, 'tab Stock barang muncul');
      tabStok.click();
      const tabelStok = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Sisa stok'));
        return t && t.querySelectorAll('tbody tr').length ? t : null;
      }, 20000, 'tabel stok barang jadi muncul');
      const kolom = [...tabelStok.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      const baris = [...tabelStok.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih));
      const hitung = baris.map((b) => {
        const angkaKolom = (t) => Number(t.replace(/\\./g, '').replace(/,/g, '.'))
        return angkaKolom(b[2]) - angkaKolom(b[3]) === angkaKolom(b[4])
      });
      const barisKubah = baris.find((b) => b[1].includes('bah 20 cm'));
      const chipStok = await sampai(
        () => [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes('siap dikirim')),
        10000,
        'chip total siap dikirim muncul',
      );

      // Stok habis = bukan alasan mencatat pengiriman yang lebih besar dari isinya.
      await keKirim();
      const kalSebelum = await sampai(() => {
        const k = kalTerpilih();
        return k && kalBuah(k) === '25 bh' ? bersih(k) : null;
      }, 15000, 'kalender masih 25 buah sebelum uji stok');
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
        return k && kalBuah(k) === '25 bh' ? bersih(k) : null;
      }, 15000, 'kalender tidak bergerak setelah ditolak');
      const barisSesudah = await sampai(() => (barisKirim().length === 2 ? 2 : null), 15000, 'daftar hari itu tetap dua barang');

      return { ok: true, kolom, baris, hitung, barisKubah, chipStok, kalSebelum, kalSesudah, barisSesudah, pesanTolak };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_STOK_JADI ' + JSON.stringify(stokJadi))
    if (!stokJadi.ok) throw new Error('baca stok barang jadi gagal: ' + stokJadi.pesan + ' ' + stokJadi.potongan)
    if (stokJadi.kolom.join('|') !== 'No.|Produk|Diproduksi|Dikirim|Sisa stok')
      throw new Error('kolom stok barang jadi salah: ' + stokJadi.kolom.join('|'))
    if (stokJadi.hitung.some((x) => x !== true))
      throw new Error('sisa stok tidak sama dengan diproduksi dikurangi dikirim: ' + JSON.stringify(stokJadi.baris))
    if (!stokJadi.barisKubah || stokJadi.barisKubah.slice(1).join('|') !== "Celengan Ka'bah 20 cm|50|20|30")
      throw new Error('baris stok Ka\'bah 20 cm salah: ' + JSON.stringify(stokJadi.barisKubah))
    if (stokJadi.chipStok !== '35 buah siap dikirim') throw new Error('chip total siap dikirim salah: ' + stokJadi.chipStok)
    if (!stokJadi.pesanTolak || !stokJadi.pesanTolak.includes('tinggal 0, tidak cukup untuk mengirim 5 buah'))
      throw new Error('pengiriman di atas stok tidak ditolak dengan angka yang benar: ' + stokJadi.pesanTolak)
    if (!stokJadi.kalSesudah || stokJadi.kalSebelum !== stokJadi.kalSesudah || stokJadi.barisSesudah !== 2)
      throw new Error('pengiriman yang ditolak sempat tercatat: ' + stokJadi.kalSebelum + ' -> ' + stokJadi.kalSesudah)

    const returnCatat = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      const sebelum = {
        kayu: await stokBahan('BHN-KYU-01'),
        stiker: await stokBahan('BHN-CTK-02'),
        baud: await stokBahan('BHN-BBK-03'),
        duplex: await stokBahan('BHN-CTK-03'),
      };
      await keReturn();
      // Pindah menu = form baru, jadi kirimannya dipilih ulang lewat pencarian pembeli.
      setNilai(isian('Kiriman untuk return'), 'rina');
      const tombolKiriman = await sampai(
        () => document.querySelector('button[aria-label^="Pilih kiriman "]'),
        10000,
        'saran kiriman muncul',
      );
      tombolKiriman.click();
      const kotakTerkirim = await sampai(
        () => document.querySelector('[aria-label="Jumlah Barang terkirim"]'),
        10000,
        'jumlah barang terkirim muncul',
      );
      const terkirim = bersih(kotakTerkirim);
      // Kotaknya cuma mengingatkan, jadi tidak boleh ada isian yang bisa diketik di dalamnya.
      const terkirimBaca = kotakTerkirim.closest('.ruas').querySelector('input') === null;
      const petunjukTerkirim = bersih(kotakTerkirim.closest('.ruas').querySelector('.bantuan'));
      setNilai(isian('Jumlah barang return'), '2');
      // Komposisi produk kiriman ini harus muncul sendiri: tiap bahan × jumlah barang return.
      const komposisi = await sampai(
        () => (tabelIsi('Jumlah bahan return').length === 5 ? tabelIsi('Jumlah bahan return') : null),
        10000,
        'lima baris komposisi return muncul',
      );
      const judulKomposisi = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Jumlah bahan return'));
        return t ? [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim()) : null;
      }, 10000, 'judul kolom komposisi');

      // Triplek dan lem tetap simpan stok, stiker dibuang, baud menunggu perbaikan,
      // dan kertas duplex ditulis 0 supaya tidak dicatat sama sekali.
      setNilai(pilih("Tindakan Stiker Ka'bah Cutting 10 cm"), 'buang');
      setNilai(pilih('Tindakan Baud 3/8 x 2 cm + Mur'), 'perbaiki');
      setNilai(isian('Jumlah Kertas Duplex Motif A3 yang di-return'), '0');
      const tindakanStiker = await sampai(
        () => (pilih("Tindakan Stiker Ka'bah Cutting 10 cm").value === 'buang' ? 'buang' : null),
        10000,
        'tindakan stiker jadi buang',
      );
      const kunciDuplex = pilih('Tindakan Kertas Duplex Motif A3').disabled;
      const hasil = await sampai(
        () => (tabelIsi('Bahan dan jumlahnya').length === 3 ? tabelIsi('Bahan dan jumlahnya') : null),
        10000,
        'tabel jumlah bahan hasil return terisi tiga tindakan',
      );
      const judulHasil = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Bahan dan jumlahnya'));
        return t ? [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim()) : null;
      }, 10000, 'judul kolom hasil return');
      const pratinjau = await sampai(() => {
        const rugi = chip('Rugi Rp');
        const catat = chip('4 bahan dicatat');
        return rugi && catat ? { rugi, catat } : null;
      }, 10000, 'pratinjau return');
      setNilai(isian('Catatan return'), 'return karena tutup pecah');
      tombol('Simpan return').click();
      const pesanReturn = await sampai(() => (alert().includes('tercatat') ? alert() : null), 20000, 'return tersimpan');
      const periode = await sampai(() => {
        const kirim = [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.includes('buah dikirim'));
        const balik = chip('Return');
        const berhasil = chip('Berhasil');
        const rugi = chip('Rugi Rp');
        return kirim && balik && berhasil ? { kirim, balik, berhasil, rugi } : null;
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
      await keRejeck();
      const rejeckBaru = await sampai(() => {
        const b = barisBahan().find((x) => x.innerText.includes('Bagian dari return'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'rejeck turunan return muncul');
      return {
        ok: true, sebelum, sesudah, terkirim, terkirimBaca, petunjukTerkirim, komposisi, judulKomposisi,
        tindakanStiker, kunciDuplex, hasil, judulHasil, pratinjau, pesanReturn, periode, barisReturn, rejeckBaru,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_RETURN_CATAT ' + JSON.stringify(returnCatat))
    if (!returnCatat.ok) throw new Error('catat return gagal: ' + returnCatat.pesan + ' ' + (returnCatat.potongan || ''))
    if (returnCatat.terkirim !== '20') throw new Error('jumlah barang terkirim salah: ' + returnCatat.terkirim)
    if (!returnCatat.terkirimBaca) throw new Error('jumlah barang terkirim masih ada isian yang bisa diketik')
    if (returnCatat.petunjukTerkirim !== 'Barang yang sudah di kirim sebelum di kurangi return')
      throw new Error('petunjuk jumlah barang terkirim salah: ' + returnCatat.petunjukTerkirim)
    if (returnCatat.judulKomposisi.join('|') !== 'No.|Bahan|Jumlah bahan return|Harga|Nilai|Tindakan')
      throw new Error('kolom komposisi return salah: ' + returnCatat.judulKomposisi.join(' | '))
    if (returnCatat.judulHasil.join('|') !== 'Tindakan|Bahan dan jumlahnya|Banyak bahan|Nilai')
      throw new Error('kolom jumlah bahan hasil return salah: ' + returnCatat.judulHasil.join(' | '))
    // Dua buah Ka'bah: 0,4 lembar triplek, 4 lembar stiker, 0,013 kaleng lem, 8 set baud, 2 lembar duplex.
    if (returnCatat.komposisi[0] !== '1 | Triplek Lwp 3 mm 120x240 BHN-KYU-01 | 0,4 | Rp 42.000 / lembar | Rp 16.800 | Simpan stok')
      throw new Error('baris komposisi triplek salah: ' + returnCatat.komposisi[0])
    if (returnCatat.komposisi[2] !== '3 | Lem Fox Putih 1 kg BHN-BBK-02 | 0,013 | Rp 18.000 / kaleng | Rp 234 | Simpan stok')
      throw new Error('bahan berkemasan tidak dihitung per pecahan: ' + returnCatat.komposisi[2])
    if (returnCatat.komposisi[4] !== '5 | Kertas Duplex Motif A3 BHN-CTK-03 | 2 | Rp 900 / lembar | Rp 1.800 | Simpan stok')
      throw new Error('baris komposisi duplex sebelum ditulis salah: ' + returnCatat.komposisi[4])
    if (returnCatat.tindakanStiker !== 'buang') throw new Error('tindakan stiker tidak bisa diganti: ' + returnCatat.tindakanStiker)
    if (returnCatat.kunciDuplex !== true) throw new Error('bahan berjumlah 0 masih boleh dipilih tindakannya')
    if (returnCatat.hasil[0] !== 'Simpan stok | 0,4 lembar Triplek Lwp 3 mm 120x240 · 0,013 kaleng Lem Fox Putih 1 kg | 2 | Rp 17.034')
      throw new Error('baris simpan stok salah: ' + returnCatat.hasil[0])
    if (returnCatat.hasil[1] !== "Buang | 4 lembar Stiker Ka'bah Cutting 10 cm | 1 | Rp 7.200")
      throw new Error('baris buang salah: ' + returnCatat.hasil[1])
    if (returnCatat.hasil[2] !== 'Perbaiki | 8 set Baud 3/8 x 2 cm + Mur | 1 | Rp 2.800')
      throw new Error('baris perbaiki salah: ' + returnCatat.hasil[2])
    if (returnCatat.pratinjau.catat !== '4 bahan dicatat' || returnCatat.pratinjau.rugi !== 'Rugi Rp 7.200')
      throw new Error('pratinjau return salah: ' + JSON.stringify(returnCatat.pratinjau))
    if (
      !returnCatat.pesanReturn.includes('Return 2 buah tercatat: 2 bahan masuk stok, 1 bahan dibuang (rugi Rp 7.200), 1 bahan menunggu perbaikan')
    )
      throw new Error('pesan simpan return salah: ' + returnCatat.pesanReturn)
    if (
      returnCatat.periode.kirim !== '25 buah dikirim' ||
      returnCatat.periode.balik !== 'Return 2 buah' ||
      returnCatat.periode.berhasil !== 'Berhasil 23 buah'
    )
      throw new Error('chip periode salah: ' + JSON.stringify(returnCatat.periode))
    if (returnCatat.periode.rugi !== 'Rugi Rp 7.200') throw new Error('rugi periode salah: ' + returnCatat.periode.rugi)
    if (!returnCatat.barisReturn[2].includes('2') || !returnCatat.barisReturn[4].includes('7.200'))
      throw new Error('baris return salah: ' + returnCatat.barisReturn.join(' | '))
    if (
      !returnCatat.barisReturn[3].includes("Stiker Ka'bah Cutting 10 cm · 4 lembar · Buang") ||
      !returnCatat.barisReturn[3].includes('Baud 3/8 x 2 cm + Mur · 8 set · Perbaiki')
    )
      throw new Error('bagian return tidak tampil dengan tindakannya: ' + returnCatat.barisReturn[3])
    if (returnCatat.barisReturn[3].includes('Duplex'))
      throw new Error('bahan berjumlah nol tetap tercatat di daftar: ' + returnCatat.barisReturn[3])
    if (returnCatat.rejeckBaru[2] !== '4 lembar' || returnCatat.rejeckBaru[4] !== 'Rp 7.200')
      throw new Error('rejeck turunan return salah: ' + returnCatat.rejeckBaru.join(' | '))
    const bacaStok = (x) => Number(String(x).replace(/\./g, '').replace(',', '.'))
    // Yang dibuang netnya nol (masuk lalu dipotong rejeck); yang menunggu perbaikan tidak
    // menggeser stok sama sekali; yang berjumlah nol memang tidak dicatat.
    if (bacaStok(returnCatat.sesudah.stiker) !== bacaStok(returnCatat.sebelum.stiker))
      throw new Error('bagian buang mengubah stok stiker: ' + returnCatat.sebelum.stiker + ' -> ' + returnCatat.sesudah.stiker)
    if (returnCatat.sesudah.baud !== returnCatat.sebelum.baud)
      throw new Error('bahan menunggu perbaikan menggeser stok baud: ' + returnCatat.sebelum.baud + ' -> ' + returnCatat.sesudah.baud)
    if (returnCatat.sesudah.duplex !== returnCatat.sebelum.duplex)
      throw new Error('bahan berjumlah nol ikut masuk stok: ' + returnCatat.sebelum.duplex + ' -> ' + returnCatat.sesudah.duplex)
    if (bacaStok(returnCatat.sesudah.kayu) !== bacaStok(returnCatat.sebelum.kayu) + 0.4)
      throw new Error('bagian masuk stok tidak menambah 0,4 lembar triplek: ' + returnCatat.sebelum.kayu + ' -> ' + returnCatat.sesudah.kayu)

    await tunggu(900)
    await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await keReturn();
      await sampai(() => (teks().includes('return karena tutup pecah') ? true : null), 15000, 'daftar return terlihat');
      // Layarnya direkam dengan form yang sedang diisi: komposisinya muncul sendiri dan
      // tabel hasil returnnya sudah terhitung. Tidak ada yang disimpan di langkah ini.
      setNilai(isian('Kiriman untuk return'), 'rina');
      const tombolKiriman = await sampai(
        () => document.querySelector('button[aria-label^="Pilih kiriman "]'),
        10000,
        'saran kiriman muncul lagi',
      );
      tombolKiriman.click();
      setNilai(isian('Jumlah barang return'), '2');
      const limaBaris = await sampai(
        () => (tabelIsi('Jumlah bahan return').length === 5 ? tabelIsi('Jumlah bahan return') : null),
        10000,
        'lima baris komposisi return muncul lagi',
      );
      setNilai(pilih("Tindakan Stiker Ka'bah Cutting 10 cm"), 'buang');
      setNilai(pilih('Tindakan Baud 3/8 x 2 cm + Mur'), 'perbaiki');
      setNilai(isian('Jumlah Kertas Duplex Motif A3 yang di-return'), '0');
      const tigaHasil = await sampai(
        () => (tabelIsi('Bahan dan jumlahnya').length === 3 ? true : null),
        10000,
        'tabel hasil return terisi lagi',
      );
      return { limaBaris: limaBaris.length, tigaHasil };
    })()`)
    await tunggu(700)
    await geserBingkai(jendela)
    const gambarReturn = await jendela.webContents.capturePage()
    const pngReturn = gambarReturn.toPNG()
    const keluarReturn = keluar.replace(/\.png$/i, '-return.png')
    if (pngReturn.length > 1000) fs.writeFileSync(keluarReturn, pngReturn)
    console.log('SMOKE_DEMO_LAYAR_RETURN ' + keluarReturn + ' ukuran=' + pngReturn.length)

    const returnKunci = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await keRejeck();
      const target = await sampai(() => barisBahan().find((x) => x.innerText.includes('Bagian dari return')), 15000, 'baris rejeck turunan');
      kursor(target, 'Ubah catatan').click();
      const kotakJumlah = await sampai(() => isian('Jumlah bahan rejeck'), 10000, 'form perbaikan terbuka');
      setNilai(kotakJumlah, '5');
      tombol('Simpan perubahan').click();
      const tolakUbah = await sampai(() => (alert().includes('bagian dari Data Return') ? alert() : null), 15000, 'perbaikan rejeck turunan ditolak');

      await keKirim();
      // Barisnya tidak bisa diubah selama catatan returnnya masih ada, dan harinya pun belum
      // boleh dihapus — dua-duanya ditolak dengan pesan yang sama.
      setNilai(isian('Jumlah buah baris 1'), '21');
      tombol('Simpan perubahan').click();
      const tolakJumlah = await sampai(() => (alert().includes('sudah punya catatan return') ? alert() : null), 15000, 'perbaikan jumlah baris ber-return ditolak');
      tombol('Batal').click();
      const jumlahPulang = await sampai(() => (isian('Jumlah buah baris 1').value === '20' ? '20' : null), 10000, 'jumlah kembali seperti yang tersimpan');
      // Rekap ikut berubah: 2 buah return mengurangi jumlah yang berhasil, totalnya ikut turun.
      const rekapBalik = await sampai(() => (barisRekap().length === 3 ? barisRekap() : null), 15000, 'rekap tiga baris');

      const hapusHariAwal = await sampai(() => tombol('Hapus catatan hari ini'), 15000, 'tombol hapus hari muncul');
      hapusHariAwal.click();
      const tolakHapus = await sampai(() => (alert().includes('sudah punya catatan return') ? alert() : null), 15000, 'hapus hari ditolak selama ada return');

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
      const pesanHapus = await sampai(() => (alert().includes('dihapus') ? alert() : null), 15000, 'return terhapus');
      const chipsSesudah = await sampai(() => {
        const berhasil = chip('Berhasil');
        return berhasil === 'Berhasil 25 buah' ? { berhasil, balik: chip('Return') } : null;
      }, 15000, 'berhasil kembali 25 buah');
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
      const hapusHariLagi = await sampai(() => tombol('Hapus catatan hari ini'), 15000, 'hapus hari boleh lagi');
      hapusHariLagi.click();
      const pesanHari = await sampai(() => (alert().includes('dihapus') ? alert() : null), 15000, 'catatan hari itu terhapus');
      const kalKosong = await sampai(() => {
        const k = kalTerpilih();
        return k && !kalBuah(k) ? k.getAttribute('aria-label') : null;
      }, 15000, 'kalender kosong lagi');
      const chipKosong = await sampai(() => {
        const total = chip('0 buah minggu ini');
        const hari = chip('0 hari ada kirim');
        return total && hari ? { total, hari } : null;
      }, 15000, 'chip minggu kembali nol');
      const formKosongLagi = await sampai(
        () => (barisKirim().length === 1 && isian('Jumlah buah baris 1').value === '' ? 1 : null),
        15000,
        'form kembali satu baris kosong',
      );
      // Hari yang dihapus mengembalikan seluruh bekal packing persis seperti sebelum kirim.
      const packingPulang = await stokPacking();
      await keKirim();
      return {
        ok: true, tolakUbah, tolakJumlah, jumlahPulang, tolakHapus, chipsSebelumHapus, pesanHapus, chipsSesudah, kayu, kosong,
        turunanHilang, pesanHari, kalKosong, chipKosong, formKosongLagi, packingPulang, rekapBalik,
      };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_RETURN_KUNCI ' + JSON.stringify(returnKunci))
    if (!returnKunci.ok) throw new Error('kunci return gagal: ' + returnKunci.pesan + ' ' + (returnKunci.potongan || ''))
    if (!returnKunci.tolakUbah.includes('Perbaikinya lewat Data Return'))
      throw new Error('pesanan perbaikan rejeck turunan salah: ' + returnKunci.tolakUbah)
    if (!returnKunci.tolakJumlah.includes('Hapus catatan return-nya dulu'))
      throw new Error('pesan perbaikan jumlah baris salah: ' + returnKunci.tolakJumlah)
    if (returnKunci.jumlahPulang !== '20') throw new Error('Batal tidak mengembalikan jumlah baris: ' + returnKunci.jumlahPulang)
    if (!returnKunci.tolakHapus.includes('Hapus catatan return-nya dulu'))
      throw new Error('pesan hapus hari ditolak salah: ' + returnKunci.tolakHapus)
    if (returnKunci.chipsSebelumHapus.berhasil !== 'Berhasil 23 buah')
      throw new Error('chip sebelum hapus salah: ' + JSON.stringify(returnKunci.chipsSebelumHapus))
    if (!returnKunci.pesanHapus.includes('Stok dan rugi rejecknya kembali'))
      throw new Error('pesan hapus return salah: ' + returnKunci.pesanHapus)
    if (returnKunci.chipsSesudah.balik !== 'Return 0 buah') throw new Error('chip balik setelah hapus salah: ' + JSON.stringify(returnKunci.chipsSesudah))
    if (returnKunci.kayu !== returnCatat.sebelum.kayu)
      throw new Error('stok triplek tidak kembali persis: ' + returnCatat.sebelum.kayu + ' -> ' + returnKunci.kayu)
    if (returnKunci.turunanHilang !== true) throw new Error('rejeck turunan return tidak ikut hilang')
    if (!returnKunci.pesanHari.includes('Catatan kirim')) throw new Error('pesan hapus hari salah: ' + returnKunci.pesanHari)
    if (!returnKunci.kalKosong.includes('belum ada kirim')) throw new Error('kalender tidak kembali kosong: ' + returnKunci.kalKosong)
    if (returnKunci.chipKosong.total !== '0 buah minggu ini' || returnKunci.chipKosong.hari !== '0 hari ada kirim')
      throw new Error('chip minggu tidak kembali nol: ' + JSON.stringify(returnKunci.chipKosong))
    if (returnKunci.formKosongLagi !== 1) throw new Error('form hari tidak kembali kosong setelah hapus')
    if (!returnKunci.rekapBalik) throw new Error('rekap tidak muncul setelah return')
    if (returnKunci.rekapBalik.length !== 3 || returnKunci.rekapBalik[0].length !== 6)
      throw new Error('bentuk rekap setelah return salah: ' + JSON.stringify(returnKunci.rekapBalik))
    if (returnKunci.rekapBalik[0][5] !== '2' || returnKunci.rekapBalik[2][5] !== '2')
      throw new Error('rekap tidak mencatat jumlah return: ' + JSON.stringify(returnKunci.rekapBalik))
    const packingSemula = { 'PKG-DUS-01': '150', 'PKG-DUS-02': '90', 'PKG-BLB-01': '120', 'PKG-LKB-01': '18', 'PKG-LBL-01': '6' }
    for (const [kode, awal] of Object.entries(packingSemula)) {
      if (returnKunci.packingPulang[kode] !== awal)
        throw new Error('stok bahan packing ' + kode + ' tidak kembali setelah hari dihapus: ' + returnKunci.packingPulang[kode] + ' seharusnya ' + awal)
    }

    const packingTab = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Daftar Bahan').click();
      await sampai(() => pilih('Kategori bahan'), 20000, 'tab bahan barang terbuka');
      const tabAwal = bersih(document.querySelector('.segmen button[aria-pressed="true"]'));
      const kolomBarang = [...document.querySelectorAll('table.tabel thead th')].map((th) => th.textContent.trim());

      tombol('Input Bahan Packing').click();
      await sampai(() => pilih('Kategori bahan packing'), 20000, 'tab bahan packing terbuka');
      const awal = await sampai(() => (barisBahan().length ? barisBahan().map((b) => [...b.children].map(bersih)) : null), 15000, 'daftar packing termuat');
      const kolomPacking = [...document.querySelectorAll('table.tabel thead th')].map((th) => th.textContent.trim());
      const opsiKategori = [...pilih('Kategori bahan packing').options].map((o) => o.value);
      const tanpaCaraPakai = !pilih('Cara pakai bahan') && !isian('Produk per kemasan');

      // Mekanisme inputnya sama persis dengan bahan barang: pilih kategori, tulis, simpan.
      setNilai(pilih('Kategori bahan packing'), 'Dus');
      setNilai(isian('Nama barang'), 'Packing Smoke');
      setNilai(isian('Kode barang'), 'PKG-SMOKE-01');
      setNilai(isian('Harga bahan packing'), '2.000');
      setNilai(isian('Kuantitas bahan packing'), '7');
      setNilai(isian('Satuan bahan packing'), 'lembar');
      tombol('Simpan').click();
      const pesanSimpan = await sampai(() => {
        const a = document.querySelector('[role="alert"]');
        return a && a.innerText.includes('masuk daftar bahan packing') ? a.innerText.replace(/\\s+/g, ' ').trim() : null;
      }, 15000, 'bahan packing tersimpan');
      const barisBaru = await sampai(() => {
        if (barisBahan().length !== awal.length + 1) return null;
        const b = barisBahan().find((x) => x.innerText.includes('PKG-SMOKE-01'));
        return b ? [...b.children].map(bersih) : null;
      }, 15000, 'baris packing baru muncul');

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
      const target = await sampai(() => barisBahan().find((x) => x.innerText.includes('PKG-SMOKE-01')), 15000, 'baris packing uji');
      target.querySelector('button[aria-label^="Hapus"]').click();
      const bersihLagi = await sampai(() => (barisBahan().length === awal.length ? barisBahan().length : null), 15000, 'baris packing uji terhapus');
      return { ok: true, tabAwal, kolomBarang, kolomPacking, opsiKategori, tanpaCaraPakai, awal, barisBaru, pesanSimpan, pesanGanda, bocor, bersihLagi };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_PACKING_TAB ' + JSON.stringify(packingTab))
    if (!packingTab.ok) throw new Error('tab bahan packing gagal: ' + packingTab.pesan + ' ' + (packingTab.potongan || ''))
    if (packingTab.tabAwal !== 'Input Bahan Barang')
      throw new Error('Daftar Bahan tidak dibuka di tab bahan barang: ' + packingTab.tabAwal)
    if (packingTab.awal.length !== 5)
      throw new Error('contoh bahan packing setelah pemisahan salah: ' + packingTab.awal.map((b) => b[2]).join(','))
    if (!packingTab.awal.every((b) => b[2].startsWith('PKG-')))
      throw new Error('daftar packing berisi kode bahan: ' + packingTab.awal.map((b) => b[2]).join(','))
    if (packingTab.kolomPacking.join('|') !== 'No.|Kategori|Kode|Nama Barang|Harga (Rp)|Kuantitas|Satuan|Ubah|Hapus')
      throw new Error('kolom daftar packing salah: ' + packingTab.kolomPacking.join('|'))
    if (packingTab.kolomBarang.join('|') !== 'No.|Kategori|Kode|Nama Barang|Harga (Rp)|Kuantitas|Satuan|Cara pakai|Isi per satuan|Ubah|Hapus')
      throw new Error('kolom daftar bahan berubah: ' + packingTab.kolomBarang.join('|'))
    if (packingTab.tanpaCaraPakai !== true) throw new Error('form packing masih punya kolom cara pakai/takaran bahan')
    if (packingTab.opsiKategori.join(',') !== '+tambah,Dus,Label,Pelindung,Perekat')
      throw new Error('kategori packing salah: ' + packingTab.opsiKategori.join(','))
    if (!packingTab.pesanSimpan.includes('Packing Smoke')) throw new Error('pesan simpan packing salah: ' + packingTab.pesanSimpan)
    if (packingTab.barisBaru[1] !== 'Dus' || packingTab.barisBaru[4] !== '2.000' || packingTab.barisBaru[5] !== '7')
      throw new Error('baris packing baru salah: ' + packingTab.barisBaru.join(' | '))
    if (!packingTab.pesanGanda) throw new Error('kode packing ganda bisa disimpan')
    if (packingTab.bocor.kode || packingTab.bocor.dus)
      throw new Error('bahan packing bocor ke daftar bahan barang: ' + JSON.stringify(packingTab.bocor))
    if (packingTab.bersihLagi !== 5) throw new Error('bahan packing uji tidak terhapus: ' + packingTab.bersihLagi)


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
        if (document.body.innerText.includes('Resin Epoxy Set 1 kg')) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return {
        adaContoh: document.body.innerText.includes('Resin Epoxy Set 1 kg'),
        adaUji: document.body.innerText.includes('BHN-SMOKE-01') || document.body.innerText.includes('Bahan Smoke Dua Baru'),
        baris: document.querySelectorAll('tbody tr').length,
        kategori: [...document.querySelectorAll('select[aria-label="Kategori bahan"] option')].map((o) => o.value),
        simpanan: !!localStorage.getItem('namu-demo-v1'),
      };
    })()`)
    console.log('SMOKE_DEMO_RESET ' + JSON.stringify(reset))
    if (!reset.adaContoh) throw new Error('data contoh tidak kembali setelah reset')
    if (reset.adaUji) throw new Error('bahan uji masih ada setelah reset')
    if (reset.baris !== 11) throw new Error('daftar contoh setelah reset tidak lengkap: ' + reset.baris)
    if (reset.kategori.join(',') !== '+tambah,Bahan Baku,Cetak,Kaleng,Kayu') {
      throw new Error('kategori uji masih ada setelah reset: ' + reset.kategori.join(','))
    }
    const produksiReset = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Produksi').click();
      await sampai(() => (isian('Nama template') ? true : null), 20000, 'tab template muncul setelah reset');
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
    if (produksiReset.daftar !== '3 template') throw new Error('daftar template setelah reset salah: ' + produksiReset.daftar)
    if (produksiReset.opsi.length !== 4 || !produksiReset.opsi.includes("Celengan Ka'bah 20 cm") || !produksiReset.opsi.includes('Celengan Kaleng Motif'))
      throw new Error('daftar template setelah reset salah: ' + produksiReset.opsi.join(', '))
    if (produksiReset.catatan !== '0 catatan')
      throw new Error('riwayat produksi tidak ikut dibersihkan saat reset: ' + produksiReset.catatan)
    if (produksiReset.stokKayu !== '25')
      throw new Error('stok triplek contoh tidak kembali setelah reset: ' + produksiReset.stokKayu)

    const rejeckReset = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      tombol('Data Rejeck Bahan').click();
      const kosong = await sampai(
        () => (teks().includes('Belum ada bahan rejeck') ? [...document.querySelectorAll('.chip')].map(bersih).find((t) => t.startsWith('Rugi bulan ini')) : null),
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
        return b ? bersih([...b.children][8]) : null;
      }, 20000, 'takaran biji paku setelah reset');
      return { kosong, stokPaku, takaran };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_REJECK_RESET ' + JSON.stringify(rejeckReset))
    if (rejeckReset.ok === false) throw new Error('daftar rejeck setelah reset gagal: ' + rejeckReset.pesan)
    if (rejeckReset.kosong !== 'Rugi bulan ini Rp 0')
      throw new Error('catatan rejeck tidak ikut dibersihkan saat reset: ' + rejeckReset.kosong)
    if (rejeckReset.stokPaku !== '12') throw new Error('stok paku tidak kembali setelah reset: ' + rejeckReset.stokPaku)
    if (rejeckReset.takaran !== '320 biji')
      throw new Error('takaran biji paku tidak tampil di daftar bahan: ' + rejeckReset.takaran)

    const kirimReset = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      ${navigasi}
      await keKirim();
      const kosong = await sampai(() => {
        const total = chip('0 buah minggu ini');
        const hari = chip('0 hari ada kirim');
        const tanpa = kalHari().every((b) => !kalBuah(b));
        return total && hari && tanpa ? { total, hari } : null;
      }, 20000, 'kalender kosong setelah reset');
      tombol('Data Return').click();
      const nol = await sampai(() => {
        const kirim = chip('0 buah dikirim');
        const balik = chip('Return 0 buah');
        const berhasil = chip('Berhasil 0 buah');
        return kirim && balik && berhasil ? { kirim, balik, berhasil } : null;
      }, 20000, 'chip return nol setelah reset');
      return { ok: true, kosong, nol };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e), potongan: document.body.innerText.slice(-400) }))`)
    console.log('SMOKE_DEMO_KIRIM_RESET ' + JSON.stringify(kirimReset))
    if (kirimReset.ok === false) throw new Error('Data Pengiriman/Return setelah reset gagal: ' + kirimReset.pesan)
    if (!kirimReset.kosong) throw new Error('daftar pengiriman tidak ikut dibersihkan saat reset')
    if (!kirimReset.nol) throw new Error('chip return tidak kembali nol setelah reset: ' + JSON.stringify(kirimReset.nol))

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
      throw new Error('halaman daftar bahan tidak muncul. alert=' + info.alert + ' form=' + info.form)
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
        throw new Error('waktu habis: ' + label);
      }
      const setNilai = (el, nilai) => {
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, nilai);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      const tombol = (label) => [...document.querySelectorAll('button')].find((b) => b.innerText.trim().includes(label));
      const isian = (nama) => document.querySelector('input[aria-label="' + nama + '"]');
      const pilih = (nama) => document.querySelector('select[aria-label="' + nama + '"]');
      const barisBahan = () => [...document.querySelectorAll('tbody tr')];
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
    return fn(e, ...args)
  })
}

/**
 * Build demo selalu dibuka sebagai lembar kosong: simpanan localStorage dari
 * kunjungan sebelumnya dibuang sebelum jendela dibuat, jadi yang muncul selalu
 * data contoh yang utuh. Dibersihkan di awal, bukan saat ditutup, supaya jendela
 * yang dimatikan paksa atau crash tidak meninggalkan sisa.
 */
async function bersihkanDataDemo() {
  await session.defaultSession.clearStorageData({ storages: ['localstorage'] })
  const akar = await akarAtauGagal(app.getPath('userData'))
  for (const nama of ['foto', 'cadangan']) {
    await fsp.rm(path.join(akar, nama), { recursive: true, force: true })
  }
  await pastikanFolder(akar)
  return akar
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
  if (DEMO) {
    await bersihkanDataDemo()
  }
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
