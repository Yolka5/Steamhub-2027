-- Claude drawings (CATALOG.md phase G): the mentor's note on a Claude layout, next to the verdict.
alter table public.drawing_examples add column if not exists ai_note text;
