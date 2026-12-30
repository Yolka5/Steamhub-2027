// The board on this device, in IndexedDB, one row per thing, apart for each person who signs in here.
// Every change is saved the moment it's made, then sent (cloud.ts). IndexedDB is a few milliseconds
// behind, so until it says it's done the change also sits in localStorage, which is instant: closing
// the tab right after a letter still keeps that letter.
import { newId, type Thing } from './model'

interface Row extends Thing {
  board: string
}
let who = ''
let db: Promise<IDBDatabase> | null = null
const openDb = (name: string) =>
  new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open(name, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('things', { keyPath: ['board', 'id'] }).createIndex('board', 'board')
    r.onsuccess = () => yes(r.result)
    r.onerror = () => no(r.error)
  })
const open = () =>
  (db ??= openDb(`beaverboard.${who}`).catch((e) => {
    db = null
    throw e
  }))

/** Whose boards these are. A shared computer keeps everyone's apart. */
export function keepFor(person: string) {
  if (person === who) return
  who = person
  db?.then((d) => d.close(), () => {})
  db = null
}

export async function load(board: string): Promise<Thing[]> {
  const d = await open()
  return new Promise((yes, no) => {
    const r = d.transaction('things').objectStore('things').index('board').getAll(board)
    r.onsuccess = () => yes(r.result.map(({ id, kind, f, s }: Thing) => ({ id, kind, f, s })))
    r.onerror = () => no(r.error)
  })
}

const waiting = (board: string) => `beaverboard.wait.${who}.${board}.`
let n = 0

/** Changes a closing tab didn't get to finish saving, from any window. */
export function leftovers(board: string): Thing[] {
  const found: Thing[] = []
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(waiting(board))) found.push(...JSON.parse(localStorage.getItem(k)!))
  } catch {
    /* private mode */
  }
  return found
}
export function clearLeftovers(board: string) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(waiting(board))) localStorage.removeItem(k)
  } catch {
    /* private mode */
  }
}

/** Resolves once it's on the disk. */
export async function save(board: string, things: Thing[]) {
  const key = `${waiting(board)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${n++}`
  try {
    localStorage.setItem(key, JSON.stringify(things))
  } catch {
    /* full or private: IndexedDB alone */
  }
  await write(board, things)
  try {
    localStorage.removeItem(key)
  } catch {
    /* nothing kept */
  }
}

const unsentKey = () => `beaverboard.unsent.${who}`
/** Boards with changes the database doesn't have yet, so they go up even if nobody opens them again. */
export function unsentBoards(): string[] {
  try {
    return JSON.parse(localStorage.getItem(unsentKey()) ?? '[]')
  } catch {
    return []
  }
}
export function unsent(board: string, yes: boolean) {
  const now = unsentBoards()
  if (now.includes(board) === yes) return
  try {
    localStorage.setItem(unsentKey(), JSON.stringify(yes ? [...now, board] : now.filter((b) => b !== board)))
  } catch {
    /* private mode */
  }
}

/** Puts these down, and with `only`, nothing else stays on that board. */
export async function write(board: string, things: Thing[], only = false) {
  const d = await open()
  return new Promise<void>((yes, no) => {
    const t = d.transaction('things', 'readwrite')
    const s = t.objectStore('things')
    const put = () => things.forEach((x) => s.put({ board, ...x }))
    if (only) {
      const r = s.index('board').getAllKeys(board)
      r.onsuccess = () => {
        r.result.forEach((k) => s.delete(k))
        put()
      }
    } else put()
    t.oncomplete = () => yes()
    t.onerror = t.onabort = () => no(t.error)
  })
}
/** A board I can't open any more leaves this device too. */
export function forget(board: string) {
  clearLeftovers(board)
  return write(board, [], true).catch(() => {})
}

/**
 * Boards from before they were shared (one database for everyone, one board called "start" in every
 * browser). They move to whoever signs in first, as private projects: nothing made alone opens to the
 * team by itself. The old database is left as it was.
 */
export function moveOld(at: string): Promise<void> {
  // One at a time, across windows too: twice at once would make every project twice
  const lock = navigator.locks
  return (moving ??= (lock ? lock.request('beaverboard.move', () => move(at)) : move(at)) as Promise<void>)
}
let moving: Promise<void> | null = null
async function move(at: string) {
  try {
    if (localStorage.getItem('beaverboard.moved')) return
    const old = await openDb('beaverboard')
    const rows = await new Promise<Row[]>((yes, no) => {
      const r = old.transaction('things').objectStore('things').getAll()
      r.onsuccess = () => yes(r.result)
      r.onerror = () => no(r.error)
    })
    old.close()
    const start = newId()
    const name = (id: unknown) => (id === 'start' ? start : id)
    const used = rows.some((r) => r.board === 'start' && r.f.gone !== true)
    const shelf = rows.filter((r) => r.board === '_boards' && (r.id !== 'start' || used))
    if (used && !shelf.some((r) => r.id === 'start')) {
      const f = { title: 'Start here', icon: 'flag', color: 'orange', parent: null, made: 0, out: false, gone: false }
      shelf.push({ board: '_boards', id: 'start', kind: 'board', f, s: Object.fromEntries(Object.keys(f).map((k) => [k, at])) })
    }
    const by = new Map<string, Thing[]>()
    const add = (board: string, t: Thing) => by.set(board, [...(by.get(board) ?? []), t])
    for (const { id, kind, f, s } of shelf) {
      const g = { ...f, parent: name(f.parent ?? null) as string | null }
      if (g.parent === null) Object.assign(g, { open: false })
      add('_boards', { id: String(name(id)), kind, f: g, s: g.parent === null ? { ...s, open: at, parent: s.parent ?? at } : s })
    }
    for (const { board, id, kind, f, s } of rows) if (board !== '_boards') add(String(name(board)), { id, kind, f: kind === 'board' ? { ...f, board: name(f.board) as string } : f, s })
    for (const [board, things] of by) {
      await write(board, things)
      if (board !== '_boards') unsent(board, true)
    }
    localStorage.setItem('beaverboard.moved', '1')
  } catch {
    /* No storage: nothing was kept here before either */
  }
}
