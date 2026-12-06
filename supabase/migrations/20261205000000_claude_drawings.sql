-- Claude drawings (CATALOG.md phase G). The engine lists every dimension it could draw; Claude picks
-- which to keep, which side each goes on and which views; the choice is kept here and the engine
-- redraws from it, so every number still comes from the geometry.
-- { geometry, engine, views[], keep[], sides{}, note, why, model, at }
alter table public.parts add column if not exists ai_drawing jsonb;
alter table public.drawing_examples add column if not exists ai_drawing jsonb;
-- Which drawing wins on a training example, judged side by side.
alter table public.drawing_examples add column if not exists ai_verdict text check (ai_verdict in ('claude', 'engine', 'same'));
alter table public.drawing_examples add column if not exists ai_verdict_at timestamptz;
