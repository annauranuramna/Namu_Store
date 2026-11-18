import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  Loader2,
  PackagePlus,
  Pencil,
  Plus,
  ShoppingBag,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, numerik, pesanGalat, tanggalTampil } from '../lib/format'

type Barang = {
  id: string
  nama: string
  catatan: string
  harga_jual: number
}

type Stok = { stok: number; masuk: number; dikirim: number }

type Masuk = {
  id: string
  tanggal: string
  template_id: string
  template_nama: string
  jumlah: number
  hpp_buah: number
  hpp_total: number
  catatan: string
}

type Pesan = { nada: 'ok' | 'salah'; teks: string }

const KOSONG_BARANG = { nama: '', harga_jual: '', catatan: '' }

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function kosongMasuk() {
  return { template_id: '', jumlah: '', harga: '', tanggal: hariIni(), catatan: '' }
}

// Margin dibaca per barang, misalnya "33,3%". Bukan persentase dari total modal.
function persen(untung: number, jual: number) {
  return `${((untung / jual) * 100).toFixed(1).replace('.', ',')}%`
}

export default function InputBarangJadi() {
  const [daftar, setDaftar] = useState<Barang[]>([])
  const [stok, setStok] = useState<Map<string, Stok>>(new Map())
  const [masuk, setMasuk] = useState<Masuk[]>([])
  const [formBarang, setFormBarang] = useState(KOSONG_BARANG)
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [formMasuk, setFormMasuk] = useState(kosongMasuk)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibukBarang, setSibukBarang] = useState(false)
  const [sibukMasuk, setSibukMasuk] = useState(false)
  const inputNama = useRef<HTMLInputElement>(null)

  const muat = useCallback(async () => {
    // Respons Supabase dibatasi server. Teruskan sampai halaman kosong, bukan
    // sampai panjangnya < 500, karena batas server bisa lebih kecil dari permintaan.
    type HasilBaca = { data: Record<string, unknown>[] | null; error: { message: string } | null }
    const bacaSemua = async (halaman: (dari: number) => PromiseLike<HasilBaca>): Promise<HasilBaca> => {
      const data: Record<string, unknown>[] = []
      for (;;) {
        const hasil = await halaman(data.length)
        if (hasil.error) return { data: null, error: hasil.error }
        if (!hasil.data?.length) return { data, error: null }
        data.push(...hasil.data)
      }
    }
    const [hTpl, hStok, hMasuk] = await Promise.all([
      bacaSemua((dari) => supabase.from('template').select('id,nama,catatan,harga_jual,jenis,dibeli')
        .eq('dibeli', true).eq('jenis', 'jadi')
        .order('nama', { ascending: true }).order('id', { ascending: true }).range(dari, dari + 499)),
      bacaSemua((dari) => supabase.from('v_barang_jadi').select('template_id,stok,masuk,dikirim')
        .eq('jenis', 'jadi').order('template_id', { ascending: true }).range(dari, dari + 499)),
      bacaSemua((dari) => supabase.from('produksi')
        .select('id,tanggal,template_id,template_nama,jumlah,hpp_buah,hpp_total,catatan,sumber')
        .eq('sumber', 'beli')
        .order('tanggal', { ascending: false })
        .order('dibuat_pada', { ascending: false })
        .order('id', { ascending: false }).range(dari, dari + 499)),
    ])
    setMemuat(false)
    if (hTpl.error) {
      setPesan({ nada: 'salah', teks: `Daftar barang jadi gagal dimuat: ${pesanGalat(hTpl.error, 'baca')}` })
      return false
    }
    if (hStok.error) {
      setPesan({ nada: 'salah', teks: `Stok barang gagal dimuat: ${pesanGalat(hStok.error, 'baca')}` })
      return false
    }
    if (hMasuk.error) {
      setPesan({ nada: 'salah', teks: `Riwayat harga beli gagal dimuat: ${pesanGalat(hMasuk.error, 'baca')}` })
      return false
    }
    setDaftar(
      (hTpl.data ?? [])
        .map((t: Record<string, unknown>) => ({
          id: String(t.id),
          nama: String(t.nama ?? ''),
          catatan: String(t.catatan ?? ''),
          harga_jual: Number(t.harga_jual ?? 0),
          jenis: String(t.jenis ?? ''),
          dibeli: t.dibeli === true,
        }))
        .filter((t) => t.dibeli && t.jenis === 'jadi')
        .map(({ id, nama, catatan, harga_jual }) => ({ id, nama, catatan, harga_jual })),
    )
    setStok(
      new Map(
        (hStok.data ?? []).map((s: Record<string, unknown>) => [
          String(s.template_id),
          {
            stok: Number(s.stok ?? 0),
            masuk: Number(s.masuk ?? 0),
            dikirim: Number(s.dikirim ?? 0),
          },
        ]),
      ),
    )
    // Tabel produksi menyimpan dua sumber: hasil buatan sendiri dan barang jadi yang dibeli.
    // Halaman ini hanya membaca yang dibeli.
    setMasuk(
      (hMasuk.data ?? [])
        .filter((p: Record<string, unknown>) => String(p.sumber ?? 'buat') === 'beli')
        .map((p: Record<string, unknown>) => ({
          id: String(p.id),
          tanggal: String(p.tanggal ?? ''),
          template_id: String(p.template_id ?? ''),
          template_nama: String(p.template_nama ?? ''),
          jumlah: Number(p.jumlah ?? 0),
          hpp_buah: Number(p.hpp_buah ?? 0),
          hpp_total: Number(p.hpp_total ?? 0),
          catatan: String(p.catatan ?? ''),
        })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  // Harga beli terakhir per barang, untuk kolom modal dan ringkasan.
  const beliTerakhir = useMemo(() => {
    const peta = new Map<string, { harga: number; tanggal: string }>()
    for (const m of masuk) {
      if (!peta.has(m.template_id)) peta.set(m.template_id, { harga: m.hpp_buah, tanggal: m.tanggal })
    }
    return peta
  }, [masuk])

  // Estimasi modal memakai pembelian terakhir, bukan HPP rata-rata untuk pengiriman.
  // Nilai dihitung dari stok yang masih ada; harga kosong bukan berarti rugi.
  const ringkas = useMemo(() => {
    let stokTotal = 0
    let modalTotal = 0
    let jualTotal = 0
    let tanpaJual = 0
    let tanpaModal = 0
    for (const b of daftar) {
      const s = stok.get(b.id)?.stok ?? 0
      const beli = beliTerakhir.get(b.id)
      stokTotal += s
      if (beli) modalTotal += beli.harga * s
      else if (s > 0) tanpaModal += 1
      if (b.harga_jual > 0) jualTotal += b.harga_jual * s
      else if (s > 0) tanpaJual += 1
    }
    return {
      stokTotal,
      modalTotal,
      jualTotal,
      tanpaJual,
      tanpaModal,
      untungTotal: tanpaJual || tanpaModal ? null : jualTotal - modalTotal,
    }
  }, [daftar, stok, beliTerakhir])


  function gantiBarang(nama: keyof typeof KOSONG_BARANG, nilai: string) {
    setFormBarang((lama) => ({ ...lama, [nama]: nilai }))
  }

  function mulaiUbah(b: Barang) {
    setUbahId(b.id)
    setFormBarang({
      nama: b.nama,
      harga_jual: b.harga_jual > 0 ? angka(b.harga_jual) : '',
      catatan: b.catatan,
    })
    setPesan(null)
    inputNama.current?.focus()
  }

  function batalUbah() {
    setUbahId(null)
    setFormBarang(KOSONG_BARANG)
    setPesan(null)
  }

  async function simpanBarang(e: React.FormEvent) {
    e.preventDefault()
    if (sibukBarang) return
    const nama = formBarang.nama.trim()
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama barangnya belum diisi.' })
    if (daftar.some((b) => b.id !== ubahId && b.nama.trim().toLowerCase() === nama.toLowerCase())) {
      return setPesan({ nada: 'salah', teks: `Barang “${nama}” sudah ada di daftar.` })
    }
    const jual = formBarang.harga_jual.trim() ? numerik(formBarang.harga_jual) : 0
    if (Number.isNaN(jual) || jual < 0) {
      return setPesan({ nada: 'salah', teks: 'Harga jual harus angka dan tidak minus.' })
    }

    setSibukBarang(true)
    setPesan(null)
    const nilai = {
      nama,
      catatan: formBarang.catatan.trim(),
      jenis: 'jadi',
      dibeli: true,
      harga_jual: jual,
    }
    const { data, error } = ubahId
      ? await supabase.from('template').update(nilai).eq('id', ubahId)
      : await supabase.from('template').insert(nilai).select('id').single()
    setSibukBarang(false)
    if (error) {
      return setPesan({ nada: 'salah', teks: `Barang gagal disimpan: ${pesanGalat(error)}` })
    }

    const idBaru = ubahId ?? (data as { id?: string } | null)?.id ?? ''
    setFormBarang(KOSONG_BARANG)
    setUbahId(null)
    if (!(await muat())) return
    // Barang baru langsung dipilih di form barang masuk supaya tinggal isi jumlahnya.
    if (!ubahId && idBaru) setFormMasuk((lama) => ({ ...lama, template_id: idBaru }))
    setPesan({
      nada: 'ok',
      teks: ubahId
        ? `“${nama}” diperbarui.`
        : `“${nama}” masuk daftar. Sekarang catat barang datangnya supaya stoknya bertambah.`,
    })
  }

  function gantiMasuk(nama: keyof ReturnType<typeof kosongMasuk>, nilai: string) {
    setFormMasuk((lama) => ({ ...lama, [nama]: nilai }))
  }

  async function simpanMasuk(e: React.FormEvent) {
    e.preventDefault()
    if (sibukMasuk) return
    const barang = daftar.find((b) => b.id === formMasuk.template_id)
    if (!barang) return setPesan({ nada: 'salah', teks: 'Pilih dulu barang jadi yang datang.' })
    const jumlah = formMasuk.jumlah.trim() ? numerik(formMasuk.jumlah) : Number.NaN
    const harga = formMasuk.harga.trim() ? numerik(formMasuk.harga) : 0
    if (!(jumlah > 0)) return setPesan({ nada: 'salah', teks: 'Jumlah yang datang harus lebih dari nol.' })
    if (Number.isNaN(harga) || harga < 0) {
      return setPesan({ nada: 'salah', teks: 'Harga beli harus angka dan tidak minus.' })
    }
    if (!formMasuk.tanggal) return setPesan({ nada: 'salah', teks: 'Tanggal datangnya belum diisi.' })

    setSibukMasuk(true)
    setPesan(null)
    const { data, error } = await supabase.rpc('catat_barang_masuk', {
      p_template_id: barang.id,
      p_jumlah: jumlah,
      p_harga: harga,
      p_tanggal: formMasuk.tanggal,
      p_catatan: formMasuk.catatan.trim(),
    })
    setSibukMasuk(false)
    if (error) {
      return setPesan({ nada: 'salah', teks: `Barang masuk gagal dicatat: ${pesanGalat(error)}` })
    }

    const hasil = (data ?? {}) as Record<string, unknown>
    const tambah = Number(hasil.jumlah ?? jumlah)
    const stokLama = stok.get(barang.id)?.stok ?? 0
    setFormMasuk((lama) => ({ ...lama, jumlah: '', catatan: '' }))
    if (!(await muat())) return
    setPesan({
      nada: 'ok',
      teks:
        `${barang.nama}: +${angka(tambah)} masuk, stok jadi ${angka(stokLama + tambah)}. ` +
        `Harga beli Rp ${angka(harga)} per barang tersimpan sebagai HPP barang itu.`,
    })
  }

  return (
    <div className="input-barang-jadi flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {ubahId ? <Pencil size={15} /> : <ShoppingBag size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul">{ubahId ? 'Ubah barang jadi' : 'Barang jadi yang dibeli'}</h2>
              <p className="bagian-sub">
                Daftarkan barang dari produsen lain. Catat kedatangannya di bawah untuk menambah stok.
                Modal memakai harga beli terakhir.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{daftar.length} barang</span>
        </div>

        <form className="grid items-end gap-3.5 sm:grid-cols-12" onSubmit={simpanBarang}>
          <label className="ruas sm:col-span-5">
            <span className="label">Nama barang</span>
            <input
              ref={inputNama}
              value={formBarang.nama}
              onChange={(e) => gantiBarang('nama', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. Seragam sekolah lengan pendek"
              aria-label="Nama barang jadi yang dibeli"
              className="isian"
            />
          </label>
          <label className="ruas sm:col-span-3">
            <span className="label">Harga jual per barang (Rp)</span>
            <input
              value={formBarang.harga_jual}
              onChange={(e) => gantiBarang('harga_jual', e.target.value)}
              inputMode="decimal"
              placeholder="Boleh kosong"
              aria-label="Harga jual per barang"
              className="isian angka text-right"
            />
          </label>
          <label className="ruas sm:col-span-4">
            <span className="label">Catatan (boleh kosong)</span>
            <input
              value={formBarang.catatan}
              onChange={(e) => gantiBarang('catatan', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Mis. ukuran S–XL, warna putih"
              aria-label="Catatan barang"
              className="isian"
            />
          </label>
          <div className="flex flex-wrap items-center justify-end gap-2.5 sm:col-span-12">
            {ubahId && (
              <button type="button" onClick={batalUbah} disabled={sibukBarang} className="tombol tombol-halus">
                <X size={15} />
                Batal
              </button>
            )}
            <button type="submit" disabled={sibukBarang} className="tombol tombol-utama">
              {sibukBarang ? <Loader2 size={16} className="animate-spin" /> : ubahId ? <CheckCircle2 size={16} /> : <Plus size={16} />}
              {sibukBarang ? 'Menyimpan…' : ubahId ? 'Simpan perubahan' : 'Tambah barang'}
            </button>
          </div>
        </form>

        {memuat ? (
          <p className="bantuan">Memuat daftar barang jadi…</p>
        ) : daftar.length === 0 ? (
          <p className="bantuan">Belum ada barang jadi yang dibeli. Isi nama barangnya di atas untuk mulai.</p>
        ) : (
          <>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="kaca-dalam px-3.5 py-3">
                <p className="label">Modal stok</p>
                <p className="angka mt-1 text-lg font-semibold">Rp {angka(ringkas.modalTotal)}</p>
                <p className="bantuan mt-0.5">
                  {ringkas.tanpaModal > 0
                    ? `${ringkas.tanpaModal} barang berstok belum punya harga beli`
                    : 'stok × harga beli terakhir'}
                </p>
              </div>
              <div className="kaca-dalam px-3.5 py-3">
                <p className="label">Nilai jual stok</p>
                <p className="angka mt-1 text-lg font-semibold">Rp {angka(ringkas.jualTotal)}</p>
                <p className="bantuan mt-0.5">
                  {ringkas.tanpaJual > 0
                    ? `${ringkas.tanpaJual} barang belum diisi harga jual`
                    : 'stok × harga jual'}
                </p>
              </div>
              <div className="kaca-dalam px-3.5 py-3">
                <p className="label">Perkiraan untung</p>
                <p
                  className={`angka mt-1 text-lg font-semibold ${
                    ringkas.untungTotal === null ? 'text-[var(--tinta-lembut)]' : ringkas.untungTotal < 0 ? 'text-[var(--color-keluar)]' : 'text-[var(--color-masuk)]'
                  }`}
                >
                  {ringkas.untungTotal === null ? 'Belum lengkap' : `Rp ${angka(ringkas.untungTotal)}`}
                </p>
                <p className="bantuan mt-0.5">
                  {ringkas.untungTotal === null ? 'Lengkapi harga barang yang masih berstok' : 'Selisih jual dan modal, belum biaya lain'}
                </p>
              </div>
            </div>

            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-10">No.</th>
                    <th className="min-w-44">Barang</th>
                    <th className="w-36 text-right">Modal per barang</th>
                    <th className="w-28 text-right">Harga jual</th>
                    <th className="w-32 text-right">Untung per barang</th>
                    <th className="w-20 text-right">Stok</th>
                    <th className="w-44 text-right">Nilai modal / jual</th>
                    <th className="w-24 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {daftar.map((b, i) => {
                    const s = stok.get(b.id)
                    const beli = beliTerakhir.get(b.id)
                    const modal = beli?.harga ?? 0
                    const stokBarang = s?.stok ?? 0
                    const untung = b.harga_jual > 0 && beli ? b.harga_jual - modal : null
                    return (
                      <tr key={b.id} className={ubahId === b.id ? 'baris-ubah' : undefined}>
                        <td className="angka text-[0.75rem] text-[var(--tinta-samar)]">{i + 1}</td>
                        <td className="font-semibold leading-snug">
                          {b.nama}
                          {b.catatan && (
                            <span className="block text-[0.75rem] font-normal text-[var(--tinta-samar)]">
                              {b.catatan}
                            </span>
                          )}
                        </td>
                        <td className="angka whitespace-nowrap text-right">
                          {beli ? (
                            <>
                              <p>Rp {angka(modal)}</p>
                              <p className="text-[0.75rem] font-normal text-[var(--tinta-samar)]">
                                beli {tanggalTampil(beli?.tanggal ?? '')}
                              </p>
                            </>
                          ) : (
                            <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum ada</span>
                          )}
                        </td>
                        <td className="angka whitespace-nowrap text-right">
                          {b.harga_jual > 0 ? (
                            `Rp ${angka(b.harga_jual)}`
                          ) : (
                            <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum diisi</span>
                          )}
                        </td>
                        <td className={`angka whitespace-nowrap text-right ${untung !== null && untung < 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                          {untung !== null ? (
                            <>
                              <p>{untung < 0 ? `-Rp ${angka(Math.abs(untung))}` : `Rp ${angka(untung)}`}</p>
                              <p
                                className={`text-[0.75rem] font-normal ${
                                  untung < 0 ? 'text-[var(--color-keluar)]' : 'text-[var(--tinta-samar)]'
                                }`}
                              >
                                margin {persen(untung, b.harga_jual)}
                              </p>
                            </>
                          ) : (
                            <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum dihitung</span>
                          )}
                        </td>
                        <td
                          className={`angka whitespace-nowrap text-right font-semibold ${
                            stokBarang <= 0 ? 'text-[var(--color-keluar)]' : ''
                          }`}
                        >
                          {angka(stokBarang)}
                        </td>
                        <td className="angka whitespace-nowrap text-right">
                          <p>{beli || stokBarang === 0 ? `Rp ${angka(modal * stokBarang)}` : 'belum ada'}</p>
                          <p className="text-[0.75rem] font-normal text-[var(--tinta-samar)]">
                            jual {b.harga_jual > 0 || stokBarang === 0 ? `Rp ${angka(b.harga_jual * stokBarang)}` : 'belum diisi'}
                          </p>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => mulaiUbah(b)}
                            className="tombol tombol-halus"
                            aria-label={`Ubah ${b.nama}`}
                          >
                            <Pencil size={14} />
                            Ubah
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5}>Total stok{ringkas.tanpaModal || ringkas.tanpaJual ? ' (harga belum lengkap)' : ''}</td>
                    <td className="angka text-right">{angka(ringkas.stokTotal)}</td>
                    <td className="angka whitespace-nowrap text-right">
                      <p>Rp {angka(ringkas.modalTotal)}</p>
                      <p className="text-[0.75rem] font-normal text-[var(--tinta-samar)]">jual Rp {angka(ringkas.jualTotal)}</p>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackagePlus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Barang datang</h2>
              <p className="bagian-sub">
                Catat jumlah barang datang dan harga beli satuannya. Riwayat ini menjadi dasar modal barang.
                HPP pengiriman mengikuti rata-rata yang dihitung aplikasi.
              </p>
            </div>
            <span className="chip chip-kaca">{masuk.length} catatan</span>
          </div>
        </div>

        {daftar.length === 0 ? (
          <p className="bantuan">Tambah dulu barang jadi di form atas, baru barang datangnya bisa dicatat.</p>
        ) : (
          <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpanMasuk}>
            <label className="ruas sm:col-span-6">
              <span className="label">Barang</span>
              <select
                value={formMasuk.template_id}
                onChange={(e) => gantiMasuk('template_id', e.target.value)}
                aria-label="Barang jadi yang datang"
                className="isian"
              >
                <option value="">Pilih barang…</option>
                {daftar.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nama}
                  </option>
                ))}
              </select>
            </label>
            <div className="ruas sm:col-span-3">
              <span className="label">Stok sekarang</span>
              <p className="isian-tetap angka text-right" aria-live="polite">
                {angka(stok.get(formMasuk.template_id)?.stok ?? 0)}
              </p>
            </div>
            <div className="ruas sm:col-span-3">
              <span className="label">Modal terakhir</span>
              <p className="isian-tetap angka text-right">
                {(() => {
                  const beli = beliTerakhir.get(formMasuk.template_id)
                  return beli ? `Rp ${angka(beli.harga)}` : 'belum ada'
                })()}
              </p>
            </div>
            <label className="ruas sm:col-span-4">
              <span className="label">Tanggal datang</span>
              <input
                type="date"
                value={formMasuk.tanggal}
                onChange={(e) => gantiMasuk('tanggal', e.target.value)}
                aria-label="Tanggal barang datang"
                className="isian"
              />
            </label>
            <label className="ruas sm:col-span-4">
              <span className="label">Jumlah datang</span>
              <input
                value={formMasuk.jumlah}
                onChange={(e) => gantiMasuk('jumlah', e.target.value)}
                inputMode="numeric"
                placeholder="Mis. 24"
                aria-label="Jumlah barang datang"
                className="isian angka text-right"
              />
            </label>
            <label className="ruas sm:col-span-4">
              <span className="label">Harga beli per barang (Rp)</span>
              <input
                value={formMasuk.harga}
                onChange={(e) => gantiMasuk('harga', e.target.value)}
                inputMode="decimal"
                placeholder="0"
                aria-label="Harga beli per barang"
                className="isian angka text-right"
              />
            </label>
            <label className="ruas sm:col-span-12">
              <span className="label">Catatan (boleh kosong)</span>
              <input
                value={formMasuk.catatan}
                onChange={(e) => gantiMasuk('catatan', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Mis. pesanan 12 November, ongkir ditanggung penjual"
                aria-label="Catatan barang datang"
                className="isian"
              />
            </label>
            <div className="flex justify-end sm:col-span-12">
              <button type="submit" disabled={sibukMasuk} className="tombol tombol-utama">
                {sibukMasuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {sibukMasuk ? 'Menyimpan…' : 'Catat barang masuk'}
              </button>
            </div>
          </form>
        )}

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

        {masuk.length > 0 && (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th className="w-32">Tanggal</th>
                  <th>Barang</th>
                  <th className="w-24 text-right">Jumlah</th>
                  <th className="w-36 text-right">Harga beli</th>
                  <th className="w-36 text-right">Total</th>
                  <th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {masuk.map((m, i) => (
                  <tr key={m.id}>
                    <td className="angka text-[0.75rem] text-[var(--tinta-samar)]">{i + 1}</td>
                    <td className="whitespace-nowrap">{tanggalTampil(m.tanggal)}</td>
                    <td className="font-semibold leading-snug">{m.template_nama}</td>
                    <td className="angka text-right">{angka(m.jumlah)}</td>
                    <td className="angka text-right">Rp {angka(m.hpp_buah)}</td>
                    <td className="angka text-right">Rp {angka(m.hpp_total)}</td>
                    <td className="text-[var(--tinta-samar)]">{m.catatan || 'Tanpa catatan'}</td>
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
