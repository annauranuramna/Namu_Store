import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Boxes,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Loader2,
  Minus,
  Package,
  Pencil,
  Plus,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { DEMO } from '../lib/mode'
import { angka, galatHapus, numerik, pesanGalat, tanggalTampil } from '../lib/format'

type Bahan = {
  id: string
  kategori: string
  nama: string
  kode: string
  harga: number
  kuantitas: number
  satuan: string
  cara_hitung: string
  produk_per_kemasan: number
}
type Template = { id: string; nama: string; catatan: string; harga_jual: number }
type Isi = { id: string; template_id: string; bahan_id: string; jumlah: number; urutan: number }
/** Bahan yang sedang dikumpulkan untuk satu template, belum disimpan. */
type Susun = { bahan_id: string; jumlah: number; teks: string }
type HppBaris = { bahan_id: string; jumlah: number }
type Catatan = {
  id: string
  tanggal: string
  template_nama: string
  jumlah: number
  harga_jual: number
  hpp_buah: number
  hpp_total: number
  catatan: string
}
type Rinci = {
  bahan_nama: string
  bahan_satuan: string
  harga: number
  terpakai: number
  biaya: number
}
/** Baris v_barang_jadi: stok yang tidak pernah disimpan, selalu diturunkan dari catatan. */
type StokJadi = {
  template_id: string
  template_nama: string
  diproduksi: number
  dikirim: number
  stok: number
}
type Pesan = { nada: 'ok' | 'salah'; teks: string }

const KOSONG_T = { nama: '', catatan: '' }

function hariIni() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function bulat(n: number) {
  return Math.round(n * 1000) / 1000
}

function uang(n: number) {
  return Math.round(n * 100) / 100
}

/** Kotak angka dengan tombol minus/plus. Nilainya disimpan apa adanya supaya ketikan "0,2" tidak berubah. */
function Penghitung({
  label,
  nilai,
  onNilai,
  buta = false,
}: {
  label: string
  nilai: string
  onNilai: (baru: string) => void
  buta?: boolean
}) {
  function geser(arah: number) {
    const dasar = numerik(nilai) || 0
    const tujuan = arah > 0 ? Math.floor(dasar) + 1 : Math.max(0, Math.ceil(dasar) - 1)
    onNilai(angka(tujuan))
  }

  return (
    <span className={`penghitung ${buta ? 'penghitung-buta' : ''}`}>
      <button
        type="button"
        className="penghitung-tombol"
        onClick={() => geser(-1)}
        disabled={buta}
        aria-label={`Kurangi ${label}`}
      >
        <Minus size={14} />
      </button>
      <input
        value={nilai}
        onChange={(e) => onNilai(e.target.value)}
        inputMode="decimal"
        placeholder="0"
        aria-label={label}
        disabled={buta}
        className="isian angka text-right"
      />
      <button
        type="button"
        className="penghitung-tombol"
        onClick={() => geser(1)}
        disabled={buta}
        aria-label={`Tambah ${label}`}
      >
        <Plus size={14} />
      </button>
    </span>
  )
}

