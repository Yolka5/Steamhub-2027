# Steamhub to-do

The one list of everything open, gathered on 2026-12-22 from all the earlier sessions, checked against the live data on 2026-12-24. Tick items off here as they're done.

## Most urgent

- [ ] **Supabase Pro before kickoff, 9 Jan 2027.** Still on the free plan on 24 December, so there are no daily backups. Steps under "Keys and accounts".

## Yoni: decide first

- [x] **Animations** (24 Dec): all of them stay.
- [ ] **Pick the CAD people**: People → **CAD** next to each one. They can see everyone's changes on Home. Nobody is picked yet (24 Dec).
- [ ] **Pick the pit people**: People → **Pit** next to each one. Call to pit rings them and the CAD people. Nobody is picked yet (24 Dec).
- [ ] **Everyone turns on phone notifications**: Notifications → **Turn on**, then the steps under **Pit alarm** and **Try the alarm**. Only 11 of 33 people had them on (24 Dec), and a phone without them can't ring.
- [ ] **Knowledge articles**: read them and say what to fix, above all the similarity tables and the open points in the ranking. Tom's MDs come next.
- [ ] **Claude in Onshape** (ONSHAPE_HANDOFF.md): tested on the real "extention test" on 24 Dec and going live that day. Next: the first real request from the dock, then 20 different ones.
- [x] **Onshape through your Chrome** (24 Dec): yes, Claude may read it that way.
- [x] **Meeting summaries** (24 Dec): no fixed Drive folder. Claude finds the doc by its date and name, or by the link the person gives.
- [x] **Three old GitHub branches** (24 Dec): what's useful is on the site, and none was deleted.
  - `laughing-mccarthy-x9mpfv`: a STEP upload links stock reserved for the subsystem to the parts it fits, one piece per part. One piece feeding several parts was left out: it clashes with today's Undo.
  - `zen-pascal-27hbi6`: Updates shows yesterday until today's start coming in.
  - `nifty-keller-0l07mp` holds nothing.

## Yoni: keys and accounts

- [ ] **Upgrade Supabase to Pro before kickoff, 9 Jan 2027** (about $25 a month). The free plan is what fell over on 4 Dec, and it has no daily backups. supabase.com/dashboard → organization **Tomer Tamir Machinery** → **Billing** → **Change subscription plan** → **Pro**. The organization's owner may have to do it.
- [x] **Pit keys** (24 Dec): both are in Supabase. The Blue Alliance answers with real events. The Pit is on ISR District Event #1 (28 Feb).
  - `TBA_KEY`: https://www.thebluealliance.com/account → sign in → **Read API Keys** → add one (description "Steamhub").
  - `NEXUS_KEY` (queue times and pit map; the Pit works without it): https://frc.nexus/api → sign in → get a key.
- [ ] **Google Calendar, sending from Steamhub.** The service account key is in and works for Drive. Reading Google Calendar works too. Sending Steamhub events to Google isn't on: steps 3 and 4 under "Google service account" below.
- [ ] **Leaked-password protection**: Supabase → Authentication → Sign In / Providers, one switch.

## Yoni: at the workshop

- [ ] **Create the Cloudflare tunnel** `files.steamhub1577.com → http://localhost:8787` (Zero Trust → Networks → Tunnels), then `cloudflared service install <token>` in an admin window. After that, test videos, full-quality originals and STEP files go to the PC. Details in SERVER.md.
- [ ] **Refresh Steamhub on the workshop and CNC PCs** (**Refresh** on the "New version" bar, or close and reopen).
- [ ] **Find the PC from 4 Dec and refresh it too.** A Windows computer in Chrome, signed in as profile `652e1c18-def3-4e0f-bed1-29a265a5e657` (Supabase → Table Editor → `profiles`, search the id). It reloaded everything about 25,000 times that morning.

## Yoni: with the team

