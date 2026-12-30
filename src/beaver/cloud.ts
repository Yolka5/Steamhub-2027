// A board and its copy in the database. Changes go out through bb_apply and bb_shelf, which decide who
// may; saved changes come back live from the database itself. Cursors go person to person on their own
// channel. Nothing here needs a queue on the device: after any gap the two copies are compared, field by
// field, and whatever is newer here goes up.
import { selectAll, supabase } from '../lib/supabase'
import { load, unsent, unsentBoards, write } from './keep'
import { merge, opsOf, type Fields, type Op, type Thing } from './model'
import type { Store } from './store'
import type { Sent } from './wire'

type Failure = { message: string; code?: string } | null
export interface Remote {
  topic: string
  event: string
  /** Also shows cursors and who's there. */
  here: boolean
  read(): Promise<{ data: Thing[] | null; error: Failure }>
  write(ops: Op[]): Promise<{ error: Failure }>
  /** After everything here is up. */
  after?: () => void
  /** What goes up first, when some things lean on others. */
  order?: (id: string) => number
  /** What has to be up first. */
  before?: () => Promise<unknown>
}

const thing = ({ id, kind, f, s }: Thing): Thing => ({ id, kind, f, s })
const readBoard = async (b: string) => {
  const r = await selectAll<Thing>(() => supabase.rpc('bb_read', { b }))
  return { data: r.data?.map(thing) ?? null, error: r.error as Failure }
}
export const boardRemote = (b: string, before: () => Promise<unknown>): Remote => ({
  topic: `bb:${b}`,
  event: 'ops',
  here: true,
  read: () => readBoard(b),
  write: async (ops) => ({ error: (await supabase.rpc('bb_apply', { b, ops })).error }),
  before,
})

/** The newest of a board for a small picture of it, without opening it. */
export async function peek(board: string): Promise<Thing[] | null> {
  const { data } = await readBoard(board)
  if (!data) return null
  const all = new Map((await load(board).catch(() => [])).map((t) => [t.id, t]))
  for (const t of data) for (const op of opsOf(t)) all.set(t.id, merge(all.get(t.id), op))
  await write(board, [...all.values()]).catch(() => {})
  return [...all.values()]
}

const open = new Set<string>()
/** Sends what closed boards still have waiting: written with no signal, or made before boards were shared. */
export async function catchUp(known: (board: string) => boolean) {
  for (const board of unsentBoards()) {
    // One the database hasn't heard of yet waits for its turn
    if (open.has(board) || !known(board)) continue
    const { data, error } = await readBoard(board)
    if (refusal(error)) unsent(board, false)
    if (!data) continue
    const there = new Map(data.map((t) => [t.id, t.s]))
    const ops = (await load(board).catch(() => [])).flatMap((t) => {
      const f = Object.fromEntries(Object.entries(t.f).filter(([k]) => t.s[k] !== undefined && t.s[k] > (there.get(t.id)?.[k] ?? '')))
      return Object.keys(f).length ? opsOf({ ...t, f }) : []
    })
    let ok = true
    for (let i = 0; ok && i < ops.length; i += AT_ONCE) {
      const { error } = await supabase.rpc('bb_apply', { b: board, ops: ops.slice(i, i + AT_ONCE) })
      ok = !error || refusal(error)
    }
    if (ok && !open.has(board)) unsent(board, false)
  }
}

/** The database said no, rather than the connection. */
const refusal = (e: Failure) => !!e?.code && /^(42501|22023|22008|23\d{3})$/.test(e.code)
const SEND_EVERY = 140
const AT_ONCE = 200

export class Cloud {
  private store: Store
  private remote: Remote
  /** Fields that are newer here. */
  private dirty = new Map<string, Set<string>>()
  private timer = 0
  private busy: Promise<void> | null = null
  private wait = 1000
  private read = false
  private off = false
  private channels: ReturnType<typeof supabase.channel>[] = []
  private here: ReturnType<typeof supabase.channel> | null = null
  private left = 0

  constructor(store: Store, remote: Remote) {
    this.store = store
    this.remote = remote
  }

