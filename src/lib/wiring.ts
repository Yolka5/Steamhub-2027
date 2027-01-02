import { useEffect, useState, useSyncExternalStore } from 'react'
import { inEnglish } from './i18n'
import { supabase } from './supabase'

// Electronics (ELECTRONICS.md): the wiring plan of each robot, shared by the team. The planner itself is the
// plain-JavaScript site in public/planner, shown in a frame; this file loads and saves what it works on.

/** One cable, as the planner describes it to the other pages. */
export interface Cable {
  key: string
  n: number
  from: string
  to: string
  what: string
  mat: string
  ends: string[]
  ties: number
  awg: number | null
  fuse: number | null
  mm: number
  drop: number | null
  flex: boolean
  id: string
  a: string
  b: string
  kind: CableKind
  pole: string | null
}
export type CableKind = 'main' | 'power' | 'can' | 'can4' | 'eth' | 'usb' | 'sig' | 'phase'
/** What the Cables and Fix pages read: words and numbers, never drawings. */
export interface Facts {
  rows: Cable[]
  wire: [string, number][]
  items: [string, number][]
  checks: { lv: 'bad' | 'warn'; text: string }[]
  parts: { id: string; t: string; name: string }[]
  cad: string | null
  total: number
  ties: number
  clips: number
  map: { c: [string, string, string, number, number, number, number][]; w: [string, CableKind, string | null, string, string, [number, number][]][] } | null
}
export interface Plan {
  S: unknown
  teach?: unknown
}
/** Where a robot's shape is: `path`.0, `path`.1 … in the private wiring bucket. */
interface Cad {
  path: string
  parts: number
  name: string
  bytes: number
}
export interface WiringRobot {
  id: string
  name: string
  created_by: string
  updated_by: string | null
  updated_at: string
  rev: number
}
interface FullRobot extends WiringRobot {
  plan: Plan | null
  facts: Facts | null
  facts_rev: number
  cad: Cad | null
}
export interface OldPlan {
  id: number
  rev: number
  who: string | null
  at: string
}

const LIST = 'id, name, created_by, updated_by, updated_at, rev'

// ---------- Files kept on this device ----------

const openKept = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const q = indexedDB.open('steamhub-wiring', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('cad')
    q.onsuccess = () => ok(q.result)
    q.onerror = () => no(q.error)
  })
async function kept<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await openKept()
    return await new Promise<T | undefined>((ok) => {
      const q = run(db.transaction('cad', mode).objectStore('cad'))
      q.onsuccess = () => ok(q.result)
      q.onerror = () => ok(undefined)
    }).finally(() => db.close())
  } catch {
    return undefined
  }
}
const KEEP_CADS = 3
async function keepCad(path: string, bytes: Uint8Array) {
  const keys = ((await kept('readonly', (s) => s.getAllKeys())) ?? []).map(String).filter((k) => k !== path)
  // The file name is when it was made, so the oldest go first
  const old = keys.sort((a, b) => a.split('/')[1].localeCompare(b.split('/')[1])).slice(0, Math.max(0, keys.length - KEEP_CADS + 1))
  for (const k of old) await kept('readwrite', (s) => s.delete(k))
  await kept('readwrite', (s) => s.put(bytes, path))
}

/** Under the bucket's 40 MB a file. */
const PART = 38_000_000
/** All the robots share 1 GB with the rest of Steamhub, so one shape can't take it all. */
const MAX_CAD = 110_000_000

export type SaveState = 'saved' | 'saving' | 'waiting'
export interface Clash {
  rev: number
  by: string | null
  at: string
}

/**
 * One robot's plan on this device. It lives outside the pages, so a save goes on after you leave the planner.
 * A plan that hasn't reached the database is also kept in the browser, and sent the next time the robot is opened.
 */
export class RobotPlan {
  row: FullRobot | null = null
  error: string | null = null
  state: SaveState = 'saved'
  clash: Clash | null = null
  /** Somebody else saved while nothing here was waiting. */
  newer: Clash | null = null
  cadTooBig = false
  /** Goes up when the frame has to open the plan again: another version was loaded. */
  turn = 0
  private next: { plan: Plan; facts: Facts | null } | null = null
  private cad: { bytes: Promise<Uint8Array> | null; name: string; up?: { ok: boolean; cad: Cad | null } } | null = null
  private running = false
  private retry = 0
  private listeners = new Set<() => void>()
  private snap = 0

