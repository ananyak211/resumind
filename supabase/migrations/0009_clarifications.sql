-- clarifications (PRD 16.3). Owned transitively through tailor_sessions.user_id.
-- created_fact_id's reference to facts is added after facts exists (0004), so it's inline here.

create table public.clarifications (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.tailor_sessions (id) on delete cascade,
  requirement_id text not null,
  question text not null,
  answer jsonb,
  status text not null default 'pending',
  created_fact_id uuid references public.facts (id) on delete set null,
  created_at timestamptz not null default now()
);

create index clarifications_session_id_idx on public.clarifications (session_id);

alter table public.clarifications enable row level security;

create policy "clarifications_select_own" on public.clarifications for select
  using (exists (
    select 1 from public.tailor_sessions s where s.id = clarifications.session_id and s.user_id = auth.uid()
  ));

create policy "clarifications_insert_own" on public.clarifications for insert
  with check (exists (
    select 1 from public.tailor_sessions s where s.id = clarifications.session_id and s.user_id = auth.uid()
  ));

create policy "clarifications_update_own" on public.clarifications for update
  using (exists (
    select 1 from public.tailor_sessions s where s.id = clarifications.session_id and s.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tailor_sessions s where s.id = clarifications.session_id and s.user_id = auth.uid()
  ));
