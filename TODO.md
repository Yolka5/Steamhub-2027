# Steamhub to-do

The one list of everything open, gathered on 2026-12-22 from all the earlier sessions. Tick items off here as they're done.

## Yoni: decide first

- [ ] **Commit and push.** Everything from 20 to 23 December is on this PC only: the new stock export, the sliding pickers, the experiment page, the drawing label fix, the layout fixes and the two guide pictures. Pushing main puts it live.
- [ ] **After the push, deploy the connector again** (Claude does it, say yes). The live one has the experiment tools but still draws with the engine from before the label fix.
- [ ] **Security migration**, `supabase/migrations/20261222120000_function_grants.sql`. Written, **not applied**. It stops 10 internal functions from being callable over the API and pins the search path on 8. Nothing in the app calls them. Say yes and Claude applies it.
- [ ] **Knowledge instead of skills** (CLAUDE_IN_STEAMHUB.md). Built on the branch `claude/blissful-franklin-2y6e7l`. Read the articles, then say yes to three steps: apply `20261224120000_knowledge_skills.sql`, load the articles, deploy `mcp`. Tom's MDs come after he sends them.
- [ ] **Three old GitHub branches nobody merged.** Keep or delete?
  - `laughing-mccarthy-x9mpfv` (12 Nov): links reserved stock to parts on upload. Real work, never merged.
  - `zen-pascal-27hbi6` (30 Nov): Updates shows yesterday until 21:00. Real work, never merged.
  - `nifty-keller-0l07mp`: a phone pass that was then reverted. It holds nothing.
- [ ] **Onshape: which part did you mean to finish?** Phases 0 to 3 are built. Phase 4 (Claude) isn't started, and it waits on the team's plan and the mentor's word on the extension.
- [ ] **Pit: your own list of what to change.**

## Yoni: keys and accounts

- [ ] **Upgrade Supabase to Pro before kickoff, 9 Jan 2027** (about $25 a month). The free plan is what fell over on 4 Dec, and it has no daily backups. supabase.com/dashboard → organization **Tomer Tamir Machinery** → **Billing** → **Change subscription plan** → **Pro**. The organization's owner may have to do it.
- [ ] **Pit keys.** The Pit runs on demo data until these are in Supabase → **Edge Functions → Secrets**. Then tell Claude, to test on a real event.
  - `TBA_KEY`: thebluealliance.com → sign in → **Account** → **Read API Keys** → add one (description "Steamhub").
  - `NEXUS_KEY` (queue times and pit map; the Pit works without it): frc.nexus → sign in → **API** → request a key.
- [ ] **Google service account.** One key turns on two things: Steamhub events in Google Calendar, and Claude reading the prototype tests in Drive. Steps under "Google service account" below.
- [ ] **Leaked-password protection**: Supabase → Authentication → Sign In / Providers, one switch.

## Yoni: at the workshop

- [ ] **Create the Cloudflare tunnel** `files.steamhub1577.com → http://localhost:8787` (Zero Trust → Networks → Tunnels), then `cloudflared service install <token>` in an admin window. After that, test videos, full-quality originals and STEP files go to the PC. Details in SERVER.md.
- [ ] **Refresh Steamhub on the workshop and CNC PCs** (**Refresh** on the "New version" bar, or close and reopen).
- [ ] **Find the PC from 4 Dec and refresh it too.** A Windows computer in Chrome, signed in as profile `652e1c18-def3-4e0f-bed1-29a265a5e657` (Supabase → Table Editor → `profiles`, search the id). It reloaded everything about 25,000 times that morning.

## Yoni: with the team

- [ ] **Tell the leads about Changes.** Paste into the leads' chat:

  > הוספתי לסטימהאב את מה שתומר ביקש: **Changes**. צ'קליסט של שינויים קטנים לכל תת-מערכת וקבוצה, כמו "פלטה 3001 מ-5 מ"מ ל-3".
  > • נכנסים ל-Calendar, בוחרים את הקבוצה שלכם, ואז Changes
  > • **New review** לכל ביקורת (למשל CDR עם עומר), וכותבים תוך כדי. Enter מוסיף שורה חדשה. אפשר גם להדביק רשימה שלמה
  > • מסמנים V כשמסיימים, וזה מופיע לבד בעדכון היומי
  > • **Import meeting**: מעלים את סיכום הפגישה (קישור או קובץ docx) ו-Claude מחלק את השינויים לקבוצות. אתם בודקים הכל לפני שזה נשמר

