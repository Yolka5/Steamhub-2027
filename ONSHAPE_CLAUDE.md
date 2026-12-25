# Claude working in Onshape

How Claude sees and edits the team's CAD through the Steamhub connector. Researched 2026-12-24. ONSHAPE.md is the other half: Steamhub's own read-only sync. CLAUDE_IN_STEAMHUB.md is the big picture.

## Status

- **Phase:** the real dock and Claude's tools are **live since 24 Dec**. The dock's edits were checked on the real "extention test", but no request has gone from the dock through Claude yet. **Taking over? Read ONSHAPE_HANDOFF.md first.**
- **Waiting on Yoni:** a copied test document with 2-3 saved versions. The Enterprise account isn't needed for the extension, only later if an API key gets added as backup.
- **To do for Claude at "go":** the small test extension, and a question for Yoni to send Onshape.

**Changed on 25 Dec: the dock checks the CAD, it doesn't make it. See the top of ONSHAPE_HANDOFF.md. What's below about Claude changing CAD is switched off.**

## What Yoni wants

1. Claude sees the CAD and suggests improvements, based on how the team works.
2. Click something, say "make this a countersunk M5", go to the bathroom. Claude chamfers the plate and adds the screw.
3. Real version names and descriptions instead of v1, v2, v3, written from what changed.
4. Everything lands in Steamhub too: notes on the part, the work log, the website.
5. It all works **from the regular Claude chat**, connected to the Steamhub MCP. No separate app or separate Claude.

## The design

```
the ask:   dock in the Onshape tab ──► Claude (a new chat starts on your account)
the work:  Claude ──► Steamhub tools (MCP) ──► extension in the tab ──► Onshape
backup:    Claude ──► Steamhub tools (MCP) ──► API key ──► Onshape     Chrome closed
```

- **The ask goes straight to Claude**, not through Steamhub (Yoni, 2026-12-24). An MCP can't send anything to Claude; Claude calls it.
- **The work goes through Steamhub**, because a Claude in the cloud can only act through its tools and can't reach into someone's Chrome. The extension listens to Steamhub for edits meant for its tab.
- **Claude does the thinking**, Steamhub connects, the extension is only the eyes and hands.
- **The extension** answers "what is selected?" and makes the edits with the login of the person whose Chrome it is.
- **The API key** is the backup when Chrome is closed. It can't see a selection.
- **Same tools either way.** Claude calls one tool, and Steamhub picks the route.
- **One tool per job, not per click.** One "countersink" tool instead of 10 small steps. That's where the speed comes from.

### One edit, start to finish

The menu is the **dock** from TTM design: a small floating bar at the bottom with a "Describe a change" box above it.

1. Press select on the dock, then click a hole, face or part in Onshape.
2. Type "make this a countersunk M5" and send.
3. The extension starts Claude and hands it everything: what was clicked, the request, the document.
4. Claude checks the team's CAD rules, and says no when it doesn't fit (an M5 countersunk head is about 3 mm deep, so a 3 mm plate is a no).
5. Claude calls the edit tool in Steamhub. Steamhub saves the way back, and the extension makes the edit in the tab.
6. Claude checks that nothing broke and logs it on the part. The dock shows a picture, **Keep**, **Undo** and **Open chat**.

Typing in the regular Claude chat uses the same tools, and there Claude asks Steamhub what is selected.

### How the dock starts Claude

One saved task in the person's Claude account ([scheduled tasks](https://code.claude.com/docs/en/routines), API trigger). It has a private address and token. The extension calls it with the request as `text`, and gets back a link to the new chat.

- The token stays in the extension on that person's PC. They paste it there themselves: never in chat, never in this repo.
- The saved instruction has to say that the text is the job to do, or Claude treats it as plain information.
- Every start is a new chat. **Follow-ups (proposal, not tested):** after a job, Claude calls a Steamhub tool that waits for the next one, so the dock can pass a follow-up to the same chat. One chat per document, it ends after about 10 quiet minutes, and the dock has a **New chat** button. A new chat reads the edit log to catch up.
- It uses the person's plan, 30 starts an hour, and it's a preview feature.
- Checked 2026-12-24 with a fake token: the address answers a call marked as coming from a Chrome or Firefox extension like any other ("invalid token"). It has no support for calls from a web page, so the extension's background script makes the call, not the dock itself.
- To test: a real start, and how long Claude takes to begin.
- The task has the Steamhub connector only, and a tiny empty private repo instead of this one, so it starts fast and can't touch Steamhub's code.
- For teammates: each needs their own task and token, or Steamhub runs Claude for about $0.15-0.50 an edit (estimate).

