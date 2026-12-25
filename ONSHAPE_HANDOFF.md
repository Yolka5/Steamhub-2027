# Handoff: Claude in Onshape

For the Claude session on Yoni's PC that takes over this work. Written 2026-12-24. The plan and all decisions are in ONSHAPE_CLAUDE.md. This file says where things stand and what to do first.

## Start here

1. Run `git status` first. If this folder has uncommitted work, stop and ask Yoni before switching branches.
2. `git fetch origin claude/affectionate-hypatia-ypxh1w`, then check it out. Nothing from this work is on `main`.
3. Read ONSHAPE_CLAUDE.md in full, then ONSHAPE.md and the Onshape part of CLAUDE_IN_STEAMHUB.md.
4. Open `extension/demo/index.html` in Chrome and try it.
5. Call `whoami` on the Steamhub connector, so you know it works.
6. Tell Yoni in a few lines what you understood and what's missing from his list, then start step 2.

## New purpose since 25 Dec, 15:00 (read this first)

Yoni's decision: the dock checks, it doesn't do the CAD. It has three jobs: check my subsystem, go over my to-do list, and version names. Dock 0.3.3, live `mcp` matches.

- CAD changes are off, not deleted: `CHANGES` in `extension/dock/config.js` and in `supabase/functions/mcp/cad.ts`. Both have to change to turn them on again.
- Ask Claude has two buttons, Check my subsystem and Go over my checklist (the 9 points in `src/content/subsystemChecklist.ts`, then open tasks). Tested on extention test: 132 s and 27 s, nothing changed in the document, real problems found.
- The list button shows your open Steamhub tasks on top (`todos` and `tick` in background.js). A tick sets the task to done in Steamhub. Tested with a temporary task.
- Onshape has its own tasks (Action items, API `/tasks`, and an assignee on comments). Not used: Steamhub stays the one list.
- Version renaming still only works in copies (`ONLY_COPIES`). Real documents wait for Yoni's yes.
- Asked for, not built: SteamLab's nightly recap reads what Claude found in the versions. `cad_jobs.result` already has it, so no database change, only the `steamlab-recap` function.
- `cad_places` is empty, so Claude doesn't know which subsystem a document is.

## Where it stands on 25 Dec (before the new purpose)

The older parts below are history. The full log is NIGHT_LOG.md. The dock is 0.2.24, on this branch, and the live `mcp` function matches it. Yoni agreed that connector fixes go live right away. Not agreed: database changes, and merging to main.

**The night run of 24 Dec never happened.** The wake-ups came but nothing was done.

**What real mates taught us (all handled in `onshape.js`, checks in `extension/dock/check/onshape.mjs`):**
- Changing a mate through the API breaks it when it has its connector inside. So the connector gets a feature of its own first ("Claude: point of ..."). It shows as small axes in the assembly even when hidden, so it's turned off when nothing uses it.
- When an edge is gone (a chamfer on a hole), Onshape gives the reference of every mate on it blank, and a blank one can't be put back. `heal` reads it from the document's history: `/m/{microversion}` instead of `/w/{workspace}`. The history gives the newest 50 entries.
- Onshape answers 500 on a mate that points at something missing. In Undo that step waits for the others.
- Onshape renames mates by itself when their type changes. A name isn't a person's change.
- A part change can break mates in an assembly nobody looks at. Every Part Studio edit now compares the assemblies of the document (up to 6) and tells Claude: `now_failing_in_assembly`.

**The whole test document can go back:** `POST /documents/{did}/w/{wid}/restore/m/{microversion}` with `{}`. Clean is `5918d6715da0b09cde1527f2` (17 mates, plate 82,564 mm3). Only for "extention test".

**Known limits:**
- A request that chamfered an edge and repaired the mates on it can be undone, but not brought back: a chamfer that's added again has new edges in Onshape. The dock says so.
- Undo of changed mates leaves small turned-off "Claude: point of ..." features in the assembly. They add up, nothing deletes them yet.
- The feature list limit doesn't count for the Part Studio that's open on the screen.

**Still to test:** the 5.5 mm hole in Yoni's own sketch (when the limit opens), the microphone with a real voice, "undo it" typed as a request, pinned comments, the released-part warning, a heavy full day, and whether Onshape's limits are per person.

