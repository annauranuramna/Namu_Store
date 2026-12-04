-- Catatan packing manual berdiri sendiri dulu. Template dan pengiriman lama tetap dipakai
-- sampai form pengiriman beralih, supaya stok packing tidak terpotong dua kali.

create table public.pengeluaran_packing (
  id uuid primary key default gen_random_uuid(),
  pemilik uuid not null default auth.uid() references public.profil (id),
  packing_id uuid not null references public.packing (id) on delete restrict,
  packing_nama text not null,
  satuan text not null default '',
  tanggal date not null default current_date,
  jumlah numeric(14, 3) not null check (jumlah > 0),
  nilai numeric(14, 2) not null check (nilai >= 0),
  lapisan_rinci jsonb not null default '[]'::jsonb,
  catatan text not null default '',
  dibuat_pada timestamptz not null default now(),
  constraint pengeluaran_packing_nama_ada check (packing_nama <> '')
);

create index pengeluaran_packing_tanggal_idx on public.pengeluaran_packing (tanggal, packing_id);
create index pengeluaran_packing_pemilik_idx on public.pengeluaran_packing (pemilik);

grant select on public.pengeluaran_packing to authenticated;
revoke all on public.pengeluaran_packing from public, anon;

alter table public.pengeluaran_packing enable row level security;

create policy baca_pengeluaran_packing on public.pengeluaran_packing for select to authenticated
  using (fun.peran_saya() is not null and (pemilik = auth.uid() or fun.adalah_admin()));

create trigger jaga_pemilik before insert or update or delete on public.pengeluaran_packing
  for each row execute function fun.jaga_pemilik();

drop trigger if exists jaga_akun_aktif on public.pengeluaran_packing;
create trigger jaga_akun_aktif before insert or update or delete on public.pengeluaran_packing
  for each row execute function fun.jaga_akun_aktif();

create or replace function public.catat_pengeluaran_packing(
  p_packing_id uuid,
  p_jumlah numeric,
  p_tanggal date default current_date,
  p_catatan text default ''
)
returns public.pengeluaran_packing
language plpgsql
security definer
set search_path = public, fun
as $$
declare
  v_uid uuid := auth.uid();
  v_baris public.packing;
  v_jumlah numeric := round(coalesce(p_jumlah, 0), 3);
  v_rinci jsonb;
  v_nilai numeric;
  v_hasil public.pengeluaran_packing;
begin
  if v_uid is null then
    raise exception 'Mencatat pengeluaran packing butuh akun yang login.';
  end if;
  if v_jumlah <= 0 then
    raise exception 'Jumlah packing yang dipakai harus lebih dari nol.';
  end if;

  select * into v_baris
    from public.packing
   where id = p_packing_id
     and (pemilik = v_uid or fun.adalah_admin())
   for update;
  if not found then
    raise exception 'Bahan packing tidak ditemukan di daftar.';
  end if;

  v_rinci := fun.pakai_lapisan_packing(p_packing_id, v_jumlah);

  select round(coalesce(sum((x ->> 'jumlah')::numeric * (x ->> 'harga')::numeric), 0), 2)
    into v_nilai
    from jsonb_array_elements(v_rinci) x;

  insert into public.pengeluaran_packing
    (pemilik, packing_id, packing_nama, satuan, tanggal, jumlah, nilai, lapisan_rinci, catatan)
  values
    (v_uid, p_packing_id, v_baris.nama, v_baris.satuan,
     coalesce(p_tanggal, current_date), v_jumlah, v_nilai, v_rinci,
     trim(coalesce(p_catatan, '')))
  returning * into v_hasil;

  perform fun.sinkron_packing(p_packing_id);
  return v_hasil;
end;
$$;

revoke all on function public.catat_pengeluaran_packing(uuid, numeric, date, text) from public, anon;
grant execute on function public.catat_pengeluaran_packing(uuid, numeric, date, text) to authenticated;

notify pgrst, 'reload schema';
