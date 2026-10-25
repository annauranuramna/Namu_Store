-- Uji aturan fondo Namu Store. Jalankan setelah 0001_fondo.sql.
-- Membuat data contoh, memeriksa sepuluh aturan, lalu menghapus semuanya lagi.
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

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    ('00000000-0000-4000-8000-000000000031', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'uji-admin@namu.test', crypt('rahasia-uji-tidak-untuk-dipakai', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"nama":"Admin Uji"}', now(), now()),
    ('00000000-0000-4000-8000-000000000032', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'uji-staff@namu.test', crypt('rahasia-uji-tidak-untuk-dipakai', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"nama":"Staff Uji"}', now(), now());

insert into public.profil (id, nama, peran) values
  ('00000000-0000-4000-8000-000000000031', 'Admin Uji', 'admin'),
  ('00000000-0000-4000-8000-000000000032', 'Staff Uji', 'staff');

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
  exception when others then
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

-- === hasil ===

select urutan, nama, case when lulus then 'LULUS' else 'GAGAL' end as hasil, catatan
  from uji order by urutan;

select count(*) as jumlah_uji, count(*) filter (where lulus) as lulus, count(*) filter (where not lulus) as gagal
  from uji;

-- === bersihkan data contoh ===

delete from public.mutasi where pembuat_id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032');
delete from public.barang_harga where barang_id = '00000000-0000-4000-8000-000000000021';
delete from public.barang where id in ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000022');
delete from public.lokasi where gudang_id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002');
delete from public.gudang where id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002');
delete from public.profil where id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032');
delete from auth.users where id in ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000032');

select 'pembersihan selesai' as status,
  (select count(*) from public.mutasi) as mutasi_sisa,
  (select count(*) from public.barang) as barang_sisa,
  (select count(*) from public.gudang) as gudang_sisa;
