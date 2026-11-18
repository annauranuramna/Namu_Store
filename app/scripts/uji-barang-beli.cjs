// Jalankan: npx electron scripts/uji-barang-beli.cjs (setelah npm run build:demo).
// Menggunakan aplikasi sebenarnya dengan profil demo terpisah, bukan data pengguna.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'namu-uji-beli-'))
process.env.NAMU_DEMO = '1'
process.env.NAMI_DEMO_GUDANG = '1'
process.env.PORTABLE_EXECUTABLE_DIR = profil
const folderGambar = path.resolve(__dirname, '../../tangkapan-layar')
fs.mkdirSync(folderGambar, { recursive: true })
const timer = setTimeout(() => { console.error('GAGAL: batas waktu uji'); app.exit(1) }, 90000)

app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code)
    const tunggu = async (code, label) => {
      const akhir = Date.now() + 10000
      while (Date.now() < akhir) {
        const nilai = await js(code)
        if (nilai) return nilai
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
      throw new Error(`Tidak muncul: ${label}`)
    }
    const tombol = async (teks) => {
      await tunggu(`!![...document.querySelectorAll('button')].find(b => (b.querySelector('.nav-label') || b).textContent.trim() === ${JSON.stringify(teks)})`, teks)
      await js(`[...document.querySelectorAll('button')].find(b => (b.querySelector('.nav-label') || b).textContent.trim() === ${JSON.stringify(teks)}).click()`)
    }
    const isi = (label, nilai) => js(`(() => {
      const e = document.querySelector('[aria-label="${label}"]');
      Object.getOwnPropertyDescriptor(e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(nilai)});
      e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    })()`)
    const kartu = (label) => js(`(() => {
      const e = [...document.querySelectorAll('.kaca-dalam .label')].find(e => e.textContent === ${JSON.stringify(label)});
      return e?.parentElement.querySelector('.angka')?.textContent.trim();
    })()`)
    const baris = (nama) => js(`(() => {
      const tr = [...document.querySelectorAll('table.tabel tbody tr')].find(e => e.children[1]?.textContent.includes(${JSON.stringify(nama)}));
      return tr ? [...tr.children].map(e => e.innerText.replace(/\\s+/g, ' ').trim()) : null;
    })()`)
    const pesan = (teks) => tunggu(`document.querySelector('[role="alert"]')?.textContent.includes(${JSON.stringify(teks)})`, teks)
    const gambar = async (nama) => {
      await js(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
      fs.writeFileSync(path.join(folderGambar, nama), (await win.webContents.capturePage()).toPNG())
    }
    try {
      await tombol('Daftar Bahan')
      // Mode dev saja: tirukan server dengan batas dua baris per respons.
      // Data dan perhitungan tetap dari klien demo sebenarnya.
      if (process.env.NAMU_UJI_BATAS === '1') {
        assert.ok(process.env.NAMI_DEV_URL, 'uji batas respons membutuhkan Vite demo')
        await js(`(async () => {
          const {supabase} = await import('/src/lib/supabase.ts');
          const proto = Object.getPrototypeOf(supabase.from('template'));
          const then = proto.then;
          proto.then = function(ok, gagal) {
            return then.call(this, hasil => ok({...hasil, data:Array.isArray(hasil.data) ? hasil.data.slice(0,2) : hasil.data}), gagal);
          };
        })()`)
      }
      await tombol('Input Barang Jadi')
      await tunggu(`!!document.querySelector('table.tabel tbody tr')`, 'data barang beli')
      assert.equal(await kartu('Modal stok'), 'Rp 2.020.000')
      assert.equal(await kartu('Nilai jual stok'), 'Rp 2.970.000')
      assert.equal(await kartu('Perkiraan untung'), 'Belum lengkap', 'harga jual kosong tidak boleh dianggap rugi')
      assert.ok((await baris('Seragam sekolah putih M'))[2].includes('Rp 60.000'), 'modal terbaru, bukan rata-rata')
      assert.ok(await js(`document.querySelector('table.tabel tfoot')?.innerText.includes('102')`), 'total stok 102')

      await js(`document.querySelector('[aria-label="Ubah Topi sekolah merah"]').click()`)
      await isi('Harga jual per barang', '25.000')
      await tombol('Simpan perubahan')
      await pesan('diperbarui')
      assert.equal(await kartu('Perkiraan untung'), 'Rp 1.250.000')
      await js(`document.querySelector('[aria-label="Ubah Topi sekolah merah"]').click()`)
      await isi('Harga jual per barang', '99.000')
      await tombol('Batal')
      assert.equal(await kartu('Nilai jual stok'), 'Rp 3.270.000', 'batal tidak menyimpan')
      await tombol('Tambah barang')
      await pesan('Nama barangnya belum diisi')
      await isi('Nama barang jadi yang dibeli', 'Barang bonus uji')
      await isi('Harga jual per barang', '10.000')
      await tombol('Tambah barang')
      await pesan('masuk daftar')
      await tombol('Catat barang masuk')
      await pesan('Jumlah yang datang harus lebih dari nol')
      await isi('Jumlah barang datang', '2')
      await isi('Harga beli per barang', '0')
      await tombol('Catat barang masuk')
      await pesan('stok jadi 2')
      const bonus = await baris('Barang bonus uji')
      assert.ok(bonus[2].startsWith('Rp 0'), 'harga beli nol adalah modal sah')
      assert.ok(bonus[4].includes('Rp 10.000') && bonus[4].includes('100,0%'), 'margin modal nol')
      assert.equal(await kartu('Perkiraan untung'), 'Rp 1.270.000')
      await isi('Jumlah barang datang', '1')
      await isi('Harga beli per barang', '15.000')
      await tombol('Catat barang masuk')
      await pesan('stok jadi 3')
      assert.ok((await baris('Barang bonus uji'))[4].includes('-Rp 5.000'), 'harga baru memperbarui untung per barang')
      assert.equal(await kartu('Modal stok'), 'Rp 2.065.000')
      assert.equal(await kartu('Perkiraan untung'), 'Rp 1.235.000')
      const simpanan = await js(`localStorage.getItem('namu-demo-v2')`)
      await js('location.reload()')
      await tombol('Daftar Bahan')
      await tombol('Input Barang Jadi')
      await tunggu(`document.body.innerText.includes('Barang bonus uji')`, 'data tersimpan setelah buka ulang')
      assert.equal(await js(`localStorage.getItem('namu-demo-v2')`), simpanan)

      const kontras = await js(`(() => {
        const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
        const rgba = (warna) => { ctx.clearRect(0,0,1,1); ctx.fillStyle=warna; ctx.fillRect(0,0,1,1); return [...ctx.getImageData(0,0,1,1).data]; };
        const lapis = (atas,bawah) => atas.slice(0,3).map((v,i)=>v*atas[3]/255+bawah[i]*(1-atas[3]/255));
        const luminansi = (rgb) => rgb.map(v => v/255).map(v => v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
        const hasil=[];
        for (const e of document.querySelectorAll('section *')) {
          if (!e.getBoundingClientRect().height || ![...e.childNodes].some(n=>n.nodeType===3 && n.textContent.trim())) continue;
          const leluhur=[]; for(let p=e;p;p=p.parentElement) leluhur.unshift(p);
          let bg=[255,255,255]; for(const p of leluhur) bg=lapis(rgba(getComputedStyle(p).backgroundColor),bg);
          const s=getComputedStyle(e), fg=lapis(rgba(s.color),bg), l1=luminansi(fg), l2=luminansi(bg);
          const rasio=(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
          const besar=parseFloat(s.fontSize)>=24 || (parseFloat(s.fontSize)>=18 && Number(s.fontWeight)>=700);
          hasil.push({teks:e.textContent.trim().slice(0,55),rasio:Number(rasio.toFixed(2)),batas:besar?3:4.5});
        }
        return {minimum:Math.min(...hasil.map(h=>h.rasio)), gagal:hasil.filter(h=>h.rasio<h.batas)};
      })()`)
      console.log('KONTRAS', JSON.stringify(kontras))
      assert.deepEqual(kontras.gagal, [], 'kontras teks halaman minimal AA')
      win.setMinimumSize(320, 500)
      for (const lebar of [1440, 1024, 768, 390]) {
        win.setContentSize(lebar, 1000)
        await tunggu(`innerWidth === ${lebar}`, 'ukuran viewport')
        await js(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`)
        const tata = await js(`(() => ({
          lebar: innerWidth,
          bocor: document.documentElement.scrollWidth > innerWidth,
          form: [...document.querySelectorAll('form')].map(e => getComputedStyle(e).gridTemplateColumns),
          target: [...document.querySelectorAll('section button, section input, section select')].filter(e => e.getBoundingClientRect().height > 0).map(e => ({label:e.getAttribute('aria-label') || e.textContent.trim(), tinggi:e.getBoundingClientRect().height})),
          font: getComputedStyle(document.body).fontFamily,
        }))()`)
        assert.equal(tata.bocor, false, `overflow halaman ${lebar}`)
        if (lebar === 390) assert.ok(tata.target.every(e => e.tinggi >= 44), JSON.stringify(tata.target))
        console.log('LAYOUT', JSON.stringify(tata))
        await gambar(`barang-beli-${lebar}.png`)
        if (lebar === 390 || lebar === 1440) {
          await js(`document.querySelector('table.tabel').scrollIntoView({block:'start',behavior:'instant'})`)
          await gambar(`barang-beli-tabel-${lebar}.png`)
          await js(`document.querySelector('section:last-of-type form').scrollIntoView({block:'start',behavior:'instant'})`)
          await gambar(`barang-beli-datang-${lebar}.png`)
          await js('window.scrollTo(0,0)')
        }
      }
      await js(`document.querySelector('[aria-label="Nama barang jadi yang dibeli"]').focus()`)
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' })
      const fokus = await tunggu(`document.activeElement?.getAttribute('aria-label') === 'Harga jual per barang'`, 'navigasi Tab')
      assert.equal(fokus, true)
      assert.notEqual(await js(`getComputedStyle(document.activeElement).boxShadow`), 'none', 'fokus terlihat')
      if (process.env.NAMU_UJI_BATAS === '1') {
        await js(`(async () => {
          const {supabase} = await import('/src/lib/supabase.ts');
          const proto = Object.getPrototypeOf(supabase.from('produksi')), then = proto.then;
          proto.then = function(ok, gagal) {
            if (this.tabel === 'produksi') return Promise.resolve({data:null,error:{message:'Failed to fetch'}}).then(ok,gagal);
            return then.call(this,ok,gagal);
          };
        })()`)
        await isi('Nama barang jadi yang dibeli', 'Uji galat baca')
        await tombol('Tambah barang')
        await pesan('Riwayat harga beli gagal dimuat')
        console.log('GALAT LULUS: kegagalan baca tidak tertimpa pesan sukses simpan')
      }
      console.log('SEMUA LULUS: ringkasan, harga kosong/nol, ubah/batal, validasi, harga terbaru, persistensi, layout, keyboard')
      clearTimeout(timer)
      app.exit(0)
    } catch (e) {
      console.error('GAGAL', e)
      await gambar('barang-beli-gagal.png')
      clearTimeout(timer)
      app.exit(1)
    }
  })
})
require('../electron/main.cjs')
