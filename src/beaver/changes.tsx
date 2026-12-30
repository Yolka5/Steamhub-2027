import { useEffect, useRef, useState } from 'react'
import { useToast } from '../components/ui'
import { useAuth } from '../lib/auth'
import type { CalGroup, Task } from '../lib/cal'
import { addChanges, tellLead, type Change } from '../lib/changes'
import { supabase } from '../lib/supabase'
import { refreshRow } from './hub'
import { tickReal } from './tasks'

const SHOWN = 8

/** A group's Changes list on a board: tick them and add to them, as on its Robots page. */
export function ChangesList({ group, open }: { group: CalGroup; open: Change[] }) {
  const { userId, name } = useAuth()
  const toast = useToast()
  const [text, setText] = useState('')
  const [all, setAll] = useState(false)
  // One ticked here stays, struck through, so a wrong press can be taken back
  const [ticked, setTicked] = useState<ReadonlyMap<string, Change>>(new Map())
  const who = { userId: userId ?? '', name: name ?? '' }
  const list = [...open, ...[...ticked.values()].filter((c) => !open.some((o) => o.id === c.id))].sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at))
  const shown = all ? list : list.slice(0, SHOWN)

  // The lead hears once for a run of them, as in Changes
  const run = useRef({ n: 0, timer: 0, tell: () => {} })
  run.current.tell = () => {
    clearTimeout(run.current.timer)
    if (run.current.n) void tellLead(group, run.current.n, who)
    run.current.n = 0
  }
  useEffect(() => {
    const r = run.current
    return () => r.tell()
  }, [])

  const keep = (c: Change, on: boolean) => setTicked((t) => {
    const next = new Map(t)
    if (on) next.set(c.id, c)
    else next.delete(c.id)
    return next
  })
  const tick = async (c: Change, done: boolean) => {
    keep(c, done)
    let task: Task | null = null
    if (c.task_id) task = (await supabase.from('tasks').select('*').eq('id', c.task_id).maybeSingle()).data as Task | null
    const why = await tickReal({ change: { ...c, group }, task }, done, who)
    refreshRow('changes', group.id)
    if (!why) return
    keep(c, !done)
    toast(why)
  }
  const add = async () => {
    const line = text.trim()
    if (!line) return
    setText('')
    const r = await addChanges(group, null, [line], who, { quiet: true })
    if (r.error) {
      setText((now) => now || line)
      return toast(r.error)
    }
    run.current.n++
    clearTimeout(run.current.timer)
    run.current.timer = window.setTimeout(() => run.current.tell(), 60_000)
    refreshRow('changes', group.id)
  }
  return (
    <div className="bb-chg">
      <ul>
        {shown.map((c) => {
          // Opened again somewhere else since
          const done = ticked.has(c.id) && c.updated_at <= ticked.get(c.id)!.updated_at
          return (
            <li key={c.id} className={done ? 'done' : undefined}>
              <button type="button" className="bb-tick" role="checkbox" aria-checked={done} aria-label={c.text} onClick={() => tick(c, !done)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </button>
              <span dir="auto">{c.text}</span>
            </li>
          )
        })}
      </ul>
      {list.length > shown.length && <button type="button" className="bb-more" onClick={() => setAll(true)}>{list.length - shown.length} more</button>}
      <input dir="auto" value={text} maxLength={500} placeholder="What needs to change?" aria-label="What needs to change?" enterKeyHint="done" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Enter') void add()
        else e.currentTarget.blur()
      }} />
    </div>
  )
}
