import { BLACK, DARK, METAL, RUBBER, Shape, hole, holesOn, polar, rect, ring, shift, soften, windows, type P2, type Paint, type Place } from '../lib/solid/shapes'
import type { Lang } from './catalog'
import type { Belt, Scene, V3 } from './scene'

// Common parts for the Handbook's drawings, and what a drawing says about itself: its controls, its
// words and how it moves. Spec.tsx turns that into the big drawing and the one on the card.

export type Vals = Record<string, number>
export type Say = Record<string, string>

export interface Now {
  dt: number
  /** Seconds since the drawing started drawing itself. */
  time: number
  /** Reduced motion: be where you end. */
  still: boolean
  v: Vals
  /** How many times the button was pressed. */
  runs: number
}
export interface Tag {
  id: string
  at: V3
  on: number
}
export type Step = (now: Now) => { belts?: Belt[]; busy: boolean; tags?: Tag[] }
export interface View {
  high: number
  wide: number
  middle?: number
  down?: number
  reach?: number
  yaw: number
  pitch: number
}
export type Control =
  | { kind: 'slide'; id: string; min: number; max: number; step: number; show: (v: number, w: Say) => string }
  /** One of a few; the words are `id` + its number. */
  | { kind: 'pick' | 'tabs'; id: string; n: number }
  | { kind: 'run' }
export interface Spec {
  view: View
  card?: Partial<View>
  start: Vals
  /** What a card shows while a pointer is on it. */
  play: { v?: Vals; run?: boolean }
  /** Press the button once by itself after the drawing is there. */
  first?: boolean
  controls: Control[]
  meters?: (v: Vals, w: Say) => { name: string; to: number; value: string; unit: string }[]
  line?: (v: Vals, w: Say) => string
  tags?: string[]
  words: Record<Lang, Say>
  make: (scene: Scene) => Step
}

export const SILVER: Paint = { tint: [0.86, 0.87, 0.885], shine: 1 }
export const GRAPHITE: Paint = { tint: [0.27, 0.275, 0.29], shine: 0.9 }
export const PALE: Paint = { tint: [0.9, 0.9, 0.89], shine: 0.7 }
export const HOT: Paint = { tint: [1, 0.44, 0.05], shine: 0.3 }
export const BLUE: Paint = { tint: [0.13, 0.25, 0.62], shine: 0.08 }
export const RED: Paint = { tint: [0.72, 0.13, 0.12], shine: 0.08 }
export const YELLOW: Paint = { tint: [0.96, 0.78, 0.16], shine: 0.12 }
export const WOOD: Paint = { tint: [0.8, 0.63, 0.42], shine: 0.08 }
export const GREEN: Paint = { tint: [0.36, 0.66, 0.24], shine: 0.12 }

export const FLAT: Place = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }
export const at = (x: number, y: number, z = 0): Place => ({ ...FLAT, o: [x, y, z] })
export const AWAY: V3 = [0, -6000, 0]
export const mix = (a: number, b: number, k: number) => a + (b - a) * k

const tube = (a: number, b: number, wall = 2.5) => ({ outer: rect(-a / 2, -b / 2, a / 2, b / 2), holes: [hole(rect(-a / 2 + wall, -b / 2 + wall, a / 2 - wall, b / 2 - wall))] })
/** Square tubes along each direction. `wide` is across the picture or into it, `high` is up. */
export const tubeX = (s: Shape, x0: number, x1: number, y: number, z: number, high: number, wide: number, p = SILVER) => s.slab({ ...tube(wide, high), from: x0, to: x1 }, p, { o: [0, y, z], x: [0, 0, -1], y: [0, 1, 0], z: [1, 0, 0] })
export const tubeY = (s: Shape, y0: number, y1: number, x: number, z: number, wide: number, deep: number, p = SILVER) => s.slab({ ...tube(wide, deep), from: y0, to: y1 }, p, { o: [x, 0, z], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] })
export const tubeZ = (s: Shape, z0: number, z1: number, x: number, y: number, wide: number, high: number, p = SILVER) => s.slab({ ...tube(wide, high), from: z0, to: z1 }, p, at(x, y))
export const block = (s: Shape, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, p: Paint, soft = 0) => s.slab({ outer: soft ? soften(rect(x0, y0, x1, y1), soft) : rect(x0, y0, x1, y1), holes: [], from: z0, to: z1 }, p)
/** A round bar through the picture, with small chamfers. */
export const bar = (s: Shape, x: number, y: number, r: number, z0: number, z1: number, p: Paint = DARK, sides = 28) => {
  const c = Math.min(1.5, r * 0.15)
  return s.spin([[0, z0], [r - c, z0], [r, z0 + c], [r, z1 - c], [r - c, z1], [0, z1]], p, { place: at(x, y), sides })
}
/** A plate cut on the router: outside, then what's cut out of it. */
export const plate = (s: Shape, outer: P2[], holes: P2[][], z: number, thick: number, p: Paint = GRAPHITE) => s.slab({ outer, holes: holes.map(hole), from: z, to: z + thick }, p)
export const circle = (x: number, y: number, r: number, n = 32) => shift(ring(r, n), x, y)

