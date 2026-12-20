-- A DXF attached by hand to a CNC part (the part page's "Attach a DXF"). When set, every DXF of
-- the part (download, CNC Home zip, Nest parts) uses this file instead of the one made from the
-- STEP. The file lives in the 'parts' bucket under own-dxf/<part id>/.
alter table public.parts add column if not exists own_dxf_path text;
