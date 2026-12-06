-- cots_rank took 6.6 s a name (cots_tokens ran 24 regexes on every candidate, every call), past the
-- 8 s limit once a subsystem had two names. Each item's words are stored now, with an index.

alter table public.cots_items add column if not exists toks text[]
  generated always as (public.cots_tokens(coalesce(title, '') || ' ' || coalesce(variant, '') || ' ' || coalesce(sku, ''))) stored;
create index if not exists cots_items_toks on public.cots_items using gin (toks);

create or replace function public.cots_rank(p_name text, lim integer default 8)
returns table (key text, vendor text, sku text, title text, variant text, price_usd numeric, image text, url text, score numeric)
language sql
stable
set search_path = public, extensions
as $$
  with n as (select public.cots_tokens(p_name) as toks, public.cots_norm(p_name) as norm),
  w as (
    select t, case when t ~ '\d' then 3
                   when t ~ '^(pulley|sprocket|bearing|wheel|gear|motor|belt|chain|hub|spacer|shaft|tube|collar|pinion|gearbox|omni|mecanum|compliant|stealth|traction|colson|flex|bushing|kraken|neo|vortex|falcon|minion|cancoder|pigeon|limelight|spline|splinexs|maxspline|hex|rounded|adapter)$' then 2
                   else 1 end as wt
    from n, unnest(n.toks) t
  ),
  tot as (select greatest(sum(wt), 1)::numeric as total, array_agg(t) as all_t, array_agg(t) filter (where wt >= 2) as key_t from w),
  cand as (
    select c.* from public.cots_items c, tot
    where c.hidden is null and c.gone_at is null and c.toks && tot.key_t
  ),
  scored as (
    select c.key, c.vendor, c.sku, c.title, c.variant, c.price_usd, c.image, c.url, c.discontinued, c.norm,
      (select coalesce(sum(w.wt), 0) from w where w.t = any (c.toks))::numeric / tot.total
      -- Sizes the name doesn't have: 15mm when it says 9mm.
      - 0.08 * (select count(*) from unnest(c.toks) ct where ct ~ '\d' and ct not like '%-%' and not (ct = any (tot.all_t)))
      -- A different kind of thing: a motor spacer when the name says motor, a swerve module when it says wheel.
      - 0.25 * (select count(*) from unnest(c.toks) ct
                where ct in ('spacer','adapter','riser','bundle','swerve','module','gearbox','bracket','mount','plate','insert','cover','clamp','collar','shaft','bearing','wheel','pulley','sprocket','gear','motor','belt','roller','tread','cable','wire','controller','sensor','encoder','block','pinion','tube','bushing')
                  and not (ct = any (tot.all_t)))
      as score
    from cand c, tot
  )
  select s.key, s.vendor, s.sku, s.title, s.variant, s.price_usd, s.image, s.url, round(s.score, 3)
  from scored s, n
  order by s.score desc, s.discontinued, similarity(s.norm, n.norm) desc
  limit greatest(1, least(lim, 30))
$$;

-- One ranking per name, not two.
create or replace function public.cots_guess_sub(p_sub uuid)
returns table (part_id uuid, name text, sure numeric)
language plpgsql
security invoker
set search_path = public
as $$
declare p record; a record; best_key text; best numeric; second numeric;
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
    if p.name ~* '^\s*part\s*\d+\s*$' then
      update public.parts set cots_guess = jsonb_build_object('key', null, 'by', 'name', 'sure', 0, 'for', p.name) where id = p.id;
      continue;
    end if;
    select (array_agg(r.key order by r.score desc))[1], max(r.score), (array_agg(r.score order by r.score desc))[2]
      into best_key, best, second
      from public.cots_rank(p.name, 2) r;
    -- Sure = the score, less how close the runner-up came (within 0.15 counts against it).
    update public.parts set cots_guess = jsonb_build_object('key', best_key, 'by', 'name', 'for', p.name, 'score', best,
      'sure', case when best_key is null then 0 else round(greatest(0, least(1, best - greatest(0, coalesce(second, 0) - best + 0.15))), 2) end)
    where id = p.id;
  end loop;
  -- Everything the name couldn't settle and Claude hasn't looked at yet (or failed on): for Claude.
  return query
    select x.id, x.name, coalesce((x.cots_guess->>'sure')::numeric, 0)
    from public.parts x
    where x.subsystem_id = p_sub and x.machine = 'Bought' and x.status <> 'cancelled' and x.cots_key is null
      and x.cots_guess->>'by' = 'name' and coalesce((x.cots_guess->>'sure')::numeric, 0) < 0.85;
end $$;
