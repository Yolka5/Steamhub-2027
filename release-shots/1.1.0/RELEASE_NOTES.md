<br>

Steamhub is the tool hub I built for **FRC 1577 Steampunk**: stock, manufacturing, prototypes, the calendar, the workshop, calculators and the handbook, in one place, built around how the team actually works.

This release is everything that changed since 1.0.2, a month of feedback from the team using it for real. The big ones: a **Pit** section for competitions, **Steamhub inside Claude** through a connector, **Claude drawing parts** through that connector, **Changes** for review fixes, Claude helping with **drawings**, the **Catalog and COTS shelf**, and a **Motor lab** in the calculator. Plus a long list of fixes from things you reported.

<br>

> [!IMPORTANT]
> Kickoff is close. Keep using Steamhub for your real work and keep telling me what's broken or uncomfortable. Everything below came from that.

<br>

---

<br>

## Pit: the competition section

A new section for competition days. It pulls live data from **The Blue Alliance, Statbotics and Nexus** and puts it on one screen.

- **Next match** in big type with our alliance partners and opponents, their EPA and their pit numbers, the win chance, and a countdown through *queuing soon, now queuing, on deck, on field*.
- **Now queuing** alerts in the brand orange, straight from Nexus, plus field announcements and how far behind schedule the field is running.
- **Our matches** with results, **rankings** around us, the **pit checklist** and **batteries** (one picker switches a battery's status).
- **Pit TV**: a full screen view for the TV in the pit, where the queuing alert covers the stream so nobody misses it.
- **Call to pit** and a collapsible sidebar so the screen is all match.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/pit.webp" alt="The Pit section" width="1280" />

<br>
<br>

## Steamhub inside Claude

You can now add Steamhub to your own Claude as a connector. Claude then works **as you, with exactly your rights**: it can look things up and make changes for you, and everything it changes is marked as done through Claude.

- Ask things like *"what are my tasks today?"*, *"what's left on the intake?"*, *"mark 3004 done"*, *"write today's update from what I did"*.
- 27 tools: parts, subsystems, tasks, the calendar, stock (find, reserve, release), prototypes and their Drive test folders, daily updates, notes, a **work log**, and **drawings** (see below).
- The **work log** is the team's shared memory: at the end of a session Claude writes down everything that was done and decided, in full, so the next person's Claude knows it too.
- Anything that can't easily be undone, Claude asks before doing.
- How to add it is on the **Tools** page, with the address and a Copy button. Needs a paid Claude seat.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/tools.webp" alt="Use Steamhub in Claude, on the Tools page" width="1280" />

<br>
<br>

## Changes: review fixes that don't get lost

After a design review there's always a list of fixes ("plate 3001 from 5 mm to 3", "move the bearing block 10 mm up"). Now each subsystem has a **Changes** section on its page:

- **New review**, then type the fixes live during the meeting. Enter adds the next line, and pasting a list makes one change per line.
- Part numbers link to the part. Each change can get photos or become a task.
- **Import meeting**: give Claude a meeting summary (Google Doc, .docx or pasted text) and it splits it into each group's changes for you to check before saving.
- Changes show up where they matter: a Home card for leads, open changes on the part page, the ones done that day under daily updates, Ctrl K, and the nightly SteamLab recap.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/subsystem.webp" alt="Changes on a subsystem page" width="1280" />

<br>
<br>

## Drawings with Claude

- **Change the drawing**: under every part's drawing there's a box. Write what you want (*"move the 25.4 below, drop the top view, show the hole position"*), and Claude redraws it live. Undo steps back, and "Start over" returns to the engine's drawing. Works in Hebrew too.
- **Claude drawing**: on Lathe and Mill parts, Claude picks which of the engine's dimensions to keep and where, so the drawing has fewer dimensions, no repeats and nothing on top of each other.
- **Fillets on turned parts** now get their outline, so side views of spools and flanged bushings no longer have gaps.
- **3D prints get no drawing**: they're printed straight from the STEP file.
- **Drawing training** (admin): upload assemblies, review each drawing with pins and notes, and approved notes teach Claude's drawing check.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/part-lathe.webp" alt="A part page with Claude drawing and Change the drawing" width="1280" />

<br>
<br>

## Claude makes the drawings, through the connector

This is how we'll make and change drawings during the season. With Steamhub added to your Claude, you can ask it things like *"lay out the drawing for 3004"* or *"put the hole positions as ordinates from the left edge and drop the top view"*, and it draws the part itself.

- **Freehand.** Claude decides which views go on the sheet, where each one sits, the scale, and every dimension, hole callout, leader and note.
- **Claude never writes a number.** Every dimension points at a real edge or hole on the part, and Steamhub measures it from the STEP geometry. If Claude points somewhere that isn't on the part, nothing is saved. So a made-up size can never reach the workshop.
- **Claude sees what it drew.** After every change Steamhub draws the sheet and sends it back as a picture, with warnings if anything overlaps, sits on the title block or runs off the page. Claude can preview as many times as it needs before saving.
- **Live, with undo.** A saved drawing goes straight to the workshop, marked "Drawn by Claude" and logged in the part's history with who asked and why. *"Undo that"* puts back the one before, and *"go back to the engine's drawing"* starts over.
- **Every drawn part:** Lathe, Mill, CNC, Gerong and Bend. CNC drawings still start minimal.
- **The team's drawing rules** live in Steamhub as a knowledge article, along with the mentor's notes from drawing training. Every Claude reads them before drawing, and mentors can edit them on the site.
- It runs on your own Claude seat, so no API costs. The **Change the drawing** box on the part page stays, for anyone without a seat.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/drawn-by-claude.webp" alt="A part drawn by Claude through the connector" width="1280" />

<br>
<br>

## Catalog, COTS shelf and the wishlist

- **Catalog** at `/catalog`: every item from the FRC vendors, refreshed weekly, with prices in $ and ₪. Bought parts are matched to catalog items automatically.
- **COTS shelf** in Stock: counted wheels, belts, pulleys, motors and more. **Got it** on a bought part takes it from the shelf, and shortages go on the wishlist.
- **Bearings** in Stock: every bearing with its count, a drawing made from its sizes, **Low** under its minimum and **Ask to buy**. Adding one takes a tap for the common sizes.
- **Wishlist v2**: Open, Ordered and Arrived, grouped by vendor or subsystem, urgent and needed-by dates, **Add all missing**, and Copy for Google Sheets or CSV.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/wishlist.webp" alt="Wishlist" width="1280" />

<br>
<br>

## Stock

- **Export** downloads every piece and plate as one .xlsx (two tabs), ready for Excel or Google Sheets.
- **Quantity** for stacks of identical pieces. Reserving one splits it off under its own ID.
- **Search** has separate OD, ID and Length boxes that follow the shape you picked. Blank means any, and fast typing no longer drops characters.
- **Plates**: notes when adding a plate, delete a plate, Undo right after saving, and changing a plate's number from its sheet (it swaps if the number is taken).
- Spline shaft stock.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/stock.webp" alt="Stock" width="1280" />

<br>
<br>

## Calculator: Motor lab, and checked against ReCalc

- **Motor lab** is a sandbox for one motor's curve. Every input that moves the curve on one screen: datasheet numbers (Kraken X60, X60 FOC, X44, X44 FOC), Kv, Kt and R by hand, battery voltage and resistance (sag), percent output, stator and supply current limits, gearing and motor count. Live torque, power, current, efficiency and battery voltage curves, at the motor or at the output, along speed, battery current or stator current.
- **One point, step by step** follows a point from the battery through the controller and the motor to the output, with volts, amps, RPM, torque and watts at each stage.
- Pin up to three curves to compare. Nothing is saved, and the team robot is untouched.
- The calculator now uses **CTRE's dyno data** and was checked against **ReCalc's own code** on the team robot: arm and flywheel times agree to the millisecond.
- **Rollers** are now counted correctly: spin-up is checked on its own and running current is just the drag (the intake roller went from 12.7 A to 5.8 A in the battery budget).

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/motorlab.webp" alt="Motor lab" width="1280" />

<br>
<br>

## Prototypes

- **Repeatable parameter sets**: *Another wheel*, *Another motor*, or *Another set of...* for anything in the library, each under its own name.
- **Copy parameters** from another prototype, and save ticked parameters as a library set.
- **Duplicate** a whole prototype or a single block.
- A new **Table** block with your own columns and rows.
- Prototypes work on off-season project subsystems too.
- Test videos are saved to the workshop PC when it's reachable, and to the cloud otherwise.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/proto-library.webp" alt="Parameter library" width="1280" />

<br>
<br>

## Calendar and daily updates

- **Sections** with colours (Strategy is its own section, and anyone can add more), shown as a stripe on the Board, Month, Gantt and Plan. Filters take several sections.
- **Lists** inside a group (like "To-Do December"), and **comments** on tasks, groups, lists, phases and events, with follow and mute.
- **Delayed** and **Cancelled** statuses. Events are just two kinds now: **Event** and **Competition**.
- **Google Calendar both ways**: Steamhub events are written into the team calendar.
- **GitHub**: Programming's project board comes in as view-only tasks.
- **Daily updates**: up to 6 photos, any past day, and the group's lead can edit them too.
- **Big view** shows every section. A phone month grid with a day list.

<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/calendar.webp" alt="Calendar" width="1280" />

<br>
<br>

<img src="https://raw.githubusercontent.com/yolka5/steamhub-2027/main/release-shots/1.1.0/cal-update.webp" alt="Daily update with photos and changes done today" width="1280" />

<br>
<br>

## Everywhere else

- **Gerong** is a machine now: in every machine picker, on the workshop map, and in the Workshop calendar group.
- **Mentor Home** with blocks for the whole SteamLab, updates and robot progress, which you can customise.
- **CNC Dashboard** at `/cnc` for everyone, not only the CNC room PC.
- **Screws** (was Bolts): fasteners from a STEP import go there instead of bought parts.
- **Subsystems can move** between robots, and there's a team **materials list**.
- **Offline changes**: changes made with no connection wait on the device and send in order when it's back.
- **Number fields take units**: type `4in` and it converts to mm.
- **People**: access requests sit on top, with Approve all.
- **Wall screens** pick up new versions on their own.

<br>

## Fixes

- **The database outage on 4 Dec**: one Chrome window reloaded every list about 25,000 times in an hour and a half. The offline worker now only treats a fast answer as "back online", and lists reload at most once every two minutes.
- **The installed PC app hanging** on Loading, Saving or Sign out when a frozen background tab held the sign-in lock. Each window has its own lock now.
- **STEP uploads failing** with "Maximum call stack size exceeded" on big, detailed vendor parts, and an assembly listed inside itself recursing forever.
- Handing out parts: tapping a checkbox ticked twice, so ticks drifted from what was handed out.
- Bent sheet parts are named "Bent plate 3 mm" and matched to plates of the right thickness.
- Home no longer flashes "0 pieces" while stock loads, and counts read "1 piece", "1 task" everywhere.
- Workshop now stays on Home between seasons, with every machine idle.

<br>

---

<br>

## Testing and feedback

Things worth trying this week:

1. Add Steamhub to your Claude (Tools page) and ask it what's on your plate.
2. After your next review, type the fixes into your subsystem's **Changes** while you talk.
3. Ask your Claude to lay out the drawing for a Lathe part, then ask it to change something. Tell me when it gets it wrong.
4. Play with **Motor lab** on the motor your mechanism uses.

Found something broken or annoying? Tell me directly, or write it in your group's daily update. Screenshots help a lot.
