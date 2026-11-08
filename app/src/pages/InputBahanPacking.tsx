import { useCallback, useEffect, useRef, useState } from 'react'
import { Boxes, CheckCircle2, CircleAlert, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, galatHapus, numerik, pesanGalat } from '../lib/format'

type Packing = {
  id: string
  kategori: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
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
}

// Pilihan paling atas di dropdown kategori: bukan nama kategori sungguhan, cuma pemicu form tambah.
const TAMBAH = '+tambah'

export default function InputBahanPacking() {
  const [daftar, setDaftar] = useState<Packing[]>([])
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
  const atasForm = useRef<HTMLDivElement>(null)
  // Stok yang ikut terbawa ketika form ubah dibuka; hanya dikirim kalau kotaknya memang
  // disentuh, supaya mencatat packing keluar tidak hilang karena orang mengoreksi harga.
  const stokMuat = useRef('')

  const muat = useCallback(async () => {
    const [hasilPacking, hasilKategori] = await Promise.all([
      supabase.from('packing').select('id,kategori,nama,kode,harga,kuantitas,satuan').order('dibuat_pada', { ascending: false }),
      supabase.from('kategori_packing').select('id,nama').order('nama'),
    ])
    setMemuat(false)
    if (hasilPacking.error) {
      setPesan({ nada: 'salah', teks: `Daftar bahan packing gagal dimuat: ${pesanGalat(hasilPacking.error, 'baca')}` })
      return false
    }
    if (hasilKategori.error) {
      setPesan({ nada: 'salah', teks: `Daftar kategori gagal dimuat: ${pesanGalat(hasilKategori.error, 'baca')}` })
      return false
    }
    setDaftar(
      (hasilPacking.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        kategori: String(p.kategori ?? ''),
        nama: String(p.nama ?? ''),
        kode: String(p.kode ?? ''),
        harga: Number(p.harga ?? 0),
        kuantitas: Number(p.kuantitas ?? 0),
        satuan: String(p.satuan ?? ''),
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

  async function simpanKategori() {
    if (sibuk) return
    const namaBaru = kategoriBaru.trim()
    if (!namaBaru) return setPesan({ nada: 'salah', teks: 'Nama kategori belum diisi.' })
    if (kategori.some((k) => k.nama.toLowerCase() === namaBaru.toLowerCase())) {
      return setPesan({ nada: 'salah', teks: `Kategori “${namaBaru}” sudah ada. Pilih dari daftar.` })
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('kategori_packing').insert({ nama: namaBaru })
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

  function mulaiUbah(p: Packing) {
    setUbahId(p.id)
    setBukaTambah(false)
    setPesan(null)
    stokMuat.current = angka(p.kuantitas)
    setForm({
      kategori: p.kategori,
      nama: p.nama,
      kode: p.kode,
      harga: angka(p.harga),
      kuantitas: angka(p.kuantitas),
      satuan: p.satuan,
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

    if (!kategoriPilih) return setPesan({ nada: 'salah', teks: 'Kategori belum dipilih.' })
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama barang belum diisi.' })
    if (!kode) return setPesan({ nada: 'salah', teks: 'Kode barang belum diisi.' })
    if (Number.isNaN(harga) || harga < 0) return setPesan({ nada: 'salah', teks: 'Harga harus angka dan tidak minus.' })
    if (Number.isNaN(kuantitas) || kuantitas < 0) {
      return setPesan({ nada: 'salah', teks: 'Kuantitas harus angka dan tidak minus.' })
    }

    setSibuk(true)
    setPesan(null)
    const nilai: Record<string, unknown> = { kategori: kategoriPilih, nama, kode, harga, satuan }
    if (!ubahId || form.kuantitas !== stokMuat.current) nilai.kuantitas = kuantitas
    const { error } = ubahId
      ? await supabase.from('packing').update(nilai).eq('id', ubahId)
      : await supabase.from('packing').insert(nilai)
    setSibuk(false)
    if (error) {
      if (error.code === '23505') {
        setPesan({
          nada: 'salah',
          teks: `Kode “${kode}” sudah dipakai bahan packing lain. Pakai kode lain atau ubah yang lama.`,
        })
      } else setPesan({ nada: 'salah', teks: `Bahan packing gagal disimpan: ${pesanGalat(error)}` })
      return
    }
    const kabar = ubahId ? `“${nama}” sudah diperbarui.` : `“${nama}” masuk daftar bahan packing.`
    setUbahId(null)
    setForm(KOSONG)
    inputNama.current?.focus()
    // Baca ulang dulu: kalau gagal, baris yang baru masuk tidak kelihatan di daftar dan klaim
    // "masuk daftar" harus jujur soal itu.
    if (!(await muat())) {
      return setPesan({
        nada: 'salah',
        teks: `${kabar} Daftarnya belum berhasil dimuat ulang — buka menu lain lalu kembali lagi ke daftar bahan packing.`,
      })
    }
    setPesan({ nada: 'ok', teks: kabar })
  }

  async function hapus(p: Packing) {
    if (sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('packing').delete().eq('id', p.id)
    setSibuk(false)
    if (error)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Bahan packing “${p.nama}” masih dipakai di format paket, jadi tidak bisa dihapus.`,
          p.nama,
        ),
      })
    if (ubahId === p.id) batal()
    setDaftar((lama) => lama.filter((x) => x.id !== p.id))
    setPesan({ nada: 'ok', teks: `“${p.nama}” dihapus dari daftar.` })
  }

  const belumKategori = kategori.length === 0

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div ref={atasForm} className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {ubahId ? <Pencil size={15} /> : <Plus size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul">{ubahId ? 'Ubah bahan packing' : 'Tambah bahan packing'}</h2>
              <p className="bagian-sub">
                {ubahId
                  ? 'Perbaiki isinya lalu tekan Simpan perubahan. Tekan Batal kalau salah pilih.'
                  : 'Isi bekal kirim: dus, lakban, bubble, label. Cara pengisiannya sama seperti bahan barang.'}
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
              aria-label="Kategori bahan packing"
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
              placeholder="Mis. Lakban Cokelat 2 inch"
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
              placeholder="Mis. PKG-LKB-01"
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
                placeholder="Mis. Pelindung"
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
              aria-label="Harga bahan packing"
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
              aria-label="Kuantitas bahan packing"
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
              placeholder="roll"
              aria-label="Satuan bahan packing"
              className="isian"
            />
          </label>

          <div className="flex flex-wrap items-end justify-end gap-2.5 sm:col-span-4">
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
            : 'Kategori packing dipisah dari kategori bahan barang, jadi dus atau lakban tidak mungkin nyasar ke komposisi produksi.'}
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
              <h2 className="bagian-judul">Daftar bahan packing</h2>
              <p className="bagian-sub">Yang terakhir disimpan ada paling atas. Tekan pensil untuk memperbaiki barisnya.</p>
            </div>
          </div>
          <span className="chip chip-kaca">{daftar.length} bahan packing</span>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat daftar bahan packing…</p>
          </div>
        ) : daftar.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Boxes size={20} />
            </span>
            <p className="kosong-judul">Belum ada bahan packing</p>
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
                  <th className="w-12 text-right">Ubah</th>
                  <th className="w-12 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {daftar.map((p, i) => (
                  <tr key={p.id} className={p.id === ubahId ? 'baris-ubah' : undefined}>
                    <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                    <td>{p.kategori}</td>
                    <td className="kode-sel mono">{p.kode}</td>
                    <td>
                      <p className="font-semibold leading-snug">{p.nama}</p>
                    </td>
                    <td className="angka text-right">{angka(p.harga)}</td>
                    <td className="angka text-right font-semibold">{angka(p.kuantitas)}</td>
                    <td className="text-[0.78rem]">{p.satuan || '—'}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => mulaiUbah(p)}
                        disabled={sibuk}
                        title="Ubah bahan packing ini"
                        aria-label={`Ubah ${p.nama}`}
                        className="tautan-ikon"
                      >
                        <Pencil size={14} />
                      </button>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => void hapus(p)}
                        disabled={sibuk}
                        title="Hapus bahan packing"
                        aria-label={`Hapus ${p.nama}`}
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
