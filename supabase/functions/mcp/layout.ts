// Where things go on a BeaverBoard board, for Claude, which can't see it: how big every card comes out on
// screen (the sizes in src/beaver/beaver.css), rows with straight edges, and nothing on top of anything.
// scripts/beaver/board.mjs (job `claude`) measures these sizes against the real cards. No packages in here.

type Value = string | number | boolean | null
export type Fields = Record<string, Value>
export interface Thing { id: string; kind: string; f: Fields }
export interface Box { x: number; y: number; w: number; h: number }

// ---------- letters ----------

// How wide each letter from space to ~ is, in hundredths of the font's size. Newsreader as titles have it: pulled together a little
const WIDE = {
  work: '20 27 38 72 61 79 75 23 41 41 41 53 25 51 25 44 67 39 54 57 60 57 60 53 58 61 25 25 53 53 53 57 85 73 64 74 75 64 60 76 74 25 45 69 59 91 74 79 66 79 66 61 65 71 73 109 69 68 62 41 44 41 53 43 35 53 61 53 61 56 35 61 60 24 24 53 24 92 60 58 61 61 37 47 38 59 52 77 55 52 50 41 24 41 53',
  bold: '19 29 45 73 64 79 77 26 44 44 43 54 27 49 27 44 68 39 56 58 61 58 61 56 60 62 27 27 54 54 54 58 87 73 64 75 75 63 59 76 72 25 43 71 59 90 72 79 67 81 66 64 66 70 73 109 71 70 63 44 44 44 54 47 35 56 62 55 62 57 37 62 61 26 26 56 26 94 61 60 62 62 39 49 41 60 54 80 59 54 51 44 23 44 54',
  voice: '20 25 34 56 56 77 69 18 24 24 41 49 22 33 21 24 56 56 56 56 56 56 56 56 56 56 24 25 49 49 49 41 87 69 63 68 73 62 57 73 78 32 39 71 59 96 74 75 59 75 63 53 65 74 67 95 70 67 61 30 25 30 49 40 49 43 52 41 53 43 33 48 53 26 23 52 25 80 55 50 54 52 38 35 33 51 50 72 48 50 41 29 22 29 49',
}
export type Face = keyof typeof WIDE
const table = Object.fromEntries(Object.entries(WIDE).map(([k, v]) => [k, v.split(' ').map(Number)])) as Record<Face, number[]>
export function wideOf(text: string, size: number, face: Face = 'work') {
  let n = 0
  for (const c of text) n += table[face][c.charCodeAt(0) - 32] ?? (/\p{M}/u.test(c) ? 0 : /\p{Emoji_Presentation}|[\u3000-\u9fff\uac00-\ud7af]/u.test(c) ? 110 : 58)
  return (n * size) / 100
}
/** The lines a text breaks into, as a browser does it: after spaces and hyphens, and inside a word only when it's alone on its line. */
export function wrap(text: string, room: number, size: number, face: Face = 'work'): string[] {
  const out: string[] = []
  for (const line of text.split('\n')) {
    let now = ''
    for (const word of line.match(/\s+|[^\s-]+-*|-+/g) ?? []) {
      if (!word.trim() || wideOf(now + word, size, face) <= room) {
        now += word
        continue
      }
      if (now.trim()) out.push(now.trimEnd())
      now = word
      while (wideOf(now, size, face) > room && now.length > 1) {
        let n = now.length - 1
        while (n > 1 && wideOf(now.slice(0, n), size, face) > room) n--
        out.push(now.slice(0, n))
        now = now.slice(n)
      }
    }
    out.push(now.trimEnd())
  }
  return out
}

// ---------- words with a shape ----------

