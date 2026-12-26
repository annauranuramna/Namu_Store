import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createServer } from 'vite'
import {
  JENIS_BIAYA_OPERASIONAL,
  JENIS_POTONGAN_KARYAWAN,
  hitungGajiDibayar,
  hitungNominalLembur,
  hitungRewardPool,
  labelJenisPotongan,
  lebihDariEnamBulan,
  keteranganBiayaWajib,
  pecahNamaKaryawan,
  rincianBiayaOperasional,
  rincianRataRataBiaya,
  ringkasanAbsensiGaji,
  ringkasanGajiKaryawan,
  ringkasanLemburGaji,
  STATUS_ABSENSI_KARYAWAN,
  totalBiayaOperasional,
  totalPembelianAlatProduksi,
} from '../src/lib/biaya-operasional.ts'
import { cariKaryawanMasuk, karyawanBelumMasuk } from '../src/lib/absensi-karyawan.ts'

const biaya = [
  { tanggal: '2026-12-01', nilai: 100.1 },
  { tanggal: '2026-12-02', nilai: 0.2 },
  { tanggal: '2026-12-03', nilai: 99.99 },
]

assert.equal(totalBiayaOperasional(biaya, ['2026-12-01', '2026-12-02']), 100.3)
assert.equal(totalBiayaOperasional(biaya, ['2026-12-03', '2026-12-03']), 99.99)
assert.equal(totalBiayaOperasional(biaya, ['2026-12-04', '2026-12-10']), 0)

assert.deepEqual(
  JENIS_BIAYA_OPERASIONAL.map(({ id }) => id),
  [
    'gaji_karyawan',
    'listrik',
    'kuota_wifi',
    'marketing_iklan',
    'infaq_sedekah',
    'kendaraan',
    'mesin_cetak',
    'ongkir_bongkar',
    'gaji_borongan',
    'gaji_harian',
    'bonus_karyawan',
    'thr_karyawan',
    'reward_masa_kerja',
    'tunjangan_divisi',
    'reward_kinerja',
    'potongan_karyawan',
    'uang_jalan_luar_kota',
    'bangunan',
    'admin_bank',
    'lainnya',
    'alat_produksi',
  ],
)
assert.deepEqual(
  JENIS_POTONGAN_KARYAWAN.map(({ id, label }) => [id, label]),
  [
    ['kasbon', 'Kasbon'],
    ['rokok', 'Rokok'],
    ['warung', 'Warung'],
    ['terlambat', 'Terlambat'],
    ['lainnya', 'Potongan lain'],
  ],
  'jenis potongan karyawan mengikuti slip Excel klien',
)
assert.equal(labelJenisPotongan('kasbon'), 'Kasbon')
assert.equal(labelJenisPotongan('terlambat'), 'Terlambat')
assert.equal(labelJenisPotongan(null), 'Potongan lain', 'potongan lama tanpa jenis dibaca Potongan lain')
assert.equal(labelJenisPotongan('aneh'), 'Potongan lain')

const transaksi = [
  { tanggal: '2026-12-01', jenis: 'gaji_karyawan', nilai: 250000 },
  { tanggal: '2026-12-01', jenis: 'marketing_iklan', nilai: 100000 },
  { tanggal: '2026-12-01', jenis: 'alat_produksi', nilai: 500000 },
]
const rincian = rincianBiayaOperasional(transaksi, ['2026-12-01', '2026-12-01'])
const totalAlat = totalPembelianAlatProduksi(transaksi, ['2026-12-01', '2026-12-01'])
assert.deepEqual(
  rincian.map(({ jenis, total }) => [jenis, total]),
  [
    ['gaji_karyawan', 250000],
    ['marketing_iklan', 100000],
    ['alat_produksi', 500000],
  ],
)
assert.equal(totalAlat, 500000)
assert.equal(totalBiayaOperasional(transaksi, ['2026-12-01', '2026-12-01']) - totalAlat, 350000)
assert.equal(
  rincian.reduce((jumlah, item) => jumlah + item.total, 0),
  totalBiayaOperasional(transaksi, ['2026-12-01', '2026-12-01']),
)
assert.equal(keteranganBiayaWajib('gaji_karyawan'), true)
assert.equal(keteranganBiayaWajib('alat_produksi'), true)
assert.equal(keteranganBiayaWajib('lainnya'), true)
assert.equal(keteranganBiayaWajib('listrik'), true)
assert.equal(keteranganBiayaWajib('kuota_wifi'), true)
assert.equal(keteranganBiayaWajib('marketing_iklan'), false)
assert.deepEqual(
  pecahNamaKaryawan('  Sari  \r\n\r\nBima\nsari\n  '),
  { nama: ['Sari', 'Bima', 'sari'], namaGanda: ['sari'] },
  'nama dipisah per baris, spasi dan baris kosong diabaikan, duplikat tidak peka huruf besar',
)

