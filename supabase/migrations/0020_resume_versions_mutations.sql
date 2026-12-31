-- resume_versions: Module 7 needs two mutations 0003 deliberately left out entirely (insert
-- and select only) - rename (M7-2) and delete (M7-8). Rather than loosening that to a blanket
-- "owners can update/delete", this keeps "the tailored resume itself is immutable" (M7-1,
-- CLAUDE.md rule 2) as a database-enforced guarantee and carves out exactly one column.

-- A trigger, not just an RLS `with check`, because `with check` only sees the new row - it
-- can't compare against the old row to prove every other column is unchanged.
create function public.resume_versions_label_only_update() returns trigger as $$
begin
  if new.resume_id is distinct from old.resume_id
    or new.kind is distinct from old.kind
    or new.parent_version_id is distinct from old.parent_version_id
    or new.job_id is distinct from old.job_id
    or new.session_id is distinct from old.session_id
    or new.content is distinct from old.content
    or new.docx_path is distinct from old.docx_path
    or new.pdf_path is distinct from old.pdf_path
    or new.coverage_before is distinct from old.coverage_before
    or new.coverage_after is distinct from old.coverage_after
    or new.created_at is distinct from old.created_at
  then
    raise exception 'resume_versions rows are immutable except for label';
  end if;
  return new;
end;
$$ language plpgsql;

create trigger resume_versions_label_only_update
  before update on public.resume_versions
  for each row execute function public.resume_versions_label_only_update();

create policy "resume_versions_update_own" on public.resume_versions for update
  using (exists (select 1 from public.resumes r where r.id = resume_versions.resume_id and r.user_id = auth.uid()))
  with check (exists (select 1 from public.resumes r where r.id = resume_versions.resume_id and r.user_id = auth.uid()));

-- M7-8: delete asks for confirmation and removes files; applications.version_id is already
-- `on delete set null` (0012_applications.sql) so a linked application survives the delete -
-- the "version deleted" note itself is written by the API route before this DELETE runs.
create policy "resume_versions_delete_own" on public.resume_versions for delete
  using (exists (select 1 from public.resumes r where r.id = resume_versions.resume_id and r.user_id = auth.uid()));