**FRCShaper:** Yoni decided on 25 Dec that it stays apart from our dock, no shared menu. Metric screws and spacers for hex shaft are already in it, by its own guides (not tried yet). Standoffs that are hex on the outside aren't. Its license forbids reverse-engineering, so only its public docs and official mods.

## Next: the first real request (as of 24 Dec, evening)

**Live since 24 Dec:** the two migrations, the functions `mcp` and `onshape`, and the site. Yoni said yes to all of it. The extension is loaded in his Chrome, signed in, and the Claude task is saved in it, but it was switched off when this was written.

1. `chrome://extensions`: switch "Steamhub for Onshape" on and press reload, so it gets the fixes from 24 Dec.
2. Open "extention test", press Select, pick a small hole, ask "make this hole 5.5 mm". Then Undo.
3. If the chat Claude starts has no `cad_` tools, reconnect the Steamhub connector in Claude.
4. Write down what broke. Then the 20 different requests from step 5 of the plan.

**Checked on the real Onshape by running `onshape.js` inside the page:** changing a sketch size, chamfer, a failed fillet that's taken back, version names, inserting a library screw, each with undo, and reading features, holes, pictures, parts, mass, versions and compare. **Fixed on the way:** ids of picked things, `about` (it failed on `TransientId`), and sketch sizes that were cut off at 40 because label positions were counted.

**The daily limit, the big find:** calls from the page don't move the yearly counter, but Onshape limits each kind of call for each account. Reading a Part Studio's feature list ran out after about 100 reads (our count, Onshape doesn't publish it) and answered `retry-after` 23.5 hours. Other calls had 990 to 3,000 left. It ran out on 24 Dec and opens again on 25 Dec at about 17:40, so **no edit in a Part Studio works on Yoni's account before that**. The dock now keeps the list until the document changes, and takes an edit back if the limit hits in the middle. `node extension/dock/check/onshape.mjs` checks that. Don't test in loops on the real page.

**Also tried on 24 Dec, went in and out:** bearing bore 28.575 to 28.6, plate 4 to 5 mm, a 2.5 mm chamfer as a countersink, a small fillet, chamfer on 35 holes, pattern counts 6 to 5 and 12 to 10, spacing 12.7 to 15, a size in inches.

**Open, check first after the limit opens:**
- After the plate thickness was changed and undone, the feature list was no longer the same text as before, though the volume is exactly the same (82,564 mm3). Maybe Onshape only rewrote the extrude's fields. Compare the extrude with the one in version V2.
- A sketch size of "-5 mm" is accepted and changes nothing visible. The dock should refuse sizes of 0 or less for a diameter.
- A new sketch with a circle plus a cut went in, but the volume didn't change, so the cut missed the plate.
- Part number and part name: the test was cut off by the limit, no result.

**Reading features from the open page (built 24 Dec evening, version 0.2.0):** the API's feature list is limited to about 100 a day, sending edits has 3,000 left and the page itself has no limit. So:
- `page.js` turns the page's own feature objects into what the API writes, with `shapes.js` (made by `check/shapes.mjs` from Onshape's public API description). Tried on the real plate: the translation sent back exactly what the page has.
- **The trap:** the page leaves a sketch's outside references blank. Sending that back broke "extention test" (4 references, a WARNING), and it was restored from the history. Now a sketch with those is read once from the API, the complete copy is kept in the extension, and blanks are filled from it. If that can't be done, nothing is sent.
- A new warning on a changed feature now takes the edit back, other new warnings are told to Claude.
- What broke is read from the page too: on the real page a chamfer that failed downstream showed up at once.
- API lists are still used for assemblies, for tabs that aren't open in front, and when the page doesn't answer.
- The Jobs panel says when full reads are running low.
- **Auto-reload:** when the version in the folder's `manifest.json` changes, the extension reloads itself within a minute, if nothing is running. So bump the version with every change. Open Onshape tabs still need F5.
- `node extension/dock/check/onshape.mjs`: 24 checks pass on the stand-in. **In Chrome as an extension it works too** (24 Dec evening, while the feature-list limit was used up):
  3. "Make the plate 5 mm thick": done in 34 s, Undo exact.
  4. "Chamfer this edge 1 mm", with the assembly open in a second tab: right tab, right edge, Undo exact.
  5. "Add a new 5 mm hole ... 25 mm to the right of the center of this hole": right place and size (volume down 79 mm3), 64 s, Undo exact. The sketch had no dimensions, so `HOW` now asks for them. A cut without `defaultScope: true` cuts nothing, which is why the hand-made one missed.
