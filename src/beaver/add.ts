// What a new card starts as, and how things dropped or pasted on the board become cards.
import { choose, kindOf, putFile } from './files'
import { googleOf, playerOf, webUrl } from './links'
import { preview } from './preview'
import { newId, type Fields, type Kind } from './model'
import type { Point, Store } from './store'

const TABLE = [3, 3]
export function startOf(kind: Kind): Fields {
  const line = newId().slice(0, 8)
  switch (kind) {
    case 'todo': return { title: '', [`t:${line}`]: '', [`d:${line}`]: false, [`o:${line}`]: 1 }
    case 'table': {
      const f: Fields = { title: '' }
      for (let i = 0; i < TABLE[0]; i++) f[`r:${newId().slice(0, 5)}`] = i + 1
      for (let i = 0; i < TABLE[1]; i++) f[`k:${newId().slice(0, 5)}`] = i + 1
      return f
    }
    case 'color': return { title: '', hex: '#FE6A00' }
    case 'note': case 'heading': return { text: '' }
    case 'column': case 'doc': return { title: '' }
    case 'image': case 'video': case 'map': case 'sketch': return { note: '', w: 340 }
    default: return { note: '' }
  }
}
/** How far its middle is from its left edge, so it lands under the pointer. */
export const halfOf = (kind: Kind) => ({ heading: 0, board: 78, column: 140, image: 170, video: 170, map: 170, sketch: 170, table: 178 } as Partial<Record<Kind, number>>)[kind] ?? 130

/** Files as cards, next to each other, as one step of undo. */
export function addFiles(store: Store, files: File[], at: Point, say: (why: string) => void) {
  const some = files.slice(0, 30)
  if (files.length > some.length) say('Up to 30 files at a time. The rest were left out.')
  const made = store.addAll(some.map((file, i) => {
    const kind = kindOf(file)
    return { kind, f: { ...startOf(kind), name: file.name, x: Math.round(at[0] - halfOf(kind) + (i % 4) * 364), y: Math.round(at[1] - 26 + Math.floor(i / 4) * 300) } }
  }))
  store.select(made)
  // Two at a time, so the rest of the board stays quick
  let next = 0
  const go = async () => {
    while (next < made.length) {
      const i = next++
      await putFile(store, made[i], some[i], say)
    }
  }
  go()
  go()
}
export const chooseFiles = (store: Store, kind: 'image' | 'file', at: Point, say: (why: string) => void) => choose(kind === 'image' ? 'image/*' : '', true, (files) => addFiles(store, files, at, say))

/** Pasted words: an address becomes a link or a video, cells a table, anything else a note. */
export function addText(store: Store, text: string, at: Point) {
  const t = text.replace(/\r/g, '').trim()
  if (!t) return
  const url = /^https?:\/\//i.test(t) || /^www\./i.test(t) ? webUrl(t) : null
  const kind: Kind = url ? (playerOf(url) ? 'video' : 'link') : /\t/.test(t) ? 'table' : 'note'
  const f: Fields = kind === 'note' ? { text: t.slice(0, 50_000) } : kind === 'table' ? { title: '' } : { ...startOf(kind), url }
  if (kind === 'table') {
    const rows = t.split('\n').slice(0, 200).map((l) => l.split('\t').slice(0, 26))
    const cols = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, () => newId().slice(0, 5))
    cols.forEach((c, i) => (f[`k:${c}`] = i + 1))
    rows.forEach((r, i) => {
      const id = newId().slice(0, 5)
      f[`r:${id}`] = i + 1
      r.forEach((v, j) => (f[`c:${id}:${cols[j]}`] = v))
    })
  }
  const id = store.add(kind, { ...f, x: Math.round(at[0] - halfOf(kind)), y: Math.round(at[1] - 26) })
  store.select([id])
  if (kind === 'link') preview(store, id)
  return kind === 'link' && googleOf(url) ? 'google' : undefined
}

/** The nearest free spot beside these for a copy of them: right, below, left, above, then further out. */
function roomFor(store: Store, ids: string[]): Point {
  const box = (id: string) => [...store.pos(id), ...store.size(id)] as const
  const own = ids.map(box)
  if (!own.length) return [28, 28]
  const [x0, y0] = [Math.min(...own.map((b) => b[0])), Math.min(...own.map((b) => b[1]))]
  const [w, h] = [Math.max(...own.map((b) => b[0] + b[2])) - x0, Math.max(...own.map((b) => b[1] + b[3])) - y0]
  const rest = store.ids.filter((id) => !['arrow', 'ink', 'comment'].includes(store.things.get(id)!.kind) && !store.colOf(id)).map(box)
  const free = ([dx, dy]: Point) => !rest.some((b) => b[0] < x0 + dx + w + 8 && x0 + dx - 8 < b[0] + b[2] && b[1] < y0 + dy + h + 8 && y0 + dy - 8 < b[1] + b[3])
  const [sx, sy] = [Math.round(w + 20), Math.round(h + 20)]
  for (let r = 1; r < 9; r++) {
    const ring: Point[] = []
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) ring.push([i * sx, j * sy])
    // Nearest first; to the right and down before left and up
    const far = ([x, y]: Point) => Math.hypot(x, y) + (x < 0 ? 4000 : 0) + (y < 0 ? 6000 : 0) + (r === 1 && y === 0 && x > 0 ? -1000 : 0)
    const at = ring.sort((a, b) => far(a) - far(b)).find(free)
    if (at) return at
  }
  return [28, 28]
}

/** Copies of these in a free spot beside them, or `by` this much lower to the right. A board stays one board, so its card isn't copied. */
export function copyCards(store: Store, ids: Iterable<string>, by?: number) {
  const all = new Set([...ids].filter((id) => store.things.get(id)?.kind !== 'board'))
  for (const id of [...all]) for (const k of store.inside(id)) if (store.things.get(k)?.kind !== 'board') all.add(k)
  // Arrows between copied cards come along
  for (const id of store.ids) {
    const t = store.things.get(id)!
    if (t.kind === 'arrow' && all.has(String(t.f.a)) && all.has(String(t.f.b))) all.add(id)
  }
  if (!all.size) return []
  const stand = [...all].filter((id) => !['arrow', 'ink'].includes(store.things.get(id)!.kind) && !store.colOf(id))
  const [dx, dy] = by === undefined ? roomFor(store, stand) : [by, by]
  const names = new Map([...all].map((id) => [id, newId()]))
  const made = store.addAll([...all].map((id) => {
    const { kind, f } = store.things.get(id)!
    const g: Fields = { ...f }
    for (const k of ['a', 'b', 'in']) if (names.has(String(g[k]))) g[k] = names.get(String(g[k]))!
    const [x, y] = store.pos(id)
    if (kind !== 'arrow' && kind !== 'ink') Object.assign(g, { x: Math.round(x + dx), y: Math.round(y + dy), ...(f.lock && { lock: null }) })
    if (kind === 'arrow') for (const [k, d] of [['ax', dx], ['bx', dx], ['ay', dy], ['by', dy]] as const) if (typeof g[k] === 'number') g[k] = Number(g[k]) + d
    // The same task twice would be ticked twice
    if (kind === 'todo') for (const k of Object.keys(g)) if (k.startsWith('k:')) g[k] = null
    if (typeof g.o === 'number' && g.in === f.in) g.o += 0.001
    return { kind, f: g, id: names.get(id) }
  }))
  const top = made.filter((id) => !store.colOf(id) || ![...names.values()].includes(store.colOf(id)!))
  store.select(top)
  return top
}
