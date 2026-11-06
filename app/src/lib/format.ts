export const angka = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(n ?? 0))

// Tanggal disimpan sebagai '2026-11-06'. Yang dibaca operator harus '06/11/2026': hari dulu,
// sama seperti kotak tanggal bawaan. Ditulis manual, bukan Intl, supaya urutannya tidak ikut
// region komputer yang dipakai.
export function tanggalTampil(iso: string) {
  const [tahun, bulan, hari] = String(iso ?? '').slice(0, 10).split('-')
  if (!tahun || !bulan || !hari) return String(iso ?? '')
  return `${hari}/${bulan}/${tahun}`
}

// Rupiah diketik dengan titik ribuan ("3.000"), kuantitas boleh desimal ("12,5" atau "12.5").
export function numerik(teks: string) {
  const mentah = teks.trim().replace(/\s/g, '')
  if (!mentah) return Number.NaN
  const bersih = mentah.includes(',')
    ? mentah.replace(/\./g, '').replace(',', '.')
    : mentah.replace(/\.(?=\d{3}(\D|$))/g, '')
  const n = Number(bersih)
  return Number.isFinite(n) ? n : Number.NaN
}
