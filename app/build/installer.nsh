; Penyesuaian installer NSIS untuk pembaruan Namu Store.
;
; Pada pemasangan "untuk semua pengguna" (folder Program Files), installer
; pembaruan berjalan tanpa hak admin. Tanpa hak itu ia tidak bisa menutup
; aplikasi yang masih berjalan; uninstaller lama lalu gagal memindahkan berkas
; dan pemasangan berhenti dengan pesan "Namu Store cannot be closed".
; Lihat electron-builder #6865 dan Cherry Studio #12717.

!include LogicLib.nsh
!include FileFunc.nsh

; Pemasangan per-mesin terdeteksi lewat kunci uninstall HKLM. Jika ada,
; jalankan ulang installer sebagai admin sejak awal.
!macro customInit
  ReadRegStr $R0 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" "QuietUninstallString"
  ${If} $R0 != ""
    ; Pendekkan TEMP/TMP ke root drive. Installer lama (sebelum perbaikan ini)
    ; uninstaller-nya memindahkan semua berkas lama ke
    ; "$PLUGINSDIR\old-install\..." (atomicRMDir). Folder temp pengguna yang
    ; panjang membuat tujuan rename berkas dalam (mis. sisa build Android
    ; Capacitor di node_modules) melewati batas MAX_PATH 260 karakter, rename
    ; gagal permanen, lalu installer menyimpulkan aplikasi "tidak bisa
    ; ditutup" dan memutar dialog Retry tanpa akhir. TEMP pendek membuat
    ; tujuan rename itu muat, jadi pembaruan dari versi lama tetap bisa jalan.
    System::Call 'kernel32::SetEnvironmentVariable(t"TEMP", t"C:")'
    System::Call 'kernel32::SetEnvironmentVariable(t"TMP", t"C:")'
    UserInfo::GetAccountType
    Pop $R1
    ${If} $R1 != "Admin"
      ${GetParameters} $R2
      ExecShell "runas" "$EXEPATH" "$R2"
      ${If} ${Errors}
        SetErrorLevel 1
      ${Else}
        SetErrorLevel 0
      ${EndIf}
      Quit
    ${EndIf}
  ${EndIf}
!macroend

; Tutup paksa aplikasi dan tunggu prosesnya benar-benar hilang sebelum
; uninstaller lama memindahkan berkas. Berlaku untuk installer dan uninstaller.
!macro customCheckAppRunning
  Push $R0
  Push $R1
  DetailPrint "Menutup ${PRODUCT_NAME}..."
  StrCpy $R1 0
  ${Do}
    nsExec::Exec `taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R0
    Sleep 400
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop $R0
    ${If} $R0 != 0
      ${ExitDo}
    ${EndIf}
    IntOp $R1 $R1 + 1
    ${If} $R1 > 10
      ${ExitDo}
    ${EndIf}
  ${Loop}
  Pop $R1
  Pop $R0
!macroend

; Hapus berkas lama langsung di tempat (RMDir) alih-alih atomicRMDir bawaan
; yang me-rename satu per satu ke folder temp. Rename ke temp itulah yang
; gagal permanen untuk path dalam saat tujuan melewati MAX_PATH 260
; karakter, sehingga pembaruan selalu berhenti di dialog "cannot be
; closed" walau aplikasi sudah ditutup. RMDir berjalan pada path sumber
; yang pendek dan terbukti bisa membersihkan folder instalasi sepenuhnya.
; Berlaku mulai uninstaller pada build ini, untuk pembaruan berikutnya.
!macro customRemoveFiles
  SetOutPath $TEMP
  RMDir /r $INSTDIR
!macroend
