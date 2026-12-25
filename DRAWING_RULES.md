# Drawing rules

How Claude makes workshop drawings for team 1577. Decided with Yoni on 2026-12-24 and 25, from 14 of the team's own drawings (`Creations/Drawing examples/`).

- **State (25 Dec, evening):** steps 1 to 4 and step 6 are live: the drawing tools, the automatic flow, revisions, "Waiting for clearance", PVC, and the new layout format in the `drawing-rules` article. Next is step 5: Yoni connects Claude, opens a new robot and uploads a real subsystem.
- **Related:** DRAWING_TRAINING.md (the training loop and the engine), ONSHAPE.md (released parts that change), ONSHAPE_CLAUDE.md (how the dock starts a Claude chat).
- Lines marked **(Claude's proposal)** haven't been confirmed by Yoni.

## Who does what

- The script loads, renders and measures the part. Claude decides everything else: views, zero, dimensions, what's missing, if it makes sense.
- Claude never types a measured number. Dimensions point at places on the part and the script measures them.
- **Have a brain.** When something doesn't add up, ask the CAD person before finishing the drawing. Never guess and never round.
- The people to ask: the CAD person who releases the part, and the CAD lead of the subsystem.

## Every drawing has

1. Part name, part number, subsystem, version, material, tolerance, scale, who made it. Get them from Steamhub and Onshape. "Aluminium", not "Alu".
2. An isometric view.
3. The quantity in big text ("2X") when more than one is made. Nothing when it's one.
4. All overall sizes, also when a size seems obvious.
5. A "BREAK SHARP EDGES" note, and the symbol that says how the views are arranged (projection symbol).

## Numbers

- Everything is in mm, never inches. Thread names like #10-32 stay as they are **(Claude's proposal)**.
- **No calculator.** The student never has to add or subtract. No chains of dimensions (3010: 2, 1, 43.98, 1, 2 is bad).
- No missing dimensions. Every feature has its position in both directions, also when it's centred.
- An odd number like 11.98 at ±0.1 is probably 12. Ask the CAD person, never round it.

## Zero

- **Lathe:** zero is the outermost face of the thin end. 3006 should be 12 and 16 from the thin end, not 4 and 16 from the flange.
- **Lathe, steps on both ends:** the student flips the part, so each end is measured from its own face, plus the total length once.
- **Short part with features on both ends (3010):** not clear if it gets flipped. Ask the person.
- **A groove** is given by both its edges from zero: 7.94 and 8.94, not 7.94 and 1. Its diameter is always there.
- **Mill:** every hole gets its distance from one zero, because the mill has a digital readout. Equal spacing is written as distances from zero too (10, 30, 50, 70) **(Claude's proposal)**.
- The line of a distance to a hole runs all the way to the hole's centre, both ways (Yoni, 25 Dec). The tool does it by itself.
- The mill's zero corner changes from part to part. Claude picks it and marks it.
- **Long profiles** are flipped on the mill, so each end has its own zero. With many holes along the length, the flip may be in the middle.
- **Slots:** dimension to the centre of the round end, plus the width and the radius.

## Views

- Long parts lie horizontal with a break in the middle, so the ends are big enough to read.
- Show the face that has the holes. Don't draw a side that shows nothing.
- One section view that shows everything is better than a normal view plus a section.
- A cutaway must not hide something else. On 3011 it hid that the hex is turned round for the first 12 mm.
- Enlarge until the smallest feature has room for its dimensions.
- **Scale:** the title block has the main scale. A view in another scale says so below it, including the isometric. When all views share one scale, only the title block says it. 1:5 means smaller, 5:1 means bigger.
- An exploded view of where the part goes is optional.

## Readable

- Text is horizontal and in capitals. Nothing overlaps: not text, lines, other dimensions or the title block. Title block text fits its box.
- Diameters go to the right of the round view, with room made for them. The length goes centred below the part.
- If a view is in the way, move it.

## Symmetric parts

The symmetry symbol (two short lines across the centre line) and the word "SYMMETRIC". Not "BOTH ENDS". Then only one side needs dimensions.

## Holes and threads

- Same order every time: **tap above the dimension, THRU below it.**
- "THRU" in capitals when it goes through everything. The depth symbol is ↧. A "V" means countersink, so it's only used for a real countersink.
- Count equal holes: "2X".
- A Ø5 hole that goes through is an M5 screw hole, no tap. A Ø5 hole that stops inside (a shaft end) is an M5 tap.
- CAD people often draw the screw's size. The drawing says the tap and its drill.

| Thread | Drill |
| --- | --- |
| M5 | 4.2 |
| M6 | 5 |
| 1/4-20 | 5.2 is what Yoni said, 5.1 is the standard and what the code has |
| #10-32 | 4 |

- **Depth:** one number is both the drill depth and the thread depth: drill 25 and thread as much of it as the tap can. Two depths only when the CAD person wants a shorter thread.
- **A long thread** (37 mm through on the profile block): ask the CAD person if all of it needs thread.
- **Tap or screw hole not clear:** ask the person. Neighbouring parts in the STEP are a hint.
- **Holes that meet inside** can be right (they do on the profile block), but the drawing shows it.

## Stock

- STOCK in capitals, once, near the dimensions it belongs to, where there's room. It stands by itself at the corner of the view, never inside a dimension: "20 STOCK" made the 20 hard to read (Yoni, 25 Dec).
- Stock means we have that size, so nobody machines it. Check Steamhub's stock, including pieces already reserved.
- If we don't have it, tell the CAD person before release. A hole can be made bigger, never smaller, and a long tube can't be bored.

## Tolerance

- ±0.1 mm normally, ±1 mm for parts longer than 300 mm (Yoni, 25 Dec, replaces ±0.5). When it's not clear, ask the CAD person.
- **Bearing seats:** ±0.1 is too loose (Ø12.8 doesn't go into 12.7). Talk with the CAD person.

## CNC

**Decided by Yoni, 25 Dec:** the engine draws only the parts made only on the CNC (the plate drawing). Claude draws everything else, from the person's own chat. The old Claude drawings through the paid API are removed.

- A part made only on the CNC keeps the minimal drawing: width, thickness and bearing checks.
- **A part that goes to the mill after the CNC** needs everything the mill does: hole positions, taps, depths. The profile block is the example.
- A chamfer is written "3 x 45°" and points at the edge.
- 3D prints and bought parts get no drawing.

## The flow (Yoni, 25 Dec)

- **Same as today's website, only the drawings are better.** Upload the STEP, it splits into parts and machines, and Claude's drawings go up by themselves. People look over them, change what's wrong, and release.
- **No approve button.** Release is available as it is now.
- Steamhub starts a Claude chat by itself, on the person's own plan, through the connector and not the paid API. Everybody will have a plan. That chat is their drawing chat for this version.
- **Changes work both ways:** a comment on the part in Steamhub, or a message in the chat.
- **Revisions:** the number is on the printed drawing, in a big triangle in the middle of the drawing, not in the title block (Yoni, 25 Dec), and in Steamhub. Paper says 3 and Steamhub says 5: the paper is old. It goes up when a released part gets a new drawing. No QR code needed for this.
- **The part changed while someone is making it:** they get a notification and aren't blocked. When they finish, the part is held as "Waiting for clearance" instead of done, and they go on with other work. When the CAD lead clears it, it becomes done.
- The rules live in Steamhub's knowledge (the `drawing-rules` article), so every Claude on the connector reads them by itself.

## How the flow is built

- **Start:** `supabase/functions/claude-chat` (action `draw`, `change`, `again`, `stop`, `connect`, `disconnect`). It presses the API trigger of the person's own Claude task. A chat that's still listening or drawing for that subsystem gets the job instead of a new one.
- **Token:** in Vault (`claude_task_<user id>`), readable only by that function. The person pastes it in the account menu, "Connect your Claude". Never in chat, never in the repo.
- **Connector tools:** `supabase/functions/mcp/drawjobs.ts`: `draw_start`, `draw_next`, `draw_skip`, `draw_done`, and `job` and `question` on `draw_part`.
- **Database:** `20261225160000_drawing_jobs.sql`: `claude_tasks`, `draw_chats`, `draw_jobs`, `draw_items`; `parts.revision`, `clearance_at`, `changed_at`. The database itself raises the revision and holds a part whose CAD changed while it was being made.
- **Pages:** `src/lib/drawJobs.ts`, `src/components/ClaudeDrawings.tsx`. Without a connected Claude the pages work as before.
- **Sent to Claude at upload:** every part with a drawing, except parts that are only cut on the CNC and parts Claude already drew in this shape.
- **Not known yet:** how long a full subsystem takes and how much of the plan it uses. Someone without a connected Claude can't answer Claude's questions on the page.
- **Going live, in this order:** the migration, `claude-chat` and `mcp` (deploy with `--no-verify-jwt`), the "Layout format" section into the live `drawing-rules` article, then the site.

## The examples

| Part | Good? | What it teaches |
| --- | --- | --- |
| 3011 hex shaft | Bad | The cutaway hides the turned end. The hole is 1/4-20 if its drill is 5.2 |
| 3010 short hex | Bad | Chain of dimensions, no isometric, no groove diameter |
| 3003 spacer | Bad, then good | 3:1, diameters on the right, length centred |
| 3021 tube | Good | One STOCK, a break, isometric marked 1:4 |
| 3018 hex shaft | Can work | Text on its side, no STOCK, no isometric |
| 3017 tube | Can work | Diameters hard to read. The outline dips near both ends: maybe cross holes nobody dimensioned |
| 3023 hex with groove | Can work | Should be one section view, 8.94 instead of 1 |
| 3006 bushing | Good | Except the zero (12 and 16) and the scale (4:1) |
| Spare profile | Bad, then good | Show the face with the holes, position in both directions |
| Spare profile block | Pretty good | CNC and then mill |
| Bottom spare roller | Bad, then good | Horizontal with a break, slot to the centre of its radius |

The 3D files of 3006, 3018 and a 749.7 mm profile (3206) are in the local intake STEP (`Creations/Test STEP/Full Season Flow test/Intake 2026 Season/1577-2026-3000.step`).

## Plan

1. Rules into the live `drawing-rules` article.
2. Drawing tools: break, cutaway, scale per view, radius, chamfer, symbols, zero mark, any corner, overlap warnings, the drill table, revision in the title block.
3. Practice on 3006, 3018 and the 749.7 profile, next to Yoni's own drawings. Then parts he picks.
4. The automatic flow: upload starts the chat, drawings go up by themselves, comments reach Claude.
5. One full real subsystem from Yoni.
6. Revisions, "Waiting for clearance", PVC and other materials.

The profile block (CNC then mill) isn't relevant any more. Its rules stay.

## Known problems in the code

- `src/lib/step/engine.js` (the script's own drawings, not Claude's): no M6 in `TAPS`, because a 5 mm drill hole looks the same as an M5 screw hole. Tube holes past 400 mm are measured from the far end, which doesn't fit one zero.
- Cutaways work on shafts and spacers with a bore along the middle, not on blocks or tubes.
- The revision triangle draws when it gets a number, but Steamhub doesn't count revisions yet (step 6).
- Whether a size is STOCK isn't checked by the drawing tool. Claude has to look in Steamhub's stock.
- `draw_part` puts a drawing live right away. That's what Yoni wants, but it needs `undo_drawing` to work well.
- The database stops a changed part from being started, but not one that's already being made.
- Materials have no PVC.

## From the first real run (25 Dec)

- **Every dimension's line reaches the part, on both sides.** Where the part is thinner on one side, that line goes further in, to the real edge. It never stops at the outline's corner. The tool does it by itself.
- **Bought parts get no drawing, and aren't opened to find out.** The name decides it before the run starts.
- Onshape's new exporter calls every product "0". `readAssembly` in `engine.js` then takes the name from the place where the part is used, or from its solid. Checked on Yoni's file: all 53 names are the same as in the 7 November export.

## Model test (started 25 Dec)

Same STEP each time (1577-2026-3000, 53 different parts), a new robot for each model, one at a time.

| Model | Parts to draw | Time | Drawn | Skipped as bought | Questions | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Opus | 25 (names were broken, 16 with names) | 24 of 25 in 9 min | 17 | 7 | at least 8 | Robot deleted, no drawings kept. Needs a new run to compare |
| Haiku | 16 | 9 min 50 s, about 37 s a part | 15 | 0 (the profile block, 3205, was skipped instead of drawn, because its hole depths were unclear) | 8 | Yoni, during the run: "haiku is good for this". Wrote BREAK SHARP EDGES a second time on all 15 (the tool drops the repeat now). Asked about an Ø5 hole although the rule says Ø5 is an M5 screw hole |
| **Sonnet** | 16 | 10 min 22 s, about 39 s a part | 16 | 0 | 6 | Cutaways on the spacers, the profile block drawn in full, no repeated notes, no question about Ø5. The word STOCK floats away from its Ø on 3006 and 3020 |

**Decided by Yoni, 25 Dec: Sonnet draws all the parts.** No split by part type, no new Opus run. The model is picked in each person's own task in Claude; Steamhub can't set it. Haiku asked about 25.99, 21.99 and 9.99, but the real sizes are 26, 22 and 10: the outside size Steamhub reports is a hair small on round parts.

**Yoni said to remove them on 25 Dec, during the Haiku run:** the engine's own drawings of everything except CNC-only parts, and the old paid Claude drawings with their upload check. Built the same day, goes live when he says so. A part Claude hasn't drawn says "No drawing yet" on its page, and prints as a page that says the same.

Questions can be answered right under them on the subsystem page.

## Layout format (new tools)

Also in the live article since 25 Dec. Code: `src/lib/step/free.js` (what can be asked, measuring, checks) and `src/lib/step/sheet.js` (putting it on the paper).

`{ scale, views, dims, special, tolerance?, iso?, qty? }`. Places on a view are in mm from its bottom-left corner. The tool measures, and refuses a place that isn't on the part.

**A view:** `{ view: front|back|top|bottom|left|right }` plus any of:

| Key | What it does |
| --- | --- |
| `pos` | main, above, below, left or right. Or `x`, `y` on the sheet |
| `scale` | Its own scale, written below it |
| `break` | `true` finds the empty middle by itself, or `[from, to]`. `length`: how long to draw it, in sheet mm |
| `section` | `true` cuts the whole view open |
| `cut` | `[from, to]` or a list of them: only that piece is cut open |
| `hidden` | `true` shows hidden lines |

**Dimensions** (`type`, `view`, and):

| Type | Keys |
| --- | --- |
| `h`, `v` | `from`, `to` (a number, or left/right/bottom/top), `side`, `at` (where the line starts from), `suffix`, `prefix`, `dia: true` |
| `baseline` | Several lengths from one zero: `from`, `to: [..]`, `axis` x or y |
| `ordinate` | Many holes: `axis`, `from` (any edge, also top and right), `points`, `side` |
| `hole` | `at`, `count: true` for "2X", `thread` (M5, M6, 1/4-20, #10-32, or "none"), `thread_depth` only when it's shorter than the drill |
| `diameter` | `at` a point on the circle |
| `radius`, `chamfer` | `at` near the corner or the slanted edge |
| `zero` | `at: [x, y]`, y `null` for the middle |
| `symmetric` | `axis` x or y. Refused when the part isn't the same on both sides |
| `stock` | The word STOCK at the view's corner. `corner`: top-right (default), top-left, bottom-right, bottom-left |
| `leader`, `text` | Words only |

The answer has `warnings` (text on text or on lines, off the sheet) and `missing` (sizes nobody gave). Both should be empty.

- Tolerance is ±0.1 by itself, and ±1 when the part is longer than 300 mm.
- A Ø5 hole that stops inside a shaft's end becomes "M5 TAP, Ø4.2" by itself. A hole drawn at 5 mm that should be M6 needs `thread: "M6"`.
