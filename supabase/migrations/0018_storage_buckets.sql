-- Private storage buckets (PRD 15 Security: "private file buckets with signed URLs").
--
-- Convention every upload must follow: the object path's first segment is the owning user's
-- id, e.g. `${user_id}/${resume_id}/original.docx`. These policies are what actually enforces
-- that convention - an upload to any other prefix is rejected, not just discouraged.

insert into storage.buckets (id, name, public)
values
  ('originals', 'originals', false),
  ('versions', 'versions', false),
  ('exports', 'exports', false),
  ('cover-letters', 'cover-letters', false)
on conflict (id) do nothing;

create policy "originals_owner_rw" on storage.objects for all
  using (bucket_id = 'originals' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'originals' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "versions_owner_rw" on storage.objects for all
  using (bucket_id = 'versions' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'versions' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "exports_owner_rw" on storage.objects for all
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "cover_letters_owner_rw" on storage.objects for all
  using (bucket_id = 'cover-letters' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'cover-letters' and (storage.foldername(name))[1] = auth.uid()::text);
