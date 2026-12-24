-- Claude in Onshape (ONSHAPE_CLAUDE.md, steps 3 and 4b): what the dock asks for, what Claude does in
-- the open tab, and the reasons people gave ("the notebook").
-- Safe to run before the code is deployed: it only adds tables and one column.
--
-- Everyone shares one Chrome profile, so user_id is the Steamhub account the extension and Claude
-- are signed in with. person_id is who it really is, from the Onshape account signed in to the tab.

alter table public.onshape_accounts add column if not exists onshape_id text;

-- One Claude chat. listening_at says the chat is waiting for the next request right now.
create table if not exists public.cad_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  url text,
  listening_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.cad_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  chat_id uuid references public.cad_chats on delete set null,
  person_id uuid references public.profiles on delete set null,
  person_name text,
  source text not null default 'dock' check (source in ('dock', 'claude')),
  text text not null check (length(trim(text)) between 1 and 4000),
  did text not null,
  -- { wid, eid, doc, tab, folder }
  place jsonb not null default '{}',
  picked jsonb not null default '[]',
  status text not null default 'queued'
    check (status in ('queued', 'working', 'asking', 'done', 'kept', 'undone', 'stopped', 'error')),
  step text,
  question jsonb,
  answer jsonb,
  result text,
  before text,
  after text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cad_jobs_doc on public.cad_jobs (user_id, did, created_at desc);
create index if not exists cad_jobs_queue on public.cad_jobs (chat_id) where status = 'queued';
drop trigger if exists cad_jobs_touch on public.cad_jobs;
create trigger cad_jobs_touch before update on public.cad_jobs for each row execute function public.touch_updated_at();

-- One thing Claude asks the open tab to do. The extension takes it, does it and writes the answer.
create table if not exists public.cad_calls (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.cad_jobs on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  did text not null,
  kind text not null check (kind in ('look', 'edit', 'undo')),
  op text not null,
  args jsonb not null default '{}',
  say text,
  status text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'failed')),
  result jsonb,
  error text,
  -- How to take this edit back. After an undo it holds how to bring it back again.
  undo jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists cad_calls_job on public.cad_calls (job_id, created_at);
create index if not exists cad_calls_waiting on public.cad_calls (user_id, did) where status = 'waiting';

-- Which documents are open right now with the extension on, for requests that start in the Claude app.
create table if not exists public.cad_tabs (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  did text not null,
  place jsonb not null default '{}',
  seen_at timestamptz not null default now(),
  primary key (user_id, did)
);

-- An Onshape folder or document that belongs to a subsystem.
create table if not exists public.cad_places (
  ref text primary key,
  kind text not null check (kind in ('folder', 'document')),
  subsystem_id uuid not null references public.subsystems on delete cascade,
  set_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

-- The notebook: what Claude asked about a design and the reason it got.
create table if not exists public.cad_notes (
  id uuid primary key default gen_random_uuid(),
  subsystem_id uuid references public.subsystems on delete set null,
  did text not null,
  eid text,
  part text,
  feature_id text,
  feature text,
  question text not null check (length(question) <= 1000),
  reason text not null check (length(reason) <= 2000),
  person_id uuid references public.profiles on delete set null,
  person_name text,
  -- What the feature looked like then. A different one means the reason may not hold any more.
  print text,
  saved_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists cad_notes_doc on public.cad_notes (did);
create index if not exists cad_notes_sub on public.cad_notes (subsystem_id);

alter table public.cad_chats enable row level security;
alter table public.cad_jobs enable row level security;
alter table public.cad_calls enable row level security;
alter table public.cad_tabs enable row level security;
alter table public.cad_places enable row level security;
alter table public.cad_notes enable row level security;

-- Each account sees and runs only its own requests.
drop policy if exists "own cad chats" on public.cad_chats;
create policy "own cad chats" on public.cad_chats for all to authenticated
  using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid() and public.is_member());
drop policy if exists "own cad jobs" on public.cad_jobs;
create policy "own cad jobs" on public.cad_jobs for all to authenticated
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member()
    and (chat_id is null or exists (select 1 from public.cad_chats c where c.id = chat_id and c.user_id = auth.uid())));
drop policy if exists "own cad calls" on public.cad_calls;
create policy "own cad calls" on public.cad_calls for all to authenticated
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member()
    and exists (select 1 from public.cad_jobs j where j.id = job_id and j.user_id = auth.uid() and j.did = cad_calls.did));
drop policy if exists "own cad tabs" on public.cad_tabs;
create policy "own cad tabs" on public.cad_tabs for all to authenticated
  using (user_id = auth.uid() and public.is_member()) with check (user_id = auth.uid() and public.is_member());

-- The team shares where things are and why they are that way.
drop policy if exists "members read cad places" on public.cad_places;
create policy "members read cad places" on public.cad_places for select to authenticated using (public.is_member());
drop policy if exists "members add cad places" on public.cad_places;
create policy "members add cad places" on public.cad_places for insert to authenticated with check (public.is_member() and set_by = auth.uid());
drop policy if exists "members change cad places" on public.cad_places;
create policy "members change cad places" on public.cad_places for update to authenticated using (public.is_member()) with check (public.is_member() and set_by = auth.uid());
drop policy if exists "members read cad notes" on public.cad_notes;
create policy "members read cad notes" on public.cad_notes for select to authenticated using (public.is_member());
drop policy if exists "members add cad notes" on public.cad_notes;
create policy "members add cad notes" on public.cad_notes for insert to authenticated with check (public.is_member() and saved_by = auth.uid());
drop policy if exists "remove own cad notes" on public.cad_notes;
create policy "remove own cad notes" on public.cad_notes for delete to authenticated
  using (public.is_member() and (saved_by = auth.uid() or person_id = auth.uid() or public.is_admin()));
