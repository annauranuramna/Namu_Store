export const angka = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(n ?? 0))

export const jam = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
