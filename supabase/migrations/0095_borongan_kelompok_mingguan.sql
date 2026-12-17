-- 0095: Borongan kelompok mingguan. Pekerja borongan di rumah, leader mengisi
-- hari masuk tiap anggota dan total pendapatan 7 hari; upah dibagi menurut hari masuk.

create table public.borongan_kelompok (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  nama text not null check (char_length(btrim(nama)) between 1 and 200),
  dibuat_pada timestamptz not null default now()
);

create unique index borongan_kelompok_pemilik_nama_uidx
  on public.borongan_kelompok (pemilik, (lower(btrim(nama))));

create table public.borongan_kelompok_anggota (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  kelompok_id uuid not null references public.borongan_kelompok (id) on delete cascade,
  nama text not null check (char_length(btrim(nama)) between 1 and 200),
  pemimpin boolean not null default false,
  urutan int not null default 0,
  dibuat_pada timestamptz not null default now()
);

create unique index borongan_kelompok_anggota_nama_uidx
  on public.borongan_kelompok_anggota (kelompok_id, (lower(btrim(nama))));
create unique index borongan_kelompok_anggota_pemimpin_uidx
  on public.borongan_kelompok_anggota (kelompok_id) where pemimpin;
create index borongan_kelompok_anggota_pemilik_idx
  on public.borongan_kelompok_anggota (pemilik);

create table public.borongan_kelompok_mingguan (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  kelompok_id uuid not null references public.borongan_kelompok (id) on delete restrict,
  mulai date not null,
  selesai date not null,
  total_pendapatan numeric(14, 2) not null check (total_pendapatan > 0 and total_pendapatan <= 999999999999.99),
  total_hari int not null check (total_hari between 1 and 350),
  dibuat_pada timestamptz not null default now(),
  diperbarui_pada timestamptz not null default now(),
  constraint borongan_kelompok_mingguan_7hari check (selesai = mulai + 6),
  constraint borongan_kelompok_mingguan_kelompok_mulai_key unique (kelompok_id, mulai)
);

create index borongan_kelompok_mingguan_pemilik_idx
  on public.borongan_kelompok_mingguan (pemilik, mulai desc);

create table public.borongan_kelompok_mingguan_anggota (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  mingguan_id uuid not null references public.borongan_kelompok_mingguan (id) on delete cascade,
  nama text not null check (char_length(btrim(nama)) between 1 and 200),
  pemimpin boolean not null default false,
  hari_masuk int not null check (hari_masuk between 0 and 7),
  upah numeric(14, 2) not null check (upah >= 0 and upah <= 999999999999.99),
  urutan int not null default 0,
  dibuat_pada timestamptz not null default now()
);

create index borongan_kelompok_mingguan_anggota_mingguan_idx
  on public.borongan_kelompok_mingguan_anggota (mingguan_id, urutan);
create index borongan_kelompok_mingguan_anggota_pemilik_idx
  on public.borongan_kelompok_mingguan_anggota (pemilik);

grant select on public.borongan_kelompok to authenticated;
grant select on public.borongan_kelompok_anggota to authenticated;
grant select on public.borongan_kelompok_mingguan to authenticated;
grant select on public.borongan_kelompok_mingguan_anggota to authenticated;
revoke all on public.borongan_kelompok from public, anon;
revoke all on public.borongan_kelompok_anggota from public, anon;
revoke all on public.borongan_kelompok_mingguan from public, anon;
revoke all on public.borongan_kelompok_mingguan_anggota from public, anon;

alter table public.borongan_kelompok enable row level security;
alter table public.borongan_kelompok_anggota enable row level security;
alter table public.borongan_kelompok_mingguan enable row level security;
alter table public.borongan_kelompok_mingguan_anggota enable row level security;

create policy baca_borongan_kelompok on public.borongan_kelompok for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());
create policy baca_borongan_kelompok_anggota on public.borongan_kelompok_anggota for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());
create policy baca_borongan_kelompok_mingguan on public.borongan_kelompok_mingguan for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());
create policy baca_borongan_kelompok_mingguan_anggota on public.borongan_kelompok_mingguan_anggota for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());

create trigger jaga_pemilik before insert or update or delete on public.borongan_kelompok
  for each row execute function fun.jaga_pemilik();
create trigger jaga_akun_aktif before insert or update or delete on public.borongan_kelompok
  for each row execute function fun.jaga_akun_aktif();
create trigger jaga_pemilik before insert or update or delete on public.borongan_kelompok_anggota
  for each row execute function fun.jaga_pemilik();
create trigger jaga_akun_aktif before insert or update or delete on public.borongan_kelompok_anggota
  for each row execute function fun.jaga_akun_aktif();