## Decisions

| Date | Decision | State |
| --- | --- | --- |
| 2026-12-24 | Claude may edit CAD, under the safety rules below. Replaces "read only" for Claude, not for Steamhub's own sync. | Agreed |
| 2026-12-24 | One shared key from the Enterprise account for the API route. | Agreed |
| 2026-12-24 | Onshape's own MCP servers are "off the table": early access, they use API calls, and no feature tree or assembly editing was found. | Agreed |
| 2026-12-24 | The changes work through the regular Claude, connected to the Steamhub MCP. | Agreed |
| 2026-12-24 | The mentor's extension and ours: whichever works better gets used. | Agreed |
| 2026-12-24 | The extension is the main way in, the API key is the backup. | Yoni asked for the extension, waiting for go |
| 2026-12-24 | The dock inside Onshape is what Yoni wants, so it comes first. The regular chat uses the same tools. | Yoni asked for it |
| 2026-12-24 | The dock sends the job straight to Claude, not through Steamhub. | Yoni's call |
| 2026-12-24 | Only Yoni uses it at first. | Proposal |

## Safety rules (agreed)

- Claude's features get a clear name, like "Claude: M5 countersink".
- It saves the restore point first, checks the result and shows a picture.
- Big jobs go on a branch that a person merges.
- It never touches a released part without asking.
- Every change is logged on the part in Steamhub.
- Still true from 2026-12-03: the lead approves Claude's CAD changes, fast, in one tap.

## Extension or API key

| | API key | Extension |
| --- | --- | --- |
| Read features, sizes, materials, weight | Yes | Yes |
| Edit a part (countersink, hole size, thickness) | Yes | Yes |
| Know what is selected | **No** | **Yes** |
| Works with the PC off | **Yes** | No, needs Chrome open and signed in to Onshape |
| Yearly call limit | Yes | None expected, to test |
| Compare versions | Parts only, assemblies need our own comparison | Same |
| Rename an old version | Probably, to test | Same |
| Add a standard screw and mate it | Looks possible, to test | Same, and FRCShaper does it through the page |
| Can break | Rarely | When Onshape updates its page |
| Onshape's rules | Official | To check |

**The API is not faster.** Both routes use the same Onshape API; the extension just sends the requests from inside the tab. Guesses for one countersink: 20-60 s of Claude thinking, 5-15 s of Onshape, and 2-5 s more through the extension.

### The call limit

- Education Enterprise 10,000 a year for the whole enterprise. Student and Educator plans 2,500.
- A guess of 8-15 calls per edit makes 10,000 calls about 650-1,250 edits. Twenty edits a day for 8 weeks is 1,120, so it could run out.
- Onshape says calls made through a normal login don't count, only API keys and OAuth. Whether that covers an extension is a test.
- **Steamhub's counter sees only its own calls.** Onshape's real number is in the account's Developer settings and can be a lot higher, so Steamhub's safety stop doesn't protect against other apps on the same account.

## What could go wrong

- **Onshape's rules.** Check with Onshape how they apply to an extension before going past the test. Ask Yoni for the details, they're left out here because this repo is public.
- **Reading the selection** uses hidden parts of Onshape's page, so an update can break it mid-season. Backup: pin an Onshape comment on the hole. The API can read which geometry a comment is pinned to, reply and resolve it (not tested).
- **Assemblies.** The extension we studied is built for single parts.
- **Two hands on one part.** Don't edit a part while Claude is working on it.
- **Undo.** Ctrl+Z may not undo Claude's edits, so we need our own Undo.
- **Approvals.** Claude may stop to ask before using a tool. For jobs done while away, the edit tools need to be set to always allow in Claude.
- **Claude doesn't know how the team CADs.** Steamhub has no article on screws, hole sizes, naming or versions. `design-lessons` says #10-32 for almost everything, which doesn't match "M5".

