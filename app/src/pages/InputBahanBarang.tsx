import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Boxes, Check, CheckCircle2, ChevronDown, ChevronUp, CircleAlert, CornerDownRight, Layers, Loader2, PackagePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { nilaiAsetLapisan } from '../lib/nilai-aset'
import { angka, angkaSaja, galatHapus, numerik, pesanGalat, tanggalTampil, teksAngka } from '../lib/format'
import RupiahInput from '../components/RupiahInput'
import TambahStok from '../components/TambahStok'
import PotonganKemasan from '../components/PotonganKemasan'
import SaranSatuan from '../components/SaranSatuan'
import { samakanSatuan } from '../lib/satuan'
import UrutJudul, { UrutNo } from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'
import { izinMaster, type MintaIzin, type Peran } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'

type Bahan = {
  id: string
  kategori: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  stok_minimum: number
  satuan: string
  cara_hitung: string
  produk_per_kemasan: number
  isi_per_kemasan: number
  pakai_p1: boolean
  pakai_p2: boolean
  pakai_p3: boolean
  pakai_template_kemasan: boolean
}

// Satu kedatangan = satu lapisan. Tabel membaca sisanya saja; lapisan yang sudah habis
// tidak perlu ditampilkan.
type Lapisan = {
  id: string
  bahan_id: string
  tanggal: string
  jumlah_awal: number
  sisa: number
  harga: number
  dibuat_pada: string
}

type Kategori = { id: string; nama: string }
type Pesan = { nada: 'ok' | 'salah'; teks: string }
type Pecahan = { id: string; bahan_id: string; jumlah_bagian: number }

// Barang yang sudah lolos pemeriksaan tapi belum ditulis ke database. Satu kali Simpan
// menulis semua baris di sini, sama seperti satu nota berisi beberapa barang.
type BarisDraft = { kunci: number; form: typeof KOSONG; potongan: string[] }
type SiapBahan = { nama: string; harga: number; angkaPotongan: number[]; nilai: Record<string, unknown> }

const KOSONG = {
  kategori: '',
  nama: '',
  kode: '',
  harga: '',
  kuantitas: '',
  stok_minimum: '0',
  satuan: '',
  cara_hitung: 'piece',
  produk_per_kemasan: '',
  isi_per_kemasan: '',
  // Semua kotak penggunaan mulai kosong: operator yang memilih sendiri di mana bahan ini
  // boleh dipakai, supaya bahan baru tidak tiba-tiba muncul di semua komposisi.
  pakai_p1: false,
  pakai_p2: false,
  pakai_p3: false,
  pakai_template_kemasan: false,
}

const PILIHAN_PENGGUNAAN = [
  { kunci: 'pakai_p1', label: 'Proses Barang 1' },
  { kunci: 'pakai_p2', label: 'Proses Barang 2' },
  { kunci: 'pakai_p3', label: 'Proses Barang 3' },
  { kunci: 'pakai_template_kemasan', label: 'Template Packing' },
] as const

// Pilihan paling atas di dropdown kategori: bukan nama kategori sungguhan, cuma pemicu form tambah.
const TAMBAH = '+tambah'

