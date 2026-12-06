# Audit Sistem Namu Store

**Tanggal:** 21 November 2026, dipindai ulang 4 Desember 2026
**Versi kode yang diaudit:** 0.3.9 (migrasi terakhir `0038_penyesuaian_stok_barang_jadi.sql`)
**Versi saat scan ulang:** 0.4.5 (migrasi terakhir `0068_absensi_kolektif_tarif_lembur.sql`). Hasilnya di §8.
**Sifat tugas:** audit + analisa + perbaikan bug. Tidak menambah fitur poin 13–24.
**Rujukan:** `penjelasan-revisi-sistem.md` (24 poin klien), `CATATAN-PROYEK.md`, `HANDOFF.md`, `AGENTS.md`.

---

## 1. Cara audit ini dikerjakan

1. Membaca dokumen acuan: `penjelasan-revisi-sistem.md` (24 poin), `CATATAN-PROYEK.md`, `HANDOFF.md`, `AGENTS.md`.
2. Membaca kode alur utama sampai ke handler dan pemanggilan RPC-nya:
   `App.tsx`, `pages/Produksi.tsx` (3.811 baris), `pages/DataPengiriman.tsx`, `pages/DataReturn.tsx`,
   `pages/DataRejeck.tsx`, `pages/InputBarangJadi.tsx`, `pages/LaporanOmset.tsx`,
   `pages/LaporanPembelian.tsx`, `pages/LaporanKeluar.tsx`, `components/TambahStok.tsx`,
   `lib/hpp.ts`, `lib/format.ts`, `lib/urut.ts`, `lib/mode.ts`, `lib/supabase.ts`,
   `lib/demo.ts` (3.437 baris), dan migrasi `0034` + `0038`.
3. Mencocokkan setiap tombol/aksi UI dengan satu jalur data: RPC database **dan** tiruannya di emulator demo.
4. Menjalankan pemeriksaan yang tersedia untuk perubahan yang dibuat (lihat §5).

Yang **tidak** dikerjakan pada audit ini: klik manual seluruh layar, smoke Electron penuh, dan uji ke Supabase produksi.
Batas itu ditulis di §7 supaya tidak ada klaim berlebih.

---

## 2. Peta aplikasi: menu, tombol, dan alur data

Satu alur besar: **barang masuk → diolah bertingkat → jadi barang → dikirim → return/rejeck**.
Semua angka stok diturunkan dari catatan, tidak ada kolom stok yang diketik operator.

### 2.1 Kerangka (`App.tsx`)

| Bagian | Tombol / aksi | Yang terjadi |
|---|---|---|
| Layar masuk | **Masuk** | `auth.signInWithPassword`, lalu baca `profil`. |
| | **Buat akun** | `auth.signUp`; akun tanpa sesi diminta konfirmasi email. |
| | **Daftarkan akun** | RPC `klaim_akun` (kode pemilik = admin pertama, selain itu staff menunggu). |
| | **Periksa lagi** | Baca ulang `profil` saat akun belum aktif. |
| | **Coba demo tanpa akun** | `mulaiDemo()`, sesi palsu `demo-admin`, data lokal. |
| Menu samping | 8 tombol halaman | Urutan: Daftar Bahan, Produksi, Data Pengiriman, Data Return, Laporan Omset, Laporan Pembelian, Barang Keluar, Data Rejeck Bahan. |
| Banner demo | **Reset data**, **Keluar demo** | Hapus `namu-demo-v2` + `window.namuDemo.reset()`, atau kembali ke layar masuk. |
| Kaki menu | **Keluar** | `auth.signOut`. |
| Pengaman | `pakaiHariIni()` | Tanggal kepala halaman berganti tiap 60 detik. |

### 2.2 Daftar Bahan (`DaftarBahan.tsx` + 3 halaman)

Tiga tab, satu buku besar per jenis: **Input Bahan Barang**, **Input Bahan Packing**, **Input Barang Jadi**.

- **Input Bahan Barang / Packing**: tambah & ubah barang, kategori, cara pakai (*per produk* / *per kemasan*),
  isi per kemasan, potongan lain, centang penggunaan (P1/P2/P3/Template Packing), kotak cari (mulai 2 huruf),
  urut klik-judul + tombol **No.**, total aset di kaki tabel, tombol **Tambah stok** (komponen `TambahStok`).
