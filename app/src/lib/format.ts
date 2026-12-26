export const angka = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(n ?? 0))

// Pembulatan 3 desimal yang sama dipakai di seluruh perhitungan stok/HPP, supaya angka di
// layar dan yang dikirim ke database tidak bergeser karena floating point.
export function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

// Tanggal disimpan sebagai '2026-11-06'. Yang dibaca operator harus '06/11/2026': hari dulu,
// sama seperti kotak tanggal bawaan. Ditulis manual, bukan Intl, supaya urutannya tidak ikut
// region komputer yang dipakai.
export function tanggalTampil(iso: string) {
  const [tahun, bulan, hari] = String(iso ?? '').slice(0, 10).split('-')
  if (!tahun || !bulan || !hari) return String(iso ?? '')
  return `${hari}/${bulan}/${tahun}`
}

// Rupiah diketik dengan titik ribuan ("3.000"), kuantitas boleh desimal ("12,5" atau "12.5").
// Satu titik diikuti tiga angka hanya dibaca ribuan kalau bentuknya memang kelompok ribuan
// Indonesia ("1.250", "12.345"); angka seperti "0.125" tetap dibaca desimal, bukan 125.
export function numerik(teks: string) {
  const mentah = String(teks ?? '').trim().replace(/\s/g, '')
  if (!mentah) return Number.NaN
  if (mentah.includes(',')) {
    const [depan, ...belakang] = mentah.split(',')
    if (belakang.length !== 1 || belakang[0].includes('.')) return Number.NaN
    const n = Number(`${depan.replace(/\./g, '')}.${belakang[0]}`)
    return Number.isFinite(n) ? n : Number.NaN
  }
  const ribuan = /^[-+]?[1-9]\d{0,2}(\.\d{3})+$/.test(mentah)
  const n = Number(ribuan ? mentah.replace(/\./g, '') : mentah)
  return Number.isFinite(n) ? n : Number.NaN
}

// Teks angka untuk isi kotak form: tanpa pemisah ribuan, desimal memakai koma. Dengan begitu
// angka yang diketik atau disunting tidak pernah tertukar dengan pemisah ribuan.
export function teksAngka(n: number | string | null | undefined) {
  const x = Number(n ?? 0)
  return Number.isFinite(x) ? String(bulat(x)).replace('.', ',') : ''
}

// Kotak angka hanya menerima digit dan satu pemisah desimal (koma atau titik), paling banyak
// tiga angka di belakangnya — sama dengan batas tampilan. Titik desimal disimpan sebagai koma
// supaya "0.125" dan "1.125" tidak pernah dibaca sebagai ribuan. Huruf langsung dibuang saat
// diketik, jadi salah ketik terlihat saat itu juga, bukan baru ketahuan setelah menekan Simpan.
export function angkaSaja(teks: string) {
  const bersih = String(teks ?? '').replace(/[^\d.,]/g, '')
  const koma = bersih.indexOf(',')
  if (koma >= 0) {
    const depan = bersih.slice(0, koma).replace(/\./g, '')
    const belakang = bersih.slice(koma + 1).replace(/[.,]/g, '').slice(0, 3)
    return `${depan},${belakang}`
  }
  // Beberapa titik dengan kelompok tiga angka adalah ribuan yang ditempel (mis. 1.250.000).
  if (/^[1-9]\d{0,2}(?:\.\d{3}){2,}$/.test(bersih)) return bersih.replace(/\./g, '')
  const titik = bersih.indexOf('.')
  if (titik < 0) return bersih
  const depan = bersih.slice(0, titik)
  const belakang = bersih.slice(titik + 1).replace(/[.,]/g, '').slice(0, 3)
  return `${depan},${belakang}`
}

// Database menolak menghapus data yang masih dipakai (kode 23503), tapi kalimatnya bahasa
// Inggris dan menyebut nama tabel. Operator cukup tahu datanya masih terpakai di mana.
export function galatHapus(
  galat: { message: string; code?: string } | null,
  masihDipakai: string,
  nama: string,
): string {
  if (galat?.code === '23503') return masihDipakai
  return `“${nama}” gagal dihapus: ${pesanGalat(galat)}`
}

