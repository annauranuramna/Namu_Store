import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Boxes, Check, CheckCircle2, ChevronDown, ChevronUp, CircleAlert, CornerDownRight, Layers, Loader2, PackagePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, galatHapus, numerik, pesanGalat, tanggalTampil } from '../lib/format'
import TambahStok from '../components/TambahStok'
import PotonganKemasan from '../components/PotonganKemasan'
import SaranSatuan from '../components/SaranSatuan'

type Bahan = {
  id: string
  kategori: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
  cara_hitung: string
  produk_per_kemasan: number
  isi_per_kemasan: number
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

const KOSONG = {
  kategori: '',
  nama: '',
  kode: '',
  harga: '',
  kuantitas: '',
  satuan: '',
  cara_hitung: 'piece',
  produk_per_kemasan: '',
  isi_per_kemasan: '',
}

// Pilihan paling atas di dropdown kategori: bukan nama kategori sungguhan, cuma pemicu form tambah.
const TAMBAH = '+tambah'

export default function InputBahanBarang() {
  const [daftar, setDaftar] = useState<Bahan[]>([])
  const [lapisan, setLapisan] = useState<Lapisan[]>([])
  const [kategori, setKategori] = useState<Kategori[]>([])
  const [semuaPecahan, setSemuaPecahan] = useState<Pecahan[]>([])
  const [pecahanAda, setPecahanAda] = useState(false)
  const [potongan, setPotongan] = useState<string[]>([])
  const [cari, setCari] = useState('')
  // Baris yang sedang memperlihatkan lapisan harganya; semua tertutup saat halaman dibuka.
  const [bukaLapis, setBukaLapis] = useState<Set<string>>(new Set())
  const [form, setForm] = useState(KOSONG)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [bukaTambah, setBukaTambah] = useState(false)
  const [kategoriBaru, setKategoriBaru] = useState('')
  const [bukaKelola, setBukaKelola] = useState(false)
  const [konfirmHapus, setKonfirmHapus] = useState<string | null>(null)
  // Kotak barang datang disembunyikan selama input biasa dipakai; membukanya mengunci form di atas.
  const [bukaStok, setBukaStok] = useState(false)
  // Harga satu lapisan disunting langsung di barisnya: hanya harga lapisan itu yang berubah.
  const [editLapis, setEditLapis] = useState<{ id: string; harga: string } | null>(null)
  const inputNama = useRef<HTMLInputElement>(null)
  const inputKategori = useRef<HTMLInputElement>(null)
  const inputTakaran = useRef<HTMLInputElement>(null)
  const atasForm = useRef<HTMLDivElement>(null)

  const muat = useCallback(async () => {
    const [hasilBahan, hasilKategori, hasilLapisan, hasilPecahan] = await Promise.all([
      supabase
        .from('bahan')
        .select('id,kategori,nama,kode,harga,kuantitas,satuan,cara_hitung,produk_per_kemasan,isi_per_kemasan')
        .order('nama', { ascending: true }),
      supabase.from('kategori_bahan').select('id,nama').order('nama'),
      supabase
        .from('lapisan_bahan')
        .select('id,bahan_id,tanggal,jumlah_awal,sisa,harga,dibuat_pada')
        .gt('sisa', 0)
        .order('tanggal')
        .order('dibuat_pada'),
      supabase.from('bahan_pecahan').select('id,bahan_id,jumlah_bagian'),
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
      (hasilBahan.data ?? []).map((b: Record<string, unknown>) => ({
        id: String(b.id),
        kategori: String(b.kategori ?? ''),
        nama: String(b.nama ?? ''),
        kode: String(b.kode ?? ''),
        harga: Number(b.harga ?? 0),
        kuantitas: Number(b.kuantitas ?? 0),
        satuan: String(b.satuan ?? ''),
        cara_hitung: String(b.cara_hitung ?? 'piece'),
        produk_per_kemasan: Number(b.produk_per_kemasan ?? 0),
        isi_per_kemasan: Number(b.isi_per_kemasan ?? 0),
      })),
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
    const terisi = await muat()
    setKategoriBaru('')
    setBukaTambah(false)
    // Kategori baru ditunda masuk ke form selama daftarnya belum terisi: kotak pilihan hanya
    // punya opsi dari daftar, jadi memilih nama yang belum ada di sana cuma menampilkan kosong.
    if (!terisi) return
    ganti('kategori', namaBaru)
    inputNama.current?.focus()
    setPesan({ nada: 'ok', teks: `Kategori “${namaBaru}” dibuat dan langsung terpilih.` })
  }

  function mulaiUbah(b: Bahan) {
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
      kuantitas: angka(b.kuantitas),
      satuan: b.satuan,
      cara_hitung: b.cara_hitung,
      produk_per_kemasan: b.produk_per_kemasan ? angka(b.produk_per_kemasan) : '',
      isi_per_kemasan: b.isi_per_kemasan ? angka(b.isi_per_kemasan) : '',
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
    setForm((lama) => ({ ...lama, kuantitas: angka(b.kuantitas), harga: angka(b.harga) }))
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
      teks: `Harga lapisan ${tanggalTampil(l.tanggal)} menjadi Rp ${angka(harga)}${gantiInduk ? ' dan harga di baris induk ikut berganti' : ''}.`,
    })
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const kategoriPilih = form.kategori.trim()
    const nama = form.nama.trim()
    const kode = form.kode.trim()
    const harga = form.harga.trim() ? numerik(form.harga) : 0
    const kuantitas = form.kuantitas.trim() ? numerik(form.kuantitas) : 0
    const satuan = form.satuan.trim()
    const cara = form.cara_hitung === 'kemasan' ? 'kemasan' : 'piece'
    const perKemasan =
      cara === 'kemasan' ? (form.produk_per_kemasan.trim() ? numerik(form.produk_per_kemasan) : 0) : 0
    // Takaran biji tidak diketik di form ini (diisi lewat menu Data Rejeck Bahan),
    // tapi ikut dikirim supaya mengoreksi nama/harga bahan tidak menghapus takaran yang sudah ada.
    const isiBiji = form.isi_per_kemasan.trim() ? numerik(form.isi_per_kemasan) : 0

    if (!kategoriPilih) return setPesan({ nada: 'salah', teks: 'Kategori belum dipilih.' })
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama barang belum diisi.' })
    if (!kode) return setPesan({ nada: 'salah', teks: 'Kode barang belum diisi.' })
    if (Number.isNaN(harga) || harga < 0) return setPesan({ nada: 'salah', teks: 'Harga harus angka dan tidak minus.' })
    if (Number.isNaN(kuantitas) || kuantitas < 0) {
      return setPesan({ nada: 'salah', teks: 'Kuantitas harus angka dan tidak minus.' })
    }
    if (Number.isNaN(perKemasan) || perKemasan < 0) {
      return setPesan({ nada: 'salah', teks: 'Isian produk per kemasan harus angka dan tidak minus.' })
    }
    if (cara === 'kemasan' && perKemasan === 0) {
      return setPesan({ nada: 'salah', teks: 'Tulis dulu 1 kemasan bahan ini cukup untuk berapa produk, mis. 150.' })
    }
    const angkaPotongan = potongan.map((p) => (p.trim() ? numerik(p) : Number.NaN))
    for (const [i, n] of angkaPotongan.entries()) {
      if (Number.isNaN(n) || !Number.isInteger(n) || n <= 0) {
        return setPesan({ nada: 'salah', teks: 'Ukuran potongan harus angka bulat lebih dari nol.' })
      }
      if (cara === 'kemasan' && n === perKemasan) {
        return setPesan({ nada: 'salah', teks: 'Ukuran potongan tidak boleh sama dengan ukuran utama.' })
      }
      if (angkaPotongan.indexOf(n) !== i) {
        return setPesan({ nada: 'salah', teks: 'Ada ukuran potongan yang ditulis dua kali.' })
      }
    }

    setSibuk(true)
    setPesan(null)
    const lama = ubahId ? daftar.find((x) => x.id === ubahId) : null
    const nilai: Record<string, unknown> = {
      kategori: kategoriPilih,
      nama,
      kode,
      satuan,
      cara_hitung: cara,
      produk_per_kemasan: perKemasan,
      isi_per_kemasan: isiBiji,
      harga,
      kuantitas,
    }
    const { data, error } = ubahId
      ? await supabase.from('bahan').update(nilai).eq('id', ubahId)
      : await supabase.from('bahan').insert(nilai).select('id')
    if (error) {
      setSibuk(false)
      if (error.code === '23505') {
        setPesan({
          nada: 'salah',
          teks: `Kode “${kode}” sudah dipakai bahan lain. Pakai kode lain atau ubah yang lama.`,
        })
      } else setPesan({ nada: 'salah', teks: `Bahan gagal disimpan: ${pesanGalat(error)}` })
      return
    }
    // Daftar potongan ditulis ulang utuh: hapus yang lama, sisipkan yang sekarang. Tabelnya
    // belum tentu ada kalau migrasinya belum dipasang — form tetap jalan tanpa potongan.
    let galatPecahan: unknown = null
    if (pecahanAda) {
      const idBaris = ubahId ?? String((data as Record<string, unknown>[] | null)?.[0]?.id ?? '')
      if (idBaris) {
        const { error: gagalHapus } = await supabase.from('bahan_pecahan').delete().eq('bahan_id', idBaris)
        if (gagalHapus) {
          galatPecahan = gagalHapus
        } else if (angkaPotongan.length) {
          const { error: gagalTambah } = await supabase
            .from('bahan_pecahan')
            .insert(angkaPotongan.map((jumlah_bagian) => ({ bahan_id: idBaris, jumlah_bagian })))
          if (gagalTambah) galatPecahan = gagalTambah
        }
      }
    }
    // Angka stok yang diketik menggerakkan lapisannya lewat pemicu database. Sesudah itu
    // harga tampil disamakan lagi dengan lapisan yang sedang dipakai.
    const galatLapis = ubahId ? await selaraskanHarga(ubahId, harga, !lama || harga !== lama.harga) : null
    setSibuk(false)
    const kabar = ubahId ? `“${nama}” sudah diperbarui.` : `“${nama}” masuk daftar bahan.`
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
        teks: `${kabar} Daftarnya belum berhasil dimuat ulang — buka menu lain lalu kembali lagi ke Daftar Bahan.`,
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
    setPesan({ nada: 'ok', teks: kabar })
  }

  async function hapus(b: Bahan) {
    if (sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('bahan').delete().eq('id', b.id)
    setSibuk(false)
    if (error)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Bahan “${b.nama}” masih dipakai di komposisi produksi, catatan produksi, catatan rejeck, atau catatan return, jadi tidak bisa dihapus.`,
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

  // Kotak cari baru menyaring setelah 2 huruf; sebelum itu daftar tampil utuh.
  const daftarSaring = useMemo(() => {
    const k = cari.trim().toLowerCase()
    if (k.length < 2) return daftar
    return daftar.filter((b) => b.nama.toLowerCase().includes(k) || b.kode.toLowerCase().includes(k))
  }, [daftar, cari])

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
  async function hapusKategori(k: Kategori) {
    if (sibuk) return
    const dipakai = jumlahPakai.get(k.nama.trim().toLowerCase()) ?? 0
    if (dipakai > 0) {
      setKonfirmHapus(null)
      return setPesan({
        nada: 'salah',
        teks: `Kategori “${k.nama}” masih dipakai ${dipakai} bahan. Pindahkan atau hapus bahannya dulu, baru kategorinya bisa dihapus.`,
      })
    }
    setSibuk(true)
    setPesan(null)
    // Daftar di layar bisa basi; periksa lagi ke database tepat sebelum menghapus.
    const { data: dipakaiDb, error: gagalCek } = await supabase.from('bahan').select('id').eq('kategori', k.nama)
    if (gagalCek) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: `Kategori gagal diperiksa: ${pesanGalat(gagalCek)}` })
    }
    if ((dipakaiDb ?? []).length) {
      setSibuk(false)
      setKonfirmHapus(null)
      return setPesan({ nada: 'salah', teks: `Kategori “${k.nama}” baru saja dipakai bahan, jadi tidak bisa dihapus.` })
    }
    const { error } = await supabase.from('kategori_bahan').delete().eq('id', k.id)
    setSibuk(false)
    setKonfirmHapus(null)
    if (error) return setPesan({ nada: 'salah', teks: `Kategori gagal dihapus: ${pesanGalat(error)}` })
    const sisa = kategori.filter((x) => x.id !== k.id)
    setKategori(sisa)
    if (!sisa.length) setBukaKelola(false)
    if (form.kategori.trim().toLowerCase() === k.nama.trim().toLowerCase()) ganti('kategori', '')
    setPesan({ nada: 'ok', teks: `Kategori “${k.nama}” dihapus. Nama itu sekarang bisa dibuat lagi.` })
  }

  const belumKategori = kategori.length === 0
  const satuanLabel = form.satuan.trim() || 'kemasan'

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div ref={atasForm} className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {ubahId ? <Pencil size={15} /> : <Plus size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul">{ubahId ? 'Ubah bahan' : 'Tambah bahan'}</h2>
              <p className="bagian-sub">
                {ubahId
                  ? 'Perbaiki isinya lalu tekan Simpan perubahan. Tekan Batal kalau salah pilih.'
                  : 'Pilih kategori, isi nama, kode, harga dan kuantitas, tentukan cara pakainya, lalu tekan Simpan.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (bukaStok ? tutupStok() : bukaTambahStok())}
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
                  if (buka) {
                    setBukaTambah(false)
                    setKategoriBaru('')
                  }
                }}
                aria-expanded={bukaKelola}
                className="tautan tautan-netral self-start"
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

          {bukaKelola && (
            <div className="kaca-dalam flex flex-col gap-2 p-3 sm:col-span-12">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="label">Kategori tersimpan</span>
                <span className="bantuan">Kategori yang sudah dipakai bahan tidak bisa dihapus.</span>
              </div>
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
                          onClick={() => setKonfirmHapus(k.id)}
                          disabled={sibuk || dipakai > 0}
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
            <input
              value={form.harga}
              onChange={(e) => ganti('harga', e.target.value)}
              inputMode="decimal"
              placeholder="0"
              aria-label="Harga bahan"
              className="isian angka text-right"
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
              onChange={(e) => ganti('kuantitas', e.target.value)}
              inputMode="decimal"
              placeholder="0"
              aria-label="Kuantitas bahan"
              className="isian angka text-right"
            />
            {ubahId && (
              <p className="bantuan">
                Ini total semua lapisan. Menambah angka mencatat stok baru di harga atas; mengurangi memotong
                stok paling lama dulu.
              </p>
            )}
          </label>

          <SaranSatuan
            nilai={form.satuan}
            pilihan={saranSatuan}
            label="Satuan bahan"
            placeholder="lembar"
            disabled={sibuk}
            onGanti={(v) => ganti('satuan', v)}
          />

          <div className="ruas sm:col-span-4">
            <label className="label" htmlFor="cara-pakai-bahan">Cara pakai</label>
            <select
              id="cara-pakai-bahan"
              value={form.cara_hitung}
              onChange={(e) => pilihCara(e.target.value)}
              aria-label="Cara pakai bahan"
              className="isian"
            >
              <option value="piece">Dihitung per produk</option>
              <option value="kemasan">Dihitung per kemasan</option>
            </select>
            {form.cara_hitung === 'piece' && (
              <p className="bantuan">
                Dipakai per produk, mis. stiker atau baud. Angka kebutuhannya ditulis di menu Produksi saat
                menyusun template, bukan di sini.
              </p>
            )}
          </div>

          {form.cara_hitung === 'kemasan' ? (
            <>
              <div className="ruas sm:col-span-4">
                <label className="label" htmlFor="produk-per-kemasan">1 {satuanLabel} untuk berapa produk</label>
                <input
                  id="produk-per-kemasan"
                  ref={inputTakaran}
                  value={form.produk_per_kemasan}
                  onChange={(e) => ganti('produk_per_kemasan', e.target.value)}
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
              {pecahanAda && (
                <PotonganKemasan
                  daftar={potongan}
                  setDaftar={setPotongan}
                  satuan={satuanLabel}
                  sebutan="produk"
                  disabled={sibuk}
                />
              )}
            </>
          ) : null}

          <div className="flex flex-wrap items-end justify-end gap-2.5 sm:col-span-12">
            {ubahId && (
              <button type="button" onClick={batal} className="tombol tombol-batal">
                <X size={15} />
                Batal
              </button>
            )}
            <button type="submit" className="tombol tombol-utama" disabled={sibuk || belumKategori}>
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk ? 'Menyimpan…' : ubahId ? 'Simpan perubahan' : 'Simpan'}
            </button>
          </div>
          </fieldset>
        </form>

        <p className="bantuan">
          {belumKategori
            ? 'Belum ada kategori. Pilih “+ Tambah kategori” di atas untuk membuat yang pertama.'
            : 'Kategori dipilih dari daftar. Butuh kategori baru? Pilih “+ Tambah kategori” di urutan paling atas.'}
        </p>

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

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Boxes size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Daftar bahan</h2>
              <p className="bagian-sub">
                Urut A-Z. Barang yang punya beberapa harga ditandai. Klik barisnya untuk melihat stok
                tiap harga — yang paling lama dipakai lebih dulu.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">
            {cari.trim().length >= 2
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
            <p className="kosong-judul">Tidak ada bahan yang cocok dengan “{cari.trim()}”</p>
            <p className="kosong-teks">Coba kata lain, atau hapus pencariannya.</p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th className="w-40">Kategori</th>
                  <th className="w-36">Kode</th>
                  <th>Nama Barang</th>
                  <th className="w-32 text-right">Harga (Rp)</th>
                  <th className="w-28 text-right">Kuantitas</th>
                  <th className="w-24">Satuan</th>
                  <th className="w-48">Cara pakai</th>
                  <th className="w-32 text-right">Isi per satuan</th>
                  <th className="w-12 text-right">Ubah</th>
                  <th className="w-12 text-right">Hapus</th>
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
                              <Layers size={12} />
                              {lapis.length} harga
                              {buka ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            </button>
                          )}
                        </td>
                        <td className="angka text-right">{angka(b.harga)}</td>
                        <td className="angka text-right font-semibold">{angka(b.kuantitas)}</td>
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
                        <td className="text-right">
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
                        </td>
                        <td className="text-right">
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
                                  <CornerDownRight size={12} className="shrink-0" aria-hidden />
                                  Lapisan {tanggalTampil(l.tanggal)} · masuk {angka(l.jumlah_awal)}
                                </span>
                              </td>
                              <td className="angka text-right">
                                {sunting ? (
                                  <input
                                    value={editLapis.harga}
                                    onChange={(e) => setEditLapis({ ...editLapis, harga: e.target.value })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        void simpanHargaLapisan(l)
                                      } else if (e.key === 'Escape') setEditLapis(null)
                                    }}
                                    inputMode="decimal"
                                    aria-label={`Harga lapisan ${tanggalTampil(l.tanggal)}`}
                                    className="isian isian-ringkas angka text-right"
                                    autoFocus
                                  />
                                ) : (
                                  angka(l.harga)
                                )}
                              </td>
                              <td className="angka text-right">{angka(l.sisa)}</td>
                              <td className="text-[0.75rem]">{b.satuan || '—'}</td>
                              <td />
                              <td />
                              <td className="text-right">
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
                              </td>
                              <td className="text-right">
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
                              </td>
                            </tr>
                          )
                        })}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
