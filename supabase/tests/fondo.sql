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

  -- Proses Barang 1: komposisinya bahan mentah, jadi jenisnya 'setengah'
  -- (aturan migrasi 0033: template 'jadi' tidak boleh berisi bahan langsung).
  insert into public.template (id, nama, jenis)
  values ('00000000-0000-4000-8000-000000000071', 'Celengan Ka''bah', 'setengah');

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
  -- Baris ini dulu harganya dikoreksi jadi 12.500 (uji 43). Mengembalikan stok lewat baris
  -- sekarang melahirkan lapisan baru dengan harga header, jadi harganya ditulis balik 10.000
  -- supaya seluruh isi gudang tetap satu harga seperti sebelum lapisan ada.
  update public.bahan set kuantitas = 10, harga = 10000 where id = '00000000-0000-4000-8000-000000000065';
  update public.lapisan_bahan set harga = 10000 where bahan_id = '00000000-0000-4000-8000-000000000065';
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
  -- Harga bahan ini dulu dikoreksi jadi 12.500 langsung di barisnya (uji 43); di model lapisan
  -- koreksi harga berlaku ke sisa stok, jadi lapisannya ikut ditulis 12.500.
  update public.lapisan_bahan set harga = 12500 where bahan_id = '00000000-0000-4000-8000-000000000065';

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
    -- Sejak aturan izin master, staff hanya boleh menambah. Ubah dan hapus baris yang sudah ada
    -- ditolak kebijakan tabel; permintaannya lewat permintaan izin (migrasi 0046).
    update public.packing set kuantitas = 12.5 where kode = 'PKG-UJI-03';
    delete from public.packing where kode = 'PKG-UJI-03';
    select kuantitas into n from public.packing where kode = 'PKG-UJI-03';
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    ok_tulis := coalesce(n = 10, false);
    delete from public.packing where kode = 'PKG-UJI-03';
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
    -- Bekal packing harus milik akun yang merakit paketnya; sejak 0027 tidak boleh menumpang
    -- bekal akun lain.
    insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas)
      values ('00000000-0000-4000-8000-0000000000a9', 'Dus', 'Dus Staf 59', 'PKG-UJI-59S', 'buah', 1000, 5);
    insert into public.template_packing (id, nama, muat) values (v_paket_staff, 'Paket Staf 59', 3);
    insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
      values (v_paket_staff, '00000000-0000-4000-8000-0000000000a9', 0.5, 1);
    -- Staff boleh merakit barunya, tetapi mengubah atau menghapus baris yang sudah ada tetap
    -- butuh master. Angkanya harus tidak bergerak.
    update public.template_packing set muat = 4 where id = v_paket_staff;
    delete from public.template_packing_bagian where paket_id = v_paket_staff;
    delete from public.template_packing where id = v_paket_staff;
    delete from public.packing where id = '00000000-0000-4000-8000-0000000000a9';
    select count(*) into n from public.template_packing_bagian where paket_id = v_paket_staff;
    select muat::text into v_muat from public.template_packing where id = v_paket_staff;
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    ok_staff := coalesce(n = 1 and v_muat = '3', false);
    delete from public.template_packing_bagian where paket_id = v_paket_staff;
    delete from public.template_packing where id = v_paket_staff;
    delete from public.packing where id = '00000000-0000-4000-8000-0000000000a9';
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
declare v public.pengiriman; v_tanpa public.pengiriman; v_baris uuid; v_lama uuid; v_ke int := 0;
        ok_muat boolean := false; ok_kurang boolean := false; ok_tanpa boolean := false;
        ok_palsu boolean := false; ok_simpan boolean := false; ok_warisan boolean := false;
        l numeric := -1; lb numeric := -1; l2 numeric := -1; lb2 numeric := -1;
        l_tanpa numeric := -1; lb_tanpa numeric := -1;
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

  -- Kiriman tanpa template paket tidak memotong stok packing.
  v_tanpa := public.catat_pengiriman(date '2026-11-10', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000071',
                       'jumlah', 1, 'pembeli', 'Uji Tanpa Paket')));
  select kuantitas into l_tanpa from public.packing where id = '00000000-0000-4000-8000-000000000081';
  select kuantitas into lb_tanpa from public.packing where id = '00000000-0000-4000-8000-000000000083';
  ok_tanpa := v_tanpa.id is not null and l_tanpa = 40 and lb_tanpa = 10;
  reset role;
  delete from public.pengiriman where id = v_tanpa.id;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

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
  values ('60. muatan paket dijaga: paket opsional, kapasitas, dan baris lama',
          ok_muat and ok_kurang and ok_tanpa and ok_palsu and ok_simpan and ok_warisan,
          'muat=' || ok_muat || ', kurang=' || ok_kurang || ', tanpa paket tanpa potong stok=' || ok_tanpa
          || ', palsu=' || ok_palsu || ', simpan=' || ok_simpan || ', warisan=' || ok_warisan
          || ' | dus=' || l_tanpa || '->' || l || '->' || l2
          || ', lakban=' || lb_tanpa || '->' || lb || '->' || lb2 || ' | ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('60. muatan paket dijaga: paket opsional, kapasitas, dan baris lama',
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

-- === 63. lapisan stok: yang lebih tua dipakai dulu, biaya tidak dirata-rata ===

do $$
declare v public.rejeck_bahan; sisa_a numeric := -1; sisa_b numeric := -1;
        sisa_a6 numeric := -1; sisa_b6 numeric := -1;
        stok_awal numeric := -1; harga_awal numeric := -1;
        stok_rejeck numeric := -1; harga_rejeck numeric := -1; n_rinci int := -1;
        stok_setelah numeric := -1; harga_setelah numeric := -1;
        sisa_akhir_a numeric := -1; sisa_akhir_b numeric := -1;
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-000000000068', 'Besi', 'Permen Mangga Lapis', 'BHN-UJI-18', 1000, 0, 'bungkus', 'piece', 0, 0);

  -- 10 bungkus harga 1.000 datang lebih dulu, 10 bungkus harga 2.000 menyusul.
  insert into public.lapisan_bahan (bahan_id, tanggal, jumlah_awal, sisa, harga) values
    ('00000000-0000-4000-8000-000000000068', date '2026-10-01', 10, 10, 1000),
    ('00000000-0000-4000-8000-000000000068', date '2026-10-02', 10, 10, 2000);
  perform fun.sinkron_bahan('00000000-0000-4000-8000-000000000068');

  select kuantitas, harga into stok_awal, harga_awal
    from public.bahan where id = '00000000-0000-4000-8000-000000000068';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Rejeck 12 bungkus: 10 dari lapisan 1.000, 2 dari lapisan 2.000 — rugi 14.000, bukan 12 x 1.500.
  v := public.catat_rejeck('00000000-0000-4000-8000-000000000068', p_jumlah => 12, p_alasan => 'basi');
  n_rinci := jsonb_array_length(v.lapisan_rinci);

  select sisa into sisa_a from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000068' and tanggal = date '2026-10-01';
  select sisa into sisa_b from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000068' and tanggal = date '2026-10-02';
  select kuantitas, harga into stok_rejeck, harga_rejeck
    from public.bahan where id = '00000000-0000-4000-8000-000000000068';

  -- Dikoreksi jadi 6 bungkus: 10 + 2 dilepas lagi, 6 diambil dari lapisan tertua.
  v := public.ubah_rejeck(v.id, p_jumlah => 6);
  select sisa into sisa_a6 from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000068' and tanggal = date '2026-10-01';
  select sisa into sisa_b6 from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000068' and tanggal = date '2026-10-02';

  -- Dihapus: seluruh 6 bungkus kembali ke lapisan asalnya masing-masing.
  perform public.hapus_rejeck(v.id);
  select kuantitas, harga into stok_setelah, harga_setelah
    from public.bahan where id = '00000000-0000-4000-8000-000000000068';
  select sisa into sisa_akhir_a from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000068' and tanggal = date '2026-10-01';
  select sisa into sisa_akhir_b from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000068' and tanggal = date '2026-10-02';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('63. lapisan tertua dipakai dulu, biaya rejeck mengikuti lapisan yang keluar',
          stok_awal = 20 and harga_awal = 1000
          and v.jumlah = 6 and v.rugi = 6000 and v.harga = 1000 and n_rinci = 2
          and stok_rejeck = 8 and harga_rejeck = 2000
          and sisa_a6 = 4 and sisa_b6 = 10
          and stok_setelah = 20 and harga_setelah = 1000
          and sisa_akhir_a = 10 and sisa_akhir_b = 10,
          'awal=' || stok_awal || '@' || harga_awal || ', rinci=' || n_rinci
          || ', sisa 12=' || sisa_a || '/' || sisa_b || ' stok=' || stok_rejeck || '@' || harga_rejeck
          || ', ubah rugi=' || v.rugi || ', sisa 6=' || sisa_a6 || '/' || sisa_b6
          || ', akhir=' || stok_setelah || '@' || harga_setelah
          || ', sisa akhir=' || sisa_akhir_a || '/' || sisa_akhir_b);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('63. lapisan tertua dipakai dulu, biaya rejeck mengikuti lapisan yang keluar', false, 'galat: ' || sqlerrm);
end $$;

-- === 64. tambah stok membuat lapisan baru, bukan harga rata-rata ===

do $$
declare b public.bahan; v public.rejeck_bahan; n_lapis int := -1;
        stok_rejeck numeric := -1; harga_rejeck numeric := -1;
        stok_akhir numeric := -1; harga_akhir numeric := -1;
        ok_nol boolean := false; ok_minus boolean := false; ok_anon boolean := false;
        pesan text := '';
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-000000000069', 'Besi', 'Permen Jeruk Lapis', 'BHN-UJI-19', 1000, 10, 'bungkus', 'piece', 0, 0);

  -- Dua lapisan dalam satu transaksi berbagi now() dan id acak, jadi urutan tua-muda
  -- dipastikan lewat dibuat_pada sebelum tambah stok memilih harga yang tampil.
  update public.lapisan_bahan set dibuat_pada = now() - interval '1 minute'
   where bahan_id = '00000000-0000-4000-8000-000000000069';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  b := public.tambah_stok_bahan('00000000-0000-4000-8000-000000000069', 10, 2000);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Dua lapisan lahir di transaksi yang sama; tanggalnya dipisah supaya urutan tua-muda pasti.
  update public.lapisan_bahan set tanggal = date '2026-10-01'
   where bahan_id = '00000000-0000-4000-8000-000000000069' and harga = 1000;
  update public.lapisan_bahan set tanggal = date '2026-10-02'
   where bahan_id = '00000000-0000-4000-8000-000000000069' and harga = 2000;
  perform fun.sinkron_bahan('00000000-0000-4000-8000-000000000069');

  select count(*) into n_lapis from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-000000000069';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    perform public.tambah_stok_bahan('00000000-0000-4000-8000-000000000069', 0, 3000);
    pesan := pesan || 'jumlah nol diterima; ';
  exception when raise_exception then
    ok_nol := sqlerrm like '%Jumlah barang datang harus lebih dari nol%';
  end;

  begin
    perform public.tambah_stok_bahan('00000000-0000-4000-8000-000000000069', 1, -5);
    pesan := pesan || 'harga minus diterima; ';
  exception when raise_exception then
    ok_minus := sqlerrm like '%Harga beli tidak boleh minus%';
  end;

  v := public.catat_rejeck('00000000-0000-4000-8000-000000000069', p_jumlah => 12);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas, harga into stok_rejeck, harga_rejeck
    from public.bahan where id = '00000000-0000-4000-8000-000000000069';

  begin
    set local role anon;
    perform public.tambah_stok_bahan('00000000-0000-4000-8000-000000000069', 1, 100);
    pesan := pesan || 'anon bisa menambah stok; ';
  exception when insufficient_privilege then
    ok_anon := true;
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.hapus_rejeck(v.id);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas, harga into stok_akhir, harga_akhir
    from public.bahan where id = '00000000-0000-4000-8000-000000000069';

  insert into uji (nama, lulus, catatan)
  values ('64. tambah stok melahirkan lapisan baru dan harga yang tampil ikut lapisan tertua',
          b.kuantitas = 20 and b.harga = 1000 and n_lapis = 2
          and v.rugi = 14000 and v.harga = 1166.67
          and stok_rejeck = 8 and harga_rejeck = 2000
          and stok_akhir = 20 and harga_akhir = 1000
          and ok_nol and ok_minus and ok_anon,
          'sesudah tambah=' || b.kuantitas || '@' || b.harga || ', lapisan=' || n_lapis
          || ', rejeck 12 rugi=' || v.rugi || '@' || v.harga
          || ', sisa=' || stok_rejeck || '@' || harga_rejeck
          || ', sesudah hapus=' || stok_akhir || '@' || harga_akhir
          || ', nol=' || ok_nol || ', minus=' || ok_minus || ', anon=' || ok_anon || ' ' || pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('64. tambah stok melahirkan lapisan baru dan harga yang tampil ikut lapisan tertua', false, 'galat: ' || sqlerrm);
end $$;

-- === 65. produksi memakai lapisan tertua dan HPP-nya dijumlah dari lapisan yang keluar ===

do $$
declare p1 public.produksi; p2 public.produksi;
        harga1 numeric := -1; biaya1 numeric := -1; harga2 numeric := -1; biaya2 numeric := -1;
        stok numeric := -1; harga_bahan numeric := -1;
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-00000000006a', 'Kayu', 'Kertas Lapis', 'BHN-UJI-20', 2500, 0, 'lembar', 'piece', 0, 0);

  insert into public.lapisan_bahan (bahan_id, tanggal, jumlah_awal, sisa, harga) values
    ('00000000-0000-4000-8000-00000000006a', date '2026-10-01', 4, 4, 2500),
    ('00000000-0000-4000-8000-00000000006a', date '2026-10-02', 6, 6, 4000);
  perform fun.sinkron_bahan('00000000-0000-4000-8000-00000000006a');

  insert into public.template (id, nama, jenis) values ('00000000-0000-4000-8000-000000000073', 'Produk Kertas', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-000000000073', '00000000-0000-4000-8000-00000000006a', 2, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- 3 produk butuh 6 lembar: 4 dari lapisan 2.500, 2 dari lapisan 4.000 = 18.000.
  p1 := public.catat_produksi('00000000-0000-4000-8000-000000000073', 3);
  select harga, biaya into harga1, biaya1 from public.produksi_bahan where produksi_id = p1.id;

  -- 2 produk lagi butuh 4 lembar, tepat sisa lapisan 4.000.
  p2 := public.catat_produksi('00000000-0000-4000-8000-000000000073', 2);
  select harga, biaya into harga2, biaya2 from public.produksi_bahan where produksi_id = p2.id;
  select kuantitas, harga into stok, harga_bahan from public.bahan where id = '00000000-0000-4000-8000-00000000006a';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('65. produksi memakai lapisan tertua, HPP beku = uang yang benar-benar keluar',
          p1.hpp_total = 18000 and p1.hpp_buah = 6000
          and harga1 = 3000 and biaya1 = 18000
          and p2.hpp_total = 16000 and p2.hpp_buah = 8000
          and harga2 = 4000 and biaya2 = 16000
          and stok = 0 and harga_bahan = 4000,
          'produksi 1=' || p1.hpp_total || '@' || p1.hpp_buah || ' (bahan ' || harga1 || '/' || biaya1 || ')'
          || ', produksi 2=' || p2.hpp_total || '@' || p2.hpp_buah || ' (bahan ' || harga2 || '/' || biaya2 || ')'
          || ', sisa stok=' || stok || '@' || harga_bahan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('65. produksi memakai lapisan tertua, HPP beku = uang yang benar-benar keluar', false, 'galat: ' || sqlerrm);
end $$;

-- === 66. barang return masuk lagi di harga asal produksi, bukan harga bahan hari ini ===

do $$
declare v_baris uuid; r public.return_barang; h_return numeric := -1;
        h_lapis numeric := -1; isi_lapis numeric := -1;
        stok numeric := -1; harga_bahan numeric := -1; setelah numeric := -1;
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-00000000006b', 'Besi', 'Permen Susu Lapis', 'BHN-UJI-21', 1000, 0, 'bungkus', 'piece', 0, 0);

  insert into public.lapisan_bahan (bahan_id, tanggal, jumlah_awal, sisa, harga) values
    ('00000000-0000-4000-8000-00000000006b', date '2026-10-01', 10, 10, 1000),
    ('00000000-0000-4000-8000-00000000006b', date '2026-10-02', 10, 10, 2000);
  perform fun.sinkron_bahan('00000000-0000-4000-8000-00000000006b');

  insert into public.template (id, nama, jenis) values ('00000000-0000-4000-8000-000000000072', 'Produk Susu', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-000000000072', '00000000-0000-4000-8000-00000000006b', 1, 1);

  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000a7', 'Paket Tanpa Bekal Uji', 100);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- 10 produk memakai habis lapisan 1.000; harga bahan di layar sekarang 2.000.
  perform public.catat_produksi('00000000-0000-4000-8000-000000000072', 10);

  perform public.catat_pengiriman(date '2026-12-01', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000072',
                       'jumlah', 5, 'pembeli', 'Uji Return',
                       'paket_id', '00000000-0000-4000-8000-0000000000a7', 'jumlah_paket', 1)));
  select b.id into v_baris from public.pengiriman_barang b
   where b.template_id = '00000000-0000-4000-8000-000000000072';

  r := public.catat_return(v_baris, 2,
    '[{"bahan_id":"00000000-0000-4000-8000-00000000006b","jumlah":2,"tindakan":"stok"}]'::jsonb,
    date '2026-12-01', 'uji harga asal');

  select harga into h_return from public.return_bagian where return_id = r.id;
  select harga, sisa into h_lapis, isi_lapis from public.lapisan_bahan
   where bahan_id = '00000000-0000-4000-8000-00000000006b' and tanggal = date '2026-12-01';
  select kuantitas, harga into stok, harga_bahan from public.bahan where id = '00000000-0000-4000-8000-00000000006b';

  perform public.hapus_return(r.id);
  select kuantitas into setelah from public.bahan where id = '00000000-0000-4000-8000-00000000006b';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('66. return masuk di harga asal produksi walau harga bahan sudah naik',
          h_return = 1000 and h_lapis = 1000 and isi_lapis = 2
          and stok = 12 and harga_bahan = 2000 and setelah = 10,
          'harga return=' || h_return || ', lapisan=' || h_lapis || ' sisa ' || isi_lapis
          || ', stok=' || stok || '@' || harga_bahan || ', sesudah hapus=' || setelah);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('66. return masuk di harga asal produksi walau harga bahan sudah naik', false, 'galat: ' || sqlerrm);
end $$;

-- === 67. bekal kirim memotong lapisan packing tertua dan mengembalikannya persis ===

do $$
declare v1 public.pengiriman; v2 public.pengiriman; h1 numeric := -1; h2 numeric := -1;
        b1 uuid; b2 uuid; rinci1 jsonb; rinci2 jsonb;
        bekal1 numeric := -1; bekal2 numeric := -1; n_rinci int := -1;
        stok numeric := -1; harga_packing numeric := -1;
        stok_hapus numeric := -1; harga_hapus numeric := -1; hpp_setelah numeric := -1;
begin
  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas)
  values ('00000000-0000-4000-8000-000000000084', 'Dus Uji', 'Dus Uji Lapis', 'PKG-UJI-14', 'buah', 3000, 0);

  insert into public.lapisan_packing (packing_id, tanggal, jumlah_awal, sisa, harga) values
    ('00000000-0000-4000-8000-000000000084', date '2026-10-01', 2, 2, 3000),
    ('00000000-0000-4000-8000-000000000084', date '2026-10-02', 3, 3, 5000);
  perform fun.sinkron_packing('00000000-0000-4000-8000-000000000084');

  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000a8', 'Paket Bekal Lapis Uji', 10);
  insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-0000000000a8', '00000000-0000-4000-8000-000000000084', 2, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Hari pertama: 1 paket butuh 2 dus, diambil dari lapisan 3.000 = 6.000.
  v1 := public.catat_pengiriman(date '2026-12-02', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000072',
                       'jumlah', 2, 'pembeli', 'Uji Bekal 1',
                       'paket_id', '00000000-0000-4000-8000-0000000000a8', 'jumlah_paket', 1)));
  select b.id, b.hpp_total, b.bekal_rinci into b1, h1, rinci1
    from public.pengiriman_barang b where b.pengiriman_id = v1.id;
  select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0) into bekal1
    from jsonb_array_elements(rinci1) x;

  -- Hari kedua: lapisan 3.000 sudah habis, dus berikutnya 5.000 = 10.000.
  v2 := public.catat_pengiriman(date '2026-12-03', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-000000000072',
                       'jumlah', 2, 'pembeli', 'Uji Bekal 2',
                       'paket_id', '00000000-0000-4000-8000-0000000000a8', 'jumlah_paket', 1)));
  select b.id, b.hpp_total, b.bekal_rinci into b2, h2, rinci2
    from public.pengiriman_barang b where b.pengiriman_id = v2.id;
  select coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0) into bekal2
    from jsonb_array_elements(rinci2) x;
  n_rinci := jsonb_array_length(rinci1);
  select kuantitas, harga into stok, harga_packing
    from public.packing where id = '00000000-0000-4000-8000-000000000084';

  -- Hapus hari pertama: 2 dusnya kembali ke lapisan 3.000, harga tampil ikut lapisan tertua.
  perform public.hapus_pengiriman(v1.id);
  select kuantitas, harga into stok_hapus, harga_hapus
    from public.packing where id = '00000000-0000-4000-8000-000000000084';
  select hpp_total into hpp_setelah from public.pengiriman_barang where id = b2;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('67. bekal kirim memotong lapisan packing tertua dan mengembalikannya persis',
          h1 = 8000 and bekal1 = 6000 and n_rinci = 1
          and h2 = 12000 and bekal2 = 10000
          and stok = 1 and harga_packing = 5000
          and stok_hapus = 3 and harga_hapus = 3000 and hpp_setelah = 12000,
          'kirim 1 hpp=' || h1 || ' bekal=' || bekal1 || ' rinci=' || n_rinci
          || ', kirim 2 hpp=' || h2 || ' bekal=' || bekal2
          || ', stok=' || stok || '@' || harga_packing
          || ', sesudah hapus=' || stok_hapus || '@' || harga_hapus || ' hpp kirim 2=' || hpp_setelah);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('67. bekal kirim memotong lapisan packing tertua dan mengembalikannya persis', false, 'galat: ' || sqlerrm);
end $$;

-- === 68. dua akun boleh mengirim di tanggal yang sama; satu akun tetap satu catatan per tanggal ===

