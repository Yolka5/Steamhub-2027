import type { Bearing } from '../bearings'
import type { Piece } from '../stock'
import { section, shownLength } from '../stockDraw'
import type { Mesh } from './mesh'
import { build, hex, hole, METAL, ring, Shape, STEEL, type Paint } from './shapes'

// Stock in 3D, built from the sizes that were typed in. The COTS shelf is in shelfSolid.ts.

/** A bar, tube or plate. Long bars are shorter than true scale, like their drawing. */
export function pieceSolid(p: Piece): Mesh {
  const { outer, holes } = section(p)
  return build([{ outer, holes, from: 0, to: p.kind === 'flat' ? p.length : shownLength(p, outer) }])
}

/** The thin plate that closes a bearing, brass coloured. */
const SHIELD: Paint = { tint: [0.82, 0.76, 0.58], shine: 0.8 }

export type BearingSize = Pick<Bearing, 'bore' | 'od' | 'width' | 'flanged' | 'flange_od' | 'flange_width' | 'hex'>
export function bearingSolid(b: BearingSize): Mesh {
  const R = b.od / 2
  const r = b.bore / 2
  // Sizes nobody typed get typical ones, the same as in the drawing
  const w = b.width && b.width > 0 ? b.width : Math.max(b.od * 0.28, 3)
  const bore = b.hex ? hex(b.bore) : ring(r)
  const reach = b.hex ? b.bore / Math.sqrt(3) : r
  const inner = Math.max(r + (R - r) * 0.3, reach + (R - reach) * 0.15)
  const outer = Math.max(R - (R - r) * 0.3, inner + (R - inner) * 0.4)
  const shape = new Shape()
    .slab({ outer: ring(R), holes: [hole(ring(outer))], from: 0, to: w }, STEEL)
    .slab({ outer: ring(outer), holes: [hole(ring(inner))], from: w * 0.08, to: w * 0.92 }, SHIELD)
    .slab({ outer: ring(inner), holes: [hole(bore)], from: 0, to: w }, METAL)
  if (b.flanged) {
    const F = Math.max(b.flange_od ?? b.od * 1.1, R * 2.04) / 2
    shape.slab({ outer: ring(F), holes: [hole(ring(R))], from: 0, to: Math.min(b.flange_width && b.flange_width > 0 ? b.flange_width : w * 0.2, w * 0.6) }, STEEL)
  }
  return shape.mesh()
}
