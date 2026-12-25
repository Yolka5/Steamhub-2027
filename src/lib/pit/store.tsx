import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../supabase'
import { useReloadOnReturn } from '../useReturn'
import type { Battery, Call, Check, Debrief, LogEntry, PitConfig } from './types'

// The team's shared pit data (the pit_* tables, supabase/pending/pit.sql), live on every phone and
// the pit TV. Until those tables exist on the server, the Pit keeps it on this device only and
// says so, so the section still works on the demo event.

export const DEFAULT_CONFIG: PitConfig = {
  event_key: '',
  team: 1577,
  checklist: [
    'Battery in and strapped down',
    'Bumpers on, right colour',
    'Radio powered and linked',
    'Latest code deployed',
    'Every mechanism tested in the pit',
    'Swerve modules and bolts checked',
    'Spare battery and tools packed for queue',
  ],
  charge_min: 45,
  queue_lead: 20,
}

/** Nothing left to wait for: cleared, or everyone who was called answered. */
export const callOver = (c: Call) => c.done || (c.to_users ? c.to_users.every((id) => c.acks[id]) : Object.keys(c.acks).length > 0)

/** Calls stay live this long, then drop off. */
export const CALL_TTL = 20 * 60000

interface Shared {
  config: PitConfig
  batteries: Battery[]
  checks: Record<string, Check>
  debriefs: Record<string, Debrief>
  notes: Record<number, { text: string; by: string; t: number }>
  pits: Record<number, string>
  map: string | null
  calls: Call[]
  /** What we did to the robot at this event, newest first. */
  log: LogEntry[]
}

export interface PitStore extends Shared {
  ready: boolean
  /** The pit_* tables aren't on the server yet: everything stays on this device. */
  local: boolean
  error: string | null
  saveConfig: (patch: Partial<PitConfig>) => Promise<string | null>
  saveBattery: (id: string, patch: Partial<Battery>) => Promise<string | null>
  addBatteries: (names: string[], notes: string) => Promise<string | null>
  deleteBattery: (id: string) => Promise<string | null>
  saveCheck: (matchKey: string, patch: Partial<Omit<Check, 'match_key'>>) => Promise<string | null>
  saveDebrief: (d: Debrief) => Promise<string | null>
  /** Also puts a deleted one back, with its own time. */
  addLog: (e: LogEntry) => Promise<string | null>
  editLog: (id: string, text: string) => Promise<string | null>
  deleteLog: (id: string) => Promise<string | null>
  saveNote: (team: number, text: string, by: string) => Promise<string | null>
  savePit: (team: number, pit: string | null, by: string) => Promise<string | null>
  saveMap: (image: string, by: string) => Promise<string | null>
  sendCall: (c: { to_users: string[]; to_name: string; reason: string; by_name: string }, text: string) => Promise<string | null>
  answerCall: (id: string, me: { id: string; name: string }, coming: boolean) => Promise<string | null>
  clearCall: (id: string) => Promise<string | null>
}

const Ctx = createContext<PitStore | null>(null)
export function usePit() {
  const v = useContext(Ctx)
  if (!v) throw new Error('usePit outside PitStoreProvider')
  return v
}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0)
const iso = (t: number) => new Date(t).toISOString()
/** A table that isn't there: Postgres 42P01, or PostgREST's schema cache miss. */
const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''))

type Row = Record<string, unknown>
const toBattery = (r: Row): Battery => ({
  id: r.id as string,
  name: r.name as string,
  notes: (r.notes as string) ?? '',
  status: r.status as Battery['status'],
  since: ms(r.since as string),
  readings: (r.readings as Battery['readings']) ?? [],
  uses: (r.uses as Battery['uses']) ?? [],
})

function demoBatteries(now: number): Battery[] {
  const B = (name: string, status: Battery['status'], minAgo: number, v: number, ir: number, notes: string): Battery => ({
    id: `local-${name}`,
    name,
    status,
    since: now - minAgo * 60000,
    notes,
    readings: [{ t: now - (minAgo + 20) * 60000, v, ir, by: 'Noa' }],
    uses: [],
  })
  return [
    B('B01', 'robot', 6, 13.1, 0.011, '2026 MK ES17-12'),
    B('B02', 'charging', 18, 12.4, 0.013, '2026 MK ES17-12'),
    B('B03', 'ready', 55, 13.2, 0.012, '2025'),
    B('B04', 'charging', 52, 12.6, 0.014, '2025'),
    B('B05', 'resting', 30, 12.9, 0.016, '2024'),
    B('B06', 'retired', 300, 12.1, 0.031, '2023, cell swelling'),
  ]
}

