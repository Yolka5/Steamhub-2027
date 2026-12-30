import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Select } from '../components/Select'
import { Indicator } from '../components/Indicator'
import { Sheet, useBusy, useToast } from '../components/ui'
import { useAuth } from '../lib/auth'
import { createTask, dayLabel, firstName, isClosed, setTaskStatus, STATUS_WORD, todayIso, updateTask, type Owner, type Task, type Wait } from '../lib/cal'
import { addChanges, changesPath, tellAssignee, updateChange, type Change } from '../lib/changes'
import { supabase } from '../lib/supabase'
import { usePeople } from '../lib/useMfg'
import { refreshRow, useGroups, useRow, type OneChange } from './hub'
import { Ic } from './icons'
import { Field, useThing } from './parts'
import type { Store } from './store'
import { Avatar } from './who'

// A to-do line that is a real thing in Steamhub: a task in the Calendar or a change on a subsystem's
// Changes list. k:<line> says which: a task's id, or change:<id>. Its words, state and person are read
// from there, so changing it on either side changes both. Nothing is copied.

const CHANGE = 'change:'
const changeId = (k: string | null) => (k?.startsWith(CHANGE) ? k.slice(CHANGE.length) : null)

export function useTask(id: unknown) {
  const got = useRow('task', typeof id === 'string' ? id : null)
  if (!got || got === 'gone') return { task: null, owners: [] as string[], gone: got === 'gone' }
  return { task: got.row as Task, owners: got.owners ?? [], gone: false }
}

/** Done, or open again. Whoever waited for it hears, as when it's done in the Calendar. */
export async function tickTask(task: Task, done: boolean, who: { userId: string; name: string }) {
  const { data: waits } = await supabase.from('task_waits').select('*').eq('waits_for_id', task.id)
  const next = (waits ?? []).map((w: Wait) => w.task_id)
  let ctx = { tasks: [task], waits: (waits ?? []) as Wait[], owners: [] as Owner[] }
  if (done && next.length) {
    const { data: all } = await supabase.from('task_waits').select('*').in('task_id', next)
    const ids = [...new Set((all ?? []).flatMap((w: Wait) => [w.task_id, w.waits_for_id]))]
    const [{ data: tasks }, { data: owners }] = await Promise.all([supabase.from('tasks').select('*').in('id', ids), supabase.from('task_owners').select('*').in('task_id', next)])
    ctx = { tasks: (tasks ?? []) as Task[], waits: (all ?? []) as Wait[], owners: (owners ?? []) as Owner[] }
  }
  const r = await setTaskStatus(task, done ? 'done' : 'todo', who, ctx)
  refreshRow('task', task.id)
  return r.error
}

/** What a line really is. A change that was made into a task is as done as its task. */
export function useReal(k: string | null) {
  const c = changeId(k)
  const got = useRow('change', c)
  const change = got && got !== 'gone' ? (got.row as OneChange) : null
  const { task, owners, gone } = useTask(c ? change?.task_id : k)
  const real = c ? change : task
  return { change, task, owners, gone: c ? got === 'gone' : gone, text: change?.text ?? (c ? undefined : task?.title), done: real ? (task ? isClosed(task.status) : change?.status === 'done') : null }
}
export type Real = ReturnType<typeof useReal>

export async function tickChange(c: Change, done: boolean) {
  const r = await updateChange(c.id, { status: done ? 'done' : 'todo' })
  refreshRow('change', c.id)
  return r.error
}
export async function tickReal({ change, task }: Pick<Real, 'change' | 'task'>, done: boolean, who: { userId: string; name: string }) {
  const why = change ? await tickChange(change, done) : undefined
  return why ?? (task ? tickTask(task, done, who) : undefined)
}

