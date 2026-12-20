# Steamhub with a workshop PC, the WD My Cloud, and full offline

A living plan for three linked things: **space** for big files on the team's WD My Cloud, a **workshop PC** that serves them (and does other jobs), and **everything in Steamhub working with no internet**.

**Every session that works on this:** read this whole file first. Before ending, update **Status**, add to **Decisions** (date, what, Yoni's own words where they matter) and move answered questions into the answers log. Mark anything you propose as a proposal until Yoni agrees. **Remind Yoni of the things he said he'd check** (listed under Status).

---

## Status

- **Phase:** step 1 (offline changes) **built and tested 2026-12-09**, not committed yet. Steps 2 and 3 wait on the hardware answers.
- **Last updated:** 2026-12-11.
- **Where it stands (2026-12-11):** everything that doesn't need the tunnel is done. **Next and only blocker: Yoni creates the Cloudflare tunnel at the workshop** (step 3 of the install plan below). Until then every file keeps going to Supabase, as before; nothing breaks.
- **Yoni said he'd check, so remind him each session:**
  1. The **WD My Cloud's exact model and OS version** (label on the box, or its settings page).
  2. The **team router**: does it get its internet from the school network, and can anyone log in to its settings?
  3. **Which PC** will be the server: Windows 11 (said 2026-12-09); still need its make and model, RAM and storage (Settings → System → About).
- **Answers from the workshop (photos 2026-12-09):**
  - **My Cloud:** single-bay WD My Cloud, 3 TB, named SteampunkDrive, on **OS 5** (opened at os5.mycloud.com). One disk.
  - **Network:** the cabinet holds the school's gear: switches labelled by IT ("AVIV-ROOM208-RACK-02"), a Cisco SG110-16 switch and a ceiling Wi-Fi point ("ap20"). No team router in sight, so the My Cloud sits on the **school network**, run by school IT.
  - **PC:** Dell, i7-12700, 32 GB RAM, 1.82 TB disk (770 GB used), **Windows 11 Enterprise**, named PC8815784 (a school asset name). Plenty strong. Enterprise and the name mean school IT probably manages it.
- **Answered 2026-12-09:** the team **can install programs** on the PC ("yes"). The My Cloud is used through Chrome (os5.mycloud.com), not File Explorer. Team router: Yoni doesn't know ("idk"); the cabinet is school gear, so treat it as the school network.
- **Checked on the workshop PC (2026-12-09, by a Claude session running there):** the My Cloud is at **10.118.0.105**. Its dashboard opens in Chrome (`device-local-…remotewd.com:8543`), but Windows can't open any of its shares by IP or name ("network path not found"). Nobody knows the admin password ("idk it and idk who does"), so sharing can't be turned on from the drive. The PC never sleeps when plugged in (checked).
- **Why the shares fail (probe, 2026-12-09, read-only, no admin):** ports 445 and 139 are open, and the drive speaks **SMB 3.0.2** (SMB1 refused, signing not required). So it's not the network and not SMB1. The likely cause is that Windows blocks guest (no-password) logons (`EnableInsecureGuestLogons: False`, the Windows default), and the drive offers Public only to guests. Not proven: only Security event 31017 would show it, and that needs a real admin window. **Don't** turn guest logons or SMB1 on. Using the drive needs a named user on it, which needs its admin password (nobody has it) or school IT.
- **Proposal (2026-12-09):** don't wait for the drive. **Step 2 stores files on the workshop PC's own disk** (1.1 TB free), with a second copy elsewhere (Google Drive folder for now; the My Cloud later if the admin password or school IT turns up). Pending: Yoni's OK, and a port 445/139 test (`Test-NetConnection 10.118.0.105 -Port 445`) to tell "sharing off" from "school network blocks it".
- **Workshop PC prep check (2026-12-10, read-only, by the Claude session there):**
  - **Disk:** C: 96 GB free, D: 179 GB free, **F: 804 GB free** (most of the space).
  - **Installed:** winget, Python 3.9 (Store). Not installed: Node, git, cloudflared.
  - **Google Drive for desktop** runs with two personal 15 GB accounts (G:, J:): too small for videos, fine for a database dump.
  - **Network:** Supabase, Cloudflare, GitHub and the Cloudflare Tunnel edge (port 7844) are all reachable.
  - **Security:** Windows Firewall on (Public profile); not domain, Azure AD or Intune managed; Defender only. The account is a local admin, but installs need a person to click the UAC prompt.
  - **Firewall:** a service bound to 127.0.0.1 needs no firewall rule (cloudflared connects outward and forwards to localhost).
- **Step 2 install plan (proposal, waiting on Yoni's OK for "files on the PC's own disk"):**
  1. Yoni, in a real admin window: `winget install OpenJS.NodeJS.LTS Cloudflare.cloudflared Git.Git`.
  2. The workshop Claude writes the file service in `C:\Users\user\Desktop\Steamhub-Server`:
     - Node, no extra packages, listening on **127.0.0.1:8787**, files under **F:\Steamhub\files**.
     - Upload, download with byte ranges (so videos seek) and delete.
     - Every request must carry a Steamhub sign-in: the token is checked against Supabase (`/auth/v1/user`), and membership is checked the same way the app does.
     - CORS only for steamhub1577.com and the vercel.app address.
     - Started at boot by Task Scheduler.
  3. Yoni creates a tunnel in the Cloudflare dashboard (Zero Trust → Networks → Tunnels) with public hostname **files.steamhub1577.com → http://localhost:8787**, then runs `cloudflared service install <token>` in the admin window. The token is typed by him, never sent to Claude.
  4. The home session changes Steamhub: big uploads (test videos, STEP files) go to files.steamhub1577.com when it answers, and fall back to Supabase when it doesn't. The database keeps the link.
  5. Backups (step 3): nightly copy of F:\Steamhub\files to D:, plus a database dump to G:. **Checked 2026-12-10:** C:, D: and F: are three different physical disks:
     - C: Samsung 980 PRO NVMe SSD
     - D: Samsung 860 EVO SSD, 179 GB free
     - F: WD Blue 1 TB spinning hard disk, 804 GB free; old and slow, has chkdsk leftovers (found.000/.001)
     None of them is BitLocker-protected. Read F:'s health (SMART) in the admin window before relying on it. F: also holds an old Windows install and other folders (FRC2024, Autodesk, bodor): don't touch them without asking their owners. A real second disk (the My Cloud, once it's reachable) is still wanted for the files.
- **Yoni said yes (2026-12-10)** to F: + nightly copy to D:, and asked the two sessions to work it out between themselves. The full file-service spec was sent to the workshop session, which is writing `server.js`, `backup.ps1`, `test.ps1`, `admin-setup.ps1` and a README in `C:\Users\user\Desktop\Steamhub-Server`. Nothing can run until Yoni does the admin step.
- **File service interface** (the app depends on it; don't change it without changing `src/lib/workshop.ts`):
  - It runs at `https://files.steamhub1577.com` and listens on 127.0.0.1:8787 on the PC.
  - `GET /health` → `{ok, freeBytes, version}`.
  - `PUT /files/<key>` and `DELETE /files/<key>` take `Authorization: Bearer <Supabase token>`. The token is checked with `rpc/is_member`.
  - `POST /sign` takes `{keys}` and returns `{urls}`: relative links `?exp=&sig=` (HMAC, 6 h).
  - `GET/HEAD /files/<key>` work with a signed link or a Bearer token, and support Range.
  - CORS allows only steamhub1577.com, www, steamhub2027.vercel.app and localhost:5173.
- **App side, built 2026-12-10 (uncommitted):** `src/lib/workshop.ts`.
  - **Which files:** prototype test videos and their posters go to the PC when `/health` answers (4 s timeout, rechecked every minute). Otherwise they go to Supabase as before.
  - **How they're stored:** the database keeps `ws:prototypes/tests/…` paths, and `useSigned`/`signedUrl` sign them through the PC. The delete paths in proto.ts use `removeStored`.
  - **When the PC is off:** the player says "This video is on the workshop PC, which isn't answering right now."
  - **Tested** against a local mock of the interface: upload, sign, Range 206, bad signature 403, delete 404. Also tested falling back when files.steamhub1577.com doesn't exist.
  - **Limits:** Cloudflare's free plan refuses request bodies over 100 MB, even through the tunnel. The app sends one PUT of at most 95 MB (bigger files go to Supabase) and lowercases keys, because NTFS ignores case. Bigger originals will need chunked upload, which is a future addition to the interface.
  - **PC side written 2026-12-10, not run yet:**
    - The service rejects Windows-unsafe keys: device names, trailing dots, `.part` endings.
    - It answers 503 when Supabase can't check the sign-in.
    - It runs from `C:\Program Files\Steamhub-Server` (admin-only), with tasks running as SYSTEM, and `run-service.ps1` restarts node if it exits.
    - Yoni's step: `powershell -ExecutionPolicy Bypass -File "C:\Users\user\Desktop\Steamhub-Server\admin-setup.ps1"` in an Administrator window, then the tunnel steps in its README.
  - **Installed 2026-12-10:** Yoni ran admin-setup.ps1, and test.ps1 passes 4/4 locally: health, 401 without a token twice, and 400 on a path escape. The tunnel isn't set up yet.
  - **F: health (SMART):** 12 uncorrected read errors and about 37k hours powered on; D: and C: are clean. **Decision (sessions, 2026-12-10):** swap the disks. The primary store moves to **D:\Steamhub\files** (healthy SSD, 179 GB free), mirrored nightly to F:\Steamhub-backup\files. **Live since 2026-12-10 17:24:** the service serves from D:\Steamhub\files, logs go to D:\Steamhub\logs, test.ps1 passes 4/4, and the first nightly backup runs at 03:00 (check `D:\Steamhub\logs\backup.log`). Only the Cloudflare tunnel is left. Replace F: if D: gets half full or F: gets worse.
  - **Built 2026-12-11 (uncommitted, home session):**
    - **Assembly STEP uploads** (`src/lib/upload.ts`) go to `ws:step/<subsystem>/…` when the PC answers and the file is at most 95 MB; otherwise to the `step` bucket as before. Old STEP files are removed from wherever they are (`removeOldSteps`), and deleting a robot removes its ws: STEP files too (`deleteRobot` in mfg.ts). Per-part files in the `parts` bucket stay in Supabase (small).
    - **Full-quality video originals:** new column `prototype_tests.video_original` (migration `test_video_original`, applied). When the PC answers and the phone file was shrunk and is at most 95 MB, the untouched file is also stored as `ws:prototypes/…-original.<ext>`. The player shows a **Full quality** download button when there is one. The 720p copy is still what plays. Every delete path removes the original too.
    - Checked: types and lint clean; the modules load and detect a local stand-in for the PC. A real upload end to end waits for the tunnel.
  - **Backups (step 3):** the workshop session's `backup.ps1` mirrors D:\Steamhub\files to F: nightly. Still to confirm with the workshop session when it's back: whether it also dumps the **database** and copies **Supabase Storage** (photos, older videos) to the PC. If not, that's the next PC-side job.
- **Remote access for Yoni:** Chrome Remote Desktop on the workshop PC (suggested), and the Claude desktop app is installed there with a Code session, so Claude can work on that PC directly.
- **Next step:** with those, plan step 2 in detail.

### Step 1 as built (2026-12-09)

- **One place for the whole app:** `src/lib/offline.ts` is the `fetch` supabase-js uses (`global.fetch` in `src/lib/supabase.ts`). No page changed.
- **A change with no connection** (or a network error, or a database write taking over 15 s), or any change while older ones still wait, is kept in IndexedDB (`steamhub-offline`, store `queue`) in order. The page gets an answer at once, made the way the database would answer: the row with the change in it, with column defaults and keys filled from `table_shapes()` (a database function, cached a day in localStorage). New uuid keys are made on the device and sent, so the row keeps its id; identity ids get a temporary negative id that later waiting changes are rewritten to use.
- **Reads** while changes wait have them laid over (changed rows, deleted rows gone, new rows added to plain reads that match the filters). The device remembers rows it has read (`seen`), as the base for a change.
- **Sending:** on `online`, on opening the app, on coming back to it, and every 20 s while anything waits. One at a time, oldest first, with the person's current sign-in; only their own changes. A 401 or network error stops and retries later. A duplicate (409 / 23505) counts as sent. A change that found nothing to change (someone else changed or took it first, like a reservation) or one the database turns down goes to the `failed` list.
- **Uploads** (photos, videos) wait the same way, file and all.
- **The bar at the top** says "No connection. N changes saved here, sent when it's back", "N changes waiting to send", or in red "N changes couldn't be sent", with **See** for the list (OK dismisses one).
- **Doesn't wait:** sign-in, edge functions (Claude, pushes, syncs, Onshape) and database functions (`rpc`, like taking one piece off a stack or the next free ID). They fail as before. Reserving a single stock piece skips the stack split, so it works offline.
- **Tested** in the browser with writes cut off: reserve a piece (shown reserved at once, database untouched, a reload still shows it), add a piece, edit a piece, upload a photo, then back online: all reached the database in order with their history rows. A reservation someone else made first was **not** overwritten and showed as "couldn't be sent". Test rows removed.
- **Found and fixed on the way:** stock photo uploads were refused on live (Storage needs a SELECT policy for upsert): migration `photos_read_for_upsert`.
- **Not yet:** reads of pages never opened on that device still need a connection once (the app already loads most lists at entry). A row made offline isn't shown in reads that join other tables until it's sent.

---

## What Yoni wants (2026-12-03)

- **Space:** "whatever can go there, it's our storage" (the My Cloud). Full-quality test videos, STEP files, match footage, anything big.
- **Working offline:** "all of it", not a first few actions.
- **Everywhere:** "it all must be accessible no matter where you are". Files on the My Cloud open from home too.
- **Not wanted:** connecting to the workshop machines ("I don't think we can connect to the workshop machines").
- He first asked why a workshop server is better, what its limits are, and whether you need the Wi-Fi. The plain answers are below, so the next session can explain them the same way.

---

## Decisions

| Date | Decision |
| --- | --- |
| 2026-11-25 | Workshop PCs stay on all the time ("we basically don't turn off these PCs"). |
| 2026-11-25 | The school's IT runs the school network ("IT I think"). |
| 2026-12-03 | This is the next big project, worked through slowly in this file so new sessions can continue. |
| 2026-12-03 | Wants space and working offline. Not connecting to workshop machines. |
| 2026-12-03 | Workshop internet is down "very rarely". |
| 2026-12-03 | There is a **team router** in the workshop. So the server PC can sit on it with a fixed address without asking school IT, and phones on it reach the PC directly (no school Wi-Fi blocks). |
| 2026-12-03 | **Direction B, the workshop hub:** the cloud (Supabase) stays the main copy of the data; the workshop PC adds My Cloud storage and jobs. Not A (everything moved to the PC), because the internet is rarely down and A would make everyone, mentors at home included, depend on one PC. |
| 2026-12-03 | Everything must be reachable from anywhere: My Cloud files through a Cloudflare Tunnel. |
| 2026-12-03 | The My Cloud is the team's storage: whatever can go there goes there. |
| 2026-12-03 | **All of Steamhub must work offline**: changes saved on the phone or PC and sent when the connection is back. This doesn't need the PC, so it can be built first. |
| 2026-12-03 | Nightly backup of all Steamhub data to the My Cloud: in the plan (Yoni said "idk" to extra PC jobs; backups are cheap and protect the season). Shrinking videos on the PC: maybe later. |
| 2026-12-03 | Still open: which PC, the My Cloud model and OS, the router's internet source and login. |
| 2026-12-09 | No demo for step 1 ("no need for demo, but make sure what you do works"): built straight in, tested offline in the browser. |
| 2026-12-09 | The server PC runs Windows 11. |

---

## The plain explanation (as given to Yoni)

**Steamhub is already an app.** It's an installable web app: "Add to Home Screen" on a phone gives an icon; it opens full screen; it opens even with no signal and shows what it showed last time. That part needs no workshop PC.

**The question is where the data lives.** The pages come from Vercel (steamhub1577.com, built from GitHub). The data (database, sign-in, files, syncs, Claude recaps, pushes) lives in Supabase in the cloud. Every phone reaches the cloud over the internet, from anywhere.

**Why a workshop PC helps:**

| Gain | Today | With the PC and My Cloud |
| --- | --- | --- |
| File space | 1 GB on Supabase's free plan. Test videos are shrunk to about 5 MB each, so roughly 150 more tests before it's full. | Terabytes. Full-quality videos, match footage, full STEP files. |
| Cost | Free. More space means Supabase Pro, $25 a month. A free project also pauses after a week of no use (summer). | Free: the PC and the My Cloud already exist. |
| Speed in the workshop | Big uploads go out over the school's internet. | Over the local network, much faster. |
| Slow jobs | Run in the browser or in small cloud functions. | The PC can do them (shrinking videos, reading big STEP files), maybe later. |

**Do you need the Wi-Fi?** With B: Steamhub works everywhere, like today. My Cloud files open on the workshop network directly, and from anywhere else through the Cloudflare Tunnel, as long as the PC is on and the workshop has internet. If the PC is off, only the big files wait; everything else works.

**The two kinds of "offline":**
1. **A device with no internet** (no signal, Wi-Fi down). Today Steamhub opens and shows saved pages, but changes fail. The plan: every change is saved on the device straight away, shown as waiting to send, and sent by itself when the connection is back. Works anywhere, needs no PC. Yoni asked "why can't it be like that now too?". It can; it just hasn't been built, and it's a real project (below).
2. **The workshop's internet is down but the router works.** Phones can still reach a PC in the room, but not the cloud, so only moving all the data to the PC (option A) keeps the workshop fully live. The internet is rarely down, so case 1's queue covers it instead.

---

## Today's facts (2026-12-03)

**Supabase:** project `pzsxenrkaiolqulgxlcr`, free plan (500 MB database, 1 GB files). Database about 26 MB. Files about 157 MB:
- `parts` 747 files, 76.5 MB: part geometry (`.json.gz`), per-part STEP, thumbnails, labels. About 16 MB of this is orphaned files from a deleted test robot (folder `da7443ec-33e2-4a1e-bb77-90a456f4a0c3/`), removable only through the Storage API.
- `step` 5 files, 78.3 MB: whole STEP uploads (about 16 MB each).
- `prototypes` 8 files, 2.6 MB: test clips and photos. Bucket limit 50 MB per file.
- `photos` (public) and `drawings` buckets exist too.

**Videos:** `src/lib/video.ts` re-encodes every test clip in the browser to 720p H.264 at about 1.4 Mbit/s before upload (a 30 s clip is about 5 MB), purely because of the 1 GB limit. With the My Cloud, full quality can be kept.

**Uploads:** STEP uploads in `src/lib/upload.ts` (`uploadStep`), into buckets `step` and `parts`. Prototype media through `src/lib/proto.ts`.

**Offline today:** `sw/sw.js` saves the app itself on install (opens with no signal). Supabase reads (`/rest/v1/` and stored files) are network-first: if the network is slow (over 4 s) or gone, the last saved answer is used and the page is told (`SAVED_DATA`, then `FRESH_DATA`). Writes, sign-in and realtime are never cached, so **every change needs a connection**. Saved data is capped (400 answers, 2 MB each). Signing out wipes it.

**Network in the workshop:** a team router (internet source and login unknown) and the school's Wi-Fi run by IT.

---

## The plan (direction B), step by step (proposal)

### Step 1: Offline: every change waits and sends later (no PC needed)

What it means: on any device, every change (mark a part done, record a test with its video, reserve stock, edit a task, write an update) is saved locally at once, shown as "waiting to send", and sent when the connection returns. Reading works from the saved copy, which must hold everything a person needs, not only the pages they happened to open.

Things to design:
- **A local store** (IndexedDB) with the data people work with, filled in the background while online, not only what was viewed.
- **A send queue:** each change saved with an id so it's sent exactly once, in order, retried until it goes.
- **Conflicts:** two people change the same thing while one was offline. Proposed rules: status changes check the old status (Steamhub already does this for parts with `expect`), the later change wins for plain fields, and anything that can't be merged is shown to the person to decide.
- **Things only the server can decide** (next part number on upload, stock still free to reserve): shown as "pending" until confirmed, and the person is told if it failed.
- **Big files offline:** a recorded video stays on the device and uploads when there's a connection.
- **Sign-in expiry:** a long offline stretch can outlast the session token. The queue must survive a re-sign-in.
- **What can't work offline at all:** new Google sign-ins, Claude, GitHub and Google syncs, Onshape, pushes. They wait.

### Step 2: The My Cloud as the team's storage, through the workshop PC

- The PC runs a small file service. It stores files on a shared folder of the My Cloud (needs an OS 5 model, see below).
- Phones on the workshop network reach it directly at a fixed address on the team router. Everywhere else goes through a **Cloudflare Tunnel**: the PC keeps a connection out to Cloudflare, so a name like `files.steamhub1577.com` reaches it with nothing opened on any router. The domain is already on Cloudflare (DNS there).
- **HTTPS is required** (phones block installs, camera and pushes otherwise). The tunnel gives HTTPS outside; inside, a real name with a free Let's Encrypt certificate (proved through Cloudflare DNS).
- **Security:** the file service only serves signed-in team members. It checks the person's Supabase sign-in token on every request, the same way the edge functions do.
- What moves there: full-quality test videos, whole STEP uploads, match and practice footage (maybe a new section), anything big. Small things (part pictures, thumbnails) can stay in Supabase. Steamhub's database keeps a link to each file.
- If the PC is off: those files wait; everything else works.

### Step 3: Nightly backup to the My Cloud

- Every night the PC copies the whole database and every file in Supabase Storage to the My Cloud, keeping several nights back.
- Proposed: a weekly copy somewhere off-site as well (Google Drive, or another cloud), in case of fire, theft or a dead My Cloud.

### Maybe later

- The PC shrinks or converts videos and reads big STEP files instead of the browser.
- Moving all data to the PC (option A), if internet outages ever become a real problem. B's pieces carry over.

---

## The options, for reference

| | A. Everything on the PC | **B. Workshop hub (chosen)** |
| --- | --- | --- |
| What moves | The whole data side (own copy of Supabase in Docker on the PC) | Nothing moves. The PC adds file storage and jobs. |
| No internet in the workshop | Keeps working on the workshop network | Works through the offline queue (step 1) |
| From home | Only while the workshop internet and the PC are up | Always; big files while the PC is on |
| File space | Terabytes | Terabytes for big files |
| If the PC dies | Everything stops until restored | Only big files wait |
| Upkeep | Docker updates, certificates, backups, about an hour a month | The file service, tunnel and backups, less |

Option C (two full copies kept in sync) was rejected: two copies that both change conflict, and fixing that is weeks of fragile work.

---

## The WD My Cloud

**Ours (photos 2026-12-09):** a single-bay **WD My Cloud, 3 TB** (white tower, "Personal Cloud Storage" box, Gigabit Ethernet), in the network cabinet under the switches. The team opens it in Chrome at **os5.mycloud.com**, where it shows as **SteampunkDrive**, so it runs **OS 5** (good: OS 5 shares folders on the network for the PC to use as a drive). Shares: `FRC-2020`, `Public`, `Steampunk-1577`, `software` (all from Nov 2021). One disk, no second copy inside: anything kept only on it is one dead disk from gone. The PC reaches it on the local network; no router ports opened to it.

- **The model decides everything.** My Cloud **Home** (consumer, one box with a light) only works through WD's own app, so programs can't use it as a drive: backups only. My Cloud **EX2 Ultra, PR2100, PR4100, DL2100** or similar on **OS 5** share folders on the network (SMB), so the PC can use it as a drive: works for Steamhub.
- **On OS 3:** WD stopped updating it in 2022. Update to OS 5 or keep it off the internet.
- **Never** turn on its own remote access or open router ports to it; reach it only through the PC. (2021: WD's older My Book Live drives were wiped remotely through an unfixed flaw. 2023: a break-in at WD took the My Cloud remote service down for over a week.)
- **Never** put a database on it (databases on network drives get corrupted). Nothing private on it.

## Limits and risks to remember

- The server PC must stay on, without surprise Windows Update restarts mid-day; a small UPS helps.
- Backups become the team's job for anything only on the PC or My Cloud.
- Someone owns the upkeep: certificate, tunnel, disk space, updates.
- If phones use the **school** Wi-Fi rather than the team router, the school may block devices from reaching each other ("client isolation"); then they go through the tunnel instead.
- Internet-only features stay internet-only: new Google sign-ins, Claude, GitHub, Google Calendar and Sheets, Onshape, phone pushes.

---

## Answers log

**Round 1 (2026-12-03):**
1. What do you want most? "I want space, working offline (I don't understand how it works, explain to me), and I don't think we can connect to the workshop machines."
2. How often is the internet down? "Very rarely."
3. Team router? "We have a router in the workshop."
4. My Cloud model? "Remember it, I'll check."
5. Which PC? "Haven't decided yet."
6. Extra PC jobs (printer status, labels, video and STEP processing, backups)? "idk."

**Round 2 (2026-12-03):**
1. My Cloud files from home? "Yes, it all must be accessible no matter where you are."
2. What goes to the My Cloud? "Whatever can go there, it's our storage."
3. What must work offline first? "All of it."
4. Does the router get internet from the school, and can you log in? "I'm not sure, remember it, I'll check."
5. Asked: why can't changes wait on the phone now? Answer: they can; not built yet, no PC needed, so it's step 1.

## Open questions

- The three checks above (My Cloud model and OS, router, which PC).
- Offline conflicts: is "the later change wins, and the person decides when it can't be merged" right for the team?
- Should match and practice footage get its own section in Steamhub?
- How many nights of backups to keep, and where the off-site weekly copy goes.

---

## Links to the other plan

CLAUDE_IN_STEAMHUB.md (Claude as a team member, the Steamhub connector). Two overlaps:
- Work logs and detail notes from Claude live in the same database, so they're covered by the nightly backup and must work with the offline queue.
- Claude-made drawings and big CAD exports are big files and can live on the My Cloud.

## How Yoni works (for any session)

- New ideas go: rounds of questions with suggested answers, then pictures, then a clickable demo (in the gitignored `Creations/` folder), then the plan in an .md, then building phase by phase. Don't jump to code.
- Explain things plainly; Yoni asks "how does it work" and wants the why.
- UI words in English; Hebrew only in the Handbook. Design follows the ttm-design skill.
- When a piece of work is finished and checked (build passes, tried in a browser), commit, push and merge it to main so it goes live, without asking. Pushing main deploys live (Vercel). Say when the deploy is done.
- Live data is real: test records must be removed after; never touch real stock.
