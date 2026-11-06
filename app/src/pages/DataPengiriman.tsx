import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Loader2,
  Package,
  Plus,
  Trash2,
  Truck,
  Undo2,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, numerik, tanggalTampil } from '../lib/format'
import FormatPaket from './FormatPaket'

type Produk = { id: string; nama: string }
type Bekal = { packing_id: string; nama: string; jumlah: number }
type Format = { id: string; nama: string; muat: number; bekal: Bekal[] }
type BarisForm = {
  id: string | null
  template_id: string
  jumlah: string
  pembeli: string
  paket_id: string
  paket: string
}
type Barang = {
  id: string
  template_id: string
  template_nama: string
  jumlah: number
  pembeli: string
  balik: number
  paket_id: string
  jumlah_paket: number
}
/** Isi p_barang yang dikirim ke function database — urutan sama seperti yang dilihat di layar. */
type Muatan = {
  id: string | null
  template_id: string
  jumlah: number
  pembeli: string
  paket_id: string | null
  jumlah_paket: number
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

const BARIS_KOSONG: BarisForm = { id: null, template_id: '', jumlah: '', pembeli: '', paket_id: '', paket: '' }

// Paket minimal: berapa paket paling sedikit yang dibutuhkan supaya muatnya cukup.
function paketPas(jumlah: number, muat: number) {
  if (!(jumlah > 0) || !(muat > 0)) return ''
  return String(Math.ceil(jumlah / muat))
}

// Isi satu paket, dipakai di petunjuk baris supaya operator lihat apa yang keluar sebelum simpan.
function bekalTeks(f: Format) {
  return f.bekal.map((b) => `${angka(b.jumlah)} ${b.nama}`).join(' · ')
}

// Daftar barang sebuah hari diubah jadi baris isian. Dipakai saat membuka tanggal dan saat
// membatalkan perubahan, jadi keduanya selalu menunjukkan isi yang sebenarnya tersimpan.
function jadiBaris(h?: Hari): BarisForm[] {
  if (!h) return [{ ...BARIS_KOSONG }]
  return h.barang.map((b) => ({
    id: b.id,
    template_id: b.template_id,
    jumlah: angka(b.jumlah),
    pembeli: b.pembeli,
    paket_id: b.paket_id,
    paket: b.paket_id ? angka(b.jumlah_paket) : '',
  }))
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
  const tampil = buka && !nilai && (ketik ?? '').trim().length >= 2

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
                aria-label={`Pilih produk ${t.nama}`}
                className={`rounded-[8px] px-2.5 py-1.5 text-left font-semibold leading-snug ${
                  i === sorot ? 'bg-[color-mix(in_oklab,var(--color-masuk)_12%,white)]' : ''
                }`}
              >
                {t.nama}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function DataPengiriman({ bukaReturn }: { bukaReturn: (id: string) => void }) {
  const [tab, setTab] = useState<'paket' | 'kirim'>('paket')
  const [produk, setProduk] = useState<Produk[]>([])
  const [format, setFormat] = useState<Format[]>([])
  const [daftarHari, setDaftarHari] = useState<Hari[]>([])
  const [pilihTanggal, setPilihTanggal] = useState(hariIni)
  const [hariId, setHariId] = useState<string | null>(null)
  const [baris, setBaris] = useState<BarisForm[]>([{ ...BARIS_KOSONG }])
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)

  const muat = useCallback(async () => {
    const [hProduk, hHari, hBarang, hBalik, hFormat, hBagian, hPacking] = await Promise.all([
      supabase.from('template').select('id,nama').order('nama', { ascending: true }),
      supabase.from('pengiriman').select('id,tanggal').order('tanggal', { ascending: false }),
      supabase
        .from('pengiriman_barang')
        .select('id,pengiriman_id,template_id,template_nama,jumlah,pembeli,urutan,paket_id,jumlah_paket')
        .order('urutan', { ascending: true }),
      supabase.from('return_barang').select('pengiriman_barang_id,jumlah'),
      supabase.from('template_packing').select('id,nama,muat').order('nama', { ascending: true }),
      supabase.from('template_packing_bagian').select('paket_id,packing_id,jumlah,urutan'),
      supabase.from('packing').select('id,nama,satuan'),
    ])
    setMemuat(false)
    const gagal = hProduk.error ?? hHari.error ?? hBarang.error ?? hBalik.error ?? hFormat.error ?? hBagian.error
    if (gagal) {
      setPesan({ nada: 'salah', teks: `Data kirim gagal dimuat: ${gagal.message}` })
      return []
    }

    setProduk(
      (hProduk.data ?? []).map((t: Record<string, unknown>) => ({ id: String(t.id), nama: String(t.nama ?? '') })),
    )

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
      (hFormat.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        nama: String(p.nama ?? ''),
        muat: Number(p.muat ?? 0),
        bekal: (bekalPerPaket.get(String(p.id)) ?? []).sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
      })),
    )

    const balikPerBarang = new Map<string, number>()
    for (const r of hBalik.data ?? []) {
      const id = String(r.pengiriman_barang_id)
      balikPerBarang.set(id, (balikPerBarang.get(id) ?? 0) + Number(r.jumlah ?? 0))
    }

    const barangPerHari = new Map<string, Barang[]>()
    for (const b of hBarang.data ?? []) {
      const barang: Barang = {
        id: String(b.id),
        template_id: String(b.template_id ?? ''),
        template_nama: String(b.template_nama ?? ''),
        jumlah: Number(b.jumlah ?? 0),
        pembeli: String(b.pembeli ?? ''),
        balik: balikPerBarang.get(String(b.id)) ?? 0,
        paket_id: b.paket_id ? String(b.paket_id) : '',
        jumlah_paket: Number(b.jumlah_paket ?? 1),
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
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Panel hari selalu menunjukkan isi tanggal yang terpilih. Setelah menyimpan, data baru
  // masuk lewat jalur ini juga, jadi tidak ada angka lama yang tertinggal di form.
  useEffect(() => {
    const h = daftarHari.find((x) => x.tanggal === pilihTanggal)
    setHariId(h ? h.id : null)
    setBaris(jadiBaris(h))
  }, [daftarHari, pilihTanggal])

  const namaProduk = useCallback((id: string) => produk.find((t) => t.id === id)?.nama ?? '', [produk])
  const petaFormat = useMemo(() => new Map(format.map((f) => [f.id, f])), [format])

  const minggu = useMemo(() => [6, 5, 4, 3, 2, 1, 0].map((h) => tanggalKe(h)), [])
  const perTanggal = useMemo(() => new Map(daftarHari.map((h) => [h.tanggal, h])), [daftarHari])
  const totalMinggu = minggu.reduce((a, t) => a + (perTanggal.get(t)?.total ?? 0), 0)
  const balikMinggu = minggu.reduce((a, t) => a + (perTanggal.get(t)?.balik ?? 0), 0)
  const hariAdaKirim = minggu.filter((t) => perTanggal.has(t)).length

  const belumAdaProduk = produk.length === 0
  const terpilih = perTanggal.get(pilihTanggal)
  const ini = hariIni()
  const balikPerBaris = new Map((terpilih?.barang ?? []).map((b) => [b.id, b]))
  const totalPaketHari = (terpilih?.barang ?? []).reduce((a, b) => a + b.jumlah_paket, 0)

  function gantiBaris(i: number, ganti: Partial<BarisForm>) {
    setBaris((lama) => lama.map((b, j) => (j === i ? { ...b, ...ganti } : b)))
  }

  // Jumlah paket ikut naik begitu formatnya atau jumlah buahnya berubah, jadi operator tidak
  // perlu menghitung sendiri. Angka yang sudah ditulis lebih besar dari minimal tidak diturunkan.
  function pasPaket(b: BarisForm): string {
    const f = petaFormat.get(b.paket_id)
    if (!f) return b.paket
    const minimal = paketPas(Math.round(numerik(b.jumlah)), f.muat)
    if (!minimal) return b.paket
    const ditulis = Math.round(numerik(b.paket))
    return Number.isFinite(ditulis) && ditulis >= Number(minimal) ? b.paket : minimal
  }

  function pilihFormat(i: number, paketId: string) {
    setBaris((lama) =>
      lama.map((b, j) => {
        if (j !== i) return b
        const baru = { ...b, paket_id: paketId }
        return { ...baru, paket: pasPaket(baru) }
      }),
    )
  }

  function tulisJumlah(i: number, teks: string) {
    setBaris((lama) =>
      lama.map((b, j) => {
        if (j !== i) return b
        const baru = { ...b, jumlah: teks }
        return { ...baru, paket: pasPaket(baru) }
      }),
    )
  }

  function tambahBaris() {
    setBaris((lama) => [...lama, { ...BARIS_KOSONG }])
  }

  function buangBaris(i: number) {
    setBaris((lama) => (lama.length === 1 ? [{ ...BARIS_KOSONG }] : lama.filter((_, j) => j !== i)))
  }

  function bukaTanggal(t: string) {
    if (!t) return
    setPesan(null)
    setPilihTanggal(t)
  }

  function batal() {
    setBaris(jadiBaris(perTanggal.get(pilihTanggal)))
    setPesan(null)
  }

  // Daftar dikirim apa adanya; yang kosong dibiarkan, yang setengah terisi ditolak dengan
  // menyebutkan barisnya supaya tidak perlu dicari satu-satu.
  function periksa(): { muatan: Muatan[] } | { galat: string } {
    const terisi = baris.filter((b) => b.template_id || b.jumlah.trim() || b.pembeli.trim() || b.paket_id || b.paket.trim())
    if (terisi.length === 0) return { galat: 'Tulis dulu daftar barang yang dikirim.' }
    const muatan: Muatan[] = []
    const kunci = new Set<string>()
    for (let i = 0; i < terisi.length; i++) {
      const b = terisi[i]
      if (!b.template_id) {
        return { galat: `Barang di baris ${i + 1} belum dipilih. Kalau barisnya belum dipakai, tekan buang saja.` }
      }
      const n = Math.round(numerik(b.jumlah))
      if (!Number.isFinite(n) || n <= 0) {
        return { galat: `Tulis dulu berapa buah "${namaProduk(b.template_id)}" di baris ${i + 1} yang dikirim, misalnya 10.` }
      }
      const pembeli = b.pembeli.trim()
      const tanda = `${b.template_id}|${pembeli.toLowerCase()}`
      if (kunci.has(tanda)) {
        return { galat: `Barang "${namaProduk(b.template_id)}" ditulis dua kali dalam satu hari — satukan jumlahnya jadi satu baris.` }
      }
      kunci.add(tanda)

      const f = b.paket_id ? petaFormat.get(b.paket_id) : undefined
      if (b.paket_id && !f) {
        return { galat: `Baris ${i + 1}: format paketnya sudah tidak ada di daftar. Buka tab Format Paket, lalu pilih lagi.` }
      }
      // Baris lama yang belum pernah memakai format paket boleh tetap kosong: stok packing untuk
      // kejadian itu memang tidak pernah dipotong.
      if (!f) {
        if (!b.id) {
          return {
            galat: `Pilih dulu format paket untuk "${namaProduk(b.template_id)}" di baris ${i + 1}. Kalau daftar formatnya masih kosong, buat di tab Format Paket.`,
          }
        }
        muatan.push({ id: b.id, template_id: b.template_id, jumlah: n, pembeli, paket_id: null, jumlah_paket: 1 })
        continue
      }
      const ke = Math.round(numerik(b.paket))
      if (!Number.isFinite(ke) || ke <= 0) {
        return { galat: `Tulis dulu berapa paket "${f.nama}" untuk "${namaProduk(b.template_id)}" di baris ${i + 1}, misalnya 2.` }
      }
      if (ke * f.muat < n) {
        return {
          galat: `Format paket "${f.nama}" muat ${angka(f.muat)} barang. ${angka(n)} barang butuh paling sedikit ${angka(
            Math.ceil(n / f.muat),
          )} paket.`,
        }
      }
      muatan.push({ id: b.id, template_id: b.template_id, jumlah: n, pembeli, paket_id: f.id, jumlah_paket: ke })
    }
    return { muatan }
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const hasil = periksa()
    if ('galat' in hasil) return setPesan({ nada: 'salah', teks: hasil.galat })
    const jumlahBuah = hasil.muatan.reduce((a, b) => a + b.jumlah, 0)
    const totalPaket = hasil.muatan.reduce((a, b) => a + b.jumlah_paket, 0)

    setSibuk(true)
    setPesan(null)
    const { error } = hariId
      ? await supabase.rpc('ubah_pengiriman', { p_id: hariId, p_tanggal: pilihTanggal, p_barang: hasil.muatan })
      : await supabase.rpc('catat_pengiriman', { p_tanggal: pilihTanggal, p_barang: hasil.muatan })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: error.message })
    }
    const daftar = await muat()
    setSibuk(false)
    setPesan({
      nada: 'ok',
      teks: hariId
        ? `Kirim ${tanggalPendek(pilihTanggal)} diperbaiki: ${angka(jumlahBuah)} buah dari ${
            hasil.muatan.length
          } barang (${angka(totalPaket)} paket).`
        : `${angka(jumlahBuah)} buah dari ${hasil.muatan.length} barang (${angka(totalPaket)} paket) tercatat kirim ${tanggalPendek(
            pilihTanggal,
          )}.${daftar.some((x) => x.tanggal === pilihTanggal) ? '' : ' Hari itu belum muncul di kalender tujuh hari.'}`,
    })
  }

  async function hapusHari() {
    if (sibuk || !hariId) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('hapus_pengiriman', { p_id: hariId })
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: error.message })
    }
    await muat()
    setSibuk(false)
    setPesan({ nada: 'ok', teks: `Catatan kirim ${tanggalPendek(pilihTanggal)} dihapus.` })
  }

  const beralih = (
    <div className="segmen" role="group" aria-label="Bagian pengiriman">
      <button type="button" onClick={() => setTab('paket')} aria-pressed={tab === 'paket'}>
        <Package size={15} /> Format Paket
      </button>
      <button type="button" onClick={() => setTab('kirim')} aria-pressed={tab === 'kirim'}>
        <Truck size={15} /> Daftar Kirim
      </button>
    </div>
  )

  // Halaman format paket berdiri sendiri, jadi tidak perlu ikut memuat daftar kirim.
  if (tab === 'paket') {
    return (
      <div className="flex flex-col gap-4 sm:gap-5">
        {beralih}
        <FormatPaket />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {beralih}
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
                tanggal = total buah yang berangkat.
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
                aria-label={`${namaHari(t)} ${tanggalPendek(t)}${h ? `, ${angka(h.total)} buah dikirim` : ', belum ada kirim'}`}
                className={t === ini ? 'kini' : undefined}
              >
                <span className="kal-nama">{namaHari(t)}</span>
                <span className="kal-angka">{Number(t.slice(8, 10))}</span>
                {h ? <span className="kal-jumlah">{angka(h.total)} bh</span> : <span className="kal-kosong">—</span>}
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
                <Truck size={13} /> {angka(totalMinggu)} buah minggu ini
              </span>
              <span className="chip chip-kaca">{hariAdaKirim} hari ada kirim</span>
              {balikMinggu > 0 && <span className="chip chip-selisih">Return {angka(balikMinggu)} buah</span>}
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
              <h2 className="bagian-judul">
                {hariId ? 'Perbaiki daftar kirim' : 'Catat kirim'} {tanggalPendek(pilihTanggal)} (
                {namaHari(pilihTanggal)})
              </h2>
              <p className="bagian-sub">
                Satu hari satu daftar: tulis semua barang yang berangkat, lalu tekan Simpan sekali. Angka inilah yang
                dipakai menghitung sisa stok barang jadi di menu Produksi. Stok bahan tidak tersentuh, sedangkan stok
                bahan packing terpotong sesuai format paket tiap baris.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(hariId || baris.length > 1 || baris.some((b) => b.template_id || b.jumlah || b.pembeli || b.paket_id || b.paket)) && (
              <button type="button" onClick={batal} className="tombol tombol-halus">
                <X size={15} />
                Batal
              </button>
            )}
            {hariId && (
              <button type="button" onClick={() => void hapusHari()} disabled={sibuk} className="tombol tombol-halus">
                <Trash2 size={15} />
                Hapus catatan hari ini
              </button>
            )}
          </div>
        </div>

        {belumAdaProduk ? (
          <p className="bantuan">
            Belum ada template produk di menu Produksi. Buat satu template dulu supaya pengiriman punya produk yang
            bisa dipilih.
          </p>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={simpan}>
            {baris.map((b, i) => {
              const tersimpan = b.id ? balikPerBaris.get(b.id) : undefined
              const f = b.paket_id ? petaFormat.get(b.paket_id) : undefined
              const n = Math.round(numerik(b.jumlah))
              const ke = Math.round(numerik(b.paket))
              const minimal = f && n > 0 ? Math.ceil(n / f.muat) : 0
              return (
                <div key={b.id ?? `baru-${i}`} className="kaca-dalam grid items-end gap-3 px-3 py-3 sm:grid-cols-12">
                  <div className="col-span-12 sm:col-span-5">
                    <CariProduk
                      produk={produk}
                      nilai={b.template_id ? namaProduk(b.template_id) : ''}
                      label={`Produk baris ${i + 1}`}
                      caption="Produk"
                      onPilih={(t) => gantiBaris(i, { template_id: t.id })}
                    />
                  </div>
                  <label className="ruas col-span-5 sm:col-span-2">
                    <span className="label">Jumlah buah</span>
                    <input
                      value={b.jumlah}
                      onChange={(e) => tulisJumlah(i, e.target.value)}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label={`Jumlah buah baris ${i + 1}`}
                      className="isian angka text-right"
                    />
                  </label>
                  <label className="ruas col-span-5 sm:col-span-4">
                    <span className="label">Pembeli</span>
                    <input
                      value={b.pembeli}
                      onChange={(e) => gantiBaris(i, { pembeli: e.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Mis. Bu Rina — Toko Mainan Ceria"
                      aria-label={`Nama pembeli baris ${i + 1}`}
                      className="isian"
                    />
                  </label>
                  <div className="col-span-2 flex items-center justify-end gap-1.5 sm:col-span-1">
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
                      title="Buang baris ini"
                      aria-label={`Buang baris ${i + 1}`}
                      className="tautan-ikon tautan-bahaya"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <label className="ruas col-span-12 sm:col-span-5">
                    <span className="label">Format paket</span>
                    <select
                      value={b.paket_id}
                      onChange={(e) => pilihFormat(i, e.target.value)}
                      disabled={sibuk || format.length === 0}
                      aria-label={`Format paket baris ${i + 1}`}
                      className="isian"
                    >
                      <option value="">
                        {format.length === 0 ? 'Belum ada format paket' : '— Pilih format paket —'}
                      </option>
                      {format.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nama} (muat {angka(x.muat)} bh)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ruas col-span-5 sm:col-span-2">
                    <span className="label">Jumlah paket</span>
                    <input
                      value={b.paket}
                      onChange={(e) => gantiBaris(i, { paket: e.target.value })}
                      inputMode="numeric"
                      placeholder="0"
                      aria-label={`Jumlah paket baris ${i + 1}`}
                      className="isian angka text-right"
                    />
                  </label>
                  <p className="bantuan col-span-12 self-end sm:col-span-5">
                    {!f ? (
                      format.length === 0 ? (
                        'Buat format paketnya dulu di tab Format Paket supaya stok bahan packing ikut terpotong.'
                      ) : b.id ? (
                        'Baris lama tanpa format paket — stok packing kejadian ini memang tidak pernah terpotong.'
                      ) : (
                        'Pilih format paketnya; dus dan lakban yang terpakai ikut terpotong dari stok.'
                      )
                    ) : (
                      <>
                        {f.bekal.length === 0 ? 'Format ini belum diisi bekal' : bekalTeks(f)} per paket
                        {ke > 1 ? ` · ${angka(ke)} paket` : ''}
                        {minimal > ke ? ` — kurang, perlu ${angka(minimal)} paket` : ''}
                      </>
                    )}
                  </p>

                  {tersimpan?.balik ? (
                    <p className="bantuan col-span-12">
                      <span className="chip chip-selisih">Return {angka(tersimpan.balik)} buah</span> dari{' '}
                      {angka(tersimpan.jumlah)} buah {tersimpan.template_nama}
                      {tersimpan.pembeli ? ` — ${tersimpan.pembeli}` : ''}. Jumlahnya baru boleh diubah lagi setelah
                      catatan returnnya dihapus.
                    </p>
                  ) : null}
                </div>
              )
            })}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <button type="button" onClick={tambahBaris} className="tombol tombol-halus">
                <Plus size={15} />
                Tambah Barang Kirim
              </button>
              <button type="submit" className="tombol tombol-utama" disabled={sibuk || memuat}>
                {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {sibuk ? 'Menyimpan…' : hariId ? 'Simpan perubahan' : 'Simpan data kirim'}
              </button>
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
                Isi tanggal {tanggalTampil(pilihTanggal)} apa adanya, termasuk yang sudah di-return. Baris terakhir
                totalnya.
              </p>
            </div>
          </div>
        </div>

        {!terpilih ? (
          <p className="bantuan">Belum ada catatan kirim di {tanggalTampil(pilihTanggal)}.</p>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th>Produk</th>
                  <th className="w-24 text-right">Jumlah terkirim</th>
                  <th className="w-44">Paket dipakai</th>
                  <th className="w-40">Pembeli</th>
                  <th className="w-20 text-right">Return</th>
                </tr>
              </thead>
              <tbody>
                {terpilih.barang.map((b, i) => {
                  const f = petaFormat.get(b.paket_id)
                  return (
                    <tr key={b.id}>
                      <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                      <td>
                        <p className="font-semibold leading-snug">{b.template_nama}</p>
                      </td>
                      <td className="angka text-right font-semibold">{angka(b.jumlah)}</td>
                      <td className="text-[0.8rem]">
                        {f ? `${f.nama} × ${angka(b.jumlah_paket)}` : 'tanpa format paket'}
                      </td>
                      <td className="text-[0.8rem]">{b.pembeli || '—'}</td>
                      <td className={`angka text-right ${b.balik ? 'text-[var(--color-keluar)]' : ''}`}>
                        {b.balik ? angka(b.balik) : '—'}
                      </td>
                    </tr>
                  )
                })}
                <tr>
                  <td />
                  <td className="font-semibold">Total {terpilih.barang.length} barang</td>
                  <td className="angka text-right font-semibold">{angka(terpilih.total)}</td>
                  <td className="angka text-[0.8rem]">{angka(totalPaketHari)} paket</td>
                  <td />
                  <td className="angka text-right font-semibold">{angka(terpilih.balik)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
