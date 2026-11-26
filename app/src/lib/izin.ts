// Semua isi tabel hanya boleh diubah atau dihapus oleh akun master (admin). Staff tetap boleh
// menambah catatan baru, tetapi baris yang sudah ada tidak bisa disentuh tanpa akun master.
export type Peran = 'admin' | 'staff'

export const PESAN_IZIN_MASTER =
  'Mengubah atau menghapus data tabel hanya bisa dilakukan akun master. Minta izin akun master dulu.'

export function izinMaster(peran: Peran | undefined | null) {
  return peran === 'admin'
}
