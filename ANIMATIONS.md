# Animations

26 Dec 2026, Yoni: "I really like the animation you made, and I want you to continue making these types of premium animations. Make premium animations where they are needed."

What makes one worth having here: it shows something that would otherwise have to be read. Where a card went, where the saw goes, what gets cut first. Things people do all day stay quick. The code is in `src/lab`.

The same day Yoni picked which to keep: the lists, the board and the calendar. A saw cut, parts dropping onto the nest, the cutter running the cut order and a gear for Mark assembled were built and taken out again (commit 36c082d has them).

| Moment | What it shows | Files |
| --- | --- | --- |
| A card changes list (board, release, workshop list, Changes) | The card glides to its new place and the others close up. A finished row shows its tick first | `Glide.tsx` |
| Another month in the Calendar | The month slides in from the side it lies on | `Turn.tsx` |

Rules they all keep:
- Nothing waits for an animation. The page under it can be used the whole time. The one exception is the language changer: the globe arrives first, then the page changes (Yoni asked for that).
- With reduced motion on the device, the end state just shows.
- Rows don't fly around while someone types in a search field.
- Hebrew: months turn the other way.
- Outside the live site, the corner panel compares New with Today's, and plays in slow motion.
