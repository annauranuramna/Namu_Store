type CatatanUntukFilter = {
  tanggal: string
  bahan_nama: string
}

export function filterRejeckHistory<T extends CatatanUntukFilter>(
  daftar: readonly T[],
  dari: string,
  sampai: string,
  kata: string,
) {
  if (!dari || !sampai || dari > sampai) return []
  const cari = kata.trim().toLowerCase()
  return daftar.filter(
    (r) =>
      r.tanggal >= dari &&
      r.tanggal <= sampai &&
      (!cari || r.bahan_nama.toLowerCase().includes(cari)),
  )
}
