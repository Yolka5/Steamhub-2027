import type { Mesh } from './mesh'
import {
  BLACK, BRASS, COLOR, hex, hexAt, hole, holesOn, lobed, METAL, openRing, PLASTIC, polar, rect, ring, roundedHex, Shape, shift, shown, spline, STEEL, TAU, turn, WHITE,
  type P2, type Paint, type Place,
} from './shapes'
import { bearingSolid } from './stockSolid'

// The rest of the catalog in 3D: bearings, shafts, spacers, tubes, gussets, screws, chain. Built from
// the sizes in the item's searchable name (`cots_items.norm`), colours from the shops' photos. A
// name that doesn't say enough, or a kit or a tool, gets nothing. Only run when an item is opened.

/** Builds the item, or null when its name doesn't say enough. */
type Maker = () => Mesh
type Reader = (n: string, vendor: string) => Maker | null

const IN = 25.4
/** Sold together, or not a part on its own. */
const SKIP = /bundle|\bkits?\b|assort|collection|\bset\b|\btools?\b|wrench|driver|\bbit\b|assembly|bambu|gauge|broach|magnetic nutsetter/

// ---------- Reading sizes ----------

/** A size as it's written: `0.5"`, `12mm`, `.159"`, or a bare number, which is in inches. */
const SIZE = String.raw`(\d*\.?\d+) ?(mm|"| in\.)?`
const mm = (num: string, unit?: string) => Number(num) * (unit === 'mm' ? 1 : IN)
/** The size right before a word: `0.5" od`. */
const before = (n: string, word: string): number | null => {
  const m = new RegExp(`(?:^|[ x])${SIZE} ?${word}`).exec(n)
  return m && Number(m[1]) > 0 ? mm(m[1], m[2]) : null
}
/** Every length in the name, in mm. */
const sizes = (n: string) => [...n.matchAll(/(?:^|[ x(])(\d*\.?\d+) ?(mm|")/g)].map((m) => mm(m[1], m[2])).filter((v) => v > 0)
/** How long a bar is: `36"`, `47" l`, `3 ft`, `450mm length`. */
const longest = (n: string, cross: number) => {
  const ft = /(\d+(?:\.\d+)?) ?(?:ft|foot|feet)\b/.exec(n)
  const best = ft ? Number(ft[1]) * 12 * IN : Math.max(0, ...sizes(n))
  return best > cross * 1.05 ? best : null
}

/** The outline of a bore or an outside, by the words next to its size. */
interface Cut {
  loop: P2[]
  /** Across, corners included. */
  far: number
  across: number
}
const cut = (kind: string, across: number): Cut =>
  kind === 'hex'
    ? { loop: hex(across), far: across * 1.155, across }
    : kind === 'rounded'
      ? { loop: roundedHex(across), far: across * 1.08, across }
      : kind === 'lobed'
        ? { loop: lobed(across / 2), far: across, across }
        : kind === 'spline'
          ? { loop: spline(across), far: across, across }
          : { loop: ring(across / 2, 48), far: across, across }
const NAMED: [RegExp, () => Cut][] = [
  [/splinexl/, () => cut('lobed', 28.6)],
  [/maxspline/, () => cut('lobed', 30)],
  [/\bhxl\b/, () => cut('hex', 22.2)],
  [/splinexs|splinex\b|spline xs|15t spline|(?:kraken|falcon|falcon 500) spline/, () => cut('spline', 8)],
]
/** The hole or the outside named just before `word`: `0.375" hex id`, `hxl od`, `1" hex od`, `0.75" od`. */
function named(n: string, word: 'id' | 'od'): Cut | null {
  const m = new RegExp(`(?:^| )(?:${SIZE} )?(rounded hex|hex|round|splinexl|splinex|maxspline|hxl)? ?(?:${word}\\b|bore ?(?=${word === 'id' ? '' : 'zzz'}))`).exec(n)
  if (!m || (!m[1] && !m[3])) return null
  const special = m[3] && NAMED.find(([re]) => re.test(m[3]!))
  if (special) return special[1]()
  return m[1] ? cut(m[3] === 'hex' ? 'hex' : m[3] === 'rounded hex' ? 'rounded' : 'round', mm(m[1], m[2])) : null
}
/** The shaft an item sits on, wherever the name says it. */
function onShaft(n: string): Cut | null {
  const m = new RegExp(`(?:^| )${SIZE} (rounded hex|hex|round|key)`).exec(n)
  if (m) return cut(m[3] === 'hex' ? 'hex' : m[3] === 'rounded hex' ? 'rounded' : 'round', mm(m[1], m[2]))
  const no = /#(\d+)(?!-)/.exec(n)
  return NAMED.find(([re]) => re.test(n))?.[1]() ?? (no ? cut('round', screwOf(Number(no[1])) + 0.3) : null)
}

/** What it's made of, by its name. */
const tint = (n: string, usual: Paint): Paint => {
  const c = /\b(red|blue|gold|green|purple|orange|white|yellow|pink)\b/.exec(n)?.[1]
  if (c) return { tint: COLOR[c], shine: 0.7 }
  if (/bronze|brass/.test(n)) return BRASS
  if (/nylon|acetal|plastic|polypropylene|delrin|abs\b/.test(n)) return /white/.test(n) ? WHITE : PLASTIC
  if (/black/.test(n)) return BLACK
  if (/silver|zinc|stainless|ss304/.test(n)) return METAL
  if (/steel/.test(n)) return STEEL
  return usual
}
const tube = (out: Cut, inside: Cut | null, long: number, paint: Paint) => new Shape().slab({ outer: out.loop, holes: inside ? [hole(inside.loop)] : [], from: 0, to: long }, paint).mesh()

// ---------- Bearings, bushings, sleeves ----------

/** Outside and width of the bearings that go by a number, in mm. */
const BY_NAME: [RegExp, number, number][] = [
  [/\bf?r3zz/, 12.7, 4.98],
  [/\bf?r4zz/, 15.875, 4.98],
  [/\bf?r6(?:zz|2rs)|1614/, 22.225, 7.14],
  [/\bf?r8(?:zz|2rs)/, 28.575, 7.94],
]
const bearing: Reader = (n) => {
  if (/plate|block|plug|drill|retain|retention|hat|gusset|bracket|carrier|stock|shaft|slide|follower|tube|pattern|housing|side mount|mecanum|spacer|adapter|wrist/.test(n)) return null
  const three = /^(\d\S*)" (\d\S*)" (\.\d+)" x-contact/.exec(n)
  if (three) return bearing(`${three[2]}" id ${three[1]}" od ${three[3]}" wd x-contact bearing`, '')
  // Swyft and Thrifty write the three sizes in a row
  const row = /(?:^| )(\d+)mm (\d+)mm(?: (\d+)mm)? /.exec(n)
  const ball = /ball bearing|flanged bearing/.test(n)
  const inside = named(n, 'id') ?? (row ? cut('round', Number(row[1])) : ball ? onShaft(n) : null)
  const known = BY_NAME.find(([re]) => re.test(n)) ?? (inside && ball ? (inside.across < 11 && inside.across > 9 ? BY_NAME[2] : inside.across > 12 && inside.across < 14 ? BY_NAME[3] : undefined) : undefined)
  const out = named(n, 'od') ?? (/ id hxl /.test(n) ? cut('hex', 22.2) : row ? cut('round', Number(row[2])) : null) ?? (known ? cut('round', known[1]) : inside && /bushing/.test(n) ? cut('round', inside.across * 1.4) : null)
  if (!inside || !out || out.across <= inside.across) return null
  const w = before(n, 'w(?:d|ide)\\b') ?? before(n, 'l(?:ong)?\\b') ?? before(n, 'thick') ?? (/x-contact/.test(n) ? 6.35 : row?.[3] ? Number(row[3]) : known?.[2]) ?? null
  const flanged = /flange/.test(n)
  if (/bushing|sleeve|needle|linear|thrust/.test(n)) {
    const paint = tint(n.replace(/hxl/, ''), /bushing/.test(n) ? BRASS : /sleeve/.test(n) ? BLACK : STEEL)
    const long = w ?? Math.max(out.across * 0.4, 6)
    if (/thrust/.test(n)) {
      const mid = (inside.across + out.across) / 4
      const ball = Math.min(long * 0.3, (out.across - inside.across) * 0.2)
      const s = new Shape()
      for (const from of [0, long * 0.7]) s.slab({ outer: out.loop, holes: [hole(inside.loop)], from, to: from + long * 0.3 }, STEEL)
      const arc = Array.from({ length: 9 }, (_, i) => polar(ball, -TAU / 4 + (i / 16) * TAU))
      for (let i = 0; i < 12; i++) s.spin(arc, METAL, { sides: 14, bare: true, place: { o: [...polar(mid, (i / 12) * TAU), long / 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } })
      return () => s.mesh()
    }
    return () => {
      const s = new Shape()
      if (/linear/.test(n)) {
        // Two grooves for the rings that hold it
        const [r, g] = [out.across / 2, out.across / 2 - 0.8]
        s.spin([[r, 0], [r, long * 0.14], [g, long * 0.14], [g, long * 0.19], [r, long * 0.19], [r, long * 0.81], [g, long * 0.81], [g, long * 0.86], [r, long * 0.86], [r, long]], paint)
        for (const [from, to] of [[0, 1], [long - 1, long]]) s.slab({ outer: ring(r), holes: [hole(inside.loop)], from, to }, paint)
        return s.slab({ outer: ring(inside.across / 2 + 1), holes: [hole(inside.loop)], from: 0.5, to: long - 0.5 }, PLASTIC).mesh()
      }
      s.slab({ outer: out.loop, holes: [hole(inside.loop)], from: 0, to: long }, paint)
      if (flanged) s.slab({ outer: ring(out.far / 2 + Math.max(1.5, out.across * 0.08)), holes: [hole(inside.loop)], from: 0, to: Math.min(1.6, long * 0.25) }, paint)
      return s.mesh()
    }
  }
  return () => bearingSolid({ bore: inside.across, od: out.across, width: w, flanged, flange_od: null, flange_width: null, hex: inside.far > inside.across * 1.05 })
}

// ---------- Shafts ----------

const shaft: Reader = (n, vendor) => {
  if (!/shaft|stock|axle|rounded hex \d/.test(n) || /screw|coupler|bracket|block|endcap|holder|nut\b|component|adapter|carrier|bearing|cluster| to |retain|gear|slim|collar|spacer|coupling|insert|actuator/.test(n)) return null
  const spl = NAMED.find(([re]) => re.test(n))
  const m = new RegExp(`(?:^| )${SIZE} (?:7075 aluminum |steel )?(?:(rounded) )?(?:od .*?(rounded )?)?(hex)`).exec(n)
  const od = before(n, 'od\\b')
  const out = spl ? spl[1]() : m ? cut(m[3] || m[4] || /rounded hex/.test(n) ? 'rounded' : 'hex', mm(m[1], m[2])) : od ? cut('round', od) : /rounded hex/.test(n) ? cut('rounded', 12.7) : null
  if (!out || out.across > 40) return null
  const id = before(n, 'id\\b')
  const long = shown(longest(n, out.far) ?? 300, out.across)
  const steel = /steel|ss304/.test(n)
  const inside = id ? cut('round', id) : /maxspline|splinexl/.test(n) ? cut('round', out.across * 0.62) : !steel || /tapped/.test(n) ? cut('round', Math.min(4.1, out.across * 0.42)) : null
  const paint = tint(n, /andymark/i.test(vendor) ? METAL : BLACK)
  const groove = /groove/.test(n) ? 2.5 : 0
  return () => {
    if (!groove) return tube(out, inside, long, paint)
    const holes = inside ? [hole(inside.loop)] : []
    const s = new Shape()
    for (const [from, to, thin] of [[0, groove, 0], [groove, groove + 1.1, 1], [groove + 1.1, long - groove - 1.1, 0], [long - groove - 1.1, long - groove, 1], [long - groove, long, 0]]) s.slab({ outer: thin ? ring(out.across * 0.47) : out.loop, holes, from, to }, paint)
    return s.mesh()
  }
}

// ---------- Spacers, standoffs, collars, hubs, adapters ----------

/** A numbered screw's diameter in mm: #10 is 4.83. */
const screwOf = (no: number) => (0.06 + 0.013 * no) * IN

const spacer: Reader = (n) => {
  if (!/spacer|shim|spacer stock/.test(n) || /bearing/.test(n)) return null
  const stock = /stock/.test(n)
  const inside = named(n, 'id') ?? onShaft(n.replace(/hex spacer (\S+) hex/, '$1 hex')) ?? onShaft(n)
  if (!inside) return null
  const all = sizes(n)
  const od = named(n, 'od') ?? (/hex spacer .* od/.test(n) ? cut('round', before(n, 'od\\b') ?? 0) : null)
  const out = od && od.across > inside.across ? od : cut('round', stock ? 19 : inside.across > 21 && inside.across < 23 ? 35 : inside.across > 27 ? 38 : inside.across >= 12 ? 19 : inside.across >= 9 ? 15.9 : inside.across >= 7 ? 12.7 : 9.5)
  const w = before(n, 'w(?:d|ide)\\b') ?? before(n, 'l(?:ong)?\\b') ?? before(n, 'thick') ?? (stock ? (longest(n, 1) ?? 300) : all[all.length - 1])
  if (!w || w <= 0 || (w > 200 && !stock) || out.across <= inside.across) return null
  const paint = tint(n, stock ? METAL : /motionx|hxl|maxspline|splinex/.test(n) ? BLACK : /hex spacer|shaft spacer|thrifty/.test(n) ? PLASTIC : METAL)
  if (/motionx/.test(n)) return () => new Shape().slab({ outer: out.loop, holes: [hole(inside.loop), ...holesOn(6, 23.8, 2.5), ...holesOn(6, 23.8, 2.5, TAU / 12)], from: 0, to: w }, paint).mesh()
  return () => tube(out, inside, stock ? shown(w, out.across) : w, paint)
}

const standoff: Reader = (n) => {
  if (!/standoff/.test(n)) return null
  const all = sizes(n)
  const od = before(n, 'od\\b') ?? before(n, 'hex') ?? before(n, 'dia\\.')
  const across = od && od < 14 ? od : 9.525
  const long = before(n, 'w(?:d|ide)\\b') ?? before(n, 'long') ?? all.filter((v) => Math.abs(v - across) > 0.1).pop()
  if (!long) return null
  const no = /(\d+)-(?:32|24|40|56)/.exec(n)
  const d = no ? screwOf(Number(no[1])) : 4.8
  const small = d < 3 ? 4.76 : across
  const out = /hex/.test(n) ? cut('hex', small) : cut('round', small)
  const paint = tint(n, BLACK)
  return () => {
    const s = new Shape().slab({ outer: out.loop, holes: [hole(ring(d * 0.44, 24))], from: 0, to: shown(long, small * 3) }, paint)
    if (/male-female/.test(n)) s.spin(thread(d, -long * 0.6, 0), paint, { sides: 20, bare: true })
    return s.mesh()
  }
}

const collar: Reader = (n) => {
  if (!/collar/.test(n) || /pack am-5145|molded|\+/.test(n)) return null
  const inside = onShaft(n)
  if (!inside) return null
  const w = /thin|narrow|light/.test(n) ? 6.35 : /mm hex|spline/.test(n) ? 8 : 12.7 * (inside.across > 25 ? 0.75 : 1)
  const od = before(n, 'od\\b')
  const R = od && od > inside.far ? od / 2 : inside.far / 2 + (inside.across < 10 ? 5 : 6.5)
  const at = (a: number) => (/maxspline/.test(n) ? inside.across / 2 : inside.far > inside.across * 1.05 ? hexAt(inside.across, a) : inside.across / 2)
  const paint = tint(n, BLACK)
  const two = /2 (?:part|piece)/.test(n)
  if (/set screw/.test(n)) return () => tube(cut('round', R * 2), inside, w, paint)
  return () => {
    const s = new Shape()
    const half = 0.9 / R
    const y = (inside.far / 2 + R) / 2
    if (two) for (const k of [0, 0.5]) s.slab({ outer: openRing(R, at, half + k * TAU, TAU / 2 - half + k * TAU), holes: [], from: 0, to: w }, paint)
    else s.slab({ outer: openRing(R, at, half, TAU - half), holes: [], from: 0, to: w }, paint)
    // The clamp screw crosses the gap, its head outside
    for (const side of two ? [1, -1] : [1]) {
      const place: Place = { o: [y * side, 0, w / 2], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] }
      const end = Math.sqrt(R * R - y * y)
      s.spin([[0, -end * 0.6], [1.6, -end * 0.6], [1.6, end * 0.7], [2.6, end * 0.7], [2.6, end + 0.6], [0, end + 0.6]], STEEL, { place, sides: 18 })
    }
    return s.mesh()
  }
}

const hub: Reader = (n) => {
  if (!/\bhub\b/.test(n) || /extrusion|collar|clamping|blank|gear|insert|netting|net\b|panel|adapter|roller/.test(n)) return null
  const inside = named(n, 'id') ?? onShaft(n)
  if (!inside) return null
  const motionx = /motionx/.test(n)
  const thrifty = /hole pattern|splinex|mini/.test(n)
  const boss = (motionx ? named(n, 'od') : null) ?? cut('round', Math.max(inside.far * 1.35, 14))
  if (boss.across <= inside.across) return null
  const R = motionx ? 30 : /mini/.test(n) ? 16 : thrifty ? 27 : 29
  const at = Math.min(23.8, (R + boss.far / 2) / 2)
  const thick = motionx ? 6.35 : 4.8
  return () =>
    new Shape()
      .slab({ outer: ring(R, 96), holes: [hole(inside.loop), ...holesOn(motionx || thrifty ? 12 : 6, at, 2.5)], from: 0, to: thick }, thrifty || motionx ? BLACK : METAL)
      .slab({ outer: boss.loop, holes: [hole(inside.loop)], from: thick, to: /thin/.test(n) ? thick + 3 : 19 }, thrifty || motionx ? BLACK : METAL)
      .mesh()
}

/** One shaft's shape outside, another's inside. */
const adapter: Reader = (n) => {
  if (!/adapter/.test(n) || !/ to /.test(n) || /driver|mount|square|npt|usb|wrench|3d print|motor adapter/.test(n)) return null
  const [a, b] = n.split(/ to /)
  const last = (text: string) => {
    const s = NAMED.find(([re]) => re.test(text))
    const m = [...text.matchAll(new RegExp(`${SIZE} (rounded hex|hex|round|d )`, 'g'))].pop() ?? new RegExp(`${SIZE}`).exec(text)
    return s ? s[1]() : m ? cut(/hex/.test(m[3] ?? '') ? (/rounded/.test(m[3]) ? 'rounded' : 'hex') : 'round', mm(m[1], m[2])) : null
  }
  const first = b && new RegExp(`^${SIZE} (?:rounded )?hex|^${SIZE}`).exec(b)
  const two = b ? (NAMED.find(([re]) => re.test(b.slice(0, 14)))?.[1]() ?? (first ? cut('hex', mm(first[1] ?? first[3], first[2] ?? first[4])) : null)) : null
  const one = last(a)
  if (!one || !two || Math.abs(one.across - two.across) < 1.5) return null
  const [out, inside] = one.across > two.across ? [one, two] : [two, one]
  const long = sizes(n.replace(/.* to \S+/, '')).find((v) => Math.abs(v - out.across) > 0.1 || /0\.5" am|0\.5" 4|0\.5" (?:short|$)/.test(n)) ?? 12.7
  return () => tube(out, inside.far < out.across ? inside : cut('round', out.across * 0.8), long, tint(n, METAL))
}

/** A hex or spline bore for printed parts, with teeth outside; and threaded inserts. */
const insert: Reader = (n) => {
  if (!/insert|3d print adapter/.test(n) || /groov|foam|carbide|lathe/.test(n)) return null
  const thr = /#?(\d+)-32|\bm(\d)/.exec(n)
  if (/heat ?set|expand|threaded insert/.test(n)) {
    if (!thr) return null
    const d = thr[1] ? screwOf(Number(thr[1])) : Number(thr[2])
    const w = before(n, 'l\\b') ?? d * 1.5
    const knurl = (r: number): P2[] => Array.from({ length: 48 }, (_, i) => polar(i % 2 ? r : r - 0.25, (i / 48) * TAU))
    return () => {
      const s = new Shape()
      for (const [from, to, r] of [[0, 0.4, d * 0.72], [0.4, 0.5, d * 0.68], [0.5, 0.62, d * 0.62], [0.62, 1, d * 0.72]]) s.slab({ outer: r === d * 0.72 ? knurl(r) : ring(r, 48), holes: [hole(ring(d / 2, 24))], from: from * w, to: to * w, fine: true }, BRASS)
      return s.mesh()
    }
  }
  const inside = onShaft(n)
  if (!inside || !/bore insert|print|3dp/.test(n)) return null
  const [r, k] = [inside.far / 2 + 2, 12]
  const teeth = Array.from({ length: k }, (_, i) => [[r, 0], [r + 3.4, 0.16], [r + 3.4, 0.5], [r, 0.66]].map(([q, u]) => polar(q, ((i + u) / k) * TAU))).flat()
  return () => tube({ loop: teeth, far: 0, across: 0 }, inside, 6.35, BLACK)
}

// ---------- Tubes, sheets, gussets ----------

/** Holes in rows, half an inch apart, starting in the middle. */
const grid = (long: number, wide: number, r = 2.45, edge = 5): P2[][] => {
  const row = (span: number) => {
    const k = Math.floor((span / 2 - edge) / 12.7)
    return Array.from({ length: 2 * k + 1 }, (_, i) => (i - k) * 12.7)
  }
  return row(long).flatMap((x) => row(wide).map((y) => hole(shift(ring(r, 12), x, y))))
}
/** A flat side standing anywhere. */
const side = (o: [number, number, number], z: [number, number, number], across: [number, number, number]): Place => ({ o, x: [0, 0, 1], y: across, z })

const tubing: Reader = (n) => {
  if (/plug|nut\b|end ?cap|\bcap\b|bracket|support|telescop|energy|sleeve|composite|foam|\bmount|connect|\+|component|gusset|crush|bore to|grinder/.test(n)) return null
  const own = /hxl (\.875)" hex id .* (0\.\d+)" wall/.exec(n)
  if (own) return () => tube(cut('hex', (Number(own[1]) + 2 * Number(own[2])) * IN), cut('hex', Number(own[1]) * IN), 300, /polycarb/.test(n) ? CLEAR : BLACK)
  const round = /round tube|od .*tub(?:e|ing)|tube .*od\b|pipe .*od\b/.test(n)
  if (round || /hxl tube|hxl .*stock/.test(n)) {
    const out = round ? cut('round', before(n, 'od\\b') ?? 0) : cut('hex', 22.2)
    const thick = before(n, 'thick')
    const inside = named(n, 'id') ?? cut('round', thick ? out.across - 2 * thick : out.across * 0.8)
    if (!(out.across > inside.across)) return null
    const paint = /polycarb/.test(n) ? CLEAR : /surgical/.test(n) ? PLASTIC : /silicone/.test(n) ? { tint: COLOR.orange, shine: 0.15 } : /carbon/.test(n) ? BLACK : tint(n, round ? METAL : BLACK)
    return () => tube(out, inside, shown(longest(n, out.far) ?? 900, out.across), paint)
  }
  const angle = /\bangle\b/.test(n)
  if (!angle && !/tube|extrusion|channel/.test(n)) return null
  const m = /(?:^| )(0\.5|0\.74|0\.75|1|1\.5|2|2\.5|3)"? ?x? ?(0\.5|0\.74|0\.75|1|1\.5|2|2\.5|3)"?(?= )/.exec(n.replace(/^\d\d" /, '').replace(/tube 47 /, 'tube '))
  if (!m) return null
  const [a, b] = [Number(m[1]) * IN, Number(m[2]) * IN].sort((x, y) => y - x)
  const wall = [...n.matchAll(/(?:^| )(0?\.\d{2,4}|0625|125)"?(?= |$)/g)].map((x) => (x[1] === '0625' ? 0.0625 : x[1] === '125' ? 0.125 : Number(x[1]))).find((v) => v >= 0.03 && v <= 0.13)
  const metric = / (\d(?:\.\d)?)mm /.exec(n)
  const t = metric ? Number(metric[1]) : (wall ?? (/light/.test(n) ? 0.0625 : 0.1)) * IN
  const drilled = /drill|grid|pattern|hole/.test(n)
  const long = drilled ? Math.min(270, shown(longest(n, a) ?? 1194, a)) : shown(longest(n, a) ?? 1194, a)
  return () => {
    const s = new Shape()
    const faces = (w: number, both = true) => (drilled && both ? grid(long, w) : [])
    if (angle) {
      s.slab({ outer: rect(-long / 2, 0, long / 2, a), holes: faces(a).map((h) => shift(h, 0, a / 2)), from: 0, to: t, bare: true }, METAL, side([0, 0, 0], [0, 1, 0], [1, 0, 0]))
      s.slab({ outer: rect(-long / 2, t, long / 2, b), holes: faces(b).map((h) => shift(h, 0, b / 2)), from: 0, to: t, bare: true }, METAL, side([0, 0, 0], [1, 0, 0], [0, 1, 0]))
      return s.edges([[0, 0], [a, 0], [a, t], [t, t], [t, b], [0, b]], -long / 2, long / 2).mesh()
    }
    const paint = /carbon/.test(n) ? BLACK : tint(n, METAL)
    if (/channel/.test(n)) {
      s.slab({ outer: rect(-long / 2, -a / 2, long / 2, a / 2), holes: faces(a), from: b / 2 - t, to: b / 2, bare: true }, paint, side([0, 0, 0], [0, -1, 0], [-1, 0, 0]))
      for (const k of [-1, 1] as const) s.slab({ outer: rect(-long / 2, -b / 2 + (k > 0 ? 0 : t), long / 2, b / 2 - (k > 0 ? t : 0)), holes: faces(b), from: a / 2 - t, to: a / 2, bare: true }, paint, side([0, 0, 0], [k, 0, 0], [0, -k, 0]))
      return s.edges([[-a / 2, -b / 2], [a / 2, -b / 2], [a / 2, b / 2], [a / 2 - t, b / 2], [a / 2 - t, -b / 2 + t], [-a / 2 + t, -b / 2 + t], [-a / 2 + t, b / 2], [-a / 2, b / 2]], -long / 2, long / 2).mesh()
    }
    const two = /2 face/.test(n)
    for (const k of [-1, 1] as const) {
      s.slab({ outer: rect(-long / 2, -a / 2, long / 2, a / 2), holes: faces(a), from: b / 2 - t, to: b / 2, bare: true }, paint, side([0, 0, 0], [0, k, 0], [k, 0, 0]))
      s.slab({ outer: rect(-long / 2, -b / 2 + t, long / 2, b / 2 - t), holes: faces(b, !two), from: a / 2 - t, to: a / 2, bare: true }, paint, side([0, 0, 0], [k, 0, 0], [0, -k, 0]))
    }
    return s.edges(rect(-a / 2, -b / 2, a / 2, b / 2), -long / 2, long / 2).edges(rect(-a / 2 + t, -b / 2 + t, a / 2 - t, b / 2 - t), -long / 2, long / 2).mesh()
  }
}

const CLEAR: Paint = { tint: [0.8, 0.88, 0.91], shine: 1 }
const sheet: Reader = (n) => {
  if (!/sheet|composite .*×/.test(n) || /adhesive|foam|screw|perforated|grid|hole pattern/.test(n)) return null
  const m = /(\d+(?:\.\d+)?) ?(mm|")? ?[x×]? ?(\d+(?:\.\d+)?) ?(mm|")/.exec(n.replace(/0?\.\d+"? thick|sheet size /g, ' ').replace(/^0?\.\d+" /, ''))
  const thick = /(?:^| )(0?\.\d+)"?(?= |$)/.exec(n) ?? null
  const metric = /(?:sheet|composite) (\d(?:\.\d+)?)mm|thickness (\d)mm/.exec(n)
  const t = metric ? Number(metric[1] ?? metric[2]) : thick ? Number(thick[1]) * IN : /acm/.test(n) ? 3 : null
  if (!m || !t || t > 13) return null
  const [a, b] = [mm(m[1], m[2] ?? m[4]), mm(m[3], m[4])]
  if (Math.min(a, b) < 90) return null
  const paint = /srpp|hdpe|black|composite/.test(n) ? PLASTIC : /tint|smoke/.test(n) ? { tint: [0.45, 0.47, 0.5] as Paint['tint'], shine: 1 } : /polycarb|clear|transparent|pc-/.test(n) ? CLEAR : tint(n, METAL)
  return () => new Shape().slab({ outer: rect(-a / 2, -b / 2, a / 2, b / 2), holes: [], from: 0, to: t }, paint).mesh()
}

/** A flat plate of arms from one point, with a row of holes along each. */
function plate(angles: number[], wide: number, reach: number, thick: number): Mesh {
  const h = wide / 2
  const list = angles.map((a) => ((a % 360) / 360) * TAU).sort((a, b) => a - b)
  const outer: P2[] = []
  const chamfer = h * 0.55
  list.forEach((a, i) => {
    const next = list[(i + 1) % list.length] + (i + 1 === list.length ? TAU : 0)
    const go = (x: number, y: number): P2 => turn([[x, y]], a)[0]
    outer.push(go(reach - chamfer, -h), go(reach, -h + chamfer), go(reach, h - chamfer), go(reach - chamfer, h))
    const gap = next - a
    const corner = h / Math.sin(gap / 2)
    if (gap > Math.PI * 1.02 && corner > h * 1.3) {
      const [x, y] = polar(h * 0.7, a + gap / 2)
      outer.push(...shift([polar(h, a + TAU / 4), polar(h, next - TAU / 4)], x, y))
    }
    else if (Math.abs(gap - Math.PI) > 0.05) outer.push(polar(corner, a + gap / 2))
  })
  const holes: P2[] = [[0, 0]]
  for (const a of list) for (let x = 12.7; x < reach - 4; x += 12.7) {
    const p = polar(x, a)
    if (holes.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 9)) holes.push(p)
  }
  return new Shape().slab({ outer, holes: holes.map((p) => hole(shift(ring(2.5, 20), ...p))), from: 0, to: thick }, METAL).mesh()
}
/** REV's MAX pattern: a wide spline hole every two inches, small holes between. */
const maxPlate: Reader = (n) => {
  const m = /max pattern plate (\d+)-pos (\d+\.\d+)"/.exec(n)
  if (!m) return null
  const [count, long] = [Math.min(8, Number(m[1])), Number(m[2]) * IN]
  return () => {
    const at = Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * 50.8)
    const small = [...at.map((x) => x - 25.4), at[count - 1] + 25.4].flatMap((x) => [-12.7, 0, 12.7].map((y) => hole(shift(ring(2.5, 16), x, y))))
    return new Shape().slab({ outer: rect(-long / 2, -24, long / 2, 24), holes: [...at.map((x) => hole(shift(lobed(17.5), x, 0))), ...small], from: 0, to: 3.2 }, METAL).mesh()
  }
}
const gusset: Reader = (n) => {
  if (!/gusset|bracket/.test(n) || !/gusset|1" bracket 1"/.test(n) || /inside corner|bearing|8mm to|cart|battery|bumper|tube nut|3d|weld|^2"/.test(n)) return null
  const half = /pitch gusset 0\.5"/.test(n)
  const wide = half ? 12.7 : 25.4
  const reach = half ? 45 : /big/.test(n) ? 108 : 70
  const flat = /gusset plate/.test(n)
  if (flat) return /90|tee/.test(n) ? () => {
    // A trapezoid full of holes
    const [w, h, top] = /tee/.test(n) ? [114.3, 63.5, 25.4] : [76.2, 76.2, 25.4]
    const tee = w > 100
    const outer: P2[] = tee ? [[-w / 2, 0], [w / 2, 0], [w / 2, 16], [top / 2, h], [-top / 2, h], [-w / 2, 16]] : [[0, 0], [w, 0], [w, 16], [16, h], [0, h]]
    const holes: P2[][] = []
    for (let y = 6.35; y < h - 3; y += 12.7) for (let x = tee ? -w / 2 + 6.35 : 6.35; x < w; x += 12.7) {
      const room = tee ? y < 16 ? w / 2 : w / 2 + ((top / 2 - w / 2) * (y - 16)) / (h - 16) : y < 16 ? w : w - ((w - 16) * (y - 16)) / (h - 16)
      if (Math.abs(x) < room - 4) holes.push(hole(shift(ring(2.5, 16), x, y)))
    }
    return new Shape().slab({ outer, holes, from: 0, to: 2.3 }, METAL).mesh()
  } : null
  const angles = /tee|t-shape|big t|\bt gusset/.test(n)
    ? [0, 90, 180]
    : /quad|cross|plus/.test(n)
      ? [0, 90, 180, 270]
      : /joiner|joining|180deg/.test(n)
        ? [0, 180]
        : /3-4-5/.test(n)
          ? [0, /external/.test(n) ? (/shallow/.test(n) ? 143.13 : 126.87) : /shallow/.test(n) ? 36.87 : 53.13]
          : / l gusset/.test(n)
            ? [0, 90]
            : (() => {
                const deg = /(30|45|60|90|120|135|150) ?deg/.exec(n)
                return deg ? [0, Number(deg[1])] : null
              })()
  if (!angles) return null
  const sharp = angles.length === 2 && angles[1] < 60
  return () => plate(angles, wide, sharp ? reach * (angles[1] < 40 ? 1.5 : 1.25) : reach, before(n, 'thick') ?? (half ? 2.3 : 3.2))
}

/** A square bar with threaded holes on two sides. */
const strip: Reader = (n) => {
  if (!/nut ?strip/.test(n)) return null
  const pos = /(\d+) pos/.exec(n)
  const b = /0\.5" 0\.5"/.test(n) ? 12.7 : 9.525
  const long = pos ? Number(pos[1]) * 12.7 : (before(n, 'l\\b') ?? sizes(n).filter((v) => v > 20).pop())
  if (!long) return null
  const count = Math.max(1, Math.round(Math.min(long, 300) / 12.7))
  const L = pos || long > 300 ? count * 12.7 : long
  return () => {
    const s = new Shape()
    const at = (i: number, of: number) => (i - (of - 1) / 2) * 12.7
    s.slab({ outer: rect(-L / 2, -b / 2, L / 2, b / 2), holes: Array.from({ length: count }, (_, i) => hole(shift(ring(2, 16), at(i, count), 0))), from: -b / 2, to: b / 2 }, BLACK)
    // The holes from the other two sides cross these inside the bar: dark circles say enough
    for (const k of [-1, 1] as const) for (let i = 0; i < count - 1; i++) s.slab({ outer: ring(2, 16), holes: [], from: b / 2, to: b / 2 + 0.05 }, { tint: [0.08, 0.08, 0.09], shine: 0 }, { o: [at(i, count - 1), 0, 0], x: [1, 0, 0], y: [0, 0, k], z: [0, k, 0] })
    return s.mesh()
  }
}

// ---------- Screws, nuts, washers, rivets, pins ----------

/** A thread's profile. Never more than about thirty turns, so a long screw stays light. */
function thread(d: number, from: number, to: number): P2[] {
  const r = d / 2
  const turns = Math.min(34, Math.max(3, Math.round((to - from) / (d * 0.17))))
  const step = (to - from) / turns
  const out: P2[] = [[0, from], [r * 0.82, from]]
  for (let i = 0; i < turns; i++) out.push([r, from + (i + 0.4) * step], [r, from + (i + 0.6) * step], [r * 0.84, from + (i + 1) * step])
  return out
}
/** Its size: `#10-32`, `0.25-20`, `0.25"-20`, `m3`, `0.3125-18`. */
function boltOf(n: string): { d: number; rest: string } | null {
  const m = /(?:^| )m(\d+(?:\.\d+)?)(?:-[\d.]+)?(?= )/.exec(n)
  if (m) return { d: Number(m[1]), rest: n.replace(m[0], ' ').replace(/^-/, '') }
  const no = /(?:^| )#?(\d{1,2})-(?:2[048]|3[26]|40|48|56|1[0-8]|8)(?=[ .])/.exec(n)
  if (no && Number(no[1]) > 1) return { d: screwOf(Number(no[1])), rest: n.replace(no[0], ' ') }
  const big = /(?:^| )(0\.\d+)"?-(?:10|13|1[68]|2[048]|32)(?=[ .])/.exec(n)
  if (big) return { d: Number(big[1]) * IN, rest: n.replace(big[0], ' ') }
  return null
}
const nutAcross = (d: number) => (/^(3|4|5|6|8)$/.test(String(d)) ? { 3: 5.5, 4: 7, 5: 8, 6: 10, 8: 13 }[d]! : d < 4 ? 7.94 : d < 4.5 ? 8.73 : d < 6 ? 9.53 : d * 1.62)

const screw: Reader = (n) => {
  if (!/screw|\bshc\b|\bbhc\b|bolt|alignment pin/.test(n) || /clamp|chain|nut\b|strip|plug|tap\b|end screw|for wood$|pin replacement/.test(n)) return null
  const b = boltOf(n)
  if (!b) return null
  const { d, rest } = b
  const len = /(?:^| )x?(\d*\.?\d+) ?(mm|")? ?l?(?= |$)/.exec(rest.replace(/#\d+|\d+-pack|\d+ pack|\d+a\b/g, ' '))
  const long = len ? mm(len[1], len[2]) : null
  if (!long || long < 2 || long > 260) return null
  const steel = /hex head|hex washer|zinc|phillip|wood|torx/.test(n) && !/black/.test(n)
  const paint = tint(n.replace(/steel|nylon/g, ''), steel ? METAL : BLACK)
  const r = d / 2
  return () => {
    const s = new Shape()
    const low = /ultra low/.test(n) ? 0.55 : 1
    const key = (across: number): P2[] => {
      const [a, b] = [across * 0.62, across * 0.15]
      if (/phillip/.test(n)) return [0, 1, 2, 3].flatMap((k) => turn([[a, -b], [a, b], [b, b]], (k * TAU) / 4))
      return /torx/.test(n) ? Array.from({ length: 24 }, (_, i) => polar(across * (i % 4 < 2 ? 0.55 : 0.42), (i / 24) * TAU)) : hex(across)
    }
    /** A round head with the driver's hole in it. */
    const head = (profile: P2[], deep: number, across: number) => {
      const top = profile[profile.length - 1]
      const lip = Math.min(top[0], across * 0.72)
      s.spin([...profile, [lip, top[1]]], paint, { sides: 40 })
      s.slab({ outer: ring(lip, 40), holes: [hole(key(across))], from: top[1] + deep, to: top[1] }, paint)
      s.slab({ outer: key(across), holes: [], from: top[1] + deep, to: top[1] + deep + 0.05 }, paint)
    }
    let bottom = 0
    if (/wide head/.test(n)) {
      // A shaft end screw: its head is a washer too, 17 mm wide on a #10
      const H = d * 0.79
      head([[r, 0], [d * 1.76, 0], [d * 1.76, -H * 0.45], [d * 1.2, -H]], H * 0.6, d * 0.6)
    } else if (/hex head|hex washer/.test(n)) {
      s.slab({ outer: hex(nutAcross(d)), holes: [], from: -d * 0.66, to: 0 }, paint)
      if (/washer/.test(n)) s.slab({ outer: ring(nutAcross(d) * 0.72), holes: [], from: -d * 0.16, to: 0 }, paint)
    } else if (/flat/.test(n)) {
      const R = d
      head([[r, r], [R, r * 0.05], [R, 0]], r * 0.6, d * 0.6)
      bottom = r
    } else if (/button|\bbhc\b|pan head|thread forming/.test(n)) {
      const H = d * 0.56
      const R = d * 0.96
      head([[r, 0], [R, 0], [R, -H * 0.25], [R * 0.93, -H * 0.55], [R * 0.78, -H * 0.82], [R * 0.56, -H]], H * 0.62, d * 0.58)
    } else {
      const H = d * low
      const R = /shoulder/.test(n) ? d * 1.05 : d * 0.78
      head([[r, 0], [R, 0], [R, -H + 0.4], [R - 0.4, -H]], H * 0.55, d * 0.78)
    }
    const step = /shoulder|alignment/.test(n) ? /(\d*\.?\d+) ?(mm|")? round/.exec(n) : null
    if (/shoulder|alignment/.test(n)) {
      const R = step ? mm(step[1], step[2]) / 2 : r * 1.3
      s.spin([[R, 0], [R, long - 0.4], [R - 0.4, long], [0, long]], paint, { sides: 40 })
      s.spin(thread(d, long, long + d * 1.6), paint, { sides: 20, bare: true })
      return s.mesh()
    }
    const cone = /wood/.test(n) ? d * 1.4 : 0
    if (cone) s.spin([[r * 0.9, long - cone], [0, long]], paint, { sides: 20, bare: true })
    s.spin([...thread(d, bottom, long - cone), [cone ? r * 0.8 : 0, long - cone]], paint, { sides: 20, bare: true })
    return s.mesh()
  }
}

const nut: Reader = (n) => {
  if (!/\bnuts?\b/.test(n) || /wing|\btee\b|strip|clamp|bearing|tube|holder|turnbuckle|axle|extrusion|coupl|knob|screw/.test(n)) return null
  const b = boltOf(n)
  if (!b) return null
  const { d } = b
  if (/rivet/.test(n)) return () => new Shape().slab({ outer: ring(d * 0.98), holes: [hole(ring(d / 2, 24))], from: 0, to: 1 }, STEEL).slab({ outer: ring(d * 0.72), holes: [hole(ring(d / 2, 24))], from: 1, to: d * 2.4 }, STEEL).mesh()
  const lock = /nylock|nylon|lock/.test(n)
  const across = nutAcross(d)
  const h = /thin|jam|low/.test(n) ? d * 0.55 : d * 0.85
  return () => {
    const s = new Shape().slab({ outer: hex(across), holes: [hole(ring(d * 0.46, 32))], from: 0, to: h }, tint(n.replace(/nylon/, ''), METAL))
    if (lock) {
      s.slab({ outer: ring(across * 0.44, 48), holes: [hole(ring(across * 0.35, 48))], from: h, to: h + d * 0.28 }, METAL)
      s.slab({ outer: ring(across * 0.35, 48), holes: [hole(ring(d * 0.45, 32))], from: h, to: h + d * 0.2 }, WHITE)
    }
    return s.mesh()
  }
}

const washer: Reader = (n) => {
  if (!/washer/.test(n) || /screw|sealing/.test(n)) return null
  const no = /#(\d+)/.exec(n)
  const m = /(?:^| )m(\d+(?:\.\d+)?)(?= )/.exec(n)
  const plain = sizes(n)
  const id = before(n, 'id\\b') ?? (no ? screwOf(Number(no[1])) + 0.4 : m ? Number(m[1]) + 0.3 : plain[0] ? plain[0] + 0.4 : null)
  if (!id) return null
  const od = before(n, 'od\\b') ?? (/fender/.test(n) ? (plain.filter((v) => v > id * 1.3).pop() ?? id * 3.6) : /split|lock/.test(n) ? id * 1.75 : id * 2.2)
  const w = before(n, 'w(?:d|ide)\\b') ?? before(n, 'thick') ?? (/split|lock/.test(n) ? id * 0.25 : Math.min(1.6, id * 0.18))
  if (od <= id || w > id * 2) return null
  const paint = tint(n, METAL)
  if (/split|m\d lock/.test(n)) return () => new Shape().slab({ outer: openRing(od / 2, () => id / 2, 0.12, TAU - 0.06), holes: [], from: 0, to: w }, paint).mesh()
  if (/star/.test(n)) return () => new Shape().slab({ outer: ring(od / 2), holes: [hole(Array.from({ length: 40 }, (_, i) => polar(i % 4 < 2 ? id / 2 : id * 0.72, (i / 40) * TAU)))], from: 0, to: Math.min(w, 0.8) }, paint).mesh()
  return () => tube(cut('round', od), cut('round', id), w, paint)
}

const rivet: Reader = (n) => {
  if (!/\brivets?\b/.test(n) || /rivet nut|gun|plastic|chain|tool/.test(n)) return null
  const five = /0\.15625"/.test(n)
  const d = five ? 3.97 : sizes(n).find((v) => Math.abs(v - 3.175) < 0.05 || Math.abs(v - 4.7625) < 0.05)
  if (!d) return null
  const grip = Math.max(...sizes(n).filter((v) => v > 1 && v < 26 && Math.abs(v - d) > 0.05), d)
  const paint = tint(n.replace(/black/, ''), METAL)
  const color = /black/.test(n) ? BLACK : /steel/.test(n) ? STEEL : paint
  return () =>
    new Shape()
      .spin([[d / 2, 0], [d, 0], [d * 0.95, -d * 0.18], [d * 0.55, -d * 0.34], [d * 0.28, -d * 0.34]], color, { sides: 36 })
      .spin([[d / 2, 0], [d / 2, grip + d], [d * 0.3, grip + d]], color, { sides: 28 })
      .spin([[0, -d * 9], [d * 0.28, -d * 9], [d * 0.28, grip + d], [d * 0.46, grip + d], [d * 0.46, grip + d * 1.5], [d * 0.3, grip + d * 1.8], [0, grip + d * 1.8]], STEEL, { sides: 20 })
      .mesh()
}

const pin: Reader = (n) => {
  const two = sizes(n).filter((v) => v < 160).slice(0, 2)
  if (/machine key/.test(n)) {
    const [a, b, c] = (/(\d*\.\d+) (\d*\.\d+) (\d*\.?\d+)"/.exec(n) ?? []).slice(1).map((v) => Number(v) * IN)
    return c ? () => new Shape().slab({ outer: rect(-a / 2, -b / 2, a / 2, b / 2), holes: [], from: 0, to: c }, STEEL).mesh() : null
  }
  if (!/dowel pin|shear pin|quick release pin|spring pin|roll pin/.test(n) || /bundle|pack .*pack/.test(n)) return null
  const pair = /^(\d*\.?\d+)"? (\d*\.\d+)"?(?= )/.exec(n)
  const all = pair ? [Number(pair[1]) * IN, Number(pair[2]) * IN] : two
  if (all.length < 2) return null
  const [d, long] = [Math.min(...all), Math.max(...all)]
  if (d < 1 || long / d > 60) return null
  const paint = /alumi/.test(n) ? METAL : tint(n, METAL)
  if (/spring pin|roll pin/.test(n)) return () => new Shape().slab({ outer: openRing(d / 2, () => d * 0.36, 0.2, TAU - 0.2), holes: [], from: 0, to: long }, paint).mesh()
  return () => {
    const e = d * 0.12
    const s = new Shape().spin([[0, 0], [d / 2 - e, 0], [d / 2, e], [d / 2, long - e], [d / 2 - e, long], [0, long]], paint, { sides: 32 })
    if (/quick/.test(n)) {
      s.spin([[0, -d * 2.4], [d * 0.5, -d * 2.4], [d * 0.5, -d * 0.9], [d, -d * 0.9], [d, 0], [0, 0]], METAL, { sides: 32 })
      const loop = Array.from({ length: 10 }, (_, i): P2 => [d * 2.2 + d * 0.16 * Math.cos((i / 10) * TAU), d * 0.16 * Math.sin((i / 10) * TAU)])
      s.spin(loop, STEEL, { closed: true, bare: true, sides: 36, place: { o: [0, 0, -d * 4.1], x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] } })
    }
    return s.mesh()
  }
}

/** Rings that snap into a shaft's groove. */
const snap: Reader = (n) => {
  if (!/snap ?ring|retaining ring|e-clip|circlip/.test(n) || /plier|push on|press on/.test(n)) return null
  const d = sizes(n)[0]
  if (!d || d > 60) return null
  const inside = /internal/.test(n)
  return () => {
    const w = Math.max(0.6, d * 0.08)
    const s = new Shape()
    if (/e-clip/.test(n)) {
      const at = (a: number) => (Math.abs(((a / TAU) * 3) % 1 - 0.5) < 0.28 ? d * 0.58 : d * 0.42)
      return s.slab({ outer: openRing(d * 0.95, at, 0.5, TAU - 0.5), holes: [], from: 0, to: w }, STEEL).mesh()
    }
    const lug = (k: number) => shift(ring(d * 0.13, 24), ...polar(d * (inside ? 0.4 : 0.6), k * 0.3))
    s.slab({ outer: openRing(d * (inside ? 0.52 : 0.58), () => d * (inside ? 0.44 : 0.48), 0.28, TAU - 0.28), holes: [], from: 0, to: w }, STEEL)
    for (const k of [1, -1]) s.slab({ outer: lug(k), holes: [hole(shift(ring(d * 0.05, 14), ...polar(d * (inside ? 0.4 : 0.6), k * 0.3)))], from: 0, to: w }, STEEL)
    return s.mesh()
  }
}

const magnet: Reader = (n) => {
  if (!/magnet\b/.test(n)) return null
  const od = before(n, 'od\\b')
  const w = before(n, 'w(?:d|ide)\\b') ?? before(n, 'l(?:ong)?\\b')
  const id = before(n, 'id\\b')
  return od && w ? () => tube(cut('round', od), id ? cut('round', id) : null, w, METAL) : null
}

/** A cylinder and its rod. */
const gasSpring: Reader = (n) => {
  const long = /gas spring/.test(n) ? sizes(n)[0] : null
  if (!long) return null
  return () => {
    const s = new Shape()
    const body = long * 0.55
    s.spin([[0, 0], [8.2, 0], [9, 1], [9, body - 2], [7, body], [0, body]], BLACK, { sides: 40 })
    s.spin([[4, body], [4, long], [0, long]], METAL, { sides: 28 })
    for (const [from, to] of [[-16, 0], [long, long + 16]]) s.spin([[0, from], [5, from], [5, to], [0, to]], STEEL, { sides: 28 })
    return s.mesh()
  }
}

// ---------- Chain ----------

const chain: Reader = (n) => {
  const size = /#?(25|35)h?\b/.exec(n)
  if (!size || /tension|turnbuckle|break|attach|bolt|energy|plate/.test(n)) return null
  const links = /1\.5 link/.test(n) ? 3 : /half link|half-link/.test(n) ? 2 : /master|connecting/.test(n) ? 2 : /roller chain|chain/.test(n) ? 13 : 0
  if (!links) return null
  const big = size[1] === '35'
  // Pitch, roller, width inside, height of a plate, its thickness
  const [p, r, w, h, t] = big ? [9.525, 2.54, 4.78, 9, 1.25] : [6.35, 1.65, 3.18, 6, 0.76]
  return () => {
    const s = new Shape()
    /** A plate with a waist, over two pins. */
    const link = (x: number): P2[] => {
      const arc = (cx: number, from: number) => Array.from({ length: 13 }, (_, i): P2 => [cx + (h / 2) * Math.cos(from + (i / 12) * Math.PI * 1.12), (h / 2) * Math.sin(from + (i / 12) * Math.PI * 1.12)])
      return [...arc(x + p, -Math.PI * 0.56), ...arc(x, Math.PI * 0.44)]
    }
    for (let i = 0; i < links; i++) s.slab({ outer: ring(r, 24), holes: [], from: -w / 2, to: w / 2 }, METAL, { o: [i * p, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    for (let i = 0; i < links - 1; i++) {
      const out = i % 2 ? w / 2 + t * 1.15 : w / 2
      for (const from of [out, -out - t]) s.slab({ outer: link(i * p), holes: [], from, to: from + t }, STEEL)
    }
    for (let i = 0; i < links; i++) s.slab({ outer: ring(r * 0.62, 18), holes: [], from: -w / 2 - t * 2.7, to: w / 2 + t * 2.7 }, METAL, { o: [i * p, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })
    return s.mesh()
  }
}

// ---------- Which reader for which part of the catalog ----------

const FASTENERS = [strip, nut, washer, rivet, pin, snap, magnet, gasSpring, screw]
const READERS: Record<string, Reader[]> = {
  bearings: [bearing, collar, spacer, adapter, shaft],
  shafts: [shaft, adapter],
  'hubs & spacers': [standoff, collar, spacer, adapter, insert, hub, nut],
  structure: [gusset, maxPlate, sheet, strip, washer, screw, tubing],
  hardware: FASTENERS,
  chain: [chain],
  motors: [adapter, spacer],
}

/** What builds this catalog item, or null when its name doesn't say enough. */
export function catalogSolid(category: string, norm: string, vendor = ''): Maker | null {
  if (SKIP.test(norm)) return null
  const n = norm.replace(/(\d+)\/(\d+)"/g, (_, a, b) => `${Number(a) / Number(b)}"`)
  for (const read of READERS[category] ?? []) {
    const make = read(n, vendor)
    if (make) return make
  }
  return null
}
