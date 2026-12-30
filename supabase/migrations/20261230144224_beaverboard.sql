-- BeaverBoard (BEAVERBOARD.md): boards, what's on them, their files and their live channels. New things only; nothing existing is changed.
-- Access is decided here, never on screen: a project is open to every member unless its owner turns it private.
-- Admins get no exception.

-- One row per board. A project is a board with no parent: project = id. f holds its fields, s the stamp of each
-- (src/beaver/model.ts). On a project, f also says who can open it: open (false is private) and p:<person> = role.
create table public.bb_boards (
  id text primary key check (id ~ '^[0-9a-z]{8,40}$'),
  project text not null references public.bb_boards (id) on delete cascade,
  owner uuid not null references public.profiles (id),
  f jsonb not null default '{}' check (pg_column_size(f) < 40000),
  s jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create index bb_boards_project on public.bb_boards (project);

-- One row per card, arrow, drawing or comment.
create table public.bb_things (
  board text not null references public.bb_boards (id) on delete cascade,
  id text not null check (id ~ '^[0-9a-z]{1,40}$'),
  kind text not null check (kind ~ '^[a-z]{1,20}$'),
  f jsonb not null default '{}',
  s jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (board, id)
);

-- Who changed what, for version history. Someone typing in one card is one row per two minutes.
create table public.bb_log (
  n bigint generated always as identity primary key,
  board text not null references public.bb_boards (id) on delete cascade,
  thing text not null,
  who uuid not null,
  f jsonb not null,
  at timestamptz not null default now()
);
create index bb_log_thing on public.bb_log (board, thing, n desc);

-- owner, editor, commenter, viewer, or null: no access.
create function public.bb_role(b text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not public.is_member() then null
    when j.owner = auth.uid() then 'owner'
    when j.f -> 'open' is distinct from 'false'::jsonb then 'editor'
    when j.f ->> ('p:' || auth.uid()) in ('editor', 'commenter', 'viewer') then j.f ->> ('p:' || auth.uid())
  end
  from public.bb_boards x join public.bb_boards j on j.id = x.project where x.id = b
$$;

alter table public.bb_boards enable row level security;
alter table public.bb_things enable row level security;
alter table public.bb_log enable row level security;
-- Read only from here. The two ways to write are bb_shelf and bb_apply.
create policy bb_boards_read on public.bb_boards for select to authenticated using (public.bb_role(id) is not null);
create policy bb_things_read on public.bb_things for select to authenticated using (public.bb_role(board) is not null);
create policy bb_log_read on public.bb_log for select to authenticated using (public.bb_role(board) is not null);

-- Every thing on a board, asking who you are once instead of once per row.
create function public.bb_read(b text) returns setof public.bb_things
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.bb_role(b) is null then
    raise exception 'You can''t open this board' using errcode = '42501';
  end if;
  return query select * from public.bb_things x where x.board = b order by x.id;
end $$;

-- Refuses anything that isn't [{ id, kind, f, at }], or comes from a clock far ahead (it would win every argument).
create function public.bb_check(ops jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare
  op jsonb;
  -- Stamps are milliseconds in base 36, nine digits
  latest text := '';
  ms bigint := (extract(epoch from now()) * 1000)::bigint + 600000;
begin
  if ops is null or jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 500 or pg_column_size(ops) > 2000000 then
    raise exception 'Too much at once' using errcode = '22023';
  end if;
  while ms > 0 loop
    latest := substr('0123456789abcdefghijklmnopqrstuvwxyz', (ms % 36)::int + 1, 1) || latest;
    ms := ms / 36;
  end loop;
  latest := lpad(latest, 9, '0');
  for op in select value from jsonb_array_elements(ops) loop
    if op ->> 'at' is null or op ->> 'at' !~ '^[0-9a-z]{9}\.[0-9a-z-]{1,40}$' or op ->> 'id' is null or op ->> 'kind' is null
       or jsonb_typeof(op -> 'f') is distinct from 'object' then
      raise exception 'Not a change' using errcode = '22023';
    end if;
    if left(op ->> 'at', 9) collate "C" > latest collate "C" then
      raise exception 'This device''s clock is ahead' using errcode = '22008';
    end if;
  end loop;
end $$;

-- The fields of a change that are newer than what's there. The newest stamp wins, the same rule as on screen,
-- so sending something twice or late is harmless.
create function public.bb_won(s jsonb, f jsonb, at text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}') from jsonb_each(f) e
  where s ->> e.key is null or (s ->> e.key) collate "C" < at collate "C"
$$;
create function public.bb_stamps(f jsonb, at text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, at), '{}') from jsonb_object_keys(f) k
$$;

-- Changes on a board.
create function public.bb_apply(b text, ops jsonb) returns setof public.bb_things
language plpgsql security definer set search_path = '' as $$
declare
  op jsonb;
  t public.bb_things;
  won jsonb;
  me text := auth.uid()::text;
  r text := public.bb_role(b);
begin
  if coalesce(r, 'viewer') = 'viewer' then
    raise exception 'You can''t change this board' using errcode = '42501';
  end if;
  perform public.bb_check(ops);
  -- Always in the same order, so two batches can't wait for each other
  for op in select o.value from jsonb_array_elements(ops) with ordinality o (value, i) order by o.value ->> 'id', o.i loop
    if r = 'commenter' and op ->> 'kind' <> 'comment' then
      raise exception 'You can only comment here' using errcode = '42501';
    end if;
    insert into public.bb_things (board, id, kind) values (b, op ->> 'id', op ->> 'kind') on conflict do nothing;
    select * into t from public.bb_things x where x.board = b and x.id = op ->> 'id' for update;
    if t.kind <> op ->> 'kind' then
      raise exception 'Not a change' using errcode = '22023';
    end if;
    won := public.bb_won(t.s, op -> 'f', op ->> 'at');
    continue when won = '{}';
    if t.kind = 'comment' then
      if t.f ->> 'by' is null then
        -- New: signed by whoever is really writing it
        if won ->> 'by' is distinct from me then
          raise exception 'A comment is signed by its writer' using errcode = '42501';
        end if;
      elsif (won ? 'by' and won ->> 'by' is distinct from t.f ->> 'by')
        or (t.f ->> 'by' <> me and exists (select 1 from jsonb_object_keys(won) k
              where k <> 'done' and k <> 'by' and not (r in ('owner', 'editor') and k in ('gone', 'x', 'y', 'z', 'on')))) then
        raise exception 'That comment is someone else''s' using errcode = '42501';
      end if;
    end if;
    if pg_column_size(t.f) + pg_column_size(won) > 1000000 then
      raise exception 'That card is too big' using errcode = '22023';
    end if;
    update public.bb_things x set f = x.f || won, s = x.s || public.bb_stamps(won, op ->> 'at'), updated_at = now()
      where x.board = b and x.id = t.id;
    update public.bb_log l set f = l.f || won
      where l.n = (select z.n from public.bb_log z where z.board = b and z.thing = t.id order by z.n desc limit 1)
        and l.who = auth.uid() and l.at > now() - interval '2 minutes';
    if not found then
      insert into public.bb_log (board, thing, who, f) values (b, t.id, auth.uid(), won);
    end if;
  end loop;
  -- The database tells everyone, so a change on screen is always one that was allowed and saved
  perform realtime.send(case when octet_length(ops::text) < 200000 then jsonb_build_object('ops', ops) else '{"big": true}'::jsonb end, 'ops', 'bb:' || b, true);
  return query select x.* from public.bb_things x
    where x.board = b and x.id in (select o ->> 'id' from jsonb_array_elements(ops) o);
end $$;

-- Boards themselves: making, naming, moving, removing, and who can open them.
create function public.bb_shelf(ops jsonb) returns setof public.bb_boards
language plpgsql security definer set search_path = '' as $$
declare
  op jsonb;
  t public.bb_boards;
  j public.bb_boards;
  up public.bb_boards;
  won jsonb;
  r text;
  tell boolean := false;
  kept jsonb;
begin
  if not public.is_member() then
    raise exception 'You can''t change this' using errcode = '42501';
  end if;
  perform public.bb_check(ops);
  -- One at a time: a board can't move while another moves above it
  perform pg_advisory_xact_lock(hashtext('bb_shelf'));
  for op in select o.value from jsonb_array_elements(ops) with ordinality o (value, i) order by o.i loop
    select * into t from public.bb_boards x where x.id = op ->> 'id' for update;
    if not found then
      if op -> 'f' ->> 'parent' is null then
        insert into public.bb_boards (id, project, owner) values (op ->> 'id', op ->> 'id', auth.uid()) returning * into t;
      else
        select * into up from public.bb_boards x where x.id = op -> 'f' ->> 'parent';
        if not found or coalesce(public.bb_role(up.id), '') not in ('owner', 'editor') then
          raise exception 'You can''t add a board there' using errcode = '42501';
        end if;
        insert into public.bb_boards (id, project, owner) values (op ->> 'id', up.project, auth.uid()) returning * into t;
      end if;
    end if;
    r := public.bb_role(t.id);
    if coalesce(r, '') not in ('owner', 'editor') then
      raise exception 'You can''t change this board' using errcode = '42501';
    end if;
    won := public.bb_won(t.s, op -> 'f', op ->> 'at');
    continue when won = '{}';
    if exists (select 1 from jsonb_each(won) e where e.key = 'open' or e.key like 'p:%') then
      if t.id <> t.project or r <> 'owner'
        or jsonb_typeof(coalesce(won -> 'open', 'true')) <> 'boolean'
        or exists (select 1 from jsonb_each(won) e where e.key like 'p:%'
             and (e.key !~ '^p:[0-9a-f-]{36}$' or not (e.value = 'null' or e.value in ('"editor"', '"commenter"', '"viewer"')))) then
        raise exception 'Only the owner decides who can open it' using errcode = '42501';
      end if;
    end if;
    if r <> 'owner' and (won ? 'gone' or (won ? 'out' and t.id = t.project)) and t.f <> '{}' then
      raise exception 'Only the owner can remove a project' using errcode = '42501';
    end if;
    if won ? 'parent' and t.f ? 'parent' and won ->> 'parent' is distinct from t.f ->> 'parent' then
      if won ->> 'parent' is null then
        -- On its own now. Out of a private project it keeps that project's owner and people, so nothing private
        -- opens up. Out of an open one it belongs to whoever made it.
        select * into j from public.bb_boards x where x.id = t.project;
        select coalesce(jsonb_object_agg(e.key, e.value), '{}') into kept from jsonb_each(j.f) e where e.key = 'open' or e.key like 'p:%';
        won := kept || won;
        if j.f -> 'open' = 'false'::jsonb then
          update public.bb_boards x set owner = j.owner where x.id = t.id;
        end if;
        up := null;
      else
        select * into up from public.bb_boards x where x.id = won ->> 'parent';
        if not found or coalesce(public.bb_role(up.id), '') not in ('owner', 'editor') or (t.id = t.project and r <> 'owner')
          or exists (with recursive above as (select x.id, x.f ->> 'parent' p from public.bb_boards x where x.id = up.id
                       union select x.id, x.f ->> 'parent' from public.bb_boards x join above on x.id = above.p)
                     select 1 from above where above.id = t.id) then
          raise exception 'It can''t go there' using errcode = '42501';
        end if;
      end if;
      update public.bb_boards x set project = coalesce(up.project, t.id) where x.id in (
        with recursive under as (select t.id as id union select x2.id from public.bb_boards x2 join under on x2.f ->> 'parent' = under.id)
        select id from under);
    end if;
    update public.bb_boards x set f = x.f || won, s = x.s || public.bb_stamps(won, op ->> 'at'), updated_at = now() where x.id = t.id;
    -- The number of cards on a board changes all the time and can wait
    tell := tell or exists (select 1 from jsonb_object_keys(won) k where k <> 'n');
  end loop;
  -- Only that something changed. Everyone asks again, and gets what they may see.
  if tell then
    perform realtime.send('{"changed": true}', 'shelf', 'bb:shelf', true);
  end if;
  return query select x.* from public.bb_boards x where x.id in (select o ->> 'id' from jsonb_array_elements(ops) o);
end $$;

-- Live channels. bb:<board> carries saved changes and only the database speaks on it. bb:<board>:here carries
-- cursors and who's there. bb:shelf says that some board changed, not which.
create function public.bb_hears(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when topic = 'bb:shelf' then public.is_member()
    when topic ~ '^bb:[0-9a-z]{8,40}(:here)?$' then public.bb_role(split_part(topic, ':', 2)) is not null
    else false end
$$;
create policy bb_live_hear on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence') and public.bb_hears((select realtime.topic())));
create policy bb_live_send on realtime.messages for insert to authenticated
  with check (extension in ('broadcast', 'presence') and (select realtime.topic()) like 'bb:%:here' and public.bb_hears((select realtime.topic())));

-- Pictures, recordings and files, in a folder per board: <board>/<file>. 25 MB each.
insert into storage.buckets (id, name, public, file_size_limit) values ('boards', 'boards', false, 26214400) on conflict (id) do nothing;
create policy bb_files_read on storage.objects for select to authenticated
  using (bucket_id = 'boards' and public.bb_role(split_part(name, '/', 1)) is not null);
create policy bb_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'boards' and public.bb_role(split_part(name, '/', 1)) in ('owner', 'editor'));
create policy bb_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'boards' and public.bb_role(split_part(name, '/', 1)) in ('owner', 'editor'));

revoke all on function public.bb_role(text), public.bb_read(text), public.bb_apply(text, jsonb), public.bb_shelf(jsonb), public.bb_hears(text),
  public.bb_check(jsonb), public.bb_won(jsonb, jsonb, text), public.bb_stamps(jsonb, text) from public, anon, authenticated;
grant execute on function public.bb_role(text), public.bb_read(text), public.bb_apply(text, jsonb), public.bb_shelf(jsonb), public.bb_hears(text) to authenticated;
revoke all on public.bb_boards, public.bb_things, public.bb_log from anon;
revoke insert, update, delete, truncate, references, trigger on public.bb_boards, public.bb_things, public.bb_log from authenticated;
