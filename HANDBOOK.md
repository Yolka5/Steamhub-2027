# The new Handbook

Status (26 Dec 2026): being tried out, only on localhost. The live Handbook is unchanged.

`npm run dev`, then sign in and open `/handbook`: the home page and three articles (Elevators, Motors and gear ratios, What breaks). The other ten are listed as coming. On the built site `/handbook` is still the old page.

## Decisions

- Articles a person would read, in English and Hebrew, with their own language switch apart from Steamhub's.
- Article texts live in the database behind sign-in, never in this repo.
- Our own failures stay in, people's names stay out.
- First three articles, then feedback, then the other ten.
- Only loaded when `import.meta.env.DEV`, so nothing of it is in the built site.

## Where things are (`src/handbook`)

- `catalog.ts`: which articles exist, and every word of the pages in both languages.
- `data.ts`: the texts, from the `handbook_articles` table. Everyone signed in reads it, only the admin writes.
- `parse.ts` and `Text.tsx`: turn a text into the page. A small part of Markdown, plus `+++ Title` ... `+++` (a part that opens) and `%% bars A | B` ... `%%` (a chart with tabs). Both languages of an article must have the same blocks in the same order, so switching keeps your place.
- `useLang.ts` and `Roller.tsx`: the language switch. Kept per device under `handbook-lang`. Starts in Hebrew only when Steamhub is in Hebrew.
- `Drawings.tsx`: the three drawings with their controls, and the small ones on the cards.
- `drawing.ts`: what every drawing shares: drawing itself, turning, sleeping when nothing moves.
- `scene.ts`: draws moving pieces. Ink lines first, then metal from the floor up, real shadows.
- `elevator.ts`, `gearbox.ts`, `beltdrive.ts`: the models, in mm.

## What the drawings calculate

- Elevator: the pull is only holding the weight: cascade 2 x carriage + stage, continuous the carriage, then carriage + stage.
- Gearbox: a real simulation of the 2026 intake extension (5.9 kg, 318 mm, 13 degrees, one X60 at 40 A, 80% efficiency), played in real time. Within 0.01 s of the table in the article at the four ratios checked.
- Belt: shows the idea only. The bend is drawn bigger than real, and the page says so.

## Before it goes live

- A mechanical person who reads Hebrew checks both versions of every text.
- The other ten articles, then photos.
- Drop the `import.meta.env.DEV` check in `App.tsx`.
