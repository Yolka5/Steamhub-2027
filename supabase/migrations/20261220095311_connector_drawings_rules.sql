-- Drawings through the connector (DRAWING_TRAINING.md, "Claude draws through the connector").
-- The connector works with the person's own token, so it needs the rights the claude function had
-- through the service role: write a drawing edit as yourself, and read the mentor's live notes.

alter table public.drawing_edits add column if not exists before jsonb;
alter table public.drawing_edits add column if not exists via text;
comment on column public.drawing_edits.before is 'The layout that was there before this change (connector changes only; {"none": true} for the engine''s), so undo_drawing can put it back.';

drop policy if exists "members add own drawing edits" on public.drawing_edits;
create policy "members add own drawing edits" on public.drawing_edits for insert to authenticated
  with check (public.is_member() and by_id = (select auth.uid()));

drop policy if exists "members read live drawing lessons" on public.drawing_lessons;
create policy "members read live drawing lessons" on public.drawing_lessons for select to authenticated
  using (public.is_member() and status = 'live');

insert into public.knowledge (slug, title, always, sort, body) values ('drawing-rules', 'Drawing rules', false, 10, $body$
How team 1577's workshop drawings look, and how to make one through Steamhub. High-school students make the part on a manual Lathe or Mill (or check a CNC part) from this drawing alone.

## How drawing through Steamhub works
1. get_drawing: the drawing as the workshop sees it now (a picture), its layout, and the geometry: every view's size, the x and y of its edges, its holes with their callouts.
2. Change the layout and send the whole of it to draw_part. Use preview: true while you work; it draws without saving. Look at the picture that comes back, read the warnings, fix, and send again.
3. Save (draw_part without preview) only when the picture is clean and nothing is missing. It goes live to the workshop straight away, marked as made through Claude. undo_drawing puts back the drawing before; reset_drawing goes back to the engine's own.

You never write a number. A dimension points at places on the part, and Steamhub snaps each one to the real geometry and measures it. If a place isn't on the part, nothing is saved and the answer lists the nearest edges.

## The layout
Coordinates in a view: mm on the part, from the bottom-left corner of that view's outline, x right, y up. Coordinates on the sheet: mm on the A4 page (297 x 210) from its bottom-left corner, x right, y up.

- scale: "2:1", "1:1", "1:2"... or "auto" (the biggest that fits).
- views: [{ view: front | back | top | bottom | right | left, x, y }]. x, y is where the bottom-left corner of the view's outline goes on the sheet. Leave x and y out on all views to let Steamhub place them (then pos: main, above, right, left or below). hidden: true draws hidden lines dashed. section: true cuts the front view of a shaft with a bore along it.
- dims, each one of:
  - { type: "h", view, from, to, side: "top" | "bottom", at?, offset? } a horizontal length between two x edges. at is the y of the feature the extension lines start from (default: the outline's edge on that side). offset is mm on the paper from the outline (default: stacked automatically).
  - { type: "v", view, from, to, side: "left" | "right", at?, offset? } the same, vertical, between two y edges.
  - { type: "hole", view, at: [x, y], count?, text_at? } a hole callout with Steamhub's label (size, THRU, depth, tap). count: true adds "x4" for all the same holes in the view. text_at: [x, y] on the sheet for the text.
  - { type: "diameter", view, at: [x, y] } a Ø of a circle in that view: at is a point on the circle (its centre picks the smallest).
  - { type: "ordinate", view, axis: "x" | "y", from: "left" | "right" | "bottom", points: [[x, y], ...] } position of each point from one edge.
  - { type: "leader", view, at: [x, y], text, text_at? } an arrow to the part with a short note, like "BREAK EDGES".
  - { type: "text", x, y, text, size? } text anywhere on the sheet, in capitals.
  - Any measured dimension can take prefix and suffix, like suffix " BOTH SIDES" or prefix "2x ".
- special: one short line in capitals for the SPECIAL note, only when the dimensions can't show it.
- iso: { x, y, w, h } box for the 3D view, or false. qty: { x, y, w, h } for the big "x6", or false.

Keep clear of the title block (198 to 289 across, 8 to 95 up) and the notes (10 to 70 across, 10 to 41 up); stay inside the border (10 to 287, 10 to 200).

## What a good drawing has
- Every size the part's features depend on, once. A turned step: its diameter and its length. A hole: its callout and its position. A slot or pocket: width, length and position. The overall length, width and height.
- Each length appears once on the whole sheet. No copies: not the same length in two views, not the same span twice, not a width that differs only by a fillet or chamfer (keep the outer one).
- Hole positions from one edge in each direction, the same edge for all of them (a baseline). Ordinates when there are many holes, plain dimensions when there are a few.
- Holes the same size share one callout with "x3" (count: true).
- A diameter on a round part goes on the side view or the end view, not both.
- Fewer is better as long as nothing the student needs is missing: 4 to 10 dimensions is normal.
- Views: the main view, plus another only if a dimension is on it or it shows a shape the others hide (the hex end of a shaft, a slot from above).
- Nothing on top of anything: dimensions don't cross the part or each other, at most 3 stacked on one side of a view, a short one near the feature it measures. The warnings tell you about overlaps of views, notes and the title block; check the picture for the rest.
- CNC parts are cut from the file: their drawing stays minimal (the outline size, thickness, and bearing seat checks) unless someone asks for more.
- 3D prints and bought parts have no drawing.
- Threads and taps: the hole callout says it when Steamhub recognises the tap drill. Anything else goes in a suffix or a leader, and in the part's notes (add_note).

## Before you save
Say in one line what you changed (why), so the part's history reads well, like "Moved the hole positions to ordinates from the left edge and dropped the top view."
$body$)
on conflict (slug) do update set body = excluded.body, title = excluded.title, updated_at = now();
