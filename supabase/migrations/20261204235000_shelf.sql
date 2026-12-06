-- The COTS shelf (CATALOG.md, phase E): counted bought things that aren't bearings (those have
-- their own table). One row per catalog item, or a custom one (a 3D printed pulley, an old item the
-- vendors stopped selling). Got it on a bought part takes from here; the wishlist's Arrived adds.

create table if not exists public.shelf_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('wheel', 'belt', 'pulley', 'sprocket', 'pinion', 'gear', 'motor', 'maxplanetary', 'other')),
  cots_key text unique references public.cots_items (key) on delete set null,
  -- For custom rows, and kept for catalog rows so the shelf reads well even if the vendor drops it.
  name text not null,
  -- What the picker and the drawing read: teeth, width_mm, bore, dia_in, type, color, pitch, length_mm...
  specs jsonb not null default '{}',
  printed boolean not null default false,
  qty integer not null default 0 check (qty >= 0),
  min_qty integer not null default 0 check (min_qty >= 0),
  notes text,
  updated_by uuid references public.profiles on delete set null,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.shelf_items enable row level security;
create policy "members read shelf" on public.shelf_items for select to authenticated using (public.is_member());
create policy "members add shelf" on public.shelf_items for insert to authenticated with check (public.is_member());
create policy "members update shelf" on public.shelf_items for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "admin deletes shelf" on public.shelf_items for delete to authenticated using (public.is_admin());
alter publication supabase_realtime add table public.shelf_items;

-- Every change of a count, with why: so Got it can be undone and the shelf has a history.
create table if not exists public.shelf_moves (
  id bigint generated always as identity primary key,
  shelf_id uuid not null references public.shelf_items on delete cascade,
  delta integer not null,
  reason text not null check (reason in ('count', 'took', 'returned', 'arrived', 'added')),
  part_id uuid references public.parts on delete set null,
  subsystem_id uuid references public.subsystems on delete set null,
  wish_id uuid references public.wishlist on delete set null,
  by_id uuid references public.profiles on delete set null,
  by_name text,
  at timestamptz not null default now()
);
create index if not exists shelf_moves_part on public.shelf_moves (part_id);
alter table public.shelf_moves enable row level security;
create policy "members read shelf moves" on public.shelf_moves for select to authenticated using (public.is_member());
create policy "members add shelf moves" on public.shelf_moves for insert to authenticated with check (public.is_member());

-- Change a count by delta (never below 0) and log it. Returns how much really moved.
create or replace function public.shelf_change(p_shelf uuid, p_delta integer, p_reason text, p_part uuid default null, p_sub uuid default null, p_wish uuid default null)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare have integer; moved integer; whoname text;
begin
  select qty into have from public.shelf_items where id = p_shelf for update;
  if have is null then raise exception 'That shelf item is gone'; end if;
  moved := greatest(p_delta, -have);
  if moved = 0 then return 0; end if;
  select name into whoname from public.profiles where id = auth.uid();
  update public.shelf_items set qty = qty + moved, updated_by = auth.uid(), updated_by_name = whoname, updated_at = now() where id = p_shelf;
  insert into public.shelf_moves (shelf_id, delta, reason, part_id, subsystem_id, wish_id, by_id, by_name)
  values (p_shelf, moved, p_reason, p_part, p_sub, p_wish, auth.uid(), whoname);
  return moved;
end $$;

-- Got it on a bought part: take what it needs from the shelf. What's missing goes on the wishlist
-- with the catalog item. Returns { took, short, shelf }.
create or replace function public.shelf_take_for_part(p_part uuid)
returns json
language plpgsql
security invoker
set search_path = public
as $$
declare p record; s record; took integer := 0; short integer := 0; already integer; whoname text; c record;
begin
  select id, qty, subsystem_id, cots_key, name into p from public.parts where id = p_part;
  if p.cots_key is null then return json_build_object('took', 0, 'short', 0, 'shelf', null); end if;
  select * into s from public.shelf_items where cots_key = p.cots_key;
  if s.id is null then return json_build_object('took', 0, 'short', 0, 'shelf', null); end if;
  -- Taken before and not returned (Got it pressed twice): take only the rest.
  select coalesce(-sum(delta), 0) into already from public.shelf_moves where part_id = p.id and reason in ('took', 'returned');
  if p.qty - already > 0 then
    took := -public.shelf_change(s.id, -(p.qty - already), 'took', p.id, p.subsystem_id);
  end if;
  short := greatest(0, p.qty - already - took);
  if short > 0 and not exists (select 1 from public.wishlist where part_id = p.id and status in ('open', 'ordered')) then
    select * into c from public.cots_items where key = p.cots_key;
    select name into whoname from public.profiles where id = auth.uid();
    insert into public.wishlist (item, qty, vendor, link, price, sku, image, cots_key, subsystem_id, part_id, asked_by, asked_by_name)
    values (coalesce(c.title || coalesce(', ' || nullif(c.variant, 'Default Title'), ''), s.name), short, c.vendor, c.url, c.price_usd, c.sku, c.image, p.cots_key, p.subsystem_id, p.id, auth.uid(), whoname);
  end if;
  return json_build_object('took', took + already, 'short', short, 'shelf', s.qty - took);
end $$;

-- Got it undone: what this part took goes back on the shelf.
create or replace function public.shelf_return_for_part(p_part uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare r record; back integer := 0;
begin
  for r in select shelf_id, -sum(delta)::integer as n, max(subsystem_id::text)::uuid as sub from public.shelf_moves where part_id = p_part and reason in ('took', 'returned') group by shelf_id loop
    if r.n > 0 then back := back + public.shelf_change(r.shelf_id, r.n, 'returned', p_part, r.sub); end if;
  end loop;
  return back;
end $$;

grant execute on function public.shelf_change(uuid, integer, text, uuid, uuid, uuid) to authenticated;
grant execute on function public.shelf_take_for_part(uuid) to authenticated;
grant execute on function public.shelf_return_for_part(uuid) to authenticated;
