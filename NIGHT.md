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
- [ ] Robot, Batteries, Debriefs, Standings, Playoffs, Pits, Settings and the pop-ups in the same style

### 2. Every page, one by one (phone and computer, light and dark, full and empty, long names, Hebrew names)
- [ ] Home, search, menu, notifications, sign-in, not found
- [ ] Stock: list, piece, add, cut list, plates, end mills, mechanisms, photos, export
- [ ] Manufacturing: start, board, my parts, robots, robot, subsystem, part, screws, drawings, labels, wishlist
- [ ] CNC Dashboard, nesting, Catalog
- [ ] Prototypes: list, prototype, experiment, test form, compare, summary, library, record
- [ ] Calendar: month, timeline, board, group, update, summary, sections, both imports, Changes
- [ ] Tools, Calculator (every tab), Handbook, Guide, SteamLab, People
- [ ] On each: every button, pop-up, form and error message, not just how it looks

### 3. Speed
- [ ] Measure first: start, every click between pages, typing in search, scrolling long lists, on a slowed-down phone
- [ ] Everything still loads at the start, so clicks stay instant. Make that start lighter without breaking it
- [x] Data: keep what was already loaded, so going back to a page shows it at once. Fewer and smaller requests
- [ ] Animations: smooth on every page, nothing running when nobody is looking

### 4. The small stuff
- [ ] Loading, empty and error states. Slow or no internet. Two taps on Save. Back button. Leaving a half-filled form
- [ ] Keyboard, focus, button sizes on phones, contrast, zoom, screen reader names
- [ ] Wording: same word for the same thing, no unclear errors. Spacing, alignment and icons the same everywhere
- [ ] Printing: labels, drawings, summaries

### 5. Real days, start to finish (demo data)
- [ ] CAD to robot: upload, print the drawing, take the part, make it, finish it, stock goes down
- [ ] Stock day: find a piece, cut it, put the rest back, add a new one, reserve
- [ ] Prototype day: new prototype, tests with video, compare, conclusion
- [ ] Meeting day: tasks, changes from a review, import a summary, the daily update
- [ ] Competition day: queue, checklist, battery, match, debrief, playoffs, Pit TV
- [ ] New member: ask to join, first look, find what to do
- [ ] The same with two people at once, and with the internet dropping in the middle

### 6. Phones
- [ ] Every page at the sizes of iPhone SE, 13 mini, 15, Pro Max, Galaxy A and S and Fold, OnePlus, Redmi, Pixel, small old Androids, and tablets, standing and sideways
- [ ] Large text setting, the keyboard open, the notch, a slow phone
- [x] Code that older Safari and Chrome don't know: find it and give it a fallback (only Chrome runs here, so Safari is checked in the code, not on a phone)

### 7. New
- [x] From match to fix: a problem in a pit debrief becomes a change in the right subsystem
- [x] Will we make it: when a subsystem is finished, and which part holds it up

### 8. Check
- [x] Automatic run that opens every page and presses through it, kept in the repo
- [ ] Review the whole night's diff for bugs, delete unused code, update the docs and guide pictures
- [ ] Summary by 09:00: before and after pictures, the animations video, what changed and why, and Yoni's whole to-do list with links and steps for each item, in the best order (Yoni wants to do all of it that day)

## Log

- Animations rebuilt from the old session's edits. Pointer on the gears: 17% busy, idle 2%, same as today's site when idle.
- Lists are remembered between visits (`src/lib/kept.ts`), so Manufacturing, CNC, Prototypes and Calendar open without Loading the second time. Calendar missed changes made while it was closed: fixed.
- New: a debrief's problems go to the subsystem that fixes them (`src/lib/pit/fixes.ts`), and Will we make it? on the robot and subsystem pages (`src/lib/pace.ts`).
- `scripts/check`: opens 59 pages, presses the buttons, and plays 9 real days start to finish. Run with `BASE=<address> node scripts/check/run.mjs press`, `days` or `look:phone`.
- The work ran 22:05 to 22:47 and again from 08:18. Nothing happened in between, so the unticked items above are really open: the second round over every page, large text, open keyboard, printing, videos and meeting import in the days, and the review of the whole diff.
