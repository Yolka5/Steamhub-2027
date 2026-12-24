import { sizeLabel, KINDS, type Piece } from '../lib/stock'
import { pieceSolid } from '../lib/solid/stockSolid'
import { stockDrawing } from '../lib/stockDraw'
import type { OpenPart } from './Solid'

/** A stock piece for the 3D view. */
export const pieceIn3d = (p: Piece): OpenPart => ({
  geometry_path: null,
  make: () => pieceSolid(p),
  id: [p.id, p.kind, p.a, p.b, p.wall, p.inner_d, p.length].join('|'),
  name: `${p.id} ${KINDS[p.kind].label}`,
  material: p.material,
  qty: p.qty > 1 ? p.qty : undefined,
  line: `${sizeLabel(p)}, ${p.length} mm long`,
  note: p.kind !== 'flat' && stockDrawing(p).shortened ? 'Drawn shorter than it is, so you can see its shape.' : undefined,
  to: `/stock/${p.id}`,
})
