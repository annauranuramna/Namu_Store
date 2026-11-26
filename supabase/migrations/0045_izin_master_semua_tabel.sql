-- 0045_izin_master_semua_tabel.sql
-- Aturan umum: isi tabel yang sudah ada hanya boleh diubah atau dihapus oleh akun master
-- (profil admin yang aktif), tanpa terkecuali. Staff tetap boleh menambah baris baru —
-- mencatat barang datang, kirim, produksi, rejeck, return, atau stok baru — tetapi baris
-- lama tidak bisa disunting atau dibuang tanpa akun master.
--
-- Yang diketatkan di sini hanya kebijakan tabel untuk UPDATE dan DELETE. Kebijakan SELECT
-- dan INSERT tidak disentuh, jadi layar staff tetap bisa membaca daftar dan menambah catatan.
--
-- Pemanggilan RPC juga dijaga di sisi aplikasi: setiap halaman menolak aksi ubah/hapus dari
-- akun non-master sebelum memanggil database, dan mode demo menolak update/delete di semua
-- tabel. Migrasi ini menutup jalur yang tidak lewat layar, yaitu akses REST langsung ke tabel.

do $$
declare
  r record;
  syarat text;
  isi text;
begin
  for r in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and cmd in ('UPDATE', 'DELETE')
  loop
    -- Baris yang sudah ada: syarat lama dipertahankan (pemilik/kamar), lalu ditambah izin master.
    syarat := coalesce(r.qual, 'true');
    if position('adalah_admin' in syarat) = 0 then
      execute format(
        'alter policy %I on %I.%I using ((%s) and fun.adalah_admin())',
        r.policyname, r.schemaname, r.tablename, syarat
      );
    end if;

    -- Nilai baru sesudah update juga harus lolos syarat yang sama.
    if r.cmd = 'UPDATE' then
      isi := coalesce(r.with_check, syarat);
      if position('adalah_admin' in isi) = 0 then
        execute format(
          'alter policy %I on %I.%I with check ((%s) and fun.adalah_admin())',
          r.policyname, r.schemaname, r.tablename, isi
        );
      end if;
    end if;
  end loop;
end $$;

-- Pemeriksaan: setelah migrasi tidak boleh ada kebijakan UPDATE/DELETE yang masih terbuka
-- untuk staff.
do $$
declare
  sisa text;
begin
  select string_agg(tablename || '.' || policyname, ', ')
    into sisa
  from pg_policies
  where schemaname = 'public'
    and cmd in ('UPDATE', 'DELETE')
    and position('adalah_admin' in coalesce(qual, 'true')) = 0;

  if sisa is not null then
    raise exception 'Masih ada kebijakan ubah/hapus tanpa izin master: %', sisa;
  end if;
end $$;
