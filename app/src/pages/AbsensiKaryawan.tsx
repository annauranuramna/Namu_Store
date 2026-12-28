import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronDown, CircleAlert, Download, Loader2, Pencil, Plus, Save, Search, Trash2, Users, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import RupiahInput from '../components/RupiahInput'
import {
  hitungJamKerja,
  jamTerlambat,
  jamTeks,
  JAM_KERJA_PENUH,
  LABEL_JENIS_KARYAWAN,
  LABEL_SHIFT,
  muatSimpanan,
  simpanSimpanan,
  type CatatanJam,
  type PengaturanShift,
  type ShiftHarian,
} from '../lib/absensi-harian'
import {
  bacaItemBorongan,
  buatCsvRekapAbsensi,
  pecahNamaKaryawan,
  STATUS_ABSENSI_KARYAWAN,
  type ItemBoronganAbsensi,
  type Karyawan,
  type StatusAbsensiKaryawan,
  type HargaBoronganKaryawan,
} from '../lib/biaya-operasional'
import { izinMaster, type MintaIzin, type Peran } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'

type BarisAbsensi = {
  karyawanId: string
  nama: string
  jenis: Karyawan['jenis']
  isSupir: boolean
  jamMasukKaryawan: string | null
  shift: ShiftHarian
  masuk: string
  keluar: string
  lembur: string
  status: StatusAbsensiKaryawan | ''
  keterangan: string
  jenisHari: 'harian' | 'borongan' | ''
  supirHarian: boolean
  uangMakan: number | null
}

type CatatanAbsensi = {
  id: string
  pemilik: string
  nama: string
  tanggal: string
  status: StatusAbsensiKaryawan
  keterangan: string | null
  jam_lembur: number
  nominal_lembur: number
  jenis_hari: 'harian' | 'borongan' | null
  terlambat: boolean
  is_supir: boolean
  jam_masuk: string | null
  jam_keluar: string | null
  borongan_harga_id: string | null
  borongan_nama_barang: string | null
  borongan_harga: number | null
  borongan_jumlah: number | null
  borongan_item: ItemBoronganAbsensi[]
}

type BarisBorongan = { barangId: string; jumlah: string }

type AnggotaKelompokBorongan = { nama: string; pemimpin: boolean }
type KelompokBorongan = { id: string; nama: string; anggota: AnggotaKelompokBorongan[] }
type BarangMingguan = { nama: string; jumlah: number }
type AnggotaMingguanBorongan = { nama: string; pemimpin: boolean; hariMasuk: number; upah: number; namaBarang: string; jumlahBarang: number; barangItems: BarangMingguan[] }
type MingguanBorongan = {
  id: string
  kelompokId: string
  mulai: string
  selesai: string
  totalPendapatan: number
  totalHari: number
  anggota: AnggotaMingguanBorongan[]
}

type FormKaryawan = {
  id: string | null
  nama: string
  jenis: 'bulanan' | 'borongan' | 'harian' | 'campuran'
  gajiBulanan: string
  hariKerja: string
  tarifLemburPerJam: string
  divisi: string
  gajiHarian: string
  isSupir: boolean
  uangMakan: string
  upahSupir: string
  jamMasuk: string
  nik: string
  noRekening: string
  namaBank: string
  atasNamaRekening: string
  fotoKtp: string
  npwp: string
  bpjs: string
  tanggalMasuk: string
  persenRewardMk: string
  persenTunjanganDivisi: string
  persenGajiTk: string
}

function formKaryawanKosong(): FormKaryawan {
  return {
    id: null,
    nama: '',
    jenis: 'bulanan',
    gajiBulanan: '',
    hariKerja: '',
    tarifLemburPerJam: '',
    divisi: '',
    gajiHarian: '',
    isSupir: false,
    uangMakan: '',
    upahSupir: '',
    jamMasuk: '',
    nik: '',
    noRekening: '',
    namaBank: '',
    atasNamaRekening: '',
    fotoKtp: '',
    npwp: '',
    bpjs: '',
    tanggalMasuk: '',
    persenRewardMk: '',
    persenTunjanganDivisi: '',
    persenGajiTk: '',
  }
}

function usulanKaryawan(item: Karyawan, ubah: Record<string, unknown> = {}) {
  return {
    nama: item.nama,
    jenis: item.jenis,
    gaji_bulanan: item.gaji_bulanan,
    hari_kerja_terjadwal: item.hari_kerja_terjadwal,
    tarif_lembur_per_jam: item.tarif_lembur_per_jam,
    nik: item.nik,
    no_rekening: item.no_rekening,
    nama_bank: item.nama_bank,
    atas_nama_rekening: item.atas_nama_rekening,
    foto_ktp: item.foto_ktp,
    npwp: item.npwp,
    bpjs: item.bpjs,
    divisi: item.divisi,
    gaji_harian: item.gaji_harian,
    is_supir: item.is_supir,
    uang_makan: item.uang_makan,
    upah_supir: item.upah_supir,
    jam_masuk: item.jam_masuk,
    ...ubah,
  }
}

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function kunciNama(nama: string) {
  return nama.trim().toLocaleLowerCase('id-ID')
}

function awalBulanIni() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

function akhirBulanIni() {
  const d = new Date()
  const akhir = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`
}

function akhirBulan(mulai: string) {
  if (!/^\d{4}-\d{2}-01$/.test(mulai)) return ''
  const d = new Date(`${mulai}T00:00:00`)
  const akhir = new Date(d.getFullYear(), d.getMonth() + 1, 0)
  return `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`
}

function labelBulan(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const d = new Date(`${iso}T00:00:00`)
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
}

function jumlahHariTanggal(mulai: string, selesai: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mulai) || !/^\d{4}-\d{2}-\d{2}$/.test(selesai) || selesai < mulai) {
    return null
  }
  const a = Date.parse(`${mulai}T00:00:00.000Z`)
  const b = Date.parse(`${selesai}T00:00:00.000Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  const hari = Math.round((b - a) / 86_400_000) + 1
  return Number.isSafeInteger(hari) && hari >= 1 ? hari : null
}

function hariMasukValid(teks: string, maks: number) {
  const isi = teks.trim()
  if (isi === '') return 0
  if (!/^\d+$/.test(isi)) return null
  const nilai = Number(isi)
  return Number.isSafeInteger(nilai) && nilai >= 0 && nilai <= maks ? nilai : null
}

const URUTAN_KELOMPOK = [
  'Bulanan',
  'Harian supir/kernet',
  'Harian non supir/kernet',
  'Borongan',
  'Campuran',
] as const

function kelompokKaryawan(jenis: Karyawan['jenis'], isSupir: boolean) {
  if (jenis === 'harian') return isSupir ? 'Harian supir/kernet' : 'Harian non supir/kernet'
  if (jenis === 'bulanan') return 'Bulanan'
  if (jenis === 'borongan') return 'Borongan'
  return 'Campuran'
}

function angkaDesimal(teks: string) {
  const nilai = teks.trim()
  if (!nilai) return 0
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(nilai)) return null
  return Number(nilai.replace(',', '.'))
}

function setengahHari(item: BarisAbsensi) {
  if (item.status !== 'hadir') return false
  const jam = hitungJamKerja(item.masuk, item.keluar)
  return jam !== null && jam < JAM_KERJA_PENUH
}

function mapCatatan(r: Record<string, unknown>): CatatanAbsensi {
  return {
    id: String(r.id),
    pemilik: String(r.pemilik),
    nama: String(r.nama),
    tanggal: String(r.tanggal),
    status: String(r.status) as StatusAbsensiKaryawan,
    keterangan: r.keterangan === null || r.keterangan === undefined ? null : String(r.keterangan),
    jam_lembur: Number(r.jam_lembur ?? 0),
    nominal_lembur: Number(r.nominal_lembur ?? 0),
    jenis_hari: r.jenis_hari === 'harian' || r.jenis_hari === 'borongan' ? (r.jenis_hari as 'harian' | 'borongan') : null,
    terlambat: r.terlambat === true,
    is_supir: r.is_supir === true,
    jam_masuk: r.jam_masuk === null || r.jam_masuk === undefined ? null : String(r.jam_masuk),
    jam_keluar: r.jam_keluar === null || r.jam_keluar === undefined ? null : String(r.jam_keluar),
    borongan_harga_id:
      r.borongan_harga_id === null || r.borongan_harga_id === undefined
        ? null
        : String(r.borongan_harga_id),
    borongan_nama_barang:
      r.borongan_nama_barang === null || r.borongan_nama_barang === undefined
        ? null
        : String(r.borongan_nama_barang),
    borongan_harga:
      r.borongan_harga === null || r.borongan_harga === undefined
        ? null
        : Number(r.borongan_harga),
    borongan_jumlah:
      r.borongan_jumlah === null || r.borongan_jumlah === undefined
        ? null
        : Number(r.borongan_jumlah),
    borongan_item: bacaItemBorongan(r),
  }
}

const KOLOM_ABSENSI_DASAR =
  'id,pemilik,nama,tanggal,status,keterangan,jam_lembur,nominal_lembur,jenis_hari,terlambat,jam_masuk,jam_keluar,borongan_harga_id,borongan_nama_barang,borongan_harga,borongan_jumlah'
const KOLOM_ABSENSI = `${KOLOM_ABSENSI_DASAR},borongan_item,is_supir`

function kolomBaruBelumAda(error: { code?: string | null; message?: string | null } | null) {
  if (!error) return false
  if (error.code === '42703') return true
  return /column .*borongan_item.* does not exist/i.test(error.message ?? '')
}

function cocokSaringan(
  item: Karyawan,
  kata: string,
  jenis: 'semua' | 'bulanan' | 'borongan' | 'harian' | 'campuran',
) {
  const cocokJenis = jenis === 'semua' || item.jenis === jenis
  const kunci = kata.trim().toLocaleLowerCase('id-ID')
  const cocokCari =
    !kunci ||
    item.nama.toLocaleLowerCase('id-ID').includes(kunci) ||
    (item.nik ?? '').toLocaleLowerCase('id-ID').includes(kunci)
  return cocokJenis && cocokCari
}

