import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calculator, CircleAlert, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { DEMO } from '../lib/mode'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'

type Rentang = '7hari' | 'bulan' | 'sendiri'
type Barang = {
  id: string
  template_id: string
  jumlah: number
  paket_id: string
  jumlah_paket: number
  paket_sisa: { paket_id: string; jumlah_paket: number } | null
  /** HPP yang dibekukan saat barang dikirim; tidak ikut berubah kalau harga bahan naik. */
  hpp_total: number
}
type Hari = {
  tanggal: string
  paket: number
  barang: number
  balik: number
  hpp: number
  omset: number
  lengkap: boolean
}

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function tanggalHilang(hari: number) {
  const d = new Date()
  d.setDate(d.getDate() - hari)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export default function LaporanOmset() {
  const [hari, setHari] = useState<Hari[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [rentang, setRentang] = useState<Rentang>('7hari')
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

  const muat = useCallback(async () => {
    const [hHari, hBarang, hBalik, hProduk] = await Promise.all([
      supabase.from('pengiriman').select('id,tanggal').order('tanggal', { ascending: false }),
      // paket_sisa hanya ada di emulator demo; database asli belum punya kolomnya.
      DEMO
        ? supabase.from('pengiriman_barang').select('*')
        : supabase
            .from('pengiriman_barang')
            .select('id,pengiriman_id,template_id,jumlah,paket_id,jumlah_paket,hpp_buah,hpp_total')
            .order('urutan', { ascending: true }),
      supabase.from('return_barang').select('pengiriman_barang_id,jumlah'),
      supabase.from('template').select('id,nama,harga_jual'),
    ])
    setMemuat(false)
    const gagal = hHari.error ?? hBarang.error ?? hBalik.error ?? hProduk.error
    if (gagal) {
      setPesan(`Laporan omset gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
      return
    }

    // Harga jual dipakai untuk omset. HPP tidak dihitung ulang di sini: angkanya sudah
    // dibekukan di tiap baris kirim, jadi harga bahan yang naik belakangan tidak menggeser
    // keuntungan hari-hari yang sudah lewat.
    const jualProduk = new Map<string, number>()
    for (const t of hProduk.data ?? []) {
      const row = t as Record<string, unknown>
      jualProduk.set(String(row.id), Number(row.harga_jual ?? 0))
    }

    const balikPerBarang = new Map<string, number>()
    for (const r of hBalik.data ?? []) {
      const id = String(r.pengiriman_barang_id)
      balikPerBarang.set(id, (balikPerBarang.get(id) ?? 0) + Number(r.jumlah ?? 0))
    }

    const barangPerHari = new Map<string, Barang[]>()
    for (const b of (hBarang.data ?? []) as unknown as Record<string, unknown>[]) {
      const paketSisa = b.paket_sisa
      const barang: Barang = {
        id: String(b.id),
        template_id: String(b.template_id ?? ''),
        jumlah: Number(b.jumlah ?? 0),
        paket_id: b.paket_id ? String(b.paket_id) : '',
        jumlah_paket: Number(b.jumlah_paket ?? 1),
        paket_sisa:
          paketSisa && typeof paketSisa === 'object'
            ? {
                paket_id: String((paketSisa as Record<string, unknown>).paket_id ?? ''),
                jumlah_paket: Number((paketSisa as Record<string, unknown>).jumlah_paket ?? 1),
              }
            : null,
        hpp_total: Number(b.hpp_total ?? 0),
      }
      const kunci = String(b.pengiriman_id)
      barangPerHari.set(kunci, [...(barangPerHari.get(kunci) ?? []), barang])
    }

    const laporan: Hari[] = []
    for (const k of hHari.data ?? []) {
      const isi = barangPerHari.get(String(k.id)) ?? []
      if (isi.length === 0) continue
      let paket = 0
      let barang = 0
      let balik = 0
      let hpp = 0
      let omset = 0
      let lengkap = true
      for (const b of isi) {
        const jual = jualProduk.get(b.template_id) ?? 0
        barang += b.jumlah
        balik += balikPerBarang.get(b.id) ?? 0
        hpp += b.hpp_total
        if (jual > 0) omset += jual * b.jumlah
        else lengkap = false
        if (b.paket_id) paket += b.jumlah_paket
        if (b.paket_sisa) paket += b.paket_sisa.jumlah_paket
      }
      laporan.push({
        tanggal: String(k.tanggal ?? ''),
        paket,
        barang,
        balik,
        hpp: bulatUang(hpp),
        omset: bulatUang(omset),
        lengkap,
      })
    }
    setHari(laporan)
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const [batasDari, batasSampai] = batas
  const tampil = useMemo(
    () => hari.filter((h) => h.tanggal >= batasDari && h.tanggal <= batasSampai),
    [hari, batasDari, batasSampai],
  )

  // Klik judul kolom mengurutkan ulang; yang terbaru ada paling atas saat tabel muncul.
  const { urut, klikUrut, ariaUrut } = useUrut('tanggal', -1)
  const tampilUrut = useMemo(
    () =>
      urutkan(tampil, urut, {
        tanggal: (h) => h.tanggal,
        paket: [(h) => h.paket, (h) => h.tanggal],
        barang: [(h) => h.barang, (h) => h.tanggal],
        omset: [(h) => h.omset, (h) => h.tanggal],
        hpp: [(h) => h.hpp, (h) => h.tanggal],
        untung: [(h) => h.omset - h.hpp, (h) => h.tanggal],
      }),
    [tampil, urut],
  )
  const totalPaket = tampil.reduce((a, h) => a + h.paket, 0)
  const totalBarang = tampil.reduce((a, h) => a + h.barang, 0)
  const totalBalik = tampil.reduce((a, h) => a + h.balik, 0)
  const totalHpp = bulatUang(tampil.reduce((a, h) => a + h.hpp, 0))
  const totalOmset = bulatUang(tampil.reduce((a, h) => a + h.omset, 0))
  const totalUntung = bulatUang(totalOmset - totalHpp)
  const omsetLengkap = tampil.every((h) => h.lengkap)

  const labelRentang =
    rentang === '7hari'
      ? '7 hari terakhir'
      : rentang === 'bulan'
        ? `Bulan ini (${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])})`
        : `${tanggalTampil(batas[0])} s/d ${tanggalTampil(batas[1])}`

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Calculator size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Omset dari barang yang dikirim</h2>
              <p className="bagian-sub">
                Pilih periodenya dulu. Omset dihitung dari harga jual barang yang dikirim, sebelum potongan return.
                HPP-nya sudah termasuk bahan packing yang terpakai.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="segmen" role="group" aria-label="Periode laporan omset">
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
            <p className="label">Omset</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-masuk)]">
              {totalOmset === 0 && !omsetLengkap ? '—' : `Rp ${angka(totalOmset)}${omsetLengkap ? '' : '*'}`}
            </p>
            <p className="bantuan mt-0.5">sebelum potongan return</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">HPP</p>
            <p className="angka mt-1 text-lg font-semibold">Rp {angka(totalHpp)}</p>
            <p className="bantuan mt-0.5">barang + bekal packing</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Untung</p>
            <p
              className={`angka mt-1 text-lg font-semibold ${
                totalUntung < 0 ? 'text-[var(--color-keluar)]' : 'text-[var(--color-masuk)]'
              }`}
            >
              {totalOmset === 0 && !omsetLengkap ? '—' : `Rp ${angka(totalUntung)}${omsetLengkap ? '' : '*'}`}
            </p>
            <p className="bantuan mt-0.5">omset − HPP</p>
          </div>
        </div>

        <div className="kaca-dalam flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="chip chip-kirim">{angka(totalPaket)} paket</span>
          <span className="chip chip-berhasil">{angka(totalBarang)} barang dikirim</span>
          {totalBalik > 0 && <span className="chip chip-balik">Return {angka(totalBalik)} barang</span>}
          <span className="bantuan min-w-40 flex-1 leading-relaxed">Periode {labelRentang}.</span>
        </div>
      </section>

      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Calculator size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Rincian per hari</h2>
              <p className="bagian-sub">
                Yang terbaru ada paling atas. Satu baris berisi seluruh paket di hari itu, lalu baris terakhir
                totalnya.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{tampil.length} hari ada kirim</span>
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
            <p className="kosong-judul">Memuat laporan omset…</p>
          </div>
        ) : tampil.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Calculator size={20} />
            </span>
            <p className="kosong-judul">Belum ada kiriman {labelRentang.toLowerCase()}</p>
            <p className="kosong-teks">
              Omset dan HPP muncul setelah ada catatan kirim di periode ini.
            </p>
          </div>
        ) : (
          <>
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-28" aria-sort={ariaUrut('tanggal')}>
                      <UrutJudul label="Tanggal" kunci="tanggal" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-20 text-right" aria-sort={ariaUrut('paket')}>
                      <UrutJudul label="Paket" kunci="paket" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="w-24 text-right" aria-sort={ariaUrut('barang')}>
                      <UrutJudul label="Barang" kunci="barang" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('omset')}>
                      <UrutJudul label="Omset" kunci="omset" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('hpp')}>
                      <UrutJudul label="HPP" kunci="hpp" urut={urut} onKlik={klikUrut} />
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('untung')}>
                      <UrutJudul label="Untung" kunci="untung" urut={urut} onKlik={klikUrut} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tampilUrut.map((h) => {
                    const untung = bulatUang(h.omset - h.hpp)
                    return (
                      <tr key={h.tanggal}>
                        <td className="mono text-[0.75rem]">{tanggalTampil(h.tanggal)}</td>
                        <td className="angka text-right">{angka(h.paket)}</td>
                        <td className="angka text-right">{angka(h.barang)}</td>
                        <td className="angka text-right">
                          {h.omset === 0 && !h.lengkap ? '—' : `Rp ${angka(h.omset)}${h.lengkap ? '' : '*'}`}
                        </td>
                        <td className="angka text-right">Rp {angka(h.hpp)}</td>
                        <td className={`angka text-right font-semibold ${untung < 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                          {h.omset === 0 && !h.lengkap ? '—' : `Rp ${angka(untung)}${h.lengkap ? '' : '*'}`}
                        </td>
                      </tr>
                    )
                  })}
                  <tr>
                    <td className="font-semibold">Total {tampil.length} hari</td>
                    <td className="angka text-right font-semibold">{angka(totalPaket)}</td>
                    <td className="angka text-right font-semibold">{angka(totalBarang)}</td>
                    <td className="angka text-right font-semibold">
                      {totalOmset === 0 && !omsetLengkap ? '—' : `Rp ${angka(totalOmset)}${omsetLengkap ? '' : '*'}`}
                    </td>
                    <td className="angka text-right font-semibold">Rp {angka(totalHpp)}</td>
                    <td className="angka text-right font-semibold">
                      {totalOmset === 0 && !omsetLengkap ? '—' : `Rp ${angka(totalUntung)}${omsetLengkap ? '' : '*'}`}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            {!omsetLengkap && (
              <p className="bantuan">
                Tanda * = ada barang yang harga jualnya belum diisi di Catat Produksi, jadi belum ikut dijumlahkan.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  )
}