/** A Kraken, pointing away from you from `z`. */
export function kraken(s: Shape, x: number, y: number, z: number) {
  s.spin([[0, z - 88], [27, z - 88], [30, z - 85], [30, z - 3], [27, z], [0, z]], BLACK, { place: at(x, y), sides: 40 })
  for (const k of [76, 64, 52, 40, 28]) s.spin([[30, z - k], [31.6, z - k + 1], [31.6, z - k + 5], [30, z - k + 6]], BLACK, { place: at(x, y), sides: 40, bare: true })
}
/** A wheel with spokes you can see turning. */
export function wheel(s: Shape, r: number, wide: number, p: Paint, x = 0, y = 0, z = 0) {
  const n = r > 45 ? 6 : 5
  s.slab({ outer: ring(r, r > 60 ? 72 : 48), holes: [...windows(n, 13, r - Math.max(7, r * 0.2), 6, { lean: 0.35, soft: 2 }), hole(ring(6.4, 6))], from: z - wide / 2, to: z + wide / 2 }, p, at(x, y))
  s.slab({ outer: ring(15, 28), holes: [hole(ring(6.4, 6))], from: z - wide / 2 - 2, to: z + wide / 2 + 2 }, METAL, at(x, y))
}
/** Rubber sleeves along an axle. */
export function roller(s: Shape, x: number, y: number, r: number, z0: number, z1: number, p: Paint = RUBBER, step = 44) {
  bar(s, x, y, 6.4, z0 - 8, z1 + 8, METAL, 6)
  const n = Math.max(1, Math.round((z1 - z0) / step))
  const w = (z1 - z0) / n
  for (let i = 0; i < n; i++) {
    const [a, b] = [z0 + i * w + 3, z0 + (i + 1) * w - 3]
    s.slab({ outer: ring(r, 40), holes: r > 18 ? holesOn(5, r * 0.6, r * 0.17) : [], from: a, to: b }, p, at(x, y))
  }
}
/** A game ball, with spots so you can see it roll. */
export function ball(r: number, p: Paint = YELLOW, z = 0) {
  const s = new Shape()
  const n = 18
  s.spin(Array.from({ length: n + 1 }, (_, i): P2 => {
    const a = -Math.PI / 2 + (i / n) * Math.PI
    return [i % n ? r * Math.cos(a) : 0, z + r * Math.sin(a)]
  }), p, { sides: 40, bare: true })
  const dark: Paint = { tint: [p.tint[0] * 0.55, p.tint[1] * 0.5, p.tint[2] * 0.45], shine: 0.1 }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const [t, u] = [Math.cos(0.8), Math.sin(0.8)]
    const nrm: V3 = [Math.cos(a) * u, Math.sin(a) * u, t]
    s.slab({ outer: ring(r * 0.13, 20), holes: [], from: -r * 0.03, to: r * 0.012, bare: true }, dark, { o: [nrm[0] * r, nrm[1] * r, z + nrm[2] * r], x: [-Math.sin(a), Math.cos(a), 0], y: [-Math.cos(a) * t, -Math.sin(a) * t, u], z: nrm })
  }
  s.edges(ring(r, 56), z, z)
  return s
}

/** A robot's frame seen from the side: rails, cross tubes, wheels. Its front is at x = 0 and it goes back to -long. */
export function frame(s: Shape, long: number, half: number) {
  for (const z of [-half, half]) tubeX(s, -long, 0, 95, z, 50, 26)
  for (const x of [-13, -long + 13]) tubeZ(s, -half + 13, half - 13, x, 95, 26, 50)
  for (const x of [-85, -long + 85]) for (const z of [-half + 48, half - 48]) {
    bar(s, x, 50, 50, z - 19, z + 19, RUBBER, 44)
    s.slab({ outer: ring(34, 40), holes: [...holesOn(6, 21, 6)], from: z - 21, to: z + 21 }, METAL, at(x, 50))
    block(s, x - 45, 104, x + 45, 116, z - 45, z + 45, BLACK, 6)
  }
}
/** Bumpers all around the frame, open towards you so you can see in. */
export function bumpers(s: Shape, long: number, half: number, p: Paint, front = true) {
  if (front) block(s, 2, 55, 82, 185, -half - 95, half + 13, p, 16)
  block(s, -long - 82, 55, -long - 2, 185, -half - 95, half + 13, p, 16)
  block(s, -long - 4, 55, 4, 185, -half - 95, -half - 15, p, 10)
}

/** A belt around two pulleys, tight, starting under the first. */
export function loop(a: P2, ra: number, b: P2, rb: number): P2[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  const dir = Math.atan2(b[1] - a[1], b[0] - a[0])
  const lean = Math.asin((rb - ra) / d)
  const arc = (c: P2, r: number, from: number, to: number): P2[] => Array.from({ length: 21 }, (_, i) => {
    const p = polar(r, dir + mix(from, to, i / 20))
    return [c[0] + p[0], c[1] + p[1]]
  })
  const q = Math.PI / 2
  const path = [...arc(b, rb, -q - lean, q + lean), ...arc(a, ra, q + lean, Math.PI * 1.5 - lean)]
  return [...path, path[0]]
}
