import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ProgressBar, TaskRow, useCalSeason } from './cal'
import { TaskSheetHost } from './TaskSheet'
import { currentPhase, isoDay, taskOrder, isClosed } from '../lib/cal'
import { DatePill, StatusPill } from './CalPhase'
import { ChangesPanel } from './Changes'
import { useLinked } from '../lib/calLinked'
import { useCal } from '../lib/useCal'
import { usePeople } from '../lib/useMfg'

// On a subsystem's Manufacturing page: its Changes (the main place for them), then its Calendar
// phases and open tasks, short.

/** A season subsystem by its number, or an off-season project's subsystem by its id. */
export function SubsystemCalendar({ season, number, projectSub }: { season: number; number: number; projectSub?: string }) {
  const current = useCalSeason()
  // Changes are there in every season. The Calendar's own pages only open this season's groups.
  const cal = useCal(season)
  const linked = useLinked(current === season ? season : null, cal)
  const { nameOf } = usePeople()
  const g = cal.loading ? null : cal.groups.find((x) => (projectSub ? x.kind === 'project' && x.subsystem_id === projectSub : x.kind === 'subsystem' && x.subsystem_number === number))
  // A link to the changes (the lead's notification, Home, Ctrl K) lands on them.
  const [params] = useSearchParams()
  const toChanges = params.has('changes') && !!g
  useEffect(() => {
    if (toChanges && g) document.getElementById(`changes-${g.id}`)?.scrollIntoView({ block: 'start' })
  }, [toChanges, g?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null
  const phases = cal.phases.filter((p) => p.group_id === g.id).sort((a, b) => a.sort - b.sort)
  const cur = currentPhase(cal.phases, g.id)
  const open = cal.tasks.filter((t) => t.group_id === g.id && !t.parent_id && !isClosed(t.status)).sort(taskOrder)

  return (
    <>
    <ChangesPanel group={g} cal={cal} />
    {current === season && (
    <section className="section sub-cal">
      <div className="your-tasks__head">
        <h2 className="section__title">Calendar</h2>
        <Link to={`/calendar/g/${g.id}`} className="soft small">
          Phases, tasks and updates
        </Link>
      </div>
      {phases.length > 0 && (
        <ol className="sub-cal__phases">
          {phases.map((p) => (
            <li key={p.id} data-done={p.status === 'done' || undefined} data-current={p.id === cur?.id || undefined}>
              <span className="strong small">{p.name}</span>
              <ProgressBar p={linked.get(p.id)} />
              <StatusPill status={p.status} startsOn={p.starts_on} />
              <DatePill start={p.starts_on} end={p.ends_on} status={p.status} doneDay={p.done_at ? isoDay(new Date(p.done_at)) : null} />
            </li>
          ))}
        </ol>
      )}
      {open.length > 0 ? (
        <ul className="rows cal-rows">
          {open.slice(0, 8).map((t) => (
            <TaskRow key={t.id} task={t} cal={cal} nameOf={nameOf} />
          ))}
        </ul>
      ) : (
        <p className="soft small">No open tasks.</p>
      )}
    </section>
    )}
    <TaskSheetHost cal={cal} />
    </>
  )
}
