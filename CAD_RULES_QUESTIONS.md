# CAD rules: questions for Yoni

Step 4 in ONSHAPE_CLAUDE.md. These are what the team normally does, not laws. When something in the CAD is different, Claude asks why, so it needs the team's real answers. **Nothing here is a rule yet.** The suggestions are standard values, not checked against what the team does. Answer "ok" or write the right number. Skip what you don't know.

## 1. Screws

**Answered 24 Dec:** #10-32 is the default only for the end screws of shafts, the ones by the bearings. Everywhere else there's no universal size: it depends on the space and the force. Saved in Steamhub's `reviewing-cad`.

1. Which sizes do we have in the workshop? You said all M sizes up to M6.
2. How do you judge the force: by feel, by calculating, or by copying a design that worked? Is there a size you'd never go under for something structural?
3. Normal head: socket, button or something else? When do we use countersunk?
4. Which lengths do we have in the workshop?
5. Nuts: nylock always? When do we tap the plate instead, and when do we use rivets?

## 2. Holes

| Screw | Clearance, tight | Clearance, normal | Tap drill | Countersunk head: diameter, depth |
| --- | --- | --- | --- | --- |
| M2 | 2.2 | 2.4 | 1.6 | - |
| M2.5 | 2.7 | 2.9 | 2.05 | - |
| M3 | 3.2 | 3.4 | 2.5 | 6.7, 1.9 |
| M4 | 4.3 | 4.5 | 3.3 | 9.0, 2.5 |
| M5 | 5.3 | 5.5 | 4.2 | 11.2, 3.1 |
| M6 | 6.4 | 6.6 | 5.0 | 13.4, 3.7 |
| #10-32 | 5.0 | 5.1 | 4.0 | ask |

Clearance is ISO 273, the countersunk heads are ISO 10642 (90 degrees). American #10-32 countersunk screws are 82 degrees.

6. Tight or normal as the default? Different for the laser, the router and 3D prints?
7. A countersink deeper than the plate: always stop and ask? What would you usually pick: thicker plate, smaller screw, or another head?
8. How much plate must stay under a countersink?
9. How far from the edge? Suggestion: hole centre at least 2 x the screw's diameter from the edge.

## 3. Plates and tubes

10. Which plate thicknesses do we stock, per material?
11. Default for a normal gearbox or mechanism plate? When 1/4" and when 1/8"?
12. Smallest inside corner radius for the router? And for the laser?
13. Lightening holes: smallest rib between holes?
14. Default tube size and wall, and hole spacing on tubes?

## 4. Bearings, shafts, belts

15. Hole for a bearing: exact size, or an offset per machine?
16. Which bearings and hex sizes are our normal ones?
17. Belts and chain: do we add to the centre distance? How much?

## 5. 3D prints

18. Offset for a sliding fit, and for a press fit? The design book says 0.3 mm for the male and female parts on tubes. Is that our normal one?
19. Holes in prints: how much bigger?

## 6. How we work in Onshape

20. How are parts and features named? Is the part number in the part's name?
21. When do we save a version, and what's a good name for one? Give me one good example.
22. Which parts may Claude never touch without asking? Suggestion: anything already released to the workshop.
23. If a change makes another feature fail, should Claude fix it or undo and ask? Suggestion: undo and ask.
24. What do new students always get wrong in CAD?