create trigger jaga_pemilik before insert or update or delete on public.borongan_kelompok_mingguan
  for each row execute function fun.jaga_pemilik();
create trigger jaga_akun_aktif before insert or update or delete on public.borongan_kelompok_mingguan
  for each row execute function fun.jaga_akun_aktif();
create trigger jaga_pemilik before insert or update or delete on public.borongan_kelompok_mingguan_anggota
  for each row execute function fun.jaga_pemilik();
create trigger jaga_akun_aktif before insert or update or delete on public.borongan_kelompok_mingguan_anggota
  for each row execute function fun.jaga_akun_aktif();

create or replace function public.simpan_borongan_kelompok(
  p_id uuid,
  p_nama text,
  p_anggota jsonb
)
returns public.borongan_kelompok
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text := btrim(coalesce(p_nama, ''));
  v_item jsonb;
  v_nama_anggota text;
  v_pemimpin boolean;
  v_anggota jsonb := '[]'::jsonb;
  v_kunci text[] := array[]::text[];
  v_leader int := 0;
  v_jumlah int := 0;
  v_hasil public.borongan_kelompok;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan kelompok borongan butuh akun aktif yang login.';
  end if;
  if v_nama = '' or char_length(v_nama) > 200 then
    raise exception 'Nama kelompok harus diisi dan maksimal 200 karakter.';
  end if;
  if p_anggota is null or jsonb_typeof(p_anggota) is distinct from 'array' then
    raise exception 'Daftar anggota kelompok tidak valid.';
  end if;
  if jsonb_array_length(p_anggota) = 0 then
    raise exception 'Tambahkan minimal satu anggota kelompok.';
  end if;
  if jsonb_array_length(p_anggota) > 50 then
    raise exception 'Anggota kelompok maksimal 50 orang.';
  end if;

  for v_item in select value from jsonb_array_elements(p_anggota)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Anggota kelompok baris % tidak terbaca.', v_jumlah;
    end if;
    v_nama_anggota := btrim(coalesce(v_item ->> 'nama', ''));
    if v_nama_anggota = '' or char_length(v_nama_anggota) > 200 then
      raise exception 'Nama anggota kelompok harus diisi dan maksimal 200 karakter.';
    end if;
    if lower(v_nama_anggota) = any(v_kunci) then
      raise exception 'Nama anggota "%" tercatat lebih dari sekali dalam kelompok.', v_nama_anggota;
    end if;
    v_kunci := array_append(v_kunci, lower(v_nama_anggota));
    v_pemimpin := coalesce(v_item ->> 'pemimpin', '') = 'true';
    if v_pemimpin then
      v_leader := v_leader + 1;
    end if;
    v_anggota := v_anggota || jsonb_build_array(jsonb_build_object(
      'nama', v_nama_anggota,
      'pemimpin', v_pemimpin,
      'urutan', v_jumlah
    ));
  end loop;

  if v_leader <> 1 then
    raise exception 'Pilih satu anggota sebagai leader kelompok.';
  end if;

  if p_id is null then
    if exists (
      select 1 from public.borongan_kelompok
       where pemilik = auth.uid() and lower(btrim(nama)) = lower(v_nama)
    ) then
      raise exception 'Kelompok dengan nama "%" sudah ada.', v_nama;
    end if;
    insert into public.borongan_kelompok (pemilik, nama)
    values (auth.uid(), v_nama)
    returning * into v_hasil;
  else
    select * into v_hasil
      from public.borongan_kelompok
     where id = p_id and pemilik = auth.uid()
     for update;
    if not found then
      raise exception 'Kelompok borongan tidak ditemukan pada akun ini.';
    end if;
    if exists (
      select 1 from public.borongan_kelompok
       where pemilik = auth.uid()
         and lower(btrim(nama)) = lower(v_nama)
         and id <> p_id
    ) then
      raise exception 'Kelompok dengan nama "%" sudah ada.', v_nama;
    end if;
    update public.borongan_kelompok set nama = v_nama where id = p_id;
    delete from public.borongan_kelompok_anggota where kelompok_id = p_id;
  end if;

  for v_item in select value from jsonb_array_elements(v_anggota)
  loop
    insert into public.borongan_kelompok_anggota
      (pemilik, kelompok_id, nama, pemimpin, urutan)
    values (
      auth.uid(),
      v_hasil.id,
      btrim(v_item ->> 'nama'),
      coalesce((v_item ->> 'pemimpin') = 'true', false),
      coalesce((v_item ->> 'urutan')::int, 0)
    );
  end loop;

  return v_hasil;
end;
$$;

