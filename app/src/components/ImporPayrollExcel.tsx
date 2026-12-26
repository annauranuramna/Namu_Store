import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, FileSpreadsheet, Loader2, Upload } from 'lucide-react'
import RupiahInput from './RupiahInput'
import { supabase } from '../lib/supabase'
import { bacaSemua } from '../lib/baca-semua'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { izinMaster, type Peran } from '../lib/izin'
import { labelJenisPotongan, type Karyawan } from '../lib/biaya-operasional'
import {
  bacaDataPayrollExcel,
  bacaWorkbookXlsx,
  rencanaImporPayroll,
  tanggalIsoValid,
  type DataPayrollExcel,
  type RencanaImporPayroll,
} from '../lib/impor-payroll-excel'

type Props = {
  peran: Peran
  karyawanLama: Karyawan[]
  onTutup: () => void
  onSelesai: (hasil: { mulai: string; selesai: string; ringkasan: string }) => void
}

function polaPeriodeSekarang() {
  const d = new Date()
  const mulai = new Date(Date.UTC(d.getFullYear(), d.getMonth() - 1, 24))
  const selesai = new Date(Date.UTC(d.getFullYear(), d.getMonth(), 23))
  return {
    mulai: mulai.toISOString().slice(0, 10),
    selesai: selesai.toISOString().slice(0, 10),
  }
}

