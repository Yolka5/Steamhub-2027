import type { ShelfKind, Specs } from '../shelf'
import type { Vec3 } from '../step/engine'
import type { Mesh } from './mesh'
import { hex, hole, ring, Shape, TAU, type P2, type Paint, type Place } from './shapes'

// The COTS shelf and the catalog in 3D, built from the sizes in the item's name. Diameters, widths,
// teeth and bores are real. What a name doesn't say (spokes, rollers, hub) is a typical one.

const METAL: Paint = { tint: [0.83, 0.845, 0.86], shine: 1 }
const STEEL: Paint = { tint: [0.66, 0.68, 0.7], shine: 1 }
const DARK: Paint = { tint: [0.27, 0.28, 0.3], shine: 0.7 }
const PLASTIC: Paint = { tint: [0.36, 0.37, 0.39], shine: 0.25 }
const RUBBER: Paint = { tint: [0.25, 0.25, 0.26], shine: 0.1 }
const COPPER: Paint = { tint: [0.8, 0.5, 0.3], shine: 0.8 }
const COLOR: Record<string, Paint['tint']> = {
  Green: [0.3, 0.68, 0.4],
  Orange: [0.96, 0.52, 0.18],
  Blue: [0.25, 0.47, 0.85],
  Red: [0.83, 0.26, 0.25],
  Purple: [0.55, 0.36, 0.78],
  White: [0.9, 0.9, 0.88],
  Yellow: [0.93, 0.77, 0.25],
  Grey: [0.58, 0.59, 0.6],
}
/** On soft wheels the colour tells how hard they are. On others it only counts when the name says it. */
const rubber = (s: Specs, name: string): Paint =>
  s.color && COLOR[s.color] && (/Compliant|Flex|Star|Stealth/.test(s.type ?? '') || name.toLowerCase().includes(s.color.toLowerCase())) ? { tint: COLOR[s.color], shine: 0.15 } : RUBBER

/** Millimetres in "9mm", "15 mm", `1/2"`, `1"` or "0.875 in". */
function mm(text: string | undefined): number | null {
  const m = text?.match(/(?:(\d+)[ -])?(\d+)\/(\d+)|(\d*\.?\d+)/)
  if (!m) return null
  const n = m[3] ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : Number(m[4])
  return n > 0 ? (/mm/i.test(text!) ? n : n * 25.4) : null
}

/** How far apart the teeth are, along the pitch circle or the belt. */
const PITCH: [RegExp, number][] = [
  [/35/, 9.525],
  [/25/, 6.35],
  [/2 ?mm/i, 2],
  [/GT2|3 ?mm/i, 3],
  [/5 ?mm/i, 5],
]
const pitchOf = (s: Specs) => PITCH.find(([re]) => re.test(s.pitch ?? ''))?.[1]

/** Bores whose name has no size in it. */
const NAMED: [RegExp, number][] = [
  [/XS|Falcon|Kraken/, 8],
  [/XL|HXL/, 22],
  [/MAXSpline/, 30],
  [/Bearing/, 28.575],
]
const boreSize = (s: Specs) => NAMED.find(([re]) => re.test(s.bore ?? ''))?.[1] ?? mm(s.bore) ?? 12.7
const boreOf = (s: Specs, most: number) => {
  const across = Math.min(boreSize(s), most)
  return /hex|hxl/i.test(s.bore ?? 'hex') ? hex(across) : ring(across / 2, 40)
}

const toothed = (kind: ShelfKind) => kind === 'pulley' || kind === 'sprocket' || kind === 'gear' || kind === 'pinion'
/** Pieces of a wheel sold by themselves: the name has a wheel in it, but it isn't one. */
const PIECE = /plate|hub|axle|adapter|roller|kit|tread|bundle|disc|tubing|mount|screw|spacer|caster|upgrade|drive base|am14u|cone|flap|extrusion|web|printer|flywheel for/i
/** Has teeth, but isn't a flat round gear. */
const ODD = /bevel|worm|rack|bundle|kit|housing|roller|lantern|dog gear|extension|spacer|drive v2/i

