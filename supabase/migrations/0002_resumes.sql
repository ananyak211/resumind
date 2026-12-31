-- resumes (PRD 16.3). current_master_version_id's foreign key is added in
-- 0003_resume_versions.sql once that table exists - resumes and resume_versions reference each
-- other, so one side has to be added after the fact to break the circular dependency.

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  source_format text not null check (source_format in ('docx', 'pdf')),
  mode text not null default 'native' check (mode in ('native', 'template')),
  original_path text,
  current_master_version_id uuid,
  created_at timestamptz not null default now()
);

create index resumes_user_id_idx on public.resumes (user_id);

alter table public.resumes enable row level security;

create policy "resumes_select_own" on public.resumes for select
  using (auth.uid() = user_id);

create policy "resumes_insert_own" on public.resumes for insert
  with check (auth.uid() = user_id);

create policy "resumes_update_own" on public.resumes for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "resumes_delete_own" on public.resumes for delete
  using (auth.uid() = user_id);
