const bulatUang = (n: number) => Math.round(n * 100) / 100

export const JENIS_BIAYA_OPERASIONAL = [
  { id: 'gaji_karyawan', label: 'Gaji karyawan', kelompok: 'Gaji & perjalanan' },
  { id: 'listrik', label: 'Listrik', kelompok: 'Operasional harian' },
  { id: 'kuota_wifi', label: 'Kuota / Wi-Fi', kelompok: 'Operasional harian' },
  { id: 'marketing_iklan', label: 'Marketing / iklan', kelompok: 'Operasional harian' },
  { id: 'infaq_sedekah', label: 'Infaq / sedekah', kelompok: 'Operasional harian' },
  { id: 'kendaraan', label: 'Kendaraan', kelompok: 'Perawatan' },
  { id: 'mesin_cetak', label: 'Mesin cetak', kelompok: 'Perawatan' },
  { id: 'ongkir_bongkar', label: 'Jasa ongkir / bongkar barang', kelompok: 'Operasional harian' },
  { id: 'gaji_borongan', label: 'Gaji borongan', kelompok: 'Gaji & perjalanan' },
  { id: 'gaji_harian', label: 'Gaji harian', kelompok: 'Gaji & perjalanan' },
  { id: 'bonus_karyawan', label: 'Bonus karyawan', kelompok: 'Gaji & perjalanan' },
  { id: 'thr_karyawan', label: 'THR karyawan', kelompok: 'Gaji & perjalanan' },
  { id: 'reward_masa_kerja', label: 'Reward masa kerja', kelompok: 'Gaji & perjalanan' },
  { id: 'tunjangan_divisi', label: 'Tunjangan divisi', kelompok: 'Gaji & perjalanan' },
  { id: 'reward_kinerja', label: 'Reward kinerja / kehadiran', kelompok: 'Gaji & perjalanan' },
  { id: 'potongan_karyawan', label: 'Potongan karyawan', kelompok: 'Gaji & perjalanan' },
  { id: 'uang_jalan_luar_kota', label: 'Uang jalan luar kota', kelompok: 'Gaji & perjalanan' },
  { id: 'bangunan', label: 'Bangunan', kelompok: 'Perawatan' },
  { id: 'admin_bank', label: 'Admin bank', kelompok: 'Operasional harian' },
  { id: 'lainnya', label: 'Lainnya', kelompok: 'Operasional harian' },
  { id: 'alat_produksi', label: 'Pembelian alat produksi', kelompok: 'Pembelian terpisah' },
] as const

export const JENIS_BIAYA_OPERASIONAL_LAMA = [
  { id: 'sewa', label: 'Sewa (catatan lama)' },
  { id: 'internet', label: 'Internet (catatan lama)' },
  { id: 'transportasi', label: 'Transportasi (catatan lama)' },
] as const

export const JENIS_POTONGAN_KARYAWAN = [
  { id: 'kasbon', label: 'Kasbon' },
  { id: 'rokok', label: 'Rokok' },
  { id: 'warung', label: 'Warung' },
  { id: 'terlambat', label: 'Terlambat' },
  { id: 'lainnya', label: 'Potongan lain' },
] as const

export type JenisPotonganKaryawan = (typeof JENIS_POTONGAN_KARYAWAN)[number]['id']

export function labelJenisPotongan(jenis?: string | null) {
  return JENIS_POTONGAN_KARYAWAN.find((item) => item.id === jenis)?.label ?? 'Potongan lain'
}

function normalisasiJenisPotongan(jenis: unknown): JenisPotonganKaryawan {
  return JENIS_POTONGAN_KARYAWAN.some((item) => item.id === jenis)
    ? (jenis as JenisPotonganKaryawan)
    : 'lainnya'
}

const SEMUA_JENIS_BIAYA = [...JENIS_BIAYA_OPERASIONAL, ...JENIS_BIAYA_OPERASIONAL_LAMA]

export type JenisBiayaOperasional = (typeof SEMUA_JENIS_BIAYA)[number]['id']

export type BiayaOperasional = {
  id: string
  jenis: JenisBiayaOperasional
  keterangan: string
  tanggal: string
  nilai: number
  periode_mulai?: string | null
  periode_selesai?: string | null
  periode_gaji_mulai?: string | null
  periode_gaji_selesai?: string | null
  jenis_potongan?: JenisPotonganKaryawan | null
  hari_kerja_terjadwal?: number | null
    hari_tanpa_upah?: number | null
  hari_setengah?: number | null
  jam_lembur?: number | null
  nominal_lembur?: number | null
  rincian_lembur?: RincianLemburKaryawan[]
  dibuat_pada: string
}

