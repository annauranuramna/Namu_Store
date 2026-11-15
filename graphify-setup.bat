@echo off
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
REM  Aman dijalankan ulang.
REM ===========================================================

if "%~1"=="" (
  set "PROJECT=%~dp0"
) else (
  set "PROJECT=%~1"
)
REM buang tanda \ di akhir path supaya rapi
if "%PROJECT:~-1%"=="\" set "PROJECT=%PROJECT:~0,-1%"

cd /d "%PROJECT%" || (echo [GAGAL] Folder tidak ditemukan: %PROJECT% & pause & exit /b 1)
echo Folder proyek: %CD%

echo === 1/5 Pasang graphify ===
where uv >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] uv belum terpasang. Pasang dari https://docs.astral.sh/uv/ lalu jalankan ulang file ini.
  pause
  exit /b 1
)
uv tool install graphifyy

echo === 2/5 Daftarkan skill (Claude Code) ===
graphify install --project

echo === 3/5 Daftarkan skill (alat lain, abaikan yang tidak dipakai) ===
graphify install --platform codex
graphify install --platform gemini
graphify install --platform copilot
graphify cursor install

echo === 4/5 Bangun graf kode ===
graphify . --code-only

echo === 5/5 Buat GRAPH_REPORT.md ===
graphify cluster-only "%CD%"

echo.
echo Selesai. Graf ada di %CD%\graphify-out\graph.json
pause
