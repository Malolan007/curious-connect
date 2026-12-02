-- Local stand-in for the Supabase objects our migrations rely on. NOT part of production.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon')          then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role')  then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create schema if not exists extensions;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);
-- Same lookup order as Supabase: PostgREST sets request.jwt.claims (JSON); the per-claim setting is the legacy form.
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant usage on schema public, auth, extensions to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select on auth.users to authenticated;

-- Minimal stand-in for Supabase Realtime: a messages table, topic() and send(). Real delivery is NOT tested locally.
create schema if not exists realtime;
create table if not exists realtime.messages (
  id bigint generated always as identity primary key,
  topic text, extension text not null default 'broadcast', payload jsonb, event text, private boolean,
  inserted_at timestamptz not null default now());
alter table realtime.messages enable row level security;
create or replace function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
language sql as $$ insert into realtime.messages (topic, payload, event, private) values (topic, payload, event, private) $$;
grant usage on schema realtime to anon, authenticated;
grant select on realtime.messages to authenticated;
grant execute on function realtime.topic() to anon, authenticated;
