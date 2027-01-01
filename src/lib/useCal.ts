import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { ensureSeason, setSections, TEAM_COLOR, TEAM_COLOR_KEY, type CalComment, type CalEvent, type CalGroup, type CalList, type Follow, type Owner, type Phase, type Section, type Task, type Update, type Wait } from './cal'
import type { Change, ChangeReview } from './changes'
import { selectAll, supabase } from './supabase'
import { useReloadOnReturn } from './useReturn'
import { staying, useLeaving } from './later'

// The Calendar's data for one season, loaded once and shared by every Calendar screen, so
// switching between Board, Calendar and Gantt is instant. Realtime keeps it in step with
// everyone else; coming back to the app or the connection returning reloads it.

export interface CalData {
  sections: Section[]
  groups: CalGroup[]
  lists: CalList[]
  phases: Phase[]
  tasks: Task[]
  owners: Owner[]
  waits: Wait[]
  updates: Update[]
  events: CalEvent[]
  /** Comments on tasks, groups, lists, phases and events, replies included. */
  comments: CalComment[]
  /** What I follow or muted. */
  follows: Follow[]
  /** Changes and the reviews they sit under (CHANGES.md). */
  changes: Change[]
  reviews: ChangeReview[]
}

interface State extends CalData {
  /** The colour of everything that's for the whole team. */
  teamColor: string
  season: number | null
  loading: boolean
  error: string | null
}

const empty: State = { season: null, teamColor: TEAM_COLOR, sections: [], groups: [], lists: [], phases: [], tasks: [], owners: [], waits: [], updates: [], events: [], comments: [], follows: [], changes: [], reviews: [], loading: true, error: null }

let state: State = empty
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  if (patch.sections) setSections(patch.sections)
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

let loadingSeason: number | null = null
let running: { season: number; at: number; done: Promise<void> } | null = null

/** Two parts of one page asking at the same moment (Your tasks and Changes on Home) get one answer. */
function load(season: number): Promise<void> {
  if (running?.season === season && performance.now() - running.at < 100) return running.done
  const mine = { season, at: performance.now(), done: read(season) }
  running = mine
  return mine.done
}

async function read(season: number) {
  loadingSeason = season
  await ensureSeason(season)
  const [g, sec, tc] = await Promise.all([supabase.from('cal_groups').select('*').eq('season', season), supabase.from('cal_sections').select('*').order('sort'), supabase.from('settings').select('value').eq('key', TEAM_COLOR_KEY).maybeSingle()])
  if (g.error) {
    if (loadingSeason === season) set({ loading: false, error: g.error.message })
    return
  }
  const ids = (g.data as CalGroup[]).map((x) => x.id)
  const none = Promise.resolve({ data: [], error: null })
  const [p, t, o, w, u, e, l, c, f, ch, rv] = await Promise.all([
    ids.length ? supabase.from('cal_phases').select('*').in('group_id', ids) : none,
    ids.length ? selectAll<Task>(() => supabase.from('tasks').select('*').in('group_id', ids).order('id')) : none,
    // Owners and waits are small for the whole history, and filtering by hundreds of task ids
    // would make a URL too long; anything from another season is ignored below.
    selectAll<Owner>(() => supabase.from('task_owners').select('*').order('task_id')),
    selectAll<Wait>(() => supabase.from('task_waits').select('*').order('task_id')),
    ids.length ? selectAll<Update>(() => supabase.from('cal_updates').select('*').in('group_id', ids).order('id')) : none,
    selectAll<CalEvent>(() => supabase.from('events').select('*').order('starts_at')),
    ids.length ? supabase.from('cal_lists').select('*').in('group_id', ids) : none,
    // Comments are short text, a few hundred a season: all of them, so counts show at once.
    selectAll<CalComment>(() => supabase.from('comments').select('*').order('id')),
    supabase.from('comment_follows').select('*'),
    ids.length ? selectAll<Change>(() => supabase.from('changes').select('*').in('group_id', ids).order('id')) : none,
    ids.length ? selectAll<ChangeReview>(() => supabase.from('change_reviews').select('*').in('group_id', ids).order('id')) : none,
  ])
  if (loadingSeason !== season) return
  const err = p.error ?? t.error ?? o.error ?? w.error ?? u.error ?? e.error
  if (err && !state.groups.length) return set({ loading: false, error: err.message })
  set({
    season,
    teamColor: tc.error ? state.teamColor : typeof tc.data?.value === 'string' ? tc.data.value : TEAM_COLOR,
    sections: (sec.data as Section[] | null) ?? state.sections,
    groups: g.data as CalGroup[],
    lists: (l.data as CalList[] | null) ?? [],
    phases: (p.data as Phase[]) ?? [],
    tasks: (t.data as Task[]) ?? [],
    owners: (o.data as Owner[]) ?? [],
    waits: (w.data as Wait[]) ?? [],
    updates: (u.data as Update[]) ?? [],
    events: (e.data as CalEvent[]) ?? [],
    comments: (c.data as CalComment[] | null) ?? [],
    follows: (f.data as Follow[] | null) ?? [],
    // Missing before the Changes migration: the rest of the Calendar still loads.
    changes: (ch.data as Change[] | null) ?? [],
    reviews: (rv.data as ChangeReview[] | null) ?? [],
    loading: false,
    error: null,
  })
}

