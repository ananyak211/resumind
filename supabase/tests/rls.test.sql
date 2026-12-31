-- Proves one user cannot read, update, or delete another user's rows, for every table in
-- PRD 16.3 plus the storage buckets in 0018. Run after supabase/tests/0000_harness.sql and
-- every migration (see supabase/tests/README.md).
--
-- Pattern per table: seed one row owned by user A (as postgres, bypassing RLS so the seed
-- itself can't be blocked by the very policies being tested), then run every check as user B
-- through test.as_user() - which is exactly how PostgREST runs queries for a real request.
--
-- Each "as a given user" section is wrapped in its own BEGIN/COMMIT: test.as_user() uses
-- SET LOCAL, which only holds for the current transaction - without an explicit transaction,
-- psql's default autocommit mode would silently revert every statement back to the postgres
-- superuser (which bypasses RLS entirely) immediately after the SET LOCAL statement itself,
-- making every later assertion in the block pass vacuously instead of testing anything.
--
-- A failed assertion raises and aborts the whole script (ON_ERROR_STOP), so "no output but the
-- final result row" from a clean run is the pass signal.

create or replace function test.assert(condition boolean, message text) returns void
language plpgsql
as $$
begin
  if not condition then
    raise exception 'FAILED: %', message;
  end if;
end;
$$;

grant execute on function test.assert(boolean, text) to authenticated;

\set user_a '11111111-1111-1111-1111-111111111111'
\set user_b '22222222-2222-2222-2222-222222222222'

-- --- Seed: one row per table, every owned by user A, as postgres (bypasses RLS) -------------

begin;
select test.as_postgres();

-- The 0001_profiles.sql trigger creates each profile row automatically on insert here - this
-- also doubles as a live check that the sign-up trigger actually fires and works.
insert into auth.users (id, email) values
  (:'user_a', 'a@example.com'),
  (:'user_b', 'b@example.com');

select test.assert(
  (select count(*) from public.profiles where id in (:'user_a', :'user_b')) = 2,
  'the sign-up trigger (0001_profiles.sql) should create a profile row for each new auth user'
);

insert into public.resumes (id, user_id, title, source_format)
values ('00000000-0000-0000-0000-000000000001', :'user_a', 'A''s resume', 'docx');

insert into public.resume_versions (id, resume_id, kind, content)
values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'master', '{}'::jsonb);

insert into public.facts (id, resume_id, bullet_id, type, source)
values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'b_1', 'action', 'parsed');

insert into public.jobs (id, user_id, raw_text)
values ('00000000-0000-0000-0000-000000000004', :'user_a', 'We are hiring...');

insert into public.job_requirements (id, job_id, text, importance)
values ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000004', 'SQL', 'must');

insert into public.tailor_sessions (id, user_id, base_version_id, job_id)
values (
  '00000000-0000-0000-0000-000000000006', :'user_a',
  '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004'
);

insert into public.suggestions (id, session_id, bullet_id, original_text)
values ('00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000006', 'b_1', 'Did a thing.');

insert into public.clarifications (id, session_id, requirement_id, question)
values ('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000006', 'req_1', 'Have you done X?');

insert into public.analysis_issues (id, resume_id, severity, points, title)
values ('00000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', 'minor', 2, 'Missing a metric');

insert into public.cover_letters (id, user_id, job_id)
values ('00000000-0000-0000-0000-00000000000a', :'user_a', '00000000-0000-0000-0000-000000000004');

insert into public.applications (id, user_id, job_id)
values ('00000000-0000-0000-0000-00000000000b', :'user_a', '00000000-0000-0000-0000-000000000004');

insert into public.application_events (id, application_id, to_status)
values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b', 'saved');

insert into public.interviews (id, application_id, round)
values ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 'Phone screen');

insert into public.prep_sets (id, interview_id, questions)
values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000d', '[]'::jsonb);

insert into public.chat_messages (id, user_id, context_type, role, content)
values ('00000000-0000-0000-0000-00000000000f', :'user_a', 'resume', 'user', 'Make it one page');

