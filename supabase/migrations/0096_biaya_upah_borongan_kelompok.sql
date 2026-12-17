-- 0096: Hubungkan upah borongan kelompok mingguan ke Biaya operasional.
-- Setiap catatan mingguan tercatat sebagai satu biaya Gaji borongan pada tanggal akhir minggu.
-- Menyimpan ulang memperbarui nominalnya, menghapus catatan mingguan menghapus biayanya.

alter table public.biaya_operasional
  add column borongan_kelompok_mingguan_id uuid
    references public.borongan_kelompok_mingguan (id) on delete cascade;

create unique index biaya_operasional_mingguan_uidx
  on public.biaya_operasional (borongan_kelompok_mingguan_id);

create or replace function fun.keterangan_biaya_borongan_kelompok(
  p_nama text,
  p_mulai date,
  p_selesai date
)
returns text
language sql
stable
set search_path = public
as $$
  select 'Borongan kelompok ' || left(btrim(coalesce(p_nama, '')), 150)
    || ' ' || to_char(p_mulai, 'DD-MM-YYYY')
    || ' s/d ' || to_char(p_selesai, 'DD-MM-YYYY')
$$;

create or replace function fun.sinkron_biaya_borongan_kelompok_mingguan()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_nama text;
begin
  select nama into v_nama
    from public.borongan_kelompok
   where id = new.kelompok_id;
  if v_nama is null then
    raise exception 'Kelompok borongan tidak ditemukan untuk catatan mingguan ini.';
  end if;

  insert into public.biaya_operasional
    (pemilik, jenis, keterangan, tanggal, nilai, borongan_kelompok_mingguan_id)
  values
    (new.pemilik,
     'gaji_borongan',
     fun.keterangan_biaya_borongan_kelompok(v_nama, new.mulai, new.selesai),
     new.selesai,
     new.total_pendapatan,
     new.id)
  on conflict (borongan_kelompok_mingguan_id) do update
    set pemilik = excluded.pemilik,
        jenis = excluded.jenis,
        keterangan = excluded.keterangan,
        tanggal = excluded.tanggal,
        nilai = excluded.nilai;
  return new;
end;
$$;

revoke all on function fun.sinkron_biaya_borongan_kelompok_mingguan() from public, anon;
revoke all on function fun.keterangan_biaya_borongan_kelompok(text, date, date) from public, anon;

drop trigger if exists sinkron_biaya_borongan_kelompok_mingguan on public.borongan_kelompok_mingguan;
create trigger sinkron_biaya_borongan_kelompok_mingguan
  after insert or update on public.borongan_kelompok_mingguan
  for each row execute function fun.sinkron_biaya_borongan_kelompok_mingguan();

create or replace function fun.sinkron_nama_biaya_borongan_kelompok()
returns trigger
language plpgsql
security definer
set search_path = public, fun
as $$
begin
  if new.nama is distinct from old.nama then
    update public.biaya_operasional b
       set keterangan = fun.keterangan_biaya_borongan_kelompok(new.nama, m.mulai, m.selesai)
      from public.borongan_kelompok_mingguan m
     where m.id = b.borongan_kelompok_mingguan_id
       and m.kelompok_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function fun.sinkron_nama_biaya_borongan_kelompok() from public, anon;

drop trigger if exists sinkron_nama_biaya_borongan_kelompok on public.borongan_kelompok;
create trigger sinkron_nama_biaya_borongan_kelompok
  after update of nama on public.borongan_kelompok
  for each row execute function fun.sinkron_nama_biaya_borongan_kelompok();

-- Catat upah mingguan yang sudah tersimpan sebelum migrasi ini.
insert into public.biaya_operasional
  (pemilik, jenis, keterangan, tanggal, nilai, borongan_kelompok_mingguan_id)
select m.pemilik,
       'gaji_borongan',
       fun.keterangan_biaya_borongan_kelompok(k.nama, m.mulai, m.selesai),
       m.selesai,
       m.total_pendapatan,
       m.id
  from public.borongan_kelompok_mingguan m
  join public.borongan_kelompok k on k.id = m.kelompok_id
on conflict (borongan_kelompok_mingguan_id) do nothing;

notify pgrst, 'reload schema';
