import { PANDUAN } from '../lib/tutorial'
import type { Tab } from '../lib/tab'

export default function Tutorial({ onBukaMenu }: { onBukaMenu: (tab: Tab) => void }) {
  return (
    <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
      <div>
        <h2 className="bagian-judul">Panduan poin 1–{PANDUAN.length}</h2>
        <p className="bagian-sub">
          Pilih satu poin untuk melihat langkah, efek tiap fitur, dan menu yang bisa dibuka. Statusnya menjelaskan fitur
          yang tersedia, termasuk batas demo dan hal yang belum dibuat. Poin baru ditandai di menu Tutorial.
        </p>
      </div>
      <div className="flex flex-col divide-y divide-[var(--garis)]">
        {PANDUAN.map((poin) => {
          const tujuan = poin.tujuan
          return (
            <details key={poin.nomor} className="py-2">
              <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 py-1 font-semibold">
                <span>
                  Poin {poin.nomor}. {poin.judul}
                </span>
                <span className="chip chip-kaca">{poin.status}</span>
              </summary>
              <div className="mt-2 flex flex-col items-start gap-2">
                {poin.langkah.length > 0 ? (
                  <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
                    {poin.langkah.map((langkah) => (
                      <li key={langkah}>{langkah}</li>
                    ))}
                  </ol>
                ) : (
                  <p className="bantuan">Belum ada langkah yang bisa dicoba untuk poin ini.</p>
                )}
                {poin.efek.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold">Efek</p>
                    <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
                      {poin.efek.map((efek) => (
                        <li key={efek}>{efek}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {poin.catatan && <p className="bantuan">{poin.catatan}</p>}
                {tujuan && (
                  <button
                    type="button"
                    className="tombol tombol-halus min-h-11"
                    onClick={() => onBukaMenu(tujuan.tab)}
                  >
                    Buka {tujuan.label}
                  </button>
                )}
              </div>
            </details>
          )
        })}
      </div>
    </section>
  )
}
