-- Uji aturan fondo Namu Store. Jalankan setelah semua migration.
-- Membuat data contoh, memeriksa setiap aturan, lalu menghapus semuanya lagi.
-- Baris paling akhir mencetak tabel hasil: lulus semua = fondo aman.

drop table if exists pg_temp.uji;
create temp table uji (urutan int generated always as identity, nama text, lulus boolean, catatan text);

-- === data contoh ===

insert into public.gudang (id, kode, nama, alamat) values
  ('00000000-0000-4000-8000-000000000001', 'UTAMA', 'Gudang Utama', 'Jl. Contoh 1'),
  ('00000000-0000-4000-8000-000000000002', 'CABANG', 'Gudang Cabang', 'Jl. Contoh 2');

insert into public.lokasi (id, gudang_id, kode, label) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'A-01-1', 'Rak depan'),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'B-03-2', 'Rak belakang'),
  ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000002', 'C-01-1', 'Rak cabang');

insert into public.barang (id, kode_sku, nama, satuan, barcode, berat_gram) values
  ('00000000-0000-4000-8000-000000000021', 'K-001', 'Kaos Polos Hitam', 'pcs', '8990000000001', 180),
  ('00000000-0000-4000-8000-000000000022', 'K-002', 'Topi Anyaman', 'pcs', '8990000000002', 90);

insert into public.barang_harga (barang_id, harga_modal) values
  ('00000000-0000-4000-8000-000000000021', 45000);

insert into public.barang (id, kode_sku, nama, satuan, jenis) values
  ('00000000-0000-4000-8000-000000000023', 'K-003', 'Jasa Jahit', 'jasa', 'jasa');

insert into public.kategori (id, nama) values
  ('00000000-0000-4000-8000-000000000041', 'Kategori Uji');

insert into public.barang_satuan (barang_id, urutan, satuan, rasio) values
  ('00000000-0000-4000-8000-000000000021', 2, 'dus', 12);

insert into public.barang_pengganti (barang_id, pengganti_id) values
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000022');

-- auth.users bentuknya beda-beda antar versi GoTrue (punya auth.users sendiri),
-- jadi kolomnya dibaca dari katalog dulu, tidak ditulis manual.
create or replace function pg_temp.akun_uji(p_id uuid, p_email text, p_nama text)
returns void language plpgsql as $$
declare
  v_ada text[];
  v_wajib text[];
  v_peta jsonb;
  v_cols text;
  v_vals text;
  v_kurang text := '';
  c text;
begin
  select coalesce(array_agg(a.attname), '{}'),
         coalesce(array_agg(a.attname) filter (
                where a.attnotnull and not a.atthasdef and a.attidentity = '' and a.attgenerated = ''), '{}')
    into v_ada, v_wajib
    from pg_attribute a
    join pg_class r on r.oid = a.attrelid
    join pg_namespace n on n.oid = r.relnamespace
   where n.nspname = 'auth' and r.relname = 'users'
     and a.attnum > 0 and not a.attisdropped;

  v_peta := jsonb_build_object(
    'id',                 quote_literal(p_id::text),
    'instance_id',        quote_literal('00000000-0000-0000-0000-000000000000'),
    'aud',                quote_literal('authenticated'),
    'role',               quote_literal('authenticated'),
    'email',              quote_literal(p_email),
    'encrypted_password', format('crypt(%L, gen_salt(%L))', 'rahasia-uji-tidak-untuk-dipakai', 'bf'),
    'email_confirmed_at', 'now()::timestamptz',
    'confirmation_token', quote_literal(md5(p_email)),
    'recovery_token',     quote_literal(md5(p_email)),
    'raw_app_meta_data',  quote_literal('{"provider":"email","providers":["email"]}'),
    'raw_user_meta_data', quote_literal('{"nama":' || to_jsonb(p_nama)::text || '}'),
    'created_at',         'now()::timestamptz',
    'updated_at',         'now()::timestamptz'
  );

  foreach c in array v_wajib loop
    if not jsonb_exists(v_peta, c) then
      v_kurang := v_kurang || ' ' || c;
    end if;
  end loop;
  if v_kurang <> '' then
    raise exception 'kolom wajib auth.users yang tidak dikenali skrip uji:%', v_kurang
      using hint = 'Tambahkan nilainya di pg_temp.akun_uji.';
  end if;

  select string_agg(x, ', ' order by o), string_agg(y, ', ' order by o)
    into v_cols, v_vals
    from (
      select k as x, v_peta ->> k as y, o
        from unnest(v_ada) with ordinality as u(k, o)
       where jsonb_exists(v_peta, k)
    ) s;

  execute format('insert into auth.users (%s) values (%s)', v_cols, v_vals);
end $$;

select pg_temp.akun_uji('00000000-0000-4000-8000-000000000031', 'uji-admin@namu.test', 'Admin Uji');
select pg_temp.akun_uji('00000000-0000-4000-8000-000000000032', 'uji-staff@namu.test', 'Staff Uji');
select pg_temp.akun_uji('00000000-0000-4000-8000-000000000033', 'uji-baru@namu.test', 'Pendaftar Uji');
select pg_temp.akun_uji('00000000-0000-4000-8000-000000000034', 'uji-admin-baru@namu.test', 'Admin Baru Uji');

insert into public.profil (id, nama, peran) values
  ('00000000-0000-4000-8000-000000000031', 'Admin Uji', 'admin'),
  ('00000000-0000-4000-8000-000000000032', 'Staff Uji', 'staff');

-- Kode pemilik khusus uji; migration 0007 menyimpan hash milik toko.
-- Fungsi menormalkan kode (huruf besar, tanpa tanda hubung), jadi hash-nya dari bentuk itu.
update public.pengaturan
   set nilai = encode(sha256(convert_to('KODEUJI2026', 'UTF8')), 'hex')
 where kunci = 'kode_pemilik_hash';

-- id mutasi yang perlu dirujuk uji berikutnya
drop table if exists pg_temp.uji_id;
create temp table uji_id (nama text primary key, id uuid not null);

-- === 1. saldo awal nol ===

do $$
declare v numeric;
begin
  select coalesce(sum(e.delta), 0) into v from fun.mutasi_efek e
   where e.barang_id = '00000000-0000-4000-8000-000000000021';
  insert into uji (nama, lulus, catatan) values ('1. saldo awal nol', v = 0, 'dapat ' || v);
end $$;

-- === 2. masuk 50 ke rak B-03-2 ===

do $$
declare v_id uuid; v numeric;
begin
  insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan, referensi)
  values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'masuk', 50,
          '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000031', 'pembelian awal', 'PO-100')
  returning id into v_id;
  insert into uji_id values ('masuk50', v_id);
  select jumlah into v from public.v_stok_lokasi
   where lokasi_id = '00000000-0000-4000-8000-000000000012' and barang_id = '00000000-0000-4000-8000-000000000021';
  insert into uji (nama, lulus, catatan) values ('2. masuk 50 tercatat di rak', v = 50, 'rak B-03-2 = ' || v);