function namaBulan(isoBulan: string) {
  if (!/^\d{4}-\d{2}$/.test(isoBulan)) return '-'
  const [y, m] = isoBulan.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatPersen(n: number) {
  return `${angka(n)}%`
}

export default function ImporPayrollExcel({ peran, karyawanLama, onTutup, onSelesai }: Props) {
  const [namaBerkas, setNamaBerkas] = useState<string | null>(null)
  const [dataExcel, setDataExcel] = useState<DataPayrollExcel | null>(null)
  const [memuatBerkas, setMemuatBerkas] = useState(false)
  const [mulai, setMulai] = useState('')
  const [selesai, setSelesai] = useState('')
  const [poolInput, setPoolInput] = useState('')
  const [galat, setGalat] = useState<string | null>(null)
  const [menyimpan, setMenyimpan] = useState(false)
  const [progres, setProgres] = useState<string | null>(null)
  const [lamaDihapus, setLamaDihapus] = useState<{ absensi: number; potongan: number; reward: number } | null>(null)
  const [memuatLama, setMemuatLama] = useState(false)
  const [gantiSemua, setGantiSemua] = useState(false)
  const inputBerkas = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !menyimpan) onTutup()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menyimpan, onTutup])

  const rencana = useMemo<RencanaImporPayroll | null>(() => {
    if (!dataExcel) return null
    const teksPool = poolInput.trim().replace(',', '.')
    const angkaPool = teksPool !== '' ? Number(teksPool) : null
    const pool =
      angkaPool !== null && Number.isFinite(angkaPool) && angkaPool > 0 ? angkaPool : null
    return rencanaImporPayroll(dataExcel, {
      periodeMulai: mulai,
      periodeSelesai: selesai,
      pool,
      karyawanLama,
    })
  }, [dataExcel, mulai, selesai, poolInput, karyawanLama])

  useEffect(() => {
    if (!rencana || !rencana.valid || rencana.karyawan.length === 0) {
      setLamaDihapus(null)
      setMemuatLama(false)
      return
    }
    let aktif = true
    setMemuatLama(true)
    setLamaDihapus(null)
    void (async () => {
      try {
        const akun = await supabase.auth.getUser()
        const uid = akun.data.user?.id
        if (!uid || !aktif) return
        const namaDasar = gantiSemua
          ? [...rencana.karyawan.map((k) => k.nama), ...karyawanLama.map((k) => k.nama)]
          : rencana.karyawan.map((k) => k.nama)
        const namaSet = new Set(namaDasar.map((n) => n.trim().toLowerCase()))
        const absRes = await bacaSemua((dari, sampai) =>
          supabase
            .from('absensi_karyawan')
            .select('nama')
            .eq('pemilik', uid)
            .gte('tanggal', rencana.periodeMulai)
            .lte('tanggal', rencana.periodeSelesai)
            .order('id', { ascending: true })
            .range(dari, sampai),
        )
        if (!aktif) return
        if (absRes.error) throw absRes.error
        const nAbs = (absRes.data ?? []).filter((r) =>
          namaSet.has(String(r.nama ?? '').trim().toLowerCase()),
        ).length

        const biayaRes = await bacaSemua((dari, sampai) =>
          supabase
            .from('biaya_operasional')
            .select('jenis,keterangan')
            .eq('pemilik', uid)
            .gte('tanggal', rencana.periodeMulai)
            .lte('tanggal', rencana.periodeSelesai)
            .order('id', { ascending: true })
            .range(dari, sampai),
        )
        if (!aktif) return
        if (biayaRes.error) throw biayaRes.error
        let nPot = 0
        let nRew = 0
        for (const r of biayaRes.data ?? []) {
          if (!namaSet.has(String(r.keterangan ?? '').trim().toLowerCase())) continue
          if (r.jenis === 'potongan_karyawan') nPot++
          else if (r.jenis === 'reward_kinerja') nRew++
        }
        if (aktif) setLamaDihapus({ absensi: nAbs, potongan: nPot, reward: nRew })
      } catch {
        if (aktif) setLamaDihapus(null)
      } finally {
        if (aktif) setMemuatLama(false)
      }
    })()
    return () => {
      aktif = false
    }
  }, [mulai, selesai, dataExcel, karyawanLama, gantiSemua])

  async function pilihBerkas(e: ChangeEvent<HTMLInputElement>) {
    const berkas = e.target.files?.[0]
    e.target.value = ''
    if (!berkas) return
    setGalat(null)
    setNamaBerkas(null)
    setDataExcel(null)
    setProgres(null)
    const nama = berkas.name.toLowerCase()
    if (!nama.endsWith('.xlsx') && !nama.endsWith('.xlsm')) {
      setGalat('Format berkas harus .xlsx atau .xlsm. Untuk file .xls lama, simpan ulang sebagai .xlsx di Excel.')
      return
    }
    if (berkas.size > 20 * 1024 * 1024) {
      setGalat('Ukuran berkas maksimal 20 MB.')
      return
    }
    setMemuatBerkas(true)
    try {
      const buku = await bacaWorkbookXlsx(new Uint8Array(await berkas.arrayBuffer()))
      const data = bacaDataPayrollExcel(buku)
      const pola = polaPeriodeSekarang()
      setDataExcel(data)
      setNamaBerkas(berkas.name)
      setMulai(data.periodeExcel.mulai ?? pola.mulai)
      setSelesai(data.periodeExcel.selesai ?? pola.selesai)
      setPoolInput(data.poolTerdeteksi !== null ? String(data.poolTerdeteksi) : '')
    } catch (error) {
      setGalat(error instanceof Error ? error.message : 'Berkas Excel gagal dibaca.')
    } finally {
      setMemuatBerkas(false)
    }
  }

  async function jalankanImpor() {
    if (!rencana || !rencana.valid || menyimpan || !izinMaster(peran)) return
    setGalat(null)
    setMenyimpan(true)
    try {
      setProgres('Memeriksa akun...')
      const akun = await supabase.auth.getUser()
      if (akun.error || !akun.data.user?.id) throw new Error('Akun aktif tidak ditemukan.')
      const petaLama = new Map(karyawanLama.map((k) => [k.nama.trim().toLowerCase(), k]))
      let baru = 0
      let diperbarui = 0
      for (let i = 0; i < rencana.karyawan.length; i++) {
        const k = rencana.karyawan[i]
        setProgres(`Menyimpan karyawan ${i + 1} dari ${rencana.karyawan.length}: ${k.nama}...`)
        const lama = petaLama.get(k.nama.trim().toLowerCase())
        const h = await supabase.rpc('simpan_karyawan_dengan_tarif_lembur', {
          p_id: lama?.id ?? null,
          p_nama: k.nama,
          p_jenis: 'bulanan',
          p_gaji_bulanan: k.gajiBulanan,
          p_hari_kerja_terjadwal: k.hariKerjaTerjadwal,
          p_divisi: k.divisi,
          p_tanggal_masuk: k.tanggalMasuk,
          p_persen_reward_mk: k.persenRewardMk,
          p_persen_tunjangan_divisi: k.persenTunjanganDivisi,
          p_persen_gaji_tk: k.persenGajiTk,
          p_is_supir: lama ? lama.is_supir : false,
          p_gaji_harian: lama ? lama.gaji_harian : null,
          p_uang_makan: lama ? lama.uang_makan : null,
          p_upah_supir: lama ? lama.upah_supir : null,
          p_jam_masuk: lama ? lama.jam_masuk : null,
          p_tarif_lembur_per_jam: lama ? lama.tarif_lembur_per_jam : null,
          p_nik: lama ? lama.nik : null,
          p_no_rekening: lama ? lama.no_rekening : null,
          p_nama_bank: lama ? lama.nama_bank : null,
          p_atas_nama_rekening: lama ? lama.atas_nama_rekening : null,
          p_foto_ktp: lama ? lama.foto_ktp : null,
          p_npwp: lama ? lama.npwp : null,
          p_bpjs: lama ? lama.bpjs : null,
        })
        if (h.error) throw new Error(`Karyawan ${k.nama} gagal disimpan: ${pesanGalat(h.error, 'tulis')}`)
        if (lama) diperbarui++
        else baru++
      }

      let poolDisimpan = false
      if (rencana.pool !== null) {
        setProgres('Menyimpan dana bonus bulanan...')
        const h = await supabase.rpc('simpan_pool_gaji', {
          p_bulan: rencana.poolBulan,
          p_nilai: rencana.pool,
        })
        if (h.error) throw new Error(`Dana bonus gagal disimpan: ${pesanGalat(h.error, 'tulis')}`)
        poolDisimpan = true
      }

      setProgres('Menyimpan cadangan data lama...')
      const akunCadangan = await supabase.auth.getUser()
      const uidCadangan = akunCadangan.data.user?.id
      let cadangan: { mulai: string; selesai: string; nama: string[]; absensi: unknown[]; biaya: unknown[] } | null =
        null
      if (uidCadangan) {
        const namaCadangan = [
          ...new Set(
            (gantiSemua
              ? [...rencana.karyawan.map((k) => k.nama), ...karyawanLama.map((k) => k.nama)]
              : rencana.karyawan.map((k) => k.nama)
            ).map((n) => n.trim()),
          ),
        ]
        const namaSetCadangan = new Set(namaCadangan.map((n) => n.trim().toLowerCase()))
        const absCad = await bacaSemua((dari, sampai) =>
          supabase
            .from('absensi_karyawan')
            .select('*')
            .eq('pemilik', uidCadangan)
            .gte('tanggal', rencana.periodeMulai)
            .lte('tanggal', rencana.periodeSelesai)
            .order('id', { ascending: true })
            .range(dari, sampai),
        )
        const biayaCad = await bacaSemua((dari, sampai) =>
          supabase
            .from('biaya_operasional')
            .select('*')
            .eq('pemilik', uidCadangan)
            .gte('tanggal', rencana.periodeMulai)
            .lte('tanggal', rencana.periodeSelesai)
            .order('id', { ascending: true })
            .range(dari, sampai),
        )
        const absRows = (absCad.data ?? []).filter((r) =>
          namaSetCadangan.has(String((r as Record<string, unknown>).nama ?? '').trim().toLowerCase()),
        )
        const biayaRows = (biayaCad.data ?? []).filter((r) => {
          const rec = r as Record<string, unknown>
          const jenis = String(rec.jenis ?? '')
          if (jenis !== 'potongan_karyawan' && jenis !== 'reward_kinerja') return false
          return namaSetCadangan.has(String(rec.keterangan ?? '').trim().toLowerCase())
        })
        cadangan = {
          mulai: rencana.periodeMulai,
          selesai: rencana.periodeSelesai,
          nama: namaCadangan,
          absensi: absRows,
          biaya: biayaRows,
        }
      }

      setProgres('Mengganti absensi, potongan, dan reward kinerja periode ini...')
      const hari = rencana.absensi.map((a) => ({
        nama: a.nama,
        tanggal: a.tanggal,
        status: a.status,
        keterangan: a.keterangan,
        setengah_hari: a.setengahHari,
      }))
      const biaya = [
        ...rencana.potongan.map((p) => ({
          nama: p.nama,
          jenis: 'potongan_karyawan',
          nilai: p.nilai,
          jenis_potongan: p.jenis,
        })),
        ...rencana.rewardKinerja.map((r) => ({
          nama: r.nama,
          jenis: 'reward_kinerja',
          nilai: r.nilai,
          jenis_potongan: null,
        })),
      ]
      const hGanti = await supabase.rpc('ganti_data_payroll_excel', {
        p_periode_mulai: rencana.periodeMulai,
        p_periode_selesai: rencana.periodeSelesai,
        p_nama: [
          ...new Set(
            (gantiSemua
              ? [...rencana.karyawan.map((k) => k.nama), ...karyawanLama.map((k) => k.nama)]
              : rencana.karyawan.map((k) => k.nama)
            ).map((n) => n.trim()),
          ),
        ],
        p_hari: hari,
        p_biaya: biaya,
      })
      if (hGanti.error) {
        throw new Error(`Data payroll gagal diganti: ${pesanGalat(hGanti.error, 'tulis')}`)
      }
      const hasilGanti = (hGanti.data ?? {}) as Record<string, unknown>
      const nAbsensiDihapus = Number(hasilGanti.absensi_dihapus ?? 0)
      const nBiayaDihapus = Number(hasilGanti.biaya_dihapus ?? 0)
      if (cadangan) {
        try {
          localStorage.setItem(
            'namu-payroll-cadangan-impor-terakhir',
            JSON.stringify({ ...cadangan, tanggal: new Date().toISOString() }),
          )
        } catch {}
      }

      const bagian = [
        `${baru} karyawan baru`,
        `${diperbarui} karyawan diperbarui`,
        `${rencana.absensi.length} catatan absensi`,
        `${rencana.potongan.length} potongan`,
        `${rencana.rewardKinerja.length} reward kinerja`,
      ]
      if (poolDisimpan && rencana.pool !== null) bagian.push(`pool Rp.${angka(rencana.pool)}`)
      setMenyimpan(false)
      setProgres(null)
      onSelesai({
        mulai: rencana.periodeMulai,
        selesai: rencana.periodeSelesai,
        ringkasan: `Impor Excel selesai: ${bagian.join(', ')}. Data lama periode ini diganti (${nAbsensiDihapus} absensi dan ${nBiayaDihapus} potongan/reward dihapus).`,
      })
    } catch (error) {
      setMenyimpan(false)
      setProgres(null)
      setGalat(
        `${error instanceof Error ? error.message : 'Impor payroll gagal.'} Data payroll lama tidak hilang; perbaiki lalu impor ulang.`,
      )
    }
  }

  const jumlahBaru = rencana?.valid ? rencana.karyawan.filter((k) => !k.adaDiAplikasi).length : 0
  const jumlahDiperbarui = rencana?.valid ? rencana.karyawan.length - jumlahBaru : 0
  const bisaImpor =
    !menyimpan &&
    !memuatBerkas &&
    izinMaster(peran) &&
    rencana !== null &&
    rencana.valid &&
    (rencana.karyawan.length > 0 || rencana.potongan.length > 0 || rencana.rewardKinerja.length > 0 || rencana.pool !== null)

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Impor payroll dari Excel"
      onClick={() => {
        if (!menyimpan) onTutup()
      }}
    >
      <div
        className="kaca kaca-modal flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--garis)] p-4 sm:p-5">
          <div className="flex items-start gap-2.5">
            <span className="ikon-petak" aria-hidden>
              <FileSpreadsheet size={15} />
            </span>
            <div>
              <h2 className="judul-halaman text-lg">Impor payroll dari Excel</h2>
              <p className="bantuan">
                Ambil data karyawan, absensi, pool, potongan, dan reward kinerja dari file .xlsx atau .xlsm klien.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onTutup}
            disabled={menyimpan}
            className="tombol tombol-halus tombol-kecil min-h-11"
          >
            Tutup
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto p-4 sm:p-5">
          {!izinMaster(peran) && (
            <p className="pesan pesan-salah">
              <CircleAlert size={15} className="mt-0.5 shrink-0" />
              Impor payroll hanya bisa dilakukan akun master.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={inputBerkas}
              type="file"
              accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12"
              className="hidden"
              onChange={(e) => void pilihBerkas(e)}
            />
            <button
              type="button"
              className="tombol min-h-11"
              onClick={() => inputBerkas.current?.click()}
              disabled={memuatBerkas || menyimpan}
            >
              {memuatBerkas ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              {namaBerkas ? 'Ganti file Excel' : 'Pilih file Excel'}
            </button>
            {namaBerkas && (
              <span className="bantuan">
                File: <strong>{namaBerkas}</strong>
                {dataExcel ? ` (${dataExcel.karyawan.length} karyawan terbaca)` : ''}
              </span>
            )}
          </div>

          {!dataExcel && !memuatBerkas && (
            <p className="bantuan">
              Pilih file Excel payroll klien. Aplikasi membaca sheet seperti &quot;Pembagian Gaji New&quot;,
              &quot;Absensi Kehadiran&quot;, dan &quot;Slip Gaji&quot;. File .xls lama harus disimpan ulang
              sebagai .xlsx di Excel.
            </p>
          )}

          {galat && (
            <p role="alert" className="pesan pesan-salah">
              <CircleAlert size={15} className="mt-0.5 shrink-0" />
              {galat}
            </p>
          )}

          {dataExcel && (
            <>
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="ruas w-44">
                  <span className="label">Tanggal mulai</span>
                  <input
                    type="date"
                    value={mulai}
                    onChange={(e) => setMulai(e.target.value)}
                    className="isian"
                    disabled={menyimpan}
                  />
                </label>
                <label className="ruas w-44">
                  <span className="label">Tanggal selesai</span>
                  <input
                    type="date"
                    value={selesai}
                    onChange={(e) => setSelesai(e.target.value)}
                    className="isian"
                    disabled={menyimpan}
                  />
                </label>
                <label className="ruas w-full sm:w-64">
                  <span className="label">Dana bonus bulanan (Rp)</span>
                  <RupiahInput
                    nilai={poolInput}
                    onNilai={setPoolInput}
                    disabled={menyimpan}
                  />
                </label>
              </div>
              <p className="bantuan">
                Hari ke-1 pada sheet absensi memakai Tanggal mulai. Hari setelah Tanggal selesai diabaikan.
                Dana bonus disimpan untuk bulan {tanggalIsoValid(selesai) ? namaBulan(selesai.slice(0, 7)) : '-'}.
              </p>

              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={gantiSemua}
                  onChange={(e) => setGantiSemua(e.target.checked)}
                  disabled={menyimpan}
                  className="mt-1"
                />
                <span>
                  Ganti data payroll untuk semua karyawan yang ada di aplikasi, bukan hanya yang ada di file.
                  <br />
                  <span className="bantuan">
                    Jika dicentang, data absensi, potongan, dan reward kinerja periode ini untuk karyawan yang tidak
                    ada di file juga dihapus.
                  </span>
                </span>
              </label>

              {rencana && !rencana.valid && (
                <p role="alert" className="pesan pesan-salah">
                  <CircleAlert size={15} className="mt-0.5 shrink-0" />
                  {rencana.pesan}
                </p>
              )}

              {rencana && rencana.valid && (
                <>
                  <p className="bantuan">
                    Karyawan: {rencana.karyawan.length} ({jumlahBaru} baru, {jumlahDiperbarui} diperbarui).
                    Absensi: {rencana.absensi.length} catatan pada {rencana.tanggalAbsensi.length} tanggal.
                    Potongan: {rencana.potongan.length} catatan. Reward kinerja: {rencana.rewardKinerja.length}{' '}
                    catatan. Dana bonus:{' '}
                    {rencana.pool !== null
                      ? `Rp.${angka(rencana.pool)} bulan ${namaBulan(rencana.poolBulan.slice(0, 7))}`
                      : 'akan dilewati'}
                    .
                  </p>

                  <p className="bantuan">
                    Data lama yang akan diganti: {memuatLama
                      ? 'memuat...'
                      : lamaDihapus
                        ? `${lamaDihapus.absensi} absensi, ${lamaDihapus.potongan} potongan, ${lamaDihapus.reward} reward kinerja.`
                        : 'gagal dimuat'}
                  </p>

                  {rencana.karyawan.length > 0 && (
                    <div className="tabel-gulir">
                      <table className="tabel tabel-nama-lengket">
                        <thead>
                          <tr>
                            <th>Nama</th>
                            <th>Divisi</th>
                            <th>Masuk</th>
                            <th className="text-right">Hari kerja</th>
                            <th className="text-right">Gaji bulanan</th>
                            <th className="text-right">Persen (MK / Tunj / TK)</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rencana.karyawan.map((k) => (
                            <tr key={k.nama}>
                              <td className="font-semibold">{k.nama}</td>
                              <td>{k.divisi ?? '-'}</td>
                              <td>{k.tanggalMasuk ? tanggalTampil(k.tanggalMasuk) : '-'}</td>
                              <td className="angka text-right">{k.hariKerjaTerjadwal}</td>
                              <td className="angka text-right">Rp.{angka(k.gajiBulanan)}</td>
                              <td className="angka text-right">
                                {formatPersen(k.persenRewardMk)} / {formatPersen(k.persenTunjanganDivisi)} /{' '}
                                {formatPersen(k.persenGajiTk)}
                              </td>
                              <td>{k.adaDiAplikasi ? 'Diperbarui' : 'Baru'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {(rencana.potongan.length > 0 || rencana.rewardKinerja.length > 0) && (
                    <div className="rounded-xl border border-[var(--garis)] p-3">
                      <p className="label">Potongan dan reward kinerja</p>
                      <ul className="mt-1 space-y-1 text-sm">
                        {rencana.potongan.map((p, i) => (
                          <li key={`pot-${p.nama}-${p.jenis}-${i}`} className="flex justify-between gap-3">
                            <span>
                              {p.nama}: {labelJenisPotongan(p.jenis)}
                            </span>
                            <span className="angka">Rp.{angka(p.nilai)}</span>
                          </li>
                        ))}
                        {rencana.rewardKinerja.map((r) => (
                          <li key={`rk-${r.nama}`} className="flex justify-between gap-3">
                            <span>{r.nama}: Reward kinerja</span>
                            <span className="angka">Rp.{angka(r.nilai)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {rencana.karyawan.some((k) => !k.adaDiAplikasi) && (
                    <div className="rounded-xl border border-[var(--garis)] p-3">
                      <p className="label">Karyawan baru dari Excel</p>
                      <p className="bantuan">
                        {rencana.karyawan
                          .filter((k) => !k.adaDiAplikasi)
                          .map((k) => k.nama)
                          .join(', ')}
                      </p>
                    </div>
                  )}

                  {rencana.peringatan.length > 0 && (
                    <div className="rounded-xl border border-[var(--garis)] p-3">
                      <p className="label">Perlu diperiksa</p>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                        {rencana.peringatan.map((pesan, i) => (
                          <li key={i}>{pesan}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p className="bantuan">
                    Saat diimpor, data payroll periode ini untuk karyawan yang ada di file diganti: absensi pada
                    periode ini, potongan, dan reward kinerja lama dihapus lalu diisi ulang dari Excel. Karyawan
                    dengan nama sama diperbarui. Dana bonus bulan tersebut diganti dengan nilai di atas. Data karyawan
                    lain dan biaya operasional jenis lain tidak diubah.
                  </p>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--garis)] p-4 sm:px-5">
          {progres && (
            <p role="status" className="bantuan mr-auto">
              {progres}
            </p>
          )}
          <button
            type="button"
            className="tombol min-h-11"
            onClick={onTutup}
            disabled={menyimpan}
          >
            Batal
          </button>
          <button
            type="button"
            className="tombol tombol-utama min-h-11"
            onClick={() => void jalankanImpor()}
            disabled={!bisaImpor}
          >
            {menyimpan ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
            Impor sekarang
          </button>
        </div>
      </div>
    </div>
  )

  const wadah = document.querySelector('.app-shell')
  return wadah ? createPortal(modal, wadah) : modal
}