export type Karyawan = {
  id: string
  pemilik: string
  nama: string
    jenis: 'bulanan' | 'borongan' | 'harian' | 'campuran'
  gaji_bulanan: number | null
  hari_kerja_terjadwal: number | null
  tarif_lembur_per_jam: number | null
  divisi: string | null
    gaji_harian: number | null
  jam_masuk: string | null
  is_supir: boolean
  uang_makan: number | null
  upah_supir: number | null
  nik: string | null
  no_rekening: string | null
  nama_bank: string | null
  atas_nama_rekening: string | null
  foto_ktp: string | null
  npwp: string | null
  bpjs: string | null
  tanggal_masuk?: string | null
  persen_reward_mk?: number
  persen_tunjangan_divisi?: number
  persen_gaji_tk?: number
}

export function pecahNamaKaryawan(teks: string) {
  const nama = teks
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
  const sudahAda = new Set<string>()
  const namaGanda = new Set<string>()
  for (const item of nama) {
    const kunci = item.toLocaleLowerCase('id-ID')
    if (sudahAda.has(kunci)) namaGanda.add(item)
    else sudahAda.add(kunci)
  }
  return { nama, namaGanda: [...namaGanda] }
}

export type BiayaOperasionalPeriode = Pick<BiayaOperasional, 'tanggal' | 'nilai'>
export const STATUS_ABSENSI_KARYAWAN = [
  { id: 'hadir', label: 'Hadir' },
  { id: 'tanpa_upah', label: 'Tidak masuk tanpa upah' },
  { id: 'izin_dibayar', label: 'Izin / cuti dibayar' },
  { id: 'tidak_dijadwalkan', label: 'Tidak dijadwalkan' },
] as const
export type StatusAbsensiKaryawan = (typeof STATUS_ABSENSI_KARYAWAN)[number]['id']
export type ItemBoronganAbsensi = {
  hargaId: string | null
  namaBarang: string | null
  harga: number | null
  jumlah: number | null
}

export type BarisAbsensiKaryawan = {
  nama: string
  tanggal: string
  status: StatusAbsensiKaryawan
  keterangan?: string | null
  jam_lembur?: number | null
  nominal_lembur?: number | null
  setengah_hari?: boolean | null
  jenis_hari?: 'harian' | 'borongan' | null
  borongan_item?: readonly ItemBoronganAbsensi[] | null
  borongan_total?: number | null
}

export type RincianLemburKaryawan = {
  tanggal: string
  jam_lembur: number
  nominal_lembur: number
}

export function hitungNominalLembur(jam: number, tarifPerJam: number | null) {
  if (
    !Number.isFinite(jam) ||
    jam < 0 ||
    jam > 99999999.99 ||
    Math.round(jam * 100) / 100 !== jam
  ) {
    return null
  }
  if (jam === 0) return 0
  if (
    tarifPerJam === null ||
    !Number.isFinite(tarifPerJam) ||
    tarifPerJam <= 0 ||
    tarifPerJam > 999999999999.99 ||
    Math.round(tarifPerJam * 100) / 100 !== tarifPerJam
  ) {
    return null
  }
  const sen = Math.round(jam * tarifPerJam * 100)
  if (!Number.isSafeInteger(sen) || sen <= 0 || sen > 99999999999999) return null
  return sen / 100
}

export function keteranganBiayaWajib(jenis: JenisBiayaOperasional) {
  return (
    jenis === 'gaji_karyawan' ||
    jenis === 'bonus_karyawan' ||
    jenis === 'thr_karyawan' ||
    jenis === 'reward_masa_kerja' ||
    jenis === 'tunjangan_divisi' ||
    jenis === 'reward_kinerja' ||
    jenis === 'potongan_karyawan' ||
    jenis === 'alat_produksi' ||
    jenis === 'lainnya' ||
    jenis === 'listrik' ||
    jenis === 'kuota_wifi'
  )
}

export function rincianRataRataBiaya(nilai: number, mulai?: string | null, selesai?: string | null) {
  if (!mulai || !selesai || !Number.isFinite(nilai) || nilai <= 0) return null
  const waktuMulai = waktuTanggal(mulai)
  const waktuSelesai = waktuTanggal(selesai)
  if (waktuMulai === null || waktuSelesai === null || waktuSelesai < waktuMulai) return null
  const jumlahHari = (waktuSelesai - waktuMulai) / 86_400_000 + 1
  const nilaiSen = Math.round(nilai * 100)
  if (!Number.isSafeInteger(jumlahHari) || !Number.isSafeInteger(nilaiSen)) return null
  return { jumlahHari, nilaiPerHari: Math.round(nilaiSen / jumlahHari) / 100 }
}