export interface Line { kind: 'head' | 'item' | 'line' | 'gap'; text: string; mark?: string }
/** A note's lines, the same rules as src/beaver/rich.tsx. Null when it's only words. */
export function richOf(text: string): Line[] | null {
  if (!/^(#{1,3}|[-*•]|\d{1,3}[.)])\s+\S|\*\*\S/m.test(text)) return null
  return text.split('\n').map((raw) => {
    const m = /^\s*(#{1,3}|[-*•]|\d{1,3}[.)])\s+(\S.*)$/.exec(raw)
    if (!m) return raw.trim() ? { kind: 'line', text: raw } : { kind: 'gap', text: '' }
    return m[1][0] === '#' ? { kind: 'head', text: m[2] } : { kind: 'item', text: m[2], mark: /\d/.test(m[1]) ? m[1] : '•' }
  })
}
export const bare = (t: string) => t.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '$1')

// ---------- how big a card is ----------

export const order = (f: Fields, p: string, by: (id: string) => unknown = (id) => f[p + id]) =>
  Object.keys(f).filter((k) => k.startsWith(p) && f[k] !== null).map((k) => k.slice(p.length)).sort((a, b) => Number(by(a) ?? 0) - Number(by(b) ?? 0) || (a < b ? -1 : 1))
const cells = (f: Fields) => {
  const [rows, cols] = [order(f, 'r:'), order(f, 'k:')]
  return { rows, cols, at: (r: string, c: string) => String(f[`c:${r}:${c}`] ?? '') }
}
const s = (v: unknown) => String(v ?? '')
const NATURAL: Record<string, number> = { column: 280, board: 156, image: 340, video: 340, map: 340, sketch: 340, hub: 300 }

/** A table's columns, as wide as the browser makes them. */
export function columnsOf(t: Thing, w?: number) {
  const { rows, cols, at } = cells(t.f)
  if (w) return cols.map(() => (w - 2) / Math.max(1, cols.length))
  return cols.map((c) => Math.min(260, Math.max(84, ...rows.map((r) => wideOf(at(r, c), 14) + 21))))
}
export function widthOf(t: Thing): number {
  const w = Number(t.f.w)
  if (w) return w
  if (t.kind === 'table') return Math.max(200, 2 + columnsOf(t).reduce((n, c) => n + c, 0))
  if (t.kind === 'heading') return Math.min(640, Math.max(120, 22 + Math.max(...(s(t.f.text) || 'Heading').split('\n').map((l) => wideOf(l, 32, 'voice')))))
  return NATURAL[t.kind] ?? 260
}
const ratio = (f: Fields) => (Number(f.rw) > 0 && Number(f.rh) > 0 ? Number(f.rw) / Number(f.rh) : 1.5)
const lines = (text: string, room: number, size: number, face?: Face) => wrap(text, room, size, face).length

export function noteHigh(text: string, room: number) {
  const rich = richOf(text)
  if (!rich) return lines(text || 'Write something', room, 15) * 22.5
  return rich.reduce((n, l, i) => n + (l.kind === 'gap' ? 10 : l.kind === 'head' ? lines(bare(l.text), room, 20, 'voice') * 25 + 6 + (i ? 8 : 0) : l.kind === 'item' ? lines(bare(l.text), room - 20, 15) * 22.5 + 3 : lines(bare(l.text), room, 15) * 22.5), 0)
}
export function heightOf(t: Thing, w: number, kids: Thing[] = []): number {
  const f = t.f
  const h = Number(f.h) || 0
  const title = (x: unknown, room: number) => (x ? lines(s(x), room, 20, 'voice') * 25 + 6 : 0)
  const cap = (x: unknown, pad = 30) => (x ? 20 + lines(s(x), w - pad, 14) * 21 : 0)
  switch (t.kind) {
    case 'column': return f.shut === true ? 56 : Math.max(128, h, 58 + kids.reduce((n, k) => n + heightOf(k, w - 20) + 8, 0))
    case 'heading': return Math.max(h, 10 + lines(s(f.text) || 'Heading', w - 18, 32, 'voice') * 36.8)
    case 'todo': return Math.max(h, 34 + title(f.title || 'To-do', w - 38) + order(f, 't:', (i) => f[`o:${i}`]).reduce((n, i) => n + 10 + lines(s(f[`t:${i}`]) || 'To-do', w - 68, 15) * 22.5, 0))
    case 'table': {
      const { rows, cols, at } = cells(f)
      const wide = columnsOf(t, Number(f.w) || undefined)
      return Math.max(h, 2 + (f.title ? 18 + title(f.title, w - 30) : 0) + rows.reduce((n, r) => n + Math.max(34, 13 + Math.max(1, ...cols.map((c, i) => lines(at(r, c), wide[i] - 21, 14))) * 21), 0))
    }
    case 'doc': {
      const lead = order(f, 'bk:', (i) => f[`bo:${i}`]).slice(0, 7).reduce((n, i) => n + 4 + lines(s(f[`b:${i}`]).replace(/<[^>]+>/g, ''), w - 38, 14) * 21, 0)
      return h || 34 + title(f.title || 'Document', w - 38) + Math.min(168, lead || 21)
    }
    case 'image': return h || 2 + (w - 2) / ratio(f) + cap(f.note)
    case 'video': return h || 2 + ((w - 2) * 9) / 16 + cap(f.note)
    case 'map': return h || 2 + ((w - 2) * 2) / 3 + 70
    case 'sketch': return h || 2 + ((w - 2) * 2) / 3 + cap(f.note)
    case 'color': return h || 2 + 116 + 22 + lines(s(f.title) || 'Color', w - 30, 15, 'bold') * 20.25 + 26
    case 'board': return h || 141
    case 'link': {
      const pic = f.pic ? Math.min(220, (w - 2) / (Number(f.rw) > 0 ? ratio(f) : 1.9)) : 0
      const about = f.note ? lines(s(f.note), w - 30, 14) : f.about ? Math.min(3, lines(s(f.about), w - 30, 14)) : 0
      return Math.max(h, 26 + pic + Math.max(44, lines(s(f.title) || 'Link', w - 82, 15, 'bold') * 20.25 + 26) + (about ? 12 + about * 21 : 0))
    }
    case 'file': return Math.max(h, 26 + Math.max(44, lines(s(f.name) || 'File', w - 82, 15, 'bold') * 20.25 + 26) + (f.note ? 12 + lines(s(f.note), w - 30, 14) * 21 : 0))
    case 'audio': return Math.max(h, 78 + cap(f.note))
    case 'hub': return Math.max(h, f.what === 'changes' ? 260 : 112)
    default: return Math.max(h, 34 + noteHigh(s(f.text), w - 38))
  }
}

// ---------- the whole board ----------

const LOOSE = ['arrow', 'ink', 'comment']
/** Where everything is, cards in columns included. */
export function boxes(things: Thing[]): Map<string, Box> {
  const out = new Map<string, Box>()
  const cols = new Map(things.filter((t) => t.kind === 'column').map((t) => [t.id, t]))
  const kids = new Map<string, Thing[]>()
  for (const t of things) if (!LOOSE.includes(t.kind) && cols.has(s(t.f.in))) kids.set(s(t.f.in), [...(kids.get(s(t.f.in)) ?? []), t])
  for (const t of things) {
    if (LOOSE.includes(t.kind) || cols.has(s(t.f.in))) continue
    const mine = (kids.get(t.id) ?? []).sort((a, b) => Number(a.f.o ?? 0) - Number(b.f.o ?? 0) || (a.id < b.id ? -1 : 1))
    const [x, y, w] = [Number(t.f.x ?? 0), Number(t.f.y ?? 0), widthOf(t)]
    out.set(t.id, { x, y, w, h: Math.ceil(heightOf(t, w, mine)) })
    if (t.f.shut === true) continue
    let down = y + 56
    for (const k of mine) {
      const h = Math.ceil(heightOf(k, w - 20))
      out.set(k.id, { x: x + 10, y: down, w: w - 20, h })
      down += h + 8
    }
  }
  return out
}
const meet = (a: Box, b: Box, room = 0) => a.x < b.x + b.w + room && b.x < a.x + a.w + room && a.y < b.y + b.h + room && b.y < a.y + a.h + room
const standing = (things: Thing[]) => things.filter((t) => !LOOSE.includes(t.kind) && !things.some((c) => c.kind === 'column' && c.id === t.f.in))

/** Cards that lie on top of each other, as pairs. */
export function overlaps(things: Thing[]): [string, string][] {
  const at = boxes(things)
  const all = standing(things)
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => meet(at.get(a.id)!, at.get(b.id)!, -6)).map((b): [string, string] => [a.id, b.id]))
}