create or replace function public.hapus_borongan_kelompok(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menghapus kelompok borongan butuh akun aktif yang login.';
  end if;
  if not exists (
    select 1 from public.borongan_kelompok
     where id = p_id and pemilik = auth.uid()
  ) then
    raise exception 'Kelompok borongan tidak ditemukan pada akun ini.';
  end if;
  if exists (
    select 1 from public.borongan_kelompok_mingguan
     where kelompok_id = p_id and pemilik = auth.uid()
  ) then
    raise exception 'Kelompok masih punya catatan borongan mingguan. Hapus catatan mingguannya dulu.';
  end if;
  delete from public.borongan_kelompok where id = p_id and pemilik = auth.uid();
end;
$$;

create or replace function public.simpan_borongan_kelompok_mingguan(
  p_kelompok_id uuid,
  p_mulai date,
  p_total numeric,
  p_anggota jsonb
)
returns setof public.borongan_kelompok_mingguan_anggota
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_kelompok public.borongan_kelompok;
  v_item jsonb;
  v_elemen jsonb;
  v_nama text;
  v_hari_teks text;
  v_hari numeric;
  v_anggota public.borongan_kelompok_anggota;
  v_baris jsonb := '[]'::jsonb;
  v_baris_upah jsonb := '[]'::jsonb;
  v_kunci text[] := array[]::text[];
  v_jumlah int := 0;
  v_cocok int := 0;
  v_total_kelompok int := 0;
  v_total_hari int := 0;
  v_upah numeric;
  v_jumlah_upah numeric;
  v_selisih numeric;
  v_indeks int;
  v_mingguan_id uuid;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan borongan mingguan butuh akun aktif yang login.';
  end if;
  if p_kelompok_id is null then
    raise exception 'Pilih kelompok borongan dulu.';
  end if;
  select * into v_kelompok
    from public.borongan_kelompok
   where id = p_kelompok_id and pemilik = auth.uid();
  if not found then
    raise exception 'Kelompok borongan tidak ditemukan pada akun ini.';
  end if;
  if p_mulai is null then
    raise exception 'Tanggal mulai minggu belum diisi.';
  end if;
  if p_total is null
    or p_total <> p_total
    or p_total <= 0
    or p_total > 999999999999.99
  then
    raise exception 'Total pendapatan harus lebih dari nol.';
  end if;
  if round(p_total, 2) <> p_total then
    raise exception 'Total pendapatan maksimal dua angka desimal.';
  end if;
  if p_anggota is null or jsonb_typeof(p_anggota) is distinct from 'array' then
    raise exception 'Daftar anggota kelompok tidak valid.';
  end if;
  if jsonb_array_length(p_anggota) = 0 then
    raise exception 'Tambahkan minimal satu anggota kelompok.';
  end if;
  if jsonb_array_length(p_anggota) > 50 then
    raise exception 'Anggota kelompok maksimal 50 orang.';
  end if;

  select count(*) into v_total_kelompok
    from public.borongan_kelompok_anggota
   where kelompok_id = p_kelompok_id and pemilik = auth.uid();
  if jsonb_array_length(p_anggota) <> v_total_kelompok then
    raise exception 'Anggota kelompok sudah berubah. Muat ulang halaman lalu simpan lagi.';
  end if;

  for v_item in select value from jsonb_array_elements(p_anggota)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Anggota kelompok baris % tidak terbaca.', v_jumlah;
    end if;
    v_nama := btrim(coalesce(v_item ->> 'nama', ''));
    if v_nama = '' then
      raise exception 'Isi nama anggota pada baris %.', v_jumlah;
    end if;
    if lower(v_nama) = any(v_kunci) then
      raise exception 'Anggota "%" tercatat lebih dari sekali.', v_nama;
    end if;
    v_kunci := array_append(v_kunci, lower(v_nama));

    select * into v_anggota
      from public.borongan_kelompok_anggota
     where kelompok_id = p_kelompok_id
       and pemilik = auth.uid()
       and lower(btrim(nama)) = lower(v_nama);
    if not found then
      raise exception 'Anggota % tidak ditemukan pada kelompok ini.', v_nama;
    end if;

    v_hari_teks := btrim(coalesce(v_item ->> 'hari_masuk', ''));
    if v_hari_teks = '' then
      v_hari_teks := '0';
    end if;
    begin
      v_hari := v_hari_teks::numeric;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Hari masuk % tidak valid.', v_anggota.nama;
    end;
    if v_hari = 'NaN'::numeric
      or v_hari < 0
      or v_hari > 7
      or round(v_hari) <> v_hari
    then
      raise exception 'Hari masuk % harus bilangan bulat 0 sampai 7.', v_anggota.nama;
    end if;

    v_baris := v_baris || jsonb_build_array(jsonb_build_object(
      'nama', v_anggota.nama,
      'pemimpin', v_anggota.pemimpin,
      'hari_masuk', v_hari::int,
      'urutan', v_anggota.urutan
    ));
    v_total_hari := v_total_hari + v_hari::int;
    v_cocok := v_cocok + 1;
  end loop;

  if v_cocok <> v_total_kelompok then
    raise exception 'Anggota kelompok sudah berubah. Muat ulang halaman lalu simpan lagi.';
  end if;
  if v_total_hari = 0 then
    raise exception 'Isi hari masuk minimal satu anggota.';
  end if;

  for v_elemen in select value from jsonb_array_elements(v_baris)
  loop
    v_upah := round(p_total * (v_elemen ->> 'hari_masuk')::numeric / v_total_hari, 2);
    v_baris_upah := v_baris_upah || jsonb_build_array(v_elemen || jsonb_build_object('upah', v_upah));
  end loop;

  select coalesce(sum((value ->> 'upah')::numeric), 0)
    into v_jumlah_upah
    from jsonb_array_elements(v_baris_upah);
  v_selisih := round(p_total - v_jumlah_upah, 2);
  if v_selisih <> 0 then
    for v_indeks in reverse (jsonb_array_length(v_baris_upah) - 1)..0
    loop
      if ((v_baris_upah -> v_indeks) ->> 'hari_masuk')::int > 0 then
        v_baris_upah := jsonb_set(
          v_baris_upah,
          array[v_indeks::text, 'upah'],
          to_jsonb(((v_baris_upah -> v_indeks) ->> 'upah')::numeric + v_selisih)
        );
        exit;
      end if;
    end loop;
  end if;

  insert into public.borongan_kelompok_mingguan
    (pemilik, kelompok_id, mulai, selesai, total_pendapatan, total_hari)
  values (
    auth.uid(),
    p_kelompok_id,
    p_mulai,
    p_mulai + 6,
    round(p_total, 2),
    v_total_hari
  )
  on conflict (kelompok_id, mulai) do update
    set selesai = excluded.selesai,
        total_pendapatan = excluded.total_pendapatan,
        total_hari = excluded.total_hari,
        diperbarui_pada = now()
    where public.borongan_kelompok_mingguan.pemilik = auth.uid()
  returning id into v_mingguan_id;

  if v_mingguan_id is null then
    raise exception 'Catatan borongan mingguan tidak bisa disimpan.';
  end if;

  delete from public.borongan_kelompok_mingguan_anggota
   where mingguan_id = v_mingguan_id;

  for v_elemen in select value from jsonb_array_elements(v_baris_upah)
  loop
    insert into public.borongan_kelompok_mingguan_anggota
      (pemilik, mingguan_id, nama, pemimpin, hari_masuk, upah, urutan)
    values (
      auth.uid(),
      v_mingguan_id,
      v_elemen ->> 'nama',
      coalesce((v_elemen ->> 'pemimpin') = 'true', false),
      (v_elemen ->> 'hari_masuk')::int,
      (v_elemen ->> 'upah')::numeric,
      coalesce((v_elemen ->> 'urutan')::int, 0)
    );
  end loop;

  return query
    select *
      from public.borongan_kelompok_mingguan_anggota
     where mingguan_id = v_mingguan_id
     order by urutan, dibuat_pada;
end;
$$;

create or replace function public.hapus_borongan_kelompok_mingguan(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menghapus borongan mingguan butuh akun aktif yang login.';
  end if;
  delete from public.borongan_kelompok_mingguan
   where id = p_id and pemilik = auth.uid();
  if not found then
    raise exception 'Catatan borongan mingguan tidak ditemukan pada akun ini.';
  end if;
end;
$$;

revoke all on function public.simpan_borongan_kelompok(uuid, text, jsonb) from public, anon;
grant execute on function public.simpan_borongan_kelompok(uuid, text, jsonb) to authenticated;
revoke all on function public.hapus_borongan_kelompok(uuid) from public, anon;
grant execute on function public.hapus_borongan_kelompok(uuid) to authenticated;
revoke all on function public.simpan_borongan_kelompok_mingguan(uuid, date, numeric, jsonb) from public, anon;
grant execute on function public.simpan_borongan_kelompok_mingguan(uuid, date, numeric, jsonb) to authenticated;
revoke all on function public.hapus_borongan_kelompok_mingguan(uuid) from public, anon;
grant execute on function public.hapus_borongan_kelompok_mingguan(uuid) to authenticated;

notify pgrst, 'reload schema';
