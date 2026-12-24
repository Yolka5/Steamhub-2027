import { useSyncExternalStore } from 'react'

/*
 * Offline changes (SERVER.md step 1, 2026-12-09).
 *
 * Every save in Steamhub goes through supabase-js, and supabase-js sends it with the `fetch` this
 * file gives it. So changes wait here, one place for the whole app, instead of in every page:
 *
 * - A change with no connection (or while older changes are still waiting) is kept on the device
 *   in IndexedDB, in order, and the page gets an answer at once, made the way the database would
 *   answer: the row with the change in it. The page carries on as if it was saved.
 * - Reads made while changes wait get those changes laid over them, so a reload or another page
 *   still shows them.
 * - When the connection is back, the waiting changes go out one at a time, in order, with the
 *   person's current sign-in. A change the database turns down, or one that found nothing to
 *   change because someone else got there first, is kept in a list and shown, never dropped
 *   silently.
 * - Photo and video uploads wait the same way, file and all.
 *
 * Not waited for: sign-in, edge functions (Claude, pushes, syncs) and database functions (`rpc`,
 * like the next free ID): they need the server's own answer, so they fail as before.
 */

// ---------- Types ----------

type Row = Record<string, unknown>
type Method = 'POST' | 'PATCH' | 'DELETE' | 'PUT'

interface Item {
  seq?: number
  at: number
  /** Whose change it is: only sent with that person's sign-in. */
  user: string
  method: Method
  url: string
  headers: Record<string, string>
  /** Text or bytes: Safari can't keep a Blob on the device in a private window. (Blob: saved by an older version.) */
  body: string | ArrayBuffer | Blob | null
  /** What the person sees in the waiting list, like "Change to stock piece TB-014". */
  label: string
  kind: 'rest' | 'storage'
  table: string
  /** The rows the page was told about: for showing over reads, and to notice "nothing changed". */
  rows: Row[]
  /** A change's new values (PATCH), laid over reads until it's sent. */
  patch?: Row
  /** Insert ids made on the device for identity columns, replaced by the real ones once sent. */
  temp?: { col: string; values: (string | number)[] }
}

export interface Failed {
  id?: number
  at: number
  label: string
  why: string
}

interface Shape {
  defaults: Record<string, string>
  nullable: string[]
  identity: string[]
  key: string[]
}

// ---------- IndexedDB ----------

const DB = 'steamhub-offline'
let dbp: Promise<IDBDatabase> | null = null
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true })
      r.result.createObjectStore('failed', { keyPath: 'id', autoIncrement: true })
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  return dbp
}
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode)
    const req = fn(t.objectStore(store))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error ?? new Error('Storage on this device failed'))
    t.onabort = () => reject(t.error ?? new Error('Storage on this device failed'))
  })
}

// ---------- State the app watches ----------

let queue: Item[] = []
let failed: Failed[] = []
let sending = false
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()
let snap = { waiting: 0, failed: [] as Failed[], sending: false, items: [] as { label: string; at: number }[] }
function emit() {
  snap = { waiting: queue.length, failed, sending, items: queue.map((q) => ({ label: q.label, at: q.at })) }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
/** Waiting changes, ones that couldn't be sent, and whether they're going out right now. */
export const useOfflineQueue = () => useSyncExternalStore(subscribe, () => snap)

function load() {
  loaded ??= (async () => {
    try {
      queue = ((await tx('queue', 'readonly', (s) => s.getAll())) as Item[]).sort((a, b) => a.seq! - b.seq!)
      failed = (await tx('failed', 'readonly', (s) => s.getAll())) as Failed[]
    } catch {
      queue = []
      failed = []
    }
    emit()
  })()
  return loaded
}

export async function dismissFailed(id?: number) {
  await tx('failed', 'readwrite', (s) => (id == null ? s.clear() : s.delete(id))).catch(() => {})
  failed = id == null ? [] : failed.filter((f) => f.id !== id)
  emit()
}

// ---------- What the database looks like (defaults and keys), for rows made on the device ----------

const SHAPES_KEY = 'steamhub-table-shapes'
let shapes: Record<string, Shape> = (() => {
  try {
    return JSON.parse(localStorage.getItem(SHAPES_KEY) ?? '{}')
  } catch {
    return {}
  }
})()

/** A column default from the database as a value, or undefined when it can't be worked out here. */
function defaultValue(expr: string): unknown {
  const e = expr.trim()
  if (/^now\(\)|^CURRENT_TIMESTAMP|timezone\('utc'/i.test(e)) return new Date().toISOString()
  if (/^CURRENT_DATE/i.test(e)) return new Date().toISOString().slice(0, 10)
  if (/^gen_random_uuid\(\)|uuid_generate_v4\(\)/i.test(e)) return crypto.randomUUID()
  if (/^(true|false)$/i.test(e)) return e.toLowerCase() === 'true'
  if (/^-?\d+(\.\d+)?$/.test(e)) return Number(e)
  const lit = e.match(/^'((?:[^']|'')*)'(?:::([\w ]+(?:\[\])?))?$/)
  if (lit) {
    const v = lit[1].replace(/''/g, "'")
    const type = lit[2] ?? ''
    if (/json/.test(type)) {
      try {
        return JSON.parse(v)
      } catch {
        return undefined
      }
    }
    if (/\[\]$/.test(type) || /^\{.*\}$/.test(v)) {
      const inner = v.replace(/^\{|\}$/g, '')
      const parts = inner ? inner.split(',') : []
      return /numeric|int|real|double/.test(type) ? parts.map(Number) : parts
    }
    if (/numeric|int|real|double/.test(type)) return Number(v)
    return v
  }
  if (/^ARRAY\[\]/i.test(e)) return []
  return undefined
}

