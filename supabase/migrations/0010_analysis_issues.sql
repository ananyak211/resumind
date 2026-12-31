-- analysis_issues (PRD 16.3, Module 3). Owned via resume_id.

create table public.analysis_issues (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes (id) on delete cascade,
  version_id uuid references public.resume_versions (id) on delete set null,
  severity text not null check (severity in ('critical', 'important', 'minor')),
  points smallint not null,
  title text not null,
  found text,
  how_to_fix text,
  bullet_id text,
  status text not null default 'active' check (status in ('active', 'fixed', 'dismissed')),
  created_at timestamptz not null default now()
);

create index analysis_issues_resume_id_idx on public.analysis_issues (resume_id);
create index analysis_issues_version_id_idx on public.analysis_issues (version_id);
create index analysis_issues_resume_id_status_idx on public.analysis_issues (resume_id, status);

alter table public.analysis_issues enable row level security;

-- No delete: M3-6's Active/Fixed/Dismissed are tabs over `status`, not a deletion.
create policy "analysis_issues_select_own" on public.analysis_issues for select
  using (exists (select 1 from public.resumes r where r.id = analysis_issues.resume_id and r.user_id = auth.uid()));

create policy "analysis_issues_insert_own" on public.analysis_issues for insert
  with check (exists (select 1 from public.resumes r where r.id = analysis_issues.resume_id and r.user_id = auth.uid()));

create policy "analysis_issues_update_own" on public.analysis_issues for update
  using (exists (select 1 from public.resumes r where r.id = analysis_issues.resume_id and r.user_id = auth.uid()))
  with check (exists (select 1 from public.resumes r where r.id = analysis_issues.resume_id and r.user_id = auth.uid()));
