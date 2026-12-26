import { BLACK, DARK, METAL, Shape, soften } from '../../lib/solid/shapes'
import { READY, ease, spring } from '../drawing'
import { AWAY, BLUE, GRAPHITE, HOT, PALE, RED, bar, block, bumpers, circle, frame, kraken, mix, plate, roller, tubeX, tubeZ, type Spec } from '../kit'
import type { V3 } from '../scene'

// Where the pivot sits decides what a hit does. Below the hit, the arm folds by itself; above it,
// the roller is pushed down and in until it jams. The angles follow from where the parts are.

const [LONG, HALF] = [620, 250]
const REST: [number, number] = [245, 196] // the front roller when it's out, from the frame's front
const R = 32
const PIVOT = [[-70, 128], [-70, 500]] as const
const START = 1000
const reach = (side: number, a: number) => {
  const [px, py] = PIVOT[side]
  const [x, y] = [REST[0] - px, REST[1] - py]
  return px + x * Math.cos(a) - y * Math.sin(a) + R
}
/** How far the arm has turned when a wall stands at `x`. */
function pushed(side: number, x: number) {
  if (reach(side, 0) <= x) return 0
  const most = side ? -0.5 : 1.35
  let [lo, hi] = [0, most]
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2
    if (reach(side, m) > x) lo = m
    else hi = m
  }
  return hi
}
const JAM = pushed(1, 82 + R * 2 + 4)

