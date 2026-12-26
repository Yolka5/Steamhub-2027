import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Rolling, Unit } from '../../components/Odometer'
import { checkProgress, fmtCD, hm, isHot, shortLabel, type PMatch } from '../../lib/pit/model'
import { EventSummary, PlayoffLine, QueueSteps, pitOf, useView, type PitView } from './parts'
import { sparks } from '../../lab/sparks'
import { DebriefSheet } from './sheets'
import { EmptyBoard, Flaps } from '../../lab/Flaps'
import { tr } from '../../lib/i18n'

// The top of the Pit and of the pit TV (PIT.md): the one thing that matters right now, in the same
// big numerals as Kickoff on Home. It changes with the event, and only then does anything move.

export type MomentKind = 'wait' | 'go' | 'field' | 'after' | 'none'
const MIN = 60_000
/** How long a finished match stays on top, waiting for its debrief. */
const AFTER = 15 * MIN

export function momentOf(v: PitView): { kind: MomentKind; m: PMatch | null } {
  const { M, now, data, store } = v
  // On the demo event, ?moment=go shows that moment without waiting for it.
  const want = data.demo ? new URLSearchParams(window.location.search).get('moment') : null
  if (want === 'after' && M.last) return { kind: 'after', m: M.last }
  if ((want === 'go' || want === 'field' || want === 'wait') && M.next) return { kind: want, m: M.next }
  const n = M.next
  const l = M.last
  const hot = !!n && isHot(n, now)
  const soon = !!n?.queue && n.queue - now < 5 * MIN
  if (l?.result && l.actual && now - l.actual < AFTER && !store.debriefs[l.key] && !hot && !soon) return { kind: 'after', m: l }
  if (!n) return { kind: 'none', m: l }
  if (/on field/i.test(n.nx?.status ?? '') || (!n.nx && n.start != null && now >= n.start)) return { kind: 'field', m: n }
  return { kind: hot ? 'go' : 'wait', m: n }
}

const sideWord = (m: PMatch) => (m.color === 'red' ? 'Red' : 'Blue')

