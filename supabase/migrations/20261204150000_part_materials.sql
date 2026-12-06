-- Part materials the team adds: a name ("Foam", "Bumper") and the thicknesses people have used
-- with it. Built-in kinds (Aluminum, Wood...) live in code; a row with the same name only adds
-- thicknesses to it or hides it. Anyone adds; the admin renames, merges and hides.
create table if not exists public.part_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  thick numeric[] not null default '{}',
  hidden boolean not null default false,
  added_by uuid,
  added_by_name text,
  created_at timestamptz not null default now()
);
create unique index if not exists part_materials_name on public.part_materials (lower(name));
alter table public.part_materials enable row level security;
drop policy if exists "members read part_materials" on public.part_materials;
create policy "members read part_materials" on public.part_materials for select to authenticated using (public.is_member());
drop policy if exists "members add part_materials" on public.part_materials;
create policy "members add part_materials" on public.part_materials for insert to authenticated with check (public.is_member());
drop policy if exists "members update part_materials" on public.part_materials;
create policy "members update part_materials" on public.part_materials for update to authenticated using (public.is_member()) with check (public.is_member());
drop policy if exists "admin delete part_materials" on public.part_materials;
create policy "admin delete part_materials" on public.part_materials for delete to authenticated using (public.is_admin());
alter publication supabase_realtime add table public.part_materials;

-- Renames a material everywhere, or merges it into another: every part whose material is `src`
-- or starts with `src ` ("Foam · 25 mm") gets `dst` in its place. Admin only. Returns the parts changed.
create or replace function public.rename_part_material(src text, dst text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'Only the admin can rename materials'; end if;
  if coalesce(trim(src), '') = '' or coalesce(trim(dst), '') = '' then raise exception 'Both names are needed'; end if;
  update parts set material = trim(dst) || substr(material, length(src) + 1), material_by = 'person'
    where material = src or material like src || ' %';
  get diagnostics n = row_count;
  -- The thicknesses people used go with the name.
  insert into part_materials (name, thick)
    select trim(dst), coalesce((select thick from part_materials where lower(name) = lower(src)), '{}')
    on conflict ((lower(name))) do update set
      thick = array(select distinct x from unnest(part_materials.thick || excluded.thick) x order by 1),
      hidden = false;
  if lower(trim(src)) <> lower(trim(dst)) then delete from part_materials where lower(name) = lower(src); end if;
  return n;
end $$;
revoke all on function public.rename_part_material(text, text) from public, anon;
grant execute on function public.rename_part_material(text, text) to authenticated;
