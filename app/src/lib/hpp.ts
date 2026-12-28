// Pembulatan uang dipakai di banyak halaman. Rumus HPP per barang/barang satuan
// lainnya tidak lagi dipakai di sini; hitungannya dilakukan di tempat masing-masing.

export const bulatUang = (n: number) => Math.round(n * 100) / 100