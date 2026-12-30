import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { Indicator } from '../components/Indicator'
import { PartThumb } from '../components/PartThumb'
import { PartStatusTag } from '../components/mfg'
import { Sheet } from '../components/ui'
import { countParts, empty, subStatus, type Counts } from '../lib/counts'
import { partHit, partName, partNo, type Part, type Subsystem } from '../lib/mfg'
import { groupOrder, type CalGroup, type Task } from '../lib/cal'
import { changeOrder, changesPath, isOpenChange, type Change } from '../lib/changes'
import { RESULT_TAG, RESULT_WORD, type Prototype, type Test } from '../lib/proto'
import { supabase } from '../lib/supabase'
import { useParts, useRobots } from '../lib/useMfg'
import { Ic, type BbIcon } from './icons'
import type { Fields } from './model'
import { useThing } from './parts'
import { TaskInfo } from './tasks'
import { ChangesList } from './changes'
import type { Store } from './store'

// Cards that show something from the rest of Steamhub: a part, a subsystem or a prototype. The board only
// keeps which one it is; everything on the card is read from Steamhub and stays current by itself.

/** `change` is one change, on a to-do line. `changes` is a card with a group's open ones. */
export type What = 'part' | 'subsystem' | 'proto' | 'task' | 'change' | 'changes'
const TABLE: Record<What, string> = { part: 'parts', subsystem: 'subsystems', proto: 'prototypes', task: 'tasks', change: 'changes', changes: 'cal_groups' }
export type OneChange = Change & { group: Pick<CalGroup, 'name' | 'lead_id'> | null }
export type Row = { row: Part | Subsystem | Prototype | Task | OneChange | CalGroup; open?: Change[]; counts?: Counts; tests?: Pick<Test, 'result' | 'n' | 'at'>[]; owners?: string[] } | 'gone'

const rows = new Map<string, Row>()
const users = new Map<string, number>()
const heard = new Set<() => void>()
let turn = 0
let ch: ReturnType<typeof supabase.channel> | null = null
let timer = 0
const dirty = new Set<string>()

/** What's still to do in these groups. A change made into a task is as done as its task. */
async function openChanges(groups: string[]) {
  const { data, error } = await supabase.from('changes').select('*').in('group_id', groups).or('status.neq.done,task_id.not.is.null')
  if (error) return { data: null, error }
  const all = data as Change[]
  const ids = all.flatMap((c) => c.task_id ?? [])
  const tasks = ids.length ? await supabase.from('tasks').select('id, status').in('id', ids) : { data: [], error: null }
  if (tasks.error) return { data: null, error: tasks.error }
  return { data: all.filter((c) => isOpenChange(c, tasks.data as Pick<Task, 'id' | 'status'>[])).sort(changeOrder), error: null }
}

