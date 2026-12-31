-- jobs (PRD 16.3). Backfills resume_versions.job_id's foreign key now that jobs exists.

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text,
  company text,
  location text,
  seniority text,
  raw_text text not null,
  parsed jsonb,
  url text,
  source text not null default 'manual' check (source in ('manual', 'recommended')),
  external_id text,
  created_at timestamptz not null default now()
);

create index jobs_user_id_idx on public.jobs (user_id);
create index jobs_user_id_company_idx on public.jobs (user_id, company);

alter table public.resume_versions
  add constraint resume_versions_job_id_fkey
  foreign key (job_id) references public.jobs (id) on delete set null;

alter table public.jobs enable row level security;

create policy "jobs_select_own" on public.jobs for select
  using (auth.uid() = user_id);

create policy "jobs_insert_own" on public.jobs for insert
  with check (auth.uid() = user_id);

create policy "jobs_update_own" on public.jobs for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "jobs_delete_own" on public.jobs for delete
  using (auth.uid() = user_id);