export function hitungGajiDibayar(
  gajiBulanan: number,
  hariKerja: number,
  hariTanpaUpah: number,
  hariSetengah: number = 0,
) {
  if (
    !Number.isFinite(gajiBulanan) ||
    gajiBulanan <= 0 ||
    gajiBulanan > 999999999999.99 ||
    !Number.isSafeInteger(hariKerja) ||
    hariKerja <= 0 ||
    hariKerja > 2147483647 ||
    !Number.isSafeInteger(hariTanpaUpah) ||
    hariTanpaUpah < 0 ||
    hariTanpaUpah > 2147483647 ||
    hariTanpaUpah > hariKerja ||
    !Number.isSafeInteger(hariSetengah) ||
    hariSetengah < 0 ||
    hariSetengah > 2147483647
  ) {
    return null
  }
  const gajiSen = Math.round(gajiBulanan * 100)
  if (!Number.isSafeInteger(gajiSen)) return null
  const potonganSen = Math.round((gajiSen * hariTanpaUpah) / hariKerja) +
    Math.round((gajiSen * hariSetengah) / (2 * hariKerja))
  return (gajiSen - potonganSen) / 100
}

export function ringkasanAbsensiGaji(
  baris: readonly BarisAbsensiKaryawan[],
  nama: string,
  mulai: string,
  selesai: string,
) {
  const waktuMulai = waktuTanggal(mulai)
  const waktuSelesai = waktuTanggal(selesai)
  if (!nama.trim() || waktuMulai === null || waktuSelesai === null || waktuSelesai < waktuMulai) return null

  const cocok = baris.filter(
    (item) =>
      item.nama.trim().toLowerCase() === nama.trim().toLowerCase() &&
      item.tanggal >= mulai &&
      item.tanggal <= selesai,
  )
  if (cocok.some((item) => !STATUS_ABSENSI_KARYAWAN.some((status) => status.id === item.status))) return null

    return {
    hariKerja: cocok.filter((item) => item.status !== 'tidak_dijadwalkan').length,
    hariTanpaUpah: cocok.filter((item) => item.status === 'tanpa_upah').length,
    hariSetengah: cocok.filter((item) => item.status === 'hadir' && item.setengah_hari === true).length,
    hadir: cocok.filter((item) => item.status === 'hadir').length,
    izinDibayar: cocok.filter((item) => item.status === 'izin_dibayar').length,
    tidakDijadwalkan: cocok.filter((item) => item.status === 'tidak_dijadwalkan').length,
  }
}

export function ringkasanLemburGaji(
  baris: readonly BarisAbsensiKaryawan[],
  nama: string,
  mulai: string,
  selesai: string,
) {
  if (!nama.trim() || waktuTanggal(mulai) === null || waktuTanggal(selesai) === null || selesai < mulai) return null

  const cocok = baris.filter(
    (item) =>
      item.nama.trim().toLowerCase() === nama.trim().toLowerCase() &&
      item.tanggal >= mulai &&
      item.tanggal <= selesai,
  )
  let jamPerseratus = 0
  let nominalSen = 0
  const rincian: RincianLemburKaryawan[] = []
  for (const item of cocok) {
    const jam = Number(item.jam_lembur ?? 0)
    const nominal = Number(item.nominal_lembur ?? 0)
    if (
      waktuTanggal(item.tanggal) === null ||
      !Number.isFinite(jam) ||
      !Number.isFinite(nominal) ||
      jam < 0 ||
      nominal < 0 ||
      Math.round(jam * 100) / 100 !== jam ||
      Math.round(nominal * 100) / 100 !== nominal ||
      (jam === 0) !== (nominal === 0)
    ) {
      return null
    }
    if (jam === 0) continue

    const jamBaris = Math.round(jam * 100)
    const nominalBaris = Math.round(nominal * 100)
    if (
      !Number.isSafeInteger(jamBaris) ||
      !Number.isSafeInteger(nominalBaris) ||
      !Number.isSafeInteger(jamPerseratus + jamBaris) ||
      !Number.isSafeInteger(nominalSen + nominalBaris)
    ) {
      return null
    }
    jamPerseratus += jamBaris
    nominalSen += nominalBaris
    rincian.push({
      tanggal: item.tanggal,
      jam_lembur: jam,
      nominal_lembur: nominal,
    })
  }
  return { jam: jamPerseratus / 100, nominal: nominalSen / 100, rincian }
}

