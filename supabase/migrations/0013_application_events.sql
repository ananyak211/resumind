-- application_events (PRD 16.3, M9-2/M9-4 "timeline of status changes"). Owned via
-- application_id. An append-only audit log: select and insert only, no update or delete -
-- the timeline must not be editable after the fact.

create table public.application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  from_status text,
  to_status text not null,
  at timestamptz not null default now()
);

create index application_events_application_id_idx on public.application_events (application_id);

alter table public.application_events enable row level security;

create policy "application_events_select_own" on public.application_events for select
  using (exists (
    select 1 from public.applications a where a.id = application_events.application_id and a.user_id = auth.uid()
  ));

create policy "application_events_insert_own" on public.application_events for insert
  with check (exists (
    select 1 from public.applications a where a.id = application_events.application_id and a.user_id = auth.uid()
  ));
