// Menyambungkan kejadian electron-updater ke kartu progres dan dialog akhir.
// Dipisah dari main.cjs supaya alurnya bisa diuji tanpa jaringan dan tanpa jendela tampil.
function sambungkan(autoUpdater, { dialog, induk, catat, kartu, bolehKartu }) {
  let versiTersedia = ''
  let persenTerakhir = -1

  autoUpdater.on('error', (e) => {
    catat('PEMBARUAN_GALAT: ' + String(e?.message ?? e))
    kartu.gagal()
    induk()?.setProgressBar(-1)
  })

  autoUpdater.on('update-available', (info) => {
    versiTersedia = String(info?.version ?? '')
    catat('PEMBARUAN_TERSEDIA ' + versiTersedia)
    const j = induk()
    if (j && bolehKartu()) kartu.buka(j, versiTersedia)
  })

  autoUpdater.on('update-not-available', (info) =>
    catat('PEMBARUAN_TERBARU ' + String(info?.version ?? '')),
  )

  autoUpdater.on('download-progress', (p) => {
    const persen = Math.max(0, Math.min(100, Number(p?.percent ?? 0)))
    const bulatPersen = Math.round(persen)
    if (bulatPersen !== persenTerakhir) {
      persenTerakhir = bulatPersen
      catat('PEMBARUAN_UNDUH ' + bulatPersen + '%')
    }
    const j = induk()
    if (!j || !bolehKartu()) return
    if (!kartu.aktif()) kartu.buka(j, versiTersedia)
    kartu.perbarui(persen, p?.transferred, p?.total)
    j.setProgressBar(persen / 100)
  })

  autoUpdater.on('update-downloaded', async (info) => {
    kartu.tutup()
    induk()?.setProgressBar(-1)
    // Jalur uji headless: tidak ada tangan yang bisa menekan tombol, jadi versi baru
    // langsung dipasang tanpa membuka jendela aplikasi. Hanya aktif kalau variabelnya
    // ditulis sendiri saat menguji.
    if (process.env.NAMU_UJI_PEMBARUAN === '1') {
      catat('PEMBARUAN_TERUNDUH ' + String(info?.version ?? ''))
      setImmediate(() => autoUpdater.quitAndInstall(true, false))
      return
    }
    try {
      const { response } = await dialog.showMessageBox({
        type: 'info',
        title: 'Versi baru sudah siap',
        message: 'Versi baru sudah siap dipakai. Mulai ulang sekarang?',
        detail: 'Kalau memilih Nanti, versi baru dipasang otomatis saat aplikasi ditutup.',
        buttons: ['Mulai ulang', 'Nanti'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      })
      if (response === 0) {
        setImmediate(() => autoUpdater.quitAndInstall(false, true))
      }
    } catch (e) {
      console.error('PEMBARUAN_GALAT dialog: ' + String(e?.message ?? e))
    }
  })
}

module.exports = { sambungkan }
