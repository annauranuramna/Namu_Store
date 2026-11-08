import { useCallback, useEffect, useRef, useState } from 'react'
import { Boxes, CheckCircle2, CircleAlert, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, galatHapus, numerik, pesanGalat } from '../lib/format'

type Bahan = {
  id: string
  kategori: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
  cara_hitung: string
  produk_per_kemasan: number
  isi_per_kemasan: number
}

type Kategori = { id: string; nama: string }
type Pesan = { nada: 'ok' | 'salah'; teks: string }

const KOSONG = {
  kategori: '',
  nama: '',
  kode: '',
  harga: '',
  kuantitas: '',
  satuan: '',
  cara_hitung: 'piece',
  produk_per_kemasan: '',
  isi_per_kemasan: '',
}

// Pilihan paling atas di dropdown kategori: bukan nama kategori sungguhan, cuma pemicu form tambah.
const TAMBAH = '+tambah'

export default function InputBahanBarang() {
  const [daftar, setDaftar] = useState<Bahan[]>([])
  const [kategori, setKategori] = useState<Kategori[]>([])
  const [form, setForm] = useState(KOSONG)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [bukaTambah, setBukaTambah] = useState(false)
  const [kategoriBaru, setKategoriBaru] = useState('')
  const inputNama = useRef<HTMLInputElement>(null)
  const inputKategori = useRef<HTMLInputElement>(null)
  const inputTakaran = useRef<HTMLInputElement>(null)
  const atasForm = useRef<HTMLDivElement>(null)
  // Angka stok yang ikut terbawa ketika form ubah dibuka. Kotaknya hanya boleh dikirim kalau
  // memang disentuh, supaya mengoreksi nama atau harga tidak menimpa stok yang barusan berubah
  // di catatan produksi atau rejeck.
  const stokMuat = useRef('')

  const muat = useCallback(async () => {
    const [hasilBahan, hasilKategori] = await Promise.all([
      supabase
        .from('bahan')
        .select('id,kategori,nama,kode,harga,kuantitas,satuan,cara_hitung,produk_per_kemasan,isi_per_kemasan')
        .order('dibuat_pada', { ascending: false }),
      supabase.from('kategori_bahan').select('id,nama').order('nama'),
    ])
    setMemuat(false)
    if (hasilBahan.error) {
      setPesan({ nada: 'salah', teks: `Daftar bahan gagal dimuat: ${pesanGalat(hasilBahan.error, 'baca')}` })
      return false
    }
    if (hasilKategori.error) {
      setPesan({ nada: 'salah', teks: `Daftar kategori gagal dimuat: ${pesanGalat(hasilKategori.error, 'baca')}` })
      return false
    }
    setDaftar(
      (hasilBahan.data ?? []).map((b: Record<string, unknown>) => ({
        id: String(b.id),
        kategori: String(b.kategori ?? ''),
        nama: String(b.nama ?? ''),
        kode: String(b.kode ?? ''),
        harga: Number(b.harga ?? 0),
        kuantitas: Number(b.kuantitas ?? 0),
        satuan: String(b.satuan ?? ''),
        cara_hitung: String(b.cara_hitung ?? 'piece'),
        produk_per_kemasan: Number(b.produk_per_kemasan ?? 0),
        isi_per_kemasan: Number(b.isi_per_kemasan ?? 0),
      })),
    )
    setKategori(
      (hasilKategori.data ?? []).map((k: Record<string, unknown>) => ({
        id: String(k.id),
        nama: String(k.nama ?? ''),
      })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  function ganti(nama: keyof typeof KOSONG, nilai: string) {
    setForm((lama) => ({ ...lama, [nama]: nilai }))
  }

  function pilihKategori(nilai: string) {
    if (nilai === TAMBAH) {
      setBukaTambah(true)
      window.setTimeout(() => inputKategori.current?.focus(), 50)
      return
    }
    ganti('kategori', nilai)
  }

  function pilihCara(nilai: string) {
    ganti('cara_hitung', nilai)
    if (nilai === 'kemasan') window.setTimeout(() => inputTakaran.current?.focus(), 50)
  }

  async function simpanKategori() {
    if (sibuk) return
    const namaBaru = kategoriBaru.trim()
    if (!namaBaru) return setPesan({ nada: 'salah', teks: 'Nama kategori belum diisi.' })
    if (kategori.some((k) => k.nama.toLowerCase() === namaBaru.toLowerCase())) {
      return setPesan({ nada: 'salah', teks: `Kategori “${namaBaru}” sudah ada. Pilih dari daftar.` })
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('kategori_bahan').insert({ nama: namaBaru })
    setSibuk(false)
    if (error) {
      if (error.code === '23505') setPesan({ nada: 'salah', teks: `Kategori “${namaBaru}” sudah ada.` })
      else setPesan({ nada: 'salah', teks: `Kategori gagal disimpan: ${pesanGalat(error)}` })
      return
    }
    const terisi = await muat()
    setKategoriBaru('')
    setBukaTambah(false)
    // Kategori baru ditunda masuk ke form selama daftarnya belum terisi: kotak pilihan hanya
    // punya opsi dari daftar, jadi memilih nama yang belum ada di sana cuma menampilkan kosong.
    if (!terisi) return
    ganti('kategori', namaBaru)
    inputNama.current?.focus()
    setPesan({ nada: 'ok', teks: `Kategori “${namaBaru}” dibuat dan langsung terpilih.` })
  }

  function mulaiUbah(b: Bahan) {
    setUbahId(b.id)
    setBukaTambah(false)
    setPesan(null)
    stokMuat.current = angka(b.kuantitas)
    setForm({
      kategori: b.kategori,
      nama: b.nama,
      kode: b.kode,
      harga: angka(b.harga),
      kuantitas: angka(b.kuantitas),
      satuan: b.satuan,
      cara_hitung: b.cara_hitung,
      produk_per_kemasan: b.produk_per_kemasan ? angka(b.produk_per_kemasan) : '',
      isi_per_kemasan: b.isi_per_kemasan ? angka(b.isi_per_kemasan) : '',
    })
    atasForm.current?.scrollIntoView({ block: 'nearest' })
    inputNama.current?.focus()
  }

  function batal() {
    setUbahId(null)
    setBukaTambah(false)
    setKategoriBaru('')
    setForm(KOSONG)
    setPesan(null)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const kategoriPilih = form.kategori.trim()
    const nama = form.nama.trim()
    const kode = form.kode.trim()
    const harga = form.harga.trim() ? numerik(form.harga) : 0
    const kuantitas = form.kuantitas.trim() ? numerik(form.kuantitas) : 0
    const satuan = form.satuan.trim()
    const cara = form.cara_hitung === 'kemasan' ? 'kemasan' : 'piece'
    const perKemasan =
      cara === 'kemasan' ? (form.produk_per_kemasan.trim() ? numerik(form.produk_per_kemasan) : 0) : 0
    // Takaran biji tidak diketik di form ini (diisi lewat menu Data Rejeck Bahan),
    // tapi ikut dikirim supaya mengoreksi nama/harga bahan tidak menghapus takaran yang sudah ada.
    const isiBiji = form.isi_per_kemasan.trim() ? numerik(form.isi_per_kemasan) : 0

    if (!kategoriPilih) return setPesan({ nada: 'salah', teks: 'Kategori belum dipilih.' })
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama barang belum diisi.' })
    if (!kode) return setPesan({ nada: 'salah', teks: 'Kode barang belum diisi.' })
    if (Number.isNaN(harga) || harga < 0) return setPesan({ nada: 'salah', teks: 'Harga harus angka dan tidak minus.' })
    if (Number.isNaN(kuantitas) || kuantitas < 0) {
      return setPesan({ nada: 'salah', teks: 'Kuantitas harus angka dan tidak minus.' })
    }
    if (Number.isNaN(perKemasan) || perKemasan < 0) {
      return setPesan({ nada: 'salah', teks: 'Isian produk per kemasan harus angka dan tidak minus.' })
    }
    if (cara === 'kemasan' && perKemasan === 0) {
      return setPesan({ nada: 'salah', teks: 'Tulis dulu 1 kemasan bahan ini cukup untuk berapa produk, mis. 150.' })
    }

    setSibuk(true)
    setPesan(null)
    const nilai: Record<string, unknown> = {
      kategori: kategoriPilih,
      nama,
      kode,
      harga,
      satuan,
      cara_hitung: cara,
      produk_per_kemasan: perKemasan,
      isi_per_kemasan: isiBiji,
    }
    if (!ubahId || form.kuantitas !== stokMuat.current) nilai.kuantitas = kuantitas
    const { error } = ubahId
      ? await supabase.from('bahan').update(nilai).eq('id', ubahId)
      : await supabase.from('bahan').insert(nilai)
    setSibuk(false)
    if (error) {
      if (error.code === '23505') {
        setPesan({
          nada: 'salah',
          teks: `Kode “${kode}” sudah dipakai bahan lain. Pakai kode lain atau ubah yang lama.`,
        })
      } else setPesan({ nada: 'salah', teks: `Bahan gagal disimpan: ${pesanGalat(error)}` })
      return
    }
    const kabar = ubahId ? `“${nama}” sudah diperbarui.` : `“${nama}” masuk daftar bahan.`
    setUbahId(null)
    setForm(KOSONG)
    inputNama.current?.focus()
    // Baca ulang dulu: kalau gagal, baris yang baru masuk tidak kelihatan di daftar dan klaim
    // "masuk daftar" harus jujur soal itu.
    if (!(await muat())) {
      return setPesan({
        nada: 'salah',
        teks: `${kabar} Daftarnya belum berhasil dimuat ulang — buka menu lain lalu kembali lagi ke Daftar Bahan.`,
      })
    }
    setPesan({ nada: 'ok', teks: kabar })
  }

  async function hapus(b: Bahan) {
    if (sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('bahan').delete().eq('id', b.id)
    setSibuk(false)
    if (error)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Bahan “${b.nama}” masih dipakai di komposisi produksi, catatan produksi, catatan rejeck, atau catatan return, jadi tidak bisa dihapus.`,
          b.nama,
        ),
      })
    if (ubahId === b.id) batal()
    setDaftar((lama) => lama.filter((x) => x.id !== b.id))
    setPesan({ nada: 'ok', teks: `“${b.nama}” dihapus dari daftar.` })
  }

  const belumKategori = kategori.length === 0
  const satuanLabel = form.satuan.trim() || 'kemasan'

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div ref={atasForm} className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {ubahId ? <Pencil size={15} /> : <Plus size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul">{ubahId ? 'Ubah bahan' : 'Tambah bahan'}</h2>
              <p className="bagian-sub">
                {ubahId
                  ? 'Perbaiki isinya lalu tekan Simpan perubahan. Tekan Batal kalau salah pilih.'
                  : 'Pilih kategori, isi nama, kode, harga dan kuantitas, tentukan cara pakainya, lalu tekan Simpan.'}
              </p>
            </div>
          </div>
        </div>

        <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpan}>
          <label className="ruas sm:col-span-4">
            <span className="label">Kategori</span>
            <select
              value={form.kategori === '' ? TAMBAH : form.kategori}
              onChange={(e) => pilihKategori(e.target.value)}
              aria-label="Kategori bahan"
              className="isian"
            >
              <option value={TAMBAH}>+ Tambah kategori</option>
              {kategori.map((k) => (
                <option key={k.id} value={k.nama}>
                  {k.nama}
                </option>
              ))}
            </select>
          </label>

          <label className="ruas sm:col-span-4">
            <span className="label">Nama barang</span>
            <input
              ref={inputNama}
              value={form.nama}
              onChange={(e) => ganti('nama', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. Badan Kaleng Kosong 10 cm"
              aria-label="Nama barang"
              className="isian"
            />
          </label>

          <label className="ruas sm:col-span-4">
            <span className="label">Kode barang</span>
            <input
              value={form.kode}
              onChange={(e) => ganti('kode', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. BHN-KLK-01"
              aria-label="Kode barang"
              className="isian mono"
            />
          </label>

          {bukaTambah && (
            <div className="kaca-dalam flex flex-wrap items-center gap-2.5 p-3 sm:col-span-12">
              <span className="label shrink-0">Nama kategori baru</span>
              <input
                ref={inputKategori}
                value={kategoriBaru}
                onChange={(e) => setKategoriBaru(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void simpanKategori()
                  }
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="Mis. Stiker"
                aria-label="Nama kategori baru"
                className="isian sm:max-w-xs"
              />
              <button type="button" onClick={() => void simpanKategori()} disabled={sibuk} className="tombol tombol-utama">
                <CheckCircle2 size={15} />
                Simpan kategori
              </button>
              <button
                type="button"
                onClick={() => {
                  setBukaTambah(false)
                  setKategoriBaru('')
                }}
                className="tombol tombol-halus"
              >
                <X size={15} />
                Tutup
              </button>
            </div>
          )}

          <label className="ruas sm:col-span-3">
            <span className="label">Harga (Rp)</span>
            <input
              value={form.harga}
              onChange={(e) => ganti('harga', e.target.value)}
              inputMode="decimal"
              placeholder="0"
              aria-label="Harga bahan"
              className="isian angka text-right"
            />
          </label>

          <label className="ruas sm:col-span-3">
            <span className="label">Kuantitas</span>
            <input
              value={form.kuantitas}
              onChange={(e) => ganti('kuantitas', e.target.value)}
              inputMode="decimal"
              placeholder="0"
              aria-label="Kuantitas bahan"
              className="isian angka text-right"
            />
          </label>

          <label className="ruas sm:col-span-2">
            <span className="label">Satuan</span>
            <input
              value={form.satuan}
              onChange={(e) => ganti('satuan', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="lembar"
              aria-label="Satuan bahan"
              className="isian"
            />
          </label>

          <div className="ruas sm:col-span-4">
            <label className="label" htmlFor="cara-pakai-bahan">Cara pakai</label>
            <select
              id="cara-pakai-bahan"
              value={form.cara_hitung}
              onChange={(e) => pilihCara(e.target.value)}
              aria-label="Cara pakai bahan"
              className="isian"
            >
              <option value="piece">Dihitung per produk</option>
              <option value="kemasan">Dihitung per kemasan</option>
            </select>
            {form.cara_hitung === 'piece' && (
              <p className="bantuan">
                Dipakai per produk, mis. triplek, stiker atau baud. Angka kebutuhannya ditulis di menu Produksi saat
                menyusun template, bukan di sini.
              </p>
            )}
          </div>

          {form.cara_hitung === 'kemasan' ? (
            <>
              <div className="ruas sm:col-span-3">
                <label className="label" htmlFor="produk-per-kemasan">1 {satuanLabel} untuk berapa produk</label>
                <input
                  id="produk-per-kemasan"
                  ref={inputTakaran}
                  value={form.produk_per_kemasan}
                  onChange={(e) => ganti('produk_per_kemasan', e.target.value)}
                  inputMode="decimal"
                  placeholder="Mis. 150"
                  aria-label="Produk per kemasan"
                  className="isian angka text-right"
                />
                <p className="bantuan">
                  Dipakai sedikit-sedikit, misalnya lem atau resin. Isi jumlah produk yang bisa dibuat dari satu {satuanLabel}.
                </p>
              </div>
            </>
          ) : null}

          <div className="flex flex-wrap items-end justify-end gap-2.5 sm:col-start-9 sm:col-span-4">
            {ubahId && (
              <button type="button" onClick={batal} className="tombol tombol-batal">
                <X size={15} />
                Batal
              </button>
            )}
            <button type="submit" className="tombol tombol-utama" disabled={sibuk || belumKategori}>
              {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              {sibuk ? 'Menyimpan…' : ubahId ? 'Simpan perubahan' : 'Simpan'}
            </button>
          </div>
        </form>

        <p className="bantuan">
          {belumKategori
            ? 'Belum ada kategori. Pilih “+ Tambah kategori” di atas untuk membuat yang pertama.'
            : 'Kategori dipilih dari daftar. Butuh kategori baru? Pilih “+ Tambah kategori” di urutan paling atas.'}
        </p>

        {pesan && (
          <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
            {pesan.nada === 'ok' ? (
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            ) : (
              <CircleAlert size={15} className="mt-0.5 shrink-0" />
            )}
            {pesan.teks}
          </p>
        )}
      </section>

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Boxes size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Daftar bahan</h2>
              <p className="bagian-sub">Yang terakhir disimpan ada paling atas. Tekan pensil untuk memperbaiki barisnya.</p>
            </div>
          </div>
          <span className="chip chip-kaca">{daftar.length} bahan</span>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat daftar bahan…</p>
          </div>
        ) : daftar.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Boxes size={20} />
            </span>
            <p className="kosong-judul">Belum ada bahan</p>
            <p className="kosong-teks">Isi form di atas lalu tekan Simpan. Daftar ini akan terisi satu per satu.</p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th className="w-40">Kategori</th>
                  <th className="w-36">Kode</th>
                  <th>Nama Barang</th>
                  <th className="w-32 text-right">Harga (Rp)</th>
                  <th className="w-28 text-right">Kuantitas</th>
                  <th className="w-24">Satuan</th>
                  <th className="w-48">Cara pakai</th>
                  <th className="w-32 text-right">Isi per satuan</th>
                  <th className="w-12 text-right">Ubah</th>
                  <th className="w-12 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {daftar.map((b, i) => (
                  <tr key={b.id} className={b.id === ubahId ? 'baris-ubah' : undefined}>
                    <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                    <td>{b.kategori}</td>
                    <td className="kode-sel mono">{b.kode}</td>
                    <td>
                      <p className="font-semibold leading-snug">{b.nama}</p>
                    </td>
                    <td className="angka text-right">{angka(b.harga)}</td>
                    <td className="angka text-right font-semibold">{angka(b.kuantitas)}</td>
                    <td className="text-[0.78rem]">{b.satuan || '—'}</td>
                    <td className="text-[0.78rem]">
                      {b.cara_hitung === 'kemasan'
                        ? `1 ${b.satuan || 'kemasan'} untuk ${angka(b.produk_per_kemasan)} produk`
                        : 'Dihitung per produk'}
                    </td>
                    <td className="angka text-right text-[0.78rem]">
                      {b.isi_per_kemasan > 0 ? `${angka(b.isi_per_kemasan)} biji` : '—'}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => mulaiUbah(b)}
                        disabled={sibuk}
                        title="Ubah bahan ini"
                        aria-label={`Ubah ${b.nama}`}
                        className="tautan-ikon"
                      >
                        <Pencil size={14} />
                      </button>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => void hapus(b)}
                        disabled={sibuk}
                        title="Hapus bahan"
                        aria-label={`Hapus ${b.nama}`}
                        className="tautan-ikon tautan-bahaya"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