/** Whether the name says enough to build it. */
export function hasShelfSolid(kind: ShelfKind, s: Specs, name = '') {
  if (toothed(kind)) return !!s.teeth && !ODD.test(name)
  if (kind === 'belt') return !!s.teeth && !!pitchOf(s) && !/bundle/i.test(name)
  if (kind === 'motor') return !!s.motor && !!MOTOR[s.motor] && !/pulsar/i.test(name)
  // A flex wheel with teeth is two flaps, not a round wheel
  return kind === 'wheel' && !!s.dia && !(s.type === 'Flex' && s.teeth) && !PIECE.test(name.replace(/(dead|live) hub/i, ''))
}

export function shelfSolid(kind: ShelfKind, s: Specs, name = '', printed = false): Mesh {
  if (kind === 'wheel') return wheel(s, name)
  if (kind === 'belt') return belt(s, /double sided/i.test(name))
  if (kind === 'motor') return motor(s)
  return teethed(kind, s, name, printed)
}

// ---------- Pulleys, sprockets, gears, pinions ----------

function teethed(kind: ShelfKind, s: Specs, name: string, printed: boolean): Mesh {
  const paint: Paint = printed ? { tint: [0.98, 0.5, 0.16], shine: 0 } : /steel/i.test(name) ? STEEL : /plastic/i.test(name) ? PLASTIC : METAL
  const teeth = Math.max(6, s.teeth ?? 24)
  // A gear's own pitch is in its name: 20 DP is twenty teeth to an inch across
  const dp = Number(/\b(\d{2}) ?dp\b/i.exec(name)?.[1] ?? 20)
  const step = pitchOf(s) ?? (kind === 'sprocket' ? 6.35 : kind === 'pulley' ? 5 : (25.4 / dp) * Math.PI)
  const R = (teeth * step) / TAU
  const [out, deep] = kind === 'pulley' ? [0, step * 0.4] : [step * 0.3, step * 0.38]
  const rim = Array.from({ length: teeth }, (_, i) => [0, 0.2, 0.55, 0.75].map((k, j): P2 => {
    const a = ((i + k) / teeth) * TAU
    const r = j === 1 || j === 2 ? R + out : R - deep
    return [r * Math.cos(a), r * Math.sin(a)]
  })).flat()
  const bore = hole(boreOf(s, (R - deep) * 1.3))
  const w = mm(s.width) ?? (kind === 'sprocket' ? 3 : kind === 'pulley' ? 9 : 12.7)
  const shape = new Shape().slab({ outer: rim, holes: [bore], from: 0, to: w }, paint)
  if (kind === 'pulley') for (const from of [-1.2, w]) shape.slab({ outer: ring(R + step * 0.35), holes: [bore], from, to: from + 1.2 }, paint)
  return shape.mesh()
}

// ---------- Belts ----------

/** A closed belt, laid around two equal pulleys, teeth inside. */
function belt(s: Specs, both: boolean): Mesh {
  const step = pitchOf(s) ?? 5
  const long = s.teeth! * step
  const w = mm(s.width) ?? 9
  // The ends as round as a middling pulley, never tighter than the belt can bend
  const R = Math.min(long / TAU, Math.max(long * 0.07, step * 2.4))
  const half = (long - TAU * R) / 4
  /** The point this far along the belt, moved in or out. */
  const at = (d: number, off: number): P2 => {
    const turn = Math.PI * R
    let u = ((d % long) + long) % long
    if (u < 2 * half) return [-half + u, -R - off]
    u -= 2 * half
    if (u < turn) return [half + (R + off) * Math.sin(u / R), -(R + off) * Math.cos(u / R)]
    u -= turn
    if (u < 2 * half) return [half - u, R + off]
    u -= 2 * half
    return [-half - (R + off) * Math.sin(u / R), (R + off) * Math.cos(u / R)]
  }
  const back = step * 0.28
  const deep = step * 0.42
  const teeth = (from: number, out: number) =>
    Array.from({ length: s.teeth! }, (_, i) => ([[0.18, 0], [0.27, 0.72], [0.4, 1], [0.6, 1], [0.73, 0.72], [0.82, 0]] as const).map(([k, h]) => at((i + k) * step, from + h * out))).flat()
  const outer = both ? teeth(back, deep) : Array.from({ length: s.teeth! * 2 }, (_, i) => at((i / 2) * step, back))
  const inner = teeth(0, -deep)
  return new Shape().slab({ outer, holes: [hole(inner)], from: 0, to: w }, { tint: [0.24, 0.24, 0.25], shine: 0.2 }).mesh()
}

// ---------- Wheels ----------

