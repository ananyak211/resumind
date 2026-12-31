-- chat_messages (PRD 16.3, Module 5). user_id direct owner. context_type/context_id point at
-- whatever the message was about (a resume, a tailor session, ...) - deliberately not a foreign
-- key, since it can reference more than one table depending on context_type.
-- Delete is allowed (not just select/insert) because M5-6 requires "Clear chat".

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  context_type text not null,
  context_id uuid,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index chat_messages_user_id_idx on public.chat_messages (user_id);
create index chat_messages_context_idx on public.chat_messages (context_type, context_id);

alter table public.chat_messages enable row level security;

create policy "chat_messages_select_own" on public.chat_messages for select
  using (auth.uid() = user_id);

create policy "chat_messages_insert_own" on public.chat_messages for insert
  with check (auth.uid() = user_id);

create policy "chat_messages_delete_own" on public.chat_messages for delete
  using (auth.uid() = user_id);
