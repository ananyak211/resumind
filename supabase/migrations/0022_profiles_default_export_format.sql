-- Settings (PRD 3.5) lists "default export format" as a real setting, but profiles (PRD
-- 16.3) has no column for it - the same pragmatic addition as 0019/0021.

alter table public.profiles
  add column default_export_format text not null default 'docx' check (default_export_format in ('docx', 'pdf'));
