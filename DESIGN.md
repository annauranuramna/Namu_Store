# Namu Store — Design Direction (DESIGN.md)

File ini adalah **sumber arah desain** untuk project Namu Store. Setiap AI agent (Qoder, GitHub Copilot, dan lain-lain) **wajib membaca** file ini sebelum mengubah atau menambah UI, lalu menerapkan filter `skills/antislop/SKILL.md` (core) dan skill yang cocok (`antislop-ui`, `antislop-layoutmobile`, `unslop`) di atasnya.

Jangan meniru arah desain dari project lain. Gunakan variabel CSS, class, dan komponen yang sudah ada di bawah ini sebagai referensi tunggal.

---

## 1. Stack dan konteks teknis

- **Framework:** React 19 + TypeScript + Vite + Tailwind CSS v4
- **Desktop:** Electron 45 (`app/electron/`)
- **Font:** `Plus Jakarta Sans Variable` (`@fontsource-variable/plus-jakarta-sans`), fallback `Segoe UI`, `system-ui`, sans-serif
- **Ikon:** `lucide-react` — satu library saja, tidak dicampur dengan library ikon lain (R-04)
- **Backend:** Supabase (`app/src/lib/supabase.ts`), PGlite lokal (`@electric-sql/pglite`)
- **Semua UI custom CSS** di `app/src/index.css` — tidak ada component library UI bawaan (shadcn, MUI, dll.)

---

## 2. Identitas dan personalidad

- **Produk:** Namu Store — aplikasi gudang / stok / produksi untuk toko kecil (bahan, gudang, produksi, bahan baku), desktop-first (mouse + keyboard), ada pengecekan sesekali via layar kecil.
- **Pengguna:** pemilik toko / staff gudang yang buka aplikasi setiap hari.
- **Personalitas:** tenang, andal, fungsional, tidak berlebihan. Alat untuk bekerja, bukan halaman pemasaran.
- **Nuansa:** bersih, teratur, terpercaya, sedikit industri namun ramah.

---

## 3. Palet warna (R-29: maksimal 2–3 warna inti + 1 aksen)

Semua warna didefinisikan sebagai CSS variable di `app/src/index.css` (`@theme` dan `:root`). **Gunakan variabel ini, jangan menulis nilai warna keras (hardcoded hex) di dalam komponen.**

Warna inti:
- `--color-tinta: #101a15` — teks utama (gelap)
- `--color-masuk: #0f6b46` — hijau primer, aksen utama untuk tombol utama dan status aktif
- `--color-keluar: #b0342a` — merah, aksi berbahaya / hapus / peringatan
- `--color-selisih: #96630a` — coklat/oranye gelap, selisih / peringatan halus

Netral (tidak dihitung ke dalam batas 2–3 warna inti):
- `--surat: #edf2ee` — background body
- `--tinta-lembut` — mix tinta 66% + putih (teks sekunder)
- `--tinta-samar` — mix tinta 60% + putih (metadata dan teks sekunder)
- `--garis` — mix tinta 10% + transparan (border halus)
- `--tepi-kaca` — rgba putih 0.72 (border kaca)

Latar halaman memakai satu warna netral. Kisi, grain, dan cahaya radial dihapus agar garis form, tabel, dan panel menjadi petunjuk visual utama (R-07, R-31).

Aksen dipakai pada saat yang tepat saja — tidak menyebar ke setiap tombol, ikon, badge, dan garis sekaligus (R-08, satu aksen sengaja). Hijau primer (`--color-masuk`) untuk tombol utama dan fokus; merah hanya untuk bahaya.

Tambahan warna baru hanya boleh ditambah setelah memperbarui file ini dan menulis satu alasan (R-31).

---

## 4. Tipografi (R-06)

