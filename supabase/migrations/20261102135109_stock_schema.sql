-- Stock (PLAN.md): materials, locations, pieces and their history, the photo bucket.
-- Applied on live on 2026-11-02 and recorded there; this file is its exact SQL, added on
-- 2026-12-02 so the repo's migrations match the live database's history.
create table public.materials (
  name text primary key,
  density numeric not null,
  sort int not null default 100
);

create table public.locations (
  name text primary key,
  sort int not null default 100
);

-- One row per physical piece. Dimensions in mm.
-- round_tube: a = OD, inner_d = ID, wall = (a - inner_d) / 2
-- round_rod / hex: a = OD or across flats
-- rect_tube: a = width, b = height, wall
-- angle: a, b = legs, wall = thickness
-- flat: a = width, wall = thickness
create table public.pieces (
  id text primary key,
  kind text not null check (kind in ('round_tube','round_rod','rect_tube','angle','flat','hex','other')),
  material text references public.materials(name) on update cascade,
  a numeric,
  b numeric,
  wall numeric,
  inner_d numeric,
  length numeric not null check (length > 0),
  location text,
  status text not null default 'available' check (status in ('available','reserved','used')),
  reserved_by uuid references auth.users(id),
  reserved_by_name text,
  reserved_for text,
  planned_length numeric,
  reserved_at timestamptz,
  photo_url text,
  notes text,
  created_at timestamptz not null default now(),
  created_by_name text,
  updated_at timestamptz not null default now()
);

create index pieces_status_kind on public.pieces (status, kind);

create table public.piece_events (
  id bigint generated always as identity primary key,
  piece_id text not null references public.pieces(id) on delete cascade,
  action text not null,
  by_id uuid references auth.users(id),
  by_name text,
  at timestamptz not null default now(),
  details jsonb
);

create index piece_events_piece on public.piece_events (piece_id, at desc);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger pieces_touch before update on public.pieces
for each row execute function public.touch_updated_at();

-- Next free ID for a prefix, like TB-082.
create or replace function public.next_piece_id(prefix text) returns text
language sql stable set search_path = '' as $$
  select prefix || '-' || lpad((coalesce(max(substring(id from '\d+$')::int), 0) + 1)::text, 3, '0')
  from public.pieces where id like prefix || '-%';
$$;

alter table public.materials enable row level security;
alter table public.locations enable row level security;
alter table public.pieces enable row level security;
alter table public.piece_events enable row level security;

create policy "read materials" on public.materials for select using (true);
create policy "edit materials" on public.materials for all to authenticated using (true) with check (true);
create policy "read locations" on public.locations for select using (true);
create policy "edit locations" on public.locations for all to authenticated using (true) with check (true);
create policy "read pieces" on public.pieces for select using (true);
create policy "add pieces" on public.pieces for insert to authenticated with check (true);
create policy "edit pieces" on public.pieces for update to authenticated using (true) with check (true);
create policy "delete pieces" on public.pieces for delete to authenticated using (true);
create policy "read events" on public.piece_events for select using (true);
create policy "add events" on public.piece_events for insert to authenticated with check (by_id = auth.uid());

insert into storage.buckets (id, name, public) values ('photos', 'photos', true);
create policy "upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos');
create policy "replace photos" on storage.objects for update to authenticated using (bucket_id = 'photos');
