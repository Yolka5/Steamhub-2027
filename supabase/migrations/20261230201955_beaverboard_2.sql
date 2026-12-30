-- BeaverBoard, second part (BEAVERBOARD.md): deleting a board for good, and finding things on every board at once.
-- New things only; nothing existing is changed.

-- Boards that were deleted for good. A device that still had one can't bring it back.
create table public.bb_deleted (
  id text primary key,
  who uuid not null,
  at timestamptz not null default now()
);
alter table public.bb_deleted enable row level security;
revoke all on public.bb_deleted from anon, authenticated;

create function public.bb_stay_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bb_deleted d where d.id = new.id) then
    raise exception 'This board was deleted' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger bb_stay_deleted before insert on public.bb_boards for each row execute function public.bb_stay_deleted();

-- Deletes a removed board, the boards inside it, everything on them and their history. There's no way back, so
-- it has to be under Removed first. The project's owner can, and so can whoever made the board and all the boards in it.
create function public.bb_delete(b text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.bb_boards;
  r text := public.bb_role(b);
  every text[];
begin
  if coalesce(r, '') not in ('owner', 'editor') then
    raise exception 'You can''t delete this board' using errcode = '42501';
  end if;
  -- The same lock as bb_shelf: nothing moves in or out while it goes
  perform pg_advisory_xact_lock(hashtext('bb_shelf'));
  select * into t from public.bb_boards x where x.id = b;
  if not found then return; end if;
  if t.f -> 'out' is distinct from 'true'::jsonb then
    raise exception 'Remove the board first' using errcode = '42501';
  end if;
  with recursive under as (
    select b as id union select x.id from public.bb_boards x join under on x.f ->> 'parent' = under.id where x.project = t.project
  ) select array_agg(id) into every from under;
  if r <> 'owner' and (t.id = t.project or exists (select 1 from public.bb_boards x where x.id = any (every) and x.owner <> auth.uid())) then
    raise exception 'Only the project''s owner can delete this board' using errcode = '42501';
  end if;
  insert into public.bb_deleted (id, who) select x.id, auth.uid() from public.bb_boards x where x.id = any (every) or x.project = b on conflict do nothing;
  delete from public.bb_boards x where x.id = any (every);
  perform realtime.send('{"changed": true}', 'shelf', 'bb:shelf', true);
end $$;

-- Cards on every board I can open that say this, or that are this part, subsystem, prototype or task.
create function public.bb_find(q text) returns table (board text, id text, kind text, text text)
language plpgsql stable security definer set search_path = '' as $$
declare
  mine text[];
  like_q text := '%' || replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if length(trim(coalesce(q, ''))) < 2 then return; end if;
  -- Who may open what is asked once per board, not once per card
  select array_agg(x.id) into mine from public.bb_boards x
    where x.f -> 'gone' is distinct from 'true'::jsonb and x.f -> 'out' is distinct from 'true'::jsonb and public.bb_role(x.id) is not null;
  return query
    select x.board, x.id, x.kind, left(coalesce(hit.v, x.f ->> 'title', x.f ->> 'text', ''), 160)
    from public.bb_things x
    left join lateral (
      select e.value v from jsonb_each_text(x.f) e
      where (e.key in ('text', 'title', 'note', 'name', 'label', 'url') or e.key like 't:%' or e.key like 'b:%' or e.key like 'c:%') and e.value ilike like_q
      order by e.key = 'title' desc, e.key limit 1
    ) hit on true
    where x.board = any (mine) and x.f -> 'gone' is distinct from 'true'::jsonb
      and (hit.v is not null or x.f ->> 'ref' = trim(q) or exists (select 1 from jsonb_each_text(x.f) k where k.key like 'k:%' and k.value in (trim(q), 'change:' || trim(q))))
    order by x.updated_at desc limit 60;
end $$;

create index bb_log_board on public.bb_log (board, n desc);

revoke all on function public.bb_stay_deleted(), public.bb_delete(text), public.bb_find(text) from public, anon, authenticated;
grant execute on function public.bb_delete(text), public.bb_find(text) to authenticated;