export default function Produksi() {
  const [tab, setTab] = useState<'template' | 'catat' | 'stok'>('template')
  const [bahan, setBahan] = useState<Bahan[]>([])
  const [daftar, setDaftar] = useState<Template[]>([])
  const [isi, setIsi] = useState<Isi[]>([])
  const [riwayat, setRiwayat] = useState<Catatan[]>([])
  const [stokJadi, setStokJadi] = useState<StokJadi[]>([])
  const [pesan, setPesan] = useState<Pesan | null>(null)
  const [memuat, setMemuat] = useState(true)
  const [sibuk, setSibuk] = useState(false)

  const [formT, setFormT] = useState(KOSONG_T)
  const [ubahT, setUbahT] = useState<string | null>(null)
  const [kategori, setKategori] = useState('')
  const [centang, setCentang] = useState<Record<string, string>>({})
  const [susun, setSusun] = useState<Susun[]>([])

  const [formC, setFormC] = useState({ template_id: '', tanggal: hariIni(), jumlah: '', harga_jual: '', catatan: '' })
  const [bukaRinci, setBukaRinci] = useState<string | null>(null)
  const [rinci, setRinci] = useState<Rinci[]>([])
  // Nomor permintaan rincian: yang dipakai hanya jawaban paling terakhir, supaya klik cepat
  // di dua baris tidak menyisakan rincian barang yang salah di bawah baris lainnya.
  const rinciVersi = useRef(0)

  const muat = useCallback(async () => {
    const [hBahan, hTemplate, hIsi, hRiwayat, hStok] = await Promise.all([
      supabase
        .from('bahan')
        .select('id,kategori,nama,kode,harga,kuantitas,satuan,cara_hitung,produk_per_kemasan')
        .order('nama', { ascending: true }),
      // harga_jual hanya ada di emulator demo; database asli belum punya kolomnya, jadi
      // mode asli tetap memakai daftar kolom yang sudah dikenal tipenya.
      (DEMO
        ? supabase.from('template').select('*')
        : supabase.from('template').select('id,nama,catatan')
      ).order('nama', { ascending: true }),
      supabase.from('template_bahan').select('id,template_id,bahan_id,jumlah,urutan'),
      (DEMO
        ? supabase
            .from('produksi')
            .select('*')
            .order('tanggal', { ascending: false })
            .order('dibuat_pada', { ascending: false })
        : supabase
            .from('produksi')
            .select('id,tanggal,template_nama,jumlah,hpp_buah,hpp_total,catatan')
            .order('tanggal', { ascending: false })
            .order('dibuat_pada', { ascending: false })
      ),
      supabase
        .from('v_barang_jadi')
        .select('template_id,template_nama,diproduksi,dikirim,stok')
        .order('template_nama', { ascending: true }),
    ])
    setMemuat(false)
    for (const h of [hBahan, hTemplate, hIsi, hRiwayat, hStok]) {
      if (h.error) {
        setPesan({ nada: 'salah', teks: `Data produksi gagal dimuat: ${pesanGalat(h.error, 'baca')}` })
        return false
      }
    }
    setBahan(
      (hBahan.data ?? []).map((b: Record<string, unknown>) => ({
        id: String(b.id),
        kategori: String(b.kategori ?? ''),
        nama: String(b.nama ?? ''),
        kode: String(b.kode ?? ''),
        harga: Number(b.harga ?? 0),
        kuantitas: Number(b.kuantitas ?? 0),
        satuan: String(b.satuan ?? ''),
        cara_hitung: String(b.cara_hitung ?? 'piece'),
        produk_per_kemasan: Number(b.produk_per_kemasan ?? 0),
      })),
    )
    setDaftar(
      (hTemplate.data ?? []).map((t: Record<string, unknown>) => ({
        id: String(t.id),
        nama: String(t.nama ?? ''),
        catatan: String(t.catatan ?? ''),
        harga_jual: Number(t.harga_jual ?? 0),
      })),
    )
    setIsi(
      (hIsi.data ?? []).map((m: Record<string, unknown>) => ({
        id: String(m.id),
        template_id: String(m.template_id),
        bahan_id: String(m.bahan_id),
        jumlah: Number(m.jumlah ?? 0),
        urutan: Number(m.urutan ?? 1),
      })),
    )
    setRiwayat(
      (hRiwayat.data ?? []).map((p: Record<string, unknown>) => ({
        id: String(p.id),
        tanggal: String(p.tanggal ?? ''),
        template_nama: String(p.template_nama ?? ''),
        jumlah: Number(p.jumlah ?? 0),
        harga_jual: Number(p.harga_jual ?? 0),
        hpp_buah: Number(p.hpp_buah ?? 0),
        hpp_total: Number(p.hpp_total ?? 0),
        catatan: String(p.catatan ?? ''),
      })),
    )
    setStokJadi(
      (hStok.data ?? []).map((s: Record<string, unknown>) => ({
        template_id: String(s.template_id),
        template_nama: String(s.template_nama ?? ''),
        diproduksi: Number(s.diproduksi ?? 0),
        dikirim: Number(s.dikirim ?? 0),
        stok: Number(s.stok ?? 0),
      })),
    )
    return true
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const petaBahan = useMemo(() => new Map(bahan.map((b) => [b.id, b])), [bahan])
  const stokSiap = useMemo(() => stokJadi.reduce((a, s) => a + s.stok, 0), [stokJadi])
  const isiUrut = useCallback(
    (id: string) => isi.filter((m) => m.template_id === id).sort((a, b) => a.urutan - b.urutan),
    [isi],
  )

  // Angka yang sama dengan fun.perlu_bahan() di database: berapa satuan beli yang habis
  // untuk `pakai` produk. Bahan berkemasan memakai takaran dari Daftar Bahan.
  function perluDari(b: Bahan | undefined, jumlah: number, pakai: number) {
    if (!b) return 0
    if (b.cara_hitung === 'kemasan') return b.produk_per_kemasan > 0 ? bulat(pakai / b.produk_per_kemasan) : 0
    return jumlah > 0 ? bulat(jumlah * pakai) : 0
  }

  // Bahan berkemasan dinilai dari pecahan aslinya, bukan dari terpakai yang sudah dibulatkan,
  // sama seperti catat_produksi: 50 produk dari takaran 150 tetap Rp 100 per produk.
  function biayaDari(b: Bahan | undefined, jumlah: number, pakai: number) {
    if (!b || !(pakai > 0)) return 0
    if (b.cara_hitung === 'kemasan') {
      return b.produk_per_kemasan > 0 ? uang((pakai / b.produk_per_kemasan) * b.harga) : 0
    }
    return jumlah > 0 ? uang(jumlah * pakai * b.harga) : 0
  }

  function lengkapBahan(b: Bahan | undefined, jumlah: number) {
    if (!b) return false
    return b.cara_hitung === 'kemasan' ? b.produk_per_kemasan > 0 : jumlah > 0
  }

  function hppDari(rows: HppBaris[]) {
    let total = 0
    for (const m of rows) total += biayaDari(petaBahan.get(m.bahan_id), m.jumlah, 1)
    return total
  }

  function hppTemplate(id: string) {
    return hppDari(isiUrut(id))
  }

  // ---------- wizard template ----------

  const daftarKategori = useMemo(() => {
    const set = new Set(bahan.map((b) => b.kategori).filter(Boolean))
    return [...set].sort((a, b) => a.localeCompare(b, 'id'))
  }, [bahan])

  const sudahSusun = useMemo(() => new Set(susun.map((s) => s.bahan_id)), [susun])

  const calonList = useMemo(
    () => (kategori ? bahan.filter((b) => b.kategori === kategori && !sudahSusun.has(b.id)) : []),
    [bahan, kategori, sudahSusun],
  )

  const susunSah = susun.length > 0 && susun.every((s) => lengkapBahan(petaBahan.get(s.bahan_id), s.jumlah))
  const hppSiap = uang(hppDari(susun))

  function centangBahan(id: string, aktif: boolean) {
    setCentang((lama) => {
      const baru = { ...lama }
      if (aktif) {
        if (!baru[id]) baru[id] = petaBahan.get(id)?.cara_hitung === 'kemasan' ? '' : '1'
      } else {
        delete baru[id]
      }
      return baru
    })
  }

  function kunciPilihan() {
    const tercentang = Object.keys(centang)
    if (!tercentang.length) return setPesan({ nada: 'salah', teks: 'Centang dulu bahan yang mau dipakai.' })
    const belum = tercentang.filter((id) => !lengkapBahan(petaBahan.get(id), numerik(centang[id]) || 0))
    if (belum.length) {
      return setPesan({
        nada: 'salah',
        teks:
          `Angka ${belum.map((id) => petaBahan.get(id)?.nama ?? id).join(', ')} belum lengkap. ` +
          'Bahan per produk: tulis butuh untuk 1 produk. Bahan per kemasan: isi takarannya di Daftar Bahan.',
      })
    }
    const baru = tercentang
      .filter((id) => !sudahSusun.has(id))
      .map((id) => {
        const b = petaBahan.get(id)
        const kemasan = b?.cara_hitung === 'kemasan'
        return { bahan_id: id, jumlah: kemasan ? 0 : numerik(centang[id]), teks: kemasan ? '' : centang[id] }
      })
    setSusun((lama) => [...lama, ...baru])
    setCentang({})
    setKategori('')
    setPesan({ nada: 'ok', teks: `${baru.length} bahan masuk komposisi. Pilih kategori lain kalau masih ada.` })
  }

  function ubahSusun(id: string, perubahan: Partial<Susun>) {
    setSusun((lama) => lama.map((s) => (s.bahan_id === id ? { ...s, ...perubahan } : s)))
  }

  function keluarBahan(id: string) {
    setSusun((lama) => lama.filter((s) => s.bahan_id !== id))
  }

  function resetWizard() {
    setFormT(KOSONG_T)
    setUbahT(null)
    setKategori('')
    setCentang({})
    setSusun([])
  }

  async function buatTemplate(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    const nama = formT.nama.trim()
    if (!nama) return setPesan({ nada: 'salah', teks: 'Nama template belum diisi.' })
    if (!susun.length) {
      return setPesan({ nada: 'salah', teks: 'Belum ada bahan. Centang bahannya, lalu tekan Pilih Bahan.' })
    }
    if (!susunSah) {
      return setPesan({
        nada: 'salah',
        teks: 'Ada bahan yang angkanya belum lengkap: butuh per 1 produk, atau takaran di Daftar Bahan.',
      })
    }

    const ubah = ubahT
    // Bahan berkemasan tidak menyimpan angka kebutuhan: takarannya hidup di Daftar Bahan, jadi
    // kolom jumlahnya null. Aturan ini dipakai dua kali — daftar yang baru dan snapshot yang
    // dikembalikan kalau sisipan gagal. Angka 0 hasil koersi dari daftar di layar dulu masuk ke
    // snapshot, CHECK database menolaknya, dan komposisi lama hilang seluruhnya.
    const barisIsi = (s: { bahan_id: string; jumlah: number }, i: number) => ({
      bahan_id: s.bahan_id,
      jumlah: petaBahan.get(s.bahan_id)?.cara_hitung === 'kemasan' ? null : s.jumlah,
      urutan: i + 1,
    })
    const baris = susun.map(barisIsi)
    const nilai = { nama, catatan: formT.catatan.trim() }
    let id = ubah ?? ''
    let galat: string | null = null
    let ganda = false

    setSibuk(true)
    setPesan(null)

    if (ubah) {
      const { error } = await supabase.from('template').update(nilai).eq('id', ubah)
      if (error) {
        galat = pesanGalat(error)
        ganda = error.code === '23505'
      }
    } else {
      const { data, error } = await supabase.from('template').insert(nilai).select('id').single()
      if (error) {
        galat = pesanGalat(error)
        ganda = error.code === '23505'
      } else if (data?.id) {
        id = String(data.id)
      }
    }

    if (!galat && id) {
      const baru = baris.map((b) => ({ ...b, template_id: id }))
      if (ubah) {
        // Komposisi ditulis ulang, bukan disisipkan di samping yang lama. Karena itu bekal lama
        // disimpan dulu: kalau sisipan gagal setelah hapusan jalan, template tidak boleh
        // tinggal tanpa bahan sama sekali.
        const lama = isiUrut(ubah).map(barisIsi)
        const { error } = await supabase.from('template_bahan').delete().eq('template_id', ubah)
        if (error) galat = pesanGalat(error)
        if (!galat) {
          const { error: masuk } = await supabase.from('template_bahan').insert(baru)
          if (masuk) {
            galat = pesanGalat(masuk)
            const { error: pulih } = await supabase
              .from('template_bahan')
              .insert(lama.map((b) => ({ ...b, template_id: id })))
            galat += pulih
              ? ' Komposisi bahan lama juga gagal dikembalikan — buka template ini dan tulis bahan-bahannya lagi.'
              : ' Komposisi bahan lama sudah dikembalikan.'
          }
        }
      } else {
        const { error } = await supabase.from('template_bahan').insert(baru)
        if (error) galat = pesanGalat(error)
      }
    }

    setSibuk(false)
    if (galat) {
      return setPesan({
        nada: 'salah',
        teks: ganda ? `Template “${nama}” sudah ada.` : `Template gagal disimpan: ${galat}`,
      })
    }

    // muat() sudah menampilkan galatnya sendiri; pesan "tersimpan" tidak boleh menimpanya,
    // kalau tidak layar bisa terlihat sukses padahal daftarnya tidak terisi ulang.
    const terisi = await muat()
    if (!terisi) return
    resetWizard()
    setPesan({
      nada: 'ok',
      teks: ubah
        ? `Template “${nama}” diperbarui: ${baris.length} bahan, HPP 1 produk Rp ${angka(hppSiap)}.`
        : `Template “${nama}” dibuat dengan ${baris.length} bahan. HPP 1 produk Rp ${angka(hppSiap)}.`,
    })
  }

  async function hapusTemplate(t: Template) {
    if (sibuk) return
    setSibuk(true)
    setPesan(null)
    const { error } = await supabase.from('template').delete().eq('id', t.id)
    if (error) {
      setSibuk(false)
      return setPesan({
        nada: 'salah',
        teks: galatHapus(
          error,
          `Template “${t.nama}” sudah punya catatan produksi atau tercatat di Data Pengiriman, jadi tidak bisa dihapus.`,
          t.nama,
        ),
      })
    }
    if (ubahT === t.id) resetWizard()
    // Form Catat produksi bisa sedang menunjuk template ini. Kalau tidak dilepas, angka yang
    // tersisa di layar membuat tombolnya tetap bisa ditekan untuk barang yang sudah dihapus.
    if (formC.template_id === t.id) setFormC((lama) => ({ ...lama, template_id: '' }))
    const berhasil = await muat()
    setSibuk(false)
    if (!berhasil) return
    setPesan({ nada: 'ok', teks: `Template “${t.nama}” dihapus.` })
  }

  function mulaiUbahTemplate(t: Template) {
    setUbahT(t.id)
    setKategori('')
    setCentang({})
    setFormT({ nama: t.nama, catatan: t.catatan })
    setSusun(
      isiUrut(t.id).map((m) => {
        const kemasan = petaBahan.get(m.bahan_id)?.cara_hitung === 'kemasan'
        return { bahan_id: m.bahan_id, jumlah: m.jumlah, teks: kemasan ? '' : angka(m.jumlah) }
      }),
    )
    setPesan(null)
  }

  // Baris tabel boleh dipakai untuk membuka template, tapi tidak boleh menimpa komposisi yang
  // masih ditulis: seluruh angka yang belum disimpan hilang kalau itu dibiarkan.
  function bukaTemplateAman(t: Template) {
    if (t.id === ubahT) return
    if (susun.length > 0) {
      setPesan({
        nada: 'salah',
        teks: `Komposisi template “${formT.nama.trim() || 'tanpa nama'}” belum disimpan. Tekan Simpan dulu, atau Batal kalau mau pindah ke template “${t.nama}”.`,
      })
      return
    }
    mulaiUbahTemplate(t)
  }

  // ---------- catat produksi ----------
  // Harga jual sudah diketahui pemilik per produk, jadi isiannya langsung terisi saat
  // template dipilih — bukan diketik ulang tiap kali produksi.
  function pilihTemplateC(id: string) {
    const t = daftar.find((x) => x.id === id)
    setFormC((lama) => ({
      ...lama,
      template_id: id,
      harga_jual: t && t.harga_jual > 0 ? angka(t.harga_jual) : '',
    }))
  }

  const templateCatat = useMemo(() => daftar.find((t) => t.id === formC.template_id) ?? null, [daftar, formC.template_id])
  const isiCatat = useMemo(
    () => (formC.template_id ? isiUrut(formC.template_id) : []),
    [formC.template_id, isiUrut],
  )

  const pratinjau = useMemo(() => {
    const ketik = numerik(formC.jumlah)
    // Jumlah produk harus utuh; angka pecahan sengaja tidak dibulatkan diam-diam supaya
    // layar tidak menampilkan hitungan yang berbeda dari yang akan disimpan.
    const pakai = Number.isInteger(ketik) && ketik > 0 ? ketik : 0
    const baris = isiCatat.map((m) => {
      const b = petaBahan.get(m.bahan_id)
      const perlu = perluDari(b, m.jumlah, pakai)
      const sisa = b ? b.kuantitas : 0
      return {
        m,
        b,
        perlu,
        kurang: perlu > sisa ? bulat(perlu - sisa) : 0,
        biaya: biayaDari(b, m.jumlah, pakai),
      }
    })
    const totalRaw = baris.reduce((a, x) => a + x.biaya, 0)
    const total = pakai ? uang(totalRaw) : 0
    const tulisJual = formC.harga_jual.trim()
    const jualMentah = numerik(formC.harga_jual)
    const jualSalah = tulisJual !== '' && (!Number.isFinite(jualMentah) || jualMentah < 0)
    // Harga jual yang belum diketahui boleh dikosongkan; untung baru dihitung setelah ada angkanya.
    const jual = jualSalah || tulisJual === '' ? 0 : uang(jualMentah)
    const perBuah = pakai ? uang(totalRaw / pakai) : 0
    return {
      baris,
      total,
      pakai,
      perBuah,
      jual,
      jualSalah,
      untung: jual > 0 && pakai ? uang(jual - perBuah) : 0,
      totalJual: jual > 0 ? uang(jual * pakai) : 0,
      kurang: baris.filter((x) => x.kurang > 0),
    }
  }, [formC.jumlah, formC.harga_jual, isiCatat, petaBahan])

  async function simpanCatatan(e: React.FormEvent) {
    e.preventDefault()
    if (sibuk) return
    if (!formC.template_id) return setPesan({ nada: 'salah', teks: 'Pilih dulu template barangnya.' })
    if (!isiCatat.length) return setPesan({ nada: 'salah', teks: 'Template ini belum punya bahan. Isi dulu di tab Template barang.' })
    const ketik = numerik(formC.jumlah)
    if (!Number.isFinite(ketik) || ketik <= 0) {
      return setPesan({ nada: 'salah', teks: 'Jumlah produk harus angka dan lebih dari nol.' })
    }
    if (!Number.isInteger(ketik)) {
      return setPesan({
        nada: 'salah',
        teks: 'Jumlah produk harus utuh. Tulis 25, bukan 25,5 — tidak ada setengah barang jadi yang dikirim.',
      })
    }
    const jumlah = ketik
    const tulisJual = formC.harga_jual.trim()
    const jualKetik = numerik(formC.harga_jual)
    if (tulisJual !== '' && (!Number.isFinite(jualKetik) || jualKetik < 0)) {
      return setPesan({ nada: 'salah', teks: 'Harga jual harus angka dan tidak boleh minus.' })
    }

    setSibuk(true)
    setPesan(null)
    const kirim: Record<string, unknown> = {
      p_template_id: formC.template_id,
      p_jumlah: jumlah,
      p_tanggal: formC.tanggal || hariIni(),
      p_catatan: formC.catatan.trim(),
    }
    // Kolom harga jual baru ada di mode demo; mode asli tetap memanggil fungsi yang sama.
    if (DEMO) kirim.p_harga_jual = tulisJual === '' ? null : jualKetik
    const { data, error } = await supabase.rpc('catat_produksi', kirim)
    setSibuk(false)
    if (error) return setPesan({ nada: 'salah', teks: pesanGalat(error) })

    // Catatannya sudah pasti masuk, jadi form dibersihkan duluan: kalau daftarnya gagal dimuat
    // ulang, operator tidak bisa menekan Simpan dua kali untuk produksi yang sama.
    setFormC({ template_id: '', tanggal: hariIni(), jumlah: '', harga_jual: '', catatan: '' })
    const terisi = await muat()
    if (!terisi) return
    const hasil = Array.isArray(data) ? data[0] : data
    const nama = templateCatat?.nama ?? 'produk'
    const hpp = Number(hasil?.hpp_buah ?? 0)
    const total = Number(hasil?.hpp_total ?? 0)
    const jual = Number(hasil?.harga_jual ?? 0)
    setPesan({
      nada: 'ok',
      teks:
        jual > 0
          ? `${nama} ${angka(jumlah)} barang tercatat. HPP 1 produk Rp ${angka(hpp)}, harga jual Rp ${angka(jual)}, untung Rp ${angka(uang(jual - hpp))}. Stok bahan sudah dipotong.`
          : `${nama} ${angka(jumlah)} barang tercatat. HPP 1 produk Rp ${angka(hpp)}, total Rp ${angka(total)}. Stok bahan sudah dipotong.`,
    })
  }

  async function bukaDetail(p: Catatan) {
    if (bukaRinci === p.id) {
      rinciVersi.current += 1
      setBukaRinci(null)
      setRinci([])
      return
    }
    const versi = ++rinciVersi.current
    setBukaRinci(p.id)
    setRinci([])
    const { data, error } = await supabase
      .from('produksi_bahan')
      .select('bahan_nama,bahan_satuan,harga,terpakai,biaya')
      .eq('produksi_id', p.id)
      .order('urutan', { ascending: true })
    if (versi !== rinciVersi.current) return
    if (error) return setPesan({ nada: 'salah', teks: `Rincian gagal dimuat: ${pesanGalat(error, 'baca')}` })
    setRinci(
      (data ?? []).map((r: Record<string, unknown>) => ({
        bahan_nama: String(r.bahan_nama ?? ''),
        bahan_satuan: String(r.bahan_satuan ?? ''),
        harga: Number(r.harga ?? 0),
        terpakai: Number(r.terpakai ?? 0),
        biaya: Number(r.biaya ?? 0),
      })),
    )
  }

  const belumAdaBahan = bahan.length === 0

  const tombolSimpanCatat = (
    <button
      type="submit"
      className="tombol tombol-utama"
      disabled={sibuk || !formC.template_id || pratinjau.kurang.length > 0 || pratinjau.jualSalah}
    >
      {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
      Simpan catatan
    </button>
  )

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <div className="segmen" role="group" aria-label="Bagian produksi">
        <button type="button" onClick={() => setTab('template')} aria-pressed={tab === 'template'}>
          <Package size={15} /> Template barang
        </button>
        <button type="button" onClick={() => setTab('catat')} aria-pressed={tab === 'catat'}>
          <ClipboardList size={15} /> Catat produksi
        </button>
        <button type="button" onClick={() => setTab('stok')} aria-pressed={tab === 'stok'}>
          <Warehouse size={15} /> Stock barang
        </button>
      </div>

      {pesan && (
        <p role="alert" className={`pesan ${pesan.nada === 'ok' ? 'pesan-ok' : 'pesan-salah'}`}>
          {pesan.nada === 'ok' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          ) : (
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
          )}
          {pesan.teks}
        </p>
      )}

      {memuat ? (
        <section className="kaca kosong flex-1 justify-center p-6">
          <Loader2 size={20} className="animate-spin text-[var(--color-masuk)]" aria-label="Memuat" />
          <p className="kosong-judul">Memuat data produksi…</p>
        </section>
      ) : tab === 'template' ? (
        <>
          <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  {ubahT ? <Pencil size={15} /> : <Plus size={15} />}
                </span>
                <div>
                  <h2 className="bagian-judul">{ubahT ? 'Ubah template' : 'Buat template barang'}</h2>
                  <p className="bagian-sub">
                    Tulis nama barangnya dulu, lalu centang bahan yang dipakai untuk membuat 1 barang.
                  </p>
                </div>
              </div>
              {susun.length > 0 && <span className="chip chip-kaca">HPP 1 produk Rp {angka(hppSiap)}</span>}
            </div>

            {belumAdaBahan ? (
              <p className="bantuan">
                Daftar bahan masih kosong. Isi menu Daftar Bahan dulu, baru template bisa dibuat.
              </p>
            ) : (
              <form className="flex flex-col gap-4" onSubmit={buatTemplate}>
                <div className="grid gap-3.5 sm:grid-cols-12">
                  <label className="ruas sm:col-span-4">
                    <span className="label">Nama barang</span>
                    <input
                      value={formT.nama}
                      onChange={(e) => setFormT((lama) => ({ ...lama, nama: e.target.value }))}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Mis. Celengan Ka&apos;bah"
                      aria-label="Nama template"
                      className="isian"
                    />
                  </label>
                  <label className="ruas sm:col-span-8">
                    <span className="label">Catatan (boleh kosong)</span>
                    <input
                      value={formT.catatan}
                      onChange={(e) => setFormT((lama) => ({ ...lama, catatan: e.target.value }))}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Mis. ukuran 10 cm, motif biasa"
                      aria-label="Catatan template"
                      className="isian"
                    />
                  </label>
                </div>

                <div className="kaca-dalam flex flex-col gap-3 p-3">
                  <div className="grid items-end gap-3.5 sm:grid-cols-12">
                    <label className="ruas sm:col-span-4">
                      <span className="label">Kategori bahan</span>
                      <select
                        value={kategori}
                        onChange={(e) => {
                          setKategori(e.target.value)
                          setCentang({})
                        }}
                        aria-label="Kategori bahan template"
                        className="isian"
                      >
                        <option value="">Pilih kategori…</option>
                        {daftarKategori.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="bantuan sm:col-span-8">
                      {!kategori
                        ? 'Pilih satu kategori dulu. Bahan di kategori itu muncul di bawah, lengkap dengan stok dan harganya.'
                        : calonList.length === 0
                          ? `Semua bahan kategori ${kategori} sudah masuk komposisi.`
                          : `${calonList.length} bahan kategori ${kategori} belum masuk komposisi. Centang yang dipakai, lalu tulis kebutuhannya.`}
                    </p>
                  </div>

                  {calonList.length > 0 && (
                    <>
                      <div className="tabel-gulir">
                        <table className="tabel">
                          <thead>
                            <tr>
                              <th className="w-14">Pilih</th>
                              <th>Bahan di gudang</th>
                              <th className="w-36 text-right">Harga (Rp)</th>
                              <th className="w-28 text-right">Stok</th>
                              <th className="w-44 text-right">Butuh untuk 1 produk</th>
                            </tr>
                          </thead>
                          <tbody>
                            {calonList.map((b) => {
                              const aktif = b.id in centang
                              return (
                                <tr key={b.id} className={aktif ? 'baris-ubah' : undefined}>
                                  <td>
                                    <input
                                      type="checkbox"
                                      checked={aktif}
                                      onChange={(e) => centangBahan(b.id, e.target.checked)}
                                      aria-label={`Centang bahan ${b.kode}`}
                                      className="cek-bahan"
                                    />
                                  </td>
                                  <td>
                                    <p className="font-semibold leading-snug">{b.nama}</p>
                                    <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">{b.kode}</p>
                                  </td>
                                  <td className="angka text-right">
                                    Rp {angka(b.harga)}
                                    {b.satuan && (
                                      <span className="text-[0.7rem] text-[var(--tinta-samar)]"> / {b.satuan}</span>
                                    )}
                                  </td>
                                  <td
                                    className={`angka text-right ${b.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}
                                  >
                                    {angka(b.kuantitas)} {b.satuan}
                                  </td>
                                  <td className="text-right">
                                    {b.cara_hitung === 'kemasan' ? (
                                      <span
                                        className={`text-[0.75rem] ${
                                          b.produk_per_kemasan > 0
                                            ? 'text-[var(--tinta-samar)]'
                                            : 'text-[var(--color-keluar)]'
                                        }`}
                                      >
                                        {b.produk_per_kemasan > 0
                                          ? `1 ${b.satuan || 'kemasan'} untuk ${angka(b.produk_per_kemasan)} produk`
                                          : 'Isi takarannya di Daftar Bahan'}
                                      </span>
                                    ) : (
                                      <Penghitung
                                        buta={!aktif}
                                        label={`Butuh 1 produk ${b.kode}`}
                                        nilai={centang[b.id] ?? ''}
                                        onNilai={(v) => setCentang((lama) => ({ ...lama, [b.id]: v }))}
                                      />
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex justify-end">
                        <button type="button" className="tombol tombol-utama" onClick={kunciPilihan}>
                          <Plus size={16} />
                          Pilih Bahan
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <div className="bagian-kepala">
                    <div className="flex items-start gap-2.5">
                      <span className="ikon-petak" aria-hidden>
                        <Boxes size={15} />
                      </span>
                      <h3 className="bagian-judul">Komposisi 1 produk</h3>
                    </div>
                    <span className="chip chip-kaca">{susun.length} bahan</span>
                  </div>

                  {susun.length === 0 ? (
                    <p className="bantuan">
                      Belum ada bahan. Centang bahan di atas, lalu tekan <b>Pilih Bahan</b> untuk menguncinya ke sini.
                    </p>
                  ) : (
                    <div className="tabel-gulir">
                      <table className="tabel">
                        <thead>
                          <tr>
                            <th className="w-10">No.</th>
                            <th>Bahan</th>
                            <th className="w-44 text-right">Butuh untuk 1 produk</th>
                            <th className="w-28 text-right">Harga</th>
                            <th className="w-32 text-right">Biaya 1 produk</th>
                            <th className="w-28 text-right">Sisa stok</th>
                            <th className="w-12 text-right">Hapus</th>
                          </tr>
                        </thead>
                        <tbody>
                          {susun.map((s, i) => {
                            const b = petaBahan.get(s.bahan_id)
                            const kode = b?.kode ?? 'bahan terhapus'
                            const kemasan = b?.cara_hitung === 'kemasan'
                            const perProduk = biayaDari(b, s.jumlah, 1)
                            return (
                              <tr key={s.bahan_id}>
                                <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                                <td>
                                  <p className="font-semibold leading-snug">{b?.nama ?? 'Bahan terhapus'}</p>
                                  <p className="mono text-[0.7rem] text-[var(--tinta-samar)]">
                                    {kode} · {b?.kategori ?? ''}
                                  </p>
                                </td>
                                <td className="text-right">
                                  {kemasan ? (
                                    <span
                                      className={`text-[0.75rem] ${
                                        b && b.produk_per_kemasan > 0
                                          ? 'text-[var(--tinta-samar)]'
                                          : 'text-[var(--color-keluar)]'
                                      }`}
                                    >
                                      {b && b.produk_per_kemasan > 0
                                        ? `1 ${b.satuan || 'kemasan'} untuk ${angka(b.produk_per_kemasan)} produk`
                                        : 'takaran belum diisi di Daftar Bahan'}
                                    </span>
                                  ) : (
                                    <Penghitung
                                      label={`Pakai ${kode}`}
                                      nilai={s.teks}
                                      onNilai={(v) => ubahSusun(s.bahan_id, { teks: v, jumlah: bulat(numerik(v)) || 0 })}
                                    />
                                  )}
                                </td>
                                <td className="angka text-right">Rp {angka(b?.harga ?? 0)}</td>
                                <td className="angka text-right font-semibold">Rp {angka(uang(perProduk))}</td>
                                <td
                                  className={`angka text-right ${b && b.kuantitas <= 0 ? 'text-[var(--color-keluar)]' : ''}`}
                                >
                                  {angka(b?.kuantitas ?? 0)} {b?.satuan ?? ''}
                                </td>
                                <td className="text-right">
                                  <button
                                    type="button"
                                    onClick={() => keluarBahan(s.bahan_id)}
                                    title="Keluarkan bahan dari komposisi"
                                    aria-label={`Keluarkan ${kode}`}
                                    className="tautan-ikon tautan-bahaya"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <p className="bantuan">
                    <b>Dihitung per produk</b>: tulis berapa lembar atau berapa buah yang habis untuk 1 barang.
                    <b> Dihitung per kemasan</b>: untuk bahan yang dipakai dikit-dikit, mis. lem, tinta atau resin —
                    angkanya sudah ditulis di Daftar Bahan (1 kaleng untuk berapa produk) dan tidak perlu ditebak di
                    sini. Dua-duanya memotong stok gudang sebanding jumlah yang dibuat, dan produksi ditolak kalau
                    stoknya tidak cukup.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="bantuan">
                    {!formT.nama.trim()
                      ? 'Isi nama barangnya dulu di atas.'
                      : susun.length === 0
                        ? 'Centang minimal satu bahan, lalu tekan Pilih Bahan.'
                        : !susunSah
                          ? 'Jumlah pemakaian tiap bahan harus lebih dari nol.'
                          : `Siap dibuat: ${susun.length} bahan, HPP 1 produk Rp ${angka(hppSiap)}.`}
                  </span>
                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    {ubahT && (
                      <button type="button" className="tombol tombol-batal" onClick={resetWizard}>
                        <X size={15} />
                        Batal
                      </button>
                    )}
                    <button
                      type="submit"
                      className="tombol tombol-utama"
                      disabled={sibuk || !formT.nama.trim() || !susunSah}
                    >
                      {sibuk ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      {ubahT ? 'Simpan perubahan' : 'Buat Template'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <Package size={15} />
                </span>
                <div>
                  <h2 className="bagian-judul">Daftar template</h2>
                  <p className="bagian-sub">Tekan sebuah baris untuk mengubah komposisinya di form atas.</p>
                </div>
              </div>
              <span className="chip chip-kaca">{daftar.length} template</span>
            </div>

            {daftar.length === 0 ? (
              <div className="kosong flex-1 justify-center">
                <span className="kosong-ikon">
                  <Package size={20} />
                </span>
                <p className="kosong-teks">Belum ada template. Buat satu di form atas.</p>
              </div>
            ) : (
              <div className="tabel-gulir">
                <table className="tabel">
                  <thead>
                    <tr>
                      <th className="w-10">No.</th>
                      <th>Nama Template</th>
                      <th className="w-24 text-right">Bahan</th>
                      <th className="w-36 text-right">HPP 1 Produk</th>
                      <th className="w-12 text-right">Ubah</th>
                      <th className="w-12 text-right">Hapus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daftar.map((t, i) => (
                      <tr
                        key={t.id}
                        className={t.id === ubahT ? 'baris-ubah' : undefined}
                        onClick={() => bukaTemplateAman(t)}
                      >
                        <td className="angka text-[0.72rem] text-[var(--tinta-samar)]">{i + 1}</td>
                        <td>
                          <p className="font-semibold leading-snug">{t.nama}</p>
                          {t.catatan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{t.catatan}</p>}
                        </td>
                        <td className="angka text-right">{isiUrut(t.id).length}</td>
                        <td className="angka text-right font-semibold">Rp {angka(hppTemplate(t.id))}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              bukaTemplateAman(t)
                            }}
                            disabled={sibuk}
                            title="Ubah nama template"
                            aria-label={`Ubah ${t.nama}`}
                            className="tautan-ikon"
                          >
                            <Pencil size={14} />
                          </button>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              void hapusTemplate(t)
                            }}
                            disabled={sibuk}
                            title="Hapus template"
                            aria-label={`Hapus ${t.nama}`}
                            className="tautan-ikon tautan-bahaya"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

        </>
      ) : tab === 'catat' ? (
        <>
          <section className="kaca flex flex-col gap-4 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <ClipboardList size={15} />
                </span>
                <div>
                  <h2 className="bagian-judul">Catat produksi</h2>
                  <p className="bagian-sub">
                    Pilih template, tulis berapa yang jadi hari ini. HPP dan stok bahan dihitung sendiri.
                  </p>
                </div>
              </div>
              {pratinjau.total > 0 && (
                <span className="chip chip-kaca">Total Rp {angka(pratinjau.total)}</span>
              )}
            </div>

            {daftar.length === 0 ? (
              <p className="bantuan">
                Belum ada template. Buat dulu di tab Template barang, baru produksi bisa dicatat.
              </p>
            ) : (
              <form className="grid gap-3.5 sm:grid-cols-12" onSubmit={simpanCatatan}>
                <label className="ruas sm:col-span-4">
                  <span className="label">Barang yang dibuat</span>
                  <select
                    value={formC.template_id}
                    onChange={(e) => pilihTemplateC(e.target.value)}
                    aria-label="Template produksi"
                    className="isian"
                  >
                    <option value="">Pilih template…</option>
                    {daftar.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nama}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ruas sm:col-span-3">
                  <span className="label">Tanggal</span>
                  <input
                    type="date"
                    value={formC.tanggal}
                    onChange={(e) => setFormC((lama) => ({ ...lama, tanggal: e.target.value }))}
                    aria-label="Tanggal produksi"
                    className="isian"
                  />
                </label>

                <label className="ruas sm:col-span-2">
                  <span className="label">Jumlah produk</span>
                  <input
                    value={formC.jumlah}
                    onChange={(e) => setFormC((lama) => ({ ...lama, jumlah: e.target.value }))}
                    inputMode="numeric"
                    placeholder="0"
                    aria-label="Jumlah produk"
                    className="isian angka text-right"
                  />
                </label>

                {DEMO && (
                  <label className="ruas sm:col-span-3">
                    <span className="label">Harga jual 1 pcs</span>
                    <input
                      value={formC.harga_jual}
                      onChange={(e) => setFormC((lama) => ({ ...lama, harga_jual: e.target.value }))}
                      inputMode="decimal"
                      placeholder="0"
                      aria-label="Harga jual 1 pcs"
                      className="isian angka text-right"
                    />
                  </label>
                )}

                {!DEMO && <div className="flex items-end justify-end sm:col-span-3">{tombolSimpanCatat}</div>}

                <label className={DEMO ? 'ruas sm:col-span-9' : 'ruas sm:col-span-12'}>
                  <span className="label">Catatan (boleh kosong)</span>
                  <input
                    value={formC.catatan}
                    onChange={(e) => setFormC((lama) => ({ ...lama, catatan: e.target.value }))}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Mis. lembur dua orang, motif Ramadhan"
                    aria-label="Catatan produksi"
                    className="isian"
                  />
                </label>

                {DEMO && <div className="flex items-end justify-end sm:col-span-3">{tombolSimpanCatat}</div>}

                {formC.template_id && pratinjau.baris.length > 0 && (
                  <div className="kaca-dalam flex flex-col gap-3 p-3 sm:col-span-12">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {pratinjau.pakai > 0 && (
                        <span className="chip chip-kaca">HPP 1 produk Rp {angka(pratinjau.perBuah)}</span>
                      )}
                      {pratinjau.jual > 0 && (
                        <span className="chip chip-kaca">Harga jual 1 pcs Rp {angka(pratinjau.jual)}</span>
                      )}
                      {pratinjau.pakai > 0 &&
                        pratinjau.jual > 0 &&
                        (pratinjau.untung >= 0 ? (
                          <span className="chip chip-kaca">Untung 1 pcs Rp {angka(pratinjau.untung)}</span>
                        ) : (
                          <span className="chip chip-selisih">Rugi 1 pcs Rp {angka(-pratinjau.untung)}</span>
                        ))}
                      {pratinjau.pakai > 0 && (
                        <span className="chip chip-kaca">Total HPP Rp {angka(pratinjau.total)}</span>
                      )}
                      {pratinjau.pakai > 0 && pratinjau.jual > 0 && (
                        <span className="chip chip-kaca">Total jual Rp {angka(pratinjau.totalJual)}</span>
                      )}
                      {pratinjau.pakai === 0 && pratinjau.jual === 0 && (
                        <span className="bantuan">
                          Tulis dulu berapa yang diproduksi — HPP dan kebutuhan bahan baru terhitung setelah
                          jumlahnya ada.
                        </span>
                      )}
                      {pratinjau.jualSalah && (
                        <span className="chip chip-selisih">Harga jual harus angka dan tidak boleh minus.</span>
                      )}
                      {pratinjau.kurang.length > 0 && (
                        <span className="chip chip-selisih">
                          {pratinjau.kurang.length} bahan kurang — lengkapi dulu
                        </span>
                      )}
                    </div>
                    <div className="tabel-gulir">
                      <table className="tabel">
                        <thead>
                          <tr>
                            <th>Bahan</th>
                            <th className="w-32 text-right">Perlu</th>
                            <th className="w-32 text-right">Sisa di gudang</th>
                            <th className="w-32 text-right">Biaya</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pratinjau.baris.map(({ m, b, perlu, kurang, biaya }) => (
                            <tr key={m.id} className={kurang > 0 ? 'baris-minim' : undefined}>
                              <td>
                                <p className="font-semibold leading-snug">{b?.nama ?? 'Bahan terhapus'}</p>
                                {b && b.cara_hitung === 'kemasan' && (
                                  <p className="text-[0.7rem] text-[var(--tinta-samar)]">
                                    1 {b.satuan || 'kemasan'} untuk {angka(b.produk_per_kemasan)} produk
                                  </p>
                                )}
                              </td>
                              <td className="angka text-right">
                                {angka(perlu)} {b?.satuan ?? ''}
                              </td>
                              <td className={`angka text-right ${kurang > 0 ? 'text-[var(--color-keluar)]' : ''}`}>
                                {angka(b?.kuantitas ?? 0)} {b?.satuan ?? ''}
                                {kurang > 0 ? ` (kurang ${angka(kurang)})` : ''}
                              </td>
                              <td className="angka text-right">Rp {angka(biaya)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </form>
            )}
          </section>

          <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
            <div className="bagian-kepala">
              <div className="flex items-start gap-2.5">
                <span className="ikon-petak" aria-hidden>
                  <ClipboardList size={15} />
                </span>
                <div>
                  <h2 className="bagian-judul">Riwayat produksi</h2>
                  <p className="bagian-sub">
                    Harga bahan saat produksi dicatat ikut disimpan, jadi laporan lama tidak berubah kalau harga naik.
                  </p>
                </div>
              </div>
              <span className="chip chip-kaca">{riwayat.length} catatan</span>
            </div>

            {riwayat.length === 0 ? (
              <div className="kosong flex-1 justify-center">
                <span className="kosong-ikon">
                  <ClipboardList size={20} />
                </span>
                <p className="kosong-teks">Belum ada produksi tercatat.</p>
              </div>
            ) : (
              <div className="tabel-gulir">
                <table className="tabel">
                  <thead>
                    <tr>
                      <th className="w-28">Tanggal</th>
                      <th>Produk</th>
                      <th className="w-24 text-right">Jumlah</th>
                      <th className="w-32 text-right">HPP 1 Produk</th>
                      {DEMO && <th className="w-32 text-right">Harga Jual 1 Pcs</th>}
                      <th className="w-36 text-right">Total HPP</th>
                      {DEMO && <th className="w-36 text-right">Total Jual</th>}
                      <th className="w-20 text-right">Rincian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riwayat.map((p) => (
                      <Fragment key={p.id}>
                        <tr className={bukaRinci === p.id ? 'baris-ubah' : undefined}>
                          <td className="mono text-[0.75rem]">{tanggalTampil(p.tanggal)}</td>
                          <td>
                            <p className="font-semibold leading-snug">{p.template_nama}</p>
                            {p.catatan && <p className="text-[0.72rem] text-[var(--tinta-samar)]">{p.catatan}</p>}
                          </td>
                          <td className="angka text-right font-semibold">{angka(p.jumlah)}</td>
                          <td className="angka text-right">Rp {angka(p.hpp_buah)}</td>
                          {DEMO && (
                            <td className="angka text-right">{p.harga_jual > 0 ? `Rp ${angka(p.harga_jual)}` : '—'}</td>
                          )}
                          <td className="angka text-right font-semibold">Rp {angka(p.hpp_total)}</td>
                          {DEMO && (
                            <td className="angka text-right">
                              {p.harga_jual > 0 ? `Rp ${angka(uang(p.harga_jual * p.jumlah))}` : '—'}
                            </td>
                          )}
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => void bukaDetail(p)}
                              className="tautan-ikon"
                              aria-label={`Rincian produksi ${p.template_nama} ${p.tanggal}`}
                            >
                              <Boxes size={14} />
                            </button>
                          </td>
                        </tr>
                        {bukaRinci === p.id && (
                          <tr>
                            <td colSpan={DEMO ? 8 : 6}>
                              {rinci.length === 0 ? (
                                <p className="bantuan">Memuat rincian…</p>
                              ) : (
                                <div className="flex flex-col gap-1.5 py-1">
                                  {rinci.map((r, i) => (
                                    <p key={i} className="flex flex-wrap items-center gap-2 text-[0.78rem]">
                                      <span className="font-semibold">{r.bahan_nama}</span>
                                      <span className="text-[var(--tinta-samar)]">
                                        {angka(r.terpakai)} {r.bahan_satuan} × Rp {angka(r.harga)}
                                      </span>
                                      <span className="angka ml-auto font-semibold">Rp {angka(r.biaya)}</span>
                                    </p>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="kaca flex flex-col gap-3 p-4 sm:p-5">
          <div className="bagian-kepala">
            <div className="flex items-start gap-2.5">
              <span className="ikon-petak" aria-hidden>
                <Warehouse size={15} />
              </span>
              <div>
                <h2 className="bagian-judul">Stock barang jadi</h2>
                <p className="bagian-sub">
                  Angka di sini tidak ditulis tangan: stok = total yang diproduksi dikurangi total yang dikirim.
                  Barang return lewat Data Return tidak menambah stok karena isinya dibongkar menjadi bahan.
                </p>
              </div>
            </div>
            <span className="chip chip-kaca">{angka(stokSiap)} barang siap dikirim</span>
          </div>

          {stokJadi.length === 0 ? (
            <div className="kosong flex-1 justify-center">
              <span className="kosong-ikon">
                <Warehouse size={20} />
              </span>
              <p className="kosong-teks">Belum ada template barang, jadi belum ada stok.</p>
            </div>
          ) : (
            <div className="tabel-gulir">
              <table className="tabel">
                <thead>
                  <tr>
                    <th className="w-10">No.</th>
                    <th>Produk</th>
                    <th className="w-32 text-right">Diproduksi</th>
                    <th className="w-32 text-right">Dikirim</th>
                    <th className="w-32 text-right">Sisa stok</th>
                  </tr>
                </thead>
                <tbody>
                  {stokJadi.map((s, i) => (
                    <tr key={s.template_id}>
                      <td className="angka">{i + 1}</td>
                      <td className="font-semibold">{s.template_nama}</td>
                      <td className="angka text-right">{angka(s.diproduksi)}</td>
                      <td className="angka text-right">{angka(s.dikirim)}</td>
                      <td className="angka text-right font-semibold">{angka(s.stok)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
