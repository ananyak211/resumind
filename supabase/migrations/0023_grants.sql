-- A real Supabase project normally sets up default privileges for anon/authenticated/
-- service_role automatically when tables are created through Supabase's own tooling
-- (dashboard, `supabase db push`). Creating these tables via a direct `psql` connection
-- skipped that provisioning step, leaving every table's RLS policies with nothing to gate -
-- Postgres requires the table-level GRANT *and* an RLS policy to both allow an operation;
-- RLS alone (what every other migration here relies on) never substitutes for the GRANT.
--
-- This only grants the privileges the RLS policies in 0001-0022 already assume exist; it
-- doesn't loosen anything - a table with no update/delete policy (e.g. application_events,
-- resume_versions beyond its label-only trigger) is still fully blocked for that operation,
-- regardless of this GRANT, because RLS and GRANT are both independently required.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- So a future table created directly via psql (bypassing Supabase's own provisioning, same
-- as this whole migration set) doesn't silently repeat this gap.
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated, service_role;
