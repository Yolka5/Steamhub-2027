-- Bearing stock: one row per kind of bearing (bore x OD, flanged or not, round or hex bore), counted.
-- Sizes in mm. size_text keeps how the team writes it ('3/8" x 7/8"'). Shown in Stock under Bearings.
create table if not exists public.bearings (
  id uuid primary key default gen_random_uuid(),
  name text,
  size_text text,
  bore numeric not null check (bore > 0),
  od numeric not null check (od > 0),
  width numeric check (width > 0),
  flanged boolean not null default false,
  flange_od numeric check (flange_od > 0),
  flange_width numeric check (flange_width > 0),
  hex boolean not null default false,
  qty integer not null default 0 check (qty >= 0),
  min_qty integer not null default 4 check (min_qty >= 0),
  photo_url text,
  notes text,
  updated_by uuid,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists bearings_size on public.bearings (bore, od);
alter table public.bearings enable row level security;
drop policy if exists "members all bearings" on public.bearings;
create policy "members all bearings" on public.bearings for all to authenticated using (public.is_member()) with check (public.is_member());
alter publication supabase_realtime add table public.bearings;
