' Buka demo Namu Store dengan contoh data gudang.
' NAMI_DEMO_GUDANG=1 membuat demo menanam data contoh dan menyimpannya lintas buka,
' tanpa variabel ini demo selalu mulai sebagai lembar kosong.
' Folder exe dihitung dari lokasi file ini, jadi tetap jalan walau folder proyek
' dipindah, diganti nama, atau dibuka dari akun Windows lain.
Dim sh, fso, folder, exePath, env
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

folder = fso.GetParentFolderName(WScript.ScriptFullName) & "\rilis-demo-portabel"
exePath = folder & "\Namu-Store-Demo.exe"

If Not fso.FileExists(exePath) Then
  MsgBox "Exe demo tidak ditemukan:" & vbCrLf & exePath & vbCrLf & vbCrLf & _
         "Build demo dulu dari folder app:" & vbCrLf & _
         "    npm run app:bangun-demo-portabel", vbExclamation, "Namu Store Demo"
  WScript.Quit 1
End If

Set env = sh.Environment("PROCESS")
env("NAMI_DEMO_GUDANG") = "1"
sh.CurrentDirectory = folder
sh.Run """" & exePath & """", 1, False
