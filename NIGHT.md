# Night run on the workshop PC

For the Claude session on the workshop PC. Yoni starts it, checks it, and leaves. Nobody can touch the PC until morning.
Read ONSHAPE_HANDOFF.md first. Talk to Yoni in short plain sentences with no tables or symbols: he listens with text-to-speech.

## "Run the setup check"
Do these in order. After each one, say pass or what Yoni has to do. Fix what you can yourself.
1. `git pull` works, `git push --dry-run` works, Node is here, and `npm ci` and `node extension/dock/check/onshape.mjs` pass.
2. `npx supabase projects list` works. Without it, functions can't be deployed. The Steamhub connector answers `whoami`, and the Supabase connector answers.
3. Claude in Chrome answers. Open "extention test" in one tab. Onshape is signed in as Yoni, the dock shows, and it has the version in `extension/dock/manifest.json`. The extension must be loaded from this repo's `extension/dock`, or fixes won't reach it.
4. The document isn't open on another computer. A request could run there instead.
5. One question from the dock, then one edit and Undo. Compare with Onshape's API: 4 mm, 82,564 mm3, no errors, 115 parts, none suppressed.
6. Bump the extension's patch version. It has to load by itself in about a minute.
7. Power: `powercfg /query SCHEME_CURRENT SUB_SLEEP` shows sleep and hibernate off when plugged in. Look for a pending Windows restart and at active hours.
8. Make the restart task below, run it once, and see it start and stop by itself.
9. Leaving test: Yoni turns the monitor off by its button and touches nothing for 10 minutes. Do 3 requests in that time, with screenshots. All 3 have to work.
Then say "Ready to leave" or exactly what isn't ready. Never say ready when a step was skipped.

## Restarting after the 5-hour limit
A session that runs out of usage stops. So make a scheduled task in the Claude app on this PC, every hour from 23:00 to 08:00: "Read NIGHT.md and NIGHT_LOG.md in the Steamhub repo. If the last line in the log is less than 40 minutes old, another run is working: stop. Otherwise continue the night run." Not tested before 24 Dec 2026, so step 8 matters.

## The night
- Only the document "extention test". Never real robot CAD. Keep `ONLY_COPIES` on.
- One request at a time, from the dock, like a person. Know the right answer before sending. Check the result with Onshape's API, not from Claude's own report. Undo, and check that everything is back.
- Write each request in NIGHT_LOG.md with the time, what was asked, right or wrong, whether Undo was exact, seconds, and what was fixed. Add a line at least every 30 minutes.
- When something fails: find the cause, fix it, add a check to `check/onshape.mjs`, bump the version, and run the same request again.
- Screenshot before typing. Text typed outside the dock's box goes into Onshape as shortcuts.
- Commit after each fix. Push to `claude/affectionate-hypatia-ypxh1w`. Yoni decides about main in the morning.
- No database changes. The `mcp` function may be deployed only if Yoni said yes that evening.
- Onshape's full feature list: about 100 reads a day. Leave 20 for the morning.
- If Onshape, Chrome or Claude signs out: write it in the log, do what works without it, and never type a password.
- Yoni's own list comes first. Then sketches, holes, patterns, thickness, several edits in one, assemblies and mates, versions and compare, parts others made, unclear and impossible requests.

## Morning
Leave the document as it was. At the top of NIGHT_LOG.md write how many were right, how many Undos were exact, what's fixed, and what still fails.
