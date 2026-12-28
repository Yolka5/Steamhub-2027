# Animations

26 Dec 2026, Yoni: "I really like the animation you made, and I want you to continue making these types of premium animations. Make premium animations where they are needed."

What makes one worth having here: it shows something that would otherwise have to be read. Where a card went, where the saw goes, what gets cut first. Things people do all day stay quick. The code is in `src/lab`.

The same day Yoni picked which to keep: the lists, the board and the calendar. A saw cut, parts dropping onto the nest, the cutter running the cut order and a gear for Mark assembled were built and taken out again (commit 36c082d has them).

| Moment | What it shows | Files |
| --- | --- | --- |
| A card changes list (board, release, workshop list, Changes) | The card glides to its new place and the others close up. A finished row shows its tick first | `Glide.tsx` |
| Another month in the Calendar | The month slides in from the side it lies on | `Turn.tsx` |

Second round, 26 Dec, waiting for Yoni's yes on the video:

| Moment | What it shows | Files |
| --- | --- | --- |
| Moving a task or phase on the Gantt | The arrow lights up and the tasks that wait for it slide after it, one by one. Days, Weeks and Season stretch the bars instead of swapping them | `Flow.tsx` |
| Another filter in Stock | Pieces that still fit glide together, the rest shrink away | `Glide.tsx` (`sift`) |
| Folding a group in the Calendar | The card closes over its rows and the ones below follow. A jump to a group doesn't move, since that scrolls | `Fold.tsx` |
| The Pit moves on (go to queue, on deck, on the field, won) | The big word flips over like a departures board, and the queue line runs to the next stop | `Flaps.tsx` |
| Opening a calculator chart, or switching a line on | The line draws itself once. Never when an input changes | `trace.ts` |

Rules they all keep:
- Nothing waits for an animation. The page under it can be used the whole time. The one exception is the language changer: the globe arrives first, then the page changes (Yoni asked for that).
- With reduced motion on the device, the end state just shows.
- Rows don't fly around while someone types in a search field.
- Hebrew: months turn the other way.
- Outside the live site, the corner panel compares New with Today's, and plays in slow motion.
