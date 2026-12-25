import { useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Icon } from './Icon'
import { Indicator } from './Indicator'
import { useToast } from './ui'
import { useWho } from '../lib/auth'
import { asTyped, morePieces, nextCorner, outsidePieces, placeTyped, startPieces, typedProblem, type LeftKind, type TypedPiece } from '../lib/plateShape'
import { leftText, plateClean, plateSides, setPlateUsed, spotsOutside, type Plate } from '../lib/plates'

// What's left of a used plate: its real shape drawn from above, and the form that says what it is.
// People type clean pieces, the way they always typed one. An L is two strips that share a corner,
// so it takes two numbers, the same as a rectangle. See MANUFACTURING.md, "Plates with an odd shape".

const pathOf = (poly: [number, number][]) => `M${poly.map((q) => q.join(' ')).join('L')}Z`

/** The plate itself from above: what's left is filled, what's cut is only a dashed edge. */
function Sheet({ L, W, cut }: { L: number; W: number; cut: [number, number][][] }) {
  const id = useId()
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={L} height={W}>
        <rect width={L} height={W} fill="#fff" />
        <g transform={`translate(0 ${W}) scale(1 -1)`}>
          {/* The stroke closes the hairline between two boxes side by side. */}
          {cut.map((c, i) => (
            <path key={i} d={pathOf(c)} fill="#000" stroke="#000" strokeWidth={0.5} />
          ))}
        </g>
      </mask>
      <rect width={L} height={W} className="plate-shape__edge" />
      <rect width={L} height={W} className="plate-shape__left" mask={`url(#${id})`} />
    </>
  )
}

