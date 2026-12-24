import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { stockDrawing } from '../lib/stockDraw'
import { sizeLabel, type Piece } from '../lib/stock'

/** The whole piece, drawn from its profile and length. Shades come from the theme, so it works in dark mode too. */
export const StockRender = memo(function StockRender({ piece, className = '', tall }: { piece: Piece; className?: string; tall?: boolean }) {
  const d = useMemo(() => stockDrawing(piece, tall), [piece, tall])
  return (
    <svg
      className={`stock-render ${className}`}
      viewBox={d.viewBox}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`${piece.id}, ${sizeLabel(piece)}, ${piece.length} mm${d.shortened ? ', drawn shorter than true scale' : ''}`}
    >
      {d.faces.map((face, i) => {
        // Lit faces lean to --render-lit, turned-away ones to --render-shade; both flip with the theme.
        const color = `color-mix(in srgb, var(--render-lit) ${Math.round(Math.min(96, 8 + 95 * face.tone ** 1.6))}%, var(--render-shade))`
        // A hairline in the face's own colour closes the seams between the facets of round bars.
        return <path key={i} d={face.d} fillRule={face.rule} vectorEffect="non-scaling-stroke" style={{ fill: color, stroke: face.rule ? 'none' : color, strokeWidth: 0.6 }} />
      })}
      <path d={d.lines} className="stock-render__lines" vectorEffect="non-scaling-stroke" />
    </svg>
  )
})

// One watcher for the whole list. Hundreds of pieces are a few drawings on screen and the rest on the way.
const waiting = new WeakMap<Element, () => void>()
let watcher: IntersectionObserver | null = null
const watch = () =>
  (watcher ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          waiting.get(e.target)?.()
          watcher?.unobserve(e.target)
        }
    },
    { rootMargin: '900px 0px' },
  ))

/** The same drawing in a long list: made when its card comes near the screen. `now` for the first ones. */
export function LazyStockRender({ piece, now, tall }: { piece: Piece; now?: boolean; tall?: boolean }) {
  const [near, setNear] = useState(!!now)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = box.current
    if (near || !el) return
    waiting.set(el, () => setNear(true))
    watch().observe(el)
    return () => watcher?.unobserve(el)
  }, [near])
  return near ? <StockRender piece={piece} tall={tall} /> : <span ref={box} className="stock-render" />
}
