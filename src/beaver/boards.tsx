import { useCallback, useEffect, useSyncExternalStore, type CSSProperties } from 'react'
import { selectAll, supabase } from '../lib/supabase'
import { boardRemote, catchUp } from './cloud'
import { forget, keepFor, moveOld, unsent } from './keep'
import { newId, stamp, type Fields, type Thing } from './model'
import { Store } from './store'

// Every board there is: its name, icon, color and which board it's on. Kept as a board of its own,
// so names save, sync and merge the same way cards do.
//
// A board's fields: title, icon, color, parent (null at the top), n (how many cards), made (when),
// out (its card was taken off; it waits under Removed boards). A project also has open (false is private)
// and p:<person>, what each invited person can do.

export const COLORS: [string, string][] = [
  ['steel', 'Steel'], ['blue', 'Blue'], ['teal', 'Teal'], ['green', 'Green'], ['lime', 'Lime'],
  ['yellow', 'Yellow'], ['orange', 'Orange'], ['red', 'Red'], ['pink', 'Pink'], ['purple', 'Purple'],
]
const PLAIN = 'squares-four'

// ---------- mine and everyone's ----------

/** What the database knows about a board and I can't change: the project it's in, and who made it. */
interface Place {
  project: string
  owner: string
}
export let places: Record<string, Place> = {}
let mine = ''
const placesKey = () => `beaverboard.places.${mine}`

async function readShelf() {
  const { data, error } = await selectAll<{ id: string; project: string; owner: string; f: Fields; s: Record<string, string> }>(() => supabase.from('bb_boards').select('id, project, owner, f, s').order('id'))
  if (!data) return { data: null, error }
  const next = Object.fromEntries(data.map((r) => [r.id, { project: r.project, owner: r.owner }]))
  // It was there and isn't any more: someone took me off it
  for (const id of Object.keys(places))
    if (!next[id]) {
      shelf.lose(id)
      forget(id)
      unsent(id, false)
    }
  places = next
  try {
    localStorage.setItem(placesKey(), JSON.stringify(places))
  } catch {
    /* private mode */
  }
  return { data: data.map((r): Thing => ({ id: r.id, kind: 'board', f: r.f, s: r.s })), error: null }
}

export const shelf = new Store('_boards', () => ({
  topic: 'bb:shelf',
  event: 'shelf',
  here: false,
  read: readShelf,
  after: () => void catchUp((b) => !!places[b]),
  // A board's own board first, and what makes a board before what changes it
  order: (id) => trail(id).length,
  write: async (all) => {
    const ids = [...new Set(all.map((o) => o.id))]
    const ops = [...all].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id) || Number('parent' in b.f) - Number('parent' in a.f))
    const { data, error } = await supabase.rpc('bb_shelf', { ops })
    for (const r of (data ?? []) as (Place & { id: string })[]) places[r.id] = { project: r.project, owner: r.owner }
    return { error }
  },
}))

/** Opens the shelf for whoever is signed in. */
export function openShelf(person: string) {
  if (mine !== person) {
    mine = person
    keepFor(person)
    shelf.things.clear()
    shelf.ids = []
    shelf.ready = false
    try {
      places = JSON.parse(localStorage.getItem(placesKey()) ?? '{}')
    } catch {
      places = {}
    }
  }
  let stop = () => {}
  let off = false
  moveOld(stamp(shelf.me)).then(() => {
    if (!off) stop = shelf.start()
  })
  return () => {
    off = true
    stop()
  }
}
/** The project a board is in. One made a moment ago isn't in the database yet. */
export function projectOf(id: string): string {
  if (places[id]) return places[id].project
  const up = shelf.things.get(id)?.f.parent
  return typeof up === 'string' && up !== id ? projectOf(up) : id
}
export const inCloud = (id: string) => !!places[id]
export const ownerOf = (id: string) => places[projectOf(id)]?.owner ?? mine
/** The project's owner, or whoever made this board and every board in it. */
export function canDelete(id: string): boolean {
  if (roleOf(id) === 'owner') return true
  const all = [...shelf.things.values()]
  const made = (b: string): boolean => places[b]?.owner === mine && all.every((t) => t.f.parent !== b || made(t.id))
  return projectOf(id) !== id && roleOf(id) === 'editor' && made(id)
}
export function roleOf(id: string) {
  if (ownerOf(id) === mine) return 'owner'
  const f = shelf.things.get(projectOf(id))?.f
  return !f || f.open !== false ? 'editor' : String(f[`p:${mine}`] ?? 'viewer')
}
/** Whoever can open a board: everyone, or the owner and the chosen. */
export function canOpen(id: string, person: string) {
  const f = shelf.things.get(projectOf(id))?.f
  return !f || f.open !== false || person === ownerOf(id) || !!f[`p:${person}`]
}
export function openBoard(id: string) {
  const store = new Store(id, () => boardRemote(id, () => shelf.cloud?.flush() ?? Promise.resolve()))
  store.role = () => roleOf(id)
  return store
}

export const boardPath = (id: string) => `/beaverboard/${id}`

export function newBoard(parent: string | null) {
  const id = newId()
  const n = [...shelf.things.values()].length
  shelf.change([{ id, kind: 'board', f: { title: '', icon: PLAIN, color: COLORS[(n * 3) % COLORS.length][0], parent, made: Date.now(), n: 0, out: false, gone: false } }], true)
  return id
}

/** Redraws when any board changes. */
export function useShelf() {
  useSyncExternalStore(
    useCallback((fn) => shelf.on('any', fn), []),
    () => shelf.version,
  )
  return shelf
}
const NONE: Fields = {}
export function useBoardInfo(id: string) {
  const info = useSyncExternalStore(
    useCallback((fn) => shelf.on(id, fn), [id]),
    () => shelf.things.get(id)?.f ?? NONE,
  )
  const set = useCallback((f: Fields) => shelf.change([{ id, kind: 'board', f }], true), [id])
  return { info, set }
}
/** The boards above this one, top first. */
export function trail(id: string) {
  const up: { id: string; title: string }[] = []
  let at = shelf.things.get(id)?.f.parent
  while (typeof at === 'string' && !up.some((b) => b.id === at)) {
    const f = shelf.things.get(at)?.f
    if (!f) break
    up.unshift({ id: at, title: String(f.title || 'New board') })
    at = f.parent
  }
  return up
}

// ---------- icons ----------

export type Icons = Record<string, [path: string, words: string]>
let icons: Icons | null = null
const waiting = new Set<() => void>()
let asked = false
function ask() {
  if (asked) return
  asked = true
  import('./allIcons.json').then(
    (m) => {
      icons = m.default as unknown as Icons
      waiting.forEach((fn) => fn())
    },
    () => (asked = false),
  )
}
/** All of them, loaded the first time a board is shown. */
export function useIcons() {
  useEffect(ask, [])
  return useSyncExternalStore(
    useCallback((fn) => {
      waiting.add(fn)
      return () => void waiting.delete(fn)
    }, []),
    () => icons,
  )
}

export function Tile({ info }: { info: Fields }) {
  const all = useIcons()
  const d = all && (all[String(info.icon ?? PLAIN)] ?? all[PLAIN])[0]
  return (
    <span className="bb-tile" style={{ '--c': `var(--bt-${info.color ?? 'steel'})` } as CSSProperties} aria-hidden="true">
      {d && (
        <svg viewBox="0 0 256 256">
          <path d={d} />
        </svg>
      )}
    </span>
  )
}
