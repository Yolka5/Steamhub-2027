import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import type { DeviceSettings } from '../../lib/pit/data'
import {
  checkProgress,
  eName,
  f1,
  fmtCD,
  hm,
  isHot,
  pct,
  QSTEPS,
  shortLabel,
  sideLbl,
  type BracketMatch,
  type Model,
  type PMatch,
  type Playoffs,
} from '../../lib/pit/model'
import type { PitStore } from '../../lib/pit/store'
import type { EventData } from '../../lib/pit/types'
import { Icon } from '../../components/Icon'

// The Pit's building blocks, shared by the pages and the pit TV.

export interface PitView {
  data: EventData
  M: Model
  store: PitStore
  device: DeviceSettings
  now: number
  me: { id: string | null; name: string }
  openMatch: (key: string) => void
  openTeam: (n: number) => void
}
export const PitViewCtx = createContext<PitView | null>(null)
export function useView() {
  const v = useContext(PitViewCtx)
  if (!v) throw new Error('useView outside the Pit')
  return v
}

/** Which source a number came from. */
export const Src = ({ children }: { children: ReactNode }) => <span className="pit-src">{children}</span>

export const pitOf = (v: PitView, n: number) => v.store.pits[n] ?? v.data.pits[n] ?? null

// ---------- Queue countdown ----------

