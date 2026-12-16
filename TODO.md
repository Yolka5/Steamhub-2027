# Steamhub to-do

Everything left for Yoni, with the steps. Written 2026-12-04. Tick items off here as they're done.

## Now

- [ ] **Turn on Claude's connector (2026-12-11).** ~~Supabase OAuth Server~~ done 2026-12-16. Left: push, then in Claude: Settings → Connectors → Add custom connector → `https://pzsxenrkaiolqulgxlcr.supabase.co/functions/v1/mcp`. Details in CLAUDE_IN_STEAMHUB.md.
- [ ] **At the workshop: create the Cloudflare tunnel** `files.steamhub1577.com → http://localhost:8787` (Zero Trust → Networks → Tunnels), then `cloudflared service install <token>` in an admin window. After that, test videos, full-quality originals and STEP files go to the PC. Details in SERVER.md.

- [ ] **Find the PC from 4 Dec and refresh it.** A Windows computer in Chrome, signed in as profile `652e1c18-def3-4e0f-bed1-29a265a5e657` (Supabase → Table Editor → `profiles`, search the id, to see whose it is). It reloaded everything about 25,000 times between 08:35 and 10:10 Israel time, which made the site slow. The fix is live (`sw/sw.js`, `src/lib/pwa.ts`), but each open window only gets it after **Refresh** on the "New version" bar, or closing and reopening Steamhub. Do that on the workshop and CNC PCs first.
- [ ] **Tell the leads about Changes.** Paste into the leads' chat:

  > הוספתי לסטימהאב את מה שתומר ביקש: **Changes**. צ'קליסט של שינויים קטנים לכל תת-מערכת וקבוצה, כמו "פלטה 3001 מ-5 מ"מ ל-3".
  > • נכנסים ל-Calendar, בוחרים את הקבוצה שלכם, ואז Changes
  > • **New review** לכל ביקורת (למשל CDR עם עומר), וכותבים תוך כדי. Enter מוסיף שורה חדשה. אפשר גם להדביק רשימה שלמה
  > • מסמנים V כשמסיימים, וזה מופיע לבד בעדכון היומי
  > • **Import meeting**: מעלים את סיכום הפגישה (קישור או קובץ docx) ו-Claude מחלק את השינויים לקבוצות. אתם בודקים הכל לפני שזה נשמר

- [ ] **Import one real meeting summary**, the first real test of Claude sorting changes. Calendar → a group → Changes → **Import meeting** → a Docs link shared as "anyone with the link", a .docx (File → Download → Microsoft Word) or pasted text → check every line, place anything under Not sure where → **Save**. Tell Claude what it got wrong.
- [ ] **Calculator drafts.** Anyone who sees "You're trying changes" at the top of the Calculator presses **Discard**. Their draft has the old motor numbers; Save to team robot would put them back.
- [ ] **Calculator: the Scoring set is over budget**, about 104 A of 100 A. Move a mechanism out of Scoring if it doesn't really run at the same time, raise Max battery draw if 100 A was a guess, or accept it.

- [ ] **Pit keys (2026-12-16).** The Pit is live on demo data; real events need two free keys. Add both in Supabase → **Edge Functions → Secrets**:
  - `TBA_KEY`: thebluealliance.com → sign in → **Account** → **Read API Keys** → add one (description "Steamhub").
  - `NEXUS_KEY` (queue times and pit map; the Pit works without it): frc.nexus → sign in → **API** → request a key.
  Then tell Claude, to test on a real event.

## Before kickoff (9 Jan 2027)

- [ ] **Upgrade Supabase to Pro** (about $25 a month). The free plan is what fell over on 4 Dec: small database, a disk budget that runs out under load, 1 GB of files, no daily backups, and it pauses after a week unused. supabase.com/dashboard → organization **Tomer Tamir Machinery** → **Billing** → **Change subscription plan** → **Pro**. The organization's owner may have to do it.
- [ ] **Copy the stock photos off Drive.** 80 pieces still show photos from Google Drive. Stock → **Stock photos** → **Copy from Drive**, once.
- [ ] **Test the bolt table and assembly guide** at the first real CAD upload: upload the **assembly STEP** on a subsystem page, then check its **Screws** page.

## Optional

### Google Drive in Import meeting

Lets people pick the meeting doc straight from Drive, private docs too. In the Google Cloud project your Google sign-in uses (console.cloud.google.com):

1. [ ] **APIs & Services → Library**: enable **Google Picker API** and **Google Drive API**.
2. [ ] **APIs & Services → Credentials → Create credentials → API key**. On the key: Application restrictions → **Websites**: `https://steamhub2027.vercel.app/*` and `http://localhost:5173/*`. API restrictions → **Google Picker API** only. Copy the key.
3. [ ] **Credentials** → the **OAuth 2.0 Client ID** Supabase uses for Google sign-in (the same Client ID as Supabase → Authentication → Providers → Google). **Authorized JavaScript origins**: add `https://steamhub2027.vercel.app` and `http://localhost:5173`. Save, copy the **Client ID**.
4. [ ] **Google Auth Platform** (OAuth consent screen) → **Data access** → **Add or remove scopes**: add `https://www.googleapis.com/auth/drive.file`. Non-sensitive, so Google doesn't review it.
5. [ ] **IAM & Admin → Settings**: copy the **Project number**.
6. [ ] **Vercel** → project **steamhub-2027** → **Settings → Environment Variables**, for Production and Preview:
   - `VITE_GOOGLE_CLIENT_ID` = the Client ID
   - `VITE_GOOGLE_API_KEY` = the API key
   - `VITE_GOOGLE_APP_ID` = the project number
7. [ ] **Deployments** → newest → **⋯ → Redeploy**. The keys reach the site only in a new build.
8. [ ] The same three lines in your local `.env`, if you run Steamhub on your laptop.

### Events made in Steamhub show up in Google Calendar

Google Calendar events already come into Steamhub every hour; events made in Steamhub don't go out.

1. [ ] Same Cloud project: **IAM & Admin → Service accounts → Create**, then **Keys → Add key → JSON**. A file downloads.
2. [ ] Supabase → **Edge Functions → Secrets** → add `GOOGLE_SERVICE_ACCOUNT`, the whole JSON file as its value.
3. [ ] Google Calendar → the team calendar's settings → **Share with specific people** → the service account's email (in the JSON) with **Make changes to events**.
4. [ ] Steamhub → **Calendar → Import** → in the Google Calendar block, turn on sending to Google.
5. [ ] **Prototypes Drive (2026-12-16):** the team account opens the `22shooter_prototype` folder in Drive → **Share** → the service account's email as **Viewer**.

## Two weeks after kickoff

- [ ] **People → Sections used**: whole sections nobody opens.
- [ ] Remove the prototype blocks nobody uses.

## Claude can do these, say go

- [ ] **Supabase security warnings**: internal functions callable over the API, four functions without a fixed search path. Leaked-password protection is a toggle you flip: Supabase → Authentication → Sign In / Providers.
- [ ] **Screenshots for the two new guide steps** (Changes and Import meeting).
