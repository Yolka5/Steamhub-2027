-- Our competitions, from The Blue Alliance: what Home counts down to after kickoff, and when people
-- can be called to the pit. Only the pit-data function writes it, whenever somebody's app asks.

create table if not exists public.team_events (
  key text primary key,
  name text not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  checked_at timestamptz not null default now()
);
alter table public.team_events enable row level security;
drop policy if exists "members read team_events" on public.team_events;
create policy "members read team_events" on public.team_events for select to authenticated using (public.is_member());
revoke insert, update, delete, truncate on public.team_events from anon, authenticated;

insert into public.team_events (key, name, starts_on, ends_on) values
  ('2027isde1', 'ISR District Event #1', '2027-02-28', '2027-03-02'),
  ('2027isde5', 'ISR District Event #5', '2027-03-16', '2027-03-18')
on conflict (key) do nothing;

-- Calls to the pit ring people's phones, so they only work from the day before a competition until
-- the day after it. Checked here, so an old open page or a copied request can't get around it.
create or replace function public.pit_calls_window() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  if not exists (select 1 from public.team_events where today between starts_on - 1 and ends_on + 1) then
    raise exception 'People can be called to the pit from the day before a competition until the day after it.';
  end if;
  return new;
end $$;
revoke execute on function public.pit_calls_window() from public, anon, authenticated;
drop trigger if exists pit_calls_window on public.pit_calls;
create trigger pit_calls_window before insert on public.pit_calls for each row execute function public.pit_calls_window();
