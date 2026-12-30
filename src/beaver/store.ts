// One open board: its things, where they're drawn right now, undo, and the people on it.
//
// React draws a card when its content changes. Moving is kept out of React: positions go straight to
// whoever asked with onMove (the card's own element, the arrows tied to it), so dragging costs the
// same with 3 cards and 300.
import { cursorEvery, merge, newId, opsOf, revert, seen, stamp, type Edit, type Fields, type Kind, type Op, type Thing } from './model'
import { Cloud, type Remote } from './cloud'
import { clearLeftovers, leftovers, load, save, write } from './keep'
import { tabs, type Msg, type Sent, type Wire } from './wire'

export type Point = [number, number]
export interface Mate {
  id: string
  name: string
  color: string
  /** Who it is, for their picture. */
  uid?: string
  x: number
  y: number
  every: number
  touch: boolean
  say: string
  hold: string[]
  /** When they last did anything. */
  at: number
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Cursor colours. Dark text reads on all of them. */
const COLORS = ['#86d3d6', '#b9a2ff', '#ff9dbb', '#c3dc6a', '#8fc0ff', '#ffc56b']

export class Store {
  readonly me = newId().slice(0, 6)
  readonly color = COLORS[parseInt(this.me, 36) % COLORS.length]
  things = new Map<string, Thing>()
  ids: string[] = []
  selected: ReadonlySet<string> = new Set()
  editing: string | null = null
  ready = false
  /** Saving on this device failed (private mode, full disk). */
  unsaved = false
  online = true
  mates = new Map<string, Mate>()
  sizes = new Map<string, Point>()
  /** Messages as Supabase would count them: one sent, one per person reached. */
  counted = 0

  /** Arrows being pulled: what's shown instead of what's saved. */
  pulled = new Map<string, Fields>()
  private live = new Map<string, Point>()
  private glide = new Set<string>()
  /** Each column's cards in order, where each one sits in it, and how tall that makes it. */
  private kids = new Map<string, string[]>()
  private slots = new Map<string, Point>()
  readonly tall = new Map<string, number>()
  /** On once the board has settled: from then on, cards come and go with a movement. */
  lively = false
  private subs = new Map<string, Set<() => void>>()
  private moves = new Map<string, Set<() => void>>()
  private past: Edit[][] = []
  private future: Edit[][] = []
  private wire: Wire | null = null
  private remote: (() => Remote) | null = null
  cloud: Cloud | null = null
  /** What I may do here. The database decides; this keeps the screen from offering what it would refuse. */
  role: () => string = () => 'owner'
  /** The database has answered at least once, or can't be reached. */
  read = false
  /** I can't open this any more. */
  denied = false
  private cut = false
  onRefused: ((why: string) => void) | null = null
  /** What's imported can say what the board is called. */
  onTitle: ((title: string) => void) | null = null
  private raf = 0
  private last = 0

  readonly board: string
  onBoardCard: ((id: string, gone: boolean) => void) | null = null
  /** Shown at my cursor. */
  name = 'Me'
  uid = ''
  constructor(board: string, remote: (() => Remote) | null = null) {
    this.board = board
    this.remote = remote
  }
  get canEdit() {
    const r = this.role()
    return r === 'owner' || r === 'editor'
  }
  get canComment() {
    return this.canEdit || this.role() === 'commenter'
  }

