import { DARK, METAL, Shape, hole, hex, ring, soften, type P2 } from '../../lib/solid/shapes'
import { READY, clamp, ease, spring } from '../drawing'
import { AWAY, GRAPHITE, SILVER, block, circle, type Spec } from '../kit'

// How a plate gets its shape: where the loads are first, then metal between them, then everything
// else comes out. Weights are for 6.35 mm aluminium, from the outline's own area.

const THICK = 6.35
const Y = 330
const OUT: P2[] = soften([[-330, -120], [-250, -190], [80, -190], [330, -40], [330, 60], [240, 130], [-40, 190], [-250, 190], [-330, 110]], 34)
const BEARINGS: [number, number, number][] = [[-220, 90, 26], [225, 40, 26]]
const BOLTS: [number, number][] = [[-290, -90], [-230, -152], [-20, -154], [90, -150], [286, 72], [282, -26], [-20, 150], [-130, 158], [-290, 60]]
const CUTS: P2[][] = [
  [[-180, 40], [-262, -60], [-200, -118], [-60, -118], [-110, 20]],
  [[-168, 132], [-40, 118], [-88, 52], [-166, 72]],
  [[-60, 40], [-14, 116], [160, 78], [168, 40], [20, -14]],
  [[-74, 4], [-28, -118], [70, -116], [36, -38]],
  [[72, -34], [106, -104], [250, -34], [230, -10], [172, 8]],
].map((c) => soften(area(c) < 0 ? (c.slice().reverse() as P2[]) : (c as P2[]), 16))
const LINKS: [P2, P2][] = [
  [[-220, 90], [-290, -90]], [[-220, 90], [-20, -154]], [[-220, 90], [-20, 150]], [[-20, 150], [225, 40]], [[-60, 22], [225, 40]], [[-20, -154], [-60, 22]], [[90, -150], [-60, 22]], [[90, -150], [282, -26]], [[-230, -152], [90, -150]], [[-220, 90], [-60, 22]],
]
function area(p: readonly (readonly number[])[]) {
  return p.reduce((s, a, i) => s + (a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1]) / 2, 0)
}
const kg = (mm2: number) => (mm2 * THICK * 2.7) / 1e6
const SHEET = 720 * 440
const round = (r: number) => Math.PI * r * r
const HOLES = BEARINGS.reduce((s, b) => s + round(b[2]), 0) + BOLTS.length * round(6)
const WEIGHT = [kg(SHEET), kg(SHEET) - kg(HOLES), kg(area(OUT) - HOLES), kg(area(OUT) - HOLES - CUTS.reduce((s, c) => s + area(c), 0))]

