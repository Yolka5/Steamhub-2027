-- The Handbook's pictures: many are other teams', so only signed-in members see them. The admin adds them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('handbook', 'handbook', false, 5242880, array['image/webp', 'image/png', 'image/jpeg', 'application/json'])
on conflict (id) do nothing;

create policy "members read handbook pictures" on storage.objects for select to authenticated using (bucket_id = 'handbook' and (select public.is_member()));
create policy "admin adds handbook pictures" on storage.objects for insert to authenticated with check (bucket_id = 'handbook' and (select public.is_admin()));
create policy "admin replaces handbook pictures" on storage.objects for update to authenticated using (bucket_id = 'handbook' and (select public.is_admin())) with check (bucket_id = 'handbook' and (select public.is_admin()));
create policy "admin removes handbook pictures" on storage.objects for delete to authenticated using (bucket_id = 'handbook' and (select public.is_admin()));