  /** Runs until the returned function is called. */
  start() {
    // The browser checks reach it here (scripts/beaver); not in the built site
    if (import.meta.env.DEV && this.board !== '_boards') Object.assign(window, { bb: this })
    let off = false
    const bye = () => this.post({ t: 'bye' })
    load(this.board)
      .catch(() => {
        this.unsaved = true
        return [] as Thing[]
      })
      .then((things) => {
        if (off) return
        for (const t of things) this.take(opsOf(t), false)
        const late = leftovers(this.board)
        if (late.length) {
          this.take(late.flatMap(opsOf), false)
          save(this.board, late.map((t) => this.things.get(t.id)!)).then(() => clearLeftovers(this.board), () => {})
        }
        this.ready = true
        this.tell('board')
        this.connect()
      })
    addEventListener('pagehide', bye)
    return () => {
      off = true
      removeEventListener('pagehide', bye)
      bye()
      this.wire?.close()
      this.wire = null
      this.cloud?.stop()
      this.cloud = null
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
  }

  private connect() {
    this.wire?.close()
    this.wire = tabs(this.board, (m) => this.hear(m))
    this.post({ t: 'hi', things: [...this.things.values()] })
    if (!this.remote || this.cloud) return
    this.cloud = new Cloud(this, this.remote())
    this.cloud.start()
  }
  /** From the database: a change, or everything. */
  arrive(ops: Op[]) {
    this.take(ops)
  }
  /** Only what the database has: something here was refused. */
  replace(things: Thing[]) {
    const was = [...this.things.keys()]
    this.things = new Map(things.map((t) => [t.id, t]))
    this.live.clear()
    this.glide.clear()
    this.past = []
    this.future = []
    write(this.board, things, true).catch(() => {})
    this.plan()
    this.select([...this.selected].filter((id) => this.ids.includes(id)))
    this.version++
    for (const id of new Set([...was, ...this.things.keys()])) if (this.things.has(id)) this.tell(id)
    this.tell('any')
    this.tell('board')
    for (const id of this.ids) this.moved(id)
  }
  /** Taken away from me, or from everyone. */
  lose(id: string) {
    if (!this.things.delete(id)) return
    write(this.board, [...this.things.values()], true).catch(() => {})
    this.plan()
    this.version++
    this.tell('any')
    this.tell('board')
  }
  status(s: { online?: boolean; denied?: boolean; refused?: string }) {
    if (s.refused) this.onRefused?.(s.refused)
    const online = this.cut ? false : (s.online ?? this.online)
    const denied = s.denied ?? this.denied
    const first = !this.read
    this.read = true
    if (!first && online === this.online && denied === this.denied) return
    this.online = online
    this.denied = denied
    this.tell('board')
  }

  /** For the browser checks: cut the line, and bring it back. */
  setOnline(on: boolean) {
    if (on === !this.cut) return
    if (!on) this.post({ t: 'bye' })
    this.cut = !on
    this.online = on
    if (on) this.connect()
    else {
      this.wire?.close()
      this.wire = null
      this.cloud?.stop()
      this.cloud = null
      for (const id of [...this.mates.keys()]) this.leave(id)
    }
    this.tell('board')
  }

  // ---------- listening ----------

  /** `board`, `people`, or a thing's id. */
  on(what: string, fn: () => void) {
    if (!this.subs.has(what)) this.subs.set(what, new Set())
    this.subs.get(what)!.add(fn)
    return () => void this.subs.get(what)?.delete(fn)
  }
  /** Goes up with every change; `any` hears it. */
  version = 0
  private tell(what: string) {
    this.subs.get(what)?.forEach((fn) => fn())
  }
  onMove(id: string, fn: () => void) {
    if (!this.moves.has(id)) this.moves.set(id, new Set())
    this.moves.get(id)!.add(fn)
    return () => void this.moves.get(id)?.delete(fn)
  }
  moved(id: string) {
    this.moves.get(id)?.forEach((fn) => fn())
    // A column takes its cards along
    for (const k of this.kids.get(id) ?? []) this.moved(k)
  }

  // ---------- where things are ----------

  pos(id: string): Point {
    const p = this.live.get(id)
    return p ?? this.home(id)
  }
  /** Where it's saved: its place on the board, or in its column wherever that is right now. */
  private home(id: string): Point {
    const col = this.colOf(id)
    if (col) {
      const [x, y] = this.pos(col)
      const [sx, sy] = this.slots.get(id) ?? [10, 56]
      return [x + sx, y + sy]
    }
    const f = this.things.get(id)?.f
    return [Number(f?.x ?? 0), Number(f?.y ?? 0)]
  }
  /** The column it's in. */
  colOf(id: string) {
    const c = this.things.get(id)?.f.in
    if (typeof c !== 'string') return null
    const col = this.things.get(c)
    return col?.kind === 'column' && col.f.gone !== true ? c : null
  }
  /** In a column that's folded. */
  hidden(id: string) {
    const c = this.colOf(id)
    return !!c && this.things.get(c)!.f.shut === true
  }
  locked(id: string) {
    return this.things.get(id)?.f.lock === true
  }
  /** How wide the cards in it are. */
  roomIn(col: string) {
    return Number(this.things.get(col)?.f.w ?? 280) - 20
  }
  inside(col: string): readonly string[] {
    return this.kids.get(col) ?? []
  }
  /** Order of drawing, and who sits where in which column. */
  private plan() {
    const z = (t: Thing) => Number(this.things.get(this.colOf(t.id) ?? '')?.f.z ?? t.f.z ?? 0)
    const all = [...this.things.values()].filter((t) => t.f.gone !== true)
    const key = new Map(all.map((t) => [t.id, [z(t), this.colOf(t.id) ? 1 : 0, Number(t.f.o ?? 0)]]))
    this.ids = all
      .sort((a, b) => {
        const [p, q] = [key.get(a.id)!, key.get(b.id)!]
        return p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || (a.id < b.id ? -1 : 1)
      })
      .map((t) => t.id)
    const kids = new Map<string, string[]>()
    for (const id of this.ids) {
      if (this.things.get(id)!.kind === 'column') kids.set(id, kids.get(id) ?? [])
      const c = this.colOf(id)
      if (c) kids.set(c, [...(kids.get(c) ?? []), id])
    }
    for (const c of kids.values()) c.sort((a, b) => Number(this.things.get(a)!.f.o ?? 0) - Number(this.things.get(b)!.f.o ?? 0) || (a < b ? -1 : 1))
    this.kids = kids
    for (const c of kids.keys()) this.stack(c)
  }
  /** Places a column's cards under each other. */
  private stack(col: string) {
    let y = 56
    const shift: [string, Point][] = []
    for (const id of this.inside(col)) {
      const was = this.slots.get(id)
      if (!was || was[1] !== y) {
        if (was && !this.live.has(id)) shift.push([id, this.pos(id)])
        this.slots.set(id, [10, y])
      }
      y += this.size(id)[1] + 8
    }
    const f = this.things.get(col)!.f
    const h = f.shut === true ? 56 : Math.max(y + 2, 128, Number(f.h ?? 0))
    const grew = this.tall.get(col) !== h
    this.tall.set(col, h)
    for (const [id, from] of shift) {
      this.live.set(id, from)
      this.glide.add(id)
    }
    if (shift.length) this.stir()
    if (grew) this.moved(col)
    else for (const id of this.inside(col)) this.moved(id)
  }
  sized(id: string, size: Point) {
    const was = this.sizes.get(id)
    this.sizes.set(id, size)
    const col = this.colOf(id)
    if (col && was?.[1] !== size[1]) this.stack(col)
    this.moved(id)
  }
  /** The top card here, or within `reach` of here. */
  cardAt([x, y]: Point, reach = 0) {
    for (const r of reach ? [0, reach] : [0])
      for (let i = this.ids.length - 1; i >= 0; i--) {
        const id = this.ids[i]
        const { kind } = this.things.get(id)!
        if (this.hidden(id)) continue
        if (kind === 'arrow' || kind === 'ink' || kind === 'comment') continue
        const [cx, cy] = this.pos(id)
        const [w, h] = this.size(id)
        if (x >= cx - r && y >= cy - r && x <= cx + w + r && y <= cy + h + r) return id
      }
    return null
  }
  size(id: string): Point {
    return this.sizes.get(id) ?? [240, 60]
  }
  /** Shown somewhere else for now: in someone's hand. */
  carry(id: string, to: Point) {
    this.live.set(id, to)
    this.glide.delete(id)
    this.moved(id)
  }
  /** Lets go: it glides to where it's saved. */
  drop(id: string) {
    if (!this.live.has(id) || !this.things.has(id)) return
    this.glide.add(id)
    this.stir()
  }
  /** Who has it in their hand, if it's someone else. */
  holder(id: string) {
    for (const m of this.mates.values()) if (m.hold.includes(id)) return m
    return null
  }

  private stir() {
    if (this.raf || !this.glide.size) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }
  private frame = (now: number) => {
    this.raf = 0
    const k = still() ? 1 : 1 - Math.exp((-Math.min(34, Math.max(0, now - this.last)) / 1000) * 16)
    this.last = now
    for (const id of this.glide) {
      const to = this.home(id)
      const p = this.pos(id)
      const at: Point = [p[0] + (to[0] - p[0]) * k, p[1] + (to[1] - p[1]) * k]
      if (Math.hypot(to[0] - at[0], to[1] - at[1]) < 0.3) {
        this.glide.delete(id)
        this.live.delete(id)
      } else this.live.set(id, at)
      this.moved(id)
    }
    if (this.glide.size) this.raf = requestAnimationFrame(this.frame)
  }

  // ---------- changing things ----------

  /** Applies changes, mine or theirs. */
  private take(ops: Op[], keep = true) {
    const hit = new Set<string>()
    const went = new Map<string, Point>()
    let list = false
    for (const op of ops) {
      seen(op.at)
      const was = this.things.get(op.id)
      const now = merge(was, op)
      if (now === was) continue
      const from = was && was.f.gone !== true ? this.pos(op.id) : null
      this.things.set(op.id, now)
      hit.add(op.id)
      if (!was || ['gone', 'z', 'in', 'o', 'shut', ...(now.kind === 'column' ? ['w', 'h'] : [])].some((k) => was.f[k] !== now.f[k])) list = true
      // It moved: glide there from where it's shown, unless it's in someone's hand
      if (from && ['x', 'y', 'in', 'o'].some((k) => k in op.f) && now.kind !== 'ink' && now.kind !== 'arrow' && !(this.live.has(op.id) && !this.glide.has(op.id))) went.set(op.id, from)
    }
    if (!hit.size) return
    if (keep)
      save(this.board, [...hit].map((id) => this.things.get(id)!)).then(
        () => {
          if (!this.unsaved) return
          this.unsaved = false
          this.tell('board')
        },
        () => {
          this.unsaved = true
          this.tell('board')
        },
      )
    if (list) this.plan()
    for (const [id, from] of went) {
      const to = this.home(id)
      if (from[0] === to[0] && from[1] === to[1]) continue
      this.live.set(id, from)
      this.glide.add(id)
    }
    if (list) {
      if ([...this.selected].some((id) => this.things.get(id)?.f.gone)) this.select([...this.selected].filter((id) => !this.things.get(id)?.f.gone))
      this.tell('board')
    }
    this.version++
    this.tell('any')
    for (const id of hit) {
      this.tell(id)
      this.moved(id)
    }
    this.stir()
  }

  /** My changes. One call is one step of undo, unless `quiet` (typing, remembered once at its end). */
  change(edits: { id: string; kind: Kind; f: Fields }[], quiet = false) {
    if (!this.canEdit) edits = this.canComment ? edits.filter((e) => e.kind === 'comment') : []
    if (!edits.length) return
    const at = stamp(this.me)
    const step: Edit[] = edits.map(({ id, kind, f }) => {
      const now = this.things.get(id)
      const before: Fields = {}
      for (const k of Object.keys(f)) before[k] = now?.f[k] ?? null
      return { id, kind, before, after: f }
    })
    const ops = edits.map((e) => ({ ...e, at }))
    this.take(ops)
    this.post({ t: 'ops', ops })
    this.cloud?.note(ops)
    // A board's card was taken off or put back, by hand or by undo
    for (const e of edits) if (e.kind === 'board' && 'gone' in e.f) this.onBoardCard?.(e.id, e.f.gone === true)
    if (!quiet) this.remember(step)
  }
  /** Something new. Undoing it is deleting it. */
  add(kind: Kind, f: Fields) {
    const id = newId()
    this.change([{ id, kind, f: { ...f, z: this.top(), gone: false } }], true)
    this.remember([{ id, kind, before: { gone: true }, after: { gone: false } }])
    return id
  }
  /** Many at once, as one step. */
  addAll(all: { kind: Kind; f: Fields; id?: string }[]) {
    const z = this.top()
    const made = all.map((a, i) => ({ id: a.id ?? newId(), kind: a.kind, f: { ...a.f, z: z + i, gone: false } as Fields }))
    this.change(made, true)
    this.remember(made.map(({ id, kind }) => ({ id, kind, before: { gone: true }, after: { gone: false } })))
    return made.map((m) => m.id)
  }
  remember(step: Edit[]) {
    const real = step.filter((e) => Object.keys(e.after).some((k) => (e.before[k] ?? null) !== (e.after[k] ?? null)))
    if (!real.length) return
    this.past.push(real)
    if (this.past.length > 200) this.past.shift()
    this.future = []
    this.tell('board')
  }
  private step(from: Edit[][], to: Edit[][], back: boolean) {
    const s = from.pop()
    if (!s) return
    const edits = s
      .map((e) => ({ id: e.id, kind: e.kind, f: revert(this.things.get(e.id), back ? e.after : e.before, back ? e.before : e.after) }))
      .filter((e) => Object.keys(e.f).length)
    if (edits.length) this.change(edits, true)
    to.push(s)
    this.tell('board')
  }
  undo() {
    this.step(this.past, this.future, true)
  }
  redo() {
    this.step(this.future, this.past, false)
  }
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  top() {
    let z = 0
    for (const t of this.things.values()) z = Math.max(z, Number(t.f.z ?? 0))
    return z + 1
  }
  /** Returns everything that went. */
  remove(ids: Iterable<string>, quiet = false) {
    const gone = [...ids].filter((id) => this.things.get(id)?.f.gone !== true && !this.holder(id) && !this.locked(id))
    const with_ = new Set(gone)
    // A column's cards and the arrows tied to a deleted card go with it, and come back with it
    for (const id of gone) for (const k of this.inside(id)) with_.add(k)
    for (const t of this.things.values())
      if (t.kind === 'arrow' && t.f.gone !== true && (with_.has(String(t.f.a)) || with_.has(String(t.f.b)))) with_.add(t.id)
    if (with_.size) this.change([...with_].map((id) => ({ id, kind: this.things.get(id)!.kind, f: { gone: true } })), quiet)
    return [...with_]
  }

  select(ids: Iterable<string>) {
    const was = this.selected
    this.selected = new Set(ids)
    for (const id of new Set([...was, ...this.selected])) if (was.has(id) !== this.selected.has(id)) this.tell(id)
    this.tell('selection')
  }
  edit(id: string | null) {
    const was = this.editing
    if (was === id) return
    this.editing = id
    if (was) this.tell(was)
    if (id) this.tell(id)
  }

  // ---------- people ----------

  private post(m: Msg) {
    if (!this.wire || !this.online) return
    this.wire.post({ ...m, from: this.me, name: this.name, color: this.color, uid: this.uid })
    this.counted += 1 + this.mates.size
    if (m.t === 'at') this.cloud?.cursor({ ...m, from: this.me, name: this.name, color: this.color, uid: this.uid })
  }
  private leave(id: string) {
    const m = this.mates.get(id)
    if (!m) return
    this.mates.delete(id)
    for (const h of m.hold) this.release(h)
    this.tell('people')
  }
  private release(id: string) {
    this.drop(id)
    this.tell(id)
  }
  /** Who's here, as the live channel sees it. */
  people(all: { id: string; name: string; color: string; uid?: string }[]) {
    const now = new Set(all.map((p) => p.id))
    for (const id of [...this.mates.keys()]) if (!now.has(id)) this.leave(id)
    let fresh = false
    for (const p of all) {
      if (this.mates.has(p.id)) continue
      this.mates.set(p.id, { ...p, x: NaN, y: NaN, every: 100, touch: false, say: '', hold: [], at: 0 })
      fresh = true
    }
    if (!fresh) return
    this.tell('people')
    // They can't know where I am until I say
    this.cursor(true)
  }
  hear(m: Sent) {
    if (m.t === 'bye') return this.leave(m.from)
    let mate = this.mates.get(m.from)
    if (!mate) {
      mate = { id: m.from, name: m.name, color: m.color, uid: m.uid, x: NaN, y: NaN, every: 100, touch: false, say: '', hold: [], at: 0 }
      this.mates.set(m.from, mate)
      this.tell('people')
    }
    if (m.t === 'hi' || m.t === 'have') {
      this.take(m.things.flatMap(opsOf))
      if (m.t === 'hi') this.post({ t: 'have', things: [...this.things.values()] })
    } else if (m.t === 'ops') this.take(m.ops)
    else if (m.t === 'at') {
      const was = mate.hold
      // Mine to hold: whoever took it first keeps it
      const hold = m.hold.filter((id) => !this.holding.has(id))
      Object.assign(mate, { x: m.x, y: m.y, touch: m.touch, say: m.say, every: m.every, hold, at: performance.now() })
      for (const id of was) if (!hold.includes(id)) this.release(id)
      for (const id of hold)
        if (!was.includes(id)) {
          this.glide.delete(id)
          this.live.set(id, this.pos(id))
          this.tell(id)
        }
      this.tell('cursors')
    }
  }

  /** What's in my hand. */
  holding: ReadonlySet<string> = new Set()
  private mine: { x: number; y: number; touch: boolean } | null = null
  private say = ''
  private timer = 0
  private again = false
  private sentAt = 0

  hold(ids: Iterable<string>) {
    this.holding = new Set(ids)
    this.cursor(true)
  }
  speak(text: string) {
    this.say = text
    this.cursor(true)
  }
  at(x: number, y: number, touch: boolean) {
    this.mine = { x, y, touch }
    this.cursor()
  }
  /**
   * Sends where I am, no more often than the board can afford. Nothing goes out while nobody else is
   * here or while the pointer is still.
   */
  private cursor(now = false) {
    if (!this.mine || !this.mates.size) return
    const t = performance.now()
    const every = cursorEvery(this.mates.size + 1, 1 + [...this.mates.values()].filter((m) => m.at && t - m.at < Math.max(4000, m.every * 2.5)).length)
    const wait = this.sentAt + every - performance.now()
    if (!now && (this.timer || wait > 0)) {
      this.again = true
      if (!this.timer)
        this.timer = window.setTimeout(() => {
          this.timer = 0
          if (this.again) this.cursor()
        }, wait)
      return
    }
    this.again = false
    this.sentAt = performance.now()
    this.post({ t: 'at', ...this.mine, x: Math.round(this.mine.x * 10) / 10, y: Math.round(this.mine.y * 10) / 10, hold: [...this.holding], say: this.say, every })
  }
}
