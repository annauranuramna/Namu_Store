-- 0044_izin_ubah_so.sql
-- SO sensitif: catatan penyesuaian stok hanya boleh diubah atau dihapus oleh master
-- (profil admin yang aktif). Staff tetap boleh mencatat SO baru, tetapi koreksi dan
-- penghapusan harus lewat izin:
--
--   * staff mengirim permintaan berisi nilai usulan dan alasannya;
--   * permintaan menyimpan salinan nilai SO saat izin diminta;
--   * master menyetujui, lalu RPC menjalankan perubahan yang sudah ada di dalam transaksi
--     yang sama — termasuk gerbang stok minus dan kunci baris template;
--   * kalau SO sudah berubah atau hilang sejak izin diminta, permintaan ditolak otomatis
--     supaya persetujuan tidak menimpa angka yang berbeda dari yang dilihat pemohon.
--
-- Menyembunyikan tombol di layar tidak cukup: RPC ubah/hapus sendiri yang dijaga, jadi
-- aplikasi versi lama atau panggilan langsung tetap ditolak.

-- === 1. Tabel permintaan izin ===

create table public.permintaan_ubah_so (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  so_id uuid not null references public.penyesuaian_stok_barang (id) on delete cascade,
  pemohon_id uuid not null default auth.uid() references public.profil (id),
  aksi text not null check (aksi in ('ubah', 'hapus')),
  -- Nilai usulan. Aksi 'hapus' hanya butuh alasan.
  jumlah int,
  harga numeric(14, 2),
  tanggal date,
  catatan text,
  -- Nilai SO saat izin diminta.
  lama_jumlah int not null,
  lama_harga numeric(14, 2) not null,
  lama_tanggal date not null,
  lama_catatan text not null default '',
  alasan text not null check (btrim(alasan) <> ''),
  status text not null default 'menunggu' check (status in ('menunggu', 'disetujui', 'ditolak')),
  catatan_keputusan text not null default '',
  diputuskan_id uuid references public.profil (id),
  diputuskan_pada timestamptz,
  dibuat_pada timestamptz not null default now()
);

create index permintaan_ubah_so_pemilik_idx on public.permintaan_ubah_so (pemilik, dibuat_pada);
create index permintaan_ubah_so_so_idx on public.permintaan_ubah_so (so_id);

-- Satu SO hanya boleh punya satu permintaan yang belum diputuskan.
create unique index permintaan_ubah_so_satu_menunggu
  on public.permintaan_ubah_so (so_id)
  where status = 'menunggu';

comment on table public.permintaan_ubah_so is
  'Permintaan izin staff untuk mengubah atau menghapus satu catatan SO; diputuskan master.';

grant select, insert, update, delete on public.permintaan_ubah_so to authenticated;

alter table public.permintaan_ubah_so enable row level security;

-- Staff melihat permintaannya sendiri; master melihat semua permintaan.
create policy baca_permintaan_ubah_so on public.permintaan_ubah_so
  for select to authenticated
  using (fun.peran_saya() is not null and (pemohon_id = auth.uid() or fun.adalah_admin()));

create policy tambah_permintaan_ubah_so on public.permintaan_ubah_so
  for insert to authenticated
  with check (
    fun.peran_saya() is not null
    and pemohon_id = auth.uid()
    and pemilik = auth.uid()
    and status = 'menunggu'
  );

-- Keputusan hanya lewat RPC, tetapi haknya tetap master saja.
create policy ubah_permintaan_ubah_so on public.permintaan_ubah_so
  for update to authenticated
  using (fun.adalah_admin())
  with check (fun.adalah_admin());

create policy hapus_permintaan_ubah_so on public.permintaan_ubah_so
  for delete to authenticated
  using (fun.adalah_admin());

drop trigger if exists jaga_pemilik on public.permintaan_ubah_so;
create trigger jaga_pemilik before insert or update or delete on public.permintaan_ubah_so
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.permintaan_ubah_so;
create trigger jaga_akun_aktif before insert or update or delete on public.permintaan_ubah_so
  for each row execute function fun.jaga_akun_aktif();

-- === 2. Ubah dan hapus SO hanya untuk master ===
-- Kebijakan tabel ikut diketatkan: tanpa ini staff masih bisa mengubah baris SO lewat
-- API tabel langsung, melewati RPC yang dijaga. Mencatat SO baru tetap boleh.

drop policy if exists ubah_penyesuaian_stok_barang on public.penyesuaian_stok_barang;
create policy ubah_penyesuaian_stok_barang on public.penyesuaian_stok_barang
  for update to authenticated
  using (fun.adalah_admin())
  with check (fun.adalah_admin());

drop policy if exists hapus_penyesuaian_stok_barang on public.penyesuaian_stok_barang;
create policy hapus_penyesuaian_stok_barang on public.penyesuaian_stok_barang
  for delete to authenticated
  using (fun.adalah_admin());

-- Isi fungsi sama dengan 0042; yang berubah hanya pemeriksaan hak. Kunci baris template
-- tetap ada karena gerbang stok dan uji 90 membacanya.

