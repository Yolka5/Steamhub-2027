import { Link } from 'react-router-dom'
import { useCalSeason } from './cal'
import { Icon } from './Icon'
import { dayLabel, daysBetween, todayIso, type CalGroup, type Phase } from '../lib/cal'
import { partName, partNo, type Robot, type Subsystem } from '../lib/mfg'
import { outlook, usePaceParts, type Outlook as Look } from '../lib/pace'
import { useCal } from '../lib/useCal'
import { count } from '../lib/words'

// "Will we make it?" (src/lib/pace.ts): on the robot's page a line per subsystem on one time scale,
// on a subsystem's page only its own. Colour first: green on time, red late, grey can't say.

/** The end of the subsystem's Manufacturing phase on this robot. */
function plannedEnd(sub: Subsystem, robot: Robot, groups: CalGroup[], phases: Phase[]) {
  const g = groups.find((x) => (robot.offseason ? x.kind === 'project' && x.subsystem_id === sub.id : x.kind === 'subsystem' && x.subsystem_number === sub.number))
  if (!g) return null
  const mine = phases.filter((p) => p.group_id === g.id && p.kind === 'manufacturing')
  return (mine.find((p) => p.robot_id === robot.id) ?? mine.find((p) => !p.robot_id))?.ends_on ?? null
}

const gap = (days: number) => (days >= 14 ? count(Math.round(days / 7), 'week') : count(days, 'day'))

const TONE: Record<Look['state'], string> = { done: 'good', early: 'good', late: 'bad', noplan: 'plain', unknown: 'plain' }

function verdict(o: Look) {
  if (o.state === 'done') return o.toBuy ? `Made, ${o.toBuy} bought to come` : 'Every part is made'
  if (o.state === 'unknown') return 'Too early to say'
  if (o.state === 'late') return `${gap(o.off!)} late`
  if (o.state === 'early') return o.off === 0 ? 'Just in time' : `${gap(-o.off!)} early`
  return dayLabel(o.day!)
}

function Holds({ o }: { o: Look }) {
  if (!o.holds) return o.inCad ? <>{count(o.inCad, 'part')} not released yet</> : null
  return (
    <>
      <Link to={`/manufacturing/p/${o.holds.part.id}`} className="look__part">
        <b className="num">{partNo(o.holds.part)}</b> {partName(o.holds.part)}
      </Link>
      <span className="soft">{o.holds.why}</span>
    </>
  )
}

export function Outlook({ robot, subs, only }: { robot: Robot; subs: Subsystem[]; only?: string }) {
  const season = useCalSeason()
  const cal = useCal(season === robot.season ? season : null)
  const parts = usePaceParts(subs.map((s) => s.id))
  if (!parts || robot.archived) return null
  // The verdict waits for the plan, so it never says one thing and then another.
  if (season == null || (season === robot.season && cal.loading)) return null

  const rows = subs
    .filter((s) => !s.assembled && (!only || s.id === only))
    .map((s) => ({ s, o: outlook(parts.filter((p) => p.subsystem_id === s.id), parts, plannedEnd(s, robot, cal.groups, cal.phases)) }))
    .filter((r): r is { s: Subsystem; o: Look } => !!r.o)
  if (!rows.length) return null

  const today = todayIso()
  const ends = rows.flatMap(({ o }) => [o.day, o.state === 'done' ? null : o.planned]).filter((d): d is string => !!d && d > today)
  const span = Math.max(1, ...ends.map((d) => daysBetween(today, d)))
  const at = (d: string) => `${Math.min(100, Math.max(0, (daysBetween(today, d) / span) * 100))}%`

  const late = rows.filter((r) => r.o.state === 'late').sort((a, b) => b.o.off! - a.o.off!)
  const known = rows.filter((r) => r.o.state !== 'unknown' && r.o.state !== 'noplan')
  const head = late.length
    ? late.length === 1
      ? `Not at this pace: ${late[0].s.name} is late`
      : `Not at this pace: ${late.length} subsystems are late`
    : known.length === rows.length
      ? 'Yes, at this pace'
      : known.length
        ? 'So far, yes'
        : 'Too early to say'

  return (
    <section className="look" data-tone={late.length ? 'bad' : known.length ? 'good' : 'plain'}>
      <div className="look__head">
        <h2 className="section__title">Will we make it?</h2>
        {!only && <p className="look__answer">{head}</p>}
      </div>
      <ul className="look__rows">
        {rows.map(({ s, o }) => (
          <li key={s.id} className="look__row" data-tone={TONE[o.state]}>
            <span className="look__mark" aria-hidden="true">
              <Icon name={o.state === 'late' ? 'clock' : TONE[o.state] === 'good' ? 'check' : 'more'} size={18} />
            </span>
            <span className="look__name">
              {only ? null : (
                <Link to={`/manufacturing/s/${s.id}`}>
                  <span className="num">{s.number}</span> {s.name}
                </Link>
              )}
              <b className="look__verdict">{verdict(o)}</b>
            </span>
            {o.day && (
              <span className="look__track" aria-hidden="true">
                <i className="look__fill" style={{ width: at(o.day) }} />
                {o.planned && o.planned > today && <i className="look__plan" style={{ insetInlineStart: at(o.planned) }} />}
              </span>
            )}
            <span className="look__facts num">
              {o.left > 0 && <span>{count(o.left, 'part')} left</span>}
              {o.day && <span>done about {dayLabel(o.day)}</span>}
              {o.planned && o.state !== 'done' && <span>planned {dayLabel(o.planned)}</span>}
            </span>
            {o.left > 0 && (o.holds || o.inCad > 0) && (
              <span className="look__holds">
                <Holds o={o} />
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="look__how soft small">From the parts finished in the last two weeks. The line on the bar is the planned end of Manufacturing in the Calendar.</p>
    </section>
  )
}