- Font utama: `Plus Jakarta Sans Variable` (sudah diimpor di `main.tsx`), fallback `Segoe UI`, `system-ui`, sans-serif.
- Monospace (`ui-monospace`, `Cascadia Mono`, `SFMono-Regular`, `Consolas`) hanya untuk data kode dan nomor (`className="mono"`), jangan untuk estetika "terminal".
- Semua heading: **sentence case** (jangan uppercase paksa seperti "HOW IT WORKS").
- Ukuran dasar body: `15px`, line-height `1.5`.

Skala ukuran yang sudah ada di project:
| Elemen | Ukuran | Catatan |
|--------|--------|---------|
| H1 halaman (`judul-halaman`) | `clamp(1.65rem, 2.5vw, 2.15rem)` | weight 700, letter-spacing -0.035em |
| H1 layar masuk (`masuk-cerita h1`) | `clamp(2.3rem, 4.2vw, 3.65rem)` | weight 800 |
| H2 section (`bagian-judul`) | `0.92rem` | weight 700, gap ikon 0.45rem |
| H2 form/kartu (`masuk-kartu h2`) | `1.35rem` | weight 750 |
| Teks body | `15px` | line-height 1.5 |
| Keterangan section (`.bagian-sub`) | `0.78rem` | warna `--tinta-lembut`, line-height 1.45 |
| Label input (`.label`) | `0.76rem` | weight 600, warna `--tinta-lembut` |
| Bantuan (`.bantuan`) | `0.75rem` | warna `--tinta-lembut`, line-height 1.45 |
| Eyebrow (`.eyebrow`) | `0.68rem` | weight 700, letter-spacing 0.14em, uppercase |
| Nav label (`.nav-label`) | `0.85rem` | weight 650 |
| Nav sub (`.nav-sub`) | `0.72rem` | weight 500, warna `--tinta-lembut` |
| Angka (`angka`) | inherit | `tabular-nums`, weight 650 |
| Chip (`.chip`) | `0.72rem` | weight 700, border-radius 999px |
| Tombol (`.tombol`) | `0.84rem` | weight 650, line-height 1.1 |

Jangan gunakan huruf besar paksa (uppercase) kecuali eyebrow dan akun-peran yang sudah ada. Jangan gunakan font default AI (Inter / Geist) tanpa alasan tertulis — Plus Jakarta Sans sudah menjadi keputusan desain project ini.

---

## 5. Ukuran ikon (size icon)

Semua ikon berasal dari `lucide-react`. Ukuran yang sudah diterapkan di project — **jangan menambah ukuran ikon baru tanpa alasan:**

| Digunakan di | Ukuran (prop `size`) | Contoh di code |
|--------------|----------------------|----------------|
| Tombol utama login / daftar | `16` | `<LogIn size={16} />`, `<UserPlus size={16} />` |
| Ikon dalam form (`ikon-petak`) | `15` | `<Plus size={15} />`, `<Pencil size={15} />` |
| Ikon aksi tabel (ubah / hapus) | `14` | `<Pencil size={14} />`, `<Trash2 size={14} />` |
| Ikon logout (sidebar) | `14` (desktop), `13` (seluler) | `<LogOut size={14} />` |
| Ikon tanggal di header | `14` | `<CalendarDays size={14} />` |
| Ikon ikon kosong (`kosong-ikon`) | `20` | `<Boxes size={20} />` |
| Ikon navigasi sidebar (`.nav-tombol svg`) | `17` | `<Ikon size={17} />` |
| Loader di tombol | `14`–`16` | `<Loader2 size={14} className="animate-spin" />` |
| Logo lambang merek (`.merek-lambang`) | kotak `2.5rem × 2.5rem`, huruf `N` | — |
| Avatar (`.avatar`) | kotak `2.15rem × 2.15rem` | inisial nama |

Aturan ikon (R-04):
- Gunakan ikon hanya ketika benar-benar relevan dengan isi. Jangan ikon hias di setiap baris.
- Jangan gunakan sparkle / star / magic / lightning / robot sebagai ikon default.
- Satu library ikon saja (lucide-react). Jangan campur dengan ikon lain.
- Ikon dalam tombol selalu disertakan teks label, jangan ikon sendirian tanpa keterangan (kecuali aksi tabel yang sudah pakai `aria-label`).

