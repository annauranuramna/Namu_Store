export type LapisanHarga = { sisa: number; harga: number }
export type StokBerharga = { harga: number; kuantitas: number }

/**
 * Nilai aset dihitung dari sisa tiap lapisan harga yang masih aktif dikali harganya.
 * Kalau data lapisan belum tersedia (mis. tabel lapisan belum dipasang), pakai harga
 * stok kali kuantitas sebagai cadangan.
 */
export function nilaiAsetLapisan(stok: StokBerharga, lapisan: readonly LapisanHarga[]): number {
  let total = 0
  let adaLapisanAktif = false
  for (const l of lapisan) {
    if (!(l.sisa > 0)) continue
    total += l.sisa * l.harga
    adaLapisanAktif = true
  }
  return adaLapisanAktif ? total : stok.harga * stok.kuantitas
}
