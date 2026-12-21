// Data induk (bahan, bahan packing, template, dan template paket) hanya boleh diubah atau dihapus
// akun master (admin). Untuk koreksi, staff mengirim permintaan izin: master menyetujui atau
// menolak, dan persetujuan menjalankan perubahan yang sama seperti tombol master (migrasi 0046).
// Catatan harian (kirim, return, rejeck) tidak lewat jalur ini: pemilik catatannya mengoreksi
// sendiri, dan master bisa mengoreksi semua (migrasi 0049).
import { supabase } from './supabase'

export type Peran = 'admin' | 'staff'

export const PESAN_IZIN_MASTER =
  'Mengubah atau menghapus data tabel hanya bisa dilakukan akun master. Minta izin akun master dulu.'

export function izinMaster(peran: Peran | undefined | null) {
  return peran === 'admin'
}

/** Tabel yang perubahannya bisa diminta lewat izin master. */
export type TabelIzin = 'bahan' | 'packing' | 'template' | 'kategori_bahan' | 'kategori_packing'

export type AksiIzin = 'ubah' | 'hapus'

/** Nama tabel untuk kalimat di layar, bukan nama tabel database. */
export const LABEL_TABEL: Record<TabelIzin, string> = {
  bahan: 'bahan',
  packing: 'bahan packing',
  template: 'template',
  kategori_bahan: 'kategori bahan',
  kategori_packing: 'kategori packing',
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
