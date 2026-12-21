import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, ShieldCheck, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { pesanGalat } from '../lib/format'
import { LABEL_TABEL, type PermintaanIzin, type Peran, type TabelIzin } from '../lib/izin'

type BarisIzin = Record<string, unknown>

/**
 * Permintaan izin ubah atau hapus dari staff. Master melihat yang menunggu keputusan dan bisa
 * menyetujui atau menolak; staff melihat permintaannya sendiri beserta keputusannya. Ditaruh
 * sekali di shell aplikasi supaya semua halaman memakai mekanisme yang sama.
 */
export default function KotakIzin({ peran, onSelesai }: { peran: Peran; onSelesai: () => void }) {
  const [daftar, setDaftar] = useState<PermintaanIzin[]>([])
  const [memuat, setMemuat] = useState(true)
  const [sibukId, setSibukId] = useState<string | null>(null)
  const [galat, setGalat] = useState('')

  // Simpan callback terbaru supaya polling tidak perlu mendaftar ulang listener tiap render.
  const onSelesaiRef = useRef(onSelesai)
  useEffect(() => {
    onSelesaiRef.current = onSelesai
  }, [onSelesai])

  // Status terakhir tiap permintaan, dipakai untuk mendeteksi perubahan (disetujui/ditolak)
  // yang terjadi di sesi lain, misalnya master menyetujui di perangkat lain.
  const statusSebelumRef = useRef<Record<string, string>>({})

  const muat = useCallback(async () => {
    const { data, error } = await supabase
      .from('permintaan_izin_tabel')
      .select('id,tabel,baris_id,aksi,ringkas,alasan,status,catatan_keputusan,dibuat_pada')
      .order('dibuat_pada', { ascending: false })
    setMemuat(false)
    if (error) {
      setDaftar([])
      return
    }
    const baru = (data ?? []).map((q: BarisIzin) => ({
      id: String(q.id),
      tabel: String(q.tabel ?? 'bahan') as TabelIzin,
      baris_id: String(q.baris_id ?? ''),
      aksi: q.aksi === 'hapus' ? 'hapus' : 'ubah',
      ringkas: String(q.ringkas ?? ''),
      alasan: String(q.alasan ?? ''),
      status:
        q.status === 'disetujui' ? 'disetujui' : q.status === 'ditolak' ? 'ditolak' : 'menunggu',
      catatan_keputusan: String(q.catatan_keputusan ?? ''),
      dibuat_pada: String(q.dibuat_pada ?? ''),
    })) as PermintaanIzin[]

    // Deteksi permintaan yang baru disetujui supaya halaman yang terbuka memuat ulang datanya.
    // Hanya picu bila sebelumnya ada status yang tercatat (bukan muatan pertama).
    const lama = statusSebelumRef.current
    const adaDisetujui = Object.keys(lama).length > 0 && baru.some(
      (q) => lama[q.id] === 'menunggu' && q.status === 'disetujui',
    )
    setDaftar(baru)
    const peta: Record<string, string> = {}
    for (const q of baru) peta[q.id] = q.status
    statusSebelumRef.current = peta
    if (adaDisetujui) {
      // Beri tahu seluruh halaman bahwa data baru saja disetujui.
      try {
        window.dispatchEvent(new Event('namu-izin-selesai'))
      } catch {}
      onSelesaiRef.current?.()
    }
  }, [])

  useEffect(() => {
    void muat()
    // Permintaan baru dari form mana pun langsung muncul tanpa muat ulang halaman.
    window.addEventListener('namu-izin', muat)
    return () => window.removeEventListener('namu-izin', muat)
  }, [muat])

  // Ada permintaan yang masih menunggu keputusan? Polling hanya berjalan selama ada yang menunggu,
  // supaya tidak ada query berulang saat tidak ada permintaan izin.
  const adaMenunggu = daftar.some((q) => q.status === 'menunggu')

  // Polling berkala supaya persetujuan yang terjadi di sesi lain (master menyetujui di perangkat
  // lain) tetap terdeteksi dan halaman yang terbuka tidak menyimpan data basi. Hanya aktif
  // selama ada permintaan menunggu; berhenti otomatis saat tidak ada.
  useEffect(() => {
    if (!adaMenunggu) return
    const jeda = window.setInterval(() => {
      void muat()
    }, 20000)
    return () => window.clearInterval(jeda)
  }, [muat, adaMenunggu])

  async function putuskan(q: PermintaanIzin, setuju: boolean) {
    if (sibukId) return
    setSibukId(q.id)
    setGalat('')
    const { error } = await supabase.rpc('putuskan_izin_tabel', {
      p_id: q.id,
      p_setuju: setuju,
      p_catatan: '',
    })
    setSibukId(null)
    if (error) {
      setGalat(`Keputusan gagal disimpan: ${pesanGalat(error)}`)
      return
    }
    await muat()
  }

  const tampil = daftar
    .filter((q) => (peran === 'admin' ? q.status === 'menunggu' : q.status !== 'disetujui'))
    .slice(0, 5)

  if (memuat || tampil.length === 0) return null

  return (
    <section className="kaca flex flex-col gap-3 p-4" aria-label="Permintaan izin">
      <div className="bagian-kepala">
        <div className="flex items-start gap-2.5">
          <span className="ikon-petak" aria-hidden>
            <ShieldCheck size={15} />
          </span>
          <div>
            <h2 className="bagian-judul">
              {peran === 'admin' ? 'Permintaan izin menunggu' : 'Permintaan izin saya'}
            </h2>
            <p className="bagian-sub">
              {peran === 'admin'
                ? 'Setujui untuk menjalankan perubahannya, atau tolak supaya staff mengirim ulang.'
                : 'Perubahan baru berlaku setelah master menyetujuinya.'}
            </p>
          </div>
        </div>
        <span className="chip chip-kaca">{tampil.length} permintaan</span>
      </div>

      <ul className="flex flex-col gap-2">
        {tampil.map((q) => (
          <li
            key={q.id}
            className="kaca-dalam flex flex-wrap items-start justify-between gap-2.5 px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-[0.82rem] font-semibold leading-snug">
                {q.aksi === 'hapus' ? 'Hapus' : 'Ubah'} {LABEL_TABEL[q.tabel] ?? q.tabel}: {q.ringkas}
              </p>
              <p className="bantuan">Alasan: {q.alasan}</p>
              {q.status === 'ditolak' && (
                <p className="bantuan">Ditolak: {q.catatan_keputusan || 'tanpa catatan'}</p>
              )}
            </div>
            {peran === 'admin' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void putuskan(q, true)}
                  disabled={sibukId === q.id}
                  className="tombol tombol-utama tombol-kecil"
                >
                  {sibukId === q.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={13} />
                  )}
                  Setujui
                </button>
                <button
                  type="button"
                  onClick={() => void putuskan(q, false)}
                  disabled={sibukId === q.id}
                  className="tombol tombol-halus tombol-kecil"
                >
                  <X size={13} /> Tolak
                </button>
              </div>
            ) : (
              <span className="chip chip-kaca">
                {q.status === 'menunggu' ? 'Menunggu master' : 'Ditolak'}
              </span>
            )}
          </li>
        ))}
      </ul>

      {galat && (
        <p role="alert" className="pesan pesan-salah">
          {galat}
        </p>
      )}
    </section>
  )
}
