-- Members read profiles column by column (emails stay out), so the new CAD mark needs its own grant.
grant select (cad) on public.profiles to authenticated;
