import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Boxes,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Loader2,
  Plus,
  Trash2,
  TriangleAlert,
  Truck,
  Undo2,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, numerik, pesanGalat, tanggalTampil } from '../lib/format'
import {
  bahanReturnDidukung,
  hasilReturnAwal,
  jumlahMili,
  jumlahSnapshotPerReturn,
  pembagianSamaDenganJumlah,
  PESAN_RETURN_TANPA_PROVENANCE,
} from '../lib/return-provenance'
import { DEMO } from '../lib/mode'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'


// Satu baris kiriman = satu produk untuk satu pembeli pada satu hari. Return menempel di
// sini, bukan di hari, jadi "berapa yang balik" selalu nyambung dengan barang yang benar.
type Kiriman = {
  id: string
  tanggal: string
  template_id: string
  template_nama: string
  jenis: string
  pembeli: string
  jumlah: number
  balik: number
  komposisi_snapshot?: SnapshotKomposisi
  komposisi_setengah_snapshot?: SnapshotKomposisi
  paket_snapshot?: SnapshotPaket
}
type SnapshotKomposisi = {
  versi: number
  lengkap: boolean
  items: Array<{
    jenis: string
    stok_id: string
    nama: string
    satuan: string
    jumlah_per_barang: number
    harga: number | null
    proses?: number
  }>
}
type SnapshotPaket = {
  lengkap: boolean
  paket: Array<{
    paket_id: string
    nama: string
    jumlah_paket: number
    items: Array<{ jenis: string; stok_id: string; nama: string; satuan: string; jumlah: number; harga: number | null }>
  }>
}
type TujuanStok = { id: string; nama: string; jenis: string; stok: number }
type Bahan = {
  id: string
  nama: string
  kode: string
  kategori: string
  harga: number
  satuan: string
  cara_hitung: string
  produk_per_kemasan: number
}
/** Satu baris komposisi template: bahan langsung atau komponen ½ jadi, dengan kali pakai per produk. */
type Isi = {
  template_id: string
  bahan_id: string
  komponen_id: string
  jumlah: number
  urutan: number
  per_kemasan: number
}
type Tindakan = 'stok' | 'buang' | 'perbaiki'
/** Bahan yang sudah dipilih operator, disimpan mentah supaya angkanya tidak berubah sendiri. */
type Balikan = Partial<Record<Tindakan, string>>
/** Satu baris pohon rincian_return_setengah: Proses 3 dari snapshot, 2/1 dari resep. */
type RincianNode = {
  jalur: string
  induk: string | null
  tingkat: number
  proses: number
  jenis: string
  stok_id: string
  nama: string
  satuan: string
  jumlah_per_barang: number
  harga: number
  masuk: number
  daun: boolean
}
/** Baris komposisi yang siap ditulis ke layar dan ke catat_return. */
type Rencana = {
  bahan_id: string
  jalur?: string
  daun?: boolean
  jenis?: string
  proses?: number
  stok_id?: string
  nama: string
  satuan: string
  harga: number
  jumlah: number
  porsi: Record<Tindakan, number>
  teks: Record<Tindakan, string>
  sisa: number
  seimbang: boolean
  urutan: number
}
// Baris tampilan: beberapa jalur pohon yang menunjuk barang sama di proses yang sama digabung.
type Kelompok = {
  kunci: string
  proses: number
  jenis: string
  nama: string
  satuan: string
  harga: number
  jalur: string[]
  jumlah: number
  porsi: Record<Tindakan, number>
  sisa: number
  seimbang: boolean
  daun: boolean
  urutan: number
}
const TINDAKAN_URUT: Tindakan[] = ['stok', 'perbaiki', 'buang']
type RencanaPaket = {
  bahan_id: string
  key: string
  paket_id: string
  paket_nama: string
  jenis: string
  stok_id: string
  urutan: number
  nama: string
  satuan: string
  harga: number
  jumlah: number | null
  porsi: Record<Tindakan, number>
  teks: Record<Tindakan, string>
  sisa: number
  valid: boolean
}
type BarisHasil = Pick<Rencana, 'nama' | 'satuan' | 'harga' | 'porsi'> & { jumlah: number }
type Bagian = {
  bahan_id: string
  bahan_nama: string
  bahan_satuan: string
  harga: number
  jumlah: number
  tindakan: Tindakan
  rugi: number
  paket_nama?: string
  kembali?: boolean
}
type Catatan = {
  id: string
  tanggal: string
  pengiriman_barang_id: string
  template_nama: string
  jumlah: number
  rugi: number
  catatan: string
  hasil_tipe: 'bahan' | 'barang_jadi' | 'setengah'
  hasil_template_nama: string
  baik?: number
  rusak?: number
  buang?: number
}
type Pesan = { nada: 'ok' | 'salah'; teks: string }
type Rentang = '7hari' | 'bulan' | 'sendiri'
type HasilReturn = 'bahan' | 'barang_jadi' | 'setengah' | 'urai_setengah'

const TINDAKAN: Record<Tindakan, { label: string; bantuan: string }> = {
  stok: { label: 'Simpan stok', bantuan: 'Bagiannya masih bagus dan masuk lagi ke stok gudang.' },
  buang: { label: 'Buang', bantuan: 'Jadi kerugian dan tercatat di Data Rejeck Bahan.' },
  perbaiki: { label: 'Perbaiki', bantuan: 'Menunggu diperbaiki: jumlahnya dicatat, stok belum bergerak.' },
}
const LABEL_URAI: Record<Tindakan, string> = { stok: 'Baik', perbaiki: 'Rusak', buang: 'Buang' }

// Penjelasan singkat per pilihan "Barang return masuk ke", supaya operator tidak tertukar
// antara return utuh dan urai ½ jadi (Proses 3 → 2 → 1).
const PENJELASAN_MODE: Record<HasilReturn, string> = {
  bahan:
    'Barang diurai sampai bahan mentah. Tiap bahan dibagi Baik/Rusak/Buang dan totalnya harus pas, karena bahan sudah paling bawah.',
  barang_jadi:
    'Barang kembali utuh. Bagi jadi Baik/Rusak/Buang; yang masuk stok hanya barang jadi ini, komponen di dalamnya tidak ditambah lagi.',
  setengah:
    'Barang kembali utuh dan masuk ke stok setengah jadi yang dipilih. Komponennya tidak ditambah lagi.',
  urai_setengah:
    'Barang diurai per komponen dari Proses 3. Baik di Proses 3 berarti barangnya disimpan utuh; yang tidak dinilai turun ke Proses 2, lalu ke Proses 1. Proses 1 dan bahan harus pas.'
}

