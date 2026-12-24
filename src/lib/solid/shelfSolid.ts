import type { ShelfKind, Specs } from '../shelf'
import type { Vec3 } from '../step/engine'
import type { Mesh } from './mesh'
import {
  BLACK, COLOR, COPPER, DARK, hex, hole, holesOn, lobed, METAL, PLASTIC, polar, ring, roundedHex, RUBBER, Shape, shift, shown, spline, STEEL, TAU, WHITE, windows,
  type P2, type Paint, type Place,
} from './shapes'

// The COTS shelf and the catalog's wheels, drive parts and motors in 3D, built from the sizes in
// the item's name. Diameters, widths, teeth and bores are real. What a name doesn't say (spokes,
// rollers, colour) follows the shops' own photos. The rest of the catalog is in catalogSolid.ts.

const tinted = (color?: string): Paint | null => (color && COLOR[color.toLowerCase()] ? { tint: COLOR[color.toLowerCase()], shine: 0.15 } : null)
/** On AndyMark's soft wheels the colour tells how hard they are. On others it only counts when the name says it. */
const rubber = (s: Specs, name: string): Paint =>
  (/Compliant|Star|Stealth/.test(s.type ?? '') || (!!s.color && name.toLowerCase().includes(s.color.toLowerCase())) ? tinted(s.color) : null) ?? RUBBER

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
  [/SplineXS|Falcon|Kraken/, 8],
  [/SplineXL/, 28.6],
  [/HXL/, 22.2],
  [/MAXSpline/, 30],
  [/Bearing/, 28.575],
  [/Nub/, 8],
]
const boreSize = (s: Specs) => NAMED.find(([re]) => re.test(s.bore ?? ''))?.[1] ?? mm(s.bore) ?? 12.7
const boreOf = (s: Specs, most: number) => {
  const across = Math.min(boreSize(s), most)
  const b = s.bore ?? 'hex'
  if (/SplineXL|MAXSpline/.test(b)) return lobed(across / 2)
  if (/SplineXS|Falcon|Kraken/.test(b)) return spline(across)
  if (/rounded/.test(b)) return roundedHex(across)
  return /hex|hxl/i.test(b) ? hex(across) : ring(across / 2, 40)
}

const toothed = (kind: ShelfKind) => kind === 'pulley' || kind === 'sprocket' || kind === 'gear' || kind === 'pinion'
/** Pieces of a wheel sold by themselves: the name has a wheel in it, but it isn't one. */
const PIECE = /plate|hub|axle|adapter|roller|kit|tread|bundle|disc|tubing|mount|screw|spacer|caster|upgrade|drive base|am14u|cone|flap|extrusion|web|printer|flywheel for/i
/** Has teeth, but isn't a flat round gear. */
const ODD = /bevel|worm|rack|bundle|kit|housing|roller|lantern|dog gear|extension|spacer|drive v2/i

/** Whether the name says enough to build it. */
export function hasShelfSolid(kind: ShelfKind, s: Specs, name = '') {
  if (toothed(kind)) return !!s.teeth && !ODD.test(name.replace(/pulley kit/i, ''))
  if (kind === 'belt') return !!s.teeth && !!pitchOf(s) && !/bundle/i.test(name)
  if (kind === 'motor') return !!s.motor && !!MOTOR[s.motor] && !/pulsar/i.test(name)
  return kind === 'wheel' && !!s.dia && !PIECE.test(name.replace(/(dead|live) hub/i, ''))
}

export function shelfSolid(kind: ShelfKind, s: Specs, name = '', printed = false): Mesh {
  if (kind === 'wheel') return wheel(s, name)
  if (kind === 'belt') return belt(s, /double sided/i.test(name))
  if (kind === 'motor') return motor(s)
  return teethed(kind, s, name, printed)
}

// ---------- Pulleys, sprockets, gears, pinions ----------

/** Aluminium gears are hard-coated: a dull, warm grey. */
const COATED: Paint = { tint: [0.62, 0.61, 0.56], shine: 0.6 }

