# Animations

26 Dec 2026, Yoni: "I really like the animation you made, and I want you to continue making these types of premium animations. Make premium animations where they are needed."

What makes one worth having here: it shows something that would otherwise have to be read. Where a card went, where the saw goes, what gets cut first. Things people do all day stay quick; the long ones are for moments that happen rarely. The code is in `src/lab`.

| Moment | What it shows | Files |
| --- | --- | --- |
| Cutting stock (a piece's own page, or Done on a part) | The saw comes down where the part ends, and the old length runs down to the one to write on the piece | `CutScene.tsx` |
| Nest parts | Parts drop onto the plate, and slide and turn when a better layout is found | `Nest.tsx`, `lab.css` |
| Show cut order | The cutter runs the path once, and each part lights up when it's reached | `runCut.ts` |
| A card changes list (board, release, workshop list, Changes) | The card glides to its new place and the others close up. A finished row shows its tick first | `Glide.tsx` |
| Another month in the Calendar | The month slides in from the side it lies on | `Turn.tsx` |
| Mark assembled | The subsystem's parts take their places round a gear and it clicks shut. About three seconds, a few times a season | `assemble.ts` |

Rules they all keep:
- Nothing waits for an animation. The page under it can be used the whole time.
- With reduced motion on the device, the end state just shows.
- Rows don't fly around while someone types in a search field.
- Hebrew: months turn the other way. The saw cut and the plate aren't mirrored, since they're drawings.
- Outside the live site, the corner panel compares New with Today's, and plays in slow motion.
