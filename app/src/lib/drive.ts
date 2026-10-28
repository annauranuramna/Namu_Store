export type StatusGoogleDrive = {
  tersambung: boolean
  siap: boolean
  akun: string
  mode: 'drive' | 'lokal'
  akar: string
  foto: string
  cadangan: string
  tersimpanAman: boolean
  pesan: string
}

export type HasilMasukDrive = {
  ok: boolean
  pesan: string
  status?: StatusGoogleDrive
}

export type HasilSinkronFoto = {
  ok: boolean
  pesan: string
  mode?: 'drive' | 'lokal'
  diunduh: number
  diunggah: number
  dihapus: number
  total?: number
}

export type HasilBukaFolder = { ok: boolean; pesan: string; tautan?: string }

type JembatanDrive = {
  status: () => Promise<StatusGoogleDrive>
  simpanKonfigurasi: (clientId: string, clientSecret: string) => Promise<HasilMasukDrive>
  masuk: () => Promise<HasilMasukDrive>
  keluar: () => Promise<{ ok: boolean; pesan?: string; status?: StatusGoogleDrive }>
  sinkron: () => Promise<HasilSinkronFoto>
  bukaFolder: (jenis: 'akar' | 'foto' | 'cadangan') => Promise<HasilBukaFolder>
}

declare global {
  interface Window {
    namuDrive?: JembatanDrive
  }
}

export async function statusGoogleDrive(): Promise<StatusGoogleDrive | null> {
  if (!window.namuDrive) return null
  try {
    return await window.namuDrive.status()
  } catch {
    return null
  }
}

export async function simpanKonfigurasiGoogleDrive(
  clientId: string,
  clientSecret: string,
): Promise<HasilMasukDrive> {
  if (!window.namuDrive) {
    return { ok: false, pesan: 'Pengaturan Google hanya bisa diisi lewat aplikasi desktop.' }
  }
  try {
    return await window.namuDrive.simpanKonfigurasi(clientId, clientSecret)
  } catch {
    return { ok: false, pesan: 'Client ID Google tidak bisa disimpan sekarang.' }
  }
}

export async function sambungkanGoogleDrive(): Promise<HasilMasukDrive> {
  if (!window.namuDrive) {
    return { ok: false, pesan: 'Google Drive hanya bisa disambungkan lewat aplikasi desktop.' }
  }
  try {
    return await window.namuDrive.masuk()
  } catch {
    return { ok: false, pesan: 'Google Drive tidak bisa disambungkan sekarang.' }
  }
}

export async function putuskanGoogleDrive() {
  if (!window.namuDrive) return { ok: false, pesan: 'Hanya tersedia di aplikasi desktop.' }
  try {
    return await window.namuDrive.keluar()
  } catch {
    return { ok: false, pesan: 'Google Drive tidak bisa diputuskan sekarang.' }
  }
}

export async function sinkronFotoDrive(): Promise<HasilSinkronFoto> {
  if (!window.namuDrive) {
    return { ok: false, pesan: 'Sinkron foto hanya tersedia di aplikasi desktop.', diunduh: 0, diunggah: 0, dihapus: 0 }
  }
  try {
    return await window.namuDrive.sinkron()
  } catch {
    return { ok: false, pesan: 'Foto belum bisa disinkronkan.', diunduh: 0, diunggah: 0, dihapus: 0 }
  }
}

export async function bukaFolderGoogleDrive(jenis: 'akar' | 'foto' | 'cadangan'): Promise<HasilBukaFolder> {
  if (!window.namuDrive) return { ok: false, pesan: 'Hanya tersedia di aplikasi desktop.' }
  try {
    return await window.namuDrive.bukaFolder(jenis)
  } catch {
    return { ok: false, pesan: 'Folder Google Drive tidak bisa dibuka.' }
  }
}
