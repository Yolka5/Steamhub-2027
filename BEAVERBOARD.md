# BeaverBoard in Steamhub: the plan

**Approved by Yoni and live for the whole team since 2026-12-30.** Read this file and the latest log entry at the bottom before working on BeaverBoard, and update both in the same turn as the work.

## What we are building

BeaverBoard is a new Steamhub section for projects, brainstorming, research, to-dos and data. It does what Milanote does, better, on PC and phone. It is English only, and text you type can also be Hebrew, as everywhere in Steamhub.

## What moving into Steamhub changes

| | Standalone plan | In Steamhub |
| --- | --- | --- |
| Sign-in and people | New system | Uses Steamhub's Google sign-in and members |
| Website | New Cloudflare site | Same Vercel site, at `/beaverboard` |
| Notifications, comments | Build | Extend what exists |
| Connection drops | Build | Extend the offline queue that exists |
| Claude | New connector | Add board tools to the connector that is already live |
| Links | None | A card can point at a part, prototype, subsystem, task or calendar item and show its live state |
| Money | $0 | $0 extra. Steamhub's own move to Supabase Pro before kickoff (9 Jan 2027) is already on its to-do list |

## Decided by you (2026-12-30)

- **Light and dark.** BeaverBoard follows Steamhub's light and dark switch.
- **New projects are open to the whole team, and everyone can edit.** The owner can turn a project private and choose the people: editor, commenter or viewer.
- **Any member can create a project.**
- **No hand tool.** Move the board by holding the middle mouse button, scrolling, holding Space and dragging, or with one finger on an empty spot.
- **No rush for kickoff.** Follow the phases and do it well.
- **iPhone and Android matter equally.**

## Decisions I made, which you can change

1. **The sidebar folds to icons on a board**, so the board gets the room. On phones the board fills the screen and has a back button.
2. **Boards have their own to-dos.** A to-do can be turned into a Calendar task when it needs an owner, dates or a place in the team's plan. After that there is one task, shown in both places, never two copies. **Since 2026-12-30** a line can also be a change on a group's Changes list: CAD fixes live in Changes, planned work in the Calendar, and the line on the board is the same item.
3. **Admins don't see private projects** inside the app unless they're invited. Whoever runs the database can always technically reach the data.
4. **Phosphor's bold icons on boards,** Steamhub's own icons in the sidebar, as in the preview.

## How it looks and moves

- **Colors:** Steamhub's own light and dark tokens. Dark has a black ground and `#161616` cards, light has an off-white ground and white cards. Pen colors shift between the two so drawings stay readable. Orange appears once per view, on the main action. Tiles use Steamhub's material tones: aluminium blue, polycarbonate teal, wood.
- **Windows, forms and buttons are Steamhub's own components** (Yoni, 2026-12-30): `Sheet`, `Select`, `Indicator`, `.field`, `.picks--seg`, `.q-btn`, `.avatar`. Only what's on the board itself (cards, dock, cursors, arrows) has its own look. Never redraw a control Steamhub already has.
- **Type:** Newsreader for titles, Instrument Sans for everything else. Night Machine only on the section's front page.
- **Icons:** bold outlines, filled when selected. Cursors are thick, rounded arrows with an outline.
- **Motion:** the dock, liquid menus and selection stay as they are in the preview.
- **Docs:** a calm centered page, a bar that rises over selected text, an outline, comments in the margin, and Editing, Suggesting and Viewing modes.
- **Phone:** screens grow out of what you pressed, dragging back follows your finger, and details rise as sheets.
- **Reduced motion:** everything works, without the movement.

## Live cursors

- Everyone on a board has a color, a named cursor and a face at the top. Press a face to go to them.
- When someone moves a card you see it in their hand, outlined in their color. A card held by someone else can't be grabbed.
- Press `/` to say something at your cursor. It isn't saved. Comments are for what should stay.
- Names shrink away after 3.5 seconds without movement. On phones a teammate's touch shows as a soft circle.
- **How:** positions go through Supabase Realtime about 10 times a second and each screen smooths them. Only people on the same board get them. Private channels enforce the project's access rules.
- **The limit to respect:** Supabase Free allows 100 messages a second and 2 million a month for the whole site, shared with Steamhub's live updates. One message to a board of 4 people counts as 4. Four people all moving at 10 a second would be 160 a second counted that way, over the limit. Phase 0 measures how the limit really behaves. So we send only while someone else is watching, slow down as more people join, and stop when a cursor is still. Pro raises this to 2,500 a second and 5 million a month.

