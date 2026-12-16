# Prototypes and the team Drive

Yoni asked for this on 2026-12-04: the team films prototype tests, keeps the videos in the team's Google Drive and has Claude analyze them there. The Prototypes section should be rebuilt around that, and made as easy as possible for the team. This file is the living plan. Read PROTOTYPES.md for what the section already does.

**Every session that works on this:** read this file first. Update **Status**, add to **Decisions** (date, what, Yoni's own words where they matter) and move answered questions into the answers log. Anything you propose stays marked as a proposal until Yoni agrees.

## Status

- **Phase:** partly answered 2026-12-16. Nothing built.
- **Built 2026-12-16 (committed, edge function not deployed yet):** three connector tools in `supabase/functions/mcp/index.ts`:
  - `drive_tests`: with no folder, the folders shared with the service account; with a folder (link, id or name), each version folder (its path holds the settings) and each shot's video, graph and spread files by shot number, plus docs. It merges the videos/graphs/spread subfolders into their version and walks 4 levels deep (for speed folders like "35rps").
  - `drive_files`: up to 8 files by id. Pictures come back as images (up to 3.5 MB each), Google Docs and Sheets as text, videos as "can't be read".
  - `save_conclusions`: puts Claude's conclusions on the Steamhub prototype as a notes block titled "Claude: …". No database change was needed.
  - Read-only Drive access (`drive.readonly`), as the service account.
- **Next step:** the team grabs the service account key and shares the folder (TODO.md), Yoni sets the secret, then deploy `mcp` and test on `22shooter_prototype`.

## What Yoni asked for (2026-12-04, his words, shortened)

"Find a way to sync all of the prototypes stuff to Google Drive. We have a bunch of videos for prototypes, stored in the team's Google Drive, and we use Claude to analyze it there. The prototype section needs to be built around that and improved around that. And we need to talk about our approach, how it will look, and how I can make this work so it's the easiest it can be for the team to use."

## What's there today (looked at 2026-12-04)

### In Drive
- Folder **22shooter_prototype** (owner: the team's Google account; shared with Yoni, who can't edit). Started 29 Nov, last change 3 Dec. No documents or sheets in it: Claude's analysis isn't saved there.
- One folder per version, its name holds the settings: "v1 20mm compression with hard black compliant wheels", "v1.1 with 20mm compression and top soft green compliant wheel", v1.2 (40 mm, green), v1.3 (60 mm, green), v1.4 (60 mm, red), v1.5 (40 mm, red), "v1.6 Compliant Red, 20mm compression", v1.7.
- Inside: sometimes a speed folder ("35rps"), then **videos**, **graphs**, **spread**. Files are numbered per shot: Video44.mp4, Graph44.jpeg, spreadtest44.jpeg, plus one picture of a whole run ("spreadtest41-48.jpeg"). Videos are short, 1 to 2.7 MB each. Some files are uploaded by a student's own account, most by the team account.
- About 40 shots so far (numbers 36 to 79).

### In Steamhub
- PROTOTYPES.md (built 2026-11-07) already models this: a prototype, its tests, each test = videos + parameter values + result. Parameter library with compliant wheel colours, compression, RPS.
- But it's barely used: 3 prototypes, 2 tests, the last on 15 Nov. The shooter testing went to Drive instead. So the Steamhub flow lost to "film on the phone, drop it in Drive", and the new design should start from that.

### What Steamhub can reach
- Drive: needs Google access from the server. The Google Calendar push already plans a service account (Supabase secret `GOOGLE_SERVICE_ACCOUNT`, still waiting on the key). The same account, given read access to the team's prototypes folder, could read Drive.
- Claude can't take a video file directly. Steamhub would send frames (taken in the browser or on a server) plus the graph and spread pictures.

## Round 1 questions (sent 2026-12-04)

1. Which is the home: Drive stays where the team puts files, and Steamhub reads it (proposal, nothing changes for the team), or Steamhub becomes where they film and it copies to Drive?
2. What does Claude do with the files today? Which questions do you ask it (which version shoots best, spread size, consistency, RPS drop?), and where does the answer end up? A pasted chat would help most.
3. What are the Graph and spread pictures: graph from which tool (Phoenix Tuner, AdvantageScope?), and is spread a photo of where the balls landed?
4. The settings live in folder names. Read them from the names (Claude can), and give the team a fixed naming pattern from now on?
5. Who does it: the students at the test on a phone, or one person sorting it later on a computer? And can the team account share the prototypes folder with Steamhub's Google service account?

## Decisions

- 2026-12-16: **Drive stays the home.** The team keeps putting files in Drive; Steamhub only reads it. Yoni: "yes, idk how else".
- 2026-12-16: **The analysis happens in Claude, through the connector.** Yoni: "we do a bunch of tests, and we give Claude all of them and say, okay, look, here's what we changed in each video... give us all of the graphs... all of the conclusions" and "the MCP must be able to do like everything in Steam Hub".
  - Built 2026-12-16 (see Status). Was the proposal: MCP tool `drive_tests` lists a prototype's Drive folder (versions, settings read from folder names, shot numbers) and returns the graph and spread pictures for the shots asked; `save_conclusions` writes Claude's conclusions onto the prototype in Steamhub (and, later, as a Doc in the folder). Videos stay links: Claude can't watch them.

## Answers log

(none yet)

## Links
- Drive folder 22shooter_prototype: https://drive.google.com/drive/folders/1NmdgMpzAXXbYvHY8ZKol90CZpB_zyNxj
- PROTOTYPES.md, CLAUDE_IN_STEAMHUB.md, CALENDAR.md (service account)
