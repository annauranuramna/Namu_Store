import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, History, Loader2, PackagePlus, Pencil, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, angkaSaja, numerik, pesanGalat, tanggalTampil, teksAngka } from '../lib/format'
import RupiahInput from '../components/RupiahInput'
import { urutkan, useUrut, type KolomUrut } from '../lib/urut'
import { izinMaster, type MintaIzin, type Peran } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'
import UrutJudul, { UrutNo } from '../components/UrutJudul'
import TambahStok from '../components/TambahStok'

type Barang = {
  id: string
  nama_barang: string
  varian: string
  satuan: string
  catatan: string
  harga_jual: number
  stok_minimum: number
}

type Stok = { stok: number; masuk: number; dikirim: number }

type Masuk = {
  id: string
  tanggal: string
  template_id: string
  template_nama: string
  jumlah: number
  hpp_buah: number
  hpp_total: number
  catatan: string
}

type Baris = Barang & {
  label: string
  stok: number
  hpp: number | null
  tanggal: string
  untung: number | null
}

type Pesan = { nada: 'ok' | 'salah'; teks: string }

type BarisForm = {
  kunci: number
  nama: string
  varian: string
  jumlah: string
  satuan: string
  harga: string
  harga_jual: string
  stok_minimum: string
}

const SATUAN_UMUM = ['pcs', 'pasang', 'set', 'lusin', 'dus', 'kodi']

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function kosongBaris(kunci: number): BarisForm {
  return { kunci, nama: '', varian: '', jumlah: '', satuan: 'pcs', harga: '', harga_jual: '', stok_minimum: '' }
}

// Baris dianggap terisi kalau salah satu isian barangnya diketik. Satuan tidak dihitung karena
// sudah terisi "pcs" sejak baris dibuat.
function barisTerisi(b: BarisForm) {
  return [b.nama, b.varian, b.jumlah, b.harga, b.harga_jual, b.stok_minimum].some((v) => v.trim() !== '')
}

function kosongForm() {
  return { tanggal: hariIni(), ...kosongBaris(0) }
}

function labelBarang(b: Pick<Barang, 'nama_barang' | 'varian'>) {
  return b.nama_barang + (b.varian ? ` (${b.varian})` : '')
}

// Margin dibaca per barang, misalnya "33,3%". Bukan persentase dari total modal.
function persen(untung: number, jual: number) {
  return `${((untung / jual) * 100).toFixed(1).replace('.', ',')}%`
}

function rupiah(n: number) {
  return n < 0 ? `-Rp.${angka(Math.abs(n))}` : `Rp.${angka(n)}`
}

// Harga yang belum ada diurutkan paling awal saat naik, bukan disamakan dengan nol.
const BELUM = -1e15

const KOLOM_BARANG: KolomUrut<Baris> = {
  nama: [(b) => b.nama_barang, (b) => b.varian],
  varian: [(b) => b.varian, (b) => b.nama_barang],
  jumlah: [(b) => b.stok, (b) => b.label],
  satuan: [(b) => b.satuan, (b) => b.label],
  hpp: [(b) => b.hpp ?? BELUM, (b) => b.label],
  jual: [(b) => (b.harga_jual > 0 ? b.harga_jual : BELUM), (b) => b.label],
  untung: [(b) => b.untung ?? BELUM, (b) => b.label],
  tanggal: [(b) => b.tanggal, (b) => b.label],
}

const KOLOM_RIWAYAT: KolomUrut<Masuk & { urutan: number }> = {
  tanggal: [(m) => m.tanggal, (m) => -m.urutan],
  barang: [(m) => m.template_nama, (m) => m.urutan],
  jumlah: [(m) => m.jumlah, (m) => m.urutan],
  hpp: [(m) => m.hpp_buah, (m) => m.urutan],
  total: [(m) => m.hpp_total, (m) => m.urutan],
  catatan: [(m) => m.catatan, (m) => m.urutan],
}