/** Under a line: who does it, when, and the way to it. */
export function RealInfo({ k }: { k: string }) {
  const { change, gone } = useReal(k)
  const { nameOf } = usePeople()
  if (!changeId(k)) return <TaskInfo id={k} />
  if (gone) return <span className="bb-taskinfo">This change was deleted in Steamhub</span>
  if (!change) return <span className="bb-taskinfo">Steamhub change</span>
  const who = change.assignee_id
  return (
    <span className="bb-taskinfo">
      {who && <><Avatar id={who} name={nameOf(who) ?? ''} /><span>{firstName(nameOf(who))}</span></>}
      {change.group && <span dir="auto">{change.group.name}</span>}
      <Link to={changesPath(change.group_id)} aria-label="Open it in Changes" title="Open it in Changes">Change<Ic name="out" /></Link>
    </span>
  )
}

/** Under a line: who does it, when, and the way to it. */
export function TaskInfo({ id }: { id: string }) {
  const { task, owners, gone } = useTask(id)
  const { nameOf } = usePeople()
  if (gone) return <span className="bb-taskinfo">This task was deleted in Steamhub</span>
  if (!task) return <span className="bb-taskinfo">Steamhub task</span>
  const late = !!task.due_on && !isClosed(task.status) && task.due_on < todayIso()
  return (
    <span className="bb-taskinfo">
      {owners.map((o) => <Avatar key={o} id={o} name={nameOf(o) ?? ''} />)}
      {owners.length === 1 && <span>{firstName(nameOf(owners[0]))}</span>}
      {!['todo', 'done'].includes(task.status) && <span>{STATUS_WORD[task.status]}</span>}
      {task.due_on && <span className={late ? 'late' : undefined}>{dayLabel(task.due_on)}</span>}
      <Link to={`/calendar?task=${task.id}`} aria-label="Open the task in the Calendar" title="Open the task in the Calendar">Task<Ic name="out" /></Link>
    </span>
  )
}

/** Its words while the card is open. Saved a moment after typing stops. */
export function RealName({ k, text, onText, onKey, name }: { k: string; text: string; onText: (t: string) => void; onKey: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void; name: string }) {
  const { change, task, text: now } = useReal(k)
  const toast = useToast()
  const [typed, setTyped] = useState<string | null>(null)
  const last = useRef<string | null>(null)
  const save = useRef(() => {})
  save.current = () => {
    const words = last.current?.trim()
    if (!words || words === now) return
    last.current = null
    const c = changeId(k)
    const done = c ? updateChange(c, { text: words.slice(0, 500) }) : updateTask(k, { title: words })
    done.then((r) => {
      if (r.error) toast(r.error)
      refreshRow(c ? 'change' : 'task', c ?? k)
    })
  }
  useEffect(() => {
    if (typed === null) return
    const t = setTimeout(() => save.current(), 700)
    return () => clearTimeout(t)
  }, [typed])
  useEffect(() => () => save.current(), [])
  // A task from GitHub is named there
  if (!change && task?.source === 'github') return <span dir="auto">{task.title}</span>
  return <Field name={name} value={typed ?? now ?? text} label="To-do" onKey={onKey} onText={(t) => {
    const one = t.replace(/\n/g, ' ')
    last.current = one
    setTyped(one)
    onText(one)
  }} />
}

type Spot = 'change' | 'task'
const WHERE: [Spot, string][] = [['change', 'Changes'], ['task', 'Calendar']]

