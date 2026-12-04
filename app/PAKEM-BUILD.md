# PAKEM BUILD — Namu Store

## Prinsip Utama
Setiap build exe installer **HARUS 1:1** dengan source code yang ada. Tidak boleh ada fitur yang terlewat, versi yang tidak cocok, atau latest.yml yang tidak ter-update.

## Alur Build yang Benar

### 1. Sebelum Build
```bash
# Pastikan versi di package.json sudah di-update
cat package.json | grep version
# Output: "version": "0.4.x"
```

### 2. Build
```bash
npm run app:bangun
# Ini otomatis menjalankan:
#   1. npm run build (tsc && vite build)
#   2. electron-builder --win nsis --publish never
#   3. npm run verifikasi:build (cek konsistensi)
```

### 3. Verifikasi Otomatis
Script `verifikasi:build` akan mengecek:
- ✅ Versi di `package.json` cocok dengan versi di `dist/`
- ✅ Versi di `latest.yml` cocok dengan `package.json`
- ✅ `latest.yml` path cocok dengan nama exe
- ✅ `latest.yml` size cocok dengan ukuran exe
- ✅ `latest.yml` sha512 cocok dengan hash exe
- ✅ File exe, blockmap, dan latest.yml ada di `rilis/`

### 4. Jika Verifikasi Gagal
**JANGAN upload ke GitHub.** Perbaiki masalah yang ditunjukkan, lalu build ulang.

### 5. Upload ke GitHub
Upload 3 file ke GitHub Release:
- `Namu-Store-Setup-<versi>.exe`
- `Namu-Store-Setup-<versi>.exe.blockmap`
- `latest.yml`

### 6. Bersihkan File Lama (Opsional)
Hapus exe/blockmap versi lama dari `rilis/` agar tidak membingungkan, tapi **JANGAN** hapus yang terbaru.

## Checklist Manual (Sebelum Upload)
- [ ] `package.json` version = versi yang diinginkan
- [ ] `npm run build` sukses tanpa error
- [ ] `npm run uji:lokal` lulus (119/119)
- [ ] `npm run uji:galat` lulus (25/25)
- [ ] `npm run verifikasi:build` lulus (semua ✅)
- [ ] `dist/assets/index*.js` mengandung versi yang benar
- [ ] `rilis/latest.yml` version = versi yang diinginkan
- [ ] `rilis/latest.yml` sha512 cocok dengan exe
- [ ] `rilis/latest.yml` size cocok dengan exe
- [ ] File exe, blockmap, latest.yml ada di `rilis/`

## Kesalahan Umum yang Harus Dihindari
1. **Build gagal tapi exe lama dipakai** → Pastikan `npm run build` sukses (exit code 0) sebelum electron-builder
2. **Versi tidak cocok** → Pastikan `package.json` di-update SEBELUM build
3. **latest.yml tidak ter-update** → electron-builder otomatis update latest.yml, tapi verifikasi dengan `verifikasi:build`
4. **File lama di rilis/** → Hapus versi lama agar tidak membingungkan
5. **noUnusedLocals error** → Pastikan semua state/variable yang dideklarasi digunakan (atau prefix dengan `_`)
6. **Update gagal di user** → Pastikan 3 file (exe, blockmap, latest.yml) diupload ke GitHub Release yang SAMA
7. **sha512 mismatch** → Jangan modifikasi exe setelah build (rename, compress, dll)
8. **Release draft/private** → Pastikan GitHub Release di-publish (bukan draft)

## Cara Upload ke GitHub Release
1. Buat Release baru di GitHub (tag: `v<versi>`)
2. Upload 3 file dari `rilis/`:
   - `Namu-Store-Setup-<versi>.exe`
   - `Namu-Store-Setup-<versi>.exe.blockmap`
   - `latest.yml`
3. Pastikan Release **Published** (bukan Draft)
4. Verifikasi: buka URL `https://github.com/annauranuramna/Namu_Store/releases/latest/download/latest.yml`

## Verifikasi Update (Setelah Upload)
```bash
# Cek latest.yml di GitHub
 curl -s https://github.com/annauranuramna/Namu_Store/releases/latest/download/latest.yml
# Harus menunjukkan version yang benar
```

## Troubleshooting Update Gagal
| Gejala | Penyebab | Solusi |
|--------|----------|--------|
| "Update not available" | latest.yml version <= app version | Naikkan version di package.json, build ulang |
| "Hash mismatch" | exe dimodifikasi setelah build | Build ulang, jangan modifikasi exe |
| "File not found" | latest.yml tidak diupload | Upload latest.yml ke GitHub Release |
| "Download failed" | Koneksi internet / GitHub down | Coba lagi nanti |
| "Install failed" | Permission / antivirus | Jalankan sebagai admin, matikan antivirus sementara |

## Perintah Cepat
```bash
# Build + verifikasi (satu perintah)
npm run app:bangun

# Verifikasi saja (tanpa build)
npm run verifikasi:build

# Cek versi
cat package.json | grep version
```