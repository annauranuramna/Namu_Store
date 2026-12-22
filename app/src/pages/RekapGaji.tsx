import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, CircleAlert, Download, FileSpreadsheet, Loader2, Printer, Receipt, Save } from 'lucide-react'
import RupiahInput from '../components/RupiahInput'
import ImporPayrollExcel from '../components/ImporPayrollExcel'
import { izinMaster, type Peran } from '../lib/izin'
import { supabase } from '../lib/supabase'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import {
  ringkasanGajiKaryawan,
  JENIS_POTONGAN_KARYAWAN,
  JENIS_BIAYA_OPERASIONAL,
  type Karyawan,
  type BiayaOperasional,
  type RingkasanGajiKaryawan,
  type JenisPotonganKaryawan,
} from '../lib/biaya-operasional'

type BarisGaji = RingkasanGajiKaryawan & {
  nama: string
  jenis: Karyawan['jenis']
  divisi: string | null
  gajiPokok: number | null
  hariKerjaTerjadwal: number | null
}

function awalBulan(isoBulan: string) {
  return `${isoBulan}-01`
}

function akhirBulan(isoBulan: string) {
  if (!/^\d{4}-\d{2}$/.test(isoBulan)) return ''
  const [y, m] = isoBulan.split('-').map(Number)
  const akhir = new Date(y, m, 0)
  return `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`
}

function bulanIni() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function tanggalValid(teks: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks)) return false
  const waktu = new Date(`${teks}T00:00:00.000Z`).getTime()
  return Number.isFinite(waktu) && new Date(waktu).toISOString().slice(0, 10) === teks
}

