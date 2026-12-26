-- TTM-Design keeps itself up to date: once a day Steamhub looks at the skill's own repo on GitHub
-- (public, main) and, when it changed, loads the new version into the knowledge article ttm-design.
-- Every file is checked against GitHub's fingerprint and all of it is saved together or not at all.
-- The versions before stay in knowledge_versions. To stop it: select cron.unschedule('ttm-sync');

create table if not exists public.ttm_sync (
  id int primary key default 1 check (id = 1),
  commit text,             -- what is loaded now
  version text,
  loaded_at timestamptz,
  checked_at timestamptz,  -- the last check that finished
  step text not null default 'idle' check (step in ('idle', 'commit', 'tree', 'files')),
  step_at timestamptz not null default now(),
  next_commit text,
  tree_id bigint,
  first_id bigint,
  last_id bigint,
  error text,
  told_at timestamptz
);
alter table public.ttm_sync enable row level security;
revoke all on public.ttm_sync from anon, authenticated;

-- What a file needs to be stored: text, not huge, and a path knowledge_files takes.
create or replace function public.ttm_wanted(path text, size int) returns boolean
language sql immutable set search_path = '' as $$
  select path !~* '\.(png|jpe?g|webp|gif|avif|ico|woff2?|ttf|otf|mp4|webm|mov|mp3|zip|pdf)$' and size between 1 and 150000
     and path ~ '^[A-Za-z0-9_-][A-Za-z0-9._-]*(/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$' and length(path) <= 120
$$;

-- One step per run, because an answer from the web only arrives after the run that asked ends.
create or replace function public.ttm_sync_run() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  api constant text := 'https://api.github.com/repos/Yolka5/ttm-design-skill/';
  raw constant text := 'https://raw.githubusercontent.com/Yolka5/ttm-design-skill/';
  hd constant jsonb := '{"User-Agent": "http-client"}';
  s public.ttm_sync;
  r record;
  n int; m int; had int;
  b text; part text; ver text;
