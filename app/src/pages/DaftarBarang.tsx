import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowDownToLine,
  BookOpen,
  Boxes,
  CheckCircle2,
  CircleAlert,
  Cloud,
  CloudOff,
  ImagePlus,
  Loader2,
  Lock,
  PackagePlus,
  PackageSearch,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  Wallet,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { DEMO } from '../lib/mode'
import { angka } from '../lib/format'
import { FOTO_MAKS, kodeFolder, siapkanFoto, ukuranByte, urlFoto } from '../lib/foto'
import type { FotoSiap, StatusDrive } from '../lib/foto'

type Baris = {
  barang_id: string
  kode_sku: string
  nama: string
  satuan: string
  jenis: string
  jumlah: number
  stok_min: number
  aktif: boolean
  di_bawah_min: boolean
}

type Pesan = { nada: 'ok' | 'salah'; teks: string }
type Kategori = { id: string; nama: string }
type Jenis = 'barang' | 'jasa'
type Ubah = { id: string; kode: string }
type HapusTarget = { b: Baris; mutasi: number }

type Isian = {
  kategori_id: string
  kode_sku: string
  nama: string
  jenis: Jenis
  satuan: string
  satuan_beli: string
  harga_jual: string
  harga_beli: string
  minimum_beli: string
  stok_min: string
  stok_awal: string
  akun_persediaan: string
  akun_beban_pokok_penjualan: string
  akun_retur_penjualan: string
  akun_retur_pembelian: string
}

const KOSONG: Isian = {
  kategori_id: '',
  kode_sku: '',
  nama: '',
  jenis: 'barang',
  satuan: 'pcs',
  satuan_beli: '',
  harga_jual: '',
  harga_beli: '',
  minimum_beli: '1',
  stok_min: '',
  stok_awal: '',
  akun_persediaan: '',
  akun_beban_pokok_penjualan: '',
  akun_retur_penjualan: '',
  akun_retur_pembelian: '',
}

function isianAngka(nilai: unknown, cadangan = '') {
  if (nilai === null || nilai === undefined || nilai === '') return cadangan
  const n = Number(nilai)
  return Number.isFinite(n) ? String(n) : cadangan
}

function isianTeks(nilai: unknown) {
  return typeof nilai === 'string' ? nilai : ''
}

