# Pit

The pit at competitions: when to queue, who we play with and against, the robot checklist, batteries, debriefs, standings, playoffs and pit visits. It started as Tom Moyal's steampunk-pit app and was ported into Steamhub as its own section, in TypeScript, with Steamhub's design.

Status: built on 2026-12-16. It runs on demo data and on this device only until the migration is applied and the edge function is deployed (see **Not live yet**).

## Where it lives

| Path | What |
|---|---|
| `/pit`, `/pit/:view` | The section. Tabs: Matches, Robot (checklist, batteries, fix log, debriefs), Standings (rankings, playoffs), Pits. Settings is the gear. |
| `/pit/tv` | Pit TV for a landscape screen in the pit. Always dark, keeps the screen awake, sits outside the app shell. Not built for the portrait CAD-room screen on purpose. |
| `src/lib/pit/` | `types.ts`, `model.ts` (the event model: next match, queue time, projections, bracket, battery warnings), `demo.ts`, `data.ts` (fetching and device settings), `store.tsx` (shared team data in Supabase), `alerts.ts` (sounds and alert bar). |
| `src/pages/pit/` | `Pit.tsx`, `PitTv.tsx`, `views.tsx`, `FixLog.tsx`, `sheets.tsx`, `parts.tsx`. |
| `src/styles/pit.css` | All Pit styles. |
| `supabase/functions/pit-data/` | Edge function that talks to The Blue Alliance, Statbotics and Nexus. |
| `supabase/pending/pit.sql` | The migration, not applied yet. |

## Where the data comes from

The browser never holds an API key. It calls the `pit-data` edge function, which calls:

| Source | What we take | Key |
|---|---|---|
| The Blue Alliance | Event, teams, schedule, scores and score breakdowns, alliances, rankings, OPR/DPR/CCWM, webcasts, team history and awards | `TBA_KEY` secret, sent as `X-TBA-Auth-Key` |
| Statbotics (v3) | EPA with auto, teleop and endgame, trend, predicted scores | none |
| Nexus | Live queue status and times for every step, announcements, pit locations | `NEXUS_KEY` secret, sent as `Nexus-Api-Key`. Skipped if missing. |

The page asks every 45 seconds, and the function caches answers for a short time so phones in the pit don't each hit the APIs. Event key `demo` or no event uses the built-in demo event.

Queue time is Nexus's estimate when there is one, otherwise match start minus the "queue lead" from Settings (20 minutes by default). The countdown shows it as MM:SS and turns orange inside the alert lead.

## Shared team data

`pit_config` (one row: event, team, checklist, battery charge time, queue lead), `pit_batteries`, `pit_checks`, `pit_debriefs`, `pit_notes`, `pit_pits`, `pit_maps` and `pit_calls`. Members only, through `is_member()`, and all of them are on realtime so every phone updates together.

If the tables don't exist yet the section switches to local mode and says so: everything still works, but only on that device.

## Fix log

25 Dec 2026, from a mentor: is there somewhere in the Pit to write what we did to the robot, so it's documented during the event and not only filled in at the end of the day? There wasn't. A debrief needs a match that was played, and it says what broke, not what we did about it.

`pit_log` is one line per thing done, for the event. The field sits on the Pit's first page under the three cards, and everything is under Robot, Fix log (`/pit/log`), by day. Only the text is typed: name and time are added, and "after Qual 12" is worked out from the match times, not stored. Anyone can change or delete a line, and a delete has Undo. What was typed stays when you switch tabs. With no signal it waits on the phone like every other change.

Left out on purpose, to keep it one line: subsystem, category, status, photo. It isn't on Pit TV or in the nightly recap.

## Call to pit

Anyone can call the pit people, the CAD people (both on by default), everyone, or people by name, with a reason. Pit and CAD people are picked on People (`profiles.pit`, `profiles.cad`). The sheet says whose phone can't ring (`pit_phones()`: who has notifications on).

A call is a `pit_calls` row and one `notifications` row per person (kind `pit-call`, link `/pit?call=<id>`). `send-push` sends a call again every 4 seconds for 5 minutes, until the notification is read or the call is cleared. With Steamhub open, `PitAlarm` takes the whole screen on any page: flashing, ringing, vibrating, and blinking the flash where the browser allows it (Android Chrome, camera allowed). Each person answers for themselves (`pit_answer()` writes `acks`), and answering stops that person's phone only. Calls drop off after 20 minutes.

**Pit duty** (`src/lib/pit/siren.ts`) is for the event day: it keeps a silent sound playing so the browser keeps Steamhub awake with the phone locked, looks for a call every 5 seconds, and plays the siren on the media volume. A reload or a phone call stops it, and the switch says so.

