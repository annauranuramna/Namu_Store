' Buka demo Namu Store dengan contoh data gudang.
' NAMI_DEMO_GUDANG=1 membuat demo menanam data contoh dan menyimpannya lintas buka,
' tanpa variabel ini demo selalu mulai sebagai lembar kosong.
Set sh = CreateObject("WScript.Shell")
Set env = sh.Environment("PROCESS")
env("NAMI_DEMO_GUDANG") = "1"
sh.CurrentDirectory = "F:\Tools\Namu Store 1\app\rilis-demo-baru3"
sh.Run """F:\Tools\Namu Store 1\app\rilis-demo-baru3\Namu-Store-Demo.exe""", 1, False