export type BarisBiayaGajiKaryawan = {
  jenis: JenisBiayaOperasional
  keterangan: string
  tanggal: string
  nilai: number
  jenis_potongan?: string | null
}

export type RincianPotonganKaryawan = {
  tanggal: string
  nilai: number
  jenis: JenisPotonganKaryawan
}

export type TotalPotonganKaryawan = {
  jenis: JenisPotonganKaryawan
  label: string
  nilai: number
}

export type RingkasanGajiKaryawan = {
  absensiLengkap: boolean
  hariKerja: number
  hariTanpaUpah: number
  hariSetengah: number
  hadir: number
  izinDibayar: number
  gajiKotor: number | null
  potonganAbsensi: number
  jamLembur: number
  lembur: number
  gajiDibayar: number | null
  upahTerakumulasi: number
  gajiTercatat: number
  bonus: number
  thr: number
  rewardMasaKerja: number
  tunjanganDivisi: number
  gajiTk: number
  rewardMkOtomatis: number
  tunjanganDivisiOtomatis: number
  gajiTkOtomatis: number
  masaKerjaLebihEnamBulan: boolean
  rewardKinerja: number
  potongan: number
  rincianPotongan: RincianPotonganKaryawan[]
  potonganPerJenis: TotalPotonganKaryawan[]
  tercatat: number
  totalDiterima: number | null
}

function kunciNamaGaji(nama: string) {
  return nama.trim().toLocaleLowerCase('id-ID')
}

// Reward otomatis = pool bulanan x persen / 100, dibulatkan ke sen.
export function hitungRewardPool(poolBulanan: number, persen: number) {
  if (!Number.isFinite(poolBulanan) || poolBulanan <= 0 || poolBulanan > 999999999999.99) return 0
  if (!Number.isFinite(persen) || persen <= 0 || persen > 100) return 0
  const hasil = Math.round(poolBulanan * persen) / 100
  return Number.isFinite(hasil) ? hasil : 0
}

function angkaPersenKaryawan(nilai: unknown) {
  if (nilai === null || nilai === undefined) return 0
  const n = Number(nilai)
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 0
}

// Masa kerja lebih dari 6 bulan dihitung sampai tanggal akhir periode gaji.
export function lebihDariEnamBulan(tanggalMasuk: string | null | undefined, tanggalAcuan: string) {
  if (!tanggalMasuk || waktuTanggal(tanggalMasuk) === null || waktuTanggal(tanggalAcuan) === null) return false
  const [tahunMasuk, bulanMasuk, hariMasuk] = tanggalMasuk.split('-').map(Number)
  const indeks = tahunMasuk * 12 + (bulanMasuk - 1) + 6
  const tahun = Math.floor(indeks / 12)
  const bulan = (indeks % 12) + 1
  const hariTerakhir = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate()
  const hari = Math.min(hariMasuk, hariTerakhir)
  const batas = `${tahun}-${String(bulan).padStart(2, '0')}-${String(hari).padStart(2, '0')}`
  return batas < tanggalAcuan
}