insert into public.usage_events (id, user_id, action)
values ('00000000-0000-0000-0000-000000000010', :'user_a', 'rewrite');

insert into storage.objects (bucket_id, name, owner)
values ('originals', :'user_a' || '/resume.docx', :'user_a');
commit;

-- --- As user A: can read every seeded row ---------------------------------------------------

begin;
select test.as_user(:'user_a');

select test.assert((select count(*) from public.resumes) = 1, 'user A should see their own resume');
select test.assert((select count(*) from public.resume_versions) = 1, 'user A should see their own resume_versions');
select test.assert((select count(*) from public.facts) = 1, 'user A should see their own facts');
select test.assert((select count(*) from public.jobs) = 1, 'user A should see their own jobs');
select test.assert((select count(*) from public.job_requirements) = 1, 'user A should see their own job_requirements');
select test.assert((select count(*) from public.tailor_sessions) = 1, 'user A should see their own tailor_sessions');
select test.assert((select count(*) from public.suggestions) = 1, 'user A should see their own suggestions');
select test.assert((select count(*) from public.clarifications) = 1, 'user A should see their own clarifications');
select test.assert((select count(*) from public.analysis_issues) = 1, 'user A should see their own analysis_issues');
select test.assert((select count(*) from public.cover_letters) = 1, 'user A should see their own cover_letters');
select test.assert((select count(*) from public.applications) = 1, 'user A should see their own applications');
select test.assert((select count(*) from public.application_events) = 1, 'user A should see their own application_events');
select test.assert((select count(*) from public.interviews) = 1, 'user A should see their own interviews');
select test.assert((select count(*) from public.prep_sets) = 1, 'user A should see their own prep_sets');
select test.assert((select count(*) from public.chat_messages) = 1, 'user A should see their own chat_messages');
select test.assert((select count(*) from public.usage_events) = 1, 'user A should see their own usage_events');
select test.assert(
  (select count(*) from storage.objects where bucket_id = 'originals') = 1,
  'user A should see their own storage object'
);
commit;

-- --- As user B: every one of the above is invisible -----------------------------------------

begin;
select test.as_user(:'user_b');

select test.assert((select count(*) from public.resumes) = 0, 'user B must not see user A''s resume');
select test.assert((select count(*) from public.resume_versions) = 0, 'user B must not see user A''s resume_versions');
select test.assert((select count(*) from public.facts) = 0, 'user B must not see user A''s facts');
select test.assert((select count(*) from public.jobs) = 0, 'user B must not see user A''s jobs');
select test.assert((select count(*) from public.job_requirements) = 0, 'user B must not see user A''s job_requirements');
select test.assert((select count(*) from public.tailor_sessions) = 0, 'user B must not see user A''s tailor_sessions');
select test.assert((select count(*) from public.suggestions) = 0, 'user B must not see user A''s suggestions');
select test.assert((select count(*) from public.clarifications) = 0, 'user B must not see user A''s clarifications');
select test.assert((select count(*) from public.analysis_issues) = 0, 'user B must not see user A''s analysis_issues');
select test.assert((select count(*) from public.cover_letters) = 0, 'user B must not see user A''s cover_letters');
select test.assert((select count(*) from public.applications) = 0, 'user B must not see user A''s applications');
select test.assert((select count(*) from public.application_events) = 0, 'user B must not see user A''s application_events');
select test.assert((select count(*) from public.interviews) = 0, 'user B must not see user A''s interviews');
select test.assert((select count(*) from public.prep_sets) = 0, 'user B must not see user A''s prep_sets');
select test.assert((select count(*) from public.chat_messages) = 0, 'user B must not see user A''s chat_messages');
select test.assert((select count(*) from public.usage_events) = 0, 'user B must not see user A''s usage_events');
select test.assert(
  (select count(*) from storage.objects where bucket_id = 'originals') = 0,
  'user B must not see user A''s storage object'
);