do $$
declare
  v_admin public.pengiriman;
  v_staf public.pengiriman;
  v_kembar text := '';
  v_staf_galat text := '';
  v_baris int := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Produk, format paket, dan produksi milik admin; satu hari kirim untuknya.
  insert into public.template (id, nama) values
    ('00000000-0000-4000-8000-0000000000b1', 'Produk Admin Tanggal Sama');
  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000b2', 'Paket Admin Tanggal Sama', 100);
  perform public.catat_produksi('00000000-0000-4000-8000-0000000000b1', 20);
  v_admin := public.catat_pengiriman(date '2026-11-10',
    '[{"template_id":"00000000-0000-4000-8000-0000000000b1","jumlah":5,"pembeli":"Pembeli Admin",
       "paket_id":"00000000-0000-4000-8000-0000000000b2","jumlah_paket":1}]'::jsonb);

  -- Akun staf mengirim di tanggal yang sama. Index tanggal global 0017 menolaknya.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  insert into public.template (id, nama) values
    ('00000000-0000-4000-8000-0000000000b3', 'Produk Staf Tanggal Sama');
  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000b4', 'Paket Staf Tanggal Sama', 100);
  perform public.catat_produksi('00000000-0000-4000-8000-0000000000b3', 20);
  begin
    v_staf := public.catat_pengiriman(date '2026-11-10',
      '[{"template_id":"00000000-0000-4000-8000-0000000000b3","jumlah":4,"pembeli":"Pembeli Staf",
         "paket_id":"00000000-0000-4000-8000-0000000000b4","jumlah_paket":1}]'::jsonb);
  exception when others then
    v_staf_galat := sqlerrm;
  end;

  -- Akun yang sama tetap tidak boleh punya dua catatan di satu tanggal.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  begin
    perform public.catat_pengiriman(date '2026-11-10',
      '[{"template_id":"00000000-0000-4000-8000-0000000000b1","jumlah":1,"pembeli":"Kedua",
         "paket_id":"00000000-0000-4000-8000-0000000000b2","jumlah_paket":1}]'::jsonb);
  exception when raise_exception then
    if sqlerrm like '%2026-11-10 sudah punya catatan kirim%' then v_kembar := sqlerrm; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_baris from public.pengiriman where tanggal = date '2026-11-10';

  insert into uji (nama, lulus, catatan)
  values ('68. dua akun boleh mengirim di tanggal yang sama, satu akun tetap satu catatan per tanggal',
          v_admin.id is not null and v_staf.id is not null and v_admin.id <> v_staf.id
          and v_admin.pemilik = '00000000-0000-4000-8000-000000000031'
          and v_staf.pemilik = '00000000-0000-4000-8000-000000000032'
          and v_kembar <> '' and v_baris = 2,
          'admin=' || coalesce(v_admin.id::text, '-') || ' staf=' || coalesce(v_staf.id::text, '-')
          || ', galat staf=' || coalesce(nullif(v_staf_galat, ''), '-')
          || ', tanggal kembar ditolak=' || (v_kembar <> '')
          || ', total baris=' || v_baris);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('68. dua akun boleh mengirim di tanggal yang sama, satu akun tetap satu catatan per tanggal',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 69. akun menunggu tidak bisa menulis/membaca data toko; staf aktif tetap bekerja ===

select pg_temp.akun_uji('00000000-0000-4000-8000-000000000035', 'uji-menunggu@namu.test', 'Akun Menunggu');
insert into public.profil (id, nama, peran) values
  ('00000000-0000-4000-8000-000000000035', 'Akun Menunggu', 'staff');

do $$
declare
  v_tolak_bahan boolean := false; v_tolak_packing boolean := false;
  v_tolak_kategori boolean := false; v_tolak_template boolean := false;
  v_tolak_lapisan boolean := false; v_tolak_stok boolean := false;
  v_tolak_produksi boolean := false; v_tolak_kirim boolean := false;
  v_baca_bahan int := -1; v_profil int := -1; v_staf int := -1; v_admin int := -1;
  v_msg text := '';
begin
  -- Data milik akun menunggu dibuat selagi akunnya masih aktif, supaya ia punya isi sendiri
  -- yang bisa dicoba ditulis sesudah dinonaktifkan.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000035","role":"authenticated","email":"uji-menunggu@namu.test"}';
  insert into public.bahan (id, kategori, nama, kode) values
    ('00000000-0000-4000-8000-0000000000c1', 'Uji', 'Bahan Menunggu', 'BHN-UJI-TOLAK');
  insert into public.template (id, nama) values
    ('00000000-0000-4000-8000-0000000000c2', 'Produk Menunggu');
  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000c3', 'Paket Menunggu', 100);
  perform public.catat_produksi('00000000-0000-4000-8000-0000000000c2', 10);

  reset role;
  update public.profil set aktif = false where id = '00000000-0000-4000-8000-000000000035';
  set local role authenticated;

  begin
    insert into public.bahan (kategori, nama, kode) values ('Uji', 'Bahan Ditolak', 'BHN-UJI-TOLAK2');
    v_msg := v_msg || 'bahan diterima; ';
  exception when others then
    v_tolak_bahan := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_bahan then v_msg := v_msg || 'bahan: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.packing (kategori, nama, kode) values ('Uji', 'Packing Ditolak', 'PKG-UJI-TOLAK');
    v_msg := v_msg || 'packing diterima; ';
  exception when others then
    v_tolak_packing := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_packing then v_msg := v_msg || 'packing: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.kategori_bahan (nama) values ('Kategori Ditolak');
    v_msg := v_msg || 'kategori diterima; ';
  exception when others then
    v_tolak_kategori := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_kategori then v_msg := v_msg || 'kategori: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template (nama) values ('Produk Ditolak');
    v_msg := v_msg || 'template diterima; ';
  exception when others then
    v_tolak_template := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_template then v_msg := v_msg || 'template: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.lapisan_bahan (bahan_id, jumlah_awal, sisa, harga) values
      ('00000000-0000-4000-8000-0000000000c1', 1, 1, 1000);
    v_msg := v_msg || 'lapisan diterima; ';
  exception when others then
    v_tolak_lapisan := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_lapisan then v_msg := v_msg || 'lapisan: ' || sqlerrm || '; '; end if;
  end;

  begin
    perform public.tambah_stok_bahan('00000000-0000-4000-8000-0000000000c1', 5, 1000);
    v_msg := v_msg || 'tambah stok diterima; ';
  exception when others then
    v_tolak_stok := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_stok then v_msg := v_msg || 'stok: ' || sqlerrm || '; '; end if;
  end;

  begin
    perform public.catat_produksi('00000000-0000-4000-8000-0000000000c2', 5);
    v_msg := v_msg || 'produksi diterima; ';
  exception when others then
    v_tolak_produksi := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_produksi then v_msg := v_msg || 'produksi: ' || sqlerrm || '; '; end if;
  end;

  begin
    perform public.catat_pengiriman(date '2026-11-11',
      '[{"template_id":"00000000-0000-4000-8000-0000000000c2","jumlah":2,"pembeli":"",
         "paket_id":"00000000-0000-4000-8000-0000000000c3","jumlah_paket":1}]'::jsonb);
    v_msg := v_msg || 'kirim diterima; ';
  exception when others then
    v_tolak_kirim := sqlerrm like '%Akun belum disetujui admin atau sudah dinonaktifkan%';
    if not v_tolak_kirim then v_msg := v_msg || 'kirim: ' || sqlerrm || '; '; end if;
  end;

  select count(*) into v_baca_bahan from public.bahan;
  select count(*) into v_profil from public.profil where id = '00000000-0000-4000-8000-000000000035';

  -- Staf aktif tetap bisa bekerja dan tetap hanya melihat datanya sendiri.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  insert into public.bahan (kategori, nama, kode) values ('Uji', 'Bahan Aktif', 'BHN-UJI-AKTIF');
  select count(*) into v_staf from public.bahan
   where kode in ('BHN-UJI-TOLAK', 'BHN-UJI-AKTIF', 'BHN-UJI-TOLAK2');

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_admin from public.bahan
   where kode in ('BHN-UJI-TOLAK', 'BHN-UJI-AKTIF', 'BHN-UJI-TOLAK2');

  insert into uji (nama, lulus, catatan)
  values ('69. akun menunggu tidak bisa menulis/membaca data toko; staf aktif tetap bekerja',
          v_tolak_bahan and v_tolak_packing and v_tolak_kategori and v_tolak_template
          and v_tolak_lapisan and v_tolak_stok and v_tolak_produksi and v_tolak_kirim
          and v_baca_bahan = 0 and v_profil = 1 and v_staf = 1 and v_admin = 2,
          'tulis ditolak bahan=' || v_tolak_bahan || ' packing=' || v_tolak_packing
          || ' kategori=' || v_tolak_kategori || ' template=' || v_tolak_template
          || ' lapisan=' || v_tolak_lapisan || ' stok=' || v_tolak_stok
          || ' produksi=' || v_tolak_produksi || ' kirim=' || v_tolak_kirim
          || ', baca bahan=' || v_baca_bahan || ', profil sendiri=' || v_profil
          || ', staf lihat=' || v_staf || ', admin lihat=' || v_admin || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('69. akun menunggu tidak bisa menulis/membaca data toko; staf aktif tetap bekerja',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 70. admin memindahkan tanggal kirim milik akun lain: yang dihitung tanggal pemilik baris ===

do $$
declare
  v_staf1 public.pengiriman;
  v_staf2 public.pengiriman;
  v_admin2 public.pengiriman;
  v_pindah public.pengiriman;
  v_barang jsonb;
  v_tolak boolean := false;
  v_msg text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  -- Staf punya dua hari kirim; semuanya memakai produk dan paketnya sendiri dari uji 68.
  v_staf1 := public.catat_pengiriman(date '2026-12-01',
    '[{"template_id":"00000000-0000-4000-8000-0000000000b3","jumlah":3,"pembeli":"Toko Satu",
       "paket_id":"00000000-0000-4000-8000-0000000000b4","jumlah_paket":1}]'::jsonb);
  v_staf2 := public.catat_pengiriman(date '2026-12-03',
    '[{"template_id":"00000000-0000-4000-8000-0000000000b3","jumlah":2,"pembeli":"Toko Tiga",
       "paket_id":"00000000-0000-4000-8000-0000000000b4","jumlah_paket":1}]'::jsonb);

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v_admin2 := public.catat_pengiriman(date '2026-12-02',
    '[{"template_id":"00000000-0000-4000-8000-0000000000b1","jumlah":2,"pembeli":"Pembeli Admin Dua",
       "paket_id":"00000000-0000-4000-8000-0000000000b2","jumlah_paket":1}]'::jsonb);

  -- Admin memindahkan kiriman staf 3 Desember ke 2 Desember, tanggal yang admin sendiri pakai.
  -- Yang menentukan tanggal kembar adalah pemilik baris (staf), dan staf belum punya 2 Desember.
  select jsonb_agg(jsonb_build_object('id', x.id, 'template_id', x.template_id, 'jumlah', x.jumlah,
                                      'pembeli', x.pembeli, 'paket_id', x.paket_id,
                                      'jumlah_paket', x.jumlah_paket))
    into v_barang
    from public.pengiriman_barang x where x.pengiriman_id = v_staf2.id;
  v_pindah := public.ubah_pengiriman(v_staf2.id, date '2026-12-02', v_barang);

  -- Memindahkan kiriman staf 1 Desember ke 2 Desember harus ditolak, karena pemiliknya sudah punya.
  select jsonb_agg(jsonb_build_object('id', x.id, 'template_id', x.template_id, 'jumlah', x.jumlah,
                                      'pembeli', x.pembeli, 'paket_id', x.paket_id,
                                      'jumlah_paket', x.jumlah_paket))
    into v_barang
    from public.pengiriman_barang x where x.pengiriman_id = v_staf1.id;
  begin
    perform public.ubah_pengiriman(v_staf1.id, date '2026-12-02', v_barang);
    v_msg := v_msg || 'tanggal kembar milik pemilik diterima; ';
  exception when raise_exception then
    v_tolak := sqlerrm like '%2026-12-02 sudah punya catatan kirim%';
    if not v_tolak then v_msg := v_msg || 'tolak: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('70. admin memindahkan tanggal kirim akun lain selama pemilik baris belum punya hari itu',
          v_admin2.id is not null and v_pindah.id = v_staf2.id
          and v_pindah.tanggal = date '2026-12-02'
          and v_pindah.pemilik = '00000000-0000-4000-8000-000000000032'
          and v_tolak,
          'pindah=' || coalesce(v_pindah.tanggal::text, '-') || '@' || coalesce(v_pindah.pemilik::text, '-')
          || ', tanggal kembar ditolak=' || v_tolak || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('70. admin memindahkan tanggal kirim akun lain selama pemilik baris belum punya hari itu',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 71. return tidak bisa menempel ke baris kirim atau bahan kamar lain ===

do $$
declare
  v_admin_kirim public.pengiriman;
  v_staf_kirim public.pengiriman;
  v_admin_baris uuid;
  v_staf_baris uuid;
  v_tolak_tujuan boolean := false;
  v_tolak_bahan boolean := false;
  v_msg text := '';
  v_return int := -1;
begin
  -- Kamar admin: bahan, resep, paket, produksi, rejeck, dan satu hari kirim.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas) values
    ('00000000-0000-4000-8000-0000000000d1', 'Uji', 'Bahan Ruang A', 'BHN-UJI-RUANG-A', 1000, 0);
  perform public.tambah_stok_bahan('00000000-0000-4000-8000-0000000000d1', 50, 1000);
  insert into public.template (id, nama, jenis) values ('00000000-0000-4000-8000-0000000000d2', 'Produk Ruang A', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan) values
    ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000d1', 1, 1);
  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000d3', 'Paket Ruang A', 100);
  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas) values
    ('00000000-0000-4000-8000-0000000000d7', 'Uji', 'Dus Ruang A', 'PKG-UJI-RUANG-A', 'buah', 1000, 10);
  perform public.catat_produksi('00000000-0000-4000-8000-0000000000d2', 5);
  perform public.catat_rejeck('00000000-0000-4000-8000-0000000000d1', 2);
  v_admin_kirim := public.catat_pengiriman(date '2027-02-01', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-0000000000d2', 'jumlah', 3,
                       'pembeli', 'Pembeli A',
                       'paket_id', '00000000-0000-4000-8000-0000000000d3', 'jumlah_paket', 1)));
  select b.id into v_admin_baris from public.pengiriman_barang b where b.pengiriman_id = v_admin_kirim.id;

  -- Kamar staf: isinya sendiri, lengkap.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas) values
    ('00000000-0000-4000-8000-0000000000d4', 'Uji', 'Bahan Ruang B', 'BHN-UJI-RUANG-B', 1000, 0);
  perform public.tambah_stok_bahan('00000000-0000-4000-8000-0000000000d4', 50, 1000);
  insert into public.template (id, nama, jenis) values ('00000000-0000-4000-8000-0000000000d5', 'Produk Ruang B', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan) values
    ('00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-0000000000d4', 1, 1);
  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000000d6', 'Paket Ruang B', 100);
  perform public.catat_produksi('00000000-0000-4000-8000-0000000000d5', 5);
  v_staf_kirim := public.catat_pengiriman(date '2027-02-02', jsonb_build_array(
    jsonb_build_object('template_id', '00000000-0000-4000-8000-0000000000d5', 'jumlah', 3,
                       'pembeli', 'Pembeli B',
                       'paket_id', '00000000-0000-4000-8000-0000000000d6', 'jumlah_paket', 1)));
  select b.id into v_staf_baris from public.pengiriman_barang b where b.pengiriman_id = v_staf_kirim.id;

  -- Menempel return ke baris kirim kamar lain: harus ditolak sebelum apa pun tercatat.
  begin
    perform public.catat_return(v_admin_baris, 1,
      jsonb_build_array(jsonb_build_object('bahan_id', '00000000-0000-4000-8000-0000000000d4',
                                           'jumlah', 1, 'tindakan', 'perbaiki')),
      date '2027-02-02', 'uji ruang');
    v_msg := v_msg || 'return ke baris kamar lain diterima; ';
  exception when raise_exception then
    v_tolak_tujuan := sqlerrm like '%tidak ditemukan%';
    if not v_tolak_tujuan then v_msg := v_msg || 'tolak tujuan: ' || sqlerrm || '; '; end if;
  end;

  -- Baris kirim sendiri, tetapi bahannya dari kamar lain.
  begin
    perform public.catat_return(v_staf_baris, 1,
      jsonb_build_array(jsonb_build_object('bahan_id', '00000000-0000-4000-8000-0000000000d1',
                                           'jumlah', 1, 'tindakan', 'perbaiki')),
      date '2027-02-02', 'uji ruang');
    v_msg := v_msg || 'return dengan bahan kamar lain diterima; ';
  exception when raise_exception then
    v_tolak_bahan := sqlerrm like '%Bahan tidak ditemukan%';
    if not v_tolak_bahan then v_msg := v_msg || 'tolak bahan: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_return from public.return_barang
   where pengiriman_barang_id in (v_admin_baris, v_staf_baris);

  insert into uji (nama, lulus, catatan)
  values ('71. return tidak bisa menempel ke baris kirim atau bahan kamar lain',
          v_tolak_tujuan and v_tolak_bahan and v_return = 0,
          'tolak baris lain=' || v_tolak_tujuan || ', tolak bahan lain=' || v_tolak_bahan
          || ', return tercatat=' || v_return || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('71. return tidak bisa menempel ke baris kirim atau bahan kamar lain', false, 'galat: ' || sqlerrm);
end $$;

-- === 72. produksi tidak bisa memakai resep kamar lain ===

do $$
declare
  v_tolak boolean := false;
  v_msg text := '';
  v_produksi int := -1;
  v_stok numeric := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    perform public.catat_produksi('00000000-0000-4000-8000-0000000000d2', 1);
    v_msg := 'produksi resep kamar lain diterima';
  exception when raise_exception then
    v_tolak := sqlerrm like '%Template tidak ditemukan%';
    if not v_tolak then v_msg := 'tolak: ' || sqlerrm; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_produksi from public.produksi
   where template_id = '00000000-0000-4000-8000-0000000000d2';
  select kuantitas into v_stok from public.bahan where id = '00000000-0000-4000-8000-0000000000d1';

  insert into uji (nama, lulus, catatan)
  values ('72. produksi tidak bisa memakai resep kamar lain',
          v_tolak and v_produksi = 1 and v_stok = 43,
          'tolak=' || v_tolak || ', catatan produksi=' || v_produksi
          || ', stok bahan A=' || v_stok || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('72. produksi tidak bisa memakai resep kamar lain', false, 'galat: ' || sqlerrm);
end $$;

-- === 73. rejeck tidak bisa memotong bahan kamar lain ===

do $$
declare
  v_tolak boolean := false;
  v_msg text := '';
  v_rejeck int := -1;
  v_stok numeric := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    perform public.catat_rejeck('00000000-0000-4000-8000-0000000000d1', 1, null, date '2027-02-03', 'uji ruang');
    v_msg := 'rejeck bahan kamar lain diterima';
  exception when raise_exception then
    v_tolak := sqlerrm like '%Bahan tidak ditemukan%';
    if not v_tolak then v_msg := 'tolak: ' || sqlerrm; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_rejeck from public.rejeck_bahan
   where bahan_id = '00000000-0000-4000-8000-0000000000d1';
  select kuantitas into v_stok from public.bahan where id = '00000000-0000-4000-8000-0000000000d1';

  insert into uji (nama, lulus, catatan)
  values ('73. rejeck tidak bisa memotong bahan kamar lain',
          v_tolak and v_rejeck = 1 and v_stok = 43,
          'tolak=' || v_tolak || ', catatan rejeck=' || v_rejeck
          || ', stok bahan A=' || v_stok || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('73. rejeck tidak bisa memotong bahan kamar lain', false, 'galat: ' || sqlerrm);
end $$;

-- === 74. resep dan isi paket tidak bisa merujuk bahan/packing kamar lain ===

do $$
declare
  v_tolak_bahan boolean := false;
  v_tolak_packing boolean := false;
  v_msg text := '';
  v_resep int := -1;
  v_isi_paket int := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    insert into public.template_bahan (template_id, bahan_id, jumlah, urutan) values
      ('00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-0000000000d1', 1, 2);
    v_msg := v_msg || 'resep dengan bahan kamar lain diterima; ';
  exception when raise_exception then
    v_tolak_bahan := sqlerrm like '%memakai data akun lain%';
    if not v_tolak_bahan then v_msg := v_msg || 'tolak resep: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan) values
      ('00000000-0000-4000-8000-0000000000d6', '00000000-0000-4000-8000-0000000000d7', 1, 1);
    v_msg := v_msg || 'isi paket dengan packing kamar lain diterima; ';
  exception when raise_exception then
    v_tolak_packing := sqlerrm like '%memakai data akun lain%';
    if not v_tolak_packing then v_msg := v_msg || 'tolak packing: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_resep from public.template_bahan
   where template_id = '00000000-0000-4000-8000-0000000000d5';
  select count(*) into v_isi_paket from public.template_packing_bagian
   where paket_id = '00000000-0000-4000-8000-0000000000d6';

  insert into uji (nama, lulus, catatan)
  values ('74. resep dan isi paket tidak bisa merujuk bahan/packing kamar lain',
          v_tolak_bahan and v_tolak_packing and v_resep = 1 and v_isi_paket = 0,
          'tolak bahan=' || v_tolak_bahan || ', tolak packing=' || v_tolak_packing
          || ', resep tersimpan=' || v_resep || ', isi paket=' || v_isi_paket || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('74. resep dan isi paket tidak bisa merujuk bahan/packing kamar lain', false, 'galat: ' || sqlerrm);
end $$;

-- === 75. catat/ubah kirim hanya boleh memakai resep dan paket kamar baris itu ===

do $$
declare
  v_staf public.pengiriman;
  v_staf_baris uuid;
  v_tolak_catat boolean := false;
  v_tolak_ubah boolean := false;
  v_msg text := '';
  v_kirim_baru int := -1;
  v_template uuid;
begin
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select k.* into v_staf from public.pengiriman k where k.tanggal = date '2027-02-02';
  select b.id into v_staf_baris from public.pengiriman_barang b where b.pengiriman_id = v_staf.id;

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- Admin mencatat hari sendiri memakai resep kamar staf: itu mencampur dua kamar.
  begin
    perform public.catat_pengiriman(date '2027-02-04', jsonb_build_array(
      jsonb_build_object('template_id', '00000000-0000-4000-8000-0000000000d5', 'jumlah', 1,
                         'pembeli', 'Pembeli Campur',
                         'paket_id', '00000000-0000-4000-8000-0000000000d6', 'jumlah_paket', 1)));
    v_msg := v_msg || 'hari admin dengan resep staf diterima; ';
  exception when raise_exception then
    v_tolak_catat := sqlerrm like '%Produk tidak ditemukan%';
    if not v_tolak_catat then v_msg := v_msg || 'tolak catat: ' || sqlerrm || '; '; end if;
  end;

  -- Admin mengubah hari staf, lalu mengganti resepnya dengan resep kamar admin.
  begin
    perform public.ubah_pengiriman(v_staf.id, date '2027-02-02', jsonb_build_array(
      jsonb_build_object('id', v_staf_baris,
                         'template_id', '00000000-0000-4000-8000-0000000000d2',
                         'jumlah', 3, 'pembeli', 'Pembeli B',
                         'paket_id', '00000000-0000-4000-8000-0000000000d3', 'jumlah_paket', 1)));
    v_msg := v_msg || 'hari staf diganti resep admin diterima; ';
  exception when raise_exception then
    v_tolak_ubah := sqlerrm like '%Produk tidak ditemukan%';
    if not v_tolak_ubah then v_msg := v_msg || 'tolak ubah: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_kirim_baru from public.pengiriman where tanggal = date '2027-02-04';
  select template_id into v_template from public.pengiriman_barang where id = v_staf_baris;

  insert into uji (nama, lulus, catatan)
  values ('75. catat/ubah kirim hanya boleh memakai resep dan paket kamar baris itu',
          v_tolak_catat and v_tolak_ubah and v_kirim_baru = 0
          and v_template = '00000000-0000-4000-8000-0000000000d5',
          'tolak catat=' || v_tolak_catat || ', tolak ubah=' || v_tolak_ubah
          || ', hari campur=' || v_kirim_baru
          || ', resep baris staf=' || coalesce(v_template::text, '-') || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('75. catat/ubah kirim hanya boleh memakai resep dan paket kamar baris itu', false, 'galat: ' || sqlerrm);
end $$;

-- === 76. bahan per kemasan bisa dipakai berkali-kali lewat angka kali di template ===

do $$
declare p1 public.produksi; p2 public.produksi;
        pakai1 numeric := -1; pakai2 numeric := -1; sisa numeric := -1;
begin
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-0000000000f1', 'Bahan Baku', 'Lem Kaleng Uji', 'BHN-UJI-76', 12000, 0, 'kaleng', 'kemasan', 12, 0);
  insert into public.lapisan_bahan (bahan_id, tanggal, jumlah_awal, sisa, harga)
  values ('00000000-0000-4000-8000-0000000000f1', date '2026-10-01', 3, 3, 12000);
  perform fun.sinkron_bahan('00000000-0000-4000-8000-0000000000f1');

  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000000f8', 'Produk Lem Dua Kali', 'setengah'),
    ('00000000-0000-4000-8000-0000000000f9', 'Produk Lem Normal', 'setengah');
  -- 12 produk per kaleng. Baris pertama minta 2 kali pakai, baris kedua membiarkan kosong
  -- (data lama) yang harus dibaca sebagai 1 kali.
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan) values
    ('00000000-0000-4000-8000-0000000000f8', '00000000-0000-4000-8000-0000000000f1', 2, 1),
    ('00000000-0000-4000-8000-0000000000f9', '00000000-0000-4000-8000-0000000000f1', null, 1);

  set local role authenticated;
  -- 6 produk x 2 kali = 1 kaleng; 6 produk tanpa kali = 0,5 kaleng.
  p1 := public.catat_produksi('00000000-0000-4000-8000-0000000000f8', 6);
  p2 := public.catat_produksi('00000000-0000-4000-8000-0000000000f9', 6);
  select terpakai into pakai1 from public.produksi_bahan where produksi_id = p1.id;
  select terpakai into pakai2 from public.produksi_bahan where produksi_id = p2.id;
  select kuantitas into sisa from public.bahan where id = '00000000-0000-4000-8000-0000000000f1';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('76. bahan per kemasan dikali angka kali di template, kosong berarti sekali',
          pakai1 = 1 and pakai2 = 0.5 and p1.hpp_total = 12000 and p1.hpp_buah = 2000
          and p2.hpp_total = 6000 and p2.hpp_buah = 1000 and sisa = 1.5,
          'pakai 2 kali=' || pakai1 || ' (HPP ' || p1.hpp_total || '), pakai kosong=' || pakai2
          || ' (HPP ' || p2.hpp_total || '), sisa=' || sisa);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('76. bahan per kemasan dikali angka kali di template, kosong berarti sekali', false, 'galat: ' || sqlerrm);
end $$;

-- === 77. harga jual tersimpan di produksi dan template, kosong tak mengubah, negatif ditolak ===

do $$
declare p1 public.produksi; p2 public.produksi;
        jual_tpl numeric := -1; jual_tpl2 numeric := -1;
        sisa numeric := -1; v_tolak boolean := false;
begin
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values ('00000000-0000-4000-8000-0000000000f2', 'Bahan Baku', 'Kayu Uji Jual', 'BHN-UJI-77', 5000, 0, 'lembar', 'piece', 0, 0);
  insert into public.lapisan_bahan (bahan_id, tanggal, jumlah_awal, sisa, harga)
  values ('00000000-0000-4000-8000-0000000000f2', date '2026-10-01', 100, 100, 5000);
  perform fun.sinkron_bahan('00000000-0000-4000-8000-0000000000f2');

  insert into public.template (id, nama, jenis) values ('00000000-0000-4000-8000-0000000000fa', 'Produk Uji Jual', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-0000000000fa', '00000000-0000-4000-8000-0000000000f2', 1, 1);

  set local role authenticated;
  -- Isi harga jual 20.000: harus masuk ke baris produksi dan ikut tersimpan di template.
  p1 := public.catat_produksi('00000000-0000-4000-8000-0000000000fa', 10, p_harga_jual => 20000);
  select harga_jual into jual_tpl from public.template where id = '00000000-0000-4000-8000-0000000000fa';

  -- Tanpa harga jual: baris produksi kosong, tapi harga di template tetap 20.000 (tidak terhapus).
  p2 := public.catat_produksi('00000000-0000-4000-8000-0000000000fa', 5);
  select harga_jual into jual_tpl2 from public.template where id = '00000000-0000-4000-8000-0000000000fa';

  -- Harga negatif harus ditolak sebelum memotong stok.
  begin
    perform public.catat_produksi('00000000-0000-4000-8000-0000000000fa', 5, p_harga_jual => -100);
  exception when others then
    v_tolak := true;
  end;

  select kuantitas into sisa from public.bahan where id = '00000000-0000-4000-8000-0000000000f2';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('77. harga jual tersimpan di produksi dan template, kosong tak mengubah, negatif ditolak',
          p1.harga_jual = 20000 and jual_tpl = 20000
          and p2.harga_jual is null and jual_tpl2 = 20000
          and v_tolak and sisa = 85,
          'jual produksi=' || coalesce(p1.harga_jual::text, 'null') || ', template=' || jual_tpl
          || ', kosong produksi=' || coalesce(p2.harga_jual::text, 'null') || ', template tetap=' || jual_tpl2
          || ', negatif ditolak=' || v_tolak || ', sisa=' || sisa);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('77. harga jual tersimpan di produksi dan template, kosong tak mengubah, negatif ditolak', false, 'galat: ' || sqlerrm);
end $$;

-- === 78. pecahan kemasan: ukuran potongan lebih dari satu, beku di template, sekamar ===

do $$
declare p1 public.produksi;
        sisa numeric := -1; per_beku numeric := -1;
        v_lihat_staf int := -1; v_tolak_staf boolean := false; v_pecahan int := -1;
        v_tolak_kurang boolean := false; v_msg text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  -- f1 (dari uji 76): 12 produk per kaleng, sisa 1,5 kaleng, harga 12.000.
  -- Tambah dua ukuran potongan lain: 4 dan 3 bagian per kaleng.
  insert into public.bahan_pecahan (bahan_id, jumlah_bagian)
  values ('00000000-0000-4000-8000-0000000000f1', 4),
         ('00000000-0000-4000-8000-0000000000f1', 3);

  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000000fb', 'Produk Lem Potongan 4', 'setengah'),
    ('00000000-0000-4000-8000-0000000000fc', 'Produk Lem Potongan 3', 'setengah');
  -- per_kemasan dipilih template; jumlah kosong = sekali pakai, seperti data lama.
  insert into public.template_bahan (template_id, bahan_id, jumlah, per_kemasan, urutan) values
    ('00000000-0000-4000-8000-0000000000fb', '00000000-0000-4000-8000-0000000000f1', null, 4, 1),
    ('00000000-0000-4000-8000-0000000000fc', '00000000-0000-4000-8000-0000000000f1', null, 3, 1);

  -- 4 produk dengan potongan 4 = 1 kaleng, HPP per produk 3.000.
  p1 := public.catat_produksi('00000000-0000-4000-8000-0000000000fb', 4);
  select kuantitas into sisa from public.bahan where id = '00000000-0000-4000-8000-0000000000f1';

  -- Potongan 3: 3 produk = 1 kaleng, sisa cuma 0,5 → ditolak sebelum memotong.
  begin
    perform public.catat_produksi('00000000-0000-4000-8000-0000000000fc', 3);
  exception when others then
    v_tolak_kurang := sqlerrm like '%Lem Kaleng Uji%perlu 1%';
    if not v_tolak_kurang then v_msg := v_msg || 'tolak kurang: ' || sqlerrm || '; '; end if;
  end;

  -- Staf kamar lain tidak melihat pecahan admin dan tidak bisa menambahnya.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  select count(*) into v_lihat_staf from public.bahan_pecahan;
  begin
    insert into public.bahan_pecahan (bahan_id, jumlah_bagian)
    values ('00000000-0000-4000-8000-0000000000f1', 6);
  exception when others then
    v_tolak_staf := true;
  end;

  -- Menghapus ukuran potongan tidak mengubah template yang sudah memilihnya (angka beku).
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  delete from public.bahan_pecahan where bahan_id = '00000000-0000-4000-8000-0000000000f1';
  select per_kemasan into per_beku from public.template_bahan
   where template_id = '00000000-0000-4000-8000-0000000000fb';

  -- Packing ikut punya daftar pecahan, dengan aturan kamar yang sama.
  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung, paket_per_kemasan)
  values ('00000000-0000-4000-8000-0000000000f3', 'Uji', 'Kertas Uji Pecahan', 'PKG-UJI-78', 'lembar', 10000, 10, 'kemasan', 20);
  insert into public.packing_pecahan (packing_id, jumlah_bagian) values ('00000000-0000-4000-8000-0000000000f3', 10);
  select count(*) into v_pecahan from public.packing_pecahan;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('78. pecahan kemasan: ukuran potongan lebih dari satu, beku di template, sekamar',
          p1.hpp_total = 12000 and p1.hpp_buah = 3000 and sisa = 0.5
          and v_tolak_kurang and v_lihat_staf = 0 and v_tolak_staf
          and per_beku = 4 and v_pecahan = 1,
          'potongan 4: HPP total=' || p1.hpp_total || ' (' || p1.hpp_buah || '/produk), sisa=' || sisa
          || ', kurang ditolak=' || v_tolak_kurang || ', staf lihat=' || v_lihat_staf
          || ', staf tolak=' || v_tolak_staf || ', per beku=' || per_beku
          || ', pecahan packing=' || v_pecahan || ' ' || v_msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('78. pecahan kemasan: ukuran potongan lebih dari satu, beku di template, sekamar', false, 'galat: ' || sqlerrm);
end $$;

-- === 79. matriks tingkat: bahan dan packing boleh langsung di semua tingkat ===

do $$
declare
  n int := 0;
  tolak_p1 boolean := false;
  tolak_p2 boolean := false;
  tolak_p3_p1 boolean := false;
  tolak_jadi_p2 boolean := false;
  terima_jadi_bahan boolean := false;
  terima_jadi_packing boolean := false;
  tolak_p3_jadi boolean := false;
  msg text := '';
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan)
  values ('00000000-0000-4000-8000-0000000000e7', 'Kayu', 'Bahan Uji Tingkat', 'BHN-UJI-30', 1000, 100, 'lembar', 'piece', 0);

  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas)
  values ('00000000-0000-4000-8000-0000000000e8', 'Dus Uji', 'Dus Uji Tingkat', 'PKG-UJI-30', 'buah', 3000, 0);

  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000000e1', 'Uji P1 Induk', 'setengah'),
    ('00000000-0000-4000-8000-0000000000e2', 'Uji P1 Komponen', 'setengah'),
    ('00000000-0000-4000-8000-0000000000e3', 'Uji P2', 'setengah2'),
    ('00000000-0000-4000-8000-0000000000e4', 'Uji P3', 'setengah3'),
    ('00000000-0000-4000-8000-0000000000e5', 'Uji Jadi', 'jadi'),
    ('00000000-0000-4000-8000-0000000000e6', 'Uji P2 Lain', 'setengah2');

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e2', 1);
    msg := msg || 'P1 terima komponen; ';
  exception when raise_exception then
    tolak_p1 := sqlerrm like '%Proses Barang 1%';
    if not tolak_p1 then msg := msg || 'P1: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e6', 1);
    msg := msg || 'P2 terima sesama P2; ';
  exception when raise_exception then
    tolak_p2 := sqlerrm like '%Proses Barang 2%';
    if not tolak_p2 then msg := msg || 'P2: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000e2', 1);
    msg := msg || 'P3 terima P1 langsung; ';
  exception when raise_exception then
    tolak_p3_p1 := sqlerrm like '%Proses Barang 3%';
    if not tolak_p3_p1 then msg := msg || 'P3: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e3', 1);
    msg := msg || 'barang jadi terima P2; ';
  exception when raise_exception then
    tolak_jadi_p2 := sqlerrm like '%Proses Barang 3%';
    if not tolak_jadi_p2 then msg := msg || 'jadi<-P2: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template_bahan (template_id, bahan_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e7', 1);
    terima_jadi_bahan := true;
  exception when raise_exception then
    msg := msg || 'jadi<-bahan ditolak: ' || sqlerrm || '; ';
  end;

  begin
    insert into public.template_bahan (template_id, packing_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e8', 1);
    terima_jadi_packing := true;
  exception when raise_exception then
    msg := msg || 'jadi<-packing ditolak: ' || sqlerrm || '; ';
  end;

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000e5', 1);
    msg := msg || 'P3 terima barang jadi; ';
  exception when raise_exception then
    tolak_p3_jadi := sqlerrm like '%barang jadi%';
    if not tolak_p3_jadi then msg := msg || 'P3<-jadi: ' || sqlerrm || '; '; end if;
  end;

  -- Yang memang boleh: P2 memakai P1, P3 memakai P2, barang jadi memakai P3, dan bahan
  -- atau packing langsung boleh dipakai di tingkat mana pun.
  insert into public.template_bahan (template_id, komponen_id, jumlah) values
    ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e2', 1),
    ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000e3', 1),
    ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e4', 1);

  select count(*) into n from public.template_bahan
   where template_id in ('00000000-0000-4000-8000-0000000000e3',
                         '00000000-0000-4000-8000-0000000000e4',
                         '00000000-0000-4000-8000-0000000000e5');

  insert into uji (nama, lulus, catatan)
  values ('79. matriks tingkat: P2 hanya P1, P3 hanya P2, barang jadi hanya P3, bahan dan packing boleh langsung',
          tolak_p1 and tolak_p2 and tolak_p3_p1 and tolak_jadi_p2 and terima_jadi_bahan
          and terima_jadi_packing and tolak_p3_jadi and n = 5,
          'tolak P1<-komponen=' || tolak_p1 || ', P2<-P2=' || tolak_p2
          || ', P3<-P1=' || tolak_p3_p1 || ', jadi<-P2=' || tolak_jadi_p2
          || ', jadi<-bahan=' || terima_jadi_bahan || ', jadi<-packing=' || terima_jadi_packing
          || ', P3<-jadi=' || tolak_p3_jadi || ', baris sah=' || n || ' ' || msg);
end $$;

-- === 80. bahan packing ikut jadi komponen dan memotong lapisan packing ===

do $$
declare
  v public.produksi;
  sisa_packing numeric := -1;
  harga_packing numeric := -1;
  sisa_bahan numeric := -1;
  n_rinci int := -1;
  pakai numeric := -1;
  biaya_packing numeric := -1;
  tolak boolean := false;
  pesan text := '';
  n_produksi int := 0;
begin
  insert into public.lapisan_packing (packing_id, tanggal, jumlah_awal, sisa, harga) values
    ('00000000-0000-4000-8000-0000000000e8', date '2026-10-01', 2, 2, 3000),
    ('00000000-0000-4000-8000-0000000000e8', date '2026-10-02', 10, 10, 5000);
  perform fun.sinkron_packing('00000000-0000-4000-8000-0000000000e8');

  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan) values
    ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e7', 2, 1);
  insert into public.template_bahan (template_id, packing_id, jumlah, urutan) values
    ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e8', 1, 2);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v := public.catat_produksi('00000000-0000-4000-8000-0000000000e1', 10);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas, harga into sisa_packing, harga_packing
    from public.packing where id = '00000000-0000-4000-8000-0000000000e8';
  select kuantitas into sisa_bahan
    from public.bahan where id = '00000000-0000-4000-8000-0000000000e7';
  select count(*), coalesce(max(terpakai), 0), coalesce(max(biaya), 0)
    into n_rinci, pakai, biaya_packing
    from public.produksi_packing where produksi_id = v.id;

  select count(*) into n_produksi from public.produksi;
  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_produksi('00000000-0000-4000-8000-0000000000e1', 100);
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    pesan := 'kekurangan packing diterima; ';
  exception when raise_exception then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    tolak := sqlerrm like '%Dus Uji Tingkat%' and sqlerrm like '%Stok belum cukup%';
    pesan := sqlerrm;
  end;

  insert into uji (nama, lulus, catatan)
  values ('80. bahan packing jadi komponen: lapisan tertua dipotong dan HPP ikut naik',
          v.hpp_total = 66000 and v.hpp_buah = 6600
          and sisa_bahan = 80 and sisa_packing = 2 and harga_packing = 5000
          and n_rinci = 1 and pakai = 10 and biaya_packing = 46000
          and tolak and n_produksi = (select count(*) from public.produksi),
          'hpp total=' || v.hpp_total || ' per buah=' || v.hpp_buah
          || ', bahan=' || sisa_bahan || ', packing=' || sisa_packing || '@' || harga_packing
          || ', rincian=' || n_rinci || ' pakai=' || pakai || ' biaya=' || biaya_packing
          || ', tolak=' || tolak || ' ' || pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('80. bahan packing jadi komponen: lapisan tertua dipotong dan HPP ikut naik', false, 'galat: ' || sqlerrm);
end $$;

-- === 81. jenis template yang sudah dipakai tidak bisa digeser tingkatnya ===

do $$
declare
  tolak_dipakai boolean := false;
  tolak_komposisi boolean := false;
  msg text := '';
begin
  begin
    update public.template set jenis = 'setengah'
     where id = '00000000-0000-4000-8000-0000000000e4';
    msg := msg || 'P3 yang dipakai barang jadi boleh pindah tingkat; ';
  exception when raise_exception then
    tolak_dipakai := sqlerrm like '%masih dipakai sebagai komponen%';
    if not tolak_dipakai then msg := msg || 'dipakai: ' || sqlerrm || '; '; end if;
  end;

  begin
    update public.template set jenis = 'setengah3'
     where id = '00000000-0000-4000-8000-0000000000e5';
    msg := msg || 'barang jadi boleh jadi P3 walau isinya P3; ';
  exception when raise_exception then
    tolak_komposisi := sqlerrm like '%Proses Barang 3%';
    if not tolak_komposisi then msg := msg || 'komposisi: ' || sqlerrm || '; '; end if;
  end;

  insert into uji (nama, lulus, catatan)
  values ('81. jenis template terkunci selama dipakai dan selama komposisinya tidak cocok',
          tolak_dipakai and tolak_komposisi,
          'tolak dipakai=' || tolak_dipakai || ', tolak komposisi=' || tolak_komposisi || ' ' || msg);
end $$;

-- === 82. barang jadi beli: masuk ke stok, HPP harga beli, bisa dikirim ===

do $$
declare
  v public.produksi;
  v_stok int := -1;
  v_masuk int := -1;
  v_diproduksi int := -1;
  v_harian int := -1;
  v_hpp_kirim numeric := -1;
  v_kop uuid;
  tolak_kirim boolean := false;
  tolak_bukan_beli boolean := false;
  pesan text := '';
begin
  insert into public.template (id, nama, jenis, dibeli, harga_jual)
  values ('00000000-0000-4000-8000-0000000000f4', 'Seragam Uji Beli', 'jadi', true, 90000);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v := public.catat_barang_masuk('00000000-0000-4000-8000-0000000000f4', 10, 60000,
                                 date '2026-11-15', 'dari produsen');
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    set local role authenticated;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    perform public.catat_barang_masuk('00000000-0000-4000-8000-0000000000e4', 5, 1000);
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    pesan := pesan || 'barang masuk untuk template non-beli diterima; ';
  exception when raise_exception then
    reset role;
    set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
    tolak_bukan_beli := sqlerrm like '%tidak ditemukan di daftar barang jadi%';
    if not tolak_bukan_beli then pesan := pesan || 'non-beli: ' || sqlerrm || '; '; end if;
  end;

  select stok, masuk, diproduksi into v_stok, v_masuk, v_diproduksi
    from public.v_barang_jadi where template_id = '00000000-0000-4000-8000-0000000000f4';
  select masuk into v_harian from public.v_stok_harian
   where tanggal = date '2026-11-15' and template_id = '00000000-0000-4000-8000-0000000000f4';

  insert into public.pengiriman (tanggal) values (date '2026-11-16')
    returning id into v_kop;
  insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah)
  values (v_kop, '00000000-0000-4000-8000-0000000000f4', 'Seragam Uji Beli', 4);

  select hpp_buah into v_hpp_kirim from public.pengiriman_barang
   where pengiriman_id = v_kop and template_id = '00000000-0000-4000-8000-0000000000f4';
  select stok into v_stok from public.v_barang_jadi
   where template_id = '00000000-0000-4000-8000-0000000000f4';

  begin
    insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah)
    values (v_kop, '00000000-0000-4000-8000-0000000000f4', 'Seragam Uji Beli', 100);
    pesan := pesan || 'kirim melebihi stok diterima; ';
  exception when raise_exception then
    tolak_kirim := sqlerrm like '%tinggal%';
    if not tolak_kirim then pesan := pesan || 'kirim: ' || sqlerrm || '; '; end if;
  end;

  insert into uji (nama, lulus, catatan)
  values ('82. barang jadi beli: masuk gudang, HPP harga beli, kiriman memakai stok gabungan',
          v.sumber = 'beli' and v.hpp_buah = 60000 and v.hpp_total = 600000
          and v_masuk = 10 and v_diproduksi = 0 and v_harian = 10
          and v_stok = 6 and v_hpp_kirim = 60000
          and tolak_kirim and tolak_bukan_beli,
          'sumber=' || v.sumber || ', hpp=' || v.hpp_buah || '/' || v.hpp_total
          || ', masuk=' || v_masuk || ', diproduksi=' || v_diproduksi
          || ', harian=' || v_harian || ', stok sisa=' || v_stok
          || ', hpp kirim=' || v_hpp_kirim
          || ', tolak kirim=' || tolak_kirim || ', tolak non-beli=' || tolak_bukan_beli || ' ' || pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('82. barang jadi beli: masuk gudang, HPP harga beli, kiriman memakai stok gabungan', false, 'galat: ' || sqlerrm);
end $$;

-- === 83. barang jadi beli boleh jadi komponen bundel, kecuali di Proses Barang 1 ===

do $$
declare
  tolak_p1 boolean := false;
  tolak_resep boolean := false;
  tolak_jenis boolean := false;
  n int := 0;
  msg text := '';
begin
  insert into public.template (id, nama, jenis, dibeli) values
    ('00000000-0000-4000-8000-0000000000f5', 'Bundel Uji Beli', 'jadi', false),
    ('00000000-0000-4000-8000-0000000000f6', 'P1 Uji Beli', 'setengah', false),
    ('00000000-0000-4000-8000-0000000000f7', 'P2 Uji Beli', 'setengah2', false),
    ('00000000-0000-4000-8000-0000000000fd', 'P3 Uji Beli', 'setengah3', false);

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000f6', '00000000-0000-4000-8000-0000000000f4', 1);
    msg := msg || 'P1 terima barang jadi beli; ';
  exception when raise_exception then
    tolak_p1 := sqlerrm like '%Proses Barang 1%';
    if not tolak_p1 then msg := msg || 'P1: ' || sqlerrm || '; '; end if;
  end;

  begin
    insert into public.template_bahan (template_id, komponen_id, jumlah)
    values ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-4000-8000-0000000000f7', 1);
    msg := msg || 'barang jadi beli boleh punya resep; ';
  exception when raise_exception then
    tolak_resep := sqlerrm like '%tidak memakai komposisi%';
    if not tolak_resep then msg := msg || 'resep: ' || sqlerrm || '; '; end if;
  end;

  begin
    update public.template set jenis = 'setengah2'
     where id = '00000000-0000-4000-8000-0000000000f4';
    msg := msg || 'barang jadi beli pindah tingkat; ';
  exception when raise_exception then
    tolak_jenis := sqlerrm like '%harus tetap berjenis barang jadi%';
    if not tolak_jenis then msg := msg || 'jenis: ' || sqlerrm || '; '; end if;
  end;

  insert into public.template_bahan (template_id, komponen_id, jumlah) values
    ('00000000-0000-4000-8000-0000000000f7', '00000000-0000-4000-8000-0000000000f4', 1),
    ('00000000-0000-4000-8000-0000000000fd', '00000000-0000-4000-8000-0000000000f4', 1),
    ('00000000-0000-4000-8000-0000000000f5', '00000000-0000-4000-8000-0000000000f4', 1);

  select count(*) into n from public.template_bahan
   where komponen_id = '00000000-0000-4000-8000-0000000000f4';

  insert into uji (nama, lulus, catatan)
  values ('83. barang jadi beli boleh jadi komponen bundel, kecuali di Proses Barang 1',
          tolak_p1 and tolak_resep and tolak_jenis and n = 3,
          'tolak P1=' || tolak_p1 || ', tolak resep=' || tolak_resep
          || ', tolak pindah jenis=' || tolak_jenis || ', komposisi sah=' || n || ' ' || msg);
end $$;

do $$
declare
  a public.template;
  b public.template;
  stok int;
  n int;
  ditolak boolean := false;
begin
  a := public.simpan_barang_beli('Seragam satu form', 'Putih M', 'pcs', 90000, 10, 60000, date '2026-11-10');
  b := public.simpan_barang_beli('Seragam satu form', 'Putih L', 'pcs', 95000, 4, 65000, date '2026-11-11');
  perform public.simpan_barang_beli('Seragam satu form', 'Putih M', 'pcs', 92000, 2, 62000, date '2026-11-12');
  select v.stok into stok from public.v_barang_jadi v where template_id = a.id;
  select count(*) into n from public.produksi where template_id = a.id and sumber = 'beli';
  insert into uji(nama, lulus, catatan) values
    ('84. satu form menyimpan varian terpisah dan menambah stok barang yang sama',
     a.id <> b.id and a.varian = 'Putih M' and a.satuan = 'pcs' and stok = 12 and n = 2,
     'stok=' || stok || ', pembelian=' || n);
  perform public.simpan_barang_beli('Seragam satu form', 'Putih M', 'pcs', 99000, null, null, null, a.id);
  select count(*) into n from public.produksi where template_id = a.id;
  begin
    perform public.simpan_barang_beli('Seragam satu form', 'Putih M', 'dus', 99000, 1, 1000, current_date, a.id);
  exception when raise_exception then
    ditolak := sqlerrm like '%Satuan%';
  end;
  insert into uji(nama, lulus, catatan) values
    ('85. ubah data tidak menambah stok dan satuan bertransaksi terkunci', n = 2 and ditolak, 'catatan=' || n);
  ditolak := false;
  begin
    perform public.simpan_barang_beli('Barang gagal atomik', '', 'pcs', 10000, 2, -1, current_date);
  exception when raise_exception then
    ditolak := true;
  end;
  insert into uji(nama, lulus) values
    ('86. pembelian tidak valid tidak menyisakan barang separuh tersimpan',
     ditolak and not exists(select 1 from public.template where nama = 'Barang gagal atomik'));
end $$;

-- === 87. template barang berisi bahan langsung bisa diproduksi, HPP ikut menghitung ===

do $$
declare
  v public.produksi;
  v_jenis text := '';
  hpp_resep numeric := -1;
  sisa numeric := -1;
  n_rinci int := -1;
  n_terpakai numeric := -1;
  n_biaya numeric := -1;
  n_setengah int := -1;
begin
  insert into public.bahan (id, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan)
  values ('00000000-0000-4000-8000-0000000000c4', 'Cetak', 'Bahan Uji Jadi Langsung', 'BHN-UJI-87', 2500, 20, 'lembar', 'piece', 0);

  insert into public.template (id, nama, jenis)
  values ('00000000-0000-4000-8000-0000000000c5', 'Uji Jadi Bahan Langsung', 'jadi');

  -- Bahan langsung dari Input Bahan Barang, tanpa satu pun komponen ½ jadi.
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000c4', 3, 1);

  select jenis into v_jenis from public.template where id = '00000000-0000-4000-8000-0000000000c5';
  select fun.hpp_komponen('00000000-0000-4000-8000-0000000000c5', 10) into hpp_resep;

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v := public.catat_produksi('00000000-0000-4000-8000-0000000000c5', 4);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  select kuantitas into sisa from public.bahan where id = '00000000-0000-4000-8000-0000000000c4';
  select count(*), coalesce(max(terpakai), 0), coalesce(max(biaya), 0)
    into n_rinci, n_terpakai, n_biaya
    from public.produksi_bahan where produksi_id = v.id;
  select count(*) into n_setengah from public.produksi_setengah where produksi_id = v.id;

  insert into uji (nama, lulus, catatan)
  values ('87. template barang berisi bahan langsung bisa diproduksi dan HPP ikut menghitung bahan itu',
          v_jenis = 'jadi' and hpp_resep = 7500
          and v.hpp_total = 30000 and v.hpp_buah = 7500
          and sisa = 8 and n_rinci = 1 and n_terpakai = 12 and n_biaya = 30000 and n_setengah = 0,
          'jenis=' || v_jenis || ', HPP resep=' || hpp_resep
          || ', produksi total=' || v.hpp_total || ' per buah=' || v.hpp_buah
          || ', sisa bahan=' || sisa || ', rinci=' || n_rinci
          || ' terpakai=' || n_terpakai || ' biaya=' || n_biaya || ', komponen=' || n_setengah);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('87. template barang berisi bahan langsung bisa diproduksi dan HPP ikut menghitung bahan itu',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 88. cek stok saat kirim ikut menghitung penyesuaian SO ===

do $$
declare
  v_stok_minus int := -1;
  v_stok_plus int := -1;
  v_kop uuid;
  tolak_trigger boolean := false;
  tolak_rpc boolean := false;
  msg text := '';
begin
  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000001a1', 'Uji SO Kirim Minus', 'jadi'),
    ('00000000-0000-4000-8000-0000000001a2', 'Uji SO Kirim Plus', 'jadi');

  insert into public.produksi (template_id, template_nama, jumlah) values
    ('00000000-0000-4000-8000-0000000001a1', 'Uji SO Kirim Minus', 8),
    ('00000000-0000-4000-8000-0000000001a2', 'Uji SO Kirim Plus', 8);

  -- Catatan 8, hitung fisik 3: SO -5.
  perform public.tambah_stok_barang_jadi('00000000-0000-4000-8000-0000000001a1', -5, 1000,
                                         current_date, 'hitung ulang');
  select stok into v_stok_minus from public.v_barang_jadi
   where template_id = '00000000-0000-4000-8000-0000000001a1';

  insert into public.pengiriman (tanggal) values (date '2027-03-01') returning id into v_kop;

  -- Kirim sebesar angka produksi (8) harus ditolak: stok nyata tinggal 3.
  begin
    insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah)
    values (v_kop, '00000000-0000-4000-8000-0000000001a1', 'Uji SO Kirim Minus', 8);
    msg := msg || 'trigger lolos; ';
  exception when raise_exception then
    tolak_trigger := sqlerrm like '%tinggal 3%';
    if not tolak_trigger then msg := msg || 'trigger: ' || sqlerrm || '; '; end if;
  end;

  -- Jalur RPC periksa_barang_kirim juga harus menolak angka yang sama.
  insert into public.template_packing (id, nama, muat) values
    ('00000000-0000-4000-8000-0000000001a5', 'Paket Uji SO', 50);
  begin
    perform public.catat_pengiriman(
      date '2027-03-02',
      '[{"template_id":"00000000-0000-4000-8000-0000000001a1","jumlah":8,"pembeli":"uji",
         "paket_id":"00000000-0000-4000-8000-0000000001a5","jumlah_paket":1}]'::jsonb);
    msg := msg || 'RPC lolos; ';
  exception when raise_exception then
    tolak_rpc := sqlerrm like '%tinggal 3%';
    if not tolak_rpc then msg := msg || 'RPC: ' || sqlerrm || '; '; end if;
  end;

  -- SO plus menambah stok: 8 + 2 = 10, jadi kirim 10 harus diterima.
  perform public.tambah_stok_barang_jadi('00000000-0000-4000-8000-0000000001a2', 2, 1000,
                                         current_date, 'tambah');
  insert into public.pengiriman_barang (pengiriman_id, template_id, template_nama, jumlah)
  values (v_kop, '00000000-0000-4000-8000-0000000001a2', 'Uji SO Kirim Plus', 10);
  select stok into v_stok_plus from public.v_barang_jadi
   where template_id = '00000000-0000-4000-8000-0000000001a2';

  insert into uji (nama, lulus, catatan)
  values ('88. cek stok saat kirim ikut menghitung penyesuaian SO (minus ditolak, plus dipakai)',
          v_stok_minus = 3 and tolak_trigger and tolak_rpc and v_stok_plus = 0,
          'stok setelah SO -5=' || v_stok_minus || ', tolak trigger=' || tolak_trigger
          || ', tolak RPC=' || tolak_rpc || ', stok setelah kirim 10=' || v_stok_plus || ' ' || msg);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('88. cek stok saat kirim ikut menghitung penyesuaian SO (minus ditolak, plus dipakai)',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 89. pemakaian barang ½ jadi ikut menghitung penyesuaian SO ===

do $$
declare
  v_stok int := -1;
  tolak boolean := false;
  msg text := '';
begin
  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000001a3', 'Uji SO Setengah', 'setengah3'),
    ('00000000-0000-4000-8000-0000000001a4', 'Uji SO Produk', 'jadi');

  insert into public.produksi (template_id, template_nama, jumlah)
  values ('00000000-0000-4000-8000-0000000001a3', 'Uji SO Setengah', 8);

  -- Stok ½ jadi 8, hitung fisik 3.
  perform public.tambah_stok_barang_jadi('00000000-0000-4000-8000-0000000001a3', -5, 1000,
                                         current_date, 'hitung ulang');

  insert into public.template_bahan (template_id, komponen_id, jumlah, urutan)
  values ('00000000-0000-4000-8000-0000000001a4',
          '00000000-0000-4000-8000-0000000001a3', 5, 1);

  begin
    perform public.catat_produksi('00000000-0000-4000-8000-0000000001a4', 1);
    msg := msg || 'produksi lolos; ';
  exception when raise_exception then
    tolak := sqlerrm like '%Uji SO Setengah: perlu 5 buah, sisa 3 buah%';
    if not tolak then msg := msg || sqlerrm || '; '; end if;
  end;

  select stok into v_stok from public.v_barang_jadi
   where template_id = '00000000-0000-4000-8000-0000000001a3';

  insert into uji (nama, lulus, catatan)
  values ('89. pemakaian barang ½ jadi ikut menghitung penyesuaian SO',
          v_stok = 3 and tolak,
          'stok ½ jadi=' || v_stok || ', tolak produksi=' || tolak || ' ' || msg);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('89. pemakaian barang ½ jadi ikut menghitung penyesuaian SO',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 90. jalur kirim dan SO mengunci baris template sebelum membaca stok ===
-- PGlite hanya satu koneksi, jadi kontensi dua transaksi tidak bisa dijalankan di sini.
-- Yang dijaga: setiap fungsi benar-benar menulis kunci baris template pada jalur bacanya.

do $$
declare
  v_salah text := '';
begin
  if pg_get_functiondef('fun.jaga_stok_jadi()'::regprocedure)
     not like '%where t.id = new.template_id%for update%' then
    v_salah := v_salah || 'trigger kirim; ';
  end if;

  if pg_get_functiondef('fun.periksa_barang_kirim(jsonb, uuid)'::regprocedure)
     not like '%where t.id in (select (kv.key)::uuid from jsonb_each_text(v_total) as kv)%for update%' then
    v_salah := v_salah || 'periksa_barang_kirim; ';
  end if;

  if pg_get_functiondef('public.tambah_stok_barang_jadi(uuid, integer, numeric, date, text)'::regprocedure)
     not like '%where t.id = p_id%for update%' then
    v_salah := v_salah || 'tambah SO; ';
  end if;

  if pg_get_functiondef('public.ubah_penyesuaian_stok_barang(uuid, integer, numeric, date, text)'::regprocedure)
     not like '%perform 1 from public.template t where t.id = v_lama.template_id for update%' then
    v_salah := v_salah || 'ubah SO; ';
  end if;

  if pg_get_functiondef('public.hapus_penyesuaian_stok_barang(uuid)'::regprocedure)
     not like '%perform 1 from public.template t where t.id = v_lama.template_id for update%' then
    v_salah := v_salah || 'hapus SO; ';
  end if;

  insert into uji (nama, lulus, catatan)
  values ('90. jalur kirim dan SO mengunci baris template sebelum membaca stok',
          v_salah = '',
          case when v_salah = '' then 'kelima fungsi memakai for update'
               else 'belum mengunci: ' || v_salah end);
end $$;

-- === 91. staff tidak bisa mengubah SO sendiri; izin diputuskan master ===
-- Alur A: permintaan membawa nilai usulan, master yang mengeksekusi. Yang dijaga di sini:
-- RPC ubah/hapus menolak staff, permintaan dobel ditolak, persetujuan mengubah SO, keputusan
-- staff ditolak, dan persetujuan yang SO-nya sudah berubah ditolak otomatis.

do $$
declare
  v_tpl uuid := '00000000-0000-4000-8000-0000000001a6';
  v_tpl2 uuid := '00000000-0000-4000-8000-0000000001a7';
  v_so uuid;
  v_so2 uuid;
  v_q uuid;
  v_q2 uuid;
  v_jumlah int := 0;
  v_harga numeric := 0;
  v_status text := '';
  v_ubah_staff boolean := false;
  v_dobel boolean := false;
  v_putus_staff boolean := false;
  v_setuju boolean := false;
  v_basi boolean := false;
  v_hapus boolean := false;
  msg text := '';
begin
  insert into public.template (id, nama, jenis, pemilik) values
    (v_tpl, 'Uji Izin SO', 'jadi', '00000000-0000-4000-8000-000000000032'),
    (v_tpl2, 'Uji Izin SO Hapus', 'jadi', '00000000-0000-4000-8000-000000000032');
  insert into public.produksi (template_id, template_nama, jumlah, pemilik) values
    (v_tpl, 'Uji Izin SO', 10, '00000000-0000-4000-8000-000000000032'),
    (v_tpl2, 'Uji Izin SO Hapus', 10, '00000000-0000-4000-8000-000000000032');

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  -- SO baru tetap boleh dicatat staff: 10 + 2 = 12.
  v_so := (public.tambah_stok_barang_jadi(v_tpl, 2, 1000, current_date, 'hitung awal')).id;
  v_so2 := (public.tambah_stok_barang_jadi(v_tpl2, 1, 1000, current_date, 'hitung awal')).id;

  -- Staff mengubah sendiri harus ditolak RPC, bukan hanya disembunyikan tombolnya.
  begin
    perform public.ubah_penyesuaian_stok_barang(v_so, 5, 1000, current_date, 'langsung');
    msg := msg || 'ubah staff lolos; ';
  exception when raise_exception then
    v_ubah_staff := sqlerrm like '%hanya bisa dilakukan akun master%';
    if not v_ubah_staff then msg := msg || 'ubah: ' || sqlerrm || '; '; end if;
  end;

  v_q := (public.minta_ubah_so(v_so, 'ubah', 5, 1200, current_date, 'hitung ulang',
                               'salah hitung saat opname')).id;

  begin
    perform public.minta_ubah_so(v_so, 'ubah', 6, 1000, current_date, 'lagi', 'dobel');
    msg := msg || 'permintaan dobel lolos; ';
  exception when raise_exception then
    v_dobel := sqlerrm like '%menunggu keputusan master%';
    if not v_dobel then msg := msg || 'dobel: ' || sqlerrm || '; '; end if;
  end;

  -- Staff tidak boleh memutuskan permintaannya sendiri.
  begin
    perform public.putuskan_ubah_so(v_q, true);
    msg := msg || 'staff memutuskan sendiri; ';
  exception when raise_exception then
    v_putus_staff := sqlerrm like '%Hanya akun master%';
    if not v_putus_staff then msg := msg || 'putus: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;

  perform public.putuskan_ubah_so(v_q, true);

  reset role;
  select n.jumlah, n.harga into v_jumlah, v_harga
    from public.penyesuaian_stok_barang n where n.id = v_so;
  select q.status into v_status from public.permintaan_ubah_so q where q.id = v_q;
  v_setuju := v_jumlah = 5 and v_harga = 1200 and v_status = 'disetujui';
  if not v_setuju then
    msg := msg || 'setuju: jumlah=' || v_jumlah || ' harga=' || v_harga
           || ' status=' || v_status || '; ';
  end if;

  -- Permintaan hapus untuk uji keputusan basi: master mengoreksi SO lebih dulu,
  -- baru persetujuannya diproses, jadi angkanya sudah tidak sama.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  v_q2 := (public.minta_ubah_so(v_so, 'hapus', null, null, null, null, 'dobel catat')).id;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  perform public.ubah_penyesuaian_stok_barang(v_so, 6, 900, current_date, 'koreksi master');
  perform public.putuskan_ubah_so(v_q2, true);
  reset role;

  select n.jumlah into v_jumlah from public.penyesuaian_stok_barang n where n.id = v_so;
  select q.status into v_status from public.permintaan_ubah_so q where q.id = v_q2;
  v_basi := v_status = 'ditolak' and v_jumlah = 6;
  if not v_basi then
    msg := msg || 'basi: status=' || v_status || ' jumlah=' || v_jumlah || '; ';
  end if;

  -- Jalur hapus: staff minta, master setuju, barisnya hilang.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  set local role authenticated;
  v_q := (public.minta_ubah_so(v_so2, 'hapus', null, null, null, null, 'dobel input')).id;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  perform public.putuskan_ubah_so(v_q, true);
  reset role;
  select count(*) into v_jumlah from public.penyesuaian_stok_barang n where n.id = v_so2;
  v_hapus := v_jumlah = 0;
  if not v_hapus then msg := msg || 'hapus: sisa=' || v_jumlah || '; '; end if;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('91. staff minta izin, master yang mengubah atau menghapus SO',
          v_ubah_staff and v_dobel and v_putus_staff and v_setuju and v_basi and v_hapus,
          'tolak ubah staff=' || v_ubah_staff || ', tolak dobel=' || v_dobel
          || ', tolak putus staff=' || v_putus_staff || ', setuju ubah=' || v_setuju
          || ', tolak yang basi=' || v_basi || ', setuju hapus=' || v_hapus || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('91. staff minta izin, master yang mengubah atau menghapus SO',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 92. staff minta izin ubah/hapus bahan; master yang menjalankan ===
-- Yang dijaga: staff tetap tidak bisa mengubah baris langsung (RLS 0045), permintaan dobel
-- ditolak, staff tidak bisa memutuskan sendiri, persetujuan menulis nilai usulan beserta
-- potongannya, persetujuan yang nilainya sudah berubah ditolak, dan hapus lewat izin berjalan.

do $$
declare
  v_bahan uuid := '00000000-0000-4000-8000-0000000002b1';
  v_bahan2 uuid := '00000000-0000-4000-8000-0000000002b2';
  v_staff uuid := '00000000-0000-4000-8000-000000000032';
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_q uuid;
  v_q2 uuid;
  v_nama text := '';
  v_harga numeric := 0;
  v_status text := '';
  v_potong int := 0;
  v_sisa int := 0;
  v_ditolak boolean := false;
  v_dobel boolean := false;
  v_putus_staff boolean := false;
  v_setuju boolean := false;
  v_basi boolean := false;
  v_hapus boolean := false;
  msg text := '';
begin
  insert into public.bahan
    (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung,
     produk_per_kemasan, isi_per_kemasan, pakai_p1, pakai_p2, pakai_p3, pemilik)
  values
    (v_bahan, 'Uji Izin', 'Bahan Izin', 'BHN-UJI-IZIN', 'pcs', 1000, 10, 'piece', 0, 0, true, true, true, v_staff),
    (v_bahan2, 'Uji Izin', 'Bahan Izin Hapus', 'BHN-UJI-IZIN2', 'pcs', 1000, 5, 'piece', 0, 0, true, true, true, v_staff);
  insert into public.bahan_pecahan (bahan_id, jumlah_bagian, pemilik)
  values (v_bahan, 12, v_staff);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  -- Staff mengubah baris langsung harus ditolak kebijakan tabel, bukan hanya tombolnya.
  -- Kebijakan UPDATE menyaring barisnya, jadi tidak ada galat: yang penting barisnya tetap.
  begin
    update public.bahan set nama = 'langsung' where id = v_bahan;
  exception when insufficient_privilege then
    null;
  end;
  select b.nama into v_nama from public.bahan b where b.id = v_bahan;
  v_ditolak := v_nama = 'Bahan Izin';
  if not v_ditolak then msg := msg || 'ubah langsung lolos: ' || v_nama || '; '; end if;

  v_q := (public.minta_izin_tabel(
    'bahan', v_bahan, 'ubah',
    jsonb_build_object(
      'kategori', 'Uji Izin', 'nama', 'Bahan Izin Baru', 'kode', 'BHN-UJI-IZIN',
      'satuan', 'pcs', 'harga', 1500, 'kuantitas', 10, 'cara_hitung', 'piece',
      'produk_per_kemasan', 0, 'isi_per_kemasan', 0,
      'pakai_p1', true, 'pakai_p2', true, 'pakai_p3', true,
      'pakai_template_kemasan', false, 'potongan', jsonb_build_array(6, 12)
    ),
    'bahan “Bahan Izin”', 'harga salah, seharusnya 1500'
  )).id;

  begin
    perform public.minta_izin_tabel('bahan', v_bahan, 'ubah',
      jsonb_build_object('nama', 'Lagi', 'kategori', 'Uji Izin', 'kode', 'BHN-UJI-IZIN',
        'satuan', 'pcs', 'harga', 1500, 'kuantitas', 10, 'cara_hitung', 'piece',
        'produk_per_kemasan', 0, 'isi_per_kemasan', 0),
      'bahan', 'dobel');
    msg := msg || 'permintaan dobel lolos; ';
  exception when raise_exception then
    v_dobel := sqlerrm like '%menunggu keputusan master%';
    if not v_dobel then msg := msg || 'dobel: ' || sqlerrm || '; '; end if;
  end;

  begin
    perform public.putuskan_izin_tabel(v_q, true);
    msg := msg || 'staff memutuskan sendiri; ';
  exception when raise_exception then
    v_putus_staff := sqlerrm like '%Hanya akun master%';
    if not v_putus_staff then msg := msg || 'putus: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  perform public.putuskan_izin_tabel(v_q, true);
  reset role;

  select b.nama, b.harga into v_nama, v_harga from public.bahan b where b.id = v_bahan;
  select count(*) into v_potong from public.bahan_pecahan p where p.bahan_id = v_bahan;
  select count(*) into v_sisa from public.bahan_pecahan p where p.bahan_id = v_bahan and p.jumlah_bagian = 6;
  select q.status into v_status from public.permintaan_izin_tabel q where q.id = v_q;
  v_setuju := v_nama = 'Bahan Izin Baru' and v_harga = 1500 and v_potong = 2 and v_sisa = 1
              and v_status = 'disetujui';
  if not v_setuju then
    msg := msg || 'setuju: nama=' || v_nama || ' harga=' || v_harga
           || ' potongan=' || v_potong || ' status=' || v_status || '; ';
  end if;

  -- Permintaan ubah harga yang diputuskan setelah master mengganti harga itu sendiri:
  -- nilai yang dilihat pemohon sudah tidak sama, jadi persetujuan harus ditolak.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  set local role authenticated;
  v_q2 := (public.minta_izin_tabel(
    'bahan', v_bahan, 'ubah',
    jsonb_build_object(
      'kategori', 'Uji Izin', 'nama', 'Bahan Izin Baru', 'kode', 'BHN-UJI-IZIN',
      'satuan', 'pcs', 'harga', 2000, 'kuantitas', 10, 'cara_hitung', 'piece',
      'produk_per_kemasan', 0, 'isi_per_kemasan', 0,
      'pakai_p1', true, 'pakai_p2', true, 'pakai_p3', true,
      'pakai_template_kemasan', false, 'potongan', jsonb_build_array(12)
    ),
    'bahan “Bahan Izin Baru”', 'harga naik'
  )).id;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  update public.bahan set harga = 1700 where id = v_bahan;
  set local role authenticated;
  perform public.putuskan_izin_tabel(v_q2, true);
  reset role;

  select b.harga into v_harga from public.bahan b where b.id = v_bahan;
  select q.status into v_status from public.permintaan_izin_tabel q where q.id = v_q2;
  v_basi := v_status = 'ditolak' and v_harga = 1700;
  if not v_basi then
    msg := msg || 'basi: status=' || v_status || ' harga=' || v_harga || '; ';
  end if;

  -- Jalur hapus: staff minta, master setuju, barisnya hilang.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  set local role authenticated;
  v_q := (public.minta_izin_tabel('bahan', v_bahan2, 'hapus', '{}'::jsonb,
    'bahan “Bahan Izin Hapus”', 'salah barang')).id;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  perform public.putuskan_izin_tabel(v_q, true);
  reset role;

  select count(*) into v_potong from public.bahan b where b.id = v_bahan2;
  v_hapus := v_potong = 0;
  if not v_hapus then msg := msg || 'hapus: sisa=' || v_potong || '; '; end if;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('92. staff minta izin ubah/hapus tabel, master yang menjalankan',
          coalesce(v_ditolak, false) and coalesce(v_dobel, false)
            and coalesce(v_putus_staff, false) and coalesce(v_setuju, false)
            and coalesce(v_basi, false) and coalesce(v_hapus, false),
          'tolak ubah langsung=' || coalesce(v_ditolak::text, 'null')
          || ', tolak dobel=' || coalesce(v_dobel::text, 'null')
          || ', tolak putus staff=' || coalesce(v_putus_staff::text, 'null')
          || ', setuju ubah=' || coalesce(v_setuju::text, 'null')
          || ', tolak yang basi=' || coalesce(v_basi::text, 'null')
          || ', setuju hapus=' || coalesce(v_hapus::text, 'null') || ' ' || msg);
exception when others then
  reset role;
  raise exception 'UJI92 % / %', sqlstate, sqlerrm;
end $$;

-- === 93. catatan harian dikoreksi pemiliknya, data induk tetap milik master ===
-- Sejak 0049 pemilik catatan kirim/return/rejeck boleh mengubah dan menghapus catatannya sendiri,
-- sedangkan baris akun lain tetap tidak ditemukan baginya. Setiap perubahan mengisi diubah_oleh,
-- supaya koreksi staff masih bisa ditelusuri master.

do $$
declare
  v_staff uuid := '00000000-0000-4000-8000-000000000032';
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_kop_staff uuid := '00000000-0000-4000-8000-0000000002c1';
  v_kop_admin uuid := '00000000-0000-4000-8000-0000000002c2';
  v_bahan_staff uuid := '00000000-0000-4000-8000-0000000002b1';
  v_bahan_admin uuid := '00000000-0000-4000-8000-0000000002b3';
  v_rej uuid;
  v_rej_admin uuid;
  v_ubah public.rejeck_bahan;
  v_stok numeric := -1;
  v_sisa int := -1;
  v_ok boolean := true;
  v_tolak boolean := true;
  v_master boolean := true;
  p text;
  msg text := '';
begin
  -- Kop hari dan bahan milik master dibuat tanpa klaim akun (jalur tepercaya), supaya
  -- kepemilikannya jelas dan tidak tertukar dengan akun yang sedang dipakai uji.
  reset role;
  set local request.jwt.claims = '{"role":"authenticated"}';
  insert into public.pengiriman (id, tanggal, pemilik)
  values (v_kop_staff, date '2027-03-01', v_staff),
         (v_kop_admin, date '2027-03-02', v_admin);
  insert into public.bahan
    (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung,
     produk_per_kemasan, isi_per_kemasan, pakai_p1, pakai_p2, pakai_p3, pemilik)
  values
    (v_bahan_admin, 'Uji Izin', 'Bahan Master', 'BHN-UJI-RPC', 'pcs', 1000, 5, 'piece',
     0, 0, true, true, true, v_admin);

  -- Staff: catat rejeck sendiri, perbaiki, lalu hapus. Jejak diubah_oleh harus ikut terisi.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  set local role authenticated;

  v_rej := (public.catat_rejeck(v_bahan_staff, p_jumlah => 1, p_alasan => 'awal')).id;
  v_ubah := public.ubah_rejeck(v_rej, p_alasan => 'salah catat');
  if v_ubah.diubah_oleh is distinct from v_staff then
    v_ok := false; msg := msg || 'diubah_oleh=' || coalesce(v_ubah.diubah_oleh::text, 'null') || '; ';
  end if;
  perform public.hapus_rejeck(v_rej);

  -- Kirim milik sendiri: penjagaan pemilik lolos, lalu daftar kosong ditolak oleh pemeriksaan
  -- isi (bukan oleh pesan "tidak ditemukan").
  begin
    perform public.ubah_pengiriman(v_kop_staff, date '2027-03-01', '[]'::jsonb);
    msg := msg || 'daftar kosong diterima; ';
  exception when raise_exception then
    p := sqlerrm;
    if p like '%tidak ditemukan%' or p not like '%Tulis dulu daftar barang yang dikirim%' then
      v_ok := false; msg := msg || 'ubah kirim sendiri: ' || p || '; ';
    end if;
  end;
  perform public.hapus_pengiriman(v_kop_staff);

  -- Baris akun lain tetap tidak bisa disentuh staff.
  begin
    perform public.hapus_pengiriman(v_kop_admin);
    v_tolak := false; msg := msg || 'staff hapus kirim master lolos; ';
  exception when raise_exception then
    if sqlerrm not like '%tidak ditemukan%' then
      v_tolak := false; msg := msg || 'hapus kirim master: ' || sqlerrm || '; ';
    end if;
  end;
  begin
    perform public.ubah_pengiriman(v_kop_admin, date '2027-03-02', '[]'::jsonb);
    v_tolak := false; msg := msg || 'staff ubah kirim master lolos; ';
  exception when raise_exception then
    if sqlerrm not like '%tidak ditemukan%' then
      v_tolak := false; msg := msg || 'ubah kirim master: ' || sqlerrm || '; ';
    end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  v_rej_admin := (public.catat_rejeck(v_bahan_admin, p_jumlah => 1)).id;
  reset role;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  set local role authenticated;
  begin
    perform public.ubah_rejeck(v_rej_admin, p_alasan => 'coba');
    v_tolak := false; msg := msg || 'staff ubah rejeck master lolos; ';
  exception when raise_exception then
    if sqlerrm not like '%tidak ditemukan%' then
      v_tolak := false; msg := msg || 'ubah rejeck master: ' || sqlerrm || '; ';
    end if;
  end;
  begin
    perform public.hapus_rejeck(v_rej_admin);
    v_tolak := false; msg := msg || 'staff hapus rejeck master lolos; ';
  exception when raise_exception then
    if sqlerrm not like '%tidak ditemukan%' then
      v_tolak := false; msg := msg || 'hapus rejeck master: ' || sqlerrm || '; ';
    end if;
  end;
  reset role;

  -- Master tetap bisa menghapus catatan apa pun.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  begin
    perform public.hapus_rejeck(v_rej_admin);
    perform public.hapus_pengiriman(v_kop_admin);
  exception when raise_exception then
    v_master := false; msg := msg || 'master: ' || sqlerrm || '; ';
  end;
  reset role;

  select count(*) into v_sisa from public.rejeck_bahan where id in (v_rej, v_rej_admin);
  if v_sisa <> 0 then
    v_master := false; msg := msg || 'rejeck sisa=' || v_sisa || '; ';
  end if;
  select count(*) into v_sisa from public.pengiriman where id in (v_kop_staff, v_kop_admin);
  if v_sisa <> 0 then
    v_master := false; msg := msg || 'kop sisa=' || v_sisa || '; ';
  end if;
  select kuantitas into v_stok from public.bahan where id = v_bahan_staff;
  if v_stok <> 10 then
    v_ok := false; msg := msg || 'stok bahan=' || v_stok || '; ';
  end if;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('93. catatan harian dikoreksi pemiliknya, data induk tetap milik master',
          coalesce(v_ok, false) and coalesce(v_tolak, false) and coalesce(v_master, false),
          'pemilik bisa=' || coalesce(v_ok::text, 'null')
          || ', akun lain ditolak=' || coalesce(v_tolak::text, 'null')
          || ', master tetap bisa=' || coalesce(v_master::text, 'null')
          || ', stok=' || v_stok || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('93. catatan harian dikoreksi pemiliknya, data induk tetap milik master', false, 'galat: ' || sqlerrm);
end $$;

-- === 94. catatan harian sekarang lewat PanelIzin, master yang memutuskan ===
-- Tombol ubah dan hapus catatan kirim/rejeck staff tidak lagi ditolak: staff mengirim
-- permintaan izin, dan persetujuan master menjalankan perubahan yang sama.

do $$
declare
  v_staff uuid := '00000000-0000-4000-8000-000000000032';
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_kop uuid := '00000000-0000-4000-8000-0000000002f1';
  v_bahan uuid := '00000000-0000-4000-8000-0000000002f2';
  v_rej uuid;
  v_q_kop uuid;
  v_q_rej uuid;
  v_ok boolean := true;
  msg text := '';
begin
  reset role;
  set local request.jwt.claims = '{"role":"authenticated"}';
  insert into public.pengiriman (id, tanggal, pemilik) values (v_kop, date '2027-03-10', v_staff);
  insert into public.bahan
    (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung,
     produk_per_kemasan, isi_per_kemasan, pakai_p1, pakai_p2, pakai_p3, pemilik)
  values
    (v_bahan, 'Uji Izin Harian', 'Bahan Izin Harian', 'BHN-UJI-IZIN-HARIAN', 'pcs', 1000, 5, 'piece',
     0, 0, true, true, true, v_staff);

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  set local role authenticated;
  v_rej := (public.catat_rejeck(v_bahan, p_jumlah => 1, p_alasan => 'awal')).id;

  v_q_kop := (public.minta_izin_tabel(
    'pengiriman', v_kop, 'hapus', '{}'::jsonb, 'uji pesan', 'alasan uji'
  )).id;
  v_q_rej := (public.minta_izin_tabel(
    'rejeck_bahan', v_rej, 'hapus', '{}'::jsonb, 'uji pesan', 'alasan uji'
  )).id;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  perform public.putuskan_izin_tabel(v_q_kop, true);
  perform public.putuskan_izin_tabel(v_q_rej, true);
  reset role;

  if exists (select 1 from public.pengiriman where id = v_kop) then
    v_ok := false; msg := msg || 'kop masih ada; ';
  end if;
  if exists (select 1 from public.rejeck_bahan where id = v_rej) then
    v_ok := false; msg := msg || 'rejeck masih ada; ';
  end if;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('94. catatan harian sekarang lewat PanelIzin, master yang memutuskan',
          coalesce(v_ok, false), msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('94. catatan harian sekarang lewat PanelIzin, master yang memutuskan', false, 'galat: ' || sqlerrm);
end $$;

-- === 95. v_stok_harian memuat penyesuaian SO dan hari yang hanya punya SO ===

do $$
declare
  v_template uuid := '00000000-0000-4000-8000-0000000001a8';
  v_tanggal date := date '2027-04-01';
  v_jumlah int := -1;
  v_baris int := -1;
  v_ok boolean := false;
  v_pesan text := '';
begin
  insert into public.template (id, nama, jenis) values
    (v_template, 'Uji Stok Harian SO', 'jadi');

  perform public.tambah_stok_barang_jadi(v_template, 2, 1000, v_tanggal, 'hitung fisik');

  select h.penyesuaian into v_jumlah
    from public.v_stok_harian h
   where h.tanggal = v_tanggal and h.template_id = v_template;

  get diagnostics v_baris = row_count;
  v_ok := v_baris = 1 and v_jumlah = 2;
  if not v_ok then
    v_pesan := 'baris=' || v_baris || ', penyesuaian=' || coalesce(v_jumlah::text, 'null');
  end if;

  insert into uji (nama, lulus, catatan)
  values ('95. v_stok_harian memuat penyesuaian SO dan hari yang hanya punya SO',
          v_ok, v_pesan);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('95. v_stok_harian memuat penyesuaian SO dan hari yang hanya punya SO',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 96. pengeluaran packing manual memotong lapisan tertua, membekukan 2 desimal, dan menolak stok kurang ===

do $$
declare
  v_packing uuid := '00000000-0000-4000-8000-0000000001b0';
  v_packing2 uuid := '00000000-0000-4000-8000-0000000001b1';
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_hasil public.pengeluaran_packing;
  v_hasil2 public.pengeluaran_packing;
  v_stok numeric := -1;
  v_harga numeric := -1;
  v_nilai numeric := -1;
  v_stok2 numeric := -1;
  v_harga2 numeric := -1;
  v_nilai2 numeric := -1;
  v_rinci int := -1;
  v_rinci2 int := -1;
  v_baris int := -1;
  v_tulis_langsung boolean := false;
  v_stok_kurang boolean := false;
  v_ok boolean := false;
  v_pesan text := '';
begin
  insert into public.packing (id, pemilik, kategori, nama, kode, satuan, harga, kuantitas)
  values (v_packing, v_staf, 'Dus Uji', 'Dus Pengeluaran Manual', 'PKG-UJI-MANUAL', 'buah', 0, 0),
         (v_packing2, v_staf, 'Amplop Uji', 'Amplop Pengeluaran Manual', 'PKG-UJI-MANUAL-2', 'buah', 0, 0);

  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values (v_staf, v_packing, date '2026-10-01', 10, 10, 1000.55),
         (v_staf, v_packing, date '2026-10-02', 5, 5, 2000.25),
         (v_staf, v_packing2, date '2026-10-03', 4, 4, 300.75);
  perform fun.sinkron_packing(v_packing);
  perform fun.sinkron_packing(v_packing2);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_hasil := public.catat_pengeluaran_packing(v_packing, 11.5, date '2027-04-02', 'pakai kiriman');
  v_hasil2 := public.catat_pengeluaran_packing(v_packing2, 2, date '2027-04-02', 'pakai kiriman');

  select p.kuantitas, p.harga into v_stok, v_harga
    from public.packing p where p.id = v_packing;
  select p.kuantitas, p.harga into v_stok2, v_harga2
    from public.packing p where p.id = v_packing2;
  v_nilai := v_hasil.nilai;
  v_rinci := jsonb_array_length(v_hasil.lapisan_rinci);
  v_nilai2 := v_hasil2.nilai;
  v_rinci2 := jsonb_array_length(v_hasil2.lapisan_rinci);

  begin
    insert into public.pengeluaran_packing
      (pemilik, packing_id, packing_nama, tanggal, jumlah, nilai)
    values (v_staf, v_packing, 'Tulis langsung', current_date, 1, 1000);
  exception when insufficient_privilege then
    v_tulis_langsung := true;
  end;

  begin
    perform public.catat_pengeluaran_packing(v_packing, 4, current_date, 'melebihi stok');
  exception when raise_exception then
    v_stok_kurang := sqlerrm like '%Stok bahan packing%';
    if not v_stok_kurang then v_pesan := v_pesan || sqlerrm || '; '; end if;
  end;

  select count(*) into v_baris
    from public.pengeluaran_packing
   where packing_id in (v_packing, v_packing2);
  v_ok := v_hasil.jumlah = 11.5 and v_nilai = 13005.88 and v_rinci = 2
          and v_stok = 3.5 and v_harga = 2000.25
          and v_hasil2.jumlah = 2 and v_nilai2 = 601.5 and v_rinci2 = 1
          and v_stok2 = 2 and v_harga2 = 300.75 and v_tulis_langsung
          and v_stok_kurang and v_baris = 2;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('96. pengeluaran packing banyak baris memotong lapisan, membekukan nilai, dan menolak stok kurang',
          v_ok, 'jumlah=' || v_hasil.jumlah || ', nilai=' || v_nilai
               || ', rinci=' || v_rinci || ', stok=' || v_stok || '@' || v_harga
               || '; baris kedua=' || v_hasil2.jumlah || ', nilai=' || v_nilai2
               || ', rinci=' || v_rinci2 || ', stok=' || v_stok2 || '@' || v_harga2
               || ', tulis langsung=' || v_tulis_langsung
               || ', stok kurang=' || v_stok_kurang || ', baris=' || v_baris
               || ' ' || v_pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('96. pengeluaran packing banyak baris memotong lapisan, membekukan nilai, dan menolak stok kurang',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 97. faktur harian memakai harga jual beku, koreksi harga tidak menggerakkan stok ===

do $$
declare
  v_pemilik uuid := '00000000-0000-4000-8000-000000000031';
  v_template uuid := '00000000-0000-4000-8000-0000000001c1';
  v_packing uuid := '00000000-0000-4000-8000-0000000001c2';
  v_paket uuid := '00000000-0000-4000-8000-0000000001c3';
  v_hari public.pengiriman;
  v_baris1 uuid;
  v_baris2 uuid;
  v_harga1 numeric := -1;
  v_harga2 numeric := -1;
  v_total numeric := -1;
  v_stok_awal numeric := -1;
  v_stok_akhir numeric := -1;
  v_lapisan_awal numeric := -1;
  v_lapisan_akhir numeric := -1;
  v_beku boolean := false;
  v_tanpa_harga boolean := false;
  v_ubah_harga boolean := false;
  v_stok_tetap boolean := false;
  v_negatif boolean := false;
  v_pesan text := '';
begin
  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values (v_template, v_pemilik, 'Uji Faktur Harian', 'jadi', 12345.67);

  insert into public.produksi (pemilik, template_id, template_nama, jumlah)
  values (v_pemilik, v_template, 'Uji Faktur Harian', 10);

  insert into public.packing (id, pemilik, kategori, nama, kode, satuan, harga, kuantitas)
  values (v_packing, v_pemilik, 'Dus Uji', 'Dus Faktur Harian', 'PKG-UJI-FAKTUR', 'buah', 1000, 0);

  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values (v_pemilik, v_packing, date '2027-04-01', 10, 10, 1000);
  perform fun.sinkron_packing(v_packing);

  insert into public.template_packing (id, nama, muat)
  values (v_paket, 'Paket Faktur Harian', 5);

  insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
  values (v_paket, v_packing, 1, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_hari := public.catat_pengiriman(date '2027-05-03', jsonb_build_array(
    jsonb_build_object('template_id', v_template, 'jumlah', 3, 'harga_jual', 12345.67,
                       'pembeli', 'Pembeli Satu', 'paket_id', v_paket, 'jumlah_paket', 1),
    jsonb_build_object('template_id', v_template, 'jumlah', 2, 'harga_jual', 9999.99,
                       'pembeli', 'Pembeli Dua', 'paket_id', v_paket, 'jumlah_paket', 1)));

  select b.id into v_baris1 from public.pengiriman_barang b
   where b.pengiriman_id = v_hari.id and b.pembeli = 'Pembeli Satu';
  select b.id into v_baris2 from public.pengiriman_barang b
   where b.pengiriman_id = v_hari.id and b.pembeli = 'Pembeli Dua';

  select b.harga_jual into v_harga1 from public.pengiriman_barang b where b.id = v_baris1;
  select b.harga_jual into v_harga2 from public.pengiriman_barang b where b.id = v_baris2;
  select sum(b.jumlah * b.harga_jual) into v_total from public.pengiriman_barang b
   where b.pengiriman_id = v_hari.id;
  v_beku := v_harga1 = 12345.67 and v_harga2 = 9999.99 and v_total = 57036.99;

  select p.kuantitas into v_stok_awal from public.packing p where p.id = v_packing;
  select sum(l.sisa) into v_lapisan_awal from public.lapisan_packing l where l.packing_id = v_packing;

  -- Harga template boleh berubah, tapi faktur yang sudah tersimpan tidak boleh ikut berubah.
  update public.template set harga_jual = 99999 where id = v_template;
  select sum(b.jumlah * b.harga_jual) into v_total from public.pengiriman_barang b
   where b.pengiriman_id = v_hari.id;
  v_beku := v_beku and v_total = 57036.99;
  if v_total <> 57036.99 then
    v_pesan := v_pesan || 'total setelah harga template berubah=' || v_total || '; ';
  end if;

  -- Klien lama boleh mengirim daftar tanpa harga_jual. Harga tersimpan tetap yang dipakai.
  perform public.ubah_pengiriman(v_hari.id, date '2027-05-03', jsonb_build_array(
    jsonb_build_object('id', v_baris1, 'template_id', v_template, 'jumlah', 3,
                       'pembeli', 'Pembeli Satu', 'paket_id', v_paket, 'jumlah_paket', 1),
    jsonb_build_object('id', v_baris2, 'template_id', v_template, 'jumlah', 2,
                       'pembeli', 'Pembeli Dua', 'paket_id', v_paket, 'jumlah_paket', 1)));

  select b.harga_jual into v_harga1 from public.pengiriman_barang b where b.id = v_baris1;
  select b.harga_jual into v_harga2 from public.pengiriman_barang b where b.id = v_baris2;
  v_tanpa_harga := v_harga1 = 12345.67 and v_harga2 = 9999.99;

  -- Koreksi satu harga tetap menyimpan baris lain, membulatkan dua desimal, dan tidak memotong
  -- packing lagi karena jumlah serta paketnya tidak berubah.
  perform public.ubah_pengiriman(v_hari.id, date '2027-05-03', jsonb_build_array(
    jsonb_build_object('id', v_baris1, 'template_id', v_template, 'jumlah', 3, 'harga_jual', 11111.115,
                       'pembeli', 'Pembeli Satu', 'paket_id', v_paket, 'jumlah_paket', 1),
    jsonb_build_object('id', v_baris2, 'template_id', v_template, 'jumlah', 2,
                       'pembeli', 'Pembeli Dua', 'paket_id', v_paket, 'jumlah_paket', 1)));

  select b.harga_jual into v_harga1 from public.pengiriman_barang b where b.id = v_baris1;
  select b.harga_jual into v_harga2 from public.pengiriman_barang b where b.id = v_baris2;
  select sum(b.jumlah * b.harga_jual) into v_total from public.pengiriman_barang b
   where b.pengiriman_id = v_hari.id;
  select p.kuantitas into v_stok_akhir from public.packing p where p.id = v_packing;
  select sum(l.sisa) into v_lapisan_akhir from public.lapisan_packing l where l.packing_id = v_packing;
  v_ubah_harga := v_harga1 = 11111.12 and v_harga2 = 9999.99 and v_total = 53333.34;
  v_stok_tetap := v_stok_awal = 8 and v_stok_akhir = v_stok_awal
                  and v_lapisan_awal = 8 and v_lapisan_akhir = v_lapisan_awal;

  begin
    perform public.ubah_pengiriman(v_hari.id, date '2027-05-03', jsonb_build_array(
      jsonb_build_object('id', v_baris1, 'template_id', v_template, 'jumlah', 3, 'harga_jual', -1,
                         'pembeli', 'Pembeli Satu', 'paket_id', v_paket, 'jumlah_paket', 1),
      jsonb_build_object('id', v_baris2, 'template_id', v_template, 'jumlah', 2,
                         'pembeli', 'Pembeli Dua', 'paket_id', v_paket, 'jumlah_paket', 1)));
    v_pesan := v_pesan || 'harga minus diterima; ';
  exception when raise_exception then
    v_negatif := sqlerrm like '%Harga jual harus angka dan tidak minus.%';
    if not v_negatif then v_pesan := v_pesan || 'minus: ' || sqlerrm || '; '; end if;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('97. faktur harian memakai harga jual beku, koreksi harga tidak menggerakkan stok',
          v_beku and v_tanpa_harga and v_ubah_harga and v_stok_tetap and v_negatif,
          'awal=' || v_harga1 || '@' || v_harga2 || ', total=' || v_total
               || ', beku=' || v_beku || ', tanpa harga=' || v_tanpa_harga
               || ', ubah harga=' || v_ubah_harga || ', stok=' || v_stok_awal || '->' || v_stok_akhir
               || ', lapisan=' || v_lapisan_awal || '->' || v_lapisan_akhir
               || ', stok tetap=' || v_stok_tetap || ', minus ditolak=' || v_negatif
               || ' ' || v_pesan);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('97. faktur harian memakai harga jual beku, koreksi harga tidak menggerakkan stok',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 98. stok minimum bawaan nol dan tetap saat data biasa diubah ===

do $$
declare
  v_bahan numeric := -1;
  v_packing numeric := -1;
  v_template numeric := -1;
  v_bawaan boolean;
  v_tetap boolean;
begin
  insert into public.bahan (id, kategori, nama, kode, satuan, harga, kuantitas)
  values ('00000000-0000-4000-8000-0000000001d0', 'Uji Minimum', 'Bahan Minimum', 'BHN-UJI-MIN', 'lembar', 1000, 10);
  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas)
  values ('00000000-0000-4000-8000-0000000001d1', 'Uji Minimum', 'Packing Minimum', 'PKG-UJI-MIN', 'buah', 1000, 10);
  insert into public.template (id, nama, jenis)
  values ('00000000-0000-4000-8000-0000000001d2', 'Template Minimum', 'jadi');

  select b.stok_minimum, p.stok_minimum, t.stok_minimum
    into v_bahan, v_packing, v_template
    from public.bahan b, public.packing p, public.template t
   where b.id = '00000000-0000-4000-8000-0000000001d0'
     and p.id = '00000000-0000-4000-8000-0000000001d1'
     and t.id = '00000000-0000-4000-8000-0000000001d2';
  v_bawaan := v_bahan = 0 and v_packing = 0 and v_template = 0;

  update public.bahan set nama = 'Bahan Minimum Diubah', stok_minimum = 2.5
   where id = '00000000-0000-4000-8000-0000000001d0';
  update public.packing set nama = 'Packing Minimum Diubah', stok_minimum = 3.5
   where id = '00000000-0000-4000-8000-0000000001d1';
  update public.template set nama = 'Template Minimum Diubah', stok_minimum = 4.5
   where id = '00000000-0000-4000-8000-0000000001d2';

  select b.stok_minimum, p.stok_minimum, t.stok_minimum
    into v_bahan, v_packing, v_template
    from public.bahan b, public.packing p, public.template t
   where b.id = '00000000-0000-4000-8000-0000000001d0'
     and p.id = '00000000-0000-4000-8000-0000000001d1'
     and t.id = '00000000-0000-4000-8000-0000000001d2';
  v_tetap := v_bahan = 2.5 and v_packing = 3.5 and v_template = 4.5;

  insert into uji (nama, lulus, catatan)
  values ('98. stok minimum bawaan nol dan tetap saat data biasa diubah',
          v_bawaan and v_tetap, 'bawaan=' || v_bawaan || ', tetap=' || v_tetap);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('98. stok minimum bawaan nol dan tetap saat data biasa diubah', false, 'galat: ' || sqlerrm);
end $$;

-- === 99. stok minimum minus ditolak pada bahan, packing, dan template ===

do $$
declare
  v_bahan boolean := false;
  v_packing boolean := false;
  v_template boolean := false;
begin
  begin
    insert into public.bahan (id, kategori, nama, kode, satuan, harga, kuantitas, stok_minimum)
    values ('00000000-0000-4000-8000-0000000001d3', 'Uji Minimum', 'Bahan Minus', 'BHN-UJI-MINUS', 'lembar', 0, 0, -1);
  exception when check_violation then
    v_bahan := true;
  end;
  begin
    insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas, stok_minimum)
    values ('00000000-0000-4000-8000-0000000001d4', 'Uji Minimum', 'Packing Minus', 'PKG-UJI-MINUS', 'buah', 0, 0, -1);
  exception when check_violation then
    v_packing := true;
  end;
  begin
    insert into public.template (id, nama, jenis, stok_minimum)
    values ('00000000-0000-4000-8000-0000000001d5', 'Template Minus', 'jadi', -1);
  exception when check_violation then
    v_template := true;
  end;

  insert into uji (nama, lulus, catatan)
  values ('99. stok minimum minus ditolak pada bahan, packing, dan template',
          v_bahan and v_packing and v_template,
          'bahan=' || v_bahan || ', packing=' || v_packing || ', template=' || v_template);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('99. stok minimum minus ditolak pada bahan, packing, dan template', false, 'galat: ' || sqlerrm);
end $$;

-- === 100. v_barang_jadi mengekspos stok minimum tanpa mengubah rumus stok ===

do $$
declare
  v_minimum numeric := -1;
  v_stok int := -1;
  v_jenis text := '';
begin
  insert into public.template (id, nama, jenis, stok_minimum)
  values ('00000000-0000-4000-8000-0000000001d6', 'Setengah Minimum', 'setengah', 2.5);
  insert into public.produksi (template_id, template_nama, jumlah)
  values ('00000000-0000-4000-8000-0000000001d6', 'Setengah Minimum', 4);

  select v.stok_minimum, v.stok, v.jenis
    into v_minimum, v_stok, v_jenis
    from public.v_barang_jadi v
   where v.template_id = '00000000-0000-4000-8000-0000000001d6';

  insert into uji (nama, lulus, catatan)
  values ('100. v_barang_jadi mengekspos stok minimum tanpa mengubah rumus stok',
          v_minimum = 2.5 and v_stok = 4 and v_jenis = 'setengah',
          'minimum=' || v_minimum || ', stok=' || v_stok || ', jenis=' || v_jenis);
exception when others then
  insert into uji (nama, lulus, catatan)
  values ('100. v_barang_jadi mengekspos stok minimum tanpa mengubah rumus stok', false, 'galat: ' || sqlerrm);
end $$;

-- === 101. RPC barang beli menyimpan stok minimum bersama pembelian ===

do $$
declare
  v_pemilik uuid := '00000000-0000-4000-8000-000000000031';
  v_barang public.template;
  v_minimum numeric := -1;
  v_stok int := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_barang := public.simpan_barang_beli(
    'Seragam Minimum', 'Putih M', 'pcs', 90000, 5, 60000, date '2027-06-01', null, 'uji minimum', 4.5
  );
  select v.stok_minimum, v.stok into v_minimum, v_stok
    from public.v_barang_jadi v where v.template_id = v_barang.id;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('101. RPC barang beli menyimpan stok minimum bersama pembelian',
          v_barang.pemilik = v_pemilik and v_minimum = 4.5 and v_stok = 5,
          'minimum=' || v_minimum || ', stok=' || v_stok);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('101. RPC barang beli menyimpan stok minimum bersama pembelian', false, 'galat: ' || sqlerrm);
end $$;

-- === 102. pemanggilan lama tanpa stok minimum mempertahankan nilai tersimpan ===

do $$
declare
  v_barang public.template;
  v_minimum numeric := -1;
  v_stok int := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_barang := public.simpan_barang_beli(
    'Seragam Minimum Lama', 'Putih M', 'pcs', 90000, 3, 60000, date '2027-06-02', null, null, 6
  );
  perform public.simpan_barang_beli(
    'Seragam Minimum Lama', 'Putih M', 'pcs', 92000, 2, 62000, date '2027-06-03'
  );
  select v.stok_minimum, v.stok into v_minimum, v_stok
    from public.v_barang_jadi v where v.template_id = v_barang.id;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('102. pemanggilan lama tanpa stok minimum mempertahankan nilai tersimpan',
          v_minimum = 6 and v_stok = 5, 'minimum=' || v_minimum || ', stok=' || v_stok);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('102. pemanggilan lama tanpa stok minimum mempertahankan nilai tersimpan', false, 'galat: ' || sqlerrm);
end $$;

-- === 103. nota banyak menyimpan minimum baru dan mempertahankan minimum lama ===

do $$
declare
  v_lama public.template;
  v_baru public.template;
  v_min_lama numeric := -1;
  v_min_baru numeric := -1;
  v_stok_lama int := -1;
  v_stok_baru int := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_lama := public.simpan_barang_beli(
    'Seragam Minimum Nota', 'Putih M', 'pcs', 90000, 1, 60000, date '2027-06-04', null, null, 8
  );
  perform public.simpan_barang_beli_banyak(date '2027-06-05', jsonb_build_array(
    jsonb_build_object('nama', 'Seragam Minimum Nota', 'varian', 'Putih M', 'satuan', 'pcs',
                       'harga_jual', 90000, 'jumlah', 2, 'harga', 60000),
    jsonb_build_object('nama', 'Dasi Minimum Nota', 'varian', 'Merah', 'satuan', 'pcs',
                       'harga_jual', 15000, 'jumlah', 4, 'harga', 8000, 'stok_minimum', 3.25)
  ));

  select t.stok_minimum, v.stok into v_min_lama, v_stok_lama
    from public.template t join public.v_barang_jadi v on v.template_id = t.id where t.id = v_lama.id;
  select t.stok_minimum, v.stok into v_min_baru, v_stok_baru
    from public.template t join public.v_barang_jadi v on v.template_id = t.id
   where t.nama_barang = 'Dasi Minimum Nota' and t.varian = 'Merah';
  v_baru := (select t from public.template t where t.nama_barang = 'Dasi Minimum Nota' and t.varian = 'Merah');

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('103. nota banyak menyimpan minimum baru dan mempertahankan minimum lama',
          v_baru.id is not null and v_min_lama = 8 and v_min_baru = 3.25
          and v_stok_lama = 3 and v_stok_baru = 4,
          'lama=' || v_min_lama || '@' || v_stok_lama || ', baru=' || v_min_baru || '@' || v_stok_baru);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('103. nota banyak menyimpan minimum baru dan mempertahankan minimum lama', false, 'galat: ' || sqlerrm);
end $$;

-- === 104. RPC barang beli menolak minimum minus tanpa mengubah nilai lama ===

do $$
declare
  v_barang public.template;
  v_minimum numeric := -1;
  v_tolak boolean := false;
  v_bersih boolean;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_barang := public.simpan_barang_beli(
    'Seragam Minimum Negatif', 'Putih M', 'pcs', 90000, 1, 60000, date '2027-06-06', null, null, 2
  );
  begin
    perform public.simpan_barang_beli(
      'Seragam Minimum Negatif', 'Putih M', 'pcs', 90000, null, null, null, v_barang.id, null, -1
    );
  exception when raise_exception then
    v_tolak := sqlerrm like '%Stok minimum harus angka dan tidak minus.%';
  end;
  select stok_minimum into v_minimum from public.template where id = v_barang.id;
  v_bersih := not exists (select 1 from public.template where nama_barang = 'Barang Minimum Negatif');

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('104. RPC barang beli menolak minimum minus tanpa mengubah nilai lama',
          v_tolak and v_bersih and v_minimum = 2, 'ditolak=' || v_tolak || ', minimum=' || v_minimum);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('104. RPC barang beli menolak minimum minus tanpa mengubah nilai lama', false, 'galat: ' || sqlerrm);
end $$;

-- === 105. baris minimum minus membatalkan seluruh nota banyak ===

do $$
declare
  v_tolak boolean := false;
  v_bersih boolean;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  begin
    perform public.simpan_barang_beli_banyak(date '2027-06-07', jsonb_build_array(
      jsonb_build_object('nama', 'Barang Nota Valid', 'varian', '', 'satuan', 'pcs',
                         'harga_jual', 10000, 'jumlah', 2, 'harga', 7000, 'stok_minimum', 1),
      jsonb_build_object('nama', 'Barang Nota Minus', 'varian', '', 'satuan', 'pcs',
                         'harga_jual', 10000, 'jumlah', 2, 'harga', 7000, 'stok_minimum', -1)
    ));
  exception when raise_exception then
    v_tolak := sqlerrm like '%Stok minimum harus angka dan tidak minus.%';
  end;
  v_bersih := not exists (
    select 1 from public.template where nama_barang in ('Barang Nota Valid', 'Barang Nota Minus')
  ) and not exists (
    select 1 from public.produksi where template_nama in ('Barang Nota Valid', 'Barang Nota Minus')
  );

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('105. baris minimum minus membatalkan seluruh nota banyak',
          v_tolak and v_bersih, 'ditolak=' || v_tolak || ', tanpa sisa=' || v_bersih);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('105. baris minimum minus membatalkan seluruh nota banyak', false, 'galat: ' || sqlerrm);
end $$;

-- === 106. staff mengusulkan stok minimum, master menyetujui ketiga tabel ===

do $$
declare
  v_bahan uuid := '00000000-0000-4000-8000-0000000001d7';
  v_packing uuid := '00000000-0000-4000-8000-0000000001d8';
  v_template uuid := '00000000-0000-4000-8000-0000000001d9';
  v_staff uuid := '00000000-0000-4000-8000-000000000032';
  v_q_bahan uuid;
  v_q_packing uuid;
  v_q_template uuid;
  v_min_bahan numeric := -1;
  v_min_packing numeric := -1;
  v_min_template numeric := -1;
  v_disetujui int := 0;
  v_ok boolean;
  msg text := '';
begin
  insert into public.bahan
    (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung,
     produk_per_kemasan, isi_per_kemasan, pakai_p1, pakai_p2, pakai_p3, pemilik)
  values
    (v_bahan, 'Uji Minimum Izin', 'Bahan Minimum Izin', 'BHN-UJI-MIN-IZIN', 'pcs', 1000, 10, 'piece',
     0, 0, true, true, true, v_staff);
  insert into public.packing
    (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung, paket_per_kemasan, pemilik)
  values
    (v_packing, 'Dus', 'Packing Minimum Izin', 'PKG-UJI-MIN-IZIN', 'buah', 1000, 10, 'paket', 1, v_staff);
  insert into public.template (id, nama, jenis, pemilik)
  values (v_template, 'Template Minimum Izin', 'setengah', v_staff);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_q_bahan := (public.minta_izin_tabel(
    'bahan', v_bahan, 'ubah',
    jsonb_build_object(
      'kategori', 'Uji Minimum Izin', 'nama', 'Bahan Minimum Izin', 'kode', 'BHN-UJI-MIN-IZIN',
      'satuan', 'pcs', 'harga', 1000, 'kuantitas', 10, 'cara_hitung', 'piece',
      'produk_per_kemasan', 0, 'isi_per_kemasan', 0,
      'pakai_p1', true, 'pakai_p2', true, 'pakai_p3', true,
      'pakai_template_kemasan', false, 'potongan', '[]'::jsonb, 'stok_minimum', 2.5
    ),
    'bahan “Bahan Minimum Izin”', 'uji stok minimum'
  )).id;
  v_q_packing := (public.minta_izin_tabel(
    'packing', v_packing, 'ubah',
    jsonb_build_object(
      'kategori', 'Dus', 'nama', 'Packing Minimum Izin', 'kode', 'PKG-UJI-MIN-IZIN',
      'satuan', 'buah', 'harga', 1000, 'kuantitas', 10, 'cara_hitung', 'paket',
      'paket_per_kemasan', 1, 'potongan', '[]'::jsonb, 'stok_minimum', 3.5
    ),
    'bahan packing “Packing Minimum Izin”', 'uji stok minimum'
  )).id;
  v_q_template := (public.minta_izin_tabel(
    'template', v_template, 'ubah',
    jsonb_build_object(
      'nama', 'Template Minimum Izin', 'catatan', 'uji stok minimum', 'jenis', 'setengah',
      'stok_minimum', 4.5
    ),
    'template “Template Minimum Izin”', 'uji stok minimum'
  )).id;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  perform public.putuskan_izin_tabel(v_q_bahan, true);
  perform public.putuskan_izin_tabel(v_q_packing, true);
  perform public.putuskan_izin_tabel(v_q_template, true);
  reset role;

  select b.stok_minimum into v_min_bahan from public.bahan b where b.id = v_bahan;
  select p.stok_minimum into v_min_packing from public.packing p where p.id = v_packing;
  select t.stok_minimum into v_min_template from public.template t where t.id = v_template;
  select count(*) into v_disetujui from public.permintaan_izin_tabel q
   where q.id in (v_q_bahan, v_q_packing, v_q_template) and q.status = 'disetujui';

  v_ok := v_min_bahan = 2.5 and v_min_packing = 3.5 and v_min_template = 4.5 and v_disetujui = 3;
  if not v_ok then
    msg := 'bahan=' || v_min_bahan || ', packing=' || v_min_packing
        || ', template=' || v_min_template || ', disetujui=' || v_disetujui;
  end if;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('106. staff mengusulkan stok minimum, master menyetujui ketiga tabel',
          v_ok, msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('106. staff mengusulkan stok minimum, master menyetujui ketiga tabel', false, 'galat: ' || sqlerrm);
end $$;

-- === 107. rejeck barang jadi dan setengah jadi mengurangi stok, rugi, dan menolak stok kurang ===

do $$
declare
  v_jadi uuid := '00000000-0000-4000-8000-0000000001da';
  v_setengah uuid := '00000000-0000-4000-8000-0000000001db';
  v_rejeck public.rejeck_stok;
  v_stok_jadi numeric := -1;
  v_stok_setengah numeric := -1;
  v_rugi numeric := -1;
  v_tolak boolean := false;
  v_tidak_berubah boolean := false;
  v_ok boolean := false;
  msg text := '';
begin
  insert into public.template (id, pemilik, nama, jenis) values
    (v_jadi, '00000000-0000-4000-8000-000000000031', 'Barang Jadi Rejeck Uji', 'jadi'),
    (v_setengah, '00000000-0000-4000-8000-000000000031', 'Barang Setengah Rejeck Uji', 'setengah2');
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total) values
    ('00000000-0000-4000-8000-000000000031', v_jadi, 'Barang Jadi Rejeck Uji', 5, 2500, 12500),
    ('00000000-0000-4000-8000-000000000031', v_setengah, 'Barang Setengah Rejeck Uji', 4, 600, 2400);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_rejeck := public.catat_rejeck_stok(v_jadi, 2, date '2027-05-01', 'kemasan rusak');
  select v.stok into v_stok_jadi from public.v_barang_jadi v where v.template_id = v_jadi;
  select r.rugi into v_rugi from public.rejeck_stok r where r.id = v_rejeck.id;
  v_ok := v_stok_jadi = 3 and v_rejeck.harga = 2500 and v_rugi = 5000;

  begin
    perform public.catat_rejeck_stok(v_jadi, 4, date '2027-05-01', 'lebih dari stok');
  exception when raise_exception then
    v_tolak := sqlerrm like '%tidak cukup%';
  end;
  select v.stok into v_stok_jadi from public.v_barang_jadi v where v.template_id = v_jadi;
  v_tidak_berubah := v_stok_jadi = 3 and
    (select count(*) from public.rejeck_stok where template_id = v_jadi) = 1;

  v_rejeck := public.ubah_rejeck_stok(v_rejeck.id, 1, date '2027-05-02', 'diperbaiki');
  select v.stok into v_stok_jadi from public.v_barang_jadi v where v.template_id = v_jadi;
  v_ok := v_ok and v_tolak and v_tidak_berubah and v_stok_jadi = 4 and v_rejeck.rugi = 2500;
  perform public.hapus_rejeck_stok(v_rejeck.id);
  select v.stok into v_stok_jadi from public.v_barang_jadi v where v.template_id = v_jadi;
  v_ok := v_ok and v_stok_jadi = 5;

  v_rejeck := public.catat_rejeck_stok(v_setengah, 1.25, date '2027-05-03', 'retak');
  select v.stok into v_stok_setengah from public.v_barang_jadi v where v.template_id = v_setengah;
  v_ok := v_ok and v_stok_setengah = 2.75 and v_rejeck.harga = 600 and v_rejeck.rugi = 750;
  v_rejeck := public.ubah_rejeck_stok(v_rejeck.id, 2, date '2027-05-04', 'diperbaiki');
  select v.stok into v_stok_setengah from public.v_barang_jadi v where v.template_id = v_setengah;
  v_ok := v_ok and v_stok_setengah = 2 and v_rejeck.rugi = 1200;
  perform public.hapus_rejeck_stok(v_rejeck.id);
  select v.stok into v_stok_setengah from public.v_barang_jadi v where v.template_id = v_setengah;
  v_ok := v_ok and v_stok_setengah = 4;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('107. rejeck barang jadi/setengah jadi, rugi, koreksi, hapus, dan stok kurang',
          v_ok, 'jadi=' || v_stok_jadi || ', setengah=' || v_stok_setengah
          || ', stok kurang ditolak=' || v_tolak || ', saldo utuh=' || v_tidak_berubah
          || ', rugi tercatat=' || coalesce(v_rugi::text, 'null') || ' ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('107. rejeck barang jadi/setengah jadi, rugi, koreksi, hapus, dan stok kurang',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 108. return bisa masuk ke stok barang jadi atau setengah jadi ===

do $$
declare
  v_jadi uuid := '00000000-0000-4000-8000-0000000001e0';
  v_setengah uuid := '00000000-0000-4000-8000-0000000001e1';
  v_kirim public.pengiriman;
  v_baris uuid;
  v_return_jadi public.return_barang;
  v_return_setengah public.return_barang;
  v_rejeck public.rejeck_stok;
  v_stok_jadi numeric := -1;
  v_stok_setengah numeric := -1;
  v_dikembalikan_jadi int := -1;
  v_dikembalikan_setengah int := -1;
  v_hapus_ditolak boolean := false;
  v_sisa_ditolak boolean := false;
  v_ok boolean := false;
begin
  insert into public.template (id, pemilik, nama, jenis, harga_jual) values
    (v_jadi, '00000000-0000-4000-8000-000000000031', 'Barang Return Jadi Uji', 'jadi', 5000),
    (v_setengah, '00000000-0000-4000-8000-000000000031', 'Barang Return Setengah Uji', 'setengah2', 0);
  insert into public.template_packing (id, nama, muat)
  values ('00000000-0000-4000-8000-0000000001e2', 'Paket Return Uji', 100);
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total)
  values ('00000000-0000-4000-8000-000000000031', v_jadi, 'Barang Return Jadi Uji', 5, 2500, 12500);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_kirim := public.catat_pengiriman(date '2028-12-30', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 3, 'pembeli', 'Uji Return',
                       'paket_id', '00000000-0000-4000-8000-0000000001e2', 'jumlah_paket', 1)));
  select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;

  v_return_jadi := public.catat_return_stok(v_baris, 1, 'barang_jadi', null, date '2028-12-31', '');
  v_return_setengah := public.catat_return_stok(v_baris, 2, 'setengah', v_setengah, date '2028-12-31', '');

  select v.stok into v_stok_jadi from public.v_barang_jadi v where v.template_id = v_jadi;
  select v.stok into v_stok_setengah from public.v_barang_jadi v where v.template_id = v_setengah;
  select v.dikembalikan into v_dikembalikan_jadi
    from public.v_stok_harian v where v.tanggal = date '2028-12-31' and v.template_id = v_jadi;
  select v.dikembalikan into v_dikembalikan_setengah
    from public.v_stok_harian v where v.tanggal = date '2028-12-31' and v.template_id = v_setengah;
  v_ok := v_stok_jadi = 3 and v_stok_setengah = 2
          and v_return_jadi.hasil_hpp_buah = 2500
          and v_return_setengah.hasil_hpp_buah = 2500
          and v_dikembalikan_jadi = 1 and v_dikembalikan_setengah = 2;

  reset role;
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total)
  values ('00000000-0000-4000-8000-000000000031', v_jadi, 'Barang Return Jadi Uji', 1, 4000, 4000);
  set local role authenticated;
  v_rejeck := public.catat_rejeck_stok(v_jadi, 1, date '2029-01-01', 'uji HPP return');
  v_ok := v_ok and v_rejeck.harga = 2714.29;

  begin
    perform public.catat_return_stok(v_baris, 1, 'barang_jadi', null, date '2028-12-31', '');
  exception when raise_exception then
    v_sisa_ditolak := sqlerrm like '%sisa yang bisa di-return 0 buah%';
  end;

  perform public.catat_pengiriman(date '2029-01-02', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 3, 'pembeli', 'Uji Pakai Return',
                       'paket_id', '00000000-0000-4000-8000-0000000001e2', 'jumlah_paket', 1)));
  begin
    perform public.hapus_return(v_return_jadi.id);
  exception when raise_exception then
    v_hapus_ditolak := sqlerrm like '%sudah dipakai atau dikirim%';
  end;

  reset role;
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total)
  values ('00000000-0000-4000-8000-000000000031', v_jadi, 'Barang Return Jadi Uji', 1, 4000, 4000);
  select v.stok into v_stok_jadi from public.v_barang_jadi v where v.template_id = v_jadi;
  select v.stok into v_stok_setengah from public.v_barang_jadi v where v.template_id = v_setengah;
  v_ok := v_ok and v_sisa_ditolak and v_hapus_ditolak and v_stok_jadi = 1 and v_stok_setengah = 2;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('108. return masuk stok jadi/setengah jadi, HPP tetap, batas kirim dan hapus aman',
          v_ok, 'jadi=' || v_stok_jadi || ', setengah=' || v_stok_setengah
          || ', HPP=' || v_rejeck.harga || ', batas return ditolak=' || v_sisa_ditolak
          || ', hapus setelah dipakai ditolak=' || v_hapus_ditolak);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('108. return masuk stok jadi/setengah jadi, HPP tetap, batas kirim dan hapus aman',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 109. SO menolak HPP nol tanpa mengubah stok atau nominal ===

do $$
declare
  v_template uuid := '00000000-0000-4000-8000-0000000002f0';
  v_rpc_nol_ditolak boolean := false;
  v_tulis_langsung_ditolak boolean := false;
  v_stok numeric := -1;
  v_nilai numeric := -1;
  v_baris int := -1;
begin
  insert into public.template (id, pemilik, nama, jenis)
  values (v_template, '00000000-0000-4000-8000-000000000031', 'Uji SO HPP Positif', 'jadi');

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  begin
    perform public.tambah_stok_barang_jadi(v_template, 1, 0, current_date, 'hpp nol');
  exception when raise_exception then
    v_rpc_nol_ditolak := sqlerrm like '%HPP per satuan harus lebih dari nol%';
  end;
  begin
    insert into public.penyesuaian_stok_barang (template_id, jumlah, harga)
    values (v_template, 1, 0);
  exception when raise_exception then
    v_tulis_langsung_ditolak := sqlerrm like '%HPP per satuan harus lebih dari nol%';
  end;
  perform public.tambah_stok_barang_jadi(v_template, 2, 1250, current_date, 'hpp valid');

  select v.stok into v_stok from public.v_barang_jadi v where v.template_id = v_template;
  select coalesce(sum(n.nilai), 0), count(*) into v_nilai, v_baris
    from public.penyesuaian_stok_barang n where n.template_id = v_template;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('109. SO menolak HPP nol tanpa mengubah stok atau nominal',
          v_rpc_nol_ditolak and v_tulis_langsung_ditolak
          and v_stok = 2 and v_nilai = 2500 and v_baris = 1,
          'HPP nol ditolak RPC=' || v_rpc_nol_ditolak
          || ', tulis langsung=' || v_tulis_langsung_ditolak || ', stok=' || v_stok
          || ', nilai=' || v_nilai || ', baris=' || v_baris);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('109. SO menolak HPP nol tanpa mengubah stok atau nominal',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 110. anon tidak punya hak tabel lama maupun tabel baru ===

do $$
declare
  v_gran_lama int := -1;
  v_gran_baru boolean := false;
begin
  select count(*) into v_gran_lama
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and (has_table_privilege('anon', c.oid, 'SELECT')
       or has_table_privilege('anon', c.oid, 'INSERT')
       or has_table_privilege('anon', c.oid, 'UPDATE')
       or has_table_privilege('anon', c.oid, 'DELETE')
       or has_table_privilege('anon', c.oid, 'TRUNCATE')
       or has_table_privilege('anon', c.oid, 'REFERENCES')
       or has_table_privilege('anon', c.oid, 'TRIGGER'));

  create table public.uji_anon_default_acl (id integer);
  v_gran_baru := has_table_privilege('anon', 'public.uji_anon_default_acl', 'SELECT')
    or has_table_privilege('anon', 'public.uji_anon_default_acl', 'INSERT')
    or has_table_privilege('anon', 'public.uji_anon_default_acl', 'UPDATE')
    or has_table_privilege('anon', 'public.uji_anon_default_acl', 'DELETE')
    or has_table_privilege('anon', 'public.uji_anon_default_acl', 'TRUNCATE')
    or has_table_privilege('anon', 'public.uji_anon_default_acl', 'REFERENCES')
    or has_table_privilege('anon', 'public.uji_anon_default_acl', 'TRIGGER');
  drop table public.uji_anon_default_acl;

  insert into uji (nama, lulus, catatan)
  values ('110. anon tidak punya hak tabel lama maupun tabel baru',
          v_gran_lama = 0 and not v_gran_baru,
          'relasi lama berhak anon=' || v_gran_lama || ', hak pada tabel baru=' || v_gran_baru);
exception when others then
  drop table if exists public.uji_anon_default_acl;
  insert into uji (nama, lulus, catatan)
  values ('110. anon tidak punya hak tabel lama maupun tabel baru',
          false, 'galat: ' || sqlerrm);
end $$;

-- === bersihkan data contoh (sebelum laporan, supaya paste ulang selalu mulai bersih) ===
-- Urutannya penting: baris kirim lebih dulu, supaya pemicu pengembalian stok packing masih
-- menemukan bahan packing-nya, dan format paket lebih dulu dari daftar packingnya sendiri.

-- === 111. return barang jadi tanpa provenance hanya boleh masuk sebagai barang utuh ===

do $$
declare
  v_jadi uuid := gen_random_uuid();
  v_kirim public.pengiriman;
  v_baris uuid;
  v_return public.return_barang;
  v_ditolak boolean := false;
  v_snapshot_tetap boolean := false;
  v_stok_bahan_awal numeric := -1;
  v_stok_bahan_akhir numeric := -1;
  v_stok_jadi numeric := -1;
  v_n_return int := -1;
  v_n_bagian int := -1;
begin
  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values (v_jadi, '00000000-0000-4000-8000-000000000031', 'Uji Return Tanpa Provenance', 'jadi', 5000);
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total)
  values ('00000000-0000-4000-8000-000000000031', v_jadi, 'Uji Return Tanpa Provenance', 2, 2500, 5000);
  select kuantitas into v_stok_bahan_awal
    from public.bahan where id = '00000000-0000-4000-8000-000000000061';

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v_kirim := public.catat_pengiriman(date '2099-12-31', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 1, 'pembeli', 'Uji provenance')));
  select id into v_baris from public.pengiriman_barang where pengiriman_id = v_kirim.id;

  reset role;
  update public.pengiriman_barang
     set komposisi_snapshot = null, paket_snapshot = null
   where id = v_baris;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.ubah_pengiriman(v_kirim.id, date '2099-12-31', jsonb_build_array(
    jsonb_build_object('id', v_baris, 'template_id', v_jadi, 'jumlah', 2, 'pembeli', 'Uji provenance')));
  select komposisi_snapshot is null and paket_snapshot is null
    into v_snapshot_tetap
    from public.pengiriman_barang
   where id = v_baris;

  begin
    perform public.catat_return(v_baris, 1,
      '[{"bahan_id":"00000000-0000-4000-8000-000000000061","jumlah":1,"tindakan":"stok"}]'::jsonb);
  exception when raise_exception then
    v_ditolak := sqlerrm like '%tidak menyimpan komposisi produksi%';
  end;

  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;
  select count(*) into v_n_bagian
    from public.return_bagian b join public.return_barang r on r.id = b.return_id
   where r.pengiriman_barang_id = v_baris;
  select kuantitas into v_stok_bahan_akhir
    from public.bahan where id = '00000000-0000-4000-8000-000000000061';

  v_return := public.catat_return_stok(v_baris, 2, 'barang_jadi', null, date '2099-12-31', 'uji provenance');
  select stok into v_stok_jadi from public.v_barang_jadi where template_id = v_jadi;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('111. return barang jadi tanpa provenance hanya boleh masuk sebagai barang utuh',
          v_ditolak and v_snapshot_tetap and v_n_return = 0 and v_n_bagian = 0
          and v_stok_bahan_awal = v_stok_bahan_akhir
          and v_return.hasil_tipe = 'barang_jadi' and v_stok_jadi = 2,
          'ditolak=' || v_ditolak || ', catatan=' || v_n_return || ', bagian=' || v_n_bagian
          || ', stok bahan=' || v_stok_bahan_awal || '->' || v_stok_bahan_akhir
          || ', hasil=' || v_return.hasil_tipe || ', stok jadi=' || v_stok_jadi);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('111. return barang jadi tanpa provenance hanya boleh masuk sebagai barang utuh',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 112. Return Urai memakai HPP setengah jadi, batas kuantitas, dan ledger stok tanpa hitung ganda ===

do $$
declare
  v_bahan uuid := gen_random_uuid();
  v_setengah uuid := gen_random_uuid();
  v_jadi uuid := gen_random_uuid();
  v_packing uuid := gen_random_uuid();
  v_paket uuid := gen_random_uuid();
  v_kirim public.pengiriman;
  v_kirim_parsial public.pengiriman;
  v_baris uuid;
  v_baris_parsial uuid;
  v_return_1 public.return_barang;
  v_return_2 public.return_barang;
  v_hpp numeric := -1;
  v_hpp_snapshot numeric := -1;
  v_hpp_kemasan numeric := -1;
  v_packing_awal numeric := -1;
  v_packing_kirim numeric := -1;
  v_packing_return numeric := -1;
  v_stok_jadi_awal numeric := -1;
  v_stok_jadi_kirim numeric := -1;
  v_stok_jadi_return numeric := -1;
  v_stok_bahan_awal numeric := -1;
  v_stok_bahan_kirim numeric := -1;
  v_stok_bahan_return numeric := -1;
  v_stok_setengah_awal numeric := -1;
  v_stok_setengah_return numeric := -1;
  v_stok_setengah_hapus numeric := -1;
  v_berlebih_ditolak boolean := false;
  v_komponen_kurang_ditolak boolean := false;
  v_packing_berlebih_ditolak boolean := false;
  v_packing_kurang_ditolak boolean := false;
  v_packing_hilang_ditolak boolean := false;
  v_tidak_terbagi_ditolak boolean := false;
  v_n_return int := 0;
  v_n_urai int := 0;
  v_n_packing int := 0;
  v_n_rejeck int := 0;
  v_rugi numeric := -1;
  v_msg text := '';
begin
  insert into public.bahan
    (id, pemilik, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung, produk_per_kemasan, isi_per_kemasan)
  values
    (v_bahan, '00000000-0000-4000-8000-000000000031', 'Uji Return Urai',
     'Bahan Uji Return Urai', 'BHN-UJI-URAI-112', 1500, 0, 'buah', 'piece', 0, 0);
  insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
  values ('00000000-0000-4000-8000-000000000031', v_bahan, date '2099-12-01', 20, 20, 1500);
  perform fun.sinkron_bahan(v_bahan);

  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values
    (v_setengah, '00000000-0000-4000-8000-000000000031', 'Komponen Uji Return Urai', 'setengah3', 0),
    (v_jadi, '00000000-0000-4000-8000-000000000031', 'Produk Uji Return Urai', 'jadi', 10000);
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values (v_setengah, v_bahan, 1, 1);
  insert into public.template_bahan (template_id, komponen_id, jumlah, urutan)
  values (v_jadi, v_setengah, 1, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.catat_produksi(v_setengah, 10, date '2099-12-10', 'Produksi komponen HPP Rp1.500');
  perform public.catat_produksi(v_jadi, 10, date '2099-12-11', 'Produksi barang jadi uji');

  insert into public.packing
    (id, pemilik, kategori, nama, kode, satuan, harga, kuantitas)
  values
    (v_packing, '00000000-0000-4000-8000-000000000031', 'Uji Return Urai',
     'Dus Uji Return Urai', 'PKG-UJI-URAI-112', 'buah', 2500, 0);
  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values ('00000000-0000-4000-8000-000000000031', v_packing, date '2099-12-01', 100, 100, 2500);
  reset role;
  perform fun.sinkron_packing(v_packing);
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into public.template_packing (id, nama, muat)
  values (v_paket, 'Paket Uji Return Urai', 5);
  insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
  values (v_paket, v_packing, 1, 1);

  select kuantitas into v_packing_awal from public.packing where id = v_packing;
  select stok into v_stok_jadi_awal from public.v_barang_jadi where template_id = v_jadi;
  select kuantitas into v_stok_bahan_awal from public.bahan where id = v_bahan;
  select stok into v_stok_setengah_awal from public.v_barang_jadi where template_id = v_setengah;

  v_kirim := public.catat_pengiriman(date '2099-12-29', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 5, 'pembeli', 'Uji Return Urai',
                       'paket_id', v_paket, 'jumlah_paket', 5)));
  select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;
  select (b.komposisi_snapshot #>> '{items,0,harga}')::numeric,
         (b.paket_snapshot #>> '{paket,0,items,0,harga}')::numeric
    into v_hpp_snapshot, v_hpp_kemasan
    from public.pengiriman_barang b where b.id = v_baris;
  select hpp_buah into v_hpp from public.produksi
   where template_id = v_setengah order by tanggal desc, dibuat_pada desc limit 1;
  select stok into v_stok_jadi_kirim from public.v_barang_jadi where template_id = v_jadi;
  select kuantitas into v_stok_bahan_kirim from public.bahan where id = v_bahan;
  select stok into v_stok_setengah_return from public.v_barang_jadi where template_id = v_setengah;
  select kuantitas into v_packing_kirim from public.packing where id = v_packing;

  begin
    perform public.catat_return_urai(v_baris, 2,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 2, 'perbaiki', 0.5, 'buang', 0)),
      '[]'::jsonb);
  exception when raise_exception then
    v_berlebih_ditolak := sqlerrm like '%tidak boleh melebihi%';
    if not v_berlebih_ditolak then v_msg := v_msg || 'komponen berlebih: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;
  if v_n_return <> 0 then v_msg := v_msg || 'return komponen berlebih sempat tersimpan; '; end if;

  begin
    perform public.catat_return_urai(v_baris, 2,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 1, 'perbaiki', 0.5, 'buang', 0)),
      '[]'::jsonb);
  exception when raise_exception then
    v_komponen_kurang_ditolak := sqlerrm like '%harus sama dengan jumlah%';
    if not v_komponen_kurang_ditolak then v_msg := v_msg || 'komponen kurang: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;
  if v_n_return <> 0 then v_msg := v_msg || 'return komponen kurang sempat tersimpan; '; end if;

  begin
    perform public.catat_return_urai(v_baris, 2,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 1, 'perbaiki', 0.5, 'buang', 0.5)),
      '[]'::jsonb);
  exception when raise_exception then
    v_packing_hilang_ditolak := sqlerrm like '%Pembagian bekal harus sesuai snapshot%';
    if not v_packing_hilang_ditolak then v_msg := v_msg || 'bekal tidak diisi: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;
  if v_n_return <> 0 then v_msg := v_msg || 'return tanpa bekal sempat tersimpan; '; end if;

  begin
    perform public.catat_return_urai(v_baris, 2,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 1, 'perbaiki', 0.5, 'buang', 0.5)),
      jsonb_build_array(jsonb_build_object(
        'paket_id', v_paket, 'jenis', 'packing', 'stok_id', v_packing,
        'baik', 1, 'perbaiki', 0.25, 'buang', 0.25)));
  exception when raise_exception then
    v_packing_kurang_ditolak := sqlerrm like '%harus sama dengan jumlah%';
    if not v_packing_kurang_ditolak then v_msg := v_msg || 'bekal kurang: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;
  if v_n_return <> 0 then v_msg := v_msg || 'return bekal kurang sempat tersimpan; '; end if;

  begin
    perform public.catat_return_urai(v_baris, 2,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 1, 'perbaiki', 0.5, 'buang', 0.5)),
      jsonb_build_array(jsonb_build_object(
        'paket_id', v_paket, 'jenis', 'packing', 'stok_id', v_packing,
        'baik', 2.001, 'perbaiki', 0, 'buang', 0)));
  exception when raise_exception then
    v_packing_berlebih_ditolak := sqlerrm like '%tidak boleh melebihi%';
    if not v_packing_berlebih_ditolak then v_msg := v_msg || 'bekal berlebih: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;
  if v_n_return <> 0 then v_msg := v_msg || 'return bekal berlebih sempat tersimpan; '; end if;

  v_return_1 := public.catat_return_urai(v_baris, 2,
    jsonb_build_array(jsonb_build_object(
      'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 1, 'perbaiki', 0.5, 'buang', 0.5)),
    jsonb_build_array(jsonb_build_object(
      'paket_id', v_paket, 'jenis', 'packing', 'stok_id', v_packing,
      'baik', 1.5, 'perbaiki', 0.25, 'buang', 0.25)),
    date '2099-12-30', 'Uji alokasi komponen');

  v_stok_jadi_return := (select stok from public.v_barang_jadi where template_id = v_jadi);
  v_stok_bahan_return := (select kuantitas from public.bahan where id = v_bahan);
  v_stok_setengah_return := (select stok from public.v_barang_jadi where template_id = v_setengah);
  v_packing_return := (select kuantitas from public.packing where id = v_packing);
  select count(*) into v_n_rejeck
    from public.rejeck_bahan r
    join public.return_bagian b on b.rejeck_id = r.id
   where b.return_id = v_return_1.id;
  select count(*) into v_n_urai from public.return_bagian
   where return_id = v_return_1.id and tindakan = 'perbaiki';
  select count(*) into v_n_packing from public.return_packing_bagian
   where return_id = v_return_1.id and tindakan = 'buang' and harga = 2500;
  select coalesce(sum(rugi), 0) into v_rugi from public.return_barang where id = v_return_1.id;

  v_return_2 := public.catat_return_urai(v_baris, 3,
    jsonb_build_array(jsonb_build_object(
      'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 3, 'perbaiki', 0, 'buang', 0)),
    jsonb_build_array(jsonb_build_object(
      'paket_id', v_paket, 'jenis', 'packing', 'stok_id', v_packing,
      'baik', 3, 'perbaiki', 0, 'buang', 0)),
    date '2099-12-30', 'Uji return lanjutan');
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris;

  if v_stok_jadi_kirim <> v_stok_jadi_awal - 5
     or v_stok_jadi_return <> v_stok_jadi_kirim
     or v_hpp_snapshot <> v_hpp
     or v_hpp_kemasan <> 2500
     or v_stok_bahan_kirim <> v_stok_bahan_awal
     or v_stok_setengah_return <> v_stok_setengah_awal
     or v_stok_bahan_return <> v_stok_bahan_kirim + 1
     or v_packing_return <> v_packing_kirim + 1.5
     or v_return_1.rugi <> 1375
     or v_n_rejeck <> 1
     or v_n_urai <> 1
     or v_n_packing <> 1
     or v_n_return <> 2 then
    v_msg := v_msg || 'nilai/ledger salah: jadi ' || v_stok_jadi_kirim || '->' || v_stok_jadi_return
      || ', HPP ' || v_hpp_snapshot || '/' || v_hpp || ', HPP packing ' || v_hpp_kemasan
      || ', bahan ' || v_stok_bahan_kirim || '->' || v_stok_bahan_return
      || ', setengah ' || v_stok_setengah_awal || '->' || v_stok_setengah_return
      || ', packing ' || v_packing_kirim || '->' || v_packing_return
      || ', rugi ' || v_return_1.rugi || ', detail ' || v_n_urai || '/' || v_n_packing
      || ', rejeck ' || v_n_rejeck || ', return ' || v_n_return || '; ';
  end if;

  perform public.hapus_return(v_return_2.id);
  perform public.hapus_return(v_return_1.id);
  v_stok_setengah_hapus := (select stok from public.v_barang_jadi where template_id = v_setengah);
  select kuantitas into v_packing_return from public.packing where id = v_packing;
  select count(*) into v_n_rejeck
    from public.rejeck_bahan r
    join public.return_bagian b on b.rejeck_id = r.id
   where b.return_id in (v_return_1.id, v_return_2.id);
  select count(*) into v_n_urai from public.return_bagian
   where return_id in (v_return_1.id, v_return_2.id);
  select count(*) into v_n_packing from public.return_packing_bagian
   where return_id in (v_return_1.id, v_return_2.id);
  if v_stok_setengah_hapus <> v_stok_setengah_awal
     or v_packing_return <> v_packing_kirim
     or v_n_rejeck <> 0 or v_n_urai <> 0 or v_n_packing <> 0 then
    v_msg := v_msg || 'hapus tidak memulihkan ledger: setengah ' || v_stok_setengah_hapus
      || ', packing ' || v_packing_return || ', rejeck ' || v_n_rejeck
      || ', detail ' || v_n_urai || '/' || v_n_packing || '; ';
  end if;

  -- Return parsial kemasan harus ditolak bila rasio snapshot tidak dapat dinyatakan tepat
  -- sampai 0,001; tidak boleh diam-diam dibulatkan.
  v_kirim_parsial := public.catat_pengiriman(date '2098-12-31', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 3, 'pembeli', 'Uji rasio return',
                       'paket_id', v_paket, 'jumlah_paket', 1)));
  select b.id into v_baris_parsial from public.pengiriman_barang b where b.pengiriman_id = v_kirim_parsial.id;
  begin
    perform public.catat_return_urai(v_baris_parsial, 1,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'bahan', 'stok_id', v_bahan, 'baik', 1, 'perbaiki', 0, 'buang', 0)),
      jsonb_build_array(jsonb_build_object(
        'paket_id', v_paket, 'jenis', 'packing', 'stok_id', v_packing,
        'baik', 0.333, 'perbaiki', 0, 'buang', 0)));
  exception when raise_exception then
    v_tidak_terbagi_ditolak := sqlerrm like '%tidak terbagi tepat%';
    if not v_tidak_terbagi_ditolak then v_msg := v_msg || 'rasio pecahan: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_return from public.return_barang where pengiriman_barang_id = v_baris_parsial;
  if v_n_return <> 0 then v_msg := v_msg || 'rasio tidak tepat sempat tersimpan; '; end if;
  perform public.hapus_pengiriman(v_kirim_parsial.id);

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('112. Return Urai menyimpan HPP komponen, membatasi kuantitas, dan menggerakkan stok tanpa hitung ganda',
          v_berlebih_ditolak and v_komponen_kurang_ditolak
          and v_packing_berlebih_ditolak and v_packing_kurang_ditolak
          and v_packing_hilang_ditolak and v_tidak_terbagi_ditolak
          and v_n_return = 0
          and v_stok_jadi_return = v_stok_jadi_kirim
          and v_hpp_snapshot = v_hpp and v_hpp_kemasan = 2500
          and v_stok_bahan_return = v_stok_bahan_kirim + 1
          and v_stok_setengah_hapus = v_stok_setengah_awal
          and v_packing_return = v_packing_kirim
          and v_n_rejeck = 0 and v_n_urai = 0 and v_n_packing = 0
          and trim(v_msg) = '',
          'lebih ditolak=' || v_berlebih_ditolak || ', komponen kurang ditolak=' || v_komponen_kurang_ditolak
          || ', bekal berlebih ditolak=' || v_packing_berlebih_ditolak
          || ', bekal kurang ditolak=' || v_packing_kurang_ditolak
          || ', bekal hilang ditolak=' || v_packing_hilang_ditolak
          || ', rasio pecahan ditolak=' || v_tidak_terbagi_ditolak
          || ', HPP komponen=' || v_hpp_snapshot || '/' || v_hpp
          || ', HPP packing=' || v_hpp_kemasan
          || ', stok barang jadi setelah urai=' || v_stok_jadi_return
          || ', ' || coalesce(nullif(v_msg, ''), 'ledger bersih setelah hapus'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('112. Return Urai menyimpan HPP komponen, membatasi kuantitas, dan menggerakkan stok tanpa hitung ganda',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 112b. Return Urai mencatat packing resep produk sebagai daun stok ===

do $$
declare
  v_packing uuid := gen_random_uuid();
  v_produk uuid := gen_random_uuid();
  v_kirim public.pengiriman;
  v_baris uuid;
  v_return public.return_barang;
  v_snapshot jsonb;
  v_snapshot_update jsonb;
  v_stok_kirim numeric := -1;
  v_stok_return numeric := -1;
  v_stok_hapus numeric := -1;
  v_stok_jadi_kirim numeric := -1;
  v_stok_jadi_return numeric := -1;
  v_jumlah_detail int := 0;
  v_n_antara int := 0;
begin
  insert into public.packing
    (id, pemilik, kategori, nama, kode, satuan, harga, kuantitas)
  values
    (v_packing, '00000000-0000-4000-8000-000000000031', 'Uji Return Packing Produk',
     'Packing Resep Produk Uji', 'PKG-UJI-URAI-PRODUK', 'buah', 2500, 0);
  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values ('00000000-0000-4000-8000-000000000031', v_packing, date '2099-12-01', 10, 10, 2500);
  perform fun.sinkron_packing(v_packing);

  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values
    (v_produk, '00000000-0000-4000-8000-000000000031',
     'Produk Uji Packing Resep', 'jadi', 10000);
  insert into public.template_bahan (template_id, packing_id, jumlah, urutan)
  values (v_produk, v_packing, 2, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.catat_produksi(v_produk, 2, date '2099-12-10', 'Produksi uji packing daun');
  v_kirim := public.catat_pengiriman(date '2099-12-28', jsonb_build_array(
    jsonb_build_object('template_id', v_produk, 'jumlah', 1, 'pembeli', 'Uji packing resep produk')));
  select b.id, b.komposisi_snapshot
    into v_baris, v_snapshot
    from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;
  reset role;
  update public.template_bahan set jumlah = 3 where template_id = v_produk;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.ubah_pengiriman(v_kirim.id, date '2099-12-28', jsonb_build_array(
    jsonb_build_object('id', v_baris, 'template_id', v_produk, 'jumlah', 2,
                       'pembeli', 'Uji packing resep produk')));
  select komposisi_snapshot into v_snapshot_update
    from public.pengiriman_barang where id = v_baris;
  reset role;
  update public.template_bahan set jumlah = 2 where template_id = v_produk;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select kuantitas into v_stok_kirim from public.packing where id = v_packing;
  select stok into v_stok_jadi_kirim from public.v_barang_jadi where template_id = v_produk;

  v_return := public.catat_return_urai(v_baris, 1,
    jsonb_build_array(jsonb_build_object(
      'jenis', 'packing', 'stok_id', v_packing, 'baik', 2, 'perbaiki', 0, 'buang', 0)),
    '[]'::jsonb);

  select kuantitas into v_stok_return from public.packing where id = v_packing;
  select stok into v_stok_jadi_return from public.v_barang_jadi where template_id = v_produk;
  select count(*) into v_jumlah_detail from public.return_packing_bagian
   where return_id = v_return.id and paket_id is null and packing_id = v_packing
     and tindakan = 'stok' and jumlah = 2 and harga = 2500;
  select count(*) into v_n_antara from public.return_urai_bagian where return_id = v_return.id;

  perform public.hapus_return(v_return.id);
  select kuantitas into v_stok_hapus from public.packing where id = v_packing;
  perform public.hapus_pengiriman(v_kirim.id);
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('112b. Return Urai mencatat packing resep produk sebagai daun stok',
    v_snapshot ->> 'versi' = '2'
    and v_snapshot ->> 'lengkap' = 'true'
    and v_snapshot_update = v_snapshot
    and v_snapshot #>> '{items,0,jenis}' = 'packing'
    and v_snapshot #>> '{items,0,stok_id}' = v_packing::text
    and (v_snapshot #>> '{items,0,jumlah_per_barang}')::numeric = 2
    and v_stok_return = v_stok_kirim + 2
    and v_stok_jadi_return = v_stok_jadi_kirim
    and v_jumlah_detail = 1 and v_n_antara = 0
    and v_stok_hapus = v_stok_kirim,
    'snapshot=' || coalesce(v_snapshot::text, 'null')
      || ', packing=' || v_stok_kirim || '->' || v_stok_return
      || ', barang jadi=' || v_stok_jadi_kirim || '->' || v_stok_jadi_return
      || ', rincian packing=' || v_jumlah_detail || ', antara=' || v_n_antara
      || ', packing setelah hapus=' || v_stok_hapus);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('112b. Return Urai mencatat packing resep produk sebagai daun stok',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 113. biaya operasional membatasi jenis, nominal, penulisan, dan baris yang terlihat ===

do $$
declare
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_hasil public.biaya_operasional;
  v_gaji public.biaya_operasional;
  v_iklan public.biaya_operasional;
  v_alat public.biaya_operasional;
  v_jenis text;
  v_jumlah_kategori int := 0;
  v_staf_terlihat int := -1;
  v_semua_terlihat int := -1;
  v_tulis_langsung boolean := false;
  v_jenis_tidak_valid boolean := false;
  v_lainnya_tanpa_keterangan boolean := false;
  v_nilai_nol boolean := false;
  v_nama_gaji_wajib boolean := false;
  v_nama_alat_wajib boolean := false;
  v_ok boolean := false;
begin
  insert into public.biaya_operasional (id, pemilik, jenis, keterangan, tanggal, nilai)
  values ('00000000-0000-4000-8000-0000000001f0', v_admin, 'sewa', 'Sewa kantor', date '2027-04-01', 500000);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_hasil := public.catat_biaya_operasional('listrik', 'Tagihan April', date '2027-04-02', 1234.567);
  v_gaji := public.catat_biaya_operasional('gaji_karyawan', 'Sari Wulandari', date '2027-04-03', 250000);
  v_iklan := public.catat_biaya_operasional('marketing_iklan', 'Iklan marketplace', date '2027-04-03', 100000);
  v_alat := public.catat_biaya_operasional('alat_produksi', 'Bor listrik', date '2027-04-03', 500000);
  foreach v_jenis in array array[
    'gaji_karyawan', 'listrik', 'kuota_wifi', 'marketing_iklan', 'infaq_sedekah',
    'kendaraan', 'mesin_cetak', 'ongkir_bongkar', 'gaji_borongan',
    'uang_jalan_luar_kota', 'bangunan', 'admin_bank', 'lainnya', 'alat_produksi'
  ] loop
    perform public.catat_biaya_operasional(v_jenis, 'Uji ' || v_jenis, date '2027-04-04', 1000);
    v_jumlah_kategori := v_jumlah_kategori + 1;
  end loop;
  select count(*) into v_staf_terlihat from public.biaya_operasional;

  begin
    insert into public.biaya_operasional (pemilik, jenis, keterangan, tanggal, nilai)
    values (v_staf, 'internet', 'Tulis langsung', current_date, 1000);
  exception when insufficient_privilege then
    v_tulis_langsung := true;
  end;
  begin
    perform public.catat_biaya_operasional('gaji', 'Gaji', current_date, 1000);
  exception when raise_exception then
    v_jenis_tidak_valid := sqlerrm like '%tidak dikenal%';
  end;
  begin
    perform public.catat_biaya_operasional('lainnya', '', current_date, 1000);
  exception when raise_exception then
    v_lainnya_tanpa_keterangan := sqlerrm like '%Isi keterangan%';
  end;
  begin
    perform public.catat_biaya_operasional('gaji_karyawan', '', current_date, 1000);
  exception when raise_exception then
    v_nama_gaji_wajib := sqlerrm like '%Nama atau keterangan%';
  end;
  begin
    perform public.catat_biaya_operasional('alat_produksi', '', current_date, 1000);
  exception when raise_exception then
    v_nama_alat_wajib := sqlerrm like '%Nama atau keterangan%';
  end;
  begin
    perform public.catat_biaya_operasional('internet', 'Tagihan', current_date, 0);
  exception when raise_exception then
    v_nilai_nol := sqlerrm like '%lebih dari nol%';
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_semua_terlihat from public.biaya_operasional;
  v_ok := v_hasil.pemilik = v_staf and v_hasil.jenis = 'listrik'
          and v_hasil.keterangan = 'Tagihan April' and v_hasil.tanggal = date '2027-04-02'
          and v_hasil.nilai = 1234.57 and v_jumlah_kategori = 14
          and v_staf_terlihat = 18 and v_semua_terlihat = 19
          and v_gaji.jenis = 'gaji_karyawan' and v_gaji.keterangan = 'Sari Wulandari'
          and v_iklan.jenis = 'marketing_iklan' and v_alat.jenis = 'alat_produksi'
          and v_tulis_langsung and v_jenis_tidak_valid
          and v_lainnya_tanpa_keterangan and v_nilai_nol
          and v_nama_gaji_wajib and v_nama_alat_wajib;

  insert into uji (nama, lulus, catatan)
  values ('113. biaya operasional membatasi kategori, nominal, penulisan, dan baris yang terlihat',
          v_ok, 'nilai=' || v_hasil.nilai || ', terlihat staf=' || v_staf_terlihat
               || ', terlihat admin=' || v_semua_terlihat
               || ', tulis langsung=' || v_tulis_langsung
               || ', validasi jenis/lainnya/nilai=' || v_jenis_tidak_valid || '/'
               || v_lainnya_tanpa_keterangan || '/' || v_nilai_nol
               || ', kategori tercatat=' || v_jumlah_kategori
               || ', kategori gaji/iklan/alat=' || v_gaji.jenis || '/'
               || v_iklan.jenis || '/' || v_alat.jenis
               || ', nama wajib=' || v_nama_gaji_wajib || '/' || v_nama_alat_wajib);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('113. biaya operasional membatasi kategori, nominal, penulisan, dan baris yang terlihat',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 114. gaji batch menghitung prorata secara atomik dan biaya menyimpan periode pemakaian ===

do $$
declare
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_hasil public.biaya_operasional;
  v_jumlah int := 0;
  v_jumlah_gagal int := 0;
  v_total numeric := 0;
  v_batch_gagal boolean := false;
  v_nama_wajib boolean := false;
  v_rincian_wajib boolean := false;
  v_periode_tidak_valid boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  select count(*) into v_jumlah
    from public.catat_gaji_operasional_banyak(
      date '2027-05-01',
      jsonb_build_array(
        jsonb_build_object('nama', 'Gaji Uji Hadir', 'gaji_pokok', 2200000, 'hari_kerja_terjadwal', 22, 'hari_tanpa_upah', 0),
        jsonb_build_object('nama', 'Gaji Uji Cuti Dibayar', 'gaji_pokok', 2200000, 'hari_kerja_terjadwal', 22, 'hari_tanpa_upah', 0),
        jsonb_build_object('nama', 'Gaji Uji Satu Absen', 'gaji_pokok', 2200000, 'hari_kerja_terjadwal', 22, 'hari_tanpa_upah', 1),
        jsonb_build_object('nama', 'Gaji Uji Beberapa Absen', 'gaji_pokok', 2200000, 'hari_kerja_terjadwal', 22, 'hari_tanpa_upah', 3)
      )
    );
  select sum(nilai) into v_total
    from public.biaya_operasional
   where pemilik = v_staf
     and tanggal = date '2027-05-01'
     and keterangan in ('Gaji Uji Hadir', 'Gaji Uji Cuti Dibayar', 'Gaji Uji Satu Absen', 'Gaji Uji Beberapa Absen');

  begin
    perform public.catat_gaji_operasional_banyak(
      date '2027-05-01',
      jsonb_build_array(
        jsonb_build_object('nama', 'Gaji Uji Jangan Simpan', 'gaji_pokok', 1000, 'hari_kerja_terjadwal', 20, 'hari_tanpa_upah', 0),
        jsonb_build_object('nama', 'Gaji Uji Invalid', 'gaji_pokok', 1000, 'hari_kerja_terjadwal', 20, 'hari_tanpa_upah', 21)
      )
    );
  exception when raise_exception then
    v_batch_gagal := lower(sqlerrm) like '%hari tanpa upah%';
  end;
  select count(*) into v_jumlah_gagal
    from public.biaya_operasional
   where pemilik = v_staf and keterangan = 'Gaji Uji Jangan Simpan';

  begin
    perform public.catat_gaji_operasional_banyak(
      date '2027-05-01',
      jsonb_build_array(
        jsonb_build_object('nama', 'Gaji Uji Nol', 'gaji_pokok', 1000, 'hari_kerja_terjadwal', 20, 'hari_tanpa_upah', 20)
      )
    );
  exception when raise_exception then
    v_batch_gagal := v_batch_gagal and lower(sqlerrm) like '%lebih dari nol%';
  end;

  begin
    perform public.catat_gaji_operasional_banyak(
      date '2027-05-01',
      jsonb_build_array(
        jsonb_build_object('nama', ' ', 'gaji_pokok', 1000, 'hari_kerja_terjadwal', 20, 'hari_tanpa_upah', 0)
      )
    );
  exception when raise_exception then
    v_nama_wajib := lower(sqlerrm) like '%nama karyawan%';
  end;
  begin
    perform public.catat_biaya_operasional_dengan_periode(
      'listrik', '', date '2027-05-02', 100000, date '2027-04-01', date '2027-04-30'
    );
  exception when raise_exception then
    v_rincian_wajib := lower(sqlerrm) like '%isi rincian%';
  end;

  v_hasil := public.catat_biaya_operasional_dengan_periode(
    'listrik', 'Token listrik gudang', date '2027-05-02', 100000, date '2027-04-01', date '2027-04-30'
  );
  begin
    perform public.catat_biaya_operasional_dengan_periode(
      'kuota_wifi', 'Internet gudang', date '2027-05-02', 50000, date '2027-04-01', null
    );
  exception when raise_exception then
    v_periode_tidak_valid := sqlerrm like '%tanggal awal dan akhir%';
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_jumlah = 4
          and v_total = 8400000
          and v_jumlah_gagal = 0
          and v_batch_gagal
          and v_nama_wajib
          and v_rincian_wajib
          and v_periode_tidak_valid
          and v_hasil.nilai = 100000
          and v_hasil.periode_mulai = date '2027-04-01'
          and v_hasil.periode_selesai = date '2027-04-30'
          and round(v_hasil.nilai / 30, 2) = 3333.33;

  insert into uji (nama, lulus, catatan)
  values ('114. gaji batch prorata atomik dan periode biaya harian',
          v_ok, 'baris gaji=' || v_jumlah || ', total=' || v_total
               || ', baris valid saat batch gagal=' || v_jumlah_gagal
               || ', validasi batch/rincian/periode=' || v_batch_gagal || '/'
               || v_nama_wajib || '/' || v_rincian_wajib || '/' || v_periode_tidak_valid
               || ', rata-rata listrik=' || round(v_hasil.nilai / 30, 2));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('114. gaji batch prorata atomik dan periode biaya harian',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 115. absensi harian dipakai ke gaji bulanan, sedangkan borongan tetap terpisah ===

do $$
declare
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_absensi_batas public.karyawan;
  v_absensi_cuti public.karyawan;
  v_jumlah_gaji int := 0;
  v_jumlah_absensi int := 0;
  v_absen_tanpa_upah int := 0;
  v_jumlah_gagal int := 0;
  v_nilai_bulanan numeric := 0;
  v_nilai_cuti numeric := 0;
  v_borongan public.biaya_operasional;
  v_gaji_gagal boolean := false;
  v_absensi_gagal boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_absensi_batas := public.simpan_karyawan(
    null, 'Absensi Batas', 'bulanan', 120000, 3
  );
  v_absensi_cuti := public.simpan_karyawan(
    null, 'Absensi Cuti', 'bulanan', 90000, 2
  );

  perform public.catat_absensi_karyawan_banyak(
    date '2027-05-01',
    jsonb_build_array(
      jsonb_build_object('nama', 'Absensi Batas', 'status', 'hadir'),
      jsonb_build_object('nama', 'Absensi Cuti', 'status', 'hadir')
    )
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-05-02',
    jsonb_build_array(
      jsonb_build_object('nama', 'Absensi Batas', 'status', 'hadir'),
      jsonb_build_object('nama', 'Absensi Cuti', 'status', 'tidak_dijadwalkan', 'keterangan', 'Hari libur terjadwal')
    )
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-05-02',
    jsonb_build_array(jsonb_build_object(
      'nama', 'Absensi Batas', 'status', 'tanpa_upah', 'keterangan', 'Tidak masuk tanpa upah'
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-05-03',
    jsonb_build_array(
      jsonb_build_object('nama', 'Absensi Batas', 'status', 'izin_dibayar', 'keterangan', 'Izin keluarga'),
      jsonb_build_object('nama', 'Absensi Cuti', 'status', 'izin_dibayar', 'keterangan', 'Cuti')
    )
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-04-30',
    jsonb_build_array(jsonb_build_object(
      'nama', 'Absensi Batas', 'status', 'tanpa_upah', 'keterangan', 'Di luar periode'
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-05-04',
    jsonb_build_array(jsonb_build_object(
      'nama', 'Absensi Batas', 'status', 'tanpa_upah', 'keterangan', 'Di luar periode'
    ))
  );
  perform public.simpan_karyawan(null, 'Absensi Jangan Simpan', 'bulanan', 1000, 1);

  select count(*) filter (where status <> 'tidak_dijadwalkan'),
         count(*) filter (where status = 'tanpa_upah')
    into v_jumlah_absensi, v_absen_tanpa_upah
    from public.absensi_karyawan
   where pemilik = v_staf
     and lower(btrim(nama)) = 'absensi batas'
     and tanggal between date '2027-05-01' and date '2027-05-03';

  select count(*) into v_jumlah_gaji
    from public.catat_gaji_operasional_dengan_absensi_banyak(
      date '2027-06-01',
      date '2027-05-01',
      date '2027-05-03',
      jsonb_build_array(
        jsonb_build_object('nama', 'Absensi Batas', 'gaji_pokok', 120000, 'hari_kerja_terjadwal', 3),
        jsonb_build_object('nama', 'Absensi Cuti', 'gaji_pokok', 90000, 'hari_kerja_terjadwal', 2)
      )
    );
  select nilai into v_nilai_bulanan
    from public.biaya_operasional
   where pemilik = v_staf
     and keterangan = 'Absensi Batas'
     and periode_gaji_mulai = date '2027-05-01'
     and periode_gaji_selesai = date '2027-05-03';
  select nilai into v_nilai_cuti
    from public.biaya_operasional
   where pemilik = v_staf
     and keterangan = 'Absensi Cuti'
     and periode_gaji_mulai = date '2027-05-01'
     and periode_gaji_selesai = date '2027-05-03';

  begin
    perform public.catat_gaji_operasional_dengan_absensi_banyak(
      date '2027-06-02',
      date '2027-05-01',
      date '2027-05-03',
      jsonb_build_array(
        jsonb_build_object('nama', 'Absensi Jangan Simpan', 'gaji_pokok', 1000, 'hari_kerja_terjadwal', 1),
        jsonb_build_object('nama', 'Absensi Batas', 'gaji_pokok', 1000, 'hari_kerja_terjadwal', 4)
      )
    );
  exception when raise_exception then
    v_gaji_gagal := lower(sqlerrm) like '%tidak cocok%';
  end;
  select count(*) into v_jumlah_gagal
    from public.biaya_operasional
   where pemilik = v_staf and keterangan = 'Absensi Jangan Simpan';

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-05-05',
      jsonb_build_array(
        jsonb_build_object('nama', 'Absensi Jangan Simpan', 'status', 'hadir'),
        jsonb_build_object('nama', 'Absensi Status Salah', 'status', 'tidak_dikenal')
      )
    );
  exception when raise_exception then
    v_absensi_gagal := lower(sqlerrm) like '%status absensi%';
  end;
  select v_jumlah_gagal + count(*) into v_jumlah_gagal
    from public.absensi_karyawan
   where pemilik = v_staf and nama = 'Absensi Jangan Simpan';

  v_borongan := public.catat_biaya_operasional(
    'gaji_borongan', 'Borongan Uji Absensi', date '2027-06-01', 20000
  );

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_jumlah_absensi = 3
          and v_absen_tanpa_upah = 1
          and v_jumlah_gaji = 2
          and v_nilai_bulanan = 80000
          and v_nilai_cuti = 90000
          and v_gaji_gagal
          and v_absensi_gagal
          and v_jumlah_gagal = 0
          and v_borongan.jenis = 'gaji_borongan';

  insert into uji (nama, lulus, catatan)
  values ('115. absensi periode, potongan, izin dibayar, atomik, dan borongan terpisah',
          v_ok, 'hari kerja dalam periode=' || v_jumlah_absensi
               || ', hari tanpa upah=' || v_absen_tanpa_upah
               || ', gaji bulanan/cuti=' || v_nilai_bulanan || '/' || v_nilai_cuti
               || ', batch tidak cocok/absensi invalid=' || v_gaji_gagal || '/' || v_absensi_gagal
               || ', baris tersimpan saat gagal=' || v_jumlah_gagal);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('115. absensi periode, potongan, izin dibayar, atomik, dan borongan terpisah',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 116. daftar karyawan menjadi sumber absensi dan gaji bulanan ===

do $$
declare
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_karyawan public.karyawan;
  v_karyawan_borongan public.karyawan;
  v_jumlah_gaji int := 0;
  v_nilai_gaji numeric := 0;
  v_absensi_terganti int := 0;
  v_gaji_terganti int := 0;
  v_duplikat_ditolak boolean := false;
  v_borongan_ditolak boolean := false;
  v_tulis_langsung_ditolak boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_karyawan := public.simpan_karyawan(
    null, 'Roster Uji Bulanan', 'bulanan', 120000, 3
  );
  v_karyawan_borongan := public.simpan_karyawan(
    null, 'Roster Uji Borongan', 'borongan', null, null
  );

  begin
    perform public.simpan_karyawan(
      null, ' roster uji bulanan ', 'bulanan', 100000, 3
    );
  exception when unique_violation then
    v_duplikat_ditolak := true;
  end;

  begin
    insert into public.karyawan (pemilik, nama)
    values (v_staf, 'Roster Tulis Langsung');
  exception when insufficient_privilege then
    v_tulis_langsung_ditolak := true;
  end;

  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-01',
    jsonb_build_array(jsonb_build_object('nama', v_karyawan.nama, 'status', 'hadir'))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-02',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'tanpa_upah', 'keterangan', 'Tidak masuk tanpa upah'
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-03',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'izin_dibayar', 'keterangan', 'Izin keluarga'
    ))
  );

  select count(*), coalesce(sum(nilai), 0)
    into v_jumlah_gaji, v_nilai_gaji
    from public.catat_gaji_karyawan_dengan_absensi_banyak(
      date '2027-07-05',
      date '2027-07-01',
      date '2027-07-03',
      jsonb_build_array(jsonb_build_object('karyawan_id', v_karyawan.id))
    );

  begin
    perform public.catat_gaji_karyawan_dengan_absensi_banyak(
      date '2027-07-06',
      date '2027-07-01',
      date '2027-07-03',
      jsonb_build_array(jsonb_build_object('karyawan_id', v_karyawan_borongan.id))
    );
  exception when raise_exception then
    v_borongan_ditolak := lower(sqlerrm) like '%bulanan%';
  end;

  v_karyawan := public.simpan_karyawan(
    v_karyawan.id, 'Roster Uji Bulanan Baru', 'bulanan', 120000, 3
  );
  select count(*) into v_absensi_terganti
    from public.absensi_karyawan
   where pemilik = v_staf
     and nama = v_karyawan.nama
     and tanggal between date '2027-07-01' and date '2027-07-03';
  select count(*) into v_gaji_terganti
    from public.biaya_operasional
   where pemilik = v_staf
     and jenis = 'gaji_karyawan'
     and keterangan = v_karyawan.nama
     and tanggal = date '2027-07-05'
     and nilai = 80000;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_jumlah_gaji = 1
          and v_nilai_gaji = 80000
          and v_absensi_terganti = 3
          and v_gaji_terganti = 1
          and v_duplikat_ditolak
          and v_borongan_ditolak
          and v_tulis_langsung_ditolak;

  insert into uji (nama, lulus, catatan)
  values ('116. daftar karyawan, absensi, gaji roster, dan pembaruan nama',
          v_ok, 'gaji=' || v_jumlah_gaji || '/' || v_nilai_gaji
               || ', absensi/gaji setelah ubah nama=' || v_absensi_terganti || '/' || v_gaji_terganti
               || ', validasi duplikat/borongan/tulis langsung=' || v_duplikat_ditolak || '/'
               || v_borongan_ditolak || '/' || v_tulis_langsung_ditolak);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('116. daftar karyawan, absensi, gaji roster, dan pembaruan nama',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 117. lembur masuk ke satu transaksi gaji sesuai periode ===

do $$
declare
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_karyawan public.karyawan;
  v_karyawan_tanpa_tarif public.karyawan;
  v_gaji public.biaya_operasional;
  v_jumlah_gaji int := 0;
  v_lembur_tidak_lengkap_ditolak boolean := false;
  v_alasan_ditolak boolean := false;
  v_ulangi_ditolak boolean := false;
  v_keterangan_tersimpan boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_karyawan := public.simpan_karyawan_dengan_tarif_lembur(
    null, 'Lembur Uji Bulanan', 'bulanan', 120000, 3, 20000
  );
  v_karyawan_tanpa_tarif := public.simpan_karyawan(
    null, 'Lembur Tanpa Tarif', 'bulanan', 60000, 3
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-01',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'hadir', 'jam_lembur', 2.5
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-02',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'tanpa_upah', 'keterangan', 'Tidak masuk tanpa upah', 'jam_lembur', 1.5
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-02',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'tanpa_upah', 'keterangan', 'Alasan diperbarui', 'jam_lembur', 1.5
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-03',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'izin_dibayar', 'keterangan', 'Izin keluarga'
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-04',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'tidak_dijadwalkan', 'keterangan', 'Libur terjadwal', 'jam_lembur', 8
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-05',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'tanpa_upah', 'keterangan', 'Alasan sementara'
    ))
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2027-07-05',
    jsonb_build_array(jsonb_build_object(
      'nama', v_karyawan.nama, 'status', 'hadir'
    ))
  );
  select exists (
    select 1 from public.absensi_karyawan
     where pemilik = v_staf
       and nama = v_karyawan.nama
       and tanggal = date '2027-07-02'
       and status = 'tanpa_upah'
       and keterangan = 'Alasan diperbarui'
       and jam_lembur = 1.5
       and nominal_lembur = 30000
  ) and exists (
    select 1 from public.absensi_karyawan
     where pemilik = v_staf
       and nama = v_karyawan.nama
       and tanggal = date '2027-07-05'
       and status = 'hadir'
       and keterangan is null
       and jam_lembur = 0
       and nominal_lembur = 0
  ) into v_keterangan_tersimpan;

  select * into v_gaji
    from public.catat_gaji_karyawan_dengan_absensi_banyak(
      date '2027-07-05',
      date '2027-07-01',
      date '2027-07-03',
      jsonb_build_array(jsonb_build_object('karyawan_id', v_karyawan.id))
    );
  select count(*) into v_jumlah_gaji
    from public.biaya_operasional
   where pemilik = v_staf
     and jenis = 'gaji_karyawan'
     and keterangan = v_karyawan.nama;

  begin
    perform public.catat_gaji_karyawan_dengan_absensi_banyak(
      date '2027-07-05',
      date '2027-07-01',
      date '2027-07-03',
      jsonb_build_array(jsonb_build_object('karyawan_id', v_karyawan.id))
    );
  exception when raise_exception then
    v_ulangi_ditolak := lower(sqlerrm) like '%sudah tercatat%';
  end;
  select count(*) into v_jumlah_gaji
    from public.biaya_operasional
   where pemilik = v_staf
     and jenis = 'gaji_karyawan'
     and keterangan = v_karyawan.nama;

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-07-06',
      jsonb_build_array(jsonb_build_object(
        'nama', v_karyawan_tanpa_tarif.nama, 'status', 'hadir', 'jam_lembur', 1
      ))
    );
  exception when raise_exception then
    v_lembur_tidak_lengkap_ditolak := lower(sqlerrm) like '%atur tarif lembur%';
  end;
  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-07-07',
      jsonb_build_array(jsonb_build_object('nama', v_karyawan.nama, 'status', 'tanpa_upah'))
    );
  exception when raise_exception then
    v_alasan_ditolak := lower(sqlerrm) like '%keterangan%';
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_gaji.nilai = 160000
          and v_gaji.jam_lembur = 4
          and v_gaji.nominal_lembur = 80000
          and jsonb_array_length(v_gaji.rincian_lembur) = 2
          and v_gaji.rincian_lembur #>> '{0,tanggal}' = '2027-07-01'
          and v_gaji.rincian_lembur #>> '{1,tanggal}' = '2027-07-02'
          and v_jumlah_gaji = 1
          and v_keterangan_tersimpan
          and v_lembur_tidak_lengkap_ditolak
          and v_alasan_ditolak
          and v_ulangi_ditolak;

  insert into uji (nama, lulus, catatan)
  values ('117. lembur periode, audit per tanggal, dan satu transaksi gaji',
          v_ok, 'gaji=' || v_gaji.nilai || ', jam/nominal=' || v_gaji.jam_lembur || '/' || v_gaji.nominal_lembur
               || ', catatan gaji=' || v_jumlah_gaji || ', keterangan=' || v_keterangan_tersimpan
               || ', tarif kosong/alasan kosong ditolak=' || v_lembur_tidak_lengkap_ditolak || '/' || v_alasan_ditolak
               || ', pengulangan ditolak=' || v_ulangi_ditolak);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('117. lembur periode, audit per tanggal, dan satu transaksi gaji',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 118. Return ½ jadi berhenti di komponennya, bahan di dalamnya tidak diurai ===

do $$
declare
  v_uid uuid := '00000000-0000-4000-8000-000000000031';
  v_bahan uuid := gen_random_uuid();
  v_setengah uuid := gen_random_uuid();
  v_jadi uuid := gen_random_uuid();
  v_kirim public.pengiriman;
  v_baris uuid;
  v_snapshot jsonb;
  v_hpp numeric := 0;
  v_hpp_snapshot numeric := -1;
  v_setengah_kirim numeric := -1;
  v_setengah_return numeric := -1;
  v_setengah_hapus numeric := -1;
  v_bahan_kirim numeric := -1;
  v_bahan_return numeric := -1;
  v_n_urai int := 0;
  v_n_bahan int := 0;
  v_n_awal int := -1;
  v_lebih_ditolak boolean := false;
  v_return public.return_barang;
  v_msg text := '';
begin
  insert into public.bahan
    (id, pemilik, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung,
     produk_per_kemasan, isi_per_kemasan)
  values
    (v_bahan, v_uid, 'Uji Return Setengah', 'Bahan Uji Return Setengah',
     'BHN-UJI-SETENGAH-118', 2000, 0, 'buah', 'piece', 0, 0);
  insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
  values (v_uid, v_bahan, date '2097-12-01', 40, 40, 2000);
  perform fun.sinkron_bahan(v_bahan);

  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values
    (v_setengah, v_uid, 'Komponen Uji Return Setengah', 'setengah3', 0),
    (v_jadi, v_uid, 'Produk Uji Return Setengah', 'jadi', 12000);
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values (v_setengah, v_bahan, 2, 1);
  insert into public.template_bahan (template_id, komponen_id, jumlah, urutan)
  values (v_jadi, v_setengah, 1, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.catat_produksi(v_setengah, 10, date '2097-12-10', 'Komponen ½ jadi uji');
  perform public.catat_produksi(v_jadi, 4, date '2097-12-11', 'Produk jadi uji');

  v_kirim := public.catat_pengiriman(date '2097-12-20', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 2, 'pembeli', 'Uji return setengah')));
  select b.id, b.komposisi_setengah_snapshot
    into v_baris, v_snapshot
    from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;
  select hpp_buah into v_hpp from public.produksi
   where template_id = v_setengah order by tanggal desc, dibuat_pada desc limit 1;
  v_hpp_snapshot := (v_snapshot #>> '{items,0,harga}')::numeric;

  select stok into v_setengah_kirim from public.v_barang_jadi where template_id = v_setengah;
  select kuantitas into v_bahan_kirim from public.bahan where id = v_bahan;

  begin
    perform public.catat_return_setengah(v_baris, 2,
      jsonb_build_array(jsonb_build_object(
        'jenis', 'setengah', 'stok_id', v_setengah, 'baik', 3, 'perbaiki', 0, 'buang', 0)));
  exception when raise_exception then
    v_lebih_ditolak := sqlerrm like '%tidak boleh melebihi%';
    if not v_lebih_ditolak then v_msg := v_msg || 'komponen berlebih: ' || sqlerrm || '; '; end if;
  end;
  select count(*) into v_n_awal from public.return_barang where pengiriman_barang_id = v_baris;
  if v_n_awal <> 0 then v_msg := v_msg || 'return berlebih sempat tersimpan; '; end if;

  v_return := public.catat_return_setengah(v_baris, 2,
    jsonb_build_array(jsonb_build_object(
      'jenis', 'setengah', 'stok_id', v_setengah, 'baik', 1, 'perbaiki', 1, 'buang', 0)));
  select stok into v_setengah_return from public.v_barang_jadi where template_id = v_setengah;
  select kuantitas into v_bahan_return from public.bahan where id = v_bahan;
  select count(*) into v_n_urai from public.return_urai_bagian
   where return_id = v_return.id and tindakan = 'stok'
     and template_id = v_setengah and harga = v_hpp;
  select count(*) into v_n_bahan from public.return_bagian where return_id = v_return.id;

  perform public.hapus_return(v_return.id);
  select stok into v_setengah_hapus from public.v_barang_jadi where template_id = v_setengah;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('118. Return ½ jadi masuk ke stok komponennya tanpa diurai sampai bahan',
          coalesce((v_snapshot ->> 'versi') = '1', false)
          and coalesce((v_snapshot ->> 'lengkap')::boolean, false)
          and jsonb_array_length(v_snapshot -> 'items') = 1
          and (v_snapshot #>> '{items,0,jenis}') = 'setengah'
          and v_hpp_snapshot = v_hpp
          and v_lebih_ditolak
          and v_setengah_return = v_setengah_kirim + 1
          and v_bahan_return = v_bahan_kirim
          and v_n_urai = 1 and v_n_bahan = 0
          and v_setengah_hapus = v_setengah_kirim
          and trim(v_msg) = '',
          'snapshot versi ' || coalesce(v_snapshot ->> 'versi', 'kosong')
          || ', lengkap=' || coalesce(v_snapshot ->> 'lengkap', 'kosong')
          || ', HPP komponen=' || v_hpp_snapshot || '/' || v_hpp
          || ', stok ½ jadi=' || v_setengah_kirim || '->' || v_setengah_return
          || ' lalu ' || v_setengah_hapus
          || ', bahan=' || v_bahan_kirim || '->' || v_bahan_return
          || ', baris ½ jadi=' || v_n_urai || ', baris bahan=' || v_n_bahan
          || ', lebih ditolak=' || v_lebih_ditolak
          || ', ' || coalesce(nullif(v_msg, ''), 'ledger bersih'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('118. Return ½ jadi masuk ke stok komponennya tanpa diurai sampai bahan',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 119. Return ½ jadi bertingkat: Proses 3 → 2 → 1 tanpa hitung ganda ===

do $$
declare
  v_uid uuid := '00000000-0000-4000-8000-000000000031';
  v_bahan uuid := gen_random_uuid();
  v_p1 uuid := gen_random_uuid();
  v_p2 uuid := gen_random_uuid();
  v_p3 uuid := gen_random_uuid();
  v_jadi uuid := gen_random_uuid();
  v_kirim public.pengiriman;
  v_kirim2 public.pengiriman;
  v_baris uuid;
  v_baris2 uuid;
  v_rincian jsonb;
  v_return public.return_barang;
  v_j3 text;
  v_j1 text;
  v_n_tingkat int := 0;
  v_masuk_akar numeric := -1;
  v_p1_awal numeric := 0;
  v_p2_awal numeric := 0;
  v_p3_awal numeric := 0;
  v_p1_akhir numeric := 0;
  v_p2_akhir numeric := 0;
  v_p3_akhir numeric := 0;
  v_bahan_awal numeric := 0;
  v_bahan_akhir numeric := 0;
  v_daun_ditolak boolean := false;
  v_lebih_ditolak boolean := false;
  v_msg text := '';
begin
  insert into public.bahan
    (id, pemilik, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung,
     produk_per_kemasan, isi_per_kemasan)
  values
    (v_bahan, v_uid, 'Uji Return Bertingkat', 'Bahan Uji Return Bertingkat',
     'BHN-UJI-BERTINGKAT-119', 1000, 0, 'buah', 'piece', 0, 0);
  insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
  values (v_uid, v_bahan, date '2097-12-01', 100, 100, 1000);
  perform fun.sinkron_bahan(v_bahan);

  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values
    (v_p1, v_uid, 'Proses 1 Uji Bertingkat', 'setengah', 0),
    (v_p2, v_uid, 'Proses 2 Uji Bertingkat', 'setengah2', 0),
    (v_p3, v_uid, 'Proses 3 Uji Bertingkat', 'setengah3', 0),
    (v_jadi, v_uid, 'Produk Uji Bertingkat', 'jadi', 20000);
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values (v_p1, v_bahan, 1, 1);
  insert into public.template_bahan (template_id, komponen_id, jumlah, urutan)
  values (v_p2, v_p1, 1, 1),
         (v_p3, v_p2, 1, 1),
         (v_jadi, v_p3, 1, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.catat_produksi(v_p1, 10, date '2097-12-10', 'Proses 1 bertingkat');
  perform public.catat_produksi(v_p2, 10, date '2097-12-11', 'Proses 2 bertingkat');
  perform public.catat_produksi(v_p3, 10, date '2097-12-12', 'Proses 3 bertingkat');
  perform public.catat_produksi(v_jadi, 4, date '2097-12-13', 'Produk bertingkat');

  v_kirim := public.catat_pengiriman(date '2097-12-23', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 2, 'pembeli', 'Uji bertingkat 1')));
  select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;
  v_kirim2 := public.catat_pengiriman(date '2097-12-24', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 2, 'pembeli', 'Uji bertingkat 2')));
  select b.id into v_baris2 from public.pengiriman_barang b where b.pengiriman_id = v_kirim2.id;

  select stok into v_p1_awal from public.v_barang_jadi where template_id = v_p1;
  select stok into v_p2_awal from public.v_barang_jadi where template_id = v_p2;
  select stok into v_p3_awal from public.v_barang_jadi where template_id = v_p3;
  select kuantitas into v_bahan_awal from public.bahan where id = v_bahan;

  v_rincian := public.rincian_return_setengah(v_baris, 2);
  select count(*), max(case when tingkat = 1 then masuk end)
    into v_n_tingkat, v_masuk_akar
    from jsonb_to_recordset(v_rincian -> 'items') as x(tingkat int, masuk numeric);
  select x.jalur into v_j3
    from jsonb_to_recordset(v_rincian -> 'items') as x(jalur text, tingkat int, proses int, daun boolean)
   where x.tingkat = 1 and x.proses = 3 and not x.daun;
  select x.jalur into v_j1
    from jsonb_to_recordset(v_rincian -> 'items') as x(jalur text, tingkat int, proses int, daun boolean)
   where x.tingkat = 3 and x.proses = 1 and x.daun;
  if v_j3 is null or v_j1 is null then v_msg := v_msg || 'jalur pohon kosong; '; end if;

  -- Sisa Proses 3 harus diisi sampai Proses 1 karena tidak ada proses di bawahnya.
  begin
    perform public.catat_return_setengah(v_baris, 2,
      jsonb_build_array(jsonb_build_object('jalur', v_j3, 'baik', 1)));
  exception when raise_exception then
    v_daun_ditolak := sqlerrm like '%harus sama dengan jumlah%';
    if not v_daun_ditolak then v_msg := v_msg || 'daun: ' || sqlerrm || '; '; end if;
  end;

  -- 2 barang: 1 baik di Proses 3, 1 turun sampai Proses 1.
  v_return := public.catat_return_setengah(v_baris, 2, jsonb_build_array(
    jsonb_build_object('jalur', v_j3, 'baik', 1, 'perbaiki', 0, 'buang', 0),
    jsonb_build_object('jalur', v_j1, 'baik', 1, 'perbaiki', 0, 'buang', 0)));

  select stok into v_p1_akhir from public.v_barang_jadi where template_id = v_p1;
  select stok into v_p2_akhir from public.v_barang_jadi where template_id = v_p2;
  select stok into v_p3_akhir from public.v_barang_jadi where template_id = v_p3;
  select kuantitas into v_bahan_akhir from public.bahan where id = v_bahan;

  -- Grade melebihi jumlah masuk ditolak dan tidak menyisakan return.
  begin
    perform public.catat_return_setengah(v_baris2, 2,
      jsonb_build_array(jsonb_build_object('jalur', v_j3, 'baik', 3)));
  exception when raise_exception then
    v_lebih_ditolak := sqlerrm like '%tidak boleh melebihi%';
    if not v_lebih_ditolak then v_msg := v_msg || 'lebih: ' || sqlerrm || '; '; end if;
  end;
  if exists (select 1 from public.return_barang where pengiriman_barang_id = v_baris2) then
    v_msg := v_msg || 'return berlebih sempat tersimpan; ';
  end if;

  perform public.catat_return_setengah(v_baris2, 2,
    jsonb_build_array(jsonb_build_object('jalur', v_j3, 'baik', 2, 'perbaiki', 0, 'buang', 0)));
  select stok into v_p3_akhir from public.v_barang_jadi where template_id = v_p3;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('119. Return ½ jadi bertingkat: Proses 3 → 2 → 1 tanpa hitung ganda',
          v_n_tingkat = 3
          and v_masuk_akar = 2
          and v_daun_ditolak
          and v_lebih_ditolak
          and v_p3_akhir = v_p3_awal + 3
          and v_p2_akhir = v_p2_awal
          and v_p1_akhir = v_p1_awal + 1
          and v_bahan_akhir = v_bahan_awal
          and v_return.rugi = 0
          and trim(v_msg) = '',
          'baris pohon=' || v_n_tingkat || ', masuk akar=' || v_masuk_akar
          || ', Proses 3=' || v_p3_awal || '->' || v_p3_akhir
          || ', Proses 2=' || v_p2_awal || '->' || v_p2_akhir
          || ', Proses 1=' || v_p1_awal || '->' || v_p1_akhir
          || ', bahan=' || v_bahan_awal || '->' || v_bahan_akhir
          || ', daun ditolak=' || v_daun_ditolak || ', lebih ditolak=' || v_lebih_ditolak
          || ', ' || coalesce(nullif(v_msg, ''), 'ledger bersih'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('119. Return ½ jadi bertingkat: Proses 3 → 2 → 1 tanpa hitung ganda',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 120. Barang dibuang dari return tampil sebagai kerugian, termasuk packing ===

do $$
declare
  v_uid uuid := '00000000-0000-4000-8000-000000000031';
  v_bahan uuid := gen_random_uuid();
  v_packing uuid := gen_random_uuid();
  v_p1 uuid := gen_random_uuid();
  v_p2 uuid := gen_random_uuid();
  v_p3 uuid := gen_random_uuid();
  v_jadi uuid := gen_random_uuid();
  v_kirim public.pengiriman;
  v_baris uuid;
  v_return public.return_barang;
  v_rincian jsonb;
  v_j_p1 text;
  v_j_pk text;
  v_n_view int := 0;
  v_rugi_view numeric := 0;
  v_rugi_packing numeric := -1;
  v_bahan_awal numeric := 0;
  v_bahan_akhir numeric := 0;
  v_msg text := '';
begin
  insert into public.bahan
    (id, pemilik, kategori, nama, kode, harga, kuantitas, satuan, cara_hitung,
     produk_per_kemasan, isi_per_kemasan)
  values
    (v_bahan, v_uid, 'Uji Buang Return', 'Bahan Uji Buang Return', 'BHN-UJI-BUANG-120',
     1000, 0, 'buah', 'piece', 0, 0);
  insert into public.lapisan_bahan (pemilik, bahan_id, tanggal, jumlah_awal, sisa, harga)
  values (v_uid, v_bahan, date '2097-12-01', 50, 50, 1000);
  perform fun.sinkron_bahan(v_bahan);

  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas)
  values (v_packing, 'Dus', 'Packing Uji Buang Return', 'PKG-UJI-BUANG-120', 'buah', 500, 20);
  insert into public.lapisan_packing (pemilik, packing_id, tanggal, jumlah_awal, sisa, harga)
  values (v_uid, v_packing, date '2097-12-01', 20, 20, 500);
  perform fun.sinkron_packing(v_packing);

  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values
    (v_p1, v_uid, 'Proses 1 Uji Buang', 'setengah', 0),
    (v_p2, v_uid, 'Proses 2 Uji Buang', 'setengah2', 0),
    (v_p3, v_uid, 'Proses 3 Uji Buang', 'setengah3', 0),
    (v_jadi, v_uid, 'Produk Uji Buang', 'jadi', 9000);
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan)
  values (v_p1, v_bahan, 1, 1);
  insert into public.template_bahan (template_id, komponen_id, jumlah, urutan)
  values (v_p2, v_p1, 1, 1),
         (v_p3, v_p2, 1, 1),
         (v_jadi, v_p3, 1, 1);
  insert into public.template_bahan (template_id, packing_id, jumlah, urutan)
  values (v_jadi, v_packing, 1, 1);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  perform public.catat_produksi(v_p1, 4, date '2097-12-10', 'Proses 1 uji buang');
  perform public.catat_produksi(v_p2, 4, date '2097-12-10', 'Proses 2 uji buang');
  perform public.catat_produksi(v_p3, 4, date '2097-12-11', 'Proses 3 uji buang');
  perform public.catat_produksi(v_jadi, 2, date '2097-12-11', 'Produk uji buang');

  v_kirim := public.catat_pengiriman(date '2097-12-25', jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 1, 'pembeli', 'Uji buang return')));
  select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;
  select kuantitas into v_bahan_awal from public.bahan where id = v_bahan;

  v_rincian := public.rincian_return_setengah(v_baris, 1);
  select x.jalur into v_j_p1
    from jsonb_to_recordset(v_rincian -> 'items') as x(jalur text, jenis text, tingkat int)
   where x.jenis = 'setengah' and x.tingkat = 1;
  select x.jalur into v_j_pk
    from jsonb_to_recordset(v_rincian -> 'items') as x(jalur text, jenis text)
   where x.jenis = 'packing';
  if v_j_p1 is null or v_j_pk is null then v_msg := v_msg || 'jalur pohon kosong; '; end if;

  v_return := public.catat_return_setengah(v_baris, 1, jsonb_build_array(
    jsonb_build_object('jalur', v_j_p1, 'baik', 0, 'perbaiki', 0, 'buang', 1),
    jsonb_build_object('jalur', v_j_pk, 'baik', 0, 'perbaiki', 0, 'buang', 1)));

  select kuantitas into v_bahan_akhir from public.bahan where id = v_bahan;
  select count(*), coalesce(sum(rugi), 0) into v_n_view, v_rugi_view
    from public.v_return_buang where return_id = v_return.id;
  select coalesce(sum(rugi), 0) into v_rugi_packing
    from public.v_return_buang where return_id = v_return.id and jenis = 'packing';
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('120. Barang dibuang dari return tercatat sebagai kerugian, termasuk packing',
          v_n_view = 2
          and v_rugi_view = 1500
          and v_rugi_packing = 500
          and v_return.rugi = v_rugi_view
          and v_bahan_akhir = v_bahan_awal
          and trim(v_msg) = '',
          'baris buang=' || v_n_view || ', rugi view=' || v_rugi_view
          || ', rugi packing=' || v_rugi_packing || ', rugi return=' || v_return.rugi
          || ', bahan=' || v_bahan_awal || '->' || v_bahan_akhir
          || ', ' || coalesce(nullif(v_msg, ''), 'sesuai'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('120. Barang dibuang dari return tercatat sebagai kerugian, termasuk packing',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 121. bahan per produk boleh dipotong di satu resep dan utuh di resep lain ===

do $$
declare
  p_bagi public.produksi;
  p_utuh public.produksi;
  v_sisa numeric := -1;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into public.bahan
    (id, kategori, nama, kode, satuan, harga, kuantitas, cara_hitung, produk_per_kemasan, isi_per_kemasan, pakai_p1, pakai_p2, pakai_p3)
  values
    ('00000000-0000-4000-8000-0000000ab121', 'Uji Potong', 'Triplek Uji Potong', 'BHN-UJI-POTONG', 'lembar', 12000, 2, 'piece', 0, 0, true, true, true);

  -- Resep A: 1 lembar utuh untuk 1 produk.
  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000ab122', 'Produk Utuh Uji', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, urutan) values
    ('00000000-0000-4000-8000-0000000ab122', '00000000-0000-4000-8000-0000000ab121', 1, 1);

  -- Resep B: bahan yang sama, 1 lembar dibagi 3 untuk 3 produk.
  insert into public.template (id, nama, jenis) values
    ('00000000-0000-4000-8000-0000000ab123', 'Produk Bagi Tiga Uji', 'setengah');
  insert into public.template_bahan (template_id, bahan_id, jumlah, per_kemasan, urutan) values
    ('00000000-0000-4000-8000-0000000ab123', '00000000-0000-4000-8000-0000000ab121', 1, 3, 1);

  -- 3 produk dengan potongan 3 memakai 1 lembar, HPP per produk 4.000.
  p_bagi := public.catat_produksi('00000000-0000-4000-8000-0000000ab123', 3);
  select kuantitas into v_sisa from public.bahan where id = '00000000-0000-4000-8000-0000000ab121';

  -- Resep utuh memakai 1 lembar lagi, HPP per produk 12.000, stok habis.
  p_utuh := public.catat_produksi('00000000-0000-4000-8000-0000000ab122', 1);
  select kuantitas into v_sisa from public.bahan where id = '00000000-0000-4000-8000-0000000ab121';

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('121. bahan per produk bisa dipotong di satu resep dan utuh di resep lain',
          p_bagi.hpp_buah = 4000 and p_utuh.hpp_buah = 12000 and v_sisa = 0,
          'potongan: HPP=' || p_bagi.hpp_buah || ', utuh: HPP=' || p_utuh.hpp_buah || ', sisa=' || v_sisa);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('121. bahan per produk bisa dipotong di satu resep dan utuh di resep lain',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 122. staff mengubah dan menghapus bundling lewat izin master ===

do $$
declare
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_staff uuid := '00000000-0000-4000-8000-000000000032';
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_paket uuid := gen_random_uuid();
  v_ubah public.permintaan_izin_tabel;
  v_nama_saja public.permintaan_izin_tabel;
  v_hapus public.permintaan_izin_tabel;
  v_ditolak boolean := false;
  v_staff_bisa_minta boolean := false;
  v_bundling_setelah_ubah boolean := false;
  v_bundling_setelah_nama boolean := false;
  v_jenis text := '';
  v_nama text := '';
  v_jual numeric := -1;
  v_isi int := -1;
  v_jumlah_isi numeric := -1;
  v_isi_setelah_hapus int := -1;
  v_masih_ada boolean := true;
  v_msg text := '';
begin
  insert into public.template (id, pemilik, nama, jenis, harga_jual, bundling) values
    (v_a, v_staff, 'Barang Jadi A Uji Bundling', 'jadi', 0, false),
    (v_b, v_staff, 'Barang Jadi B Uji Bundling', 'jadi', 0, false),
    (v_paket, v_staff, 'Paket Uji Izin', 'jadi', 25000, true);
  insert into public.template_bahan (template_id, komponen_id, jumlah, urutan, pemilik) values
    (v_paket, v_a, 1, 1, v_staff),
    (v_paket, v_b, 1, 2, v_staff);

  -- Staff mengirim usulan ubah persis seperti form Bundling: penanda bundling dan harga jual ikut.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    v_ubah := public.minta_izin_tabel(
      'template', v_paket, 'ubah',
      jsonb_build_object(
        'nama', 'Paket Uji Izin Baru',
        'catatan', 'isi diganti staff',
        'jenis', 'jadi',
        'bundling', true,
        'harga_jual', 31000,
        'stok_minimum', 0,
        'satuan', 'paket',
        'cara_hitung', 'piece',
        'produk_per_kemasan', 0,
        'komposisi', jsonb_build_array(
          jsonb_build_object('bahan_id', null, 'komponen_id', v_a, 'packing_id', null,
                             'jumlah', 2, 'per_kemasan', null, 'urutan', 1))),
      'bundling "Paket Uji Izin"', 'Isi dan harga berubah.');
    v_staff_bisa_minta := v_ubah.status = 'menunggu';
  exception when others then
    v_msg := v_msg || 'staff ditolak saat minta ubah: ' || sqlerrm || '; ';
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  if v_staff_bisa_minta then
    perform public.putuskan_izin_tabel(v_ubah.id, true, 'Boleh.');
    select bundling, nama, jenis, harga_jual
      into v_bundling_setelah_ubah, v_nama, v_jenis, v_jual
      from public.template where id = v_paket;
    select count(*), coalesce(max(jumlah), 0)
      into v_isi, v_jumlah_isi
      from public.template_bahan where template_id = v_paket;
  end if;

  -- Permintaan kedua hanya mengubah nama, tanpa kunci bundling: penandanya harus tetap ada.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    v_nama_saja := public.minta_izin_tabel(
      'template', v_paket, 'ubah',
      jsonb_build_object(
        'nama', 'Paket Uji Izin Lagi',
        'catatan', 'nama saja',
        'jenis', 'jadi',
        'stok_minimum', 0),
      'bundling "Paket Uji Izin Baru"', 'Ganti nama saja.');
  exception when others then
    v_msg := v_msg || 'staff ditolak saat minta ubah nama: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  if v_nama_saja.id is not null then
    perform public.putuskan_izin_tabel(v_nama_saja.id, true, 'Silakan.');
    select bundling, nama into v_bundling_setelah_nama, v_nama from public.template where id = v_paket;
  end if;

  -- Staff mengajukan hapus bundling, master menyetujui.
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    v_hapus := public.minta_izin_tabel(
      'template', v_paket, 'hapus', '{}'::jsonb,
      'bundling "Paket Uji Izin Lagi"', 'Salah susun, hapus saja.');
  exception when others then
    v_ditolak := true;
    v_msg := v_msg || 'staff ditolak saat minta hapus: ' || sqlerrm || '; ';
  end;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  if v_hapus.id is not null then
    perform public.putuskan_izin_tabel(v_hapus.id, true, 'Hapus.');
    select exists (select 1 from public.template where id = v_paket) into v_masih_ada;
    select count(*) into v_isi_setelah_hapus from public.template_bahan where template_id = v_paket;
  end if;
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('122. staff mengubah lalu menghapus bundling lewat izin master, penanda bundling tetap',
          v_staff_bisa_minta
          and not v_ditolak
          and v_bundling_setelah_ubah
          and v_bundling_setelah_nama
          and v_jenis = 'jadi'
          and v_nama = 'Paket Uji Izin Lagi'
          and v_jual = 31000
          and v_isi = 1
          and v_jumlah_isi = 2
          and not v_masih_ada
          and v_isi_setelah_hapus = 0
          and trim(v_msg) = '',
          'usulan diterima=' || v_staff_bisa_minta
          || ', bundling setelah ubah=' || v_bundling_setelah_ubah
          || ', setelah ubah nama=' || v_bundling_setelah_nama
          || ', jenis=' || coalesce(v_jenis, 'kosong')
          || ', nama=' || coalesce(v_nama, 'kosong')
          || ', harga jual=' || v_jual
          || ', isi=' || v_isi || ' baris / ' || v_jumlah_isi || ' buah'
          || ', masih ada setelah hapus=' || v_masih_ada
          || ', isi sisa=' || v_isi_setelah_hapus
          || ', ' || coalesce(nullif(v_msg, ''), 'jalan sesuai izin'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('122. staff mengubah lalu menghapus bundling lewat izin master, penanda bundling tetap',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 123. borongan harian menyimpan barang, harga, dan jumlah ===

do $$
declare
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_borongan public.karyawan;
  v_bulanan public.karyawan;
  v_harga1 public.karyawan_borongan_harga;
  v_harga2 public.karyawan_borongan_harga;
  v_baris public.absensi_karyawan;
  v_jumlah_baris int := 0;
  v_tersimpan boolean := false;
  v_ganti_harga boolean := false;
  v_kosong_menghapus boolean := false;
  v_jumlah_nol_ditolak boolean := false;
  v_barang_lain_ditolak boolean := false;
  v_bukan_borongan_ditolak boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_borongan := public.simpan_karyawan(null, 'Uji Borongan Harian', 'borongan', null, null);
  v_bulanan := public.simpan_karyawan(null, 'Uji Bulanan Harian', 'bulanan', 120000, 3);
  v_harga1 := public.simpan_karyawan_borongan_harga(v_borongan.id, 'Dus NHK', 900);
  v_harga2 := public.simpan_karyawan_borongan_harga(v_borongan.id, 'Dus NHK', 1200);
  perform public.catat_absensi_karyawan_banyak(
    date '2027-08-01',
    jsonb_build_array(jsonb_build_object('nama', v_bulanan.nama, 'status', 'hadir'))
  );

  select * into v_baris
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-01',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir',
        'borongan_harga_id', v_harga1.id, 'borongan_jumlah', 12
      ))
    );
  v_tersimpan := v_baris.borongan_harga_id = v_harga1.id
    and v_baris.borongan_nama_barang = 'Dus NHK'
    and v_baris.borongan_harga = 900
    and v_baris.borongan_jumlah = 12;

  select * into v_baris
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-01',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir',
        'borongan_harga_id', v_harga2.id, 'borongan_jumlah', 10
      ))
    );
  v_ganti_harga := v_baris.borongan_harga_id = v_harga2.id
    and v_baris.borongan_harga = 1200
    and v_baris.borongan_jumlah = 10;
  select count(*) into v_jumlah_baris
    from public.absensi_karyawan
   where pemilik = v_staf and nama = v_borongan.nama and tanggal = date '2027-08-01';

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-08-01',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir',
        'borongan_harga_id', v_harga1.id, 'borongan_jumlah', 0
      ))
    );
  exception when raise_exception then
    v_jumlah_nol_ditolak := true;
  end;

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-08-01',
      jsonb_build_array(jsonb_build_object(
        'nama', v_bulanan.nama, 'status', 'hadir',
        'borongan_harga_id', v_harga1.id, 'borongan_jumlah', 2
      ))
    );
  exception when raise_exception then
    v_bukan_borongan_ditolak := true;
  end;

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-08-01',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir',
        'borongan_harga_id', gen_random_uuid(), 'borongan_jumlah', 2
      ))
    );
  exception when raise_exception then
    v_barang_lain_ditolak := true;
  end;

  select * into v_baris
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-01',
      jsonb_build_array(jsonb_build_object('nama', v_borongan.nama, 'status', 'hadir'))
    );
  v_kosong_menghapus := v_baris.borongan_harga_id is null
    and v_baris.borongan_nama_barang is null
    and v_baris.borongan_harga is null
    and v_baris.borongan_jumlah is null;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_tersimpan and v_ganti_harga and v_jumlah_baris = 1
    and v_kosong_menghapus and v_jumlah_nol_ditolak and v_barang_lain_ditolak
    and v_bukan_borongan_ditolak;

  insert into uji (nama, lulus, catatan)
  values ('123. borongan harian menyimpan barang, harga, dan jumlah',
          v_ok, 'simpan=' || v_tersimpan || ', ganti harga=' || v_ganti_harga
               || ', baris tanggal sama=' || v_jumlah_baris
               || ', kosong menghapus=' || v_kosong_menghapus
               || ', tolak jumlah nol/barang lain/bukan borongan='
               || v_jumlah_nol_ditolak || '/' || v_barang_lain_ditolak || '/'
               || v_bukan_borongan_ditolak);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('123. borongan harian menyimpan barang, harga, dan jumlah',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 124. absensi borongan menyimpan beberapa barang dalam satu hari ===

do $$
declare
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_borongan public.karyawan;
  v_bulanan public.karyawan;
  v_harga1 public.karyawan_borongan_harga;
  v_harga2 public.karyawan_borongan_harga;
  v_baris public.absensi_karyawan;
  v_dua_barang boolean := false;
  v_kosong_menghapus boolean := false;
  v_ganda_ditolak boolean := false;
  v_bukan_borongan_ditolak boolean := false;
  v_ok boolean := false;
  v_detail text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_borongan := public.simpan_karyawan(null, 'Uji Borongan Banyak', 'borongan', null, null);
  v_bulanan := public.simpan_karyawan(null, 'Uji Bulanan Banyak', 'bulanan', 120000, 3);
  v_harga1 := public.simpan_karyawan_borongan_harga(v_borongan.id, 'Kardus A', 500);
  v_harga2 := public.simpan_karyawan_borongan_harga(v_borongan.id, 'Kardus B', 750);

  select * into v_baris
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-02',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir',
        'borongan_item', jsonb_build_array(
          jsonb_build_object('borongan_harga_id', v_harga1.id, 'borongan_jumlah', 10),
          jsonb_build_object('borongan_harga_id', v_harga2.id, 'borongan_jumlah', 4)
        )
      ))
    );
  v_dua_barang := jsonb_array_length(v_baris.borongan_item) = 2
    and (v_baris.borongan_item -> 0) ->> 'nama_barang' = 'Kardus A'
    and ((v_baris.borongan_item -> 0) ->> 'jumlah')::numeric = 10
    and (v_baris.borongan_item -> 1) ->> 'nama_barang' = 'Kardus B'
    and ((v_baris.borongan_item -> 1) ->> 'harga')::numeric = 750
    and ((v_baris.borongan_item -> 1) ->> 'jumlah')::numeric = 4
    and v_baris.borongan_nama_barang = 'Kardus A'
    and v_baris.borongan_jumlah = 10;
  v_detail := coalesce(v_baris.borongan_item::text, 'null') || ' | '
    || coalesce(v_baris.borongan_nama_barang, 'null') || ' | '
    || coalesce(v_baris.borongan_jumlah::text, 'null');

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-08-02',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir',
        'borongan_item', jsonb_build_array(
          jsonb_build_object('borongan_harga_id', v_harga1.id, 'borongan_jumlah', 3),
          jsonb_build_object('borongan_harga_id', v_harga1.id, 'borongan_jumlah', 2)
        )
      ))
    );
  exception when raise_exception then
    v_ganda_ditolak := true;
  end;

  begin
    perform public.catat_absensi_karyawan_banyak(
      date '2027-08-02',
      jsonb_build_array(jsonb_build_object(
        'nama', v_bulanan.nama, 'status', 'hadir',
        'borongan_item', jsonb_build_array(
          jsonb_build_object('borongan_harga_id', v_harga1.id, 'borongan_jumlah', 2)
        )
      ))
    );
  exception when raise_exception then
    v_bukan_borongan_ditolak := true;
  end;

  select * into v_baris
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-02',
      jsonb_build_array(jsonb_build_object(
        'nama', v_borongan.nama, 'status', 'hadir', 'borongan_item', '[]'::jsonb
      ))
    );
  v_kosong_menghapus := v_baris.borongan_harga_id is null
    and v_baris.borongan_nama_barang is null
    and v_baris.borongan_harga is null
    and v_baris.borongan_jumlah is null
    and v_baris.borongan_item is null;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_dua_barang and v_kosong_menghapus and v_ganda_ditolak and v_bukan_borongan_ditolak;

  insert into uji (nama, lulus, catatan)
  values ('124. absensi borongan menyimpan beberapa barang dalam satu hari',
          v_ok, 'dua barang=' || v_dua_barang || ', kosong menghapus=' || v_kosong_menghapus
               || ', tolak ganda/bukan borongan=' || v_ganda_ditolak || '/' || v_bukan_borongan_ditolak
               || ', detail=' || v_detail);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('124. absensi borongan menyimpan beberapa barang dalam satu hari',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 125. borongan kelompok mingguan ===

do $$
declare
  v_kelompok public.borongan_kelompok;
  v_mingguan_id uuid;
  v_upah_a numeric;
  v_upah_b numeric;
  v_upah_c numeric;
  v_upah_d numeric;
  v_jumlah_upah numeric;
  v_total_hari int;
  v_jumlah_mingguan int;
  v_jumlah_anggota int;
  v_jumlah_detail int;
  v_duplikat_ditolak boolean := false;
  v_leader_ditolak boolean := false;
  v_hari_lebih_ditolak boolean := false;
  v_hari_nol_ditolak boolean := false;
  v_anggota_asing_ditolak boolean := false;
  v_total_nol_ditolak boolean := false;
  v_kelompok_terpakai_ditolak boolean := false;
  v_anggota_awal boolean := false;
  v_gajian_pertama boolean := false;
  v_gajian_ulang boolean := false;
  v_hapus_mingguan boolean := false;
  v_hapus_kelompok boolean := false;
  v_biaya_pertama boolean := false;
  v_biaya_ulang boolean := false;
  v_biaya_hapus boolean := false;
  v_periode_bebas boolean := false;
  v_hari_lewat_ditolak boolean := false;
  v_selesai_sebelum_ditolak boolean := false;
  v_mingguan_id2 uuid;
  v_jumlah_biaya int;
  v_barang_salah_ditolak boolean := false;
  v_tanpa_barang_ok boolean := false;
  v_ok boolean := false;
  v_detail text := '';
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_kelompok := public.simpan_borongan_kelompok(
    null,
    'Uji Group Merah',
    jsonb_build_array(
      jsonb_build_object('nama', 'A', 'pemimpin', true),
      jsonb_build_object('nama', 'B', 'pemimpin', false),
      jsonb_build_object('nama', 'C', 'pemimpin', false),
      jsonb_build_object('nama', 'D', 'pemimpin', false)
    )
  );
  select count(*) into v_jumlah_anggota
    from public.borongan_kelompok_anggota
   where kelompok_id = v_kelompok.id;
  v_anggota_awal := v_jumlah_anggota = 4;

  begin
    perform public.simpan_borongan_kelompok(
      null,
      'Uji Group Gagal',
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'pemimpin', true),
        jsonb_build_object('nama', 'a', 'pemimpin', false)
      )
    );
  exception when raise_exception then
    v_duplikat_ditolak := true;
  end;

  begin
    perform public.simpan_borongan_kelompok(
      null,
      'Uji Group Gagal',
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'pemimpin', false),
        jsonb_build_object('nama', 'B', 'pemimpin', false)
      )
    );
  exception when raise_exception then
    v_leader_ditolak := true;
  end;

  perform public.simpan_borongan_kelompok_mingguan(
    v_kelompok.id,
    date '2027-08-02',
    date '2027-08-08',
    2100000,
    jsonb_build_array(
      jsonb_build_object('nama', 'A', 'hari_masuk', 7),
      jsonb_build_object('nama', 'B', 'hari_masuk', 5),
      jsonb_build_object('nama', 'C', 'hari_masuk', 5),
      jsonb_build_object('nama', 'D', 'hari_masuk', 4)
    ),
    jsonb_build_array(
      jsonb_build_object('nama', 'Barang A', 'jumlah', 10),
      jsonb_build_object('nama', 'Barang B', 'jumlah', 2.5)
    )
  );
  select id, total_hari into v_mingguan_id, v_total_hari
    from public.borongan_kelompok_mingguan
   where kelompok_id = v_kelompok.id and mulai = date '2027-08-02';
  select upah into v_upah_a
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'A';
  select upah into v_upah_b
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'B';
  select upah into v_upah_c
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'C';
  select upah into v_upah_d
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'D';
  select sum(upah) into v_jumlah_upah
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id;
  v_gajian_pertama := v_total_hari = 21
    and v_upah_a = 700000 and v_upah_b = 500000 and v_upah_c = 500000 and v_upah_d = 400000
    and v_jumlah_upah = 2100000
    and (select selesai from public.borongan_kelompok_mingguan where id = v_mingguan_id) = date '2027-08-08'
    and (select barang_items from public.borongan_kelompok_mingguan where id = v_mingguan_id)
      = '[{"nama": "Barang A", "jumlah": 10}, {"nama": "Barang B", "jumlah": 2.5}]'::jsonb;
  v_detail := 'anggota=' || v_jumlah_anggota || ', hari=' || coalesce(v_total_hari::text, 'null')
    || ', upah=' || coalesce(v_upah_a::text, 'null') || '/' || coalesce(v_upah_b::text, 'null')
    || '/' || coalesce(v_upah_c::text, 'null') || '/' || coalesce(v_upah_d::text, 'null')
    || ', jumlah=' || coalesce(v_jumlah_upah::text, 'null');

  -- Upah mingguan ikut tercatat sebagai biaya Gaji borongan pada tanggal akhir minggu.
  v_biaya_pertama := (
    select count(*) = 1
      and bool_and(jenis = 'gaji_borongan')
      and bool_and(tanggal = date '2027-08-08')
      and bool_and(nilai = 2100000)
      and bool_and(keterangan = 'Borongan kelompok Uji Group Merah 02-08-2027 s/d 08-08-2027')
      and bool_and(pemilik = '00000000-0000-4000-8000-000000000032'::uuid)
    from public.biaya_operasional
    where borongan_kelompok_mingguan_id = v_mingguan_id
  );
  select count(*) into v_jumlah_biaya
    from public.biaya_operasional
   where pemilik = '00000000-0000-4000-8000-000000000032'::uuid
     and keterangan like '%Uji Group Merah%';
  v_biaya_pertama := v_biaya_pertama and v_jumlah_biaya = 1;

  -- Simpan ulang periode yang sama: memperbarui catatan, sisa pembulatan ke anggota terakhir yang masuk.
  perform public.simpan_borongan_kelompok_mingguan(
    v_kelompok.id,
    date '2027-08-02',
    date '2027-08-08',
    1000,
    jsonb_build_array(
      jsonb_build_object('nama', 'A', 'hari_masuk', 1),
      jsonb_build_object('nama', 'B', 'hari_masuk', 1),
      jsonb_build_object('nama', 'C', 'hari_masuk', 1),
      jsonb_build_object('nama', 'D', 'hari_masuk', 0)
    )
  );
  select count(*) into v_jumlah_mingguan
    from public.borongan_kelompok_mingguan
   where kelompok_id = v_kelompok.id and mulai = date '2027-08-02';
  select upah into v_upah_a
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'A';
  select upah into v_upah_c
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'C';
  select upah into v_upah_d
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id and nama = 'D';
  select sum(upah) into v_jumlah_upah
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id;
  v_gajian_ulang := v_jumlah_mingguan = 1
    and v_upah_a = 333.33 and v_upah_c = 333.34 and v_upah_d = 0
    and v_jumlah_upah = 1000;
  v_detail := v_detail || ' | ulang=' || coalesce(v_upah_a::text, 'null') || '/'
    || coalesce(v_upah_c::text, 'null') || '/' || coalesce(v_upah_d::text, 'null')
    || ', mingguan=' || v_jumlah_mingguan;

  v_biaya_ulang := (
    select count(*) = 1
      and bool_and(jenis = 'gaji_borongan')
      and bool_and(tanggal = date '2027-08-08')
      and bool_and(nilai = 1000)
    from public.biaya_operasional
    where borongan_kelompok_mingguan_id = v_mingguan_id
  );
  select count(*) into v_jumlah_biaya
    from public.biaya_operasional
   where pemilik = '00000000-0000-4000-8000-000000000032'::uuid
     and keterangan like '%Uji Group Merah%';
  v_biaya_ulang := v_biaya_ulang and v_jumlah_biaya = 1;

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-08-09', date '2027-08-15', 1000,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 8),
        jsonb_build_object('nama', 'B', 'hari_masuk', 1),
        jsonb_build_object('nama', 'C', 'hari_masuk', 1),
        jsonb_build_object('nama', 'D', 'hari_masuk', 1)
      )
    );
  exception when raise_exception then
    v_hari_lebih_ditolak := true;
  end;

  -- Periode bebas: 4 hari, hari masuk 4 diterima dan hari 5 ditolak.
  perform public.simpan_borongan_kelompok_mingguan(
    v_kelompok.id, date '2027-09-01', date '2027-09-04', 500,
    jsonb_build_array(
      jsonb_build_object('nama', 'A', 'hari_masuk', 4),
      jsonb_build_object('nama', 'B', 'hari_masuk', 1),
      jsonb_build_object('nama', 'C', 'hari_masuk', 0),
      jsonb_build_object('nama', 'D', 'hari_masuk', 0)
    )
  );
  select id into v_mingguan_id2
    from public.borongan_kelompok_mingguan
   where kelompok_id = v_kelompok.id and mulai = date '2027-09-01';
  v_periode_bebas := v_mingguan_id2 is not null
    and (select selesai = date '2027-09-04' and total_hari = 5
           from public.borongan_kelompok_mingguan where id = v_mingguan_id2)
    and (select upah = 400 from public.borongan_kelompok_mingguan_anggota
          where mingguan_id = v_mingguan_id2 and nama = 'A')
    and (select upah = 100 from public.borongan_kelompok_mingguan_anggota
          where mingguan_id = v_mingguan_id2 and nama = 'B')
    and (select count(*) = 1 from public.biaya_operasional
          where borongan_kelompok_mingguan_id = v_mingguan_id2
            and tanggal = date '2027-09-04' and nilai = 500)
    and (select barang_items from public.borongan_kelompok_mingguan where id = v_mingguan_id2)
      = '[]'::jsonb;

  -- Barang produksi opsional: simpan ulang dengan daftar barang kosong tetap diterima.
  perform public.simpan_borongan_kelompok_mingguan(
    v_kelompok.id, date '2027-09-01', date '2027-09-04', 500,
    jsonb_build_array(
      jsonb_build_object('nama', 'A', 'hari_masuk', 4),
      jsonb_build_object('nama', 'B', 'hari_masuk', 1),
      jsonb_build_object('nama', 'C', 'hari_masuk', 0),
      jsonb_build_object('nama', 'D', 'hari_masuk', 0)
    ),
    jsonb_build_array()
  );
  v_tanpa_barang_ok := (
    select count(*) = 1
      and bool_and(barang_items = '[]'::jsonb)
    from public.borongan_kelompok_mingguan
    where kelompok_id = v_kelompok.id and mulai = date '2027-09-01'
  );

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-09-01', date '2027-09-04', 500,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 5),
        jsonb_build_object('nama', 'B', 'hari_masuk', 1),
        jsonb_build_object('nama', 'C', 'hari_masuk', 0),
        jsonb_build_object('nama', 'D', 'hari_masuk', 0)
      )
    );
  exception when raise_exception then
    v_hari_lewat_ditolak := true;
  end;

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-09-10', date '2027-09-09', 200,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 1),
        jsonb_build_object('nama', 'B', 'hari_masuk', 1),
        jsonb_build_object('nama', 'C', 'hari_masuk', 0),
        jsonb_build_object('nama', 'D', 'hari_masuk', 0)
      )
    );
  exception when raise_exception then
    v_selesai_sebelum_ditolak := true;
  end;

  perform public.hapus_borongan_kelompok_mingguan(v_mingguan_id2);
  v_periode_bebas := v_periode_bebas and not exists (
    select 1 from public.biaya_operasional where borongan_kelompok_mingguan_id = v_mingguan_id2
  );

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-08-09', date '2027-08-15', 1000,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 0),
        jsonb_build_object('nama', 'B', 'hari_masuk', 0),
        jsonb_build_object('nama', 'C', 'hari_masuk', 0),
        jsonb_build_object('nama', 'D', 'hari_masuk', 0)
      )
    );
  exception when raise_exception then
    v_hari_nol_ditolak := true;
  end;

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-08-09', date '2027-08-15', 1000,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 1),
        jsonb_build_object('nama', 'B', 'hari_masuk', 1),
        jsonb_build_object('nama', 'C', 'hari_masuk', 1),
        jsonb_build_object('nama', 'Z', 'hari_masuk', 1)
      )
    );
  exception when raise_exception then
    v_anggota_asing_ditolak := true;
  end;

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-08-09', date '2027-08-15', 0,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 1),
        jsonb_build_object('nama', 'B', 'hari_masuk', 1),
        jsonb_build_object('nama', 'C', 'hari_masuk', 1),
        jsonb_build_object('nama', 'D', 'hari_masuk', 1)
      )
    );
  exception when raise_exception then
    v_total_nol_ditolak := true;
  end;

  begin
    perform public.simpan_borongan_kelompok_mingguan(
      v_kelompok.id, date '2027-08-09', date '2027-08-15', 1000,
      jsonb_build_array(
        jsonb_build_object('nama', 'A', 'hari_masuk', 1),
        jsonb_build_object('nama', 'B', 'hari_masuk', 1),
        jsonb_build_object('nama', 'C', 'hari_masuk', 1),
        jsonb_build_object('nama', 'D', 'hari_masuk', 1)
      ),
      jsonb_build_array(jsonb_build_object('nama', 'Barang A', 'jumlah', -1))
    );
  exception when raise_exception then
    v_barang_salah_ditolak := true;
  end;

  begin
    perform public.hapus_borongan_kelompok(v_kelompok.id);
  exception when raise_exception then
    v_kelompok_terpakai_ditolak := true;
  end;

  perform public.hapus_borongan_kelompok_mingguan(v_mingguan_id);
  select count(*) into v_jumlah_detail
    from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id;
  select count(*) into v_jumlah_mingguan
    from public.borongan_kelompok_mingguan
   where id = v_mingguan_id;
  v_hapus_mingguan := v_jumlah_mingguan = 0 and v_jumlah_detail = 0;
  select count(*) into v_jumlah_biaya
    from public.biaya_operasional
   where borongan_kelompok_mingguan_id = v_mingguan_id;
  v_biaya_hapus := v_jumlah_biaya = 0;

  perform public.hapus_borongan_kelompok(v_kelompok.id);
  select count(*) into v_jumlah_detail
    from public.borongan_kelompok_anggota
   where kelompok_id = v_kelompok.id;
  select count(*) into v_jumlah_anggota
    from public.borongan_kelompok
   where id = v_kelompok.id;
  v_hapus_kelompok := v_jumlah_anggota = 0 and v_jumlah_detail = 0;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_anggota_awal
    and v_gajian_pertama and v_gajian_ulang
    and v_duplikat_ditolak and v_leader_ditolak
    and v_hari_lebih_ditolak and v_hari_nol_ditolak
    and v_anggota_asing_ditolak and v_total_nol_ditolak
    and v_kelompok_terpakai_ditolak and v_hapus_mingguan and v_hapus_kelompok
    and v_biaya_pertama and v_biaya_ulang and v_biaya_hapus
    and v_periode_bebas and v_tanpa_barang_ok and v_hari_lewat_ditolak and v_selesai_sebelum_ditolak
    and v_barang_salah_ditolak;

  insert into uji (nama, lulus, catatan)
  values ('125. borongan kelompok membagi total pendapatan menurut hari masuk',
          v_ok, v_detail
            || ' | ulang=' || v_gajian_ulang
            || ' | tolak dobel/leader=' || v_duplikat_ditolak || '/' || v_leader_ditolak
            || ' | tolak hari8/nol/asing/total0/barang=' || v_hari_lebih_ditolak || '/' || v_hari_nol_ditolak
            || '/' || v_anggota_asing_ditolak || '/' || v_total_nol_ditolak || '/' || v_barang_salah_ditolak
            || ' | tanpa barang=' || v_tanpa_barang_ok
            || ' | tolak hapus terpakai=' || v_kelompok_terpakai_ditolak
            || ' | hapus mingguan/kelompok=' || v_hapus_mingguan || '/' || v_hapus_kelompok
            || ' | biaya pertama/ulang/hapus=' || v_biaya_pertama || '/' || v_biaya_ulang
            || '/' || v_biaya_hapus
            || ' | periode 4 hari/tolak hari5/selesai=' || v_periode_bebas || '/'
            || v_hari_lewat_ditolak || '/' || v_selesai_sebelum_ditolak);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('125. borongan kelompok membagi total pendapatan menurut hari masuk',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 126. supir/kernet per hari pada absensi ===

do $$
declare
  v_karyawan public.karyawan;
  v_hari public.absensi_karyawan;
  v_hadir_supir boolean;
  v_tidak_supir boolean;
  v_hapus_centang boolean;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_karyawan := public.simpan_karyawan_dengan_tarif_lembur(
    p_id => null, p_nama => 'Uji Supir Harian', p_jenis => 'harian',
    p_gaji_harian => 100000, p_is_supir => true, p_uang_makan => 25000
  );
  select * into v_hari
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-03',
      jsonb_build_array(jsonb_build_object(
        'nama', v_karyawan.nama, 'status', 'hadir',
        'jam_masuk', '08:00', 'jam_keluar', '16:00', 'is_supir', true
      ))
    );
  v_hadir_supir := v_hari.is_supir;

  -- Hari berikutnya tidak dicentang: dianggap karyawan produksi.
  select * into v_hari
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-04',
      jsonb_build_array(jsonb_build_object(
        'nama', v_karyawan.nama, 'status', 'hadir',
        'jam_masuk', '08:00', 'jam_keluar', '16:00'
      ))
    );
  v_tidak_supir := not v_hari.is_supir;

  -- Isian supir dibuang saat karyawan tidak hadir, dan biaya uang makan tidak bertambah.
  select * into v_hari
    from public.catat_absensi_karyawan_banyak(
      date '2027-08-04',
      jsonb_build_array(jsonb_build_object(
        'nama', v_karyawan.nama, 'status', 'tanpa_upah', 'keterangan', 'Tidak masuk', 'is_supir', true
      ))
    );
  v_hapus_centang := not v_hari.is_supir;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_hadir_supir and v_tidak_supir and v_hapus_centang;
  insert into uji (nama, lulus, catatan)
  values ('126. penanda supir/kernet per hari pada absensi',
          v_ok, 'hadir supir=' || v_hadir_supir || ', hari biasa=' || v_tidak_supir
            || ', tidak hadir=' || v_hapus_centang);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('126. penanda supir/kernet per hari pada absensi', false, 'galat: ' || sqlerrm);
