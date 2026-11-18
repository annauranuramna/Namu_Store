import { useCallback, useState } from 'react'

export type Arah = 1 | -1
export type Urut = { kunci: string; arah: Arah }

/**
 * Pengurutan klik-judul kolom: klik sekali memilih kolom, urut naik, klik lagi di kolom yang
 * sama membalik arah. `awal` dipakai saat tabel muncul dan saat tombol No. ditekan; `arahAwal`
 * dipakai untuk kolom yang sewajarnya tampil paling baru duluan, seperti tanggal.
 */
export function useUrut(awal: string, arahAwal: Arah = 1) {
  const [urut, setUrut] = useState<Urut>({ kunci: awal, arah: arahAwal })

  const klikUrut = useCallback((kunci: string) => {
    setUrut((lama) => (lama.kunci === kunci ? { kunci, arah: (lama.arah * -1) as Arah } : { kunci, arah: 1 }))
  }, [])

  const urutAwal = useCallback(() => {
    setUrut({ kunci: awal, arah: arahAwal })
  }, [awal, arahAwal])

  const ariaUrut = useCallback(
    (kunci: string): 'ascending' | 'descending' | undefined => {
      if (urut.kunci !== kunci) return undefined
      return urut.arah === 1 ? 'ascending' : 'descending'
    },
    [urut],
  )

  return { urut, klikUrut, urutAwal, ariaUrut }
}

type Pengambil<T> = (baris: T) => string | number

/** Satu kolom: pengambil nilainya, plus pengambil seri untuk memutus angka yang sama. */
export type KolomUrut<T> = Record<string, Pengambil<T> | readonly [Pengambil<T>, Pengambil<T>]>

function banding(x: string | number, y: string | number): number {
  if (typeof x === 'number' && typeof y === 'number') return x - y
  return String(x).localeCompare(String(y), 'id')
}

/**
 * Salinan `daftar` yang diurutkan menurut kolom terpilih. Teks dibandingkan abjad Indonesia,
 * angka menurut besarnya; baris yang seri ditentukan oleh pengambil kedua kalau disediakan.
 * Kolom yang tidak dikenal mengembalikan daftar apa adanya.
 */
export function urutkan<T>(daftar: readonly T[], urut: Urut, kolom: KolomUrut<T>): T[] {
  const terpilih = kolom[urut.kunci]
  if (!terpilih) return [...daftar]
  const utama = Array.isArray(terpilih) ? terpilih[0] : terpilih
  const seri = Array.isArray(terpilih) ? terpilih[1] : undefined
  return [...daftar].sort((a, b) => {
    let hasil = banding(utama(a), utama(b))
    if (hasil === 0 && seri) hasil = banding(seri(a), seri(b))
    return hasil * urut.arah
  })
}
