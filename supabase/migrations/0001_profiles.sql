-- Milestone 0: the profiles table (PRD 16.3) and the trigger that creates one on sign-up.
-- Every later migration follows this same pattern: create the table, enable RLS immediately,
-- then add the owner-only policies - never leave a table with RLS off, even briefly.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  target_roles text[] not null default '{}',
  locations text[] not null default '{}',
  experience_level text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- No insert/delete policy for the user: a profile is created only by the trigger below, and
-- account deletion (PF-3) cascades from auth.users, not a direct delete here.

-- Creates a profile row the moment a new auth user exists, so the dashboard (and every table
-- below that references profiles.id) always has somewhere to point on first login.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
