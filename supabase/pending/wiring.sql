-- Electronics (ELECTRONICS.md): one wiring plan per robot, shared by the team. New things only; nothing existing is changed.

create table public.wiring_robots (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  -- What the planner saves, and the words and numbers the other pages read from it
  plan jsonb,
  facts jsonb,
  facts_rev int not null default 0,
  -- { path, parts, name, bytes }: where the robot's shape is in the wiring bucket
  cad jsonb,
  rev int not null default 0,
  gone boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create table public.wiring_history (
  id bigint generated always as identity primary key,
  robot uuid not null references public.wiring_robots (id) on delete cascade,
  rev int not null,
  plan jsonb not null,
  facts jsonb,
  cad jsonb,
  who uuid references public.profiles (id),
  at timestamptz not null
);
create index wiring_history_robot on public.wiring_history (robot, id desc);

-- Cables somebody made, ticked on the cut list. The key is the two ports, so it survives a new plan.
create table public.wiring_made (
  robot uuid not null references public.wiring_robots (id) on delete cascade,
  key text not null check (length(key) between 3 and 200),
  who uuid not null default auth.uid() references public.profiles (id),
  at timestamptz not null default now(),
  primary key (robot, key)
);
create table public.wiring_lessons (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  done jsonb not null default '{}' check (pg_column_size(done) < 8000),
  updated_at timestamptz not null default now()
);
-- The key that opens the part shapes on the website. Put in by hand, never in the code: the repo is public.
create table public.wiring_pack (id int primary key check (id = 1), key text not null);

alter table public.wiring_robots enable row level security;
alter table public.wiring_history enable row level security;
alter table public.wiring_made enable row level security;
alter table public.wiring_lessons enable row level security;
alter table public.wiring_pack enable row level security;
revoke all on public.wiring_robots, public.wiring_history, public.wiring_made, public.wiring_lessons, public.wiring_pack from anon, authenticated;
grant select on public.wiring_robots, public.wiring_history, public.wiring_pack to authenticated;
grant select, insert, delete on public.wiring_made to authenticated;
grant select, insert, update on public.wiring_lessons to authenticated;
create policy "members read wiring_robots" on public.wiring_robots for select to authenticated using ((select public.is_member()));
create policy "members read wiring_history" on public.wiring_history for select to authenticated using ((select public.is_member()));
create policy "members read wiring_pack" on public.wiring_pack for select to authenticated using ((select public.is_member()));
create policy "members read wiring_made" on public.wiring_made for select to authenticated using ((select public.is_member()));
create policy "members tick wiring_made" on public.wiring_made for insert to authenticated with check ((select public.is_member()) and who = (select auth.uid()));
create policy "members untick wiring_made" on public.wiring_made for delete to authenticated using ((select public.is_member()));
create policy "own wiring_lessons" on public.wiring_lessons for select to authenticated using (user_id = (select auth.uid()));
create policy "start own wiring_lessons" on public.wiring_lessons for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_member()));
create policy "change own wiring_lessons" on public.wiring_lessons for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Make a robot, rename it, or take it off the list. Only its maker or an admin takes it off, and it can come back.
create function public.wiring_robot(robot uuid, new_name text default null, off boolean default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.wiring_robots;
begin
  if not public.is_member() then
    raise exception 'You can''t change this' using errcode = '42501';
  end if;
  if robot is null then
    if (select count(*) from public.wiring_robots where not gone) >= 30 then
      raise exception 'There are 30 robots already. Remove one first.' using errcode = '22023';
    end if;
    insert into public.wiring_robots (name, updated_by) values (btrim(new_name), auth.uid()) returning * into r;
    return r.id;
  end if;
  select * into r from public.wiring_robots x where x.id = robot for update;
  if not found then
    raise exception 'This robot is gone' using errcode = 'P0002';
  end if;
  if off is not null and r.created_by <> auth.uid() and not public.is_admin() then
    raise exception 'Only the person who made this robot, or an admin, can remove it' using errcode = '42501';
  end if;
  update public.wiring_robots x set name = coalesce(btrim(new_name), x.name), gone = coalesce(off, x.gone) where x.id = robot;
  return robot;
end $$;

-- Save a plan. base is the version the person started from: if somebody saved in between, nothing is written
-- and the answer says who and when, so the page can ask whose plan to keep.
create function public.wiring_save(robot uuid, base int, new_plan jsonb, new_facts jsonb default null, new_cad jsonb default null, keep_cad boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.wiring_robots;
  old public.wiring_history;
begin
  if not public.is_member() then
    raise exception 'You can''t change this' using errcode = '42501';
  end if;
  if jsonb_typeof(new_plan) is distinct from 'object' or octet_length(new_plan::text) > 8000000 or octet_length(coalesce(new_facts, '{}')::text) > 3000000
     or octet_length(coalesce(new_cad, '{}')::text) > 2000 then
    raise exception 'That plan is too big' using errcode = '22023';
  end if;
  select * into r from public.wiring_robots x where x.id = robot for update;
  if not found or r.gone then
    raise exception 'This robot is gone' using errcode = 'P0002';
  end if;
  if r.rev <> base then
    return jsonb_build_object('ok', false, 'rev', r.rev, 'by', r.updated_by, 'at', r.updated_at);
  end if;
  -- The version before this one, at most one per person per half hour, and the last 20
  select * into old from public.wiring_history h where h.robot = wiring_save.robot order by h.id desc limit 1;
  if r.plan is not null and (old.id is null or old.at < now() - interval '30 minutes' or r.updated_by is distinct from auth.uid() or not keep_cad) then
    insert into public.wiring_history (robot, rev, plan, facts, cad, who, at) values (r.id, r.rev, r.plan, r.facts, r.cad, r.updated_by, r.updated_at);
    delete from public.wiring_history h where h.robot = r.id and h.id not in (select z.id from public.wiring_history z where z.robot = r.id order by z.id desc limit 20);
    -- Old versions keep the plan, but only the two newest CAD files: the free storage is small and shared.
    update public.wiring_history h set cad = null where h.robot = r.id and h.cad is not null and h.cad ->> 'path' not in (
      select z.path from (select y.cad ->> 'path' as path, max(y.id) as last from public.wiring_history y where y.robot = r.id and y.cad is not null group by 1 order by 2 desc limit 2) z);
  end if;
  update public.wiring_robots x set plan = new_plan, facts = coalesce(new_facts, x.facts), facts_rev = case when new_facts is null then x.facts_rev else x.rev + 1 end,
    cad = case when keep_cad then x.cad else new_cad end, rev = x.rev + 1, updated_by = auth.uid(), updated_at = now() where x.id = robot returning * into r;
  return jsonb_build_object('ok', true, 'rev', r.rev, 'at', r.updated_at);
end $$;
revoke execute on function public.wiring_robot(uuid, text, boolean), public.wiring_save(uuid, int, jsonb, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.wiring_robot(uuid, text, boolean), public.wiring_save(uuid, int, jsonb, jsonb, jsonb, boolean) to authenticated;

-- The robots' shapes, from the CAD. Private: members only. A file goes once no plan, old or new, points at it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wiring', 'wiring', false, 41943040, array['application/octet-stream']) on conflict (id) do nothing;
create function public.wiring_cad_used(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.wiring_robots r where file like r.cad ->> 'path' || '.%')
      or exists (select 1 from public.wiring_history h where file like h.cad ->> 'path' || '.%')
$$;
revoke execute on function public.wiring_cad_used(text) from public, anon;
grant execute on function public.wiring_cad_used(text) to authenticated;
create policy "members read wiring cad" on storage.objects for select to authenticated using (bucket_id = 'wiring' and (select public.is_member()));
create policy "members add wiring cad" on storage.objects for insert to authenticated with check (bucket_id = 'wiring' and (select public.is_member()) and name ~ '^[0-9a-f-]{36}/[0-9a-z]+\.[0-9]$');
create policy "members clear unused wiring cad" on storage.objects for delete to authenticated using (bucket_id = 'wiring' and (select public.is_member()) and not public.wiring_cad_used(name));
