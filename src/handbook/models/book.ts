import { DARK, METAL, RUBBER, Shape, TAU, holesOn, soften, type P2 } from '../../lib/solid/shapes'
import { READY, clamp, ease, spring } from '../drawing'
import { AWAY, GRAPHITE, GREEN, HOT, PALE, SILVER, at, ball, bar, block, circle, loop, mix, plate, tubeY, wheel, type Spec } from '../kit'
import type { Belt, Piece } from '../scene'

// The design book as a pop-up book. Pages bend as they turn, and what each chapter is about swings
// up out of them. The second slider works it.

const W = 400 // one page, from the spine out
const H = 290 // half its height
const TOP = 46 // where the pages lie
const STRIPS = 7
const N = 4
const PAPER = { tint: [0.97, 0.965, 0.945] as [number, number, number], shine: 0.1 }

/** One mechanism: pieces around a hinge on the page, and where they are when it's worked by m, 0 to 1. */
interface Pop {
  hinge: P2
  pieces: Piece[]
  pose: (m: number) => { at: [number, number, number?]; spin?: number }[]
  belts?: (m: number) => Belt[]
}
const spot = (x: number, y: number, a: number): P2 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]

export const book: Spec = {
  view: { high: 640, wide: 1120, down: 110, reach: 900, yaw: 0.3, pitch: 0.36 },
  card: { high: 600, wide: 1080, down: 80 },
  start: { page: 0, work: 40 },
  play: { v: { page: 2, work: 100 } },
  controls: [
    { kind: 'tabs', id: 'page', n: N },
    { kind: 'slide', id: 'work', min: 0, max: 100, step: 1, show: (v) => `${v}%` },
  ],
  line: ({ page }, w) => w[`line${page}`],
  words: {
    en: {
      page: 'Chapter', page0: 'Telescope', page1: 'Muscle', page2: 'Slapdown', page3: 'Pivot', work: 'Work it',
      line0: 'The climbing telescope: strength first, friction second.',
      line1: 'The muscle climber: the rope runs twice, so each part of it pulls half.',
      line2: 'The slapdown: simple, and open to hits. A low pivot helps it close.',
      line3: 'The pivot: a chain that has to stay tight.',
      note: 'Four chapters from the book. The mechanisms show the idea and aren’t to scale.',
    },
    he: {
      page: 'פרק', page0: 'טלסקופית', page1: 'שריר', page2: 'סלאפ דאון', page3: 'זיוות', work: 'להזיז',
      line0: 'טלסקופית טיפוס: קודם חוזק, אחר כך חיכוך.',
      line1: 'טיפוס שריר: החוט עובר פעמיים, אז כל חלק שלו מושך חצי.',
      line2: 'סלאפ דאון: פשוט, וחשוף לפגיעות. ציר נמוך עוזר לו להיסגר.',
      line3: 'זיוות: שרשרת שחייבת להישאר מתוחה.',
      note: 'ארבעה פרקים מהספר. המכלולים מראים את הרעיון, ולא בקנה מידה.',
    },
  },
  make: (scene) => {
    // ----- The cover and the pages that stay down -----
    const cover = new Shape()
    block(cover, -W - 16, 0, W + 16, 9, -H - 14, H + 14, HOT, 4)
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-W, -3] : [3, W]
      block(cover, a, 9, b, TOP - 8, -H, H, PAPER)
      // The sides of the paper
      for (let y = 15; y < TOP - 8; y += 6) cover.edges([[a, y], [b, y]], -H, H)
    }
    scene.add(cover)

    /** What's printed on a page: x from the spine out, on the side y faces. */
    const print = (s: Shape, x0: number, x1: number, seed: number, y: number, up: number) => {
      const ink = { tint: [0.42, 0.42, 0.43] as [number, number, number], shine: 0 }
      const line = (a: number, b: number, z: number, h: number, p: typeof ink) => {
        const [l, r] = [Math.max(a, x0), Math.min(b, x1)]
        if (r - l > 1) s.slab({ outer: [[l, y], [r, y], [r, y + 0.8], [l, y + 0.8]], holes: [], from: z, to: z + h, bare: true }, p)
      }
      const [y0] = [y]
      y = up > 0 ? y0 : y0 - 0.8
      line(44, 200 + (seed % 3) * 30, -H + 46, 15, HOT)
      for (let i = 0; i < 13; i++) line(44, W - 48 - ((i * 37 + seed * 53) % 90) * (i % 4 === 3 ? 1.7 : 0.35), -H + 96 + i * 34, 6, ink)
    }

    // ----- The pages that turn, each a chain of strips so it can bend -----
    const w = (W - 6) / STRIPS
    const page = (seed: number, front: boolean, back: boolean) =>
      Array.from({ length: STRIPS }, (_, i) => {
        const s = new Shape()
        const [a, b] = [i * w, (i + 1) * w]
        s.slab({ outer: [[0, -1], [w, -1], [w, 1], [0, 1]], holes: [], from: -H, to: H, bare: true }, PAPER)
        // Lines only around the whole page
        for (const z of [-H, H]) s.edges([[0, 1], [w, 1]], z, z)
        if (i === STRIPS - 1) s.edges([[w, 1], [w, 1]], -H, H)
        const local = new Shape()
        if (front) print(local, a, b, seed, 1.1, 1)
        if (back) print(local, a, b, seed + 1, -1.1, -1)
        const raw = local.raw()
        if (raw.pos.length) {
          const own = s.raw()
          own.pos.push(...raw.pos.map(([x, y, z]): [number, number, number] => [x - a, y, z]))
          own.nrm.push(...raw.nrm)
          own.paint.push(...raw.paint)
        }
        return scene.add(s)
      })
    // The first left page and the last right one never turn
    const fixed = [page(7, false, true), page(4, true, false)]
    const leaves = Array.from({ length: N - 1 }, (_, i) => ({ strips: page(i + 1, true, true), k: { x: 0, v: 0 } }))
    const lay = (strips: Piece[], k: number, right: number, left: number) => {
      let [x, y] = [3 * Math.cos(Math.PI * k), mix(right, left, k)]
      const lag = 0.055 * Math.sin(Math.PI * clamp(k, 0, 1))
      strips.forEach((p, i) => {
        // The outer end hangs back a little, and lands last
        const a = Math.PI * clamp(k - i * lag * 0.55 + lag * 0.5, 0, 1)
        p.at = [x, y, 0]
        p.spin = a
        x += w * Math.cos(a)
        y += w * Math.sin(a)
      })
    }
    const rows = TOP - 7

    // ----- What pops up -----
    const add = (f: (s: Shape) => void) => {
      const s = new Shape()
      f(s)
      return Object.assign(scene.add(s, AWAY), { over: TOP + 1.5 })
    }
    const foot = (s: Shape, half: number, deep = 44) => block(s, -half, 0, half, 12, -deep, deep, GRAPHITE, 4)
    const hook: P2[] = soften([[-13, 0], [13, 0], [13, 44], [40, 44], [54, 58], [54, 84], [34, 84], [34, 68], [13, 68], [-13, 68]], 6)
    const rope = (path: P2[], width = 5): Belt => ({ path, z: 0, width, shown: 1, tint: HOT })

    const telescope: Pop = {
      hinge: [-10, 0],
      pieces: [
        add((s) => {
          foot(s, 60)
          tubeY(s, 12, 235, 0, 0, 58, 58)
          for (const z of [-33, 29]) plate(s, soften([[-58, 12], [58, 12], [31, 120], [-31, 120]], 8), [circle(-34, 34, 9), circle(34, 34, 9)], z, 4, GRAPHITE)
        }),
        add((s) => {
          tubeY(s, 22, 235, 0, 0, 44, 44, PALE)
          block(s, -28, 206, 28, 236, -28, 28, DARK, 4)
        }),
        add((s) => {
          tubeY(s, 30, 235, 0, 0, 30, 30)
          plate(s, hook.map(([x, y]): P2 => [x, y + 224]), [], -7, 14, HOT)
        }),
      ],
      pose: (m) => [{ at: [0, 0] }, { at: [0, m * 165] }, { at: [0, m * 320] }],
    }

    const HUB: P2 = [70, 60]
    const DRUM: P2 = [-170, 52]
    const tip = (m: number): { a: number; p: P2 } => {
      const a = mix(-0.95, 0.12, m)
      return { a, p: [HUB[0] + spot(0, 262, a)[0], HUB[1] + spot(0, 262, a)[1]] }
    }
    const muscle: Pop = {
      hinge: [0, 0],
      pieces: [
        add((s) => {
          block(s, -214, 0, 116, 12, -44, 44, GRAPHITE, 4)
          for (const z of [-36, 30]) {
            plate(s, soften([[24, 12], [116, 12], [90, 84], [50, 84]], 10), [circle(...HUB, 10)], z, 6, SILVER)
            plate(s, soften([[-212, 12], [-128, 12], [-146, 78], [-194, 78]], 10), [circle(...DRUM, 10)], z, 6, SILVER)
          }
          bar(s, ...HUB, 9, -42, 42)
        }),
        add((s) => {
          bar(s, 0, 0, 22, -29, 29, METAL)
          bar(s, 0, 0, 9, -42, 42, DARK, 6)
          for (const z of [-29, 25]) s.slab({ outer: circle(0, 0, 30), holes: holesOn(5, 19, 5), from: z, to: z + 4 }, DARK, at(0, 0))
        }),
        add((s) => {
          tubeY(s, -16, 286, 0, 0, 44, 44, PALE)
          plate(s, hook.map(([x, y]): P2 => [x, y + 280]), [], -7, 14, HOT)
          bar(s, 0, 262, 17, -34, 34, METAL)
        }),
      ],
      pose: (m) => [{ at: [0, 0] }, { at: DRUM, spin: m * 7 }, { at: HUB, spin: tip(m).a }],
      belts: (m) => {
        const { p } = tip(m)
        return [rope([[DRUM[0], DRUM[1] + 22], [p[0] - 6, p[1] + 17]]), rope([[DRUM[0] + 30, DRUM[1] - 22], [p[0], p[1] - 17]])]
      },
    }

    const AXLE: P2 = [-70, 46]
    const FAR: P2 = [252, 26]
    const armOut = (m: number) => mix(1.62, 0.02, m)
    const intake: Pop = {
      hinge: [0, 0],
      pieces: [
        add((s) => {
          block(s, -150, 0, 0, 12, -150, 150, GRAPHITE, 4)
          for (const z of [-138, 132]) plate(s, soften([[-122, 12], [-22, 12], [-46, 72], [-94, 72]], 10), [circle(...AXLE, 9)], z, 6, SILVER)
          bar(s, ...AXLE, 8, -146, 146)
        }),
        add((s) => {
          for (const z of [-124, 118]) plate(s, soften([[-24, -20], [40, -24], [150, 0], [276, 2], [280, 46], [220, 56], [120, 48], [20, 24], [-24, 20]], 11), [circle(0, 0, 9), soften([[60, 2], [130, 12], [128, 32], [66, 20]], 7), circle(190, 26, 13)], z, 6, SILVER)
          for (const x of [84, 160]) bar(s, x, 34, 6, -118, 118, METAL)
        }),
        ...[FAR, [190, 26] as P2].map((_, i) =>
          add((s) => {
            const r = i ? 20 : 30
            for (const z of [-88, -44, 0, 44, 88]) wheel(s, r, 34, i ? RUBBER : GREEN, 0, 0, z)
            bar(s, 0, 0, 6, -122, 122, METAL, 6)
          }),
        ),
        add((s) => {
          const b = ball(46).raw()
          const own = s.raw()
          own.pos.push(...b.pos)
          own.nrm.push(...b.nrm)
          own.lines.push(...b.lines)
          own.paint.push(...b.paint)
        }),
      ],
      pose: (m) => {
        const a = armOut(m)
        const on = (p: P2): P2 => [AXLE[0] + spot(...p, a)[0], AXLE[1] + spot(...p, a)[1]]
        // The piece comes in at the end of the way
        const in_ = ease(clamp((m - 0.8) / 0.2, 0, 1))
        return [{ at: [0, 0] }, { at: AXLE, spin: a }, { at: on(FAR), spin: a - m * 9 }, { at: on([190, 26]), spin: a + m * 9 }, { at: [mix(318, 262, in_), 46], spin: in_ * 1.4 }]
      },
    }

    const SMALL: P2 = [-150, 62]
    const BIG: P2 = [30, 170]
    const chain = loop(SMALL, 26, BIG, 78)
    const sprocket = (s: Shape, r: number, n: number, holes: P2[][]) =>
      s.slab({ outer: Array.from({ length: n * 4 }, (_, i): P2 => {
        const q = r * (i % 4 < 2 ? 1 : 0.9)
        const a = (i / (n * 4)) * TAU
        return [q * Math.cos(a), q * Math.sin(a)]
      }), holes, from: -5, to: 5, fine: true }, METAL)
    const pivot: Pop = {
      hinge: [0, 0],
      pieces: [
        add((s) => {
          block(s, -200, 0, 110, 12, -56, 56, GRAPHITE, 4)
          for (const z of [-50, 44]) {
            plate(s, soften([[-30, 12], [92, 12], [62, 194], [0, 194]], 14), [circle(...BIG, 12), soften([[2, 40], [60, 40], [48, 118], [14, 118]], 9)], z, 6, SILVER)
            plate(s, soften([[-196, 12], [-104, 12], [-122, 90], [-178, 90]], 12), [circle(...SMALL, 10)], z, 6, SILVER)
          }
          bar(s, ...BIG, 11, -58, 58)
          // Two bolts that pull the motor back and tighten the chain
          for (const z of [-20, 20]) bar(s, -150, 24, 5, z - 5, z + 5, HOT)
        }),
        add((s) => {
          sprocket(s, 29, 12, holesOn(4, 16, 4))
          bar(s, 0, 0, 9, -56, 56, DARK, 6)
        }),
        add((s) => sprocket(s, 82, 34, holesOn(6, 50, 15))),
        add((s) => {
          for (const z of [-26, 20]) plate(s, soften([[-30, -26], [40, -26], [270, -14], [284, 0], [270, 14], [40, 26], [-30, 26]], 9), [circle(0, 0, 12), ...[80, 130, 180, 230].map((x) => circle(x, 0, 11 - x / 60))], z, 6, PALE)
          bar(s, 264, 0, 24, -38, 38, HOT)
        }),
      ],
      pose: (m) => {
        const a = mix(-0.35, 1.2, m)
        return [{ at: [0, 0] }, { at: SMALL, spin: (a + 0.35) * 3 }, { at: BIG, spin: a }, { at: BIG, spin: a }]
      },
      belts: (m) => [{ path: chain, z: 0, width: 11, shown: 1, run: m * 121 }],
    }

    const pops = [telescope, muscle, intake, pivot].map((p) => ({ ...p, up: { x: 0, v: 0 } }))
    const work = { x: 0, v: 0 }
    return ({ dt, time, still, v }) => {
      let busy = time < READY
      const go = (s: { x: number; v: number }, want: number, stiff: number) => {
        if (still) Object.assign(s, { x: want, v: 0 })
        else spring(s, want, stiff, dt)
        busy ||= s.v !== 0 || s.x !== want
      }
      // First everything folds, then the pages turn, then the chapter stands up
      const down = pops.every((p, i) => i === v.page || p.up.x < 0.02)
      leaves.forEach((l, i) => {
        const want = i < v.page ? 1 : 0
        // Pages go one after the other
        const wait = !still && (want ? i > 0 && leaves[i - 1].k.x < 0.22 : i < N - 2 && leaves[i + 1].k.x > 0.78)
        if (down && !wait) go(l.k, want, 26)
        else busy ||= l.k.x !== want
        lay(l.strips, l.k.x, rows + (N - 1 - i) * 2.4, rows + (i + 1) * 2.4)
      })
      lay(fixed[0], 1, rows, rows)
      lay(fixed[1], 0, rows, rows)
      const flat = leaves.every((l, i) => Math.abs(l.k.x - (i < v.page ? 1 : 0)) < 0.03)
      const belts: Belt[] = []
      const floor = TOP + 3
      go(work, time < READY - 0.6 && !still ? 0 : v.work / 100, 40)
      pops.forEach((p, i) => {
        const want = i === v.page && flat && (time > 0.05 || still) ? 1 : 0
        // The first one is part of the ink drawing: it's already standing
        if (i === v.page && time < 0.1) p.up.x = 1
        go(p.up, want || (i === v.page && time < 0.1) ? 1 : 0, want ? 46 : 150)
        const k = clamp(p.up.x, 0, 1)
        if (k < 0.02) return p.pieces.forEach((q) => (q.at = AWAY))
        // Lies on the right page, and sinks all the way into the paper at the end
        const a = (k - 1) * (Math.PI / 2)
        const sink = (1 - clamp(k / 0.35, 0, 1)) ** 2 * 300
        const pose = p.pose(clamp(work.x, 0, 1) * ease((k - 0.55) / 0.45))
        const put = (x: number, y: number): P2 => {
          const q = spot(x, y, a)
          return [p.hinge[0] + q[0], floor + q[1] - sink]
        }
        p.pieces.forEach((q, j) => {
          const [x, y] = put(pose[j].at[0], pose[j].at[1])
          q.at = [x, y, 20]
          q.spin = a + (pose[j].spin ?? 0)
        })
        if (k > 0.9 && p.belts) for (const b of p.belts(clamp(work.x, 0, 1) * ease((k - 0.55) / 0.45))) belts.push({ ...b, shown: clamp((k - 0.9) * 12, 0, 1), z: b.z + 20, path: b.path.map(([x, y]) => put(x, y)) })
      })
      return { belts, busy }
    }
  },
}
