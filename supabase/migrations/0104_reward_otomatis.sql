-- 0104: Reward otomatis dari pool gaji bulanan.
-- Karyawan menyimpan tanggal masuk dan persentase Reward MK, tunjangan divisi, serta Gaji TK.
-- Nominal reward dihitung di aplikasi dari pool bulanan x persentase; Gaji TK hanya berlaku
-- bila masa kerja lebih dari 6 bulan. Pool disimpan per akun per bulan lewat RPC.

alter table public.karyawan
  add column if not exists tanggal_masuk date,
  add column if not exists persen_reward_mk numeric(8, 3) not null default 0,
  add column if not exists persen_tunjangan_divisi numeric(8, 3) not null default 0,
  add column if not exists persen_gaji_tk numeric(8, 3) not null default 0;

alter table public.karyawan
  drop constraint if exists karyawan_persen_reward_mk_valid,
  drop constraint if exists karyawan_persen_tunjangan_divisi_valid,
  drop constraint if exists karyawan_persen_gaji_tk_valid,
  drop constraint if exists karyawan_tanggal_masuk_valid;

alter table public.karyawan
  add constraint karyawan_persen_reward_mk_valid check (
    persen_reward_mk >= 0 and persen_reward_mk <= 100
  ),
  add constraint karyawan_persen_tunjangan_divisi_valid check (
    persen_tunjangan_divisi >= 0 and persen_tunjangan_divisi <= 100
  ),
  add constraint karyawan_persen_gaji_tk_valid check (
    persen_gaji_tk >= 0 and persen_gaji_tk <= 100
  ),
  add constraint karyawan_tanggal_masuk_valid check (
    tanggal_masuk is null or tanggal_masuk between date '2000-01-01' and date '2100-12-31'
  );

create table if not exists public.pool_gaji_bulanan (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  bulan date not null,
  nilai numeric(16, 2) not null check (nilai > 0 and nilai <= 999999999999.99),
  dibuat_pada timestamptz not null default now(),
  diperbarui_pada timestamptz not null default now(),
  constraint pool_gaji_bulanan_bulan_awal check (extract(day from bulan) = 1),
  constraint pool_gaji_bulanan_pemilik_bulan_key unique (pemilik, bulan)
);

grant select on public.pool_gaji_bulanan to authenticated;
revoke all on public.pool_gaji_bulanan from public, anon;

alter table public.pool_gaji_bulanan enable row level security;

create policy baca_pool_gaji_bulanan on public.pool_gaji_bulanan for select to authenticated
  using (fun.peran_saya() is not null and pemilik = auth.uid());

create trigger jaga_pemilik before insert or update or delete on public.pool_gaji_bulanan
  for each row execute function fun.jaga_pemilik();
create trigger jaga_akun_aktif before insert or update or delete on public.pool_gaji_bulanan
  for each row execute function fun.jaga_akun_aktif();

-- Hapus overload lama agar tidak ambigu. Argumen baru ditambah di belakang dengan nilai bawaan.
drop function if exists public.simpan_karyawan_dengan_tarif_lembur(
  uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text, text,
  numeric, boolean, numeric, text, numeric
);
drop function if exists public.simpan_karyawan(
  uuid, text, text, numeric, int, text, text, text, text, text, text, text, text,
  numeric, boolean, numeric, text, numeric
);

