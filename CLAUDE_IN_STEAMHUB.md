# Claude in Steamhub

> **Changed 25 Dec 2026:** the engine draws only parts made only on the CNC, and Claude draws the rest from the person's own chat (DRAWING_RULES.md). The paid drawing features are gone: the upload check (`part_review`), `drawing`, `drawing_edit`, `drawing_notes`, and the Claude drawings tab. What follows about them is history.

A living plan for making Claude a working member of the team, connected to Steamhub and to Onshape. Not named CLAUDE.md on purpose: Claude Code reads that name as instructions.

**Every session that works on this:** read this whole file first. Before ending, update **Status**, add to **Decisions** (date, what, Yoni's own words where they matter) and move answered questions into the answers log. Mark anything you propose as a proposal until Yoni agrees.

---

## Status

- **Phase:** **the connector (Way 2) is built and live on the server (2026-12-11)**; waiting on one dashboard switch and a push before anyone can add it in Claude.
- **Last updated:** 2026-12-24.
- **Claude in Onshape (2026-12-24, plan only, nothing built):** reading, editing CAD and tidying versions, from the regular Claude chat through this connector. The whole plan is in ONSHAPE_CLAUDE.md.
- **Drawings through the connector (2026-12-20, built and deployed):** `get_drawing`, `draw_part`, `undo_drawing`, `reset_drawing`. Claude lays out drawings freehand, Steamhub measures every number and sends the sheet back as a picture. See DRAWING_TRAINING.md, "Claude draws through the connector". Tools now 27.
- **Connector URL:** `https://pzsxenrkaiolqulgxlcr.supabase.co/functions/v1/mcp` (edge function `mcp`, deployed; source in `supabase/functions/mcp/index.ts`, uncommitted).
- **How it signs in:** OAuth through Supabase Auth's own OAuth server. Claude finds it from the function's protected-resource metadata; the person approves on Steamhub's page `/oauth/consent` (`src/pages/OAuthConsent.tsx`). The function then queries with that person's token, so the database rules (RLS) are exactly the website's: Claude can do only what that person can.
- **Tools (23):** read: whoami, search, get_part, get_subsystem, my_work, list_tasks, calendar, find_stock, get_prototype, drive_tests, drive_files, day_summary, read_work_log, read_knowledge. Change: set_part_status, save_conclusions, add_note, create_task, update_task, write_update, reserve_stock, release_stock, log_work.
- **Drive tools (written 2026-12-16, not deployed):** `drive_tests`, `drive_files` and `save_conclusions`, see PROTO_DRIVE.md. They need the `GOOGLE_SERVICE_ACCOUNT` secret; until then they answer that the key isn't set up. Notes and comments made through Claude are marked "through Claude" on the site.
- **Database (applied):** `mcp_calls` (every tool call, for checking what Claude did), `work_log` (full-detail record of what people did with Claude, never summarised away), `knowledge` (articles Claude gets; `always` ones are sent at connect: team-rules, logging). Mentors, captains and admins can edit knowledge.
- **Tested 2026-12-11** through a signed-in session: every read tool, create/update task, notes on parts and tasks, Calendar update, work log write and read. Test rows removed. **Not tested on purpose:** reserve/release stock and a real status change (real stock and parts).
- **Yoni's steps, in order:**
  1. ~~Supabase OAuth Server on~~ **done 2026-12-16** (path `/oauth/consent`, dynamic registration on, Site URL `https://steamhub1577.com`). Checked: authorization-server metadata and the registration endpoint answer, and the `mcp` function returns 401 pointing Claude to its protected-resource metadata.
  2. Push, so `/oauth/consent` is on the live site.
  3. In Claude: Settings → Connectors → **Add custom connector**, paste the URL above, sign in with Google, Allow.
- **Waiting on:** the team's paid Claude account (each member adds the connector to their own seat), and the mentor's Onshape extension talk.
- **Next step after it's connected:** use it for a week, then cut and add tools with Yoni; write more knowledge articles (drawing rules, CAD conventions).
- **Not before the account lands:** the chat inside Steamhub, moving the API key off Yoni's account.
- **Changed 2026-12-04:** Claude drawings and Claude matching of bought parts start now on Yoni's API key (planned in CATALOG.md). Move them to the team account when it lands.

---

## The vision, in Yoni's words (2026-12-03)

> We will have our account that everyone will work with. In that account, we will have the connector MCP. Everything you tell that Claude (it also has memory, and instructions from the MCP on how drawings should look), all of the info Steamhub has, transfers to the Claude, so the Claude knows all of what Steamhub knows. When we work with Claude, it also transfers that data to Steamhub, and that Claude is also connected to Onshape. So they're all connected, and everything we do is told to everyone else in that system: to Claude, to Onshape, to Steamhub. I can ask that Claude to do this and that in Steamhub and it will do it. I can talk with it about the intake. All of the team works with this one Claude, which gives it so much info: it knows what we all did that day because we talked about it with Claude. So it can help with our summaries, with mentors asking questions, with a lot of stuff.

And on detail (same day): "details are lost, the important stuff can be lost, and in our engineering work all of the small details are important." So **nothing may depend on a shortened summary.**

### Where it came from

A mentor uses AI heavily at his job. He built an extension that lets Claude work in his Onshape. Examples he gave: "replace these with countersunk screws" and Claude also makes the countersink chamfers; it helps with calculations and drawings; because it works alongside him it knows every change, keeps his versions tidy, and helps summarize his day. It's under active development, so Steamhub can be a source of ideas for it. He will come and explain it to the team.

### What we want out of it

1. Anyone can ask the team's Claude to do things in Steamhub ("mark 3004 done", "what's left on the intake?", "move the CAD phase a week", "write today's update from what I did"). It controls the website the way a person does; it does not write code.
2. Claude knows what Steamhub knows (parts, stock, who's making what, Calendar, prototypes, SteamLab) and what Onshape shows.
3. What people do with Claude flows back into Steamhub, in full detail, so the whole team (and every Claude) knows what everyone did.
4. Daily summaries, answers to mentors' questions and catching up all come from that shared record.
5. Later: Claude makes the shop drawings instead of Steamhub's own drawing engine.

---

## Decisions

| Date | Decision |
| --- | --- |
| 2026-12-03 | Big new direction: Claude as a team member working with Steamhub and Onshape, so the loop (CAD, parts, Calendar, summaries) closes in one place. |
| 2026-12-03 | A mentor's extension lets Claude work in his Onshape (edits, calculations, drawings, tidy versions, day summaries). Still being developed; Steamhub can feed it ideas. |
| 2026-12-03 | A paid team Claude account is coming, bought by a mentor: "around $200, with seats". Exact plan unknown. |
| 2026-12-03 | The Onshape side is a **browser extension** that connects to Steamhub. Reason (Yoni): Onshape's EDU limit of 2,500 API calls a year per seat; an extension works inside the Onshape page and uses no API calls. |
| 2026-12-03 | **The connector comes first** ("the connector is the most important"). |
| 2026-12-03 | Chat inside Steamhub and Claude-made drawings wait until the account lands. Drawings also need the engine's current rules written as instructions for Claude first, "so it does the drawings how we want them and good". |
| 2026-12-03 | Through the connector Claude may **change** things in Steamhub, not only read ("change ofc"). It controls the website as the person; it doesn't write code. |
| 2026-12-03 | A lead approves CAD changes Claude makes, but "make it a fast and easy and accessible process, so it doesn't slow us down". |
| 2026-12-03 | The Claude API key moves off Yoni's account only when the team account lands. |
| 2026-12-03 | Steamhub is the shared memory between everyone's Claude (each seat's own memory is private; see The shared brain). |
| 2026-12-03 | **No skill.** The know-how (drawing rules, conventions, logging rules) lives in a knowledge section inside Steamhub; the connector serves it, and calculations run in Steamhub as connector tools. |
| 2026-12-03 | **No detail may be lost to summarizing.** Details are stored on the thing they belong to as they happen, plus full session logs; summaries are only a way in. |
| 2026-12-20 | Drawings are made and changed by Claude **through the connector**, freehand (Yoni picked full freehand over engine-only dimensions). Live with undo, every drawn part, the website box stays. Every number is measured by Steamhub from the geometry. |
| 2026-12-24 | Claude may edit CAD, from the regular Claude chat through this connector, under the safety rules in ONSHAPE_CLAUDE.md. A shared Enterprise key is OK. Onshape's own MCP servers are "off the table". |

---

## Facts that shape the design

### A subscription and the API are different things

- **A Claude subscription** (Pro, Max, Team, Enterprise; plans with seats) is paid per person per month, for **people** using Claude: the Claude app on web, desktop and phone, Claude Code, Claude in Chrome. It does **not** give Steamhub a key its code can call. Max is about $200 a **month** per person; Yoni first said "a week". Check the exact plan when it's bought.
- **The Claude API** (the Claude Console) is what Steamhub's own code calls. It's paid per token, separately from any subscription. Steamhub already has one, on Yoni's key.
- **Sharing one seat between many people** goes against Anthropic's terms and gets rate-limited. A plan with seats gives each person their own sign-in.

### Everything runs on your own Claude (Yoni, 25 Dec: "move everything, I don't want my API there")

Live since 25 Dec 2026. The first trial recap took 22 seconds, the first real SteamLab question 37. The old `claude` function and the secret `ANTHROPIC_API_KEY` are deleted. Bought parts (34 seconds) and a pasted meeting were tried on a real Claude too. Rejected parts only against a pretend one so far.

- **How:** each feature puts its rules and data in a job (`claude_work`), Steamhub presses "run" on the person's Claude task, and the chat takes the job with `work_start`, answers with `work_done` and waits for more with `work_next` (`mcp/work.ts`). The function `claude-work` checks each answer and saves it. No API key anywhere.
- **Whose Claude:** questions, meetings and bought parts use the Claude of whoever pressed. The nightly recap and the reject reports use the first admin who connected one (Yoni). Nobody works on someone else's Claude. Without one, the button says to connect it.
- **When it doesn't answer:** the recap tries every hour, three times, then tells the admin. A reject report goes out after half an hour with the lead's own note.
- **Check:** `node supabase/checks/claude-work.mjs`.
- **Deploying `mcp`:** always from a folder that has `mcp/work.ts`, or these features stop answering.

### Each seat is its own Claude

Every person signs in as themselves. Claude's memory, projects and chats belong to that person (team plans can share some projects, to check). Noa's Claude can't see what Tom told his. So "one Claude that knows what everyone did" can't come from Claude's own memory: it has to come from **Steamhub**, which every Claude reads and writes through the connector.

### Onshape's call budget

Every EDU Onshape seat gets **2,500 API calls a year**. Steamhub's read-only sync already counts and caps them (ONSHAPE.md, "The call budget"). An assistant editing CAD through the API would burn through that fast, which is why the editing side is a browser extension.

---

## What already exists in Steamhub (2026-12-03)

**Stack:** React 19 + Vite (TypeScript) on Vercel (steamhub1577.com, built from GitHub main), Supabase (project `pzsxenrkaiolqulgxlcr`: Postgres, Google sign-in, storage, edge functions in Deno, pg_cron). It's an installable app (PWA) with a service worker (`sw/sw.js`). About 31 active members, 9 of them mentors. Database about 26 MB, files about 157 MB.

**Roles** (`src/lib/auth.tsx`, `profiles`): admin (Yoni), captain, mentor, workshop lead (`canAssign`), shared workshop PCs (`shared`, CNC room PC has `room = 'cnc'`), section leads in the Calendar (`cal_groups.lead_id`, team groups like Mechanics), subsystem leads (`subsystems.lead_id`). `can_delete_robots()`, `sees_all()` (admin, captain, mentor: look at People) and `can_manage_people()` (admin, mentor: its buttons) are database functions. Connector tools must respect these exactly as the pages do.

> **Deleted 25 Dec 2026** ("Everything runs on your own Claude" above). The rest of this part is history.

**The Claude gateway**, edge function `claude` (`supabase/functions/claude/index.ts`):
- The only place Steamhub calls Claude. The key is the secret `ANTHROPIC_API_KEY` (Yoni's for now). Model `claude-opus-5-5` ($4 / $20 per million tokens) with server-side fallbacks.
- The browser names a feature; the prompt lives on the server. Features: `part_review` (checks a part's drawing and route on STEP upload, or a training example), `ask` (SteamLab question about synced CAD data), `drawing_notes` (admin: turns training feedback into rules), `reject_reports` (run every 5 minutes by cron).
- Every call is written to `ai_calls` (who, feature, model, tokens, cost). Daily caps per person: part_review 600, ask 40, drawing_notes 20.
- Spend so far: part_review 225 calls $3.18, ask 3 calls $0.17, reject_report $0.04, drawing_notes $0.02.

**Other Claude use:** edge function `steamlab-recap` writes nightly recaps at 02:00 Israel time (pg_cron `steamlab-recap`): team recap to mentors, a per-subsystem recap to each lead, as pushes (STEAMLAB.md).

**Onshape today** (ONSHAPE.md): edge function `onshape`, read-only. Each person pastes their own read-only Onshape API key (stored in Vault). It syncs material, mass and made/bought per part, robot weight and centre of mass, and STEP from Onshape, and counts every call. Decided 2026-11-14: read-only, "AI is not trusted to design parts", no FRCShaper clone (the team uses the FRCShaper Chrome extension as is). **The mentor's extension changes this picture** (see Onshape below).

**Drawings today** (DRAWING_TRAINING.md): Steamhub makes drawings itself. A STEP upload is split into parts in a web worker (`src/lib/step/`: `engine.js`, `classify.js`, `partStep.ts`, `dxf.ts`), and `src/lib/drawing.ts` draws them (PDF, DXF). CNC drawings stay minimal: width plus bearing checks, and any CNC part gets the plate drawing. The admin training page `/manufacturing/drawings` collects corrected drawings in `drawing_examples`, `drawing_reviews` and `drawing_lessons`; approved lessons (up to 30) feed the `part_review` prompt. Known engine bug: swapped diameter labels on turned parts with a bore.

**Data Claude would read and write** (65 public tables). The main ones:
- Manufacturing: `robots`, `subsystems`, `parts`, `part_events` (history), `part_requests` ("ask first"), `part_reviews`, `hardware` (screws), `wishlist`, `step_uploads`, `subsystem_checks` (approval checklist per person).
- Stock: `pieces` (stock and reservations), `plates`, `materials`, `end_mills`, `locations`.
- Calendar: `cal_sections`, `cal_groups`, `cal_lists`, `cal_phases`, `tasks` (statuses todo, doing, done, delayed, cancelled), `task_owners`, `task_waits`, `cal_updates` (daily updates), `events` (kinds Event and Competition), `phase_notes`.
- Prototypes: `prototypes`, `prototype_tests`, `prototype_blocks`, `param_defs`.
- Everything else: `comments` and `comment_follows` (comments on anything, by `target_kind` + `target_id`, a natural home for detail notes), `notifications` and `push_subscriptions`, `steamlab_recaps`, `home_layouts`.

**Pages** (routes in `src/App.tsx`): Home, Stock (`/stock`, plates, cut list, end mills, mechanisms), Manufacturing (`/manufacturing/...` robots, subsystems, parts, board, screws, drawings, label, wishlist), Prototypes, Calendar (board, month, Gantt, groups, updates, summary, sections, import), SteamLab, CNC dashboard (`/cnc`), Tools (center distance, tap drills, calculators), Handbook, People, Notifications.

---

## The two ways Claude connects

### Way 2: Steamhub inside Claude (the connector). First.

Steamhub becomes a tool the team's Claude can use, covered by the seats.

**How it works, step by step:**
1. We build an **MCP server** (MCP is the standard way to give Claude tools) at an address like `steamhub1577.com/mcp`, most likely as another Supabase edge function next to `claude` and `onshape`.
2. It offers Claude a list of **tools**, each with a name and a plain description, plus **instructions** (team rules, drawing rules, how to log details) that every connected Claude receives.
3. Each person adds it once in Claude: Settings, Connectors, add a custom connector, paste the address, sign in to Steamhub with Google. Claude then acts **as that person**, with exactly that person's rights.
4. Someone asks; Claude picks the tools; Steamhub does the work and answers; Claude replies. Steamhub's pages update live (realtime), as if the person had tapped the buttons.
5. With the mentor's Onshape extension connected too, one conversation can see a CAD change, update the part in Steamhub and record the detail.

**Rules (agreed or obvious):**
- Claude may read and change. It does only what the tool list offers, with the person's rights.
- Anything that can't be undone (deleting, cancelling, releasing to the workshop) is confirmed by the person first.
- Every change Claude makes is marked as made through Claude, by whom, so the history shows it.

**Technical questions to settle when building:**
- Sign-in: Claude's custom connectors sign in with OAuth. Check whether Supabase Auth can act as the OAuth server, or whether the edge function needs a small OAuth layer that ends in a normal Supabase session.
- Where it runs: an edge function is simplest. Check MCP streaming over HTTP and the edge function time limits.
- Which plans allow custom connectors, and whether an admin must enable them for the team.
- Logging: every tool call goes to a log (like `ai_calls`), for safety and so the work log can be built from it.

### The connector: cost, time, difficulty, limits and risks (as explained to Yoni, 2026-12-03)

**Money:** building it costs nothing extra. It runs as a Supabase edge function, and the free plan allows 500,000 function calls a month; a tool call is one. Claude's side is covered by the seats: no per-token API bill for connector use. But every seat has a usage allowance, and tools that return big piles of data use it up faster, so tool answers must stay short and to the point.

**Time (rough):** read-only tools with sign-in, a few working sessions; change tools, detail notes and work logs, about another week of sessions; then ongoing tuning of tool wording as the team uses it. Every new Steamhub feature later also needs its tools added.

**Difficulty: medium.** The hard parts:
- **Sign-in.** Claude's custom connectors sign in with OAuth, which Steamhub doesn't have yet (it uses Google sign-in through Supabase). This is the riskiest piece of the build.
- **Designing the tools.** Too many or vague tools confuse Claude; a few clear ones work best.
- **Rights.** Every tool must apply the same rules as the pages (leads, mentors, delete rights).

**Limits:**
- Only people with a seat get it. Check that custom connectors are allowed on the plan bought, and whether an admin has to switch them on.
- Claude doesn't "know everything" automatically: it asks Steamhub when the question needs it. Good tool descriptions decide how well it does.
- Detail notes and work logs rely on Claude following the instructions, so they can be missed. Every **change** made through a tool is logged by Steamhub itself, so that part can't be missed.
- It needs internet, like Claude itself.

**Risks, and what guards against each:**
- Claude does the wrong thing (marks the wrong part done): confirmation for anything big, every change marked "through Claude" and easy to undo, deleting not offered at first.
- Prompt injection: text stored in Steamhub (a comment, a part name) could contain words that try to steer Claude. Guards: tools return data clearly marked as data, risky actions need the person's confirmation, Claude never gets more rights than the person.
- A stolen connector sign-in acts as that person: sign-ins expire and can be revoked per person.
- MCP is still young and changes: keep the connector small and on the standard libraries so updates are easy.

### A skill instead of the connector? (asked 2026-12-03)

Yoni asked whether a skill full of scripts for Steamhub could replace the connector and be faster or better. A skill is a folder of instructions and scripts Claude loads when the task needs it; in the Claude app its scripts run in Claude's sandbox.

| | Skill (instructions + scripts) | Connector (MCP) |
| --- | --- | --- |
| Good for | Know-how: drawing rules, team conventions, how to log details, calculations that need no internet (center distance, tap depth, motor curves) | Live data and actions: read and change Steamhub as the person |
| Build | Easy: files, no sign-in, no server | Medium: sign-in (OAuth), a server function |
| Reaching Steamhub | Weak: the sandbox's internet is limited (set by the plan's admin), and the script would need a key inside the skill | Built for it |
| Per-person rights | No: one key inside the skill gives everyone the same full access, and anyone who opens the skill can copy it | Yes: each person signs in, and Steamhub applies their rights |
| Changes logged as who | No | Yes |

**Decided (Yoni, 2026-12-03): no skill. The know-how lives inside Steamhub and the connector serves it.** Yoni: "instead of having a skill that stores all of that info, we have a folder or something in the website itself that stores that info, and the MCP has access to it because it has access to the website."

How that works:
- A **knowledge section in Steamhub** (a page, admin and mentor editable): drawing rules, team conventions, part numbering, units, how to log details, anything Claude should know. Edited in the website, no reinstalling anything.
- The connector hands the short, always-needed part to every Claude when it connects (its instructions), and offers a tool to read any longer article when the task needs it.
- **Calculations run in Steamhub, as connector tools** (center distance, thread depth, motor curves, weight), using the same code as the website's calculators. Same numbers everywhere, and nothing to copy.
- The same knowledge also feeds Way 1 (Claude inside Steamhub) and the existing gateway prompts, so there's one source of truth.
- Trade-offs accepted: reading an article is a tool call (a little slower, uses a bit of the seat's allowance), and it needs internet, which the connector needs anyway.

### Knowledge instead of skills (live 2026-12-24)

Yoni: load the MDs into Steamhub instead of making skills, and the connector knows them by itself. Backend only, no page: he adds and changes articles by telling Claude.

- **How Claude knows what to open:** every article has `use_when`, one line of up to 200 characters. All the lines go to every Claude when it connects, and on `read_knowledge` too. Claude Code cuts a connector's opening text at about 4,000 characters, so the lines come first and `save_knowledge` warns when it gets too long.
- **Articles hold files** (`knowledge_files`), so a skill's references load only when needed. TTM-Design is served this way and stays a skill too.
- **Only the admin edits** (it was admins, mentors and captains). Everyone else's Claude asks first, then sends a suggestion. The admin gets a notification, and nothing is live until he approves.
- **History:** every change keeps the version before it. Undo works on removed articles too.
- **Tools:** everyone has `read_knowledge` and `suggest_knowledge`. The admin also has `save_knowledge`, `undo_knowledge`, `remove_knowledge` and `knowledge_suggestions`. For the admin, the list shows how often each article was opened in 30 days.
- **The texts are not in this repo**, because it's public. They live in the database only.
- **Migration:** `20261224115329_knowledge_skills.sql`, applied.
- **Live `mcp`** is version 8, deployed from commit `ccf9437`. To go back: deploy the one line with `ccb1b06`. The database change can stay, except that mentors and captains no longer edit articles.
- **Don't deploy `mcp` from a copy without this work**, or the articles stop loading by themselves.
- **Tested** on a local database with the real function: rights, suggestions, undo and files. 12 fresh Claude Code chats with ordinary requests in English and Hebrew all opened the right article. Not tried in the Claude app.

### Way 1: Claude inside Steamhub (API). When the account lands.

Steamhub calls Claude itself through the existing gateway: a chat inside Steamhub's own pages, and buttons on pages. It works for students without a Claude seat, is paid per token, and every message is saved in full in Steamhub. It moves to the team's own Console account with a monthly spend limit when the account lands.

---

## The shared brain

Steamhub is the team's memory. Every Claude reads it and writes into it through the connector, so all the Claudes act like one, and the memory belongs to the team and survives seasons.

**No detail gets lost. Three layers, never only a summary:**

1. **Details stored where they belong, the moment they happen.** A decision goes onto the part, subsystem, task or prototype it's about, with the numbers and the reason. Example: "3004: M5 countersunk, 90° chamfer, because the plate sits flush under the roller". Open part 3004 next season and it's there. Possible home: `comments` (already attached to anything by kind + id), marked as written through Claude, with structured numbers alongside the text.
2. **A full work log per session:** every change, number, decision, problem, open question and what's next, linked to the parts and tasks it touched. Not shortened. The day's summary and SteamLab's recap are written **from** these logs and link back to them.
3. **The whole conversation, where we can get it.** Steamhub's own chat (Way 1) saves everything in full. In the Claude app, the connector only receives what Claude sends it, so the instructions tell Claude to log as it goes and, when unsure whether a detail matters, to record it. The full app chat can't be pulled out automatically; check whether the team plan has an export.

**Who sees what:** anyone on the team can open any log entry and detail note; people can correct their own. Private talk that isn't logged stays in the person's own Claude.

**Instructions travel with the connector:** drawing rules, part numbering, naming, units (kg, mm), English UI words, how to log. They're stored in Steamhub's knowledge section and served by the connector. Nobody has to paste them into their Claude.

---

## Proposal: the connector's tool list (draft, not agreed)

A starting point for the next session to go over with Yoni.

**Read:**
- Search everything (parts by number or name, stock by size, tasks, prototypes, people), like Ctrl K.
- A subsystem's status: parts made, in progress, to make, released, bought, weight, lead, checklist progress, current phase.
- A part: details, drawing, history, notes, who's making it, requests.
- My tasks and parts; a group's tasks and phases; the Calendar for a date range; upcoming competitions.
- Stock that fits a size; reservations.
- Prototypes and their tests and parameters.
- Today's updates, SteamLab's day (machine time, what happened), recaps.
- The work logs and detail notes (search by part, subsystem, person, day).

**Change:**
- Part: set status (start, done, missing), assign, mark urgent, add a detail note, ask a question ("ask first").
- Task: create, edit, move dates, set status (including delayed and cancelled), add owners, add a detail note.
- Phase: status and dates.
- Daily update: write or edit a group's update (any day, like the page allows).
- Stock: reserve and release a piece, add stock.
- Prototype: record a test's parameters and result, add a note.
- Work log: start, add to, and finish a session log.
- Knowledge: read an article from Steamhub's knowledge section (drawing rules, conventions).
- Calculators: center distance, thread depth, motor curve, weight, with the website's own code.
- CAD change: record that Claude changed a part in CAD and ask the lead for approval.

**Not offered at first:** deleting robots, subsystems or parts; People and roles; settings and syncs.

---

## Onshape: what changes

**Newer than this section: ONSHAPE_CLAUDE.md (2026-12-24).** Where they differ, that file wins.

- 2026-11-14 (still true for Steamhub's own sync): Steamhub reads Onshape only, with read-only keys, and counts calls.
- New: the mentor's browser extension lets Claude **edit** CAD inside the Onshape page, and it connects to Steamhub.
- **Lead approval, fast** (agreed). Proposal: when Claude changes a part in CAD, Steamhub marks the part "changed by Claude" with what changed and the Onshape version, and the lead gets a push. One tap approves, from the push, the part page or the Home "waiting for your answer" list. A changed part that's already released waits for approval before the workshop sees the new drawing.
- Whatever the extension learns (what changed, versions) should reach Steamhub as detail notes on the parts.

### Extension or Onshape API? (asked 2026-12-03)

Yoni: "we have Enterprise and one account", so maybe the API is possible after all. Which Enterprise (Onshape's or Claude's) and the account's yearly API call limit are not confirmed yet; check in the Onshape account or developer portal.

| | Browser extension (in the Onshape page) | Onshape API (from Steamhub's server) |
| --- | --- | --- |
| Speed per action | Fast if it calls Onshape the way the page does; slow if it clicks through the screens | Fast and direct: no screen to load, several requests at once |
| Needs | Someone with Onshape open in a browser | Nothing open: works from a phone chat, at night, anywhere |
| Call limit | Not counted | Counted per account per year (EDU 2,500; Enterprise higher, number to check) |
| Who it acts as | The person signed in to Onshape in that browser | The account whose key is used; with one shared account, every change shows as that account |
| Editing CAD | What the mentor's extension already does | Possible (adding and changing features), but each edit is several calls and needs building |

Likely best: **reading through the API** (fast, works without a browser, a few calls per sync, as Steamhub already does) and **editing through the extension** (no calls used, and the person sees the change happen in their own Onshape). Decide once the account type and its call limit are known.

## Drawings by Claude (when the account lands)

- First, write the engine's current rules as instructions for Claude: what each machine's drawing shows (CNC: plate drawing, width and bearing checks only; lathe, mill, 3D print), title block, material and thickness text, units, part numbering, plus the approved `drawing_lessons`.
- Two routes: (1) **Onshape makes the drawing and Claude drives it** through the extension, then Steamhub fetches the PDF (probably the strongest); (2) Claude draws from the STEP geometry directly (riskier for exact dimensions).
- The test: the drawing training loop's corrected examples. A new way replaces the engine only when it beats the engine on those same parts.

---

## Answers log

**Round 1 (2026-12-03):**
1. Which account? "Not sure, but it's a 200 something with seats."
2. What first? "It's all tied together, no? The connector is the most important. The chat in Steamhub is only when we have the account, and the drawings for Claude is also when we have the account, and we still need to add the instructions to it for what the engine uses now."
3. Change or only read? "Change ofc."
4. Lead approval for Claude's CAD changes? "Yes, but make it a fast and easy and accessible process, so it doesn't slow us down."
5. Move off Yoni's API key? "Only when the account lands."
6. Clarified: through the connector Claude controls the website, not code.
7. Concern raised: summaries lose details. Answer: the three layers above.

## Open questions

For Yoni:
- Which exact plan and how many seats? Who gets a seat (leads who CAD, mentors, everyone)?
- Students without a seat: is Way 1 (chat inside Steamhub) their way in, and with what daily limit?
- Should every Claude change show in Steamhub's activity feed and SteamLab, like a person's?

For the mentor, when he explains:
- What exactly can the extension do today: the full list of actions, reading and writing?
- How do the extension and Claude talk to each other (MCP connector, Claude in Chrome, something else)?
- How does it keep versions tidy and write the day's summary: what does it save, and where?
- Does it work with students' EDU Onshape accounts?
- Will he share it with the team, and how do updates reach everyone as he changes it?
- What does he wish it knew that Steamhub knows (parts, who's making what, stock, deadlines)?

## Proposed order of work

1. Go over the tool list and the logging design with Yoni (no account needed).
2. Pictures and a clickable demo of the Steamhub side: a part's detail notes, a work log, the "changed by Claude, approve" flow.
3. Build the connector, read-only tools first, tested with Yoni's own Claude.
4. Change tools, detail notes and work logs.
5. Hook in the mentor's extension.
6. When the account lands: move the API key, the chat inside Steamhub, then drawings by Claude against the training examples.

---

## How Yoni works (for any session)

- New ideas go: rounds of questions with suggested answers, then pictures, then a clickable demo (in the gitignored `Creations/` folder), then the plan in an .md, then building phase by phase. Don't jump to code.
- UI words in English; Hebrew only in the Handbook. Design follows the ttm-design skill (Use pages: quiet buttons, the interface takes no colour, sentence case, no em dashes).
- Commit and push only when Yoni asks (usually end of day). Pushing main deploys live.
- Live data is real. Test records may be added on live but must be removed after, and real stock is never touched.
- Load the claude-api skill before writing any Claude code.
- Related plans: SERVER.md (workshop PC and WD My Cloud), ONSHAPE.md, ONSHAPE_CLAUDE.md, STEAMLAB.md, DRAWING_TRAINING.md, PLAN.md.

## Deploying the connector

**Since 2026-12-22 the live one was bundled straight from this PC:** `npx supabase functions deploy mcp
--project-ref pzsxenrkaiolqulgxlcr --no-verify-jwt`. It packs the files as they are on disk, so
unpushed work goes live too: deploy right after a push so GitHub and the live function match. The
older way, below, still works for rolling back to a commit (the last one deployed so was `748a299`).

The `mcp` function imports the drawing engine from `src/lib/step`, outside the functions folder. It
is deployed as a one-line `index.ts` that imports `supabase/functions/mcp/index.ts` from the public
GitHub repo **at a commit**:

```ts
import 'https://raw.githubusercontent.com/yolka5/steamhub-2027/<commit>/supabase/functions/mcp/index.ts'
```

Supabase bundles it at deploy time, so the live function is exactly that commit. To deploy a change:
push it, then deploy that one line with the new commit (verify_jwt off). Never deploy from an
unpushed commit: the import would fail.