// ---------- Rows seen so far, by table: the base for showing a change made offline ----------

const seen = new Map<string, Map<string, Row>>()
function keyOf(table: string, r: Row) {
  const k = shapes[table]?.key?.length ? shapes[table].key : ['id']
  return k.every((c) => r[c] !== undefined) ? k.map((c) => String(r[c])).join('|') : null
}
function remember(table: string, rows: Row[]) {
  let m = seen.get(table)
  if (!m) seen.set(table, (m = new Map()))
  for (const r of rows) {
    const k = keyOf(table, r)
    if (k != null) m.set(k, { ...(m.get(k) ?? {}), ...r })
  }
}
/** A row as this device last read or changed it, by its key (like a piece's ID). */
export function seenRow(table: string, key: string): Row | undefined {
  return seen.get(table)?.get(key)
}
function forget(table: string, rows: Row[]) {
  const m = seen.get(table)
  if (m) for (const r of rows) m.delete(keyOf(table, r) ?? '')
}

// ---------- PostgREST filters in a URL, as far as the app uses them ----------

const NOT_FILTERS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])
type Test = (r: Row) => boolean | undefined // undefined: can't tell here

function filtersOf(url: URL): Test[] {
  const out: Test[] = []
  url.searchParams.forEach((raw, col) => {
    if (NOT_FILTERS.has(col)) return
    if (col === 'or' || col === 'and' || col.includes('->')) return void out.push(() => undefined)
    const m = raw.match(/^(not\.)?(\w+)\.(.*)$/s)
    if (!m) return void out.push(() => undefined)
    const [, not, op, val] = m
    const s = (v: unknown) => (v == null ? null : typeof v === 'object' ? JSON.stringify(v) : String(v))
    let t: Test
    switch (op) {
      case 'eq':
        t = (r) => s(r[col]) === val
        break
      case 'neq':
        t = (r) => s(r[col]) !== val
        break
      case 'is':
        t = (r) => (val === 'null' ? r[col] == null : s(r[col]) === val)
        break
      case 'in': {
        const list = val
          .replace(/^\(|\)$/g, '')
          .split(',')
          .map((x) => x.trim().replace(/^"|"$/g, ''))
        t = (r) => list.includes(s(r[col]) ?? '')
        break
      }
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte': {
        const n = Number(val)
        t = (r) => {
          const v = r[col]
          if (v == null) return false
          const a = typeof v === 'number' || !Number.isNaN(Number(v)) ? Number(v) : String(v)
          const b = typeof a === 'number' ? n : val
          return op === 'gt' ? a > b : op === 'gte' ? a >= b : op === 'lt' ? a < b : a <= b
        }
        break
      }
      case 'like':
      case 'ilike': {
        const re = new RegExp('^' + val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*').replace(/_/g, '.') + '$', op === 'ilike' ? 'i' : '')
        t = (r) => r[col] != null && re.test(String(r[col]))
        break
      }
      default:
        t = () => undefined
    }
    out.push(not ? (r) => { const x = t(r); return x === undefined ? undefined : !x } : t)
  })
  return out
}
/** true, false, or undefined when a filter is one this file can't check. */
function matches(tests: Test[], r: Row): boolean | undefined {
  let unsure = false
  for (const t of tests) {
    const x = t(r)
    if (x === false) return false
    if (x === undefined) unsure = true
  }
  return unsure ? undefined : true
}