// Aturan tabel (nama dobel, angka minus, kolom wajib kosong) selalu menolak dengan bahasa
// Inggris yang menyebut nama kolom — tidak ada gunanya dibaca di lapangan. Kalimat jaringan
// ("connection to server failed") dan hak akses juga begitu. Fungsi database sendiri sudah
// menulis kalimat Indonesia, jadi yang diterjemahkan hanya yang masih berbahasa teknis;
// selain itu dipakai apa adanya supaya mode demo dan toko asli tetap menampilkan kalimat
// yang sama.
const POLA_TEKNIS =
  /violates|unique constraint|foreign key|null value|invalid input syntax|permission denied|does not exist|insufficient privilege|check constraint|\brelation\b|\bconstraint\b|\bcolumn\b|\btable\b|\brow\b|\bfetch\b|\bnetwork\b|\btimeout\b|\bconnection\b|could not|unable to|not found|not valid|\bexpired\b|unauthorized|\brequest\b|\bresponse\b|econnrefused|etimedout|enotfound|hang up|postgrest|supabase|schema cache/i

const ALASAN_POSTGRES: Record<string, string> = {
  '23502': 'Ada isian wajib yang belum diisi.',
  '23503': 'Data ini masih terkait catatan lain, jadi belum bisa disimpan.',
  '23505': 'Nama atau kode ini sudah dipakai data lain. Jangan dobel.',
  '23514': 'Angka yang ditulis ditolak aturan penyimpanan (harus lebih dari nol).',
  '22P02': 'Ada isian yang bukan angka atau bukan tanggal.',
  '42501': 'Akun ini tidak punya hak menyimpan perubahan itu.',
  '42846': 'Isian yang ditulis tidak cocok dengan bentuk data yang tersimpan.',
}

// Galat jaringan bukan salah operator dan bukan penolakan aturan: datanya sama sekali belum
// sampai ke penyimpanan, jadi kalimatnya harus menyebut koneksi, bukan "data ditolak".
const POLA_JARINGAN = /\bfetch\b|\bnetwork\b|\btimeout\b|\bconnection\b|econnrefused|etimedout|enotfound|hang up|\bsocket\b/i

// Layar masuk dan daftar bicara ke server autentikasi, bukan ke tabel: galat jaringan di sana
// tidak boleh terbaca sebagai "Penyimpanan menolak datamu".
export const gagalTersambung = (teks: string) => POLA_JARINGAN.test(String(teks ?? ''))

// Galat baca hampir selalu soal hak akses atau tabel yang belum ada, bukan salah ketik.
const ALASAN_BACA: Record<string, string> = {
  '42501': 'Akun ini tidak punya hak membaca datanya.',
  '42P01': 'Daftar datanya belum ada di penyimpanan. Aplikasi perlu diperbarui.',
}

export function pesanGalat(
  galat: { message?: string | null; code?: string | null } | null | undefined,
  cara: 'tulis' | 'baca' = 'tulis',
): string {
  const teks = String(galat?.message ?? '').trim()
  if (!teks) {
    return cara === 'baca'
      ? 'Datanya tidak bisa dibaca dari penyimpanan.'
      : 'Penyimpanan tidak memberi keterangan apa pun.'
  }
  if (!POLA_TEKNIS.test(teks)) return teks
  // Keterangan asli tetap tertulis di log supaya yang memeriksa masih bisa menelusuri kolomnya.
  console.warn('[galat penyimpanan]', galat?.code ?? '-', teks)
  if (POLA_JARINGAN.test(teks)) return 'Tidak bisa menghubungi penyimpanan. Periksa koneksi lalu coba lagi.'
  const alasan = (cara === 'baca' ? ALASAN_BACA : ALASAN_POSTGRES)[String(galat?.code ?? '')]
  return alasan ?? (cara === 'baca' ? 'Datanya tidak bisa dibaca dari penyimpanan.' : 'Data ditolak aturan penyimpanan.')
}
