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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    select count(*) into admin from public.barang_harga;
  exception when others then
    msg := msg || ' | admin: ' || sqlerrm;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('14. staff tidak bisa menaikkan perannya sendiri', n = 0 and peran = 'staff', 'baris berubah=' || n || ', peran tetap ' || peran || ' ' || msg);
end $$;

-- === 15. staff boleh mencatat mutasinya sendiri (kontrol positif) ===

do $$
declare v_new uuid; v numeric; ok boolean := false; msg text := '';
begin
  -- Sejak 0020 staf tidak melihat gudang/barang akun lain, jadi staf butuh rak dan
  -- barangnya sendiri. Dibuat sebagai superuser dengan klaim staf agar pemiliknya sah.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  insert into public.gudang (id, kode, nama, pemilik) values
    ('00000000-0000-4000-8000-000000000004', 'STAFF', 'Gudang Staf', '00000000-0000-4000-8000-000000000032');
  insert into public.lokasi (id, gudang_id, kode, label, pemilik) values
    ('00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000004', 'S-01', 'Rak staf', '00000000-0000-4000-8000-000000000032');
  insert into public.barang (id, kode_sku, nama, satuan, pemilik) values
    ('00000000-0000-4000-8000-000000000024', 'S-001', 'Barang Staf', 'pcs', '00000000-0000-4000-8000-000000000032');

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
    values ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000024', 'masuk', 10,
            '00000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000032', 'staff bekerja normal')
    returning id into v_new;
    ok := true;
  exception when others then
    msg := sqlerrm;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  if ok then
    select coalesce(sum(e.delta), 0) into v from fun.mutasi_efek e
     where e.barang_id = '00000000-0000-4000-8000-000000000024';
    msg := 'saldo jadi ' || v;
    ok := v = 10;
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.kategori (nama) values ('Kategori Admin');
    get diagnostics n_admin = row_count;
  exception when others then
    n_admin := -1; msg := msg || ' | admin: ' || sqlerrm;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select count(*) into sisa from public.gudang where id = '00000000-0000-4000-8000-000000000003';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  hasil := public.hapus_gudang('00000000-0000-4000-8000-000000000003');
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Akun baru punya data sendiri; akun lain tidak boleh ikut terlihat olehnya.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000033","role":"authenticated","email":"uji-baru@namu.test"}';
  insert into public.gudang (id, kode, nama, pemilik) values
    ('00000000-0000-4000-8000-000000000005', 'BARU', 'Gudang Baru', '00000000-0000-4000-8000-000000000033');
  insert into public.lokasi (id, gudang_id, kode, label, pemilik) values
    ('00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000005', 'B-01', 'Rak baru', '00000000-0000-4000-8000-000000000033');
  insert into public.barang (id, kode_sku, nama, satuan, pemilik) values
    ('00000000-0000-4000-8000-000000000025', 'B-001', 'Barang Baru', 'pcs', '00000000-0000-4000-8000-000000000033');

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000033","role":"authenticated","email":"uji-baru@namu.test"}';
  select count(*) into v_baca from public.barang;
  insert into public.mutasi (gudang_id, barang_id, jenis, jumlah, ke_lokasi_id, pembuat_id, alasan)
  values ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000025', 'masuk', 2,
          '00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000033', 'setelah disetujui');
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select coalesce(jumlah, 0) into v_stok from public.v_stok_lokasi
   where lokasi_id = '00000000-0000-4000-8000-000000000015'
     and barang_id = '00000000-0000-4000-8000-000000000025';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Kontrol positif: kalau masih ada admin lain, penurunan harus tetap boleh.
  update public.profil set peran = 'admin', aktif = true where id = '00000000-0000-4000-8000-000000000034';
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  update public.profil set peran = 'staff' where id = '00000000-0000-4000-8000-000000000034';
  get diagnostics v_turun = row_count;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role anon;
  begin
    perform public.klaim_akun('Coba Anon');
    msg := msg || ' | DATA MASUK — anon bisa memanggil klaim_akun';
  exception when insufficient_privilege then
    v_anon := true;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    select count(*) into admin_resep from public.resep;
  exception when others then
    msg := msg || ' | admin: ' || sqlerrm;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
         ('Kayu', 'Triplek Lwp 3 mm 120x240', 'BHN-UJI-02', 1500, 120);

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

-- === 34. staff hanya melihat barangnya sendiri, anonim tidak ===

do $$
declare staff_lihat int := -1; staff_sendiri int := -1; staff_tulis int := -1;
        anon_lihat int := -1; msg text := '';
begin
  begin
    set local role anon;
    select count(*) into anon_lihat from public.bahan;
  exception when others then
    anon_lihat := 0; msg := 'anon ditolak: ' || sqlerrm;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    select count(*) into staff_lihat from public.bahan where kode like 'BHN-UJI-%';
    insert into public.bahan (kategori, nama, kode, harga, kuantitas)
    values ('Kaleng', 'Tutup Celengan Plastik', 'BHN-UJI-05', 1200, 84);
    get diagnostics staff_tulis = row_count;
    select count(*) into staff_sendiri from public.bahan where kode like 'BHN-UJI-%';
  exception when others then
    msg := msg || ' staff: ' || sqlerrm;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('34. staff hanya melihat barangnya sendiri, anonim tidak',
          staff_lihat = 0 and staff_tulis = 1 and staff_sendiri = 1 and anon_lihat = 0,
          'staff lihat awal=' || staff_lihat || ', staff tambah=' || staff_tulis
          || ', staf lihat sendiri=' || staff_sendiri || ', anonim=' || anon_lihat || ' ' || msg);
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
  insert into public.kategori_bahan (nama) values ('Kaleng'), ('Kayu'), ('Cetak');
  select count(*) into n_kategori from public.kategori_bahan where nama in ('Kaleng', 'Kayu', 'Cetak');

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    pesan := 'kekurangan bahan diterima begitu saja; ';
  exception when raise_exception then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    msg := 'lem habis tapi produksi diterima; ';
  exception when raise_exception then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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

-- === 43. rejeck per biji: takaran 1 satuan beli mengubah biji jadi potongan stok ===

do $$
declare v public.rejeck_bahan; stok numeric := -1;
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-000000000065', 'Besi', 'Baud M8 Kaleng', 'BHN-UJI-15', 10000, 10, 'kaleng', 'piece', 0, 100),
         ('00000000-0000-4000-8000-000000000066', 'Besi', 'Paku 3/8 x 40 mm', 'BHN-UJI-16', 18000, 25, 'kg', 'piece', 0, 320),
         ('00000000-0000-4000-8000-000000000067', 'Besi', 'Ring Karet Kecil', 'BHN-UJI-17', 200, 8, 'bungkus', 'piece', 0, 0);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v := public.catat_rejeck('00000000-0000-4000-8000-000000000065', p_biji => 30,
                           p_tanggal => date '2026-11-03', p_alasan => '  kaleng penyok  ');

  select kuantitas into stok from public.bahan where id = '00000000-0000-4000-8000-000000000065';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- harga dan nama bahan dikoreksi setelah catatan dibuat: kerugian lama tidak boleh ikut berubah
  update public.bahan set harga = 12500, nama = 'Baud M8 Kaleng (revisi)'
   where id = '00000000-0000-4000-8000-000000000065';

  insert into uji (nama, lulus, catatan)
  values ('43. rejeck per biji memakai takaran bahan dan membekukan harga',
          v.jumlah = 0.3 and v.biji = 30 and v.isi_per_kemasan = 100 and v.harga = 10000
          and v.rugi = 3000 and v.bahan_nama = 'Baud M8 Kaleng' and v.bahan_satuan = 'kaleng'
          and v.tanggal = date '2026-11-03' and v.alasan = 'kaleng penyok'
          and v.pencatat_id = '00000000-0000-4000-8000-000000000031'
          and stok = 9.7,
          'jumlah=' || v.jumlah || ', rugi=' || v.rugi || ', nama beku=' || v.bahan_nama || ', stok=' || stok);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan) values ('43. rejeck per biji memakai takaran bahan dan membekukan harga', false, 'galat: ' || sqlerrm);
end $$;

-- === 44. bahan per kilo memotong pecahan stok; rugi selalu = jumlah x harga ===

do $$
declare p public.rejeck_bahan; l public.rejeck_bahan; paku numeric := -1; lem numeric := -1;
begin
  update public.bahan set kuantitas = 25 where id = '00000000-0000-4000-8000-000000000066';
  update public.bahan set kuantitas = 4 where kode = 'BHN-UJI-13';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  p := public.catat_rejeck('00000000-0000-4000-8000-000000000066', p_biji => 30, p_alasan => 'patah');
  l := public.catat_rejeck('00000000-0000-4000-8000-000000000064', p_jumlah => 0.5, p_alasan => 'kedaluwarsa');

  select kuantitas into paku from public.bahan where id = '00000000-0000-4000-8000-000000000066';
  select kuantitas into lem from public.bahan where kode = 'BHN-UJI-13';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('44. rejeck satuan beli memotong pecahan stok dan ruginya cocok dengan angkanya',
          p.jumlah = 0.094 and p.biji = 30 and p.isi_per_kemasan = 320 and p.rugi = 1692 and paku = 24.906
          and l.jumlah = 0.5 and l.biji is null and l.isi_per_kemasan = 0 and l.rugi = 6000 and lem = 3.5
          and round(p.jumlah * p.harga, 2) = p.rugi and round(l.jumlah * l.harga, 2) = l.rugi,
          'paku=' || p.jumlah || ' kg rugi=' || p.rugi || ' stok=' || paku
          || ', lem=' || l.jumlah || ' kaleng rugi=' || l.rugi || ' stok=' || lem);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan) values ('44. rejeck satuan beli memotong pecahan stok dan ruginya cocok dengan angkanya', false, 'galat: ' || sqlerrm);
