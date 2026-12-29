import { useEffect, useRef, useState } from 'react'

export type SkenarioDemo =
  | 'harian-supir'
  | 'harian-supir-naik'
  | 'harian-borongan'
  | 'campuran-borongan'
  | 'bahan-per-kemasan'
  | 'cari-bahan'
  | 'riwayat-stok'
  | 'urut-ubah-hapus'
  | 'penggunaan-bahan'

export type SkenarioTur =
  | 'tur-produksi'
  | 'tur-pengiriman'
  | 'tur-laporan-omset'
  | 'tur-return'
  | 'tur-rekap-gaji'
  | 'tur-biaya-operasional'

type Langkah = {
  teks: string
  target: string
  aksi?: 'klik' | 'ketik' | 'pilih' | 'lihat'
  nilai?: string
  tunggu?: number
}

const AKHIR: Langkah[] = [
  {
    teks: 'Selesai. Kembali ke halaman Tutorial.',
    target: '[data-nav="tutorial"]',
    aksi: 'klik',
    tunggu: 500,
  },
]

const LANGKAH: Record<SkenarioDemo, Langkah[]> = {
  'harian-supir': [
    {
      teks: 'Aplikasi membuka menu Absensi Karyawan sendiri lewat menu di kiri.',
      target: '[data-nav="absensi"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: pilih karyawan. Ketik namanya di Cari karyawan, atau pilih langsung dari daftar.',
      target: '[data-panduan="cari-karyawan"]',
      aksi: 'ketik',
      nilai: 'Joko',
      tunggu: 700,
    },
    {
      teks: 'Klik Joko Widodo (Harian). Form Ubah karyawan terbuka.',
      target: '[data-panduan="pilih-joko"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Langkah 2: centang Supir/kernet. Ini tipe 1: gaji supir sama dengan gaji harian produksi. Contoh gaji harian Joko Rp10.000.',
      target: '[data-panduan="supir"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Kosongkan Gaji supir/kernet per hari. Isi Uang makan, misalnya Rp20.000. Upah sehari = Rp10.000 + Rp20.000 = Rp30.000.',
      target: '[data-panduan="uang-makan"]',
      aksi: 'ketik',
      nilai: '20000',
      tunggu: 700,
    },
    {
      teks: 'Tekan Simpan. Data karyawan kini bertanda Supir/kernet dengan gaji supir sama dengan gaji harian.',
      target: '[data-panduan="simpan-karyawan"]',
      aksi: 'klik',
      tunggu: 1100,
    },
    {
      teks: 'Langkah 3: di Absensi harian, centang Supir/kernet pada hari dia bertugas. Hari yang tidak dicentang dihitung gaji harian Rp10.000 saja.',
      target: '[data-panduan="supir-harian"]',
      aksi: 'klik',
      tunggu: 1000,
    },
    {
      teks: 'Tekan Simpan. Upah hari itu = gaji harian Rp10.000 + uang makan Rp20.000 = Rp30.000.',
      target: '[data-panduan="simpan-absensi"]',
      aksi: 'klik',
      tunggu: 1700,
    },
    ...AKHIR,
  ],
  'harian-supir-naik': [
    {
      teks: 'Aplikasi membuka menu Absensi Karyawan sendiri lewat menu di kiri.',
      target: '[data-nav="absensi"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: pilih karyawan. Ketik namanya di Cari karyawan, atau pilih langsung dari daftar.',
      target: '[data-panduan="cari-karyawan"]',
      aksi: 'ketik',
      nilai: 'Budi',
      tunggu: 700,
    },
    {
      teks: 'Klik Budi Santoso (Harian). Gaji harian produksinya Rp10.000 per hari.',
      target: '[data-panduan="pilih-budi"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Langkah 2: centang Supir/kernet. Ini tipe 2: saat menjadi supir, gajinya dinaikkan. Contoh: 2 kali gaji harian.',
      target: '[data-panduan="supir"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Isi Gaji supir/kernet per hari Rp20.000, yaitu 2 × Rp10.000. Gaji harian tidak dihapus, hanya dipakai saat dia tidak bertugas sebagai supir.',
      target: '[data-panduan="gaji-supir"]',
      aksi: 'ketik',
      nilai: '20000',
      tunggu: 700,
    },
    {
      teks: 'Isi Uang makan, misalnya Rp20.000. Upah sehari sebagai supir = Rp20.000 + Rp20.000 = Rp40.000.',
      target: '[data-panduan="uang-makan"]',
      aksi: 'ketik',
      nilai: '20000',
      tunggu: 700,
    },
    {
      teks: 'Tekan Simpan. Data karyawan kini bertanda Supir/kernet dengan gaji supir Rp20.000 per hari.',
      target: '[data-panduan="simpan-karyawan"]',
      aksi: 'klik',
      tunggu: 1100,
    },
    {
      teks: 'Langkah 3: di Absensi harian, centang Supir/kernet pada hari dia bertugas. Hari yang tidak dicentang dihitung gaji harian Rp10.000 saja.',
      target: '[data-panduan="supir-harian"]',
      aksi: 'klik',
      tunggu: 1000,
    },
    {
      teks: 'Tekan Simpan. Upah hari itu = gaji supir Rp20.000 + uang makan Rp20.000 = Rp40.000.',
      target: '[data-panduan="simpan-absensi"]',
      aksi: 'klik',
      tunggu: 1700,
    },
    ...AKHIR,
  ],
  'harian-borongan': [
    {
      teks: 'Aplikasi membuka menu Absensi Karyawan sendiri lewat menu di kiri.',
      target: '[data-nav="absensi"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: pilih karyawan. Ketik namanya di Cari karyawan, atau pilih langsung dari daftar.',
      target: '[data-panduan="cari-karyawan"]',
      aksi: 'ketik',
      nilai: 'Budi',
      tunggu: 700,
    },
    {
      teks: 'Klik Budi Santoso (Harian). Form Ubah karyawan terbuka.',
      target: '[data-panduan="pilih-budi"]',
      aksi: 'klik',
      tunggu: 800,
    },
    {
      teks: 'Langkah 2: ganti Jenis dari Harian menjadi Borongan.',
      target: '[data-panduan="jenis"]',
      aksi: 'pilih',
      nilai: 'borongan',
      tunggu: 900,
    },
    {
      teks: 'Tekan Simpan. Budi Santoso sekarang berjenis Borongan, jadi dibayar per barang.',
      target: '[data-panduan="simpan-karyawan"]',
      aksi: 'klik',
      tunggu: 1100,
    },
    {
      teks: 'Langkah 3: isi Nama barang di Harga per jenis barang, misalnya Jahit label.',
      target: '[data-panduan="nama-barang"]',
      aksi: 'ketik',
      nilai: 'Jahit label',
      tunggu: 600,
    },
    {
      teks: 'Isi Harga (Rp) per barang, misalnya Rp5.000.',
      target: '[data-panduan="harga-barang"]',
      aksi: 'ketik',
      nilai: '5000',
      tunggu: 600,
    },
    {
      teks: 'Tekan Tambah. Nama barang dan harganya masuk ke daftar barang karyawan.',
      target: '[data-panduan="tambah-barang"]',
      aksi: 'klik',
      tunggu: 1000,
    },
    {
      teks: 'Langkah 4: di Absensi harian, pilih Barang borongan (opsional), yaitu Jahit label (Rp.5.000).',
      target: '[data-panduan="barang"]',
      aksi: 'pilih',
      nilai: 'Jahit label',
      tunggu: 800,
    },
    {
      teks: 'Isi Jumlah barang, misalnya 100. Upah borongan = 100 × Rp5.000 = Rp500.000.',
      target: '[data-panduan="jumlah"]',
      aksi: 'ketik',
      nilai: '100',
      tunggu: 900,
    },
    {
      teks: 'Tekan Simpan. Data contoh tidak benar-benar disimpan.',
      target: '[data-panduan="simpan-absensi"]',
      aksi: 'klik',
      tunggu: 1700,
    },
    ...AKHIR,
  ],
  'campuran-borongan': [
    {
      teks: 'Aplikasi membuka menu Absensi Karyawan sendiri lewat menu di kiri.',
      target: '[data-nav="absensi"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: pilih karyawan. Ketik namanya di Cari karyawan, atau pilih langsung dari daftar.',
      target: '[data-panduan="cari-karyawan"]',
      aksi: 'ketik',
      nilai: 'Mega',
      tunggu: 700,
    },
    {
      teks: 'Klik Mega Puspita (Campuran). Karyawan campuran bisa harian atau borongan di tiap hari.',
      target: '[data-panduan="pilih-mega"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 2: di Absensi harian, centang Borongan · hari ini borongan. Hari yang tidak dicentang dihitung gaji harian.',
      target: '[data-panduan="borongan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 3: pilih barang di Barang borongan (opsional), misalnya Obras (Rp.4.000). Nama barang diatur di Harga per jenis barang pada Data karyawan.',
      target: '[data-panduan="barang"]',
      aksi: 'pilih',
      nilai: 'Obras',
      tunggu: 900,
    },
    {
      teks: 'Isi Jumlah barang, misalnya 50. Upah borongan = 50 × Rp4.000 = Rp200.000.',
      target: '[data-panduan="jumlah"]',
      aksi: 'ketik',
      nilai: '50',
      tunggu: 900,
    },
    {
      teks: 'Tekan Simpan. Data contoh tidak benar-benar disimpan.',
      target: '[data-panduan="simpan-absensi"]',
      aksi: 'klik',
      tunggu: 1700,
    },
    ...AKHIR,
  ],
  'bahan-per-kemasan': [
    {
      teks: 'Aplikasi membuka menu Daftar Bahan lewat menu di kiri.',
      target: '[data-nav="bahan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: pilih kategori bahan, misalnya Bahan mentah.',
      target: '[data-panduan="kategori"]',
      aksi: 'pilih',
      nilai: 'Bahan mentah',
      tunggu: 800,
    },
    {
      teks: 'Isi nama bahan, misalnya Resin epoxy.',
      target: '[data-panduan="nama-bahan"]',
      aksi: 'ketik',
      nilai: 'Resin epoxy',
      tunggu: 700,
    },
    {
      teks: 'Isi harga 1 kemasan, misalnya Rp150.000.',
      target: '[data-panduan="harga-bahan"]',
      aksi: 'ketik',
      nilai: '150000',
      tunggu: 700,
    },
    {
      teks: 'Isi kuantitas 1 kemasan.',
      target: '[data-panduan="kuantitas-bahan"]',
      aksi: 'ketik',
      nilai: '1',
      tunggu: 600,
    },
    {
      teks: 'Isi satuannya, misalnya kg.',
      target: '[data-panduan="satuan-bahan"]',
      aksi: 'ketik',
      nilai: 'kg',
      tunggu: 600,
    },
    {
      teks: 'Langkah 2: pada Cara pakai pilih Dihitung per kemasan, karena bahan ini dipakai sedikit-sedikit.',
      target: '[data-panduan="cara-pakai"]',
      aksi: 'pilih',
      nilai: 'kemasan',
      tunggu: 900,
    },
    {
      teks: 'Isi berapa produk yang bisa dibuat dari 1 kemasan, misalnya 150.',
      target: '[data-panduan="per-kemasan"]',
      aksi: 'ketik',
      nilai: '150',
      tunggu: 800,
    },
    {
      teks: 'Opsional: tambah potongan lain bila 1 kemasan juga dipotong jadi ukuran lain.',
      target: '[data-panduan="tambah-potongan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Tekan Simpan. HPP tiap produk memakai 1/150 kg resin.',
      target: '[data-panduan="simpan-bahan"]',
      aksi: 'klik',
      tunggu: 1700,
    },
    ...AKHIR,
  ],
  'cari-bahan': [
    {
      teks: 'Aplikasi membuka menu Daftar Bahan lewat menu di kiri.',
      target: '[data-nav="bahan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: ketik sedikitnya dua huruf pada kolom Cari bahan.',
      target: '[data-panduan="cari-bahan"]',
      aksi: 'ketik',
      nilai: 're',
      tunggu: 900,
    },
    {
      teks: 'Daftar di bawahnya langsung menyaring sesuai nama atau kode.',
      target: '[data-panduan="daftar-bahan"]',
      aksi: 'lihat',
      tunggu: 1200,
    },
    {
      teks: 'Kosongkan kolom cari untuk melihat semua bahan lagi.',
      target: '[data-panduan="cari-bahan"]',
      aksi: 'ketik',
      nilai: '',
      tunggu: 900,
    },
    ...AKHIR,
  ],
  'riwayat-stok': [
    {
      teks: 'Aplikasi membuka menu Daftar Bahan lewat menu di kiri.',
      target: '[data-nav="bahan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: cari bahan yang punya lebih dari satu harga (lebih dari satu lapisan stok).',
      target: '[data-panduan="baris-bahan"]',
      aksi: 'lihat',
      tunggu: 900,
    },
    {
      teks: 'Klik baris itu. Baris akan terbuka dan menampilkan rincian lapisan.',
      target: '[data-panduan="baris-bahan"]',
      aksi: 'klik',
      tunggu: 1000,
    },
    {
      teks: 'Periksa tanggal masuk, jumlah awal, harga, dan sisa tiap lapisan. Lapisan paling tua dipakai lebih dulu.',
      target: '[data-panduan="lapisan-bahan"]',
      aksi: 'lihat',
      tunggu: 1500,
    },
    ...AKHIR,
  ],
  'urut-ubah-hapus': [
    {
      teks: 'Aplikasi membuka menu Daftar Bahan lewat menu di kiri.',
      target: '[data-nav="bahan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: klik judul kolom (misalnya Nama) untuk mengubah urutan daftar.',
      target: '[data-panduan="judul-kolom"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Klik lagi untuk membalik urutan. Klik No. untuk kembali ke urutan awal.',
      target: '[data-panduan="judul-kolom"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 2: ikon pensil di ujung baris membuka isian bahan itu untuk diubah.',
      target: '[data-panduan="ikon-ubah"]',
      aksi: 'klik',
      tunggu: 1000,
    },
    {
      teks: 'Langkah 3: ikon tempat sampah menghapus bahan. Bahan yang masih dipakai tidak bisa dihapus.',
      target: '[data-panduan="ikon-hapus"]',
      aksi: 'klik',
      tunggu: 1200,
    },
    ...AKHIR,
  ],
  'penggunaan-bahan': [
    {
      teks: 'Aplikasi membuka menu Daftar Bahan lewat menu di kiri.',
      target: '[data-nav="bahan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Langkah 1: buka form Tambah bahan atau Ubah bahan, lalu cari bagian Penggunaan barang.',
      target: '[data-panduan="penggunaan"]',
      aksi: 'lihat',
      tunggu: 900,
    },
    {
      teks: 'Centang lokasi yang memakai bahan ini: Proses Barang 1, 2, 3, atau Template Packing.',
      target: '[data-panduan="centang-penggunaan"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Bahan baru mulai dengan semua centang kosong. Tanpa centang, bahan itu tidak muncul saat menyusun komposisi.',
      target: '[data-panduan="penggunaan"]',
      aksi: 'lihat',
      tunggu: 1200,
    },
    {
      teks: 'Tekan Simpan. Centang menentukan bahan muncul saat menyusun komposisi.',
      target: '[data-panduan="simpan-bahan"]',
      aksi: 'klik',
      tunggu: 1700,
    },
    ...AKHIR,
  ],
}