## Chrome and Firefox (proposal)

One codebase for both. Edge and Opera take the Chrome one.

| | Chrome | Firefox |
| --- | --- | --- |
| Works from | 111 | 128 (reading the selection needs `world: "MAIN"`) |
| Background script | `service_worker` | `scripts`; the manifest can list both |
| Installing for ourselves | Load the folder once, it stays | A test install disappears on restart, so Mozilla has to sign it: free, not public, automatic check that can take up to 24 hours |
| Updates | Replace the folder and press reload | A new signed file each time, can update itself |

The differences are small. The extra work is signing and testing everything twice, so Firefox comes last.

## How it gets built (agreed)

1. **The extension**, new folder `extension/`. The dock (TTM design), reading the selection, making the edits, starting Claude. No keys in the code.
2. **Signing in to Steamhub**: the extension uses the same "Allow" page Claude's connector uses.
3. **One new table, `cad_jobs`**: every edit Claude asks for, who asked, what changed, the way back and the result. Each person sees and runs only their own.
4. **New connector tools**: look at the selection or part (with a picture), make an edit, undo, read versions, rename versions. An edit tool waits for the extension's answer, so Claude knows if it worked.
5. **The extension does only what's on its list** (add, change or delete a feature, rename a version, read) and only in the document the job is about.
6. **No new version for every edit.** That would fill the version list we want to clean. Steamhub remembers the exact point in Onshape's history instead, and Undo removes only what Claude did, so other people's work since then stays.

## Work plan

Direction approved by Yoni 2026-12-24 ("the plan is good... first is a demo, then we start working on the real extension"). Yoni's target is **everything by Sunday, 27 Dec 2026**, which replaces the dates below. The checks stay. Kickoff is 9 Jan 2027.

### 1. Demo of the dock (target 25 Dec)
- [x] Claude: a clickable page with a fake Onshape part, using the TTM design dock. Nothing real is connected.
- [x] It shows: selecting one or several things, typing a change, Working, a question when a rule breaks, the picture with Keep and Undo, a follow-up, New chat, Jobs, Versions, and an error when Claude doesn't start.
- [x] Yoni: try it and say what to change. Approved 24 Dec, the solid orange one.
- **Done when** Yoni says the dock is right.