- **Tambah stok**: cari barang → jumlah datang → harga beli → tanggal. RPC `tambah_stok_bahan` / `tambah_stok_packing`
  membuat **lapisan** baru (HPP per kedatangan). Stok lama tidak berubah harga.
- **Input Barang Jadi**: nota banyak baris (`simpan_barang_beli_banyak`), ubah barang (`simpan_barang_beli`),
  ringkasan modal/nilai jual/untung, riwayat pembelian per tanggal.

### 2.3 Produksi (`Produksi.tsx`) — enam tab

| Tab | Jenis template | Isi yang boleh | Aksi utama |
|---|---|---|---|
| Proses Barang 1 | `setengah` | bahan (+ packing menurut migrasi 0034) | buat/ubah/hapus template, susun komposisi |
| Proses Barang 2 | `setengah2` | bahan, packing, hasil P1 | idem |
| Proses Barang 3 | `setengah3` | bahan, packing, hasil P2, barang jadi beli | idem |
| Template Barang | `jadi` | bahan, packing, hasil P3, barang jadi beli | idem |
| Catat produksi | — | satu baris per produk, **Tambah baris**, simpan sekali | RPC `catat_produksi` per baris |
| Stok barang | — | segmen Semua/jadi/½ jadi, dasar nilai modal/jual, cari, **Penyesuaian stok (SO)**, riwayat harian | RPC `tambah_stok_barang_jadi` |

Rincian yang diverifikasi di kode:

- HPP di layar dan HPP yang disimpan memakai jalur berbeda yang sengaja dibuat sama hasilnya:
  `biayaDari()` (pecahan asli) untuk tampilan, `perluDari()` + pembulatan 3 desimal untuk yang disimpan.
- Pratinjau Catat produksi menghitung `perlu`, `sisa`, `kurang` per baris, dan tombol **Simpan catatan** mati
  kalau ada baris yang kurang stok, jumlah bukan bilangan bulat, atau harga jual tidak sah.
- Kalau satu baris gagal di tengah simpan, baris yang sudah masuk dilepas dari form supaya tidak tersimpan dua kali.
- Pindah tab wizard membatalkan draf dengan pesan (jenis template mengikuti tab).
- Penjaga siklus ada di UI (`kandidatKomponen` menyaring `ubahT` + turunannya) dan di database.

### 2.4 Data Pengiriman (`DataPengiriman.tsx` + `FormatPaket.tsx`)

- **Template Paket**: nama + muat (berapa barang per paket) + bagian packing. Dipakai menghitung bekal kirim.
- **Daftar Kirim**: kalender 7 hari, **Tambah baris**, **Tambah varian**, **Salin paket**, **Buang**,
  isi jumlah + paket + pembeli + sisa paket kedua (demo), **Simpan**, **Hapus** (dua kali tekan),
  tombol **Return** melompat ke Data Return dengan kiriman terpilih.
- RPC: `catat_pengiriman`, `ubah_pengiriman`, `hapus_pengiriman`. Isi paket dikirim sebagai muatan per baris;
  `pembeli` + `template` unik per hari (dicek di UI dan database).
- Bekal packing dibekukan di `pengiriman_barang.hpp_total` saat kirim (`fun.isi_hpp_kirim`).

### 2.5 Data Return (`DataReturn.tsx`) dan Data Rejeck (`DataRejeck.tsx`)

- **Return**: pilih kiriman → jumlah kembali → komposisi produk digelar sampai ke bahan (½ jadi ditelusuri
  berlapis, maksimal 10 tingkat) → tiap bahan diberi tindakan **stok / buang / perbaiki** → RPC `catat_return`.
  Hapus return: `hapus_return` (stok dan rugi rejeck dikembalikan).
- **Rejeck**: hanya bahan. Bisa per satuan beli atau per biji (butuh takaran `isi_per_kemasan`,
  bisa disimpan permanen atau "pakai sekali ini saja"). RPC `catat_rejeck`, `ubah_rejeck`, `hapus_rejeck`.

### 2.6 Tiga laporan