end $$;

-- === 3. keluar melebihi stok ditolak ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'keluar', 60,
            '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000031', 'uji lebih dari stok');
    msg := 'DATA MASUK — penjaga saldo tidak bekerja';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('3. keluar melebihi stok ditolak', ok, msg);
end $$;

-- === 4. keluar 3 berhasil, saldo 47 ===

do $$
declare v_id uuid; v numeric;
begin
  insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, pembuat_id, alasan, referensi)
  values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'keluar', 3,
          '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000031', 'penjualan', 'SO-2001')
  returning id into v_id;
  insert into uji_id values ('keluar3', v_id);
  select coalesce(sum(e.delta), 0) into v from fun.mutasi_efek e
   where e.barang_id = '00000000-0000-4000-8000-000000000021'
     and e.gudang_id = '00000000-0000-4000-8000-000000000001';
  insert into uji (nama, lulus, catatan) values ('4. keluar 3 mengurangi saldo', v = 47, 'saldo gudang = ' || v);
end $$;

-- === 5. pindah rak: total tetap, lokasi berpindah ===

do $$
declare a numeric; b numeric; t numeric;
begin
  insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id, pembuat_id, alasan)
  values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'pindah', 47,
          '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000011',
          '00000000-0000-4000-8000-000000000031', 'rak belakang penuh');
  select coalesce(sum(e.delta), 0) into b from fun.mutasi_efek e where e.lokasi_id = '00000000-0000-4000-8000-000000000012';
  select coalesce(sum(e.delta), 0) into a from fun.mutasi_efek e where e.lokasi_id = '00000000-0000-4000-8000-000000000011';
  select coalesce(sum(e.delta), 0) into t from fun.mutasi_efek e
   where e.barang_id = '00000000-0000-4000-8000-000000000021';
  insert into uji (nama, lulus, catatan)
  values ('5. pindah rak: asal 0, tujuan 47, total 47', b = 0 and a = 47 and t = 47,
          'B-03-2=' || b || ', A-01-1=' || a || ', total=' || t);
end $$;

-- === 6. masuk tidak boleh punya rak asal ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000022', 'masuk', 10,
            '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000012',
            '00000000-0000-4000-8000-000000000031', 'uji bentuk salah');
    msg := 'DATA MASUK — pemicu bentuk mutasi tidak bekerja';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('6. masuk dengan rak asal ditolak', ok, msg);
end $$;

-- === 7. opname dua arah ditolak ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, dari_lokasi_id, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'opname', 4,
            '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000012',
            '00000000-0000-4000-8000-000000000031', 'uji opname dua arah');
    msg := 'DATA MASUK';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('7. opname dua arah ditolak', ok, msg);
end $$;

-- === 8. rak dari gudang lain ditolak ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000021', 'masuk', 5,
            '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000031', 'uji rak beda gudang');
    msg := 'DATA MASUK — rak lintas gudang tidak terbendung';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('8. rak milik gudang lain ditolak', ok, msg);
end $$;

-- === 9. pembatalan mengembalikan saldo, dan tidak bisa dua kali ===

do $$
declare v_asal uuid; v numeric; ok2 boolean := false; msg text := '';
begin
  select id into v_asal from pg_temp.uji_id where nama = 'keluar3';

  -- Fungsi pembatalan membaca siapa yang sedang login, jadi sesinya dibuat lebih dulu.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  perform public.batalkan_mutasi(v_asal, 'salah ketik jumlah');
  select coalesce(sum(e.delta), 0) into v from fun.mutasi_efek e
   where e.barang_id = '00000000-0000-4000-8000-000000000021';
  begin
    perform public.batalkan_mutasi(v_asal, 'coba batal lagi');
    msg := 'bisa dibatalkan dua kali — berbahaya';
  exception when others then
    ok2 := true;
  end;

  reset role;
  insert into uji (nama, lulus, catatan)
  values ('9. pembatalan mengembalikan saldo & hanya sekali', v = 50 and ok2, 'total setelah batal = ' || v || ' ' || msg);
end $$;

-- === 10-14. peran staff vs admin (RLS) ===

do $$
declare v_id uuid; n int; masih int; msg text := '';
begin
  select id into v_id from pg_temp.uji_id where nama = 'keluar3';
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    delete from public.mutasi where id = v_id;
    get diagnostics n = row_count;
    select count(*) into masih from public.mutasi where id = v_id;
  exception when insufficient_privilege then
    n := 0;
    select count(*) into masih from public.mutasi where id = v_id;
  when others then
    n := -1; msg := sqlerrm;
  end;
  reset role;
  insert into uji (nama, lulus, catatan)
  values ('10. staff tidak bisa menghapus mutasi', n = 0 and masih = 1, 'terhapus=' || n || ', masih ada=' || masih || ' ' || msg);
end $$;

do $$
declare n int; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    update public.barang set nama = 'DIUBAH STAFF' where id = '00000000-0000-4000-8000-000000000021';
    get diagnostics n = row_count;
  exception when others then
    n := -1; msg := sqlerrm;
  end;
  reset role;
  insert into uji (nama, lulus, catatan) values ('11. staff tidak bisa mengubah barang', n = 0, 'baris berubah=' || n || ' ' || msg);
end $$;

do $$
declare staff int := -1; admin int := -1; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    select count(*) into staff from public.barang_harga;
  exception when others then
    msg := sqlerrm;
  end;
  reset role;
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    select count(*) into admin from public.barang_harga;
  exception when others then
    msg := msg || ' | admin: ' || sqlerrm;
  end;
  reset role;
  insert into uji (nama, lulus, catatan)
  values ('12. harga modal hanya terlihat oleh admin', staff = 0 and admin = 1, 'staff lihat ' || staff || ', admin lihat ' || admin || ' ' || msg);
end $$;

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'masuk', 1,
            '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000031', 'staff mengaku admin');
    msg := 'DATA MASUK — staff bisa mencatat atas nama orang lain';
  exception when insufficient_privilege then
    ok := true;
  when others then
    ok := true; msg := sqlerrm;
  end;
  reset role;
  insert into uji (nama, lulus, catatan) values ('13. staff tidak bisa mencatat atas nama orang lain', ok, msg);
end $$;

do $$
declare n int; peran text; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    update public.profil set peran = 'admin' where id = '00000000-0000-4000-8000-000000000032';
    get diagnostics n = row_count;
    select p.peran::text into peran from public.profil p where p.id = '00000000-0000-4000-8000-000000000032';
  exception when others then
    n := -1; msg := sqlerrm;
  end;
  reset role;
  insert into uji (nama, lulus, catatan)
  values ('14. staff tidak bisa menaikkan perannya sendiri', n = 0 and peran = 'staff', 'baris berubah=' || n || ', peran tetap ' || peran || ' ' || msg);