create or replace function public.simpan_karyawan(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric default null,
  p_hari_kerja_terjadwal int default null,
  p_nik text default null,
  p_no_rekening text default null,
  p_nama_bank text default null,
  p_atas_nama_rekening text default null,
  p_foto_ktp text default null,
  p_npwp text default null,
  p_bpjs text default null,
  p_divisi text default null,
  p_gaji_harian numeric default null,
  p_is_supir boolean default false,
  p_uang_makan numeric default null,
  p_jam_masuk text default null,
  p_upah_supir numeric default null,
  p_tanggal_masuk text default null,
  p_persen_reward_mk numeric default null,
  p_persen_tunjangan_divisi numeric default null,
  p_persen_gaji_tk numeric default null
)
returns public.karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text := btrim(coalesce(p_nama, ''));
  v_lama public.karyawan;
  v_hasil public.karyawan;
  v_jam_masuk text := nullif(btrim(coalesce(p_jam_masuk, '')), '');
  v_tanggal_masuk date;
  v_persen_reward_mk numeric;
  v_persen_tunjangan_divisi numeric;
  v_persen_gaji_tk numeric;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan karyawan butuh akun aktif yang login.';
  end if;
  if v_nama = '' or char_length(v_nama) > 200 then
    raise exception 'Nama karyawan harus diisi dan maksimal 200 karakter.';
  end if;
  if p_jenis not in ('bulanan', 'borongan', 'harian', 'campuran') then
    raise exception 'Jenis pembayaran karyawan tidak dikenal.';
  end if;
  if p_jenis = 'bulanan' and (
    p_gaji_bulanan is null
    or p_gaji_bulanan <= 0
    or p_gaji_bulanan = 'NaN'::numeric
    or p_gaji_bulanan > 999999999999.99
    or p_hari_kerja_terjadwal is null
    or p_hari_kerja_terjadwal <= 0
  ) then
    raise exception 'Gaji bulanan dan hari kerja terjadwal harus lebih dari nol.';
  end if;
  if p_jenis in ('borongan', 'harian', 'campuran') and (p_gaji_bulanan is not null or p_hari_kerja_terjadwal is not null) then
    raise exception 'Rincian gaji bulanan tidak berlaku untuk karyawan borongan, harian, atau campuran.';
  end if;
  if p_gaji_harian is not null and (p_gaji_harian <= 0 or p_gaji_harian > 999999999999.99) then
    raise exception 'Gaji harian harus lebih dari nol.';
  end if;
  if p_upah_supir is not null and (p_upah_supir <= 0 or p_upah_supir > 999999999999.99) then
    raise exception 'Gaji supir/kernet per hari harus lebih dari nol.';
  end if;
  if p_uang_makan is not null and (p_uang_makan < 0 or p_uang_makan > 999999999999.99) then
    raise exception 'Uang makan tidak valid.';
  end if;
  if v_jam_masuk is not null and v_jam_masuk !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Jam masuk harus berformat HH:MM.';
  end if;

  -- p_tanggal_masuk null = pertahankan nilai lama; '' = kosongkan.
  if p_tanggal_masuk is not null then
    if btrim(p_tanggal_masuk) <> '' then
      if btrim(p_tanggal_masuk) !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Tanggal masuk harus berformat YYYY-MM-DD.';
      end if;
      begin
        v_tanggal_masuk := btrim(p_tanggal_masuk)::date;
      exception when datetime_field_overflow or invalid_datetime_format then
        raise exception 'Tanggal masuk tidak valid.';
      end;
      if v_tanggal_masuk < date '2000-01-01' or v_tanggal_masuk > date '2100-12-31' then
        raise exception 'Tanggal masuk tidak valid.';
      end if;
    end if;
  end if;

  if p_persen_reward_mk is not null then
    if p_persen_reward_mk = 'NaN'::numeric or p_persen_reward_mk < 0 or p_persen_reward_mk > 100 then
      raise exception 'Persentase Reward MK harus antara 0 dan 100.';
    end if;
    v_persen_reward_mk := round(p_persen_reward_mk, 3);
  end if;
  if p_persen_tunjangan_divisi is not null then
    if p_persen_tunjangan_divisi = 'NaN'::numeric or p_persen_tunjangan_divisi < 0 or p_persen_tunjangan_divisi > 100 then
      raise exception 'Persentase tunjangan divisi harus antara 0 dan 100.';
    end if;
    v_persen_tunjangan_divisi := round(p_persen_tunjangan_divisi, 3);
  end if;
  if p_persen_gaji_tk is not null then
    if p_persen_gaji_tk = 'NaN'::numeric or p_persen_gaji_tk < 0 or p_persen_gaji_tk > 100 then
      raise exception 'Persentase Gaji TK harus antara 0 dan 100.';
    end if;
    v_persen_gaji_tk := round(p_persen_gaji_tk, 3);
  end if;

  if p_id is null then
    insert into public.karyawan (
      pemilik, nama, jenis, gaji_bulanan, hari_kerja_terjadwal,
      nik, no_rekening, nama_bank, atas_nama_rekening, foto_ktp, npwp, bpjs,
      divisi, gaji_harian, is_supir, uang_makan, jam_masuk, upah_supir,
      tanggal_masuk, persen_reward_mk, persen_tunjangan_divisi, persen_gaji_tk
    )
    values (
      auth.uid(),
      v_nama,
      p_jenis,
      case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
      case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end,
      nullif(btrim(coalesce(p_nik, '')), ''),
      nullif(btrim(coalesce(p_no_rekening, '')), ''),
      nullif(btrim(coalesce(p_nama_bank, '')), ''),
      nullif(btrim(coalesce(p_atas_nama_rekening, '')), ''),
      nullif(p_foto_ktp, ''),
      nullif(btrim(coalesce(p_npwp, '')), ''),
      nullif(btrim(coalesce(p_bpjs, '')), ''),
      nullif(btrim(coalesce(p_divisi, '')), ''),
      p_gaji_harian,
      coalesce(p_is_supir, false),
      p_uang_makan,
      v_jam_masuk,
      p_upah_supir,
      v_tanggal_masuk,
      coalesce(v_persen_reward_mk, 0),
      coalesce(v_persen_tunjangan_divisi, 0),
      coalesce(v_persen_gaji_tk, 0)
    )
    returning * into v_hasil;
    return v_hasil;
  end if;

  select * into v_lama
    from public.karyawan
   where id = p_id and pemilik = auth.uid()
   for update;
  if not found then
    raise exception 'Karyawan tidak ditemukan pada akun ini.';
  end if;

  if lower(btrim(v_lama.nama)) <> lower(v_nama) then
    update public.absensi_karyawan
       set nama = v_nama
     where pemilik = auth.uid()
       and lower(btrim(nama)) = lower(btrim(v_lama.nama));
    update public.biaya_operasional
       set keterangan = v_nama
     where pemilik = auth.uid()
       and jenis = 'gaji_karyawan'
       and lower(btrim(keterangan)) = lower(btrim(v_lama.nama));
  end if;

  update public.karyawan
     set nama = v_nama,
         jenis = p_jenis,
         gaji_bulanan = case when p_jenis = 'bulanan' then p_gaji_bulanan else null end,
         hari_kerja_terjadwal = case when p_jenis = 'bulanan' then p_hari_kerja_terjadwal else null end,
         nik = coalesce(nullif(btrim(coalesce(p_nik, '')), ''), nik),
         no_rekening = coalesce(nullif(btrim(coalesce(p_no_rekening, '')), ''), no_rekening),
         nama_bank = coalesce(nullif(btrim(coalesce(p_nama_bank, '')), ''), nama_bank),
         atas_nama_rekening = coalesce(nullif(btrim(coalesce(p_atas_nama_rekening, '')), ''), atas_nama_rekening),
         foto_ktp = coalesce(nullif(p_foto_ktp, ''), foto_ktp),
         npwp = coalesce(nullif(btrim(coalesce(p_npwp, '')), ''), npwp),
         bpjs = coalesce(nullif(btrim(coalesce(p_bpjs, '')), ''), bpjs),
         divisi = coalesce(nullif(btrim(coalesce(p_divisi, '')), ''), divisi),
         gaji_harian = coalesce(p_gaji_harian, gaji_harian),
         is_supir = coalesce(p_is_supir, is_supir),
         uang_makan = coalesce(p_uang_makan, uang_makan),
         jam_masuk = coalesce(v_jam_masuk, jam_masuk),
         upah_supir = p_upah_supir,
         tanggal_masuk = case when p_tanggal_masuk is null then tanggal_masuk else v_tanggal_masuk end,
         persen_reward_mk = coalesce(v_persen_reward_mk, persen_reward_mk),
         persen_tunjangan_divisi = coalesce(v_persen_tunjangan_divisi, persen_tunjangan_divisi),
         persen_gaji_tk = coalesce(v_persen_gaji_tk, persen_gaji_tk)
   where id = p_id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

