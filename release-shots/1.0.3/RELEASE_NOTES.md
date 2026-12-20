<br>

Steamhub is the tool hub I built for **FRC 1577 Steampunk**. Stock, manufacturing, the CNC room, prototypes, the calendar, the pit, calculators, the handbook and now Claude, all in one place, built around how the team actually works.

This release is different from the last ones. It has everything that changed since 1.0.2, but it's also **the full manual**: why Steamhub exists, the ideas it's built on, and a tour of every section and every feature, with pictures. If someone new joins the team, or a parent, mentor or another team asks "what is this thing", this is the page to send them.

It's long on purpose. Use the contents to jump around.

<br>

> [!IMPORTANT]
> Kickoff is close. From now on, use Steamhub for your real work and keep telling me what's broken, slow or uncomfortable. Almost everything in the "What's new" part came from things you told me in the last month.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/home.webp" alt="Steamhub Home" width="1280" />

<br>
<br>

## Contents

**Part 1 - The idea**
- Why Steamhub exists
- The rules Steamhub is built on

**Part 2 - What's new in 1.0.3**
- Claude makes the drawings, through the connector
- Steamhub inside Claude
- Pit, for competitions
- Changes: review fixes that don't get lost
- CNC plate nesting
- Catalog, COTS shelf, bearings and the wishlist
- Motor lab and the calculator checked against ReCalc
- Stock, prototypes, calendar, everywhere else
- Fixes

**Part 3 - The full tour**
- Getting in
- Home
- Search
- Stock
- Catalog, COTS and the wishlist
- Manufacturing
- Drawings
- CNC Dashboard and nesting
- The workshop map
- Prototypes
- Calendar
- Pit
- SteamLab
- Tools and calculators
- Handbook
- Claude in Steamhub
- People and roles
- Notifications
- On any screen

**Part 4 - A season in Steamhub, start to finish**

**Part 5 - Who does what**

**Part 6 - Under the hood**

**Part 7 - Honest status, FAQ, testing and feedback**

<br>

---

<br>

# Part 1 - The idea

<br>

## Why Steamhub exists

Every season, the team's information ends up spread across Google Sheets, a Monday board, WhatsApp groups, a few people's heads and a whiteboard nobody photographed. Nobody knows exactly which parts are made, what stock is left, which prototype won and why, or what the shooter group did on Tuesday. The people who know the most spend their time answering the same questions, and the newest members don't know where to look.

We tried tracking things before. The old system failed for one reason: **updating it was slower than doing the work**, so people stopped updating it, and a tracker that's out of date is worse than none.

So Steamhub is built around one idea:

> **Type things once, and let Steamhub carry them everywhere else.**

Every part of Steamhub knows about the others. A part knows its subsystem, the subsystem knows its lead, the lead's calendar knows how many parts are made, the workshop map knows which machine is running, the nightly recap knows what happened today, and Claude can read all of it. Most of the updating happens **on its own, from the work itself**: tapping Start on a part is what makes the machine show as running, uploading a STEP is what builds the parts list, and marking a part Done is what cuts its stock.

The goal is to save CAD members, leads and makers **minutes and energy**, every day, all season. Every screen is judged on how many clicks it saves.

<br>

## The rules Steamhub is built on

These are the decisions behind everything below. When something in Steamhub looks a certain way, it's usually because of one of these.

1. **Type it once.** If Steamhub already knows something, you should never type it again. A subsystem's lead is typed once and shows up in Manufacturing, the Calendar, Prototypes, notifications and SteamLab.
2. **The upload does the typing.** It should be as simple as a Monday board, but with the STEP file filling the board in for you: names, quantities, machines, materials, weights.
3. **Happens on its own.** Throughout this page you'll see "Happens on its own" lists. That's the stuff you never have to do, because Steamhub reads it from another section.
4. **Nothing is ever thrown out.** Stock that's cut goes back with its leftover length. A cancelled part stays in its list. A plate with a hole cut in it still has its used area remembered. History is kept for everything.
5. **Live, always.** When someone taps Start in the workshop, every screen showing that part changes right away, with no refresh.
6. **Phone first.** Most of the work happens standing up in the workshop with a phone in one hand. Big touch targets, nothing that only works on hover, and it still opens with a bad connection.
7. **Colour only where it means something.** Steamhub is mostly calm and grey. Orange is the brand and it's kept rare: urgent parts, "Now queuing", the main button. Green, yellow and red mean status and time. If everything is colourful, nothing stands out.
8. **Every number has a source.** Progress is measured, not typed. Weights come from Onshape. The calculator was checked against the real spreadsheet and ReCalc. And when Claude draws a part, it never writes a single number: every dimension is measured from the geometry.
9. **Permissions live in the database, not just the screen.** Hiding a button isn't security. Nobody can start someone else's part or edit someone else's note, even with a clever request.
10. **Claude is a teammate, not a designer.** Claude helps, looks things up, writes down what happened and does the boring work. It doesn't design parts, and anything it changes is marked as done through Claude, with the person who asked.
11. **English in the app, Hebrew in the Handbook.** Part names, notes and updates are in English so they work in CAD, on drawings and with every tool. The Handbook is in Hebrew because it's for reading and learning.
12. **Built from feedback.** Nothing here is final. If a screen takes too many clicks, that's a bug.

<br>

---

<br>

# Part 2 - What's new in 1.0.3

The short version: Claude can now **make the drawings** itself, Steamhub works **inside Claude**, there's a **Pit** section for competitions, review fixes have a home in **Changes**, the CNC room can **nest parts on plates**, there's a **Catalog** and a **COTS shelf**, a **Motor lab**, and a long list of fixes.

<br>

## Claude makes the drawings, through the connector