## What it does

### Everything Milanote has

| Area | Included |
| --- | --- |
| Cards | Note, link with preview, to-do list, column, table, comment, image, file, heading, color, sketch, document, audio, map, video |
| Boards | Boards inside boards, breadcrumbs, icons and colors, card counts |
| Canvas | Drag, resize, multi-select, align, columns, arrows with labels, drawing, zoom, middle-mouse pan |
| Editing | Undo and redo of your own changes, copy, paste, duplicate, shortcuts, pasting images and links onto the board |
| Collecting | Unsorted tray, templates, trash with restore |
| Sharing | Access per project, comments with replies and mentions, notifications |
| Export | PDF, PNG, Word, Markdown, ZIP of files |

Read-only links for people outside the team are left out: everything in Steamhub is members only.

**Checked against Milanote's help center on 2026-12-30.** Some items were confirmed only by an article's title. These were missing from the table above and are now included:

| Phase | Added |
| --- | --- |
| 1 | Locking a card, columns that collapse, moving a card onto a board to put it inside, a shortcut to a board in a second place, arrow keys to nudge, Alt and drag to copy, Ctrl U to the board above |
| 2 | Color swatches, labels, notes synced in several places, captions, reactions, card colors, table formulas, image backgrounds removed (needs a service, decide later) |
| 2 | To-dos: due dates, owners, reminders, indents, clearing finished ones (see "To-dos and tasks") |
| 3 | Markdown while typing (`#`, `1.`, `[ ]`, `>`), highlight, code, quotes, Ctrl K for links |
| 6 | Presentation mode, a `/` list of shortcuts |
| Later | Web clipper for browsers. On phones the share menu can send things to BeaverBoard where the phone supports it |

### Better than Milanote

- **Project overview:** status, progress, deadlines and latest changes of each project.
- ~~All to-dos together~~: built, then taken out on 2026-12-30. Changes and the Calendar already do this.
- **Version history:** who changed what, and restore a board or doc.
- **Phone list view:** each board as a clean list, with the canvas one tap away.
- **Steamhub cards:** live parts, prototypes and tasks on the board.
- **Search:** boards, cards, docs and files in Steamhub's Ctrl K.

## Connected to Steamhub (proposal, 2026-12-30)

One rule: **nothing is copied.** A card holds a link to the real thing and shows it as it is now. Change it in either place and it changes in both. Someone who can't see it in Steamhub sees only that a card is there.

### To-dos and tasks

Steamhub already has tasks with a group, owners, dates and "waits for", used by the CAD people and every other group. BeaverBoard doesn't get a second kind.

- **A to-do line stays light.** Most lines on a board are thoughts and don't belong in the team's plan.
- **Any line can become a task.** Press it, pick owners, a date and a group. The line then is the task: ticking it on the board finishes it in the Calendar, and the other way round. It shows the owner's face and the date.
- **A project can belong to a subsystem or group,** so new tasks land in the right group without asking.
- **A Tasks card** shows a live list on the board: one group's tasks, one person's, or this project's. Adding a line there adds a task.
- Deleting the line or the board never deletes the task.
- A task made from a private project is visible to the team, like every task. The board says so before making it.

### Steamhub cards

Add, then From Steamhub, then search. Pasting a Steamhub link does the same.

| Card | Shows |
| --- | --- |
| Part | 3D picture that turns when pressed, number, material, status, who's making it |
| Subsystem | Parts done out of all, phase, lead, open tasks |
| Prototype | Latest result, tries, conclusion |
| Tasks, Changes | Live lists you can tick |
| Stock or catalog item | Picture, how many are left, price |
| Calendar event, Handbook article, calculator | A small card that opens it |

And the other way: a part, prototype or subsystem page lists the boards that mention it, and Ctrl K finds boards.

### Claude (Steamhub's connector)

Six tools, working as the person who asks, so private projects stay private and undo works on what Claude did:

