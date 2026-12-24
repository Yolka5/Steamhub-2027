-- Knowledge as the team's skills (CLAUDE_IN_STEAMHUB.md, "Knowledge instead of skills").
-- Every article says when to use it, and that line goes to every Claude when it connects. Articles
-- can hold more files (a skill's references). Only the admin edits; everyone else can suggest.
-- Every change keeps the version before it.

alter table public.knowledge add column if not exists use_when text not null default '';
alter table public.knowledge drop constraint if exists knowledge_use_when_len;
alter table public.knowledge add constraint knowledge_use_when_len check (length(use_when) <= 200 and use_when !~ '[\r\n]');
update public.knowledge set use_when = 'before making, changing or checking a part''s workshop drawing'
  where slug = 'drawing-rules' and use_when = '';

-- Admins, mentors and captains could edit until now.
drop policy if exists "mentors edit knowledge" on public.knowledge;
drop policy if exists "admin edits knowledge" on public.knowledge;
create policy "admin edits knowledge" on public.knowledge for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ===== More files in one article =====
create table public.knowledge_files (
  slug text not null references public.knowledge(slug) on update cascade on delete cascade,
  path text not null check (path ~ '^[A-Za-z0-9_-][A-Za-z0-9._-]*(/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$' and length(path) <= 120),
  body text not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (slug, path)
);
alter table public.knowledge_files enable row level security;
create policy "members read knowledge files" on public.knowledge_files for select to authenticated using ((select public.is_member()));
create policy "admin edits knowledge files" on public.knowledge_files for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ===== History =====
-- One row per change, holding what was there before it. path is null for the article itself.
create table public.knowledge_versions (
  id bigint generated always as identity primary key,
  slug text not null,
  path text,
  op text not null check (op in ('insert', 'update', 'delete')),
  before jsonb,
  by_id uuid references public.profiles(id) on delete set null,
  at timestamptz not null default now()
);
create index knowledge_versions_slug on public.knowledge_versions (slug, id desc);
alter table public.knowledge_versions enable row level security;
create policy "admin reads knowledge versions" on public.knowledge_versions for select to authenticated using ((select public.is_admin()));

create or replace function public.knowledge_keep() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' - 'updated_by' = to_jsonb(new) - 'updated_at' - 'updated_by' then
    return null;
  end if;
  insert into public.knowledge_versions (slug, path, op, before, by_id)
  values (r->>'slug', r->>'path', lower(tg_op), case when tg_op = 'INSERT' then null else to_jsonb(old) end, auth.uid());
  return null;
end $$;
revoke all on function public.knowledge_keep() from public, anon, authenticated;
create trigger knowledge_keep after insert or update or delete on public.knowledge
  for each row execute function public.knowledge_keep();
create trigger knowledge_files_keep after insert or update or delete on public.knowledge_files
  for each row execute function public.knowledge_keep();

-- Puts back what was there before the last change to an article or one of its files, or before the
-- change named by v. Removing an article takes its files with it, so undoing that brings them back.
-- The undo is a change too, so undoing twice returns to where you were.
create or replace function public.undo_knowledge(s text, p text default null, v bigint default null) returns text
language plpgsql security invoker set search_path = public as $$
declare
  x public.knowledge_versions;
begin
  if not public.is_admin() then raise exception 'Only the admin can change knowledge.'; end if;
  select * into x from public.knowledge_versions
   where slug = s and path is not distinct from p and (v is null or id = v)
   order by id desc limit 1;
  if x.id is null then raise exception 'Nothing to undo there.'; end if;

  if p is not null then
    if x.before is null then
      delete from public.knowledge_files where slug = s and path = p;
      return 'removed';
    end if;
    insert into public.knowledge_files (slug, path, body, updated_by) values (s, p, x.before->>'body', auth.uid())
    on conflict (slug, path) do update set body = excluded.body, updated_by = excluded.updated_by, updated_at = now();
    return 'restored';
  end if;

  if x.before is null then
    delete from public.knowledge where slug = s;
    return 'removed';
  end if;
  insert into public.knowledge (slug, title, body, always, sort, use_when, updated_by)
  values (s, x.before->>'title', x.before->>'body', (x.before->>'always')::boolean, (x.before->>'sort')::float8, coalesce(x.before->>'use_when', ''), auth.uid())
  on conflict (slug) do update set title = excluded.title, body = excluded.body, always = excluded.always,
    sort = excluded.sort, use_when = excluded.use_when, updated_by = excluded.updated_by, updated_at = now();
  if x.op = 'delete' then
    insert into public.knowledge_files (slug, path, body, updated_by)
    select s, f.path, f.before->>'body', auth.uid() from public.knowledge_versions f
     where f.slug = s and f.path is not null and f.op = 'delete' and f.at = x.at
    on conflict (slug, path) do nothing;
  end if;
  return 'restored';
end $$;
revoke all on function public.undo_knowledge(text, text, bigint) from public, anon;
grant execute on function public.undo_knowledge(text, text, bigint) to authenticated;

-- ===== Suggestions =====
create table public.knowledge_suggestions (
  id bigint generated always as identity primary key,
  -- The article it belongs in, or null when it needs a new one.
  slug text references public.knowledge(slug) on update cascade on delete set null,
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) between 1 and 8000),
  by_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  status text not null default 'open' check (status in ('open', 'approved', 'rejected')),
  answer text check (length(answer) <= 500),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index knowledge_suggestions_open on public.knowledge_suggestions (created_at) where status = 'open';
create index knowledge_suggestions_by on public.knowledge_suggestions (by_id);
alter table public.knowledge_suggestions enable row level security;
create policy "own suggestions, admin all" on public.knowledge_suggestions for select to authenticated
  using (by_id = (select auth.uid()) or (select public.is_admin()));
create policy "members suggest" on public.knowledge_suggestions for insert to authenticated
  with check ((select public.is_member()) and by_id = (select auth.uid()) and status = 'open' and answer is null and decided_at is null);
create policy "admin decides suggestions" on public.knowledge_suggestions for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- A new suggestion tells the admin, and the answer tells the person who sent it.
create or replace function public.knowledge_suggestion_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
begin
  if tg_op = 'INSERT' then
    select coalesce(nullif(name, ''), 'Someone') into who from public.profiles where id = new.by_id;
    insert into public.notifications (user_id, kind, text)
    select id, 'knowledge', who || ' suggests for ' || coalesce(new.slug, 'a new article') || ': ' || new.title || '. Ask Claude to show it.'
      from public.profiles where is_admin and not banned;
  elsif old.status = 'open' and new.status <> 'open' then
    insert into public.notifications (user_id, kind, text)
    select new.by_id, 'knowledge',
           case when new.status = 'approved' then 'Now every Claude knows it: ' else 'Not added to the team''s knowledge: ' end
           || new.title || coalesce('. ' || nullif(new.answer, ''), '')
     where new.by_id is distinct from auth.uid();
  end if;
  return null;
end $$;
revoke all on function public.knowledge_suggestion_notify() from public, anon, authenticated;
create trigger knowledge_suggestion_notify after insert or update on public.knowledge_suggestions
  for each row execute function public.knowledge_suggestion_notify();
