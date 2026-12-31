-- Module 8 (PRD 16.3's `jobs` table has no columns for any of this - posted date, a computed
-- fit report, or "Not interested" - additive, same pragmatic pattern as 0019/0021/0022.

alter table public.jobs
  add column posted_at timestamptz,
  add column dismissed boolean not null default false, -- M8-4 "Not interested"
  -- M8-2/M8-3: { fit_score: number, top_met: string[], top_missing: string|null }, computed
  -- by the daily refresh job using the same matcher as Module 4 - never text similarity
  -- alone. Null until the first refresh has run for this job.
  add column fit_report jsonb;

create index jobs_user_id_source_dismissed_idx on public.jobs (user_id, source, dismissed);