end $$;

-- === 45. catatan rejeck ditolak sebelum stok berubah ===

do $$
declare ok_takaran boolean := false; p_takaran text := '';
        ok_kurang boolean := false; p_kurang text := '';
        ok_dua boolean := false; p_dua text := '';
        ok_nol boolean := false; p_nol text := '';
        ok_kosong boolean := false; p_kosong text := '';
        ok_kecil boolean := false; p_kecil text := '';
        n int := -1; baud numeric := -1; paku numeric := -1; ring numeric := -1;
begin
  update public.bahan set kuantitas = 10 where id = '00000000-0000-4000-8000-000000000065';
  update public.bahan set kuantitas = 25 where id = '00000000-0000-4000-8000-000000000066';
  update public.bahan set kuantitas = 8 where id = '00000000-0000-4000-8000-000000000067';
  select count(*) into n from public.rejeck_bahan;

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000067', p_biji => 5);
    p_takaran := 'rejeck per biji tanpa takaran diterima; ';
  exception when raise_exception then
    p_takaran := sqlerrm;
    ok_takaran := p_takaran like '%tulis dulu 1 bungkus isi berapa biji%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000065', p_jumlah => 99);
    p_kurang := 'rejeck melebihi stok diterima; ';
  exception when raise_exception then
    p_kurang := sqlerrm;
    ok_kurang := p_kurang like '%rejeck 99 kaleng, sisa di gudang cuma 10 kaleng, stok akan jadi minus%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000065', p_jumlah => 1, p_biji => 10);
    p_dua := 'jumlah dan biji diisi bareng diterima; ';
  exception when raise_exception then
    p_dua := sqlerrm;
    ok_dua := p_dua like '%Isi salah satu saja%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000065', p_jumlah => 0);
    p_nol := 'jumlah nol diterima; ';
  exception when raise_exception then
    p_nol := sqlerrm;
    ok_nol := p_nol like '%Jumlah rejeck harus lebih dari nol%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000065');
    p_kosong := 'catatan tanpa angka diterima; ';
  exception when raise_exception then
    p_kosong := sqlerrm;
    ok_kosong := p_kosong like '%Tulis dulu berapa bahan yang dibuang%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000066', p_jumlah => 0.0004);
    p_kecil := 'rejeck 0,0004 kg diterima; ';
  exception when raise_exception then
    p_kecil := sqlerrm;
    ok_kecil := p_kecil like '%terlalu kecil untuk stok bahan ini, minimal 0,001 kg%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas into baud from public.bahan where id = '00000000-0000-4000-8000-000000000065';
  select kuantitas into paku from public.bahan where id = '00000000-0000-4000-8000-000000000066';
  select kuantitas into ring from public.bahan where id = '00000000-0000-4000-8000-000000000067';

  insert into uji (nama, lulus, catatan)
  values ('45. enam cara salah catat rejeck ditolak tanpa mengubah stok',
          ok_takaran and ok_kurang and ok_dua and ok_nol and ok_kosong and ok_kecil
          and baud = 10 and paku = 25 and ring = 8
          and n = (select count(*) from public.rejeck_bahan),
          'takaran=' || ok_takaran || ', kurang=' || ok_kurang || ', dua=' || ok_dua
          || ', nol=' || ok_nol || ', kosong=' || ok_kosong || ', kecil=' || ok_kecil
          || ', stok=' || baud || '/' || paku || '/' || ring
          || ' | ' || p_takaran || ' | ' || p_kurang || ' | ' || p_dua || ' | ' || p_nol
          || ' | ' || p_kosong || ' | ' || p_kecil);
end $$;

-- === 46. mengoreksi catatan hanya menyesuaikan selisih stok ===

do $$
declare v_id uuid; v public.rejeck_bahan; awal numeric := -1; lama numeric := -1;
        s1 numeric := -1; s2 numeric := -1; s3 numeric := -1; s5 numeric := -1;
        ok_tolak boolean := false; pesan text := ''; alasan_sebelum text := '';
begin
  select id into v_id from public.rejeck_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000065' order by dibuat_pada limit 1;
  select kuantitas into awal from public.bahan where id = '00000000-0000-4000-8000-000000000065';
  select jumlah into lama from public.rejeck_bahan where id = v_id;

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- naik: 30 biji -> 50 biji, gudang hanya kehilangan selisihnya (0,2 kaleng)
  v := public.ubah_rejeck(v_id, p_biji => 50);
  select kuantitas into s1 from public.bahan where id = '00000000-0000-4000-8000-000000000065';
  alasan_sebelum := v.alasan;

  -- turun lagi: 50 -> 20 biji, selisih 0,3 kaleng kembali ke gudang
  v := public.ubah_rejeck(v_id, p_biji => 20);
  select kuantitas into s2 from public.bahan where id = '00000000-0000-4000-8000-000000000065';

  begin
    v := public.ubah_rejeck(v_id, p_jumlah => 99);
    pesan := 'koreksi melebihi stok diterima; ';
  exception when raise_exception then
    pesan := sqlerrm;
    ok_tolak := pesan like '%rejeck 99 kaleng%' and pesan like '%sisa di gudang cuma 10,3 kaleng, stok akan jadi minus%';
  end;
  select kuantitas into s3 from public.bahan where id = '00000000-0000-4000-8000-000000000065';

  -- hanya alasan: angka dan harga beku tidak tersentuh
  v := public.ubah_rejeck(v_id, p_alasan => 'biji aus');

  -- koreksi pakai satuan beli: hitungan biji dilepas, rugi tetap pakai harga beku (10.000, bukan 12.500)
  v := public.ubah_rejeck(v_id, p_jumlah => 1);
  select kuantitas into s5 from public.bahan where id = '00000000-0000-4000-8000-000000000065';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('46. ubah rejeck menyesuaikan selisih stok tanpa menyentuh harga beku',
          awal = 10 and lama = 0.3
          and s1 = 9.8 and s2 = 10.1 and s3 = 10.1 and s5 = 9.3
          and ok_tolak and alasan_sebelum = 'kaleng penyok'
          and v.jumlah = 1 and v.biji is null and v.harga = 10000 and v.rugi = 10000
          and v.alasan = 'biji aus',
          'awal=' || awal || ', lama=' || lama || ', stok=' || s1 || '/' || s2 || '/' || s3 || '/' || s5
          || ', tolak=' || ok_tolak || ', akhir=' || coalesce(v.jumlah::text, 'null')
          || '/' || coalesce(v.biji::text, 'tanpa biji') || '/' || coalesce(v.rugi::text, 'null')
          || ' | ' || pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan) values ('46. ubah rejeck menyesuaikan selisih stok tanpa menyentuh harga beku', false, 'galat: ' || sqlerrm);
end $$;

-- === 47. hapus catatan mengembalikan bahan ke gudang ===

do $$
declare v_id uuid; sebelum numeric := -1; sesudah numeric := -1; n int := -1;
        ok_tolak boolean := false; pesan text := '';
begin
  select id into v_id from public.rejeck_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000064' order by dibuat_pada limit 1;
  select kuantitas into sebelum from public.bahan where id = '00000000-0000-4000-8000-000000000064';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.hapus_rejeck(v_id);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select count(*) into n from public.rejeck_bahan where id = v_id;
  select kuantitas into sesudah from public.bahan where id = '00000000-0000-4000-8000-000000000064';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.hapus_rejeck(v_id);
    pesan := 'catatan yang sudah hilang bisa dihapus lagi; ';
  exception when raise_exception then
    pesan := sqlerrm;
    ok_tolak := pesan like '%Catatan rejeck tidak ditemukan%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('47. hapus rejeck menghapus catatan dan mengembalikan stok',
          n = 0 and sesudah = sebelum + 0.5 and ok_tolak,
          'sisa=' || n || ', stok=' || sebelum || ' -> ' || sesudah || ', tolak=' || ok_tolak || ' | ' || pesan);
end $$;

-- === 48. rejeck terkunci lewat fungsi: tidak bisa ditulis sendiri, bisa dibaca, bahan terlindungi ===

do $$
declare ok_langsung boolean := false; ok_ubah_langsung boolean := false; ok_anon boolean := false;
        ok_tanpa_akun boolean := false; ok_baca boolean := false; ok_bahan boolean := false;
        msg text := ''; n int := 0;
