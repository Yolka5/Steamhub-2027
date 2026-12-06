-- Prototypes: a Table block (your own columns and rows), 2026-12-06.
alter table prototype_blocks drop constraint prototype_blocks_kind_check;
alter table prototype_blocks add constraint prototype_blocks_kind_check check (kind = any (array['notes','photos','checklist','proscons','links','calc','stock','chart','table']));
