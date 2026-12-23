import { useCallback, useEffect, useMemo } from 'react'
import { addDays, daysBetween, isoDay, todayIso } from './cal'
import { useKept } from './kept'
import type { Part } from './mfg'
import { selectAll, supabase } from './supabase'
import { useReloadOnReturn } from './useReturn'
import { count } from './words'

// "Will we make it?": when a subsystem's parts are done if the workshop keeps its pace, against the
// end of its Manufacturing phase, and the part that holds it up. Worked out, never typed. It says
// "Too early to say" instead of guessing from one or two parts.

const COLUMNS = 'id, subsystem_id, part_no, name, shown_name, cls, size, machine, notes, status, released_at, started_at, done_at, asking, rejected_at'
export type PacePart = Pick<
  Part,
  'id' | 'subsystem_id' | 'part_no' | 'name' | 'shown_name' | 'cls' | 'size' | 'machine' | 'notes' | 'status' | 'released_at' | 'started_at' | 'done_at' | 'asking' | 'rejected_at'
>

/** The pace is what was finished in this many days. */
export const WINDOW = 14
/** Fewer finished parts than this say nothing about a pace. */
const ENOUGH = 3

export interface Outlook {
  state: 'done' | 'early' | 'late' | 'noplan' | 'unknown'
  /** The day the last part is done, at this pace. */
  day: string | null
  planned: string | null
  /** Days after the plan; negative is early. */
  off: number | null
  left: number
  /** Parts a week. */
  weekly: number
  /** Bought parts still not here. */
  toBuy: number
  holds: { part: PacePart; why: string } | null
  /** Parts nobody released yet. */
  inCad: number
}

const live = (p: PacePart) => p.status !== 'cancelled' && p.status !== 'missing'
const made = (p: PacePart) => live(p) && p.machine !== 'Bought'

/** Parts finished per day, or null when too few were. */
export function paceOf(parts: PacePart[], today = todayIso()) {
  const from = addDays(today, -WINDOW)
  const n = parts.filter((p) => made(p) && p.status === 'done' && p.done_at && isoDay(new Date(p.done_at)) > from).length
  if (n < ENOUGH) return null
  // A workshop that started last week isn't measured over two.
  const first = parts.map((p) => p.released_at).filter((x): x is string => !!x).sort()[0]
  const days = first ? Math.min(WINDOW, Math.max(5, daysBetween(isoDay(new Date(first)), today) + 1)) : WINDOW
  return n / days
}

const since = (iso: string | null, today: string) => (iso ? Math.max(0, daysBetween(isoDay(new Date(iso)), today)) : 0)

/** The part to go and look at first: stuck on a question, sent back, waiting longest, or being made longest. */
export function holdsUp(parts: PacePart[], today = todayIso()): Outlook['holds'] {
  const open = parts.filter((p) => made(p) && p.status !== 'done')
  const back = open.find((p) => p.rejected_at && !p.released_at)
  if (back) return { part: back, why: 'sent back, needs a fix in CAD' }
  const out = open.filter((p) => p.released_at)
  const asks = out.find((p) => p.asking)
  if (asks) return { part: asks, why: 'waiting for an answer' }
  const oldest = (key: 'released_at' | 'started_at', status: 'todo' | 'doing') => out.filter((p) => p.status === status && p[key]).sort((a, b) => a[key]!.localeCompare(b[key]!))[0]
  const waits = oldest('released_at', 'todo')
  if (waits) {
    const n = since(waits.released_at, today)
    return { part: waits, why: n ? `released ${count(n, 'day')} ago, not started` : 'released today, not started' }
  }
  const doing = oldest('started_at', 'doing')
  if (!doing) return null
  const n = since(doing.started_at, today)
  return { part: doing, why: n ? `being made for ${count(n, 'day')}` : 'being made now' }
}

/** `all` is the whole robot's parts: with too few of its own finished, a subsystem waits for the workshop's whole list. */
export function outlook(mine: PacePart[], all: PacePart[], planned: string | null, today = todayIso()): Outlook | null {
  const parts = mine.filter(made)
  if (!parts.length) return null
  const left = parts.filter((p) => p.status !== 'done').length
  const base = {
    planned,
    left,
    toBuy: mine.filter((p) => live(p) && p.machine === 'Bought' && p.status !== 'done').length,
    holds: holdsUp(mine, today),
    inCad: parts.filter((p) => !p.released_at && p.status !== 'done').length,
  }
  if (!left) return { ...base, state: 'done', day: null, off: null, weekly: 0 }
  const own = paceOf(mine, today)
  const rate = own ?? paceOf(all, today)
  if (!rate) return { ...base, state: 'unknown', day: null, off: null, weekly: 0 }
  const queue = own ? left : all.filter((p) => made(p) && p.status !== 'done').length
  const day = addDays(today, Math.ceil(queue / rate))
  const off = planned ? daysBetween(planned, day) : null
  return { ...base, state: off == null ? 'noplan' : off > 0 ? 'late' : 'early', day, off, weekly: rate * 7 }
}

/** The parts of these subsystems, only what the outlook needs, live. */
export function usePaceParts(subIds: string[]) {
  const key = [...subIds].sort().join(',')
  const [parts, setParts, had] = useKept<PacePart[] | null>(key ? `pace-${key}` : null, null)
  const reload = useCallback(async () => {
    if (!key) return
    const { data } = await selectAll<PacePart>(() => supabase.from('parts').select(COLUMNS).in('subsystem_id', key.split(',')).order('id'))
    if (data) setParts(data)
  }, [key, setParts])
  useReloadOnReturn(reload)
  useEffect(() => {
    if (!key) return
    reload()
    let timer = 0
    const ch = supabase
      .channel(`pace-${Math.random().toString(36).slice(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parts' }, () => {
        // An upload changes dozens of parts at once: one load for all of them.
        window.clearTimeout(timer)
        timer = window.setTimeout(reload, 400)
      })
      .subscribe()
    return () => {
      window.clearTimeout(timer)
      supabase.removeChannel(ch)
    }
  }, [key, reload])
  return useMemo(() => (had ? parts : null), [had, parts])
}
