-- suggestions (PRD 16.3). Owned transitively through tailor_sessions.user_id.

create table public.suggestions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.tailor_sessions (id) on delete cascade,
  bullet_id text not null,
  requirement_ids text[] not null default '{}',
  original_text text not null,
  proposed_text text,
  user_text text,
  cited_fact_ids text[] not null default '{}',
  reason text,
  validation jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'edited', 'rejected')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index suggestions_session_id_idx on public.suggestions (session_id);
create index suggestions_session_id_bullet_id_idx on public.suggestions (session_id, bullet_id);

alter table public.suggestions enable row level security;

-- No delete policy: a rejected suggestion is a status, not a deletion (M7-4 lists accepted
-- suggestions with reasons, which only works if the record of what was proposed stays around).
create policy "suggestions_select_own" on public.suggestions for select
  using (exists (
    select 1 from public.tailor_sessions s where s.id = suggestions.session_id and s.user_id = auth.uid()
  ));

create policy "suggestions_insert_own" on public.suggestions for insert
  with check (exists (
    select 1 from public.tailor_sessions s where s.id = suggestions.session_id and s.user_id = auth.uid()
  ));

create policy "suggestions_update_own" on public.suggestions for update
  using (exists (
    select 1 from public.tailor_sessions s where s.id = suggestions.session_id and s.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tailor_sessions s where s.id = suggestions.session_id and s.user_id = auth.uid()
  ));