- **All 20 requests done on 24 Dec (dock 0.2.6): 18 right, 2 wrong, Undo wrong twice.** All four causes are fixed and tried again on the real page:
  - Wrong: "How many screws, nuts and bearings" missed two bearings, because the assembly list (71,000 characters) was cut. Now it's one line per part with a count (11,000).
  - Wrong: "Suppress all the M5 screws" also took 32 spacers away, and Claude said they were still on. The replicate copies them together. Now such an edit is taken back and Claude is told why.
  - Undo left Claude's new sketch behind, because it wanted a limited full read first. Now it never waits for that.
  - Undo of the screws brought the copies back still turned off, and said "Undone". Now it checks every part.
  - Right: weight, part number, rename, new holes with dimensions, changing those holes after, fillet and chamfer, two edits in one, an impossible fillet and an unclear bearing request (it asked), adding a nut and **mating** it.
- **Second round, 24 Dec evening (dock 0.2.8): 13 requests, 12 right.** Versions (compare, rename), material and inches with the mates in the assembly, a lightening pocket (measured: 6.19 mm where 6 was asked), slots, a bolt circle, and three it was right to ask about. The Undo button worked every time it was pressed. What was wrong, all fixed and tried again:
  - "Bring it back" failed when Claude's steps build on each other: Onshape gives a feature that's added again a new id. The dock now points the later steps, and other requests' records, at the new one. It's all or nothing.
  - Claude spoke about a hole that had been undone. A new request now says which earlier ones were undone (seen working only for the plain case).
  - With the limit used up, Claude redrew its own slot to change its length, and Undo would have left no slot. Now it's told its own sketches can always be changed, and Undo also brings back what a request took away from an earlier one.
  - Undoing a slot with a later chamfer on it would have broken the chamfer. Now it says so and changes nothing.
  - Slow: the pocket took about 5 minutes. Most others took 30 to 90 seconds.
- `ONLY_COPIES` stays on: Undo didn't work every time in this round. Do another 20 without an Undo failure first.
- **Versions still work out.** Onshape's compare gives what changed between two versions and has its own limit of about 3,000 a day (checked 24 Dec). Only the full feature list is limited to about 100.
- **FRCShaper has official mods** (frcshaper.org/develop, private mods for a team need no review). A mod can add lines and panels to its UI, insert and mate parts, talk to a website it names, and add our parts (hex spacers too) to its choices and Shift+A. It can't press Shift+A or change FRCShaper's own lines, and every change needs the person's click. Its own files forbid taking them apart, so use only the public docs.
- Undo right on the first 4 edits. A capital O and Enter in the dock no longer reach FRCShaper. Auto-reload works.
- **Lost follow-ups, fixed and deployed:** a second request in the same chat was handed out after about 70 s of waiting and never reached Claude, so the dock hung. `cad_next` now waits 45 s and gives an unfinished request again. It recovered the lost one live, and the next follow-up came through by itself.
- The page's list has empty places for folders, and has unsaved work in it while a feature is open. Then the dock uses the API instead.
- After 17:40 on 25 Dec: a sketch edit ("make this hole 5.5 mm").

**First real requests through the dock, 24 Dec evening, both right:**
1. "What is the diameter of this hole?" on a picked edge: 28.575 mm, answered in 42 s.
2. "suppress this motor" in the assembly: done in 25 s, before/after picture right, Undo put it back (115 parts, none suppressed).

Two bugs came out of it. Fixed in the code, **not yet loaded in Chrome** (needs the reload button in chrome://extensions):
- With the document open in two tabs, Claude's look ran in the wrong one. Now it goes to the tab the request came from, and means the Part Studio or assembly it was about.
- A capital O typed in the dock set off FRCShaper's Shift+O, which put the plate's features in a folder. The dock's shadow is open now, so FRCShaper sees someone is typing. Check by typing a capital O. `check.mjs` was changed for this and not run.

**Never run (written before the two requests above):** a request from the dock through Claude and back, on the real services. `check/check.mjs` wasn't run again after these fixes, because this PC has no Postgres, PostgREST or Deno.

## Where it stands

| Step | State |
| --- | --- |
| 1. Demo of the dock | **Done.** Yoni approved the solid orange one on 24 Dec |
| 2. Test extension on a copied document | **Checked on the real Onshape on 24 Dec, on "extention test".** The panel itself wasn't loaded in Chrome, so its checks ran as the same calls from the page. Results are in the plan's checklist. Not tested: mating, Onshape's own library screws, pinned comments, reading a folder (the document isn't in one) |
| 3. Starting Claude and passing work back | **Live since 24 Dec.** No request has gone all the way through yet |
| 4. CAD rules | Questions are ready in CAD_RULES_QUESTIONS.md, waiting for Yoni's answers |
| 5. The real dock | **Built** in `extension/dock/`, same state as step 3. Versions (6) and copying a screw that's already in an assembly (part of 8) work in it too |
| Released parts that change in Onshape | **Live since 24 Dec**, not seen working on a real change yet. See ONSHAPE.md |
| 7, 9, 10 and mating screws | Not started |

