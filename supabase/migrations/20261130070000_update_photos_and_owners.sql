-- Daily updates: photos, and only the person who sent an update can change or delete it.

-- 1. Photos. Paths in the private 'prototypes' bucket, under updates/<group id>/. The bucket's
--    member-only policies (20261107201432_prototypes.sql) already cover the folder, so this is only the column.
alter table public.cal_updates add column if not exists photos text[] not null default '{}';

-- 2. Owners. Every member still reads every update and can send one for any group (a lead who's
--    away gets covered). Changing or deleting one is for the account that sent it.
drop policy if exists "members all cal_updates" on public.cal_updates;
drop policy if exists "members read cal_updates" on public.cal_updates;
drop policy if exists "members send cal_updates" on public.cal_updates;
drop policy if exists "author changes cal_updates" on public.cal_updates;
drop policy if exists "author deletes cal_updates" on public.cal_updates;

create policy "members read cal_updates" on public.cal_updates for select to authenticated
  using (public.is_member());
create policy "members send cal_updates" on public.cal_updates for insert to authenticated
  with check (public.is_member() and author_id = (select auth.uid()));
create policy "author changes cal_updates" on public.cal_updates for update to authenticated
  using (public.is_member() and author_id = (select auth.uid()))
  with check (public.is_member() and author_id = (select auth.uid()));
create policy "author deletes cal_updates" on public.cal_updates for delete to authenticated
  using (public.is_member() and author_id = (select auth.uid()));