What a website can't do: ring through silent mode or Do Not Disturb, or use the flash of a locked phone. The phone's own setting does the flash (iPhone: LED Flash for Alerts, Android: Flash notifications); Notifications has the steps and Try the alarm.

**Only around a competition** (Yoni, 1 Jan 2027: "people are playing and messing around with people"). Calls work from the day before one of our events until the day after it, by Israel's date. Outside that the sheet says when they open, and the database refuses the insert (trigger `pit_calls_window`), so an old open page can't get around it. The dates are in `team_events`, filled from The Blue Alliance by `pit-data` whenever somebody's app finds them older than 12 hours (`src/lib/teamEvents.ts`). Events that aren't on The Blue Alliance don't open calls.

## Sidebar

Not Pit-only: on screens 900px and wider the main sidebar can now collapse to icons with "Collapse sidebar" at the bottom. The choice is saved per device in `steamhub.rail`.

## Not live yet

1. Apply `supabase/pending/pit.sql` with apply-migration, then move it into `supabase/migrations/` under the version the live database records.
2. Add the `TBA_KEY` and `NEXUS_KEY` edge function secrets.
3. Deploy `pit-data` with JWT checks on.

Tested so far: demo data and local mode in a browser at desktop, phone and 1080p TV sizes. Not tested: real Supabase writes and realtime, and the edge function against the real APIs.

## Redesign (built 2026-12-23 on demo data)

**The design Yoni likes is commit `a156816`.** What to do fills the left half, our bumper colour is the band under it, the alliances are two solid bars, the queue is a line with stops. Improve on it, don't replace it. To go back: `git checkout a156816 -- src/pages/pit src/styles/pit.css`.

Built straight away at Yoni's word, without the clickable demo. The top is `src/pages/pit/Moment.tsx`, on the Pit and on Pit TV. To see each moment on the demo event: `/pit?moment=wait`, `go`, `field` or `after` (also on `/pit/tv`, and as buttons in Pit settings). A finished match stays on top for 15 minutes or until its debrief is written, unless queue is under 5 minutes away. The stream shows while a match is within 45 minutes; nothing says whether a stream is really on. On Pit TV the stream takes most of the screen (24 Dec, Yoni's ask), with the moment, the alliances and the ranking in a narrow column beside it. The ranking shows two teams above us and two below, scrolls, and goes back to us 4 seconds after the last scroll. A countdown to our next match is on the card in every moment. No win chances anywhere (24 Dec, Yoni's ask); with no stream, or during alliance selection, the old layout shows. Sparks on a win wait for the animation version. The first version of this was too grey and hard to read, and Yoni said so: the solid red and blue team blocks, cards, bold plain digits and larger text of the old Pit came back the same day. Keep it that way: nothing important in small grey text. Below is the plan it came from.

Yoni: it doesn't fit the site, and it should feel premium.

### What's wrong

- Boxes inside boxes: the next-match card holds about 15 small filled boxes of the same weight.
- Coloured side bars, black selected rows and black outlines that no other Steamhub page has.
- Source tags (Nexus, Statbotics) and grey chips repeat on almost every line.
- Ten controls above the content. The match, the reason you opened the page, starts a third of the way down.
- On Pit TV an offline stream takes the biggest space, and the last score breaks over three lines.

### The idea: one screen, one moment

The page always answers one question, and it changes with the event:

| Moment | What fills the top |
|---|---|
| Between matches | Countdown to queue, in the same big numerals as Kickoff on Home |
| Time to queue | "Go to queue", Red 2, bumpers red, what's still not ticked |
| On the field | The match, both alliances, countdown to the one after |
| Just played | Score, ranking change, and one button: write the debrief |

- **Under it**, three quiet lines: robot ready (5 of 7), battery picked, who to visit in the pits.
- **Then** our matches as plain rows, the ranking around us, announcements.
- Red and blue appear only on alliances. Orange only on the thing to do now. Sources go to one line at the bottom.
- **Header**: tabs and Call to pit. Sound, Pit TV and settings go into one menu.
- **Robot, Standings, Pits**: the site's own rows and tables.
- **Pit TV**: the same moment, readable from 5 metres. The stream shows only while it's live.
- **Motion**: the countdown rolls, the moment changes with one movement, sparks on a win. Nothing moves by itself.

### Order

Clickable demo on demo data (Matches and Pit TV, all four moments), Yoni picks, then the rest. The data and shared tables stay as they are.