- `list_boards`, `read_board`: a board as plain text, with each card's place and size, its arrows, and which cards lie on top of each other.
- `add_to_board`: every kind of card. A picture comes from a web address, from a drawing Claude makes (svg) or from a file it sent up, and is kept on the board like any other. Claude says which cards go in which row; Steamhub works out the sizes, so edges line up and nothing lands on anything. Something that can't be had is left out and said.
- `change_board`: edit, resize, move, tick and remove, or lay the board out again. A card that grows pushes what's under it down.
- `see_board`: a picture of the board, so Claude can look at what it made and fix it.
- `board_upload`: an address to send a file from a disk to.

**Limits:** Claude can't pass on a picture someone pasted into a chat; it needs a web address, or a shell that reaches Supabase for `board_upload`. Web pictures are kept as they are, 6 MB at most. WebP and big pictures are grey in `see_board`, people do see them.

The `bb_` tables it needs exist since 2026-12-30.

### Order

1. The `bb_` tables, so boards are shared and private projects are private.
2. Steamhub cards, parts first.
3. To-dos as tasks, and the Tasks card.
4. The Claude tools.

## Files

Images, PDFs, videos and Office files. 3D comes later. Supabase Free holds 1 GB for all of Steamhub and about 157 MB was used when its docs were last updated. Large files should go to the workshop PC's file service (up to 95 MB each), which waits for the Cloudflare tunnel on Steamhub's to-do list. Until then uploads are limited to 50 MB each and the section shows how much room is left.

## How it is built

- **App:** a section in Steamhub's React and TypeScript code. The heavy parts load only when a board opens, so Steamhub doesn't start slower.
- **Canvas:** our own, growing from the preview. If it misses the speed target in phase 0, React Flow (MIT).
- **Docs editor:** Tiptap's open-source core (MIT).
- **Editing together:** cards save as separate rows, so two people changing different cards never collide. Two people typing in the same text use Yjs.
- **Database:** new tables only, all starting with `bb_`. No existing table is changed. Access rules live in the database.
- **Ready for Claude:** each board also has a plain Markdown version and a change log.

## Milanote import, as exact as possible

1. You export one real board as Markdown, Word, PDF and PNG, plus the ZIP of its files.
2. Text and files come from Markdown, Word and the ZIP.
3. Positions and arrows may be recoverable from the PDF. **This is an idea to test, not a promise.**
4. If not, the importer shows Milanote's picture faintly behind the board so you can drag cards into place.

## Phases

Each phase ends with something you open on your PC and phone, and I stop for your feedback. Until you say so, the section is visible only to you.

| Phase | What you get | Done when |
| --- | --- | --- |
| **0. Prove the risky parts** | The section on a private preview, two people on one board with live cursors, the dock on a real iPhone and Android phone, the import test | A dropped connection loses nothing, 300 cards move smoothly, realtime stays under its limit, and we know what the import recovers |
| **1. The board, shared and connected** | Notes, to-dos, nested boards, arrows, columns, drawing, undo, cursors, access per project | You can run a small real project on it, and someone not invited can't open it |
| **2. Every card** | All other cards, Steamhub cards, uploads, tray, templates, trash, search | The Milanote checklist is done, except export |
| **3. Docs** | The full document editor | It feels better than Milanote's documents |
| **4. Import** | The Milanote importer | Your boards are in, with a list of anything not recovered |
| **5. Team** | Comments, mentions, notifications, turning to-dos into Calendar tasks | You and a teammate can run a shared project |
| **6. Better than Milanote** | Overview, all to-dos, version history, exports | You can restore yesterday's board |
| **7. Polish** | Phone motion tuned on your device, accessibility, speed | Every target below is met |
| **Later** | 3D files dropped on a board | Planned separately |

## Keeping Steamhub safe

- Work happens on its own branch, `beaverboard`. Steamhub deploys live from `main`, so nothing goes to `main` without your yes.
- Every database change is shown to you first and applied only after your yes.
- Tests use made-up data, never the team's.
- **Kickoff is 9 January 2027.** Nothing from BeaverBoard goes to `main` that week.

## Quality targets

- 60 frames a second with 300 cards on your phone and PC.
- A board opened recently appears in under one second.
- Closing the tab in the middle of an edit loses nothing.
- Tested in Chrome and Safari sizes, with keyboard only, and with reduced motion.

## Risks

