-- Changes (CHANGES.md): small design changes a group has to make, kept as a checklist. They come
-- from a review (a mentor going over the CAD, CDR) typed live, or from a meeting summary that
-- Claude splits across groups. Same groups as the Calendar, never on the Board or the Gantt.
-- Only adds: safe to run before the code is deployed.

-- ===== Reviews: the heading changes sit under ("CDR with Omer · 2 Dec") =====
create table if not exists public.change_reviews (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cal_groups on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  held_on date not null default ((now() at time zone 'Asia/Jerusalem')::date),
  -- The meeting doc it came from: a Drive file id, or a hash of a file or pasted text.
  doc_key text,
  doc_name text,
  sort double precision not null default 0,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists change_reviews_group on public.change_reviews (group_id, held_on desc);
create index if not exists change_reviews_doc on public.change_reviews (doc_key) where doc_key is not null;

-- ===== Changes =====
create table if not exists public.changes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.cal_groups on delete cascade,
  -- Null: added on its own, with no review.
  review_id uuid references public.change_reviews on delete cascade,
  text text not null check (length(trim(text)) between 1 and 500),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  part_id uuid references public.parts on delete set null,
  -- Paths in the private 'prototypes' bucket, under changes/<group id>/.
  photos text[] not null default '{}',
  -- Turned into a Calendar task: the change then follows the task's status.
  task_id uuid references public.tasks on delete set null,
  sort double precision not null default 0,
  done_at timestamptz,
  done_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists changes_group on public.changes (group_id, status);
create index if not exists changes_review on public.changes (review_id);
create index if not exists changes_part on public.changes (part_id) where part_id is not null;
create index if not exists changes_done on public.changes (done_at) where done_at is not null;

-- A review belongs to one group: a change moved to another group leaves its review.
-- done_at and done_by follow the status; updated_at follows every change.
create or replace function public.changes_keep() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.review_id is not null and not exists (select 1 from public.change_reviews where id = new.review_id and group_id = new.group_id) then
    new.review_id := null;
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.done_at := coalesce(new.done_at, now());
    new.done_by := coalesce(new.done_by, auth.uid());
  elsif new.status <> 'done' then
    new.done_at := null;
    new.done_by := null;
  end if;
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists changes_keep on public.changes;
create trigger changes_keep before insert or update on public.changes
  for each row execute function public.changes_keep();

-- ===== Imports: which meeting docs were brought in, by whom =====
create table if not exists public.change_imports (
  id uuid primary key default gen_random_uuid(),
  doc_key text not null,
  doc_name text,
  lines integer not null default 0,
  imported_by uuid references public.profiles on delete set null default auth.uid(),
  imported_at timestamptz not null default now()
);
create index if not exists change_imports_doc on public.change_imports (doc_key);

-- ===== Daily updates list the changes finished that day =====
alter table public.cal_updates add column if not exists change_ids uuid[] not null default '{}';

-- ===== Access: members, like the rest of the Calendar =====
alter table public.change_reviews enable row level security;
alter table public.changes enable row level security;
alter table public.change_imports enable row level security;

drop policy if exists "members all change_reviews" on public.change_reviews;
create policy "members all change_reviews" on public.change_reviews for all to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists "members all changes" on public.changes;
create policy "members all changes" on public.changes for all to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists "members read change_imports" on public.change_imports;
create policy "members read change_imports" on public.change_imports for select to authenticated
  using (public.is_member());
drop policy if exists "members add change_imports" on public.change_imports;
create policy "members add change_imports" on public.change_imports for insert to authenticated
  with check (public.is_member() and imported_by = (select auth.uid()));

do $$ begin
  alter publication supabase_realtime add table public.changes;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.change_reviews;
exception when duplicate_object then null; end $$;
