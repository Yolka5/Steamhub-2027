-- Call to pit, louder (PIT.md): pit people are picked on People like CAD people, a call goes to a
-- list of people, and each of them answers for themselves. Only adds: open older copies keep working.

alter table public.profiles add column if not exists pit boolean not null default false;
-- Members read profiles column by column (emails stay out), so the new mark needs its own grant.
grant select (pit) on public.profiles to authenticated;

alter table public.pit_calls add column if not exists to_users uuid[];
-- { "<user id>": { "name": "Omer Katz", "coming": true, "at": "…" } }
alter table public.pit_calls add column if not exists acks jsonb not null default '{}';

-- One person's answer. In the database so two answers at the same moment both stay, and it marks
-- their notification read, which is what stops their phone ringing.
create or replace function public.pit_answer(p_call uuid, p_coming boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  who text;
begin
  if not public.is_member() then raise exception 'Members only'; end if;
  select name into who from public.profiles where id = auth.uid();
  update public.pit_calls
     set acks = acks || jsonb_build_object(auth.uid()::text, jsonb_build_object('name', who, 'coming', p_coming, 'at', now())),
         ack_name = case when p_coming then coalesce(ack_name, who) else ack_name end,
         ack_at = case when p_coming then coalesce(ack_at, now()) else ack_at end
   where id = p_call;
  update public.notifications set read_at = now()
   where user_id = auth.uid() and kind = 'pit-call' and link = '/pit?call=' || p_call and read_at is null;
end $$;
revoke all on function public.pit_answer(uuid, boolean) from public, anon;
grant execute on function public.pit_answer(uuid, boolean) to authenticated;

-- Whose phone can ring: only who has notifications on, never the addresses themselves.
create or replace function public.pit_phones() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct user_id from public.push_subscriptions where public.is_member()
$$;
revoke all on function public.pit_phones() from public, anon;
grant execute on function public.pit_phones() to authenticated;
