import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Copy,
  Loader2,
  Package,
  Plus,
  Printer,
  Trash2,
  Truck,
  Undo2,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { DEMO } from '../lib/mode'
import { angka, angkaSaja, numerik, pesanGalat, tanggalTampil, teksAngka } from '../lib/format'
import RupiahInput from '../components/RupiahInput'
import { bulatUang } from '../lib/hpp'
import UrutJudul, { UrutNo } from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'
import { izinMaster, type MintaIzin, type Peran } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'
import FormatPaket from './FormatPaket'

type Produk = { id: string; nama: string; jual: number; stok: number }
type Bekal = { packing_id: string; nama: string; jumlah: number }
type Format = { id: string; nama: string; muat: number; bekal: Bekal[] }
/** Paket kedua untuk kelebihan barang yang tidak muat di format pertama. */
type SisaPaket = { paket_id: string; jumlah_paket: number; jumlah: number }
type BarisForm = {
  /** Kunci stabil untuk react: baris tersimpan memakai id-nya, baris baru memakai nomor lahir. */
  kunci: string
  /** Semua varian yang menumpang satu paket memakai grup yang sama. */
  grup: string
  id: string | null
  template_id: string
  jumlah: string
  harga_jual: string
  pembeli: string
  paket_id: string
  paket: string
  sisa_paket_id: string
  sisa_paket: string
  sisa_jumlah: string
}
type Barang = {
  id: string
  template_id: string
  template_nama: string
  jumlah: number
  harga_jual: number
  pembeli: string
  balik: number
  paket_id: string
  jumlah_paket: number
  paket_sisa: SisaPaket | null
  paket_grup: string
  /** HPP yang dibekukan saat barang dikirim; tidak ikut berubah kalau harga bahan naik. */
  hpp_total: number
}
/** Isi p_barang yang dikirim ke function database — urutan sama seperti yang dilihat di layar. */
type Muatan = {
  id: string | null
  template_id: string
  jumlah: number
  harga_jual: number
  pembeli: string
  paket_id: string | null
  jumlah_paket: number
  paket_sisa?: SisaPaket | null
  paket_grup?: string
}
type Hari = { id: string; tanggal: string; barang: Barang[]; total: number; balik: number }
type Pesan = { nada: 'ok' | 'salah'; teks: string }

