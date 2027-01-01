# Parts catalog, bought parts, wishlist and stock links

> **Changed 25 Dec 2026:** the engine draws only parts made only on the CNC, and Claude draws the rest from the person's own chat (DRAWING_RULES.md). The paid drawing features are gone: the upload check (`part_review`), `drawing`, `drawing_edit`, `drawing_notes`, and the Claude drawings tab. What follows about them is history.

A living plan for this batch of work (asked 2026-12-04). It covers five things Yoni asked for together:

1. A big catalog of off-the-shelf (COTS) parts from the FRC vendors, with pictures, prices and links, used by bought parts after an upload and by the wishlist.
2. Drawings: where the drawing engine stands and the path to Claude making drawings (documented, decision below).
3. Moving subsystems between robots, so a project like Woodbot can become its own robot without asking Claude.
4. Bought parts and stock talking to each other (bearings we have, shaft we can cut), and later through the connector and Onshape.
5. Materials: type a new one, it's saved for everyone; typos like "wood18" get fixed; more wood thicknesses.

**Every session that works on this:** read this whole file first. Before ending, update **Status**, add to **Decisions** (date, what, Yoni's own words where they matter) and move answered questions into the answers log. Mark anything you propose as a proposal until Yoni agrees.

---

## Status

- **Phase:** A to G built and live (2026-12-04), uncommitted until the end-of-day push. H waits (its own project).
- **Next step:** Yoni checks each phase; judge the Claude drawings in training (`/manufacturing/drawings?tab=claude`) before trusting them on real parts.
- **Yoni will:** train the drawing examples more today (`/manufacturing/drawings`), with Claude, after this planning.
- **Remember when the team Claude account lands:** move the API key; the catalog match and Claude drawings run on Yoni's key until then (see CLAUDE_IN_STEAMHUB.md).
- **Not committed (from before this batch):** Gerong machine, bearing stock, material picker, plate delete, sign-in lock fix. Their migrations are already on live.

---

## What Yoni asked for (2026-12-04, his words, shortened)

- "Fetch data, pictures, and a lot of stuff from places like AndyMark, WCP, ThriftyBot, CTRE... all of the [off-the-]shelf [parts] that could be bought. Also Molex." So that "when the system picks up a bought part after importing, it gives the image and all of that stuff", and the wishlist "can just pick something from our big database, with pictures and costs".
- Drawings "aren't very good", and Claude will probably be needed to do every drawing. Not sure whether now or later, "but we need to document it somewhere".
- Robots and subsystems need more flexibility: Woodbot's subsystems were opened inside "Before season Projects" instead of a Woodbot robot. "Instead of asking you to move it, I want to be able to do that."
- "Steamhub knows what bearings I have, and it also knows that I imported my subsystem with said bearings... because everything is connected, we can use all of the info we have." When a subsystem is exported, bought parts should say what we have and what we don't.
- Materials: type a new one ("bumper", "foam") and it's saved for everyone and the next time; more than one wood thickness; "wood18" without a space gets corrected.

---

## Research findings (2026-12-04)

### The vendors' catalogs can be read, legally and cheaply

| Vendor | How | Size today | What each item has |
| --- | --- | --- | --- |
| WCP (wcproducts.com) | Shopify public product list (`/products.json`) | 2,289 products, 2,293 items | SKU (WCP-0991), title, price, picture, weight in grams, in stock or not, category tags |
| AndyMark | Shopify, same | 1,973 products, 6,194 items (colours, sizes) | SKU (am-2647), same fields |
| ThriftyBot | Shopify, same | 265 products, 529 items | SKU (TTB-0368), same |
| CTRE store | Shopify, same | 294 products, 791 items | SKU, same. Also resells WCP items (Krakens are WCP-0940, WCP-0941) |
| Redux | Its own public product list | small | to check |
| REV | BigCommerce. A product sitemap (about 400 pages) and each page carries structured product data (name, SKU, price, picture) | about 400 product pages, many SKUs each | same, read page by page |
| Swyft, Playing With Fusion, Brushland | Small sites, page by page | small | to check |
| VEX / VEXpro, Studica, Brushland | Block automated readers with a "checking your browser" page | | Only by hand, or skip |
| McMaster-Carr | Its terms forbid scraping; its API is for approved business customers | huge | Skip; keep screws as today (hardware) |
| Molex | Connector maker, hundreds of thousands of parts | huge | Not a fit to pull whole. Either a small hand-picked list of the connectors the team uses, or Digi-Key / Mouser, which have free APIs. To ask what Yoni means. |

- The four Shopify stores were pulled in full in about a minute (one request a second), about 4,800 products and 9,800 items. Stored in Steamhub that's a few MB of database, nothing.
- Pictures are on the vendors' picture servers (Shopify's CDN can serve any size, e.g. a 200 px thumbnail). **Proposal: link to them, don't copy them.** Copying 10,000 pictures would fill the free 1 GB file storage; links cost nothing and stay current. They're vendor pictures used inside a members-only team tool with a link back to the vendor's page.
- Keeping it fresh: a weekly job (Supabase edge function + pg_cron) re-reads each vendor and updates prices, pictures and "in stock". About 30 requests for the Shopify stores; REV is read in batches over a few runs.
- Prices are in US dollars, as the stores show them.

### How bought parts can be matched to the catalog