/** The openings between `n` spokes, from radius a to b. `lean`: how far a spoke swings on its way out. */
function windows(n: number, a: number, b: number, thick: number, lean = 0): P2[][] {
  const steps = 10
  const side = (i: number, r: number, k: number) => (i / n) * TAU + lean * ((r - a) / (b - a)) + (k * thick) / 2 / r
  const at = (r: number, t: number): P2 => [r * Math.cos(t), r * Math.sin(t)]
  const mix = (x: number, y: number, k: number) => x + (y - x) * (k / steps)
  return Array.from({ length: n }, (_, i) => {
    const out: P2[] = []
    for (let k = 0; k <= steps; k++) out.push(at(a, mix(side(i, a, 1), side(i + 1, a, -1), k)))
    for (let k = 1; k <= steps; k++) out.push(at(mix(a, b, k), side(i + 1, mix(a, b, k), -1)))
    for (let k = 1; k <= steps; k++) out.push(at(b, mix(side(i + 1, b, -1), side(i, b, 1), k)))
    for (let k = 1; k < steps; k++) out.push(at(mix(b, a, k), side(i, mix(b, a, k), 1)))
    return out
  })
}

/** A tyre with round shoulders. */
const tyre = (R: number, r: number, w: number, soft: number): P2[] => {
  const curve = Array.from({ length: 7 }, (_, i): P2 => [Math.sin((i / 6) * (Math.PI / 2)) * soft, (1 - Math.cos((i / 6) * (Math.PI / 2))) * soft])
  return [[r, 0], ...curve.map(([x, y]): P2 => [R - soft + x, y]), ...curve.map(([x, y]): P2 => [R - soft + x, w - y]).reverse(), [r, w]]
}