const EMPTY: Shared = { config: DEFAULT_CONFIG, batteries: [], checks: {}, debriefs: {}, notes: {}, pits: {}, map: null, calls: [], log: [] }

export function PitStoreProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Shared>(EMPTY)
  const [ready, setReady] = useState(false)
  const [local, setLocal] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ev = s.config.event_key || 'demo'
  const evRef = useRef(ev)
  evRef.current = ev
  const localRef = useRef(false)
  localRef.current = local
  const sRef = useRef(s)
  sRef.current = s

  const loadConfig = useCallback(async () => {
    const { data, error } = await supabase.from('pit_config').select('*').eq('id', 1).maybeSingle()
    if (missing(error)) {
      setLocal(true)
      setS((cur) => (cur.batteries.length ? cur : { ...cur, batteries: demoBatteries(Date.now()) }))
      setReady(true)
      return
    }
    if (error) {
      setError(error.message)
      return
    }
    setError(null)
    if (data) setS((cur) => ({ ...cur, config: { ...DEFAULT_CONFIG, ...(data as PitConfig) } }))
  }, [])

  const loadBatteries = useCallback(async () => {
    const { data, error } = await supabase.from('pit_batteries').select('*').order('name')
    if (!error) setS((cur) => ({ ...cur, batteries: (data as Row[]).map(toBattery) }))
  }, [])

  const loadEvent = useCallback(async (e: string) => {
    const [checks, debriefs, notes, pits, map] = await Promise.all([
      supabase.from('pit_checks').select('*').eq('event_key', e),
      supabase.from('pit_debriefs').select('*').eq('event_key', e),
      supabase.from('pit_notes').select('*').eq('event_key', e),
      supabase.from('pit_pits').select('*').eq('event_key', e),
      supabase.from('pit_maps').select('image').eq('event_key', e).maybeSingle(),
    ])
    if (e !== evRef.current) return
    setS((cur) => ({
      ...cur,
      checks: checks.error ? cur.checks : Object.fromEntries((checks.data as Row[]).map((r) => [r.match_key, { match_key: r.match_key, items: r.items ?? {}, battery: r.battery ?? null } as Check])),
      debriefs: debriefs.error
        ? cur.debriefs
        : Object.fromEntries(
            (debriefs.data as Row[]).map((r) => [
              r.match_key,
              { match_key: r.match_key, rating: r.rating, worked: r.worked, broke: r.broke, driver: r.driver, by: r.by_name, t: ms(r.updated_at as string) } as Debrief,
            ]),
          ),
      notes: notes.error ? cur.notes : Object.fromEntries((notes.data as Row[]).map((r) => [r.team, { text: r.text as string, by: r.by_name as string, t: ms(r.updated_at as string) }])),
      pits: pits.error ? cur.pits : Object.fromEntries((pits.data as Row[]).filter((r) => r.pit).map((r) => [r.team, r.pit as string])),
      map: map.error ? cur.map : ((map.data?.image as string) ?? null),
    }))
  }, [])

  const loadCalls = useCallback(async () => {
    const { data, error } = await supabase
      .from('pit_calls')
      .select('*')
      .gt('created_at', iso(Date.now() - CALL_TTL))
      .order('created_at', { ascending: false })
    if (!error)
      setS((cur) => ({
        ...cur,
        calls: (data as Row[]).map((r) => ({
          id: r.id as string,
          to_users: (r.to_users as string[]) ?? null,
          to_name: r.to_name as string,
          reason: r.reason as string,
          by_name: r.by_name as string,
          created: ms(r.created_at as string),
          acks: (r.acks as Call['acks']) ?? {},
          done: !!r.done,
        })),
      }))
  }, [])

  const loadLog = useCallback(async (e: string) => {
    const { data, error } = await supabase.from('pit_log').select('*').eq('event_key', e).order('created_at', { ascending: false })
    if (e !== evRef.current || error) return
    setS((cur) => ({ ...cur, log: (data as Row[]).map((r) => ({ id: r.id as string, text: r.text as string, by: r.by_name as string, t: ms(r.created_at as string) })) }))
  }, [])

  const loadAll = useCallback(async () => {
    await loadConfig()
    if (localRef.current) return
    await Promise.all([loadBatteries(), loadEvent(evRef.current), loadLog(evRef.current), loadCalls()])
    setReady(true)
  }, [loadConfig, loadBatteries, loadEvent, loadLog, loadCalls])

  useEffect(() => {
    loadAll()
  }, [loadAll])
  useReloadOnReturn(loadAll)

  // The event changed: its checklists, debriefs, pits and fix log.
  useEffect(() => {
    if (!ready || local) return
    loadEvent(ev)
    loadLog(ev)
  }, [ev, ready, local, loadEvent, loadLog])

  // Live: any change on another phone reloads just that table. These are small tables.
  useEffect(() => {
    if (local) return
    const on = (table: string, fn: () => void) => ({ table, fn })
    const watch = [
      on('pit_config', loadConfig),
      on('pit_batteries', loadBatteries),
      on('pit_calls', loadCalls),
      on('pit_log', () => loadLog(evRef.current)),
      ...['pit_checks', 'pit_debriefs', 'pit_notes', 'pit_pits', 'pit_maps'].map((t) => on(t, () => loadEvent(evRef.current))),
    ]
    let ch = supabase.channel('pit')
    for (const w of watch) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: w.table }, w.fn)
    ch.subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [local, loadConfig, loadBatteries, loadCalls, loadEvent, loadLog])

  // Calls age out on screen too, without a reload.
  useEffect(() => {
    const t = window.setInterval(() => setS((cur) => (cur.calls.some((c) => Date.now() - c.created > CALL_TTL) ? { ...cur, calls: cur.calls.filter((c) => Date.now() - c.created <= CALL_TTL) } : cur)), 30000)
    return () => window.clearInterval(t)
  }, [])

  const write = useCallback(async (fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    if (localRef.current) return null
    const { error } = await fn()
    return error ? error.message : null
  }, [])

  const actions = useMemo(
    () => ({
      saveConfig: async (patch: Partial<PitConfig>) => {
        setS((cur) => ({ ...cur, config: { ...cur.config, ...patch } }))
        return write(() => supabase.from('pit_config').update({ ...patch, updated_at: iso(Date.now()) }).eq('id', 1))
      },
      saveBattery: async (id: string, patch: Partial<Battery>) => {
        const row: Row = { ...patch }
        if (patch.since != null) row.since = iso(patch.since)
        delete row.id
        const name = patch.name
        if (name && sRef.current.batteries.some((b) => b.id !== id && b.name === name)) return `There's already a battery called ${name}.`
        setS((cur) => ({ ...cur, batteries: cur.batteries.map((b) => (b.id === id ? { ...b, ...patch } : b)) }))
        const err = await write(() => supabase.from('pit_batteries').update(row).eq('id', id))
        // Not saved: show what's really there again
        if (err) void loadBatteries()
        return err
      },
      /** A few new ones in one go: all of them or, if a number is taken, none. */
      addBatteries: async (names: string[], notes: string) => {
        const taken = names.filter((n) => sRef.current.batteries.some((b) => b.name === n))
        if (taken.length) return `There's already a battery called ${taken.join(', ')}.`
        if (localRef.current) {
          const now = Date.now()
          setS((cur) => ({ ...cur, batteries: [...cur.batteries, ...names.map((name): Battery => ({ id: `local-${name}-${now}`, name, notes, status: 'ready', since: now, readings: [], uses: [] }))] }))
          return null
        }
        const { error } = await supabase.from('pit_batteries').insert(names.map((name) => ({ name, notes, status: 'ready', since: iso(Date.now()) })))
        if (error) return error.code === '23505' ? 'One of these numbers was just added by someone else. Look at the list and try again.' : error.message
        await loadBatteries()
        return null
      },
      deleteBattery: async (id: string) => {
        setS((cur) => ({ ...cur, batteries: cur.batteries.filter((b) => b.id !== id) }))
        return write(() => supabase.from('pit_batteries').delete().eq('id', id))
      },
      saveCheck: async (matchKey: string, patch: Partial<Omit<Check, 'match_key'>>) => {
        const next: Check = { ...(sRef.current.checks[matchKey] ?? { match_key: matchKey, items: {}, battery: null }), ...patch }
        sRef.current = { ...sRef.current, checks: { ...sRef.current.checks, [matchKey]: next } }
        setS((cur) => ({ ...cur, checks: { ...cur.checks, [matchKey]: next } }))
        return write(() =>
          supabase.from('pit_checks').upsert({ event_key: evRef.current, match_key: matchKey, items: next.items, battery: next.battery?.startsWith('local-') ? null : next.battery, updated_at: iso(Date.now()) }),
        )
      },
      saveDebrief: async (d: Debrief) => {
        setS((cur) => ({ ...cur, debriefs: { ...cur.debriefs, [d.match_key]: d } }))
        return write(() =>
          supabase.from('pit_debriefs').upsert({
            event_key: evRef.current,
            match_key: d.match_key,
            rating: d.rating,
            worked: d.worked,
            broke: d.broke,
            driver: d.driver,
            by_name: d.by,
            updated_at: iso(d.t),
          }),
        )
      },
      addLog: async (e: LogEntry) => {
        const drop = (l: LogEntry[]) => l.filter((x) => x.id !== e.id)
        setS((cur) => ({ ...cur, log: [e, ...drop(cur.log)].sort((a, b) => b.t - a.t) }))
        const err = await write(() => supabase.from('pit_log').insert({ id: e.id, event_key: evRef.current, text: e.text, by_name: e.by, created_at: iso(e.t) }))
        if (err) setS((cur) => ({ ...cur, log: drop(cur.log) }))
        return err
      },
      editLog: async (id: string, text: string) => {
        setS((cur) => ({ ...cur, log: cur.log.map((x) => (x.id === id ? { ...x, text } : x)) }))
        const err = await write(() => supabase.from('pit_log').update({ text }).eq('id', id))
        // Not saved: show what's really there again
        if (err) void loadLog(evRef.current)
        return err
      },
      deleteLog: async (id: string) => {
        setS((cur) => ({ ...cur, log: cur.log.filter((x) => x.id !== id) }))
        const err = await write(() => supabase.from('pit_log').delete().eq('id', id))
        if (err) void loadLog(evRef.current)
        return err
      },
      saveNote: async (team: number, text: string, by: string) => {
        setS((cur) => ({ ...cur, notes: { ...cur.notes, [team]: { text, by, t: Date.now() } } }))
        return write(() => supabase.from('pit_notes').upsert({ event_key: evRef.current, team, text, by_name: by, updated_at: iso(Date.now()) }))
      },
      savePit: async (team: number, pit: string | null, by: string) => {
        setS((cur) => {
          const pits = { ...cur.pits }
          if (pit) pits[team] = pit
          else delete pits[team]
          return { ...cur, pits }
        })
        return write(() => supabase.from('pit_pits').upsert({ event_key: evRef.current, team, pit, by_name: by, updated_at: iso(Date.now()) }))
      },
      saveMap: async (image: string, by: string) => {
        setS((cur) => ({ ...cur, map: image }))
        return write(() => supabase.from('pit_maps').upsert({ event_key: evRef.current, image, by_name: by, updated_at: iso(Date.now()) }))
      },
      sendCall: async (c: { to_users: string[]; to_name: string; reason: string; by_name: string }, text: string) => {
        if (localRef.current) {
          setS((cur) => ({ ...cur, calls: [{ id: `local-${Date.now()}`, ...c, created: Date.now(), acks: {}, done: false }, ...cur.calls] }))
          return null
        }
        // The id is made here, so each notification can say which call it's about.
        const id = crypto.randomUUID()
        const { error } = await supabase.from('pit_calls').insert({ ...c, id, to_user: c.to_users.length === 1 ? c.to_users[0] : null, event_key: evRef.current })
        if (error) return error.message
        // The bell, and through it their phone, which rings until they answer (send-push).
        if (c.to_users.length) {
          const { error: nErr } = await supabase.from('notifications').insert(c.to_users.map((user_id) => ({ user_id, kind: 'pit-call', text, link: `/pit?call=${id}` })))
          if (nErr) return `The call is on the pit screens, but the phone notifications failed: ${nErr.message}`
        }
        await loadCalls()
        return null
      },
      answerCall: async (id: string, me: { id: string; name: string }, coming: boolean) => {
        setS((cur) => ({ ...cur, calls: cur.calls.map((c) => (c.id === id ? { ...c, acks: { ...c.acks, [me.id]: { name: me.name, coming } } } : c)) }))
        return write(() => supabase.rpc('pit_answer', { p_call: id, p_coming: coming }))
      },
      clearCall: async (id: string) => {
        setS((cur) => ({ ...cur, calls: cur.calls.map((c) => (c.id === id ? { ...c, done: true } : c)) }))
        return write(() => supabase.from('pit_calls').update({ done: true }).eq('id', id))
      },
    }),
    [write, loadCalls, loadLog],
  )

  const value = useMemo<PitStore>(() => ({ ...s, ready, local, error, ...actions }), [s, ready, local, error, actions])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