export default function DaftarBarang({
  admin,
  uid,
  onBukaGudang,
}: {
  admin: boolean
  uid: string
  onBukaGudang: () => void
}) {
  const [baris, setBaris] = useState<Baris[]>([])
  const [kategori, setKategori] = useState<Kategori[]>([])
  const [cari, setCari] = useState('')
  const [buka, setBuka] = useState(false)
  const [form, setForm] = useState(KOSONG)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [sibuk, setSibuk] = useState(false)
  const [memuat, setMemuat] = useState(true)
  const [foto, setFoto] = useState<FotoSiap[]>([])
  const [kodeBerfoto, setKodeBerfoto] = useState<Set<string>>(new Set())
  const [sibukFoto, setSibukFoto] = useState(false)
  const [pesanFoto, setPesanFoto] = useState('')
  const [galatFotoLama, setGalatFotoLama] = useState('')
  const [fotoLamaSiap, setFotoLamaSiap] = useState(true)
  const [memuatFotoLama, setMemuatFotoLama] = useState(false)
  const [cobaLagiFoto, setCobaLagiFoto] = useState(0)
  const [drive, setDrive] = useState<StatusDrive | null>(null)
  const [cekDrive, setCekDrive] = useState(false)
  const [ubah, setUbah] = useState<Ubah | null>(null)
  const [memuatUbah, setMemuatUbah] = useState('')
  const [adaMutasi, setAdaMutasi] = useState(false)
  const [hapusTarget, setHapusTarget] = useState<HapusTarget | null>(null)
  const [memeriksaHapus, setMemeriksaHapus] = useState('')
  const [sibukHapus, setSibukHapus] = useState(false)
  const [mengaktifkan, setMengaktifkan] = useState('')
  const [gudang, setGudang] = useState<{ id: string; kode: string; nama: string }[]>([])
  const [gudangPilih, setGudangPilih] = useState('')
  const [rak, setRak] = useState<{ id: string; kode: string; label: string }[]>([])
  const [rakPilih, setRakPilih] = useState('')
  const berkasFoto = useRef<HTMLInputElement>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    const { data, error } = await supabase
      .from('v_stok_barang')
      .select('barang_id,kode_sku,nama,satuan,jenis,jumlah,stok_min,aktif,di_bawah_min')
      .order('nama')
      .range(0, 1999)
    setMemuat(false)
    if (error) return setPesan({ nada: 'salah', teks: error.message })
    setBaris(
      (data ?? []).map((b) => ({
        ...b,
        jumlah: Number(b.jumlah),
        stok_min: Number(b.stok_min),
      })),
    )
  }, [])

  const muatKategori = useCallback(async () => {
    const { data, error } = await supabase
      .from('kategori')
      .select('id,nama')
      .eq('aktif', true)
      .order('nama')
    if (error) return setPesan({ nada: 'salah', teks: `Kategori gagal dimuat: ${error.message}` })
    setKategori(data ?? [])
  }, [])

  const muatGudang = useCallback(async () => {
    const { data } = await supabase
      .from('gudang')
      .select('id,kode,nama')
      .eq('aktif', true)
      .order('dibuat_pada')
      .order('kode')
    const isi = data ?? []
    setGudang(isi)
    setGudangPilih((lama) => lama || isi[0]?.id || '')
  }, [])

  useEffect(() => {
    if (!gudangPilih) {
      setRak([])
      return
    }
    let batal = false
    supabase
      .from('lokasi')
      .select('id,kode,label')
      .eq('gudang_id', gudangPilih)
      .eq('aktif', true)
      .order('kode')
      .then(({ data }) => {
        if (batal) return
        const isi = data ?? []
        setRak(isi)
        setRakPilih(isi[0]?.id ?? '')
      })
    return () => {
      batal = true
    }
  }, [gudangPilih])

  const muatFoto = useCallback(async () => {
    if (!window.namuFoto) return
    if (DEMO) {
      setDrive(null)
      setCekDrive(false)
      try {
        const daftar = await window.namuFoto.daftar()
        setKodeBerfoto(new Set((daftar ?? []).map((k) => k.toLowerCase())))
      } catch {
        setKodeBerfoto(new Set())
      }
      return
    }
    setCekDrive(true)
    try {
      const [daftar, status] = await Promise.all([window.namuFoto.daftar(), window.namuFoto.status()])
      setKodeBerfoto(new Set(daftar.map((k) => k.toLowerCase())))
      setDrive(status)
    } catch {
      setDrive({
        tersambung: false,
        akar: '',
        foto: '',
        cadangan: '',
        pesan: 'Status Google Drive tidak bisa dibaca.',
      })
    }
    setCekDrive(false)
  }, [])

  useEffect(() => {
    void muat()
    void muatKategori()
    void muatFoto()
  }, [muat, muatKategori, muatFoto])

  useEffect(() => {
    const ulang = () => void muatFoto()
    window.addEventListener('namu-foto-siap', ulang)
    return () => window.removeEventListener('namu-foto-siap', ulang)
  }, [muatFoto])

  useEffect(() => {
    if (!buka) return
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [buka, ubah])

  useEffect(() => {
    if (!ubah) {
      setFotoLamaSiap(true)
      setGalatFotoLama('')
      setMemuatFotoLama(false)
      return
    }
    let hidup = true
    setFoto([])
    setFotoLamaSiap(false)
    setGalatFotoLama('')
    setMemuatFotoLama(true)
    void (async () => {
      try {
        if (!window.namuFoto) {
          if (hidup) setGalatFotoLama('Foto lama hanya bisa diubah lewat aplikasi desktop.')
          return
        }
        const hasil = await window.namuFoto.baca(ubah.kode)
        if (!hidup) return
        if (!hasil.ok) {
          setGalatFotoLama(`Foto lama tidak bisa dibaca. ${hasil.pesan}`)
          return
        }
        setFoto(
          hasil.foto.map((f) => ({
            dataUrl: f.dataUrl,
            nama: `Foto tersimpan ${f.urutan}`,
            asli: f.ukuran,
            hasil: f.ukuran,
            tersimpan: true,
          })),
        )
        setFotoLamaSiap(true)
      } catch {
        if (hidup)
          setGalatFotoLama(
            DEMO ? 'Foto lama tidak bisa dibaca dari perangkat ini.' : 'Foto lama tidak bisa dibaca dari Google Drive.',
          )
      } finally {
        if (hidup) setMemuatFotoLama(false)
      }
    })()
    return () => {
      hidup = false
    }
  }, [ubah, cobaLagiFoto])

  function bukaForm() {
    setBuka(true)
    setUbah(null)
    setAdaMutasi(false)
    setForm(KOSONG)
    void muatGudang()
    setPesan(null)
    setPesanFoto('')
    setGalatFotoLama('')
    setFoto([])
    setFotoLamaSiap(true)
  }

  function tutupForm() {
    setBuka(false)
    setUbah(null)
    setAdaMutasi(false)
    setForm(KOSONG)
    setFoto([])
    setPesanFoto('')
    setGalatFotoLama('')
    setCobaLagiFoto(0)
    if (pesan?.nada === 'salah') setPesan(null)
  }

  async function bukaUbah(b: Baris) {
    if (sibuk || sibukFoto || memuatUbah) return
    setMemuatUbah(b.barang_id)
    setPesan(null)
    setPesanFoto('')
    setGalatFotoLama('')
    setFoto([])
    setFotoLamaSiap(false)
    try {
      const { data, error } = await supabase
        .from('barang')
        .select('id,kode_sku,nama,satuan,satuan_beli,jenis,kategori_id,stok_min')
        .eq('id', b.barang_id)
        .single()
      if (error) throw new Error(error.message)

      const [harga, mutasi] = await Promise.all([
        supabase.from('barang_harga').select('*').eq('barang_id', b.barang_id).maybeSingle(),
        supabase.from('mutasi').select('id', { count: 'exact', head: true }).eq('barang_id', b.barang_id),
      ])
      if (harga.error) throw new Error(`Harga gagal dimuat: ${harga.error.message}`)
      if (mutasi.error) throw new Error(`Riwayat stok gagal diperiksa: ${mutasi.error.message}`)

      const h = (harga.data ?? {}) as Record<string, unknown>
      setForm({
        kategori_id: String(data.kategori_id ?? ''),
        kode_sku: String(data.kode_sku ?? ''),
        nama: String(data.nama ?? ''),
        jenis: data.jenis === 'jasa' ? 'jasa' : 'barang',
        satuan: String(data.satuan ?? 'pcs'),
        satuan_beli: isianTeks(data.satuan_beli),
        harga_jual: isianAngka(h.harga_jual, '0'),
        harga_beli: isianAngka(h.harga_modal, '0'),
        minimum_beli: isianAngka(h.minimum_beli, '1'),
        stok_min: isianAngka(data.stok_min, '0'),
        stok_awal: '',
        akun_persediaan: isianTeks(h.akun_persediaan),
        akun_beban_pokok_penjualan: isianTeks(h.akun_beban_pokok_penjualan),
        akun_retur_penjualan: isianTeks(h.akun_retur_penjualan),
        akun_retur_pembelian: isianTeks(h.akun_retur_pembelian),
      })
      setAdaMutasi((mutasi.count ?? 0) > 0)
      setCobaLagiFoto(0)
      setBuka(true)
      setUbah({ id: b.barang_id, kode: String(data.kode_sku ?? '') })
    } catch (e) {
      setPesan({ nada: 'salah', teks: e instanceof Error ? e.message : 'Barang gagal dimuat.' })
    } finally {
      setMemuatUbah('')
    }
  }

  async function pilihFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const berkas = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!berkas.length || sibukFoto) return
    if (ubah && (memuatFotoLama || !fotoLamaSiap)) {
      return setPesanFoto('Foto lama belum terbaca, jadi foto belum bisa diubah.')
    }

    const sisa = FOTO_MAKS - foto.length
    if (sisa <= 0) return setPesanFoto(`Maksimal ${FOTO_MAKS} foto untuk satu barang.`)

    setSibukFoto(true)
    setPesanFoto('')
    const siap: FotoSiap[] = []
    let galat = ''
    for (const b of berkas.slice(0, sisa)) {
      try {
        siap.push(await siapkanFoto(b))
      } catch (err) {
        galat = err instanceof Error ? err.message : 'Foto gagal diproses.'
      }
    }
    if (berkas.length > sisa) galat = `Hanya ${sisa} foto pertama yang dipakai. Maksimal ${FOTO_MAKS} foto.`
    setFoto((lama) => [...lama, ...siap].slice(0, FOTO_MAKS))
    setPesanFoto(galat)
    setSibukFoto(false)
  }

  function hapusFoto(i: number) {
    setFoto((lama) => lama.filter((_, j) => j !== i))
    setPesanFoto('')
  }

  async function simpan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (sibuk || sibukFoto) return
    setSibuk(true)
    setPesan(null)

    const modeUbah = Boolean(ubah)
    const kode = (ubah ? ubah.kode : form.kode_sku).trim()
    const stokMin = Number(form.stok_min.replace(',', '.') || 0)
    const hargaJual = Number(form.harga_jual.replace(',', '.') || 0)
    const hargaBeli = Number(form.harga_beli.replace(',', '.') || 0)
    const minimumBeli = Number(form.minimum_beli.replace(',', '.') || 1)

    if (!kode) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Kode barang wajib diisi.' })
    }
    if (!Number.isFinite(stokMin) || stokMin < 0) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Batas minimum stok harus berupa angka nol atau lebih.' })
    }
    if (admin && (!Number.isFinite(hargaJual) || hargaJual < 0 || !Number.isFinite(hargaBeli) || hargaBeli < 0)) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Harga jual dan harga beli harus berupa angka nol atau lebih.' })
    }
    if (admin && (!Number.isFinite(minimumBeli) || minimumBeli <= 0)) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Minimum beli harus lebih dari nol.' })
    }
    if (!Number.isFinite(jumlahAwal) || jumlahAwal < 0) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Jumlah stok awal harus berupa angka nol atau lebih.' })
    }
    if (catatAwal && gudang.length === 0) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Belum ada gudang. Buat gudang dulu di menu Gudang & rak.' })
    }
    if (catatAwal && !rakPilih) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: 'Pilih rak untuk stok awal. Rak dibuat di menu Gudang & rak.' })
    }

    let barangId = ubah?.id ?? ''
    let errorBarang: { message: string; code?: string } | null = null

    if (ubah) {
      const perubahan: Record<string, unknown> = {
        nama: form.nama.trim(),
        satuan_beli: form.satuan_beli.trim() || form.satuan.trim() || 'pcs',
        kategori_id: form.kategori_id || null,
        stok_min: stokMin,
      }
      if (!adaMutasi) {
        perubahan.jenis = form.jenis
        perubahan.satuan = form.satuan.trim() || 'pcs'
      }
      const { error } = await supabase.from('barang').update(perubahan).eq('id', ubah.id)
      errorBarang = error
    } else {
      const { data, error } = await supabase
        .from('barang')
        .insert({
          kode_sku: kode,
          nama: form.nama.trim(),
          satuan: form.satuan.trim() || 'pcs',
          satuan_beli: form.satuan_beli.trim() || form.satuan.trim() || 'pcs',
          jenis: form.jenis,
          kategori_id: form.kategori_id || null,
          stok_min: stokMin,
        })
        .select('id')
        .single()
      errorBarang = error
      barangId = data?.id ?? ''
    }

    if (errorBarang || !barangId) {
      setSibuk(false)
      const teks =
        errorBarang?.code === '23505'
          ? 'Kode barang itu sudah dipakai barang lain.'
          : (errorBarang?.message ?? 'Barang gagal disimpan.')
      return setPesan({ nada: 'salah', teks })
    }

    let gagalHarga = ''
    if (admin) {
      const muatanHarga = {
        barang_id: barangId,
        harga_modal: hargaBeli,
        harga_jual: hargaJual,
        minimum_beli: minimumBeli,
        akun_persediaan: form.akun_persediaan.trim(),
        akun_beban_pokok_penjualan: form.akun_beban_pokok_penjualan.trim(),
        akun_retur_penjualan: form.akun_retur_penjualan.trim(),
        akun_retur_pembelian: form.akun_retur_pembelian.trim(),
      }
      const { error: eHarga } = modeUbah
        ? await supabase.from('barang_harga').upsert(muatanHarga, { onConflict: 'barang_id' })
        : await supabase.from('barang_harga').insert(muatanHarga)
      if (eHarga) gagalHarga = eHarga.message
    }

    let gagalAwal = ''
    if (catatAwal) {
      const { error: eAwal } = await supabase.from('mutasi').insert({
        gudang_id: gudangPilih,
        barang_id: barangId,
        jenis: 'masuk',
        jumlah: jumlahAwal,
        dari_lokasi_id: null,
        ke_lokasi_id: rakPilih,
        pembuat_id: uid,
        referensi: 'Stok awal',
        satuan_pakai: form.satuan.trim() || 'pcs',
        rasio_pakai: 1,
      })
      if (eAwal) gagalAwal = eAwal.message
    }

    let gagalFoto = 0
    let galatFoto = ''
    let peringatanFoto = ''
    let tanpaJembatanFoto = false
    let fotoDilewati = ''

    if (modeUbah && !fotoLamaSiap) {
      fotoDilewati = 'foto tidak diubah karena foto lama tidak terbaca'
    } else if (foto.length || modeUbah) {
      if (!window.namuFoto) {
        if (foto.length) tanpaJembatanFoto = true
        if (modeUbah) fotoDilewati = 'foto tidak diubah karena aplikasi dibuka di browser'
      } else {
        for (let i = 0; i < foto.length; i++) {
          try {
            const hasil = await window.namuFoto.simpan(kode, i + 1, foto[i].dataUrl)
            if (!hasil.ok) {
              gagalFoto++
              galatFoto ||= hasil.pesan
            } else if (hasil.peringatan) {
              peringatanFoto ||= hasil.peringatan
            }
          } catch {
            gagalFoto++
          }
        }
        if (!gagalFoto) {
          try {
            const hasil = await window.namuFoto.rapikan(kode, foto.length)
            if (!hasil.ok) galatFoto ||= hasil.pesan
            else if (hasil.peringatan) peringatanFoto ||= hasil.peringatan
          } catch {
            galatFoto ||= 'sisa foto gagal dibersihkan'
          }
        }
      }
    }

    const jumlahFoto = foto.length
    const satuanBarang = form.satuan.trim() || 'pcs'
    const pesanAwal =
      catatAwal && !gagalAwal
        ? ` Stok awal ${angka(jumlahAwal)} ${satuanBarang} masuk ke ${gudangTerpilih?.kode ?? 'gudang'}${
            rakTerpilih ? ` rak ${rakTerpilih.kode}` : ''
          }.`
        : ''
    setSibuk(false)
    setBuka(false)
    setUbah(null)
    setAdaMutasi(false)
    setForm(KOSONG)
    setFoto([])
    setPesanFoto('')
    setGalatFotoLama('')
    setCobaLagiFoto(0)
    void muat()
    void muatFoto()

    if (DEMO) {
      const masalahDemo: string[] = []
      if (gagalHarga) masalahDemo.push(`harga gagal disimpan (${gagalHarga})`)
      if (gagalAwal) masalahDemo.push(`stok awal gagal dicatat (${gagalAwal})`)
      if (gagalFoto) {
        masalahDemo.push(`${gagalFoto} foto gagal disimpan${galatFoto ? ` (${galatFoto})` : ''}`)
      } else if (galatFoto) {
        masalahDemo.push(`foto tersimpan, tapi ${galatFoto}`)
      }
      if (masalahDemo.length) {
        return setPesan({
          nada: 'salah',
          teks: `${modeUbah ? 'Perubahan' : 'Barang'} tersimpan di data demo, tapi ${masalahDemo.join('; ')}.`,
        })
      }
      const catatanFoto = jumlahFoto
        ? ' Foto tersimpan di perangkat demo ini, tidak dikirim ke Google Drive.'
        : ''
      return setPesan({
        nada: 'ok',
        teks: `${modeUbah ? 'Perubahan' : 'Barang'} tersimpan di data demo.${pesanAwal}${catatanFoto}`,
      })
    }

    const masalah: string[] = []
    if (gagalHarga) masalah.push(`harga gagal disimpan (${gagalHarga})`)
    if (gagalAwal) masalah.push(`stok awal gagal dicatat (${gagalAwal})`)
    if (tanpaJembatanFoto) masalah.push('foto tidak tersimpan karena aplikasi dibuka di browser')
    if (fotoDilewati) masalah.push(fotoDilewati)
    if (gagalFoto) masalah.push(`${gagalFoto} foto gagal disimpan${galatFoto ? ` (${galatFoto})` : ''}`)
    else if (galatFoto) masalah.push(`foto tersimpan, tapi ${galatFoto}`)
    if (peringatanFoto) masalah.push(peringatanFoto)
    if (masalah.length) {
      return setPesan({
        nada: 'salah',
        teks: `${modeUbah ? 'Perubahan' : 'Barang'} tersimpan, tapi ${masalah.join('; ')}.`,
      })
    }
    if (modeUbah) {
      return setPesan({
        nada: 'ok',
        teks: jumlahFoto ? `Perubahan tersimpan dengan ${jumlahFoto} foto.` : 'Perubahan barang tersimpan.',
      })
    }
    setPesan({
      nada: 'ok',
      teks: `${jumlahFoto ? `Barang dan ${jumlahFoto} foto tersimpan.` : 'Barang tersimpan.'}${pesanAwal}`,
    })
  }

  async function mintaHapus(b: Baris) {
    if (memeriksaHapus || sibukHapus || memuatUbah) return
    setPesan(null)
    setMemeriksaHapus(b.barang_id)
    try {
      const { count, error } = await supabase
        .from('mutasi')
        .select('id', { count: 'exact', head: true })
        .eq('barang_id', b.barang_id)
      if (error) return setPesan({ nada: 'salah', teks: `Riwayat stok gagal diperiksa: ${error.message}` })
      setHapusTarget({ b, mutasi: count ?? 0 })
    } finally {
      setMemeriksaHapus('')
    }
  }

  async function konfirmasiHapus() {
    if (!hapusTarget || sibukHapus) return
    const { b, mutasi } = hapusTarget
    setSibukHapus(true)
    const masalah: string[] = []

    if (mutasi > 0) {
      const { error } = await supabase.from('barang').update({ aktif: false }).eq('id', b.barang_id)
      if (error) {
        setSibukHapus(false)
        return setPesan({ nada: 'salah', teks: `Barang gagal dinonaktifkan: ${error.message}` })
      }
      setPesan({ nada: 'ok', teks: `“${b.nama}” dinonaktifkan. Riwayat stoknya tetap utuh.` })
    } else {
      const { error } = await supabase.from('barang').delete().eq('id', b.barang_id)
      if (error) {
        setSibukHapus(false)
        if (error.code === '23503') {
          const { error: eNonaktif } = await supabase.from('barang').update({ aktif: false }).eq('id', b.barang_id)
          if (!eNonaktif) {
            setHapusTarget(null)
            setPesan({
              nada: 'salah',
              teks: `“${b.nama}” ternyata sudah punya riwayat stok, jadi dinonaktifkan saja.`,
            })
            void muat()
            return
          }
        }
        return setPesan({ nada: 'salah', teks: `Barang gagal dihapus: ${error.message}` })
      }
      if (window.namuFoto) {
        try {
          const hasil = await window.namuFoto.hapus(b.kode_sku)
          if (!hasil.ok) masalah.push(`folder foto gagal dibersihkan (${hasil.pesan})`)
          else if (hasil.peringatan) masalah.push(hasil.peringatan)
        } catch {
          masalah.push('folder foto gagal dibersihkan')
        }
      }
      setPesan({
        nada: masalah.length ? 'salah' : 'ok',
        teks: masalah.length
          ? `“${b.nama}” dihapus, tapi ${masalah.join('; ')}.`
          : `“${b.nama}” dihapus permanen.`,
      })
    }

    setSibukHapus(false)
    setHapusTarget(null)
    if (ubah?.id === b.barang_id) tutupForm()
    void muat()
    void muatFoto()
  }

  async function aktifkan(b: Baris) {
    if (mengaktifkan || sibukHapus) return
    setPesan(null)
    setMengaktifkan(b.barang_id)
    const { error } = await supabase.from('barang').update({ aktif: true }).eq('id', b.barang_id)
    setMengaktifkan('')
    if (error) return setPesan({ nada: 'salah', teks: `Barang gagal diaktifkan: ${error.message}` })
    setPesan({ nada: 'ok', teks: `“${b.nama}” diaktifkan lagi.` })
    void muat()
  }

  const kata = cari.trim().toLowerCase()
  const tampil = kata
    ? baris.filter((b) => b.nama.toLowerCase().includes(kata) || b.kode_sku.toLowerCase().includes(kata))
    : baris
  const minim = baris.filter((b) => b.di_bawah_min && b.aktif && b.jenis === 'barang').length
  const rakTerpilih = rak.find((r) => r.id === rakPilih)
  const gudangTerpilih = gudang.find((g) => g.id === gudangPilih)
  const jumlahAwal = Number(form.stok_awal.replace(',', '.') || 0)
  const blokAwal = !ubah && form.jenis === 'barang'
  const catatAwal = blokAwal && jumlahAwal > 0

  return (
    <div className="flex flex-col gap-4">
      {drive && !drive.tersambung && (
        <div className="pesan pesan-salah">
          <CloudOff size={16} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {drive.siap === false ? 'Google Drive belum diatur' : 'Google Drive belum tersambung'}
            </p>
            <p className="mt-0.5 opacity-80">
              {drive.siap === false
                ? admin
                  ? 'Foto baru disimpan di perangkat ini saja. Pasang Client ID Google di menu Gudang & rak → Akun Google Drive.'
                  : 'Foto baru disimpan di perangkat ini saja. Minta pemilik toko memasang Client ID Google.'
                : `${drive.pesan} Foto baru disimpan di perangkat sampai Drive tersambung.`}
            </p>
          </div>
          {admin ? (
            <button type="button" onClick={onBukaGudang} className="tautan self-center text-current">
              <Settings2 size={13} /> {drive.siap === false ? 'Atur Drive' : 'Sambungkan'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void muatFoto()}
              disabled={cekDrive}
              className="tautan self-center text-current"
            >
              <RefreshCw size={13} className={cekDrive ? 'animate-spin' : ''} /> Coba lagi
            </button>
          )}
        </div>
      )}

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="kotak-cari md:flex-1">
            <Search size={17} aria-hidden />
            <input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari nama barang atau kode SKU…"
              aria-label="Cari barang"
              className="isian isian-cari"
            />
          </div>
          <div className="ringkas-stok">
            <span className="chip chip-kaca">
              <Boxes size={12} /> {baris.length} barang
            </span>
            <span className={`chip ${minim ? 'chip-selisih' : 'chip-kaca'}`}>
              <AlertTriangle size={12} /> {minim} di bawah minimum
            </span>
          </div>
          <button
            type="button"
            onClick={() => (buka ? tutupForm() : bukaForm())}
            className={`tombol w-full md:w-auto ${buka ? 'tombol-kaca' : 'tombol-utama'}`}
          >
            {buka ? <X size={16} /> : <Plus size={16} />}
            {buka ? 'Tutup' : 'Barang baru'}
          </button>
        </div>
      </section>

      {buka && (
        <form className="kaca halaman-masuk flex flex-col gap-4 p-4 sm:p-5" onSubmit={simpan}>
          <div className="bagian-kepala">
            <div>
              <h2 className="bagian-judul">
                {ubah ? <Pencil size={16} /> : <PackagePlus size={16} />}
                {ubah ? 'Ubah barang' : 'Barang baru'}
              </h2>
              <p className="bagian-sub">
                {ubah
                  ? 'Perbarui data barang. Kode barang terkunci dan riwayat stok tidak berubah.'
                  : 'Semua kolom yang dipakai di daftar barang. Jumlah stok awal boleh langsung diisi di sini.'}
              </p>
            </div>
            <button type="button" onClick={tutupForm} className="tautan-ikon" aria-label="Tutup formulir">
              <X size={16} />
            </button>
          </div>

          <div className="grid gap-4">
            <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <Boxes size={15} />
                </span>
                <div>
                  <h3 className="bagian-judul">Identitas barang</h3>
                  <p className="bagian-sub">Kategori, kode, nama, jenis, dan satuan.</p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-12">
                <label className="ruas sm:col-span-3">
                  <span className="label">Kategori</span>
                  <select
                    value={form.kategori_id}
                    onChange={(e) => setForm({ ...form, kategori_id: e.target.value })}
                    className="isian"
                  >
                    <option value="">— tanpa kategori —</option>
                    {kategori.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ruas sm:col-span-3">
                  <span className="label">
                    Kode barang
                    {ubah && (
                      <span className="ml-1 inline-flex items-center gap-0.5 align-middle text-[0.62rem] font-semibold normal-case tracking-normal text-[var(--tinta-samar)]">
                        <Lock size={10} /> terkunci
                      </span>
                    )}
                  </span>
                  <input
                    required
                    disabled={Boolean(ubah)}
                    title={ubah ? 'Kode barang tidak bisa diubah setelah dibuat.' : undefined}
                    value={form.kode_sku}
                    onChange={(e) => setForm({ ...form, kode_sku: e.target.value })}
                    placeholder="Mis. AK-0003"
                    className="isian mono disabled:cursor-not-allowed disabled:opacity-70"
                  />
                </label>
                <label className="ruas sm:col-span-6">
                  <span className="label">Nama Barang</span>
                  <input
                    required
                    value={form.nama}
                    onChange={(e) => setForm({ ...form, nama: e.target.value })}
                    placeholder="Mis. Alas Kue 15 cm"
                    className="isian"
                  />
                </label>
                <label className="ruas sm:col-span-3">
                  <span className="label">
                    Jenis Barang
                    {ubah && adaMutasi && <Lock size={10} className="ml-1 inline align-[-1px]" />}
                  </span>
                  <select
                    disabled={Boolean(ubah && adaMutasi)}
                    title={ubah && adaMutasi ? 'Jenis dikunci karena barang sudah punya riwayat stok.' : undefined}
                    value={form.jenis}
                    onChange={(e) => setForm({ ...form, jenis: e.target.value as Jenis })}
                    className="isian disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    <option value="barang">Barang (punya stok)</option>
                    <option value="jasa">Jasa (tanpa stok)</option>
                  </select>
                </label>
                <label className="ruas sm:col-span-3">
                  <span className="label">
                    Satuan
                    {ubah && adaMutasi && <Lock size={10} className="ml-1 inline align-[-1px]" />}
                  </span>
                  <input
                    disabled={Boolean(ubah && adaMutasi)}
                    title={ubah && adaMutasi ? 'Satuan dikunci karena barang sudah punya riwayat stok.' : undefined}
                    value={form.satuan}
                    onChange={(e) => setForm({ ...form, satuan: e.target.value })}
                    placeholder="pcs"
                    className="isian disabled:cursor-not-allowed disabled:opacity-70"
                  />
                </label>
                <label className="ruas sm:col-span-3">
                  <span className="label">Satuan Beli</span>
                  <input
                    value={form.satuan_beli}
                    onChange={(e) => setForm({ ...form, satuan_beli: e.target.value })}
                    placeholder={form.satuan.trim() || 'pcs'}
                    className="isian"
                  />
                </label>
                <p className="bantuan self-end pb-2.5 sm:col-span-3">
                  Stok dihitung dalam satuan. Satuan beli kosong berarti sama dengan satuan.
                </p>
                {ubah && adaMutasi && (
                  <p className="bantuan flex items-start gap-1.5 sm:col-span-12">
                    <Lock size={12} className="mt-0.5 shrink-0" />
                    Jenis dan satuan dikunci karena barang ini sudah punya riwayat stok. Nama, kategori, satuan
                    beli, dan batas minimum tetap bisa diubah.
                  </p>
                )}
                {ubah && !adaMutasi && (
                  <p className="bantuan flex items-start gap-1.5 sm:col-span-12">
                    <Pencil size={12} className="mt-0.5 shrink-0" />
                    Barang ini belum punya riwayat stok, jadi jenis dan satuan masih bisa diubah. Kode barang tetap
                    terkunci.
                  </p>
                )}
              </div>
            </div>

            {blokAwal && (
              <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <ArrowDownToLine size={15} />
                  </span>
                  <div>
                    <h3 className="bagian-judul">Stok awal</h3>
                    <p className="bagian-sub">
                      Boleh kosong kalau barangnya belum punya isi. Kalau diisi, jumlahnya dicatat sebagai pergerakan
                      Masuk biasa, jadi tetap kelihatan di riwayat.
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-12">
                  <label className="ruas sm:col-span-3">
                    <span className="label">Jumlah</span>
                    <input
                      value={form.stok_awal}
                      onChange={(e) => setForm({ ...form, stok_awal: e.target.value })}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label="Jumlah stok awal"
                      className="isian angka text-right"
                    />
                  </label>
                  {catatAwal && gudang.length > 0 && (
                    <label className="ruas sm:col-span-4">
                      <span className="label">Gudang</span>
                      <select
                        value={gudangPilih}
                        onChange={(e) => setGudangPilih(e.target.value)}
                        aria-label="Gudang stok awal"
                        className="isian"
                      >
                        {gudang.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.kode} — {g.nama}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {catatAwal && rak.length > 0 && (
                    <label className="ruas sm:col-span-5">
                      <span className="label">Rak</span>
                      <select
                        value={rakPilih}
                        onChange={(e) => setRakPilih(e.target.value)}
                        aria-label="Rak stok awal"
                        className="isian"
                      >
                        {rak.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.kode}
                            {r.label ? ` — ${r.label}` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {catatAwal && rak.length === 0 && (
                    <p className="bantuan self-end pb-2.5 sm:col-span-12">
                      Belum ada rak di gudang ini. Buat raknya lewat menu Gudang &amp; rak, atau kosongkan jumlah stok
                      awal.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
              <div className="bagian-kepala">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <ImagePlus size={15} />
                  </span>
                  <div>
                    <h3 className="bagian-judul">Foto barang</h3>
                    <p className="bagian-sub">
                      Opsional, 1 foto sudah cukup. Maksimal 4 foto.{' '}
                      {ubah ? 'Foto lama bisa dihapus atau ditambah.' : ''}
                    </p>
                  </div>
                </div>
                <span className="chip chip-kaca">
                  {memuatFotoLama
                    ? 'Memuat foto…'
                    : foto.length
                      ? `${foto.length} dari ${FOTO_MAKS} foto`
                      : 'Belum ada foto'}
                </span>
              </div>

              <input ref={berkasFoto} type="file" accept="image/*" multiple hidden onChange={pilihFoto} />

              <p className="bantuan flex items-center gap-1.5">
                {DEMO ? (
                  <>
                    <ImagePlus size={13} />
                    Foto disimpan di perangkat demo ini saja, tidak dikirim ke Google Drive.
                  </>
                ) : (
                  <>
                    {drive?.tersambung ? <Cloud size={13} /> : <CloudOff size={13} />}
                    {form.kode_sku.trim() ? (
                      drive?.tersambung && drive.mode !== 'lokal' ? (
                        <>
                          Tersimpan ke{' '}
                          <span className="mono break-all">
                            Google Drive › Namu Store › foto › {kodeFolder(form.kode_sku)}
                          </span>
                        </>
                      ) : (
                        <>
                          Tersimpan di perangkat:{' '}
                          <span className="mono break-all">foto › {kodeFolder(form.kode_sku)}</span>
                          {drive?.mode === 'lokal' ? ' (mode uji)' : ''}
                        </>
                      )
                    ) : (
                      'Isi kode barang dulu. Nama folder foto memakai kode barang.'
                    )}
                  </>
                )}
              </p>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: FOTO_MAKS }, (_, i) => {
                  const f = foto[i]
                  const kunciFoto = memuatFotoLama || (Boolean(ubah) && !fotoLamaSiap)
                  return (
                    <div
                      key={i}
                      className="relative aspect-square overflow-hidden rounded-[14px] border border-[var(--garis)] bg-white/60"
                    >
                      {f ? (
                        <>
                          <img
                            src={f.dataUrl}
                            alt={`Foto ${i + 1}`}
                            title={f.nama}
                            className="h-full w-full object-cover"
                          />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2.5 pb-2 pt-7 text-white">
                            {f.tersimpan ? (
                              <>
                                <p className="text-[0.64rem] font-semibold leading-tight">
                                  {DEMO ? 'Tersimpan di perangkat demo' : 'Tersimpan di Drive'}
                                </p>
                                <p className="text-[0.6rem] leading-tight text-white/80">
                                  {ukuranByte(f.hasil)} · WebP · 1:1
                                </p>
                              </>
                            ) : DEMO ? (
                              <>
                                <p className="text-[0.64rem] font-semibold leading-tight">Siap disimpan</p>
                                <p className="text-[0.6rem] leading-tight text-white/80">
                                  {ukuranByte(f.asli)} → {ukuranByte(f.hasil)} · lokal
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="text-[0.64rem] font-semibold leading-tight">
                                  {ukuranByte(f.asli)} → {ukuranByte(f.hasil)}
                                </p>
                                <p className="text-[0.6rem] leading-tight text-white/80">
                                  1:1 · WebP
                                  {f.hasil < f.asli
                                    ? ` · ${Math.round((1 - f.hasil / f.asli) * 100)}% lebih kecil`
                                    : ''}
                                </p>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => hapusFoto(i)}
                            disabled={sibukFoto || memuatFotoLama}
                            aria-label={`Hapus foto ${i + 1}`}
                            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-[var(--color-keluar)] disabled:opacity-50"
                          >
                            <X size={12} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => berkasFoto.current?.click()}
                          disabled={sibukFoto || kunciFoto}
                          className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[var(--tinta-samar)] transition hover:bg-white/70 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          {sibukFoto || memuatFotoLama ? (
                            <Loader2 size={18} className="animate-spin text-[var(--color-masuk)]" />
                          ) : !fotoLamaSiap ? (
                            <Lock size={18} />
                          ) : (
                            <ImagePlus size={18} />
                          )}
                          <span className="text-[0.68rem] font-semibold">
                            {i === 0 ? 'Foto utama' : `Foto ${i + 1}`}
                          </span>
                          <span className="text-[0.6rem]">
                            {memuatFotoLama
                              ? 'Memuat…'
                              : !fotoLamaSiap
                                ? 'Terkunci'
                                : sibukFoto
                                  ? 'Memproses…'
                                  : 'Pilih gambar'}
                          </span>
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>

              {galatFotoLama && (
                <div role="alert" className="pesan pesan-salah">
                  <CircleAlert size={15} />
                  <span className="min-w-0 flex-1">{galatFotoLama} Foto tidak akan diubah saat menyimpan.</span>
                  {ubah && (
                    <button
                      type="button"
                      onClick={() => setCobaLagiFoto((n) => n + 1)}
                      disabled={memuatFotoLama}
                      className="tautan self-center text-current"
                    >
                      <RefreshCw size={13} className={memuatFotoLama ? 'animate-spin' : ''} /> Coba lagi
                    </button>
                  )}
                </div>
              )}

              {pesanFoto && (
                <p role="alert" className="pesan pesan-salah">
                  <CircleAlert size={15} /> {pesanFoto}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="bantuan">
                  {DEMO ? (
                    'Foto dipotong persegi 1:1 lalu dikompres jadi WebP, dan disimpan di perangkat demo ini. Tidak ada unggahan ke Google Drive.'
                  ) : (
                    <>
                      Foto otomatis dipotong persegi 1:1 lalu dikompres jadi WebP. Berkas dikirim ke Google Drive
                      dan disinkronkan dari komputer ini.
                      {ubah && fotoLamaSiap
                        ? ' Foto lama baru dihapus dari Drive setelah perubahan disimpan.'
                        : ''}
                    </>
                  )}
                </p>
                {foto.length > 0 && (
                  <span className="chip chip-kaca">
                    Total {ukuranByte(foto.reduce((n, f) => n + f.hasil, 0))}
                  </span>
                )}
              </div>
            </div>

            {admin && (
              <div className="grid gap-4 xl:grid-cols-2">
                <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
                  <div className="flex items-start gap-2.5">
                    <span className="ikon-petak" aria-hidden>
                      <Wallet size={15} />
                    </span>
                    <div>
                      <h3 className="bagian-judul">Harga & stok</h3>
                      <p className="bagian-sub">Hanya admin yang bisa melihat dan mengisi bagian ini.</p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="ruas">
                      <span className="label">Def. harga jual satuan (Rp)</span>
                      <input
                        value={form.harga_jual}
                        onChange={(e) => setForm({ ...form, harga_jual: e.target.value })}
                        inputMode="decimal"
                        placeholder="0"
                        className="isian angka text-right"
                      />
                    </label>
                    <label className="ruas">
                      <span className="label">Harga Beli (Rp)</span>
                      <input
                        value={form.harga_beli}
                        onChange={(e) => setForm({ ...form, harga_beli: e.target.value })}
                        inputMode="decimal"
                        placeholder="0"
                        className="isian angka text-right"
                      />
                    </label>
                    <label className="ruas">
                      <span className="label">Minimum Beli</span>
                      <input
                        value={form.minimum_beli}
                        onChange={(e) => setForm({ ...form, minimum_beli: e.target.value })}
                        inputMode="decimal"
                        placeholder="1"
                        className="isian angka text-right"
                      />
                    </label>
                    <label className="ruas">
                      <span className="label">Batas Minimum Stok</span>
                      <input
                        value={form.stok_min}
                        onChange={(e) => setForm({ ...form, stok_min: e.target.value })}
                        inputMode="decimal"
                        placeholder="0"
                        className="isian angka text-right"
                      />
                    </label>
                  </div>
                  <p className="bantuan mt-auto">
                    Harga untuk satu satuan. Minimum beli dipakai saat membeli dari pemasok.
                  </p>
                </div>

                <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
                  <div className="flex items-start gap-2.5">
                    <span className="ikon-petak" aria-hidden>
                      <BookOpen size={15} />
                    </span>
                    <div>
                      <h3 className="bagian-judul">Akun buku besar</h3>
                      <p className="bagian-sub">Kode akun untuk pencatatan barang ini. Hanya admin.</p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="ruas">
                      <span className="label">Persediaan</span>
                      <input
                        value={form.akun_persediaan}
                        onChange={(e) => setForm({ ...form, akun_persediaan: e.target.value })}
                        placeholder="Mis. 110401"
                        className="isian mono"
                      />
                    </label>
                    <label className="ruas">
                      <span className="label">Beban Pokok Penjualan</span>
                      <input
                        value={form.akun_beban_pokok_penjualan}
                        onChange={(e) => setForm({ ...form, akun_beban_pokok_penjualan: e.target.value })}
                        placeholder="Mis. 5101"
                        className="isian mono"
                      />
                    </label>
                    <label className="ruas">
                      <span className="label">Retur Penjualan</span>
                      <input
                        value={form.akun_retur_penjualan}
                        onChange={(e) => setForm({ ...form, akun_retur_penjualan: e.target.value })}
                        placeholder="Mis. 400003"
                        className="isian mono"
                      />
                    </label>
                    <label className="ruas">
                      <span className="label">Retur Pembelian</span>
                      <input
                        value={form.akun_retur_pembelian}
                        onChange={(e) => setForm({ ...form, akun_retur_pembelian: e.target.value })}
                        placeholder="Mis. 110401"
                        className="isian mono"
                      />
                    </label>
                  </div>
                  <p className="bantuan mt-auto">Kode mengikuti bagan akun toko. Boleh dikosongkan.</p>
                </div>
              </div>
            )}
          </div>

          {pesan && (
            <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
              {pesan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {pesan.teks}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={tutupForm}
              disabled={sibuk || sibukFoto}
              className="tombol tombol-kaca"
            >
              Batal
            </button>
            <button type="submit" disabled={sibuk || sibukFoto} className="tombol tombol-utama w-full sm:w-auto">
              {sibuk || sibukFoto ? (
                <Loader2 size={16} className="animate-spin" />
              ) : ubah ? (
                <Pencil size={16} />
              ) : (
                <CheckCircle2 size={16} />
              )}
              {sibukFoto
                ? 'Memproses foto…'
                : sibuk
                  ? ubah
                    ? 'Menyimpan perubahan…'
                    : 'Menyimpan…'
                  : ubah
                    ? 'Simpan perubahan'
                    : 'Simpan barang'}
            </button>
          </div>
        </form>
      )}

      {pesan && !buka && (
        <p role="status" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
          {pesan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
          {pesan.teks}
        </p>
      )}

      <section className="kaca flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div>
            <h2 className="bagian-judul">
              <Boxes size={16} /> Daftar stok
            </h2>
            <p className="bagian-sub">
              {memuat ? 'Memuat barang…' : `${tampil.length} dari ${baris.length} barang`}
              {kata ? ` · pencarian “${cari.trim()}”` : ''}.
            </p>
          </div>
          {tampil.length > 0 && (
            <p className="bantuan hidden sm:block">
              {admin
                ? 'Klik “Barang baru” untuk menambah. Ubah atau hapus lewat tombol di tiap baris.'
                : 'Klik “Barang baru” untuk menambah. Stok dihitung otomatis.'}
            </p>
          )}
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat daftar barang…</p>
          </div>
        ) : tampil.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">{kata ? <PackageSearch size={20} /> : <PackagePlus size={20} />}</span>
            <p className="kosong-judul">{kata ? 'Tidak ada yang cocok' : 'Belum ada barang'}</p>
            <p className="kosong-teks">
              {kata
                ? 'Coba kata kunci lain, atau periksa ejaan kode SKU.'
                : 'Tambahkan barang pertama, lalu catat stok awalnya lewat menu Input stok.'}
            </p>
            {!kata && (
              <button type="button" onClick={bukaForm} className="tombol tombol-kaca mt-2">
                <Plus size={15} /> Tambah barang pertama
              </button>
            )}
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th className="hidden md:table-cell">Kode</th>
                  <th>Nama</th>
                  <th className="text-right">Stok</th>
                  <th className="hidden text-right md:table-cell">Minimum</th>
                  <th className="text-right">Status</th>
                  {admin && <th className="w-28 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {tampil.map((b, i) => {
                  const minimBaris = b.aktif && b.jenis === 'barang' && b.di_bawah_min
                  const berfoto = kodeBerfoto.has(kodeFolder(b.kode_sku).toLowerCase())
                  const kunciAksi = Boolean(memuatUbah) || Boolean(memeriksaHapus) || sibukHapus || sibuk || sibukFoto
                  return (
                    <tr key={b.barang_id} className={minimBaris ? 'baris-minim' : ''}>
                      <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                      <td className="kode-sel mono hidden md:table-cell">{b.kode_sku}</td>
                      <td>
                        <div className="flex items-center gap-3">
                          <span className={`foto-sel ${berfoto ? '' : 'foto-kosong'}`}>
                            {berfoto ? <img src={urlFoto(b.kode_sku)} alt="" loading="lazy" /> : <ImagePlus size={14} />}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold leading-snug">{b.nama}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[0.68rem] text-[var(--tinta-samar)]">
                              <span className="mono md:hidden">{b.kode_sku}</span>
                              {!b.aktif && <span>Nonaktif</span>}
                              {b.jenis === 'jasa' && <span>Jasa, tanpa stok</span>}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className={`angka text-right ${minimBaris ? 'text-[var(--color-selisih)]' : ''}`}>
                        {b.jenis === 'jasa' ? (
                          <span className="opacity-45">—</span>
                        ) : (
                          <>
                            {angka(b.jumlah)}{' '}
                            <span className="text-[0.7rem] font-semibold text-[var(--tinta-samar)]">{b.satuan}</span>
                          </>
                        )}
                      </td>
                      <td className="angka hidden text-right text-[0.72rem] text-[var(--tinta-samar)] md:table-cell">
                        {angka(b.stok_min)}
                      </td>
                      <td className="text-right">
                        {!b.aktif ? (
                          <span className="chip">Nonaktif</span>
                        ) : b.jenis === 'jasa' ? (
                          <span className="chip chip-pindah">Jasa</span>
                        ) : minimBaris ? (
                          <span className="chip chip-selisih">
                            <AlertTriangle size={10} /> Di bawah min
                          </span>
                        ) : (
                          <span className="text-[0.7rem] text-[var(--tinta-samar)]">Aman</span>
                        )}
                      </td>
                      {admin && (
                        <td className="text-right">
                          <div className="flex justify-end gap-0.5">
                            {!b.aktif && (
                              <button
                                type="button"
                                onClick={() => void aktifkan(b)}
                                disabled={kunciAksi}
                                title="Aktifkan lagi"
                                aria-label={`Aktifkan ${b.nama}`}
                                className="tautan-ikon"
                              >
                                {mengaktifkan === b.barang_id ? (
                                  <Loader2 size={14} className="animate-spin" />
                                ) : (
                                  <RotateCcw size={14} />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void bukaUbah(b)}
                              disabled={kunciAksi}
                              title="Ubah barang"
                              aria-label={`Ubah ${b.nama}`}
                              className="tautan-ikon"
                            >
                              {memuatUbah === b.barang_id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Pencil size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void mintaHapus(b)}
                              disabled={kunciAksi}
                              title="Hapus atau nonaktifkan"
                              aria-label={`Hapus ${b.nama}`}
                              className="tautan-ikon tautan-bahaya"
                            >
                              {memeriksaHapus === b.barang_id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Trash2 size={14} />
                              )}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {hapusTarget &&
        createPortal(
          <div
            className="modal-latar"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !sibukHapus) setHapusTarget(null)
            }}
          >
            <div className="kaca modal-panel" role="dialog" aria-modal="true" aria-labelledby="judul-hapus">
              <div className="bagian-kepala">
                <div className="min-w-0 flex-1">
                  <h2 id="judul-hapus" className="text-lg font-bold tracking-[-0.02em]">
                    {hapusTarget.mutasi > 0 ? 'Nonaktifkan barang?' : 'Hapus permanen?'}
                  </h2>
                  <p className="bagian-sub">
                    {hapusTarget.mutasi > 0
                      ? 'Riwayat stok tetap utuh. Barang tidak bisa dipilih lagi saat input stok.'
                      : 'Barang dan fotonya akan dihapus dan tidak bisa dikembalikan.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !sibukHapus && setHapusTarget(null)}
                  className="tautan-ikon"
                  aria-label="Tutup"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="kaca-dalam mt-3 p-3">
                <p className="text-sm font-semibold">{hapusTarget.b.nama}</p>
                <p className="mono bantuan mt-0.5">{hapusTarget.b.kode_sku}</p>
                <p className="bantuan mt-1.5">
                  {hapusTarget.mutasi > 0
                    ? `${angka(hapusTarget.mutasi)} catatan stok sudah tercatat untuk barang ini.`
                    : 'Belum ada catatan stok, jadi aman dihapus permanen.'}
                </p>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setHapusTarget(null)}
                  disabled={sibukHapus}
                  className="tombol tombol-kaca"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void konfirmasiHapus()}
                  disabled={sibukHapus}
                  className={`tombol ${hapusTarget.mutasi > 0 ? 'tombol-utama' : 'tombol-bahaya'}`}
                >
                  {sibukHapus ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : hapusTarget.mutasi > 0 ? (
                    <Lock size={15} />
                  ) : (
                    <Trash2 size={15} />
                  )}
                  {sibukHapus ? 'Memproses…' : hapusTarget.mutasi > 0 ? 'Nonaktifkan' : 'Hapus permanen'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
