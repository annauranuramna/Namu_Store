@echo off
rem Jalankan demo Namu Store dari hasil build terbaru (folder dist), tanpa membuat exe.
rem Data contoh aktif (NAMI_DEMO_GUDANG=1) dan disimpan di folder terpisah supaya
rem tidak bercampur dengan data dev lain.
cd /d "%~dp0"

set NAMU_DEMO=1
set NAMI_DEMO_GUDANG=1
rem Pakai data cadangan klien dari D:\Data Namu Store (backup-demo-namu.json) saat pertama kali dibuka.
set NAMI_DEMO_PAKAI_BACKUP=1
rem Pastikan Electron memuat dist hasil build, bukan server dev lama dari environment.
set "NAMI_DEV_URL="

echo Membangun demo dari source terbaru...
call npm run build:demo
if errorlevel 1 (
  echo.
  echo Gagal membangun demo. Demo tidak dijalankan agar versi lama tidak terbuka.
  pause
  exit /b 1
)

echo Menjalankan demo dari dist terbaru...
echo Data demo: %LOCALAPPDATA%\namu-demo-lokal
echo.

call npx electron . --user-data-dir="%LOCALAPPDATA%\namu-demo-lokal"

if errorlevel 1 (
  echo.
  echo Gagal menjalankan demo.
  pause
)
