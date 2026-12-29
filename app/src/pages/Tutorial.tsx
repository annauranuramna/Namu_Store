import { ISTILAH, LANGKAH_AWAL, PANDUAN } from '../lib/tutorial'
import type { Tab } from '../lib/tab'
import type { SkenarioDemo } from '../components/PanduanAnimasi'

export default function Tutorial({ onBukaMenu, onMulaiDemo }: { onBukaMenu: (tab: Tab) => void; onMulaiDemo?: (id: SkenarioDemo) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div>
          <h2 className="bagian-judul">Cara memakai aplikasi</h2>
          <p className="bagian-sub">
            Tutorial ini ditulis untuk pengguna baru. Ikuti lima langkah di bawah untuk tahu urutan kerja di toko. Setiap
            poin di bawahnya menjelaskan satu fitur: cara pakai, hasil setelah disimpan, dan catatan penting.
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-[var(--radius-component)] border border-[var(--garis)] p-3">
          <p className="text-sm font-semibold">Mulai dari sini</p>
          <ol className="flex flex-col gap-2.5">
            {LANGKAH_AWAL.map((item) => (
              <li key={item.judul} className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-semibold">{item.judul}</p>
                  <p className="bantuan">{item.teks}</p>
                </div>
                <button
                  type="button"
                  className="tombol tombol-halus min-h-11"
                  onClick={() => onBukaMenu(item.tab)}
                >
                  Buka {item.label}
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-col gap-2 rounded-[var(--radius-component)] border border-[var(--garis)] p-3">
          <p className="text-sm font-semibold">Istilah penting</p>
          <dl className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
            {ISTILAH.map((item) => (
              <div key={item.istilah}>
                <dt className="text-sm font-semibold">{item.istilah}</dt>
                <dd className="bantuan">{item.arti}</dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="bantuan">
          Label di tiap poin menunjukkan kesiapan fitur. Tersedia atau Aktif di aplikasi utama berarti fitur bisa
          langsung dipakai. Tersedia di kode/demo atau Tersedia di kode berarti fitur sudah ada di kode dan demo, tetapi
          belum tentu aktif di database produksi. Sebagian tersedia berarti baru sebagian fiturnya yang siap. Belum
          tersedia berarti fitur belum ada.
        </p>
      </section>

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div>
          <h2 className="bagian-judul">Demo animasi (simulasi)</h2>
          <p className="bagian-sub">
            Aplikasi bergerak sendiri. Kursor pink membuka menu Absensi Karyawan, memilih karyawan dari daftar, mengisi
            form Ubah karyawan atau Absensi harian, lalu seolah-olah menyimpan. Data tidak benar-benar disimpan. Setelah
            selesai, aplikasi kembali ke Tutorial.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            title="Kursor membuka form Ubah karyawan, mencentang Supir/kernet, lalu mencatat absensi harian."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('harian-supir')}
          >
            Demo: supir tipe 1, gaji sama dengan harian + uang makan
          </button>
          <button
            type="button"
            title="Kursor mengisi Gaji supir/kernet per hari 2 kali gaji harian, lalu mencatat absensi harian."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('harian-supir-naik')}
          >
            Demo: supir tipe 2, gaji supir 2 kali harian + uang makan
          </button>
          <button
            type="button"
            title="Kursor mengganti jenis karyawan menjadi Borongan, menambah nama barang dan harga, lalu mencatat absensi."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('harian-borongan')}
          >
            Demo: karyawan harian menjadi borongan
          </button>
          <button
            type="button"
            title="Kursor mencentang Borongan pada hari borongan, memilih barang, lalu mencatat jumlah barang."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('campuran-borongan')}
          >
            Demo: karyawan campuran menjadi borongan individu
          </button>
          <button
            type="button"
            title="Kursor mengisi form bahan: kategori, nama, harga, kuantitas, satuan, cara pakai per kemasan, lalu produk per kemasan."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('bahan-per-kemasan')}
          >
            Demo: menghitung bahan per kemasan
          </button>
          <button
            type="button"
            title="Kursor mengetik dua huruf pada Cari bahan, lalu daftar menyaring."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('cari-bahan')}
          >
            Demo: mencari bahan
          </button>
          <button
            type="button"
            title="Kursor mengklik baris bahan yang punya lebih dari satu harga, lalu melihat lapisan stok."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('riwayat-stok')}
          >
            Demo: melihat riwayat stok bahan
          </button>
          <button
            type="button"
            title="Kursor mengurutkan daftar, lalu menekan ikon pensil dan tempat sampah."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('urut-ubah-hapus')}
          >
            Demo: mengurutkan, mengubah, dan menghapus bahan
          </button>
          <button
            type="button"
            title="Kursor mencentang lokasi penggunaan bahan pada form Tambah bahan."
            className="tombol tombol-utama tombol-bungkus min-h-11 text-left"
            onClick={() => onMulaiDemo?.('penggunaan-bahan')}
          >
            Demo: memakai satu bahan untuk beberapa tempat
          </button>
        </div>
      </section>

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div>
          <h2 className="bagian-judul">Panduan poin 1–{PANDUAN.length}</h2>
          <p className="bagian-sub">
            Pilih satu poin untuk membuka langkahnya. Semua poin mulai tertutup. Tekan judul poin sekali lagi untuk
            menutupnya.
          </p>
        </div>
        <div className="flex flex-col divide-y divide-[var(--garis)]">
          {PANDUAN.map((poin) => {
            const tujuan = poin.tujuan
            return (
              <details key={poin.nomor} className="py-2">
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 py-1 font-semibold">
                  <span>
                    Poin {poin.nomor}. {poin.judul}
                  </span>
                  <span className="chip chip-kaca">{poin.status}</span>
                </summary>
                <div className="mt-2 flex flex-col items-start gap-2">
                  {poin.langkah.length > 0 ? (
                    <>
                      <p className="text-sm font-semibold">Cara pakai</p>
                      <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
                        {poin.langkah.map((langkah) => (
                          <li key={langkah}>{langkah}</li>
                        ))}
                      </ol>
                    </>
                  ) : (
                    <p className="bantuan">Belum ada langkah yang bisa dicoba untuk poin ini.</p>
                  )}
                  {poin.efek.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-semibold">Hasilnya</p>
                      <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
                        {poin.efek.map((efek) => (
                          <li key={efek}>{efek}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {poin.catatan && (
                    <p className="bantuan">
                      <span className="font-semibold">Catatan: </span>
                      {poin.catatan}
                    </p>
                  )}
                  {tujuan && (
                    <button
                      type="button"
                      className="tombol tombol-halus min-h-11"
                      onClick={() => onBukaMenu(tujuan.tab)}
                    >
                      Buka {tujuan.label}
                    </button>
                  )}
                  {poin.demo?.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="tombol tombol-utama tombol-bungkus min-h-11"
                      onClick={() => onMulaiDemo?.(d.id)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </details>
            )
          })}
        </div>
      </section>
    </div>
  )
}
