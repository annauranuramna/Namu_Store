-- 0028_kali_pakai_bahan_kemasan.sql
-- Bahan per kemasan boleh dipakai berkali-kali dalam satu produk.
--
-- Contoh: lem satu kaleng cukup untuk 12 produk, tapi ada produk yang memakai lem dua
-- lapis, jadi satu produk butuh 2/12 kaleng. Sebelumnya angka di template_bahan hanya
-- dibaca untuk bahan yang dihitung per buah; untuk kemasan angkanya diabaikan. Sekarang
-- angka itu dibaca sebagai "kali pakai" (kosong atau 0 berarti sekali), jadi tidak perlu
-- kolom baru dan data lama tetap sah.

create or replace function fun.perlu_bahan(
  p_cara text,
  p_per_kemasan numeric,
  p_pemakaian numeric,
  p_jumlah int,
  p_nama text
) returns numeric
language plpgsql
stable
set search_path = public, fun
as $$
begin
  if p_cara = 'kemasan' then
    if p_per_kemasan is null or p_per_kemasan <= 0 then
      raise exception 'Bahan "%": tulis dulu 1 kemasan untuk berapa produk di Daftar Bahan.', p_nama;
    end if;
    return round(p_jumlah * coalesce(nullif(p_pemakaian, 0), 1) / p_per_kemasan, 3);
  end if;
  if p_pemakaian is null or p_pemakaian <= 0 then
    raise exception 'Bahan "%": tulis dulu kebutuhannya untuk 1 produk.', p_nama;
  end if;
  return trim_scale(p_pemakaian * p_jumlah);
end;
$$;
