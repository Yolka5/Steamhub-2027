import { useId } from 'react'
import type { Bearing } from '../lib/bearings'

// A bearing drawn from its sizes, in the same style and theme shades as the stock renders
// (StockRender): seen from the front and a little to the side, so the face, the rings, the bore
// (round or hex), the width and the flange all show. Sizes without a number get typical ones.

type Shape = Pick<Bearing, 'bore' | 'od' | 'width' | 'flanged' | 'flange_od' | 'flange_width' | 'hex'>

/** A three-quarter view: round faces look this much narrower than tall. */
const K = 0.78
/** And how much of the width shows from that angle. */
const S = Math.sqrt(1 - K * K)

const tone = (t: number) => `color-mix(in srgb, var(--render-lit) ${Math.round(Math.min(96, 8 + 95 * t ** 1.6))}%, var(--render-shade))`

/** An ellipse at x = cx (centred on y = 0) for a circle of radius r. */
const ell = (cx: number, r: number) => {
  const rx = r * K
  return `M${cx - rx} 0a${rx} ${r} 0 1 0 ${2 * rx} 0a${rx} ${r} 0 1 0 ${-2 * rx} 0Z`
}

/** The back end's visible edge: the left half of its ellipse. */
const back = (cx: number, r: number) => `M${cx} ${-r}A${r * K} ${r} 0 0 0 ${cx} ${r}`

/** A cylinder's side, from x0 to x1, radius r: the strip between its two end ellipses. */
const side = (x0: number, x1: number, r: number) => `M${x0} ${-r}L${x1} ${-r}L${x1} ${r}L${x0} ${r}Z`

/** The bore as seen on the front face: a circle, or a hexagon with flats `across` apart. */
function hole(cx: number, across: number, hex: boolean) {
  if (!hex) return ell(cx, across / 2)
  const R = across / Math.sqrt(3) // corner radius from the distance across flats
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6
    return `${cx + Math.cos(a) * R * K} ${Math.sin(a) * R}`
  })
  return `M${pts.join('L')}Z`
}

export function BearingRender({ bearing, className = '' }: { bearing: Shape; className?: string }) {
  const id = useId().replace(/:/g, '')
  const R = bearing.od / 2
  const r = bearing.bore / 2
  if (!(R > 0) || !(r > 0) || r >= R) return <svg className={`stock-render ${className}`} viewBox="0 0 10 10" aria-hidden="true" />

  const w = bearing.width && bearing.width > 0 ? bearing.width : Math.max(bearing.od * 0.28, 3)
  const flanged = bearing.flanged
  const fR = flanged ? Math.max(bearing.flange_od ?? bearing.od * 1.1, R * 1.04) / 2 : R
  const fw = flanged ? S * Math.min(bearing.flange_width && bearing.flange_width > 0 ? bearing.flange_width : w * 0.2, w * 0.6) : 0

  // The flange is at the back, so the front face shows the rings.
  const front = w * S
  const outerIn = R - (R - r) * 0.3 // the outer ring's inside
  const innerOut = r + (R - r) * 0.3 // the inner ring's outside
  const ring = (a: number, b: number, at: number) => `${ell(at, a)}${ell(at, b)}`

  // Back to front, each part with its own outline, so nearer parts hide the edges behind them.
  type Part = { faces: { d: string; t: number; rule?: 'evenodd' }[]; lines: string }
  const parts: Part[] = []
  if (flanged)
    parts.push({
      faces: [{ d: ell(0, fR), t: 0.3 }, { d: side(0, fw, fR), t: 0.45 }, { d: ell(fw, fR), t: 0.72 }],
      lines: `${back(0, fR)}M0 ${-fR}L${fw} ${-fR}M0 ${fR}L${fw} ${fR}${ell(fw, fR)}`,
    })
  parts.push(
    {
      faces: [...(flanged ? [] : [{ d: ell(0, R), t: 0.3 }]), { d: side(fw, front, R), t: 0.5 }],
      lines: `${flanged ? '' : back(0, R)}M${fw} ${-R}L${front} ${-R}M${fw} ${R}L${front} ${R}`,
    },
    {
      faces: [
        { d: ring(R, outerIn, front), t: 0.92, rule: 'evenodd' }, // outer ring
        { d: ring(outerIn, innerOut, front), t: 0.55, rule: 'evenodd' }, // seal over the balls
        { d: `${ell(front, innerOut)}${hole(front, bearing.bore, bearing.hex)}`, t: 0.85, rule: 'evenodd' }, // inner ring
        { d: hole(front, bearing.bore, bearing.hex), t: 0.38 }, // the bore's inside wall; the see-through part is cut out below
      ],
      lines: `${ell(front, R)}${ell(front, outerIn)}${ell(front, innerOut)}${hole(front, bearing.bore, bearing.hex)}`,
    },
  )

  const top = fR * 1.06
  const left = -fR * K - top * 0.04
  const right = front + R * K + top * 0.04
  return (
    <svg
      className={`stock-render ${className}`}
      viewBox={`${left} ${-top} ${right - left} ${2 * top}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`Bearing ${bearing.bore} x ${bearing.od} mm${bearing.hex ? ', hex bore' : ''}${flanged ? ', flanged' : ''}`}
    >
      {/* The bore is a hole: where its front and back openings line up, you see what's behind. */}
      <defs>
        <clipPath id={`${id}f`}>
          <path d={hole(front, bearing.bore, bearing.hex)} />
        </clipPath>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x={left} y={-top} width={right - left} height={2 * top}>
          <rect x={left} y={-top} width={right - left} height={2 * top} fill="white" />
          <path d={hole(0, bearing.bore, bearing.hex)} fill="black" clipPath={`url(#${id}f)`} />
        </mask>
      </defs>
      <g mask={`url(#${id}m)`}>
      {parts.map((p, n) => (
        <g key={n}>
          {p.faces.map((f, i) => (
            <path key={i} d={f.d} fillRule={f.rule} vectorEffect="non-scaling-stroke" style={{ fill: tone(f.t), stroke: tone(f.t), strokeWidth: 0.4 }} />
          ))}
          <path d={p.lines} className="stock-render__lines" vectorEffect="non-scaling-stroke" />
        </g>
      ))}
      </g>
    </svg>
  )
}
