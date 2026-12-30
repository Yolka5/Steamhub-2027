// Moving things around: lining cards up, moving them into another board, copying and deleting boards.
import { supabase } from '../lib/supabase'
import { places, roleOf, shelf } from './boards'
import { catchUp, peek } from './cloud'
import { forget, load, unsent, write } from './keep'
import { merge, newId, stamp, type Fields, type Thing } from './model'
import type { Point, Store } from './store'

// ---------- lining up ----------

export type How = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spreadx' | 'spready'
export const FLAT = ['arrow', 'ink', 'comment']
/** Of these, the ones that stand on the board by themselves and may move. */
export const loose = (store: Store, ids: Iterable<string>) => [...ids].filter((id) => store.things.has(id) && !FLAT.includes(store.things.get(id)!.kind) && !store.colOf(id) && !store.locked(id) && !store.holder(id))

export function align(store: Store, ids: Iterable<string>, how: How) {
  const all = loose(store, ids).map((id) => {
    const [x, y] = store.pos(id)
    const [w, h] = store.size(id)
    return { id, x, y, w, h }
  })
  if (all.length < 2) return
  const [x0, y0] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))]
  const [x1, y1] = [Math.max(...all.map((b) => b.x + b.w)), Math.max(...all.map((b) => b.y + b.h))]
  const spread = (p: 'x' | 'y', s: 'w' | 'h', from: number, to: number) => {
    all.sort((a, b) => a[p] - b[p])
    // The same gap everywhere, and never on top of each other
    const gap = Math.max(16, (to - from - all.reduce((n, b) => n + b[s], 0)) / (all.length - 1))
    let at = from
    for (const b of all) {
      b[p] = at
      at += b[s] + gap
    }
  }
  if (how === 'spreadx') spread('x', 'w', x0, x1)
  else if (how === 'spready') spread('y', 'h', y0, y1)
  else
    for (const b of all) {
      if (how === 'left') b.x = x0
      if (how === 'center') b.x = (x0 + x1 - b.w) / 2
      if (how === 'right') b.x = x1 - b.w
      if (how === 'top') b.y = y0
      if (how === 'middle') b.y = (y0 + y1 - b.h) / 2
      if (how === 'bottom') b.y = y1 - b.h
    }
  store.change(all.map((b) => ({ id: b.id, kind: store.things.get(b.id)!.kind, f: { x: Math.round(b.x), y: Math.round(b.y) } })))
}

/** Where a moving box would line up with a card near it: how far off, and the lines to show. */
export function snap(others: { x: number; y: number; w: number; h: number }[], m: { x: number; y: number; w: number; h: number }, reach: number) {
  const best = { x: { by: 0, at: null as number | null, d: reach }, y: { by: 0, at: null as number | null, d: reach } }
  for (const o of others)
    for (const [p, s] of [['x', 'w'], ['y', 'h']] as const)
      // Edges with edges, middles with middles
      for (const [a, b] of [[0, 0], [1, 1], [0.5, 0.5], [0, 1], [1, 0]]) {
        const at = o[p] + o[s] * b
        const d = at - (m[p] + m[s] * a)
        if (Math.abs(d) < best[p].d) best[p] = { by: d, at, d: Math.abs(d) }
      }
  return { by: [best.x.by, best.y.by] as Point, x: best.x.at, y: best.y.at }
}

// ---------- between boards ----------

const FILES = ['path', 'poster', 'pic']
/** A file belongs to its board's folder, so a card that goes to another board takes a copy. */
export async function withFiles(f: Fields, to: string): Promise<Fields> {
  const g = { ...f }
  for (const k of FILES) {
    const from = f[k]
    if (typeof from !== 'string' || !from || from.startsWith(`${to}/`)) continue
    const path = `${to}/${newId()}.${from.split('.').pop()}`
    const { error } = await supabase.storage.from('boards').copy(from, path)
    if (error) throw new Error('A file couldn’t be copied. Check the connection and try again.')
    g[k] = path
  }
  return g
}
/** Puts things on a board that isn't open here. */
async function putThings(board: string, things: Pick<Thing, 'id' | 'kind' | 'f'>[]) {
  const at = stamp(shelf.me)
  const have = new Map((await load(board).catch(() => [])).map((t) => [t.id, t]))
  await write(board, things.map((t) => merge(have.get(t.id), { ...t, at })))
  unsent(board, true)
  await shelf.cloud?.flush()
  await catchUp((b) => !!places[b])
}
const thingsOn = async (board: string) => ((places[board] ? await peek(board) : null) ?? (await load(board))).filter((t) => t.f.gone !== true)

/** All the boards inside this one, and itself. */
export function under(id: string): string[] {
  const out = [id]
  for (const at of out) for (const t of shelf.things.values()) if (t.f.parent === at && !out.includes(t.id)) out.push(t.id)
  return out
}
const canPut = (id: string) => ['owner', 'editor'].includes(roleOf(id))
/** Boards these cards could go to. */
export function targets(store: Store, ids: Iterable<string>) {
  const no = new Set([store.board, ...[...ids].flatMap((id) => (store.things.get(id)?.kind === 'board' ? under(String(store.things.get(id)!.f.board)) : []))])
  return [...shelf.things.values()].filter((t) => t.f.gone !== true && t.f.out !== true && t.f.tpl !== true && !no.has(t.id) && canPut(t.id))
}

