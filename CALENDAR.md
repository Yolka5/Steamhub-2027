# Calendar plan

Monday.com, rebuilt as Steamhub's Calendar section. Written 2026-11-12 from a Q&A with Yoni, and built in full the same day (all phases below). **Not live yet: see [To go live](#to-go-live).**

## Why this shape

The team uses Monday for time management and subsystem updates (last year also for manufacturing, which Steamhub's Manufacturing section already replaced). What the team actually uses in it:

- Tasks for each team, with subtasks
- A status on each task (Not started, In progress, Done) and a priority
- Gantt and calendar views
- Comments that work as a daily summary

Monday knows nothing about the robot. Steamhub knows the people, the subsystems and their leads, the prototypes, the parts and the robot versions. So the Calendar isn't a copy of Monday: it's the same few things, with Steamhub doing the updating wherever it can.

The rules are the same as everywhere in Steamhub:

- **Simple first.** If a lead needs more than one screen and one tap to do their daily job, it's wrong.
- **The work does the updating.** Prototype, CAD and manufacturing progress come from real data, never typed percentages.
- **Fixed fields.** No custom columns, statuses, automations or board settings. That's how Yoni's previous attempt died. The only modular thing is phases.
- **Same screens for everyone.** Filters live in the URL. Everyone signed in can do everything.

## Decisions

- **Groups.** Every task belongs to a group. The three teams are Mechanics, Electronics and Programming. Only Mechanics has groups under it: CNC (lead Ariel Arbib), Workshop (lead Itamar Toledano), and one group per subsystem (Intake, Shooter, Chassis...).
  - Subsystem groups are made by V1 setup (the Season card sheet), with the same number, name and lead. Renaming a subsystem renames its group. Nobody sets groups up by hand.
  - Groups are per season. A subsystem group spans V1 and V2 (subsystem numbers stay the same across robots).
  - Leads are picked from Steamhub accounts.
- **Phases** are the modular part. A group has zero or more phases, in order, each with a start and end date on the calendar.
  - Anyone can add, rename, reorder or delete phases and set their dates. A group with no phases is just a task list (CNC and Workshop will probably stay that way).
  - **Presets:** a V1 subsystem starts with Prototypes → CAD (V1) → Manufacturing (V1). Starting V2 adds CAD (V2) → Manufacturing (V2) to every subsystem group, with no Prototypes phase. Presets are a starting point and can be changed after.
  - **CAD and Manufacturing belong to a robot**, so V1 CAD and V2 CAD are separate phases.
  - Phases follow each other by default (the next one waits for the previous one). They can be dragged to overlap when that really happens.
  - **Linked phases** (Prototypes, CAD, Manufacturing) read their progress from Steamhub, and Steamhub **suggests** when one is done. A person always approves; it never switches on its own. Phases anyone invents get their progress from their tasks.
  - The **current phase** of a group is the first phase not marked done.
- **Tasks:** name, owners, start and due date, status, priority. Optional: phase, subtasks, waits for, a link (prototype, subsystem, part). Anyone can create and edit tasks.
  - **Status:** Not started → In progress → Done. No Stuck, no Cancelled.
  - **Priority:** Low, Normal (default), High. Only High is shown on rows, in the warning colour, like urgent parts.
  - **Subtasks:** one level deep only, shown as a count on the row ("2/4").
  - **Waits for** (dependencies): a task can wait for other tasks. When a task's dates move later, everything waiting for it that would now start too early moves later just enough to start the day after, down the whole chain, with one Undo. Tasks with room to spare stay put. Loops are refused by the database. When a task is done, the owners of tasks waiting only for it get "X can start".
  - No comment threads on tasks. Updates live on groups and phases (below).
- **Daily updates.** At the end of the day, each lead writes one plain-text update for their group. Leads are the three team leads, the CNC and Workshop leads and every subsystem lead.
  - One update per group per day. Sending again the same day edits it.
  - The update is filed under the group's current phase automatically, so every phase builds up its own history ("all Intake updates during prototyping"). Groups with no phases keep theirs under the group.
  - **Summary page:** one screen per day with every group's update, grouped by team, and "not sent yet" next to leads who haven't sent theirs. Everyone can see it.
- **Events:** anything that isn't a task, like meetings, competitions, deadlines and kickoff. They have a date (or a time range), an optional group, and can repeat weekly.
  - **Meetings are a repeating event** (for example Sun, Tue, Thu 16:00-21:00), set once in the calendar and changed whenever the schedule changes. No hardcoded meeting days.
  - **Any event can have reminders** ("1 day before", "1 hour before").
  - **Daily update reminder:** when a meeting event ends, every lead who hasn't sent today's update gets a reminder. No meeting that day means no reminder.
- **Notifications** use the existing bell, and reach the phone through push (phase 0). Sent for: assigned to a task, due tomorrow, overdue, a task you wait for is done, a phase suggested as done (to the group lead), event reminders, daily update reminder.
- **Navigation.** Calendar gets its own item on the rail on computers. On phones it stays off the tab bar: it's on the Home card and in Tools. If it turns out to be used daily, it replaces something on the tab bar later.
- **Time zone:** Asia/Jerusalem for every date, reminder and "today".

## To go live

Everything is built and tested (see Built below). Three steps, in this order:

1. **Apply `supabase/migrations/20261112180000_calendar.sql`** to the steamhub-2027 project. It only adds: the Calendar tables, a `pushed_at` column on notifications, the triggers that make groups and phases from V1 setup, the reminder job (pg_cron, every 5 minutes) and the push trigger (pg_net). It also switches on the `pg_cron` and `pg_net` extensions. Applying it from a Claude session asks for a confirmation in Supabase; on 2026-11-12 nobody was there to give it.
2. **Deploy the edge function `supabase/functions/send-push` with JWT verification off** (`supabase functions deploy send-push --no-verify-jwt`). The trigger that calls it has no user token; the function only ever sends a notification once, to its own person.
3. **Merge the branch** so Vercel deploys the app.

No keys to set up: the first phone that turns notifications on makes the VAPID key pair, and it's kept in Supabase Vault (`vapid_public`, `vapid_private`).

After that, check once: open Notifications on an Android phone, Turn on, Send a test. Then the same on an iPhone from the home screen.

## Built (2026-11-12)

- Database tested on a local Postgres 16 with Supabase's parts stubbed: V1 setup makes the groups (Mechanics, Electronics, Programming, CNC led by Arbib, Workshop led by Itamar Toledano, one per subsystem) and the Prototypes → CAD → Manufacturing phases; V2 adds CAD (V2) → Manufacturing (V2); test robots make nothing; renaming a subsystem or changing its lead follows; a waiting loop is refused; reminders go out once each (event reminders, the daily update reminder after a meeting, due tomorrow from 16:00, overdue from 08:00).
- App tested in Chromium with demo data (`scripts/guide-shots/mock.mjs`, never the team's data), phone and computer, light and dark: typing a task with day, priority and owner; tapping status; moving a task's due day pushes the task waiting for it, and Undo puts both back; Done tells the waiting task's owners they can start; a weekly meeting with a reminder; sending today's update; dragging, stretching and linking Gantt bars; finishing a phase from Steamhub's suggestion; Ctrl K finds tasks. No page errors, no sideways scrolling.
- `send-push` checked with the same web-push version against a dead endpoint: encrypts, sends, and a 410 removes the subscription.
- Toasts show inside an open sheet, so Undo works there too (this applied to every sheet in Steamhub).

### Phone pass (2026-11-12)

- Calendar is on the phone tab bar (Home, Stock, Add, Make, Calendar). Tools, with the Handbook and Prototypes inside, is a tile on Home on phones, and search finds every tool.
- The view switch (Board, Calendar, Plan, Updates) is one full-width bar that stays under the top bar while scrolling. Today's update is a slim row, not a big button.
- Tried one floating + Task button on phones instead of one per group; Yoni preferred the button in each group (no group to pick, nothing covered), so it's back.
- Plan replaces the Gantt on phones: what's coming up, then each group's phases as steps (done, now, next) with dates and progress, and its dated tasks in order. Dragging stays on computers.
- Group page on phones: Tasks, Phases and Updates as tabs. Phase cards everywhere show their dates as text and open dates, order and delete only after Edit.
- Every control is at least 44 px on touch screens. Opening the New task sheet puts the cursor in the text field, so the phone keyboard opens at once.

### Files

`src/lib/cal.ts` (model, days, the one-line task reader, waits push, saves), `src/lib/useCal.ts` (shared live store), `src/lib/calLinked.ts` (phase progress and suggestions), `src/lib/push.ts`, `src/pages/cal/` (Calendar, Board, MonthView, Gantt, GroupPage, UpdatePage, Summary), `src/components/` (cal, TaskSheet, EventSheet, PushCard, YourTasks, SubsystemCalendar), `src/styles/cal.css`, `sw/sw.js` (push and tap), `supabase/functions/send-push`.

## Screens

### Calendar page `/calendar`

One page, three views as picks at the top: **Board**, **Calendar**, **Gantt**. The view and filters live in the URL. Filters: Mine / All, and the team (Mechanics, Electronics, Programming). Leads see **Send today's update** at the top until they've sent it.

### Board (default)

```
▾ Intake · lead Noa                 Prototypes ███▌ 2 tests    3 open
  ● Roller test v2          Thu 14    HIGH   In progress
  ○ Side plates CAD         Mon 18           Not started
     waits for Roller test v2
▾ Shooter · lead Itay  ...
                                                   [ + Task ]
```

- Groups fold. The group header shows the current phase and its progress.
- One row per task: name, due date, priority (only when High), status. **Tap the status** to move it to the next one; tap the row to open the task.
- Overdue dates are red. Nothing else gets colour.
- **+ Task** is one field that reads the text: `Roller test v2 thu high` picks up the day and priority, the same way Stock reads `20x40x1 700`. Chips under it for tapping. The group is the one being looked at, the phase is its current phase.

### Task

A sheet from the bottom on phones, a side panel on computers. One screen, no tabs: name, group and owners, status picks, priority picks, dates, waits for, link, subtasks with a checkbox each.

### Group and phase

Tap a group header to see its phases in order, each with dates, progress and its updates (newest first). A suggested phase shows a banner: "All 30 parts released. Finish CAD (V1)?" with **Finish** and **Not yet**.

### Today's update

```
Today's update · Intake          Wed 13 Nov
[ Rollers slip at 60%, ordered softer wheels. ]
                              [ Send ]
```

One text box. It shows which phase it will be filed under.

### Summary `/calendar/summary`

One day per screen, with a day picker. Teams in order, each group's update under its lead's name, "not sent yet" for the missing ones.

### Calendar view

- **Phones:** an agenda list. Today at the top, then the days ahead: tasks due, phases starting or ending, events.
- **Computers:** a month grid with tasks as bars across their dates, and events. Phases stay on the Gantt (on the grid they buried everything). Tap a day to add an event.

### Gantt

- Rows grouped by team, then group. Each group shows its phase bars with progress inside, and its tasks under them, folded by default.
- Drag a bar to move it, drag its end to change the length. Drag from one bar to another to make it wait. Arrows show who waits for whom.
- A line for today. Milestones (kickoff, V1 start, V2 start, competitions) come from the Season card and events.
- Zoom: week, month, season.
- Computers and the workshop touchscreen edit it. Phones can look and scroll, but not drag.
- Built by hand in Steamhub's look, no Gantt library.

### Around Steamhub

- **Home:** a "Your tasks" card with today's and overdue tasks. Leads also see "Send today's update" there until they've sent it.
- **Subsystem page:** the subsystem's phases and open tasks, short.
- **Ctrl K** finds tasks and groups.
- **People → Download a backup** includes tasks, phases, updates and events.
- **Guide:** a Calendar step, and "Add Steamhub to your home screen" for iPhone push.

## Linked phases

| Phase | Progress shown | Suggested as done when |
|---|---|---|
| Prototypes | prototypes and tests for the subsystem, and the chosen one | a prototype for the subsystem is Chosen |
| CAD (robot) | parts released out of all parts | the subsystem has an upload and every made part is released |
| Manufacturing (robot) | parts done out of made parts, plus bought parts got | the subsystem is ready for assembly (every part done or got) |
| Anything else | tasks done out of tasks | every task is done |

A suggestion notifies the group lead once. **Not yet** hides it until the data changes again.

## Data

| Table | Columns |
|---|---|
| `cal_groups` | id, season, team (mechanics/electronics/programming), kind (team/cnc/workshop/subsystem), subsystem_number (nullable), name, lead_id, sort, created_at |
| `cal_phases` | id, group_id, name, kind (prototypes/cad/manufacturing/custom), robot_id (cad and manufacturing), sort, starts_on, ends_on, follows_previous (bool, default true), done_at, done_by, dismissed_at (Not yet) |
| `tasks` | id, group_id, phase_id (nullable), parent_id (subtasks), title, status (todo/doing/done), priority (low/normal/high), starts_on, due_on, prototype_id, part_id (nullable links), sort, done_at, created_by, timestamps |
| `task_owners` | task_id, user_id |
| `task_waits` | task_id, waits_for_id (no cycles, checked on save) |
| `cal_updates` | id, group_id, phase_id (nullable), day, author_id, text, timestamps. One per group per day |
| `events` | id, title, kind (meeting/competition/deadline/other), group_id (nullable), starts_at, ends_at, all_day, repeat_days (weekdays, nullable), repeat_until, reminders (minutes before, int[]), created_by, timestamps |
| `push_subscriptions` | id, user_id, endpoint, p256dh, auth, user_agent, created_at |
| `reminders_sent` | key (event + occurrence + user, or task + kind + day), sent_at. So nothing is sent twice |

Members-only RLS on everything, as in `20261111171514_members_only.sql`. Tasks, phases and updates are in realtime.

## Phases

### Phase 0: push notifications
- [x] VAPID keys in Supabase secrets, `push_subscriptions` table.
- [x] Service worker (`sw/sw.js`) shows pushes and opens the link on tap.
- [x] "Turn on phone notifications" on the Notifications page and once on Home, never nagging. On an iPhone not on the home screen, it says how to add it first.
- [x] Edge function `send-push`, called for every new row in `notifications` (database webhook), so everything that rings the bell today also reaches the phone: urgent parts, parts changed in CAD, new tests, new accounts. Dead subscriptions are removed.
- [x] Guide step for iPhone home screen.
- [x] Checked on Android Chrome and an iPhone from the home screen.

### Phase 1: groups, tasks, Board
- [x] Migration: `cal_groups`, `cal_phases`, `tasks`, `task_owners`, `task_waits`.
- [x] Team groups plus CNC and Workshop made on first open of the season. Subsystem groups made and renamed with V1 setup and subsystem edits; V1 presets; starting V2 adds its phases.
- [x] `/calendar` with the Board: groups, rows, tap status, filters in the URL, + Task with text reading.
- [x] Task sheet and panel, subtasks, owners.
- [x] Group page with phases: add, rename, reorder, delete, dates, Finish.
- [x] Rail item, Tools tile, Home "Your tasks" card, Ctrl K.
- [x] Notifications: assigned to a task.

### Phase 2: daily updates and summary
- [x] `cal_updates`, Today's update screen, filed under the current phase.
- [x] Updates on the group and phase pages.
- [x] `/calendar/summary` with "not sent yet".
- [x] "Send today's update" on the Board and Home for leads.

### Phase 3: Calendar view, events, reminders
- [x] `events`, add and edit, weekly repeat.
- [x] Agenda on phones, month grid on computers.
- [x] Scheduled job (pg_cron every 5 minutes → edge function `reminders`): event reminders, daily update reminder when a meeting ends, due tomorrow, overdue. `reminders_sent` keeps it to once.

### Phase 4: Gantt and waits for
- [x] Gantt with phase and task bars, today line, milestones, zoom.
- [x] Drag to move and resize, drag to link. Moving a task later moves everything waiting for it, with Undo. Cycles refused.
- [x] Waits for on the task sheet. "X can start" notification.
- [x] View-only on phones.

### Phase 5: linked phases
- [x] Progress for Prototypes, CAD and Manufacturing phases from Steamhub data.
- [x] Done suggestions with Finish / Not yet, and the lead's notification.
- [x] Task links to a prototype or part, shown on both sides.
- [x] Subsystem page shows its phases and open tasks.
- [x] Backup CSV includes the Calendar tables. Guide step.

## Not in this plan

- Importing from Monday (the new season starts from scratch).
- Comments on tasks, Stuck status, custom fields, automations, time tracking.
- Email notifications (push replaces them for now).

## Readability pass (decided and built 2026-11-17)

From a 13-round Q&A with Yoni. The Calendar works but takes effort to read: almost all black and white, small text. This pass adds colour **only where it carries meaning** (status, time left, late). Don't make the rest big or colourful.

**Built and live 2026-11-17.** Database: `supabase/migrations/20261117185201_calendar_readability.sql`, already applied to live (phase `status`, `phase_notes` and its notification trigger). App: `src/components/CalPhase.tsx` (status and date pills, phase and task rows, phase editor, notes panel), `src/components/DateRange.tsx` (Steamhub's own date picker, in the phase editor and task window). The task window's broken layout was a class clash: the Workshop part cards' `.task` (tasks.css) won over the Calendar's; the Calendar's are now `.tsheet`. `steamlab-recap` (version 2) reads phase notes.

### Phase status (new, real column)
- Each phase gets its own status: **Not started / In progress / Done** (same words as tasks). Replaces the derived Now / Next.
- Any number of phases can be In progress at once.
- Changed by hand: clicking the pill opens a 3-choice menu.
- Only automatic part: Steamhub's Done suggestions stay (Prototypes, CAD, Manufacturing). On approval, the done date is **when the data got there** (e.g. last release yesterday → CAD finished yesterday), not when someone pressed Finish.
- Colours: Not started is **grey while its start date is ahead, red once the start date passed** and it still hasn't started (no dates → grey). In progress yellow, Done green.
- Pill style: **Steamhub pale tint** (picked 2026-11-17 from the demo over Monday solid). Demo: `Creations/calendar-demo.html`.
- Finish and Reopen buttons are removed; the pill does it.
- Left bar on the row: yellow on every In progress phase. When nothing is in progress, black on the next phase to start. Done keeps the green check (screenshot 5).
- Gantt and month grid phase bars take the status colours.

### Date pill
- Replaces the small text on the right. Monday-style: the share of time already gone fills the pill.
- Green: plenty of time. Yellow: last 25% of the phase's time. Red: past the end and not done, says "2 days late".
- Start date still ahead: grey pill with the range.
- Done: full green with the planned dates plus "2 days early" / "3 days late" against the end date.
- No dates: dashed "Set dates" pill.
- Used on phase rows, task rows (start + due get the fill; due-only gets a short pill with the day) and the phone Plan view.
- Clicking it opens the **phase editor** in a small centered window: name, dates, starts after, Earlier / Later, Delete. Also reachable another way from the row (not only the pill).

### Rows (Board and group page, one design)
- Computer: name · progress line (on every row) · notes chip · status pill · date pill. Status and dates are fixed-width columns that line up down the page.
- Phone: name on top, status and date pills side by side under it.
- Group page uses the exact Board row, plus the Done suggestion banner. Fixes the overlapping name / dates (screenshots 9, 10).
- Clicking a phase name still goes to the group page.
- **Tasks fold under their phase** (like Monday subitems). Task rows use the same columns: name, owner initial circles, status pill, date pill. Done tasks fold behind "4 done". Tasks with no phase sit at the bottom of the group.
- **+ Task** inside each phase's fold (lands in that phase), plus one at the group's bottom for tasks with no phase.
- Board remembers what you folded, per device.
- Group header unchanged (name, lead).

### Task window
- Fix the broken layout on PC, the 9:16 screen and phones (screenshot 8).
- PC: centered window. 9:16 and phones: full-height sheet from the bottom.
- **Add** creates the task from the quick line, then opens its window.
- Task status uses the same red / yellow / green pills everywhere.

### Phase notes (new)
- Small progress notes on a phase ("got X working, Y broke"). Separate from daily updates, which are more detailed.
- Only phases have notes (no notes on groups without phases).
- A notes chip with a count on each phase row opens the phase's notes in a side panel (sheet on phones), write box on top.
- Text, photos, one level of replies, @mentions.
- Notify every lead, Tom (captain), mentors and admins. @mentions notify the mentioned person.
- Only the writer can edit or delete a note.
- The daily Summary and Updates view show the day's notes under each group.
- SteamLab's nightly Claude recap reads both notes and daily updates.

### Daily updates
- Filed under the **group**, no longer under a phase.
- **Photos** (`cal_updates.photos`, migration `20261130070000_update_photos_and_owners.sql`): up to 6 per update, shrunk to 1600px like comment photos, in the private `prototypes` bucket under `updates/<group id>/`. Text is still required. Thumbnails on the group's Updates and the Summary cards; mentor Home shows a count. Removing a photo from a sent update deletes the file when the change is saved; Cancel deletes ones added but not sent.
- **Other days:** the Update page goes back to any past day (arrows, or tap the day for a calendar). The group page box has Earlier day, and the Summary's Write it works on past days too (it used to show only for today).
- **The sender or the group's lead changes an update.** Any member can still send one for any group (covering an away lead). Changing or deleting a sent update is for the account that sent it and the group's lead (`20261130074552_update_lead_edits.sql`), in the database (RLS on `cal_updates`) and in the app (`canEditUpdate`): Edit shows only where you can, anything else opens read-only. A change keeps the original author, so a lead fixing a cover update doesn't take it over.
- **The reading views show yesterday until today's updates start coming in** (`updatesDay`): the Updates tab and the mentor Home block switch to today with the first update sent today, or at 21:00. Writing an update always starts on today.
- Summary's Write it is the bright button on groups you lead and the quiet one on the rest, so a screen of missing updates doesn't shout.

### Big view (meetings)
- A "Big view" button next to the view switch. Read-only: every group with its phase rows (status, dates, progress), large type, no tasks, no buttons.
- Stays on for that device until Exit is pressed.

## Google Calendar, both ways (built 2026-11-18)

- **Google to Steamhub:** `ical-sync` reads the team calendar's secret iCal link every hour (cron `google-calendar`) and on Sync now. Those events are source `google` and are changed in Google.
- **Steamhub to Google:** `gcal-push` writes events made in Steamhub (source null) into the same calendar, through a Google service account. The calendar id comes out of the iCal link, so both ways meet in one calendar.
  - Key: the service account's JSON file is the Supabase secret `GOOGLE_SERVICE_ACCOUNT`. The team calendar is shared with its email with "Make changes to events". Sending is turned on from Calendar, Import (settings `google_calendar_push` {on}).
  - When: `events_gcal_mark` marks an event `google_dirty` on any change Google would show; `events_gcal_poke` (once per statement) calls `gcal-push` when something waits. Also every hour (cron `google-calendar-push`) and Send now.
  - `google_id` remembers the Google event, so edits update it in place. Deleted events go through `gcal_trash`. Weekly repeats go as a weekly RRULE, skip days as EXDATE.
  - Echo: Google's feed shows our events again as `<google id>@google.com`. `events_skip_google_echo` drops that insert, so nothing shows twice.
  - Each event is edited where it was made. The Google copy says so in its description.
- Until the calendar is linked, admins see "Connect Google Calendar" at the top of the Calendar.

## Monday import fixes and event status (built 2026-11-22)

The first Monday import (board "Pre Season 2026-2027") put every group whose name didn't match exactly into Mechanics. Fixed with Yoni:

- **Group matching** (`matchGroup` in `src/lib/monday.ts`): same name, then a small spelling difference ("Programing"), then shared words, where a word only one group has counts most ("Plastic prototypes" → Prototypes - 3D prints, "Wood prototypes" → Prototypes wood- Micha, "Dev Bot" → Woodbot). Every Monday group can also be **Left out**.
- **Sections** (`tasks.section`): a Monday group that lands in a team group stays a labelled section there ("To-Do December" in Mechanics). Editable in the task window (Section, with the group's existing ones offered). The Board shows tasks with no section first, then each section.
- **Subitems** come in as subtasks (`import_key` = the item's key + `:sub:` + name).
- Importing again still updates by `import_key`, so it puts back the group, section and status from Monday over changes made here.
- **Woodbot** (was Monday's Dev Bot) is subsystem 6 of Before season Projects, lead tom moyal, with CAD → Manufacturing → Assembly → Testing. Dev Bot's CAD / Manufactoring / Assembly / Testing rows became those phases.
- **strategy** (Practice Kickoff 1 and 2, Scouting training) were already Google events (קיקאוף מדומה 1 and 2, Scouting Training); the tasks were removed and the events took Not started. Monday has Kickoff 2 on 31 Dec, Google on 27 Dec.

**Event status** (`events.status`, `events.task_id`, migration `20261122202248_monday_sections_event_status.sql`):

- Any event, Google ones included, can have a status (None / Not started / In progress / Done) or **follow a task** and show that task's status as it changes. Set in the event window; saved at once, apart from the form. ical-sync only writes its own columns and `events_gcal_mark` ignores these, so the hourly sync keeps them and nothing goes to Google.
- The month grid and the phone agenda colour an event by its status like the pills (grey, yellow, red once its start passed, green). An event with no status is an outlined bar, so it never reads as Not started.
- הכשרות תוכנה לשכבת י' follows Programming's הכשרות (In progress). The rest are left for the team to set.

## Colours (built 2027-01-01)

Yoni: people asked for their own colours, and for what belongs to the whole team to be orange.

- Events for the whole team are filled orange. The colour can be changed under Edit sections, for everyone (`settings`, key `calendar_team_color`).
- An event or a task can have its own colour, from the palette or any other (`events.color`, `tasks.color`, a palette name or `#rrggbb`). Empty means the group's colour.
- The team's colour and own colours are filled, groups' colours stay tinted. Done is struck through, never another colour. Board rows and the Gantt keep their status colours.
- `src/components/ColorField.tsx`, `src/lib/cal.ts`. Check: `scripts/check/colours.mjs`.