export default function InputBarangJadi({ peran }: { peran: Peran }) {
  const [daftar, setDaftar] = useState<Barang[]>([])
  const [stok, setStok] = useState<Map<string, Stok>>(new Map())
  const [masuk, setMasuk] = useState<Masuk[]>([])
  const [tanggal, setTanggal] = useState(hariIni)
  const [barisForm, setBarisForm] = useState<BarisForm[]>(() => [kosongBaris(1)])
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [minta, setMinta] = useState<MintaIzin | null>(null)
  const [lihatRiwayat, setLihatRiwayat] = useState(false)
  const [bukaStok, setBukaStok] = useState(false)
  const [cariBarang, setCariBarang] = useState('')
  const [saringBarang, setSaringBarang] = useState<'semua' | 'ada' | 'habis'>('semua')
  const inputNama = useRef<HTMLInputElement>(null)
  const kunciBaris = useRef(1)
  const muatTerakhir = useRef(0)
  const urutBarang = useUrut('nama')
  const urutRiwayat = useUrut('tanggal', -1)
  const form = { ...barisForm[0], tanggal }

  function setForm(pembaruan: (lama: typeof form) => typeof form) {
    const baru = pembaruan(form)
    setTanggal(baru.tanggal)
    setBarisForm((lama) => [{ ...lama[0], ...baru, kunci: lama[0].kunci }])
  }

  const muat = useCallback(async () => {
    // Muat awal bisa selesai sesudah muat setelah simpan. Hasil yang sudah usang dibuang
    // supaya tidak menimpa daftar yang baru.
    const ke = ++muatTerakhir.current
    // Respons Supabase dibatasi server. Teruskan sampai halaman kosong, bukan
    // sampai panjangnya < 500, karena batas server bisa lebih kecil dari permintaan.
    type HasilBaca = { data: Record<string, unknown>[] | null; error: { message: string } | null }
    const bacaSemua = async (halaman: (dari: number) => PromiseLike<HasilBaca>): Promise<HasilBaca> => {
      const data: Record<string, unknown>[] = []
      for (;;) {
        const hasil = await halaman(data.length)
        if (hasil.error) return { data: null, error: hasil.error }
        if (!hasil.data?.length) return { data, error: null }
        data.push(...hasil.data)
      }
    }
    const [hTpl, hStok, hMasuk] = await Promise.all([
      bacaSemua((dari) => supabase.from('template')
        .select('id,nama,nama_barang,varian,satuan,catatan,harga_jual,stok_minimum,jenis,dibeli')
        .eq('dibeli', true).eq('jenis', 'jadi')
        .order('nama', { ascending: true }).order('id', { ascending: true }).range(dari, dari + 499)),
      bacaSemua((dari) => supabase.from('v_barang_jadi').select('template_id,stok,masuk,dikirim')
        .eq('jenis', 'jadi').order('template_id', { ascending: true }).range(dari, dari + 499)),
      bacaSemua((dari) => supabase.from('produksi')
        .select('id,tanggal,template_id,template_nama,jumlah,hpp_buah,hpp_total,catatan,sumber')
        .eq('sumber', 'beli')
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false })
        .order('id', { ascending: false }).range(dari, dari + 499)),
    ])
    if (ke !== muatTerakhir.current) return true
    setMemuat(false)
    if (hTpl.error) {
      setPesan({ nada: 'salah', teks: `Daftar barang jadi gagal dimuat: ${pesanGalat(hTpl.error, 'baca')}` })
      return false
    }
    if (hStok.error) {
      setPesan({ nada: 'salah', teks: `Stok barang gagal dimuat: ${pesanGalat(hStok.error, 'baca')}` })
      return false
    }
    if (hMasuk.error) {
      setPesan({ nada: 'salah', teks: `Riwayat harga beli gagal dimuat: ${pesanGalat(hMasuk.error, 'baca')}` })
      return false
    }
    setDaftar(
      (hTpl.data ?? [])
        .filter((t) => t.dibeli === true && String(t.jenis ?? '') === 'jadi')
        .map((t) => ({
          id: String(t.id),
          nama_barang: String(t.nama_barang || t.nama || ''),
          varian: String(t.varian ?? ''),
          satuan: String(t.satuan || 'pcs'),
          catatan: String(t.catatan ?? ''),
          harga_jual: Number(t.harga_jual ?? 0),
          stok_minimum: Number(t.stok_minimum ?? 0),
        })),
    )
    setStok(
      new Map(
        (hStok.data ?? []).map((s) => [
          String(s.template_id),
          { stok: Number(s.stok ?? 0), masuk: Number(s.masuk ?? 0), dikirim: Number(s.dikirim ?? 0) },
        ]),
      ),
    )
    // Tabel produksi menyimpan dua sumber: hasil buatan sendiri dan barang jadi yang dibeli.
    // Halaman ini hanya membaca yang dibeli.
    setMasuk(
      (hMasuk.data ?? [])
        .filter((p) => String(p.sumber ?? 'buat') === 'beli')
        .map((p) => ({
          id: String(p.id),
          tanggal: String(p.tanggal ?? ''),
          template_id: String(p.template_id ?? ''),
          template_nama: String(p.template_nama ?? ''),
          jumlah: Number(p.jumlah ?? 0),
          hpp_buah: Number(p.hpp_buah ?? 0),
          hpp_total: Number(p.hpp_total ?? 0),
          catatan: String(p.catatan ?? ''),
        })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Riwayat sudah urut terbaru, jadi kemunculan pertama adalah pembelian terakhir.
  const beliTerakhir = useMemo(() => {
    const peta = new Map<string, { harga: number; tanggal: string }>()
    for (const m of masuk) {
      if (!peta.has(m.template_id)) peta.set(m.template_id, { harga: m.hpp_buah, tanggal: m.tanggal })
    }
    return peta
  }, [masuk])

  const baris = useMemo<Baris[]>(
    () =>
      daftar.map((b) => {
        const beli = beliTerakhir.get(b.id)
        return {
          ...b,
          label: labelBarang(b),
          stok: stok.get(b.id)?.stok ?? 0,
          hpp: beli ? beli.harga : null,
          tanggal: beli?.tanggal ?? '',
          untung: b.harga_jual > 0 && beli ? b.harga_jual - beli.harga : null,
        }
      }),
    [daftar, stok, beliTerakhir],
  )

  const barisUrut = useMemo(() => urutkan(baris, urutBarang.urut, KOLOM_BARANG), [baris, urutBarang.urut])
  // Kotak cari dan saringan stok hanya menyaring tampilan tabel, bukan angka ringkasan di atas.
  const barisSaring = useMemo(() => {
    const cari = cariBarang.trim().toLowerCase()
    return barisUrut
      .filter((b) => saringBarang === 'semua' || (saringBarang === 'ada' ? b.stok > 0 : b.stok <= 0))
      .filter((b) => !cari || b.label.toLowerCase().includes(cari))
  }, [barisUrut, saringBarang, cariBarang])
  const riwayatUrut = useMemo(
    () => urutkan(masuk.map((m, urutan) => ({ ...m, urutan })), urutRiwayat.urut, KOLOM_RIWAYAT),
    [masuk, urutRiwayat.urut],
  )
  const satuanPer = useMemo(() => new Map(daftar.map((b) => [b.id, b.satuan])), [daftar])

  // Estimasi modal memakai pembelian terakhir, bukan HPP rata-rata untuk pengiriman.
  // Nilai dihitung dari stok yang masih ada; harga kosong bukan berarti rugi.
  const ringkas = useMemo(() => {
    let stokTotal = 0
    let modalTotal = 0
    let jualTotal = 0
    let tanpaJual = 0
    let tanpaModal = 0
    for (const b of baris) {
      stokTotal += b.stok
      if (b.hpp !== null) modalTotal += b.hpp * b.stok
      else if (b.stok > 0) tanpaModal += 1
      if (b.harga_jual > 0) jualTotal += b.harga_jual * b.stok
      else if (b.stok > 0) tanpaJual += 1
    }
    return {
      stokTotal,
      modalTotal,
      jualTotal,
      tanpaJual,
      tanpaModal,
      untungTotal: tanpaJual || tanpaModal ? null : jualTotal - modalTotal,
    }
  }, [baris])

  function ubahBaris(kunci: number, nama: Exclude<keyof BarisForm, 'kunci'>, nilai: string) {
    setBarisForm((lama) => lama.map((baris) => (baris.kunci === kunci ? { ...baris, [nama]: nilai } : baris)))
  }

  function tambahBaris() {
    const kunci = ++kunciBaris.current
    setBarisForm((lama) => [...lama, kosongBaris(kunci)])
  }

  function hapusBaris(kunci: number) {
    setBarisForm((lama) => (lama.length > 1 ? lama.filter((baris) => baris.kunci !== kunci) : lama))
  }

  function resetForm() {
    setBarisForm([kosongBaris(++kunciBaris.current)])
  }

  function ganti(nama: Exclude<keyof BarisForm, 'kunci'>, nilai: string) {
    ubahBaris(form.kunci, nama, nilai)
  }

  function mulaiUbah(b: Baris) {
    setUbahId(b.id)
    setTanggal(hariIni())
    setBarisForm([{
      kunci: ++kunciBaris.current,
      nama: b.nama_barang,
      varian: b.varian,
      jumlah: '',
      satuan: b.satuan,
      harga: b.hpp !== null ? angka(b.hpp) : '',
      harga_jual: angka(b.harga_jual),
      stok_minimum: teksAngka(b.stok_minimum),
    }])
    setPesan(null)
    inputNama.current?.focus()
  }

  function batalUbah() {
    setUbahId(null)
    resetForm()
    setPesan(null)
  }

  function bukaTambahStok() {
    setBukaStok(true)
  }

  function tutupStok() {
    setBukaStok(false)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (ubahId) return simpanUbah(e)
    const salah = (teks: string) => setPesan({ nada: 'salah', teks })
    if (!tanggal) return salah('Tanggal belinya belum diisi.')
    // Baris yang belum diisi sama sekali dilewati, misalnya Tambah baris ditekan lalu berubah
    // pikiran. Baris yang terisi sebagian tetap diperiksa seperti biasa.
    const isi = barisForm
      .map((baris, urutan) => ({ baris, urutan }))
      .filter(({ baris }) => barisTerisi(baris))
    if (!isi.length) {
      return salah('Isi nama barangnya dulu, atau tekan Tambah baris untuk menyiapkan beberapa barang.')
    }
    const siap = isi.map(({ baris, urutan }) => {
      const nama = baris.nama.trim()
      const varian = baris.varian.trim()
      const satuan = baris.satuan.trim().toLowerCase()
      const jumlah = numerik(baris.jumlah)
      const harga = numerik(baris.harga)
      const hargaJual = numerik(baris.harga_jual)
      const stokMinimum = baris.stok_minimum.trim() ? numerik(baris.stok_minimum) : null
      return { urutan, nama, varian, satuan, jumlah, harga, hargaJual, stokMinimum }
    })
    const pernah = new Set<string>()
    for (const baris of siap) {
      const awal = `Baris ${baris.urutan + 1}: `
      if (!baris.nama) return salah(awal + 'nama barangnya belum diisi.')
      if (!baris.satuan) return salah(awal + 'satuan barangnya belum diisi.')
      if (!(baris.jumlah > 0) || !Number.isInteger(baris.jumlah)) {
        return salah(awal + 'jumlah masuk harus bilangan bulat lebih dari nol.')
      }
      if (Number.isNaN(baris.harga) || baris.harga < 0) return salah(awal + 'harga beli harus diisi angka dan tidak minus.')
      if (Number.isNaN(baris.hargaJual) || baris.hargaJual < 0) return salah(awal + 'harga jual harus diisi angka dan tidak minus.')
      if (baris.stokMinimum !== null && (!Number.isFinite(baris.stokMinimum) || baris.stokMinimum < 0)) {
        return salah(awal + 'stok minimum harus angka dan tidak minus.')
      }
      const kunci = labelBarang({ nama_barang: baris.nama, varian: baris.varian }).toLocaleLowerCase('id-ID')
      if (pernah.has(kunci)) return salah(awal + 'barang ini sudah ada di baris lain.')
      pernah.add(kunci)
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc('simpan_barang_beli_banyak', {
      p_tanggal: tanggal,
      p_baris: siap.map((baris) => ({
        nama: baris.nama,
        varian: baris.varian,
        satuan: baris.satuan,
        jumlah: baris.jumlah,
        harga: baris.harga,
        harga_jual: baris.hargaJual,
        stok_minimum: baris.stokMinimum,
      })),
    })
    setSibuk(false)
    if (error) return salah(`Nota gagal disimpan: ${pesanGalat(error)}`)
    resetForm()
    if (!(await muat())) return
    setPesan({ nada: 'ok', teks: `${siap.length} barang dari nota tanggal ${tanggalTampil(tanggal)} sudah masuk stok.` })
  }

  async function simpanUbah(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const salah = (teks: string) => setPesan({ nada: 'salah', teks })
    const nama = form.nama.trim()
    const varian = form.varian.trim()
    const satuan = form.satuan.trim().toLowerCase()
    if (!nama) return salah('Nama barangnya belum diisi.')
    if (!satuan) return salah('Satuan barangnya belum diisi.')
    const label = labelBarang({ nama_barang: nama, varian })
    // Saat mengubah, nama dan varian tidak boleh menimpa barang lain. Saat menambah, nama yang
    // sama justru berarti pembelian ulang untuk barang itu.
    if (ubahId && daftar.some((b) => b.id !== ubahId && labelBarang(b).toLowerCase() === label.toLowerCase())) {
      return salah(`Barang “${label}” sudah ada di daftar.`)
    }
    const adaJumlah = form.jumlah.trim() !== ''
    const jumlah = adaJumlah ? numerik(form.jumlah) : Number.NaN
    const harga = form.harga.trim() ? numerik(form.harga) : Number.NaN
    const jual = form.harga_jual.trim() ? numerik(form.harga_jual) : Number.NaN
    const stokMinimum = form.stok_minimum.trim() ? numerik(form.stok_minimum) : null
    if (!ubahId || adaJumlah) {
      if (!form.tanggal) return salah('Tanggal belinya belum diisi.')
      if (!(jumlah > 0) || !Number.isInteger(jumlah)) return salah('Jumlah masuk harus bilangan bulat lebih dari nol.')
      if (Number.isNaN(harga) || harga < 0) return salah('Harga beli (HPP) harus diisi angka dan tidak minus.')
    }
    if (Number.isNaN(jual) || jual < 0) return salah('Harga jual harus diisi angka dan tidak minus.')
    if (stokMinimum !== null && (!Number.isFinite(stokMinimum) || stokMinimum < 0)) {
      return salah('Stok minimum harus angka dan tidak minus.')
    }

    if (ubahId && !izinMaster(peran)) {
      setMinta({
        tabel: 'template',
        barisId: ubahId,
        aksi: 'ubah',
        usulan: {
          nama: label,
          nama_barang: nama,
          varian,
          satuan,
          harga_jual: jual,
          stok_minimum: stokMinimum,
          ...(adaJumlah
            ? { stok_masuk: { jumlah, harga, tanggal: form.tanggal } }
            : {}),
        },
        ringkas: `barang jadi “${label}”`,
        judul: 'Minta izin mengubah barang jadi',
      })
      return
    }

    setSibuk(true)
    setPesan(null)
    const sebelum = ubahId ? undefined : daftar.find((b) => labelBarang(b).toLowerCase() === label.toLowerCase())
    const { data, error } = await supabase.rpc('simpan_barang_beli', {
      p_nama: nama,
      p_varian: varian,
      p_satuan: satuan,
      p_harga_jual: jual,
      p_jumlah: adaJumlah ? jumlah : null,
      p_harga: adaJumlah ? harga : null,
      p_tanggal: adaJumlah ? form.tanggal : null,
      p_template_id: ubahId,
      p_stok_minimum: stokMinimum,
    })
    setSibuk(false)
    if (error) return salah(`Barang gagal disimpan: ${pesanGalat(error)}`)

    const id = String((data as { id?: string } | null)?.id ?? ubahId ?? sebelum?.id ?? '')
    const stokLama = stok.get(id)?.stok ?? 0
    setUbahId(null)
    setForm((lama) => ({ ...kosongForm(), tanggal: lama.tanggal }))
    if (!(await muat())) return
    setPesan({
      nada: 'ok',
      teks: adaJumlah
        ? `${label}: +${angka(jumlah)} ${satuan} masuk, stok jadi ${angka(stokLama + jumlah)}. ` +
          `HPP Rp.${angka(harga)} per ${satuan} tersimpan.`
        : `“${label}” diperbarui.`,
    })
  }

  const kunciUbah = ubahId !== null
  const jumlahSimpan = barisForm.filter(barisTerisi).length

  return (
    <div className="input-barang-jadi flex flex-col gap-4 sm:gap-5">
      {minta && (
        <PanelIzin
          minta={minta}
          onTutup={() => setMinta(null)}
          onTerkirim={(teks) => {
            setMinta(null)
            batalUbah()
            setPesan({ nada: 'ok', teks })
          }}
        />
      )}
      <section className="kaca flex flex-col gap-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {kunciUbah ? <Pencil size={15} /> : <ShoppingBag size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul">{kunciUbah ? 'Ubah barang jadi' : 'Barang jadi yang dibeli'}</h2>
              <p className="bagian-sub">
                {kunciUbah
                  ? 'Isi jumlah kalau ada pembelian baru. Biarkan kosong kalau hanya mengubah data barang.'
                  : 'Satu nota bisa memuat beberapa barang. Nama dan varian yang sama menambah stok barang itu. Baris yang masih kosong dilewati saat Simpan.'}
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
          <span className="chip chip-kaca">{daftar.length} barang</span>
        </div>

        <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
          <fieldset className="contents" disabled={bukaStok}>
          <label className="ruas sm:col-span-3">
            <span className="label">Tanggal beli</span>
            <input
              type="date"
              value={form.tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              aria-label="Tanggal beli"
              className="isian"
            />
          </label>
          <label className="ruas sm:col-span-5">
            <span className="label">Nama barang</span>
            <input
              ref={inputNama}
              value={form.nama}
              onChange={(e) => ganti('nama', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. Seragam sekolah putih"
              aria-label="Nama barang"
              className="isian"
            />
          </label>
          <label className="ruas sm:col-span-4">
            <span className="label">Varian (boleh kosong)</span>
            <input
              value={form.varian}
              onChange={(e) => ganti('varian', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. ukuran M"
              aria-label="Varian"
              className="isian"
            />
          </label>
          <label className="ruas sm:col-span-3">
            <span className="label">{kunciUbah ? 'Tambah jumlah (boleh kosong)' : 'Jumlah'}</span>
            <input
              value={form.jumlah}
              onChange={(e) => ganti('jumlah', angkaSaja(e.target.value))}
              inputMode="numeric"
              placeholder="Mis. 24"
              aria-label="Jumlah"
              className="isian angka text-right"
            />
          </label>
          <label className="ruas sm:col-span-3">
            <span className="label">Satuan</span>
            <input
              value={form.satuan}
              onChange={(e) => ganti('satuan', e.target.value)}
              list="satuan-barang-beli"
              autoComplete="off"
              spellCheck={false}
              aria-label="Satuan"
              className="isian"
            />
            <datalist id="satuan-barang-beli">
              {SATUAN_UMUM.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label className="ruas sm:col-span-3">
            <span className="label">Stok minimum</span>
            <input
              value={form.stok_minimum}
              onChange={(e) => ganti('stok_minimum', angkaSaja(e.target.value))}
              inputMode="decimal"
              placeholder="0"
              aria-label="Stok minimum barang"
              className="isian angka text-right"
            />
            <p className="bantuan">Kosongkan untuk mempertahankan minimum yang sudah ada.</p>
          </label>
          <label className="ruas sm:col-span-3">
            <span className="label">Harga beli / HPP (Rp)</span>
            <RupiahInput
              nilai={form.harga}
              onNilai={(v) => ganti('harga', v)}
              aria-label="Harga beli per satuan"
            />
          </label>
          <label className="ruas sm:col-span-3">
            <span className="label">Harga jual (Rp)</span>
            <RupiahInput
              nilai={form.harga_jual}
              onNilai={(v) => ganti('harga_jual', v)}
              aria-label="Harga jual per satuan"
            />
          </label>
          {!kunciUbah && barisForm.slice(1).map((baris, urutan) => (
            <fieldset key={baris.kunci} className="grid gap-3.5 border-t border-[var(--garis)] pt-3.5 sm:col-span-12 sm:grid-cols-12">
              <legend className="sr-only">Barang {urutan + 2}</legend>
              <div className="flex items-center justify-between sm:col-span-12">
                <p className="label">Barang {urutan + 2}</p>
                <button
                  type="button"
                  onClick={() => hapusBaris(baris.kunci)}
                  disabled={sibuk}
                  className="tombol tombol-halus"
                  aria-label={`Hapus barang ${urutan + 2}`}
                >
                  <Trash2 size={14} />
                  Hapus
                </button>
              </div>
              <label className="ruas sm:col-span-5">
                <span className="label">Nama barang</span>
                <input
                  value={baris.nama}
                  onChange={(e) => ubahBaris(baris.kunci, 'nama', e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Mis. Dasi sekolah merah"
                  aria-label={`Nama barang ${urutan + 2}`}
                  className="isian"
                />
              </label>
              <label className="ruas sm:col-span-4">
                <span className="label">Varian (boleh kosong)</span>
                <input
                  value={baris.varian}
                  onChange={(e) => ubahBaris(baris.kunci, 'varian', e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Mis. ukuran M"
                  aria-label={`Varian barang ${urutan + 2}`}
                  className="isian"
                />
              </label>
              <label className="ruas sm:col-span-3">
                <span className="label">Jumlah</span>
                <input
                  value={baris.jumlah}
                  onChange={(e) => ubahBaris(baris.kunci, 'jumlah', angkaSaja(e.target.value))}
                  inputMode="numeric"
                  placeholder="Mis. 24"
                  aria-label={`Jumlah barang ${urutan + 2}`}
                  className="isian angka text-right"
                />
              </label>
              <label className="ruas sm:col-span-3">
                <span className="label">Satuan</span>
                <input
                  value={baris.satuan}
                  onChange={(e) => ubahBaris(baris.kunci, 'satuan', e.target.value)}
                  list="satuan-barang-beli"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={`Satuan barang ${urutan + 2}`}
                  className="isian"
                />
              </label>
              <label className="ruas sm:col-span-3">
                <span className="label">Stok minimum</span>
                <input
                  value={baris.stok_minimum}
                  onChange={(e) => ubahBaris(baris.kunci, 'stok_minimum', angkaSaja(e.target.value))}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label={`Stok minimum barang ${urutan + 2}`}
                  className="isian angka text-right"
                />
                <p className="bantuan">Kosongkan untuk mempertahankan minimum yang sudah ada.</p>
              </label>
              <label className="ruas sm:col-span-3">
                <span className="label">Harga beli / HPP (Rp)</span>
                <RupiahInput
                  nilai={baris.harga}
                  onNilai={(v) => ubahBaris(baris.kunci, 'harga', v)}
                  aria-label={`Harga beli barang ${urutan + 2}`}
                />
              </label>
              <label className="ruas sm:col-span-3">
                <span className="label">Harga jual (Rp)</span>
                <RupiahInput
                  nilai={baris.harga_jual}
                  onNilai={(v) => ubahBaris(baris.kunci, 'harga_jual', v)}
                  aria-label={`Harga jual barang ${urutan + 2}`}
                />
              </label>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center justify-end gap-2.5 sm:col-span-12">
            {!kunciUbah && (
              <button type="button" onClick={tambahBaris} disabled={sibuk} className="tombol tombol-halus">
                <Plus size={15} />
                Tambah baris
              </button>
            )}
            {kunciUbah && (
              <button type="button" onClick={batalUbah} disabled={sibuk} className="tombol tombol-halus">
                <X size={15} />
                Batal
              </button>
            )}
            <button type="submit" disabled={sibuk} className="tombol tombol-utama">
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk ? 'Menyimpan…' : jumlahSimpan > 1 ? `Simpan ${jumlahSimpan} barang` : 'Simpan'}
            </button>
          </div>
          </fieldset>
        </form>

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

        {bukaStok && (
          <div id="kotak-tambah-stok">
            <TambahStok
              jenis="jadi"
              daftar={daftar.map((b) => ({
                id: b.id,
                nama: labelBarang(b),
                kode: b.id,
                satuan: b.satuan,
                harga: beliTerakhir.get(b.id)?.harga ?? 0,
                kuantitas: stok.get(b.id)?.stok ?? 0,
              }))}
              onTutup={tutupStok}
              onSelesai={muat}
            />
          </div>
        )}

        {memuat ? (
          <p className="bantuan">Memuat daftar barang jadi…</p>
        ) : daftar.length === 0 ? (
          <p className="bantuan">Belum ada barang jadi yang dibeli. Isi form di atas untuk mulai.</p>
        ) : (
          <>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="kaca-dalam px-3.5 py-3">
                <p className="label">Modal stok</p>
                <p className="angka mt-1 text-lg font-semibold">Rp.{angka(ringkas.modalTotal)}</p>
                <p className="bantuan mt-0.5">
                  {ringkas.tanpaModal > 0
                    ? `${ringkas.tanpaModal} barang berstok belum punya harga beli`
                    : 'stok × harga beli terakhir'}
                </p>
              </div>
              <div className="kaca-dalam px-3.5 py-3">
                <p className="label">Nilai jual stok</p>
                <p className="angka mt-1 text-lg font-semibold">Rp.{angka(ringkas.jualTotal)}</p>
                <p className="bantuan mt-0.5">
                  {ringkas.tanpaJual > 0 ? `${ringkas.tanpaJual} barang belum diisi harga jual` : 'stok × harga jual'}
                </p>
              </div>
              <div className="kaca-dalam px-3.5 py-3">
                <p className="label">Perkiraan untung</p>
                <p
                  className={`angka mt-1 text-lg font-semibold ${
                    ringkas.untungTotal === null
                      ? 'text-[var(--tinta-lembut)]'
                      : ringkas.untungTotal < 0
                        ? 'text-[var(--color-keluar)]'
                        : 'text-[var(--color-masuk)]'
                  }`}
                >
                  {ringkas.untungTotal === null ? 'Belum lengkap' : rupiah(ringkas.untungTotal)}
                </p>
                <p className="bantuan mt-0.5">
                  {ringkas.untungTotal === null
                    ? 'Lengkapi harga barang yang masih berstok'
                    : 'Selisih jual dan modal, belum biaya lain'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2.5">
              <label className="ruas w-64 max-w-full">
                <span className="label">Cari barang</span>
                <div className="relative">
                  <Search
                    size={15}
                    aria-hidden
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-samar)]"
                  />
                  <input
                    value={cariBarang}
                    onChange={(e) => setCariBarang(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Nama atau varian"
                    aria-label="Cari barang jadi yang dibeli"
                    className="isian isian-ikon"
                  />
                </div>
              </label>
              <div className="segmen" role="group" aria-label="Filter stok barang jadi">
                <button type="button" onClick={() => setSaringBarang('semua')} aria-pressed={saringBarang === 'semua'}>
                  Semua
                </button>
                <button type="button" onClick={() => setSaringBarang('ada')} aria-pressed={saringBarang === 'ada'}>
                  Ada stok
                </button>
                <button type="button" onClick={() => setSaringBarang('habis')} aria-pressed={saringBarang === 'habis'}>
                  Stok habis
                </button>
              </div>
            </div>

            {barisSaring.length === 0 && (
              <p className="bantuan">Tidak ada barang yang cocok dengan pencarian atau saringan ini.</p>
            )}

            <div className="tabel-gulir">
              <table className="tabel tabel-barang-beli">
                <thead>
                  <tr>
                    <th className="w-12"><UrutNo onKlik={urutBarang.urutAwal} /></th>
                    {(
                      [
                        ['nama', 'Nama barang', 'min-w-44'],
                        ['varian', 'Varian', 'min-w-24'],
                        ['jumlah', 'Jumlah', 'w-24 text-right'],
                        ['satuan', 'Satuan', 'w-24'],
                        ['hpp', 'HPP', 'w-32 text-right'],
                        ['jual', 'Harga jual', 'w-32 text-right'],
                        ['untung', 'Untung', 'w-32 text-right'],
                        ['tanggal', 'Tanggal', 'w-32'],
                      ] as const
                    ).map(([kunci, label, kelas]) => (
                      <th key={kunci} className={kelas} aria-sort={urutBarang.ariaUrut(kunci)}>
                        <UrutJudul label={label} kunci={kunci} urut={urutBarang.urut} onKlik={urutBarang.klikUrut} />
                      </th>
                    ))}
                    <th className="w-24 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {barisSaring.map((b, i) => (
                    <tr key={b.id} className={ubahId === b.id ? 'baris-ubah' : undefined}>
                      <td className="angka text-[0.75rem] text-[var(--tinta-samar)]">{i + 1}</td>
                      <td className="font-semibold leading-snug">
                        {b.nama_barang}
                        {b.catatan && (
                          <span className="block text-[0.75rem] font-normal text-[var(--tinta-samar)]">{b.catatan}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{b.varian || <span className="text-[0.75rem] text-[var(--tinta-samar)]">tanpa varian</span>}</td>
                      <td className={`angka text-right font-semibold ${b.stok <= b.stok_minimum ? 'text-[var(--color-keluar)]' : ''}`}>
                        <p>{angka(b.stok)}</p>
                        {b.stok <= b.stok_minimum && (
                          <p className="text-[0.75rem] font-normal leading-snug text-[var(--color-keluar)]">
                            Stok kurang, minimum {angka(b.stok_minimum)}
                          </p>
                        )}
                      </td>
                      <td>{b.satuan}</td>
                      <td className="angka whitespace-nowrap text-right">
                        {b.hpp !== null ? rupiah(b.hpp) : <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum ada</span>}
                      </td>
                      <td className="angka whitespace-nowrap text-right">
                        {b.harga_jual > 0 ? (
                          rupiah(b.harga_jual)
                        ) : (
                          <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum diisi</span>
                        )}
                      </td>
                      <td className={`angka whitespace-nowrap text-right ${b.untung !== null && b.untung < 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                        {b.untung !== null ? (
                          <>
                            <p>{rupiah(b.untung)}</p>
                            <p
                              className={`text-[0.75rem] font-normal ${
                                b.untung < 0 ? 'text-[var(--color-keluar)]' : 'text-[var(--tinta-samar)]'
                              }`}
                            >
                              margin {persen(b.untung, b.harga_jual)}
                            </p>
                          </>
                        ) : (
                          <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum dihitung</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{b.tanggal ? tanggalTampil(b.tanggal) : '-'}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => mulaiUbah(b)}
                          className="tombol tombol-halus"
                          aria-label={`Ubah ${b.label}`}
                        >
                          <Pencil size={14} />
                          Ubah
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Total stok{ringkas.tanpaModal || ringkas.tanpaJual ? ' (harga belum lengkap)' : ''}</td>
                    <td className="angka text-right">{angka(ringkas.stokTotal)}</td>
                    <td colSpan={6} className="angka whitespace-nowrap text-right">
                      modal Rp.{angka(ringkas.modalTotal)}, jual Rp.{angka(ringkas.jualTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="bantuan">
                  Jumlah adalah stok tersisa. HPP dan tanggal diambil dari pembelian terakhir.
                </p>
                <button
                  type="button"
                  onClick={() => setLihatRiwayat((v) => !v)}
                  aria-expanded={lihatRiwayat}
                  aria-controls="riwayat-barang-beli"
                  className="tombol tombol-halus"
                >
                  <History size={15} />
                  {lihatRiwayat ? 'Tutup riwayat' : `Lihat riwayat (${masuk.length})`}
                </button>
              </div>

              {lihatRiwayat && (
                <div id="riwayat-barang-beli" className="tabel-gulir">
                  {masuk.length === 0 ? (
                    <p className="bantuan">Belum ada pembelian.</p>
                  ) : (
                    <table className="tabel tabel-riwayat-beli">
                      <thead>
                        <tr>
                          <th className="w-12"><UrutNo onKlik={urutRiwayat.urutAwal} /></th>
                          {(
                            [
                              ['tanggal', 'Tanggal', 'w-32'],
                              ['barang', 'Barang', 'min-w-44'],
                              ['jumlah', 'Jumlah', 'w-28 text-right'],
                              ['hpp', 'HPP', 'w-32 text-right'],
                              ['total', 'Total', 'w-32 text-right'],
                              ['catatan', 'Catatan', ''],
                            ] as const
                          ).map(([kunci, label, kelas]) => (
                            <th key={kunci} className={kelas} aria-sort={urutRiwayat.ariaUrut(kunci)}>
                              <UrutJudul label={label} kunci={kunci} urut={urutRiwayat.urut} onKlik={urutRiwayat.klikUrut} />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {riwayatUrut.map((m, i) => (
                          <tr key={m.id}>
                            <td className="angka text-[0.75rem] text-[var(--tinta-samar)]">{i + 1}</td>
                            <td className="whitespace-nowrap">{tanggalTampil(m.tanggal)}</td>
                            <td className="font-semibold leading-snug">{m.template_nama}</td>
                            <td className="angka whitespace-nowrap text-right">
                              {angka(m.jumlah)} {satuanPer.get(m.template_id) ?? ''}
                            </td>
                            <td className="angka whitespace-nowrap text-right">{rupiah(m.hpp_buah)}</td>
                            <td className="angka whitespace-nowrap text-right">{rupiah(m.hpp_total)}</td>
                            <td className="text-[var(--tinta-samar)]">{m.catatan || 'Tanpa catatan'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
