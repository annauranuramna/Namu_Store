import { useCallback, useEffect, useMemo, useState } from 'react'
import { Boxes, CheckCircle2, CircleAlert, Loader2, Package, Pencil, Plus, Trash2, X } from 'lucide-react'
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
type Paket = { id: string; nama: string; muat: number }
type Bagian = { id: string; paket_id: string; packing_id: string; jumlah: number; urutan: number }
type Susun = { packing_id: string; jumlah: number; teks: string }
type Pesan = { nada: 'ok' | 'salah'; teks: string }

const KOSONG = { nama: '', muat: '' }

function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

function uang(n: number) {
  return Math.round(n * 100) / 100
}

/** Bekal satu paket, dinilai dari harga bahan packing yang sekarang. */
function biayaBekal(b: Bagian, peta: Map<string, Packing>) {
  const p = peta.get(b.packing_id)
  return uang(b.jumlah * Number(p?.harga ?? 0))
}

/** `setelahUbah` dipakai halaman Data Pengiriman supaya dropdown format di tab kirim ikut baru. */
export default function FormatPaket({ setelahUbah }: { setelahUbah?: () => void }) {
  const [packing, setPacking] = useState<Packing[]>([])
  const [paket, setPaket] = useState<Paket[]>([])
  const [bagian, setBagian] = useState<Bagian[]>([])
  const [terpakai, setTerpakai] = useState<Record<string, number>>({})
  const [form, setForm] = useState(KOSONG)
  const [kategori, setKategori] = useState('')
  const [centang, setCentang] = useState<Record<string, string>>({})
  const [susun, setSusun] = useState<Susun[]>([])
  const [ubahId, setUbahId] = useState<string | null>(null)
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)

  const muat = useCallback(async () => {
    const [hPacking, hPaket, hBagian, hKirim] = await Promise.all([
      supabase
        .from('packing')
        .select('id,kategori,nama,kode,harga,kuantitas,satuan')
        .order('kategori', { ascending: true })
        .order('nama', { ascending: true }),
      supabase.from('template_packing').select('id,nama,muat').order('nama', { ascending: true }),
      supabase
        .from('template_packing_bagian')
        .select('id,paket_id,packing_id,jumlah,urutan')
        .order('urutan', { ascending: true }),
      supabase.from('pengiriman_barang').select('paket_id'),
    ])
    setMemuat(false)
    const galat = hPacking.error ?? hPaket.error ?? hBagian.error ?? hKirim.error
    if (galat) {
      setPesan({ nada: 'salah', teks: `Daftar format paket gagal dimuat: ${pesanGalat(galat, 'baca')}` })
      return false
    }
    setPacking(
      (hPacking.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        kategori: String(p.kategori ?? ''),
        nama: String(p.nama ?? ''),
        kode: String(p.kode ?? ''),
        harga: Number(p.harga ?? 0),
        kuantitas: Number(p.kuantitas ?? 0),
        satuan: String(p.satuan ?? ''),
      })),
    )
    setPaket(
      (hPaket.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        nama: String(p.nama ?? ''),
        muat: Number(p.muat ?? 0),
      })),
    )
    setBagian(
      (hBagian.data ?? []).map((b: Record<string, unknown>) => ({
        id: String(b.id),
        paket_id: String(b.paket_id ?? ''),
        packing_id: String(b.packing_id ?? ''),
        jumlah: Number(b.jumlah ?? 0),
        urutan: Number(b.urutan ?? 1),
      })),
    )
    const hitung: Record<string, number> = {}
    for (const b of hKirim.data ?? []) {
      const id = String(b.paket_id ?? '')
      if (id) hitung[id] = (hitung[id] ?? 0) + 1
    }
    setTerpakai(hitung)
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const petaPacking = useMemo(() => new Map(packing.map((p) => [p.id, p])), [packing])
  const bagianPaket = useMemo(() => {
    const per = new Map<string, Bagian[]>()
    for (const b of bagian) {
      per.set(b.paket_id, [...(per.get(b.paket_id) ?? []), b])
    }
    return per
  }, [bagian])

  const daftarKategori = useMemo(() => {
    const set = new Set(packing.map((p) => p.kategori).filter(Boolean))
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [packing])

  const sudahSusun = useMemo(() => new Set(susun.map((s) => s.packing_id)), [susun])

  const calonList = useMemo(
    () => (kategori ? packing.filter((p) => p.kategori === kategori && !sudahSusun.has(p.id)) : []),
    [packing, kategori, sudahSusun],
  )

  const biayaPaket = susun.reduce((a, s) => a + uang(s.jumlah * Number(petaPacking.get(s.packing_id)?.harga ?? 0)), 0)

  function ganti(nama: keyof typeof KOSONG, nilai: string) {
    setForm((lama) => ({ ...lama, [nama]: nilai }))
  }

  function centangBekal(id: string, aktif: boolean) {
    setCentang((lama) => {
      const baru = { ...lama }
      if (aktif) baru[id] = baru[id] ?? '1'
      else delete baru[id]
      return baru
    })
  }

  function kunciBekal() {
    const tercentang = Object.keys(centang)
    if (!tercentang.length) return setPesan({ nada: 'salah', teks: 'Centang dulu bahan packing yang dipakai.' })
    const belum = tercentang.filter((id) => {
      // Kotak yang dikosongkan menghasilkan NaN, dan NaN <= 0 itu false — tanpa dicek dulu
      // bekal tanpa angka ikut tersimpan dan database menolaknya dengan pesan Inggris.
      const n = numerik(centang[id])
      return !Number.isFinite(n) || n <= 0
    })
    if (belum.length) {
      return setPesan({
        nada: 'salah',
        teks: `Jumlah ${belum.map((id) => petaPacking.get(id)?.nama ?? id).join(', ')} belum ditulis.`,
      })
    }
    const baru = tercentang
      .filter((id) => !sudahSusun.has(id))
      .map((id) => ({ packing_id: id, jumlah: bulat(numerik(centang[id])), teks: centang[id] }))
    setSusun((lama) => [...lama, ...baru])
    setCentang({})
    setKategori('')
    setPesan({ nada: 'ok', teks: `${baru.length} bekal masuk daftar. Pilih kategori lain kalau masih ada.` })
  }

  // Sama seperti saat mencentang bekal, angka yang diketik ulang ikut dibulatkan: tanpa ini
  // "0,3333333" tersimpan apa adanya dan biaya per paket jadi penuh desimal.
  function ubahSusun(id: string, nilai: string) {
    setSusun((lama) =>
      lama.map((s) => (s.packing_id === id ? { ...s, teks: nilai, jumlah: bulat(numerik(nilai)) || 0 } : s)),
    )
  }

  function keluarBekal(id: string) {
    setSusun((lama) => lama.filter((s) => s.packing_id !== id))
  }

  function resetForm() {
    setForm(KOSONG)
    setKategori('')
    setCentang({})
    setSusun([])
    setUbahId(null)
  }

  function mulaiUbah(p: Paket) {
    setUbahId(p.id)
    setPesan(null)
    setKategori('')
    setCentang({})
    setForm({ nama: p.nama, muat: angka(p.muat) })
    setSusun(
      (bagianPaket.get(p.id) ?? []).map((b) => ({
        packing_id: b.packing_id,
        jumlah: b.jumlah,
        teks: angka(b.jumlah),
      })),
    )
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const nama = form.nama.trim()
    const dayaMuat = Math.round(numerik(form.muat))
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama format paket belum diisi.' })
    if (!Number.isFinite(dayaMuat) || dayaMuat <= 0) {
      return setPesan({ nada: 'salah', teks: 'Tulis dulu 1 paket ini muat berapa barang, misalnya 6.' })
    }
    if (susun.length === 0) {
      return setPesan({ nada: 'salah', teks: 'Belum ada bekal. Centang bahan packing, lalu tekan Pilih Bahan.' })
    }
    const kurang = susun.filter((s) => !Number.isFinite(s.jumlah) || s.jumlah <= 0)
    if (kurang.length) {
      return setPesan({
        nada: 'salah',
        teks: `Jumlah ${kurang.map((s) => petaPacking.get(s.packing_id)?.nama ?? 'bahan terhapus').join(', ')} belum ditulis.`,
      })
    }

    setSibuk(true)
    setPesan(null)
    const nilai = { nama, muat: dayaMuat }
    let id = ubahId ?? ''
    let galat: string | null = null
    let ganda = false

    if (ubahId) {
      const { error } = await supabase.from('template_packing').update(nilai).eq('id', ubahId)
      if (error) galat = pesanGalat(error)
      id = ubahId
    } else {
      const { data, error } = await supabase.from('template_packing').insert(nilai).select('id').single()
      if (error) {
        galat = pesanGalat(error)
        ganda = error.code === '23505'
      } else if (data?.id) id = String(data.id)
    }

    if (!galat && id) {
      const baru = susun.map((s, i) => ({ paket_id: id, packing_id: s.packing_id, jumlah: s.jumlah, urutan: i + 1 }))
      if (ubahId) {
        // Bekal lama dihapus dulu supaya tidak menumpuk dengan yang baru. Karena itu salinannya
        // disimpan: kalau sisipan gagal, format tidak boleh tinggal tanpa bekal sama sekali.
        const lama = (bagianPaket.get(ubahId) ?? []).map((b, i) => ({
          paket_id: id,
          packing_id: b.packing_id,
          jumlah: b.jumlah,
          urutan: i + 1,
        }))
        const { error } = await supabase.from('template_packing_bagian').delete().eq('paket_id', id)
        if (error) galat = pesanGalat(error)
        if (!galat) {
          const { error: masuk } = await supabase.from('template_packing_bagian').insert(baru)
          if (masuk) {
            galat = pesanGalat(masuk)
            const { error: pulih } = await supabase.from('template_packing_bagian').insert(lama)
            galat += pulih
              ? ' Bekal packing lama juga gagal dikembalikan — buka format ini dan tulis bekalnya lagi.'
              : ' Bekal packing lama sudah dikembalikan.'
          }
        }
      } else {
        const { error } = await supabase.from('template_packing_bagian').insert(baru)
        if (error) galat = pesanGalat(error)
      }
    }

    setSibuk(false)
    if (galat) {
      // Saat mengubah format, namanya ditulis lebih dulu dan bekalnya menyusul. Kalau bekalnya
      // ditolak, database sudah terlanjur berubah — daftar harus dibaca ulang sebelum pesan
      // gagal muncul, kalau tidak layar masih menampilkan format lama sambil mengira tidak ada
      // yang tersimpan.
      await muat()
      return setPesan({
        nada: 'salah',
        teks: ganda ? `Format paket “${nama}” sudah ada.` : `Format paket gagal disimpan: ${galat}`,
      })
    }

    // muat() sudah menampilkan galatnya sendiri; pesan "tersimpan" tidak boleh menimpanya,
    // kalau tidak layar bisa terlihat sukses padahal daftarnya tidak terisi ulang.
    const terisi = await muat()
    if (!terisi) return
    setelahUbah?.()
    resetForm()
    setPesan({
      nada: 'ok',
      teks: ubahId
        ? `Format paket “${nama}” diperbarui: muat ${angka(dayaMuat)} barang, bekal ${susun.length} bahan, biaya Rp ${angka(biayaPaket)} per paket.`
        : `Format paket “${nama}” dibuat: muat ${angka(dayaMuat)} barang, bekal ${susun.length} bahan, biaya Rp ${angka(biayaPaket)} per paket.`,
    })
  }

  async function hapus(p: Paket) {
    if (sibuk) return
    const dipakai = terpakai[p.id] ?? 0
    if (dipakai) {
      return setPesan({
        nada: 'salah',
        teks: `Format paket “${p.nama}” sudah dipakai ${angka(dipakai)} baris kirim. Yang lama tetap tercatat, jadi formatnya tidak bisa dihapus.`,
      })
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('template_packing').delete().eq('id', p.id)
    setSibuk(false)
    if (error)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Format paket “${p.nama}” sudah terpakai di Data Pengiriman, jadi tidak bisa dihapus.`,
          p.nama,
        ),
      })
    if (ubahId === p.id) resetForm()
    const terisi = await muat()
    if (!terisi) return
    setelahUbah?.()
    setPesan({ nada: 'ok', teks: `Format paket “${p.nama}” dihapus.` })
  }

  const belumBekal = packing.length === 0

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              {ubahId ? <Pencil size={15} /> : <Plus size={15} />}
            </span>
            <div>
              <h2 className="bagian-judul">{ubahId ? 'Ubah format paket' : 'Buat format paket'}</h2>
              <p className="bagian-sub">
                Satu format dipakai berulang kali di daftar kirim. Isi muat berapa barang yang naik di satu paket, lalu
                ambil bahan packingnya per kategori — boleh lebih dari satu ukuran dus sekaligus.
              </p>
            </div>
          </div>
        </div>

        <form className="flex flex-col gap-3.5" onSubmit={simpan}>
          <div className="grid gap-3.5 sm:grid-cols-12">
            <label className="ruas sm:col-span-7">
              <span className="label">Nama format paket</span>
              <input
                value={form.nama}
                onChange={(e) => ganti('nama', e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Mis. Dus 20x20 + Dus 30x30"
                aria-label="Nama format paket"
                className="isian"
              />
            </label>
            <label className="ruas sm:col-span-5">
              <span className="label">Muat berapa barang?</span>
              <input
                value={form.muat}
                onChange={(e) => ganti('muat', e.target.value)}
                inputMode="numeric"
                placeholder="Mis. 6"
                aria-label="Muat berapa barang dalam satu paket"
                className="isian angka text-right"
              />
            </label>
          </div>

          {belumBekal ? (
            <p className="bantuan">
              Belum ada bahan packing. Isi dulu di menu Daftar Bahan, tab Input Bahan Packing, supaya format paket punya
              bekal.
            </p>
          ) : (
            <>
              <div className="kaca-dalam flex flex-col gap-3 p-3">
                <div className="grid items-end gap-3.5 sm:grid-cols-12">
                  <label className="ruas sm:col-span-4">
                    <span className="label">Kategori bahan packing</span>
                    <select
                      value={kategori}
                      onChange={(e) => {
                        setKategori(e.target.value)
                        setCentang({})
                      }}
                      aria-label="Kategori bahan packing"
                      className="isian"
                    >
                      <option value="">Pilih kategori…</option>
                      {daftarKategori.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="bantuan sm:col-span-8">
                    {!kategori
                      ? 'Pilih satu kategori dulu. Bahan packing kategori itu muncul di bawah, lengkap dengan harga dan stoknya.'
                      : calonList.length === 0
                        ? `Semua bahan packing kategori ${kategori} sudah masuk bekal.`
                        : `${calonList.length} bahan packing kategori ${kategori} belum masuk bekal. Centang yang dipakai, lalu tulis jumlah untuk 1 paket.`}
                  </p>
                </div>

                {calonList.length > 0 && (
                  <>
                    <div className="tabel-gulir">
                      <table className="tabel">
                        <thead>
                          <tr>
                            <th className="w-14">Pilih</th>
                            <th>Bahan packing</th>
                            <th className="w-32 text-right">Harga</th>
                            <th className="w-28 text-right">Stok</th>
                            <th className="w-40 text-right">Jumlah 1 paket</th>
                          </tr>
                        </thead>
                        <tbody>
                          {calonList.map((p) => {
                            const aktif = p.id in centang
                            return (
                              <tr key={p.id} className={aktif ? 'baris-ubah' : undefined}>
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={aktif}
                                    onChange={(e) => centangBekal(p.id, e.target.checked)}
                                    aria-label={`Centang ${p.nama}`}
                                    className="cek-bahan"
                                  />
                                </td>
                                <td>
                                  <p className="font-semibold leading-snug">{p.nama}</p>
                                  <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">{p.kode}</p>
                                </td>
                                <td className="angka text-right">
                                  Rp {angka(p.harga)}
                                  {p.satuan && (
                                    <span className="text-[0.7rem] text-[var(--tinta-samar)]"> / {p.satuan}</span>
                                  )}
                                </td>
                                <td className={`angka text-right ${p.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                                  {angka(p.kuantitas)} {p.satuan}
                                </td>
                                <td className="text-right">
                                  <input
                                    value={centang[p.id] ?? ''}
                                    onChange={(e) => setCentang((lama) => ({ ...lama, [p.id]: e.target.value }))}
                                    disabled={!aktif}
                                    inputMode="decimal"
                                    placeholder="0"
                                    aria-label={`Jumlah ${p.nama} untuk 1 paket`}
                                    className="isian angka text-right"
                                  />
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex justify-end">
                      <button type="button" className="tombol tombol-utama" onClick={kunciBekal}>
                        <Plus size={16} />
                        Pilih Bahan
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="kaca-dalam flex flex-col gap-3 p-3">
                <div className="bagian-kepala">
                  <div className="flex items-start gap-2.5">
                    <span className="ikon-petak" aria-hidden>
                      <Boxes size={15} />
                    </span>
                    <h3 className="bagian-judul">Bekal 1 paket</h3>
                  </div>
                  <span className="chip chip-kaca">{susun.length} bekal</span>
                </div>

                {susun.length === 0 ? (
                  <p className="bantuan">
                    Belum ada bekal. Centang bahan packing di atas, lalu tekan <b>Pilih Bahan</b> untuk menguncinya ke
                    sini.
                  </p>
                ) : (
                  <div className="tabel-gulir">
                    <table className="tabel">
                      <thead>
                        <tr>
                          <th className="w-10">No.</th>
                          <th>Bahan packing</th>
                          <th className="w-28">Kategori</th>
                          <th className="w-40 text-right">Jumlah 1 paket</th>
                          <th className="w-28 text-right">Harga</th>
                          <th className="w-32 text-right">Biaya 1 paket</th>
                          <th className="w-12 text-right">Hapus</th>
                        </tr>
                      </thead>
                      <tbody>
                        {susun.map((s, i) => {
                          const p = petaPacking.get(s.packing_id)
                          return (
                            <tr key={s.packing_id}>
                              <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                              <td>
                                <p className="font-semibold leading-snug">{p?.nama ?? 'Bahan packing terhapus'}</p>
                                <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                                  {p?.kode ?? 'bahan packing terhapus'}
                                </p>
                              </td>
                              <td className="text-[0.78rem]">{p?.kategori || '—'}</td>
                              <td className="text-right">
                                <input
                                  value={s.teks}
                                  onChange={(e) => ubahSusun(s.packing_id, e.target.value)}
                                  inputMode="decimal"
                                  placeholder="0"
                                  aria-label={`Jumlah ${p?.nama ?? 'bahan'} di 1 paket`}
                                  className="isian angka text-right"
                                />
                              </td>
                              <td className="angka text-right">Rp {angka(p?.harga ?? 0)}</td>
                              <td className="angka text-right font-semibold">
                                Rp {angka(uang(s.jumlah * Number(p?.harga ?? 0)))}
                              </td>
                              <td className="text-right">
                                <button
                                  type="button"
                                  onClick={() => keluarBekal(s.packing_id)}
                                  title="Keluarkan bahan packing dari bekal"
                                  aria-label={`Keluarkan ${p?.nama ?? 'bahan packing'}`}
                                  className="tautan-ikon tautan-bahaya"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <p className="bantuan">
                  Lakban dan label biasanya pecahan — 0,25 artinya satu roll dipakai empat paket. Biayanya ikut harga
                  bahan packing yang sekarang, tidak perlu diketik ulang.
                </p>
              </div>

              <div className="kaca-dalam flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5">
                <span className="bantuan">
                  {!form.nama.trim()
                    ? 'Isi nama format paketnya dulu di atas.'
                    : susun.length === 0
                      ? 'Centang minimal satu bahan packing, lalu tekan Pilih Bahan.'
                      : `${susun.length} bekal · Rp ${angka(biayaPaket)} per paket.`}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  {ubahId && (
                    <button type="button" onClick={resetForm} className="tombol tombol-batal">
                      <X size={15} />
                      Batal
                    </button>
                  )}
                  <button
                    type="submit"
                    className="tombol tombol-utama"
                    disabled={sibuk || !form.nama.trim() || susun.length === 0}
                  >
                    {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    {sibuk ? 'Menyimpan…' : ubahId ? 'Simpan perubahan' : 'Simpan format paket'}
                  </button>
                </div>
              </div>
            </>
          )}
        </form>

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
              <Package size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Daftar format paket</h2>
              <p className="bagian-sub">
                Muncul di pilihan setiap baris kirim. Biayanya ikut harga bahan packing yang sekarang, jadi tidak ada
                angka yang perlu diperbaiki dua kali.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{paket.length} format paket</span>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat format paket…</p>
          </div>
        ) : paket.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Package size={20} />
            </span>
            <p className="kosong-judul">Belum ada format paket</p>
            <p className="kosong-teks">Buat satu format di atas supaya daftar kirim bisa memilih dusnya.</p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th className="w-52">Format paket</th>
                  <th className="w-24 text-right">Muat</th>
                  <th>Bekal 1 paket</th>
                  <th className="w-36 text-right">Biaya 1 paket</th>
                  <th className="w-24 text-right">Dipakai</th>
                  <th className="w-12 text-right">Ubah</th>
                  <th className="w-12 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {paket.map((p, i) => {
                  const isi = bagianPaket.get(p.id) ?? []
                  const biaya = uang(isi.reduce((a, b) => a + biayaBekal(b, petaPacking), 0))
                  const pakai = terpakai[p.id] ?? 0
                  return (
                    <tr key={p.id} className={p.id === ubahId ? 'baris-ubah' : undefined}>
                      <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                      <td>
                        <p className="font-semibold leading-snug">{p.nama}</p>
                      </td>
                      <td className="angka text-right">{angka(p.muat)} barang</td>
                      <td>
                        {isi.length === 0 ? (
                          <span className="text-[0.75rem] text-[var(--color-keluar)]">Belum ada bekal</span>
                        ) : (
                          <p className="leading-snug text-[0.8rem]">
                            {isi.map((b) => {
                              const item = petaPacking.get(b.packing_id)
                              return `${angka(b.jumlah)} ${item?.nama ?? 'bahan terhapus'}`
                            }).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="angka text-right">Rp {angka(biaya)}</td>
                      <td className="angka text-right">{pakai ? `${angka(pakai)} baris` : '—'}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => mulaiUbah(p)}
                          disabled={sibuk}
                          title="Ubah format paket ini"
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
                          title="Hapus format paket"
                          aria-label={`Hapus ${p.nama}`}
                          className="tautan-ikon tautan-bahaya"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
