export function muatUlangDenganKonfirmasi(konfirmasi: () => boolean, muatUlang: () => void) {
  if (konfirmasi()) muatUlang()
}
