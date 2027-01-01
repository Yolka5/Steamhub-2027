# Translations

Steamhub in English, French, Norwegian (Bokmål), Russian and Hebrew. English stays the language the code is written in, and the other four come from dictionaries.

Asked for by Yoni, 26 Dec 2026: "I need the website in Russian, Norwegian, and Hebrew for now", with a "fancy" language changer, "quality with good animations for changing the language, with a cool icon." French on 1 Jan 2027: "also add french".

## Status

- Every page is translated, about 5,100 texts per language.
- The translations are Claude's. **Nobody who speaks French, Russian or Norwegian has read them yet**, and Hebrew hasn't been proofread either.
- `npm run i18n` checks that every text has its four translations.

## The language changer

The language's flag in a circle: in the sidebar's foot, in the top bar on phones, on the sign-in page and on the public guide. It opens a list of flags beside a dotted globe that turns to where each language is spoken. Picking one turns the globe there and draws an arc, and once it has arrived (under a second) the page wipes over, from the right for Hebrew and from the left for the rest. Closing the menu, by pressing the flag again, pressing outside it or Escape, shrinks it back into the flag.

- `src/components/LanguageSwitch.tsx`, `src/components/Globe.tsx`, `src/styles/lang.css`, and `wipePage` in `src/lib/motion.ts`.
- With reduced motion it only fades. If a language doesn't load it says so and the page stays as it is.
- The choice is kept on the device (`localStorage`, key `lang`), like dark mode. It isn't on the account.

## How it works

You write a page in plain English, and the build does the rest:

1. `scripts/i18n/plugin.mjs` (Babel) finds the wording while the app is built and turns it into calls to `src/lib/i18n.ts`. Text between tags, `title`, `aria-label`, `placeholder`, `alt` and `count(n, 'part', 'parts')` are always found.
2. Other strings (`toast('Saved')`, option labels) are only wording if `src/i18n/strings.json` lists them for that file. That keeps `'done'` in the database from turning into Hebrew.
3. `src/i18n/fr.json`, `nb.json`, `ru.json` and `he.json` hold the translations, keyed by the English. `{0}`, `{1}` are the values, in any order. Plurals are split by `^`: one^many in French, Norwegian and Hebrew, one^few^many in Russian.
4. A text with no translation shows in English.

Each language is its own file, downloaded when picked and kept for working with no signal.

### Adding or changing a text

1. Write it in English in the page.
2. Run `npm run i18n`. It lists what's missing.
3. Add the line to the four files. If it's a plain string in code, also list it in `strings.json`.

`npm run i18n -- --strings` shows plain strings that aren't listed, to spot forgotten ones.

### In code

- `tr(value)`: shows a value that must stay English in the code or the database, like a status or a machine.
- `inEnglish(() => ...)`: builds a text that is saved for the whole team, sent as a notification or exported.
- `ltr(text)`: keeps "3 Intake" or "20 × 40 × 1" in order inside Hebrew. Only for showing, never for saving.
- `arrow()`: → or ←, the way the language reads.
- Never compare against a translated text. Compare the value, translate the label.

### Adding a language

Add it to `LANGS` and `LOAD` in `src/lib/i18n.ts`, to `LANGS` in `scripts/i18n/check.mjs`, its place on the globe in `LanguageSwitch.tsx`, its flag in `Flag.tsx`, and a dictionary. New letters need a font next to ours in `src/styles/fonts.css`.

## Hebrew, right to left

`scripts/i18n/rtl.mjs` makes a mirrored copy of all our styles, used only in Hebrew, so nobody writes styles twice. Drawings, charts, the Gantt, timelines and the workshop map stay left to right. They're listed twice: `ISLANDS` in `rtl.mjs` and the "Hebrew" part of `lang.css`. A single rule that shouldn't be mirrored gets `/*rtl:ignore*/` before it.

## Fonts

Our three fonts have no Russian or Hebrew, so each has a partner: Unbounded and Rubik next to Night Machine, Literata and Frank Ruhl Libre next to Newsreader, Onest and Heebo next to Instrument Sans. All are under the OFL.

Night Machine has no accents either, so É, È, À, Ç and the rest of the French capitals come from `unbounded-display-french.woff2`. `scripts/i18n/french-capitals.py` makes it from Unbounded's letters.

## Decisions

26 Dec 2026, made by Claude overnight because Yoni asked not to be asked. All open to change:

- Norwegian is Bokmål, not Nynorsk.
- French says "tu", like a team talks (1 Jan 2027). A space before : ; ? ! and % is always a non-breaking one. "Start" on a part is "Lancer", because "Commencer" squeezed the part's name on the board.
- What people typed stays as they typed it: tasks, notes, names of parts, subsystems and prototypes.
- Notifications, Excel and CSV exports, and the workshop drawings stay in English, because one text goes to people with different languages.
- Names of materials, match labels ("Qual 12") and units in formulas stay in English.
- The Handbook's own text is in English in every language (since 27 Dec 2026, before that Hebrew).
- The pictures in the guide still show Steamhub in English.
- This replaces "English in the app, Hebrew only in the Handbook". English is still the default.

26 Dec 2026, Yoni: the icon should be "the flag of the nation in like a circle, like what you have right now, but less boring", and "I really like the animation you did with the globe. Make sure it works on mobile." It was a globe with a letter before. English has the Union Jack (Claude's pick, since the globe goes to London).
