import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Boxes,
  Calculator,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Loader2,
  PackageSearch,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka } from '../lib/format'

type Bahan = {
  bahan_id: string
  kode_sku: string
  nama: string
  satuan: string
  jumlah: number
  harga_modal: number
}

type Produk = { id: string; kode_sku: string; nama: string; satuan: string; jenis: string }

type ResepRingkas = {
  barang_id: string
  kode_sku: string
  nama: string
  satuan: string
  jumlah_bahan: number
  biaya_satuan: number
}

type Pesan = { nada: 'ok' | 'salah'; teks: string }

function numerik(nilai: unknown, cadangan = 0) {
  const n = Number(nilai)
  return Number.isFinite(n) ? n : cadangan
}

function teks(nilai: unknown) {
  return typeof nilai === 'string' ? nilai : ''
}

export default function DataProduksi() {
  const [produkList, setProdukList] = useState<Produk[]>([])
  const [harga, setHarga] = useState<Record<string, number>>({})
  const [resep, setResep] = useState<ResepRingkas[]>([])
  const [bahanTerpakai, setBahanTerpakai] = useState<Set<string>>(new Set())
  const [produk, setProduk] = useState<Produk | null>(null)
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [koreksi, setKoreksi] = useState<Record<string, string>>({})
  const [cariProduk, setCariProduk] = useState('')
  const [fokusProduk, setFokusProduk] = useState(false)
  const [cariBahan, setCariBahan] = useState('')
  const [fokusBahan, setFokusBahan] = useState(false)
  const [jumlahBaru, setJumlahBaru] = useState('1')
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [sibuk, setSibuk] = useState(false)
  const [memuat, setMemuat] = useState(true)
  const pilihBahan = useRef<HTMLInputElement>(null)

  const muat = useCallback(async () => {
    setMemuat(true)
    const [daftarBarang, daftarHarga, daftarResep, isiResep] = await Promise.all([
      supabase.from('v_stok_barang').select('barang_id,kode_sku,nama,satuan,jenis').order('nama').range(0, 1999),
      supabase.from('barang_harga').select('barang_id,harga_modal'),
      supabase
        .from('v_biaya_produk')
        .select('barang_id,kode_sku,nama,satuan,jumlah_bahan,biaya_satuan')
        .order('nama'),
      supabase.from('resep').select('bahan_id'),
    ])
    setMemuat(false)
    const error = daftarBarang.error ?? daftarHarga.error ?? daftarResep.error ?? isiResep.error
    if (error) {
      setPesan({ nada: 'salah', teks: `Data gagal dimuat: ${error.message}` })
      return
    }
    setProdukList(
      (daftarBarang.data ?? []).map((b) => ({
        id: String(b.barang_id),
        kode_sku: teks(b.kode_sku),
        nama: teks(b.nama),
        satuan: teks(b.satuan) || 'pcs',
        jenis: teks(b.jenis) || 'barang',
      })),
    )
    const petaHarga: Record<string, number> = {}
    for (const h of daftarHarga.data ?? []) petaHarga[String(h.barang_id)] = numerik(h.harga_modal)
    setHarga(petaHarga)
    setResep(
      (daftarResep.data ?? []).map((r) => ({
        barang_id: String(r.barang_id),
        kode_sku: teks(r.kode_sku),
        nama: teks(r.nama),
        satuan: teks(r.satuan) || 'pcs',
        jumlah_bahan: numerik(r.jumlah_bahan),
        biaya_satuan: numerik(r.biaya_satuan),
      })),
    )
    setBahanTerpakai(new Set((isiResep.data ?? []).map((r) => String(r.bahan_id))))
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  async function bukaResep(item: Produk | ResepRingkas) {
    const id = 'barang_id' in item ? item.barang_id : item.id
    const asal = produkList.find((p) => p.id === id)
    setProduk(
      asal ?? {
        id,
        kode_sku: teks(item.kode_sku),
        nama: teks(item.nama),
        satuan: teks(item.satuan) || 'pcs',
        jenis: 'barang',
      },
    )
    setCariProduk('')
    setPesan(null)
    setKoreksi({})
    const { data, error } = await supabase
      .from('v_resep_bahan')
      .select('bahan_id,kode_sku,nama,satuan,jumlah,harga_modal')
      .eq('produk_id', id)
      .order('nama')
    if (error) {
      setBahan([])
      setPesan({ nada: 'salah', teks: `Isi resep gagal dimuat: ${error.message}` })
      return
    }
    setBahan(
      (data ?? []).map((b) => ({
        bahan_id: String(b.bahan_id),
        kode_sku: teks(b.kode_sku),
        nama: teks(b.nama),
        satuan: teks(b.satuan) || 'pcs',
        jumlah: numerik(b.jumlah),
        harga_modal: numerik(b.harga_modal),
      })),
    )
  }

  function tutupResep() {
    setProduk(null)
    setBahan([])
    setKoreksi({})
    setCariBahan('')
    setJumlahBaru('1')
    setPesan(null)
  }

  function jumlahTerpakai(b: Bahan) {
    return numerik(koreksi[b.bahan_id], b.jumlah)
  }

  const total = useMemo(() => bahan.reduce((n, b) => n + jumlahTerpakai(b) * b.harga_modal, 0), [bahan, koreksi])
  const tanpaHarga = bahan.filter((b) => b.harga_modal <= 0)
  const tersimpan = resep.find((r) => r.barang_id === produk?.id)?.biaya_satuan

  const kataProduk = cariProduk.trim().toLowerCase()
  const cukupProduk = kataProduk.length >= 2
  const saranProduk = cukupProduk
    ? produkList.filter(
        (b) =>
          b.jenis === 'barang' &&
          !bahanTerpakai.has(b.id) &&
          (b.nama.toLowerCase().includes(kataProduk) || b.kode_sku.toLowerCase().includes(kataProduk)),
      )
    : []
  const bukaSaranProduk = fokusProduk && !produk && (cukupProduk || produkList.length === 0)

  const kataBahan = cariBahan.trim().toLowerCase()
  const cukupBahan = kataBahan.length >= 2
  const adaDiResep = new Set(bahan.map((b) => b.bahan_id))
  const sudahBerresep = new Set(resep.map((r) => r.barang_id))
  const saranBahan = cukupBahan
    ? produkList.filter(
        (b) =>
          b.id !== produk?.id &&
          !adaDiResep.has(b.id) &&
          !sudahBerresep.has(b.id) &&
          (b.nama.toLowerCase().includes(kataBahan) || b.kode_sku.toLowerCase().includes(kataBahan)),
      )
    : []
  const bukaSaranBahan = Boolean(produk) && fokusBahan && (cukupBahan || produkList.length === 0)

  function galatSimpan(error: { message: string; code?: string }, aksi: string) {
    if (error.code === '23505') return setPesan({ nada: 'salah', teks: `Bahan itu sudah ada di resep ${aksi}.` })
    if (error.code === '23514') return setPesan({ nada: 'salah', teks: 'Jumlah bahan harus lebih dari nol.' })
    return setPesan({ nada: 'salah', teks: `Bahan gagal ${aksi}: ${error.message}` })
  }

  async function tambahBahan(item: Produk) {
    if (!produk || sibuk) return
    const jml = numerik(jumlahBaru.replace(',', '.'))
    if (!(jml > 0)) return setPesan({ nada: 'salah', teks: 'Isi jumlah bahan lebih dulu, harus lebih dari nol.' })
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase
      .from('resep')
      .insert({ produk_id: produk.id, bahan_id: item.id, jumlah: jml })
    setSibuk(false)
    if (error) return galatSimpan(error, 'ditambah')
    setCariBahan('')
    setJumlahBaru('1')
    await bukaResep(produk)
    void muat()
    setPesan({ nada: 'ok', teks: `“${item.nama}” masuk ke resep ${produk.nama}.` })
  }

  async function hapusBahan(b: Bahan) {
    if (!produk || sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase
      .from('resep')
      .delete()
      .eq('produk_id', produk.id)
      .eq('bahan_id', b.bahan_id)
    setSibuk(false)
    if (error) return setPesan({ nada: 'salah', teks: `Bahan gagal dihapus: ${error.message}` })
    setBahan((lama) => lama.filter((x) => x.bahan_id !== b.bahan_id))
    setKoreksi((lama) => {
      const salinan = { ...lama }
      delete salinan[b.bahan_id]
      return salinan
    })
    void muat()
    setPesan({ nada: 'ok', teks: `“${b.nama}” dikeluarkan dari resep ${produk.nama}.` })
  }

  async function simpanJumlah(b: Bahan) {
    if (!produk || sibuk) return
    const nilaiBaru = numerik(koreksi[b.bahan_id], b.jumlah)
    if (nilaiBaru === b.jumlah) {
      setKoreksi((lama) => {
        const salinan = { ...lama }
        delete salinan[b.bahan_id]
        return salinan
      })
      return
    }
    if (!(nilaiBaru > 0)) {
      setPesan({ nada: 'salah', teks: `Jumlah “${b.nama}” harus lebih dari nol.` })
      return
    }
    setSibuk(true)
    const { error } = await supabase
      .from('resep')
      .update({ jumlah: nilaiBaru })
      .eq('produk_id', produk.id)
      .eq('bahan_id', b.bahan_id)
    setSibuk(false)
    if (error) return galatSimpan(error, 'disimpan')
    setBahan((lama) => lama.map((x) => (x.bahan_id === b.bahan_id ? { ...x, jumlah: nilaiBaru } : x)))
    setKoreksi((lama) => {
      const salinan = { ...lama }
      delete salinan[b.bahan_id]
      return salinan
    })
    void muat()
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div>
            <h2 className="bagian-judul">
              <ClipboardList size={16} /> Barang yang dibuat sendiri
            </h2>
            <p className="bagian-sub">
              Ketik minimal 2 huruf nama atau kode barang, lalu pilih. Kalau barangnya belum ada di daftar, buat
              dulu di menu Barang.
            </p>
          </div>
          {produk && (
            <button type="button" onClick={tutupResep} className="tautan tautan-netral">
              <X size={13} /> Ganti barang
            </button>
          )}
        </div>

        {!produk && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (saranProduk.length === 1) void bukaResep(saranProduk[0])
            }}
          >
            <div className="kotak-cari">
              <Search size={19} aria-hidden />
              <input
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={cariProduk}
                onChange={(e) => setCariProduk(e.target.value)}
                onFocus={() => setFokusProduk(true)}
                onBlur={() => setFokusProduk(false)}
                placeholder="Ketik minimal 2 huruf…"
                aria-label="Ketik nama atau kode barang yang dibuat sendiri"
                role="combobox"
                aria-expanded={bukaSaranProduk}
                className="isian isian-cari"
              />
              {bukaSaranProduk && (
                <div className="saran-barang" role="listbox" aria-label="Daftar barang">
                  {saranProduk.length === 0 ? (
                    <p className="saran-kosong">
                      {produkList.length === 0
                        ? 'Belum ada barang. Tambahkan dulu di menu Barang.'
                        : 'Tidak ada barang yang cocok. Barang yang sudah dipakai sebagai bahan tidak bisa dibuat resep.'}
                    </p>
                  ) : (
                    saranProduk.slice(0, 60).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          void bukaResep(b)
                        }}
                        className="saran-baris"
                      >
                        <span className="saran-text">
                          <span className="saran-nama">{b.nama}</span>
                          <span className="saran-kode mono">{b.kode_sku}</span>
                        </span>
                        <span className="saran-stok angka">
                          {resep.some((r) => r.barang_id === b.id) ? 'sudah ada resep' : 'belum ada resep'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </form>
        )}

        {produk && (
          <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <Calculator size={15} />
                </span>
                <div>
                  <h3 className="bagian-judul">Biaya 1 {produk.nama}</h3>
                  <p className="bagian-sub">
                    <span className="mono">{produk.kode_sku}</span> · dihitung dari harga beli tiap bahan.
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="angka text-2xl font-bold leading-none">
                  Rp {angka(total)}
                  <span className="ml-1 text-[0.7rem] font-semibold text-[var(--tinta-samar)]">
                    per {produk.satuan}
                  </span>
                </p>
                <p className="bantuan mt-1">
                  {tersimpan === undefined ? 'Belum pernah disimpan' : `Angka tersimpan Rp ${angka(tersimpan)}`}
                </p>
              </div>
            </div>
            {bahan.length > 0 && tanpaHarga.length > 0 && (
              <p className="bantuan flex items-start gap-1.5">
                <CircleAlert size={12} className="mt-0.5 shrink-0 text-[var(--color-selisih)]" />
                {tanpaHarga.length} bahan belum punya harga beli, jadi biaya di atas masih kurang besar. Isi
                harganya di menu Barang.
              </p>
            )}
            {bahan.length === 0 && (
              <p className="bantuan">
                Resepnya masih kosong. Tambahkan bahan di bawah, biayanya langsung muncul di angka besar ini.
              </p>
            )}
          </div>
        )}
      </section>

      {produk && (
        <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div>
              <h2 className="bagian-judul">
                <Boxes size={16} /> Isi 1 {produk.nama}
              </h2>
              <p className="bagian-sub">
                Jumlah untuk satu barang jadi. Ganti angkanya lalu tekan Enter atau pindah kolom untuk menyimpan.
              </p>
            </div>
            <span className="chip chip-kaca">{bahan.length} bahan</span>
          </div>

          {bahan.length > 0 && (
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-10">No.</th>
                    <th className="hidden md:table-cell">Kode</th>
                    <th>Bahan</th>
                    <th className="w-28 text-right">Jumlah</th>
                    <th className="w-32 text-right">Harga (Rp)</th>
                    <th className="w-32 text-right">Biaya (Rp)</th>
                    <th className="w-12 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody>
                  {bahan.map((b, i) => {
                    const jml = jumlahTerpakai(b)
                    return (
                      <tr key={b.bahan_id}>
                        <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                        <td className="kode-sel mono hidden md:table-cell">{b.kode_sku}</td>
                        <td>
                          <p className="font-semibold leading-snug">{b.nama}</p>
                          <p className="mt-0.5 text-[0.68rem] text-[var(--tinta-samar)]">
                            <span className="mono md:hidden">{b.kode_sku}</span>
                            {b.harga_modal <= 0 ? ' belum ada harga' : ` harga per ${b.satuan}`}
                          </p>
                        </td>
                        <td className="text-right">
                          <input
                            value={koreksi[b.bahan_id] ?? String(b.jumlah)}
                            onChange={(e) => setKoreksi({ ...koreksi, [b.bahan_id]: e.target.value })}
                            onBlur={() => void simpanJumlah(b)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                e.currentTarget.blur()
                              }
                            }}
                            disabled={sibuk}
                            inputMode="decimal"
                            aria-label={`Jumlah ${b.nama}`}
                            className="isian angka text-right"
                          />
                        </td>
                        <td className={`angka text-right ${b.harga_modal <= 0 ? 'text-[var(--color-selisih)]' : ''}`}>
                          {angka(b.harga_modal)}
                        </td>
                        <td className="angka text-right font-semibold">{angka(jml * b.harga_modal)}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => void hapusBahan(b)}
                            disabled={sibuk}
                            title="Keluarkan bahan"
                            aria-label={`Keluarkan ${b.nama}`}
                            className="tautan-ikon tautan-bahaya"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5} className="text-right font-semibold">
                      Biaya 1 {produk.nama}
                    </td>
                    <td className="angka text-right font-bold">Rp {angka(total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="kaca-dalam flex flex-col gap-3 p-3.5 sm:p-4">
            <div className="bagian-kepala">
              <div>
                <h3 className="bagian-judul">Tambah bahan</h3>
                <p className="bagian-sub">
                  Pilih bahan yang dibeli dari pemasok. Satu bahan boleh dipakai di beberapa produk.
                </p>
              </div>
              {cukupBahan && <span className="chip chip-kaca">{saranBahan.length} bahan cocok</span>}
            </div>

            <form
              className="grid gap-3 sm:grid-cols-12"
              onSubmit={(e) => {
                e.preventDefault()
                if (saranBahan.length === 1) void tambahBahan(saranBahan[0])
                else pilihBahan.current?.focus()
              }}
            >
              <div className="kotak-cari sm:col-span-8">
                <Search size={17} aria-hidden />
                <input
                  ref={pilihBahan}
                  autoComplete="off"
                  spellCheck={false}
                  value={cariBahan}
                  onChange={(e) => setCariBahan(e.target.value)}
                  onFocus={() => setFokusBahan(true)}
                  onBlur={() => setFokusBahan(false)}
                  placeholder="Ketik minimal 2 huruf nama atau kode bahan…"
                  aria-label="Cari bahan"
                  role="combobox"
                  aria-expanded={bukaSaranBahan}
                  className="isian isian-cari"
                />
                {bukaSaranBahan && (
                  <div className="saran-barang" role="listbox" aria-label="Daftar bahan">
                    {saranBahan.length === 0 ? (
                      <p className="saran-kosong">
                        {produkList.length === 0
                          ? 'Belum ada barang. Tambahkan dulu di menu Barang.'
                          : 'Tidak ada bahan yang cocok, atau bahan itu sudah ada di resep ini.'}
                      </p>
                    ) : (
                      saranBahan.slice(0, 60).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseDown={(e) => {
                            e.preventDefault()
                            void tambahBahan(b)
                          }}
                          className="saran-baris"
                        >
                          <span className="saran-text">
                            <span className="saran-nama">{b.nama}</span>
                            <span className="saran-kode mono">{b.kode_sku}</span>
                          </span>
                          <span className="saran-stok angka">
                            {angka(harga[b.id] ?? 0)} <span className="saran-satuan">Rp/{b.satuan}</span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <label className="ruas sm:col-span-2">
                <span className="label">Jumlah</span>
                <input
                  value={jumlahBaru}
                  onChange={(e) => setJumlahBaru(e.target.value)}
                  inputMode="decimal"
                  placeholder="1"
                  aria-label="Jumlah bahan untuk satu produk"
                  className="isian angka text-right"
                />
              </label>
              <div className="self-end sm:col-span-2">
                <button type="submit" disabled={sibuk} className="tombol tombol-utama w-full">
                  {sibuk ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Tambah
                </button>
              </div>
            </form>
            <p className="bantuan">
              Ketik nama bahan, pilih salah satu di daftar saran, angka di kolom jumlah dipakai untuk 1 {produk.satuan}{' '}
              produk.
            </p>
          </div>

          {pesan && (
            <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
              {pesan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {pesan.teks}
            </p>
          )}
        </section>
      )}

      {!produk && pesan && (
        <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
          {pesan.nada === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
          {pesan.teks}
        </p>
      )}

      <section className="kaca flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div>
            <h2 className="bagian-judul">
              <Calculator size={16} /> Resep yang sudah dibuat
            </h2>
            <p className="bagian-sub">
              {memuat ? 'Memuat resep…' : `${resep.length} barang punya resep produksi`} · klik untuk mengubah isinya.
            </p>
          </div>
        </div>

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat resep produksi…</p>
          </div>
        ) : resep.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageSearch size={20} />
            </span>
            <p className="kosong-judul">Belum ada resep produksi</p>
            <p className="kosong-teks">
              Pilih barang di atas, lalu isi bahan pembentuknya. Biaya satu barang langsung terhitung dari harga beli
              bahan.
            </p>
          </div>
        ) : (
          <div className="tabel-gulir">
            <table className="tabel">
              <thead>
                <tr>
                  <th className="w-10">No.</th>
                  <th className="hidden md:table-cell">Kode</th>
                  <th>Produk</th>
                  <th className="w-24 text-right">Bahan</th>
                  <th className="w-36 text-right">Biaya 1 (Rp)</th>
                </tr>
              </thead>
              <tbody>
                {resep.map((r, i) => (
                  <tr key={r.barang_id}>
                    <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                    <td className="kode-sel mono hidden md:table-cell">{r.kode_sku}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => void bukaResep(r)}
                        disabled={sibuk}
                        className="tautan tautan-netral text-left font-semibold"
                      >
                        {r.nama}
                        <span className="mono block text-[0.68rem] font-normal text-[var(--tinta-samar)] md:hidden">
                          {r.kode_sku}
                        </span>
                      </button>
                    </td>
                    <td className="angka text-right">{r.jumlah_bahan}</td>
                    <td className="angka text-right font-semibold">{angka(r.biaya_satuan)}</td>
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