const NAMA_HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tanggalKe(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

// '2026-11-06' -> '6 Nov' — nama bulan pendek supaya kotak kalender tidak melebar.
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des']
function tanggalPendek(t: string) {
  const [, bulan, hari] = t.split('-')
  return `${Number(hari)} ${BULAN[Number(bulan) - 1] ?? ''}`
}
function namaHari(t: string) {
  return NAMA_HARI[new Date(`${t}T00:00:00`).getDay()] ?? ''
}

// Baris baru dapat kunci lahir sendiri; baris yang tersimpan memakai id-nya sebagai kunci.
// Setiap baris baru juga lahir sebagai paket sendiri; varian tambahan menumpang grup baris pertama.
let nomorBaris = 0
function barisKosong(): BarisForm {
  nomorBaris += 1
  return {
    kunci: `baru-${nomorBaris}`,
    grup: `grup-${Date.now().toString(36)}-${nomorBaris}-${Math.random().toString(36).slice(2, 8)}`,
    id: null,
    template_id: '',
    jumlah: '',
    harga_jual: '',
    pembeli: '',
    paket_id: '',
    paket: '',
    sisa_paket_id: '',
    sisa_paket: '',
    sisa_jumlah: '',
  }
}

// Paket pertama diisi penuh lebih dulu. Di mode demo, kelebihannya sengaja dibiarkan
// menggantung supaya blok "sisa" terbuka dan operator memilih format kedua. Di database asli
// belum ada tempat menyimpan paket kedua, jadi angkanya tetap dibulatkan ke atas.
function paketPas(jumlah: number, muat: number) {
  if (!(jumlah > 0) || !(muat > 0)) return ''
  return String(DEMO ? Math.max(1, Math.floor(jumlah / muat)) : Math.ceil(jumlah / muat))
}

// Isi satu paket, dipakai di petunjuk baris supaya operator lihat apa yang keluar sebelum simpan.
function bekalTeks(f: Format) {
  return f.bekal.map((b) => `${angka(b.jumlah)} ${b.nama}`).join(' · ')
}

// Daftar barang sebuah hari diubah jadi baris isian. Ini yang dilihat operator begitu sebuah
// tanggal dibuka, selama belum ada draft untuk tanggal itu. Baris satu paket ikut grup yang
// sama, jadi tampil kembali sebagai satu kartu paket.
function jadiBaris(h?: Hari): BarisForm[] {
  if (!h) return [barisKosong()]
  // Varian kedua dan seterusnya tidak menyimpan template paketnya sendiri di database, jadi
  // format dibacakan dari baris yang memegang paket. Dengan begitu menghapus varian pertama
  // tidak membuat template paketnya ikut hilang dari kartu.
  const ketuaGrup = new Map<string, Barang>()
  for (const b of h.barang) {
    if (b.paket_id) ketuaGrup.set(b.paket_grup || b.id, b)
  }
  return h.barang.map((b) => {
    const ketua = b.paket_id ? b : ketuaGrup.get(b.paket_grup || b.id) ?? b
    return {
      kunci: b.id,
      grup: b.paket_grup || b.id,
      id: b.id,
      template_id: b.template_id,
      jumlah: teksAngka(b.jumlah),
      harga_jual: angka(b.harga_jual),
      pembeli: b.pembeli,
      paket_id: ketua.paket_id,
      paket: ketua.paket_id ? teksAngka(ketua.jumlah_paket) : '',
      sisa_paket_id: ketua.paket_sisa?.paket_id ?? '',
      sisa_paket: ketua.paket_sisa ? teksAngka(ketua.paket_sisa.jumlah_paket) : '',
      sisa_jumlah: ketua.paket_sisa ? teksAngka(ketua.paket_sisa.jumlah) : '',
    }
  })
}

function CariProduk({
  produk,
  nilai,
  label,
  caption,
  onPilih,
}: {
  produk: Produk[]
  nilai: string
  label: string
  caption: string
  onPilih: (t: Produk) => void
}) {
  const [ketik, setKetik] = useState<string | null>(null)
  const [buka, setBuka] = useState(false)
  const [sorot, setSorot] = useState(0)

  const kandidat = useMemo(() => {
    const k = (ketik ?? '').trim().toLowerCase()
    if (k.length < 2) return []
    return produk.filter((t) => t.nama.toLowerCase().includes(k)).slice(0, 8)
  }, [produk, ketik])
  // Saran tetap muncul walaupun barisnya sudah berisi produk. Dulu tidak, jadi salah pilih
  // produk hanya bisa dibetulkan dengan membuang baris beserta isian yang sudah diketik.
  const tampil = buka && (ketik ?? '').trim().length >= 2

  // Setelah dipilih, kotakku kembali menunjukkan nama produk yang sebenarnya, bukan ketikan
  // operator yang tadi cuma dipakai untuk mencari.
  function pakai(t: Produk) {
    setKetik(null)
    setBuka(false)
    onPilih(t)
  }

  function tombol(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!tampil) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSorot((s) => Math.min(s + 1, kandidat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSorot((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (kandidat[sorot]) pakai(kandidat[sorot])
    } else if (e.key === 'Escape') {
      setBuka(false)
    }
  }

  return (
    <div className="ruas relative">
      <span className="label">{caption}</span>
      <input
        value={ketik ?? nilai}
        onChange={(e) => {
          setKetik(e.target.value)
          setBuka(true)
          setSorot(0)
        }}
        onBlur={() => {
          setBuka(false)
          setKetik(null)
        }}
        onKeyDown={tombol}
        autoComplete="off"
        spellCheck={false}
        placeholder="Ketik 2 huruf nama produk"
        aria-label={label}
        className="isian"
      />
      {tampil && (
        <div
          className="saran absolute left-0 right-0 top-full z-20 mt-1.5 flex flex-col gap-1 p-1.5"
          onMouseDown={(e) => e.preventDefault()}
        >
          {kandidat.length === 0 ? (
            <p className="bantuan px-2 py-1">Tidak ada produk dengan nama itu di template Produksi.</p>
          ) : (
            kandidat.map((t, i) => (
              <button
                key={t.id}
                type="button"
                onClick={() => pakai(t)}
                aria-label={`Pilih produk ${t.nama}, sisa stok ${angka(t.stok)} buah`}
                className={`min-h-11 rounded-[8px] px-2.5 py-1.5 text-left font-semibold leading-snug ${
                  i === sorot ? 'bg-[color-mix(in_oklab,var(--color-masuk)_12%,white)]' : ''
                }`}
              >
                <span className="saran-produk-nama block">{t.nama}</span>
                <span
                  className={`saran-produk-stok block text-[0.75rem] font-normal leading-[1.45] ${
                    t.stok <= 0 ? 'text-[var(--color-keluar)]' : 'text-[var(--tinta-lembut)]'
                  }`}
                >
                  Sisa stok: {angka(t.stok)} buah
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function DataPengiriman({ bukaReturn, peran }: { bukaReturn: (id: string) => void; peran: Peran }) {
  const [tab, setTab] = useState<'paket' | 'kirim'>('paket')
  const [produk, setProduk] = useState<Produk[]>([])
  const [format, setFormat] = useState<Format[]>([])
  const [daftarHari, setDaftarHari] = useState<Hari[]>([])
  const [pilihTanggal, setPilihTanggal] = useState(hariIni)
  // Isian tiap tanggal disimpan sendiri-sendiri. Operator sering melongok hari lain di tengah
  // menulis hari ini, dan daftar yang belum ditekan Simpan tidak boleh ikut tertimpa.
  const [isi, setIsi] = useState<Record<string, BarisForm[]>>({})
  // Tanggal yang formnya dikosongkan setelah simpan. Selama operator mengisi daftar baru di
  // tanggal itu, simpan berikutnya menambah ke daftar hari tersebut, bukan menggantinya.
  const [tambahSetelah, setTambahSetelah] = useState<Record<string, boolean>>({})
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [minta, setMinta] = useState<MintaIzin | null>(null)
  // Menghapus satu hari berarti membuang seluruh daftar barang hari itu sekaligus, jadi tombolnya
  // harus ditekan dua kali. Angka ini menyimpan catatan mana yang sudah siap dihapus.
  const [hapusSiap, setHapusSiap] = useState<string | null>(null)
  const [faktur, setFaktur] = useState<Hari | null>(null)
  const fakturRef = useRef<HTMLDialogElement>(null)

  // Daftar template paket harus bisa disegarkan sendiri supaya tab Template Paket bisa langsung
  // lapor begitu sebuah format dibuat atau dihapus. Memuat ulang seluruh halaman akan menimpa
  // baris kirim yang belum disimpan operator, jadi hanya bagian format yang diambil ulang.
  const muatFormat = useCallback(async () => {
    const [hFormat, hBagian, hPacking] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('template_packing')
          .select('id,nama,muat')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('template_packing_bagian')
          .select('paket_id,packing_id,jumlah,urutan')
          .order('paket_id', { ascending: true })
          .order('packing_id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('packing')
          .select('id,nama')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
    ])
    const gagal = hFormat.error ?? hBagian.error ?? hPacking.error
    if (gagal) return pesanGalat(gagal, 'baca')

    const namaBekal = new Map<string, string>(
      (hPacking.data ?? []).map((p: Record<string, unknown>) => [String(p.id), String(p.nama ?? '')]),
    )
    const bekalPerPaket = new Map<string, Bekal[]>()
    for (const b of hBagian.data ?? []) {
      const kunci = String(b.paket_id)
      const id = String(b.packing_id)
      const list = bekalPerPaket.get(kunci) ?? []
      list.push({ packing_id: id, nama: namaBekal.get(id) ?? 'bahan terhapus', jumlah: Number(b.jumlah ?? 0) })
      bekalPerPaket.set(kunci, list)
    }
    setFormat(
      (hFormat.data ?? []).map((p: Record<string, unknown>) => {
        const bekal = (bekalPerPaket.get(String(p.id)) ?? []).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
        return {
          id: String(p.id),
          nama: String(p.nama ?? ''),
          muat: Number(p.muat ?? 0),
          bekal,
        }
      }),
    )
    return null
  }, [])

  const muat = useCallback(async () => {
    const [hProduk, hHari, hBarang, hBalik, hStok, galatFormat] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('template')
          .select('id,nama,harga_jual')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('pengiriman')
          .select('id,tanggal')
          .order('tanggal', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      // paket_sisa hanya ada di emulator demo; database asli memakai daftar kolom yang sudah
      // dikenal tipenya, termasuk paket_grup untuk menghubungkan varian satu paket.
      bacaSemua((dari, sampai) =>
        (DEMO
          ? supabase.from('pengiriman_barang').select('*')
          : supabase
              .from('pengiriman_barang')
              .select('id,pengiriman_id,template_id,template_nama,jumlah,pembeli,urutan,paket_id,jumlah_paket,paket_grup,hpp_buah,hpp_total,harga_jual')
        )
          .order('urutan', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('return_barang')
          .select('pengiriman_barang_id,jumlah')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('v_barang_jadi')
          .select('template_id,stok')
          .order('template_id', { ascending: true })
          .range(dari, sampai),
      ),
      muatFormat(),
    ])
    setMemuat(false)
    const gagal = hProduk.error ?? hHari.error ?? hBarang.error ?? hBalik.error ?? hStok.error
    if (gagal || galatFormat) {
      setPesan({ nada: 'salah', teks: `Data kirim gagal dimuat: ${galatFormat ?? pesanGalat(gagal, 'baca')}` })
      return null
    }

    const stokProduk = new Map<string, number>(
      (hStok.data ?? []).map((s: Record<string, unknown>) => [String(s.template_id), Number(s.stok ?? 0)]),
    )
    setProduk(
      (hProduk.data ?? []).map((t: Record<string, unknown>) => ({
        id: String(t.id),
        nama: String(t.nama ?? ''),
        jual: Number(t.harga_jual ?? 0),
        stok: stokProduk.get(String(t.id)) ?? 0,
      })),
    )

    const balikPerBarang = new Map<string, number>()
    const hargaProduk = new Map<string, number>(
      (hProduk.data ?? []).map((t: Record<string, unknown>) => [String(t.id), Number(t.harga_jual ?? 0)]),
    )
    for (const r of hBalik.data ?? []) {
      const id = String(r.pengiriman_barang_id)
      balikPerBarang.set(id, (balikPerBarang.get(id) ?? 0) + Number(r.jumlah ?? 0))
    }

    const barangPerHari = new Map<string, Barang[]>()
    for (const b of (hBarang.data ?? []) as unknown as Record<string, unknown>[]) {
      const barang: Barang = {
        id: String(b.id),
        template_id: String(b.template_id ?? ''),
        template_nama: String(b.template_nama ?? ''),
        jumlah: Number(b.jumlah ?? 0),
        harga_jual: Number(b.harga_jual ?? hargaProduk.get(String(b.template_id)) ?? 0),
        pembeli: String(b.pembeli ?? ''),
        balik: balikPerBarang.get(String(b.id)) ?? 0,
        paket_id: b.paket_id ? String(b.paket_id) : '',
        jumlah_paket: Number(b.jumlah_paket ?? 1),
        paket_sisa:
          b.paket_sisa && typeof b.paket_sisa === 'object'
            ? {
                paket_id: String((b.paket_sisa as Record<string, unknown>).paket_id ?? ''),
                jumlah_paket: Number((b.paket_sisa as Record<string, unknown>).jumlah_paket ?? 1),
                jumlah: Number((b.paket_sisa as Record<string, unknown>).jumlah ?? 0),
              }
            : null,
        paket_grup: b.paket_grup ? String(b.paket_grup) : '',
        hpp_total: Number(b.hpp_total ?? 0),
      }
      const kunci = String(b.pengiriman_id)
      barangPerHari.set(kunci, [...(barangPerHari.get(kunci) ?? []), barang])
    }

    const daftar: Hari[] = (hHari.data ?? []).map((k: Record<string, unknown>) => {
      const isi = barangPerHari.get(String(k.id)) ?? []
      return {
        id: String(k.id),
        tanggal: String(k.tanggal ?? ''),
        barang: isi,
        total: isi.reduce((a, b) => a + b.jumlah, 0),
        balik: isi.reduce((a, b) => a + b.balik, 0),
      }
    })
    setDaftarHari(daftar)
    return daftar
  }, [muatFormat])

  useEffect(() => {
    void muat()
  }, [muat])

  useEffect(() => {
    if (faktur && fakturRef.current && !fakturRef.current.open) fakturRef.current.showModal()
  }, [faktur])

  const namaProduk = useCallback((id: string) => produk.find((t) => t.id === id)?.nama ?? '', [produk])
  const petaFormat = useMemo(() => new Map(format.map((f) => [f.id, f])), [format])

  // Jendela tujuh hari dihitung ulang setiap render, bukan ditahan dari saat halaman dibuka,
  // supaya aplikasi yang ditinggal lembur sampai besok pagi tetap menampilkan minggu yang benar.
  const minggu = [6, 5, 4, 3, 2, 1, 0].map((h) => tanggalKe(h))
  const perTanggal = useMemo(() => new Map(daftarHari.map((h) => [h.tanggal, h])), [daftarHari])
  const totalMinggu = minggu.reduce((a, t) => a + (perTanggal.get(t)?.total ?? 0), 0)
  const balikMinggu = minggu.reduce((a, t) => a + (perTanggal.get(t)?.balik ?? 0), 0)
  const hariAdaKirim = minggu.filter((t) => perTanggal.has(t)).length

  const belumAdaProduk = produk.length === 0
  const terpilih = perTanggal.get(pilihTanggal)
  const hariId = terpilih?.id ?? null
  // Yang dilihat operator = draft hari itu kalau ada, kalau belum isi yang sudah tersimpan.
  // Daftar tersimpan dibuat sekali per data, bukan per render, supaya kunci barisnya tidak berubah
  // dan kotak isian tidak kehilangan fokus saat diketik.
  const tersimpan = useMemo(() => jadiBaris(terpilih), [terpilih])
  const baris = isi[pilihTanggal] ?? tersimpan
  const adaDraft = pilihTanggal in isi
  const draftKosong = baris.every(
    (b) =>
      !b.template_id &&
      !b.jumlah.trim() &&
      !b.harga_jual.trim() &&
      !b.pembeli.trim() &&
      !b.paket_id &&
      !b.paket.trim() &&
      !b.sisa_paket_id &&
      !b.sisa_paket.trim() &&
      !b.sisa_jumlah.trim(),
  )
  // Hari ini sudah tersimpan dan formnya baru dikosongkan oleh penyimpanan sebelumnya: isian
  // berikutnya adalah kiriman tambahan, bukan pengganti seluruh daftar hari itu.
  const menambah = Boolean(hariId) && Boolean(tambahSetelah[pilihTanggal])
  const ini = hariIni()
  // Tanggal yang dipilih ikut berganti sendiri saat lewat tengah malam — tapi hanya selama
  // operator masih memegang hari yang dulu "hari ini". Yang sedang mengoreksi kirim kemarin
  // tidak boleh dilompatkan. Draft tiap tanggal tersimpan terpisah, jadi yang belum ditekan
  // Simpan tidak ikut berpindah hari.
  const tanggalAwal = useRef(ini)
  useEffect(() => {
    if (ini === tanggalAwal.current) return
    if (pilihTanggal === tanggalAwal.current) setPilihTanggal(ini)
    tanggalAwal.current = ini
  }, [ini, pilihTanggal])
  const balikPerBaris = new Map((terpilih?.barang ?? []).map((b) => [b.id, b]))
  // Baris tanpa template paket disimpan dengan jumlah_paket 1 supaya angkanya tidak berubah, tapi
  // paket itu tidak pernah memakai bekal apa pun — jadi tidak ikut dihitung di rekap, sama
  // seperti di pesan simpan.
  const totalPaketHari = (terpilih?.barang ?? []).reduce(
    (a, b) => a + (b.paket_id ? b.jumlah_paket : 0) + (b.paket_sisa ? b.paket_sisa.jumlah_paket : 0),
    0,
  )
  // Rekap dihitung per paket: varian-varian yang menumpang paket yang sama ditulis di dalam
  // satu baris, bukan dipecah jadi beberapa baris produk.
  const rekapPaket = useMemo(() => {
    const peta = new Map<string, { ketua: Barang | null; baris: Barang[] }>()
    for (const b of terpilih?.barang ?? []) {
      const kunci = b.paket_grup || b.id
      const isi = peta.get(kunci) ?? { ketua: null, baris: [] }
      isi.baris.push(b)
      if (b.paket_id && !isi.ketua) isi.ketua = b
      peta.set(kunci, isi)
    }
    return [...peta.values()].map((p, i) => {
      const ketua = p.ketua ?? p.baris[0]
      const f = ketua.paket_id ? petaFormat.get(ketua.paket_id) : undefined
      const sisaF = ketua.paket_sisa ? petaFormat.get(ketua.paket_sisa.paket_id) : undefined
      let hpp = 0
      let omset = 0
      for (const b of p.baris) {
        hpp += b.hpp_total
        omset += b.harga_jual * b.jumlah
      }
      return {
        ketua,
        baris: p.baris,
        f,
        sisaF,
        urutan: i,
        jumlah: p.baris.reduce((a, b) => a + b.jumlah, 0),
        balik: p.baris.reduce((a, b) => a + b.balik, 0),
        hpp: bulatUang(hpp),
        omset: bulatUang(omset),
      }
    })
  }, [terpilih, petaFormat])

  // Klik judul kolom mengurutkan ulang; No. mengembalikan urutan seperti ditulis operator.
  const { urut, klikUrut, urutAwal, ariaUrut } = useUrut('urutan')
  const rekapUrut = useMemo(
    () =>
      urutkan(rekapPaket, urut, {
        urutan: (p) => p.urutan,
        paket: [(p) => (p.f ? p.f.nama : ''), (p) => p.urutan],
        isi: [
          (p) => p.baris.map((b) => b.template_nama).join(' · '),
          (p) => p.urutan,
        ],
        jumlah: [(p) => p.jumlah, (p) => p.urutan],
        hpp: [(p) => p.hpp, (p) => p.urutan],
        omset: [(p) => p.omset, (p) => p.urutan],
        pembeli: [(p) => p.ketua.pembeli, (p) => p.urutan],
        balik: [(p) => p.balik, (p) => p.urutan],
      }),
    [rekapPaket, urut],
  )

  const totalHppHari = bulatUang(rekapPaket.reduce((a, p) => a + p.hpp, 0))
  const totalOmsetHari = bulatUang(rekapPaket.reduce((a, p) => a + p.omset, 0))
  const fakturNomor = faktur ? `NS-${faktur.tanggal.replaceAll('-', '')}` : ''
  const fakturPembeli = faktur
    ? [...new Set(faktur.barang.map((b) => b.pembeli.trim()).filter(Boolean))].join(', ')
    : ''
  const fakturTotal = faktur
    ? bulatUang(faktur.barang.reduce((a, b) => a + b.harga_jual * b.jumlah, 0))
    : 0

  // Semua perubahan isian lewat sini, supaya draft milik tanggal yang lagi dibuka yang tertulis,
  // bukan draft tanggal lain yang kebetulan masih tersimpan.
  function tulisBaris(ganti: (lama: BarisForm[]) => BarisForm[]) {
    setIsi((d) => ({ ...d, [pilihTanggal]: ganti(d[pilihTanggal] ?? tersimpan) }))
  }

  function buangDraft() {
    setHapusSiap(null)
    setIsi((d) => {
      if (!(pilihTanggal in d)) return d
      const baru = { ...d }
      delete baru[pilihTanggal]
      return baru
    })
    // Daftar tersimpan dibuka lagi, jadi tombol Simpan berikutnya memperbaiki isi yang terlihat.
    setTambahSetelah((d) => {
      if (!d[pilihTanggal]) return d
      const baru = { ...d }
      delete baru[pilihTanggal]
      return baru
    })
  }

  function gantiBaris(i: number, ganti: Partial<BarisForm>) {
    tulisBaris((lama) => lama.map((b, j) => (j === i ? { ...b, ...ganti } : b)))
  }

  // Satu kartu = satu paket. Varian di dalamnya berbagi pembeli, template paket, dan angka paket,
  // jadi semua isian paket ditulis ke seluruh baris grup sekaligus.
  const paketTampil = useMemo(() => {
    const hasil: { grup: string; nomor: number; baris: { b: BarisForm; i: number }[] }[] = []
    const posisi = new Map<string, number>()
    baris.forEach((b, i) => {
      const pos = posisi.get(b.grup)
      if (pos === undefined) {
        posisi.set(b.grup, hasil.length)
        hasil.push({ grup: b.grup, nomor: hasil.length + 1, baris: [{ b, i }] })
      } else {
        hasil[pos].baris.push({ b, i })
      }
    })
    return hasil
  }, [baris])

  function jumlahGrup(rows: BarisForm[]) {
    return rows.reduce((a, b) => {
      const n = Math.round(numerik(b.jumlah))
      return a + (Number.isFinite(n) && n > 0 ? n : 0)
    }, 0)
  }

  // Jumlah paket dan sisa dihitung dari SELURUH varian satu paket, bukan per baris. Angka yang
  // sudah ditulis lebih besar dari minimal tidak diturunkan; autoPaket=false dipakai saat
  // operator sendiri yang mengetik jumlah paketnya.
  function ukurGrup(rows: BarisForm[], autoPaket: boolean) {
    const contoh = rows[0]
    const total = jumlahGrup(rows)
    const f = contoh.paket_id ? petaFormat.get(contoh.paket_id) : undefined
    let paket = contoh.paket
    if (autoPaket && f) {
      const minimal = paketPas(total, f.muat)
      if (minimal) {
        const ditulis = Math.round(numerik(contoh.paket))
        if (!(Number.isFinite(ditulis) && ditulis >= Number(minimal))) paket = minimal
      }
    }
    let sisa_jumlah = contoh.sisa_jumlah
    let sisa_paket = contoh.sisa_paket
    let sisa_paket_id = contoh.sisa_paket_id
    if (DEMO) {
      const ke = Math.round(numerik(paket))
      const sisa = f && total > 0 && Number.isFinite(ke) && ke > 0 ? total - ke * f.muat : 0
      if (!f || !(total > 0) || !(ke > 0) || sisa <= 0) {
        sisa_jumlah = ''
        sisa_paket = ''
        sisa_paket_id = ''
      } else {
        sisa_jumlah = String(sisa)
        const sf = petaFormat.get(sisa_paket_id)
        sisa_paket = sf ? String(Math.max(1, Math.ceil(sisa / sf.muat))) : ''
      }
    }
    return { paket, sisa_jumlah, sisa_paket, sisa_paket_id }
  }

  function ubahGrup(grup: string, ubah: (b: BarisForm) => Partial<BarisForm>, autoPaket = true) {
    tulisBaris((lama) => {
      const anggota = lama.filter((b) => b.grup === grup)
      if (!anggota.length) return lama
      const diubah = anggota.map((b) => ({ ...b, ...ubah(b) }))
      const ukur = ukurGrup(diubah, autoPaket)
      const hasil = new Map(diubah.map((b) => [b.kunci, { ...b, ...ukur }]))
      return lama.map((b) => hasil.get(b.kunci) ?? b)
    })
  }

  function pilihFormat(grup: string, paketId: string) {
    ubahGrup(grup, () => ({ paket_id: paketId }), true)
  }

  function tulisJumlah(i: number, teks: string) {
    const b = baris[i]
    if (!b) return
    ubahGrup(b.grup, (x) => (x.kunci === b.kunci ? { jumlah: teks } : {}), true)
  }

  function tulisPaket(grup: string, teks: string) {
    ubahGrup(grup, () => ({ paket: teks }), false)
  }

  function pilihSisaFormat(grup: string, paketId: string) {
    tulisBaris((lama) => {
      const anggota = lama.filter((b) => b.grup === grup)
      if (!anggota.length) return lama
      const sf = petaFormat.get(paketId)
      const sisa = Math.round(numerik(anggota[0].sisa_jumlah))
      const sisa_paket = sf && sisa > 0 ? String(Math.max(1, Math.ceil(sisa / sf.muat))) : ''
      const hasil = new Map(anggota.map((b) => [b.kunci, { ...b, sisa_paket_id: paketId, sisa_paket }]))
      return lama.map((b) => hasil.get(b.kunci) ?? b)
    })
  }

  function tulisSisaJumlah(grup: string, teks: string) {
    tulisBaris((lama) => {
      const anggota = lama.filter((b) => b.grup === grup)
      if (!anggota.length) return lama
      const sf = petaFormat.get(anggota[0].sisa_paket_id)
      const sisa = Math.round(numerik(teks))
      const sisa_paket =
        sf && sisa > 0 ? String(Math.max(1, Math.ceil(sisa / sf.muat))) : anggota[0].sisa_paket
      const hasil = new Map(anggota.map((b) => [b.kunci, { ...b, sisa_jumlah: teks, sisa_paket }]))
      return lama.map((b) => hasil.get(b.kunci) ?? b)
    })
  }

  function tambahBaris() {
    tulisBaris((lama) => [...lama, barisKosong()])
  }

  // Varian baru menumpang paket yang sama: pembeli dan template paketnya ikut, produk dan jumlahnya kosong.
  function tambahVarian(grup: string) {
    tulisBaris((lama) => {
      const anggota = lama.filter((b) => b.grup === grup)
      if (!anggota.length) return lama
      const contoh = anggota[0]
      const kosong = barisKosong()
      const baru: BarisForm = {
        ...kosong,
        grup,
        pembeli: contoh.pembeli,
        paket_id: contoh.paket_id,
        paket: contoh.paket,
        sisa_paket_id: contoh.sisa_paket_id,
        sisa_paket: contoh.sisa_paket,
        sisa_jumlah: contoh.sisa_jumlah,
      }
      const akhir = lama.indexOf(anggota[anggota.length - 1])
      return [...lama.slice(0, akhir + 1), baru, ...lama.slice(akhir + 1)]
    })
  }

  // Order kembar: seluruh isi paket ikut tersalin kecuali nama pembeli, dan salinannya menempel
  // tepat di bawah paket sumber. Tiap pembeli tetap punya paket sendiri agar return-nya ketahuan.
  function salinBaris(i: number) {
    tulisBaris((lama) => {
      const asal = lama[i]
      if (!asal) return lama
      const anggota = lama.filter((b) => b.grup === asal.grup)
      const kunciBaru = barisKosong().grup
      const salinan: BarisForm[] = anggota.map((b) => ({
        ...b,
        kunci: barisKosong().kunci,
        grup: kunciBaru,
        id: null,
        pembeli: '',
      }))
      const akhir = lama.indexOf(anggota[anggota.length - 1])
      return [...lama.slice(0, akhir + 1), ...salinan, ...lama.slice(akhir + 1)]
    })
  }

  function buangBaris(i: number) {
    tulisBaris((lama) => {
      const b = lama[i]
      if (!b) return lama
      const anggota = lama.filter((x) => x.grup === b.grup)
      if (anggota.length > 1) {
        const sisaGrup = anggota.filter((x) => x.kunci !== b.kunci)
        const ukur = ukurGrup(sisaGrup, true)
        return lama
          .filter((_, j) => j !== i)
          .map((x) => (x.grup === b.grup ? { ...x, ...ukur } : x))
      }
      const tersisa = lama.filter((_, j) => j !== i)
      return tersisa.length ? tersisa : [barisKosong()]
    })
  }

  function bukaTanggal(t: string) {
    if (!t) return
    setPesan(null)
    setPilihTanggal(t)
  }

  function batal() {
    buangDraft()
    setPesan(null)
  }

  // Daftar dikirim apa adanya; paket dan varian yang kosong dibiarkan, yang setengah terisi
  // ditolak dengan menyebutkan nomor baris/paketnya supaya tidak perlu dicari satu-satu.
  function periksa(): { muatan: Muatan[] } | { galat: string } {
    const terpakai = paketTampil.filter((p) =>
      p.baris.some(
        ({ b }) =>
          b.template_id || b.jumlah.trim() || b.harga_jual.trim() || b.pembeli.trim() || b.paket_id || b.paket.trim(),
      ),
    )
    if (terpakai.length === 0) return { galat: 'Tulis dulu daftar barang yang dikirim.' }
    const muatan: Muatan[] = []
    const kunci = new Set<string>()
    for (const p of terpakai) {
      // Varian yang benar-benar kosong dilewati, sama seperti baris kosong di daftar lama.
      const isi = p.baris.filter(({ b }) => b.template_id || b.jumlah.trim())
      if (isi.length === 0) {
        return { galat: `Paket ${p.nomor} belum berisi produk. Pilih dulu barang yang dikirim, atau kosongkan paketnya.` }
      }
      const pembeli = isi[0].b.pembeli.trim()
      let total = 0
      const rincian: { b: BarisForm; n: number; harga: number; nomor: number }[] = []
      for (const { b, i } of isi) {
        const nomor = i + 1
        if (!b.template_id) {
          return { galat: `Barang di baris ${nomor} belum dipilih. Kalau barisnya belum dipakai, tekan buang saja.` }
        }
        const ditulis = numerik(b.jumlah)
        if (!Number.isFinite(ditulis) || ditulis <= 0) {
          return { galat: `Tulis dulu jumlah barang "${namaProduk(b.template_id)}" yang dikirim di baris ${nomor}, misalnya 10.` }
        }
        // Setengah barang tidak ada yang dikirim. Dulu 2,5 dibulatkan diam-diam jadi 3, dan yang
        // tersimpan berbeda dari yang operator lihat di kotaknya.
        if (!Number.isInteger(ditulis)) {
          return {
            galat: `Jumlah barang "${namaProduk(b.template_id)}" di baris ${nomor} harus utuh. Tulis 3, bukan 2,5.`,
          }
        }
        const harga = b.harga_jual.trim() ? numerik(b.harga_jual) : 0
        if (!Number.isFinite(harga) || harga < 0) {
          return { galat: `Harga jual "${namaProduk(b.template_id)}" di baris ${nomor} harus angka dan tidak minus.` }
        }
        const tanda = `${b.template_id}|${pembeli.toLowerCase()}`
        if (kunci.has(tanda)) {
          return { galat: `Barang "${namaProduk(b.template_id)}" ditulis dua kali dalam satu hari. Satukan jumlahnya jadi satu baris.` }
        }
        kunci.add(tanda)
        total += ditulis
        rincian.push({ b, n: ditulis, harga: bulatUang(harga), nomor })
      }

      const contoh = rincian[0].b
      const f = contoh.paket_id ? petaFormat.get(contoh.paket_id) : undefined
      if (contoh.paket_id && !f) {
        return { galat: `Paket ${p.nomor}: template paketnya sudah tidak ada di daftar. Buka tab Template Paket, lalu pilih lagi.` }
      }
      // Tanpa template paket, stok packing memang tidak ikut dipotong.
      if (!f) {
        for (const { b, n, harga } of rincian) {
          muatan.push({
            id: b.id,
            template_id: b.template_id,
            jumlah: n,
            harga_jual: harga,
            pembeli,
            paket_id: null,
            jumlah_paket: 1,
            paket_grup: p.grup,
          })
        }
        continue
      }
      const keDitulis = numerik(contoh.paket)
      if (!Number.isFinite(keDitulis) || keDitulis <= 0) {
        return { galat: `Tulis dulu berapa paket "${f.nama}" untuk paket ${p.nomor}, misalnya 2.` }
      }
      if (!Number.isInteger(keDitulis)) {
        return { galat: `Jumlah paket "${f.nama}" di paket ${p.nomor} harus utuh. Tulis 2, bukan 1,5.` }
      }
      const ke = keDitulis
      // Mode demo: kelebihan barang boleh ditampung format kedua, jadi paket pertama tidak
      // wajib memuat semuanya. Tanpa sisa, aturan lama tetap berlaku.
      const sisaJumlah = DEMO ? Math.round(numerik(contoh.sisa_jumlah)) : 0
      const adaSisa = DEMO && Number.isFinite(sisaJumlah) && sisaJumlah > 0
      let paketSisa: SisaPaket | null = null
      if (adaSisa) {
        if (sisaJumlah >= total) {
          return {
            galat: `Jumlah sisa di paket ${p.nomor} harus lebih kecil dari ${angka(total)} barang yang dikirim.`,
          }
        }
        const utama = total - sisaJumlah
        if (utama > ke * f.muat) {
          return {
            galat: `Paket pertama "${f.nama}" di paket ${p.nomor} hanya memuat ${angka(
              ke * f.muat,
            )} barang, sedangkan ${angka(utama)} barang harus masuk ke sana. Kurangi sisa atau tambah jumlah paket pertama.`,
          }
        }
        if (!contoh.sisa_paket_id) {
          return {
            galat: `Pilih dulu template paket untuk ${angka(sisaJumlah)} barang sisa di paket ${p.nomor}.`,
          }
        }
        const sf = petaFormat.get(contoh.sisa_paket_id)
        if (!sf) {
          return {
            galat: `Paket ${p.nomor}: template paket sisa sudah tidak ada di daftar. Buka tab Template Paket, lalu pilih lagi.`,
          }
        }
        const sisaKeDitulis = numerik(contoh.sisa_paket)
        if (!Number.isFinite(sisaKeDitulis) || sisaKeDitulis <= 0) {
          return {
            galat: `Tulis dulu berapa paket "${sf.nama}" untuk ${angka(
              sisaJumlah,
            )} barang sisa di paket ${p.nomor}, misalnya 1.`,
          }
        }
        if (!Number.isInteger(sisaKeDitulis)) {
          return {
            galat: `Jumlah paket sisa "${sf.nama}" di paket ${p.nomor} harus utuh. Tulis 1, bukan 0,5.`,
          }
        }
        const sisaKe = sisaKeDitulis
        if (sisaKe * sf.muat < sisaJumlah) {
          return {
            galat: `Template paket sisa "${sf.nama}" muat ${angka(sf.muat)} barang. ${angka(
              sisaJumlah,
            )} barang butuh paling sedikit ${angka(Math.ceil(sisaJumlah / sf.muat))} paket.`,
          }
        }
        paketSisa = { paket_id: sf.id, jumlah_paket: sisaKe, jumlah: sisaJumlah }
      } else if (ke * f.muat < total) {
        return {
          galat: `Template paket "${f.nama}" muat ${angka(f.muat)} barang. ${angka(total)} barang butuh paling sedikit ${angka(
            Math.ceil(total / f.muat),
          )} paket.`,
        }
      }
      rincian.forEach(({ b, n, harga }, urut) => {
        muatan.push({
          id: b.id,
          template_id: b.template_id,
          jumlah: n,
          harga_jual: harga,
          pembeli,
          paket_id: urut === 0 ? f.id : null,
          jumlah_paket: urut === 0 ? ke : 1,
          ...(urut === 0 && paketSisa ? { paket_sisa: paketSisa } : {}),
          paket_grup: p.grup,
        })
      })
    }
    return { muatan }
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const hasil = periksa()
    if ('galat' in hasil) return setPesan({ nada: 'salah', teks: hasil.galat })
    const jumlahBarang = hasil.muatan.reduce((a, b) => a + b.jumlah, 0)
    // Baris lama tanpa template paket dikirim dengan jumlah_paket 1 supaya nilainya tidak berubah,
    // tapi paket itu tidak pernah dihitung dari bekal apa pun — ikut menambahnya jadi 1 paket
    // palsu di pesan.
    const totalPaket = hasil.muatan.reduce(
      (a, b) => a + (b.paket_id ? b.jumlah_paket : 0) + (b.paket_sisa ? b.paket_sisa.jumlah_paket : 0),
      0,
    )
    const paketTeks = hasil.muatan.some((b) => b.paket_id) ? ` (${angka(totalPaket)} paket)` : ''

    // Form yang baru dikosongkan setelah simpan berarti operator sedang menyiapkan kiriman
    // berikutnya. Baris lama ikut dikirim apa adanya supaya penyapu di database tidak
    // menganggapnya dihapus.
    const tambah = menambah
    const lama: Muatan[] = tambah
      ? (terpilih?.barang ?? []).map((b) => ({
          id: b.id,
          template_id: b.template_id,
          jumlah: b.jumlah,
          harga_jual: b.harga_jual,
          pembeli: b.pembeli,
          paket_id: b.paket_id || null,
          jumlah_paket: b.jumlah_paket,
          ...(b.paket_sisa ? { paket_sisa: b.paket_sisa } : {}),
          paket_grup: b.paket_grup || b.id,
        }))
      : []
    const muatan = tambah ? [...lama, ...hasil.muatan] : hasil.muatan

    if (hariId && !izinMaster(peran)) {
      setMinta({
        tabel: 'pengiriman',
        barisId: hariId,
        aksi: 'ubah',
        usulan: { p_tanggal: pilihTanggal, p_barang: muatan },
        ringkas: `kirim ${tanggalPendek(pilihTanggal)}`,
        judul: 'Minta izin mengubah catatan kirim',
      })
      setPesan(null)
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = hariId
      ? await supabase.rpc('ubah_pengiriman', { p_id: hariId, p_tanggal: pilihTanggal, p_barang: muatan })
      : await supabase.rpc('catat_pengiriman', { p_tanggal: pilihTanggal, p_barang: muatan })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: pesanGalat(error) })
    }
    const daftar = await muat()
    setSibuk(false)
    // Form dikosongkan walaupun baca ulang gagal: catatannya sudah pasti masuk. Isian lama
    // dibiarkan akan membuat tombol Simpan bisa ditekan lagi dan hari itu ditolak terus oleh
    // aturan "sudah punya catatan kirim". Daftar yang tersimpan tetap ada di Rekap dan bisa
    // dibuka lagi lewat tombol "Muat daftar tersimpan".
    setHapusSiap(null)
    setIsi((d) => ({ ...d, [pilihTanggal]: [barisKosong()] }))
    setTambahSetelah((d) => ({ ...d, [pilihTanggal]: true }))
    if (!daftar)
      return setPesan({
        nada: 'salah',
        teks:
          `Kirim ${tanggalPendek(pilihTanggal)} sudah tersimpan, tapi daftarnya belum berhasil dimuat ulang. ` +
          'Buka menu lain lalu kembali lagi ke Data Pengiriman.',
      })
    setPesan({
      nada: 'ok',
      teks: tambah
        ? `${angka(jumlahBarang)} barang dari ${hasil.muatan.length} produk${paketTeks} ditambahkan ke kirim ${tanggalPendek(
            pilihTanggal,
          )}.`
        : hariId
          ? `Kirim ${tanggalPendek(pilihTanggal)} diperbaiki: ${angka(jumlahBarang)} barang dari ${
              hasil.muatan.length
            } produk${paketTeks}.`
          : `${angka(jumlahBarang)} barang dari ${hasil.muatan.length} produk${paketTeks} tercatat kirim ${tanggalPendek(
              pilihTanggal,
            )}.${daftar.some((x) => x.tanggal === pilihTanggal) ? '' : ' Hari itu belum muncul di kalender tujuh hari.'}`,
    })
  }

  async function hapusHari() {
    if (sibuk || !hariId) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'pengiriman',
        barisId: hariId,
        aksi: 'hapus',
        ringkas: `kirim ${tanggalPendek(pilihTanggal)}`,
        judul: 'Minta izin menghapus catatan kirim',
      })
      return
    }
    if (hapusSiap !== hariId) {
      setHapusSiap(hariId)
      return setPesan({
        nada: 'salah',
        teks: `Tekan Hapus sekali lagi untuk membuang seluruh daftar kirim ${tanggalPendek(pilihTanggal)}.`,
      })
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('hapus_pengiriman', { p_id: hariId })
    if (error) {
      setSibuk(false)
      setHapusSiap(null)
      return setPesan({ nada: 'salah', teks: pesanGalat(error) })
    }
    const daftar = await muat()
    setSibuk(false)
    if (!daftar)
      return setPesan({
        nada: 'salah',
        teks: `Catatan kirim ${tanggalPendek(pilihTanggal)} terhapus, tapi daftarnya belum berhasil dimuat ulang. Buka menu lain lalu kembali lagi ke Data Pengiriman.`,
      })
    buangDraft()
    setPesan({ nada: 'ok', teks: `Catatan kirim ${tanggalPendek(pilihTanggal)} dihapus.` })
  }

  function bukaFaktur() {
    if (!terpilih) return
    setFaktur(terpilih)
  }

  const beralih = (
    <div className="segmen segmen-tab" role="group" aria-label="Bagian pengiriman">
      <button type="button" onClick={() => setTab('paket')} aria-pressed={tab === 'paket'}>
        <Package size={15} /> Template Paket
      </button>
      <button type="button" onClick={() => setTab('kirim')} aria-pressed={tab === 'kirim'}>
        <Truck size={15} /> Daftar Kirim
      </button>
    </div>
  )

  // Halaman template paket berdiri sendiri, jadi tidak perlu ikut memuat daftar kirim.
  if (tab === 'paket') {
    return (
      <div className="flex flex-col gap-4 sm:gap-5">
        {beralih}
        <FormatPaket setelahUbah={() => void muatFormat()} peran={peran} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {beralih}
      {minta && (
        <PanelIzin
          minta={minta}
          onTutup={() => setMinta(null)}
          onTerkirim={(teks) => {
            setMinta(null)
            setHapusSiap(null)
            setPesan({ nada: 'ok', teks })
          }}
        />
      )}
      <section className="kaca flex flex-col gap-3.5 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <CalendarDays size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Tujuh hari terakhir</h2>
              <p className="bagian-sub">
                Tekan salah satu tanggal untuk membuka daftar barang yang kirim hari itu. Angka kecil di bawah
                tanggal = total barang yang berangkat.
              </p>
            </div>
          </div>
          <label className="ruas w-44">
            <span className="label">Buka tanggal lain</span>
            <input
              type="date"
              value={pilihTanggal}
              onChange={(e) => bukaTanggal(e.target.value)}
              aria-label="Buka tanggal kirim lain"
              className="isian"
            />
          </label>
        </div>

        <div className="kalender">
          {minggu.map((t) => {
            const h = perTanggal.get(t)
            return (
              <button
                key={t}
                type="button"
                onClick={() => bukaTanggal(t)}
                aria-pressed={t === pilihTanggal}
                aria-label={`${namaHari(t)} ${tanggalPendek(t)}${h ? `, ${angka(h.total)} barang dikirim` : ', belum ada kirim'}`}
                className={t === ini ? 'kini' : undefined}
              >
                <span className="kal-nama">{namaHari(t)}</span>
                <span className="kal-angka">{Number(t.slice(8, 10))}</span>
                {h ? <span className="kal-jumlah">{angka(h.total)}</span> : <span className="kal-kosong">—</span>}
              </button>
            )
          })}
        </div>

        <div className="kaca-dalam flex flex-wrap items-center gap-2 px-3 py-2.5">
          {memuat ? (
            <span className="chip chip-kaca">
              <Loader2 size={13} className="animate-spin" /> Memuat data kirim…
            </span>
          ) : (
            <>
              <span className="chip chip-kaca">
                <Truck size={13} /> {angka(totalMinggu)} barang minggu ini
              </span>
              <span className="chip chip-kaca">{hariAdaKirim} hari ada kirim</span>
              {balikMinggu > 0 && <span className="chip chip-selisih">Return {angka(balikMinggu)} barang</span>}
            </>
          )}
        </div>
      </section>

      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Plus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul" data-tur="pengiriman-judul">
                {hariId ? (menambah ? 'Tambah kiriman' : 'Perbaiki daftar kirim') : 'Catat kirim'}{' '}
                {tanggalPendek(pilihTanggal)} ({namaHari(pilihTanggal)})
              </h2>
              <p className="bagian-sub">
                Satu hari satu daftar berisi paket. Satu paket boleh memuat beberapa varian: tulis produk dan jumlah
                tiap varian, lalu pilih satu template paket untuk seluruh isinya. Pembeli boleh dikosongkan kalau
                paketnya untuk satu orang. Angka inilah yang dipakai menghitung sisa stok barang jadi di menu
                Produksi; stok bahan yang dipilih terpotong sekali per paket.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hariId && draftKosong && (
              <button type="button" onClick={batal} className="tombol tombol-halus">
                <Undo2 size={15} />
                Muat daftar tersimpan
              </button>
            )}
            {hariId && (
              <button
                type="button"
                onClick={() => void hapusHari()}
                disabled={sibuk}
                className="tombol tombol-halus"
              >
                <Trash2 size={15} />
                {hapusSiap === hariId
                  ? `Yakin? Hapus kirim ${tanggalPendek(pilihTanggal)}`
                  : `Hapus kirim ${tanggalPendek(pilihTanggal)}`}
              </button>
            )}
          </div>
        </div>

        {hariId && draftKosong && (
          <p className="bantuan">
            Daftar yang tersimpan sudah kosong dari form dan tetap ada di Rekap di bawah. Isian baru yang disimpan
            akan menambah daftar hari itu, bukan menggantinya. Tekan “Muat daftar tersimpan” kalau mau mengoreksi
            isi yang sudah ada.
          </p>
        )}

        {belumAdaProduk ? (
          <p className="bantuan">
            Belum ada template produk di menu Produksi. Buat satu template dulu supaya pengiriman punya produk yang
            bisa dipilih.
          </p>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={simpan}>
            {paketTampil.map((p) => {
              const utama = p.baris[0].b
              const nomorKetua = p.baris[0].i + 1
              const f = utama.paket_id ? petaFormat.get(utama.paket_id) : undefined
              const total = jumlahGrup(p.baris.map((x) => x.b))
              const ke = Math.round(numerik(utama.paket))
              const minimal = f && total > 0 ? Math.ceil(total / f.muat) : 0
              const sisaF = utama.sisa_paket_id ? petaFormat.get(utama.sisa_paket_id) : undefined
              const sisaQty = Math.round(numerik(utama.sisa_jumlah))
              const sisaKe = Math.round(numerik(utama.sisa_paket))
              // Blok sisa muncul selama ada barang yang tidak tertampung paket pertama.
              const sisaTampil = DEMO && !!f && total > 0 && (sisaQty > 0 || total > ke * f.muat)
              const utamaQty = sisaQty > 0 ? total - sisaQty : Math.min(total, ke * (f?.muat ?? 0))
              // Peringatan "kurang paket" hanya untuk barang yang tidak punya format kedua.
              const kurang = minimal > ke && !(sisaQty > 0 && sisaF)
              return (
                <div key={p.grup} className="kaca-dalam flex flex-col gap-3 px-3 py-3">
                  <div className="flex flex-wrap items-end justify-between gap-2.5">
                    <label className="ruas min-w-0 flex-1 sm:max-w-md">
                      <span className="label">Pembeli</span>
                      <input
                        value={utama.pembeli}
                        onChange={(e) => ubahGrup(p.grup, () => ({ pembeli: e.target.value }))}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="Kosongkan kalau untuk 1 orang saja"
                        aria-label={`Pembeli paket ${p.nomor}`}
                        className="isian"
                      />
                    </label>
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="chip chip-kaca">
                        Paket {p.nomor}
                        {p.baris.length > 1 ? ` · ${p.baris.length} varian` : ''}
                      </span>
                      {utama.template_id && (
                        <button
                          type="button"
                          onClick={() => salinBaris(p.baris[0].i)}
                          disabled={sibuk}
                          title="Salin seluruh isi paket ini untuk pembeli lain"
                          aria-label={`Salin baris ${nomorKetua}`}
                          className="tautan-ikon"
                        >
                          <Copy size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    {p.baris.map(({ b, i }) => {
                      const tersimpan = b.id ? balikPerBaris.get(b.id) : undefined
                      return (
                        <div
                          key={b.kunci}
                          className="grid items-end gap-3 rounded-[10px] border border-[var(--garis)] px-2.5 py-2.5 sm:grid-cols-12"
                        >
                          <div className="col-span-12 sm:col-span-4">
                            <CariProduk
                              produk={produk}
                              nilai={b.template_id ? namaProduk(b.template_id) : ''}
                              label={`Produk baris ${i + 1}`}
                              caption="Produk"
                              onPilih={(t) =>
                                gantiBaris(i, {
                                  template_id: t.id,
                                  harga_jual: b.template_id === t.id ? b.harga_jual : angka(t.jual),
                                })
                              }
                            />
                          </div>
                          <label className="ruas col-span-4 sm:col-span-2">
                            <span className="label">Jumlah barang yang dikirim</span>
                            <input
                              value={b.jumlah}
                              onChange={(e) => tulisJumlah(i, angkaSaja(e.target.value))}
                              inputMode="numeric"
                              placeholder="0"
                              aria-label={`Jumlah barang yang dikirim baris ${i + 1}`}
                              className="isian angka text-right"
                            />
                          </label>
                          <label className="ruas col-span-4 sm:col-span-3">
                            <span className="label">Harga jual per barang (Rp)</span>
                            <RupiahInput
                              nilai={b.harga_jual}
                              onNilai={(v) => gantiBaris(i, { harga_jual: v })}
                              aria-label={`Harga jual per barang baris ${i + 1}`}
                            />
                          </label>
                          <div className="col-span-4 flex items-center justify-end gap-1.5 sm:col-span-3">
                            {b.id && (
                              <button
                                type="button"
                                onClick={() => bukaReturn(b.id as string)}
                                disabled={sibuk}
                                title="Catat return dari kiriman ini"
                                aria-label={`Return barang baris ${i + 1}`}
                                className="tautan-ikon"
                              >
                                <Undo2 size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => buangBaris(i)}
                              disabled={sibuk}
                              title={p.baris.length > 1 ? 'Buang varian ini dari paket' : 'Buang paket ini'}
                              aria-label={
                                p.baris.length > 1 ? `Buang varian baris ${i + 1}` : `Buang baris ${i + 1}`
                              }
                              className="tautan-ikon tautan-bahaya"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                          {tersimpan?.balik ? (
                            <p className="bantuan col-span-12">
                              <span className="chip chip-selisih">Return {angka(tersimpan.balik)} barang</span> dari{' '}
                              {angka(tersimpan.jumlah)} barang {tersimpan.template_nama}
                              {tersimpan.pembeli ? ` · ${tersimpan.pembeli}` : ''}. Jumlahnya baru boleh diubah lagi
                              setelah catatan returnnya dihapus.
                            </p>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => tambahVarian(p.grup)}
                    disabled={sibuk}
                    className="tombol tombol-halus self-start"
                  >
                    <Plus size={15} />
                    Tambah Varian Barang
                  </button>

                  <div className="grid items-end gap-3 sm:grid-cols-12">
                    <label className="ruas col-span-12 sm:col-span-5">
                      <span className="label">Template paket</span>
                      <select
                        value={utama.paket_id}
                        onChange={(e) => pilihFormat(p.grup, e.target.value)}
                        disabled={sibuk}
                        aria-label={`Template paket ${p.nomor}`}
                        className="isian"
                      >
                        <option value="">
                          {format.length === 0 ? 'Tanpa template paket' : 'Pilih template paket (opsional)'}
                        </option>
                        {format.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.nama} (muat {angka(x.muat)} barang)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="ruas col-span-6 sm:col-span-2">
                      <span className="label">Jumlah paket</span>
                      <input
                        value={utama.paket}
                        onChange={(e) => tulisPaket(p.grup, angkaSaja(e.target.value))}
                        inputMode="numeric"
                        placeholder="0"
                        aria-label={`Jumlah paket ${p.nomor}`}
                        className="isian angka text-right"
                        disabled={sibuk || !utama.paket_id}
                      />
                    </label>
                    <p className="bantuan col-span-12 self-end sm:col-span-5">
                      {!f ? (
                        format.length === 0 ? (
                          'Template paket opsional. Tanpa template, stok packing tidak dipotong.'
                        ) : utama.id ? (
                          'Baris lama tanpa template paket. Stok packing kejadian ini memang tidak pernah terpotong.'
                        ) : (
                          'Template paket opsional. Pilih jika bahan packingnya perlu ikut dipotong dari stok.'
                        )
                      ) : (
                        <>
                          {f.bekal.length === 0 ? 'Format ini belum diisi bekal' : bekalTeks(f)} per paket
                          {ke > 1 ? ` · ${angka(ke)} paket` : ''}
                          {kurang ? ` (kurang, perlu ${angka(minimal)} paket)` : ''}
                        </>
                      )}
                    </p>
                  </div>

                  {sisaTampil && (
                    <div className="grid items-end gap-3 rounded-[10px] border border-dashed border-[var(--garis)] px-3 py-3 sm:grid-cols-12">
                      <p className="bantuan col-span-12">
                        Paket pertama {f.nama} × {angka(ke)} untuk {angka(utamaQty)} barang.
                        {sisaQty > 0
                          ? ` Sisa ${angka(sisaQty)} barang terlalu banyak untuk masuk ke sana, jadi dipaketkan dengan format di bawah.`
                          : ` Sisa ${angka(Math.max(0, total - utamaQty))} barang belum tertampung. Tulis jumlah sisanya, atau tambah jumlah paket pertama.`}
                      </p>
                      <label className="ruas col-span-12 sm:col-span-4">
                        <span className="label">Jumlah barang sisa</span>
                        <input
                          value={utama.sisa_jumlah}
                          onChange={(e) => tulisSisaJumlah(p.grup, angkaSaja(e.target.value))}
                          inputMode="numeric"
                          placeholder="0"
                          aria-label={`Jumlah barang sisa ${p.nomor}`}
                          className="isian angka text-right"
                        />
                      </label>
                      <label className="ruas col-span-6 sm:col-span-5">
                        <span className="label">Template paket sisa</span>
                        <select
                          value={utama.sisa_paket_id}
                          onChange={(e) => pilihSisaFormat(p.grup, e.target.value)}
                          disabled={sibuk || format.length === 0}
                          aria-label={`Template paket sisa ${p.nomor}`}
                          className="isian"
                        >
                          <option value="">Pilih template paket</option>
                          {format.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.nama} (muat {angka(x.muat)} barang)
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="ruas col-span-6 sm:col-span-3">
                        <span className="label">Jumlah paket sisa</span>
                        <input
                          value={utama.sisa_paket}
                          onChange={(e) => ubahGrup(p.grup, () => ({ sisa_paket: angkaSaja(e.target.value) }), false)}
                          inputMode="numeric"
                          placeholder="0"
                          aria-label={`Jumlah paket sisa ${p.nomor}`}
                          className="isian angka text-right"
                        />
                      </label>
                      <p className="bantuan col-span-12">
                        {!sisaF
                          ? 'Pilih template paket untuk sisanya; bahan yang dipakai ikut terpotong dari stok masing-masing.'
                          : (
                            <>
                              {bekalTeks(sisaF)} per paket
                              {sisaKe > 1 ? ` · ${angka(sisaKe)} paket` : ''}
                              {sisaKe * sisaF.muat < sisaQty
                                ? ` (kurang, perlu ${angka(Math.ceil(sisaQty / sisaF.muat))} paket)`
                                : ''}
                            </>
                          )}
                      </p>
                    </div>
                  )}
                </div>
              )
            })}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <button type="button" onClick={tambahBaris} className="tombol tombol-halus">
                <Plus size={15} />
                Tambah Barang Kirim
              </button>
              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {adaDraft && !draftKosong && (
                  <button type="button" onClick={batal} className="tombol tombol-batal">
                    <X size={15} />
                    Batal
                  </button>
                )}
                <button type="submit" className="tombol tombol-utama" disabled={sibuk || memuat}>
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  {sibuk
                    ? 'Menyimpan…'
                    : hariId
                      ? menambah
                        ? 'Tambah kiriman'
                        : 'Simpan perubahan'
                      : 'Simpan data kirim'}
                </button>
              </div>
            </div>
          </form>
        )}

        {pesan && (
          <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
            {pesan.nada === 'ok' ? (
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            ) : (
              <CircleAlert size={15} className="mt-0.5 shrink-0" />
            )}
            {pesan.teks}
          </p>
        )}
      </section>

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <ClipboardList size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">
                Rekap kirim {tanggalPendek(pilihTanggal)} ({namaHari(pilihTanggal)})
              </h2>
              <p className="bagian-sub">
                Isi tanggal {tanggalTampil(pilihTanggal)} apa adanya, termasuk yang sudah di-return. Dihitung per
                paket. Varian tiap paket ditulis di dalam barisnya. HPP paket sudah termasuk bekal packing; omset
                memakai harga jual yang disimpan saat barang dikirim. Baris terakhir totalnya.
              </p>
            </div>
          </div>
          {terpilih && (
            <button
              type="button"
              onClick={bukaFaktur}
              title="Lihat faktur sebelum dicetak"
              className="tombol tombol-halus"
            >
              <Printer size={15} />
              Cetak faktur
            </button>
          )}
        </div>

        {!terpilih ? (
          <p className="bantuan">Belum ada catatan kirim di {tanggalTampil(pilihTanggal)}.</p>
        ) : (
          <>
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-10">
                      <UrutNo onKlik={urutAwal} />
                    </th>
                    <th className="w-44" aria-sort={ariaUrut('paket')}>
                      <UrutJudul label="Paket dipakai" kunci="paket" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th aria-sort={ariaUrut('isi')}>
                      <UrutJudul label="Isi paket" kunci="isi" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-20 text-right" aria-sort={ariaUrut('jumlah')}>
                      <UrutJudul label="Jumlah" kunci="jumlah" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-28 text-right" aria-sort={ariaUrut('hpp')}>
                      <UrutJudul label="HPP paket" kunci="hpp" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-28 text-right" aria-sort={ariaUrut('omset')}>
                      <UrutJudul label="Omset" kunci="omset" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-36" aria-sort={ariaUrut('pembeli')}>
                      <UrutJudul label="Pembeli" kunci="pembeli" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-20 text-right" aria-sort={ariaUrut('balik')}>
                      <UrutJudul label="Return" kunci="balik" urut={urut} onKlik={klikUrut} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rekapUrut.map((p, i) => {
                    const ketua = p.ketua
                    const { f, sisaF } = p
                    return (
                      <tr key={ketua.paket_grup || ketua.id}>
                        <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                        <td className="text-[0.8rem]">
                          {f ? `${f.nama} × ${angka(ketua.jumlah_paket)}` : 'tanpa template paket'}
                          {ketua.paket_sisa && sisaF
                            ? ` + ${sisaF.nama} × ${angka(ketua.paket_sisa.jumlah_paket)}`
                            : ''}
                        </td>
                        <td className="text-[0.8rem]">
                          {p.baris.map((b) => (
                            <p key={b.id} className="leading-snug">
                              <span className="font-semibold">{b.template_nama}</span> · {angka(b.jumlah)} barang
                              {b.balik ? (
                                <span className="chip chip-selisih ml-1.5">return {angka(b.balik)}</span>
                              ) : null}
                            </p>
                          ))}
                        </td>
                        <td className="angka text-right font-semibold">{angka(p.jumlah)}</td>
                        <td className="angka text-right">Rp.{angka(p.hpp)}</td>
                        <td className="angka text-right">
                          Rp.{angka(p.omset)}
                        </td>
                        <td className="text-[0.8rem]">{ketua.pembeli || '—'}</td>
                        <td className={`angka text-right ${p.balik ? 'text-[var(--color-keluar)]' : ''}`}>
                          {p.balik ? angka(p.balik) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                  <tr>
                    <td />
                    <td className="angka text-[0.8rem]">{angka(totalPaketHari)} paket</td>
                    <td className="font-semibold">
                      Total {rekapPaket.length} paket · {terpilih.barang.length} varian
                    </td>
                    <td className="angka text-right font-semibold">{angka(terpilih.total)}</td>
                    <td className="angka text-right font-semibold">Rp.{angka(totalHppHari)}</td>
                    <td className="angka text-right font-semibold">
                      Rp.{angka(totalOmsetHari)}
                    </td>
                    <td />
                    <td className="angka text-right font-semibold">{angka(terpilih.balik)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {faktur &&
        createPortal(
          <dialog
            ref={fakturRef}
            className="faktur-dialog"
            aria-labelledby="faktur-judul"
            onCancel={(e) => {
              e.preventDefault()
              setFaktur(null)
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setFaktur(null)
            }}
          >
            <div className="faktur-latar">
              <div className="faktur-aksi">
                <div>
                  <h2 className="bagian-judul">Pratinjau faktur</h2>
                  <p className="bantuan">Periksa barang, pembeli, dan harga sebelum dicetak.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setFaktur(null)} className="tombol tombol-halus">
                    <X size={15} />
                    Tutup
                  </button>
                  <button type="button" onClick={() => window.print()} className="tombol tombol-utama">
                    <Printer size={15} />
                    Cetak faktur
                  </button>
                </div>
              </div>

              <article className="faktur-kertas">
                <header className="faktur-kepala">
                  <div>
                    <p className="faktur-merek">Namu Store</p>
                    <h2 id="faktur-judul">Faktur penjualan</h2>
                    <p className="faktur-keterangan">Daftar barang keluar {tanggalTampil(faktur.tanggal)}</p>
                  </div>
                  <div className="faktur-nomor">
                    <p>Nomor faktur</p>
                    <strong className="angka">{fakturNomor}</strong>
                    <p>{tanggalTampil(faktur.tanggal)}</p>
                  </div>
                </header>

                <section className="faktur-pembeli">
                  <p className="label">Pembeli</p>
                  <p>{fakturPembeli || 'Tidak dicantumkan'}</p>
                </section>

                <div className="faktur-tabel-gulir">
                  <table className="faktur-tabel">
                    <thead>
                      <tr>
                        <th>No.</th>
                        <th>Produk</th>
                        <th>Pembeli</th>
                        <th className="text-right">Jumlah</th>
                        <th className="text-right">Harga satuan</th>
                        <th className="text-right">Jumlah harga</th>
                      </tr>
                    </thead>
                    <tbody>
                      {faktur.barang.map((b, i) => (
                        <tr key={b.id}>
                          <td>{i + 1}</td>
                          <td>{b.template_nama}</td>
                          <td>{b.pembeli || 'Tidak dicantumkan'}</td>
                          <td className="angka text-right">{angka(b.jumlah)}</td>
                          <td className="angka text-right">Rp.{angka(b.harga_jual)}</td>
                          <td className="angka text-right">Rp.{angka(b.harga_jual * b.jumlah)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={3}>Total {angka(faktur.total)} barang</td>
                        <td className="angka text-right">{angka(faktur.total)}</td>
                        <td />
                        <td className="angka text-right">Rp.{angka(fakturTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <p className="faktur-catatan">
                  Faktur ini memuat seluruh barang yang dikirim pada {tanggalTampil(faktur.tanggal)}. Harga satuan
                  mengikuti harga yang disimpan saat pengiriman.
                </p>
              </article>
            </div>
          </dialog>,
          document.body,
        )}
    </div>
  )
}
