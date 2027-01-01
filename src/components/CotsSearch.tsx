import { useEffect, useRef, useState } from 'react'
import { COTS_CATEGORIES, catLabel, cotsImage, cotsName, priceText, searchCots, useUsdRate, type CotsItem } from '../lib/cots'
import { useShelfByCots } from '../lib/shelf'
import { Indicator } from './Indicator'

// Search the vendors' catalog: one box, category chips, and rows with picture, vendor, SKU and price
// in USD and NIS. Used by the Catalog page, the wishlist's Add item and the upload's match fix.
// With `browse` (the Catalog page) an empty box lists the whole catalog, more as you scroll.

export function CotsSearch({
  onPick,
  q: q0 = '',
  cat: cat0 = null,
  onQuery,
  autoFocus,
  limit = 40,
  browse,
}: {
  onPick: (c: CotsItem) => void
  q?: string
  cat?: string | null
  /** Told when the words or category change, so a page can keep them in its link. */
  onQuery?: (q: string, cat: string | null) => void
  autoFocus?: boolean
  limit?: number
  browse?: boolean
}) {
  const [q, setQ] = useState(q0)
  const [cat, setCat] = useState<string | null>(cat0)
  const [items, setItems] = useState<CotsItem[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [more, setMore] = useState(false)
  const [paging, setPaging] = useState(false)
  const shelf = useShelfByCots()
  const asked = useRef(0)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    onQuery?.(q, cat)
    const words = q.trim()
    if (!words && !cat && !browse) {
      setItems([])
      setMore(false)
      setState('idle')
      return
    }
    const n = ++asked.current
    setState('loading')
    const t = setTimeout(async () => {
      const { items, error } = await searchCots(words, { cat, lim: limit })
      if (n !== asked.current) return
      setItems(items)
      setMore(items.length === limit)
      setState(error ? 'error' : 'done')
    }, words ? 180 : 0)
    return () => clearTimeout(t)
    // onQuery is the caller's and may change every render; the search follows only q and cat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, cat, limit, browse])

  // The next page when the end of the list comes into view.
  useEffect(() => {
    const el = end.current
    if (!el || !more || state !== 'done') return
    const io = new IntersectionObserver(async (seen) => {
      if (!seen[0]?.isIntersecting || paging) return
      const n = asked.current
      setPaging(true)
      const { items: next } = await searchCots(q.trim(), { cat, lim: limit, off: items.length })
      setPaging(false)
      if (n !== asked.current) return
      setItems((cur) => [...cur, ...next.filter((c) => !cur.some((x) => x.key === c.key))])
      setMore(next.length === limit)
    }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [more, state, items.length, q, cat, limit, paging])

  return (
    <div className="cots">
      <input
        className="field field--big"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoFocus={autoFocus && window.matchMedia('(pointer: fine)').matches}
        data-autofocus={autoFocus ? '' : undefined}
        placeholder="WCP-0991, 18t htd pulley, kraken"
        aria-label="Search the catalog"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="picks cots__cats" role="radiogroup" aria-label="Category">
        <Indicator />
        {COTS_CATEGORIES.map((c) => (
          <button key={c.key} type="button" role="radio" className="pick" aria-checked={cat === c.key} onClick={() => setCat(cat === c.key ? null : c.key)}>
            {c.label}
          </button>
        ))}
      </div>
      {state === 'idle' ? (
        <p className="soft small">Every item from WCP, REV, AndyMark, CTRE, ThriftyBot, Swyft, Redux, Limelight, Luma and Last Anvil, read every week.</p>
      ) : state === 'error' ? (
        <p className="soft">The catalog didn't answer. Try again in a moment.</p>
      ) : items.length === 0 ? (
        <p className="soft">{state === 'loading' ? 'Looking' : !q.trim() && !cat ? 'Type a name or a SKU, or pick a kind above.' : `Nothing matches${cat ? ` in ${catLabel(cat)}` : ''}. Try fewer words or a SKU.`}</p>
      ) : (
        <>
          <ul className="rows cots__list" aria-busy={state === 'loading'}>
            {items.map((c) => (
              <li key={c.key}>
                <CotsRow item={c} onClick={() => onPick(c)} ours={shelf.get(c.key)} />
              </li>
            ))}
          </ul>
          {more && (
            <div ref={end} className="soft small cots__more">
              {paging ? 'Loading more' : ''}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function CotsThumb({ item, size = 56 }: { item: Pick<CotsItem, 'image'>; size?: number }) {
  const src = cotsImage(item.image, size * 2)
  return <span className="cots-thumb" style={{ width: size, height: size }}>{src && <img src={src} alt="" loading="lazy" decoding="async" />}</span>
}

/** In or out of stock at the store (as of the weekly read), and how many we have when it's counted on our shelf. */
export function StockTags({ item, ours }: { item: CotsItem; ours?: number }) {
  return (
    <>
      {item.gone_at ? (
        <span className="tag tag--gone">Not sold anymore</span>
      ) : item.available ? (
        <span className="tag tag--ok">In stock</span>
      ) : item.available === false ? (
        <span className="tag tag--bad">Out of stock</span>
      ) : (
        <span className="tag">Stock not listed</span>
      )}
      {item.discontinued && <span className="tag tag--gone">Discontinued</span>}
      {ours !== undefined && <span className="tag">On our shelf: {ours}</span>}
    </>
  )
}

export function CotsRow({ item, onClick, end, ours }: { item: CotsItem; onClick?: () => void; end?: React.ReactNode; ours?: number }) {
  const { rate } = useUsdRate()
  const body = (
    <>
      <CotsThumb item={item} />
      <span className="row__main">
        <span className="strong cots-row__name">{cotsName(item)}</span>
        <span className="soft small num">
          {[item.vendor, item.sku, priceText(item.price_usd, rate, item.price_from)].filter(Boolean).join(' · ')}
          <StockTags item={item} ours={ours} />
        </span>
      </span>
      {end && <span className="row__end">{end}</span>}
    </>
  )
  return onClick ? (
    <button type="button" className="row cots-row" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="row cots-row">{body}</div>
  )
}