end $$;

-- === 15. staff boleh mencatat mutasinya sendiri (kontrol positif) ===

do $$
declare v_new uuid; v numeric; ok boolean := false; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000021', 'masuk', 10,
            '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000032', 'staff bekerja normal')
    returning id into v_new;
    ok := true;
  exception when others then
    msg := sqlerrm;
  end;
  reset role;
  if ok then
    select coalesce(sum(e.delta), 0) into v from fun.mutasi_efek e
     where e.barang_id = '00000000-0000-4000-8000-000000000021';
    msg := 'saldo jadi ' || v;
    ok := v = 60;
  end if;
  insert into uji (nama, lulus, catatan) values ('15. staff tetap bisa mencatat mutasinya sendiri', ok, msg);
end $$;

-- === 16. rasio satuan bertingkat harus lebih dari nol ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.barang_satuan (barang_id, urutan, satuan, rasio)
    values ('00000000-0000-4000-8000-000000000021', 3, 'karton', 0);
    msg := 'DATA MASUK — rasio nol diterima';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('16. rasio satuan harus lebih dari nol', ok, msg);
end $$;

-- === 17. barang tidak boleh jadi pengganti dirinya sendiri ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.barang_pengganti (barang_id, pengganti_id)
    values ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000021');
    msg := 'DATA MASUK — pengganti diri sendiri diterima';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('17. barang tidak boleh menggantikan dirinya', ok, msg);
end $$;

-- === 18. kategori master hanya bisa ditambah admin ===

do $$
declare ditolak boolean := false; n_admin int := -1; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.kategori (nama) values ('Kategori Staff');
    msg := 'DATA MASUK — staff bisa menambah kategori';
  exception when others then
    ditolak := true; msg := sqlerrm;
  end;
  reset role;
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.kategori (nama) values ('Kategori Admin');
    get diagnostics n_admin = row_count;
  exception when others then
    n_admin := -1; msg := msg || ' | admin: ' || sqlerrm;
  end;
  reset role;
  insert into uji (nama, lulus, catatan)
  values ('18. kategori hanya bisa ditambah admin', ditolak and n_admin = 1,
          'admin=' || n_admin || ' ' || msg);
end $$;

-- === 19. barang jasa tidak punya mutasi ===

do $$
declare ok boolean := false; msg text := '';
begin
  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000023', 'masuk', 1,
            '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000031', 'jasa dicatat sebagai stok');
    msg := 'DATA MASUK — jasa bisa punya stok';
  exception when others then
    ok := true; msg := sqlerrm;
  end;
  insert into uji (nama, lulus, catatan) values ('19. barang jasa tidak bisa dicatat sebagai stok', ok, msg);
end $$;

-- === 20. daftar stok memuat barang yang belum pernah bergerak ===

do $$
declare j numeric; bawah boolean;
begin
  select jumlah, di_bawah_min into j, bawah
    from public.v_stok_barang where barang_id = '00000000-0000-4000-8000-000000000022';
  insert into uji (nama, lulus, catatan)
  values ('20. barang tanpa mutasi tetap muncul dengan stok 0', j = 0 and bawah = false,
          'jumlah=' || j || ', di_bawah_min=' || bawah);
end $$;

-- === 21. gudang tanpa riwayat terhapus permanen, staff ditolak ===

do $$
declare
  hasil jsonb;
  sisa int;
  rak_tersisa int;
  ditolak boolean := false;
begin
  insert into public.gudang (id, kode, nama)
  values ('00000000-0000-4000-8000-000000000003', 'UJI-HAPUS', 'Gudang Uji Hapus');
  insert into public.lokasi (gudang_id, kode)
  values ('00000000-0000-4000-8000-000000000003', 'X-01');

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    perform public.hapus_gudang('00000000-0000-4000-8000-000000000003');
  exception when others then
    ditolak := true;
  end;
  reset role;

  select count(*) into sisa from public.gudang where id = '00000000-0000-4000-8000-000000000003';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  hasil := public.hapus_gudang('00000000-0000-4000-8000-000000000003');
  reset role;

  select count(*) into rak_tersisa from public.lokasi where gudang_id = '00000000-0000-4000-8000-000000000003';

  insert into uji (nama, lulus, catatan)
  values ('21. gudang tanpa riwayat terhapus permanen, staff ditolak',
          ditolak and sisa = 1 and (hasil ->> 'dihapus')::boolean
            and (hasil ->> 'rak')::int = 1 and rak_tersisa = 0,
          'ditolak=' || ditolak || ', sisa staff=' || sisa || ', hasil=' || coalesce(hasil::text, 'null') ||
          ', rak sisa=' || rak_tersisa);
end $$;

-- === 22. gudang dengan riwayat stok hanya dinonaktifkan ===

do $$
declare
  hasil jsonb;
  aktif boolean;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  hasil := public.hapus_gudang('00000000-0000-4000-8000-000000000001');
  reset role;

  select g.aktif into aktif from public.gudang g where g.id = '00000000-0000-4000-8000-000000000001';

  insert into uji (nama, lulus, catatan)
  values ('22. gudang dengan riwayat hanya dinonaktifkan',
          not (hasil ->> 'dihapus')::boolean and (hasil ->> 'mutasi')::int > 0 and aktif = false,
          'hasil=' || coalesce(hasil::text, 'null') || ', aktif=' || coalesce(aktif::text, 'null'));
end $$;

-- === 23. akun baru menunggu persetujuan dan belum bisa membaca stok ===

do $$
declare
  v_peran text := '';
  v_aktif boolean;
  v_baca int := -1;
  v_own int := -1;
  v_tolak boolean := false;
  v_batal boolean := false;
  v_mutasi uuid;
  v_msg text := '';