const TUR_LANGKAH: Record<SkenarioTur, Langkah[]> = {
  'tur-produksi': [
    {
      teks: 'Aplikasi membuka menu Produksi sendiri lewat menu di kiri.',
      target: '[data-nav="produksi"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Di sini Anda menyusun komposisi bahan untuk 1 produk, lalu mencatat berapa produk yang jadi hari ini.',
      target: '[data-tur="produksi-judul"]',
      aksi: 'lihat',
      tunggu: 2200,
    },
    ...AKHIR,
  ],
  'tur-pengiriman': [
    {
      teks: 'Aplikasi membuka menu Data Pengiriman sendiri lewat menu di kiri.',
      target: '[data-nav="pengiriman"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Di sini Anda mencatat barang yang dikirim ke pembeli dan mencetak faktur.',
      target: '[data-tur="pengiriman-judul"]',
      aksi: 'lihat',
      tunggu: 2200,
    },
    ...AKHIR,
  ],
  'tur-laporan-omset': [
    {
      teks: 'Aplikasi membuka menu Laporan Omset sendiri lewat menu di kiri.',
      target: '[data-nav="laporan-omset"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Di sini Anda melihat untung, HPP, biaya usaha, dan laba per periode.',
      target: '[data-tur="laporan-omset-judul"]',
      aksi: 'lihat',
      tunggu: 2200,
    },
    ...AKHIR,
  ],
  'tur-return': [
    {
      teks: 'Aplikasi membuka menu Data Return sendiri lewat menu di kiri.',
      target: '[data-nav="return"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Di sini Anda mencatat barang yang sudah dikirim lalu dikembalikan pembeli, dan membaginya ke stok, perbaikan, atau buang.',
      target: '[data-tur="return-judul"]',
      aksi: 'lihat',
      tunggu: 2200,
    },
    ...AKHIR,
  ],
  'tur-rekap-gaji': [
    {
      teks: 'Aplikasi membuka menu Rekap Gaji sendiri lewat menu di kiri.',
      target: '[data-nav="rekap-gaji"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Di sini Anda melihat rekap gaji tiap karyawan untuk satu periode, termasuk reward dan potongan.',
      target: '[data-tur="rekap-gaji-judul"]',
      aksi: 'lihat',
      tunggu: 2200,
    },
    ...AKHIR,
  ],
  'tur-biaya-operasional': [
    {
      teks: 'Aplikasi membuka menu Biaya Operasional sendiri lewat menu di kiri.',
      target: '[data-nav="biaya-operasional"]',
      aksi: 'klik',
      tunggu: 900,
    },
    {
      teks: 'Di sini Anda mencatat gaji dan pengeluaran usaha, lalu melihat rincian per periode.',
      target: '[data-tur="biaya-operasional-judul"]',
      aksi: 'lihat',
      tunggu: 2200,
    },
    ...AKHIR,
  ],
}