/** Rincian gaji satu karyawan pada satu periode untuk tabel dan slip gaji. */
export function ringkasanGajiKaryawan(
  pegawai: Pick<Karyawan, 'nama' | 'jenis' | 'gaji_bulanan' | 'hari_kerja_terjadwal'> &
    Partial<Pick<Karyawan, 'tanggal_masuk' | 'persen_reward_mk' | 'persen_tunjangan_divisi' | 'persen_gaji_tk' | 'gaji_harian'>>,
  absensi: readonly BarisAbsensiKaryawan[],
  biaya: readonly BarisBiayaGajiKaryawan[],
  mulai: string,
  selesai: string,
  poolBulanan: number = 0,
): RingkasanGajiKaryawan {
  const namaK = kunciNamaGaji(pegawai.nama)
  const poolValid = Number.isFinite(poolBulanan) && poolBulanan > 0 ? poolBulanan : 0
  const rewardMkOtomatis = hitungRewardPool(poolValid, angkaPersenKaryawan(pegawai.persen_reward_mk))
  const tunjanganDivisiOtomatis = hitungRewardPool(poolValid, angkaPersenKaryawan(pegawai.persen_tunjangan_divisi))
  const masaKerjaLebihEnamBulan = lebihDariEnamBulan(pegawai.tanggal_masuk, selesai)
  const gajiTkOtomatis = masaKerjaLebihEnamBulan
    ? hitungRewardPool(poolValid, angkaPersenKaryawan(pegawai.persen_gaji_tk))
    : 0
  const gajiTk = gajiTkOtomatis
  const abs = ringkasanAbsensiGaji(absensi, pegawai.nama, mulai, selesai)
  const lemburRingkas = ringkasanLemburGaji(absensi, pegawai.nama, mulai, selesai)
  const bulanan = pegawai.jenis === 'bulanan'
  const absensiLengkap =
    bulanan &&
    pegawai.gaji_bulanan !== null &&
    pegawai.hari_kerja_terjadwal !== null &&
    abs !== null &&
    abs.hariKerja === pegawai.hari_kerja_terjadwal
  const gajiKotor =
    absensiLengkap && abs !== null && pegawai.gaji_bulanan !== null && pegawai.hari_kerja_terjadwal !== null
      ? hitungGajiDibayar(
          pegawai.gaji_bulanan,
          pegawai.hari_kerja_terjadwal,
          abs.hariTanpaUpah,
          abs.hariSetengah,
        )
      : null
  // Upah harian yang terkumpul (gaya Rekap Absensi) agar Rekap Gaji tetap menampilkan
  // nominal saat absensi belum lengkap. Tidak dipakai untuk menyimpan gaji.
  let upahTerakumulasi = 0
  if (abs !== null) {
    const hariEfektif = abs.hadir - 0.5 * abs.hariSetengah + abs.izinDibayar
    if (bulanan && pegawai.gaji_bulanan !== null && pegawai.hari_kerja_terjadwal !== null && pegawai.hari_kerja_terjadwal > 0 && hariEfektif > 0) {
      upahTerakumulasi = bulatUang((pegawai.gaji_bulanan / pegawai.hari_kerja_terjadwal) * hariEfektif)
    } else if (pegawai.jenis === 'harian' && pegawai.gaji_harian != null && pegawai.gaji_harian > 0 && hariEfektif > 0) {
      upahTerakumulasi = bulatUang(pegawai.gaji_harian * hariEfektif)
    } else if (pegawai.jenis === 'borongan' || pegawai.jenis === 'campuran') {
      let totalBorongan = 0
      const cocok = absensi.filter(
        (item) =>
          item.nama.trim().toLowerCase() === pegawai.nama.trim().toLowerCase() &&
          item.tanggal >= mulai &&
          item.tanggal <= selesai,
      )
      for (const item of cocok) {
        if (item.status === 'izin_dibayar') {
          if (
            pegawai.jenis === 'campuran' &&
            (item.jenis_hari === 'harian' || !item.jenis_hari) &&
            pegawai.gaji_harian != null &&
            pegawai.gaji_harian > 0
          ) {
            totalBorongan += pegawai.gaji_harian
          }
          continue
        }
        if (item.status !== 'hadir') continue
        const hariBorongan =
          item.jenis_hari === 'borongan' ||
          (Array.isArray(item.borongan_item) && item.borongan_item.length > 0) ||
          pegawai.jenis === 'borongan'
        if (hariBorongan) {
          if (item.borongan_total != null) {
            totalBorongan += Number(item.borongan_total)
          } else {
            for (const b of item.borongan_item ?? []) {
              if (!b || b.jumlah === null || b.jumlah === undefined || Number(b.jumlah) <= 0) continue
              const harga = b.harga === null || b.harga === undefined ? 0 : Number(b.harga)
              if (harga <= 0) continue
              totalBorongan += Number(b.jumlah) * harga
            }
          }
        } else if (
          pegawai.jenis === 'campuran' &&
          pegawai.gaji_harian != null &&
          pegawai.gaji_harian > 0
        ) {
          const faktor = item.setengah_hari === true ? 0.5 : 1
          totalBorongan += pegawai.gaji_harian * faktor
        }
      }
      upahTerakumulasi = bulatUang(totalBorongan)
    }
  }
  const jamLembur = bulanan ? (lemburRingkas?.jam ?? 0) : 0
  const lembur = bulanan ? (lemburRingkas?.nominal ?? 0) : 0
  const gajiDibayar = gajiKotor === null ? null : bulatUang(gajiKotor + lembur)
  const potonganAbsensi =
    gajiKotor !== null && pegawai.gaji_bulanan !== null ? bulatUang(pegawai.gaji_bulanan - gajiKotor) : 0

  let gajiTercatat = 0
  let bonus = 0
  let thr = 0
  let rewardMasaKerja = 0
  let tunjanganDivisi = 0
  let rewardKinerja = 0
  let potongan = 0
  const rincianPotongan: RincianPotonganKaryawan[] = []
  // Jenis biaya gaji yang dihitung sebagai gaji tercatat per jenis karyawan.
  // Campuran bisa punya gaji borongan maupun gaji harian, jadi keduanya dihitung.
  const jenisGajiTercatat = new Set<string>(['gaji_karyawan', 'uang_jalan_luar_kota'])
  if (pegawai.jenis === 'borongan' || pegawai.jenis === 'campuran') jenisGajiTercatat.add('gaji_borongan')
  if (pegawai.jenis === 'harian' || pegawai.jenis === 'campuran') jenisGajiTercatat.add('gaji_harian')
  if (namaK) {
    for (const b of biaya) {
      if (b.tanggal < mulai || b.tanggal > selesai) continue
      if (kunciNamaGaji(b.keterangan) !== namaK) continue
      if (jenisGajiTercatat.has(b.jenis)) {
        gajiTercatat = bulatUang(gajiTercatat + b.nilai)
      } else if (b.jenis === 'bonus_karyawan') {
        bonus = bulatUang(bonus + b.nilai)
      } else if (b.jenis === 'thr_karyawan') {
        thr = bulatUang(thr + b.nilai)
      } else if (b.jenis === 'reward_masa_kerja') {
        rewardMasaKerja = bulatUang(rewardMasaKerja + b.nilai)
      } else if (b.jenis === 'tunjangan_divisi') {
        tunjanganDivisi = bulatUang(tunjanganDivisi + b.nilai)
      } else if (b.jenis === 'reward_kinerja') {
        rewardKinerja = bulatUang(rewardKinerja + b.nilai)
      } else if (b.jenis === 'potongan_karyawan') {
        const nilaiPotongan = bulatUang(b.nilai)
        potongan = bulatUang(potongan + nilaiPotongan)
        rincianPotongan.push({
          tanggal: b.tanggal,
          nilai: nilaiPotongan,
          jenis: normalisasiJenisPotongan(b.jenis_potongan),
        })
      }
    }
  }
  // Reward otomatis dari pool menggantikan reward tercatat untuk jenis yang sama.
  if (rewardMkOtomatis > 0) rewardMasaKerja = rewardMkOtomatis
  if (tunjanganDivisiOtomatis > 0) tunjanganDivisi = tunjanganDivisiOtomatis
  rincianPotongan.sort((a, b) => a.tanggal.localeCompare(b.tanggal))
  const totalPerJenisSen = new Map<JenisPotonganKaryawan, number>()
  for (const item of rincianPotongan) {
    totalPerJenisSen.set(item.jenis, (totalPerJenisSen.get(item.jenis) ?? 0) + Math.round(item.nilai * 100))
  }
  const potonganPerJenis: TotalPotonganKaryawan[] = JENIS_POTONGAN_KARYAWAN.flatMap((item) => {
    const sen = totalPerJenisSen.get(item.id)
    return sen ? [{ jenis: item.id, label: item.label, nilai: sen / 100 }] : []
  })
  const tambahan = bulatUang(
    bonus + thr + rewardMasaKerja + tunjanganDivisi + rewardKinerja + gajiTk,
  )
  const tercatat = bulatUang(gajiTercatat + tambahan)

  let totalDiterima: number | null
  if (bulanan) {
    const dasar =
      gajiDibayar ??
      (gajiTercatat > 0 ? gajiTercatat : upahTerakumulasi > 0 ? upahTerakumulasi + lembur : null)
    totalDiterima = dasar === null && tambahan <= 0 ? null : bulatUang((dasar ?? 0) + tambahan - potongan)
  } else {
    const adaCatatan = tercatat > 0 || potongan > 0 || tambahan > 0
    totalDiterima = adaCatatan
      ? bulatUang(gajiTercatat + tambahan - potongan)
      : upahTerakumulasi > 0
        ? bulatUang(upahTerakumulasi + tambahan - potongan)
        : null
  }

  return {
    absensiLengkap,
    hariKerja: abs?.hariKerja ?? 0,
    hariTanpaUpah: abs?.hariTanpaUpah ?? 0,
    hariSetengah: abs?.hariSetengah ?? 0,
    hadir: abs?.hadir ?? 0,
    izinDibayar: abs?.izinDibayar ?? 0,
    gajiKotor,
    potonganAbsensi,
    jamLembur,
    lembur,
    gajiDibayar,
    upahTerakumulasi,
    gajiTercatat,
    bonus,
    thr,
    rewardMasaKerja,
    tunjanganDivisi,
    gajiTk,
    rewardMkOtomatis,
    tunjanganDivisiOtomatis,
    gajiTkOtomatis,
    masaKerjaLebihEnamBulan,
    rewardKinerja,
    potongan,
    rincianPotongan,
    potonganPerJenis,
    tercatat,
    totalDiterima,
  }
}

