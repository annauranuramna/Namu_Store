-- Supabase default ACL can re-grant anon on every public table or view created later.
revoke all on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
