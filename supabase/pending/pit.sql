-- The Pit section (PIT.md): the team's shared pit data. Event data itself is never stored: it comes
-- live from The Blue Alliance, Statbotics and Nexus through the pit-data edge function.
-- NOT APPLIED YET. Apply through Supabase's apply-migration (MCP or `supabase db push`), then move
-- this file into supabase/migrations under the version the database records (see README).

-- One row: the event we're at, our team number, and the shared lists.
create table public.pit_config (
  id int primary key default 1 check (id = 1),
  event_key text not null default '',
  team int not null default 1577,
  checklist text[] not null default array[
    'Battery in and strapped down',
    'Bumpers on, right colour',
    'Radio powered and linked',
    'Latest code deployed',
    'Every mechanism tested in the pit',
    'Swerve modules and bolts checked',
    'Spare battery and tools packed for queue'
  ],
  charge_min int not null default 45 check (charge_min between 5 and 240),
  queue_lead int not null default 20 check (queue_lead between 0 and 90),
  updated_at timestamptz not null default now()
);
insert into public.pit_config default values;

-- Batteries outlive events, so they aren't keyed by one. Readings and uses are short lists kept
-- on the row (the last 30 readings), written whole by the app.
create table public.pit_batteries (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 20),
  notes text not null default '',
  status text not null default 'ready' check (status in ('robot', 'ready', 'charging', 'resting', 'retired')),
  since timestamptz not null default now(),
  readings jsonb not null default '[]',
  uses jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- The pre-match checklist for each of our matches: which items are ticked, by whom, and the battery.
create table public.pit_checks (
  event_key text not null,
  match_key text not null,
  items jsonb not null default '{}',
  battery uuid references public.pit_batteries on delete set null,
  updated_at timestamptz not null default now(),
  primary key (event_key, match_key)
);

create table public.pit_debriefs (
  event_key text not null,
  match_key text not null,
  rating smallint check (rating between 1 and 5),
  worked text not null default '',
  broke text not null default '',
  driver text not null default '',
  by_name text not null default '',
  updated_at timestamptz not null default now(),
  primary key (event_key, match_key)
);

-- Scouting notes on other teams, per event.
create table public.pit_notes (
  event_key text not null,
  team int not null,
  text text not null default '',
  by_name text not null default '',
  updated_at timestamptz not null default now(),
  primary key (event_key, team)
);

-- Pits we set or fixed by hand. The Nexus pit map fills in the rest.
create table public.pit_pits (
  event_key text not null,
  team int not null,
  pit text,
  by_name text not null default '',
  updated_at timestamptz not null default now(),
  primary key (event_key, team)
);

-- A photo of the printed pit map, shrunk on the phone to a small JPEG data URL.
create table public.pit_maps (
  event_key text primary key,
  image text not null check (length(image) < 1500000),
  by_name text not null default '',
  updated_at timestamptz not null default now()
);

-- Call to pit. The app also puts a notification in the bell of whoever is called, which the
-- notify_push trigger sends to their phone. to_user null calls everyone.
create table public.pit_calls (
  id uuid primary key default gen_random_uuid(),
  event_key text not null default '',
  to_user uuid references public.profiles on delete cascade,
  to_name text not null default 'Everyone',
  reason text not null default '',
  by_user uuid references public.profiles on delete set null default auth.uid(),
  by_name text not null default '',
  created_at timestamptz not null default now(),
  ack_name text,
  ack_at timestamptz,
  done boolean not null default false
);
create index pit_calls_recent on public.pit_calls (created_at desc);

alter table public.pit_config enable row level security;
alter table public.pit_batteries enable row level security;
alter table public.pit_checks enable row level security;
alter table public.pit_debriefs enable row level security;
alter table public.pit_notes enable row level security;
alter table public.pit_pits enable row level security;
alter table public.pit_maps enable row level security;
alter table public.pit_calls enable row level security;

create policy "members read pit_config" on public.pit_config for select to authenticated using (public.is_member());
create policy "members edit pit_config" on public.pit_config for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_batteries" on public.pit_batteries for all to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_checks" on public.pit_checks for all to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_debriefs" on public.pit_debriefs for all to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_notes" on public.pit_notes for all to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_pits" on public.pit_pits for all to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_maps" on public.pit_maps for all to authenticated using (public.is_member()) with check (public.is_member());
create policy "members all pit_calls" on public.pit_calls for all to authenticated using (public.is_member()) with check (public.is_member());

alter publication supabase_realtime add table public.pit_config;
alter publication supabase_realtime add table public.pit_batteries;
alter publication supabase_realtime add table public.pit_checks;
alter publication supabase_realtime add table public.pit_debriefs;
alter publication supabase_realtime add table public.pit_notes;
alter publication supabase_realtime add table public.pit_pits;
alter publication supabase_realtime add table public.pit_maps;
alter publication supabase_realtime add table public.pit_calls;
