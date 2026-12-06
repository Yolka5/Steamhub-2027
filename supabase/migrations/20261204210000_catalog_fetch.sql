-- Most Shopify stores answer 429 to Supabase's edge servers but not to the database's own fetcher
-- (pg_net). So the database fetches the product pages first, and `catalog-sync` reads them from here
-- five minutes later. Stores that do answer the edge (Redux, Luma) still work straight.

alter table public.cots_vendors add column if not exists pages integer not null default 10;

create table if not exists public.cots_fetches (
  id bigint primary key,          -- the pg_net request id
  vendor text not null,
  page integer not null,
  at timestamptz not null default now()
);
alter table public.cots_fetches enable row level security;  -- no policies: only the server reads it

create or replace function public.catalog_fetch(only_vendor text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v record; p integer; rid bigint; n integer := 0;
begin
  delete from public.cots_fetches where at < now() - interval '1 day';
  for v in select vendor, site, pages from public.cots_vendors where how = 'shopify' and (only_vendor is null or vendor = only_vendor) loop
    -- One page past last time's count, so a store that grew is still read to the end.
    for p in 1 .. greatest(2, v.pages + 1) loop
      rid := net.http_get(url := format('https://%s/products.json?limit=250&page=%s', v.site, p),
                          headers := '{"user-agent": "curl/8.0", "accept": "*/*"}'::jsonb,
                          timeout_milliseconds := 60000);
      insert into public.cots_fetches (id, vendor, page) values (rid, v.vendor, p);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.catalog_fetch(text) from public, anon, authenticated;

-- The latest fetched copy of each page, for the edge function (service role only).
create or replace function public.catalog_pages(p_vendor text)
returns table (page integer, status integer, body text)
language sql
security definer
set search_path = public
as $$
  select distinct on (f.page) f.page, r.status_code, r.content
  from public.cots_fetches f
  join net._http_response r on r.id = f.id
  where f.vendor = p_vendor and f.at > now() - interval '3 hours'
  order by f.page, f.at desc
$$;
revoke all on function public.catalog_pages(text) from public, anon, authenticated;

select cron.unschedule('catalog-sync');
select cron.schedule('catalog-fetch', '0 2 * * 0', $c$select public.catalog_fetch()$c$);
select cron.schedule('catalog-sync', '6 2 * * 0', $c$select public.catalog_kick()$c$);
