# Night plan, 23 to 24 December 2026

Yoni is asleep and looks at 09:00. Branch `changes-and-pit-ks88yz` only. Never main, no migrations, no function deploys, no real data, no messages to anyone, no questions.

Yoni on the Pit, in short: the old one had rectangles in different colours, so you look instead of reading, which is what a stressful pit needs. But the design was blocky, not elegant, not premium like the rest of the site. So: keep the glance, lose the blocks.

## The Pit design Yoni likes: keep it

Commit `a156816`, 23 December, 22:10. Yoni: "I really like this design", keep it, improve it a bit overnight, and be able to go back to it. So only small improvements on top, no new design. To go back: `git checkout a156816 -- src/pages/pit src/styles/pit.css`.

## Order

Yoni saw the plan, added scenarios and phones, and said to dig through everything. Started 23 December, 22:15.

Yoni on the first plan: that's an hour of work, go through everything, also the small stuff other sessions skip. So: rounds over the whole site. Finish a round, commit, start the next. After the last one, start again at round 2 with fresh eyes until the usage runs out or a whole pass finds nothing.

- [x] Animations back (`src/lab`), no orange hover, gears follow the pointer
- [x] Pit TV alert covers nothing, the check stays beside Looks done

### 1. Pit
- [ ] Keep the design above, improve it a bit: soft light, glass, smooth changes between moments, sparks on a win
- [x] Robot, Batteries, Debriefs, Standings, Playoffs, Pits, Settings and the pop-ups in the same style

### 2. Every page, one by one (phone and computer, light and dark, full and empty, long names, Hebrew names)
- [x] Home, search, menu, notifications, sign-in, not found
- [x] Stock: list, piece, add, cut list, plates, end mills, mechanisms, photos, export
- [x] Manufacturing: start, board, my parts, robots, robot, subsystem, part, screws, drawings, labels, wishlist
- [x] CNC Dashboard, nesting, Catalog
- [x] Prototypes: list, prototype, experiment, test form, compare, summary, library, record
- [x] Calendar: month, timeline, board, group, update, summary, sections, both imports, Changes
- [x] Tools, Calculator (every tab), Handbook, Guide, SteamLab, People
- [x] On each: every button, pop-up, form and error message, not just how it looks

### 3. Speed
- [x] Measure first: start, every click between pages, typing in search, scrolling long lists, on a slowed-down phone
- [x] Everything still loads at the start, so clicks stay instant. Make that start lighter without breaking it
- [x] Data: keep what was already loaded, so going back to a page shows it at once. Fewer and smaller requests
- [ ] Animations: smooth on every page, nothing running when nobody is looking

### 4. The small stuff
- [x] Loading, empty and error states. Slow or no internet. Two taps on Save. Back button. Leaving a half-filled form
- [x] Keyboard, focus, button sizes on phones, contrast, zoom, screen reader names
- [ ] Wording: same word for the same thing, no unclear errors. Spacing, alignment and icons the same everywhere
- [x] Printing: labels, drawings, summaries

### 5. Real days, start to finish (demo data)
- [x] CAD to robot: upload, print the drawing, take the part, make it, finish it, stock goes down
- [x] Stock day: find a piece, cut it, put the rest back, add a new one, reserve
- [x] Prototype day: new prototype, tests with video, compare, conclusion
- [x] Meeting day: tasks, changes from a review, import a summary, the daily update
- [x] Competition day: queue, checklist, battery, match, debrief, playoffs, Pit TV
- [x] New member: ask to join, first look, find what to do
- [x] The same with two people at once, and with the internet dropping in the middle

### 6. Phones
- [x] Every page at the sizes of iPhone SE, 13 mini, 15, Pro Max, Galaxy A and S and Fold, OnePlus, Redmi, Pixel, small old Androids, and tablets, standing and sideways
- [ ] Large text setting, the keyboard open, the notch, a slow phone
- [x] Code that older Safari and Chrome don't know: find it and give it a fallback (only Chrome runs here, so Safari is checked in the code, not on a phone)

