-- Hanya untuk uji lokal lewat scripts/uji-lokal.mjs. Tidak dipakai di Supabase.
-- Meniru bagian Supabase yang fondo butuhkan: role, schema auth, auth.uid().

create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon;

create table public.__uji_anon_acl_probe (id integer);
do $$
begin
  if not has_table_privilege('anon', 'public.__uji_anon_acl_probe', 'SELECT') then
    raise exception 'Default grant anon pada harness lokal tidak aktif.';
  end if;
end $$;
drop table public.__uji_anon_acl_probe;

create schema if not exists extensions;
create schema if not exists auth authorization postgres;

-- Bentuknya sengaja tanpa instance_id: skrip uji harus tahan versi auth.users yang berbeda.
create table auth.users (
  id uuid primary key,
  aud varchar(255) not null,
  role varchar(255) not null,
  email varchar(255),
  encrypted_password varchar(255) not null,
  email_confirmed_at timestamptz,
  confirmation_token varchar(255),
  recovery_token varchar(255),
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz
);

grant usage on schema auth to anon, authenticated;

create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
$$;

-- pgcrypto tidak ikut terkompilasi di Postgres lokal, padahal kolom password memakainya.
create function crypt(text, text) returns text language sql immutable as $$
  select 'uji$' || md5(coalesce($1, '') || coalesce($2, ''))
$$;

create function gen_salt(text) returns text language sql volatile as $$
  select '$2b$10$uji'
$$;