---

## 6. Spasi / jarak antar objek (gap antar objek)

Spasi adalah struktur, bukan sisa ruang kosong (core Part 3). Gunakan satu skala spasi; bervariasikan dengan sengaja untuk memisah dan menghubungkan (R-05). Jangan padding/margin/gap yang sama di setiap section.

Skala yang sudah ada di project:

| Digunakan di | Nilai | Contoh class / style |
|--------------|-------|----------------------|
| Jarak antar elemen dalam satu kontrol (`ruas`) | `0.35rem` | `gap: 0.35rem` |
| Jarak ikon + teks dalam tombol | `0.45rem` | `.tombol { gap: 0.45rem }` |
| Jarak baris nav (`rail-nav`) | `0.22rem` | `gap: 0.22rem` |
| Jarak ikon + teks nav (`nav-tombol`) | `0.7rem` | `gap: 0.7rem` |
| Jarak antar section halaman (`isi`) | `1.1rem` | `gap: 1.1rem` |
| Jarak antar section sidebar (`rail`) | `0.9rem` | `gap: 0.9rem` |
| Jarak luar aplikasi (`app-shell`) | `1.25rem` | `gap: 1.25rem` |
| Jarak dalam form grid | `3.5` (Tailwind) | `grid gap-3.5` |
| Jarak dalam section kaca | `4` / `5` (Tailwind `sm`) | `gap-4 sm:gap-5` |
| Padding input (`.isian`) | `0.62rem 0.8rem` | — |
| Padding tombol (`.tombol`) | `0.58rem 0.95rem` | — |
| Padding panel kerja (`.kaca`) | `14px` radius, padding `16px` / `20px` sesuai breakpoint | — |
| Padding section masuk (`masuk-kartu`) | `clamp(1.25rem, 2.6vw, 2rem)` | — |
| Padding luar aplikasi (`app-shell`) | `1rem` | `padding: 1rem` |

Aturan (R-05):
- Tidak boleh padding/margin/gap identik di setiap section. Sesuaikan dengan hubungan konten.
- Seluler: spasi lebih rapat (lihat breakpoint di bagian bawah).

---

## 7. Border radius (R-11)

Radius yang sudah diterapkan di project — **tidak semua elemen memakai pill:**

| Elemen | Radius | Contoh |
|--------|--------|--------|
| Tombol dasar (`.tombol`) | `8px` | token `--radius-control` |
| Input (`.isian`) | `8px` | token `--radius-control` |
| Checkbox bahan (`.cek-bahan`) | `4px` | kotak kompak |
| Tombol penghitung (`.penghitung-tombol`) | `6px` | kontrol kompak |
| Panel kaca luar (`.kaca`) | `14px` | token `--radius-panel` |
| Panel kaca dalam (`.kaca-dalam`) | `10px` | token `--radius-component` |
| Sidebar rail (`.rail`) | `18px` desktop, `14px` seluler | token `--radius-shell` / `--radius-panel` |
| Kartu masuk (`.masuk-kartu`) | `18px` | token `--radius-shell` |
| Ikon kotak (`.ikon-petak`) | `8px` | token `--radius-control` |
| Ikon kosong (`.kosong-ikon`) | `20` | `<Boxes size={20} />` |
| Chip / avatar | `999px` (lingkaran / pil) | hanya chip dan avatar |

Jangan buat semua elemen menjadi pill-shaped. Radius variasi adalah alat hierarki, gunakan dengan sengaja.

---

## 8. Bayang-bayang / cahaya / kaca (dosis terbatas)

