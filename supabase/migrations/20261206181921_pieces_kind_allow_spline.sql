-- Spline shaft pieces (kind 'spline', prefix SP) were in the app but not allowed by the table's
-- kind check, so saving one failed. Applied on live 2026-12-06 18:19 UTC.
alter table public.pieces drop constraint pieces_kind_check;
alter table public.pieces add constraint pieces_kind_check check (kind = any (array['round_tube','round_rod','rect_tube','angle','flat','hex','spline','other']));
