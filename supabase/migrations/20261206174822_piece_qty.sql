-- Quantity (2026-12-06): one row can be a stack of identical pieces, like 50 spacers of the same size.
-- Reserving one splits it off under its own ID; the stack keeps the rest.
alter table public.pieces add column qty int not null default 1 check (qty >= 1);

-- Takes one piece off a stack: a copy with qty 1 and the next free ID, the stack one less.
-- Returns the new piece's ID, or the same ID when there's only one. Only available stacks split.
create or replace function public.split_piece(src text) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  p public.pieces;
  new_id text;
begin
  select * into p from public.pieces where id = src for update;
  if not found then raise exception 'No piece %', src; end if;
  if p.qty <= 1 then return src; end if;
  if p.status <> 'available' then raise exception '% is %', src, p.status; end if;
  new_id := public.next_piece_id(regexp_replace(src, '-\d+$', ''));
  insert into public.pieces (id, kind, material, a, b, wall, inner_d, length, location, status, photo_url, notes, created_by_name, qty)
  values (new_id, p.kind, p.material, p.a, p.b, p.wall, p.inner_d, p.length, p.location, 'available', p.photo_url, p.notes, p.created_by_name, 1);
  update public.pieces set qty = qty - 1 where id = src;
  return new_id;
end $$;