- [ ] **Look at 3 or 4 real parts in 3D** and say if one looks wrong. It was tested with demo parts and 16 made-up shapes, never with the team's own. Ball shapes come out wrong, and freeform curves are only close.
- [ ] **Real phones**: an iPhone, a Samsung and a Redmi, five minutes each. Everything so far was checked on a computer.
- [ ] **Wording**: one person reads through the site.
- [ ] **Tell the leads about Changes.** Nobody has added one yet (24 Dec). Paste into the leads' chat:

  > הוספתי לסטימהאב את מה שתומר ביקש: **Changes**. צ'קליסט של שינויים קטנים לכל תת-מערכת וקבוצה, כמו "פלטה 3001 מ-5 מ"מ ל-3".
  > • נכנסים ל-Calendar, בוחרים את הקבוצה שלכם, ואז Changes
  > • **New review** לכל ביקורת (למשל CDR עם עומר), וכותבים תוך כדי. Enter מוסיף שורה חדשה. אפשר גם להדביק רשימה שלמה
  > • מסמנים V כשמסיימים, וזה מופיע לבד בעדכון היומי
  > • **Import meeting**: מעלים את סיכום הפגישה (קישור או קובץ docx) ו-Claude מחלק את השינויים לקבוצות. אתם בודקים הכל לפני שזה נשמר

- [ ] **Import one real meeting summary**, the first real test of Claude sorting changes. None yet (24 Dec). Any Changes list → **Import meeting** → a Docs link shared as "anyone with the link", a .docx or pasted text → check every line → **Save**. Tell Claude what it got wrong.
- [ ] **Check the intake's Screws page.** Its CAD is uploaded (39 parts, 9 December).
- [ ] **Calculator drafts.** Anyone who sees "You're trying changes" at the top of the Calculator presses **Discard**. Their draft has the old motor numbers.
- [ ] **Calculator: the Scoring set is over budget**, about 104 A of 100 A. Move a mechanism out of Scoring, raise Max battery draw if 100 A was a guess, or accept it.
- [ ] **Copy the stock photos off Drive.** 80 pieces still show photos from Google Drive (24 Dec). Stock → **Stock photos** → **Copy from Drive**, once.
- [ ] **Try "Ask to join"** in a private window, to see what a new member sees.
- [ ] **Delete the prototype "TEST driller experiment (demo data)"** once you're done looking at the experiment page.

## Claude: say go

- [ ] **Claude makes the workshop drawings** (DRAWING_RULES.md): tools, automatic flow, revisions and clearance are live since 25 Dec. Next: Yoni connects Claude and uploads a real subsystem on a new robot.
- [ ] **Try the drawing and stock tools on a real part**: `draw_part`, `reserve_stock`, `release_stock`. Never used on live data.
- [ ] **Pit on a real event**: real writes and live updates, once the keys are in.
- [ ] **Workshop tasks**: saving from the page was never checked in a browser.
- [ ] **106 leftover storage files** under `da7443ec-…` that no record points to. Look, then ask before deleting.
- [ ] **Backups**: does `backup.ps1` on the workshop PC also save the database and the files? Ask the workshop session.
- [ ] **SteamLab nightly recap**: check that the live version is the newest one, then add the Onshape CAD lines. The last open piece of the Onshape plan.
- [ ] **Database speed warnings** (23, none urgent): row rules that run again for every row, and doubled rules.

## Big ideas, pick any

1. **CAD list checked against Onshape** (CHANGES.md). Best value before kickoff.
2. **Part passport**: a QR sticker on each part opens its drawing, spares and every time it broke.
3. **Season story**: tests, CAD changes, photos and failures turned into a page for judges, written as the season happens.

## Two weeks after kickoff

- [ ] **People → Sections used**: whole sections nobody opens.
- [ ] Remove the prototype blocks nobody uses.

## Other projects

