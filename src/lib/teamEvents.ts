import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { addDays, isoDay, toDate } from './cal'
import { useReloadOnReturn } from './useReturn'

// Our competitions, from The Blue Alliance (the team_events table). The pit-data function fills the
// table; a page that finds it older than half a day asks for a fresh look, so a new event or a moved
// date shows up by itself.

export interface TeamEvent {
  key: string
  name: string
  /** Days, YYYY-MM-DD, both included. */
  starts_on: string
  ends_on: string
  checked_at: string
}

const TEAM = 1577
const OLD = 12 * 3_600_000
let asked = 0

/** undefined while loading, null when it couldn't load. */
export function useTeamEvents(): TeamEvent[] | null | undefined {
  const [list, setList] = useState<TeamEvent[] | null | undefined>(undefined)
  const load = useCallback(async () => {
    const read = () => supabase.from('team_events').select('*').order('starts_on')
    const { data, error } = await read()
    if (error) return setList((cur) => cur ?? null)
    const rows = data as TeamEvent[]
    setList(rows)
    const now = Date.now()
    const newest = Math.max(0, ...rows.map((r) => Date.parse(r.checked_at)))
    if (now - newest < OLD || now - asked < 10 * 60_000) return
    asked = now
    // From September on it's next season's events
    const d = new Date()
    const year = d.getFullYear() + (d.getMonth() >= 8 ? 1 : 0)
    const { error: failed } = await supabase.functions.invoke('pit-data', { body: { events: TEAM, year } })
    if (failed) return
    const again = await read()
    if (!again.error) setList(again.data as TeamEvent[])
  }, [])
  useEffect(() => {
    void load()
    // The workshop screen stays open for weeks.
    const t = window.setInterval(load, 3_600_000)
    return () => window.clearInterval(t)
  }, [load])
  useReloadOnReturn(load)
  return list
}

/** Calls to the pit: from the day before a competition until the day after it. The database checks the same. */
export function pitCallsOpen(list: TeamEvent[], now: number) {
  const today = isoDay(new Date(now))
  return list.some((e) => today >= addDays(e.starts_on, -1) && today <= addDays(e.ends_on, 1))
}

/** The one that's on, else the next one. */
export const nextEvent = (list: TeamEvent[], now: number) => list.find((e) => e.ends_on >= isoDay(new Date(now))) ?? null

export const startOf = (day: string) => toDate(day).getTime()