/** Reads what's asked for, one question per table. */
async function read() {
  timer = 0
  const all = [...dirty].map((k) => k.split(':') as [What, string])
  dirty.clear()
  const of = (w: What) => all.filter((a) => a[0] === w).map((a) => a[1])
  await Promise.all(
    (Object.keys(TABLE) as What[]).map(async (w) => {
      const ids = of(w)
      if (!ids.length) return
      const [main, extra] = await Promise.all([
        supabase.from(TABLE[w]).select(w === 'change' ? '*, group:cal_groups(name, lead_id)' : '*').in('id', ids),
        w === 'subsystem' ? supabase.from('parts').select('subsystem_id, status, machine, released_at').in('subsystem_id', ids)
          : w === 'proto' ? supabase.from('prototype_tests').select('prototype_id, result, n, at').in('prototype_id', ids).order('n') 
          : w === 'task' ? supabase.from('task_owners').select('task_id, user_id').in('task_id', ids)
          : w === 'changes' ? openChanges(ids) : Promise.resolve({ data: [], error: null }),
      ])
      if (main.error || extra.error) return
      for (const id of ids) {
        const row = (main.data as unknown as Row[]).find((r) => (r as unknown as { id: string }).id === id) as unknown as Part | undefined
        const mine = (extra.data as Record<string, unknown>[]).filter((x) => x.subsystem_id === id || x.prototype_id === id || (w === 'task' && x.task_id === id) || x.group_id === id)
        rows.set(`${w}:${id}`, !row ? 'gone' : { row, ...(w === 'subsystem' && { counts: countParts(mine as never) }), ...(w === 'proto' && { tests: mine as never }), ...(w === 'changes' && { open: mine as never }), ...(w === 'task' && { owners: mine.map((x) => String(x.user_id)) }) })
      }
    }),
  )
  turn++
  heard.forEach((fn) => fn())
}
function want(key: string, ms = 20) {
  dirty.add(key)
  timer ||= window.setTimeout(read, ms)
}
const fresh = () => {
  if (!document.hidden) for (const k of users.keys()) want(k)
}
function use(key: string) {
  users.set(key, (users.get(key) ?? 0) + 1)
  want(key)
  if (!ch) {
    document.addEventListener('visibilitychange', fresh)
    const on = (w: What, field = 'id') => (m: { new: Record<string, unknown>; old: Record<string, unknown> }) => {
      const k = `${w}:${m.new?.[field] ?? m.old?.[field]}`
      if (users.has(k)) want(k, 400)
    }
    const part = on('part')
    const sub = on('subsystem', 'subsystem_id')
    const change = on('change')
    const list = on('changes', 'group_id')
    const task = on('task')
    ch = supabase
      .channel(`bb-hub-${Math.random().toString(36).slice(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'parts' }, (m) => {
        part(m)
        sub(m)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prototypes' }, on('proto'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prototype_tests' }, on('proto', 'prototype_id'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, (m) => {
        task(m)
        list(m)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'changes' }, (m) => {
        change(m)
        // One that's deleted or moved doesn't say which group it was in
        if (m.eventType === 'INSERT') list(m)
        else for (const k of users.keys()) if (k.startsWith('changes:')) want(k, 400)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_owners' }, on('task', 'task_id'))
      .subscribe()
  }
  return () => {
    const n = users.get(key)! - 1
    if (n) return void users.set(key, n)
    users.delete(key)
    if (users.size || !ch) return
    document.removeEventListener('visibilitychange', fresh)
    supabase.removeChannel(ch)
    ch = null
  }
}
const listen = (fn: () => void) => {
  heard.add(fn)
  return () => void heard.delete(fn)
}

/** Something of Steamhub's, kept current while it's on screen. */
export function useRow(what: What, ref: string | null) {
  useSyncExternalStore(listen, () => turn)
  const key = ref && `${what}:${ref}`
  useEffect(() => (key ? use(key) : undefined), [key])
  return key ? rows.get(key) : undefined
}
export const refreshRow = (what: What, ref: string) => want(`${what}:${ref}`, 0)

export function HubFace({ store, id }: { store: Store; id: string }) {
  const { f } = useThing(store, id)
  const what = (String(f.what) in TABLE && f.what !== 'change' ? f.what : 'part') as What
  const got = useRow(what, String(f.ref))
  // What it was called when it was added, until it's read and if it's ever deleted
  if (!got) return <><Head icon={what} title={String(f.title ?? '')} /><span className="bb-wait" /></>
  if (got === 'gone') return <><Head icon={what} title={String(f.title ?? '')} /><p className="bb-empty">It was deleted in Steamhub</p></>
  if (what === 'part') {
    const p = got.row as Part
    return (
      <>
        <PartThumb part={p} />
        <div className="bb-ftext">
          <b dir="auto">{partName(p)}</b>
          <small>{[partNo(p), p.machine, p.material, p.qty > 1 ? `${p.qty} pieces` : ''].filter(Boolean).join(', ')}</small>
          <span className="bb-tags"><PartStatusTag part={p} /></span>
        </div>
        <Open to={`/manufacturing/p/${p.id}`} />
      </>
    )
  }
  if (what === 'subsystem') {
    const s = got.row as Subsystem
    const c = got.counts ?? empty
    const share = (n: number) => (c.made ? `${(n / c.made) * 100}%` : '0%')
    return (
      <>
        <Head icon={what} title={s.name} />
        <p className="bb-line"><span>{subStatus(c, s.assembled)}</span><span>{c.made ? `${c.done} of ${c.made} made` : 'No parts yet'}</span></p>
        {c.made > 0 && <span className="bb-bar bb-bar--two" role="img" aria-label={`${c.done} done, ${c.doing} in progress, of ${c.made}`}><i style={{ width: share(c.done) }} /><i style={{ width: share(c.doing) }} /></span>}
        <Open to={`/manufacturing/s/${s.id}`} />
      </>
    )
  }
  if (what === 'task') return <><Head icon={what} title={(got.row as Task).title} /><TaskInfo id={got.row.id} /></>
  if (what === 'changes') {
    const g = got.row as CalGroup
    const n = got.open?.length ?? 0
    return (
      <>
        <Head icon={what} title={`${g.name} changes`} />
        <p className="bb-line"><span>{n ? `${n} to do` : 'Nothing to change'}</span></p>
        <ChangesList group={g} open={got.open ?? []} />
        <Open to={changesPath(g.id)} />
      </>
    )
  }
  const p = got.row as Prototype
  const last = got.tests?.filter((t) => t.result).pop()
  return (
    <>
      <Head icon={what} title={p.name} />
      {p.concept && <p className="bb-cap bb-cap--two" dir="auto">{p.concept}</p>}
      <p className="bb-line">
        <span>{got.tests?.length === 1 ? '1 test' : `${got.tests?.length ?? 0} tests`}</span>
        {last?.result && <span className={RESULT_TAG[last.result]}>{RESULT_WORD[last.result]}</span>}
      </p>
      <Open to={`/prototypes/${p.id}`} />
    </>
  )
}
const Head = ({ icon, title }: { icon: What; title: string }) => (
  <div className="bb-hubhead">
    <span className="bb-ficon"><Ic name={icon as BbIcon} /></span>
    <b dir="auto">{title || 'Loading'}</b>
  </div>
)
const Open = ({ to }: { to: string }) => <Link to={to} className="bb-openhub" aria-label="Open in Steamhub" title="Open in Steamhub"><Ic name="out" /></Link>

// ---------- choosing one ----------

const TABS: [What, string][] = [['part', 'Parts'], ['subsystem', 'Subsystems'], ['proto', 'Prototypes'], ['changes', 'Changes'], ['task', 'Tasks']]

export function HubPicker({ first, onAdd, onClose }: { first: What; onAdd: (f: Fields) => void; onClose: () => void }) {
  const [what, setWhat] = useState<What>(first)
  const [find, setFind] = useState('')
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  const add = (w: What, ref: string, title: string) => {
    onAdd({ what: w, ref, title })
    setAdded((a) => new Set(a).add(ref))
  }
  return (
    <Sheet open onClose={onClose} title="Add from Steamhub">
      <div className="bb-hubpick">
        <div className="picks picks--seg" role="radiogroup" aria-label="What to add">
          <Indicator />
          {TABS.map(([w, name]) => <button key={w} type="button" className="pick" role="radio" aria-checked={what === w} onClick={() => setWhat(w)}>{name}</button>)}
        </div>
        <input className="field" type="search" data-autofocus placeholder="Search by name or number" aria-label="Search" value={find} onChange={(e) => setFind(e.target.value)} />
        <Results what={what} find={find.trim()} added={added} add={add} />
      </div>
    </Sheet>
  )
}
function Results({ what, find, added, add }: { what: What; find: string; added: ReadonlySet<string>; add: (w: What, ref: string, title: string) => void }) {
  const { robots, subs } = useRobots()
  const where = useMemo(() => {
    const r = new Map(robots.map((x) => [x.id, x.name]))
    return new Map(subs.map((s) => [s.id, `${s.name}, ${r.get(s.robot_id) ?? ''}`]))
  }, [robots, subs])
  if (what === 'part') return <Parts find={find} where={where} added={added} add={add} />
  if (what === 'task') return <Tasks find={find} added={added} add={add} />
  if (what === 'changes') return <Groups find={find} added={added} add={add} />
  if (what === 'proto') return <Protos find={find} added={added} add={add} />
  // The newest robot first
  const rank = new Map(robots.map((r, i) => [r.id, i]))
  const all = subs.filter((s) => where.get(s.id)!.toLowerCase().includes(find.toLowerCase())).sort((a, b) => (rank.get(a.robot_id) ?? 0) - (rank.get(b.robot_id) ?? 0) || a.number - b.number)
  return <List all={all.map((s) => ({ id: s.id, name: s.name, note: robots.find((r) => r.id === s.robot_id)?.name ?? '' }))} added={added} pick={(id, name) => add('subsystem', id, name)} />
}
type Item = { id: string; name: string; note: string; part?: Part }
function Parts({ find, where, added, add }: { find: string; where: Map<string, string>; added: ReadonlySet<string>; add: (w: What, ref: string, title: string) => void }) {
  const { parts, loading } = useParts({})
  const all = useMemo(() => parts.filter((p) => p.status !== 'cancelled' && partHit(p, find, where.get(p.subsystem_id))), [parts, find, where])
  return <List loading={loading} all={all.map((p) => ({ id: p.id, name: partName(p), note: `${partNo(p)}, ${where.get(p.subsystem_id) ?? ''}`, part: p }))} added={added} pick={(id, name) => add('part', id, name)} />
}
function Protos({ find, added, add }: { find: string; added: ReadonlySet<string>; add: (w: What, ref: string, title: string) => void }) {
  const [all, setAll] = useState<Pick<Prototype, 'id' | 'name' | 'season'>[] | null>(null)
  useEffect(() => {
    let off = false
    supabase.from('prototypes').select('id, name, season').order('created_at', { ascending: false }).then(({ data }) => !off && setAll((data as typeof all) ?? []))
    return () => {
      off = true
    }
  }, [])
  const hits = (all ?? []).filter((p) => p.name.toLowerCase().includes(find.toLowerCase()))
  return <List loading={!all} all={hits.map((p) => ({ id: p.id, name: p.name, note: String(p.season) }))} added={added} pick={(id, name) => add('proto', id, name)} />
}
/** The groups of this season, which are the ones that have changes. */
export function useGroups() {
  const [groups, setGroups] = useState<CalGroup[] | null>(null)
  useEffect(() => {
    let off = false
    supabase.from('cal_groups').select('*').order('season', { ascending: false }).then(({ data }) => {
      const all = (data ?? []) as CalGroup[]
      if (!off) setGroups(all.filter((g) => g.season === all[0]?.season).sort(groupOrder))
    })
    return () => {
      off = true
    }
  }, [])
  return groups
}
function Groups({ find, added, add }: { find: string; added: ReadonlySet<string>; add: (w: What, ref: string, title: string) => void }) {
  const all = useGroups()
  const hits = (all ?? []).filter((g) => g.name.toLowerCase().includes(find.toLowerCase()))
  return <List loading={!all} all={hits.map((g) => ({ id: g.id, name: g.name, note: 'What’s still to change' }))} added={added} pick={(id, name) => add('changes', id, `${name} changes`)} />
}
function Tasks({ find, added, add }: { find: string; added: ReadonlySet<string>; add: (w: What, ref: string, title: string) => void }) {
  const [all, setAll] = useState<{ id: string; title: string; group: { name: string; season: number } | null }[] | null>(null)
  useEffect(() => {
    let off = false
    supabase.from('tasks').select('id, title, status, group:cal_groups(name, season)').not('status', 'in', '(done,cancelled)').order('updated_at', { ascending: false }).limit(500).then(({ data }) => !off && setAll((data as unknown as typeof all) ?? []))
    return () => {
      off = true
    }
  }, [])
  const hits = (all ?? []).filter((t) => `${t.title} ${t.group?.name ?? ''}`.toLowerCase().includes(find.toLowerCase()))
  return <List loading={!all} all={hits.map((t) => ({ id: t.id, name: t.title, note: t.group?.name ?? '' }))} added={added} pick={(id, name) => add('task', id, name)} />
}
function List({ all, added, pick, loading = false }: { all: Item[]; added: ReadonlySet<string>; pick: (id: string, name: string) => void; loading?: boolean }) {
  if (!all.length) return <p className="soft bb-pick">{loading ? 'Loading' : 'Nothing with that name'}</p>
  return (
    <ul className="bb-pick">
      {all.slice(0, 60).map((x) => (
        <li key={x.id}>
          <button type="button" onClick={() => pick(x.id, x.name)}>
            {x.part && <PartThumb part={x.part} still />}
            <span><b dir="auto">{x.name}</b><small className="soft">{x.note}</small></span>
            <span className="soft small">{added.has(x.id) ? 'Added' : ''}</span>
          </button>
        </li>
      ))}
      {all.length > 60 && <li className="soft small">{all.length - 60} more. Search to narrow it down.</li>}
    </ul>
  )
}