- [ ] **TTM-Gym**: step 2 is half done and not committed. The weight box cuts off "kg/side", there's a white strip under the bottom panel, and editing or deleting a set and finishing a workout aren't checked.
- [ ] **TTM One** ([the artifact](https://claude.ai/artifact/TD5PzE8dAkuszKHJ73gM9B)): swipe to approve was never tried by hand, chart labels should go from 11 to 12 px, nothing is committed.
- [ ] **TTM-Design skill**: the PC has the newest one. The `TTM-Design.skill` package is old; upload a new one to claude.ai if you want it there.

## Steps for the keys

### Google service account

1. [x] Same Cloud project: **IAM & Admin → Service accounts → Create**, then **Keys → Add key → JSON**. A file downloads.
2. [x] Supabase → **Edge Functions → Secrets** → add `GOOGLE_SERVICE_ACCOUNT`, the whole JSON file as its value.
3. [ ] Google Calendar → the team calendar's settings → **Share with specific people** → the service account's email (in the JSON) with **Make changes to events**.
4. [ ] Steamhub → **Calendar → Import** → in the Google Calendar block, turn on sending to Google.
5. [x] **Prototypes Drive (2026-12-16):** the team account opens the `22shooter_prototype` folder in Drive → **Share** → the service account's email as **Viewer**.

### Google Drive in Import meeting (optional)

Lets people pick the meeting doc straight from Drive, private docs too. In the Google Cloud project your Google sign-in uses (console.cloud.google.com):

1. [ ] **APIs & Services → Library**: enable **Google Picker API** and **Google Drive API**. For a Sheet's cells on a BeaverBoard board, also **Google Sheets API**.
2. [ ] **APIs & Services → Credentials → Create credentials → API key**. On the key: Application restrictions → **Websites**: `https://steamhub1577.com/*` and `http://localhost:5173/*`. API restrictions → **Google Picker API** only. Copy the key.
3. [ ] **Credentials** → the **OAuth 2.0 Client ID** Supabase uses for Google sign-in (the same Client ID as Supabase → Authentication → Providers → Google). **Authorized JavaScript origins**: add `https://steamhub1577.com` and `http://localhost:5173`. Save, copy the **Client ID**.
4. [ ] **Google Auth Platform** (OAuth consent screen) → **Data access** → **Add or remove scopes**: add `https://www.googleapis.com/auth/drive.file`. Non-sensitive, so Google doesn't review it.
5. [ ] **IAM & Admin → Settings**: copy the **Project number**.
6. [ ] **Vercel** → project **steamhub-2027** → **Settings → Environment Variables**, for Production and Preview:
   - `VITE_GOOGLE_CLIENT_ID` = the Client ID
   - `VITE_GOOGLE_API_KEY` = the API key
   - `VITE_GOOGLE_APP_ID` = the project number
7. [ ] **Deployments** → newest → **⋯ → Redeploy**. The keys reach the site only in a new build.
8. [ ] The same three lines in your local `.env`, if you run Steamhub on your laptop.

## Done lately

- 24 Dec: pressing a part in Manufacturing or CNC flies its picture into the part's page or the big 3D view, and back.
- 24 Dec: 3D for about 3,000 of the 3,859 current catalog items, compliant wheels with straight bars, the live takes most of Pit TV, stock drawings fill the card on phones, both Pit keys in and answering.
- [x] 2026-12-24: wheels, belts and motors in 3D, on the COTS shelf and on items in the Catalog, checked on about 1,000 real catalog names.
- [x] 2026-12-24: changing pages no longer looks squished, small pictures in lists are line drawings again, stock in 3D, the Pit TV button is back at the top of the Pit.
- [x] 2026-12-24: Claude's connector has the CAD Changes tools and the diameter label fix (went live with the knowledge articles, commit `ccf9437`).
- [x] 2026-12-24: security migration applied (`function_grants`).
- [x] 2026-12-24, live: knowledge articles that Claude opens by itself, the four CAD list tools and the drawing label fix, all in the connector.
- [x] 2026-12-24, live: animations, Pit, Changes in place, every part in 3D, From match to fix, old iPhone and narrow phone fixes, a safety net for broken pages, automatic checks (`scripts/check`).
  To undo it all: the live site before this was `ccb1b06`.
- [x] 2026-12-23: 48 small fixes across the site, pushed and live (ccb1b06).
- [x] 2026-12-23 : Stock → Export picks types, one Excel tab per type plus a Summary by size.
- [x] 2026-12-22: experiment tools deployed to Claude's connector. All five tried on the TEST prototype on 2026-12-23.
- [x] 2026-12-22: diameter labels point at their own circles, long robot names fit the title block, 51 pages checked on phone and desktop in light and dark, guide pictures for Changes and Import meeting.
- [x] 2026-12-21: every single-choice picker slides. Calendar's sections stay chips, since you can pick several.
- [x] 2026-12-20: part nesting, clean DXF, experiment page.
- [x] 2026-12-16: Claude's connector sign-in is on.
