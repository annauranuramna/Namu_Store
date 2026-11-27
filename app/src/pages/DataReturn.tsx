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
import UrutJudul, { UrutNo } from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'
import { izinMaster, type Peran, type MintaIzin } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'

// Satu baris kiriman = satu produk untuk satu pembeli pada satu hari. Return menempel di
// sini, bukan di hari, jadi "berapa yang balik" selalu nyambung dengan barang yang benar.
type Kiriman = {
  id: string
  tanggal: string
  template_id: string
  template_nama: string
  pembeli: string
  jumlah: number
  balik: number
}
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
type Balikan = { jumlah?: string; tindakan?: Tindakan }
/** Baris komposisi yang siap ditulis ke layar dan ke catat_return. */
type Rencana = {
  bahan_id: string
  nama: string
  satuan: string
  harga: number
  jumlah: number
  teks: string
  tindakan: Tindakan
  urutan: number
}
type Bagian = {
  bahan_id: string
  bahan_nama: string
  bahan_satuan: string
  harga: number
  jumlah: number
  tindakan: Tindakan
  rugi: number
}
type Catatan = {
  id: string
  tanggal: string
  pengiriman_barang_id: string
  template_nama: string
  jumlah: number
  rugi: number
  catatan: string
}
type Pesan = { nada: 'ok' | 'salah'; teks: string }
type Rentang = '7hari' | 'bulan' | 'sendiri'

const TINDAKAN: Record<Tindakan, { label: string; bantuan: string }> = {
  stok: { label: 'Simpan stok', bantuan: 'Bagiannya masih bagus dan masuk lagi ke stok gudang.' },
  buang: { label: 'Buang', bantuan: 'Jadi kerugian dan tercatat di Data Rejeck Bahan.' },
  perbaiki: { label: 'Perbaiki', bantuan: 'Menunggu diperbaiki: jumlahnya dicatat, stok belum bergerak.' },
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
function rugiSatuan(r: Rencana) {
  return uang(r.jumlah * r.harga)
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
  }
}
type IsiForm = ReturnType<typeof formKosong>

