Alat ringan (portable) untuk mengumpulkan data demo Namu Store dari komputer klien
jika backup otomatis ke C:/D: gagal.

Cara pakai:
1. Salin folder ini ke komputer klien (flashdisk pun boleh).
2. Jalankan "Jalankan-Ambil-Data.bat" (klik dua kali).
3. Kirim file ZIP yang muncul di Desktop ke pengembang.

Yang dikumpulkan:
- %APPDATA%\Namu Store (data 'Coba demo' pada aplikasi terpasang)
- %APPDATA%\Namu Store Demo (build demo bawaan)
- C:\Data Namu Store\backup-demo-namu.json dan D:\... (jika ada)
- folder cadangan produksi di C:/D: (jika ada)
- folder portable 'data' yang berisi Local Storage (jika ada)

Data mentah (LevelDB localStorage) tidak bisa dibaca langsung sebagai teks;
kirim ZIP-nya ke pengembang untuk dipulihkan dengan instance demo Namu Store.