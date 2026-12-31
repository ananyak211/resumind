-- usage_events (PRD 16.3, 17.4). An append-only log of every model call (prompt version,
-- tokens, cost, latency) - select and insert only, same reasoning as application_events.

create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  tokens_in integer,
  tokens_out integer,
  cost_inr numeric,
  prompt_version text,
  latency_ms integer,
  at timestamptz not null default now()
);

create index usage_events_user_id_idx on public.usage_events (user_id);
create index usage_events_action_idx on public.usage_events (action);

alter table public.usage_events enable row level security;

create policy "usage_events_select_own" on public.usage_events for select
  using (auth.uid() = user_id);

create policy "usage_events_insert_own" on public.usage_events for insert
  with check (auth.uid() = user_id);