/**
 * Something got taller or came in: whatever it now lies on moves down, and whatever that lands on after it.
 * What already overlapped was put there by someone and stays. Returns the ids that moved.
 */
export function settle(things: Thing[], before: Set<string>, touched: Set<string>): string[] {
  const at = boxes(things)
  const all = standing(things)
  const moved = new Set<string>()
  const key = (a: string, b: string) => [a, b].sort().join()
  const line = all.filter((t) => touched.has(t.id)).map((t) => t.id)
  for (let turn = 0; line.length && turn < 2000; turn++) {
    const a = line.shift()!
    for (const t of all) {
      if (t.id === a || before.has(key(a, t.id)) || !meet(at.get(a)!, at.get(t.id)!)) continue
      // The lower one moves. A locked one never does.
      const mine = all.find((x) => x.id === a)!
      const low = t.f.lock === true ? mine : mine.f.lock === true || at.get(t.id)!.y >= at.get(a)!.y ? t : mine
      if (low.f.lock === true) continue
      const high = low === t ? a : t.id
      const b = at.get(low.id)!
      const y = Math.ceil(at.get(high)!.y + at.get(high)!.h + 24)
      if (y <= b.y) continue
      b.y = low.f.y = y
      moved.add(low.id)
      line.push(low.id)
    }
  }
  return [...moved]
}
export const pairs = (things: Thing[]) => new Set(overlaps(things).map((p) => p.sort().join()))

