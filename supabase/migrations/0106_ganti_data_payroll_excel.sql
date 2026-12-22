-- 0106: Ganti data payroll suatu periode dari impor Excel.
-- File Excel adalah sumber data payroll periode itu. Absensi, potongan, dan reward kinerja
-- karyawan yang ada di file untuk periode tersebut dihapus lalu diisi ulang, bukan ditambahkan.
-- Semua langkah dalam satu transaksi: bila ada baris gagal, data lama tetap utuh.
-- Biaya operasional jenis lain dan data karyawan lain di luar daftar file tidak disentuh.

create or replace function public.ganti_data_payroll_excel(
  p_periode_mulai date,
  p_periode_selesai date,
  p_nama text[],
  p_hari jsonb,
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
  v_baris record;
  v_nama_baris text;
  v_nama_normal text;
  v_status text;
  v_keterangan text;
  v_setengah boolean;
  v_jenis text;
  v_jenis_potongan text;
  v_nilai numeric;
begin
  if v_uid is null or fun.peran_saya() is null then
    raise exception 'Mengganti data payroll butuh akun aktif yang login.';
  end if;
  if not fun.adalah_admin() then
    raise exception 'Mengganti data payroll hanya bisa dilakukan akun master.';
  end if;
  if p_periode_mulai is null or p_periode_selesai is null or p_periode_selesai < p_periode_mulai then
    raise exception 'Periode payroll harus diisi dan tanggal akhir tidak boleh sebelum tanggal awal.';
  end if;
  if p_hari is null or jsonb_typeof(p_hari) is distinct from 'array' then
    raise exception 'Daftar absensi tidak valid.';
  end if;
  if p_biaya is null or jsonb_typeof(p_biaya) is distinct from 'array' then
    raise exception 'Daftar potongan dan reward tidak valid.';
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

  -- Validasi absensi sebelum data lama dihapus.
  for v_baris in
    select * from jsonb_to_recordset(p_hari) as x(
      nama text, tanggal date, status text, keterangan text, setengah_hari boolean
    )
  loop
    v_nama_baris := btrim(coalesce(v_baris.nama, ''));
    if v_nama_baris = '' or char_length(v_nama_baris) > 200 then
      raise exception 'Nama karyawan pada absensi harus diisi dan maksimal 200 karakter.';
    end if;
    v_nama_normal := lower(v_nama_baris);
    if not (v_nama_normal = any(v_nama)) then
      raise exception 'Absensi % berada di luar daftar karyawan yang diimpor.', v_nama_baris;
    end if;
    if v_baris.tanggal is null or v_baris.tanggal < p_periode_mulai or v_baris.tanggal > p_periode_selesai then
      raise exception 'Tanggal absensi % berada di luar periode payroll.', v_nama_baris;
    end if;
    v_status := v_baris.status;
    if v_status is null or v_status not in ('hadir', 'tanpa_upah', 'izin_dibayar', 'tidak_dijadwalkan') then
      raise exception 'Status absensi untuk % tidak dikenal.', v_nama_baris;
    end if;
    v_keterangan := nullif(btrim(coalesce(v_baris.keterangan, '')), '');
    if v_status <> 'hadir' and v_keterangan is null then
      raise exception 'Isi keterangan untuk % yang tidak masuk.', v_nama_baris;
    end if;
    if char_length(coalesce(v_keterangan, '')) > 500 then
      raise exception 'Keterangan absensi maksimal 500 karakter.';
    end if;
    if not exists (
      select 1
        from public.karyawan
       where pemilik = v_uid
         and lower(btrim(nama)) = v_nama_normal
    ) then
      raise exception 'Karyawan % tidak ditemukan pada daftar.', v_nama_baris;
    end if;
  end loop;

  -- Validasi potongan dan reward sebelum data lama dihapus.
  for v_baris in
    select * from jsonb_to_recordset(p_biaya) as x(
      nama text, jenis text, nilai numeric, jenis_potongan text
    )
  loop
    v_nama_baris := btrim(coalesce(v_baris.nama, ''));
    if v_nama_baris = '' or char_length(v_nama_baris) > 200 then
      raise exception 'Nama karyawan pada potongan atau reward harus diisi dan maksimal 200 karakter.';
    end if;
    if not (lower(v_nama_baris) = any(v_nama)) then
      raise exception 'Potongan atau reward % berada di luar daftar karyawan yang diimpor.', v_nama_baris;
    end if;
    v_jenis := v_baris.jenis;
    if v_jenis is null or v_jenis not in ('potongan_karyawan', 'reward_kinerja') then
      raise exception 'Jenis potongan atau reward untuk % tidak dikenal.', v_nama_baris;
    end if;
    v_nilai := round(v_baris.nilai, 2);
    if v_nilai is null or v_nilai <= 0 or v_nilai = 'NaN'::numeric or v_nilai > 999999999999.99 then
      raise exception 'Nominal potongan atau reward untuk % harus lebih dari nol.', v_nama_baris;
    end if;
    if v_jenis = 'potongan_karyawan' then
      v_jenis_potongan := lower(btrim(coalesce(v_baris.jenis_potongan, '')));
      if v_jenis_potongan not in ('kasbon', 'rokok', 'warung', 'terlambat', 'lainnya') then
        raise exception 'Jenis potongan karyawan untuk % tidak dikenal.', v_nama_baris;
      end if;
    end if;
  end loop;

  -- Ganti data payroll periode ini untuk karyawan yang ada di file.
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

  for v_baris in
    select * from jsonb_to_recordset(p_hari) as x(
      nama text, tanggal date, status text, keterangan text, setengah_hari boolean
    )
  loop
    v_nama_baris := btrim(v_baris.nama);
    v_keterangan := nullif(btrim(coalesce(v_baris.keterangan, '')), '');
    v_setengah := coalesce(v_baris.setengah_hari, false) and v_baris.status = 'hadir';
    insert into public.absensi_karyawan (
      pemilik, nama, tanggal, status, keterangan, jam_lembur, nominal_lembur, setengah_hari
    )
    values (v_uid, v_nama_baris, v_baris.tanggal, v_baris.status, v_keterangan, 0, 0, v_setengah)
    on conflict (pemilik, tanggal, (lower(btrim(nama))))
    do update set
      status = excluded.status,
      keterangan = excluded.keterangan,
      jam_lembur = excluded.jam_lembur,
      nominal_lembur = excluded.nominal_lembur,
      jenis_hari = null,
      terlambat = false,
      setengah_hari = excluded.setengah_hari,
      is_supir = false,
      jam_masuk = null,
      jam_keluar = null,
      borongan_harga_id = null,
      borongan_nama_barang = null,
      borongan_harga = null,
      borongan_jumlah = null,
      borongan_item = null;
    v_simpan_absensi := v_simpan_absensi + 1;
  end loop;

  for v_baris in
    select * from jsonb_to_recordset(p_biaya) as x(
      nama text, jenis text, nilai numeric, jenis_potongan text
    )
  loop
    v_nama_baris := btrim(v_baris.nama);
    v_jenis := v_baris.jenis;
    v_nilai := round(v_baris.nilai, 2);
    v_jenis_potongan := case
      when v_jenis = 'potongan_karyawan' then lower(btrim(coalesce(v_baris.jenis_potongan, '')))
      else null
    end;
    insert into public.biaya_operasional (
      pemilik, jenis, keterangan, tanggal, nilai, jenis_potongan
    )
    values (v_uid, v_jenis, v_nama_baris, p_periode_selesai, v_nilai, v_jenis_potongan);
    v_simpan_biaya := v_simpan_biaya + 1;
  end loop;

  return jsonb_build_object(
    'absensi_dihapus', v_hapus_absensi,
    'biaya_dihapus', v_hapus_biaya,
    'absensi_disimpan', v_simpan_absensi,
    'biaya_disimpan', v_simpan_biaya
  );
end;
$$;

revoke all on function public.ganti_data_payroll_excel(date, date, text[], jsonb, jsonb) from public, anon;
grant execute on function public.ganti_data_payroll_excel(date, date, text[], jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
