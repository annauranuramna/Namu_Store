import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calculator, ChevronDown, CircleAlert, Loader2, Printer } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { DEMO } from '../lib/mode'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import { totalBiayaOperasional, type BiayaOperasionalPeriode } from '../lib/biaya-operasional'
import { labelPeriodeOmset, pisahHppKirim, type RentangOmset } from '../lib/laporan-omset'
import UrutJudul from '../components/UrutJudul'
import { useUrut, urutkan } from '../lib/urut'

type Barang = {
  id: string
  template_id: string
  jumlah: number
  paket_id: string
  jumlah_paket: number
  paket_sisa: { paket_id: string; jumlah_paket: number } | null
  harga_jual: number | null
  hpp_buah: number | null
  hpp_total: number | null
}
type Hari = {
  tanggal: string
  paket: number
  barang: number
  balik: number
  hppBarang: number
  hppPacking: number
  omset: number
  hppLengkap: boolean
  omsetLengkap: boolean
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
  const [biayaOperasional, setBiayaOperasional] = useState<BiayaOperasionalPeriode[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [rentang, setRentang] = useState<RentangOmset>('7hari')
  const [dari, setDari] = useState(tanggalHilang(6))
  const [sampai, setSampai] = useState(hariIni())
  const [bagianTerbuka, setBagianTerbuka] = useState<string | null>(null)

  // Jendela tanggal dihitung ulang tiap render supaya "7 hari terakhir" ikut bergulir kalau
  // aplikasi ditinggal menyala melewati tengah malam.
  const batas: [string, string] =
    rentang === '7hari'
      ? [tanggalHilang(6), hariIni()]
      : rentang === 'bulan'
        ? [hariIni().slice(0, 8) + '01', hariIni()]
        : [dari || tanggalHilang(6), sampai || hariIni()]

  const muat = useCallback(async () => {
    const [hHari, hBarang, hBalik, hBiaya] = await Promise.all([
      bacaSemua((dari, sampai) =>
        supabase
          .from('pengiriman')
          .select('id,tanggal')
          .order('tanggal', { ascending: false })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      // paket_sisa hanya ada di emulator demo; database asli belum punya kolomnya.
      bacaSemua((dari, sampai) =>
        (DEMO
          ? supabase.from('pengiriman_barang').select('*')
          : supabase
              .from('pengiriman_barang')
              .select('id,pengiriman_id,template_id,jumlah,paket_id,jumlah_paket,harga_jual,hpp_buah,hpp_total')
        )
          .order('urutan', { ascending: true })
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('return_barang')
          .select('pengiriman_barang_id,jumlah')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
      bacaSemua((dari, sampai) =>
        supabase
          .from('biaya_operasional')
          .select('tanggal,nilai')
          .order('id', { ascending: true })
          .range(dari, sampai),
      ),
    ])
    setMemuat(false)
    const gagal = hHari.error ?? hBarang.error ?? hBalik.error ?? hBiaya.error
    if (gagal) {
      setPesan(`Laporan omset gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
      return
    }

    setBiayaOperasional(
      ((hBiaya.data ?? []) as Record<string, unknown>[]).map((b) => ({
        tanggal: String(b.tanggal ?? ''),
        nilai: Number(b.nilai ?? 0),
      })),
    )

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
        harga_jual: b.harga_jual === null || b.harga_jual === undefined ? null : Number(b.harga_jual),
        hpp_buah: b.hpp_buah === null || b.hpp_buah === undefined ? null : Number(b.hpp_buah),
        hpp_total: b.hpp_total === null || b.hpp_total === undefined ? null : Number(b.hpp_total),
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
      let hppBarang = 0
      let hppPacking = 0
      let omset = 0
      let hppLengkap = true
      let omsetLengkap = true
      for (const b of isi) {
        const hpp = pisahHppKirim(b)
        barang += b.jumlah
        balik += balikPerBarang.get(b.id) ?? 0
        if (hpp) {
          hppBarang += hpp.barang
          hppPacking += hpp.packing
        } else {
          hppLengkap = false
        }
        if (b.harga_jual !== null && Number.isFinite(b.harga_jual) && b.harga_jual > 0) {
          omset += b.harga_jual * b.jumlah
        } else {
          omsetLengkap = false
        }
        if (b.paket_id) paket += b.jumlah_paket
        if (b.paket_sisa) paket += b.paket_sisa.jumlah_paket
      }
      laporan.push({
        tanggal: String(k.tanggal ?? ''),
        paket,
        barang,
        balik,
        hppBarang: bulatUang(hppBarang),
        hppPacking: bulatUang(hppPacking),
        omset: bulatUang(omset),
        hppLengkap,
        omsetLengkap,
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
        hppBarang: [(h) => h.hppBarang, (h) => h.tanggal],
        hppPacking: [(h) => h.hppPacking, (h) => h.tanggal],
        labaKotor: [(h) => h.omset - h.hppBarang - h.hppPacking, (h) => h.tanggal],
      }),
    [tampil, urut],
  )
  const totalPaket = tampil.reduce((a, h) => a + h.paket, 0)
  const totalBarang = tampil.reduce((a, h) => a + h.barang, 0)
  const totalBalik = tampil.reduce((a, h) => a + h.balik, 0)
  const totalHppBarang = bulatUang(tampil.reduce((a, h) => a + h.hppBarang, 0))
  const totalHppPacking = bulatUang(tampil.reduce((a, h) => a + h.hppPacking, 0))
  const totalOmset = bulatUang(tampil.reduce((a, h) => a + h.omset, 0))
  const hppLengkap = tampil.every((h) => h.hppLengkap)
  const omsetLengkap = tampil.every((h) => h.omsetLengkap)
  const labaKotorLengkap = hppLengkap && omsetLengkap
  const totalLabaKotor = bulatUang(totalOmset - totalHppBarang - totalHppPacking)
  const totalBiayaUsaha = bulatUang(totalBiayaOperasional(biayaOperasional, [batasDari, batasSampai]))
  const labaSetelahBiayaTercatat = bulatUang(totalLabaKotor - totalBiayaUsaha)

  const labelRentang = labelPeriodeOmset(rentang, batas, tanggalTampil)

  return (
    <div className="laporan-omset flex flex-col gap-4 sm:gap-5">
      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'omset-gabungan' ? '' : 'section-tertutup'}`}
      >
        <header className="laporan-omset-print-only">
          <h1 data-tur="laporan-omset-judul">Laporan Omset</h1>
          <p>Periode {labelRentang}</p>
          {rentang === '7hari' && (
            <p>
              Tanggal laporan: {tanggalTampil(batas[0])} s/d {tanggalTampil(batas[1])}
            </p>
          )}
        </header>
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'omset-gabungan' ? null : 'omset-gabungan'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Calculator size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Omset dari barang yang dikirim
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'omset-gabungan' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Omset memakai harga jual yang tersimpan saat kirim, sebelum potongan return. HPP barang dan packing
                dipisah dari HPP kiriman yang dibekukan. Kiriman lama bisa memakai nilai yang diisi saat migrasi,
                bukan nilai asli pada hari kirim.
              </p>
            </div>
          </div>
        </div>

        <div className="laporan-omset-kontrol flex flex-wrap items-center gap-2.5">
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
          <button
            type="button"
            className="tombol tombol-utama"
            onClick={() => window.print()}
            disabled={memuat || Boolean(pesan)}
          >
            <Printer size={15} />
            Cetak laporan
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Omset</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-masuk)]">
              {totalOmset === 0 && !omsetLengkap ? 'Belum lengkap' : `Rp.${angka(totalOmset)}${omsetLengkap ? '' : '*'}`}
            </p>
            <p className="bantuan mt-0.5">sebelum potongan return</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">HPP barang</p>
            <p className="angka mt-1 text-lg font-semibold">
              {hppLengkap ? `Rp.${angka(totalHppBarang)}` : 'Belum lengkap'}
            </p>
            <p className="bantuan mt-0.5">HPP per barang × jumlah kirim</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">HPP packing</p>
            <p className="angka mt-1 text-lg font-semibold">
              {hppLengkap ? `Rp.${angka(totalHppPacking)}` : 'Belum lengkap'}
            </p>
            <p className="bantuan mt-0.5">selisih dari HPP total kiriman</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Laba kotor</p>
            <p
              className={`angka mt-1 text-lg font-semibold ${
                labaKotorLengkap && totalLabaKotor < 0 ? 'text-[var(--color-keluar)]' : 'text-[var(--color-masuk)]'
              }`}
            >
              {labaKotorLengkap ? `Rp.${angka(totalLabaKotor)}` : 'Belum lengkap'}
            </p>
            <p className="bantuan mt-0.5">omset − HPP barang − HPP packing</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Biaya operasional</p>
            <p className="angka mt-1 text-lg font-semibold text-[var(--color-keluar)]">Rp.{angka(totalBiayaUsaha)}</p>
            <p className="bantuan mt-0.5">berdasarkan tanggal transaksi; HPP packing terpisah</p>
            <p className="bantuan mt-0.5">Rata-rata harian ada di rincian biaya operasional.</p>
          </div>
          <div className="kaca-dalam px-3.5 py-3">
            <p className="label">Setelah biaya tercatat</p>
            <p
              className={`angka mt-1 text-lg font-semibold ${
                labaKotorLengkap && labaSetelahBiayaTercatat < 0
                  ? 'text-[var(--color-keluar)]'
                  : 'text-[var(--color-masuk)]'
              }`}
            >
              {labaKotorLengkap ? `Rp.${angka(labaSetelahBiayaTercatat)}` : 'Belum lengkap'}
            </p>
            <p className="bantuan mt-0.5">termasuk gaji, iklan, dan alat yang dicatat; rugi return belum dihitung</p>
          </div>
        </div>

        <div className="kaca-dalam flex flex-wrap items-center gap-2 px-3 py-2.5">
          <span className="chip chip-kirim">{angka(totalPaket)} paket</span>
          <span className="chip chip-berhasil">{angka(totalBarang)} barang dikirim</span>
          {totalBalik > 0 && <span className="chip chip-balik">Return {angka(totalBalik)} barang</span>}
          <span className="bantuan min-w-40 flex-1 leading-relaxed">Periode {labelRentang}.</span>
        </div>
      </section>

      <section
        className={`kaca flex flex-col gap-3 p-4 sm:p-5 ${bagianTerbuka === 'rincian-hari' ? '' : 'section-tertutup'}`}
      >
        <div
          className="bagian-kepala cursor-pointer select-none"
          onClick={() =>
            setBagianTerbuka((b) => (b === 'rincian-hari' ? null : 'rincian-hari'))
          }
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Calculator size={15} />
            </span>
            <div>
              <h2 className="bagian-judul flex items-center gap-1.5">
                Rincian per hari
                <ChevronDown
                  size={16}
                  className={`transition-transform ${bagianTerbuka === 'rincian-hari' ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </h2>
              <p className="bagian-sub">
                Yang terbaru ada paling atas. Satu baris berisi seluruh paket di hari itu, lalu baris terakhir
                totalnya.
              </p>
            </div>
          </div>
          <span className="chip chip-kaca">{tampil.length} hari ada kirim</span>
        </div>

        {pesan && (
          <p role="alert" className="pesan pesan-salah laporan-omset-status">
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            {pesan}
          </p>
        )}

        {memuat ? (
          <div className="kosong flex-1 justify-center laporan-omset-status">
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
                      <span className="laporan-omset-print-kolom">Tanggal</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="Tanggal" kunci="tanggal" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                    <th className="w-20 text-right" aria-sort={ariaUrut('paket')}>
                      <span className="laporan-omset-print-kolom">Paket</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="Paket" kunci="paket" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                    <th className="w-24 text-right" aria-sort={ariaUrut('barang')}>
                      <span className="laporan-omset-print-kolom">Barang</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="Barang" kunci="barang" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('omset')}>
                      <span className="laporan-omset-print-kolom">Omset</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="Omset" kunci="omset" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('hppBarang')}>
                      <span className="laporan-omset-print-kolom">HPP barang</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="HPP barang" kunci="hppBarang" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('hppPacking')}>
                      <span className="laporan-omset-print-kolom">HPP packing</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="HPP packing" kunci="hppPacking" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                    <th className="text-right" aria-sort={ariaUrut('labaKotor')}>
                      <span className="laporan-omset-print-kolom">Laba kotor</span>
                      <span className="laporan-omset-layar-saja">
                        <UrutJudul label="Laba kotor" kunci="labaKotor" urut={urut} onKlik={klikUrut} />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tampilUrut.map((h) => {
                    const labaKotor = bulatUang(h.omset - h.hppBarang - h.hppPacking)
                    return (
                      <tr key={h.tanggal}>
                        <td className="mono text-[0.75rem]">{tanggalTampil(h.tanggal)}</td>
                        <td className="angka text-right">{angka(h.paket)}</td>
                        <td className="angka text-right">{angka(h.barang)}</td>
                        <td className="angka text-right">
                          {h.omset === 0 && !h.omsetLengkap ? 'Belum lengkap' : `Rp.${angka(h.omset)}${h.omsetLengkap ? '' : '*'}`}
                        </td>
                        <td className="angka text-right">{h.hppLengkap ? `Rp.${angka(h.hppBarang)}` : 'Belum lengkap'}</td>
                        <td className="angka text-right">{h.hppLengkap ? `Rp.${angka(h.hppPacking)}` : 'Belum lengkap'}</td>
                        <td
                          className={`angka text-right font-semibold ${
                            h.hppLengkap && h.omsetLengkap && labaKotor < 0 ? 'text-[var(--color-keluar)]' : ''
                          }`}
                        >
                          {h.hppLengkap && h.omsetLengkap ? `Rp.${angka(labaKotor)}` : 'Belum lengkap'}
                        </td>
                      </tr>
                    )
                  })}
                  <tr>
                    <td className="font-semibold">Total {tampil.length} hari</td>
                    <td className="angka text-right font-semibold">{angka(totalPaket)}</td>
                    <td className="angka text-right font-semibold">{angka(totalBarang)}</td>
                    <td className="angka text-right font-semibold">
                      {totalOmset === 0 && !omsetLengkap ? 'Belum lengkap' : `Rp.${angka(totalOmset)}${omsetLengkap ? '' : '*'}`}
                    </td>
                    <td className="angka text-right font-semibold">
                      {hppLengkap ? `Rp.${angka(totalHppBarang)}` : 'Belum lengkap'}
                    </td>
                    <td className="angka text-right font-semibold">
                      {hppLengkap ? `Rp.${angka(totalHppPacking)}` : 'Belum lengkap'}
                    </td>
                    <td className="angka text-right font-semibold">
                      {labaKotorLengkap ? `Rp.${angka(totalLabaKotor)}` : 'Belum lengkap'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            {!omsetLengkap && (
              <p className="bantuan">
                Tanda * berarti ada kiriman tanpa harga jual yang tersimpan. Omset dan laba kotor belum lengkap.
              </p>
            )}
            {!hppLengkap && (
              <p className="bantuan">
                HPP belum lengkap atau tidak cocok dengan jumlah barang dan packing. Laba kotor tidak dihitung untuk
                mencegah angka yang keliru.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  )
}