create or replace function public.simpan_karyawan_dengan_tarif_lembur(
  p_id uuid,
  p_nama text,
  p_jenis text,
  p_gaji_bulanan numeric default null,
  p_hari_kerja_terjadwal int default null,
  p_tarif_lembur_per_jam numeric default null,
  p_nik text default null,
  p_no_rekening text default null,
  p_nama_bank text default null,
  p_atas_nama_rekening text default null,
  p_foto_ktp text default null,
  p_npwp text default null,
  p_bpjs text default null,
  p_divisi text default null,
  p_gaji_harian numeric default null,
  p_is_supir boolean default false,
  p_uang_makan numeric default null,
  p_jam_masuk text default null,
  p_upah_supir numeric default null,
  p_tanggal_masuk text default null,
  p_persen_reward_mk numeric default null,
  p_persen_tunjangan_divisi numeric default null,
  p_persen_gaji_tk numeric default null
)
returns public.karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_hasil public.karyawan;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Menyimpan karyawan butuh akun aktif yang login.';
  end if;
  if p_jenis = 'bulanan' and p_tarif_lembur_per_jam is not null and (
    p_tarif_lembur_per_jam <= 0
    or p_tarif_lembur_per_jam = 'NaN'::numeric
    or p_tarif_lembur_per_jam > 999999999999.99
  ) then
    raise exception 'Tarif lembur per jam harus lebih dari nol.';
  end if;

  v_hasil := public.simpan_karyawan(
    p_id, p_nama, p_jenis, p_gaji_bulanan, p_hari_kerja_terjadwal,
    p_nik, p_no_rekening, p_nama_bank, p_atas_nama_rekening, p_foto_ktp, p_npwp, p_bpjs,
    p_divisi, p_gaji_harian, p_is_supir, p_uang_makan, p_jam_masuk, p_upah_supir,
    p_tanggal_masuk, p_persen_reward_mk, p_persen_tunjangan_divisi, p_persen_gaji_tk
  );
  update public.karyawan
     set tarif_lembur_per_jam = p_tarif_lembur_per_jam
   where id = v_hasil.id and pemilik = auth.uid()
   returning * into v_hasil;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_karyawan(
  uuid, text, text, numeric, int, text, text, text, text, text, text, text, text,
  numeric, boolean, numeric, text, numeric, text, numeric, numeric, numeric
) from public, anon;
grant execute on function public.simpan_karyawan(
  uuid, text, text, numeric, int, text, text, text, text, text, text, text, text,
  numeric, boolean, numeric, text, numeric, text, numeric, numeric, numeric
) to authenticated;