assert.equal(hitungGajiDibayar(2200000, 22, 0), 2200000, 'tanpa absensi, gaji utuh')
assert.equal(hitungGajiDibayar(2200000, 22, 1), 2100000, 'satu hari tanpa upah dipotong')
assert.equal(hitungGajiDibayar(2200000, 22, 3), 1900000, 'beberapa hari tanpa upah dipotong')
assert.equal(hitungGajiDibayar(2200000, 22, 22), 0, 'absensi penuh menghasilkan gaji nol')
assert.equal(hitungGajiDibayar(2200000, 0, 0), null, 'hari kerja terjadwal wajib diisi')
assert.equal(hitungNominalLembur(1.5, 20000), 30000, 'nominal lembur berasal dari jam × tarif tersimpan')
assert.equal(hitungNominalLembur(0.25, 10000.25), 2500.06, 'nominal lembur dibulatkan ke dua desimal')
assert.equal(hitungNominalLembur(1, null), null, 'lembur berjam positif memerlukan tarif')
assert.equal(hitungNominalLembur(0, null), 0, 'tanpa lembur tidak memerlukan tarif untuk catatan lama')
assert.equal(hitungNominalLembur(1.001, 20000), null, 'jam lembur dibatasi dua angka desimal')
const rosterUji = [
  { id: '1', nama: 'Sari Wulandari', jenis: 'bulanan' },
  { id: '2', nama: 'Bima Pratama', jenis: 'bulanan' },
  { id: '3', nama: 'Dini Permata', jenis: 'bulanan' },
  { id: '4', nama: 'Pekerja Borongan', jenis: 'borongan' },
]
assert.deepEqual(cariKaryawanMasuk(rosterUji, 's', []), [], 'pencarian absensi meminta minimal dua huruf')
assert.deepEqual(
  cariKaryawanMasuk(rosterUji, 'ma', ['2']).map((item) => item.nama),
  ['Dini Permata'],
  'pencarian absensi tidak menampilkan nama yang sudah masuk atau karyawan Borongan',
)
assert.deepEqual(
  karyawanBelumMasuk(rosterUji, ['1', '3']).map((item) => item.nama),
  ['Bima Pratama'],
  'daftar Tidak Masuk otomatis berisi sisa roster Bulanan',
)
const absensiGaji = [
  { nama: 'Sari', tanggal: '2027-04-01', status: 'hadir' },
  { nama: 'Sari', tanggal: '2027-04-02', status: 'tanpa_upah' },
  { nama: 'Sari', tanggal: '2027-04-03', status: 'izin_dibayar' },
  { nama: 'Sari', tanggal: '2027-03-31', status: 'tanpa_upah' },
  { nama: 'Sari', tanggal: '2027-04-04', status: 'tidak_dijadwalkan' },
]
const rekapAbsensi = ringkasanAbsensiGaji(absensiGaji, 'sari', '2027-04-01', '2027-04-03')
assert.deepEqual(rekapAbsensi, {
  hariKerja: 3,
  hariTanpaUpah: 1,
  hariSetengah: 0,
  hadir: 1,
  izinDibayar: 1,
  tidakDijadwalkan: 0,
})
assert.equal(hitungGajiDibayar(120000, rekapAbsensi.hariKerja, rekapAbsensi.hariTanpaUpah), 80000)
const absensiCutiDibayar = ringkasanAbsensiGaji(
  [
    { nama: 'Bima', tanggal: '2027-04-01', status: 'hadir' },
    { nama: 'Bima', tanggal: '2027-04-02', status: 'izin_dibayar' },
  ],
  'Bima',
  '2027-04-01',
  '2027-04-02',
)
assert.equal(absensiCutiDibayar.hariTanpaUpah, 0)
assert.equal(hitungGajiDibayar(90000, absensiCutiDibayar.hariKerja, absensiCutiDibayar.hariTanpaUpah), 90000)
assert.equal(ringkasanAbsensiGaji(absensiGaji, 'Sari', '2027-04-03', '2027-04-01'), null)
const absensiLembur = [
  { nama: 'Sari', tanggal: '2027-04-01', status: 'hadir', jam_lembur: 1.5, nominal_lembur: 20000 },
  { nama: 'Sari', tanggal: '2027-04-03', status: 'izin_dibayar', jam_lembur: 2, nominal_lembur: 25000 },
  { nama: 'Sari', tanggal: '2027-04-04', status: 'hadir', jam_lembur: 6, nominal_lembur: 80000 },
]
assert.deepEqual(
  ringkasanLemburGaji(absensiLembur, 'sari', '2027-04-01', '2027-04-03'),
  {
    jam: 3.5,
    nominal: 45000,
    rincian: [
      { tanggal: '2027-04-01', jam_lembur: 1.5, nominal_lembur: 20000 },
      { tanggal: '2027-04-03', jam_lembur: 2, nominal_lembur: 25000 },
    ],
  },
  'lembur hanya dijumlahkan di dalam periode dan tersimpan per tanggal',
)
assert.equal(
  ringkasanLemburGaji(
    [{ nama: 'Sari', tanggal: '2027-04-01', status: 'hadir', jam_lembur: 1, nominal_lembur: 0 }],
    'Sari',
    '2027-04-01',
    '2027-04-03',
  ),
  null,
  'jam dan nominal lembur harus diisi berpasangan',
)
const gajiBulananUji = {
  nama: 'Sari',
  jenis: 'bulanan',
  gaji_bulanan: 120000,
  hari_kerja_terjadwal: 3,
}
const absensiGajiUji = [
  { nama: 'Sari', tanggal: '2027-04-01', status: 'hadir', jam_lembur: 1.5, nominal_lembur: 30000 },
  { nama: 'sari', tanggal: '2027-04-02', status: 'tanpa_upah' },
  { nama: 'Sari', tanggal: '2027-04-03', status: 'izin_dibayar' },
  { nama: 'Sari', tanggal: '2027-05-01', status: 'tanpa_upah' },
]
const biayaGajiUji = [
  { jenis: 'gaji_karyawan', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 150000 },
  { jenis: 'reward_masa_kerja', keterangan: ' sari ', tanggal: '2027-04-05', nilai: 70093.6 },
  { jenis: 'tunjangan_divisi', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 52570.2 },
  { jenis: 'reward_kinerja', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 180000 },
  { jenis: 'bonus_karyawan', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 50000 },
  { jenis: 'thr_karyawan', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 25000 },
  { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-06', nilai: 100000, jenis_potongan: 'kasbon' },
  { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-02', nilai: 15000, jenis_potongan: 'terlambat' },
  { jenis: 'potongan_karyawan', keterangan: 'Bima', tanggal: '2027-04-03', nilai: 5000, jenis_potongan: 'rokok' },
  { jenis: 'reward_kinerja', keterangan: 'Sari', tanggal: '2027-05-01', nilai: 999 },
]
const ringkasGajiUji = ringkasanGajiKaryawan(gajiBulananUji, absensiGajiUji, biayaGajiUji, '2027-04-01', '2027-04-30')
assert.equal(ringkasGajiUji.absensiLengkap, true)
assert.equal(ringkasGajiUji.gajiKotor, 80000, 'gaji pokok dipotong satu hari tanpa upah')
assert.equal(ringkasGajiUji.potonganAbsensi, 40000, 'potongan absensi adalah selisih gaji pokok dan gaji kotor')
assert.equal(ringkasGajiUji.jamLembur, 1.5)
assert.equal(ringkasGajiUji.lembur, 30000, 'lembur di dalam periode ikut dihitung')
assert.equal(ringkasGajiUji.gajiDibayar, 110000, 'gaji dibayar = gaji kotor + lembur')
assert.equal(ringkasGajiUji.gajiTercatat, 150000, 'gaji tercatat di biaya operasional tetap terbaca')
assert.equal(ringkasGajiUji.rewardMasaKerja, 70093.6, 'nama tidak peka huruf besar dan spasi')
assert.equal(ringkasGajiUji.tunjanganDivisi, 52570.2)
assert.equal(ringkasGajiUji.rewardKinerja, 180000, 'biaya di luar periode dan nama lain tidak ikut')
assert.equal(ringkasGajiUji.bonus, 50000)
assert.equal(ringkasGajiUji.thr, 25000)
assert.equal(ringkasGajiUji.potongan, 115000, 'potongan dijumlahkan per nama di dalam periode')
assert.deepEqual(ringkasGajiUji.rincianPotongan, [
  { tanggal: '2027-04-02', nilai: 15000, jenis: 'terlambat' },
  { tanggal: '2027-04-06', nilai: 100000, jenis: 'kasbon' },
])
assert.deepEqual(ringkasGajiUji.potonganPerJenis, [
  { jenis: 'kasbon', label: 'Kasbon', nilai: 100000 },
  { jenis: 'terlambat', label: 'Terlambat', nilai: 15000 },
], 'slip mengelompokkan potongan per jenis dengan urutan tetap')
assert.equal(ringkasGajiUji.tercatat, 150000 + 50000 + 25000 + 70093.6 + 52570.2 + 180000)
assert.equal(
  ringkasGajiUji.totalDiterima,
  110000 + 50000 + 25000 + 70093.6 + 52570.2 + 180000 - 115000,
  'gaji diterima memakai gaji dibayar dan tidak menjumlah gaji tercatat dua kali',
)
const ringkasJenisPotongan = ringkasanGajiKaryawan(
  gajiBulananUji,
  [],
  [
    { jenis: 'gaji_karyawan', keterangan: 'Sari', tanggal: '2027-04-01', nilai: 300000 },
    { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-01', nilai: 100000, jenis_potongan: 'kasbon' },
    { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-02', nilai: 25000, jenis_potongan: 'rokok' },
    { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-03', nilai: 40000, jenis_potongan: 'warung' },
    { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-04', nilai: 10000, jenis_potongan: 'terlambat' },
    { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 50000, jenis_potongan: 'kasbon' },
    { jenis: 'potongan_karyawan', keterangan: 'Sari', tanggal: '2027-04-06', nilai: 7500 },
  ],
  '2027-04-01',
  '2027-04-30',
)
assert.deepEqual(ringkasJenisPotongan.potonganPerJenis, [
  { jenis: 'kasbon', label: 'Kasbon', nilai: 150000 },
  { jenis: 'rokok', label: 'Rokok', nilai: 25000 },
  { jenis: 'warung', label: 'Warung', nilai: 40000 },
  { jenis: 'terlambat', label: 'Terlambat', nilai: 10000 },
  { jenis: 'lainnya', label: 'Potongan lain', nilai: 7500 },
])
assert.equal(ringkasJenisPotongan.potongan, 232500)
assert.equal(ringkasJenisPotongan.totalDiterima, 300000 - 232500)
const ringkasBelumLengkap = ringkasanGajiKaryawan(
  gajiBulananUji,
  absensiGajiUji.slice(0, 2),
  [{ jenis: 'gaji_karyawan', keterangan: 'Sari', tanggal: '2027-04-05', nilai: 95000 }],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasBelumLengkap.absensiLengkap, false)
assert.equal(ringkasBelumLengkap.gajiDibayar, null, 'gaji bulanan belum bisa dihitung bila absensi belum lengkap')
assert.equal(ringkasBelumLengkap.gajiTercatat, 95000)
assert.equal(ringkasBelumLengkap.totalDiterima, 95000, 'gaji tercatat dipakai bila absensi belum lengkap')
const ringkasUpahTerakumulasi = ringkasanGajiKaryawan(
  gajiBulananUji,
  absensiGajiUji.slice(0, 2),
  [],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasUpahTerakumulasi.absensiLengkap, false)
assert.equal(ringkasUpahTerakumulasi.gajiDibayar, null, 'gaji bulanan belum bisa dihitung bila absensi belum lengkap')
assert.equal(ringkasUpahTerakumulasi.gajiTercatat, 0)
assert.equal(ringkasUpahTerakumulasi.upahTerakumulasi, 40000, 'upah harian terkumpul dari satu hari hadir')
assert.equal(ringkasUpahTerakumulasi.lembur, 30000, 'lembur pada hari hadir ikut terkumpul')
assert.equal(ringkasUpahTerakumulasi.totalDiterima, 70000, 'total diterima memakai upah terkumpul ditambah lembur bila tidak ada gaji tercatat')
const ringkasBorongan = ringkasanGajiKaryawan(
  { nama: 'Budi', jenis: 'borongan', gaji_bulanan: null, hari_kerja_terjadwal: null },
  [],
  [
    { jenis: 'gaji_borongan', keterangan: 'Budi', tanggal: '2027-04-10', nilai: 300000 },
    { jenis: 'gaji_harian', keterangan: 'Budi', tanggal: '2027-04-10', nilai: 50000 },
    { jenis: 'reward_masa_kerja', keterangan: 'Budi', tanggal: '2027-04-10', nilai: 35046.8 },
    { jenis: 'potongan_karyawan', keterangan: 'Budi', tanggal: '2027-04-11', nilai: 100000 },
  ],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasBorongan.gajiTercatat, 300000, 'gaji harian tidak dihitung untuk karyawan borongan')
assert.equal(ringkasBorongan.gajiDibayar, null)
assert.equal(ringkasBorongan.totalDiterima, 300000 + 35046.8 - 100000)
assert.equal(
  ringkasanGajiKaryawan(
    { nama: 'Kosong', jenis: 'harian', gaji_bulanan: null, hari_kerja_terjadwal: null },
    [],
    [],
    '2027-04-01',
    '2027-04-30',
  ).totalDiterima,
  null,
  'tanpa catatan gaji, total diterima belum bisa dihitung',
)
assert.equal(hitungRewardPool(35046800, 0.2), 70093.6, 'reward 0,2% dari pool')
assert.equal(hitungRewardPool(35046800, 0.1), 35046.8)
assert.equal(hitungRewardPool(35046800, 0.05), 17523.4)
assert.equal(hitungRewardPool(35046800, 0.15), 52570.2)
assert.equal(hitungRewardPool(0, 0.2), 0)
assert.equal(hitungRewardPool(35046800, 0), 0)
assert.equal(hitungRewardPool(35046800, 150), 0, 'persentase di atas 100 ditolak')
assert.equal(hitungRewardPool(-5, 0.2), 0)
assert.equal(lebihDariEnamBulan('2026-05-01', '2026-11-30'), true)
assert.equal(lebihDariEnamBulan('2026-05-31', '2026-11-30'), false, 'kurang satu hari dari 6 bulan')
assert.equal(lebihDariEnamBulan('2026-05-01', '2026-11-01'), false, 'tepat 6 bulan belum lebih')
assert.equal(lebihDariEnamBulan('2026-06-01', '2026-11-30'), false)
assert.equal(lebihDariEnamBulan(null, '2026-11-30'), false)
assert.equal(lebihDariEnamBulan('2026-02-30', '2026-11-30'), false)

const poolUji = 35046800
const ringkasOtomatis = ringkasanGajiKaryawan(
  {
    nama: 'Sari',
    jenis: 'bulanan',
    gaji_bulanan: 120000,
    hari_kerja_terjadwal: 3,
    tanggal_masuk: '2026-05-01',
    persen_reward_mk: 0.2,
    persen_tunjangan_divisi: 0.15,
    persen_gaji_tk: 0.1,
  },
  absensiGajiUji,
  biayaGajiUji,
  '2027-04-01',
  '2027-04-30',
  poolUji,
)
assert.equal(ringkasOtomatis.rewardMkOtomatis, 70093.6)
assert.equal(ringkasOtomatis.tunjanganDivisiOtomatis, 52570.2)
assert.equal(ringkasOtomatis.gajiTkOtomatis, 35046.8, 'masa kerja lebih dari 6 bulan dapat Gaji TK')
assert.equal(ringkasOtomatis.masaKerjaLebihEnamBulan, true)
assert.equal(ringkasOtomatis.rewardMasaKerja, 70093.6, 'reward otomatis menggantikan reward tercatat')
assert.equal(ringkasOtomatis.tunjanganDivisi, 52570.2)
assert.equal(ringkasOtomatis.gajiTk, 35046.8)
assert.equal(
  ringkasOtomatis.totalDiterima,
  110000 + 50000 + 25000 + 70093.6 + 52570.2 + 35046.8 + 180000 - 115000,
  'total diterima memakai reward otomatis dan tidak menjumlah reward tercatat dua kali',
)
const ringkasMasaKerjaKurang = ringkasanGajiKaryawan(
  {
    nama: 'Sari',
    jenis: 'bulanan',
    gaji_bulanan: 120000,
    hari_kerja_terjadwal: 3,
    tanggal_masuk: '2026-11-01',
    persen_reward_mk: 0.2,
    persen_tunjangan_divisi: 0.15,
    persen_gaji_tk: 0.1,
  },
  absensiGajiUji,
  [],
  '2027-04-01',
  '2027-04-30',
  poolUji,
)
assert.equal(ringkasMasaKerjaKurang.masaKerjaLebihEnamBulan, false)
assert.equal(ringkasMasaKerjaKurang.gajiTkOtomatis, 0, 'masa kerja kurang dari 6 bulan tidak dapat Gaji TK')
assert.equal(ringkasMasaKerjaKurang.rewardMkOtomatis, 70093.6)
assert.equal(ringkasMasaKerjaKurang.tunjanganDivisiOtomatis, 52570.2)
assert.equal(ringkasMasaKerjaKurang.totalDiterima, 110000 + 70093.6 + 52570.2)
const ringkasOtomatisHarian = ringkasanGajiKaryawan(
  {
    nama: 'Budi',
    jenis: 'harian',
    gaji_bulanan: null,
    hari_kerja_terjadwal: null,
    tanggal_masuk: '2026-05-01',
    persen_tunjangan_divisi: 0.2,
  },
  [],
  [{ jenis: 'gaji_harian', keterangan: 'Budi', tanggal: '2027-04-10', nilai: 100000 }],
  '2027-04-01',
  '2027-04-30',
  poolUji,
)
assert.equal(ringkasOtomatisHarian.tunjanganDivisi, 70093.6, 'reward otomatis juga berlaku untuk karyawan harian')
assert.equal(ringkasOtomatisHarian.gajiTk, 0)
assert.equal(ringkasOtomatisHarian.totalDiterima, 100000 + 70093.6)
assert.equal(lebihDariEnamBulan('2026-05-24', '2026-11-23'), false, 'kurang satu hari dari 6 bulan')
const ringkasRentang = ringkasanGajiKaryawan(
  { nama: 'Sari', jenis: 'bulanan', gaji_bulanan: 120000, hari_kerja_terjadwal: 3 },
  [
    { nama: 'Sari', tanggal: '2027-10-23', status: 'tanpa_upah' },
    { nama: 'Sari', tanggal: '2027-10-24', status: 'hadir' },
    { nama: 'Sari', tanggal: '2027-11-05', status: 'hadir' },
    { nama: 'Sari', tanggal: '2027-11-23', status: 'hadir' },
    { nama: 'Sari', tanggal: '2027-11-24', status: 'tanpa_upah' },
  ],
  [
    { jenis: 'bonus_karyawan', keterangan: 'Sari', tanggal: '2027-10-23', nilai: 88888 },
    { jenis: 'bonus_karyawan', keterangan: 'Sari', tanggal: '2027-10-24', nilai: 10000 },
    { jenis: 'bonus_karyawan', keterangan: 'Sari', tanggal: '2027-11-23', nilai: 20000 },
    { jenis: 'bonus_karyawan', keterangan: 'Sari', tanggal: '2027-11-24', nilai: 99999 },
  ],
  '2027-10-24',
  '2027-11-23',
)
assert.equal(ringkasRentang.hariKerja, 3, 'absensi dihitung dalam rentang 24 Oktober sampai 23 November')
assert.equal(ringkasRentang.absensiLengkap, true)
assert.equal(ringkasRentang.gajiDibayar, 120000)
assert.equal(ringkasRentang.bonus, 30000, 'bonus di luar rentang tidak ikut')
assert.equal(ringkasRentang.totalDiterima, 150000)
assert.deepEqual(
  STATUS_ABSENSI_KARYAWAN.map(({ id }) => id),
  ['hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan'],
)
assert.deepEqual(rincianRataRataBiaya(100000, '2027-04-01', '2027-04-30'), {
  jumlahHari: 30,
  nilaiPerHari: 3333.33,
})
assert.deepEqual(rincianRataRataBiaya(100000, '2027-04-10', '2027-04-10'), {
  jumlahHari: 1,
  nilaiPerHari: 100000,
})
assert.equal(rincianRataRataBiaya(100000, '2027-04-10', '2027-04-01'), null, 'rentang terbalik ditolak')
assert.equal(rincianRataRataBiaya(100000, '2027-04-10', null), null, 'periode parsial tidak dihitung')
assert.equal(rincianRataRataBiaya(100000), null, 'tanpa periode tidak diasumsikan bulanan')

const halaman = fs.readFileSync(new URL('../src/pages/BiayaOperasional.tsx', import.meta.url), 'utf8')
const halamanAbsensi = fs.readFileSync(new URL('../src/pages/AbsensiKaryawan.tsx', import.meta.url), 'utf8')
assert.match(halaman, /grid gap-3 sm:grid-cols-2 xl:grid-cols-4/)
assert.match(halaman, /grid gap-3 sm:grid-cols-2/)
assert.match(halaman, /Periode penggunaan \(opsional\)/)
assert.match(halaman, /rincianRataRataBiaya/)
assert.match(halaman, /labelJenisPotongan\(r\.jenis_potongan\)/)
assert.match(halaman, /className="tabel-gulir"/)
assert.match(halamanAbsensi, /simpan_karyawan_dengan_tarif_lembur/)
assert.match(halamanAbsensi, /pecahNamaKaryawan/)
assert.doesNotMatch(halamanAbsensi, /<textarea/)
assert.match(halamanAbsensi, /Tambah Baris/)
assert.match(halamanAbsensi, /satu nama per baris/i)
assert.match(halamanAbsensi, /bukan jumlah hari kalender/)
assert.match(halamanAbsensi, /Gaji, hari kerja, dan tarif lembur berlaku untuk semua nama/)
assert.match(halamanAbsensi, /Tarif lembur per jam \(Rp\)/)
assert.match(halamanAbsensi, /Cara dibayar/)
assert.match(halamanAbsensi, /Simpan absensi/)
assert.match(halamanAbsensi, /Belum dicatat/)
assert.match(halamanAbsensi, /Cari karyawan \(absensi\)/)
assert.match(halamanAbsensi, /Catatan \(opsional\)/)
assert.match(halamanAbsensi, /jam_lembur: jamLembur/)
assert.match(halamanAbsensi, /catat_absensi_karyawan_banyak/)
assert.match(halamanAbsensi, /karyawan Bulanan/)
assert.match(halamanAbsensi, /Belum ada karyawan/)
assert.match(halamanAbsensi, /STATUS_ABSENSI_KARYAWAN/)
assert.match(halamanAbsensi, /min-h-11/)
assert.match(halamanAbsensi, /grid gap-3 sm:grid-cols-2/)
assert.match(halamanAbsensi, /Pengaturan reward/)
assert.match(halamanAbsensi, /Tanggal masuk/)
assert.match(halamanAbsensi, /Reward MK \(%\)/)
assert.match(halamanAbsensi, /Tunjangan divisi \(%\)/)
assert.match(halamanAbsensi, /Gaji TK \(%\)/)
assert.match(halamanAbsensi, /p_tanggal_masuk/)
assert.match(halamanAbsensi, /p_persen_reward_mk/)
assert.match(halamanAbsensi, /Hanya master yang bisa mengubah pengaturan reward/)
const halamanRekapGaji = fs.readFileSync(new URL('../src/pages/RekapGaji.tsx', import.meta.url), 'utf8')
assert.match(halamanRekapGaji, /ringkasanGajiKaryawan/)
assert.match(halamanRekapGaji, /Total diterima/)
assert.match(halamanRekapGaji, /Lihat slip /)
assert.match(halamanRekapGaji, /slip-gaji-cetak/)
assert.match(halamanRekapGaji, /cetak-slip-gaji/)
assert.match(halamanRekapGaji, /window\.print\(\)/)
assert.match(halamanRekapGaji, /potonganPerJenis\.map/)
assert.match(halamanRekapGaji, /jenis_potongan/)
assert.match(halamanRekapGaji, /Potongan absensi/)
assert.match(halamanRekapGaji, /Total dana bonus bulanan \(Rp\)/)
assert.match(halamanRekapGaji, /Simpan dana bonus/)
assert.match(halamanRekapGaji, /Hapus dana bonus/)
assert.match(halamanRekapGaji, /Sisa dana bonus/)
assert.match(halamanRekapGaji, /simpan_pool_gaji/)
assert.match(halamanRekapGaji, /Gaji TK/)
assert.match(halamanRekapGaji, /ringkasanGajiKaryawan\(p, barisAbsensi, biaya, mulai, selesai, pool\)/)
assert.match(halamanRekapGaji, /Rentang tanggal/)
assert.match(halamanRekapGaji, /Tanggal mulai/)
assert.match(halamanRekapGaji, /Tanggal selesai/)
assert.match(halamanRekapGaji, /rentangPola/)
assert.match(halamanRekapGaji, /bulan tanggal selesai/)
assert.match(
  halamanRekapGaji,
  /Periode \{tanggalTampil\(rentang\.mulai\)\} s\/d \{tanggalTampil\(rentang\.selesai\)\}/,
)
const tutorial = fs.readFileSync(new URL('../src/lib/tutorial.ts', import.meta.url), 'utf8')
assert.match(tutorial, /tekan Tambah Baris/)
assert.match(tutorial, /minimal dua huruf/)
assert.match(tutorial, /Enter atau Space/)
assert.match(tutorial, /tarif lembur per jam/)
assert.match(tutorial, /rincian lembur per tanggal/)
assert.match(tutorial, /Dana bonus bulanan/)
assert.match(tutorial, /lebih dari 6 bulan/)
assert.match(tutorial, /Rentang tanggal/)
assert.match(tutorial, /24 Oktober sampai 23 November/)
assert.match(tutorial, /Tanggal mulai dan Tanggal selesai/)
assert.match(tutorial, /Potongan Kasbon, Rokok, Warung, Terlambat, atau Potongan lain/)
assert.match(tutorial, /Potongan tampil per jenis: Kasbon, Rokok, Warung, Terlambat, dan Potongan lain/)

const simpanan = new Map()
globalThis.localStorage = {
  getItem: (key) => simpanan.get(key) ?? null,
  setItem: (key, value) => simpanan.set(key, String(value)),
  removeItem: (key) => simpanan.delete(key),
  clear: () => simpanan.clear(),
}
globalThis.window = { namuDemo: { gudang: true } }

const server = await createServer({
  mode: 'demo',
  logLevel: 'error',
  server: { middlewareMode: true },
})

try {
  const { buatKlienDemo } = await server.ssrLoadModule('/src/lib/demo.ts')
  const db = buatKlienDemo()
  const tanggal = '2099-12-01'
  const daftarGaji = [
    { nama: 'Gaji Uji Hadir', gaji_pokok: 2200000, hari_kerja_terjadwal: 22, hari_tanpa_upah: 0 },
    { nama: 'Gaji Uji Cuti Dibayar', gaji_pokok: 2200000, hari_kerja_terjadwal: 22, hari_tanpa_upah: 0 },
    { nama: 'Gaji Uji Satu Absen', gaji_pokok: 2200000, hari_kerja_terjadwal: 22, hari_tanpa_upah: 1 },
    { nama: 'Gaji Uji Beberapa Absen', gaji_pokok: 2200000, hari_kerja_terjadwal: 22, hari_tanpa_upah: 3 },
  ]
  const gaji = await db.rpc('catat_gaji_operasional_banyak', {
    p_tanggal: tanggal,
    p_baris: daftarGaji,
  })
  assert.equal(gaji.error, null, gaji.error?.message)
  assert.equal(gaji.data.length, 4, 'satu baris ledger untuk setiap karyawan')
  assert.deepEqual(gaji.data.map((baris) => baris.nilai), [2200000, 2200000, 2100000, 1900000])
  const daftarBiaya = async () => {
    const hasil = await db.from('biaya_operasional').select('*')
    assert.equal(hasil.error, null, hasil.error?.message)
    return hasil.data
  }
  const namaGaji = new Set(daftarGaji.map((baris) => baris.nama))
  const tercatat = (await daftarBiaya()).filter((baris) => namaGaji.has(baris.keterangan))
  assert.equal(tercatat.length, 4, 'riwayat hanya berisi empat transaksi gaji, tanpa baris total')
  assert.ok([...simpanan.values()].some((nilai) => daftarGaji.every((baris) => nilai.includes(baris.nama))), 'batch tersimpan di localStorage')

  const pegawai = await db.rpc('simpan_karyawan_dengan_tarif_lembur', {
    p_id: null,
    p_nama: 'Roster Uji Bulanan',
    p_jenis: 'bulanan',
    p_gaji_bulanan: 120000,
    p_hari_kerja_terjadwal: 3,
    p_tarif_lembur_per_jam: 20000,
  })
  assert.equal(pegawai.error, null, pegawai.error?.message)
  assert.equal(pegawai.data.tarif_lembur_per_jam, 20000, 'tarif disimpan pada data karyawan')
  const boronganTerdaftar = await db.rpc('simpan_karyawan', {
    p_id: null,
    p_nama: 'Roster Uji Borongan',
    p_jenis: 'borongan',
    p_gaji_bulanan: null,
    p_hari_kerja_terjadwal: null,
  })
  assert.equal(boronganTerdaftar.error, null, boronganTerdaftar.error?.message)
  assert.equal(boronganTerdaftar.data.jenis, 'borongan')
  const namaKaryawanGanda = await db.rpc('simpan_karyawan', {
    p_id: null,
    p_nama: ' roster uji bulanan ',
    p_jenis: 'bulanan',
    p_gaji_bulanan: 100000,
    p_hari_kerja_terjadwal: 3,
  })
  assert.match(namaKaryawanGanda.error?.message ?? '', /sudah terdaftar/)
  const tulisKaryawanLangsung = await db.from('karyawan').insert({ nama: 'Tulis Langsung' })
  assert.match(tulisKaryawanLangsung.error?.message ?? '', /menu Absensi Karyawan/)

  const absensiRoster = [
    { hari: '11', status: 'hadir', jam_lembur: 1.5 },
    { hari: '12', status: 'tanpa_upah', keterangan: 'Tidak masuk tanpa upah' },
    { hari: '13', status: 'izin_dibayar', keterangan: 'Izin keluarga' },
  ]
  for (const { hari, status, keterangan, jam_lembur } of absensiRoster) {
    const hasil = await db.rpc('catat_absensi_karyawan_banyak', {
      p_tanggal: `2099-11-${hari}`,
      p_baris: [{ nama: pegawai.data.nama, status, keterangan, jam_lembur }],
    })
    assert.equal(hasil.error, null, hasil.error?.message)
    if (hari === '11') assert.equal(hasil.data[0].nominal_lembur, 30000, 'Demo menghitung jam × tarif')
  }
  const tanpaKeterangan = await db.rpc('catat_absensi_karyawan_banyak', {
    p_tanggal: '2099-11-14',
    p_baris: [{ nama: pegawai.data.nama, status: 'tanpa_upah' }],
  })
  assert.match(tanpaKeterangan.error?.message ?? '', /keterangan/)
  assert.equal((await db.from('absensi_karyawan').select('*').eq('tanggal', '2099-11-14')).data.length, 0)
  const gajiRoster = await db.rpc('catat_gaji_karyawan_dengan_absensi_banyak', {
    p_tanggal: tanggal,
    p_periode_mulai: '2099-11-11',
    p_periode_selesai: '2099-11-13',
    p_baris: [{ karyawan_id: pegawai.data.id }],
  })
  assert.equal(gajiRoster.error, null, gajiRoster.error?.message)
  assert.equal(gajiRoster.data.length, 1)
  assert.equal(gajiRoster.data[0].nilai, 110000, 'potongan dan lembur memakai data payroll dan tarif karyawan')
  assert.equal(gajiRoster.data[0].nominal_lembur, 30000)
  assert.equal(
    (await daftarBiaya()).filter((baris) => baris.keterangan === pegawai.data.nama).length,
    1,
    'simpan gaji roster langsung membuat satu transaksi operasional',
  )
  const gajiRosterDuplikat = await db.rpc('catat_gaji_karyawan_dengan_absensi_banyak', {
    p_tanggal: tanggal,
    p_periode_mulai: '2099-11-11',
    p_periode_selesai: '2099-11-13',
    p_baris: [{ karyawan_id: pegawai.data.id }],
  })
  assert.match(gajiRosterDuplikat.error?.message ?? '', /sudah tercatat/)
  assert.equal(
    (await daftarBiaya()).filter((baris) => baris.keterangan === pegawai.data.nama).length,
    1,
    'pengulangan periode gaji tidak menambah transaksi operasional',
  )
  const gajiRosterBorongan = await db.rpc('catat_gaji_karyawan_dengan_absensi_banyak', {
    p_tanggal: tanggal,
    p_periode_mulai: '2099-11-11',
    p_periode_selesai: '2099-11-13',
    p_baris: [{ karyawan_id: boronganTerdaftar.data.id }],
  })
  assert.match(gajiRosterBorongan.error?.message ?? '', /bulanan/)
  const namaBaruRoster = 'Roster Uji Bulanan Diperbarui'
  const pegawaiDiperbarui = await db.rpc('simpan_karyawan', {
    p_id: pegawai.data.id,
    p_nama: namaBaruRoster,
    p_jenis: 'bulanan',
    p_gaji_bulanan: 120000,
    p_hari_kerja_terjadwal: 3,
  })
  assert.equal(pegawaiDiperbarui.error, null, pegawaiDiperbarui.error?.message)
  const absensiRosterSetelahUbah = await db
    .from('absensi_karyawan')
    .select('*')
    .eq('nama', namaBaruRoster)
  assert.equal(absensiRosterSetelahUbah.data.length, 3, 'ubah nama mempertahankan riwayat absensi')
  assert.equal(absensiRosterSetelahUbah.data.find((baris) => baris.status === 'tanpa_upah').keterangan, 'Tidak masuk tanpa upah')
  assert.equal(
    (await daftarBiaya()).filter((baris) => baris.keterangan === namaBaruRoster).length,
    1,
    'ubah nama mempertahankan transaksi gaji yang tersimpan',
  )

  const pegawaiReward = await db.rpc('simpan_karyawan_dengan_tarif_lembur', {
    p_id: null,
    p_nama: 'Roster Uji Reward',
    p_jenis: 'bulanan',
    p_gaji_bulanan: 3000000,
    p_hari_kerja_terjadwal: 22,
    p_tarif_lembur_per_jam: 10000,
    p_tanggal_masuk: '2099-04-01',
    p_persen_reward_mk: 0.2,
    p_persen_tunjangan_divisi: 0.15,
    p_persen_gaji_tk: 0.1,
  })
  assert.equal(pegawaiReward.error, null, pegawaiReward.error?.message)
  assert.equal(pegawaiReward.data.tanggal_masuk, '2099-04-01')
  assert.equal(pegawaiReward.data.persen_reward_mk, 0.2)
  assert.equal(pegawaiReward.data.persen_tunjangan_divisi, 0.15)
  assert.equal(pegawaiReward.data.persen_gaji_tk, 0.1)

  const poolSimpan = await db.rpc('simpan_pool_gaji', { p_bulan: '2099-12-01', p_nilai: 35046800 })
  assert.equal(poolSimpan.error, null, poolSimpan.error?.message)
  assert.equal(poolSimpan.data.nilai, 35046800)
  const poolUbah = await db.rpc('simpan_pool_gaji', { p_bulan: '2099-12-01', p_nilai: 40000000 })
  assert.equal(poolUbah.error, null, poolUbah.error?.message)
  assert.equal(poolUbah.data.nilai, 40000000)
  const poolBulanSalah = await db.rpc('simpan_pool_gaji', { p_bulan: '2099-12-02', p_nilai: 1000 })
  assert.match(poolBulanSalah.error?.message ?? '', /tanggal 1/)
  const poolTersimpan = await db
    .from('pool_gaji_bulanan')
    .select('*')
    .eq('bulan', '2099-12-01')
    .maybeSingle()
  assert.equal(poolTersimpan.error, null, poolTersimpan.error?.message)
  assert.equal(poolTersimpan.data.nilai, 40000000)

  const pegawaiRewardUbah = await db.rpc('simpan_karyawan', {
    p_id: pegawaiReward.data.id,
    p_nama: 'Roster Uji Reward',
    p_jenis: 'bulanan',
    p_gaji_bulanan: 3000000,
    p_hari_kerja_terjadwal: 22,
  })
  assert.equal(pegawaiRewardUbah.error, null, pegawaiRewardUbah.error?.message)
  assert.equal(pegawaiRewardUbah.data.persen_reward_mk, 0.2, 'simpan tanpa argumen reward mempertahankan persentase')
  assert.equal(pegawaiRewardUbah.data.tanggal_masuk, '2099-04-01')

  const dataAbsensiReward = await db
    .from('absensi_karyawan')
    .select('nama,tanggal,status,jam_lembur,nominal_lembur,setengah_hari')
    .eq('nama', 'Roster Uji Reward')
  assert.equal(dataAbsensiReward.error, null, dataAbsensiReward.error?.message)
  const biayaReward = await db
    .from('biaya_operasional')
    .select('jenis,keterangan,tanggal,nilai')
    .eq('keterangan', 'Roster Uji Reward')
  assert.equal(biayaReward.error, null, biayaReward.error?.message)
  const ringkasReward = ringkasanGajiKaryawan(
    {
      nama: pegawaiRewardUbah.data.nama,
      jenis: 'bulanan',
      gaji_bulanan: pegawaiRewardUbah.data.gaji_bulanan,
      hari_kerja_terjadwal: pegawaiRewardUbah.data.hari_kerja_terjadwal,
      tanggal_masuk: pegawaiRewardUbah.data.tanggal_masuk,
      persen_reward_mk: pegawaiRewardUbah.data.persen_reward_mk,
      persen_tunjangan_divisi: pegawaiRewardUbah.data.persen_tunjangan_divisi,
      persen_gaji_tk: pegawaiRewardUbah.data.persen_gaji_tk,
    },
    dataAbsensiReward.data,
    biayaReward.data,
    '2099-12-01',
    '2099-12-31',
    35046800,
  )
  assert.equal(ringkasReward.masaKerjaLebihEnamBulan, true)
  assert.equal(ringkasReward.rewardMkOtomatis, 70093.6)
  assert.equal(ringkasReward.tunjanganDivisiOtomatis, 52570.2)
  assert.equal(ringkasReward.gajiTkOtomatis, 35046.8)
  assert.equal(
    ringkasReward.totalDiterima,
    70093.6 + 52570.2 + 35046.8,
    'reward otomatis dihitung walau absensi belum lengkap',
  )
  const poolHapus = await db.rpc('simpan_pool_gaji', { p_bulan: '2099-12-01', p_nilai: null })
  assert.equal(poolHapus.error, null, poolHapus.error?.message)
  assert.equal(poolHapus.data, null)
  const poolKosong = await db.from('pool_gaji_bulanan').select('*').eq('bulan', '2099-12-01')
  assert.equal(poolKosong.data.length, 0, 'pool terhapus saat nilai dikosongkan')

  const sebelumGagal = tercatat.length
  const gajiTidakValid = await db.rpc('catat_gaji_operasional_banyak', {
    p_tanggal: tanggal,
    p_baris: [
      { nama: 'Gaji Uji Jangan Simpan', gaji_pokok: 1000, hari_kerja_terjadwal: 20, hari_tanpa_upah: 0 },
      { nama: 'Gaji Uji Invalid', gaji_pokok: 1000, hari_kerja_terjadwal: 20, hari_tanpa_upah: 21 },
    ],
  })
  assert.match(gajiTidakValid.error?.message ?? '', /hari tanpa upah/)
  assert.equal(
    (await daftarBiaya()).filter((baris) => baris.keterangan === 'Gaji Uji Jangan Simpan').length,
    0,
    'baris valid tidak ikut tersimpan ketika satu baris batch gagal',
  )
  const gajiDuplikat = await db.rpc('catat_gaji_operasional_banyak', {
    p_tanggal: tanggal,
    p_baris: [
      { nama: 'Karyawan Sama', gaji_pokok: 1000, hari_kerja_terjadwal: 20, hari_tanpa_upah: 0 },
      { nama: 'karyawan sama', gaji_pokok: 1000, hari_kerja_terjadwal: 20, hari_tanpa_upah: 0 },
    ],
  })
  assert.match(gajiDuplikat.error?.message ?? '', /lebih dari sekali/)
  assert.equal((await daftarBiaya()).filter((baris) => baris.keterangan.toLowerCase() === 'karyawan sama').length, 0)
  const gajiTanpaNama = await db.rpc('catat_gaji_operasional_banyak', {
    p_tanggal: tanggal,
    p_baris: [{ nama: ' ', gaji_pokok: 1000, hari_kerja_terjadwal: 20, hari_tanpa_upah: 0 }],
  })
  assert.match(gajiTanpaNama.error?.message ?? '', /nama karyawan/)
  const gajiNol = await db.rpc('catat_gaji_operasional_banyak', {
    p_tanggal: tanggal,
    p_baris: [{ nama: 'Gaji Nol', gaji_pokok: 1000, hari_kerja_terjadwal: 20, hari_tanpa_upah: 20 }],
  })
  assert.match(gajiNol.error?.message ?? '', /lebih dari nol/)
  assert.equal((await daftarBiaya()).filter((baris) => baris.keterangan === 'Gaji Nol').length, 0)
  assert.equal(sebelumGagal, 4)

  const listrik = await db.rpc('catat_biaya_operasional_dengan_periode', {
    p_jenis: 'listrik',
    p_keterangan: 'Token listrik gudang',
    p_tanggal: tanggal,
    p_nilai: 100000,
    p_periode_mulai: '2099-11-01',
    p_periode_selesai: '2099-11-30',
  })
  assert.equal(listrik.error, null, listrik.error?.message)
  assert.equal(listrik.data.nilai, 100000, 'periode tidak membagi pembayaran')
  assert.equal(listrik.data.periode_mulai, '2099-11-01')
  assert.equal(listrik.data.periode_selesai, '2099-11-30')
  assert.deepEqual(rincianRataRataBiaya(listrik.data.nilai, listrik.data.periode_mulai, listrik.data.periode_selesai), {
    jumlahHari: 30,
    nilaiPerHari: 3333.33,
  })
  const internet = await db.rpc('catat_biaya_operasional_dengan_periode', {
    p_jenis: 'kuota_wifi',
    p_keterangan: 'Internet gudang',
    p_tanggal: tanggal,
    p_nilai: 50000,
    p_periode_mulai: '2099-11-01',
    p_periode_selesai: '2099-11-30',
  })
  assert.equal(internet.error, null, internet.error?.message)
  assert.equal(internet.data.nilai, 50000, 'tagihan internet tetap satu transaksi')
  assert.deepEqual(rincianRataRataBiaya(internet.data.nilai, internet.data.periode_mulai, internet.data.periode_selesai), {
    jumlahHari: 30,
    nilaiPerHari: 1666.67,
  })
  const listrikTanpaRincian = await db.rpc('catat_biaya_operasional_dengan_periode', {
    p_jenis: 'listrik',
    p_keterangan: '',
    p_tanggal: tanggal,
    p_nilai: 100000,
    p_periode_mulai: '2099-11-01',
    p_periode_selesai: '2099-11-30',
  })
  assert.match(listrikTanpaRincian.error?.message ?? '', /Isi rincian/)
  const periodeParsial = await db.rpc('catat_biaya_operasional_dengan_periode', {
    p_jenis: 'kuota_wifi',
    p_keterangan: 'Internet gudang',
    p_tanggal: tanggal,
    p_nilai: 50000,
    p_periode_mulai: '2099-11-01',
    p_periode_selesai: null,
  })
  assert.match(periodeParsial.error?.message ?? '', /tanggal awal dan akhir/)
  const periodeTerbalik = await db.rpc('catat_biaya_operasional_dengan_periode', {
    p_jenis: 'kuota_wifi',
    p_keterangan: 'Internet gudang',
    p_tanggal: tanggal,
    p_nilai: 50000,
    p_periode_mulai: '2099-11-30',
    p_periode_selesai: '2099-11-01',
  })
  assert.match(periodeTerbalik.error?.message ?? '', /Periode penggunaan tidak valid/)
  const borongan = await db.rpc('catat_biaya_operasional', {
    p_jenis: 'gaji_borongan',
    p_keterangan: 'Pekerjaan jahit',
    p_tanggal: tanggal,
    p_nilai: 300000,
  })
  assert.equal(borongan.error, null, borongan.error?.message)
  assert.equal(borongan.data.jenis, 'gaji_borongan', 'gaji borongan tetap terpisah dari gaji karyawan')

  const catatAbsensi = async (hari, baris) => {
    const hasil = await db.rpc('catat_absensi_karyawan_banyak', {
      p_tanggal: `2099-12-${hari}`,
      p_baris: baris,
    })
    assert.equal(hasil.error, null, hasil.error?.message)
    return hasil.data
  }
  const absensiBulanan = await db.rpc('simpan_karyawan_dengan_tarif_lembur', {
    p_id: null,
    p_nama: 'Absensi Uji Bulanan',
    p_jenis: 'bulanan',
    p_gaji_bulanan: 120000,
    p_hari_kerja_terjadwal: 3,
    p_tarif_lembur_per_jam: 20000,
  })
  const absensiCuti = await db.rpc('simpan_karyawan_dengan_tarif_lembur', {
    p_id: null,
    p_nama: 'Absensi Uji Cuti',
    p_jenis: 'bulanan',
    p_gaji_bulanan: 90000,
    p_hari_kerja_terjadwal: 2,
    p_tarif_lembur_per_jam: 15000,
  })
  assert.equal(absensiBulanan.error, null, absensiBulanan.error?.message)
  assert.equal(absensiCuti.error, null, absensiCuti.error?.message)
  await catatAbsensi('01', [
    { nama: 'Absensi Uji Bulanan', status: 'hadir', jam_lembur: 1.5 },
    { nama: 'Absensi Uji Cuti', status: 'hadir' },
  ])
  await catatAbsensi('02', [
    { nama: 'Absensi Uji Bulanan', status: 'tanpa_upah', keterangan: 'Tidak masuk tanpa upah', jam_lembur: 2 },
  ])
  await catatAbsensi('03', [
    { nama: 'Absensi Uji Bulanan', status: 'izin_dibayar', keterangan: 'Izin keluarga' },
    { nama: 'Absensi Uji Cuti', status: 'izin_dibayar', keterangan: 'Cuti' },
  ])
  await catatAbsensi('30', [
    { nama: 'Absensi Uji Bulanan', status: 'tanpa_upah', keterangan: 'Di luar periode', jam_lembur: 7 },
  ])
  await catatAbsensi('04', [
    { nama: 'Absensi Uji Bulanan', status: 'tanpa_upah', keterangan: 'Di luar periode' },
  ])
  const dataAbsensi = await db
    .from('absensi_karyawan')
    .select('nama,tanggal,status')
    .eq('pemilik', 'demo-admin')
    .gte('tanggal', '2099-12-01')
    .lte('tanggal', '2099-12-03')
    .order('tanggal')
  assert.equal(dataAbsensi.error, null, dataAbsensi.error?.message)
  assert.equal(dataAbsensi.data.length, 5, 'tanggal awal dan akhir dihitung, catatan di luar periode tidak ikut')
  const gajiDenganAbsensi = await db.rpc('catat_gaji_operasional_dengan_absensi_banyak', {
    p_tanggal: tanggal,
    p_periode_mulai: '2099-12-01',
    p_periode_selesai: '2099-12-03',
    p_baris: [
      { nama: 'Absensi Uji Bulanan', gaji_pokok: 120000, hari_kerja_terjadwal: 3 },
      { nama: 'Absensi Uji Cuti', gaji_pokok: 90000, hari_kerja_terjadwal: 2 },
    ],
  })
  assert.equal(gajiDenganAbsensi.error, null, gajiDenganAbsensi.error?.message)
  assert.deepEqual(gajiDenganAbsensi.data.map((baris) => baris.nilai), [150000, 90000])
  assert.equal(gajiDenganAbsensi.data[0].hari_tanpa_upah, 1)
  assert.equal(gajiDenganAbsensi.data[1].hari_tanpa_upah, 0, 'izin dibayar tidak mengurangi gaji')
  assert.equal(gajiDenganAbsensi.data[0].periode_gaji_mulai, '2099-12-01')
  assert.equal(gajiDenganAbsensi.data[0].jam_lembur, 3.5)
  assert.equal(gajiDenganAbsensi.data[0].nominal_lembur, 70000)
  assert.deepEqual(gajiDenganAbsensi.data[0].rincian_lembur, [
    { tanggal: '2099-12-01', jam_lembur: 1.5, nominal_lembur: 30000 },
    { tanggal: '2099-12-02', jam_lembur: 2, nominal_lembur: 40000 },
  ])
  const catatBiayaKaryawanUji = async (jenis, nama, nilai) => {
    const hasil = await db.rpc('catat_biaya_operasional', {
      p_jenis: jenis,
      p_keterangan: nama,
      p_tanggal: '2099-12-01',
      p_nilai: nilai,
    })
    assert.equal(hasil.error, null, hasil.error?.message)
  }
  await catatBiayaKaryawanUji('reward_masa_kerja', 'Absensi Uji Bulanan', 70093.6)
  await catatBiayaKaryawanUji('tunjangan_divisi', 'Absensi Uji Bulanan', 70093.6)
  await catatBiayaKaryawanUji('reward_kinerja', 'Absensi Uji Bulanan', 180000)
  await catatBiayaKaryawanUji('bonus_karyawan', 'Absensi Uji Bulanan', 50000)
  await catatBiayaKaryawanUji('potongan_karyawan', 'Absensi Uji Bulanan', 100000)
  await catatBiayaKaryawanUji('reward_kinerja', 'Orang Lain', 99999)
  const absensiUjiGaji = await db
    .from('absensi_karyawan')
    .select('nama,tanggal,status,jam_lembur,nominal_lembur,setengah_hari')
    .eq('pemilik', 'demo-admin')
    .gte('tanggal', '2099-12-01')
    .lte('tanggal', '2099-12-03')
  assert.equal(absensiUjiGaji.error, null, absensiUjiGaji.error?.message)
  const biayaUjiGaji = await db
    .from('biaya_operasional')
    .select('jenis,keterangan,tanggal,nilai,jenis_potongan')
    .eq('pemilik', 'demo-admin')
  assert.equal(biayaUjiGaji.error, null, biayaUjiGaji.error?.message)
  const ringkasUji = ringkasanGajiKaryawan(
    { nama: 'Absensi Uji Bulanan', jenis: 'bulanan', gaji_bulanan: 120000, hari_kerja_terjadwal: 3 },
    absensiUjiGaji.data,
    biayaUjiGaji.data,
    '2099-12-01',
    '2099-12-03',
  )
  assert.equal(ringkasUji.gajiKotor, 80000)
  assert.equal(ringkasUji.potonganAbsensi, 40000)
  assert.equal(ringkasUji.lembur, 70000)
  assert.equal(ringkasUji.gajiDibayar, 150000)
  assert.equal(ringkasUji.gajiTercatat, 150000)
  assert.equal(ringkasUji.rewardMasaKerja, 70093.6)
  assert.equal(ringkasUji.tunjanganDivisi, 70093.6)
  assert.equal(ringkasUji.rewardKinerja, 180000)
  assert.equal(ringkasUji.bonus, 50000)
  assert.equal(ringkasUji.potongan, 100000)
  assert.deepEqual(ringkasUji.rincianPotongan, [
    { tanggal: '2099-12-01', nilai: 100000, jenis: 'lainnya' },
  ])
  assert.deepEqual(ringkasUji.potonganPerJenis, [
    { jenis: 'lainnya', label: 'Potongan lain', nilai: 100000 },
  ])
  assert.equal(
    ringkasUji.totalDiterima,
    420187.2,
    'slip memakai gaji dibayar dari absensi dan tidak menjumlah gaji tercatat dua kali',
  )
  const potonganKasbon = await db.rpc('catat_potongan_karyawan', {
    p_jenis_potongan: 'kasbon',
    p_keterangan: 'Absensi Uji Bulanan',
    p_tanggal: '2099-12-02',
    p_nilai: 25000,
  })
  assert.equal(potonganKasbon.error, null, potonganKasbon.error?.message)
  assert.equal(potonganKasbon.data.jenis, 'potongan_karyawan')
  assert.equal(potonganKasbon.data.jenis_potongan, 'kasbon')
  assert.equal(potonganKasbon.data.nilai, 25000)
  const potonganRokok = await db.rpc('catat_potongan_karyawan', {
    p_jenis_potongan: 'rokok',
    p_keterangan: 'Absensi Uji Bulanan',
    p_tanggal: '2099-12-03',
    p_nilai: 30000,
    p_periode_mulai: '2099-12-01',
    p_periode_selesai: '2099-12-03',
  })
  assert.equal(potonganRokok.error, null, potonganRokok.error?.message)
  assert.equal(potonganRokok.data.jenis_potongan, 'rokok')
  assert.equal(potonganRokok.data.periode_mulai, '2099-12-01')
  const potonganJenisSalah = await db.rpc('catat_potongan_karyawan', {
    p_jenis_potongan: 'denda',
    p_keterangan: 'Absensi Uji Bulanan',
    p_tanggal: '2099-12-03',
    p_nilai: 1000,
  })
  assert.match(potonganJenisSalah.error?.message ?? '', /Jenis potongan karyawan tidak dikenal/)
  const biayaUjiPotongan = await db
    .from('biaya_operasional')
    .select('jenis,keterangan,tanggal,nilai,jenis_potongan')
    .eq('pemilik', 'demo-admin')
  assert.equal(biayaUjiPotongan.error, null, biayaUjiPotongan.error?.message)
  const ringkasUjiPotongan = ringkasanGajiKaryawan(
    { nama: 'Absensi Uji Bulanan', jenis: 'bulanan', gaji_bulanan: 120000, hari_kerja_terjadwal: 3 },
    absensiUjiGaji.data,
    biayaUjiPotongan.data,
    '2099-12-01',
    '2099-12-03',
  )
  assert.deepEqual(ringkasUjiPotongan.potonganPerJenis, [
    { jenis: 'kasbon', label: 'Kasbon', nilai: 25000 },
    { jenis: 'rokok', label: 'Rokok', nilai: 30000 },
    { jenis: 'lainnya', label: 'Potongan lain', nilai: 100000 },
  ])
  assert.equal(ringkasUjiPotongan.potongan, 155000)
  assert.equal(ringkasUjiPotongan.totalDiterima?.toFixed(2), '365187.20')
  const gajiAbsensiTidakCocok = await db.rpc('catat_gaji_operasional_dengan_absensi_banyak', {
    p_tanggal: tanggal,
    p_periode_mulai: '2099-12-01',
    p_periode_selesai: '2099-12-03',
    p_baris: [
      { nama: 'Absensi Batch Valid', gaji_pokok: 1000, hari_kerja_terjadwal: 1 },
      { nama: 'Absensi Uji Bulanan', gaji_pokok: 1000, hari_kerja_terjadwal: 4 },
    ],
  })
  assert.match(gajiAbsensiTidakCocok.error?.message ?? '', /tidak cocok/)
  assert.equal(
    (await daftarBiaya()).filter((baris) => baris.keterangan === 'Absensi Batch Valid').length,
    0,
    'gaji valid tidak tersimpan saat jumlah absensi baris lain tidak cocok',
  )
  const absensiTidakValid = await db.rpc('catat_absensi_karyawan_banyak', {
    p_tanggal: tanggal,
    p_baris: [
      { nama: 'Absensi Status Salah', status: 'tidak_dikenal' },
      { nama: 'Absensi Jangan Simpan', status: 'hadir' },
    ],
  })
  assert.match(absensiTidakValid.error?.message ?? '', /Status absensi/)
  const absensiParsial = await db.from('absensi_karyawan').select('*').eq('nama', 'Absensi Jangan Simpan')
  assert.equal(absensiParsial.data.length, 0, 'baris valid tidak ikut tersimpan ketika satu status batch salah')
  const absensiDuplikat = await db.rpc('catat_absensi_karyawan_banyak', {
    p_tanggal: '2099-12-01',
    p_baris: [
      { nama: 'Absensi Uji Bulanan', status: 'hadir' },
      { nama: 'absensi uji bulanan', status: 'tanpa_upah' },
    ],
  })
  assert.match(absensiDuplikat.error?.message ?? '', /lebih dari sekali/)
  const absensiTersimpan = await db
    .from('absensi_karyawan')
    .select('nama,tanggal,status')
    .eq('nama', 'Absensi Uji Bulanan')
    .eq('tanggal', '2099-12-01')
  assert.equal(absensiTersimpan.data.length, 1, 'satu karyawan hanya satu baris per tanggal')
  const daftarBiayaAkhir = await daftarBiaya()
  assert.equal(
    daftarBiayaAkhir.filter((baris) => baris.jenis === 'gaji_karyawan' && baris.keterangan.startsWith('Absensi Uji')).length,
    2,
    'gaji bulanan hanya menghasilkan satu catatan per karyawan',
  )
  assert.equal(
    daftarBiayaAkhir.filter((baris) => baris.jenis === 'gaji_borongan' && baris.keterangan === 'Pekerjaan jahit').length,
    1,
    'gaji borongan tetap pada jenis biaya terpisah',
  )
} finally {
  await server.close()
}

// Uji perhitungan otomatis borongan, harian, dan campuran dari absensi.
const pegawaiBoronganUji = { nama: 'Borongan Uji', jenis: 'borongan', gaji_bulanan: null, hari_kerja_terjadwal: null, gaji_harian: null }
const ringkasBoronganAbsensi = ringkasanGajiKaryawan(
  pegawaiBoronganUji,
  [
    {
      nama: 'Borongan Uji',
      tanggal: '2027-04-10',
      status: 'hadir',
      jam_lembur: 0,
      nominal_lembur: 0,
      setengah_hari: false,
      jenis_hari: 'borongan',
      borongan_item: [
        { hargaId: null, namaBarang: 'Barang A', harga: 1000, jumlah: 3 },
        { hargaId: null, namaBarang: 'Barang B', harga: 2000, jumlah: 2 },
      ],
    },
  ],
  [],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasBoronganAbsensi.upahTerakumulasi, 7000, 'upah borongan terkumpul dari absensi')
assert.equal(ringkasBoronganAbsensi.totalDiterima, 7000, 'total diterima borongan memakai upah terkumpul')

const pegawaiHarianUji = { nama: 'Harian Uji', jenis: 'harian', gaji_bulanan: null, hari_kerja_terjadwal: null, gaji_harian: 15000 }
const ringkasHarianAbsensi = ringkasanGajiKaryawan(
  pegawaiHarianUji,
  [
    { nama: 'Harian Uji', tanggal: '2027-04-10', status: 'hadir', jam_lembur: 0, nominal_lembur: 0, setengah_hari: false },
    { nama: 'Harian Uji', tanggal: '2027-04-11', status: 'hadir', jam_lembur: 0, nominal_lembur: 0, setengah_hari: true },
    { nama: 'Harian Uji', tanggal: '2027-04-12', status: 'izin_dibayar', jam_lembur: 0, nominal_lembur: 0, setengah_hari: false },
  ],
  [],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasHarianAbsensi.upahTerakumulasi, 37500, 'upah harian terkumpul termasuk setengah hari dan izin dibayar')
assert.equal(ringkasHarianAbsensi.totalDiterima, 37500, 'total diterima harian memakai upah terkumpul')

const pegawaiCampuranUji = { nama: 'Campuran Uji', jenis: 'campuran', gaji_bulanan: null, hari_kerja_terjadwal: null, gaji_harian: 12000 }
const ringkasCampuranAbsensi = ringkasanGajiKaryawan(
  pegawaiCampuranUji,
  [
    {
      nama: 'Campuran Uji',
      tanggal: '2027-04-10',
      status: 'hadir',
      jam_lembur: 0,
      nominal_lembur: 0,
      setengah_hari: false,
      jenis_hari: 'borongan',
      borongan_item: [{ hargaId: null, namaBarang: 'Barang C', harga: 5000, jumlah: 1 }],
    },
    { nama: 'Campuran Uji', tanggal: '2027-04-11', status: 'hadir', jam_lembur: 0, nominal_lembur: 0, setengah_hari: false },
    { nama: 'Campuran Uji', tanggal: '2027-04-12', status: 'izin_dibayar', jam_lembur: 0, nominal_lembur: 0, setengah_hari: false },
  ],
  [],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasCampuranAbsensi.upahTerakumulasi, 29000, 'upah campuran menggabungkan borongan dan harian')
assert.equal(ringkasCampuranAbsensi.totalDiterima, 29000, 'total diterima campuran memakai upah terkumpul')

// Guard terhadap double counting bila catatan lama Biaya Operasional masih ada.
const ringkasDoubleUji = ringkasanGajiKaryawan(
  pegawaiBoronganUji,
  [
    {
      nama: 'Borongan Uji',
      tanggal: '2027-04-10',
      status: 'hadir',
      jam_lembur: 0,
      nominal_lembur: 0,
      setengah_hari: false,
      jenis_hari: 'borongan',
      borongan_item: [{ hargaId: null, namaBarang: 'Barang A', harga: 1000, jumlah: 3 }],
    },
  ],
  [{ jenis: 'gaji_borongan', keterangan: 'Borongan Uji', tanggal: '2027-04-10', nilai: 3000 }],
  '2027-04-01',
  '2027-04-30',
)
assert.equal(ringkasDoubleUji.gajiTercatat, 3000, 'catatan lama tetap terbaca')
assert.equal(ringkasDoubleUji.upahTerakumulasi, 3000, 'upah terkumpul dari absensi tetap terhitung')
assert.equal(ringkasDoubleUji.totalDiterima, 3000, 'total diterima tidak menggandakan upah terkumpul bila catatan lama sudah ada')

console.log('LULUS: kategori, validasi, total, proration, periode penggunaan, rincian dan slip gaji, reward otomatis dari pool bulanan, demo atomik, persistensi, dan layout responsif.')
