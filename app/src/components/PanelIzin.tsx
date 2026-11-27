import { useState } from 'react'
import { Loader2, Send, ShieldCheck, X } from 'lucide-react'
import { pesanGalat } from '../lib/format'
import { kirimIzin, type MintaIzin } from '../lib/izin'

/**
 * Kotak alasan sebelum permintaan izin dikirim. Staff tidak bisa menyimpan perubahan sendiri,
 * jadi yang dikirim ke master adalah nilai usulan yang sedang ada di form ditambah alasannya.
 */
export default function PanelIzin({
  minta,
  onTutup,
  onTerkirim,
}: {
  minta: MintaIzin
  onTutup: () => void
  onTerkirim: (pesan: string) => void
}) {
  const [alasan, setAlasan] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [galat, setGalat] = useState('')

  async function kirim() {
    if (sibuk) return
    if (!alasan.trim()) {
      setGalat('Tulis dulu alasan permintaan izinnya.')
      return
    }
    setSibuk(true)
    setGalat('')
    const { error } = await kirimIzin(minta, alasan)
    setSibuk(false)
    if (error) {
      setGalat(`Permintaan izin gagal dikirim: ${pesanGalat(error)}`)
      return
    }
    // Daftar permintaan di shell ikut menyegarkan diri tanpa perlu muat ulang halaman.
    window.dispatchEvent(new Event('namu-izin'))
    onTerkirim(`Permintaan izin untuk ${minta.ringkas} terkirim. Master yang memutuskan.`)
  }

  return (
    <section className="kaca flex flex-col gap-3 p-4" aria-label={minta.judul}>
      <div className="bagian-kepala">
        <div className="flex items-start gap-2.5">
          <span className="ikon-petak" aria-hidden>
            <ShieldCheck size={15} />
          </span>
          <div>
            <h2 className="bagian-judul">{minta.judul}</h2>
            <p className="bagian-sub">
              {minta.aksi === 'hapus' ? 'Minta izin menghapus' : 'Minta izin mengubah'} {minta.ringkas}. Perubahan
              belum tersimpan sampai master menyetujuinya.
            </p>
          </div>
        </div>
        <button type="button" onClick={onTutup} className="tombol tombol-halus tombol-kecil" disabled={sibuk}>
          <X size={14} /> Batal
        </button>
      </div>

      <label className="ruas">
        <span className="label">Alasan permintaan</span>
        <textarea
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
          rows={2}
          className="isian"
          placeholder="Contoh: salah ketik jumlah, seharusnya 12 bukan 21."
          disabled={sibuk}
        />
      </label>

      {galat && (
        <p role="alert" className="pesan pesan-salah">
          {galat}
        </p>
      )}

      <div className="flex justify-end">
        <button type="button" onClick={() => void kirim()} className="tombol tombol-utama" disabled={sibuk}>
          {sibuk ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          Kirim permintaan izin
        </button>
      </div>
    </section>
  )
}
