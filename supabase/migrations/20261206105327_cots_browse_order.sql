-- Catalog: an empty search shows everything (Yoni 2026-12-06), a page at a time.
-- Browsing (no words) goes by category, then name (about 65 ms over 8,000 items); searching ranks as before.
drop function if exists public.cots_search(text, integer, text, boolean);

create index if not exists cots_items_browse on public.cots_items (discontinued, title, key) where hidden is null and gone_at is null;
create index if not exists cots_items_browse_cat on public.cots_items (category, discontinued, title, key) where hidden is null and gone_at is null;

create or replace function public.cots_search(q text, lim integer default 30, cat text default null, include_hidden boolean default false, off integer default 0)
returns setof public.cots_items
language plpgsql
stable
set search_path to 'public', 'extensions'
as $$
declare
  words text[] := array_remove(regexp_split_to_array(lower(trim(coalesce(q, ''))), '\s+'), '');
  n int := greatest(1, least(lim, 200));
  skip int := greatest(0, coalesce(off, 0));
begin
  if cardinality(words) = 0 then
    return query
      select c.* from public.cots_items c
      where (include_hidden or c.hidden is null) and c.gone_at is null and (cat is null or c.category = cat)
      -- Category in the order of the chips (wheels first), names that start with a letter first.
      order by array_position(array['wheels','pulleys','belts','sprockets','chain','gears','bearings','hubs & spacers','shafts','motors','gearboxes','swerve','mechanisms','structure','hardware','electronics','wiring','sensors','vision','pneumatics','bumpers','tools','other'], c.category),
               c.discontinued, (c.title !~ '^[A-Za-z]'), c.title, c.key
      limit n offset skip;
    return;
  end if;
  return query
    select c.* from public.cots_items c
    where (include_hidden or c.hidden is null)
      and c.gone_at is null
      and (cat is null or c.category = cat)
      and not exists (select 1 from unnest(words) x where position(x in c.search) = 0)
    order by (lower(coalesce(c.sku, '')) = lower(trim(q))) desc,
             c.discontinued,
             extensions.similarity(c.search, lower(q)) desc,
             c.title,
             c.key
    limit n offset skip;
end
$$;

grant execute on function public.cots_search(text, integer, text, boolean, integer) to authenticated;
