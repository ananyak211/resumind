-- job_requirements (PRD 16.3, 16.1). Enables pgvector and adds the embedding column used for
-- the "embeddings" step of matching (PRD 17.1 step 4, M4-7).
--
-- The extension is installed into the default `public` schema rather than a dedicated
-- `extensions` schema, for simplicity - Supabase's own docs note the tradeoff (a dedicated
-- schema keeps `public` tidier) but it requires adding that schema to every role's search_path.
-- Moving it later is a routine follow-up migration if that tidiness turns out to matter.
create extension if not exists vector;

create table public.job_requirements (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  text text not null,
  kind text,
  importance text not null check (importance in ('must', 'nice')),
  keywords text[] not null default '{}',
  embedding vector(1536),
  created_at timestamptz not null default now()
);

create index job_requirements_job_id_idx on public.job_requirements (job_id);

-- Approximate nearest-neighbour index for the embedding similarity search in matching (PRD
-- 17.1). HNSW over IVFFlat: no training step, and it still builds (if slowly filled in) on an
-- empty table - IVFFlat needs a representative sample of rows present before it's built well.
create index job_requirements_embedding_hnsw_idx on public.job_requirements
  using hnsw (embedding vector_cosine_ops);

alter table public.job_requirements enable row level security;

create policy "job_requirements_select_own" on public.job_requirements for select
  using (exists (select 1 from public.jobs j where j.id = job_requirements.job_id and j.user_id = auth.uid()));

create policy "job_requirements_insert_own" on public.job_requirements for insert
  with check (exists (select 1 from public.jobs j where j.id = job_requirements.job_id and j.user_id = auth.uid()));

create policy "job_requirements_update_own" on public.job_requirements for update
  using (exists (select 1 from public.jobs j where j.id = job_requirements.job_id and j.user_id = auth.uid()))
  with check (exists (select 1 from public.jobs j where j.id = job_requirements.job_id and j.user_id = auth.uid()));

create policy "job_requirements_delete_own" on public.job_requirements for delete
  using (exists (select 1 from public.jobs j where j.id = job_requirements.job_id and j.user_id = auth.uid()));