end $$;

-- === 127. gaji supir/kernet per hari (opsional) ===

do $$
declare
  v_karyawan public.karyawan;
  v_tersimpan boolean;
  v_dikosongkan boolean;
  v_ditolak boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_karyawan := public.simpan_karyawan_dengan_tarif_lembur(
    p_id => null, p_nama => 'Uji Supir Upah', p_jenis => 'campuran',
    p_gaji_harian => 10000, p_is_supir => true, p_uang_makan => 15000, p_upah_supir => 20000
  );
  v_tersimpan := v_karyawan.upah_supir = 20000;

  -- Simpan ulang dengan upah supir kosong: kembali memakai gaji harian biasa.
  v_karyawan := public.simpan_karyawan_dengan_tarif_lembur(
    p_id => v_karyawan.id, p_nama => v_karyawan.nama, p_jenis => 'campuran',
    p_gaji_harian => 10000, p_is_supir => true, p_uang_makan => 15000, p_upah_supir => null
  );
  v_dikosongkan := v_karyawan.upah_supir is null;

  begin
    perform public.simpan_karyawan(
      null, 'Uji Supir Upah Nol', 'harian', p_gaji_harian => 10000, p_is_supir => true, p_upah_supir => 0
    );
  exception when others then
    v_ditolak := true;
  end;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_ok := v_tersimpan and v_dikosongkan and v_ditolak;
  insert into uji (nama, lulus, catatan)
  values ('127. gaji supir/kernet per hari bisa diisi, dikosongkan, dan nol ditolak',
          v_ok, 'tersimpan=' || v_tersimpan || ', dikosongkan=' || v_dikosongkan
            || ', nol ditolak=' || v_ditolak);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('127. gaji supir/kernet per hari bisa diisi, dikosongkan, dan nol ditolak', false, 'galat: ' || sqlerrm);
