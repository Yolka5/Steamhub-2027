# Drawing training

> **Changed 25 Dec 2026:** the engine draws only parts made only on the CNC, and Claude draws the rest from the person's own chat (DRAWING_RULES.md). The paid drawing features are gone: the upload check (`part_review`), `drawing`, `drawing_edit`, `drawing_notes`, and the Claude drawings tab. What follows about them is history.

**The rules Claude draws by are in DRAWING_RULES.md.** Read that first.

A place to keep improving the drawings Steamhub makes from STEP uploads. Admin only, at
`/manufacturing/drawings`, linked from the label page. Nothing here reaches the workshop: training
parts live in their own tables and their own storage folder, never in `parts`.

The loop:

1. **Upload** STEP assemblies. They're split into parts the same way a real upload splits them
   (same worker, same engine), and every made part gets its drawing.
2. **Claude checks** every training drawing with the same `part_review` prompt the real upload uses
   (about $0.015 a part).
3. **Review** one drawing at a time. G = looks right. Otherwise: tap the drawing for a numbered pin,
   drag for a box, each with a note. Tick fix chips. Correct what the engine picked (made/bought,
   route, material, shape). Mark each of Claude's findings right or wrong. Enter saves.
4. **Claude's notes**: "Update Claude's notes" asks Claude to turn the feedback into short rules.
   Each rule is approved, edited or dropped by an admin. Approved rules (at most 30) are added to the
   `part_review` prompt for real uploads and training uploads alike.
5. **Engine updates**: when Yoni says *"look for engine updates"* in a Claude session, Claude follows
   the procedure below, changes the engine, and Yoni re-checks the redrawn examples.

## Decisions (round 1, 2026-11-22)

| # | Question | Answer |
|---|---|---|
| 1 | Where training parts live | Own tables (`drawing_*`), own storage folder `parts/training/` |
| 2 | What you drop | Assemblies, split like a real upload. Bought parts kept, no drawing |
| 3 | Same shape twice | One example per shape (sig); repeats are counted and skipped |
| 4 | Reviewing | One big drawing at a time. ← → move, **G** looks right, Enter save, S skip |
| 5 | Marks | Tap = numbered pin, drag = box, each with a note |
| 6 | Fix chips | Views, Dimensions, Scale, Bends, Holes, Layout, Other. CNC has no "missing dimensions" |
| 7 | Engine picks | Made/bought, route steps, material, shape class. Scored by Re-score all on the Engine updates tab |
| 8 | Claude on training parts | Yes, and each finding is marked right or wrong |
| 9 | Claude's memory | Distilled rules, approved one by one, at most 30 in the prompt |
| 10 | Engine updates | The procedure below, with before/after re-checks |
| 11 | Who | Admins only |
| 12 | Real parts | Later: a "Teach" button that copies a real part into the training set |

Pictures were made (`Creations/drawing-training-*.jpg`); the clickable demo was skipped on request.
Steamhub's own tokens: the main button and selected chips are orange (`--main`).

## Data

Migration `supabase/migrations/20261122114356_drawing_training.sql`. Every table is admin only (RLS
`is_admin()`); the `claude` function uses the service role.

- `drawing_uploads`: one per dropped file set. Counts of parts, drawings, bought, repeats. `test`
  marks rows made while testing, so they can be removed.
- `drawing_examples`: one per distinct shape (`sig` unique). Name, qty, size, geometry path, and what
  the engine picked at upload: `custom`, `machine`, `route`, `why`, `material`, `cls`. Claude's
  findings (`claude_findings`, `claude_at`, `claude_engine`). `status`: todo / right / corrected / skipped.
- `drawing_reviews`: one per example per engine version. `verdict` right / corrected / skipped, and
  for a re-check after an engine update: fixed / partly / not_fixed / worse / still_right / broke.
  `fixes text[]`, `marks jsonb` (pins and boxes in drawing fractions, with notes), the corrected
  `made`, `route`, `material`, `cls`, `claude_marks jsonb` (each finding right or wrong), `note`,
  `drawing_path` (the drawing as reviewed, gzipped SVG, so "before" survives an engine change) and
  `engine_meta` (cls, template, scale).
