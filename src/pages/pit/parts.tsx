import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { DeviceSettings } from '../../lib/pit/data'
import {
  eName,
  f1,
  hm,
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
import { reducedMotion } from '../../lib/motion'
import { useStops } from '../../lab/Flaps'
import { tr } from '../../lib/i18n'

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

/** Nexus's four steps in words short enough for four across a phone. */
const STOP = ['Get ready', 'Queue', 'On deck', 'On field']

/** Nexus: the four queue steps as stops on a line, with their estimated times. `at` is only for the demo's ?moment=. */
export function QueueSteps({ m, at }: { m: PMatch; at?: number }) {
  const cur = at ?? QSTEPS.findIndex(([l]) => l === m.nx?.status)
  const line = useStops(m.key, cur)
  if (!m.nx || m.played) return null
  const t = m.nx.t ?? {}
  return (
    <ol ref={line} className="qsteps">
      {QSTEPS.map(([l, k, off], i) => {
        const ts = t[k] ? t[k]! + off * 60000 : null
        return (
          <li key={l} className={`qs${i === cur ? ' qs--now' : i < cur ? ' qs--past' : ''}`} aria-current={i === cur ? 'step' : undefined}>
            <b>{tr(STOP[i])}</b>
            <span className="num">{ts ? hm(ts) : '-'}</span>
          </li>
        )
      })}
    </ol>
  )
}

export function PlayoffLine({ m }: { m: PMatch }) {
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
  else if (st && /queuing|deck|field/i.test(st)) right = <span className={`pill ${/now|deck|field/i.test(st) ? 'pill--hot' : 'pill--soon'}`}>{tr(st)}</span>
  const tag = (n: number) => (
    <b key={n} className={n === v.M.T ? 'is-us' : ''}>
      {n}
    </b>
  )
  return (
    <button
      type="button"
      className={`mrow${m.played ? ' mrow--done' : ''}${isNext ? ' mrow--next' : ''}`}
      aria-current={isNext || undefined}
      onClick={() => v.openMatch(m.key)}
      aria-label={`${m.label} details`}
    >
      <span className={`mrow__tile mrow__tile--${m.color}`}>
        <b>{shortLabel(m.label)}</b>
        <span>
          {m.color === 'red' ? 'Red' : 'Blue'} {m.station}
        </span>
      </span>
      <span className="mrow__time num">{hm(m.start)}</span>
      <span className="mrow__teams num">
        <span className={`is-${m.color}`}>
          <i>With</i>
          {m.allies.filter((n) => n !== v.M.T).map(tag)}
        </span>
        <span className={m.color === 'red' ? 'is-blue' : 'is-red'}>
          <i>Against</i>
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

/** Only when something is wrong; the field's delay is part of the moment on top. */
export function Notices() {
  const { data } = useView()
  // Weeks before an event Nexus and Statbotics don't have it yet. That's normal, not a failure.
  const failed = Object.keys(data.errors).filter((k) => data.matches.length || !/Nexus|Statbotics/.test(k))
  return failed.length ? <p className="pit-note pit-note--bad">Couldn't refresh {failed.join(' and ')}. Showing what came in last.</p> : null
}

/** Is the event being played now, so its stream is worth the space? Nobody posts whether a stream is on. */
export function streamLive({ data, M, now }: Pick<PitView, 'data' | 'M' | 'now'>) {
  return !data.demo && data.event.webcasts.length > 0 && M.all.some((m) => m.start != null && Math.abs(m.start - now) < 45 * 60000)
}

/** Where every number came from, once, at the bottom. */
export function Sources() {
  const { data } = useView()
  if (data.demo) return <p className="soft small pit-updated">Made-up teams and numbers. Pick the real event in Settings.</p>
  return (
    <p className="soft small pit-updated">
      Matches and rankings from The Blue Alliance at {hm(data.updated.tba)}
      {data.updated.nexus ? `, queue from Nexus at ${hm(data.updated.nexus)}` : ''}
      {data.updated.sb ? `, win chances from Statbotics at ${hm(data.updated.sb)}` : ''}.
    </p>
  )
}

export function News({ limit = 4 }: { limit?: number }) {
  const { data, now } = useView()
  const a = [...(data.nexus?.announcements ?? [])].sort((x, y) => y.t - x.t)
  if (!a.length) return null
  return (
    <section className="pit-card">
      <h2 className="pit-h">From the field</h2>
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

/** Five rows of the rankings with us in the middle (or as close as the table allows). */
export function RankWindow() {
  const { data, M } = useView()
  const R = data.rankings
  const i = R ? R.rows.findIndex((r) => r.team === M.T) : -1
  if (!R || i < 0) return null
  const from = Math.max(0, Math.min(i - 2, R.rows.length - 5))
  return (
    <div className="rwin">
      {R.rows.slice(from, from + 5).map((r) => (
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

/** How long after the last scroll the TV's ranking goes back to us. */
const BACK_MS = 4000

/** The whole ranking on the pit TV, five teams at a time with us in the middle. Scroll it to look around. */
export function RankScroll() {
  const { data, M } = useView()
  const box = useRef<HTMLDivElement>(null)
  const R = data.rankings
  const rank = M.myRank?.rank
  useEffect(() => {
    const el = box.current
    if (!el) return
    let t = 0
    const home = (smooth: boolean) => {
      const us = el.querySelector<HTMLElement>('.prw--us')
      if (us) el.scrollTo({ top: us.offsetTop - (el.clientHeight - us.offsetHeight) / 2, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' })
    }
    // Every scroll starts the wait again, so it never moves under someone's finger or wheel.
    const wait = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => (held ? wait() : home(true)), BACK_MS)
    }
    let held = false
    const down = () => (held = true)
    const up = () => (held = false)
    home(false)
    const ro = new ResizeObserver(() => home(false))
    ro.observe(el)
    el.addEventListener('scroll', wait, { passive: true })
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.clearTimeout(t)
      ro.disconnect()
      el.removeEventListener('scroll', wait)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [rank, R?.rows.length])
  if (!R || rank == null) return null
  return (
    <div className="rscroll" ref={box} tabIndex={0} role="region" aria-label="Ranking">
      {R.rows.map((r) => (
        <div key={r.team} className={`prw${r.team === M.T ? ' prw--us' : ''}`}>
          <span className="prw__rank">#{r.rank}</span>
          <span className="prw__team">{r.team}</span>
          <span className="prw__name">{data.teams[r.team] ?? ''}</span>
          <span className="prw__rs">{`${r.w}-${r.l}-${r.t}`}</span>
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
              <u style={{ insetInlineStart: `${(avg(k) / max(k)) * 100}%` }} />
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
  if (mine)
    status = (
      <span className="is-ok">
        We're on alliance {mine.num}, {['captain', '1st pick', '2nd pick', '3rd pick', 'backup'][mine.teams.indexOf(T)] ?? 'pick'}
      </span>
    )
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
            const a = A.find((x) => x.num === i + 1) ?? {
              num: i + 1,
              teams: [] as number[],
            }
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
  const cls = {
    won: 'is-ok',
    out: 'is-bad',
    lower: 'is-warn',
    finals: 'is-ok',
    upper: '',
  }[st.state]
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
  const when = e.dec && !isF ? 'Done' : m ? (m.nx?.status && /queu|deck|field/i.test(m.nx.status) ? tr(m.nx.status) : hm(m.start)) : ''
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
    <div className="pit-now__only">
      <h2 className="pit-now__title">{st?.state === 'won' ? 'Event champions' : 'The event is over'}</h2>
      <p className="soft">
        {r ? `Ranked ${r.rank}, ${r.w}-${r.l}-${r.t} in quals. ` : ''}
        {P?.our && st ? `Alliance ${P.our.num}: ${st.text} (${st.record}).` : 'Not on a playoff alliance.'}
      </p>
      <Link to="/pit/debriefs" className="q-btn">
        Read the debriefs
      </Link>
    </div>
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
