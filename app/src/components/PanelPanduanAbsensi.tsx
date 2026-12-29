import { useMemo, useState } from 'react'
import type { SkenarioDemo } from './PanduanAnimasi'

const CONTOH_KARYAWAN = [
  { id: 'joko', nama: 'Joko Widodo', jenis: 'Harian' },
  { id: 'budi', nama: 'Budi Santoso', jenis: 'Harian' },
  { id: 'mega', nama: 'Mega Puspita', jenis: 'Campuran' },
] as const

type Barang = { nama: string; harga: string }
type Jenis = 'bulanan' | 'harian' | 'borongan' | 'campuran'

const GAJI_HARIAN_CONTOH = '10000'

const LABEL_JENIS: Record<Jenis, string> = {
  bulanan: 'Bulanan',
  harian: 'Harian',
  borongan: 'Borongan',
  campuran: 'Campuran',
}

function rupiah(nilai: string) {
  const n = Number(String(nilai).replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(n) || nilai.trim() === '') return 'Rp.0'
  return `Rp.${n.toLocaleString('id-ID')}`
}

export default function PanelPanduanAbsensi({ skenario }: { skenario: SkenarioDemo }) {
  const [cari, setCari] = useState('')
  const [dipilih, setDipilih] = useState<string | null>(null)
  const [jenis, setJenis] = useState<Jenis>('harian')
  const [supir, setSupir] = useState(false)
  const [gajiSupir, setGajiSupir] = useState('')
  const [uangMakan, setUangMakan] = useState('')
  const [tersimpanKaryawan, setTersimpanKaryawan] = useState(false)
  const [namaBarang, setNamaBarang] = useState('')
  const [hargaBarang, setHargaBarang] = useState('')
  const [barang, setBarang] = useState<Barang[]>(() =>
    skenario === 'campuran-borongan'
      ? [
          { nama: 'Jahit label', harga: '5000' },
          { nama: 'Obras', harga: '4000' },
        ]
      : [],
  )
  const [barangDipilih, setBarangDipilih] = useState('')
  const [jumlah, setJumlah] = useState('')
  const [boronganHari, setBoronganHari] = useState(false)
  const [supirHarian, setSupirHarian] = useState(false)
  const [tersimpanAbsensi, setTersimpanAbsensi] = useState(false)

  const daftar = useMemo(() => {
    const kunci = cari.trim().toLocaleLowerCase('id-ID')
    if (!kunci) return CONTOH_KARYAWAN
    return CONTOH_KARYAWAN.filter((k) => k.nama.toLocaleLowerCase('id-ID').includes(kunci))
  }, [cari])

  const pegawai = CONTOH_KARYAWAN.find((k) => k.id === dipilih) ?? null
  const hargaTerpilih = barang.find((b) => b.nama === barangDipilih)?.harga ?? '0'
  const upah = (Number(jumlah) || 0) * (Number(hargaTerpilih) || 0)
  const gajiSupirAngka = Number(gajiSupir.replace(/\./g, '')) || 0
  const gajiSupirDipakai = gajiSupirAngka > 0 ? gajiSupirAngka : Number(GAJI_HARIAN_CONTOH)
  const upahSupirHari = gajiSupirDipakai + (Number(uangMakan.replace(/\./g, '')) || 0)

  function pilihKaryawan(id: string) {
    const k = CONTOH_KARYAWAN.find((item) => item.id === id)
    if (!k) return
    setDipilih(id)
    setJenis(k.jenis.toLocaleLowerCase('id-ID') as Jenis)
    setSupir(false)
    setGajiSupir('')
    setUangMakan('')
    setTersimpanKaryawan(false)
    setBarangDipilih('')
    setJumlah('')
    setBoronganHari(false)
    setSupirHarian(false)
    setTersimpanAbsensi(false)
  }

  function tambahBarang() {
    const nama = namaBarang.trim()
    if (!nama) return
    setBarang((lama) => [...lama, { nama, harga: hargaBarang.trim() || '0' }])
    setNamaBarang('')
    setHargaBarang('')
  }

  const pilihanJenis = (
    <select
      className="isian"
      data-panduan="jenis"
      value={jenis}
      onChange={(e) => setJenis(e.target.value as Jenis)}
    >
      {(Object.keys(LABEL_JENIS) as Jenis[]).map((j) => (
        <option key={j} value={j}>
          {LABEL_JENIS[j]}
        </option>
      ))}
    </select>
  )

  const pilihanBarang = (
    <select
      className="isian isian-ringkas"
      data-panduan="barang"
      value={barangDipilih}
      onChange={(e) => setBarangDipilih(e.target.value)}
    >
      <option value="">Tanpa barang dikerjakan</option>
      {barang.map((b) => (
        <option key={b.nama} value={b.nama}>
          {b.nama} ({rupiah(b.harga)})
        </option>
      ))}
    </select>
  )

  const simpanAbsensi = (
    <>
      <button
        type="button"
        className="tombol tombol-utama min-h-10 self-start"
        data-panduan="simpan-absensi"
        onClick={() => setTersimpanAbsensi(true)}
      >
        Simpan
      </button>
      {tersimpanAbsensi && (
        <p className="bantuan font-semibold">Tersimpan (simulasi). Data tidak benar-benar disimpan.</p>
      )}
    </>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="kaca-dalam flex flex-col gap-2 p-3 sm:p-4">
        <p className="text-sm font-semibold">1. Pilih karyawan</p>
        <label className="ruas min-w-0">
          <span className="label">Cari karyawan</span>
          <input
            type="text"
            className="isian"
            data-panduan="cari-karyawan"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Ketik nama karyawan"
          />
        </label>
        {daftar.length === 0 ? (
          <p className="bantuan">Tidak ada karyawan yang cocok.</p>
        ) : (
          <div className="flex flex-col">
            {daftar.map((k) => (
              <button
                key={k.id}
                type="button"
                data-panduan={`pilih-${k.id}`}
                aria-pressed={dipilih === k.id}
                onClick={() => pilihKaryawan(k.id)}
                className="flex min-h-11 items-center justify-between gap-2 border-b border-[var(--garis)] px-1 py-2 text-left text-sm last:border-b-0"
              >
                <span className={dipilih === k.id ? 'font-semibold' : ''}>{k.nama}</span>
                <span className="chip">{k.jenis}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {(skenario === 'harian-supir' || skenario === 'harian-supir-naik') && pegawai && (
        <>
          <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
            <p className="text-sm font-semibold">2. Ubah karyawan: {pegawai.nama}</p>
            <p className="bantuan">
              Contoh gaji harian produksi: Rp10.000 per hari.{' '}
              {skenario === 'harian-supir'
                ? 'Tipe 1: saat menjadi supir, gajinya tetap Rp10.000 ditambah uang makan.'
                : 'Tipe 2: saat menjadi supir, gajinya naik menjadi 2 kali lipat, yaitu Rp20.000, ditambah uang makan.'}
            </p>
            <label className="ruas min-w-0">
              <span className="label">Jenis</span>
              {pilihanJenis}
            </label>
            <label className="ruas min-w-0">
              <span className="label">Gaji harian (Rp)</span>
              <input type="text" className="isian" value="10.000" readOnly />
            </label>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="cek-bahan"
                data-panduan="supir"
                checked={supir}
                onChange={(e) => setSupir(e.target.checked)}
              />
              Supir / kernet
            </label>
            {supir && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="ruas min-w-0">
                  <span className="label">Gaji supir/kernet per hari (opsional)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="isian"
                    data-panduan="gaji-supir"
                    value={gajiSupir}
                    onChange={(e) => setGajiSupir(e.target.value)}
                  />
                  <span className="bantuan">
                    Kosongkan bila gaji supir sama dengan gaji harian Rp10.000. Isi bila lebih besar, misalnya
                    Rp20.000 (2 kali gaji harian).
                  </span>
                </label>
                <label className="ruas min-w-0">
                  <span className="label">Uang makan (Rp)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="isian"
                    data-panduan="uang-makan"
                    value={uangMakan}
                    onChange={(e) => setUangMakan(e.target.value)}
                  />
                  <span className="bantuan">Diberikan hanya pada hari dia bertugas sebagai supir/kernet.</span>
                </label>
              </div>
            )}
            <button
              type="button"
              className="tombol tombol-utama min-h-10 self-start"
              data-panduan="simpan-karyawan"
              onClick={() => setTersimpanKaryawan(true)}
            >
              Simpan
            </button>
            {tersimpanKaryawan && (
              <p className="bantuan">
                Data karyawan tersimpan (simulasi): {pegawai.nama} bertanda Supir/kernet.{' '}
                {gajiSupirAngka > 0
                  ? `Gaji supir ${rupiah(gajiSupir)} per hari, uang makan ${rupiah(uangMakan)}.`
                  : `Gaji supir sama dengan gaji harian Rp10.000, uang makan ${rupiah(uangMakan)}.`}
              </p>
            )}
          </div>

          {tersimpanKaryawan && (
            <div className="kaca-dalam flex flex-col gap-2 p-3 sm:p-4">
              <p className="text-sm font-semibold">3. Absensi harian hari ini: {pegawai.nama}</p>
              <label className="flex min-h-9 items-center gap-2 text-sm">
                <input type="checkbox" className="cek-bahan" defaultChecked disabled />
                Masuk
              </label>
              <label className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="cek-bahan"
                  data-panduan="supir-harian"
                  checked={supirHarian}
                  onChange={(e) => setSupirHarian(e.target.checked)}
                />
                Supir/kernet · uang makan {rupiah(uangMakan)}
              </label>
              <p className="bantuan">
                {supirHarian
                  ? `Hari ini memakai ${gajiSupirAngka > 0 ? `gaji supir ${rupiah(gajiSupir)}` : 'gaji harian Rp10.000'} ditambah uang makan ${rupiah(uangMakan)} = ${rupiah(String(upahSupirHari))}.`
                  : 'Belum dicentang: hari ini dihitung gaji harian produksi Rp10.000.'}
              </p>
              {simpanAbsensi}
            </div>
          )}
        </>
      )}

      {skenario === 'harian-borongan' && pegawai && (
        <>
          <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
            <p className="text-sm font-semibold">2. Ubah karyawan: {pegawai.nama}</p>
            <label className="ruas min-w-0">
              <span className="label">Jenis</span>
              {pilihanJenis}
            </label>
            {jenis === 'harian' ? (
              <label className="ruas min-w-0">
                <span className="label">Gaji harian (Rp)</span>
                <input type="text" className="isian" value="10.000" readOnly />
              </label>
            ) : (
              <p className="bantuan">
                Karyawan {LABEL_JENIS[jenis]} dibayar per barang. Gaji harian tidak dipakai. Isi harga tiap barang di
                Harga per jenis barang di bawah.
              </p>
            )}
            <button
              type="button"
              className="tombol tombol-utama min-h-10 self-start"
              data-panduan="simpan-karyawan"
              onClick={() => setTersimpanKaryawan(true)}
            >
              Simpan
            </button>
            {tersimpanKaryawan && (
              <p className="bantuan">
                Data karyawan tersimpan (simulasi): {pegawai.nama} sekarang berjenis {LABEL_JENIS[jenis]}.
              </p>
            )}
          </div>

          {tersimpanKaryawan && (
            <div className="kaca-dalam flex flex-col gap-3 p-3 sm:p-4">
              <p className="text-sm font-semibold">3. Harga per jenis barang: {pegawai.nama}</p>
              {barang.length === 0 ? (
                <p className="bantuan">Belum ada harga. Tambahkan di bawah.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {barang.map((b) => (
                    <li key={b.nama} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">{b.nama}</span>
                      <span className="angka">{rupiah(b.harga)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <label className="ruas min-w-0 flex-1 basis-40">
                  <span className="label">Nama barang</span>
                  <input
                    type="text"
                    maxLength={200}
                    className="isian"
                    data-panduan="nama-barang"
                    value={namaBarang}
                    onChange={(e) => setNamaBarang(e.target.value)}
                    placeholder="Mis. Jahit label"
                  />
                </label>
                <label className="ruas w-32">
                  <span className="label">Harga (Rp)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="isian"
                    data-panduan="harga-barang"
                    value={hargaBarang}
                    onChange={(e) => setHargaBarang(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="tombol tombol-utama min-h-10"
                  data-panduan="tambah-barang"
                  onClick={tambahBarang}
                >
                  Tambah
                </button>
              </div>
            </div>
          )}

          {tersimpanKaryawan && barang.length > 0 && (
            <div className="kaca-dalam flex flex-col gap-2 p-3 sm:p-4">
              <p className="text-sm font-semibold">
                4. Absensi harian hari ini: {pegawai.nama} ({LABEL_JENIS[jenis]})
              </p>
              <label className="flex min-h-9 items-center gap-2 text-sm">
                <input type="checkbox" className="cek-bahan" defaultChecked disabled />
                Masuk
              </label>
              <label className="ruas min-w-0">
                <span className="absensi-label bantuan">Barang borongan (opsional)</span>
                {pilihanBarang}
              </label>
              <label className="ruas w-36">
                <span className="absensi-label bantuan">Jumlah barang</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  className="isian isian-ringkas"
                  data-panduan="jumlah"
                  value={jumlah}
                  onChange={(e) => setJumlah(e.target.value)}
                  placeholder="0"
                />
              </label>
              <p className="bantuan">
                {barangDipilih
                  ? `Upah borongan = ${jumlah || '0'} × ${rupiah(hargaTerpilih)} = ${rupiah(String(upah))}.`
                  : 'Pilih barang dulu, lalu isi jumlah barang yang dikerjakan.'}
              </p>
              {simpanAbsensi}
            </div>
          )}
        </>
      )}

      {skenario === 'campuran-borongan' && pegawai && (
        <>
          <div className="kaca-dalam flex flex-col gap-2 p-3 sm:p-4">
            <p className="text-sm font-semibold">2. Data karyawan: {pegawai.nama}</p>
            <p className="bantuan">
              Jenis Campuran: bisa harian atau borongan di tiap hari. Karyawan campuran tidak bisa ditandai supir/kernet.
            </p>
            <p className="text-sm font-semibold">Harga per jenis barang</p>
            <ul className="flex flex-col gap-1.5">
              {barang.map((b) => (
                <li key={b.nama} className="flex items-center justify-between gap-2 text-sm">
                  <span>{b.nama}</span>
                  <span className="angka">{rupiah(b.harga)}</span>
                </li>
              ))}
            </ul>
            <p className="bantuan">
              Tambah nama barang lewat Ubah karyawan, bagian Harga per jenis barang: isi Nama barang dan Harga (Rp), lalu
              tekan Tambah.
            </p>
          </div>

          <div className="kaca-dalam flex flex-col gap-2 p-3 sm:p-4">
            <p className="text-sm font-semibold">3. Absensi harian hari ini: {pegawai.nama} (Campuran)</p>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" className="cek-bahan" data-panduan="masuk" defaultChecked />
              Masuk
            </label>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="cek-bahan"
                data-panduan="borongan"
                checked={boronganHari}
                onChange={(e) => setBoronganHari(e.target.checked)}
              />
              Borongan · hari ini borongan
            </label>
            {boronganHari ? (
              <>
                <label className="ruas min-w-0">
                  <span className="absensi-label bantuan">Barang borongan (opsional)</span>
                  {pilihanBarang}
                </label>
                <label className="ruas w-36">
                  <span className="absensi-label bantuan">Jumlah barang</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="isian isian-ringkas"
                    data-panduan="jumlah"
                    value={jumlah}
                    onChange={(e) => setJumlah(e.target.value)}
                    placeholder="0"
                  />
                </label>
                <p className="bantuan">
                  {barangDipilih
                    ? `Hari ini dihitung borongan: ${jumlah || '0'} × ${rupiah(hargaTerpilih)} = ${rupiah(String(upah))}.`
                    : 'Pilih barang, lalu isi jumlah barang. Hari yang tidak dicentang dihitung gaji harian.'}
                </p>
              </>
            ) : (
              <p className="bantuan">
                Belum dicentang: hari ini dihitung dengan gaji harian. Centang Borongan bila hari ini dia bekerja
                borongan.
              </p>
            )}
            {simpanAbsensi}
          </div>
        </>
      )}
    </div>
  )
}
