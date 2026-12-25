-- Claude draws the parts by itself after an upload (DRAWING_RULES.md, "The flow"), plus revisions and
-- "Waiting for clearance". Safe to run before the code: it adds tables and columns, and the new
-- checks only act on released parts that changed.

-- ===== Each person's own Claude =====
-- The address and token of their Claude task. The token is in Vault, like the Onshape keys: only the
-- claude-chat function can read it, and it never goes back to a browser.
create table if not exists public.claude_tasks (
  user_id uuid primary key references public.profiles on delete cascade,
  connected_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.claude_tasks enable row level security;
drop policy if exists "own claude task" on public.claude_tasks;
create policy "own claude task" on public.claude_tasks for select to authenticated using (user_id = auth.uid());

create or replace function public.claude_task_set(uid uuid, task text, token text) returns void
language plpgsql security definer set search_path = public as $$
declare
  nm text := 'claude_task_' || uid::text;
  sid uuid;
  val text := jsonb_build_object('task', task, 'token', token)::text;
begin
  select id into sid from vault.secrets where name = nm;
  if sid is null then perform vault.create_secret(val, nm, 'Claude task of one Steamhub member');
  else perform vault.update_secret(sid, val);
  end if;
end $$;
create or replace function public.claude_task_get(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'claude_task_' || uid::text limit 1
$$;
create or replace function public.claude_task_del(uid uuid) returns void
language sql security definer set search_path = public as $$
  delete from vault.secrets where name = 'claude_task_' || uid::text
$$;
revoke all on function public.claude_task_set(uuid, text, text) from public, anon, authenticated;
revoke all on function public.claude_task_get(uuid) from public, anon, authenticated;
revoke all on function public.claude_task_del(uuid) from public, anon, authenticated;
grant execute on function public.claude_task_set(uuid, text, text) to service_role;
grant execute on function public.claude_task_get(uuid) to service_role;
grant execute on function public.claude_task_del(uuid) to service_role;

-- ===== The drawing chats and their jobs =====
-- One Claude chat for one subsystem. listening_at says it's waiting for the next comment right now.
create table if not exists public.draw_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  subsystem_id uuid not null references public.subsystems on delete cascade,
  url text,
  listening_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists draw_chats_sub on public.draw_chats (subsystem_id, created_at desc);

create table if not exists public.draw_jobs (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.draw_chats on delete cascade,
  subsystem_id uuid not null references public.subsystems on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  by_name text,
  -- upload: draw these parts. change: a comment on one part.
  kind text not null check (kind in ('upload', 'change')),
  request text check (length(request) <= 2000),
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'stopped', 'error')),
  step text,
  result text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists draw_jobs_sub on public.draw_jobs (subsystem_id, created_at desc);
create index if not exists draw_jobs_queue on public.draw_jobs (chat_id) where status = 'queued';
drop trigger if exists draw_jobs_touch on public.draw_jobs;
create trigger draw_jobs_touch before update on public.draw_jobs for each row execute function public.touch_updated_at();

create table if not exists public.draw_items (
  job_id uuid not null references public.draw_jobs on delete cascade,
  part_id uuid not null references public.parts on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'drawn', 'skipped')),
  -- What Claude needs to know from the CAD person, and the answer.
  question text check (length(question) <= 1000),
  answer text check (length(answer) <= 2000),
  note text check (length(note) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (job_id, part_id)
);
create index if not exists draw_items_part on public.draw_items (part_id, updated_at desc);
drop trigger if exists draw_items_touch on public.draw_items;
create trigger draw_items_touch before update on public.draw_items for each row execute function public.touch_updated_at();

alter table public.draw_chats enable row level security;
alter table public.draw_jobs enable row level security;
alter table public.draw_items enable row level security;
-- The team sees the progress. Jobs are made by the claude-chat function; the person's own Claude moves them on.
drop policy if exists "members read draw chats" on public.draw_chats;
create policy "members read draw chats" on public.draw_chats for select to authenticated using (public.is_member());
drop policy if exists "own draw chats" on public.draw_chats;
create policy "own draw chats" on public.draw_chats for update to authenticated using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid());
drop policy if exists "members read draw jobs" on public.draw_jobs;
create policy "members read draw jobs" on public.draw_jobs for select to authenticated using (public.is_member());
drop policy if exists "own draw jobs" on public.draw_jobs;
create policy "own draw jobs" on public.draw_jobs for update to authenticated using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid());
drop policy if exists "members read draw items" on public.draw_items;
create policy "members read draw items" on public.draw_items for select to authenticated using (public.is_member());
drop policy if exists "own draw items" on public.draw_items;
create policy "own draw items" on public.draw_items for update to authenticated
  using (public.is_member() and exists (select 1 from public.draw_jobs j where j.id = job_id and j.user_id = auth.uid()))
  with check (exists (select 1 from public.draw_jobs j where j.id = job_id and j.user_id = auth.uid()));

