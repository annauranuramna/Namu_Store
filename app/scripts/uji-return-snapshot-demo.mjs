import assert from 'node:assert/strict'
import { createServer } from 'vite'

const dataTersimpan = new Map()
globalThis.localStorage = {
  getItem: (key) => dataTersimpan.get(key) ?? null,
  setItem: (key, value) => dataTersimpan.set(key, String(value)),
  removeItem: (key) => dataTersimpan.delete(key),
}
globalThis.window = { namuDemo: { gudang: true } }

const server = await createServer({
  mode: 'demo',
  logLevel: 'error',
  server: { middlewareMode: true },
})

try {
  const { buatKlienDemo } = await server.ssrLoadModule('/src/lib/demo.ts')
  const { bandingProduksiTerbaru, jumlahMili, jumlahSnapshotPerReturn, pembagianSamaDenganJumlah } = await server.ssrLoadModule('/src/lib/return-provenance.ts')
  assert.equal(jumlahSnapshotPerReturn(1, 2, 5), 0.4, 'snapshot satuan diskalakan tepat untuk return sebagian')
  assert.equal(jumlahSnapshotPerReturn(1, 1, 3), null, 'hasil pecahan di bawah 0,001 tidak dibulatkan')
  assert.equal(jumlahMili(0.0005), null, 'porsi di luar ketelitian stok ditolak')
  assert.equal(pembagianSamaDenganJumlah(1, 0.5, 0.25, 0.25), true, 'alokasi tepat 0,001 diterima')
  assert.equal(pembagianSamaDenganJumlah(1, 0.5, 0.25, 0.249), false, 'alokasi kurang ditolak')
  assert.equal(pembagianSamaDenganJumlah(1, 0.5, 0.25, 0.251), false, 'alokasi lebih ditolak')
  assert.equal(pembagianSamaDenganJumlah(1, 0.5, 0.25, 0.2505), false, 'alokasi dengan presisi berlebih ditolak')
  assert.equal(
    [
      { id: '00000000-0000-4000-8000-000000000001', tanggal: '2099-12-27', dibuat_pada: '2099-12-27T00:00:00.000Z', hpp_buah: 11.11 },
      { id: '00000000-0000-4000-8000-000000000002', tanggal: '2099-12-27', dibuat_pada: '2099-12-27T00:00:00.000Z', hpp_buah: 22.22 },
    ].sort(bandingProduksiTerbaru)[0].hpp_buah,
    22.22,
    'catatan produksi dengan waktu sama dipilih menurut id tertinggi',
  )
  const db = buatKlienDemo()
  const pilih = async (tabel) => {
    const hasil = await db.from(tabel).select('*')
    assert.equal(hasil.error, null, `baca ${tabel}`)
    return hasil.data
  }
  const rpc = async (nama, args) => db.rpc(nama, args)
  const stok = async (tabel, id) => {
    const row = (await pilih(tabel)).find((x) => String(x.id) === String(id))
    assert.ok(row, `${tabel} ${id} ditemukan`)
    return Number(row.kuantitas)
  }
  const hitungBarangJadi = async () => {
    const row = (await pilih('v_barang_jadi')).find((x) => x.template_id === 'tpl-1')
    assert.ok(row, 'barang jadi ditemukan')
    return Number(row.stok)
  }
  const hitungStokTemplate = async (id) => {
    const row = (await pilih('v_barang_jadi')).find((x) => x.template_id === id)
    assert.ok(row, `stok template ${id} ditemukan`)
    return Number(row.stok)
  }
  const stokItem = (item) => stok(item.jenis, item.stok_id)

  const bagianPaket = await pilih('template_packing_bagian')
  const paketTersedia = (await pilih('template_packing')).find((p) =>
    bagianPaket.some((b) => b.paket_id === p.id),
  )
  assert.ok(paketTersedia, 'template paket demo tersedia')

  const kirim = await rpc('catat_pengiriman', {
    p_tanggal: '2099-12-29',
    p_barang: [{
      template_id: 'tpl-1',
      jumlah: 5,
      pembeli: 'Uji snapshot demo',
      paket_id: paketTersedia.id,
      jumlah_paket: 5,
    }],
  })
  assert.equal(kirim.error, null, kirim.error?.message)
  const barisKirim = (await pilih('pengiriman_barang')).find((x) => x.pengiriman_id === kirim.data.id)
  assert.ok(barisKirim, 'baris kiriman tersimpan')
  assert.equal(barisKirim.komposisi_snapshot?.versi, 2, 'snapshot daun memakai versi baru')
  assert.equal(barisKirim.komposisi_snapshot?.lengkap, true, 'snapshot daun produk lengkap')
  assert.equal(barisKirim.paket_snapshot?.lengkap, true, 'snapshot paket lengkap')
  assert.deepEqual(
    barisKirim.komposisi_snapshot.items
      .map((x) => [x.jenis, x.stok_id, x.jumlah_per_barang])
      .sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    [
      ['bahan', 'bhn-bb-01', 0.083],
      ['bahan', 'bhn-ct-01', 2],
      ['bahan', 'bhn-kl-01', 1],
      ['bahan', 'bhn-kl-02', 1],
      ['packing', 'pkg-bl-02', 0.1],
    ].sort((a, b) => String(a[1]).localeCompare(String(b[1]))),
    'snapshot Celengan memuat daun bahan dan packing dengan jumlah per produk yang tepat',
  )
  for (const item of barisKirim.komposisi_snapshot.items) {
    const master = (await pilih(item.jenis)).find((x) => x.id === item.stok_id)
    assert.equal(item.harga, Number(master.harga), `HPP daun ${item.stok_id} dibekukan dari stoknya`)
  }
  assert.ok(barisKirim.paket_snapshot.paket[0].items.length > 0, 'isi template paket disimpan')

  const snapshotKomposisi = structuredClone(barisKirim.komposisi_snapshot)
  const snapshotPaket = structuredClone(barisKirim.paket_snapshot)
  const returnSebelumLegacy = (await pilih('return_barang')).length
  const legacyDisimpan = await db
    .from('pengiriman_barang')
    .update({ komposisi_snapshot: null, paket_snapshot: null })
    .eq('id', barisKirim.id)
  assert.equal(legacyDisimpan.error, null, 'fixture kiriman lama tanpa snapshot')
  const legacyUrai = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: [],
    p_packing: [],
  })
  assert.match(legacyUrai.error?.message ?? '', /Snapshot daun produk belum lengkap/)
  assert.equal((await pilih('return_barang')).length, returnSebelumLegacy, 'snapshot lama tidak mencatat return komponen')
  const ubahLegacy = await rpc('ubah_pengiriman', {
    p_id: kirim.data.id,
    p_tanggal: '2099-12-29',
    p_barang: [{
      id: barisKirim.id,
      template_id: barisKirim.template_id,
      jumlah: 4,
      harga_jual: barisKirim.harga_jual,
      pembeli: barisKirim.pembeli,
      paket_id: barisKirim.paket_id,
      jumlah_paket: 4,
    }],
  })
  assert.equal(ubahLegacy.error, null, ubahLegacy.error?.message)
  let kirimanLegacyDiubah = (await pilih('pengiriman_barang')).find((x) => x.id === barisKirim.id)
  assert.equal(kirimanLegacyDiubah.komposisi_snapshot, null, 'edit jumlah tidak membuat snapshot komposisi untuk kiriman lama')
  assert.equal(kirimanLegacyDiubah.paket_snapshot, null, 'edit jumlah tidak membuat snapshot paket untuk kiriman lama')
  const pulihkanJumlahLegacy = await rpc('ubah_pengiriman', {
    p_id: kirim.data.id,
    p_tanggal: '2099-12-29',
    p_barang: [{
      id: barisKirim.id,
      template_id: barisKirim.template_id,
      jumlah: 5,
      harga_jual: barisKirim.harga_jual,
      pembeli: barisKirim.pembeli,
      paket_id: barisKirim.paket_id,
      jumlah_paket: 5,
    }],
  })
  assert.equal(pulihkanJumlahLegacy.error, null, pulihkanJumlahLegacy.error?.message)
  kirimanLegacyDiubah = (await pilih('pengiriman_barang')).find((x) => x.id === barisKirim.id)
  assert.equal(kirimanLegacyDiubah.komposisi_snapshot, null, 'snapshot komposisi tetap kosong setelah jumlah dipulihkan')
  assert.equal(kirimanLegacyDiubah.paket_snapshot, null, 'snapshot paket tetap kosong setelah jumlah dipulihkan')
  const snapshotDipulihkan = await db
    .from('pengiriman_barang')
    .update({ komposisi_snapshot: snapshotKomposisi, paket_snapshot: snapshotPaket })
    .eq('id', barisKirim.id)
  assert.equal(snapshotDipulihkan.error, null, 'snapshot fixture valid dipulihkan')
  const snapshotKosongDisimpan = await db
    .from('pengiriman_barang')
    .update({ komposisi_snapshot: { versi: 2, items: [], lengkap: true } })
    .eq('id', barisKirim.id)
  assert.equal(snapshotKosongDisimpan.error, null, 'snapshot komposisi kosong tersimpan untuk uji batas')
  const snapshotKosongDitolak = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: [],
    p_packing: [],
  })
  assert.match(snapshotKosongDitolak.error?.message ?? '', /Snapshot daun produk belum lengkap/)
  const snapshotKosongDipulihkan = await db
    .from('pengiriman_barang')
    .update({ komposisi_snapshot: snapshotKomposisi })
    .eq('id', barisKirim.id)
  assert.equal(snapshotKosongDipulihkan.error, null, 'snapshot komposisi fixture dipulihkan')

  const snapshotLama = { versi: 1, items: [{ jenis: 'setengah', stok_id: 'tpl-12' }], lengkap: true }
  const snapshotLamaDisimpan = await db
    .from('pengiriman_barang')
    .update({ komposisi_snapshot: snapshotLama })
    .eq('id', barisKirim.id)
  assert.equal(snapshotLamaDisimpan.error, null, 'snapshot historis versi lama tersimpan')
  const editSnapshotLama = await rpc('ubah_pengiriman', {
    p_id: kirim.data.id,
    p_tanggal: '2099-12-29',
    p_barang: [{
      id: barisKirim.id,
      template_id: barisKirim.template_id,
      jumlah: 5,
      harga_jual: barisKirim.harga_jual,
      pembeli: barisKirim.pembeli,
      paket_id: barisKirim.paket_id,
      jumlah_paket: 5,
    }],
  })
  assert.equal(editSnapshotLama.error, null, editSnapshotLama.error?.message)
  assert.deepEqual(
    (await pilih('pengiriman_barang')).find((x) => x.id === barisKirim.id).komposisi_snapshot,
    snapshotLama,
    'edit kiriman tidak membangun ulang snapshot lama dari resep saat ini',
  )
  const uraiSnapshotLama = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: [],
    p_packing: [],
  })
  assert.match(uraiSnapshotLama.error?.message ?? '', /Snapshot daun produk belum lengkap/)
  const snapshotLamaDipulihkan = await db
    .from('pengiriman_barang')
    .update({ komposisi_snapshot: snapshotKomposisi })
    .eq('id', barisKirim.id)
  assert.equal(snapshotLamaDipulihkan.error, null, 'snapshot daun versi baru dipulihkan')

  const resepDiubah = (await pilih('template_bahan')).find((x) => x.template_id === 'tpl-12')
  assert.ok(resepDiubah, 'baris resep contoh ditemukan')
  const paketDiubah = bagianPaket.find((x) => x.paket_id === paketTersedia.id)
  assert.ok(paketDiubah, 'baris template paket ditemukan')
  const jumlahResepAsli = Number(resepDiubah.jumlah)
  const jumlahPaketAsli = Number(paketDiubah.jumlah)
  await db.from('template_bahan').update({ jumlah: Number(resepDiubah.jumlah) + 1 }).eq('id', resepDiubah.id)
  await db.from('template_packing_bagian').update({ jumlah: Number(paketDiubah.jumlah) + 1 }).eq('id', paketDiubah.id)
  const kirimanSetelahTemplateDiubah = (await pilih('pengiriman_barang')).find((x) => x.id === barisKirim.id)
  assert.deepEqual(kirimanSetelahTemplateDiubah.komposisi_snapshot, snapshotKomposisi, 'snapshot produk tidak ikut resep terbaru')
  assert.deepEqual(kirimanSetelahTemplateDiubah.paket_snapshot, snapshotPaket, 'snapshot paket tidak ikut template terbaru')
  const ubahJumlahSetelahResep = await rpc('ubah_pengiriman', {
    p_id: kirim.data.id,
    p_tanggal: '2099-12-29',
    p_barang: [{
      id: barisKirim.id,
      template_id: barisKirim.template_id,
      jumlah: 4,
      harga_jual: barisKirim.harga_jual,
      pembeli: barisKirim.pembeli,
      paket_id: barisKirim.paket_id,
      jumlah_paket: 4,
    }],
  })
  assert.equal(ubahJumlahSetelahResep.error, null, ubahJumlahSetelahResep.error?.message)
  assert.deepEqual(
    (await pilih('pengiriman_barang')).find((x) => x.id === barisKirim.id).komposisi_snapshot,
    snapshotKomposisi,
    'koreksi jumlah kiriman tidak membangun ulang snapshot produk dari resep terbaru',
  )
  await db.from('template_bahan').update({ jumlah: jumlahResepAsli }).eq('id', resepDiubah.id)
  await db.from('template_packing_bagian').update({ jumlah: jumlahPaketAsli }).eq('id', paketDiubah.id)
  const pulihkanJumlahSetelahResep = await rpc('ubah_pengiriman', {
    p_id: kirim.data.id,
    p_tanggal: '2099-12-29',
    p_barang: [{
      id: barisKirim.id,
      template_id: barisKirim.template_id,
      jumlah: 5,
      harga_jual: barisKirim.harga_jual,
      pembeli: barisKirim.pembeli,
      paket_id: barisKirim.paket_id,
      jumlah_paket: 5,
    }],
  })
  assert.equal(pulihkanJumlahSetelahResep.error, null, pulihkanJumlahSetelahResep.error?.message)
  const kirimanSetelahJumlahPulih = (await pilih('pengiriman_barang')).find((x) => x.id === barisKirim.id)
  assert.deepEqual(kirimanSetelahJumlahPulih.komposisi_snapshot, snapshotKomposisi, 'snapshot daun tetap beku setelah koreksi jumlah')
  assert.deepEqual(kirimanSetelahJumlahPulih.paket_snapshot, snapshotPaket, 'snapshot paket kembali sesuai jumlah kiriman')

  const komponenUntukDipecah = snapshotKomposisi.items.find((x) => x.jumlah_per_barang * 5 >= 3)
  assert.ok(komponenUntukDipecah, 'ada komponen yang cukup untuk uji tiga tindakan')
  const porsiBahan = snapshotKomposisi.items.map((item) => {
    const total = Math.round(item.jumlah_per_barang * 5 * 1000) / 1000
    return item.stok_id === komponenUntukDipecah.stok_id && item.jenis === komponenUntukDipecah.jenis
      ? { jenis: item.jenis, stok_id: item.stok_id, baik: total - 2, perbaiki: 1, buang: 1 }
      : { jenis: item.jenis, stok_id: item.stok_id, baik: total, perbaiki: 0, buang: 0 }
  })
  const porsiPaket = snapshotPaket.paket.flatMap((paket) =>
    paket.items.map((item) => {
      const jumlah = item.jumlah
      const baik = Math.floor(jumlah * 500) / 1000
      const perbaiki = Math.floor(jumlah * 250) / 1000
      return {
        paket_id: paket.paket_id,
        jenis: item.jenis,
        stok_id: item.stok_id,
        baik,
        perbaiki,
        buang: Math.round((jumlah - baik - perbaiki) * 1000) / 1000,
      }
    }),
  )

  const bahanSebelum = new Map(
    await Promise.all(
      snapshotKomposisi.items.map(async (x) => [`${x.jenis}|${x.stok_id}`, await stokItem(x)]),
    ),
  )
  const packingSebelum = new Map(
    await Promise.all(
      snapshotPaket.paket
        .flatMap((paket) => paket.items)
        .map(async (x) => [`${x.jenis}|${x.stok_id}`, await stokItem(x)]),
    ),
  )
  const stokSebelumSemua = new Map([...bahanSebelum, ...packingSebelum])
  const stokJadiSebelum = await hitungBarangJadi()
  const stokAntaraSebelum = new Map(
    await Promise.all(['tpl-12', 'tpl-7', 'tpl-6'].map(async (id) => [id, await hitungStokTemplate(id)])),
  )
  const jumlahReturnSebelum = (await pilih('return_barang')).length
  const salah = structuredClone(porsiBahan)
  salah[0] = { ...salah[0], baik: 0, perbaiki: 0, buang: 0 }
  const ditolak = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: salah,
    p_packing: porsiPaket,
  })
  assert.ok(ditolak.error, 'pembagian yang tidak seimbang ditolak')
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelum, 'penolakan tidak menulis return parsial')
  assert.equal(await hitungBarangJadi(), stokJadiSebelum, 'penolakan tidak mengubah stok barang jadi')
  for (const [key, jumlah] of bahanSebelum) {
    const [jenis, id] = key.split('|')
    assert.equal(await stokItem({ jenis, stok_id: id }), jumlah, `penolakan tidak mengubah stok komponen ${id}`)
  }
  for (const [id, jumlah] of packingSebelum) {
    const [jenis, stokId] = id.split('|')
    assert.equal(await stok(jenis, stokId), jumlah, `penolakan tidak mengubah stok bekal ${stokId}`)
  }

  const berlebih = structuredClone(porsiBahan)
  const barisBerlebih = berlebih.find((porsi) =>
    porsi.jenis === komponenUntukDipecah.jenis && porsi.stok_id === komponenUntukDipecah.stok_id,
  )
  const totalBerlebih = Math.round(komponenUntukDipecah.jumlah_per_barang * 5 * 1000) / 1000
  if (totalBerlebih === 5) {
    Object.assign(barisBerlebih, { baik: 3, perbaiki: 1, buang: 2 })
  } else {
    barisBerlebih.baik += 1
  }
  const ditolakBerlebih = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: berlebih,
    p_packing: porsiPaket,
  })
  assert.match(ditolakBerlebih.error?.message ?? '', /tidak boleh melebihi/)
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelum, 'pembagian berlebih tidak mencatat return')
  assert.equal(await hitungBarangJadi(), stokJadiSebelum, 'pembagian berlebih tidak mengubah stok barang jadi')

  const paketKurang = structuredClone(porsiPaket)
  Object.assign(paketKurang[0], { baik: 0, perbaiki: 0, buang: 0 })
  const ditolakKurang = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: porsiBahan,
    p_packing: paketKurang,
  })
  assert.match(ditolakKurang.error?.message ?? '', /harus sama dengan jumlah/)
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelum, 'pembagian paket kurang tidak mencatat return')

  const paketTidakLengkap = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: porsiBahan,
    p_packing: porsiPaket.slice(1),
  })
  assert.match(paketTidakLengkap.error?.message ?? '', /sesuai snapshot/)
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelum, 'baris paket yang hilang tidak mencatat return')

  const paketNull = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: porsiBahan,
    p_packing: null,
  })
  assert.ok(paketNull.error, 'nilai null untuk daftar paket ditolak')
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelum, 'daftar paket null tidak mencatat return')

  const hasil = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: porsiBahan,
    p_packing: porsiPaket,
    p_tanggal: '2099-12-30',
  })
  assert.equal(hasil.error, null, hasil.error?.message)
  assert.equal(hasil.data.hasil_tipe, 'urai', 'return tersimpan sebagai urai')
  assert.equal(await hitungBarangJadi(), stokJadiSebelum, 'barang jadi tidak dihitung masuk lagi')
  for (const [id, jumlah] of stokAntaraSebelum) {
    assert.equal(await hitungStokTemplate(id), jumlah, `return tidak menambah stok rakitan antara ${id}`)
  }
  const nilaiBuang = [
    ...porsiBahan.map((porsi) => ({
      harga: snapshotKomposisi.items.find((x) => x.jenis === porsi.jenis && x.stok_id === porsi.stok_id).harga,
      jumlah: porsi.buang,
    })),
    ...porsiPaket.map((porsi) => ({
      harga: snapshotPaket.paket
        .flatMap((paket) => paket.items)
        .find((x) => x.jenis === porsi.jenis && x.stok_id === porsi.stok_id).harga,
      jumlah: porsi.buang,
    })),
  ].reduce((a, x) => a + x.harga * x.jumlah, 0)
  assert.equal(hasil.data.rugi, Math.round(nilaiBuang * 100) / 100, 'rugi memakai biaya beku, sekali saja')

  const stokBagusPenuh = new Map()
  for (const item of [...porsiBahan, ...porsiPaket]) {
    const key = `${item.jenis}|${item.stok_id}`
    stokBagusPenuh.set(key, (stokBagusPenuh.get(key) ?? 0) + item.baik)
  }
  for (const [key, jumlah] of stokBagusPenuh) {
    const [jenis, id] = key.split('|')
    assert.equal(await stokItem({ jenis, stok_id: id }), stokSebelumSemua.get(key) + jumlah, `stok ${id} hanya bertambah bagian bagus dari komponen dan bekal`)
  }
  const rincianUrai = (await pilih('return_urai_bagian')).filter((x) => x.return_id === hasil.data.id)
  assert.equal(rincianUrai.length, 0, 'return daun tidak membuat stok komponen antara')
  const rincianBahan = (await pilih('return_bagian')).filter((x) => x.return_id === hasil.data.id)
  assert.ok(rincianBahan.some((x) => x.tindakan === 'perbaiki'), 'bahan rusak tersimpan tanpa masuk stok')
  assert.ok(rincianBahan.some((x) => x.tindakan === 'buang'), 'bahan buang tersimpan')
  assert.ok(
    rincianBahan.every((x) =>
      snapshotKomposisi.items.some((item) => item.jenis === 'bahan' && item.stok_id === x.bahan_id && item.harga === x.harga),
    ),
    'setiap tindakan bahan menyimpan HPP daun dari snapshot',
  )
  assert.ok((await pilih('rejeck_bahan')).some((x) => x.alasan.includes('Bagian dari return Celengan Kaleng')), 'bahan buang tercatat di Data Rejeck')
  assert.ok((await pilih('return_packing_bagian')).some((x) => x.return_id === hasil.data.id && x.tindakan === 'perbaiki'))
  assert.ok((await pilih('return_packing_bagian')).some((x) => x.return_id === hasil.data.id && x.tindakan === 'buang'))
  assert.ok(
    (await pilih('return_packing_bagian'))
      .filter((x) => x.return_id === hasil.data.id)
      .every((x) => {
        const packingId = x.packing_id ?? x.stok_id
        return x.paket_id === null
          ? snapshotKomposisi.items.some((item) =>
              item.jenis === 'packing' && item.stok_id === packingId && item.harga === x.harga,
            )
          : snapshotPaket.paket.some((paket) =>
              paket.paket_id === x.paket_id &&
              paket.items.some((item) => item.stok_id === packingId && item.harga === x.harga),
            )
      }),
    'packing produksi dan bekal kirim menyimpan HPP dari snapshot masing-masing',
  )
  assert.equal(
    (await pilih('return_packing_bagian')).filter((x) => x.return_id === hasil.data.id).length,
    [...porsiPaket, ...porsiBahan.filter((x) => x.jenis === 'packing')].reduce(
      (a, x) => a + [x.baik, x.perbaiki, x.buang].filter((n) => n > 0).length,
      0,
    ),
    'packing dicatat terpisah dari komponen produk',
  )

  const dobel = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 5,
    p_bagian: porsiBahan,
    p_packing: porsiPaket,
  })
  assert.ok(dobel.error, 'return ganda ditolak')
  assert.equal(await hitungBarangJadi(), stokJadiSebelum, 'return ganda tidak menambah barang jadi')

  const hapus = await rpc('hapus_return', { p_id: hasil.data.id })
  assert.equal(hapus.error, null, hapus.error?.message)
  for (const [key, jumlah] of bahanSebelum) {
    const [jenis, id] = key.split('|')
    assert.equal(await stokItem({ jenis, stok_id: id }), jumlah, `hapus return memulihkan stok komponen ${id}`)
  }
  for (const [key, jumlah] of packingSebelum) {
    const [jenis, id] = key.split('|')
    assert.equal(await stok(jenis, id), jumlah, `hapus return memulihkan bekal ${id}`)
  }
  assert.equal((await pilih('return_packing_bagian')).some((x) => x.return_id === hasil.data.id), false)

  const jumlahParsial = 2
  const bagianParsial = (jumlah) => snapshotKomposisi.items.map((item) => ({
    jenis: item.jenis,
    stok_id: item.stok_id,
    baik: Math.round(item.jumlah_per_barang * jumlah * 1000) / 1000,
    perbaiki: 0,
    buang: 0,
  }))
  const bagianPaketParsial = (jumlah, biarkanSebagian = false) =>
    snapshotPaket.paket.flatMap((paket) =>
      paket.items.map((item, index) => {
        const tersedia = jumlahSnapshotPerReturn(item.jumlah, jumlah, barisKirim.jumlah)
        assert.notEqual(tersedia, null, `jatah ${item.nama} dapat dihitung tepat dari snapshot`)
        return {
          paket_id: paket.paket_id,
          jenis: item.jenis,
          stok_id: item.stok_id,
          baik: biarkanSebagian && index === 1 ? 0 : tersedia,
          perbaiki: 0,
          buang: 0,
        }
      }),
    )
  const hitungReturn = async () =>
    (await pilih('return_barang'))
      .filter((x) => x.pengiriman_barang_id === barisKirim.id)
      .reduce((total, x) => total + Number(x.jumlah), 0)
  const jumlahReturnSebelumParsial = (await pilih('return_barang')).length
  const stokSebelumParsial = new Map()
  for (const item of [...snapshotKomposisi.items, ...snapshotPaket.paket.flatMap((p) => p.items)]) {
    const key = `${item.jenis}|${item.stok_id}`
    if (!stokSebelumParsial.has(key)) stokSebelumParsial.set(key, await stokItem(item))
  }
  const porsiPaketKurangParsial = bagianPaketParsial(jumlahParsial, true)
  const porsiPaketParsial = bagianPaketParsial(jumlahParsial)
  const paketParsialKurangDitolak = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: jumlahParsial,
    p_bagian: bagianParsial(jumlahParsial),
    p_packing: porsiPaketKurangParsial,
  })
  assert.match(paketParsialKurangDitolak.error?.message ?? '', /harus sama dengan jumlah/)
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelumParsial, 'pembagian paket parsial yang kurang tidak mencatat return')
  const paketParsialBerlebih = structuredClone(porsiPaketKurangParsial)
  paketParsialBerlebih[0].baik += 0.001
  const paketBerlebihDitolak = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: jumlahParsial,
    p_bagian: bagianParsial(jumlahParsial),
    p_packing: paketParsialBerlebih,
  })
  assert.match(paketBerlebihDitolak.error?.message ?? '', /tidak boleh melebihi/)
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelumParsial, 'paket berlebih ditolak tanpa mencatat return')
  for (const [key, jumlah] of stokSebelumParsial) {
    const [jenis, id] = key.split('|')
    assert.equal(await stokItem({ jenis, stok_id: id }), jumlah, `paket berlebih ditolak tanpa mengubah stok ${id}`)
  }
  const snapshotTakTepat = structuredClone(snapshotPaket)
  const itemTakTepat = snapshotTakTepat.paket[0].items[0]
  itemTakTepat.jumlah = Number((Number(itemTakTepat.jumlah) + 0.001).toFixed(3))
  const snapshotUjiTakTepat = await db
    .from('pengiriman_barang')
    .update({ paket_snapshot: snapshotTakTepat })
    .eq('id', barisKirim.id)
  assert.equal(snapshotUjiTakTepat.error, null, 'snapshot edge case lokal tersimpan')
  const paketTakTepatDitolak = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: jumlahParsial,
    p_bagian: bagianParsial(jumlahParsial),
    p_packing: porsiPaketParsial,
  })
  assert.match(paketTakTepatDitolak.error?.message ?? '', /tidak terbagi tepat/)
  assert.equal((await pilih('return_barang')).length, jumlahReturnSebelumParsial, 'snapshot tak terbagi tidak mencatat return')
  for (const [key, jumlah] of stokSebelumParsial) {
    const [jenis, id] = key.split('|')
    assert.equal(await stokItem({ jenis, stok_id: id }), jumlah, `snapshot tak terbagi tidak mengubah stok ${id}`)
  }
  const pulihkanSnapshotUji = await db
    .from('pengiriman_barang')
    .update({ paket_snapshot: snapshotPaket })
    .eq('id', barisKirim.id)
  assert.equal(pulihkanSnapshotUji.error, null, 'snapshot awal dipulihkan')

  const parsial = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: jumlahParsial,
    p_bagian: bagianParsial(jumlahParsial),
    p_packing: porsiPaketParsial,
    p_tanggal: '2099-12-31',
  })
  assert.equal(parsial.error, null, parsial.error?.message)
  assert.equal(parsial.data.jumlah, jumlahParsial, 'jumlah return sebagian tersimpan')
  assert.equal(await hitungReturn(), jumlahParsial, 'jumlah yang diretur mengikuti jumlah parsial')
  const packingParsialTercatat = (await pilih('return_packing_bagian')).filter(
    (x) => x.return_id === parsial.data.id && x.paket_id != null,
  )
  assert.ok(packingParsialTercatat.length > 0, 'return parsial menyimpan klasifikasi bekal dari snapshot')
  assert.ok(packingParsialTercatat.some((x) => x.tindakan === 'perbaiki') === false, 'default bekal bagus tidak membuat baris perbaikan')
  const tambahanBagus = new Map()
  for (const item of snapshotKomposisi.items) {
    const porsi = bagianParsial(jumlahParsial).find((x) => x.jenis === item.jenis && x.stok_id === item.stok_id)
    if (item.jenis === 'packing') {
      const key = `${item.jenis}|${item.stok_id}`
      tambahanBagus.set(key, (tambahanBagus.get(key) ?? 0) + porsi.baik)
    }
  }
  for (const item of porsiPaketParsial) {
    const key = `${item.jenis}|${item.stok_id}`
    tambahanBagus.set(key, (tambahanBagus.get(key) ?? 0) + item.baik)
  }
  for (const item of snapshotKomposisi.items) {
    const key = `${item.jenis}|${item.stok_id}`
    assert.equal(
      await stokItem(item),
      stokSebelumParsial.get(key) +
        (item.jenis === 'packing'
          ? tambahanBagus.get(key) ?? 0
          : Math.round(item.jumlah_per_barang * jumlahParsial * 1000) / 1000),
      `stok komponen ${item.nama} mengikuti jumlah parsial`,
    )
  }
  for (const [key, jumlah] of tambahanBagus) {
    if (snapshotKomposisi.items.some((x) => `${x.jenis}|${x.stok_id}` === key)) continue
    const [jenis, id] = key.split('|')
    assert.ok(
      Math.abs((await stokItem({ jenis, stok_id: id })) - (stokSebelumParsial.get(key) + jumlah)) < 1e-9,
      `stok bekal ${id} hanya bertambah bagian bagus`,
    )
  }

  const returnBerlebih = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: 4,
    p_bagian: bagianParsial(4),
    p_packing: bagianPaketParsial(4),
  })
  assert.match(returnBerlebih.error?.message ?? '', /sisa/)
  assert.equal(await hitungReturn(), jumlahParsial, 'return melebihi sisa tidak menulis data')

  const jumlahSisa = Number(barisKirim.jumlah) - jumlahParsial
  const parsialAkhir = await rpc('catat_return_urai', {
    p_pengiriman_barang_id: barisKirim.id,
    p_jumlah: jumlahSisa,
    p_bagian: bagianParsial(jumlahSisa),
    p_packing: bagianPaketParsial(jumlahSisa),
    p_tanggal: '2099-12-31',
  })
  assert.equal(parsialAkhir.error, null, parsialAkhir.error?.message)
  assert.equal(await hitungReturn(), Number(barisKirim.jumlah), 'beberapa return parsial dibatasi jumlah kiriman')
  const packingSetelahParsial = (await pilih('return_packing_bagian')).filter(
    (x) => [parsial.data.id, parsialAkhir.data.id].includes(x.return_id) && x.paket_id != null,
  )
  for (const paket of snapshotPaket.paket) {
    for (const item of paket.items) {
      const totalTercatat = packingSetelahParsial
        .filter((x) => x.paket_id === paket.paket_id && x.jenis === item.jenis && x.stok_id === item.stok_id)
        .reduce((total, x) => total + Number(x.jumlah), 0)
      assert.ok(totalTercatat <= item.jumlah, `bekal ${item.nama} tidak dihitung ganda antar return parsial`)
    }
  }

  for (const id of [parsial.data.id, parsialAkhir.data.id]) {
    const hapusParsial = await rpc('hapus_return', { p_id: id })
    assert.equal(hapusParsial.error, null, hapusParsial.error?.message)
  }
  assert.equal(await hitungReturn(), 0, 'hapus return parsial memulihkan jumlah return')
  for (const [key, jumlah] of stokSebelumParsial) {
    const [jenis, id] = key.split('|')
    assert.equal(await stokItem({ jenis, stok_id: id }), jumlah, `hapus return parsial memulihkan stok ${id}`)
  }

  console.log('LULUS: snapshot beku, klasifikasi penuh dan parsial, batas sisa kiriman, paket tidak dihitung ganda, serta ledger kembali saat return dihapus.')
} finally {
  await server.close()
}
