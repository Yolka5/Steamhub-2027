-- Small things (2026-12-23): a place for plates, a low limit for end mills, and how many of a
-- wishlist line arrived so far. Only new columns: nothing that's there changes.
-- Has to be on the live database before the code that uses it is pushed.

-- Where the plate stands, from the same list of places as the pieces.
alter table public.plates add column if not exists location text;

-- Low under this many. 0 means nobody asked to be told.
alter table public.end_mills add column if not exists min_qty int not null default 0 check (min_qty >= 0);

-- 2 of 4 arrived: the line stays Ordered until the rest come.
alter table public.wishlist add column if not exists got_qty int not null default 0 check (got_qty >= 0);

-- A name and a count changed in Steamhub. `name` stays what the CAD calls the part, because uploads
-- and Onshape find parts by it; `cad_qty` remembers the CAD's count while `qty` is what to make.
alter table public.parts add column if not exists shown_name text;
alter table public.parts add column if not exists cad_qty int;
