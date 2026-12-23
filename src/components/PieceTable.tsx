import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { KINDS, sizeLabel, type Match, type Piece } from '../lib/stock'
import { StatusTag } from './PieceCard'
import { Copy } from './ui'

type Col = 'id' | 'kind' | 'size' | 'length' | 'left' | 'material' | 'location' | 'status'

const VALUE: Record<Col, (m: Match) => string | number | null> = {
  id: (m) => m.piece.id,
  kind: (m) => KINDS[m.piece.kind].label,
  size: (m) => m.piece.a,
  length: (m) => m.piece.length,
  left: (m) => m.leftover,
  material: (m) => m.piece.material,
  location: (m) => m.piece.location,
  status: (m) => m.piece.status,
}

/** The same search results as the cards, as a dense table with no photos. A tap on a header sorts by it. */
export function PieceTable({
  matches,
  showLeft,
  best,
  onReserve,
  picked,
  onPick,
}: {
  matches: Match[]
  showLeft: boolean
  best?: boolean
  onReserve: (p: Piece) => void
  /** While picking several: a tick on each row instead of Reserve. */
  picked?: ReadonlySet<string>
  onPick?: (id: string) => void
}) {
  const [sort, setSort] = useState<{ by: Col; down: boolean } | null>(null)
  const rows = useMemo(() => {
    if (!sort) return matches
    const v = VALUE[sort.by]
    return [...matches].sort((x, y) => {
      const [a, b] = [v(x), v(y)]
      // Empty cells stay last both ways round.
      if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1
      const c = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true })
      return (sort.down ? -c : c) || x.piece.id.localeCompare(y.piece.id)
    })
  }, [matches, sort])
  // First tap up, second down, third back to the search's own order.
  const tap = (by: Col) => setSort((s) => (s?.by !== by ? { by, down: false } : s.down ? null : { by, down: true }))
  const head = (by: Col, label: string) => (
    <th aria-sort={sort?.by === by ? (sort.down ? 'descending' : 'ascending') : undefined}>
      <button type="button" className="th-sort" onClick={() => tap(by)}>
        {label}
        <span aria-hidden="true">{sort?.by === by ? (sort.down ? '↓' : '↑') : ''}</span>
      </button>
    </th>
  )
  return (
    <div className="table-wrap">
      <table className="ctable num stock-table">
        <thead>
          <tr>
            {onPick && <th aria-label="Pick" />}
            {head('id', 'ID')}
            {head('kind', 'Shape')}
            {head('size', 'Size (mm)')}
            {head('length', 'Length (mm)')}
            {showLeft && head('left', 'Left after cut (mm)')}
            {head('material', 'Material')}
            {head('location', 'Location')}
            {head('status', 'Status')}
            {!onPick && <th aria-label="Reserve" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const p = m.piece
            const sel = best && m === matches[0] ? 'is-sel' : undefined
            return (
              <tr key={p.id} className={sel}>
                {onPick && (
                  <td className={sel}>
                    <label className="check">
                      <input type="checkbox" checked={!!picked?.has(p.id)} onChange={() => onPick(p.id)} aria-label={`Pick ${p.id}`} />
                    </label>
                  </td>
                )}
                <td>
                  <Link to={`/stock/${p.id}`} className="strong">
                    {p.id}
                  </Link>
                </td>
                <td className={sel}>{KINDS[p.kind].label}</td>
                <td className={sel}>
                  <Copy value={sizeLabel(p)} />
                </td>
                <td className={sel}>
                  <Copy value={p.length} />
                  {(p.qty ?? 1) > 1 && <span className="soft"> × {p.qty}</span>}
                </td>
                {showLeft && <td className={sel}>{m.leftover == null ? '' : m.leftover < 1 ? 'Exact' : Math.round(m.leftover)}</td>}
                <td className={sel}>{p.material ?? 'Unknown'}</td>
                <td className={sel}>{p.location ?? ''}</td>
                <td className={sel}>
                  <StatusTag piece={p} />
                </td>
                {!onPick && (
                  <td className={sel}>
                    {p.status === 'available' && (
                      <button type="button" className="q-btn q-btn--small" onClick={() => onReserve(p)}>
                        Reserve
                      </button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
