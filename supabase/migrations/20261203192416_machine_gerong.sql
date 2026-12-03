-- The Gerong joins the machines a part can be made on.
alter table public.parts drop constraint if exists parts_machine_check;
alter table public.parts add constraint parts_machine_check check (machine in ('CNC', 'Lathe', 'Mill', '3D print', 'Gerong', 'Bought'));
