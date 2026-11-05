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
    if (awal.menu.length !== 2 || !awal.menu[0].includes('Daftar Bahan') || !awal.menu[1].includes('Produksi')) {
      throw new Error('menu samping bukan Daftar Bahan + Produksi: ' + JSON.stringify(awal.menu))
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
    if (isi.nilaiOpsi.slice(1).join(',') !== 'Bahan Baku,Cetak,Kaleng,Kayu,Kemasan') {
      throw new Error('isi dropdown kategori salah: ' + JSON.stringify(isi.nilaiOpsi))
    }
    const barisText = isi.kolom.join(' | ')
    if (!/Kaleng/.test(barisText) || !/BHN-SMOKE-01/.test(barisText)) throw new Error('kolom bahan tidak lengkap: ' + barisText)
    if (!/3\.500/.test(barisText)) throw new Error('harga 3.500 tidak terbaca sebagai rupiah: ' + barisText)
    if (!/Bahan Smoke/.test(barisText) || !/\| 24 \|/.test(barisText)) throw new Error('nama atau kuantitas salah tampil: ' + barisText)
    if (!/\| lembar \|/.test(barisText)) throw new Error('satuan bahan tidak tampil di daftar: ' + barisText)
    if (!isi.kategoriTahan || !isi.formKosong) throw new Error('setelah simpan kategori tidak ditahan atau form tidak bersih: ' + JSON.stringify(isi))
    if (isi.jumlahBaris !== 15) throw new Error('jumlah baris daftar bahan salah: ' + isi.jumlahBaris)
    if (!isi.palingAtas) throw new Error('bahan baru tidak muncul paling atas')
    if (!isi.pesanSimpan) throw new Error('pesan tersimpan tidak muncul')
    if (!isi.gandaKategori) throw new Error('kategori kembar beda huruf besar diterima')
    if (isi.barisSebelumGanda !== 14) throw new Error('kategori ganda ikut menambah bahan: ' + isi.barisSebelumGanda)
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
    if (kurang.jumlahBaris !== 15) throw new Error('kode ganda menambah baris baru: ' + kurang.jumlahBaris)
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
    if (ubah.barisSaatGanda !== 15) throw new Error('kode kembar saat ubah mengubah jumlah baris: ' + ubah.barisSaatGanda)
    if (!ubah.diperbarui) throw new Error('pesan sudah diperbarui tidak muncul')
    if (!/BHN-SMOKE-02/.test(ubah.kolomBaru) || !/7,5/.test(ubah.kolomBaru) || !/karung/.test(ubah.kolomBaru)) {
      throw new Error('hasil ubah tidak tersimpan: ' + ubah.kolomBaru)
    }
    if (!ubah.balikTambah || ubah.sisaLama) throw new Error('selesai ubah tidak kembali ke mode tambah: ' + JSON.stringify(ubah))
    if (!ubah.takaranMuncul) throw new Error('kolom takaran tidak muncul saat cara pakai diubah ke kemasan')
    if (!ubah.takaranKosong) throw new Error('bahan kemasan tanpa takaran bisa disimpan')
    if (ubah.barisSaatTakaranKosong !== 15) throw new Error('takaran yang ditolak mengubah daftar: ' + ubah.barisSaatTakaranKosong)
    if (!ubah.caraTersimpan) throw new Error('takaran bahan kemasan tidak tampil di daftar: ' + ubah.caraTersimpan)
    if (!ubah.batalBersih) throw new Error('tombol Batal tidak mengosongkan form')
    if (ubah.jumlahBaris !== 15) throw new Error('jumlah baris setelah ubah salah: ' + ubah.jumlahBaris)
    if (ubah.tombolUbah !== 15) throw new Error('tombol Ubah tidak ada di setiap baris: ' + ubah.tombolUbah)

    const muatTahan = new Promise((r) => jendela.webContents.once('did-finish-load', r))
    await jendela.webContents.reload()
    await Promise.race([muatTahan, tunggu(20000)])
    const tahan = await jendela.webContents.executeJavaScript(`(async () => {
      ${alat}
      const ada = await sampai(() => (document.body.innerText.includes('Bahan Smoke Dua Baru') ? true : null), 20000, 'bahan uji tetap ada setelah muat ulang');
      await sampai(() => (barisBahan().length === 15 ? true : null), 8000, 'daftar bahan lengkap');
      const kategoriBaruTahan = await sampai(
        () => ([...pilih('Kategori bahan').options].some((o) => o.value === 'Smoke') ? true : null),
        10000,
        'kategori Smoke tetap ada setelah muat ulang',
      );
      return { ok: Boolean(ada && kategoriBaruTahan), jumlahBaris: barisBahan().length };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO TAHAN ' + JSON.stringify(tahan))
    if (!tahan.ok) throw new Error('data bahan atau kategori tidak bertahan setelah muat ulang: ' + tahan.pesan)
    if (tahan.jumlahBaris !== 15) throw new Error('jumlah baris setelah muat ulang salah: ' + tahan.jumlahBaris)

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
          stok: ['BHN-KYU-01', 'BHN-CTK-02', 'BHN-BBK-02', 'BHN-BBK-03', 'BHN-CTK-03', 'BHN-KMS-03'].map((k) => k + '=' + stok(k)),
          produksi: (s.produksi || []).map((p) => p.template_nama + '/' + p.jumlah + '/' + p.hpp_buah + '/' + p.hpp_total),
          rinci: (s.produksi_bahan || []).map((r) => [r.bahan_nama, r.terpakai, r.biaya].join('~')).slice(-6),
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
        return c.includes('HPP 1 produk Rp 16.920') && c.includes('Total HPP Rp 846.000') ? c : null;
      }, 15000, "pratinjau HPP template Ka'bah muncul");
      const barisPratinjau = await sampai(() => {
        const t = [...document.querySelectorAll('table.tabel')].find((x) => x.textContent.includes('Sisa di gudang'));
        const b = t ? [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(bersih).join(' | ')) : [];
        return b.length === 6 ? b : null;
      }, 15000, 'enam bahan simulasi muncul di pratinjau');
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
        return b.disabled && merah.length === 1 && sisa.length === 2 ? { merah, sisa } : null;
      }, 15000, 'pratinjau menolak 200 produk');
      const sesudahTolak = baca();

      return { ok: true, opsi, chipCatat, barisPratinjau, tercatat, sesudah50, tolak, sesudahTolak };
    })().catch((e) => ({ ok: false, pesan: String((e && e.message) || e) }))`)
    console.log('SMOKE_DEMO_SIMULASI_KUBAH ' + JSON.stringify(kubah))
    if (!kubah.ok) throw new Error('simulasi produksi Ka\'bah gagal: ' + kubah.pesan)
    if (!kubah.chipCatat.includes('HPP 1 produk Rp 16.920'))
      throw new Error('HPP per produk simulasi salah: ' + kubah.chipCatat.join(' / '))
    if (!kubah.barisPratinjau[2].includes('Lem Fox Putih 1 kg') || !kubah.barisPratinjau[2].includes('1 kaleng untuk 150 produk'))
      throw new Error('lem takaran tidak tampil dengan takaran dari bahan: ' + kubah.barisPratinjau[2])
    if (!/Lem Fox Putih 1 kg 1 kaleng untuk 150 produk \| 0,333 kaleng \| 8 kaleng \| Rp 6\.000/.test(kubah.barisPratinjau[2]))
      throw new Error('potongan lem per 50 produk salah: ' + kubah.barisPratinjau[2])
    if (!/Triplek Lwp 3 mm 120x240 \| 10 lembar \| 25 lembar \| Rp 420\.000/.test(kubah.barisPratinjau[0]))
      throw new Error('baris triplek salah: ' + kubah.barisPratinjau[0])
    if (!/Kardus Box 20x20x20 \| 50 buah \| 150 buah \| Rp 125\.000/.test(kubah.barisPratinjau[5]))
      throw new Error('baris kardus salah: ' + kubah.barisPratinjau[5])
    if (kubah.tercatat !== "Celengan Ka'bah 20 cm 50 buah tercatat. HPP 1 buah Rp 16.920, total Rp 846.000. Stok bahan sudah dipotong.")
      throw new Error('pesan produksi simulasi salah: ' + kubah.tercatat)
    if (kubah.sesudah50.stok.join(',') !== 'BHN-KYU-01=15,BHN-CTK-02=500,BHN-BBK-02=7.667,BHN-BBK-03=1000,BHN-CTK-03=350,BHN-KMS-03=100')
      throw new Error('stok simulasi tidak terpotong benar: ' + kubah.sesudah50.stok.join(','))
    if (kubah.sesudah50.produksi.join('|') !== 'Celengan Smoke/10/12083.33/120833.33|Celengan Ka\'bah 20 cm/50/16920/846000')
      throw new Error('riwayat produksi simulasi salah: ' + kubah.sesudah50.produksi.join('|'))
    if (kubah.sesudah50.rinci.join(' // ') !==
      "Triplek Lwp 3 mm 120x240~10~420000 // Stiker Ka'bah Cutting 10 cm~100~180000 // Lem Fox Putih 1 kg~0.333~6000 // Baud 3/8 x 2 cm + Mur~200~70000 // Kertas Duplex Motif A3~50~45000 // Kardus Box 20x20x20~50~125000")
      throw new Error('rincian bahan simulasi salah: ' + kubah.sesudah50.rinci.join(' // '))
    if (kubah.tolak.merah.join(' / ') !== '2 bahan kurang — lengkapi dulu')
      throw new Error('peringatan bahan kurang simulasi salah: ' + kubah.tolak.merah.join(' / '))
    if (kubah.tolak.sisa.join(' / ') !== '15 lembar (kurang 25) / 100 buah (kurang 100)')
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
    if (tolakHapus.jumlahBaris !== 15) throw new Error('hapus yang ditolak mengubah daftar: ' + tolakHapus.jumlahBaris)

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
    if (hapus.jumlahBaris !== 13) throw new Error('jumlah baris setelah hapus salah: ' + hapus.jumlahBaris)
    if (!hapus.pesan) throw new Error('pesan hapus tidak muncul')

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
    if (reset.baris !== 13) throw new Error('daftar contoh setelah reset tidak lengkap: ' + reset.baris)
    if (reset.kategori.join(',') !== '+tambah,Bahan Baku,Cetak,Kaleng,Kayu,Kemasan') {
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
