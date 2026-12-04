export type RentangOmset = '7hari' | 'bulan' | 'sendiri'

export type BarisHppKirim = {
  jumlah: number
  hpp_buah: number | null
  hpp_total: number | null
}

export type HppTerpisah = {
  barang: number
  packing: number
}

export function labelPeriodeOmset(
  rentang: RentangOmset,
  batas: [string, string],
  tampilTanggal: (tanggal: string) => string,
) {
  if (rentang === '7hari') return '7 hari terakhir'
  if (rentang === 'bulan') return `Bulan ini (${tampilTanggal(batas[0])} s/d ${tampilTanggal(batas[1])})`
  return `${tampilTanggal(batas[0])} s/d ${tampilTanggal(batas[1])}`
}

export function pisahHppKirim(baris: BarisHppKirim): HppTerpisah | null {
  const { jumlah, hpp_buah: hppBuah, hpp_total: hppTotal } = baris
  if (
    !Number.isFinite(jumlah) ||
    jumlah <= 0 ||
    hppBuah === null ||
    !Number.isFinite(hppBuah) ||
    hppBuah <= 0 ||
    hppTotal === null ||
    !Number.isFinite(hppTotal) ||
    hppTotal < 0
  ) {
    return null
  }

  // Nilai 0 juga dipakai saat kiriman tidak menemukan HPP produksi, jadi bukan bukti HPP barang tercatat.
  const barangSen = Math.round(hppBuah * jumlah * 100)
  const totalSen = Math.round(hppTotal * 100)
  const packingSen = totalSen - barangSen
  if (packingSen < 0) return null

  return { barang: barangSen / 100, packing: packingSen / 100 }
}