export function PlateShape({ plate, className = '' }: { plate: Plate; className?: string }) {
  const [L, W] = plateSides(plate)
  const pad = L * 0.01
  return (
    <svg className={`plate-shape ${className}`} viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${W + 2 * pad}`} role="img" aria-label={leftText(plate) ?? `${L} × ${W}`}>
      <Sheet L={L} W={W} cut={plate.used.map((u) => u.poly)} />
    </svg>
  )
}

const KINDS: { value: LeftKind; label: string }[] = [
  { value: 'one', label: 'Rectangle' },
  { value: 'l', label: 'L shape' },
  { value: 'two', label: 'Two pieces' },
]

/** Which starting shape. */
export function LeftKindPick({ value, onChange }: { value: LeftKind | null; onChange: (k: LeftKind) => void }) {
  return (
    <div className="picks picks--seg" role="radiogroup" aria-label="Shape of what's left">
      <Indicator />
      {KINDS.map((k) => (
        <button key={k.value} type="button" role="radio" className="pick" aria-checked={value === k.value} onClick={() => onChange(k.value)}>
          {k.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The clean pieces of an L × W plate: a drawing that follows the numbers, and a length and width for
 * each piece. A tap on a piece moves it to the next corner; dragging puts it anywhere, and it
 * catches on the plate's edges.
 */
export function LeftPieces({ L, W, pieces, onChange }: { L: number; W: number; pieces: TypedPiece[]; onChange: (p: TypedPiece[]) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ i: number; px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  const placed = pieces.map((p) => placeTyped(p, L, W))
  const cut = useMemo(() => outsidePieces(L, W, pieces.map((p) => placeTyped(p, L, W))), [pieces, L, W])
  const pad = L * 0.01
  const font = Math.min(L * 0.055, W * 0.3)
  const set = (i: number, patch: Partial<TypedPiece>) => onChange(pieces.map((p, k) => (k === i ? { ...p, ...patch } : p)))

  const at = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM()
    if (!m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    // The drawing's y runs down, the plate's runs up from its corner.
    return { x: p.x, y: W - p.y, scale: m.a }
  }
  const down = (e: PointerEvent, i: number) => {
    const p = at(e)
    if (!p) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { i, px: p.x, py: p.y, x: placed[i].x, y: placed[i].y, moved: false }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    const p = at(e)
    if (!d || !p) return
    const [dx, dy] = [p.x - d.px, p.y - d.py]
    if (!d.moved && Math.hypot(dx, dy) * p.scale < 6) return
    d.moved = true
    const catchAt = 12 / p.scale
    const side = (v: number, room: number) => (v < catchAt ? 'start' : v > room - catchAt ? 'end' : Math.round(v))
    set(d.i, { x: side(d.x + dx, L - placed[d.i].w), y: side(d.y + dy, W - placed[d.i].h) })
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved) onChange(pieces.map((p, k) => (k === d.i ? nextCorner(p, L, W) : p)))
  }

  return (
    <div className="left-pieces">
      <svg ref={svg} className="left-pieces__plate" viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${W + 2 * pad}`} role="group" aria-label={`Plate ${L} × ${W} mm`}>
        <Sheet L={L} W={W} cut={cut} />
        {placed.map((r, i) => (
          <g
            key={i}
            className="left-pieces__piece"
            data-guess={r.guess || undefined}
            role="button"
            tabIndex={0}
            aria-label={`Piece ${i + 1}: move to the next corner`}
            onPointerDown={(e) => down(e, i)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              set(i, nextCorner(pieces[i], L, W))
            }}
          >
            <rect x={r.x} y={W - r.y - r.h} width={r.w} height={r.h} />
            {pieces.length > 1 && (
              // Each number sits at the far end of its piece, so the two strips of an L don't share a spot.
              <text x={r.w > r.h ? r.x + r.w * (r.x > 0 ? 0.2 : 0.8) : r.x + r.w / 2} y={r.w > r.h ? W - r.y - r.h / 2 : W - r.y - r.h * (r.y > 0 ? 0.2 : 0.8)} fontSize={font} dominantBaseline="central" textAnchor="middle">
                {i + 1}
              </text>
            )}
          </g>
        ))}
      </svg>
      <p className="soft small">Dashed is cut away. Tap a piece to move it to another corner, or drag it.</p>
      <ul className="left-pieces__list">
        {pieces.map((p, i) => (
          <li key={i} className="left-pieces__row" data-many={pieces.length > 1 || undefined}>
            {pieces.length > 1 && <span className="num strong left-pieces__no">{i + 1}</span>}
            <label className="ctl">
              <span className="ctl__name">Length (mm)</span>
              <input className="field num" inputMode="decimal" value={p.length} onChange={(e) => set(i, { length: e.target.value })} />
            </label>
            <label className="ctl">
              <span className="ctl__name">Width (mm)</span>
              <input className="field num" inputMode="decimal" value={p.width} onChange={(e) => set(i, { width: e.target.value })} />
            </label>
            {pieces.length > 1 && (
              <button type="button" className="icon-btn" aria-label={`Remove piece ${i + 1}`} onClick={() => onChange(pieces.filter((_, k) => k !== i))}>
                <Icon name="close" size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="text-btn left-pieces__more" onClick={() => onChange(morePieces(pieces))}>
        Add another piece
      </button>
    </div>
  )
}

/** The kind the pieces look like, so the picker follows added and removed pieces. */
const kindOf = (pieces: TypedPiece[], picked: LeftKind): LeftKind | null => (pieces.length === 1 ? 'one' : pieces.length === 2 && picked !== 'one' ? picked : null)

/**
 * For a partly used plate: say which clean pieces are left. Everything outside them is saved as cut,
 * so Nest parts lays out inside them and a part fits when it fits in any of them. Shows what's
 * already known, and opens the form at once when nobody marked the plate yet.
 */
export function PlateLeftForm({ plate, onSaved }: { plate: Plate; onSaved: (p: Plate) => void }) {
  const toast = useToast()
  const who = useWho()
  const [L, W] = plateSides(plate)
  const clean = plateClean(plate)
  const [open, setOpen] = useState(!clean)
  const [kind, setKind] = useState<LeftKind>('one')
  const [pieces, setPieces] = useState(() => startPieces('one', L, W))
  const [busy, setBusy] = useState(false)
  const name = plate.code ?? `${L} × ${W}`
  const nested = plate.used.some((u) => u.parts.length)

  const change = () => {
    // Pieces typed before come back as they were; cut outlines can't be typed, so those start empty.
    const known = !nested && clean?.rects?.length && clean.rects.length <= 6 ? asTyped(clean.rects, L, W) : null
    const [a, b] = known ?? []
    setKind(known?.length === 2 ? (a.length === String(L) || b.length === String(L) ? 'l' : 'two') : 'one')
    setPieces(known ?? startPieces('one', L, W))
    setOpen(true)
  }

  const save = async () => {
    if (busy) return
    if (!who) return toast('Sign in to save it on the plate.')
    const problem = typedProblem(pieces, L, W)
    if (problem) return toast(problem)
    const before = plate.used
    setBusy(true)
    const res = await setPlateUsed(plate.id, spotsOutside(L, W, pieces.map((p) => placeTyped(p, L, W)), who.name), who)
    setBusy(false)
    if (res.error || !res.data) return toast(res.error ?? 'Saving failed')
    onSaved(res.data)
    setOpen(!res.data.used.length)
    toast(`${name}: ${leftText(res.data) ?? 'all of it left'}.`, {
      undo: async () => {
        const r = await setPlateUsed(plate.id, before, who)
        if (r.data) onSaved(r.data)
        else if (r.error) toast(r.error)
      },
    })
  }

  if (!open && clean)
    return (
      <div className="plate-left">
        <PlateShape plate={plate} className="plate-shape--big" />
        <p>{sentence(leftText(plate) ?? '')}</p>
        <button type="button" className="q-btn" onClick={change}>
          Change what's left
        </button>
      </div>
    )

  return (
    <div className="plate-left">
      <p className="strong">What's left of it?</p>
      <LeftKindPick
        value={kindOf(pieces, kind)}
        onChange={(k) => {
          setKind(k)
          setPieces(startPieces(k, L, W))
        }}
      />
      <LeftPieces L={L} W={W} pieces={pieces} onChange={setPieces} />
      {nested && <p className="small">Saving replaces the outlines of the parts Nest cut here.</p>}
      <div className="piece-edit__actions">
        <button type="button" className="q-btn" onClick={save}>
          {busy ? 'Saving' : "Save what's left"}
        </button>
        {clean && (
          <button type="button" className="q-btn" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
      </div>
    </div>
  )
}

const sentence = (t: string) => (t ? `${t[0].toUpperCase()}${t.slice(1)}.` : '')
