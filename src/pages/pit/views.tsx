import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useCalSeason } from '../../components/cal'
import { Icon } from '../../components/Icon'
import { Select } from '../../components/Select'
import { useToast, useBusy } from '../../components/ui'
import { changesPath } from '../../lib/changes'
import { fixesOf } from '../../lib/pit/fixes'
import { useCal } from '../../lib/useCal'
import { setDevice } from '../../lib/pit/data'
import { battLabel, battWarn, checkProgress, f1, fmtEl, hm, shortLabel, sortBatteries } from '../../lib/pit/model'
import { DEFAULT_CONFIG } from '../../lib/pit/store'
import type { Battery } from '../../lib/pit/types'
import { supabase } from '../../lib/supabase'
import { unlockAudio } from '../../lib/pit/alerts'
import {
  BracketBox,
  EpaBars,
  MatchRow,
  News,
  Notices,
  PlayoffStatus,
  RankWindow,
  Result,
  SelectionBoard,
  Sources,
  Spark,
  Stream,
  streamLive,
  pitOf,
  useView,
} from './parts'
import { BatteryMark, Bumper, Moment, PitLines, Ring } from './Moment'
import { FixLogCard } from './FixLog'
import { BatterySheet, DebriefSheet, PitSheet, ReadingSheet } from './sheets'
import { Indicator } from '../../components/Indicator'
import { tr } from '../../lib/i18n'

// ---------- Matches ----------

export function MatchesView() {
  const v = useView()
  const { M, data, device } = v
  const r = M.myRank
  const cast = streamLive(v)
  return (
    <>
      <Notices />
      {M.stage === 'selection' ? <SelectionBoard /> : <Moment />}
      {M.stage !== 'selection' && <PitLines />}
      <FixLogCard />
      <div className="pit-cols">
        <section className="pit-card">
          <div className="pit-card__head">
            <h2 className="pit-h">Our matches</h2>
            <span className="soft small">
              {M.ours.filter((m) => m.played).length} of {M.ours.length} played
            </span>
          </div>
          <div className="mlist">{M.ours.length ? M.ours.map((m) => <MatchRow key={m.key} m={m} />) : <p className="soft">No matches for team {M.T} yet.</p>}</div>
        </section>
        <aside className="pit-cols__side">
          {r && data.rankings && (
            <section className="pit-card">
              <div className="pit-card__head">
                <h2 className="pit-h">Ranking</h2>
                <Link to="/pit/standings" className="soft small num">
                  {r.rank} of {data.rankings.rows.length}, {r.w}-{r.l}-{r.t}
                </Link>
              </div>
              <RankWindow />
            </section>
          )}
          <News />
          {cast && (
            <section className="pit-card">
              <div className="pit-card__head">
                <h2 className="pit-h">Stream</h2>
                <button type="button" className="q-btn q-btn--small" onClick={() => setDevice({ streamHidden: !device.streamHidden })}>
                  {device.streamHidden ? 'Show' : 'Hide'}
                </button>
              </div>
              {!device.streamHidden && <Stream />}
            </section>
          )}
        </aside>
      </div>
      <Sources />
    </>
  )
}

// ---------- Robot: checklist, batteries, debriefs ----------

