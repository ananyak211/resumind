-- tailor_sessions (PRD 16.3). Backfills resume_versions.session_id's foreign key.

create table public.tailor_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  base_version_id uuid not null references public.resume_versions (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  output_version_id uuid references public.resume_versions (id) on delete set null,
  status text not null default 'pending',
  match_report jsonb,
  created_at timestamptz not null default now()
);

create index tailor_sessions_user_id_idx on public.tailor_sessions (user_id);
create index tailor_sessions_job_id_idx on public.tailor_sessions (job_id);
create index tailor_sessions_base_version_id_idx on public.tailor_sessions (base_version_id);
create index tailor_sessions_output_version_id_idx on public.tailor_sessions (output_version_id);

alter table public.resume_versions
  add constraint resume_versions_session_id_fkey
  foreign key (session_id) references public.tailor_sessions (id) on delete set null;

alter table public.tailor_sessions enable row level security;

create policy "tailor_sessions_select_own" on public.tailor_sessions for select
  using (auth.uid() = user_id);

create policy "tailor_sessions_insert_own" on public.tailor_sessions for insert
  with check (auth.uid() = user_id);

create policy "tailor_sessions_update_own" on public.tailor_sessions for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "tailor_sessions_delete_own" on public.tailor_sessions for delete
  using (auth.uid() = user_id);
