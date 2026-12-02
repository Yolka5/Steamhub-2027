-- Exact SQL as recorded on live (2026-11-02).
-- The team's shared robot for the motor and gearbox calculator. One row per robot design;
-- 'main' is the real robot. The whole design is one JSON document, so it saves atomically.
create table public.calc_robots (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  updated_by_name text
);

alter table public.calc_robots enable row level security;
create policy "read robots" on public.calc_robots for select using (true);
create policy "add robots" on public.calc_robots for insert to authenticated with check (true);
create policy "edit robots" on public.calc_robots for update to authenticated using (true) with check (true);

create trigger calc_robots_touch before update on public.calc_robots
for each row execute function public.touch_updated_at();

alter publication supabase_realtime add table public.calc_robots;
