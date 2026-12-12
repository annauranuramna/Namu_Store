# Pakem build APK Android

APK memakai Capacitor dan membawa aset web yang sama dengan versi desktop. Versi di APK harus sama dengan `package.json`.

## Perintah

Jalankan dari folder `app/`:

```bash
npm run apk:bangun
```

Perintah ini:

1. menjalankan `npm run build`;
2. menyalin aset ke proyek Android lewat `npx cap sync android`;
3. membangun APK rilis yang sudah ditandatangani;
4. menyalin hasil ke `rilis/Namu-Store-<versi>.apk`;
5. menulis `rilis/android-latest.json` berisi versi, alamat unduhan, ukuran, dan SHA-256;
6. memeriksa ulang versi di dalam APK dengan `aapt2`.

## Alat build

- JDK 21: `F:/Tools/namu-android-tools/jdk-21.0.13.1+2`
- Android SDK 36: `F:/Tools/namu-android-tools/sdk`

Skrip build memakai dua path itu bila `JAVA_HOME` dan `ANDROID_HOME` belum diisi.

## Kunci tanda tangan

- Berkas: `F:/CompileAPK/Key/Nizerkey.jks`
- Alias: `nizerkey`
- Sandi tercatat di `F:/CompileAPK/Key/password.txt` dan `android/keystore.properties`.

`android/keystore.properties` tidak masuk git. APK baru hanya bisa menimpa APK lama bila ditandatangani dengan kunci yang sama, jadi jangan ganti atau pindahkan berkas kunci itu.

## Unggah rilis

Unggah ke GitHub Release yang sama dengan installer exe:

- `rilis/Namu-Store-<versi>.apk`
- `rilis/android-latest.json`

APK membaca `https://github.com/annauranuramna/Namu_Store/releases/latest/download/android-latest.json` sejak dibuka dan tiap 6 jam. Versi baru diunduh, SHA-256 diperiksa, lalu pemasang Android dibuka. Pengguna tetap harus menyetujui pemasangan.

## Yang tidak ikut di APK

- Foto tidak ditulis ke penyimpanan perangkat Android.
- Cadangan folder dan Google Drive tidak tersedia di Android.
- Ekspor CSV memakai unduhan peramban. Perilakunya di WebView Android belum diuji.