| Risk | What we do |
| --- | --- |
| Cursors use up the realtime limit that Steamhub's live pages share | Measure in phase 0, slow down automatically, turn cursors off before live pages suffer |
| The free plan has no daily backups | Move to Pro before real projects live here |
| The liquid effect is slow or different in Safari | Test in phase 0, simpler version there if needed |
| Milanote exports have no positions | The picture-behind-the-board fallback |

## Where it stands (2026-12-30, late night)

Everything on the list is built and tested on this computer. **Nothing new is live:** the branch isn't committed or pushed, the second migration isn't applied and no server function is deployed. The section doesn't show on the team's site.

| Works | How |
| --- | --- |
| Sharing | Changes reach others while they type. With no signal the board keeps working and catches up later, also if it was closed meanwhile |
| Privacy | A project is open to the team or private with chosen editors, commenters and viewers. The database enforces it, admins included. Only the owner changes it |
| Cards | Note, to-do, heading, board, column, link, picture, file, video, audio, map, table with sums, sketch, color, document, a part, subsystem, prototype, task or a group's Changes from Steamhub, and Google files |
| Every card | Wider, taller or both, and the text follows. Double-click a handle for the natural size. Color, lock, align, spread, fold a column, move into another board, Alt-drag to copy, reactions |
| Copy, cut, paste | Ctrl C, X and V for cards of every kind, also from one board or tab to another, and in the menus for phones. What's cut stays the same thing, what's copied is new: a to-do isn't the same task, a board is its own board |
| To-dos | Any line can become a change on a group's Changes list, or a Calendar task with people and a day. It's the same item in both places, so ticking or rewording it works both ways |
| Changes card | A group's open changes on a board: tick them, add new ones. Read from Steamhub, nothing is copied |
| Comments | On a card or a spot, with replies, @mentions, notifications and Done |
| Looking back | History with every version and deleted card, overview of a project, boards and cards in Ctrl K |
| Starting | Seven ways to start, the team's own templates, import of Markdown, Word, text, pictures and zip |
| Giving | Presenting, saving as a picture, printing or saving as PDF |
| People | Google pictures everywhere in BeaverBoard, letters when there is none. The rest of Steamhub keeps letters |
| Deleting for good | From Removed. It takes the boards inside and their files along and can't be undone |

**Still needs something before it works live:** choosing from Drive, a Sheet's cells, a Google Doc to a document and back, and a file's picture need the Google Drive items in TODO.md, with the Sheets API on. Pasted Google links work without any of it.