- `drawing_lessons`: Claude's notes. `text`, `kind` (drawing / route / bought / engine_gap),
  `sources` (how many corrections), `status` proposed / live / dropped.

`ENGINE_VERSION` in `src/lib/drawing.ts` is stamped on every review. Bump it with every engine change.

## Claude

The `claude` function:
- `part_review` takes either `part_id` (real upload, as before) or `example_id` (training). Both get
  the live lessons appended to the system prompt. Training findings are stored on the example, not
  in `part_reviews`.
- `drawing_notes` (admin only): reads reviews since the last notes plus the current rules, and
  proposes new rules as `proposed` lessons. About $0.10 a run.

## Look for engine updates (the procedure)

When Yoni says **"look for engine updates"** (or "I finished the feedback, read it and implement"):

The feedback is never in a file: it lives in the `drawing_*` tables on live. Read it with SQL
(service role / Supabase MCP), not from the page.

1. Read the open feedback: every `drawing_reviews` row on the current `ENGINE_VERSION` with verdict
   `corrected`, plus re-checks that came back `not_fixed`, `partly`, `worse` or `broke`. Group by fix
   chip, shape class and route, and read the pin notes.
2. Write a short list of proposed engine changes, each with the number of examples behind it and the
   files it touches (`src/lib/drawing.ts`, `src/lib/step/engine.js`, `src/lib/step/classify.js`,
   `src/lib/mfg.ts` for material). Wait for Yoni to pick. CNC drawings stay minimal (width and bearing
   checks only) unless Yoni says otherwise.
3. Make the picked changes and bump `ENGINE_VERSION`.
4. Re-score: on the page's **Engine updates** tab, press **Re-score all** (in the dev server, signed in
   as admin). It runs today's engine on every reviewed example: route and made/bought against the
   right answers, shape class, and which drawings now come out different (shape, template, scale).
   Note the numbers before and after the change.
5. Yoni opens **Engine updates** on the page: each example reviewed on an older engine shows the old
   drawing next to the new one. Fixed / Partly / Not fixed / Worse (G = fixed); a "looks right"
   example gets Still right / Broke. Those answers are the score, and the next "look for engine
   updates" starts from what's still open.
6. If a rule in Claude's notes was an engine gap that is now fixed, drop it.
7. **Claude drawings** (CATALOG.md phase G, added 2026-12-06). The **Claude drawings** tab holds
   Claude's layout next to the engine's for each Lathe/Mill example. Yoni's verdict is
   `drawing_examples.ai_verdict` (`claude` / `engine` / `same`, with `ai_verdict_at`) and his note on
   the layout is `drawing_examples.ai_note`. Read every judged example with SQL, group the notes, and
   propose changes to the layout prompt (`DRAW_SYSTEM` in `supabase/functions/claude/index.ts`) or to
   the candidates the engine offers (`candidateViews` / `mergeDims` in `src/lib/step/engine.js`).
   The 25 newest notes already go to Claude with every layout request (`drawingLessons`), so a note
   helps straight away; the prompt change makes it stick. When Claude wins most verdicts, propose
   turning on `CLAUDE_DRAWINGS_AT_UPLOAD` in `src/lib/claude.ts`.

## Phases

1. **Database**: the migration above. Applied by hand in the SQL editor if `apply_migration` is blocked.
2. **Upload and review page**: `src/pages/mfg/Drawings.tsx`, `src/lib/training.ts`, styles at the end
   of `src/styles/mfg.css`, the route in `App.tsx`, a link from the label page.
3. **Claude**: `example_id` and lessons in `part_review`; `drawing_notes`; the Claude's notes tab.
4. **Engine updates**: the before/after tab and Re-score all.
5. **Test** on dev with the 2026 intake assembly (upload marked `test`), then remove the test rows
   and files.

## Built (2026-11-22)

All phases are built. The database and the `claude` function are live; the app code is local and
not committed, so steamhub1577.com shows the page once it's committed and deployed.

