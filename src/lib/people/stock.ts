import type { P } from '../nest/dxf'
import { barDims, hexDims, partName, type Part } from '../mfg'
import type { Plate } from '../plates'
import { sizeLabel, type Piece } from '../stock'
import { supabase } from '../supabase'
import type { Bar, Prop } from './motion.js'

// The stock on the machines: the piece or plate picked for the part when there is one, else a bar
// guessed from the part's own shape and size, a little longer than the part.

/** Thin stock is drawn thicker (12 mm about 3 times), or it would be a pixel on the map. Metres. */
const shown = (mm: number) => Math.max(mm / 1000, (0.11 * mm) / (mm + 25))

const circle = (d: number, n = 14, turn = 0): P[] =>
  Array.from({ length: n }, (_, i) => {
    const g = turn + (2 * Math.PI * i) / n
    return [(d / 2) * Math.cos(g), (d / 2) * Math.sin(g)]
  })
const rect = (a: number, b: number): P[] => [
  [-a / 2, -b / 2],
  [a / 2, -b / 2],
  [a / 2, b / 2],
  [-a / 2, b / 2],
]

type Section = Pick<Piece, 'kind' | 'a' | 'b' | 'wall' | 'inner_d'>

/** The cross-section, mm: [across, up] points counterclockwise, and the hole through it. */
function section(s: Section): { ring: P[]; hole: P[] | null } {
  // Boxes and tubes lie on their wide side.
  const flat = s.kind === 'rect_tube' || s.kind === 'other'
  const [p, q] = [Number(s.a) || 20, Number(s.b) || Number(s.a) || 20]
  const [a, b] = flat ? [Math.max(p, q), Math.min(p, q)] : [p, q]
  const w = Number(s.wall) || 2
  const bore = Number(s.inner_d) || 0
  switch (s.kind) {
    case 'rect_tube':
      return { ring: rect(a, b), hole: rect(Math.max(a * 0.3, a - 2 * w), Math.max(b * 0.3, b - 2 * w)) }
    case 'round_tube':
      return { ring: circle(a), hole: circle(bore || a * 0.7) }
    case 'hex':
      return { ring: circle((a * 2) / Math.sqrt(3), 6), hole: bore ? circle(bore) : null }
    case 'spline':
      return { ring: circle(a, 24).map(([x, y], i) => (i % 2 ? [x, y] : [x * 0.84, y * 0.84])), hole: null }
    case 'angle': {
      const t = Math.max(w, Math.min(a, b) * 0.12)
      const L: P[] = [
        [0, 0],
        [a, 0],
        [a, t],
        [t, t],
        [t, b],
        [0, b],
      ]
      return { ring: L.map(([x, y]) => [x - a / 2, y - b / 2]), hole: null }
    }
    case 'flat':
      return { ring: rect(a, w), hole: null }
    case 'round_rod':
      return { ring: circle(a), hole: null }
    default:
      return { ring: rect(a, b), hole: null }
  }
}

/** The part's own shape as a bar. */
function fromPart(p: Part): { s: Section; made: number } {
  const size = p.size?.length === 3 ? p.size : [100, 20, 20]
  const none = { b: null, wall: null, inner_d: null }
  const hex = hexDims(size)
  if (hex) return { s: { ...none, kind: 'hex', a: hex.flats }, made: hex.length }
  const { length, section: sec } = barDims(size)
  const [a, b] = sec
  if (p.cls === 'round' || p.machine === 'Lathe') return { s: { ...none, kind: 'round_rod', a: Math.max(a, b) * (p.machine === 'Lathe' ? 1.12 : 1) }, made: length }
  return { s: { ...none, kind: p.cls === 'tube' ? 'rect_tube' : 'other', a, b }, made: length }
}

function makeBar(p: Part, piece: Piece | null): Bar {
  const own = fromPart(p)
  const made = own.made / 1000
  const turned = !!piece && ['round_tube', 'round_rod', 'hex', 'spline'].includes(piece.kind)
  const { ring, hole } = section(piece && (p.machine !== 'Lathe' || turned) ? piece : own.s)
  const xs = ring.map((q) => q[0])
  const ys = ring.map((q) => q[1])
  const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
  const big = Math.max(w, h)
  // Never wider than the vise and the saw's table take.
  const k = Math.min(shown(big) / big, 0.16 / w, (p.machine === 'Mill' ? 0.075 : 0.1) / h)
  const scale = (r: P[]) => r.map(([x, y]): P => [x * k, y * k])
  return { ring: scale(ring), hole: hole && scale(hole), len: Math.max(made, piece ? Number(piece.length) / 1000 : made + 0.15), made }
}

export interface Picked {
  piece: Piece | null
  plate: Plate | null
}
const picks = new Map<string, Promise<Picked>>()

/** The stock piece or the plate picked for the part, asked for once. */
export function pickedFor(p: Part): Promise<Picked> {
  const key = `${p.piece_id ?? ''}:${p.plate_id ?? ''}`
  if (key === ':') return Promise.resolve({ piece: null, plate: null })
  let got = picks.get(key)
  if (!got) {
    const one = async <T>(table: string, id: string | null) => {
      if (!id) return null
      const { data, error } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
      if (error) picks.delete(key) // offline, say: asked again next time
      return (data as T | null) ?? null
    }
    got = Promise.all([one<Piece>('pieces', p.piece_id), one<Plate>('plates', p.plate_id)]).then(([piece, plate]) => ({ piece, plate }))
    picks.set(key, got)
  }
  return got
}

export const barFor = async (p: Part): Promise<Bar> => makeBar(p, (await pickedFor(p)).piece)

/** What they carry: a length of the bar. */
export const barProp = (b: Bar, len: number): Prop => ({ axis: 2, ring: b.ring, len: Math.min(1.1, Math.max(0.07, len)) })

/** For the machine's tag. */
export function stockLabel(p: Part, { piece, plate }: Picked): { picked: boolean; text: string } {
  if (piece) return { picked: true, text: `${piece.id} · ${sizeLabel(piece)} · ${Number(piece.length)} mm` }
  if (plate) return { picked: true, text: `${plate.code ? `${plate.code} · ` : ''}${Number(plate.thickness)} mm · ${Number(plate.length)} × ${Number(plate.width)}` }
  return { picked: false, text: p.size?.length ? partName({ name: 'Part 1', cls: p.cls, size: p.size, machine: p.machine }) : '' }
}