type Key = keyof CalData
const KEYS: Record<string, { key: Key; same: (a: never, b: never) => boolean }> = {
  cal_sections: { key: 'sections', same: (a: Section, b: Section) => a.key === b.key },
  cal_groups: { key: 'groups', same: (a: CalGroup, b: CalGroup) => a.id === b.id },
  cal_lists: { key: 'lists', same: (a: CalList, b: CalList) => a.id === b.id },
  cal_phases: { key: 'phases', same: (a: Phase, b: Phase) => a.id === b.id },
  tasks: { key: 'tasks', same: (a: Task, b: Task) => a.id === b.id },
  task_owners: { key: 'owners', same: (a: Owner, b: Owner) => a.task_id === b.task_id && a.user_id === b.user_id },
  task_waits: { key: 'waits', same: (a: Wait, b: Wait) => a.task_id === b.task_id && a.waits_for_id === b.waits_for_id },
  cal_updates: { key: 'updates', same: (a: Update, b: Update) => a.id === b.id },
  events: { key: 'events', same: (a: CalEvent, b: CalEvent) => a.id === b.id },
  comments: { key: 'comments', same: (a: CalComment, b: CalComment) => a.id === b.id },
  changes: { key: 'changes', same: (a: Change, b: Change) => a.id === b.id },
  change_reviews: { key: 'reviews', same: (a: ChangeReview, b: ChangeReview) => a.id === b.id },
  comment_follows: { key: 'follows', same: (a: Follow, b: Follow) => a.user_id === b.user_id && a.target_kind === b.target_kind && a.target_id === b.target_id },
}

/** Applies one row change, from realtime or from a save, right away. */
export function applyRow(table: keyof typeof KEYS, kind: 'upsert' | 'delete', row: object) {
  const k = KEYS[table]
  const list = state[k.key] as object[]
  // Realtime only sends my own follows (row level security), but a save passes them too.
  const same = k.same as (a: object, b: object) => boolean
  // Rows of another season's groups don't belong here.
  if (kind === 'upsert' && 'group_id' in row && table !== 'events' && !state.groups.some((g) => g.id === (row as { group_id: string }).group_id)) return
  if (kind === 'upsert' && table === 'cal_groups' && (row as CalGroup).season !== state.season) return
  const i = list.findIndex((x) => same(x, row))
  if (kind === 'delete') {
    if (i === -1) return
    set({ [k.key]: list.filter((_, j) => j !== i) } as Partial<State>)
    return
  }
  const next = list.slice()
  if (i === -1) next.push(row)
  else next[i] = { ...next[i], ...row }
  set({ [k.key]: next } as Partial<State>)
}

/** Several saved rows at once, as a save returns them. */
export const putRows = (table: keyof typeof KEYS, rows: object[]) => rows.forEach((r) => applyRow(table, 'upsert', r))

/** Shown at once, before the save comes back. */
export const putTeamColor = (teamColor: string) => set({ teamColor })

let channel: ReturnType<typeof supabase.channel> | null = null
let users = 0

function connect() {
  if (channel) return
  channel = supabase.channel('calendar')
  for (const table of Object.keys(KEYS)) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (msg) => {
      if (msg.eventType === 'DELETE') applyRow(table, 'delete', msg.old)
      else applyRow(table, 'upsert', msg.new)
    })
  }
  channel.subscribe()
}

function disconnect() {
  if (!channel) return
  supabase.removeChannel(channel)
  channel = null
}

/** The season's Calendar. `season` null while the robots are still loading. */
export function useCal(season: number | null) {
  const s = useSyncExternalStore(subscribe, () => state)

  useEffect(() => {
    if (season == null) return
    if (state.season !== season) {
      if (state.season != null) state = { ...empty }
      load(season)
    } else if (!channel) {
      // Nobody was listening for a while, so changes made meanwhile never arrived.
      load(season)
    }
    users++
    connect()
    return () => {
      // Kept for a few seconds, so moving between Calendar pages doesn't reconnect.
      users--
      window.setTimeout(() => users === 0 && disconnect(), 5000)
    }
  }, [season])

  const reload = useCallback(() => (season != null ? load(season) : undefined), [season])
  useReloadOnReturn(reload)

  // Deleted a moment ago, with Undo still up: gone from every screen, not yet from the database.
  const leaving = useLeaving()

  return useMemo(() => {
    const phases = staying(s.phases, leaving)
    // A deleted phase's tasks stay in the group, like the database leaves them.
    const tasks = staying(s.tasks, leaving).map((t) => (t.phase_id && leaving.has(t.phase_id) ? { ...t, phase_id: null } : t))
    const taskIds = new Set(tasks.map((t) => t.id))
    return {
      ...s,
      phases,
      tasks,
      events: staying(s.events, leaving),
      comments: staying(s.comments, leaving),
      updates: staying(s.updates, leaving),
      loading: s.loading || s.season !== season,
      owners: s.owners.filter((o) => taskIds.has(o.task_id)),
      waits: s.waits.filter((w) => taskIds.has(w.task_id) && taskIds.has(w.waits_for_id)),
      reload,
    }
  }, [s, season, reload, leaving])
}

export type Cal = ReturnType<typeof useCal>
