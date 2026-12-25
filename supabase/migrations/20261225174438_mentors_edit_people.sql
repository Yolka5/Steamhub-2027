-- Mentors get every button on People (Yoni, 2026-12-25): approve join requests, the join list,
-- opening sign-ups, CAD, Pit, Mentor, Lead, shared PCs, bans and renaming materials.
-- Still only the admin's: making an admin, and anything but CAD and Pit on an admin's own row.
-- The captain keeps read only, as before.

create or replace function public.can_manage_people() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and (is_admin or (mentor and not banned)))
$$;
revoke all on function public.can_manage_people() from public, anon;
grant execute on function public.can_manage_people() to authenticated;

-- The policy lets a mentor update a row; the trigger holds them to the columns People has buttons for.
drop policy if exists "mentors edit profiles" on public.profiles;
create policy "mentors edit profiles" on public.profiles for update to authenticated
  using (public.can_manage_people()) with check (public.can_manage_people());

create or replace function public.profiles_mentor_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  free text[] := array['cad', 'pit'];
begin
  -- Only for people calling the API directly. Sign-in and the database's own functions run as another role.
  if current_user <> 'authenticated' or public.is_admin() then return new; end if;
  if not old.is_admin then
    free := free || array['banned', 'shared', 'room', 'workshop_lead', 'mentor'];
  end if;
  if (to_jsonb(new) - free) is distinct from (to_jsonb(old) - free) then
    raise exception 'Only the admin can change that' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists profiles_mentor_guard on public.profiles;
create trigger profiles_mentor_guard before update on public.profiles
  for each row execute function public.profiles_mentor_guard();

-- Who can join, and opening sign-ups for a day.
drop policy if exists "mentors edit allowed emails" on public.allowed_emails;
create policy "mentors edit allowed emails" on public.allowed_emails for all to authenticated
  using (public.can_manage_people()) with check (public.can_manage_people());
drop policy if exists "mentors open sign-ups" on public.settings;
create policy "mentors open sign-ups" on public.settings for all to authenticated
  using (key = 'signups_open_until' and public.can_manage_people())
  with check (key = 'signups_open_until' and public.can_manage_people());

create or replace function public.decide_join(p_id bigint, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.join_requests;
begin
  if not public.can_manage_people() then
    raise exception 'Only an admin or a mentor answers join requests' using errcode = 'P0001';
  end if;
  select * into r from public.join_requests where id = p_id;
  if not found then return; end if;
  if p_ok then
    insert into public.allowed_emails (email, added_by) values (r.email, auth.uid()) on conflict (email) do nothing;
  end if;
  update public.join_requests set status = case when p_ok then 'approved' else 'declined' end, decided_at = now(), decided_by = auth.uid() where id = p_id;
end $$;

create or replace function public.rename_part_material(src text, dst text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.can_manage_people() then raise exception 'Only an admin or a mentor can rename materials'; end if;
  if coalesce(trim(src), '') = '' or coalesce(trim(dst), '') = '' then raise exception 'Both names are needed'; end if;
  update parts set material = trim(dst) || substr(material, length(src) + 1), material_by = 'person'
    where material = src or material like src || ' %';
  get diagnostics n = row_count;
  insert into part_materials (name, thick)
    select trim(dst), coalesce((select thick from part_materials where lower(name) = lower(src)), '{}')
    on conflict ((lower(name))) do update set
      thick = array(select distinct x from unnest(part_materials.thick || excluded.thick) x order by 1),
      hidden = false;
  if lower(trim(src)) <> lower(trim(dst)) then delete from part_materials where lower(name) = lower(src); end if;
  return n;
end $$;
