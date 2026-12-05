# Ambil-Data-Demo.ps1
# Alat ringan (portable) untuk mengumpulkan data demo Namu Store dari komputer klien
# jika backup otomatis ke C:/D: gagal. Output: folder + ZIP di Desktop.
#
# Cara pakai (klien):
#   1. Klik kanan file ini -> "Run with PowerShell", atau jalankan Jalankan-Ambil-Data.bat
#   2. Kirim file ZIP yang dihasilkan ke pengembang.

$ErrorActionPreference = 'SilentlyContinue'

$stempel = Get-Date -Format 'yyyyMMdd-HHmmss'
$keluaran = Join-Path ([Environment]::GetFolderPath('Desktop')) "namu-backup-$stempel"
New-Item -ItemType Directory -Path $keluaran -Force | Out-Null

$terkumpul = 0

function Salin-Folder($sumber, $nama) {
    if (Test-Path $sumber) {
        $tujuan = Join-Path $keluaran $nama
        Copy-Item -Path $sumber -Destination $tujuan -Recurse -Force
        Write-Host "  [OK] $sumber"
        $script:terkumpul++
    } else {
        Write-Host "  [--] tidak ada: $sumber"
    }
}

function Salin-Berkas($sumber, $nama) {
    if (Test-Path $sumber) {
        Copy-Item -Path $sumber -Destination (Join-Path $keluaran $nama) -Force
        Write-Host "  [OK] $sumber"
        $script:terkumpul++
    } else {
        Write-Host "  [--] tidak ada: $sumber"
    }
}

Write-Host "Mengumpulkan data Namu Store demo..."

# Data aplikasi terpasang (produksi yang menjalankan 'Coba demo')
Salin-Folder (Join-Path $env:APPDATA 'Namu Store') 'Namu-Store-appdata'
# Build demo bawaan
Salin-Folder (Join-Path $env:APPDATA 'Namu Store Demo') 'Namu-Store-Demo-appdata'

# Backup otomatis (jika ada)
foreach ($drive in 'C','D') {
    $jalur = "${drive}:\Data Namu Store\backup-demo-namu.json"
    Salin-Berkas $jalur "backup-demo-namu-$drive.json"
    # Folder cadangan produksi (jika ada)
    $cad = "${drive}:\Data Namu Store\cadangan"
    if (Test-Path $cad) {
        Salin-Folder $cad "cadangan-$drive"
    }
}

# Portable data di sebelah exe (jika klien menjalankan build portable)
# Cari folder 'data' yang berisi 'Local Storage' di lokasi umum
foreach ($akar in @($env:USERPROFILE, $env:LOCALAPPDATA, (Join-Path $env:USERPROFILE 'Desktop'))) {
    Get-ChildItem -Path $akar -Recurse -Directory -Filter 'Local Storage' -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match 'Namu' } |
        ForEach-Object {
            $sumber = Split-Path (Split-Path $_.FullName -Parent) -Parent
            $nama = 'portable-' + (Split-Path $sumber -Leaf)
            Salin-Folder $sumber $nama
        }
}

# Buat ZIP
$zip = "$keluaran.zip"
try {
    Compress-Archive -Path (Join-Path $keluaran '*') -DestinationPath $zip -Force
    Write-Host ""
    Write-Host "Selesai. Terkumpul $terkumpul sumber."
    Write-Host "ZIP: $zip"
    Write-Host "Folder: $keluaran"
} catch {
    Write-Host "Gagal membuat ZIP: $($_.Exception.Message)"
    Write-Host "Data tetap ada di folder: $keluaran"
}

Read-Host "Tekan Enter untuk menutup"