end $$;

-- === 128. staff menghapus kategori lewat izin master ===

do $$
declare
  v_staff uuid := '00000000-0000-4000-8000-000000000032';
  v_kb uuid := gen_random_uuid();
  v_kp uuid := gen_random_uuid();
  v_kp_pakai uuid := gen_random_uuid();
  v_q public.permintaan_izin_tabel;
  v_q_kp public.permintaan_izin_tabel;
  v_q_pakai public.permintaan_izin_tabel;
  v_ubah_ditolak boolean := false;
  v_minta_ok boolean := false;
  v_hapus_bahan boolean := false;
  v_hapus_packing boolean := false;
  v_pakai_ditolak boolean := false;
  v_pakai_tetap boolean := false;
  v_msg text := '';
begin
  insert into public.kategori_bahan (id, nama, pemilik)
  values (v_kb, 'Kategori Uji Izin Bahan', v_staff);
  insert into public.kategori_packing (id, nama, pemilik) values
    (v_kp, 'Kategori Uji Izin Packing', v_staff),
    (v_kp_pakai, 'Kategori Uji Izin Terpakai', v_staff);
  insert into public.packing (pemilik, kategori, nama, kode, satuan, harga, kuantitas)
  values (v_staff, 'Kategori Uji Izin Terpakai', 'Packing Uji Izin Kategori',
          'PKG-UJI-IZIN-KAT', 'buah', 1000, 3);

  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    perform public.minta_izin_tabel(
      'kategori_bahan', v_kb, 'ubah', jsonb_build_object('nama', 'Ganti'),
      'kategori uji', 'ganti nama'
    );
  exception when raise_exception then
    v_ubah_ditolak := sqlerrm like '%hanya bisa diminta izin untuk dihapus%';
    if not v_ubah_ditolak then v_msg := v_msg || 'ubah: ' || sqlerrm || '; '; end if;
  end;
  begin
    v_q := public.minta_izin_tabel(
      'kategori_bahan', v_kb, 'hapus', '{}'::jsonb,
      'kategori “Kategori Uji Izin Bahan”', 'salah buat'
    );
    v_minta_ok := v_q.status = 'menunggu';
  exception when others then
    v_msg := v_msg || 'minta kategori bahan: ' || sqlerrm || '; ';
  end;
  begin
    v_q_kp := public.minta_izin_tabel(
      'kategori_packing', v_kp, 'hapus', '{}'::jsonb,
      'kategori “Kategori Uji Izin Packing”', 'salah buat'
    );
  exception when others then
    v_msg := v_msg || 'minta kategori packing: ' || sqlerrm || '; ';
  end;
  begin
    v_q_pakai := public.minta_izin_tabel(
      'kategori_packing', v_kp_pakai, 'hapus', '{}'::jsonb,
      'kategori “Kategori Uji Izin Terpakai”', 'tidak dipakai'
    );
  exception when others then
    v_msg := v_msg || 'minta kategori terpakai: ' || sqlerrm || '; ';
  end;
  reset role;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  set local role authenticated;
  if v_q.id is not null then
    perform public.putuskan_izin_tabel(v_q.id, true, 'Hapus.');
  end if;
  if v_q_kp.id is not null then
    perform public.putuskan_izin_tabel(v_q_kp.id, true, 'Hapus.');
  end if;
  if v_q_pakai.id is not null then
    begin
      perform public.putuskan_izin_tabel(v_q_pakai.id, true, 'Hapus.');
      v_msg := v_msg || 'kategori terpakai lolos dihapus; ';
    exception when raise_exception then
      v_pakai_ditolak := sqlerrm like '%masih dipakai%';
      if not v_pakai_ditolak then v_msg := v_msg || 'terpakai: ' || sqlerrm || '; '; end if;
    end;
  end if;
  reset role;

  select not exists (select 1 from public.kategori_bahan where id = v_kb) into v_hapus_bahan;
  select not exists (select 1 from public.kategori_packing where id = v_kp) into v_hapus_packing;
  select exists (select 1 from public.kategori_packing where id = v_kp_pakai) into v_pakai_tetap;

  delete from public.permintaan_izin_tabel
   where id in (v_q.id, v_q_kp.id, v_q_pakai.id);
  delete from public.packing where kode = 'PKG-UJI-IZIN-KAT';
  delete from public.kategori_packing where id in (v_kp, v_kp_pakai);
  delete from public.kategori_bahan where id = v_kb;

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  insert into uji (nama, lulus, catatan)
  values ('128. staff menghapus kategori lewat izin master, kategori terpakai ditolak',
          v_ubah_ditolak and v_minta_ok and v_hapus_bahan and v_hapus_packing
            and v_pakai_ditolak and v_pakai_tetap and trim(v_msg) = '',
          'ubah ditolak=' || v_ubah_ditolak || ', minta=' || v_minta_ok
            || ', hapus bahan=' || v_hapus_bahan || ', hapus packing=' || v_hapus_packing
            || ', terpakai ditolak=' || v_pakai_ditolak || ', terpakai tetap=' || v_pakai_tetap
            || ', ' || coalesce(nullif(v_msg, ''), 'sesuai'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('128. staff menghapus kategori lewat izin master, kategori terpakai ditolak', false, 'galat: ' || sqlerrm);
end $$;

-- === 129. pool gaji bulanan dan pengaturan reward karyawan ===

do $$
declare
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_staf uuid := '00000000-0000-4000-8000-000000000032';
  v_pool public.pool_gaji_bulanan;
  v_pool_staf public.pool_gaji_bulanan;
  v_pool_admin public.pool_gaji_bulanan;
  v_karyawan public.karyawan;
  v_ubah public.karyawan;
  v_kosong public.karyawan;
  v_bulan_salah boolean := false;
  v_nilai_salah boolean := false;
  v_staf_ubah_ditolak boolean := false;
  v_staf_hapus_ditolak boolean := false;
  v_staf_tulis_langsung boolean := false;
  v_tanggal_salah boolean := false;
  v_persen_salah boolean := false;
  v_terlihat_staf int := -1;
  v_terlihat_admin int := -1;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';

  v_pool_staf := public.simpan_pool_gaji(date '2099-11-01', 35046800);
  select count(*) into v_terlihat_staf from public.pool_gaji_bulanan;

  begin
    perform public.simpan_pool_gaji(date '2099-11-02', 1000);
  exception when raise_exception then
    v_bulan_salah := sqlerrm like '%tanggal 1%';
  end;
  begin
    perform public.simpan_pool_gaji(date '2099-10-01', -5);
  exception when raise_exception then
    v_nilai_salah := sqlerrm like '%lebih dari nol%';
  end;
  begin
    perform public.simpan_pool_gaji(date '2099-11-01', 40000000);
  exception when raise_exception then
    v_staf_ubah_ditolak := sqlerrm like '%hanya bisa dilakukan akun master%';
  end;
  begin
    perform public.simpan_pool_gaji(date '2099-11-01', null);
  exception when raise_exception then
    v_staf_hapus_ditolak := sqlerrm like '%hanya bisa dilakukan akun master%';
  end;
  begin
    insert into public.pool_gaji_bulanan (pemilik, bulan, nilai) values (v_staf, date '2099-09-01', 1000);
  exception when insufficient_privilege then
    v_staf_tulis_langsung := true;
  end;

  v_karyawan := public.simpan_karyawan(
    p_id => null,
    p_nama => 'Uji Reward Bulanan',
    p_jenis => 'bulanan',
    p_gaji_bulanan => 120000,
    p_hari_kerja_terjadwal => 3,
    p_tanggal_masuk => '2099-05-01',
    p_persen_reward_mk => 0.2,
    p_persen_tunjangan_divisi => 0.15,
    p_persen_gaji_tk => 0.1
  );
  v_ubah := public.simpan_karyawan_dengan_tarif_lembur(
    p_id => v_karyawan.id,
    p_nama => 'Uji Reward Bulanan',
    p_jenis => 'bulanan',
    p_gaji_bulanan => 120000,
    p_hari_kerja_terjadwal => 3,
    p_tarif_lembur_per_jam => 20000
  );
  begin
    perform public.simpan_karyawan(
      p_id => v_karyawan.id, p_nama => 'Uji Reward Bulanan', p_jenis => 'bulanan',
      p_gaji_bulanan => 120000, p_hari_kerja_terjadwal => 3,
      p_persen_reward_mk => 101
    );
  exception when raise_exception then
    v_persen_salah := sqlerrm like '%Persentase Reward MK%';
  end;
  begin
    perform public.simpan_karyawan(
      p_id => null, p_nama => 'Uji Reward Tanggal Salah', p_jenis => 'borongan',
      p_tanggal_masuk => '2099-13-40'
    );
  exception when raise_exception then
    v_tanggal_salah := sqlerrm like '%Tanggal masuk%';
  end;
  v_kosong := public.simpan_karyawan(
    p_id => v_karyawan.id, p_nama => 'Uji Reward Bulanan', p_jenis => 'bulanan',
    p_gaji_bulanan => 120000, p_hari_kerja_terjadwal => 3,
    p_tanggal_masuk => '',
    p_persen_reward_mk => 0, p_persen_tunjangan_divisi => 0, p_persen_gaji_tk => 0
  );

  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  select count(*) into v_terlihat_admin from public.pool_gaji_bulanan;
  v_pool_admin := public.simpan_pool_gaji(date '2099-11-01', 35046800);
  v_pool := public.simpan_pool_gaji(date '2099-11-01', 40000000);
  v_pool := public.simpan_pool_gaji(date '2099-11-01', null);
  reset role;

  v_ok := v_pool_staf.pemilik = v_staf and v_pool_staf.nilai = 35046800
          and v_terlihat_staf = 1 and v_terlihat_admin = 0
          and v_bulan_salah and v_nilai_salah
          and v_staf_ubah_ditolak and v_staf_hapus_ditolak and v_staf_tulis_langsung
          and v_karyawan.tanggal_masuk = date '2099-05-01'
          and v_karyawan.persen_reward_mk = 0.2
          and v_karyawan.persen_tunjangan_divisi = 0.15
          and v_karyawan.persen_gaji_tk = 0.1
          and v_ubah.tanggal_masuk = date '2099-05-01'
          and v_ubah.persen_reward_mk = 0.2
          and v_ubah.tarif_lembur_per_jam = 20000
          and v_persen_salah and v_tanggal_salah
          and v_kosong.tanggal_masuk is null
          and v_kosong.persen_reward_mk = 0
          and v_kosong.persen_tunjangan_divisi = 0
          and v_kosong.persen_gaji_tk = 0
          and v_pool_admin.pemilik = v_admin and v_pool_admin.nilai = 35046800
          and v_pool is null;

  insert into uji (nama, lulus, catatan)
  values ('129. pool gaji bulanan dan pengaturan reward karyawan',
          v_ok,
          'pool staf=' || v_pool_staf.nilai || ', terlihat staf/admin=' || v_terlihat_staf
            || '/' || v_terlihat_admin
            || ', validasi=' || v_bulan_salah || '/' || v_nilai_salah
            || '/' || v_staf_ubah_ditolak || '/' || v_staf_hapus_ditolak
            || '/' || v_staf_tulis_langsung
            || ', reward karyawan=' || v_karyawan.persen_reward_mk
            || '/' || v_karyawan.persen_tunjangan_divisi || '/' || v_karyawan.persen_gaji_tk
            || ', tgl=' || coalesce(v_karyawan.tanggal_masuk::text, 'null')
            || ', ubah=' || v_ubah.persen_reward_mk || '/' || v_ubah.tarif_lembur_per_jam
            || ', persen salah=' || v_persen_salah || ', tanggal salah=' || v_tanggal_salah
            || ', kosong=' || coalesce(v_kosong.tanggal_masuk::text, 'null')
            || '/' || v_kosong.persen_reward_mk
            || ', pool admin=' || coalesce(v_pool_admin.nilai::text, 'null')
            || ', hapus=' || coalesce(v_pool::text, 'null'));
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('129. pool gaji bulanan dan pengaturan reward karyawan', false, 'galat: ' || sqlerrm);
end $$;

-- === 130. jenis potongan karyawan (kasbon, rokok, warung, terlambat) ===

do $$
declare
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_kasbon public.biaya_operasional;
  v_rokok public.biaya_operasional;
  v_warung public.biaya_operasional;
  v_terlambat public.biaya_operasional;
  v_lama public.biaya_operasional;
  v_jenis_salah boolean := false;
  v_nama_kosong boolean := false;
  v_periode_salah boolean := false;
  v_konsisten boolean := false;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_kasbon := public.catat_potongan_karyawan('Uji Potongan', date '2099-12-05', 100000, 'kasbon');
  v_rokok := public.catat_potongan_karyawan('Uji Potongan', date '2099-12-06', 25000, 'rokok');
  v_warung := public.catat_potongan_karyawan('Uji Potongan', date '2099-12-07', 15000, 'warung');
  v_terlambat := public.catat_potongan_karyawan(
    'Uji Potongan', date '2099-12-08', 10000, 'terlambat', date '2099-12-01', date '2099-12-08'
  );
  v_lama := public.catat_biaya_operasional_dengan_periode(
    'potongan_karyawan', 'Uji Potongan', date '2099-12-09', 5000, null, null
  );
  begin
    perform public.catat_potongan_karyawan('Uji Potongan', date '2099-12-05', 1000, 'denda');
  exception when raise_exception then
    v_jenis_salah := sqlerrm like '%Jenis potongan karyawan tidak dikenal%';
  end;
  begin
    perform public.catat_potongan_karyawan('  ', date '2099-12-05', 1000, 'kasbon');
  exception when raise_exception then
    v_nama_kosong := sqlerrm like '%Nama atau keterangan wajib diisi%';
  end;
  begin
    perform public.catat_potongan_karyawan(
      'Uji Potongan', date '2099-12-05', 1000, 'kasbon', date '2099-12-05', date '2099-12-01'
    );
  exception when raise_exception then
    v_periode_salah := sqlerrm like '%Periode penggunaan tidak valid%';
  end;
  reset role;

  begin
    insert into public.biaya_operasional (pemilik, jenis, keterangan, tanggal, nilai, jenis_potongan)
    values (v_admin, 'listrik', 'Uji konsistensi', date '2099-12-05', 1000, 'kasbon');
  exception when check_violation then
    v_konsisten := true;
  end;

  v_ok := v_kasbon.jenis = 'potongan_karyawan' and v_kasbon.jenis_potongan = 'kasbon'
          and v_kasbon.keterangan = 'Uji Potongan' and v_kasbon.nilai = 100000
          and v_rokok.jenis_potongan = 'rokok' and v_warung.jenis_potongan = 'warung'
          and v_terlambat.jenis_potongan = 'terlambat'
          and v_terlambat.periode_mulai = date '2099-12-01'
          and v_terlambat.periode_selesai = date '2099-12-08'
          and v_lama.jenis = 'potongan_karyawan' and v_lama.jenis_potongan is null
          and v_jenis_salah and v_nama_kosong and v_periode_salah and v_konsisten;

  insert into uji (nama, lulus, catatan)
  values ('130. jenis potongan karyawan (kasbon, rokok, warung, terlambat) tersimpan dan tervalidasi',
          v_ok,
          'kasbon=' || coalesce(v_kasbon.jenis_potongan, 'null')
            || ', rokok=' || coalesce(v_rokok.jenis_potongan, 'null')
            || ', warung=' || coalesce(v_warung.jenis_potongan, 'null')
            || ', terlambat=' || coalesce(v_terlambat.jenis_potongan, 'null')
            || ', periode=' || coalesce(v_terlambat.periode_mulai::text, 'null')
            || ' s/d ' || coalesce(v_terlambat.periode_selesai::text, 'null')
            || ', lama=' || coalesce(v_lama.jenis_potongan, 'null')
            || ', validasi=' || v_jenis_salah || '/' || v_nama_kosong
            || '/' || v_periode_salah || '/' || v_konsisten);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('130. jenis potongan karyawan (kasbon, rokok, warung, terlambat) tersimpan dan tervalidasi',
          false, 'galat: ' || sqlerrm);
end $$;

-- === 131. ganti data payroll Excel mengganti absensi, potongan, dan reward periode ===

do $$
declare
  v_admin uuid := '00000000-0000-4000-8000-000000000031';
  v_karyawan public.karyawan;
  v_manual public.biaya_operasional;
  v_hasil1 jsonb;
  v_hasil2 jsonb;
  v_staf_ditolak boolean := false;
  v_invalid_ditolak boolean := false;
  v_abs int := -1;
  v_abs_setengah int := -1;
  v_pot int := -1;
  v_rk int := -1;
  v_nilai_pot numeric := -1;
  v_nilai_rk numeric := -1;
  v_manual_utuh boolean := false;
  v_abs_setelah_gagal int := -1;
  v_abs_setelah_kosong int := -1;
  v_pot_setelah_kosong int := -1;
  v_ok boolean := false;
begin
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';

  v_karyawan := public.simpan_karyawan(
    p_id => null,
    p_nama => 'Uji Ganti Payroll',
    p_jenis => 'bulanan',
    p_gaji_bulanan => 1000000,
    p_hari_kerja_terjadwal => 2
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2099-12-01', '[{"nama":"Uji Ganti Payroll","status":"hadir"}]'::jsonb
  );
  perform public.catat_absensi_karyawan_banyak(
    date '2099-12-02', '[{"nama":"Uji Ganti Payroll","status":"hadir"}]'::jsonb
  );
  perform public.catat_potongan_karyawan('Uji Ganti Payroll', date '2099-12-23', 5000, 'kasbon');
  perform public.catat_biaya_operasional_dengan_periode(
    'reward_kinerja', 'Uji Ganti Payroll', date '2099-12-23', 10000, null, null
  );
  v_manual := public.catat_biaya_operasional('listrik', 'Uji listrik tetap', date '2099-12-10', 50000);

  -- Staff tidak boleh mengganti data payroll.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000032","role":"authenticated","email":"uji-staff@namu.test"}';
  begin
    perform public.ganti_data_payroll_excel(
      date '2099-12-01', date '2099-12-23', array['Uji Ganti Payroll'],
      '[{"nama":"Uji Ganti Payroll","tanggal":"2099-12-01","status":"hadir","keterangan":null,"setengah_hari":false}]'::jsonb,
      '[]'::jsonb
    );
  exception when raise_exception then
    v_staf_ditolak := sqlerrm like '%hanya bisa dilakukan akun master%';
  end;

  -- Impor ulang: nominal potongan berubah (5000 -> 7000), reward berubah (10000 -> 25000),
  -- absensi diganti dua hari dengan satu setengah hari.
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  v_hasil1 := public.ganti_data_payroll_excel(
    date '2099-12-01', date '2099-12-23', array['Uji Ganti Payroll'],
    '[
      {"nama":"Uji Ganti Payroll","tanggal":"2099-12-01","status":"hadir","keterangan":null,"setengah_hari":false},
      {"nama":"Uji Ganti Payroll","tanggal":"2099-12-02","status":"hadir","keterangan":null,"setengah_hari":true}
    ]'::jsonb,
    '[
      {"nama":"Uji Ganti Payroll","jenis":"potongan_karyawan","nilai":7000,"jenis_potongan":"kasbon"},
      {"nama":"Uji Ganti Payroll","jenis":"reward_kinerja","nilai":25000,"jenis_potongan":null}
    ]'::jsonb
  );
  select count(*),
         count(*) filter (where setengah_hari)
    into v_abs, v_abs_setengah
    from public.absensi_karyawan
   where pemilik = v_admin
     and lower(btrim(nama)) = 'uji ganti payroll'
     and tanggal between date '2099-11-24' and date '2099-12-23';
  select count(*), coalesce(max(nilai), 0)
    into v_pot, v_nilai_pot
    from public.biaya_operasional
   where pemilik = v_admin
     and jenis = 'potongan_karyawan'
     and lower(btrim(keterangan)) = 'uji ganti payroll'
     and tanggal between date '2099-12-01' and date '2099-12-23';
  select count(*), coalesce(max(nilai), 0)
    into v_rk, v_nilai_rk
    from public.biaya_operasional
   where pemilik = v_admin
     and jenis = 'reward_kinerja'
     and lower(btrim(keterangan)) = 'uji ganti payroll'
     and tanggal between date '2099-12-01' and date '2099-12-23';
  select exists (
    select 1 from public.biaya_operasional where id = v_manual.id and nilai = 50000
  ) into v_manual_utuh;

  -- Baris tidak valid ditolak dan data lama tetap utuh.
  begin
    perform public.ganti_data_payroll_excel(
      date '2099-12-01', date '2099-12-23', array['Uji Ganti Payroll'],
      '[]'::jsonb,
      '[{"nama":"Uji Ganti Payroll","jenis":"lainnya","nilai":1000,"jenis_potongan":null}]'::jsonb
    );
  exception when raise_exception then
    v_invalid_ditolak := sqlerrm like '%tidak dikenal%';
  end;
  select count(*) into v_abs_setelah_gagal
    from public.absensi_karyawan
   where pemilik = v_admin
     and lower(btrim(nama)) = 'uji ganti payroll'
     and tanggal between date '2099-12-01' and date '2099-12-23';

  -- Impor dengan daftar potongan kosong menghapus potongan dan reward lama, bukan menyisakannya.
  v_hasil2 := public.ganti_data_payroll_excel(
    date '2099-12-01', date '2099-12-23', array['Uji Ganti Payroll'],
    '[{"nama":"Uji Ganti Payroll","tanggal":"2099-12-01","status":"hadir","keterangan":null,"setengah_hari":false}]'::jsonb,
    '[]'::jsonb
  );
  select count(*) into v_abs_setelah_kosong
    from public.absensi_karyawan
   where pemilik = v_admin
     and lower(btrim(nama)) = 'uji ganti payroll'
     and tanggal between date '2099-12-01' and date '2099-12-23';
  select count(*) into v_pot_setelah_kosong
    from public.biaya_operasional
   where pemilik = v_admin
     and jenis in ('potongan_karyawan', 'reward_kinerja')
     and lower(btrim(keterangan)) = 'uji ganti payroll'
     and tanggal between date '2099-12-01' and date '2099-12-23';
  reset role;

  v_ok := v_staf_ditolak and v_invalid_ditolak
          and (v_hasil1 ->> 'absensi_dihapus')::int = 2
          and (v_hasil1 ->> 'biaya_dihapus')::int = 2
          and (v_hasil1 ->> 'absensi_disimpan')::int = 2
          and (v_hasil1 ->> 'biaya_disimpan')::int = 2
          and v_abs = 2 and v_abs_setengah = 1
          and v_pot = 1 and v_nilai_pot = 7000
          and v_rk = 1 and v_nilai_rk = 25000
          and v_manual_utuh and v_abs_setelah_gagal = 2
          and (v_hasil2 ->> 'absensi_dihapus')::int = 2
          and (v_hasil2 ->> 'biaya_dihapus')::int = 2
          and v_abs_setelah_kosong = 1 and v_pot_setelah_kosong = 0;

  insert into uji (nama, lulus, catatan)
  values ('131. impor payroll Excel mengganti data periode, bukan menambah',
          v_ok,
          'hasil1=' || v_hasil1::text || ', staff ditolak=' || v_staf_ditolak
            || ', invalid ditolak=' || v_invalid_ditolak
            || ', absensi=' || v_abs || '/' || v_abs_setengah
            || ', potongan=' || v_pot || '/' || v_nilai_pot
            || ', reward=' || v_rk || '/' || v_nilai_rk
            || ', listrik utuh=' || v_manual_utuh
            || ', setelah gagal=' || v_abs_setelah_gagal
            || ', hasil2=' || v_hasil2::text
            || ', setelah kosong=' || v_abs_setelah_kosong || '/' || v_pot_setelah_kosong);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('131. impor payroll Excel mengganti data periode, bukan menambah', false, 'galat: ' || sqlerrm);
