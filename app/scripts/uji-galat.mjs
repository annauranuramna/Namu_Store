// Uji penerjemah pesan galat (src/lib/format.ts) di dalam proses, tanpa jendela.
// Cabang terjemah cuma kelihatan di toko asli (Supabase membalas bahasa Inggris), sedangkan
// mode demo selalu berbahasa Indonesia. Smoke headless tidak bisa menyentuh cabang itu, jadi
// daftar kasus di bawah yang menjaganya: kalimat Inggris berubah jadi kalimat Indonesia, dan
// kalimat Indonesia tidak boleh berubah satu huruf pun karena smoke memegang teks itu.
import process from 'node:process'
import { galatHapus, gagalTersambung, pesanGalat } from '../src/lib/format.ts'

let lulus = 0
let gagal = 0

function cek(nama, dapat, harus) {
  if (dapat === harus) {
    lulus += 1
    return
  }
  gagal += 1
  console.log(`GAGAL  ${nama}\n       dapat: ${dapat}\n       harus: ${harus}`)
}

// Yang mungkin muncul dari layar saat operator menyimpan data.
cek(
  'nama dobel',
  pesanGalat({ code: '23505', message: 'duplicate key value violates unique constraint "template_nama_unik"' }),
  'Nama atau kode ini sudah dipakai data lain — jangan dobel.',
)
cek(
  'bahan masih dipakai template',
  pesanGalat({
    code: '23503',
    message: 'update or delete on table "bahan" violates foreign key constraint "template_bahan_bahan_id_fkey"',
  }),
  'Data ini masih terkait catatan lain, jadi belum bisa disimpan.',
)
cek(
  'angka minus',
  pesanGalat({
    code: '23514',
    message: 'new row for relation "template_bahan" violates check constraint "template_bahan_jumlah_positif"',
  }),
  'Angka yang ditulis ditolak aturan penyimpanan (harus lebih dari nol).',
)
cek(
  'kolom wajib kosong',
  pesanGalat({ code: '23502', message: 'null value in column "nama" of relation "bahan" violates not-null constraint' }),
  'Ada isian wajib yang belum diisi.',
)
cek(
  'angka koma ditolak',
  pesanGalat({ code: '22P02', message: 'invalid input syntax for type integer: "2,5"' }),
  'Ada isian yang bukan angka atau bukan tanggal.',
)
cek(
  'hak akun kurang',
  pesanGalat({ code: '42501', message: 'new row violates row-level security policy for table "bahan"' }),
  'Akun ini tidak punya hak menyimpan perubahan itu.',
)
cek(
  'kode asing tetap diterjemah',
  pesanGalat({ code: '99999', message: 'relation "bahan" does not exist' }),
  'Data ditolak aturan penyimpanan.',
)
cek('tanpa keterangan', pesanGalat({ code: null, message: '' }), 'Penyimpanan tidak memberi keterangan apa pun.')
cek('galat kosong', pesanGalat(null), 'Penyimpanan tidak memberi keterangan apa pun.')

// Layar masuk dan daftar memakai pengecekan yang sama: "Invalid login credentials" sudah punya
// kalimat sendiri, tapi koneksi putus harus dikenali sebagai koneksi putus.
cek('kenali jaringan putus', gagalTersambung('Failed to fetch'), true)
cek('salah sandi bukan jaringan', gagalTersambung('Invalid login credentials'), false)
cek('kalimat Indonesia bukan jaringan', gagalTersambung('Kode pemilik salah.'), false)

// Galat jaringan ikut diterjemah: kalimat seperti "fetch failed" bukan salah ketik operator,
// dan kalau dibiarkan operator membaca istilah teknis yang tidak bisa dia perbaiki.
cek(
  'jaringan putus saat menyimpan',
  pesanGalat({ code: null, message: 'Failed to fetch' }),
  'Tidak bisa menghubungi penyimpanan — periksa koneksi lalu coba lagi.',
)
cek(
  'server tidak merespons',
  pesanGalat({ code: 'ETIMEDOUT', message: 'connection to server failed' }),
  'Tidak bisa menghubungi penyimpanan — periksa koneksi lalu coba lagi.',
)

// Jalur baca memakai kalimat sendiri: "tidak punya hak menyimpan" salah arah kalau yang gagal
// justru memuat daftar.
cek(
  'baca ditolak hak akses',
  pesanGalat({ code: '42501', message: 'permission denied for table return_barang' }, 'baca'),
  'Akun ini tidak punya hak membaca datanya.',
)
cek(
  'baca tabel belum ada',
  pesanGalat({ code: '42P01', message: 'relation "template_packing" does not exist' }, 'baca'),
  'Daftar datanya belum ada di penyimpanan — aplikasi perlu diperbarui.',
)
cek(
  'baca kode asing',
  pesanGalat({ code: '08006', message: 'connection to server failed' }, 'baca'),
  'Tidak bisa menghubungi penyimpanan — periksa koneksi lalu coba lagi.',
)
cek(
  'baca tanpa keterangan',
  pesanGalat({ code: null, message: '' }, 'baca'),
  'Datanya tidak bisa dibaca dari penyimpanan.',
)

// Kalimat Indonesia dari fungsi database dan dari mode demo harus lewat utuh: kalau helper ini
// menukarnya, seluruh smoke yang memegang teks itu salah dan operator kehilangan keterangan
// bahan mana yang kurang.
const indonesia = [
  { code: '23514', message: 'Jumlah pemakaian harus lebih dari nol.' },
  { code: 'P0001', message: 'Bahan belum cukup — Lem Fox: perlu 3, sisa 1, kurang 2' },
  { code: '23505', message: 'Bahan itu sudah ada di template ini.' },
  { code: null, message: 'Tulis dulu daftar barang yang dikirim.' },
]
for (const g of indonesia) cek(`lolos utuh: ${g.message}`, pesanGalat(g), g.message)

// Tidak boleh ada satu pun hasil yang masih menyisakan istilah Postgres.
const semua = [...indonesia.map((g) => pesanGalat(g)), 'Nama atau kode ini sudah dipakai data lain — jangan dobel.']
cek(
  'tidak ada istilah teknis',
  semua.filter((t) => /violates|constraint|relation|column|null value|invalid input/i.test(t)).length,
  0,
)
cek(
  'hapus yang masih terpakai',
  galatHapus({ code: '23503', message: 'violates foreign key constraint' }, 'Bahan ini masih dipakai 3 template.', 'Lem Fox'),
  'Bahan ini masih dipakai 3 template.',
)
cek(
  'hapus galat lain ikut diterjemah',
  galatHapus({ code: '23505', message: 'duplicate key value violates unique constraint "bahan_kode_key"' }, '-', 'Lem Fox'),
  '“Lem Fox” gagal dihapus: Nama atau kode ini sudah dipakai data lain — jangan dobel.',
)

console.log(`${lulus + gagal} uji, ${lulus} lulus, ${gagal} gagal`)
if (gagal) process.exit(1)