**Yoni wants all of it by Sunday, 27 Dec 2026.** These dates replace the ones in the plan. Go in the plan's order and never skip the checks to make the date. Say early if something won't make it. Mozilla's signing can take a day or more by itself, and Onshape may not answer before Sunday.

## The real dock (`extension/dock/`)

| File | Job |
| --- | --- |
| `page.js` | Reads the selection inside Onshape's page |
| `onshape.js` | The only list of things that can be read or changed in Onshape, and how each is undone |
| `look.js`, `motion.js`, `dock.js` | The dock: its look, how it moves, what it does |
| `background.js` | Steamhub sign-in, passing work between Claude and the tab, starting Claude |
| `options.html` | Settings: sign in, the Claude task's address and token |
| `supabase/functions/mcp/cad.ts` | Claude's tools: cad_start, cad_next, cad_look, cad_edit, cad_undo, cad_ask, cad_done, cad_remember, cad_place |

`ONLY_COPIES` in `config.js` keeps Claude to documents with "copy" in the name. It stays on until 18 of 20 requests are right and Undo worked every time.

**To make it live, in this order, after Yoni's yes:** the migrations `20261225090000_cad_dock.sql` and `20261225100000_released_cad_changed.sql`, then the functions `mcp` and `onshape`, then the site. Reconnect Claude's Steamhub connector so it sees the new tools. Then Load unpacked on `extension/dock`.

**The Claude task's text:** "A request is waiting in Onshape. Call Steamhub's cad_start with the job id in the message and follow what it says. Talk to the person only through cad_ask and cad_done, they don't see this chat. After cad_done call cad_next." It needs the Steamhub connector, signed in as the same account as the extension.

`check/check.mjs` runs everything together: the extension in Chrome, the connector and sync code, the database rules, and a made-up Onshape. What it needs is written at its top. It can't prove that the real Onshape answers the same way.

## What was never tested

As it was before the real test on 24 Dec. What was proven since is in "Next" above and in the plan's checklist:
- Reading the selection from the open page, for parts and for assemblies.
- That calls from the page don't count against Onshape's yearly limit.
- Editing sketches, renaming old versions, adding library screws, taking parts from FRCDesignLib.
- A real start of Claude from an extension. Only a fake token was tried: the address answered "invalid token" with a Chrome or Firefox origin. It refused the browser's preflight (405), so the call has to come from the background script with host permission.
- A chat that waits for the next request. Fallback: every request is a new chat that reads the edit log.

If the selection isn't reliable or the calls count, stop and rethink with Yoni.

## Yoni's list

- [x] Review the demo.
- [x] Onshape test document, made by Yoni on 24 Dec. It's called **"extention test"** (his spelling) and has very little in it. The lock in `extension/dock/onshape.js` and the test panel accept that exact name, or any name with "copy" in it. Check that it has a hole, an assembly with a screw and 2-3 versions before testing those.
- [ ] Send Onshape the question about extensions.
- [ ] PC: Chrome signed in to Onshape with the personal account, this repo with push access, Node, and Claude with the Steamhub and Supabase connectors.
- [ ] About 20 minutes for the CAD rules questions (CAD_RULES_QUESTIONS.md).
- [ ] After it's live: make the saved Claude task and paste its token into the extension. Claude writes the task's text.

**Not needed now (Yoni, 2026-12-24):** the Enterprise account's details. The extension is the way in. An API key is only for a later extra, edits while Chrome is closed. Steamhub's own nightly sync keeps using the key it has. If step 2 shows that the extension's calls do count against the limit, this comes back.

## Step 2: run the test extension

