import { useMemo, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import type { SkenarioDemo } from './PanduanAnimasi'

type Lapisan = { tanggal: string; awal: number; sisa: number; harga: number }
type Bahan = {
  id: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
  cara: 'piece' | 'kemasan'
  perKemasan: number
  lapisan: Lapisan[]
}

const CONTOH: Bahan[] = [
  {
    id: 'resin',
    nama: 'Resin epoxy',
    kode: 'BHN-RSN-01',
    harga: 150000,
    kuantitas: 2,
    satuan: 'kg',
    cara: 'kemasan',
    perKemasan: 150,
    lapisan: [
      { tanggal: '2026-12-01', awal: 1, sisa: 0.5, harga: 140000 },
      { tanggal: '2026-12-20', awal: 1, sisa: 1, harga: 150000 },
    ],
  },
  {
    id: 'stiker',
    nama: 'Stiker logo',
    kode: 'BHN-STK-02',
    harga: 500,
    kuantitas: 1000,
    satuan: 'pcs',
    cara: 'piece',
    perKemasan: 0,
    lapisan: [{ tanggal: '2026-12-15', awal: 1000, sisa: 820, harga: 500 }],
  },
]

function rupiah(n: number) {
  return `Rp.${n.toLocaleString('id-ID')}`
}

export default function PanelPanduanBahan({ skenario }: { skenario: SkenarioDemo }) {
  const [cari, setCari] = useState('')
  const [daftar] = useState<Bahan[]>(CONTOH)
  const [urut, setUrut] = useState<'nama' | 'harga'>('nama')
  const [arah, setArah] = useState<'naik' | 'turun'>('naik')
  const [buka, setBuka] = useState<Set<string>>(new Set())
  const [tersimpan, setTersimpan] = useState(false)
  const [potongan, setPotongan] = useState<string[]>([])
  const [form, setForm] = useState({
    kategori: 'Bahan mentah',
    nama: '',
    harga: '',
    kuantitas: '',
    satuan: '',
    cara: 'piece' as 'piece' | 'kemasan',
    perKemasan: '',
  })
  const [penggunaan, setPenggunaan] = useState({
    p1: false,
    p2: false,
    p3: false,
    packing: false,
  })

  const daftarSaring = useMemo(() => {
    const k = cari.trim().toLowerCase()
    let hasil = daftar
    if (k.length >= 2) hasil = hasil.filter((b) => b.nama.toLowerCase().includes(k) || b.kode.toLowerCase().includes(k))
    hasil = [...hasil].sort((a, b) => {
      const va = urut === 'nama' ? a.nama : a.harga
      const vb = urut === 'nama' ? b.nama : b.harga
      const cmp = va < vb ? -1 : va > vb ? 1 : 0
      return arah === 'naik' ? cmp : -cmp
    })
    return hasil
  }, [daftar, cari, urut, arah])

  function klikUrut(kolom: 'nama' | 'harga') {
    if (urut === kolom) setArah((a) => (a === 'naik' ? 'turun' : 'naik'))
    else {
      setUrut(kolom)
      setArah('naik')
    }
  }

  function toggleBuka(id: string) {
    setBuka((lama) => {
      const baru = new Set(lama)
      if (baru.has(id)) baru.delete(id)
      else baru.add(id)
      return baru
    })
  }

  const perluPotongan = skenario === 'bahan-per-kemasan'

  return (
    <div className="flex flex-col gap-3">
      <label className="ruas min-w-0">
        <span className="label">Cari bahan</span>
        <input
          type="text"
          className="isian"
          data-panduan="cari-bahan"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Ketik nama atau kode"
        />
      </label>

      <div data-panduan="daftar-bahan" className="flex flex-col">
        <div className="flex items-center gap-2 border-b border-[var(--garis)] py-1.5 text-xs font-semibold">
          <button
            type="button"
            data-panduan="judul-kolom"
            onClick={() => klikUrut('nama')}
            className="min-w-0 flex-1 text-left"
          >
            Nama {urut === 'nama' ? (arah === 'naik' ? '↑' : '↓') : ''}
          </button>
          <span className="w-24 text-right">Harga</span>
        </div>
        {daftarSaring.map((b) => (
          <div key={b.id} className="border-b border-[var(--garis)]">
            <div
              data-panduan="baris-bahan"
              onClick={() => toggleBuka(b.id)}
              className="flex cursor-pointer items-center gap-2 py-2 text-sm"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">{b.nama}</span>
              <span className="w-24 text-right angka">{rupiah(b.harga)}</span>
              <button
                type="button"
                data-panduan="ikon-ubah"
                onClick={(e) => {
                  e.stopPropagation()
                }}
                className="tautan-ikon"
                aria-label="Ubah"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                data-panduan="ikon-hapus"
                onClick={(e) => {
                  e.stopPropagation()
                }}
                className="tautan-ikon tautan-bahaya"
                aria-label="Hapus"
              >
                <Trash2 size={14} />
              </button>
            </div>
            {buka.has(b.id) && (
              <div
                data-panduan="lapisan-bahan"
                className="flex flex-col gap-1 border-t border-[var(--garis)] bg-[var(--kaca-dalam)] p-2 text-xs"
              >
                <p className="font-semibold">Lapisan stok (yang paling tua dipakai lebih dulu)</p>
                {b.lapisan.map((l, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <span>{l.tanggal}</span>
                    <span>awal {l.awal}</span>
                    <span>sisa {l.sisa}</span>
                    <span className="angka">{rupiah(l.harga)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <section className="kaca-dalam flex flex-col gap-3 p-3">
        <p className="text-sm font-semibold">Form bahan (contoh)</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="ruas min-w-0">
            <span className="label">Kategori</span>
            <select
              className="isian"
              data-panduan="kategori"
              value={form.kategori}
              onChange={(e) => setForm((f) => ({ ...f, kategori: e.target.value }))}
            >
              <option>Bahan mentah</option>
              <option>Bahan packing</option>
            </select>
          </label>
          <label className="ruas min-w-0">
            <span className="label">Nama barang</span>
            <input
              className="isian"
              data-panduan="nama-bahan"
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              placeholder="Mis. Resin epoxy"
            />
          </label>
          <label className="ruas min-w-0">
            <span className="label">Harga (Rp)</span>
            <input
              className="isian"
              data-panduan="harga-bahan"
              value={form.harga}
              onChange={(e) => setForm((f) => ({ ...f, harga: e.target.value }))}
              placeholder="150000"
            />
          </label>
          <label className="ruas min-w-0">
            <span className="label">Kuantitas</span>
            <input
              className="isian"
              data-panduan="kuantitas-bahan"
              value={form.kuantitas}
              onChange={(e) => setForm((f) => ({ ...f, kuantitas: e.target.value }))}
              placeholder="1"
            />
          </label>
          <label className="ruas min-w-0">
            <span className="label">Satuan</span>
            <input
              className="isian"
              data-panduan="satuan-bahan"
              value={form.satuan}
              onChange={(e) => setForm((f) => ({ ...f, satuan: e.target.value }))}
              placeholder="kg"
            />
          </label>
          <label className="ruas min-w-0">
            <span className="label">Cara pakai</span>
            <select
              className="isian"
              data-panduan="cara-pakai"
              value={form.cara}
              onChange={(e) => setForm((f) => ({ ...f, cara: e.target.value as 'piece' | 'kemasan' }))}
            >
              <option value="piece">Dihitung per produk</option>
              <option value="kemasan">Dihitung per kemasan</option>
            </select>
          </label>
        </div>

        {form.cara === 'kemasan' && (
          <label className="ruas min-w-0">
            <span className="label">1 kemasan cukup untuk berapa produk</span>
            <input
              className="isian"
              data-panduan="per-kemasan"
              value={form.perKemasan}
              onChange={(e) => setForm((f) => ({ ...f, perKemasan: e.target.value }))}
              placeholder="150"
            />
          </label>
        )}

        <div data-panduan="penggunaan" className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Penggunaan barang</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { key: 'p1', label: 'Proses Barang 1' },
              { key: 'p2', label: 'Proses Barang 2' },
              { key: 'p3', label: 'Proses Barang 3' },
              { key: 'packing', label: 'Template Packing' },
            ].map((p) => (
              <label key={p.key} className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="cek-bahan"
                  data-panduan="centang-penggunaan"
                  checked={penggunaan[p.key as keyof typeof penggunaan]}
                  onChange={(e) =>
                    setPenggunaan((lama) => ({ ...lama, [p.key]: e.target.checked }))
                  }
                />
                {p.label}
              </label>
            ))}
          </div>
        </div>

        {perluPotongan && (
          <button
            type="button"
            data-panduan="tambah-potongan"
            className="tombol tombol-halus self-start"
            onClick={() => setPotongan((lama) => [...lama, '5'])}
          >
            Tambah potongan lain
          </button>
        )}
        {potongan.length > 0 && (
          <p className="bantuan">Potongan: {potongan.join(', ')} produk per potongan.</p>
        )}

        <button
          type="button"
          data-panduan="simpan-bahan"
          className="tombol tombol-utama min-h-10 self-start"
          onClick={() => setTersimpan(true)}
        >
          Simpan
        </button>
        {tersimpan && <p className="bantuan font-semibold">Tersimpan (simulasi). Data tidak benar-benar disimpan.</p>}
      </section>
    </div>
  )
}