- **Laporan Omset**: kiriman per hari → omset (harga jual × jumlah), HPP beku dari baris kirim, untung.
  Tanda `*` kalau ada produk yang harga jualnya belum diisi.
- **Laporan Pembelian**: `lapisan_bahan` + `lapisan_packing` per periode, kelompok hari/minggu (mulai Senin)/bulan.
- **Barang Keluar**: satu daftar semua stok yang berkurang dari kiriman, produksi (bahan/packing/½ jadi),
  dan rejeck. Nilai bekal packing dibagi proporsional dari `hpp_total` yang dibekukan.

### 2.7 Stock opname (poin 12) — batas yang benar-benar terpasang

- Tabel `penyesuaian_stok_barang` (0038): `jumlah` bertanda, `harga`, `nilai = jumlah × harga`, tanggal, pencatat.
- RPC `tambah_stok_barang_jadi`: menolak jumlah 0, harga minus, barang yang bukan milik akun, dan penyesuaian
  yang membuat stok minus. Tidak menimpa stok — `v_barang_jadi` yang menjumlahkan.
- UI: form di tab **Stok barang** + tabel riwayat SO per periode + total nominal SO.
- Emulator demo: **sebelum audit ini tidak ada sama sekali** (lihat B1).

---

## 3. Aturan hitung yang dibaca dari kode (jangan diubah tanpa keputusan)

1. Stok barang jadi = produksi (`sumber='buat'`) + masuk (`sumber='beli'`) − kirim − terpakai ½ jadi ± penyesuaian SO ± rejeck + return yang masuk stok. Rejeck dan return masuk rumus sejak `0056` dan `0057`.
2. Stok bahan/packing = jumlah lapisan tersisa; pemakaian memotong lapisan tertua lebih dulu.
3. HPP bertingkat: HPP ½ jadi dari produksi terakhirnya; kalau belum pernah, dari perkiraan resep; ada penjaga siklus.
4. Bekal packing dibekukan saat kirim, bukan dihitung dengan harga hari ini.
5. SO tidak menimpa stok; ia baris catatan dengan nominal rupiah.

---

## 4. Temuan bug

Tingkat: **T** = tinggi (fitur tidak bisa dipakai), **S** = sedang (angka/laporan bisa salah atau fitur setengah jalan), **R** = rendah (kenyamanan/penjagaan).

