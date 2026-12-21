export const TAB_IDS = [
  'bahan',
  'produksi',
  'pengiriman',
  'return',
  'packing-keluar',
  'rejeck',
  'absensi',
  'biaya-operasional',
  'rekap-gaji',
  'laporan-beli',
  'keluar',
  'laporan',
  'tutorial',
] as const

export type Tab = (typeof TAB_IDS)[number]
