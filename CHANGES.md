# Changes plan

Small design changes a group has to make, kept as a checklist. A mentor goes over a subsystem and the lead types the changes live, or the meeting summary doc gets imported and Claude sorts its changes into each group's list. Written 2026-12-02 from Tomer's request in the team chat and three rounds of Q&A with Yoni. **Nothing is built yet.**

## Why this shape

Tomer asked for a place to write the changes from a review (CDR, a mentor pass) and mark them to do, in progress or done, so everyone can see what's still missing. Tom asked whether that's just the Calendar. It isn't, and Tomer said why: these are tiny ("plate 3001 from 5 mm to 3"), and 30 of them as Calendar tasks would bury the Board and the Gantt, where every task has phases, dates and a bar.

So Changes sit **next to** the Calendar: they belong to the same groups and use the same status pills, but they never show on the Board, the month grid or the Gantt. A change that turns out big can be moved into the Calendar as a real task with one tap.

## Decisions

- **Name:** Changes. "Intake · Changes", "+ Change", "Import meeting".
- **Owner:** one list per Calendar group: each Mechanics subsystem, CNC, Workshop, Electronics, Programming, Strategy, and any custom group. Changes have no person on them. The group's lead is responsible for them.
- **Reviews:** changes sit under the review they came from ("CDR with Omer · 2 Dec"), with a count ("8 of 12"). A review folds away once all of its changes are done. A change added on its own, with no review, goes in a plain list at the bottom of the group.
- **Status:** Not started, In progress, Done, the same pills and colours as Calendar tasks. Tapping the pill moves it to the next one. No Delayed or Cancelled, since these are too small for that. A wrong change gets deleted.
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
   ○ Plate 3001 from 5 mm to 3                   Not started
   ◐ Move the bearing block 10 mm up             In progress
   ○ Add a hole for the zip tie                  Not started
   ✓ 4 done

▸ Review with Shai · 28 Nov                      Done

[ + Change ]  [ New review ]
```

- **New review** asks for a title (it starts as "Review · 2 Dec") and puts the cursor in the first line.
- **Enter** saves the line and opens the next one, so typing live never needs a tap. Empty Enter closes it.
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
| `changes` | id, group_id, review_id (nullable: added on its own), text, status (todo / doing / done), part_id (nullable), photos text[], task_id (nullable: turned into a task), sort, done_at, done_by, created_by, timestamps |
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

Nothing is open. Ready to build from phase 1.
