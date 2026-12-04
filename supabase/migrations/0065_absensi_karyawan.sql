alter table public.biaya_operasional
  add column periode_gaji_mulai date,
  add column periode_gaji_selesai date,
  add column hari_kerja_terjadwal int,
  add column hari_tanpa_upah int,
  add constraint biaya_operasional_rincian_gaji_valid check (
    (
      jenis = 'gaji_karyawan'
      and (
        (
          periode_gaji_mulai is null
          and periode_gaji_selesai is null
          and hari_kerja_terjadwal is null
          and hari_tanpa_upah is null
        )
        or (
          periode_gaji_mulai is not null
          and periode_gaji_selesai is not null
          and periode_gaji_selesai >= periode_gaji_mulai
          and hari_kerja_terjadwal is not null
          and hari_kerja_terjadwal > 0
          and hari_tanpa_upah is not null
          and hari_tanpa_upah >= 0
          and hari_tanpa_upah <= hari_kerja_terjadwal
        )
      )
    )
    or (
      jenis <> 'gaji_karyawan'
      and periode_gaji_mulai is null
      and periode_gaji_selesai is null
      and hari_kerja_terjadwal is null
      and hari_tanpa_upah is null
    )
  );

create table public.absensi_karyawan (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  nama text not null check (char_length(btrim(nama)) between 1 and 200),
  tanggal date not null,
  status text not null check (status in ('hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan')),
  dibuat_pada timestamptz not null default now()
);

create unique index absensi_karyawan_pemilik_tanggal_nama_uidx
  on public.absensi_karyawan (pemilik, tanggal, (lower(btrim(nama))));
create index absensi_karyawan_pemilik_tanggal_idx
  on public.absensi_karyawan (pemilik, tanggal);

grant select on public.absensi_karyawan to authenticated;
revoke all on public.absensi_karyawan from public, anon;

alter table public.absensi_karyawan enable row level security;

create policy baca_absensi_karyawan on public.absensi_karyawan for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

create trigger jaga_pemilik before insert or update or delete on public.absensi_karyawan
  for each row execute function fun.jaga_pemilik();

create trigger jaga_akun_aktif before insert or update or delete on public.absensi_karyawan
  for each row execute function fun.jaga_akun_aktif();

create or replace function public.catat_absensi_karyawan_banyak(
  p_tanggal date,
  p_baris jsonb
)
returns setof public.absensi_karyawan
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_item jsonb;
  v_baris record;
  v_nama text;
  v_nama_normal text;
  v_nama_unik text[] := array[]::text[];
  v_status text;
  v_hasil public.absensi_karyawan;
  v_jumlah int := 0;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat absensi butuh akun aktif yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal absensi belum diisi.';
  end if;
  if p_baris is null or jsonb_typeof(p_baris) is distinct from 'array' then
    raise exception 'Daftar absensi tidak valid.';
  end if;
  if jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan.';
  end if;

  for v_item in select value from jsonb_array_elements(p_baris)
  loop
    v_jumlah := v_jumlah + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Baris absensi % tidak terbaca.', v_jumlah;
    end if;
    v_nama := btrim(coalesce(v_item ->> 'nama', ''));
    if v_nama = '' then
      raise exception 'Isi nama karyawan pada baris %.', v_jumlah;
    end if;
    if char_length(v_nama) > 200 then
      raise exception 'Nama karyawan maksimal 200 karakter.';
    end if;

    v_nama_normal := lower(v_nama);
    if v_nama_normal = any(v_nama_unik) then
      raise exception 'Nama karyawan "%" tercatat lebih dari sekali pada tanggal ini.', v_nama;
    end if;
    v_nama_unik := array_append(v_nama_unik, v_nama_normal);

    v_status := v_item ->> 'status';
    if v_status is null or v_status not in ('hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan') then
      raise exception 'Status absensi untuk % tidak dikenal.', v_nama;
    end if;
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(nama text, status text)
  loop
    v_nama := btrim(v_baris.nama);
    insert into public.absensi_karyawan (pemilik, nama, tanggal, status)
    values (auth.uid(), v_nama, p_tanggal, v_baris.status)
    on conflict (pemilik, tanggal, (lower(btrim(nama))))
    do update set status = excluded.status
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

revoke all on function public.catat_absensi_karyawan_banyak(date, jsonb) from public, anon;
grant execute on function public.catat_absensi_karyawan_banyak(date, jsonb) to authenticated;

create or replace function public.catat_gaji_operasional_dengan_absensi_banyak(
  p_tanggal date,
  p_periode_mulai date,
  p_periode_selesai date,
  p_baris jsonb
)
returns setof public.biaya_operasional
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_baris record;
  v_nama text;
  v_nama_normal text;
  v_nama_unik text[] := array[]::text[];
  v_gaji numeric;
  v_potongan numeric;
  v_dibayar numeric;
  v_hari_tercatat bigint;
  v_hari_tanpa_upah bigint;
  v_jumlah int := 0;
  v_hasil public.biaya_operasional;