export default function AbsensiKaryawan({ peran }: { peran: Peran }) {
  const [tanggal, setTanggal] = useState(hariIni)
  const [rekapMulai, setRekapMulai] = useState(awalBulanIni)
  const [rekapSelesai, setRekapSelesai] = useState(akhirBulanIni)
  const [penandaRekap, setPenandaRekap] = useState(0)
  const [rekapAbsensi, setRekapAbsensi] = useState<CatatanAbsensi[]>([])
  const [memuatRekap, setMemuatRekap] = useState(false)
  const [boronganMulai, setBoronganMulai] = useState(awalBulanIni)
  const [boronganSelesai, setBoronganSelesai] = useState(akhirBulanIni)
  const [rekapBoronganAbsensi, setRekapBoronganAbsensi] = useState<CatatanAbsensi[]>([])
  const [memuatBorongan, setMemuatBorongan] = useState(false)
  const [detailBorongan, setDetailBorongan] = useState<string | null>(null)
  const { urut: urutBorongan, klikUrut: klikUrutBorongan, ariaUrut: ariaUrutBorongan } = useUrut('nama', 1)
  const [cariBorongan, setCariBorongan] = useState('')
  const [karyawan, setKaryawan] = useState<Karyawan[]>([])
  const [absensiTanggal, setAbsensiTanggal] = useState<CatatanAbsensi[]>([])
  const [baris, setBaris] = useState<BarisAbsensi[]>([])
  const [pengaturanShift, setPengaturanShift] = useState<PengaturanShift>(() => muatSimpanan().shift)
  const [formKaryawan, setFormKaryawan] = useState<FormKaryawan>(formKaryawanKosong)
  const [memuatDaftar, setMemuatDaftar] = useState(true)
  const [memuatTanggal, setMemuatTanggal] = useState(true)
  const [menyimpan, setMenyimpan] = useState(false)
  const [menyimpanSupir, setMenyimpanSupir] = useState(false)
  const [minta, setMinta] = useState<MintaIzin | null>(null)
  const [pesanBacaDaftar, setPesanBacaDaftar] = useState<string | null>(null)
  const [pesanBacaTanggal, setPesanBacaTanggal] = useState<string | null>(null)
  const [pesan, setPesan] = useState<string | null>(null)
  const [formTerbuka, setFormTerbuka] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [bagianTerbuka, setBagianTerbuka] = useState<string | null>(null)
  const [hargaBorongan, setHargaBorongan] = useState<HargaBoronganKaryawan[]>([])
  const [semuaHarga, setSemuaHarga] = useState<HargaBoronganKaryawan[]>([])
  const [boronganHarian, setBoronganHarian] = useState<Record<string, BarisBorongan[]>>({})
  const [detailRekapId, setDetailRekapId] = useState<string | null>(null)
  const [tampilanRekap, setTampilanRekap] = useState<'karyawan' | 'tanggal'>('karyawan')
  const [pesanEksporRekap, setPesanEksporRekap] = useState<string | null>(null)
  const [kelompokBorongan, setKelompokBorongan] = useState<KelompokBorongan[]>([])
  const [mingguanBorongan, setMingguanBorongan] = useState<MingguanBorongan[]>([])
  const [memuatKelompok, setMemuatKelompok] = useState(true)
  const [pesanBacaKelompok, setPesanBacaKelompok] = useState<string | null>(null)
  const [penandaKelompok, setPenandaKelompok] = useState(0)
  const [kelompokDipilihId, setKelompokDipilihId] = useState('')
  const [formKelompokTerbuka, setFormKelompokTerbuka] = useState(false)
  const [formKelompokId, setFormKelompokId] = useState<string | null>(null)
  const [formKelompokNama, setFormKelompokNama] = useState('')
  const [formKelompokAnggota, setFormKelompokAnggota] = useState<AnggotaKelompokBorongan[]>([
    { nama: '', pemimpin: true },
    { nama: '', pemimpin: false },
  ])
  const [menyimpanKelompok, setMenyimpanKelompok] = useState(false)
  const [pesanKelompok, setPesanKelompok] = useState<string | null>(null)
  const [bulanGajian, setBulanGajian] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const [pendapatanMingguan, setPendapatanMingguan] = useState<Record<string, string>>({})
  const [hariMasukMingguan, setHariMasukMingguan] = useState<Record<string, string>>({})
  const [barangItemsMingguan, setBarangItemsMingguan] = useState<
    Record<string, { nama: string; jumlah: string }[]>
  >({})
  const [menyimpanMingguan, setMenyimpanMingguan] = useState(false)
  const [pesanMingguan, setPesanMingguan] = useState<string | null>(null)
  const [detailMingguanId, setDetailMingguanId] = useState<string | null>(null)
  const [aturHargaAnggota, setAturHargaAnggota] = useState<string | null>(null)
  const [formHargaAnggotaBarang, setFormHargaAnggotaBarang] = useState('')
  const [formHargaAnggotaNominal, setFormHargaAnggotaNominal] = useState('')
  const [menyimpanHargaAnggota, setMenyimpanHargaAnggota] = useState(false)
  const [pesanHargaAnggota, setPesanHargaAnggota] = useState<string | null>(null)

  useEffect(() => {
    const peta: typeof boronganHarian = {}
    for (const r of absensiTanggal) {
      const item = r.borongan_item
      if (item.length === 0) continue
      const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(r.nama))
      if (!pegawai) continue
      peta[[tanggal, pegawai.id].join('|')] = item.map((b) => ({
        barangId: b.hargaId ?? '',
        jumlah: b.jumlah !== null ? String(b.jumlah) : '',
      }))
    }
    setBoronganHarian(peta)
  }, [absensiTanggal, karyawan, tanggal])

  const [memuatHargaBorongan, setMemuatHargaBorongan] = useState(false)
  const [formHargaBarang, setFormHargaBarang] = useState('')
  const [formHargaNominal, setFormHargaNominal] = useState('')
  const [bulanHitungHari, setBulanHitungHari] = useState('')
  const [pesanHarga, setPesanHarga] = useState<string | null>(null)
  const [cariDaftar, setCariDaftar] = useState('')
  const [cariAbsensi, setCariAbsensi] = useState('')
  const [saringJenis, setSaringJenis] = useState<'semua' | 'bulanan' | 'borongan' | 'harian' | 'campuran'>('semua')

  const muatDaftar = useCallback(async () => {
    setMemuatDaftar(true)
    setPesanBacaDaftar(null)
    const akun = await supabase.auth.getUser()
    if (akun.error) {
      setMemuatDaftar(false)
      setPesanBacaDaftar(`Daftar karyawan gagal dimuat: ${pesanGalat(akun.error, 'baca')}`)
      return false
    }
    const pemilik = akun.data.user?.id
    if (!pemilik) {
      setMemuatDaftar(false)
      setPesanBacaDaftar('Akun aktif tidak ditemukan untuk membaca daftar karyawan.')
      return false
    }

    const hasil = await bacaSemua((dari, sampai) =>
      supabase
        .from('karyawan')
        .select('id,pemilik,nama,jenis,gaji_bulanan,hari_kerja_terjadwal,tarif_lembur_per_jam,divisi,gaji_harian,is_supir,uang_makan,upah_supir,jam_masuk,tanggal_masuk,persen_reward_mk,persen_tunjangan_divisi,persen_gaji_tk')
        .eq('pemilik', pemilik)
        .order('nama', { ascending: true })
        .order('id', { ascending: true })
        .range(dari, sampai),
    )
    if (hasil.error) {
      setMemuatDaftar(false)
      setPesanBacaDaftar(`Daftar karyawan gagal dimuat: ${pesanGalat(hasil.error, 'baca')}`)
      return false
    }
    setKaryawan(
      (hasil.data ?? []).map((r: Record<string, unknown>) => ({
        id: String(r.id),
        pemilik: String(r.pemilik),
        nama: String(r.nama),
        jenis: String(r.jenis) as Karyawan['jenis'],
        gaji_bulanan: r.gaji_bulanan === null ? null : Number(r.gaji_bulanan),
        hari_kerja_terjadwal:
          r.hari_kerja_terjadwal === null ? null : Number(r.hari_kerja_terjadwal),
        tarif_lembur_per_jam:
          r.tarif_lembur_per_jam === null || r.tarif_lembur_per_jam === undefined
            ? null
            : Number(r.tarif_lembur_per_jam),
        divisi: r.divisi === null || r.divisi === undefined ? null : String(r.divisi),
        gaji_harian: r.gaji_harian === null || r.gaji_harian === undefined ? null : Number(r.gaji_harian),
        is_supir: r.is_supir === true || r.is_supir === 'true',
        uang_makan: r.uang_makan === null || r.uang_makan === undefined ? null : Number(r.uang_makan),
        upah_supir: r.upah_supir === null || r.upah_supir === undefined ? null : Number(r.upah_supir),
        jam_masuk: r.jam_masuk === null || r.jam_masuk === undefined ? null : String(r.jam_masuk),
        nik: r.nik === null || r.nik === undefined ? null : String(r.nik),
        no_rekening: r.no_rekening === null || r.no_rekening === undefined ? null : String(r.no_rekening),
        nama_bank: r.nama_bank === null || r.nama_bank === undefined ? null : String(r.nama_bank),
        atas_nama_rekening:
          r.atas_nama_rekening === null || r.atas_nama_rekening === undefined ? null : String(r.atas_nama_rekening),
        foto_ktp: r.foto_ktp === null || r.foto_ktp === undefined ? null : String(r.foto_ktp),
        npwp: r.npwp === null || r.npwp === undefined ? null : String(r.npwp),
        bpjs: r.bpjs === null || r.bpjs === undefined ? null : String(r.bpjs),
        tanggal_masuk:
          r.tanggal_masuk === null || r.tanggal_masuk === undefined ? null : String(r.tanggal_masuk).slice(0, 10),
        persen_reward_mk: Number(r.persen_reward_mk ?? 0),
        persen_tunjangan_divisi: Number(r.persen_tunjangan_divisi ?? 0),
        persen_gaji_tk: Number(r.persen_gaji_tk ?? 0),
      })),
    )
    setMemuatDaftar(false)
    return true
  }, [])

  useEffect(() => {
    void muatDaftar()
  }, [muatDaftar])

  useEffect(() => {
    if (formTerbuka) setBagianTerbuka('data-karyawan')
  }, [formTerbuka])

  useEffect(() => {
    let aktif = true
    setMemuatTanggal(true)
    setPesanBacaTanggal(null)
    setPesan(null)
    setAbsensiTanggal([])

    void (async () => {
      const akun = await supabase.auth.getUser()
      if (akun.error) {
        if (!aktif) return
        setMemuatTanggal(false)
        setPesanBacaTanggal(`Absensi gagal dimuat: ${pesanGalat(akun.error, 'baca')}`)
        return
      }
      const pemilik = akun.data.user?.id
      if (!pemilik) {
        if (!aktif) return
        setMemuatTanggal(false)
        setPesanBacaTanggal('Akun aktif tidak ditemukan untuk membaca absensi.')
        return
      }

      const semua: CatatanAbsensi[] = []
      let pakaiKolomBaru = true
      for (let awal = 0; ; awal += 500) {
        const buatKueri = (kolom: string) =>
          supabase
            .from('absensi_karyawan')
            .select(kolom)
            .eq('pemilik', pemilik)
            .eq('tanggal', tanggal)
            .order('nama', { ascending: true })
            .order('id', { ascending: true })
            .range(awal, awal + 499)
        let hasil = await buatKueri(pakaiKolomBaru ? KOLOM_ABSENSI : KOLOM_ABSENSI_DASAR)
        if (pakaiKolomBaru && hasil.error && kolomBaruBelumAda(hasil.error)) {
          pakaiKolomBaru = false
          hasil = await buatKueri(KOLOM_ABSENSI_DASAR)
        }
        if (!aktif) return
        if (hasil.error) {
          setMemuatTanggal(false)
          setPesanBacaTanggal(`Absensi gagal dimuat: ${pesanGalat(hasil.error, 'baca')}`)
          return
        }
        const halaman = (hasil.data ?? []) as unknown as Record<string, unknown>[]
        semua.push(...halaman.map(mapCatatan))
        if (halaman.length === 0) break
      }
      setAbsensiTanggal(semua)
      setMemuatTanggal(false)
    })()

    return () => {
      aktif = false
    }
  }, [tanggal])

  useEffect(() => {
    let aktif = true
    setRekapAbsensi([])
    if (!rekapMulai || !rekapSelesai || rekapMulai > rekapSelesai) {
      setMemuatRekap(false)
      return
    }
    setMemuatRekap(true)
    void (async () => {
      const akun = await supabase.auth.getUser()
      if (akun.error || !akun.data.user?.id) {
        if (aktif) setMemuatRekap(false)
        return
      }
      const pemilik = akun.data.user.id
      const semua: CatatanAbsensi[] = []
      let pakaiKolomBaru = true
      for (let awalRange = 0; ; awalRange += 500) {
        const buatKueri = (kolom: string) =>
          supabase
            .from('absensi_karyawan')
            .select(kolom)
            .eq('pemilik', pemilik)
            .gte('tanggal', rekapMulai)
            .lte('tanggal', rekapSelesai)
            .order('tanggal', { ascending: true })
            .order('id', { ascending: true })
            .range(awalRange, awalRange + 499)
        let hasil = await buatKueri(pakaiKolomBaru ? KOLOM_ABSENSI : KOLOM_ABSENSI_DASAR)
        if (pakaiKolomBaru && hasil.error && kolomBaruBelumAda(hasil.error)) {
          pakaiKolomBaru = false
          hasil = await buatKueri(KOLOM_ABSENSI_DASAR)
        }
        if (!aktif) return
        if (hasil.error) {
          setMemuatRekap(false)
          return
        }
        const halaman = (hasil.data ?? []) as unknown as Record<string, unknown>[]
        semua.push(...halaman.map(mapCatatan))
        if (halaman.length === 0) break
      }
      if (aktif) {
        setRekapAbsensi(semua)
        setMemuatRekap(false)
      }
    })()
    return () => {
      aktif = false
    }
  }, [rekapMulai, rekapSelesai, penandaRekap])

  useEffect(() => {
    let aktif = true
    setRekapBoronganAbsensi([])
    if (!boronganMulai || !boronganSelesai || boronganMulai > boronganSelesai) {
      setMemuatBorongan(false)
      return
    }
    setMemuatBorongan(true)
    void (async () => {
      const akun = await supabase.auth.getUser()
      if (akun.error || !akun.data.user?.id) {
        if (aktif) setMemuatBorongan(false)
        return
      }
      const pemilik = akun.data.user.id
      const semua: CatatanAbsensi[] = []
      let pakaiKolomBaru = true
      for (let awalRange = 0; ; awalRange += 500) {
        const buatKueri = (kolom: string) =>
          supabase
            .from('absensi_karyawan')
            .select(kolom)
            .eq('pemilik', pemilik)
            .gte('tanggal', boronganMulai)
            .lte('tanggal', boronganSelesai)
            .order('tanggal', { ascending: true })
            .order('id', { ascending: true })
            .range(awalRange, awalRange + 499)
        let hasil = await buatKueri(pakaiKolomBaru ? KOLOM_ABSENSI : KOLOM_ABSENSI_DASAR)
        if (pakaiKolomBaru && hasil.error && kolomBaruBelumAda(hasil.error)) {
          pakaiKolomBaru = false
          hasil = await buatKueri(KOLOM_ABSENSI_DASAR)
        }
        if (!aktif) return
        if (hasil.error) {
          setMemuatBorongan(false)
          return
        }
        const halaman = (hasil.data ?? []) as unknown as Record<string, unknown>[]
        semua.push(...halaman.map(mapCatatan))
        if (halaman.length === 0) break
      }
      if (aktif) {
        setRekapBoronganAbsensi(semua)
        setMemuatBorongan(false)
      }
    })()
    return () => {
      aktif = false
    }
  }, [boronganMulai, boronganSelesai])

  useEffect(() => {
    if (memuatDaftar) return
    void (async () => {
      const akun = await supabase.auth.getUser()
      if (akun.error || !akun.data.user?.id) return
      const hasil = await bacaSemua((dari, sampai) =>
        supabase
          .from('karyawan_borongan_harga')
          .select('id,pemilik,karyawan_id,nama_barang,harga,dibuat_pada')
          .order('nama_barang', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      )
      if (hasil.error) return
      setSemuaHarga(
        (hasil.data ?? []).map((r: Record<string, unknown>) => ({
          id: String(r.id),
          pemilik: String(r.pemilik),
          karyawan_id: String(r.karyawan_id),
          nama_barang: String(r.nama_barang),
          harga: Number(r.harga),
          dibuat_pada: String(r.dibuat_pada),
        })),
      )
    })()
  }, [memuatDaftar])

  useEffect(() => {
    let aktif = true
    setMemuatKelompok(true)
    setPesanBacaKelompok(null)
    void (async () => {
      const akun = await supabase.auth.getUser()
      if (!aktif) return
      if (akun.error || !akun.data.user?.id) {
        setMemuatKelompok(false)
        setPesanBacaKelompok('Kelompok borongan gagal dimuat: akun aktif tidak ditemukan.')
        return
      }
      const pemilik = akun.data.user.id
      const [hasilKelompok, hasilAnggota, hasilMingguan, hasilMingguanAnggota] = await Promise.all([
        bacaSemua((dari, sampai) =>
          supabase
            .from('borongan_kelompok')
            .select('id,pemilik,nama')
            .eq('pemilik', pemilik)
            .order('nama', { ascending: true })
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaSemua((dari, sampai) =>
          supabase
            .from('borongan_kelompok_anggota')
            .select('id,pemilik,kelompok_id,nama,pemimpin,urutan')
            .eq('pemilik', pemilik)
            .order('urutan', { ascending: true })
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaSemua((dari, sampai) =>
          supabase
            .from('borongan_kelompok_mingguan')
            .select('id,pemilik,kelompok_id,mulai,selesai,total_pendapatan,total_hari')
            .eq('pemilik', pemilik)
            .order('mulai', { ascending: false })
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaSemua((dari, sampai) =>
          supabase
            .from('borongan_kelompok_mingguan_anggota')
            .select('id,pemilik,mingguan_id,nama,pemimpin,hari_masuk,upah,urutan,nama_barang,jumlah_barang,barang_items')
            .eq('pemilik', pemilik)
            .order('urutan', { ascending: true })
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
      ])
      if (!aktif) return
      const galat =
        hasilKelompok.error ?? hasilAnggota.error ?? hasilMingguan.error ?? hasilMingguanAnggota.error
      if (galat) {
        setMemuatKelompok(false)
        setPesanBacaKelompok(`Borongan kelompok gagal dimuat: ${pesanGalat(galat, 'baca')}`)
        return
      }
      const anggotaMentah = (hasilAnggota.data ?? []) as unknown as Record<string, unknown>[]
      setKelompokBorongan(
        ((hasilKelompok.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
          id: String(r.id),
          nama: String(r.nama),
          anggota: anggotaMentah
            .filter((a) => String(a.kelompok_id) === String(r.id))
            .map((a) => ({ nama: String(a.nama), pemimpin: a.pemimpin === true })),
        })),
      )
      const detailMentah = (hasilMingguanAnggota.data ?? []) as unknown as Record<string, unknown>[]
      setMingguanBorongan(
        ((hasilMingguan.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
          id: String(r.id),
          kelompokId: String(r.kelompok_id),
          mulai: String(r.mulai),
          selesai: String(r.selesai),
          totalPendapatan: Number(r.total_pendapatan),
          totalHari: Number(r.total_hari),
          anggota: detailMentah
            .filter((a) => String(a.mingguan_id) === String(r.id))
            .map((a) => {
              let barangItems: BarangMingguan[] = []
              if (Array.isArray(a.barang_items)) {
                barangItems = (a.barang_items as unknown[])
                  .filter((it): it is Record<string, unknown> => !!it && typeof it === 'object')
                  .map((it) => ({
                    nama: String(it.nama ?? '').trim(),
                    jumlah: Number(it.jumlah ?? 0),
                  }))
                  .filter((it) => it.nama !== '')
              }
              const namaBarang = a.nama_barang == null ? '' : String(a.nama_barang)
              const jumlahBarang = a.jumlah_barang == null ? 0 : Number(a.jumlah_barang)
              if (barangItems.length === 0 && namaBarang.trim() !== '') {
                barangItems = [{ nama: namaBarang, jumlah: Number.isFinite(jumlahBarang) ? jumlahBarang : 0 }]
              }
              return {
                nama: String(a.nama),
                pemimpin: a.pemimpin === true,
                hariMasuk: Number(a.hari_masuk),
                upah: Number(a.upah),
                namaBarang,
                jumlahBarang,
                barangItems,
              }
            }),
        })),
      )
      setMemuatKelompok(false)
    })()
    return () => {
      aktif = false
    }
  }, [penandaKelompok])

  useEffect(() => {
    if (kelompokBorongan.length === 0) {
      if (kelompokDipilihId) setKelompokDipilihId('')
      return
    }
    if (!kelompokBorongan.some((g) => g.id === kelompokDipilihId)) {
      setKelompokDipilihId(kelompokBorongan[0].id)
    }
  }, [kelompokBorongan, kelompokDipilihId])

  const kelompokAktif = useMemo(
    () => kelompokBorongan.find((g) => g.id === kelompokDipilihId) ?? null,
    [kelompokBorongan, kelompokDipilihId],
  )
  const mingguMulai = bulanGajian ? `${bulanGajian}-01` : ''
  const mingguSelesai = mingguMulai ? akhirBulan(mingguMulai) : ''
  const jumlahHariMingguan = jumlahHariTanggal(mingguMulai, mingguSelesai)
  const mingguanAktif = useMemo(
    () => mingguanBorongan.find((m) => m.kelompokId === kelompokDipilihId && m.mulai === mingguMulai) ?? null,
    [mingguanBorongan, kelompokDipilihId, mingguMulai],
  )
  const riwayatMingguan = useMemo(
    () =>
      mingguanBorongan
        .filter((m) => m.kelompokId === kelompokDipilihId)
        .slice()
        .sort((a, b) => b.mulai.localeCompare(a.mulai)),
    [mingguanBorongan, kelompokDipilihId],
  )

  useEffect(() => {
    if (!kelompokAktif) {
      setHariMasukMingguan({})
      setPendapatanMingguan({})
      setBarangItemsMingguan({})
      return
    }
    const petaHari: Record<string, string> = {}
    const petaUang: Record<string, string> = {}
    const petaItems: Record<string, { nama: string; jumlah: string }[]> = {}
    for (const anggota of kelompokAktif.anggota) {
      const tersimpan = mingguanAktif?.anggota.find(
        (a) => kunciNama(a.nama) === kunciNama(anggota.nama),
      )
      const kunci = kunciNama(anggota.nama)
      petaHari[kunci] = tersimpan ? String(tersimpan.hariMasuk) : ''
      petaUang[kunci] = tersimpan ? String(tersimpan.upah) : ''
      const items = tersimpan?.barangItems?.length
        ? tersimpan.barangItems
        : tersimpan?.namaBarang
          ? [{ nama: tersimpan.namaBarang, jumlah: tersimpan.jumlahBarang }]
          : []
      petaItems[kunci] = items.map((it) => ({
        nama: it.nama,
        jumlah: it.jumlah > 0 ? String(it.jumlah) : '',
      }))
    }
    setHariMasukMingguan(petaHari)
    setPendapatanMingguan(petaUang)
    setBarangItemsMingguan(petaItems)
    if (mingguanAktif) {
      setBulanGajian(mingguanAktif.mulai.slice(0, 7))
    }
  }, [kelompokAktif, mingguanAktif])

  function bukaFormKelompokBaru() {
    setFormKelompokId(null)
    setFormKelompokNama('')
    setFormKelompokAnggota([{ nama: '', pemimpin: true }, { nama: '', pemimpin: false }])
    setPesanKelompok(null)
    setFormKelompokTerbuka(true)
  }

  function bukaFormKelompokUbah(g: KelompokBorongan) {
    setFormKelompokId(g.id)
    setFormKelompokNama(g.nama)
    setFormKelompokAnggota(
      g.anggota.length > 0 ? g.anggota.map((a) => ({ ...a })) : [{ nama: '', pemimpin: true }],
    )
    setPesanKelompok(null)
    setFormKelompokTerbuka(true)
  }

  function tutupFormKelompok() {
    setFormKelompokTerbuka(false)
    setFormKelompokId(null)
    setPesanKelompok(null)
  }

  function ubahFormAnggota(index: number, nama: string) {
    setFormKelompokAnggota((daftar) => daftar.map((a, i) => (i === index ? { ...a, nama } : a)))
  }

  function pilihLeader(index: number) {
    setFormKelompokAnggota((daftar) => daftar.map((a, i) => ({ ...a, pemimpin: i === index })))
  }

  function tambahFormAnggota() {
    setFormKelompokAnggota((daftar) => [...daftar, { nama: '', pemimpin: false }])
  }

  function hapusFormAnggota(index: number) {
    setFormKelompokAnggota((daftar) => {
      const sisa = daftar.filter((_, i) => i !== index)
      if (sisa.length === 0) return [{ nama: '', pemimpin: true }]
      if (!sisa.some((a) => a.pemimpin)) return sisa.map((a, i) => ({ ...a, pemimpin: i === 0 }))
      return sisa
    })
  }

  async function simpanKelompok(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (menyimpanKelompok) return
    setPesanKelompok(null)
    const nama = formKelompokNama.trim()
    if (!nama) return setPesanKelompok('Isi nama kelompok.')
    if (formKelompokAnggota.length === 0) return setPesanKelompok('Tambahkan minimal satu anggota kelompok.')
    const anggota = formKelompokAnggota.map((a) => ({ nama: a.nama.trim(), pemimpin: a.pemimpin }))
    if (anggota.some((a) => !a.nama)) {
      return setPesanKelompok('Isi nama semua anggota atau hapus baris yang kosong.')
    }
    const kunci = new Set<string>()
    for (const a of anggota) {
      const k = kunciNama(a.nama)
      if (kunci.has(k)) return setPesanKelompok(`Nama anggota "${a.nama}" tercatat lebih dari sekali.`)
      kunci.add(k)
    }
    if (anggota.filter((a) => a.pemimpin).length !== 1) {
      return setPesanKelompok('Pilih satu anggota sebagai leader kelompok.')
    }
    if (formKelompokId && !izinMaster(peran)) {
      setMinta({
        tabel: 'borongan_kelompok',
        barisId: formKelompokId,
        aksi: 'ubah',
        usulan: { nama, anggota },
        ringkas: `kelompok “${nama}”`,
        judul: 'Minta izin mengubah kelompok borongan',
      })
      return
    }
    setMenyimpanKelompok(true)
    const hasil = await supabase.rpc('simpan_borongan_kelompok', {
      p_id: formKelompokId,
      p_nama: nama,
      p_anggota: anggota,
    })
    setMenyimpanKelompok(false)
    if (hasil.error) return setPesanKelompok(`Kelompok gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
    const idTersimpan =
      hasil.data && typeof hasil.data === 'object' && 'id' in hasil.data
        ? String((hasil.data as { id: unknown }).id)
        : formKelompokId
    if (idTersimpan) setKelompokDipilihId(idTersimpan)
    setFormKelompokTerbuka(false)
    setFormKelompokId(null)
    setPesanKelompok(`Kelompok ${nama} tersimpan.`)
    setPenandaKelompok((n) => n + 1)
  }

  async function hapusKelompok(g: KelompokBorongan) {
    if (menyimpanKelompok) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'borongan_kelompok',
        barisId: g.id,
        aksi: 'hapus',
        ringkas: `kelompok “${g.nama}”`,
        judul: 'Minta izin menghapus kelompok borongan',
      })
      return
    }
    if (!window.confirm(`Hapus kelompok ${g.nama}?`)) return
    setPesanKelompok(null)
    setMenyimpanKelompok(true)
    const hasil = await supabase.rpc('hapus_borongan_kelompok', { p_id: g.id })
    setMenyimpanKelompok(false)
    if (hasil.error) return setPesanKelompok(`Kelompok gagal dihapus: ${pesanGalat(hasil.error, 'tulis')}`)
    setFormKelompokTerbuka(false)
    setDetailMingguanId(null)
    setPesanKelompok(`Kelompok ${g.nama} dihapus.`)
    setPenandaKelompok((n) => n + 1)
  }

  function hargaUntukAnggota(namaAnggota: string, namaBarang: string): number | null {
    const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(namaAnggota))
    if (!pegawai) return null
    const h = semuaHarga.find(
      (x) => x.karyawan_id === pegawai.id && kunciNama(x.nama_barang) === kunciNama(namaBarang),
    )
    return h ? h.harga : null
  }

  function hitungUpahItems(namaAnggota: string, items: { nama: string; jumlah: string }[]): number | null {
    let total = 0
    let ada = false
    for (const it of items) {
      const nm = it.nama.trim()
      if (nm === '') continue
      const harga = hargaUntukAnggota(namaAnggota, nm)
      if (harga === null) return null
      const jt = it.jumlah.trim()
      const j = jt === '' ? 0 : Number(jt)
      if (!Number.isFinite(j) || j < 0) return null
      total += j * harga
      ada = true
    }
    return ada ? Math.round(total * 100) / 100 : null
  }

  function setItemMingguan(namaAnggota: string, daftar: { nama: string; jumlah: string }[]) {
    const k = kunciNama(namaAnggota)
    setBarangItemsMingguan((lama) => ({ ...lama, [k]: daftar }))
    const total = hitungUpahItems(namaAnggota, daftar)
    if (total !== null) {
      setPendapatanMingguan((lama) => ({ ...lama, [k]: String(total) }))
    }
  }

  function ubahItemMingguan(nama: string, index: number, patch: Partial<{ nama: string; jumlah: string }>) {
    const k = kunciNama(nama)
    const daftar = (barangItemsMingguan[k] ?? []).map((it, i) => (i === index ? { ...it, ...patch } : it))
    setItemMingguan(nama, daftar)
  }

  function tambahItemMingguan(nama: string) {
    const k = kunciNama(nama)
    const daftar = barangItemsMingguan[k] ?? []
    if (daftar.length >= 50) return
    setItemMingguan(nama, [...daftar, { nama: '', jumlah: '' }])
  }

  function hapusItemMingguan(nama: string, index: number) {
    const k = kunciNama(nama)
    const daftar = (barangItemsMingguan[k] ?? []).filter((_, i) => i !== index)
    setItemMingguan(nama, daftar)
  }

  async function simpanHargaAnggota(e: React.FormEvent<HTMLFormElement>, namaAnggota: string) {
    e.preventDefault()
    if (menyimpanHargaAnggota) return
    const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(namaAnggota))
    if (!pegawai) return setPesanHargaAnggota(`Karyawan ${namaAnggota} belum terdaftar.`)
    const namaBarang = formHargaAnggotaBarang.trim()
    if (!namaBarang) return setPesanHargaAnggota('Isi nama barang.')
    const harga = Number(formHargaAnggotaNominal.replace(',', '.'))
    if (!Number.isFinite(harga) || harga <= 0) {
      return setPesanHargaAnggota('Harga per barang harus lebih dari nol.')
    }
    if (
      semuaHarga.some(
        (h) => h.karyawan_id === pegawai.id && kunciNama(h.nama_barang) === kunciNama(namaBarang),
      )
    ) {
      return setPesanHargaAnggota(`Barang ${namaBarang} sudah ada. Hapus dulu bila ingin mengubah harga.`)
    }
    setMenyimpanHargaAnggota(true)
    setPesanHargaAnggota(null)
    const hasil = await supabase.rpc('simpan_karyawan_borongan_harga', {
      p_karyawan_id: pegawai.id,
      p_nama_barang: namaBarang,
      p_harga: harga,
    })
    setMenyimpanHargaAnggota(false)
    if (hasil.error) {
      return setPesanHargaAnggota(`Gagal menyimpan harga: ${pesanGalat(hasil.error, 'tulis')}`)
    }
    const r = hasil.data as Record<string, unknown>
    const baru: HargaBoronganKaryawan = {
      id: String(r.id),
      pemilik: String(r.pemilik),
      karyawan_id: String(r.karyawan_id),
      nama_barang: String(r.nama_barang),
      harga: Number(r.harga),
      dibuat_pada: String(r.dibuat_pada),
    }
    setSemuaHarga((semua) =>
      [...semua.filter((item) => item.id !== baru.id), baru].sort((a, b) =>
        a.nama_barang.localeCompare(b.nama_barang),
      ),
    )
    setHargaBorongan((semua) =>
      semua.some((item) => item.karyawan_id === baru.karyawan_id) || detailId === baru.karyawan_id
        ? [...semua.filter((item) => item.id !== baru.id), baru].sort((a, b) =>
            a.nama_barang.localeCompare(b.nama_barang),
          )
        : semua,
    )
    setFormHargaAnggotaBarang('')
    setFormHargaAnggotaNominal('')
    setPesanHargaAnggota(`Harga ${namaBarang} tersimpan.`)
  }

  async function hapusHargaAnggota(id: string) {
    if (menyimpanHargaAnggota) return
    if (!izinMaster(peran)) {
      const item = semuaHarga.find((h) => h.id === id)
      setMinta({
        tabel: 'karyawan_borongan_harga',
        barisId: id,
        aksi: 'hapus',
        ringkas: `harga borongan “${item?.nama_barang ?? 'barang'}”`,
        judul: 'Minta izin menghapus harga borongan',
      })
      return
    }
    setMenyimpanHargaAnggota(true)
    setPesanHargaAnggota(null)
    const hasil = await supabase.rpc('hapus_karyawan_borongan_harga', { p_id: id })
    setMenyimpanHargaAnggota(false)
    if (hasil.error) {
      return setPesanHargaAnggota(`Gagal menghapus harga: ${pesanGalat(hasil.error, 'tulis')}`)
    }
    setSemuaHarga((semua) => semua.filter((item) => item.id !== id))
    setHargaBorongan((semua) => semua.filter((item) => item.id !== id))
  }

  function pilihKelompok(id: string) {
    setKelompokDipilihId(id)
    setDetailMingguanId(null)
    setPesanMingguan(null)
    setAturHargaAnggota(null)
  }

  async function simpanMingguan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (menyimpanMingguan || !kelompokAktif) return
    setPesanMingguan(null)
    if (!bulanGajian) {
      return setPesanMingguan('Pilih bulan gajian.')
    }
    const jumlahHari = jumlahHariTanggal(mingguMulai, mingguSelesai)
    if (!jumlahHari) return setPesanMingguan('Bulan gajian tidak valid.')
    const anggota: {
      nama: string
      hari_masuk: number
      upah: number
      barang: string
      jumlah: number
      items: { nama: string; jumlah: string }[]
    }[] = []
    for (const a of kelompokAktif.anggota) {
      const hari = hariMasukValid(hariMasukMingguan[kunciNama(a.nama)] ?? '', jumlahHari)
      if (hari === null) {
        return setPesanMingguan(`Hari masuk ${a.nama} harus bilangan bulat 0 sampai ${jumlahHari}.`)
      }
      const itemsMentah = barangItemsMingguan[kunciNama(a.nama)] ?? []
      if (itemsMentah.length > 50) {
        return setPesanMingguan(`Barang ${a.nama} maksimal 50 baris.`)
      }
      const items: { nama: string; jumlah: string }[] = []
      for (const it of itemsMentah) {
        const nm = (it.nama ?? '').trim()
        const jt = (it.jumlah ?? '').trim()
        if (nm === '' && jt === '') continue
        if (nm === '') return setPesanMingguan(`Isi nama barang ${a.nama}.`)
        if (hargaUntukAnggota(a.nama, nm) === null) {
          return setPesanMingguan(`Harga barang ${nm} untuk ${a.nama} belum diatur. Tekan Atur harga.`)
        }
        const ja = jt === '' ? 0 : Number(jt)
        if (!Number.isFinite(ja) || ja < 0) {
          return setPesanMingguan(`Jumlah barang ${a.nama} harus angka 0 atau lebih.`)
        }
        if (Math.round(ja * 100) / 100 !== ja) {
          return setPesanMingguan(`Jumlah barang ${a.nama} maksimal dua angka desimal.`)
        }
        items.push({ nama: nm, jumlah: jt === '' ? '0' : jt })
      }
      let upahAngka: number
      if (items.length > 0) {
        const hitung = hitungUpahItems(a.nama, items)
        if (hitung === null) {
          return setPesanMingguan(`Lengkapi barang dan jumlah ${a.nama}.`)
        }
        upahAngka = hitung
      } else {
        const upahTeks = (pendapatanMingguan[kunciNama(a.nama)] ?? '').trim()
        upahAngka = upahTeks === '' ? 0 : Number(upahTeks)
        if (!Number.isFinite(upahAngka) || upahAngka < 0) {
          return setPesanMingguan(`Pendapatan ${a.nama} harus angka 0 atau lebih.`)
        }
        if (Math.round(upahAngka * 100) / 100 !== upahAngka) {
          return setPesanMingguan(`Pendapatan ${a.nama} maksimal dua angka desimal.`)
        }
      }
      const pertama = items[0]
      anggota.push({
        nama: a.nama,
        hari_masuk: hari,
        upah: upahAngka,
        barang: pertama?.nama ?? '',
        jumlah: pertama ? Number(pertama.jumlah) : 0,
        items,
      })
    }
    const totalHari = anggota.reduce((n, a) => n + a.hari_masuk, 0)
    const totalUang = anggota.reduce((n, a) => n + a.upah, 0)
    if (totalHari <= 0) return setPesanMingguan('Isi hari masuk minimal satu anggota.')
    if (totalUang <= 0) return setPesanMingguan('Isi pendapatan lebih dari nol.')
    setMenyimpanMingguan(true)
    const hasil = await supabase.rpc('simpan_borongan_kelompok_mingguan', {
      p_kelompok_id: kelompokAktif.id,
      p_mulai: mingguMulai,
      p_selesai: mingguSelesai,
      p_anggota: anggota,
    })
    setMenyimpanMingguan(false)
    if (hasil.error) {
      return setPesanMingguan(`Borongan kelompok gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
    }
    setPesanMingguan(
      `Borongan ${kelompokAktif.nama} bulan ${labelBulan(mingguMulai)} tersimpan.`,
    )
    setPenandaKelompok((n) => n + 1)
  }

  async function hapusMingguan(m: MingguanBorongan) {
    if (menyimpanMingguan) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'borongan_kelompok_mingguan',
        barisId: m.id,
        aksi: 'hapus',
        ringkas: `borongan ${labelBulan(m.mulai)}`,
        judul: 'Minta izin menghapus borongan mingguan',
      })
      return
    }
    if (!window.confirm(`Hapus catatan borongan ${labelBulan(m.mulai)}?`)) return
    setPesanMingguan(null)
    setMenyimpanMingguan(true)
    const hasil = await supabase.rpc('hapus_borongan_kelompok_mingguan', { p_id: m.id })
    setMenyimpanMingguan(false)
    if (hasil.error) return setPesanMingguan(`Catatan gagal dihapus: ${pesanGalat(hasil.error, 'tulis')}`)
    setDetailMingguanId(null)
    setPesanMingguan('Catatan borongan kelompok dihapus.')
    setPenandaKelompok((n) => n + 1)
  }

  useEffect(() => {
    if (memuatDaftar || memuatTanggal) return
    const tersimpan = new Map(absensiTanggal.map((r) => [kunciNama(r.nama), r]))
    const jamTersimpan = muatSimpanan().catatan[tanggal] ?? {}
    setBaris(
      karyawan
        .filter((item) => item.jenis !== 'borongan')
        .map((item) => {
        const catatan = tersimpan.get(kunciNama(item.nama))
        const jam = jamTersimpan[item.id]
        const jamSetelan =
          item.jam_masuk && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.jam_masuk) ? item.jam_masuk : ''
        const masukTersimpan =
          catatan?.status === 'hadir' && catatan.jam_masuk ? catatan.jam_masuk.slice(0, 5) : ''
        return {
          karyawanId: item.id,
          nama: item.nama,
          jenis: item.jenis,
          isSupir: item.is_supir ?? false,
          jamMasukKaryawan: item.jam_masuk,
          shift: jam?.shift ?? 'pagi',
          masuk: masukTersimpan || jam?.masuk || jamSetelan,
          keluar: jam?.keluar ?? '',
          lembur:
            catatan?.status === 'hadir' && catatan.jam_lembur ? String(catatan.jam_lembur) : '',
          status: catatan?.status ?? '',
          keterangan: catatan?.keterangan ?? '',
          jenisHari: (catatan?.jenis_hari ?? '') as BarisAbsensi['jenisHari'],
          supirHarian: catatan?.status === 'hadir' && catatan.is_supir,
          uangMakan: item.uang_makan,
        }
      }),
    )
  }, [absensiTanggal, karyawan, memuatDaftar, memuatTanggal, tanggal])

  useEffect(() => {
    const simpanan = muatSimpanan()
    simpanSimpanan({ ...simpanan, shift: pengaturanShift })
  }, [pengaturanShift])

  function ubahBaris(karyawanId: string, ubah: Partial<BarisAbsensi>) {
    setBaris((semua) =>
      semua.map((item) => (item.karyawanId === karyawanId ? { ...item, ...ubah } : item)),
    )
  }

  function ubahMasuk(item: BarisAbsensi, masuk: boolean) {
    if (!masuk) {
      ubahBaris(item.karyawanId, {
        status: '',
        keterangan: '',
        lembur: '',
        masuk: '',
        keluar: '',
        supirHarian: false,
      })
      return
    }
    const jam = pengaturanShift[item.shift]
    const jamSetelan =
      item.jamMasukKaryawan && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.jamMasukKaryawan)
        ? item.jamMasukKaryawan
        : ''
    ubahBaris(item.karyawanId, {
      status: 'hadir',
      keterangan: '',
      masuk: item.masuk || jamSetelan || jam.mulai,
      keluar: item.keluar || jam.selesai,
    })
  }

  function centangSemua() {
    setBaris((semua) =>
      semua.map((item) => {
        const jam = pengaturanShift[item.shift]
        const jamSetelan =
          item.jamMasukKaryawan && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.jamMasukKaryawan)
            ? item.jamMasukKaryawan
            : ''
        return {
          ...item,
          status: 'hadir',
          keterangan: '',
          masuk: item.masuk || jamSetelan || jam.mulai,
          keluar: item.keluar || jam.selesai,
        }
      }),
    )
  }

  function barisBoronganTampil(karyawanId: string) {
    const isi = boronganHarian[[tanggal, karyawanId].join('|')]
    return isi && isi.length > 0 ? isi : [{ barangId: '', jumlah: '' }]
  }

  function ubahBoronganHarian(
    karyawanId: string,
    index: number,
    bagian: 'barangId' | 'jumlah',
    nilai: string,
  ) {
    setBoronganHarian((lama) => {
      const kunci = [tanggal, karyawanId].join('|')
      const isi = lama[kunci]
      const daftar = isi && isi.length > 0 ? isi : [{ barangId: '', jumlah: '' }]
      return {
        ...lama,
        [kunci]: daftar.map((baris, i) => {
          if (i !== index) return baris
          if (bagian === 'barangId') {
            return { ...baris, barangId: nilai, jumlah: nilai ? baris.jumlah : '' }
          }
          return { ...baris, jumlah: nilai }
        }),
      }
    })
  }

  function tambahBarisBorongan(karyawanId: string) {
    setBoronganHarian((lama) => {
      const kunci = [tanggal, karyawanId].join('|')
      const isi = lama[kunci]
      const daftar = isi && isi.length > 0 ? isi : [{ barangId: '', jumlah: '' }]
      return { ...lama, [kunci]: [...daftar, { barangId: '', jumlah: '' }] }
    })
  }

  function hapusBarisBorongan(karyawanId: string, index: number) {
    setBoronganHarian((lama) => {
      const kunci = [tanggal, karyawanId].join('|')
      const isi = lama[kunci]
      const daftar = isi && isi.length > 0 ? isi : [{ barangId: '', jumlah: '' }]
      const sisa = daftar.filter((_, i) => i !== index)
      return { ...lama, [kunci]: sisa.length > 0 ? sisa : [{ barangId: '', jumlah: '' }] }
    })
  }

  function hasilBorongan(karyawanId: string, tanggalCatatan: string) {
    const isi = boronganHarian[[tanggalCatatan, karyawanId].join('|')] ?? []
    const rincian: { namaBarang: string; jumlah: number; harga: number; hasil: number }[] = []
    for (const baris of isi) {
      if (!baris.barangId) continue
      const harga = semuaHarga.find(
        (h) => h.karyawan_id === karyawanId && h.id === baris.barangId,
      )
      const jumlah = Number(baris.jumlah.replace(',', '.'))
      if (!harga || !Number.isFinite(jumlah) || jumlah <= 0) continue
      rincian.push({
        namaBarang: harga.nama_barang,
        jumlah,
        harga: harga.harga,
        hasil: jumlah * harga.harga,
      })
    }
    return rincian.length > 0 ? rincian : null
  }

  function hasilBoronganCatatan(r: CatatanAbsensi, karyawanId: string) {
    const rincian: { namaBarang: string; jumlah: number; harga: number; hasil: number }[] = []
    for (const item of r.borongan_item) {
      if (item.jumlah === null || item.jumlah <= 0) continue
      const hargaSekarang = item.hargaId
        ? semuaHarga.find((h) => h.id === item.hargaId && h.karyawan_id === karyawanId)
        : undefined
      const namaBarang = hargaSekarang?.nama_barang ?? item.namaBarang
      const harga = hargaSekarang?.harga ?? item.harga
      if (!namaBarang || harga === null) continue
      rincian.push({ namaBarang, jumlah: item.jumlah, harga, hasil: item.jumlah * harga })
    }
    return rincian
  }

  function eksporCsvRekap() {
    try {
      const rincian = rekapAbsensi
        .slice()
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.nama.localeCompare(b.nama))
        .map((r) => {
          const jamKerja =
            r.jam_masuk && r.jam_keluar
              ? hitungJamKerja(r.jam_masuk.slice(0, 5), r.jam_keluar.slice(0, 5))
              : null
          const setengahHariIni =
            r.status === 'hadir' && jamKerja !== null && jamKerja < JAM_KERJA_PENUH
          const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(r.nama))
          const hariBorongan =
            r.status === 'hadir' &&
            (r.jenis_hari === 'borongan' ||
              pegawai?.jenis === 'borongan' ||
              r.borongan_item.length > 0)
          const hasil = hariBorongan && pegawai ? hasilBoronganCatatan(r, pegawai.id) : []
          const teksHasil = hariBorongan
            ? hasil.length === 0
              ? 'Tanpa barang dikerjakan'
              : hasil
                  .map(
                    (h) =>
                      `${h.namaBarang} ${h.jumlah} x Rp.${h.harga} = Rp.${h.hasil}`,
                  )
                  .join('; ')
            : ''
          return {
            tanggal: r.tanggal,
            nama: r.nama,
            status: STATUS_ABSENSI_KARYAWAN.find((s) => s.id === r.status)?.label ?? r.status,
            jamMasuk: r.jam_masuk ? r.jam_masuk.slice(0, 5) : '',
            jamKeluar: r.jam_keluar ? r.jam_keluar.slice(0, 5) : '',
            jamKerja,
            setengahHari: setengahHariIni,
            supir: r.status === 'hadir' && r.is_supir,
            uangMakan: pegawai?.uang_makan ?? 0,
            borongan: teksHasil,
            jamLembur: r.jam_lembur,
            nominalLembur: r.nominal_lembur,
            keterangan: r.keterangan ?? '',
          }
        })
      const ringkasan = rekapPerKaryawan.map((item) => ({
        nama: item.nama,
        hadir: item.hadir,
        telat: item.telat,
        setengah: item.setengah,
        izin: item.izin,
        tanpa: item.tanpa,
        tidak: item.tidak,
        total: item.total,
        hariSupir: item.hariSupir,
        uangMakan: item.uangMakan,
        upah: item.upah,
        lembur: item.lembur,
      }))
      const csv = buatCsvRekapAbsensi(
        rincian,
        ringkasan,
        rekapTotal.upah,
        rekapTotal.lembur,
        `${rekapMulai} s/d ${rekapSelesai}`,
      )
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const tautan = document.createElement('a')
      tautan.href = url
      tautan.download = `rekap-absensi-${rekapMulai}-${rekapSelesai}.csv`
      tautan.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setPesanEksporRekap(null)
    } catch {
      setPesanEksporRekap('File rekap gagal dibuat. Coba unduh lagi.')
    }
  }

  function ubahShift(item: BarisAbsensi, shift: ShiftHarian) {
    const jam = pengaturanShift[shift]
    ubahBaris(item.karyawanId, {
      shift,
      masuk: item.masuk || jam.mulai,
      keluar: item.keluar || jam.selesai,
    })
  }

  function ubahShiftPengaturan(shift: ShiftHarian, bagian: 'mulai' | 'selesai', nilai: string) {
    setPengaturanShift((semua) => ({ ...semua, [shift]: { ...semua[shift], [bagian]: nilai } }))
  }

  async function simpanKaryawan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (menyimpan || memuatDaftar) {
      setPesan('Daftar karyawan sedang dimuat, tunggu sebentar lalu coba lagi.')
      return
    }
    setPesan(null)
    if (pesanBacaDaftar) return setPesan('Pastikan daftar karyawan berhasil dimuat.')

    const hasilNama = formKaryawan.id
      ? { nama: [formKaryawan.nama.trim()], namaGanda: [] }
      : pecahNamaKaryawan(formKaryawan.nama)
    if (hasilNama.nama.length === 0) return setPesan('Tulis satu atau beberapa nama, satu nama per baris.')
    if (hasilNama.namaGanda.length > 0) {
      return setPesan(`Nama muncul lebih dari sekali: ${hasilNama.namaGanda.join(', ')}.`)
    }
    const terlaluPanjang = hasilNama.nama.find((nama) => nama.length > 200)
    if (terlaluPanjang) return setPesan(`Nama "${terlaluPanjang}" maksimal 200 karakter.`)
    if (formKaryawan.noRekening.trim() && !formKaryawan.namaBank.trim()) {
      return setPesan('Isi nama bank untuk nomor rekening.')
    }
    const nama = hasilNama.nama[0]
    const namaSudahAda = hasilNama.nama.filter((nama) =>
      karyawan.some(
        (item) =>
          item.id !== formKaryawan.id &&
          kunciNama(item.nama) === kunciNama(nama),
      ),
    )
    if (namaSudahAda.length > 0) {
      return setPesan(`Nama sudah ada di daftar: ${namaSudahAda.join(', ')}.`)
    }

    let gajiBulanan: number | null = null
    let hariKerja: number | null = null
    let tarifLembur: number | null = null
    let gajiHarian: number | null = null
    let upahSupir: number | null = null
    let uangMakan: number | null = null
    if (formKaryawan.jenis === 'bulanan') {
      gajiBulanan = Number(formKaryawan.gajiBulanan.replace(',', '.'))
      hariKerja = Number(formKaryawan.hariKerja)
      if (formKaryawan.tarifLemburPerJam.trim()) {
        tarifLembur = Number(formKaryawan.tarifLemburPerJam.replace(',', '.'))
        if (!Number.isFinite(tarifLembur) || tarifLembur <= 0 || tarifLembur > 999999999999.99) {
          return setPesan('Tarif lembur per jam harus lebih dari nol.')
        }
      }
      if (!Number.isFinite(gajiBulanan) || gajiBulanan <= 0 || gajiBulanan > 999999999999.99) {
        return setPesan('Gaji bulanan harus lebih dari nol.')
      }
      if (!Number.isSafeInteger(hariKerja) || hariKerja <= 0) {
        return setPesan('Hari kerja per bulan harus berupa bilangan bulat lebih dari nol.')
      }
    }
    if ((formKaryawan.jenis === 'harian' || formKaryawan.jenis === 'campuran') && formKaryawan.gajiHarian.trim()) {
      gajiHarian = Number(formKaryawan.gajiHarian.replace(',', '.'))
      if (!Number.isFinite(gajiHarian) || gajiHarian <= 0 || gajiHarian > 999999999999.99) {
        return setPesan('Gaji harian harus lebih dari nol.')
      }
    }
    if (formKaryawan.isSupir && formKaryawan.uangMakan.trim()) {
      uangMakan = Number(formKaryawan.uangMakan.replace(',', '.'))
      if (!Number.isFinite(uangMakan) || uangMakan < 0 || uangMakan > 999999999999.99) {
        return setPesan('Uang makan tidak valid.')
      }
    }
    if (formKaryawan.isSupir && formKaryawan.upahSupir.trim()) {
      upahSupir = Number(formKaryawan.upahSupir.replace(',', '.'))
      if (!Number.isFinite(upahSupir) || upahSupir <= 0 || upahSupir > 999999999999.99) {
        return setPesan('Gaji supir/kernet per hari harus lebih dari nol.')
      }
    }
    if (formKaryawan.jamMasuk.trim() && !/^([01]\d|2[0-3]):[0-5]\d$/.test(formKaryawan.jamMasuk.trim())) {
      return setPesan('Jam masuk harus berformat HH:MM.')
    }
    if (formKaryawan.tarifLemburPerJam.trim() && formKaryawan.jenis !== 'bulanan') {
      tarifLembur = Number(formKaryawan.tarifLemburPerJam.replace(',', '.'))
      if (!Number.isFinite(tarifLembur) || tarifLembur <= 0 || tarifLembur > 999999999999.99) {
        return setPesan('Tarif lembur per jam harus lebih dari nol.')
      }
    }

    function bacaPersen(teks: string) {
      const isi = teks.trim().replace(',', '.')
      if (isi === '') return 0
      if (!/^\d+(?:\.\d{1,3})?$/.test(isi)) return null
      const nilai = Number(isi)
      return Number.isFinite(nilai) && nilai >= 0 && nilai <= 100 ? nilai : null
    }
    const satuOrang = Boolean(formKaryawan.id) || hasilNama.nama.length === 1
    const persenRewardMk = satuOrang ? bacaPersen(formKaryawan.persenRewardMk) : 0
    const persenTunjanganDivisi = satuOrang ? bacaPersen(formKaryawan.persenTunjanganDivisi) : 0
    const persenGajiTk = satuOrang ? bacaPersen(formKaryawan.persenGajiTk) : 0
    if (persenRewardMk === null || persenTunjanganDivisi === null || persenGajiTk === null) {
      return setPesan('Persentase reward harus angka 0 sampai 100, maksimal tiga angka desimal.')
    }
    const tanggalMasuk = satuOrang ? formKaryawan.tanggalMasuk.trim() : ''
    if (tanggalMasuk && !/^\d{4}-\d{2}-\d{2}$/.test(tanggalMasuk)) {
      return setPesan('Tanggal masuk tidak valid.')
    }

    const karyawanLama = formKaryawan.id
      ? karyawan.find((item) => item.id === formKaryawan.id)
      : undefined
    if (formKaryawan.id && !izinMaster(peran)) {
      setMinta({
        tabel: 'karyawan',
        barisId: formKaryawan.id,
        aksi: 'ubah',
        usulan: {
          nama,
          jenis: formKaryawan.jenis,
          gaji_bulanan: gajiBulanan,
          hari_kerja_terjadwal: hariKerja,
          tarif_lembur_per_jam: tarifLembur,
          nik: formKaryawan.nik.trim() || null,
          no_rekening: formKaryawan.noRekening.trim() || null,
          nama_bank: formKaryawan.namaBank.trim() || null,
          atas_nama_rekening: formKaryawan.atasNamaRekening.trim() || null,
          foto_ktp: formKaryawan.fotoKtp || null,
          npwp: formKaryawan.npwp.trim() || null,
          bpjs: formKaryawan.bpjs.trim() || null,
          divisi: formKaryawan.divisi.trim() || null,
          gaji_harian: gajiHarian,
          is_supir: formKaryawan.isSupir,
          uang_makan: uangMakan,
          upah_supir: upahSupir,
          jam_masuk: formKaryawan.jamMasuk.trim() || null,
        },
        ringkas: `karyawan “${nama}”`,
        judul: 'Minta izin mengubah data karyawan',
      })
      return
    }
    setMenyimpan(true)
    const tersimpan: string[] = []
    const idTersimpan: string[] = []
    let gagal: {
      nama: string
      error: { message?: string | null; code?: string | null }
    } | null = null
    for (const nama of hasilNama.nama) {
      try {
        const hasil = await supabase.rpc('simpan_karyawan_dengan_tarif_lembur', {
          p_id: formKaryawan.id,
          p_nama: nama,
          p_jenis: formKaryawan.jenis,
          p_gaji_bulanan: gajiBulanan,
          p_hari_kerja_terjadwal: hariKerja,
          p_tarif_lembur_per_jam: tarifLembur,
          p_divisi: (formKaryawan.id || hasilNama.nama.length === 1) ? (formKaryawan.divisi || null) : null,
          p_gaji_harian: (formKaryawan.id || hasilNama.nama.length === 1) ? gajiHarian : null,
          p_is_supir: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.isSupir : false,
          p_uang_makan: (formKaryawan.id || hasilNama.nama.length === 1) ? uangMakan : null,
          p_upah_supir: (formKaryawan.id || hasilNama.nama.length === 1) ? upahSupir : null,
          p_jam_masuk: (formKaryawan.id || hasilNama.nama.length === 1) ? (formKaryawan.jamMasuk.trim() || null) : null,
          p_nik: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.nik : null,
          p_no_rekening: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.noRekening : null,
          p_nama_bank: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.namaBank : null,
          p_atas_nama_rekening: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.atasNamaRekening : null,
          p_foto_ktp: (formKaryawan.id || hasilNama.nama.length === 1) ? (formKaryawan.fotoKtp || null) : null,
          p_npwp: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.npwp : null,
          p_bpjs: (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.bpjs : null,
          p_tanggal_masuk: satuOrang ? tanggalMasuk : null,
          p_persen_reward_mk: satuOrang ? persenRewardMk : 0,
          p_persen_tunjangan_divisi: satuOrang ? persenTunjanganDivisi : 0,
          p_persen_gaji_tk: satuOrang ? persenGajiTk : 0,
        })
        if (hasil.error) {
          gagal = { nama, error: hasil.error }
          break
        }
        const idBaruKaryawan = (hasil.data as { id?: unknown } | null)?.id
        if (idBaruKaryawan !== undefined && idBaruKaryawan !== null) {
          idTersimpan.push(String(idBaruKaryawan))
        }
        tersimpan.push(nama)
      } catch (error) {
        gagal = {
          nama,
          error: { message: error instanceof Error ? error.message : String(error) },
        }
        break
      }
    }
    setMenyimpan(false)
    const fotoWebp = (formKaryawan.id || hasilNama.nama.length === 1) ? formKaryawan.fotoKtp : ''
    if (!gagal && fotoWebp && idTersimpan.length === 1) {
      const namuFoto = (window as { namuFoto?: { simpan?: (kode: string, urutan: number, dataUrl: string) => Promise<unknown> } }).namuFoto
      if (namuFoto?.simpan) {
        try {
          await namuFoto.simpan(idTersimpan[0], 1, fotoWebp)
        } catch {
          // Foto tetap tersimpan sebagai WebP di data; unggah ulang nanti.
        }
      }
    }

    if (gagal) {
      if (!formKaryawan.id) {
        const sisa = hasilNama.nama.filter((nama) => !tersimpan.includes(nama))
        setFormKaryawan((form) => ({ ...form, nama: sisa.join('\n') }))
      }
      await muatDaftar()
      const jumlahTersimpan = tersimpan.length
      const awalPesan = jumlahTersimpan > 0 ? `${jumlahTersimpan} nama sudah tersimpan. ` : ''
      setPesan(
        `${awalPesan}${gagal.nama} gagal disimpan: ${pesanGalat(gagal.error, 'tulis')} Nama yang belum tersimpan tetap ada di isian.`,
      )
      return
    }

    if (karyawanLama && kunciNama(karyawanLama.nama) !== kunciNama(nama)) {
      setAbsensiTanggal((semua) =>
        semua.map((item) =>
          kunciNama(item.nama) === kunciNama(karyawanLama.nama) ? { ...item, nama } : item,
        ),
      )
    }
    setFormTerbuka(false)
    setFormKaryawan(formKaryawanKosong())
    setDetailId(formKaryawan.id ? idTersimpan[0] ?? null : null)
    const termuat = await muatDaftar()
    if (formKaryawan.id) {
      setPesan(termuat ? `Data ${nama} tersimpan.` : `Data ${nama} tersimpan, tetapi daftar belum bisa dimuat ulang.`)
    } else {
      setPesan(
        termuat
          ? `${tersimpan.length} karyawan ditambahkan.`
          : `${tersimpan.length} karyawan tersimpan, tetapi daftar belum bisa dimuat ulang.`,
      )
    }
  }

  async function ubahStatusSupir(item: Karyawan, aktif: boolean) {
    if (menyimpanSupir || menyimpan) return
    setPesan(null)
    if (aktif && !(item.uang_makan !== null && item.uang_makan > 0)) {
      ubahKaryawan(item)
      setPesan('Isi Uang makan, lalu simpan untuk mengaktifkan Supir/kernet.')
      return
    }
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'karyawan',
        barisId: item.id,
        aksi: 'ubah',
        usulan: usulanKaryawan(item, { is_supir: aktif }),
        ringkas: `status supir/kernet “${item.nama}”`,
        judul: 'Minta izin mengubah status supir/kernet',
      })
      return
    }
    setMenyimpanSupir(true)
    const hasil = await supabase.rpc('simpan_karyawan_dengan_tarif_lembur', {
      p_id: item.id,
      p_nama: item.nama,
      p_jenis: item.jenis,
      p_gaji_bulanan: item.jenis === 'bulanan' ? item.gaji_bulanan : null,
      p_hari_kerja_terjadwal: item.jenis === 'bulanan' ? item.hari_kerja_terjadwal : null,
      p_tarif_lembur_per_jam: item.tarif_lembur_per_jam,
      p_nik: item.nik,
      p_no_rekening: item.no_rekening,
      p_nama_bank: item.nama_bank,
      p_atas_nama_rekening: item.atas_nama_rekening,
      p_foto_ktp: item.foto_ktp,
      p_npwp: item.npwp,
      p_bpjs: item.bpjs,
      p_divisi: item.divisi,
      p_gaji_harian: item.gaji_harian,
      p_is_supir: aktif,
      p_uang_makan: item.uang_makan,
      p_upah_supir: item.upah_supir,
      p_jam_masuk: item.jam_masuk,
    })
    if (hasil.error) {
      setMenyimpanSupir(false)
      setPesan(`Status supir/kernet gagal diubah: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    const termuat = await muatDaftar()
    setMenyimpanSupir(false)
    if (!termuat) {
      setPesan(`Status supir/kernet ${item.nama} tersimpan, tetapi daftar belum bisa dimuat ulang.`)
      return
    }
    setPesan(
      aktif
        ? `${item.nama} sekarang bertanda Supir/kernet.`
        : `${item.nama} tidak lagi bertanda Supir/kernet.`,
    )
  }

  async function simpanAbsensi() {
    if (menyimpan || memuatDaftar || memuatTanggal) return
    setPesan(null)
    if (pesanBacaDaftar || pesanBacaTanggal) return setPesan('Pastikan daftar karyawan dan absensi berhasil dimuat.')
    if (!tanggal) return setPesan('Tanggal absensi belum diisi.')
    if (baris.length === 0) return setPesan('Tambahkan karyawan pada daftar karyawan.')
    if (
      karyawan.some(
        (item) =>
          item.jenis === 'bulanan' &&
          (item.gaji_bulanan === null || item.hari_kerja_terjadwal === null),
      )
    ) {
      return setPesan('Lengkapi gaji dan hari kerja karyawan Bulanan sebelum mencatat absensi.')
    }

    const namaTercatat = new Set<string>()
    const daftar: {
      nama: string
      status: StatusAbsensiKaryawan
      keterangan: string | null
      jam_lembur: number
      jenis_hari: 'harian' | 'borongan' | null
      terlambat: boolean
      setengah_hari: boolean
      jam_masuk: string | null
      jam_keluar: string | null
      borongan_harga_id: string | null
      borongan_jumlah: number | null
      borongan_item: { borongan_harga_id: string; borongan_jumlah: number }[]
      is_supir: boolean
    }[] = []
    for (const item of baris) {
      if (item.status === '') continue
      const nama = item.nama.trim()
      if (!nama) return setPesan('Ada nama karyawan yang kosong di daftar.')
      if (nama.length > 200) return setPesan('Nama karyawan maksimal 200 karakter.')
      const kunci = kunciNama(nama)
      if (namaTercatat.has(kunci)) {
        return setPesan(`Nama karyawan "${nama}" tercatat lebih dari sekali pada tanggal ini.`)
      }
      namaTercatat.add(kunci)
      const pegawai = karyawan.find((p) => p.id === item.karyawanId)

      if (item.status !== 'hadir') {
        const label = STATUS_ABSENSI_KARYAWAN.find((status) => status.id === item.status)?.label
        daftar.push({
          nama,
          status: item.status,
          keterangan: item.keterangan.trim() || label || 'Tidak masuk',
          jam_lembur: 0,
          jenis_hari: null,
          terlambat: false,
          setengah_hari: false,
          jam_masuk: null,
          jam_keluar: null,
          borongan_harga_id: null,
          borongan_jumlah: null,
          borongan_item: [],
          is_supir: false,
        })
        continue
      }

      if (hitungJamKerja(item.masuk, item.keluar) === null) {
        return setPesan(`Isi jam masuk dan jam keluar ${nama}.`)
      }
      const jamLembur = angkaDesimal(item.lembur)
      if (jamLembur === null || jamLembur > 99999999.99) {
        return setPesan(`Jam lembur untuk ${nama} harus berupa angka dengan maksimal dua angka desimal.`)
      }
      if (pegawai?.jenis === 'campuran' && !item.jenisHari) {
        return setPesan(`Pilih jenis hari (harian/borongan) untuk ${nama} yang masuk.`)
      }
      if (jamLembur > 0 && (pegawai?.tarif_lembur_per_jam ?? null) === null) {
        return setPesan(`Atur tarif lembur per jam untuk ${nama} sebelum mengisi jam lembur.`)
      }
      const batasMasukSimpan =
        item.jamMasukKaryawan && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.jamMasukKaryawan)
          ? item.jamMasukKaryawan
          : pengaturanShift[item.shift].mulai
      const bolehBorongan =
        pegawai?.jenis === 'borongan' ||
        (pegawai?.jenis === 'campuran' && item.jenisHari === 'borongan')
      const isiBorongan = bolehBorongan
        ? boronganHarian[[tanggal, item.karyawanId].join('|')] ?? []
        : []
      const boronganItem: { borongan_harga_id: string; borongan_jumlah: number }[] = []
      for (const [index, barisBorongan] of isiBorongan.entries()) {
        const barangId = barisBorongan.barangId.trim()
        const jumlahTeks = barisBorongan.jumlah.trim()
        if (!barangId && !jumlahTeks) continue
        if (!barangId) {
          return setPesan(`Pilih barang borongan untuk ${nama} baris ${index + 1}, atau kosongkan jumlahnya.`)
        }
        const harga = semuaHarga.find(
          (h) => h.id === barangId && h.karyawan_id === item.karyawanId,
        )
        if (!harga) return setPesan(`Pilih barang borongan untuk ${nama}.`)
        const jumlah = angkaDesimal(jumlahTeks)
        if (jumlah === null || jumlah <= 0 || jumlah > 999999999999.99) {
          return setPesan(`Isi jumlah barang borongan ${harga.nama_barang} untuk ${nama} lebih dari nol.`)
        }
        if (boronganItem.some((b) => b.borongan_harga_id === harga.id)) {
          return setPesan(`Barang borongan ${harga.nama_barang} dipilih lebih dari sekali untuk ${nama}.`)
        }
        boronganItem.push({ borongan_harga_id: harga.id, borongan_jumlah: jumlah })
      }
      const utama = boronganItem[0]
      daftar.push({
        nama,
        status: 'hadir',
        keterangan: null,
        jam_lembur: jamLembur,
        jenis_hari: pegawai?.jenis === 'campuran' ? item.jenisHari || null : null,
        terlambat: jamTerlambat(item.masuk, batasMasukSimpan),
        jam_masuk: item.masuk || null,
        jam_keluar: item.keluar || null,
        setengah_hari: setengahHari(item),
        borongan_harga_id: utama?.borongan_harga_id ?? null,
        borongan_jumlah: utama?.borongan_jumlah ?? null,
        borongan_item: boronganItem,
        is_supir: item.supirHarian && item.uangMakan !== null,
      })
    }
    if (daftar.length === 0) {
      return setPesan('Centang karyawan yang masuk, atau pilih status tidak masuk minimal satu nama.')
    }

    setMenyimpan(true)
    const hasil = await supabase.rpc('catat_absensi_karyawan_banyak', {
      p_tanggal: tanggal,
      p_baris: daftar,
    })
    setMenyimpan(false)
    if (hasil.error) {
      setPesan(`Absensi gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    if (!Array.isArray(hasil.data) || hasil.data.length !== daftar.length) {
      setPesan('Absensi tersimpan, tetapi jawaban server belum lengkap. Muat ulang halaman untuk memastikan.')
      return
    }

    const tersimpan: CatatanAbsensi[] = hasil.data.map((r: Record<string, unknown>) => mapCatatan(r))
    const jamBaru: Record<string, CatatanJam> = {}
    for (const item of baris) {
      if (!item.masuk || !item.keluar) continue
      jamBaru[item.karyawanId] = { shift: item.shift, masuk: item.masuk, keluar: item.keluar }
    }
    const simpanan = muatSimpanan()
    simpanSimpanan({
      shift: pengaturanShift,
      catatan: { ...simpanan.catatan, [tanggal]: jamBaru },
    })

    setAbsensiTanggal(tersimpan)
    setPenandaRekap((n) => n + 1)
    setPesan(`${tersimpan.length} catatan absensi tersimpan.`)
  }

  const sedangMemuat = memuatDaftar || memuatTanggal
  const gajiBelumLengkap = karyawan.some(
    (item) =>
      item.jenis === 'bulanan' &&
      (item.gaji_bulanan === null || item.hari_kerja_terjadwal === null),
  )
  const jumlahNamaBaru = formKaryawan.id ? 0 : pecahNamaKaryawan(formKaryawan.nama).nama.length
  const daftarTersaring = useMemo(
    () => karyawan.filter((item) => cocokSaringan(item, cariDaftar, saringJenis)),
    [karyawan, cariDaftar, saringJenis],
  )
  const kunciCariAbsensi = cariAbsensi.trim().toLocaleLowerCase('id-ID')
  const barisTampil = useMemo(
    () =>
      kunciCariAbsensi.length >= 2
        ? baris.filter((item) => item.nama.toLocaleLowerCase('id-ID').includes(kunciCariAbsensi))
        : baris,
    [baris, kunciCariAbsensi],
  )
  const karyawanDetail = detailId ? karyawan.find((item) => item.id === detailId) ?? null : null
  const rewardTerkunci = Boolean(formKaryawan.id) && !izinMaster(peran)

  const rekapPerKaryawan = useMemo(
    () =>
      karyawan.map((item) => {
        const catatan = rekapAbsensi.filter((r) => kunciNama(r.nama) === kunciNama(item.nama))
        let hadir = 0
        let telat = 0
        let setengah = 0
        let izin = 0
        let tanpa = 0
        let tidak = 0
        let upahSen = 0
        let lemburSen = 0
        let uangMakanSen = 0
        let hariSupir = 0
        let upahBelumLengkap = false
        for (const r of catatan) {
          const jamKerjaHari =
            r.jam_masuk && r.jam_keluar
              ? hitungJamKerja(r.jam_masuk.slice(0, 5), r.jam_keluar.slice(0, 5))
              : null
          const hadirSetengah = r.status === 'hadir' && jamKerjaHari !== null && jamKerjaHari < JAM_KERJA_PENUH
          if (r.status === 'hadir') {
            hadir += 1
            if (r.terlambat) telat += 1
            if (hadirSetengah) setengah += 1
          } else if (r.status === 'izin_dibayar') {
            izin += 1
          } else if (r.status === 'tanpa_upah') {
            tanpa += 1
          } else if (r.status === 'tidak_dijadwalkan') {
            tidak += 1
          }
          lemburSen += Math.round((Number.isFinite(r.nominal_lembur) ? r.nominal_lembur : 0) * 100)
          if (r.status === 'hadir' && r.is_supir) {
            hariSupir += 1
            if (item.uang_makan !== null) uangMakanSen += Math.round(item.uang_makan * 100)
          }
          if (r.status !== 'hadir' && r.status !== 'izin_dibayar') continue
          const unit = hadirSetengah ? 50 : 100
          if (r.status === 'hadir' && r.is_supir && item.upah_supir !== null) {
            upahSen += Math.round((Math.round(item.upah_supir * 100) * unit) / 100)
            continue
          }
          const hariBorongan =
            r.status === 'hadir' &&
            (r.jenis_hari === 'borongan' || item.jenis === 'borongan' || r.borongan_item.length > 0)
          if (hariBorongan) {
            const hasil = hasilBoronganCatatan(r, item.id)
            upahSen += Math.round(hasil.reduce((akum, h) => akum + h.hasil, 0) * 100)
            continue
          }
          if (item.jenis === 'bulanan') {
            if (item.gaji_bulanan === null || item.hari_kerja_terjadwal === null || item.hari_kerja_terjadwal <= 0) {
              upahBelumLengkap = true
              continue
            }
            const unit = hadirSetengah ? 50 : 100
            upahSen += Math.round(
              (Math.round(item.gaji_bulanan * 100) * unit) / (100 * item.hari_kerja_terjadwal),
            )
          } else {
            if (item.gaji_harian === null) {
              upahBelumLengkap = true
              continue
            }
            const unit = hadirSetengah ? 50 : 100
            upahSen += Math.round((Math.round(item.gaji_harian * 100) * unit) / 100)
          }
        }
        return {
          id: item.id,
          nama: item.nama,
          jenis: item.jenis,
          kelompok: kelompokKaryawan(item.jenis, item.is_supir ?? false),
          hadir,
          telat,
          setengah,
          izin,
          tanpa,
          tidak,
          total: catatan.length,
          hariSupir,
          uangMakan: uangMakanSen / 100,
          upah: upahBelumLengkap ? null : (upahSen + uangMakanSen) / 100,
          lembur: lemburSen / 100,
        }
      })
      .sort(
        (a, b) =>
          URUTAN_KELOMPOK.indexOf(a.kelompok as (typeof URUTAN_KELOMPOK)[number]) -
            URUTAN_KELOMPOK.indexOf(b.kelompok as (typeof URUTAN_KELOMPOK)[number]) ||
          a.nama.localeCompare(b.nama),
      ),
    [karyawan, rekapAbsensi, semuaHarga],
  )
  const detailRekapKaryawan = detailRekapId
    ? rekapPerKaryawan.find((item) => item.id === detailRekapId) ?? null
    : null
  const rekapTotal = useMemo(
    () =>
      rekapPerKaryawan.reduce(
        (akum, item) => ({
          hadir: akum.hadir + item.hadir,
          telat: akum.telat + item.telat,
          setengah: akum.setengah + item.setengah,
          izin: akum.izin + item.izin,
          tanpa: akum.tanpa + item.tanpa,
          tidak: akum.tidak + item.tidak,
          total: akum.total + item.total,
          hariSupir: akum.hariSupir + item.hariSupir,
          uangMakan: akum.uangMakan + item.uangMakan,
          upah: item.upah === null && akum.upah === null ? null : (akum.upah ?? 0) + (item.upah ?? 0),
          lembur: akum.lembur + item.lembur,
        }),
        {
          hadir: 0,
          telat: 0,
          setengah: 0,
          izin: 0,
          tanpa: 0,
          tidak: 0,
          total: 0,
          hariSupir: 0,
          uangMakan: 0,
          upah: 0 as number | null,
          lembur: 0,
        },
      ),
    [rekapPerKaryawan],
  )
  const rekapBoronganPeriode = useMemo(() => {
    const namaPeta = new Map<string, string>()
    const hariPeta = new Map<string, number>()
    const itemPeta = new Map<string, Map<string, { namaBarang: string; jumlah: number; harga: number; hasil: number }>>()
    const totalPeta = new Map<string, number>()
    for (const r of rekapBoronganAbsensi) {
      if (r.status !== 'hadir') continue
      const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(r.nama))
      if (!pegawai) continue
      if (pegawai.jenis !== 'borongan') continue
      const hasil = hasilBoronganCatatan(r, pegawai.id)
      if (hasil.length === 0) continue
      const kunci = kunciNama(r.nama)
      if (!namaPeta.has(kunci)) namaPeta.set(kunci, r.nama)
      hariPeta.set(kunci, (hariPeta.get(kunci) ?? 0) + 1)
      let itemMap = itemPeta.get(kunci)
      if (!itemMap) {
        itemMap = new Map()
        itemPeta.set(kunci, itemMap)
      }
      let total = totalPeta.get(kunci) ?? 0
      for (const h of hasil) {
        const kunciItem = `${h.namaBarang}|${h.harga}`
        const lama = itemMap.get(kunciItem)
        if (lama) {
          lama.jumlah += h.jumlah
          lama.hasil += h.hasil
        } else {
          itemMap.set(kunciItem, { namaBarang: h.namaBarang, jumlah: h.jumlah, harga: h.harga, hasil: h.hasil })
        }
        total += h.hasil
      }
      totalPeta.set(kunci, total)
    }
    // Gabungkan upah kelompok mingguan yang periodenya beririsan dengan rentang tanggal.
    if (boronganMulai && boronganSelesai && boronganMulai <= boronganSelesai) {
      for (const m of mingguanBorongan) {
        if (m.selesai < boronganMulai || m.mulai > boronganSelesai) continue
        for (const a of m.anggota) {
          const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(a.nama))
          if (!pegawai) continue
          if (pegawai.jenis !== 'borongan' && pegawai.jenis !== 'campuran') continue
          const hariKontribusi = a.hariMasuk > 0 ? a.hariMasuk : 0
          const daftarBarang = (
            a.barangItems.length > 0
              ? a.barangItems
              : a.namaBarang.trim() !== ''
                ? [{ nama: a.namaBarang, jumlah: a.jumlahBarang }]
                : []
          ).filter((it) => it.nama.trim() !== '' && it.jumlah > 0)
          if (hariKontribusi <= 0 && a.upah <= 0 && daftarBarang.length === 0) continue
          const kunci = kunciNama(a.nama)
          if (!namaPeta.has(kunci)) namaPeta.set(kunci, pegawai.nama)
          hariPeta.set(kunci, (hariPeta.get(kunci) ?? 0) + hariKontribusi)
          let itemMap = itemPeta.get(kunci)
          if (!itemMap) {
            itemMap = new Map()
            itemPeta.set(kunci, itemMap)
          }
          let total = totalPeta.get(kunci) ?? 0
          const totalJumlah = daftarBarang.reduce((n, it) => n + it.jumlah, 0)
          if (daftarBarang.length > 0 && totalJumlah > 0) {
            const hargaUnit = Math.round((a.upah / totalJumlah) * 100) / 100
            for (const it of daftarBarang) {
              const hasil = Math.round(hargaUnit * it.jumlah * 100) / 100
              const kunciItem = `${it.nama}|${hargaUnit}`
              const lama = itemMap.get(kunciItem)
              if (lama) {
                lama.jumlah += it.jumlah
                lama.hasil += hasil
              } else {
                itemMap.set(kunciItem, {
                  namaBarang: it.nama,
                  jumlah: it.jumlah,
                  harga: hargaUnit,
                  hasil,
                })
              }
            }
          }
          total += a.upah
          totalPeta.set(kunci, total)
        }
      }
    }
    const daftar = [...namaPeta.keys()].map((kunci) => ({
      nama: namaPeta.get(kunci) ?? kunci,
      items: [...(itemPeta.get(kunci)?.values() ?? [])],
      hari: hariPeta.get(kunci) ?? 0,
      total: totalPeta.get(kunci) ?? 0,
    }))
    return daftar
  }, [rekapBoronganAbsensi, karyawan, semuaHarga, mingguanBorongan, boronganMulai, boronganSelesai])
  const rekapBoronganPeriodeUrut = useMemo(
    () =>
      urutkan(rekapBoronganPeriode, urutBorongan, {
        nama: [(i) => i.nama, (i) => i.total],
        hari: [(i) => i.hari, (i) => i.nama],
        total: [(i) => i.total, (i) => i.nama],
      }),
    [rekapBoronganPeriode, urutBorongan],
  )

  const rekapPerTanggal = useMemo(() => {
    const urutanStatus: Record<StatusAbsensiKaryawan, number> = {
      hadir: 0,
      izin_dibayar: 1,
      tanpa_upah: 2,
      tidak_dijadwalkan: 3,
    }
    const peta = new Map<string, CatatanAbsensi[]>()
    for (const r of rekapAbsensi) {
      const daftar = peta.get(r.tanggal)
      if (daftar) daftar.push(r)
      else peta.set(r.tanggal, [r])
    }
    return [...peta.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([tanggalRekap, daftar]) => {
        const catatan = daftar.slice().sort(
          (a, b) => urutanStatus[a.status] - urutanStatus[b.status] || a.nama.localeCompare(b.nama),
        )
        let hadir = 0
        let telat = 0
        let izin = 0
        let tanpa = 0
        let tidak = 0
        for (const r of catatan) {
          if (r.status === 'hadir') {
            hadir += 1
            if (r.terlambat) telat += 1
          } else if (r.status === 'izin_dibayar') izin += 1
          else if (r.status === 'tanpa_upah') tanpa += 1
          else if (r.status === 'tidak_dijadwalkan') tidak += 1
        }
        return { tanggal: tanggalRekap, catatan, hadir, telat, izin, tanpa, tidak }
      })
  }, [rekapAbsensi])

  useEffect(() => {
    if (!detailId) {
      setHargaBorongan([])
      return
    }
    const pegawai = karyawan.find((item) => item.id === detailId)
    if (!pegawai || (pegawai.jenis !== 'borongan' && pegawai.jenis !== 'campuran')) {
      setHargaBorongan([])
      return
    }
    let aktif = true
    setMemuatHargaBorongan(true)
    setPesanHarga(null)
    void (async () => {
      const akun = await supabase.auth.getUser()
      if (!aktif) return
      if (akun.error || !akun.data.user?.id) {
        setMemuatHargaBorongan(false)
        return
      }
      const hasil = await bacaSemua((dari, sampai) =>
        supabase
          .from('karyawan_borongan_harga')
          .select('id,pemilik,karyawan_id,nama_barang,harga,dibuat_pada')
          .eq('karyawan_id', detailId)
          .order('nama_barang', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      )
      if (!aktif) return
      if (hasil.error) {
        setPesanHarga(`Harga borongan gagal dimuat: ${pesanGalat(hasil.error, 'baca')}`)
        setHargaBorongan([])
      } else {
        setHargaBorongan(
          (hasil.data ?? []).map((r: Record<string, unknown>) => ({
            id: String(r.id),
            pemilik: String(r.pemilik),
            karyawan_id: String(r.karyawan_id),
            nama_barang: String(r.nama_barang),
            harga: Number(r.harga),
            dibuat_pada: String(r.dibuat_pada),
          })),
        )
      }
      setMemuatHargaBorongan(false)
    })()
    return () => {
      aktif = false
    }
  }, [detailId, karyawan])
  const jumlahMasuk = baris.filter((item) => item.status === 'hadir').length
  const jumlahDicatat = baris.filter((item) => item.status !== '').length
  const jumlahSetengahHari = baris.filter((item) => setengahHari(item)).length

  function ubahCari(nilai: string) {
    setCariDaftar(nilai)
    if (detailId) {
      const detail = karyawan.find((item) => item.id === detailId)
      if (!detail || !cocokSaringan(detail, nilai, saringJenis)) setDetailId(null)
    }
  }

  function ubahSaringan(jenis: 'semua' | 'bulanan' | 'borongan' | 'harian' | 'campuran') {
    setSaringJenis(jenis)
    if (detailId) {
      const detail = karyawan.find((item) => item.id === detailId)
      if (!detail || !cocokSaringan(detail, cariDaftar, jenis)) setDetailId(null)
    }
  }

  function ubahKaryawan(item: Karyawan) {
    setFormKaryawan({
      id: item.id,
      nama: item.nama,
      jenis: item.jenis,
      gajiBulanan: item.gaji_bulanan === null ? '' : String(item.gaji_bulanan),
      hariKerja: item.hari_kerja_terjadwal === null ? '' : String(item.hari_kerja_terjadwal),
      tarifLemburPerJam:
        item.tarif_lembur_per_jam === null ? '' : String(item.tarif_lembur_per_jam),
      divisi: item.divisi ?? '',
      gajiHarian: item.gaji_harian === null ? '' : String(item.gaji_harian),
      isSupir: item.is_supir ?? false,
      uangMakan: item.uang_makan === null ? '' : String(item.uang_makan),
      upahSupir: item.upah_supir === null || item.upah_supir === undefined ? '' : String(item.upah_supir),
      jamMasuk: item.jam_masuk === null ? '' : String(item.jam_masuk),
      nik: item.nik ?? '',
      noRekening: item.no_rekening ?? '',
      namaBank: item.nama_bank ?? '',
      atasNamaRekening: item.atas_nama_rekening ?? '',
      fotoKtp: item.foto_ktp ?? '',
      npwp: item.npwp ?? '',
      bpjs: item.bpjs ?? '',
      tanggalMasuk: item.tanggal_masuk ?? '',
      persenRewardMk: (item.persen_reward_mk ?? 0) > 0 ? String(item.persen_reward_mk) : '',
      persenTunjanganDivisi: (item.persen_tunjangan_divisi ?? 0) > 0 ? String(item.persen_tunjangan_divisi) : '',
      persenGajiTk: (item.persen_gaji_tk ?? 0) > 0 ? String(item.persen_gaji_tk) : '',
    })
    setDetailId(null)
    setFormTerbuka(true)
  }

  async function simpanHargaBorongan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!detailId || !formHargaBarang.trim()) return
    const harga = Number(formHargaNominal.replace(',', '.'))
    if (!Number.isFinite(harga) || harga <= 0) {
      setPesanHarga('Harga per barang harus lebih dari nol.')
      return
    }
    setMenyimpan(true)
    setPesanHarga(null)
    const hasil = await supabase.rpc('simpan_karyawan_borongan_harga', {
      p_karyawan_id: detailId,
      p_nama_barang: formHargaBarang.trim(),
      p_harga: harga,
    })
    setMenyimpan(false)
    if (hasil.error) {
      setPesanHarga(`Gagal menyimpan harga: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    const r = hasil.data as Record<string, unknown>
    const baru: HargaBoronganKaryawan = {
      id: String(r.id),
      pemilik: String(r.pemilik),
      karyawan_id: String(r.karyawan_id),
      nama_barang: String(r.nama_barang),
      harga: Number(r.harga),
      dibuat_pada: String(r.dibuat_pada),
    }
    setHargaBorongan((semua) =>
      [...semua, baru].sort((a, b) => a.nama_barang.localeCompare(b.nama_barang)),
    )
    setSemuaHarga((semua) =>
      [
        ...semua.filter((item) => item.id !== baru.id),
        baru,
      ].sort((a, b) => a.nama_barang.localeCompare(b.nama_barang)),
    )
    setFormHargaBarang('')
    setFormHargaNominal('')
  }

  async function hapusHargaBorongan(id: string) {
    if (!izinMaster(peran)) {
      const item = hargaBorongan.find((h) => h.id === id)
      setMinta({
        tabel: 'karyawan_borongan_harga',
        barisId: id,
        aksi: 'hapus',
        ringkas: `harga borongan “${item?.nama_barang ?? 'barang'}”`,
        judul: 'Minta izin menghapus harga borongan',
      })
      return
    }
    setMenyimpan(true)
    setPesanHarga(null)
    const hasil = await supabase.rpc('hapus_karyawan_borongan_harga', { p_id: id })
    setMenyimpan(false)
    if (hasil.error) {
      setPesanHarga(`Gagal menghapus harga: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    setHargaBorongan((semua) => semua.filter((item) => item.id !== id))
    setSemuaHarga((semua) => semua.filter((item) => item.id !== id))
  }

  function ringkasanKaryawan(item: Karyawan) {
    if (item.jenis === 'borongan' || item.jenis === 'harian') {
      const bagian: string[] = ['Bayaran per pekerjaan']
      if (item.gaji_harian !== null) bagian.push(`harian Rp.${angka(item.gaji_harian)}`)
      if (item.is_supir && item.upah_supir !== null) bagian.push(`supir Rp.${angka(item.upah_supir)}`)
      if (item.is_supir && item.uang_makan !== null) bagian.push(`uang makan Rp.${angka(item.uang_makan)}`)
      if (item.tarif_lembur_per_jam !== null) bagian.push(`lembur Rp.${angka(item.tarif_lembur_per_jam)}/jam`)
      return bagian.join(' · ')
    }
    if (item.jenis === 'campuran') {
      const bagian: string[] = ['Campuran (harian/borongan)']
      if (item.gaji_harian !== null) bagian.push(`harian Rp.${angka(item.gaji_harian)}`)
      if (item.is_supir && item.upah_supir !== null) bagian.push(`supir Rp.${angka(item.upah_supir)}`)
      if (item.is_supir && item.uang_makan !== null) bagian.push(`uang makan Rp.${angka(item.uang_makan)}`)
      if (item.tarif_lembur_per_jam !== null) bagian.push(`lembur Rp.${angka(item.tarif_lembur_per_jam)}/jam`)
      return bagian.join(' · ')
    }
    const kurang: string[] = []
    if (item.gaji_bulanan === null) kurang.push('gaji')
    if (item.hari_kerja_terjadwal === null) kurang.push('hari kerja')
    if (item.tarif_lembur_per_jam === null) kurang.push('tarif lembur')
    if (kurang.length > 0) return `Lengkapi ${kurang.join(', ')}`
    return `Rp.${angka(item.gaji_bulanan ?? 0)} · ${item.hari_kerja_terjadwal} hari · lembur Rp.${angka(item.tarif_lembur_per_jam ?? 0)}/jam`
  }

  function barisDetail(label: string, nilai: string | null) {
    const isi = nilai?.trim()
    return (
      <div key={label} className="min-w-0">
        <dt className="bantuan">{label}</dt>
        <dd className={isi ? 'text-sm break-words' : 'text-sm text-[var(--tinta-samar)]'}>
          {isi || 'Belum diisi'}
        </dd>
      </div>
    )
  }

  const anggotaMingguanTampil = kelompokAktif
    ? kelompokAktif.anggota.map((a) => {
        const teks = hariMasukMingguan[kunciNama(a.nama)] ?? ''
        const uang = pendapatanMingguan[kunciNama(a.nama)] ?? ''
        return {
          ...a,
          teks,
          hari: hariMasukValid(teks, jumlahHariMingguan ?? 0),
          uang,
          upah: uang.trim() === '' ? 0 : Number(uang),
        }
      })
    : []
  const totalHariMingguan = anggotaMingguanTampil.reduce((n, a) => n + (a.hari ?? 0), 0)
  const totalPendapatanAngka = anggotaMingguanTampil.reduce((n, a) => n + (Number.isFinite(a.upah) ? a.upah : 0), 0)

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {minta && (
        <PanelIzin
          minta={minta}
          onTutup={() => setMinta(null)}
          onTerkirim={(teks) => {
            const tabel = minta.tabel
            setMinta(null)
            if (tabel === 'karyawan') {
              setFormTerbuka(false)
              setFormKaryawan(formKaryawanKosong())
              setPesan(teks)
            } else if (tabel === 'karyawan_borongan_harga') {
              setPesanHarga(teks)
            } else if (tabel === 'borongan_kelompok') {
              setFormKelompokTerbuka(false)
              setFormKelompokId(null)
              setPesanKelompok(teks)
            } else if (tabel === 'borongan_kelompok_mingguan') {
              setPesanMingguan(teks)
            }
          }}
        />
      )}
      <section
        className={`kaca flex flex-col gap-4 p-4 sm:p-5 ${bagianTerbuka === 'data-karyawan' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() => {
            if (formTerbuka) {
              setBagianTerbuka('data-karyawan')
              return
            }
            setBagianTerbuka((b) => (b === 'data-karyawan' ? null : 'data-karyawan'))
          }}
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Pencil size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Data karyawan
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'data-karyawan' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Cari nama, lihat rincian, lalu ubah data yang perlu diperbaiki.
              </p>
            </div>
          </div>
          {formTerbuka ? (
            <button
              type="button"
              className="tombol min-h-11"
              disabled={menyimpan}
              onClick={(e) => {
                e.stopPropagation()
                setFormTerbuka(false)
                setFormKaryawan(formKaryawanKosong())
                setPesan(null)
              }}
            >
              <X size={15} />
              Tutup form
            </button>
          ) : (
            <button
              type="button"
              className="tombol tombol-utama min-h-11"
              disabled={menyimpan || memuatDaftar}
              onClick={(e) => {
                e.stopPropagation()
                setFormKaryawan(formKaryawanKosong())
                setDetailId(null)
                setPesan(null)
                setFormTerbuka(true)
              }}
            >
              <Plus size={15} />
              Tambah karyawan
            </button>
          )}
        </div>

        {pesanBacaDaftar && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesanBacaDaftar}
          </p>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <label className="ruas w-full sm:max-w-md">
            <span className="label">Cari karyawan</span>
            <span className="relative block">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-lembut)]"
              />
              <input
                type="search"
                value={cariDaftar}
                onChange={(e) => ubahCari(e.target.value)}
                disabled={menyimpan || memuatDaftar}
                className="isian isian-ikon"
                placeholder="Ketik nama atau NIK"
              />
            </span>
          </label>
          <div className="segmen flex-wrap self-start" role="group" aria-label="Saring jenis karyawan">
            {(['semua', 'bulanan', 'borongan', 'harian', 'campuran'] as const).map((jenis) => (
              <button
                key={jenis}
                type="button"
                aria-pressed={saringJenis === jenis}
                onClick={() => ubahSaringan(jenis)}
              >
                {jenis === 'semua'
                  ? 'Semua'
                  : jenis === 'bulanan'
                    ? 'Bulanan'
                    : jenis === 'borongan'
                      ? 'Borongan'
                      : jenis === 'harian'
                        ? 'Harian'
                        : 'Campuran'}
              </button>
            ))}
          </div>
        </div>

        {pesan && !formTerbuka && (
          <p role="status" className="bantuan">
            {pesan}
          </p>
        )}

        {formTerbuka && (
          <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
            <div>
              <h3 className="text-sm font-semibold">
                {formKaryawan.id ? 'Ubah karyawan' : 'Tambah karyawan'}
              </h3>
              <p className="bantuan">
                {formKaryawan.id
                  ? 'Perbaiki data yang perlu diubah, lalu simpan.'
                  : 'Isi nama satu per baris. Tekan Tambah Baris untuk menambah karyawan.'}
              </p>
            </div>
            <form className="flex flex-col gap-3" onSubmit={(e) => void simpanKaryawan(e)}>
          <div className="flex flex-col gap-3">
            {(formKaryawan.id ? [formKaryawan.nama] : formKaryawan.nama.split('\n')).map((nama, index) => (
              <label key={`nama-${index}`} className="ruas min-w-0">
                <span className="label">{formKaryawan.id ? 'Nama karyawan' : `Nama karyawan ${index + 1}`}</span>
                <input
                  type="text"
                  maxLength={200}
                  value={nama}
                  onChange={(e) =>
                    setFormKaryawan((form) => {
                      if (form.id) return { ...form, nama: e.target.value }
                      const namaBaris = form.nama.split('\n')
                      namaBaris[index] = e.target.value
                      return { ...form, nama: namaBaris.join('\n') }
                    })
                  }
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="Nama karyawan"
                />
              </label>
            ))}
            {!formKaryawan.id && (
              <button
                type="button"
                className="tombol min-h-11 self-start"
                disabled={menyimpan || memuatDaftar}
                onClick={() =>
                  setFormKaryawan((form) => ({
                    ...form,
                    nama: [...form.nama.split('\n'), ''].join('\n'),
                  }))
                }
              >
                <Plus size={15} />
                Tambah Baris
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="ruas min-w-0">
              <span className="label">Cara dibayar</span>
              <select
                value={formKaryawan.jenis}
                onChange={(e) =>
                  setFormKaryawan((form) => ({
                    ...form,
                    jenis: e.target.value as FormKaryawan['jenis'],
                  }))
                }
                disabled={menyimpan || memuatDaftar}
                className="isian"
              >
                <option value="bulanan">Bulanan</option>
                <option value="borongan">Borongan</option>
                <option value="harian">Harian</option>
                <option value="campuran">Campuran (harian/borongan)</option>
              </select>
            </label>
            <label className="ruas min-w-0">
              <span className="label">Divisi</span>
              <input
                type="text"
                maxLength={100}
                value={formKaryawan.divisi}
                onChange={(e) => setFormKaryawan((form) => ({ ...form, divisi: e.target.value }))}
                disabled={menyimpan || memuatDaftar}
                className="isian"
                placeholder="Nama divisi"
              />
            </label>
            {formKaryawan.jenis === 'bulanan' && (
              <>
                <label className="ruas min-w-0">
                  <span className="label">Gaji bulanan (Rp)</span>
                  <RupiahInput
                    required
                    nilai={formKaryawan.gajiBulanan}
                    onNilai={(v) => setFormKaryawan((form) => ({ ...form, gajiBulanan: v }))}
                    disabled={menyimpan || memuatDaftar}
                  />
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Hari kerja per bulan</span>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    value={formKaryawan.hariKerja}
                    onChange={(e) => setFormKaryawan((form) => ({ ...form, hariKerja: e.target.value }))}
                    disabled={menyimpan || memuatDaftar}
                    className="isian angka"
                  />
                  <span className="bantuan">
                    Jumlah hari sesuai jadwal kerja sebulan, bukan jumlah hari kalender. Dipakai menghitung potongan
                    absensi tanpa upah.
                  </span>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="ruas min-w-0 flex-1">
                      <span className="label">Hitung otomatis (26 + Minggu)</span>
                      <input
                        type="month"
                        value={bulanHitungHari}
                        onChange={(e) => setBulanHitungHari(e.target.value)}
                        disabled={menyimpan || memuatDaftar}
                        className="isian"
                      />
                    </label>
                    <button
                      type="button"
                      className="tombol min-h-11"
                      disabled={menyimpan || memuatDaftar || !bulanHitungHari}
                      onClick={() => {
                        const [tahun, bulan] = bulanHitungHari.split('-').map(Number)
                        if (!tahun || !bulan) return
                        const hariTerakhir = new Date(tahun, bulan, 0).getDate()
                        let minggu = 0
                        for (let d = 1; d <= hariTerakhir; d++) {
                          if (new Date(tahun, bulan - 1, d).getDay() === 0) minggu++
                        }
                        setFormKaryawan((form) => ({ ...form, hariKerja: String(26 + minggu) }))
                      }}
                    >
                      Hitung
                    </button>
                  </div>
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Tarif lembur per jam (Rp)</span>
                  <RupiahInput
                    nilai={formKaryawan.tarifLemburPerJam}
                    onNilai={(v) => setFormKaryawan((form) => ({ ...form, tarifLemburPerJam: v }))}
                    disabled={menyimpan || memuatDaftar}
                  />
                  <span className="bantuan">Opsional. Tarif ini dipakai menghitung lembur dari jam yang dicatat.</span>
                </label>
              </>
            )}
          </div>
          {(formKaryawan.jenis === 'borongan' || formKaryawan.jenis === 'harian' || formKaryawan.jenis === 'campuran') && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(formKaryawan.jenis === 'harian' || formKaryawan.jenis === 'campuran') && (
                <label className="ruas min-w-0">
                  <span className="label">Gaji harian (Rp)</span>
                  <RupiahInput
                    nilai={formKaryawan.gajiHarian}
                    onNilai={(v) => setFormKaryawan((form) => ({ ...form, gajiHarian: v }))}
                    disabled={menyimpan || memuatDaftar}
                  />
                </label>
              )}
              <label className="ruas min-w-0">
                <span className="label">Tarif lembur per jam (Rp)</span>
                <RupiahInput
                  nilai={formKaryawan.tarifLemburPerJam}
                  onNilai={(v) => setFormKaryawan((form) => ({ ...form, tarifLemburPerJam: v }))}
                  disabled={menyimpan || memuatDaftar}
                />
                <span className="bantuan">Opsional, untuk lembur.</span>
              </label>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={formKaryawan.isSupir}
              onChange={(e) => setFormKaryawan((form) => ({ ...form, isSupir: e.target.checked }))}
              disabled={menyimpan || memuatDaftar}
            />
            Supir / kernet
          </label>
          {formKaryawan.isSupir && (
            <>
              <label className="ruas min-w-0">
                <span className="label">Gaji supir/kernet per hari (opsional)</span>
                <RupiahInput
                  nilai={formKaryawan.upahSupir}
                  onNilai={(v) => setFormKaryawan((form) => ({ ...form, upahSupir: v }))}
                  disabled={menyimpan || memuatDaftar}
                />
                <span className="bantuan">
                  Kosongkan bila sama dengan gaji harian biasa. Uang makan dihitung terpisah.
                </span>
              </label>
              <label className="ruas min-w-0">
                <span className="label">Uang makan (Rp)</span>
                <RupiahInput
                  nilai={formKaryawan.uangMakan}
                  onNilai={(v) => setFormKaryawan((form) => ({ ...form, uangMakan: v }))}
                  disabled={menyimpan || memuatDaftar}
                />
              </label>
            </>
          )}
          <label className="ruas min-w-0">
            <span className="label">Jam masuk (HH:MM)</span>
            <input
              type="time"
              className="input"
              value={formKaryawan.jamMasuk}
              onChange={(e) => setFormKaryawan((form) => ({ ...form, jamMasuk: e.target.value }))}
              disabled={menyimpan || memuatDaftar}
            />
          </label>
          {(formKaryawan.jenis === 'borongan' || formKaryawan.jenis === 'harian' || formKaryawan.jenis === 'campuran') && (
            <p className="bantuan">
              {formKaryawan.jenis === 'borongan'
                ? 'Karyawan Borongan dibayar per pekerjaan. Isi harga per barang lewat tombol Lihat pada daftar karyawan. Bayaran dicatat di menu Biaya operasional.'
                : formKaryawan.jenis === 'harian'
                  ? 'Karyawan Harian dibayar per hari. Bayaran dicatat di menu Biaya operasional, kategori Gaji harian.'
                  : 'Karyawan Campuran dicatat lewat absensi harian. Pilih jenis hari saat absensi. Isi harga borongan per barang lewat tombol Lihat pada daftar karyawan.'}
            </p>
          )}
          {!formKaryawan.id && formKaryawan.jenis === 'bulanan' && (
            <p className="bantuan">
              Gaji, hari kerja, dan tarif lembur berlaku untuk semua nama. Ubah rincian per orang dari daftar jika berbeda.
            </p>
          )}
          {(formKaryawan.id || pecahNamaKaryawan(formKaryawan.nama).nama.length <= 1) ? (
            <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
              <div>
                <h4 className="text-sm font-semibold">Pengaturan reward</h4>
                <p className="bantuan">
                  Persentase dihitung dari dana bonus bulanan di menu Rekap Gaji. Isi persentase yang berlaku untuk karyawan ini; kosongkan yang tidak berlaku. Reward MK untuk masa kerja, tunjangan divisi untuk divisi, Gaji TK hanya bila masa kerja lebih dari 6 bulan sejak tanggal masuk.
                </p>
              </div>
              {rewardTerkunci && (
                <p className="bantuan">Hanya master yang bisa mengubah pengaturan reward karyawan yang sudah ada.</p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="ruas min-w-0">
                  <span className="label">Tanggal masuk</span>
                  <input
                    type="date"
                    value={formKaryawan.tanggalMasuk}
                    onChange={(e) => setFormKaryawan((form) => ({ ...form, tanggalMasuk: e.target.value }))}
                    disabled={menyimpan || memuatDaftar || rewardTerkunci}
                    className="isian"
                  />
                  <span className="bantuan">Dipakai menghitung masa kerja lebih dari 6 bulan.</span>
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Reward MK (%)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formKaryawan.persenRewardMk}
                    onChange={(e) => setFormKaryawan((form) => ({ ...form, persenRewardMk: e.target.value }))}
                    disabled={menyimpan || memuatDaftar || rewardTerkunci}
                    className="isian angka"
                    placeholder="Mis. 0,2"
                  />
                  <span className="bantuan">Bagian dari dana bonus untuk reward masa kerja karyawan ini.</span>
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Tunjangan divisi (%)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formKaryawan.persenTunjanganDivisi}
                    onChange={(e) => setFormKaryawan((form) => ({ ...form, persenTunjanganDivisi: e.target.value }))}
                    disabled={menyimpan || memuatDaftar || rewardTerkunci}
                    className="isian angka"
                    placeholder="Mis. 0,15"
                  />
                  <span className="bantuan">Bagian dari dana bonus untuk tunjangan divisi karyawan ini.</span>
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Gaji TK (%)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formKaryawan.persenGajiTk}
                    onChange={(e) => setFormKaryawan((form) => ({ ...form, persenGajiTk: e.target.value }))}
                    disabled={menyimpan || memuatDaftar || rewardTerkunci}
                    className="isian angka"
                    placeholder="Mis. 0,1"
                  />
                  <span className="bantuan">Hanya dihitung bila masa kerja lebih dari 6 bulan.</span>
                </label>
              </div>
            </div>
          ) : (
            <p className="bantuan">
              Tanggal masuk dan persentase reward diisi per orang lewat tombol Ubah pada daftar.
            </p>
          )}
          {(formKaryawan.id || pecahNamaKaryawan(formKaryawan.nama).nama.length <= 1) && (
            <details className="kaca-dalam p-3 sm:p-4">
              <summary className="ringkas-toggle">
                Data pribadi (NIK, rekening, NPWP, BPJS, foto KTP)
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="ruas min-w-0">
                <span className="label">NIK KTP</span>
                <input
                  type="text"
                  maxLength={32}
                  value={formKaryawan.nik}
                  onChange={(e) => setFormKaryawan((form) => ({ ...form, nik: e.target.value }))}
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="16 digit NIK"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">Nomor rekening</span>
                <input
                  type="text"
                  maxLength={64}
                  value={formKaryawan.noRekening}
                  onChange={(e) => setFormKaryawan((form) => ({ ...form, noRekening: e.target.value }))}
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="Nomor rekening"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">Nama bank (wajib bila ada rekening)</span>
                <input
                  type="text"
                  maxLength={64}
                  value={formKaryawan.namaBank}
                  onChange={(e) => setFormKaryawan((form) => ({ ...form, namaBank: e.target.value }))}
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="Mis. BCA"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">Atas nama rekening</span>
                <input
                  type="text"
                  maxLength={200}
                  value={formKaryawan.atasNamaRekening}
                  onChange={(e) => setFormKaryawan((form) => ({ ...form, atasNamaRekening: e.target.value }))}
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="Nama pemilik rekening"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">NPWP</span>
                <input
                  type="text"
                  maxLength={32}
                  value={formKaryawan.npwp}
                  onChange={(e) => setFormKaryawan((form) => ({ ...form, npwp: e.target.value }))}
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="Nomor NPWP"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">BPJS</span>
                <input
                  type="text"
                  maxLength={32}
                  value={formKaryawan.bpjs}
                  onChange={(e) => setFormKaryawan((form) => ({ ...form, bpjs: e.target.value }))}
                  disabled={menyimpan || memuatDaftar}
                  className="isian"
                  placeholder="Nomor BPJS"
                />
              </label>
              <label className="ruas min-w-0 sm:col-span-2">
                <span className="label">Foto KTP</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={menyimpan || memuatDaftar}
                  onChange={(e) => {
                    const berkas = e.target.files?.[0]
                    if (!berkas) return
                    if (!berkas.type.startsWith('image/')) {
                      setPesan('Berkas harus gambar.')
                      return
                    }
                    if (berkas.size > 2 * 1024 * 1024) {
                      setPesan('Foto KTP maksimal 2 MB.')
                      return
                    }
                    const url = URL.createObjectURL(berkas)
                    const gambar = new Image()
                    gambar.onload = () => {
                      URL.revokeObjectURL(url)
                      if (!gambar.naturalWidth || !gambar.naturalHeight) {
                        setPesan('Gagal membaca gambar.')
                        return
                      }
                      const kanvas = document.createElement('canvas')
                      kanvas.width = gambar.naturalWidth
                      kanvas.height = gambar.naturalHeight
                      const konteks = kanvas.getContext('2d')
                      if (!konteks) {
                        setPesan('Gagal membaca gambar.')
                        return
                      }
                      konteks.drawImage(gambar, 0, 0)
                      setFormKaryawan((form) => ({ ...form, fotoKtp: kanvas.toDataURL('image/webp', 0.85) }))
                    }
                    gambar.onerror = () => {
                      URL.revokeObjectURL(url)
                      setPesan('Gagal membaca gambar.')
                    }
                    gambar.src = url
                  }}
                  className="isian"
                />
                {formKaryawan.fotoKtp && (
                  <img src={formKaryawan.fotoKtp} alt="Pratinjau KTP" className="mt-2 h-24 w-auto rounded border" />
                )}
              </label>
              </div>
            </details>
          )}
          {!formKaryawan.id && pecahNamaKaryawan(formKaryawan.nama).nama.length > 1 && (
            <p className="bantuan">
              Data pribadi (NIK, rekening, foto, NPWP, BPJS) diisi per orang lewat tombol Ubah pada daftar.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="submit" className="tombol tombol-utama min-h-11" disabled={menyimpan || memuatDaftar}>
              {menyimpan ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {formKaryawan.id
                ? 'Simpan perubahan'
                : jumlahNamaBaru
                  ? `Tambah ${jumlahNamaBaru} karyawan`
                  : 'Tambah karyawan'}
            </button>
            {formKaryawan.id && (
              <button
                type="button"
                className="tombol min-h-11"
                disabled={menyimpan}
                onClick={() => {
                  setFormTerbuka(false)
                  setFormKaryawan(formKaryawanKosong())
                  setPesan(null)
                }}
              >
                Batal ubah
              </button>
            )}
            {pesan && (
              <p role="status" className="bantuan">
                {pesan}
              </p>
            )}
          </div>
            </form>
          </div>
        )}

        {karyawanDetail && !formTerbuka && (
          <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-sm font-semibold">{karyawanDetail.nama}</h3>
                  <span className="chip">
                    {karyawanDetail.jenis === 'bulanan' ? 'Bulanan' : karyawanDetail.jenis === 'borongan' ? 'Borongan' : karyawanDetail.jenis === 'campuran' ? 'Campuran' : 'Harian'}
                  </span>
                </div>
                <p className="bantuan">
                  {karyawanDetail.jenis === 'bulanan'
                    ? 'Gaji bulanan dengan absensi harian.'
                    : karyawanDetail.jenis === 'campuran'
                      ? 'Absensi harian dengan jenis hari harian atau borongan.'
                      : karyawanDetail.jenis === 'borongan'
                        ? 'Bayaran per pekerjaan. Isi harga per barang di bagian bawah.'
                        : 'Gaji dibayar per hari. Catat pembayaran di menu Biaya operasional.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="tombol tombol-utama min-h-11"
                  disabled={menyimpan}
                  onClick={() => ubahKaryawan(karyawanDetail)}
                >
                  <Pencil size={14} />
                  Ubah
                </button>
                <button
                  type="button"
                  className="tombol min-h-11"
                  disabled={menyimpan || menyimpanSupir || memuatDaftar}
                  onClick={() => void ubahStatusSupir(karyawanDetail, !karyawanDetail.is_supir)}
                >
                  {menyimpanSupir
                    ? 'Menyimpan…'
                    : karyawanDetail.is_supir
                      ? 'Matikan supir/kernet'
                      : 'Jadikan supir/kernet'}
                </button>
                <button
                  type="button"
                  className="tombol min-h-11"
                  disabled={menyimpan}
                  onClick={() => setDetailId(null)}
                >
                  <X size={15} />
                  Tutup
                </button>
              </div>
            </div>
            <dl className="grid gap-x-4 gap-y-3 border-t border-[var(--garis)] pt-3 sm:grid-cols-2">
              {karyawanDetail.jenis === 'bulanan' && (
                <>
                  {barisDetail(
                    'Gaji bulanan',
                    karyawanDetail.gaji_bulanan === null
                      ? null
                      : `Rp.${angka(karyawanDetail.gaji_bulanan)}`,
                  )}
                  {barisDetail(
                    'Hari kerja per bulan',
                    karyawanDetail.hari_kerja_terjadwal === null
                      ? null
                      : `${angka(karyawanDetail.hari_kerja_terjadwal)} hari`,
                  )}
                  {barisDetail(
                    'Tarif lembur',
                    karyawanDetail.tarif_lembur_per_jam === null
                      ? null
                      : `Rp.${angka(karyawanDetail.tarif_lembur_per_jam)} per jam`,
                  )}
                </>
              )}
              {karyawanDetail.divisi && barisDetail('Divisi', karyawanDetail.divisi)}
              {karyawanDetail.tanggal_masuk && barisDetail('Tanggal masuk', tanggalTampil(karyawanDetail.tanggal_masuk))}
              {(karyawanDetail.persen_reward_mk ?? 0) > 0 && barisDetail('Reward MK', `${angka(karyawanDetail.persen_reward_mk ?? 0)}%`)}
              {(karyawanDetail.persen_tunjangan_divisi ?? 0) > 0 && barisDetail('Tunjangan divisi', `${angka(karyawanDetail.persen_tunjangan_divisi ?? 0)}%`)}
              {(karyawanDetail.persen_gaji_tk ?? 0) > 0 && barisDetail('Gaji TK', `${angka(karyawanDetail.persen_gaji_tk ?? 0)}%`)}
              {karyawanDetail.gaji_harian !== null && barisDetail('Gaji harian', `Rp.${angka(karyawanDetail.gaji_harian)}`)}
              {karyawanDetail.is_supir && barisDetail('Supir/kernet', 'Ya')}
              {karyawanDetail.is_supir && karyawanDetail.upah_supir !== null && barisDetail('Gaji supir/kernet per hari', `Rp.${angka(karyawanDetail.upah_supir)}`)}
              {karyawanDetail.is_supir && karyawanDetail.uang_makan !== null && barisDetail('Uang makan', `Rp.${angka(karyawanDetail.uang_makan)}`)}
               {karyawanDetail.jam_masuk && barisDetail('Jam masuk', karyawanDetail.jam_masuk)}
              {karyawanDetail.jenis !== 'bulanan' && karyawanDetail.tarif_lembur_per_jam !== null && barisDetail('Tarif lembur', `Rp.${angka(karyawanDetail.tarif_lembur_per_jam)} per jam`)}
            </dl>
            <details className="border-t border-[var(--garis)] pt-3">
              <summary className="ringkas-toggle">
                Data pribadi (NIK, rekening, NPWP, BPJS, foto KTP)
              </summary>
              <dl className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
                {barisDetail('NIK KTP', karyawanDetail.nik)}
                {barisDetail('Nomor rekening', karyawanDetail.no_rekening)}
                {barisDetail('Nama bank', karyawanDetail.nama_bank)}
                {barisDetail('Atas nama rekening', karyawanDetail.atas_nama_rekening)}
                {barisDetail('NPWP', karyawanDetail.npwp)}
                {barisDetail('BPJS', karyawanDetail.bpjs)}
              </dl>
              <div className="mt-3">
                <p className="bantuan">Foto KTP</p>
                {karyawanDetail.foto_ktp ? (
                  <img
                    src={karyawanDetail.foto_ktp}
                    alt={`Foto KTP ${karyawanDetail.nama}`}
                    className="mt-1.5 h-32 w-auto max-w-full rounded-[8px] border border-[var(--garis)] object-contain"
                  />
                ) : (
                  <p className="text-sm text-[var(--tinta-samar)]">Belum ada foto.</p>
                )}
              </div>
            </details>
            {(karyawanDetail.jenis === 'borongan' || karyawanDetail.jenis === 'campuran') && (
              <div className="flex flex-col gap-2 border-t border-[var(--garis)] pt-3">
                <h4 className="text-sm font-semibold">Harga per jenis barang</h4>
                {pesanHarga && (
                  <p role="status" className="bantuan">{pesanHarga}</p>
                )}
                {memuatHargaBorongan ? (
                  <p className="bantuan">Memuat harga…</p>
                ) : hargaBorongan.length === 0 ? (
                  <p className="bantuan">Belum ada harga. Tambahkan di bawah.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {hargaBorongan.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{item.nama_barang}</span>
                        <span className="flex items-center gap-2">
                          <span className="angka">Rp.{angka(item.harga)}</span>
                          <button
                            type="button"
                            className="tombol min-h-9"
                            disabled={menyimpan}
                            onClick={() => void hapusHargaBorongan(item.id)}
                          >
                            Hapus
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <form className="form-tumpuk flex flex-wrap items-end gap-2" onSubmit={(e) => void simpanHargaBorongan(e)}>
                  <label className="ruas min-w-0 flex-1">
                    <span className="label">Nama barang</span>
                    <input
                      type="text"
                      maxLength={200}
                      value={formHargaBarang}
                      onChange={(e) => setFormHargaBarang(e.target.value)}
                      disabled={menyimpan}
                      className="isian"
                      placeholder="Mis. barang A"
                    />
                  </label>
                  <label className="ruas w-32">
                    <span className="label">Harga (Rp)</span>
                    <RupiahInput
                      nilai={formHargaNominal}
                      onNilai={(v) => setFormHargaNominal(v)}
                      disabled={menyimpan}
                    />
                  </label>
                  <button type="submit" className="tombol tombol-utama min-h-11" disabled={menyimpan}>
                    Tambah
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {memuatDaftar ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat daftar karyawan</p>
          </div>
        ) : karyawan.length === 0 && !pesanBacaDaftar ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Pencil size={20} />
            </span>
            <p className="kosong-judul">Belum ada karyawan</p>
            <p className="kosong-teks">Tekan Tambah karyawan untuk membuat daftar pertama.</p>
          </div>
        ) : daftarTersaring.length === 0 ? (
          <p className="bantuan">Tidak ada karyawan yang cocok dengan pencarian atau saringan.</p>
        ) : (
          <div className="flex flex-col">
            {daftarTersaring.map((item) => (
              <div
                key={item.id}
                className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--garis)] py-2.5 last:border-b-0"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  aria-label={`Buka detail ${item.nama}`}
                  onClick={() => {
                    setDetailId(item.id)
                    setFormTerbuka(false)
                  }}
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium hover:underline">{item.nama}</span>
                    <span className="chip">
                      {item.jenis === 'bulanan' ? 'Bulanan' : item.jenis === 'borongan' ? 'Borongan' : item.jenis === 'campuran' ? 'Campuran' : 'Harian'}
                    </span>
                  </span>
                  <span className="bantuan block">{ringkasanKaryawan(item)}</span>
                </button>
                <button
                  type="button"
                  className="tombol min-h-11 shrink-0"
                  aria-label={`Lihat detail ${item.nama}`}
                  onClick={() => {
                    setDetailId(item.id)
                    setFormTerbuka(false)
                  }}
                >
                  Lihat
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'absensi-harian' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'absensi-harian' ? null : 'absensi-harian'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <CalendarDays size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Absensi harian
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'absensi-harian' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Karyawan Bulanan, Harian, dan Campuran tampil di sini. Karyawan Borongan diabsen lewat Upah kelompok. Centang yang masuk, isi jam keluar, lalu simpan satu tanggal sekaligus.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <label className="ruas w-full sm:max-w-xs">
            <span className="label">Tanggal absensi</span>
            <input
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              disabled={menyimpan}
              className="isian"
            />
          </label>
          <p className="bantuan sm:text-right">
            {jumlahMasuk} masuk, {jumlahSetengahHari} setengah hari, {jumlahDicatat} dari {baris.length} karyawan
            sudah dicatat.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <label className="ruas w-full sm:max-w-sm">
            <span className="label">Cari karyawan (absensi)</span>
            <span className="relative block">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-lembut)]"
              />
              <input
                type="search"
                value={cariAbsensi}
                onChange={(e) => setCariAbsensi(e.target.value)}
                disabled={menyimpan || sedangMemuat}
                className="isian isian-ikon"
                placeholder="Ketik minimal 2 huruf"
                autoComplete="off"
              />
            </span>
            {cariAbsensi.trim().length > 0 && cariAbsensi.trim().length < 2 && (
              <span className="bantuan">Ketik minimal 2 huruf untuk mencari.</span>
            )}
            {kunciCariAbsensi.length >= 2 && barisTampil.length === 0 && (
              <span className="bantuan">Tidak ada karyawan yang cocok.</span>
            )}
          </label>
          <button
            type="button"
            className="tombol min-h-11 shrink-0"
            onClick={centangSemua}
            disabled={menyimpan || sedangMemuat || baris.length === 0}
          >
            Centang semua
          </button>
        </div>

        <details className="kaca-dalam p-3 sm:p-4">
          <summary className="text-sm font-semibold">Atur jam shift</summary>
          <p className="bantuan mt-1.5">
            Jam mulai dipakai untuk menandai terlambat. Terlambat hanya penanda, tidak mengurangi gaji.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(['pagi', 'siang'] as const).map((shift) => (
              <div
                key={shift}
                className="grid gap-2 rounded-[8px] border border-[var(--garis)] p-3"
              >
                <p className="label">Shift {LABEL_SHIFT[shift]}</p>
                <label className="ruas">
                  <span className="bantuan">Jam mulai</span>
                  <input
                    type="time"
                    value={pengaturanShift[shift].mulai}
                    onChange={(e) => ubahShiftPengaturan(shift, 'mulai', e.target.value)}
                    disabled={menyimpan}
                    className="isian isian-ringkas"
                    aria-label={`Jam mulai shift ${LABEL_SHIFT[shift]}`}
                  />
                </label>
                <label className="ruas">
                  <span className="bantuan">Jam selesai</span>
                  <input
                    type="time"
                    value={pengaturanShift[shift].selesai}
                    onChange={(e) => ubahShiftPengaturan(shift, 'selesai', e.target.value)}
                    disabled={menyimpan}
                    className="isian isian-ringkas"
                    aria-label={`Jam selesai shift ${LABEL_SHIFT[shift]}`}
                  />
                </label>
              </div>
            ))}
          </div>
        </details>

        {pesanBacaTanggal && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesanBacaTanggal}
          </p>
        )}
        {sedangMemuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat absensi {tanggalTampil(tanggal)}</p>
          </div>
        ) : baris.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <CalendarDays size={20} />
            </span>
            <p className="kosong-judul">Belum ada karyawan</p>
            <p className="kosong-teks">Tambahkan karyawan pada daftar di atas untuk mulai mencatat absensi.</p>
          </div>
        ) : (
          <>
            <div className="absensi-harian">
              <div className="absensi-kepala" aria-hidden>
                <span>Nama</span>
                <span>Masuk</span>
                <span>Shift</span>
                <span>Jam masuk</span>
                <span>Jam keluar</span>
                <span>Jam kerja</span>
                <span>Jam lembur</span>
                <span>Keterangan</span>
              </div>
              {URUTAN_KELOMPOK.map((kelompok) => {
                const barisKelompok = barisTampil.filter(
                  (item) => kelompokKaryawan(item.jenis, item.isSupir) === kelompok,
                )
                if (barisKelompok.length === 0) return null
                return (
                  <Fragment key={kelompok}>
                    <p className="px-1 pt-2 text-xs font-semibold text-[var(--tinta-lembut)] sm:px-[0.85rem]">
                      {kelompok}
                    </p>
                    {barisKelompok.map((item) => {
                const jamKerja = hitungJamKerja(item.masuk, item.keluar)
                const batasMasuk =
                  item.jamMasukKaryawan && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.jamMasukKaryawan)
                    ? item.jamMasukKaryawan
                    : pengaturanShift[item.shift].mulai
                const terlambat =
                  item.status === 'hadir' && jamTerlambat(item.masuk, batasMasuk)
                const daftarBarangBorongan = barisBoronganTampil(item.karyawanId)
                return (
                  <div
                    key={item.karyawanId}
                    className="absensi-baris"
                  >
                    <div className="min-w-0">
                      <p className="absensi-nama">{item.nama}</p>
                      <p className="bantuan">
                        {LABEL_JENIS_KARYAWAN[item.jenis]}
                        {item.jamMasukKaryawan ? ` · jam masuk ${item.jamMasukKaryawan}` : ''}
                      </p>
                    </div>

                    <label className="flex items-center gap-2 lg:justify-center">
                      <input
                        type="checkbox"
                        className="cek-bahan"
                        checked={item.status === 'hadir'}
                        onChange={(e) => ubahMasuk(item, e.target.checked)}
                        disabled={menyimpan || sedangMemuat}
                        aria-label={`Masuk ${item.nama}`}
                      />
                      <span className="absensi-label bantuan">Masuk</span>
                    </label>

                    <label className="ruas">
                      <span className="absensi-label bantuan">Shift</span>
                      <select
                        value={item.shift}
                        onChange={(e) => ubahShift(item, e.target.value as ShiftHarian)}
                        disabled={item.status !== 'hadir' || menyimpan || sedangMemuat}
                        className="isian isian-ringkas"
                        aria-label={`Shift ${item.nama}`}
                      >
                        <option value="pagi">{LABEL_SHIFT.pagi}</option>
                        <option value="siang">{LABEL_SHIFT.siang}</option>
                      </select>
                    </label>

                    <label className="ruas">
                      <span className="absensi-label bantuan">Jam masuk</span>
                      <input
                        type="time"
                        value={item.masuk}
                        onChange={(e) => ubahBaris(item.karyawanId, { masuk: e.target.value })}
                        disabled={item.status !== 'hadir' || menyimpan || sedangMemuat}
                        className="isian isian-ringkas"
                        aria-label={`Jam masuk ${item.nama}`}
                      />
                    </label>

                    <label className="ruas">
                      <span className="absensi-label bantuan">Jam keluar</span>
                      <input
                        type="time"
                        value={item.keluar}
                        onChange={(e) => ubahBaris(item.karyawanId, { keluar: e.target.value })}
                        disabled={item.status !== 'hadir' || menyimpan || sedangMemuat}
                        className="isian isian-ringkas"
                        aria-label={`Jam keluar ${item.nama}`}
                      />
                    </label>

                    <div className="ruas">
                      <span className="absensi-label bantuan">Jam kerja</span>
                      <span className="isian-tetap isian-ringkas whitespace-nowrap">
                        {jamKerja === null ? '–' : `${jamTeks(jamKerja)} jam`}
                      </span>
                    </div>

                    <label className="ruas">
                      <span className="absensi-label bantuan">Jam lembur</span>
                      <input
                        type="number"
                        min="0"
                        max="99999999.99"
                        step="0.01"
                        value={item.lembur}
                        onChange={(e) => ubahBaris(item.karyawanId, { lembur: e.target.value })}
                        disabled={item.status !== 'hadir' || menyimpan || sedangMemuat}
                        className="isian isian-ringkas"
                        placeholder="0"
                        aria-label={`Jam lembur ${item.nama}`}
                      />
                    </label>

                    <div className="flex min-w-0 flex-col gap-1.5 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-2 lg:gap-y-1">
                      <span className="absensi-label bantuan">Keterangan</span>
                      {item.status === 'hadir' ? (
                        <>
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className={terlambat ? 'chip chip-selisih' : 'chip'}>
                              {terlambat ? 'Terlambat' : 'Tepat waktu'}
                            </span>
                            {setengahHari(item) && <span className="chip">Setengah hari</span>}
                          </span>
                          {item.isSupir && item.uangMakan !== null && (
                            <label className="flex min-h-9 items-center gap-1.5 text-sm">
                              <input
                                type="checkbox"
                                className="cek-bahan"
                                checked={item.supirHarian}
                                onChange={(e) =>
                                  ubahBaris(item.karyawanId, { supirHarian: e.target.checked })
                                }
                                disabled={menyimpan || sedangMemuat}
                              />
                              <span>
                                Supir/kernet{" "}
                                <span className="bantuan">· uang makan Rp.{angka(item.uangMakan)}</span>
                              </span>
                            </label>
                          )}
                          {item.jenis === 'campuran' && (
                            <select
                              value={item.jenisHari}
                              onChange={(e) =>
                                ubahBaris(item.karyawanId, {
                                  jenisHari: e.target.value as 'harian' | 'borongan' | '',
                                })
                              }
                              disabled={menyimpan || sedangMemuat}
                              className="isian isian-ringkas"
                              aria-label={`Jenis hari ${item.nama}`}
                            >
                              <option value="">Jenis hari…</option>
                              <option value="harian">Harian</option>
                              <option value="borongan">Borongan</option>
                            </select>
                          )}
                          {(item.jenis === 'borongan' ||
                            (item.jenis === 'campuran' && item.jenisHari === 'borongan')) && (
                            <div className="flex flex-col gap-1.5">
                              {!semuaHarga.some((h) => h.karyawan_id === item.karyawanId) ? (
                                <span className="bantuan">
                                  Tanpa barang yang dikerjakan. Belum ada harga barang untuk karyawan ini; atur di
                                  Data karyawan bila ada hasil borongan.
                                </span>
                              ) : (
                                <>
                                  {daftarBarangBorongan.map((barisBorongan, index) => (
                                    <div key={index} className="flex flex-wrap items-end gap-2">
                                      <label className="ruas min-w-0 flex-1 basis-full">
                                        <span className="absensi-label bantuan">
                                          {index === 0
                                            ? 'Barang borongan (opsional)'
                                            : `Barang borongan ${index + 1}`}
                                        </span>
                                        <select
                                          value={barisBorongan.barangId}
                                          onChange={(e) =>
                                            ubahBoronganHarian(
                                              item.karyawanId,
                                              index,
                                              'barangId',
                                              e.target.value,
                                            )
                                          }
                                          disabled={menyimpan || sedangMemuat}
                                          className="isian isian-ringkas"
                                          aria-label={`Barang borongan ${index + 1} ${item.nama}`}
                                        >
                                          <option value="">Tanpa barang dikerjakan</option>
                                          {semuaHarga
                                            .filter((h) => h.karyawan_id === item.karyawanId)
                                            .map((h) => (
                                              <option key={h.id} value={h.id}>
                                                {h.nama_barang} (Rp.{angka(h.harga)})
                                              </option>
                                            ))}
                                        </select>
                                      </label>
                                      <label className="ruas w-32">
                                        <span className="absensi-label bantuan">Jumlah barang</span>
                                        <input
                                          type="number"
                                          min="0"
                                          step="any"
                                          value={barisBorongan.jumlah}
                                          onChange={(e) =>
                                            ubahBoronganHarian(
                                              item.karyawanId,
                                              index,
                                              'jumlah',
                                              e.target.value,
                                            )
                                          }
                                          disabled={menyimpan || sedangMemuat}
                                          className="isian isian-ringkas"
                                          placeholder="0"
                                          aria-label={`Jumlah barang borongan ${index + 1} ${item.nama}`}
                                        />
                                      </label>
                                      {daftarBarangBorongan.length > 1 && (
                                        <button
                                          type="button"
                                          className="tombol min-h-9"
                                          disabled={menyimpan || sedangMemuat}
                                          onClick={() => hapusBarisBorongan(item.karyawanId, index)}
                                          aria-label={`Hapus barang borongan ${index + 1} ${item.nama}`}
                                        >
                                          Hapus
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                  <button
                                    type="button"
                                    className="tombol min-h-9 self-start"
                                    disabled={menyimpan || sedangMemuat}
                                    onClick={() => tambahBarisBorongan(item.karyawanId)}
                                  >
                                    <Plus size={14} />
                                    Tambah barang
                                  </button>
                                  <span className="bantuan">
                                    {(() => {
                                      const rincian = hasilBorongan(item.karyawanId, tanggal)
                                      if (rincian) {
                                        const total = rincian.reduce((akum, h) => akum + h.hasil, 0)
                                        return `Nominal: ${rincian
                                          .map(
                                            (h) =>
                                              `${h.namaBarang} ${angka(h.jumlah)} x Rp.${angka(h.harga)} = Rp.${angka(h.hasil)}`,
                                          )
                                          .join(' · ')}${rincian.length > 1 ? ` · Total Rp.${angka(total)}` : ''}`
                                      }
                                      const adaBarang = daftarBarangBorongan.some((b) => b.barangId)
                                      return adaBarang
                                        ? 'Isi jumlah barang untuk melihat nominal.'
                                        : 'Pilih barang dan isi jumlah untuk melihat nominal. Pilih Tanpa barang dikerjakan bila tidak ada hasil.'
                                    })()}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <select
                            value={item.status}
                            onChange={(e) =>
                              ubahBaris(item.karyawanId, {
                                status: e.target.value as StatusAbsensiKaryawan | '',
                                keterangan: '',
                              })
                            }
                            disabled={menyimpan || sedangMemuat}
                            className="isian isian-ringkas"
                            aria-label={`Status ${item.nama}`}
                          >
                            <option value="">Belum dicatat</option>
                            {STATUS_ABSENSI_KARYAWAN.filter((status) => status.id !== 'hadir').map((status) => (
                              <option key={status.id} value={status.id}>
                                {status.label}
                              </option>
                            ))}
                          </select>
                          {item.status !== '' && (
                            <input
                              type="text"
                              maxLength={500}
                              value={item.keterangan}
                              onChange={(e) => ubahBaris(item.karyawanId, { keterangan: e.target.value })}
                              disabled={menyimpan || sedangMemuat}
                              className="isian isian-ringkas"
                              placeholder="Catatan (opsional)"
                              aria-label={`Keterangan ${item.nama}`}
                            />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )
                    })}
                  </Fragment>
                )
              })}
            </div>
            <p className="bantuan">
              Jam kerja = jam keluar dikurangi jam masuk. Satu hari penuh 8 jam. Jam shift masih tersimpan di
              perangkat ini; jam masuk, jam keluar, dan penanda terlambat tersimpan di database.
            </p>

            {gajiBelumLengkap && (
              <p className="bantuan">Lengkapi gaji, hari kerja, dan tarif lembur semua karyawan Bulanan.</p>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                className="tombol tombol-utama min-h-11"
                disabled={menyimpan || sedangMemuat || baris.length === 0 || Boolean(pesanBacaDaftar || pesanBacaTanggal)}
                onClick={() => void simpanAbsensi()}
              >
                {menyimpan ? <Loader2 size={15} className="animate-spin" /> : <CalendarDays size={15} />}
                Simpan absensi
              </button>
              {pesan && (
                <p role="status" className="bantuan">
                  {pesan}
                </p>
              )}
            </div>
          </>
        )}
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'borongan-kelompok' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'borongan-kelompok' ? null : 'borongan-kelompok'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Users size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Borongan kelompok
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'borongan-kelompok' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Pekerja borongan di rumah. Anggota harus karyawan terdaftar dengan jenis borongan atau campuran. Leader menyerahkan daftar bulanan: hari masuk dan pendapatan tiap anggota dimasukkan ke sini.
              </p>
            </div>
          </div>
          {formKelompokTerbuka ? (
            <button
              type="button"
              className="tombol min-h-11"
              disabled={menyimpanKelompok}
              onClick={(e) => {
                e.stopPropagation()
                tutupFormKelompok()
              }}
            >
              <X size={15} />
              Tutup form
            </button>
          ) : (
            <button
              type="button"
              className="tombol min-h-11"
              disabled={menyimpanKelompok || memuatKelompok}
              onClick={(e) => {
                e.stopPropagation()
                bukaFormKelompokBaru()
              }}
            >
              <Plus size={15} />
              Tambah kelompok
            </button>
          )}
        </div>

        {pesanBacaKelompok && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesanBacaKelompok}
          </p>
        )}

        {pesanKelompok && !formKelompokTerbuka && (
          <p role="status" className="bantuan">
            {pesanKelompok}
          </p>
        )}

        {formKelompokTerbuka && (
          <form className="kaca-dalam flex flex-col gap-3 p-3" onSubmit={simpanKelompok}>
            <label className="ruas">
              <span className="label">Nama kelompok</span>
              <input
                type="text"
                value={formKelompokNama}
                onChange={(e) => setFormKelompokNama(e.target.value)}
                disabled={menyimpanKelompok}
                className="isian"
                placeholder="Contoh: Group Merah"
                maxLength={200}
              />
            </label>
            <div className="flex flex-col gap-2">
              <span className="label">Anggota dan leader</span>
              {formKelompokAnggota.map((anggota, index) => (
                <div key={index} className="flex flex-wrap items-end gap-2">
                  <label className="ruas min-w-0 flex-1 basis-full">
                    <span className="absensi-label bantuan">Karyawan anggota {index + 1}</span>
                    <select
                      value={anggota.nama}
                      onChange={(e) => ubahFormAnggota(index, e.target.value)}
                      disabled={menyimpanKelompok}
                      className="isian"
                      aria-label={`Karyawan anggota ${index + 1}`}
                    >
                      <option value="">Pilih karyawan borongan</option>
                      {karyawan
                        .filter((k) => k.jenis === 'borongan' || k.jenis === 'campuran')
                        .sort((a, b) => a.nama.localeCompare(b.nama))
                        .map((k) => {
                          const dipakaiLain = formKelompokAnggota.some(
                            (a, i) => i !== index && kunciNama(a.nama) === kunciNama(k.nama),
                          )
                          return (
                            <option key={k.id} value={k.nama} disabled={dipakaiLain}>
                              {k.nama}{k.jenis === 'campuran' ? ' (campuran)' : ''}
                            </option>
                          )
                        })}
                      {anggota.nama &&
                        !karyawan.some((k) => kunciNama(k.nama) === kunciNama(anggota.nama)) && (
                          <option value={anggota.nama}>{anggota.nama} (tidak terdaftar)</option>
                        )}
                    </select>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="leader-kelompok"
                      className="cek-bahan"
                      checked={anggota.pemimpin}
                      onChange={() => pilihLeader(index)}
                      disabled={menyimpanKelompok}
                      aria-label={`Jadikan leader anggota ${index + 1}`}
                    />
                    <span className="absensi-label bantuan">Leader</span>
                  </label>
                  {formKelompokAnggota.length > 1 && (
                    <button
                      type="button"
                      className="tombol min-h-9"
                      disabled={menyimpanKelompok}
                      onClick={() => hapusFormAnggota(index)}
                      aria-label={`Hapus anggota ${index + 1}`}
                    >
                      Hapus
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="tombol min-h-9 self-start"
                disabled={menyimpanKelompok || formKelompokAnggota.length >= 50}
                onClick={tambahFormAnggota}
              >
                <Plus size={14} />
                Tambah anggota
              </button>
            </div>
            {pesanKelompok && (
              <p role="alert" className="bantuan">
                {pesanKelompok}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="submit" className="tombol tombol-utama min-h-11" disabled={menyimpanKelompok}>
                {menyimpanKelompok ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Simpan kelompok
              </button>
              <button
                type="button"
                className="tombol min-h-11"
                disabled={menyimpanKelompok}
                onClick={tutupFormKelompok}
              >
                Batal
              </button>
            </div>
          </form>
        )}

        {memuatKelompok ? (
          <div className="kosong justify-center py-4">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat kelompok borongan</p>
          </div>
        ) : kelompokBorongan.length === 0 ? (
          <p className="bantuan">
            Belum ada kelompok borongan. Klik Tambah kelompok untuk mengisi nama kelompok, anggota, dan leader.
          </p>
        ) : (
          <>
            {!formKelompokTerbuka && (
              <div className="flex flex-col gap-2">
                {kelompokBorongan.map((g) => {
                  const leader = g.anggota.find((a) => a.pemimpin)?.nama ?? '-'
                  return (
                    <div key={g.id} className="kaca-dalam flex flex-wrap items-start justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium break-words">{g.nama}</p>
                        <p className="bantuan">
                          Leader: {leader} · Anggota: {g.anggota.map((a) => a.nama).join(', ')}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={kelompokDipilihId === g.id ? 'tombol tombol-utama min-h-11' : 'tombol min-h-11'}
                          disabled={menyimpanKelompok}
                          onClick={() => pilihKelompok(g.id)}
                          aria-label={`Pilih kelompok ${g.nama}`}
                          aria-pressed={kelompokDipilihId === g.id}
                        >
                          {kelompokDipilihId === g.id ? 'Dipilih' : 'Pilih'}
                        </button>
                        <button
                          type="button"
                          className="tombol min-h-11"
                          disabled={menyimpanKelompok}
                          onClick={() => bukaFormKelompokUbah(g)}
                          aria-label={`Ubah kelompok ${g.nama}`}
                        >
                          <Pencil size={14} />
                          Ubah
                        </button>
                        <button
                          type="button"
                          className="tombol min-h-11"
                          disabled={menyimpanKelompok}
                          onClick={() => void hapusKelompok(g)}
                          aria-label={`Hapus kelompok ${g.nama}`}
                        >
                          <Trash2 size={14} />
                          Hapus
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {kelompokAktif && (
              <form className="kaca-dalam flex flex-col gap-3 p-3" onSubmit={simpanMingguan} noValidate>
                <p className="text-sm font-semibold">Upah kelompok</p>
                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end">
                  <label className="ruas w-full sm:max-w-xs">
                    <span className="label">Kelompok</span>
                    <select
                      value={kelompokDipilihId}
                      onChange={(e) => pilihKelompok(e.target.value)}
                      disabled={menyimpanMingguan}
                      className="isian"
                    >
                      {kelompokBorongan.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.nama}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ruas w-full sm:max-w-[13rem]">
                    <span className="label">Bulan gajian</span>
                    <input
                      type="month"
                      value={bulanGajian}
                      onChange={(e) => {
                        setBulanGajian(e.target.value)
                        setDetailMingguanId(null)
                        setPesanMingguan(null)
                      }}
                      disabled={menyimpanMingguan}
                      className="isian"
                    />
                  </label>
                </div>
                <p className="bantuan">
                  {jumlahHariMingguan
                    ? `Bulan ${labelBulan(mingguMulai)} (${jumlahHariMingguan} hari). Isi hari masuk tiap anggota, pilih barang dan isi jumlah, lalu simpan. Pendapatan dihitung otomatis dari harga barang.`
                    : 'Pilih bulan gajian.'}
                </p>
                <div className="tabel-gulir">
                  <table className="tabel">
                    <thead>
                      <tr>
                        <th>Anggota</th>
                        <th className="angka">Hari masuk</th>
                        <th colSpan={2}>Barang dikerjakan</th>
                        <th className="angka">Pendapatan (Rp)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {anggotaMingguanTampil.map((a) => {
                        const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(a.nama))
                        const daftarHarga = pegawai
                          ? semuaHarga.filter((h) => h.karyawan_id === pegawai.id)
                          : []
                        const itemsBarang = barangItemsMingguan[kunciNama(a.nama)] ?? []
                        const pakaiOtomatis = itemsBarang.some((it) => it.nama.trim() !== '')
                        const upahOtomatis = pakaiOtomatis ? hitungUpahItems(a.nama, itemsBarang) : null
                        const hargaPanelTerbuka = aturHargaAnggota === a.nama
                        return (
                        <Fragment key={a.nama}>
                        <tr>
                          <td>
                            <div className="flex flex-col gap-1.5">
                              <span className="flex flex-wrap items-center gap-1.5">
                                {a.nama}
                                {a.pemimpin && <span className="chip">Leader</span>}
                              </span>
                              <button
                                type="button"
                                className="tombol tombol-halus min-h-9 self-start"
                                onClick={() => {
                                  setAturHargaAnggota(hargaPanelTerbuka ? null : a.nama)
                                  setPesanHargaAnggota(null)
                                  setFormHargaAnggotaBarang('')
                                  setFormHargaAnggotaNominal('')
                                }}
                              >
                                {hargaPanelTerbuka ? 'Tutup harga' : 'Atur harga'}
                              </button>
                            </div>
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              max={jumlahHariMingguan ?? undefined}
                              step={1}
                              value={a.teks}
                              onChange={(e) =>
                                setHariMasukMingguan((lama) => ({
                                  ...lama,
                                  [kunciNama(a.nama)]: e.target.value,
                                }))
                              }
                              disabled={menyimpanMingguan}
                              className="isian isian-ringkas w-24"
                              placeholder="0"
                              aria-label={`Hari masuk ${a.nama}`}
                            />
                          </td>
                          <td colSpan={2}>
                            <div className="flex flex-col gap-1.5">
                              {itemsBarang.length === 0 && (
                                <span className="bantuan">Belum ada barang</span>
                              )}
                              {itemsBarang.map((it, idx) => (
                                <div key={idx} className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    value={it.nama}
                                    onChange={(e) => ubahItemMingguan(a.nama, idx, { nama: e.target.value })}
                                    disabled={menyimpanMingguan}
                                    className="isian isian-ringkas w-48"
                                    aria-label={`Barang ${a.nama} ${idx + 1}`}
                                  >
                                    <option value="">Pilih barang…</option>
                                    {daftarHarga.map((h) => (
                                      <option key={h.id} value={h.nama_barang}>
                                        {h.nama_barang} (Rp.{angka(h.harga)})
                                      </option>
                                    ))}
                                    {it.nama !== '' &&
                                      !daftarHarga.some(
                                        (h) => kunciNama(h.nama_barang) === kunciNama(it.nama),
                                      ) && (
                                        <option value={it.nama}>{it.nama} (harga belum diatur)</option>
                                      )}
                                  </select>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={it.jumlah}
                                    onChange={(e) => ubahItemMingguan(a.nama, idx, { jumlah: e.target.value })}
                                    disabled={menyimpanMingguan}
                                    className="isian isian-ringkas w-24"
                                    placeholder="Jumlah"
                                    aria-label={`Jumlah barang ${a.nama} ${idx + 1}`}
                                  />
                                  <button
                                    type="button"
                                    className="tombol min-h-9"
                                    disabled={menyimpanMingguan}
                                    onClick={() => hapusItemMingguan(a.nama, idx)}
                                    aria-label={`Hapus barang ${idx + 1} ${a.nama}`}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                className="tombol min-h-9 self-start"
                                disabled={menyimpanMingguan || itemsBarang.length >= 50}
                                onClick={() => tambahItemMingguan(a.nama)}
                              >
                                <Plus size={14} />
                                Tambah barang
                              </button>
                            </div>
                          </td>
                          <td>
                            {pakaiOtomatis ? (
                              <div className="flex flex-col items-end gap-1">
                                <span className="isian-tetap isian-ringkas whitespace-nowrap">
                                  {upahOtomatis === null ? '—' : `Rp.${angka(upahOtomatis)}`}
                                </span>
                                <span className="bantuan">Otomatis dari barang</span>
                              </div>
                            ) : (
                              <RupiahInput
                                nilai={a.uang}
                                onNilai={(v) =>
                                  setPendapatanMingguan((lama) => ({
                                    ...lama,
                                    [kunciNama(a.nama)]: v,
                                  }))
                                }
                                disabled={menyimpanMingguan}
                                aria-label={`Pendapatan ${a.nama}`}
                              />
                            )}
                          </td>
                        </tr>
                        {hargaPanelTerbuka && (
                          <tr>
                            <td colSpan={5}>
                              <div className="kaca-dalam flex flex-col gap-2 p-3">
                                <p className="text-sm font-semibold">Harga barang {a.nama}</p>
                                {!pegawai ? (
                                  <p className="bantuan">
                                    Karyawan {a.nama} belum terdaftar. Daftarkan dulu di Data karyawan.
                                  </p>
                                ) : (
                                  <>
                                    {daftarHarga.length === 0 ? (
                                      <p className="bantuan">Belum ada harga barang.</p>
                                    ) : (
                                      <ul className="flex flex-col gap-1.5">
                                        {daftarHarga.map((h) => (
                                          <li key={h.id} className="flex items-center justify-between gap-2 text-sm">
                                            <span className="min-w-0 truncate">{h.nama_barang}</span>
                                            <span className="flex items-center gap-2">
                                              <span className="angka">Rp.{angka(h.harga)}</span>
                                              <button
                                                type="button"
                                                className="tombol min-h-9"
                                                disabled={menyimpanHargaAnggota}
                                                onClick={() => void hapusHargaAnggota(h.id)}
                                              >
                                                Hapus
                                              </button>
                                            </span>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                    <form
                                      className="flex flex-wrap items-end gap-2"
                                      onSubmit={(e) => void simpanHargaAnggota(e, a.nama)}
                                    >
                                      <label className="ruas min-w-0 flex-1">
                                        <span className="label">Nama barang</span>
                                        <input
                                          type="text"
                                          maxLength={200}
                                          value={formHargaAnggotaBarang}
                                          onChange={(e) => setFormHargaAnggotaBarang(e.target.value)}
                                          disabled={menyimpanHargaAnggota}
                                          className="isian"
                                          placeholder="Mis. barang A"
                                        />
                                      </label>
                                      <label className="ruas w-32">
                                        <span className="label">Harga (Rp)</span>
                                        <RupiahInput
                                          nilai={formHargaAnggotaNominal}
                                          onNilai={setFormHargaAnggotaNominal}
                                          disabled={menyimpanHargaAnggota}
                                        />
                                      </label>
                                      <button
                                        type="submit"
                                        className="tombol tombol-utama min-h-11"
                                        disabled={menyimpanHargaAnggota}
                                      >
                                        Tambah
                                      </button>
                                    </form>
                                    {pesanHargaAnggota && (
                                      <p role="status" className="bantuan">
                                        {pesanHargaAnggota}
                                      </p>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                        </Fragment>
                        )
                      })}
                      <tr>
                        <td className="font-semibold">Total</td>
                        <td className="angka font-semibold">{totalHariMingguan} hari</td>
                        <td colSpan={2} />
                        <td className="angka font-semibold">Rp.{angka(totalPendapatanAngka)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="bantuan">
                  Isi hari masuk dan barang yang dikerjakan tiap anggota. Pendapatan dihitung otomatis dari
                  jumlah barang × harga barang karyawan. Bila tidak memilih barang, Pendapatan bisa diisi manual.
                  Tekan Atur harga untuk menambah atau menghapus harga barang anggota. Total semua anggota
                  tercatat sebagai Gaji borongan di Biaya Operasional.
                </p>
                {mingguanAktif && (
                  <p className="bantuan">Bulan ini sudah tercatat. Ubah isian lalu simpan untuk memperbarui.</p>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button type="submit" className="tombol tombol-utama min-h-11" disabled={menyimpanMingguan}>
                    {menyimpanMingguan ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    Simpan upah kelompok
                  </button>
                  {pesanMingguan && (
                    <p role="status" className="bantuan">
                      {pesanMingguan}
                    </p>
                  )}
                </div>
              </form>
            )}

            {kelompokAktif && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">Riwayat upah kelompok · {kelompokAktif.nama}</p>
                {riwayatMingguan.length === 0 ? (
                  <p className="bantuan">Belum ada catatan upah kelompok untuk kelompok ini.</p>
                ) : (
                  <div className="tabel-gulir">
                    <table className="tabel">
                      <thead>
                        <tr>
                          <th>Periode</th>
                          <th className="angka">Total pendapatan</th>
                          <th className="angka">Total hari</th>
                          <th>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {riwayatMingguan.map((m) => {
                          const terbuka = detailMingguanId === m.id
                          return (
                            <Fragment key={m.id}>
                              <tr>
                                <td>{labelBulan(m.mulai)}</td>
                                <td className="angka">Rp.{angka(m.totalPendapatan)}</td>
                                <td className="angka">{m.totalHari} hari</td>
                                <td>
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      className="tombol min-h-11"
                                      aria-expanded={terbuka}
                                      onClick={() => setDetailMingguanId(terbuka ? null : m.id)}
                                    >
                                      {terbuka ? 'Tutup' : 'Lihat'}
                                    </button>
                                    <button
                                      type="button"
                                      className="tombol min-h-11"
                                      disabled={menyimpanMingguan}
                                      onClick={() => void hapusMingguan(m)}
                                      aria-label={`Hapus catatan ${labelBulan(m.mulai)}`}
                                    >
                                      <Trash2 size={14} />
                                      Hapus
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {terbuka && (
                                <tr className="baris-rincian">
                                  <td colSpan={4}>
                                    <div className="flex w-full flex-col gap-2 text-left">
                                      <p className="bantuan">
                                        {kelompokAktif.nama} · {labelBulan(m.mulai)}
                                      </p>
                                      <ul className="flex flex-col gap-1.5">
                                        {m.anggota.map((a, i) => (
                                          <li
                                            key={`${a.nama}-${i}`}
                                            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--garis)] pb-1.5 text-sm last:border-b-0 last:pb-0"
                                          >
                                            <span className="font-medium">{a.nama}</span>
                                            {a.pemimpin && <span className="chip">Leader</span>}
                                            <span className="bantuan">{a.hariMasuk} hari</span>
                                            {a.barangItems.length > 0 ? (
                                              <span className="bantuan">
                                                {a.barangItems
                                                  .map((it) => `${it.nama}${it.jumlah > 0 ? ` × ${it.jumlah}` : ''}`)
                                                  .join(', ')}
                                              </span>
                                            ) : a.namaBarang ? (
                                              <span className="bantuan">
                                                {a.namaBarang}
                                                {a.jumlahBarang > 0 ? ` × ${a.jumlahBarang}` : ''}
                                              </span>
                                            ) : null}
                                            <span className="bantuan angka">Rp.{angka(a.upah)}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'rekap-absensi' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'rekap-absensi' ? null : 'rekap-absensi'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <CalendarDays size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Rekap absensi
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'rekap-absensi' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Pilih rentang tanggal. Lihat per karyawan atau per tanggal: siapa yang hadir, telat, izin, atau tidak masuk.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip chip-kaca">{rekapTotal.total} catatan</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                eksporCsvRekap()
              }}
              disabled={
                memuatRekap ||
                !rekapMulai ||
                !rekapSelesai ||
                rekapMulai > rekapSelesai ||
                rekapTotal.total === 0
              }
              className="tombol tombol-halus"
            >
              <Download size={16} />
              Unduh CSV untuk Excel
            </button>
          </div>
        </div>

        {pesanEksporRekap && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesanEksporRekap}
          </p>
        )}

        <div className="segmen self-start" role="group" aria-label="Tampilan rekap absensi">
          <button
            type="button"
            onClick={() => setTampilanRekap('karyawan')}
            aria-pressed={tampilanRekap === 'karyawan'}
          >
            Per karyawan
          </button>
          <button
            type="button"
            onClick={() => setTampilanRekap('tanggal')}
            aria-pressed={tampilanRekap === 'tanggal'}
          >
            Per tanggal
          </button>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <label className="ruas w-full sm:max-w-xs">
            <span className="label">Dari tanggal</span>
            <input
              type="date"
              value={rekapMulai}
              onChange={(e) => setRekapMulai(e.target.value)}
              disabled={memuatRekap}
              className="isian"
            />
          </label>
          <label className="ruas w-full sm:max-w-xs">
            <span className="label">Sampai tanggal</span>
            <input
              type="date"
              value={rekapSelesai}
              onChange={(e) => setRekapSelesai(e.target.value)}
              disabled={memuatRekap}
              className="isian"
            />
          </label>
        </div>
        <p className="bantuan">
          Total di sini hanya upah kehadiran, lembur, dan uang makan supir/kernet. Potongan, bonus, THR, reward, dan
          tunjangan belum dihitung. Karena itu totalnya bisa berbeda dari Rekap Gaji.
        </p>
        <p className="bantuan">
          {!rekapMulai || !rekapSelesai || rekapMulai > rekapSelesai
            ? 'Tanggal akhir harus sama atau setelah tanggal awal.'
            : memuatRekap
              ? 'Memuat rekap...'
              : `${rekapTotal.total} catatan, ${rekapTotal.hadir} hadir, ${rekapTotal.telat} telat. Upah Rp.${rekapTotal.upah === null ? '-' : angka(rekapTotal.upah)}${rekapTotal.uangMakan > 0 ? ` (termasuk uang makan Rp.${angka(rekapTotal.uangMakan)})` : ''}, lembur Rp.${angka(rekapTotal.lembur)}, total gaji Rp.${rekapTotal.upah === null ? '-' : angka(rekapTotal.upah + rekapTotal.lembur)}`}
        </p>

        {memuatRekap ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat rekap absensi</p>
          </div>
        ) : tampilanRekap === 'tanggal' ? (
          rekapPerTanggal.length === 0 ? (
            <p className="bantuan">Belum ada catatan absensi pada rentang tanggal ini.</p>
          ) : (
            <div className="tabel-gulir">
              <table className="tabel tabel-nama-lengket">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Status</th>
                    <th>Jam kerja</th>
                    <th className="angka">Lembur</th>
                    <th>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {rekapPerTanggal.map((hari) => (
                    <Fragment key={hari.tanggal}>
                      <tr>
                        <td colSpan={5} className="text-xs font-semibold text-[var(--tinta-lembut)]">
                          {tanggalTampil(hari.tanggal)} · {hari.hadir} hadir, {hari.telat} telat, {hari.izin} izin,{' '}
                          {hari.tanpa} tanpa upah, {hari.tidak} tidak dijadwalkan
                        </td>
                      </tr>
                      {hari.catatan.map((r) => {
                        const label =
                          STATUS_ABSENSI_KARYAWAN.find((s) => s.id === r.status)?.label ?? r.status
                        const jamKerja =
                          r.jam_masuk && r.jam_keluar
                            ? hitungJamKerja(r.jam_masuk.slice(0, 5), r.jam_keluar.slice(0, 5))
                            : null
                        const pegawai = karyawan.find((k) => kunciNama(k.nama) === kunciNama(r.nama))
                        const setengahHariIni =
                          r.status === 'hadir' && jamKerja !== null && jamKerja < JAM_KERJA_PENUH
                        const hariBorongan =
                          r.status === 'hadir' &&
                          (r.jenis_hari === 'borongan' ||
                            pegawai?.jenis === 'borongan' ||
                            r.borongan_item.length > 0)
                        const hasil =
                          hariBorongan && pegawai ? hasilBoronganCatatan(r, pegawai.id) : []
                        const totalHasil = hasil.reduce((akum, h) => akum + h.hasil, 0)
                        return (
                          <tr key={r.id}>
                            <td>{r.nama}</td>
                            <td>
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span>{label}</span>
                                {r.status === 'hadir' && r.terlambat && (
                                  <span className="chip chip-selisih">Terlambat</span>
                                )}
                                {setengahHariIni && <span className="chip">Setengah hari</span>}
                                {r.status === 'hadir' && r.is_supir && (
                                  <span className="chip">Supir/kernet</span>
                                )}
                                {hariBorongan && <span className="chip">Borongan</span>}
                              </span>
                            </td>
                            <td>
                              {r.jam_masuk && r.jam_keluar ? (
                                <span className="bantuan">
                                  {r.jam_masuk.slice(0, 5)}–{r.jam_keluar.slice(0, 5)}
                                  {jamKerja !== null ? ` · ${jamTeks(jamKerja)} jam` : ''}
                                </span>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="angka">
                              {r.jam_lembur > 0
                                ? `${jamTeks(r.jam_lembur)} jam · Rp.${angka(r.nominal_lembur)}`
                                : '-'}
                            </td>
                            <td>
                              <span className="flex flex-col gap-1">
                                {r.status === 'hadir' && r.is_supir && (
                                  <span className="bantuan">
                                    Supir/kernet{pegawai && pegawai.uang_makan !== null ? ` · uang makan Rp.${angka(pegawai.uang_makan)}` : ''}
                                  </span>
                                )}
                                {r.keterangan && <span>{r.keterangan}</span>}
                                {hariBorongan && (
                                  <span className="bantuan">
                                    {hasil.length === 0
                                      ? 'Tanpa barang dikerjakan'
                                      : `Hasil: ${hasil
                                          .map(
                                            (h) =>
                                              `${h.namaBarang} ${angka(h.jumlah)} x Rp.${angka(h.harga)} = Rp.${angka(h.hasil)}`,
                                          )
                                          .join(' · ')}${hasil.length > 1 ? ` · Total Rp.${angka(totalHasil)}` : ''}`}
                                  </span>
                                )}
                                {!r.keterangan && !hariBorongan && !(r.status === 'hadir' && r.is_supir) && '-'}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="tabel-gulir">
            <table className="tabel tabel-rekap-karyawan tabel-nama-lengket">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th className="angka">Hadir</th>
                  <th className="angka">Telat</th>
                  <th className="angka">Setengah hari</th>
                  <th className="angka">Izin dibayar</th>
                  <th className="angka">Tanpa upah</th>
                  <th className="angka">Tidak dijadwalkan</th>
                  <th className="angka">Total</th>
                  <th className="angka">Upah</th>
                  <th className="angka">Lembur</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {rekapPerKaryawan.map((item, indeks) => {
                  const terbuka = detailRekapId === item.id
                  const awalKelompok =
                    indeks === 0 || rekapPerKaryawan[indeks - 1].kelompok !== item.kelompok
                  return (
                    <Fragment key={item.id}>
                      {awalKelompok && (
                        <tr className="baris-kelompok">
                          <td colSpan={11} className="text-xs font-semibold text-[var(--tinta-lembut)]">
                            {item.kelompok}
                          </td>
                        </tr>
                      )}
                      <tr className="baris-karyawan-rekap">
                        <td>{item.nama}</td>
                        <td className="angka">{item.hadir}</td>
                        <td className="angka">{item.telat}</td>
                        <td className="angka">{item.setengah}</td>
                        <td className="angka">{item.izin}</td>
                        <td className="angka">{item.tanpa}</td>
                        <td className="angka">{item.tidak}</td>
                        <td className="angka">{item.total}</td>
                        <td className="angka">
                          {item.upah === null ? '-' : `Rp.${angka(item.upah)}`}
                          {item.uangMakan > 0 && (
                            <span className="bantuan block">termasuk uang makan Rp.{angka(item.uangMakan)}</span>
                          )}
                        </td>
                        <td className="angka">{item.lembur > 0 ? `Rp.${angka(item.lembur)}` : '-'}</td>
                        <td>
                          <button
                            type="button"
                            className="tombol min-h-9"
                            aria-expanded={terbuka}
                            onClick={() => setDetailRekapId(terbuka ? null : item.id)}
                          >
                            {terbuka ? 'Tutup' : 'Lihat'}
                          </button>
                        </td>
                      </tr>
                      {terbuka && detailRekapKaryawan && (
                        <tr className="baris-rincian">
                          <td colSpan={11}>
                            <div className="flex w-full flex-col gap-2.5 text-left">
                              <p className="bantuan">
                                Rincian absensi {tanggalTampil(rekapMulai)} s/d {tanggalTampil(rekapSelesai)}
                              </p>
                              {(() => {
                                const catatan = rekapAbsensi
                                  .filter((r) => kunciNama(r.nama) === kunciNama(item.nama))
                                  .slice()
                                  .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
                                if (catatan.length === 0) {
                                  return (
                                    <p className="bantuan">Belum ada catatan absensi pada rentang tanggal ini.</p>
                                  )
                                }
                                return (
                                  <ul className="flex flex-col gap-1.5">
                                    {catatan.map((r) => {
                                      const label =
                                        STATUS_ABSENSI_KARYAWAN.find((s) => s.id === r.status)?.label ?? r.status
                                      const jamKerja =
                                        r.jam_masuk && r.jam_keluar
                                          ? hitungJamKerja(r.jam_masuk.slice(0, 5), r.jam_keluar.slice(0, 5))
                                          : null
                                      const hariBorongan =
                                        r.status === 'hadir' &&
                                        (r.jenis_hari === 'borongan' ||
                                          detailRekapKaryawan.jenis === 'borongan' ||
                                          r.borongan_item.length > 0)
                                      const hasil = hariBorongan
                                        ? hasilBoronganCatatan(r, detailRekapKaryawan.id)
                                        : []
                                      const totalHasil = hasil.reduce((akum, h) => akum + h.hasil, 0)
                                      const uangMakanHari =
                                        karyawan.find((k) => k.id === detailRekapKaryawan.id)?.uang_makan ?? null
                                      const upahSupirHari =
                                        karyawan.find((k) => k.id === detailRekapKaryawan.id)?.upah_supir ?? null
                                      return (
                                        <li
                                          key={r.id}
                                          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--garis)] pb-1.5 text-sm last:border-b-0 last:pb-0"
                                        >
                                          <span className="angka font-medium">{tanggalTampil(r.tanggal)}</span>
                                          <span>{label}</span>
                                          {r.status === 'hadir' && r.terlambat && (
                                            <span className="chip chip-selisih">Terlambat</span>
                                          )}
                                          {r.jam_masuk && r.jam_keluar && (
                                            <span className="bantuan">
                                              {r.jam_masuk.slice(0, 5)}–{r.jam_keluar.slice(0, 5)}
                                              {jamKerja !== null ? ` · ${jamTeks(jamKerja)} jam` : ''}
                                            </span>
                                          )}
                                          {r.jam_lembur > 0 && (
                                            <span className="bantuan">
                                              Lembur {jamTeks(r.jam_lembur)} jam · Rp.{angka(r.nominal_lembur)}
                                            </span>
                                          )}
                                          {r.status === 'hadir' && r.is_supir && (
                                            <span className="chip">Supir/kernet</span>
                                          )}
                                          {r.status === 'hadir' && r.is_supir && uangMakanHari !== null && (
                                            <span className="bantuan">
                                              Uang makan Rp.{angka(uangMakanHari)}
                                            </span>
                                          )}
                                          {r.status === 'hadir' && r.is_supir && upahSupirHari !== null && (
                                            <span className="bantuan">
                                              Upah supir Rp.{angka(upahSupirHari)}
                                            </span>
                                          )}
                                          {hariBorongan && <span className="chip">Borongan</span>}
                                          {hariBorongan && (
                                            <span className="bantuan">
                                              {hasil.length === 0
                                                ? 'Tanpa barang dikerjakan'
                                                : `Hasil: ${hasil
                                                    .map(
                                                      (h) =>
                                                        `${h.namaBarang} ${angka(h.jumlah)} x Rp.${angka(h.harga)} = Rp.${angka(h.hasil)}`,
                                                    )
                                                    .join(' · ')}${hasil.length > 1 ? ` · Total Rp.${angka(totalHasil)}` : ''}`}
                                            </span>
                                          )}
                                          {r.keterangan && <span className="bantuan">{r.keterangan}</span>}
                                        </li>
                                      )
                                    })}
                                  </ul>
                                )
                              })()}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
                <tr className="baris-total-rekap">
                  <td className="font-semibold">Total</td>
                  <td className="angka font-semibold">{rekapTotal.hadir}</td>
                  <td className="angka font-semibold">{rekapTotal.telat}</td>
                  <td className="angka font-semibold">{rekapTotal.setengah}</td>
                  <td className="angka font-semibold">{rekapTotal.izin}</td>
                  <td className="angka font-semibold">{rekapTotal.tanpa}</td>
                  <td className="angka font-semibold">{rekapTotal.tidak}</td>
                  <td className="angka font-semibold">{rekapTotal.total}</td>
                  <td className="angka font-semibold">
                    {rekapTotal.upah === null ? '-' : `Rp.${angka(rekapTotal.upah)}`}
                    {rekapTotal.uangMakan > 0 && (
                      <span className="bantuan block font-normal">
                        termasuk uang makan Rp.{angka(rekapTotal.uangMakan)}
                      </span>
                    )}
                  </td>
                  <td className="angka font-semibold">{rekapTotal.lembur > 0 ? `Rp.${angka(rekapTotal.lembur)}` : '-'}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}

      </section>

      <section
        className={`kaca flex flex-col gap-2 p-3 sm:p-4 ${bagianTerbuka === 'rekap-borongan' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'rekap-borongan' ? null : 'rekap-borongan'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <CalendarDays size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Rekap borongan
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'rekap-borongan' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Jumlah barang dikerjakan dan upah borongan per karyawan. Pilih rentang tanggal, lalu klik Detail untuk
                melihat rincian barang per karyawan. Gaji harian terpisah di Rekap absensi.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{rekapBoronganPeriode.filter((item) => item.nama.toLowerCase().includes(cariBorongan.toLowerCase())).length} karyawan</span>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="ruas w-40">
            <span className="label">Dari tanggal</span>
            <input
              type="date"
              value={boronganMulai}
              onChange={(e) => setBoronganMulai(e.target.value)}
              disabled={memuatBorongan}
              className="isian"
            />
          </label>
          <label className="ruas w-40">
            <span className="label">Sampai tanggal</span>
            <input
              type="date"
              value={boronganSelesai}
              onChange={(e) => setBoronganSelesai(e.target.value)}
              disabled={memuatBorongan}
              className="isian"
            />
          </label>
          <label className="ruas w-48">
            <span className="label">Cari nama</span>
            <input
              type="search"
              value={cariBorongan}
              onChange={(e) => setCariBorongan(e.target.value)}
              disabled={memuatBorongan}
              className="isian"
              placeholder="Ketik nama karyawan"
            />
          </label>
          <p className="bantuan self-end pb-2">
            {!boronganMulai || !boronganSelesai || boronganMulai > boronganSelesai
              ? 'Tanggal akhir harus sama atau setelah tanggal awal.'
              : memuatBorongan
                ? 'Memuat...'
                : `${rekapBoronganPeriode.filter((item) => item.nama.toLowerCase().includes(cariBorongan.toLowerCase())).length} karyawan`}
          </p>
        </div>

        {memuatBorongan ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat rekap borongan</p>
          </div>
        ) : rekapBoronganPeriodeUrut.filter((item) => item.nama.toLowerCase().includes(cariBorongan.toLowerCase())).length === 0 ? (
          <p className="bantuan">Belum ada hasil borongan pada rentang tanggal ini.</p>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th aria-sort={ariaUrutBorongan('nama')}>
                    <UrutJudul label="Karyawan" kunci="nama" urut={urutBorongan} onKlik={klikUrutBorongan} />
                  </th>
                  <th className="angka" aria-sort={ariaUrutBorongan('hari')}>
                    <UrutJudul label="Hari borongan" kunci="hari" urut={urutBorongan} onKlik={klikUrutBorongan} />
                  </th>
                  <th className="angka" aria-sort={ariaUrutBorongan('total')}>
                    <UrutJudul label="Upah borongan" kunci="total" urut={urutBorongan} onKlik={klikUrutBorongan} />
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rekapBoronganPeriodeUrut
                  .filter((item) => item.nama.toLowerCase().includes(cariBorongan.toLowerCase()))
                  .map((item) => (
                  <Fragment key={item.nama}>
                    <tr>
                      <td className="font-medium">{item.nama}</td>
                      <td className="angka">{item.hari}</td>
                      <td className="angka font-semibold">Rp.{angka(item.total)}</td>
                      <td className="angka">
                        <button
                          type="button"
                          className="tombol tombol-halus"
                          onClick={() =>
                            setDetailBorongan((b) => (b === item.nama ? null : item.nama))
                          }
                        >
                          {detailBorongan === item.nama ? 'Tutup' : 'Detail'}
                        </button>
                      </td>
                    </tr>
                    {detailBorongan === item.nama && (
                      <tr>
                        <td colSpan={4} className="bg-[var(--color-permukaan-2)]">
                          <table className="w-full text-sm leading-tight">
                            <tbody>
                              {item.items.length === 0 ? (
                                <tr>
                                  <td colSpan={7} className="bantuan">Tanpa barang dikerjakan</td>
                                </tr>
                              ) : (
                                item.items.map((h, idx) => (
                                  <tr key={idx}>
                                    <td className="w-24 font-medium">{h.namaBarang}</td>
                                    <td className="w-4 text-right">:</td>
                                    <td className="w-12 text-right tabular-nums">{angka(h.jumlah)}</td>
                                    <td className="w-6 text-center">×</td>
                                    <td className="w-16 text-right tabular-nums">Rp.{angka(h.harga)}</td>
                                    <td className="w-4 text-center">=</td>
                                    <td className="w-20 text-right tabular-nums font-medium">Rp.{angka(h.hasil)}</td>
                                  </tr>
                                ))
                              )}
                              <tr className="border-t border-[var(--color-garis)]">
                                <td colSpan={6} className="pt-0.5 font-semibold">Total</td>
                                <td className="pt-0.5 text-right tabular-nums font-semibold">Rp.{angka(item.total)}</td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                <tr className="baris-total-rekap">
                  <td className="font-semibold">Total</td>
                  <td className="angka font-semibold">
                                         {rekapBoronganPeriode.filter((item) => item.nama.toLowerCase().includes(cariBorongan.toLowerCase())).reduce((akum, item) => akum + item.hari, 0)}
                  </td>
                  <td className="angka font-semibold">
                                         Rp.{angka(rekapBoronganPeriode.filter((item) => item.nama.toLowerCase().includes(cariBorongan.toLowerCase())).reduce((akum, item) => akum + item.total, 0))}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

    </div>
  )
}
