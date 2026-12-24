# Night log, 24 to 25 Dec 2026

- 21:25 session started (the evening session, still going)
- 21:27 window 50 x 25 with 4 mm corners: right (77,619 mm3), about 100 s
- 21:29 move it 5 mm and 20 mm high: right (78,619 mm3), about 45 s
- 21:30 "undo the last two things you did": right, plate back to 82,564 mm3. Its card had no Undo button, fixed in 0.2.9
- 21:33 "is anything colliding": right. All its numbers match my own check of the positions (bearing 2.4 mm into the motor, centres 37.5 mm apart, one bearing backwards). About 3 min
- 21:38 flip the backwards bearing: right in the end, but only after 4 failed tries, and Undo refused
- 21:47 found why: Onshape breaks any mate with a hidden connector inside when it's changed through the API, even unchanged. Fixed in 0.2.10 (the connector gets a feature of its own first). Undo order fixed too. 52 checks pass. Assembly put back with Onshape's history
