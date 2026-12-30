import { useEffect, useMemo, useState } from 'react'
import { peek } from './cloud'
import { load } from './keep'
import { lines, type Thing } from './model'
import { inCloud, shelf } from './boards'

/** What a card measures, near enough for a picture this small. */
function box(t: Thing) {
  const b = near(t)
  return { ...b, ...(typeof t.f.w === 'number' && t.kind !== 'board' && { w: t.f.w }), ...(typeof t.f.h === 'number' && t.kind !== 'board' && { h: t.f.h }) }
}
function near(t: Thing) {
  const [x, y] = [Number(t.f.x ?? 0), Number(t.f.y ?? 0)]
  const text = String(t.f.text ?? '')
  const rows = text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 30)), 0)
  if (t.kind === 'board') return { x: x + 46, y: y + 14, w: 64, h: 64 }
  if (t.kind === 'heading') return { x, y: y + 10, w: Math.max(80, text.length * 15), h: 22 }
  if (t.kind === 'todo') return { x, y, w: 260, h: 62 + lines(t.f).length * 32 }
  if (t.kind === 'column') return { x, y, w: 280, h: 128 }
  if (t.kind === 'table') {
    const n = (k: string) => Object.keys(t.f).filter((x) => x.startsWith(k) && t.f[x] !== null).length
    return { x, y, w: Math.max(200, n('k:') * 100), h: 40 + n('r:') * 34 }
  }
  if (['image', 'video', 'map', 'sketch'].includes(t.kind)) return { x, y, w: 340, h: Math.round((Number(t.f.w ?? 340) * Number(t.f.rh ?? 2)) / Number(t.f.rw ?? 3)) }
  return { x, y, w: 260, h: 34 + rows * 23 }
}

/** Everything where it shows: a column's cards are inside it, under each other. */
function laid(all: Thing[]) {
  const cols = new Map(all.filter((t) => t.kind === 'column').map((t) => [t.id, t]))
  const free = all.filter((t) => !cols.has(String(t.f.in))).map((t) => ({ t, ...box(t) }))
  const inside = [...cols.values()].flatMap((c) => {
    const own = free.find((x) => x.t === c)!
    if (c.f.shut === true) {
      own.h = 56
      return []
    }
    let y = own.y + 56
    const kids = all.filter((t) => t.f.in === c.id).sort((a, b) => Number(a.f.o ?? 0) - Number(b.f.o ?? 0)).map((t) => {
      const b = { t, ...box(t), x: own.x + 10, y, w: own.w - 20 }
      y += b.h + 8
      return b
    })
    own.h = Math.max(128, Number(c.f.h ?? 0), y - own.y + 2)
    return kids
  })
  return [...free, ...inside]
}

/** The board in small: its real cards, arrows and drawings where they really are. */
export function Mini({ id }: { id: string }) {
  const [things, setThings] = useState<Thing[] | null>(null)
  const n = shelf.things.get(id)?.f.n
  useEffect(() => {
    let off = false
    const show = (t: Thing[] | null) => t && !off && setThings(t.filter((x) => x.f.gone !== true))
    load(id)
      .then(show, () => {})
      .then(() => (inCloud(id) ? peek(id) : null))
      .then(show)
      .catch(() => {})
    return () => {
      off = true
    }
  }, [id, n])
  return <MiniView things={things} />
}

/** Any cards in small: a board as it was, or a template. */
export function MiniView({ things }: { things: Thing[] | null }) {
  const view = useMemo(() => {
    const cards = laid((things ?? []).filter((t) => !['arrow', 'ink', 'comment'].includes(t.kind)))
    if (!cards.length) return null
    const [x0, y0] = [Math.min(...cards.map((c) => c.x)), Math.min(...cards.map((c) => c.y))]
    const [x1, y1] = [Math.max(...cards.map((c) => c.x + c.w)), Math.max(...cards.map((c) => c.y + c.h))]
    // Never bigger than a third of real size, so one lonely note doesn't fill the picture
    const w = Math.max(900, x1 - x0 + 120)
    const h = Math.max(500, y1 - y0 + 120)
    return { cards, at: new Map(cards.map((c) => [c.t.id, c])), box: `${(x0 + x1 - w) / 2} ${(y0 + y1 - h) / 2} ${w} ${h}` }
  }, [things])
  if (!view) return <span className="bb-mini">{things && <em>Nothing on it yet</em>}</span>
  const end = (t: Thing, k: 'a' | 'b') => {
    const c = view.at.get(String(t.f[k]))
    return c ? [c.x + c.w / 2, c.y + c.h / 2] : [Number(t.f[`${k}x`] ?? 0), Number(t.f[`${k}y`] ?? 0)]
  }
  return (
    <span className="bb-mini">
      <svg viewBox={view.box} aria-hidden="true">
        {things!.filter((t) => t.kind === 'arrow').map((t) => {
          const [[ax, ay], [bx, by]] = [end(t, 'a'), end(t, 'b')]
          const [qx, qy] = [(ax + bx) / 2 + 2 * Number(t.f.mx ?? 0), (ay + by) / 2 + 2 * Number(t.f.my ?? 0)]
          return <path key={t.id} className="ln" d={`M${ax} ${ay}Q${qx} ${qy} ${bx} ${by}`} />
        })}
        {view.cards.map(({ t, x, y, w, h }) =>
          t.kind === 'heading' ? (
            <rect key={t.id} className="tx" x={x} y={y} width={w} height={h} rx="11" />
          ) : t.kind === 'board' ? (
            <rect key={t.id} x={x} y={y} width={w} height={h} rx="18" style={{ fill: `var(--bt-${shelf.things.get(String(t.f.board))?.f.color ?? 'steel'})` }} />
          ) : (
            <g key={t.id}>
              <rect className="cd" style={t.f.color ? { fill: `color-mix(in srgb, var(--bt-${t.f.color}) 45%, var(--bb-card))` } : undefined} x={x} y={y} width={w} height={h} rx="14" />
              {t.kind !== 'column' && Array.from({ length: Math.min(12, Math.max(1, Math.floor((h - 24) / 28))) }, (_, i) => (
                <rect key={i} className="tx" x={x + 20} y={y + 20 + i * 28} width={Math.min([190, 150, 205, 120][i % 4], w - 40)} height="9" rx="4.5" />
              ))}
            </g>
          ),
        )}
        {things!.filter((t) => t.kind === 'ink').map((t) => (
          <path key={t.id} className={t.f.pen === 'marker' ? 'ik mk' : 'ik'} d={String(t.f.d)} style={{ stroke: `var(--bb-${t.f.color})` }} />
        ))}
      </svg>
    </span>
  )
}
