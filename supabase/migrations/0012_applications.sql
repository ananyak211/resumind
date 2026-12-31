-- applications (PRD 16.3, Module 9). user_id direct owner.

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  version_id uuid references public.resume_versions (id) on delete set null,
  cover_letter_id uuid references public.cover_letters (id) on delete set null,
  status text not null default 'saved'
    check (status in ('saved', 'applied', 'screening', 'interviewing', 'offer', 'rejected', 'withdrawn')),
  applied_on date,
  source text,
  contacts jsonb,
  notes text,
  created_at timestamptz not null default now()
);

create index applications_user_id_idx on public.applications (user_id);
create index applications_job_id_idx on public.applications (job_id);
create index applications_version_id_idx on public.applications (version_id);
create index applications_user_id_status_idx on public.applications (user_id, status);

alter table public.applications enable row level security;

create policy "applications_select_own" on public.applications for select
  using (auth.uid() = user_id);

create policy "applications_insert_own" on public.applications for insert
  with check (auth.uid() = user_id);

create policy "applications_update_own" on public.applications for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "applications_delete_own" on public.applications for delete
  using (auth.uid() = user_id);
