export type BarisEksporLaporan = {
  label: string
  nama: string
  jenis: string
  jumlah: number
  satuan: string
  nilai: number
}

export type RingkasanLaporan<Jenis extends string = string> = { jenis: Jenis; nilai: number }

export function ringkasMenurutJenis<Jenis extends string>(
  baris: readonly { jenis: Jenis; nilai: number }[],
): RingkasanLaporan<Jenis>[] {
  const total = new Map<Jenis, number>()
  for (const r of baris) total.set(r.jenis, Math.round(((total.get(r.jenis) ?? 0) + r.nilai) * 100) / 100)
  return [...total].map(([jenis, nilai]) => ({ jenis, nilai }))
}

export type BagianRugiReturn = {
  return_id: string
  rejeck_id: string | null
  bahan_id: string
  bahan_nama: string
  bahan_satuan: string
  jumlah: number
  tindakan: string
  rugi: number
}

export function rugiReturnDariBagian(bagian: readonly BagianRugiReturn[], tanggalReturn: ReadonlyMap<string, string>) {
  const rejeckIds = new Set<string>()
  const baris: (BagianRugiReturn & { tanggal: string })[] = []
  for (const b of bagian) {
    if (b.tindakan !== 'buang') continue
    const tanggal = tanggalReturn.get(b.return_id)
    if (!tanggal) continue
    if (b.rejeck_id) rejeckIds.add(b.rejeck_id)
    baris.push({ ...b, tanggal })
  }
  return { baris, rejeckIds }
}

function teksCsv(nilai: string) {
  const aman = /^[=+\-@\t\r]/.test(nilai) ? `'${nilai}` : nilai
  return `"${aman.replaceAll('"', '""')}"`
}

function angkaCsv(nilai: number, pecahan: number) {
  const angka = Number.isFinite(nilai)
    ? nilai.toLocaleString('id-ID', { useGrouping: false, maximumFractionDigits: pecahan })
    : ''
  return `"${angka}"`
}

export function buatCsvExcel(
  baris: readonly BarisEksporLaporan[],
  ringkasan: readonly RingkasanLaporan[],
  periode: string,
) {
  const rincian = baris.map((r) =>
    [
      teksCsv('Rincian'),
      teksCsv(r.label),
      teksCsv(r.nama),
      teksCsv(r.jenis),
      angkaCsv(r.jumlah, 3),
      teksCsv(r.satuan),
      angkaCsv(r.nilai, 2),
    ].join(';'),
  )
  const total = ringkasan.map((r) =>
    [
      teksCsv('Ringkasan jenis'),
      teksCsv(periode),
      teksCsv(''),
      teksCsv(r.jenis),
      teksCsv(''),
      teksCsv(''),
      angkaCsv(r.nilai, 2),
    ].join(';'),
  )
  return `\uFEFF${[
    ['Bagian', 'Periode', 'Nama barang', 'Jenis', 'Jumlah', 'Satuan', 'Nilai (Rp)'].map(teksCsv).join(';'),
    ...rincian,
    ...total,
  ].join('\r\n')}`
}
