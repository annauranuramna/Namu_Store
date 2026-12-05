const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('namuFoto', {
  simpan: (kode, urutan, dataUrl) => ipcRenderer.invoke('foto:simpan', kode, urutan, dataUrl),
  baca: (kode) => ipcRenderer.invoke('foto:baca', kode),
  rapikan: (kode, jumlah) => ipcRenderer.invoke('foto:rapikan', kode, jumlah),
  hapus: (kode) => ipcRenderer.invoke('foto:hapus', kode),
  daftar: () => ipcRenderer.invoke('foto:daftar'),
  status: () => ipcRenderer.invoke('drive:status'),
})

contextBridge.exposeInMainWorld('namuCadangan', {
  status: () => ipcRenderer.invoke('cadangan:status'),
  tulis: (muatan) => ipcRenderer.invoke('cadangan:tulis', muatan),
  buka: () => ipcRenderer.invoke('cadangan:buka'),
})

contextBridge.exposeInMainWorld('namuDrive', {
  status: () => ipcRenderer.invoke('drive:status'),
  simpanKonfigurasi: (clientId, clientSecret) =>
    ipcRenderer.invoke('drive:simpan-konfigurasi', clientId, clientSecret),
  masuk: () => ipcRenderer.invoke('drive:masuk'),
  keluar: () => ipcRenderer.invoke('drive:keluar'),
  sinkron: () => ipcRenderer.invoke('drive:sinkron'),
  bukaFolder: (jenis) => ipcRenderer.invoke('drive:buka-folder', jenis),
})

contextBridge.exposeInMainWorld('namuDemo', {
  reset: () => ipcRenderer.invoke('demo:reset'),
  // Backup & restore demo ke D: drive.
  backup: (muatan) => ipcRenderer.invoke('demo:backup', muatan),
  restore: () => ipcRenderer.invoke('demo:restore'),
  backupStatus: () => ipcRenderer.invoke('demo:backup-status'),
  // Uji otomatis memakai fixture lama; pratinjau demo bisa meminta contoh stok gudang.
  contoh: process.env.NAMI_SMOKE_CONTOH === '1',
  gudang: process.env.NAMI_DEMO_GUDANG === '1' || process.argv.includes('--namu-demo-gudang=1'),
  pakaiBackup: process.env.NAMI_DEMO_PAKAI_BACKUP === '1' || process.argv.includes('--namu-demo-pakai-backup=1'),
  kosong: process.env.NAMI_SMOKE_DEMO_KOSONG === '1' || process.argv.includes('--namu-demo-kosong=1'),
})
