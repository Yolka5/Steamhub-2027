# Changes plan

Small design changes a group has to make, kept as a checklist. A mentor goes over a subsystem and the lead types the changes live, or the meeting summary doc gets imported and Claude sorts its changes into each group's list. Written 2026-12-02 from Tomer's request in the team chat and three rounds of Q&A with Yoni, and built the same day (all five phases). **Built, on the branch `claude/amazing-ptolemy-0kokwf`; the database and both functions are live. See [To go live](#to-go-live).**

## To go live

1. **Merge the branch** so Vercel deploys the app. The database (`20261202095722_changes.sql`, `20261202100531_changes_checklist.sql`) and the functions (`claude` v7, `steamlab-recap` v5) are already live and only add things, so nothing breaks before the merge.
2. **Google Drive (optional).** Until it's set up, the Drive tab says it isn't connected, and links, .docx files and text all work. To turn it on, in the Google Cloud project that Google sign-in uses:
   1. APIs and services, Library: turn on **Google Picker API** and **Google Drive API**.
   2. Credentials, Create credentials, **API key**. Restrict it to websites `https://steamhub2027.vercel.app/*` and `http://localhost:5173/*`, and to the Google Picker API.
   3. Credentials, the **OAuth client** Supabase's Google sign-in uses: add `https://steamhub2027.vercel.app` and `http://localhost:5173` to Authorized JavaScript origins. Copy its Client ID.
   4. OAuth consent screen, Data access: add the scope `.../auth/drive.file`. It's a non-sensitive scope, so Google doesn't review it.
   5. The **project number**: IAM and admin, Settings.
   6. In Vercel (Settings, Environment Variables) and in `.env`: `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY`, `VITE_GOOGLE_APP_ID` (the project number). Then redeploy.
3. **Check once on live:** import a real meeting doc (a public link or a .docx), and see that the lead gets the push.

## Built (2026-12-02)

- **Database:** `change_reviews`, `changes`, `change_imports`, and `cal_updates.change_ids`. A trigger keeps `done_at` and `done_by` with the status, and drops a change's review when it moves to another group. Tested on live inside a rolled-back transaction.
- **Changes tab** (`src/components/Changes.tsx`, `src/lib/changes.ts`): reviews with "2 of 6", folded once all done (remembered per device), typing live with Enter, pasting a list, ticks with Undo, edit, photos, Make it a task, delete with a confirm step.
- **Import meeting** (`/calendar/changes/import`, `src/pages/cal/ImportMeeting.tsx`, `src/lib/meeting.ts`): Drive picker, link, .docx (`mammoth`, its own file), text. The check screen can fix, move, delete and add lines, and survives a reload (kept in the tab's session). `meeting_changes` in the `claude` function, capped at 20 a day per person.
- **Around Steamhub:** Home card for leads, a line on the subsystem page, open changes on the part page, Open changes on mentor Home (new default block), changes done that day under daily updates (group page, update page, Summary), the SteamLab recap, Ctrl K, the backup zip, and two guide steps (no screenshots yet).
- **Checked** on demo data in Chromium, computer and phone, light and dark: typing live, pasting, ticking and Undo, editing, a photo, Make it a task, a Hebrew .docx through the whole import with a stand-in Claude answer, saving into three groups, and the lead's notification. No sideways scrolling on the phone. The real Claude call wasn't run from here (no signed-in user), so the first real import is the test of the prompt.

### Different from the plan

- **A checklist, to do or done** (Yoni, during the build): no In progress. The database allows only those two.
- **One meeting name for the whole import**, not one per group: it's the same meeting.
- **Make it a task** copies the text and the part link. Tasks have no photos, so the photos stay on the change.
- **Mentors who already customised Home** don't get Open changes on its own: they add it from Customise.

## Why this shape

Tomer asked for a place to write the changes from a review (CDR, a mentor pass) and mark them to do, in progress or done, so everyone can see what's still missing. Tom asked whether that's just the Calendar. It isn't, and Tomer said why: these are tiny ("plate 3001 from 5 mm to 3"), and 30 of them as Calendar tasks would bury the Board and the Gantt, where every task has phases, dates and a bar.

So Changes sit **next to** the Calendar: they belong to the same groups and use the same status pills, but they never show on the Board, the month grid or the Gantt. A change that turns out big can be moved into the Calendar as a real task with one tap.

## Decisions

- **Name:** Changes. "Intake · Changes", "+ Change", "Import meeting".
- **Owner:** one list per Calendar group: each Mechanics subsystem, CNC, Workshop, Electronics, Programming, Strategy, and any custom group. Changes have no person on them. The group's lead is responsible for them.
- **Reviews:** changes sit under the review they came from ("CDR with Omer · 2 Dec"), with a count ("8 of 12"). A review folds away once all of its changes are done. A change added on its own, with no review, goes in a plain list at the bottom of the group.
- **Status:** a checklist, to do or done (changed from three states during the build). A wrong change gets deleted.
- **Everyone signed in** can add, tick, edit and delete, like the rest of the Calendar.
- **Where it shows:**
  - A **Changes** tab on the Calendar group page (on phones, next to Tasks, Phases and Updates). The main place.
  - A short **Changes** block on the Manufacturing subsystem page, linking to the tab.
  - A **Home card** for leads with their groups' open changes. They can tick them right there.
  - **Mentor Home:** a block with each group's open changes ("Intake · 4 open from CDR with Omer").
  - **Part page:** the open changes that mention that part.
  - **Never** on the Board, month grid, Gantt or Plan.

## Typing live (during a review)

```
Intake · Changes                         [ Import meeting ]

▾ CDR with Omer · 2 Dec                          8 of 12
   ☐ Plate 3001 from 5 mm to 3
   ☐ Move the bearing block 10 mm up
   ☐ Add a hole for the zip tie
   ✓ 4 done

▸ Review with Shai · 28 Nov                      Done

[ + Change ]  [ New review ]
```

- **New review** asks for a title (it starts as "Review · 2 Dec") and puts the cursor in the first line.
- **Enter** saves the line and opens the next one, so typing live never needs a tap. Empty Enter closes it.
- **Slow internet (2026-12-28):** lines save one after another in the order they were typed, each on its own. Before, a line typed while the last one was still saving could be glued to the next. A line that doesn't save waits under the box with Try again.
- **Pasting** several lines splits them into one change each, with numbers, dashes and bullets stripped (no AI needed for this).
- Titles and changes get `dir="auto"`, so Hebrew and English both read right.

## Import meeting (Claude)

One meeting summary covers several groups. Claude reads the whole doc and gives each group its own changes, and you check them before anything is saved.

- **Where:** "Import meeting" in the Calendar's ⋯ menu and on every Changes tab. Same screen either way.
- **Sources:**
  - **Google Drive:** Google's own file picker. Each person allows Steamhub once, and only for the files they pick (`drive.file`, Google's narrowest Drive permission, which needs no app review). Google Docs are read as text, and .docx files in Drive are downloaded.
  - **Link:** paste a Docs link. Steamhub tries the Calendar's Google account first, which works if the doc or its folder is shared with it. If that fails, it opens the picker on that doc.
  - **.docx file** from the computer or phone: read in the browser (`mammoth`, loaded only when it's used), so the file never leaves the device.
  - **Text:** a plain paste box as a fallback for anything else.
  - There's no shared folder for meeting summaries (Yoni, 2026-12-02), so there's no list of latest docs. The picker and links cover it.
- **Claude** (a new feature `meeting_changes` in the existing `claude` edge function, with a daily cap like the others):
  - It gets the doc text, today's date, and the season's groups with their names, sections, subsystem numbers and leads.
  - It returns, per group, a review title (the doc's title or the meeting's name plus the date) and the changes as short lines in the doc's own language, never translated. Part numbers it sees (3001) are kept. Anything it can't place goes under **Not sure where**.
  - It only uses what the doc says. It never invents changes or merges two into one.
  - Cost: about 10K tokens in and 3K out, so roughly $0.10 an import.
- **Check before saving:**
  - The changes are grouped by group, each with its review title (editable).
  - Every line can be edited, deleted or moved to another group (a group picker on the line).
  - Lines in Not sure where have to be placed or deleted before Save.
  - **Save** writes everything at once. Nothing reaches anyone's list before that.
- **Importing the same doc again** (it was edited, or two people imported it): Steamhub remembers the doc (Drive file id, or a hash for files and pasted text) and the changes it gave. The second import shows only lines that aren't already there, and adds them to the same reviews. Matching is done in the app on cleaned-up text, plus Claude is given the existing lines and told to skip them.

## Extras on a change

- **Part link:** a part number in the text ("3001") links to the part, matched against the group's subsystem parts. The part page lists its open changes, so whoever re-releases it sees them.
- **Photo:** up to 3 per change (a CAD screenshot), shrunk like daily update photos and stored in the same private bucket under `changes/<group id>/`.
- **Turn into a task:** from the change's menu. This makes a Calendar task in the same group with the change's text and photos and opens the task window to set dates. The change then shows "→ Task" and follows the task's status, so nothing is tracked twice.

## Around Steamhub

- **Notify the lead:** when someone else adds changes to their group, the lead gets one notification per save ("Tom added 6 changes to Intake from Meeting 2 Dec"). It goes through the existing bell and push. Nobody is notified about their own actions.
- **Daily update:** the update screen lists the changes the group finished that day under the text box, and they're saved with the update, so the Summary shows them without anyone retyping them.
- **SteamLab recap:** the nightly JSON gets each group's changes done that day and the count still open, with the oldest open review. Claude's prompt can name a review that's been sitting.
- **Ctrl K** finds changes by text. **People → Download a backup** includes both tables. **Guide:** a short Changes step and an Import meeting step.

## Data

| Table | Columns |
|---|---|
| `change_reviews` | id, group_id, title, held_on (date), doc_key (Drive id or hash, nullable), doc_name, created_by, created_at |
| `changes` | id, group_id, review_id (nullable: added on its own), text, status (todo / done), part_id (nullable), photos text[], task_id (nullable: turned into a task), sort, done_at, done_by, created_by, timestamps |
| `change_imports` | id, doc_key, doc_name, imported_by, imported_at, lines (count) |

- Members-only RLS like the rest. `changes` and `change_reviews` are in realtime.
- `done_at` kept by a trigger, as on parts.
- A change with `task_id` reads its status from the task in the app.
- `cal_updates` gets `change_ids uuid[]` for the changes finished in that update.

## Build phases

1. **Lists and typing.** Tables, group Changes tab with reviews, typing live, pasting lines, status pills, delete and reorder, the subsystem page block, the Home card for leads.
2. **Import from text and .docx.** The Import meeting screen, `meeting_changes` in the `claude` function, the check screen with move and delete, Save, re-import with only new lines.
3. **Google Drive.** The picker (`drive.file`), links through the Calendar's Google account with the picker as fallback. This needs the Picker API turned on in the Google Cloud project that Google sign-in uses, plus its API key.
4. **Extras.** Part links and the part page, photos, Turn into a task.
5. **Around Steamhub.** Lead notifications, daily update, mentor Home, SteamLab recap, Ctrl K, backup, guide.

Each phase goes live on its own. Check on demo data first (`scripts/guide-shots/mock.mjs`), then on live data on phone and computer, light and dark.

## Settled

- Import meeting is open to everyone, capped at **20 imports per person per 24 hours** (`CAP.meeting_changes = 20` in the `claude` function). It's a safety net against a retry loop or repeated presses, about $2 at most, and normal use never gets near it. The message at the limit: "That's today's limit of meeting imports. It resets tomorrow."

Built 2026-12-02. What is left is under To go live at the top.

## The new Changes panel (built 2026-12-23)

Yoni asked for Changes itself to get better, not for a second place. A separate `/cad` page was built the same day and removed; `/cad` now opens Home.

- **The panel** (`ChangesPanel` in `src/components/Changes.tsx`, on a subsystem's page and on Calendar groups): a progress bar, a line that's always ready to type in, then the reviews. Under the line: which review (or **New review**), who it's for, a picture. While typing it shows the part it found. The lead is told once, a minute after the typing stops.
- **Home** shows your open changes: given to you, or to nobody in a group you lead. CAD people (a button on People) can switch to everyone's. `/?changes=1` opens the whole list.
- **Where a review came from**: CAD go-over, meeting, workshop, test or competition.
- **Marks**: a change remembers its part as it was (`changes.baseline`, a trigger). After an Onshape sync or STEP upload: **Looks done** (the number the change asks for is in the part now), **Not yet** (read again, same part), **Can't tell** (something else moved). A mark never ticks anything.
- **Checking the rest**: **Check in Onshape** copies a prompt for a Claude with the connector and Chrome. Tools: `list_changes`, `add_changes`, `update_change`, `mark_change` in `supabase/functions/mcp`. **Written, not deployed.** They only read Onshape.
- **Into the list from elsewhere**: the button on a prototype's conclusion, and parts the workshop sends back. Releasing a part that has an open change asks first.
- **Database**: `20261224090000_cad_list.sql`, applied 2026-12-23.
- **Not built**: reading meeting summaries from a Drive folder by itself.

## Every season, and the Onshape dock (2026-12-25)

Yoni couldn't find Changes on a subsystem they lead. The page hid it when the robot's season wasn't the current one, and their "Drawings Test Sonnet" is a 2026 robot.

- **Subsystem page:** Changes shows in every season. The Calendar part under it still shows only for this season, since the Calendar's pages open only this season's groups.
- **Links** (`/changes/:id`) and **Import meeting** from an older subsystem use that group's season (`useGroupSeason`).
- **Still this season only:** Changes on Home, on the part page and on mentor Home.
- **Dock:** the To-do list shows the open Changes of the document's subsystem first, then your changes from other subsystems, then your tasks. A tick there is a tick on the page. A change made into a task moves the task too.
- **Go over my checklist** goes over the open Changes too (`open_changes` in `cad_start`), and Claude leaves a mark on each one. It never ticks.

## The plan it was built from

Yoni wants every to-do from a meeting or a CAD go-over in one list on Home for the CAD lead and the CAD people, sorted by where it came from, and checked against Onshape. Changes already does the first half. On 2026-12-23 nobody had used it on live yet (0 changes, 0 reviews).

### What's missing today

- Home shows Your changes only to a group's **lead**. A CAD person who isn't the lead sees nothing.
- A change has no person and no source type, only the review's title.
- Claude's connector has no tools for changes, so a meeting summary can only come in through Import meeting on the site.
- Nothing compares a change with the CAD.

### 1. The list

- **Source** on each review: Meeting, CAD go-over, Workshop, Test, Competition. Filter by it.
- **Who**: optional on a change. Empty means the lead's, as today.
- **CAD list on Home**: what's yours, plus everything open in the subsystems you lead. The CAD lead sees every subsystem. Grouped by subsystem, source under each line.
- **Go-over mode**: New review, then type a line and press Enter, as today, plus paste a screenshot onto the line.

### 2. Meeting summaries

- **On the site**: Import meeting, already built.
- **In your own Claude**: send it the summary, it shows the list by subsystem, you say yes, it saves. New tools: `list_changes`, `add_changes`, `update_change`. It uses the person's own Claude, so it doesn't spend the team's API credit.

### 3. Did it happen in the CAD?

Each open change gets a mark beside it: **Looks done**, **Not yet** or **Can't tell**, with the reason ("3001 is 3 mm in Onshape since Tuesday"). A person still ticks it.

| Check | Catches | Cost |
|---|---|---|
| Onshape sync, by itself every night | Material, thickness in the material name, weight, part added or removed | None on top of the sync |
| New STEP against the last one | Size, hole diameters, hole count, position in the part | None |
| Claude in Chrome, when asked | What needs eyes: "the belt clears the bumper", mates, a sketch dimension | The person's own Claude |

"Check my list" is a prompt for a Claude that has both Chrome and the Steamhub connector: read the open changes, open each document, look, write back a mark, a reason and a screenshot (`mark_change`). It only reads Onshape. It never edits CAD and never ticks a change.

It's weak at judging geometry by looking, so it should read a dimension or say Can't tell. ONSHAPE.md says "nothing that drives the Onshape page"; this changes that rule to "reading is fine, editing isn't", which needs Yoni's yes.

### 4. What else the four can do together (Onshape, Claude, Steamhub, Drive)

1. **Test to CAD**: a prototype's conclusion (compression 40 mm) becomes a change on the real subsystem, and the check compares the CAD with the number that won.
2. **Go-over sheet**: before a mentor comes, one page with what changed in the CAD since last time, what's still open, and the test results behind it.
3. **Release guard**: releasing a part with an open change on it asks first.
4. **Workshop to CAD**: a rejected part becomes a change with the workshop's reason.
5. **Meeting folder in Drive**: a new summary shows up on Home as "12 changes found, check them". Needs one shared folder, which the team doesn't have.

### Order

1 and 2 first (they're useful with no Onshape link), then the two free checks, then Claude in Chrome, then section 4 from the top.

### Questions

1. Who counts as a CAD person: chosen by hand on People, or anyone who released a part in that subsystem?
2. Can Claude in Chrome read Onshape pages for this?
3. Is there one Drive folder for meeting summaries, or can there be?
