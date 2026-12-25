-- The Pit's fix log (PIT.md): what we did to the robot, written down as it happens and not at the
-- end of the day. One line each, for the whole event, with or without a match around it.
create table public.pit_log (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  text text not null check (length(text) between 1 and 1000),
  by_user uuid references public.profiles on delete set null default auth.uid(),
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create index pit_log_event on public.pit_log (event_key, created_at desc);

alter table public.pit_log enable row level security;
create policy "members all pit_log" on public.pit_log for all to authenticated using (public.is_member()) with check (public.is_member());

alter publication supabase_realtime add table public.pit_log;