begin
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.rejeck_bahan (bahan_id, bahan_nama, harga, jumlah, rugi)
    values ('00000000-0000-4000-8000-000000000066', 'Palsu', 1, 1, 1);
    msg := msg || 'rejeck bisa ditulis langsung; ';
  exception when insufficient_privilege then
    ok_langsung := true;
  when others then
    msg := msg || 'tulis langsung galat lain: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    delete from public.rejeck_bahan;
    msg := msg || 'rejeck bisa dihapus langsung; ';
  exception when insufficient_privilege then
    ok_ubah_langsung := true;
  when others then
    msg := msg || 'hapus langsung galat lain: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role anon;
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000066', p_jumlah => 1);
    msg := msg || 'anon bisa mencatat rejeck; ';
  exception when insufficient_privilege then
    ok_anon := true;
  when others then
    msg := msg || 'anon galat: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000066', p_jumlah => 1);
    msg := msg || 'rejeck tercatat tanpa akun login; ';
  exception when raise_exception then
    ok_tanpa_akun := sqlerrm like '%butuh akun yang login%';
    msg := msg || case when ok_tanpa_akun then '' else 'tanpa akun: ' || sqlerrm || '; ' end;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    select count(*) into n from public.rejeck_bahan;
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    ok_baca := n > 0;
  exception when others then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    msg := msg || 'baca rejeck: ' || sqlerrm || '; ';
  end;

  begin
    delete from public.bahan where id = '00000000-0000-4000-8000-000000000066';
    msg := msg || 'bahan yang ada rejecknya bisa dihapus; ';
  exception when others then
    ok_bahan := sqlerrm like '%RESTRICT%' or sqlerrm like '%foreign key%';
    msg := msg || case when ok_bahan then '' else 'hapus bahan: ' || sqlerrm || '; ' end;
  end;

  insert into uji (nama, lulus, catatan)
  values ('48. catatan rejeck hanya lahir lewat fungsi, bisa dibaca semua akun, bahan terlindungi',
          ok_langsung and ok_ubah_langsung and ok_anon and ok_tanpa_akun and ok_baca and ok_bahan,
          'langsung=' || ok_langsung || ', ubah=' || ok_ubah_langsung || ', anon=' || ok_anon
          || ', tanpa akun=' || ok_tanpa_akun || ', baca=' || ok_baca || ' (' || n || ' baris)'
          || ', bahan=' || ok_bahan || ' ' || msg);
end $$;

-- === 49. takaran sekali pakai: satu catatan boleh pakai hitungan sendiri tanpa mengubah bahan ===

do $$
declare v public.rejeck_bahan; u public.rejeck_bahan; u2 public.rejeck_bahan;
        isi_ring numeric := -1; baud_awal numeric := -1; baud_akhir numeric := -1;
        ok_isi boolean := false; pesan text := '';
begin
  update public.bahan set kuantitas = 8, isi_per_kemasan = 0 where id = '00000000-0000-4000-8000-000000000067';
  update public.bahan set kuantitas = 10 where id = '00000000-0000-4000-8000-000000000065';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Bahan tanpa takaran tetap bisa dicatat per biji kalau hitungannya ditulis untuk catatan itu.
  v := public.catat_rejeck('00000000-0000-4000-8000-000000000067', p_biji => 5, p_isi => 20,
                           p_alasan => '  set aus  ');
  select isi_per_kemasan into isi_ring from public.bahan where id = '00000000-0000-4000-8000-000000000067';

  -- Bahan yang sudah punya takaran: takaran catatan boleh beda, takaran bahan tidak disentuh.
  select kuantitas into baud_awal from public.bahan where id = '00000000-0000-4000-8000-000000000065';
  u := public.catat_rejeck('00000000-0000-4000-8000-000000000065', p_biji => 10, p_isi => 25);

  -- Mengoreksi bijinya saja: takaran yang dibekukan di catatan yang dipakai, bukan takaran bahan.
  u2 := public.ubah_rejeck(u.id, p_biji => 5);
  select kuantitas into baud_akhir from public.bahan where id = '00000000-0000-4000-8000-000000000065';
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_rejeck('00000000-0000-4000-8000-000000000065', p_jumlah => 1, p_isi => 50);
    pesan := 'takaran sekali pakai tanpa biji diterima; ';
  exception when raise_exception then
    pesan := sqlerrm;
    ok_isi := pesan like '%Takaran sekali pakai cuma dipakai kalau mencatat per biji%';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('49. takaran sekali dipakai hanya untuk catatannya, takaran bahan tidak berubah',
          v.jumlah = 0.25 and v.isi_per_kemasan = 20 and v.biji = 5 and v.rugi = 50
          and v.alasan = 'set aus' and isi_ring = 0
          and u.jumlah = 0.4 and u.isi_per_kemasan = 25 and u.rugi = 5000
          and u2.jumlah = 0.2 and u2.isi_per_kemasan = 25 and u2.rugi = 2500
          and baud_awal - baud_akhir = 0.2 and ok_isi,
          'ring=' || v.jumlah || ' bungkus rugi=' || v.rugi || ' takaran bahan=' || isi_ring
          || ', baud=' || u.jumlah || '->' || u2.jumlah || ' kaleng rugi=' || u2.rugi
          || ' stok=' || baud_awal || '->' || baud_akhir || ' | ' || pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('49. takaran sekali dipakai hanya untuk catatannya, takaran bahan tidak berubah', false, 'galat: ' || sqlerrm);
end $$;

-- === bekal untuk uji pengiriman + format paket (Tahap D) ===
-- Dus L muat 7, Dus M muat 4. Satu paket L memakai 1 dus + seperempat roll lakban; satu paket
-- M memakai 1 dus + seperlima roll. Angka-angkanya sengaja pecahan supaya pemotongan stok
-- packing terukur sampai digit terakhir.

insert into public.kategori_packing (id, nama) values
  ('00000000-0000-4000-8000-000000000091', 'Dus Uji'),
  ('00000000-0000-4000-8000-000000000092', 'Lakban Uji');

insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas) values
  ('00000000-0000-4000-8000-000000000081', 'Dus Uji', 'Dus L Uji', 'PKG-UJI-11', 'buah', 3500, 40),
  ('00000000-0000-4000-8000-000000000082', 'Dus Uji', 'Dus M Uji', 'PKG-UJI-12', 'buah', 2500, 30),
  ('00000000-0000-4000-8000-000000000083', 'Lakban Uji', 'Lakban Uji', 'PKG-UJI-13', 'roll', 10000, 10);

insert into public.template_packing (id, nama, muat) values
  ('00000000-0000-4000-8000-0000000000a1', 'Paket L Uji', 7),
  ('00000000-0000-4000-8000-0000000000a2', 'Paket M Uji', 4);

insert into public.template_packing_bagian (id, paket_id, packing_id, jumlah, urutan) values
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000081', 1, 1),
  ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000083', 0.25, 2),
  ('00000000-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000082', 1, 1),
  ('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000083', 0.2, 2);

-- === 50. satu catatan kirim = satu hari berisi beberapa barang, stok bahan tidak bergerak ===

do $$
declare v public.pengiriman; n_baris int := 0; n_total int := 0; nama_baris text := '';
        sebelum numeric := -1; sesudah numeric := -1;
        ok_nol boolean := false; ok_palsu boolean := false; ok_kosong boolean := false;
        ok_kembar boolean := false; ok_hari boolean := false; msg text := '';