  start() {
    if (this.remote.here) open.add(this.store.board)
    window.addEventListener('online', this.again)
    document.addEventListener('visibilitychange', this.seen)
    // Listening first, then reading: nothing can slip between. If listening is slow, reading doesn't wait.
    const late = window.setTimeout(() => this.pull(), 1200)
    supabase.realtime.setAuth().then(() => {
      if (this.off) return
      const { topic, event, here } = this.remote
      const ch = supabase.channel(topic, { config: { private: true } })
      ch.on('broadcast', { event }, ({ payload }) => {
        if (Array.isArray(payload?.ops)) this.store.arrive(payload.ops)
        else this.soon()
      }).subscribe((s) => {
        if (s !== 'SUBSCRIBED') return
        clearTimeout(late)
        this.pull()
      })
      this.channels.push(ch)
      if (!here) return
      const me = this.store.me
      const h = supabase.channel(`${topic}:here`, { config: { private: true, broadcast: { self: false }, presence: { key: me } } })
      h.on('broadcast', { event: 'at' }, ({ payload }) => payload?.from !== me && this.store.hear(payload as Sent))
        .on('presence', { event: 'sync' }, () => {
          const all = h.presenceState<{ name: string; color: string; uid?: string }>()
          this.store.people(Object.entries(all).flatMap(([id, [m]]) => (id === me || !m ? [] : [{ id, name: String(m.name), color: String(m.color), uid: m.uid }])))
        })
        .subscribe((s) => {
          if (s === 'SUBSCRIBED') h.track({ name: this.store.name, color: this.store.color, uid: this.store.uid })
        })
      this.here = h
      this.channels.push(h)
    }, () => {})
  }
  stop() {
    this.off = true
    window.removeEventListener('online', this.again)
    document.removeEventListener('visibilitychange', this.seen)
    // The last letters go up now, not in a moment
    if (this.timer) this.flush()
    open.delete(this.store.board)
    clearTimeout(this.timer)
    this.channels.forEach((c) => supabase.removeChannel(c))
  }
  cursor(m: Sent) {
    if (this.here?.state === 'joined') this.here.send({ type: 'broadcast', event: 'at', payload: m })
  }

  private again = () => {
    this.wait = 1000
    this.pull()
  }
  private seen = () => {
    if (document.hidden) this.left = Date.now()
    else if (Date.now() - this.left > 20_000) this.again()
  }
  private asked = 0
  private soon() {
    clearTimeout(this.asked)
    this.asked = window.setTimeout(() => this.pull(), 250)
  }

  /** Reads what's there. `over` puts it in place of what's here, after a refusal. */
  async pull(over = false) {
    if (this.remote.before) await this.remote.before()
    const { data, error } = await this.remote.read()
    if (this.off && !over) return
    if (error || !data) {
      if (refusal(error)) this.store.status({ denied: true })
      else {
        this.store.status({ online: false })
        if (!this.off) this.later()
      }
      return
    }
    this.read = true
    this.store.status({ online: true, denied: false })
    if (over) return this.store.replace(data)
    const there = new Map(data.map((t) => [t.id, t]))
    this.store.arrive(data.flatMap(opsOf))
    for (const t of this.store.things.values())
      for (const k of Object.keys(t.f)) if (t.s[k] !== undefined && t.s[k] > (there.get(t.id)?.s[k] ?? '')) this.mark(t.id, k)
    if (this.dirty.size) await this.flush()
    this.remote.after?.()
  }

  private mark(id: string, k: string) {
    if (!this.dirty.has(id)) this.dirty.set(id, new Set())
    this.dirty.get(id)!.add(k)
    if (this.remote.here) unsent(this.store.board, true)
  }
  /** My change, to be sent. */
  note(ops: Op[]) {
    for (const op of ops) for (const k of Object.keys(op.f)) this.mark(op.id, k)
    this.later(SEND_EVERY)
  }
  private later(ms = this.wait) {
    if (this.timer) return
    if (ms === this.wait) this.wait = Math.min(30_000, this.wait * 2)
    this.timer = window.setTimeout(() => {
      this.timer = 0
      if (this.read) this.flush()
      else this.pull()
    }, ms)
  }
  /** Sends everything that waits. Resolves when it's up, or when it can't be for now. */
  flush(): Promise<void> {
    return (this.busy ??= this.send().finally(() => (this.busy = null)))
  }
  private async send() {
    while (this.dirty.size) {
      const { order } = this.remote
      const all = [...this.dirty]
      if (order) all.sort((a, b) => order(a[0]) - order(b[0]))
      const part = all.slice(0, AT_ONCE)
      for (const [id] of part) this.dirty.delete(id)
      const ops = part.flatMap(([id, keys]) => {
        const t = this.store.things.get(id)
        if (!t) return []
        const f: Fields = {}
        for (const k of keys) if (k in t.f) f[k] = t.f[k]
        return opsOf({ ...t, f })
      })
      if (!ops.length) continue
      if (this.remote.before) await this.remote.before()
      const { error } = await this.remote.write(ops)
      if (!error) {
        this.wait = 1000
        this.store.status({ online: true })
        continue
      }
      if (refusal(error)) {
        this.dirty.clear()
        this.store.status({ refused: error.message })
        return this.pull(true)
      }
      // The connection. It stays here and goes up later.
      for (const [id, keys] of part) for (const k of keys) this.mark(id, k)
      this.store.status({ online: false })
      if (!this.off) this.later()
      return
    }
    if (this.remote.here) unsent(this.store.board, false)
  }
}