export const slapdown: Spec = {
  view: { high: 720, wide: 1420, middle: -10, reach: 780, yaw: 0.5, pitch: 0.2 },
  card: { wide: 1180, middle: -60 },
  start: { side: 0 },
  play: { run: true },
  first: true,
  controls: [{ kind: 'pick', id: 'side', n: 2 }, { kind: 'run' }],
  line: ({ side }, w) => (side ? w.high : w.low),
  words: {
    en: {
      side: 'Where the pivot sits', side0: 'Low pivot', side1: 'High pivot', run: 'Hit it',
      low: 'The hit lands above the pivot, so it lifts the intake and folds it back over the bumper. Then it springs out again.',
      high: 'The hit lands below the pivot, so it pushes the roller down and in. It jams on the bumper and the whole robot takes the rest.',
      note: 'The angles follow from where the parts are. The speed is only for show.',
    },
    he: {
      side: 'איפה הציר יושב', side0: 'ציר נמוך', side1: 'ציר גבוה', run: 'לתת מכה',
      low: 'המכה פוגעת מעל הציר, אז היא מרימה את האיסוף ומקפלת אותו מעל הבאמפר. אחר כך הוא קופץ בחזרה החוצה.',
      high: 'המכה פוגעת מתחת לציר, אז היא דוחפת את הגליל למטה ופנימה. הוא נתקע בבאמפר, וכל הרובוט סופג את השאר.',
      note: 'הזוויות יוצאות מהמיקום של החלקים. המהירות היא רק בשביל ההצגה.',
    },
  },
  make: (scene) => {
    const s = new Shape()
    frame(s, LONG, HALF)
    bumpers(s, LONG, HALF, BLUE)
    // Posts that hold either pivot
    for (const z of [-HALF + 40, HALF - 46]) plate(s, soften([[-130, 120], [-20, 120], [-42, 528], [-98, 528]], 14), [circle(-70, 128 + 40, 12), soften([[-98, 205], [-50, 205], [-56, 455], [-88, 455]], 9), circle(-70, 500, 10)], z, 6)
    tubeX(s, -LONG + 10, -110, 132, -HALF + 40, 25, 25)
    tubeZ(s, -HALF + 46, HALF - 46, -118, 330, 25, 25)
    const robot = scene.add(s)

    const arms = [0, 1].map((side) => {
      const a = new Shape()
      const [px, py] = PIVOT[side]
      const [fx, fy] = [REST[0] - px, REST[1] - py]
      for (const z of [-HALF + 52, HALF - 58]) {
        const outer = side
          ? soften([[-26, 26], [-26, -16], [fx - 100, fy + 70], [fx - 30, fy - 34], [fx + 34, fy - 26], [fx + 30, fy + 26], [fx - 30, fy + 82], [26, 26]], 14)
          : soften([[-28, -26], [28, -26], [40, 74], [190, 74], [fx - 34, fy - 38], [fx + 36, fy - 30], [fx + 34, fy + 26], [214, 138], [4, 138], [-30, 60]], 14)
        plate(a, outer, [circle(0, 0, 10), circle(fx, fy, 8), ...(side ? [soften([[8, -6], [26, -12], [fx - 74, fy + 96], [fx - 90, fy + 86]], 5)] : [soften([[20, 92], [188, 92], [196, 120], [14, 120]], 5)])], z, 6, PALE)
      }
      roller(a, fx, fy, R, -HALF + 66, HALF - 66)
      const [ix, iy] = side ? [fx - 74, fy + 76] : [150, 104]
      bar(a, ix, iy, 9, -HALF + 58, HALF - 58, METAL, 24)
      bar(a, 0, 0, 10, -HALF + 30, HALF - 32, DARK, 24)
      tubeZ(a, -HALF + 58, HALF - 58, side ? 2 : 24, side ? -2 : 104, 25, 25)
      kraken(a, side ? 60 : 64, side ? -76 : 106, -HALF + 52)
      return scene.add(a, AWAY)
    })

    // Another robot's front
    const w = new Shape()
    block(w, 0, 55, 82, 185, -HALF - 60, HALF + 60, RED, 16)
    for (const z of [-HALF + 20, HALF - 20]) tubeX(w, 84, 330, 95, z, 50, 26, GRAPHITE)
    tubeZ(w, -HALF + 33, HALF - 33, 97, 95, 26, 50, GRAPHITE)
    for (const z of [-HALF + 70, HALF - 70]) bar(w, 190, 50, 50, z - 19, z + 19, BLACK, 40)
    const wall = scene.add(w, [START, 0, 0])
    const mark = new Shape()
    bar(mark, 0, 0, 13, HALF - 31, HALF - 24, HOT, 30)
    const dot = scene.add(mark, AWAY)

    let [done, clock, was] = [0, 9, 0]
    const fold = { x: 0, v: 0 }
    const back = { x: 0, v: 0 }
    const swap = { x: 1, v: 0 }
    return ({ dt, time, still, v, runs }) => {
      const side = v.side
      if (side !== was) {
        was = side
        swap.x = 0
        clock = 9
        fold.x = back.x = 0
      }
      if (runs !== done && time > READY) {
        done = runs
        clock = still ? 0.62 : 0
      }
      clock += still && clock < 1 ? 0 : dt
      const [touch, deep] = [reach(side, 0), side ? 74 : 92]
      const t = clock
      const x = t < 0.4 ? mix(START, touch, (t / 0.4) ** 1.6) : t < 0.62 ? mix(touch, deep, ease((t - 0.4) / 0.22)) : t < 1.15 ? deep : t < 1.9 ? mix(deep, START, ease((t - 1.15) / 0.75) ** 1.4) : START
      wall.at = [x, 0, 0]
      if (still) swap.x = 1
      else spring(swap, 1, 120, dt)
      // Springs out as far as the other robot lets it
      if (side) {
        const want = Math.max(JAM, pushed(1, x))
        if (still || want < fold.x) Object.assign(fold, { x: want, v: 0 })
        else spring(fold, want, 160, dt)
        const shove = Math.min(0, x - reach(1, JAM))
        if (still || shove < back.x) Object.assign(back, { x: shove, v: 0 })
        else spring(back, shove, 26, dt)
      } else {
        const want = pushed(0, x)
        if (still || want > fold.x) Object.assign(fold, { x: want, v: 0 })
        else spring(fold, want, 90, dt)
        spring(back, 0, 40, dt)
      }
      robot.at = [back.x, 0, 0]
      arms.forEach((a, i) => {
        const [px, py] = PIVOT[i]
        const out: V3 = [px + back.x, py + (i === side ? (1 - swap.x) * 620 : 0), 0]
        a.at = i === side ? out : AWAY
        a.spin = fold.x
        if (i === side) dot.at = out
      })
      return { busy: clock < 1.95 || fold.v !== 0 || back.v !== 0 || swap.v !== 0 || runs !== done }
    }
  },
}
