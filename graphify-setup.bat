@echo off
setlocal
REM ===========================================================
REM  Setup graphify untuk folder mana pun (satu klik)
REM
REM  Cara pakai:
REM    1. Salin file ini ke folder proyek yang ingin dibuatkan graf.
REM    2. Klik dua kali file ini.
REM    Graf dibuat untuk folder tempat file ini berada.
REM
REM  Atau dari terminal, untuk folder lain:
REM    graphify-setup.bat "D:\path\ke\folder\lain"
REM
REM  Aman dijalankan ulang: kalau graphify sudah terpasang,
REM  langkah pemasangan dilewati.
REM ===========================================================

if "%~1"=="" (
  set "PROJECT=%~dp0"
) else (
  set "PROJECT=%~1"
)
REM buang tanda \ di akhir path supaya rapi
if "%PROJECT:~-1%"=="\" set "PROJECT=%PROJECT:~0,-1%"

cd /d "%PROJECT%" 2>nul
if errorlevel 1 (
  echo [GAGAL] Folder tidak ditemukan: %PROJECT%
  pause
  exit /b 1
)
echo Folder proyek: %CD%

REM pastikan folder shim hasil "uv tool install" ikut dicari
set "PATH=%USERPROFILE%\.local\bin;%PATH%"

echo.
echo === 1/5 Pasang graphify ===
where uv >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] uv belum terpasang. Pasang dari https://docs.astral.sh/uv/ lalu jalankan ulang file ini.
  pause
  exit /b 1
)

where graphify >nul 2>nul
if errorlevel 1 (
  echo Memasang graphifyy ^(sekali jalan, butuh internet, sabar^)...
  REM Python 3.13 dipakai supaya tidak perlu compiler C++ ^(MSVC^).
  REM Extra [sql] supaya berkas migrasi SQL ikut masuk graf.
  uv tool install --python 3.13 "graphifyy[sql]"
  if errorlevel 1 (
    echo.
    echo [GAGAL] Pemasangan graphify gagal. Coba jalankan perintah ini manual
    echo         lalu kirim pesan errornya:
    echo           uv tool install --python 3.13 "graphifyy[sql]"
    pause
    exit /b 1
  )
  where graphify >nul 2>nul
  if errorlevel 1 (
    echo [GAGAL] graphify terpasang tapi perintahnya belum bisa dipanggil.
    echo         Tutup jendela ini, buka lagi, lalu klik dua kali file ini sekali lagi.
    pause
    exit /b 1
  )
) else (
  echo graphify sudah terpasang, langkah ini dilewati.
  graphify --version
)

echo.
echo === 2/5 Daftarkan skill (Claude Code) ===
graphify install --project
if errorlevel 1 (
  echo [PERINGATAN] Pendaftaran skill ke .claude dilewati.
  echo              Kalau pesannya "Permission denied" pada folder
  echo              .claude\skills\graphify\references, ambil alih folder itu
  echo              sebagai admin, atau hapus foldernya, lalu jalankan ulang.
  echo              Graf tetap bisa dibuat tanpa langkah ini.
)

echo.
echo === 3/5 Daftarkan skill (alat lain, abaikan yang tidak dipakai) ===
graphify install --platform codex
graphify install --platform gemini
graphify install --platform copilot
graphify cursor install

echo.
echo === 4/5 Bangun graf kode ===
graphify . --code-only
if errorlevel 1 (
  echo [GAGAL] Pembangunan graf gagal. Lihat pesan error di atas.
  pause
  exit /b 1
)

echo.
echo === 5/5 Buat GRAPH_REPORT.md ===
graphify cluster-only "%CD%"
if errorlevel 1 (
  echo [GAGAL] Pembuatan laporan gagal. Lihat pesan error di atas.
  pause
  exit /b 1
)

echo.
if not exist "%CD%\graphify-out\graph.json" (
  echo [GAGAL] graph.json tidak terbentuk di %CD%\graphify-out
  pause
  exit /b 1
)
echo Selesai. Graf ada di %CD%\graphify-out\graph.json
echo Buka %CD%\graphify-out\graph.html untuk melihat petanya.
pause
