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
      assert.equal(await js(`document.querySelectorAll('.input-barang-jadi form').length`), 1, 'pendaftaran dan pembelian harus satu form')
      assert.equal(await js(`[...document.querySelectorAll('.input-barang-jadi h2')].some(h => h.textContent.includes('Barang datang'))`), false, 'panel barang datang sudah tidak ada')
      assert.deepEqual(
        await js(`[...document.querySelectorAll('.tabel-barang-beli thead th')].map(e => e.textContent.trim())`),
        ['No.', 'Nama barang', 'Varian', 'Jumlah', 'Satuan', 'HPP', 'Harga jual', 'Untung', 'Tanggal', 'Aksi'],
      )
      assert.equal(await kartu('Modal stok'), 'Rp 2.020.000')
      assert.equal(await kartu('Nilai jual stok'), 'Rp 2.970.000')
      assert.equal(await kartu('Perkiraan untung'), 'Belum lengkap', 'harga jual kosong tidak boleh dianggap rugi')
      const seragam = await baris('Seragam sekolah putih')
      assert.equal(seragam[2], 'M', 'varian tampil di kolomnya sendiri')
      assert.equal(seragam[3], '20', 'jumlah = stok tersisa')
      assert.equal(seragam[4], 'pcs')
      assert.ok(seragam[5].includes('Rp 60.000'), 'HPP terbaru, bukan rata-rata')
      assert.match(seragam[8], /^\d{2}\/\d{2}\/\d{4}$/, 'tanggal pembelian terakhir tampil')
      assert.equal((await baris('Kaos kaki sekolah putih'))[4], 'pasang')
      assert.ok(await js(`document.querySelector('table.tabel tfoot')?.innerText.includes('102')`), 'total stok 102')

      // Urutan diturunkan manual dari data contoh: stok 12/20/30/40, HPP 15.000/60.000/8.000/10.000.
      const urutanNama = () => js(`[...document.querySelectorAll('.tabel-barang-beli tbody tr')].map(tr => tr.children[1].childNodes[0].textContent.trim())`)
      const klikJudul = (teks) => js(`[...document.querySelectorAll('.tabel-barang-beli thead .urut-judul')].find(b => b.textContent.trim() === ${JSON.stringify(teks)}).click()`)
      const abjad = ['Dasi sekolah merah', 'Kaos kaki sekolah putih', 'Seragam sekolah putih', 'Topi sekolah merah']
      assert.deepEqual(await urutanNama(), abjad, 'awal A-Z')
      await klikJudul('Jumlah')
      assert.deepEqual(await urutanNama(), ['Topi sekolah merah', 'Seragam sekolah putih', 'Dasi sekolah merah', 'Kaos kaki sekolah putih'], 'jumlah naik')
      await klikJudul('Jumlah')
      assert.deepEqual(await urutanNama(), ['Kaos kaki sekolah putih', 'Dasi sekolah merah', 'Seragam sekolah putih', 'Topi sekolah merah'], 'jumlah turun')
      await klikJudul('HPP')
      assert.deepEqual(await urutanNama(), ['Dasi sekolah merah', 'Kaos kaki sekolah putih', 'Topi sekolah merah', 'Seragam sekolah putih'], 'HPP naik')
      await klikJudul('Nama barang')
      await klikJudul('Nama barang')
      assert.deepEqual(await urutanNama(), [...abjad].reverse(), 'nama Z-A')
      await klikJudul('Satuan')
      assert.equal((await urutanNama())[0], 'Kaos kaki sekolah putih', 'satuan A-Z: pasang sebelum pcs')
      await js(`document.querySelector('.tabel-barang-beli thead th .urut-judul').click()`)
      assert.deepEqual(await urutanNama(), abjad, 'No. kembali ke urutan awal')

      assert.equal(await js(`document.querySelectorAll('table.tabel').length`), 1, 'riwayat tersembunyi sampai diminta')
      await tombol('Lihat riwayat (5)')
      await tunggu(`document.querySelectorAll('.tabel-riwayat-beli tbody tr').length === 5`, 'riwayat 5 pembelian')
      const tanggalRiwayat = await js(`[...document.querySelectorAll('.tabel-riwayat-beli tbody tr')].map(tr => tr.children[1].textContent.split('/').reverse().join(''))`)
      assert.deepEqual(tanggalRiwayat, [...tanggalRiwayat].sort().reverse(), 'riwayat terbaru dulu')
      await js(`[...document.querySelectorAll('.tabel-riwayat-beli thead .urut-judul')].find(b => b.textContent.trim() === 'Total').click()`)
      const totalRiwayat = await js(`[...document.querySelectorAll('.tabel-riwayat-beli tbody tr')].map(tr => tr.children[5].textContent.trim())`)
      assert.deepEqual(totalRiwayat, ['Rp 180.000', 'Rp 320.000', 'Rp 500.000', 'Rp 600.000', 'Rp 1.100.000'], 'riwayat urut total naik')
      await tombol('Tutup riwayat')

      await js(`document.querySelector('[aria-label="Ubah Topi sekolah merah"]').click()`)
      await isi('Harga jual per satuan', '25.000')
      await tombol('Simpan')
      await pesan('diperbarui')
      assert.equal(await kartu('Perkiraan untung'), 'Rp 1.250.000')
      await tunggu(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Lihat riwayat (5)')`, 'ubah data tidak menambah pembelian')
      await js(`document.querySelector('[aria-label="Ubah Topi sekolah merah"]').click()`)
      await isi('Harga jual per satuan', '99.000')
      await tombol('Batal')
      assert.equal(await kartu('Nilai jual stok'), 'Rp 3.270.000', 'batal tidak menyimpan')
      await tombol('Simpan')
      await pesan('Nama barangnya belum diisi')
      await isi('Nama barang', 'Barang bonus uji')
      await isi('Harga jual per satuan', '10.000')
      await tombol('Simpan')
      await pesan('Jumlah masuk harus bilangan bulat')
      await isi('Jumlah', '2')
      await tombol('Simpan')
      await pesan('Harga beli (HPP) harus diisi')
      await isi('Harga beli per satuan', '0')
      await isi('Jumlah', '1,5')
      await tombol('Simpan')
      await pesan('Jumlah masuk harus bilangan bulat')
      await isi('Jumlah', '2')
      await tombol('Simpan')
      await pesan('stok jadi 2')
      const bonus = await baris('Barang bonus uji')
      assert.ok(bonus[5].startsWith('Rp 0'), 'harga beli nol adalah modal sah')
      assert.ok(bonus[7].includes('Rp 10.000') && bonus[7].includes('100,0%'), 'margin modal nol')
      assert.equal(await kartu('Perkiraan untung'), 'Rp 1.270.000')
      await isi('Nama barang', 'Barang bonus uji')
      await isi('Jumlah', '1')
      await isi('Harga beli per satuan', '15.000')
      await isi('Harga jual per satuan', '10.000')
      await tombol('Simpan')
      await pesan('stok jadi 3')
      assert.equal(await js(`[...document.querySelectorAll('.tabel-barang-beli tbody tr')].filter(tr => tr.children[1].textContent.includes('Barang bonus uji')).length`), 1, 'pembelian ulang menambah stok barang yang sama')
      assert.ok((await baris('Barang bonus uji'))[7].includes('-Rp 5.000'), 'harga baru memperbarui untung per barang')
      assert.equal(await kartu('Modal stok'), 'Rp 2.065.000')
      assert.equal(await kartu('Perkiraan untung'), 'Rp 1.235.000')
      await isi('Tanggal beli', '2026-11-01')
      await isi('Nama barang', 'Barang bonus uji')
      await isi('Varian', 'Biru')
      await isi('Jumlah', '4')
      await isi('Satuan', 'set')
      await isi('Harga beli per satuan', '5.000')
      await isi('Harga jual per satuan', '9.000')
      await tombol('Simpan')
      await pesan('stok jadi 4')
      const biru = await js(`(() => {
        const tr = [...document.querySelectorAll('.tabel-barang-beli tbody tr')].find(e => e.children[2]?.textContent.trim() === 'Biru');
        return tr ? [...tr.children].map(e => e.innerText.replace(/\\s+/g, ' ').trim()) : null;
      })()`)
      assert.deepEqual(biru.slice(1, 7), ['Barang bonus uji', 'Biru', '4', 'set', 'Rp 5.000', 'Rp 9.000'], 'varian lain stok terpisah')
      assert.equal(biru[8], '01/11/2026', 'tanggal yang dipilih tersimpan')
      assert.equal(await kartu('Modal stok'), 'Rp 2.085.000')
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
          await js(`document.querySelector('.input-barang-jadi form').scrollIntoView({block:'start',behavior:'instant'})`)
          await gambar(`barang-beli-form-${lebar}.png`)
          await js('window.scrollTo(0,0)')
        }
      }
      await js(`document.querySelector('[aria-label="Nama barang"]').focus()`)
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' })
      const fokus = await tunggu(`document.activeElement?.getAttribute('aria-label') === 'Varian'`, 'navigasi Tab')
      assert.equal(fokus, true)
      assert.notEqual(await js(`getComputedStyle(document.activeElement).boxShadow`), 'none', 'fokus terlihat')
      await js(`document.querySelector('.tabel-barang-beli .urut-judul').focus()`)
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' })
      await tunggu(`document.activeElement?.textContent.trim() === 'Nama barang'`, 'Tab ke judul urut')
      const gayaFokus = await js(`(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle + '|' + s.boxShadow })()`)
      assert.notEqual(gayaFokus, 'none|none', 'fokus judul urut terlihat')
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
      win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
      await tunggu(`document.querySelector('.tabel-barang-beli thead th[aria-sort]')?.getAttribute('aria-sort') === 'descending'`, 'Enter membalik urutan')
      if (process.env.NAMU_UJI_BATAS === '1') {
        await js(`(async () => {
          const {supabase} = await import('/src/lib/supabase.ts');
          const proto = Object.getPrototypeOf(supabase.from('produksi')), then = proto.then;
          proto.then = function(ok, gagal) {
            if (this.tabel === 'produksi') return Promise.resolve({data:null,error:{message:'Failed to fetch'}}).then(ok,gagal);
            return then.call(this,ok,gagal);
          };
        })()`)
        await isi('Nama barang', 'Uji galat baca')
        await isi('Jumlah', '1')
        await isi('Harga beli per satuan', '1.000')
        await isi('Harga jual per satuan', '2.000')
        await tombol('Simpan')
        await pesan('Riwayat harga beli gagal dimuat')
        console.log('GALAT LULUS: kegagalan baca tidak tertimpa pesan sukses simpan')
      }
      console.log('SEMUA LULUS: satu form, kolom lengkap, urut semua kolom, riwayat, harga kosong/nol, ubah/batal, validasi, varian, tanggal, persistensi, layout, keyboard')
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
