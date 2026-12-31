-- interviews (PRD 16.3, M9-7). Owned via application_id.

create table public.interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  round text,
  scheduled_at timestamptz,
  interviewer text,
  created_at timestamptz not null default now()
);

create index interviews_application_id_idx on public.interviews (application_id);

alter table public.interviews enable row level security;

create policy "interviews_select_own" on public.interviews for select
  using (exists (select 1 from public.applications a where a.id = interviews.application_id and a.user_id = auth.uid()));

create policy "interviews_insert_own" on public.interviews for insert
  with check (exists (select 1 from public.applications a where a.id = interviews.application_id and a.user_id = auth.uid()));

create policy "interviews_update_own" on public.interviews for update
  using (exists (select 1 from public.applications a where a.id = interviews.application_id and a.user_id = auth.uid()))
  with check (exists (select 1 from public.applications a where a.id = interviews.application_id and a.user_id = auth.uid()));

create policy "interviews_delete_own" on public.interviews for delete
  using (exists (select 1 from public.applications a where a.id = interviews.application_id and a.user_id = auth.uid()));