function waktuTanggal(nilai: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nilai)) return null
  const waktu = new Date(`${nilai}T00:00:00.000Z`).getTime()
  return Number.isFinite(waktu) && new Date(waktu).toISOString().slice(0, 10) === nilai ? waktu : null
}

export function labelJenisBiayaOperasional(jenis: JenisBiayaOperasional) {
  return SEMUA_JENIS_BIAYA.find((item) => item.id === jenis)?.label ?? jenis
}

export function rincianBiayaOperasional(
  baris: readonly (BiayaOperasionalPeriode & { jenis: JenisBiayaOperasional })[],
  batas: [string, string],
) {
  const totalPerJenis = new Map<JenisBiayaOperasional, number>()
  for (const item of baris) {
    if (item.tanggal < batas[0] || item.tanggal > batas[1]) continue
    totalPerJenis.set(item.jenis, (totalPerJenis.get(item.jenis) ?? 0) + Math.round(item.nilai * 100))
  }
  return SEMUA_JENIS_BIAYA.flatMap((item) => {
    const sen = totalPerJenis.get(item.id)
    return sen ? [{ jenis: item.id, label: item.label, total: sen / 100 }] : []
  })
}

export function totalBiayaOperasional(baris: readonly BiayaOperasionalPeriode[], batas: [string, string]) {
  return totalSesuaiPeriode(baris, batas)
}

