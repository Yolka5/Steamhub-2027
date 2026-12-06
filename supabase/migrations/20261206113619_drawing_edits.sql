-- Change the drawing (2026-12-06): every request someone typed on a part's drawing, with Claude's
-- answer and the layout it made. Written by the claude function only; read to improve the engine.
create table if not exists public.drawing_edits (
  id bigint generated always as identity primary key,
  part_id uuid not null references public.parts(id) on delete cascade,
  request text not null,
  reply text,
  done text not null check (done in ('all', 'some', 'none')),
  choice jsonb,
  model text,
  by_id uuid references public.profiles(id) on delete set null,
  by_name text,
  at timestamptz not null default now()
);
create index if not exists drawing_edits_part on public.drawing_edits (part_id, at desc);
alter table public.drawing_edits enable row level security;
drop policy if exists "members read drawing edits" on public.drawing_edits;
create policy "members read drawing edits" on public.drawing_edits for select to authenticated using (public.is_member());
