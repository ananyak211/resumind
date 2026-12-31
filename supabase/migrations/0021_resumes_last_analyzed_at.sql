-- Module 3 (M3-6/M3-7) needs to tell "never analysed yet" (the empty state, PRD 6 "States")
-- apart from "analysed with zero issues found" - an empty `analysis_issues` set means either.
-- Not a PRD 16.3 column; the same pragmatic addition as 0019_resumes_parse_status.sql.

alter table public.resumes add column last_analyzed_at timestamptz;