export function totalPembelianAlatProduksi(
  baris: readonly (BiayaOperasionalPeriode & { jenis: JenisBiayaOperasional })[],
  batas: [string, string],
) {
  return totalSesuaiPeriode(baris, batas, (item) => item.jenis === 'alat_produksi')
}

function totalSesuaiPeriode<T extends BiayaOperasionalPeriode>(
  baris: readonly T[],
  batas: [string, string],
  cocok: (item: T) => boolean = () => true,
) {
  const sen = baris.reduce((total, item) => {
    if (item.tanggal < batas[0] || item.tanggal > batas[1] || !cocok(item)) return total
    return total + Math.round(item.nilai * 100)
  }, 0)
  return sen / 100
}


function teksAtauNull(nilai: unknown) {
  return nilai === null || nilai === undefined ? null : String(nilai)
}

function angkaAtauNull(nilai: unknown) {
  if (nilai === null || nilai === undefined || nilai === '') return null
  const angka = Number(nilai)
  return Number.isFinite(angka) ? angka : null
}

/** Baca rincian barang borongan satu catatan absensi. Data lama hanya punya kolom tunggal. */
export function bacaItemBorongan(r: Record<string, unknown>): ItemBoronganAbsensi[] {
  let mentah = r.borongan_item
  if (typeof mentah === 'string') {
    try {
      mentah = JSON.parse(mentah)
    } catch {
      mentah = null
    }
  }
  if (Array.isArray(mentah)) {
    const daftar: ItemBoronganAbsensi[] = []
    for (const item of mentah) {
      if (!item || typeof item !== 'object') continue
      const baris = item as Record<string, unknown>
      daftar.push({
        hargaId: teksAtauNull(baris.borongan_harga_id),
        namaBarang: teksAtauNull(baris.nama_barang),
        harga: angkaAtauNull(baris.harga),
        jumlah: angkaAtauNull(baris.jumlah),
      })
    }
    if (daftar.length > 0) return daftar
  }
  const jumlah = angkaAtauNull(r.borongan_jumlah)
  const hargaId = teksAtauNull(r.borongan_harga_id)
  const namaBarang = teksAtauNull(r.borongan_nama_barang)
  if (jumlah !== null && (hargaId !== null || namaBarang !== null)) {
    return [{ hargaId, namaBarang, harga: angkaAtauNull(r.borongan_harga), jumlah }]
  }
  return []
}

export type HargaBoronganKaryawan = {
  id: string
  pemilik: string
  karyawan_id: string
  nama_barang: string
  harga: number
  dibuat_pada: string
}

