import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, CircleAlert, FileSpreadsheet, Loader2, Printer, Receipt, Save } from 'lucide-react'
import RupiahInput from '../components/RupiahInput'
import ImporPayrollExcel from '../components/ImporPayrollExcel'
import { izinMaster, type Peran } from '../lib/izin'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'
import { bulatUang } from '../lib/hpp'
import {
  ringkasanGajiKaryawan,
  bacaItemBorongan,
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
  const [absensi, setAbsensi] = useState<{ nama: string; tanggal: string; status: string; jam_lembur: number; nominal_lembur: number; setengah_hari: boolean | null; jenis_hari: 'harian' | 'borongan' | null; borongan_item: ReturnType<typeof bacaItemBorongan> }[]>([])
  const [biaya, setBiaya] = useState<BiayaOperasional[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [slip, setSlip] = useState<BarisGaji | null>(null)
  const [pool, setPool] = useState(0)
  const [poolInput, setPoolInput] = useState('')
  const [menyimpanPool, setMenyimpanPool] = useState(false)
  const [pesanPool, setPesanPool] = useState<string | null>(null)
  const [pesanGaji, setPesanGaji] = useState<string | null>(null)
  const { urut, klikUrut, ariaUrut } = useUrut('nama', 1)
  const [catatanJenis, setCatatanJenis] = useState('potongan:kasbon')
  const [catatanKaryawanId, setCatatanKaryawanId] = useState('')
  const [catatanNilai, setCatatanNilai] = useState('')
  const [catatanTanggal, setCatatanTanggal] = useState(() => new Date().toISOString().slice(0, 10))
  const [catatanKeterangan, setCatatanKeterangan] = useState('')
  const [menyimpanCatat, setMenyimpanCatat] = useState(false)
  const [pesanCatat, setPesanCatat] = useState<string | null>(null)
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
    const [hKaryawan, hAbsensi, hBiaya, hHarga] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('karyawan')
          .select('id,pemilik,nama,jenis,gaji_bulanan,hari_kerja_terjadwal,tarif_lembur_per_jam,divisi,gaji_harian,is_supir,uang_makan,upah_supir,jam_masuk,tanggal_masuk,persen_reward_mk,persen_tunjangan_divisi,persen_gaji_tk')
          .eq('pemilik', pemilik)
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('absensi_karyawan')
          .select('id,nama,tanggal,status,jam_lembur,nominal_lembur,setengah_hari,jenis_hari,borongan_harga_id,borongan_nama_barang,borongan_harga,borongan_jumlah,borongan_item')
          .eq('pemilik', pemilik)
          .gte('tanggal', mulai)
          .lte('tanggal', selesai)
          .order('tanggal', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('biaya_operasional')
          .select('id,jenis,keterangan,tanggal,nilai,jenis_potongan,periode_gaji_mulai,periode_gaji_selesai,dibuat_pada')
          .eq('pemilik', pemilik)
          .gte('tanggal', mulai)
          .lte('tanggal', selesai)
          .order('tanggal', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('karyawan_borongan_harga')
          .select('id,karyawan_id,nama_barang,harga')
          .eq('pemilik', pemilik)
          .range(dari, sampai),
      ),
    ])
    setMemuat(false)
    const gagal = hKaryawan.error ?? hAbsensi.error ?? hBiaya.error ?? hHarga.error
    if (gagal) {
      setPesan(`Rekap gaji gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
      return
    }
    const hargaList = ((hHarga.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      karyawan_id: String(r.karyawan_id),
      nama_barang: String(r.nama_barang ?? ''),
      harga: Number(r.harga ?? 0),
    }))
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
        jenis_hari: r.jenis_hari === 'harian' || r.jenis_hari === 'borongan' ? (r.jenis_hari as 'harian' | 'borongan') : null,
        borongan_item: bacaItemBorongan(r).map((item) => {
          if (item.harga !== null) return item
          const harga = item.hargaId ? hargaList.find((h) => h.id === item.hargaId) : undefined
          return {
            ...item,
            namaBarang: harga?.nama_barang ?? item.namaBarang,
            harga: harga?.harga ?? item.harga,
          }
        }),
      })),
    )
    const biayaDasar = ((hBiaya.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      jenis: String(r.jenis) as BiayaOperasional['jenis'],
      keterangan: String(r.keterangan ?? ''),
      tanggal: String(r.tanggal ?? ''),
      nilai: Number(r.nilai ?? 0),
      jenis_potongan: r.jenis_potongan ? (String(r.jenis_potongan) as BiayaOperasional['jenis_potongan']) : null,
      periode_gaji_mulai: r.periode_gaji_mulai ? String(r.periode_gaji_mulai) : null,
      periode_gaji_selesai: r.periode_gaji_selesai ? String(r.periode_gaji_selesai) : null,
      dibuat_pada: String(r.dibuat_pada ?? ''),
    }))
    // Tarik upah borongan kelompok per anggota agar ikut terakumulasi di Rekap Gaji.
    let biayaGabung = biayaDasar
    try {
      const hGroup = await supabase
        .from('borongan_kelompok_mingguan')
        .select('id,selesai')
        .eq('pemilik', pemilik)
        .gte('selesai', mulai)
        .lte('selesai', selesai)
      const groupById = new Map<string, string>()
      for (const r of hGroup.data ?? []) groupById.set(String(r.id), String(r.selesai))
      const ids = [...groupById.keys()]
      if (ids.length > 0) {
        const hAnggota = await supabase
          .from('borongan_kelompok_mingguan_anggota')
          .select('mingguan_id,nama,upah')
          .in('mingguan_id', ids)
        const sintetis = (hAnggota.data ?? []).map((r: Record<string, unknown>, index: number) => ({
          id: `borongan-kelompok-${String(r.mingguan_id)}-${index}`,
          jenis: 'gaji_borongan' as BiayaOperasional['jenis'],
          keterangan: String(r.nama ?? ''),
          tanggal: groupById.get(String(r.mingguan_id)) ?? selesai,
          nilai: Number(r.upah ?? 0),
          jenis_potongan: null,
          periode_gaji_mulai: null,
          periode_gaji_selesai: null,
          dibuat_pada: '',
        }))
        biayaGabung = [...biayaDasar, ...sintetis]
      }
    } catch {
      biayaGabung = biayaDasar
    }
    setBiaya(biayaGabung)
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
      jenis_hari: a.jenis_hari,
      borongan_item: a.borongan_item,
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

  const barisUrut = useMemo(
    () =>
      urutkan(baris, urut, {
        nama: [(r) => r.nama, (r) => r.jenis],
        jenis: [(r) => r.jenis, (r) => r.nama],
        divisi: [(r) => r.divisi ?? '', (r) => r.nama],
        gajiPokok: [(r) => r.gajiPokok ?? 0, (r) => r.nama],
        hariKerja: [(r) => r.hariKerjaTerjadwal ?? 0, (r) => r.nama],
        tanpaUpah: [(r) => r.hariTanpaUpah, (r) => r.nama],
        setengahHari: [(r) => r.hariSetengah, (r) => r.nama],
        hadir: [(r) => r.hadir, (r) => r.nama],
        izinDibayar: [(r) => r.izinDibayar, (r) => r.nama],
        lembur: [(r) => r.lembur, (r) => r.nama],
        gajiDibayar: [(r) => r.gajiDibayar ?? r.upahTerakumulasi ?? 0, (r) => r.nama],
        rewardMk: [(r) => r.rewardMasaKerja, (r) => r.nama],
        tunjDivisi: [(r) => r.tunjanganDivisi, (r) => r.nama],
        gajiTk: [(r) => r.gajiTk, (r) => r.nama],
        rewardKinerja: [(r) => r.rewardKinerja, (r) => r.nama],
        potongan: [(r) => r.potongan, (r) => r.nama],
        totalDiterima: [(r) => r.totalDiterima ?? 0, (r) => r.nama],
        tercatat: [(r) => r.tercatat, (r) => r.nama],
      }),
    [baris, urut],
  )

  const rincianNonBulanan = useMemo(() => {
    const peta = new Map<
      string,
      { borongan: { namaBarang: string; jumlah: number; harga: number; hasil: number }[]; harian: number }
    >()
    for (const p of karyawan) {
      if (p.jenis === 'bulanan') continue
      const kunci = p.nama.trim().toLocaleLowerCase('id-ID')
      const itemMap = new Map<string, { namaBarang: string; jumlah: number; harga: number; hasil: number }>()
      let harian = 0
      const cocok = absensi.filter(
        (a) =>
          a.nama.trim().toLocaleLowerCase('id-ID') === kunci &&
          a.tanggal >= rentang.mulai &&
          a.tanggal <= rentang.selesai,
      )
      for (const r of cocok) {
        if (r.status === 'izin_dibayar') {
          if (
            p.jenis === 'campuran' &&
            (r.jenis_hari === 'harian' || !r.jenis_hari) &&
            p.gaji_harian != null &&
            p.gaji_harian > 0
          ) {
            harian += p.gaji_harian
          }
          continue
        }
        if (r.status !== 'hadir') continue
        const hariBorongan =
          r.jenis_hari === 'borongan' ||
          (Array.isArray(r.borongan_item) && r.borongan_item.length > 0) ||
          p.jenis === 'borongan'
        if (hariBorongan) {
          for (const item of r.borongan_item ?? []) {
            if (!item || item.jumlah === null || item.jumlah === undefined || Number(item.jumlah) <= 0) continue
            const harga = item.harga === null || item.harga === undefined ? 0 : Number(item.harga)
            if (harga <= 0) continue
            const namaBarang = item.namaBarang ?? '-'
            const kunciItem = `${namaBarang}|${harga}`
            const lama = itemMap.get(kunciItem)
            if (lama) {
              lama.jumlah += Number(item.jumlah)
              lama.hasil += Number(item.jumlah) * harga
            } else {
              itemMap.set(kunciItem, {
                namaBarang,
                jumlah: Number(item.jumlah),
                harga,
                hasil: Number(item.jumlah) * harga,
              })
            }
          }
        } else if (p.jenis === 'campuran' && p.gaji_harian != null && p.gaji_harian > 0) {
          const faktor = r.setengah_hari === true ? 0.5 : 1
          harian += p.gaji_harian * faktor
        }
      }
      peta.set(kunci, { borongan: [...itemMap.values()], harian: bulatUang(harian) })
    }
    return peta
  }, [karyawan, absensi, rentang.mulai, rentang.selesai])

  const totalTercatat = bulatUang(baris.reduce((a, r) => a + r.tercatat, 0))
  const totalGajiDibayar = bulatUang(baris.reduce((a, r) => a + (r.gajiDibayar ?? r.upahTerakumulasi ?? 0), 0))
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
  const pilihanPotongan = catatanJenis.startsWith('potongan:')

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

  async function simpanGajiKeBiaya() {
    if (menyimpanCatat || memuat || !rentang.valid) return
    setPesanGaji(null)
      const barisNama = new Map(
        baris.map((r) => [r.nama.trim().toLocaleLowerCase('id-ID'), r]),
      )
      const tercatatGaji = new Set(
        biaya
          .filter((b) => b.jenis === 'gaji_karyawan')
          .map((b) => b.keterangan.trim().toLocaleLowerCase('id-ID')),
      )
      const bulananBelum = karyawan.filter((p) => {
        const kunci = p.nama.trim().toLocaleLowerCase('id-ID')
        const r = barisNama.get(kunci)
        return (
          p.jenis === 'bulanan' &&
          !tercatatGaji.has(kunci) &&
          r !== undefined &&
          r.absensiLengkap &&
          r.gajiDibayar !== null
        )
      })
      const namaDisimpan = new Set(
        bulananBelum.map((p) => p.nama.trim().toLocaleLowerCase('id-ID')),
      )
      // Sisanya: selisih Total diterima dengan yang sudah tercatat, jadi tidak dobel.
      const sisaLain = baris
        .map((r) => {
          const kunci = r.nama.trim().toLocaleLowerCase('id-ID')
          const sudah = r.tercatat + (namaDisimpan.has(kunci) ? (r.gajiDibayar ?? 0) : 0)
          return { nama: r.nama, sisa: bulatUang((r.totalDiterima ?? 0) - sudah) }
        })
        .filter((r) => r.sisa > 0)
      const totalSisa = bulatUang(
        bulananBelum.reduce((a, p) => {
          const r = barisNama.get(p.nama.trim().toLocaleLowerCase('id-ID'))
          return a + (r?.gajiDibayar ?? 0)
        }, 0) + sisaLain.reduce((a, r) => a + r.sisa, 0),
      )
      const jumlah = bulananBelum.length + sisaLain.length
      if (jumlah === 0) {
        const adaBelumLengkap = karyawan.some((p) => {
          if (p.jenis !== 'bulanan') return false
          const kunci = p.nama.trim().toLocaleLowerCase('id-ID')
          if (tercatatGaji.has(kunci)) return false
          const r = barisNama.get(kunci)
          return r === undefined || !r.absensiLengkap || r.gajiDibayar === null
        })
        setPesanGaji(
          adaBelumLengkap
            ? 'Gaji bulanan belum bisa dihitung: absensi bulan ini belum lengkap.'
            : 'Semua gaji di rekap sudah tercatat di Biaya Operasional.',
        )
        return
      }
      if (
        !window.confirm(
          `Simpan gaji ${jumlah} karyawan (Rp.${angka(totalSisa)}) ke Biaya Operasional untuk periode ${tanggalTampil(rentang.mulai)} s/d ${tanggalTampil(rentang.selesai)}? Yang sudah tercatat dilewati.`,
        )
      )
        return
      setMenyimpanCatat(true)
      let berhasil = 0
      let gagal: string | null = null
      if (bulananBelum.length > 0) {
        const hasil = await supabase.rpc('catat_gaji_karyawan_dengan_absensi_banyak', {
          p_tanggal: rentang.selesai,
          p_periode_mulai: rentang.mulai,
          p_periode_selesai: rentang.selesai,
          p_baris: bulananBelum.map((p) => ({ karyawan_id: p.id })),
        })
        if (hasil.error) {
          gagal = pesanGalat(hasil.error, 'tulis')
        } else {
          berhasil += bulananBelum.length
        }
      }
      if (!gagal) {
        for (const r of sisaLain) {
          const hasil = await supabase.rpc('catat_biaya_operasional_dengan_periode', {
            p_jenis: 'gaji_karyawan',
            p_keterangan: r.nama,
            p_tanggal: rentang.selesai,
            p_nilai: r.sisa,
            p_periode_mulai: rentang.mulai,
            p_periode_selesai: rentang.selesai,
          })
          if (hasil.error) {
            gagal = `${r.nama}: ${pesanGalat(hasil.error, 'tulis')}`
            break
          }
          berhasil += 1
        }
      }
      setMenyimpanCatat(false)
      if (gagal) {
        setPesanGaji(`${berhasil} gaji tersimpan. Gagal menyimpan: ${gagal}`)
      } else {
        setPesanGaji(`${berhasil} gaji tersimpan di Biaya Operasional.`)
      }
      void muat(rentang.mulai, rentang.selesai, rentang.bulanPool)
  }

  async function simpanCatatanGaji() {
    if (menyimpanCatat || memuat || !rentang.valid) return
    setPesanCatat(null)
    const pegawai = karyawan.find((p) => p.id === catatanKaryawanId)
    if (pilihanPotongan) {
      const jenisPotongan = catatanJenis.slice('potongan:'.length) as JenisPotonganKaryawan
      if (!pegawai) return setPesanCatat('Pilih karyawan terlebih dahulu.')
      if (!JENIS_POTONGAN_KARYAWAN.some((j) => j.id === jenisPotongan))
        return setPesanCatat('Pilih jenis potongan.')
      const jumlah = Number(catatanNilai.replace(',', '.'))
      if (!Number.isFinite(jumlah) || jumlah <= 0)
        return setPesanCatat('Nominal potongan harus lebih dari nol.')
      if (!catatanTanggal) return setPesanCatat('Tanggal potongan belum diisi.')
      setMenyimpanCatat(true)
      const hasil = await supabase.rpc('catat_potongan_karyawan', {
        p_jenis_potongan: jenisPotongan,
        p_keterangan: catatanKeterangan.trim() || pegawai.nama,
        p_tanggal: catatanTanggal,
        p_nilai: jumlah,
        p_periode_mulai: rentang.mulai,
        p_periode_selesai: rentang.selesai,
      })
      setMenyimpanCatat(false)
      if (hasil.error) {
        setPesanCatat(`Potongan gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
        return
      }
      setPesanCatat(`Potongan ${pegawai.nama} tersimpan.`)
      setCatatanNilai('')
      setCatatanKeterangan('')
      void muat(rentang.mulai, rentang.selesai, rentang.bulanPool)
      return
    }
    const jenisBiaya = kategoriGajiPerjalanan.find((j) => j.id === catatanJenis)?.id
    if (!jenisBiaya) return setPesanCatat('Pilih jenis catatan.')
    const keterangan = catatanKeterangan.trim() || pegawai?.nama || ''
    if (!keterangan) return setPesanCatat('Isi keterangan atau pilih karyawan.')
    const jumlah = Number(catatanNilai.replace(',', '.'))
    if (!Number.isFinite(jumlah) || jumlah <= 0)
      return setPesanCatat('Nominal biaya harus lebih dari nol.')
    if (!catatanTanggal) return setPesanCatat('Tanggal biaya belum diisi.')
    setMenyimpanCatat(true)
    const hasil = await supabase.rpc('catat_biaya_operasional_dengan_periode', {
      p_jenis: jenisBiaya,
      p_keterangan: keterangan,
      p_tanggal: catatanTanggal,
      p_nilai: jumlah,
      p_periode_mulai: rentang.mulai,
      p_periode_selesai: rentang.selesai,
    })
    setMenyimpanCatat(false)
    if (hasil.error) {
      setPesanCatat(`Biaya gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    setPesanCatat('Catatan tersimpan dan tampil di Rekap Gaji.')
    setCatatanNilai('')
    setCatatanKeterangan('')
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

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {rentang.valid && (
        <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Receipt size={15} />
              </span>
              <div>
                <h2 className="bagian-judul">Catat gaji dan biaya karyawan</h2>
                <p className="bagian-sub">
                  Pilih jenis catatan, isi datanya, lalu tekan Simpan. Catatan yang disimpan tampil di tabel Rekap gaji
                  bulanan di bawah. Untuk menyimpan gaji rekap ke Biaya Operasional, pakai tombol Simpan ke Biaya
                  Operasional di bagian paling bawah Rekap gaji bulanan. Potongan mengurangi Total diterima.
                </p>
              </div>
            </div>
          </div>
          <form
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault()
              void simpanCatatanGaji()
            }}
          >
            <label className="ruas min-w-0">
              <span className="label">Jenis</span>
              <select
                className="isian"
                value={catatanJenis}
                onChange={(e) => {
                  setCatatanJenis(e.target.value)
                  setPesanCatat(null)
                }}
                disabled={menyimpanCatat || memuat}
              >
                {JENIS_POTONGAN_KARYAWAN.map((j) => (
                  <option key={`potongan:${j.id}`} value={`potongan:${j.id}`}>
                    {j.label === 'Potongan lain' ? j.label : `Potongan ${j.label}`}
                  </option>
                ))}
                {kategoriGajiPerjalanan.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.label}
                  </option>
                ))}
              </select>
            </label>
                <label className="ruas min-w-0">
                  <span className="label">{pilihanPotongan ? 'Karyawan' : 'Karyawan (opsional)'}</span>
                  <select
                    className="isian"
                    value={catatanKaryawanId}
                    onChange={(e) => setCatatanKaryawanId(e.target.value)}
                    disabled={menyimpanCatat || memuat}
                  >
                    <option value="">{pilihanPotongan ? 'Pilih karyawan' : 'Tanpa karyawan'}</option>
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
                    nilai={catatanNilai}
                    onNilai={setCatatanNilai}
                    disabled={menyimpanCatat || memuat}
                  />
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Tanggal</span>
                  <input
                    type="date"
                    className="isian"
                    value={catatanTanggal}
                    onChange={(e) => setCatatanTanggal(e.target.value)}
                    disabled={menyimpanCatat || memuat}
                  />
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Keterangan (opsional)</span>
                  <input
                    type="text"
                    className="isian"
                    value={catatanKeterangan}
                    onChange={(e) => setCatatanKeterangan(e.target.value)}
                    disabled={menyimpanCatat || memuat}
                    placeholder="Nama karyawan atau rincian"
                  />
                </label>
            <div className="sm:col-span-2 xl:col-span-5 flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="submit"
                className="tombol tombol-utama min-h-11"
                disabled={menyimpanCatat || memuat}
              >
                {menyimpanCatat ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Simpan
              </button>
              {pesanCatat && (
                <p role="status" className="bantuan">
                  {pesanCatat}
                </p>
              )}
            </div>
          </form>
        </section>
      )}

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Receipt size={15} />
            </span>
            <div>
              <h2 className="bagian-judul" data-tur="rekap-gaji-judul">Rekap gaji bulanan</h2>
                      <p className="bagian-sub">
          Pilih periode bulanan atau rentang tanggal gaji. Gaji bulanan, borongan, harian, dan campuran dihitung dari absensi; catatan Biaya Operasional dipakai untuk gaji yang sudah dibayar.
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
        <div className="flex flex-col gap-1 empty:hidden">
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
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="ruas w-full sm:w-72">
              <span className="label">Total dana bonus bulanan (Rp)</span>
              <RupiahInput
                nilai={poolInput}
                onNilai={setPoolInput}
                disabled={memuat || menyimpanPool || !bolehUbahPool || !rentang.valid}
              />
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
            {rentang.valid
              ? `Tulis total dana bonus yang disiapkan untuk karyawan bulan ${labelBulanPool}, bukan per orang. Contoh: 10.000.000. Reward tiap karyawan = angka ini × persentase di menu Absensi Karyawan (ikon pensil, bagian Pengaturan reward). Kalau tidak ada bonus, biarkan kosong.`
              : 'Isi rentang tanggal yang valid untuk memuat dana bonus.'}
          </p>
          <div className="flex flex-col gap-1 empty:hidden">
            {pool > 0 && (
              <p className="bantuan">
                Dana bonus bulan {labelBulanPool} Rp.{angka(pool)}. Total reward otomatis Rp.{angka(totalRewardOtomatis)}. Sisa dana bonus Rp.{angka(sisaPool)}.
              </p>
            )}
            {!izinMaster(peran) && pool > 0 && (
              <p className="bantuan">Dana bonus bulan {labelBulanPool} sudah diisi. Perubahan dana bonus hanya bisa dilakukan master.</p>
            )}
            {pesanPool && (
              <p role="status" className="bantuan">
                {pesanPool}
              </p>
            )}
          </div>
        </div>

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
                    <th aria-sort={ariaUrut('nama')}>
                      <UrutJudul label="Nama" kunci="nama" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th aria-sort={ariaUrut('jenis')}>
                      <UrutJudul label="Jenis" kunci="jenis" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th aria-sort={ariaUrut('divisi')}>
                      <UrutJudul label="Divisi" kunci="divisi" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('gajiPokok')}>
                      <UrutJudul label="Gaji pokok" kunci="gajiPokok" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('hariKerja')}>
                      <UrutJudul label="Hari kerja" kunci="hariKerja" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('tanpaUpah')}>
                      <UrutJudul label="Tanpa upah" kunci="tanpaUpah" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('setengahHari')}>
                      <UrutJudul label="Setengah hari" kunci="setengahHari" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('hadir')}>
                      <UrutJudul label="Hadir" kunci="hadir" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('izinDibayar')}>
                      <UrutJudul label="Izin dibayar" kunci="izinDibayar" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('lembur')}>
                      <UrutJudul label="Lembur" kunci="lembur" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('gajiDibayar')}>
                      <UrutJudul label="Gaji dibayar" kunci="gajiDibayar" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('rewardMk')}>
                      <UrutJudul label="Reward MK" kunci="rewardMk" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('tunjDivisi')}>
                      <UrutJudul label="Tunj. divisi" kunci="tunjDivisi" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('gajiTk')}>
                      <UrutJudul label="Gaji TK" kunci="gajiTk" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('rewardKinerja')}>
                      <UrutJudul label="Reward kinerja" kunci="rewardKinerja" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('potongan')}>
                      <UrutJudul label="Potongan" kunci="potongan" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('totalDiterima')}>
                      <UrutJudul label="Total diterima" kunci="totalDiterima" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('tercatat')}>
                      <UrutJudul label="Tercatat" kunci="tercatat" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right">Slip</th>
                  </tr>
                </thead>
                <tbody>
                  {barisUrut.map((r) => (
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
                        {r.jenis === 'bulanan'
                          ? r.gajiDibayar !== null
                            ? `Rp.${angka(r.gajiDibayar)}`
                            : r.upahTerakumulasi > 0
                              ? `Rp.${angka(r.upahTerakumulasi)}`
                              : '—'
                          : r.gajiTercatat > 0
                            ? `Rp.${angka(r.gajiTercatat)}`
                            : r.upahTerakumulasi > 0
                              ? `Rp.${angka(r.upahTerakumulasi)}`
                              : '—'}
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
            <div className="flex flex-col gap-1.5 rounded-[var(--radius-component)] border border-[var(--garis)] p-3">
              <p className="bantuan">
                Periode {tanggalTampil(rentang.mulai)} s/d {tanggalTampil(rentang.selesai)}. Gaji bulanan tampil
                bila absensi bulanan lengkap (jumlah hari kerja cocok). Saat belum lengkap, kolom Gaji dibayar menampilkan
                upah harian yang sudah terkumpul. Reward MK, tunjangan divisi, dan Gaji TK dihitung
                otomatis dari pool bulanan dikali persentase karyawan. Gaji TK hanya berlaku bila masa kerja lebih dari 6
                bulan. Bila pool bulan ini belum diisi, reward memakai catatan biaya operasional. Total diterima = gaji
                dibayar atau gaji tercatat + reward + bonus + THR − potongan. Tekan Slip untuk melihat dan mencetak rincian
                karyawan.
              </p>
              <p className="bantuan">
                Total di sini bisa berbeda dari Rekap Absensi. Rekap Absensi hanya menghitung upah kehadiran, lembur, dan
                uang makan supir/kernet. Total diterima di sini sudah ditambah reward, tunjangan, bonus, THR, dan gaji yang
                tercatat, lalu dikurangi potongan.
              </p>
            </div>
          </>
        )}

        {rentang.valid && (
          <div className="flex flex-col gap-1.5 border-t border-[var(--garis)] pt-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                className="tombol tombol-utama min-h-11"
                onClick={() => void simpanGajiKeBiaya()}
                disabled={menyimpanCatat || memuat || !rentang.valid}
              >
                {menyimpanCatat ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Simpan ke Biaya Operasional
              </button>
              {pesanGaji && (
                <p role="status" className="bantuan">
                  {pesanGaji}
                </p>
              )}
            </div>
            <p className="bantuan">
              Menyimpan semua gaji di rekap periode ini yang belum tercatat ke Biaya Operasional. Gaji yang sudah
              tercatat dilewati, jadi tidak dobel.
            </p>
          </div>
        )}
      </section>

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
                {slip.jenis !== 'bulanan' && (() => {
                  const rincian = rincianNonBulanan.get(slip.nama.trim().toLocaleLowerCase('id-ID'))
                  if (!rincian) return null
                  return (
                    <div className="mb-2 flex flex-col gap-1">
                      {rincian.borongan.map((item, index) => (
                        <div key={index} className="flex items-center justify-between gap-2 text-sm">
                          <span className="min-w-0">
                            {item.namaBarang}: {angka(item.jumlah)} x Rp.{angka(item.harga)}
                          </span>
                          <span className="angka">Rp.{angka(item.hasil)}</span>
                        </div>
                      ))}
                      {rincian.harian > 0 && (
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span>Upah harian</span>
                          <span className="angka">Rp.{angka(rincian.harian)}</span>
                        </div>
                      )}
                    </div>
                  )
                })()}
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  {slipGajiDihitung && slip.gajiPokok !== null && (
                    <BarisSlip label="Gaji pokok" nilai={slip.gajiPokok} />
                  )}
                  {!slipGajiDihitung && slip.gajiTercatat > 0 && (
                    <BarisSlip label="Gaji tercatat" nilai={slip.gajiTercatat} />
                  )}
                  {!slipGajiDihitung && slip.upahTerakumulasi > 0 && slip.gajiTercatat === 0 && (
                    <BarisSlip label="Upah terkumpul" nilai={slip.upahTerakumulasi} />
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
