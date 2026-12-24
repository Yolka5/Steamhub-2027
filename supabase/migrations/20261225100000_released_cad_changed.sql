-- A released part whose CAD really changed (ONSHAPE.md, "Released parts that change").
-- Safe before the code: it adds columns, and a check that does nothing until a sync marks a part.

-- Where the part's shape is read from, as the last sync saw it.
alter table public.parts add column if not exists os_source jsonb;
-- { base, seen }: the shape when it was released, and the last one people were told about.
alter table public.parts add column if not exists cad_print jsonb;
alter table public.parts add column if not exists cad_changed_at timestamptz;
alter table public.parts add column if not exists cad_change text;

create or replace function public.parts_cad_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Released again, taken back, or a new STEP came in: compare from the new shape on.
  if new.released_at is distinct from old.released_at or new.sig is distinct from old.sig then
    new.cad_print := null; new.cad_changed_at := null; new.cad_change := null;
  end if;
  if new.cad_changed_at is not null and old.status = 'todo' and new.status in ('doing', 'done') then
    raise exception '% changed in Onshape after it was released, so its drawing is out of date. Ask the subsystem lead before making it.', new.part_no;
  end if;
  return new;
end $$;
drop trigger if exists parts_cad_guard on public.parts;
create trigger parts_cad_guard before update on public.parts for each row execute function public.parts_cad_guard();
