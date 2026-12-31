# RLS isolation tests

`rls.test.sql` proves that one user cannot read, update, delete, or forge ownership of another
user's rows, for every table in PRD 16.3 plus the storage buckets in `0018_storage_buckets.sql`.
It also proves `resume_versions` is truly immutable (no update/delete, even for the owner).

These run as plain SQL against Postgres - they don't depend on the Supabase CLI or Docker, so
they work wherever a Postgres server with the `vector` extension is available. `0000_harness.sql`
stands in for the pieces of a real Supabase project these migrations assume already exist
(`auth.users`, `auth.uid()`, `storage.buckets`, `storage.objects`, `storage.foldername()`, and
RLS already enabled on `storage.objects`) - a real project already has all of that, so only
`supabase/migrations/*.sql` needs to run there, never this harness.

## Run locally (no Supabase CLI / Docker needed)

Any local Postgres with the `vector` extension works - for example
[Postgres.app](https://postgresapp.com) on macOS, which bundles pgvector:

```bash
export PATH="/Applications/Postgres.app/Contents/Versions/latest/bin:$PATH"

createdb -h /tmp -p 5432 resumind_test
psql -h /tmp -p 5432 -d resumind_test -v ON_ERROR_STOP=1 -f supabase/tests/0000_harness.sql
for f in supabase/migrations/*.sql; do
  psql -h /tmp -p 5432 -d resumind_test -v ON_ERROR_STOP=1 -f "$f"
done
psql -h /tmp -p 5432 -d resumind_test -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
```

A clean run ends with `ALL RLS ISOLATION CHECKS PASSED`. Any real isolation failure raises and
aborts the script immediately (`ON_ERROR_STOP`), naming exactly which table and which check
failed.

## Run against the Supabase CLI, once it's available

Once Docker and the Supabase CLI are set up for this project, the idiomatic path is
`supabase test db`, which runs every `supabase/tests/*.sql` file against a local Supabase stack
(migrations included) automatically - `0000_harness.sql` becomes unnecessary there, since a real
Supabase stack already provides everything it stands in for. Delete or skip it in that setup
rather than running it alongside the real `auth`/`storage` schemas.