begin
  -- Dibaca sebelum peran berganti; role authenticated tidak boleh menyentuh tabel uji.
  select id into v_mutasi from pg_temp.uji_id where nama = 'masuk50';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000033","role":"authenticated","email":"uji-baru@namu.test"}';

  v_peran := public.klaim_akun('Pendaftar Uji')::text;
  select p.aktif into v_aktif from public.profil p where p.id = '00000000-0000-4000-8000-000000000033';
  select count(*) into v_baca from public.barang;
  select count(*) into v_own from public.profil;

  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000021', 'masuk', 1,
            '00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000033', 'akun menunggu');
    v_msg := 'DATA MASUK — akun menunggu bisa mencatat stok';
  exception when insufficient_privilege then
    v_tolak := sqlerrm like '%row-level security%';
    v_msg := sqlerrm;
  when others then
    -- Tanpa akses baca, pemicu bentuk mutasi sudah menolak lebih dulu; keduanya
    -- sama-sama menutup pintu, jadi dua pesan ini yang diterima.
    v_tolak := sqlerrm like '%Gudang tidak aktif atau tidak ada%';
    v_msg := sqlerrm;
  end;

  begin
    -- Mutasi ini benar-benar ada, jadi penolakan harus datang dari gerbang akun.
    perform public.batalkan_mutasi(v_mutasi, 'uji');
    v_msg := v_msg || ' | DATA MASUK — akun menunggu bisa membatalkan';
  exception when others then
    v_batal := sqlerrm like '%belum disetujui%';
    v_msg := v_msg || ' | ' || sqlerrm;
  end;

  reset role;

  insert into uji (nama, lulus, catatan)
  values ('23. akun baru menunggu persetujuan & belum bisa membaca stok',
          v_peran = 'staff' and v_aktif = false and v_baca = 0 and v_own = 1 and v_tolak and v_batal,
          'peran=' || v_peran || ', aktif=' || coalesce(v_aktif::text, 'null') ||
          ', baca barang=' || v_baca || ', profil terlihat=' || v_own ||
          ', tolak mutasi=' || v_tolak || ', tolak batal=' || v_batal || ' ' || v_msg);
end $$;

-- === 24. admin pertama wajib memakai kode pemilik ===

do $$
declare
  v_peran text := '';
  v_aktif boolean;
  v_kosong boolean := false;
  v_salah boolean := false;
  v_sisa int := -1;
  v_msg text := '';
begin
  -- Sesi SQL pemilik toko tidak punya klaim login; kosongkan sisa klaim uji sebelumnya.
  set local request.jwt.claims = '{}';
  update public.profil set peran = 'staff' where id = '00000000-0000-4000-8000-000000000031';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000034","role":"authenticated","email":"uji-admin-baru@namu.test"}';

  begin
    perform public.klaim_akun('Admin Baru Uji');
    v_msg := v_msg || ' | DATA MASUK — tanpa kode langsung jadi admin';
  exception when others then
    v_kosong := sqlerrm like '%butuh kode pemilik%';
  end;

  begin
    perform public.klaim_akun('Admin Baru Uji', 'KODE-SALAH-9999');
    v_msg := v_msg || ' | DATA MASUK — kode salah diterima';
  exception when others then
    v_salah := sqlerrm like '%Kode pemilik salah%';
  end;

  -- Huruf kecil dan tanda hubung harus dinormalkan sendiri oleh fungsi.
  v_peran := public.klaim_akun('Admin Baru Uji', 'kode-uji-2026')::text;
  reset role;

  select p.aktif into v_aktif from public.profil p where p.id = '00000000-0000-4000-8000-000000000034';
  select count(*) into v_sisa from public.pengaturan where kunci = 'kode_pemilik_hash';

  update public.profil set peran = 'admin' where id = '00000000-0000-4000-8000-000000000031';
  update public.profil set peran = 'staff' where id = '00000000-0000-4000-8000-000000000034';

  insert into uji (nama, lulus, catatan)
  values ('24. admin pertama wajib memakai kode & kode terpakai sekali',
          v_kosong and v_salah and v_peran = 'admin' and v_aktif and v_sisa = 0,
          'tanpa kode ditolak=' || v_kosong || ', kode salah ditolak=' || v_salah ||
          ', peran=' || v_peran || ', aktif=' || coalesce(v_aktif::text, 'null') ||
          ', hash tersisa=' || v_sisa || ' ' || v_msg);
end $$;

-- === 25. admin menyetujui akun, lalu akun itu bisa bekerja ===

do $$
declare
  v_setuju int := 0;
  v_baca int := 0;
  v_stok numeric := 0;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  update public.profil set aktif = true where id = '00000000-0000-4000-8000-000000000033';
  get diagnostics v_setuju = row_count;
  reset role;

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000033","role":"authenticated","email":"uji-baru@namu.test"}';
  select count(*) into v_baca from public.barang;
  insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
  values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000022', 'masuk', 2,
          '00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000033', 'setelah disetujui');
  reset role;

  select coalesce(jumlah, 0) into v_stok from public.v_stok_lokasi
   where lokasi_id = '00000000-0000-4000-8000-000000000013'
     and barang_id = '00000000-0000-4000-8000-000000000022';

  insert into uji (nama, lulus, catatan)
  values ('25. akun yang disetujui bisa membaca & mencatat',
          v_setuju = 1 and v_baca > 0 and v_stok = 2,
          'disetujui=' || v_setuju || ', baca barang=' || v_baca || ', stok rak=' || v_stok);
end $$;

-- === 26. staff tidak bisa memalsukan waktu atau tautan pembatalan ===

do $$
declare
  ok_waktu boolean := false;
  ok_batal boolean := false;
  msg text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, dibuat_pada)
    values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000022', 'masuk', 1,
            '00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000032',
            now() - interval '2 years');
  exception when insufficient_privilege then
    ok_waktu := true;
  when others then
    msg := sqlerrm;
  end;

  begin
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, balikan_terhadap)
    values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000022', 'masuk', 1,
            '00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000032',
            '00000000-0000-4000-8000-000000000099');
  exception when insufficient_privilege then
    ok_batal := true;
  when others then
    msg := msg || ' | ' || sqlerrm;
  end;

  reset role;

  insert into uji (nama, lulus, catatan)
  values ('26. staff tidak bisa memalsukan waktu / tautan pembatalan', ok_waktu and ok_batal, msg);
end $$;

-- === 27. admin terakhir tidak bisa mengunci dirinya sendiri ===

do $$
declare
  ok_turun boolean := false;
  ok_mati boolean := false;
  v_turun int := 0;
  v_peran text := '';
  v_aktif boolean;
  msg text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    update public.profil set peran = 'staff' where id = '00000000-0000-4000-8000-000000000031';
    msg := 'DATA MASUK — admin terakhir bisa menurunkan diri';
  exception when others then
    ok_turun := sqlerrm like '%Admin terakhir%';
    msg := sqlerrm;
  end;

  begin
    update public.profil set aktif = false where id = '00000000-0000-4000-8000-000000000031';
    msg := msg || ' | DATA MASUK — admin terakhir bisa menonaktifkan diri';
  exception when others then
    ok_mati := sqlerrm like '%Admin terakhir%';
  end;

  reset role;

  -- Kontrol positif: kalau masih ada admin lain, penurunan harus tetap boleh.
  update public.profil set peran = 'admin', aktif = true where id = '00000000-0000-4000-8000-000000000034';
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  update public.profil set peran = 'staff' where id = '00000000-0000-4000-8000-000000000034';
  get diagnostics v_turun = row_count;
  reset role;

  select p.peran::text, p.aktif into v_peran, v_aktif
    from public.profil p where p.id = '00000000-0000-4000-8000-000000000031';

  insert into uji (nama, lulus, catatan)
  values ('27. admin terakhir tidak bisa menurunkan / menonaktifkan diri',
          ok_turun and ok_mati and v_turun = 1 and v_peran = 'admin' and v_aktif,
          'turun ditolak=' || ok_turun || ', nonaktif ditolak=' || ok_mati ||
          ', admin lain tetap bisa diturunkan=' || v_turun ||
          ', sisa peran=' || v_peran || ', aktif=' || coalesce(v_aktif::text, 'null') || ' ' || msg);
