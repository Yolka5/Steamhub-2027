-- Daily updates: the group's lead can change or delete its updates too, not only the sender.
-- A lead who was away can fix the update someone sent for them. The app keeps the original author.

drop policy if exists "author changes cal_updates" on public.cal_updates;
drop policy if exists "author deletes cal_updates" on public.cal_updates;
drop policy if exists "author or lead changes cal_updates" on public.cal_updates;
drop policy if exists "author or lead deletes cal_updates" on public.cal_updates;

create policy "author or lead changes cal_updates" on public.cal_updates for update to authenticated
  using (
    public.is_member() and (
      author_id = (select auth.uid())
      or exists (select 1 from public.cal_groups g where g.id = group_id and g.lead_id = (select auth.uid()))
    )
  )
  with check (
    public.is_member() and (
      author_id = (select auth.uid())
      or exists (select 1 from public.cal_groups g where g.id = group_id and g.lead_id = (select auth.uid()))
    )
  );
create policy "author or lead deletes cal_updates" on public.cal_updates for delete to authenticated
  using (
    public.is_member() and (
      author_id = (select auth.uid())
      or exists (select 1 from public.cal_groups g where g.id = group_id and g.lead_id = (select auth.uid()))
    )
  );
