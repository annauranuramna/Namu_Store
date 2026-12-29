import { useCallback, useEffect, useMemo, useState } from 'react'
import { CircleAlert, Loader2, Printer, Receipt } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua, UKURAN_HALAMAN } from '../lib/baca-semua'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import RupiahInput from '../components/RupiahInput'
import { bulatUang } from '../lib/hpp'
import {
  JENIS_BIAYA_OPERASIONAL,
  keteranganBiayaWajib,
  labelJenisBiayaOperasional,
  labelJenisPotongan,
  rincianBiayaOperasional,
  rincianRataRataBiaya,
  totalBiayaOperasional,
  totalPembelianAlatProduksi,
  bacaItemBorongan,
  type ItemBoronganAbsensi,
  type BiayaOperasional,
    type Karyawan,
  type JenisBiayaOperasional,
  type RincianLemburKaryawan,
  type JenisPotonganKaryawan,
} from '../lib/biaya-operasional'
type Rentang = '7hari' | 'bulan' | 'sendiri'
type AbsensiBorongan = {
  id: string
  nama: string
  tanggal: string
  borongan_harga_id: string | null
  borongan_nama_barang: string | null
  borongan_harga: number | null
  borongan_jumlah: number | null
  borongan_item: ItemBoronganAbsensi[]
}
async function bacaAbsensiBorongan(pemilik: string, mulai: string, selesai: string) {
  const kolomDasar =
    'id,nama,tanggal,borongan_harga_id,borongan_nama_barang,borongan_harga,borongan_jumlah'
  const data: Record<string, unknown>[] = []
  let pakaiKolomBaru = true
  for (;;) {
    const buat = (kolom: string) =>
      supabase
        .from('absensi_karyawan')
        .select(kolom)
        .eq('pemilik', pemilik)
        .gte('tanggal', mulai)
        .lte('tanggal', selesai)
        .order('tanggal', { ascending: true })
        .order('id', { ascending: true })
        .range(data.length, data.length + UKURAN_HALAMAN - 1)
    let hasil = await buat(pakaiKolomBaru ? `${kolomDasar},borongan_item` : kolomDasar)
    if (
      pakaiKolomBaru &&
      hasil.error &&
      (hasil.error.code === '42703' ||
        /column .*borongan_item.* does not exist/i.test(hasil.error.message ?? ''))
    ) {
      pakaiKolomBaru = false
      hasil = await buat(kolomDasar)
    }
    if (hasil.error) return { data: null, error: hasil.error }
    const halaman = (hasil.data ?? []) as unknown as Record<string, unknown>[]
    if (halaman.length === 0) return { data, error: null }
    data.push(...halaman)
  }
}
type HargaBorongan = {
  id: string
  karyawan_id: string
  nama_barang: string
  harga: number
}
function kunciNama(nama: string) {
  return nama.trim().toLocaleLowerCase('id-ID')
}
function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
function tanggalHilang(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
function bacaRincianLembur(nilai: unknown): RincianLemburKaryawan[] | null {
  if (nilai === null || nilai === undefined) return []
  if (!Array.isArray(nilai)) return null
  const rincian: RincianLemburKaryawan[] = []
  for (const item of nilai) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return null
    const baris = item as Record<string, unknown>
    const tanggal = baris.tanggal
    const jamLembur = Number(baris.jam_lembur)
    const nominalLembur = Number(baris.nominal_lembur)
    if (
      typeof tanggal !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(tanggal) ||
      !Number.isFinite(jamLembur) ||
      !Number.isFinite(nominalLembur) ||
      jamLembur <= 0 ||
      nominalLembur <= 0 ||
      Math.round(jamLembur * 100) / 100 !== jamLembur ||
      Math.round(nominalLembur * 100) / 100 !== nominalLembur
    ) {
      return null
    }
    rincian.push({ tanggal, jam_lembur: jamLembur, nominal_lembur: nominalLembur })
  }
  return rincian
}
export default function BiayaOperasional() {
  const [riwayat, setRiwayat] = useState<BiayaOperasional[]>([])
  const [slipCetak, setSlipCetak] = useState<BiayaOperasional | null>(null)
  useEffect(() => {
    const shell = document.querySelector('.app-shell')
    if (!shell) return
    if (slipCetak) shell.classList.add('cetak-slip-gaji')
    else shell.classList.remove('cetak-slip-gaji')
    return () => shell.classList.remove('cetak-slip-gaji')
  }, [slipCetak])
  useEffect(() => {
    if (!slipCetak) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSlipCetak(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slipCetak])
  const [karyawan, setKaryawan] = useState<Karyawan[]>([])
  const [jenis, setJenis] = useState<JenisBiayaOperasional>('listrik')
  const [keterangan, setKeterangan] = useState('')
  const [tanggal, setTanggal] = useState(hariIni())
  const [nilai, setNilai] = useState('')
  const [periodeMulai, setPeriodeMulai] = useState('')
  const [periodeSelesai, setPeriodeSelesai] = useState('')
  const [boronganKaryawanId, setBoronganKaryawanId] = useState('')
  const [boronganMulai, setBoronganMulai] = useState(`${hariIni().slice(0, 8)}01`)
  const [boronganSelesai, setBoronganSelesai] = useState(hariIni())
  const [absensiBorongan, setAbsensiBorongan] = useState<AbsensiBorongan[]>([])
  const [hargaBorongan, setHargaBorongan] = useState<HargaBorongan[]>([])
  const [memuatBorongan, setMemuatBorongan] = useState(false)
  const [pesanBacaBorongan, setPesanBacaBorongan] = useState<string | null>(null)
  const [rentang, setRentang] = useState<Rentang>('bulan')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [memuat, setMemuat] = useState(true)
  const [memuatKaryawan, setMemuatKaryawan] = useState(true)
  const [menyimpan, setMenyimpan] = useState(false)
  const [pesan, setPesan] = useState<string | null>(null)
  const [pesanBaca, setPesanBaca] = useState<string | null>(null)
  const { urut, klikUrut, ariaUrut } = useUrut('tanggal', -1)
  const { urut: urutJenis, klikUrut: klikUrutJenis, ariaUrut: ariaUrutJenis } = useUrut('jenis', 1)
  const muat = useCallback(async () => {
    setMemuat(true)
    setPesanBaca(null)
    const hasil = await bacaSemua((dari, sampai) =>
      supabase
        .from('biaya_operasional')
        .select(
          'id,jenis,keterangan,tanggal,nilai,jenis_potongan,periode_mulai,periode_selesai,periode_gaji_mulai,periode_gaji_selesai,hari_kerja_terjadwal,hari_tanpa_upah,hari_setengah,jam_lembur,nominal_lembur,rincian_lembur,dibuat_pada',
        )
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false })
        .order('id', { ascending: true })
        .range(dari, sampai),
    )
    setMemuat(false)
    if (hasil.error) {
      setPesanBaca(`Riwayat biaya operasional gagal dimuat: ${pesanGalat(hasil.error, 'baca')}`)
      return false
    }
    const daftarRiwayat = (hasil.data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      jenis: String(r.jenis) as JenisBiayaOperasional,
      keterangan: String(r.keterangan ?? ''),
      tanggal: String(r.tanggal ?? ''),
      nilai: Number(r.nilai ?? 0),
      periode_mulai: r.periode_mulai ? String(r.periode_mulai) : null,
      periode_selesai: r.periode_selesai ? String(r.periode_selesai) : null,
      periode_gaji_mulai: r.periode_gaji_mulai ? String(r.periode_gaji_mulai) : null,
      periode_gaji_selesai: r.periode_gaji_selesai ? String(r.periode_gaji_selesai) : null,
      jenis_potongan: r.jenis_potongan ? (String(r.jenis_potongan) as JenisPotonganKaryawan) : null,
      hari_kerja_terjadwal:
        r.hari_kerja_terjadwal === null || r.hari_kerja_terjadwal === undefined
          ? null
          : Number(r.hari_kerja_terjadwal),
      hari_tanpa_upah:
        r.hari_tanpa_upah === null || r.hari_tanpa_upah === undefined ? null : Number(r.hari_tanpa_upah),
      hari_setengah:
        r.hari_setengah === null || r.hari_setengah === undefined ? null : Number(r.hari_setengah),
      jam_lembur: Number(r.jam_lembur ?? 0),
      nominal_lembur: Number(r.nominal_lembur ?? 0),
      rincian_lembur: bacaRincianLembur(r.rincian_lembur),
      dibuat_pada: String(r.dibuat_pada ?? ''),
    }))
    if (daftarRiwayat.some((r) => r.rincian_lembur === null)) {
      setMemuat(false)
      setPesanBaca('Rincian lembur pada riwayat operasional tidak valid. Muat ulang halaman untuk mencoba kembali.')
      return false
    }
    setRiwayat(
      daftarRiwayat.map((r) => ({
        ...r,
        rincian_lembur: r.rincian_lembur ?? [],
      })),
    )
    return true
  }, [])
  const muatKaryawan = useCallback(async () => {
    setMemuatKaryawan(true)
    const akun = await supabase.auth.getUser()
    if (akun.error) {
      setMemuatKaryawan(false)
      return
    }
    const pemilik = akun.data.user?.id
    if (!pemilik) {
      setMemuatKaryawan(false)
      return
    }
    const hasil = await bacaSemua((dari, sampai) =>
      supabase
        .from('karyawan')
        .select('id,pemilik,nama,jenis,gaji_bulanan,hari_kerja_terjadwal,tarif_lembur_per_jam,divisi,gaji_harian,is_supir,uang_makan,upah_supir,jam_masuk')
        .eq('pemilik', pemilik)
        .order('nama', { ascending: true })
        .order('id', { ascending: true })
        .range(dari, sampai),
    )
    setMemuatKaryawan(false)
    if (hasil.error) {
      return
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
        nik: null,
        no_rekening: null,
        nama_bank: null,
        atas_nama_rekening: null,
        foto_ktp: null,
        npwp: null,
        bpjs: null,
      })),
    )
  }, [])
  useEffect(() => {
    void muat()
  }, [muat])
  useEffect(() => {
    void muatKaryawan()
  }, [muatKaryawan])
  useEffect(() => {
    let aktif = true
    const valid = Boolean(boronganKaryawanId && boronganMulai && boronganSelesai && boronganMulai <= boronganSelesai)
    if (jenis !== 'gaji_borongan') {
      setAbsensiBorongan([])
      setMemuatBorongan(false)
      setPesanBacaBorongan(null)
      return () => {
        aktif = false
      }
    }
    if (!valid) {
      setAbsensiBorongan([])
      setMemuatBorongan(false)
      setPesanBacaBorongan(null)
      return () => {
        aktif = false
      }
    }
    setMemuatBorongan(true)
    setPesanBacaBorongan(null)
    void (async () => {
      const akun = await supabase.auth.getUser()
      if (!aktif) return
      const pemilik = akun.data.user?.id
      if (akun.error || !pemilik) {
        setMemuatBorongan(false)
        setPesanBacaBorongan('Data absensi borongan gagal dimuat.')
        return
      }
      const [hasilHarga, hasilAbsensi] = await Promise.all([
        bacaSemua((dari, sampai) =>
          supabase
            .from('karyawan_borongan_harga')
            .select('id,karyawan_id,nama_barang,harga')
            .eq('karyawan_id', boronganKaryawanId)
            .order('id', { ascending: true })
            .range(dari, sampai),
        ),
        bacaAbsensiBorongan(pemilik, boronganMulai, boronganSelesai),
      ])
      if (!aktif) return
      setMemuatBorongan(false)
      if (hasilHarga.error || hasilAbsensi.error) {
        setAbsensiBorongan([])
        setHargaBorongan([])
        setPesanBacaBorongan('Data absensi borongan gagal dimuat.')
        return
      }
      setHargaBorongan(
        (hasilHarga.data ?? []).map((r: Record<string, unknown>) => ({
          id: String(r.id),
          karyawan_id: String(r.karyawan_id),
          nama_barang: String(r.nama_barang),
          harga: Number(r.harga),
        })),
      )
      setAbsensiBorongan(
        ((hasilAbsensi.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
          id: String(r.id),
          nama: String(r.nama),
          tanggal: String(r.tanggal),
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
        })),
      )
    })()
    return () => {
      aktif = false
    }
  }, [jenis, boronganKaryawanId, boronganMulai, boronganSelesai])
  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [`${hariIni().slice(0, 8)}01`, hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]
  const tanggalTidakBenar = rentang === 'sendiri' && Boolean(dari && sampai && dari > sampai)
  const tampil = useMemo(
    () => (tanggalTidakBenar ? [] : riwayat.filter((r) => r.tanggal >= batas[0] && r.tanggal <= batas[1])),
    [riwayat, batas[0], batas[1], tanggalTidakBenar],
  )
  const tampilUrut = useMemo(
    () =>
      urutkan(tampil, urut, {
        tanggal: [(r) => r.tanggal, (r) => r.keterangan],
        jenis: [(r) => labelJenisBiayaOperasional(r.jenis), (r) => r.tanggal],
        rincian: [(r) => r.keterangan, (r) => r.tanggal],
        nominal: [(r) => r.nilai, (r) => r.tanggal],
      }),
    [tampil, urut],
  )

  const total = bulatUang(totalBiayaOperasional(tampil, batas))
  const rincianJenis = useMemo(() => rincianBiayaOperasional(tampil, batas), [tampil, batas[0], batas[1]])
  const rincianJenisUrut = useMemo(
    () =>
      urutkan(rincianJenis, urutJenis, {
        jenis: [(i) => i.label, (i) => i.total],
        total: [(i) => i.total, (i) => i.label],
      }),
    [rincianJenis, urutJenis],
  )
  const perluKeterangan = keteranganBiayaWajib(jenis)
  const labelKeterangan =
    jenis === 'alat_produksi'
      ? 'Nama alat'
      : 'Rincian biaya'
  const placeholderKeterangan: Partial<Record<JenisBiayaOperasional, string>> = {
    listrik: 'Contoh: token listrik gudang',
    kuota_wifi: 'Contoh: internet gudang',
    marketing_iklan: 'Contoh: iklan marketplace',
    kendaraan: 'Service, suku cadang, pajak, BBM, atau tol',
    mesin_cetak: 'Jasa service atau suku cadang',
    ongkir_bongkar: 'Tujuan atau rincian jasa',
    gaji_borongan: 'Nama penerima atau rincian pekerjaan',
    gaji_harian: 'Nama penerima atau rincian pekerjaan',
    uang_jalan_luar_kota: 'Tujuan perjalanan',
    bangunan: 'Kontrakan atau perbaikan',
    admin_bank: 'Nama bank atau transaksi',
    alat_produksi: 'Contoh: bor listrik',
  }
  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`
  const totalAlat = bulatUang(totalPembelianAlatProduksi(tampil, batas))
  const totalRutin = bulatUang(total - totalAlat)
  const jumlahPeriode = rincianRataRataBiaya(
    Number(nilai.replace(',', '.')),
    periodeMulai,
    periodeSelesai,
  )
  const periodeTerisi = Boolean(periodeMulai || periodeSelesai)
  const periodeTidakValid = periodeTerisi && !rincianRataRataBiaya(1, periodeMulai, periodeSelesai)
  const pegawaiBorongan = karyawan.find((item) => item.id === boronganKaryawanId) ?? null
  const rekapBorongan = useMemo(() => {
    if (!pegawaiBorongan) return { rincian: [], total: 0, jumlahHari: 0 }
    const kunci = kunciNama(pegawaiBorongan.nama)
    const peta = new Map<string, { namaBarang: string; harga: number; jumlah: number; hasil: number }>()
    let total = 0
    let jumlahHari = 0
    for (const r of absensiBorongan) {
      if (kunciNama(r.nama) !== kunci) continue
      let adaHasil = false
      for (const item of r.borongan_item) {
        if (!item.jumlah || item.jumlah <= 0) continue
        const harga = item.hargaId
          ? hargaBorongan.find((h) => h.id === item.hargaId)
          : undefined
        const namaBarang = harga?.nama_barang ?? item.namaBarang
        const hargaSatuan = harga?.harga ?? item.harga
        if (!namaBarang || hargaSatuan === null) continue
        const hasil = item.jumlah * hargaSatuan
        const kunciBarang = `${namaBarang}|${hargaSatuan}`
        const lama = peta.get(kunciBarang)
        if (lama) {
          lama.jumlah += item.jumlah
          lama.hasil += hasil
        } else {
          peta.set(kunciBarang, { namaBarang, harga: hargaSatuan, jumlah: item.jumlah, hasil })
        }
        total += hasil
        adaHasil = true
      }
      if (adaHasil) jumlahHari += 1
    }
    return { rincian: [...peta.values()], total, jumlahHari }
  }, [absensiBorongan, boronganKaryawanId, hargaBorongan, karyawan])
  useEffect(() => {
    if (jenis !== 'gaji_borongan' || !pegawaiBorongan || memuatBorongan) return
    if (rekapBorongan.total > 0) {
      setKeterangan(pegawaiBorongan.nama)
      setNilai(String(rekapBorongan.total))
    }
  }, [jenis, pegawaiBorongan, memuatBorongan, rekapBorongan.total])
  async function simpan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (menyimpan || memuat) return
    setPesan(null)
    if (!tanggal) return setPesan('Tanggal biaya belum diisi.')
    if (keterangan.trim().length > 200) return setPesan('Keterangan maksimal 200 karakter.')
    if (jenis === 'lainnya' && !keterangan.trim()) {
      return setPesan('Isi keterangan untuk jenis biaya Lainnya.')
    }
    if (perluKeterangan && !keterangan.trim()) {
      return setPesan(`Isi ${labelKeterangan.toLowerCase()} untuk jenis biaya ini.`)
    }
    const jumlah = Number(nilai.replace(',', '.'))
    if (!Number.isFinite(jumlah) || jumlah <= 0) return setPesan('Nominal biaya harus lebih dari nol.')
    if (periodeTidakValid) {
      return setPesan('Isi tanggal awal dan akhir periode penggunaan. Tanggal akhir tidak boleh sebelum tanggal awal.')
    }
    setMenyimpan(true)
    const hasil = await supabase.rpc('catat_biaya_operasional_dengan_periode', {
            p_jenis: jenis,
            p_keterangan: keterangan.trim(),
            p_tanggal: tanggal,
            p_nilai: jumlah,
            p_periode_mulai: periodeMulai || null,
            p_periode_selesai: periodeSelesai || null,
          })
    setMenyimpan(false)
    if (hasil.error) {
      setPesan(`Biaya operasional gagal disimpan: ${pesanGalat(hasil.error, 'tulis')}`)
      return
    }
    if (await muat()) {
      setKeterangan('')
      setNilai('')
      setPeriodeMulai('')
      setPeriodeSelesai('')
      setPesan('Biaya operasional tersimpan.')
    }
  }
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <form className="kaca flex flex-col gap-3 p-4 sm:p-5" onSubmit={(e) => void simpan(e)}>
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Receipt size={15} />
            </span>
            <div>
              <h2 className="bagian-judul" data-tur="biaya-operasional-judul">Catat biaya operasional</h2>
              <p className="bagian-sub">
                Pilih kategori, isi rincian, lalu tekan Simpan. Untuk gaji Borongan, Harian, dan Campuran, tulis
                nama orangnya supaya masuk ke laporan.
              </p>
            </div>
          </div>
        </div>
        <div
          className={
            jenis === 'gaji_karyawan'
              ? 'grid gap-3 sm:grid-cols-2'
              : jenis === 'potongan_karyawan'
                ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3'
                : 'grid gap-3 sm:grid-cols-2 xl:grid-cols-4'
          }
        >
          <label className="ruas">
            <span className="label">Tanggal</span>
            <input
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              disabled={menyimpan}
              className="isian"
            />
          </label>
          <label className="ruas">
            <span className="label">Kategori</span>
            <select
              value={jenis}
              onChange={(e) => {
                setJenis(e.target.value as JenisBiayaOperasional)
                setPeriodeMulai('')
                setPeriodeSelesai('')
              }}
              disabled={menyimpan || memuat}
              className="isian"
            >
              {Array.from(new Set(JENIS_BIAYA_OPERASIONAL.map((item) => item.kelompok))).map((kelompok) => {
                const itemKelompok = JENIS_BIAYA_OPERASIONAL.filter(
                  (item) => item.kelompok === kelompok && item.kelompok !== 'Gaji & perjalanan',
                )
                if (itemKelompok.length === 0) return null
                return (
                  <optgroup key={kelompok} label={kelompok}>
                    {itemKelompok.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                )
              })}
            </select>
            {jenis === 'alat_produksi' && (
              <span className="bantuan">Masuk subtotal terpisah, tidak ditambahkan ke biaya rutin.</span>
            )}
          </label>
          {jenis !== 'gaji_karyawan' && (
            <>
              <label className="ruas">
                <span className="label">
                  {labelKeterangan} {perluKeterangan ? '(wajib)' : '(opsional)'}
                </span>
                <input
                  type="text"
                  maxLength={200}
                  required={perluKeterangan}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder={placeholderKeterangan[jenis]}
                  disabled={menyimpan}
                  className="isian"
                  list={
                    jenis === 'gaji_borongan'
                      ? 'daftar-karyawan-borongan'
                      : jenis === 'gaji_harian'
                        ? 'daftar-karyawan-harian'
                        : undefined
                  }
                />
                {(jenis === 'gaji_borongan' || jenis === 'gaji_harian') && (
                  <span className="bantuan">
                    Daftar berisi karyawan {jenis === 'gaji_borongan' ? 'Borongan dan Campuran' : 'Harian dan Campuran'}.
                    Klik kolom ini untuk memilih nama.
                  </span>
                )}
                {jenis === 'gaji_borongan' && (
                  <datalist id="daftar-karyawan-borongan">
                    {karyawan
                      .filter((item) => item.jenis === 'borongan' || item.jenis === 'campuran')
                      .map((item) => (
                        <option key={item.id} value={item.nama} />
                      ))}
                  </datalist>
                )}
                {jenis === 'gaji_harian' && (
                  <datalist id="daftar-karyawan-harian">
                    {karyawan
                      .filter((item) => item.jenis === 'harian' || item.jenis === 'campuran')
                      .map((item) => (
                        <option key={item.id} value={item.nama} />
                      ))}
                  </datalist>
                )}
              </label>
              <label className="ruas">
                <span className="label">Nominal (Rp)</span>
                <RupiahInput
                  required
                  nilai={nilai}
                  onNilai={setNilai}
                  disabled={menyimpan}
                />
              </label>
            </>
          )}
        </div>
        {jenis === 'gaji_borongan' && (
          <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
            <div>
              <p className="text-sm font-semibold">Ambil dari absensi borongan</p>
              <p className="bantuan mt-1">
                Pilih karyawan dan periode. Jumlah barang dikali harga dari absensi borongan langsung mengisi
                rincian dan nominal. Nominal masih bisa diubah manual sesudahnya.
              </p>
              <p className="bantuan mt-1">
                                 Upah borongan kelompok dari menu Absensi Karyawan tercatat otomatis di sini sebagai Gaji
                 borongan pada tanggal akhir bulan gajian. Jangan catat ulang.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="ruas min-w-0">
                <span className="label">Karyawan borongan</span>
                <select
                  value={boronganKaryawanId}
                  onChange={(e) => setBoronganKaryawanId(e.target.value)}
                  disabled={menyimpan || memuatKaryawan}
                  className="isian"
                >
                  <option value="">Pilih karyawan…</option>
                  {karyawan
                    .filter((item) => item.jenis === 'borongan' || item.jenis === 'campuran')
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nama}
                      </option>
                    ))}
                </select>
              </label>
              <label className="ruas min-w-0">
                <span className="label">Periode borongan, mulai</span>
                <input
                  type="date"
                  value={boronganMulai}
                  onChange={(e) => setBoronganMulai(e.target.value)}
                  disabled={menyimpan}
                  className="isian"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">Periode borongan, sampai</span>
                <input
                  type="date"
                  value={boronganSelesai}
                  onChange={(e) => setBoronganSelesai(e.target.value)}
                  disabled={menyimpan}
                  className="isian"
                />
              </label>
            </div>
            {pesanBacaBorongan && (
              <p role="alert" className="pesan pesan-salah">
                <CircleAlert size={15} className="mt-0.5 shrink-0" />
                {pesanBacaBorongan}
              </p>
            )}
            {boronganKaryawanId &&
              boronganMulai &&
              boronganSelesai &&
              boronganMulai > boronganSelesai && (
                <p role="alert" className="bantuan text-[var(--color-keluar)]">
                  Tanggal akhir tidak boleh sebelum tanggal awal.
                </p>
              )}
            {!boronganKaryawanId ? (
              <p className="bantuan">Pilih karyawan untuk melihat total hasil borongan dari absensi.</p>
            ) : memuatBorongan ? (
              <p className="bantuan">Memuat absensi borongan…</p>
            ) : rekapBorongan.rincian.length === 0 ? (
              <p className="bantuan">
                Belum ada hasil borongan untuk karyawan ini pada periode tersebut. Isi rincian dan nominal manual
                seperti biasa.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <ul className="flex flex-col gap-1">
                  {rekapBorongan.rincian.map((item) => (
                    <li
                      key={`${item.namaBarang}|${item.harga}`}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm"
                    >
                      <span className="min-w-0">
                        {item.namaBarang}: {angka(item.jumlah)} x Rp.{angka(item.harga)}
                      </span>
                      <span className="angka font-medium">Rp.{angka(item.hasil)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-sm font-semibold">
                  Total {rekapBorongan.jumlahHari} hari borongan: Rp.{angka(rekapBorongan.total)}
                </p>
              </div>
            )}
          </div>
        )}
        {jenis !== 'gaji_karyawan' && (
          <div className="flex flex-col gap-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="ruas min-w-0">
                <span className="label">Periode penggunaan (opsional)</span>
                <input
                  type="date"
                  value={periodeMulai}
                  onChange={(e) => setPeriodeMulai(e.target.value)}
                  disabled={menyimpan || memuat}
                  className="isian"
                />
              </label>
              <label className="ruas min-w-0">
                <span className="label">Sampai tanggal</span>
                <input
                  type="date"
                  value={periodeSelesai}
                  onChange={(e) => setPeriodeSelesai(e.target.value)}
                  disabled={menyimpan || memuat}
                  className="isian"
                />
              </label>
            </div>
            <p className="bantuan">
              Isi jika biaya mencakup masa pemakaian, seperti token listrik atau internet. Satu pembayaran tetap
              dicatat satu kali.
            </p>
            {periodeTidakValid ? (
              <p role="alert" className="bantuan text-[var(--color-keluar)]">
                Lengkapi kedua tanggal. Tanggal akhir tidak boleh sebelum tanggal awal.
              </p>
            ) : jumlahPeriode ? (
              <p className="bantuan" aria-live="polite">
                Rata-rata {jumlahPeriode.jumlahHari} hari: Rp.{angka(jumlahPeriode.nilaiPerHari)} per hari.
              </p>
            ) : periodeTerisi ? (
              <p className="bantuan">Isi nominal untuk menghitung rata-rata harian.</p>
            ) : (
              <p className="bantuan">Tanpa periode, rata-rata harian tidak dihitung.</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            className="tombol tombol-utama"
            disabled={menyimpan || memuat}
          >
            {menyimpan ? <Loader2 size={15} className="animate-spin" /> : <Receipt size={15} />}
            Simpan biaya
          </button>
          {pesan && (
            <p role="status" className="bantuan">
              {pesan}
            </p>
          )}
        </div>
      </form>
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Receipt size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Rincian biaya operasional</h2>
              <p className="bagian-sub">
                Pilih periode transaksi untuk melihat total. Rentang pemakaian dan rata-rata harian tampil di setiap
                catatan.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{tampil.length} catatan</span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="segmen" role="group" aria-label="Periode biaya operasional">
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
                <input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className="isian" />
              </label>
              <label className="ruas w-40">
                <span className="label">Sampai tanggal</span>
                <input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className="isian" />
              </label>
            </div>
          )}
        </div>
        {tanggalTidakBenar && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            Tanggal mulai tidak boleh setelah tanggal selesai.
          </p>
        )}
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Biaya operasional rutin</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-keluar)]">Rp.{angka(totalRutin)}</p>
            <p className="bantuan mt-0.5">Tidak termasuk pembelian alat produksi.</p>
            <p className="bantuan mt-0.5">Total semua catatan: Rp.{angka(total)}</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Pembelian alat produksi</p>
            <p className="angka mt-1 text-lg font-semibold">Rp.{angka(totalAlat)}</p>
            <p className="bantuan mt-0.5">Periode {labelRentang}</p>
          </div>
        </div>
        {rincianJenis.length > 0 && (
          <div className="tabel-gulir">
            <table className="tabel">
              <caption className="px-3 py-2 text-left font-semibold">Total menurut jenis biaya</caption>
              <thead>
                <tr>
                  <th aria-sort={ariaUrutJenis('jenis')}>
                    <UrutJudul label="Jenis biaya" kunci="jenis" urut={urutJenis} onKlik={klikUrutJenis} />
                  </th>
                  <th className="text-right" aria-sort={ariaUrutJenis('total')}>
                    <UrutJudul label="Total" kunci="total" urut={urutJenis} onKlik={klikUrutJenis} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rincianJenisUrut.map((item) => (
                  <tr key={item.jenis}>
                    <td>{item.label}</td>
                    <td className="angka text-right">Rp.{angka(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pesanBaca && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesanBaca}
          </p>
        )}
        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat biaya operasional…</p>
          </div>
        ) : tampil.length === 0 && !pesanBaca && !tanggalTidakBenar ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Receipt size={20} />
            </span>
            <p className="kosong-judul">Belum ada biaya {labelRentang.toLowerCase()}</p>
            <p className="kosong-teks">Catatan yang disimpan akan muncul pada periode yang dipilih.</p>
          </div>
        ) : tampil.length > 0 ? (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-32" aria-sort={ariaUrut('tanggal')}>
                    <UrutJudul label="Tanggal" kunci="tanggal" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th className="w-36" aria-sort={ariaUrut('jenis')}>
                    <UrutJudul label="Jenis biaya" kunci="jenis" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th aria-sort={ariaUrut('rincian')}>
                    <UrutJudul label="Rincian" kunci="rincian" urut={urut} onKlik={klikUrut} />
                  </th>
                  <th>Periode penggunaan / rata-rata</th>
                  <th className="text-right" aria-sort={ariaUrut('nominal')}>
                    <UrutJudul label="Nominal" kunci="nominal" urut={urut} onKlik={klikUrut} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {tampilUrut.map((r) => (
                  <tr key={r.id}>
                    <td className="mono text-[0.75rem]">{tanggalTampil(r.tanggal)}</td>
                    <td>
                      {labelJenisBiayaOperasional(r.jenis)}
                      {r.jenis === 'potongan_karyawan' && (
                        <p className="bantuan">{labelJenisPotongan(r.jenis_potongan)}</p>
                      )}
                    </td>
                    <td className="text-[var(--tinta-lembut)]">{r.keterangan || 'Tanpa keterangan'}</td>
                    <td>
                      {r.jenis === 'gaji_karyawan' && r.periode_gaji_mulai && r.periode_gaji_selesai ? (
                        <>
                          <p>
                            Gaji {tanggalTampil(r.periode_gaji_mulai)} s/d {tanggalTampil(r.periode_gaji_selesai)}
                          </p>
                          <p className="bantuan">
                            {r.hari_kerja_terjadwal} hari kerja, {r.hari_tanpa_upah} tanpa upah
                          </p>
                          {r.rincian_lembur && r.rincian_lembur.length > 0 && (
                            <details className="mt-1">
                              <summary className="cursor-pointer">
                                Lembur {r.jam_lembur ?? 0} jam, Rp.{angka(r.nominal_lembur ?? 0)}
                              </summary>
                              <ul className="mt-1">
                                {r.rincian_lembur.map((lembur) => (
                                  <li key={lembur.tanggal} className="bantuan">
                                    {`${tanggalTampil(lembur.tanggal)}: ${lembur.jam_lembur} jam, Rp.${angka(lembur.nominal_lembur)}`}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                          <button
                            type="button"
                            onClick={() => setSlipCetak(r)}
                            className="tombol tombol-halus tombol-kecil mt-1"
                          >
                            <Printer size={13} /> Cetak slip
                          </button>
                        </>
                      ) : r.periode_mulai && r.periode_selesai ? (
                        <>
                          <p>
                            {tanggalTampil(r.periode_mulai)} s/d {tanggalTampil(r.periode_selesai)}
                          </p>
                          {(() => {
                            const rataRata = rincianRataRataBiaya(r.nilai, r.periode_mulai, r.periode_selesai)
                            return rataRata ? (
                              <p className="bantuan">
                                Rp.{angka(rataRata.nilaiPerHari)} per hari ({rataRata.jumlahHari} hari)
                              </p>
                            ) : null
                          })()}
                        </>
                      ) : (
                        <span className="bantuan">Tidak dicatat</span>
                      )}
                    </td>
                    <td className="angka text-right">Rp.{angka(r.nilai)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="font-semibold">Total {tampil.length} catatan</td>
                  <td />
                  <td />
                  <td />
                  <td className="angka text-right font-semibold">Rp.{angka(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      {slipCetak && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Slip gaji" onClick={() => setSlipCetak(null)}>
          <div className="kaca max-w-md w-full p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="judul-halaman text-lg">Slip gaji</h2>
              <button type="button" onClick={() => setSlipCetak(null)} className="tombol tombol-halus tombol-kecil">
                Tutup
              </button>
            </div>
            <div className="slip-gaji-cetak space-y-2 text-sm">
              <p className="font-semibold text-center">Slip Gaji Karyawan</p>
              <div className="grid grid-cols-2 gap-1">
                <span className="bantuan">Nama</span>
                <span>{slipCetak.keterangan || 'Tanpa nama'}</span>
                <span className="bantuan">Tanggal penggajian</span>
                <span>{tanggalTampil(slipCetak.tanggal)}</span>
                {slipCetak.periode_gaji_mulai && slipCetak.periode_gaji_selesai && (
                  <>
                    <span className="bantuan">Periode</span>
                    <span>
                      {tanggalTampil(slipCetak.periode_gaji_mulai)} s/d {tanggalTampil(slipCetak.periode_gaji_selesai)}
                    </span>
                  </>
                )}
                {slipCetak.hari_kerja_terjadwal !== null && slipCetak.hari_kerja_terjadwal !== undefined && (
                  <>
                    <span className="bantuan">Hari kerja terjadwal</span>
                    <span>{slipCetak.hari_kerja_terjadwal} hari</span>
                  </>
                )}
                {slipCetak.hari_tanpa_upah !== null && slipCetak.hari_tanpa_upah !== undefined && (
                  <>
                    <span className="bantuan">Hari tanpa upah</span>
                    <span>{slipCetak.hari_tanpa_upah} hari</span>
                  </>
                )}
                {slipCetak.hari_setengah !== null && slipCetak.hari_setengah !== undefined && slipCetak.hari_setengah > 0 && (
                  <>
                    <span className="bantuan">Hari setengah</span>
                    <span>{slipCetak.hari_setengah} hari</span>
                  </>
                )}
                {(slipCetak.jam_lembur ?? 0) > 0 && (
                  <>
                    <span className="bantuan">Lembur</span>
                    <span>
                      {slipCetak.jam_lembur} jam, Rp.{angka(slipCetak.nominal_lembur ?? 0)}
                    </span>
                  </>
                )}
                <span className="bantuan font-semibold">Total dibayar</span>
                <span className="font-semibold">Rp.{angka(slipCetak.nilai)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => window.print()} className="tombol tombol-utama">
                <Printer size={14} /> Cetak
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
