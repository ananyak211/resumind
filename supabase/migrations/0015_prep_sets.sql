-- prep_sets (PRD 16.3, Module 10). Owned two hops away: prep_sets -> interviews ->
-- applications.user_id. No delete policy - a generated prep set is regenerated (update), not
-- removed.

create table public.prep_sets (
  id uuid primary key default gen_random_uuid(),
  interview_id uuid not null references public.interviews (id) on delete cascade,
  questions jsonb,
  created_at timestamptz not null default now()
);

create index prep_sets_interview_id_idx on public.prep_sets (interview_id);

alter table public.prep_sets enable row level security;

create policy "prep_sets_select_own" on public.prep_sets for select
  using (exists (
    select 1 from public.interviews i
    join public.applications a on a.id = i.application_id
    where i.id = prep_sets.interview_id and a.user_id = auth.uid()
  ));

create policy "prep_sets_insert_own" on public.prep_sets for insert
  with check (exists (
    select 1 from public.interviews i
    join public.applications a on a.id = i.application_id
    where i.id = prep_sets.interview_id and a.user_id = auth.uid()
  ));

create policy "prep_sets_update_own" on public.prep_sets for update
  using (exists (
    select 1 from public.interviews i
    join public.applications a on a.id = i.application_id
    where i.id = prep_sets.interview_id and a.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.interviews i
    join public.applications a on a.id = i.application_id
    where i.id = prep_sets.interview_id and a.user_id = auth.uid()
  ));