export type RincianCsvRekapAbsensi = {
  tanggal: string
  nama: string
  status: string
  jamMasuk: string
  jamKeluar: string
  jamKerja: number | null
  setengahHari: boolean
  supir: boolean
  uangMakan: number
  borongan: string
  jamLembur: number
  nominalLembur: number
  keterangan: string
}

export type RingkasanCsvRekapAbsensi = {
  nama: string
  hadir: number
  telat: number
  setengah: number
  izin: number
  tanpa: number
  tidak: number
  total: number
  hariSupir: number
  uangMakan: number
  upah: number | null
  lembur: number
}

function teksCsvRekap(nilai: string) {
  const aman = /^[=+\-@\t\r]/.test(nilai) ? `'${nilai}` : nilai
  return `"${aman.replaceAll('"', '""')}"`
}

function angkaCsvRekap(nilai: number | null, pecahan: number) {
  const angka = nilai !== null && Number.isFinite(nilai)
    ? nilai.toLocaleString('id-ID', { useGrouping: false, maximumFractionDigits: pecahan })
    : ''
  return `"${angka}"`
}

export function buatCsvRekapAbsensi(
  rincian: readonly RincianCsvRekapAbsensi[],
  ringkasan: readonly RingkasanCsvRekapAbsensi[],
  totalUpah: number | null,
  totalLembur: number,
  periode: string,
) {
  const kepala = [
    'Bagian',
    'Tanggal',
    'Nama',
    'Status',
    'Jam masuk',
    'Jam keluar',
    'Jam kerja',
    'Setengah hari',
    'Hari supir/kernet',
    'Uang makan (Rp)',
    'Borongan',
    'Hadir',
    'Telat',
    'Izin dibayar',
    'Tanpa upah',
    'Tidak dijadwalkan',
    'Total catatan',
    'Lembur (jam)',
    'Nominal lembur (Rp)',
    'Upah (Rp)',
    'Keterangan',
  ]
  const barisRincian = rincian.map((r) =>
    [
      teksCsvRekap('Rincian tanggal'),
      teksCsvRekap(r.tanggal),
      teksCsvRekap(r.nama),
      teksCsvRekap(r.status),
      teksCsvRekap(r.jamMasuk),
      teksCsvRekap(r.jamKeluar),
      angkaCsvRekap(r.jamKerja, 2),
      teksCsvRekap(r.setengahHari ? 'Ya' : ''),
      teksCsvRekap(r.supir ? 'Ya' : ''),
      angkaCsvRekap(r.supir ? r.uangMakan : 0, 2),
      teksCsvRekap(r.borongan),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      angkaCsvRekap(r.jamLembur, 2),
      angkaCsvRekap(r.nominalLembur, 2),
      teksCsvRekap(''),
      teksCsvRekap(r.keterangan),
    ].join(';'),
  )
  const barisRingkasan = ringkasan.map((r) =>
    [
      teksCsvRekap('Rekap karyawan'),
      teksCsvRekap(periode),
      teksCsvRekap(r.nama),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      teksCsvRekap(''),
      angkaCsvRekap(r.hariSupir, 0),
      angkaCsvRekap(r.uangMakan, 2),
      teksCsvRekap(''),
      angkaCsvRekap(r.hadir, 0),
      angkaCsvRekap(r.telat, 0),
      angkaCsvRekap(r.izin, 0),
      angkaCsvRekap(r.tanpa, 0),
      angkaCsvRekap(r.tidak, 0),
      angkaCsvRekap(r.total, 0),
      teksCsvRekap(''),
      angkaCsvRekap(r.lembur, 2),
      angkaCsvRekap(r.upah, 2),
      teksCsvRekap(r.uangMakan > 0 ? 'Upah termasuk uang makan' : ''),
    ].join(';'),
  )
  const totalUangMakan = ringkasan.reduce((total, r) => total + Math.round(r.uangMakan * 100), 0) / 100
  const barisTotal = [
    teksCsvRekap('Total'),
    teksCsvRekap(periode),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    angkaCsvRekap(totalUangMakan, 2),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    teksCsvRekap(''),
    angkaCsvRekap(totalLembur, 2),
    angkaCsvRekap(totalUpah, 2),
    teksCsvRekap(''),
  ].join(';')
  return `\uFEFF${[
    kepala.map(teksCsvRekap).join(';'),
    ...barisRincian,
    ...barisRingkasan,
    barisTotal,
  ].join('\r\n')}`
}