| # | Tingkat | Temuan | Bukti | Status |
|---|---|---|---|---|
| B1 | **T** | Di mode demo, tombol **Catat SO** selalu gagal: emulator tidak punya fungsi `tambah_stok_barang_jadi`, tabel `penyesuaian_stok_barang` tidak terdaftar, dan `v_barang_jadi`/`v_stok_harian` demo tidak menghitung penyesuaian. Artinya poin 12 tidak bisa dipakai atau diuji di exe demo. | `app/src/lib/demo.ts` — `jalankanRpc`, `tabelData`, `simpanDemo`, `barangJadi`, `stokHarian` | **DIPERBAIKI** |
| B2 | S | Tab **Stok barang → Keluar-masuk barang per hari** tidak memilih kolom `penyesuaian` dari `v_stok_harian`. Hari yang hanya punya SO tampil sebagai baris penuh tanda `—`, dan total periode tidak memuat SO. | `0038` (view punya kolom `penyesuaian`), `Produksi.tsx` (`type StokHarian`, select `v_stok_harian`) | **DIPERBAIKI** |
| B3 | S | Proses Barang 1 tidak menampilkan pemilih **bahan packing** di wizard, padahal migrasi 0034 menyatakan P1 = bahan + packing, dan pesan validasi P1 sendiri berbunyi “Centang bahan atau packing”. Akibatnya ½ jadi yang sudah termasuk dus/lakban tidak bisa disusun. | `Produksi.tsx:2398` (`jenisTab !== 'setengah' && …`), `0034` baris 5, `CATATAN-PROYEK.md` §3.2 | **DIPERBAIKI**: pemilih packing kini tampil di semua tab; hanya pemilih komponen ½ jadi yang tetap disembunyikan di P1 |
| B4 | S | Omset di **Laporan Omset** memakai `template.harga_jual` **saat ini**, bukan harga saat barang dikirim. Menaikkan harga jual hari ini ikut mengubah omset dan untung periode lama, sedangkan HPP-nya tetap beku. | `LaporanOmset.tsx:85`; `0017` tabel `pengiriman_barang` tidak punya kolom `harga_jual` | **DIPERBAIKI** di luar audit ini: kolom `harga_jual` dibekukan saat kirim oleh `0053_faktur_pengiriman.sql` |
| B5 | S | **Barang Keluar** tidak memuat penyesuaian SO sama sekali (hanya kiriman, produksi, rejeck), padahal `CATATAN-PROYEK.md` §3.7 mengklaim “penyesuaian SO negatif” ikut. Laporan keluar jadi tidak menangkap SO minus maupun plus. | `LaporanKeluar.tsx:160` dst. (tidak ada `penyesuaian_stok_barang`) | **DIPERBAIKI** |
| B6 | R | Riwayat SO hanya bisa ditambah. Tidak ada tombol ubah/hapus di UI, padahal tabel dan policy-nya mengizinkan keduanya. Salah input SO = stok dan nominal permanen. | `Produksi.tsx` (hanya `simpanSo`), `0038` (policy update/delete ada) | **DIPERBAIKI** |
| B7 | R | Form SO tidak mengirim `p_catatan` walau RPC menerimanya, jadi kolom catatan SO tidak pernah terisi. | `Produksi.tsx` `simpanSo` vs `0038` parameter `p_catatan` | **DIPERBAIKI** |
| B8 | R | **Laporan Pembelian** baru memuat bahan dan packing; pembelian barang jadi belum masuk (batas ini sudah tertulis di dokumen, bukan regresi). Setelah poin 12, pembelian barang jadi makin sering dipakai, jadi selisih ini makin terasa. | `LaporanPembelian.tsx` (hanya `lapisan_bahan`/`lapisan_packing`) | Sesuai dokumen, perlu keputusan |
| B9 | S | Wizard Proses Barang 3 menawarkan **barang jadi hasil produksi sendiri** sebagai komponen, padahal `fun.jaga_komposisi_template()` menolaknya. Pilihan itu berujung galat saat komposisi disimpan. | `Produksi.tsx` `kandidatKomponen` (`daftarJadi` di cabang `setengah3`), `0040` baris 52–56 | **DIPERBAIKI**: kandidat P3 kini hanya hasil P2 dan barang jadi beli, sama seperti trigger |
| B10 | S | Centang **Penggunaan barang** (P1/P2/P3/Template Packing) hanya ada di mode demo. Di mode asli kolom `pakai_p1`, `pakai_p2`, `pakai_p3`, `pakai_template_kemasan` tidak ada di tabel `bahan`, form tidak mengirimnya, dan daftar bahan di wizard tidak menyaringnya. Artinya poin 5 baru berlaku di demo; di aplikasi asli bahan tetap muncul di semua tingkat dan bahan yang dipakai sebagai packing masih perlu entri terpisah. | `InputBahanBarang.tsx` (`{DEMO && (` pada fieldset, select tanpa kolom `pakai_*`), `Produksi.tsx` (`!DEMO ||`), `FormatPaket.tsx` (`DEMO ? bahan : []`), pemeriksaan produksi: tidak ada kolom `pakai%` di tabel `bahan` | **DIPERBAIKI** di luar audit ini: kolom `pakai_p1`, `pakai_p2`, `pakai_p3`, dan penanda template packing ditambahkan oleh `0043_penggunaan_bahan.sql` |

### Catatan pola (akar masalahnya)

Emulator mode demo adalah **implementasi kedua** dari seluruh RPC database. Setiap fitur baru wajib ditulis dua kali:
sekali di migrasi, sekali di `demo.ts`. Poin 12 membuktikan risikonya: migrasi 0038 selesai, UI selesai,
tapi jalur demo ketinggalan sehingga fiturnya mati di tempat yang justru dipakai untuk menguji.

---

## 5. Perbaikan yang dilakukan

Semua perubahan ada di `app/src/lib/demo.ts`:

1. Tabel `penyesuaian_stok_barang` didaftarkan di `tabelData()` dan di `SimpananDemo`.
2. Catatan SO disimpan & dipulihkan lewat `localStorage` (`simpanDemo` + blok pemulihan), jadi tidak hilang saat aplikasi ditutup.
3. `barangJadi()` menjumlahkan penyesuaian ke `stok` dan menyertakan kolom `penyesuaian`, sama seperti `v_barang_jadi` 0038.
4. `stokHarian()` memuat baris penyesuaian pada tanggalnya.
5. Pemeriksaan stok di `catatProduksi()` ikut menghitung penyesuaian, supaya stok hasil SO bisa dipakai dan SO minus tidak bisa “dilewati” dengan memproduksi.
6. RPC `tambah_stok_barang_jadi` ditiru: tolak jumlah bukan bilangan bulat, jumlah 0, harga minus, barang tidak ada, dan penyesuaian yang membuat stok minus; simpan `nilai = jumlah × harga`.

**Bukti (probe sementara, 11 pemeriksaan, semua LULUS, lalu berkas probe dihapus):**

```
LULUS ada barang dengan stok > 2 — Celengan Kaleng=53
LULUS SO minus diterima
LULUS stok berkurang 2 — 53 -> 51
LULUS kolom penyesuaian terisi — -2
LULUS catatan SO tersimpan dengan nominal — nilai -2000
LULUS v_stok_harian memuat penyesuaian — [["2026-11-21",-2], …]
LULUS SO nol ditolak — Jumlah penyesuaian tidak boleh nol.
LULUS SO sampai minus ditolak — Stok "Celengan Kaleng" tinggal 51, …
LULUS SO pecahan ditolak — Jumlah penyesuaian harus angka utuh.
LULUS SO plus diterima
LULUS stok naik 4 dari angka terakhir — 55
```

Pemeriksaan lain yang dijalankan:

| Perintah | Hasil |
|---|---|
| `npx tsc --noEmit` (dari `app/`) | Lulus, tanpa keluaran galat |
| `node scripts/cek-seed-demo.mjs` | `SEMUA LULUS` (seed demo tidak berubah; SO mulai dari kosong) |
| `npm run build:demo` lalu `node scripts/uji-desktop.mjs --demo` (dari `app/`) | Lulus, exit 0. Smoke membaca header tabel harian `No.|Tanggal|Produk|Masuk (beli)|Diproduksi|Dikirim|Terpakai|Penyesuaian SO`, kaki tabel 6 sel, dan baris ½ jadi 3 tetap 15 produksi / 6 terpakai / 0 SO |

### 5.1 B5 — SO masuk Barang Keluar

`LaporanKeluar.tsx` membaca `penyesuaian_stok_barang` (`tanggal,template_id,jumlah,nilai`) dan menambah jenis
**Penyesuaian SO**: jumlah bertanda, nilai dari kolom `nilai`, nama dari daftar template. Jenis ini ikut chip
hitungan, sub-judul, dan keterangan angka “Nilai barang keluar”. Kalau tabelnya belum ada (migrasi 0038 belum
terpasang), hanya baris SO yang hilang; halaman tetap terbuka.

### 5.2 B6/B7 — SO bisa dikoreksi

- Migrasi `0039_ubah_hapus_penyesuaian_stok.sql`: `ubah_penyesuaian_stok_barang` dan
  `hapus_penyesuaian_stok_barang`. Keduanya menghitung stok setelah koreksi (`stok − angka lama + angka baru`)
  dan menolak kalau hasilnya minus; pemilik baris atau admin saja yang boleh.
- Form SO mengirim `p_catatan` dan punya kolom **Catatan (opsional)**. Riwayat SO menampilkan catatannya.
- Tiap baris riwayat punya **Ubah** (mengisi form, barang dikunci karena RPC hanya mengganti jumlah/harga/
  tanggal/catatan) dan **Hapus** dua klik, mengikuti pola hapus kirim di Data Pengiriman.
- Emulator demo meniru kedua RPC (`ubahStokBarangJadi`, `hapusStokBarangJadi`) dengan penjagaan stok minus yang sama.

**Bukti probe sementara (18 pemeriksaan, semua LULUS, lalu berkas probe dihapus):**