  readonly id: string

  constructor(id: string) {
    this.id = id
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => void this.listeners.delete(cb)
  }
  version = () => this.snap
  private tell() {
    this.snap++
    this.listeners.forEach((l) => l())
  }

  private get draftKey() {
    return `steamhub.wiring.draft.${this.id}`
  }
  private writeDraft() {
    try {
      if (this.next && this.row) localStorage.setItem(this.draftKey, JSON.stringify({ base: this.row.rev, ...this.next }))
      else localStorage.removeItem(this.draftKey)
    } catch {
      /* private mode, or full */
    }
  }

  /** The plan as it is here, saved or not yet. */
  get plan(): Plan | null {
    return this.next?.plan ?? this.row?.plan ?? null
  }
  get facts(): Facts | null {
    return this.next?.facts ?? this.row?.facts ?? null
  }

  async load() {
    const { data, error } = await supabase.from('wiring_robots').select(`${LIST}, plan, facts, facts_rev, cad`).eq('id', this.id).eq('gone', false).maybeSingle()
    if (error || !data) {
      if (!this.row) this.error = error ? 'load' : 'gone'
      this.tell()
      return
    }
    const first = !this.row
    // Something is on its way from here: what it was made from must stay as it was
    if (!first && (this.next || this.running)) return
    this.row = data as unknown as FullRobot
    this.error = null
    this.newer = null
    if (first) {
      try {
        const d = JSON.parse(localStorage.getItem(this.draftKey) ?? 'null') as { base: number; plan: Plan; facts: Facts | null } | null
        if (d) {
          this.next = { plan: d.plan, facts: d.facts }
          this.row.rev = Math.min(d.base, this.row.rev)
          this.state = 'waiting'
          void this.push()
        }
      } catch {
        /* nothing kept */
      }
    }
    this.tell()
  }

  /** Has anybody else saved? Asked every minute and when the page comes back. */
  async look() {
    if (!this.row || this.next || this.running || this.clash) return
    const { data } = await supabase.from('wiring_robots').select('rev, updated_by, updated_at').eq('id', this.id).maybeSingle()
    if (!data || this.next || this.running || !this.row || data.rev <= this.row.rev) return
    this.newer = { rev: data.rev, by: data.updated_by, at: data.updated_at }
    this.tell()
  }

  save(plan: Plan, facts: Facts | null) {
    this.next = { plan, facts }
    this.state = 'saving'
    this.writeDraft()
    this.tell()
    void this.push()
  }

  /** The robot's shape changed. Goes up before the plan that was made on it. */
  setCad(bytes: Promise<Uint8Array> | null, name: string) {
    this.cad = { bytes, name }
  }

  private async uploadCad(): Promise<{ ok: boolean; cad: Cad | null }> {
    const job = this.cad!
    // Up already, and only the save after it failed
    if (job.up) return job.up
    this.cadTooBig = false
    if (!job.bytes) return { ok: true, cad: null }
    const bytes = await job.bytes
    if (bytes.length > MAX_CAD) {
      this.cadTooBig = true
      return { ok: true, cad: null }
    }
    const cad: Cad = { path: `${this.id}/${Date.now().toString(36)}`, parts: Math.ceil(bytes.length / PART), name: job.name.slice(0, 120), bytes: bytes.length }
    for (let i = 0; i < cad.parts; i++) {
      const { error } = await supabase.storage.from('wiring').upload(`${cad.path}.${i}`, new Blob([bytes.slice(i * PART, (i + 1) * PART)]), { contentType: 'application/octet-stream' })
      if (error) return { ok: false, cad: null }
    }
    await keepCad(cad.path, bytes)
    return (job.up = { ok: true, cad })
  }

