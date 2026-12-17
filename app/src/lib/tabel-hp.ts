// Tabel baca-saja di ponsel ditampilkan sebagai kartu bertumpuk supaya kolomnya tidak
// perlu digeser ke samping. Tabel yang berisi isian tetap digulir mendatar.

function labelKepala(tabel: HTMLTableElement): string[] {
  const baris = tabel.tHead?.rows[0]
  if (!baris) return []
  return Array.from(baris.cells, (sel) => (sel.textContent || '').replace(/\s+/g, ' ').trim())
}

function bisaKartu(tabel: HTMLTableElement): boolean {
  if (tabel.closest('.faktur-kertas')) return false
  if (!tabel.tHead || !tabel.tBodies.length) return false
  if (tabel.querySelector('table')) return false
  if (tabel.querySelector('.isian, input, select, textarea, [contenteditable="true"]')) return false
  return true
}

function pasangLabel(tabel: HTMLTableElement, kartu: boolean) {
  tabel.classList.toggle('tabel-hp-kartu', kartu)
  if (!kartu) return

  const label = labelKepala(tabel)
  for (const body of Array.from(tabel.tBodies)) {
    for (const baris of Array.from(body.rows)) {
      const sel = Array.from(baris.cells)
      for (let i = 0; i < sel.length; i += 1) {
        const td = sel[i]
        if (td.colSpan > 1) td.removeAttribute('data-label')
        else td.setAttribute('data-label', label[i] ?? '')
      }
    }
  }
  if (tabel.tFoot) {
    for (const baris of Array.from(tabel.tFoot.rows)) {
      const sel = Array.from(baris.cells)
      for (let i = 0; i < sel.length; i += 1) {
        const td = sel[i]
        if (td.colSpan > 1) td.removeAttribute('data-label')
        else td.setAttribute('data-label', label[i] ?? '')
      }
    }
  }
}

export function pasangTabelHp() {
  const jalan = () => {
    document.querySelectorAll<HTMLTableElement>('table.tabel').forEach((tabel) => {
      pasangLabel(tabel, bisaKartu(tabel))
    })
  }
  jalan()
  // Atribut data-label tidak ikut diamati, jadi pemanggilan langsung tidak berputar.
  const pengamat = new MutationObserver(jalan)
  pengamat.observe(document.body, { childList: true, subtree: true, characterData: true })
  return () => pengamat.disconnect()
}