export function ChecklistView() {
  const { M, store, me, now } = useView()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const upcoming = M.ours.filter((m) => !m.played).slice(0, 4)
  const m = upcoming.find((x) => x.key === params.get('m')) ?? M.next
  if (!m)
    return (
      <section className="pit-card">
        <p className="soft">No upcoming match. The checklist for the next one shows up here.</p>
      </section>
    )
  const list = store.config.checklist
  const ck = checkProgress(m, store.checks, list)
  const batts = sortBatteries(store.batteries).filter((b) => b.status !== 'retired')
  const cur = ck.battery ? store.batteries.find((b) => b.id === ck.battery) : null
  const warn = cur ? battWarn(cur, store.config.charge_min, now) : []

  const tick = async (i: number) => {
    const items = { ...ck.items }
    if (items[`c${i}`]) delete items[`c${i}`]
    else items[`c${i}`] = { by: me.name, t: Date.now() }
    const err = await store.saveCheck(m.key, { items })
    if (err) toast(err)
    else if (Object.keys(items).length === list.length && list.every((_, k) => items[`c${k}`])) toast(`${m.label}: robot ready`)
  }
  const pickBattery = async (id: string) => {
    const err = await store.saveCheck(m.key, { battery: id || null })
    if (err) return toast(err)
    const b = store.batteries.find((x) => x.id === id)
    if (!b) return
    const ev = store.config.event_key || 'demo'
    const uses = [...b.uses.filter((u) => !(u.m === m.key && u.ev === ev)), { ev, m: m.key, label: m.label, t: Date.now() }].slice(-40)
    // Whatever was in the robot comes out; this one goes in.
    for (const o of store.batteries) if (o.status === 'robot' && o.id !== id) await store.saveBattery(o.id, { status: 'resting', since: Date.now() })
    await store.saveBattery(id, { status: 'robot', since: Date.now(), uses })
  }

  return (
    <>
      <div className="picks picks--seg pit-seg" role="radiogroup" aria-label="Match">
        <Indicator />
        {upcoming.map((x) => (
          <button
            key={x.key}
            type="button"
            role="radio"
            className="pick"
            aria-checked={x.key === m.key}
            onClick={() => setParams({ m: x.key }, { replace: true })}
          >
            {shortLabel(x.label)} · {hm(x.start)}
          </button>
        ))}
      </div>
      <section className="pit-card ckcard">
        <div className="ckcard__side">
          <div className={`ckready${ck.done ? ' ckready--done' : ''}`}>
            <Ring n={ck.n} total={ck.total} size={88} />
            <div>
              <h2 className="pit-h">{m.label}</h2>
              <p>{ck.done ? 'Robot ready' : `${ck.n} of ${ck.total} ticked`}</p>
              <p className="num">Queue at {hm(m.queue)}</p>
            </div>
          </div>
          <Bumper m={m} team={M.T} />
          <label className="ctl">
            <span className="ctl__name">Battery for this match</span>
            <Select
              label="Battery for this match"
              value={ck.battery ?? ''}
              onChange={pickBattery}
              options={[
                { value: '', label: 'Pick a battery' },
                ...batts.map((b) => ({
                  value: b.id,
                  label: `${b.name} · ${battLabel(b, store.config.charge_min, now)}${b.status === 'charging' ? ` ${fmtEl(now - b.since)}` : ''}`,
                })),
              ]}
            />
          </label>
          {warn.map((w) => (
            <p key={w} className="bwarn">
              {w}
            </p>
          ))}
          {!batts.length && (
            <p className="soft small">
              Add your batteries in <Link to="/pit/batteries">Batteries</Link>.
            </p>
          )}
          <div className="pit-card__foot">
            <span className="soft small">Ticks show on the pit TV and every phone.</span>
            <button type="button" className="q-btn" onClick={() => store.saveCheck(m.key, { items: {}, battery: null })}>
              Reset
            </button>
          </div>
        </div>
        <div className="checks">
          {list.map((txt, i) => {
            const it = ck.items[`c${i}`]
            return (
              <button key={i} type="button" className={`chk${it ? ' chk--on' : ''}`} aria-pressed={!!it} onClick={() => tick(i)}>
                <span className="chk__box">
                  <Icon name="check" size={16} />
                </span>
                <span>{tr(txt)}</span>
                {it && (
                  <span className="chk__who">
                    {it.by} {hm(it.t)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>
    </>
  )
}

export function BatteriesView() {
  const { store, now } = useView()
  const [sheet, setSheet] = useState<{
    kind: 'add' | 'more' | 'read'
    id?: string
  } | null>(null)
  const toast = useToast()
  const list = sortBatteries(store.batteries)
  const cnt = (s: Battery['status']) => list.filter((b) => b.status === s).length
  const ev = store.config.event_key || 'demo'
  const setStatus = async (b: Battery, status: Battery['status']) => {
    const err = await store.saveBattery(b.id, { status, since: Date.now() })
    if (err) toast(err)
  }
  return (
    <>
      <div className="pit-row-head">
        <dl className="pit-facts">
          {(
            [
              ['Ready', cnt('ready'), 'ok'],
              ['Charging', cnt('charging'), 'warn'],
              ['In the robot', cnt('robot'), 'blue'],
            ] as const
          ).map(([label, n, tone]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={`num${n ? ` is-${tone}` : ''}`}>{n}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className="q-btn q-btn--main" onClick={() => setSheet({ kind: 'add' })}>
          Add battery
        </button>
      </div>
      <div className="bgrid">
        {list.map((b) => {
          const last = b.readings[b.readings.length - 1]
          const usesEv = b.uses.filter((u) => u.ev === ev).length
          return (
            <section key={b.id} className={`batt batt--${b.status}`}>
              <div className="batt__head">
                <BatteryMark level={b.status === 'ready' ? 'full' : b.status === 'charging' ? 'half' : 'empty'} />
                <span className="batt__name num">{b.name}</span>
                <span className={`st st--${b.status}`}>{battLabel(b, store.config.charge_min, now)}</span>
                {b.status !== 'retired' && <span className="batt__el num soft">{fmtEl(now - b.since)}</span>}
              </div>
              <p className="batt__meta soft small">
                {last ? `${last.v ? `${last.v} V` : ''}${last.v && last.ir ? ' · ' : ''}${last.ir ? `${last.ir} Ω` : ''} at ${hm(last.t)}` : 'No readings yet'}
                {(usesEv > 0 || b.notes) && <br />}
                {[usesEv > 0 && `${usesEv} ${usesEv === 1 ? 'match' : 'matches'} this event`, b.notes].filter(Boolean).join(' · ')}
              </p>
              {b.status !== 'retired' &&
                battWarn(b, store.config.charge_min, now).map((w) => (
                  <p key={w} className="bwarn">
                    {w}
                  </p>
                ))}
              {b.status !== 'retired' && (
                <div className="picks picks--seg batt__seg" role="radiogroup" aria-label={`${b.name} status`}>
                  <Indicator />
                  {(
                    [
                      ['charging', 'Charging'],
                      ['ready', 'Ready'],
                      ['resting', 'Resting'],
                    ] as const
                  ).map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      className="pick"
                      aria-checked={b.status === st}
                      onClick={() => b.status !== st && setStatus(b, st)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <div className="batt__acts">
                <button type="button" className="q-btn" onClick={() => setSheet({ kind: 'read', id: b.id })}>
                  Log reading
                </button>
                <button type="button" className="q-btn" onClick={() => setSheet({ kind: 'more', id: b.id })}>
                  Edit
                </button>
              </div>
            </section>
          )
        })}
        {!list.length && <p className="soft">Add your batteries with the number written on them. You can add a few at once.</p>}
      </div>
      <BatterySheet open={sheet?.kind === 'add' || sheet?.kind === 'more'} id={sheet?.kind === 'more' ? sheet.id : undefined} onClose={() => setSheet(null)} />
      <ReadingSheet open={sheet?.kind === 'read'} id={sheet?.id} onClose={() => setSheet(null)} />
    </>
  )
}

export function DebriefsView() {
  const { M, store, data } = useView()
  const cal = useCal(useCalSeason())
  const [open, setOpen] = useState<string | null>(null)
  const list = [...M.ours].sort((a, b) => Number(b.played) - Number(a.played) || (a.played ? b.order - a.order : a.order - b.order))
  return (
    <>
      <p className="soft small pit-lead">Write one right after each match: what worked, what broke, driver notes.</p>
      <div className="mlist">
        {list.map((m) => {
          const d = store.debriefs[m.key]
          return (
            <section key={m.key} className="pit-card pit-card--tight">
              <div className="pit-card__head">
                <span className="strong">{m.label}</span>
                {m.result ? <Result m={m} /> : <span className="soft small">{m.played ? 'Played' : `Upcoming, ${hm(m.start)}`}</span>}
                <span className="grow" />
                {(m.played || d) && (
                  <button type="button" className="q-btn" onClick={() => setOpen(m.key)}>
                    {d ? 'Edit' : 'Write debrief'}
                  </button>
                )}
              </div>
              {d && <DebriefText d={d} />}
              <Fixes list={fixesOf(cal, data.event.name, m.label)} />
            </section>
          )
        })}
        {!list.length && <p className="soft">No matches yet.</p>}
      </div>
      <DebriefSheet matchKey={open} onClose={() => setOpen(null)} />
    </>
  )
}

/** What this match sent to be fixed, and whether it is. */
function Fixes({ list }: { list: ReturnType<typeof fixesOf> }) {
  if (!list.length) return null
  const by = [...new Set(list.map((x) => x.c.group_id))].map((id) => list.filter((x) => x.c.group_id === id))
  return (
    <ul className="fixes">
      {by.map((of) => {
        const fixed = of.filter((x) => x.done).length
        const all = fixed === of.length
        return (
          <li key={of[0].c.group_id}>
            <Link to={changesPath(of[0].c.group_id)} className="fixes__one" data-done={all || undefined}>
              <Icon name={all ? 'check' : 'wrench'} size={16} />
              <b>{of[0].group?.name ?? 'Deleted group'}</b>
              <span className="num">{all ? 'fixed' : of.length === 1 ? 'to fix' : `${fixed} of ${of.length} fixed`}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function DebriefText({
  d,
}: {
  d: {
    rating: number | null
    worked: string
    broke: string
    driver: string
    by: string
    t: number
  }
}) {
  return (
    <div className="dbf small">
      {d.rating ? <b>{d.rating} of 5 · </b> : null}
      <span className="soft">
        by {d.by || 'someone'} at {hm(d.t)}
      </span>
      {d.broke && (
        <p>
          <b>Broke:</b> {d.broke}
        </p>
      )}
      {d.worked && (
        <p>
          <b>Worked:</b> {d.worked}
        </p>
      )}
      {d.driver && (
        <p>
          <b>Driver:</b> {d.driver}
        </p>
      )}
    </div>
  )
}

// ---------- Standings ----------

export function RankCard() {
  const { M, data } = useView()
  const r = M.myRank
  const R = data.rankings
  const pj = M.proj[M.T]
  if (!r || !R) return <p className="soft">Rankings show up after the first quals.</p>
  return (
    <>
      <div className="bigstat">
        <div className="bigstat__lead">
          <b className="num">#{r.rank}</b>
          <span>of {R.rows.length}</span>
        </div>
        <div>
          <b className="num">
            {r.w}-{r.l}-{r.t}
          </b>
          <span>W-L-T</span>
        </div>
        <div>
          <b className="num">{Number(r.rs ?? 0).toFixed(R.rsPrec)}</b>
          <span>{R.rsName}</span>
        </div>
        {pj && M.remainingQ.length > 0 && (
          <div>
            <b className="num">#{pj.rank}</b>
            <span>Projected finish</span>
          </div>
        )}
      </div>
      <RankWindow />
      {M.expWins != null && (
        <p className="soft small">
          {(r.w + M.expWins).toFixed(1)} wins projected with {M.remainingQ.length} quals left.
        </p>
      )}
    </>
  )
}

function EpaCard() {
  const { M, data } = useView()
  const s = data.sb.teams[M.T]
  if (!s) return null
  const delta = s.trend.length > 1 ? s.trend[s.trend.length - 1] - s.trend[0] : 0
  return (
    <section className="pit-card">
      <h2 className="pit-h">Our EPA</h2>
      <div className="bigstat">
        <div className="bigstat__lead">
          <b className="num">{f1(s.epa)}</b>
          <span>Points we add per match</span>
        </div>
        <div>
          <b className="num">#{M.epaRank[M.T]}</b>
          <span>of {Object.keys(data.sb.teams).length} by EPA</span>
        </div>
        <div>
          <b className="num">
            {delta >= 0 ? '+' : ''}
            {f1(delta)}
          </b>
          <span>Since the event started</span>
        </div>
      </div>
      <div className="pit-two">
        <div>
          <EpaBars n={M.T} />
        </div>
        <div>
          <Spark vals={s.trend} />
        </div>
      </div>
    </section>
  )
}

export function StandingsView() {
  const v = useView()
  const { M, data } = v
  const R = data.rankings
  const nx = M.next
  const role = (n: number) => {
    if (!nx) return null
    if (nx.allies.includes(n) && n !== M.T) return <span className={`role role--${nx.color}`}>Partner</span>
    if (nx.opps.includes(n)) return <span className={`role role--${nx.color === 'red' ? 'blue' : 'red'}`}>Opponent</span>
    return null
  }
  return (
    <>
      <div className="pit-pair">
        <section className="pit-card">
          <h2 className="pit-h">Team {M.T}</h2>
          <RankCard />
        </section>
        <EpaCard />
      </div>
      {R && (
        <section className="pit-card">
          <div className="pit-card__head">
            <h2 className="pit-h">All teams</h2>
            <span className="soft small">Tap a team for its scouting card</span>
          </div>
          <div className="pit-scroll">
            <table className="ptable">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Team</th>
                  <th>W-L-T</th>
                  <th>RS</th>
                  <th>EPA</th>
                  <th>Auto</th>
                  <th>Teleop</th>
                  <th>End</th>
                  <th>Proj.</th>
                </tr>
              </thead>
              <tbody>
                {R.rows.map((r) => {
                  const s = data.sb.teams[r.team]
                  const pj = M.proj[r.team]
                  return (
                    <tr key={r.team} className={`is-link${r.team === M.T ? ' is-us' : ''}`} onClick={() => v.openTeam(r.team)}>
                      <td className="strong">{r.rank}</td>
                      <td>
                        <button type="button" className="linkish strong" onClick={(e) => (e.stopPropagation(), v.openTeam(r.team))}>
                          {r.team}
                        </button>
                        {role(r.team)}
                      </td>
                      <td>
                        {r.w}-{r.l}-{r.t}
                      </td>
                      <td>{Number(r.rs ?? 0).toFixed(R.rsPrec)}</td>
                      <td className="strong">{f1(s?.epa)}</td>
                      <td>{f1(s?.auto)}</td>
                      <td>{f1(s?.teleop)}</td>
                      <td>{f1(s?.endgame)}</td>
                      <td>{pj ? `#${pj.rank}` : '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="soft small">RS is ranking score. EPA and the projected finish come from Statbotics. Partner and opponent are for our next match.</p>
        </section>
      )}
    </>
  )
}

export function PlayoffsView() {
  const { M, data } = useView()
  if (M.stage === 'selection')
    return (
      <>
        <Notices />
        <SelectionBoard />
      </>
    )
  const P = M.P
  if (!P)
    return (
      <section className="pit-card">
        <p className="soft">Alliances show up here after alliance selection.</p>
      </section>
    )
  const col = (title: string, ns: (number | 'F')[]) => (
    <div className="bcol">
      <span className="bcol__title">{title}</span>
      {ns.map((n) => (
        <BracketBox key={n} e={P.E[n]} />
      ))}
    </div>
  )
  const epa = (teams: number[]) => {
    const v = teams.slice(0, 3).map((t) => data.sb.teams[t]?.epa)
    return v.every((x) => x != null) ? (v as number[]).reduce((x, y) => x + y, 0).toFixed(0) : '-'
  }
  const alive = (n: number) => {
    const losses = Object.values(P.E).filter((e) => e.n !== 'F' && e.loseA === n).length
    return !(losses >= 2 || (P.E.F.champ && P.E.F.champ !== n))
  }
  return (
    <>
      <section className="pit-card">
        <PlayoffStatus P={P} />
      </section>
      <section className="pit-card">
        <h2 className="pit-h">Upper bracket</h2>
        <div className="bracket">
          {col('Round 1', [1, 2, 3, 4])}
          {col('Round 2', [7, 8])}
          {col('Upper final', [11])}
          {col('Finals, best of 3', ['F'])}
        </div>
        <h2 className="pit-h pit-h--gap">Lower bracket</h2>
        <div className="bracket">
          {col('Round 2', [5, 6])}
          {col('Round 3', [9, 10])}
          {col('Round 4', [12])}
          {col('Lower final', [13])}
        </div>
        <p className="soft small">Tap a match for details. Two losses and an alliance is out. Finals are best of 3.</p>
      </section>
      <section className="pit-card">
        <h2 className="pit-h">Alliances</h2>
        <div className="pit-scroll">
          <table className="ptable">
            <thead>
              <tr>
                <th>#</th>
                <th>Captain</th>
                <th>Picks</th>
                <th>EPA</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {P.A.map((a) => (
                <tr key={a.num} className={a === P.our ? 'is-us' : ''}>
                  <td className="strong">{a.num}</td>
                  <td className="strong">{a.teams[0]}</td>
                  <td>{a.teams.slice(1).join(', ')}</td>
                  <td>{epa(a.teams)}</td>
                  <td>{P.E.F.champ === a.num ? <span className="is-ok">Champions</span> : alive(a.num) ? '' : <span className="soft small">Out</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

// ---------- Pits ----------

function shrinkImage(file: File, max = 1400, q = 0.6) {
  return new Promise<string>((ok, no) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      ok(c.toDataURL('image/jpeg', q))
    }
    img.onerror = no
    img.src = url
  })
}

export function PitsView() {
  const v = useView()
  const { M, data, store, me } = v
  const toast = useToast()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<number | null>(null)
  const [zoom, setZoom] = useState(false)
  const nx = M.next
  const ourPit = pitOf(v, M.T)
  const teams = useMemo(
    () =>
      [...new Set([...(data.rankings?.rows ?? []).map((r) => r.team), ...Object.keys(data.pits).map(Number), ...Object.keys(store.pits).map(Number)])]
        .filter(Boolean)
        .sort((a, b) => a - b),
    [data, store.pits],
  )
  const query = q.trim().toLowerCase()
  const shown = teams.filter(
    (n) => !query || String(n).includes(query) || (data.teams[n] ?? '').toLowerCase().includes(query) || (pitOf(v, n) ?? '').toLowerCase() === query,
  )
  const visit = nx ? [...nx.allies.filter((n) => n !== M.T).map((n) => [n, 'partner'] as const), ...nx.opps.map((n) => [n, 'opponent'] as const)] : []
  const row = (n: number, tag?: 'partner' | 'opponent') => {
    const r = data.rankings?.rows.find((x) => x.team === n)
    const p = pitOf(v, n)
    const nm = M.all.find((m) => !m.played && (m.red.includes(n) || m.blue.includes(n)))
    return (
      <button key={`${n}${tag ?? ''}`} type="button" className={`prow${n === M.T ? ' prow--us' : ''}`} onClick={() => setEdit(n)}>
        <span className={`ppit${p ? '' : ' ppit--none'}${p && nx && n !== M.T ? (nx.allies.includes(n) ? ` ppit--${nx.color}` : nx.opps.includes(n) ? ` ppit--${nx.color === 'red' ? 'blue' : 'red'}` : '') : ''}`}>{p ?? '?'}</span>
        <span className="prow__team">
          <b className="num">{n}</b> <span className="soft small">{data.teams[n] ?? ''}</span>
          {r && <span className="soft small"> #{r.rank}</span>}
        </span>
        <span className="grow" />
        {tag ? (
          <span>{tag === 'partner' ? 'Partner' : 'Opponent'}</span>
        ) : (
          <span className="soft small prow__next">{nm ? `next ${shortLabel(nm.label)} ${hm(nm.start)}` : ''}</span>
        )}
      </button>
    )
  }
  const onFile = async (f: File | undefined) => {
    if (!f) return
    try {
      const err = await store.saveMap(await shrinkImage(f), me.name)
      toast(err ?? 'Pit map saved')
    } catch {
      toast("That photo couldn't be saved. Try a smaller one.")
    }
  }
  return (
    <>
      <div className="pit-find">
        {ourPit && <p className="ppit ppit--big">Our pit {ourPit}</p>}
        <input
          className="field"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a team or pit: 4590, or B3"
          aria-label="Find a pit"
          autoComplete="off"
        />
      </div>
      {!query && (
        <div className="pit-pair">
          {visit.length > 0 && nx && (
            <section className="pit-card">
              <h2 className="pit-h">Visit before {nx.label}</h2>
              <div className="plist">{visit.map(([n, t]) => row(n, t))}</div>
            </section>
          )}
          <section className="pit-card">
            <div className="pit-card__head">
              <h2 className="pit-h">Pit map</h2>
              <label className="q-btn">
                <Icon name="camera" size={18} />
                {store.map ? 'Replace photo' : 'Add photo'}
                <input type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
              </label>
            </div>
            {store.map ? (
              <button type="button" className="pitmap" onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Shrink the pit map' : 'Enlarge the pit map'}>
                <img src={store.map} alt="Pit map" className={zoom ? 'pitmap--zoom' : ''} />
              </button>
            ) : (
              <p className="soft small">Take a photo of the printed pit map from pit admin so the whole team has it.</p>
            )}
          </section>
        </div>
      )}
      <section className="pit-card">
        <div className="pit-card__head">
          <h2 className="pit-h">{query ? `${shown.length} found` : 'All teams'}</h2>
          <span className="soft small">Tap a team to set or fix its pit. Pits fill in from Nexus.</span>
        </div>
        <div className="plist plist--grid">{shown.length ? shown.map((n) => row(n)) : <p className="soft">No teams match that.</p>}</div>
      </section>
      <PitSheet team={edit} onClose={() => setEdit(null)} />
    </>
  )
}

// ---------- Settings ----------

export function SettingsView() {
  const { store, device, data } = useView()
  const toast = useToast()
  const [busy, run] = useBusy()
  const c = store.config
  const [eventKey, setEventKey] = useState(c.event_key)
  const [team, setTeam] = useState(String(c.team))
  const [queueLead, setQueueLead] = useState(String(c.queue_lead))
  const [chargeMin, setChargeMin] = useState(String(c.charge_min))
  const [checklist, setChecklist] = useState(c.checklist.join('\n'))
  const [events, setEvents] = useState<{ key: string; name: string; start: string }[] | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    setEventKey(c.event_key)
    setTeam(String(c.team))
    setQueueLead(String(c.queue_lead))
    setChargeMin(String(c.charge_min))
    setChecklist(c.checklist.join('\n'))
  }, [c])

  // The season's events for our team, to pick from.
  useEffect(() => {
    let gone = false
    supabase.functions
      .invoke('pit-data', {
        body: {
          events: Number(c.team) || 1577,
          year: new Date().getMonth() >= 8 ? new Date().getFullYear() + 1 : new Date().getFullYear(),
        },
      })
      .then(({ data: res, error }) => {
        if (!gone) setEvents(error || !Array.isArray(res) ? null : res)
      })
    return () => {
      gone = true
    }
  }, [c.team])

  const save = () =>
    run(async () => {
      const n = (s: string, lo: number, hi: number, d: number) => {
        const x = Math.round(Number(s))
        return Number.isFinite(x) && x >= lo && x <= hi ? x : d
      }
      const items = checklist
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
      const key = eventKey.trim().toLowerCase()
      if (key && key !== 'demo' && !/^\d{4}[a-z0-9]+$/.test(key)) return setErr('An event key looks like 2027isde1: the year, then the event code.')
      setErr(null)
      const e = await store.saveConfig({
        event_key: key === 'demo' ? '' : key,
        team: n(team, 1, 99999, 1577),
        queue_lead: n(queueLead, 0, 90, DEFAULT_CONFIG.queue_lead),
        charge_min: n(chargeMin, 5, 240, DEFAULT_CONFIG.charge_min),
        checklist: items.length ? items : DEFAULT_CONFIG.checklist,
      })
      toast(e ?? 'Settings saved for the whole team')
    })

  return (
    <div className="pit-settings">
      <section className="pit-card">
        <h2 className="pit-h">The event</h2>
        <p className="soft small">For the whole team. Keys for The Blue Alliance and Nexus stay on the server, so phones never see them.</p>
        {events && events.length > 0 && (
          <div className="picks picks--seg pit-seg" role="radiogroup" aria-label="Our events">
            <Indicator />
            <button type="button" role="radio" className="pick" aria-checked={!eventKey || eventKey === 'demo'} onClick={() => setEventKey('')}>
              Demo event
            </button>
            {events.map((e) => (
              <button key={e.key} type="button" role="radio" className="pick" aria-checked={eventKey === e.key} onClick={() => setEventKey(e.key)}>
                {e.name}
              </button>
            ))}
          </div>
        )}
        <div className="pit-two">
          <label className="ctl">
            <span className="ctl__name">Event key</span>
            <input className="field" value={eventKey} onChange={(e) => setEventKey(e.target.value)} placeholder="Empty for the demo event, or 2027isde1" />
          </label>
          <label className="ctl">
            <span className="ctl__name">Our team number</span>
            <input className="field num" inputMode="numeric" value={team} onChange={(e) => setTeam(e.target.value)} />
          </label>
        </div>
        {!data.demo && <p className="soft small">Now showing {data.event.name}.</p>}
        <div className="pit-two">
          <label className="ctl">
            <span className="ctl__name">Queue lead, minutes before the match</span>
            <input className="field num" inputMode="numeric" value={queueLead} onChange={(e) => setQueueLead(e.target.value)} />
          </label>
          <label className="ctl">
            <span className="ctl__name">Battery charge target, minutes</span>
            <input className="field num" inputMode="numeric" value={chargeMin} onChange={(e) => setChargeMin(e.target.value)} />
          </label>
        </div>
        <label className="ctl">
          <span className="ctl__name">Checklist items, one per line</span>
          <textarea className="field pit-textarea" value={checklist} onChange={(e) => setChecklist(e.target.value)} />
        </label>
        {err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
        <div className="pit-card__foot">
          <span className="grow" />
          <button type="button" className="q-btn q-btn--main" onClick={save} aria-busy={busy}>
            {busy ? 'Saving…' : 'Save for the team'}
          </button>
        </div>
      </section>

      <section className="pit-card">
        <h2 className="pit-h">This device</h2>
        <label className="pit-check">
          <input type="checkbox" checked={device.sound} onChange={(e) => setDevice({ sound: e.target.checked })} />
          <span>Alert sounds</span>
        </label>
        <label className="ctl">
          <span className="ctl__name">Warn me, minutes before queue</span>
          <input
            className="field num"
            inputMode="numeric"
            value={device.alertLead}
            onChange={(e) =>
              setDevice({
                alertLead: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
              })
            }
          />
        </label>
        {data.demo && (
          <div className="ctl">
            <span className="ctl__name">Demo event stage to try</span>
            <div className="picks picks--seg" role="radiogroup" aria-label="Demo stage">
              <Indicator />
              {(
                [
                  ['quals', 'Qualifications'],
                  ['selection', 'Alliance selection, live draft'],
                  ['playoffs', 'Playoffs'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" role="radio" className="pick" aria-checked={device.demoPhase === k} onClick={() => setDevice({ demoPhase: k })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        {data.demo && device.demoPhase !== 'selection' && (
          <div className="ctl">
            <span className="ctl__name">See a moment on the demo event</span>
            <div className="pit-moments">
              {(
                [
                  ['wait', 'Between matches'],
                  ['go', 'Go to queue'],
                  ['field', 'On the field'],
                  ['after', 'Just played'],
                ] as const
              ).map(([k, l]) => (
                <Link key={k} to={`/pit?moment=${k}`} className="q-btn">
                  {l}
                </Link>
              ))}
            </div>
          </div>
        )}
        <div className="pit-card__foot">
          <button
            type="button"
            className="q-btn"
            onClick={() => {
              unlockAudio()
              window.dispatchEvent(new CustomEvent('pit:test-alert'))
            }}
          >
            Test alert
          </button>
          <Link to="/notifications" className="q-btn">
            Set up the pit alarm
          </Link>
          <Link to="/pit/tv" className="q-btn">
            <Icon name="expand" size={18} />
            Open pit TV
          </Link>
        </div>
      </section>
    </div>
  )
}