### 2. Test extension on a copied document (target 29 Dec)
- [ ] Yoni: the copied document's link, with 2-3 saved versions.
- [ ] Yoni: load the extension in Chrome, signed in with the personal account.
- [ ] Yoni: send Onshape the question about extensions. Claude writes it.
- [x] Claude: the smallest extension that can answer these (`extension/test-panel/`, only run against a made-up Onshape so far; mating isn't in it):
  - [x] The selection reads right: hole, face, feature, sketch, part in an assembly. **Yes** (24 Dec). A face's id comes in `selectionId`, `deterministicId` is empty, and types are numbers. The dock is fixed for it. An edge works too, a hole's wall wasn't clicked.
  - [ ] 20 calls don't move Onshape's own counter.
  - [x] A feature goes in, and Undo takes out only that feature. **Yes**, a chamfer on a hole.
  - [x] A sketch dimension changes. **Yes**, 5 mm to 5.5 mm and back exactly.
  - [x] An old version gets a new name and description. **Yes**, and back.
  - [ ] A screw from Onshape's library goes into an assembly (**yes**, an M5, and out again) and gets mated (not started).
  - [x] A part from another document goes in and out again. **Yes**, a #10-32 screw already used in the assembly. Not mated.
  - [ ] A comment pinned on a hole tells the API which hole.
- **Done when** every line has a yes or a no. **Stop and rethink if** the selection isn't reliable or the calls count.

### 3. Starting Claude and passing work back (target 2 Jan)
- [ ] (built, waits for the yes) Claude: the `cad_jobs` table and the first connector tools (look, edit, undo, wait for the next job). Yoni says yes before the database or the live connector changes.
- [ ] (built, never tried on the live sign-in) Claude: the extension signs in to Steamhub.
- [ ] Yoni: make the saved task in Claude with the Steamhub connector only and a tiny empty private repo, and paste its address and token into the extension.
- [ ] Test: how long a start takes, a follow-up in the same chat, New chat, and a request from the regular Claude app.
- **Done when** a request typed in Onshape changes the copied document and the result comes back. If waiting for follow-ups doesn't work, every request is a new chat that reads the edit log.

### 4. CAD rules (target 5 Jan, can run beside step 3)
- [ ] Rules are what we normally do, not laws: Claude uses them to know what to ask about.
- [ ] Claude interviews Yoni: screws, clearance holes, countersinks, plate thicknesses, edge distances, bearings, naming, versions.
- [ ] Yoni reads the text before it's saved in Steamhub.
- [x] Settle the "#10-32 for almost everything" line in `design-lessons`. Yoni, 24 Dec: #10-32 only for the end screws of shafts by the bearings, everything else by space and force. It's in `reviewing-cad`, which wins. `design-lessons` itself still has the old line.
- [ ] Claude looks before it asks: a motor's own threads are in its CAD or data, so that's never a question.
- **Done when** the article is live and Claude opens it by itself before an edit.

### 4b. Remembering answers (approved by Yoni 24 Dec, built in step 3)

Yoni sees the exact database change before it goes live.

How Claude reviews is in the Steamhub article `reviewing-cad` (saved 24 Dec). It will change a lot while we test. Update it with `save_knowledge`, and show Yoni the text first.

What Yoni said on 24 Dec:
- Only the subsystem's lead CADs that subsystem, so the lead is the person.
- Everyone uses the same Chrome profile, so one Claude account, but each person signs in to their own Onshape.
- Folders: V1 and V2 are separate folders, with a folder per subsystem inside, and 3 to 5 documents with many Part Studios in each.
- A part used in two subsystems is just one part. Changing it changes both, no question needed.
- Keep today's sync, and also sync when someone opens a document or starts talking to the dock.

The idea:
- One table, no MD files. A row is one answer: robot, subsystem, document, part, feature, what was asked, the reason, the lead, the date, and what the feature looked like then.
- Before a pass, Claude loads the rows for what's open. It asks again only if that feature changed.
- The place comes from the document's folder. A subsystem's folder gets linked once and covers every document in it. If the folder can't be read, link each document the first time it's opened.
- The person comes from the Onshape account that's signed in (`GET /users/sessioninfo`), matched to the Steamhub account connected to it. `onshape_accounts` only keeps the Onshape name today, so save the Onshape user id too.
- The folder's id is `parentId` in `GET /documents/{did}`. **No confirmed way to read the folder's name or the folder above it**, so test that in step 2.
- Opening a document checks for changes and syncs only if there are some. A check is 1 API call and a full sync about 6. If step 2 shows that calls from the tab don't count, do it from the tab.

### 5. The real dock in Chrome (first version before kickoff, 9 Jan)
- [x] The approved demo becomes the real dock (`extension/dock/`).
- [ ] General tools: read, add, change and delete any feature. One-step tools: hole size, countersink, thickness, material.
- [ ] Safety: clear names on Claude's features, a check after each edit, a picture, Keep and Undo, a question before touching a released part, a log on the part.
- [ ] 20 different requests on copies, written down with what worked and what didn't.
- **Done when** at least 18 of 20 are right and Undo works in all 20. Only then real robot CAD, one part first.

### 6. Versions (after kickoff)
- [ ] Read what changed between versions, propose names and descriptions, Yoni approves the list, then rename.
- **Done when** one real document is cleaned up.

### 7. Suggestions (after kickoff)
- [ ] "Look at this part": checked against the CAD rules, with a list of what to improve and why. Pick a line and Claude does it.

### 8. Screws and FRCDesignLib in assemblies
- [ ] M2 to M6 and #10-32 from Onshape's library, the right length, mated. Parts from FRCDesignLib.

### 9. The team
- [ ] Each person's own sign-in and Claude task, or Steamhub pays for Claude. The lead approves with one tap.

### 10. Firefox, for Yoni
- [ ] Same extension, signed by Mozilla and tested.

**If time runs short before kickoff:** steps 1 to 4 first. A half-tested dock doesn't touch real CAD during the season.

## Open questions

Answered by Yoni, 2026-12-24:
- Holes: **sketch and extrude**.
- Countersinks were only an example: Claude **"needs to know everything"**, so general tools for any feature, plus one-step tools for common jobs.
- Screws: **all M sizes up to M6, sometimes #10-32**, from **Onshape's own library** (standard content).
- FRCDesignLib is used too, and Claude has to be able to take things from it (to test).
- When something doesn't fit the rules: **stop and ask in the dock**.
- Firefox is only for Yoni, so it comes **last**.
- A demo first, then the real extension (this replaced "no need" from earlier the same day).

The rest:
- [ ] Enterprise account: plan name, yearly call limit, web address, who's the admin.
- [ ] Does the Enterprise account have edit access to the robot folders? The team documents belong to people, not to a company.
- [ ] Copied test document. As far as we know a copy doesn't bring old versions along, so make 2-3 changes and save a version after each.
- [ ] Onshape's answer about extensions.
- [ ] The mentor's extension: what it does today, and will he share it.
- [ ] How do Undo and "restore version" behave when someone else edits at the same time?

## For the session that builds it

**Steamhub today**
- `supabase/functions/onshape/index.ts` calls `https://cad.onshape.com/api/v10` only. An Enterprise account usually has its own address, so the host has to become a setting per key.
- `WARN_AT` 2000 and `STOP_AT` 2400 are the same for every key. They have to be per key.
- `connect` replaces the person's old key, so the Enterprise key needs its own place before anyone pastes it.
- Keys go in through Steamhub's Connect Onshape form, never through chat.
- Edge functions stop at 150 s, so a long job needs a row in a jobs table, not one open request.

**Onshape endpoints** (from Onshape's API spec 1.216, not called yet)

| Job | Endpoint |
| --- | --- |
| Compare two versions of a part studio | `GET /partstudios/d/{did}/{wvm}/{wvmid}/e/{eid}/compare` with `versionId`, `workspaceId` or `microversionId` |
| Who changed what, when | `GET /documents/d/{did}/{wm}/{wmid}/documenthistory` |
| List or create versions | `GET` / `POST /documents/d/{did}/versions` |
| Rename a version (to test) | `POST /metadata/d/{did}/v/{vid}`; read it first for the property ids |
| Restore | `POST /documents/{did}/w/{wid}/restore/{vm}/{vmid}` |
| Add, change, delete a feature | `/partstudios/d/{did}/w/{wid}/e/{eid}/features` and `.../features/featureid/{fid}` |
| Insert into an assembly | `POST /assemblies/d/{did}/w/{wid}/e/{eid}/instances` (document, version, element, part, configuration) |
| Mates | `POST /assemblies/d/{did}/{wvm}/{wvmid}/e/{eid}/features` |
| Find standard screws | `GET /standardcontent/list` |
| Comments pinned to geometry | `GET /comments`, fields `elementQuery`, `elementOccurrences`, `elementFeature` |
| Know about a new version (doesn't use calls) | Webhook `onshape.model.lifecycle.createversion` |

**Example to learn from:** [onshape-cadscript](https://github.com/ricokahler/onshape-cadscript) 0.1.5, read but never run.
- A content script on `cad.onshape.com` calls `fetch('/api/v15...')` with `credentials: 'include'` and sends the `XSRF-TOKEN` cookie back as the `X-XSRF-TOKEN` header.
- A second script in the page's own world reads the selection from Onshape's Angular `SelectionService` (`getCurrentSelections()`): type, name, feature ids, deterministic id.
- It only runs on `cad.onshape.com`. Ours also has to match the Enterprise address.

**Watch out**
- Some open source Onshape tools default to inches. Send millimetres with the unit written out.
- Claude in Chrome can't take tools from another extension (Anthropic closed that request as not planned), so ours talks to Steamhub, not to Claude in Chrome.

## Sources

- [Onshape API limits](https://onshape-public.github.io/docs/auth/limits/) and [education plans](https://www.onshape.com/en/education/plans)
- [FRCShaper](https://www.frcshaper.org/)
- [Claude scheduled tasks, starting one by API](https://code.claude.com/docs/en/routines)
- [Claude in Chrome](https://support.claude.com/en/articles/12012173)

Onshape's pages were read through search results, because this session couldn't open them. Check the limits at the source before relying on them.
