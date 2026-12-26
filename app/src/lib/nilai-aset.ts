export type LapisanHarga = { sisa: number; harga: number }
type StokBerharga = { harga: number; kuantitas: number }

/**
 * Nilai aset dihitung dari sisa tiap lapisan harga yang masih aktif dikali harganya.
 * Kalau data lapisan belum tersedia (mis. tabel lapisan belum dipasang), pakai harga
 * stok kali kuantitas sebagai cadangan.
 */
export function nilaiAsetLapisan(
  stok: StokBerharga,
  lapisan: readonly LapisanHarga[] | undefined,
): number {
  let total = 0
  let ada = false
  for (const l of lapisan ?? []) {
    if (!(l.sisa > 0)) continue
    total += l.sisa * l.harga
    ada = true
  }
  return ada ? total : stok.harga * stok.kuantitas
}