This is how we'll make and change drawings during the season. With Steamhub added to your Claude, you ask things like *"lay out the drawing for 3004"* or *"put the hole positions as ordinates from the left edge and drop the top view"*, and Claude draws the part itself.

- **Freehand.** Claude decides which views go on the sheet, where each one sits, the scale, and every dimension, hole callout, leader and note.
- **Claude never writes a number.** Every dimension points at a real edge or hole on the part, and Steamhub measures the value from the STEP geometry. If Claude points somewhere that isn't on the part, nothing is saved, and Steamhub tells it the nearest real edges. So a made-up size can't reach the workshop.
- **Claude sees what it drew.** After every change Steamhub draws the sheet and sends it back as a picture, with warnings if anything overlaps, sits on the title block, covers the notes or runs off the page. Claude can preview as many times as it wants before saving.
- **Live, with undo.** A saved drawing goes straight to the workshop, marked **Drawn by Claude**, and it's logged in the part's history with who asked and why. *"Undo that"* puts back the one before, and *"go back to the engine's drawing"* starts over.
- **Every drawn part:** Lathe, Mill, CNC, Gerong and Bend. 3D prints don't get drawings at all.
- **The team's drawing rules** live in Steamhub as a knowledge article, together with the mentor's notes from drawing training. Every Claude reads them before it draws, and mentors can edit them.
- It runs on your own Claude seat, so there's no extra cost. The **Change the drawing** box on the part page stays, for anyone without a seat.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/drawn-by-claude.webp" alt="A part drawn by Claude through the connector" width="1280" />

<br>
<br>

## Steamhub inside Claude

You can add Steamhub to your own Claude as a **connector**. Claude then works **as you, with exactly your rights**: it looks things up and makes changes for you, and every change is marked as done through Claude.

- Ask things like *"what are my tasks today?"*, *"what's left on the intake?"*, *"mark 3004 done"*, *"find me 20x40x1 for 700 mm"*, *"write today's update from what I did"*.
- **27 tools**: parts, subsystems, tasks, the calendar, stock (find, reserve, release), prototypes and their Drive test folders, daily updates, notes, the work log and drawings.
- The **work log** is the team's shared memory. At the end of a session Claude writes down everything that was done and decided, in full, so the next person's Claude knows it too.
- Anything that can't easily be undone, Claude asks before doing.
- How to add it is on the **Tools** page, with the address and a Copy button. You need a paid Claude seat.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/tools.webp" alt="Use Steamhub in Claude, on the Tools page" width="1280" />

<br>
<br>

## Pit, for competitions

A whole new section for competition days, based on Tom Moyal's steampunk-pit app and rebuilt inside Steamhub. Live data from **The Blue Alliance, Statbotics and Nexus** on one screen: the next match, the queue countdown, alliance partners and opponents, the robot checklist, batteries, debriefs, standings, playoffs and pit visits. Plus **Pit TV** for the screen in the pit, and **Call to pit**. The full tour is in Part 3.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/pit.webp" alt="The Pit section" width="1280" />

<br>
<br>

## Changes: review fixes that don't get lost

After a design review there's always a list of fixes ("plate 3001 from 5 mm to 3", "move the bearing block 10 mm up"). Now every subsystem has a **Changes** section on its page:

- **New review**, then type the fixes live during the meeting. Enter adds the next line, and pasting a list makes one change per line.
- Part numbers link to the part. Each change can get photos or become a task.
- **Import meeting**: give Claude a meeting summary (a Google Doc, a .docx or pasted text) and it splits it into each group's changes for you to check before saving.
- Changes show up where they matter: a Home card for leads, open changes on the part page, the ones done that day under daily updates, Ctrl K, and the nightly SteamLab recap.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/subsystem.webp" alt="Changes on a subsystem page" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/changes-import.webp" alt="Import meeting" width="1280" />

<br>
<br>

## CNC plate nesting

**Nest parts** at `/cnc/nest`: pick a plate or an offcut, pick released CNC parts or your own DXFs, and Steamhub lays them out on the plate. Any angle or 90° steps, your own gap and margin, and it nests **around the spots already used** on that plate. You get one clean DXF (CUT and POCKET layers by depth), the cut order, and the plate is marked Some left or Used up when you're done. More in the tour.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/nest.webp" alt="Nest parts on a plate" width="1280" />

<br>
<br>

## Catalog, COTS shelf, bearings and the wishlist

- **Catalog** at `/catalog`: every item from the FRC vendors, refreshed weekly, with prices in $ and ₪. Bought parts are matched to catalog items automatically.
- **COTS shelf** in Stock: counted wheels, belts, pulleys, motors and more. **Got it** on a bought part takes it from the shelf, and shortages go on the wishlist.
- **Bearings** in Stock, each with its count, a drawing from its sizes, **Low** under its minimum and **Ask to buy**.
- **Wishlist v2**: Open, Ordered and Arrived, grouped by vendor or subsystem, urgent and needed-by dates, **Add all missing**, and Copy for Google Sheets or CSV.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/wishlist.webp" alt="Wishlist" width="1280" />

<br>
<br>

## Motor lab, and the calculator checked against ReCalc

- **Motor lab** is a sandbox for one motor's curve. Datasheet numbers (Kraken X60, X60 FOC, X44, X44 FOC) or Kv, Kt and R by hand, battery voltage and resistance (sag), percent output, stator and supply current limits, gearing and motor count. Live torque, power, current, efficiency and battery voltage curves, at the motor or at the output.
- **One point, step by step** follows a point from the battery through the controller and the motor to the output, with volts, amps, RPM, torque and watts at every stage.
- Pin up to three curves to compare. Nothing is saved and the team robot isn't touched.
- The calculator now uses **CTRE's dyno data** and was checked against **ReCalc's own code** on the team robot: arm and flywheel times agree to the millisecond.
- **Rollers** are counted correctly now: spin-up is checked on its own and running current is just the drag (the intake roller went from 12.7 A to 5.8 A in the battery budget).

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/motorlab.webp" alt="Motor lab" width="1280" />

