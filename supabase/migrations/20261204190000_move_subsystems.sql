-- CATALOG.md phase B: move a subsystem to another robot, change its number, or make a robot
-- out of a subsystem. Same people as deleting robots (can_delete_robots). Part numbers follow the
-- subsystem number (21001 → 6001); everything else (uploads, checks, members, links) rides along
-- because it is keyed by the subsystem's id. The Calendar group moves with it.

create or replace function public.move_subsystem(p_sub uuid, p_robot uuid, p_number integer default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.subsystems;
  r0 public.robots;
  r1 public.robots;
  newn integer;
  pg uuid;     -- the project group (off-season)
  sg uuid;     -- the season group for the new number
  n_parts integer := 0;
  oldn integer;
  who text;
begin
  if not public.can_delete_robots() then
    raise exception 'Only the admin, mentors, captains and the Mechanics lead can move subsystems' using errcode = 'P0001';
  end if;
  select * into s from public.subsystems where id = p_sub for update;
  if not found then raise exception 'That subsystem is gone' using errcode = 'P0001'; end if;
  oldn := s.number;
  select * into r0 from public.robots where id = s.robot_id;
  select * into r1 from public.robots where id = coalesce(p_robot, s.robot_id);
  if not found then raise exception 'That robot is gone' using errcode = 'P0001'; end if;
  newn := coalesce(p_number, s.number);
  if newn < 1 or newn > 999 then raise exception 'Pick a number from 1 to 999' using errcode = 'P0001'; end if;
  if r1.id = r0.id and newn = s.number then
    return json_build_object('parts', 0, 'number', newn, 'robot', r1.id);
  end if;
  if exists (select 1 from public.subsystems where robot_id = r1.id and number = newn and id <> s.id) then
    raise exception '% already has a subsystem %', r1.name, newn using errcode = 'P0001';
  end if;

  select name into who from public.profiles where id = auth.uid();

  -- Part numbers: only those in the old number's range (21000–21999) follow; through negatives so
  -- the unique (subsystem, part_no) index never sees two at once.
  if newn <> s.number then
    update public.parts set part_no = -part_no
      where subsystem_id = s.id and part_no between s.number * 1000 and s.number * 1000 + 999;
    update public.parts set part_no = -part_no - s.number * 1000 + newn * 1000
      where subsystem_id = s.id and part_no < 0;
  end if;

  -- Off-season to off-season: the project group keeps its tasks; its CAD and Manufacturing phases
  -- point at the new robot. Done before the row changes so the trigger finds them in place.
  select id into pg from public.cal_groups where kind = 'project' and subsystem_id = s.id;
  if r0.offseason and r1.offseason and pg is not null then
    update public.cal_phases set robot_id = r1.id where group_id = pg and robot_id = r0.id;
    update public.cal_groups set season = r1.season, sort = 100 + newn where id = pg;
  end if;

  update public.subsystems set robot_id = r1.id, number = newn where id = s.id;
  select * into s from public.subsystems where id = p_sub;
  update public.onshape_links set robot_id = r1.id where subsystem_id = s.id and robot_id is not null;

  if r1.offseason then
    perform public.cal_add_project(s, r1);
  elsif r1.version is not null then
    perform public.cal_ensure_season(r1.season);
    select id into sg from public.cal_groups where season = r1.season and kind = 'subsystem' and subsystem_number = newn;
    if sg is not null then
      perform public.cal_add_robot_phases(sg, r1);
      -- From an off-season project into a season robot: its calendar joins the season group.
      if pg is not null then
        -- Tasks, notes and updates on the project's CAD / Manufacturing go to the season ones.
        update public.tasks t set phase_id = (select x.id from public.cal_phases x where x.group_id = sg and x.kind = ph.kind and x.robot_id = r1.id limit 1)
          from public.cal_phases ph where t.phase_id = ph.id and ph.group_id = pg and ph.kind in ('cad', 'manufacturing');
        update public.cal_updates u set phase_id = (select x.id from public.cal_phases x where x.group_id = sg and x.kind = ph.kind and x.robot_id = r1.id limit 1)
          from public.cal_phases ph where u.phase_id = ph.id and ph.group_id = pg and ph.kind in ('cad', 'manufacturing');
        update public.phase_notes n set phase_id = (select x.id from public.cal_phases x where x.group_id = sg and x.kind = ph.kind and x.robot_id = r1.id limit 1)
          from public.cal_phases ph where n.phase_id = ph.id and ph.group_id = pg and ph.kind in ('cad', 'manufacturing');
        -- Phases they added by hand move over as they are.
        update public.cal_phases set group_id = sg where group_id = pg and kind not in ('cad', 'manufacturing');
        update public.tasks set group_id = sg where group_id = pg;
        update public.cal_lists set group_id = sg where group_id = pg;
        update public.cal_updates set group_id = sg where group_id = pg;
        update public.events set group_id = sg where group_id = pg;
        update public.changes set group_id = sg where group_id = pg;
        update public.change_reviews set group_id = sg where group_id = pg;
        delete from public.cal_groups where id = pg;
      end if;
    end if;
    -- Prototypes and parameters were the project's; in season they belong to the number.
    if r0.offseason then
      update public.prototypes set project_sub = null, subsystem_number = newn, season = r1.season where project_sub = s.id;
      update public.param_defs set project_sub = null, subsystem_number = newn, season = r1.season where project_sub = s.id;
      update public.subsystem_layouts l set project_sub = null, subsystem_number = newn, season = r1.season
        where l.project_sub = s.id
          and not exists (select 1 from public.subsystem_layouts o where o.season = r1.season and o.subsystem_number = newn and o.project_sub is null);
    end if;
  end if;

  -- The part's history says where it came from; Undo is a move back.
  insert into public.part_events (part_id, action, by_id, by_name, details)
  select p.id, 'moved', auth.uid(), who,
         jsonb_build_object('from_robot', r0.name, 'to_robot', r1.name, 'from_number', oldn, 'to_number', newn, 'part_no', p.part_no)
  from public.parts p where p.subsystem_id = s.id;
  get diagnostics n_parts = row_count;

  return json_build_object('parts', n_parts, 'number', newn, 'robot', r1.id);
end $$;

revoke all on function public.move_subsystem(uuid, uuid, integer) from public, anon;
grant execute on function public.move_subsystem(uuid, uuid, integer) to authenticated;

-- A subsystem that turned out to be a robot (Woodbot): a new off-season robot, the picked
-- subsystems move into it. The source itself moves too when it holds parts, uploads or
-- prototypes; an empty one only held calendar tasks, so its group stays on the Calendar under the
-- robot's name and the empty subsystem goes.
create or replace function public.make_robot_from_subsystem(p_sub uuid, p_name text, p_move uuid[] default '{}', p_renumber boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.subsystems;
  r0 public.robots;
  rid uuid;
  nm text := trim(coalesce(p_name, ''));
  keep boolean;
  g uuid;
  x record;
  k integer := 0;
begin
  if not public.can_delete_robots() then
    raise exception 'Only the admin, mentors, captains and the Mechanics lead can make robots from subsystems' using errcode = 'P0001';
  end if;
  select * into s from public.subsystems where id = p_sub for update;
  if not found then raise exception 'That subsystem is gone' using errcode = 'P0001'; end if;
  select * into r0 from public.robots where id = s.robot_id;
  if nm = '' then nm := s.name; end if;

  insert into public.robots (name, season, offseason, created_by) values (nm, r0.season, true, auth.uid()) returning id into rid;

  keep := exists (select 1 from public.parts where subsystem_id = s.id)
       or exists (select 1 from public.step_uploads where subsystem_id = s.id)
       or exists (select 1 from public.prototypes where project_sub = s.id);

  if keep then
    k := k + 1;
    perform public.move_subsystem(s.id, rid, case when p_renumber then k else null end);
  else
    select id into g from public.cal_groups where kind = 'project' and subsystem_id = s.id;
    if g is not null then
      if exists (select 1 from public.tasks where group_id = g) or exists (select 1 from public.cal_lists where group_id = g)
         or exists (select 1 from public.cal_updates where group_id = g) or exists (select 1 from public.cal_phases where group_id = g and kind = 'custom') then
        update public.cal_groups set kind = 'custom', subsystem_id = null, name = nm, sort = 60 where id = g;
        update public.cal_phases set robot_id = rid where group_id = g and robot_id = r0.id;
      end if;
    end if;
    delete from public.subsystems where id = s.id;
  end if;

  for x in select id from public.subsystems where id = any (p_move) and id <> s.id order by number loop
    k := k + 1;
    perform public.move_subsystem(x.id, rid, case when p_renumber then k else null end);
  end loop;
  return rid;
end $$;

revoke all on function public.make_robot_from_subsystem(uuid, text, uuid[], boolean) from public, anon;
grant execute on function public.make_robot_from_subsystem(uuid, text, uuid[], boolean) to authenticated;
