-- resume_versions (PRD 16.3). job_id and session_id get their foreign keys added later
-- (0005_jobs.sql, 0007_tailor_sessions.sql) once those tables exist.

create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes (id) on delete cascade,
  kind text not null check (kind in ('master', 'tailored')),
  parent_version_id uuid references public.resume_versions (id) on delete set null,
  job_id uuid,
  session_id uuid,
  label text,
  content jsonb not null,
  docx_path text,
  pdf_path text,
  coverage_before numeric,
  coverage_after numeric,
  created_at timestamptz not null default now()
);

create index resume_versions_resume_id_idx on public.resume_versions (resume_id);
create index resume_versions_parent_version_id_idx on public.resume_versions (parent_version_id);
create index resume_versions_job_id_idx on public.resume_versions (job_id);
create index resume_versions_session_id_idx on public.resume_versions (session_id);

-- Now that resume_versions exists, resumes.current_master_version_id can point to it.
alter table public.resumes
  add constraint resumes_current_master_version_id_fkey
  foreign key (current_master_version_id) references public.resume_versions (id) on delete set null;

alter table public.resume_versions enable row level security;

-- CLAUDE.md rule 2 / PRD M7-1: a tailored version is immutable once saved, and the master
-- itself is replaced by inserting a new version, never by editing an old one. Granting only
-- select and insert - never update or delete - makes that true at the database layer, not just
-- in application code.
create policy "resume_versions_select_own" on public.resume_versions for select
  using (exists (
    select 1 from public.resumes r where r.id = resume_versions.resume_id and r.user_id = auth.uid()
  ));

create policy "resume_versions_insert_own" on public.resume_versions for insert
  with check (exists (
    select 1 from public.resumes r where r.id = resume_versions.resume_id and r.user_id = auth.uid()
  ));