// ---------- Reading the request ----------

const REST = '/rest/v1/'
const STORAGE = '/storage/v1/object/'
function tableOf(url: URL) {
  return decodeURIComponent(url.pathname.slice(REST.length).split('/')[0])
}
function isRestWrite(url: URL, method: string) {
  return url.pathname.startsWith(REST) && !url.pathname.startsWith(REST + 'rpc/') && method !== 'GET' && method !== 'HEAD'
}
function isUpload(url: URL, method: string) {
  // Uploads only: not signed links, not lists, not moves or deletes.
  return (method === 'POST' || method === 'PUT') && url.pathname.startsWith(STORAGE) && !/^\/storage\/v1\/object\/(sign|upload|list|move|copy|info|public|authenticated)\//.test(url.pathname)
}
function userOf(headers: Headers) {
  const tok = headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  try {
    return (JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub as string) ?? ''
  } catch {
    return ''
  }
}
const plainHeaders = (h: Headers) => {
  const o: Record<string, string> = {}
  h.forEach((v, k) => {
    if (k !== 'authorization') o[k] = v
  })
  return o
}

// ---------- Words for the waiting list ----------

const NOUNS: Record<string, string> = {
  pieces: 'stock piece',
  piece_events: 'stock history',
  parts: 'part',
  part_events: 'part history',
  prototypes: 'prototype',
  prototype_tests: 'test',
  prototype_blocks: 'prototype block',
  param_defs: 'parameter',
  tasks: 'task',
  events: 'calendar event',
  plates: 'plate',
  end_mills: 'end mill',
}
function labelOf(method: Method, table: string, rows: Row[], kind: Item['kind']) {
  if (kind === 'storage') return `Upload ${table.split('/').pop()}`
  const noun = NOUNS[table] ?? table.replace(/_/g, ' ').replace(/s$/, '')
  const r = rows[0] ?? {}
  const name = (r.name ?? r.title ?? (typeof r.id === 'string' && r.id.length < 12 ? r.id : '')) as string
  const verb = method === 'DELETE' ? 'Delete' : method === 'PATCH' ? 'Change to' : 'New'
  return `${verb} ${noun}${name ? ` ${String(name).slice(0, 40)}` : ''}${rows.length > 1 ? ` and ${rows.length - 1} more` : ''}`
}

// ---------- Answers made on the device ----------

