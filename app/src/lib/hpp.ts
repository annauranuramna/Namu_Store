// Hitungan HPP dan bekal dipakai di dua tempat: Rekap kirim dan Laporan Keuangan. Angkanya harus
// sama persis, jadi rumusnya ditulis sekali di sini dan mengikuti Produksi/Template Paket.

export const bulatUang = (n: number) => Math.round(n * 100) / 100

export type BahanHitung = {
  harga: number
  cara_hitung: string
  produk_per_kemasan: number
}

export type IsiHitung = { bahan_id: string; jumlah: number; per_kemasan?: number }

// Biaya satu bahan untuk satu barang, sama seperti biayaDari() di Produksi: bahan berkemasan
// dinilai dari pecahan aslinya, bukan dari jumlah yang sudah dibulatkan. Ukuran potongan
// template menang atas ukuran utama; kosong berarti ikut ukuran utama.
function biayaBahan(b: BahanHitung | undefined, jumlah: number, per: number = 0) {
  if (!b) return 0
  if (b.cara_hitung === 'kemasan') {
    const takaran = per > 0 ? per : b.produk_per_kemasan
    return takaran > 0 ? bulatUang(b.harga / takaran) : 0
  }
  return jumlah > 0 ? bulatUang(jumlah * b.harga) : 0
}

/** HPP 1 barang untuk satu template, dijumlahkan dari komposisinya. */
export function hppSatuBarang(isi: IsiHitung[], petaBahan: Map<string, BahanHitung>) {
  let total = 0
  for (const m of isi) total += biayaBahan(petaBahan.get(m.bahan_id), m.jumlah, m.per_kemasan ?? 0)
  return bulatUang(total)
}

export type BagianHitung = { packing_id: string; jumlah: number }

/** Biaya bekal untuk satu paket, dinilai dari harga bahan packing yang sekarang. */
export function biayaSatuPaket(bagian: BagianHitung[], hargaPacking: Map<string, number>) {
  let total = 0
  for (const b of bagian) total += bulatUang(b.jumlah * (hargaPacking.get(b.packing_id) ?? 0))
  return bulatUang(total)
}
