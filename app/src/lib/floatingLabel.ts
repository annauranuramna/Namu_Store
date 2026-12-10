// Ubah label kolom input menjadi floating label yang memakai teks placeholder.
// Teks placeholder dipakai sebagai judul yang naik saat input fokus/terisi.
let terpasang = false

export function pasangFloatingLabel() {
  if (terpasang) return
  terpasang = true

  const proses = () => {
    document.querySelectorAll('.ruas').forEach((ruas) => {
      const input = ruas.querySelector(':scope > .isian, :scope > .isian-tetap') as
        | HTMLInputElement
        | HTMLTextAreaElement
        | HTMLSelectElement
        | null
      if (!input) return

      let label = ruas.querySelector(':scope > .label') as HTMLElement | null
      const placeholder = input.getAttribute('placeholder')

      if (placeholder && placeholder.trim() !== '') {
        if (!label) {
          label = document.createElement('span')
          label.className = 'label'
          ruas.insertBefore(label, input)
        }
        if (label.textContent !== placeholder) {
          label.textContent = placeholder
        }
        if (input.getAttribute('placeholder') !== ' ') {
          input.setAttribute('placeholder', ' ')
        }
        if (!input.getAttribute('aria-label')) {
          input.setAttribute('aria-label', placeholder)
        }
      }
    })
  }

  proses()
  const observer = new MutationObserver(() => proses())
  observer.observe(document.body, { childList: true, subtree: true })
}