# The new Handbook

Status (26 Dec 2026): being tried out, only on localhost. The live Handbook is unchanged.

`npm run dev`, then sign in and open `/handbook`: the home page and all 15 articles, in English. Hebrew is written too but hidden for now (Yoni, 26 Dec 2026): set `HEBREW` to `true` in `src/handbook/catalog.ts` and it comes back with the language switch. On the built site `/handbook`, `/handbook/design` and `/handbook/sources` are still the old pages, read from `src/content/handbook.json`.

## Decisions

- Articles a person would read, in English and Hebrew, with their own language switch apart from Steamhub's.
- Article texts live in the database behind sign-in, never in this repo.
- Our own failures stay in, people's names stay out.
- No serif anywhere in Hebrew, ever. Titles are Rubik (`Steamhub Display`), the rest is Heebo.
- Pictures are other teams' as well as ours, so they stay out of this repo and out of the public `photos` bucket.
- The Design book and Sources are articles 14 and 15, in the same design (Yoni: "just add these 2 with the same design as the 13 others"). They're the team's own text, tidied and translated, and their footer says so (`by: 'team'` in `catalog.ts`).
- Only loaded when `import.meta.env.DEV`, so nothing of it is in the built site.

## Where things are (`src/handbook`)

- `catalog.ts`: which articles exist, and every word of the pages in both languages.
- `data.ts`: the texts, from the `handbook_articles` table. Everyone signed in reads it, only the admin writes.
- `parse.ts`, `Text.tsx` and `rich.tsx`: turn a text into the page. A small part of Markdown, plus:
  - `+++ Title` ... `+++`: a part that opens.
  - `%% bars A | B` ... `%%`: a chart with tabs.
  - `![Caption](file.webp)`: a picture. A few on lines right after each other share rows of one height.
  - `@@ file.webp | Name | Text`: a picture with its story beside it.
  - `### Title`: a smaller title, not in the contents.
  - `[ ] Something`: a line to tick. The ticks are kept on the device, under the same name as on the old page.
  - Both languages of an article must have the same blocks in the same order, so switching keeps your place.
- `Pictures.tsx`: the pictures, and the big view when you press one. They are read from `public/handbook-pics` (ignored by git), with an `index.json` of `{ "file.webp": { "w": 1600, "h": 900, "from": "address" } }`. A picture that isn't there is left out and the text reads on.
- The titles get the same laser cut as Steamhub's other pages (`src/lab/effects.ts`). An article opened from its card has its title fly in first, then the laser goes over it. The cards' drawings start only when the laser is through, because starting them is heavy.
- `useLang.ts` and `Toggle.tsx`: the language switch. Press, drag or use the arrow keys. Kept per device under `handbook-lang`. Starts in Hebrew only when Steamhub is in Hebrew.
- `Drawings.tsx`: the first three drawings with their controls, and the small ones on the cards.
- `Spec.tsx`, `controls.tsx`, `kit.ts` and `models/`: the other twelve. Each file in `models/` is one drawing: its view, controls, words and motion.
- `drawing.ts`: what every drawing shares: drawing itself, turning, sleeping when nothing moves.
- `scene.ts`: draws moving pieces. Ink lines first, then metal from the floor up, real shadows. All drawings on a page share one WebGL context.
- `elevator.ts`, `gearbox.ts`, `beltdrive.ts`: the first three models, in mm.

## What the drawings calculate

- Elevator: the pull is only holding the weight: cascade 2 x carriage + stage, continuous the carriage, then carriage + stage.
- Gearbox: a real simulation of the 2026 intake extension (5.9 kg, 318 mm, 13 degrees, one X60 at 40 A, 80% efficiency), played in real time. Within 0.01 s of the table in the article at the four ratios checked.
- Belt: shows the idea only. The bend is drawn bigger than real, and the page says so.

- Arm, shooter, conveyor and climb work out their numbers from what the note under each drawing says. The claw, the intake, the prototype and the design book show the idea only.
- Comparing games uses the levels in our `game-similarity` article. They are a draft by Claude that nobody has checked.

## Before it goes live

- A mechanical person who reads Hebrew checks both versions of every text.
- Decide which of the other teams' pictures we may show, and put them in a private bucket behind sign-in.
- Three pictures were never found: our 2023 robot and two prototype photos.
- Drop the `import.meta.env.DEV` check in `App.tsx`, and with it the old pages. Search (`Palette.tsx`) uses the old page's words.
- The number of cards in each drawer (`models/cabinet.ts`) is written by hand: change it with the links.