**Limits**
- Files go up to 25 MB each, videos are kept to 90 seconds (Steamhub's own limit).
- Two people typing in the same paragraph or note at once: the last one wins. Different paragraphs are safe.
- With the whole team on one board and seven people moving, each cursor updates about every 4 seconds, to stay under the free plan's 100 messages a second. Cards and text aren't slowed down. Supabase Pro allows far more; `BUDGET` in `model.ts` is the number to raise then.
- A Sheet's cells are read again every minute, only while someone who opened it through Google has the board open.
- Copying a Google Doc into a document leaves out its pictures.
- The import is tested on files made here, not on a real Milanote export. It makes columns from headings; Milanote's own places aren't in its export.

### How it works

- `model.ts`: a board is a set of things with fields. Each field remembers when it was set, and the newest wins. Deleting is a field too. Undo takes back only your own changes.
- `store.ts`: the board in memory, undo, people, columns. `keep.ts`: saving on the device, apart for each person. `wire.ts`: other windows. `cloud.ts`: the database and live channels, sending what closed boards still have.
- `Board.tsx`: hands, wheel, keys, paste and drop. `Things.tsx`: cards, arrows, drawings. `cards.tsx`: the inside of the other cards. `doc.tsx`, `table.tsx` with `sheet.ts` (sums), `hub.tsx` (Steamhub cards), `talk.tsx` (comments), `files.ts` (uploads), `links.ts`, `add.ts`.
- `Dock.tsx` and `liquid.ts`: the dock. `Crew.tsx`: cursors. `Beaver.tsx`: the projects page. `boards.tsx`: every board's name, place and who may do what. `ProjectOptions.tsx`, `IconPicker.tsx`, `Mini.tsx`.
- Database: migration `20261230144224_beaverboard`, **applied 2026-12-30** with Yoni's yes. Tables `bb_boards`, `bb_things`, `bb_log`, and the private file storage `boards`. Everything is written through `bb_shelf` and `bb_apply`. No existing table changed.
- Second migration `20261230201955_beaverboard_2`: `bb_delete` (a deleted board can't come back, also from a device that was offline) and `bb_find`. **Applied 2026-12-30** with Yoni's yes.
- Added later: `tasks.tsx` (to-do lines that are real tasks or changes: `k:<line>` is a task's id or `change:<id>`), `changes.tsx` (the Changes card), `who.tsx` (pictures), `arrange.ts` (align, move, copy, delete boards), `react.tsx`, `history.tsx`, `overview.tsx`, `templates.tsx`, `importing.ts`, `export.ts`, `present.tsx`, `google.tsx`, `preview.ts`, `tidy.ts` (once a day, files whose card was deleted over 30 days ago).
- `motion.ts`: how things come and go. `pop.tsx`: menus, under a button (`Pop`) or at the mouse (`MenuAt`).
- `clip.ts`: copy and paste. The cards travel inside the clipboard's HTML and are checked before use, because any page can write there.
- Claude's tools: `supabase/functions/mcp/beaver.ts`. They write through `bb_apply` as the person, and what they're given isn't kept in `mcp_calls`, so private boards stay private from admins. Beside it: `pictures.ts` (what a file really is, what a drawing may hold), `layout.ts` (sizes, rows, overlaps), `boardpic.ts` and `png.ts` (the picture for `see_board`), and `../link/fetch.ts` (reading a web address safely, shared with link previews).
- **Card sizes live twice:** in `beaver.css` and in `layout.ts`. Change one, change the other, then run job `claude`, which measures them against each other.
- `rich.tsx`: a note shows `# `, `- `, `1. ` and `**bold**` as a title, lists and bold. `layout.ts` has the same rules.
- Link previews: `supabase/functions/link`. Members only, public pages only, addresses inside a network refused, with size and time limits.
- A to-do's `k:` fields are task ids, a table's `k:` fields are its columns.

### Tests

```
npm run dev -- --port 5188 --strictPort
BASE=http://localhost:5188 node scripts/beaver/board.mjs [job]      # needs playwright and pglite on NODE_PATH
node --experimental-strip-types scripts/beaver/model.test.mjs       # merging, message budget, table sums
node --experimental-strip-types scripts/beaver/db.test.mjs          # who may do what, on the real migrations
node --experimental-strip-types scripts/beaver/mcp.test.mjs         # Claude's tools
node --experimental-strip-types scripts/beaver/looks.test.mjs       # pictures, rows, and see_board (needs @resvg/resvg-wasm too)
node --experimental-strip-types scripts/beaver/link.test.mjs        # link previews
```

`cloud.mjs` runs the real migration in memory with a copy of the live channel, so two people can be tested without touching anything real. Run up to three jobs side by side; the job names are at the top of `board.mjs`. Google is a stand-in there. Not tested: real phones, Safari, two real accounts at once, real Google files, the functions once deployed.

## What's left

1. Real phones and Safari.
2. A real Milanote export, to check and tune the import.
3. Two people typing in the same paragraph.

## Google Docs, Sheets and Drive: the plan (approved and built 2026-12-30)

**What you do:** Add, then Google file, and choose from your Drive. Or paste a link to a Doc, Sheet, Slides, Form, folder or any Drive file.

**What you get:** a card with the real icon and name, and a small picture of the first page. Pressing it opens the file large over the board. Those with edit access in Google type right there; a button opens it in Google.

**Who sees it:** Google decides, as always. Steamhub never changes sharing. Someone without access sees the name and a button to ask Google for it. When the card is added, it reminds you if the board has people who may not have access.

| Step | What | Needs |
| --- | --- | --- |
| 1 | Pasted Google links become proper cards that open large on the board | Nothing new |
| 2 | Choosing from your Drive, with the file's name and picture filled in | Steamhub's import already has Google's picker and its narrowest permission (`drive.file`, only files you pick). The open Google items in TODO.md have to be finished |
| 3 | A chosen range of a Sheet as a live table on the board | The same permission. It refreshes when someone who can open the Sheet looks at the board |
| 4 | Turn a Google Doc into a BeaverBoard document, and back | The same permission |

**My pick:** steps 1 and 2 together, then 3. Step 4 only if you miss it.

**Limits to know:** the large view needs you signed in to Google in the same browser, and Safari and some privacy settings block it, so there the button to Google stays. The picture is saved with the board, so everyone who can open the board sees it, even without access to the file. If that's a problem, the picture can stay off.

**Decided while building:** a file's picture and a Sheet's cells are off until someone turns them on for that card, because everyone on the board then sees them. All four steps are built.

## Waiting for Yoni

1. The Google Drive items in TODO.md.
2. One exported Milanote board, and trying it on an iPhone and an Android phone.
3. Two private "Start here" projects: one has 13 cards and a board inside, the other 37 cards. Keep one, or both.

## Log

### 2027-01-02, better boards from Claude

- Yoni: "claude cant attach real images, and what it makes doesnt look very good". Claude could only add links, guessed card sizes, and never saw the result.
- Built: real pictures, rows with straight edges, `see_board`, `board_upload`, every kind of card, and titles, lists and bold inside notes.
- New cards go under what's on the board now, not to the right of it.
- **Not live:** the notes need a merge to `main`, the tools need the `mcp` function deployed. Both wait for Yoni's yes. No database change, and `link` doesn't need a deploy.

### 2027-01-01, French

- Yoni asked for French and for it to go live. All 5,200 texts are written, with "tu". Nobody who speaks French has read them yet. BeaverBoard itself stays in English.
- The heading font had no accents, so the French capitals were made from the open font the other languages already borrow (see TRANSLATIONS.md).
- Checked in French on phone and desk, all 63 pages each: nothing runs off the screen. The language menu fits five languages on the smallest phone.
- Fixed on the way: "2 parts" on the CNC dashboard was in English in every language.
- **Next:** someone who speaks French reads it. Kickoff is 9 January, and nothing goes to `main` that week.

### 2027-01-01, Steamhub: colours, countdown, calls to the pit

Asked for by Yoni, for Steamhub rather than BeaverBoard, and built here because this branch was open.

- **Calendar colours** (CALENDAR.md, "Colours"): the whole team's events are orange, and an event or task can have its own colour.
- **Countdown on Home**: no seconds. After kickoff it counts down to our next event from The Blue Alliance, says "Day 2 of 3" during it, and moves on the day after. The season card stays under it.
- **Calls to the pit** only work from the day before a competition until the day after it (PIT.md, "Call to pit").
- Both read a new table, `team_events`, which the `pit-data` function fills from The Blue Alliance.
- Checks: `node scripts/check/season.mjs desk|phone` and `colours.mjs desk|ddark|phone|dark`. In `days`, the same three old failures as before (a video path with a space, the meeting summary).
- **Next:** French, the whole site.

### 2026-12-30, live

- Yoni approved the plan and said yes to all of it. BeaverBoard is on the team's site for everyone, in the menu and in Ctrl K. To hide it again: `BEAVER_ON = false` in `App.tsx`, and push.
- Live too: the second migration (`20261230201955`), `link`, and `mcp` with the board tools (the live build plus `beaver.ts` and `index.ts`, without the newer `classify.js`).
- Checks before it: all browser jobs, model, database, connector and link tests, and Steamhub's own checks on the production build, with demo data.
- The people drawn on the workshop map on this computer only are gone. `main` has its own version, from a link (`?crew=`).
- Not tried yet: real phones, Safari, two real accounts at once, a real Milanote export. Choosing from Google Drive needs the keys in TODO.md; pasted Google links work without them.
- **Next:** "Waiting for Yoni", and what the team finds.

### 2026-12-30, Changes

- Yoni pointed out that Steamhub already has a to-do list for CAD, Changes, and decided: everything in its own spot, but connected so they are the same thing.
- A to-do line can now be a change. The button on a line asks where it goes: Changes or Calendar. A change that was made into a Calendar task is followed too, so one tick finishes all three.
- New card: a group's Changes, under Add, From Steamhub.
- The All to-dos page, its button and its Ctrl K entry are gone.
- Claude's board tools say `steamhub_change` for such a line and point to `mark_change`. `bb_find` (not applied yet) finds it by the change's id.
- Fixed on the way: with one more row the Add menu was taller than its drawn background.
- Tested with demo data only, new check job `changes`. Nothing went live.
- **Next:** Yoni tries it. The list in "Waiting for Yoni" is the same as before.

### 2026-12-30, after Yoni tried it

- The chosen card's outline and its handles are faint, and a handle lights up under the pointer. The dots show in dark mode as they do in light. In dark mode the outline and handles are the full orange, thinner: see-through orange turns brown on black, so never fade orange there.
- Copy, cut and paste for everything (job `clip`, also that Ctrl D keeps a table's cells).
- Pasted cards landed exactly on top of the originals: a loose `else` in `clip.ts`, missed because the check only counted cards. Now they land centered on the mouse, and the check measures it.
- The comment box grows out of the click and goes back into it, and stays still when the first comment is sent (job `grow`).
- Yoni asked for more problems of this kind and approved all 12. Fixed (job `feel`): cards grow in and shrink away, the chosen cards' buttons slide, menus close with a movement, columns fold smoothly and colors fade. In dark, columns are lighter than the board with lighter cards on them, and the chosen tool is a white tile. A menu under the right mouse button, the board comes along when something is held at its edge, "Card deleted" with Undo, Ctrl U to the board above, Ctrl D finds a free spot beside the card.
- **For new parts:** use `come` and `go` from `motion.ts`, so nothing pops in or vanishes. Checks must not count `.bb-ghost`, which is something on its way out.
- Yoni asked for the board tools in Steamhub's connector. **Prepared, not deployed:** the Supabase tool wants Yoni's yes to the live change itself. The live connector was at commit `9dc7eb5`; this branch also has a newer `src/lib/step/classify.js` (`195e8db`, only polycarbonate goes to Bend) that isn't in it. Deploy live plus `beaver.ts` and `index.ts` only, unless Yoni wants that too.
- **Next:** that yes, and the Google Drive steps in TODO.md, which are Yoni's.

### 2026-12-30, late night

- Yoni approved the Google plan and all eight to-dos, and asked for resizing both ways, deleting boards for good, Google pictures and an orange V. All built, to be tried by Yoni before anything goes live.
- Found and fixed on the way: a copied table lost its columns, Escape didn't close a card after its window closed, a hostile page could keep the link reader busy for half a minute, "+31" people was cut off, cursors nearly stopped with the whole team on a board, the first saved pictures had the wrong letters.
- Checks: all browser jobs, database, model, Claude and link tests pass. 60 frames a second with 36 people on a board of 200 cards on this computer.
- **Next:** see "Waiting for Yoni".

### 2026-12-30, night

- Yoni said yes to the tables. Added them, connected sharing, privacy and cursors.
- Built columns, links, pictures, files, videos, audio, maps, tables, sketches, colors, documents, Steamhub cards and comments.
- Old boards from the browser moved to the database as private projects. **The first real move ran twice, so Yoni has "Start here" twice.** Fixed for everyone else. Yoni picks which one to remove; the one with "1 board inside" is the complete one.
- Also found on the real database and fixed: cards went up only once a board was opened, and a board opened for the first time showed empty space.
- **Next:** see "What's left" and "Waiting for Yoni".

### 2026-12-30, evening

- The project options and the icon picker didn't look like Steamhub, so both were rebuilt from its own components.
- After Yoni tried it: the border around text is gone. Boards inside boards. An icon picker with 1,434 icons (Phosphor, filled, brand logos left out) that suggests from the board's name.
- Arrows have three circles, on both ends and in the middle. Ends catch a card from 16 pixels away.
- Projects are the section's front page, each with a small live picture of its board, options and who can open it. **The access choices are saved but do nothing yet:** they need the tables.
- Fixed: double-clicking a card also made a new note under it.
- Read Milanote's help pages and added what the plan missed. Wrote "Connected to Steamhub".
- **Next:** Yoni's yes to the tables and to pushing, then the order in "Connected to Steamhub".

### 2026-12-30

- Plan approved. Cursors made smaller, a 10-second video of the preview recorded.
- Built the phase 0 board: notes, to-dos, headings, arrows, drawing, eraser, undo, zoom, live cursors between windows, `/` to talk, light and dark, phones.
- Fixed on the way: closing the tab right after a letter lost that letter, because the browser's database is a few milliseconds behind. Changes now also wait in localStorage until it's done.
- Drafted and tested the access rules on a throwaway database.
- **Next:** private preview, tables, phones, import test.