- **Kaca (`.kaca`)**: efek blur hanya untuk sidebar (`.rail`) dan kartu masuk (`.masuk-kartu`), maksimal dua lapisan dalam satu layar (R-10). Panel kerja lain memakai permukaan putih solid agar form dan tabel mudah dipindai.
- **Bayang (`.kaca`, tombol)**: dipakai hanya untuk menandai lapisan yang naik. Tombol utama datar; bayangan sidebar dan kartu masuk memberi kedalaman maksimum pada dua lapisan (R-12).
- **Cahaya (glow)**: tidak ada cahayaan di seluruh halaman. Fokus input pakai `box-shadow: 0 0 0 3px ...` (R-13, maksimal 1–2 elemen penting).
- Jangan menggabungkan kapsul + border tipis + cahaya + titik kecil + huruf besar sekaligus di satu badge (R-09).

---

## 9. Gerakan / animasi (R-19)

Animasi yang sudah ada di project (`index.css`):

| Animasi | Digunakan di | Maksud |
|---------|--------------|--------|
| `naik-halus` | `halaman-masuk` | masuk halus (opacity + translateY) |
| `animate-spin` (Tailwind) | Loader di tombol saat proses | status memuat |

Aturan:
- Gerakan harus punya maksud UX yang jelas dan cocok dengan dial MOTION (lihat bagian bawah).
- Tidak ada puluhan / melayang / lentur berulang tanpa pemicu pengguna (tidak ada loop tak berujung).
- Tidak ada tumpukan Fade Up + Float + Scale + Bounce di setiap elemen sekaligus.
- Hormati `prefers-reduced-motion: reduce` (sudah ada di `index.css` baris 1113–1121).

---

## 10. Tiga dial kebanggaan (tetapkan secara eksplisit, pegang sampai akhir)

> Membaca ini sebagai: aplikasi gudang desktop untuk staff toko, dengan bahasa visual fungsional tenang, dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.

| Dial | Nilai | Artinya di project ini |
|------|-------|------------------------|
| **ENERGY** | 1 (Tenang) | Gaya Linear / GOV.UK. Tidak berteriak. Fungsional, andal. |
| **RHYTHM** | 2 (Seimbang) | Konsisten dengan jeda yang disengaja. Beberapa section berbeda komposisi (form di atas, tabel di bawah), tidak semua identik. |
| **MOTION** | 1 (Hover saja) | Hover state saja, tidak ada loop. Animasi masuk halus saat halaman / kartu muncul. |

Saat membangun UI, deklarasikan satu baris di awal: *"Membaca ini sebagai: `<jenis halaman>` untuk `<pengguna>`, dengan bahasa visual `<gaya>`, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`."*

---

## 11. Struktur layout (R-05, R-20)

Struktur yang sudah ada di `App.tsx` dan `index.css` — **jangan merusak pola ini:**

| Bagian | Class | Deskripsi |
|--------|-------|-----------|
| Shell aplikasi | `.app-shell` | flex baris, `max-width: 94rem`, `gap: 1.25rem`, `padding: 1rem`, margin otomatis |
| Sidebar kiri | `.rail` | `width: 15.5rem`, `border-radius: 18px`, sticky top, kaca |
| Navigasi sidebar | `.rail-nav` > `.nav-tombol` | `border-radius: 10px`, `gap: 0.7rem`, ikon `17px`, aktif ditandai `aria-current="page"` |
| Footer sidebar | `.rail-kaki` | avatar + nama + peran, tombol keluar atau chip demo |
| Konten utama | `.isi` | flex kolom, `gap: 1.1rem`, padding bawah |
| Header halaman | `.kepala-halaman` | eyebrow + judul + keterangan + chip tanggal |
| Panel kerja | `.kaca` | permukaan putih solid, radius `14px`, blur dikecualikan |
| Kaca dalam | `.kaca-dalam` | kontrol dan tabel yang perlu latar solid |
| Halaman masuk | `.masuk-layar` + `.masuk-bingkai` + `.masuk-kartu` | terpusat, 2 kolom desktop, 1 kolom seluler |

