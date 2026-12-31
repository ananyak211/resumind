-- Module 1: parsing now happens in a background Inngest job (resume/uploaded -> parse-resume),
-- so the client needs a way to learn the outcome asynchronously - including every error state
-- in PRD section 4 (wrong type, too large, password-protected, empty, image-only). Additive
-- only: no existing column, constraint or RLS policy changes.

alter table public.resumes
  add column parse_status text not null default 'pending' check (parse_status in ('pending', 'ready', 'failed')),
  add column parse_error jsonb;