- **Database:** `20261122114356_drawing_training.sql`, applied on live.
- **Function:** `claude` version 5 (example_id in `part_review`, `drawing_notes`).
- **App:** `src/pages/mfg/Drawings.tsx` at `/manufacturing/drawings`, `src/lib/training.ts`,
  `ENGINE_VERSION` and `trainingDrawing()` in `src/lib/drawing.ts`, `checkExample` and
  `writeDrawingNotes` in `src/lib/claude.ts`, styles at the end of `src/styles/mfg.css`, a link from
  the label page.

Tested on dev with the 2026 intake assembly, as a test upload. All test rows and files were removed
afterwards.
- Upload: 84 parts, 48 drawings, 36 bought, in about a minute. Claude checked the 48 for $0.67.
- Review: pins, boxes, fix chips, route correction, Claude right/wrong, G and Enter all saved as
  expected, with the drawing snapshot and engine meta.
- Claude's notes: with 2 reviews, Claude correctly proposed nothing (rules need two reviews).
- **Notes at the end of the system prompt were ignored**: a "don't flag cross holes" note left the
  cross-hole finding in place. Notes now go in the request, right before the answer, and say they
  win over the general checks (never over the fixed rules). With that, the finding went away.
- Engine updates: before/after drew, G saved "fixed", Re-score all gave route, made/bought and shape
  scores and listed the route miss.

Found on the way (not changed, waiting for "look for engine updates"): Claude flagged swapped
diameter labels on 6 of the 48 intake drawings (turned parts with a bore: the Ø of the bore points at
the outer circle and the other way round). That's an engine bug, the same one ONSHAPE.md phase 4 saw.

Not done:
- Real parts can't be copied into the training set yet (decision 12, later).
- The page is desktop-first. It works on a phone, but tap-to-pin is fiddly on a small screen.

## Engine 2026-12-06: fillets on turned parts

Yoni, on the Claude drawings tab: "the render is broken, it doesn't make sense". Side views of turned
parts had gaps: the spool's waist, the step between a bushing's flange and its hub. Cause: a rounded
edge (a torus in the STEP) is stored as a face of kind `other`, and the engine drew no outline for
it, so only the circles at its two ends showed. Fix in `src/lib/step/engine.js`
(`filletSilhouettes`): a face bounded by two full circles on one axis gets an outline on both sides
of the axis, the arc that runs on smoothly from the neighbouring face (plane, cylinder or cone) and
ends on the other circle. A fillet inside a bore is drawn hidden. Works on the stored geometry, no
re-upload. `ENGINE_VERSION` is now `2026-12-06`, so reviewed examples show up under Engine updates
for a re-check.

## Engine 2026-12-22: labels on turned parts (not pushed yet)

Two generator bugs from the Onshape work. Circles on one centre had their diameter labels swapped:
the leaders now fan out, 50° to 80°, the largest circle lowest, so each label points at its own
circle. And long subsystem, part and robot names shrink to fit the title block. Checked on 6 turned
parts of the sample intake, before and after. `ENGINE_VERSION` is `2026-12-22`, so reviewed examples
show up under Engine updates for a re-check. The live connector bundles the older engine until `mcp`
is deployed again.

## Change the drawing (2026-12-06, built and live)

Yoni: "after the engine makes the drawings ... there needs to be a place to send changes to Claude
to change the drawing live, so we can do changes fast."

- Part page, under the drawing, for every part with a drawing (Lathe, Mill, CNC, Gerong, Bend): a
  **Change the drawing** box. Enter sends. Claude gets the drawing as it is now and the sheet with
  every dimension the engine measured, numbered, and returns the whole new layout (keep, sides,
  views, note) plus a one-line reply. It can add, drop or move measured dimensions, add or drop
  views and set the SPECIAL note; it says so when a request needs something it can't do (a new
  number, threads, material).
- Undo steps back through this visit's changes; "Start over from the engine's drawing" clears it.
  Each change is logged on the part (history "Drawing changed") and in `drawing_edits` (request,
  reply, done all/some/none, the layout), which is where to look for engine improvements.