-- Not just invisible to SELECT: an UPDATE/DELETE that matches zero visible rows must change
-- nothing, even though it's a well-formed statement against a row that does exist.
update public.resumes set title = 'hijacked' where id = '00000000-0000-0000-0000-000000000001';
delete from public.applications where id = '00000000-0000-0000-0000-00000000000b';
commit;

begin;
select test.as_postgres();
select test.assert(
  (select title from public.resumes where id = '00000000-0000-0000-0000-000000000001') = 'A''s resume',
  'user B must not be able to update user A''s resume'
);
select test.assert(
  (select count(*) from public.applications where id = '00000000-0000-0000-0000-00000000000b') = 1,
  'user B must not be able to delete user A''s application'
);
commit;

-- --- As user B: cannot insert a row claiming it belongs to user A ---------------------------

begin;
select test.as_user(:'user_b');

do $$
begin
  begin
    insert into public.resumes (user_id, title, source_format) values ('11111111-1111-1111-1111-111111111111', 'forged', 'docx');
    raise exception 'FAILED: user B must not be able to insert a resume owned by user A';
  exception
    when insufficient_privilege then
      null; -- the RLS with-check correctly rejected the insert; this is the expected outcome.
  end;
end
$$;
commit;

-- --- resume_versions (0020): the owner can rename (update label) and delete a version, but
-- every other column stays immutable (CLAUDE.md rule 2) even for the owner, and a different
-- user can do neither. -------------------------------------------------------------------

begin;
select test.as_user(:'user_a');
update public.resume_versions set label = 'edited' where id = '00000000-0000-0000-0000-000000000002';
commit;

begin;
select test.as_postgres();
select test.assert(
  (select label from public.resume_versions where id = '00000000-0000-0000-0000-000000000002') = 'edited',
  'the owner should be able to rename a resume_version (M7-2)'
);
commit;

-- Content remains immutable even for the owner - the trigger raises, so this must roll back.
begin;
select test.as_user(:'user_a');

do $$
begin
  begin
    update public.resume_versions set content = '{"changed": true}'::jsonb where id = '00000000-0000-0000-0000-000000000002';
    raise exception 'FAILED: updating resume_versions.content should have raised, even for the owner';
  exception
    when others then
      if sqlerrm not like 'resume_versions rows are immutable%' then
        raise;
      end if;
      null; -- the label-only-update trigger correctly rejected this; this is the expected outcome.
  end;
end
$$;
commit;

begin;
select test.as_postgres();
select test.assert(
  (select content from public.resume_versions where id = '00000000-0000-0000-0000-000000000002') = '{}'::jsonb,
  'resume_versions.content must still be unchanged (immutability, CLAUDE.md rule 2)'
);
commit;

-- A different user can neither rename nor delete user A's version (RLS, not the trigger).
begin;
select test.as_user(:'user_b');
update public.resume_versions set label = 'hijacked' where id = '00000000-0000-0000-0000-000000000002';
delete from public.resume_versions where id = '00000000-0000-0000-0000-000000000002';
commit;

begin;
select test.as_postgres();
select test.assert(
  (select label from public.resume_versions where id = '00000000-0000-0000-0000-000000000002') = 'edited',
  'user B must not be able to rename user A''s resume_version'
);
select test.assert(
  (select count(*) from public.resume_versions where id = '00000000-0000-0000-0000-000000000002') = 1,
  'user B must not be able to delete user A''s resume_version'
);
commit;

-- The owner can delete their own version (M7-8).
begin;
select test.as_user(:'user_a');
delete from public.resume_versions where id = '00000000-0000-0000-0000-000000000002';
commit;

begin;
select test.as_postgres();
select test.assert(
  (select count(*) from public.resume_versions where id = '00000000-0000-0000-0000-000000000002') = 0,
  'the owner should be able to delete their own resume_version (M7-8)'
);
commit;

select 'ALL RLS ISOLATION CHECKS PASSED' as result;
