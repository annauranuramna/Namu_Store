import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, Loader2, PackageMinus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'

type Rentang = '7hari' | 'bulan' | 'sendiri'
type Kelompok = 'hari' | 'minggu' | 'bulan'
type Jenis = 'Barang jadi' | 'Bahan' | 'Packing' | 'Barang ½ jadi' | 'Penyesuaian SO' | 'Rejeck'

// Satu catatan keluar yang sudah punya tanggal. Semua sumber disamakan bentuknya di sini,
// jadi tabel di bawah tinggal membacanya.
type Keluar = {
  jenis: Jenis
  idBarang: string
  nama: string
  satuan: string
  tanggal: string
  jumlah: number
  nilai: number
}

type BarisLaporan = {
  kunci: string
  mentah: string
  label: string
  jenis: Jenis
  idBarang: string
  nama: string
  satuan: string
  jumlah: number
  nilai: number
}

const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const URUTAN_JENIS: Jenis[] = ['Barang jadi', 'Bahan', 'Packing', 'Barang ½ jadi', 'Penyesuaian SO', 'Rejeck']

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tanggalHilang(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tambahHari(iso: string, hari: number) {
  const [tahun, bulan, tanggal] = iso.split('-').map(Number)
  return new Date(Date.UTC(tahun, bulan - 1, tanggal + hari)).toISOString().slice(0, 10)
}

// Minggu dimulai Senin, sama seperti Laporan Pembelian.
function awalMinggu(iso: string) {
  const [tahun, bulan, tanggal] = iso.split('-').map(Number)
  const utc = Date.UTC(tahun, bulan - 1, tanggal)
  const hariMinggu = new Date(utc).getUTCDay()
  const mundur = (hariMinggu + 6) % 7
  return tambahHari(iso, -mundur)
}

function kelompokkan(tanggal: string, kelompok: Kelompok): { kunci: string; mentah: string; label: string } {
  if (kelompok === 'hari') {
    return { kunci: tanggal, mentah: tanggal, label: tanggalTampil(tanggal) }
  }
  if (kelompok === 'bulan') {
    const [tahun, bulan] = tanggal.split('-')
    return {
      kunci: `${tahun}-${bulan}`,
      mentah: `${tahun}-${bulan}-01`,
      label: `${NAMA_BULAN[Number(bulan) - 1] ?? ''} ${tahun}`,
    }
  }
  const awal = awalMinggu(tanggal)
  return {
    kunci: awal,
    mentah: awal,
    label: `${tanggalTampil(awal)} – ${tanggalTampil(tambahHari(awal, 6))}`,
  }
}

export default function LaporanKeluar() {
  const [keluar, setKeluar] = useState<Keluar[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [rentang, setRentang] = useState<Rentang>('7hari')
  const [kelompok, setKelompok] = useState<Kelompok>('hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())

  // Jendela tanggal dihitung ulang tiap render supaya "7 hari terakhir" ikut bergulir kalau
  // aplikasi ditinggal menyala melewati tengah malam.
  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [hariIni().slice(0, 8) + '01', hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]

  useEffect(() => {
    let hidup = true
    void (async () => {
      const [hKirim, hBarang, hProduk, hBahan, hPackingProd, hSetengah, hRejeck, hBagian, hPacking, hTemplate, hSo] =
        await Promise.all([
          supabase.from('pengiriman').select('id,tanggal'),
          supabase
            .from('pengiriman_barang')
            .select('pengiriman_id,template_id,template_nama,jumlah,paket_id,jumlah_paket,hpp_buah,hpp_total'),
          supabase.from('produksi').select('id,tanggal'),
          supabase.from('produksi_bahan').select('produksi_id,bahan_id,bahan_nama,bahan_satuan,terpakai,biaya'),
          supabase
            .from('produksi_packing')
            .select('produksi_id,packing_id,packing_nama,packing_satuan,terpakai,biaya'),
          supabase.from('produksi_setengah').select('produksi_id,komponen_id,komponen_nama,terpakai,biaya'),
          supabase.from('rejeck_bahan').select('tanggal,bahan_id,bahan_nama,bahan_satuan,jumlah,rugi'),
          // Bekal kirim tidak disimpan per baris, jadi dipakai format paket yang sekarang.
          supabase.from('template_packing_bagian').select('paket_id,packing_id,jumlah'),
          supabase.from('packing').select('id,nama,satuan,harga'),
          supabase.from('template').select('id,nama'),
          // Tabel ini baru ada sesudah migrasi 0038; kalau belum terpasang, halaman tetap terbuka
          // dan yang hilang hanya baris penyesuaian.
          supabase.from('penyesuaian_stok_barang').select('tanggal,template_id,jumlah,nilai'),
        ])
      if (!hidup) return
      setMemuat(false)
      const gagal = hKirim.error ?? hBarang.error ?? hProduk.error ?? hBahan.error ?? hRejeck.error
      if (gagal) {
        setPesan(`Barang keluar gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
        return
      }

      const tanggalKirim = new Map<string, string>()
      for (const k of hKirim.data ?? []) {
        tanggalKirim.set(String(k.id), String(k.tanggal ?? ''))
      }
      const tanggalProduksi = new Map<string, string>()
      for (const p of hProduk.data ?? []) {
        tanggalProduksi.set(String(p.id), String(p.tanggal ?? ''))
      }
      const namaTemplate = new Map<string, string>()
      for (const t of hTemplate.error ? [] : (hTemplate.data ?? [])) {
        namaTemplate.set(String(t.id), String(t.nama ?? ''))
      }
      const infoPacking = new Map<string, { nama: string; satuan: string; harga: number }>()
      for (const p of hPacking.error ? [] : (hPacking.data ?? [])) {
        infoPacking.set(String(p.id), {
          nama: String(p.nama ?? ''),
          satuan: String(p.satuan ?? ''),
          harga: Number(p.harga ?? 0),
        })
      }
      const bagianPaket = new Map<string, { packing_id: string; jumlah: number }[]>()
      for (const b of hBagian.error ? [] : (hBagian.data ?? [])) {
        const id = String(b.paket_id ?? '')
        const isi = bagianPaket.get(id) ?? []
        isi.push({ packing_id: String(b.packing_id ?? ''), jumlah: Number(b.jumlah ?? 0) })
        bagianPaket.set(id, isi)
      }

      const daftar: Keluar[] = []

      // Barang jadi yang berangkat ke pembeli.
      for (const b of (hBarang.data ?? []) as unknown as Record<string, unknown>[]) {
        const tanggal = tanggalKirim.get(String(b.pengiriman_id ?? ''))
        if (!tanggal) continue
        const idTemplate = String(b.template_id ?? '')
        const jumlah = Number(b.jumlah ?? 0)
        const totalBaris = Number(b.hpp_total ?? 0)
        // hpp_total = harga pokok barang + bekal packing. Harga pokoknya dipisah supaya
        // packing tidak terhitung dua kali (sekali di sini, sekali di baris packing).
        const pokok = bulatUang(Number(b.hpp_buah ?? 0) * jumlah)
        const pokokAman = totalBaris > 0 ? Math.min(pokok, totalBaris) : 0
        const bekal = totalBaris > 0 ? bulatUang(totalBaris - pokokAman) : 0
        daftar.push({
          jenis: 'Barang jadi',
          idBarang: idTemplate,
          nama: String(b.template_nama ?? '') || namaTemplate.get(idTemplate) || '(barang sudah dihapus)',
          satuan: '',
          tanggal,
          jumlah,
          nilai: pokokAman,
        })

        // Packing yang ikut keluar saat paket itu dikirim. Jumlahnya dari Format Paket,
        // nilainya dibagi dari biaya bekal yang dibekukan saat kiriman dicatat, jadi totalnya
        // tetap sama dengan HPP kiriman walau harga packing sudah berubah.
        const paketId = b.paket_id ? String(b.paket_id) : ''
        const jumlahPaket = Number(b.jumlah_paket ?? 0)
        if (!paketId || jumlahPaket <= 0) continue
        const isiPaket = (bagianPaket.get(paketId) ?? [])
          .map((isi) => {
            const info = infoPacking.get(isi.packing_id)
            const pakai = isi.jumlah * jumlahPaket
            return { isi, info, pakai, bobot: pakai * (info?.harga ?? 0) }
          })
          .filter((x) => x.pakai > 0)
        if (!isiPaket.length) continue
        const totalBobot = isiPaket.reduce((a, x) => a + x.bobot, 0)
        let sisaBekal = bekal
        isiPaket.forEach((x, i) => {
          // Baris terakhir menampung pembulatan supaya jumlah nilainya pas dengan bekal.
          const bagian =
            i === isiPaket.length - 1
              ? sisaBekal
              : totalBobot > 0
                ? Math.round((bekal * x.bobot) / totalBobot)
                : Math.round(bekal / isiPaket.length)
          sisaBekal = bulatUang(sisaBekal - bagian)
          daftar.push({
            jenis: 'Packing',
            idBarang: x.isi.packing_id,
            nama: x.info?.nama ?? '(packing sudah dihapus)',
            satuan: x.info?.satuan ?? '',
            tanggal,
            jumlah: x.pakai,
            nilai: bagian,
          })
        })
      }

      // Bahan dan packing yang dipakai produksi, angkanya dibekukan saat produksi dicatat.
      for (const b of hBahan.data ?? []) {
        const tanggal = tanggalProduksi.get(String(b.produksi_id ?? ''))
        if (!tanggal) continue
        daftar.push({
          jenis: 'Bahan',
          idBarang: String(b.bahan_id ?? ''),
          nama: String(b.bahan_nama ?? '(bahan sudah dihapus)'),
          satuan: String(b.bahan_satuan ?? ''),
          tanggal,
          jumlah: Number(b.terpakai ?? 0),
          nilai: Number(b.biaya ?? 0),
        })
      }
      // Tabel pemakaian packing dan ½ jadi belum tentu ada kalau migrasinya belum terpasang.
      for (const p of hPackingProd.error ? [] : (hPackingProd.data ?? [])) {
        const tanggal = tanggalProduksi.get(String(p.produksi_id ?? ''))
        if (!tanggal) continue
        daftar.push({
          jenis: 'Packing',
          idBarang: String(p.packing_id ?? ''),
          nama: String(p.packing_nama ?? '(packing sudah dihapus)'),
          satuan: String(p.packing_satuan ?? ''),
          tanggal,
          jumlah: Number(p.terpakai ?? 0),
          nilai: Number(p.biaya ?? 0),
        })
      }
      for (const p of hSetengah.error ? [] : (hSetengah.data ?? [])) {
        const tanggal = tanggalProduksi.get(String(p.produksi_id ?? ''))
        if (!tanggal) continue
        daftar.push({
          jenis: 'Barang ½ jadi',
          idBarang: String(p.komponen_id ?? ''),
          nama: String(p.komponen_nama ?? '(barang sudah dihapus)'),
          satuan: '',
          tanggal,
          jumlah: Number(p.terpakai ?? 0),
          nilai: Number(p.biaya ?? 0),
        })
      }

      // Stock opname: jumlah bertanda, jadi SO minus terbaca sebagai barang keluar dan SO plus
      // sebagai penambah. Nilainya nominal rupiah yang dicatat saat SO.
      for (const n of hSo.error ? [] : (hSo.data ?? [])) {
        const idTemplate = String(n.template_id ?? '')
        daftar.push({
          jenis: 'Penyesuaian SO',
          idBarang: idTemplate,
          nama: namaTemplate.get(idTemplate) ?? '(barang sudah dihapus)',
          satuan: '',
          tanggal: String(n.tanggal ?? ''),
          jumlah: Number(n.jumlah ?? 0),
          nilai: Number(n.nilai ?? 0),
        })
      }

      // Bahan yang cacat atau dibuang.
      for (const r of hRejeck.data ?? []) {
        daftar.push({
          jenis: 'Rejeck',
          idBarang: String(r.bahan_id ?? ''),
          nama: String(r.bahan_nama ?? '(bahan sudah dihapus)'),
          satuan: String(r.bahan_satuan ?? ''),
          tanggal: String(r.tanggal ?? ''),
          jumlah: Number(r.jumlah ?? 0),
          nilai: Number(r.rugi ?? 0),
        })
      }

      setKeluar(daftar)
    })()
    return () => {
      hidup = false
    }
  }, [])

  const [batasDari, batasSampai] = batas
  const tampil = useMemo(() => {
    const terkumpul = new Map<string, BarisLaporan>()
    for (const k of keluar) {
      if (!k.tanggal || k.tanggal < batasDari || k.tanggal > batasSampai) continue
      const ember = kelompokkan(k.tanggal, kelompok)
      const kunci = `${ember.kunci}|${k.jenis}|${k.idBarang}|${k.nama}`
      const ada = terkumpul.get(kunci)
      if (ada) {
        ada.jumlah += k.jumlah
        ada.nilai = bulatUang(ada.nilai + k.nilai)
      } else {
        terkumpul.set(kunci, {
          kunci,
          mentah: ember.mentah,
          label: ember.label,
          jenis: k.jenis,
          idBarang: k.idBarang,
          nama: k.nama,
          satuan: k.satuan,
          jumlah: k.jumlah,
          nilai: bulatUang(k.nilai),
        })
      }
    }
    return [...terkumpul.values()]
  }, [keluar, batasDari, batasSampai, kelompok])

  const { urut, klikUrut, ariaUrut } = useUrut('periode', -1)
  const tampilUrut = useMemo(
    () =>
      urutkan(tampil, urut, {
        periode: [(r) => r.mentah, (r) => r.nama],
        nama: [(r) => r.nama, (r) => r.mentah],
        jenis: [(r) => r.jenis, (r) => r.nama],
        jumlah: [(r) => r.jumlah, (r) => r.nama],
        nilai: [(r) => r.nilai, (r) => r.nama],
      }),
    [tampil, urut],
  )

  const totalNilai = bulatUang(tampil.reduce((a, r) => a + r.nilai, 0))
  const totalJumlah = tampil.reduce((a, r) => a + r.jumlah, 0)
  const macam = new Set(tampil.map((r) => `${r.jenis}|${r.idBarang || r.nama}`))
  const perJenis = new Map<Jenis, number>()
  for (const r of tampil) perJenis.set(r.jenis, (perJenis.get(r.jenis) ?? 0) + 1)

  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`
  const labelKelompok = kelompok === 'hari' ? 'per hari' : kelompok === 'minggu' ? 'per minggu' : 'per bulan'
  const judulPeriode = kelompok === 'hari' ? 'Tanggal' : kelompok === 'minggu' ? 'Minggu' : 'Bulan'

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageMinus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Barang keluar</h2>
              <p className="bagian-sub">
                Semua stok yang berkurang dalam satu daftar: barang jadi yang dikirim, bahan dan packing yang
                dipakai produksi, barang ½ jadi, bahan rejeck, dan penyesuaian SO (stock opname). Angka SO
                bertanda: minus mengurangi stok, plus menambah. Pilih periodenya, lalu kelompokkan per hari,
                minggu, atau bulan.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="segmen" role="group" aria-label="Periode barang keluar">
            <button type="button" onClick={() => setRentang('7hari')} aria-pressed={rentang === '7hari'}>
              7 hari terakhir
            </button>
            <button type="button" onClick={() => setRentang('bulan')} aria-pressed={rentang === 'bulan'}>
              Bulan ini
            </button>
            <button type="button" onClick={() => setRentang('sendiri')} aria-pressed={rentang === 'sendiri'}>
              Rentang sendiri
            </button>
          </div>
          <div className="segmen" role="group" aria-label="Kelompok barang keluar">
            <button type="button" onClick={() => setKelompok('hari')} aria-pressed={kelompok === 'hari'}>
              Per hari
            </button>
            <button type="button" onClick={() => setKelompok('minggu')} aria-pressed={kelompok === 'minggu'}>
              Per minggu
            </button>
            <button type="button" onClick={() => setKelompok('bulan')} aria-pressed={kelompok === 'bulan'}>
              Per bulan
            </button>
          </div>
          {rentang === 'sendiri' && (
            <div className="flex flex-wrap items-end gap-2.5">
              <label className="ruas w-40">
                <span className="label">Dari tanggal</span>
                <input
                  type="date"
                  value={dari}
                  onChange={(e) => setDari(e.target.value)}
                  aria-label="Dari tanggal"
                  className="isian"
                />
              </label>
              <label className="ruas w-40">
                <span className="label">Sampai tanggal</span>
                <input
                  type="date"
                  value={sampai}
                  onChange={(e) => setSampai(e.target.value)}
                  aria-label="Sampai tanggal"
                  className="isian"
                />
              </label>
            </div>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Nilai barang keluar</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-keluar)]">Rp {angka(totalNilai)}</p>
            <p className="bantuan mt-0.5">harga pokok bahan, packing, HPP kiriman, dan nominal SO</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Catatan</p>
            <p className="angka mt-1 text-lg font-semibold">{angka(tampil.length)}</p>
            <p className="bantuan mt-0.5">satu baris per barang per periode</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Macam barang</p>
            <p className="angka mt-1 text-lg font-semibold">{angka(macam.size)}</p>
            <p className="bantuan mt-0.5">barang berbeda yang keluar</p>
          </div>
        </div>

        <div className="kaca-dalam flex flex-wrap items-center gap-2 px-3 py-2.5">
          {URUTAN_JENIS.map((j) => (
            <span key={j} className="chip chip-kaca">
              {j}: {angka(perJenis.get(j) ?? 0)}
            </span>
          ))}
          <span className="bantuan min-w-40 flex-1 leading-relaxed">
            Periode {labelRentang} · {labelKelompok}.
          </span>
        </div>
      </section>

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <PackageMinus size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Rincian barang keluar</h2>
              <p className="bagian-sub">
                Satu baris per barang. Bahan dan packing produksi memakai harga saat dipakai, jadi tidak ikut berubah
                kalau harganya naik belakangan. Packing kiriman memakai biaya bekal yang sudah dibekukan di catatan
                kirim, dan jumlahnya mengikuti Format Paket.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{tampil.length} catatan</span>
        </div>

        {pesan && (
          <p role="alert" className="pesan pesan-salah">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesan}
          </p>
        )}

        {memuat ? (
          <div className="kosong flex-1 justify-center">
            <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
            <p className="kosong-judul">Memuat barang keluar…</p>
          </div>
        ) : tampil.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <PackageMinus size={20} />
            </span>
            <p className="kosong-judul">Belum ada barang keluar {labelRentang.toLowerCase()}</p>
            <p className="kosong-teks">
              Kiriman, pemakaian produksi, dan rejeck di periode ini akan muncul di sini.
            </p>
          </div>
        ) : (
          <>
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-44" aria-sort={ariaUrut('periode')}>
                      <UrutJudul label={judulPeriode} kunci="periode" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th aria-sort={ariaUrut('nama')}>
                      <UrutJudul label="Nama barang" kunci="nama" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-32" aria-sort={ariaUrut('jenis')}>
                      <UrutJudul label="Jenis" kunci="jenis" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-28 text-right" aria-sort={ariaUrut('jumlah')}>
                      <UrutJudul label="Jumlah" kunci="jumlah" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('nilai')}>
                      <UrutJudul label="Nilai" kunci="nilai" urut={urut} onKlik={klikUrut} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tampilUrut.map((r) => (
                    <tr key={r.kunci}>
                      <td className="mono text-[0.75rem]">{r.label}</td>
                      <td className="font-semibold">{r.nama}</td>
                      <td>{r.jenis}</td>
                      <td className="angka text-right">
                        {angka(r.jumlah)}
                        {r.satuan ? ` ${r.satuan}` : ''}
                      </td>
                      <td className="angka text-right">Rp {angka(r.nilai)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold">Total {tampil.length} catatan</td>
                    <td></td>
                    <td></td>
                    <td className="angka text-right font-semibold">{angka(totalJumlah)}</td>
                    <td className="angka text-right font-semibold">Rp {angka(totalNilai)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="bantuan">
              Jumlah menjumlahkan satuan tiap jenis barang tanpa membedakan satuannya, jadi angka total dipakai
              hanya sebagai gambaran banyaknya barang keluar.
            </p>
          </>
        )}
      </section>
    </div>
  )
}
