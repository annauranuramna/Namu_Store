import { useCallback, useEffect, useMemo, useState } from 'react'
import { CircleAlert, Download, Loader2, Receipt } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { angka, pesanGalat, tanggalTampil } from '../lib/format'
import { bulatUang } from '../lib/hpp'
import {
  hitungGajiDibayar,
  ringkasanAbsensiGaji,
  ringkasanLemburGaji,
  type Karyawan,
  type BiayaOperasional,
} from '../lib/biaya-operasional'

type BarisGaji = {
  nama: string
  jenis: Karyawan['jenis']
  divisi: string | null
  gajiPokok: number | null
  hariKerjaTerjadwal: number | null
  hariKerja: number
  hariTanpaUpah: number
  hariSetengah: number
  hadir: number
  izinDibayar: number
  lemburNominal: number
  gajiDibayar: number | null
  tercatat: number
  rewardMasaKerja: number
  tunjanganDivisi: number
  rewardKinerja: number
  potongan: number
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

function kunciNama(nama: string) {
  return nama.trim().toLocaleLowerCase('id-ID')
}

function bulanIni() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function RekapGaji() {
  const [bulan, setBulan] = useState(bulanIni)
  const [karyawan, setKaryawan] = useState<Karyawan[]>([])
  const [absensi, setAbsensi] = useState<{ nama: string; tanggal: string; status: string; jam_lembur: number; nominal_lembur: number; setengah_hari: boolean | null }[]>([])
  const [biaya, setBiaya] = useState<BiayaOperasional[]>([])
  const [memuat, setMemuat] = useState(true)
  const [pesan, setPesan] = useState<string | null>(null)

  const muat = useCallback(async (b: string) => {
    setMemuat(true)
    setPesan(null)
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
    return karyawan.map((p) => {
      const abs = ringkasanAbsensiGaji(barisAbsensi, p.nama, mulai, selesai)
      const lembur = ringkasanLemburGaji(barisAbsensi, p.nama, mulai, selesai)
      let gajiDibayar: number | null = null
      if (p.jenis === 'bulanan' && p.gaji_bulanan !== null && p.hari_kerja_terjadwal !== null && abs) {
        if (abs.hariKerja === p.hari_kerja_terjadwal) {
          const g = hitungGajiDibayar(p.gaji_bulanan, p.hari_kerja_terjadwal, abs.hariTanpaUpah, abs.hariSetengah)
          if (g !== null) {
            gajiDibayar = bulatUang(g + (lembur?.nominal ?? 0))
          }
        }
      }
      // recorded biaya operasional for this employee in month
      const namaK = kunciNama(p.nama)
      const jenisGaji =
        p.jenis === 'borongan' ? 'gaji_borongan' : p.jenis === 'harian' ? 'gaji_harian' : p.jenis === 'campuran' ? null : null
      let tercatat = 0
      let rewardMasaKerja = 0
      let tunjanganDivisi = 0
      let rewardKinerja = 0
      let potongan = 0
      for (const b of biaya) {
        if (kunciNama(b.keterangan) !== namaK) continue
        if (b.jenis === 'gaji_karyawan' || (jenisGaji !== null && b.jenis === jenisGaji) || b.jenis === 'bonus_karyawan' || b.jenis === 'thr_karyawan' || b.jenis === 'reward_masa_kerja' || b.jenis === 'tunjangan_divisi' || b.jenis === 'reward_kinerja') {
          tercatat = bulatUang(tercatat + b.nilai)
        }
        if (b.jenis === 'reward_masa_kerja') rewardMasaKerja = bulatUang(rewardMasaKerja + b.nilai)
        if (b.jenis === 'tunjangan_divisi') tunjanganDivisi = bulatUang(tunjanganDivisi + b.nilai)
        if (b.jenis === 'reward_kinerja') rewardKinerja = bulatUang(rewardKinerja + b.nilai)
        if (b.jenis === 'potongan_karyawan') potongan = bulatUang(potongan + b.nilai)
      }
      // gaji karyawan recorded by name match for bulanan too (biaya_operasional gaji_karyawan)
      if (p.jenis === 'bulanan') {
        for (const b of biaya) {
          if (b.jenis !== 'gaji_karyawan') continue
          if (kunciNama(b.keterangan) !== namaK) continue
          // count once (already included above via same condition? gaji_karyawan included) ok
        }
      }
      return {
        nama: p.nama,
        jenis: p.jenis,
        divisi: p.divisi,
        gajiPokok: p.jenis === 'bulanan' ? p.gaji_bulanan : p.gaji_harian,
        hariKerjaTerjadwal: p.hari_kerja_terjadwal,
        hariKerja: abs?.hariKerja ?? 0,
        hariTanpaUpah: abs?.hariTanpaUpah ?? 0,
        hariSetengah: abs?.hariSetengah ?? 0,
        hadir: abs?.hadir ?? 0,
        izinDibayar: abs?.izinDibayar ?? 0,
        lemburNominal: lembur?.nominal ?? 0,
        gajiDibayar,
        tercatat,
        rewardMasaKerja,
        tunjanganDivisi,
        rewardKinerja,
        potongan,
      }
    })
  }, [karyawan, absensi, biaya, bulan])

  const totalTercatat = bulatUang(baris.reduce((a, r) => a + r.tercatat, 0))
  const totalGajiDibayar = bulatUang(baris.reduce((a, r) => a + (r.gajiDibayar ?? 0), 0))

  function eksporCsv() {
    const kepala = ['Nama', 'Jenis', 'Divisi', 'Gaji pokok', 'Hari kerja terjadwal', 'Hari kerja', 'Tanpa upah', 'Setengah hari', 'Hadir', 'Izin dibayar', 'Lembur (Rp)', 'Gaji dibayar (Rp)', 'Reward masa kerja (Rp)', 'Tunjangan divisi (Rp)', 'Reward kinerja (Rp)', 'Potongan (Rp)', 'Tercatat (Rp)']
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
        r.lemburNominal,
        r.gajiDibayar ?? '',
        r.rewardMasaKerja,
        r.tunjanganDivisi,
        r.rewardKinerja,
        r.potongan,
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

  const labelJenis = (j: Karyawan['jenis']) =>
    j === 'bulanan' ? 'Bulanan' : j === 'borongan' ? 'Borongan' : j === 'harian' ? 'Harian' : 'Campuran'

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
                    <th className="text-right">Tercatat</th>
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
                        {r.jenis === 'bulanan' ? `Rp.${angka(r.lemburNominal)}` : '—'}
                      </td>
                      <td className="angka text-right">
                        {r.jenis === 'bulanan' && r.gajiDibayar !== null ? `Rp.${angka(r.gajiDibayar)}` : '—'}
                      </td>
                      <td className="angka text-right">Rp.{angka(r.rewardMasaKerja)}</td>
                      <td className="angka text-right">Rp.{angka(r.tunjanganDivisi)}</td>
                      <td className="angka text-right">Rp.{angka(r.rewardKinerja)}</td>
                      <td className="angka text-right">Rp.{angka(r.potongan)}</td>
                      <td className="angka text-right">Rp.{angka(r.tercatat)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold" colSpan={3}>
                      Total {baris.length} karyawan
                    </td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td className="angka text-right font-semibold">Rp.{angka(totalGajiDibayar)}</td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td className="angka text-right font-semibold">Rp.{angka(totalTercatat)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="bantuan">
              Periode {tanggalTampil(awalBulan(bulan))} s/d {tanggalTampil(akhirBulan(bulan))}. Gaji dibayar hanya
              tampil bila absensi bulanan lengkap (jumlah hari kerja cocok). Kolom Tercatat menjumlahkan catatan
              biaya operasional pada bulan ini.
            </p>
          </>
        )}
      </section>
    </div>
  )
}