It's in `extension/test-panel/`: `page.js` reads the selection inside Onshape's page, `panel.js` calls Onshape and shows the buttons. No build step.

1. Chrome, `chrome://extensions`, Developer mode on, Load unpacked, pick `extension/test-panel`.
2. Open the copied document. Press **Onshape test** at the bottom right, then **This is the test document**. It refuses a name without "copy" in it, and every change to any other document or to an old version.
3. **Read the selection** with each of these selected: a hole, a face, an edge, a sketch, a feature in the list, a part in the assembly.
4. Yoni reads Onshape's call counter in the account's Developer settings. Press **Make 20 calls**. He reads it again, now and an hour later.
5. Select an edge: **Add a 0.5 mm chamfer**, then **Undo the chamfer**. Then the sketch size and the version name, each with its "put back" button.
6. In the assembly: **Read what is in it**, then the two insert buttons and **Take out what I inserted**.
7. Pin a comment on a hole by hand, then **Read the comments**. In a document inside a subsystem's folder, press **Read who and where**: remembering answers (4b in the plan) depends on it. The copied results include folder names, so check them before committing.
8. **Copy results**, and write each yes or no into the checklist in ONSHAPE_CLAUDE.md. Names of people and emails are left out, but this repo is public, so still read it before committing.

Undo and "put back" are forgotten when the page reloads. Then use Onshape's own undo.

`node extension/test-panel/check/check.mjs` runs all of it against a made-up Onshape (needs Playwright with Chromium). It proves what the panel refuses and that undo works, not that Onshape answers the same way.

**Not covered yet:**
- **Mating a screw.** I have no confirmed request format. "Read what is in it" returns the assembly's existing mates, so build it from those and Onshape's docs (`onshape-public.github.io/docs/api-adv/assemblies/`).
- **Finding a screw nobody inserted yet.** Onshape's screw list doesn't say which document a screw is in, so the test copies one that's already in the assembly.
- **The way a version is renamed** is a guess from the API spec. If it fails, the error shows Onshape's answer.

## What the demo decided

Approved by Yoni on 24 Dec.
- **Look (`extension/demo/index.html`):** solid bar and panels, thin line, soft shadow, no glow. The active tool gets a soft tinted square, like Claude's own dock. Steamhub's orange `#fe6a00`, flat, with dark text on it. Icons are Lucide (ISC licence), each shifted so its drawing is exactly centred.
- **Saved second version (`extension/demo/liquid-glass.html`):** liquid glass. Yoni likes it too and asked to keep it, but called its glow and look "too AI". Don't build from it unless he says so.
- **Animation:** the bar and the panel are two boxes blended into one outline (a metaball), traced every frame while moving and used as `clip-path`. Springs move the boxes. It's in the "Liquid dock" part of the script. Not tested on a real graphics card or on top of Onshape's 3D view, so check it early.
- The bar: Select, a line, Jobs, Versions, New chat, and a "Describe a change" button.
- With Select on, a click in the model opens the box and adds the thing as a label. Clicking it again removes it.
- One card shows the job: Working, Needs you, Done with one before and after picture you drag across, or Didn't start.
- Sending the next request keeps the last edit. Requests wait in line, one at a time.
- Undo removes one edit and leaves later ones. Jobs can undo or bring back any of them.
- Version names can be changed before anything is renamed.
- **No letter shortcuts**, because they would clash with Onshape's own.
- In the real page the dock needs a shadow root, so Onshape's styles and ours don't mix.
- If the Onshape tab is closed there is no dock. A request from the Claude app then has to say that Onshape isn't open.

The demo's answers are scripted, and its screw sizes are sample data, not the team's rules. Its own code is the last script in the file; the big one before it is three.js.

## Rules

- **Ask Yoni first** before a database migration, deploying a live edge function, anything on `main` (it deploys the live site), or touching real robot CAD.
- Real CAD only after 18 of 20 requests on copies are right and Undo worked every time.
- No keys or tokens in chat, code or commits. **This repo is public**, so no account details, usage numbers or email contents either.
- The Enterprise key can't go into Connect Onshape yet: it would replace Yoni's own key, and the address is fixed in the code.
- Use the `ttm-design` skill for anything visual, and read `claude-api` before writing code that calls Claude.
- Talk to Yoni plainly, short and concrete. Regular dashes only. Show how a flow looks instead of describing it in the abstract.
- After each step, update the table above and the checklist in ONSHAPE_CLAUDE.md.
