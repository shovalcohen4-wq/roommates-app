-- ============================================================
-- 000 — משתמשים והרשאות בסיס (מחליף את Supabase Auth)
-- auth.uid() קורא את מזהה המשתמש שהשרת קובע בכל בקשה:
--   set local role authenticated; select set_config('app.user_id', <uuid>, true)
-- כך כל מדיניות ה-RLS שנכתבה עם auth.uid() עובדת כמו שהיא.
-- ============================================================

create extension if not exists pgcrypto;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

create schema if not exists auth;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid;
$$;

grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
revoke all on auth.users from public, authenticated;
