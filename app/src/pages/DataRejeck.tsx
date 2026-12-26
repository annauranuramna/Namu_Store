import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Loader2,
  PackageX,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { angka, angkaSaja, numerik, pesanGalat, tanggalTampil, teksAngka } from '../lib/format'
import { filterRejeckHistory } from '../lib/rejeck'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'
import { izinMaster, type MintaIzin, type Peran } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'

type Bahan = {
  id: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
  isi_per_kemasan: number
}
type BarangStok = {
  id: string
  nama: string
  jenis: 'jadi' | 'setengah'
  stok: number
  harga: number
}
type Catatan = {
  id: string
  tanggal: string
  asal: 'bahan' | 'barang'
  jenis_barang: 'bahan' | 'jadi' | 'setengah'
  bahan_id: string
  bahan_nama: string
  bahan_satuan: string
  harga: number
  isi_per_kemasan: number
  biji: number | null
  jumlah: number
  rugi: number
  alasan: string
}
/** Barang yang dibuang saat return (v_return_buang), termasuk packing yang tidak punya rejeck. */
type BuangReturn = {
  return_id: string
  tanggal: string
  jenis: string
  nama: string
  satuan: string
  jumlah: number
  rugi: number
}
type Pesan = { nada: 'ok' | 'salah'; teks: string }
type Rentang = '7hari' | 'bulan' | 'sendiri'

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

// Tanggal dihitung ulang tiap form diisi, bukan sekali saat berkas ini dibaca — aplikasi yang
// dibuka sebelum tengah malam dan ditinggal kerja tidak boleh mencatat untuk hari kemarin.
function formKosong() {
  return {
    jenis: 'bahan' as 'bahan' | 'jadi' | 'setengah',
    bahan_id: '',
    barang_id: '',
    tanggal: hariIni(),
    cara: 'satuan',
    jumlah: '',
    biji: '',
    alasan: '',
  }
}
type IsiForm = ReturnType<typeof formKosong>

