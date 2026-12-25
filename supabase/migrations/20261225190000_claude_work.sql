-- Every Claude feature runs on people's own Claude, not the paid API (CLAUDE_IN_STEAMHUB.md).
-- Safe to run before the code, except the last block: that one switches cron to the new function,
-- so run it once claude-work is deployed.

-- One job for one person's Claude. Only the claude-work and steamlab-recap functions write here.
create table if not exists public.claude_work (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('recap', 'rejects', 'meeting', 'bought', 'ask')),
  -- What Claude gets: { how, text, image?, schema }. Emptied when it's done.
  input jsonb not null,
  -- What Steamhub needs to save the answer.
  ctx jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'working', 'done', 'error')),
  result jsonb,
  error text,
  url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists claude_work_queue on public.claude_work (user_id, created_at) where status in ('queued', 'working');
drop trigger if exists claude_work_touch on public.claude_work;
create trigger claude_work_touch before update on public.claude_work for each row execute function public.touch_updated_at();
alter table public.claude_work enable row level security;
drop policy if exists "own claude work" on public.claude_work;
create policy "own claude work" on public.claude_work for select to authenticated using (user_id = auth.uid());

-- A chat that waits for the next job, and one that was just started, so jobs don't open a chat each.
alter table public.claude_tasks add column if not exists listening_at timestamptz;
alter table public.claude_tasks add column if not exists starting_at timestamptz;

-- ===== The switch =====
-- The recap tries again every hour until 04:00 UTC, because someone's own Claude can be out of usage.
select cron.unschedule('steamlab-recap') where exists (select 1 from cron.job where jobname = 'steamlab-recap');
select cron.schedule('steamlab-recap', '0 0-4 * * *', 'select public.steamlab_run()');

create or replace function public.claude_rejects_run() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.parts
    where rejected_note is not null and rejected_at is not null and released_at is null
      and rejected_at < now() - interval '10 minutes'
      and (reject_reported_at is null or reject_reported_at < rejected_at)
  ) then
    return;
  end if;
  perform net.http_post(
    url := 'https://pzsxenrkaiolqulgxlcr.supabase.co/functions/v1/claude-work',
    body := '{"feature":"reject_reports"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-claude-key', (select decrypted_secret from vault.decrypted_secrets where name = 'claude_cron' limit 1)
    ),
    timeout_milliseconds := 120000
  );
end $$;