/** The two alliances as two solid bars, like the score on the stream. We are the white one. A tap opens the team. */
function Sides({ m }: { m: PMatch }) {
  const v = useView()
  const other = m.color === 'red' ? 'blue' : 'red'
  const row = (label: string, list: number[], color: string) => (
    <div className={`pit-side pit-side--${color}`}>
      <span className="pit-side__label">{label}</span>
      {list.map((n, i) => {
        const epa = v.data.sb.teams[n]?.epa
        const pit = pitOf(v, n)
        const us = n === v.M.T
        return (
          <button key={`${n}${i}`} type="button" className={`pit-team${us ? ' pit-team--us' : ''}`} title={v.data.teams[n] ?? `Team ${n}`} onClick={() => v.openTeam(n)}>
            <b className="num">{n || '?'}</b>
            {us ? (
              <span>Us</span>
            ) : (
              <span>
                {pit && <span>Pit {pit}</span>}
                {epa != null && <span>EPA {Math.round(epa)}</span>}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
  return (
    <div className="pit-sides">
      {row('With', m.allies, m.color ?? 'red')}
      {row('Against', m.opps, other)}
    </div>
  )
}

/** The band under what to do is our bumper: the colour it has to be, with our number on it. */
export const Bumper = ({ m, team }: { m: PMatch; team: number }) => (
  <p className={`pit-bumper pit-bumper--${m.color}`}>
    <b className="num">{team}</b>
    <span>{sideWord(m)} bumpers</span>
  </p>
)

/** The numbers people come for, big enough to read at a glance. */
function Facts({ list }: { list: [string, string][] }) {
  return (
    <dl className="pit-facts">
      {list.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="num">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Countdown({ ms }: { ms: number }) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  return (
    <div className="countdown__units" role="timer" aria-label={`Queue in ${fmtCD(ms)}`}>
      {d > 0 && <Unit value={d} label="Days" />}
      {(d > 0 || h > 0) && <Unit value={h} label={h === 1 ? 'Hour' : 'Hours'} />}
      <Unit value={Math.floor((s % 3600) / 60)} label="Minutes" />
      {d === 0 && <Unit value={s % 60} label="Seconds" />}
    </div>
  )
}

/**
 * The countdown to our next match, in the same place whatever is happening: to this match while we
 * wait or queue, and to the one after it once we're on the field or done.
 */
function NextIn({ kind, m }: { kind: MomentKind; m: PMatch }) {
  const { M, now } = useView()
  const same = kind === 'wait' || kind === 'go'
  const n = same ? m : M.ours.slice(M.ours.indexOf(m) + 1).find((x) => !x.played)
  if (!n?.start) return null
  return (
    <p className="pit-next">
      <span>{same ? 'Match in' : `Next match, ${shortLabel(n.label)}, in`}</span>
      <b className="num" role="timer">
        {fmtCD(n.start - now)}
      </b>
    </p>
  )
}

export function Moment({ tv = false }: { tv?: boolean }) {
  const v = useView()
  const { M, data, now, store } = v
  const [debrief, setDebrief] = useState<string | null>(null)
  const { kind, m } = momentOf(v)
  const forced = data.demo && new URLSearchParams(window.location.search).has('moment')
  // A win is worth a show, once for each match on each screen.
  const card = useRef<HTMLElement>(null)
  const wonKey = kind === 'after' && m?.result === 'W' ? m.key : null
  useEffect(() => {
    if (!wonKey || !card.current) return
    const seen = `pit-won-${wonKey}`
    if (sessionStorage.getItem(seen)) return
    const t = window.setTimeout(() => {
      const r = card.current?.getBoundingClientRect()
      if (!r) return
      sessionStorage.setItem(seen, '1')
      for (const at of [0.15, 0.5, 0.85]) sparks(r.left + r.width * at, Math.min(r.bottom, window.innerHeight) - 8, 45, { spread: 1.1, speed: 900 })
    }, 350)
    return () => window.clearTimeout(t)
  }, [wonKey])
  const box = (body: React.ReactNode, key: string, mood: string = kind) => (
    <section ref={card} className={`pit-now pit-now--${mood}${tv ? ' pit-now--tv' : ''}`}>
      <div className="pit-now__in" key={key}>
        {body}
      </div>
      <DebriefSheet matchKey={debrief} onClose={() => setDebrief(null)} />
    </section>
  )

  if (kind === 'none' || !m) {
    if (M.stage === 'done') return box(<EventSummary />, 'done')
    return box(
      <div className="pit-now__only">
        <h2 className="pit-now__title">{M.ours.length ? 'No more matches scheduled' : "Schedule isn't posted yet"}</h2>
        <p className="soft">{m ? `Last: ${m.label}, ${m.us}-${m.them}.` : 'The first match shows up here as soon as the event posts it.'}</p>
        {!M.all.length && <Teams />}
      </div>,
      'none',
    )
  }

  if (kind === 'after') {
    const r = M.myRank
    const won = m.result === 'W'
    return box(
      <>
        <div className="pit-now__do">
          <div className="pit-now__state">
            <Flaps className="pit-now__word">{won ? 'Won' : m.result === 'L' ? 'Lost' : 'Tied'}</Flaps>
            <span className="pit-now__sub">{m.label}</span>
            <NextIn kind={kind} m={m} />
          </div>
        </div>
        <div className="pit-now__match">
          <div className="pit-score" aria-label={`${m.us} to ${m.them}`}>
            <p className={`pit-score__side pit-score__side--${m.color}`}>
              <span>Us</span>
              <Rolling value={m.us ?? 0} digits={String(m.us ?? 0).length} />
            </p>
            <p className={`pit-score__side pit-score__side--${m.color === 'red' ? 'blue' : 'red'}`}>
              <span>Them</span>
              <Rolling value={m.them ?? 0} digits={String(m.them ?? 0).length} />
            </p>
          </div>
          <Facts
            list={[
              ...(r && data.rankings ? ([['Rank', `${r.rank} of ${data.rankings.rows.length}`], ['Record', `${r.w}-${r.l}-${r.t}`]] as [string, string][]) : []),
              ...(M.next ? ([['Next', shortLabel(M.next.label)], ...(M.next.queue ? [['Queue', hm(M.next.queue)]] : [])] as [string, string][]) : []),
            ]}
          />
          <button type="button" className="q-btn q-btn--main" onClick={() => setDebrief(m.key)}>
            Write the debrief
          </button>
        </div>
      </>,
      `after-${m.key}`,
      m.result === 'W' ? 'won' : 'lost',
    )
  }

  const ck = checkProgress(m, store.checks, store.config.checklist)
  const left = store.config.checklist.filter((_, i) => !ck.items[`c${i}`])
  // The TV's column is narrow: one thing by name, the rest as a number.
  const show = tv ? 1 : 2
  const late = M.delay != null && Math.abs(M.delay) >= 3 * MIN ? `The field runs ${Math.round(Math.abs(M.delay) / MIN)} min ${M.delay > 0 ? 'behind' : 'ahead'}, already counted in.` : ''
  const facts: [string, string][] = [
    ['Match', hm(m.start)],
    ...(m.nx ? [] : ([['Queue', hm(m.queue)]] as [string, string][])),
  ]
  const onDeck = /on deck/i.test(m.nx?.status ?? '')
  // On the left what to do, over the bumper colour. On the right the match and who is in it.
  return box(
    <>
      <div className="pit-now__do">
        <div className="pit-now__state">
          {kind === 'go' ? (
            <>
              <Flaps className="pit-now__word">{onDeck ? 'On deck' : 'Go to queue'}</Flaps>
              <span className="pit-now__sub">
                {ck.done ? 'The robot is ready.' : ck.n ? `Still to tick: ${left.slice(0, show).map((x) => tr(x)).join(', ')}${left.length > show ? `, ${left.length - show} more` : ''}` : 'Nothing is ticked on the checklist yet.'}
              </span>
            </>
          ) : kind === 'field' ? (
            <>
              <Flaps className="pit-now__word">On the field</Flaps>
              <span className="pit-now__sub">The score shows here when it's posted.</span>
            </>
          ) : m.queue ? (
            <>
              <EmptyBoard />
              <span className="pit-now__sub">Queue in</span>
              {/* Only ?moment=wait on the demo event gets here after queue time: count down from 20 minutes. */}
              <Countdown ms={m.queue > now ? m.queue - now : 20 * MIN - ((now - m.queue) % (20 * MIN))} />
              {late && <span className="pit-now__late">{late}</span>}
            </>
          ) : (
            <>
              <Flaps className="pit-now__word">Next up</Flaps>
              <span className="pit-now__sub">The match time isn't posted yet.</span>
            </>
          )}
          <NextIn kind={kind} m={m} />
        </div>
        <Bumper m={m} team={M.T} />
      </div>
      <div className="pit-now__match">
        <div className="pit-now__head">
          <h2 className="pit-now__title">
            <button type="button" className="linkish" onClick={() => v.openMatch(m.key)}>
              {m.label}
            </button>
            <span className={`is-${m.color}`}>
              {sideWord(m)} {m.station}
            </span>
          </h2>
          <Facts list={facts} />
        </div>
        <Sides m={m} />
        <QueueSteps m={m} at={forced ? { wait: 0, go: 1, field: 3 }[kind as 'wait' | 'go' | 'field'] : undefined} />
        <PlayoffLine m={m} />
      </div>
    </>,
    `${kind}-${m.key}`,
  )
}

/** How much of the checklist is ticked, as a ring that fills and turns green. */
export function Ring({ n, total, size = 52 }: { n: number; total: number; size?: number }) {
  const done = total > 0 && n >= total
  return (
    <span className={`pit-ring${done ? ' pit-ring--done' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15.9" />
        {n > 0 && <circle className="pit-ring__on" cx="18" cy="18" r="15.9" pathLength={100} strokeDasharray={`${(n / (total || 1)) * 100} 100`} />}
      </svg>
      {done ? <Icon name="check" size={Math.round(size * 0.45)} /> : <b className="num">{n}</b>}
    </span>
  )
}

/** A battery that is full, half or empty. */
export const BatteryMark = ({ level }: { level: 'full' | 'half' | 'empty' }) => (
  <span className={`pit-batt pit-batt--${level}`} aria-hidden="true">
    <i />
  </span>
)

/** Three cards under the moment: is the robot ready, which battery, who to visit. */
export function PitLines() {
  const v = useView()
  const { M, store } = v
  const m = M.next
  if (!m) return null
  const ck = checkProgress(m, store.checks, store.config.checklist)
  const bat = ck.battery ? store.batteries.find((b) => b.id === ck.battery) : null
  const ready = store.batteries.filter((b) => b.status === 'ready' && b.id !== bat?.id).length
  const visit = m.allies.filter((n) => n !== M.T)
  return (
    <nav className="pit-lines" aria-label={`Before ${m.label}`}>
      <Link to="/pit/robot" className={`pit-line${ck.done ? ' pit-line--ok' : ''}`}>
        <Ring n={ck.n} total={ck.total} />
        <span className="pit-line__text">
          <span>Checklist</span>
          <b>{ck.done ? 'Ready' : `${ck.n} of ${ck.total}`}</b>
        </span>
      </Link>
      <Link to="/pit/batteries" className={`pit-line${bat ? ' pit-line--ok' : ' pit-line--warn'}`}>
        <BatteryMark level={bat ? 'full' : ready ? 'half' : 'empty'} />
        <span className="pit-line__text">
          <span>{ready ? `${ready} ${bat ? 'more ' : ''}ready` : 'Battery'}</span>
          <b>{bat ? bat.name : 'Not picked'}</b>
        </span>
      </Link>
      <Link to="/pit/pits" className="pit-line pit-line--visit">
        <span className="pit-line__text">
          <span>Visit our partners</span>
          <span className="pit-line__pits num">
            {visit.map((n) => (
              <span key={n}>
                {pitOf(v, n) && <i className={`ppit ppit--${m.color}`}>{pitOf(v, n)}</i>}
                <b>{n}</b>
              </span>
            ))}
          </span>
        </span>
      </Link>
    </nav>
  )
}

/** Weeks before the event: who's coming, since there's nothing else to show yet. */
function Teams() {
  const { data, M } = useView()
  const list = Object.entries(data.teams)
  if (!list.length) return null
  return (
    <>
      <h3 className="pit-teams__head">{list.length} teams are coming</h3>
      <ul className="pit-teams">
        {list.map(([no, name]) => (
          <li key={no} className={Number(no) === M.T ? 'is-us' : undefined}>
            <b className="num">{no}</b> <span dir="auto">{name}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