begin
  if auth.uid() is null or fun.peran_saya() is null then
    raise exception 'Mencatat gaji karyawan butuh akun aktif yang login.';
  end if;
  if p_tanggal is null then
    raise exception 'Tanggal gaji belum diisi.';
  end if;
  if p_periode_mulai is null or p_periode_selesai is null or p_periode_selesai < p_periode_mulai then
    raise exception 'Periode gaji harus diisi dan tanggal akhir tidak boleh sebelum tanggal awal.';
  end if;
  if p_baris is null or jsonb_typeof(p_baris) is distinct from 'array' then
    raise exception 'Daftar gaji tidak valid.';
  end if;
  if jsonb_array_length(p_baris) = 0 then
    raise exception 'Tambahkan minimal satu karyawan.';
  end if;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(
      nama text,
      gaji_pokok numeric,
      hari_kerja_terjadwal int
    )
  loop
    v_jumlah := v_jumlah + 1;
    v_nama := btrim(coalesce(v_baris.nama, ''));
    if v_nama = '' then
      raise exception 'Isi nama karyawan pada baris %.', v_jumlah;
    end if;
    if char_length(v_nama) > 200 then
      raise exception 'Nama karyawan maksimal 200 karakter.';
    end if;

    v_nama_normal := lower(v_nama);
    if v_nama_normal = any(v_nama_unik) then
      raise exception 'Nama karyawan "%" tercatat lebih dari sekali.', v_nama;
    end if;
    v_nama_unik := array_append(v_nama_unik, v_nama_normal);

    v_gaji := v_baris.gaji_pokok;
    if v_gaji is null or v_gaji <= 0 or v_gaji = 'NaN'::numeric or v_gaji > 999999999999.99 then
      raise exception 'Gaji bulanan untuk % harus lebih dari nol.', v_nama;
    end if;
    if v_baris.hari_kerja_terjadwal is null or v_baris.hari_kerja_terjadwal <= 0 then
      raise exception 'Hari kerja terjadwal untuk % harus lebih dari nol.', v_nama;
    end if;

    select count(*) filter (where status <> 'tidak_dijadwalkan'),
           count(*) filter (where status = 'tanpa_upah')
      into v_hari_tercatat, v_hari_tanpa_upah
      from public.absensi_karyawan
     where pemilik = auth.uid()
       and lower(btrim(nama)) = v_nama_normal
       and tanggal between p_periode_mulai and p_periode_selesai;
    if v_hari_tercatat <> v_baris.hari_kerja_terjadwal then
      raise exception 'Absensi % hari untuk % tidak cocok dengan % hari kerja terjadwal.',
        v_hari_tercatat, v_nama, v_baris.hari_kerja_terjadwal;
    end if;

    v_potongan := round(
      v_gaji * v_hari_tanpa_upah / v_baris.hari_kerja_terjadwal,
      2
    );
    v_dibayar := round(v_gaji - v_potongan, 2);
    if v_dibayar <= 0 then
      raise exception 'Gaji % setelah potongan harus lebih dari nol.', v_nama;
    end if;
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(p_baris) as x(
      nama text,
      gaji_pokok numeric,
      hari_kerja_terjadwal int
    )
  loop
    v_nama := btrim(v_baris.nama);
    v_nama_normal := lower(v_nama);
    v_gaji := v_baris.gaji_pokok;
    select count(*) filter (where status = 'tanpa_upah')
      into v_hari_tanpa_upah
      from public.absensi_karyawan
     where pemilik = auth.uid()
       and lower(btrim(nama)) = v_nama_normal
       and tanggal between p_periode_mulai and p_periode_selesai;
    v_potongan := round(
      v_gaji * v_hari_tanpa_upah / v_baris.hari_kerja_terjadwal,
      2
    );
    v_dibayar := round(v_gaji - v_potongan, 2);

    insert into public.biaya_operasional (
      pemilik,
      jenis,
      keterangan,
      tanggal,
      nilai,
      periode_gaji_mulai,
      periode_gaji_selesai,
      hari_kerja_terjadwal,
      hari_tanpa_upah
    )
    values (
      auth.uid(),
      'gaji_karyawan',
      v_nama,
      p_tanggal,
      v_dibayar,
      p_periode_mulai,
      p_periode_selesai,
      v_baris.hari_kerja_terjadwal,
      v_hari_tanpa_upah::int
    )
    returning * into v_hasil;
    return next v_hasil;
  end loop;
end;
$$;

revoke all on function public.catat_gaji_operasional_dengan_absensi_banyak(date, date, date, jsonb)
  from public, anon;
grant execute on function public.catat_gaji_operasional_dengan_absensi_banyak(date, date, date, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
