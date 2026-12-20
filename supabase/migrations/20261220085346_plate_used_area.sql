-- Nest parts (MANUFACTURING.md, phase 5b): where a plate has already been cut, so the next layout
-- on it goes around those spots. A list of outlines in mm, from the plate's corner, x along its
-- long side: [{ "poly": [[x, y], ...], "parts": ["3004"], "at": "...", "by": "..." }].
-- Written when someone marks a nest as cut ("Some left"), or marks the spots by hand.
alter table public.plates add column if not exists used jsonb not null default '[]'::jsonb;