-- ===== Revisions =====
-- The number in the triangle. It goes up when what's on the paper of a released part changes.
alter table public.parts add column if not exists revision int not null default 1;
alter table public.parts add column if not exists revision_print text;
-- ===== Waiting for clearance =====
-- Finished, but the CAD changed on the way. It's held until the CAD lead says it's fine.
alter table public.parts add column if not exists clearance_at timestamptz;
-- When a new STEP last changed the part. A part that was started after that is made from the new drawing.
alter table public.parts add column if not exists changed_at timestamptz;

create or replace function public.part_print(p public.parts) returns text
language sql immutable set search_path = public as $$
  select md5(concat_ws('|', p.geometry_path, p.material, p.qty, p.ai_drawing->'free', p.ai_drawing->'keep', p.ai_drawing->'sides', p.ai_drawing->>'note'))
$$;

create or replace function public.parts_cad_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  now_print text;
begin
  -- Released again, taken back, or a new STEP came in: compare from the new shape on.
  if new.released_at is distinct from old.released_at or new.sig is distinct from old.sig then
    new.cad_print := null; new.cad_changed_at := null; new.cad_change := null;
  end if;
  if new.cad_changed_at is not null and old.status = 'todo' and new.status in ('doing', 'done') then
    raise exception '% changed in Onshape after it was released, so its drawing is out of date. Ask the subsystem lead before making it.', new.part_no;
  end if;

  if new.changed and (not old.changed or new.sig is distinct from old.sig) then new.changed_at := now(); end if;

  -- The maker is never blocked: a part that changed while it was made waits for the CAD lead.
  if old.status = 'doing' and new.status = 'done' and ((new.changed and new.changed_at >= old.started_at) or new.cad_changed_at is not null) then
    new.status := 'doing';
    new.clearance_at := coalesce(old.clearance_at, now());
  elsif new.clearance_at is not null and old.clearance_at is not null and new.status = 'doing' and not new.changed and new.cad_changed_at is null then
    -- The lead said the made one is fine.
    new.status := 'done';
    new.done_at := now();
  end if;
  if new.status <> 'doing' then new.clearance_at := null; end if;

  if new.released_at is not null or old.released_at is not null then
    now_print := public.part_print(new);
    if old.revision_print is null and old.released_at is not null then new.revision_print := public.part_print(old); end if;
    if new.released_at is not null then
      if new.revision_print is not null and new.revision_print <> now_print then new.revision := old.revision + 1; end if;
      new.revision_print := now_print;
    end if;
  end if;
  return new;
end $$;

-- Tells the CAD lead that a part waits, and the maker what was decided.
create or replace function public.parts_clearance_tell() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  link text := '/manufacturing/p/' || new.id;
  nm text := new.part_no || ' ' || coalesce(new.shown_name, new.name);
begin
  if old.clearance_at is null and new.clearance_at is not null then
    insert into public.notifications (user_id, kind, text, link)
    select distinct u, 'clearance', nm || ' is made and waits for your clearance: the CAD changed on the way', link
    from (select lead_id as u from public.subsystems where id = new.subsystem_id union select new.released_by) x where u is not null;
  elsif old.clearance_at is not null and new.clearance_at is null and new.status in ('done', 'todo') then
    insert into public.notifications (user_id, kind, text, link)
    select distinct u, 'clearance', case when new.status = 'done' then nm || ' is cleared and done' else nm || ' has to be made again: the CAD changed' end, link
    from (select new.maker_id as u union select new.assignee_id) x where u is not null and u is distinct from auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists parts_clearance_tell on public.parts;
create trigger parts_clearance_tell after update on public.parts for each row
  when (old.clearance_at is distinct from new.clearance_at) execute function public.parts_clearance_tell();
revoke all on function public.parts_clearance_tell() from public, anon, authenticated;
