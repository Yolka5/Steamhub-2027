-- Bought parts matched to the catalog (CATALOG.md, phase D).
--   1. Team memory: `cots_aliases` remembers every confirmed name -> catalog item.
--   2. The name's numbers: `cots_norm` writes sizes one way ("1/2 in." and 0.500" are both 0.5"),
--      `cots_rank` scores catalog items on the name's tokens, numbers weighing most.
--   3. Claude (the `claude` function's `cots_match`) picks among the top candidates when 2 isn't sure.
--   4. The person confirms on the subsystem page; that teaches 1.

-- ---------- Writing sizes one way ----------
create or replace function public.cots_norm(t text)
returns text
language plpgsql
immutable
parallel safe
as $$
declare
  x text := lower(coalesce(t, ''));
  f text[][] := array[['1/16','0.0625'],['1/8','0.125'],['3/16','0.1875'],['1/4','0.25'],['5/16','0.3125'],['3/8','0.375'],['7/16','0.4375'],['1/2','0.5'],['9/16','0.5625'],['5/8','0.625'],['3/4','0.75'],['7/8','0.875']];
  i int;
begin
  x := regexp_replace(x, '-\s*m\s*irrored', '', 'g');
  x := replace(replace(x, '”', '"'), '″', '"');
  -- WCP names its Krakens "Powered by TalonFX": they're motors.
  x := regexp_replace(x, 'powered by talon ?fx', 'motor powered by talonfx', 'g');
  -- "1-1/8" and "2 1/4" become 1.125 and 2.25.
  for i in 1 .. array_length(f, 1) loop
    x := regexp_replace(x, '(\d+)[- ]' || replace(f[i][1], '/', '\/') || '(?!\d)', '\1' || substr(f[i][2], 2), 'g');
    x := regexp_replace(x, '(?<![\d.])' || replace(f[i][1], '/', '\/') || '(?!\d)', f[i][2], 'g');
  end loop;
  -- Inches: 4 in., 4 inch, 4in -> 4"
  x := regexp_replace(x, '(\d)\s*(?:inches|inch|in\.|in)(?![a-z])', '\1"', 'g');
  -- 0.500" -> 0.5", 2.0" -> 2"
  x := regexp_replace(x, '(\.\d*[1-9])0+"', '\1"', 'g');
  x := regexp_replace(x, '\.0+"', '"', 'g');
  -- Teeth: 24 teeth, 24 tooth, 24T -> 24t
  x := regexp_replace(x, '(\d+)\s*(?:teeth|tooth|t)(?![a-z])', '\1t', 'g');
  -- Millimetres and durometer stick to their number.
  x := regexp_replace(x, '(\d+(?:\.\d+)?)\s*mm(?![a-z])', '\1mm', 'g');
  x := regexp_replace(x, '(\d+)\s*a(?![a-z])', '\1a', 'g');
  -- "36t x 9mm wide" -> "36t 9mm wide"; brackets and commas are spaces.
  x := regexp_replace(x, '[(),\[\]:;|_]+|\s[x×/-]\s|\s-\s', ' ', 'g');
  -- Plurals: wheels -> wheel, bearings -> bearing.
  x := regexp_replace(x, '([a-z]{2}[a-rt-z])s(?![a-z])', '\1', 'g');
  x := regexp_replace(x, '\s+', ' ', 'g');
  return trim(x);
end $$;

alter table public.cots_items add column if not exists norm text
  generated always as (public.cots_norm(coalesce(title, '') || ' ' || coalesce(variant, '') || ' ' || coalesce(sku, ''))) stored;

-- Words that say nothing about which item it is.
create or replace function public.cots_tokens(t text)
returns text[]
language sql
immutable
parallel safe
as $$
  select coalesce(array_agg(distinct w), '{}')
  from unnest(regexp_split_to_array(public.cots_norm(t), ' ')) w
  where length(w) > 1 and w not in ('and', 'the', 'with', 'for', 'of', 'v1', 'v2', 'legacy', 'new', 'pack', 'pk', 'part', 'brushless', 'kit', 'assembly', 'bore', 'wide', 'od', 'id', 'wd', 'l')
$$;

-- ---------- Scoring the catalog on a name ----------
-- A token with a digit weighs 3 (36t, 9mm, 0.5", 35a, #25), a kind word 2, any other word 1.
-- An item with numbers the name doesn't have loses a little for each (15mm when the name says 9mm).
create or replace function public.cots_rank(p_name text, lim integer default 8)
returns table (key text, vendor text, sku text, title text, variant text, price_usd numeric, image text, url text, score numeric)
language sql
stable
set search_path = public, extensions
as $$
  with n as (select public.cots_tokens(p_name) as toks),
  w as (
    select t, case when t ~ '\d' then 3
                   when t ~ '^(pulley|sprocket|bearing|wheel|gear|motor|belt|chain|hub|spacer|shaft|tube|collar|pinion|gearbox|omni|mecanum|compliant|stealth|traction|colson|flex|bushing|kraken|neo|vortex|falcon|minion|cancoder|pigeon|limelight|spline|splinexs|maxspline|hex|rounded|adapter)$' then 2
                   else 1 end as wt
    from n, unnest(n.toks) t
  ),
  tot as (select greatest(sum(wt), 1)::numeric as total from w),
  cand as (
    select c.*, ' ' || c.norm || ' ' as padded, public.cots_tokens(c.norm) as ctoks
    from public.cots_items c
    where c.hidden is null and c.gone_at is null
      and exists (select 1 from w where w.wt >= 2 and position(' ' || w.t || ' ' in ' ' || c.norm || ' ') > 0)
  ),
  scored as (
    select c.key, c.vendor, c.sku, c.title, c.variant, c.price_usd, c.image, c.url, c.discontinued, c.norm,
      (select coalesce(sum(w.wt), 0) from w where position(' ' || w.t || ' ' in c.padded) > 0)::numeric / tot.total
      -- Sizes the name doesn't have: 15mm when it says 9mm.
      - 0.08 * (select count(*) from unnest(c.ctoks) ct where ct ~ '\d' and ct not like '%-%' and not exists (select 1 from w where w.t = ct))
      -- A different kind of thing: a motor spacer when the name says motor, a swerve module when it says wheel.
      - 0.25 * (select count(*) from unnest(c.ctoks) ct
                where ct in ('spacer','adapter','riser','bundle','swerve','module','gearbox','bracket','mount','plate','insert','cover','clamp','collar','shaft','bearing','wheel','pulley','sprocket','gear','motor','belt','roller','tread','cable','wire','controller','sensor','encoder','block','pinion','tube','bushing')
                  and not exists (select 1 from w where w.t = ct))
      as score
    from cand c, tot
  )
  select key, vendor, sku, title, variant, price_usd, image, url, round(score, 3)
  from scored
  order by score desc, discontinued, similarity(norm, public.cots_norm(p_name)) desc
  limit greatest(1, least(lim, 30))
$$;

-- ---------- Team memory and the parts' link ----------
create table if not exists public.cots_aliases (
  name_norm text primary key,
  cots_key text not null references public.cots_items (key) on delete cascade,
  confirmed_by uuid references public.profiles on delete set null,
  confirmed_by_name text,
  uses integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.cots_aliases enable row level security;
create policy "members read cots aliases" on public.cots_aliases for select to authenticated using (public.is_member());
create policy "members write cots aliases" on public.cots_aliases for insert to authenticated with check (public.is_member());
create policy "members update cots aliases" on public.cots_aliases for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "admin deletes cots aliases" on public.cots_aliases for delete to authenticated using (public.is_admin());

alter table public.parts add column if not exists cots_key text references public.cots_items (key) on delete set null;
-- The guess waiting for a person: { key, by: memory|name|claude, sure: 0..1, why, for: the name it was made for }.
alter table public.parts add column if not exists cots_guess jsonb;
create index if not exists parts_cots_key on public.parts (cots_key);

/** The memory key for a CAD name: "-Mirrored" and spacing don't matter. */
create or replace function public.cots_alias_name(t text)
returns text
language sql
immutable
as $$ select public.cots_norm(t) $$;

-- Guess every bought part of a subsystem that has no item and no guess for its current name.
-- Memory wins and links the part straight away (someone already confirmed that name); otherwise the
-- best name match is stored as a guess. Returns the parts still unsure, for Claude.
create or replace function public.cots_guess_sub(p_sub uuid)
returns table (part_id uuid, name text, sure numeric)
language plpgsql
security invoker
set search_path = public
as $$
declare p record; a record; best record; second numeric;
begin
  for p in
    select id, parts.name from public.parts
    where subsystem_id = p_sub and machine = 'Bought' and status <> 'cancelled' and cots_key is null
      and (cots_guess is null or cots_guess->>'for' is distinct from parts.name)
  loop
    select * into a from public.cots_aliases where name_norm = public.cots_alias_name(p.name);
    if found then
      update public.parts set cots_key = a.cots_key, cots_guess = jsonb_build_object('key', a.cots_key, 'by', 'memory', 'sure', 1, 'for', p.name) where id = p.id;
      update public.cots_aliases set uses = uses + 1, updated_at = now() where name_norm = a.name_norm;
      continue;
    end if;
    -- Generic CAD names ("Part 7") can't be read; only the render can tell.
    if p.name ~* '^\s*part\s*\d+\s*$' then
      update public.parts set cots_guess = jsonb_build_object('key', null, 'by', 'name', 'sure', 0, 'for', p.name) where id = p.id;
      continue;
    end if;
    select r.key, r.score into best from public.cots_rank(p.name, 2) r limit 1;
    select r.score into second from public.cots_rank(p.name, 2) r offset 1 limit 1;
    -- Sure = the score, less how close the runner-up came (within 0.15 counts against it).
    update public.parts set cots_guess = jsonb_build_object('key', best.key, 'by', 'name', 'for', p.name, 'score', best.score,
      'sure', case when best.key is null then 0 else round(greatest(0, least(1, best.score - greatest(0, coalesce(second, 0) - best.score + 0.15))), 2) end)
    where id = p.id;
  end loop;
  -- Everything the name couldn't settle and Claude hasn't looked at yet (or failed on): for Claude.
  return query
    select x.id, x.name, coalesce((x.cots_guess->>'sure')::numeric, 0)
    from public.parts x
    where x.subsystem_id = p_sub and x.machine = 'Bought' and x.status <> 'cancelled' and x.cots_key is null
      and x.cots_guess->>'by' = 'name' and coalesce((x.cots_guess->>'sure')::numeric, 0) < 0.85;
end $$;

-- A person confirms (or picks) the item: the part links to it and the name is remembered.
create or replace function public.cots_confirm(p_part uuid, p_key text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare nm text; who uuid := auth.uid(); whoname text;
begin
  select name into nm from public.parts where id = p_part;
  if nm is null then raise exception 'That part is gone'; end if;
  if p_key is null then
    update public.parts set cots_key = null, cots_guess = jsonb_build_object('key', null, 'by', 'person', 'sure', 1, 'for', nm, 'none', true) where id = p_part;
    return;
  end if;
  select name into whoname from public.profiles where id = who;
  update public.parts set cots_key = p_key, cots_guess = coalesce(cots_guess, '{}'::jsonb) || jsonb_build_object('key', p_key, 'sure', 1, 'for', nm, 'ok', true) where id = p_part;
  -- "Part 7" isn't worth remembering: the next "Part 7" is a different thing.
  if nm !~* '^\s*part\s*\d+\s*$' then
    insert into public.cots_aliases (name_norm, cots_key, confirmed_by, confirmed_by_name)
    values (public.cots_alias_name(nm), p_key, who, whoname)
    on conflict (name_norm) do update set cots_key = excluded.cots_key, confirmed_by = excluded.confirmed_by, confirmed_by_name = excluded.confirmed_by_name, updated_at = now();
  end if;
end $$;

grant execute on function public.cots_rank(text, integer) to authenticated;
grant execute on function public.cots_guess_sub(uuid) to authenticated;
grant execute on function public.cots_confirm(uuid, text) to authenticated;
