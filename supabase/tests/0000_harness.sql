-- Stands in for the parts of a real Supabase project these migrations depend on but don't
-- create themselves: the `auth` schema (auth.users, auth.uid()) and the `storage` schema
-- (storage.buckets, storage.objects, storage.foldername). A real project already has these;
-- this file exists only so the migrations can be exercised against a plain local Postgres for
-- testing (see supabase/tests/README.md).

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);

-- Mirrors Supabase's real auth.uid(): reads the "sub" claim off the JWT that PostgREST sets as
-- a session variable per request. Tests below simulate a request by setting this directly.
create or replace function auth.uid() returns uuid
language sql stable
as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid;
$$;

create schema if not exists storage;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid
);

-- A real Supabase project already has RLS enabled on storage.objects as part of its managed
-- storage setup - 0018_storage_buckets.sql only adds policies, so the harness enables it here
-- to stand in for that.
alter table storage.objects enable row level security;

-- Mirrors Supabase's real storage.foldername(): every path segment except the final filename.
create or replace function storage.foldername(name text) returns text[]
language sql immutable
as $$
  select (string_to_array(name, '/'))[1 : greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)];
$$;

-- The role PostgREST runs as for an authenticated request. Policies are only meaningful against
-- a non-superuser role - the table owner bypasses row level security entirely, migration or
-- not, so testing as `postgres` would silently prove nothing.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated;
  end if;
end
$$;

grant usage on schema public, auth, storage to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- Convenience for the test files: `select test.as_user('<uuid>')` simulates every later query
-- in the same session running as that user would, through PostgREST.
create schema if not exists test;

create or replace function test.as_user(user_id uuid) returns void
language plpgsql
as $$
begin
  execute format('set local request.jwt.claims = %L', json_build_object('sub', user_id)::text);
  set local role authenticated;
end;
$$;

create or replace function test.as_postgres() returns void
language plpgsql
as $$
begin
  reset request.jwt.claims;
  reset role;
end;
$$;

grant usage on schema test to authenticated;
grant execute on all functions in schema test to authenticated;
