import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ClipboardList,
  CornerDownRight,
  Layers,
  Loader2,
  Lock,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { nilaiAsetLapisan, type LapisanHarga } from '../lib/nilai-aset'
import { angka, galatHapus, numerik, pesanGalat, tanggalTampil } from '../lib/format'
import RupiahInput from '../components/RupiahInput'
import { DEMO } from '../lib/mode'
import UrutJudul, { UrutNo } from '../components/UrutJudul'
import { useUrut, urutkan, type Urut } from '../lib/urut'
import { izinMaster, PESAN_IZIN_MASTER, type MintaIzin } from '../lib/izin'
import PanelIzin from '../components/PanelIzin'
import SaranSatuan from '../components/SaranSatuan'
import PotonganKemasan from '../components/PotonganKemasan'
import { samakanSatuan } from '../lib/satuan'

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
  pakai_p1: boolean
  pakai_p2: boolean
  pakai_p3: boolean
}
/** Bahan packing: sumbernya Input Bahan Packing, bukan Daftar Bahan. */
type Packing = {
  id: string
  kategori: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
  cara_hitung: string
  paket_per_kemasan: number
}
type Template = {
  id: string
  nama: string
  catatan: string
  harga_jual: number
  stok_minimum: number
  jenis: string
  dibeli: boolean
  /** Paket barang jadi yang isinya barang jadi lain (migrasi 0080). */
  bundling: boolean
  satuan: string
  cara_hitung: 'piece' | 'kemasan'
  produk_per_kemasan: number
  potongan: number[]
}
type Isi = {
  id: string
  template_id: string
  bahan_id: string
  komponen_id: string
  packing_id: string
  jumlah: number
  urutan: number
  per_kemasan: number
}
type Pecahan = { id: string; bahan_id: string; jumlah_bagian: number }
type PecahanPacking = { id: string; packing_id: string; jumlah_bagian: number }

function kelompokLapisan(
  rows: readonly Record<string, unknown>[] | null,
  kolom: 'bahan_id' | 'packing_id',
) {
  const peta = new Map<string, LapisanHarga[]>()
  for (const row of rows ?? []) {
    const id = String(row[kolom] ?? '')
    if (!id) continue
    const isi = peta.get(id) ?? []
    isi.push({ sisa: Number(row.sisa ?? 0), harga: Number(row.harga ?? 0) })
    peta.set(id, isi)
  }
  return peta
}
/** Bahan, bahan packing, atau ½ jadi yang sedang dikumpulkan untuk satu template, belum disimpan. */
type Susun = {
  bahan_id: string
  komponen_id: string
  packing_id: string
  jumlah: number
  teks: string
  per: number
  /** Untuk baris ½ jadi: dihitung per produk atau per kemasan. */
  caraKomponen?: 'produk' | 'kemasan'
}
type Catatan = {
  id: string
  tanggal: string
  dibuat_pada: string
  template_id: string
  template_nama: string
  jumlah: number
  harga_jual: number
  hpp_buah: number
  hpp_total: number
  catatan: string
  sumber: string
}
type ReturnHpp = {
  tanggal: string
  dibuat_pada: string
  hasil_template_id: string
  hasil_hpp_buah: number
  jumlah: number
}
type Rinci = {
  bahan_nama: string
  bahan_satuan: string
  harga: number
  terpakai: number
  biaya: number
  sumber: 'bahan' | 'packing' | 'setengah'
  komponen_id: string
}
/** Baris v_barang_jadi: stok yang tidak pernah disimpan, selalu diturunkan dari catatan. */
type StokJadi = {
  template_id: string
  template_nama: string
  diproduksi: number
  masuk: number
  dikirim: number
  stok: number
  terpakai: number
  jenis: string
  stok_minimum: number
  bundling: boolean
}
/** Baris v_stok_harian: produksi, barang masuk, kiriman, pemakaian ½ jadi, SO, return, urai, dan rejeck pada satu tanggal. */
type StokHarian = {
  tanggal: string
  template_id: string
  template_nama: string
  diproduksi: number
  masuk: number
  dikirim: number
  terpakai: number
  penyesuaian: number
  dikembalikan: number
  urai_masuk: number
  rejeck: number
}
/** Satu catatan stock opname dari tabel penyesuaian_stok_barang. */
type RiwayatSo = {
  id: string
  tanggal: string
  template_id: string
  jumlah: number
  harga: number
  nilai: number
  catatan: string
}
type BarisSo = { kunci: number; template_id: string; jumlah: string }
/** Satu permintaan izin ubah/hapus SO dari staff (migrasi 0044). */
type PermintaanSo = {
  id: string
  so_id: string
  pemohon_id: string
  aksi: 'ubah' | 'hapus'
  jumlah: number
  harga: number
  tanggal: string
  catatan: string
  lama_jumlah: number
  lama_harga: number
  alasan: string
  status: string
  catatan_keputusan: string
  dibuat_pada: string
}
type Pesan = { nada: 'ok' | 'salah' | 'awas'; teks: string }

/** Satu baris form Catat produksi. `kunci` hanya untuk React, bukan data yang disimpan. */
type BarisCatat = {
  kunci: number
  template_id: string
  tanggal: string
  jumlah: string
  harga_jual: string
  catatan: string
}

/** Satu baris form Catat bundling. `kunci` hanya untuk React. */
type BarisCatatB = {
  kunci: number
  template_id: string
  tanggal: string
  jumlah: string
  catatan: string
}

/** Satu baris form Buat bundling (satu paket). `kunci` hanya untuk React. */
type BarisBundling = {
  kunci: number
  nama: string
  catatan: string
  jual: string
  isi: Record<string, string>
  cari: string
}

type FormT = {
  nama: string
  catatan: string
  stok_minimum: string
  satuan: string
  cara_hitung: 'piece' | 'kemasan'
  produk_per_kemasan: string
}

const KOSONG_T: FormT = {
  nama: '',
  catatan: '',
  stok_minimum: '0',
  satuan: '',
  cara_hitung: 'piece',
  produk_per_kemasan: '',
}

/** Kunci baris komposisi: id komponen ½ jadi, id bahan packing, atau id bahan barang. */
const kunciBahan = (id: string) => `b:${id}`
const kunciKomponen = (id: string) => `k:${id}`
const kunciPacking = (id: string) => `p:${id}`
const susunKunci = (s: { bahan_id?: string; komponen_id?: string; packing_id?: string }) =>
  s.komponen_id ? kunciKomponen(s.komponen_id) : s.packing_id ? kunciPacking(s.packing_id) : kunciBahan(s.bahan_id ?? '')

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tanggalHilang(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** '2026-11-09' -> 'Sab, 9 Nov' supaya baris harian gampang dibaca. */
function hariTanggal(tanggal: string) {
  const d = new Date(`${tanggal}T00:00:00`)
  if (Number.isNaN(d.getTime())) return tanggal
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })
}

function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

function uang(n: number) {
  return Math.round(n * 100) / 100
}

/** Kotak angka dengan tombol minus/plus. Nilainya disimpan apa adanya supaya ketikan "0,2" tidak berubah. */
function Penghitung({
  label,
  nilai,
  onNilai,
  buta = false,
}: {
  label: string
  nilai: string
  onNilai: (baru: string) => void
  buta?: boolean
}) {
  function geser(arah: number) {
    const dasar = numerik(nilai) || 0
    const tujuan = arah > 0 ? Math.floor(dasar) + 1 : Math.max(0, Math.ceil(dasar) - 1)
    onNilai(angka(tujuan))
  }

  return (
    <span className={`penghitung ${buta ? 'penghitung-buta' : ''}`}>
      <button
        type="button"
        className="penghitung-tombol"
        onClick={() => geser(-1)}
        disabled={buta}
        aria-label={`Kurangi ${label}`}
      >
        <Minus size={14} />
      </button>
      <input
        value={nilai}
        onChange={(e) => onNilai(e.target.value)}
        inputMode="decimal"
        placeholder="0"
        aria-label={label}
        disabled={buta}
        className="isian angka text-right"
      />
      <button
        type="button"
        className="penghitung-tombol"
        onClick={() => geser(1)}
        disabled={buta}
        aria-label={`Tambah ${label}`}
      >
        <Plus size={14} />
      </button>
    </span>
  )
}

type TabProduksi = 'proses1' | 'proses2' | 'proses3' | 'template' | 'catat' | 'bundling' | 'stok'

/** Label jenis template untuk layar, sesuai alur: Proses Barang 1, 2, 3, lalu barang jadi. */
function labelJenis(jenis: string) {
  return jenis === 'setengah'
    ? '½ jadi'
    : jenis === 'setengah2'
      ? '½ jadi 2'
      : jenis === 'setengah3'
        ? '½ jadi 3'
        : 'barang jadi'
}

type RingkasanStok = {
  template_id: string
  nama: string
  jenis: string
  hpp: number
  jual: number
  dibeli: boolean
  bundling: boolean
  stok: number
  terpakai: number
  stok_minimum: number
}

/** Nilai satu baris stok: dasar modal (HPP) atau harga jual, dikali stok sekarang. */
function nilaiStok(r: RingkasanStok, dasar: 'modal' | 'jual') {
  return (dasar === 'modal' ? r.hpp : r.jual) * r.stok
}

/** Dua tabel stok memakai kolom yang sama, jadi pengurutannya ditulis sekali di sini. */
function urutRingkasanStok(daftar: RingkasanStok[], urut: Urut, dasar: 'modal' | 'jual') {
  return urutkan(daftar, urut, {
    nama: (r) => r.nama,
    hpp: [(r) => r.hpp, (r) => r.nama],
    jual: [(r) => r.jual, (r) => r.nama],
    stok: [(r) => r.stok, (r) => r.nama],
    nilai: [(r) => nilaiStok(r, dasar), (r) => r.nama],
  })
}

/**
 * Satu tabel stok: hasil produksi sendiri atau barang jadi yang dibeli. Keduanya memakai
 * kolom yang sama supaya angkanya bisa dibandingkan langsung.
 */
