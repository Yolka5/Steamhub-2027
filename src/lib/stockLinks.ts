import { loadGeometry } from './drawing'
import { barDims, hexDims, logPart, stockLength, type Part, type Subsystem, type Who } from './mfg'
import { tubeWall } from './step/engine'
import { fitsSection, type Piece, type Query } from './stock'
import { selectAll, supabase } from './supabase'

// Which stock a bar part (tube, rod, hex) is cut from. A part points at one piece with `piece_id`,
// and Done cuts it. Every STEP upload gives the parts that have none the pieces already reserved
// for their subsystem, so nobody ties them together by hand.

/** Round and hex bar has to be the size; a profile can be off a little. */
export const TOL = (q: Query) => (q.kind === 'rect_tube' ? 0.5 : 0.2)

/** What to look for in stock, from the part's shape. Null when it isn't cut from bar stock. */
export async function stockQuery(p: Part): Promise<Query | null> {
  if (p.machine === 'CNC' || p.machine === 'Bought' || p.machine === '3D print') return null
  const {
    section: [y, z],
  } = barDims(p.size)
  const length = stockLength(p)
  if (p.cls === 'tube') {
    let wall: number | undefined
    if (p.geometry_path) {
      try {
        wall = tubeWall(await loadGeometry(p.geometry_path)) ?? undefined
      } catch {
        wall = undefined
      }
    }
    return { kind: 'rect_tube', a: y, b: z, wall: wall ? Math.round(wall * 100) / 100 : undefined, length }
  }
  const hex = hexDims(p.size)
  if (hex) return { kind: 'hex', a: hex.flats, length }
  // Round when the section is a circle and it's turned; a milled square bar isn't round stock.
  if (Math.abs(y - z) < 0.05 && (p.cls === 'round' || p.machine === 'Lathe')) return { kind: 'round', a: y, length }
  return null
}

/** Reserved for the part's subsystem, the right size, and long enough. */
export const holdFor = (piece: Piece, part: Pick<Part, 'subsystem_id' | 'size' | 'qty' | 'machine' | 'cls'>, q: Query) =>
  piece.status === 'reserved' && !piece.prototype_id && piece.subsystem_id === part.subsystem_id && fitsSection({ ...q, length: undefined }, piece, TOL(q)) && piece.length >= (q.length ?? 0)

/** Pieces that some part is cut from already. Done and cancelled parts don't hold theirs. */
export async function takenIds(ids: string[]): Promise<Set<string>> {
  const { data } = await supabase.from('parts').select('piece_id').in('piece_id', ids).not('status', 'in', '(done,cancelled)')
  return new Set((data ?? []).map((p) => p.piece_id as string))
}

/** "Aluminum 6061-T6" and "Aluminum 5" are the same metal, steel and aluminum aren't. Unknown is never a match. */
const metal = (m: string | null | undefined) => /[a-z]+/.exec((m ?? '').toLowerCase())?.[0]
const sameMetal = (piece: Piece, part: Part) => !!metal(part.material) && metal(part.material) === metal(piece.material)
/** Nobody is looking when this runs, so a solid shaft never gets a tube: that's for a person to pick. */
const sure = (piece: Piece, part: Part, q: Query) => holdFor(piece, part, q) && sameMetal(piece, part) && !(q.kind === 'round' && piece.kind !== 'round_rod')

/**
 * Gives each open bar part without stock a piece reserved for the subsystem: the uploader's own
 * first, then the one that leaves the least. One piece, one part. A part that has one keeps it.
 */
export async function matchReserved(sub: Pick<Subsystem, 'id'>, who: Who): Promise<number> {
  const { data: rows } = await supabase.from('pieces').select('*').eq('status', 'reserved').eq('subsystem_id', sub.id).is('prototype_id', null)
  const held = (rows ?? []) as Piece[]
  if (!held.length) return 0
  const [taken, { data: list }] = await Promise.all([takenIds(held.map((p) => p.id)), selectAll<Part>(() => supabase.from('parts').select('*').eq('subsystem_id', sub.id).is('piece_id', null).not('status', 'in', '(done,cancelled)').order('id'))])
  const free = held.filter((p) => !taken.has(p.id))
  let linked = 0
  // The longest first: it has the fewest pieces to choose from.
  for (const part of (list ?? []).filter((p) => p.size?.length === 3 && !p.bad).sort((a, b) => stockLength(b) - stockLength(a))) {
    if (!free.length) break
    const q = await stockQuery(part)
    if (!q) continue
    const mine = (p: Piece) => (p.reserved_by === who.userId ? 0 : 1)
    const best = free.filter((p) => sure(p, part, q)).sort((a, b) => mine(a) - mine(b) || a.length - b.length)[0]
    if (!best) continue
    // Only if nobody picked one for it meanwhile
    const { data } = await supabase.from('parts').update({ piece_id: best.id }).eq('id', part.id).is('piece_id', null).select('id')
    if (!data?.length) continue
    free.splice(free.indexOf(best), 1)
    linked++
    await logPart(part.id, 'stock_linked', who, { piece: best.id, cut: stockLength(part) })
  }
  return linked
}