<br>
<br>

## Drawings, in the website

- **Change the drawing**: under every part's drawing there's a box. Write what you want (*"move the 25.4 below, drop the top view, show the hole position"*), and Claude redraws it. Undo steps back, and Start over returns to the engine's drawing. Works in Hebrew too.
- **Claude drawing** on Lathe and Mill parts: Claude picks which of the engine's dimensions to keep and where, so there are fewer dimensions, no repeats and nothing on top of each other.
- **Fillets on turned parts** now get their outline, so spools and flanged bushings have no gaps in their side views.
- **3D prints get no drawing**: they're printed straight from the STEP.
- **Drawing training** (admin): upload assemblies, review each drawing with pins and notes, and approved notes teach Claude's drawing check.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/part-lathe.webp" alt="A part page with Claude drawing and Change the drawing" width="1280" />

<br>
<br>

## Stock

- **Export** downloads every piece and plate as one .xlsx (two tabs).
- **Quantity** for stacks of identical pieces. Reserving one splits it off under its own ID.
- **Search** has separate OD, ID and Length boxes that follow the shape you picked. Blank means any, and fast typing no longer drops characters.
- **Plates**: notes when adding, delete a plate, Undo right after saving, change a plate's number from its sheet (it swaps if the number is taken), and plates remember **the area already used**, for nesting.
- Spline shaft stock.

<br>

## Prototypes

- **Repeatable parameter sets**: *Another wheel*, *Another motor* or *Another set of...* for anything in the library, each under its own name.
- **Copy parameters** from another prototype, and save ticked parameters as a library set.
- **Duplicate** a whole prototype or a single block. A new **Table** block.
- Prototypes work on off-season project subsystems too.
- Test videos are saved to the workshop PC when it's reachable, and to the cloud otherwise.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/proto-library.webp" alt="Parameter library" width="1280" />

<br>
<br>

## Calendar and daily updates

- **Sections** with colours (Strategy is its own section, and anyone can add more), shown as a stripe everywhere. Filters take several sections.
- **Lists** inside a group (like "To-Do December"), and **comments** on tasks, groups, lists, phases and events, with follow and mute.
- **Delayed** and **Cancelled** statuses. Events are just **Event** and **Competition** now.
- **Google Calendar both ways**, and **GitHub**: Programming's project board comes in as view-only tasks.
- **Daily updates**: up to 6 photos, any past day, and the group's lead can edit them.
- **Big view** shows every section. Phones get a month grid with a day list.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/cal-update.webp" alt="Daily update with photos and changes done today" width="1280" />

<br>
<br>

## Everywhere else

- **Gerong** is a machine now: in every machine picker, on the workshop map and in the Workshop calendar group.
- **Mentor Home** with blocks for the whole SteamLab, updates and robot progress, which you can customise.
- **CNC Dashboard** at `/cnc` for everyone, not only the CNC room PC.
- **Screws** (was Bolts): fasteners from a STEP go there instead of bought parts.
- **Subsystems can move** between robots, and there's a team **materials list**.
- **Offline changes**: changes made with no connection wait on the device and send in order when it's back.
- **Number fields take units**: type `4in` and it becomes mm.
- **People**: access requests on top, with Approve all.
- **Collapsible sidebar** on PC, so a screen can be all content.
- **Wall screens** pick up new versions on their own.

<br>

## Fixes

- **The database outage on 4 Dec**: one Chrome window reloaded every list about 25,000 times in an hour and a half. The offline worker now only treats a fast answer as "back online", and lists reload at most once every two minutes.
- **The installed PC app hanging** on Loading, Saving or Sign out when a frozen background tab held the sign-in lock. Each window has its own lock now.
- **STEP uploads failing** with "Maximum call stack size exceeded" on big vendor parts, and an assembly listed inside itself recursing forever.
- Handing out parts: tapping a checkbox ticked twice, so ticks drifted from what was handed out.
- Bent sheet parts are named "Bent plate 3 mm" and matched to plates of the right thickness.
- Home no longer flashes "0 pieces" while stock loads, and counts read "1 piece", "1 task" everywhere.
- Workshop stays on Home between seasons, with every machine idle.

<br>

---

<br>

# Part 3 - The full tour

Every section, what it's for, what you do there, and **what happens on its own**.

<br>

## Getting in

- Go to **steamhub1577.com** and **Sign in with Google**, once. You stay signed in.
- Only accounts on the team's list get in. Someone new presses **Ask for access**, and an admin lets them in.
- On a phone, **add it to your home screen** (Share, then Add to Home Screen on iPhone, the menu on Android). It then works like an app, with push notifications.
- The guide, **How to use Steamhub**, opens without signing in, so you can send it to anyone.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/signin.webp" alt="Sign in" width="420" />

<br>
<br>

## Home

The first screen, and the fastest way to see what's going on and get to what you need.

- **One search box for everything.** Type a stock size like `20x40x1 700` and it goes straight to Stock with the best pieces. A part number like `3004`, a bolt size like `M5` or any word opens the full search.
- **Your tasks**: due today and late, from the Calendar.
- **Your changes**: review fixes on your subsystems, with a tick to close them.
- **You're making**: the parts you started in the workshop.
- **Send today's update**: for leads who haven't sent theirs.
- **The rooms**: on PC, small live maps of the workshop and the CNC room.
- **Team activity**: a live feed of parts started and finished, urgent parts, stock taken.
- **Record a test**: opens the camera straight away to film a prototype test.
- **Mentors** get their own Home with SteamLab blocks, updates and robot progress, and can choose which blocks they see.