```
LULUS SO plus 10 membuat stok 10
LULUS ubah 10 menjadi 4 membuat stok 4
LULUS jumlah, harga, dan catatan ikut berubah — {"jumlah":4,"harga":"1000.00","catatan":"koreksi"}
LULUS ubah ke -1 ditolak karena stok jadi minus
LULUS ubah ke 0 ditolak
LULUS hapus SO 4 mengembalikan stok ke 0
LULUS dua SO plus membuat stok 10
LULUS hapus SO 4 menyisakan stok 6
LULUS hapus SO sampai minus ditolak — Stok tinggal 1, menghapus penyesuaian 6 akan membuatnya minus.
LULUS demo: tambah SO 2 diterima
LULUS demo: ubah 2 menjadi 5 menaikkan stok 3
LULUS demo: catatan koreksi tersimpan
LULUS demo: ubah sampai minus ditolak
LULUS demo: hapus SO mengembalikan stok awal
LULUS demo: riwayat SO kosong lagi
```

Perintah lain: `npm run uji:lokal` 87/87 lulus (migrasi 0040 ikut terpasang), `npm run uji:galat` 25/25 lulus,
`npx tsc --noEmit` bersih, `node scripts/cek-seed-demo.mjs` `SEMUA LULUS`.

---

## 6. Rekomendasi lanjutan (belum dikerjakan, urut manfaat)

### 6.1 B2 — tampilkan SO di tabel harian (sudah dikerjakan)

Kolom **Penyesuaian SO** ditambahkan di ujung tabel harian (sesudah Terpakai) supaya indeks sel yang dipakai
assert smoke lain tidak bergeser. Angkanya bertanda (`+4`, `−2`) dan kolom total periode ikut menjumlahkannya;
kolom ini juga bisa diurutkan seperti kolom lain. Select `v_stok_harian` sekarang memuat `penyesuaian`, dan
ekspektasi daftar kolom di `electron/main.cjs:2772` ikut diperbarui.

### 6.2 B5 — SO masuk ke Barang Keluar (sudah dikerjakan)

SO minus adalah stok keluar dan SO plus adalah stok masuk. Jenis `Penyesuaian SO` sudah ada di
`LaporanKeluar.tsx` dengan nilai dari kolom `nilai` dan jumlah bertanda, jadi klaim `CATATAN-PROYEK.md` §3.7
sekarang benar. Rinciannya di §5.1.

### 6.3 B6/B7 — SO bisa dikoreksi (sudah dikerjakan)

Riwayat SO punya tombol **Ubah** dan **Hapus** lewat RPC baru di migrasi `0039`, dan form mengirim `p_catatan`.
Keduanya menolak koreksi yang membuat stok minus. Rinciannya di §5.2.

### 6.4 B3 — bahan packing di Proses Barang 1

Putuskan dulu: P1 boleh packing (migrasi 0034 + `CATATAN-PROYEK`) atau tidak (semangat `HANDOFF.md` §0).
Kalau boleh, cukup buka blok packing untuk `jenisTab === 'setengah'`; kalau tidak, perbaiki pesan validasi
dan dokumen supaya tidak menjanjikan yang tidak ada.

### 6.5 B4 — bekukan harga jual saat kirim

Butuh migrasi: kolom `harga_jual` di `pengiriman_barang`, diisi RPC kirim dari `template.harga_jual` saat itu,
lalu `LaporanOmset` membaca kolom itu. Ini menyentuh laporan uang, jadi harus dengan persetujuan pemilik.

### 6.6 Poin 13–24

Belum ada yang dikerjakan pada audit ini. Urutan yang paling murah dan tidak menyentuh rumus:

| Poin | Isi | Catatan dari audit |
|---|---|---|
| 22 | Tombol refresh | Paling kecil; cukup muat ulang data per halaman tanpa mengubah perhitungan. |
| 16 | Pengingat stok kurang | Perlu kolom batas minimal per barang (bahan, packing, ½ jadi, barang jadi). |
| 20 | Rejeck semua jenis | `catat_rejeck` sekarang hanya `bahan_id`; ½ jadi/barang jadi butuh RPC dan tabel baru. |
| 13 | Pengeluaran alat packing | Menunggu keputusan: template paket dibuang atau berdampingan. |
| 18/19 | Return dipecah & masuk stok jadi | Menyentuh `catat_return` + tabel return; jangan dikerjakan bersamaan dengan perubahan rumus. |
| 21/24 | Ekspor Excel & cetak | Belum ada infrastruktur cetak/ekspor sama sekali. |
| 9, 14, 15 | Nota input/kirim, sisa stok saat input | Perluasan UI; pola cari + sisa stok sudah ada di `TambahStok` dan pembuat komposisi, tinggal ditiru. |
| 23 | Pisah HPP bahan vs packing, laba kotor/bersih | Perlu definisi pemilik dulu; angkanya sudah tersedia (`hpp_buah` vs `total`). |

---

## 7. Batas audit (yang belum diverifikasi)

1. **Smoke Electron** (`node scripts/uji-desktop.mjs --demo`) dijalankan sesudah B2 dan sesudah B5–B7, exit 0.
   Smoke memeriksa tabel harian stok; layar Barang Keluar dan tombol Ubah/Hapus SO belum diklik manual.
2. **Supabase produksi** tidak disentuh. Migrasi 0033–0038 tetap seperti sebelumnya; `0039` baru ada di repo
   dan belum diterapkan ke produksi.
3. **Klik manual seluruh layar** tidak dilakukan; audit ini berbasis pembacaan kode, bukan pengamatan visual.
4. Layar yang dibaca lebih dalam: Produksi, Data Pengiriman (bagian simpan), Data Return (bagian simpan),
   Data Rejeck (bagian simpan), Input Barang Jadi (bagian simpan), tiga laporan, Tambah Stok, emulator demo.
   Layar yang dibaca lebih ringkas: `FormatPaket`, `InputBahanBarang`, `InputBahanPacking` (bagian form & tabel).
   Temuan tambahan di tiga layar itu masih mungkin ada.

---

## 8. Scan ulang 4 Desember 2026

Audit §1–§7 di atas menggambarkan versi 0.3.9. Sejak itu aplikasi bertambah besar: **12 menu**, **16 halaman**,
dan migrasi sampai **0068**. Bagian ini mencatat hasil pemindaian pada kondisi 0.4.5, bukan mengulang audit lama.

Yang diperiksa: isi kode dan migrasi, kesehatan seluruh pemeriksaan yang tersedia, serta keadaan git.
Yang **tidak** dilakukan: klik manual UI, uji kontensi dua koneksi, dan apa pun yang menyentuh Supabase produksi.

### 8.1 Kesehatan pemeriksaan (semua dijalankan dari `app/`)

| Perintah | Hasil |
|---|---|
| `npx tsc --noEmit` | Lulus, tanpa keluaran (exit 0) |
| `npm run uji:lokal` | **117 uji, 117 lulus, 0 gagal** (exit 0) |
| `npm run uji:galat` | **25 uji, 25 lulus** (exit 0) |
| `node scripts/cek-seed-demo.mjs` | `SEMUA LULUS` (exit 0) |
| 7 uji khusus: `uji-biaya-operasional`, `uji-laporan-gabungan`, `uji-laporan-omset`, `uji-rejeck-rentang`, `uji-return-provenance`, `uji-return-snapshot-demo`, `uji-tutorial-refresh` | Ketujuhnya LULUS, exit 0 |
| `npm run build:demo` | Lulus, 13,12 detik (hanya peringatan ukuran chunk) |
| `node scripts/uji-desktop.mjs --demo` | **`SMOKE_DEMO_OK`**, exit 0; 12 menu, 6 tab produksi, layar sempit `bocor:false` |

Artinya kode, migrasi, emulator demo, dan build demo sehat. Tidak ada regresi yang tertangkap pemeriksaan otomatis.

### 8.2 Status temuan lama