begin
  update public.bahan set kuantitas = 100 where id = '00000000-0000-4000-8000-000000000061';
  select kuantitas into sebelum from public.bahan where id = '00000000-0000-4000-8000-000000000061';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Sekali simpan untuk seharian: dua baris barang, satu kop tanggal.
  v := public.catat_pengiriman(date '2026-11-05',
    '[{"template_id":"00000000-0000-4000-8000-000000000071","jumlah":20,"pembeli":"Bu Rina","paket_id":"00000000-0000-4000-8000-0000000000a1","jumlah_paket":3},
      {"template_id":"00000000-0000-4000-8000-000000000071","jumlah":8,"pembeli":"Pak Dion","paket_id":"00000000-0000-4000-8000-0000000000a1","jumlah_paket":2}]'::jsonb);

  select count(*), coalesce(sum(b.jumlah), 0)::int, min(b.template_nama)
    into n_baris, n_total, nama_baris
    from public.pengiriman_barang b where b.pengiriman_id = v.id;

  begin
    perform public.catat_pengiriman(date '2026-11-06',
      '[{"template_id":"00000000-0000-4000-8000-000000000071","jumlah":0,"pembeli":""}]'::jsonb);
    msg := msg || 'baris nol diterima; ';
  exception when raise_exception then
    ok_nol := sqlerrm like '%Tulis dulu berapa buah%';
    msg := msg || case when ok_nol then '' else 'nol: ' || sqlerrm || '; ' end;
  end;

  begin
    perform public.catat_pengiriman(date '2026-11-06',
      '[{"template_id":"00000000-0000-4000-8000-0000000000ff","jumlah":5,"pembeli":""}]'::jsonb);
    msg := msg || 'produk palsu diterima; ';
  exception when raise_exception then
    ok_palsu := sqlerrm like '%Produk tidak ditemukan di template Produksi.%';
    msg := msg || case when ok_palsu then '' else 'produk: ' || sqlerrm || '; ' end;
  end;

  begin
    perform public.catat_pengiriman(date '2026-11-06', '[]'::jsonb);
    msg := msg || 'hari tanpa barang diterima; ';
  exception when raise_exception then
    ok_kosong := sqlerrm like '%Tulis dulu daftar barang yang dikirim.%';
    msg := msg || case when ok_kosong then '' else 'kosong: ' || sqlerrm || '; ' end;
  end;

  -- Produk dan pembeli yang sama cukup satu baris; kalau kurang, barisnya yang dinaikkan.
  begin
    perform public.catat_pengiriman(date '2026-11-06',
      '[{"template_id":"00000000-0000-4000-8000-000000000071","jumlah":3,"pembeli":"Bu Rina","paket_id":"00000000-0000-4000-8000-0000000000a1","jumlah_paket":1},
        {"template_id":"00000000-0000-4000-8000-000000000071","jumlah":4,"pembeli":"Bu Rina","paket_id":"00000000-0000-4000-8000-0000000000a1","jumlah_paket":1}]'::jsonb);
    msg := msg || 'baris kembar diterima; ';
  exception when raise_exception then
    ok_kembar := sqlerrm like '%ditulis dua kali%';
    msg := msg || case when ok_kembar then '' else 'kembar: ' || sqlerrm || '; ' end;
  end;

  begin
    perform public.catat_pengiriman(date '2026-11-05',
      '[{"template_id":"00000000-0000-4000-8000-000000000071","jumlah":1,"pembeli":"Toko Lain"}]'::jsonb);
    msg := msg || 'satu tanggal punya dua catatan kirim; ';
  exception when raise_exception then
    ok_hari := sqlerrm like '%2026-11-05 sudah punya catatan kirim%';
    msg := msg || case when ok_hari then '' else 'tanggal: ' || sqlerrm || '; ' end;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas into sesudah from public.bahan where id = '00000000-0000-4000-8000-000000000061';

  insert into uji (nama, lulus, catatan)
  values ('50. satu catatan kirim menyimpan beberapa barang sekaligus tanpa memotong stok bahan',
          v.id is not null and v.tanggal = date '2026-11-05'
          and n_baris = 2 and n_total = 28 and nama_baris = 'Celengan Ka''bah'
          and sebelum = 100 and sesudah = 100
          and ok_nol and ok_palsu and ok_kosong and ok_kembar and ok_hari,
          'baris=' || n_baris || ' total=' || n_total || ' stok=' || sebelum || '->' || sesudah
          || ', nol=' || ok_nol || ', produk=' || ok_palsu || ', kosong=' || ok_kosong
          || ', kembar=' || ok_kembar || ', tanggal=' || ok_hari || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('50. satu catatan kirim menyimpan beberapa barang sekaligus tanpa memotong stok bahan', false, 'galat: ' || sqlerrm);
end $$;

-- === 51. return membagi bagian yang balik: masuk stok, dibuang jadi rugi, atau menunggu perbaikan ===

do $$
declare v public.return_barang; v_baris uuid; t1 numeric := -1; t2 numeric := -1; t3 numeric := -1;
        a1 numeric := -1; a2 numeric := -1; a3 numeric := -1;
        n_bagian int := -1; n_rejeck int := -1; r_jumlah numeric := -1; r_alasan text := '';
        r_rugi numeric := -1; ada_rejeck boolean := false;
        p_jumlah numeric := -1; p_rugi numeric := -1; ada_punya_rejeck boolean := true;
begin
  select b.id into v_baris
    from public.pengiriman_barang b
    join public.pengiriman k on k.id = b.pengiriman_id
   where k.tanggal = date '2026-11-05' and b.pembeli = 'Bu Rina';

  update public.bahan set kuantitas = 100 where id = '00000000-0000-4000-8000-000000000061';
  update public.bahan set kuantitas = 500 where id = '00000000-0000-4000-8000-000000000062';
  update public.bahan set kuantitas = 1000 where id = '00000000-0000-4000-8000-000000000063';
  select kuantitas into t1 from public.bahan where id = '00000000-0000-4000-8000-000000000061';
  select kuantitas into t2 from public.bahan where id = '00000000-0000-4000-8000-000000000062';
  select kuantitas into t3 from public.bahan where id = '00000000-0000-4000-8000-000000000063';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v := public.catat_return(
    v_baris, 2,
    '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":2,"tindakan":"stok"},
      {"bahan_id":"00000000-0000-4000-8000-000000000062","jumlah":4,"tindakan":"buang","alasan":"Rusak"},
      {"bahan_id":"00000000-0000-4000-8000-000000000063","jumlah":8,"tindakan":"perbaiki"}]'::jsonb,
    date '2026-11-06', 'pembeli komplain');
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas into a1 from public.bahan where id = '00000000-0000-4000-8000-000000000061';
  select kuantitas into a2 from public.bahan where id = '00000000-0000-4000-8000-000000000062';
  select kuantitas into a3 from public.bahan where id = '00000000-0000-4000-8000-000000000063';

  select count(*) into n_bagian from public.return_bagian where return_id = v.id;
  select count(*) into n_rejeck from public.rejeck_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000062';
  select jumlah, alasan, rugi into r_jumlah, r_alasan, r_rugi from public.rejeck_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000062'
   order by dibuat_pada desc limit 1;
  select exists (
    select 1 from public.return_bagian g join public.rejeck_bahan r on r.id = g.rejeck_id
     where g.return_id = v.id and g.tindakan = 'buang' and r.bahan_id = g.bahan_id
  ) into ada_rejeck;

  -- Yang menunggu perbaikan harus tetap tercatat: jumlahnya ada, ruginya nol, tidak
  -- menumpang di catatan rejeck mana pun.
  select g.jumlah, g.rugi, g.rejeck_id is not null into p_jumlah, p_rugi, ada_punya_rejeck
    from public.return_bagian g
   where g.return_id = v.id and g.tindakan = 'perbaiki';

  insert into uji (nama, lulus, catatan)
  values ('51. bagian return: yang bagus masuk stok, yang dibuang jadi rugi rejeck, yang menunggu perbaikan tidak menggeser stok',
          v.jumlah = 2 and v.rugi = 2800 and v.catatan = 'pembeli komplain'
          and n_bagian = 3
          and a1 = t1 + 2 and a2 = t2 and a3 = t3
          and p_jumlah = 8 and p_rugi = 0 and not ada_punya_rejeck
          and n_rejeck = 1 and r_jumlah = 4 and r_rugi = 2800 and r_alasan = 'Rusak' and ada_rejeck,
          'rugi=' || v.rugi || ' stok triplek=' || t1 || '->' || a1 || ', stiker=' || t2 || '->' || a2
          || ', baud=' || t3 || '->' || a3 || ', rejeck=' || n_rejeck || ' (' || r_jumlah || ' ' || r_alasan
          || ' Rp' || r_rugi || '), bagian=' || n_bagian || ', terhubung=' || ada_rejeck
          || ', diperbaiki=' || p_jumlah || ' Rp' || p_rugi);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('51. bagian return: yang bagus masuk stok, yang dibuang jadi rugi rejeck, yang menunggu perbaikan tidak menggeser stok',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 52. return ditolak: melebihi sisa kirim, tanpa bagian, bahan/tindakan/jumlah tidak sah ===

do $$
declare ok_sisa boolean := false; ok_nol boolean := false; ok_kosong boolean := false;
        ok_bahan boolean := false; ok_tindakan boolean := false; ok_bagian boolean := false;
        ok_kirim boolean := false; p text := ''; msg text := ''; v_baris uuid;
begin
  select b.id into v_baris
    from public.pengiriman_barang b
    join public.pengiriman k on k.id = b.pengiriman_id
   where k.tanggal = date '2026-11-05' and b.pembeli = 'Bu Rina';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    perform public.catat_return(v_baris, 19,
      '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":1,"tindakan":"stok"}]'::jsonb);
    msg := msg || 'balik melebihi sisa kirim diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_sisa := p like '%Pengiriman ini 20 buah, sudah dicatat return 2 buah, sisa yang bisa di-return 18 buah.%';
    msg := msg || case when ok_sisa then '' else 'sisa: ' || p || '; ' end;
  end;

  begin
    perform public.catat_return(v_baris, 0,
      '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":1,"tindakan":"stok"}]'::jsonb);
    msg := msg || 'balik nol diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_nol := p like '%Jumlah return harus lebih dari nol.%';
    msg := msg || case when ok_nol then '' else 'nol: ' || p || '; ' end;
  end;

  begin
    perform public.catat_return(v_baris, 1, '[]'::jsonb);
    msg := msg || 'return tanpa bagian diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_kosong := p like '%Tulis dulu bahan yang ikut dalam return.%';
    msg := msg || case when ok_kosong then '' else 'kosong: ' || p || '; ' end;
  end;

  begin
    perform public.catat_return(v_baris, 1,
      '[{"bahan_id":"00000000-0000-4000-8000-0000000000ff","jumlah":1,"tindakan":"stok"}]'::jsonb);
    msg := msg || 'bagian bahan palsu diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_bahan := p like '%Bahan tidak ditemukan di Daftar Bahan.%';
    msg := msg || case when ok_bahan then '' else 'bahan: ' || p || '; ' end;
  end;

  begin
    perform public.catat_return(v_baris, 1,
      '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":1,"tindakan":"bakar"}]'::jsonb);
    msg := msg || 'tindakan asing diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_tindakan := p like '%Tindakan bagian bahan tidak dikenal: bakar%';
    msg := msg || case when ok_tindakan then '' else 'tindakan: ' || p || '; ' end;
  end;

  begin
    perform public.catat_return(v_baris, 1,
      '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":0,"tindakan":"stok"}]'::jsonb);
    msg := msg || 'jumlah bagian nol diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_bagian := p like '%Jumlah bahan return harus lebih dari nol.%';
    msg := msg || case when ok_bagian then '' else 'bagian: ' || p || '; ' end;
  end;

  begin
    perform public.catat_return('00000000-0000-4000-8000-0000000000fe', 1,
      '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":1,"tindakan":"stok"}]'::jsonb);
    msg := msg || 'return tanpa baris kirim diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_kirim := p like '%Barang kiriman tidak ditemukan di Data Pengiriman.%';
    msg := msg || case when ok_kirim then '' else 'kirim: ' || p || '; ' end;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('52. return ditolak sebelum stok bergerak: sisa kirim, bahan, tindakan, jumlah, pengiriman',
          ok_sisa and ok_nol and ok_kosong and ok_bahan and ok_tindakan and ok_bagian and ok_kirim, msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('52. return ditolak sebelum stok bergerak: sisa kirim, bahan, tindakan, jumlah, pengiriman', false, 'galat: ' || sqlerrm);
end $$;

-- === 53. menghapus return mengembalikan stok persis dan menghapus rugi rejecknya ===

do $$
declare t1 numeric := -1; t2 numeric := -1; a1 numeric := -1; a2 numeric := -1;
        v_id uuid; n_rejeck int := -1; n_bagian int := -1; n_return int := -1; msg text := '';
begin
  select kuantitas into t1 from public.bahan where id = '00000000-0000-4000-8000-000000000061';
  select kuantitas into t2 from public.bahan where id = '00000000-0000-4000-8000-000000000062';
  select id into v_id from public.return_barang order by dibuat_pada desc limit 1;

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.hapus_return(v_id);
  begin
    perform public.hapus_return(v_id);
    msg := msg || 'hapus dua kali diterima; ';
  exception when raise_exception then
    msg := msg || case when sqlerrm like '%Catatan return tidak ditemukan.%' then '' else 'hapus lagi: ' || sqlerrm || '; ' end;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas into a1 from public.bahan where id = '00000000-0000-4000-8000-000000000061';
  select kuantitas into a2 from public.bahan where id = '00000000-0000-4000-8000-000000000062';
  select count(*) into n_rejeck from public.rejeck_bahan where bahan_id = '00000000-0000-4000-8000-000000000062';
  select count(*) into n_bagian from public.return_bagian where return_id = v_id;
  select count(*) into n_return from public.return_barang where id = v_id;

  insert into uji (nama, lulus, catatan)
  values ('53. hapus return: stok kembali persis, rugi rejecknya ikut hilang',
          a1 = t1 - 2 and a2 = t2 and n_rejeck = 0 and n_bagian = 0 and n_return = 0,
          'triplek=' || t1 || '->' || a1 || ', stiker=' || t2 || '->' || a2 || ', rejeck=' || n_rejeck
          || ', bagian=' || n_bagian || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('53. hapus return: stok kembali persis, rugi rejecknya ikut hilang', false, 'galat: ' || sqlerrm);
end $$;

-- === 54. catatan rejeck turunan return dan baris kirim yang sudah di-return terkunci ===

do $$
declare v public.return_barang; v_kop uuid; v_baris uuid; v_lain uuid; r_id uuid;
        ok_ubah boolean := false; ok_hapus boolean := false;
        ok_jumlah boolean := false; ok_hapus_baris boolean := false; ok_hapus_hari boolean := false;
        ok_boleh boolean := false; n_baris int := -1; p text := ''; msg text := '';
begin
  select b.id, b.pengiriman_id into v_baris, v_kop
    from public.pengiriman_barang b
    join public.pengiriman k on k.id = b.pengiriman_id
   where k.tanggal = date '2026-11-05' and b.pembeli = 'Bu Rina';
  select b.id into v_lain
    from public.pengiriman_barang b
    join public.pengiriman k on k.id = b.pengiriman_id
   where k.tanggal = date '2026-11-05' and b.pembeli = 'Pak Dion';

  update public.bahan set kuantitas = 500 where id = '00000000-0000-4000-8000-000000000062';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v := public.catat_return(v_baris, 3,
    '[{"bahan_id":"00000000-0000-4000-8000-000000000062","jumlah":2,"tindakan":"buang"}]'::jsonb);
  select rejeck_id into r_id from public.return_bagian where return_id = v.id;

  begin
    perform public.ubah_rejeck(r_id, p_jumlah => 5);
    msg := msg || 'rejeck return bisa diubah; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_ubah := p like '%bagian dari Data Return%';
    msg := msg || case when ok_ubah then '' else 'ubah rejeck: ' || p || '; ' end;
  end;

  begin
    perform public.hapus_rejeck(r_id);
    msg := msg || 'rejeck return bisa dihapus; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_hapus := p like '%bagian dari Data Return%';
    msg := msg || case when ok_hapus then '' else 'hapus rejeck: ' || p || '; ' end;
  end;

  -- Menurunkan jumlah baris yang sudah di-return membuat hitungan "berapa yang balik" tidak
  -- nyambung lagi dengan catatannya, jadi seluruh daftar hari itu ikut batal.
  begin
    perform public.ubah_pengiriman(v_kop, date '2026-11-05', jsonb_build_array(
      jsonb_build_object('id', v_baris, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 10, 'pembeli', 'Bu Rina',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 3),
      jsonb_build_object('id', v_lain, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Pak Dion',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2)));
    msg := msg || 'baris yang di-return bisa diubah; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_jumlah := p like '%sudah punya catatan return%';
    msg := msg || case when ok_jumlah then '' else 'ubah baris: ' || p || '; ' end;
  end;

  begin
    perform public.ubah_pengiriman(v_kop, date '2026-11-05', jsonb_build_array(
      jsonb_build_object('id', v_lain, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Pak Dion',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2)));
    msg := msg || 'baris yang di-return bisa dihapus; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_hapus_baris := p like '%sudah punya catatan return%';
    msg := msg || case when ok_hapus_baris then '' else 'hapus baris: ' || p || '; ' end;
  end;

  begin
    perform public.hapus_pengiriman(v_kop);
    msg := msg || 'hari yang di-return bisa dihapus; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_hapus_hari := p like '%sudah punya catatan return%';
    msg := msg || case when ok_hapus_hari then '' else 'hapus hari: ' || p || '; ' end;
  end;

  -- Setelah catatannya dihapus, hari itu jadi catatan biasa lagi: boleh dikoreksi.
  perform public.hapus_return(v.id);
  begin
    perform public.ubah_pengiriman(v_kop, date '2026-11-05', jsonb_build_array(
      jsonb_build_object('id', v_baris, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 19, 'pembeli', 'Bu Rina',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 3),
      jsonb_build_object('id', v_lain, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Pak Dion',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2)));
    select count(*) into n_baris from public.pengiriman_barang
     where pengiriman_id = v_kop and jumlah = 19;
    ok_boleh := n_baris = 1;
    perform public.ubah_pengiriman(v_kop, date '2026-11-05', jsonb_build_array(
      jsonb_build_object('id', v_baris, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 20, 'pembeli', 'Bu Rina',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 3),
      jsonb_build_object('id', v_lain, 'template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Pak Dion',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2)));
  exception when others then
    msg := msg || 'koreksi setelah return hilang: ' || sqlerrm || '; ';
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('54. rejeck turunan return dan baris kirim yang sudah di-return tidak bisa diubah dari layar lain',
          ok_ubah and ok_hapus and ok_jumlah and ok_hapus_baris and ok_hapus_hari and ok_boleh,
          'baris 19=' || n_baris || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('54. rejeck turunan return dan baris kirim yang sudah di-return tidak bisa diubah dari layar lain',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 55. satu hari kirim hanya lahir lewat fungsi, return tidak bisa ditulis langsung ===

do $$
declare ok_kop boolean := false; ok_baris boolean := false; ok_tulis boolean := false;
        ok_anon boolean := false; ok_anon_baris boolean := false; ok_tanpa_akun boolean := false;
        ok_baca boolean := false; v_baris uuid; v_kop uuid; msg text := ''; n int := 0;
begin
  select b.id, b.pengiriman_id into v_baris, v_kop
    from public.pengiriman_barang b
    join public.pengiriman k on k.id = b.pengiriman_id
   where k.tanggal = date '2026-11-05' and b.pembeli = 'Bu Rina';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.pengiriman (tanggal) values (date '2026-11-20');
    msg := msg || 'kop hari bisa ditulis langsung; ';
  exception when insufficient_privilege then
    ok_kop := true;
  when others then
    msg := msg || 'tulis kop: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah)
    values (v_kop, '00000000-0000-4000-8000-000000000071', 'Palsu', 1);
    msg := msg || 'baris kirim bisa ditulis langsung; ';
  exception when insufficient_privilege then
    ok_baris := true;
  when others then
    msg := msg || 'tulis baris: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    insert into public.return_barang (pengiriman_barang_id, jumlah) values (v_baris, 1);
    msg := msg || 'return bisa ditulis langsung; ';
  exception when insufficient_privilege then
    ok_tulis := true;
  when others then
    msg := msg || 'tulis return: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role anon;
    select count(*) into n from public.pengiriman;
    msg := msg || 'anon bisa membaca pengiriman; ';
  exception when insufficient_privilege then
    ok_anon := true;
  when others then
    msg := msg || 'anon kirim: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role anon;
    select count(*) into n from public.pengiriman_barang;
    msg := msg || 'anon bisa membaca baris kirim; ';
  exception when insufficient_privilege then
    ok_anon_baris := true;
  when others then
    msg := msg || 'anon baris: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{}';
    perform public.catat_pengiriman(date '2026-11-21',
      '[{"template_id":"00000000-0000-4000-8000-000000000071","jumlah":1,"pembeli":""}]'::jsonb);
    msg := msg || 'catat kirim tanpa akun; ';
  exception when raise_exception then
    ok_tanpa_akun := sqlerrm like '%butuh akun yang login%';
    msg := msg || case when ok_tanpa_akun then '' else 'tanpa akun: ' || sqlerrm || '; ' end;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    select count(*) into n from public.return_barang;
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    ok_baca := n >= 0;
  exception when others then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    msg := msg || 'baca return: ' || sqlerrm || '; ';
  end;

  insert into uji (nama, lulus, catatan)
  values ('55. hari kirim dan return hanya lahir lewat fungsi, daftar kirim tertutup untuk anon',
          ok_kop and ok_baris and ok_tulis and ok_anon and ok_anon_baris and ok_tanpa_akun and ok_baca,
          msg || 'baris return=' || n);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('55. hari kirim dan return hanya lahir lewat fungsi, daftar kirim tertutup untuk anon',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 56. bahan packing punya tabel sendiri dan Kategori Kemasan tidak dobel ===

do $$
declare ok_kode boolean := false; ok_negatif boolean := false; ok_pisah boolean := false;
        n_packing int := 0; msg text := '';
begin
  insert into public.kategori_packing (nama) values ('Dus'), ('Lakban');
  insert into public.packing (kategori, nama, kode, satuan, harga, kuantitas)
  values ('Dus', 'Dus M 30x20x15', 'PKG-UJI-01', 'buah', 2500, 100),
         ('Lakban', 'Lakban 2 inch', 'PKG-UJI-02', 'roll', 9500, 18);

  begin
    insert into public.packing (kategori, nama, kode) values ('Dus', 'Kode kembar', 'PKG-UJI-01');
    msg := msg || 'kode packing kembar diterima; ';
  exception when unique_violation then ok_kode := true;
  end;

  begin
    update public.packing set kuantitas = -1 where kode = 'PKG-UJI-02';
    msg := msg || 'stok packing minus diterima; ';
  exception when check_violation then ok_negatif := true;
  end;

  -- Dua baris baru di atas bekal uji yang sudah ada: jumlahnya dihitung per kode supaya tidak
  -- terbawa oleh data contoh lain.
  select count(*) into n_packing from public.packing where kode in ('PKG-UJI-01', 'PKG-UJI-02');
  ok_pisah := n_packing = 2
    and not exists (select 1 from public.bahan where lower(kategori) = 'kemasan')
    and not exists (select 1 from public.kategori_bahan where lower(nama) = 'kemasan');

  insert into uji (nama, lulus, catatan)
  values ('56. bahan packing punya tabel sendiri, kode unik, stok tidak boleh minus, dan Kemasan hilang dari bahan',
          ok_kode and ok_negatif and ok_pisah, msg || 'packing=' || n_packing);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('56. bahan packing punya tabel sendiri, kode unik, stok tidak boleh minus, dan Kemasan hilang dari bahan',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 57. daftar packing tertutup untuk anon, staff bisa mengisi lewat tab Input Bahan Packing ===

do $$
declare ok_anon boolean := false; ok_tulis boolean := false; msg text := ''; n numeric := 0;
begin
  begin
    set local role anon;
    select count(*) into n from public.packing;
    msg := msg || 'anon bisa membaca packing; ';
  exception when insufficient_privilege then
    ok_anon := true;
  when others then
    msg := msg || 'anon packing: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.packing (kategori, nama, kode, satuan, harga, kuantitas)
    values ('Dus', 'Dus L staff', 'PKG-UJI-03', 'buah', 3500, 10);
    update public.packing set kuantitas = 12.5 where kode = 'PKG-UJI-03';
    select kuantitas into n from public.packing where kode = 'PKG-UJI-03';
    delete from public.packing where kode = 'PKG-UJI-03';
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    ok_tulis := n = 12.5;
  exception when others then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    msg := msg || 'staff packing: ' || sqlerrm || '; ';
  end;

  insert into uji (nama, lulus, catatan)
  values ('57. daftar packing tertutup untuk anon dan bisa diisi staff lewat tab Input Bahan Packing',
          ok_anon and ok_tulis, msg || 'stok staff=' || n);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('57. daftar packing tertutup untuk anon dan bisa diisi staff lewat tab Input Bahan Packing',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 58. stok barang jadi diturunkan dari catatan, daftar kirim tidak boleh melewatinya ===

do $$
declare v public.v_barang_jadi; v_kop uuid; v_baris uuid;
        n_diproduksi int := 0; n_dikirim int := 0; sisa int := -1;
        n_anon int := 0;
        ok_view boolean := false; ok_anon boolean := false; ok_lebih boolean := false;
        ok_penuh boolean := false; ok_kosong boolean := false; ok_ubah boolean := false;
        ok_pemicu boolean := false; ok_balik boolean := false; p text := ''; msg text := '';
begin
  -- Angkanya dibaca dari catatan aslinya, bukan dari kolom stok: itulah yang sedang diuji.
  select coalesce(sum(jumlah), 0)::int into n_diproduksi
    from public.produksi where template_id = '00000000-0000-4000-8000-000000000071';
  select coalesce(sum(jumlah), 0)::int into n_dikirim
    from public.pengiriman_barang where template_id = '00000000-0000-4000-8000-000000000071';
  sisa := n_diproduksi - n_dikirim;

  select * into v from public.v_barang_jadi
   where template_id = '00000000-0000-4000-8000-000000000071';

  ok_view := v.diproduksi = n_diproduksi and v.dikirim = n_dikirim and v.stok = sisa
    and v.template_nama = 'Celengan Ka''bah'
    and (select count(*) from public.v_barang_jadi) = (select count(*) from public.template);

  begin
    set local role anon;
    select count(*) into n_anon from public.v_barang_jadi;
    msg := msg || 'anon bisa membaca stok barang jadi; ';
  exception when insufficient_privilege then
    ok_anon := true;
  when others then
    msg := msg || 'anon view: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    perform public.catat_pengiriman(date '2026-11-07', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', sisa + 1, 'pembeli', 'Uji Stok',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1',
                         'jumlah_paket', ceil((sisa + 1)::numeric / 7)::int)));
    msg := msg || 'kirim di atas stok diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_lebih := p like '%tinggal ' || fun.angka_id(sisa::numeric)
      || ', tidak cukup untuk mengirim ' || fun.angka_id((sisa + 1)::numeric) || ' buah%';
    msg := msg || case when ok_lebih then '' else 'lebih: ' || p || '; ' end;
  end;

  -- Mengirim tepat seluruh sisa boleh, tapi begitu habis pengiriman berikutnya ikut ditolak:
  -- dua hari tidak bisa saling menembus stok yang sama.
  begin
    select (public.catat_pengiriman(date '2026-11-07', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', sisa, 'pembeli', 'Uji Stok',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1',
                         'jumlah_paket', ceil(sisa::numeric / 7)::int)))).id into v_kop;
    select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kop;
    ok_penuh := v_kop is not null and v_baris is not null;

    begin
      perform public.catat_pengiriman(date '2026-11-08', jsonb_build_array(
        jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                           'jumlah', 1, 'pembeli', 'Uji Stok',
                           'paket_id', '00000000-0000-4000-8000-0000000000a2', 'jumlah_paket', 1)));
      msg := msg || 'kirim saat stok habis diterima; ';
    exception when raise_exception then
      p := sqlerrm;
      ok_kosong := p like '%tinggal 0, tidak cukup untuk mengirim 1 buah%';
      msg := msg || case when ok_kosong then '' else 'kosong: ' || p || '; ' end;
    end;

    begin
      perform public.ubah_pengiriman(v_kop, date '2026-11-07', jsonb_build_array(
        jsonb_build_object('id', v_baris, 'template_id', '00000000-0000-4000-8000-000000000071',
                           'jumlah', sisa + 5, 'pembeli', 'Uji Stok',
                           'paket_id', '00000000-0000-4000-8000-0000000000a1',
                           'jumlah_paket', ceil((sisa + 5)::numeric / 7)::int)));
      msg := msg || 'koreksi di atas stok diterima; ';
    exception when raise_exception then
      p := sqlerrm;
      ok_ubah := p like '%tidak cukup untuk mengirim ' || fun.angka_id((sisa + 5)::numeric) || ' buah%';
      msg := msg || case when ok_ubah then '' else 'ubah: ' || p || '; ' end;
    end;
  exception when others then
    msg := msg || 'kirim penuh: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Pemicunya berdiri di baris barang, bukan cuma di fungsi: kalau ada jalan lain yang
  -- menyelipkan baris, angka yang melewati sisa stok tetap tidak bisa masuk.
  begin
    insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah)
    values (v_kop, '00000000-0000-4000-8000-000000000071', 'Celengan Ka''bah', 1);
    msg := msg || 'baris di atas stok bisa diselundupkan; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_pemicu := p like '%tinggal 0, tidak cukup untuk mengirim 1 buah%';
    msg := msg || case when ok_pemicu then '' else 'pemicu: ' || p || '; ' end;
  end;

  delete from public.pengiriman where id = v_kop;

  select stok into n_dikirim from public.v_barang_jadi
   where template_id = '00000000-0000-4000-8000-000000000071';
  ok_balik := n_dikirim = sisa;

  insert into uji (nama, lulus, catatan)
  values ('58. stok barang jadi = produksi dikurangi daftar kirim, dan kirim dijaga tidak minus',
          ok_view and ok_anon and ok_lebih and ok_penuh and ok_kosong and ok_ubah and ok_pemicu and ok_balik,
          'produksi=' || n_diproduksi || ', kirim=' || n_dikirim || ', sisa=' || sisa
          || ', view=' || ok_view || ', anon=' || ok_anon || ', lebih=' || ok_lebih
          || ', penuh=' || ok_penuh || ', kosong=' || ok_kosong || ', ubah=' || ok_ubah
          || ', pemicu=' || ok_pemicu || ', balik=' || ok_balik || ' | ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('58. stok barang jadi = produksi dikurangi daftar kirim, dan kirim dijaga tidak minus',
          false, 'galat: ' || sqlerrm || ' | ' || msg);
end $$;

-- === 59. format paket: nama unik, muat wajib, bagiannya tidak boleh dobel ===

do $$
declare ok_nama boolean := false; ok_muat boolean := false; ok_tanpa_muat boolean := false;
        ok_bagian boolean := false; ok_nol boolean := false; ok_staff boolean := false;
        ok_anon boolean := false; ok_pakai boolean := false;
        v_paket uuid := '00000000-0000-4000-8000-0000000000a7';
        v_paket_staff uuid := '00000000-0000-4000-8000-0000000000a8';
        n int := 0; v_muat text := ''; msg text := '';
begin
  begin
    insert into public.template_packing (nama, muat) values ('paket l uji', 5);
    msg := msg || 'nama paket kembar diterima; ';
  exception when unique_violation then ok_nama := true;
  end;

  begin
    insert into public.template_packing (nama, muat) values ('Paket Muat Nol', 0);
    msg := msg || 'muat nol diterima; ';
  exception when check_violation then ok_muat := true;
  end;

  begin
    insert into public.template_packing (nama) values ('Paket Tanpa Muat');
    msg := msg || 'muat kosong diterima; ';
  exception when not_null_violation then ok_tanpa_muat := true;
  end;

  insert into public.template_packing (id, nama, muat) values (v_paket, 'Paket Uji 59', 3);
  insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
    values (v_paket, '00000000-0000-4000-8000-000000000081', 1, 1);

  begin
    insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
      values (v_paket, '00000000-0000-4000-8000-000000000081', 2, 2);
    msg := msg || 'bahan packing kembar dalam satu paket diterima; ';
  exception when unique_violation then ok_bagian := true;
  end;

  begin
    insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
      values (v_paket, '00000000-0000-4000-8000-000000000082', 0, 3);
    msg := msg || 'pemakaian nol diterima; ';
  exception when check_violation then ok_nol := true;
  end;

  -- Tiap akun merakit format paketnya sendiri; format milik admin tidak ikut tersentuh.
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
    insert into public.template_packing (id, nama, muat) values (v_paket_staff, 'Paket Staf 59', 3);
    insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
      values (v_paket_staff, '00000000-0000-4000-8000-000000000083', 0.5, 1);
    update public.template_packing set muat = 4 where id = v_paket_staff;
    select count(*) into n from public.template_packing_bagian where paket_id = v_paket_staff;
    select muat::text into v_muat from public.template_packing where id = v_paket_staff;
    delete from public.template_packing_bagian where paket_id = v_paket_staff;
    delete from public.template_packing where id = v_paket_staff;
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    ok_staff := n = 1 and v_muat = '4';
  exception when others then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    msg := msg || 'staff paket: ' || sqlerrm || '; ';
  end;

  begin
    set local role anon;
    select count(*) into n from public.template_packing;
    msg := msg || 'anon bisa membaca format paket; ';
  exception when insufficient_privilege then
    ok_anon := true;
  when others then
    msg := msg || 'anon paket: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Format paket yang sudah dipakai baris kirim (hari uji 50) tidak bisa dihapus.
  begin
    delete from public.template_packing where id = '00000000-0000-4000-8000-0000000000a1';
    msg := msg || 'format paket yang dipakai bisa dihapus; ';
  exception when others then
    -- RESTRICT punya sqlstate sendiri yang beda antar versi Postgres, jadi pesannya yang dipakai.
    ok_pakai := sqlerrm like '%RESTRICT%' or sqlerrm like '%foreign key%';
    msg := msg || case when ok_pakai then '' else 'hapus paket: ' || sqlerrm || '; ' end;
  end;

  delete from public.template_packing where id = v_paket;

  insert into uji (nama, lulus, catatan)
  values ('59. format paket punya nama unik, muat wajib diisi, bagiannya tidak dobel dan terlindungi',
          ok_nama and ok_muat and ok_tanpa_muat and ok_bagian and ok_nol and ok_staff and ok_anon and ok_pakai,
          'nama=' || ok_nama || ', muat=' || ok_muat || ', tanpa muat=' || ok_tanpa_muat
          || ', bagian=' || ok_bagian || ', nol=' || ok_nol || ', staff=' || ok_staff
          || ', anon=' || ok_anon || ', terpakai=' || ok_pakai || ' | ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('59. format paket punya nama unik, muat wajib diisi, bagiannya tidak dobel dan terlindungi',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 60. muatan paket: satu Dus L muat 7, jadi 8 barang berarti 2 dus ===

do $$
declare v public.pengiriman; v_baris uuid; v_lama uuid; v_ke int := 0;
        ok_muat boolean := false; ok_kurang boolean := false; ok_tanpa boolean := false;
        ok_palsu boolean := false; ok_simpan boolean := false; ok_warisan boolean := false;
        l numeric := -1; lb numeric := -1; l2 numeric := -1; lb2 numeric := -1;
        msg text := ''; p text := '';
begin
  update public.packing set kuantitas = 40 where id = '00000000-0000-4000-8000-000000000081';
  update public.packing set kuantitas = 30 where id = '00000000-0000-4000-8000-000000000082';
  update public.packing set kuantitas = 10 where id = '00000000-0000-4000-8000-000000000083';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Kejadian di lapangan: satu alamat beli 8 barang, Dus L cuma muat 7. Yang muncul di layar
  -- adalah berapa dus yang paling sedikit harus dipakai.
  begin
    perform public.catat_pengiriman(date '2026-11-10', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Uji Muat',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 1)));
    msg := msg || 'melebihi muatan diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_muat := p like '%muat 7 barang%' and p like '%butuh paling sedikit 2 paket%';
    msg := msg || case when ok_muat then '' else 'muat: ' || p || '; ' end;
  end;

  -- Jumlah paket tidak ditulis sama dengan menulis 1: tetap ditolak, tetap dengan hitungannya.
  begin
    perform public.catat_pengiriman(date '2026-11-10', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Uji Muat',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1')));
    msg := msg || 'jumlah paket kosong diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_kurang := p like '%butuh paling sedikit 2 paket%';
    msg := msg || case when ok_kurang then '' else 'kosong: ' || p || '; ' end;
  end;

  -- Baris baru wajib punya format paket, kalau tidak stok packing tidak pernah berkurang.
  begin
    perform public.catat_pengiriman(date '2026-11-10', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Uji Muat')));
    msg := msg || 'baris baru tanpa format paket diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_tanpa := p like '%Format paket untuk barang "Celengan Ka''bah" belum dipilih%';
    msg := msg || case when ok_tanpa then '' else 'tanpa paket: ' || p || '; ' end;
  end;

  begin
    perform public.catat_pengiriman(date '2026-11-10', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 8, 'pembeli', 'Uji Muat',
                         'paket_id', '00000000-0000-4000-8000-0000000000fe', 'jumlah_paket', 2)));
    msg := msg || 'format paket palsu diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_palsu := p like '%Format paket tidak ditemukan di menu Format Paket%';
    msg := msg || case when ok_palsu then '' else 'palsu: ' || p || '; ' end;
  end;

  v := public.catat_pengiriman(date '2026-11-10', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 8, 'pembeli', 'Uji Muat',
                       'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2)));
  select b.id, b.jumlah_paket into v_baris, v_ke from public.pengiriman_barang b where b.pembeli = 'Uji Muat';
  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_simpan := v.id is not null and v_ke = 2 and l = 38 and lb = 9.5;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Baris lama (sebelum ada format paket) tidak pernah memotong stok packing. Memperbaiki hari
  -- itu tidak boleh memaksanya memilih paket sekarang dan memotong stok untuk kejadian lama.
  insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah, pembeli, urutan)
    values (v.id, '00000000-0000-4000-8000-000000000071', 'Celengan Ka''bah', 1, 'Warisan', 2);
  select b.id into v_lama from public.pengiriman_barang b where b.pembeli = 'Warisan';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.ubah_pengiriman(v.id, date '2026-11-10', jsonb_build_array(
    jsonb_build_object('id', v_baris, 'template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 8, 'pembeli', 'Uji Muat',
                       'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2),
    jsonb_build_object('id', v_lama, 'template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 1, 'pembeli', 'Warisan')));
  select kuantitas into l2 from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into lb2 from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_warisan := (select b.paket_id is null from public.pengiriman_barang b where b.id = v_lama)
    and l2 = 38 and lb2 = 9.5;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  delete from public.pengiriman where id = v.id;

  insert into uji (nama, lulus, catatan)
  values ('60. muatan paket dijaga: 8 barang dengan dus muat 7 butuh 2 paket dan baris lama tidak dipaksa',
          ok_muat and ok_kurang and ok_tanpa and ok_palsu and ok_simpan and ok_warisan,
          'muat=' || ok_muat || ', kurang=' || ok_kurang || ', tanpa=' || ok_tanpa
          || ', palsu=' || ok_palsu || ', simpan=' || ok_simpan || ', warisan=' || ok_warisan
          || ' | dus=' || l || '->' || l2 || ', lakban=' || lb || '->' || lb2 || ' | ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('60. muatan paket dijaga: 8 barang dengan dus muat 7 butuh 2 paket dan baris lama tidak dipaksa',
          false, 'galat: ' || sqlerrm || ' | ' || msg);
end $$;

-- === 61. stok packing dipotong saat kirim, ikut berubah saat diperbaiki, kembali saat hari dihapus ===

do $$
declare v public.pengiriman; r public.return_barang;
        v_a uuid; v_b uuid; v_c uuid;
        n_b int := -1;
        awal_l numeric := -1; awal_m numeric := -1; awal_lb numeric := -1;
        l numeric := -1; m numeric := -1; lb numeric := -1;
        ok_potong boolean := false; ok_ubah boolean := false; ok_dobel boolean := false;
        ok_return boolean := false; ok_hapus boolean := false; msg text := '';
begin
  update public.packing set kuantitas = 40 where id = '00000000-0000-4000-8000-000000000081';
  update public.packing set kuantitas = 30 where id = '00000000-0000-4000-8000-000000000082';
  update public.packing set kuantitas = 10 where id = '00000000-0000-4000-8000-000000000083';
  select kuantitas into awal_l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into awal_m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into awal_lb from public.packing where id = '00000000-0000-4000-8000-000000000083';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Seharian: 14 buah naik 2 paket L, 8 buah naik 2 paket M. Pemakaian lakban sengaja pecahan.
  v := public.catat_pengiriman(date '2026-11-11', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 14, 'pembeli', 'Bu Rina',
                       'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2),
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 8, 'pembeli', 'Pak Dion',
                       'paket_id', '00000000-0000-4000-8000-0000000000a2', 'jumlah_paket', 2)));
  select b.id into v_a from public.pengiriman_barang b where b.pengiriman_id = v.id and b.pembeli = 'Bu Rina';
  select b.id into v_b from public.pengiriman_barang b where b.pengiriman_id = v.id and b.pembeli = 'Pak Dion';

  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_potong := l = 38 and m = 28 and lb = 9.1;

  -- Daftar baru = kondisi akhir yang diinginkan: dus L tinggal 1 paket, dus M hilang, satu
  -- barang baru masuk. Yang dipotong adalah selisihnya, bukan angka yang ditumpuk.
  perform public.ubah_pengiriman(v.id, date '2026-11-11', jsonb_build_array(
    jsonb_build_object('id', v_a, 'template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 7, 'pembeli', 'Bu Rina',
                       'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 1),
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 4, 'pembeli', 'Toko Ceria',
                       'paket_id', '00000000-0000-4000-8000-0000000000a2', 'jumlah_paket', 1)));
  select b.id into v_c from public.pengiriman_barang b where b.pengiriman_id = v.id and b.pembeli = 'Toko Ceria';
  select count(*) into n_b from public.pengiriman_barang b where b.id = v_b;

  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_ubah := v_a is not null and n_b = 0 and v_c is not null
    and l = 39 and m = 29 and lb = 9.55;
  msg := msg || 'ubah ' || l || '/' || m || '/' || lb || ' (baris lama ' || n_b || '); ';

  -- Menyimpan daftar yang persis sama tidak boleh memotong stok dua kali.
  perform public.ubah_pengiriman(v.id, date '2026-11-11', jsonb_build_array(
    jsonb_build_object('id', v_a, 'template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 7, 'pembeli', 'Bu Rina',
                       'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 1),
    jsonb_build_object('id', v_c, 'template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 4, 'pembeli', 'Toko Ceria',
                       'paket_id', '00000000-0000-4000-8000-0000000000a2', 'jumlah_paket', 1)));

  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_dobel := l = 39 and m = 29 and lb = 9.55;
  msg := msg || 'dobel ' || l || '/' || m || '/' || lb || '; ';

  -- Barang yang balik membawa bagian yang bisa dipakai lagi, tetapi dus dan lakban yang dibuka
  -- tidak kembali lagi ke rak — jadi stok packing dibiarkan apa adanya.
  r := public.catat_return(v_a, 1,
    '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":1,"tindakan":"stok"}]'::jsonb,
    date '2026-11-11', 'uji packing');
  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_return := l = 39 and m = 29 and lb = 9.55;
  perform public.hapus_return(r.id);

  -- Menghapus seharian, termasuk baris yang baru masuk, mengembalikan semuanya persis.
  perform public.hapus_pengiriman(v.id);
  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  ok_hapus := l = awal_l and m = awal_m and lb = awal_lb;

  insert into uji (nama, lulus, catatan)
  values ('61. stok packing dipotong saat kirim, disesuaikan saat diperbaiki, dan kembali saat hari dihapus',
          ok_potong and ok_ubah and ok_dobel and ok_return and ok_hapus,
          'potong=' || ok_potong || ', ubah=' || ok_ubah || ', dobel=' || ok_dobel
          || ', return=' || ok_return || ', hapus=' || ok_hapus
          || ' | dus ' || awal_l || '/' || l || ', dus M ' || awal_m || '/' || m
          || ', lakban ' || awal_lb || '/' || lb || ' | ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('61. stok packing dipotong saat kirim, disesuaikan saat diperbaiki, dan kembali saat hari dihapus',
          false, 'galat: ' || sqlerrm || ' | ' || msg);
end $$;

-- === 62. bekal kirim kurang: seluruh daftar batal, tidak ada yang tinggal setengah ===

do $$
declare ok_tolak boolean := false; ok_bersih boolean := false;
        n_hari int := -1; l numeric := -1; m numeric := -1; lb numeric := -1;
        p text := ''; msg text := '';
begin
  update public.packing set kuantitas = 1 where id = '00000000-0000-4000-8000-000000000081';
  update public.packing set kuantitas = 30 where id = '00000000-0000-4000-8000-000000000082';
  update public.packing set kuantitas = 10 where id = '00000000-0000-4000-8000-000000000083';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Dua dus L dibutuhkan, stoknya cuma satu. Yang ditolak adalah seluruh daftar: Dus M dan
  -- lakban tidak boleh ikut kepotong untuk hari yang gagal.
  begin
    perform public.catat_pengiriman(date '2026-11-12', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 14, 'pembeli', 'Bu Rina',
                         'paket_id', '00000000-0000-4000-8000-0000000000a1', 'jumlah_paket', 2),
      jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                         'jumlah', 4, 'pembeli', 'Toko Ceria',
                         'paket_id', '00000000-0000-4000-8000-0000000000a2', 'jumlah_paket', 1)));
    msg := msg || 'daftar tanpa bekal cukup diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    ok_tolak := p like '%Stok bahan packing "Dus L Uji" tinggal 1, tidak cukup untuk memakai 2 buah%';
    msg := msg || case when ok_tolak then '' else 'tolak: ' || p || '; ' end;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select count(*) into n_hari from public.pengiriman where tanggal = date '2026-11-12';
  select kuantitas into l from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into m from public.packing where id = '00000000-0000-4000-8000-000000000082';
  select kuantitas into lb from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_bersih := n_hari = 0 and l = 1 and m = 30 and lb = 10;

  insert into uji (nama, lulus, catatan)
  values ('62. bekal kirim kurang ditolak seluruhnya tanpa menyisakan hari atau stok yang setengah',
          ok_tolak and ok_bersih,
          'tolak=' || ok_tolak || ', bersih=' || ok_bersih || ' | hari=' || n_hari
          || ', dus=' || l || ', dus M=' || m || ', lakban=' || lb || ' | ' || p || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('62. bekal kirim kurang ditolak seluruhnya tanpa menyisakan hari atau stok yang setengah',
          false, 'galat: ' || sqlerrm || ' | ' || msg);
end $$;

-- === bersihkan data contoh (sebelum laporan, supaya paste ulang selalu mulai bersih) ===
-- Urutannya penting: baris kirim lebih dulu, supaya pemicu pengembalian stok packing masih
-- menemukan bahan packing-nya, dan format paket lebih dulu dari daftar packingnya sendiri.

delete from public.return_bagian;
delete from public.return_barang;
delete from public.pengiriman_barang;
delete from public.pengiriman;
delete from public.template_packing_bagian;
delete from public.template_packing;
delete from public.packing;
delete from public.kategori_packing;
delete from public.rejeck_bahan;
delete from public.produksi;
delete from public.template;
delete from public.bahan where kode like 'BHN-UJI-%';
delete from public.kategori_bahan where nama in ('Kaleng', 'Kayu', 'Cetak', 'Bahan Baku');

delete from public.barang_harga where barang_id in ('00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054', '00000000-0000-4000-8000-000000000055');
delete from public.barang where id in ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054', '00000000-0000-4000-8000-000000000055', '00000000-0000-4000-8000-000000000056');

delete from public.mutasi where pembuat_id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034');
delete from public.barang_harga where barang_id = '00000000-0000-4000-8000-000000000021';
delete from public.barang where id in ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000025');
delete from public.lokasi where gudang_id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000005');
delete from public.gudang where id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000005');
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
       ', packing=' || (select count(*) from public.packing) ||
       ', kategori_bahan=' || (select count(*) from public.kategori_bahan) ||
       ', template=' || (select count(*) from public.template) ||
       ', produksi=' || (select count(*) from public.produksi) ||
       ', rejeck=' || (select count(*) from public.rejeck_bahan)
  from pg_temp.uji
 order by 1;