function TabelStok({
  judul,
  sub,
  baris,
  urut,
  totalNilai,
  dasarNilai,
  tampilJenis = false,
  kosong,
}: {
  judul: string
  sub: string
  baris: RingkasanStok[]
  urut: ReturnType<typeof useUrut>
  totalNilai: number
  dasarNilai: 'modal' | 'jual'
  tampilJenis?: boolean
  kosong: string
}) {
  return (
    <div className="kaca-dalam flex flex-col gap-3 p-3">
      <div className="bagian-kepala">
        <div className="flex items-start gap-2.5">
          <span className="ikon-petak" aria-hidden>
            <Boxes size={15} />
          </span>
          <div>
            <h3 className="bagian-judul">{judul}</h3>
            <p className="bagian-sub">{sub}</p>
          </div>
        </div>
        <span className="chip chip-kaca">{baris.length} produk</span>
      </div>

      {baris.length === 0 ? (
        <p className="bantuan">{kosong}</p>
      ) : (
        <div className="tabel-gulir">
          <table className="tabel">
            <thead>
              <tr>
                <th className="w-10">
                  <UrutNo onKlik={urut.urutAwal} />
                </th>
                <th aria-sort={urut.ariaUrut('nama')}>
                  <UrutJudul label="Produk" kunci="nama" urut={urut.urut} onKlik={urut.klikUrut} />
                </th>
                <th className="w-36 text-right" aria-sort={urut.ariaUrut('hpp')}>
                  <UrutJudul label="HPP per barang" kunci="hpp" urut={urut.urut} onKlik={urut.klikUrut} />
                </th>
                <th className="w-36 text-right" aria-sort={urut.ariaUrut('jual')}>
                  <UrutJudul label="Harga jual" kunci="jual" urut={urut.urut} onKlik={urut.klikUrut} />
                </th>
                <th className="w-32 text-right" aria-sort={urut.ariaUrut('stok')}>
                  <UrutJudul label="Stok saat ini" kunci="stok" urut={urut.urut} onKlik={urut.klikUrut} />
                </th>
                <th className="w-36 text-right sel-nilai" aria-sort={urut.ariaUrut('nilai')}>
                  <UrutJudul label="Nilai (Rp)" kunci="nilai" urut={urut.urut} onKlik={urut.klikUrut} />
                </th>
              </tr>
            </thead>
            <tbody>
              {baris.map((r, i) => (
                <tr key={r.template_id}>
                  <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                  <td className="font-semibold leading-snug">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {r.nama}
                      {tampilJenis && r.jenis !== 'jadi' && (
                        <span className="chip chip-kaca">{labelJenis(r.jenis)}</span>
                      )}
                    </span>
                  </td>
                  <td className="angka text-right">Rp.{angka(r.hpp)}</td>
                  <td className="angka text-right">
                    {r.jual > 0 ? (
                      `Rp.${angka(r.jual)}`
                    ) : (
                      <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum diisi</span>
                    )}
                  </td>
                  <td
                    className={`angka text-right font-semibold ${r.stok <= r.stok_minimum ? 'text-[var(--color-keluar)]' : ''}`}
                  >
                    <p>{angka(r.stok)}</p>
                    {r.stok <= r.stok_minimum && (
                      <p className="text-[0.75rem] font-normal leading-snug text-[var(--color-keluar)]">
                        Stok kurang, minimum {angka(r.stok_minimum)}
                      </p>
                    )}
                    {r.terpakai > 0 && (
                      <p className="text-[0.7rem] font-normal text-[var(--tinta-samar)]">
                        {angka(r.terpakai)} terpakai
                      </p>
                    )}
                  </td>
                  <td className="angka text-right sel-nilai">
                    {dasarNilai === 'jual' && r.jual <= 0 ? (
                      <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum diisi</span>
                    ) : (
                      `Rp.${angka(nilaiStok(r, dasarNilai))}`
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} className="text-right">
                  Total nilai {dasarNilai === 'modal' ? 'modal' : 'jual'}
                </td>
                <td className="angka text-right sel-nilai">Rp.{angka(totalNilai)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

export default function Produksi({ peran = 'admin' }: { peran?: 'admin' | 'staff' }) {
  // Staff boleh membuka form template, tetapi simpan dan hapus dikirim sebagai permintaan izin.
  const [minta, setMinta] = useState<MintaIzin | null>(null)
  // Urutan tab mengikuti alur produksi: bahan jadi ½ jadi (Proses Barang 1), ½ jadi dan
  // bahan jadi ½ jadi 2 (Proses Barang 2), ½ jadi 2 jadi ½ jadi 3 (Proses Barang 3), lalu
  // ½ jadi 3 dirakit menjadi barang siap kirim (Template Barang).
  const [tab, setTab] = useState<TabProduksi>('proses1')
  // Database yang belum menerima migrasi 0080 belum punya kolom bundling. Halaman tetap
  // terbuka, dan tab Bundling baru muncul sesudah kolomnya ada.
  const [bundlingSiap, setBundlingSiap] = useState(true)
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [packing, setPacking] = useState<Packing[]>([])
  const [lapisanBahanPer, setLapisanBahanPer] = useState<Map<string, LapisanHarga[]>>(new Map())
  const [lapisanPackingPer, setLapisanPackingPer] = useState<Map<string, LapisanHarga[]>>(new Map())
  const [daftar, setDaftar] = useState<Template[]>([])
  const [isi, setIsi] = useState<Isi[]>([])
  const [riwayat, setRiwayat] = useState<Catatan[]>([])
  const [riwayatReturn, setRiwayatReturn] = useState<ReturnHpp[]>([])
  const [stokJadi, setStokJadi] = useState<StokJadi[]>([])
  const [stokHarian, setStokHarian] = useState<StokHarian[]>([])
  const [rentangStok, setRentangStok] = useState<'7hari' | 'bulan' | 'sendiri'>('7hari')
  const [dariStok, setDariStok] = useState(tanggalHilang(6))
  const [sampaiStok, setSampaiStok] = useState(hariIni())
  const [cariStok, setCariStok] = useState('')
  // Dasar hitung kolom Nilai di ringkasan stok: modal (HPP) atau harga jual.
  const [dasarNilai, setDasarNilai] = useState<'modal' | 'jual'>('modal')
  // Form SO memakai HPP tercatat dan dapat memuat beberapa barang.
  const [soBaris, setSoBaris] = useState<BarisSo[]>([{ kunci: 0, template_id: '', jumlah: '' }])
  const kunciSoBerikutnya = useRef(1)
  const [soTanggal, setSoTanggal] = useState(hariIni())
  const [soCatatan, setSoCatatan] = useState('')
  // Id catatan yang sedang dikoreksi lewat form, dan id yang menunggu klik Hapus kedua.
  const [soUbah, setSoUbah] = useState<string | null>(null)
  const [soHapus, setSoHapus] = useState<string | null>(null)
  const [soSibuk, setSoSibuk] = useState(false)
  const [soPesan, setSoPesan] = useState<Pesan | null>(null)
  const [riwayatSo, setRiwayatSo] = useState<RiwayatSo[]>([])
  // Permintaan izin SO: staff mengirim usulan, master memutuskan (migrasi 0044).
  const [permintaanSo, setPermintaanSo] = useState<PermintaanSo[]>([])
  const [namaProfil, setNamaProfil] = useState<Map<string, string>>(new Map())
  const [izinSo, setIzinSo] = useState<RiwayatSo | null>(null)
  const [izinAksi, setIzinAksi] = useState<'ubah' | 'hapus'>('ubah')
  const [izinJumlah, setIzinJumlah] = useState('')
  const [izinTanggal, setIzinTanggal] = useState(hariIni())
  const [izinCatatan, setIzinCatatan] = useState('')
  const [izinAlasan, setIzinAlasan] = useState('')
  const [izinSibuk, setIzinSibuk] = useState(false)
  const [tolakId, setTolakId] = useState<string | null>(null)
  const [tolakCatatan, setTolakCatatan] = useState('')
  // Jenis template mengikuti tab wizard: Proses Barang 1..3 menulis ½ jadi 1..3, Template
  // Barang menulis barang jadi. Tidak ada pilihan Jenis bebas.
  const jenisTab =
    tab === 'proses1'
      ? 'setengah'
      : tab === 'proses2'
        ? 'setengah2'
        : tab === 'proses3'
          ? 'setengah3'
          : 'jadi'
  const namaWizard =
    jenisTab === 'setengah'
      ? 'Proses Barang 1'
      : jenisTab === 'setengah2'
        ? 'Proses Barang 2'
        : jenisTab === 'setengah3'
          ? 'Proses Barang 3'
          : 'Template Barang'
  const [saringStok, setSaringStok] = useState<
    'semua' | 'jadi' | 'bundling' | 'setengah' | 'setengah2' | 'setengah3' | 'bahan' | 'packing'
  >('semua')
  const [filterSoJenis, setFilterSoJenis] = useState<'semua' | 'bahan' | 'packing' | 'jadi' | 'setengah'>('semua')
  const JenisFilter = () => (
    <div className="flex gap-2" role="group" aria-label="Filter SO jenis">
      <button
        onClick={() => setFilterSoJenis('semua')}
        className={filterSoJenis === 'semua' ? 'chip chip-kaca active' : 'chip chip-kaca'}
      >Semua</button>
      <button
        onClick={() => setFilterSoJenis('bahan')}
        className={filterSoJenis === 'bahan' ? 'chip chip-kaca active' : 'chip chip-kaca'}
      >Bahan</button>
      <button
        onClick={() => setFilterSoJenis('packing')}
        className={filterSoJenis === 'packing' ? 'chip chip-kaca active' : 'chip chip-kaca'}
      >Packing</button>
      <button
        onClick={() => setFilterSoJenis('jadi')}
        className={filterSoJenis === 'jadi' ? 'chip chip-kaca active' : 'chip chip-kaca'}
      >Jadi</button>
      <button
        onClick={() => setFilterSoJenis('setengah')}
        className={filterSoJenis === 'setengah' ? 'chip chip-kaca active' : 'chip chip-kaca'}
      >½ jadi</button>
    </div>
  )
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)

  // Bundling: susunan paket (nama + isi barang jadi) dan catatan paket yang dibuat hari ini.
  // Satu baris = satu bundling; "Tambah baris" memungkinkan buat beberapa bundling sekaligus.
  const [barisBundling, setBarisBundling] = useState<BarisBundling[]>([
    { kunci: 0, nama: '', catatan: '', jual: '', isi: {}, cari: '' },
  ])
  const kunciBarisBundling = useRef(0)
  const [bUbah, setBUbah] = useState<string | null>(null)
  const [bSibuk, setBSibuk] = useState(false)
  const [bukaIsiB, setBukaIsiB] = useState<string | null>(null)
  const [barisCatatB, setBarisCatatB] = useState<BarisCatatB[]>([
    { kunci: 0, template_id: '', tanggal: hariIni(), jumlah: '', catatan: '' },
  ])
  const kunciBarisCatatB = useRef(0)

  const [formT, setFormT] = useState<FormT>(KOSONG_T)
  const [potonganT, setPotonganT] = useState<string[]>([])
  const [ubahT, setUbahT] = useState<string | null>(null)
  const [kategori, setKategori] = useState('')
  const [centang, setCentang] = useState<Record<string, string>>({})
  const [centangPer, setCentangPer] = useState<Record<string, number>>({})
  // Centang bahan packing di pemilihnya sendiri, terpisah dari bahan barang.
  const [kategoriP, setKategoriP] = useState('')
  const [centangP, setCentangP] = useState<Record<string, string>>({})
  const [centangPPer, setCentangPPer] = useState<Record<string, number>>({})
  // Centang barang ½ jadi di pemilih komponen, terpisah dari centang bahan.
  const [centangK, setCentangK] = useState<Record<string, string>>({})
  const [centangKCara, setCentangKCara] = useState<Record<string, 'produk' | 'kemasan'>>({})
  // Ketikan di kotak cari daftar komponen. Daftar P1/P2 bisa panjang, jadi dicari dulu baru dicentang.
  const [cariKomponen, setCariKomponen] = useState('')
  const [semuaPecahan, setSemuaPecahan] = useState<Pecahan[]>([])
  const [semuaPecahanP, setSemuaPecahanP] = useState<PecahanPacking[]>([])
  const [susun, setSusun] = useState<Susun[]>([])
  // Bahan packing yang sudah dipakai di Format Paket. Dipakai hanya untuk mengingatkan supaya
  // satu packing tidak terpotong stok dan biayanya dua kali.
  const [packingFormat, setPackingFormat] = useState<Set<string>>(new Set())

  // Catat produksi bisa menampung beberapa baris sekaligus: satu baris satu template. Baris
  // kosong diabaikan, jadi operator boleh menambah baris lalu baru memilih template.
  const [barisCatat, setBarisCatat] = useState<BarisCatat[]>([
    { kunci: 0, template_id: '', tanggal: hariIni(), jumlah: '', harga_jual: '', catatan: '' },
  ])
  const kunciBarisCatat = useRef(0)
  // Isi bahan tiap baris Catat produksi disembunyikan dulu, supaya form tetap pendek saat mencatat
  // beberapa barang sekaligus. Yang dibaca tinggal ringkasan HPP, lalu tiap baris bisa dibuka sendiri.
  const [isiTerbuka, setIsiTerbuka] = useState<Set<number>>(new Set())
  const [bukaRinci, setBukaRinci] = useState<string | null>(null)
  const [rinci, setRinci] = useState<Rinci[]>([])
  // Nomor permintaan rincian: yang dipakai hanya jawaban paling terakhir, supaya klik cepat
  // di dua baris tidak menyisakan rincian barang yang salah di bawah baris lainnya.
  const rinciVersi = useRef(0)

  const muat = useCallback(async () => {
    // Kolom bundling baru ada sesudah migrasi 0080. Kalau kueri ditolak karena kolomnya belum
    // ada, kueri diulang tanpa kolom itu supaya sisa halaman Produksi tetap terbuka.
    const kueriTemplate = async () => {
      const hasil = await bacaSemua((dari, sampai) =>
        supabase
          .from('template')
          .select('id,nama,catatan,harga_jual,stok_minimum,jenis,dibeli,bundling,satuan,cara_hitung,produk_per_kemasan,potongan')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      )
      if (!hasil.error) return hasil
      const tanpa = await bacaSemua((dari, sampai) =>
        supabase
          .from('template')
          .select('id,nama,catatan,harga_jual,stok_minimum,jenis,dibeli,satuan,cara_hitung,produk_per_kemasan,potongan')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      )
      if (!tanpa.error) setBundlingSiap(false)
      return tanpa
    }
    const kueriStokJadi = async () => {
      const hasil = await bacaSemua((dari, sampai) =>
        supabase
          .from('v_barang_jadi')
          .select('template_id,template_nama,diproduksi,masuk,dikirim,stok,terpakai,jenis,stok_minimum,bundling')
          .order('template_nama', { ascending: true })
          .order('template_id', { ascending: true })
          .range(dari, sampai),
      )
      if (!hasil.error) return hasil
      const tanpa = await bacaSemua((dari, sampai) =>
        supabase
          .from('v_barang_jadi')
          .select('template_id,template_nama,diproduksi,masuk,dikirim,stok,terpakai,jenis,stok_minimum')
          .order('template_nama', { ascending: true })
          .order('template_id', { ascending: true })
          .range(dari, sampai),
      )
      if (!tanpa.error) setBundlingSiap(false)
      return tanpa
    }
    const kueriBahan = bacaSemua((dari, sampai) =>
      (DEMO
        ? supabase.from('bahan').select('*')
        : supabase.from('bahan').select('id,kategori,nama,kode,harga,kuantitas,satuan,cara_hitung,produk_per_kemasan,pakai_p1,pakai_p2,pakai_p3')
      )
        .order('nama', { ascending: true })
        .order('id', { ascending: true })
        .range(dari, sampai),
    )
    const [
      hBahan,
      hPacking,
      hTemplate,
      hIsi,
      hRiwayat,
      hReturnHpp,
      hStok,
      hStokHari,
      hPecahan,
      hPecahanP,
      hFormat,
      hLapBahan,
      hLapPacking,
    ] =
      await Promise.all([
      kueriBahan,
      bacaSemua((dari, sampai) =>
        supabase
          .from('packing')
          .select('id,kategori,nama,kode,harga,kuantitas,satuan,cara_hitung,paket_per_kemasan')
          .order('nama', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      kueriTemplate(),
      bacaSemua((dari, sampai) =>
        supabase
          .from('template_bahan')
          .select('id,template_id,bahan_id,komponen_id,packing_id,jumlah,urutan,per_kemasan')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('produksi')
          .select('id,tanggal,dibuat_pada,template_id,template_nama,jumlah,harga_jual,hpp_buah,hpp_total,catatan,sumber')
          .order('tanggal', { ascending: false })
          .order('dibuat_pada', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('return_barang')
          .select('tanggal,dibuat_pada,hasil_template_id,hasil_hpp_buah,jumlah')
          .order('tanggal', { ascending: false })
          .order('dibuat_pada', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      kueriStokJadi(),
      bacaSemua((dari, sampai) =>
        supabase
          .from('v_stok_harian')
          .select(
            'tanggal,template_id,template_nama,diproduksi,masuk,dikirim,terpakai,penyesuaian,dikembalikan,urai_masuk,rejeck',
          )
          .order('tanggal', { ascending: false })
          .order('template_id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('bahan_pecahan')
          .select('id,bahan_id,jumlah_bagian')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('packing_pecahan')
          .select('id,packing_id,jumlah_bagian')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('template_packing_bagian')
          .select('packing_id')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('lapisan_bahan')
          .select('bahan_id,sisa,harga')
          .gt('sisa', 0)
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('lapisan_packing')
          .select('packing_id,sisa,harga')
          .gt('sisa', 0)
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
    ])
    setMemuat(false)
    for (const h of [hBahan, hTemplate, hIsi, hRiwayat, hReturnHpp, hStok, hStokHari]) {
      if (h.error) {
        setPesan({ nada: 'salah', teks: `Data produksi gagal dimuat: ${pesanGalat(h.error, 'baca')}` })
        return false
      }
    }
    setBahan(
      (hBahan.data ?? []).map((baris) => {
        const b = baris as unknown as Record<string, unknown>
        return {
          id: String(b.id),
          kategori: String(b.kategori ?? ''),
          nama: String(b.nama ?? ''),
          kode: String(b.kode ?? ''),
          harga: Number(b.harga ?? 0),
          kuantitas: Number(b.kuantitas ?? 0),
          satuan: String(b.satuan ?? ''),
          cara_hitung: String(b.cara_hitung ?? 'piece'),
          produk_per_kemasan: Number(b.produk_per_kemasan ?? 0),
          pakai_p1: b.pakai_p1 === undefined ? true : Boolean(b.pakai_p1),
          pakai_p2: b.pakai_p2 === undefined ? true : Boolean(b.pakai_p2),
          pakai_p3: b.pakai_p3 === undefined ? true : Boolean(b.pakai_p3),
        }
      }),
    )
    // Bahan packing belum tentu ada kalau migrasinya belum dipasang. Wizard tetap terbuka;
    // yang hilang hanya pilihan packing, komposisi bahan tetap bisa disusun.
    setPacking(
      hPacking.error
        ? []
        : (hPacking.data ?? []).map((p: Record<string, unknown>) => ({
            id: String(p.id),
            kategori: String(p.kategori ?? ''),
            nama: String(p.nama ?? ''),
            kode: String(p.kode ?? ''),
            harga: Number(p.harga ?? 0),
            kuantitas: Number(p.kuantitas ?? 0),
            satuan: String(p.satuan ?? ''),
            cara_hitung: String(p.cara_hitung ?? 'paket'),
            paket_per_kemasan: Number(p.paket_per_kemasan ?? 0),
          })),
    )
    // Tabel bagian paket belum tentu ada kalau migrasinya belum dipasang. Yang hilang hanya
    // peringatan pemakaian ganda; komposisi tetap bisa disusun.
    setPackingFormat(
      hFormat.error
        ? new Set<string>()
        : new Set(
            (hFormat.data ?? []).map((b: Record<string, unknown>) => String(b.packing_id ?? '')),
          ),
    )
    // Lapisan hanya dipakai untuk menghitung nilai aset. Kalau tabelnya belum ada, nilai
    // memakai harga stok kali kuantitas sebagai cadangan.
    setLapisanBahanPer(hLapBahan.error ? new Map() : kelompokLapisan(hLapBahan.data, 'bahan_id'))
    setLapisanPackingPer(
      hLapPacking.error ? new Map() : kelompokLapisan(hLapPacking.data, 'packing_id'),
    )
    setDaftar(
      (hTemplate.data ?? []).map((t: Record<string, unknown>) => ({
        id: String(t.id),
        nama: String(t.nama ?? ''),
        catatan: String(t.catatan ?? ''),
        harga_jual: Number(t.harga_jual ?? 0),
        stok_minimum: Number(t.stok_minimum ?? 0),
        jenis:
          String(t.jenis) === 'setengah' ||
          String(t.jenis) === 'setengah2' ||
          String(t.jenis) === 'setengah3'
            ? String(t.jenis)
            : 'jadi',
        dibeli: Boolean(t.dibeli),
        bundling: Boolean(t.bundling),
        satuan: String(t.satuan ?? 'pcs'),
        cara_hitung: String(t.cara_hitung ?? 'piece') === 'kemasan' ? 'kemasan' : 'piece',
        produk_per_kemasan: Number(t.produk_per_kemasan ?? 0),
        potongan: Array.isArray(t.potongan)
          ? (t.potongan as unknown[]).map((n) => Number(n)).filter((n) => n > 0)
          : [],
      })),
    )
    setIsi(
      (hIsi.data ?? []).map((m: Record<string, unknown>) => ({
        id: String(m.id),
        template_id: String(m.template_id),
        bahan_id: m.bahan_id ? String(m.bahan_id) : '',
        komponen_id: m.komponen_id ? String(m.komponen_id) : '',
        packing_id: m.packing_id ? String(m.packing_id) : '',
        jumlah: Number(m.jumlah ?? 0),
        urutan: Number(m.urutan ?? 1),
        per_kemasan: Number(m.per_kemasan ?? 0),
      })),
    )
    // Tabel pecahan belum tentu ada kalau migrasinya belum dipasang. Wizard tetap terbuka;
    // yang hilang hanya pilihan ukuran potongan, komposisi tetap pakai ukuran utama.
    setSemuaPecahan(
      hPecahan.error
        ? []
        : (hPecahan.data ?? []).map((p: Record<string, unknown>) => ({
            id: String(p.id),
            bahan_id: String(p.bahan_id),
            jumlah_bagian: Number(p.jumlah_bagian ?? 0),
          })),
    )
    setSemuaPecahanP(
      hPecahanP.error
        ? []
        : (hPecahanP.data ?? []).map((p: Record<string, unknown>) => ({
            id: String(p.id),
            packing_id: String(p.packing_id),
            jumlah_bagian: Number(p.jumlah_bagian ?? 0),
          })),
    )
    setRiwayat(
      (hRiwayat.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        tanggal: String(p.tanggal ?? ''),
        dibuat_pada: String(p.dibuat_pada ?? ''),
        template_id: String(p.template_id ?? ''),
        template_nama: String(p.template_nama ?? ''),
        jumlah: Number(p.jumlah ?? 0),
        harga_jual: Number(p.harga_jual ?? 0),
        hpp_buah: Number(p.hpp_buah ?? 0),
        hpp_total: Number(p.hpp_total ?? 0),
        catatan: String(p.catatan ?? ''),
        sumber: String(p.sumber ?? 'buat') === 'beli' ? 'beli' : 'buat',
      })),
    )
    setRiwayatReturn(
      (hReturnHpp.data ?? [])
        .filter((r: Record<string, unknown>) => Boolean(r.hasil_template_id))
        .map((r: Record<string, unknown>) => ({
        tanggal: String(r.tanggal ?? ''),
        dibuat_pada: String(r.dibuat_pada ?? ''),
        hasil_template_id: String(r.hasil_template_id ?? ''),
        hasil_hpp_buah: Number(r.hasil_hpp_buah ?? 0),
        jumlah: Number(r.jumlah ?? 0),
        })),
    )
    setStokJadi(
      (hStok.data ?? []).map((s: Record<string, unknown>) => ({
        template_id: String(s.template_id),
        template_nama: String(s.template_nama ?? ''),
        diproduksi: Number(s.diproduksi ?? 0),
        masuk: Number(s.masuk ?? 0),
        dikirim: Number(s.dikirim ?? 0),
        stok: Number(s.stok ?? 0),
        terpakai: Number(s.terpakai ?? 0),
        stok_minimum: Number(s.stok_minimum ?? 0),
        jenis:
          String(s.jenis) === 'setengah' ||
          String(s.jenis) === 'setengah2' ||
          String(s.jenis) === 'setengah3'
            ? String(s.jenis)
            : 'jadi',
        bundling: Boolean(s.bundling),
      })),
    )
    setStokHarian(
      (hStokHari.data ?? []).map((s: Record<string, unknown>) => ({
        tanggal: String(s.tanggal ?? ''),
        template_id: String(s.template_id),
        template_nama: String(s.template_nama ?? ''),
        diproduksi: Number(s.diproduksi ?? 0),
        masuk: Number(s.masuk ?? 0),
        dikirim: Number(s.dikirim ?? 0),
        terpakai: Number(s.terpakai ?? 0),
        penyesuaian: Number(s.penyesuaian ?? 0),
        dikembalikan: Number(s.dikembalikan ?? 0),
        urai_masuk: Number(s.urai_masuk ?? 0),
        rejeck: Number(s.rejeck ?? 0),
      })),
    )
    // Tabel penyesuaian belum tentu ada kalau migrasi 0038 belum dipasang. Yang hilang hanya
    // riwayat SO di bawah form; sisa halaman tetap terbuka.
    const hSo = await supabase
      .from('penyesuaian_stok_barang')
      .select('id,tanggal,template_id,jumlah,harga,nilai,catatan')
      .order('tanggal', { ascending: false })
    setRiwayatSo(
      hSo.error
        ? []
        : (hSo.data ?? []).map((r: Record<string, unknown>) => ({
            id: String(r.id),
            tanggal: String(r.tanggal ?? ''),
            template_id: String(r.template_id ?? ''),
            jumlah: Number(r.jumlah ?? 0),
            harga: Number(r.harga ?? 0),
            nilai: Number(r.nilai ?? 0),
            catatan: String(r.catatan ?? ''),
          })),
    )
    // Tabel permintaan izin belum tentu ada kalau migrasi 0044 belum dipasang.
    const hIzin = await supabase
      .from('permintaan_ubah_so')
      .select(
        'id,so_id,pemohon_id,aksi,jumlah,harga,tanggal,catatan,lama_jumlah,lama_harga,lama_tanggal,lama_catatan,alasan,status,catatan_keputusan,dibuat_pada',
      )
      .order('dibuat_pada', { ascending: false })
    setPermintaanSo(
      hIzin.error
        ? []
        : (hIzin.data ?? []).map((q: Record<string, unknown>) => ({
            id: String(q.id),
            so_id: String(q.so_id ?? ''),
            pemohon_id: String(q.pemohon_id ?? ''),
            aksi: (q.aksi === 'hapus' ? 'hapus' : 'ubah') as 'ubah' | 'hapus',
            jumlah: Number(q.jumlah ?? 0),
            harga: Number(q.harga ?? 0),
            tanggal: String(q.tanggal ?? ''),
            catatan: String(q.catatan ?? ''),
            lama_jumlah: Number(q.lama_jumlah ?? 0),
            lama_harga: Number(q.lama_harga ?? 0),
            alasan: String(q.alasan ?? ''),
            status: String(q.status ?? 'menunggu'),
            catatan_keputusan: String(q.catatan_keputusan ?? ''),
            dibuat_pada: String(q.dibuat_pada ?? ''),
          })),
    )
    const hNama = await supabase.from('profil').select('id,nama')
    setNamaProfil(
      new Map(
        (hNama.data ?? []).map((p: Record<string, unknown>) => [String(p.id), String(p.nama ?? '')]),
      ),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const petaBahan = useMemo(() => new Map(bahan.map((b) => [b.id, b])), [bahan])
  const petaPacking = useMemo(() => new Map(packing.map((p) => [p.id, p])), [packing])
  const petaStokJadi = useMemo(() => new Map(stokJadi.map((s) => [s.template_id, s])), [stokJadi])
  const labelSisaTemplate = (id: string) => {
    const stok = petaStokJadi.get(id)
    return stok ? ` · sisa ${angka(stok.stok)} buah` : ''
  }
  // Daftar stok yang ikut saring jenis di tab stok barang.
  // Bundling berjenis 'jadi', jadi saringan "Barang jadi" harus melepasnya dan saringan
  // "Bundling" mengambil yang bertanda bundling.
  const stokJadiSaring = useMemo(() => {
    if (saringStok === 'semua') return stokJadi
    if (saringStok === 'bundling') return stokJadi.filter((s) => s.bundling)
    if (saringStok === 'jadi') return stokJadi.filter((s) => s.jenis === 'jadi' && !s.bundling)
    return stokJadi.filter((s) => s.jenis === saringStok)
  }, [stokJadi, saringStok])
  // Bahan barang dan bahan packing punya menu input sendiri, jadi stoknya dibaca dari daftar
  // itu, bukan dari template produksi. Kotak cari ikut menyaring keduanya.
  const bahanStokSaring = useMemo(() => {
    const cari = cariStok.trim().toLowerCase()
    return bahan.filter(
      (b) => !cari || b.nama.toLowerCase().includes(cari) || b.kode.toLowerCase().includes(cari),
    )
  }, [bahan, cariStok])
  const packingStokSaring = useMemo(() => {
    const cari = cariStok.trim().toLowerCase()
    return packing.filter(
      (p) => !cari || p.nama.toLowerCase().includes(cari) || p.kode.toLowerCase().includes(cari),
    )
  }, [packing, cariStok])
  const nilaiBahan = useMemo(
    () => bahanStokSaring.reduce((a, b) => a + nilaiAsetLapisan(b, lapisanBahanPer.get(b.id)), 0),
    [bahanStokSaring, lapisanBahanPer],
  )
  const nilaiPacking = useMemo(
    () =>
      packingStokSaring.reduce((a, p) => a + nilaiAsetLapisan(p, lapisanPackingPer.get(p.id)), 0),
    [packingStokSaring, lapisanPackingPer],
  )
  const stokSiap = useMemo(() => stokJadiSaring.reduce((a, s) => a + s.stok, 0), [stokJadiSaring])

  // Tanggal awal/akhir tabel stock: tombol cepat, atau dua tanggal pilihan sendiri.
  const batasStok = useMemo<[string, string]>(() => {
    if (rentangStok === 'bulan') return [`${hariIni().slice(0, 8)}01`, hariIni()]
    if (rentangStok === 'sendiri') {
      return dariStok <= sampaiStok ? [dariStok, sampaiStok] : [sampaiStok, dariStok]
    }
    return [tanggalHilang(6), hariIni()]
  }, [rentangStok, dariStok, sampaiStok])

  // Riwayat SO mengikuti periode tabel stok, dan total nominalnya jadi angka yang dicocokkan
  // dengan selisih stok di gudang.
  const riwayatSoTampil = useMemo(() => {
    const base = riwayatSo.filter((r) => r.tanggal >= batasStok[0] && r.tanggal <= batasStok[1])
    if (filterSoJenis === 'semua') return base
    return base
  }, [riwayatSo, batasStok, filterSoJenis])
  const totalSo = useMemo(() => riwayatSoTampil.reduce((a, r) => a + r.nilai, 0), [riwayatSoTampil])
  const permintaanMenunggu = useMemo(
    () => permintaanSo.filter((q) => q.status === 'menunggu'),
    [permintaanSo],
  )
  const petaIzin = useMemo(
    () => new Map(permintaanMenunggu.map((q) => [q.so_id, q])),
    [permintaanMenunggu],
  )

  const barisStok = useMemo(() => {
    const cari = cariStok.trim().toLowerCase()
    return stokHarian
      .filter((s) => s.tanggal >= batasStok[0] && s.tanggal <= batasStok[1])
      .filter((s) => {
        if (saringStok === 'semua') return true
        const jenis = petaStokJadi.get(s.template_id)?.jenis ?? 'jadi'
        const bundling = petaStokJadi.get(s.template_id)?.bundling ?? false
        if (saringStok === 'bundling') return bundling
        if (saringStok === 'jadi') return jenis === 'jadi' && !bundling
        return jenis === saringStok
      })
      .filter((s) => !cari || s.template_nama.toLowerCase().includes(cari))
      .sort((a, b) =>
        a.tanggal === b.tanggal
          ? a.template_nama.localeCompare(b.template_nama, 'id')
          : a.tanggal < b.tanggal
            ? 1
            : -1,
      )
  }, [stokHarian, batasStok, cariStok, saringStok, petaStokJadi])

  const totalStok = useMemo(
    () =>
      barisStok.reduce(
        (a, s) => ({
          produksi: a.produksi + s.diproduksi,
          masuk: a.masuk + s.masuk,
          kirim: a.kirim + s.dikirim,
          terpakai: a.terpakai + s.terpakai,
          penyesuaian: a.penyesuaian + s.penyesuaian,
          dikembalikan: a.dikembalikan + s.dikembalikan,
          urai: a.urai + s.urai_masuk,
          rejeck: a.rejeck + s.rejeck,
        }),
        {
          produksi: 0,
          masuk: 0,
          kirim: 0,
          terpakai: 0,
          penyesuaian: 0,
          dikembalikan: 0,
          urai: 0,
          rejeck: 0,
        },
      ),
    [barisStok],
  )

  // Klik judul kolom mengurutkan ulang; tanggal kembali paling atas dengan No.
  const urutStok = useUrut('tanggal', -1)
  const barisStokUrut = useMemo(
    () =>
      urutkan(barisStok, urutStok.urut, {
        tanggal: (s) => s.tanggal,
        produk: [(s) => s.template_nama, (s) => s.tanggal],
        produksi: [(s) => s.diproduksi, (s) => s.template_nama],
        masuk: [(s) => s.masuk, (s) => s.template_nama],
        kirim: [(s) => s.dikirim, (s) => s.template_nama],
        terpakai: [(s) => s.terpakai, (s) => s.template_nama],
        penyesuaian: [(s) => s.penyesuaian, (s) => s.template_nama],
        return: [(s) => s.dikembalikan, (s) => s.template_nama],
        urai: [(s) => s.urai_masuk, (s) => s.template_nama],
        rejeck: [(s) => s.rejeck, (s) => s.template_nama],
      }),
    [barisStok, urutStok.urut],
  )

  // Stok sekarang untuk produk yang sedang dicari, supaya angka periode dan angka gudang
  // bisa dibaca berdampingan.
  const stokCari = useMemo(() => {
    const cari = cariStok.trim().toLowerCase()
    if (!cari) return stokSiap
    return stokJadiSaring
      .filter((s) => s.template_nama.toLowerCase().includes(cari))
      .reduce((a, s) => a + s.stok, 0)
  }, [stokJadiSaring, stokSiap, cariStok])

  // Nama yang diketik belum tentu produk yang ada. Bedanya penting: "belum ada kiriman" dan
  // "produknya tidak ada" sama-sama tabel kosong, tapi yang kedua berarti salah ketik.
  const cariStokAda = useMemo(() => {
    const cari = cariStok.trim().toLowerCase()
    return !cari || stokJadiSaring.some((s) => s.template_nama.toLowerCase().includes(cari))
  }, [stokJadiSaring, cariStok])

  const isiUrut = useCallback(
    (id: string) => isi.filter((m) => m.template_id === id).sort((a, b) => a.urutan - b.urutan),
    [isi],
  )

  // HPP barang stok memakai catatan produksi terbaru atau barang return yang masuk stok.
  const hppTerakhir = useMemo(() => {
    const peta = new Map<string, number>()
    const masuk = [
      ...riwayat.map((p) => ({
        template_id: p.template_id,
        tanggal: p.tanggal,
        dibuat_pada: p.dibuat_pada,
        hpp: p.hpp_buah,
      })),
      ...riwayatReturn.map((r) => ({
        template_id: r.hasil_template_id,
        tanggal: r.tanggal,
        dibuat_pada: r.dibuat_pada,
        hpp: r.hasil_hpp_buah,
      })),
    ].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada))
    for (const p of masuk) {
      if (p.template_id && !peta.has(p.template_id)) peta.set(p.template_id, p.hpp)
    }
    return peta
  }, [riwayat, riwayatReturn])

  // Angka yang sama dengan fun.perlu_bahan() di database: berapa satuan beli yang habis
  // untuk `pakai` produk. Bahan berkemasan memakai ukuran potongan yang dipilih template
  // (kosong = ukuran utama di Daftar Bahan), dikali "kali pakai" (kosong/0 = sekali).
  function perluDari(b: Bahan | undefined, jumlah: number, pakai: number, per: number = 0) {
    if (!b) return 0
    // Potongan berlaku untuk semua bahan: bahan yang dihitung per produk pun bisa dipakai
    // sebagian (mis. 1 lembar triplek untuk 3 produk). Tanpa potongan, hitungannya tetap utuh.
    if (b.cara_hitung === 'kemasan' || per > 0) {
      const kali = jumlah > 0 ? jumlah : 1
      const takaran = per > 0 ? per : b.produk_per_kemasan
      return takaran > 0 ? bulat((pakai * kali) / takaran) : 0
    }
    return jumlah > 0 ? bulat(jumlah * pakai) : 0
  }

  // Perkiraan biaya untuk satu produk di tab template: pecahan aslinya dipakai supaya
  // "1 set untuk 12 produk" terbaca Rp 7.083,33, bukan angka yang dibulatkan.
  function biayaDari(b: Bahan | undefined, jumlah: number, pakai: number, per: number = 0) {
    if (!b || !(pakai > 0)) return 0
    if (b.cara_hitung === 'kemasan' || per > 0) {
      const kali = jumlah > 0 ? jumlah : 1
      const takaran = per > 0 ? per : b.produk_per_kemasan
      return takaran > 0 ? uang(((pakai * kali) / takaran) * b.harga) : 0
    }
    return jumlah > 0 ? uang(jumlah * pakai * b.harga) : 0
  }

  // Biaya yang benar-benar disimpan memakai jumlah terpakai yang sudah dibulatkan ke 3 desimal,
  // sama seperti catat_produksi: 10 produk dari takaran 12 memakai 0,833 set, bukan 10/12 persis.
  function biayaBatch(b: Bahan | undefined, jumlah: number, pakai: number, per: number = 0) {
    if (!b || !(pakai > 0)) return 0
    return uang(perluDari(b, jumlah, pakai, per) * b.harga)
  }

  function lengkapBahan(b: Bahan | undefined, jumlah: number) {
    if (!b) return false
    return b.cara_hitung === 'kemasan' ? b.produk_per_kemasan > 0 && jumlah > 0 : jumlah > 0
  }

  // Bahan packing memakai takaran yang sama seperti di Input Bahan Packing: 1 satuan beli
  // cukup untuk paket_per_kemasan paket. Angkanya boleh berbeda kalau template memilih
  // ukuran potongan sendiri (kolom per).
  function perluPacking(p: Packing | undefined, jumlah: number, pakai: number, per: number = 0) {
    if (!p) return 0
    if (p.cara_hitung === 'kemasan') {
      const kali = jumlah > 0 ? jumlah : 1
      const takaran = per > 0 ? per : p.paket_per_kemasan
      return takaran > 0 ? bulat((pakai * kali) / takaran) : 0
    }
    return jumlah > 0 ? bulat(jumlah * pakai) : 0
  }

  function biayaPacking(p: Packing | undefined, jumlah: number, pakai: number, per: number = 0) {
    if (!p || !(pakai > 0)) return 0
    if (p.cara_hitung === 'kemasan') {
      const kali = jumlah > 0 ? jumlah : 1
      const takaran = per > 0 ? per : p.paket_per_kemasan
      return takaran > 0 ? uang(((pakai * kali) / takaran) * p.harga) : 0
    }
    return jumlah > 0 ? uang(jumlah * pakai * p.harga) : 0
  }

  function lengkapPacking(p: Packing | undefined, jumlah: number) {
    if (!p) return false
    return p.cara_hitung === 'kemasan' ? p.paket_per_kemasan > 0 && jumlah > 0 : jumlah > 0
  }

  // HPP 1 produk dari komposisinya, sama seperti fun.hpp_komponen() di database: baris ½ jadi
  // memakai HPP produksi terakhirnya, kalau belum pernah diproduksi memakai perkiraan resepnya
  // lagi. Sisa dipakai untuk menghentikan komposisi yang melingkar.
  function hppKomponen(id: string, sisa = 10): number {
    let total = 0
    for (const m of isiUrut(id)) {
      if (m.komponen_id) {
        const beku = hppTerakhir.get(m.komponen_id)
        const satuan = beku !== undefined ? beku : sisa > 1 ? hppKomponen(m.komponen_id, sisa - 1) : 0
        // ½ jadi yang dihitung per kemasan: 1 unit melayani N produk, jadi HPP per produk
        // adalah HPP unit dibagi N. Kalau per_kemasan kosong, pakai jumlah per produk seperti biasa.
        const faktor = m.per_kemasan > 0 ? 1 / m.per_kemasan : (m.jumlah > 0 ? m.jumlah : 0)
        total += uang(faktor * satuan)
      } else if (m.packing_id) {
        total += biayaPacking(petaPacking.get(m.packing_id), m.jumlah, 1, m.per_kemasan)
      } else {
        total += biayaDari(petaBahan.get(m.bahan_id), m.jumlah, 1, m.per_kemasan)
      }
    }
    return total
  }

  function hppTemplate(id: string) {
    return hppKomponen(id)
  }

  const petaTemplate = useMemo(() => new Map(daftar.map((t) => [t.id, t])), [daftar])

  // Daftar menurut tab: Proses Barang 1 menampilkan ½ jadi, Proses Barang 2 menampilkan
  // ½ jadi 2, Proses Barang 3 menampilkan ½ jadi 3, Template Barang menampilkan barang jadi.
  // Semuanya tetap dipakai untuk pilihan barang yang dicatat produksinya.
  // Barang jadi yang dibeli tidak punya resep, jadi tidak ikut daftar template: penyusunannya
  // ada di Input Barang Jadi, bukan di wizard komposisi.
  const daftarJadi = useMemo(
    () => daftar.filter((t) => t.jenis === 'jadi' && !t.dibeli && !t.bundling),
    [daftar],
  )
  const daftarBundling = useMemo(() => daftar.filter((t) => t.bundling), [daftar])
  const daftarBeli = useMemo(() => daftar.filter((t) => t.dibeli), [daftar])
  const daftarSetengah = useMemo(() => daftar.filter((t) => t.jenis === 'setengah'), [daftar])
  const daftarSetengah2 = useMemo(() => daftar.filter((t) => t.jenis === 'setengah2'), [daftar])
  const daftarSetengah3 = useMemo(() => daftar.filter((t) => t.jenis === 'setengah3'), [daftar])
  const daftarTab =
    tab === 'proses1'
      ? daftarSetengah
      : tab === 'proses2'
        ? daftarSetengah2
        : tab === 'proses3'
          ? daftarSetengah3
          : daftarJadi

  // Klik judul kolom mengurutkan ulang daftar template; No. mengembalikan nama A-Z.
  const urutTemplate = useUrut('nama')
  const daftarUrut = useMemo(
    () =>
      urutkan(daftarTab, urutTemplate.urut, {
        nama: (t) => t.nama,
        bahan: [(t) => isiUrut(t.id).length, (t) => t.nama],
        hpp: [(t) => hppTemplate(t.id), (t) => t.nama],
      }),
    [daftarTab, isiUrut, petaBahan, urutTemplate.urut],
  )

  // Barang jadi beli juga tersimpan di tabel produksi, tetapi bukan catatan produksi:
  // riwayat di bawah hanya menampilkan hasil buatan sendiri.
  const riwayatTampil = useMemo(() => riwayat.filter((p) => p.sumber !== 'beli'), [riwayat])

  const urutRiwayat = useUrut('tanggal', -1)
  const riwayatUrut = useMemo(
    () =>
      urutkan(riwayatTampil, urutRiwayat.urut, {
        tanggal: (p) => p.tanggal,
        produk: [(p) => p.template_nama, (p) => p.tanggal],
        jumlah: [(p) => p.jumlah, (p) => p.template_nama],
        hpp: [(p) => p.hpp_buah, (p) => p.template_nama],
        jual: [(p) => p.harga_jual, (p) => p.template_nama],
        totalhpp: [(p) => p.hpp_total, (p) => p.template_nama],
        totaljual: [(p) => uang(p.harga_jual * p.jumlah), (p) => p.template_nama],
      }),
    [riwayatTampil, urutRiwayat.urut],
  )

  // Ringkasan per barang: HPP dan harga jual per produk, serta stok yang tersedia sekarang.
  const ringkasanBarang = useMemo(() => {
    const cari = cariStok.trim().toLowerCase()
    return stokJadiSaring
      .filter((s) => !cari || s.template_nama.toLowerCase().includes(cari))
      .map((s) => {
        const beku = hppTerakhir.get(s.template_id)
        return {
          template_id: s.template_id,
          nama: s.template_nama,
          jenis: s.jenis,
          hpp: uang(beku !== undefined ? beku : hppTemplate(s.template_id)),
          jual: petaTemplate.get(s.template_id)?.harga_jual ?? 0,
          dibeli: petaTemplate.get(s.template_id)?.dibeli ?? false,
          bundling: petaTemplate.get(s.template_id)?.bundling ?? false,
          stok: s.stok,
          terpakai: s.terpakai,
          stok_minimum: s.stok_minimum,
        }
      })
  }, [stokJadiSaring, cariStok, hppTerakhir, petaTemplate, isi, petaBahan])

  // Tab stok memisahkan barang buatan sendiri dan barang jadi yang dibeli, karena asal
  // stoknya berbeda walau kolom tabelnya sama.
  const ringkasanProduksi = useMemo(
    () => ringkasanBarang.filter((r) => !r.dibeli && !r.bundling),
    [ringkasanBarang],
  )
  const ringkasanBeli = useMemo(() => ringkasanBarang.filter((r) => r.dibeli), [ringkasanBarang])
  const ringkasanBundling = useMemo(() => ringkasanBarang.filter((r) => r.bundling), [ringkasanBarang])

  // Klik judul kolom mengurutkan tabelnya sendiri; No. mengembalikan nama A-Z.
  const urutProduksi = useUrut('nama')
  const urutBeli = useUrut('nama')
  const urutBundling = useUrut('nama')
  const produksiUrut = useMemo(
    () => urutRingkasanStok(ringkasanProduksi, urutProduksi.urut, dasarNilai),
    [ringkasanProduksi, urutProduksi.urut, dasarNilai],
  )
  const beliUrut = useMemo(
    () => urutRingkasanStok(ringkasanBeli, urutBeli.urut, dasarNilai),
    [ringkasanBeli, urutBeli.urut, dasarNilai],
  )
  const bundlingUrut = useMemo(
    () => urutRingkasanStok(ringkasanBundling, urutBundling.urut, dasarNilai),
    [ringkasanBundling, urutBundling.urut, dasarNilai],
  )

  // Total nilai tiap tabel ikut daftar yang tampil: kalau kotak cari terisi, hanya
  // produk yang cocok yang dihitung.
  const totalNilaiStok = useMemo(
    () => produksiUrut.reduce((a, r) => a + nilaiStok(r, dasarNilai), 0),
    [produksiUrut, dasarNilai],
  )
  const totalNilaiBeli = useMemo(
    () => beliUrut.reduce((a, r) => a + nilaiStok(r, dasarNilai), 0),
    [beliUrut, dasarNilai],
  )
  const totalNilaiBundling = useMemo(
    () => bundlingUrut.reduce((a, r) => a + nilaiStok(r, dasarNilai), 0),
    [bundlingUrut, dasarNilai],
  )

  const kosongProduksi = cariStok.trim()
    ? `Tidak ada produk bernama “${cariStok.trim()}”.`
    : saringStok === 'setengah'
      ? 'Belum ada barang ½ jadi.'
      : saringStok === 'setengah2'
        ? 'Belum ada barang ½ jadi 2.'
        : saringStok === 'setengah3'
          ? 'Belum ada barang ½ jadi 3.'
          : saringStok === 'bundling'
            ? 'Belum ada bundling. Susun dulu di tab Bundling.'
            : 'Belum ada barang jadi hasil produksi.'
  const kosongBundling = cariStok.trim()
    ? `Tidak ada bundling bernama “${cariStok.trim()}”.`
    : 'Belum ada bundling. Susun dulu di tab Bundling.'

  // Isi bundling hanya barang jadi: hasil Template Barang dan barang jadi beli. Bundling
  // lain tidak ditawarkan supaya tidak ada paket di dalam paket.

  const kosongBeli = cariStok.trim()
    ? `Tidak ada barang beli bernama “${cariStok.trim()}”.`
    : saringStok === 'jadi' || saringStok === 'semua'
      ? 'Belum ada barang jadi yang dibeli. Catat barangnya di Input Barang Jadi.'
      : 'Tidak ada barang beli pada saringan ini.'

  // ---------- wizard template ----------

  const daftarKategori = useMemo(() => {
    const set = new Set(bahan.map((b) => b.kategori).filter(Boolean))
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [bahan])

  const daftarKategoriP = useMemo(() => {
    const set = new Set(packing.map((p) => p.kategori).filter(Boolean))
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [packing])

  // Ukuran potongan lain tiap bahan, urut dari kecil, untuk pilihan di wizard dan pratinjau.
  const pecahanPer = useMemo(() => {
    const peta = new Map<string, number[]>()
    for (const p of semuaPecahan) {
      const isi = peta.get(p.bahan_id)
      if (isi) isi.push(p.jumlah_bagian)
      else peta.set(p.bahan_id, [p.jumlah_bagian])
    }
    for (const isi of peta.values()) isi.sort((a, b) => a - b)
    return peta
  }, [semuaPecahan])

  const pecahanPerP = useMemo(() => {
    const peta = new Map<string, number[]>()
    for (const p of semuaPecahanP) {
      const isi = peta.get(p.packing_id)
      if (isi) isi.push(p.jumlah_bagian)
      else peta.set(p.packing_id, [p.jumlah_bagian])
    }
    for (const isi of peta.values()) isi.sort((a, b) => a - b)
    return peta
  }, [semuaPecahanP])

  // Satuan yang sudah dipakai di data lain, untuk pilihan cepat di form ½ jadi.
  const saranSatuanT = useMemo(() => {
    const hasil = new Set<string>()
    for (const b of bahan) if (b.satuan.trim()) hasil.add(b.satuan.trim())
    for (const p of packing) if (p.satuan.trim()) hasil.add(p.satuan.trim())
    for (const t of daftar) if (t.satuan.trim()) hasil.add(t.satuan.trim())
    return [...hasil]
  }, [bahan, packing, daftar])

  // Pilihan ukuran potongan tiap barang ½ jadi yang dipakai sebagai komponen.
  const pecahanPerT = useMemo(() => {
    const peta = new Map<string, number[]>()
    for (const t of daftar) {
      if (t.cara_hitung !== 'kemasan' || !(t.produk_per_kemasan > 0)) continue
      peta.set(
        t.id,
        [...new Set([t.produk_per_kemasan, ...t.potongan].filter((n) => n > 0))].sort((a, b) => a - b),
      )
    }
    return peta
  }, [daftar])

  const sudahSusun = useMemo(() => new Set(susun.map(susunKunci)), [susun])

  const calonList = useMemo(
    () =>
      kategori
        ? bahan.filter(
            (b) =>
              b.kategori === kategori &&
              !sudahSusun.has(kunciBahan(b.id)) &&
              (jenisTab === 'setengah'
                ? b.pakai_p1
                : jenisTab === 'setengah2'
                  ? b.pakai_p2
                  : jenisTab === 'setengah3'
                    ? b.pakai_p3
                    : true),
          )
        : [],
    [bahan, kategori, sudahSusun, jenisTab],
  )

  const calonPList = useMemo(
    () =>
      kategoriP
        ? packing.filter((p) => p.kategori === kategoriP && !sudahSusun.has(kunciPacking(p.id)))
        : [],
    [packing, kategoriP, sudahSusun],
  )

  // Klik judul kolom mengurutkan ulang tiap tabel wizard; No. mengembalikan urutan awal.
  const urutCalon = useUrut('nama')
  const calonUrut = useMemo(
    () =>
      urutkan(calonList, urutCalon.urut, {
        nama: (b) => b.nama,
        harga: [(b) => b.harga, (b) => b.nama],
        stok: [(b) => b.kuantitas, (b) => b.nama],
      }),
    [calonList, urutCalon.urut],
  )

  const urutCalonP = useUrut('nama')
  const calonPUrut = useMemo(
    () =>
      urutkan(calonPList, urutCalonP.urut, {
        nama: (b) => b.nama,
        harga: [(b) => b.harga, (b) => b.nama],
        stok: [(b) => b.kuantitas, (b) => b.nama],
      }),
    [calonPList, urutCalonP.urut],
  )

  // Template yang boleh dijadikan komponen mengikuti tingkat tab: Proses Barang 2 memakai
  // ½ jadi, Proses Barang 3 memakai ½ jadi 2, Template Barang memakai ½ jadi 3. Barang jadi
  // yang dibeli boleh masuk mulai Proses Barang 2 karena rantainya berhenti di situ. Barang
  // jadi hasil produksi sendiri tidak ditampilkan karena trigger database menolaknya: ia
  // hasil akhir, bukan komponen. Diri sendiri dan template yang (bertingkat) memakai
  // template ini juga tidak ditampilkan, supaya komposisi tidak pernah melingkar.
  const kandidatKomponen = useMemo(() => {
    const asal =
      jenisTab === 'setengah2'
        ? [...daftarSetengah, ...daftarBeli]
        : jenisTab === 'setengah3'
          ? [...daftarSetengah2, ...daftarBeli]
          : jenisTab === 'jadi'
            ? [...daftarSetengah3, ...daftarBeli]
            : []
    if (!ubahT) return asal
    const terlarang = new Set<string>([ubahT])
    let tumbuh = true
    while (tumbuh) {
      tumbuh = false
      for (const m of isi) {
        if (m.komponen_id && terlarang.has(m.komponen_id) && !terlarang.has(m.template_id)) {
          terlarang.add(m.template_id)
          tumbuh = true
        }
      }
    }
    return asal.filter((t) => !terlarang.has(t.id))
  }, [jenisTab, daftarSetengah, daftarSetengah2, daftarSetengah3, daftarBeli, isi, ubahT])

  const kandidatUrut = useMemo(
    () =>
      kandidatKomponen
        .filter((t) => !sudahSusun.has(kunciKomponen(t.id)))
        .map((t) => {
          const beku = hppTerakhir.get(t.id)
          return {
            t,
            hpp: uang(beku !== undefined ? beku : hppKomponen(t.id, 10)),
            stok: petaStokJadi.get(t.id)?.stok ?? 0,
          }
        })
        .sort((a, b) => a.t.nama.localeCompare(b.t.nama, 'id')),
    [kandidatKomponen, sudahSusun, hppTerakhir, petaStokJadi, isiUrut, petaBahan],
  )

  // Kotak cari hanya menyaring yang belum masuk komposisi, jadi barang yang sudah dipilih
  // tetap tidak muncul lagi walau namanya cocok.
  const kandidatCari = useMemo(() => {
    const cari = cariKomponen.trim().toLowerCase()
    if (!cari) return kandidatUrut
    return kandidatUrut.filter(({ t }) => t.nama.toLowerCase().includes(cari))
  }, [kandidatUrut, cariKomponen])

  const posisiSusun = useMemo(() => new Map(susun.map((s, i) => [susunKunci(s), i])), [susun])
  // Nama baris komposisi: komponen ½ jadi dari daftar template, packing dari Input Bahan
  // Packing, bahan dari Daftar Bahan.
  const namaSusun = (s: Susun) =>
    s.komponen_id
      ? petaTemplate.get(s.komponen_id)?.nama ?? '½ jadi terhapus'
      : s.packing_id
        ? petaPacking.get(s.packing_id)?.nama ?? 'Packing terhapus'
        : petaBahan.get(s.bahan_id)?.nama ?? 'Bahan terhapus'
  const hppSatuanSusun = (s: Susun) => {
    if (!s.komponen_id) return 0
    const beku = hppTerakhir.get(s.komponen_id)
    return beku !== undefined ? beku : hppKomponen(s.komponen_id)
  }
  // Harga satuan yang tampil di kolom Harga: HPP beku untuk ½ jadi, harga beli untuk bahan.
  const hargaSusun = (s: Susun) =>
    s.komponen_id
      ? hppSatuanSusun(s)
      : s.packing_id
        ? petaPacking.get(s.packing_id)?.harga ?? 0
        : petaBahan.get(s.bahan_id)?.harga ?? 0
  // Biaya untuk 1 produk, angka yang sama dengan yang nanti dihitung database.
  const biayaSusun = (s: Susun) =>
    s.komponen_id
      ? uang(s.jumlah * hppSatuanSusun(s))
      : s.packing_id
        ? biayaPacking(petaPacking.get(s.packing_id), s.jumlah, 1, s.per)
        : biayaDari(petaBahan.get(s.bahan_id), s.jumlah, 1, s.per)
  const sisaSusun = (s: Susun) =>
    s.komponen_id
      ? petaStokJadi.get(s.komponen_id)?.stok ?? 0
      : s.packing_id
        ? petaPacking.get(s.packing_id)?.kuantitas ?? 0
        : petaBahan.get(s.bahan_id)?.kuantitas ?? 0
  const kaliSusun = (s: Susun) => {
    if (s.komponen_id) return 1
    const cara = s.packing_id
      ? petaPacking.get(s.packing_id)?.cara_hitung
      : petaBahan.get(s.bahan_id)?.cara_hitung
    return cara === 'kemasan' ? s.jumlah : 1
  }

  const urutSusun = useUrut('urutan')
  const susunUrut = useMemo(
    () =>
      urutkan(susun, urutSusun.urut, {
        urutan: (s) => posisiSusun.get(susunKunci(s)) ?? 0,
        bahan: [namaSusun, (s) => posisiSusun.get(susunKunci(s)) ?? 0],
        butuh: [(s) => s.jumlah, namaSusun],
        kali: [kaliSusun, namaSusun],
        harga: [hargaSusun, namaSusun],
        biaya: [biayaSusun, namaSusun],
        sisa: [sisaSusun, namaSusun],
      }),
    [susun, petaBahan, petaPacking, petaTemplate, petaStokJadi, posisiSusun, urutSusun.urut, hppTerakhir, isiUrut],
  )

  const susunSah =
    susun.length > 0 &&
    susun.every((s) =>
      s.komponen_id
        ? s.jumlah > 0
        : s.packing_id
          ? lengkapPacking(petaPacking.get(s.packing_id), s.jumlah)
          : lengkapBahan(petaBahan.get(s.bahan_id), s.jumlah),
    )
  const hppSiap = uang(susun.reduce((a, s) => a + biayaSusun(s), 0))
  const nSusunBahan = susun.filter((s) => !s.komponen_id && !s.packing_id).length
  const nSusunP = susun.filter((s) => s.packing_id).length
  const nSusunK = susun.length - nSusunBahan - nSusunP

  function centangBahan(id: string, aktif: boolean) {
    setCentang((lama) => {
      const baru = { ...lama }
      if (aktif) {
        // Bahan berkemasan mulai dari 1 kali pakai; angkanya boleh dinaikkan kalau satu
        // produk menghabiskan lebih dari sekali (mis. lem dua lapis).
        if (!baru[id]) baru[id] = '1'
      } else {
        delete baru[id]
      }
      return baru
    })
    if (!aktif) {
      setCentangPer((lamaPer) => {
        const bersih = { ...lamaPer }
        delete bersih[id]
        return bersih
      })
    }
  }

  function centangKomponen(id: string, aktif: boolean) {
    const t = petaTemplate.get(id)
    const kemasan = t !== undefined && t.cara_hitung === 'kemasan' && t.produk_per_kemasan > 0
    setCentangK((lama) => {
      const baru = { ...lama }
      if (aktif) {
        if (!baru[id]) baru[id] = kemasan ? angka(t!.produk_per_kemasan) : '1'
      } else {
        delete baru[id]
      }
      return baru
    })
    setCentangKCara((lama) => {
      const baru = { ...lama }
      if (aktif) {
        if (!baru[id]) baru[id] = kemasan ? 'kemasan' : 'produk'
      } else {
        delete baru[id]
      }
      return baru
    })
  }

  function centangPacking(id: string, aktif: boolean) {
    setCentangP((lama) => {
      const baru = { ...lama }
      if (aktif) {
        if (!baru[id]) baru[id] = '1'
      } else {
        delete baru[id]
      }
      return baru
    })
    if (!aktif) {
      setCentangPPer((lamaPer) => {
        const bersih = { ...lamaPer }
        delete bersih[id]
        return bersih
      })
    }
  }

  function kunciPilihan() {
    const tercentang = Object.keys(centang)
    if (!tercentang.length) return setPesan({ nada: 'salah', teks: 'Centang dulu bahan yang mau dipakai.' })
    const belum = tercentang.filter((id) => !lengkapBahan(petaBahan.get(id), numerik(centang[id]) || 0))
    if (belum.length) {
      return setPesan({
        nada: 'salah',
        teks:
          `Angka ${belum.map((id) => petaBahan.get(id)?.nama ?? id).join(', ')} belum lengkap. ` +
          'Bahan per produk: tulis butuh untuk 1 produk. Bahan per kemasan: isi takarannya di Daftar Bahan, lalu tulis kali pakainya.',
      })
    }
    const baru = tercentang
      .filter((id) => !sudahSusun.has(kunciBahan(id)))
      .map((id) => ({
        bahan_id: id,
        komponen_id: '',
        packing_id: '',
        jumlah: bulat(numerik(centang[id])),
        teks: centang[id],
        per: centangPer[id] ?? 0,
      }))
    setSusun((lama) => [...lama, ...baru])
    setCentang({})
    setCentangPer({})
    setKategori('')
    setPesan({ nada: 'ok', teks: `${baru.length} bahan masuk komposisi. Pilih kategori lain kalau masih ada.` })
  }

  // Label tingkat komponen yang sedang dipilih di wizard: Proses Barang 2 memakai ½ jadi,
  // Proses Barang 3 memakai ½ jadi 2, Template Barang memakai ½ jadi 3.
  const labelTingkatKomponen =
    jenisTab === 'setengah2' ? 'P1' : jenisTab === 'setengah3' ? 'P2' : jenisTab === 'jadi' ? 'P3' : 'P1'

  // Ringkasan isi komposisi untuk chip dan pesan; bagian yang nol tidak disebut.
  const teksSusun = [
    nSusunBahan > 0 ? `${nSusunBahan} bahan` : '',
    nSusunP > 0 ? `${nSusunP} packing` : '',
    nSusunK > 0 ? `${nSusunK} ${labelTingkatKomponen}` : '',
  ]
    .filter(Boolean)
    .join(' + ')

  function kunciPilihanK() {
    const tercentang = Object.keys(centangK)
    if (!tercentang.length) return setPesan({ nada: 'salah', teks: `Centang dulu ${labelTingkatKomponen} yang mau dipakai.` })
    const belum = tercentang.filter((id) => !(numerik(centangK[id]) > 0))
    if (belum.length) {
      return setPesan({
        nada: 'salah',
        teks: `Jumlah ${belum.map((id) => petaTemplate.get(id)?.nama ?? id).join(', ')} belum diisi. Tulis butuh untuk 1 produk atau 1 unit untuk berapa produk.`,
      })
    }
    const baru = tercentang
      .filter((id) => !sudahSusun.has(kunciKomponen(id)))
      .map((id) => {
        const cara = centangKCara[id] ?? 'produk'
        const n = numerik(centangK[id])
        return {
          bahan_id: '',
          komponen_id: id,
          packing_id: '',
          jumlah: n > 0 ? (cara === 'kemasan' ? 1 / n : n) : 0,
          teks: centangK[id],
          per: cara === 'kemasan' ? n : 0,
          caraKomponen: cara,
        }
      })
    setSusun((lama) => [...lama, ...baru])
    setCentangK({})
    setCentangKCara({})
    setPesan({ nada: 'ok', teks: `${baru.length} barang ${labelTingkatKomponen} masuk komposisi.` })
  }

  // Bahan packing dipilih dari Input Bahan Packing, bukan dari Daftar Bahan. Takarannya
  // dibaca sama seperti di sana: 1 satuan beli cukup untuk paket_per_kemasan paket.
  function kunciPilihanP() {
    const tercentang = Object.keys(centangP)
    if (!tercentang.length) return setPesan({ nada: 'salah', teks: 'Centang dulu bahan packing yang mau dipakai.' })
    const belum = tercentang.filter((id) => !lengkapPacking(petaPacking.get(id), numerik(centangP[id]) || 0))
    if (belum.length) {
      return setPesan({
        nada: 'salah',
        teks:
          `Angka ${belum.map((id) => petaPacking.get(id)?.nama ?? id).join(', ')} belum lengkap. ` +
          'Packing per paket: tulis butuh untuk 1 produk. Packing per kemasan: isi takarannya di Input Bahan Packing, lalu tulis kali pakainya.',
      })
    }
    const baru = tercentang
      .filter((id) => !sudahSusun.has(kunciPacking(id)))
      .map((id) => ({
        bahan_id: '',
        komponen_id: '',
        packing_id: id,
        jumlah: bulat(numerik(centangP[id])),
        teks: centangP[id],
        per: centangPPer[id] ?? 0,
      }))
    setSusun((lama) => [...lama, ...baru])
    setCentangP({})
    setCentangPPer({})
    setKategoriP('')
    // Packing yang sama dipakai di resep dan di Format Paket akan memotong stok dua kali waktu
    // kirim, dan biayanya ikut terhitung dua kali. Tidak diblokir karena kadang packing memang
    // disiapkan di produksi lalu di kirim cuma dilabeli; pemakainya yang diberi tahu.
    const ganda = baru
      .filter((s) => s.packing_id && packingFormat.has(s.packing_id))
      .map((s) => petaPacking.get(s.packing_id)?.nama ?? 'bahan packing')
    setPesan(
      ganda.length
        ? {
            nada: 'awas',
            teks:
              `${baru.length} bahan packing masuk komposisi. ${ganda.join(', ')} juga dipakai di Format Paket, ` +
              'jadi stok dan biayanya nanti terpotong dua kali. Kalau barangnya sudah dipaket di sini, keluarkan packing itu dari Format Paket.',
          }
        : { nada: 'ok', teks: `${baru.length} bahan packing masuk komposisi. Pilih kategori lain kalau masih ada.` },
    )
  }

  function ubahSusun(id: string, perubahan: Partial<Susun>) {
    setSusun((lama) => lama.map((s) => (susunKunci(s) === id ? { ...s, ...perubahan } : s)))
  }

  // Ganti cara hitung baris ½ jadi tanpa mengubah jumlah sebenarnya: angka yang ditampilkan
  // ikut dibalik, jadi 2 unit per produk menjadi "1 unit untuk 0,5 produk" (dan sebaliknya).
  function ubahCaraKomponen(id: string, cara: 'produk' | 'kemasan') {
    setSusun((lama) =>
      lama.map((s) => {
        if (susunKunci(s) !== id || !s.komponen_id) return s
        const j = s.jumlah
        const teks = !(j > 0) ? '1' : cara === 'kemasan' ? angka(bulat(1 / j)) : angka(j)
        return { ...s, caraKomponen: cara, teks, per: cara === 'kemasan' ? numerik(teks) : 0 }
      }),
    )
  }

  function keluarSusun(id: string) {
    setSusun((lama) => lama.filter((s) => susunKunci(s) !== id))
  }

  function resetWizard() {
    setFormT(KOSONG_T)
    setPotonganT([])
    setUbahT(null)
    setKategori('')
    setKategoriP('')
    setCentang({})
    setCentangPer({})
    setCentangP({})
    setCentangPPer({})
    setCentangK({})
    setCentangKCara({})
    setCariKomponen('')
    setSusun([])
  }

  // Pindah antar tab wizard membatalkan komposisi yang belum disimpan: jenis template
  // mengikuti tab, jadi draf dari tab lain tidak boleh terus menempel dan tersimpan dengan
  // jenis yang salah.
  const TAB_WIZARD: TabProduksi[] = ['proses1', 'proses2', 'proses3', 'template']
  function pindahTab(t: TabProduksi) {
    if (t !== tab && TAB_WIZARD.includes(t) && TAB_WIZARD.includes(tab)) {
      if (susun.length > 0 || formT.nama.trim() !== '' || ubahT !== null) {
        resetWizard()
        setPesan({ nada: 'salah', teks: 'Komposisi yang belum disimpan dibatalkan karena pindah tab.' })
      }
    }
    // Kotak cari ikut dikosongkan: daftar di tab lain berisi barang yang berbeda, jadi
    // ketikan tab sebelumnya justru menyembunyikan semua pilihan.
    if (t !== tab) setCariKomponen('')
    setTab(t)
  }

  async function buatTemplate(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const nama = formT.nama.trim()
    const stokMinimum = formT.stok_minimum.trim() ? numerik(formT.stok_minimum) : 0
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama template belum diisi.' })
    if (!Number.isFinite(stokMinimum) || stokMinimum < 0) {
      return setPesan({ nada: 'salah', teks: 'Stok minimum harus angka dan tidak minus.' })
    }
    const p1p2 = jenisTab === 'setengah' || jenisTab === 'setengah2'
    const satuan = samakanSatuan(formT.satuan)
    const cara = formT.cara_hitung === 'kemasan' ? 'kemasan' : 'piece'
    const perKemasan =
      cara === 'kemasan' && formT.produk_per_kemasan.trim() ? numerik(formT.produk_per_kemasan) : 0
    if (p1p2 && !satuan) {
      return setPesan({ nada: 'salah', teks: 'Satuan barang belum diisi.' })
    }
    if (p1p2 && cara === 'kemasan' && !(perKemasan > 0)) {
      return setPesan({
        nada: 'salah',
        teks: `Isi 1 ${satuan || 'satuan'} untuk berapa produk.`,
      })
    }
    const potongan =
      p1p2 && cara === 'kemasan'
        ? [
            ...new Set(
              potonganT
                .map((v) => numerik(v))
                .filter((n) => n > 0 && n !== perKemasan),
            ),
          ].sort((a, b) => a - b)
        : []
    if (!susun.length) {
      return setPesan({
        nada: 'salah',
        teks:
          jenisTab === 'setengah'
            ? 'Belum ada komposisi. Centang bahan atau packing, lalu tekan Pilih.'
            : jenisTab === 'setengah2'
              ? 'Belum ada komposisi. Centang bahan, packing, atau ½ jadi, lalu tekan Pilih.'
              : jenisTab === 'setengah3'
                ? 'Belum ada komposisi. Centang bahan, packing, atau ½ jadi 2, lalu tekan Pilih.'
                : 'Belum ada komposisi. Centang bahan, packing, atau ½ jadi 3, lalu tekan Pilih.',
      })
    }
    if (!susunSah) {
      return setPesan({
        nada: 'salah',
        teks: 'Ada komposisi yang angkanya belum lengkap: butuh per 1 produk, atau takaran di Daftar Bahan.',
      })
    }

    const ubah = ubahT
    // Bahan berkemasan menyimpan angka kali pakai di kolom jumlah (kosong/0 dibaca database
    // sebagai sekali) dan ukuran potongan di kolom per_kemasan (kosong/0 dibaca database
    // sebagai ukuran utama di Daftar Bahan / Input Bahan Packing). Baris lama yang kolomnya
    // null ikut ditulis null, bukan 0, supaya CHECK database tidak menolaknya dan komposisi
    // lama tetap utuh. Draf wizard membawa ukurannya di `per`, baris tersimpan di
    // `per_kemasan`. Baris ½ jadi hanya punya komponen_id dan jumlah; pilihan Cara pakai-nya
    // disimpan di per_kemasan (N pada "1 unit untuk N produk", null untuk per produk). Kolom
    // bahan dan packing dibiarkan null; baris packing hanya punya packing_id. Tepat satu sumber
    // per baris.
    const barisIsi = (
      s: {
        bahan_id: string
        komponen_id: string
        packing_id?: string
        jumlah: number
        per?: number
        per_kemasan?: number
      },
      i: number,
    ) => {
      const per = s.per ?? s.per_kemasan ?? 0
      if (s.komponen_id) {
        return {
          bahan_id: null,
          komponen_id: s.komponen_id,
          packing_id: null,
          jumlah: s.jumlah > 0 ? s.jumlah : null,
          per_kemasan: per > 0 ? per : null,
          urutan: i + 1,
        }
      }
      if (s.packing_id) {
        return {
          bahan_id: null,
          komponen_id: null,
          packing_id: s.packing_id,
          jumlah: s.jumlah > 0 ? s.jumlah : null,
          per_kemasan: per > 0 ? per : null,
          urutan: i + 1,
        }
      }
      return {
        bahan_id: s.bahan_id,
        komponen_id: null,
        packing_id: null,
        jumlah: s.jumlah > 0 ? s.jumlah : null,
        per_kemasan: per > 0 ? per : null,
        urutan: i + 1,
      }
    }
    const baris = susun.map(barisIsi)
    const nilai = {
      nama,
      catatan: formT.catatan.trim(),
      jenis: jenisTab,
      stok_minimum: stokMinimum,
      ...(p1p2
        ? {
            satuan,
            cara_hitung: cara,
            produk_per_kemasan: cara === 'kemasan' ? perKemasan : 0,
            potongan,
          }
        : {}),
    }
    if (ubah && !izinMaster(peran)) {
      setMinta({
        tabel: 'template',
        barisId: ubah,
        aksi: 'ubah',
        usulan: { ...nilai, komposisi: baris },
        ringkas: `${namaWizard} “${nama}”`,
        judul: 'Minta izin mengubah template',
      })
      setPesan(null)
      return
    }
    let id = ubah ?? ''
    let galat: string | null = null
    let ganda = false

    setSibuk(true)
    setPesan(null)

    if (ubah) {
      const { error } = await supabase.from('template').update(nilai).eq('id', ubah)
      if (error) {
        galat = pesanGalat(error)
        ganda = error.code === '23505'
      }
    } else {
      const { data, error } = await supabase.from('template').insert(nilai).select('id').single()
      if (error) {
        galat = pesanGalat(error)
        ganda = error.code === '23505'
      } else if (data?.id) {
        id = String(data.id)
      }
    }

    if (!galat && id) {
      const baru = baris.map((b) => ({ ...b, template_id: id }))
      if (ubah) {
        // Komposisi ditulis ulang, bukan disisipkan di samping yang lama. Karena itu bekal lama
        // disimpan dulu: kalau sisipan gagal setelah hapusan jalan, template tidak boleh
        // tinggal tanpa bahan sama sekali.
        const lama = isiUrut(ubah).map(barisIsi)
        const { error } = await supabase.from('template_bahan').delete().eq('template_id', ubah)
        if (error) galat = pesanGalat(error)
        if (!galat) {
          const { error: masuk } = await supabase.from('template_bahan').insert(baru)
          if (masuk) {
            galat = pesanGalat(masuk)
            const { error: pulih } = await supabase
              .from('template_bahan')
              .insert(lama.map((b) => ({ ...b, template_id: id })))
            galat += pulih
              ? ' Komposisi bahan lama juga gagal dikembalikan, buka template ini dan tulis bahan-bahannya lagi.'
              : ' Komposisi bahan lama sudah dikembalikan.'
          }
        }
      } else {
        const { error } = await supabase.from('template_bahan').insert(baru)
        if (error) galat = pesanGalat(error)
      }
    }

    setSibuk(false)
    if (galat) {
      return setPesan({
        nada: 'salah',
        teks: ganda ? `Template “${nama}” sudah ada.` : `Template gagal disimpan: ${galat}`,
      })
    }

    // muat() sudah menampilkan galatnya sendiri; pesan "tersimpan" tidak boleh menimpanya,
    // kalau tidak layar bisa terlihat sukses padahal daftarnya tidak terisi ulang.
    const terisi = await muat()
    if (!terisi) return
    resetWizard()
    setPesan({
      nada: 'ok',
      teks: ubah
        ? `Template “${nama}” diperbarui: ${teksSusun}, HPP 1 produk Rp.${angka(hppSiap)}.`
        : `Template “${nama}” dibuat dengan ${teksSusun}. HPP 1 produk Rp.${angka(hppSiap)}.`,
    })
  }

  async function hapusTemplate(t: Template) {
    if (sibuk) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'template',
        barisId: t.id,
        aksi: 'hapus',
        ringkas: `template “${t.nama}”`,
        judul: 'Minta izin menghapus template',
      })
      return
    }
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('template').delete().eq('id', t.id)
    if (error) {
      setSibuk(false)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Template “${t.nama}” masih terpakai: sudah punya catatan produksi, tercatat di Data Pengiriman, atau dipakai sebagai komponen di template lain.`,
          t.nama,
        ),
      })
    }
    if (ubahT === t.id) resetWizard()
    // Form Catat produksi bisa sedang menunjuk template ini. Kalau tidak dilepas, angka yang
    // tersisa di layar membuat tombolnya tetap bisa ditekan untuk barang yang sudah dihapus.
    if (barisCatat.some((b) => b.template_id === t.id)) {
      setBarisCatat((lama) =>
        lama.map((b) =>
          b.template_id === t.id ? { ...b, template_id: '', harga_jual: '', jumlah: '' } : b,
        ),
      )
    }
    const berhasil = await muat()
    setSibuk(false)
    if (!berhasil) return
    setPesan({ nada: 'ok', teks: `Template “${t.nama}” dihapus.` })
  }

  function mulaiUbahTemplate(t: Template) {
    setUbahT(t.id)
    setKategori('')
    setKategoriP('')
    setCentang({})
    setCentangPer({})
    setCentangP({})
    setCentangPPer({})
    setCentangK({})
    setCentangKCara({})
    setFormT({
      nama: t.nama,
      catatan: t.catatan,
      stok_minimum: angka(t.stok_minimum),
      satuan: t.satuan,
      cara_hitung: t.cara_hitung,
      produk_per_kemasan: t.produk_per_kemasan > 0 ? angka(t.produk_per_kemasan) : '',
    })
    setPotonganT(t.potongan.map((n) => angka(n)))
    setSusun(
      isiUrut(t.id).map((m) => {
        if (m.komponen_id) {
          const jumlah = m.jumlah > 0 ? m.jumlah : 1
          // Pilihan Cara pakai disimpan di per_kemasan: angkanya N pada "1 unit untuk N produk".
          // Baris lama yang belum punya pilihan dibaca sebagai per produk (jumlah per produk).
          const kemasan = m.per_kemasan > 0
          return {
            bahan_id: '',
            komponen_id: m.komponen_id,
            packing_id: '',
            jumlah,
            teks: kemasan ? angka(m.per_kemasan) : angka(jumlah),
            per: kemasan ? m.per_kemasan : 0,
            caraKomponen: kemasan ? ('kemasan' as const) : ('produk' as const),
          }
        }
        if (m.packing_id) {
          const kemasan = petaPacking.get(m.packing_id)?.cara_hitung === 'kemasan'
          const jumlah = kemasan && !(m.jumlah > 0) ? 1 : m.jumlah
          return {
            bahan_id: '',
            komponen_id: '',
            packing_id: m.packing_id,
            jumlah,
            teks: angka(jumlah),
            per: m.per_kemasan,
          }
        }
        const kemasan = petaBahan.get(m.bahan_id)?.cara_hitung === 'kemasan'
        const jumlah = kemasan && !(m.jumlah > 0) ? 1 : m.jumlah
        return {
          bahan_id: m.bahan_id,
          komponen_id: '',
          packing_id: '',
          jumlah,
          teks: angka(jumlah),
          per: m.per_kemasan,
        }
      }),
    )
    setPesan(null)
  }

  // Baris tabel boleh dipakai untuk membuka template, tapi tidak boleh menimpa komposisi yang
  // masih ditulis: seluruh angka yang belum disimpan hilang kalau itu dibiarkan.
  function bukaTemplateAman(t: Template) {
    if (t.id === ubahT) return
    if (susun.length > 0) {
      setPesan({
        nada: 'salah',
        teks: `Komposisi template “${formT.nama.trim() || 'tanpa nama'}” belum disimpan. Tekan Simpan dulu, atau Batal kalau mau pindah ke template “${t.nama}”.`,
      })
      return
    }
    mulaiUbahTemplate(t)
  }

  // ---------- catat produksi ----------
  // Harga jual sudah diketahui pemilik per produk, jadi isiannya langsung terisi saat
  // template dipilih, bukan diketik ulang tiap kali produksi.
  function ubahBarisCatat(kunci: number, ubahan: Partial<BarisCatat>) {
    setBarisCatat((lama) => lama.map((b) => (b.kunci === kunci ? { ...b, ...ubahan } : b)))
  }

  function pilihTemplateCatat(kunci: number, id: string) {
    const t = daftar.find((x) => x.id === id)
    ubahBarisCatat(kunci, {
      template_id: id,
      harga_jual: t && t.harga_jual > 0 ? angka(t.harga_jual) : '',
    })
  }

  function tambahBarisCatat() {
    const kunci = ++kunciBarisCatat.current
    setBarisCatat((lama) => [
      ...lama,
      { kunci, template_id: '', tanggal: hariIni(), jumlah: '', harga_jual: '', catatan: '' },
    ])
  }

  function hapusBarisCatat(kunci: number) {
    setBarisCatat((lama) => (lama.length > 1 ? lama.filter((b) => b.kunci !== kunci) : lama))
    setIsiTerbuka((lama) => {
      if (!lama.has(kunci)) return lama
      const baru = new Set(lama)
      baru.delete(kunci)
      return baru
    })
  }

  function bukaTutupIsi(kunci: number) {
    setIsiTerbuka((lama) => {
      const baru = new Set(lama)
      if (baru.has(kunci)) baru.delete(kunci)
      else baru.add(kunci)
      return baru
    })
  }

  // Hitungan satu baris Catat produksi. Rumusnya sama dengan catat_produksi: HPP dari komposisi
  // per tingkat, stok ½ jadi dan packing ikut diperiksa, harga jual diisi dari template.
  function hitungPratinjau(template_id: string, jumlahTeks: string, hargaJualTeks: string) {
    const ketik = numerik(jumlahTeks)
    // Jumlah produk harus utuh; angka pecahan sengaja tidak dibulatkan diam-diam supaya
    // layar tidak menampilkan hitungan yang berbeda dari yang akan disimpan.
    const pakai = Number.isInteger(ketik) && ketik > 0 ? ketik : 0
    const isi = template_id ? isiUrut(template_id) : []
    const baris = isi.map((m) => {
      if (m.komponen_id) {
        // ½ jadi dihitung utuh per produk: butuh = jumlah komposisi dikali jumlah produk,
        // dan HPP-nya dari produksi terakhir ½ jadi itu.
        const beku = hppTerakhir.get(m.komponen_id)
        const satuan = beku !== undefined ? beku : hppKomponen(m.komponen_id, 10)
        const perlu = bulat((m.jumlah > 0 ? m.jumlah : 1) * pakai)
        const sisa = petaStokJadi.get(m.komponen_id)?.stok ?? 0
        return {
          m,
          b: undefined,
          p: undefined,
          komponen: true,
          packing: false,
          perlu,
          sisa,
          kurang: perlu > sisa ? bulat(perlu - sisa) : 0,
          biaya: uang(perlu * satuan),
        }
      }
      if (m.packing_id) {
        // Bahan packing dipotong dari lapisan packing, takarannya sama dengan Input Bahan
        // Packing: per paket, atau per kemasan dengan ukuran potongan template.
        const p = petaPacking.get(m.packing_id)
        const perlu = perluPacking(p, m.jumlah, pakai, m.per_kemasan)
        const sisa = p ? p.kuantitas : 0
        return {
          m,
          b: undefined,
          p,
          komponen: false,
          packing: true,
          perlu,
          sisa,
          kurang: perlu > sisa ? bulat(perlu - sisa) : 0,
          biaya: biayaPacking(p, m.jumlah, pakai, m.per_kemasan),
        }
      }
      const b = petaBahan.get(m.bahan_id)
      const perlu = perluDari(b, m.jumlah, pakai, m.per_kemasan)
      const sisa = b ? b.kuantitas : 0
      return {
        m,
        b,
        p: undefined,
        komponen: false,
        packing: false,
        perlu,
        sisa,
        kurang: perlu > sisa ? bulat(perlu - sisa) : 0,
        biaya: biayaBatch(b, m.jumlah, pakai, m.per_kemasan),
      }
    })
    const totalRaw = baris.reduce((a, x) => a + x.biaya, 0)
    const total = pakai ? uang(totalRaw) : 0
    const tulisJual = hargaJualTeks.trim()
    const jualMentah = numerik(hargaJualTeks)
    const jualSalah = tulisJual !== '' && (!Number.isFinite(jualMentah) || jualMentah < 0)
    // Harga jual yang belum diketahui boleh dikosongkan; untung baru dihitung setelah ada angkanya.
    const jual = jualSalah || tulisJual === '' ? 0 : uang(jualMentah)
    const perBuah = pakai ? uang(totalRaw / pakai) : 0
    return {
      baris,
      total,
      pakai,
      perBuah,
      jual,
      jualSalah,
      untung: jual > 0 && pakai ? uang(jual - perBuah) : 0,
      totalJual: jual > 0 ? uang(jual * pakai) : 0,
      kurang: baris.filter((x) => x.kurang > 0),
    }
  }

  const catatSiap = barisCatat.map((b) => ({
    ...b,
    pratinjau: hitungPratinjau(b.template_id, b.jumlah, b.harga_jual),
    template: daftar.find((t) => t.id === b.template_id) ?? null,
  }))

  // Baris yang masih kosong sepenuhnya tidak ikut diperiksa dan tidak ikut disimpan.
  const barisCatatTerisi = catatSiap.filter(
    (b) => b.template_id || b.jumlah.trim() || b.harga_jual.trim() || b.catatan.trim(),
  )
  const totalCatat = catatSiap.reduce((a, b) => a + b.pratinjau.total, 0)
  const bisaSimpanCatat =
    !sibuk &&
    barisCatatTerisi.length > 0 &&
    barisCatatTerisi.every(
      (b) =>
        b.template_id !== '' &&
        b.pratinjau.baris.length > 0 &&
        b.pratinjau.pakai > 0 &&
        !b.pratinjau.jualSalah &&
        b.pratinjau.kurang.length === 0,
    )

  // Nama baris pratinjau: komponen ½ jadi dari daftar template, packing dari Input Bahan
  // Packing, bahan dari daftar bahan.
  const namaPratinjau = (x: { m: Isi; b?: Bahan | undefined; p?: Packing | undefined }) =>
    x.m.komponen_id
      ? petaTemplate.get(x.m.komponen_id)?.nama ?? '½ jadi terhapus'
      : x.m.packing_id
        ? petaPacking.get(x.m.packing_id)?.nama ?? 'Packing terhapus'
        : x.b?.nama ?? 'Bahan terhapus'

  // Klik judul kolom mengurutkan ulang pratinjau; komposisi kembali urut resep dengan klik dua kali.
  const urutPratinjau = useUrut('urutan')

  async function simpanCatatan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (!barisCatatTerisi.length)
      return setPesan({ nada: 'salah', teks: 'Pilih dulu template barangnya.' })

    for (const b of barisCatatTerisi) {
      const nomor = barisCatat.findIndex((x) => x.kunci === b.kunci) + 1
      const awalan = barisCatatTerisi.length > 1 ? `Baris ${nomor}: ` : ''
      if (!b.template_id) {
        return setPesan({ nada: 'salah', teks: `${awalan}Pilih dulu template barangnya.` })
      }
      if (!isiUrut(b.template_id).length) {
        return setPesan({
          nada: 'salah',
          teks: `${awalan}Template ini belum punya komposisi. Isi dulu di tab Proses Barang 1, Proses Barang 2, Proses Barang 3, atau Template Barang.`,
        })
      }
      const ketik = numerik(b.jumlah)
      if (!Number.isFinite(ketik) || ketik <= 0) {
        return setPesan({ nada: 'salah', teks: `${awalan}Jumlah produk harus angka dan lebih dari nol.` })
      }
      if (!Number.isInteger(ketik)) {
        return setPesan({
          nada: 'salah',
          teks: `${awalan}Jumlah produk harus utuh. Tulis 25, bukan 25,5, tidak ada setengah barang jadi yang dikirim.`,
        })
      }
      const tulisJual = b.harga_jual.trim()
      const jualKetik = numerik(b.harga_jual)
      if (tulisJual !== '' && (!Number.isFinite(jualKetik) || jualKetik < 0)) {
        return setPesan({ nada: 'salah', teks: `${awalan}Harga jual harus angka dan tidak boleh minus.` })
      }
    }

    setSibuk(true)
    setPesan(null)
    const tersimpan = new Set<number>()
    const ringkas: string[] = []
    let adaKomponen = false
    let adaPacking = false

    for (const b of barisCatatTerisi) {
      const jumlah = numerik(b.jumlah)
      const tulisJual = b.harga_jual.trim()
      const jualKetik = numerik(b.harga_jual)
      const isi = isiUrut(b.template_id)
      const kirim: Record<string, unknown> = {
        p_template_id: b.template_id,
        p_jumlah: jumlah,
        p_tanggal: b.tanggal || hariIni(),
        p_catatan: b.catatan.trim(),
      }
      kirim.p_harga_jual = tulisJual === '' ? null : jualKetik
      const { data, error } = await supabase.rpc('catat_produksi', kirim)
      if (error) {
        setSibuk(false)
        // Baris yang sudah masuk dilepas dari form supaya tidak tersimpan dua kali saat dicoba lagi.
        if (tersimpan.size > 0) {
          setBarisCatat((lama) => lama.filter((x) => !tersimpan.has(x.kunci)))
        }
        const nomor = barisCatat.findIndex((x) => x.kunci === b.kunci) + 1
        return setPesan({
          nada: 'salah',
          teks: `${tersimpan.size > 0 ? `${tersimpan.size} baris sudah tersimpan dan dihapus dari form. ` : ''}Baris ${nomor} gagal: ${pesanGalat(error)}`,
        })
      }
      tersimpan.add(b.kunci)
      adaKomponen = adaKomponen || isi.some((m) => m.komponen_id)
      adaPacking = adaPacking || isi.some((m) => m.packing_id)
      const hasil = Array.isArray(data) ? data[0] : data
      const nama = daftar.find((t) => t.id === b.template_id)?.nama ?? 'produk'
      const hpp = Number(hasil?.hpp_buah ?? 0)
      const total = Number(hasil?.hpp_total ?? 0)
      const jual = Number(hasil?.harga_jual ?? 0)
      ringkas.push(
        jual > 0
          ? `${nama} ${angka(jumlah)} barang tercatat. HPP 1 produk Rp.${angka(hpp)}, harga jual Rp.${angka(jual)}, untung Rp.${angka(uang(jual - hpp))}.`
          : `${nama} ${angka(jumlah)} barang tercatat. HPP 1 produk Rp.${angka(hpp)}, total Rp.${angka(total)}.`,
      )
    }

    setSibuk(false)
    // Semua baris sudah pasti masuk, jadi form dibersihkan duluan: kalau daftarnya gagal dimuat
    // ulang, operator tidak bisa menekan Simpan dua kali untuk produksi yang sama. Baris pertama
    // memakai kunci yang sama supaya pilihan template dan isiannya hanya dikosongkan, tidak
    // dibentuk ulang.
    setBarisCatat((lama) => [
      {
        kunci: lama[0]?.kunci ?? ++kunciBarisCatat.current,
        template_id: '',
        tanggal: hariIni(),
        jumlah: '',
        harga_jual: '',
        catatan: '',
      },
    ])
    const terisi = await muat()
    if (!terisi) return
    const teksPotong =
      adaKomponen && adaPacking
        ? 'Stok bahan, packing, dan ½ jadi sudah dipotong.'
        : adaKomponen
          ? 'Stok bahan dan ½ jadi sudah dipotong.'
          : adaPacking
            ? 'Stok bahan dan packing sudah dipotong.'
            : 'Stok bahan sudah dipotong.'
    setPesan({ nada: 'ok', teks: `${ringkas.join(' ')} ${teksPotong}` })
  }

  async function simpanSo(e: React.FormEvent) {
    e.preventDefault()
    if (soSibuk) return
    const lama = soUbah ? riwayatSo.find((r) => r.id === soUbah) : undefined
    if (soUbah && !lama) {
      return setSoPesan({ nada: 'salah', teks: 'Catatan SO tidak ditemukan. Muat ulang halaman lalu pilih lagi.' })
    }
    const dipakai = soBaris
      .map((b, i) => ({ ...b, nomor: i + 1 }))
      .filter((b) => b.template_id || b.jumlah.trim())
    if (dipakai.length === 0) return setSoPesan({ nada: 'salah', teks: 'Pilih barang dan isi jumlah SO.' })
    if (lama && dipakai.length !== 1) {
      return setSoPesan({ nada: 'salah', teks: 'Koreksi hanya berlaku untuk satu catatan SO.' })
    }

    const sudahDipilih = new Set<string>()
    const valid: {
      baris: BarisSo
      barang: StokJadi
      jumlah: number
      harga: number
      lama?: RiwayatSo
    }[] = []
    for (const b of dipakai) {
      const barang = petaStokJadi.get(b.template_id)
      if (!barang) {
        return setSoPesan({ nada: 'salah', teks: `Pilih barang di baris ${b.nomor}.` })
      }
      if (sudahDipilih.has(b.template_id)) {
        return setSoPesan({
          nada: 'salah',
          teks: `"${barang.template_nama}" dipilih lebih dari sekali. Gabungkan jumlahnya dalam satu baris.`,
        })
      }
      sudahDipilih.add(b.template_id)
      const jumlah = numerik(b.jumlah)
      if (!Number.isInteger(jumlah) || jumlah === 0) {
        return setSoPesan({
          nada: 'salah',
          teks: `Jumlah di baris ${b.nomor} harus angka utuh dan bukan nol. Positif menambah, negatif mengurangi.`,
        })
      }
      const harga = lama ? lama.harga : hppTerakhir.get(b.template_id)
      if (
        harga === undefined ||
        !Number.isFinite(harga) ||
        (lama ? harga < 0 : harga <= 0)
      ) {
        return setSoPesan({
          nada: 'salah',
          teks: `HPP "${barang.template_nama}" belum valid atau Rp0. Periksa catatan produksi atau return lebih dulu.`,
        })
      }
      const stokAkhir = barang.stok - (lama?.jumlah ?? 0) + jumlah
      if (stokAkhir < 0) {
        return setSoPesan({
          nada: 'salah',
          teks: `Stok "${barang.template_nama}" tinggal ${angka(barang.stok)}; penyesuaian ini akan membuatnya minus.`,
        })
      }
      valid.push({ baris: b, barang, jumlah, harga, ...(lama ? { lama } : {}) })
    }

    const tanggal = soTanggal || hariIni()
    setSoSibuk(true)
    setSoPesan(null)
    const tersimpan: number[] = []
    let gagal: { nama: string; teks: string } | null = null
    for (const item of valid) {
      const { error } = item.lama
        ? await supabase.rpc('ubah_penyesuaian_stok_barang', {
            p_id: item.lama.id,
            p_jumlah: item.jumlah,
            p_harga: item.harga,
            p_tanggal: tanggal,
            p_catatan: soCatatan.trim(),
          })
        : await supabase.rpc('tambah_stok_barang_jadi', {
            p_id: item.barang.template_id,
            p_jumlah: item.jumlah,
            p_harga: item.harga,
            p_tanggal: tanggal,
            p_catatan: soCatatan.trim(),
          })
      if (error) {
        gagal = { nama: item.barang.template_nama, teks: pesanGalat(error) }
        break
      }
      tersimpan.push(item.baris.kunci)
    }

    if (tersimpan.length > 0) {
      if (lama) {
        setSoBaris([{ kunci: kunciSoBerikutnya.current++, template_id: '', jumlah: '' }])
        setSoUbah(null)
        setSoCatatan('')
      } else {
        setSoBaris((baris) => {
          const tertinggal = baris.filter((b) => !tersimpan.includes(b.kunci))
          return tertinggal.length
            ? tertinggal
            : [{ kunci: kunciSoBerikutnya.current++, template_id: '', jumlah: '' }]
        })
        if (!gagal) setSoCatatan('')
      }
    }
    const terisi = await muat()
    setSoSibuk(false)
    if (!terisi) {
      return setSoPesan({
        nada: 'salah',
        teks: `${tersimpan.length} baris SO tersimpan, tetapi daftar belum berhasil dimuat ulang. Muat ulang halaman sebelum melanjutkan.`,
      })
    }
    if (gagal) {
      return setSoPesan({
        nada: 'salah',
        teks: `${tersimpan.length} baris SO tersimpan. "${gagal.nama}" gagal: ${gagal.teks} Baris gagal dan setelahnya masih ada di formulir. Periksa riwayat sebelum mencoba lagi.`,
      })
    }
    if (lama) {
      const item = valid[0]
      const selisih = item.jumlah - lama.jumlah
      return setSoPesan({
        nada: 'ok',
        teks: `${item.barang.template_nama}: stok ${angka(item.barang.stok)} → ${angka(item.barang.stok + selisih)}. Jumlah SO diperbaiki; HPP tetap Rp.${angka(item.harga)} per satuan.`,
      })
    }
    setSoPesan({
      nada: 'ok',
      teks: `${tersimpan.length} baris SO tercatat untuk ${valid.map((item) => item.barang.template_nama).join(', ')}. HPP dan nilai tiap baris dihitung otomatis.`,
    })
  }

  const namaSo = (r: RiwayatSo) => petaStokJadi.get(r.template_id)?.template_nama ?? 'barang'

  function mintaUbahSo(r: RiwayatSo) {
    setIzinSo(r)
    setIzinAksi('ubah')
    setIzinJumlah(String(r.jumlah))
    setIzinTanggal(r.tanggal)
    setIzinCatatan(r.catatan)
    setIzinAlasan('')
    setSoHapus(null)
    setSoPesan(null)
  }

  function mintaHapusSo(r: RiwayatSo) {
    setIzinSo(r)
    setIzinAksi('hapus')
    setIzinAlasan('')
    setSoHapus(null)
    setSoPesan(null)
  }

  function batalIzin() {
    setIzinSo(null)
    setIzinAlasan('')
    setSoPesan(null)
  }

  async function kirimIzinSo(e: React.FormEvent) {
    e.preventDefault()
    if (!izinSo || izinSibuk) return
    if (!izinAlasan.trim()) {
      return setSoPesan({ nada: 'salah', teks: 'Tulis dulu alasan permintaan izinnya.' })
    }

    let jml = 0
    if (izinAksi === 'ubah') {
      jml = numerik(izinJumlah)
      if (!Number.isInteger(jml) || jml === 0) {
        return setSoPesan({
          nada: 'salah',
          teks: 'Jumlah usulan harus angka utuh dan bukan nol. Positif menambah, negatif mengurangi.',
        })
      }
    }

    setIzinSibuk(true)
    setSoPesan(null)
    const { error } = await supabase.rpc('minta_ubah_so', {
      p_so_id: izinSo.id,
      p_aksi: izinAksi,
      p_jumlah: izinAksi === 'ubah' ? jml : null,
      p_harga: izinAksi === 'ubah' ? izinSo.harga : null,
      p_tanggal: izinAksi === 'ubah' ? izinTanggal : null,
      p_catatan: izinAksi === 'ubah' ? izinCatatan.trim() : null,
      p_alasan: izinAlasan.trim(),
    })
    setIzinSibuk(false)
    if (error) {
      return setSoPesan({ nada: 'salah', teks: `Permintaan izin gagal dikirim: ${pesanGalat(error)}` })
    }
    const terisi = await muat()
    setIzinSo(null)
    setIzinAlasan('')
    setSoPesan({
      nada: 'ok',
      teks: terisi
        ? `Permintaan izin untuk SO ${namaSo(izinSo)} terkirim. Master yang memutuskan.`
        : 'Permintaan terkirim, tetapi daftar belum berhasil dimuat ulang. Muat ulang halaman ini.',
    })
  }

  async function putuskanIzin(q: PermintaanSo, setuju: boolean) {
    if (izinSibuk) return
    setIzinSibuk(true)
    setSoPesan(null)
    const { data, error } = await supabase.rpc('putuskan_ubah_so', {
      p_id: q.id,
      p_setuju: setuju,
      p_catatan: setuju ? '' : tolakCatatan.trim(),
    })
    if (error) {
      setIzinSibuk(false)
      return setSoPesan({ nada: 'salah', teks: `Keputusan gagal disimpan: ${pesanGalat(error)}` })
    }
    const soLama = riwayatSo.find((r) => r.id === q.so_id)
    const hasil = (data ?? null) as { status?: string; catatan_keputusan?: string } | null
    const nama = soLama ? namaSo(soLama) : 'barang'
    const terisi = await muat()
    setIzinSibuk(false)
    setTolakId(null)
    setTolakCatatan('')
    setSoPesan({
      nada: 'ok',
      teks: !terisi
        ? 'Keputusan tersimpan, tetapi daftar belum berhasil dimuat ulang. Muat ulang halaman ini.'
        : hasil?.status === 'disetujui'
          ? `Permintaan ${q.aksi === 'hapus' ? 'hapus' : 'ubah'} SO ${nama} disetujui dan sudah dicatat.`
          : `Permintaan SO ${nama} ditolak${hasil?.catatan_keputusan ? `: ${hasil.catatan_keputusan}` : '.'}`,
    })
  }

  // Barang dikunci saat mengoreksi: RPC ubah hanya mengganti jumlah, harga, tanggal, dan catatan
  // pada catatan yang sama. Kalau barangnya salah, hapus catatannya lalu buat SO baru.
  function ubahSo(r: RiwayatSo) {
    if (!izinMaster(peran)) return setSoPesan({ nada: 'salah', teks: PESAN_IZIN_MASTER })
    setSoUbah(r.id)
    setSoHapus(null)
    setSoBaris([{ kunci: kunciSoBerikutnya.current++, template_id: r.template_id, jumlah: String(r.jumlah) }])
    setSoTanggal(r.tanggal)
    setSoCatatan(r.catatan)
    setSoPesan(null)
  }

  function batalSo() {
    setSoUbah(null)
    setSoHapus(null)
    setSoBaris([{ kunci: kunciSoBerikutnya.current++, template_id: '', jumlah: '' }])
    setSoCatatan('')
    setSoTanggal(hariIni())
    setSoPesan(null)
  }

  async function hapusSo(r: RiwayatSo) {
    if (soSibuk) return
    if (!izinMaster(peran)) return setSoPesan({ nada: 'salah', teks: PESAN_IZIN_MASTER })
    const nama = petaStokJadi.get(r.template_id)?.template_nama ?? 'barang'
    if (soHapus !== r.id) {
      setSoHapus(r.id)
      return setSoPesan({
        nada: 'salah',
        teks: `Tekan Hapus sekali lagi untuk membuang SO ${nama} ${hariTanggal(r.tanggal)} sebesar ${r.jumlah > 0 ? '+' : ''}${angka(r.jumlah)}.`,
      })
    }

    const stokAwal = petaStokJadi.get(r.template_id)?.stok ?? 0
    setSoSibuk(true)
    setSoPesan(null)
    const { error } = await supabase.rpc('hapus_penyesuaian_stok_barang', { p_id: r.id })
    if (error) {
      setSoSibuk(false)
      setSoHapus(null)
      return setSoPesan({ nada: 'salah', teks: `Hapus SO gagal: ${pesanGalat(error)}` })
    }

    const terisi = await muat()
    setSoSibuk(false)
    setSoHapus(null)
    if (soUbah === r.id) {
      setSoUbah(null)
      setSoBaris([{ kunci: kunciSoBerikutnya.current++, template_id: '', jumlah: '' }])
      setSoCatatan('')
    }
    setSoPesan(
      terisi
        ? {
            nada: 'ok',
            teks: `SO ${nama} ${hariTanggal(r.tanggal)} dihapus. Stok ${angka(stokAwal)} → ${angka(stokAwal - r.jumlah)}.`,
          }
        : {
            nada: 'salah',
            teks: 'SO terhapus, tapi daftar stok belum berhasil dimuat ulang. Buka menu lain lalu kembali ke Produksi.',
          },
    )
  }

  async function bukaDetail(p: Catatan) {
    if (bukaRinci === p.id) {
      rinciVersi.current += 1
      setBukaRinci(null)
      setRinci([])
      return
    }
    const versi = ++rinciVersi.current
    setBukaRinci(p.id)
    setRinci([])
    const [bahan, packing, setengah] = await Promise.all([
      supabase
        .from('produksi_bahan')
        .select('bahan_nama,bahan_satuan,harga,terpakai,biaya,urutan')
        .eq('produksi_id', p.id)
        .order('urutan', { ascending: true }),
      // Tabel ini baru ada sesudah migrasi 0034; produksi lama tetap bisa dibuka walau
      // pembacaannya gagal, jadi galatnya tidak menghentikan rincian bahan.
      supabase
        .from('produksi_packing')
        .select('packing_nama,packing_satuan,harga,terpakai,biaya,urutan')
        .eq('produksi_id', p.id)
        .order('urutan', { ascending: true }),
      supabase
        .from('produksi_setengah')
        .select('komponen_id,komponen_nama,terpakai,biaya,urutan')
        .eq('produksi_id', p.id)
        .order('urutan', { ascending: true }),
    ])
    if (versi !== rinciVersi.current) return
    if (bahan.error || setengah.error) {
      return setPesan({ nada: 'salah', teks: `Rincian gagal dimuat: ${pesanGalat(bahan.error ?? setengah.error, 'baca')}` })
    }
    const barisBahan: Rinci[] = (bahan.data ?? []).map((r: Record<string, unknown>) => ({
      bahan_nama: String(r.bahan_nama ?? ''),
      bahan_satuan: String(r.bahan_satuan ?? ''),
      harga: Number(r.harga ?? 0),
      terpakai: Number(r.terpakai ?? 0),
      biaya: Number(r.biaya ?? 0),
      sumber: 'bahan',
      komponen_id: '',
    }))
    const barisPacking: Rinci[] = (packing.data ?? []).map((r: Record<string, unknown>) => ({
      bahan_nama: String(r.packing_nama ?? ''),
      bahan_satuan: String(r.packing_satuan ?? ''),
      harga: Number(r.harga ?? 0),
      terpakai: Number(r.terpakai ?? 0),
      biaya: Number(r.biaya ?? 0),
      sumber: 'packing',
      komponen_id: '',
    }))
    // produksi_setengah menyimpan total terpakai dan biaya, harga satuan dihitung balik:
    // biaya dibagi terpakai. Jumlahnya selalu utuh, jadi pembagiannya aman.
    const barisSetengah: Rinci[] = (setengah.data ?? []).map((r: Record<string, unknown>) => {
      const terpakai = Number(r.terpakai ?? 0)
      return {
        bahan_nama: String(r.komponen_nama ?? ''),
        bahan_satuan: 'buah',
        harga: terpakai > 0 ? uang(Number(r.biaya ?? 0) / terpakai) : 0,
        terpakai,
        biaya: Number(r.biaya ?? 0),
        sumber: 'setengah',
        komponen_id: String(r.komponen_id ?? ''),
      }
    })
    setRinci([...barisBahan, ...barisPacking, ...barisSetengah])
  }

  // ---------- bundling ----------

  function resetBundling() {
    const kunci = ++kunciBarisBundling.current
    setBarisBundling([{ kunci, nama: '', catatan: '', jual: '', isi: {}, cari: '' }])
    setBUbah(null)
  }

  function ubahIsiBundling(t: Template) {
    const susunIsi = isiUrut(t.id).filter((m) => m.komponen_id)
    setBUbah(t.id)
    const kunci = ++kunciBarisBundling.current
    setBarisBundling([
      {
        kunci,
        nama: t.nama,
        catatan: t.catatan,
        jual: t.harga_jual > 0 ? angka(t.harga_jual) : '',
        isi: Object.fromEntries(susunIsi.map((m) => [m.komponen_id, angka(m.jumlah)])),
        cari: '',
      },
    ])
    setPesan(null)
  }

  function ubahBarisBundling(kunci: number, ubahan: Partial<BarisBundling>) {
    setBarisBundling((lama) => lama.map((b) => (b.kunci === kunci ? { ...b, ...ubahan } : b)))
  }

  function tambahBarisBundling() {
    const kunci = ++kunciBarisBundling.current
    setBarisBundling((lama) => [...lama, { kunci, nama: '', catatan: '', jual: '', isi: {}, cari: '' }])
  }

  function hapusBarisBundling(kunci: number) {
    setBarisBundling((lama) => (lama.length > 1 ? lama.filter((b) => b.kunci !== kunci) : lama))
  }

  function pilihIsiBundlingBaris(kunci: number, id: string, aktif: boolean) {
    setBarisBundling((lama) =>
      lama.map((b) => {
        if (b.kunci !== kunci) return b
        const baru = { ...b.isi }
        if (aktif) baru[id] = baru[id] ?? '1'
        else delete baru[id]
        return { ...b, isi: baru }
      }),
    )
  }

  function kandidatBundlingUntuk(cari: string) {
    const c = cari.trim().toLowerCase()
    return stokJadi
      .filter((s) => s.jenis === 'jadi' && !s.bundling)
      .filter((s) => !c || s.template_nama.toLowerCase().includes(c))
      .sort((a, b) => a.template_nama.localeCompare(b.template_nama, 'id'))
  }

  function hppBundlingBaris(isi: Record<string, string>) {
    return uang(
      Object.entries(isi).reduce((a, [id, teks]) => {
        const n = numerik(teks)
        if (!Number.isFinite(n) || n <= 0) return a
        return a + n * (hppTerakhir.get(id) ?? hppTemplate(id))
      }, 0),
    )
  }

  async function simpanBundling(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (bSibuk) return
    const sedangUbah = bUbah

    if (sedangUbah) {
      const b = barisBundling[0]
      const nama = (b?.nama ?? '').trim()
      if (!nama) return setPesan({ nada: 'salah', teks: 'Tulis dulu nama bundlingnya.' })
      const isiPaket = Object.entries(b.isi)
        .map(([id, teks]) => ({ id, jumlah: numerik(teks) }))
        .filter((x) => Number.isFinite(x.jumlah) && x.jumlah > 0)
      if (isiPaket.length === 0) {
        return setPesan({ nada: 'salah', teks: 'Pilih dulu barang jadi yang masuk bundling, lalu isi jumlah per paket.' })
      }
      const jualKetik = numerik(b.jual)
      if (b.jual.trim() && !Number.isFinite(jualKetik)) {
        return setPesan({ nada: 'salah', teks: 'Harga jual bundling harus angka.' })
      }
      const nilai = {
        nama,
        catatan: b.catatan.trim(),
        jenis: 'jadi',
        bundling: true,
        harga_jual: Number.isFinite(jualKetik) && jualKetik > 0 ? jualKetik : 0,
        stok_minimum: 0,
        satuan: 'paket',
        cara_hitung: 'piece',
        produk_per_kemasan: 0,
      }
      const baris = isiPaket.map((x, i) => ({
        bahan_id: null,
        komponen_id: x.id,
        packing_id: null,
        jumlah: x.jumlah,
        per_kemasan: null,
        urutan: i + 1,
      }))

      if (!izinMaster(peran)) {
        setMinta({
          tabel: 'template',
          barisId: sedangUbah,
          aksi: 'ubah',
          usulan: { ...nilai, komposisi: baris },
          ringkas: `bundling “${nama}”`,
          judul: 'Minta izin mengubah bundling',
        })
        setPesan(null)
        return
      }

      setBSibuk(true)
      setPesan(null)
      let galat: string | null = null
      const { error } = await supabase.from('template').update(nilai).eq('id', sedangUbah)
      if (error) galat = pesanGalat(error)
      if (!galat) {
        const { error: hapus } = await supabase.from('template_bahan').delete().eq('template_id', sedangUbah)
        if (hapus) galat = pesanGalat(hapus)
        if (!galat) {
          const { error: masuk } = await supabase
            .from('template_bahan')
            .insert(baris.map((x) => ({ ...x, template_id: sedangUbah })))
          if (masuk) galat = pesanGalat(masuk)
        }
      }
      setBSibuk(false)
      if (galat) return setPesan({ nada: 'salah', teks: `Bundling gagal disimpan: ${galat}` })
      const terisi = await muat()
      if (!terisi) return
      resetBundling()
      setPesan({ nada: 'ok', teks: `Bundling “${nama}” diperbarui.` })
      return
    }

    // Mode buat: simpan tiap baris yang terisi.
    const terisi = barisBundling.filter((b) => b.nama.trim() || Object.keys(b.isi).length > 0)
    if (terisi.length === 0) {
      return setPesan({ nada: 'salah', teks: 'Tulis dulu nama bundlingnya.' })
    }
    for (const b of terisi) {
      const nama = b.nama.trim()
      if (!nama) return setPesan({ nada: 'salah', teks: 'Tulis dulu nama bundlingnya.' })
      const isiPaket = Object.entries(b.isi)
        .map(([id, teks]) => ({ id, jumlah: numerik(teks) }))
        .filter((x) => Number.isFinite(x.jumlah) && x.jumlah > 0)
      if (isiPaket.length === 0) {
        return setPesan({ nada: 'salah', teks: `Bundling “${nama}”: pilih dulu barang jadi yang masuk bundling.` })
      }
      const jualKetik = numerik(b.jual)
      if (b.jual.trim() && !Number.isFinite(jualKetik)) {
        return setPesan({ nada: 'salah', teks: `Bundling “${nama}”: harga jual harus angka.` })
      }
    }

    setBSibuk(true)
    setPesan(null)
    let galat: string | null = null
    let jumlah = 0
    for (const b of terisi) {
      const nama = b.nama.trim()
      const isiPaket = Object.entries(b.isi)
        .map(([id, teks]) => ({ id, jumlah: numerik(teks) }))
        .filter((x) => Number.isFinite(x.jumlah) && x.jumlah > 0)
      const jualKetik = numerik(b.jual)
      const nilai = {
        nama,
        catatan: b.catatan.trim(),
        jenis: 'jadi',
        bundling: true,
        harga_jual: Number.isFinite(jualKetik) && jualKetik > 0 ? jualKetik : 0,
        stok_minimum: 0,
        satuan: 'paket',
        cara_hitung: 'piece',
        produk_per_kemasan: 0,
      }
      const baris = isiPaket.map((x, i) => ({
        bahan_id: null,
        komponen_id: x.id,
        packing_id: null,
        jumlah: x.jumlah,
        per_kemasan: null,
        urutan: i + 1,
      }))
      const { data, error } = await supabase.from('template').insert(nilai).select('id').single()
      if (error) {
        galat = pesanGalat(error)
        break
      }
      const id = String(data.id)
      const { error: hapus } = await supabase.from('template_bahan').delete().eq('template_id', id)
      if (hapus) {
        galat = pesanGalat(hapus)
        break
      }
      const { error: masuk } = await supabase
        .from('template_bahan')
        .insert(baris.map((x) => ({ ...x, template_id: id })))
      if (masuk) {
        galat = pesanGalat(masuk)
        break
      }
      jumlah++
    }
    setBSibuk(false)
    if (galat) return setPesan({ nada: 'salah', teks: `Bundling gagal disimpan: ${galat}` })
    const ok = await muat()
    if (!ok) return
    resetBundling()
    setPesan({
      nada: 'ok',
      teks:
        jumlah > 1
          ? `${jumlah} bundling dibuat. Stoknya ada di tab Stok barang.`
          : `Bundling “${terisi[0].nama.trim()}” dibuat dengan ${Object.values(terisi[0].isi).filter((v) => numerik(v) > 0).length} barang jadi. Stoknya ada di tab Stok barang.`,
    })
  }

  async function hapusBundling(t: Template) {
    if (bSibuk) return
    if (!izinMaster(peran)) {
      setMinta({
        tabel: 'template',
        barisId: t.id,
        aksi: 'hapus',
        ringkas: `bundling “${t.nama}”`,
        judul: 'Minta izin menghapus bundling',
      })
      return
    }
    setBSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('template').delete().eq('id', t.id)
    setBSibuk(false)
    if (error) {
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Bundling “${t.nama}” masih terpakai: sudah pernah dicatat atau barangnya sudah dikirim.`,
          t.nama,
        ),
      })
    }
    if (bUbah === t.id) resetBundling()
    const terisi = await muat()
    if (!terisi) return
    setPesan({ nada: 'ok', teks: `Bundling “${t.nama}” dihapus.` })
  }

  function ubahBarisCatatB(kunci: number, ubahan: Partial<BarisCatatB>) {
    setBarisCatatB((lama) => lama.map((b) => (b.kunci === kunci ? { ...b, ...ubahan } : b)))
  }

  function tambahBarisCatatB() {
    const kunci = ++kunciBarisCatatB.current
    setBarisCatatB((lama) => [
      ...lama,
      { kunci, template_id: '', tanggal: hariIni(), jumlah: '', catatan: '' },
    ])
  }

  function hapusBarisCatatB(kunci: number) {
    setBarisCatatB((lama) => (lama.length > 1 ? lama.filter((b) => b.kunci !== kunci) : lama))
  }

  async function catatBundling(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (bSibuk) return
    const terisi = barisCatatB.filter(
      (b) => b.template_id || b.jumlah.trim() || b.catatan.trim(),
    )
    if (!terisi.length) {
      return setPesan({ nada: 'salah', teks: 'Pilih dulu bundling yang dibuat.' })
    }
    for (const b of terisi) {
      const nomor = barisCatatB.findIndex((x) => x.kunci === b.kunci) + 1
      const awalan = terisi.length > 1 ? `Baris ${nomor}: ` : ''
      if (!b.template_id) {
        return setPesan({ nada: 'salah', teks: `${awalan}Pilih dulu bundling yang dibuat.` })
      }
      const jumlah = Math.trunc(numerik(b.jumlah))
      if (!Number.isFinite(jumlah) || jumlah <= 0) {
        return setPesan({ nada: 'salah', teks: `${awalan}Jumlah paket harus angka bulat lebih dari nol.` })
      }
    }

    setBSibuk(true)
    setPesan(null)
    const tersimpan = new Set<number>()
    const ringkas: string[] = []

    for (const b of terisi) {
      const jumlah = Math.trunc(numerik(b.jumlah))
      const nama = daftarBundling.find((t) => t.id === b.template_id)?.nama ?? 'Bundling'
      const { error } = await supabase.rpc('catat_produksi', {
        p_template_id: b.template_id,
        p_jumlah: jumlah,
        p_tanggal: b.tanggal || hariIni(),
        p_catatan: b.catatan.trim(),
        p_harga_jual: null,
      })
      if (error) {
        setBSibuk(false)
        if (tersimpan.size > 0) {
          setBarisCatatB((lama) => lama.filter((x) => !tersimpan.has(x.kunci)))
        }
        const nomor = barisCatatB.findIndex((x) => x.kunci === b.kunci) + 1
        return setPesan({
          nada: 'salah',
          teks: `${tersimpan.size > 0 ? `${tersimpan.size} baris sudah tersimpan dan dihapus dari form. ` : ''}Baris ${nomor} gagal: ${pesanGalat(error)}`,
        })
      }
      tersimpan.add(b.kunci)
      ringkas.push(`${angka(jumlah)} ${nama} masuk stok bundling.`)
    }

    setBSibuk(false)
    setBarisCatatB((lama) => [
      {
        kunci: lama[0]?.kunci ?? ++kunciBarisCatatB.current,
        template_id: '',
        tanggal: hariIni(),
        jumlah: '',
        catatan: '',
      },
    ])
    const dimuat = await muat()
    if (!dimuat) return
    setPesan({ nada: 'ok', teks: ringkas.join(' ') })
  }

  // Bundel boleh berisi barang jadi beli saja, jadi form tetap terbuka walau bahan kosong.
  const belumAdaBahan = bahan.length === 0 && daftarBeli.length === 0

  // Kalau database belum punya kolom bundling, tab dan saringan Bundling tidak bisa dipakai.
  useEffect(() => {
    if (bundlingSiap) return
    if (tab === 'bundling') setTab('catat')
    if (saringStok === 'bundling') setSaringStok('jadi')
  }, [bundlingSiap, tab, saringStok])

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <div className="segmen segmen-tab" role="group" aria-label="Bagian produksi">
        <button type="button" onClick={() => pindahTab('proses1')} aria-pressed={tab === 'proses1'}>
          <Layers size={15} /> Proses Barang 1
        </button>
        <button type="button" onClick={() => pindahTab('proses2')} aria-pressed={tab === 'proses2'}>
          <Layers size={15} /> Proses Barang 2
        </button>
        <button type="button" onClick={() => pindahTab('proses3')} aria-pressed={tab === 'proses3'}>
          <Layers size={15} /> Proses Barang 3
        </button>
        <button type="button" onClick={() => pindahTab('template')} aria-pressed={tab === 'template'}>
          <Package size={15} /> Template Barang
        </button>
        <button type="button" onClick={() => pindahTab('catat')} aria-pressed={tab === 'catat'}>
          <ClipboardList size={15} /> Catat produksi
        </button>
        {bundlingSiap && (
          <button type="button" onClick={() => pindahTab('bundling')} aria-pressed={tab === 'bundling'}>
            <Boxes size={15} /> Bundling
          </button>
        )}
        <button type="button" onClick={() => pindahTab('stok')} aria-pressed={tab === 'stok'}>
          <Warehouse size={15} /> Stok barang
        </button>
      </div>

      {pesan && (
        <p
          role="alert"
          className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : pesan.nada === 'awas' ? 'pesan-awas' : 'pesan-salah'}`}
        >
          {pesan.nada === 'ok' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          ) : (
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
          )}
          {pesan.teks}
        </p>
      )}

      {memuat ? (
        <section className="kaca kosong flex-1 justify-center p-6">
          <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
          <p className="kosong-judul">Memuat data produksi…</p>
        </section>
      ) : tab === 'template' || tab === 'proses1' || tab === 'proses2' || tab === 'proses3' ? (
        <>
          <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  {ubahT ? <Pencil size={15} /> : <Plus size={15} />}
                </span>
                <div>
                  <h2 className="bagian-judul" data-tur="produksi-judul">{ubahT ? `Ubah ${namaWizard}` : `Buat ${namaWizard}`}</h2>
                  <p className="bagian-sub">
                    {jenisTab === 'setengah'
                      ? 'Tulis nama barang ½ jadinya dulu, mis. body celengan atau tutup, lalu centang bahan dan packing yang dipakai untuk membuat 1 buah.'
                      : jenisTab === 'setengah2'
                        ? 'Tulis nama barang ½ jadi 2 dulu, lalu centang bahan, packing, dan ½ jadi dari Proses Barang 1 yang dipakai untuk membuat 1 buah.'
                        : jenisTab === 'setengah3'
                          ? 'Tulis nama barang ½ jadi 3 dulu, lalu centang bahan, packing, dan ½ jadi 2 dari Proses Barang 2 yang dipakai untuk membuat 1 buah.'
                          : 'Tulis nama barang jadinya dulu, lalu centang bahan, packing, ½ jadi 3 dari Proses Barang 3, atau barang jadi beli yang dipakai untuk membuat 1 barang.'}
                  </p>
                </div>
              </div>
              {susun.length > 0 && <span className="chip chip-kaca">HPP 1 produk Rp.{angka(hppSiap)}</span>}
            </div>

            {belumAdaBahan ? (
              <p className="bantuan">
                Daftar bahan masih kosong. Isi menu Daftar Bahan dulu, baru template bisa dibuat.
              </p>
            ) : (
              <form className="flex flex-col gap-4" onSubmit={buatTemplate}>
                {minta && (
                  <PanelIzin
                    minta={minta}
                    onTutup={() => setMinta(null)}
                    onTerkirim={(teks) => {
                      setMinta(null)
                      resetWizard()
                      setPesan({ nada: 'ok', teks })
                      void muat()
                    }}
                  />
                )}
                <div className="grid gap-3.5 sm:grid-cols-12">
                  <label className="ruas sm:col-span-4">
                    <span className="label">Nama barang</span>
                    <input
                      value={formT.nama}
                      onChange={(e) => setFormT((lama) => ({ ...lama, nama: e.target.value }))}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Mis. Celengan Ka&apos;bah"
                      aria-label="Nama template"
                      className="isian"
                    />
                  </label>
                  <label className="ruas sm:col-span-3">
                    <span className="label">Stok minimum</span>
                    <input
                      value={formT.stok_minimum}
                      onChange={(e) => setFormT((lama) => ({ ...lama, stok_minimum: e.target.value }))}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label="Stok minimum template"
                      className="isian angka text-right"
                    />
                    <p className="bantuan">Peringatan muncul saat stok sama dengan atau kurang dari angka ini.</p>
                  </label>
                  <label className="ruas sm:col-span-5">
                    <span className="label">Catatan (boleh kosong)</span>
                    <input
                      value={formT.catatan}
                      onChange={(e) => setFormT((lama) => ({ ...lama, catatan: e.target.value }))}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Mis. ukuran 10 cm, motif biasa"
                      aria-label="Catatan template"
                      className="isian"
                    />
                  </label>
                </div>

                {(jenisTab === 'setengah' || jenisTab === 'setengah2') && (
                  <div className="flex flex-col gap-3.5">
                    <div className="grid gap-3.5 sm:grid-cols-12">
                      <SaranSatuan
                        nilai={formT.satuan}
                        pilihan={saranSatuanT}
                        label="Satuan barang"
                        disabled={sibuk}
                        onGanti={(v) => setFormT((lama) => ({ ...lama, satuan: v }))}
                      />
                      <div className="ruas sm:col-span-4">
                        <label className="label" htmlFor="cara-pakai-template">
                          Cara pakai
                        </label>
                        <select
                          id="cara-pakai-template"
                          value={formT.cara_hitung}
                          onChange={(e) =>
                            setFormT((lama) => ({
                              ...lama,
                              cara_hitung: e.target.value === 'kemasan' ? 'kemasan' : 'piece',
                            }))
                          }
                          disabled={sibuk}
                          className="isian"
                        >
                          <option value="piece">Dihitung per produk</option>
                          <option value="kemasan">Dihitung per kemasan</option>
                        </select>
                        <p className="bantuan">
                          Per produk: dipakai utuh untuk satu produk. Per kemasan: satu satuan bisa jadi
                          beberapa produk.
                        </p>
                      </div>
                      {formT.cara_hitung === 'kemasan' ? (
                        <div className="ruas sm:col-span-4">
                          <label className="label" htmlFor="produk-per-kemasan-template">
                            1 {formT.satuan.trim() || 'satuan'} untuk berapa produk
                          </label>
                          <input
                            id="produk-per-kemasan-template"
                            value={formT.produk_per_kemasan}
                            onChange={(e) =>
                              setFormT((lama) => ({ ...lama, produk_per_kemasan: e.target.value }))
                            }
                            inputMode="decimal"
                            placeholder="Mis. 4"
                            aria-label="Produk per kemasan template"
                            className="isian angka text-right"
                          />
                          <p className="bantuan">
                            Isi jumlah produk yang bisa dibuat dari satu {formT.satuan.trim() || 'satuan'}.
                          </p>
                        </div>
                      ) : (
                        <p className="bantuan self-end sm:col-span-4">
                          Barang ini dihitung utuh per produk. Pilih per kemasan kalau satu satuan bisa dibagi.
                        </p>
                      )}
                    </div>
                    {formT.cara_hitung === 'kemasan' && (
                      <div className="grid gap-3.5 sm:grid-cols-12">
                        <PotonganKemasan
                          daftar={potonganT}
                          setDaftar={setPotonganT}
                          satuan={formT.satuan.trim() || 'satuan'}
                          sebutan="produk"
                          disabled={sibuk}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="kaca-dalam flex flex-col gap-3 p-3">
                  <div className="grid items-end gap-3.5 sm:grid-cols-12">
                    <label className="ruas sm:col-span-4">
                      <span className="label">Kategori bahan</span>
                      <select
                        value={kategori}
                        onChange={(e) => {
                          setKategori(e.target.value)
                          setCentang({})
                        }}
                        aria-label="Kategori bahan template"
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
                        ? 'Pilih satu kategori dulu. Bahan di kategori itu muncul di bawah, lengkap dengan stok dan harganya.'
                        : calonList.length === 0
                          ? `Semua bahan kategori ${kategori} sudah masuk komposisi.`
                          : `${calonList.length} bahan kategori ${kategori} belum masuk komposisi. Centang yang dipakai, lalu tulis kebutuhannya.`}
                    </p>
                  </div>

                  {calonList.length > 0 && (
                    <>
                      <div className="tabel-gulir">
                        <table className="tabel">
                          <thead>
                            <tr>
                              <th className="w-14">Pilih</th>
                              <th aria-sort={urutCalon.ariaUrut('nama')}>
                                <UrutJudul
                                  label="Bahan di gudang"
                                  kunci="nama"
                                  urut={urutCalon.urut}
                                  onKlik={urutCalon.klikUrut}
                                />
                              </th>
                              <th className="w-36 text-right" aria-sort={urutCalon.ariaUrut('harga')}>
                                <UrutJudul
                                  label="Harga (Rp)"
                                  kunci="harga"
                                  urut={urutCalon.urut}
                                  onKlik={urutCalon.klikUrut}
                                />
                              </th>
                              <th className="w-28 text-right" aria-sort={urutCalon.ariaUrut('stok')}>
                                <UrutJudul label="Stok" kunci="stok" urut={urutCalon.urut} onKlik={urutCalon.klikUrut} />
                              </th>
                              <th className="w-44 text-right">Butuh untuk 1 produk</th>
                              <th className="w-28 text-right">Kali pakai</th>
                            </tr>
                          </thead>
                          <tbody>
                            {calonUrut.map((b) => {
                              const aktif = b.id in centang
                              return (
                                <tr key={b.id} className={aktif ? 'baris-ubah' : undefined}>
                                  <td>
                                    <input
                                      type="checkbox"
                                      checked={aktif}
                                      onChange={(e) => centangBahan(b.id, e.target.checked)}
                                      aria-label={`Centang bahan ${b.kode}`}
                                      className="cek-bahan"
                                    />
                                  </td>
                                  <td>
                                    <p className="font-semibold leading-snug">{b.nama}</p>
                                    <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">{b.kode}</p>
                                  </td>
                                  <td className="angka text-right">
                                    Rp.{angka(b.harga)}
                                    {b.satuan && (
                                      <span className="text-[0.7rem] text-[var(--tinta-samar)]"> / {b.satuan}</span>
                                    )}
                                  </td>
                                  <td
                                    className={`angka text-right ${b.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}
                                  >
                                    {angka(b.kuantitas)} {b.satuan}
                                  </td>
                                  <td className="text-right">
                                    {b.cara_hitung === 'kemasan' ? (
                                      (pecahanPer.get(b.id)?.length ?? 0) > 0 && b.produk_per_kemasan > 0 ? (
                                        <select
                                          value={String(centangPer[b.id] ?? 0)}
                                          onChange={(e) =>
                                            setCentangPer((lama) => ({ ...lama, [b.id]: Number(e.target.value) }))
                                          }
                                          disabled={!aktif}
                                          aria-label={`Ukuran potongan ${b.kode}`}
                                          className="isian isian-ringkas"
                                        >
                                          <option value="0">
                                            1 {b.satuan || 'kemasan'} untuk {angka(b.produk_per_kemasan)} produk
                                          </option>
                                          {(pecahanPer.get(b.id) ?? []).map((n) => (
                                            <option key={n} value={String(n)}>
                                              1 {b.satuan || 'kemasan'} untuk {angka(n)} produk
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <span
                                          className={`text-[0.75rem] ${
                                            b.produk_per_kemasan > 0
                                              ? 'text-[var(--tinta-samar)]'
                                              : 'text-[var(--color-keluar)]'
                                          }`}
                                        >
                                          {b.produk_per_kemasan > 0
                                            ? `1 ${b.satuan || 'kemasan'} untuk ${angka(b.produk_per_kemasan)} produk`
                                            : 'Isi takarannya di Daftar Bahan'}
                                        </span>
                                      )
                                    ) : (
                                      <Penghitung
                                        buta={!aktif}
                                        label={`Butuh 1 produk ${b.kode}`}
                                        nilai={centang[b.id] ?? ''}
                                        onNilai={(v) => setCentang((lama) => ({ ...lama, [b.id]: v }))}
                                      />
                                    )}
                                  </td>
                                  <td className="text-right">
                                    {b.cara_hitung === 'kemasan' ? (
                                      <Penghitung
                                        buta={!aktif || b.produk_per_kemasan <= 0}
                                        label={`Kali pakai ${b.kode}`}
                                        nilai={centang[b.id] ?? ''}
                                        onNilai={(v) => setCentang((lama) => ({ ...lama, [b.id]: v }))}
                                      />
                                    ) : (
                                      <span className="text-[0.75rem] text-[var(--tinta-samar)]">—</span>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex justify-end">
                        <button type="button" className="tombol tombol-utama" onClick={kunciPilihan}>
                          <Plus size={16} />
                          Pilih Bahan
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {jenisTab !== 'setengah' && (
                <div className="kaca-dalam flex flex-col gap-3 p-3">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Layers size={15} />
                      </span>
                      <div>
                        <h3 className="bagian-judul">
                          {jenisTab === 'setengah2'
                            ? 'Pakai barang P1'
                            : jenisTab === 'setengah3'
                              ? 'Pakai barang P2'
                              : 'Pakai barang P3 atau barang jadi beli'}
                        </h3>
                        <p className="bagian-sub">
                          {jenisTab === 'setengah2'
                            ? 'P1 dibuat di tab Proses Barang 1, barang jadi beli dicatat di Input Barang Jadi. Yang stoknya sudah ada bisa masuk komposisi.'
                            : jenisTab === 'setengah3'
                              ? 'P2 dibuat di tab Proses Barang 2, barang jadi beli dicatat di Input Barang Jadi. Yang stoknya sudah ada bisa masuk komposisi.'
                              : 'P3 dibuat di tab Proses Barang 3, barang jadi beli dicatat di Input Barang Jadi. Keduanya bisa langsung masuk bundel.'}
                        </p>
                      </div>
                    </div>
                    <span className="chip chip-kaca">
                      {kandidatKomponen.length} {labelTingkatKomponen}
                    </span>
                  </div>

                  {kandidatKomponen.length === 0 ? (
                    <p className="bantuan">
                      {jenisTab === 'setengah2'
                        ? daftarSetengah.length === 0 && daftarBeli.length === 0
                          ? 'Belum ada barang P1 atau barang jadi beli. Buat di Proses Barang 1 atau Input Barang Jadi.'
                          : 'Template yang memakai template ini tidak ditampilkan, supaya komposisi tidak melingkar.'
                        : jenisTab === 'setengah3'
                          ? daftarSetengah2.length === 0 && daftarBeli.length === 0
                            ? 'Belum ada barang P2 atau barang jadi beli. Buat di Proses Barang 2 atau Input Barang Jadi.'
                            : 'Template yang memakai template ini tidak ditampilkan, supaya komposisi tidak melingkar.'
                          : daftarSetengah3.length === 0 && daftarBeli.length === 0
                            ? 'Belum ada barang P3 atau barang jadi beli. Buat di Proses Barang 3 atau Input Barang Jadi.'
                            : 'Template yang memakai template ini tidak ditampilkan, supaya komposisi tidak melingkar.'}
                    </p>
                  ) : kandidatUrut.length === 0 ? (
                    <p className="bantuan">Semua barang {labelTingkatKomponen} sudah masuk komposisi.</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-end gap-2.5">
                        <label className="ruas w-64 max-w-full">
                          <span className="label">Cari barang {labelTingkatKomponen}</span>
                          <div className="relative">
                            <Search
                              size={15}
                              aria-hidden
                              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-samar)]"
                            />
                            <input
                              value={cariKomponen}
                              onChange={(e) => setCariKomponen(e.target.value)}
                              autoComplete="off"
                              spellCheck={false}
                              placeholder="Mis. Body"
                              aria-label={`Cari barang ${labelTingkatKomponen}`}
                              className="isian isian-ikon"
                            />
                          </div>
                        </label>
                        <p className="bantuan min-w-40 flex-1 leading-relaxed">
                          {cariKomponen.trim()
                            ? `${kandidatCari.length} dari ${kandidatUrut.length} barang cocok dengan “${cariKomponen.trim()}”.`
                            : `${kandidatUrut.length} barang belum masuk komposisi.`}
                        </p>
                      </div>

                      {kandidatCari.length === 0 ? (
                        <p className="bantuan">
                          Tidak ada barang {labelTingkatKomponen} bernama “{cariKomponen.trim()}”. Coba kata lain,
                          atau kosongkan kotak cari.
                        </p>
                      ) : (
                      <>
                      <div className="tabel-gulir">
                        <table className="tabel">
                          <thead>
                            <tr>
                              <th className="w-14">Pilih</th>
                              <th>{labelTingkatKomponen} di gudang</th>
                              <th className="w-32 text-right">HPP 1 buah (Rp)</th>
                              <th className="w-24 text-right">Stok</th>
                              <th className="w-40">Cara pakai</th>
                              <th className="w-40 text-right">Jumlah</th>
                            </tr>
                          </thead>
                          <tbody>
                            {kandidatCari.map(({ t, hpp, stok }) => {
                              const aktif = t.id in centangK
                              const labelBaris = t.dibeli ? 'barang jadi beli' : labelTingkatKomponen
                              return (
                                <tr key={t.id} className={aktif ? 'baris-ubah' : undefined}>
                                  <td>
                                    <input
                                      type="checkbox"
                                      checked={aktif}
                                      onChange={(e) => centangKomponen(t.id, e.target.checked)}
                                      aria-label={`Centang ${labelBaris} ${t.nama}`}
                                      className="cek-bahan"
                                    />
                                  </td>
                                  <td>
                                    <p className="font-semibold leading-snug">{t.nama}</p>
                                    <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                                      {labelBaris} · {t.id}
                                    </p>
                                  </td>
                                  <td className="angka text-right">Rp.{angka(hpp)}</td>
                                  <td className={`angka text-right ${stok <= 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                                    {angka(stok)} buah
                                  </td>
                                  <td>
                                    <select
                                      value={centangKCara[t.id] ?? 'produk'}
                                      onChange={(e) =>
                                        setCentangKCara((lama) => ({
                                          ...lama,
                                          [t.id]: e.target.value as 'produk' | 'kemasan',
                                        }))
                                      }
                                      disabled={!aktif}
                                      aria-label={`Cara pakai ${t.nama}`}
                                      className="isian isian-ringkas"
                                    >
                                      <option value="produk">Per produk</option>
                                      <option value="kemasan">Per kemasan</option>
                                    </select>
                                  </td>
                                  <td className="text-right">
                                    <Penghitung
                                      label={
                                        centangKCara[t.id] === 'kemasan'
                                          ? `1 unit ${t.nama} untuk N produk`
                                          : `Butuh 1 produk ${t.nama}`
                                      }
                                      nilai={centangK[t.id] ?? ''}
                                      onNilai={(v) => setCentangK((lama) => ({ ...lama, [t.id]: v }))}
                                      buta={!aktif}
                                    />
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex justify-end">
                        <button type="button" className="tombol tombol-utama" onClick={kunciPilihanK}>
                          <Plus size={16} />
                          Pilih {labelTingkatKomponen}
                        </button>
                      </div>
                      </>
                      )}
                    </>
                  )}
                </div>
                )}

                <div className="kaca-dalam flex flex-col gap-3 p-3">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Boxes size={15} />
                      </span>
                      <div>
                        <h3 className="bagian-judul">Pakai bahan packing</h3>
                        <p className="bagian-sub">
                          Dus, lakban, bubble, dan label diambil dari Input Bahan Packing, bukan
                          dari Daftar Bahan.
                        </p>
                      </div>
                    </div>
                    <span className="chip chip-kaca">{packing.length} packing</span>
                  </div>

                  {packing.length === 0 ? (
                    <p className="bantuan">
                      Belum ada bahan packing. Isi menu Input Bahan Packing kalau barang ini
                      memakai dus atau pelapis saat dibuat.
                    </p>
                  ) : (
                    <>
                      <div className="grid items-end gap-3.5 sm:grid-cols-12">
                        <label className="ruas sm:col-span-4">
                          <span className="label">Kategori packing</span>
                          <select
                            value={kategoriP}
                            onChange={(e) => {
                              setKategoriP(e.target.value)
                              setCentangP({})
                            }}
                            aria-label="Kategori packing template"
                            className="isian"
                          >
                            <option value="">Pilih kategori…</option>
                            {daftarKategoriP.map((k) => (
                              <option key={k} value={k}>
                                {k}
                              </option>
                            ))}
                          </select>
                        </label>
                        <p className="bantuan sm:col-span-8">
                          {!kategoriP
                            ? 'Pilih satu kategori dulu. Bahan packing di kategori itu muncul di bawah, lengkap dengan stok dan harganya.'
                            : calonPList.length === 0
                              ? `Semua bahan packing kategori ${kategoriP} sudah masuk komposisi.`
                              : `${calonPList.length} bahan packing kategori ${kategoriP} belum masuk komposisi. Centang yang dipakai, lalu tulis kebutuhannya.`}
                        </p>
                      </div>

                      {calonPList.length > 0 && (
                        <>
                          <div className="tabel-gulir">
                            <table className="tabel">
                              <thead>
                                <tr>
                                  <th className="w-14">Pilih</th>
                                  <th aria-sort={urutCalonP.ariaUrut('nama')}>
                                    <UrutJudul
                                      label="Packing di gudang"
                                      kunci="nama"
                                      urut={urutCalonP.urut}
                                      onKlik={urutCalonP.klikUrut}
                                    />
                                  </th>
                                  <th className="w-36 text-right" aria-sort={urutCalonP.ariaUrut('harga')}>
                                    <UrutJudul
                                      label="Harga (Rp)"
                                      kunci="harga"
                                      urut={urutCalonP.urut}
                                      onKlik={urutCalonP.klikUrut}
                                    />
                                  </th>
                                  <th className="w-28 text-right" aria-sort={urutCalonP.ariaUrut('stok')}>
                                    <UrutJudul
                                      label="Stok"
                                      kunci="stok"
                                      urut={urutCalonP.urut}
                                      onKlik={urutCalonP.klikUrut}
                                    />
                                  </th>
                                  <th className="w-44 text-right">Butuh untuk 1 produk</th>
                                  <th className="w-28 text-right">Kali pakai</th>
                                </tr>
                              </thead>
                              <tbody>
                                {calonPUrut.map((p) => {
                                  const aktif = p.id in centangP
                                  return (
                                    <tr key={p.id} className={aktif ? 'baris-ubah' : undefined}>
                                      <td>
                                        <input
                                          type="checkbox"
                                          checked={aktif}
                                          onChange={(e) => centangPacking(p.id, e.target.checked)}
                                          aria-label={`Centang packing ${p.kode}`}
                                          className="cek-bahan"
                                        />
                                      </td>
                                      <td>
                                        <p className="font-semibold leading-snug">{p.nama}</p>
                                        <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">{p.kode}</p>
                                      </td>
                                      <td className="angka text-right">
                                        Rp.{angka(p.harga)}
                                        {p.satuan && (
                                          <span className="text-[0.7rem] text-[var(--tinta-samar)]"> / {p.satuan}</span>
                                        )}
                                      </td>
                                      <td
                                        className={`angka text-right ${p.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}
                                      >
                                        {angka(p.kuantitas)} {p.satuan}
                                      </td>
                                      <td className="text-right">
                                        {p.cara_hitung === 'kemasan' ? (
                                          (pecahanPerP.get(p.id)?.length ?? 0) > 0 && p.paket_per_kemasan > 0 ? (
                                            <select
                                              value={String(centangPPer[p.id] ?? 0)}
                                              onChange={(e) =>
                                                setCentangPPer((lama) => ({ ...lama, [p.id]: Number(e.target.value) }))
                                              }
                                              disabled={!aktif}
                                              aria-label={`Ukuran potongan ${p.kode}`}
                                              className="isian isian-ringkas"
                                            >
                                              <option value="0">
                                                1 {p.satuan || 'kemasan'} untuk {angka(p.paket_per_kemasan)} paket
                                              </option>
                                              {(pecahanPerP.get(p.id) ?? []).map((n) => (
                                                <option key={n} value={String(n)}>
                                                  1 {p.satuan || 'kemasan'} untuk {angka(n)} paket
                                                </option>
                                              ))}
                                            </select>
                                          ) : (
                                            <span
                                              className={`text-[0.75rem] ${
                                                p.paket_per_kemasan > 0
                                                  ? 'text-[var(--tinta-samar)]'
                                                  : 'text-[var(--color-keluar)]'
                                              }`}
                                            >
                                              {p.paket_per_kemasan > 0
                                                ? `1 ${p.satuan || 'kemasan'} untuk ${angka(p.paket_per_kemasan)} paket`
                                                : 'Isi takarannya di Input Bahan Packing'}
                                            </span>
                                          )
                                        ) : (
                                          <Penghitung
                                            buta={!aktif}
                                            label={`Butuh 1 produk ${p.kode}`}
                                            nilai={centangP[p.id] ?? ''}
                                            onNilai={(v) => setCentangP((lama) => ({ ...lama, [p.id]: v }))}
                                          />
                                        )}
                                      </td>
                                      <td className="text-right">
                                        {p.cara_hitung === 'kemasan' ? (
                                          <Penghitung
                                            buta={!aktif || p.paket_per_kemasan <= 0}
                                            label={`Kali pakai ${p.kode}`}
                                            nilai={centangP[p.id] ?? ''}
                                            onNilai={(v) => setCentangP((lama) => ({ ...lama, [p.id]: v }))}
                                          />
                                        ) : (
                                          <span className="text-[0.75rem] text-[var(--tinta-samar)]">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                          <div className="flex justify-end">
                            <button type="button" className="tombol tombol-utama" onClick={kunciPilihanP}>
                              <Plus size={16} />
                              Pilih Packing
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Boxes size={15} />
                      </span>
                      <h3 className="bagian-judul">Komposisi 1 produk</h3>
                    </div>
                    <span className="chip chip-kaca">{teksSusun}</span>
                  </div>

                  {susun.length === 0 ? (
                    <p className="bantuan">
                      {jenisTab === 'setengah'
                        ? 'Belum ada komposisi. Centang bahan atau packing di atas, lalu tekan Pilih untuk menguncinya ke sini.'
                        : jenisTab === 'setengah2'
                          ? 'Belum ada komposisi. Centang bahan, packing, atau ½ jadi di atas, lalu tekan Pilih untuk menguncinya ke sini.'
                          : jenisTab === 'setengah3'
                            ? 'Belum ada komposisi. Centang bahan, packing, atau ½ jadi 2 di atas, lalu tekan Pilih untuk menguncinya ke sini.'
                            : 'Belum ada komposisi. Centang bahan, packing, atau ½ jadi 3 di atas, lalu tekan Pilih untuk menguncinya ke sini.'}
                    </p>
                  ) : (
                    <div className="tabel-gulir">
                      <table className="tabel">
                        <thead>
                          <tr>
                            <th className="w-10">
                              <UrutNo onKlik={urutSusun.urutAwal} />
                            </th>
                            <th aria-sort={urutSusun.ariaUrut('bahan')}>
                              <UrutJudul label="Isi" kunci="bahan" urut={urutSusun.urut} onKlik={urutSusun.klikUrut} />
                            </th>
                            <th className="w-44 text-right" aria-sort={urutSusun.ariaUrut('butuh')}>
                              <UrutJudul
                                label="Butuh untuk 1 produk"
                                kunci="butuh"
                                urut={urutSusun.urut}
                                onKlik={urutSusun.klikUrut}
                              />
                            </th>
                            <th className="w-28 text-right" aria-sort={urutSusun.ariaUrut('kali')}>
                              <UrutJudul label="Kali pakai" kunci="kali" urut={urutSusun.urut} onKlik={urutSusun.klikUrut} />
                            </th>
                            <th className="w-28 text-right" aria-sort={urutSusun.ariaUrut('harga')}>
                              <UrutJudul label="Harga" kunci="harga" urut={urutSusun.urut} onKlik={urutSusun.klikUrut} />
                            </th>
                            <th className="w-32 text-right" aria-sort={urutSusun.ariaUrut('biaya')}>
                              <UrutJudul
                                label="Biaya 1 produk"
                                kunci="biaya"
                                urut={urutSusun.urut}
                                onKlik={urutSusun.klikUrut}
                              />
                            </th>
                            <th className="w-28 text-right" aria-sort={urutSusun.ariaUrut('sisa')}>
                              <UrutJudul label="Sisa stok" kunci="sisa" urut={urutSusun.urut} onKlik={urutSusun.klikUrut} />
                            </th>
                            <th className="w-12 text-right">Hapus</th>
                          </tr>
                        </thead>
                        <tbody>
                          {susunUrut.map((s, i) => {
                            const kunci = susunKunci(s)
                            const b = petaBahan.get(s.bahan_id)
                            const p = petaPacking.get(s.packing_id)
                            const kode = s.komponen_id
                              ? ''
                              : s.packing_id
                                ? p?.kode ?? 'packing terhapus'
                                : b?.kode ?? 'bahan terhapus'
                            const kemasan = s.packing_id
                              ? p?.cara_hitung === 'kemasan'
                              : b?.cara_hitung === 'kemasan'
                            const takaran = s.packing_id ? p?.paket_per_kemasan ?? 0 : b?.produk_per_kemasan ?? 0
                            const satuan = s.packing_id ? p?.satuan ?? '' : b?.satuan ?? ''
                            const pecahan = s.packing_id
                              ? pecahanPerP.get(s.packing_id) ?? []
                              : pecahanPer.get(s.bahan_id) ?? []
                            const labelTakaran = s.packing_id ? 'paket' : 'produk'
                            const opsiKomponen = s.komponen_id ? pecahanPerT.get(s.komponen_id) ?? [] : []
                            const perProduk = biayaSusun(s)
                            const sisa = sisaSusun(s)
                            return (
                              <tr key={kunci}>
                                <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                                <td>
                                  <p className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                                    {namaSusun(s)}
                                    {s.komponen_id && (
                                      <span className="chip chip-kaca">
                                        {labelJenis(petaTemplate.get(s.komponen_id)?.jenis ?? 'setengah')}
                                      </span>
                                    )}
                                    {s.packing_id && <span className="chip chip-kaca">packing</span>}
                                  </p>
                                  <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                                    {s.komponen_id
                                      ? `HPP Rp.${angka(hppSatuanSusun(s))}`
                                      : s.packing_id
                                        ? `${kode} · ${p?.kategori ?? ''}`
                                        : `${kode} · ${b?.kategori ?? ''}`}
                                  </p>
                                </td>
                                <td className="text-right">
                                  {s.komponen_id ? (
                                    <div className="flex flex-col items-end gap-1">
                                      <select
                                        value={s.caraKomponen ?? 'produk'}
                                        onChange={(e) =>
                                          ubahCaraKomponen(kunci, e.target.value as 'produk' | 'kemasan')
                                        }
                                        aria-label={`Cara pakai ${namaSusun(s)}`}
                                        className="isian isian-ringkas"
                                      >
                                        <option value="produk">Per produk</option>
                                        <option value="kemasan">Per kemasan</option>
                                      </select>
                                      {s.caraKomponen === 'kemasan' && opsiKomponen.length > 0 ? (
                                        <select
                                          value={String(s.per ?? 0)}
                                          onChange={(e) => {
                                            const n = Number(e.target.value)
                                            ubahSusun(kunci, {
                                              teks: angka(n),
                                              per: n,
                                              jumlah: n > 0 ? bulat(1 / n) : 0,
                                            })
                                          }}
                                          aria-label={`Jumlah ${namaSusun(s)}`}
                                          className="isian isian-ringkas"
                                        >
                                          {opsiKomponen.map((n) => (
                                            <option key={n} value={String(n)}>
                                              1 unit untuk {angka(n)} produk
                                            </option>
                                          ))}
                                          {s.per > 0 && !opsiKomponen.includes(s.per) && (
                                            <option value={String(s.per)}>
                                              1 unit untuk {angka(s.per)} produk
                                            </option>
                                          )}
                                          {!(s.per > 0) && <option value="0">Pilih ukuran…</option>}
                                        </select>
                                      ) : (
                                        <Penghitung
                                          label={
                                            s.caraKomponen === 'kemasan'
                                              ? `1 unit ${namaSusun(s)} untuk N produk`
                                              : `Butuh ${namaSusun(s)}`
                                          }
                                          nilai={s.teks}
                                          onNilai={(v) => {
                                            const n = numerik(v)
                                            const kemasan = s.caraKomponen === 'kemasan'
                                            const jumlah = !(n > 0) ? 0 : kemasan ? 1 / n : n
                                            ubahSusun(kunci, {
                                              teks: v,
                                              jumlah: bulat(jumlah),
                                              per: kemasan && n > 0 ? bulat(n) : 0,
                                            })
                                          }}
                                        />
                                      )}
                                    </div>
                                  ) : kemasan ? (
                                    takaran > 0 && pecahan.length > 0 ? (
                                      <select
                                        value={String(s.per ?? 0)}
                                        onChange={(e) => ubahSusun(kunci, { per: Number(e.target.value) })}
                                        aria-label={`Ukuran potongan ${kode}`}
                                        className="isian isian-ringkas"
                                      >
                                        <option value="0">
                                          1 {satuan || 'kemasan'} untuk {angka(takaran)} {labelTakaran}
                                        </option>
                                        {pecahan.map((n) => (
                                          <option key={n} value={String(n)}>
                                            1 {satuan || 'kemasan'} untuk {angka(n)} {labelTakaran}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <span
                                        className={`text-[0.75rem] ${
                                          takaran > 0
                                            ? 'text-[var(--tinta-samar)]'
                                            : 'text-[var(--color-keluar)]'
                                        }`}
                                      >
                                        {takaran > 0
                                          ? `1 ${satuan || 'kemasan'} untuk ${angka(takaran)} ${labelTakaran}`
                                          : s.packing_id
                                            ? 'takaran belum diisi di Input Bahan Packing'
                                            : 'takaran belum diisi di Daftar Bahan'}
                                      </span>
                                    )
                                  ) : (
                                    <Penghitung
                                      label={`Pakai ${kode}`}
                                      nilai={s.teks}
                                      onNilai={(v) => ubahSusun(kunci, { teks: v, jumlah: bulat(numerik(v)) || 0 })}
                                    />
                                  )}
                                </td>
                                <td className="text-right">
                                  {s.komponen_id ? (
                                    <span className="text-[0.75rem] text-[var(--tinta-samar)]">—</span>
                                  ) : kemasan ? (
                                    <Penghitung
                                      label={`Kali pakai ${kode}`}
                                      nilai={s.teks}
                                      onNilai={(v) => ubahSusun(kunci, { teks: v, jumlah: bulat(numerik(v)) || 0 })}
                                    />
                                  ) : pecahan.length > 0 ? (
                                    <select
                                      value={String(s.per ?? 0)}
                                      onChange={(e) => ubahSusun(kunci, { per: Number(e.target.value) })}
                                      aria-label={`Potongan ${kode}`}
                                      className="isian isian-ringkas"
                                    >
                                      <option value="0">Utuh</option>
                                      {pecahan.map((n) => (
                                        <option key={n} value={String(n)}>
                                          Jadi {angka(n)} bagian
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="text-[0.75rem] text-[var(--tinta-samar)]">—</span>
                                  )}
                                </td>
                                <td className="angka text-right">
                                  {s.komponen_id
                                    ? `Rp.${angka(hppSatuanSusun(s))}`
                                    : `Rp.${angka(hargaSusun(s))}`}
                                </td>
                                <td className="angka text-right font-semibold">Rp.{angka(perProduk)}</td>
                                <td className={`angka text-right ${sisa <= 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                                  {angka(sisa)} {s.komponen_id ? petaTemplate.get(s.komponen_id)?.satuan || 'buah' : satuan}
                                </td>
                                <td className="text-right">
                                  <button
                                    type="button"
                                    onClick={() => keluarSusun(kunci)}
                                    title="Keluarkan dari komposisi"
                                    aria-label={`Keluarkan ${namaSusun(s)}`}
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
                    <b>Dihitung per produk</b>: tulis berapa lembar atau berapa buah yang habis untuk 1 barang.
                    <b> Dihitung per kemasan</b>: untuk bahan yang dipakai dikit-dikit, mis. lem, tinta atau resin,
                    takarannya sudah ditulis di Daftar Bahan atau Input Bahan Packing (1 kemasan untuk berapa produk), lalu <b>Kali pakai</b>
                    dipakai kalau satu produk menghabiskannya lebih dari sekali: lem dua lapis = 2. Bahan yang
                    punya beberapa ukuran potongan (mis. 1 triplek jadi 10 atau 5 bagian) bisa dipilih di kolom
                    kebutuhannya. Dua-duanya memotong stok gudang sebanding jumlah yang dibuat, dan produksi
                    ditolak kalau stoknya tidak cukup.                    {jenisTab !== 'setengah' && ` Baris ${labelTingkatKomponen} bisa dihitung per produk (butuh berapa unit untuk 1 produk) atau per kemasan (1 unit untuk berapa produk). Pilih di kolom kebutuhannya. HPP-nya dari produksi terakhir, dan stoknya ikut terpotong saat produksi dicatat.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="bantuan">
                    {!formT.nama.trim()
                      ? 'Isi nama barangnya dulu di atas.'
                      : susun.length === 0
                        ? jenisTab === 'setengah'
                          ? 'Centang minimal satu bahan atau packing, lalu tekan Pilih.'
                          : jenisTab === 'setengah2'
                            ? 'Centang minimal satu bahan, packing, atau ½ jadi, lalu tekan Pilih.'
                            : jenisTab === 'setengah3'
                              ? 'Centang minimal satu bahan, packing, atau ½ jadi 2, lalu tekan Pilih.'
                              : 'Centang minimal satu bahan, packing, atau ½ jadi 3, lalu tekan Pilih.'
                        : !susunSah
                          ? 'Jumlah pemakaian tiap komposisi harus lebih dari nol.'
                          : `Siap dibuat: ${teksSusun}, HPP 1 produk Rp.${angka(hppSiap)}.`}
                  </span>
                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    {ubahT && (
                      <button type="button" className="tombol tombol-batal" onClick={resetWizard}>
                        <X size={15} />
                        Batal
                      </button>
                    )}
                    <button
                      type="submit"
                      className="tombol tombol-utama"
                      disabled={sibuk || !formT.nama.trim() || !susunSah}
                    >
                      {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      {ubahT
                        ? izinMaster(peran)
                          ? 'Simpan perubahan'
                          : 'Kirim permintaan izin'
                        : `Buat ${namaWizard}`}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  {jenisTab === 'jadi' ? <Package size={15} /> : <Layers size={15} />}
                </span>
                <div>
                  <h2 className="bagian-judul">Daftar {namaWizard}</h2>
                  <p className="bagian-sub">Tekan sebuah baris untuk mengubah komposisinya di form atas.</p>
                </div>
              </div>
              <span className="chip chip-kaca">
                {daftarTab.length}{' '}
                {jenisTab === 'setengah'
                  ? 'proses 1'
                  : jenisTab === 'setengah2'
                    ? 'proses 2'
                    : jenisTab === 'setengah3'
                      ? 'proses 3'
                      : 'template'}
              </span>
            </div>

            {daftar.length === 0 ? (
              <div className="kosong flex-1 justify-center">
                <span className="kosong-ikon">
                  {jenisTab === 'jadi' ? <Package size={20} /> : <Layers size={20} />}
                </span>
                <p className="kosong-teks">Belum ada {namaWizard}. Buat satu di form atas.</p>
              </div>
            ) : daftarTab.length === 0 ? (
              <p className="bantuan">Belum ada {namaWizard}. Buat satu di form atas.</p>
            ) : (
              <div className="tabel-gulir">
                <table className="tabel">
                  <thead>
                    <tr>
                      <th className="w-10">
                        <UrutNo onKlik={urutTemplate.urutAwal} />
                      </th>
                      <th aria-sort={urutTemplate.ariaUrut('nama')}>
                        <UrutJudul
                          label="Nama Template"
                          kunci="nama"
                          urut={urutTemplate.urut}
                          onKlik={urutTemplate.klikUrut}
                        />
                      </th>
                      <th className="w-24 text-right" aria-sort={urutTemplate.ariaUrut('bahan')}>
                        <UrutJudul label="Isi" kunci="bahan" urut={urutTemplate.urut} onKlik={urutTemplate.klikUrut} />
                      </th>
                      <th className="w-36 text-right" aria-sort={urutTemplate.ariaUrut('hpp')}>
                        <UrutJudul
                          label="HPP 1 Produk"
                          kunci="hpp"
                          urut={urutTemplate.urut}
                          onKlik={urutTemplate.klikUrut}
                        />
                      </th>
                      <th className="w-12 text-right">Ubah</th>
                      <th className="w-12 text-right">Hapus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daftarUrut.map((t, i) => (
                      <tr
                        key={t.id}
                        className={t.id === ubahT ? 'baris-ubah' : undefined}
                        onClick={() => bukaTemplateAman(t)}
                      >
                        <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                        <td>
                          <p className="font-semibold leading-snug">{t.nama}</p>
                          {t.catatan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{t.catatan}</p>}
                        </td>
                        <td className="angka text-right">{isiUrut(t.id).length}</td>
                        <td className="angka text-right font-semibold">Rp.{angka(hppTemplate(t.id))}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              bukaTemplateAman(t)
                            }}
                            disabled={sibuk}
                            title="Ubah nama template"
                            aria-label={`Ubah ${t.nama}`}
                            className="tautan-ikon"
                          >
                            <Pencil size={14} />
                          </button>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              void hapusTemplate(t)
                            }}
                            disabled={sibuk}
                            title="Hapus template"
                            aria-label={`Hapus ${t.nama}`}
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

        </>
      ) : tab === 'bundling' ? (
        <>
          <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  {bUbah ? <Pencil size={15} /> : <Plus size={15} />}
                </span>
                <div>
                  <h2 className="bagian-judul">{bUbah ? 'Ubah bundling' : 'Buat bundling'}</h2>
                  <p className="bagian-sub">
                    Tulis nama paketnya, lalu centang barang jadi yang masuk 1 paket. Contoh: seragam 1,
                    dasi 1, topi 1. Isinya diambil dari barang jadi buatan sendiri dan barang jadi yang
                    dibeli.
                  </p>
                </div>
              </div>

            </div>

            {minta && (
              <PanelIzin
                minta={minta}
                onTutup={() => setMinta(null)}
                onTerkirim={(teks) => {
                  setMinta(null)
                  resetBundling()
                  setPesan({ nada: 'ok', teks })
                  void muat()
                }}
              />
            )}

            <form className="flex flex-col gap-4" onSubmit={simpanBundling}>
              {barisBundling.map((b, i) => {
                const kandidat = kandidatBundlingUntuk(b.cari)
                return (
                  <div key={b.kunci} className="kaca-dalam flex flex-col gap-3.5 p-3.5 sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[0.78rem] font-semibold text-[var(--tinta-lembut)]">
                        Bundling {i + 1}
                      </p>
                      {barisBundling.length > 1 && bUbah === null && (
                        <button
                          type="button"
                          className="tautan-ikon tautan-bahaya hapus-baris-catat"
                          onClick={() => hapusBarisBundling(b.kunci)}
                          title={`Hapus bundling ${i + 1}`}
                          aria-label={`Hapus bundling ${i + 1}`}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      )}
                    </div>
                    <div className="grid gap-3.5 sm:grid-cols-12">
                      <label className="ruas sm:col-span-4">
                        <span className="label">Nama bundling</span>
                        <input
                          value={b.nama}
                          onChange={(e) => ubahBarisBundling(b.kunci, { nama: e.target.value })}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="Mis. Paket seragam sekolah"
                          aria-label="Nama bundling"
                          className="isian"
                        />
                      </label>
                      <label className="ruas sm:col-span-3">
                        <span className="label">Harga jual 1 paket (boleh kosong)</span>
                        <RupiahInput
                          nilai={b.jual}
                          onNilai={(v) => ubahBarisBundling(b.kunci, { jual: v })}
                          aria-label="Harga jual bundling"
                        />
                      </label>
                      <label className="ruas sm:col-span-5">
                        <span className="label">Catatan (boleh kosong)</span>
                        <input
                          value={b.catatan}
                          onChange={(e) => ubahBarisBundling(b.kunci, { catatan: e.target.value })}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="Mis. isi 3 barang, ukuran M"
                          aria-label="Catatan bundling"
                          className="isian"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-end gap-3">
                      <label className="ruas min-w-56 flex-1">
                        <span className="label">Cari barang jadi</span>
                        <input
                          value={b.cari}
                          onChange={(e) => ubahBarisBundling(b.kunci, { cari: e.target.value })}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="Nama barang jadi…"
                          aria-label="Cari barang jadi untuk bundling"
                          className="isian"
                        />
                      </label>
                      <p className="bantuan min-w-40 flex-1 leading-relaxed">
                        {b.cari.trim()
                          ? `${kandidat.length} barang jadi cocok dengan “${b.cari.trim()}”.`
                          : `${kandidat.length} barang jadi bisa dipakai.`}
                      </p>
                    </div>

                    {kandidat.length === 0 ? (
                      <p className="bantuan">
                        {b.cari.trim()
                          ? `Tidak ada barang jadi bernama “${b.cari.trim()}”. Coba kata lain.`
                          : 'Belum ada barang jadi. Selesaikan dulu barang di Template Barang atau catat barang beli di Input Barang Jadi.'}
                      </p>
                    ) : (
                      <div className="tabel-gulir">
                        <table className="tabel">
                          <thead>
                            <tr>
                              <th className="w-14">Pilih</th>
                              <th>Barang jadi di gudang</th>
                              <th className="w-28 text-right">Stok</th>
                              <th className="w-40 text-right">Jumlah per paket</th>
                            </tr>
                          </thead>
                          <tbody>
                            {kandidat.map((s) => {
                              const aktif = s.template_id in b.isi
                              const barang = petaTemplate.get(s.template_id)
                              return (
                                <tr key={s.template_id} className={aktif ? 'baris-ubah' : undefined}>
                                  <td>
                                    <input
                                      type="checkbox"
                                      checked={aktif}
                                      onChange={(e) => pilihIsiBundlingBaris(b.kunci, s.template_id, e.target.checked)}
                                      aria-label={`Pakai ${s.template_nama} di bundling`}
                                      className="cek-bahan"
                                    />
                                  </td>
                                  <td>
                                    <p className="font-semibold leading-snug">{s.template_nama}</p>
                                    <p className="text-[0.72rem] text-[var(--tinta-samar)]">
                                      {barang?.dibeli ? 'barang jadi beli' : 'hasil produksi'}
                                    </p>
                                  </td>
                                  <td className={`angka text-right ${s.stok <= 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                                    {angka(s.stok)} buah
                                  </td>
                                  <td className="text-right">
                                    <Penghitung
                                      label={`Jumlah ${s.template_nama} per paket`}
                                      nilai={b.isi[s.template_id] ?? ''}
                                      onNilai={(v) =>
                                        ubahBarisBundling(b.kunci, { isi: { ...b.isi, [s.template_id]: v } })
                                      }
                                      buta={!aktif}
                                    />
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {Object.keys(b.isi).length > 0 && (
                      <p className="bantuan">
                        HPP 1 paket Rp.{angka(hppBundlingBaris(b.isi))}
                      </p>
                    )}
                  </div>
                )
              })}

              <div className="flex flex-wrap items-center justify-between gap-3">
                {bUbah === null && (
                  <button type="button" className="tombol tombol-halus" onClick={tambahBarisBundling}>
                    <Plus size={16} />
                    Tambah baris
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    className="tombol tombol-utama"
                    disabled={bSibuk || barisBundling.every((b) => kandidatBundlingUntuk(b.cari).length === 0)}
                  >
                    {bSibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    {bSibuk ? 'Menyimpan…' : bUbah ? 'Simpan perubahan' : 'Simpan bundling'}
                  </button>
                  {bUbah && (
                    <button type="button" className="tombol tombol-halus" onClick={resetBundling} disabled={bSibuk}>
                      <X size={16} /> Batal ubah
                    </button>
                  )}
                </div>
              </div>
            </form>
          </section>

          <section className="kaca-dalam flex flex-col gap-3 p-3">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <Boxes size={15} />
                </span>
                <div>
                  <h3 className="bagian-judul">Daftar bundling</h3>
                  <p className="bagian-sub">Klik nama paket untuk melihat isinya.</p>
                </div>
              </div>
              <span className="chip chip-kaca">{daftarBundling.length} bundling</span>
            </div>

            {daftarBundling.length === 0 ? (
              <p className="bantuan">Belum ada bundling. Buat yang pertama di form atas.</p>
            ) : (
              <div className="tabel-gulir">
                <table className="tabel">
                  <thead>
                    <tr>
                      <th className="w-10">No.</th>
                      <th>Bundling</th>
                      <th className="w-28 text-right">Isi</th>
                      <th className="w-36 text-right">HPP 1 paket</th>
                      <th className="w-36 text-right">Harga jual</th>
                      <th className="w-32 text-right">Stok paket</th>
                      <th className="w-24 text-right aksi-lengket">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daftarBundling.map((t, i) => {
                      const isiPaket = isiUrut(t.id).filter((m) => m.komponen_id)
                      const stok = petaStokJadi.get(t.id)?.stok ?? 0
                      return (
                        <Fragment key={t.id}>
                          <tr>
                            <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                            <td>
                              <button
                                type="button"
                                className="text-left font-semibold leading-snug"
                                onClick={() => setBukaIsiB((lama) => (lama === t.id ? null : t.id))}
                                aria-expanded={bukaIsiB === t.id}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {t.nama}
                                  {bukaIsiB === t.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                </span>
                              </button>
                              {t.catatan && (
                                <p className="text-[0.72rem] text-[var(--tinta-samar)]">{t.catatan}</p>
                              )}
                            </td>
                            <td className="angka text-right">{isiPaket.length}</td>
                            <td className="angka text-right">Rp.{angka(hppTemplate(t.id))}</td>
                            <td className="angka text-right">
                              {t.harga_jual > 0 ? (
                                `Rp.${angka(t.harga_jual)}`
                              ) : (
                                <span className="text-[0.75rem] text-[var(--tinta-samar)]">belum diisi</span>
                              )}
                            </td>
                            <td className={`angka text-right font-semibold ${stok <= 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                              {angka(stok)}
                            </td>
                            <td className="text-right aksi-lengket">
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => ubahIsiBundling(t)}
                                  disabled={bSibuk}
                                  title="Ubah susunan bundling"
                                  aria-label={`Ubah bundling ${t.nama}`}
                                  className="tautan-ikon"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void hapusBundling(t)}
                                  disabled={bSibuk}
                                  title="Hapus bundling"
                                  aria-label={`Hapus bundling ${t.nama}`}
                                  className="tautan-ikon tautan-bahaya"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </span>
                            </td>
                          </tr>
                          {bukaIsiB === t.id && (
                            <tr key={`${t.id}-isi`} className="baris-lapisan">
                              <td />
                              <td colSpan={5}>
                                <ul className="flex flex-col gap-1 text-[0.78rem]">
                                  {isiPaket.length === 0 ? (
                                    <li className="text-[var(--tinta-samar)]">Belum ada isi. Pakai tombol ubah.</li>
                                  ) : (
                                    isiPaket.map((m) => (
                                      <li key={m.id} className="flex flex-wrap items-center gap-1.5">
                                        <CornerDownRight size={12} className="shrink-0" aria-hidden />
                                        {petaTemplate.get(m.komponen_id)?.nama ?? 'Barang tidak ditemukan'}
                                        <span className="chip chip-kaca">× {angka(m.jumlah)}</span>
                                      </li>
                                    ))
                                  )}
                                </ul>
                              </td>
                              <td />
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <ClipboardList size={15} />
                </span>
                <div>
                  <h2 className="bagian-judul">Catat bundling</h2>
                  <p className="bagian-sub">
                    Satu paket jadi memotong stok isinya satu kali, lalu stok paketnya bertambah. Stok
                    yang kurang ditolak dengan nama barangnya.
                  </p>
                </div>
              </div>
            </div>

            {daftarBundling.length === 0 ? (
              <p className="bantuan">Buat dulu bundling di form atas, baru paket bisa dicatat.</p>
            ) : (
              <form className="flex flex-col gap-4" onSubmit={catatBundling}>
                {barisCatatB.map((b, i) => (
                  <div key={b.kunci} className="kaca-dalam flex flex-col gap-3.5 p-3.5 sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[0.78rem] font-semibold text-[var(--tinta-lembut)]">
                        Baris {i + 1}
                      </p>
                      {barisCatatB.length > 1 && (
                        <button
                          type="button"
                          className="tautan-ikon tautan-bahaya hapus-baris-catat"
                          onClick={() => hapusBarisCatatB(b.kunci)}
                          title={`Hapus baris ${i + 1}`}
                          aria-label={`Hapus baris ${i + 1}`}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      )}
                    </div>
                    <div className="grid gap-3.5 sm:grid-cols-12">
                      <label className="ruas sm:col-span-4">
                        <span className="label">Bundling yang dibuat</span>
                        <select
                          value={b.template_id}
                          onChange={(e) => ubahBarisCatatB(b.kunci, { template_id: e.target.value })}
                          aria-label="Pilih bundling"
                          className="isian"
                        >
                          <option value="">Pilih bundling…</option>
                          {daftarBundling.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nama}{labelSisaTemplate(t.id)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="ruas sm:col-span-2">
                        <span className="label">Jumlah paket</span>
                        <input
                          value={b.jumlah}
                          onChange={(e) => ubahBarisCatatB(b.kunci, { jumlah: e.target.value })}
                          inputMode="numeric"
                          placeholder="0"
                          aria-label="Jumlah paket bundling"
                          className="isian angka text-right"
                        />
                      </label>
                      <label className="ruas sm:col-span-2">
                        <span className="label">Tanggal</span>
                        <input
                          type="date"
                          value={b.tanggal}
                          onChange={(e) => ubahBarisCatatB(b.kunci, { tanggal: e.target.value })}
                          aria-label="Tanggal bundling"
                          className="isian"
                        />
                      </label>
                      <label className="ruas sm:col-span-4">
                        <span className="label">Catatan (boleh kosong)</span>
                        <input
                          value={b.catatan}
                          onChange={(e) => ubahBarisCatatB(b.kunci, { catatan: e.target.value })}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="Mis. pesanan toko A"
                          aria-label="Catatan catat bundling"
                          className="isian"
                        />
                      </label>
                    </div>
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" className="tombol tombol-halus" onClick={tambahBarisCatatB}>
                    <Plus size={16} />
                    Tambah baris
                  </button>
                  <button type="submit" className="tombol tombol-utama" disabled={bSibuk}>
                    {bSibuk ? <Loader2 size={16} className="animate-spin" /> : <Boxes size={16} />}
                    {bSibuk ? 'Menyimpan…' : 'Catat bundling'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </>
      ) : tab === 'catat' ? (
        <>
          <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <ClipboardList size={15} />
                </span>
                <div>
                  <h2 className="bagian-judul">Catat produksi</h2>
                  <p className="bagian-sub">
                    Satu barang satu baris. Tambah baris kalau hari ini lebih dari satu barang jadi. HPP dan
                    stok bahan dihitung sendiri per baris.
                  </p>
                </div>
              </div>
              {totalCatat > 0 && (
                <span className="chip chip-kaca">Total Rp.{angka(totalCatat)}</span>
              )}
            </div>

            {daftar.length === 0 ? (
              <div className="flex items-start gap-2 rounded-[10px] border border-[var(--garis)] bg-white/60 p-3">
                <CircleAlert size={16} className="mt-0.5 shrink-0 text-[var(--tinta-samar)]" aria-hidden />
                <p className="bantuan">
                  Belum ada template. Buat dulu di tab Proses Barang 1, Proses Barang 2, Proses Barang 3, atau
                  Template Barang, baru produksi bisa dicatat.
                </p>
              </div>
            ) : (
              <form className="flex flex-col gap-3" onSubmit={simpanCatatan}>
                {barisCatat.map((b, i) => {
                  const p = catatSiap[i].pratinjau
                  const barisTabel = urutkan(p.baris, urutPratinjau.urut, {
                    urutan: (x) => x.m.urutan,
                    bahan: [namaPratinjau, (x) => x.m.urutan],
                    perlu: [(x) => x.perlu, namaPratinjau],
                    sisa: [(x) => x.sisa, namaPratinjau],
                    biaya: [(x) => x.biaya, namaPratinjau],
                  })
                  return (
                    <div key={b.kunci} className="kaca-dalam flex flex-col gap-3.5 p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[0.78rem] font-semibold text-[var(--tinta-lembut)]">
                          Baris {i + 1}
                        </p>
                        {barisCatat.length > 1 && (
                          <button
                            type="button"
                            className="tautan-ikon tautan-bahaya hapus-baris-catat"
                            onClick={() => hapusBarisCatat(b.kunci)}
                            title={`Hapus baris ${i + 1}`}
                            aria-label={`Hapus baris ${i + 1}`}
                          >
                            <Trash2 size={14} aria-hidden />
                          </button>
                        )}
                      </div>

                      <div className="grid gap-3.5 sm:grid-cols-12">
                        <label className="ruas sm:col-span-4">
                          <span className="label">Barang yang dibuat</span>
                          <select
                            value={b.template_id}
                            onChange={(e) => pilihTemplateCatat(b.kunci, e.target.value)}
                            aria-label="Template produksi"
                            className="isian"
                          >
                            <option value="">Pilih template…</option>
                            {daftarSetengah.length > 0 && (
                              <optgroup label="½ jadi (Proses Barang 1)">
                                {daftarSetengah.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nama}{labelSisaTemplate(t.id)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {daftarSetengah2.length > 0 && (
                              <optgroup label="½ jadi 2 (Proses Barang 2)">
                                {daftarSetengah2.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nama}{labelSisaTemplate(t.id)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {daftarSetengah3.length > 0 && (
                              <optgroup label="½ jadi 3 (Proses Barang 3)">
                                {daftarSetengah3.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nama}{labelSisaTemplate(t.id)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {daftarJadi.length > 0 && (
                              <optgroup label="Barang jadi">
                                {daftarJadi.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nama}{labelSisaTemplate(t.id)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </label>

                        <label className="ruas sm:col-span-3">
                          <span className="label">Tanggal</span>
                          <input
                            type="date"
                            value={b.tanggal}
                            onChange={(e) => ubahBarisCatat(b.kunci, { tanggal: e.target.value })}
                            aria-label="Tanggal produksi"
                            className="isian"
                          />
                        </label>

                        <label className="ruas sm:col-span-2">
                          <span className="label">Jumlah produk</span>
                          <input
                            value={b.jumlah}
                            onChange={(e) => ubahBarisCatat(b.kunci, { jumlah: e.target.value })}
                            inputMode="numeric"
                            placeholder="0"
                            aria-label="Jumlah produk"
                            className="isian angka text-right"
                          />
                        </label>

                        <label className="ruas sm:col-span-3">
                          <span className="label">Harga jual 1 pcs</span>
                          <RupiahInput
                            nilai={b.harga_jual}
                            onNilai={(v) => ubahBarisCatat(b.kunci, { harga_jual: v })}
                            aria-label="Harga jual 1 pcs"
                          />
                        </label>

                        <label className="ruas sm:col-span-12">
                          <span className="label">Catatan (boleh kosong)</span>
                          <input
                            value={b.catatan}
                            onChange={(e) => ubahBarisCatat(b.kunci, { catatan: e.target.value })}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="Mis. lembur dua orang, motif Ramadhan"
                            aria-label="Catatan produksi"
                            className="isian"
                          />
                        </label>
                      </div>

                      {b.template_id && p.baris.length > 0 && (
                        <div className="flex flex-col gap-3">
                          <div className="flex flex-wrap items-center gap-2.5">
                            {p.pakai > 0 && (
                              <span className="chip chip-kaca">HPP 1 produk Rp.{angka(p.perBuah)}</span>
                            )}
                            {p.jual > 0 && (
                              <span className="chip chip-kaca">Harga jual 1 pcs Rp.{angka(p.jual)}</span>
                            )}
                            {p.pakai > 0 &&
                              p.jual > 0 &&
                              (p.untung >= 0 ? (
                                <span className="chip chip-kaca">Untung 1 pcs Rp.{angka(p.untung)}</span>
                              ) : (
                                <span className="chip chip-selisih">Rugi 1 pcs Rp.{angka(-p.untung)}</span>
                              ))}
                            {p.pakai > 0 && (
                              <span className="chip chip-kaca">Total HPP Rp.{angka(p.total)}</span>
                            )}
                            {p.pakai > 0 && p.jual > 0 && (
                              <span className="chip chip-kaca">Total jual Rp.{angka(p.totalJual)}</span>
                            )}
                            {p.pakai === 0 && p.jual === 0 && (
                              <span className="bantuan">
                                Tulis dulu berapa yang diproduksi, HPP dan kebutuhan bahan baru terhitung
                                setelah jumlahnya ada.
                              </span>
                            )}
                            {p.jualSalah && (
                              <span className="chip chip-selisih">Harga jual harus angka dan tidak boleh minus.</span>
                            )}
                            {p.kurang.length > 0 && (
                              <span className="chip chip-selisih">
                                {p.kurang.some((x) => x.komponen || x.packing)
                                  ? `${p.kurang.length} bahan, packing, atau ½ jadi kurang, lengkapi dulu`
                                  : `${p.kurang.length} bahan kurang, lengkapi dulu`}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => bukaTutupIsi(b.kunci)}
                              aria-expanded={isiTerbuka.has(b.kunci)}
                              aria-controls={`isi-bahan-${b.kunci}`}
                              className="tautan tautan-netral ml-auto"
                            >
                              {isiTerbuka.has(b.kunci) ? (
                                <ChevronUp size={14} aria-hidden />
                              ) : (
                                <ChevronDown size={14} aria-hidden />
                              )}
                              {isiTerbuka.has(b.kunci) ? 'Sembunyikan isi bahan' : 'Tampilkan isi bahan'}
                            </button>
                          </div>
                          <div
                            className="tabel-gulir"
                            id={`isi-bahan-${b.kunci}`}
                            hidden={!isiTerbuka.has(b.kunci)}
                          >
                            <table className="tabel">
                              <thead>
                                <tr>
                                  <th aria-sort={urutPratinjau.ariaUrut('bahan')}>
                                    <UrutJudul
                                      label="Isi"
                                      kunci="bahan"
                                      urut={urutPratinjau.urut}
                                      onKlik={urutPratinjau.klikUrut}
                                    />
                                  </th>
                                  <th className="w-32 text-right" aria-sort={urutPratinjau.ariaUrut('perlu')}>
                                    <UrutJudul
                                      label="Perlu"
                                      kunci="perlu"
                                      urut={urutPratinjau.urut}
                                      onKlik={urutPratinjau.klikUrut}
                                    />
                                  </th>
                                  <th className="w-32 text-right" aria-sort={urutPratinjau.ariaUrut('sisa')}>
                                    <UrutJudul
                                      label="Sisa di gudang"
                                      kunci="sisa"
                                      urut={urutPratinjau.urut}
                                      onKlik={urutPratinjau.klikUrut}
                                    />
                                  </th>
                                  <th className="w-32 text-right" aria-sort={urutPratinjau.ariaUrut('biaya')}>
                                    <UrutJudul
                                      label="Biaya"
                                      kunci="biaya"
                                      urut={urutPratinjau.urut}
                                      onKlik={urutPratinjau.klikUrut}
                                    />
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {barisTabel.map(
                                  ({ m, b: bahanBaris, p: packingBaris, komponen, packing, perlu, sisa, kurang, biaya }) => {
                                    const satuan = komponen
                                      ? petaTemplate.get(m.komponen_id)?.satuan || 'buah'
                                      : packing
                                        ? packingBaris?.satuan ?? ''
                                        : bahanBaris?.satuan ?? ''
                                    const caraKemasan = packing ? packingBaris?.cara_hitung : bahanBaris?.cara_hitung
                                    const isiKemasan = packing
                                      ? packingBaris?.paket_per_kemasan ?? 0
                                      : bahanBaris?.produk_per_kemasan ?? 0
                                    const labelIsi = packing ? 'paket' : 'produk'
                                    return (
                                      <tr key={m.id} className={kurang > 0 ? 'baris-minim' : undefined}>
                                        <td>
                                          <p className="flex flex-wrap items-center gap-1.5 font-semibold leading-snug">
                                            {namaPratinjau({ m, b: bahanBaris, p: packingBaris })}
                                            {komponen && (
                                              <span className="chip chip-kaca">
                                                {labelJenis(petaTemplate.get(m.komponen_id)?.jenis ?? 'setengah')}
                                              </span>
                                            )}
                                            {packing && <span className="chip chip-kaca">packing</span>}
                                          </p>
                                          {!komponen && caraKemasan === 'kemasan' && (
                                            <p className="text-[0.7rem] text-[var(--tinta-samar)]">
                                              1 {satuan || 'kemasan'} untuk{' '}
                                              {angka(m.per_kemasan > 0 ? m.per_kemasan : isiKemasan)} {labelIsi}
                                            </p>
                                          )}
                                        </td>
                                        <td className="angka text-right">
                                          {angka(perlu)} {satuan}
                                        </td>
                                        <td
                                          className={`angka text-right ${kurang > 0 ? 'text-[var(--color-keluar)]' : ''}`}
                                        >
                                          {angka(sisa)} {satuan}
                                          {kurang > 0 ? ` (kurang ${angka(kurang)})` : ''}
                                        </td>
                                        <td className="angka text-right">Rp.{angka(biaya)}</td>
                                      </tr>
                                    )
                                  },
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" className="tombol tombol-batal" onClick={tambahBarisCatat}>
                    <Plus size={16} />
                    Tambah baris
                  </button>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {barisCatatTerisi.length > 1 && totalCatat > 0 && (
                      <span className="chip chip-kaca">
                        {barisCatatTerisi.length} baris, total Rp.{angka(totalCatat)}
                      </span>
                    )}
                    <button type="submit" className="tombol tombol-utama" disabled={!bisaSimpanCatat}>
                      {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      Simpan catatan
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <ClipboardList size={15} />
                </span>
                <div>
                  <h2 className="bagian-judul">Riwayat produksi</h2>
                  <p className="bagian-sub">
                    Harga bahan saat produksi dicatat ikut disimpan, jadi laporan lama tidak berubah kalau harga naik.
                  </p>
                </div>
              </div>
              <span className="chip chip-kaca">{riwayatTampil.length} catatan</span>
            </div>

            {riwayatTampil.length === 0 ? (
              <div className="kosong flex-1 justify-center">
                <span className="kosong-ikon">
                  <ClipboardList size={20} />
                </span>
                <p className="kosong-teks">Belum ada produksi tercatat.</p>
              </div>
            ) : (
              <div className="tabel-gulir">
                <table className="tabel">
                  <thead>
                    <tr>
                      <th className="w-28" aria-sort={urutRiwayat.ariaUrut('tanggal')}>
                        <UrutJudul
                          label="Tanggal"
                          kunci="tanggal"
                          urut={urutRiwayat.urut}
                          onKlik={urutRiwayat.klikUrut}
                        />
                      </th>
                      <th aria-sort={urutRiwayat.ariaUrut('produk')}>
                        <UrutJudul label="Produk" kunci="produk" urut={urutRiwayat.urut} onKlik={urutRiwayat.klikUrut} />
                      </th>
                      <th className="w-24 text-right" aria-sort={urutRiwayat.ariaUrut('jumlah')}>
                        <UrutJudul label="Jumlah" kunci="jumlah" urut={urutRiwayat.urut} onKlik={urutRiwayat.klikUrut} />
                      </th>
                      <th className="w-32 text-right" aria-sort={urutRiwayat.ariaUrut('hpp')}>
                        <UrutJudul
                          label="HPP 1 Produk"
                          kunci="hpp"
                          urut={urutRiwayat.urut}
                          onKlik={urutRiwayat.klikUrut}
                        />
                      </th>
                      <th className="w-32 text-right" aria-sort={urutRiwayat.ariaUrut('jual')}>
                        <UrutJudul
                          label="Harga Jual 1 Pcs"
                          kunci="jual"
                          urut={urutRiwayat.urut}
                          onKlik={urutRiwayat.klikUrut}
                        />
                      </th>
                      <th className="w-36 text-right" aria-sort={urutRiwayat.ariaUrut('totalhpp')}>
                        <UrutJudul
                          label="Total HPP"
                          kunci="totalhpp"
                          urut={urutRiwayat.urut}
                          onKlik={urutRiwayat.klikUrut}
                        />
                      </th>
                      <th className="w-36 text-right" aria-sort={urutRiwayat.ariaUrut('totaljual')}>
                        <UrutJudul
                          label="Total Jual"
                          kunci="totaljual"
                          urut={urutRiwayat.urut}
                          onKlik={urutRiwayat.klikUrut}
                        />
                      </th>
                      <th className="w-20 text-right">Rincian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riwayatUrut.map((p) => (
                      <Fragment key={p.id}>
                        <tr className={bukaRinci === p.id ? 'baris-ubah' : undefined}>
                          <td className="mono text-[0.75rem]">{tanggalTampil(p.tanggal)}</td>
                          <td>
                            <p className="font-semibold leading-snug">{p.template_nama}</p>
                            {p.catatan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{p.catatan}</p>}
                          </td>
                          <td className="angka text-right font-semibold">{angka(p.jumlah)}</td>
                          <td className="angka text-right">Rp.{angka(p.hpp_buah)}</td>
                          <td className="angka text-right">{p.harga_jual > 0 ? `Rp.${angka(p.harga_jual)}` : '—'}</td>
                          <td className="angka text-right font-semibold">Rp.{angka(p.hpp_total)}</td>
                          <td className="angka text-right">
                            {p.harga_jual > 0 ? `Rp.${angka(uang(p.harga_jual * p.jumlah))}` : '—'}
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => void bukaDetail(p)}
                              className="tautan-ikon"
                              aria-label={`Rincian produksi ${p.template_nama} ${p.tanggal}`}
                            >
                              <Boxes size={14} />
                            </button>
                          </td>
                        </tr>
                        {bukaRinci === p.id && (
                          <tr>
                            <td colSpan={8}>
                              {rinci.length === 0 ? (
                                <p className="bantuan">Memuat rincian…</p>
                              ) : (
                                <div className="flex flex-col gap-1.5 py-1">
                                  {rinci.map((r, i) => (
                                    <p key={i} className="flex flex-wrap items-center gap-2 text-[0.78rem]">
                                      <span className="font-semibold">{r.bahan_nama}</span>
                                      {r.sumber === 'setengah' && (
                                        <span className="chip chip-kaca">
                                          {labelJenis(petaTemplate.get(r.komponen_id)?.jenis ?? 'setengah')}
                                        </span>
                                      )}
                                      {r.sumber === 'packing' && <span className="chip chip-kaca">packing</span>}
                                      <span className="text-[var(--tinta-samar)]">
                                        {angka(r.terpakai)} {r.bahan_satuan} × Rp.{angka(r.harga)}
                                      </span>
                                      <span className="angka ml-auto font-semibold">Rp.{angka(r.biaya)}</span>
                                    </p>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Warehouse size={15} />
              </span>
              <div>
                <h2 className="bagian-judul">Stok barang</h2>
                <p className="bagian-sub">
                  Angka di sini tidak ditulis tangan: stok = total yang diproduksi ditambah barang masuk
                  dikurangi total yang dikirim, dan untuk ½ jadi dikurangi lagi yang sudah terpakai. Stok
                  dipisah dua tabel, hasil produksi sendiri dan barang jadi yang dibeli, lalu ditutup tabel
                  keluar-masuk per hari.
                </p>
              </div>
            </div>
            <span className="chip chip-kaca">
              {saringStok === 'bahan'
                ? `${bahanStokSaring.length} bahan, Rp.${angka(nilaiBahan)}`
                : saringStok === 'packing'
                  ? `${packingStokSaring.length} bahan packing, Rp.${angka(nilaiPacking)}`
                  : cariStok.trim()
                ? `Stok yang dicari ${angka(stokCari)} barang`
                : saringStok === 'setengah'
                  ? `Stok ½ jadi ${angka(stokSiap)} buah`
                  : saringStok === 'setengah2'
                    ? `Stok ½ jadi 2 ${angka(stokSiap)} buah`
                    : saringStok === 'setengah3'
                      ? `Stok ½ jadi 3 ${angka(stokSiap)} buah`
                      : `${angka(stokSiap)} barang siap dikirim`}
            </span>
          </div>

          {stokJadi.length === 0 && bahan.length === 0 && packing.length === 0 ? (
            <div className="kosong flex-1 justify-center">
              <span className="kosong-ikon">
                <Warehouse size={20} />
              </span>
              <p className="kosong-teks">Belum ada barang di gudang.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="ruas w-64 max-w-full">
                  <span className="label">Cari barang</span>
                  <div className="relative">
                    <Search
                      size={15}
                      aria-hidden
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--tinta-samar)]"
                    />
                    <input
                      value={cariStok}
                      onChange={(e) => setCariStok(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Nama atau kode barang"
                      aria-label="Cari barang di gudang"
                      className="isian isian-ikon"
                    />
                  </div>
                </label>
                <div className="segmen" role="group" aria-label="Periode stok barang">
                  <button
                    type="button"
                    onClick={() => setRentangStok('7hari')}
                    aria-pressed={rentangStok === '7hari'}
                  >
                    7 hari terakhir
                  </button>
                  <button type="button" onClick={() => setRentangStok('bulan')} aria-pressed={rentangStok === 'bulan'}>
                    Bulan ini
                  </button>
                  <button
                    type="button"
                    onClick={() => setRentangStok('sendiri')}
                    aria-pressed={rentangStok === 'sendiri'}
                  >
                    Rentang sendiri
                  </button>
                </div>
                <div className="segmen" role="group" aria-label="Jenis barang di stok">
                  <button type="button" onClick={() => setSaringStok('semua')} aria-pressed={saringStok === 'semua'}>
                    Semua
                  </button>
                  <button type="button" onClick={() => setSaringStok('jadi')} aria-pressed={saringStok === 'jadi'}>
                    Barang jadi
                  </button>
                  {bundlingSiap && (
                    <button
                      type="button"
                      onClick={() => setSaringStok('bundling')}
                      aria-pressed={saringStok === 'bundling'}
                    >
                      Bundling
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSaringStok('setengah')}
                    aria-pressed={saringStok === 'setengah'}
                  >
                    ½ jadi
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaringStok('setengah2')}
                    aria-pressed={saringStok === 'setengah2'}
                  >
                    ½ jadi 2
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaringStok('setengah3')}
                    aria-pressed={saringStok === 'setengah3'}
                  >
                    ½ jadi 3
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaringStok('bahan')}
                    aria-pressed={saringStok === 'bahan'}
                  >
                    Bahan barang
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaringStok('packing')}
                    aria-pressed={saringStok === 'packing'}
                  >
                    Bahan packing
                  </button>
                </div>
                <div className="segmen" role="group" aria-label="Dasar nilai stok">
                  <button
                    type="button"
                    onClick={() => setDasarNilai('modal')}
                    aria-pressed={dasarNilai === 'modal'}
                  >
                    Nilai modal
                  </button>
                  <button type="button" onClick={() => setDasarNilai('jual')} aria-pressed={dasarNilai === 'jual'}>
                    Nilai jual
                  </button>
                </div>
                {rentangStok === 'sendiri' && (
                  <>
                    <label className="ruas w-40">
                      <span className="label">Dari tanggal</span>
                      <input
                        type="date"
                        value={dariStok}
                        onChange={(e) => setDariStok(e.target.value)}
                        aria-label="Dari tanggal"
                        className="isian"
                      />
                    </label>
                    <label className="ruas w-40">
                      <span className="label">Sampai tanggal</span>
                      <input
                        type="date"
                        value={sampaiStok}
                        onChange={(e) => setSampaiStok(e.target.value)}
                        aria-label="Sampai tanggal"
                        className="isian"
                      />
                    </label>
                  </>
                )}
              </div>

              {saringStok === 'bahan' ? (
                <div className="kaca-dalam flex flex-col gap-3 p-3">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Boxes size={15} />
                      </span>
                      <div>
                        <h3 className="bagian-judul">Stok bahan barang</h3>
                        <p className="bagian-sub">
                          Isian dari Input Bahan Barang, bukan hasil produksi. Nilai dihitung dari
                          sisa tiap lapisan harga aktif.
                        </p>
                      </div>
                    </div>
                    <span className="chip chip-kaca">{bahanStokSaring.length} bahan</span>
                  </div>
                  {bahanStokSaring.length === 0 ? (
                    <p className="bantuan">
                      {cariStok.trim()
                        ? `Tidak ada bahan bernama “${cariStok.trim()}”.`
                        : 'Belum ada bahan. Isi menunya di Input Bahan Barang.'}
                    </p>
                  ) : (
                    <div className="tabel-gulir">
                      <table className="tabel">
                        <thead>
                          <tr>
                            <th className="w-10">No.</th>
                            <th className="w-40">Kategori</th>
                            <th>Nama barang</th>
                            <th className="w-28 text-right">Stok</th>
                            <th className="w-24">Satuan</th>
                            <th className="w-32 text-right">Harga (Rp)</th>
                            <th className="w-36 text-right sel-nilai">Nilai (Rp)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bahanStokSaring.map((b, i) => (
                            <tr key={b.id}>
                              <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                              <td>{b.kategori || '—'}</td>
                              <td className="font-semibold leading-snug">
                                {b.nama}
                                {b.kode && (
                                  <span className="block text-[0.72rem] text-[var(--tinta-samar)]">{b.kode}</span>
                                )}
                              </td>
                              <td
                                className={`angka text-right font-semibold ${b.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}
                              >
                                {angka(b.kuantitas)}
                              </td>
                              <td>{b.satuan}</td>
                              <td className="angka text-right">Rp.{angka(b.harga)}</td>
                              <td className="angka text-right sel-nilai">
                                Rp.{angka(nilaiAsetLapisan(b, lapisanBahanPer.get(b.id)))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan={6} className="text-right">
                              Total nilai bahan
                            </td>
                            <td className="angka text-right sel-nilai">Rp.{angka(nilaiBahan)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                  <p className="bantuan">
                    SO di form bawah hanya untuk barang jadi dan ½ jadi. Stok bahan diubah lewat Tambah stok
                    di Input Bahan Barang.
                  </p>
                </div>
              ) : saringStok === 'packing' ? (
                <div className="kaca-dalam flex flex-col gap-3 p-3">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Boxes size={15} />
                      </span>
                      <div>
                        <h3 className="bagian-judul">Stok bahan packing</h3>
                        <p className="bagian-sub">
                          Isian dari Input Bahan Packing, bukan hasil produksi. Nilai dihitung dari
                          sisa tiap lapisan harga aktif.
                        </p>
                      </div>
                    </div>
                    <span className="chip chip-kaca">{packingStokSaring.length} bahan packing</span>
                  </div>
                  {packingStokSaring.length === 0 ? (
                    <p className="bantuan">
                      {cariStok.trim()
                        ? `Tidak ada bahan packing bernama “${cariStok.trim()}”.`
                        : 'Belum ada bahan packing. Isi menunya di Input Bahan Packing.'}
                    </p>
                  ) : (
                    <div className="tabel-gulir">
                      <table className="tabel">
                        <thead>
                          <tr>
                            <th className="w-10">No.</th>
                            <th className="w-40">Kategori</th>
                            <th>Nama barang</th>
                            <th className="w-28 text-right">Stok</th>
                            <th className="w-24">Satuan</th>
                            <th className="w-32 text-right">Harga (Rp)</th>
                            <th className="w-36 text-right sel-nilai">Nilai (Rp)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {packingStokSaring.map((p, i) => (
                            <tr key={p.id}>
                              <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                              <td>{p.kategori || '—'}</td>
                              <td className="font-semibold leading-snug">
                                {p.nama}
                                {p.kode && (
                                  <span className="block text-[0.72rem] text-[var(--tinta-samar)]">{p.kode}</span>
                                )}
                              </td>
                              <td
                                className={`angka text-right font-semibold ${p.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}
                              >
                                {angka(p.kuantitas)}
                              </td>
                              <td>{p.satuan}</td>
                              <td className="angka text-right">Rp.{angka(p.harga)}</td>
                              <td className="angka text-right sel-nilai">
                                Rp.{angka(nilaiAsetLapisan(p, lapisanPackingPer.get(p.id)))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan={6} className="text-right">
                              Total nilai bahan packing
                            </td>
                            <td className="angka text-right sel-nilai">Rp.{angka(nilaiPacking)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                  <p className="bantuan">
                    SO di form bawah hanya untuk barang jadi dan ½ jadi. Stok packing diubah lewat Tambah stok
                    di Input Bahan Packing.
                  </p>
                </div>
              ) : (
                <>
              {/* SO memuat beberapa barang; HPP mengikuti biaya masuk terakhir yang tercatat. */}
              <form className="kaca-dalam grid gap-3 p-3 sm:grid-cols-12" onSubmit={simpanSo}>
                <div className="sm:col-span-12">
                  <h3 className="bagian-judul">Penyesuaian stok (SO)</h3>
                  <p className="bagian-sub">
                    Tambah atau kurangi stok barang jadi dan ½ jadi. Jumlah positif menambah, negatif
                    mengurangi. HPP dihitung dari catatan produksi atau return terakhir; tanpa riwayat HPP,
                    barang tidak bisa dicatat lewat SO. Catatan yang keliru bisa diubah atau dihapus dari riwayat.
                  </p>
                </div>
                <label className="ruas sm:col-span-2">
                  <span className="label">Tanggal SO</span>
                  <input
                    type="date"
                    value={soTanggal}
                    onChange={(e) => setSoTanggal(e.target.value)}
                    aria-label="Tanggal stock opname"
                    className="isian"
                  />
                </label>
                <label className="ruas sm:col-span-10">
                  <span className="label">Catatan (opsional)</span>
                  <input
                    value={soCatatan}
                    onChange={(e) => setSoCatatan(e.target.value)}
                    placeholder="Mis. hitung ulang rak A"
                    aria-label="Catatan penyesuaian"
                    className="isian"
                  />
                </label>
                <div className="grid gap-3 sm:col-span-12">
                  {soBaris.map((b, i) => {
                    const barang = petaStokJadi.get(b.template_id)
                    const harga = soUbah
                      ? riwayatSo.find((r) => r.id === soUbah)?.harga
                      : hppTerakhir.get(b.template_id)
                    const jumlah = numerik(b.jumlah)
                    return (
                      <div
                        key={b.kunci}
                        className="grid gap-3 rounded-[10px] border border-[var(--garis)] p-3 sm:grid-cols-12"
                      >
                        <label className="ruas sm:col-span-5">
                          <span className="label">Barang · baris {i + 1}</span>
                          <select
                            value={b.template_id}
                            onChange={(e) => {
                              setSoBaris((lama) =>
                                lama.map((x) =>
                                  x.kunci === b.kunci ? { ...x, template_id: e.target.value } : x,
                                ),
                              )
                              setSoPesan(null)
                            }}
                            aria-label={`Barang penyesuaian baris ${i + 1}`}
                            className="isian"
                            disabled={Boolean(soUbah) || soSibuk}
                          >
                            <option value="">Pilih barang…</option>
                            {stokJadiSaring.map((s) => (
                              <option key={s.template_id} value={s.template_id}>
                                {s.template_nama} · sisa {angka(s.stok)} buah
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="ruas sm:col-span-2">
                          <span className="label">Jumlah (+/−)</span>
                          <input
                            value={b.jumlah}
                            onChange={(e) =>
                              setSoBaris((lama) =>
                                lama.map((x) => (x.kunci === b.kunci ? { ...x, jumlah: e.target.value } : x)),
                              )
                            }
                            inputMode="numeric"
                            placeholder="Mis. -3"
                            aria-label={`Jumlah penyesuaian baris ${i + 1}`}
                            className="isian angka text-right"
                            disabled={soSibuk}
                          />
                        </label>
                        <div className="ruas sm:col-span-4">
                          <span className="label">HPP otomatis</span>
                          {harga !== undefined &&
                          Number.isFinite(harga) &&
                          (soUbah ? harga >= 0 : harga > 0) ? (
                            <>
                              <p className="angka rounded-[8px] border border-[var(--garis)] px-3 py-2.5 text-right">
                                Rp.{angka(harga)} / satuan
                              </p>
                              {Number.isInteger(jumlah) && jumlah !== 0 && (
                                <p className="bantuan">
                                  Nilai SO: Rp.{angka(jumlah * harga)}
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="bantuan" role={barang ? 'alert' : undefined}>
                              {barang
                                ? 'HPP dari produksi atau return terakhir harus lebih dari Rp0. SO tidak bisa disimpan.'
                                : 'Pilih barang untuk melihat HPP.'}
                            </p>
                          )}
                        </div>
                        <div className="sm:col-span-1">
                          <span className="label invisible" aria-hidden>
                            Hapus
                          </span>
                          <button
                            type="button"
                            className="tombol tombol-halus w-full"
                            onClick={() =>
                              setSoBaris((lama) =>
                                lama.length > 1 ? lama.filter((x) => x.kunci !== b.kunci) : lama,
                              )
                            }
                            disabled={soUbah !== null || soSibuk || soBaris.length === 1}
                            aria-label={`Hapus baris SO ${i + 1}`}
                          >
                            <Trash2 size={15} />
                            Hapus
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-end gap-2 sm:col-span-12">
                  <button
                    type="button"
                    onClick={() =>
                      setSoBaris((lama) => [
                        ...lama,
                        { kunci: kunciSoBerikutnya.current++, template_id: '', jumlah: '' },
                      ])
                    }
                    disabled={soUbah !== null || soSibuk}
                    className="tombol tombol-halus"
                  >
                    <Plus size={15} />
                    Tambah baris
                  </button>
                  <button
                    type="submit"
                    disabled={soSibuk || !soBaris.some((b) => b.template_id)}
                    className="tombol tombol-utama"
                  >
                    {soSibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    {soSibuk ? 'Menyimpan…' : soUbah ? 'Simpan koreksi' : 'Catat SO'}
                  </button>
                  {soUbah && (
                    <button
                      type="button"
                      onClick={batalSo}
                      disabled={soSibuk}
                      className="tombol tombol-halus"
                    >
                      <X size={16} />
                      Batal
                    </button>
                  )}
                </div>
                {soPesan && (
                  <p
                    role="alert"
                    className={`pesan sm:col-span-12 ${soPesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}
                  >
                    {soPesan.nada === 'ok' ? (
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                    ) : (
                      <CircleAlert size={15} className="mt-0.5 shrink-0" />
                    )}
                    {soPesan.teks}
                  </p>
                )}
              {peran === 'staff' && !izinSo && (
                <p className="bantuan sm:col-span-12">
                  Mengubah atau menghapus SO harus lewat izin master. Tekan Izin ubah atau Izin hapus di baris
                  riwayat, lalu master memutuskan.
                </p>
              )}

              {peran === 'admin' && permintaanMenunggu.length > 0 && (
                <div className="kaca-dalam flex flex-col gap-3 p-3 sm:col-span-12">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <ShieldCheck size={15} />
                      </span>
                      <div>
                        <h3 className="bagian-judul">Permintaan izin SO</h3>
                        <p className="bagian-sub">
                          Staff tidak bisa mengubah atau menghapus SO sendiri. Periksa usulannya, lalu setujui
                          atau tolak.
                        </p>
                      </div>
                    </div>
                    <span className="chip chip-kaca">{permintaanMenunggu.length} menunggu</span>
                  </div>
                  {permintaanMenunggu.map((q) => {
                    const soLama = riwayatSo.find((r) => r.id === q.so_id)
                    const namaBarang = soLama ? namaSo(soLama) : 'Barang'
                    const pemohon = namaProfil.get(q.pemohon_id) || 'Staff'
                    const jumlahLama = q.lama_jumlah > 0 ? `+${angka(q.lama_jumlah)}` : angka(q.lama_jumlah)
                    const usul =
                      q.aksi === 'ubah'
                        ? `${q.jumlah > 0 ? '+' : ''}${angka(q.jumlah)} × Rp.${angka(q.harga)}`
                        : 'menghapus catatan ini'
                    return (
                      <div
                        key={q.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-[10px] border border-[var(--garis)] p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{namaBarang}</p>
                          <p className="text-xs leading-relaxed text-[var(--tinta-lembut)]">
                            {q.aksi === 'ubah'
                              ? `Minta ubah dari ${jumlahLama} jadi ${usul}.`
                              : 'Minta menghapus catatan SO ini.'}{' '}
                            Diajukan {pemohon}.
                          </p>
                          <p className="text-xs leading-relaxed text-[var(--tinta-lembut)]">
                            Alasan: {q.alasan}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {tolakId === q.id ? (
                            <>
                              <input
                                value={tolakCatatan}
                                onChange={(e) => setTolakCatatan(e.target.value)}
                                placeholder="Alasan penolakan (opsional)"
                                aria-label="Alasan penolakan permintaan SO"
                                className="isian w-56"
                              />
                              <button
                                type="button"
                                onClick={() => void putuskanIzin(q, false)}
                                disabled={izinSibuk}
                                className="tombol tombol-bahaya tombol-kecil"
                              >
                                <X size={13} /> Kirim tolak
                              </button>
                              <button
                                type="button"
                                onClick={() => setTolakId(null)}
                                disabled={izinSibuk}
                                className="tombol tombol-batal tombol-kecil"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void putuskanIzin(q, true)}
                                disabled={izinSibuk}
                                className="tombol tombol-utama tombol-kecil"
                              >
                                <CheckCircle2 size={13} /> Setujui
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTolakId(q.id)
                                  setTolakCatatan('')
                                }}
                                disabled={izinSibuk}
                                className="tombol tombol-halus tombol-kecil"
                              >
                                <X size={13} /> Tolak
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {JenisFilter()}

              {riwayatSoTampil.length > 0 && (
                  <div className="tabel-gulir sm:col-span-12">
                    <table className="tabel">
                      <thead>
                        <tr>
                          <th className="w-32">Tanggal</th>
                          <th>Barang</th>
                          <th className="w-28 text-right">Jumlah</th>
                          <th className="w-32 text-right">Harga/satuan</th>
                          <th className="w-32 text-right">Nominal SO</th>
                          <th className="w-48">Catatan</th>
                          <th className="w-40 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {riwayatSoTampil.map((r) => (
                          <tr key={r.id}>
                            <td className="whitespace-nowrap">{hariTanggal(r.tanggal)}</td>
                            <td className="font-semibold">
                              {petaStokJadi.get(r.template_id)?.template_nama ?? 'Barang'}
                            </td>
                            <td className="angka text-right">
                              {r.jumlah > 0 ? `+${angka(r.jumlah)}` : angka(r.jumlah)}
                            </td>
                            <td className="angka text-right">Rp.{angka(r.harga)}</td>
                            <td className="angka text-right">Rp.{angka(r.nilai)}</td>
                            <td className="max-w-48 truncate" title={r.catatan}>
                              {r.catatan || '—'}
                            </td>
                            <td>
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {peran === 'staff' ? (
                                  petaIzin.has(r.id) ? (
                                    <span className="chip chip-kaca">
                                      <Lock size={13} /> Menunggu izin
                                    </span>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => mintaUbahSo(r)}
                                        className="tombol tombol-halus tombol-kecil"
                                      >
                                        <Lock size={13} /> Izin ubah
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => mintaHapusSo(r)}
                                        className="tombol tombol-halus tombol-kecil"
                                      >
                                        <Lock size={13} /> Izin hapus
                                      </button>
                                    </>
                                  )
                                ) : soHapus === r.id ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void hapusSo(r)}
                                      disabled={soSibuk}
                                      className="tombol tombol-bahaya tombol-kecil"
                                    >
                                      <Trash2 size={13} />
                                      Hapus
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSoHapus(null)}
                                      disabled={soSibuk}
                                      className="tombol tombol-batal tombol-kecil"
                                    >
                                      Batal
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => ubahSo(r)}
                                      disabled={soSibuk}
                                      className="tombol tombol-halus tombol-kecil"
                                    >
                                      <Pencil size={13} />
                                      Ubah
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void hapusSo(r)}
                                      disabled={soSibuk}
                                      className="tombol tombol-halus tombol-kecil"
                                    >
                                      <Trash2 size={13} />
                                      Hapus
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={4} className="text-right">
                            Total nominal SO periode ini
                          </td>
                          <td className="angka text-right">Rp.{angka(totalSo)}</td>
                          <td></td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </form>

              {peran === 'staff' && izinSo && (
                <form className="kaca-dalam grid gap-3 p-3 sm:grid-cols-12" onSubmit={kirimIzinSo}>
                  <div className="sm:col-span-12">
                    <h3 className="bagian-judul">
                      {izinAksi === 'ubah' ? 'Minta izin ubah SO' : 'Minta izin hapus SO'}
                    </h3>
                    <p className="bagian-sub">
                      {namaSo(izinSo)} · {hariTanggal(izinSo.tanggal)} · SO{' '}
                      {izinSo.jumlah > 0 ? `+${angka(izinSo.jumlah)}` : angka(izinSo.jumlah)} × Rp.{angka(izinSo.harga)}. Master yang memutuskan; kalau disetujui, perubahannya langsung
                      tercatat.
                    </p>
                  </div>
                  {izinAksi === 'ubah' && (
                    <>
                      <label className="ruas sm:col-span-2">
                        <span className="label">Jumlah usulan (+/−)</span>
                        <input
                          value={izinJumlah}
                          onChange={(e) => setIzinJumlah(e.target.value)}
                          inputMode="numeric"
                          aria-label="Jumlah usulan"
                          className="isian angka text-right"
                        />
                      </label>
                      <div className="ruas sm:col-span-2">
                        <span className="label">HPP tetap</span>
                        <p className="bantuan">Rp.{angka(izinSo.harga)} per satuan.</p>
                      </div>
                      <label className="ruas sm:col-span-2">
                        <span className="label">Tanggal usulan</span>
                        <input
                          type="date"
                          value={izinTanggal}
                          onChange={(e) => setIzinTanggal(e.target.value)}
                          aria-label="Tanggal usulan"
                          className="isian"
                        />
                      </label>
                      <label className="ruas sm:col-span-6">
                        <span className="label">Catatan usulan (opsional)</span>
                        <input
                          value={izinCatatan}
                          onChange={(e) => setIzinCatatan(e.target.value)}
                          aria-label="Catatan usulan"
                          className="isian"
                        />
                      </label>
                    </>
                  )}
                  <label className="ruas sm:col-span-8">
                    <span className="label">Alasan permintaan</span>
                    <input
                      value={izinAlasan}
                      onChange={(e) => setIzinAlasan(e.target.value)}
                      placeholder="Mis. salah hitung saat opname"
                      aria-label="Alasan permintaan izin"
                      className="isian"
                    />
                  </label>
                  <div className="flex items-end gap-2 sm:col-span-4">
                    <button
                      type="submit"
                      disabled={izinSibuk}
                      className="tombol tombol-utama flex-1 justify-center"
                    >
                      {izinSibuk ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
                      {izinSibuk ? 'Mengirim…' : 'Kirim permintaan'}
                    </button>
                    <button
                      type="button"
                      onClick={batalIzin}
                      disabled={izinSibuk}
                      className="tombol tombol-halus"
                    >
                      <X size={16} /> Batal
                    </button>
                  </div>
                </form>
              )}

              <div className="flex flex-col gap-3">
                <TabelStok
                  judul="Stok hasil produksi"
                  sub="Barang buatan sendiri dari Catat produksi, termasuk yang masih ½ jadi."
                  baris={produksiUrut}
                  urut={urutProduksi}
                  totalNilai={totalNilaiStok}
                  dasarNilai={dasarNilai}
                  tampilJenis
                  kosong={kosongProduksi}
                />
                {bundlingSiap && (
                  <TabelStok
                    judul="Stok bundling"
                    sub="Paket barang jadi yang disusun di tab Bundling, siap dikirim seperti barang jadi."
                    baris={bundlingUrut}
                    urut={urutBundling}
                    totalNilai={totalNilaiBundling}
                    dasarNilai={dasarNilai}
                    kosong={kosongBundling}
                  />
                )}
                <TabelStok
                  judul="Stok barang jadi dibeli"
                  sub="Barang dari produsen lain yang masuk lewat Input Barang Jadi, bukan hasil produksi."
                  baris={beliUrut}
                  urut={urutBeli}
                  totalNilai={totalNilaiBeli}
                  dasarNilai={dasarNilai}
                  kosong={kosongBeli}
                />
              </div>

              <p className="bantuan">
                Tabel hasil produksi memuat barang buatan sendiri, tabel barang beli memuat barang dari produsen
                lain. HPP per barang diambil dari produksi terakhir, atau dari harga beli terakhir untuk barang
                jadi beli. Kalau belum pernah diproduksi, dipakai perkiraan dari resep. Stok saat ini = total
                diproduksi + barang masuk + penyesuaian SO dikurangi total dikirim; untuk ½ jadi dikurangi lagi
                yang sudah terpakai di komposisi barang lain. Nilai = dasar yang dipilih kali stok, dan totalnya ikut daftar
                yang sedang tampil: kalau kotak cari terisi, hanya produk yang cocok yang dihitung.
              </p>
              <div className="bagian-kepala">
                <div className="flex items-start gap-2.5">
                  <span className="ikon-petak" aria-hidden>
                    <ClipboardList size={15} />
                  </span>
                  <h3 className="bagian-judul">Keluar-masuk barang per hari</h3>
                </div>
                <span className="chip chip-kaca">
                  {tanggalTampil(batasStok[0])} s/d {tanggalTampil(batasStok[1])}
                </span>
              </div>

              {barisStok.length === 0 ? (
                <div className="kosong flex-1 justify-center">
                  <span className="kosong-ikon">
                    <Warehouse size={20} />
                  </span>
                  <p className="kosong-teks">
                    {cariStok.trim() && !cariStokAda
                      ? `Tidak ada produk bernama “${cariStok.trim()}”.`
                      : cariStok.trim()
                        ? `Tidak ada produksi atau kiriman “${cariStok.trim()}” pada periode ini.`
                        : 'Tidak ada produksi atau kiriman pada periode ini.'}
                  </p>
                </div>
              ) : (
                <div className="tabel-gulir">
                  <table className="tabel">
                    <thead>
                      <tr>
                        <th className="w-10">
                          <UrutNo onKlik={urutStok.urutAwal} />
                        </th>
                        <th className="w-36" aria-sort={urutStok.ariaUrut('tanggal')}>
                          <UrutJudul label="Tanggal" kunci="tanggal" urut={urutStok.urut} onKlik={urutStok.klikUrut} />
                        </th>
                        <th aria-sort={urutStok.ariaUrut('produk')}>
                          <UrutJudul label="Produk" kunci="produk" urut={urutStok.urut} onKlik={urutStok.klikUrut} />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutStok.ariaUrut('masuk')}>
                          <UrutJudul
                            label="Masuk (beli)"
                            kunci="masuk"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutStok.ariaUrut('produksi')}>
                          <UrutJudul
                            label="Diproduksi"
                            kunci="produksi"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutStok.ariaUrut('kirim')}>
                          <UrutJudul label="Dikirim" kunci="kirim" urut={urutStok.urut} onKlik={urutStok.klikUrut} />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutStok.ariaUrut('terpakai')}>
                          <UrutJudul
                            label="Terpakai"
                            kunci="terpakai"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                        <th className="w-32 text-right" aria-sort={urutStok.ariaUrut('penyesuaian')}>
                          <UrutJudul
                            label="Penyesuaian SO"
                            kunci="penyesuaian"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                        <th className="w-28 text-right" aria-sort={urutStok.ariaUrut('return')}>
                          <UrutJudul
                            label="Return"
                            kunci="return"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                        <th className="w-28 text-right" aria-sort={urutStok.ariaUrut('urai')}>
                          <UrutJudul
                            label="Urai"
                            kunci="urai"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                        <th className="w-28 text-right" aria-sort={urutStok.ariaUrut('rejeck')}>
                          <UrutJudul
                            label="Rejeck"
                            kunci="rejeck"
                            urut={urutStok.urut}
                            onKlik={urutStok.klikUrut}
                          />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {barisStokUrut.map((s, i) => (
                        <tr key={`${s.tanggal}-${s.template_id}`}>
                          <td className="angka">{i + 1}</td>
                          <td className="whitespace-nowrap">{hariTanggal(s.tanggal)}</td>
                          <td className="font-semibold leading-snug">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              {s.template_nama}
                              {(() => {
                                const j = petaStokJadi.get(s.template_id)?.jenis ?? 'jadi'
                                return j !== 'jadi' ? <span className="chip chip-kaca">{labelJenis(j)}</span> : null
                              })()}
                            </span>
                          </td>
                          <td className="angka text-right">{s.masuk > 0 ? angka(s.masuk) : '—'}</td>
                          <td className="angka text-right">{s.diproduksi > 0 ? angka(s.diproduksi) : '—'}</td>
                          <td className="angka text-right">{s.dikirim > 0 ? angka(s.dikirim) : '—'}</td>
                          <td className="angka text-right">{s.terpakai > 0 ? angka(s.terpakai) : '—'}</td>
                          <td className="angka text-right">
                            {s.penyesuaian !== 0 ? `${s.penyesuaian > 0 ? '+' : ''}${angka(s.penyesuaian)}` : '—'}
                          </td>
                          <td className="angka text-right">
                            {s.dikembalikan > 0 ? angka(s.dikembalikan) : '—'}
                          </td>
                          <td className="angka text-right">
                            {s.urai_masuk > 0 ? angka(s.urai_masuk) : '—'}
                          </td>
                          <td className="angka text-right">{s.rejeck > 0 ? angka(s.rejeck) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={3}>Total periode ini</td>
                        <td className="angka text-right">{angka(totalStok.masuk)}</td>
                        <td className="angka text-right">{angka(totalStok.produksi)}</td>
                        <td className="angka text-right">{angka(totalStok.kirim)}</td>
                        <td className="angka text-right">{angka(totalStok.terpakai)}</td>
                        <td className="angka text-right">
                          {`${totalStok.penyesuaian > 0 ? '+' : ''}${angka(totalStok.penyesuaian)}`}
                        </td>
                        <td className="angka text-right">{angka(totalStok.dikembalikan)}</td>
                        <td className="angka text-right">{angka(totalStok.urai)}</td>
                        <td className="angka text-right">{angka(totalStok.rejeck)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              <p className="bantuan">
                Kolom Return menghitung bagian Baik dari return barang jadi dan seluruh jumlah return
                jenis lain. Kolom Urai menghitung hasil urai return yang masuk. Kolom Rejeck menghitung
                barang yang dicatat sebagai rejeck, termasuk bagian Buang dari return.
              </p>
              <p className="bantuan">
                {cariStok.trim()
                  ? `Stok “${cariStok.trim()}” di gudang sekarang ${angka(stokCari)} barang. `
                  : saringStok === 'setengah'
                    ? `Stok seluruh ½ jadi di gudang sekarang ${angka(stokSiap)} buah. `
                    : saringStok === 'setengah2'
                      ? `Stok seluruh ½ jadi 2 di gudang sekarang ${angka(stokSiap)} buah. `
                      : saringStok === 'setengah3'
                        ? `Stok seluruh ½ jadi 3 di gudang sekarang ${angka(stokSiap)} buah. `
                        : `Stok seluruh produk di gudang sekarang ${angka(stokSiap)} barang. `}
                Periode {tanggalTampil(batasStok[0])} s/d {tanggalTampil(batasStok[1])}.
              </p>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
