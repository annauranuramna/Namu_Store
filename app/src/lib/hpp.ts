// Hitungan HPP dan bekal dipakai di dua tempat: Rekap kirim dan Laporan Omset. Angkanya harus
// sama persis, jadi rumusnya ditulis sekali di sini dan mengikuti Produksi/Format Paket.

export const bulatUang = (n: number) => Math.round(n * 100) / 100

export type BahanHitung = {
  harga: number
  cara_hitung: string
  produk_per_kemasan: number
}

export type IsiHitung = { bahan_id: string; jumlah: number }

// Biaya satu bahan untuk satu barang, sama seperti biayaDari() di Produksi: bahan berkemasan
// dinilai dari pecahan aslinya, bukan dari jumlah yang sudah dibulatkan.
function biayaBahan(b: BahanHitung | undefined, jumlah: number) {
  if (!b) return 0
  if (b.cara_hitung === 'kemasan') {
    return b.produk_per_kemasan > 0 ? bulatUang(b.harga / b.produk_per_kemasan) : 0
  }
  return jumlah > 0 ? bulatUang(jumlah * b.harga) : 0
}

/** HPP 1 barang untuk satu template, dijumlahkan dari komposisinya. */
export function hppSatuBarang(isi: IsiHitung[], petaBahan: Map<string, BahanHitung>) {
  let total = 0
  for (const m of isi) total += biayaBahan(petaBahan.get(m.bahan_id), m.jumlah)
  return bulatUang(total)
}

export type BagianHitung = { packing_id: string; jumlah: number }

/** Biaya bekal untuk satu paket, dinilai dari harga bahan packing yang sekarang. */
export function biayaSatuPaket(bagian: BagianHitung[], hargaPacking: Map<string, number>) {
  let total = 0
  for (const b of bagian) total += bulatUang(b.jumlah * (hargaPacking.get(b.packing_id) ?? 0))
  return bulatUang(total)
}