export default function DataRejeck({ peran }: { peran: Peran }) {
  // Catatan rejeck milik sendiri boleh diperbaiki; mengubah takaran bahan tetap milik master.
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [barangStok, setBarangStok] = useState<BarangStok[]>([])
  const [daftar, setDaftar] = useState<Catatan[]>([])
  const [buangReturn, setBuangReturn] = useState<BuangReturn[]>([])
  const [form, setForm] = useState<IsiForm>(formKosong)
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [ubahAsal, setUbahAsal] = useState<'bahan' | 'barang' | null>(null)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [takaranBaru, setTakaranBaru] = useState('')
  const [sekali, setSekali] = useState<number | null>(null)
  const [cari, setCari] = useState('')
  const [cariBahan, setCariBahan] = useState<string | null>(null)
  const [kandidatBuka, setKandidatBuka] = useState(false)
  const [sorot, setSorot] = useState(0)
  const [rentang, setRentang] = useState<Rentang>('7hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [bagianTerbuka, setBagianTerbuka] = useState<string | null>(null)
  const [minta, setMinta] = useState<MintaIzin | null>(null)

  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [hariIni().slice(0, 8) + '01', hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]
  const rentangValid = batas[0] <= batas[1]
  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`

  const muat = useCallback(async () => {
    const [hBahan, hStok, hProduksi, hDaftar, hRejeckStok, hReturn, hBuang] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('bahan')
          .select('id,nama,kode,harga,kuantitas,satuan,isi_per_kemasan')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('v_barang_jadi')
          .select('template_id,template_nama,jenis,stok')
          .order('template_id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('produksi')
          .select('template_id,jumlah,hpp_total')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('rejeck_bahan')
          .select('id,tanggal,bahan_id,bahan_nama,bahan_satuan,harga,isi_per_kemasan,biji,jumlah,rugi,alasan')
          .order('tanggal', { ascending: false })
          .order('dibuat_pada', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('rejeck_stok')
          .select('id,tanggal,template_id,template_nama,template_jenis,harga,jumlah,rugi,alasan')
          .order('tanggal', { ascending: false })
          .order('dibuat_pada', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('return_barang')
          .select('hasil_template_id,hasil_hpp_buah,jumlah')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('v_return_buang')
          .select('return_id,tanggal,jenis,nama,satuan,jumlah,harga,rugi')
          .order('tanggal', { ascending: false })
          .order('return_id', { ascending: true })
          .order('jenis', { ascending: true })
          .order('nama', { ascending: true })
          .order('satuan', { ascending: true })
          .order('jumlah', { ascending: true })
          .order('rugi', { ascending: true })
          .range(dari, sampai),
      ),
    ])
    setMemuat(false)
    if (hBahan.error) {
      setPesan({ nada: 'salah', teks: `Daftar bahan gagal dimuat: ${pesanGalat(hBahan.error, 'baca')}` })
      return false
    }
    if (hStok.error) {
      setPesan({ nada: 'salah', teks: `Stok barang gagal dimuat: ${pesanGalat(hStok.error, 'baca')}` })
      return false
    }
    if (hProduksi.error) {
      setPesan({ nada: 'salah', teks: `Harga pokok barang gagal dimuat: ${pesanGalat(hProduksi.error, 'baca')}` })
      return false
    }
    if (hDaftar.error) {
      setPesan({ nada: 'salah', teks: `Catatan rejeck gagal dimuat: ${pesanGalat(hDaftar.error, 'baca')}` })
      return false
    }
    if (hRejeckStok.error) {
      setPesan({ nada: 'salah', teks: `Catatan rejeck barang gagal dimuat: ${pesanGalat(hRejeckStok.error, 'baca')}` })
      return false
    }
    if (hReturn.error) {
      setPesan({ nada: 'salah', teks: `HPP barang return gagal dimuat: ${pesanGalat(hReturn.error, 'baca')}` })
      return false
    }
    setBahan(
      (hBahan.data ?? []).map((b: Record<string, unknown>) => ({
        id: String(b.id),
        nama: String(b.nama ?? ''),
        kode: String(b.kode ?? ''),
        harga: Number(b.harga ?? 0),
        kuantitas: Number(b.kuantitas ?? 0),
        satuan: String(b.satuan ?? ''),
        isi_per_kemasan: Number(b.isi_per_kemasan ?? 0),
      })),
    )
    const hpp = new Map<string, { biaya: number; jumlah: number }>()
    for (const p of hProduksi.data ?? []) {
      const id = String(p.template_id ?? '')
      const total = hpp.get(id) ?? { biaya: 0, jumlah: 0 }
      total.biaya += Number(p.hpp_total ?? 0)
      total.jumlah += Number(p.jumlah ?? 0)
      hpp.set(id, total)
    }
    for (const r of hReturn.data ?? []) {
      const id = String(r.hasil_template_id ?? '')
      if (!id) continue
      const total = hpp.get(id) ?? { biaya: 0, jumlah: 0 }
      total.biaya += Number(r.jumlah ?? 0) * Number(r.hasil_hpp_buah ?? 0)
      total.jumlah += Number(r.jumlah ?? 0)
      hpp.set(id, total)
    }
    setBarangStok(
      (hStok.data ?? [])
        .filter((r: Record<string, unknown>) => r.jenis === 'jadi' || ['setengah', 'setengah2', 'setengah3'].includes(String(r.jenis)))
        .map((r: Record<string, unknown>) => {
          const jenis = String(r.jenis) === 'jadi' ? 'jadi' : 'setengah'
          const biaya = hpp.get(String(r.template_id ?? ''))
          return {
            id: String(r.template_id),
            nama: String(r.template_nama ?? ''),
            jenis,
            stok: Number(r.stok ?? 0),
            harga: biaya && biaya.jumlah > 0 ? Math.round((biaya.biaya / biaya.jumlah) * 100) / 100 : 0,
          }
        }),
    )
    const bahanRejeck: Catatan[] = (hDaftar.data ?? []).map((r: Record<string, unknown>) => ({
        id: String(r.id),
        tanggal: String(r.tanggal ?? ''),
        asal: 'bahan',
        jenis_barang: 'bahan',
        bahan_id: String(r.bahan_id ?? ''),
        bahan_nama: String(r.bahan_nama ?? ''),
        bahan_satuan: String(r.bahan_satuan ?? ''),
        harga: Number(r.harga ?? 0),
        isi_per_kemasan: Number(r.isi_per_kemasan ?? 0),
        biji: r.biji === null || r.biji === undefined ? null : Number(r.biji),
        jumlah: Number(r.jumlah ?? 0),
        rugi: Number(r.rugi ?? 0),
        alasan: String(r.alasan ?? ''),
    }))
    const barangRejeck: Catatan[] = (hRejeckStok.data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      tanggal: String(r.tanggal ?? ''),
      asal: 'barang',
      jenis_barang: String(r.template_jenis) === 'jadi' ? 'jadi' : 'setengah',
      bahan_id: String(r.template_id ?? ''),
      bahan_nama: String(r.template_nama ?? ''),
      bahan_satuan: 'buah',
      harga: Number(r.harga ?? 0),
      isi_per_kemasan: 0,
      biji: null,
      jumlah: Number(r.jumlah ?? 0),
      rugi: Number(r.rugi ?? 0),
      alasan: String(r.alasan ?? ''),
    }))
    setDaftar(
      [...bahanRejeck, ...barangRejeck].sort((a, b) => b.tanggal.localeCompare(a.tanggal)),
    )
    // View ini belum ada sebelum migrasi 0073, jadi galatnya diabaikan: daftar rejeck tetap tampil.
    setBuangReturn(
      (hBuang.error ? [] : hBuang.data ?? []).map((r: Record<string, unknown>) => ({
        return_id: String(r.return_id ?? ''),
        tanggal: String(r.tanggal ?? ''),
        jenis: String(r.jenis ?? ''),
        nama: String(r.nama ?? ''),
        satuan: String(r.satuan ?? ''),
        jumlah: Number(r.jumlah ?? 0),
        rugi: Number(r.rugi ?? 0),
      })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const pilih = useMemo(() => bahan.find((b) => b.id === form.bahan_id), [bahan, form.bahan_id])
  const barangPilih = useMemo(
    () => barangStok.find((b) => b.id === form.barang_id && b.jenis === form.jenis),
    [barangStok, form.barang_id, form.jenis],
  )
  const lama = useMemo(
    () => daftar.find((r) => r.id === ubahId && r.asal === ubahAsal),
    [daftar, ubahId, ubahAsal],
  )
  const lamaBahan = form.jenis === 'bahan' && lama?.asal === 'bahan' ? lama : null
  const lamaBarang = form.jenis !== 'bahan' && lama?.asal === 'barang' ? lama : null
  // Takaran biji ikut dibekukan di catatan, jadi mengoreksi catatan lama memakai takaran
  // waktu catatan itu dibuat — sama seperti di fungsi ubah_rejeck().
  const isi = lamaBahan ? lamaBahan.isi_per_kemasan : (pilih?.isi_per_kemasan ?? 0)
  const satuan = form.jenis === 'bahan'
    ? ((lamaBahan ? lamaBahan.bahan_satuan : (pilih?.satuan ?? '')) || 'kemasan')
    : 'unit'
  const harga = form.jenis === 'bahan'
    ? (lamaBahan ? lamaBahan.harga : (pilih?.harga ?? 0))
    : (lamaBarang ? lamaBarang.harga : (barangPilih?.harga ?? 0))
  const stok = form.jenis === 'bahan'
    ? (pilih?.kuantitas ?? 0)
    : (barangPilih?.stok ?? 0)
  // Waktu memperbaiki catatan lama, stok di Daftar Bahan sudah kepotong catatan itu. Angka sisa
  // harus dihitung dari stok sebelum catatan lama dilepas, kalau tidak potongannya dihitung dua kali.
  const stokSebelum = stok + (lama?.jumlah ?? 0)
  const namaBahan = form.jenis === 'bahan'
    ? (pilih?.nama ?? lamaBahan?.bahan_nama ?? 'bahan')
    : (barangPilih?.nama ?? lamaBarang?.bahan_nama ?? 'barang')
  // Isi 1 bungkus/kilo jarang persis sama, jadi takaran boleh dipakai sekali saja:
  // angka itu ikut dibekukan di catatan ini, takaran bahan di Daftar Bahan tidak tersentuh.
  const kotakTakaran = form.jenis === 'bahan' && form.cara === 'biji' && Boolean(pilih || lamaBahan)
  const takaranPakai = sekali ?? isi
  const perluTakaran = kotakTakaran && !(takaranPakai > 0)

  useEffect(() => {
    setSekali(null)
    setTakaranBaru(isi > 0 ? teksAngka(isi) : '')
  }, [form.bahan_id, form.cara, form.jenis, ubahId, isi])

  const biji = form.cara === 'biji' ? numerik(form.biji) : Number.NaN
  // Biji itu hitungan barang utuh: 30,5 biji tidak ada. Dulu angka pecahan dibulatkan diam-diam,
  // jadi potongan stok yang tampil di layar bisa beda dari yang diketik operator.
  const bijiPecahan = form.cara === 'biji' && Number.isFinite(biji) && !Number.isInteger(biji)
  const potong = useMemo(() => {
    if (form.jenis !== 'bahan') {
      if (!barangPilih && !lamaBarang) return null
      const n = numerik(form.jumlah)
      if (!Number.isFinite(n) || n <= 0 || (form.jenis === 'jadi' && !Number.isInteger(n))) return null
      return bulat(n)
    }
    if (!pilih && !lamaBahan) return null
    if (form.cara === 'biji') {
      if (!Number.isInteger(biji) || biji <= 0 || !(takaranPakai > 0)) return null
      return bulat(biji / takaranPakai)
    }
    const n = numerik(form.jumlah)
    if (!Number.isFinite(n) || n <= 0) return null
    return bulat(n)
  }, [pilih, lamaBahan, barangPilih, lamaBarang, form.jenis, form.cara, form.jumlah, biji, takaranPakai])

  const rugi = potong === null ? null : uang(potong * harga)
  const bulanIni = hariIni().slice(0, 7)
  const rugiBulan = daftar.filter((r) => r.tanggal.slice(0, 7) === bulanIni).reduce((a, r) => uang(a + r.rugi), 0)
  const buangBulan = useMemo(
    () => buangReturn.filter((r) => r.tanggal.slice(0, 7) === bulanIni),
    [buangReturn, bulanIni],
  )
  const rugiBuangBulan = buangBulan.reduce((a, r) => uang(a + r.rugi), 0)

  // Filter hanya mengubah riwayat. Chip rugi tetap menghitung seluruh bulan berjalan.
  const kata = cari.trim().toLowerCase()
  const tampil = useMemo(
    () => filterRejeckHistory(daftar, batas[0], batas[1], kata),
    [daftar, batas[0], batas[1], kata],
  )

  // Klik judul kolom mengurutkan ulang; yang terbaru ada paling atas saat tabel muncul.
  const { urut, klikUrut, ariaUrut } = useUrut('tanggal', -1)
  const tampilUrut = useMemo(
    () =>
      urutkan(tampil, urut, {
        tanggal: [(r) => r.tanggal, (r) => r.id],
        bahan: [(r) => r.bahan_nama, (r) => r.tanggal],
        dibuang: [(r) => r.jumlah, (r) => r.bahan_nama],
        harga: [(r) => r.harga, (r) => r.bahan_nama],
        rugi: [(r) => r.rugi, (r) => r.bahan_nama],
      }),
    [tampil, urut],
  )

  // Kolom Bahan di atas bukan dropdown panjang: diketik dulu, minimal 2 huruf baru
  // keluar isinya dari gudang, tinggal diklik.
  const kandidat = useMemo(() => {
    const k = (cariBahan ?? '').trim().toLowerCase()
    if (k.length < 2) return []
    return bahan.filter((b) => `${b.nama} ${b.kode}`.toLowerCase().includes(k)).slice(0, 8)
  }, [bahan, cariBahan])
  const teksBahan = cariBahan ?? (pilih ? `${pilih.nama} · ${pilih.kode}` : lama ? lama.bahan_nama : '')
  const kandidatTampil = kandidatBuka && !ubahId && (cariBahan ?? '').trim().length >= 2

  function ambilBahan(b: Bahan) {
    ganti('bahan_id', b.id)
    setCariBahan(null)
    setKandidatBuka(false)
    setSorot(0)
    setPesan(null)
  }

  function tombolBahan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!kandidatTampil) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSorot((s) => Math.min(s + 1, kandidat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSorot((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (kandidat[sorot]) ambilBahan(kandidat[sorot])
    } else if (e.key === 'Escape') {
      setKandidatBuka(false)
    }
  }

  function ganti<K extends keyof IsiForm>(kolom: K, nilai: IsiForm[K]) {
    setForm((lama2) => ({ ...lama2, [kolom]: nilai }))
  }

  function batal() {
    setUbahId(null)
    setUbahAsal(null)
    setForm(formKosong())
    setCariBahan(null)
    setKandidatBuka(false)
    setPesan(null)
  }

  function mulaiUbah(r: Catatan) {
    setUbahId(r.id)
    setUbahAsal(r.asal)
    setCariBahan(null)
    setKandidatBuka(false)
    setPesan(null)
    setForm({
      jenis: r.jenis_barang,
      bahan_id: r.bahan_id,
      barang_id: r.asal === 'barang' ? r.bahan_id : '',
      tanggal: r.tanggal,
      cara: r.biji === null ? 'satuan' : 'biji',
      jumlah: r.biji === null ? teksAngka(r.jumlah) : '',
      biji: r.biji === null ? '' : String(r.biji),
      alasan: r.alasan,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (!ubahId && (form.jenis === 'bahan' ? !form.bahan_id : !form.barang_id)) {
      return setPesan({ nada: 'salah', teks: `Pilih dulu ${form.jenis === 'bahan' ? 'bahan' : 'barang'} yang dicatat.` })
    }
    if (bijiPecahan) {
      return setPesan({
        nada: 'salah',
        teks: 'Hitungan biji harus angka utuh. Tulis 31, bukan 30,5. Setengah biji tidak dibuang ke gudang.',
      })
    }
    if (potong === null) {
      return setPesan({
        nada: 'salah',
        teks:
          perluTakaran
            ? `Tulis dulu 1 ${satuan} isi berapa biji di kotak takaran, lalu tekan Pakai sekali ini saja.`
            : `Tulis dulu berapa yang dibuang, dalam ${satuan} atau hitungan biji.`,
      })
    }
    if (potong > stokSebelum) {
      return setPesan({
        nada: 'salah',
        teks: `Stok ${namaBahan} tidak cukup. Stok tersedia ${angka(stokSebelum)} ${satuan}.`,
      })
    }

    if (ubahId && !izinMaster(peran)) {
      const bersama = {
        p_tanggal: form.tanggal || hariIni(),
        p_alasan: form.alasan.trim(),
      }
      setMinta({
        tabel: form.jenis === 'bahan' ? 'rejeck_bahan' : 'rejeck_stok',
        barisId: ubahId,
        aksi: 'ubah',
        usulan:
          form.jenis === 'bahan'
            ? {
                ...bersama,
                p_jumlah: form.cara === 'satuan' ? potong : null,
                p_biji: form.cara === 'biji' ? biji : null,
                p_isi: form.cara === 'biji' ? sekali : null,
              }
            : { ...bersama, p_jumlah: potong },
        ringkas: `rejeck “${namaBahan}”`,
        judul: 'Minta izin mengubah catatan rejeck',
      })
      setPesan(null)
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = form.jenis === 'bahan'
      ? await supabase.rpc(
          ubahId ? 'ubah_rejeck' : 'catat_rejeck',
          {
            ...(ubahId ? { p_id: ubahId } : { p_bahan_id: form.bahan_id }),
            p_jumlah: form.cara === 'satuan' ? potong : null,
            p_biji: form.cara === 'biji' ? biji : null,
            p_isi: form.cara === 'biji' ? sekali : null,
            p_tanggal: form.tanggal || hariIni(),
            p_alasan: form.alasan.trim(),
          },
        )
      : await supabase.rpc(
          ubahId ? 'ubah_rejeck_stok' : 'catat_rejeck_stok',
          {
            ...(ubahId ? { p_id: ubahId } : { p_template_id: form.barang_id }),
            p_jumlah: potong,
            p_tanggal: form.tanggal || hariIni(),
            p_alasan: form.alasan.trim(),
          },
        )
    setSibuk(false)
    if (error) return setPesan({ nada: 'salah', teks: pesanGalat(error) })

    const terisi = await muat()
    if (!terisi) return
    if (ubahId) {
      batal()
      setPesan({
        nada: 'ok',
        teks: `Catatan “${namaBahan}” diperbaiki. Rugi Rp.${angka(rugi ?? 0)}, stok sudah disesuaikan.`,
      })
    } else {
      // Daftar diurut: yang terbaru paling atas. Kalau kotak pencarian masih terisi dan bahan yang
      // barusan dicatat tidak cocok dengan kata itu, catatannya tersembunyi dan terlihat gagal simpan.
      if (kata && !namaBahan.toLowerCase().includes(kata)) setCari('')
      setForm(formKosong())
      setCariBahan(null)
      setKandidatBuka(false)
      setSekali(null)
      setPesan({
        nada: 'ok',
        teks: `Rejeck ${namaBahan} ${angka(potong)} ${satuan} tercatat. Rugi Rp.${angka(rugi ?? 0)}, stok gudang tinggal ${angka(stok - potong)}.`,
      })
    }
  }

  async function simpanTakaran() {
    const id = pilih?.id ?? lama?.bahan_id
    if (!id || sibuk) return
    const n = numerik(takaranBaru)
    if (!Number.isFinite(n) || n <= 0) {
      return setPesan({ nada: 'salah', teks: `Tulis dulu angkanya, mis. 1 ${satuan} isi 100 biji.` })
    }
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'bahan',
        barisId: id,
        aksi: 'ubah',
        usulan: { isi_per_kemasan: bulat(n) },
        ringkas: `takaran bahan “${namaBahan}”`,
        judul: 'Minta izin mengubah takaran bahan',
      })
      setPesan(null)
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('bahan').update({ isi_per_kemasan: bulat(n) }).eq('id', id)
    if (error) {
      setSibuk(false)
      return setPesan({ nada: 'salah', teks: `Takaran gagal disimpan: ${pesanGalat(error)}` })
    }
    setSekali(null)
    const terisi = await muat()
    setSibuk(false)
    if (!terisi) return
    setPesan({
      nada: 'ok',
      teks: `Takaran tersimpan: 1 ${satuan} = ${angka(n)} biji. Hitungan biji sekarang bisa dipakai.`,
    })
  }

  function pakaiSekali() {
    const n = numerik(takaranBaru)
    if (!Number.isFinite(n) || n <= 0) {
      return setPesan({ nada: 'salah', teks: `Tulis dulu angkanya, mis. 1 ${satuan} isi 100 biji.` })
    }
    setSekali(bulat(n))
    setPesan(null)
  }

  async function hapus(r: Catatan) {
    if (sibuk) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: r.asal === 'bahan' ? 'rejeck_bahan' : 'rejeck_stok',
        barisId: r.id,
        aksi: 'hapus',
        ringkas: `rejeck “${r.bahan_nama}”`,
        judul: 'Minta izin menghapus catatan rejeck',
      })
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.rpc(r.asal === 'bahan' ? 'hapus_rejeck' : 'hapus_rejeck_stok', { p_id: r.id })
    setSibuk(false)
    if (error) return setPesan({ nada: 'salah', teks: `Catatan gagal dihapus: ${pesanGalat(error)}` })
    if (ubahId === r.id && ubahAsal === r.asal) batal()
    const terisi = await muat()
    if (!terisi) return
    setPesan({ nada: 'ok', teks: `Catatan “${r.bahan_nama}” dihapus. ${angka(r.jumlah)} ${r.bahan_satuan} kembali ke stok.` })
  }

  const belumAdaBahan = form.jenis === 'bahan' && bahan.length === 0
  const belumAdaBarang = form.jenis !== 'bahan' && !barangStok.some((b) => b.jenis === form.jenis)

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {minta && (
        <PanelIzin
          minta={minta}
          onTutup={() => setMinta(null)}
          onTerkirim={(teks) => {
            const takaran = minta.tabel === 'bahan'
            setMinta(null)
            if (takaran) {
              setSekali(null)
              setPesan({ nada: 'ok', teks })
            } else {
              batal()
              setPesan({ nada: 'ok', teks })
            }
          }}
        />
      )}
      <section
        className={`kaca flex flex-col gap-4 p-4 sm:p-5 ${bagianTerbuka === 'catat-rejeck' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'catat-rejeck' ? null : 'catat-rejeck'))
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
                {ubahId ? 'Perbaiki catatan' : 'Catat rejeck'}
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'catat-rejeck' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                {ubahId
                  ? 'Perbaiki isinya lalu tekan Simpan perubahan. Stok disesuaikan sendiri dengan selisihnya.'
                  : 'Pilih jenis dan barangnya, tulis jumlah yang dibuang. Stok gudang langsung berkurang.'}
              </p>
            </div>
          </div>
        </div>

        <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
            <label className="ruas sm:col-span-3">
              <span className="label">Jenis yang dibuang</span>
              <select
                value={form.jenis}
                onChange={(e) => {
                  const jenis = e.target.value as IsiForm['jenis']
                  setForm((lama2) => ({
                    ...lama2,
                    jenis,
                    bahan_id: '',
                    barang_id: '',
                    cara: 'satuan',
                    jumlah: '',
                    biji: '',
                  }))
                  setCariBahan(null)
                  setPesan(null)
                }}
                aria-label="Jenis barang rejeck"
                disabled={!!ubahId}
                className="isian"
              >
                <option value="bahan">Bahan</option>
                <option value="jadi">Barang jadi</option>
                <option value="setengah">Barang setengah jadi</option>
              </select>
            </label>

            {belumAdaBahan || belumAdaBarang ? (
              <p className="bantuan sm:col-span-9">
                {belumAdaBahan
                  ? 'Belum ada bahan di Daftar Bahan. Isi dulu satu bahan supaya bisa dicatat rejecknya.'
                  : 'Belum ada stok barang untuk jenis ini.'}
              </p>
            ) : form.jenis === 'bahan' ? (
            <div className="ruas relative sm:col-span-5">
              <span className="label">Bahan</span>
              <input
                value={teksBahan}
                onChange={(e) => {
                  setCariBahan(e.target.value)
                  setKandidatBuka(true)
                  setSorot(0)
                }}
                onBlur={() => {
                  setKandidatBuka(false)
                  setCariBahan(null)
                }}
                onKeyDown={tombolBahan}
                autoComplete="off"
                spellCheck={false}
                placeholder="Ketik 2 huruf nama atau kode bahan"
                aria-label="Bahan yang rejeck"
                disabled={!!ubahId}
                className="isian"
              />
              {kandidatTampil && (
                <div
                  className="saran absolute left-0 right-0 top-full z-20 mt-1.5 flex flex-col gap-1 p-1.5"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {kandidat.length === 0 ? (
                    <p className="bantuan px-2 py-1">Tidak ada bahan dengan nama atau kode itu di gudang.</p>
                  ) : (
                    kandidat.map((b, i) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => ambilBahan(b)}
                        aria-label={`Pilih bahan ${b.nama}`}
                        className={`flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-1.5 text-left ${
                          i === sorot ? 'bg-[color-mix(in_oklab,var(--color-masuk)_12%,white)]' : ''
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold leading-snug">{b.nama}</span>
                          <span className="mono block text-[0.7rem] text-[var(--tinta-lembut)]">{b.kode}</span>
                        </span>
                        <span className="angka shrink-0 text-right text-[0.72rem] text-[var(--tinta-samar)]">
                          stok {angka(b.kuantitas)} {b.satuan}
                          <span className="block">Rp.{angka(b.harga)}</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            ) : (
              <label className="ruas sm:col-span-5">
                <span className="label">Pilih barang</span>
                <select
                  value={form.barang_id}
                  onChange={(e) => ganti('barang_id', e.target.value)}
                  aria-label="Barang yang rejeck"
                  disabled={!!ubahId}
                  className="isian"
                >
                  <option value="">Pilih barang…</option>
                  {barangStok.filter((b) => b.jenis === form.jenis).map((b) => (
                    <option key={b.id} value={b.id}>{b.nama} · stok {angka(b.stok)} buah</option>
                  ))}
                </select>
              </label>
            )}

            <label className="ruas sm:col-span-3">
              <span className="label">Tanggal</span>
              <input
                type="date"
                value={form.tanggal}
                onChange={(e) => ganti('tanggal', e.target.value)}
                aria-label="Tanggal rejeck"
                className="isian"
              />
            </label>

            {form.jenis === 'bahan' && <label className="ruas sm:col-span-4">
              <span className="label">Dihitung dengan</span>
              <select
                value={form.cara}
                onChange={(e) => ganti('cara', e.target.value)}
                aria-label="Cara menghitung rejeck"
                className="isian"
              >
                <option value="satuan">Satuan beli ({satuan})</option>
                <option value="biji">Hitungan biji</option>
              </select>
            </label>}

            {form.jenis === 'bahan' && form.cara === 'biji' ? (
              <label className="ruas sm:col-span-3">
                <span className="label">Biji yang cacat</span>
                <input
                  value={form.biji}
                  onChange={(e) => ganti('biji', angkaSaja(e.target.value))}
                  inputMode="numeric"
                  placeholder="Mis. 30"
                  aria-label="Biji yang cacat"
                  className="isian angka text-right"
                />
              </label>
            ) : (
              <label className="ruas sm:col-span-3">
                <span className="label">{form.jenis === 'bahan' ? 'Jumlah bahan rejeck' : 'Jumlah barang rejeck'}</span>
                <input
                  value={form.jumlah}
                  onChange={(e) => ganti('jumlah', angkaSaja(e.target.value))}
                  inputMode="decimal"
                  placeholder={form.jenis === 'jadi' ? 'Mis. 2' : 'Mis. 0,3'}
                  aria-label={`Jumlah ${form.jenis === 'bahan' ? 'bahan' : 'barang'} rejeck`}
                  className="isian angka text-right"
                />
              </label>
            )}

            <label className="ruas sm:col-span-9">
              <span className="label">Alasan</span>
              <input
                value={form.alasan}
                onChange={(e) => ganti('alasan', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Mis. kaleng penyok kena benturan"
                aria-label="Alasan rejeck"
                className="isian"
              />
            </label>

            {kotakTakaran && (
              <div className="kaca-dalam flex flex-wrap items-end gap-2.5 px-3 py-2.5 sm:col-span-12">
                <label className="ruas w-40 shrink-0">
                  <span className="label">1 {satuan} isi berapa biji</span>
                  <input
                    value={takaranBaru}
                    onChange={(e) => setTakaranBaru(angkaSaja(e.target.value))}
                    inputMode="decimal"
                    placeholder="Mis. 100"
                    aria-label="Isi biji per satuan"
                    className="isian angka text-right"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void pakaiSekali()}
                  disabled={sibuk}
                  className="tombol tombol-halus"
                >
                  <CheckCircle2 size={15} />
                  Pakai sekali ini saja
                </button>
                {sekali !== null && (
                  <button type="button" onClick={() => setSekali(null)} disabled={sibuk} className="tombol tombol-halus">
                    <X size={15} />
                    Batal takaran sendiri
                  </button>
                )}
                {!ubahId && (
                  <button
                    type="button"
                    onClick={() => void simpanTakaran()}
                    disabled={sibuk}
                    className="tombol tombol-halus"
                  >
                    <Save size={15} />
                    {isi > 0 ? 'Ganti takaran bahan' : 'Simpan takaran'}
                  </button>
                )}
                <p className="bantuan min-w-40 flex-1 leading-relaxed">
                  {sekali !== null ? (
                    <>
                      Catatan ini dihitung dengan takaran sendiri: 1 {satuan} = {angka(sekali)} biji.{' '}
                      {isi > 0
                        ? `Takaran ${namaBahan} di Daftar Bahan tetap ${angka(isi)} biji.`
                        : `Takaran ${namaBahan} di Daftar Bahan masih kosong, jadi angka ini cuma berlaku untuk catatan ini.`}
                    </>
                  ) : isi > 0 ? (
                    <>
                      Takaran {namaBahan}: 1 {satuan} = {angka(isi)} biji. Kalau isi bungkus kali ini beda, tulis
                      angkanya lalu tekan Pakai sekali ini saja. Catatan bahan ini tidak berubah.
                    </>
                  ) : (
                    <>
                      {namaBahan} belum punya takaran biji. Tulis misalnya 100. Berarti 30 biji cacat dihitung 0,3{' '}
                      {satuan}.{' '}
                      {ubahId
                        ? 'Catatan lama ini dibuat tanpa takaran, jadi angka yang ditulis di sini hanya dipakai untuk catatan ini.'
                        : 'Tekan Pakai sekali ini saja kalau isinya memang cuma beda hari ini, atau Simpan takaran supaya takarannya nempel terus di bahan ini.'}
                    </>
                  )}
                </p>
              </div>
            )}

            <div className="kaca-dalam flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 sm:col-span-12">
              {potong === null ? (
                <span className="bantuan">
                  {bijiPecahan
                    ? 'Hitungan biji harus angka utuh, tidak boleh ada koma.'
                    : perluTakaran
                      ? numerik(takaranBaru) > 0
                        ? 'Belum bisa hitung per biji. Tekan Pakai sekali ini saja atau Simpan takaran dulu.'
                        : 'Belum bisa hitung per biji. Takarannya belum diisi.'
                      : 'Tulis angkanya, potong stok dan ruginya muncul di sini.'}
                </span>
              ) : (
                <>
                  {sekali !== null && (
                    <span className="chip chip-kaca">
                      Takaran catatan ini 1 {satuan} = {angka(sekali)} biji
                    </span>
                  )}
                  <span className="chip chip-kaca">
                    Potongan stok {angka(potong)} {satuan}
                  </span>
                  <span className="chip chip-kaca">Sisa {angka(stokSebelum - potong)} {satuan === 'unit' ? 'unit' : satuan}</span>
                        <span className="chip chip-kaca">Harga Rp.{angka(harga)} per {satuan}</span>
                  <span className="chip chip-selisih">Rugi Rp.{angka(rugi ?? 0)}</span>
                  {potong > stokSebelum && (
                    <span className="bantuan">
                      Kurang {angka(potong - stokSebelum)} {satuan}, stok belum cukup untuk catatan sebesar itu.
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 sm:col-span-12">
              {ubahId && (
                <button type="button" onClick={batal} className="tombol tombol-batal">
                  <X size={15} />
                  Batal
                </button>
              )}
              <button type="submit" className="tombol tombol-utama" disabled={sibuk}>
                {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {sibuk ? 'Menyimpan…' : ubahId ? 'Simpan perubahan' : 'Simpan catatan'}
              </button>
            </div>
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
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'dibuang-return' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'dibuang-return' ? null : 'dibuang-return'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageX size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Dibuang dari return
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'dibuang-return' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
                              <p className="bagian-sub">
                  Barang return yang dibuang saat dibongkar. Setengah jadi dan bahan di sini juga
                  tercatat di Daftar rejeck di bawah — jangan dijumlah dua kali. Packing hanya
                  tercatat di sini.
                </p>
            </div>
          </div>
          <span className="chip chip-selisih">
            <TriangleAlert size={13} /> Rugi return bulan ini Rp.{angka(rugiBuangBulan)}
          </span>
        </div>
        {buangBulan.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageX size={20} />
            </span>
            <p className="kosong-judul">Belum ada barang dibuang dari return bulan ini</p>
            <p className="kosong-teks">Return dengan bagian Buang akan muncul di sini.</p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-28">Tanggal</th>
                  <th>Barang</th>
                  <th className="w-32 text-right">Jumlah</th>
                  <th className="w-32 text-right">Rugi</th>
                </tr>
              </thead>
              <tbody>
                {buangBulan.map((r) => (
                  <tr key={`${r.return_id}-${r.jenis}-${r.nama}-${r.jumlah}`}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td>
                      <p className="font-semibold leading-snug">{r.nama}</p>
                      <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                        {r.jenis === 'setengah'
                          ? 'Komponen ½ jadi'
                          : r.jenis === 'packing'
                            ? 'Packing produksi'
                            : 'Bahan'}
                      </p>
                    </td>
                    <td className="text-right">
                      {angka(r.jumlah)} {r.satuan}
                    </td>
                    <td className="text-right">Rp.{angka(r.rugi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'daftar-rejeck' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'daftar-rejeck' ? null : 'daftar-rejeck'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageX size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Daftar rejeck
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'daftar-rejeck' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Yang terbaru ada paling atas.                 Harga saat catatan dibuat ikut disimpan, jadi nilai rugi lama tidak
                berubah kalau harga naik.
              </p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-end justify-between gap-2.5">
            <div className="segmen" role="group" aria-label="Periode riwayat rejeck">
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
                    aria-label="Dari tanggal riwayat rejeck"
                    className="isian"
                  />
                </label>
                <label className="ruas w-40">
                  <span className="label">Sampai tanggal</span>
                  <input
                    type="date"
                    value={sampai}
                    onChange={(e) => setSampai(e.target.value)}
                    aria-label="Sampai tanggal riwayat rejeck"
                    className="isian"
                  />
                </label>
              </div>
            )}
            <label className="ruas w-64 max-w-full">
              <span className="label">Cari nama bahan atau barang</span>
              <div className="relative">
                <Search
                  size={15}
                  aria-hidden
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-samar)]"
                />
                <input
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Mis. baut atau meja"
                  aria-label="Cari nama bahan atau barang"
                  className="isian isian-ikon"
                />
              </div>
            </label>
            {kata && (
              <p className="bantuan min-w-0 flex-1 pb-1.5">
                {tampil.length} catatan cocok dengan pencarian dan periode {labelRentang}.
              </p>
            )}
            <span className="bantuan">Periode {labelRentang}.</span>
            <span className="chip chip-selisih">
              <TriangleAlert size={13} /> Rugi bulan ini Rp.{angka(rugiBulan)}
            </span>
          </div>
        </div>

        {!rentangValid && (
          <p className="bantuan" role="status">
            Tanggal awal harus sama dengan atau lebih dulu dari tanggal akhir.
          </p>
        )}

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat catatan rejeck…</p>
          </div>
        ) : tampil.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageX size={20} />
            </span>
            <p className="kosong-judul">
              {!rentangValid
                ? 'Rentang tanggal tidak valid'
                : kata
                  ? `Tidak ada catatan rejeck untuk “${cari.trim()}”`
                  : daftar.length
                    ? `Tidak ada catatan rejeck pada periode ${labelRentang}`
                    : 'Belum ada catatan rejeck'}
            </p>
            <p className="kosong-teks">
              {!rentangValid
                ? 'Pilih tanggal awal yang sama atau lebih dulu dari tanggal akhir.'
                : kata
                  ? 'Coba tulis nama lain, kosongkan pencarian, atau ganti periode.'
                  : daftar.length
                    ? 'Coba pilih periode lain untuk melihat catatan rejeck.'
                    : 'Catat bahan atau barang yang cacat atau dibuang. Ruginya terkumpul di sini per bulan.'}
            </p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-28" aria-sort={ariaUrut('tanggal')}>
                    <UrutJudul label="Tanggal" kunci="tanggal" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th aria-sort={ariaUrut('bahan')}>
                    <UrutJudul label="Bahan/barang" kunci="bahan" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-32 text-right" aria-sort={ariaUrut('dibuang')}>
                    <UrutJudul label="Dibuang" kunci="dibuang" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-28 text-right" aria-sort={ariaUrut('harga')}>
                    <UrutJudul label="Harga" kunci="harga" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-32 text-right" aria-sort={ariaUrut('rugi')}>
                    <UrutJudul label="Rugi" kunci="rugi" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-12 text-right">Ubah</th>
                  <th className="w-12 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {tampilUrut.map((r) => (
                  <tr key={`${r.asal}:${r.id}`} className={r.id === ubahId && r.asal === ubahAsal ? 'baris-ubah' : undefined}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td>
                      <p className="font-semibold leading-snug">{r.bahan_nama}</p>
                      <p className="text-[0.7rem] text-[var(--tinta-samar)]">
                        {r.jenis_barang === 'bahan' ? 'Bahan' : r.jenis_barang === 'jadi' ? 'Barang jadi' : 'Barang setengah jadi'}
                      </p>
                      {r.alasan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{r.alasan}</p>}
                    </td>
                    <td className="angka text-right font-semibold">
                      {angka(r.jumlah)} {r.bahan_satuan}
                      {r.biji !== null && (
                        <p className="text-[0.7rem] font-normal text-[var(--tinta-samar)]">{angka(r.biji)} biji</p>
                      )}
                    </td>
                    <td className="angka text-right text-[0.78rem]">Rp.{angka(r.harga)}</td>
                    <td className="angka text-right font-semibold">Rp.{angka(r.rugi)}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => mulaiUbah(r)}
                        disabled={sibuk}
                        title="Ubah catatan ini"
                        aria-label={`Ubah catatan ${r.bahan_nama}`}
                        className="tautan-ikon"
                      >
                        <Pencil size={14} />
                      </button>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => void hapus(r)}
                        disabled={sibuk}
                        title="Hapus catatan, stok kembali"
                        aria-label={`Hapus catatan ${r.bahan_nama}`}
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
