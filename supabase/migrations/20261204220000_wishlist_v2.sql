-- Wishlist v2 (CATALOG.md, phase F): items can point at a catalog item, carry a priority and a
-- "needed by" date, and move Open -> Ordered -> Arrived. 'bought' stays the stored word for Arrived
-- (Got it on a bought part already writes it), so old rows and old code keep working.

alter table public.wishlist add column if not exists cots_key text references public.cots_items (key) on delete set null;
alter table public.wishlist add column if not exists sku text;
alter table public.wishlist add column if not exists image text;
alter table public.wishlist add column if not exists priority text not null default 'normal';
alter table public.wishlist add column if not exists needed_by date;
alter table public.wishlist add column if not exists ordered_at timestamptz;
alter table public.wishlist add column if not exists arrived_at timestamptz;

alter table public.wishlist drop constraint if exists wishlist_status_check;
alter table public.wishlist add constraint wishlist_status_check check (status in ('open', 'ordered', 'bought'));
alter table public.wishlist drop constraint if exists wishlist_priority_check;
alter table public.wishlist add constraint wishlist_priority_check check (priority in ('urgent', 'normal', 'low'));

create index if not exists wishlist_cots_key on public.wishlist (cots_key);

-- Stamp the times when the status moves, whoever moves it.
create or replace function public.wishlist_stamp()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'ordered' then new.ordered_at := coalesce(new.ordered_at, now()); end if;
    if new.status = 'bought' then new.arrived_at := coalesce(new.arrived_at, now()); end if;
    if new.status = 'open' then new.ordered_at := null; new.arrived_at := null; end if;
  end if;
  return new;
end $$;

drop trigger if exists wishlist_stamp on public.wishlist;
create trigger wishlist_stamp before update on public.wishlist for each row execute function public.wishlist_stamp();