// Urutan tetap tindakan di tabel hasil return, juga dipakai saat kolom Tindakan diurutkan.
const PERINGKAT_TINDAKAN: Record<Tindakan, number> = { stok: 0, buang: 1, perbaiki: 2 }

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tanggalHilang(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

// Angka porsi ditulis dengan koma desimal, sama seperti yang diketik operator, supaya bisa
// dibaca balik oleh numerik() tanpa tertukar dengan pemisah ribuan.
function teksPorsi(n: number) {
  if (!Number.isFinite(n) || n === 0) return '0'
  return String(bulat(n)).replace('.', ',')
}

function uang(n: number) {
  return Math.round(n * 100) / 100
}

// Angka yang sama dengan fun.perlu_bahan() di database dan dengan pratinjau Catat Produksi:
// berapa satuan beli bahan yang habis untuk `pakai` produk. Bahan berkemasan memakai angka
// kali pakai di template (kosong/0 dibaca sebagai sekali). `per` adalah ukuran potongan yang
// dibekukan di template; kosong/0 artinya ikut ukuran utama bahan di Daftar Bahan.
function perluDari(b: Bahan | undefined, jumlah: number, pakai: number, per: number = 0) {
  if (!b) return 0
  if (b.cara_hitung === 'kemasan') {
    const kali = jumlah > 0 ? jumlah : 1
    const takaran = per > 0 ? per : b.produk_per_kemasan
    return takaran > 0 ? bulat((pakai * kali) / takaran) : 0
  }
  return jumlah > 0 ? bulat(jumlah * pakai) : 0
}

// Rugi satu bahan dibulatkan dua desimal lebih dulu, sama seperti kolom rugi di database, dan
// angka hasil pembulatan itulah yang dijumlahkan. Menjumlahkan pecahannya lalu membulatkan
// sekali di akhir bisa selisih satu rupiah dari yang tersimpan.
function rugiSatuan(r: Pick<Rencana, 'jumlah' | 'harga'>) {
  return uang(r.jumlah * r.harga)
}

function pesanSisa(r: Pick<Rencana, 'porsi' | 'sisa' | 'satuan'>) {
  if (Object.values(r.porsi).some((n) => n < 0)) return 'Jumlah tindakan tidak boleh minus.'
  if (r.sisa < 0) return `Kurang ${angka(-r.sisa)} ${r.satuan}.`
  if (r.sisa > 0) return `Lebih ${angka(r.sisa)} ${r.satuan}.`
  return ''
}

// Tanggal form sengaja dibiarkan kosong artinya "hari ini", dan kotak tanggalnya selalu
// menampilkan hari yang berjalan. Angka yang ditahan sejak halaman dibuka akan membawa-bawa
// kemarin kalau aplikasi ditinggal menyala melewati tengah malam.
function formKosong() {
  return {
    pengiriman_barang_id: '',
    jumlah: '',
    tanggal: '',
    catatan: '',
    hasil_tipe: 'bahan' as HasilReturn,
    template_tujuan_id: '',
  }
}
type IsiForm = ReturnType<typeof formKosong>

function kemasanBisaKembali(nama: string) {
  const n = nama.toLowerCase()
  return !n.includes('lakban') && !n.includes('bubble') && !n.includes('label termal')
}

export default function DataReturn({


  kirimanAwal,
  kirimanSudahDipakai,
}: {
  kirimanAwal: string | null
  kirimanSudahDipakai: () => void
}) {
  const [kiriman, setKiriman] = useState<Kiriman[]>([])
  const [isi, setIsi] = useState<Isi[]>([])
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [tujuanStok, setTujuanStok] = useState<TujuanStok[]>([])
  const [daftar, setDaftar] = useState<Catatan[]>([])
  const [bagianPerCatatan, setBagianPerCatatan] = useState<Record<string, Bagian[]>>({})
  const [paketBagianPerCatatan, setPaketBagianPerCatatan] = useState<Record<string, Bagian[]>>({})
  const [form, setForm] = useState<IsiForm>(formKosong)
  const [baikInput, setBaikInput] = useState('')
  const [rusakInput, setRusakInput] = useState('')
  const [buangInput, setBuangInput] = useState('')
  const [balikan, setBalikan] = useState<Record<string, Balikan>>({})
  const [kembaliPaket, setKembaliPaket] = useState<Record<string, boolean>>({})
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [rentang, setRentang] = useState<Rentang>('7hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [cariKiriman, setCariKiriman] = useState<string | null>(null)
  const [kandidatKirimanBuka, setKandidatKirimanBuka] = useState(false)
  const [sorotKiriman, setSorotKiriman] = useState(0)
  const [packingDaftar, setPackingDaftar] = useState<Array<{ id: string; nama: string; satuan: string; harga: number; kuantitas: number }>>([])
  const [returnPackingDaftar, setReturnPackingDaftar] = useState<Array<{ id: string; tanggal: string; packing_id: string; packing_nama: string; satuan: string; harga: number; jumlah: number; baik: number; rusak: number; buang: number; rugi: number; catatan: string }>>([])
  const [packingPilihId, setPackingPilihId] = useState('')
  const [packingJumlah, setPackingJumlah] = useState('')
  const [packingTanggal, setPackingTanggal] = useState('')
  const [packingCatatan, setPackingCatatan] = useState('')
  const [packingBaik, setPackingBaik] = useState('')
  const [packingRusak, setPackingRusak] = useState('')
  const [packingBuang, setPackingBuang] = useState('')

  // Jendela tanggal dihitung ulang tiap render, bukan ditahan dari saat halaman dibuka:
  // aplikasi gudang ditinggal menyala melewati tengah malam, dan "7 hari terakhir" harus ikut
  // bergulir sendiri. Kalau tidak, catatan hari baru tidak muncul di daftar dan tidak ikut
  // dihitung di total.
  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [hariIni().slice(0, 8) + '01', hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]

  const muat = useCallback(async () => {
    const [hHari, hBarang, hBahan, hIsi, hBalik, hBagian, hUrai, hTemplate, hPaket, hPacking, hReturnPacking] = await Promise.all([
      supabase.from('pengiriman').select('id,tanggal').order('tanggal', { ascending: false }),
      supabase
        .from('pengiriman_barang')
        .select(
          DEMO
            ? '*'
            : 'id,pengiriman_id,template_id,template_nama,pembeli,jumlah,urutan,komposisi_snapshot,komposisi_setengah_snapshot,paket_snapshot',
        )
        .order('urutan', { ascending: true }),
      supabase
        .from('bahan')
        .select('id,nama,kode,kategori,harga,satuan,cara_hitung,produk_per_kemasan')
        .order('nama', { ascending: true }),
      supabase
        .from('template_bahan')
        .select('template_id,bahan_id,komponen_id,jumlah,urutan,per_kemasan')
        .order('urutan', { ascending: true }),
      supabase
        .from('return_barang')
        .select('id,tanggal,pengiriman_barang_id,jumlah,rugi,catatan,hasil_tipe,hasil_template_id,hasil_template_nama,baik,rusak,buang')
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false }),
      supabase
        .from('return_bagian')
        .select('return_id,bahan_id,bahan_nama,bahan_satuan,harga,jumlah,tindakan,rugi,urutan')
        .order('urutan', { ascending: true }),
      supabase
        .from('return_urai_bagian')
        .select('return_id,template_id,template_nama,template_satuan,harga,jumlah,tindakan,rugi,urutan')
        .order('urutan', { ascending: true }),
      supabase
        .from('v_barang_jadi')
        .select('template_id,template_nama,jenis,stok')
        .order('template_nama', { ascending: true }),
      supabase
        .from('return_packing_bagian')
        .select('return_id,paket_id,paket_nama,bahan_nama,bahan_satuan,harga,jumlah,tindakan,rugi,urutan,kembali')
        .order('urutan', { ascending: true }),
      supabase
        .from('packing')
        .select('id,nama,satuan,harga,kuantitas')
        .order('nama', { ascending: true }),
      supabase
        .from('return_packing')
        .select('id,tanggal,packing_id,packing_nama,satuan,harga,jumlah,baik,rusak,buang,rugi,catatan')
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false }),
    ])
    setMemuat(false)
    if (hHari.error) {
      setPesan({ nada: 'salah', teks: `Data pengiriman gagal dimuat: ${pesanGalat(hHari.error, 'baca')}` })
      return false
    }
    if (hBarang.error) {
      setPesan({ nada: 'salah', teks: `Daftar barang kirim gagal dimuat: ${pesanGalat(hBarang.error, 'baca')}` })
      return false
    }
    if (hBahan.error) {
      setPesan({ nada: 'salah', teks: `Daftar bahan gagal dimuat: ${pesanGalat(hBahan.error, 'baca')}` })
      return false
    }
    if (hIsi.error) {
      setPesan({ nada: 'salah', teks: `Komposisi template gagal dimuat: ${pesanGalat(hIsi.error, 'baca')}` })
      return false
    }
    if (hTemplate.error) {
      setPesan({ nada: 'salah', teks: `Daftar barang tujuan gagal dimuat: ${pesanGalat(hTemplate.error, 'baca')}` })
      return false
    }
    if (hBalik.error) {
      setPesan({ nada: 'salah', teks: `Catatan return gagal dimuat: ${pesanGalat(hBalik.error, 'baca')}` })
      return false
    }
    if (hBagian.error) {
      setPesan({ nada: 'salah', teks: `Bagian bahan return gagal dimuat: ${pesanGalat(hBagian.error, 'baca')}` })
      return false
    }
    if (hUrai.error) {
      setPesan({ nada: 'salah', teks: `Detail barang return gagal dimuat: ${pesanGalat(hUrai.error, 'baca')}` })
      return false
    }
    if (hPaket.error) {
      setPesan({ nada: 'salah', teks: `Bekal kirim return gagal dimuat: ${pesanGalat(hPaket.error, 'baca')}` })
      return false
    }
    if (hPacking.error) {
      setPesan({ nada: 'salah', teks: `Daftar kemasan gagal dimuat: ${pesanGalat(hPacking.error, 'baca')}` })
      return false
    }
    if (hReturnPacking.error) {
      setPesan({ nada: 'salah', teks: `Catatan return kemasan gagal dimuat: ${pesanGalat(hReturnPacking.error, 'baca')}` })
      return false
    }

    // Tanggal dipanggil dari kop hari, nama produk dari barisnya: return_barang tidak menyimpan
    // keduanya lagi, jadi tidak ada angka yang bisa beda sendiri.
    const tanggalPerHari = new Map<string, string>()
    for (const k of hHari.data ?? []) {
      const row = k as Record<string, unknown>
      tanggalPerHari.set(String(row.id), String(row.tanggal ?? ''))
    }

    const semuaTemplate: TujuanStok[] = (hTemplate.data ?? []).map((t: Record<string, unknown>) => ({
      id: String(t.template_id),
      nama: String(t.template_nama ?? ''),
      jenis: String(t.jenis ?? 'jadi'),
      stok: Number(t.stok),
    }))
    const jenisPerTemplate = new Map(semuaTemplate.map((t) => [t.id, t.jenis]))
    const semuaBarang: Kiriman[] = ((hBarang.data ?? []) as unknown as Record<string, unknown>[]).map((b) => ({
      id: String(b.id),
      tanggal: tanggalPerHari.get(String(b.pengiriman_id)) ?? '',
      template_id: String(b.template_id ?? ''),
      template_nama: String(b.template_nama ?? ''),
      jenis: jenisPerTemplate.get(String(b.template_id ?? '')) ?? 'jadi',
      pembeli: String(b.pembeli ?? ''),
      jumlah: Number(b.jumlah ?? 0),
      balik: 0,
      komposisi_snapshot: b.komposisi_snapshot as SnapshotKomposisi | undefined,
      komposisi_setengah_snapshot: b.komposisi_setengah_snapshot as SnapshotKomposisi | undefined,
      paket_snapshot: b.paket_snapshot as SnapshotPaket | undefined,
    }))
    const namaPerBarang = new Map(semuaBarang.map((b) => [b.id, b.template_nama]))

    const semuaBalik: Catatan[] = (hBalik.data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      tanggal: String(r.tanggal ?? ''),
      pengiriman_barang_id: String(r.pengiriman_barang_id ?? ''),
      template_nama: namaPerBarang.get(String(r.pengiriman_barang_id)) ?? '',
      jumlah: Number(r.jumlah ?? 0),
      rugi: Number(r.rugi ?? 0),
      catatan: String(r.catatan ?? ''),
      hasil_tipe:
        r.hasil_tipe === 'barang_jadi' || r.hasil_tipe === 'setengah'
          ? r.hasil_tipe
          : 'bahan',
      hasil_template_nama: String(r.hasil_template_nama ?? ''),
      baik: r.baik === null || r.baik === undefined ? undefined : Number(r.baik),
      rusak: r.rusak === null || r.rusak === undefined ? undefined : Number(r.rusak),
      buang: r.buang === null || r.buang === undefined ? undefined : Number(r.buang),
    }))

    const perCatatan: Record<string, Bagian[]> = {}
    for (const b of hBagian.data ?? []) {
      const row = b as Record<string, unknown>
      const bagianRow: Bagian = {
        bahan_id: String(row.bahan_id ?? ''),
        bahan_nama: String(row.bahan_nama ?? ''),
        bahan_satuan: String(row.bahan_satuan ?? ''),
        harga: Number(row.harga ?? 0),
        jumlah: Number(row.jumlah ?? 0),
        tindakan: (String(row.tindakan ?? 'stok') as Tindakan) || 'stok',
        rugi: Number(row.rugi ?? 0),
      }
      const id = String(row.return_id ?? '')
      perCatatan[id] = [...(perCatatan[id] ?? []), bagianRow]
    }
    for (const b of hUrai.data ?? []) {
      const row = b as Record<string, unknown>
      const bagianRow: Bagian = {
        bahan_id: String(row.template_id ?? ''),
        bahan_nama: String(row.template_nama ?? ''),
        bahan_satuan: String(row.template_satuan ?? 'buah'),
        harga: Number(row.harga ?? 0),
        jumlah: Number(row.jumlah ?? 0),
        tindakan: (String(row.tindakan ?? 'stok') as Tindakan) || 'stok',
        rugi: Number(row.rugi ?? 0),
      }
      const id = String(row.return_id ?? '')
      perCatatan[id] = [...(perCatatan[id] ?? []), bagianRow]
    }
    setBagianPerCatatan(perCatatan)
    const paketPerCatatan: Record<string, Bagian[]> = {}
    for (const b of hPaket.data ?? []) {
      const row = b as Record<string, unknown>
      const item: Bagian = {
        bahan_id: '',
        bahan_nama: String(row.bahan_nama ?? ''),
        bahan_satuan: String(row.bahan_satuan ?? ''),
        harga: Number(row.harga ?? 0),
        jumlah: Number(row.jumlah ?? 0),
        tindakan: (String(row.tindakan ?? 'stok') as Tindakan) || 'stok',
        rugi: Number(row.rugi ?? 0),
        paket_nama: String(row.paket_nama ?? ''),
        kembali: Boolean(row.kembali),
      }
      const id = String(row.return_id ?? '')
      paketPerCatatan[id] = [...(paketPerCatatan[id] ?? []), item]
    }
    setPaketBagianPerCatatan(paketPerCatatan)
    setPackingDaftar(
      (hPacking.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id ?? ''),
        nama: String(p.nama ?? ''),
        satuan: String(p.satuan ?? ''),
        harga: Number(p.harga ?? 0),
        kuantitas: Number(p.kuantitas ?? 0),
      })),
    )
    setReturnPackingDaftar(
      (hReturnPacking.data ?? []).map((r: Record<string, unknown>) => ({
        id: String(r.id ?? ''),
        tanggal: String(r.tanggal ?? ''),
        packing_id: String(r.packing_id ?? ''),
        packing_nama: String(r.packing_nama ?? ''),
        satuan: String(r.satuan ?? ''),
        harga: Number(r.harga ?? 0),
        jumlah: Number(r.jumlah ?? 0),
        baik: Number(r.baik ?? 0),
        rusak: Number(r.rusak ?? 0),
        buang: Number(r.buang ?? 0),
        rugi: Number(r.rugi ?? 0),
        catatan: String(r.catatan ?? ''),
      })),
    )

    const balikPerBarang = new Map<string, number>()
    for (const r of semuaBalik) {
      balikPerBarang.set(r.pengiriman_barang_id, (balikPerBarang.get(r.pengiriman_barang_id) ?? 0) + r.jumlah)
    }
    setKiriman(semuaBarang.map((b) => ({ ...b, balik: balikPerBarang.get(b.id) ?? 0 })))
    setIsi(
      (hIsi.data ?? []).map((m: Record<string, unknown>) => ({
        template_id: String(m.template_id ?? ''),
        bahan_id: String(m.bahan_id ?? ''),
        komponen_id: String(m.komponen_id ?? ''),
        jumlah: Number(m.jumlah ?? 0),
        urutan: Number(m.urutan ?? 0),
        per_kemasan: Number(m.per_kemasan ?? 0),
      })),
    )
    setBahan(
      (hBahan.data ?? []).map((b: Record<string, unknown>) => ({
        id: String(b.id),
        nama: String(b.nama ?? ''),
        kode: String(b.kode ?? ''),
        kategori: String(b.kategori ?? ''),
        harga: Number(b.harga ?? 0),
        satuan: String(b.satuan ?? ''),
        cara_hitung: String(b.cara_hitung ?? 'piece'),
        produk_per_kemasan: Number(b.produk_per_kemasan ?? 0),
      })),
    )
    setTujuanStok(semuaTemplate)
    setDaftar(semuaBalik)
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Datang dari tombol Return di Data Pengiriman: baris kiriman itu langsung terpilih.
  useEffect(() => {
    if (!kirimanAwal) return
    const k = kiriman.find((x) => x.id === kirimanAwal)
    if (!k) return
    const sisa = k.jumlah - k.balik
    if (sisa <= 0) {
      setPesan({ nada: 'salah', teks: kabarHabis(k) })
    } else {
      setForm((lama) => ({
        ...lama,
        pengiriman_barang_id: k.id,
        tanggal: '',
        jumlah: String(sisa),
        hasil_tipe: hasilReturnAwal(k.jenis),
        template_tujuan_id: '',
      }))
      setBalikan({})
      setPesan({
        nada: 'ok',
        teks:
          k.jenis === 'jadi'
            ? `Kiriman “${k.template_nama}” ${tanggalTampil(k.tanggal)} terpilih. Catat return sebagai barang jadi utuh.`
            : `Kiriman “${k.template_nama}” ${tanggalTampil(k.tanggal)} terpilih. Komposisi bahannya sudah muncul. Tentukan tindakannya.`,
      })
    }
    kirimanSudahDipakai()
  }, [kirimanAwal, kiriman, kirimanSudahDipakai])

  const petaBahan = useMemo(() => new Map(bahan.map((b) => [b.id, b])), [bahan])
  const pilih = useMemo(
    () => kiriman.find((k) => k.id === form.pengiriman_barang_id),
    [kiriman, form.pengiriman_barang_id],
  )
  const jumlahUrai = numerik(form.jumlah)
  const bisaPilihUrai =
    pilih?.jenis === 'jadi' &&
    pilih.komposisi_snapshot?.versi === 2 &&
    pilih.komposisi_snapshot.lengkap === true &&
    Array.isArray(pilih.komposisi_snapshot.items) &&
    pilih.komposisi_snapshot.items.length > 0 &&
    pilih.paket_snapshot?.lengkap === true &&
    Array.isArray(pilih.paket_snapshot.paket)
  // Komponen ½ jadi dibekukan terpisah saat kiriman dicatat, jadi return bisa masuk ke stok ½ jadi
  // tanpa diurai sampai bahan. Mode daunnya tetap ada untuk yang memang butuh bahan.
  const bisaPilihSetengah =
    pilih?.jenis === 'jadi' &&
    pilih.komposisi_setengah_snapshot?.versi === 1 &&
    pilih.komposisi_setengah_snapshot.lengkap === true &&
    Array.isArray(pilih.komposisi_setengah_snapshot.items) &&
    pilih.komposisi_setengah_snapshot.items.length > 0 &&
    pilih.paket_snapshot?.lengkap === true &&
    Array.isArray(pilih.paket_snapshot.paket)
  const modeKomponen = form.hasil_tipe === 'urai_setengah'
  const bisaRinci =
    !!pilih &&
    (form.hasil_tipe === 'urai_setengah' ? bisaPilihSetengah : bisaPilihUrai) &&
    Number.isInteger(jumlahUrai) &&
    jumlahUrai > 0 &&
    jumlahUrai <= pilih.jumlah - pilih.balik
  const bisaUraiPaket =
    !!pilih &&
    bisaRinci &&
    pilih.paket_snapshot?.lengkap === true

  // Rincian bertingkat Proses 3 → 2 → 1 dihitung server lewat rincian_return_setengah. Kalau
  // fungsi itu belum ada di database (atau mode demo), layar kembali memakai snapshot satu
  // tingkat seperti sebelumnya, jadi pemakaian lama tetap jalan.
  const kunciRincian =
    form.hasil_tipe === 'urai_setengah' && bisaRinci && pilih
      ? `${pilih.id}|${Math.round(jumlahUrai)}`
      : ''
  const [rincianSetengah, setRincianSetengah] = useState<{ kunci: string; items: RincianNode[] } | null>(null)
  useEffect(() => {
    if (!kunciRincian || !pilih) {
      setRincianSetengah(null)
      return
    }
    let hidup = true
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('rincian_return_setengah', {
          p_pengiriman_barang_id: pilih.id,
          p_jumlah: Math.round(jumlahUrai),
        })
        if (!hidup) return
        const daftar = (data as { items?: RincianNode[] } | null)?.items
        const items = !error && Array.isArray(daftar) ? daftar : null
        setRincianSetengah(items && items.length > 0 ? { kunci: kunciRincian, items } : null)
      } catch {
        if (hidup) setRincianSetengah(null)
      }
    })()
    return () => {
      hidup = false
    }
  }, [kunciRincian])

  const kandidatKiriman = useMemo(() => {
    const k = (cariKiriman ?? '').trim().toLowerCase()
    if (k.length < 2) return []
    return kiriman
      .filter((x) => `${x.template_nama} ${x.pembeli} ${x.tanggal} ${tanggalTampil(x.tanggal)}`.toLowerCase().includes(k))
      .slice(0, 8)
  }, [kiriman, cariKiriman])
  const teksKiriman =
    cariKiriman ??
    (pilih
      ? `${pilih.template_nama}${pilih.pembeli ? ` · ${pilih.pembeli}` : ''} · ${tanggalTampil(pilih.tanggal)}`
      : '')
  const kirimanTampil =
    kandidatKirimanBuka && !form.pengiriman_barang_id && (cariKiriman ?? '').trim().length >= 2

  function ganti<K extends keyof IsiForm>(kolom: K, nilai: IsiForm[K]) {
    setForm((lama) => ({ ...lama, [kolom]: nilai }))
  }

  // Baris yang seluruhnya sudah di-return tidak punya sisa apa pun. Dulu angka "1" ditawarkan
  // lewat Math.max, lalu database menolaknya setelah operator selesai mengetik tindakannya.
  function kabarHabis(k: Kiriman) {
    return (
      `“${k.template_nama}” ${tanggalTampil(k.tanggal)} sudah di-return semua (${angka(k.balik)} barang).` +
      ' Tidak ada sisa yang bisa di-return lagi.'
    )
  }

  function ambilKiriman(k: Kiriman) {
    setCariKiriman(null)
    setKandidatKirimanBuka(false)
    setSorotKiriman(0)
    const sisa = k.jumlah - k.balik
    if (sisa <= 0) return setPesan({ nada: 'salah', teks: kabarHabis(k) })
    ganti('pengiriman_barang_id', k.id)
    ganti('jumlah', String(sisa))
    ganti('hasil_tipe', hasilReturnAwal(k.jenis))
    ganti('template_tujuan_id', '')
    setBalikan({})
    setPesan(null)
    setBaikInput('')
    setRusakInput('')
    setBuangInput('')
  }

  function tombolKiriman(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!kirimanTampil) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSorotKiriman((s) => Math.min(s + 1, kandidatKiriman.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSorotKiriman((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (kandidatKiriman[sorotKiriman]) ambilKiriman(kandidatKiriman[sorotKiriman])
    } else if (e.key === 'Escape') {
      setKandidatKirimanBuka(false)
    }
  }

  // Komposisi produk kiriman ini × jumlah barang return. Baris yang sudah diketik operator
  // tetap pakai angkanya; sisanya ikut berubah kalau jumlah return diubah. Baris komponen
  // ½ jadi digelar dulu sampai ke bahannya, sama seperti rincian Catat Produksi: kali pakai
  // dikalikan sepanjang rantai (boleh dua tingkat), lalu kebutuhan bahan dihitung di ujungnya.
  const petaIsi = useMemo(() => {
    const peta = new Map<string, Isi[]>()
    for (const m of isi) {
      const daftar = peta.get(m.template_id)
      if (daftar) daftar.push(m)
      else peta.set(m.template_id, [m])
    }
    for (const daftar of peta.values()) daftar.sort((a, b) => a.urutan - b.urutan)
    return peta
  }, [isi])

  const komposisi = useMemo<Rencana[]>(() => {
    const n = Math.round(numerik(form.jumlah))
    if (!pilih || !(n > 0)) return []
    if (modeKomponen) {
      const setengah = form.hasil_tipe === 'urai_setengah'
      if (setengah && rincianSetengah && rincianSetengah.kunci === `${pilih.id}|${n}`) {
        // Sisa tiap baris turun ke baris di bawahnya, sama seperti catat_return_setengah:
        // baris yang masih punya proses di bawah boleh menyisakan barang, daun wajib pas.
        const urut = [...rincianSetengah.items].sort(
          (a, b) => a.tingkat - b.tingkat || a.jalur.localeCompare(b.jalur),
        )
        const sisaTurun = new Map<string, number>()
        const hasil: Rencana[] = []
        for (const item of urut) {
          const masuk = item.induk
            ? bulat((sisaTurun.get(item.induk) ?? 0) * Number(item.jumlah_per_barang))
            : bulat(Number(item.masuk ?? 0))
          const simpan = balikan[item.jalur]
          const teks: Record<Tindakan, string> = {
            stok: simpan?.stok ?? '0',
            buang: simpan?.buang ?? '0',
            perbaiki: simpan?.perbaiki ?? '0',
          }
          const baca = (t: Tindakan) => {
            const nilai = numerik(teks[t])
            return Number.isFinite(nilai) ? bulat(nilai) : 0
          }
          const porsi: Record<Tindakan, number> = {
            stok: baca('stok'),
            buang: baca('buang'),
            perbaiki: baca('perbaiki'),
          }
          const selisih = bulat(porsi.stok + porsi.perbaiki + porsi.buang - masuk)
          sisaTurun.set(item.jalur, Math.max(0, -selisih))
          hasil.push({
            bahan_id: item.jalur,
            jalur: item.jalur,
            daun: Boolean(item.daun),
            jenis: item.jenis,
            proses: Number(item.proses),
            stok_id: item.stok_id,
            nama: item.nama,
            satuan: item.satuan || 'satuan',
            harga: Number(item.harga ?? 0),
            jumlah: masuk,
            porsi,
            teks,
            sisa: selisih,
            seimbang: item.daun ? selisih === 0 : selisih <= 0,
            urutan: hasil.length + 1,
          })
        }
        return hasil
      }
      const snapshot = setengah ? pilih.komposisi_setengah_snapshot : pilih.komposisi_snapshot
      if (!snapshot || snapshot.versi !== (setengah ? 1 : 2) || !snapshot.lengkap) return []
      return snapshot.items.map((item, index) => {
        const key = `${item.jenis}:${item.stok_id}`
        const simpan = balikan[key]
        const jumlah = bulat(item.jumlah_per_barang * n)
        const teks: Record<Tindakan, string> = {
          stok: simpan?.stok ?? '0',
          buang: simpan?.buang ?? '0',
          perbaiki: simpan?.perbaiki ?? '0',
        }
        const baca = (t: Tindakan) => {
          const nilai = numerik(teks[t])
          return Number.isFinite(nilai) ? bulat(nilai) : 0
        }
        const porsi: Record<Tindakan, number> = {
          stok: baca('stok'),
          buang: baca('buang'),
          perbaiki: baca('perbaiki'),
        }
        const selisih = bulat(porsi.stok + porsi.buang + porsi.perbaiki - jumlah)
        return {
          bahan_id: key,
          jenis: item.jenis,
          proses: item.proses,
          stok_id: item.stok_id,
          nama: item.nama,
          satuan: item.satuan || 'satuan',
          harga: Number(item.harga ?? 0),
          jumlah,
          porsi,
          teks,
          sisa: selisih,
          seimbang: pembagianSamaDenganJumlah(jumlah, porsi.stok, porsi.perbaiki, porsi.buang),
          urutan: index + 1,
        }
      })
    }
    const hasil: Rencana[] = []
    const gelar = (templateId: string, pengali: number, sisa: number) => {
      // Siklus komposisi ditolak saat template disimpan, batas 10 tingkat cuma pengaman
      // supaya layar tidak menggantung kalau ada data ganjil.
      if (sisa <= 0) return
      for (const m of petaIsi.get(templateId) ?? []) {
        if (m.komponen_id) {
          gelar(m.komponen_id, pengali * (m.jumlah > 0 ? m.jumlah : 1), sisa - 1)
          continue
        }
        const b = petaBahan.get(m.bahan_id)
        const simpan = balikan[m.bahan_id]
        // Kosong/0 pada bahan berkemasan dibaca sekali pakai, bahan satuan tetap nol.
        // Angka yang sama dipakai fun.perlu_bahan() di database.
        const kali = (m.jumlah > 0 ? m.jumlah : b?.cara_hitung === 'kemasan' ? 1 : 0) * pengali
        const jumlah = perluDari(b, kali, n, m.per_kemasan)
        // Secara bawaan seluruh bahan masuk stok. Operator mengubah porsi tindakan saja;
        // jumlah total tetap berasal dari komposisi produk dan jumlah barang return.
        const teks: Record<Tindakan, string> = {
          stok: simpan?.stok ?? '0',
          buang: simpan?.buang ?? '0',
          perbaiki: simpan?.perbaiki ?? '0',
        }
        const baca = (t: Tindakan) => {
          const n = numerik(teks[t])
          return Number.isFinite(n) ? bulat(n) : 0
        }
        const porsi: Record<Tindakan, number> = { stok: baca('stok'), buang: baca('buang'), perbaiki: baca('perbaiki') }
        const selisih = bulat(porsi.stok + porsi.buang + porsi.perbaiki - jumlah)
        hasil.push({
          bahan_id: m.bahan_id,
          nama: b?.nama ?? 'bahan terhapus',
          satuan: b?.satuan || 'satuan',
          harga: b?.harga ?? 0,
          jumlah,
          porsi,
          teks,
          sisa: selisih,
          seimbang: pembagianSamaDenganJumlah(jumlah, porsi.stok, porsi.perbaiki, porsi.buang),
          urutan: hasil.length + 1,
        })
      }
    }
    gelar(pilih.template_id, 1, 10)
    return hasil
  }, [pilih, form.jumlah, form.hasil_tipe, petaIsi, petaBahan, balikan])

  const dihitung = useMemo(() => komposisi.filter((r) => r.jumlah > 0), [komposisi])
  const pakaiCascade = modeKomponen && komposisi.some((r) => Boolean(r.jalur))

  const paketUrai = useMemo<RencanaPaket[]>(() => {
    if (!modeKomponen || !pilih?.paket_snapshot?.lengkap) return []
    return pilih.paket_snapshot.paket.flatMap((paket) =>
      paket.items.map((item) => {
        const key = `paket:${paket.paket_id}|${item.jenis}|${item.stok_id}`
        const simpan = balikan[key]
        const jumlah = pilih ? jumlahSnapshotPerReturn(Number(item.jumlah), jumlahUrai, pilih.jumlah) : null
        const teks: Record<Tindakan, string> = bisaUraiPaket && jumlah !== null
          ? {
              stok: simpan?.stok ?? '0',
              buang: simpan?.buang ?? '0',
              perbaiki: simpan?.perbaiki ?? '0',
            }
          : { stok: '0', buang: '0', perbaiki: '0' }
        const baca = (t: Tindakan) => {
          const nilai = numerik(teks[t])
          const mili = Number.isFinite(nilai) ? jumlahMili(nilai) : null
          return mili === null ? Number.NaN : mili / 1000
        }
        const porsi: Record<Tindakan, number> = {
          stok: baca('stok'),
          buang: baca('buang'),
          perbaiki: baca('perbaiki'),
        }
        const semuaMili = Object.values(porsi).reduce((a, n) => a + (Number.isFinite(n) ? jumlahMili(n) ?? 0 : 0), 0)
        const sisa = jumlah === null ? 0 : bulat(semuaMili / 1000 - jumlah)
        return {
          bahan_id: key,
          key,
          paket_id: paket.paket_id,
          paket_nama: paket.nama,
          jenis: item.jenis,
          stok_id: item.stok_id,
          urutan: 0,
          nama: item.nama,
          satuan: item.satuan || 'satuan',
          harga: Number(item.harga ?? 0),
          jumlah,
          porsi,
          teks,
          sisa,
          valid:
            jumlah !== null &&
            Object.values(porsi).every((nilai) => Number.isFinite(nilai) && nilai >= 0) &&
            pembagianSamaDenganJumlah(jumlah, porsi.stok, porsi.perbaiki, porsi.buang),
        }
      }),
    )
  }, [form.hasil_tipe, pilih, jumlahUrai, bisaUraiPaket, balikan])

  // Default kembali per item: kemasan bisa dipakai ulang kecuali lakban, bubble wrap,
  // dan label termal yang selalu dibuang. Dipakai saat baris paket baru muncul.
  useEffect(() => {
    setKembaliPaket((lama) => {
      const baru = { ...lama }
      let berubah = false
      for (const r of paketUrai) {
        if (!(r.key in baru)) {
          baru[r.key] = kemasanBisaKembali(r.nama)
          berubah = true
        }
      }
      return berubah ? baru : lama
    })
  }, [paketUrai])

  const barisHasil = useMemo<BarisHasil[]>(
    () =>
      (modeKomponen ? [...dihitung, ...paketUrai] : dihitung).map((r) => ({
        nama: r.nama,
        satuan: r.satuan,
        harga: r.harga,
        jumlah: r.jumlah ?? 0,
        porsi: r.porsi,
      })),
    [dihitung, form.hasil_tipe, paketUrai],
  )

  const hasil = useMemo(() => {
    const urutan: Tindakan[] = ['stok', 'buang', 'perbaiki']
    return urutan
      .map((t) => {
        const rows = barisHasil.filter((r) => r.porsi[t] > 0).map((r) => ({ ...r, jumlah: r.porsi[t] }))
        return {
          tindakan: t,
          rows,
          nilai: uang(rows.reduce((a, r) => a + rugiSatuan(r), 0)),
        }
      })
      .filter((h) => h.rows.length > 0)
  }, [barisHasil])

  const rugiPratinjau = uang(hasil.find((h) => h.tindakan === 'buang')?.nilai ?? 0)
  const tidakSeimbang =
    komposisi.some((r) => !r.seimbang) || (bisaUraiPaket && paketUrai.some((r) => !r.valid))
  // Tombol Simpan return mati selama masih ada baris yang pembagiannya belum pas. Angkanya
  // ditampilkan supaya operator tahu apa yang kurang, bukan menebak kenapa tombolnya mati.
  const barisBelumPas = komposisi.filter((r) => !r.seimbang)

  // Satu barang jadi hanya utuh kalau semua komponennya utuh, jadi ringkasannya mengikuti baris
  // akar yang jumlah utuhnya paling sedikit.
  const barangUtuh = useMemo(() => {
    if (!modeKomponen || form.hasil_tipe !== 'urai_setengah' || komposisi.length === 0) return null
    const unit = Math.round(numerik(form.jumlah))
    if (!(unit > 0)) return null
    const akar = komposisi.filter(
      (r) => r.jalur && !String(r.jalur).includes('/') && r.jenis === 'setengah',
    )
    if (akar.length === 0) return null
    const utuh = Math.max(0, Math.min(bulat(Math.min(...akar.map((r) => r.porsi.stok))), unit))
    return { unit, utuh, dibongkar: unit - utuh }
  }, [komposisi, form.hasil_tipe, form.jumlah, modeKomponen])

  // Klik judul kolom mengurutkan ulang; urutan awal tetap mengikuti komposisi template.
  const urutKomposisi = useUrut('urutan')
  const komposisiUrut = useMemo(
    () =>
      urutkan(komposisi, urutKomposisi.urut, {
        urutan: (r) => r.urutan,
        bahan: [(r) => r.nama, (r) => r.urutan],
        jumlah: [(r) => r.jumlah, (r) => r.nama],
        harga: [(r) => r.harga, (r) => r.nama],
        nilai: [(r) => rugiSatuan(r), (r) => r.nama],
      }),
    [komposisi, urutKomposisi.urut],
  )

  // Satu barang bisa dipakai dua jalur komponen berbeda, dan pohon return menggelarnya sekali
  // per jalur. Di layar baris dengan barang sama dalam satu proses digabung jadi satu baris
  // supaya tidak tampil dobel. Waktu disimpan, angka yang diketik dibagi lagi ke tiap jalur
  // sesuai kebutuhan jalur itu, jadi catatan di database tetap per jalur seperti semula.
  const [teksKelompok, setTeksKelompok] = useState<Record<string, string>>({})
  useEffect(() => setTeksKelompok({}), [kunciRincian])

  // Barang yang baru kembali dianggap utuh sampai operator menyatakan ada yang dibongkar. Baik
  // pada baris Proses 3 diisi penuh sekali per rincian, jadi angka barang jadi langsung terbaca
  // sebagai "utuh" dan turun sendiri ketika Baik dikurangi untuk membongkar satu unit.
  useEffect(() => {
    if (!rincianSetengah) return
    const isi: Record<string, Balikan> = {}
    for (const item of rincianSetengah.items) {
      if (Number(item.tingkat) !== 1 || item.jenis !== 'setengah') continue
      const masuk = bulat(Number(item.masuk ?? 0))
      if (masuk <= 0) continue
      isi[item.jalur] = { stok: teksPorsi(masuk), buang: '0', perbaiki: '0' }
    }
    if (Object.keys(isi).length === 0) return
    setBalikan(isi)
    setTeksKelompok({})
  }, [rincianSetengah])

  // Menandai satu bagian rusak berarti satu barang jadi tidak utuh lagi. Kalau baris bagian
  // diminta lebih banyak daripada yang tersedia dari unit yang sudah dibongkar, unit di
  // Proses 3 dibuka otomatis (Baik turun) sampai bagian itu tertampung.
  useEffect(() => {
    if (!rincianSetengah || form.hasil_tipe !== 'urai_setengah') return
    const petaItem = new Map(rincianSetengah.items.map((i) => [i.jalur, i]))
    // Satu unit baris akar menghasilkan berapa satuan baris ini, lewat rantai resepnya.
    function faktor(jalur: string) {
      let f = 1
      let item = petaItem.get(jalur)
      while (item && item.tingkat > 1) {
        f *= Number(item.jumlah_per_barang ?? 1)
        item = item.induk ? petaItem.get(item.induk) : undefined
      }
      return f
    }
    const perlu = new Map<string, number>()
    for (const r of komposisi) {
      const jalur = String(r.jalur ?? '')
      const akar = jalur.split('/')[0]
      if (!akar || jalur === akar) continue
      const diminta = r.porsi.stok + r.porsi.perbaiki + r.porsi.buang
      if (!(diminta > 0)) continue
      const f = faktor(jalur)
      if (!(f > 0)) continue
      perlu.set(akar, Math.max(perlu.get(akar) ?? 0, Math.ceil(diminta / f - 1e-9)))
    }
    if (perlu.size === 0) return
    const turun: { jalur: string; kunci: string; stok: number }[] = []
    for (const [akar, unit] of perlu) {
      const item = petaItem.get(akar)
      if (!item) continue
      const masuk = bulat(Number(item.masuk ?? 0))
      const stok = numerik(balikan[akar]?.stok ?? '')
      const kini = Number.isFinite(stok) ? bulat(stok) : masuk
      const maks = Math.max(0, masuk - unit)
      if (kini <= maks) continue
      turun.push({ jalur: akar, kunci: `${item.proses}|${item.jenis}|${item.stok_id}`, stok: maks })
    }
    if (turun.length === 0) return
    setBalikan((lama) => {
      const baru = { ...lama }
      for (const t of turun) baru[t.jalur] = { ...baru[t.jalur], stok: teksPorsi(t.stok) }
      return baru
    })
    // Teks yang sudah diketik operator dihapus supaya kotaknya ikut angka yang sudah turun,
    // bukan menampilkan angka lama yang tidak berlaku lagi.
    setTeksKelompok((lama) => {
      const baru = { ...lama }
      for (const t of turun) delete baru[`${t.kunci}|stok`]
      return baru
    })
  }, [balikan, komposisi, rincianSetengah, form.hasil_tipe])

  const komposisiKelompok = useMemo<Kelompok[]>(() => {
    const peta = new Map<string, Kelompok>()
    for (const r of komposisiUrut) {
      if (!r.jalur) continue
      const proses = r.proses ?? 3
      const kunci = `${proses}|${r.jenis ?? ''}|${r.stok_id ?? r.jalur}`
      const ada = peta.get(kunci)
      if (!ada) {
        peta.set(kunci, {
          kunci,
          proses,
          jenis: r.jenis ?? '',
          nama: r.nama,
          satuan: r.satuan,
          harga: r.harga,
          jalur: [r.jalur],
          jumlah: r.jumlah,
          porsi: { ...r.porsi },
          sisa: r.sisa,
          seimbang: r.seimbang,
          daun: Boolean(r.daun),
          urutan: r.urutan,
        })
        continue
      }
      ada.jalur.push(r.jalur)
      ada.jumlah = bulat(ada.jumlah + r.jumlah)
      ada.sisa = bulat(ada.sisa + r.sisa)
      ada.daun = ada.daun && Boolean(r.daun)
      ada.urutan = Math.min(ada.urutan, r.urutan)
      for (const t of TINDAKAN_URUT) ada.porsi[t] = bulat(ada.porsi[t] + r.porsi[t])
      ada.seimbang = ada.daun ? ada.sisa === 0 : ada.sisa <= 0
    }
    return [...peta.values()]
  }, [komposisiUrut])

  // Angka yang diketik untuk satu baris gabungan dibagi ke jalurnya menurut jumlah masuk tiap
  // jalur. Sisa pembulatan ditaruh di jalur yang masih punya ruang supaya tidak ada jalur yang
  // kelebihan 0,001 dan ditolak database.
  function bagiPorsiKelompok(k: Kelompok, tindakan: Tindakan, teks: string) {
    const ketik = numerik(teks)
    const total = Number.isFinite(ketik) && ketik > 0 ? Math.round(ketik * 1000) : 0
    const anggota = k.jalur
      .map((jalur) => komposisi.find((r) => r.jalur === jalur))
      .filter((r): r is Rencana => Boolean(r))
    const kebutuhan = Math.round(anggota.reduce((a, r) => a + r.jumlah, 0) * 1000)
    const mili = anggota.map(() => 0)
    if (anggota.length > 0 && total > 0) {
      if (kebutuhan > 0) {
        let sisaMili = total
        anggota.forEach((r, i) => {
          mili[i] = Math.floor((total * Math.round(r.jumlah * 1000)) / kebutuhan)
          sisaMili -= mili[i]
        })
        const urutRuang = anggota
          .map((r, i) => ({ i, ruang: Math.max(0, Math.round(r.jumlah * 1000) - mili[i]) }))
          .sort((a, b) => b.ruang - a.ruang)
        for (const { i, ruang } of urutRuang) {
          if (sisaMili <= 0) break
          const tambah = Math.min(ruang, sisaMili)
          mili[i] += tambah
          sisaMili -= tambah
        }
        if (sisaMili > 0) mili[anggota.length - 1] += sisaMili
      } else {
        mili[0] = total
      }
    }
    setBalikan((lama) => {
      const baru = { ...lama }
      anggota.forEach((r, i) => {
        const jalur = String(r.jalur)
        baru[jalur] = { ...baru[jalur], [tindakan]: teksPorsi(mili[i] / 1000) }
      })
      return baru
    })
  }

  function gantiPorsiKelompok(k: Kelompok, tindakan: Tindakan, teks: string) {
    setTeksKelompok((lama) => ({ ...lama, [`${k.kunci}|${tindakan}`]: teks }))
    bagiPorsiKelompok(k, tindakan, teks)
  }

  const renderBarisKelompok = (k: Kelompok) => (
    <tr key={k.kunci} className={k.seimbang ? undefined : 'baris-salah'}>
      <td>
        <p className="font-semibold leading-snug">{k.nama}</p>
        <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
          {k.jenis === 'packing'
            ? 'Packing produksi'
            : k.jenis === 'setengah'
              ? 'Komponen ½ jadi'
              : petaBahan.get(k.jalur[0])?.kode ?? 'Tanpa kode'}
        </p>
        {!k.seimbang && (
          <p id={`return-sisa-${k.kunci}`} className="return-salah">
            {pesanSisa(k)}
          </p>
        )}
      </td>
      <td className="text-right">
        <p className="isian return-total angka text-right" aria-label={`Jumlah total ${k.nama}`}>
          {angka(k.jumlah)}
        </p>
      </td>
      {TINDAKAN_URUT.map((t) => (
        <td key={t} className="text-right">
          <input
            value={teksKelompok[`${k.kunci}|${t}`] ?? teksPorsi(k.porsi[t])}
            onChange={(e) => gantiPorsiKelompok(k, t, e.target.value)}
            inputMode="decimal"
            placeholder="0"
            disabled={!pakaiCascade && k.jumlah <= 0}
            aria-label={`${LABEL_URAI[t]} ${k.nama}`}
            aria-invalid={!k.seimbang}
            aria-describedby={!k.seimbang ? `return-sisa-${k.kunci}` : undefined}
            title={TINDAKAN[t].bantuan}
            className="isian angka text-right"
          />
        </td>
      ))}
      <td className="text-right">
        <p className="isian return-total angka text-right" aria-label={`Sisa turun ${k.nama}`}>
          {angka(Math.max(0, -k.sisa))}
        </p>
      </td>
    </tr>
  )

  const groupedByProses = modeKomponen && form.hasil_tipe === 'urai_setengah'
  // Ditampilkan dari Proses 3 turun ke Proses 1, mengikuti arah pembongkaran barang.
  const prosesList = [3, 2, 1] as const

  // Selama rincian bertingkat belum datang, layar masih memakai snapshot satu tingkat yang
  // tidak punya jalur, jadi barisnya digambar apa adanya tanpa penggabungan.
  const renderBarisRencana = (r: Rencana) => (
    <tr key={`${r.bahan_id}-${r.urutan}`} className={r.seimbang ? undefined : 'baris-salah'}>
      <td>
        <p className="font-semibold leading-snug">{r.nama}</p>
        <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
          {r.jenis === 'packing'
            ? 'Packing produksi'
            : r.jenis === 'setengah'
              ? 'Komponen ½ jadi'
              : petaBahan.get(r.bahan_id)?.kode ?? 'Tanpa kode'}
        </p>
        {!r.seimbang && (
          <p id={`return-sisa-${r.bahan_id}-${r.urutan}`} className="return-salah">
            {pesanSisa(r)}
          </p>
        )}
      </td>
      <td className="text-right">
        <p className="isian return-total angka text-right" aria-label={`Jumlah total ${r.nama}`}>
          {angka(r.jumlah)}
        </p>
      </td>
      {TINDAKAN_URUT.map((t) => (
        <td key={t} className="text-right">
          <input
            value={r.teks[t]}
            onChange={(e) => gantiPorsi(r.bahan_id, t, e.target.value)}
            inputMode="decimal"
            placeholder="0"
            disabled={r.jumlah <= 0}
            aria-label={`${LABEL_URAI[t]} ${r.nama}`}
            aria-invalid={!r.seimbang}
            aria-describedby={!r.seimbang ? `return-sisa-${r.bahan_id}-${r.urutan}` : undefined}
            title={TINDAKAN[t].bantuan}
            className="isian angka text-right"
          />
        </td>
      ))}
      <td className="text-right">
        <p className="isian return-total angka text-right" aria-label={`Sisa turun ${r.nama}`}>
          {angka(Math.max(0, -r.sisa))}
        </p>
      </td>
    </tr>
  )

  const urutHasil = useUrut('tindakan')
  const hasilUrut = useMemo(
    () =>
      urutkan(hasil, urutHasil.urut, {
        tindakan: (h) => PERINGKAT_TINDAKAN[h.tindakan],
        isi: [(h) => h.rows.map((r) => r.nama).join(' · '), (h) => PERINGKAT_TINDAKAN[h.tindakan]],
        banyak: [(h) => h.rows.length, (h) => PERINGKAT_TINDAKAN[h.tindakan]],
        nilai: [(h) => h.nilai, (h) => PERINGKAT_TINDAKAN[h.tindakan]],
      }),
    [hasil, urutHasil.urut],
  )

  function gantiPorsi(id: string, tindakan: Tindakan, teks: string) {
    setBalikan((lama) => ({ ...lama, [id]: { ...lama[id], [tindakan]: teks } }))
  }

  function batal() {
    setForm(formKosong())
    setBalikan({})
    setKembaliPaket({})
    setCariKiriman(null)
    setPesan(null)
    setBaikInput('')
    setRusakInput('')
    setBuangInput('')
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (!form.pengiriman_barang_id) {
      return setPesan({ nada: 'salah', teks: 'Pilih kiriman untuk dicatat return-nya.' })
    }
    const ketik = numerik(form.jumlah)
    if (!Number.isFinite(ketik) || ketik <= 0) {
      return setPesan({ nada: 'salah', teks: 'Tulis jumlah barang return, misalnya 2.' })
    }
    // Setengah barang tidak bisa dikembalikan. Angka pecahan pernah dibulatkan diam-diam,
    // jadi komposisi bahan yang tampil di layar bisa beda dari yang tersimpan.
    if (!Number.isInteger(ketik)) {
      return setPesan({ nada: 'salah', teks: 'Jumlah barang return harus utuh. Tulis 2, bukan 2,5.' })
    }
    const n = ketik
    if (form.hasil_tipe === 'bahan' && !bahanReturnDidukung(pilih?.jenis)) {
      return setPesan({ nada: 'salah', teks: PESAN_RETURN_TANPA_PROVENANCE })
    }
    if (modeKomponen && !bisaRinci) {
      return setPesan({
        nada: 'salah',
        teks: 'Jumlah return harus berupa bilangan utuh yang tidak melebihi sisa kiriman, dan snapshot komposisinya harus lengkap.',
      })
    }
    if (form.hasil_tipe === 'bahan' && komposisi.length === 0) {
      return setPesan({
        nada: 'salah',
        teks: `Komposisi “${pilih?.template_nama ?? 'produk ini'}” belum ada di Template barang, jadi bahan returnnya tidak bisa dihitung.`,
      })
    }
    if ((form.hasil_tipe === 'bahan' || modeKomponen) && dihitung.length === 0) {
      return setPesan({ nada: 'salah', teks: 'Semua jumlah bahan 0. Setidaknya satu bahan harus ikut dicatat.' })
    }
    if (form.hasil_tipe === 'bahan' || modeKomponen) {
      const salah = komposisi.find((r) => !r.seimbang)
      if (salah) {
        return setPesan({ nada: 'salah', teks: `Periksa pembagian ${salah.nama}: ${pesanSisa(salah)}` })
      }
      const salahPaket = bisaUraiPaket ? paketUrai.find((r) => !r.valid) : null
      if (modeKomponen && salahPaket) {
        return setPesan({
          nada: 'salah',
          teks:
            salahPaket.jumlah === null
              ? `Snapshot "${salahPaket.nama}" tidak terbagi tepat sampai 0,001 untuk jumlah return ini.`
              : `Periksa pembagian kemasan "${salahPaket.nama}" pada paket "${salahPaket.paket_nama}": ${pesanSisa(salahPaket)}`,
        })
      }
    } else if (form.hasil_tipe === 'barang_jadi' && pilih?.jenis !== 'jadi') {
      return setPesan({ nada: 'salah', teks: 'Stok barang jadi hanya untuk kiriman barang jadi.' })
    } else if (form.hasil_tipe === 'setengah' && !form.template_tujuan_id) {
      return setPesan({ nada: 'salah', teks: 'Pilih barang setengah jadi tujuan.' })
    } else if (form.hasil_tipe === 'barang_jadi' && pilih?.jenis === 'jadi') {
      const b = numerik(baikInput) || 0
      const r = numerik(rusakInput) || 0
      const g = numerik(buangInput) || 0
      if (![b, r, g].every((x) => Number.isInteger(x) && x >= 0)) {
        return setPesan({ nada: 'salah', teks: 'Baik, Rusak, dan Buang harus angka utuh dan tidak minus.' })
      }
      if (b + r + g !== n) {
        return setPesan({ nada: 'salah', teks: 'Total Baik + Rusak + Buang harus sama dengan jumlah barang return.' })
      }
    }
    const bagian = form.hasil_tipe === 'bahan' ? dihitung.flatMap((r) =>
      (['stok', 'buang', 'perbaiki'] as Tindakan[])
        .filter((t) => r.porsi[t] > 0)
        .map((t) => ({ bahan_id: r.bahan_id, jumlah: r.porsi[t], tindakan: t })),
    ) : []
    // Baris bertingkat dikirim ber-jalur (catat_return_setengah), baris lama tetap jenis/stok_id.
    const bagianUrai = dihitung.map((r) =>
      r.jalur
        ? { jalur: r.jalur, baik: r.porsi.stok, perbaiki: r.porsi.perbaiki, buang: r.porsi.buang }
        : {
            jenis: r.jenis,
            stok_id: r.stok_id,
            baik: r.porsi.stok,
            perbaiki: r.porsi.perbaiki,
            buang: r.porsi.buang,
          },
    )
    const bagianPaket = (bisaUraiPaket ? paketUrai.filter((r) => r.jumlah !== null) : []).map((r) => ({
      paket_id: r.paket_id,
      jenis: r.jenis,
      stok_id: r.stok_id,
      baik: r.porsi.stok,
      perbaiki: r.porsi.perbaiki,
      buang: r.porsi.buang,
      kembali: kembaliPaket[r.key] ?? false,
    }))

    setSibuk(true)
    setPesan(null)
    const { error } =
      form.hasil_tipe === 'bahan'
        ? await supabase.rpc('catat_return', {
            p_pengiriman_barang_id: form.pengiriman_barang_id,
            p_jumlah: n,
            p_bagian: bagian,
            p_tanggal: form.tanggal || hariIni(),
            p_catatan: form.catatan.trim(),
          })
        : modeKomponen
          ? await supabase.rpc(
              form.hasil_tipe === 'urai_setengah' ? 'catat_return_setengah' : 'catat_return_urai',
              {
                p_pengiriman_barang_id: form.pengiriman_barang_id,
                p_jumlah: n,
                p_bagian: bagianUrai,
                p_packing: bagianPaket,
                p_tanggal: form.tanggal || hariIni(),
                p_catatan: form.catatan.trim(),
              },
            )
        : form.hasil_tipe === 'barang_jadi'
          ? await supabase.rpc('catat_return_barang_jadi', {
              p_pengiriman_barang_id: form.pengiriman_barang_id,
              p_baik: numerik(baikInput) || 0,
              p_rusak: numerik(rusakInput) || 0,
              p_buang: numerik(buangInput) || 0,
              p_tanggal: form.tanggal || hariIni(),
              p_catatan: form.catatan.trim(),
            })
          : await supabase.rpc('catat_return_stok', {
              p_pengiriman_barang_id: form.pengiriman_barang_id,
              p_jumlah: n,
              p_hasil_tipe: form.hasil_tipe,
              p_template_tujuan: form.hasil_tipe === 'setengah' ? form.template_tujuan_id : null,
              p_tanggal: form.tanggal || hariIni(),
              p_catatan: form.catatan.trim(),
            })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: pesanGalat(error) })
    }
    const terisi = await muat()
    setSibuk(false)
    // Form dibersihkan lebih dulu, sebelum pemeriksaan muat(): kalau baca ulang gagal dan layar
    // masih menunjuk return yang barusan masuk, tombol Simpan tetap bisa ditekan dan bahan yang
    // sama masuk stok dua kali.
    batal()
    if (!terisi)
      return setPesan({
        nada: 'salah',
        teks:
          `Return ${angka(n)} barang sudah tercatat, tapi daftarnya belum berhasil dimuat ulang. ` +
          'Buka menu lain lalu kembali lagi ke Data Return.',
      })
    if (form.hasil_tipe === 'bahan') {
      const berapa = (t: Tindakan) => bagian.filter((b) => b.tindakan === t).length
      setPesan({
        nada: 'ok',
        teks:
          `Return ${angka(n)} barang tercatat: ${berapa('stok')} bahan masuk stok, ${berapa('buang')} bahan dibuang` +
          (rugiPratinjau > 0 ? ` (rugi Rp ${angka(rugiPratinjau)})` : '') +
          `, ${berapa('perbaiki')} bahan menunggu perbaikan.`,
      })
    } else if (modeKomponen) {
      const sum = (rows: { porsi: Record<Tindakan, number> }[], t: Tindakan) =>
        rows.reduce((a, r) => a + r.porsi[t], 0)
      setPesan({
        nada: 'ok',
        teks: `Return ${angka(n)} barang ${form.hasil_tipe === 'urai_setengah' ? 'masuk stok komponen ½ jadi' : 'diurai sampai bahan'} dari catatan yang tersimpan saat kiriman dicatat. Baik ${angka(sum(dihitung, 'stok'))} komponen${bisaUraiPaket ? ` dan ${angka(sum(paketUrai, 'stok'))} kemasan` : ''} masuk stok; Rusak ${angka(sum(dihitung, 'perbaiki') + sum(paketUrai, 'perbaiki'))} menunggu perbaikan; Buang ${angka(sum(dihitung, 'buang') + sum(paketUrai, 'buang'))}.`,
      })
    } else {
      const tujuan =
        form.hasil_tipe === 'barang_jadi'
          ? pilih?.template_nama ?? 'barang jadi'
          : tujuanStok.find((t) => t.id === form.template_tujuan_id)?.nama ?? 'barang setengah jadi'
      setPesan({
        nada: 'ok',
        teks: `Return ${angka(n)} barang tercatat. Stok “${tujuan}” bertambah ${angka(form.hasil_tipe === 'barang_jadi' ? (numerik(baikInput) || 0) : n)} barang.` +
          (numerik(buangInput) > 0 ? ' Buang dicatat sebagai cost reject.' : '') +
          (numerik(rusakInput) > 0 ? ` ${angka(numerik(rusakInput))} barang menunggu perbaikan.` : ''),
      })
    }
  }

  async function hapus(r: Catatan) {
    if (sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('hapus_return', { p_id: r.id })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: `Catatan return gagal dihapus: ${pesanGalat(error)}` })
    }
    const terisi = await muat()
    setSibuk(false)
    if (!terisi)
      return setPesan({
        nada: 'salah',
        teks:
          `Return “${r.template_nama}” terhapus, tapi daftarnya belum berhasil dimuat ulang. ` +
          'Buka menu lain lalu kembali lagi ke Data Return.',
      })
    setPesan({ nada: 'ok', teks: `Return “${r.template_nama}” dihapus. Stok dan rugi rejecknya kembali seperti semula.` })
  }

  async function simpanPackingReturn(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (!packingPilihId) return setPesan({ nada: 'salah', teks: 'Pilih kemasan yang diretur.' })
    const b = numerik(packingBaik) || 0
    const r = numerik(packingRusak) || 0
    const g = numerik(packingBuang) || 0
    if (![b, r, g].every((x) => Number.isInteger(x) && x >= 0)) {
      return setPesan({ nada: 'salah', teks: 'Baik, Rusak, dan Buang harus angka utuh dan tidak minus.' })
    }
    const n = numerik(packingJumlah)
    if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
      return setPesan({ nada: 'salah', teks: 'Tulis jumlah kemasan return, misalnya 2.' })
    }
    if (b + r + g !== n) {
      return setPesan({ nada: 'salah', teks: 'Total Baik + Rusak + Buang harus sama dengan jumlah kemasan return.' })
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('catat_return_packing', {
      p_packing_id: packingPilihId,
      p_baik: b,
      p_rusak: r,
      p_buang: g,
      p_tanggal: packingTanggal || hariIni(),
      p_catatan: packingCatatan.trim(),
    })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: pesanGalat(error) })
    }
    const terisi = await muat()
    setSibuk(false)
    if (!terisi) {
      return setPesan({ nada: 'salah', teks: 'Return kemasan tercatat, tapi daftarnya belum berhasil dimuat ulang.' })
    }
    setPackingPilihId('')
    setPackingJumlah('')
    setPackingTanggal('')
    setPackingCatatan('')
    setPackingBaik('')
    setPackingRusak('')
    setPackingBuang('')
    setPesan({ nada: 'ok', teks: `Return kemasan ${n} buah tercatat.` + (g > 0 ? ' Buang dicatat sebagai rugi.' : '') })
  }

  async function hapusReturnPacking(r: { id: string; packing_nama: string }) {
    if (sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('hapus_return_packing', { p_id: r.id })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: `Catatan return kemasan gagal dihapus: ${pesanGalat(error)}` })
    }
    const terisi = await muat()
    setSibuk(false)
    if (!terisi) return
    setPesan({ nada: 'ok', teks: `Return kemasan “${r.packing_nama}” dihapus.` })
  }

  const [batasDari, batasSampai] = batas
  const kirimTampil = useMemo(
    () => kiriman.filter((k) => k.tanggal >= batasDari && k.tanggal <= batasSampai),
    [kiriman, batasDari, batasSampai],
  )
  const balikTampil = useMemo(
    () => daftar.filter((r) => r.tanggal >= batasDari && r.tanggal <= batasSampai),
    [daftar, batasDari, batasSampai],
  )

  // Klik judul kolom mengurutkan ulang; yang terbaru ada paling atas saat daftar muncul.
  const urutBalik = useUrut('tanggal', -1)
  const balikUrut = useMemo(
    () =>
      urutkan(balikTampil, urutBalik.urut, {
        tanggal: (r) => r.tanggal,
        produk: [(r) => r.template_nama, (r) => r.tanggal],
        balik: [(r) => r.jumlah, (r) => r.template_nama],
        bagian: [
          (r) =>
            [...(bagianPerCatatan[r.id] ?? []), ...(paketBagianPerCatatan[r.id] ?? [])]
              .map((b) => b.bahan_nama)
              .join(' · ') || r.hasil_template_nama,
          (r) => r.template_nama,
        ],
        rugi: [(r) => r.rugi, (r) => r.template_nama],
      }),
    [balikTampil, bagianPerCatatan, paketBagianPerCatatan, urutBalik.urut],
  )

  const totalKirim = kirimTampil.reduce((a, k) => a + k.jumlah, 0)
  const totalBalik = balikTampil.reduce((a, r) => a + r.jumlah, 0)
  const totalRugi = balikTampil.reduce((a, r) => uang(a + r.rugi), 0)

  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Undo2 size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Barang return dari pembeli</h2>
              <p className="bagian-sub">
                Pilih periodenya dulu. Angka di bawah ikut periode itu: jumlah yang dikirim, jumlah return, dan jumlah
                yang benar-benar berhasil, dan ruginya.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="segmen" role="group" aria-label="Periode data return">
            <button type="button" onClick={() => setRentang('7hari')} aria-pressed={rentang === '7hari'}>
              7 hari terakhir
            </button>
            <button type="button" onClick={() => setRentang('bulan')} aria-pressed={rentang === 'bulan'}>
              Bulan ini
            </button>
            <button type="button" onClick={() => setRentang('sendiri')} aria-pressed={rentang === 'sendiri'}>
              Rentang sendiri
            </button>
          </div>
          {rentang === 'sendiri' && (
            <div className="flex flex-wrap items-end gap-2.5">
              <label className="ruas w-40">
                <span className="label">Dari tanggal</span>
                <input
                  type="date"
                  value={dari}
                  onChange={(e) => setDari(e.target.value)}
                  aria-label="Dari tanggal"
                  className="isian"
                />
              </label>
              <label className="ruas w-40">
                <span className="label">Sampai tanggal</span>
                <input
                  type="date"
                  value={sampai}
                  onChange={(e) => setSampai(e.target.value)}
                  aria-label="Sampai tanggal"
                  className="isian"
                />
              </label>
            </div>
          )}
        </div>

        <div className="kaca-dalam flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="chip chip-kirim">
            <Truck size={13} /> {angka(totalKirim)} barang dikirim
          </span>
          <span className="chip chip-balik">Return {angka(totalBalik)} barang</span>
          <span className="chip chip-berhasil">Berhasil {angka(totalKirim - totalBalik)} barang</span>
          {totalRugi > 0 && (
            <span className="chip chip-selisih">
              <TriangleAlert size={13} /> Rugi Rp {angka(totalRugi)}
            </span>
          )}
          <span className="bantuan min-w-40 flex-1 leading-relaxed">Periode {labelRentang}.</span>
        </div>
      </section>

      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Plus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Catat return</h2>
              <p className="bagian-sub">
                Pilih kiriman dan jumlah return.                 Barang jadi dapat diurai jika snapshot daun produk dan kemasan lengkap tersimpan saat kiriman dicatat. Rincian dan HPP mengikuti catatan itu. Kiriman lama tanpa snapshot lengkap hanya bisa diretur utuh.
              </p>
            </div>
          </div>
        </div>

        {kiriman.length === 0 ? (
          <p className="bantuan">
            Belum ada pengiriman tercatat. Buka Data Pengiriman dan catat kiriman dulu. Setiap return harus terkait
            dengan satu barang kiriman.
          </p>
        ) : (
          <form className="return-form grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
            <div className="ruas relative sm:col-span-5">
              <span className="label">Kiriman untuk return</span>
              <input
                value={teksKiriman}
                onChange={(e) => {
                  setCariKiriman(e.target.value)
                  setKandidatKirimanBuka(true)
                  setSorotKiriman(0)
                }}
                onBlur={() => {
                  setKandidatKirimanBuka(false)
                  setCariKiriman(null)
                }}
                onKeyDown={tombolKiriman}
                autoComplete="off"
                spellCheck={false}
                placeholder="Ketik 2 huruf nama produk, pembeli atau tanggal"
                aria-label="Kiriman untuk return"
                disabled={!!form.pengiriman_barang_id}
                className="isian"
              />
              {kirimanTampil && (
                <div
                  className="saran absolute left-0 right-0 top-full z-20 mt-1.5 flex flex-col gap-1 p-1.5"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {kandidatKiriman.length === 0 ? (
                    <p className="bantuan px-2 py-1">Tidak ada kiriman dengan nama produk, pembeli atau tanggal itu.</p>
                  ) : (
                    kandidatKiriman.map((k, i) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => ambilKiriman(k)}
                        aria-label={`Pilih kiriman ${k.template_nama} ${tanggalTampil(k.tanggal)}`}
                        className={`flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-1.5 text-left ${
                          i === sorotKiriman ? 'bg-[color-mix(in_oklab,var(--color-masuk)_12%,white)]' : ''
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold leading-snug">{k.template_nama}</span>
                          <span className="block truncate text-[0.7rem] text-[var(--tinta-lembut)]">
                            {k.pembeli || 'tanpa nama pembeli'}
                          </span>
                          <span className="mono block text-[0.7rem] text-[var(--tinta-lembut)]">
                            {tanggalTampil(k.tanggal)}
                          </span>
                        </span>
                        <span className="angka shrink-0 text-right text-[0.72rem] text-[var(--tinta-samar)]">
                          {angka(k.jumlah)} barang
                          {k.balik > 0 && <span className="block">sudah ada return {angka(k.balik)}</span>}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <label className="ruas sm:col-span-3">
              <span className="label">Tanggal return</span>
              <input
                type="date"
                value={form.tanggal || hariIni()}
                onChange={(e) => ganti('tanggal', e.target.value)}
                aria-label="Tanggal return"
                className="isian"
              />
            </label>

            <label className="ruas sm:col-span-2">
              <span className="label">Jumlah barang return</span>
              <input
                value={form.jumlah}
                onChange={(e) => ganti('jumlah', e.target.value)}
                inputMode="numeric"
                placeholder="0"
                aria-label="Jumlah barang return"
                className="isian angka text-right"
              />
            </label>

            <div className="ruas sm:col-span-2">
              <span className="label">Jumlah barang terkirim</span>
              <p className="isian angka text-right" aria-label="Jumlah barang terkirim">
                {pilih ? angka(pilih.jumlah) : 'Belum dipilih'}
              </p>
              <p className="bantuan">Jumlah barang yang dikirim, sebelum dikurangi return</p>
            </div>

            <label className="ruas sm:col-span-12">
              <span className="label">Catatan</span>
              <input
                value={form.catatan}
                onChange={(e) => ganti('catatan', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Mis. return karena tutup pecah saat sampai"
                aria-label="Catatan return"
                className="isian"
              />
            </label>

            <label className="ruas sm:col-span-5">
              <span className="label">Barang return masuk ke</span>
              <select
                value={form.hasil_tipe}
                onChange={(e) => {
                  ganti('hasil_tipe', e.target.value as IsiForm['hasil_tipe'])
                  ganti('template_tujuan_id', '')
                  setBalikan({})
                  setBaikInput('')
                  setRusakInput('')
                  setBuangInput('')
                }}
                aria-label="Barang return masuk ke"
                className="isian"
              >
                {(!pilih || bahanReturnDidukung(pilih.jenis)) && (
                  <option value="bahan">Urai sampai bahan</option>
                )}
                <option value="barang_jadi" disabled={!pilih || pilih.jenis !== 'jadi'}>
                  Barang jadi utuh (Baik/Rusak/Buang)
                </option>
                {bisaPilihSetengah && (
                  <option value="urai_setengah">Urai ½ jadi (Proses 3 → 2 → 1)</option>
                )}

                {!bisaPilihSetengah && <option value="setengah">Masuk stok setengah jadi</option>}
              </select>
              <p className="bantuan">{PENJELASAN_MODE[form.hasil_tipe]}</p>
            </label>

            {form.hasil_tipe === 'barang_jadi' && pilih?.jenis === 'jadi' && (
              <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
                <p className="bantuan">
                  Bagi jumlah return ({angka(jumlahUrai)}) menjadi Baik (masuk stok), Rusak (menunggu
                  perbaikan), dan Buang (cost reject). Totalnya harus sama dengan jumlah barang return.
                </p>
                <div className="grid items-end gap-2.5 sm:grid-cols-3">
                  <label className="ruas">
                    <span className="label">Baik (masuk stok)</span>
                    <input
                      value={baikInput}
                      onChange={(e) => setBaikInput(e.target.value)}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label="Jumlah barang return yang baik"
                      className="isian angka text-right"
                    />
                  </label>
                  <label className="ruas">
                    <span className="label">Rusak (perbaiki)</span>
                    <input
                      value={rusakInput}
                      onChange={(e) => setRusakInput(e.target.value)}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label="Jumlah barang return yang rusak"
                      className="isian angka text-right"
                    />
                  </label>
                  <label className="ruas">
                    <span className="label">Buang (cost reject)</span>
                    <input
                      value={buangInput}
                      onChange={(e) => setBuangInput(e.target.value)}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label="Jumlah barang return yang dibuang"
                      className="isian angka text-right"
                    />
                  </label>
                </div>
              </div>
            )}

            {form.hasil_tipe === 'setengah' && (
              <label className="ruas sm:col-span-5">
                <span className="label">Pilih barang setengah jadi</span>
                <select
                  value={form.template_tujuan_id}
                  onChange={(e) => ganti('template_tujuan_id', e.target.value)}
                  aria-label="Pilih barang setengah jadi"
                  className="isian"
                >
                  <option value="">Pilih barang</option>
                  {tujuanStok
                    .filter((t) => ['setengah', 'setengah2', 'setengah3'].includes(t.jenis))
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nama} · sisa {angka(t.stok)} buah
                      </option>
                    ))}
                </select>
                <span className="bantuan">Jumlah yang masuk sama dengan jumlah barang return.</span>
              </label>
            )}

            {pilih?.jenis === 'jadi' && !bisaPilihUrai && !bisaPilihSetengah && (
              <p className="bantuan sm:col-span-12">
                Snapshot daun produk atau kemasan belum lengkap. Return ini hanya bisa dicatat sebagai barang jadi utuh.
              </p>
            )}
            {pilih?.jenis === 'jadi' && modeKomponen && !bisaRinci && (
              <p className="bantuan sm:col-span-12">
                Isi jumlah barang utuh yang lebih dari 0 dan tidak melebihi sisa kiriman.
              </p>
            )}

            {form.hasil_tipe === 'barang_jadi' || form.hasil_tipe === 'setengah' ? (
              <p className="bantuan sm:col-span-12">
                {pilih?.jenis === 'jadi' && form.hasil_tipe === 'barang_jadi'
                  ? PESAN_RETURN_TANPA_PROVENANCE
                  : 'Barang utuh masuk ke stok yang dipilih. Bahan komposisinya tidak ditambahkan lagi supaya stok tidak terhitung dua kali.'}
              </p>
            ) : (
              <>
            <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <Boxes size={15} />
                  </span>
                  <div>
                    <h3 className="bagian-judul">
                      {modeKomponen ? 'Detail Return Barang' : 'Komposisi barang return'}
                    </h3>
                    <p className="bantuan">
                      {modeKomponen
                        ? form.hasil_tipe === 'urai_setengah'
                          ? 'Komponen diurai bertingkat dari Proses 3 ke Proses 2 lalu Proses 1. Sisa yang tidak dinilai pada satu tingkat turun ke tingkat bawahnya, dan Proses 1 serta bahan harus pas.'
                          : 'Bagi jumlah setiap komponen ke Baik, Rusak, atau Buang. Jumlahnya harus sama dengan total. Komposisi berasal dari snapshot kiriman, bukan bukti batch fisik.'
                        : 'Jumlah total dihitung dari komposisi produksi dikali jumlah barang return. Isi kolom tindakan sampai jumlahnya sama dengan total. Secara bawaan, semua kolom bernilai 0.'}
                    </p>
                  </div>
                </div>
                {komposisi.length > 0 && (
                  <span className="chip chip-kaca">
                    {modeKomponen
                      ? pakaiCascade && komposisi.length !== komposisiKelompok.length
                        ? `${komposisiKelompok.length} komponen · ${komposisi.length} baris`
                        : `${pakaiCascade ? komposisiKelompok.length : komposisi.length} komponen`
                      : `${komposisi.length} bahan`}
                  </span>
                )}
              </div>

              {!pilih ? (
                <p className="bantuan">Pilih kirimannya dulu supaya komposisi bahannya muncul di sini.</p>
              ) : komposisi.length === 0 ? (
                <p className="bantuan">
                  {isi.some((m) => m.template_id === pilih.template_id)
                    ? `Jumlah barang return “${pilih.template_nama}” belum ditulis, jadi komposisinya belum bisa dihitung.`
                    : `Komposisi “${pilih.template_nama}” belum ada di Template barang. Isi komposisinya dulu di menu Produksi, baru return produk ini bisa dicatat per bahan.`}
                </p>
              ) : groupedByProses ? (
                <div className="flex flex-col gap-3">
                  {prosesList.map((p) => {
                    const baris = (pakaiCascade ? komposisiKelompok : komposisiUrut).filter(
                      (r) => (r.proses ?? 3) === p,
                    )
                    if (baris.length === 0) return null
                    return (
                      <div key={p} className="kaca-dalam flex flex-col gap-2 px-3 py-3">
                        <h4 className="bagian-judul">Proses {p}</h4>
                        {p === 3 && pakaiCascade && (
                          <>
                            {barangUtuh && (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="chip chip-kirim">{barangUtuh.unit} barang kembali</span>
                                <span className="chip chip-kaca">{barangUtuh.utuh} utuh</span>
                                <span className="chip">{barangUtuh.dibongkar} dibongkar</span>
                              </div>
                            )}
                            <p className="bantuan">
                              Barang yang kembali dianggap utuh sampai ada bagian yang ditandai
                              Rusak atau Buang. Menandai satu bagian membongkar satu unit dengan
                              sendirinya, dan bagian unit itu terbuka di bawahnya.
                            </p>
                          </>
                        )}
                        <div className="tabel-gulir">
                          <table className="tabel return-komposisi">
                            <thead>
                              <tr>
                                <th>Komponen</th>
                                <th className="w-32 text-right">Masuk</th>
                                <th className="w-36 text-right">{LABEL_URAI.stok}</th>
                                <th className="w-32 text-right">{LABEL_URAI.perbaiki}</th>
                                <th className="w-32 text-right">{LABEL_URAI.buang}</th>
                                {pakaiCascade && <th className="w-32 text-right">Sisa turun</th>}
                              </tr>
                            </thead>
                            <tbody>
                              {pakaiCascade
                                ? baris.map((r) => renderBarisKelompok(r as Kelompok))
                                : baris.map((r) => renderBarisRencana(r as Rencana))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="tabel-gulir">
                  <table className="tabel return-komposisi">
                    <thead>
                      <tr>
                        <th aria-sort={urutKomposisi.ariaUrut('bahan')}>
                          <UrutJudul
                            label={modeKomponen ? 'Komponen' : 'Bahan'}
                            kunci="bahan"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutKomposisi.ariaUrut('jumlah')}>
                          <UrutJudul
                            label="Jumlah total"
                            kunci="jumlah"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                        <th className="w-36 text-right">{modeKomponen ? LABEL_URAI.stok : 'Simpan stok'}</th>
                        <th className="w-32 text-right">{modeKomponen ? LABEL_URAI.perbaiki : 'Buang'}</th>
                        <th className="w-32 text-right">{modeKomponen ? LABEL_URAI.buang : 'Perbaiki'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {komposisiUrut.map((r) => (
                        <tr key={`${r.bahan_id}-${r.urutan}`} className={r.seimbang ? undefined : 'baris-salah'}>
                          <td>
                            <p className="font-semibold leading-snug">{r.nama}</p>
                            <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                              {r.jenis === 'packing'
                                ? 'Packing produksi'
                                : r.jenis === 'setengah'
                                  ? 'Komponen ½ jadi'
                                  : petaBahan.get(r.bahan_id)?.kode ?? 'Tanpa kode'}
                            </p>
                            {!r.seimbang && (
                              <p id={`return-sisa-${r.bahan_id}-${r.urutan}`} className="return-salah">
                                {pesanSisa(r)}
                              </p>
                            )}
                          </td>
                          <td className="text-right">
                            <p className="isian return-total angka text-right" aria-label={`Jumlah total ${r.nama}`}>
                              {angka(r.jumlah)}
                            </p>
                          </td>
                          {(modeKomponen
                            ? (['stok', 'perbaiki', 'buang'] as Tindakan[])
                            : (['stok', 'buang', 'perbaiki'] as Tindakan[])
                          ).map((t) => (
                            <td key={t} className="text-right">
                              <input
                                value={r.teks[t]}
                                onChange={(e) => gantiPorsi(r.bahan_id, t, e.target.value)}
                                inputMode="decimal"
                                placeholder="0"
                                disabled={r.jumlah <= 0}
                                aria-label={`${modeKomponen ? LABEL_URAI[t] : TINDAKAN[t].label} ${r.nama}`}
                                aria-invalid={!r.seimbang}
                                aria-describedby={!r.seimbang ? `return-sisa-${r.bahan_id}-${r.urutan}` : undefined}
                                title={TINDAKAN[t].bantuan}
                                className="isian angka text-right"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {modeKomponen && (
              <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2.5">
                    <span className="ikon-petak" aria-hidden>
                      <Boxes size={15} />
                    </span>
                    <div>
                      <h3 className="bagian-judul">Detail Return Kemasan</h3>
                      <p className="bantuan">
                        {paketUrai.length === 0
                          ? 'Kemasan hanya bisa dipilah jika snapshot paket tersimpan lengkap.'
                          : bisaUraiPaket
                                                         ? 'Jumlah kemasan dihitung dari snapshot sesuai jumlah barang yang diretur. Bagi seluruh jumlah tersedia ke Baik, Rusak, atau Buang. Kolom aktif setelah jumlah return diisi.'
                            : 'Kemasan hanya dapat dipilah jika jumlah return diisi, tidak melebihi sisa kiriman, dan snapshot paket lengkap.'}
                      </p>
                    </div>
                  </div>
                  {paketUrai.length > 0 && <span className="chip chip-kaca">{paketUrai.length} jenis kemasan</span>}
                </div>
                {paketUrai.length === 0 ? (
                  <p className="bantuan">
                    {!pilih?.paket_snapshot?.lengkap
                      ? 'Snapshot kemasan paket belum lengkap. Kemasan tidak ditambahkan ke stok.'
                      : pilih.paket_snapshot.paket.length === 0
                        ? 'Snapshot kiriman ini tidak memakai template paket.'
                      : 'Tidak ada rincian kemasan pada snapshot paket.'}
                  </p>
                ) : (
                  <div className="tabel-gulir">
                    <table className="tabel return-komposisi">
                      <thead>
                        <tr>
                          <th>Paket dan kemasan</th>
                          <th className="w-28 text-right">Jumlah tersedia</th>
                          <th className="w-32 text-right">{LABEL_URAI.stok}</th>
                          <th className="w-32 text-right">{LABEL_URAI.perbaiki}</th>
                          <th className="w-32 text-right">{LABEL_URAI.buang}</th>
                          <th className="w-24 text-center">Bisa dipakai ulang</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paketUrai.map((r) => (
                          <tr key={r.key} className={bisaUraiPaket && !r.valid ? 'baris-salah' : undefined}>
                            <td>
                              <p className="font-semibold leading-snug">{r.paket_nama}</p>
                              <p className="text-[0.75rem] text-[var(--tinta-lembut)]">
                                {r.nama} · {r.satuan}
                              </p>
                              {r.jumlah === null ? (
                                <p id={`return-paket-sisa-${r.key}`} className="return-salah">
                                  Snapshot tidak terbagi tepat sampai 0,001 untuk jumlah return ini. Kolom dikunci tanpa pembulatan.
                                </p>
                              ) : bisaUraiPaket && !r.valid ? (
                                <p id={`return-paket-sisa-${r.key}`} className="return-salah">
                                  {pesanSisa(r)}
                                </p>
                              ) : null}
                            </td>
                            <td className="angka text-right">
                              {r.jumlah === null ? 'Tidak dapat dihitung tepat' : angka(r.jumlah)}
                            </td>
                            {(['stok', 'perbaiki', 'buang'] as Tindakan[]).map((t) => (
                              <td key={t} className="text-right">
                                <input
                                  value={r.teks[t]}
                                  onChange={(e) => gantiPorsi(r.key, t, e.target.value)}
                                  inputMode="decimal"
                                  placeholder="0"
                                  aria-label={`${LABEL_URAI[t]} ${r.nama} di ${r.paket_nama}`}
                                  aria-invalid={bisaUraiPaket && !r.valid}
                                  aria-describedby={bisaUraiPaket && !r.valid ? `return-paket-sisa-${r.key}` : undefined}
                                  disabled={!bisaUraiPaket || r.jumlah === null}
                                  className="isian angka text-right"
                                />
                              </td>
                            ))}
                            <td key="kembali" className="text-right">
                              <input
                                type="checkbox"
                                checked={kembaliPaket[r.key] ?? false}
                                onChange={(e) => setKembaliPaket((lama) => ({ ...lama, [r.key]: e.target.checked }))}
                                disabled={!kemasanBisaKembali(r.nama)}
                                aria-label="Kemasan bisa digunakan kembali"
                                className="checkbox isian"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <ClipboardList size={15} />
                  </span>
                  <div>
                    <h3 className="bagian-judul">
                      {modeKomponen ? 'Hasil klasifikasi komponen dan kemasan' : 'Jumlah bahan hasil return'}
                    </h3>
                    <p className="bantuan">
                      {modeKomponen
                        ? 'Bagian yang dibuang menambah nilai rugi. Bahan yang dibuang masuk Data Rejeck. Bagian yang diperbaiki belum tersedia di stok.'
                        : 'Porsi yang Buang langsung tercatat di Data Rejeck Bahan. Porsi yang Perbaiki dicatat tanpa mengubah stok sampai selesai diperbaiki.'}
                    </p>
                  </div>
                </div>
                {dihitung.length > 0 && (
                  <span className="chip chip-kaca">
                    {modeKomponen ? barisHasil.length : dihitung.length}{' '}
                    {modeKomponen ? 'komponen' : 'bahan'} · Rp{' '}
                    {angka(hasil.reduce((a, h) => a + h.nilai, 0))}
                  </span>
                )}
              </div>

              {hasil.length === 0 ? (
                <p className="bantuan">Belum ada porsi bahan yang dicatat.</p>
              ) : (
                <div className="tabel-gulir">
                  <table className="tabel">
                    <thead>
                      <tr>
                        <th className="w-40" aria-sort={urutHasil.ariaUrut('tindakan')}>
                          <UrutJudul
                            label="Tindakan"
                            kunci="tindakan"
                            urut={urutHasil.urut}
                            onKlik={urutHasil.klikUrut}
                          />
                        </th>
                        <th aria-sort={urutHasil.ariaUrut('isi')}>
                          <UrutJudul
                            label="Bahan dan jumlahnya"
                            kunci="isi"
                            urut={urutHasil.urut}
                            onKlik={urutHasil.klikUrut}
                          />
                        </th>
                        <th className="w-28 text-right" aria-sort={urutHasil.ariaUrut('banyak')}>
                          <UrutJudul
                            label="Banyak bahan"
                            kunci="banyak"
                            urut={urutHasil.urut}
                            onKlik={urutHasil.klikUrut}
                          />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutHasil.ariaUrut('nilai')}>
                          <UrutJudul
                            label="Nilai"
                            kunci="nilai"
                            urut={urutHasil.urut}
                            onKlik={urutHasil.klikUrut}
                          />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {hasilUrut.map((h) => (
                        <tr key={h.tindakan}>
                          <td>
                            <span className={`chip ${h.tindakan === 'buang' ? 'chip-selisih' : 'chip-kaca'}`}>
                              {TINDAKAN[h.tindakan].label}
                            </span>
                          </td>
                          <td className="leading-snug">
                            {h.rows.map((r) => `${angka(r.jumlah)} ${r.satuan} ${r.nama}`).join(' · ')}
                          </td>
                          <td className="angka text-right">{h.rows.length}</td>
                          <td className="angka text-right">Rp {angka(h.nilai)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
              </>
            )}

            <div className="flex flex-wrap items-end justify-between gap-2.5 sm:col-span-12">
              <div className="flex flex-wrap items-center gap-2">
                {form.hasil_tipe === 'bahan' && dihitung.length > 0 && (
                  <>
                    <span className="chip chip-kaca">{dihitung.length} bahan dicatat</span>
                    {rugiPratinjau > 0 && (
                      <span className="chip chip-selisih">
                        <TriangleAlert size={13} /> Rugi Rp {angka(rugiPratinjau)}
                      </span>
                    )}
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {modeKomponen && barisBelumPas.length > 0 && (
                  <p className="bantuan max-w-xs text-right">
                    Masih {barisBelumPas.length} baris belum pas. Isi Baik/Rusak/Buang sampai
                    jumlahnya sama dengan Masuk di baris bahan, dan tidak melebihi Masuk di baris
                    komponen.
                  </p>
                )}
                {(form.pengiriman_barang_id || Object.keys(balikan).length > 0) && (
                  <button type="button" onClick={batal} className="tombol tombol-batal">
                    <X size={15} />
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  className="tombol tombol-utama"
                  disabled={
                    sibuk ||
                    !form.pengiriman_barang_id ||
                    ((form.hasil_tipe === 'bahan' || modeKomponen) &&
                      ((form.hasil_tipe === 'bahan' && !bahanReturnDidukung(pilih?.jenis)) ||
                        (modeKomponen && !bisaRinci) ||
                        komposisi.length === 0 ||
                        dihitung.length === 0 ||
                        tidakSeimbang)) ||
                    (form.hasil_tipe === 'setengah' && !form.template_tujuan_id)
                  }
                >
                  {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  {sibuk ? 'Menyimpan…' : 'Simpan return'}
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
              <Undo2 size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Daftar return</h2>
              <p className="bagian-sub">
                Yang terbaru ada paling atas. Salah catat? Hapus catatannya lalu catat ulang dari atas. Stok dan rugi
                rejecknya ikut kembali seperti semula.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{balikTampil.length} catatan</span>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat catatan return…</p>
          </div>
        ) : balikTampil.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Undo2 size={20} />
            </span>
            <p className="kosong-judul">Belum ada return {labelRentang.toLowerCase()}</p>
            <p className="kosong-teks">
              Semua pengiriman pada periode ini dianggap berhasil. Saat ada return, angkanya otomatis mengurangi
              jumlah yang berhasil.
            </p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-28" aria-sort={urutBalik.ariaUrut('tanggal')}>
                    <UrutJudul label="Tanggal" kunci="tanggal" urut={urutBalik.urut} onKlik={urutBalik.klikUrut} />
                  </th>
                  <th aria-sort={urutBalik.ariaUrut('produk')}>
                    <UrutJudul label="Produk" kunci="produk" urut={urutBalik.urut} onKlik={urutBalik.klikUrut} />
                  </th>
                  <th className="w-24 text-right" aria-sort={urutBalik.ariaUrut('balik')}>
                    <UrutJudul label="Barang return" kunci="balik" urut={urutBalik.urut} onKlik={urutBalik.klikUrut} />
                  </th>
                  <th aria-sort={urutBalik.ariaUrut('bagian')}>
                    <UrutJudul
                      label="Isi hasil return"
                      kunci="bagian"
                      urut={urutBalik.urut}
                      onKlik={urutBalik.klikUrut}
                    />
                  </th>
                  <th className="w-28 text-right" aria-sort={urutBalik.ariaUrut('rugi')}>
                    <UrutJudul label="Rugi" kunci="rugi" urut={urutBalik.urut} onKlik={urutBalik.klikUrut} />
                  </th>
                  <th className="w-12 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {balikUrut.map((r) => (
                  <tr key={r.id}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td>
                      <p className="font-semibold leading-snug">{r.template_nama}</p>
                      {r.catatan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{r.catatan}</p>}
                    </td>
                    <td className="angka text-right font-semibold">{angka(r.jumlah)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {[...(bagianPerCatatan[r.id] ?? []), ...(paketBagianPerCatatan[r.id] ?? [])].map((b, i) => (
                          <span
                            key={`${b.bahan_id}-${b.tindakan}-${i}`}
                            className={`chip ${b.tindakan === 'buang' ? 'chip-selisih' : 'chip-kaca'}`}
                            title={TINDAKAN[b.tindakan].bantuan}
                          >
                            {b.paket_nama ? `${b.paket_nama}: ` : ''}
                            {b.bahan_nama} · {angka(b.jumlah)} {b.bahan_satuan} · {TINDAKAN[b.tindakan].label}
                          </span>
                        ))}
                        {[...(bagianPerCatatan[r.id] ?? []), ...(paketBagianPerCatatan[r.id] ?? [])].length === 0 && r.hasil_template_nama && (
                          r.hasil_tipe === 'barang_jadi' ? (
                            <>
                              {(r.baik ?? 0) > 0 && (
                                <span className="chip chip-kaca">
                                  Baik {angka(r.baik ?? 0)} · {r.hasil_template_nama}
                                </span>
                              )}
                              {(r.rusak ?? 0) > 0 && (
                                <span className="chip chip-kaca">
                                  Rusak {angka(r.rusak ?? 0)} · {r.hasil_template_nama}
                                </span>
                              )}
                              {(r.buang ?? 0) > 0 && (
                                <span className="chip chip-selisih">
                                  Buang {angka(r.buang ?? 0)} · {r.hasil_template_nama}
                                </span>
                              )}
                              {(r.baik ?? 0) === 0 && (r.rusak ?? 0) === 0 && (r.buang ?? 0) === 0 && (
                                <span className="chip chip-kaca">
                                  Masuk stok barang jadi · {r.hasil_template_nama}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="chip chip-kaca">
                              Masuk stok setengah jadi · {r.hasil_template_nama}
                            </span>
                          )
                        )}
                        {[...(bagianPerCatatan[r.id] ?? []), ...(paketBagianPerCatatan[r.id] ?? [])].length === 0 && !r.hasil_template_nama && (
                          <span className="text-[0.72rem] text-[var(--tinta-lembut)]">
                            'tanpa bagian'
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="angka text-right font-semibold">Rp {angka(r.rugi)}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => void hapus(r)}
                        disabled={sibuk}
                        title="Hapus catatan return, stok dan rugi kembali"
                        aria-label={`Hapus return ${r.template_nama}`}
                        className="tautan-ikon tautan-bahaya"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Boxes size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Return kemasan</h2>
              <p className="bagian-sub">
                Catat kemasan (dus, box, dan lainnya) yang kembali dari pembeli. Bagian Baik masuk lagi ke stok kemasan,
                Rusak menunggu perbaikan, Buang dicatat sebagai rugi.
              </p>
            </div>
          </div>
        </div>

        <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpanPackingReturn}>
          <label className="ruas sm:col-span-4">
            <span className="label">Kemasan</span>
            <select
              value={packingPilihId}
              onChange={(e) => setPackingPilihId(e.target.value)}
              aria-label="Kemasan yang diretur"
              className="isian"
            >
              <option value="">Pilih kemasan</option>
              {packingDaftar.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama} · sisa {angka(p.kuantitas)} {p.satuan}
                </option>
              ))}
            </select>
          </label>
          <label className="ruas sm:col-span-2">
            <span className="label">Tanggal return</span>
            <input
              type="date"
              value={packingTanggal || hariIni()}
              onChange={(e) => setPackingTanggal(e.target.value)}
              aria-label="Tanggal return kemasan"
              className="isian"
            />
          </label>
          <label className="ruas sm:col-span-2">
            <span className="label">Jumlah kemasan return</span>
            <input
              value={packingJumlah}
              onChange={(e) => setPackingJumlah(e.target.value)}
              inputMode="numeric"
              placeholder="0"
              aria-label="Jumlah kemasan return"
              className="isian angka text-right"
            />
          </label>
          <label className="ruas sm:col-span-12">
            <span className="label">Catatan</span>
            <input
              value={packingCatatan}
              onChange={(e) => setPackingCatatan(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. dus kembali dari pembeli"
              aria-label="Catatan return kemasan"
              className="isian"
            />
          </label>
          <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
            <p className="bantuan">
              Bagi jumlah return ({angka(numerik(packingJumlah) || 0)}) menjadi Baik (masuk stok), Rusak (menunggu
              perbaikan), dan Buang (rugi). Totalnya harus sama dengan jumlah kemasan return.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="ruas">
                <span className="label">Baik (masuk stok)</span>
                <input
                  value={packingBaik}
                  onChange={(e) => setPackingBaik(e.target.value)}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label="Jumlah kemasan return yang baik"
                  className="isian angka text-right"
                />
              </label>
              <label className="ruas">
                <span className="label">Rusak (perbaiki)</span>
                <input
                  value={packingRusak}
                  onChange={(e) => setPackingRusak(e.target.value)}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label="Jumlah kemasan return yang rusak"
                  className="isian angka text-right"
                />
              </label>
              <label className="ruas">
                <span className="label">Buang (rugi)</span>
                <input
                  value={packingBuang}
                  onChange={(e) => setPackingBuang(e.target.value)}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label="Jumlah kemasan return yang dibuang"
                  className="isian angka text-right"
                />
              </label>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5 sm:col-span-12">
            <button type="submit" className="tombol tombol-utama" disabled={sibuk || !packingPilihId}>
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk ? 'Menyimpan…' : 'Simpan return kemasan'}
            </button>
          </div>
        </form>

        {returnPackingDaftar.length > 0 && (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-28">Tanggal</th>
                  <th>Kemasan</th>
                  <th className="w-20 text-right">Jumlah</th>
                  <th className="w-20 text-right">Baik</th>
                  <th className="w-20 text-right">Rusak</th>
                  <th className="w-20 text-right">Buang</th>
                  <th className="w-24 text-right">Rugi</th>
                  <th className="w-12 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {returnPackingDaftar.map((r) => (
                  <tr key={r.id}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td>
                      <p className="font-semibold leading-snug">{r.packing_nama}</p>
                      {r.catatan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{r.catatan}</p>}
                    </td>
                    <td className="angka text-right font-semibold">{angka(r.jumlah)}</td>
                    <td className="angka text-right">{angka(r.baik)}</td>
                    <td className="angka text-right">{angka(r.rusak)}</td>
                    <td className="angka text-right">{angka(r.buang)}</td>
                    <td className="angka text-right font-semibold">Rp {angka(r.rugi)}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => void hapusReturnPacking(r)}
                        disabled={sibuk}
                        title="Hapus catatan return kemasan"
                        aria-label={`Hapus return kemasan ${r.packing_nama}`}
                        className="tautan-ikon tautan-bahaya"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
