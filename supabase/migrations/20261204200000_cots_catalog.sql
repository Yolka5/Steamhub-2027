-- CATALOG.md phase C: the COTS catalog. One row per buyable item from the FRC vendors' public
-- product lists, refreshed weekly by the `catalog-sync` edge function. Pictures stay on the
-- vendors' servers (links only). Prices in USD; NIS from the Bank of Israel rate in `fx_rates`.

create extension if not exists pg_trgm with schema extensions;

create table if not exists public.cots_items (
  key text primary key,                 -- vendor:sku, or vendor:variant id when there's no SKU
  vendor text not null,                 -- WCP, AndyMark, ThriftyBot, CTRE, REV, Redux, Swyft, Limelight, Luma, Last Anvil
  sku text,
  title text not null,                  -- the product's name
  variant text,                         -- the option picked ("18t", "1/2 in. Hex"), null when there's one
  category text,                        -- Steamhub's: wheels, pulleys, sprockets, gears, belts, bearings, shafts, motors...
  vendor_type text,
  tags text[] not null default '{}',
  price_usd numeric(10, 2),
  price_from boolean not null default false,   -- REV families: the lowest price of the family
  image text,
  url text,
  grams integer,
  available boolean,
  discontinued boolean not null default false,
  hidden text,                          -- null shows it; ftc, field, merch, duplicate, gift... says why not
  hidden_by text,                       -- 'sync' or a person's name when someone hid or showed it by hand
  seen_at timestamptz not null default now(),
  gone_at timestamptz,                  -- the vendor stopped listing it
  created_at timestamptz not null default now(),
  search text generated always as (lower(coalesce(sku, '') || ' ' || vendor || ' ' || title || ' ' || coalesce(variant, ''))) stored
);

create index if not exists cots_items_vendor on public.cots_items (vendor);
create index if not exists cots_items_category on public.cots_items (category) where hidden is null;
create index if not exists cots_items_sku on public.cots_items (lower(sku));
create index if not exists cots_items_search on public.cots_items using gin (search extensions.gin_trgm_ops);

alter table public.cots_items enable row level security;
create policy "members read cots" on public.cots_items for select using (public.is_member());
-- The admin can hide or show one by hand; the sync keeps a hand choice (hidden_by not 'sync').
create policy "admin edits cots" on public.cots_items for update using (public.is_admin()) with check (public.is_admin());

-- Each vendor's last run, and where REV's page-by-page read is up to.
create table if not exists public.cots_vendors (
  vendor text primary key,
  site text not null,
  how text not null,                    -- shopify, swyft, rev
  last_run timestamptz,
  last_ok timestamptz,
  items integer not null default 0,
  error text,
  cursor integer not null default 0
);
alter table public.cots_vendors enable row level security;
create policy "members read vendors" on public.cots_vendors for select using (public.is_member());

insert into public.cots_vendors (vendor, site, how) values
  ('WCP', 'wcproducts.com', 'shopify'),
  ('AndyMark', 'www.andymark.com', 'shopify'),
  ('ThriftyBot', 'www.thethriftybot.com', 'shopify'),
  ('CTRE', 'store.ctr-electronics.com', 'shopify'),
  ('Redux', 'shop.reduxrobotics.com', 'shopify'),
  ('Limelight', 'limelightvision.io', 'shopify'),
  ('Luma', 'luma.vision', 'shopify'),
  ('Last Anvil', 'lastanvil.com', 'shopify'),
  ('Swyft', 'swyftrobotics.com', 'swyft'),
  ('REV', 'www.revrobotics.com', 'rev')
on conflict (vendor) do nothing;

-- The dollar in shekels, the Bank of Israel's representative rate, one row a day.
create table if not exists public.fx_rates (
  day date primary key,
  usd_ils numeric(8, 4) not null,
  at timestamptz not null default now()
);
alter table public.fx_rates enable row level security;
create policy "members read fx" on public.fx_rates for select using (public.is_member());

-- Search for Ctrl K, the wishlist and matching: every word has to appear; closest names first.
create or replace function public.cots_search(q text, lim integer default 30, cat text default null, include_hidden boolean default false)
returns setof public.cots_items
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with w as (select array_remove(regexp_split_to_array(lower(trim(coalesce(q, ''))), '\s+'), '') as words)
  select c.* from public.cots_items c, w
  where (include_hidden or c.hidden is null)
    and c.gone_at is null
    and (cat is null or c.category = cat)
    and (cardinality(w.words) > 0 or cat is not null)
    and not exists (select 1 from unnest(w.words) x where position(x in c.search) = 0)
  order by (lower(coalesce(c.sku, '')) = lower(trim(q))) desc,
           c.discontinued,
           extensions.similarity(c.search, lower(q)) desc,
           c.title
  limit greatest(1, least(lim, 200))
$$;
grant execute on function public.cots_search(text, integer, text, boolean) to authenticated;

-- One request per vendor, each to its own run of the function, so no vendor waits on another and
-- every vendor still gets only one reader. REV is read in batches, every night until it's through.
create or replace function public.catalog_kick(only_vendor text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v record; n integer := 0;
begin
  for v in select vendor from public.cots_vendors where (only_vendor is null and how <> 'rev') or vendor = only_vendor loop
    perform net.http_post(url := 'https://pzsxenrkaiolqulgxlcr.supabase.co/functions/v1/catalog-sync',
      body := jsonb_build_object('vendor', v.vendor), headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 150000);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.catalog_kick(text) from public, anon, authenticated;

select cron.schedule('catalog-sync', '0 2 * * 0', $c$select public.catalog_kick()$c$);
select cron.schedule('catalog-rev', '20 2 * * *', $c$select public.catalog_kick('REV')$c$);
select cron.schedule('fx-rate', '30 13 * * 0-5',
  $c$select net.http_post(url := 'https://pzsxenrkaiolqulgxlcr.supabase.co/functions/v1/catalog-sync', body := '{"fx": true}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb)$c$);