### 7. New
- [x] From match to fix: a problem in a pit debrief becomes a change in the right subsystem
- [x] Will we make it: built, then removed on 24 December (Yoni: the team won't use it)

### 8. Check
- [x] Automatic run that opens every page and presses through it, kept in the repo
- [x] Review the whole night's diff for bugs, delete unused code, update the docs and guide pictures
- [ ] Summary by 09:00: before and after pictures, the animations video, what changed and why, and Yoni's whole to-do list with links and steps for each item, in the best order (Yoni wants to do all of it that day)

## Log

- Animations rebuilt from the old session's edits. Pointer on the gears: 17% busy, idle 2%, same as today's site when idle.
- Lists are remembered between visits (`src/lib/kept.ts`), so Manufacturing, CNC, Prototypes and Calendar open without Loading the second time. Calendar missed changes made while it was closed: fixed.
- New: a debrief's problems go to the subsystem that fixes them (`src/lib/pit/fixes.ts`).
- `scripts/check`: opens 59 pages, presses the buttons, and plays 9 real days start to finish. Run with `BASE=<address> node scripts/check/run.mjs press`, `days` or `look:phone`.
- The work ran 22:05 to 22:47 and again from 08:18. Nothing happened in between, so the unticked items above are really open: the second round over every page, large text, open keyboard, printing, videos and meeting import in the days, and the review of the whole diff.

## The day after, 24 December

Second round over every page, on the branch only. Checked with demo data in Chrome at the sizes of the phones, never on a real phone, and never in Safari.

Broken on the live site today, fixed here:
- Phones narrower than about 376 px (many Galaxy A and Redmi at 360, Fold, iPhone SE): the top bar is too wide, so every page slides sideways.
- iPhones below iOS 16.4: most likely a blank page since 2 December (read in the code, see TODO.md).
- Back after opening Make left Steamhub. On bad internet a page said "doesn't exist anymore" about things that do.
- Parts picked on a phone: the bar with Release stood as a tall column over the list. Cut list cards without a photo squeezed their words into a strip.
- Home on a small laptop: the name broke in two, "STEA / MHUB". Workshop now sat in half the width with nothing beside it.

New:
- Typing isn't lost: pop-ups ask before closing, and an open change keeps its text ("Not saved yet").
- Text size up to 160%: every page reads. Words are never cut in half, rows go to a second line.
- Pit TV has a button that turns the sound on, because browsers block it until a click.
- The guide matches the site again, and has Pit, CNC Dashboard and Catalog.
- 11 real days, including a test with a video and a meeting import.

Still open:
- Animations: Yoni says which stay. Wording: one more read of every page by a person.
- [x] A change finished through its Calendar task now joins the daily update (no database change needed: the task knows when it was finished).
- Calculator and Updates print a few millimetres wider than A4; the browser shrinks them to fit.
- Real phones: an iPhone, a Samsung and a Redmi, five minutes each.

Safari's engine: `scripts/check/webkit.mjs` with `look`, `press`, `offline` (how to install it is at the top of the file). Not a real iPhone, but the same engine.

Checks: `scripts/check/run.mjs` with `look:<size>`, `press`, `days`, `forms`, `keys`, `print`, `slow`, `down`. `PART=1/2` runs half.

## 24 December, third round

- [x] Safari's engine runs here now: all 62 pages, every button, phone, small phone, sideways, Mac, light and dark.
- [x] Changes made without signal were lost in a private Safari window ("FetchError: undefined"). They wait and go out like everywhere else.
- [x] Sharing a video with parameters did nothing when making it took more than a few seconds. The button now says "Video ready, share it".
- [x] A photo the phone can't read left the stock photo page on saving forever.
- [x] The "waiting to send" bar sat on Call to pit. The page moves down for it.
- [x] Mid-season size (600 parts, 500 pieces, 600 tasks, 400 changes): a subsystem's page asked the server for materials once per part (270 times). Now once. Stock draws only what's near the screen.
- [x] Names, dates and progress cut with "..." on a laptop or phone take a second line.
- [x] The checks can't reach anything outside this computer.

## 24 December, fourth round

- [x] Every part in 3D (`src/lib/solid`): on the part page, in every list, CNC, Nest, Your parts, Board, search, labels, drawing training, wishlist, linked tasks. Made in the browser from the geometry already saved with each part, so nothing is uploaded again. Pictures are kept on the device.
  Balls and freeform surfaces have only their outline saved, so those faces are a guess. A phone without 3D keeps the line picture.
- [x] The Kickoff card says "Live now" with a Watch button for two hours, then counts days by the calendar.
- [x] A deleted part, subsystem, robot, prototype or piece says so and offers a way on.
- [x] The white pill behind a tab follows a label that grows.
- Checks can be another person, another day or an empty season: see the top of `scripts/check/run.mjs`.