  private async push() {
    clearTimeout(this.retry)
    if (this.running || this.clash) return
    this.running = true
    let sent: { cad: Cad | null } | null = null
    try {
      while (this.next && this.row && !this.clash) {
        const job = this.cad
        if (job && !sent) {
          const up = await this.uploadCad()
          if (!up.ok) return this.later()
          // Another file was opened meanwhile
          if (this.cad !== job) continue
          sent = { cad: up.cad }
        }
        const now: { plan: Plan; facts: Facts | null } = this.next
        const { data, error } = await supabase.rpc('wiring_save', {
          robot: this.id,
          base: this.row.rev,
          new_plan: now.plan,
          new_facts: now.facts,
          new_cad: sent?.cad ?? null,
          keep_cad: !sent,
        })
        if (error || !data) return this.later()
        const r = data as { ok: boolean; rev: number; at: string; by: string | null }
        if (!r.ok) {
          this.clash = { rev: r.rev, by: r.by, at: r.at }
          this.state = 'waiting'
          return
        }
        this.row = { ...this.row, rev: r.rev, updated_at: r.at, plan: now.plan, facts: now.facts ?? this.row.facts, facts_rev: now.facts ? r.rev : this.row.facts_rev, cad: sent ? sent.cad : this.row.cad }
        if (sent) {
          if (this.cad === job) this.cad = null
          sent = null
          void this.tidy()
        }
        if (this.next === now) {
          this.next = null
          this.state = 'saved'
        }
        this.writeDraft()
        this.tell()
      }
    } catch {
      this.later()
    } finally {
      this.running = false
      this.tell()
    }
  }

  private later() {
    this.state = 'waiting'
    clearTimeout(this.retry)
    this.retry = window.setTimeout(() => void this.push(), 15000)
  }

  /** Shapes no plan points at any more. The database refuses the rest, and a fresh one may still be on its way in. */
  private async tidy() {
    const { data } = await supabase.storage.from('wiring').list(this.id, { limit: 200 })
    const old = (data ?? []).filter((f) => parseInt(f.name, 36) < Date.now() - 3600_000 && f.name.split('.')[0] !== this.row?.cad?.path.split('/')[1])
    if (old.length) await supabase.storage.from('wiring').remove(old.map((f) => `${this.id}/${f.name}`))
  }

  async readCad(say: (v: number) => void): Promise<Uint8Array | null> {
    // Opened here and not up yet
    if (this.cad) return (await this.cad.bytes) ?? null
    const cad = this.row?.cad
    if (!cad) return null
    const here = await kept<Uint8Array>('readonly', (s) => s.get(cad.path))
    if (here?.length === cad.bytes) return here
    const all = new Uint8Array(cad.bytes)
    let at = 0
    for (let i = 0; i < cad.parts; i++) {
      const { data, error } = await supabase.storage.from('wiring').download(`${cad.path}.${i}`)
      if (error || !data) throw new Error('cad')
      all.set(new Uint8Array(await data.arrayBuffer()), at)
      at += data.size
      say((i + 1) / cad.parts)
    }
    void keepCad(cad.path, all)
    return all
  }
  get hasCad() {
    return !!(this.cad ? this.cad.bytes : this.row?.cad)
  }

  /** Throw away what's here and open what's in the database. */
  async takeTheirs() {
    this.next = null
    this.cad = null
    this.clash = null
    this.state = 'saved'
    this.writeDraft()
    await this.load()
    this.turn++
    this.tell()
  }
  /** Save over theirs. Theirs stays in the earlier versions. */
  keepMine() {
    if (!this.clash || !this.row) return
    this.row = { ...this.row, rev: this.clash.rev }
    this.clash = null
    this.state = 'saving'
    this.writeDraft()
    this.tell()
    void this.push()
  }

  async history(): Promise<OldPlan[] | null> {
    const { data, error } = await supabase.from('wiring_history').select('id, rev, who, at').eq('robot', this.id).order('id', { ascending: false })
    return error ? null : (data as OldPlan[])
  }
  /** Saved as a new version, so going back can be undone the same way. */
  async goBack(id: number): Promise<boolean> {
    if (!this.row || this.next || this.running) return false
    const { data } = await supabase.from('wiring_history').select('plan, facts, cad').eq('id', id).maybeSingle()
    if (!data) return false
    const cad = data.cad as Cad | null
    const r = await supabase.rpc('wiring_save', { robot: this.id, base: this.row.rev, new_plan: data.plan, new_facts: data.facts, new_cad: cad, keep_cad: !cad })
    if (r.error || !(r.data as { ok: boolean } | null)?.ok) return false
    await this.takeTheirs()
    return true
  }
}

