-- 0043_penggunaan_bahan.sql
-- Poin 5: satu jenis barang cukup satu entri walau fungsinya di beberapa tempat.
-- Sebelumnya centang "Dipakai di" (P1/P2/P3/Template Packing) hanya ada di mode demo,
-- karena kolomnya tidak ada di tabel bahan. Akibatnya di aplikasi asli bahan muncul
-- di semua tingkat dan bahan yang dipakai sebagai packing tetap perlu entri terpisah.
-- Migrasi ini menyamakan skema dengan demo: empat kolom boolean, default true kecuali
-- Template Packing (default false, sesuai perilaku demo saat barang baru didaftarkan).

alter table public.bahan
  add column if not exists pakai_p1 boolean not null default true,
  add column if not exists pakai_p2 boolean not null default true,
  add column if not exists pakai_p3 boolean not null default true,
  add column if not exists pakai_template_kemasan boolean not null default false;

-- Baris lama yang sudah ada tetap tampil di semua tingkat produksi (tidak ada yang hilang),
-- persis seperti perilaku sebelum migrasi. Template Packing hanya aktif jika operator
-- mencengangnya sendiri, supaya bahan biasa tidak tiba-tiba muncul di Format Paket.

notify pgrst, 'reload schema';
