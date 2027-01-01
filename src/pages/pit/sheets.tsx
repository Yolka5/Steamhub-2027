import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sheet, useBusy, useToast } from '../../components/ui'
import { useTeamHistory } from '../../lib/pit/data'
import { checkProgress, f1, fmtCD, hm, shortLabel, type PMatch } from '../../lib/pit/model'
import { CALL_TTL } from '../../lib/pit/store'
import type { MatchPred } from '../../lib/pit/types'
import { usePeople } from '../../lib/useMfg'
import { EpaBars, QueueSteps, Spark, Src, pitOf, useView } from './parts'
import { DebriefText } from './views'
import { useCalSeason } from '../../components/cal'
import { useAuth, useWho } from '../../lib/auth'
import { useCadPeople, usePitPeople } from '../../lib/cad'
import { addDays, longDay } from '../../lib/cal'
import { nextEvent, pitCallsOpen, useTeamEvents } from '../../lib/teamEvents'
import { supabase } from '../../lib/supabase'
import { splitLines } from '../../lib/changes'
import { fixesOf, fixGroups, sendFixes, sentTo } from '../../lib/pit/fixes'
import { useCal } from '../../lib/useCal'
import { Indicator } from '../../components/Indicator'
import { inEnglish, tr } from '../../lib/i18n'

// The Pit's sheets: match and team cards, and the forms.

// ---------- Match card ----------