const plans = new Map<string, RobotPlan>()
export function planOf(id: string) {
  let p = plans.get(id)
  if (!p) plans.set(id, (p = new RobotPlan(id)))
  return p
}

/** The robot's plan, loaded and kept up with what others save. */
export function usePlan(id: string | null): RobotPlan | null {
  const p = id ? planOf(id) : null
  useSyncExternalStore(p ? p.subscribe : nothing, p ? p.version : zero)
  useEffect(() => {
    if (!p) return
    if (!p.row) void p.load()
    else void p.look()
    const look = () => document.visibilityState === 'visible' && void p.look()
    const t = window.setInterval(look, 60_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', look)
    }
  }, [p])
  return p
}
const nothing = () => () => {}
const zero = () => 0

// ---------- The list of robots ----------

const LAST = 'steamhub.wiring.robot'
const lastRobot = () => {
  try {
    return localStorage.getItem(LAST)
  } catch {
    return null
  }
}

export function useWiringRobots() {
  const [robots, setRobots] = useState<WiringRobot[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState(lastRobot)
  const load = async () => {
    const { data, error } = await supabase.from('wiring_robots').select(LIST).eq('gone', false).order('created_at', { ascending: false })
    setFailed(!!error)
    if (data) setRobots(data as WiringRobot[])
  }
  useEffect(() => void load(), [])
  const pick = (id: string) => {
    try {
      localStorage.setItem(LAST, id)
    } catch {
      /* private mode */
    }
    setPicked(id)
  }
  const robot = robots?.find((r) => r.id === picked) ?? robots?.[0] ?? null
  return { robots, robot, failed, load, pick }
}

/** Makes a robot, renames it or takes it off the list. Gives back its id, or what went wrong. */
export async function changeRobot(id: string | null, change: { name?: string; off?: boolean }): Promise<{ id?: string; error?: string }> {
  const { data, error } = await supabase.rpc('wiring_robot', { robot: id, new_name: change.name ?? null, off: change.off ?? null })
  return error ? { error: error.message } : { id: data as string }
}

// ---------- Cables somebody made ----------

export interface Made {
  key: string
  who: string
  at: string
}
export function useMade(robot: string | null, who: string | null) {
  const [made, setMade] = useState<Map<string, Made>>(new Map())
  useEffect(() => {
    if (!robot) return
    let on = true
    const load = async () => {
      const { data } = await supabase.from('wiring_made').select('key, who, at').eq('robot', robot)
      if (on && data) setMade(new Map((data as Made[]).map((m) => [m.key, m])))
    }
    void load()
    const again = () => document.visibilityState === 'visible' && void load()
    const t = window.setInterval(again, 30_000)
    document.addEventListener('visibilitychange', again)
    return () => {
      on = false
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', again)
    }
  }, [robot])
  const set = async (key: string, on: boolean): Promise<boolean> => {
    if (!robot || !who) return false
    const was = made
    setMade((m) => {
      const n = new Map(m)
      if (on) n.set(key, { key, who, at: new Date().toISOString() })
      else n.delete(key)
      return n
    })
    const { error } = on ? await supabase.from('wiring_made').insert({ robot, key, who }) : await supabase.from('wiring_made').delete().eq('robot', robot).eq('key', key)
    // Somebody else ticked it a moment ago: it's made either way
    if (error && error.code !== '23505') {
      setMade(was)
      return false
    }
    return true
  }
  return [made, set] as const
}

// ---------- Lessons ----------

export interface Done {
  '2d': Record<string, number>
  '3d': Record<string, number>
}
const LESSONS = 'steamhub.wiring.lessons'
const hereDone = (): Done => {
  try {
    return { '2d': {}, '3d': {}, ...(JSON.parse(localStorage.getItem(LESSONS) ?? '{}') as Partial<Done>) }
  } catch {
    return { '2d': {}, '3d': {} }
  }
}
const more = (a: Record<string, number>, b: Record<string, number> = {}) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, Math.max(Number(a[k]) || 0, Number(b[k]) || 0)]))

