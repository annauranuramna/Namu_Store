// Semua tombol ubah dan hapus data yang sudah ada hanya boleh dijalankan akun master (admin).
// Staff mengirim permintaan izin lewat PanelIzin: master menyetujui atau menolak, dan persetujuan
// menjalankan perubahan yang sama seperti tombol master. Menambah catatan baru tetap boleh bagi
// staff. Aturan ini mencakup data induk, catatan harian, template paket, dan data karyawan.
import { supabase } from './supabase'

export type Peran = 'admin' | 'staff'

export const PESAN_IZIN_MASTER =
  'Mengubah atau menghapus data tabel hanya bisa dilakukan akun master. Minta izin akun master dulu.'

export function izinMaster(peran: Peran | undefined | null) {
  return peran === 'admin'
}

/** Tabel yang perubahannya bisa diminta lewat izin master. */
export type TabelIzin =
  | 'bahan'
  | 'packing'
  | 'template'
  | 'kategori_bahan'
  | 'kategori_packing'
  | 'lapisan_bahan'
  | 'lapisan_packing'
  | 'template_packing'
  | 'pengiriman'
  | 'return_barang'
  | 'return_packing'
  | 'rejeck_bahan'
  | 'rejeck_stok'
  | 'karyawan'
  | 'karyawan_borongan_harga'
  | 'borongan_kelompok'
  | 'borongan_kelompok_mingguan'

export type AksiIzin = 'ubah' | 'hapus'

/** Nama tabel untuk kalimat di layar, bukan nama tabel database. */
export const LABEL_TABEL: Record<TabelIzin, string> = {
  bahan: 'bahan',
  packing: 'bahan packing',
  template: 'template',
  kategori_bahan: 'kategori bahan',
  kategori_packing: 'kategori packing',
  lapisan_bahan: 'harga lapisan bahan',
  lapisan_packing: 'harga lapisan bahan packing',
  template_packing: 'template paket',
  pengiriman: 'catatan kirim',
  return_barang: 'catatan return',
  return_packing: 'return kemasan',
  rejeck_bahan: 'catatan rejeck bahan',
  rejeck_stok: 'catatan rejeck barang',
  karyawan: 'data karyawan',
  karyawan_borongan_harga: 'harga borongan',
  borongan_kelompok: 'kelompok borongan',
  borongan_kelompok_mingguan: 'borongan mingguan',
}

/** Satu permintaan yang sedang diajukan staff dan menunggu keputusan master. */
export type MintaIzin = {
  tabel: TabelIzin
  barisId: string
  aksi: AksiIzin
  /** Nilai baru yang diusulkan. Kosong untuk aksi hapus. */
  usulan?: Record<string, unknown>
  /** Kalimat pendek tentang baris yang disentuh, dibaca master sebelum memutuskan. */
  ringkas: string
  judul: string
}

/** Satu baris permintaan izin dari tabel permintaan_izin_tabel (migrasi 0046). */
export type PermintaanIzin = {
  id: string
  tabel: TabelIzin
  baris_id: string
  aksi: AksiIzin
  ringkas: string
  alasan: string
  status: 'menunggu' | 'disetujui' | 'ditolak'
  catatan_keputusan: string
  dibuat_pada: string
}

export const TABEL_IZIN = Object.keys(LABEL_TABEL) as TabelIzin[]

/** Kirim permintaan izin. Penolakan (alasan kosong, baris sudah berubah) datang sebagai error. */
export async function kirimIzin(minta: MintaIzin, alasan: string) {
  return supabase.rpc('minta_izin_tabel', {
    p_tabel: minta.tabel,
    p_baris_id: minta.barisId,
    p_aksi: minta.aksi,
    p_usulan: minta.usulan ?? {},
    p_ringkas: minta.ringkas,
    p_alasan: alasan.trim(),
  })
}
