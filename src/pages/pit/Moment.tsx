import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Unit } from '../../components/Odometer'
import { checkProgress, fmtCD, hm, isHot, pct, shortLabel, type PMatch } from '../../lib/pit/model'
import { EventSummary, PlayoffLine, QueueSteps, pitOf, useView, type PitView } from './parts'
import { DebriefSheet } from './sheets'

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

/** With and against: solid blocks in the alliance's colour, with EPA and pit. A tap opens the team. */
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
            <span>{us ? 'Us' : [epa != null && `EPA ${Math.round(epa)}`, pit && `Pit ${pit}`].filter(Boolean).join(' · ')}</span>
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

export function Moment({ tv = false }: { tv?: boolean }) {
  const v = useView()
  const { M, data, now, store } = v
  const [debrief, setDebrief] = useState<string | null>(null)
  const { kind, m } = momentOf(v)
  const box = (body: React.ReactNode, key: string) => (
    <section className={`countdown pit-now pit-now--${kind}${tv ? ' pit-now--tv' : ''}`}>
      <div className="pit-now__in" key={key}>
        {body}
      </div>
      <DebriefSheet matchKey={debrief} onClose={() => setDebrief(null)} />
    </section>
  )

  if (kind === 'none' || !m) {
    if (M.stage === 'done') return box(<EventSummary />, 'done')
    return box(
      <div className="countdown__info pit-now__only">
        <h2 className="countdown__title">{M.ours.length ? 'No more matches scheduled' : "Schedule isn't posted yet"}</h2>
        <p className="soft">{m ? `Last: ${m.label}, ${m.us}-${m.them}.` : 'The first match shows up here as soon as the event posts it.'}</p>
      </div>,
      'none',
    )
  }

  if (kind === 'after') {
    const r = M.myRank
    const won = m.result === 'W'
    return box(
      <>
        <div className="countdown__units" aria-label={`${m.us} to ${m.them}`}>
          <Unit value={m.us ?? 0} label="Us" digits={String(m.us ?? 0).length} />
          <Unit value={m.them ?? 0} label="Them" digits={String(m.them ?? 0).length} />
        </div>
        <div className="countdown__info">
          <h2 className="countdown__title">
            {won ? 'Won' : m.result === 'L' ? 'Lost' : 'Tied'} {m.label}
          </h2>
          <p>
            {r && data.rankings ? `We're ranked ${r.rank} of ${data.rankings.rows.length}, ${r.w}-${r.l}-${r.t}. ` : ''}
            {M.next ? `Next is ${M.next.label}${M.next.queue ? `, queue at ${hm(M.next.queue)}` : ''}.` : ''}
          </p>
          <button type="button" className="q-btn q-btn--main" onClick={() => setDebrief(m.key)}>
            Write the debrief
          </button>
        </div>
      </>,
      `after-${m.key}`,
    )
  }

  const ck = checkProgress(m, store.checks, store.config.checklist)
  const left = store.config.checklist.filter((_, i) => !ck.items[`c${i}`])
  const late = M.delay != null && Math.abs(M.delay) >= 3 * MIN ? `The field runs ${Math.round(Math.abs(M.delay) / MIN)} min ${M.delay > 0 ? 'behind' : 'ahead'}, already counted in.` : ''
  const facts: [string, string][] = [
    ['Queue', hm(m.queue)],
    ['Match', hm(m.start)],
    ...(m.winProb != null ? ([['To win', pct(m.winProb)]] as [string, string][]) : []),
  ]
  const title = (
    <h2 className="countdown__title">
      <button type="button" className="linkish" onClick={() => v.openMatch(m.key)}>
        {m.label}
      </button>
      <span className={`pit-now__side is-${m.color}`}>
        {sideWord(m)} {m.station}
      </span>
    </h2>
  )

  // The same three parts every time: what to do, the match, and who is in it.
  const what =
    kind === 'go' ? (
      <div className="pit-now__go">
        <span className="pit-now__word">{/on deck/i.test(m.nx?.status ?? '') ? 'On deck' : 'Go to queue'}</span>
        <span className={`pit-now__bumpers pit-now__bumpers--${m.color}`}>{sideWord(m)} bumpers</span>
      </div>
    ) : kind === 'field' ? (
      <div className="pit-now__go">
        <span className="pit-now__word pit-now__word--ink">On the field</span>
        <span>The score shows here when it's posted.</span>
      </div>
    ) : m.queue ? (
      <div className="pit-now__clock">
        <span className="pit-now__label">Queue in</span>
        {/* Only ?moment=wait on the demo event gets here after queue time: count down from 20 minutes. */}
        <Countdown ms={m.queue > now ? m.queue - now : 20 * MIN - ((now - m.queue) % (20 * MIN))} />
      </div>
    ) : (
      <div className="pit-now__go">
        <span className="pit-now__word pit-now__word--ink">Next up</span>
        <span>The match time isn't posted yet.</span>
      </div>
    )
  return box(
    <>
      {what}
      <div className="countdown__info">
        {title}
        <Facts list={facts} />
        {late && kind === 'wait' && <p>{late}</p>}
        {kind === 'go' && <p>{ck.done ? 'The robot is ready.' : `Not ticked yet: ${left.slice(0, 2).join(' · ')}${left.length > 2 ? ` · ${left.length - 2} more` : ''}`}</p>}
      </div>
      <div className="pit-now__wide">
        <Sides m={m} />
        <QueueSteps m={m} />
        <PlayoffLine m={m} />
      </div>
    </>,
    `${kind}-${m.key}`,
  )
}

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
      <Link to="/pit/robot" className="pit-line">
        <span>Robot for {shortLabel(m.label)}</span>
        <b className={ck.done ? 'is-ok' : ''}>{ck.done ? 'Ready' : `${ck.n} of ${ck.total} ticked`}</b>
      </Link>
      <Link to="/pit/batteries" className="pit-line">
        <span>Battery, {ready ? `${ready} ${bat ? 'more ' : ''}ready` : 'none ready'}</span>
        <b className={bat ? '' : 'is-warn'}>{bat ? bat.name : 'Not picked'}</b>
      </Link>
      <Link to="/pit/pits" className="pit-line">
        <span>Visit our partners</span>
        <b className="num">{visit.map((n) => (pitOf(v, n) ? `${n} in ${pitOf(v, n)}` : n)).join(', ')}</b>
      </Link>
    </nav>
  )
}
