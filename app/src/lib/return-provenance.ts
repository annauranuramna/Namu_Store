export function bahanReturnDidukung(jenis: string | null | undefined) {
  return jenis === 'setengah' || jenis === 'setengah2' || jenis === 'setengah3'
}

export function hasilReturnAwal(jenis: string | null | undefined): 'bahan' | 'barang_jadi' {
  return bahanReturnDidukung(jenis) ? 'bahan' : 'barang_jadi'
}

export function jumlahMili(jumlah: number): number | null {
  if (!Number.isFinite(jumlah) || jumlah < 0) return null
  const teks = String(jumlah)
  if (/[eE]/.test(teks)) return null
  const [utuh, pecahan = ''] = teks.split('.')
  if (/[1-9]/.test(pecahan.slice(3))) return null
  const hasil = Number(utuh) * 1000 + Number((pecahan + '000').slice(0, 3))
  return Number.isSafeInteger(hasil) ? hasil : null
}

export function bandingProduksiTerbaru(
  a: { tanggal?: unknown; dibuat_pada?: unknown; id?: unknown },
  b: { tanggal?: unknown; dibuat_pada?: unknown; id?: unknown },
) {
  return (
    String(b.tanggal ?? '').localeCompare(String(a.tanggal ?? '')) ||
    String(b.dibuat_pada ?? '').localeCompare(String(a.dibuat_pada ?? '')) ||
    String(b.id ?? '').localeCompare(String(a.id ?? ''))
  )
}

export function pembagianSamaDenganJumlah(jumlah: number, baik: number, perbaiki: number, buang: number) {
  const total = jumlahMili(jumlah)
  const baikMili = jumlahMili(baik)
  const perbaikiMili = jumlahMili(perbaiki)
  const buangMili = jumlahMili(buang)
  if (total === null || baikMili === null || perbaikiMili === null || buangMili === null) return false
  const dibagi = baikMili + perbaikiMili + buangMili
  return Number.isSafeInteger(dibagi) && dibagi === total
}

export function jumlahSnapshotPerReturn(jumlahSnapshot: number, jumlahReturn: number, jumlahKiriman: number) {
  const totalMili = jumlahMili(jumlahSnapshot)
  if (totalMili === null || !Number.isInteger(jumlahReturn) || jumlahReturn < 0 || !Number.isInteger(jumlahKiriman) || jumlahKiriman <= 0) {
    return null
  }
  const porsiMili = totalMili * jumlahReturn
  if (!Number.isSafeInteger(porsiMili) || porsiMili % jumlahKiriman !== 0) return null
  return porsiMili / jumlahKiriman / 1000
}

export const PESAN_RETURN_TANPA_PROVENANCE =
  'Kiriman ini tidak menyimpan komposisi produksi atau rincian paket yang dipakai. Catat return barang jadi secara utuh agar stok komponennya tidak salah.'