- [ ] **Import one real meeting summary**, the first real test of Claude sorting changes. Any Changes list → **Import meeting** → a Docs link shared as "anyone with the link", a .docx or pasted text → check every line → **Save**. Tell Claude what it got wrong.
- [ ] **First real CAD upload:** upload an **assembly STEP** on a subsystem page, then check its **Screws** page.
- [ ] **Calculator drafts.** Anyone who sees "You're trying changes" at the top of the Calculator presses **Discard**. Their draft has the old motor numbers.
- [ ] **Calculator: the Scoring set is over budget**, about 104 A of 100 A. Move a mechanism out of Scoring, raise Max battery draw if 100 A was a guess, or accept it.
- [ ] **Copy the stock photos off Drive.** 80 pieces still show photos from Google Drive. Stock → **Stock photos** → **Copy from Drive**, once.
- [ ] **Try "Ask to join"** in a private window, to see what a new member sees.
- [ ] **Delete the prototype "TEST driller experiment (demo data)"** once you're done looking at the experiment page.

## Claude: say go

- [ ] **Try the 5 experiment tools** (`set_plan`, `set_parameter`, `add_tests`, `update_test`, `set_conclusion`) on the TEST prototype. They're live but **not tested**: a session only sees them if it starts after 22 December.
- [ ] **Try the drawing and stock tools on a real part**: `draw_part`, `reserve_stock`, `release_stock`. Never used on live data.
- [ ] **Pit on a real event**: real writes and live updates, once the keys are in.
- [ ] **Workshop tasks**: saving from the page was never checked in a browser.
- [ ] **106 leftover storage files** under `da7443ec-…` that no record points to. Look, then ask before deleting.
- [ ] **Backups**: does `backup.ps1` on the workshop PC also save the database and the files? Ask the workshop session.
- [ ] **SteamLab nightly recap**: check that the live version is the newest one, then add the Onshape CAD lines.
- [ ] **Database speed warnings** (23, none urgent): row rules that run again for every row, and doubled rules.

## Two weeks after kickoff

- [ ] **People → Sections used**: whole sections nobody opens.
- [ ] Remove the prototype blocks nobody uses.

## Other projects

- [ ] **TTM-Gym**: step 2 is half done and not committed. The weight box cuts off "kg/side", there's a white strip under the bottom panel, and editing or deleting a set and finishing a workout aren't checked.
- [ ] **TTM One** ([the artifact](https://claude.ai/artifact/TD5PzE8dAkuszKHJ73gM9B)): swipe to approve was never tried by hand, chart labels should go from 11 to 12 px, nothing is committed.
- [ ] **TTM-Design skill**: the PC has the newest one. The `TTM-Design.skill` package is old; upload a new one to claude.ai if you want it there.

## Steps for the keys

### Google service account

1. [ ] Same Cloud project: **IAM & Admin → Service accounts → Create**, then **Keys → Add key → JSON**. A file downloads.
2. [ ] Supabase → **Edge Functions → Secrets** → add `GOOGLE_SERVICE_ACCOUNT`, the whole JSON file as its value.
3. [ ] Google Calendar → the team calendar's settings → **Share with specific people** → the service account's email (in the JSON) with **Make changes to events**.
4. [ ] Steamhub → **Calendar → Import** → in the Google Calendar block, turn on sending to Google.
5. [ ] **Prototypes Drive (2026-12-16):** the team account opens the `22shooter_prototype` folder in Drive → **Share** → the service account's email as **Viewer**.

### Google Drive in Import meeting (optional)

Lets people pick the meeting doc straight from Drive, private docs too. In the Google Cloud project your Google sign-in uses (console.cloud.google.com):

1. [ ] **APIs & Services → Library**: enable **Google Picker API** and **Google Drive API**.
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

- [x] 2026-12-23 (not pushed): Stock → Export picks types, one Excel tab per type plus a Summary by size.
- [x] 2026-12-22: experiment tools deployed to Claude's connector, not tried yet.
- [x] 2026-12-22 (not pushed): diameter labels point at their own circles, long robot names fit the title block, 51 pages checked on phone and desktop in light and dark, guide pictures for Changes and Import meeting.
- [x] 2026-12-21 (not pushed): every single-choice picker slides. Calendar's sections stay chips, since you can pick several.
- [x] 2026-12-20: part nesting, clean DXF, experiment page (page not pushed).
- [x] 2026-12-16: Claude's connector sign-in is on.