end $$;

-- === 28. pengaturan internal tertutup dan anon tidak bisa mengklaim ===

do $$
declare
  v_baca boolean := false;
  v_anon boolean := false;
  v_nilai int := -1;
  msg text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    select count(*) into v_nilai from public.pengaturan;
    msg := 'DATA TERBACA — staff bisa membaca pengaturan';
  exception when insufficient_privilege then
    v_baca := true;
    msg := sqlerrm;
  end;

  reset role;
  set local role anon;
  begin
    perform public.klaim_akun('Coba Anon');
    msg := msg || ' | DATA MASUK — anon bisa memanggil klaim_akun';
  exception when insufficient_privilege then
    v_anon := true;
  end;
  reset role;

  insert into uji (nama, lulus, catatan)
  values ('28. pengaturan internal tertutup & anon tidak bisa mengklaim',
          v_baca and v_anon and v_nilai = -1,
          'staff baca=' || v_baca || ', anon klaim ditolak=' || v_anon || ' ' || msg);
end $$;

-- === 29. resep produksi menghitung biaya 1 produk ===

insert into public.barang (id, kode_sku, nama, satuan) values
  ('00000000-0000-4000-8000-000000000051', 'CLG-001', 'Celengan Kaleng', 'pcs'),
  ('00000000-0000-4000-8000-000000000052', 'BHN-101', 'Badan Kaleng', 'pcs'),
  ('00000000-0000-4000-8000-000000000053', 'BHN-102', 'Stiker Pembungkus', 'lembar'),
  ('00000000-0000-4000-8000-000000000054', 'BHN-103', 'Tutup Celengan', 'pcs'),
  ('00000000-0000-4000-8000-000000000055', 'BHN-104', 'Pack Kiriman', 'pcs'),
  ('00000000-0000-4000-8000-000000000056', 'PAK-001', 'Paket Lebaran', 'paket');

insert into public.barang_harga (barang_id, harga_modal) values
  ('00000000-0000-4000-8000-000000000052', 3000),
  ('00000000-0000-4000-8000-000000000053', 800),
  ('00000000-0000-4000-8000-000000000054', 1200),
  ('00000000-0000-4000-8000-000000000055', 1500);

do $$
declare v_biaya numeric; v_bahan int; v_terkecil numeric; msg text := '';
begin
  insert into public.resep (produk_id, bahan_id, jumlah) values
    ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000052', 1),
    ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000053', 2),
    ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000054', 1),
    ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000055', 1);

  select b.biaya_satuan, b.jumlah_bahan into v_biaya, v_bahan
    from public.v_biaya_produk b where b.barang_id = '00000000-0000-4000-8000-000000000051';
  select min(r.biaya) into v_terkecil from public.v_resep_bahan r
   where r.produk_id = '00000000-0000-4000-8000-000000000051';
  msg := 'biaya 1 produk=' || v_biaya || ', bahan=' || v_bahan || ', baris termurah=' || v_terkecil;

  insert into uji (nama, lulus, catatan)
  values ('29. resep menghitung biaya 1 produk', v_biaya = 7300 and v_bahan = 4 and v_terkecil = 1200, msg);
end $$;

-- === 30. rantai resep dijaga tetap satu tingkat ===

