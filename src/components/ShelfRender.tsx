import type { ShelfKind, Specs } from '../lib/shelf'

// A COTS shelf item drawn from its sizes, face on, in the stock renders' shades: an omni shows its
// rollers, a compliant wheel its spokes in its colour, a pulley or sprocket its teeth and bore, a belt
// its loop. Sizes without a number get typical ones. Not to scale between items.

const LIT = 'var(--render-lit)'
const SHADE = 'var(--render-shade)'
const mid = (t: number) => `color-mix(in srgb, ${LIT} ${Math.round(t * 100)}%, ${SHADE})`
const LINE = 'color-mix(in srgb, var(--render-shade) 70%, black)'

const WHEEL_COLOR: Record<string, string> = {
  Green: '#3f9a5a',
  Orange: '#e38a2e',
  Blue: '#3c6fd1',
  Black: '#3a3a3a',
  Red: '#c94040',
  Purple: '#8a55c4',
  White: '#e9e9e4',
  Yellow: '#e2c23b',
  Grey: '#8a8a86',
}

const P = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`

/** A bore at the centre: hex, spline (a hex with notches) or round. */
function Bore({ bore, r }: { bore?: string; r: number }) {
  if (bore && /hex|hxl/i.test(bore)) {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i
      return P(Math.cos(a) * r, Math.sin(a) * r)
    })
    return <path d={`M${pts.join('L')}Z`} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.6} />
  }
  if (bore && /spline/i.test(bore)) {
    const n = 12
    const pts = Array.from({ length: n * 2 }, (_, i) => {
      const a = (Math.PI / n) * i
      const rr = i % 2 ? r : r * 0.78
      return P(Math.cos(a) * rr, Math.sin(a) * rr)
    })
    return <path d={`M${pts.join('L')}Z`} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.6} />
  }
  return <circle r={r} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.6} />
}

/** A toothed rim: `teeth` bumps between radii r0 and r1. */
function teethPath(teeth: number, r0: number, r1: number) {
  const n = Math.max(8, Math.min(teeth, 72))
  const pts: string[] = []
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n
    const d = (2 * Math.PI) / n
    pts.push(P(Math.cos(a) * r0, Math.sin(a) * r0), P(Math.cos(a + d * 0.2) * r1, Math.sin(a + d * 0.2) * r1), P(Math.cos(a + d * 0.55) * r1, Math.sin(a + d * 0.55) * r1), P(Math.cos(a + d * 0.75) * r0, Math.sin(a + d * 0.75) * r0))
  }
  return `M${pts.join('L')}Z`
}

function Wheel({ s }: { s: Specs }) {
  const type = s.type ?? 'Traction'
  const tire = WHEEL_COLOR[s.color ?? ''] ?? '#3a3a3a'
  if (type === 'Omni' || type === 'Mecanum' || type === 'Vectored') {
    const n = type === 'Omni' ? 10 : 9
    return (
      <g>
        <circle r={40} fill={mid(0.55)} stroke={LINE} strokeWidth={0.8} />
        {Array.from({ length: n }, (_, i) => {
          const a = (360 / n) * i
          return (
            <g key={i} transform={`rotate(${a}) translate(0 -38)${type === 'Omni' ? '' : ' rotate(45)'}`}>
              <rect x={-6.5} y={-4.5} width={13} height={9} rx={4.5} fill={type === 'Omni' ? '#3a3a3a' : tire} stroke={LINE} strokeWidth={0.6} />
            </g>
          )
        })}
        <circle r={14} fill={mid(0.8)} stroke={LINE} strokeWidth={0.6} />
        <Bore bore={s.bore} r={6} />
      </g>
    )
  }
  if (type === 'Compliant' || type === 'Star' || type === 'Flex') {
    // Curved spokes in the wheel's colour: what compliant wheels look like from the side.
    const n = type === 'Star' ? 6 : 8
    const spokes = Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n
      const b = a + 0.55
      return `M${P(Math.cos(a) * 12, Math.sin(a) * 12)}Q${P(Math.cos(a + 0.45) * 30, Math.sin(a + 0.45) * 30)} ${P(Math.cos(b) * 40, Math.sin(b) * 40)}`
    })
    return (
      <g>
        <circle r={44} fill={tire} stroke={LINE} strokeWidth={0.8} />
        <circle r={36} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.5} />
        {spokes.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={tire} strokeWidth={5} strokeLinecap="round" />
        ))}
        <circle r={13} fill={tire} stroke={LINE} strokeWidth={0.6} />
        <Bore bore={s.bore} r={6} />
      </g>
    )
  }
  // Traction, stealth, colson, flywheel: a tyre on a hub.
  return (
    <g>
      <circle r={44} fill={type === 'Stealth' ? tire : '#3a3a3a'} stroke={LINE} strokeWidth={0.8} />
      <circle r={32} fill={mid(0.7)} stroke={LINE} strokeWidth={0.6} />
      {type === 'Colson' || type === 'Flywheel' ? null : Array.from({ length: 6 }, (_, i) => <circle key={i} cx={Math.cos((Math.PI / 3) * i) * 21} cy={Math.sin((Math.PI / 3) * i) * 21} r={5} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.5} />)}
      <Bore bore={s.bore} r={7} />
    </g>
  )
}

function Belt({ s }: { s: Specs }) {
  // A loop, longer for more teeth.
  const L = Math.min(70, 22 + (s.teeth ?? 60) * 0.35)
  const R = 16
  const d = `M${-L / 2} ${-R}L${L / 2} ${-R}A${R} ${R} 0 0 1 ${L / 2} ${R}L${-L / 2} ${R}A${R} ${R} 0 0 1 ${-L / 2} ${-R}Z`
  const ticks = Math.round(L / 4)
  return (
    <g>
      <path d={d} fill="none" stroke="#2f2f2f" strokeWidth={7} />
      {Array.from({ length: ticks }, (_, i) => {
        const x = -L / 2 + (L / ticks) * (i + 0.5)
        return <g key={i}><line x1={x} y1={-R + 3.5} x2={x} y2={-R + 5.5} stroke="#555" strokeWidth={1.4} /><line x1={x} y1={R - 3.5} x2={x} y2={R - 5.5} stroke="#555" strokeWidth={1.4} /></g>
      })}
    </g>
  )
}

function Toothed({ s, kind }: { s: Specs; kind: ShelfKind }) {
  const teeth = s.teeth ?? (kind === 'pinion' ? 12 : 24)
  const R = kind === 'pinion' ? 26 : Math.min(44, 18 + teeth * 0.55)
  const depth = kind === 'sprocket' ? 5 : 3
  const color = s.color ? WHEEL_COLOR[s.color] : kind === 'sprocket' || kind === 'pinion' ? mid(0.45) : mid(0.65)
  return (
    <g>
      {kind === 'pulley' && <circle r={R + 3} fill={mid(0.85)} stroke={LINE} strokeWidth={0.6} />}
      <path d={teethPath(teeth, R - depth, R)} fill={color} stroke={LINE} strokeWidth={0.6} />
      {R > 26 && kind !== 'pinion' && Array.from({ length: 5 }, (_, i) => <circle key={i} cx={Math.cos(((2 * Math.PI) / 5) * i) * (R * 0.55)} cy={Math.sin(((2 * Math.PI) / 5) * i) * (R * 0.55)} r={R * 0.16} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.5} />)}
      <circle r={Math.min(13, R * 0.42)} fill={mid(0.8)} stroke={LINE} strokeWidth={0.5} />
      <Bore bore={s.bore} r={Math.min(7, R * 0.24)} />
    </g>
  )
}

function Motor() {
  // The face: a round can with four mount holes and the shaft.
  return (
    <g>
      <circle r={40} fill={mid(0.4)} stroke={LINE} strokeWidth={0.8} />
      <circle r={30} fill={mid(0.65)} stroke={LINE} strokeWidth={0.6} />
      {Array.from({ length: 4 }, (_, i) => <circle key={i} cx={Math.cos((Math.PI / 2) * i + Math.PI / 4) * 22} cy={Math.sin((Math.PI / 2) * i + Math.PI / 4) * 22} r={3} fill="var(--surface-0)" stroke={LINE} strokeWidth={0.5} />)}
      <circle r={9} fill={mid(0.9)} stroke={LINE} strokeWidth={0.6} />
      <Bore bore="spline" r={4.5} />
    </g>
  )
}

function Stack({ s }: { s: Specs }) {
  // MAXPlanetary: square stages stacked, side on.
  const stages = s.ratio ? 1 : 3
  return (
    <g>
      {Array.from({ length: stages }, (_, i) => (
        <rect key={i} x={-26} y={-34 + i * 22} width={52} height={20} rx={3} fill={mid(0.45 + i * 0.12)} stroke={LINE} strokeWidth={0.7} />
      ))}
      {stages === 1 && <text y={6} textAnchor="middle" fontSize={14} fontWeight={700} fill="var(--surface-0)">{s.ratio}</text>}
      <rect x={-3} y={stages * 22 - 34} width={6} height={14} fill={mid(0.8)} stroke={LINE} strokeWidth={0.5} />
    </g>
  )
}

export function ShelfRender({ kind, specs, className = '' }: { kind: ShelfKind; specs: Specs; className?: string }) {
  return (
    <svg className={`stock-render shelf-render ${className}`} viewBox="-50 -50 100 100" aria-hidden="true">
      {kind === 'wheel' ? <Wheel s={specs} /> : kind === 'belt' ? <Belt s={specs} /> : kind === 'pulley' || kind === 'sprocket' || kind === 'gear' || kind === 'pinion' ? <Toothed s={specs} kind={kind} /> : kind === 'motor' ? <Motor /> : kind === 'maxplanetary' ? <Stack s={specs} /> : <circle r={30} fill={mid(0.6)} stroke={LINE} strokeWidth={0.8} />}
    </svg>
  )
}