| Temuan | Sekarang | Bukti |
|---|---|---|
| B1, B2, B3, B5, B6, B7, B9 | Tetap **DIPERBAIKI** | perubahan audit 21 Nov masih ada di kode |
| B4 (harga jual tidak beku) | **DIPERBAIKI** | `0053_faktur_pengiriman.sql` menyimpan `harga_jual` saat kirim; `LaporanOmset` membacanya |
| B10 (penanda pakai bahan hanya di demo) | **DIPERBAIKI** | `0043_penggunaan_bahan.sql` menambah `pakai_p1/p2/p3` dan penanda template packing di tabel `bahan` |
| B8 (pembelian barang jadi belum masuk Laporan Pembelian) | **Masih terbuka** | `CATATAN-PROYEK.md` §3.9 menyebut batas ini; `LaporanPembelian.tsx` hanya membaca `lapisan_bahan` dan `lapisan_packing` |

### 8.3 Temuan baru

| # | Tingkat | Temuan | Bukti |
|---|---|---|---|
| S1 | **T** | Seluruh pekerjaan sejak 27 Nov belum masuk git: **19 migrasi `0051`–`0069`**, **4 halaman baru** (`PengeluaranPacking`, `AbsensiKaryawan`, `BiayaOperasional`, `Tutorial`), 9 modul `src/lib`, 7 skrip uji, dan sekitar 30 berkas lain hanya ada di folder kerja. Installer 0.4.5 sudah dirilis, tetapi sumbernya belum tercatat di riwayat. Kalau folder ini rusak, fitur yang sudah dipakai di toko hilang tanpa jejak. | `git log` berhenti di `4c63d00` (versi 0.4.1); `git status` menampilkan berkas-berkas itu sebagai `??`. **DIPERBAIKI pada scan ini**: 71 berkas dicatat di commit `ab39f01` sesudah semua pemeriksaan lulus |
| S2 | R | `.gitignore` belum menutup `.qoder/`, `app/rilis-demo-portabel/` (berisi exe besar), `app/Namu Store Demo.lnk`, dan `system tambahan.docx`. Semuanya muncul sebagai untracked dan mudah ikut ter-commit, padahal `AGENTS.md` melarang folder alat agent, berkas cadangan, dan dokumen biner masuk riwayat. | `git check-ignore` tidak menemukan aturan untuk keempat path itu. **DIPERBAIKI 6 Des 2026**: `.gitignore` kini menutup `.qoder/`, `*.bak-*`, `*.graphify-bak`, `system tambahan.docx`, dan `alat-backup-demo/*.zip`. `app/rilis-demo-portabel/` dan `app/Namu Store Demo.lnk` sudah tidak ada di folder kerja |
| S3 | S | Data contoh demo untuk modul baru kosong: `pengeluaran_packing`, `biaya_operasional`, `absensi_karyawan`, dan `karyawan` mulai dari nol. Operator demo membuka empat menu baru dan melihat halaman kosong, dan seed tidak menguji isinya; yang menguji hanya `uji-*` khusus. | tangkapan `SMOKE_DEMO_PACKING_MANUAL` sebelum simpan: keempat tabel `[]` dan `contoh_operasional_payroll: false` |
| S4 | S | Penerapan migrasi ke Supabase produksi belum dapat dipastikan. Catatan terakhir menyebut `0051`–`0055` terpasang (30 Nov); `0056`–`0068` belum pernah diverifikasi. Installer 0.4.5 yang dipasang ke database setengah jadi akan gagal di Return Urai, rejeck stok, absensi, dan biaya operasional. | `CATATAN-PROYEK.md` §8 dan `penjelasan-revisi-sistem.md` kepala |
| S5 | R | Dokumen audit ini kedaluwarsa sampai scan ini: kepala berkas masih menyebut 0.3.9/`0038`, dan B4/B10 masih berstatus belum padahal sudah ditutup migrasi 0043 dan 0053. | berkas ini sebelum §8 ditulis |

### 8.4 Yang tetap menjadi batas

1. Tidak ada layar yang diklik manual pada scan ini. Bukti UI hanya dari smoke Electron yang berjalan otomatis.
2. Uji kontensi dua koneksi (`for update`, `pg_advisory_xact_lock`) tetap belum dijalankan; PGlite hanya satu koneksi.
3. Status migrasi produksi hanya bisa dipastikan dengan membaca tabel `public.migrasi` lewat jalur resmi, dan itu menulis/membaca database produksi sehingga menunggu izin pemilik.
4. B8 dan poin 17 serta 23 masih menunggu keputusan pemilik, bukan cacat kode.
