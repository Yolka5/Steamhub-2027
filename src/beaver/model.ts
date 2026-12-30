// What a board is made of, and how two people's changes come together. No browser in here, so
// scripts/beaver/model.test.mjs can run it.
//
// Everything on a board is a Thing: a kind and a set of fields. A change sets some fields and carries
// a stamp. For each field the newest stamp wins, so two people changing different fields of one card
// both keep their change, in whatever order the changes arrive. Deleting is a field too (gone).

export type Kind = 'note' | 'todo' | 'heading' | 'arrow' | 'ink' | 'board' | 'column' | 'link' | 'image' | 'file' | 'video' | 'audio' | 'map' | 'table' | 'sketch' | 'color' | 'doc' | 'comment' | 'hub'
export type Value = string | number | boolean | null
export type Fields = Record<string, Value>

export interface Thing {
  id: string
  kind: Kind
  f: Fields
  /** The stamp of each field. */
  s: Record<string, string>
}

export interface Op {
  id: string
  kind: Kind
  f: Fields
  at: string
}

let last = 0
/** Newer than every stamp made or seen here, also when this device's clock is behind. */
export function stamp(me: string, now = Date.now()) {
  last = Math.max(last + 1, now)
  return `${last.toString(36).padStart(9, '0')}.${me}`
}
export function seen(at: string) {
  const t = parseInt(at, 36)
  // A device whose clock is far ahead must not drag everyone's stamps into the future.
  if (t < Date.now() + 5 * 60_000) last = Math.max(last, t)
}

/** The thing after a change. The same object when the change was already known. */
export function merge(thing: Thing | undefined, op: Op): Thing {
  const now = thing ?? { id: op.id, kind: op.kind, f: {}, s: {} }
  const newer = Object.keys(op.f).filter((k) => !(now.s[k] >= op.at))
  if (!newer.length) return now
  const f = { ...now.f }
  const s = { ...now.s }
  for (const k of newer) {
    f[k] = op.f[k]
    s[k] = op.at
  }
  return { ...now, f, s }
}

/** A whole thing from someone else, as one change per stamp. */
export function opsOf(thing: Thing): Op[] {
  const by = new Map<string, Fields>()
  for (const k of Object.keys(thing.f)) {
    const at = thing.s[k]
    if (!by.has(at)) by.set(at, {})
    by.get(at)![k] = thing.f[k]
  }
  return [...by].map(([at, f]) => ({ id: thing.id, kind: thing.kind, f, at }))
}

/** One edit, both ways, for undo. */
export interface Edit {
  id: string
  kind: Kind
  before: Fields
  after: Fields
}

/**
 * What going from one side of an edit to the other sets now. A field someone else changed since is
 * left alone: undo takes back your change, never theirs.
 */
export function revert(thing: Thing | undefined, from: Fields, to: Fields): Fields {
  const f: Fields = {}
  for (const k of Object.keys(to)) if ((thing?.f[k] ?? null) === (from[k] ?? null)) f[k] = to[k]
  return f
}

/** A to-do's lines, in order. Each line is its own two fields, so two people can tick at once. */
export function lines(f: Fields) {
  return Object.keys(f)
    .filter((k) => k.startsWith('t:') && f[k] !== null)
    .map((k) => ({ id: k.slice(2), text: String(f[k]), done: f[`d:${k.slice(2)}`] === true, order: Number(f[`o:${k.slice(2)}`] ?? 0) }))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
}

/**
 * How long to wait between two cursor messages. Supabase counts one for sending and one for each
 * person who gets it, and the free plan allows 100 a second for all of Steamhub. So a board where
 * everyone moves at once stays near 60, however many are on it. Someone who isn't moving costs nothing
 * but hearing the others, so with the whole team here and three moving it's still a message every two seconds.
 */
export const BUDGET = 60
export const cursorEvery = (people: number, moving = people) => (people < 2 ? Infinity : Math.max(100, Math.ceil((1000 * people * moving) / BUDGET)))

export const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(b, (x) => (x % 36).toString(36)).join('')
}