revoke all on function public.simpan_karyawan_dengan_tarif_lembur(
  uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text, text,
  numeric, boolean, numeric, text, numeric, text, numeric, numeric, numeric
) from public, anon;
grant execute on function public.simpan_karyawan_dengan_tarif_lembur(
  uuid, text, text, numeric, int, numeric, text, text, text, text, text, text, text, text,
  numeric, boolean, numeric, text, numeric, text, numeric, numeric, numeric
) to authenticated;

create or replace function public.simpan_pool_gaji(
  p_bulan date,
  p_nilai numeric default null
)
returns public.pool_gaji_bulanan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_lama public.pool_gaji_bulanan;
  v_hasil public.pool_gaji_bulanan;
begin
  if v_uid is null or fun.peran_saya() is null then
    raise exception 'Menyimpan pool gaji butuh akun aktif yang login.';
  end if;
  if p_bulan is null or extract(day from p_bulan)::int <> 1 then
    raise exception 'Bulan pool harus tanggal 1 awal bulan.';
  end if;

  select * into v_lama
    from public.pool_gaji_bulanan
   where pemilik = v_uid and bulan = p_bulan
   for update;
  if v_lama.id is not null and not fun.adalah_admin() then
    raise exception 'Mengubah pool gaji hanya bisa dilakukan akun master.';
  end if;

  if p_nilai is null or p_nilai = 0 then
    if v_lama.id is not null then
      delete from public.pool_gaji_bulanan where id = v_lama.id;
    end if;
    return null;
  end if;
  if p_nilai = 'NaN'::numeric or p_nilai < 0 or p_nilai > 999999999999.99 then
    raise exception 'Pool gaji harus angka lebih dari nol.';
  end if;

  if v_lama.id is null then
    insert into public.pool_gaji_bulanan (pemilik, bulan, nilai)
    values (v_uid, p_bulan, round(p_nilai, 2))
    returning * into v_hasil;
  else
    update public.pool_gaji_bulanan
       set nilai = round(p_nilai, 2), diperbarui_pada = now()
     where id = v_lama.id
     returning * into v_hasil;
  end if;
  return v_hasil;
end;
$$;

revoke all on function public.simpan_pool_gaji(date, numeric) from public, anon;
grant execute on function public.simpan_pool_gaji(date, numeric) to authenticated;

notify pgrst, 'reload schema';
