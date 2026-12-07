import { numerik } from './format'

export type Tindakan = 'stok' | 'buang' | 'perbaiki'

export type Balikan = Partial<Record<Tindakan, string>>

export type RincianNode = {
  jalur: string
  induk: string | null
  tingkat: number
  proses: number
  jenis: string
  stok_id: string
  nama: string
  satuan: string
  jumlah_per_barang: number
  harga: number
  masuk: number
  daun: boolean
}

export type Rencana = {
  bahan_id: string
  jalur?: string
  daun?: boolean
  jenis?: string
  proses?: number
  stok_id?: string
  nama: string
  satuan: string
  harga: number
  jumlah: number
  porsi: Record<Tindakan, number>
  teks: Record<Tindakan, string>
  sisa: number
  seimbang: boolean
  urutan: number
}

export function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

export function porsiDari(simpan: Balikan | undefined) {
  const teks: Record<Tindakan, string> = {
    stok: simpan?.stok ?? '0',
    buang: simpan?.buang ?? '0',
    perbaiki: simpan?.perbaiki ?? '0',
  }
  const baca = (t: Tindakan) => {
    const nilai = numerik(teks[t])
    return Number.isFinite(nilai) ? bulat(nilai) : 0
  }
  const porsi: Record<Tindakan, number> = {
    stok: baca('stok'),
    buang: baca('buang'),
    perbaiki: baca('perbaiki'),
  }
  return { teks, porsi }
}

export function pasBaris(daun: boolean, sisa: number) {
  return daun ? sisa === 0 : sisa <= 0
}

// Hitung berapa unit baris akar (Proses 3) yang terbongkar karena bagian di bawahnya ditandai
// Rusak/Buang. Setiap permintaan bagian dibagi hasil rantai resepnya (jumlah_per_barang) dan
// dibulatkan ke atas, lalu diambil nilai terbesar antar bagian yang menunjuk akar yang sama.
export function hitungTerbongkarAkar(items: RincianNode[], balikan: Record<string, Balikan>) {
  const petaItem = new Map(items.map((i) => [i.jalur, i]))
  const terbongkar = new Map<string, number>()
  for (const item of items) {
    if (!item.induk) continue
    const { porsi } = porsiDari(balikan[item.jalur])
    const diminta = porsi.stok + porsi.perbaiki + porsi.buang
    if (!(diminta > 0)) continue
    let faktor = 1
    let naik: RincianNode | undefined = item
    while (naik && naik.induk) {
      faktor *= Number(naik.jumlah_per_barang ?? 1)
      naik = petaItem.get(naik.induk)
    }
    if (!(faktor > 0)) continue
    const akar = String(item.jalur).split('/')[0]
    terbongkar.set(akar, Math.max(terbongkar.get(akar) ?? 0, Math.ceil(diminta / faktor - 1e-9)))
  }
  return terbongkar
}

// Bangun daftar baris komposisi untuk mode cascade dari rincian server. Baik di baris akar
// dihitung dari masuk dikurangi unit yang terbongkar dan yang ditandai Rusak/Buang, jadi
// tidak bisa diketik dan tidak perlu efek tulis state.
export function bangunKomposisiSetengahCascade(items: RincianNode[], balikan: Record<string, Balikan>): Rencana[] {
  const terbongkar = hitungTerbongkarAkar(items, balikan)
  const urut = [...items].sort((a, b) => a.tingkat - b.tingkat || a.jalur.localeCompare(b.jalur))
  const sisaTurun = new Map<string, number>()
  const hasil: Rencana[] = []
  for (const item of urut) {
    const masuk = item.induk
      ? bulat((sisaTurun.get(item.induk) ?? 0) * Number(item.jumlah_per_barang))
      : bulat(Number(item.masuk ?? 0))
    const { teks, porsi } = porsiDari(balikan[item.jalur])
    const daun = Boolean(item.daun)
    if (!item.induk) {
      const bongkar = terbongkar.get(String(item.jalur)) ?? 0
      porsi.stok = Math.max(0, bulat(masuk - bongkar - porsi.perbaiki - porsi.buang))
    }
    const selisih = bulat(porsi.stok + porsi.perbaiki + porsi.buang - masuk)
    sisaTurun.set(item.jalur, Math.max(0, -selisih))
    hasil.push({
      bahan_id: item.jalur,
      jalur: item.jalur,
      daun,
      jenis: item.jenis,
      proses: Number(item.proses),
      stok_id: item.stok_id,
      nama: item.nama,
      satuan: item.satuan || 'satuan',
      harga: Number(item.harga ?? 0),
      jumlah: masuk,
      porsi,
      teks,
      sisa: selisih,
      seimbang: pasBaris(daun, selisih),
      urutan: hasil.length + 1,
    })
  }
  return hasil
}

// Ringkasan "N barang kembali · X utuh · Y dibongkar" mengikuti baris akar (Proses 3)
// yang jumlah utuhnya paling sedikit: satu barang jadi utuh hanya kalau semua komponennya utuh.
export function ringkasanBarangUtuh(komposisi: Rencana[], jumlahReturn: number) {
  const unit = Math.round(jumlahReturn)
  if (!(unit > 0) || komposisi.length === 0) return null
  const akar = komposisi.filter((r) => r.jalur && !String(r.jalur).includes('/') && r.jenis === 'setengah')
  if (akar.length === 0) return null
  const utuh = Math.min(unit, ...akar.map((r) => r.porsi.stok))
  if (!Number.isFinite(utuh)) return null
  return { unit, utuh: Math.max(0, utuh), dibongkar: Math.max(0, unit - Math.max(0, utuh)) }
}