begin
  select * into s from public.ttm_sync where id = 1 for update skip locked;
  if not found then return 'busy'; end if;

  begin
    if s.step <> 'idle' and s.step_at < now() - interval '15 minutes' then
      raise exception 'GitHub gave no full answer at step %', s.step;
    end if;

    if s.step = 'idle' then
      if s.checked_at > now() - interval '12 hours' then return 'checked already'; end if;
      update public.ttm_sync set step = 'commit', step_at = now(),
        tree_id = net.http_get(api || 'commits/main', headers := hd || '{"Accept": "application/vnd.github.sha"}', timeout_milliseconds := 30000);
      return 'asked for the newest version';
    end if;

    if s.step in ('commit', 'tree') then
      select status_code, content, error_msg into r from net._http_response where id = s.tree_id;
      if not found then return 'waiting'; end if;
      if r.status_code is distinct from 200 then raise exception 'GitHub answered % %', r.status_code, r.error_msg; end if;
    end if;

    if s.step = 'commit' then
      if btrim(r.content) !~ '^[0-9a-f]{40}$' then raise exception 'GitHub did not send a commit'; end if;
      if btrim(r.content) = s.commit then
        update public.ttm_sync set step = 'idle', step_at = now(), checked_at = now(), error = null;
        return 'already the newest';
      end if;
      update public.ttm_sync set step = 'tree', step_at = now(), next_commit = btrim(r.content),
        tree_id = net.http_get(api || 'git/trees/' || btrim(r.content) || '?recursive=1', headers := hd, timeout_milliseconds := 30000);
      return 'new version found';
    end if;

    if s.step = 'tree' then
      if (r.content::jsonb->>'truncated')::boolean then raise exception 'The file list is cut short'; end if;
      select min(q.id), max(q.id), count(*) into s.first_id, s.last_id, n from (
        select net.http_get(raw || s.next_commit || '/' || (e->>'path'), headers := hd, timeout_milliseconds := 60000) id
          from jsonb_array_elements(r.content::jsonb->'tree') e
         where e->>'type' = 'blob' and (public.ttm_wanted(e->>'path', (e->>'size')::int) or e->>'path' = '.claude-plugin/plugin.json')
         limit 1000) q;
      if n = 0 or n = 1000 then raise exception 'Odd number of files: %', n; end if;
      update public.ttm_sync set step = 'files', step_at = now(), first_id = s.first_id, last_id = s.last_id;
      return n || ' files asked for';
    end if;

    -- files: match each one to the list by GitHub's own fingerprint
    drop table if exists pg_temp.ttm_new;
    create temp table ttm_new on commit drop as
      with t as (
        select e->>'path' path, e->>'sha' sha from net._http_response h, jsonb_array_elements(h.content::jsonb->'tree') e
         where h.id = s.tree_id and e->>'type' = 'blob'
           and (public.ttm_wanted(e->>'path', (e->>'size')::int) or e->>'path' = '.claude-plugin/plugin.json')
      ), got as (
        select distinct on (sha) sha, content from (
          select encode(extensions.digest(convert_to('blob ' || octet_length(convert_to(content, 'UTF8')), 'UTF8') || '\x00'::bytea || convert_to(content, 'UTF8'), 'sha1'), 'hex') sha, content
            from net._http_response where id between s.first_id and s.last_id and status_code = 200) z
      )
      select t.path, replace(got.content, E'\r\n', E'\n') body from t left join got using (sha);
    select count(*), count(body) into n, m from ttm_new;
    if n = 0 then raise exception 'The file list is gone'; end if;
    if m < n then
      if (select count(*) from net._http_response where id between s.first_id and s.last_id) < s.last_id - s.first_id + 1 then return m || ' of ' || n || ' files here'; end if;
      raise exception '% of % files did not match GitHub', n - m, n;
    end if;

    select body::jsonb->>'version' into ver from ttm_new where path = '.claude-plugin/plugin.json';
    select body into b from ttm_new where path = 'SKILL.md';
    b := substr(b, strpos(b, E'\n# ') + 1);
    if b is null or left(b, 2) <> '# ' or length(b) < 2000 or strpos(b, E'\n## ') = 0 then raise exception 'SKILL.md looks wrong'; end if;
    select count(*) into had from public.knowledge_files where slug = 'ttm-design';
    if n < had / 2 then raise exception 'Only % files, there were %', n, had; end if;

    -- Steamhub's own part of the article stays, with the new version number.
    select substring(body from E'\n(## Reading it from Steamhub\n(?:(?!\n## ).)*)') into part from public.knowledge where slug = 'ttm-design';
    if part is null then raise exception 'The part about reading it from Steamhub is missing'; end if;
    part := regexp_replace(part, 'version [0-9][0-9.]*[0-9]', 'version ' || coalesce(ver, left(s.next_commit, 7)));
    b := overlay(b placing E'\n' || rtrim(part, E'\n') || E'\n\n## ' from strpos(b, E'\n## ') for 4);

    delete from public.knowledge_files f where slug = 'ttm-design' and path <> 'references/slides.md' and not exists (select 1 from ttm_new w where w.path = f.path);
    insert into public.knowledge_files (slug, path, body)
      select 'ttm-design', path, body from ttm_new where path not in ('SKILL.md', '.claude-plugin/plugin.json', 'references/slides.md') and btrim(body) <> ''
      on conflict (slug, path) do update set body = excluded.body, updated_by = null, updated_at = now() where knowledge_files.body is distinct from excluded.body;
    update public.knowledge set body = b, updated_by = null, updated_at = now() where slug = 'ttm-design' and body is distinct from b;

    if s.version is distinct from ver then
      insert into public.notifications (user_id, kind, text) select id, 'knowledge', 'TTM-Design ' || coalesce(ver, 'update') || ' is now in everyone''s Claude' from public.profiles where is_admin and not banned;
    end if;
    update public.ttm_sync set step = 'idle', step_at = now(), checked_at = now(), loaded_at = now(), commit = s.next_commit, version = ver, error = null;
    return 'loaded ' || coalesce(ver, s.next_commit);

  exception when others then
    -- Start over on the next run. The article stays as it was. Say so once if it goes on for 3 days.
    update public.ttm_sync set step = 'idle', step_at = now(), error = sqlerrm;
    if coalesce(s.checked_at, now()) < now() - interval '3 days' and coalesce(s.told_at, '-infinity') < now() - interval '7 days' then
      update public.ttm_sync set told_at = now();
      insert into public.notifications (user_id, kind, text) select id, 'knowledge', 'TTM-Design has not updated for 3 days: ' || left(sqlerrm, 120) from public.profiles where is_admin and not banned;
    end if;
    return 'failed: ' || sqlerrm;
  end;
end $$;
revoke all on function public.ttm_sync_run() from public, anon, authenticated;
revoke all on function public.ttm_wanted(text, int) from public, anon, authenticated;

-- 1.1.1 was loaded by hand on 25 December.
insert into public.ttm_sync (id, commit, version, loaded_at) values (1, '7eb33bda8a54e1778ef13162e2d2fc472cecda8e', '1.1.1', now()) on conflict do nothing;

-- Every 2 minutes between 17:00 and 17:28 in winter (18:00 in summer): four steps, with room to try again.
select cron.schedule('ttm-sync', '0-28/2 15 * * *', 'select public.ttm_sync_run()');