do $$
declare jumlah int; msg text := '';
begin
  begin
    insert into public.resep (produk_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000056', '00000000-0000-4000-8000-000000000051', 1);
    msg := 'DATA MASUK — produk berresep dipakai jadi bahan';
  exception when others then msg := sqlerrm;
  end;

  begin
    insert into public.resep (produk_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', 1);
    msg := 'DATA MASUK — bahan yang sudah terpakai diberi resep sendiri';
  exception when others then msg := msg || ' | ' || sqlerrm;
  end;

  begin
    insert into public.resep (produk_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000052', 1);
    msg := msg || ' | DATA MASUK — jasa diberi resep';
  exception when others then msg := msg || ' | ' || sqlerrm;
  end;

  begin
    insert into public.resep (produk_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000051', 1);
    msg := msg || ' | DATA MASUK — produk jadi bahannya sendiri';
  exception when others then msg := msg || ' | ' || sqlerrm;
  end;

  begin
    insert into public.resep (produk_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000054', 0);
    msg := msg || ' | DATA MASUK — jumlah nol diterima';
  exception when others then msg := msg || ' | ' || sqlerrm;
  end;

  -- satu bahan boleh dipakai di beberapa produk, jadi baris ini harus lolos
  insert into public.resep (produk_id, bahan_id, jumlah)
  values ('00000000-0000-4000-8000-000000000056', '00000000-0000-4000-8000-000000000055', 3);

  select count(*) into jumlah from public.resep
   where produk_id = '00000000-0000-4000-8000-000000000051';

  insert into uji (nama, lulus, catatan)
  values ('30. rantai resep tetap satu tingkat', jumlah = 4, 'baris resep celengan=' || jumlah || ' ' || msg);
end $$;

-- === 31. staff tidak bisa membaca maupun menambah resep ===

do $$
declare staff_resep int := -1; staff_biaya int := -1; n int := -1; admin_resep int := -1; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    select count(*) into staff_resep from public.resep;
    select count(*) into staff_biaya from public.v_biaya_produk;
    insert into public.resep (produk_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000056', '00000000-0000-4000-8000-000000000052', 1);
    get diagnostics n = row_count;
  exception when others then
    n := 0; msg := sqlerrm;
  end;
  reset role;

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    select count(*) into admin_resep from public.resep;
  exception when others then
    msg := msg || ' | admin: ' || sqlerrm;
  end;
  reset role;

  insert into uji (nama, lulus, catatan)
  values ('31. resep dan biaya hanya terlihat oleh admin',
          staff_resep = 0 and staff_biaya = 0 and n = 0 and admin_resep = 5,
          'staff baca resep=' || staff_resep || ', staff baca biaya=' || staff_biaya ||
          ', staff tambah=' || n || ', admin baca=' || admin_resep || ' ' || msg);
end $$;

-- === 32. hapus produk membersihkan resepnya, hapus bahan yang terpakai ditolak ===

do $$
declare sisa int := -1; ok_bahan boolean := false; msg text := '';
begin
  delete from public.barang where id = '00000000-0000-4000-8000-000000000056';
  select count(*) into sisa from public.resep where produk_id = '00000000-0000-4000-8000-000000000056';

  begin
    delete from public.barang where id = '00000000-0000-4000-8000-000000000052';
    msg := 'DATA TERHAPUS — bahan yang terpakai dihapus dari master barang';
  exception when others then
    ok_bahan := true; msg := sqlerrm;
  end;

  insert into uji (nama, lulus, catatan)
  values ('32. resep ikut terhapus saat produk dihapus, bahan terpakai terlindungi',
          sisa = 0 and ok_bahan, 'sisa resep paket=' || sisa || ' ' || msg);

  delete from public.resep where produk_id = '00000000-0000-4000-8000-000000000051';
end $$;

-- === 33. bahan tersimpan, kode kembar dan nilai jelek ditolak ===

do $$
declare n_bahan int := -1; harga_cek numeric := -1; qty_cek numeric := -1;
        ok_kode boolean := false; ok_kosong boolean := false; ok_negatif boolean := false; msg text := '';
begin
  insert into public.bahan (kategori, nama, kode, harga, kuantitas)
  values ('Kaleng', 'Badan Kaleng Kosong', 'BHN-UJI-01', 3000, 96),
         ('Kemasan', 'Bubble Pack 50 cm', 'BHN-UJI-02', 1500, 120);

  select count(*) into n_bahan from public.bahan where kode like 'BHN-UJI-%';
  select harga, kuantitas into harga_cek, qty_cek from public.bahan where kode = 'BHN-UJI-01';

  begin
    insert into public.bahan (kategori, nama, kode, harga, kuantitas)
    values ('Kaleng', 'Kode kembar', 'BHN-UJI-01', 100, 1);
    msg := msg || 'kode kembar diterima; ';
  exception when unique_violation then ok_kode := true;
  end;

  begin
    insert into public.bahan (kategori, nama, kode, harga, kuantitas)
    values ('', 'Tanpa kategori', 'BHN-UJI-03', 100, 1);
    msg := msg || 'kategori kosong diterima; ';
  exception when check_violation then ok_kosong := true;
  end;

  begin
    insert into public.bahan (kategori, nama, kode, harga, kuantitas)
    values ('Kaleng', 'Harga minus', 'BHN-UJI-04', -100, 1);
    msg := msg || 'harga minus diterima; ';
  exception when check_violation then ok_negatif := true;
  end;

  insert into uji (nama, lulus, catatan)
  values ('33. bahan tersimpan, kode kembar dan nilai negatif ditolak',
          n_bahan = 2 and harga_cek = 3000 and qty_cek = 96 and ok_kode and ok_kosong and ok_negatif,
          'bahan=' || n_bahan || ', harga=' || harga_cek || ', kuantitas=' || qty_cek || ' ' || msg);
end $$;

-- === 34. semua akun yang login boleh mengisi daftar, anonim tidak ===

do $$
declare staff_lihat int := -1; staff_tulis int := -1; anon_lihat int := -1; msg text := '';
begin
  begin
    set local role anon;
    select count(*) into anon_lihat from public.bahan;
  exception when others then
    anon_lihat := 0; msg := 'anon ditolak: ' || sqlerrm;
  end;
  reset role;

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    select count(*) into staff_lihat from public.bahan where kode like 'BHN-UJI-%';
    insert into public.bahan (kategori, nama, kode, harga, kuantitas)
    values ('Kaleng', 'Tutup Celengan Plastik', 'BHN-UJI-05', 1200, 84);
    get diagnostics staff_tulis = row_count;
  exception when others then
    msg := msg || ' staff: ' || sqlerrm;
  end;
  reset role;

  insert into uji (nama, lulus, catatan)
  values ('34. staff bisa membaca dan menambah bahan, anonim tidak',
          staff_lihat = 2 and staff_tulis = 1 and anon_lihat = 0,
          'staff lihat=' || staff_lihat || ', staff tambah=' || staff_tulis || ', anonim=' || anon_lihat || ' ' || msg);
end $$;

-- === 35. kuantitas boleh desimal dan kategori dipakai bersama beberapa bahan ===

do $$
declare qty numeric := -1; n_kaleng int := -1; msg text := '';
begin
  update public.bahan set kuantitas = 12.5 where kode = 'BHN-UJI-02';
  select kuantitas into qty from public.bahan where kode = 'BHN-UJI-02';
  select count(*) into n_kaleng from public.bahan where kategori = 'Kaleng';

  insert into uji (nama, lulus, catatan)
  values ('35. kuantitas desimal tersimpan, kategori bisa dipakai ulang',
          qty = 12.5 and n_kaleng = 2,
          'kuantitas=' || qty || ', bahan kategori Kaleng=' || n_kaleng || ' ' || msg);
end $$;

-- === 36. kategori bahan tersimpan, nama kembar dan kosong ditolak ===

do $$
declare n_kategori int := -1; ok_kembar boolean := false; ok_kosong boolean := false; msg text := '';
begin
  insert into public.kategori_bahan (nama) values ('Kaleng'), ('Kemasan'), ('Cetak');
  select count(*) into n_kategori from public.kategori_bahan where nama in ('Kaleng', 'Kemasan', 'Cetak');

  begin
    insert into public.kategori_bahan (nama) values ('kaleng');
    msg := msg || 'nama kembar beda huruf besar diterima; ';
  exception when unique_violation then ok_kembar := true;
  end;

  begin
    insert into public.kategori_bahan (nama) values ('');
    msg := msg || 'nama kosong diterima; ';
  exception when check_violation then ok_kosong := true;
  end;

  insert into uji (nama, lulus, catatan)
  values ('36. kategori tersimpan, nama kembar dan kosong ditolak',
          n_kategori = 3 and ok_kembar and ok_kosong, 'kategori=' || n_kategori || ' ' || msg);
end $$;

-- === 37. semua akun login boleh menambah kategori, anonim tidak ===

do $$
declare staff_tambah int := -1; staff_pakai int := -1; anon_lihat int := -1; msg text := '';
begin
  begin
    set local role anon;
    select count(*) into anon_lihat from public.kategori_bahan;
  exception when others then
    anon_lihat := 0; msg := 'anon ditolak: ' || sqlerrm;
  end;
  reset role;

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.kategori_bahan (nama) values ('Bahan Baku')
      on conflict do nothing;
    get diagnostics staff_tambah = row_count;
    insert into public.bahan (kategori, nama, kode, harga, kuantitas)
    values ('Bahan Baku', 'Kayu Poplar 1 cm', 'BHN-UJI-09', 25000, 10);
    select count(*) into staff_pakai from public.bahan where kategori = 'Bahan Baku';
  exception when others then
    msg := msg || ' staff: ' || sqlerrm;
  end;
  reset role;

  insert into uji (nama, lulus, catatan)
  values ('37. staff bisa menambah dan memakai kategori, anonim tidak',
          staff_tambah = 1 and staff_pakai = 1 and anon_lihat = 0,
          'staff tambah=' || staff_tambah || ', bahan kategori baru=' || staff_pakai || ', anonim=' || anon_lihat || ' ' || msg);
end $$;

-- === 38. template tersimpan, nama kembar/kosong dan pemakaian nol ditolak ===

do $$
declare n_template int := -1; ok_nama boolean := false; ok_kosong boolean := false;
        ok_nol boolean := false; ok_takaran boolean := false; msg text := '';
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan)
  values ('00000000-0000-4000-8000-000000000061', 'Kayu', 'Triplek 4 mm', 'BHN-UJI-10', 25000, 200, 'lembar', 'piece', 0),
         ('00000000-0000-4000-8000-000000000062', 'Cetak', 'Stiker Ka''bah', 'BHN-UJI-11', 700, 500, 'lembar', 'piece', 0),
         ('00000000-0000-4000-8000-000000000063', 'Keras', 'Baud M4 x 10', 'BHN-UJI-12', 500, 1000, 'buah', 'piece', 0),
         ('00000000-0000-4000-8000-000000000064', 'Lem', 'Lem K2 Kaleng Besar', 'BHN-UJI-13', 12000, 5, 'kaleng', 'kemasan', 200);

  insert into public.template (id, nama)
  values ('00000000-0000-4000-8000-000000000071', 'Celengan Ka''bah');

  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000061', 1, 1),
         ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000062', 2, 2),
         ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000063', 4, 3),
         -- bahan berkemasan tidak punya angka per produk: takarannya sudah ada di bahan
         ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000064', null, 4);

  select count(*) into n_template from public.template_bahan
   where template_id = '00000000-0000-4000-8000-000000000071';

  begin
    insert into public.template (nama) values ('celengan ka''bah');
    msg := msg || 'nama kembar beda huruf diterima; ';
  exception when unique_violation then ok_nama := true;
  end;

  begin
    insert into public.template (nama) values ('');
    msg := msg || 'nama kosong diterima; ';
  exception when check_violation then ok_kosong := true;
  end;

  begin
    insert into public.template_bahan (template_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000061', 0);
    msg := msg || 'pemakaian nol diterima; ';
  exception when check_violation then ok_nol := true;
  end;

  begin
    insert into public.bahan (kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan)
    values ('Lem', 'Lem tanpa takaran', 'BHN-UJI-14', 9000, 3, 'kaleng', 'kemasan', 0);
    msg := msg || 'bahan kemasan tanpa takaran diterima; ';
  exception when check_violation then ok_takaran := true;
  end;

  insert into uji (nama, lulus, catatan)
  values ('38. template tersimpan, nama kembar/kosong dan pemakaian nol ditolak',
          n_template = 4 and ok_nama and ok_kosong and ok_nol and ok_takaran,
          'bahan template=' || n_template || ' ' || msg);
end $$;

-- === 39. catat_produksi memotong stok dan menghitung HPP per buah & total ===

do $$
declare v public.produksi; tri numeric := -1; stiker numeric := -1; baud numeric := -1;
        lem numeric := -1; n_rinci int := -1; jml_rinci numeric := -1; msg text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v := public.catat_produksi('00000000-0000-4000-8000-000000000071', 50, date '2026-11-04', 'shift pagi');

  select kuantitas into tri from public.bahan where kode = 'BHN-UJI-10';
  select kuantitas into stiker from public.bahan where kode = 'BHN-UJI-11';
  select kuantitas into baud from public.bahan where kode = 'BHN-UJI-12';
  select kuantitas into lem from public.bahan where kode = 'BHN-UJI-13';
  select count(*), coalesce(sum(biaya), 0) into n_rinci, jml_rinci from public.produksi_bahan
   where produksi_id = v.id;

  reset role;

  insert into uji (nama, lulus, catatan)
  values ('39. catat produksi memotong stok dan menghitung HPP',
          v.hpp_total = 1423000 and v.hpp_buah = 28460 and v.jumlah = 50 and v.template_nama = 'Celengan Ka''bah'
          and tri = 150 and stiker = 400 and baud = 800 and lem = 4.75
          and n_rinci = 4 and jml_rinci = 1423000,
          'total=' || v.hpp_total || ', per buah=' || v.hpp_buah || ', stok triplek/stiker/baud/lem='
          || tri || '/' || stiker || '/' || baud || '/' || lem
          || ', rincian=' || n_rinci || ' ' || msg);
exception when others then
  reset role;
  insert into uji (nama, lulus, catatan) values ('39. catat produksi memotong stok dan menghitung HPP', false, 'galat: ' || sqlerrm);
end $$;

-- === 40. bahan kurang: semua yang kurang disebut beserta sisanya, stok tidak berubah ===

do $$
declare ok_tolak boolean := false; pesan text := ''; tri numeric := -1; stiker numeric := -1;
        n_produksi int := 0;
begin
  update public.bahan set kuantitas = 12.5 where kode = 'BHN-UJI-10';
  update public.bahan set kuantitas = 50 where kode = 'BHN-UJI-11';

  select count(*) into n_produksi from public.produksi;

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_produksi('00000000-0000-4000-8000-000000000071', 50);
    reset role;
    pesan := 'kekurangan bahan diterima begitu saja; ';
  exception when raise_exception then
    reset role;
    ok_tolak := true;
    pesan := sqlerrm;
  end;

  select kuantitas into tri from public.bahan where kode = 'BHN-UJI-10';
  select kuantitas into stiker from public.bahan where kode = 'BHN-UJI-11';

  insert into uji (nama, lulus, catatan)
  values ('40. kekurangan bahan ditolak lengkap dengan sisa di gudang',
          ok_tolak and pesan like '%Triplek 4 mm: perlu 50 lembar, sisa 12,5 lembar, kurang 37,5 lembar%'
          and pesan like '%Stiker Ka''bah: perlu 100 lembar, sisa 50 lembar, kurang 50 lembar%'
          and pesan like '%Bahan belum cukup%'
          and tri = 12.5 and stiker = 50
          and n_produksi = (select count(*) from public.produksi),
          'pesan=' || pesan || ', stok=' || tri || '/' || stiker);
end $$;

-- === 41. bahan berkemasan: stok pecahan ikut terpotong dan bisa menolak ===

do $$
declare ok_tolak boolean := false; pesan text := ''; v public.produksi;
        tri numeric := -1; lem numeric := -1; pakai_lem numeric := -1; biaya_lem numeric := -1;
        n_produksi int := 0; msg text := '';
begin
  update public.bahan set kuantitas = 0  where kode = 'BHN-UJI-13';
  update public.bahan set kuantitas = 10 where kode = 'BHN-UJI-10';
  update public.bahan set kuantitas = 20 where kode = 'BHN-UJI-11';
  update public.bahan set kuantitas = 40 where kode = 'BHN-UJI-12';

  select count(*) into n_produksi from public.produksi;

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    v := public.catat_produksi('00000000-0000-4000-8000-000000000071', 10);
    reset role;
    msg := 'lem habis tapi produksi diterima; ';
  exception when raise_exception then
    reset role;
    ok_tolak := true;
    pesan := sqlerrm;
  end;

  select kuantitas into tri from public.bahan where kode = 'BHN-UJI-10';

  update public.bahan set kuantitas = 1 where kode = 'BHN-UJI-13';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v := public.catat_produksi('00000000-0000-4000-8000-000000000071', 10);
  select kuantitas into lem from public.bahan where kode = 'BHN-UJI-13';
  select pb.terpakai, pb.biaya into pakai_lem, biaya_lem from public.produksi_bahan pb
   where pb.produksi_id = v.id and pb.bahan_id = '00000000-0000-4000-8000-000000000064';

  reset role;

  insert into uji (nama, lulus, catatan)
  values ('41. bahan berkemasan memotong stok pecahan dan ikut menolak kalau habis',
          ok_tolak and pesan like '%Lem K2 Kaleng Besar: perlu 0,05 kaleng, sisa 0 kaleng, kurang 0,05 kaleng%'
          and tri = 10 and n_produksi = (select count(*) from public.produksi) - 1
          and lem = 0.95 and pakai_lem = 0.05 and biaya_lem = 600
          and v.hpp_total = 284600 and v.hpp_buah = 28460,
          'tolak=' || ok_tolak || ', terpakai=' || pakai_lem || ', stok lem=' || lem
          || ', total=' || v.hpp_total || ', per buah=' || v.hpp_buah
          || ' ' || msg || 'pesan=' || pesan);
exception when others then
  reset role;
  insert into uji (nama, lulus, catatan) values ('41. bahan berkemasan memotong stok pecahan dan ikut menolak kalau habis', false, 'galat: ' || sqlerrm);
end $$;

-- === 42. catatan produksi tidak bisa ditulis langsung & nama/harga lama tetap terkunci ===

do $$
declare ok_langsung boolean := false; ok_anon boolean := false; ok_bahan boolean := false;
        nama_lama text := ''; harga_lama numeric := -1; msg text := '';
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.produksi (template_id, template_nama, jumlah)
    values ('00000000-0000-4000-8000-000000000071', 'Palsu', 999);
    msg := msg || 'produksi bisa ditulis langsung; ';
  exception when insufficient_privilege then
    ok_langsung := true;
  when others then
    msg := msg || 'galat lain: ' || sqlerrm || '; ';
  end;
  reset role;

  begin
    set local role anon;
    perform public.catat_produksi('00000000-0000-4000-8000-000000000071', 1);
    msg := msg || 'anon bisa mencatat produksi; ';
  exception when insufficient_privilege then
    ok_anon := true;
  when others then
    msg := msg || 'anon galat: ' || sqlerrm || '; ';
  end;
  reset role;

  begin
    delete from public.bahan where kode = 'BHN-UJI-10';
    msg := msg || 'bahan terpakai bisa dihapus; ';
  exception when others then
    -- RESTRICT punya sqlstate sendiri yang beda antar versi Postgres, jadi pesannya yang dipakai.
    ok_bahan := sqlerrm like '%RESTRICT%' or sqlerrm like '%foreign key%';
    msg := msg || case when ok_bahan then '' else 'hapus bahan: ' || sqlerrm || '; ' end;
  end;

  update public.bahan set nama = 'Triplek 4 mm (revisi harga)', harga = 99000 where kode = 'BHN-UJI-10';
  select pb.bahan_nama, pb.harga into nama_lama, harga_lama from public.produksi_bahan pb
    join public.produksi p on p.id = pb.produksi_id
   where pb.bahan_id = '00000000-0000-4000-8000-000000000061'
   order by p.dibuat_pada limit 1;

  insert into uji (nama, lulus, catatan)
  values ('42. produksi terkunci lewat fungsi, bahan terpakai terlindungi, laporan tidak berubah',
          ok_langsung and ok_anon and ok_bahan and nama_lama = 'Triplek 4 mm' and harga_lama = 25000,
          'langsung=' || ok_langsung || ', anon=' || ok_anon || ', bahan=' || ok_bahan
          || ', nama lama=' || nama_lama || ', harga lama=' || harga_lama || ' ' || msg);
end $$;

-- === bersihkan data contoh (sebelum laporan, supaya paste ulang selalu mulai bersih) ===

delete from public.produksi;
delete from public.template;
delete from public.bahan where kode like 'BHN-UJI-%';
delete from public.kategori_bahan where nama in ('Kaleng', 'Kemasan', 'Cetak', 'Bahan Baku');

delete from public.barang_harga where barang_id in ('00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054', '00000000-0000-4000-8000-000000000055');
delete from public.barang where id in ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054', '00000000-0000-4000-8000-000000000055', '00000000-0000-4000-8000-000000000056');

delete from public.mutasi where pembuat_id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034');
delete from public.barang_harga where barang_id = '00000000-0000-4000-8000-000000000021';
delete from public.barang where id in ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000023');
delete from public.lokasi where gudang_id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003');
delete from public.gudang where id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003');
delete from public.profil where id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034');
delete from auth.users where id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034');
delete from public.kategori where id = '00000000-0000-4000-8000-000000000041' or nama like 'Kategori %';

-- === hasil: satu tabel, baris terakhir ringkasan ===

select u.urutan, u.nama,
       case when u.lulus then 'LULUS' else 'GAGAL' end as hasil,
       u.catatan
  from pg_temp.uji u
 union all
select 999,
       'RINGKASAN',
       case when count(*) filter (where not lulus) = 0 then 'SEMUA LULUS' else 'ADA GAGAL' end,
       count(*) || ' uji, ' || count(*) filter (where lulus) || ' lulus, ' ||
       count(*) filter (where not lulus) || ' gagal; sisa data contoh: mutasi=' ||
       (select count(*) from public.mutasi) || ', barang=' || (select count(*) from public.barang) ||
       ', gudang=' || (select count(*) from public.gudang) ||
       ', bahan=' || (select count(*) from public.bahan) ||
       ', kategori_bahan=' || (select count(*) from public.kategori_bahan) ||
       ', template=' || (select count(*) from public.template) ||
       ', produksi=' || (select count(*) from public.produksi)
  from pg_temp.uji
 order by 1;
