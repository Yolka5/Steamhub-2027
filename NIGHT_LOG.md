# Night log, 24 to 25 Dec 2026

- 21:25 session started (the evening session, still going)
- 21:27 window 50 x 25 with 4 mm corners: right (77,619 mm3), about 100 s
- 21:29 move it 5 mm and 20 mm high: right (78,619 mm3), about 45 s
- 21:30 "undo the last two things you did": right, plate back to 82,564 mm3. Its card had no Undo button, fixed in 0.2.9
- 21:33 "is anything colliding": right. All its numbers match my own check of the positions (bearing 2.4 mm into the motor, centres 37.5 mm apart, one bearing backwards). About 3 min
- 21:38 flip the backwards bearing: right in the end, but only after 4 failed tries, and Undo refused
- 21:47 found why: Onshape breaks any mate with a hidden connector inside when it's changed through the API, even unchanged. Fixed in 0.2.10 (the connector gets a feature of its own first). Undo order fixed too. 52 checks pass. Assembly put back with Onshape's history
- 21:52 the same flip on 0.2.10: right on the first try, Undo exact (0 of 119 parts moved), Bring it back right. About 3 min, because it hunted with pictures
- 21:58 microphone button in the dock (0.2.11). Tried on a local copy with a pretend speech engine. Not tried with a real voice: Chrome asks Yoni for permission first
- 21:55 stopped at 98% of the five-hour limit, starts again 22:43. The document is clean, except a hidden connector "Claude: point of Fastened 4" (delete it by restoring microversion 80952a32..., or leave it)
- Next: 1) `positions` in cad_look: box in assembly mm for parts by name, so Claude doesn't hunt with pictures (needs onshape.js, LOOKS in cad.ts, deploy). 2) change a mate's offset + Undo on 0.2.11. 3) more requests from NIGHT.md. 4) after 17:41: the 5.5 mm hole
- 25 Dec 12:20 the night run never happened: the wake-up came but nothing was done, and Chrome was closed in the morning. Going on by day
- 12:27 cad_look has positions now (0.2.12 and the live mcp function), 53 checks pass
- 12:32 which way do the 15 mm bearings face: right, also the hidden one (about 2 min). Positions without a name took 45 s, so a name is needed now. Extension icon is the Steampunk logo (0.2.13)
- 12:35 move the motor 3 mm: right (exactly 3 mm, nothing else moved). Asked a good question about the bearing on its shaft. Undo exact. The helper connectors ("Claude: point of ...") still show as small axes in the assembly, even with isHidden and implicit true
- 12:42 four holes on a 60 mm square, skip what hits: right. Asked, because two would be 0.44 mm from the edge and one under the motor. Then two 5 mm holes (82,407 mm3, exact)
- Clean the assembly: POST /api/v15/documents/{did}/w/{wid}/restore/m/5918d6715da0b09cde1527f2 (17 features, no helpers)
