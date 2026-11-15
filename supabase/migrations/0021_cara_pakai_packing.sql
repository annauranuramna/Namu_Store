-- 0021_cara_pakai_packing.sql
-- Cara pakai untuk bahan packing.
--
-- Dus dan label dihitung per paket: satu paket pakai satu dus, angkanya ditulis di Format Paket.
-- Lakban dan bubble dihitung per kemasan: satu roll cukup untuk beberapa paket, jadi yang
-- ditanyakan di Input Bahan Packing adalah "1 roll untuk berapa paket" (paket_per_kemasan).
-- Format Paket lalu mengisi sendiri jumlah per paket dengan 1 ÷ paket_per_kemasan.
--
-- Arti kolom template_packing_bagian.jumlah tidak berubah: tetap pemakaian untuk SATU paket
-- dalam satuan beli. Jadi tidak ada angka lama yang perlu dihitung ulang; baris lama cukup
-- dianggap 'paket' (satu paket pakai sejumlah itu).

alter table public.packing
  add column if not exists cara_hitung text not null default 'paket',
  add column if not exists paket_per_kemasan numeric(14, 3) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'packing_cara_hitung_pilihan'
  ) then
    alter table public.packing
      add constraint packing_cara_hitung_pilihan check (cara_hitung in ('paket', 'kemasan'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'packing_paket_per_kemasan_ada'
  ) then
    alter table public.packing
      add constraint packing_paket_per_kemasan_ada check (paket_per_kemasan >= 0);
  end if;
end;
$$;

comment on column public.packing.cara_hitung is
  'paket = dihitung per paket (dus, label); kemasan = 1 satuan cukup untuk beberapa paket (lakban, bubble).';
comment on column public.packing.paket_per_kemasan is
  'Berapa paket yang bisa dilayani 1 satuan beli, mis. 1 roll lakban untuk 4 paket. 0 kalau cara_hitung = paket.';
