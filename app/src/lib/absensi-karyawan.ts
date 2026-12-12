import type { Karyawan } from './biaya-operasional'

export function cariKaryawanMasuk(
  karyawan: readonly Karyawan[],
  pencarian: string,
  idSudahMasuk: readonly string[],
) {
  const kata = pencarian.trim().toLocaleLowerCase('id-ID')
  if (kata.length < 2) return []
  const sudahMasuk = new Set(idSudahMasuk)
  return karyawan.filter(
    (item) =>
      (item.jenis === 'bulanan' || item.jenis === 'campuran') &&
      !sudahMasuk.has(item.id) &&
      item.nama.toLocaleLowerCase('id-ID').includes(kata),
  )
}

export function karyawanBelumMasuk(karyawan: readonly Karyawan[], idSudahMasuk: readonly string[]) {
  const sudahMasuk = new Set(idSudahMasuk)
  return karyawan.filter((item) => (item.jenis === 'bulanan' || item.jenis === 'campuran') && !sudahMasuk.has(item.id))
}
