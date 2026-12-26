import { DARK, Shape, hole, holesOn, polar, rect, ring, soften, type P2 } from '../../lib/solid/shapes'
import { READY, clamp, spring } from '../drawing'
import { AWAY, GRAPHITE, HOT, SILVER, YELLOW, at, ball, type Spec, type Tag } from '../kit'
import type { Piece, V3 } from '../scene'

// Eleven seasons, each with its real game piece on top, all to one scale. The stacks show how close
// each one's task is to the season you picked: 0 to 5. The levels are a draft by Claude.

export const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]
/** One row for each season, one digit for each other season: x is itself, - is no such task. */
const LEVELS = [
  // Collecting
  ['x3343343343', '3x345543335', '33x43335432', '444x4444443', '3534x543335', '35345x43335', '443444x4344', '3354334x343', '33443333x32', '433433443x3', '3523554323x'],
  // Storing
  ['x1551135551', '1x115531115', '51x51135551', '515x1135551', '1511x531115', '15115x31115', '333333x3333', '5155113x551', '51551135x51', '515511355x1', '1511553111x'],
  // Shooting
  ['x42-44423-4', '4x2-44423-4', '22x-22242-2', '-----------', '442-x4423-4', '442-4x423-4', '442-44x23-4', '224-222x2-2', '332-3332x-3', '-----------', '442-44423-x'],
  // Placing
  ['-----------', '-x23---334-', '-2x4---323-', '-34x---434-', '-----------', '-----------', '-----------', '-334---x43-', '-323---4x2-', '-434---32x-', '-----------'],
  // Climbing
  ['x3324-42444', '3x413-32333', '34x24-21432', '212x2-22222', '4342x-41444', '-----------', '43224-x2444', '22121-2x122', '43424-41x44', '43324-424x4', '43224-4244x'],
]
const has = (task: number, y: number) => LEVELS[task][y][y] === 'x'
/** 0 where either season had no such task. */
export const level = (task: number, from: number, to: number) => +LEVELS[task][from][to].replace('x', '5').replace('-', '0')

const K = 0.46 // everything on this shelf, smaller than real
const place = (i: number): V3 => (i < 5 ? [(i - 2) * 262, 0, -170] : [(i - 7.5) * 262, 0, 170])
const STEP = 27

function piece(y: number): Shape {
  const s = new Shape()
  const r = (mm: number) => (mm / 2) * K
  const flat = { x: [1, 0, 0] as V3, y: [0, 0, -1] as V3, z: [0, 1, 0] as V3 }
  const GREY = { tint: [0.56, 0.57, 0.58] as V3, shine: 0.1 }
  if (y === 2017) {
    // A gear 279 mm across, standing up
    const t: P2[] = Array.from({ length: 12 }, (_, i) => [polar(r(236), ((i - 0.3) / 12) * 6.283), polar(r(279), ((i - 0.17) / 12) * 6.283), polar(r(279), ((i + 0.17) / 12) * 6.283), polar(r(236), ((i + 0.3) / 12) * 6.283)]).flat()
    return s.slab({ outer: t, holes: [hole(ring(r(75), 30)), ...holesOn(6, r(158), r(48))], from: -r(51), to: r(51) }, YELLOW, at(0, r(279)))
  }
  if (y === 2018) return s.slab({ outer: soften(rect(-r(330), 0, r(330), r(330) * 1.69), 6), holes: [], from: -r(330), to: r(330) }, YELLOW).slab({ outer: soften(rect(-r(230), r(130), r(230), r(430)), 5), holes: [], from: r(330), to: r(330) + 1 }, DARK)
  if (y === 2023) return s.spin([[0, 0], [r(210), 0], [r(210), 5], [r(170), 7], [r(45), r(650)], [0, r(650)]], YELLOW, { place: { o: [0, 0, 0], ...flat }, sides: 40 })
  if (y === 2024) return s.spin(Array.from({ length: 20 }, (_, i): P2 => { const [a, b] = polar(r(51), (i / 20) * 6.283); return [r(305) + a, r(51) + b] }), HOT, { place: { o: [0, 0, 0], ...flat }, closed: true, sides: 56 })
  if (y === 2025) return s.slab({ outer: ring(r(114), 40), holes: [hole(ring(r(98), 40))], from: 0, to: 302 * K }, { tint: [0.95, 0.95, 0.93], shine: 0.4 }, { o: [0, 0, 0], ...flat })
  const [mm, p] = ({ 2016: [254, GREY], 2019: [330, HOT], 2020: [178, YELLOW], 2021: [178, YELLOW], 2022: [241, { tint: [0.78, 0.16, 0.15] as V3, shine: 0.1 }], 2026: [150, YELLOW] } as Record<number, [number, typeof YELLOW]>)[y]
  const b = ball(r(mm), p)
  return b
}
const lifted = (y: number) => ({ 2016: 254, 2019: 330, 2020: 178, 2021: 178, 2022: 241, 2026: 150 } as Record<number, number>)[y] ?? 0