/** Big MM:SS text, like "35:35", "1:02:30" or "--:--". */
export function Digits({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  return (
    <span className={`digits ${className}`} role="timer" aria-label={label}>
      {value}
    </span>
  )
}

const pad2 = (n: number) => String(n).padStart(2, '0')
/** 35:35 for minutes and seconds, 1:02:30 past an hour. */
export function clockText(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad2(m)}:${pad2(s % 60)}` : `${pad2(m)}:${pad2(s % 60)}`
}

/** Time to queue for our next match, as a big MM:SS countdown that turns orange when it's time. */
export function QueueClock({ m }: { m: PMatch }) {
  const { now, device } = useView()
  const st = m.nx?.status ?? ''
  if (isHot(m, now))
    return (
      <div className="qclock qclock--go">
        <span className="qclock__go">{/now queuing|on deck|on field/i.test(st) ? st : 'Queue now'}</span>
      </div>
    )
  if (!m.queue)
    return (
      <div className="qclock">
        <span className="qclock__label">Queue in</span>
        <Digits value="--:--" label="Match time isn't posted yet" />
        <span className="soft small">Match time isn't posted yet</span>
      </div>
    )
  const left = m.queue - now
  const soon = left < device.alertLead * 60000 || /soon/i.test(st)
  // The bar fills over the last 30 minutes before queue.
  const fill = Math.max(0, Math.min(1, 1 - left / (30 * 60000)))
  return (
    <div className={`qclock${soon ? ' qclock--soon' : ''}`}>
      <span className="qclock__label">Queue in</span>
      <Digits value={clockText(left)} label={`Queue in ${fmtCD(left)}`} />
      <span className="qclock__bar" aria-hidden="true">
        <i style={{ width: `${fill * 100}%` }} />
      </span>
    </div>
  )
}

/** Nexus: the four queue steps with their estimated times. */
export function QueueSteps({ m }: { m: PMatch }) {
  if (!m.nx || m.played) return null
  const t = m.nx.t ?? {}
  const cur = QSTEPS.findIndex(([l]) => l === m.nx!.status)
  return (
    <div className="qsteps">
      {QSTEPS.map(([l, k, off], i) => {
        const ts = t[k] ? t[k]! + off * 60000 : null
        return (
          <div key={l} className={`qs${i === cur ? ' qs--now' : i < cur ? ' qs--past' : ''}`}>
            <b>{l}</b>
            {ts ? `~${hm(ts)}` : '-'}
          </div>
        )
      })}
    </div>
  )
}

export function TeamTag({ n }: { n: number }) {
  const v = useView()
  const p = n !== v.M.T ? pitOf(v, n) : null
  const nm = v.data.teams[n]
  const e = v.data.sb.teams[n]?.epa
  return (
    <button type="button" className={`tt${n === v.M.T ? ' tt--us' : ''}`} onClick={() => v.openTeam(n)} title={`Team ${n}`}>
      <b className="num">{n || '?'}</b>
      <small>
        {nm ? nm : e != null ? `EPA ${f1(e)}` : ''}
        {p ? ` · pit ${p}` : ''}
      </small>
    </button>
  )
}

function PlayoffLine({ m }: { m: PMatch }) {
  const { M } = useView()
  const P = M.P
  if (!P || (m.level !== 'sf' && m.level !== 'f')) return null
  const ra = P.aNum(m.red)
  const ba = P.aNum(m.blue)
  const us = m.color === 'red' ? ra : ba
  const them = m.color === 'red' ? ba : ra
  const e = m.level === 'f' ? P.E.F : P.E[m.set]
  let warn: string
  let hot = false
  if (m.level === 'f') {
    const ow = (them && P.E.F.wins[them]) || 0
    const uw = (us && P.E.F.wins[us]) || 0
    hot = ow === 1
    warn = ow === 1 ? 'Elimination: lose this and the event is over' : uw === 1 ? "Win this and we're champions" : `Finals game ${m.num}`
  } else if (e?.elim) {
    hot = true
    warn = "Elimination match: lose and we're out"
  } else warn = 'Upper bracket: a loss drops us to the lower bracket'
  return (
    <div className={`poline${hot ? ' poline--hot' : ''}`}>
      <b>Alliance {us ?? '?'}</b> vs alliance {them ?? '?'} · {e?.round}
      <br />
      {warn}
    </div>
  )
}

export function NextCard() {
  const v = useView()
  const { M, store, now } = v
  const m = M.next
  if (!m) {
    const l = M.last
    return (
      <section className="pit-card next next--none">
        <span className="next__kicker">Next match</span>
        <div className="next__label">{M.ours.length ? 'No more matches scheduled' : "Schedule isn't posted yet"}</div>
        {l ? (
          <p className="soft small">
            Last: {l.label} <Result m={l} />
          </p>
        ) : (
          <p className="soft small">It shows up here as soon as the event posts it.</p>
        )}
      </section>
    )
  }
  const ck = checkProgress(m, store.checks, store.config.checklist)
  const bat = ck.battery ? store.batteries.find((b) => b.id === ck.battery) : null
  return (
    <section className={`pit-card next next--${m.color}`}>
      <div className="next__head">
        <div>
          <span className="next__kicker">Next match</span>
          <div className="next__label">{m.label}</div>
        </div>
        <span className={`bumper bumper--${m.color}`}>
          {m.color === 'red' ? 'Red' : 'Blue'} {m.station}
        </span>
      </div>
      <div className="next__clock">
        <QueueClock m={m} />
        <p className="soft small next__times">
          Match ~{hm(m.start)}, in <span className="num">{m.start ? fmtCD(m.start - now) : '-'}</span>
          {m.queue ? ` · queue ~${hm(m.queue)}` : ''} {m.nx ? <Src>Nexus</Src> : m.pred ? <Src>TBA estimate</Src> : null}
        </p>
      </div>
      <QueueSteps m={m} />
      <PlayoffLine m={m} />
      <div className={`alrow alrow--${m.color}`}>
        <span className="alrow__t">With</span>
        {m.allies.map((n) => (
          <TeamTag key={n} n={n} />
        ))}
      </div>
      <div className={`alrow alrow--${m.color === 'red' ? 'blue' : 'red'}`}>
        <span className="alrow__t">Against</span>
        {m.opps.map((n) => (
          <TeamTag key={n} n={n} />
        ))}
      </div>
      <div className="next__foot">
        {m.winProb != null && (
          <span>
            Win chance <b>{pct(m.winProb)}</b> <Src>Statbotics</Src>
          </span>
        )}
        <span className={ck.done ? 'is-ok' : ''}>
          Checklist <b>{ck.done ? 'Ready' : `${ck.n}/${ck.total}`}</b>
        </span>
        <span>
          Battery <b>{bat ? bat.name : 'not picked'}</b>
        </span>
      </div>
    </section>
  )
}

export function Result({ m }: { m: PMatch }) {
  if (!m.result) return null
  return (
    <span className={`res res--${m.result}`}>
      {m.result} {m.us}-{m.them}
    </span>
  )
}

export function MatchRow({ m }: { m: PMatch }) {
  const v = useView()
  const isNext = v.M.next?.key === m.key
  const st = m.nx?.status
  let right: ReactNode = null
  if (m.played && m.result) right = <Result m={m} />
  else if (m.played) right = <span className="soft small">Done</span>
  else if (st && /queuing|deck|field/i.test(st)) right = <span className={`pill ${/now|deck|field/i.test(st) ? 'pill--hot' : 'pill--soon'}`}>{st}</span>
  else if (m.winProb != null) right = <span className="soft small">{pct(m.winProb)}</span>
  const tag = (n: number) => (
    <b key={n} className={n === v.M.T ? 'is-us' : ''}>
      {n}
    </b>
  )
  return (
    <button type="button" className={`mrow mrow--${m.color ?? 'none'}${m.played ? ' mrow--done' : ''}${isNext ? ' mrow--next' : ''}`} onClick={() => v.openMatch(m.key)} aria-label={`${m.label} details`}>
      <span className="mrow__label">{shortLabel(m.label)}</span>
      <span className="mrow__time num">{hm(m.start)}</span>
      <span className="mrow__teams num">
        <span>
          <span className="soft">with </span>
          {m.allies.filter((n) => n !== v.M.T).map(tag)}
        </span>{' '}
        <span>
          <span className="soft">vs </span>
          {m.opps.map(tag)}
        </span>
      </span>
      <span className="mrow__res">
        {v.store.debriefs[m.key] && (
          <span className="soft" title="Debrief written">
            <Icon name="note" size={16} />
          </span>
        )}
        {right}
      </span>
    </button>
  )
}

export function Notices() {
  const { data, M, store } = useView()
  const min = M.delay != null ? Math.round(Math.abs(M.delay) / 60000) : 0
  const tr = M.delayTrend != null ? Math.round(M.delayTrend / 60000) : 0
  const failed = Object.entries(data.errors)
  return (
    <>
      {data.demo && (
        <p className="pit-note pit-note--warn">
          <b>Demo event.</b> Every team stat here is made up so you can try everything. Pick the real event in Settings and it goes live from The Blue Alliance,
          Statbotics and Nexus.
        </p>
      )}
      {store.local && (
        <p className="pit-note pit-note--warn">
          Team data stays on this device for now: the Pit's tables aren't on the server yet. Ticks, batteries and calls won't reach other phones until they are.
        </p>
      )}
      {failed.length > 0 && <p className="pit-note pit-note--bad">Couldn't refresh {failed.map(([k]) => k).join(' and ')}. Showing what came in last.</p>}
      {M.delay != null && Math.abs(M.delay) >= 3 * 60000 && (
        <p className="pit-note pit-note--warn">
          The field is running{' '}
          <b>
            {min} min {M.delay > 0 ? 'behind' : 'ahead of'}
          </b>{' '}
          schedule{tr >= 2 ? `, ${tr} min worse than an hour ago` : tr <= -2 ? `, catching up ${-tr} min in the last hour` : ''}. Queue times already include it.{' '}
          <Src>Nexus</Src>
        </p>
      )}
    </>
  )
}

export function News({ limit = 4 }: { limit?: number }) {
  const { data, now } = useView()
  const a = [...(data.nexus?.announcements ?? [])].sort((x, y) => y.t - x.t)
  if (!a.length) return null
  return (
    <section className="pit-card">
      <div className="pit-card__head">
        <h2 className="pit-h">From the field</h2>
        <Src>Nexus</Src>
      </div>
      <div className="news">
        {a.slice(0, limit).map((x) => (
          <div key={x.t + x.text} className={`news__item${now - x.t < 15 * 60000 ? ' news__item--fresh' : ''}`}>
            <time className="num">{hm(x.t)}</time>
            <span>{x.text}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** The rankings around us, scrolled so we sit in the middle. */
export function RankWindow() {
  const { data, M } = useView()
  const box = useRef<HTMLDivElement>(null)
  const R = data.rankings
  useEffect(() => {
    const b = box.current
    const us = b?.querySelector<HTMLElement>('.prw--us')
    if (b && us) b.scrollTop = us.offsetTop - (b.clientHeight - us.offsetHeight) / 2
  }, [M.myRank?.rank])
  if (!R || !R.rows.some((r) => r.team === M.T)) return null
  return (
    <div className="rwin" ref={box}>
      {R.rows.map((r) => (
        <div key={r.team} className={`prw${r.team === M.T ? ' prw--us' : ''}`}>
          <span className="prw__rank">#{r.rank}</span>
          <span className="prw__team">{r.team}</span>
          <span className="prw__name">{data.teams[r.team] ?? ''}</span>
          <span className="prw__rs">{Number(r.rs ?? 0).toFixed(R.rsPrec)}</span>
        </div>
      ))}
    </div>
  )
}

export function epaAverages(data: EventData) {
  const v = Object.values(data.sb.teams)
  const n = v.length || 1
  const avg = (k: 'auto' | 'teleop' | 'endgame') => v.reduce((s, x) => s + (x[k] || 0), 0) / n
  const max = (k: 'auto' | 'teleop' | 'endgame') => Math.max(1, ...v.map((x) => x[k] || 0))
  return { avg, max }
}

export function EpaBars({ n }: { n: number }) {
  const { data } = useView()
  const s = data.sb.teams[n]
  if (!s) return <p className="soft small">No Statbotics numbers for this team yet.</p>
  const { avg, max } = epaAverages(data)
  return (
    <>
      <div className="bars">
        {(
          [
            ['Auto', 'auto'],
            ['Teleop', 'teleop'],
            ['Endgame', 'endgame'],
          ] as const
        ).map(([l, k]) => (
          <div key={k} className="bar">
            <span>{l}</span>
            <span className="bar__track">
              <i style={{ width: `${(s[k] / max(k)) * 100}%` }} />
              <u style={{ left: `${(avg(k) / max(k)) * 100}%` }} />
            </span>
            <b className="num">{f1(s[k])}</b>
          </div>
        ))}
      </div>
      <p className="legend">
        <i />
        Event average
      </p>
    </>
  )
}

export function Spark({ vals }: { vals: number[] | undefined }) {
  if (!vals || vals.length < 2) return <p className="soft small">The trend shows after a couple of matches.</p>
  const W = 300
  const H = 64
  const lo = Math.min(...vals) * 0.9
  const hi = Math.max(...vals) * 1.05
  const x = (i: number) => (i / (vals.length - 1)) * W
  const y = (v: number) => H - 4 - ((v - lo) / (hi - lo || 1)) * (H - 8)
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <>
      <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <polygon className="spark__area" points={`0,${H} ${pts} ${W},${H}`} />
        <polyline className="spark__line" points={pts} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="spark__ends soft small num">
        <span>Start {f1(vals[0])}</span>
        <span>Now {f1(vals[vals.length - 1])}</span>
      </div>
    </>
  )
}

// ---------- Alliance selection and playoffs ----------

export function SelectionBoard({ tv = false }: { tv?: boolean }) {
  const v = useView()
  const { data, M } = v
  const T = M.T
  const A = data.alliances ?? []
  const R = data.rankings?.rows ?? []
  const picked = new Set(A.flatMap((a) => a.teams))
  const epa = (n: number) => data.sb.teams[n]?.epa
  const myRank = R.find((r) => r.team === T)?.rank
  const mine = A.find((a) => a.teams.includes(T))
  let status: ReactNode
  if (mine) status = <span className="is-ok">We're on alliance {mine.num}, {['captain', '1st pick', '2nd pick', '3rd pick', 'backup'][mine.teams.indexOf(T)] ?? 'pick'}</span>
  else if (myRank && myRank <= 8) status = <span className="is-warn">We're ranked #{myRank}, so a captain spot is likely</span>
  else status = <span>We're available{myRank ? `, ranked #${myRank}` : ''}, waiting to be picked</span>
  const seq: [number, number][] = []
  for (let i = 1; i <= 8; i++) seq.push([i, 0], [i, 1])
  for (let i = 8; i >= 1; i--) seq.push([i, 2])
  const cur = seq.find(([n, k]) => !A.find((a) => a.num === n)?.teams[k])
  const best = R.map((r) => r.team)
    .filter((n) => !picked.has(n))
    .map((n) => ({ n, e: epa(n), r: R.find((r) => r.team === n)?.rank }))
    .sort((a, b) => (b.e ?? -1) - (a.e ?? -1) || (a.r ?? 99) - (b.r ?? 99))
    .slice(0, tv ? 6 : 10)
  return (
    <section className="pit-card selboard">
      <div className="pit-card__head">
        <h2 className="pit-h">Alliance selection</h2>
        <Src>TBA</Src>
      </div>
      <p className="postate">{status}</p>
      <table className="ptable ptable--sel">
        <thead>
          <tr>
            <th />
            <th>Captain</th>
            <th>Pick 1</th>
            <th>Pick 2</th>
            <th>EPA</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 8 }, (_, i) => {
            const a = A.find((x) => x.num === i + 1) ?? { num: i + 1, teams: [] as number[] }
            const sum = a.teams.slice(0, 3).map(epa)
            const se = a.teams.length && sum.every((x) => x != null) ? (sum as number[]).reduce((x, y) => x + y, 0).toFixed(0) : ''
            return (
              <tr key={i} className={a.teams.includes(T) ? 'is-us' : ''}>
                <td className="strong">A{a.num}</td>
                {[0, 1, 2].map((k) => {
                  const tm = a.teams[k]
                  const now = cur && cur[0] === a.num && cur[1] === k
                  return (
                    <td key={k} className={now ? 'is-picking' : ''}>
                      {tm ? <b className={tm === T ? 'is-us' : ''}>{tm}</b> : now ? 'Picking…' : <span className="soft">-</span>}
                    </td>
                  )
                })}
                <td className="soft">{se}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h3 className="pit-sub">Best still available</h3>
      <div className="avail">
        {best.map((b) => (
          <button type="button" key={b.n} className={`avail__team${b.n === T ? ' avail__team--us' : ''}`} onClick={() => v.openTeam(b.n)}>
            <b className="num">{b.n}</b>
            {b.r && <small>#{b.r}</small>}
            {b.e != null && <small>EPA {b.e.toFixed(0)}</small>}
          </button>
        ))}
      </div>
    </section>
  )
}

export function PlayoffStatus({ P, tv = false }: { P: Playoffs; tv?: boolean }) {
  const st = P.st
  if (!P.our || !st) return <p className="soft">We're not on an alliance{P.started ? '' : ' yet'}.</p>
  const a = P.our
  const cls = { won: 'is-ok', out: 'is-bad', lower: 'is-warn', finals: 'is-ok', upper: '' }[st.state]
  const nx = st.nextE
  const opp = nx ? (nx.ra === a.num ? sideLbl(nx, 1) : sideLbl(nx, 0)) : null
  return (
    <div className="postatus">
      <div className={tv ? 'tv-big' : 'pobig'}>Alliance {a.num}</div>
      <p className="soft small">
        {a.teams.join(' · ')} · record {st.record}
      </p>
      <p className={`postate ${cls}`}>{st.text}</p>
      {nx && (
        <p className="small">
          Next: <b>{eName(nx)}</b> vs {opp}
          {nx.m ? ` · ~${hm(nx.m.start)}` : ''}
        </p>
      )}
      {st.path && (
        <p className="small">
          Win: {st.path.win ? eName(st.path.win) : '-'} · Lose: {st.path.lose ? eName(st.path.lose) : <b className="is-bad">out</b>}
        </p>
      )}
    </div>
  )
}

export function BracketBox({ e }: { e: BracketMatch }) {
  const v = useView()
  const P = v.M.P!
  const our = P.our?.num
  const isF = e.n === 'F'
  const side = (i: 0 | 1) => {
    const a = i ? e.ba : e.ra
    const won = isF ? P.E.F.champ != null && a === P.E.F.champ : e.winA != null && a === e.winA
    const lost = !isF && e.loseA != null && a === e.loseA
    const score = isF ? (a ? (P.E.F.wins[a] ?? 0) : '') : e.dec ? (i ? e.bs : e.rs) : ''
    return (
      <div className={`bs bs--${i ? 'blue' : 'red'}${a && a === our ? ' bs--us' : ''}${won ? ' bs--won' : ''}${lost ? ' bs--lost' : ''}`}>
        <b>{sideLbl(e, i)}</b>
        <span className="bs__teams">{a ? P.A[a - 1]?.teams.slice(0, 3).join(' ') : '-'}</span>
        <span className="bs__score">{score}</span>
      </div>
    )
  }
  const m = e.m
  const when = e.dec && !isF ? 'Done' : m ? (m.nx?.status && /queu|deck|field/i.test(m.nx.status) ? m.nx.status : hm(m.start)) : ''
  const cls = `bmx${e.ra === our || e.ba === our ? ' bmx--ours' : ''}${P.st?.nextE === e ? ' bmx--next' : ''}`
  const inner = (
    <>
      <span className="bmx__head">
        <b>{eName(e)}</b>
        {e.elim && !isF && <span className="elimtag">Elim</span>}
        <span className="soft">{when}</span>
      </span>
      {side(0)}
      {side(1)}
    </>
  )
  return m ? (
    <button type="button" className={cls} onClick={() => v.openMatch(m.key)}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  )
}

export function EventSummary() {
  const { M } = useView()
  const r = M.myRank
  const P = M.P
  const st = P?.st
  return (
    <section className="pit-card next next--none">
      <span className="next__kicker">Event complete</span>
      <div className="next__label">{st?.state === 'won' ? 'Event champions' : 'Thanks for a great event'}</div>
      <div className="next__foot">
        {r && (
          <>
            <span>
              Final rank <b>#{r.rank}</b>
            </span>
            <span>
              Quals{' '}
              <b>
                {r.w}-{r.l}-{r.t}
              </b>
            </span>
          </>
        )}
        {P?.our && st ? (
          <>
            <span>
              Alliance <b>{P.our.num}</b>
            </span>
            <span>
              Playoffs <b>{st.text}</b> ({st.record})
            </span>
          </>
        ) : (
          <span>Not on a playoff alliance</span>
        )}
      </div>
    </section>
  )
}

/** The event's stream. Twitch needs to know the page it's on. */
export function Stream() {
  const { data } = useView()
  const w = data.event.webcasts[0]
  if (!w) return <div className="stream stream--empty">No webcast posted yet</div>
  const src =
    w.type === 'twitch'
      ? `https://player.twitch.tv/?channel=${encodeURIComponent(w.channel)}&parent=${location.hostname}&muted=true`
      : w.type === 'youtube'
        ? `https://www.youtube.com/embed/${encodeURIComponent(w.channel)}?autoplay=1&mute=1`
        : null
  if (!src)
    return (
      <div className="stream stream--empty">
        <a href={w.channel} target="_blank" rel="noreferrer">
          Open the stream
        </a>
      </div>
    )
  return (
    <div className="stream">
      <iframe src={src} title="Event stream" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
    </div>
  )
}