/** Putting a line where it belongs: a fix goes to a group's Changes, planned work to the Calendar. */
export function RealMaker({ store, id, line, onClose }: { store: Store; id: string; line: string; onClose: () => void }) {
  const { f } = useThing(store, id)
  const { userId, name } = useAuth()
  const { people } = usePeople()
  const toast = useToast()
  const [busy, run] = useBusy()
  const groups = useGroups()
  const [spot, setSpot] = useState<Spot>(() => (localStorage.getItem('beaverboard.spot') === 'task' ? 'task' : 'change'))
  const [group, setGroup] = useState(() => localStorage.getItem('beaverboard.group') ?? '')
  const [who, setWho] = useState<string[]>([])
  const [one, setOne] = useState('')
  const [due, setDue] = useState('')
  const [title, setTitle] = useState(String(f[`t:${line}`] ?? ''))
  const active = useMemo(() => people.filter((p) => !p.banned && !p.shared), [people])
  const chosen = groups?.find((g) => g.id === group)
  const lead = chosen?.lead_id ? firstName(people.find((p) => p.id === chosen.lead_id)?.name) : ''
  const go = () => run(async () => {
    const words = title.trim()
    const me = { userId: userId!, name: name ?? '' }
    if (!words) return toast(spot === 'task' ? 'Give the task a name' : 'Type what needs to change')
    if (!chosen) return toast('Choose a group')
    let k: string
    if (spot === 'task') {
      const r = await createTask({ group_id: chosen.id, title: words, due_on: due || null }, who, me)
      if (r.error) return toast(r.error)
      k = r.data!.id
    } else {
      const r = await addChanges(chosen, null, [words], me, { quiet: !!one })
      if (r.error) return toast(r.error)
      const c = r.data![0]
      k = CHANGE + c.id
      if (one) {
        const given = await updateChange(c.id, { assignee_id: one })
        if (given.error) toast(given.error)
        else void tellAssignee(given.data!, chosen, me)
      }
      refreshRow('changes', chosen.id)
    }
    localStorage.setItem('beaverboard.group', chosen.id)
    localStorage.setItem('beaverboard.spot', spot)
    store.change([{ id, kind: 'todo', f: { [`k:${line}`]: k, [`t:${line}`]: words } }])
    toast(spot === 'task' ? 'It’s a task in the Calendar now' : `It’s in ${chosen.name}’s Changes now`)
    onClose()
  })
  return (
    <Sheet open onClose={onClose} title="Where does it go?">
      <div className="form">
        <div className="picks picks--seg" role="radiogroup" aria-label="Where it goes">
          <Indicator />
          {WHERE.map(([w, word]) => <button key={w} type="button" className="pick" role="radio" aria-checked={spot === w} onClick={() => setSpot(w)}>{word}</button>)}
        </div>
        <p className="soft small">{spot === 'task' ? 'Planned work, with people and a day.' : 'A fix to the CAD, on that group’s Changes list.'}</p>
        <label className="ctl">
          <span className="ctl__name">{spot === 'task' ? 'Task' : 'What needs to change'}</span>
          <input className="field" dir="auto" value={title} maxLength={spot === 'task' ? 300 : 500} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="ctl">
          <span className="ctl__name">Group</span>
          <Select label="Group" placeholder={groups ? 'Choose a group' : 'Loading'} value={chosen?.id ?? ''} options={(groups ?? []).map((g) => ({ value: g.id, label: g.name }))} onChange={setGroup} />
        </div>
        {spot === 'change' ? (
          <div className="ctl">
            <span className="ctl__name">Who does it</span>
            <Select label="Who does it" value={one} options={[{ value: '', label: lead ? `The lead, ${lead}` : 'The lead' }, ...active.map((p) => ({ value: p.id, label: p.name }))]} onChange={setOne} />
          </div>
        ) : (
          <>
            <div className="ctl">
              <span className="ctl__name">Who does it</span>
              {who.length > 0 && (
                <ul className="bb-people-list">
                  {who.map((w) => {
                    const p = people.find((x) => x.id === w)
                    return <li key={w}><Avatar id={w} name={p?.name ?? ''} /><span className="strong" dir="auto">{p?.name}</span><button type="button" className="text-btn small" onClick={() => setWho(who.filter((x) => x !== w))}>Take off</button></li>
                  })}
                </ul>
              )}
              <Select label="Who does it" placeholder="Add someone" value="" options={active.filter((p) => !who.includes(p.id)).map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => v && setWho([...who, v])} />
            </div>
            <label className="ctl">
              <span className="ctl__name">Due</span>
              <input className="field" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
          </>
        )}
        <p className="soft small">The whole team can see it there, also when this board is private.</p>
        <button type="button" className="q-btn q-btn--main q-btn--wide" aria-busy={busy} onClick={go}>{spot === 'task' ? 'Make the task' : 'Add the change'}</button>
      </div>
    </Sheet>
  )
}