Aturan:
- Setiap halaman dibangun sesuai kebutuhan konten aktual (data masuk, daftar stok, catatan produksi). Tidak ada section template seperti "Hero + 3 kartu", bento grid, jendela terminal palsu, "Trusted By", 3 kolom harga, footer 4 kolom (R-05).
- Satu titik fokus per layar (aksi utama atau data yang dicari pengguna).
- Setiap item navigasi harus punya tujuan nyata (R-24), tidak ada tautan mati.
- Setiap elemen interaktif harus punya perilaku nyata (R-26), tidak ada tombol mati.
- State kosong / memuat / error wajib ada (R-27), masing-masing menyebutkan penyebab dan tindak lanjut.

---

## 12. Seluler (R-03)

Seluler adalah state yang di-reflow sendiri, bukan versi desktop yang diperkecil. Breakpoint yang sudah ada di project:

| Breakpoint | Perubahan |
|------------|-----------|
| `@media (min-width: 1536px)` | `.app-shell` lebar maksimal `112rem` |
| `@media (min-width: 1280px)` | `.isi` mengisi tinggi layar, `.halaman-masuk` jadi flex penuh |
| `@media (max-width: 1180px)` | `.isi { gap: 1rem }` |
| `@media (max-width: 1180px)` | `.app-shell` jadi kolom, `.rail` jadi baris, `.rail-nav` melipat baris supaya semua menu terlihat tanpa geser, `.nav-sub` disembunyikan, `.rail-kaki` jadi baris, login jadi satu kolom (`.masuk-cerita` disembunyikan, `.masuk-merek-hp` muncul) |
| `@media (max-width: 700px)` | `.rail-nav` kolom penuh, `.akun-teks` disembunyikan, `.tanggal-kepala` disembunyikan |
| `@media (max-width: 420px)` | `.segmen` lebar penuh, tombol keluar menyembunyikan teks |

Jendela Electron dibuka `1360 × 880` dengan `minWidth: 1024`, jadi di aplikasi desktop breakpoint `≤ 1180px` aktif saat jendela diperkecil sampai batas minimum atau saat build dibuka di web.

Aturan seluler:
- Target sentuh minimal `44 × 44 px` dengan jarak di antaranya (R-03).
- Tidak ada overflow horizontal (R-03).
- Grid kolom runtuh menjadi satu baris di breakpoint (R-03).
- Nav desktop dirubah jadi pola seluler (bar scroll / menu), tidak biarkan baris desktop menyempit di ponsel (R-03).
- Bar nav tetap tidak menutupi konten dan menghormati safe area (R-03).
- Verifikasi di breakpoint seluler sebelum menyelesaikan (R-35).

---

## 13. Komponen reusable yang sudah ada (gunakan ini, jangan buat duplikat)

Semua class ini ada di `app/src/index.css`. Jika perlu komponen baru, tambahkan class di sini dan gunakan class tersebut, jangan gaya inline di JSX:

- `.tombol`, `.tombol-utama`, `.tombol-halus`, `.tombol-keluar`
- `.tautan`, `.tautan-ikon`, `.tautan-netral`, `.tautan-bahaya`
- `.isian`, `.mono`, `.label`, `.bantuan`, `.ruas`, `.angka`, `.ikon-petak`
- `.kaca`, `.kaca-dalam`
- `.chip`, `.chip-selisih`, `.chip-kaca`, `.chip-tanggal`
- `.tabel`, `.tabel-gulir`, `.kode-sel`, `.baris-minim`, `.baris-ubah`
- `.cek-bahan`, `.penghitung`, `.penghitung-tombol`, `.penghitung-buta`
- `.pesan`, `.pesan-ok`, `.pesan-salah`
- `.kosong`, `.kosong-ikon`, `.kosong-judul`, `.kosong-teks`
- `.avatar`, `.akun`, `.akun-nama`, `.akun-peran`, `.akun-teks`
- `.nav-tombol`, `.nav-label`, `.nav-sub`, `.segmen`
- `.eyebrow`, `.bagian-kepala`, `.bagian-judul`, `.bagian-sub`
- `.app-shell`, `.rail`, `.rail-nav`, `.rail-kaki`, `.isi`
- `.kepala-halaman`, `.judul-halaman`, `.keterangan-halaman`, `.tanggal-kepala`
- `.merek`, `.merek-lambang`, `.merek-nama`, `.merek-sub`
- `.masuk-layar`, `.masuk-bingkai`, `.masuk-kartu`, `.masuk-cerita`, `.masuk-poin`, `.masuk-sub`, `.masuk-catatan`, `.masuk-merek-hp`
- `.demo-banner`, `.demo-banner-teks`, `.demo-chip`, `.demo-lencana`