create or replace function public.ubah_penyesuaian_stok_barang(
  p_id uuid,
  p_jumlah int,
  p_harga numeric,
  p_tanggal date default null,
  p_catatan text default ''
)
returns public.penyesuaian_stok_barang
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.penyesuaian_stok_barang;
  v_stok numeric;
  v_hasil public.penyesuaian_stok_barang;
begin
  if v_uid is null then
    raise exception 'Mengubah penyesuaian stok butuh akun yang login.';
  end if;

  if not fun.adalah_admin() then
    raise exception 'Mengubah SO hanya bisa dilakukan akun master.'
      using hint = 'Kirim permintaan izin dari baris SO, lalu master menyetujuinya.';
  end if;

  if p_jumlah is null or p_jumlah = 0 then
    raise exception 'Jumlah penyesuaian tidak boleh nol.'
      using hint = 'Tulis angka positif untuk menambah, negatif untuk mengurangi.';
  end if;

  if p_harga is null or p_harga < 0 then
    raise exception 'Harga per satuan tidak boleh minus.';
  end if;

  -- Kunci baris SO-nya, lalu baris template dengan urutan yang sama seperti jalur lain.
  select * into v_lama from public.penyesuaian_stok_barang where id = p_id for update;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;

  perform 1 from public.template t where t.id = v_lama.template_id for update;

  -- Stok saat ini sudah memuat angka lama; angka baru menggantikannya, bukan menambah.
  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;

  if coalesce(v_stok, 0) - v_lama.jumlah + p_jumlah < 0 then
    raise exception 'Stok tinggal %, perubahan ini akan membuatnya minus.',
      fun.angka_id(coalesce(v_stok, 0))
      using hint = 'Kurangi angka penyesuaiannya.';
  end if;

  update public.penyesuaian_stok_barang
     set jumlah = p_jumlah,
         harga = round(p_harga, 2),
         tanggal = coalesce(p_tanggal, tanggal),
         catatan = trim(coalesce(p_catatan, ''))
   where id = p_id
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.ubah_penyesuaian_stok_barang(uuid, int, numeric, date, text) from public, anon;
grant execute on function public.ubah_penyesuaian_stok_barang(uuid, int, numeric, date, text) to authenticated;

