-- cover_letters (PRD 16.3, Module 6). user_id direct owner.

create table public.cover_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  version_id uuid references public.resume_versions (id) on delete set null,
  tone text,
  length text,
  content text,
  docx_path text,
  pdf_path text,
  created_at timestamptz not null default now()
);

create index cover_letters_user_id_idx on public.cover_letters (user_id);
create index cover_letters_job_id_idx on public.cover_letters (job_id);
create index cover_letters_version_id_idx on public.cover_letters (version_id);

alter table public.cover_letters enable row level security;

create policy "cover_letters_select_own" on public.cover_letters for select
  using (auth.uid() = user_id);

create policy "cover_letters_insert_own" on public.cover_letters for insert
  with check (auth.uid() = user_id);

create policy "cover_letters_update_own" on public.cover_letters for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "cover_letters_delete_own" on public.cover_letters for delete
  using (auth.uid() = user_id);
