// Ctrl C, Ctrl X and Ctrl V for cards of every kind, within a board and from one board to another. The
// cards travel in the clipboard itself, so another tab can paste them; other programs get their words.
import { copyBoard, withFiles } from './arrange'
import { places, roleOf, shelf } from './boards'
import { lines, newId, type Fields, type Kind } from './model'
import type { Point, Store } from './store'

interface Clip {
  v: 1
  id: string
  board: string
  cut: boolean
  /** `s`: how big it was, so what's pasted can be centered on the pointer. */
  things: { id: string; kind: Kind; f: Fields; s?: Point }[]
}
const KEY = 'beaverboard.clip'
const MARK = /data-beaverboard="([A-Za-z0-9+/=]+)"/

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pack = (c: Clip) => {
  const b = new TextEncoder().encode(JSON.stringify(c))
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s)
}
const okId = (x: unknown) => typeof x === 'string' && /^[0-9a-z]{1,40}$/.test(x)
/** Any page can write to the clipboard, so what's in it is looked at before it's used. */
function read(text: string | null): Clip | null {
  try {
    const c = JSON.parse(text ?? '') as Clip
    const good = c.v === 1 && okId(c.id) && okId(c.board) && Array.isArray(c.things) && c.things.length <= 500 &&
      c.things.every((t) => okId(t.id) && (t.s === undefined || (Array.isArray(t.s) && t.s.length === 2 && t.s.every(Number.isFinite))) && /^[a-z]{1,20}$/.test(t.kind) && t.kind !== 'comment' && t.f && Object.values(t.f).every((v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)))
    return good ? c : null
  } catch {
    return null
  }
}
const unpack = (html: string) => {
  const m = MARK.exec(html)
  try {
    return m ? read(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))) : null
  } catch {
    return null
  }
}

/** A card as plain words. */
function words({ kind, f }: { kind: Kind; f: Fields }) {
  if (kind === 'todo') return [f.title, ...lines(f).map((l) => `${l.done ? '[x]' : '[ ]'} ${l.text}`)].filter(Boolean).join('\n')
  if (kind === 'board') return String(shelf.things.get(String(f.board))?.f.title ?? '')
  const by = (p: string) => Object.keys(f).filter((k) => k.startsWith(p) && f[k] !== null).map((k) => k.slice(p.length))
  if (kind === 'table') {
    const [rows, cols] = (['r:', 'k:'] as const).map((p) => by(p).sort((a, b) => Number(f[p + a]) - Number(f[p + b])))
    return rows.map((r) => cols.map((c) => String(f[`c:${r}:${c}`] ?? '')).join('\t')).join('\n')
  }
  if (kind === 'doc') return [f.title, ...by('bk:').sort((a, b) => Number(f[`bo:${a}`]) - Number(f[`bo:${b}`])).map((b) => new DOMParser().parseFromString(String(f[`b:${b}`] ?? '').replace(/<br>/g, '\n'), 'text/html').body.textContent)].filter(Boolean).join('\n')
  return [f.title, f.text, f.hex, f.url, f.place, f.note].filter(Boolean).join('\n')
}

/** Takes the chosen cards along, with what's in a chosen column and the arrows between them. */
function take(store: Store, ids: Iterable<string>, cut: boolean): Clip | null {
  const all = new Set([...ids].filter((id) => store.things.has(id) && store.things.get(id)!.kind !== 'comment' && !(cut && (store.locked(id) || store.holder(id)))))
  for (const id of [...all]) for (const k of store.inside(id)) all.add(k)
  for (const t of store.things.values()) if (t.kind === 'arrow' && t.f.gone !== true && all.has(String(t.f.a)) && all.has(String(t.f.b))) all.add(t.id)
  if (!all.size) return null
  const things = [...all].map((id) => {
    const t = store.things.get(id)!
    const f: Fields = { ...t.f }
    if (t.kind === 'arrow') {
      // An end on a card that stays behind stays where it is
      for (const [end, x, y] of [['a', 'ax', 'ay'], ['b', 'bx', 'by']] as const)
        if (f[end] && !all.has(String(f[end]))) {
          const [px, py] = store.pos(String(f[end]))
          const [w, h] = store.size(String(f[end]))
          Object.assign(f, { [end]: null, [x]: Math.round(px + w / 2), [y]: Math.round(py + h / 2) })
        }
    } else if (t.kind !== 'ink') {
      const [x, y] = store.pos(id)
      Object.assign(f, { x: Math.round(x), y: Math.round(y) })
      if (f.in && !all.has(String(f.in))) Object.assign(f, { in: null, o: null })
    }
    return { id, kind: t.kind, f, ...(!['arrow', 'ink'].includes(t.kind) && { s: store.size(id).map(Math.round) as Point }) }
  })
  return { v: 1, id: newId(), board: store.board, cut, things }
}