const jeda = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

function terlihat(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

function cari(selector: string): HTMLElement | null {
  const semua = Array.from(document.querySelectorAll<HTMLElement>(selector))
  return semua.find(terlihat) ?? semua[0] ?? null
}

function adaTerlihat(selector: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).some(terlihat)
}

function setNilaiInput(el: HTMLInputElement | HTMLSelectElement, nilai: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, nilai)
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

export default function PanduanAnimasi({
  skenario,
  tur,
  onSelesai,
}: {
  skenario?: SkenarioDemo
  tur?: SkenarioTur
  onSelesai?: () => void
}) {
  const selesaiRef = useRef(onSelesai)
  selesaiRef.current = onSelesai
  const [kursor, setKursor] = useState({ x: 24, y: 24, klik: false, tampil: false })
  const [teks, setTeks] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [nomorLangkah, setNomorLangkah] = useState(0)
  const [aksiLangkah, setAksiLangkah] = useState('')
  const langkahAktif = tur ? TUR_LANGKAH[tur] : skenario ? LANGKAH[skenario] : []

  useEffect(() => {
    let batal = false
    const langkah = tur ? TUR_LANGKAH[tur] : LANGKAH[skenario as SkenarioDemo]

    const jalankan = async () => {
      await jeda(300)
      for (let i = 0; i < langkah.length; i++) {
        const l = langkah[i]
        if (batal) return
        let el: HTMLElement | null = null
        for (let i = 0; i < 40; i++) {
          // Di layar sempit menu samping tersembunyi. Buka lembar Menu dulu supaya
          // menu tujuan terlihat dan kursor bisa menunjuk ke tombol yang benar.
          if (l.target.startsWith('[data-nav=') && !adaTerlihat(l.target)) {
            const tombolMenu = cari('[data-panduan="menu-hp"]')
            if (tombolMenu && terlihat(tombolMenu)) {
              tombolMenu.click()
              await jeda(350)
              if (batal) return
            }
          }
          el = cari(l.target)
          if (el && terlihat(el)) break
          if (batal) return
          await jeda(100)
        }
        if (batal) return
        setNomorLangkah(i + 1)
        setAksiLangkah(l.aksi ?? 'lihat')
        setTeks(l.teks)
        if (el) {
          el.scrollIntoView({ block: 'center' })
          await jeda(180)
          if (batal) return
          const r = el.getBoundingClientRect()
          const x = Math.min(Math.max(r.left + r.width / 2, 12), window.innerWidth - 12)
          const y = Math.min(Math.max(r.top + r.height / 2, 12), window.innerHeight - 12)
          setKursor({ x, y, klik: false, tampil: true })
        }
        await jeda(700)
        if (batal) return
        if (el && l.aksi === 'klik') {
          setKursor((k) => ({ ...k, klik: true }))
          await jeda(150)
          if (batal) return
          el.click()
          setKursor((k) => ({ ...k, klik: false }))
        }
        if (el && l.aksi === 'pilih') {
          setKursor((k) => ({ ...k, klik: true }))
          await jeda(150)
          setNilaiInput(el as HTMLSelectElement, l.nilai ?? '')
          setKursor((k) => ({ ...k, klik: false }))
        }
        if (el && l.aksi === 'ketik') {
          setKursor((k) => ({ ...k, klik: true }))
          await jeda(120)
          setKursor((k) => ({ ...k, klik: false }))
          ;(el as HTMLInputElement).focus()
          const nilai = l.nilai ?? ''
          let bagian = ''
          for (const huruf of nilai) {
            bagian += huruf
            setNilaiInput(el as HTMLInputElement, bagian)
            await jeda(90)
            if (batal) return
          }
        }
        if (l.target === '[data-panduan="simpan-absensi"]') {
          await jeda(400)
          if (batal) return
          setToast('Tersimpan (simulasi). Data tidak benar-benar disimpan')
        }
        await jeda(l.tunggu ?? 600)
      }
      if (batal) return
      selesaiRef.current?.()
    }

    void jalankan()
    return () => {
      batal = true
    }
  }, [skenario, tur])

  return (
    <div className="pointer-events-none fixed inset-0 z-[10000]">
      {kursor.tampil && (
        <div
          className="absolute transition-all duration-500 ease-out"
          style={{ left: kursor.x, top: kursor.y, transform: 'translate(-4px, -4px)' }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 20 20"
            className={kursor.klik ? 'scale-90' : 'scale-100'}
            style={{ transition: 'transform 120ms' }}
          >
            <path d="M2 2 L2 16 L6 12 L9 19 L11 18 L8 11 L15 11 Z" fill="#ec4899" stroke="#fff" strokeWidth="1.5" />
          </svg>
        </div>
      )}

      <div className="absolute left-1/2 top-3 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-[var(--radius-component)] border border-[var(--garis)] bg-white px-3 py-1.5 text-xs font-semibold shadow">
        <span className="min-w-0 whitespace-nowrap min-[901px]:hidden">Panduan berjalan</span>
        <span className="hidden min-w-0 whitespace-nowrap min-[901px]:inline">
          Panduan berjalan: data tidak disimpan
        </span>
        <button
          type="button"
          className="tombol tombol-halus pointer-events-auto min-h-11 shrink-0 text-sm min-[901px]:min-h-7 min-[901px]:text-xs"
          onClick={() => onSelesai?.()}
        >
          Tutup
        </button>
      </div>

      {(toast || teks) && (
        <div className="absolute inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] flex flex-col items-center gap-2 min-[901px]:inset-x-auto min-[901px]:bottom-4 min-[901px]:left-1/2 min-[901px]:w-[min(92vw,460px)] min-[901px]:-translate-x-1/2">
          {toast && (
            <div className="w-full rounded-[var(--radius-component)] border border-[var(--garis)] bg-white px-4 py-2 text-sm font-semibold shadow">
              {toast}
            </div>
          )}
          {teks && (
            <div className="w-full rounded-[var(--radius-component)] border border-[var(--garis)] bg-white px-4 py-3 text-sm shadow-lg">
              <div className="mb-1 flex items-center gap-2">
                <span className="chip chip-kaca">Langkah {nomorLangkah} dari {langkahAktif.length}</span>
                <span className="chip chip-kaca">
                  {aksiLangkah === 'klik'
                    ? 'Klik'
                    : aksiLangkah === 'ketik'
                      ? 'Ketik'
                      : aksiLangkah === 'pilih'
                        ? 'Pilih'
                        : 'Lihat'}
                </span>
              </div>
              <p className="font-semibold">{teks}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
