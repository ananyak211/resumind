-- facts: the fact ledger (PRD 16.3, M1-6). One row per atomic claim, linked to the bullet it
-- came from by bullet_id (a stable anchor id within the resume's content JSON, PRD 16.4) rather
-- than a specific version - the ledger describes the current master, and is refreshed wholesale
-- whenever the master is re-saved (M2-3).

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes (id) on delete cascade,
  bullet_id text not null,
  type text not null,
  value text,
  unit text,
  verb_tier smallint check (verb_tier between 1 and 5),
  source text not null check (source in ('parsed', 'user_confirmed')),
  created_at timestamptz not null default now()
);

create index facts_resume_id_idx on public.facts (resume_id);
create index facts_resume_id_bullet_id_idx on public.facts (resume_id, bullet_id);

alter table public.facts enable row level security;

create policy "facts_select_own" on public.facts for select
  using (exists (select 1 from public.resumes r where r.id = facts.resume_id and r.user_id = auth.uid()));

create policy "facts_insert_own" on public.facts for insert
  with check (exists (select 1 from public.resumes r where r.id = facts.resume_id and r.user_id = auth.uid()));

create policy "facts_update_own" on public.facts for update
  using (exists (select 1 from public.resumes r where r.id = facts.resume_id and r.user_id = auth.uid()))
  with check (exists (select 1 from public.resumes r where r.id = facts.resume_id and r.user_id = auth.uid()));

create policy "facts_delete_own" on public.facts for delete
  using (exists (select 1 from public.resumes r where r.id = facts.resume_id and r.user_id = auth.uid()));
