import { useCallback, useEffect, useMemo, useState } from 'react'
import { CircleAlert, Download, Loader2, Printer, Receipt } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import {
  ringkasanGajiKaryawan,
  type Karyawan,
  type BiayaOperasional,
  type RingkasanGajiKaryawan,
} from '../lib/biaya-operasional'

type BarisGaji = RingkasanGajiKaryawan & {
  nama: string
  jenis: Karyawan['jenis']
  divisi: string | null
  gajiPokok: number | null
  hariKerjaTerjadwal: number | null
}

function awalBulan(isoBulan: string) {
  return `${isoBulan}-01`
}

function akhirBulan(isoBulan: string) {
  if (!/^\d{4}-\d{2}$/.test(isoBulan)) return ''
  const [y, m] = isoBulan.split('-').map(Number)
  const akhir = new Date(y, m, 0)
  return `${akhir.getFullYear()}-${String(akhir.getMonth() + 1).padStart(2, '0')}-${String(akhir.getDate()).padStart(2, '0')}`
}

function bulanIni() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function BarisSlip({ label, nilai }: { label: string; nilai: number }) {
  return (
    <>
      <dt className="bantuan">{label}</dt>
      <dd className="angka text-right">Rp.{angka(nilai)}</dd>
    </>
  )
}

function labelJenis(j: Karyawan['jenis']) {
  return j === 'bulanan' ? 'Bulanan' : j === 'borongan' ? 'Borongan' : j === 'harian' ? 'Harian' : 'Campuran'
}