function teethed(kind: ShelfKind, s: Specs, name: string, printed: boolean): Mesh {
  const has = (re: RegExp) => re.test(name.toLowerCase())
  const gear = kind === 'gear' || kind === 'pinion'
  const alu = has(/alumi?num/)
  const paint: Paint = printed ? { tint: [0.98, 0.5, 0.16], shine: 0 } : has(/plastic|reinforced|printed/) ? PLASTIC : gear && alu ? COATED : gear && !has(/steel|dp gear|\d{2}dp/) ? STEEL : BLACK
  const teeth = Math.max(6, s.teeth ?? 24)
  // A gear's own pitch is in its name: 20 DP is twenty teeth to an inch across
  const dp = Number(/\b(\d{2}) ?dp\b/i.exec(name)?.[1] ?? 20)
  const mod = Number(/\b(\d*\.?\d+) mod\b/i.exec(name)?.[1])
  const step = pitchOf(s) ?? (mod ? mod * Math.PI : kind === 'sprocket' ? 6.35 : kind === 'pulley' ? 5 : (25.4 / dp) * Math.PI)
  const R = (teeth * step) / TAU
  const [out, deep] = kind === 'pulley' ? [0, step * 0.4] : [step * 0.3, step * 0.38]
  const rim = Array.from({ length: teeth }, (_, i) => [0, 0.2, 0.55, 0.75].map((k, j): P2 => polar(j === 1 || j === 2 ? R + out : R - deep, ((i + k) / teeth) * TAU))).flat()
  const root = R - deep
  // A long bar with teeth, to cut gears from
  if (has(/gear stock/)) return new Shape().slab({ outer: rim, holes: [], from: 0, to: shown(305, 2 * R), fine: true }, paint).mesh()
  const bore = hole(boreOf(s, root * 1.5))
  const b = Math.min(boreSize(s), root * 1.5) / 2
  /** Round the bore, as far as a hub or a boss needs. */
  const hub = Math.min(root * 0.92, b * 1.18 + 3)
  const w = mm(s.width) ?? (kind === 'sprocket' ? (step > 8 ? 4 : 2.8) : kind === 'pulley' ? 9 : 12.7)
  const shape = new Shape()

  if (kind === 'sprocket') {
    // A big plate has openings between six arms, a middling one a circle of screw holes
    const cut = root - b > 24 ? windows(6, b + 10, root - 6, 9, { soft: 3 }) : root - b > 8 ? holesOn(root - b > 14 ? 12 : 6, (b * 1.08 + root) / 2, 2.5) : []
    const flat = has(/plate|billet|bearing bore/) || !has(/hub|small|pinion/)
    shape.slab({ outer: rim, holes: [bore, ...(flat ? cut : [])], from: 0, to: w }, paint)
    if (flat) return shape.mesh()
    const rows = has(/double/) && !has(/double hub/) ? 2 : 1
    const far = rows === 2 ? step * 1.05 : 0
    if (rows === 2) shape.slab({ outer: rim, holes: [bore], from: far, to: far + w }, paint)
    return shape.slab({ outer: ring(hub), holes: [bore], from: rows === 2 || has(/double hub/) ? -w * 1.6 : 0, to: far + w * 2.8 }, paint).mesh()
  }

  if (kind === 'pulley') {
    const slice = has(/slice/)
    const nuts = root - hub > 9 ? holesOn(6, (hub + root) / 2, slice ? 3.6 : 2.5) : []
    const dish = !slice && w > 7 && root - hub > 7
    const [lo, hi] = dish ? [w * 0.28, w * 0.72] : [0, w]
    if (dish) shape.slab({ outer: rim, holes: [hole(ring(root - 3.5))], from: 0, to: w }, paint).slab({ outer: ring(hub), holes: [bore], from: 0, to: w }, paint)
    shape.slab({ outer: dish ? ring(root - 3.5) : rim, holes: dish ? [hole(ring(hub)), ...nuts] : [bore, ...nuts], from: lo, to: hi }, paint)
    const edge = dish ? hole(ring(root - 3.5)) : bore
    if (!slice) for (const from of [-1.2, w]) shape.slab({ outer: ring(R + step * 0.35), holes: [edge, ...(dish ? [] : nuts)], from, to: from + 1.2 }, paint)
    return shape.mesh()
  }

  // A gear is dished on both sides once there's room between its teeth and its hub
  const wall = Math.min(4, root * 0.16)
  if (root - wall - hub < 5) return shape.slab({ outer: rim, holes: [bore], from: 0, to: w }, paint).mesh()
  const web = root - wall
  const pocketed = has(/pocket|light/)
  const holes = has(/motionx/) || (!pocketed && web - hub > 14 && has(/maxspline/)) ? holesOn(6, (hub + web) / 2, 2.6) : []
  return shape
    .slab({ outer: rim, holes: [hole(ring(web))], from: 0, to: w }, paint)
    .slab({ outer: ring(web), holes: [hole(ring(hub)), ...holes], from: w * 0.36, to: w * 0.64 }, pocketed && alu ? METAL : paint)
    .slab({ outer: ring(hub), holes: [bore], from: 0, to: w }, paint)
    .mesh()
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

/** A tyre with round shoulders. */
const tyre = (R: number, r: number, w: number, soft: number): P2[] => {
  const curve = Array.from({ length: 7 }, (_, i): P2 => [Math.sin((i / 6) * (Math.PI / 2)) * soft, (1 - Math.cos((i / 6) * (Math.PI / 2))) * soft])
  return [[r, 0], ...curve.map(([x, y]): P2 => [R - soft + x, y]), ...curve.map(([x, y]): P2 => [R - soft + x, w - y]).reverse(), [r, w]]
}

function wheel(s: Specs, name: string): Mesh {
  const has = (re: RegExp) => re.test(name.toLowerCase())
  const R = (s.dia! * 25.4) / 2
  const color = rubber(s, name)
  const type = s.type ?? (/alumi?num/i.test(name) ? 'Traction' : 'Intake')
  const shape = new Shape()
  const w = mm(s.width) ?? (type === 'Mecanum' ? Math.max(25, R * 0.75) : type === 'Vectored' ? R * 0.9 : type === 'Star' ? 12.7 : Math.min(25.4, R * 0.9))
  const bore = hole(boreOf(s, R * 0.8))
  const reach = Math.min(boreSize(s), R * 0.8) / 2
  const hub = Math.max(R * 0.27, reach * 1.45)
  /** A straight pin that holds a roller. */
  const pin = (r: number, half: number): P2[] => [[0, -half], [r, -half], [r, half], [0, half]]

  if (type === 'Omni') {
    // Two rows of barrels in a black body that is scooped out around each one
    const n = has(/8"|6" (?!dura)|rev-/) && !has(/dura/) ? Math.round(R / 7) : 6
    const thick = Math.min(R * 0.24, (R * 4.2) / n / 2.6 + 3)
    const inside = R - thick
    const half = Math.min((TAU * inside) / n / 2.7, R * 0.42)
    const sides = n > 10 ? 10 : 18
    const bits = n > 10 ? 4 : 6
    const barrel: P2[] = [[thick * 0.3, -half], ...Array.from({ length: bits * 2 + 1 }, (_, i): P2 => {
      const z = -half + (i / bits) * half
      return [Math.max(thick * 0.42, Math.sqrt(Math.max(0, R * R - z * z)) - inside), z]
    }), [thick * 0.3, half]]
    const paint = s.color ? color : has(/rev-|dura/) ? tinted('grey')! : RUBBER
    ;[0, 1].forEach((q) => {
      const z0 = q * w * 0.5
      const body = Array.from({ length: n }, (_, i) => {
        const m = ((i + q / 2) / n) * TAU
        const open = Math.atan2(half + 1.2, inside)
        const flat = Math.hypot(inside - thick * 0.75, half + 1.2)
        const gap = TAU / n - 2 * open
        return [polar(flat, m - Math.atan2(half + 1.2, inside - thick * 0.75)), polar(flat, m + Math.atan2(half + 1.2, inside - thick * 0.75)), ...[0, 0.5, 1].map((k) => polar(inside + thick * 0.72, m + open + gap * k))]
      }).flat()
      const spokes = inside * 0.7 - hub > 9 ? windows(R > 70 ? 16 : 6, hub * 1.25, inside * 0.72, R * 0.06, { soft: 2 }) : []
      shape.slab({ outer: body, holes: [bore, ...spokes], from: z0, to: z0 + w * 0.48 }, PLASTIC)
      for (let i = 0; i < n; i++) {
        const a = ((i + q / 2) / n) * TAU
        const place: Place = { o: [...polar(inside, a), z0 + w * 0.24], x: [Math.cos(a), Math.sin(a), 0], y: [0, 0, -1], z: [-Math.sin(a), Math.cos(a), 0] }
        shape.spin(barrel, paint, { place, sides })
      }
    })
    return shape.mesh()
  }

  if (type === 'Mecanum' || type === 'Vectored') {
    const small = R < 32
    const n = small ? 6 : 10
    const thick = R * (small ? 0.26 : 0.2)
    const inside = R - thick
    // A roller is a barrel: its outside follows the wheel's own circle
    const half = (w / 2) * Math.SQRT2 * 0.92
    const barrel: P2[] = [[thick * 0.25, -half], ...Array.from({ length: 13 }, (_, i): P2 => {
      const z = -half + (i / 6) * half
      return [Math.max(thick * 0.45, Math.sqrt(R * R - z * z * 0.5) - inside), z]
    }), [thick * 0.25, half]]
    const k = Math.SQRT1_2 * (has(/right/) ? -1 : 1)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      const [c, d] = [Math.cos(a), Math.sin(a)]
      const place: Place = { o: [...polar(inside, a), w / 2], x: [c, d, 0], y: [-d * Math.SQRT1_2, c * Math.SQRT1_2, -k], z: [-d * k, c * k, Math.SQRT1_2] as Vec3 }
      shape.spin(barrel, color, { place, sides: 20 })
      shape.spin(pin(thick * 0.25, half + 1.5), STEEL, { place, sides: 10 })
    }
    // The plates that hold the pins are cut like a saw, one tooth to a roller
    const body = small ? PLASTIC : METAL
    const plate = small ? w * 0.12 : 2
    const lean = (Math.atan2(w / 2, inside) * (has(/right/) ? -1 : 1)) / 1
    for (const [from, at] of [[0, -lean], [w - plate, lean]]) {
      const saw = Array.from({ length: n }, (_, i) => [[-0.42, 0.72], [-0.12, 1.06], [0.12, 1.06], [0.42, 0.72]].map(([u, r]) => polar(inside * r, at + ((i + u) / n) * TAU))).flat()
      shape.slab({ outer: saw, holes: [bore, ...(small ? [] : holesOn(6, 23.8 < inside * 0.6 ? 23.8 : inside * 0.5, 2.5))], from, to: from + plate }, body)
    }
    const core = inside - thick * 1.05
    return shape.slab({ outer: ring(core), holes: [bore, ...(core - hub > 8 ? windows(6, hub * 1.15, core * 0.86, R * 0.1, { soft: 2 }) : [])], from: plate, to: w - plate }, PLASTIC).mesh()
  }

  // A flex wheel with teeth is a hub with flaps
  if (type === 'Star' || (type === 'Flex' && s.teeth)) {
    // Straight arms that get thinner on the way out, and no rim
    const n = s.teeth ?? 6
    const root = Math.max(hub * 1.25, R * 0.27)
    const arms = Array.from({ length: n }, (_, i) => [[root * 1.02, -0.5 * TAU / n * 0.96], [root * 1.25, -Math.min(0.3, 1.9 / n)], [R * 0.985, -0.055], [R, -0.03], [R, 0.03], [R * 0.985, 0.055], [root * 1.25, Math.min(0.3, 1.9 / n)]].map(([r, a]) => polar(r, a + (i / n) * TAU))).flat()
    const core = Math.min(root * 0.86, reach * 1.6 + 1)
    shape.slab({ outer: arms, holes: [hole(ring(core))], from: 0, to: w }, color)
    return shape.slab({ outer: ring(core), holes: [bore], from: -0.6, to: w + 0.6 }, PLASTIC).mesh()
  }

  if (type === 'Compliant' && (has(/rev-|maxspline/) || /MAXSpline/.test(s.bore ?? ''))) {
    // REV's are grey, on many bent spokes
    const grey: Paint = { tint: has(/hard/) ? COLOR.black : has(/soft/) ? [0.7, 0.71, 0.72] : COLOR.grey, shine: 0.1 }
    const core = Math.max(hub * 0.95, reach * 1.12 + 1)
    return shape.slab({ outer: ring(R, 96), holes: [bore, ...windows(R < 30 ? 10 : 16, core * 1.05, R * 0.88, R * 0.05, { lean: 0.55, soft: 1 })], from: 0, to: w }, grey).mesh()
  }

  if (type === 'Compliant') {
    // AndyMark's: straight bars between a rim and an inner ring, around a black hub
    const big = R > 45
    const nub = /Nub/.test(s.bore ?? '')
    if (nub && !big) return shape.slab({ outer: ring(R, 96), holes: [bore, ...holesOn(2, 9.5, 2), ...windows(6, R * 0.5, R * 0.84, R * 0.16, { soft: 2, turned: TAU / 12 })], from: 0, to: w }, color).mesh()
    const core = big ? Math.max(R * 0.405, reach * 1.5) : Math.min(R * 0.6, Math.max(10.5, reach * 1.3 + 2))
    shape.slab({ outer: ring(R, 96), holes: [hole(ring(core)), ...windows(R < 30 ? 6 : 11, core + R * 0.095, R * 0.905, R * (R < 30 ? 0.12 : 0.085), { soft: R * 0.035 })], from: 0, to: w }, color)
    if (!big) return shape.slab({ outer: ring(core), holes: [bore], from: -0.3, to: w + 0.3 }, PLASTIC).mesh()
    const [rim, boss] = [core * 0.85, Math.max(core * 0.54, reach * 1.25)]
    return shape
      .slab({ outer: ring(core), holes: [hole(ring(rim))], from: 0, to: w }, PLASTIC)
      .slab({ outer: ring(rim), holes: [hole(ring(boss)), ...windows(6, boss, rim, core * 0.13)], from: w * 0.06, to: w * 0.94 }, PLASTIC)
      .slab({ outer: ring(rim), holes: [hole(ring(boss))], from: w * 0.42, to: w * 0.58 }, PLASTIC)
      .slab({ outer: ring(boss), holes: [bore, ...(nub ? holesOn(6, 7.5, 1.6) : [])], from: 0, to: w }, PLASTIC)
      .mesh()
  }

  if (type === 'Flex') {
    // WCP and Thrifty: one piece with straight spokes and the bore cut into it
    const six = has(/6 spoke|squish/)
    const small = R < 30
    const paint = has(/squish/) && has(/60a|hard/) ? { tint: [0.2, 0.62, 0.42] as Paint['tint'], shine: 0.15 } : color
    const inner = Math.max(reach * 1.16 + 2, R * (small ? 0.5 : 0.3))
    const thick = R * (six ? 0.12 : small ? 0.14 : 0.065)
    return shape.slab({ outer: ring(R, 96), holes: [bore, ...windows(six || small ? 6 : 14, inner, R * (small ? 0.78 : 0.88), thick, { soft: six || small ? 2 : 1.2 })], from: 0, to: w }, paint).mesh()
  }

  if (has(/swyft intake/)) {
    // A printed ring with fins outside and slanted spokes inside, on a steel hex
    const fins = 12
    const outer = Array.from({ length: fins }, (_, i) => [[R, -0.03], [R, 0.03], [R * 0.88, 0.05], ...[0.2, 0.4, 0.6, 0.8].map((k) => [R * 0.88, (k * TAU) / fins])].map(([r, a]) => polar(r, a + (i / fins) * TAU))).flat()
    const insert = reach * 1.35
    return shape
      .slab({ outer, holes: [hole(ring(insert)), ...windows(fins, Math.max(insert * 1.35, R * 0.27), R * 0.79, R * 0.055, { lean: 1.1, soft: 1 })], from: 0, to: w * 0.5 }, WHITE)
      .slab({ outer: ring(insert), holes: [bore], from: -0.3, to: w * 0.5 + 0.3 }, STEEL)
      .mesh()
  }

  if (type === 'Flywheel') {
    const whole = has(/stainless/)
    shape.spin([[R * 0.8, 0], [R - 1, 0], [R, 1], [R, w - 1], [R - 1, w], [R * 0.8, w]], whole ? METAL : STEEL, { closed: true, sides: 96 })
    return shape.slab({ outer: ring(R * 0.8), holes: [bore, ...(whole ? holesOn(6, 23.8, 2.5) : windows(6, hub * 1.2, R * 0.7, R * 0.14, { soft: 3 }))], from: w * 0.2, to: w * 0.8 }, whole ? METAL : STEEL).mesh()
  }

  if (type === 'Stealth' || has(/solid urethane/)) {
    if (R < 20) return shape.slab({ outer: ring(R), holes: [hole(ring(R * 0.74))], from: 0, to: w }, color).slab({ outer: ring(R * 0.74), holes: [bore], from: -0.3, to: w + 0.3 }, PLASTIC).mesh()
    // A thin tyre on a dish that is closed on one side, with six screw bosses inside
    const urethane = type !== 'Stealth'
    const body = urethane ? tinted('grey')! : PLASTIC
    const inside = R * 0.88
    shape.spin(tyre(R, inside, w, 1.5), urethane ? body : color, { closed: true, sides: 96 })
    shape.slab({ outer: ring(inside), holes: [hole(ring(inside * 0.93))], from: 0, to: w }, body)
    const at = Math.min(inside * 0.62, 23.8)
    const screws = at > hub + 4 ? holesOn(6, at, 1.9) : []
    shape.slab({ outer: ring(inside * 0.93), holes: [bore, ...screws], from: 0, to: 3 }, body)
    if (screws.length) for (let i = 0; i < 6; i++) shape.slab({ outer: shift(ring(4, 24), ...polar(at, (i / 6) * TAU)), holes: [hole(shift(ring(1.9, 16), ...polar(at, (i / 6) * TAU)))], from: 3, to: w * 0.7 }, body)
    return shape.slab({ outer: ring(hub * 0.92), holes: [bore], from: 3, to: w }, body).mesh()
  }

  if (type === 'Traction' && has(/alumi?num wheel/)) {
    // Bare aluminium: a barrel with ten thin spokes, the tread is bought apart
    shape.slab({ outer: ring(R, 96), holes: [hole(ring(R * 0.93, 96))], from: 0, to: w }, BLACK)
    return shape.slab({ outer: ring(R * 0.93, 96), holes: [bore, ...windows(10, hub * 1.15, R * 0.86, R * 0.07, { soft: 1.5 })], from: w * 0.3, to: w * 0.5 }, BLACK).slab({ outer: ring(hub), holes: [bore], from: w * 0.2, to: w * 0.7 }, BLACK).mesh()
  }

  // Colson, traction, intake: a tyre on a hub
  const colson = type === 'Colson'
  const knobs = has(/higrip/)
  const tread: Paint = knobs || has(/smoothgrip/) ? { tint: COLOR.blue, shine: 0.1 } : colson ? { tint: [0.68, 0.69, 0.7], shine: 0.2 } : has(/plaction/) ? { tint: [0.72, 0.6, 0.42], shine: 0.1 } : color
  const inside = R * (colson ? 0.72 : 0.84)
  if (knobs) {
    const n = 40
    for (const q of [0, 1, 2]) {
      const teeth = Array.from({ length: n }, (_, i) => [0, 0.55, 0.56, 0.99].map((k, j) => polar(j < 2 ? R : R - 2.5, ((i + k + (q % 2) / 2) / n) * TAU))).flat()
      shape.slab({ outer: teeth, holes: [hole(ring(inside, 96))], from: (q * w) / 3, to: ((q + 1) * w) / 3, fine: true }, tread)
    }
  } else shape.spin(tyre(R, inside, w, Math.min(w * 0.3, R * (type === 'Traction' ? 0.03 : 0.1))), tread, { closed: true, sides: 96 })
  const solid = colson || type === 'Intake'
  const body = has(/performance|alumi?num/) ? METAL : PLASTIC
  shape.slab({ outer: ring(inside), holes: [bore, ...(solid ? [] : windows(6, hub * 1.2, inside * 0.9, R * 0.1, { soft: 3 }))], from: w * 0.14, to: w * 0.86 }, body)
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
  /** A shaft with fifteen small teeth. */
  spline?: boolean
}
// From the makers' pages where they give them: Kraken X60 and X44 (WCP), NEO and NEO 550 (REV)
const MOTOR: Record<string, Motor> = {
  'Kraken X60': { d: 60, long: 75, shaft: [8, 31.75], pilot: 19.05, style: 'fins', bump: true },
  'Kraken X44': { d: 44, long: 75, shaft: [8, 31.75], pilot: 19.05, style: 'fins', bump: true },
  'Falcon 500': { d: 60, long: 81, shaft: [8, 31], pilot: 19.05, style: 'fins', bump: true },
  NEO: { d: 60, long: 58.25, shaft: [8, 35], pilot: 19.05, style: 'can' },
  'NEO 2.0': { d: 60, long: 58.25, shaft: [8, 35], pilot: 19.05, style: 'can', spline: true },
  'NEO Vortex': { d: 60, long: 62, shaft: [12.7, 6], pilot: 19.05, style: 'flat' },
  'NEO 550': { d: 35, long: 44.5, shaft: [3.175, 7], pilot: 13, style: 'can' },
  Minion: { d: 46, long: 60, shaft: [8, 25], pilot: 19.05, style: 'can', spline: true },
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
  const nose = m.style === 'brushed' ? STEEL : m.style === 'can' ? BLACK : METAL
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
    if (m.style === 'fins' || m.spline) {
      shape.slab({ outer: spline(d), holes: [hole(ring(1.9, 20))], from: L + up, to: top, fine: true }, STEEL)
    } else {
      shape.spin([[d / 2, L + up], [d / 2, top - 0.6], [d / 2 - 0.6, top], [0, top]], STEEL, { sides: 32 })
      if (!small && d === 8) shape.slab({ outer: [[-1, 0], [1, 0], [1, 1.2], [-1, 1.2]], holes: [], from: top - 20, to: top - 2 }, METAL, { o: [0, d / 2, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    }
  }
  // The shaft towards you
  return shape.mesh(true)
}