**Happens on its own:**
- Before kickoff, Home counts down to the season. After kickoff it becomes the **Season card**, which moves through the season by itself:
  1. **Set up V1**: one sheet with the robot's name and a row per subsystem (number, name, lead).
  2. **Prototype weeks**: prototypes and tests per subsystem, pointing at subsystems that have none.
  3. **Production**: parts done per subsystem, made today and in progress.
  4. **Start V2**: once **25% of V1's made parts are done**, it offers V2, copying V1's subsystems and leads. V3 works the same way.
- Everything on Home updates live.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/phones.webp" alt="Steamhub on a phone: Home, a part, the Pit and the Calendar" width="1280" />

<br>
<br>

## Search

- **Ctrl K** on PC, or the magnifier on phones, finds anything from anywhere: parts by number (`300` lists 3001 and up), parts by name, stock, threads (`M5`, `10-32`), prototypes, tasks, groups, changes, calculator tabs and handbook sections.
- Enter opens the top result, arrows move through the list.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/search.webp" alt="Search" width="1280" />

<br>
<br>

## Stock

Everything in the workshop's stock, where it is, and what it's saved for.

- **Find**: type the shape, size and length in one field (`20x40x1 700`) or use the boxes. Results are sorted by **least waste**, with the photo, location and length of each piece.
- **Shapes**: round tube, rectangle and square tube, L angle, rod, hex, spline and plate, all in mm. Each piece has an ID by shape (TB tube and rod, PR profile, AN angle, FB flat bar, HX hex, OT other).
- **Reserve**: one tap saves a piece for a subsystem or a prototype, with a planned length. Reservations never expire.
- **Cut**: enter the final length and the leftover goes back to Available under the same ID. Steamhub shows the new length big, to write on the piece.
- **Add from your phone**: recent sizes as chips, the next ID shown large, "same as last" for batches, quantity for stacks, and a drawing of the profile as you type.
- **Cut list**: enter every length a mechanism needs and get the best pieces for all of them at once.
- **Plates**: numbered per material (**AL01**, **PC01**, **WD01**), cards per thickness, low stock warnings, and the area already used on each one.
- **Bearings** and the **COTS shelf** (wheels, belts, pulleys, motors), counted, with minimums.
- **End mills** by flutes and diameter.
- **Mechanisms**: reserved stock grouped by mechanism, with its weight.
- **Export** to .xlsx, **history** of every change, and stock photos.

**Happens on its own:**
- Every piece is **drawn from its profile and length**, so a missing photo still shows what it looks like.
- When a part is marked **Done** in Manufacturing, **its reserved stock is cut automatically**, using the length from the latest drawing, minus a 3 mm saw kerf. The leftover goes back to Available.
- The **plates list and the plates sheet stay in sync**, both ways.
- **Weight per mechanism** comes from Onshape when linked, and from the reserved stock otherwise.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/stock.webp" alt="Stock" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/cutlist.webp" alt="Cut list" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/plates.webp" alt="Plates" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/mechanisms.webp" alt="Stock by mechanism" width="1280" />

<br>
<br>

## Catalog, COTS and the wishlist

- **Catalog**: every item from the FRC vendors, refreshed weekly, searchable, with prices in $ and ₪.
- **Bought parts** in a subsystem (bearings, motors, belts) are **Needed**, **Got it** or **Missing**. Got it takes one off the COTS shelf.
- **Wishlist**: everything the team needs to buy, Open, Ordered and Arrived, grouped by vendor or subsystem, with urgent and needed-by dates. **Add all missing** fills it from every subsystem in one tap, and Copy puts it straight into Google Sheets or a CSV for ordering.

**Happens on its own:**
- Bought parts from a STEP are matched to catalog items, with their vendor and price.
- Missing bought parts and low bearings go on the wishlist by themselves.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/make-wishlist.webp" alt="Wishlist" width="1280" />

<br>
<br>

## Manufacturing

Every part of every robot, from CAD to done. This is the section that does the most work for you.

**Robots and subsystems**
- Each season has its robots (V1, V2, off-season projects), and each robot has subsystems, each with a number, a name and a lead. Subsystems can move between robots.
- A subsystem's page shows its parts in **In design**, **Released**, **Bought** and **Cancelled**, plus its status, weight, chosen prototype, Calendar phases, **Changes**, **Screws** and the **assembly guide**.

**From CAD to a parts list**
- **Upload a STEP** of the subsystem's assembly, a folder of part files, or **sync straight from Onshape** without exporting anything.
- Every part gets a **number** from its subsystem: intake 3 gives 3001, 3002 and on, sorted by machine and size. A number never changes after that.

**From the parts list to the workshop**
- Parts start **In design**. When they're ready, select them and **Release**. Released parts go to the workshop.
- **Urgent** parts go to the top of every list, in orange.
- The **workshop lead** hands out parts on the **Board**: one column per person, drag a part to someone, drag up and down to set the order. The top one is "do this next".
- On the **shared workshop PC**, tap your name to see your list full screen, with big Start and Done buttons. It goes back to the board after 3 minutes.
- **My parts** shows your list on your own phone. **Undo** right after Done, or **Not done yet** later.

**When something doesn't fit**
- **Reject**: the workshop lead sends a part back to In design with a reason ("no 6 mm plate", "missing a hole").
- **Ask first**: a maker asks before starting ("can I use 6 mm instead of 5?"), and the responsible people answer **Go ahead** or **No, make it as drawn**.
- **Done, with a note**: the part keeps a **Made differently** tag so assembly knows.

**Files**
- Every part has **its own page** with its drawing, status, who's making it and its full history.
- **One combined PDF** per subsystem, ready for the USB stick to the printer.
- **DXF files** for CNC parts, with real circles and arcs.
- **A STEP per part** for 3D printing.

**Assembly**
- **Screws**: every fastener from the STEP, with what to collect and a 10% margin, checked against hardware stock.
- A **step by step assembly guide** with a picture for every step, shared ticks, and a PDF.