export default function RekapGaji() {
  const [bulan, setBulan] = useState(bulanIni)
  const [karyawan, setKaryawan] = useState<Karyawan[]>([])
  const [absensi, setAbsensi] = useState<{ nama: string; tanggal: string; status: string; jam_lembur: number; nominal_lembur: number; setengah_hari: boolean | null }[]>([])
  const [biaya, setBiaya] = useState<BiayaOperasional[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)
  const [slip, setSlip] = useState<BarisGaji | null>(null)

  useEffect(() => {
    const shell = document.querySelector('.app-shell')
    if (!shell) return
    if (slip) shell.classList.add('cetak-slip-gaji')
    else shell.classList.remove('cetak-slip-gaji')
    return () => shell.classList.remove('cetak-slip-gaji')
  }, [slip])

  useEffect(() => {
    if (!slip) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSlip(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slip])

  const muat = useCallback(async (b: string) => {
    setMemuat(true)
    setPesan(null)
    setSlip(null)
    const mulai = awalBulan(b)
    const selesai = akhirBulan(b)
    if (!mulai || !selesai) {
      setMemuat(false)
      return
    }
    const akun = await supabase.auth.getUser()
    if (akun.error || !akun.data.user?.id) {
      setMemuat(false)
      setPesan('Akun aktif tidak ditemukan.')
      return
    }
    const pemilik = akun.data.user.id
    const [hKaryawan, hAbsensi, hBiaya] = await Promise.all([
      supabase
        .from('karyawan')
        .select('id,pemilik,nama,jenis,gaji_bulanan,hari_kerja_terjadwal,tarif_lembur_per_jam,divisi,gaji_harian,is_supir,uang_makan,upah_supir,jam_masuk')
        .eq('pemilik', pemilik)
        .order('nama', { ascending: true }),
      supabase
        .from('absensi_karyawan')
        .select('nama,tanggal,status,jam_lembur,nominal_lembur,setengah_hari')
        .eq('pemilik', pemilik)
        .gte('tanggal', mulai)
        .lte('tanggal', selesai),
      supabase
        .from('biaya_operasional')
        .select('id,jenis,keterangan,tanggal,nilai,periode_gaji_mulai,periode_gaji_selesai,dibuat_pada')
        .eq('pemilik', pemilik)
        .gte('tanggal', mulai)
        .lte('tanggal', selesai),
    ])
    setMemuat(false)
    const gagal = hKaryawan.error ?? hAbsensi.error ?? hBiaya.error
    if (gagal) {
      setPesan(`Rekap gaji gagal dimuat: ${pesanGalat(gagal, 'baca')}`)
      return
    }
    setKaryawan(
      (hKaryawan.data ?? []).map((r: Record<string, unknown>) => ({
        id: String(r.id),
        pemilik: String(r.pemilik),
        nama: String(r.nama),
        jenis: String(r.jenis) as Karyawan['jenis'],
        gaji_bulanan: r.gaji_bulanan === null ? null : Number(r.gaji_bulanan),
        hari_kerja_terjadwal:
          r.hari_kerja_terjadwal === null ? null : Number(r.hari_kerja_terjadwal),
        tarif_lembur_per_jam:
          r.tarif_lembur_per_jam === null || r.tarif_lembur_per_jam === undefined
            ? null
            : Number(r.tarif_lembur_per_jam),
        divisi: r.divisi === null || r.divisi === undefined ? null : String(r.divisi),
        gaji_harian: r.gaji_harian === null || r.gaji_harian === undefined ? null : Number(r.gaji_harian),
        is_supir: r.is_supir === true || r.is_supir === 'true',
        uang_makan: r.uang_makan === null || r.uang_makan === undefined ? null : Number(r.uang_makan),
        upah_supir: r.upah_supir === null || r.upah_supir === undefined ? null : Number(r.upah_supir),
        jam_masuk: r.jam_masuk === null || r.jam_masuk === undefined ? null : String(r.jam_masuk),
        nik: null,
        no_rekening: null,
        nama_bank: null,
        atas_nama_rekening: null,
        foto_ktp: null,
        npwp: null,
        bpjs: null,
      })),
    )
    setAbsensi(
      ((hAbsensi.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
        nama: String(r.nama),
        tanggal: String(r.tanggal),
        status: String(r.status),
        jam_lembur: Number(r.jam_lembur ?? 0),
        nominal_lembur: Number(r.nominal_lembur ?? 0),
        setengah_hari: r.setengah_hari === true,
      })),
    )
    setBiaya(
      ((hBiaya.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        jenis: String(r.jenis) as BiayaOperasional['jenis'],
        keterangan: String(r.keterangan ?? ''),
        tanggal: String(r.tanggal ?? ''),
        nilai: Number(r.nilai ?? 0),
        periode_gaji_mulai: r.periode_gaji_mulai ? String(r.periode_gaji_mulai) : null,
        periode_gaji_selesai: r.periode_gaji_selesai ? String(r.periode_gaji_selesai) : null,
        dibuat_pada: String(r.dibuat_pada ?? ''),
      })),
    )
  }, [])

  useEffect(() => {
    void muat(bulan)
  }, [bulan, muat])

  const baris = useMemo<BarisGaji[]>(() => {
    const mulai = awalBulan(bulan)
    const selesai = akhirBulan(bulan)
    const barisAbsensi = absensi.map((a) => ({
      nama: a.nama,
      tanggal: a.tanggal,
      status: a.status as 'hadir' | 'tanpa_upah' | 'izin_dibayar' | 'tidak_dijadwalkan',
      jam_lembur: a.jam_lembur,
      nominal_lembur: a.nominal_lembur,
      setengah_hari: a.setengah_hari,
    }))
    return karyawan.map((p) => ({
      ...ringkasanGajiKaryawan(p, barisAbsensi, biaya, mulai, selesai),
      nama: p.nama,
      jenis: p.jenis,
      divisi: p.divisi,
      gajiPokok: p.jenis === 'bulanan' ? p.gaji_bulanan : p.gaji_harian,
      hariKerjaTerjadwal: p.hari_kerja_terjadwal,
    }))
  }, [karyawan, absensi, biaya, bulan])

  const totalTercatat = bulatUang(baris.reduce((a, r) => a + r.tercatat, 0))
  const totalGajiDibayar = bulatUang(baris.reduce((a, r) => a + (r.gajiDibayar ?? 0), 0))
  const totalDiterima = bulatUang(baris.reduce((a, r) => a + (r.totalDiterima ?? 0), 0))
  const slipGajiDihitung = slip !== null && slip.jenis === 'bulanan' && slip.gajiDibayar !== null
  const slipAdaPenghasilan =
    slip !== null &&
    ((slipGajiDihitung ? slip.gajiPokok !== null : slip.gajiTercatat > 0) ||
      slip.lembur > 0 ||
      slip.bonus > 0 ||
      slip.thr > 0 ||
      slip.rewardMasaKerja > 0 ||
      slip.tunjanganDivisi > 0 ||
      slip.rewardKinerja > 0)

  function eksporCsv() {
    const kepala = [
      'Nama',
      'Jenis',
      'Divisi',
      'Gaji pokok',
      'Hari kerja terjadwal',
      'Hari kerja',
      'Tanpa upah',
      'Setengah hari',
      'Hadir',
      'Izin dibayar',
      'Lembur (Rp)',
      'Gaji dibayar (Rp)',
      'Reward masa kerja (Rp)',
      'Tunjangan divisi (Rp)',
      'Reward kinerja (Rp)',
      'Bonus (Rp)',
      'THR (Rp)',
      'Potongan (Rp)',
      'Total diterima (Rp)',
      'Tercatat (Rp)',
    ]
    const barisCsv = baris.map((r) =>
      [
        `"${r.nama.replace(/"/g, '""')}"`,
        r.jenis,
        `"${(r.divisi ?? '').replace(/"/g, '""')}"`,
        r.gajiPokok ?? '',
        r.hariKerjaTerjadwal ?? '',
        r.hariKerja,
        r.hariTanpaUpah,
        r.hariSetengah,
        r.hadir,
        r.izinDibayar,
        r.lembur,
        r.gajiDibayar ?? '',
        r.rewardMasaKerja,
        r.tunjanganDivisi,
        r.rewardKinerja,
        r.bonus,
        r.thr,
        r.potongan,
        r.totalDiterima ?? '',
        r.tercatat,
      ].join(';'),
    )
    const csv = '\uFEFF' + [kepala.join(';'), ...barisCsv].join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const tautan = document.createElement('a')
    tautan.href = url
    tautan.download = `rekap-gaji-${bulan}.csv`
    tautan.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
        <div className="bagian-kepala">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <Receipt size={15} />
            </span>
            <div>
              <h2 className="bagian-judul">Rekap gaji bulanan</h2>
              <p className="bagian-sub">
                Pilih bulan. Gaji bulanan dihitung dari absensi; borongan, harian, dan campuran diambil dari
                catatan biaya operasional pada bulan yang sama.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <label className="ruas w-44">
            <span className="label">Bulan</span>
            <input
              type="month"
              value={bulan}
              onChange={(e) => setBulan(e.target.value)}
              className="isian"
            />
          </label>
          <button type="button" className="tombol min-h-11" onClick={eksporCsv} disabled={memuat || baris.length === 0}>
            <Download size={15} /> Unduh CSV
          </button>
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
            <p className="kosong-judul">Memuat rekap gaji…</p>
          </div>
        ) : baris.length === 0 ? (
          <div className="kosong flex-1 justify-center">
            <span className="kosong-ikon">
              <Receipt size={20} />
            </span>
            <p className="kosong-judul">Belum ada karyawan</p>
            <p className="kosong-teks">Tambahkan karyawan di menu Absensi Karyawan terlebih dahulu.</p>
          </div>
        ) : (
          <>
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>Jenis</th>
                    <th>Divisi</th>
                    <th className="text-right">Gaji pokok</th>
                    <th className="text-right">Hari kerja</th>
                    <th className="text-right">Tanpa upah</th>
                    <th className="text-right">Setengah hari</th>
                    <th className="text-right">Hadir</th>
                    <th className="text-right">Izin dibayar</th>
                    <th className="text-right">Lembur</th>
                    <th className="text-right">Gaji dibayar</th>
                    <th className="text-right">Reward MK</th>
                    <th className="text-right">Tunj. divisi</th>
                    <th className="text-right">Reward kinerja</th>
                    <th className="text-right">Potongan</th>
                    <th className="text-right">Total diterima</th>
                    <th className="text-right">Tercatat</th>
                    <th className="text-right">Slip</th>
                  </tr>
                </thead>
                <tbody>
                  {baris.map((r) => (
                    <tr key={r.nama}>
                      <td className="font-semibold">{r.nama}</td>
                      <td>{labelJenis(r.jenis)}</td>
                      <td className="text-[var(--tinta-lembut)]">{r.divisi ?? '—'}</td>
                      <td className="angka text-right">{r.gajiPokok !== null ? `Rp.${angka(r.gajiPokok)}` : '—'}</td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan'
                          ? `${r.hariKerja}/${r.hariKerjaTerjadwal ?? 0}`
                          : '—'}
                      </td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.hariTanpaUpah : '—'}</td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.hariSetengah : '—'}</td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.hadir : '—'}</td>
                      <td className="angka text-right">{r.jenis === 'bulanan' ? r.izinDibayar : '—'}</td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan' ? `Rp.${angka(r.lembur)}` : '—'}
                      </td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan' && r.gajiDibayar !== null ? `Rp.${angka(r.gajiDibayar)}` : '—'}
                      </td>
                      <td className="angka text-right">Rp.{angka(r.rewardMasaKerja)}</td>
                      <td className="angka text-right">Rp.{angka(r.tunjanganDivisi)}</td>
                      <td className="angka text-right">Rp.{angka(r.rewardKinerja)}</td>
                      <td className="angka text-right">Rp.{angka(r.potongan)}</td>
                      <td className="angka text-right font-semibold">
                        {r.totalDiterima === null ? '—' : `Rp.${angka(r.totalDiterima)}`}
                      </td>
                      <td className="angka text-right">Rp.{angka(r.tercatat)}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="tombol tombol-halus min-h-11"
                          onClick={() => setSlip(r)}
                          aria-label={`Lihat slip ${r.nama}`}
                        >
                          <Printer size={14} /> Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold" colSpan={3}>
                      Total {baris.length} karyawan
                    </td>
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td className="angka text-right font-semibold">Rp.{angka(totalGajiDibayar)}</td>
                    <td />
                    <td />
                    <td />
                    <td />
                    <td className="angka text-right font-semibold">Rp.{angka(totalDiterima)}</td>
                    <td className="angka text-right font-semibold">Rp.{angka(totalTercatat)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="bantuan">
              Periode {tanggalTampil(awalBulan(bulan))} s/d {tanggalTampil(akhirBulan(bulan))}. Gaji bulanan tampil
              bila absensi bulanan lengkap (jumlah hari kerja cocok). Total diterima = gaji dibayar atau gaji tercatat
              + reward + bonus + THR − potongan. Tekan Slip untuk melihat dan mencetak rincian karyawan.
            </p>
          </>
        )}
      </section>

      {slip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Slip gaji ${slip.nama}`}
          onClick={() => setSlip(null)}
        >
          <div className="kaca max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="judul-halaman text-lg">Slip gaji</h2>
              <button
                type="button"
                onClick={() => setSlip(null)}
                className="tombol tombol-halus tombol-kecil min-h-11"
              >
                Tutup
              </button>
            </div>
            <div className="slip-gaji-cetak mt-3 space-y-3 text-sm">
              <div className="text-center">
                <p className="font-semibold">Slip gaji karyawan</p>
                <p className="bantuan">
                  Periode {tanggalTampil(awalBulan(bulan))} s/d {tanggalTampil(akhirBulan(bulan))}
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                <dt className="bantuan">Nama</dt>
                <dd>{slip.nama}</dd>
                <dt className="bantuan">Jenis</dt>
                <dd>{labelJenis(slip.jenis)}</dd>
                <dt className="bantuan">Divisi</dt>
                <dd>{slip.divisi || '-'}</dd>
                {slip.jenis === 'bulanan' && (
                  <>
                    <dt className="bantuan">Hari kerja</dt>
                    <dd>
                      {slip.hariKerja} dari {slip.hariKerjaTerjadwal ?? 0} hari
                    </dd>
                    <dt className="bantuan">Hadir</dt>
                    <dd>{slip.hadir} hari</dd>
                  </>
                )}
              </dl>
              {slip.jenis === 'bulanan' && !slip.absensiLengkap && (
                <p className="bantuan">
                  Absensi bulan ini belum lengkap. Gaji bulanan baru bisa dihitung setelah jumlah hari kerja absensi
                  sama dengan hari kerja terjadwal.
                </p>
              )}
              <div>
                <p className="font-semibold">Penghasilan</p>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  {slipGajiDihitung && slip.gajiPokok !== null && (
                    <BarisSlip label="Gaji pokok" nilai={slip.gajiPokok} />
                  )}
                  {!slipGajiDihitung && slip.gajiTercatat > 0 && (
                    <BarisSlip label="Gaji tercatat" nilai={slip.gajiTercatat} />
                  )}
                  {slip.lembur > 0 && <BarisSlip label={`Lembur (${slip.jamLembur} jam)`} nilai={slip.lembur} />}
                  {slip.bonus > 0 && <BarisSlip label="Bonus" nilai={slip.bonus} />}
                  {slip.thr > 0 && <BarisSlip label="THR" nilai={slip.thr} />}
                  {slip.rewardMasaKerja > 0 && (
                    <BarisSlip label="Reward masa kerja" nilai={slip.rewardMasaKerja} />
                  )}
                  {slip.tunjanganDivisi > 0 && (
                    <BarisSlip label="Tunjangan divisi" nilai={slip.tunjanganDivisi} />
                  )}
                  {slip.rewardKinerja > 0 && <BarisSlip label="Reward kinerja" nilai={slip.rewardKinerja} />}
                  {!slipAdaPenghasilan && (
                    <p className="bantuan col-span-2">Belum ada penghasilan tercatat pada bulan ini.</p>
                  )}
                </dl>
              </div>
              <div>
                <p className="font-semibold">Potongan</p>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                  {slip.potonganAbsensi > 0 && (
                    <BarisSlip label="Potongan absensi" nilai={slip.potonganAbsensi} />
                  )}
                  {slip.rincianPotongan.map((item, index) => (
                    <BarisSlip
                      key={`${item.tanggal}-${index}`}
                      label={`Potongan ${tanggalTampil(item.tanggal)}`}
                      nilai={item.nilai}
                    />
                  ))}
                  {slip.potonganAbsensi === 0 && slip.rincianPotongan.length === 0 && (
                    <p className="bantuan col-span-2">Tidak ada potongan.</p>
                  )}
                </dl>
                {(slip.potonganAbsensi > 0 || slip.potongan > 0) && (
                  <p className="mt-1 flex justify-between gap-3 border-t border-[var(--garis)] pt-1">
                    <span>Total potongan</span>
                    <span className="angka">Rp.{angka(bulatUang(slip.potonganAbsensi + slip.potongan))}</span>
                  </p>
                )}
              </div>
              <p className="flex justify-between gap-3 border-t border-[var(--garis)] pt-2 text-base font-semibold">
                <span>Gaji diterima</span>
                <span className="angka">
                  {slip.totalDiterima === null
                    ? slip.jenis === 'bulanan'
                      ? 'Belum bisa dihitung'
                      : 'Belum ada catatan'
                    : `Rp.${angka(slip.totalDiterima)}`}
                </span>
              </p>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="tombol tombol-utama min-h-11"
                disabled={slip.totalDiterima === null}
              >
                <Printer size={14} /> Cetak
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