end $$;

-- === 132. varian dalam satu paket tersimpan satu grup dan kapasitas dihitung dari total varian ===

do $$
declare
  v_t1 uuid := '00000000-0000-4000-8000-0000000001f1';
  v_t2 uuid := '00000000-0000-4000-8000-0000000001f2';
  v_dus uuid := '00000000-0000-4000-8000-0000000001f3';
  v_roll uuid := '00000000-0000-4000-8000-0000000001f4';
  v_paket uuid := '00000000-0000-4000-8000-0000000001f5';
  v_hari uuid;
  v_baris1 uuid;
  v_baris2 uuid;
  v_dus_awal numeric;
  v_dus_stok numeric;
  v_roll_stok numeric;
  v_pesan text := '';
  n_baris int := 0;
  n_grup int := 0;
  n_paket int := 0;
  ok_tolak boolean := false;
  ok_simpan boolean := false;
  ok_ubah boolean := false;
  msg text := '';
begin
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into public.packing (id, kategori, nama, kode, satuan, harga, kuantitas)
  values (v_dus, 'Dus Uji', 'Dus Varian Uji', 'PKG-UJI-VAR-D', 'buah', 1000, 20),
         (v_roll, 'Lakban Uji', 'Lakban Varian Uji', 'PKG-UJI-VAR-R', 'roll', 2000, 20);
  insert into public.template_packing (id, nama, muat)
  values (v_paket, 'Paket Varian Uji', 7);
  insert into public.template_packing_bagian (paket_id, packing_id, jumlah, urutan)
  values (v_paket, v_dus, 1, 1), (v_paket, v_roll, 0.25, 2);
  insert into public.template (id, nama, jenis)
  values (v_t1, 'Produk Varian A Uji', 'jadi'),
         (v_t2, 'Produk Varian B Uji', 'jadi');
  insert into public.produksi (template_id, template_nama, jumlah)
  values (v_t1, 'Produk Varian A Uji', 20),
         (v_t2, 'Produk Varian B Uji', 20);
  select kuantitas into v_dus_awal from public.packing where id = v_dus;

  set local role authenticated;

  begin
    perform public.catat_pengiriman(date '2099-06-01', jsonb_build_array(
      jsonb_build_object('template_id', v_t1, 'jumlah', 4, 'pembeli', 'Uji Varian',
                         'paket_id', v_paket, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1'),
      jsonb_build_object('template_id', v_t2, 'jumlah', 4, 'pembeli', 'Uji Varian',
                         'paket_id', null, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1')));
    msg := msg || 'dua varian 8 buah dengan 1 paket muat 7 diterima; ';
  exception when raise_exception then
    v_pesan := sqlerrm;
    ok_tolak := v_pesan like '%muat 7 barang%butuh paling sedikit 2 paket%'
      and not exists (select 1 from public.pengiriman where tanggal = date '2099-06-01');
    if not ok_tolak then msg := msg || 'tolak: ' || v_pesan || '; '; end if;
  end;

  v_hari := (public.catat_pengiriman(date '2099-06-01', jsonb_build_array(
    jsonb_build_object('template_id', v_t1, 'jumlah', 4, 'pembeli', 'Uji Varian',
                       'paket_id', v_paket, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1'),
    jsonb_build_object('template_id', v_t2, 'jumlah', 3, 'pembeli', 'Uji Varian',
                       'paket_id', null, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1')))).id;
  select count(*), count(distinct paket_grup) into n_baris, n_grup
    from public.pengiriman_barang where pengiriman_id = v_hari;
  select count(*) into n_paket
    from public.pengiriman_barang where pengiriman_id = v_hari and paket_id = v_paket;
  select kuantitas into v_dus_stok from public.packing where id = v_dus;
  select kuantitas into v_roll_stok from public.packing where id = v_roll;
  ok_simpan := v_hari is not null and n_baris = 2 and n_grup = 1 and n_paket = 1
    and v_dus_stok = v_dus_awal - 1 and v_roll_stok = 19.75;

  select id into v_baris1 from public.pengiriman_barang
   where pengiriman_id = v_hari and template_id = v_t1;
  select id into v_baris2 from public.pengiriman_barang
   where pengiriman_id = v_hari and template_id = v_t2;
  begin
    perform public.ubah_pengiriman(v_hari, date '2099-06-01', jsonb_build_array(
      jsonb_build_object('id', v_baris1, 'template_id', v_t1, 'jumlah', 4, 'pembeli', 'Uji Varian',
                         'paket_id', v_paket, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1'),
      jsonb_build_object('id', v_baris2, 'template_id', v_t2, 'jumlah', 4, 'pembeli', 'Uji Varian',
                         'paket_id', null, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1')));
    msg := msg || 'ubah ke 8 buah dengan 1 paket diterima; ';
  exception when raise_exception then
    v_pesan := sqlerrm;
    ok_ubah := v_pesan like '%muat 7 barang%butuh paling sedikit 2 paket%';
    if not ok_ubah then msg := msg || 'ubah tolak: ' || v_pesan || '; '; end if;
  end;

  begin
    perform public.ubah_pengiriman(v_hari, date '2099-06-01', jsonb_build_array(
      jsonb_build_object('id', v_baris1, 'template_id', v_t1, 'jumlah', 4, 'pembeli', 'Uji Varian',
                         'paket_id', v_paket, 'jumlah_paket', 2, 'paket_grup', 'uji-varian-1'),
      jsonb_build_object('id', v_baris2, 'template_id', v_t2, 'jumlah', 4, 'pembeli', 'Uji Varian',
                         'paket_id', null, 'jumlah_paket', 1, 'paket_grup', 'uji-varian-1')));
    select count(*), count(distinct paket_grup) into n_baris, n_grup
      from public.pengiriman_barang where pengiriman_id = v_hari;
    select count(*) into n_paket
      from public.pengiriman_barang where pengiriman_id = v_hari and paket_id = v_paket;
    select kuantitas into v_dus_stok from public.packing where id = v_dus;
    select kuantitas into v_roll_stok from public.packing where id = v_roll;
    ok_ubah := ok_ubah and n_baris = 2 and n_grup = 1 and n_paket = 1
      and v_dus_stok = v_dus_awal - 2 and v_roll_stok = 19.5;
  exception when others then
    msg := msg || 'ubah sah: ' || sqlerrm || '; ';
    ok_ubah := false;
  end;
  reset role;

  insert into uji (nama, lulus, catatan)
  values ('132. varian satu paket tersimpan dalam satu grup dan kapasitas dicek dari total varian',
          ok_tolak and ok_simpan and ok_ubah,
          'tolak=' || ok_tolak || ', simpan=' || ok_simpan || ', ubah=' || ok_ubah
          || ', baris=' || n_baris || ', grup=' || n_grup || ', ketua=' || n_paket
          || ', dus=' || v_dus_stok || ', roll=' || v_roll_stok || ' | ' || msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('132. varian satu paket tersimpan dalam satu grup dan kapasitas dicek dari total varian',
          false, 'galat: ' || sqlerrm || ' | ' || msg);
end $$;

-- === 133. v_stok_harian menyamai v_barang_jadi untuk return Baik/Rusak/Buang ===

do $$
declare
  v_jadi uuid := '00000000-0000-4000-8000-0000000001f6';
  v_paket uuid := '00000000-0000-4000-8000-0000000001f7';
  v_tgl_kirim date := date '2094-02-01';
  v_tgl_ret date := date '2094-02-02';
  v_tgl_rusak date := date '2094-02-03';
  v_kirim public.pengiriman;
  v_baris uuid;
  v_ret1 public.return_barang;
  v_ret2 public.return_barang;
  v_stok numeric := -1;
  v_rejeck numeric := -1;
  v_jadi_ret int := -1;
  v_hari_ret int := -1;
  v_hari_rejeck numeric := -1;
  v_hari_urai numeric := -1;
  v_baris_rusak int := -1;
  v_ok boolean := false;
  msg text := '';
begin
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values (v_jadi, '00000000-0000-4000-8000-000000000031', 'Produk Uji Return Harian', 'jadi', 5000);
  insert into public.template_packing (id, nama, muat)
  values (v_paket, 'Paket Uji Return Harian', 100);
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total)
  values ('00000000-0000-4000-8000-000000000031', v_jadi, 'Produk Uji Return Harian', 20, 2000, 40000);

  set local role authenticated;
  v_kirim := public.catat_pengiriman(v_tgl_kirim, jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 15, 'pembeli', 'Uji Return Harian',
                       'paket_id', v_paket, 'jumlah_paket', 1)));
  select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;

  v_ret1 := public.catat_return_barang_jadi(v_baris, 5, 3, 2, v_tgl_ret, 'campuran');
  v_ret2 := public.catat_return_barang_jadi(v_baris, 0, 2, 0, v_tgl_rusak, 'rusak saja');

  select v.stok, v.rejeck, v.dikembalikan
    into v_stok, v_rejeck, v_jadi_ret
    from public.v_barang_jadi v
   where v.template_id = v_jadi;
  select h.dikembalikan, h.rejeck, h.urai_masuk
    into v_hari_ret, v_hari_rejeck, v_hari_urai
    from public.v_stok_harian h
   where h.tanggal = v_tgl_ret and h.template_id = v_jadi;
  select count(*) into v_baris_rusak
    from public.v_stok_harian h
   where h.tanggal = v_tgl_rusak and h.template_id = v_jadi;

  v_ok := v_stok = 8 and v_rejeck = 2 and v_jadi_ret = 5
          and v_hari_ret = 5 and v_hari_rejeck = 2 and v_hari_urai = 0
          and v_ret1.baik = 5 and v_ret1.rusak = 3 and v_ret1.buang = 2
          and v_ret2.rusak = 2 and v_baris_rusak = 0;
  if not v_ok then
    msg := 'stok=' || v_stok || ', rejeck jadi=' || v_rejeck
           || ', return jadi=' || v_jadi_ret
           || ', harian return=' || coalesce(v_hari_ret::text, 'null')
           || ', harian rejeck=' || coalesce(v_hari_rejeck::text, 'null')
           || ', harian urai=' || coalesce(v_hari_urai::text, 'null')
           || ', baris rusak=' || v_baris_rusak;
  end if;

  -- Bersihkan return uji lebih dulu: hapus rejeck bagian Buang supaya FK melepas
  -- rejeck_stok_id sebelum baris return dihapus oleh pembersihan akhir.
  reset role;
  if v_ret1.rejeck_stok_id is not null then
    delete from public.rejeck_stok where id = v_ret1.rejeck_stok_id;
  end if;
  delete from public.return_barang where id in (v_ret1.id, v_ret2.id);

  insert into uji (nama, lulus, catatan)
  values ('133. v_stok_harian menyamai v_barang_jadi untuk return Baik/Rusak/Buang',
          v_ok, msg);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('133. v_stok_harian menyamai v_barang_jadi untuk return Baik/Rusak/Buang',
          false, 'galat: ' || sqlerrm || ' | ' || msg);
end $$;

-- === 134. hapus_return menghapus return yang punya bagian Buang ===

do $$
declare
  v_jadi uuid := '00000000-0000-4000-8000-0000000001f8';
  v_paket uuid := '00000000-0000-4000-8000-0000000001f9';
  v_tgl_kirim date := date '2094-03-01';
  v_tgl_ret date := date '2094-03-02';
  v_kirim public.pengiriman;
  v_baris uuid;
  v_ret public.return_barang;
  v_stok numeric := -1;
  v_stok_akhir numeric := -1;
  v_rejeck_akhir numeric := -1;
  v_ret_ada int := -1;
  v_rejeck_ada int := -1;
  v_galat text := '';
  v_ok boolean := false;
begin
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into public.template (id, pemilik, nama, jenis, harga_jual)
  values (v_jadi, '00000000-0000-4000-8000-000000000031', 'Produk Uji Hapus Return Buang', 'jadi', 5000);
  insert into public.template_packing (id, nama, muat)
  values (v_paket, 'Paket Uji Hapus Return Buang', 100);
  insert into public.produksi
    (pemilik, template_id, template_nama, jumlah, hpp_buah, hpp_total)
  values ('00000000-0000-4000-8000-000000000031', v_jadi, 'Produk Uji Hapus Return Buang', 10, 2000, 20000);

  set local role authenticated;
  v_kirim := public.catat_pengiriman(v_tgl_kirim, jsonb_build_array(
    jsonb_build_object('template_id', v_jadi, 'jumlah', 5, 'pembeli', 'Uji Hapus Return Buang',
                       'paket_id', v_paket, 'jumlah_paket', 1)));
  select b.id into v_baris from public.pengiriman_barang b where b.pengiriman_id = v_kirim.id;
  v_ret := public.catat_return_barang_jadi(v_baris, 2, 1, 1, v_tgl_ret, 'uji hapus buang');

  select v.stok into v_stok from public.v_barang_jadi v where v.template_id = v_jadi;

  begin
    perform public.hapus_return(v_ret.id);
  exception when others then
    v_galat := sqlerrm;
  end;

  select v.stok, v.rejeck into v_stok_akhir, v_rejeck_akhir
    from public.v_barang_jadi v where v.template_id = v_jadi;
  select count(*) into v_ret_ada from public.return_barang where id = v_ret.id;
  select count(*) into v_rejeck_ada from public.rejeck_stok where id = v_ret.rejeck_stok_id;

  v_ok := v_galat = '' and v_stok = 6 and v_stok_akhir = 5
          and v_rejeck_akhir = 0 and v_ret_ada = 0 and v_rejeck_ada = 0;

  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('134. hapus_return menghapus return yang punya bagian Buang',
          v_ok, 'galat=' || coalesce(nullif(v_galat, ''), '-') || ', stok=' || v_stok
          || '->' || v_stok_akhir || ', rejeck=' || v_rejeck_akhir
          || ', return tersisa=' || v_ret_ada || ', rejeck tersisa=' || v_rejeck_ada);
exception when others then
  reset role;
  set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000031","role":"authenticated","email":"uji-admin@namu.test"}';
  insert into uji (nama, lulus, catatan)
  values ('134. hapus_return menghapus return yang punya bagian Buang',
          false, 'galat: ' || sqlerrm);
end $$;

delete from public.pool_gaji_bulanan;
delete from public.return_bagian;
delete from public.return_barang;
delete from public.rejeck_stok;
delete from public.pengiriman_barang;
delete from public.pengiriman;
delete from public.pengeluaran_packing;
delete from public.borongan_kelompok_mingguan;
delete from public.borongan_kelompok;
delete from public.absensi_karyawan;
delete from public.karyawan;
delete from public.biaya_operasional;
delete from public.penyesuaian_stok_barang;
delete from public.permintaan_izin_tabel;
delete from public.permintaan_ubah_so;
delete from public.template_packing_bagian;
delete from public.template_packing;
-- Produksi dulu, lalu komposisi, baru template dan packing: semuanya masih menunjuk satu sama
-- lain dengan on delete restrict. 0034 menambah template_bahan.packing_id.
delete from public.produksi;
delete from public.template_bahan;
delete from public.template;
delete from public.packing;
delete from public.kategori_packing;
delete from public.rejeck_bahan;
delete from public.bahan where kode like 'BHN-UJI-%';
delete from public.kategori_bahan where nama in ('Kaleng', 'Kayu', 'Cetak', 'Bahan Baku');

delete from public.barang_harga where barang_id in ('00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054', '00000000-0000-4000-8000-000000000055');
delete from public.barang where id in ('00000000-0000-4000-8000-000000000051', '00000000-0000-4000-8000-000000000052', '00000000-0000-4000-8000-000000000053', '00000000-0000-4000-8000-000000000054', '00000000-0000-4000-8000-000000000055', '00000000-0000-4000-8000-000000000056');

delete from public.mutasi where pembuat_id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034');
delete from public.barang_harga where barang_id = '00000000-0000-4000-8000-000000000021';
delete from public.barang where id in ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000025');
delete from public.lokasi where gudang_id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000005');
delete from public.gudang where id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000005');
delete from public.profil where id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034', '00000000-0000-4000-8000-000000000035');
delete from auth.users where id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032', '00000000-0000-4000-8000-000000000033', '00000000-0000-4000-8000-000000000034', '00000000-0000-4000-8000-000000000035');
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