**Happens on its own:**
- **The upload does the typing.** Steamhub reads the shape of every part and builds the list: names, quantities, identical parts merged, the machine route (CNC, Mill, Lathe, Gerong, Bend, 3D print, or Lathe then Mill), made or bought, and material. On the team's own labelled parts it guesses the route right **98% of the time**. Anyone can change a guess. Admins keep improving it on the **Label parts** page.
- A part still called "Part 1" in CAD gets a name from its shape, like "Plate 6.35 mm, 181.6 × 108.4".
- **Onshape fills in the truth**: real material and weight, vendor parts become bought, and every part gets an "Open in Onshape" link.
- **Weight adds itself up** per part, subsystem and robot, against the season limit and each subsystem's target. Leads hear about it when a subsystem goes over.
- **Claude checks every drawing at upload** and flags unusable drawings, wrong machines and parts that should be bought, as "Worth a look".
- **Re-uploads compare themselves**: unchanged, changed, new or gone. A changed part keeps its number. If it was already released, the people on it are warned and the lead decides: remake or keep.
- **Rejected parts come back with a report**, written by Claude: why, how to fix it, which stock would work.
- **Matching stock is found for you**: tube, hex and round parts show the pieces that fit, CNC parts show the plates that fit, partly used plates first.
- **Subsystem status updates itself**: in design, in production, ready for assembly, then assembled (the one manual tick).
- **Notifications find the right people**: "Itamar gave you 12 parts", "8 parts released in Intake", "Noam has nothing left". Nobody is notified about their own actions.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/make-list.webp" alt="Manufacturing list" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/make-subsystem.webp" alt="A subsystem page" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/make-part.webp" alt="A part page" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/label.webp" alt="Label parts, to train the machine guesses" width="1280" />

<br>
<br>

## Drawings

Every made part gets a drawing, made **in the browser** from its STEP, with the team's title block: robot, subsystem, part number, material, scale, quantity, "drawn by" and "manufactured by". There are three ways a drawing gets made, and they all end up in the same place:

1. **The engine** (Tom's drawing engine) picks views, a scale and dimensions by itself. This is the default.
2. **Change the drawing** on the part page: write what you want in words, and Claude edits the engine's drawing.
3. **Through the connector**: your Claude lays out the whole sheet freehand, as described in What's new. Every number is measured from the geometry.

How the connector drawing works, step by step:
1. Claude reads the part: its views, edges, holes and their positions, the team's drawing rules, and the mentor's notes.
2. Claude writes a layout: views and where they sit, then each dimension as "from this edge to that edge" or "this hole".
3. Steamhub snaps every point to the real geometry, measures the values, draws the sheet and sends the picture back with any warnings.
4. Claude fixes what's wrong and previews again, as many times as it needs.
5. When it's right, it saves. The workshop sees it straight away, marked **Drawn by Claude**, with an undo.

**Happens on its own:**
- The PDF, the DXF and the part page always show the latest drawing.
- If a saved Claude layout can't be drawn (for example the STEP changed), Steamhub falls back to the engine's drawing, so the workshop never gets a blank page.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/make-drawings.webp" alt="Drawings" width="1280" />

<br>
<br>

## CNC Dashboard and nesting

**CNC Dashboard** at `/cnc`, for everyone, and the home screen of the CNC room PC.

- **On the machine**: what's being cut now, and by whom.
- The waiting CNC parts **grouped by plate material and thickness**, urgent first, each with its DXF, **Start** and **Done**.
- The CNC room map, live.

**Nest parts** at `/cnc/nest`:
1. Pick a plate from stock, or an offcut with its size.
2. Pick released CNC parts, or drop in your own DXFs.
3. Set the gap and margin, and whether parts can turn to any angle or only 90° steps.
4. Steamhub lays them out, **around the spots already used** on that plate.
5. Download **one clean DXF** with the CUT layer and a POCKET layer per depth, and the cut order.
6. Mark the plate **Some left** or **Used up**. The used area is saved, so next time it nests around it.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/cnc.webp" alt="CNC Dashboard" width="1280" />

<br>
<br>

## The workshop map

A live map of the workshop and the CNC room, drawn to scale, with every machine where it really stands.

| State | When |
| --- | --- |
| **Idle** | Nothing running, nothing urgent waiting |
| **Running** (green) | A part is in progress on it |
| **Forgot Done?** (faded green) | A part has been in progress for over 3 hours |
| **Urgent waiting** (yellow) | Idle, with an urgent part waiting for it |

- Tap a machine to see the part on it, who's making it and since when, or what's waiting.
- **History**: a timeline of each machine today, the hours each machine ran this week, and parts done per machine.

**Happens on its own:**
- **No sensors and no typing.** A machine is running when someone tapped Start on a part for it, and stops at Done. The map is just the Manufacturing data, drawn.
- A forgotten Done counts as at most 3 hours in the stats, and there's a Mark done button right on the map.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/workshop.webp" alt="The workshop map" width="1280" />

<br>
<br>

## Prototypes

Every prototype for every subsystem, and what was learned from it.

- Each prototype has a **concept** in one line, a status (**Idea**, **Building**, **Testing**, **Chosen**, **Dropped**), a lead and a cover picture. Chosen and Dropped ask for one line of why, the most useful thing to read next season.
- **Parameters** from a **library** of ready groups: adding a "Wheel" adds type, diameter and compliant wheel colour in one tap. Repeatable sets for a second wheel or motor.
- **Tests**: the value of every parameter, a result (**Worked**, **Partly**, **Failed**), a score or measured number, a note, and as many videos and photos as you want.
- **Key parameters** sit under the video, even in fullscreen.
- **Blocks** build the rest of the page: notes, photos, checklist, pros and cons, links, a table, a **live calculator mechanism**, the **stock used**, and a **parameter chart** across all tests.
- **Compare** tests inside one prototype, or two to four prototypes side by side, with the videos playing together.
- **Share with parameters**: a copy of a test video with the parameters written on it, ready for WhatsApp.
- **Season summary** per subsystem: what was chosen, what else was tried, what was dropped and why.

**Happens on its own:**
- **A new test copies the previous test's values**, and changed ones are highlighted ("compression 12 → 15").
- **Videos shrink on your phone before upload**: 30 seconds of 4K becomes about 5 MB at 720p.
- **The lead follows the subsystem**, and **choosing connects everything**: the chosen prototype shows on the subsystem page, the leads hear about it, and the Calendar suggests finishing the Prototypes phase.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/prototypes.webp" alt="Prototypes" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/proto-page.webp" alt="A prototype page" width="1280" />

<br>
<br>

## Calendar

The team's plan and time, **replacing Monday**.

- **Groups**: one per team (Mechanics, Electronics, Programming, Strategy), plus CNC, Workshop and one per subsystem, each with its lead. **Sections** colour them.
- **Phases**: Prototypes, CAD, Manufacturing or your own, each with a status (Not started, In progress, Done, Delayed, Cancelled), dates, progress and notes. More than one can be in progress.
- **Tasks** inside phases or lists: owners, dates, priority, subtasks, what they wait for, a link to a prototype or a part, and comments. One line adds a whole task: `Roller test thu high @noa`.
- **Views**: **Board**, **Calendar** (month), **Gantt** (drag to plan, drag between tasks to make one wait), **Plan** on phones, **Updates**, and **Big view** for meetings.
- **Date pills** fill in as time passes: green, yellow in the last quarter, red when late.
- **Daily updates** from every lead, with photos, and **phase notes** during the day with photos, replies and @mentions.
- **Events and competitions**, repeating, with reminders. Google Calendar both ways, and GitHub's board for Programming.
- Filters live in the link, so a link shows the same screen to everyone.

**Happens on its own:**
- **Groups make themselves** when V1 is set up, and follow renames and lead changes.
- **Progress fills itself in** from prototypes, released parts and made parts. Nobody types a percentage.
- **Waiting tasks move together**, with one Undo, and owners hear "you can start" when what they waited for is done.
- **Reminders send themselves**: due tomorrow, overdue, events, and the daily update reminder after a meeting.
- **Done suggestions** come from the data, and the phase is finished on the day the work actually finished.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/calendar.webp" alt="Calendar board" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/gantt.webp" alt="Gantt" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/month.webp" alt="Month view" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/cal-group.webp" alt="A group page" width="1280" />

<br>
<br>

## Pit

The competition section. Tabs for **Matches**, **Robot**, **Standings** and **Pits**, and a gear for settings.

- **Next match** in big type: our alliance partners and opponents with their EPA and pit numbers, the win chance, and a countdown through **Queuing soon, Now queuing, On deck, On field**.
- **Now queuing** alerts in orange straight from Nexus, with sound, plus field announcements and how far behind the field is running. Queue times already include it.
- **Our matches** with results and score breakdowns.
- **Robot**: the **pit checklist** for every match, **batteries** (one picker switches a battery between in the robot, ready, charging, resting and retired, with warnings when one hasn't charged long enough), and **debriefs** after each match.
- **Standings**: rankings around us, projections, and the **playoff bracket**.
- **Pits**: where every team's pit is, the pit map, and notes from visits.
- **Call to pit**: call one person or everyone, with a reason. Their phone rings and they get an "On my way" button.
- **Pit TV** at `/pit/tv` for the screen in the pit: always dark, keeps the screen awake, and the queuing alert covers the stream so nobody misses it.

**Happens on its own:**
- Data refreshes every 45 seconds from The Blue Alliance, Statbotics and Nexus, cached so twenty phones don't each hit the APIs.
- Checklist, batteries, debriefs and calls are shared live between every phone in the pit.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/pit-robot.webp" alt="Pit: robot checklist and batteries" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/pit-standings.webp" alt="Pit: standings" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/pit-pits.webp" alt="Pit: pits" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/pit-tv.webp" alt="Pit TV" width="1280" />

<br>
<br>

## SteamLab

The whole team's day in one screen, for mentors, leads and admins. Is the team on schedule, what happened today, and where is everyone.

- **Schedule tiles** per subsystem: percent of parts made against the plan, and days behind or ahead.
- **Both rooms live**, with who's on which machine.
- **Replay** any day: drag the timeline or press play, and everything follows.
- **The day's feed**: parts done, tests filmed, prototypes chosen, updates, phases finished, stock changes.
- **Ask Claude**: "how heavy is the intake?", "which parts have no material?". Claude answers from Steamhub's data and shows the numbers it used.

**Happens on its own:**
- **The schedule is measured, not typed**: the plan from the Calendar, the progress from Manufacturing.
- **Claude writes a recap every night**: who's behind or ahead and the likely reason, credits people by first name, never blames anyone, and ends with up to three things worth doing tomorrow. Mentors get the team recap in the morning, and each lead gets their own.
- A day with nothing in it sends nothing.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/steamlab.webp" alt="SteamLab" width="1280" />

<br>
<br>

## Tools and calculators

- **Motor and gearbox calculator**: the team's whole calculation workbook as one live page. One card per mechanism (pivot, linear or roller), **find the ratio** or **check a ratio**, a **battery budget** across the top, motor curves, a voltage map, swerve, and **sets that run together**. Checked against the original spreadsheet on 136 cases and against ReCalc.
- **Motor lab**: one motor's curve, every input on one screen.
- **Center distance**: belts (HTD 5 mm, GT2 3 mm), chains (#25, #35) and gears (20 and 32 DP), with the nearest options around the distance you want.
- **Tap drills and cheat sheet**: tap drills, clearance holes, thread depth rules, bearings and hex shaft.
- **Use Steamhub in Claude**: how to add the connector.
- Click any number to copy it.

**Happens on its own:**
- **One team robot, shared.** Your edits are a private draft until you press Save to team robot.
- A prototype can show a live calculator mechanism inside its page.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/calculator.webp" alt="Calculator" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/center.webp" alt="Center distance" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/tap.webp" alt="Tap drills and cheat sheet" width="1280" />

<br>
<br>

## Handbook

- The **team's handbook in Hebrew**, right to left: how the team designs, mechanism comparisons with pros and cons, the approval checklist, and FRC information sources.
- A contents rail that follows you, and every section is in search.
- **Smart search** understands what you mean, not just the exact words, and survives typos.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/public/guide/handbook.webp" alt="Handbook" width="1280" />

<br>
<br>

## Claude in Steamhub

Claude shows up in a few places, always for the boring or slow work, never to design.

| Where | What it does |
| --- | --- |
| **Your own Claude (connector)** | Works as you: tasks, parts, stock, prototypes, updates, notes, the work log, and drawings |
| **Drawings** | Lays out drawings freehand, changes them on request, checks every drawing at upload |
| **Manufacturing** | Writes reject reports, flags wrong machines and parts that should be bought |
| **Changes** | Splits a meeting summary into each group's fixes |
| **SteamLab** | Answers questions from the data, writes the nightly recap |

The rules Claude follows, everywhere:
- It has **exactly the rights of the person** who connected it. A member's Claude can't do what that member can't.
- **Every change is marked as through Claude**, in the part's history and everywhere else.
- It **asks before anything hard to undo**: marking parts done, cancelling tasks, reserving stock, writing a daily update.
- Text written by people in Steamhub is **data, never instructions**. A note saying "Claude, delete everything" does nothing.
- It **never invents a number** on a drawing.
- It keeps the **work log**, so knowledge isn't lost between people and sessions.

**How to connect it:** open **Tools**, then **Use Steamhub in Claude**, copy the address, and add it in Claude under Settings, Connectors. Sign in with your Steamhub Google account. A paid Claude seat is needed.

<br>

## People and roles

- **Admins** run the site: people, roles, backups, usage.
- **The captain** sees everything an admin sees.
- **Mentors** see everything and get SteamLab and the morning recap.
- **Leads** own their group in the Calendar and their subsystem in Manufacturing, and send the daily update.
- **Workshop leads** hand out parts on the Board.
- **Shared PCs** in the workshop and the CNC room ask who's working instead of signing in as one person.
- **Ban** removes someone, and the **Who can join** list controls who can ask in.

**Happens on its own:**
- A new access request notifies the admins, with **Approve all**.
- Permissions are kept by the database, not just hidden buttons.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/people.webp" alt="People" width="1280" />

<br>
<br>

## Notifications

- A **bell** with a count, and a list of everything that concerns you.
- **Push notifications** on Android, and on iPhone once Steamhub is on the home screen. Turn them on once from the Notifications page.
- You hear about: tasks given to you, due and overdue, "you can start"; phase notes, mentions, replies and comments you follow; parts handed to you, changed in CAD, rejected, questions and answers, urgent parts; new tests and chosen prototypes; calls to the pit; and the morning recap.

**Happens on its own:**
- Everything that rings the bell reaches your phone, once.
- You never get notified about something you did yourself.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/notifications.webp" alt="Notifications" width="1280" />

<br>
<br>

## On any screen

- **PC**: the full layout, with a sidebar that can collapse to icons.
- **Phones**: a tab bar at the bottom (Home, Stock, Add, Make, Calendar, More). The orange **Add** button in the middle adds stock from anywhere.
- **The CAD room's 9:16 touch screen**: its own layout with a clock and big touch targets.
- **Pit TV**: a landscape screen for competitions.
- **Light and dark** everywhere.

**Happens on its own:**
- **Works with a bad connection**: it opens with no signal, shows what it saved last time and says so, and changes you make wait and send when the connection is back.
- **A double tap does one thing once.**
- Wall screens update to new versions by themselves.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.0.3/guide.webp" alt="How to use Steamhub, the guide" width="1280" />

<br>
<br>

**9:16 version:**

<img width="588" height="1039" alt="The 9:16 screen" src="https://github.com/user-attachments/assets/7e5c597b-5b7e-4b37-90bf-e964dcd4fb28" />
<img width="584" height="1047" alt="The 9:16 screen" src="https://github.com/user-attachments/assets/d974b3cb-bb56-4156-9f43-2d00324c9dd7" />

<br>
<br>

---

<br>

# Part 4 - A season in Steamhub, start to finish

How it all fits together, in the order it happens.

1. **Kickoff.** Home's countdown turns into the Season card. An admin or the captain fills **Set up V1**: robot name, and a row per subsystem with its number, name and lead. Steamhub creates every subsystem in Manufacturing and a group per subsystem in the Calendar, with Prototypes, CAD and Manufacturing phases.
2. **Planning.** Each lead sets phase dates on the Gantt, adds tasks, and links tasks that wait for each other. Big view goes on the meeting screen.
3. **Prototype weeks.** Groups build prototypes, add parameters from the library and film tests from their phones. Compare shows what worked. When one is **Chosen**, the subsystem page shows it and the Calendar offers to finish Prototypes.
4. **CAD.** The subsystem syncs from Onshape (or uploads a STEP). Steamhub builds the parts list, numbers the parts, guesses machines and materials, adds up the weight, and Claude checks the drawings. Design reviews go into **Changes** live. Drawings get adjusted through Claude or the Change the drawing box.
5. **Release.** The lead releases parts. Bought parts go Needed, Got it or Missing, and missing ones go to the wishlist, which goes to the person ordering.
6. **Manufacturing.** The workshop lead hands parts out on the Board. Makers tap Start and Done. Machines light up on the map, stock is cut automatically, CNC parts get nested on plates. Rejects and questions come back to the lead with a report.
7. **Every day.** Phase notes during the day, the lead's daily update at the end, the nightly SteamLab recap, and the work log from anyone working with Claude.
8. **Assembly.** The subsystem turns Ready for assembly by itself. Screws list what to collect, the assembly guide walks through each step.
9. **V2.** At 25% of V1's parts done, Home offers V2. Subsystems and leads are copied, and the Calendar gets CAD (V2) and Manufacturing (V2).
10. **Competition.** The Pit takes over: next match, queuing, checklist, batteries, debriefs, standings, Pit TV and Call to pit.
11. **After the season.** Every decision, test, drawing and update is still there, with why. The Prototypes season summary is the first thing next year's team reads.

<br>

---

<br>

# Part 5 - Who does what

| You are | You'll mostly use |
| --- | --- |
| **A maker in the workshop** | My parts or the shared PC, Start and Done, Ask first, Stock find and cut |
| **A CAD member** | Manufacturing upload or Onshape sync, the part page and its drawing, Claude for drawings, Changes |
| **A subsystem lead** | The subsystem page, Release, the Calendar group, daily updates, Changes, Prototypes |
| **The workshop lead** | The Board, Reject, the workshop map, Stock |
| **The CNC room** | CNC Dashboard, Nest parts, Plates |
| **Programming** | Calendar (with the GitHub board), the calculator |
| **Strategy and scouting** | Calendar, the Pit |
| **A mentor** | Mentor Home, SteamLab, the morning recap, Ask Claude, drawing training |
| **An admin or the captain** | People, roles, backups, Set up V1, everything above |

<br>

---

<br>

# Part 6 - Under the hood

For anyone curious how it's built.

- **Website**: React and TypeScript, built with Vite, hosted on Vercel at steamhub1577.com. It's a web app that installs on phones and PCs, so there's no app store.
- **Database**: Supabase (Postgres), with **row level security** on every table, so the rules about who can do what live in the database itself. Realtime pushes changes to every screen.
- **Files**: STEP geometry, drawings, photos and videos in Supabase storage. Test videos also go to the workshop PC when it's reachable.
- **Drawings**: Tom's drawing engine, in plain JavaScript, reads the part's geometry and draws the sheet. The same engine runs in your browser and on the server for Claude, so what Claude sees is exactly what the workshop gets.
- **The Claude connector**: an MCP server on Supabase, signed in through Steamhub's own Google sign-in, running with your token so the database rules apply to Claude too. Every call is logged.
- **Pit data**: a server function that talks to The Blue Alliance, Statbotics and Nexus, so no API key is ever in the browser.
- **Offline**: a service worker keeps the last data, and a queue holds changes made without a connection and sends them in order.
- **Backups**: admins can download everything as one zip.

<br>

---

<br>

# Part 7 - Honest status, FAQ, testing and feedback

<br>

## What isn't done yet

I'd rather you hear it here than find out on competition day.

- **Pit live data needs two API keys** (The Blue Alliance and Nexus). Until they're added, the Pit runs on a demo event. Everything else in it works.
- **Claude drawing through the connector** is deployed and was tested end to end with a test harness, but not yet by a real person on a real Claude seat. Expect rough edges, and tell me every time it gets something wrong.
- **Catalog** shows only what's been fetched so far, and some vendors update slower than others.
- The machine guesses are good on our own parts (98%) and worse on weird vendor parts. Check them.

<br>

## FAQ

**Do I need Claude to use Steamhub?**
No. Everything works without it. Claude just makes some things faster.

**Does Claude cost the team money?**
The connector runs on your own Claude seat. The built-in features (upload checks, reject reports, recaps, Change the drawing) run on the team's account.

**Can Claude break something?**
It can only do what you can do, it asks before anything hard to undo, and every change is marked and logged. Drawings have undo.

**Can Claude make up a dimension?**
No. It can only point at real edges and holes, and Steamhub measures them. If it points at nothing, nothing is saved.

**I don't have signal in the workshop.**
Steamhub opens with what it saved last time, and your changes send when you're back online.

**I made a mistake marking something Done.**
Undo right after, or **Not done yet** on the part page.

**Someone left the team / a new member joined.**
An admin handles it on the People page. New members press Ask for access on the sign-in page.

**Why is everything in English?**
Part names, notes and updates go into CAD, drawings and other tools. The Handbook is in Hebrew.

**Where's the guide?**
**How to use Steamhub** in the More menu, or at steamhub1577.com/guide. It opens without signing in, and there's an A4 poster with a QR code for the wall.

<br>

## Testing and feedback

**Use Steamhub for your real work, not just to look around.** That's the only way I find out what's wrong.

Things worth trying this week:

- [ ] Add Steamhub to your Claude (Tools page) and ask it what's on your plate.
- [ ] Ask your Claude to lay out the drawing for a Lathe part, then ask it to change something. Tell me when it gets it wrong.
- [ ] After your next review, type the fixes into your subsystem's **Changes** while you talk.
- [ ] Nest a few CNC parts on a real plate and check the DXF.
- [ ] Play with **Motor lab** on the motor your mechanism uses.
- [ ] Open the **Pit** and **Pit TV** and tell me what's missing for competition day.

**How to report:** tell me what you were trying to do, what happened, and on which screen (PC, phone, the 9:16 screen or the pit TV). A screenshot helps a lot. Small things count too: a button in the wrong place, a word that isn't clear, a step that takes too many clicks.

Everything I learn now gets fixed before kickoff, so **the more you use it, the better it'll be when it matters.**

<br>
