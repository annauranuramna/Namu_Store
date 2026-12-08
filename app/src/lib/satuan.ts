// Satuan standar toko. Dipakai supaya satuan tidak beda-beda penulisannya.
// Di kotak pilihan satuan, ketik 2 huruf untuk melompat ke satuan yang cocok.
export const SATUAN_STANDAR = [
  'Lembar',
  'Roll',
  'PCS',
  'Buah',
  'Biji',
  'Set',
  'Kg',
  'Gram',
  'Liter',
  'Ml',
  'Meter',
  'Batang',
] as const

/** Samakan penulisan satuan lama dengan daftar standar; satuan lain dibiarkan apa adanya. */
export function samakanSatuan(nilai: string): string {
  const bersih = nilai.trim()
  if (!bersih) return ''
  return SATUAN_STANDAR.find((s) => s.toLowerCase() === bersih.toLowerCase()) ?? bersih
}
