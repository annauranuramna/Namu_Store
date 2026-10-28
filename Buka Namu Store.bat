@echo off
setlocal
set "AKAR=F:\Tools\Namu Store\app"
set "ELEKTRON=%AKAR%\node_modules\electron\dist\electron.exe"
set "PENANDA=%AKAR%\uji-mode.txt"

set "MODE=%~1"
if "%MODE%"=="" set "MODE=demo"

set "SAATINI=tidak-ada"
if exist "%PENANDA%" set /p SAATINI=<"%PENANDA%"
if /i "%MODE%"=="%SAATINI%" goto :buka

cd /d "%AKAR%" || goto :gagal
if /i not "%MODE%"=="asli" goto :susun-demo
echo Menyusun versi ASLI dulu, sekitar 20-40 detik...
call npm run build || goto :gagal
goto :hasil

:susun-demo
echo Menyusun versi DEMO dulu, sekitar 20-40 detik...
call npm run build:demo || goto :gagal

:hasil
> "%PENANDA%" echo %MODE%

:buka
if /i "%MODE%"=="asli" goto :buka-asli
set "NAMU_DEMO=1"
start "" "%ELEKTRON%" "%AKAR%"
exit /b 0

:buka-asli
set "NAMU_DEMO="
start "" "%ELEKTRON%" "%AKAR%"
exit /b 0

:gagal
echo.
echo  Gagal membuka. Pesan error ada di atas, salin ke chat kalau bingung.
pause
exit /b 1
