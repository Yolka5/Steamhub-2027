-- The CAD list (CHANGES.md, "Next: the CAD list"): where each review came from, who a change is
-- for, and whether the CAD shows it done. Only adds: the site that's live keeps working.

-- Where the list came from.
alter table public.change_reviews add column if not exists source text not null default 'review';
alter table public.change_reviews drop constraint if exists change_reviews_source_check;
alter table public.change_reviews add constraint change_reviews_source_check
  check (source in ('review', 'meeting', 'workshop', 'test', 'competition'));
-- Reviews that came from a meeting's doc.
update public.change_reviews set source = 'meeting' where doc_key is not null and source = 'review';

alter table public.changes add column if not exists assignee_id uuid references public.profiles on delete set null;
-- The part as it was when the change was written, to see later what moved in the CAD.
alter table public.changes add column if not exists baseline jsonb;
-- What someone (or their Claude, looking at Onshape) found. It never ticks the change.
alter table public.changes add column if not exists check_state text;
alter table public.changes drop constraint if exists changes_check_state_check;
alter table public.changes add constraint changes_check_state_check
  check (check_state in ('done', 'not_yet', 'unsure'));
alter table public.changes add column if not exists check_note text;
alter table public.changes add column if not exists check_by uuid references public.profiles on delete set null;
alter table public.changes add column if not exists check_at timestamptz;
create index if not exists changes_assignee on public.changes (assignee_id) where assignee_id is not null;

-- CAD people: they get the whole CAD list on Home. The admin sets it on People.
alter table public.profiles add column if not exists cad boolean not null default false;

create or replace function public.changes_baseline() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.part_id is null then
    new.baseline := null;
  elsif tg_op = 'INSERT' or new.part_id is distinct from old.part_id or new.text is distinct from old.text and new.baseline is null then
    select jsonb_build_object('material', p.material, 'size', to_jsonb(p.size), 'qty', p.qty, 'sig', p.sig,
                              'mass', p.os_mass_g, 'status', p.status, 'at', now())
      into new.baseline from public.parts p where p.id = new.part_id;
  end if;
  return new;
end $$;
revoke all on function public.changes_baseline() from public, anon, authenticated;
drop trigger if exists changes_baseline on public.changes;
create trigger changes_baseline before insert or update of part_id, text on public.changes
  for each row execute function public.changes_baseline();
