-- Stock photo uploads use upsert, and Storage needs a SELECT policy for an upsert: without one every
-- "Add photo" on a stock piece was refused (row-level security). The bucket is public for showing
-- photos; this only lets members' uploads check for an existing file. Found 2026-12-09.
create policy "members read photos" on storage.objects for select to authenticated using (bucket_id = 'photos' and public.is_member());