export function useLessons(userId: string | null) {
  const [done, setDone] = useState(hereDone)
  const [ready, setReady] = useState(false)
  const keep = (d: Done) => {
    try {
      localStorage.setItem(LESSONS, JSON.stringify(d))
    } catch {
      /* private mode */
    }
    setDone(d)
  }
  useEffect(() => {
    if (!userId) return
    supabase
      .from('wiring_lessons')
      .select('done')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        const d = data?.done as Partial<Done> | undefined
        if (d) setDone((h) => ({ '2d': more(h['2d'], d['2d']), '3d': more(h['3d'], d['3d']) }))
        setReady(true)
      })
  }, [userId])
  const add = (k: '2d' | '3d', d: Record<string, number>) => {
    const all = { ...done, [k]: more(done[k], d) }
    if (JSON.stringify(all) === JSON.stringify(done)) return
    keep(all)
    if (userId) void supabase.from('wiring_lessons').upsert({ user_id: userId, done: all, updated_at: new Date().toISOString() }).then(() => {})
  }
  return { done, ready, add }
}

// ---------- Part shapes and pictures ----------

export interface Pack {
  shapes: ArrayBuffer
  pics: Record<string, string>
  photos: Record<string, string>
}
let pack: Promise<Pack> | null = null

/**
 * The shapes come from the team's own CAD and some photos are the makers', and this repo is public. So they sit in
 * one locked file, and the key is in the database where only members can read it.
 */
export function loadPack(): Promise<Pack> {
  pack ??= (async () => {
    const [file, key] = await Promise.all([fetch('/planner/parts.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('pack')))), supabase.from('wiring_pack').select('key').eq('id', 1).maybeSingle()])
    if (!key.data) throw new Error('key')
    const raw = Uint8Array.from(atob(key.data.key as string), (c) => c.charCodeAt(0))
    const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
    const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: file.slice(0, 12) }, k, file.slice(12))
    const head = new DataView(open).getUint32(0, true)
    const files = JSON.parse(new TextDecoder().decode(new Uint8Array(open, 4, head))) as [string, number][]
    const out: Pack = { shapes: new ArrayBuffer(0), pics: {}, photos: {} }
    let at = 4 + head
    for (const [name, size] of files) {
      const bytes = open.slice(at, (at += size))
      const [kind, id] = name.split('/')
      if (kind === 'shapes') out.shapes = bytes
      else out[kind === 'pic' ? 'pics' : 'photos'][id] = URL.createObjectURL(new Blob([bytes], { type: kind === 'pic' ? 'image/webp' : 'image/jpeg' }))
    }
    return out
  })()
  pack.catch(() => (pack = null))
  return pack
}
let pics: Record<string, string> = {}
/** Pictures of the parts by type, empty until they're here. */
export function usePics() {
  const [p, set] = useState(pics)
  useEffect(() => {
    loadPack().then(
      (x) => set((pics = x.pics)),
      () => {},
    )
  }, [])
  return p
}

// ---------- Lists to paste or print ----------

const cm = (mm: number) => (mm / 10).toFixed(mm < 1000 ? 1 : 0).replace(/\.0$/, '')
/** Tab separated, so it lands in Google Sheets or Excel as a table. */
export const cutListText = (rows: Cable[]) =>
  inEnglish(() => [['No.', 'From', 'To', 'Wire', 'Length (cm)', 'Fuse (A)', 'End 1', 'End 2', 'Zip ties'], ...rows.map((r) => [r.n, r.from, r.to, r.mat, cm(r.mm), r.fuse ?? '', r.ends[0] ?? '', r.ends[1] ?? '', r.ties])].map((l) => l.join('\t')).join('\n'))
/** One line a label, two labels a cable: what goes on each end. */
export const labelsText = (rows: Cable[]) => inEnglish(() => rows.flatMap((r) => [`${r.n} ${r.from}`, `${r.n} ${r.to}`]).join('\n'))
export const inCm = cm