export const plateSteps: Spec = {
  view: { high: 640, wide: 980, reach: 560, yaw: 0.36, pitch: 0.14 },
  start: { step: 0 },
  play: { v: { step: 3 } },
  controls: [{ kind: 'tabs', id: 'step', n: 4 }],
  meters: ({ step }, w) => [{ name: w.weight, to: WEIGHT[step] / WEIGHT[0], value: WEIGHT[step].toFixed(2), unit: w.kg }],
  line: ({ step }, w) => w[`line${step}`],
  words: {
    en: {
      step: 'Step', step0: 'Space', step1: 'Loads', step2: 'Paths', step3: 'Pockets', weight: 'The plate weighs', kg: 'kg',
      line0: 'Start with the space you were given. It’s still only a sheet.',
      line1: 'Put in what carries load: bearings and bolts. Nothing else gets a place yet.',
      line2: 'Draw a straight strip of metal between every two that push on each other, and trim the outside to fit.',
      line3: 'What no strip needed comes out. Every bearing keeps a full ring around it.',
      note: 'An example plate, 6.35 mm aluminium. The weight comes from its own outline.',
    },
    he: {
      step: 'שלב', step0: 'מקום', step1: 'עומסים', step2: 'מסלולים', step3: 'הקלות', weight: 'הפלטה שוקלת', kg: 'ק"ג',
      line0: 'מתחילים מהמקום שקיבלתם. בינתיים זה רק לוח.',
      line1: 'שמים את מה שנושא עומס: מיסבים וברגים. שום דבר אחר עוד לא מקבל מקום.',
      line2: 'מותחים פס מתכת ישר בין כל שניים שלוחצים אחד על השני, וחותכים את הצורה מבחוץ לפי זה.',
      line3: 'מה שאף פס לא היה צריך יוצא. לכל מיסב נשארת טבעת שלמה מסביב.',
      note: 'פלטה לדוגמה, אלומיניום 6.35 מ"מ. המשקל יוצא מהצורה שלה.',
    },
  },
  make: (scene) => {
    const stand = new Shape()
    for (const x of [-250, 250]) {
      block(stand, x - 24, 0, x + 24, 16, -90, 90, GRAPHITE, 5)
      block(stand, x - 9, 16, x + 9, Y - 205, -14, 14, GRAPHITE, 3)
      block(stand, x - 18, Y - 222, x + 18, Y - 205, -20, 20, GRAPHITE, 4)
    }
    scene.add(stand)
    const T = 9 // a little thicker than real, or the edge disappears
    const all = [...BEARINGS.map(([x, y, r]) => circle(x, y, r, 44)), ...BOLTS.map(([x, y]) => circle(x, y, 7, 20))]
    const slab = (outer: P2[], holes: P2[][]) => {
      const s = new Shape()
      s.slab({ outer, holes: holes.map(hole), from: -T / 2, to: T / 2 }, SILVER)
      return s
    }
    const main = scene.add(slab(OUT, [...all, ...CUTS]), [0, Y, 0])
    const plugs = [
      ...all.map((p) => ({ step: 1, s: slab(p, []), way: [0, 0] })),
      { step: 2, s: slab([[-360, -220], [360, -220], [360, 220], [-360, 220]], [OUT]), way: [0, 0] },
      ...CUTS.map((c) => ({ step: 3, s: slab(c, []), way: [c.reduce((s, p) => s + p[0], 0) / c.length, 0] })),
    ].map((p, i) => ({ ...p, piece: scene.add(p.s, [0, Y, 0]), k: { x: 0, v: 0 }, i }))
    // What goes into the holes
    const fill = new Shape()
    for (const [x, y, r] of BEARINGS) {
      fill.slab({ outer: ring(r, 44), holes: [hole(ring(r - 6, 44))], from: -9, to: 9 }, METAL, { o: [x, y, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
      fill.slab({ outer: ring(r - 7, 44), holes: [hole(hex(16))], from: -8, to: 8 }, DARK, { o: [x, y, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    }
    for (const [x, y] of BOLTS) {
      fill.spin([[0, -12], [6.5, -12], [6.5, 5], [11, 5], [11, 11], [9.5, 13], [0, 13]], DARK, { place: { o: [x, y, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, sides: 24 })
    }
    const parts = scene.add(fill, AWAY)
    const inserted = { x: 0, v: 0 }
    const ribs = { x: 0, v: 0 }
    return ({ dt, time, still, v }) => {
      const step = time < READY && !still ? 0 : v.step
      let busy = false
      const go = (s: { x: number; v: number }, want: number, stiff: number) => {
        if (still) s.x = want
        else spring(s, want, stiff, dt)
        busy ||= s.v !== 0 || s.x !== want
      }
      plugs.forEach((p, n) => {
        go(p.k, step >= p.step ? 1 : 0, 26 + (n % 5) * 5)
        const k = clamp(p.k.x, 0, 1)
        // Out towards you, then down and away
        const drop = ease(clamp((k - 0.25) / 0.75, 0, 1))
        p.piece.at = k > 0.985 ? AWAY : [p.way[0] * 0.5 * k, Y - drop * drop * (p.step === 2 ? 0 : 900), (p.step === 2 ? -1 : 1) * Math.min(1, k * 3) * (p.step === 2 ? 40 : 120) - (p.step === 2 ? drop * 2600 : 0)]
        p.piece.spin = p.step === 3 ? drop * (n % 2 ? 1.4 : -1.2) : 0
      })
      main.at = [0, Y, 0]
      go(inserted, step >= 1 ? 1 : 0, 60)
      const q = clamp(inserted.x, 0, 1)
      parts.at = q > 0.01 ? [0, Y, (1 - q) * 300] : AWAY
      go(ribs, step === 2 ? 1 : 0, 34)
      const r = clamp(ribs.x, 0, 1)
      const belts = r < 0.01 ? [] : LINKS.map(([a, b]) => ({ path: [[a[0], a[1] + Y], [b[0], b[1] + Y]] as P2[], z: T / 2 + 2, width: 3, shown: r }))
      return { belts, busy: busy || time < READY }
    }
  },
}
