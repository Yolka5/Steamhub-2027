import { memo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { KINDS, photoSrc, sizeLabel, type Piece } from '../lib/stock'
import { Copy } from './ui'
import { Icon } from './Icon'
import { LazyStockRender } from './StockRender'

export function Photo({ piece, width = 600, className = '' }: { piece: Piece; width?: number; className?: string }) {
  const [failed, setFailed] = useState(false)
  const src = photoSrc(piece.photo_url, width)
  if (!src || failed) {
    return (
      <div className={`photo photo--empty ${className}`}>
        <Icon name="camera" size={22} />
        <span>{src ? 'Photo not shared' : 'No photo yet'}</span>
      </div>
    )
  }
  return (
    <img
      className={`photo ${className}`}
      src={src}
      alt={`${piece.id}, ${sizeLabel(piece)}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

// On phones the card's left side is tall and narrow
const phone = matchMedia('(max-width: 599px)')
const onPhone = (tell: () => void) => {
  phone.addEventListener?.('change', tell)
  return () => phone.removeEventListener?.('change', tell)
}

/** The drawing and the real photo, so you can still spot the piece on the rack. */
function Visual({ piece, first }: { piece: Piece; first?: boolean }) {
  const [failed, setFailed] = useState(false)
  const narrow = useSyncExternalStore(onPhone, () => phone.matches)
  const src = photoSrc(piece.photo_url, narrow ? 320 : 160)
  const photo = !!src && !failed
  return (
    <Link to={`/stock/${piece.id}`} className="card__link card__visual" data-photo={photo || undefined} aria-label={`Open ${piece.id}`}>
      <LazyStockRender piece={piece} now={first} tall={narrow && !photo} />
      {photo && <img className="card__inset" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    </Link>
  )
}

export function StatusTag({ piece }: { piece: Piece }) {
  if (piece.status === 'available') return <span className="tag tag--ok">Available</span>
  if (piece.status === 'reserved')
    return (
      <span className="tag tag--reserved">
        Reserved{piece.reserved_by_name ? ` by ${piece.reserved_by_name.split(' ')[0]}` : ''}
      </span>
    )
  return <span className="tag">Used</span>
}

// Kept as it is while its piece doesn't change, so typing a size doesn't redraw every card.
export const PieceCard = memo(function PieceCard({
  piece,
  leftover,
  main,
  first,
  onReserve,
  picked,
  onPick,
}: {
  piece: Piece
  leftover: number | null
  main?: boolean
  /** On the first screen: drawn straight away. */
  first?: boolean
  onReserve?: (p: Piece) => void
  /** While picking several: the whole card is one tick. */
  picked?: boolean
  onPick?: () => void
}) {
  return (
    <article className="card" data-picked={picked || undefined}>
      {onPick && (
        <label className="card__pick">
          <input type="checkbox" checked={!!picked} onChange={onPick} aria-label={`Pick ${piece.id}`} />
        </label>
      )}
      <Visual piece={piece} first={first} />
      <div className="card__body">
        <div className="card__top">
          <Link to={`/stock/${piece.id}`} className="card__id num">
            {piece.id}
          </Link>
          <StatusTag piece={piece} />
        </div>
        <div className="card__size num">
          {KINDS[piece.kind].label} <Copy value={sizeLabel(piece)} />
        </div>
        <div className="card__len">
          <Copy value={piece.length}>
            <span className="card__mm">{piece.length}</span> mm
          </Copy>
          {(piece.qty ?? 1) > 1 && <span className="card__qty num"> × {piece.qty}</span>}
          {leftover != null && (
            <span className="card__left num">{leftover < 1 ? 'Exact length' : `${Math.round(leftover)} mm left after cut`}</span>
          )}
        </div>
        <div className="card__meta">
          {piece.material ?? 'Unknown material'}
          {piece.location ? ` · ${piece.location}` : ''}
        </div>
        {piece.status === 'reserved' && piece.reserved_for && <div className="card__meta">For {piece.reserved_for}</div>}
        {onReserve && !onPick && piece.status === 'available' && (
          <button type="button" className={`q-btn q-btn--wide ${main ? 'q-btn--main' : ''}`} onClick={() => onReserve(piece)}>
            Reserve
          </button>
        )}
      </div>
    </article>
  )
})