create or replace function public.hapus_penyesuaian_stok_barang(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.penyesuaian_stok_barang;
  v_stok numeric;
begin
  if v_uid is null then
    raise exception 'Menghapus penyesuaian stok butuh akun yang login.';
  end if;

  if not fun.adalah_admin() then
    raise exception 'Menghapus SO hanya bisa dilakukan akun master.'
      using hint = 'Kirim permintaan izin dari baris SO, lalu master menyetujuinya.';
  end if;

  select * into v_lama from public.penyesuaian_stok_barang where id = p_id for update;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;

  perform 1 from public.template t where t.id = v_lama.template_id for update;

  select v.stok into v_stok
    from public.v_barang_jadi v
   where v.template_id = v_lama.template_id;

  if coalesce(v_stok, 0) - v_lama.jumlah < 0 then
    raise exception 'Stok tinggal %, menghapus penyesuaian % akan membuatnya minus.',
      fun.angka_id(coalesce(v_stok, 0)), fun.angka_id(v_lama.jumlah)
      using hint = 'Catat SO penambah dulu, baru hapus catatan ini.';
  end if;

  delete from public.penyesuaian_stok_barang where id = p_id;
end;
$$;

revoke all on function public.hapus_penyesuaian_stok_barang(uuid) from public, anon;
grant execute on function public.hapus_penyesuaian_stok_barang(uuid) to authenticated;

-- === 3. Staff mengirim permintaan ===

create or replace function public.minta_ubah_so(
  p_so_id uuid,
  p_aksi text,
  p_jumlah int default null,
  p_harga numeric default null,
  p_tanggal date default null,
  p_catatan text default null,
  p_alasan text default ''
)
returns public.permintaan_ubah_so
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_so public.penyesuaian_stok_barang;
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_hasil public.permintaan_ubah_so;
begin
  if v_uid is null then
    raise exception 'Permintaan izin SO butuh akun yang login.';
  end if;

  if fun.adalah_admin() then
    raise exception 'Akun master bisa mengubah SO langsung.'
      using hint = 'Pakai tombol Ubah atau Hapus di riwayat SO.';
  end if;

  if p_aksi is null or p_aksi not in ('ubah', 'hapus') then
    raise exception 'Jenis permintaan izin tidak dikenal.';
  end if;

  if v_alasan = '' then
    raise exception 'Tulis dulu alasan permintaan izinnya.'
      using hint = 'Alasan ini yang dibaca master sebelum memutuskan.';
  end if;

  if p_aksi = 'ubah' then
    if p_jumlah is null or p_jumlah = 0 then
      raise exception 'Jumlah usulan tidak boleh nol.'
        using hint = 'Tulis angka positif untuk menambah, negatif untuk mengurangi.';
    end if;
    if p_harga is null or p_harga < 0 then
      raise exception 'Harga usulan tidak boleh minus.';
    end if;
  end if;

  select * into v_so from public.penyesuaian_stok_barang where id = p_so_id for update;
  if not found then
    raise exception 'Catatan penyesuaian tidak ditemukan.';
  end if;

  if v_so.pemilik <> v_uid then
    raise exception 'Catatan penyesuaian ini bukan milik akun yang login.';
  end if;

  if exists (
    select 1 from public.permintaan_ubah_so q
     where q.so_id = p_so_id and q.status = 'menunggu'
  ) then
    raise exception 'SO ini sudah punya permintaan izin yang menunggu keputusan master.'
      using hint = 'Tunggu keputusannya sebelum mengirim permintaan baru.';
  end if;

  insert into public.permintaan_ubah_so
    (pemilik, so_id, pemohon_id, aksi, jumlah, harga, tanggal, catatan,
     lama_jumlah, lama_harga, lama_tanggal, lama_catatan, alasan)
  values
    (v_so.pemilik, p_so_id, v_uid, p_aksi,
     case when p_aksi = 'ubah' then p_jumlah end,
     case when p_aksi = 'ubah' then round(p_harga, 2) end,
     case when p_aksi = 'ubah' then coalesce(p_tanggal, v_so.tanggal) end,
     case when p_aksi = 'ubah' then trim(coalesce(p_catatan, '')) end,
     v_so.jumlah, v_so.harga, v_so.tanggal, v_so.catatan, v_alasan)
  returning * into v_hasil;

  return v_hasil;
end;
$$;

revoke all on function public.minta_ubah_so(uuid, text, int, numeric, date, text, text) from public, anon;
grant execute on function public.minta_ubah_so(uuid, text, int, numeric, date, text, text) to authenticated;

-- === 4. Master memutuskan ===

create or replace function public.putuskan_ubah_so(
  p_id uuid,
  p_setuju boolean,
  p_catatan text default ''
)
returns public.permintaan_ubah_so
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_q public.permintaan_ubah_so;
  v_so public.penyesuaian_stok_barang;
  v_keputusan text := trim(coalesce(p_catatan, ''));
begin
  if v_uid is null then
    raise exception 'Keputusan permintaan SO butuh akun yang login.';
  end if;

  if not fun.adalah_admin() then
    raise exception 'Hanya akun master yang bisa memutuskan permintaan SO.';
  end if;

  select * into v_q from public.permintaan_ubah_so where id = p_id for update;
  if not found then
    raise exception 'Permintaan izin tidak ditemukan.';
  end if;
  if v_q.status <> 'menunggu' then
    raise exception 'Permintaan ini sudah diputuskan sebelumnya.';
  end if;

  if not coalesce(p_setuju, false) then
    if v_keputusan = '' then
      v_keputusan := 'Ditolak master.';
    end if;
    update public.permintaan_ubah_so
       set status = 'ditolak', catatan_keputusan = v_keputusan,
           diputuskan_id = v_uid, diputuskan_pada = now()
     where id = p_id
    returning * into v_q;
    return v_q;
  end if;

  select * into v_so from public.penyesuaian_stok_barang where id = v_q.so_id for update;
  if not found then
    update public.permintaan_ubah_so
       set status = 'ditolak',
           catatan_keputusan = 'SO-nya sudah dihapus, jadi tidak ada yang bisa diubah.',
           diputuskan_id = v_uid, diputuskan_pada = now()
     where id = p_id
    returning * into v_q;
    return v_q;
  end if;

  -- Angka yang disetujui harus sama dengan angka yang dilihat pemohon.
  if v_so.jumlah <> v_q.lama_jumlah
     or v_so.harga <> v_q.lama_harga
     or v_so.tanggal <> v_q.lama_tanggal
     or btrim(v_so.catatan) <> btrim(v_q.lama_catatan) then
    update public.permintaan_ubah_so
       set status = 'ditolak',
           catatan_keputusan = 'SO sudah berubah sejak izin diminta. Minta izin ulang.',
           diputuskan_id = v_uid, diputuskan_pada = now()
     where id = p_id
    returning * into v_q;
    return v_q;
  end if;

  if v_q.aksi = 'ubah' then
    perform public.ubah_penyesuaian_stok_barang(
      v_q.so_id, v_q.jumlah, v_q.harga,
      coalesce(v_q.tanggal, v_so.tanggal), coalesce(v_q.catatan, ''));
  else
    perform public.hapus_penyesuaian_stok_barang(v_q.so_id);
  end if;

  if v_keputusan = '' then
    v_keputusan := 'Disetujui master.';
  end if;
  update public.permintaan_ubah_so
     set status = 'disetujui', catatan_keputusan = v_keputusan,
         diputuskan_id = v_uid, diputuskan_pada = now()
   where id = p_id
  returning * into v_q;

  return v_q;
end;
$$;

revoke all on function public.putuskan_ubah_so(uuid, boolean, text) from public, anon;
grant execute on function public.putuskan_ubah_so(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
