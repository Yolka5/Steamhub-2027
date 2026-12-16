import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { supabase } from '../supabase'
import { useReloadOnReturn } from '../useReturn'
import { demoEvent, type DemoPhase } from './demo'
import type { EventData, TeamHistory } from './types'

// Where the Pit's event data comes from. A real event goes through the pit-data edge function,
// which holds the TBA and Nexus keys, so no key ever reaches a phone. No event picked yet means
// the demo event.

// ---------- This device's settings ----------

export interface DeviceSettings {
  sound: boolean
  /** Warn this many minutes before the queue time. */
  alertLead: number
  demoPhase: DemoPhase
  streamHidden: boolean
}
const KEY = 'pit.device'
const DEFAULTS: DeviceSettings = { sound: true, alertLead: 5, demoPhase: 'quals', streamHidden: false }
let current: DeviceSettings = (() => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
})()
const subs = new Set<() => void>()
export function setDevice(patch: Partial<DeviceSettings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f())
}
export const useDevice = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => current,
  )

/** Re-renders every `ms`, for countdowns. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

// ---------- The event ----------

const LIVE_MS = 45_000
const DEMO_MS = 15_000

export interface EventState {
  data: EventData | null
  error: string | null
  loading: boolean
  reload: () => void
}

export function useEventData(eventKey: string, team: number, phase: DemoPhase): EventState {
  const demo = !eventKey || eventKey === 'demo'
  const [data, setData] = useState<EventData | null>(() => (demo ? demoEvent(phase) : null))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!demo)

  const load = useCallback(async () => {
    if (demo) {
      setData(demoEvent(phase))
      setError(null)
      setLoading(false)
      return
    }
    const { data: res, error: err } = await supabase.functions.invoke('pit-data', { body: { event: eventKey, team } })
    setLoading(false)
    if (err || !res || res.error) {
      setError(res?.error ?? "Couldn't reach the server for event data.")
      return
    }
    setError(null)
    setData({ ...(res as EventData), demo: false })
  }, [demo, eventKey, team, phase])

  // A different event: don't show the old one while the new one loads.
  useEffect(() => {
    if (demo) return
    setData(null)
    setLoading(true)
  }, [demo, eventKey])

  useEffect(() => {
    load()
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, demo ? DEMO_MS : LIVE_MS)
    return () => window.clearInterval(t)
  }, [load, demo])
  useReloadOnReturn(load, 20_000)

  return { data, error, loading, reload: load }
}

/** A team's season and awards, for its scouting card. The demo carries its own. */
export function useTeamHistory(data: EventData | null, team: number) {
  const [hist, setHist] = useState<TeamHistory | null | undefined>(undefined)
  const inline = data?.hist?.[team]
  const year = Number(data?.eventKey.slice(0, 4)) || new Date().getFullYear()
  const live = data && !data.demo
  useEffect(() => {
    if (!live) return
    let gone = false
    supabase.functions.invoke('pit-data', { body: { history: team, year } }).then(({ data: res, error }) => {
      if (!gone) setHist(error || !res || res.error ? null : (res as TeamHistory))
    })
    return () => {
      gone = true
    }
  }, [live, team, year])
  return live ? hist : (inline ?? null)
}
