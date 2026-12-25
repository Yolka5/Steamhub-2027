import { Navigate, useParams } from 'react-router-dom'
import { useGroupSeason } from '../../components/cal'
import { LoadError } from '../../components/ui'
import type { CalGroup } from '../../lib/cal'
import type { Robot, Subsystem } from '../../lib/mfg'
import { useCal } from '../../lib/useCal'
import { useRobots } from '../../lib/useMfg'

/**
 * The subsystem a group's changes show on: a project group's own subsystem, or a season
 * subsystem's number on the newest robot of that season (V2 over V1). Changes belong to the
 * group, so every version's page shows the same list.
 */
function subsystemOf(g: CalGroup, robots: Robot[], subs: Subsystem[]): Subsystem | null {
  if (g.kind === 'project') return subs.find((s) => s.id === g.subsystem_id) ?? null
  if (g.kind !== 'subsystem' || g.subsystem_number == null) return null
  const season = robots
    .filter((r) => r.season === g.season && r.version != null && !r.offseason && !r.archived)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
  for (const r of season) {
    const s = subs.find((x) => x.robot_id === r.id && x.number === g.subsystem_number)
    if (s) return s
  }
  return null
}

/** /changes/:id — a subsystem's changes live on its Robots page; CNC, Workshop and the rest on the Calendar group. */
export default function ChangesLink() {
  const { id = '' } = useParams()
  const season = useGroupSeason(id)
  const cal = useCal(season)
  const { robots, subs, loading, error, reload } = useRobots()
  if ((cal.error && !cal.groups.length) || (error && !robots.length)) return <LoadError onRetry={() => {
    cal.reload()
    reload()
  }} />
  if (cal.loading || loading) return <p className="soft page">Loading</p>
  const g = cal.groups.find((x) => x.id === id)
  const sub = g ? subsystemOf(g, robots, subs) : null
  return <Navigate replace to={sub ? `/manufacturing/s/${sub.id}?changes=1` : `/calendar/g/${id}?s=changes`} />
}