---

## 14. Aturan Ketik: Gap, Ikon, Font (wajib dipatuh)

Ketiganya ini adalah yang paling terlihat ketika UI terasa "nyaman" atau "AI slop". Setiap AI yang mengubah UI **wajib** mematuhi ketiga aturan di bawah sebelum mengajukan perubahan.

### 14.1 Gap antar objek (jarak)

Jangan gunakan padding/margin/gap yang sama di seluruh layar. Gunakan skala di bawah sesuai hubungan antara objek.

| Digunakan di | Nilai minimum | Contoh yang sudah ada di project |
|--------------|---------------|----------------------------------|
| Jarak elemen dalam satu kontrol (label ke input) | `0.35rem` | `.ruas { gap: 0.35rem }` |
| Jarak ikon + teks dalam tombol | `0.45rem` | `.tombol { gap: 0.45rem }` |
| Jarak antar section halaman | `1.1rem` | `.isi { gap: 1.1rem }` |
| Jarak luar aplikasi | `1.25rem` | `.app-shell { gap: 1.25rem }` |
| Jarak antar baris nav sidebar | `0.22rem` | `.rail-nav { gap: 0.22rem }` |
| Jarak ikon + teks nav | `0.7rem` | `.nav-tombol { gap: 0.7rem }` |
| Padding input (`.isian`) | `0.62rem 0.8rem` | — |
| Padding tombol (`.tombol`) | `0.58rem 0.95rem` | — |

**Larangan:** tidak boleh padding/margin/gap identik di setiap section (R-05 "Uniform Spacing"). Seluler pakai skala lebih rapat, jangan salin padding desktop langsung ke layar kecil.

### 14.2 Ukuran icon (size icon)

Hanya pakai `lucide-react`. Satu library saja. Tidak ada ukuran bebas.

| Digunakan di | Ukuran `size` | Contoh di code |
|--------------|---------------|----------------|
| Navigasi sidebar | `17` | `<Ikon size={17} />` |
| Tombol login / daftar utama | `16` | `<LogIn size={16} />` |
| Ikon dalam form (`ikon-petak`) | `15` | `<Plus size={15} />` |
| Aksi tabel (ubah / hapus) | `14` | `<Pencil size={14} />` |
| Logout sidebar | `14` desktop, `13` seluler | `<LogOut size={14} />` |
| Tanggal di header | `14` | `<CalendarDays size={14} />` |
| Loader dalam tombol | `14`–`16` | `<Loader2 size={14} className="animate-spin" />` |
| Ikon kosong (`.kosong-ikon`) | `20` | `<Boxes size={20} />` |
| Logo lambang merek (`.merek-lambang`) | kotak `2.5rem × 2.5rem` | huruf `N` |

**Larangan:** tidak boleh menambah ukuran icon baru tanpa alasan tertulis. Tidak boleh campur library icon lain. Tidak ada sparkle/star/magic/lightning/robot sebagai icon default (R-04).

### 14.3 Font dan tipografi

Hanya pakai `Plus Jakarta Sans Variable` (sudah diimpor di `main.tsx`). Fallback: `Segoe UI`, `system-ui`, sans-serif.

