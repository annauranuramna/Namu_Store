export type GalatBaca = { message: string; code?: string }
export type HasilHalaman<T> = { data: T[] | null; error: GalatBaca | null }

export const UKURAN_HALAMAN = 1000

/**
 * Membaca seluruh baris dari Supabase per halaman. Server membatasi jumlah baris per respons,
 * jadi pembacaan berhenti saat halaman kosong, bukan saat panjangnya kurang dari ukuran
 * halaman, karena batas server bisa lebih kecil dari permintaan.
 *
 * Kueri pemanggil wajib punya urutan yang stabil (minimal ditambah id) supaya halaman
 * berikutnya tidak mengulang atau melewatkan baris.
 */
export async function bacaSemua<T = Record<string, unknown>>(
  ambil: (dari: number, sampai: number) => PromiseLike<HasilHalaman<T>>,
): Promise<{ data: T[]; error: GalatBaca | null }> {
  const data: T[] = []
  for (;;) {
    const hasil = await ambil(data.length, data.length + UKURAN_HALAMAN - 1)
    if (hasil.error) return { data: [], error: hasil.error }
    if (!hasil.data || hasil.data.length === 0) return { data, error: null }
    data.push(...hasil.data)
  }
}