- **A STEP file carries only names.** Checked on a real upload: `PRODUCT('49T 5M Belt', ...)`, `PRODUCT('6003', ...)`. No vendor part numbers. So matching starts from the name.
- The team's bought parts on live come from the Onshape COTS library (FRCDesignLib through the FRCDesign app, or MKCad). Their names follow the library's own style, close to but not the same as the vendors': library "18t Aluminum Pulley (HTD 5mm, 15mm Wide, 1/2" Hex Bore)" vs WCP "18t x 15mm Wide Aluminum Pulley (HTD 5mm, 1/2" Hex Bore)"; library "3" Stealth Wheel (60A, 1/2" Hex Bore)" vs AndyMark "Custom Colored 35A Durometer Stealth Wheels / 3 inch".
- **A quick word-overlap test** on the 15 named bought parts on live got about 6 right as the first guess (pulleys, sprockets, X44, hex adapter). The misses were mostly AndyMark names written another way, and generic names ("Spur gear (24 teeth)", "Part 1").
- **Proposal, four layers** (the same idea as the part classifier):
  1. **Read the numbers out of the name:** kind (pulley, sprocket, gear, wheel, bearing, motor, shaft), teeth, pitch or belt type (HTD 5mm, #25), width, bore (1/2" hex, rounded hex, SplineXS), OD, durometer. Match on those, not on words. This fixes most AndyMark misses.
  2. **Team memory:** once anyone confirms "this name is WCP-0991", every later upload with that name matches straight away, for everyone, forever.
  3. **Onshape:** when a subsystem is linked to Onshape, read the part number property if the library sets it (`parts.os_part_number` already exists).
  4. **Claude** for the unsure ones, through the existing `claude` gateway (cheap, and only for names nobody has confirmed yet).
- The person who uploads sees "We think this is…" with the picture and price, and confirms or picks another in one tap. Unsure ones are marked, never guessed silently.

### What Steamhub already has to build on

- Bought parts: machine `Bought`, Needed / Got it / Missing on the subsystem and part pages. Missing adds a wishlist row.
- `wishlist`: item, qty, vendor, link, price, subsystem, part, asked by, status open/bought. Empty on live. Copy for Google Sheets and CSV for Uri.
- `hardware`: screws per subsystem (`screw:<name>`), from the upload.
- `bearings` (new, uncommitted): bearing stock counted per kind (bore, OD, width, flanged, hex).
- `pieces`: stock tubes, hex, rod, flat. `plates`, `end_mills`.
- Live bought parts include "1/2" Rounded Hex (8.661" L, 13.75mm OD)": that's shaft cut from stock, not something to buy. And "1/2" Hex Bore Bearing (1.125" OD...)": exactly what the bearing stock knows.

### Woodbot today (live, 2026-12-04)

- One robot, "Before season Projects" (off-season), holds: 1 field (30 parts), 3 Prototypes - Yoni, 4 Prototypes - 3D prints, 5 Prototypes wood - Micha, **6 Woodbot (empty, 2 tasks)**, **21 endeffector - v0 (26 parts, 11 released, 1 done)**, **22 intake woodbot (32 parts)**.
- Each subsystem there has a Calendar project group. Part numbers come from the subsystem number (21001 to 21026, 22001 to 22032), and subsystem numbers are unique per robot.
- Making an off-season robot already works (Robots → New robot → Off-season). What's missing is **moving** a subsystem (with its parts, files, uploads, history, Calendar group, tasks and prototypes) to another robot, and turning a project like "6 Woodbot" into a robot.
- Tables that point at a subsystem: parts, step_uploads, pieces, wishlist, hardware, cal_groups, onshape_links, reject_reports, subsystem_checks, subsystem_members, guide_progress, and prototypes / param_defs / subsystem_layouts through `project_sub`. A move changes only `subsystems.robot_id` (and maybe `number`), so all of these follow by themselves. Moving between a season robot and an off-season one is harder, because season subsystems are matched by number and project ones by id.

### Drawings today

- Steamhub draws every part itself (`src/lib/step/`, `src/lib/drawing.ts`). Training page `/manufacturing/drawings`: 91 examples, 13 reviewed (12 right, 1 corrected), no lessons yet. Known bug: swapped diameter labels on turned parts with a bore.
- CLAUDE_IN_STEAMHUB.md already plans Claude drawings for when the team account lands: write the engine's rules as instructions first, then either Claude drives Onshape's own drawings through the mentor's extension (likely strongest) or draws from the STEP geometry. The training examples are the test: a new way replaces the engine only when it beats it on the same parts.

### Materials today

- Part materials on live are messy: "" 21, "Aluminum" 15, "wood" 9, "Aluminum tube" 8, "Aluminum block" 6, "PLA" 5, plates like "Aluminum 6061 · 8 mm", plus "bumper", "Wood", "Wood · 18 mm".
- The new material picker (uncommitted) is chips only: material, shape, alloy, thickness. Wood already has 3, 4, 6, 9, 12, 15, 16, 18, 20 mm. It has **no way to type a new material** and nothing is saved for the team.
- The `materials` table is the stock's density list (Aluminum 6061-T6, Delrin (POM)...), used for weight, not part materials.

---

## Decisions

| Date | Decision |
| --- | --- |
| 2026-12-04 | This batch is planned in this file. Order: questions, pictures and a demo, then the plan, then building. |
| 2026-12-04 | The goal behind all of it: a three-way connection, Onshape, Claude and Steamhub "talking with each other all of the time", with as much automated as possible. |
| 2026-12-04 | Vendors: WCP, AndyMark, ThriftyBot, CTRE, REV, Redux, Swyft, Limelight, "and more, the more the better". Anvil Forge too (not found yet, link asked). McMaster skipped. |
| 2026-12-04 | Electronics and programming parts are in: cables, connectors (Molex SL, Powerpole, WAGO), cameras (ThriftyCam, Limelight, "Luma", link asked), sensors, controllers. The FRC vendors resell these, so no Digi-Key or Mouser for now. |
| 2026-12-04 | Prices in USD and NIS. FTC parts, field elements and merch hidden. |
| 2026-12-04 | Claude helps match bought parts too: it reads the name and sees the part's render. The uploader confirms each match on the upload screen. |
| 2026-12-04 | Wishlist: priority and "needed by", totals per vendor and per subsystem, "Add everything missing from this subsystem" in one tap. |
| 2026-12-04 | Steamhub counts the COTS shelf too, in Stock for now (not a new section): bearings, wheels, pulleys and sprockets, timing belts, motors, pinions, spline shaft stock, MAXPlanetary. Every kind is picked from what exists (no free typing) and drawn as a render. Details in "The shelf" below. |
| 2026-12-04 | Got it reserves what the upload found on the shelf, if it stays one tap. "If it's more than that, it will be just too much hassle and we won't use it." |
| 2026-12-04 | Robots and subsystems: Move to another robot, Make it its own robot, Change the number. "Make it modular so we can change stuff if we do errors." Part numbers stay unless the number is changed, with a warning when parts are released. Same people as delete rights (admin, mentor, captain, Mechanics lead). |
| 2026-12-04 | Drawings: a script can't handle every new shape; "that's where AI comes in". Worst today: dimensions on top of each other, drawings for 3D prints that don't need one, and a pile of widths (around a fillet it shows the outer width and the width after the fillet). **Start Claude drawings now on Yoni's API key**; switch to the team account when it lands. |
| 2026-12-04 | 3D printed parts get no drawing. (Yoni: drawings for 3D prints "when you don't need to".) |
| 2026-12-04 | Materials: anyone adds, saved straight away; admin can rename, merge or hide. A new material is a name plus an optional thickness. Clear messy values on live are cleaned up automatically. One "Wood" (no plywood/MDF split). |
| 2027-01-02 | Electronics keeps only what the team's wiring planner has: "keep only what the zip file code has in its stock, only that is relevant". The list is `supabase/functions/catalog-sync/electronics.ts`; a new device in the planner needs a line there. Cables, mounts, shafts and tools that sat in Electronics because of a word in their name move to their own section, other devices are hidden. This narrows the 2026-12-04 row above. Sensors, Vision, Wiring and Pneumatics are not trimmed. |
| 2027-01-02 | Every catalog row says In stock or Out of stock ("make it say if a part is in or out of stock"). That is the store's stock as of the weekly read, and the item's page says the day. Our own count shows beside it ("On our shelf: 3") once an item is counted; the shelf was empty that day. A store that takes pre-orders can still read as in stock. |

---

## Answers log

**Round 1 (2026-12-04)**, Yoni's words, shortened:
1. Vendors? "These and maybe Anvil Forge. The more the better. Skip McMaster if it's not really feasible."
2. Molex? "I meant connectors, but we need to include everything electronics will need. Cables, all of the stuff that can be ordered for electronics from FRC stuff... and for the programming team: ThriftyCams, Limelights, Lumas. If you know of more stuff, add it."
3. Currency? "USD and NIS."
4. Hide FTC, field, merch? "Yes, we don't need them and they will just slow us down and create clutter."
5. Who confirms a match? The person uploading, on the upload screen. Also: "Maybe we can use Claude to match it, because when Claude reads it, it will probably understand, and it also sees the render of the part."
6. Wishlist extras? "Yes to all."
7. Count the COTS shelf? "Yes." Wheels need categories (omni, compliant...); compliant wheels are remembered by colour, not durometer; reuse the prototypes' wheel picker. Add pulleys, sprockets, motors, timing belts (HTD5, teeth, length in mm; type one and the other fills in), pulleys with a 3D printed option (custom), pinions, spline shaft stock ("spline, MAX spline"), MAXPlanetary. Renders for wheels (an omni looks like an omni), belts and pulleys. "It shouldn't let me write anything that doesn't exist." Keep it in Stock for now.
8. Got it reserves? "Yes. Remind me how that system works. If it's just reserve, that's fine because it's only one click."
9. Which tools? "Make it easy to navigate... modular so we can change stuff if we do errors."
10. Part numbers? Keep unless the number changes, warning when released.
11. Who? Same as delete rights.
12. Worst about drawings? See Decisions.
13. Now or later? "I still have my API, so add it now... when we get the big account, we'll connect it. So I'll need to remember that."
14 to 17. Materials: as recommended; one Wood.

**Round 2 (2026-12-04):**
1. Anvil Forge is **Last Anvil** (lastanvil.com); "Luma" is **Luma Vision** (luma.vision, Luma P2 camera, LumaSwitch). Both are Shopify stores, read like the others.
2. NIS: "just the clean conversion rate".
3. Claude drawings as proposed: "yea I guess".
4. H (the three-way connection) is a project of its own, with CLAUDE_IN_STEAMHUB.md. Not today.
5. "There's no need for a demo. Just start working and building." Don't commit or push until the end of the day (changes from several sessions go in one big push). Yoni checks each phase and gives feedback.

---

## Progress log (read this first when continuing)

**Paused 2026-12-04 (Yoni's usage limit).** Nothing committed (end-of-day push).

**A. Materials: built, type-checks clean, not yet checked in the browser.**
- Migration `20261204150000_part_materials.sql` applied on live: table `part_materials` (name, thick[], hidden, added_by), RLS members read/add/update, admin delete, realtime; function `rename_part_material(src, dst)` (admin only, renames/merges on every part, keeps thicknesses).
- `src/lib/partMaterials.ts`: live team list (`useTeamMaterials`, `useMaterialKinds`), `teamKinds`, `tidyMaterial` (tested: wood18 → Wood · 18 mm, alu 5 → Aluminum 6061 · 5 mm, lexan 2 mm → Polycarb · 2 mm, foam 25 → Foam · 25 mm, bumper → new "Bumper"), `rememberMaterial` (adds new names and new thicknesses), `renameMaterial`, `setMaterialHidden`.
- `src/lib/mfg.ts`: `MaterialKind.custom`; `readMaterial` / `materialText` take a kinds list.
- `src/components/MaterialPicker.tsx`: typing box at the top (focus on desktop), "Use “…”" / "Add “…” for everyone", team kinds as chips, thickness optional for team kinds, saves to the team list in the background.
- `src/components/MaterialsAdmin.tsx` on People (admin): every material with part counts, Rename or merge, Move parts, Hide/Show, and "Written another way on parts".
- CSS in `controls.css` (`.matpick__type`, `.matpick__use`, `.matpick__note`, `.mat-admin__*`).
- Cleanup run on live: 8 "wood" plates → "Wood · 16 mm" (their thickness), 1 "wood" block → "Wood", "bumper" → "Bumper" (added to part_materials). Left alone (not clear): "Aluminum" on bought and 3D-print parts, "Aluminum" on big CNC sheets.
- To check: open a part's material in the browser, type "wood18", "foam", pick a team material; People → Part materials.

**B. Move subsystems: built and live in the database; type-checks clean; screens not yet checked in the browser (the preview's sign-in had expired).**
- Migration `20261204190000_move_subsystems.sql` applied: `move_subsystem(p_sub, p_robot, p_number)` and `make_robot_from_subsystem(p_sub, p_name, p_move[], p_renumber)`, both `can_delete_robots()`. Tested inside rolled-back transactions: renumber 22 → 7 (parts 7001 to 7032, Calendar sort follows), a number clash refuses with "Before season Projects already has a subsystem 7", off-season → a season V1 (the project group's 3 tasks land on "Manufacturing (V1)", prototypes switch to number + season, project group removed).
- **Woodbot done on live (2026-12-04):** robot "Woodbot" (off-season 2027) made from "6 Woodbot"; 21 endeffector - v0 and 22 intake woodbot moved in with their numbers and parts; 6's 2 tasks and 2 custom phases stay on the Calendar as the Mechanics group "Woodbot"; the empty subsystem 6 is gone. 58 "moved" history rows.
- UI: `src/components/MoveSubsystem.tsx`, opened from "Move or renumber" on the subsystem page (only for delete-rights people). Robot + number in one form with the part-number preview and the released-parts warning; Undo in the toast moves it back. "Make it its own robot" pre-ticks subsystems whose name contains this one's, optional 1, 2, 3 renumber, then opens the new robot.
- `partName` hides an old leading number in a CAD name after a renumber ("21004 - Plate" numbered 7004 shows "Plate").

Original findings:
- Part numbers are `subsystem number × 1000 + n` (21001); `parts (subsystem_id, part_no)` unique, `subsystems (robot_id, number)` unique. Renumber via a negative temporary step to avoid clashes.
- Everything pointing at a subsystem follows its id (FKs listed above); only `robot_id` / `number` change.
- Calendar: trigger `cal_subsystem_sync` fires only on name/lead/number changes, not `robot_id`. Off-season subsystems have a `kind='project'` group by `subsystem_id` (`cal_add_project`, `cal_add_project_phases` make CAD and Manufacturing phases with `robot_id`). Season ones have a `kind='subsystem'` group by season + number (`cal_add_robot_phases`). `cal_groups.subsystem_id` is ON DELETE CASCADE, so null it before deleting a subsystem whose group should live on.
- Plan: SQL function `move_subsystem(sub, to_robot, new_number)` (security definer, `can_delete_robots()`): renumber parts if the number changes, move the subsystem, fix the Calendar (off-season → off-season: update the project group's phases' `robot_id` and season, then `cal_add_project`; off-season → season: turn the project group into / merge it with the season group for the number, prototypes/param_defs/subsystem_layouts switch from `project_sub` to number; season → off-season: `cal_add_project`, season prototypes stay with the number), log a `part_events` row per part ("moved"). Undo = move back.
- SQL function `make_robot_from_subsystem(sub, name, move_ids[], renumber)`: create the off-season robot, move the picked subsystems (renumber 1, 2, 3 if asked); the source subsystem, if it has no parts or uploads, becomes a `kind='custom'` Calendar group with its tasks (subsystem_id nulled) and is deleted; otherwise it moves in too.
- UI on the subsystem page (and robot page) for `canDeleteRobots`: Move to another robot, Make it its own robot (pre-ticks subsystems whose name contains it, e.g. "intake woodbot"), Change the number (warning when parts are released or done).
- Then do it for Woodbot: robot from "6 Woodbot", move 21 and 22 in.

**C. The catalog: built and live, checked in the browser (2026-12-04).**
- Migrations `20261204200000_cots_catalog.sql`, `20261204210000_catalog_fetch.sql` applied: `cots_items` (one row per buyable item, key `vendor:sku`), `cots_vendors`, `fx_rates`, `cots_search(q, lim, cat, include_hidden)` (every word must appear; exact SKU first).
- Edge function `catalog-sync` (verify_jwt off, no `force`): Shopify stores read from pages the database fetched (`catalog_fetch` via pg_net, since Shopify answers 429 to Supabase's edge servers), Swyft from its Next.js flight data, REV from its sitemap + JSON-LD (60 pages a call, "QTY" kit rows skipped). Hidden on the way in: FTC/FLL, field, merch, gift cards, Sydney duplicates, CTRE copies of WCP items. Categories by title rules.
- Cron: `catalog-fetch` Sun 02:00, `catalog-sync` Sun 02:06, `catalog-rev` daily 02:20 (REV skips itself if read under 6 days ago), `fx-rate` Sun to Fri 13:30 (Bank of Israel).
- Live: about 8,200 items shown (WCP 2098, AndyMark 5299, REV 855 live / 561 shown, CTRE 712, ThriftyBot 529, Swyft 465, Last Anvil 64, Limelight 21, Redux 5, Luma 4). $1 = 3.291 NIS.
- Screens: Manufacturing → **Catalog** tab (`/manufacturing/catalog`, `?q=`, `?cat=`, `?item=`): search box, category chips, rows with picture, vendor, SKU, "$12.99 · ₪43"; item sheet with big picture, Open at vendor, Add to the wishlist (qty, needed by, subsystem, priority), admin Hide from the catalog. Ctrl K finds catalog items from 3 letters (`src/lib/cots.ts`, `src/components/CotsSearch.tsx`, `src/components/CotsItem.tsx`, `src/pages/mfg/Catalog.tsx`).
- Yoni's feedback 2026-12-04: the browser's blue clear X on search boxes is hidden everywhere (controls.css); no rate line on the page; ₪ drawn from Heebo (`'Shekel'` face in fonts.css, first in `--font-work`).

**D. Bought parts matched to the catalog: built and live, checked in the browser on 22 intake woodbot (2026-12-04).**
- Migrations `20261204230000_cots_match.sql`, `20261204233000_cots_rank_fast.sql`: `cots_norm` (writes sizes one way: 1/2 in. = 0.500" = 0.5", 24 teeth = 24t, plurals, "Powered by TalonFX" = motor), stored `norm` and `toks` on `cots_items` (GIN index), `cots_rank(name, lim)` (numbers weigh 3, kind words 2; minus for sizes the name lacks and for another kind of thing, so a "Motor Spacer (Kraken X60)" loses to the motor), `cots_aliases` (team memory), `parts.cots_key` + `parts.cots_guess` jsonb, `cots_guess_sub(sub)` (memory, then the name; returns the unsure ones), `cots_confirm(part, key|null)` (links the part, remembers the name; "Part 7" names aren't remembered).
- `claude` function v9: feature `cots_match` (name, bounding box, 600 px picture of the part, top 8 candidates; if none fits Claude gives search words and gets one more look). Cap 400 a day. First run: 7 calls, $0.067 total.
- Screens: subsystem page Bought section, "Check N in the catalog" opens "Bought parts in the catalog": part render and name, the guess with picture and price, why (Claude's reason or "From the numbers in the name"), "Not sure" tag, Right / Something else (alternatives + catalog search prefilled with the name) / Not in the catalog; "Confirm the N sure ones" on top. Each bought row shows its item (linked to the catalog) or "Looks like WCP-0991. Check". Runs after every upload and once per visit for parts without a guess (`src/lib/cotsMatch.ts`, `src/components/BoughtMatch.tsx`).
- Live result on 22 intake woodbot: Krakens, sprocket, bearing, SplineXS adapter sure from the name; compliant wheels, vector intake wheels, DuraOmni by Claude. Nothing confirmed yet: confirming teaches team memory, so Yoni does the first ones.
- Wishlist v2 columns were added early for the catalog's Add to the wishlist (`20261204220000_wishlist_v2.sql`: cots_key, sku, image, priority, needed_by, ordered_at, arrived_at; status open / ordered / bought, where bought shows as Arrived). The wishlist screen itself is F.

**E. The COTS shelf: built and live, checked in the browser (2026-12-04).**
- Migration `20261204235000_shelf.sql`: `shelf_items` (one row per catalog item, or a custom one such as a 3D printed pulley; kind, specs, qty, low-below count), `shelf_moves` (every change with why: counted, taken, put back, arrived, added), `shelf_change(shelf, delta, reason, ...)` (never below 0), `shelf_take_for_part(part)` (Got it takes what the part needs; pressing it twice takes nothing more; what the shelf is short goes on the wishlist with the catalog item), `shelf_return_for_part(part)` (un-Got-it puts it back).
- Screens: Stock → **COTS** (`/stock?k=shelf`): one row per item with its render, name, sizes, − n + and a Low tag; tap a row for the big render, "Low below", recent moves, In the catalog, admin Remove. **Add to the shelf**: pick the kind (wheels, belts, pulleys, sprockets, pinions, gears, motors, MAXPlanetary), then chips read from the catalog narrow it down (wheels: type, diameter, colour, bore; belts: type, width, teeth with the length once the type is picked; pulleys: belt, width, teeth, bore...), then pick the item and count. Nothing is typed. Pulleys have "3D printed (our own)", picked from the sizes the catalog's pulleys come in.
- The catalog's item sheet shows "On the shelf − n +" or "We have one: add to the shelf". A linked bought part shows "N on the shelf" (green when it's enough). Got it toasts "Took 2 from the shelf, 5 left." or "Took 2 from the shelf, all it had. 2 more on the wishlist."
- Renders (`src/components/ShelfRender.tsx`): omni and mecanum rollers, compliant wheel spokes in the wheel's colour, traction tyres, pulleys with flanges, sprockets and gears with their tooth count, hex/spline/round bores, belt loops, motor faces, MAXPlanetary stacks.
- Spline shaft is a stock kind like hex (`spline`, IDs SP-001...): Add stock → Spline shaft → pick SplineXS (8 mm, WCP, ThriftyBot) or MAXSpline (REV), type the length; Stock search has a Spline shape. Cut and reserved like any piece.
- Files: `src/lib/shelf.ts`, `src/components/ShelfStock.tsx`, `src/components/ShelfRender.tsx`, `src/components/SplinePick.tsx`.

**F. Wishlist v2: built and live, checked in the browser (2026-12-04).**
- Manufacturing → Wishlist: tabs **Open, Ordered, Arrived** (counts), **By vendor / By subsystem** groups with totals in $ and ₪, and the tab's total. Rows: picture, name (links to the part or the catalog item), store link, Urgent / Can wait, "Needed by 12 Dec" (red when late), ×qty, SKU, price each and ₪ for all, subsystem, who asked, when (asked, ordered or arrived). Sorted urgent first, then the soonest needed.
- Buttons: Open → **Ordered**; Ordered → **Arrived** or Not ordered; Arrived → Not arrived; Change (qty, subsystem, priority, needed by); Remove.
- **Arrived**: a row for a waiting bought part marks that part got; a catalog item that's a shelf kind goes on the COTS shelf (logged as "arrived" with the wish). **Not arrived** takes it back off the shelf.
- **Add item** searches the catalog first (picture, price, priority, needed by, subsystem); "Not in the catalog? Write it by hand" keeps the old form, now with priority and needed by.
- **Add all missing**: pick a subsystem, see its bought parts that aren't got or already asked for, less what the shelf has ("All 4 on the shelf. Got it takes them."), with the total; one tap adds them all (catalog data for linked parts) and marks those parts Missing.
- Copy for Google Sheets and CSV export the tab shown: Item, SKU, Qty, Vendor, Link, price each and total in $ and ₪, Priority, Needed by, Subsystem, Asked by.
- Tested live with a test row (Ordered → Arrived put 4 on the shelf, Not arrived took them back) and removed after.

**G. Claude drawings: built and live, checked in the browser on 10 training examples and one real part (2026-12-04).**
- How it works: the engine still measures everything from the STEP file. For Claude it draws a candidate sheet: every dimension it could put on each view (its own pick, the full set, and the standard views it left out), each numbered "[7] 25.4". Claude gets that picture and the numbered list, and answers only which numbers stay, which side each goes on, which views stay, an optional SPECIAL note and one sentence why. The engine then redraws with just those. Claude never writes a number, so it can't make one up.
- The choice is stored as `ai_drawing` on the part (or the training example) with the STEP file's path; a new upload of the part makes it stale and the engine's drawing comes back until Claude is asked again.
- Only Lathe and Mill. CNC stays minimal (width and bearing checks). **3D prints now get no drawing at all** ("3D printed from the STEP file, no drawing.", also in the PDF pack and the zip).
- `claude` function v10: feature `drawing` (cap 400 a day; mentor's live drawing notes are sent too). First run: 10 examples in about 30 seconds, $0.29 total, about 3 cents a drawing.
- Screens: **Drawing training → Claude drawings**: "Lay out the next 20" (3 at a time), the engine's and Claude's side by side with Claude's why, Claude's better (C) / Engine's better (E) / Same (S), arrow keys, filters, Ask Claude again. **Part page** (Lathe/Mill): "Claude drawing" button, then a Claude's layout / Engine's switch with the why, and Again. The PDF uses Claude's layout once it's there.
- At upload it's off for now (`CLAUDE_DRAWINGS_AT_UPLOAD` in `src/lib/claude.ts`): turn it on once Claude wins in training. Then every Lathe/Mill upload gets its layout before the upload check reads the drawing.
- First look: Claude drops lengths shown twice and the across-corners size on hex bars, and on a stepped bushing it kept the step diameters the engine's own drawing had left out. ENGINE_VERSION not bumped: the engine's own drawing didn't change (apart from 3D prints).
- Test: the real part used (22016 on 22 intake woodbot) had its Claude layout cleared after; the 10 training layouts stay for Yoni to judge.
- Files: `src/lib/step/engine.js` (candidates, numbering, applying a choice), `src/lib/drawing.ts`, `src/lib/claude.ts`, `src/pages/mfg/Drawings.tsx`, `src/pages/mfg/PartPage.tsx`, migration `20261205000000_claude_drawings.sql`, `supabase/functions/claude/index.ts`.

**Yoni's feedback 2026-12-06 (built the same day, uncommitted):**
- "Make it so it shows all of the catalog if nothing is in search": an empty search lists the whole catalog (8,188 items), by category in the chips' order (wheels first), 60 at a time as you scroll. `cots_search` takes `off`; browsing has its own indexed path (migration `20261206105327_cots_browse_order.sql`, about 65 ms a page).
- "Make the catalog its own section": `/catalog`, in the side menu and More (cart icon), after CNC Dashboard. Old `/manufacturing/catalog` links redirect with their search and item. The Manufacturing tabs no longer have Catalog; the Catalog page has a Wishlist button.
- "The price doesn't sit well": the item sheet shows the dollar price big and the shekel price beside it, lighter and smaller, instead of one "$4.49 · ₪15" string.
- Bought parts have no drawing (they never did). A part guessed as 3D print or Bought keeps its geometry, so switching it to Mill or Lathe draws it right away (checked on two printed parts).
- Claude drawings tab: a note box ("What's wrong or missing in Claude's layout?"), saved with the verdict as `drawing_examples.ai_note` (migration `20261206105550_claude_drawing_notes.sql`). Claude reads the 25 newest notes with every layout (`claude` function v11). DRAWING_TRAINING.md step 7 says how to turn the verdicts and notes into prompt or engine changes.

Research notes (from before C was built): Catalog data pulled during research is only in the scratchpad (temporary); `catalog-sync` re-reads the vendors anyway. Vendors to read: WCP, AndyMark, ThriftyBot, CTRE store, Last Anvil (lastanvil.com), Luma Vision (luma.vision), Limelight (limelightvision.io), Redux (shop.reduxrobotics.com) all via `/products.json?limit=250&page=N` with a plain user agent (a browser user agent gets a bot check); REV via `xmlsitemap.php?type=products` + JSON-LD on each page; Swyft to find.

## The build plan (proposal, waiting on round 2 and the demo)

Each phase can be built and checked on its own. Suggested order: A and B first (small, fix today's pains), then the catalog chain C, D, E, F, then G.

### A. Materials the team grows

- A `part_materials` list in the database: name, optional thickness, who added it, hidden. Starts with today's built-in kinds; anyone's new one ("Foam · 25 mm", "Bumper fabric") is added on save and shows for everyone at once (realtime).
- The picker gets a typing box at the top: type to filter, and an unknown name offers "Add “Foam” for everyone".
- **Tidy typing:** "wood18", "Wood 18mm", "wood · 18" all become "Wood · 18 mm"; "alu 5" and "aluminium 5mm" become "Aluminum 6061 · 5 mm"; "poly 3" becomes "Polycarb · 3 mm"; case and spaces fixed. The tidy text is shown before saving, so nothing changes silently.
- Admin (People or a small Materials page): rename, merge two into one (every part using the old name moves), hide.
- One-time cleanup on live: "wood" and "Wood" with a known thickness become "Wood · N mm", plain "wood" becomes "Wood"; "bumper" stays as a team material. The list of changes is shown to Yoni before it runs.

### B. Robots and subsystems you can rearrange

On the subsystem page (and the robot page), for admin, mentors, captains and the Mechanics lead:
- **Move to another robot:** pick the robot. Parts, files, uploads, history, Calendar group and tasks, prototypes, checklist and Onshape link all come along. If the number is taken there, it asks for a new one.
- **Make it its own robot:** for a project subsystem like "6 Woodbot": makes an off-season robot with that name, carries the Calendar group and tasks over, and offers to move other subsystems into it (21 endeffector, 22 intake woodbot) in the same step. The empty subsystem is then removed.
- **Change the number:** part numbers follow (21001 becomes 1001). If parts are released or done, a warning first: "11 parts are released with numbers 21001 to 21026. Labels on finished parts won't change."
- Season robot to off-season project (or back) works too; prototypes keep their link (Steamhub switches between matching by number and by subsystem).
- Every move is logged in the history, with Undo for a minute.
- For today's Woodbot: make robot Woodbot from 6, move 21 and 22 into it, keeping their numbers unless Yoni changes them.

### C. The catalog

- Table `cots_items`: vendor, SKU, title, variant, category, price USD, picture link, product link, weight, in stock at the vendor, hidden, updated. One row per buyable item (a wheel in 3 sizes is 3 rows).
- Edge function `catalog-sync`, weekly by pg_cron: reads the Shopify vendors (WCP, AndyMark, ThriftyBot, CTRE, Limelight) and Redux in a few requests each; REV page by page in batches; Swyft and others as found. One vendor failing never breaks the others.
- Hidden on the way in: FTC, field and game elements, merch, gift cards, "Ships from Sydney" duplicates.
- Categories from the vendors' own tags and types, mapped to Steamhub's: wheels, pulleys, sprockets, gears, belts and chain, bearings, shafts and hubs, motors, gearboxes, electronics, cables and connectors, sensors, cameras, pneumatics, structure, tools.
- NIS: the Bank of Israel representative rate, read daily (free), shown next to USD.
- Search in Ctrl K too ("WCP-0991", "18t pulley").

### D. Bought parts get matched at upload

For every bought part in an upload, in this order, stopping at the first sure answer:
1. **Team memory** (`cots_aliases`): this exact name was confirmed before, so use it.
2. **Read the numbers from the name** (teeth, pitch or belt type, width, bore, OD, durometer, kind) and score the catalog on them.
3. **Claude** for what's still unsure: the name, the part's render and the top 8 candidates go through the `claude` gateway (new feature `cots_match`); it picks one or says none, with how sure it is. Generic names like "Part 1" can be recognised from the render.
4. The **upload screen** shows each bought part with picture, price and "Have 12 on the shelf", and the guess to confirm in one tap or change. Confirming teaches team memory.

Cost: Claude is called only for names nobody has confirmed, a cent or two each.

### E. The shelf (COTS counts in Stock)

A new choice in Stock's shape picker for each kind, like Bearings. Every kind is picked from what exists in the catalog (plus admin can add an old item the vendors no longer sell), and drawn as a render, like the bearing drawing.

| Kind | Picked by | Render |
| --- | --- | --- |
| Wheels | Type (compliant, flex, stealth, colson, mecanum, omni, traction), then diameter, then bore; compliant by colour (Green 35A, Orange 40A, Blue 50A, Black 60A), flex by hardness. The prototypes' wheel picker. | Each type drawn as itself: omni rollers, compliant spokes in its colour |
| Timing belts | HTD 5mm (also GT2 3mm), width (9 / 15 mm), teeth or length: type one, the other fills in (length = teeth × pitch) | Belt loop with teeth |
| Pulleys | Belt type, teeth, width, bore; aluminum or **3D printed** (custom) | Pulley with teeth and flanges |
| Sprockets | Chain (#25, #35), teeth, bore, hub | Sprocket |
| Pinions | Motor shaft (Kraken spline, 8 mm key...), teeth, pitch | Small gear |
| Motors | Kraken X60, X44, NEO Vortex, NEO, NEO 550, Minion... | Motor outline |
| MAXPlanetary | Base kits, and cartridges by ratio (3:1, 4:1, 5:1, 9:1) | Gearbox stack |
| Spline shaft | MAXSpline, SplineXS: a **stock piece with a length**, like hex, so it's cut and kept as pieces | Profile end view |

How reserving works today, and on the shelf:
- **Stock pieces today:** Reserve is one tap (with the subsystem, optionally a planned length); the piece shows as reserved for that subsystem until the part is done, then it's Used.
- **On the shelf (counted things):** the upload says "Have 12, this needs 4". **Got it is the one tap:** it takes 4 off the shelf for that subsystem and marks the part got. If there are only 2, it takes 2 and puts 2 on the wishlist with the catalog item filled in. No separate reserve step.

### F. Wishlist from the catalog

- Add item: search the catalog (picture, price in USD and NIS, vendor stock), or type something by hand as today.
- Priority and needed-by date; totals per vendor and per subsystem; "Add everything missing from this subsystem" in one tap.
- States: Open, Ordered, Arrived. **Arrived adds it to the shelf** (or marks the waiting bought part got), so counts stay right without anyone typing them.
- Copy for Google Sheets and CSV keep working, with SKU and both prices.

### G. Claude drawings (proposal)

- The engine keeps doing the measuring: every dimension number comes from the geometry, never from Claude.
- New step: the engine makes **all** its candidate dimensions for each view (it already builds them as a list), draws them numbered, and sends that image plus the part's render and facts to Claude. Claude answers which dimensions to keep, which to drop (duplicate widths around fillets), which side each goes on so none overlap, which views are needed, and notes. The engine redraws with those choices.
- Rules Claude follows come from the engine's current rules plus approved drawing lessons: CNC stays minimal (width and bearing checks), 3D prints get no drawing, lathe and mill as today.
- Runs at upload for made parts. The engine's own drawing stays as the fallback if Claude fails, and can be shown next to it.
- Tested on the training examples first: Claude's version replaces the engine only where it wins, judged on the training page.
- Cost: about 2 cents a part with an image, so a whole season of parts is a few dollars.

### H. The three-way connection (with CLAUDE_IN_STEAMHUB.md)

- Connector tools on top of all this: "find a COTS part", "do we have it on the shelf", "add to the wishlist", "what did this subsystem use".
- With the mentor's Onshape extension: when someone inserts a bearing or pulley from the FRCDesign library, Claude checks the shelf and says "we have 6" or "we have none, add to wishlist?".

## The demo (after round 2)

Clickable, fake data, in `Creations/`:
1. The upload screen's bought parts: picture, price, shelf count, the guess, confirm or change.
2. Stock → the shelf: wheel picker with renders, belt with teeth and length filling each other, pulley with 3D printed.
3. Wishlist: add from the catalog, totals, add all missing, Ordered and Arrived.
4. Subsystem page: Move to another robot, Make it its own robot, Change the number, with the Woodbot case.
5. Material picker with typing, "Add for everyone" and the tidy-up preview.
6. A Claude drawing next to the engine's, on a real training example (pictures only in the demo).

---

## Links

- CLAUDE_IN_STEAMHUB.md: the connector, so Claude (and through it Onshape) can ask Steamhub "do we have this bearing?" and record what was used.
- DRAWING_TRAINING.md: the training loop and the test set for any new drawing method.
- MANUFACTURING.md: bought parts, wishlist, the data model.
- SERVER.md: the My Cloud, if pictures or big files ever need to be copied after all.