- Layouts now store `machine`; `aiFor()` in `src/lib/drawing.ts` uses a layout only for the machine it
  was made for (older ones: Lathe and Mill).
- `claude` function v13, feature `drawing_edit`, effort low, cap 300 a day per person.
- Migration `20261206113619_drawing_edits.sql` (live).
- Tested on a real Lathe part (then restored): "put the 17 below the side view and add the bore" moved the 17 and said the bore was already shown. About 15 seconds and $0.026 a change. Undo worked.

## Claude draws through the connector (2026-12-20, built)

Yoni: "in the season we will use claude and the mcp to make and change drawings in steamhub, so we
need to build a system that lets claude build the drawings, not with just the script, with the mcp".

Decided (round 1, 2026-12-20):

| # | Question | Answer |
|---|---|---|
| 1 | How much control | **Full freehand**: views, where they sit, scale, every dimension, callout, leader and note |
| 2 | Goes live? | **Live, with undo**: straight to the workshop, logged as through Claude, `undo_drawing` puts it back |
| 3 | Which parts | **Every drawn part**: Lathe, Mill, CNC, Gerong, Bend. CNC still starts minimal |
| 4 | The website's Change the drawing box | **Kept**, for people without a seat |

How it works:

- **Freehand, but every number is measured.** Claude never writes a size. A dimension points at
  places on the part (an x or y in a view, a point on a circle), `src/lib/step/free.js` snaps each one
  to the real geometry (0.3 mm) and measures it. A place that isn't on the part is refused with the
  nearest edges, so a drawing can't carry a made-up number.
- **Claude sees what it made.** The connector draws the sheet with the same engine the website uses
  and sends it back as a PNG (resvg-wasm and the DejaVu font, read from the npm registry once per
  cold start), with the measured values and warnings: views, callouts, text, the 3D view and the
  quantity overlapping each other, the title block, the notes, or running off the sheet.
- **Tools** (`supabase/functions/mcp/drawings.ts`): `get_drawing` (picture, current layout, geometry:
  each view's size, x and y of its edges, holes with callouts, plus the mentor's live notes),
  `draw_part` (whole layout, `preview` draws without saving), `undo_drawing`, `reset_drawing`.
  No Claude API calls: the thinking is on the person's seat.
- **Rules** are the knowledge article `drawing-rules` (the layout format plus what a good drawing has,
  taken from `DRAW_SYSTEM`). Mentors edit it in Steamhub.
- **Stored** as `parts.ai_drawing` with `free` (the layout as drawn), `by`, `why`, `model: 'connector'`.
  `aiFor()` in `drawing.ts` draws it on the part page ("Drawn by Claude"), in PDFs and for the workshop.
  A layout that stops drawing (an engine change) falls back to the engine's drawing.
- **History:** every change is a part event `drawing_changed` (via claude) and a `drawing_edits` row
  with `before` (what was there), which is what `undo_drawing` puts back. The website box's own
  changes have no `before`; undo from the connector says so.
- **The website box on a freehand drawing** starts from the engine's dimensions (it can only pick
  engine candidates). The part page says so under a freehand drawing.
- `get_drawing` turns the engine's drawing into a layout (`engineLayout`), so Claude starts from what
  the engine made. Plate bearing notes come over as a diameter with the note as suffix.
- Migration `20261220095311_connector_drawings_rules.sql`: `drawing_edits.before` and `via`, members
  insert their own edits, members read live lessons, the `drawing-rules` article.
  (`20261220095237_connector_drawings` is an empty one recorded by mistake.)

Tested 2026-12-20: free.js on demo plates and spacers (snapping, refusals, overlaps caught, the engine
layout redrawn the same); the tool code in Deno against a fake database (get, preview, refuse, save,
read back, undo twice, reset, bought refused, PNG made); the part page drawing a freehand layout.
**Not tested:** a real signed-in Claude using the tools on a live part. First thing to try.

Next: use it on real parts for a week, then tune `drawing-rules` from what goes wrong. Ideas not
built: dimensions between two features in different views, chamfer and thread symbols, a section on
any view, rotating a view.