function wheel(s: Specs, name: string): Mesh {
  const R = (s.dia! * 25.4) / 2
  const color = rubber(s, name)
  const type = s.type ?? (/alumi?num/i.test(name) ? 'Traction' : 'Intake')
  const shape = new Shape()
  const w = mm(s.width) ?? (type === 'Mecanum' ? Math.max(25, R * 0.75) : type === 'Vectored' ? R * 0.9 : Math.min(25.4, R * 0.9))
  const bore = hole(boreOf(s, R * 0.8))
  const hub = Math.max(R * 0.27, Math.min(boreSize(s), R * 0.8) * 0.5 * 1.45)

  if (type === 'Omni' || type === 'Mecanum' || type === 'Vectored') {
    const omni = type === 'Omni'
    const n = omni ? (R < 32 ? 7 : 9) : R < 32 ? 8 : 10
    const thick = omni ? R * 0.17 : R * 0.2
    const inside = R - thick
    // A roller is a barrel: its outside follows the wheel's own circle
    const lie = omni ? 1 : 0.5
    const reach = omni ? Math.min((TAU * inside) / n / 2.9, w * 1.4) : (w / 2) * Math.SQRT2 * 0.92
    const barrel: P2[] = [[thick * 0.25, -reach], ...Array.from({ length: 13 }, (_, i): P2 => {
      const z = -reach + (i / 12) * 2 * reach
      return [Math.max(thick * 0.45, Math.sqrt(R * R - z * z * lie) - inside), z]
    }), [thick * 0.25, reach]]
    const rows = omni ? [0.27, 0.73] : [0.5]
    rows.forEach((row, q) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + q / 2) / n) * TAU
        const up: Vec3 = [Math.cos(a), Math.sin(a), 0]
        const along: Vec3 = [-Math.sin(a), Math.cos(a), 0]
        const k = Math.SQRT1_2
        const z: Vec3 = omni ? along : [along[0] * k, along[1] * k, k]
        const y: Vec3 = omni ? [0, 0, -1] : [along[0] * k, along[1] * k, -k]
        const place: Place = { o: [up[0] * inside, up[1] * inside, w * row], x: up, y, z }
        shape.spin(barrel, color, { place, sides: 20 })
        shape.spin([[0, -reach - 1], [thick * 0.25, -reach - 1], [thick * 0.25, reach + 1], [0, reach + 1]], STEEL, { place, sides: 10 })
      }
    })
    const core = inside - thick * (omni ? 0.6 : 1.05)
    const body = omni ? METAL : type === 'Vectored' ? PLASTIC : METAL
    const open = core - hub > 8 ? windows(5, hub * 1.15, core * 0.86, R * 0.13) : []
    shape.slab({ outer: ring(core), holes: [bore, ...open], from: w * 0.04, to: w * 0.96 }, body)
    // The plates that hold the roller pins
    const plate = Math.max(1, w * 0.05)
    const edge = inside + thick * (omni ? 0.15 : 0.1)
    const spots = omni ? [0, w / 2 - plate / 2, w - plate] : [0, w - plate]
    for (const from of spots) shape.slab({ outer: ring(edge), holes: [bore, ...open], from, to: from + plate }, omni ? DARK : body)
    return shape.mesh()
  }

  if (type === 'Star') {
    // Bent arms with no rim
    const n = s.teeth ?? 6
    const arms = Array.from({ length: n * 24 }, (_, i): P2 => {
      const t = i / (n * 24)
      const k = (1 + Math.cos(t * n * TAU)) / 2
      const r = hub * 1.35 + (R - hub * 1.35) * k ** 1.7
      const a = t * TAU + 0.35 * ((r - hub) / (R - hub))
      return [r * Math.cos(a), r * Math.sin(a)]
    })
    return shape.slab({ outer: arms, holes: [bore], from: 0, to: w }, color).mesh()
  }

  if (type === 'Compliant' || type === 'Flex') {
    // One piece of rubber: a rim on bent spokes, with a harder core
    const core = hub * 0.92
    const open = windows(R < 30 ? 6 : 8, hub * 1.18, R * 0.85, R * 0.085, 0.6)
    shape.slab({ outer: ring(R, 96), holes: [hole(ring(core)), ...open], from: 0, to: w }, color)
    return shape.slab({ outer: ring(core), holes: [bore], from: -0.4, to: w + 0.4 }, PLASTIC).mesh()
  }

  if (type === 'Flywheel') {
    shape.spin([[R * 0.8, 0], [R - 1, 0], [R, 1], [R, w - 1], [R - 1, w], [R * 0.8, w]], STEEL, { closed: true, sides: 96 })
    return shape.slab({ outer: ring(R * 0.8), holes: [bore, ...windows(6, hub * 1.2, R * 0.68, R * 0.14)], from: w * 0.25, to: w * 0.75 }, METAL).mesh()
  }

  // Stealth, Colson, traction, intake: a tyre on a hub
  const solid = type === 'Colson' || type === 'Intake'
  const inside = R * (type === 'Colson' ? 0.72 : 0.78)
  shape.spin(tyre(R, inside, w, Math.min(w * 0.3, R * (type === 'Traction' ? 0.03 : 0.1))), color, { closed: true, sides: 96 })
  const body = type === 'Traction' ? METAL : PLASTIC
  shape.slab({ outer: ring(inside), holes: [bore, ...(solid ? [] : windows(6, hub * 1.2, inside * 0.88, R * 0.11))], from: w * 0.14, to: w * 0.86 }, body)
  return shape.slab({ outer: ring(hub), holes: [bore], from: 0, to: w }, body).mesh()
}

// ---------- Motors ----------

interface Motor {
  /** Diameter and length of the body, then of the shaft, in mm. */
  d: number
  long: number
  shaft: [number, number]
  /** The round step on the face that centres it. */
  pilot: number
  style: 'can' | 'fins' | 'brushed' | 'flat'
  bump?: boolean
}
// From the makers' pages where they give them: Kraken X60 and X44 (WCP), NEO and NEO 550 (REV)
const MOTOR: Record<string, Motor> = {
  'Kraken X60': { d: 60, long: 75, shaft: [8, 31.75], pilot: 19.05, style: 'fins', bump: true },
  'Kraken X44': { d: 44, long: 75, shaft: [8, 31.75], pilot: 19.05, style: 'fins', bump: true },
  'Falcon 500': { d: 60, long: 81, shaft: [8, 31], pilot: 19.05, style: 'fins', bump: true },
  NEO: { d: 60, long: 58.25, shaft: [8, 35], pilot: 19.05, style: 'can' },
  'NEO 2.0': { d: 60, long: 58.25, shaft: [8, 35], pilot: 19.05, style: 'can' },
  'NEO Vortex': { d: 60, long: 62, shaft: [12.7, 6], pilot: 19.05, style: 'flat' },
  'NEO 550': { d: 35, long: 44.5, shaft: [3.175, 7], pilot: 13, style: 'can' },
  Minion: { d: 46, long: 60, shaft: [8, 25], pilot: 19.05, style: 'can' },
  CIM: { d: 63.5, long: 110, shaft: [8, 32], pilot: 19.05, style: 'brushed' },
  '775': { d: 44.2, long: 66, shaft: [5, 17], pilot: 17.5, style: 'brushed' },
  BAG: { d: 40.6, long: 70, shaft: [4, 20], pilot: 13, style: 'brushed' },
}