function Breakdowns({ m, sbm }: { m: PMatch; sbm: MatchPred | undefined }) {
  const has = !!m.bd
  const rb = m.bd?.red
  const bb = m.bd?.blue
  const rp = sbm?.redBd
  const bp = sbm?.blueBd
  if (!has && !rp) return <p className="soft small">No breakdown for this match.</p>
  const rows = (
    [
      ['Auto', 'auto'],
      ['Teleop', 'teleop'],
      ['Endgame', 'endgame'],
      ['Fouls received', 'fouls'],
    ] as const
  ).filter(([, k]) => has || k !== 'fouls')
  const val = (side: 'red' | 'blue', k: (typeof rows)[number][1]) => (has ? (side === 'red' ? rb : bb)?.[k] : k === 'fouls' ? 0 : (side === 'red' ? rp : bp)?.[k]) ?? 0
  const mx = Math.max(1, ...rows.flatMap(([, k]) => [val('red', k), val('blue', k)]))
  return (
    <>
      <div className="cmp">
        {rows.map(([l, k]) => {
          const a = val('red', k)
          const b = val('blue', k)
          const pa = k !== 'fouls' ? rp?.[k] : undefined
          const pb = k !== 'fouls' ? bp?.[k] : undefined
          return (
            <div key={k} className="cmp__row num">
              <span className="cmp__v cmp__v--red">
                {Math.round(a)}
                {has && pa != null && <small>pred {Math.round(pa)}</small>}
              </span>
              <span className="cmp__bar cmp__bar--red">
                <i style={{ width: `${(a / mx) * 100}%` }} />
              </span>
              <span className="cmp__label">{l}</span>
              <span className="cmp__bar cmp__bar--blue">
                <i style={{ width: `${(b / mx) * 100}%` }} />
              </span>
              <span className="cmp__v cmp__v--blue">
                {Math.round(b)}
                {has && pb != null && <small>pred {Math.round(pb)}</small>}
              </span>
            </div>
          )
        })}
      </div>
      {has ? (
        <div className="robots">
          {(['red', 'blue'] as const).map((s) => {
            const bd = m.bd![s]
            return (
              <div key={s}>
                <p className="soft small">{s === 'red' ? 'Red' : 'Blue'} endgame</p>
                {(s === 'red' ? m.red : m.blue).map((n, i) => (
                  <div key={n} className="robot small">
                    <span className="num">{n}</span>
                    <b>{bd.robots?.[i] ?? '-'}</b>
                  </div>
                ))}
                <div className="rpchips">
                  {[{ name: 'Win', got: m.winner === s }, ...(bd.bonuses ?? [])].map((x) => (
                    <span key={x.name} className={`rpc${x.got ? ' rpc--got' : ''}`}>
                      {x.name}
                      {x.got ? ' RP' : ''}
                    </span>
                  ))}
                </div>
                {bd.rp != null && <p className="soft small">{bd.rp} ranking points</p>}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="soft small">Predicted from each robot's EPA. The real breakdown shows once the match is played.</p>
      )}
    </>
  )
}

export function MatchSheet({ matchKey, onClose }: { matchKey: string | null; onClose: () => void }) {
  const v = useView()
  const navigate = useNavigate()
  const [debrief, setDebrief] = useState(false)
  const m = v.M.all.find((x) => x.key === matchKey) ?? null
  return (
    <>
      <Sheet open={!!m} onClose={onClose} title={m?.label ?? 'Match'} wide>
        {m && <MatchBody m={m} onCheck={() => (onClose(), navigate(`/pit/robot?m=${encodeURIComponent(m.key)}`))} onDebrief={() => setDebrief(true)} />}
      </Sheet>
      <DebriefSheet matchKey={debrief ? matchKey : null} onClose={() => setDebrief(false)} />
    </>
  )
}

function MatchBody({ m, onCheck, onDebrief }: { m: PMatch; onCheck: () => void; onDebrief: () => void }) {
  const v = useView()
  const { data, M, store, now } = v
  const R = data.rankings
  const sbm = data.sb.matches[m.key]
  const rk = (n: number) => R?.rows.find((r) => r.team === n)
  const epa = (n: number) => data.sb.teams[n]?.epa
  const sumEPA = (list: number[]) => {
    const x = list.map(epa)
    return x.every((y) => y != null) ? (x as number[]).reduce((a, b) => a + b, 0).toFixed(0) : null
  }
  const ck = checkProgress(m, store.checks, store.config.checklist)
  const bat = ck.battery ? store.batteries.find((b) => b.id === ck.battery) : null
  const db = store.debriefs[m.key]
  const st = m.nx?.status
  const box = (side: 'red' | 'blue') => {
    const list = side === 'red' ? m.red : m.blue
    const score = side === 'red' ? m.rs : m.bs
    const pred = side === 'red' ? sbm?.redScore : sbm?.blueScore
    const an = M.P && (m.level === 'sf' || m.level === 'f') ? M.P.aNum(list) : null
    return (
      <div className={`mdal mdal--${side}`}>
        <div className="pit-card__head">
          <b>
            {side === 'red' ? 'Red' : 'Blue'}
            {an ? `, alliance ${an}` : ''}
            {m.color === side ? ', us' : ''}
          </b>
          {m.played && score >= 0 ? (
            <span className={`mdal__score num${m.winner === side ? ' mdal__score--won' : ''}`}>{score}</span>
          ) : pred != null ? (
            <span className="soft small">Predicted {Math.round(pred)}</span>
          ) : null}
        </div>
        <table className="ptable">
          <thead>
            <tr>
              <th>Team</th>
              <th>Rank</th>
              <th>W-L-T</th>
              <th>EPA</th>
            </tr>
          </thead>
          <tbody>
            {list.map((n) => {
              const r = rk(n)
              const p = pitOf(v, n)
              return (
                <tr key={n} className={`is-link${n === M.T ? ' is-us' : ''}`} onClick={() => v.openTeam(n)}>
                  <td className="strong">
                    {n} {p && <span className="ppit ppit--sm">{p}</span>}
                  </td>
                  <td>{r ? `#${r.rank}` : '-'}</td>
                  <td>{r ? `${r.w}-${r.l}-${r.t}` : '-'}</td>
                  <td>{f1(epa(n))}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {sumEPA(list) && <p className="soft small">Alliance EPA {sumEPA(list)}</p>}
      </div>
    )
  }
  return (
    <div className="pit-sheet">
      <div className="pit-card__head">
        {m.color && (
          <span className={`bumper bumper--${m.color}`}>
            {m.color === 'red' ? 'Red' : 'Blue'} {m.station}
          </span>
        )}
        {m.result ? (
          <span className={`res res--${m.result}`}>{m.result === 'W' ? 'Win' : m.result === 'L' ? 'Loss' : 'Tie'}</span>
        ) : st ? (
          <span className={`pill ${/now|deck|field/i.test(st) ? 'pill--hot' : 'pill--soon'}`}>{tr(st)}</span>
        ) : null}
        <span className="soft small">
          {m.played ? `Played ${hm(m.actual ?? m.start)}` : `Starts ~${hm(m.start)}, in ${fmtCD((m.start ?? now) - now)}`}
          {m.sched ? ` · scheduled ${hm(m.sched)}` : ''}
        </span>
      </div>
      <QueueSteps m={m} />
      {m.played && m.rs >= 0 ? (
        <div className="mdbig num">
          <span className="is-red">{m.rs}</span>
          <span className="soft"> : </span>
          <span className="is-blue">{m.bs}</span>
        </div>
      ) : sbm ? (
        <div className="mdpred">
          <div className="pit-card__head small">
            <span className="is-red">
              Red about {Math.round(sbm.redScore)}
            </span>
            <span className="is-blue">
              Blue about {Math.round(sbm.blueScore)}
            </span>
          </div>
          <p className="soft small">
            Prediction <Src>Statbotics</Src>
          </p>
        </div>
      ) : null}
      <div className="mdgrid">
        {box('red')}
        {box('blue')}
      </div>
      <div className="pit-card__head pit-h--gap">
        <h3 className="pit-sub">{m.played ? 'Score breakdown' : 'Predicted breakdown'}</h3>
        <Src>{m.played ? 'TBA' : 'Statbotics'}</Src>
      </div>
      <Breakdowns m={m} sbm={sbm} />
      {m.color && (
        <>
          <h3 className="pit-sub pit-h--gap">Our prep</h3>
          <div className="pit-prep">
            <span className={ck.done ? 'is-ok' : ''}>
              Checklist <b>{ck.done ? 'Ready' : `${ck.n}/${ck.total}`}</b>
            </span>
            <span>
              Battery <b>{bat ? bat.name : 'not picked'}</b>
            </span>
          </div>
          {db && <DebriefText d={db} />}
          <div className="pit-card__foot">
            {!m.played && (
              <button type="button" className="q-btn" onClick={onCheck}>
                Checklist
              </button>
            )}
            {m.played && (
              <button type="button" className="q-btn" onClick={onDebrief}>
                {db ? 'Edit debrief' : 'Write debrief'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

// ---------- Team scouting card ----------

export function TeamSheet({ team, onClose }: { team: number | null; onClose: () => void }) {
  const { data } = useView()
  return (
    <Sheet open={team != null} onClose={onClose} title={team != null ? `Team ${team}${data.teams[team] ? ` · ${data.teams[team]}` : ''}` : 'Team'} wide>
      {team != null && <TeamBody n={team} />}
    </Sheet>
  )
}

function TeamBody({ n }: { n: number }) {
  const v = useView()
  const { data, M, store, me } = v
  const toast = useToast()
  const [busy, run] = useBusy()
  const T = M.T
  const s = data.sb.teams[n]
  const r = data.rankings?.rows.find((x) => x.team === n)
  const h = useTeamHistory(data, n)
  const p = pitOf(v, n)
  const pj = M.proj[n]
  const note = store.notes[n]
  const [text, setText] = useState(note?.text ?? '')
  useEffect(() => setText(store.notes[n]?.text ?? ''), [store.notes, n])
  const withUs = M.all.filter((m) => (m.red.includes(n) || m.blue.includes(n)) && (m.red.includes(T) || m.blue.includes(T)))
  const upcoming = M.all.filter((m) => !m.played && (m.red.includes(n) || m.blue.includes(n))).slice(0, 3)
  const kv = (b: string, l: string) => (
    <div>
      <b className="num">{b}</b>
      <span>{l}</span>
    </div>
  )
  return (
    <div className="pit-sheet">
      <p className="soft small">
        {p && <span className="ppit ppit--sm">{p}</span>} Rookie year {h?.rookie ?? '-'}
        {n === T ? " · that's us" : ''}
      </p>
      <div className="kv">
        {kv(r ? `#${r.rank}` : '-', `Rank${pj && M.remainingQ.length ? `, projected #${pj.rank}` : ''}`)}
        {kv(r ? `${r.w}-${r.l}-${r.t}` : '-', 'Record')}
        {kv(f1(s?.epa), `EPA, #${M.epaRank[n] ?? '-'} here`)}
        {kv(f1(s?.opr), 'OPR')}
        {kv(f1(s?.dpr), 'DPR')}
        {kv(s?.ccwm != null ? `${s.ccwm >= 0 ? '+' : ''}${f1(s.ccwm)}` : '-', 'CCWM')}
      </div>
      <div className="pit-two pit-two--team">
        <section className="pit-card">
          <div className="pit-card__head">
            <h3 className="pit-sub">Where their points come from</h3>
            <Src>Statbotics</Src>
          </div>
          <EpaBars n={n} />
          <p className="soft small">EPA over this event</p>
          <Spark vals={s?.trend} />
        </section>
        <section className="pit-card">
          <div className="pit-card__head">
            <h3 className="pit-sub">This season</h3>
            <Src>TBA</Src>
          </div>
          {h === undefined ? (
            <p className="soft small">Loading…</p>
          ) : h === null ? (
            <p className="soft small">Couldn't load their season.</p>
          ) : (
            <>
              {h.events.map((e) => (
                <div key={e.name} className="evrow small">
                  <span>
                    <b>{e.name}</b>
                    <br />
                    <span className="soft">
                      {e.playoffs}
                      {e.award ? ` · ${e.award} award` : ''}
                    </span>
                  </span>
                  <span className="num">{e.rank ? `#${e.rank}${e.of ? ` of ${e.of}` : ''}` : '-'}</span>
                  <span className="num">{e.record}</span>
                </div>
              ))}
              {!h.events.length && <p className="soft small">First event of the season.</p>}
              <h3 className="pit-sub pit-h--gap">Awards</h3>
              {h.awards.map((a) => (
                <p key={`${a.year}${a.name}${a.event}`} className="small award">
                  <b>{a.name}</b>{' '}
                  <span className="soft">
                    {a.year}, {a.event}
                  </span>
                </p>
              ))}
              {!h.awards.length && <p className="soft small">No awards in the last four seasons.</p>}
            </>
          )}
        </section>
      </div>
      {n !== T && (
        <section className="pit-card">
          <h3 className="pit-sub">With and against us</h3>
          {withUs.length ? (
            <div className="mlist">
              {withUs.map((m) => {
                const usRed = m.red.includes(T)
                const us = usRed ? m.rs : m.bs
                const th = usRed ? m.bs : m.rs
                const res = us > th ? 'W' : us < th ? 'L' : 'T'
                return (
                  <button key={m.key} type="button" className="wrow small" onClick={() => v.openMatch(m.key)}>
                    <b>{shortLabel(m.label)}</b>
                    <span className="soft">{usRed === m.red.includes(n) ? 'with us' : 'against us'}</span>
                    <span className="grow" />
                    {m.played ? (
                      <span className={`res res--${res}`}>
                        {res} {us}-{th}
                      </span>
                    ) : (
                      <span className="soft">{hm(m.start)}</span>
                    )}
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="soft small">Not in any of our matches.</p>
          )}
          {upcoming.length > 0 && <p className="soft small">Their next matches: {upcoming.map((m) => `${shortLabel(m.label)} ${hm(m.start)}`).join(' · ')}</p>}
        </section>
      )}
      <label className="ctl">
        <span className="ctl__name">Our notes on {n}</span>
        <textarea className="field pit-textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder="Fast cycler, struggles with defence, ask about their climber" />
      </label>
      <div className="pit-card__foot">
        {note && (
          <span className="soft small">
            Last edit by {note.by || 'someone'} at {hm(note.t)}
          </span>
        )}
        <span className="grow" />
        <button
          type="button"
          className="q-btn q-btn--main"
          aria-busy={busy}
          onClick={() =>
            run(async () => {
              toast((await store.saveNote(n, text.trim(), me.name)) ?? 'Notes saved')
            })
          }
        >
          Save notes
        </button>
      </div>
    </div>
  )
}

// ---------- Debrief ----------

export function DebriefSheet({ matchKey, onClose }: { matchKey: string | null; onClose: () => void }) {
  const { M } = useView()
  const m = M.all.find((x) => x.key === matchKey) ?? null
  return (
    <Sheet open={!!m} onClose={onClose} title={m ? `Debrief, ${m.label}` : 'Debrief'}>
      {m && <DebriefForm m={m} onDone={onClose} />}
    </Sheet>
  )
}

function DebriefForm({ m, onDone }: { m: PMatch; onDone: () => void }) {
  const { store, me, data } = useView()
  const who = useWho()
  const cal = useCal(useCalSeason())
  const toast = useToast()
  const [busy, run] = useBusy()
  const d = store.debriefs[m.key]
  const groups = fixGroups(cal.groups)
  const list = data.event.name
  const sent = fixesOf(cal, list, m.label)
  const [rating, setRating] = useState<number | null>(d?.rating ?? null)
  const [worked, setWorked] = useState(d?.worked ?? '')
  const [broke, setBroke] = useState(d?.broke ?? '')
  const [to, setTo] = useState<Record<string, string>>({})
  const lines = [...new Set(splitLines(broke))]
  const target = (line: string) => to[line] ?? sentTo(sent, m.label, line) ?? ''
  const [driver, setDriver] = useState(d?.driver ?? '')
  return (
    <div className="pit-form">
      {m.result && (
        <p>
          <span className={`res res--${m.result}`}>
            {m.result} {m.us}-{m.them}
          </span>
        </p>
      )}
      <div className="ctl">
        <span className="ctl__name">How did the robot do?</span>
        <div className="picks picks--seg" role="radiogroup" aria-label="Rating">
          <Indicator />
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" className="pick" aria-checked={rating === n} onClick={() => setRating(rating === n ? null : n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <label className="ctl">
        <span className="ctl__name">What worked</span>
        <textarea className="field" data-autofocus value={worked} onChange={(e) => setWorked(e.target.value)} placeholder="Auto scored all three" />
      </label>
      <label className="ctl">
        <span className="ctl__name">What broke or needs fixing</span>
        <textarea className="field" value={broke} onChange={(e) => setBroke(e.target.value)} placeholder="Intake belt slipped in teleop" />
      </label>
      {lines.length > 0 && groups.length > 0 && (
        <div className="ctl fixto">
          <span className="ctl__name">Who fixes it?</span>
          {lines.map((line) => (
            <div key={line} className="fixto__line">
              {lines.length > 1 && <span className="strong small">{line}</span>}
              <div className="fixto__picks" role="radiogroup" aria-label={`Who fixes: ${line}`}>
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    className="fixto__pick"
                    aria-checked={target(line) === g.id}
                    onClick={() => setTo((cur) => ({ ...cur, [line]: target(line) === g.id ? '' : g.id }))}
                  >
                    <b className="num">{g.subsystem_number}</b> {g.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <span className="soft small">{data.demo ? 'On the demo event nothing is sent.' : 'It goes on their Changes list, and their lead is told.'}</span>
        </div>
      )}
      <label className="ctl">
        <span className="ctl__name">Driver and strategy notes</span>
        <textarea className="field" value={driver} onChange={(e) => setDriver(e.target.value)} />
      </label>
      <div className="pit-card__foot">
        <span className="grow" />
        <button
          type="button"
          className="q-btn q-btn--main"
          aria-busy={busy}
          onClick={() =>
            run(async () => {
              const err = await store.saveDebrief({ match_key: m.key, rating, worked: worked.trim(), broke: broke.trim(), driver: driver.trim(), by: me.name, t: Date.now() })
              if (err) return toast(err)
              const jobs = groups.map((g) => ({ g, lines: lines.filter((l) => target(l) === g.id) })).filter((x) => x.lines.length)
              const names = jobs.map((x) => x.g.name).join(' and ')
              if (jobs.length && data.demo) toast(`Debrief saved. At a real event this goes to ${names}.`)
              else if (jobs.length && who) {
                let added = 0
                for (const { g, lines } of jobs) {
                  const res = await sendFixes(cal, g, list, m.label, lines, who)
                  // The debrief is in; only the sending failed, so the form stays open to try again.
                  if (res.error) return toast(`Debrief saved, but ${g.name} didn't get it: ${res.error}`)
                  added += res.data!.length
                }
                toast(added ? `Debrief saved and sent to ${names}` : 'Debrief saved')
              } else toast('Debrief saved')
              onDone()
            })
          }
        >
          Save debrief
        </button>
      </div>
    </div>
  )
}

// ---------- Batteries ----------

export function BatterySheet({ open, id, onClose }: { open: boolean; id?: string; onClose: () => void }) {
  const { store } = useView()
  const b = id ? store.batteries.find((x) => x.id === id) : undefined
  return (
    <Sheet open={open} onClose={onClose} title={b ? `Battery ${b.name}` : 'Add batteries'}>
      {open && <BatteryForm key={id ?? 'new'} id={id} onDone={onClose} />}
    </Sheet>
  )
}

/** The number after the highest one there is, written the same way: 12 gives 13, B07 gives B08. */
function nextName(names: string[]) {
  const last = names.map((n) => /^(.*?)(\d+)$/.exec(n)).filter((m) => m !== null).sort((a, b) => Number(b[2]) - Number(a[2]))[0]
  return last ? countFrom(last[0], 2)[1] : '1'
}

/** "13", 3 gives 13, 14, 15. A name without a number at the end can't be counted on. */
function countFrom(name: string, n: number) {
  const m = /^(.*?)(\d+)$/.exec(name)
  return m ? Array.from({ length: n }, (_, i) => m[1] + String(Number(m[2]) + i).padStart(m[2].length, '0')) : [name]
}

function BatteryForm({ id, onDone }: { id?: string; onDone: () => void }) {
  const { store } = useView()
  const toast = useToast()
  const [busy, run] = useBusy()
  const b = id ? store.batteries.find((x) => x.id === id) : undefined
  const [name, setName] = useState(() => b?.name ?? nextName(store.batteries.map((x) => x.name)))
  const [count, setCount] = useState('1')
  const [notes, setNotes] = useState(b?.notes ?? '')
  const [err, setErr] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  if (id && !b) return <p className="soft">This battery was deleted.</p>
  const clean = name.trim().toUpperCase()
  const many = Math.min(50, Math.max(1, Math.floor(Number(count)) || 1))
  const adding = countFrom(clean, many)
  const save = async () => {
    if (!clean) return setErr('Give it a number first, like 7.')
    if (!b && many > 1 && adding.length === 1) return setErr('To add a few at once, the first one needs a number at the end, like 7 or B07.')
    const e = b ? await store.saveBattery(b.id, { name: clean, notes: notes.trim() }) : await store.addBatteries(adding, notes.trim())
    if (e) return setErr(e)
    onDone()
  }
  return (
    <div className="pit-form">
      <div className={b ? undefined : 'pit-two'}>
        <label className="ctl">
          <span className="ctl__name">Number or name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="7" />
        </label>
        {!b && (
          <label className="ctl">
            <span className="ctl__name">How many to add</span>
            <input className="field num" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} placeholder="1" />
          </label>
        )}
      </div>
      {!b && adding.length > 1 && (
        <p>
          Adds {adding[0]} to {adding[adding.length - 1]}.
        </p>
      )}
      <label className="ctl">
        <span className="ctl__name">Notes</span>
        <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="2026 MK ES17-12" />
      </label>
      {b && (
        <>
          <div className="ctl">
            <span className="ctl__name">Recent readings</span>
            <p className="small">
              {b.readings
                .slice(-5)
                .reverse()
                .map((r) => `${r.v ? `${r.v} V` : ''}${r.ir ? ` · ${r.ir} Ω` : ''} · ${hm(r.t)} by ${r.by || 'someone'}`)
                .join('\n') || 'None yet'}
            </p>
          </div>
          <div className="ctl">
            <span className="ctl__name">Recent matches</span>
            <p className="small">
              {b.uses
                .slice(-8)
                .reverse()
                .map((u) => `${u.label} · ${hm(u.t)}`)
                .join('\n') || 'None yet'}
            </p>
          </div>
        </>
      )}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <div className="pit-card__foot">
        {b && (
          <>
            <button type="button" className="q-btn" onClick={() => run(async () => (await store.saveBattery(b.id, { status: b.status === 'retired' ? 'resting' : 'retired', since: Date.now() }), onDone()))}>
              {b.status === 'retired' ? 'Bring back' : 'Retire'}
            </button>
            <button
              type="button"
              className={sure ? 'q-btn q-btn--danger' : 'q-btn'}
              onClick={() => {
                if (!sure) return setSure(true)
                run(async () => {
                  const e = await store.deleteBattery(b.id)
                  if (e) toast(e)
                  else onDone()
                })
              }}
            >
              {sure ? 'Press again to delete' : 'Delete'}
            </button>
          </>
        )}
        <span className="grow" />
        <button
          type="button"
          className="q-btn q-btn--main"
          aria-busy={busy}
          onClick={() => run(save)}
        >
          {b ? 'Save' : adding.length > 1 ? `Add ${adding.length} batteries` : 'Add battery'}
        </button>
      </div>
    </div>
  )
}

export function ReadingSheet({ open, id, onClose }: { open: boolean; id?: string; onClose: () => void }) {
  const { store } = useView()
  const b = id ? store.batteries.find((x) => x.id === id) : undefined
  return (
    <Sheet open={open && !!b} onClose={onClose} title={b ? `Reading for ${b.name}` : 'Reading'}>
      {open && b && <ReadingForm id={b.id} onDone={onClose} />}
    </Sheet>
  )
}

function ReadingForm({ id, onDone }: { id: string; onDone: () => void }) {
  const { store, me } = useView()
  const [busy, run] = useBusy()
  const [v, setV] = useState('')
  const [ir, setIr] = useState('')
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="pit-form">
      <p className="soft small">From the Battery Beak or analyzer.</p>
      <div className="pit-two">
        <label className="ctl">
          <span className="ctl__name">Voltage, V</span>
          <input className="field num" data-autofocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="13.05" />
        </label>
        <label className="ctl">
          <span className="ctl__name">Internal resistance, Ω</span>
          <input className="field num" inputMode="decimal" value={ir} onChange={(e) => setIr(e.target.value)} placeholder="0.012" />
        </label>
      </div>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <div className="pit-card__foot">
        <span className="grow" />
        <button
          type="button"
          className="q-btn q-btn--main"
          aria-busy={busy}
          onClick={() =>
            run(async () => {
              const b = store.batteries.find((x) => x.id === id)
              const vv = parseFloat(v.replace(',', '.'))
              const typed = parseFloat(ir.replace(',', '.'))
              // A Battery Beak shows 0.014, an analyzer 14 (milliohms). A battery is never over 1 Ω.
              const rr = typed >= 1 ? typed / 1000 : typed
              if (!b) return
              if (isNaN(vv) && isNaN(rr)) return setErr('Type a voltage or a resistance first.')
              const readings = [...b.readings, { t: Date.now(), v: isNaN(vv) ? null : vv, ir: isNaN(rr) ? null : rr, by: me.name }].slice(-30)
              const e = await store.saveBattery(id, { readings })
              if (e) return setErr(e)
              onDone()
            })
          }
        >
          Save reading
        </button>
      </div>
    </div>
  )
}

// ---------- Pit of a team ----------

export function PitSheet({ team, onClose }: { team: number | null; onClose: () => void }) {
  return (
    <Sheet open={team != null} onClose={onClose} title={team != null ? `Team ${team} pit` : 'Pit'}>
      {team != null && <PitForm team={team} onDone={onClose} />}
    </Sheet>
  )
}

function PitForm({ team, onDone }: { team: number; onDone: () => void }) {
  const v = useView()
  const toast = useToast()
  const [busy, run] = useBusy()
  const [pit, setPit] = useState(pitOf(v, team) ?? '')
  const nexus = v.data.pits[team]
  return (
    <div className="pit-form">
      <p className="soft small">{nexus ? `Nexus says ${nexus}` : 'Not on the Nexus pit map'}</p>
      <label className="ctl">
        <span className="ctl__name">Pit</span>
        <input className="field pit-upper" data-autofocus value={pit} onChange={(e) => setPit(e.target.value)} placeholder="B7" />
      </label>
      <div className="pit-card__foot">
        <span className="grow" />
        <button
          type="button"
          className="q-btn q-btn--main"
          aria-busy={busy}
          onClick={() =>
            run(async () => {
              const e = await v.store.savePit(team, pit.trim().toUpperCase() || null, v.me.name)
              if (e) toast(e)
              else onDone()
            })
          }
        >
          Save pit
        </button>
      </div>
    </div>
  )
}

// ---------- Call to pit ----------

// Saved in English; tr() shows them.
const REASONS = ['Repair needed', 'Queue now', 'Drive team', 'Judges are here', 'Meeting']

export function CallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Call to pit">
      {open && <CallWhen onDone={onClose} />}
    </Sheet>
  )
}

/** Calls ring real phones, so the form is only there around our competitions. The database refuses the rest. */
function CallWhen({ onDone }: { onDone: () => void }) {
  const { now } = useView()
  const events = useTeamEvents()
  if (events === undefined) return <p className="soft">Loading</p>
  // Couldn't read them (the hall's internet): let the server decide.
  if (events === null || pitCallsOpen(events, now)) return <CallForm onDone={onDone} />
  const next = nextEvent(events, now)
  return (
    <div className="pit-form">
      <div>
        <p>People can be called to the pit from the day before a competition until the day after it.</p>
        {next && (
          <p>
            Opens on {longDay(addDays(next.starts_on, -1))}, for <bdi>{next.name}</bdi>.
          </p>
        )}
      </div>
      <button type="button" className="q-btn q-btn--wide" onClick={onDone}>
        Got it
      </button>
    </div>
  )
}

type Group = 'pit' | 'cad' | 'all'

function CallForm({ onDone }: { onDone: () => void }) {
  const { store, me, now } = useView()
  const { people } = usePeople()
  const { seesAll } = useAuth()
  const pit = usePitPeople()
  const cad = useCadPeople()
  const toast = useToast()
  const [busy, run] = useBusy()
  // The pit crew and the CAD people are who can fix a robot, so they're called unless you say otherwise.
  const [groups, setGroups] = useState<Group[]>(['pit', 'cad'])
  const [extra, setExtra] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [reason, setReason] = useState('')
  const [phones, setPhones] = useState<string[] | null>(null)
  useEffect(() => {
    void supabase.rpc('pit_phones').then(({ data }) => data && setPhones(data as string[]))
  }, [])
  const team = people.filter((p) => !p.banned && !p.shared && p.id !== me.id)
  const inGroup = (g: Group) => (g === 'all' ? team : team.filter((p) => (g === 'pit' ? pit : cad).ids.includes(p.id)))
  const called = team.filter((p) => extra.includes(p.id) || groups.some((g) => inGroup(g).includes(p)))
  const silent = phones ? called.filter((p) => !phones.includes(p.id)) : []
  const query = q.trim().toLowerCase()
  const found = query ? team.filter((p) => p.name.toLowerCase().includes(query)).slice(0, 8) : []
  const active = store.calls.filter((c) => !c.done && now - c.created < CALL_TTL)
  const toggle = (g: Group) => setGroups((cur) => (g === 'all' ? (cur.includes('all') ? ['pit', 'cad'] : ['all']) : cur.includes(g) ? cur.filter((x) => x !== g) : [...cur.filter((x) => x !== 'all'), g]))
  const first = (n: string) => n.split(/\s+/)[0]
  // Saved with the call, so everyone reads it: in English.
  const toName = inEnglish(() => {
    const names = [...(['pit', 'cad'] as const).filter((g) => groups.includes(g) && inGroup(g).length).map((g) => (g === 'pit' ? 'Pit people' : 'CAD people')), ...team.filter((p) => extra.includes(p.id)).map((p) => p.name)]
    return groups.includes('all') ? 'Everyone' : called.length === 1 ? called[0].name : names.join(', ')
  })
  const send = () =>
    run(async () => {
      const text = inEnglish(() => `${reason.trim() ? `${reason.trim()}. ` : ''}${me.name} is calling you to the pit.`)
      const e = await store.sendCall({ to_users: called.map((p) => p.id), to_name: toName, reason: reason.trim(), by_name: me.name }, text)
      toast(e ?? `Calling ${called.length === 1 ? called[0].name : `${called.length} people`} to the pit`)
      if (!e) onDone()
    })
  const list = (ps: { name: string }[], max: number) => `${ps.slice(0, max).map((p) => first(p.name)).join(', ')}${ps.length > max ? ` and ${ps.length - max} more` : ''}`
  return (
    <div className="pit-form">
      <p>Their phone rings for 5 minutes, or until they answer.</p>
      <div className="ctl">
        <span className="ctl__name">Who</span>
        <div className="picks callto" role="group" aria-label="Who">
          {(
            [
              ['pit', 'Pit people'],
              ['cad', 'CAD people'],
              ['all', 'Everyone'],
            ] as const
          ).map(([g, label]) => (
            <button key={g} type="button" className="q-btn callto__pick" aria-pressed={groups.includes(g)} onClick={() => toggle(g)}>
              {label} <span className="num">{inGroup(g).length}</span>
            </button>
          ))}
          {team
            .filter((p) => extra.includes(p.id))
            .map((p) => (
              <button key={p.id} type="button" className="q-btn callto__pick" aria-pressed onClick={() => setExtra((x) => x.filter((id) => id !== p.id))}>
                {p.name}
              </button>
            ))}
        </div>
        <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a person by name" aria-label="Add a person by name" />
        {found.length > 0 && (
          <div className="picks picks--stack pit-people">
            {found.map((p) => (
              <button
                key={p.id}
                type="button"
                className="pick"
                onClick={() => {
                  setExtra((x) => (x.includes(p.id) ? x : [...x, p.id]))
                  setQ('')
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
        {pit.ready && cad.ready && !pit.ids.length && !cad.ids.length && !groups.includes('all') && (
          <p>
            Nobody is picked as pit or CAD yet. {seesAll ? <Link to="/people">Pick them on People</Link> : 'An admin or mentor picks them on People'}, or call Everyone.
          </p>
        )}
        {called.length > 0 && <p>Calls {list(called, 6)}.</p>}
        {silent.length > 0 && <p className="is-warn">{list(silent, 6)} {silent.length === 1 ? "hasn't" : "haven't"} turned on phone notifications, so {silent.length === 1 ? 'that phone' : 'those phones'} won't ring.</p>}
      </div>
      <div className="ctl">
        <span className="ctl__name">Why, if you want to say</span>
        <div className="picks picks--seg" role="radiogroup" aria-label="Reason">
          <Indicator />
          {REASONS.map((r) => (
            <button key={r} type="button" role="radio" className="pick" aria-checked={reason === r} onClick={() => setReason(reason === r ? '' : r)}>
              {tr(r)}
            </button>
          ))}
        </div>
        <input className="field" value={REASONS.includes(reason) ? tr(reason) : reason} onChange={(e) => setReason(e.target.value)} placeholder="Judges want to see the climber" aria-label="Reason" />
      </div>
      <button type="button" className="q-btn q-btn--main q-btn--wide" aria-busy={busy} disabled={!called.length} onClick={send}>
        Call {groups.includes('all') ? 'everyone' : called.length === 1 ? first(called[0].name) : `${called.length} people`} now
      </button>
      {active.length > 0 && (
        <>
          <h3 className="pit-sub pit-h--gap">Active calls</h3>
          {active.map((c) => {
            const said = Object.values(c.acks)
            const yes = said.filter((a) => a.coming)
            const no = said.filter((a) => !a.coming)
            const left = c.to_users ? c.to_users.filter((id) => !c.acks[id]).length : 0
            return (
              <div key={c.id} className="callrow">
                <b>{c.to_name}</b>
                <span className="soft small">
                  {c.reason ? `${tr(c.reason)} · ` : ''}
                  {hm(c.created)} by {c.by_name || 'someone'}
                </span>
                <span className="grow" />
                {yes.length > 0 && <span className="is-ok small">{list(yes, 4)} on the way</span>}
                {no.length > 0 && <span className="small">{list(no, 4)} can't come</span>}
                {left > 0 && <span className="is-warn small">Waiting for {left}</span>}
                <button type="button" className="q-btn" onClick={() => store.clearCall(c.id)}>
                  Clear
                </button>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