export default function DataReturn({
  kirimanAwal,
  kirimanSudahDipakai,
  peran,
}: {
  kirimanAwal: string | null
  kirimanSudahDipakai: () => void
  peran: Peran
}) {
  // Staff tidak menghapus sendiri: permintaan izin dikirim ke master.
  const [minta, setMinta] = useState<MintaIzin | null>(null)
  const [kiriman, setKiriman] = useState<Kiriman[]>([])
  const [isi, setIsi] = useState<Isi[]>([])
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [daftar, setDaftar] = useState<Catatan[]>([])
  const [bagianPerCatatan, setBagianPerCatatan] = useState<Record<string, Bagian[]>>({})
  const [form, setForm] = useState<IsiForm>(formKosong)
  const [balikan, setBalikan] = useState<Record<string, Balikan>>({})
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [rentang, setRentang] = useState<Rentang>('7hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [cariKiriman, setCariKiriman] = useState<string | null>(null)
  const [kandidatKirimanBuka, setKandidatKirimanBuka] = useState(false)
  const [sorotKiriman, setSorotKiriman] = useState(0)

  // Jendela tanggal dihitung ulang tiap render, bukan ditahan dari saat halaman dibuka:
  // aplikasi gudang ditinggal menyala melewati tengah malam, dan "7 hari terakhir" harus ikut
  // bergulir sendiri — kalau tidak, catatan hari baru tidak muncul di daftar dan tidak ikut
  // dihitung di total.
  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [hariIni().slice(0, 8) + '01', hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]

  const muat = useCallback(async () => {
    const [hHari, hBarang, hBahan, hIsi, hBalik, hBagian] = await Promise.all([
      supabase.from('pengiriman').select('id,tanggal').order('tanggal', { ascending: false }),
      supabase
        .from('pengiriman_barang')
        .select('id,pengiriman_id,template_id,template_nama,pembeli,jumlah,urutan')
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
        .select('id,tanggal,pengiriman_barang_id,jumlah,rugi,catatan')
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false }),
      supabase
        .from('return_bagian')
        .select('return_id,bahan_id,bahan_nama,bahan_satuan,harga,jumlah,tindakan,rugi,urutan')
        .order('urutan', { ascending: true }),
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
    if (hBalik.error) {
      setPesan({ nada: 'salah', teks: `Catatan return gagal dimuat: ${pesanGalat(hBalik.error, 'baca')}` })
      return false
    }
    if (hBagian.error) {
      setPesan({ nada: 'salah', teks: `Bagian bahan return gagal dimuat: ${pesanGalat(hBagian.error, 'baca')}` })
      return false
    }

    // Tanggal dipanggil dari kop hari, nama produk dari barisnya: return_barang tidak menyimpan
    // keduanya lagi, jadi tidak ada angka yang bisa beda sendiri.
    const tanggalPerHari = new Map<string, string>()
    for (const k of hHari.data ?? []) {
      const row = k as Record<string, unknown>
      tanggalPerHari.set(String(row.id), String(row.tanggal ?? ''))
    }

    const semuaBarang: Kiriman[] = (hBarang.data ?? []).map((b: Record<string, unknown>) => ({
      id: String(b.id),
      tanggal: tanggalPerHari.get(String(b.pengiriman_id)) ?? '',
      template_id: String(b.template_id ?? ''),
      template_nama: String(b.template_nama ?? ''),
      pembeli: String(b.pembeli ?? ''),
      jumlah: Number(b.jumlah ?? 0),
      balik: 0,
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
    setBagianPerCatatan(perCatatan)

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
      setForm((lama) => ({ ...lama, pengiriman_barang_id: k.id, tanggal: '', jumlah: String(sisa) }))
      setBalikan({})
      setPesan({
        nada: 'ok',
        teks: `Kiriman “${k.template_nama}” ${tanggalTampil(k.tanggal)} terpilih. Komposisi bahannya sudah muncul. Tentukan tindakannya.`,
      })
    }
    kirimanSudahDipakai()
  }, [kirimanAwal, kiriman, kirimanSudahDipakai])

  const petaBahan = useMemo(() => new Map(bahan.map((b) => [b.id, b])), [bahan])
  const pilih = useMemo(
    () => kiriman.find((k) => k.id === form.pengiriman_barang_id),
    [kiriman, form.pengiriman_barang_id],
  )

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
    setBalikan({})
    setPesan(null)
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
        // Kosong/0 pada bahan berkemasan dibaca sekali pakai, bahan satuan tetap nol —
        // angka yang sama dipakai fun.perlu_bahan() di database.
        const kali = (m.jumlah > 0 ? m.jumlah : b?.cara_hitung === 'kemasan' ? 1 : 0) * pengali
        const dasar = perluDari(b, kali, n, m.per_kemasan)
        // Kotak yang dikosongkan menghasilkan NaN. Kalau dibiarkan, barisnya lolos ke layar
        // sebagai "Rp NaN", pilihannya tetap bisa ditekan, tapi bahannya diam-diam tidak ikut
        // tercatat karena NaN > 0 itu false.
        const ditulis = simpan?.jumlah === undefined ? dasar : bulat(numerik(simpan.jumlah))
        const jumlah = Number.isFinite(ditulis) ? ditulis : 0
        hasil.push({
          bahan_id: m.bahan_id,
          nama: b?.nama ?? 'bahan terhapus',
          satuan: b?.satuan || 'satuan',
          harga: b?.harga ?? 0,
          jumlah,
          teks: simpan?.jumlah ?? angka(dasar),
          tindakan: simpan?.tindakan ?? 'stok',
          urutan: hasil.length + 1,
        })
      }
    }
    gelar(pilih.template_id, 1, 10)
    return hasil
  }, [pilih, form.jumlah, petaIsi, petaBahan, balikan])

  const dihitung = useMemo(() => komposisi.filter((r) => r.jumlah > 0), [komposisi])
  const rugiPratinjau = uang(dihitung.filter((r) => r.tindakan === 'buang').reduce((a, r) => a + rugiSatuan(r), 0))

  const hasil = useMemo(() => {
    const urutan: Tindakan[] = ['stok', 'buang', 'perbaiki']
    return urutan
      .map((t) => {
        const rows = dihitung.filter((r) => r.tindakan === t)
        return {
          tindakan: t,
          rows,
          nilai: uang(rows.reduce((a, r) => a + rugiSatuan(r), 0)),
        }
      })
      .filter((h) => h.rows.length > 0)
  }, [dihitung])

  // Klik judul kolom mengurutkan ulang; No. mengembalikan urutan awal komposisi template.
  const urutKomposisi = useUrut('urutan')
  const komposisiUrut = useMemo(
    () =>
      urutkan(komposisi, urutKomposisi.urut, {
        urutan: (r) => r.urutan,
        bahan: [(r) => r.nama, (r) => r.urutan],
        jumlah: [(r) => r.jumlah, (r) => r.nama],
        harga: [(r) => r.harga, (r) => r.nama],
        nilai: [(r) => rugiSatuan(r), (r) => r.nama],
        tindakan: [(r) => PERINGKAT_TINDAKAN[r.tindakan], (r) => r.nama],
      }),
    [komposisi, urutKomposisi.urut],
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

  function gantiJumlah(id: string, teks: string) {
    setBalikan((lama) => ({ ...lama, [id]: { ...lama[id], jumlah: teks } }))
  }

  function gantiTindakan(id: string, nilai: Tindakan) {
    setBalikan((lama) => ({ ...lama, [id]: { ...lama[id], tindakan: nilai } }))
  }

  function batal() {
    setForm(formKosong())
    setBalikan({})
    setCariKiriman(null)
    setPesan(null)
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
    if (komposisi.length === 0) {
      return setPesan({
        nada: 'salah',
        teks: `Komposisi “${pilih?.template_nama ?? 'produk ini'}” belum ada di Template barang, jadi bahan returnnya tidak bisa dihitung.`,
      })
    }
    if (dihitung.length === 0) {
      return setPesan({ nada: 'salah', teks: 'Semua jumlah bahan 0. Setidaknya satu bahan harus ikut dicatat.' })
    }

    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('catat_return', {
      p_pengiriman_barang_id: form.pengiriman_barang_id,
      p_jumlah: n,
      p_bagian: dihitung.map((r) => ({ bahan_id: r.bahan_id, jumlah: r.jumlah, tindakan: r.tindakan })),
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
    const berapa = (t: Tindakan) => dihitung.filter((r) => r.tindakan === t).length
    setPesan({
      nada: 'ok',
      teks:
        `Return ${angka(n)} barang tercatat: ${berapa('stok')} bahan masuk stok, ${berapa('buang')} bahan dibuang` +
        (rugiPratinjau > 0 ? ` (rugi Rp ${angka(rugiPratinjau)})` : '') +
        `, ${berapa('perbaiki')} bahan menunggu perbaikan.`,
    })
  }

  async function hapus(r: Catatan) {
    if (sibuk) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'return_barang',
        barisId: r.id,
        aksi: 'hapus',
        ringkas: `return ${r.template_nama} ${tanggalTampil(r.tanggal)}`,
        judul: 'Minta izin menghapus catatan return',
      })
      return
    }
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
          (r) => (bagianPerCatatan[r.id] ?? []).map((b) => b.bahan_nama).join(' · '),
          (r) => r.template_nama,
        ],
        rugi: [(r) => r.rugi, (r) => r.template_nama],
      }),
    [balikTampil, bagianPerCatatan, urutBalik.urut],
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
      {minta && (
        <PanelIzin
          minta={minta}
          onTutup={() => setMinta(null)}
          onTerkirim={(teks) => {
            setMinta(null)
            setPesan({ nada: 'ok', teks })
            void muat()
          }}
        />
      )}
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
                Pilih kiriman dan tulis jumlah barang return. Komposisi produknya muncul sendiri, tinggal ditulis
                tindakannya per bahan: simpan stok, buang, atau perbaiki. Dus dan lakban yang sudah dibuka dianggap
                habis. Catatan return tidak menambah stok bahan packing.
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
          <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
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
              <span className="label">Jumlah Barang terkirim</span>
              <p className="isian angka text-right" aria-label="Jumlah Barang terkirim">
                {pilih ? angka(pilih.jumlah) : '—'}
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

            <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <Boxes size={15} />
                  </span>
                  <div>
                    <h3 className="bagian-judul">Komposisi barang return</h3>
                    <p className="bantuan">
                      Angkanya dihitung dari komposisi produksi produk ini dikali jumlah barang return. Tulis 0 untuk
                      bahan yang tidak usah dicatat.
                    </p>
                  </div>
                </div>
                {komposisi.length > 0 && <span className="chip chip-kaca">{komposisi.length} bahan</span>}
              </div>

              {!pilih ? (
                <p className="bantuan">Pilih kirimannya dulu supaya komposisi bahannya muncul di sini.</p>
              ) : komposisi.length === 0 ? (
                <p className="bantuan">
                  {isi.some((m) => m.template_id === pilih.template_id)
                    ? `Jumlah barang return “${pilih.template_nama}” belum ditulis, jadi komposisinya belum bisa dihitung.`
                    : `Komposisi “${pilih.template_nama}” belum ada di Template barang. Isi komposisinya dulu di menu Produksi, baru return produk ini bisa dicatat per bahan.`}
                </p>
              ) : (
                <div className="tabel-gulir">
                  <table className="tabel">
                    <thead>
                      <tr>
                        <th className="w-10">
                          <UrutNo onKlik={urutKomposisi.urutAwal} />
                        </th>
                        <th aria-sort={urutKomposisi.ariaUrut('bahan')}>
                          <UrutJudul
                            label="Bahan"
                            kunci="bahan"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutKomposisi.ariaUrut('jumlah')}>
                          <UrutJudul
                            label="Jumlah bahan return"
                            kunci="jumlah"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                        <th className="w-28 text-right" aria-sort={urutKomposisi.ariaUrut('harga')}>
                          <UrutJudul
                            label="Harga"
                            kunci="harga"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                        <th className="w-28 text-right" aria-sort={urutKomposisi.ariaUrut('nilai')}>
                          <UrutJudul
                            label="Nilai"
                            kunci="nilai"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                        <th className="w-40" aria-sort={urutKomposisi.ariaUrut('tindakan')}>
                          <UrutJudul
                            label="Tindakan"
                            kunci="tindakan"
                            urut={urutKomposisi.urut}
                            onKlik={urutKomposisi.klikUrut}
                          />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {komposisiUrut.map((r, i) => (
                        <tr key={r.bahan_id} className={r.jumlah > 0 ? undefined : 'baris-ubah'}>
                          <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                          <td>
                            <p className="font-semibold leading-snug">{r.nama}</p>
                            <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                              {petaBahan.get(r.bahan_id)?.kode ?? '—'}
                            </p>
                          </td>
                          <td className="text-right">
                            <input
                              value={r.teks}
                              onChange={(e) => gantiJumlah(r.bahan_id, e.target.value)}
                              inputMode="decimal"
                              placeholder="0"
                              aria-label={`Jumlah ${r.nama} yang di-return`}
                              className="isian angka text-right"
                            />
                          </td>
                          <td className="angka text-right">
                            Rp {angka(r.harga)}
                            <span className="text-[0.7rem] text-[var(--tinta-samar)]"> / {r.satuan}</span>
                          </td>
                          <td className="angka text-right">Rp {angka(rugiSatuan(r))}</td>
                          <td>
                            <select
                              value={r.tindakan}
                              onChange={(e) => gantiTindakan(r.bahan_id, e.target.value as Tindakan)}
                              disabled={r.jumlah <= 0}
                              aria-label={`Tindakan ${r.nama}`}
                              title={TINDAKAN[r.tindakan].bantuan}
                              className="isian"
                            >
                              {(['stok', 'buang', 'perbaiki'] as Tindakan[]).map((t) => (
                                <option key={t} value={t}>
                                  {TINDAKAN[t].label}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="kaca-dalam flex flex-col gap-2.5 px-3 py-3 sm:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <ClipboardList size={15} />
                  </span>
                  <div>
                    <h3 className="bagian-judul">Jumlah Bahan Hasil Return</h3>
                    <p className="bantuan">
                      Isi tiap tindakan dari bahan yang ikut balik. Yang Buang langsung tercatat di Data Rejeck Bahan;
                      yang Perbaiki cuma ditulis sampai selesai diperbaiki.
                    </p>
                  </div>
                </div>
                {dihitung.length > 0 && (
                  <span className="chip chip-kaca">
                    {dihitung.length} bahan · Rp {angka(hasil.reduce((a, h) => a + h.nilai, 0))}
                  </span>
                )}
              </div>

              {hasil.length === 0 ? (
                <p className="bantuan">Belum ada bahan yang dihitung. Semua jumlahnya masih 0.</p>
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

            <div className="flex flex-wrap items-end justify-between gap-2.5 sm:col-span-12">
              <div className="flex flex-wrap items-center gap-2">
                {dihitung.length > 0 && (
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
                {(form.pengiriman_barang_id || Object.keys(balikan).length > 0) && (
                  <button type="button" onClick={batal} className="tombol tombol-batal">
                    <X size={15} />
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  className="tombol tombol-utama"
                  disabled={sibuk || komposisi.length === 0 || dihitung.length === 0}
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
                Yang terbaru ada paling atas. Salah catat tidak bisa diperbaiki langsung: hapus catatannya lalu catat
                ulang dari atas. Stok dan rugi rejecknya ikut kembali seperti semula.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{balikTampil.length} catatan</span>
        </div>

        {!izinMaster(peran) && (
          <p className="bantuan">
            Catatan return yang sudah tersimpan tidak bisa ditulis ulang atau dihapus staff. Kalau ada yang keliru,
            tekan Hapus pada barisnya, tulis alasan koreksinya, lalu tunggu keputusan akun master. Setelah disetujui,
            catat ulang return-nya dari form di atas.
          </p>
        )}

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
                      label="Jumlah bahan hasil return"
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
                        {(bagianPerCatatan[r.id] ?? []).map((b) => (
                          <span
                            key={b.bahan_id}
                            className={`chip ${b.tindakan === 'buang' ? 'chip-selisih' : 'chip-kaca'}`}
                            title={TINDAKAN[b.tindakan].bantuan}
                          >
                            {b.bahan_nama} · {angka(b.jumlah)} {b.bahan_satuan} · {TINDAKAN[b.tindakan].label}
                          </span>
                        ))}
                        {(bagianPerCatatan[r.id] ?? []).length === 0 && (
                          <span className="text-[0.72rem] text-[var(--tinta-lembut)]">tanpa bagian</span>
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
    </div>
  )
}