| Elemen | Ukuran | Berat | Catatan |
|--------|--------|-------|---------|
| H1 halaman (`.judul-halaman`) | `clamp(1.65rem, 2.5vw, 2.15rem)` | 700 | letter-spacing -0.035em |
| H1 layar masuk | `clamp(2.3rem, 4.2vw, 3.65rem)` | 800 | letter-spacing -0.05em |
| H2 section / form | `0.92rem` – `1.35rem` | 700–750 | — |
| Teks body | `15px` | 400 | line-height 1.5 |
| Label input (`.label`) | `0.76rem` | 600 | warna `--tinta-lembut` |
| Bantuan (`.bantuan`) | `0.75rem` | — | warna `--tinta-lembut`, line-height 1.45 |
| Eyebrow (`.eyebrow`) | `0.68rem` | 700 | uppercase, letter-spacing 0.14em |
| Nav label | `0.85rem` | 650 | — |
| Nav sub | `0.72rem` | 500 | warna `--tinta-lembut` |
| Tombol (`.tombol`) | `0.84rem` | 650 | line-height 1.1 |
| Chip (`.chip`) | `0.72rem` | 700 | border-radius 999px |

**Larangan:** tidak boleh huruf besar paksa (uppercase) di semua heading. Tidak boleh font Inter/Geist/Space Grotesk tanpa alasan tertulis. Tidak boleh font monospace untuk estetika "terminal" — monospace hanya untuk kode data dan nomor.

### 14.4 Audit cepat sebelum perubahan UI diserahkan

AI harus menandai **ya** pada semua ini sebelum mengajukan hasil:

- [ ] Gap antar objek mengikuti skala 14.1, tidak ada padding identik di setiap section
- [ ] Ukuran icon mengikuti tabel 14.2, hanya lucide-react, tidak ada ukuran bebas
- [ ] Font hanya Plus Jakarta Sans (atau fallback), sentence case, tidak ada uppercase paksa
- [ ] Tidak ada emoji hias di teks UI
- [ ] Tidak ada gradient biru-ungu penuh halaman
- [ ] Setiap keputusan visual (warna, gap, ukuran icon, font) punya satu baris alasan (R-31)

---

## 15. Cara menggunakan file ini

Sebelum perubahan UI:

1. Baca `DESIGN.md` (file ini) untuk arah desain.
2. Baca skill yang cocok di `skills/` sebagai filter:
   - UI / visual → `skills/antislop-ui/SKILL.md`
   - Mobile / responsif → `skills/antislop-layoutmobile/SKILL.md`
   - Teks / copy → `skills/unslop/SKILL.md`
3. Tetapkan / konfirmasi tiga dial (ENERGY 1 / RHYTHM 2 / MOTION 1).
4. Bangun UI dengan variabel CSS dan class yang sudah ada di atas.
5. Tulis satu alasan untuk setiap keputusan visual besar (warna, tata letak, spasi, pilihan ikon) — R-31.
6. Jalankan Delivery Gate sebelum menyampaikan hasil.

---

<!-- antislop:start -->
## antislop
Untuk pekerjaan UI, copy, tata letak seluler, atau teks, baca `skills/antislop/SKILL.md` (core) lalu skill yang sesuai:
- UI / visual: `skills/antislop-ui/SKILL.md`
- Teks & copy: `skills/unslop/SKILL.md`
- Tata letak seluler / responsif: `skills/antislop-layoutmobile/SKILL.md`
Sebelum memulai, ikuti "Two Usage Mode" dari core dalam urutan ketat: instruksi sesi eksplisit dulu, lalu preferensi global, lalu tanya. Instruksi sesi selalu menang. Untuk mode yang teratasi, katakan `antislop active: <mode> (session override).` atau `antislop active: <mode> (global preference).` sekali sebelum menyajikan temuan atau melakukan perubahan, gunakan mode dan sumber sebenarnya.
Jika mode belum teratasi, tanya during/after dan akhiri tanggapan; tunggu jawaban sebelum review, perencanaan, atau konsep UI apa pun. Untuk tugas baca-saja, letakkan pemberitahuan mode aktif hanya di awal tangkapan akhir, tidak dalam pesan progres. Untuk tugas edit, sampaikan sebelum edit pertama dan abaikan di tangkapan akhir.
Untuk memperbarui antislop nanti: unduh `antislop.md` lagi, atau salin ulang folder skill dari rilis yang sama dengan core ini.
<!-- antislop:end -->