// ---------- rows ----------

const GAP = 24
const MOST: Record<string, number> = { note: 620, todo: 480, link: 420, doc: 480, column: 620, hub: 420, file: 420, color: 240, audio: 420, video: 720, map: 720, sketch: 620 }
const SHARE: Record<string, number> = { table: 2.2, column: 1.1, video: 1.4, map: 1.4, color: 0.6 }
const own = (t: Thing) => t.kind === 'heading' || t.kind === 'board'

/** Rows for cards nobody gave a place: a heading starts a new part, and each kind sits with its own. */
export function rowsFor(cards: Thing[]): Thing[][] {
  const rows: Thing[][] = []
  const family = (t: Thing) => (['image', 'video', 'map', 'sketch'].includes(t.kind) ? 'picture' : ['note', 'todo', 'link', 'doc', 'file', 'hub', 'audio', 'color'].includes(t.kind) ? 'small' : t.kind)
  const most: Record<string, number> = { picture: 4, small: 4, column: 4, board: 7, table: 1, heading: 1 }
  const runs: Thing[][] = []
  for (const t of cards) {
    const run = runs[runs.length - 1]
    if (run && family(run[0]) === family(t)) run.push(t)
    else runs.push([t])
  }
  for (const run of runs) {
    // Five cards as 3 and 2, not 4 and a lonely 1
    const n = Math.ceil(run.length / most[family(run[0])])
    for (let i = 0, at = 0; i < n; i++) {
      const size = Math.ceil((run.length - at) / (n - i))
      rows.push(run.slice(at, at + size))
      at += size
    }
  }
  return rows
}

/**
 * Gives every card in the rows its place and width. Rows share one width, so their edges line up. A lot of
 * rows get a wider board, as far as they can fill it: a long thin board can't be read at a glance.
 */