function geserBulan(isoBulan: string, selisih: number) {
  if (!/^\d{4}-\d{2}$/.test(isoBulan)) return ''
  const [y, m] = isoBulan.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + selisih, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

// Pola default rentang gaji seperti file Excel klien: 24 bulan sebelumnya s/d 23 bulan terpilih.
function rentangPola(isoBulan: string) {
  const sebelum = geserBulan(isoBulan, -1)
  return {
    mulai: sebelum ? `${sebelum}-24` : '',
    selesai: /^\d{4}-\d{2}$/.test(isoBulan) ? `${isoBulan}-23` : '',
  }
}

function namaBulan(isoBulan: string) {
  if (!/^\d{4}-\d{2}$/.test(isoBulan)) return '-'
  const [y, m] = isoBulan.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function selisihHari(mulai: string, selesai: string) {
  const a = Date.parse(`${mulai}T00:00:00.000Z`)
  const b = Date.parse(`${selesai}T00:00:00.000Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return -1
  return Math.round((b - a) / 86_400_000)
}

function BarisSlip({ label, nilai }: { label: string; nilai: number }) {
  return (
    <>
      <dt className="bantuan">{label}</dt>
      <dd className="angka text-right">Rp.{angka(nilai)}</dd>
    </>
  )
}

function labelJenis(j: Karyawan['jenis']) {
  return j === 'bulanan' ? 'Bulanan' : j === 'borongan' ? 'Borongan' : j === 'harian' ? 'Harian' : 'Campuran'
}

export default function RekapGaji({
  peran,
}: {
  peran: Peran
}) {
  const [bulan, setBulan] = useState(bulanIni)
  const [karyawan, setKaryawan] = useState<Karyawan[]>([])
  const [absensi, setAbsensi] = useState<{ nama: string; tanggal: string; status: string; jam_lembur: number; nominal_lembur: number; setengah_hari: boolean | null }[]>([])
  const [biaya, setBiaya] = useState<BiayaOperasional[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [slip, setSlip] = useState<BarisGaji | null>(null)
  const [pool, setPool] = useState(0)
  const [poolInput, setPoolInput] = useState('')
  const [menyimpanPool, setMenyimpanPool] = useState(false)
  const [pesanPool, setPesanPool] = useState<string | null>(null)
  const [menyimpanCatatGaji, setMenyimpanCatatGaji] = useState(false)
  const [pesanCatatGaji, setPesanCatatGaji] = useState<string | null>(null)
  const [menyimpanCatatPotongan, setMenyimpanCatatPotongan] = useState(false)
  const [pesanCatatPotongan, setPesanCatatPotongan] = useState<string | null>(null)
  const [potonganKaryawanId, setPotonganKaryawanId] = useState('')
  const [potonganJenis, setPotonganJenis] = useState<JenisPotonganKaryawan | ''>('')
  const [potonganNilai, setPotonganNilai] = useState('')
  const [potonganTanggal, setPotonganTanggal] = useState(() => new Date().toISOString().slice(0, 10))
  const [potonganKeterangan, setPotonganKeterangan] = useState('')
  const [catatBiayaJenis, setCatatBiayaJenis] = useState('')
  const [catatBiayaKaryawanId, setCatatBiayaKaryawanId] = useState('')
  const [catatBiayaNilai, setCatatBiayaNilai] = useState('')
  const [catatBiayaTanggal, setCatatBiayaTanggal] = useState(() => new Date().toISOString().slice(0, 10))
  const [catatBiayaKeterangan, setCatatBiayaKeterangan] = useState('')
  const [menyimpanCatatBiaya, setMenyimpanCatatBiaya] = useState(false)
  const [pesanCatatBiaya, setPesanCatatBiaya] = useState<string | null>(null)
  const [modePeriode, setModePeriode] = useState<'bulan' | 'rentang'>('bulan')
  const [rentangMulai, setRentangMulai] = useState(() => rentangPola(bulanIni()).mulai)
  const [rentangSelesai, setRentangSelesai] = useState(() => rentangPola(bulanIni()).selesai)
  const [imporTerbuka, setImporTerbuka] = useState(false)
  const [pesanImpor, setPesanImpor] = useState<string | null>(null)
  const [riwayatImpor, setRiwayatImpor] = useState<{ tanggal: string; ringkasan: string } | null>(() => {
    try {
      const mentah = localStorage.getItem('namu-payroll-impor-terakhir')
      return mentah ? (JSON.parse(mentah) as { tanggal: string; ringkasan: string }) : null
    } catch {
      return null
    }
  })
  const [cadanganImpor, setCadanganImpor] = useState<{
    mulai: string
    selesai: string
    nama: string[]
    absensi: Record<string, unknown>[]
    biaya: Record<string, unknown>[]
    tanggal: string
  } | null>(() => {
    try {
      const mentah = localStorage.getItem('namu-payroll-cadangan-impor-terakhir')
      return mentah ? (JSON.parse(mentah) as {
        mulai: string
        selesai: string
        nama: string[]
        absensi: Record<string, unknown>[]
        biaya: Record<string, unknown>[]
        tanggal: string
      }) : null
    } catch {
      return null
    }
  })
  const [memulihkan, setMemulihkan] = useState(false)

  const rentang = useMemo<{
    valid: boolean
    mulai: string
    selesai: string
    bulanPool: string
    pesan: string | null
  }>(() => {
    if (modePeriode === 'bulan') {
      const mulai = awalBulan(bulan)
      const selesai = akhirBulan(bulan)
      const valid = Boolean(mulai && selesai)
      return { valid, mulai, selesai, bulanPool: mulai, pesan: valid ? null : 'Pilih bulan periode gaji.' }
    }
    const mulai = rentangMulai
    const selesai = rentangSelesai
    if (!tanggalValid(mulai) || !tanggalValid(selesai)) {
      return {
        valid: false,
        mulai,
        selesai,
        bulanPool: '',
        pesan: 'Isi tanggal mulai dan tanggal selesai periode gaji.',
      }
    }
    if (selesai < mulai) {
      return {
        valid: false,
        mulai,
        selesai,
        bulanPool: '',
        pesan: 'Tanggal selesai harus sama atau setelah tanggal mulai.',
      }
    }
    if (selisihHari(mulai, selesai) + 1 > 366) {
      return {
        valid: false,
        mulai,
        selesai,
        bulanPool: '',
        pesan: 'Rentang periode gaji maksimal 366 hari.',
      }
    }
    return { valid: true, mulai, selesai, bulanPool: `${selesai.slice(0, 7)}-01`, pesan: null }
  }, [modePeriode, bulan, rentangMulai, rentangSelesai])

  useEffect(() => {
    const shell = document.querySelector('.app-shell')
    if (!shell) return
    if (slip) shell.classList.add('cetak-slip-gaji')
    else shell.classList.remove('cetak-slip-gaji')
    return () => shell.classList.remove('cetak-slip-gaji')
  }, [slip])

  useEffect(() => {
    if (!slip) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSlip(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slip])

  const muat = useCallback(async (mulai: string, selesai: string, bulanPool: string) => {
    setMemuat(true)
    setPesan(null)
    setSlip(null)
    if (!mulai || !selesai || !bulanPool) {
      setMemuat(false)
      return
    }
    const akun = await supabase.auth.getUser()
    if (akun.error || !akun.data.user?.id) {
      setMemuat(false)
      setPesan('Akun aktif tidak ditemukan.')
      return
    }
    const pemilik = akun.data.user.id
    const [hKaryawan, hAbsensi, hBiaya] = await Promise.all([
      supabase
        .from('karyawan')
        .select('id,pemilik,nama,jenis,gaji_bulanan,hari_kerja_terjadwal,tarif_lembur_per_jam,divisi,gaji_harian,is_supir,uang_makan,upah_supir,jam_masuk,tanggal_masuk,persen_reward_mk,persen_tunjangan_divisi,persen_gaji_tk')
        .eq('pemilik', pemilik)
        .order('nama', { ascending: true }),
      supabase
        .from('absensi_karyawan')
        .select('nama,tanggal,status,jam_lembur,nominal_lembur,setengah_hari')
        .eq('pemilik', pemilik)
        .gte('tanggal', mulai)
        .lte('tanggal', selesai),
      supabase
        .from('biaya_operasional')
        .select('id,jenis,keterangan,tanggal,nilai,jenis_potongan,periode_gaji_mulai,periode_gaji_selesai,dibuat_pada')
        .eq('pemilik', pemilik)
        .gte('tanggal', mulai)
        .lte('tanggal', selesai),
    ])
    setMemuat(false)
    const gagal = hKaryawan.error ?? hAbsensi.error ?? hBiaya.error
    if (gagal) {
      setPesan(`Rekap gaji gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
      return
    }
    setKaryawan(
      (hKaryawan.data ?? []).map((r: Record<string, unknown>) => ({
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
        tanggal_masuk:
          r.tanggal_masuk === null || r.tanggal_masuk === undefined ? null : String(r.tanggal_masuk).slice(0, 10),
        persen_reward_mk: Number(r.persen_reward_mk ?? 0),
        persen_tunjangan_divisi: Number(r.persen_tunjangan_divisi ?? 0),
        persen_gaji_tk: Number(r.persen_gaji_tk ?? 0),
        nik: null,
        no_rekening: null,
        nama_bank: null,
        atas_nama_rekening: null,
        foto_ktp: null,
        npwp: null,
        bpjs: null,
      })),
    )
    setAbsensi(
      ((hAbsensi.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
        nama: String(r.nama),
        tanggal: String(r.tanggal),
        status: String(r.status),
        jam_lembur: Number(r.jam_lembur ?? 0),
        nominal_lembur: Number(r.nominal_lembur ?? 0),
        setengah_hari: r.setengah_hari === true,
      })),
    )
    setBiaya(
      ((hBiaya.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        jenis: String(r.jenis) as BiayaOperasional['jenis'],
        keterangan: String(r.keterangan ?? ''),
        tanggal: String(r.tanggal ?? ''),
        nilai: Number(r.nilai ?? 0),
        jenis_potongan: r.jenis_potongan ? (String(r.jenis_potongan) as BiayaOperasional['jenis_potongan']) : null,
        periode_gaji_mulai: r.periode_gaji_mulai ? String(r.periode_gaji_mulai) : null,
        periode_gaji_selesai: r.periode_gaji_selesai ? String(r.periode_gaji_selesai) : null,
        dibuat_pada: String(r.dibuat_pada ?? ''),
      })),
    )
    const hPool = await supabase
      .from('pool_gaji_bulanan')
      .select('id,pemilik,bulan,nilai')
      .eq('pemilik', pemilik)
      .eq('bulan', bulanPool)
      .maybeSingle()
    if (hPool.error) {
      setPesanPool(`Dana bonus bulan ${namaBulan(bulanPool.slice(0, 7))} gagal dimuat: ${pesanGalat(hPool.error, 'baca')}`)
      setPool(0)
      setPoolInput('')
    } else {
      const nilaiPool = Number((hPool.data as { nilai?: unknown } | null)?.nilai ?? 0)
      setPool(Number.isFinite(nilaiPool) && nilaiPool > 0 ? nilaiPool : 0)
      setPoolInput(nilaiPool > 0 ? String(nilaiPool) : '')
      setPesanPool(null)
    }
  }, [])

  useEffect(() => {
    if (!rentang.valid) {
      setMemuat(false)
      setKaryawan([])
      setAbsensi([])
      setBiaya([])
      setPool(0)
      setPoolInput('')
      setPesanPool(null)
      setSlip(null)
      return
    }
    void muat(rentang.mulai, rentang.selesai, rentang.bulanPool)
  }, [rentang.valid, rentang.mulai, rentang.selesai, rentang.bulanPool, muat])

  const baris = useMemo<BarisGaji[]>(() => {
    if (!rentang.valid) return []
    const mulai = rentang.mulai
    const selesai = rentang.selesai
    const barisAbsensi = absensi.map((a) => ({
      nama: a.nama,
      tanggal: a.tanggal,
      status: a.status as 'hadir' | 'tanpa_upah' | 'izin_dibayar' | 'tidak_dijadwalkan',
      jam_lembur: a.jam_lembur,
      nominal_lembur: a.nominal_lembur,
      setengah_hari: a.setengah_hari,
    }))
    return karyawan.map((p) => ({
      ...ringkasanGajiKaryawan(p, barisAbsensi, biaya, mulai, selesai, pool),
      nama: p.nama,
      jenis: p.jenis,
      divisi: p.divisi,
      gajiPokok: p.jenis === 'bulanan' ? p.gaji_bulanan : p.gaji_harian,
      hariKerjaTerjadwal: p.hari_kerja_terjadwal,
    }))
  }, [karyawan, absensi, biaya, rentang.valid, rentang.mulai, rentang.selesai, pool])

  const totalTercatat = bulatUang(baris.reduce((a, r) => a + r.tercatat, 0))
  const totalGajiDibayar = bulatUang(baris.reduce((a, r) => a + (r.gajiDibayar ?? 0), 0))
  const totalDiterima = bulatUang(baris.reduce((a, r) => a + (r.totalDiterima ?? 0), 0))
  const slipGajiDihitung = slip !== null && slip.jenis === 'bulanan' && slip.gajiDibayar !== null
  const slipAdaPenghasilan =
    slip !== null &&
    ((slipGajiDihitung ? slip.gajiPokok !== null : slip.gajiTercatat > 0) ||
      slip.lembur > 0 ||
      slip.bonus > 0 ||
      slip.thr > 0 ||
      slip.rewardMasaKerja > 0 ||
      slip.tunjanganDivisi > 0 ||
      slip.gajiTk > 0 ||
      slip.rewardKinerja > 0)
  const totalRewardOtomatis = bulatUang(
    baris.reduce((a, r) => a + r.rewardMkOtomatis + r.tunjanganDivisiOtomatis + r.gajiTkOtomatis, 0),
  )
  const sisaPool = bulatUang(pool - totalRewardOtomatis)
  const bolehUbahPool = izinMaster(peran) || pool === 0
  const labelBulanPool = rentang.bulanPool ? namaBulan(rentang.bulanPool.slice(0, 7)) : '-'
  const kategoriGajiPerjalanan = JENIS_BIAYA_OPERASIONAL.filter(
    (j) => j.kelompok === 'Gaji & perjalanan' && j.id !== 'gaji_karyawan' && j.id !== 'potongan_karyawan',
  )

  async function simpanPool(hapus = false) {
    if (menyimpanPool || memuat || !rentang.valid || !rentang.bulanPool) return
    setPesanPool(null)
    let nilai: number | null = null
    if (!hapus) {
      const teks = poolInput.trim().replace(',', '.')
      const angkaPool = Number(teks)
      if (!teks || !Number.isFinite(angkaPool) || angkaPool <= 0 || angkaPool > 999999999999.99) {
        setPesanPool('Dana bonus bulanan harus angka lebih dari nol.')
        return
      }
      nilai = angkaPool
    }
    setMenyimpanPool(true)
    const hasil = await supabase.rpc('simpan_pool_gaji', { p_bulan: rentang.bulanPool, p_nilai: nilai })
    setMenyimpanPool(false)
    if (hasil.error) {
      setPesanPool(`Pool gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    const baru = hapus ? 0 : Number((hasil.data as { nilai?: unknown } | null)?.nilai ?? nilai ?? 0)
    setPool(baru > 0 ? baru : 0)
    setPoolInput(baru > 0 ? String(baru) : '')
    setPesanPool(
      hapus
        ? `Dana bonus bulan ${labelBulanPool} dihapus.`
        : `Dana bonus bulan ${labelBulanPool} tersimpan Rp.${angka(baru)}.`,
    )
  }

  async function catatTotalGajiKeBiayaOperasional() {
    if (menyimpanCatatGaji || memuat || !rentang.valid || baris.length === 0) return
    if (totalDiterima <= 0) {
      setPesanCatatGaji('Total diterima harus lebih dari nol.')
      return
    }
    if (
      !window.confirm(
        `Catat total gaji Rp.${angka(totalDiterima)} untuk periode ${tanggalTampil(rentang.mulai)} s/d ${tanggalTampil(rentang.selesai)} ke biaya operasional?`,
      )
    )
      return
    setMenyimpanCatatGaji(true)
    setPesanCatatGaji(null)
    const keterangan = `Total gaji rekap ${tanggalTampil(rentang.mulai)} s/d ${tanggalTampil(rentang.selesai)} (${baris.length} karyawan)`
    const hasil = await supabase.rpc('catat_biaya_operasional_dengan_periode', {
      p_jenis: 'gaji_karyawan',
      p_keterangan: keterangan,
      p_tanggal: rentang.selesai,
      p_nilai: totalDiterima,
      p_periode_mulai: rentang.mulai,
      p_periode_selesai: rentang.selesai,
    })
    setMenyimpanCatatGaji(false)
    if (hasil.error) {
      setPesanCatatGaji(`Total gaji gagal dicatat: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    setPesanCatatGaji(`Total gaji Rp.${angka(totalDiterima)} berhasil dicatat ke biaya operasional.`)
  }

  async function catatGajiKaryawan() {
    if (menyimpanCatatGaji || memuat || !rentang.valid) return
    const tercatat = new Set(
      biaya
        .filter((b) => b.jenis === 'gaji_karyawan')
        .map((b) => b.keterangan.trim().toLocaleLowerCase('id-ID')),
    )
    const belum = karyawan.filter(
      (p) =>
        p.jenis === 'bulanan' &&
        !tercatat.has(p.nama.trim().toLocaleLowerCase('id-ID')),
    )
    if (belum.length === 0) {
      setPesanCatatGaji('Semua gaji karyawan bulanan sudah tercatat untuk periode ini.')
      return
    }
    if (
      !window.confirm(
        `Catat gaji ${belum.length} karyawan bulanan ke biaya operasional untuk periode ${tanggalTampil(rentang.mulai)} s/d ${tanggalTampil(rentang.selesai)}?`,
      )
    )
      return
    setMenyimpanCatatGaji(true)
    setPesanCatatGaji(null)
    const hasil = await supabase.rpc('catat_gaji_karyawan_dengan_absensi_banyak', {
      p_tanggal: rentang.selesai,
      p_periode_mulai: rentang.mulai,
      p_periode_selesai: rentang.selesai,
      p_baris: belum.map((p) => ({ karyawan_id: p.id })),
    })
    setMenyimpanCatatGaji(false)
    if (hasil.error) {
      setPesanCatatGaji(`Gaji karyawan gagal dicatat: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    setPesanCatatGaji(`${belum.length} gaji karyawan berhasil dicatat ke biaya operasional.`)
    void muat(rentang.mulai, rentang.selesai, rentang.bulanPool)
  }

  async function catatPotongan() {
    if (menyimpanCatatPotongan || memuat || !rentang.valid) return
    const pegawai = karyawan.find((p) => p.id === potonganKaryawanId)
    if (!pegawai) return setPesanCatatPotongan('Pilih karyawan terlebih dahulu.')
    if (!JENIS_POTONGAN_KARYAWAN.some((j) => j.id === potonganJenis))
      return setPesanCatatPotongan('Pilih jenis potongan.')
    const jumlah = Number(potonganNilai.replace(',', '.'))
    if (!Number.isFinite(jumlah) || jumlah <= 0)
      return setPesanCatatPotongan('Nominal potongan harus lebih dari nol.')
    if (!potonganTanggal) return setPesanCatatPotongan('Tanggal potongan belum diisi.')
    setMenyimpanCatatPotongan(true)
    setPesanCatatPotongan(null)
    const hasil = await supabase.rpc('catat_potongan_karyawan', {
      p_jenis_potongan: potonganJenis,
      p_keterangan: potonganKeterangan.trim() || pegawai.nama,
      p_tanggal: potonganTanggal,
      p_nilai: jumlah,
      p_periode_mulai: rentang.mulai,
      p_periode_selesai: rentang.selesai,
    })
    setMenyimpanCatatPotongan(false)
    if (hasil.error) {
      setPesanCatatPotongan(`Potongan gagal dicatat: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    setPesanCatatPotongan(`Potongan ${pegawai.nama} berhasil dicatat.`)
    setPotonganNilai('')
    setPotonganKeterangan('')
    void muat(rentang.mulai, rentang.selesai, rentang.bulanPool)
  }

  async function catatBiayaPerjalanan() {
    if (menyimpanCatatBiaya || memuat || !rentang.valid) return
    const jenis = catatBiayaJenis || kategoriGajiPerjalanan[0]?.id || ''
    if (!jenis) return setPesanCatatBiaya('Pilih jenis biaya.')
    const pegawai = karyawan.find((p) => p.id === catatBiayaKaryawanId)
    const keterangan = catatBiayaKeterangan.trim() || pegawai?.nama || ''
    if (!keterangan) return setPesanCatatBiaya('Isi keterangan atau pilih karyawan.')
    const jumlah = Number(catatBiayaNilai.replace(',', '.'))
    if (!Number.isFinite(jumlah) || jumlah <= 0)
      return setPesanCatatBiaya('Nominal biaya harus lebih dari nol.')
    if (!catatBiayaTanggal) return setPesanCatatBiaya('Tanggal biaya belum diisi.')
    setMenyimpanCatatBiaya(true)
    setPesanCatatBiaya(null)
    const hasil = await supabase.rpc('catat_biaya_operasional_dengan_periode', {
      p_jenis: jenis,
      p_keterangan: keterangan,
      p_tanggal: catatBiayaTanggal,
      p_nilai: jumlah,
      p_periode_mulai: rentang.mulai,
      p_periode_selesai: rentang.selesai,
    })
    setMenyimpanCatatBiaya(false)
    if (hasil.error) {
      setPesanCatatBiaya(`Biaya gagal dicatat: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    setPesanCatatBiaya('Biaya berhasil dicatat.')
    setCatatBiayaNilai('')
    setCatatBiayaKeterangan('')
    void muat(rentang.mulai, rentang.selesai, rentang.bulanPool)
  }

  async function pulihkanImpor() {
    if (!cadanganImpor || memulihkan || memuat || !izinMaster(peran)) return
    if (
      !window.confirm(
        'Pulihkan data payroll impor terakhir? Data impor periode ini akan diganti dengan data lama.',
      )
    )
      return
    setMemulihkan(true)
    setPesan(null)
    try {
      const akun = await supabase.auth.getUser()
      if (akun.error || !akun.data.user?.id) throw new Error('Akun aktif tidak ditemukan.')
      const mulai = cadanganImpor.mulai
      const selesai = cadanganImpor.selesai
      const namaCadangan = (cadanganImpor.nama ?? []).map((n) => String(n).trim())

      const absCadangan = (cadanganImpor.absensi ?? []).map((row) => {
        const r = { ...(row as Record<string, unknown>) }
        delete r.id
        delete r.pemilik
        return r
      })
      const biayaCadangan = (cadanganImpor.biaya ?? []).map((row) => {
        const r = { ...(row as Record<string, unknown>) }
        delete r.id
        delete r.pemilik
        return r
      })

      const hasil = await supabase.rpc('pulihkan_data_payroll_excel', {
        p_periode_mulai: mulai,
        p_periode_selesai: selesai,
        p_nama: namaCadangan,
        p_absensi: absCadangan,
        p_biaya: biayaCadangan,
      })
      if (hasil.error) throw hasil.error

      localStorage.removeItem('namu-payroll-cadangan-impor-terakhir')
      setCadanganImpor(null)
      const bulanPool = `${selesai.slice(0, 7)}-01`
      if (rentang.mulai === mulai && rentang.selesai === selesai) {
        void muat(mulai, selesai, bulanPool)
      } else {
        setRentangMulai(mulai)
        setRentangSelesai(selesai)
        setModePeriode('rentang')
      }
      setPesan('Data payroll impor terakhir berhasil dipulihkan.')
    } catch (error) {
      setPesan(`Pemulihan gagal: ${error instanceof Error ? error.message : 'kesalahan tidak diketahui.'}`)
    } finally {
      setMemulihkan(false)
    }
  }

  function eksporCsv() {
    const kepala = [
      'Nama',
      'Jenis',
      'Divisi',
      'Gaji pokok',
      'Hari kerja terjadwal',
      'Hari kerja',
      'Tanpa upah',
      'Setengah hari',
      'Hadir',
      'Izin dibayar',
      'Lembur (Rp)',
      'Gaji dibayar (Rp)',
      'Reward masa kerja (Rp)',
      'Tunjangan divisi (Rp)',
      'Gaji TK (Rp)',
      'Reward kinerja (Rp)',
      'Bonus (Rp)',
      'THR (Rp)',
      'Potongan (Rp)',
      'Total diterima (Rp)',
      'Tercatat (Rp)',
    ]
    const barisCsv = baris.map((r) =>
      [
        `"${r.nama.replace(/"/g, '""')}"`,
        r.jenis,
        `"${(r.divisi ?? '').replace(/"/g, '""')}"`,
        r.gajiPokok ?? '',
        r.hariKerjaTerjadwal ?? '',
        r.hariKerja,
        r.hariTanpaUpah,
        r.hariSetengah,
        r.hadir,
        r.izinDibayar,
        r.lembur,
        r.gajiDibayar ?? '',
        r.rewardMasaKerja,
        r.tunjanganDivisi,
        r.gajiTk,
        r.rewardKinerja,
        r.bonus,
        r.thr,
        r.potongan,
        r.totalDiterima ?? '',
        r.tercatat,
      ].join(';'),
    )
    const csv = '\uFEFF' + [kepala.join(';'), ...barisCsv].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const tautan = document.createElement('a')
    tautan.href = url
    const namaBerkas = modePeriode === 'bulan' ? bulan : `${rentang.mulai}_${rentang.selesai}`
    tautan.download = `rekap-gaji-${namaBerkas}.csv`
    tautan.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Receipt size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Rekap gaji bulanan</h2>
              <p className="bagian-sub">
                Pilih periode bulanan atau rentang tanggal gaji. Gaji bulanan dihitung dari absensi; borongan, harian,
                dan campuran diambil dari catatan biaya operasional pada periode yang sama.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div className="segmen shrink-0 flex-wrap self-end" role="group" aria-label="Pilihan periode gaji">
            <button
              type="button"
              className="whitespace-nowrap"
              aria-pressed={modePeriode === 'bulan'}
              onClick={() => setModePeriode('bulan')}
            >
              Bulanan
            </button>
            <button
              type="button"
              className="whitespace-nowrap"
              aria-pressed={modePeriode === 'rentang'}
              onClick={() => {
                if (modePeriode !== 'rentang') {
                  const pola = rentangPola(bulan)
                  setRentangMulai(pola.mulai)
                  setRentangSelesai(pola.selesai)
                }
                setModePeriode('rentang')
              }}
            >
              Rentang tanggal
            </button>
          </div>
          {modePeriode === 'bulan' ? (
            <label className="ruas w-44">
              <span className="label">Bulan</span>
              <input
                type="month"
                value={bulan}
                onChange={(e) => setBulan(e.target.value)}
                className="isian"
              />
            </label>
          ) : (
            <>
              <label className="ruas w-44">
                <span className="label">Tanggal mulai</span>
                <input
                  type="date"
                  value={rentangMulai}
                  onChange={(e) => setRentangMulai(e.target.value)}
                  className="isian"
                />
              </label>
              <label className="ruas w-44">
                <span className="label">Tanggal selesai</span>
                <input
                  type="date"
                  value={rentangSelesai}
                  onChange={(e) => setRentangSelesai(e.target.value)}
                  className="isian"
                />
              </label>
            </>
          )}
          <button type="button" className="tombol min-h-11" onClick={eksporCsv} disabled={memuat || !rentang.valid || baris.length === 0}>
            <Download size={15} /> Unduh CSV
          </button>
          <button
            type="button"
            className="tombol min-h-11"
            onClick={() => setImporTerbuka(true)}
            disabled={memuat || !izinMaster(peran)}
            title={!izinMaster(peran) ? 'Hanya akun master' : undefined}
          >
            <FileSpreadsheet size={15} /> Impor Excel
          </button>
          {cadanganImpor &&
            rentang.valid &&
            rentang.mulai === cadanganImpor.mulai &&
            rentang.selesai === cadanganImpor.selesai &&
            izinMaster(peran) && (
              <button
                type="button"
                className="tombol min-h-11"
                onClick={() => void pulihkanImpor()}
                disabled={memulihkan || memuat}
              >
                {memulihkan ? <Loader2 size={15} className="animate-spin" /> : null}
                Pulihkan impor terakhir
              </button>
            )}
        </div>
        {!izinMaster(peran) && (
          <p className="bantuan">Impor Excel hanya bisa dilakukan akun master.</p>
        )}
        {pesanImpor && (
          <p role="status" className="bantuan">
            {pesanImpor}
          </p>
        )}
        {riwayatImpor && (
          <p className="bantuan">
            Impor terakhir: {new Date(riwayatImpor.tanggal).toLocaleString('id-ID')} - {riwayatImpor.ringkasan}
          </p>
        )}
        {cadanganImpor && (
          <p className="bantuan">
            Cadangan impor terakhir tersedia untuk periode {cadanganImpor.mulai} s/d {cadanganImpor.selesai}.
          </p>
        )}
        {modePeriode === 'rentang' && (
          <p className="bantuan">
            {rentang.valid
              ? `Contoh periode slip: 24 Oktober sampai 23 November. Pool reward memakai bulan tanggal selesai (${labelBulanPool}).`
              : 'Contoh periode slip: 24 Oktober sampai 23 November. Perbaiki rentang tanggal untuk menghitung rekap dan dana bonus.'}
          </p>
        )}

        <div className="flex flex-wrap items-end gap-2.5">
          <label className="ruas w-full sm:w-72">
            <span className="label">Dana bonus bulanan (Rp)</span>
            <RupiahInput
              nilai={poolInput}
              onNilai={setPoolInput}
              disabled={memuat || menyimpanPool || !bolehUbahPool || !rentang.valid}
            />
            <span className="bantuan">
              {rentang.valid
                ? `Dasar hitung reward otomatis bulan ${labelBulanPool}.`
                : 'Isi rentang tanggal yang valid untuk memuat dana bonus.'}
            </span>
          </label>
          <button
            type="button"
            className="tombol tombol-utama min-h-11"
            onClick={() => void simpanPool()}
            disabled={memuat || menyimpanPool || !bolehUbahPool || !rentang.valid}
          >
            {menyimpanPool ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Simpan dana bonus
          </button>
          {pool > 0 && izinMaster(peran) && (
            <button
              type="button"
              className="tombol min-h-11"
              onClick={() => void simpanPool(true)}
              disabled={memuat || menyimpanPool}
            >
              Hapus dana bonus
            </button>
          )}
        </div>
        <p className="bantuan">
          Cara atur persentase: buka menu Absensi Karyawan, klik ikon pensil pada karyawan, gulir ke bagian Pengaturan
          reward, isi Tanggal masuk dan persentase Reward MK / tunjangan divisi / Gaji TK, lalu Simpan. Isi hanya yang
          berlaku, kosongkan yang tidak. Dana bonus bulanan dibagi ke karyawan sesuai persentase masing-masing.
        </p>
        {!izinMaster(peran) && pool > 0 && (
          <p className="bantuan">Dana bonus bulan {labelBulanPool} sudah diisi. Perubahan dana bonus hanya bisa dilakukan master.</p>
        )}
        {pesanPool && (
          <p role="status" className="bantuan">
            {pesanPool}
          </p>
        )}
        {pool > 0 && (
          <p className="bantuan">
            Dana bonus bulan {labelBulanPool} Rp.{angka(pool)}. Total reward otomatis Rp.{angka(totalRewardOtomatis)}. Sisa dana bonus Rp.{angka(sisaPool)}.
          </p>
        )}

        {pesan && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesan}
          </p>
        )}

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat rekap gaji…</p>
          </div>
        ) : !rentang.valid ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <CalendarDays size={20} />
            </span>
            <p className="kosong-judul">Periode gaji belum valid</p>
            <p className="kosong-teks">{rentang.pesan}</p>
          </div>
        ) : baris.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Receipt size={20} />
            </span>
            <p className="kosong-judul">Belum ada karyawan</p>
            <p className="kosong-teks">Tambahkan karyawan di menu Absensi Karyawan terlebih dahulu.</p>
          </div>
        ) : (
          <>
            <div className="tabel-gulir">
              <table className="tabel tabel-rekap-gaji">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Jenis</th>
                    <th>Divisi</th>
                    <th className="text-right">Gaji pokok</th>
                    <th className="text-right">Hari kerja</th>
                    <th className="text-right">Tanpa upah</th>
                    <th className="text-right">Setengah hari</th>
                    <th className="text-right">Hadir</th>
                    <th className="text-right">Izin dibayar</th>
                    <th className="text-right">Lembur</th>
                    <th className="text-right">Gaji dibayar</th>
                    <th className="text-right">Reward MK</th>
                    <th className="text-right">Tunj. divisi</th>
                    <th className="text-right">Gaji TK</th>
                    <th className="text-right">Reward kinerja</th>
                    <th className="text-right">Potongan</th>
                    <th className="text-right">Total diterima</th>
                    <th className="text-right">Tercatat</th>
                    <th className="text-right">Slip</th>
                  </tr>
                </thead>
                <tbody>
                  {baris.map((r) => (
                    <tr key={r.nama}>
                      <td className="font-semibold">{r.nama}</td>
                      <td>{labelJenis(r.jenis)}</td>
                      <td className="text-[var(--tinta-lembut)]">{r.divisi ?? '—'}</td>
                      <td className="angka text-right">{r.gajiPokok !== null ? `Rp.${angka(r.gajiPokok)}` : '—'}</td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan'
                          ? `${r.hariKerja}/${r.hariKerjaTerjadwal ?? 0}`
                          : '—'}
                      </td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.hariTanpaUpah : '—'}</td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.hariSetengah : '—'}</td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.hadir : '—'}</td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.izinDibayar : '—'}</td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan' ? `Rp.${angka(r.lembur)}` : '—'}
                      </td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan' && r.gajiDibayar !== null ? `Rp.${angka(r.gajiDibayar)}` : '—'}
                      </td>
                      <td className="angka text-right">Rp.{angka(r.rewardMasaKerja)}</td>
                      <td className="angka text-right">Rp.{angka(r.tunjanganDivisi)}</td>
                      <td className="angka text-right">Rp.{angka(r.gajiTk)}</td>
                      <td className="angka text-right">Rp.{angka(r.rewardKinerja)}</td>
                      <td className="angka text-right">Rp.{angka(r.potongan)}</td>
                      <td className="angka text-right font-semibold">
                        {r.totalDiterima === null ? '—' : `Rp.${angka(r.totalDiterima)}`}
                      </td>
                      <td className="angka text-right">Rp.{angka(r.tercatat)}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="tombol tombol-halus min-h-11"
                          onClick={() => setSlip(r)}
                          aria-label={`Lihat slip ${r.nama}`}
                        >
                          <Printer size={14} /> Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="baris-total-rekap">
                    <td className="font-semibold" colSpan={3}>
                      Total {baris.length} karyawan
                    </td>
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td className="angka text-right font-semibold">Rp.{angka(totalGajiDibayar)}</td>
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td className="angka text-right font-semibold">Rp.{angka(totalDiterima)}</td>
                    <td className="angka text-right font-semibold">Rp.{angka(totalTercatat)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="bantuan">
              Periode {tanggalTampil(rentang.mulai)} s/d {tanggalTampil(rentang.selesai)}. Gaji bulanan tampil
              bila absensi bulanan lengkap (jumlah hari kerja cocok). Reward MK, tunjangan divisi, dan Gaji TK dihitung
              otomatis dari pool bulanan dikali persentase karyawan. Gaji TK hanya berlaku bila masa kerja lebih dari 6
              bulan. Bila pool bulan ini belum diisi, reward memakai catatan biaya operasional. Total diterima = gaji
              dibayar atau gaji tercatat + reward + bonus + THR − potongan. Tekan Slip untuk melihat dan mencetak rincian
              karyawan.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                className="tombol tombol-halus min-h-11"
                onClick={() => void catatTotalGajiKeBiayaOperasional()}
                disabled={menyimpanCatatGaji || memuat || baris.length === 0 || totalDiterima <= 0}
              >
                {menyimpanCatatGaji ? <Loader2 size={15} className="animate-spin" /> : <Receipt size={15} />}
                Catat total gaji ke biaya operasional
              </button>
              {pesanCatatGaji && (
                <p role="status" className="bantuan">
                  {pesanCatatGaji}
                </p>
              )}
            </div>
          </>
        )}
      </section>

      {rentang.valid && (
        <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Receipt size={15} />
              </span>
              <div>
                <h2 className="bagian-judul">Catat gaji dan potongan karyawan</h2>
                <p className="bagian-sub">
                  Gaji bulanan dicatat per karyawan dari absensi periode ini. Potongan (kasbon, rokok, dan lainnya)
                  dicatat per karyawan untuk periode ini.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              className="tombol tombol-halus min-h-11"
              onClick={() => void catatGajiKaryawan()}
              disabled={menyimpanCatatGaji || memuat || karyawan.filter((p) => p.jenis === 'bulanan').length === 0}
            >
              {menyimpanCatatGaji ? <Loader2 size={15} className="animate-spin" /> : <Receipt size={15} />}
              Catat gaji karyawan bulanan
            </button>
            {pesanCatatGaji && (
              <p role="status" className="bantuan">
                {pesanCatatGaji}
              </p>
            )}
          </div>
          <form
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault()
              void catatPotongan()
            }}
          >
            <label className="ruas min-w-0">
              <span className="label">Karyawan</span>
              <select
                className="isian"
                value={potonganKaryawanId}
                onChange={(e) => setPotonganKaryawanId(e.target.value)}
                disabled={menyimpanCatatPotongan || memuat}
              >
                <option value="">Pilih karyawan</option>
                {karyawan.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama}
                  </option>
                ))}
              </select>
            </label>
            <label className="ruas min-w-0">
              <span className="label">Jenis potongan</span>
              <select
                className="isian"
                value={potonganJenis}
                onChange={(e) => setPotonganJenis(e.target.value as JenisPotonganKaryawan | '')}
                disabled={menyimpanCatatPotongan || memuat}
              >
                <option value="">Pilih jenis</option>
                {JENIS_POTONGAN_KARYAWAN.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="ruas min-w-0">
              <span className="label">Nominal (Rp)</span>
              <RupiahInput
                nilai={potonganNilai}
                onNilai={setPotonganNilai}
                disabled={menyimpanCatatPotongan || memuat}
              />
            </label>
            <label className="ruas min-w-0">
              <span className="label">Tanggal</span>
              <input
                type="date"
                className="isian"
                value={potonganTanggal}
                onChange={(e) => setPotonganTanggal(e.target.value)}
                disabled={menyimpanCatatPotongan || memuat}
              />
            </label>
            <label className="ruas min-w-0">
              <span className="label">Keterangan (opsional)</span>
              <input
                type="text"
                className="isian"
                value={potonganKeterangan}
                onChange={(e) => setPotonganKeterangan(e.target.value)}
                disabled={menyimpanCatatPotongan || memuat}
                placeholder="Nama karyawan"
              />
            </label>
            <div className="sm:col-span-2 xl:col-span-5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="submit"
                className="tombol tombol-halus min-h-11"
                disabled={menyimpanCatatPotongan || memuat}
              >
                {menyimpanCatatPotongan ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Catat potongan karyawan
              </button>
              {pesanCatatPotongan && (
                <p role="status" className="bantuan">
                  {pesanCatatPotongan}
                </p>
              )}
            </div>
          </form>
        </section>
      )}

      {rentang.valid && (
        <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Receipt size={15} />
              </span>
              <div>
                <h2 className="bagian-judul">Catat biaya gaji dan perjalanan</h2>
                <p className="bagian-sub">
                  Bonus, THR, reward, tunjangan, gaji borongan/harian, dan uang jalan dicatat per karyawan untuk periode ini.
                </p>
              </div>
            </div>
          </div>
          <form
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault()
              void catatBiayaPerjalanan()
            }}
          >
            <label className="ruas min-w-0">
              <span className="label">Jenis</span>
              <select
                className="isian"
                value={catatBiayaJenis || kategoriGajiPerjalanan[0]?.id || ''}
                onChange={(e) => setCatatBiayaJenis(e.target.value)}
                disabled={menyimpanCatatBiaya || memuat}
              >
                {kategoriGajiPerjalanan.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="ruas min-w-0">
              <span className="label">Karyawan (opsional)</span>
              <select
                className="isian"
                value={catatBiayaKaryawanId}
                onChange={(e) => setCatatBiayaKaryawanId(e.target.value)}
                disabled={menyimpanCatatBiaya || memuat}
              >
                <option value="">Tanpa karyawan</option>
                {karyawan.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nama}
                  </option>
                ))}
              </select>
            </label>
            <label className="ruas min-w-0">
              <span className="label">Nominal (Rp)</span>
              <RupiahInput
                nilai={catatBiayaNilai}
                onNilai={setCatatBiayaNilai}
                disabled={menyimpanCatatBiaya || memuat}
              />
            </label>
            <label className="ruas min-w-0">
              <span className="label">Tanggal</span>
              <input
                type="date"
                className="isian"
                value={catatBiayaTanggal}
                onChange={(e) => setCatatBiayaTanggal(e.target.value)}
                disabled={menyimpanCatatBiaya || memuat}
              />
            </label>
            <label className="ruas min-w-0">
              <span className="label">Keterangan</span>
              <input
                type="text"
                className="isian"
                value={catatBiayaKeterangan}
                onChange={(e) => setCatatBiayaKeterangan(e.target.value)}
                disabled={menyimpanCatatBiaya || memuat}
                placeholder="Nama karyawan atau rincian"
              />
            </label>
            <div className="sm:col-span-2 xl:col-span-5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="submit"
                className="tombol tombol-halus min-h-11"
                disabled={menyimpanCatatBiaya || memuat}
              >
                {menyimpanCatatBiaya ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Catat biaya
              </button>
              {pesanCatatBiaya && (
                <p role="status" className="bantuan">
                  {pesanCatatBiaya}
                </p>
              )}
            </div>
          </form>
        </section>
      )}

      {imporTerbuka && (
        <ImporPayrollExcel
          peran={peran}
          karyawanLama={karyawan}
          onTutup={() => setImporTerbuka(false)}
          onSelesai={(hasil) => {
            setImporTerbuka(false)
            setPesanImpor(hasil.ringkasan)
            const riwayat = { tanggal: new Date().toISOString(), ringkasan: hasil.ringkasan }
            setRiwayatImpor(riwayat)
            try {
              localStorage.setItem('namu-payroll-impor-terakhir', JSON.stringify(riwayat))
            } catch {}
            try {
              const mentahCadangan = localStorage.getItem('namu-payroll-cadangan-impor-terakhir')
              if (mentahCadangan) setCadanganImpor(JSON.parse(mentahCadangan))
            } catch {}
            const bulanPool = `${hasil.selesai.slice(0, 7)}-01`
            if (
              modePeriode === 'rentang' &&
              rentang.mulai === hasil.mulai &&
              rentang.selesai === hasil.selesai
            ) {
              void muat(hasil.mulai, hasil.selesai, bulanPool)
            } else {
              setRentangMulai(hasil.mulai)
              setRentangSelesai(hasil.selesai)
              setModePeriode('rentang')
            }
          }}
        />
      )}

      {slip && (() => {
        const modal = (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Slip gaji ${slip.nama}`}
          onClick={() => setSlip(null)}
        >
          <div className="kaca kaca-modal max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="judul-halaman text-lg">Slip gaji</h2>
              <button
                type="button"
                onClick={() => setSlip(null)}
                className="tombol tombol-halus tombol-kecil min-h-11"
              >
                Tutup
              </button>
            </div>
            <div className="slip-gaji-cetak mt-3 space-y-3 text-sm">
              <div className="text-center">
                <p className="font-semibold">Slip gaji karyawan</p>
                <p className="bantuan">
                  Periode {tanggalTampil(rentang.mulai)} s/d {tanggalTampil(rentang.selesai)}
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                <dt className="bantuan">Nama</dt>
                <dd>{slip.nama}</dd>
                <dt className="bantuan">Jenis</dt>
                <dd>{labelJenis(slip.jenis)}</dd>
                <dt className="bantuan">Divisi</dt>
                <dd>{slip.divisi || '-'}</dd>
                {slip.jenis === 'bulanan' && (
                  <>
                    <dt className="bantuan">Hari kerja</dt>
                    <dd>
                      {slip.hariKerja} dari {slip.hariKerjaTerjadwal ?? 0} hari
                    </dd>
                    <dt className="bantuan">Hadir</dt>
                    <dd>{slip.hadir} hari</dd>
                  </>
                )}
              </dl>
              {slip.jenis === 'bulanan' && !slip.absensiLengkap && (
                <p className="bantuan">
                  Absensi pada periode ini belum lengkap. Gaji bulanan baru bisa dihitung setelah jumlah hari kerja
                  absensi sama dengan hari kerja terjadwal.
                </p>
              )}
              {(slip.rewardMkOtomatis > 0 || slip.tunjanganDivisiOtomatis > 0 || slip.gajiTkOtomatis > 0) && (
                <p className="bantuan">Reward otomatis dihitung dari pool bulan {labelBulanPool} Rp.{angka(pool)}.</p>
              )}
              <div>
                <p className="font-semibold">Penghasilan</p>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  {slipGajiDihitung && slip.gajiPokok !== null && (
                    <BarisSlip label="Gaji pokok" nilai={slip.gajiPokok} />
                  )}
                  {!slipGajiDihitung && slip.gajiTercatat > 0 && (
                    <BarisSlip label="Gaji tercatat" nilai={slip.gajiTercatat} />
                  )}
                  {slip.lembur > 0 && <BarisSlip label={`Lembur (${slip.jamLembur} jam)`} nilai={slip.lembur} />}
                  {slip.bonus > 0 && <BarisSlip label="Bonus" nilai={slip.bonus} />}
                  {slip.thr > 0 && <BarisSlip label="THR" nilai={slip.thr} />}
                  {slip.rewardMasaKerja > 0 && (
                    <BarisSlip
                      label={slip.rewardMkOtomatis > 0 ? 'Reward masa kerja (otomatis)' : 'Reward masa kerja'}
                      nilai={slip.rewardMasaKerja}
                    />
                  )}
                  {slip.tunjanganDivisi > 0 && (
                    <BarisSlip
                      label={slip.tunjanganDivisiOtomatis > 0 ? 'Tunjangan divisi (otomatis)' : 'Tunjangan divisi'}
                      nilai={slip.tunjanganDivisi}
                    />
                  )}
                  {slip.gajiTk > 0 && (
                    <BarisSlip label="Gaji TK (masa kerja > 6 bulan)" nilai={slip.gajiTk} />
                  )}
                  {slip.rewardKinerja > 0 && <BarisSlip label="Reward kinerja" nilai={slip.rewardKinerja} />}
                  {!slipAdaPenghasilan && (
                    <p className="bantuan col-span-2">Belum ada penghasilan tercatat pada periode ini.</p>
                  )}
                </dl>
              </div>
              <div>
                <p className="font-semibold">Potongan</p>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  {slip.potonganAbsensi > 0 && (
                    <BarisSlip label="Potongan absensi" nilai={slip.potonganAbsensi} />
                  )}
                  {slip.potonganPerJenis.map((item) => (
                    <BarisSlip key={item.jenis} label={item.label} nilai={item.nilai} />
                  ))}
                  {slip.potonganAbsensi === 0 && slip.potonganPerJenis.length === 0 && (
                    <p className="bantuan col-span-2">Tidak ada potongan.</p>
                  )}
                </dl>
                {(slip.potonganAbsensi > 0 || slip.potongan > 0) && (
                  <p className="mt-1 flex justify-between gap-3 border-t border-[var(--garis)] pt-1">
                    <span>Total potongan</span>
                    <span className="angka">Rp.{angka(bulatUang(slip.potonganAbsensi + slip.potongan))}</span>
                  </p>
                )}
              </div>
              <p className="flex justify-between gap-3 border-t border-[var(--garis)] pt-2 text-base font-semibold">
                <span>Gaji diterima</span>
                <span className="angka">
                  {slip.totalDiterima === null
                    ? slip.jenis === 'bulanan'
                      ? 'Belum bisa dihitung'
                      : 'Belum ada catatan'
                    : `Rp.${angka(slip.totalDiterima)}`}
                </span>
              </p>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="tombol tombol-utama min-h-11"
                disabled={slip.totalDiterima === null}
              >
                <Printer size={14} /> Cetak
              </button>
            </div>
          </div>
        </div>
        )
        const wadah = document.querySelector('.app-shell')
        return wadah ? createPortal(modal, wadah) : modal
      })()}
    </div>
  )
}