export const seasons: Spec = {
  view: { high: 300, wide: 1560, reach: 900, yaw: 0.16, pitch: 0.42 },
  card: { high: 260, wide: 2300 },
  start: { task: 0, year: 2026 },
  play: { v: { year: 2018 } },
  controls: [
    { kind: 'slide', id: 'year', min: 2016, max: 2026, step: 1, show: (v) => String(v) },
    { kind: 'tabs', id: 'task', n: 5 },
  ],
  tags: YEARS.map(String),
  line: ({ task, year }, w) => {
    const from = year - 2016
    if (!has(task, from)) return w.none
    const best = YEARS.map((y, i) => ({ y, l: i === from ? -1 : level(task, from, i) })).filter((x) => x.l >= 4).sort((a, b) => b.l - a.l || b.y - a.y)
    return best.length ? `${w.near} ${best.map((x) => x.y).join(', ')}.` : w.far
  },
  words: {
    en: { year: 'Your game is like', task: 'Task', task0: 'Collect', task1: 'Store', task2: 'Shoot', task3: 'Place', task4: 'Climb', none: 'That season had no task like this.', near: 'Closest first:', far: 'No other season comes close here. That’s an answer too.', note: 'Game pieces to one scale. Taller means closer, up to 5. The levels are Claude’s draft. 2020 was cut short and 2021 had no matches.', ...Object.fromEntries(YEARS.map((y) => [y, String(y)])) },
    he: { year: 'המשחק שלכם דומה ל', task: 'משימה', task0: 'איסוף', task1: 'אחסון', task2: 'ירי', task3: 'הנחה', task4: 'טיפוס', none: 'בעונה הזאת לא הייתה משימה כזאת.', near: 'הכי קרובות קודם:', far: 'אין עונה אחרת שמתקרבת. גם זאת תשובה.', note: 'כל חפצי המשחק באותו קנה מידה. גבוה יותר זה דומה יותר, עד 5. הרמות הן טיוטה של Claude. עונת 2020 נקטעה, וב-2021 לא היו מקצים.', ...Object.fromEntries(YEARS.map((y) => [y, String(y)])) },
  },
  make: (scene) => {
    const flat = { x: [1, 0, 0] as V3, y: [0, 0, -1] as V3, z: [0, 1, 0] as V3 }
    const stacks = YEARS.map((year, i) => {
      const [x, , z] = place(i)
      const foot = new Shape()
      foot.slab({ outer: soften(rect(-100, -100, 100, 100), 24), holes: [], from: 0, to: 16 }, GRAPHITE, { o: [0, 0, 0], ...flat })
      scene.add(foot, [x, 0, z])
      const tiles = Array.from({ length: 5 }, () => [SILVER, HOT].map((p) => {
        const t = new Shape()
        t.slab({ outer: soften(rect(-88, -88, 88, 88), 20), holes: [], from: 0, to: STEP - 3 }, p, { o: [0, 0, 0], ...flat })
        return scene.add(t, AWAY)
      }))
      const top: Piece[] = [scene.add(piece(year), AWAY)]
      return { x, z, tiles, top, up: (lifted(year) / 2) * K, h: { x: 0, v: 0 } }
    })
    return ({ dt, time, still, v }) => {
      let busy = false
      const tags: Tag[] = []
      stacks.forEach((s, i) => {
        const chosen = v.year - 2016 === i
        const want = time < READY - 0.4 && !still ? 0 : chosen ? (has(v.task, i) ? 5 : 0) : level(v.task, v.year - 2016, i)
        if (still) s.h.x = want
        else spring(s.h, want, 90 - Math.abs(v.year - 2016 - i) * 5, dt)
        busy ||= s.h.v !== 0 || s.h.x !== want
        const h = Math.max(0, s.h.x)
        s.tiles.forEach((pair, k) => pair.forEach((t, hot) => {
          const on = clamp(h - k, 0, 1)
          t.at = on > 0.02 && !!hot === chosen ? [s.x, 16 + Math.min(k, h - 1 < 0 ? 0 : h - 1) * STEP, s.z] : AWAY
        }))
        s.top[0].at = [s.x, 16 + h * STEP + s.up, s.z]
        tags.push({ id: String(YEARS[i]), at: [s.x, -4, s.z + 128], on: clamp((time - 2.2) / 0.6, 0, 1) })
      })
      return { busy, tags }
    }
  },
}
