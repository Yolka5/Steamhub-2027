# Electronics

The wiring of the robot: plan it, cut it, fix it, learn it. Built 2 Jan 2027 from the team's own wiring planner, a separate site until then, in Steamhub's design.

## Where it lives

| Path | What |
|---|---|
| `/electronics` | **Wiring.** The planner in 3D or 2D for the robot picked at the top. Load its CAD, Auto wire, move parts, see the checks. |
| `/electronics/cables` | **Cables.** The cut list to tick off together, labels, and what to buy (the plus puts it on the Wishlist). |
| `/electronics/fix` | **Fix.** One question at a time with the place marked on our robot, what the status lights mean, and which wire goes with which fuse. |
| `/electronics/learn` | **Learn.** 21 lessons in 6 chapters, "On my own" without hints, what's new in 2027, videos of other teams. |
| `src/pages/electronics/` | The pages. `data.ts` holds the faults, lights, wire sizes, lessons and 2027 rules. |
| `src/lib/wiring.ts` | Robots, saving, CAD files, lessons, the locked pack. |
| `src/styles/electronics.css` | Their styles. |
| `public/planner/` | The planner itself, plain JavaScript in a frame. `host.js` is the only part that talks to Steamhub. |

## Decisions

- Yoni, 2 Jan 2027: everyone gets the whole tool on the real robot. Lessons without help are only in Learn.
- Parts and stock stay in the Catalog, and the check before a match stays in Pit. Nothing here counts stock.
- The planner runs in a frame instead of being rewritten: its wiring rules were already tested, and its style can't leak into ours.

## Saving

- One plan per robot, for the whole team. It saves by itself a moment after each change, with a copy on the device until it arrives.
- `wiring_save` takes the version you started from. If somebody saved in between, nothing is overwritten: the page asks whose plan to keep.
- Earlier versions: one per half hour of work, the last 20. Only the two newest CAD files are kept with them, because the storage is small.
- The CAD is saved as shapes, packed, in the private bucket `wiring`. Over 110 MB it stays on that computer, and the page says so.
- Opening a robot saves nothing. Only its maker or an admin can take it off the list.

Tables: `wiring_robots`, `wiring_history`, `wiring_made` (ticked cables), `wiring_lessons` (each person's own), `wiring_pack`.

## The locked pack

This repo is public, but the part shapes come from our CAD and some photos belong to the makers. They're in `public/planner/parts.bin`, encrypted, and the key is the one row of `wiring_pack`, which only members can read. To change a part's shape or picture, use `scripts/planner-pack.mjs`. Never commit the key or the opened folder.

## Good to know

- `occt-import-js` reads STEP files in the browser. It's LGPL: `license.occt-import-js.txt` stays beside it.
- The planner's files have no version in their names, so `vercel.json` and `sw/sw.js` always ask the server first and use the saved copy with no signal.
- Inside the planner there is English and Hebrew (`he.js`). French, Norwegian and Russian see it in English. The pages around it are in all five.
- Cable and port names are English in every language, like part names.
- Wire sizes and fuses follow the 2026 rules. Check them, and "New in 2027", when the 2027 manual comes out on 9 January.
- On a phone, 2D is good for looking and cramped for editing.
