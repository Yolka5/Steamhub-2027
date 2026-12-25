# Night run on Yoni's PC (24 to 25 Dec 2026)

**This run did not happen.** What was done instead is in NIGHT_LOG.md, and where it stands is in ONSHAPE_HANDOFF.md.

It runs on Yoni's home PC, not the workshop one. Nobody can touch it until morning.
Read ONSHAPE_HANDOFF.md first. Talk to Yoni in short plain sentences with no tables or symbols: he listens with text-to-speech.

## Starting and restarting
A session that runs out of usage stops. The scheduled task "steamhub-night-run" starts a new one every hour at about :50, from 22:50 to 08:50.
1. Look at the last line of NIGHT_LOG.md. If it's less than 25 minutes old, another session is working: stop, change nothing.
2. Otherwise add a line "HH:MM session started" at once, so no other one starts. Then go on from the log. First put the document back if the last session stopped in the middle: Undo from the dock's jobs list.
3. Chrome tools: load `browser_batch`, `computer`, `javascript_tool`, `navigate`, `tabs_context_mcp` with ToolSearch, and open a new tab. If Chrome doesn't answer, write it in the log and work on code and checks.
4. After 09:00 on 25 Dec, or on any other day: switch the scheduled task off and stop.

Test document: https://cad.onshape.com/documents/6a6b779a36db13d6507ff1f9/w/cfd1194e2f023f9c138e1b60/e/2f794152e9573685441aef07 (assembly tab: cc71654a2355d7de2eda02ad)
Clean state: features Sketch 1 and Extrude 1, 82,564 mm3, Aluminum 6061, no errors, 115 parts and none off, 17 mates.

## The night
- Only the document "extention test". Never real robot CAD. Keep `ONLY_COPIES` on.
- One request at a time, from the dock, like a person. Know the right answer before sending. Check the result with Onshape's API, not from Claude's own report. Undo, and check that everything is back.
- Write each request in NIGHT_LOG.md with the time, what was asked, right or wrong, whether Undo was exact, seconds, and what was fixed. Add a line at least every 15 minutes.
- When something fails: find the cause, fix it, add a check to `check/onshape.mjs`, bump the version, and run the same request again.
- Screenshot before typing. Text typed outside the dock's box goes into Onshape as shortcuts.
- Commit after each fix. Push to `claude/affectionate-hypatia-ypxh1w`. Yoni decides about main in the morning.
- Yoni said yes (24 Dec, evening): fix bugs in the live `mcp` function right away and deploy it. Database migrations still wait for him.
- The dock only takes real clicks, from `computer`. In the dock's box, check the focus before typing. Volume and mass come from `/api/v15/partstudios/.../massproperties`.
- After a new extension version: wait a minute, then reload the Onshape tab.
- Onshape's full feature list: about 100 reads a day. Leave 20 for the morning.
- If Onshape, Chrome or Claude signs out: write it in the log, do what works without it, and never type a password.
- Yoni's own list comes first. Then sketches, holes, patterns, thickness, several edits in one, assemblies and mates, versions and compare, parts others made, unclear and impossible requests.

## Morning
Leave the document as it was. At the top of NIGHT_LOG.md write how many were right, how many Undos were exact, what's fixed, and what still fails.