export function arrange(rows: Thing[][], inside: (id: string) => Thing[], from: [number, number]) {
  let width = 1240
  for (const w of [1240, 1480, 1720, 1960]) {
    const ends: number[] = []
    const tall = place(rows.map((r) => r.map((t) => ({ ...t, f: { ...t.f } }))), inside, from, w, ends) - from[1]
    // Wider than its rows can fill only makes ragged ends
    if (w > 1240 && ends.filter((e) => e < w * 0.9).length * 2 > ends.length) break
    width = w
    if (tall < w * 0.8) break
  }
  place(rows, inside, from, width)
}
function place(rows: Thing[][], inside: (id: string) => Thing[], [x0, y0]: [number, number], width: number, ends: number[] = []): number {
  let y = y0
  rows.filter((r) => r.length).forEach((row) => {
    const room = width - GAP * (row.length - 1)
    const w = new Map<string, number>()
    const free = row.filter((t) => {
      if (Number(t.f.w)) w.set(t.id, Number(t.f.w))
      else if (own(t)) w.set(t.id, t.kind === 'heading' && row.length === 1 ? Math.min(width, widthOf(t)) : widthOf(t))
      return !w.has(t.id)
    })
    const left = room - [...w.values()].reduce((n, v) => n + v, 0)
    if (free.length && free.length === row.length && free.every((t) => t.kind === 'image')) {
      // A row of pictures: all equally high, whatever their shapes
      const h = Math.min(row.length === 1 ? 460 : 400, left / free.reduce((n, t) => n + ratio(t.f), 0))
      for (const t of free) w.set(t.id, Math.max(120, Math.round(h * ratio(t.f))))
    } else {
      let [rest, some] = [left, free]
      const limit = (t: Thing) => {
        if (t.kind === 'image') return Math.min(760, 480 * ratio(t.f))
        if (t.kind === 'table') return Math.max(widthOf(t) * 2, 320)
        // A few words on their own don't need a whole row
        if (t.kind === 'note' && s(t.f.text).length < 90) return 300
        return MOST[t.kind] ?? 420
      }
      // What a card at its limit doesn't use goes to the others
      for (let again = true; again && some.length; ) {
        const all = some.reduce((n, t) => n + (SHARE[t.kind] ?? 1), 0)
        const full = some.filter((t) => (rest * (SHARE[t.kind] ?? 1)) / all >= limit(t))
        again = full.length > 0
        for (const t of full) {
          w.set(t.id, limit(t))
          rest -= limit(t)
        }
        some = some.filter((t) => !full.includes(t))
      }
      const all = some.reduce((n, t) => n + (SHARE[t.kind] ?? 1), 0)
      for (const t of some) w.set(t.id, Math.max(t.kind === 'color' ? 120 : 220, (rest * (SHARE[t.kind] ?? 1)) / all))
    }
    // Everything at its limit and the row a little short: a bit more each, so it still ends on the line
    const used = [...w.values()].reduce((n, v) => n + v, 0)
    if (row.length > 1 && used < room && room / used < 1.35) for (const t of free) w.set(t.id, (w.get(t.id)! * (room - used + free.reduce((n, k) => n + w.get(k.id)!, 0))) / free.reduce((n, k) => n + w.get(k.id)!, 0))
    let x = x0
    const high = row.map((t) => {
      const wide = Math.round(w.get(t.id)!)
      // A heading and a board keep their own size, so they can still grow with their name
      if (!own(t) && !Number(t.f.w)) t.f.w = wide
      Object.assign(t.f, { x: Math.round(x), y: Math.round(y) })
      x += wide + GAP
      return heightOf(t, wide, inside(t.id))
    })
    if (row.length > 1) ends.push(x - GAP - x0)
    const tall = Math.max(...high)
    // Neighbours that are nearly as tall end on one line
    row.forEach((t, i) => {
      if (['note', 'todo', 'column', 'link'].includes(t.kind) && !t.f.h && high[i] < tall && high[i] > tall * 0.6 && tall < 900) t.f.h = Math.ceil(tall)
    })
    // A heading belongs to what comes after it
    y += tall + (row.every((t) => t.kind === 'heading') ? 12 : 32)
  })
  return y
}