export default function InputBahanBarang({ peran }: { peran: Peran }) {
  // Staff boleh membuka form ubah, tetapi simpan dan hapus dikirim sebagai permintaan izin.
  const [minta, setMinta] = useState<MintaIzin | null>(null)
  const [daftar, setDaftar] = useState<Bahan[]>([])
  const [lapisan, setLapisan] = useState<Lapisan[]>([])
  const [kategori, setKategori] = useState<Kategori[]>([])
  const [semuaPecahan, setSemuaPecahan] = useState<Pecahan[]>([])
  const [pecahanAda, setPecahanAda] = useState(false)
  const [potongan, setPotongan] = useState<string[]>([])
  const [draft, setDraft] = useState<BarisDraft[]>([])
  const [cari, setCari] = useState('')
  // Saringan kategori dipakai saat daftar bahan sudah panjang dan satu kategori ingin dilihat sendiri.
  const [filterKategori, setFilterKategori] = useState('')
  // Kolom yang sedang mengurutkan daftar. Awal: kategori A-Z lalu nama A-Z, sesuai permintaan klien.
  const { urut, klikUrut, urutAwal, ariaUrut } = useUrut('nama')
  // Baris yang sedang memperlihatkan lapisan harganya; semua tertutup saat halaman dibuka.
  const [bukaLapis, setBukaLapis] = useState<Set<string>>(new Set())
  const [form, setForm] = useState(KOSONG)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [bagianTerbuka, setBagianTerbuka] = useState<string | null>(null)
  const [bukaTambah, setBukaTambah] = useState(false)
  const [kategoriBaru, setKategoriBaru] = useState('')
  const [bukaKelola, setBukaKelola] = useState(false)
  const [konfirmHapus, setKonfirmHapus] = useState<string | null>(null)
  // Pesan alur hapus kategori tampil di dalam panel Kelola kategori, bukan di bawah form.
  const [pesanKategori, setPesanKategori] = useState<Pesan | null>(null)
  // Kotak barang datang disembunyikan selama input biasa dipakai; membukanya mengunci form di atas.
  const [bukaStok, setBukaStok] = useState(false)
  // Harga satu lapisan disunting langsung di barisnya: hanya harga lapisan itu yang berubah.
  const [editLapis, setEditLapis] = useState<{ id: string; harga: string } | null>(null)
  const inputNama = useRef<HTMLInputElement>(null)
  const kunciDraft = useRef(0)
  const inputKategori = useRef<HTMLInputElement>(null)
  const inputTakaran = useRef<HTMLInputElement>(null)
  const atasForm = useRef<HTMLDivElement>(null)

  const muat = useCallback(async () => {
    const [hasilBahan, hasilKategori, hasilLapisan, hasilPecahan] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('bahan')
          .select('id,kategori,nama,kode,harga,kuantitas,stok_minimum,satuan,cara_hitung,produk_per_kemasan,isi_per_kemasan,pakai_p1,pakai_p2,pakai_p3,pakai_template_kemasan')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('kategori_bahan')
          .select('id,nama')
          .order('nama')
          .order('id')
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('lapisan_bahan')
          .select('id,bahan_id,tanggal,jumlah_awal,sisa,harga,dibuat_pada')
          .gt('sisa', 0)
          .order('tanggal')
          .order('dibuat_pada')
          .order('id')
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('bahan_pecahan')
          .select('id,bahan_id,jumlah_bagian')
          .order('id')
          .range(dari, sampai),
      ),
    ])
    setMemuat(false)
    if (hasilBahan.error) {
      setPesan({ nada: 'salah', teks: `Daftar bahan gagal dimuat: ${pesanGalat(hasilBahan.error, 'baca')}` })
      return false
    }
    if (hasilKategori.error) {
      setPesan({ nada: 'salah', teks: `Daftar kategori gagal dimuat: ${pesanGalat(hasilKategori.error, 'baca')}` })
      return false
    }
    setDaftar(
      (hasilBahan.data ?? []).map((baris) => {
        const b = baris as unknown as Record<string, unknown>
        return {
          id: String(b.id),
          kategori: String(b.kategori ?? ''),
          nama: String(b.nama ?? ''),
          kode: String(b.kode ?? ''),
          harga: Number(b.harga ?? 0),
          kuantitas: Number(b.kuantitas ?? 0),
          stok_minimum: Number(b.stok_minimum ?? 0),
          satuan: String(b.satuan ?? ''),
          cara_hitung: String(b.cara_hitung ?? 'piece'),
          produk_per_kemasan: Number(b.produk_per_kemasan ?? 0),
          isi_per_kemasan: Number(b.isi_per_kemasan ?? 0),
          pakai_p1: b.pakai_p1 === undefined ? true : Boolean(b.pakai_p1),
          pakai_p2: b.pakai_p2 === undefined ? true : Boolean(b.pakai_p2),
          pakai_p3: b.pakai_p3 === undefined ? true : Boolean(b.pakai_p3),
          pakai_template_kemasan: Boolean(b.pakai_template_kemasan),
        }
      }),
    )
    setKategori(
      (hasilKategori.data ?? []).map((k: Record<string, unknown>) => ({
        id: String(k.id),
        nama: String(k.nama ?? ''),
      })),
    )
    // Tabel pecahan belum tentu ada kalau migrasinya belum dipasang. Form tetap terbuka;
    // yang hilang hanya kotak "potongan lain", sama seperti lapisan di bawah.
    setPecahanAda(!hasilPecahan.error)
    setSemuaPecahan(
      hasilPecahan.error
        ? []
        : (hasilPecahan.data ?? []).map((p: Record<string, unknown>) => ({
            id: String(p.id),
            bahan_id: String(p.bahan_id),
            jumlah_bagian: Number(p.jumlah_bagian ?? 0),
          })),
    )
    // Tabel lapisan belum tentu ada kalau migrasinya belum dipasang. Daftar bahan tetap
    // terbuka; yang hilang hanya baris kecil per harga, bukan seluruh layar.
    setLapisan(
      hasilLapisan.error
        ? []
        : (hasilLapisan.data ?? []).map((l: Record<string, unknown>) => ({
            id: String(l.id),
            bahan_id: String(l.bahan_id),
            tanggal: String(l.tanggal ?? ''),
            jumlah_awal: Number(l.jumlah_awal ?? 0),
            sisa: Number(l.sisa ?? 0),
            harga: Number(l.harga ?? 0),
            dibuat_pada: String(l.dibuat_pada ?? ''),
          })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Demo mulai tanpa kategori. Kotak pilihan sudah menampilkan "+ Tambah kategori",
  // jadi memilih ulang opsi yang sama tidak memicu onChange; buka kotaknya langsung.
  useEffect(() => {
    if (!memuat && kategori.length === 0) setBukaTambah(true)
  }, [memuat, kategori.length])

  function ganti(nama: keyof typeof KOSONG, nilai: string) {
    setForm((lama) => ({ ...lama, [nama]: nilai }))
  }

  // Baris dianggap terisi kalau salah satu isian barangnya sudah diketik. Kategori dan cara
  // pakai saja tidak cukup, karena keduanya dibiarkan terpilih untuk baris berikutnya.
  function formTerisi(f: typeof KOSONG) {
    return [f.nama, f.kode, f.harga, f.kuantitas, f.satuan].some((v) => v.trim() !== '')
  }

  function gantiPenggunaan(nama: 'pakai_p1' | 'pakai_p2' | 'pakai_p3' | 'pakai_template_kemasan', nilai: boolean) {
    setForm((lama) => ({ ...lama, [nama]: nilai }))
  }

  function bukaKotakKategori() {
    setBukaKelola(false)
    setKonfirmHapus(null)
    setBukaTambah(true)
    window.setTimeout(() => inputKategori.current?.focus(), 50)
  }

  function pilihKategori(nilai: string) {
    if (nilai === TAMBAH) {
      bukaKotakKategori()
      return
    }
    ganti('kategori', nilai)
    setBukaTambah(false)
    setKategoriBaru('')
  }

  // Sebelum ada kategori terpilih, kotak pilihan sudah menampilkan "+ Tambah kategori", sehingga
  // memilih ulang opsi yang sama tidak memicu onChange. Klik pada kotak saat masih kosong berarti
  // minta tambah. Fokus sengaja tidak dipindah supaya daftar kategori yang sedang terbuka tetap
  // bisa dipilih; memilih kategori sungguhan akan menutup kotak lewat pilihKategori.
  function klikKategori() {
    if (form.kategori === '') setBukaTambah(true)
  }

  function pilihCara(nilai: string) {
    ganti('cara_hitung', nilai)
    if (nilai === 'kemasan') window.setTimeout(() => inputTakaran.current?.focus(), 50)
  }

  async function simpanKategori() {
    if (sibuk) return
    const namaBaru = kategoriBaru.trim()
    if (!namaBaru) return setPesan({ nada: 'salah', teks: 'Nama kategori belum diisi.' })
    if (kategori.some((k) => k.nama.toLowerCase() === namaBaru.toLowerCase())) {
      return setPesan({ nada: 'salah', teks: `Kategori “${namaBaru}” sudah ada. Pilih dari daftar.` })
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('kategori_bahan').insert({ nama: namaBaru })
    setSibuk(false)
    if (error) {
      if (error.code === '23505') setPesan({ nada: 'salah', teks: `Kategori “${namaBaru}” sudah ada.` })
      else setPesan({ nada: 'salah', teks: `Kategori gagal disimpan: ${pesanGalat(error)}` })
      return
    }
    await muat()
    setKategoriBaru('')
    setBukaTambah(false)
    ganti('kategori', namaBaru)
    inputNama.current?.focus()
    setPesan({ nada: 'ok', teks: `Kategori “${namaBaru}” dibuat dan langsung terpilih.` })
  }

  function mulaiUbah(b: Bahan) {
    if (draft.length) {
      return setPesan({
        nada: 'salah',
        teks: `Ada ${draft.length} barang menunggu disimpan. Simpan atau hapus barisnya dulu sebelum mengubah bahan lain.`,
      })
    }
    setUbahId(b.id)
    setBukaTambah(false)
    setBukaStok(false)
    setEditLapis(null)
    setPesan(null)
    setForm({
      kategori: b.kategori,
      nama: b.nama,
      kode: b.kode,
      harga: angka(b.harga),
      kuantitas: teksAngka(b.kuantitas),
      stok_minimum: teksAngka(b.stok_minimum),
      satuan: b.satuan,
      cara_hitung: b.cara_hitung,
      produk_per_kemasan: b.produk_per_kemasan ? teksAngka(b.produk_per_kemasan) : '',
      isi_per_kemasan: b.isi_per_kemasan ? teksAngka(b.isi_per_kemasan) : '',
      pakai_p1: b.pakai_p1,
      pakai_p2: b.pakai_p2,
      pakai_p3: b.pakai_p3,
      pakai_template_kemasan: b.pakai_template_kemasan,
    })
    setPotongan(
      semuaPecahan
        .filter((p) => p.bahan_id === b.id)
        .map((p) => (p.jumlah_bagian ? angka(p.jumlah_bagian) : '')),
    )
    atasForm.current?.scrollIntoView({ block: 'nearest' })
    inputNama.current?.focus()
  }

  function batal() {
    setUbahId(null)
    setBukaTambah(false)
    setKategoriBaru('')
    setForm(KOSONG)
    setPotongan([])
    setPesan(null)
  }

  function bukaTambahStok() {
    setBukaTambah(false)
    setBukaKelola(false)
    setKonfirmHapus(null)
    setBukaStok(true)
  }

  // Stok bisa berubah di kotak barang datang. Kalau form ubah sedang terbuka, angkanya ikut
  // disegarkan supaya yang terlihat sama dengan yang tersimpan — termasuk harga, karena barang
  // yang tadinya kosong mendapat harga dari kedatangan pertamanya.
  function tutupStok() {
    setBukaStok(false)
    if (!ubahId) return
    const b = daftar.find((x) => x.id === ubahId)
    if (!b) return
    setForm((lama) => ({ ...lama, kuantitas: teksAngka(b.kuantitas), harga: angka(b.harga) }))
  }

  // Harga di baris induk adalah harga lapisan yang sedang dipakai (yang paling tua). Sesudah
  // stok berubah, lapisan tertua bisa habis dan harga yang tampil harus pindah ke lapisan
  // berikutnya. Kalau operator mengetik harga baru, angka itu berlaku untuk lapisan yang
  // sedang dipakai saja; lapisan lain tidak disentuh.
  async function selaraskanHarga(id: string, hargaInduk: number, ketik: boolean) {
    const { data, error } = await supabase
      .from('lapisan_bahan')
      .select('id,harga')
      .eq('bahan_id', id)
      .gt('sisa', 0)
      .order('tanggal')
      .order('dibuat_pada')
      .order('id')
    // Tabel lapisan belum ada: tidak ada yang bisa disamakan, dan baris induk sudah tersimpan.
    if (error) return null
    const baris = (data ?? []) as Record<string, unknown>[]
    if (!baris.length) {
      // Semua lapisan sudah habis. Harga terakhir dipertahankan sebagai angka awal Tambah Stok,
      // sama seperti fun.sinkron_bahan().
      const { data: semua } = await supabase
        .from('lapisan_bahan')
        .select('id,harga')
        .eq('bahan_id', id)
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false })
        .order('id', { ascending: false })
      const terakhir = ((semua ?? []) as Record<string, unknown>[])[0]
      if (!terakhir) return null
      if (ketik) {
        if (Number(terakhir.harga ?? 0) === hargaInduk) return null
        const { error: gagal } = await supabase
          .from('lapisan_bahan')
          .update({ harga: hargaInduk })
          .eq('id', String(terakhir.id))
        return gagal ?? null
      }
      if (Number(terakhir.harga ?? 0) === hargaInduk) return null
      const { error: gagal } = await supabase
        .from('bahan')
        .update({ harga: Number(terakhir.harga ?? 0) })
        .eq('id', id)
      return gagal ?? null
    }
    let harga = Number(baris[0].harga ?? 0)
    if (ketik && harga !== hargaInduk) {
      const { error: gagalLapis } = await supabase
        .from('lapisan_bahan')
        .update({ harga: hargaInduk })
        .eq('id', String(baris[0].id))
      if (gagalLapis) return gagalLapis
      harga = hargaInduk
    }
    if (harga === hargaInduk) return null
    const { error: gagalInduk } = await supabase.from('bahan').update({ harga }).eq('id', id)
    return gagalInduk ?? null
  }

  function mulaiHargaLapisan(l: Lapisan) {
    setEditLapis({ id: l.id, harga: angka(l.harga) })
    setPesan(null)
  }

  async function simpanHargaLapisan(l: Lapisan) {
    if (sibuk || !editLapis) return
    const harga = editLapis.harga.trim() ? numerik(editLapis.harga) : Number.NaN
    if (Number.isNaN(harga) || harga < 0) {
      return setPesan({ nada: 'salah', teks: 'Harga lapisan harus angka dan tidak minus.' })
    }
    if (!izinMaster(peran)) {
      const induk = daftar.find((x) => x.id === l.bahan_id)
      setMinta({
        tabel: 'lapisan_bahan',
        barisId: l.id,
        aksi: 'ubah',
        usulan: { harga },
        ringkas: `lapisan ${tanggalTampil(l.tanggal)} bahan “${induk?.nama ?? 'bahan'}”`,
        judul: 'Minta izin mengubah harga lapisan bahan',
      })
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('lapisan_bahan').update({ harga }).eq('id', l.id)
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: `Harga lapisan gagal disimpan: ${pesanGalat(error)}` })
    }
    const induk = daftar.find((x) => x.id === l.bahan_id)
    const tertua = lapisanPer.get(l.bahan_id)?.[0]
    const gantiInduk = Boolean(induk && tertua?.id === l.id && induk.harga !== harga)
    if (gantiInduk) {
      const { error: gagal } = await supabase.from('bahan').update({ harga }).eq('id', l.bahan_id)
      if (gagal) {
        setSibuk(false)
        await muat()
        return setPesan({
          nada: 'salah',
          teks: `Harga lapisan tersimpan, tapi harga di baris induk belum ikut berubah: ${pesanGalat(gagal)}`,
        })
      }
      if (ubahId === l.bahan_id) setForm((f) => ({ ...f, harga: angka(harga) }))
    }
    setSibuk(false)
    setEditLapis(null)
    if (!(await muat())) return
    setPesan({
      nada: 'ok',
      teks: `Harga lapisan ${tanggalTampil(l.tanggal)} menjadi Rp.${angka(harga)}${gantiInduk ? ' dan harga di baris induk ikut berganti' : ''}.`,
    })
  }

  // Satu baris diperiksa dengan aturan yang sama, dipakai saat baris masuk daftar tunggu
  // maupun saat semua baris disimpan sekali tekan.
  function siapkanBaris(f: typeof KOSONG, pot: string[]): SiapBahan | { teks: string } {
    const kategoriPilih = f.kategori.trim()
    const nama = f.nama.trim()
    const kode = f.kode.trim()
    const harga = f.harga.trim() ? numerik(f.harga) : 0
    const kuantitas = f.kuantitas.trim() ? numerik(f.kuantitas) : 0
    const stokMinimum = f.stok_minimum.trim() ? numerik(f.stok_minimum) : 0
    const satuan = samakanSatuan(f.satuan)
    const cara = f.cara_hitung === 'kemasan' ? 'kemasan' : 'piece'
    const perKemasan =
      cara === 'kemasan' ? (f.produk_per_kemasan.trim() ? numerik(f.produk_per_kemasan) : 0) : 0
    // Takaran biji tidak diketik di form ini (diisi lewat menu Data Rejeck Bahan),
    // tapi ikut dikirim supaya mengoreksi nama/harga bahan tidak menghapus takaran yang sudah ada.
    const isiBiji = f.isi_per_kemasan.trim() ? numerik(f.isi_per_kemasan) : 0

    if (!kategoriPilih) return { teks: 'Kategori belum dipilih.' }
    if (!nama) return { teks: 'Nama barang belum diisi.' }
    if (!kode) return { teks: 'Kode barang belum diisi.' }
    if (Number.isNaN(harga) || harga < 0) return { teks: 'Harga harus angka dan tidak minus.' }
    if (Number.isNaN(kuantitas) || kuantitas < 0) return { teks: 'Kuantitas harus angka dan tidak minus.' }
    if (!Number.isFinite(stokMinimum) || stokMinimum < 0) return { teks: 'Stok minimum harus angka dan tidak minus.' }
    if (Number.isNaN(perKemasan) || perKemasan < 0) {
      return { teks: 'Isian produk per kemasan harus angka dan tidak minus.' }
    }
    if (cara === 'kemasan' && perKemasan === 0) {
      return { teks: 'Tulis dulu 1 kemasan bahan ini cukup untuk berapa produk, mis. 150.' }
    }
    const angkaPotongan = pot.map((p) => (p.trim() ? numerik(p) : Number.NaN))
    for (const [i, n] of angkaPotongan.entries()) {
      if (Number.isNaN(n) || !Number.isInteger(n) || n <= 0) {
        return { teks: 'Ukuran potongan harus angka bulat lebih dari nol.' }
      }
      if (cara === 'kemasan' && n === perKemasan) {
        return { teks: 'Ukuran potongan tidak boleh sama dengan ukuran utama.' }
      }
      if (angkaPotongan.indexOf(n) !== i) {
        return { teks: 'Ada ukuran potongan yang ditulis dua kali.' }
      }
    }

    return {
      nama,
      harga,
      angkaPotongan,
      nilai: {
        kategori: kategoriPilih,
        nama,
        kode,
        satuan,
        cara_hitung: cara,
        produk_per_kemasan: perKemasan,
        isi_per_kemasan: isiBiji,
        harga,
        kuantitas,
        stok_minimum: stokMinimum,
        pakai_p1: f.pakai_p1,
        pakai_p2: f.pakai_p2,
        pakai_p3: f.pakai_p3,
        pakai_template_kemasan: f.pakai_template_kemasan,
      },
    }
  }

  function tambahDraft() {
    if (sibuk || ubahId) return
    const hasil = siapkanBaris(form, potongan)
    if ('teks' in hasil) return setPesan({ nada: 'salah', teks: hasil.teks })
    const kode = form.kode.trim()
    if (draft.some((d) => d.form.kode.trim().toLowerCase() === kode.toLowerCase())) {
      return setPesan({ nada: 'salah', teks: `Kode “${kode}” sudah ada di daftar yang menunggu disimpan.` })
    }
    if (daftar.some((b) => b.kode.trim().toLowerCase() === kode.toLowerCase())) {
      return setPesan({
        nada: 'salah',
        teks: `Kode “${kode}” sudah dipakai bahan lain. Pakai kode lain atau ubah yang lama.`,
      })
    }
    setDraft((lama) => [...lama, { kunci: ++kunciDraft.current, form: { ...form }, potongan: [...potongan] }])
    // Kategori, satuan, cara pakai, dan penggunaan dibiarkan terpilih karena satu kedatangan
    // biasanya berisi barang sekelompok. Isian per barang yang dikosongkan.
    setForm((lama) => ({
      ...KOSONG,
      kategori: lama.kategori,
      satuan: lama.satuan,
      cara_hitung: lama.cara_hitung,
      pakai_p1: lama.pakai_p1,
      pakai_p2: lama.pakai_p2,
      pakai_p3: lama.pakai_p3,
      pakai_template_kemasan: lama.pakai_template_kemasan,
    }))
    setPotongan([])
    setPesan({
      nada: 'ok',
      teks: `“${hasil.nama}” masuk daftar. Isi barang berikutnya, atau tekan Simpan untuk menyimpan semuanya.`,
    })
    inputNama.current?.focus()
  }

  function hapusDraft(kunci: number) {
    setDraft((lama) => lama.filter((d) => d.kunci !== kunci))
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const baris = ubahId
      ? [{ form, potongan }]
      : [
          ...draft.map((d) => ({ form: d.form, potongan: d.potongan })),
          ...(formTerisi(form) ? [{ form, potongan }] : []),
        ]
    if (!baris.length) {
      return setPesan({
        nada: 'salah',
        teks: 'Isi satu barang dulu, atau tekan Tambah baris untuk menyiapkan beberapa barang.',
      })
    }
    const siap: SiapBahan[] = []
    const kodeDipakai = new Map<string, number>()
    for (const [i, b] of baris.entries()) {
      const hasil = siapkanBaris(b.form, b.potongan)
      if ('teks' in hasil) {
        return setPesan({
          nada: 'salah',
          teks: baris.length > 1 ? `Baris ${i + 1}: ${hasil.teks}` : hasil.teks,
        })
      }
      if (!ubahId) {
        const kode = b.form.kode.trim()
        const lain = kodeDipakai.get(kode.toLowerCase())
        if (lain !== undefined) {
          return setPesan({
            nada: 'salah',
            teks: `Baris ${i + 1}: kode “${kode}” sama dengan baris ${lain + 1}.`,
          })
        }
        kodeDipakai.set(kode.toLowerCase(), i)
        if (daftar.some((x) => x.kode.trim().toLowerCase() === kode.toLowerCase())) {
          return setPesan({
            nada: 'salah',
            teks: `Kode “${kode}” sudah dipakai bahan lain. Pakai kode lain atau ubah yang lama.`,
          })
        }
      }
      siap.push(hasil)
    }
    setSibuk(true)
    setPesan(null)

    if (ubahId) {
      if (!izinMaster(peran)) {
        setMinta({
          tabel: 'bahan',
          barisId: ubahId,
          aksi: 'ubah',
          usulan: { ...siap[0].nilai, potongan: siap[0].angkaPotongan },
          ringkas: `bahan “${siap[0].nama}”`,
          judul: 'Minta izin mengubah bahan',
        })
        setSibuk(false)
        setPesan(null)
        return
      }
      const lama = daftar.find((x) => x.id === ubahId) ?? null
      const { error } = await supabase.from('bahan').update(siap[0].nilai).eq('id', ubahId)
      if (error) {
        setSibuk(false)
        if (error.code === '23505') {
          setPesan({
            nada: 'salah',
            teks: `Kode “${String(siap[0].nilai.kode)}” sudah dipakai bahan lain. Pakai kode lain atau ubah yang lama.`,
          })
        } else setPesan({ nada: 'salah', teks: `Bahan gagal disimpan: ${pesanGalat(error)}` })
        return
      }
      // Daftar potongan ditulis ulang utuh: hapus yang lama, sisipkan yang sekarang. Tabelnya
      // belum tentu ada kalau migrasinya belum dipasang — form tetap jalan tanpa potongan.
      let galatPecahan: unknown = null
      if (pecahanAda) {
        const { error: gagalHapus } = await supabase.from('bahan_pecahan').delete().eq('bahan_id', ubahId)
        if (gagalHapus) {
          galatPecahan = gagalHapus
        } else if (siap[0].angkaPotongan.length) {
          const { error: gagalTambah } = await supabase
            .from('bahan_pecahan')
            .insert(siap[0].angkaPotongan.map((jumlah_bagian) => ({ bahan_id: ubahId, jumlah_bagian })))
          if (gagalTambah) galatPecahan = gagalTambah
        }
      }
      // Angka stok yang diketik menggerakkan lapisannya lewat pemicu database. Sesudah itu
      // harga tampil disamakan lagi dengan lapisan yang sedang dipakai.
      const galatLapis = await selaraskanHarga(ubahId, siap[0].harga, !lama || siap[0].harga !== lama.harga)
      setSibuk(false)
      const kabar = `“${siap[0].nama}” sudah diperbarui.`
      setUbahId(null)
      setEditLapis(null)
      setForm(KOSONG)
      setPotongan([])
      inputNama.current?.focus()
      // Baca ulang dulu: kalau gagal, baris yang baru masuk tidak kelihatan di daftar dan klaim
      // "masuk daftar" harus jujur soal itu.
      if (!(await muat())) {
        return setPesan({
          nada: 'salah',
          teks: `${kabar} Daftarnya belum berhasil dimuat ulang. Buka menu lain lalu kembali lagi ke Daftar Bahan.`,
        })
      }
      if (galatPecahan) {
        return setPesan({
          nada: 'salah',
          teks: `${kabar} Ukuran potongannya belum ikut tersimpan: ${pesanGalat(galatPecahan as never)}`,
        })
      }
      if (galatLapis) {
        return setPesan({
          nada: 'salah',
          teks: `${kabar} Harga lapisannya belum ikut tersimpan: ${pesanGalat(galatLapis)}`,
        })
      }
      return setPesan({ nada: 'ok', teks: kabar })
    }

    // Barang baru ditulis satu per satu. Kalau satu ditolak, yang sudah masuk tetap tercatat
    // dan sisanya dikembalikan ke daftar tunggu supaya bisa diperbaiki lalu disimpan lagi.
    let gagal: { urutan: number; nama: string; pesan: { message: string; code?: string } } | null = null
    const potonganGagal: string[] = []
    for (const [i, b] of siap.entries()) {
      const { data, error } = await supabase.from('bahan').insert(b.nilai).select('id')
      if (error) {
        gagal = { urutan: i, nama: b.nama, pesan: error }
        break
      }
      if (pecahanAda && b.angkaPotongan.length) {
        const idBaris = String((data as Record<string, unknown>[] | null)?.[0]?.id ?? '')
        if (idBaris) {
          const { error: gagalPotong } = await supabase
            .from('bahan_pecahan')
            .insert(b.angkaPotongan.map((jumlah_bagian) => ({ bahan_id: idBaris, jumlah_bagian })))
          if (gagalPotong) potonganGagal.push(b.nama)
        }
      }
    }
    setSibuk(false)
    if (gagal) {
      const sisa = baris
        .slice(gagal.urutan)
        .map((b) => ({ kunci: ++kunciDraft.current, form: b.form, potongan: b.potongan }))
      setDraft(sisa)
      setForm(KOSONG)
      setPotongan([])
      await muat()
      const sudah = gagal.urutan ? `${gagal.urutan} barang sebelumnya sudah masuk. ` : ''
      return setPesan({
        nada: 'salah',
        teks: `${sudah}Baris ${gagal.urutan + 1} (“${gagal.nama}”) gagal disimpan: ${pesanGalat(gagal.pesan)} ${sisa.length} barang masih di daftar.`,
      })
    }
    const kabar =
      siap.length === 1 ? `“${siap[0].nama}” masuk daftar bahan.` : `${siap.length} barang masuk daftar bahan.`
    setDraft([])
    setForm(KOSONG)
    setPotongan([])
    inputNama.current?.focus()
    if (!(await muat())) {
      return setPesan({
        nada: 'salah',
        teks: `${kabar} Daftarnya belum berhasil dimuat ulang. Buka menu lain lalu kembali lagi ke Daftar Bahan.`,
      })
    }
    if (potonganGagal.length) {
      return setPesan({
        nada: 'salah',
        teks: `${kabar} Ukuran potongan untuk ${potonganGagal.join(', ')} belum ikut tersimpan.`,
      })
    }
    setPesan({ nada: 'ok', teks: kabar })
  }

  async function hapus(b: Bahan) {
    if (sibuk) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'bahan',
        barisId: b.id,
        aksi: 'hapus',
        ringkas: `bahan “${b.nama}”`,
        judul: 'Minta izin menghapus bahan',
      })
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('bahan').delete().eq('id', b.id)
    setSibuk(false)
    if (error)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Bahan “${b.nama}” masih dipakai di komposisi produksi, template packing, catatan produksi, catatan rejeck, atau catatan return, jadi tidak bisa dihapus.`,
          b.nama,
        ),
      })
    if (ubahId === b.id) batal()
    setEditLapis(null)
    setDaftar((lama) => lama.filter((x) => x.id !== b.id))
    setLapisan((lama) => lama.filter((l) => l.bahan_id !== b.id))
    setBukaLapis((lama) => {
      const baru = new Set(lama)
      baru.delete(b.id)
      return baru
    })
    setPesan({ nada: 'ok', teks: `“${b.nama}” dihapus dari daftar.` })
  }

  // Lapisan dikelompokkan per barang dan diurutkan seperti urutan pemakaian: yang paling tua
  // dipakai lebih dulu, jadi lapisan pertama di daftar adalah harga yang sedang berlaku.
  const lapisanPer = useMemo(() => {
    const peta = new Map<string, Lapisan[]>()
    for (const l of lapisan) {
      const isi = peta.get(l.bahan_id)
      if (isi) isi.push(l)
      else peta.set(l.bahan_id, [l])
    }
    for (const isi of peta.values()) {
      isi.sort(
        (a, b) =>
          a.tanggal.localeCompare(b.tanggal) ||
          a.dibuat_pada.localeCompare(b.dibuat_pada) ||
          a.id.localeCompare(b.id),
      )
    }
    return peta
  }, [lapisan])

  // Satuan yang pernah dipakai, urut abjad, untuk saran di kotak Satuan.
  const saranSatuan = useMemo(() => {
    const set = new Set(daftar.map((b) => b.satuan.trim()).filter(Boolean))
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [daftar])

  // Daftar diurutkan di layar supaya klik judul kolom langsung berpengaruh tanpa baca ulang.
  // Seri diputus nama supaya urutannya pasti, tidak bergantung urutan kiriman database.
  const daftarUrut = useMemo(
    () =>
      urutkan(daftar, urut, {
        kategori: [(b) => b.kategori, (b) => b.nama],
        kode: [(b) => b.kode, (b) => b.nama],
        nama: [(b) => b.nama, (b) => b.kode],
        harga: [(b) => b.harga, (b) => b.nama],
        kuantitas: [(b) => b.kuantitas, (b) => b.nama],
        nilai: [(b) => nilaiAsetLapisan(b, lapisanPer.get(b.id)), (b) => b.nama],
        satuan: [(b) => b.satuan, (b) => b.nama],
        cara: [(b) => (b.cara_hitung === 'kemasan' ? 0 : 1), (b) => b.nama],
        isi: [(b) => b.isi_per_kemasan, (b) => b.nama],
      }),
    [daftar, urut, lapisanPer],
  )

  // Kotak cari baru menyaring setelah 2 huruf; sebelum itu daftar tampil utuh.
  const daftarSaring = useMemo(() => {
    const k = cari.trim().toLowerCase()
    const perKategori = filterKategori
      ? daftarUrut.filter((b) => b.kategori === filterKategori)
      : daftarUrut
    if (k.length < 2) return perKategori
    return perKategori.filter((b) => b.nama.toLowerCase().includes(k) || b.kode.toLowerCase().includes(k))
  }, [daftarUrut, cari, filterKategori])

  // Nilai aset bahan = jumlah sisa tiap lapisan harga aktif kali harganya.
  // Totalnya ikut daftar yang sedang tampil: kalau kotak cari terisi, hanya yang cocok yang dihitung.
  const totalNilai = useMemo(
    () => daftarSaring.reduce((a, b) => a + nilaiAsetLapisan(b, lapisanPer.get(b.id)), 0),
    [daftarSaring, lapisanPer],
  )

  function klikBaris(id: string, adaLapis: boolean) {
    if (!adaLapis) return
    setBukaLapis((lama) => {
      const baru = new Set(lama)
      if (baru.has(id)) baru.delete(id)
      else baru.add(id)
      return baru
    })
  }

  const jumlahPakai = useMemo(() => {
    const hitung = new Map<string, number>()
    for (const b of daftar) {
      const kunci = b.kategori.trim().toLowerCase()
      if (kunci) hitung.set(kunci, (hitung.get(kunci) ?? 0) + 1)
    }
    return hitung
  }, [daftar])

  // Kategori yang sudah dipakai barang tidak boleh hilang: nama kategori disalin ke tiap
  // barang, jadi menghapusnya akan membuat barang itu kehilangan pilihannya di dropdown.
  const teksTerpakai = (k: Kategori, dipakai: number) =>
    `Kategori “${k.nama}” masih dipakai ${dipakai} bahan. Pindahkan atau hapus bahannya dulu, baru kategorinya bisa dihapus.`

  function mintaIzinHapusKategori(k: Kategori) {
    setKonfirmHapus(null)
    setPesanKategori(null)
    setMinta({
      tabel: 'kategori_bahan',
      barisId: k.id,
      aksi: 'hapus',
      ringkas: `kategori “${k.nama}”`,
      judul: 'Minta izin menghapus kategori bahan',
    })
  }

  function mintaHapusKategori(k: Kategori, dipakai: number) {
    if (!izinMaster(peran)) {
      mintaIzinHapusKategori(k)
      return
    }
    if (dipakai > 0) {
      setKonfirmHapus(null)
      setPesanKategori({ nada: 'salah', teks: teksTerpakai(k, dipakai) })
      return
    }
    setPesanKategori(null)
    setKonfirmHapus(k.id)
  }

  async function hapusKategori(k: Kategori) {
    if (sibuk) return
    if (!izinMaster(peran)) {
      mintaIzinHapusKategori(k)
      return
    }
    const dipakai = jumlahPakai.get(k.nama.trim().toLowerCase()) ?? 0
    if (dipakai > 0) {
      setKonfirmHapus(null)
      return setPesanKategori({ nada: 'salah', teks: teksTerpakai(k, dipakai) })
    }
    setSibuk(true)
    setPesanKategori(null)
    // Daftar di layar bisa basi; periksa lagi ke database tepat sebelum menghapus.
    const { data: dipakaiDb, error: gagalCek } = await supabase.from('bahan').select('id').eq('kategori', k.nama)
    if (gagalCek) {
      setSibuk(false)
      return setPesanKategori({ nada: 'salah', teks: `Kategori gagal diperiksa: ${pesanGalat(gagalCek)}` })
    }
    if ((dipakaiDb ?? []).length) {
      setSibuk(false)
      setKonfirmHapus(null)
      return setPesanKategori({ nada: 'salah', teks: `Kategori “${k.nama}” baru saja dipakai bahan, jadi tidak bisa dihapus.` })
    }
    const { error } = await supabase.from('kategori_bahan').delete().eq('id', k.id)
    setSibuk(false)
    setKonfirmHapus(null)
    if (error) return setPesanKategori({ nada: 'salah', teks: `Kategori gagal dihapus: ${pesanGalat(error)}` })
    const sisa = kategori.filter((x) => x.id !== k.id)
    setKategori(sisa)
    if (!sisa.length) setBukaKelola(false)
    if (form.kategori.trim().toLowerCase() === k.nama.trim().toLowerCase()) ganti('kategori', '')
    const teks = `Kategori “${k.nama}” dihapus. Nama itu sekarang bisa dibuat lagi.`
    if (!sisa.length) setPesan({ nada: 'ok', teks })
    else setPesanKategori({ nada: 'ok', teks })
  }

  const belumKategori = kategori.length === 0
  const jumlahSimpan = draft.length + (formTerisi(form) ? 1 : 0)

  // Kolom dibuka berurutan supaya tidak ada isian yang terlewat: kategori dulu, lalu nama,
  // kode, penggunaan, harga, kuantitas, satuan, dan cara pakai. Mode ubah membuka semua
  // kolom karena datanya sudah lengkap, dan tambah stok tetap mengunci seluruh form.
  const adaIsi = (nilai: string) => nilai.trim() !== ''
  const urutTerbuka = Boolean(ubahId)
  const bukaNama = urutTerbuka || adaIsi(form.kategori)
  const bukaKode = urutTerbuka || (adaIsi(form.kategori) && adaIsi(form.nama))
  const bukaPakai = urutTerbuka || (adaIsi(form.kategori) && adaIsi(form.nama) && adaIsi(form.kode))
  const bukaHarga = bukaPakai
  const bukaKuantitas =
    urutTerbuka || (adaIsi(form.kategori) && adaIsi(form.nama) && adaIsi(form.kode) && adaIsi(form.harga))
  const bukaSatuan =
    urutTerbuka ||
    (adaIsi(form.kategori) &&
      adaIsi(form.nama) &&
      adaIsi(form.kode) &&
      adaIsi(form.harga) &&
      adaIsi(form.kuantitas))
  const bukaCara =
    urutTerbuka ||
    (adaIsi(form.kategori) &&
      adaIsi(form.nama) &&
      adaIsi(form.kode) &&
      adaIsi(form.harga) &&
      adaIsi(form.kuantitas) &&
      adaIsi(form.satuan))
  const satuanLabel = form.satuan.trim() || 'kemasan'

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {minta && (
        <PanelIzin
          minta={minta}
          onTutup={() => setMinta(null)}
          onTerkirim={(teks) => {
            const kategori = minta.tabel === 'kategori_bahan' || minta.tabel === 'kategori_packing'
            const lapisan = minta.tabel === 'lapisan_bahan' || minta.tabel === 'lapisan_packing'
            setMinta(null)
            if (kategori) {
              setPesanKategori({ nada: 'ok', teks })
              return
            }
            if (lapisan) {
              setEditLapis(null)
              setPesan({ nada: 'ok', teks })
              return
            }
            batal()
            setPesan({ nada: 'ok', teks })
          }}
        />
      )}
      <section
        className={`kaca flex flex-col gap-4 p-4 sm:p-5 ${bagianTerbuka === 'tambah-bahan' ? '' : 'section-tertutup'}`}
      >
        <div
          ref={atasForm}
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'tambah-bahan' ? null : 'tambah-bahan'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {ubahId ? <Pencil size={15} /> : <Plus size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                {ubahId ? 'Ubah bahan' : 'Tambah bahan'}
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'tambah-bahan' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                {ubahId
                  ? 'Perbaiki isinya lalu tekan Simpan perubahan. Tekan Batal kalau salah pilih.'
                  : 'Pilih kategori, isi nama, kode, harga dan kuantitas, tentukan cara pakainya, lalu tekan Simpan. Kalau hari ini ada beberapa barang, isi satu barang lalu tekan Tambah baris.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (bukaStok) tutupStok()
              else bukaTambahStok()
            }}
            aria-expanded={bukaStok}
            aria-controls={bukaStok ? 'kotak-tambah-stok' : undefined}
            className="tombol tombol-halus"
          >
            {bukaStok ? <X size={15} /> : <PackagePlus size={15} />}
            {bukaStok ? 'Tutup tambah stok' : 'Tambah stok'}
          </button>
        </div>

        <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
          <fieldset className="contents" disabled={bukaStok}>
          <div className="ruas sm:col-span-4">
            <span className="label">Kategori</span>
            <select
              value={form.kategori === '' ? TAMBAH : form.kategori}
              onChange={(e) => pilihKategori(e.target.value)}
              onClick={klikKategori}
              aria-label="Kategori bahan"
              className="isian"
            >
              <option value={TAMBAH}>+ Tambah kategori</option>
              {kategori.map((k) => (
                <option key={k.id} value={k.nama}>
                  {k.nama}
                </option>
              ))}
            </select>
            {kategori.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const buka = !bukaKelola
                  setBukaKelola(buka)
                  setKonfirmHapus(null)
                  setPesanKategori(null)
                  if (buka) {
                    setBukaTambah(false)
                    setKategoriBaru('')
                  }
                }}
                aria-expanded={bukaKelola}
                className="tombol tombol-batal tombol-kecil self-start"
              >
                {bukaKelola ? 'Tutup daftar kategori' : 'Kelola kategori'}
              </button>
            )}
          </div>

          <label className="ruas sm:col-span-4">
            <span className="label">Nama barang</span>
            <input
              ref={inputNama}
              value={form.nama}
              onChange={(e) => ganti('nama', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. Badan Kaleng Kosong 10 cm"
              aria-label="Nama barang"
              disabled={sibuk || !bukaNama}
              className="isian"
            />
          </label>

          <label className="ruas sm:col-span-4">
            <span className="label">Kode barang</span>
            <input
              value={form.kode}
              onChange={(e) => ganti('kode', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. BHN-KLK-01"
              aria-label="Kode barang"
              disabled={sibuk || !bukaKode}
              className="isian mono"
            />
          </label>

           {bukaTambah && (
            <div className="kaca-dalam flex flex-wrap items-center gap-2.5 p-3 sm:col-span-12">
              <span className="label shrink-0">Nama kategori baru</span>
              <input
                ref={inputKategori}
                value={kategoriBaru}
                onChange={(e) => setKategoriBaru(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void simpanKategori()
                  }
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="Mis. Stiker"
                aria-label="Nama kategori baru"
                className="isian sm:max-w-xs"
              />
              <button type="button" onClick={() => void simpanKategori()} disabled={sibuk} className="tombol tombol-utama">
                <CheckCircle2 size={15} />
                Simpan kategori
              </button>
              <button
                type="button"
                onClick={() => {
                  setBukaTambah(false)
                  setKategoriBaru('')
                }}
                className="tombol tombol-halus"
              >
                <X size={15} />
                Tutup
              </button>
            </div>
          )}

                     <fieldset className="ruas min-w-0 sm:col-span-12">
              <legend className="label">Penggunaan barang</legend>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
                {PILIHAN_PENGGUNAAN.map(({ kunci, label }) => (
                  <label
                    key={kunci}
                    className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-[var(--garis)] px-3 py-2 text-[0.82rem]"
                  >
                    <input
                      type="checkbox"
                      checked={form[kunci]}
                      onChange={(e) => gantiPenggunaan(kunci, e.target.checked)}
                      aria-label={label}
                      disabled={sibuk || !bukaPakai}
                      className="cek-bahan"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <p className="bantuan">Centang semua lokasi yang boleh memakai stok barang ini.</p>
                         </fieldset>

          {bukaKelola && (
            <div className="kaca-dalam flex flex-col gap-2 p-3 sm:col-span-12">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="label">Kategori tersimpan</span>
                <span className="bantuan">Kategori yang sudah dipakai bahan tidak bisa dihapus.</span>
              </div>
              {pesanKategori && (
                <p role="alert" className={`pesan ${pesanKategori.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
                  {pesanKategori.nada === 'ok' ? (
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                  ) : (
                    <CircleAlert size={15} className="mt-0.5 shrink-0" />
                  )}
                  {pesanKategori.teks}
                </p>
              )}
              <div className="flex flex-col">
                {kategori.map((k) => {
                  const dipakai = jumlahPakai.get(k.nama.trim().toLowerCase()) ?? 0
                  const konfirm = konfirmHapus === k.id
                  return (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--garis)] py-1.5 last:border-b-0"
                    >
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="truncate text-[0.82rem] font-semibold">{k.nama}</span>
                        <span className="bantuan">{dipakai > 0 ? `dipakai ${dipakai} bahan` : 'belum dipakai'}</span>
                      </div>
                      {konfirm ? (
                        <div className="flex items-center gap-2">
                          <span className="bantuan">Hapus kategori ini?</span>
                          <button
                            type="button"
                            onClick={() => void hapusKategori(k)}
                            disabled={sibuk}
                            className="tombol tombol-bahaya tombol-kecil"
                          >
                            <Trash2 size={13} />
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setKonfirmHapus(null)}
                            disabled={sibuk}
                            className="tombol tombol-batal tombol-kecil"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => mintaHapusKategori(k, dipakai)}
                          disabled={sibuk}
                          title={dipakai > 0 ? `Masih dipakai ${dipakai} bahan` : `Hapus kategori ${k.nama}`}
                          aria-label={`Hapus kategori ${k.nama}`}
                          className="tautan-ikon tautan-bahaya"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <label className="ruas sm:col-span-4">
            <span className="label">Harga (Rp)</span>
            <RupiahInput
              nilai={form.harga}
              onNilai={(v) => ganti('harga', v)}
              aria-label="Harga bahan"
              disabled={sibuk || !bukaHarga}
            />
            {ubahId && (
              <p className="bantuan">
                Berlaku untuk stok paling lama, karena itu yang dipakai lebih dulu. Harga stok lain diubah
                lewat pensil di baris lapisannya.
              </p>
            )}
          </label>

          <label className="ruas sm:col-span-4">
            <span className="label">Kuantitas</span>
            <input
              value={form.kuantitas}
              onChange={(e) => ganti('kuantitas', angkaSaja(e.target.value))}
              inputMode="decimal"
              placeholder="0"
              aria-label="Kuantitas bahan"
              disabled={sibuk || !bukaKuantitas}
              className="isian angka text-right"
            />
            {ubahId && (
              <p className="bantuan">
                Ini total semua lapisan. Menambah angka mencatat stok baru di harga atas; mengurangi memotong
                stok paling lama dulu.
              </p>
            )}
          </label>

          <label className="ruas sm:col-span-4">
            <span className="label">Stok minimum</span>
            <input
              value={form.stok_minimum}
              onChange={(e) => ganti('stok_minimum', angkaSaja(e.target.value))}
              inputMode="decimal"
              placeholder="0"
              aria-label="Stok minimum bahan"
              disabled={sibuk || !bukaKuantitas}
              className="isian angka text-right"
            />
            <p className="bantuan">Peringatan muncul saat stok sama dengan atau kurang dari angka ini.</p>
          </label>

          <SaranSatuan
            nilai={form.satuan}
            pilihan={saranSatuan}
            label="Satuan bahan"
            disabled={sibuk || !bukaSatuan}
            onGanti={(v) => ganti('satuan', v)}
          />

          <div className="ruas sm:col-span-4">
            <label className="label" htmlFor="cara-pakai-bahan">Cara pakai</label>
            <select
              id="cara-pakai-bahan"
              value={form.cara_hitung}
              onChange={(e) => pilihCara(e.target.value)}
              aria-label="Cara pakai bahan"
              disabled={sibuk || !bukaCara}
              className="isian"
            >
              <option value="piece">Dihitung per produk</option>
              <option value="kemasan">Dihitung per kemasan</option>
            </select>
            {form.cara_hitung === 'piece' && (
              <p className="bantuan">
                Dipakai per produk, mis. stiker atau baud. Angka kebutuhannya ditulis di menu Produksi saat
                menyusun template, bukan di sini. Kalau bahan ini kadang dibagi, isi Potongan lain di bawah.
              </p>
            )}
          </div>

          {form.cara_hitung === 'kemasan' && (
            <div className="ruas sm:col-span-4">
              <label className="label" htmlFor="produk-per-kemasan">1 {satuanLabel} untuk berapa produk</label>
              <input
                id="produk-per-kemasan"
                ref={inputTakaran}
                value={form.produk_per_kemasan}
                onChange={(e) => ganti('produk_per_kemasan', angkaSaja(e.target.value))}
                inputMode="decimal"
                placeholder="Mis. 150"
                aria-label="Produk per kemasan"
                className="isian angka text-right"
              />
              <p className="bantuan">
                Dipakai sedikit-sedikit, misalnya lem, resin, atau triplek. Isi jumlah produk yang bisa
                dibuat dari satu {satuanLabel}.
              </p>
            </div>
          )}
          {pecahanAda && (
            <PotonganKemasan
              daftar={potongan}
              setDaftar={setPotongan}
              satuan={form.satuan.trim() || 'bahan'}
              sebutan="produk"
              disabled={sibuk}
            />
          )}

          <div className="flex flex-wrap items-end justify-end gap-2.5 sm:col-span-12">
            {ubahId && (
              <button type="button" onClick={batal} className="tombol tombol-batal">
                <X size={15} />
                Batal
              </button>
            )}
            {!ubahId && (
              <button
                type="button"
                onClick={tambahDraft}
                className="tombol tombol-halus"
                disabled={sibuk || belumKategori}
              >
                <Plus size={15} />
                Tambah baris
              </button>
            )}
            <button type="submit" className="tombol tombol-utama" disabled={sibuk || belumKategori}>
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk
                ? 'Menyimpan…'
                : ubahId
                  ? 'Simpan perubahan'
                  : jumlahSimpan > 1
                    ? `Simpan ${jumlahSimpan} barang`
                    : 'Simpan'}
            </button>
          </div>
          </fieldset>
        </form>

        <p className="bantuan">
          {belumKategori
            ? 'Belum ada kategori. Pilih “+ Tambah kategori” di atas untuk membuat yang pertama.'
            : 'Kategori dipilih dari daftar. Butuh kategori baru? Pilih “+ Tambah kategori” di urutan paling atas.'}
        </p>

        {!ubahId && draft.length > 0 && (
          <div className="kaca-dalam flex flex-col gap-3 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="bagian-judul text-[0.86rem]">Menunggu disimpan</p>
                <p className="bantuan">
                  Baris di bawah ikut tersimpan saat tombol Simpan ditekan. Isian di form ikut disimpan kalau
                  ada yang diketik.
                </p>
              </div>
              <span className="chip chip-kaca">{draft.length} barang</span>
            </div>
            <div className="tabel-gulir">
              <table className="tabel tabel-nama-kedua">
                <thead>
                  <tr>
                    <th className="w-10">No</th>
                    <th>Nama</th>
                    <th>Kategori</th>
                    <th className="text-right">Jumlah</th>
                    <th className="text-right">Harga</th>
                    <th className="w-16">
                      <span className="sr-only">Hapus</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {draft.map((d, i) => (
                    <tr key={d.kunci}>
                      <td className="angka">{i + 1}</td>
                      <td>
                        <p className="font-semibold leading-snug">{d.form.nama.trim()}</p>
                        <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">{d.form.kode.trim()}</p>
                      </td>
                      <td>{d.form.kategori}</td>
                      <td className="angka text-right">
                        {angka(numerik(d.form.kuantitas))} {d.form.satuan.trim()}
                      </td>
                      <td className="angka text-right">Rp.{angka(numerik(d.form.harga))}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => hapusDraft(d.kunci)}
                          disabled={sibuk}
                          className="tautan-ikon"
                          aria-label={`Hapus ${d.form.nama.trim()} dari daftar`}
                          title="Hapus dari daftar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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

      {bukaStok && (
        <div id="kotak-tambah-stok">
          <TambahStok jenis="bahan" daftar={daftar} onTutup={tutupStok} onSelesai={muat} />
        </div>
      )}

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'daftar-bahan' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'daftar-bahan' ? null : 'daftar-bahan'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Boxes size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Daftar bahan
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'daftar-bahan' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Urut kategori lalu nama, A-Z. Klik judul kolom untuk urutan lain, klik lagi untuk membalik arah.
                Barang yang punya beberapa harga ditandai. Klik barisnya untuk melihat stok tiap harga,
                yang paling lama dipakai lebih dulu. Nilai = jumlah sisa tiap lapisan harga aktif dikali harganya,
                dan total di bawah tabel ikut daftar yang sedang tampil.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">
            {cari.trim().length >= 2 || filterKategori
              ? `${daftarSaring.length} dari ${daftar.length} bahan`
              : `${daftar.length} bahan`}
          </span>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="ruas w-full sm:w-72">
            <label className="label" htmlFor="cari-bahan">Cari bahan</label>
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-samar)]"
                aria-hidden
              />
              <input
                id="cari-bahan"
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Ketik 2 huruf untuk mencari"
                aria-label="Cari bahan"
                className="isian isian-ikon"
              />
            </div>
          </div>
          {cari.trim().length === 1 && <p className="bantuan">Satu huruf lagi…</p>}
          {kategori.length > 1 && (
            <div className="segmen" role="group" aria-label="Filter kategori bahan">
              <button type="button" onClick={() => setFilterKategori('')} aria-pressed={filterKategori === ''}>
                Semua kategori
              </button>
              {kategori.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setFilterKategori(k.nama)}
                  aria-pressed={filterKategori === k.nama}
                >
                  {k.nama}
                </button>
              ))}
            </div>
          )}
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat daftar bahan…</p>
          </div>
        ) : daftar.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Boxes size={20} />
            </span>
            <p className="kosong-judul">Belum ada bahan</p>
            <p className="kosong-teks">Isi form di atas lalu tekan Simpan. Daftar ini akan terisi satu per satu.</p>
          </div>
        ) : daftarSaring.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Search size={20} />
            </span>
            <p className="kosong-judul">
              {cari.trim()
                ? `Tidak ada bahan yang cocok dengan “${cari.trim()}”`
                : `Tidak ada bahan di kategori “${filterKategori}”`}
            </p>
            <p className="kosong-teks">Coba kata lain, ganti kategori, atau hapus pencariannya.</p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">
                    <UrutNo onKlik={urutAwal} />
                  </th>
                  <th className="w-40" aria-sort={ariaUrut('kategori')}>
                    <UrutJudul label="Kategori" kunci="kategori" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-36" aria-sort={ariaUrut('kode')}>
                    <UrutJudul label="Kode" kunci="kode" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th aria-sort={ariaUrut('nama')}>
                    <UrutJudul label="Nama Barang" kunci="nama" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-32 text-right" aria-sort={ariaUrut('harga')}>
                    <UrutJudul label="Harga (Rp)" kunci="harga" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-28 text-right" aria-sort={ariaUrut('kuantitas')}>
                    <UrutJudul label="Kuantitas" kunci="kuantitas" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-32 text-right sel-nilai" aria-sort={ariaUrut('nilai')}>
                    <UrutJudul label="Nilai (Rp)" kunci="nilai" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-24" aria-sort={ariaUrut('satuan')}>
                    <UrutJudul label="Satuan" kunci="satuan" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-48" aria-sort={ariaUrut('cara')}>
                    <UrutJudul label="Cara pakai" kunci="cara" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-32 text-right" aria-sort={ariaUrut('isi')}>
                    <UrutJudul label="Isi per satuan" kunci="isi" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-24 text-right aksi-lengket">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {daftarSaring.map((b, i) => {
                  const lapis = lapisanPer.get(b.id) ?? []
                  const ada = lapis.length > 1
                  const buka = ada && bukaLapis.has(b.id)
                  return (
                    <Fragment key={b.id}>
                      <tr
                        className={`${b.id === ubahId ? 'baris-ubah' : ''} ${ada ? 'cursor-pointer' : ''}`}
                        aria-expanded={ada ? buka : undefined}
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button')) return
                          klikBaris(b.id, ada)
                        }}
                      >
                        <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                        <td>{b.kategori}</td>
                        <td className="kode-sel mono">{b.kode}</td>
                        <td>
                          <p className="font-semibold leading-snug">{b.nama}</p>
                          {ada && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                klikBaris(b.id, true)
                              }}
                              disabled={sibuk || bukaStok}
                              title={buka ? 'Tutup daftar harga' : 'Lihat sisa per harga'}
                              aria-label={`Lihat ${lapis.length} harga ${b.nama}`}
                              aria-expanded={buka}
                              className="chip chip-kaca mt-1"
                            >
                              <Layers size={13} />
                              {lapis.length} harga
                              {buka ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          )}
                        </td>
                        <td className="angka text-right">Rp.{angka(b.harga)}</td>
                        <td className={`angka text-right font-semibold ${b.kuantitas <= b.stok_minimum ? 'text-[var(--color-keluar)]' : ''}`}>
                          <p>{angka(b.kuantitas)}</p>
                          {b.kuantitas <= b.stok_minimum && (
                            <p className="text-[0.75rem] font-normal leading-snug text-[var(--color-keluar)]">
                              Stok kurang, minimum {angka(b.stok_minimum)}
                            </p>
                          )}
                        </td>
                        <td className="angka text-right sel-nilai">Rp.{angka(nilaiAsetLapisan(b, lapis))}</td>
                        <td className="text-[0.78rem]">{b.satuan || '—'}</td>
                        <td className="text-[0.78rem]">
                          {b.cara_hitung === 'kemasan'
                            ? `1 ${b.satuan || 'kemasan'} untuk ${angka(b.produk_per_kemasan)} produk${
                                (() => {
                                  const lain = semuaPecahan
                                    .filter((p) => p.bahan_id === b.id)
                                    .map((p) => angka(p.jumlah_bagian))
                                  return lain.length ? ` (juga ${lain.join(', ')})` : ''
                                })()
                              }`
                            : 'Dihitung per produk'}
                        </td>
                        <td className="angka text-right text-[0.78rem]">
                          {b.isi_per_kemasan > 0 ? `${angka(b.isi_per_kemasan)} biji` : '—'}
                        </td>
                        <td className="text-right aksi-lengket">
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => mulaiUbah(b)}
                              disabled={sibuk || bukaStok}
                              title="Ubah bahan ini"
                              aria-label={`Ubah ${b.nama}`}
                              className="tautan-ikon"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void hapus(b)}
                              disabled={sibuk || bukaStok}
                              title="Hapus bahan"
                              aria-label={`Hapus ${b.nama}`}
                              className="tautan-ikon tautan-bahaya"
                            >
                              <Trash2 size={14} />
                            </button>
                          </span>
                        </td>
                      </tr>
                      {/* Satu baris kecil per harga yang masih tersisa, supaya stok lama dan baru
                          tidak terlihat sebagai satu angka campuran. Muncul setelah barisnya diklik. */}
                      {buka &&
                        lapis.map((l) => {
                          const sunting = editLapis?.id === l.id
                          return (
                            <tr key={l.id} className="baris-lapisan">
                              <td />
                              <td />
                              <td />
                              <td className="text-[0.75rem]">
                                <span className="flex items-center gap-1.5">
                                  <CornerDownRight size={13} className="shrink-0" aria-hidden />
                                  Lapisan {tanggalTampil(l.tanggal)} · masuk {angka(l.jumlah_awal)}
                                </span>
                              </td>
                              <td className="angka text-right">
                                {sunting ? (
                                  <RupiahInput
                                    nilai={editLapis.harga}
                                    onNilai={(v) => setEditLapis({ ...editLapis, harga: v })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        void simpanHargaLapisan(l)
                                      } else if (e.key === 'Escape') setEditLapis(null)
                                    }}
                                    aria-label={`Harga lapisan ${tanggalTampil(l.tanggal)}`}
                                    className="isian-ringkas"
                                    autoFocus
                                  />
                                ) : (
                                  `Rp.${angka(l.harga)}`
                                )}
                              </td>
                              <td className="angka text-right">{angka(l.sisa)}</td>
                              <td />
                              <td className="text-[0.75rem]">{b.satuan || '—'}</td>
                              <td />
                              <td />
                              <td className="text-right aksi-lengket">
                                <span className="inline-flex items-center gap-1">
                                  {sunting ? (
                                    <button
                                      type="button"
                                      onClick={() => void simpanHargaLapisan(l)}
                                      disabled={sibuk}
                                      title="Simpan harga lapisan"
                                      aria-label={`Simpan harga lapisan ${tanggalTampil(l.tanggal)}`}
                                      className="tautan-ikon"
                                    >
                                      <Check size={14} />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => mulaiHargaLapisan(l)}
                                      disabled={sibuk || bukaStok}
                                      title="Ubah harga lapisan ini"
                                      aria-label={`Ubah harga lapisan ${tanggalTampil(l.tanggal)}`}
                                      className="tautan-ikon"
                                    >
                                      <Pencil size={13} />
                                    </button>
                                  )}
                                  {sunting && (
                                    <button
                                      type="button"
                                      onClick={() => setEditLapis(null)}
                                      disabled={sibuk}
                                      title="Batal ubah harga lapisan"
                                      aria-label="Batal ubah harga lapisan"
                                      className="tautan-ikon"
                                    >
                                      <X size={14} />
                                    </button>
                                  )}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4} />
                  <td colSpan={2} className="text-right">
                    Total aset bahan
                  </td>
                  <td className="angka text-right sel-nilai">Rp.{angka(totalNilai)}</td>
                  <td colSpan={4} className="aksi-lengket" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