function answer(req: Request, rows: Row[], status: number) {
  const prefer = req.headers.get('prefer') ?? ''
  const single = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object')
  const headers = { 'content-type': 'application/json', 'x-steamhub-offline': '1' }
  if (!/return=representation/.test(prefer)) return new Response(null, { status: status === 201 ? 201 : 204, headers })
  if (single) {
    if (rows.length !== 1)
      return new Response(
        JSON.stringify({ code: 'PGRST116', details: `Results contain ${rows.length} rows, application/vnd.pgrst.object+json requires 1 row`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' }),
        { status: 406, headers },
      )
    return new Response(JSON.stringify(rows[0]), { status, headers })
  }
  return new Response(JSON.stringify(rows), { status, headers })
}

let tempId = -1
async function keep(req: Request): Promise<Response> {
  await load()
  const url = new URL(req.url)
  const method = req.method as Method
  const user = userOf(req.headers)
  const headers = plainHeaders(req.headers)

  if (isUpload(url, method)) {
    const body = await req.arrayBuffer()
    const path = decodeURIComponent(url.pathname.slice(STORAGE.length))
    await add({ at: Date.now(), user, method, url: req.url, headers, body, label: labelOf(method, path, [], 'storage'), kind: 'storage', table: path, rows: [] })
    return new Response(JSON.stringify({ Id: crypto.randomUUID(), Key: path }), { status: 200, headers: { 'content-type': 'application/json', 'x-steamhub-offline': '1' } })
  }

  const table = tableOf(url)
  const shape = shapes[table]
  const text = method === 'DELETE' ? '' : await req.text()
  const tests = filtersOf(url)
  let rows: Row[] = []
  let status = 200
  let body: string | null = text || null
  let temp: Item['temp']
  let patch: Row | undefined

  if (method === 'POST') {
    // Insert, or upsert (merge-duplicates): the rows as the database would store them.
    status = 201
    const parsed = text ? JSON.parse(text) : []
    const list: Row[] = Array.isArray(parsed) ? parsed : [parsed]
    const merge = /resolution=merge-duplicates/.test(req.headers.get('prefer') ?? '')
    for (const r of list) {
      // A key the database would make: a uuid is made here and sent, so the row keeps it.
      for (const [col, expr] of Object.entries(shape?.defaults ?? {})) {
        if (r[col] !== undefined || shape?.identity.includes(col)) continue
        if (/gen_random_uuid|uuid_generate/i.test(expr)) r[col] = crypto.randomUUID()
      }
    }
    body = JSON.stringify(Array.isArray(parsed) ? list : list[0])
    const identity = shape?.identity.find((c) => list.some((r) => r[c] === undefined))
    if (identity) temp = { col: identity, values: [] }
    for (const r of list) {
      const full: Row = {}
      for (const c of shape?.nullable ?? []) full[c] = null
      for (const [col, expr] of Object.entries(shape?.defaults ?? {})) {
        const v = defaultValue(expr)
        if (v !== undefined) full[col] = v
      }
      if (identity && r[identity] === undefined) {
        full[identity] = tempId
        temp!.values.push(tempId--)
      }
      const before = merge ? seen.get(table)?.get(keyOf(table, r) ?? '') : undefined
      rows.push({ ...full, ...(before ?? {}), ...r })
    }
    remember(table, rows)
  } else if (method === 'PATCH') {
    patch = text ? (JSON.parse(text) as Row) : {}
    if (shape?.defaults.updated_at && patch.updated_at === undefined) patch.updated_at = new Date().toISOString()
    const pool = [...(seen.get(table)?.values() ?? [])]
    rows = pool.filter((r) => matches(tests, r) === true).map((r) => ({ ...r, ...patch }))
    const p = patch
    // A row this device never read: still show the change, with the key the filter names.
    if (!rows.length) {
      const id = url.searchParams.get('id')?.match(/^eq\.(.*)$/)?.[1]
      if (id != null) rows = [{ id, ...p }]
    }
    remember(table, rows)
  } else if (method === 'DELETE') {
    rows = [...(seen.get(table)?.values() ?? [])].filter((r) => matches(tests, r) === true)
    forget(table, rows)
  } else {
    // PUT on the database isn't used by the app: let it fail as before.
    return fetchNow(req)
  }

  await add({ at: Date.now(), user, method, url: req.url, headers, body, label: labelOf(method, table, rows, 'rest'), kind: 'rest', table, rows, temp, patch })
  return answer(req, rows, status)
}

let memorySeq = -1
async function add(item: Item) {
  try {
    item.seq = (await tx('queue', 'readwrite', (s) => s.add(item))) as number
  } catch {
    // This browser won't keep it on the device: it waits for as long as Steamhub stays open.
    item.seq = memorySeq--
  }
  queue.push(item)
  emit()
  soon()
}

// ---------- Laying waiting changes over reads ----------

async function overlay(req: Request, res: Response): Promise<Response> {
  const url = new URL(req.url)
  const table = tableOf(url)
  const mine = queue.filter((q) => q.kind === 'rest' && q.table === table)
  if (!mine.length) return res
  const wantsOne = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object')
  let data: unknown
  if (res.ok) {
    try {
      data = await res.clone().json()
    } catch {
      return res
    }
  } else if (res.status === 406 && wantsOne) {
    // One row asked for and the database has none yet: it may be one made offline.
    data = []
  } else return res
  const single = wantsOne || !Array.isArray(data)
  if (single && Array.isArray(data)) data = data[0] ?? null
  const cols = (url.searchParams.get('select') ?? '*').split(',').map((c) => c.trim())
  const shown = (r: Row) => (cols.includes('*') ? r : Object.fromEntries(cols.filter((c) => /^\w+$/.test(c)).map((c) => [c, r[c] ?? null])))
  let list = (single ? (data == null ? [] : [data]) : data) as Row[]
  const tests = filtersOf(url)
  // Inserts are only added to plain reads: a row made here has no joined tables to show.
  const plain = !(url.searchParams.get('select') ?? '*').includes('(') && !url.searchParams.has('offset') && !(url.searchParams.get('limit') && !single)
  for (const q of mine) {
    const qt = filtersOf(new URL(q.url))
    if (q.method === 'PATCH') {
      const keys = new Set(q.rows.map((r) => keyOf(table, r)))
      list = list.map((r) => {
        const k = keyOf(table, r)
        return (k != null && keys.has(k)) || matches(qt, r) === true ? { ...r, ...pick(q.patch ?? {}, r) } : r
      })
    } else if (q.method === 'DELETE') {
      const gone = new Set(q.rows.map((r) => keyOf(table, r)))
      list = list.filter((r) => !gone.has(keyOf(table, r)) && matches(qt, r) !== true)
    } else if (q.method === 'POST') {
      for (const r of q.rows) {
        const k = keyOf(table, r)
        const i = list.findIndex((x) => keyOf(table, x) === k)
        if (i >= 0) list[i] = { ...list[i], ...pick(r, list[i]) }
        else if (plain && (!single || !list.length) && matches(tests, r) === true) list.push(shown(r))
      }
    }
  }
  const headers = new Headers(res.headers)
  headers.delete('content-length')
  if (single && !list.length) return res
  return new Response(JSON.stringify(single ? list[0] : list), { status: single ? 200 : res.status, headers })
}
/** The columns the read asked for, from a changed row: no extra columns a page didn't select. */
function pick(changed: Row, shape: Row) {
  const out: Row = {}
  for (const k of Object.keys(shape)) if (k in changed) out[k] = changed[k]
  return out
}

// ---------- Sending ----------

const rawFetch: typeof fetch = (...a) => fetch(...a)
let getToken: () => Promise<{ token: string; user: string } | null> = async () => null
let apikey = ''

const WRITE_TIMEOUT = 15_000
function isNetworkError(e: unknown) {
  return e instanceof TypeError || (e instanceof DOMException && (e.name === 'AbortError' || e.name === 'TimeoutError'))
}
async function fetchNow(req: Request, timeout = 0) {
  if (!timeout) return rawFetch(req)
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeout)
  try {
    return await rawFetch(new Request(req, { signal: ctl.signal }))
  } finally {
    clearTimeout(t)
  }
}

let timer = 0
function soon(ms = 300) {
  clearTimeout(timer)
  timer = window.setTimeout(() => void send(), ms)
}

/** Sends what's waiting, oldest first. Stops at the first network failure and tries again later. */
export async function send() {
  await load()
  if (sending || !queue.length) return
  const who = await getToken().catch(() => null)
  if (!who) return
  sending = true
  emit()
  let sent = 0
  const ids = new Map<string, string>() // temp id -> real id, for later changes that point at it
  try {
    for (const item of [...queue]) {
      if (item.user && item.user !== who.user) continue
      let url = item.url
      let body = item.body
      if (ids.size) {
        let text = typeof body === 'string' ? body : body instanceof Blob ? await body.text() : null
        for (const [t, real] of ids) {
          url = url.replace(new RegExp(`=eq\\.${t}(?=&|$)`), `=eq.${real}`)
          if (text) text = text.replace(new RegExp(`(:\\s*)${t}(?=[,}\\]])`, 'g'), `$1${JSON.stringify(real)}`)
        }
        if (text != null) body = text
      }
      const headers = new Headers(item.headers)
      headers.set('authorization', `Bearer ${who.token}`)
      if (apikey) headers.set('apikey', apikey)
      if (item.kind === 'rest') {
        // Always ask for the rows back, to notice a change that found nothing to change.
        const prefer = (headers.get('prefer') ?? '').split(',').map((s) => s.trim()).filter((s) => s && !s.startsWith('return='))
        headers.set('prefer', [...prefer, 'return=representation'].join(','))
        headers.set('accept', 'application/json')
      }
      let res: Response
      try {
        res = await rawFetch(url, { method: item.method, headers, body })
      } catch (e) {
        if (isNetworkError(e)) break // still offline: try again later
        throw e
      }
      let why: string | null = null
      if (res.ok) {
        if (item.kind === 'rest') {
          const back = (await res.json().catch(() => [])) as Row[]
          if (item.temp && Array.isArray(back)) item.temp.values.forEach((t, i) => back[i]?.[item.temp!.col] != null && ids.set(String(t), String(back[i][item.temp!.col])))
          if ((item.method === 'PATCH' || item.method === 'DELETE') && item.rows.length && Array.isArray(back) && back.length === 0)
            why = 'Nothing was changed: someone changed or took it first while you were offline.'
        }
      } else {
        const err = (await res.json().catch(() => ({}))) as { message?: string; code?: string; error?: string; statusCode?: string }
        // Sent before, but the answer never came back (the connection dropped): it's already there.
        const already = res.status === 409 || err.code === '23505' || /already exists|Duplicate/i.test(`${err.message} ${err.error}`)
        if (res.status === 401 && !already) break // sign-in expired: wait for a fresh one
        if (!already) why = err.message ?? err.error ?? `Error ${res.status}`
      }
      if (why) {
        const f: Failed = { at: Date.now(), label: item.label, why }
        f.id = await tx('failed', 'readwrite', (s) => s.add(f)).then(Number, () => -Date.now())
        failed = [...failed, f]
      }
      await tx('queue', 'readwrite', (s) => s.delete(item.seq!)).catch(() => {})
      queue = queue.filter((q) => q.seq !== item.seq)
      sent++
      emit()
    }
  } finally {
    sending = false
    emit()
    // Lists load again with what the database now holds (useReloadOnReturn listens for this).
    if (sent) window.dispatchEvent(new Event('steamhub:fresh'))
    if (queue.length) soon(20_000)
  }
}

// ---------- The fetch supabase-js uses ----------

/**
 * Set up once, from supabase.ts. `token` gives the current sign-in for sending later; `key` is the
 * publishable key every request carries.
 */
export function offlineFetch(key: string, token: () => Promise<{ token: string; user: string } | null>): typeof fetch {
  apikey = key
  getToken = token
  void load().then(() => queue.length && soon(2000))
  window.addEventListener('online', () => soon(500))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && queue.length && soon(500))
  // What the database looks like, for rows made offline. Fetched once a day when online.
  const at = Number(localStorage.getItem(SHAPES_KEY + '-at') ?? 0)
  const shapesDue = Date.now() - at > 24 * 3600 * 1000 || !Object.keys(shapes).length

  return async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    const method = req.method

    if (method === 'GET' && url.pathname.startsWith(REST) && !url.pathname.startsWith(REST + 'rpc/')) {
      const res = await rawFetch(req)
      if (res.ok) {
        const table = tableOf(url)
        res
          .clone()
          .json()
          .then((d) => remember(table, (Array.isArray(d) ? d : [d]).filter((r) => r && typeof r === 'object')))
          .catch(() => {})
        if (shapesDue && !shapesAsked) fetchShapes(req.headers)
      }
      return queue.some((q) => q.kind === 'rest') ? overlay(req, res) : res
    }

    if (!isRestWrite(url, method) && !isUpload(url, method)) return rawFetch(req)

    // Older changes still waiting: this one waits behind them, so they arrive in order.
    await load()
    if (!queue.length && navigator.onLine) {
      const copy = req.clone()
      try {
        return await fetchNow(req, isUpload(url, method) ? 0 : WRITE_TIMEOUT)
      } catch (e) {
        if (!isNetworkError(e)) throw e
        return keep(copy)
      }
    }
    return keep(req)
  }
}

let shapesAsked = false
function fetchShapes(h: Headers) {
  shapesAsked = true
  const base = import.meta.env.VITE_SUPABASE_URL as string
  rawFetch(`${base}/rest/v1/rpc/table_shapes`, { method: 'POST', headers: { apikey, authorization: h.get('authorization') ?? '', 'content-type': 'application/json' }, body: '{}' })
    .then((r) => (r.ok ? r.json() : null))
    .then((s) => {
      if (!s) return
      shapes = s
      localStorage.setItem(SHAPES_KEY, JSON.stringify(s))
      localStorage.setItem(SHAPES_KEY + '-at', String(Date.now()))
    })
    .catch(() => {})
}