function motor(s: Specs): Mesh {
  const m = MOTOR[s.motor!]
  const R = m.d / 2
  const L = m.long
  const c = R * 0.06
  const shape = new Shape()
  const nose = m.style === 'brushed' ? STEEL : METAL
  // The front end, the body, the back end
  const front = L - R * 0.28
  if (m.style === 'fins') {
    const n = Math.round((front - R * 0.5) / 4.2)
    const start = R * 0.5
    const step = (front - start) / n
    const wall: P2[] = [[0, 0], [R - c * 2, 0], [R, c * 2], [R, start]]
    for (let i = 0; i < n; i++) wall.push([R * 0.93, start + i * step], [R * 0.93, start + (i + 0.45) * step], [R, start + (i + 0.45) * step], [R, start + (i + 1) * step])
    shape.spin(wall, DARK, { sides: 72 })
  } else shape.spin([[0, 0], [R - c * 2, 0], [R, c * 2], [R, front]], DARK, { sides: 72 })
  if (m.style === 'can') shape.spin([[R + 0.25, L * 0.3], [R + 0.25, L * 0.36]], STEEL, { sides: 72 })
  if (m.style === 'brushed') {
    // The two wires' ends
    for (const k of [-1, 1]) shape.slab({ outer: [[-3, -1], [3, -1], [3, 1], [-3, 1]], holes: [], from: -7, to: 0 }, COPPER, { o: [k * R * 0.55, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
  }
  if (m.bump) shape.slab({ outer: [[-R * 0.42, 0], [R * 0.42, 0], [R * 0.34, R * 1.08], [-R * 0.34, R * 1.08]], holes: [], from: R * 0.08, to: R * 0.46 }, DARK)
  // The face, with its screw holes
  const small = R < 20
  const holes = small ? 4 : 6
  const screws = Array.from({ length: holes }, (_, i) => {
    const a = ((i + 0.5) / holes) * TAU
    const r = small ? R * 0.72 : m.pilot === 19.05 && R > 28 ? 25.4 : R * 0.72
    return hole(ring(small ? 1.5 : 2.4, 18)).map(([x, y]): P2 => [x + r * Math.cos(a), y + r * Math.sin(a)])
  })
  const lip = L - R * 0.08
  shape.spin([[R, front], [R, L - c], [R - c, L]], nose, { sides: 72 })
  shape.spin([[0, lip], [R - c, lip]], DARK, { sides: 72 })
  shape.slab({ outer: ring(R - c), holes: screws, from: lip, to: L }, nose)
  const up = small ? 2 : 4.7
  if (m.style === 'flat') shape.slab({ outer: ring(m.pilot / 2, 48), holes: [hole(hex(m.shaft[0]))], from: L, to: L + up }, STEEL)
  else shape.spin([[m.pilot / 2, L], [m.pilot / 2, L + up - 0.6], [m.pilot / 2 - 0.6, L + up], [0, L + up]], nose, { sides: 48 })
  const [d, out] = m.shaft
  if (m.style !== 'flat') {
    const top = L + out
    if (m.style === 'fins') {
      // SplineXS: 15 teeth
      const teeth = Array.from({ length: 60 }, (_, i): P2 => [(d / 2) * (i % 4 < 2 ? 1 : 0.86) * Math.cos((i / 60) * TAU), (d / 2) * (i % 4 < 2 ? 1 : 0.86) * Math.sin((i / 60) * TAU)])
      shape.slab({ outer: teeth, holes: [hole(ring(1.9, 20))], from: L + up, to: top, fine: true }, STEEL)
    } else {
      shape.spin([[d / 2, L + up], [d / 2, top - 0.6], [d / 2 - 0.6, top], [0, top]], STEEL, { sides: 32 })
      if (!small && d === 8) shape.slab({ outer: [[-1, 0], [1, 0], [1, 1.2], [-1, 1.2]], holes: [], from: top - 20, to: top - 2 }, METAL, { o: [0, d / 2, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    }
  }
  // The shaft towards you
  return shape.mesh(true)
}
