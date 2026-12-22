-- 0107: Pulihkan data payroll dari cadangan impor Excel dalam satu transaksi.
-- Fungsi ini menghapus data payroll periode tertentu untuk karyawan pada daftar,
-- lalu memasukkan kembali baris cadangan. Semua langkah berjalan dalam satu transaksi.

create or replace function public.pulihkan_data_payroll_excel(
  p_periode_mulai date,
  p_periode_selesai date,
  p_nama text[],
  p_absensi jsonb,
  p_biaya jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_nama text[] := array[]::text[];
  v_hapus_absensi int := 0;
  v_hapus_biaya int := 0;
  v_simpan_absensi int := 0;
  v_simpan_biaya int := 0;
  v_cols_abs text;
  v_sel_abs text;
  v_cols_biaya text;
  v_sel_biaya text;
  v_sql text;
begin
  if v_uid is null or fun.peran_saya() is null then
    raise exception 'Pemulihan data payroll butuh akun aktif yang login.';
  end if;
  if not fun.adalah_admin() then
    raise exception 'Pemulihan data payroll hanya bisa dilakukan akun master.';
  end if;
  if p_periode_mulai is null or p_periode_selesai is null or p_periode_selesai < p_periode_mulai then
    raise exception 'Periode payroll harus diisi dan tanggal akhir tidak boleh sebelum tanggal awal.';
  end if;
  if p_absensi is not null and jsonb_typeof(p_absensi) is distinct from 'array' then
    raise exception 'Cadangan absensi tidak valid.';
  end if;
  if p_biaya is not null and jsonb_typeof(p_biaya) is distinct from 'array' then
    raise exception 'Cadangan potongan dan reward tidak valid.';
  end if;

  select coalesce(array_agg(distinct kunci), array[]::text[])
    into v_nama
    from (
      select lower(btrim(nama)) as kunci
        from unnest(coalesce(p_nama, array[]::text[])) as nama
    ) as daftar
   where kunci <> '';
  if coalesce(array_length(v_nama, 1), 0) = 0 then
    raise exception 'Daftar nama karyawan payroll belum diisi.';
  end if;

  perform pg_advisory_xact_lock(
    hashtext(v_uid::text),
    hashtext('payroll:' || p_periode_mulai::text || ':' || p_periode_selesai::text)
  );

  delete from public.absensi_karyawan
   where pemilik = v_uid
     and tanggal between p_periode_mulai and p_periode_selesai
     and lower(btrim(nama)) = any(v_nama);
  get diagnostics v_hapus_absensi = row_count;

  delete from public.biaya_operasional
   where pemilik = v_uid
     and tanggal between p_periode_mulai and p_periode_selesai
     and jenis in ('potongan_karyawan', 'reward_kinerja')
     and lower(btrim(keterangan)) = any(v_nama);
  get diagnostics v_hapus_biaya = row_count;

  if p_absensi is not null and jsonb_array_length(p_absensi) > 0 then
    select string_agg(quote_ident(k), ', ' order by k),
           string_agg('r.' || quote_ident(k), ', ' order by k)
      into v_cols_abs, v_sel_abs
      from jsonb_object_keys(p_absensi -> 0) as k
     where exists (
       select 1 from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = 'absensi_karyawan'
          and c.column_name = k
          and c.column_name not in ('id', 'pemilik', 'dibuat_pada')
     );

    if v_cols_abs is null then
      raise exception 'Kolom absensi tidak ditemukan.';
    end if;

    v_sql := format(
      'insert into public.absensi_karyawan (%s) select %s from jsonb_populate_recordset(null::public.absensi_karyawan, $1) as r',
      v_cols_abs,
      v_sel_abs
    );
    execute v_sql using p_absensi;
    get diagnostics v_simpan_absensi = row_count;
  end if;

  if p_biaya is not null and jsonb_array_length(p_biaya) > 0 then
    select string_agg(quote_ident(k), ', ' order by k),
           string_agg('r.' || quote_ident(k), ', ' order by k)
      into v_cols_biaya, v_sel_biaya
      from jsonb_object_keys(p_biaya -> 0) as k
     where exists (
       select 1 from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = 'biaya_operasional'
          and c.column_name = k
          and c.column_name not in ('id', 'pemilik', 'dibuat_pada')
     );

    if v_cols_biaya is null then
      raise exception 'Kolom biaya operasional tidak ditemukan.';
    end if;

    v_sql := format(
      'insert into public.biaya_operasional (%s) select %s from jsonb_populate_recordset(null::public.biaya_operasional, $1) as r',
      v_cols_biaya,
      v_sel_biaya
    );
    execute v_sql using p_biaya;
    get diagnostics v_simpan_biaya = row_count;
  end if;

  return jsonb_build_object(
    'absensi_dihapus', v_hapus_absensi,
    'biaya_dihapus', v_hapus_biaya,
    'absensi_disimpan', v_simpan_absensi,
    'biaya_disimpan', v_simpan_biaya
  );
end;
$$;

revoke all on function public.pulihkan_data_payroll_excel(date, date, text[], jsonb, jsonb) from public, anon;
grant execute on function public.pulihkan_data_payroll_excel(date, date, text[], jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