/** For the copy and cut keys. Says whether there was anything to take. */
export function copyTo(store: Store, data: DataTransfer | null, cut: boolean) {
  const c = take(store, store.selected, cut)
  if (!c) return false
  const text = c.things.filter((t) => !['arrow', 'ink'].includes(t.kind)).map(words).filter(Boolean).join('\n\n')
  // The menus can't write everything to the clipboard on a phone, so it's also kept here
  try {
    localStorage.setItem(KEY, JSON.stringify(c))
  } catch {
    // Too big to keep: the keys still work
  }
  if (data) {
    data.setData('text/plain', text)
    data.setData('text/html', `<div data-beaverboard="${pack(c)}">${esc(text).replace(/\n/g, '<br>')}</div>`)
  } else navigator.clipboard?.writeText(text).catch(() => {})
  if (cut) store.remove(c.things.map((t) => t.id))
  return true
}
export const clipIn = (data: DataTransfer) => unpack(data.getData('text/html'))
export function kept(): Clip | null {
  try {
    return read(localStorage.getItem(KEY))
  } catch {
    return null
  }
}

/** Where a drawing or an arrow is, moved. */
const shiftPath = (d: string, dx: number, dy: number) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${(Number(x) + dx).toFixed(1)} ${(Number(y) + dy).toFixed(1)}`)
const spent = new Set<string>()

/** Puts them down centered on a point, or a little lower than before with none. */
export async function pasteCards(store: Store, c: Clip, at: Point | null) {
  // What was cut comes back as the same thing the first time, after that as copies
  const same = c.cut && !spent.has(c.id)
  if (c.cut) spent.add(c.id)
  const corners = c.things.flatMap((t): Point[] => {
    if (t.kind === 'ink') return [...String(t.f.d).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m): Point => [Number(m[1]), Number(m[2])])
    if (t.kind === 'arrow') return ([['a', 'ax', 'ay'], ['b', 'bx', 'by']] as const).flatMap(([e, x, y]): Point[] => (t.f[e] ? [] : [[Number(t.f[x] ?? 0), Number(t.f[y] ?? 0)]]))
    const [x, y, [w, h]] = [Number(t.f.x ?? 0), Number(t.f.y ?? 0), t.s ?? [240, 60]]
    return t.f.in ? [] : [[x, y], [x + w, y + h]]
  })
  const mid = (i: 0 | 1) => {
    let [lo, hi] = [Infinity, -Infinity]
    for (const p of corners) [lo, hi] = [Math.min(lo, p[i]), Math.max(hi, p[i])]
    return corners.length ? (lo + hi) / 2 : 0
  }
  const [dx, dy] = at ? [Math.round(at[0] - mid(0)), Math.round(at[1] - mid(1))] : [28, 28]
  const names = new Map(c.things.map((t) => [t.id, newId()]))
  const made: { id: string; kind: Kind; f: Fields }[] = []
  let left = 0
  for (const t of c.things) {
    const f = t.kind === 'board' ? { ...t.f } : await withFiles(t.f, store.board)
    for (const k of ['a', 'b', 'in']) if (f[k]) f[k] = names.get(String(f[k])) ?? null
    if (t.kind === 'ink') f.d = shiftPath(String(f.d), dx, dy)
    else if (t.kind === 'arrow') {
      for (const [k, by] of [['ax', dx], ['bx', dx], ['ay', dy], ['by', dy]] as const) if (typeof f[k] === 'number') f[k] = Number(f[k]) + by
    } else Object.assign(f, { x: Number(f.x ?? 0) + dx, y: Number(f.y ?? 0) + dy })
    // The same task twice would be ticked twice
    if (t.kind === 'todo' && !same) for (const k of Object.keys(f)) if (k.startsWith('k:')) f[k] = null
    if (t.kind === 'board') {
      const b = String(f.board)
      const info = shelf.things.get(b)?.f
      let up: string | null = store.board
      for (let n = 0; up && up !== b && n < 50; n++) up = (shelf.things.get(up)?.f.parent as string | null) ?? null
      if (!info || info.gone === true || !places[b] || up === b) {
        left++
        continue
      }
      if (same && ['owner', 'editor'].includes(roleOf(b))) shelf.change([{ id: b, kind: 'board', f: { parent: store.board, out: false } }], true)
      else f.board = await copyBoard(b, { parent: store.board })
    }
    made.push({ id: names.get(t.id)!, kind: t.kind, f: { ...f, gone: false, lock: null } })
  }
  if (made.length) {
    store.addAll(made)
    store.select(made.filter((t) => !t.f.in && t.kind !== 'arrow').map((t) => t.id))
  }
  return { made: made.length, left }
}