/** Moves cards to another board. Returns the way back. */
export async function moveInto(store: Store, ids: Iterable<string>, to: string) {
  const all = new Set([...ids].filter((id) => store.things.has(id) && !store.locked(id) && !FLAT.includes(store.things.get(id)!.kind)))
  for (const id of [...all]) for (const k of store.inside(id)) all.add(k)
  if (!all.size) return null
  if (!targets(store, all).some((t) => t.id === to)) throw new Error('These cards can’t go there')
  const own = [...all]
  for (const t of store.things.values()) if (t.kind === 'arrow' && t.f.gone !== true && all.has(String(t.f.a)) && all.has(String(t.f.b))) own.push(t.id)
  const there = (await thingsOn(to)).filter((t) => !FLAT.includes(t.kind) && !t.f.in)
  const top = there.length ? Math.max(...there.map((t) => Number(t.f.y ?? 0) + Number(t.f.h ?? 200))) + 40 : 0
  const left = there.length ? Math.min(...there.map((t) => Number(t.f.x ?? 0))) : 0
  const at = own.filter((id) => all.has(id) && !(store.colOf(id) && all.has(store.colOf(id)!))).map((id) => store.pos(id))
  const [dx, dy] = [left - Math.min(...at.map((p) => p[0])), top - Math.min(...at.map((p) => p[1]))]
  const names = new Map(own.map((id) => [id, newId()]))
  const things = await Promise.all(own.map(async (id) => {
    const { kind, f } = store.things.get(id)!
    const g = await withFiles(f, to)
    for (const k of ['a', 'b', 'in']) if (typeof g[k] === 'string') g[k] = names.get(String(g[k])) ?? null
    const [x, y] = store.pos(id)
    if (kind !== 'arrow') Object.assign(g, { x: Math.round(x + dx), y: Math.round(y + dy) })
    return { id: names.get(id)!, kind, f: g }
  }))
  // A conversation stays here, where its card was
  const talk = [...store.things.values()].filter((t) => t.kind === 'comment' && t.f.gone !== true && all.has(String(t.f.on)) && !t.f.emoji)
  const boards = own.filter((id) => store.things.get(id)!.kind === 'board').map((id) => String(store.things.get(id)!.f.board))
  const was = boards.map((b) => ({ id: b, parent: shelf.things.get(b)?.f.parent ?? null }))
  await putThings(to, things)
  const gone = store.remove(own, true)
  store.change(talk.map((t) => ({ id: t.id, kind: 'comment', f: { on: null, x: Math.round(store.pos(String(t.f.on))[0]), y: Math.round(store.pos(String(t.f.on))[1]) } })), true)
  if (boards.length) shelf.change(boards.map((b) => ({ id: b, kind: 'board', f: { parent: to, out: false } })), true)
  shelf.change([{ id: to, kind: 'board', f: { n: there.length + things.filter((t) => t.kind !== 'arrow').length } }], true)
  return {
    talk: talk.length > 0,
    back: async () => {
      store.change(gone.map((id) => ({ id, kind: store.things.get(id)!.kind, f: { gone: false } })), true)
      store.change(talk.map((t) => ({ id: t.id, kind: 'comment', f: { on: t.f.on } })), true)
      if (was.length) shelf.change(was.map((b) => ({ id: b.id, kind: 'board', f: { parent: b.parent, out: false } })), true)
      await putThings(to, things.map((t) => ({ id: t.id, kind: t.kind, f: { gone: true } })))
    },
  }
}

/** A copy of a board and the boards inside it. A copy's to-dos are its own, not the same Steamhub tasks. */
export async function copyBoard(id: string, info: Fields, fresh = false, depth = 0): Promise<string> {
  const from = shelf.things.get(id)!.f
  const to = newId()
  const { icon, color, title } = from
  shelf.change([{ id: to, kind: 'board', f: { title, icon, color, parent: null, made: Date.now(), out: false, gone: false, n: Number(from.n ?? 0), ...info } }], true)
  await shelf.cloud?.flush()
  const things: Pick<Thing, 'id' | 'kind' | 'f'>[] = []
  for (const t of await thingsOn(id)) {
    if (t.kind === 'comment') continue
    const f = await withFiles(t.f, to)
    if (t.kind === 'todo') for (const k of Object.keys(f)) if (k.startsWith('k:') || (fresh && k.startsWith('d:'))) f[k] = k.startsWith('k:') ? null : false
    if (t.kind === 'board') {
      const b = String(f.board)
      if (depth > 6 || !shelf.things.has(b) || shelf.things.get(b)!.f.gone === true) continue
      f.board = await copyBoard(b, { parent: to }, fresh, depth + 1)
    }
    things.push({ id: t.id, kind: t.kind, f })
  }
  await putThings(to, things)
  return to
}

/** Deletes a board for good: what's on it, its files, and every board inside it. There's no way back. */
export async function deleteBoard(id: string) {
  const all = under(id)
  // Files first: once the board is gone nobody may touch its folder
  for (const b of all) {
    if (!places[b]) continue
    for (;;) {
      const { data, error } = await supabase.storage.from('boards').list(b, { limit: 100 })
      if (error) throw new Error('It wasn’t deleted. Check the connection and try again.')
      if (!data?.length) break
      const { data: off, error: no } = await supabase.storage.from('boards').remove(data.map((x) => `${b}/${x.name}`))
      if (no || !off?.length) throw new Error('Its files couldn’t be deleted. Try again.')
    }
  }
  if (places[id]) {
    const { error } = await supabase.rpc('bb_delete', { b: id })
    // Before the database knows how (migration beaverboard_2), it's gone from every screen
    if (error && /PGRST202|42883/.test(error.code)) return shelf.change(all.map((b) => ({ id: b, kind: 'board', f: { gone: true } })), true)
    if (error) throw new Error(error.code === '42501' ? error.message : 'It wasn’t deleted. Check the connection and try again.')
  }
  for (const b of all) {
    delete places[b]
    shelf.lose(b)
    unsent(b, false)
    await forget(b)
  }
}
