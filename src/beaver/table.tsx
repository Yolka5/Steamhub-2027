import { useEffect, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Ic } from './icons'
import { newId, type Fields } from './model'
import { useThing, useVisit } from './parts'
import { gridOf, isNumber, letter, shows } from './sheet'
import type { Store } from './store'

const LIMIT = { rows: 200, cols: 26 }

/** A small spreadsheet. Sums start with "=": =SUM(B2:B5), =B2*1.17. */
export function TableFace({ store, id, editing }: { store: Store; id: string; editing: boolean }) {
  const { f } = useThing(store, id)
  if (editing) return <Edit store={store} id={id} f={f} />
  const grid = gridOf(f)
  return (
    <>
      {f.title && <h3 dir="auto">{String(f.title)}</h3>}
      <table>
        <tbody>
          {grid.rows.map((r, y) => (
            <tr key={r}>
              {grid.cols.map((c, x) => {
                const v = shows(f, y, x, grid)
                return <td key={c} dir="auto" className={isNumber(v) ? 'num' : undefined}>{v}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Edit({ store, id, f }: { store: Store; id: string; f: Fields }) {
  const box = useRef<HTMLDivElement>(null)
  const set = useVisit(store, id)
  const { rows, cols } = gridOf(f)
  const cell = (r: number, c: number) => box.current?.querySelector<HTMLInputElement>(`[data-cell="${r}:${c}"]`)
  // Straight away, or as soon as a new row is there: the next letter must land in it
  const next = useRef<[number, number] | null>(null)
  const go = (r: number, c: number) => {
    const el = cell(r, c)
    if (el) el.focus({ preventScroll: true })
    else next.current = [r, c]
  }
  useLayoutEffect(() => {
    if (!next.current) return
    cell(...next.current)?.focus({ preventScroll: true })
    next.current = null
  })
  useEffect(() => cell(0, 0)?.focus({ preventScroll: true }), [])
  const more = (p: 'r' | 'k', n = 1): Fields => {
    const all = p === 'r' ? rows : cols
    const last = Math.max(0, ...all.map((k) => Number(f[`${p}:${k}`])))
    const room = Math.max(0, (p === 'r' ? LIMIT.rows : LIMIT.cols) - all.length)
    return Object.fromEntries(Array.from({ length: Math.min(n, room) }, (_, i) => [`${p}:${newId().slice(0, 5)}`, last + i + 1]))
  }
  const key = (e: KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    const all = e.currentTarget
    if (e.key === 'Escape') {
      e.stopPropagation()
      store.edit(null)
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (r === rows.length - 1) set(more('r'))
      go(r + 1, c)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const n = r * cols.length + c + (e.shiftKey ? -1 : 1)
      if (n < 0) return
      if (n >= rows.length * cols.length) set(more('r'))
      go(Math.floor(n / cols.length), n % cols.length)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      go(r + (e.key === 'ArrowDown' ? 1 : -1), c)
    } else if (e.key === 'ArrowRight' && all.selectionStart === all.value.length) go(r, c + 1)
    else if (e.key === 'ArrowLeft' && all.selectionEnd === 0) go(r, c - 1)
  }
  /** Cells copied from Google Sheets or Excel land in cells. */
  const paste = (e: ClipboardEvent, r: number, c: number) => {
    const text = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '')
    if (!/[\t\n]/.test(text)) return
    e.preventDefault()
    const got = text.split('\n').map((l) => l.split('\t'))
    const wide = Math.max(...got.map((l) => l.length))
    const [nr, nc] = [more('r', r + got.length - rows.length), more('k', c + wide - cols.length)]
    const [ar, ac] = [[...rows, ...Object.keys(nr).map((k) => k.slice(2))], [...cols, ...Object.keys(nc).map((k) => k.slice(2))]]
    const g: Fields = { ...nr, ...nc }
    got.forEach((l, i) => l.forEach((v, j) => {
      if (ar[r + i] && ac[c + j]) g[`c:${ar[r + i]}:${ac[c + j]}`] = v
    }))
    set(g)
  }
  return (
    <div ref={box}>
      <input className="bb-tabname" dir="auto" value={String(f.title ?? '')} placeholder="Name this table" aria-label="Name this table" onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => {
        if (e.key === 'Escape') store.edit(null)
        if (e.key === 'Enter') go(0, 0)
      }} />
      <table>
        <thead>
          <tr>
            <th />
            {cols.map((c, x) => (
              <th key={c}>
                <button type="button" title="Take off this column" aria-label={`Take off column ${letter(x)}`} onClick={() => cols.length > 1 && set({ [`k:${c}`]: null })}><span>{letter(x)}</span><Ic name="close" /></button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, y) => (
            <tr key={r}>
              <th>
                <button type="button" title="Take off this row" aria-label={`Take off row ${y + 1}`} onClick={() => rows.length > 1 && set({ [`r:${r}`]: null })}><span>{y + 1}</span><Ic name="close" /></button>
              </th>
              {cols.map((c, x) => (
                <td key={c}>
                  <input data-cell={`${y}:${x}`} dir="auto" aria-label={`${letter(x)}${y + 1}`} value={String(f[`c:${r}:${c}`] ?? '')} onChange={(e) => set({ [`c:${r}:${c}`]: e.target.value })} onKeyDown={(e) => key(e, y, x)} onPaste={(e) => paste(e, y, x)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bb-pair">
        <button type="button" className="bb-btn" onClick={() => set(more('r'))}>Add row</button>
        <button type="button" className="bb-btn" onClick={() => set(more('k'))}>Add column</button>
      </div>
    </div>
  )
}
