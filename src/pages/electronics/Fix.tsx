import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/ui'
import { usePics, type Facts } from '../../lib/wiring'
import { DEVICES, FAULTS, GAUGE, NEEDS, type Fault, type Light } from './data'
import { RobotMap } from './RobotMap'
import { Seg } from './Seg'

type Part = 'fault' | 'lights' | 'wire'

/** In the pit, with the robot dead and ten minutes to go: one question at a time. */
export function Fix({ facts }: { facts: Facts | null }) {
  const [q, setQ] = useSearchParams()
  const part = (['lights', 'wire'] as const).find((p) => p === q.get('show')) ?? 'fault'
  const fault = FAULTS.find((f) => f.key === q.get('fault'))
  if (part === 'fault' && fault) return <Case key={fault.key} fault={fault} facts={facts} onLeave={() => setQ({}, { replace: true })} />
  return (
    <>
      <Seg<Part>
        label="Fix"
        className="el-sub"
        options={[
          ['fault', 'Find a fault'],
          ['lights', 'Status lights'],
          ['wire', 'Wire and fuse'],
        ]}
        value={part}
        onChange={(v) => setQ(v === 'fault' ? {} : { show: v }, { replace: true })}
      />
      {part === 'fault' && <Faults onPick={(k) => setQ({ fault: k })} />}
      {part === 'lights' && <Lights />}
      {part === 'wire' && <Gauge />}
    </>
  )
}

function Faults({ onPick }: { onPick: (key: string) => void }) {
  const pics = usePics()
  return (
    <>
      <h2 className="el-big">What's wrong?</h2>
      <ul className="el-faults">
        {FAULTS.map((f) => (
          <li key={f.key}>
            <button type="button" onClick={() => onPick(f.key)}>
              <span className="el-pic">{pics[f.pic] && <img src={pics[f.pic]} alt="" />}</span>
              <b>{f.name}</b>
              <span className="soft">{f.about}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Case({ fault, facts, onLeave }: { fault: Fault; facts: Facts | null; onLeave: () => void }) {
  const pics = usePics()
  const toast = useToast()
  const [at, setAt] = useState(0)
  const [found, setFound] = useState(false)
  /** What was said to each question so far: no luck, or repaired and still broken. */
  const [past, setPast] = useState<('no' | 'still')[]>([])
  const c = fault.checks[at]
  const shown = c ?? fault.checks[fault.checks.length - 1]
  const onRobot = !!facts?.map && facts.map.c.some((p) => shown.on.includes(p[1]))
  const move = (how: 'no' | 'still') => {
    setPast((p) => [...p.slice(0, at), how])
    setFound(false)
    setAt(at + 1)
  }
  const say = (a: 'yes' | 'no') => (a === c.hit ? setFound(true) : move('no'))
  const other = (hit: 'yes' | 'no') => (hit === 'yes' ? 'No' : 'Yes')
  return (
    <div className="el-case">
      <div className="el-case__q">
        <button type="button" className="el-other" onClick={onLeave}>
          <Icon name="back" size={18} />
          {fault.name}
        </button>
        <div className="el-steps" role="img" aria-label={c ? `Question ${at + 1} of ${fault.checks.length}` : 'No questions left'}>
          {fault.checks.map((x, i) => (
            <i key={x.q} className={i < at ? 'is-past' : i === at ? 'is-now' : ''} />
          ))}
        </div>
        <div className="el-say" key={`${at}${found}`} aria-live="polite">
          {found && (
            <p className="el-found">
              <Icon name="wrench" size={18} />
              Here it is
            </p>
          )}
          <h2>{!c ? 'Not found yet' : found ? c.fix : c.q}</h2>
          {!c && <p>Swap parts one at a time with a spare, and write down what changed.</p>}
        </div>
        {!c ? (
          <div className="el-yn">
            <button
              type="button"
              className="q-btn q-btn--main"
              onClick={() => {
                setAt(0)
                setPast([])
              }}
            >
              Start again
            </button>
            <button type="button" className="q-btn" onClick={onLeave}>
              Other faults
            </button>
          </div>
        ) : found ? (
          <div className="el-yn">
            <button
              type="button"
              className="q-btn q-btn--main"
              onClick={() => {
                toast('Good. Write it in the fix log in Pit, so the next one is faster.')
                onLeave()
              }}
            >
              That fixed it
            </button>
            <button type="button" className="q-btn" onClick={() => move('still')}>
              Still broken
            </button>
          </div>
        ) : (
          <div className="el-yn">
            <button type="button" className="q-btn" onClick={() => say('yes')}>
              Yes
            </button>
            <button type="button" className="q-btn" onClick={() => say('no')}>
              No
            </button>
          </div>
        )}
        {at > 0 && (
          <ul className="el-past">
            {fault.checks.slice(0, at).map((x, i) => (
              <li key={x.q}>
                <button
                  type="button"
                  onClick={() => {
                    setAt(i)
                    setFound(false)
                  }}
                >
                  {x.q}
                  <b>{past[i] === 'still' ? 'Repaired' : other(x.hit)}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="el-case__map">
        {onRobot ? <RobotMap map={facts!.map!} parts={shown.on} kinds={shown.by} /> : <One pic={pics[shown.on.find((t) => pics[t]) ?? fault.pic] ?? pics[fault.pic]} />}
        {c?.meter && (
          <p className="el-meter" key={c.meter}>
            <span>The line to look for</span>
            <b className="num" dir="ltr">
              {c.meter}
            </b>
          </p>
        )}
      </div>
    </div>
  )
}
const One = ({ pic }: { pic?: string }) => (pic ? <img className="el-one" src={pic} alt="" /> : null)

// ---------- Status lights ----------

function Lamps({ light, tick }: { light: Light; tick: number }) {
  return (
    <span className="el-leds" aria-hidden="true">
      {light.lamps.map((l, i) => {
        const c = l[Math.floor((tick / 8 / (light.slow ?? 1)) * l.length) % l.length]
        return <i key={i} className={c ? 'is-on' : undefined} style={{ '--c': c || '#262626' } as React.CSSProperties} />
      })}
    </span>
  )
}

function Lights() {
  const pics = usePics()
  const [key, setKey] = useState(DEVICES[0].key)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = window.setInterval(() => document.visibilityState === 'visible' && setTick((n) => n + 1), 125)
    return () => window.clearInterval(t)
  }, [])
  const d = DEVICES.find((x) => x.key === key)!
  return (
    <div className="el-lights">
      <div className="el-devs" role="radiogroup" aria-label="Part">
        {DEVICES.map((x) => (
          <button key={x.key} type="button" role="radio" aria-checked={x.key === key} onClick={() => setKey(x.key)}>
            {pics[x.key] && <img src={pics[x.key]} alt="" />}
            {x.name}
          </button>
        ))}
      </div>
      <ul className="el-tiles">
        {d.lights.map((l) => (
          <li key={l.look}>
            <Lamps light={l} tick={tick} />
            <div>
              <b>{l.means}</b>
              <span className="soft">{l.look}</span>
              {l.todo ? (
                <p>{l.todo}</p>
              ) : (
                <p className="el-good">
                  <Icon name="check" size={16} />
                  Nothing to do
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="soft">
        From{' '}
        <a href={d.from[1]} target="_blank" rel="noopener">
          {d.from[0]}
        </a>
        .
      </p>
    </div>
  )
}

// ---------- Wire and fuse ----------

function Gauge() {
  const pics = usePics()
  const plug = useMemo(() => ({ big: 'PDH, channels 0 to 19', small: 'PDH, channels 20 to 22', mpm: 'MPM, any output' }), [])
  return (
    <div className="el-wire">
      <ul className="el-gauge">
        {GAUGE.map(([fuse, awg, mm, pic]) => (
          <li key={fuse}>
            {pics[pic] && <img src={pics[pic]} alt="" />}
            <b className="num" dir="ltr">
              {fuse} A
            </b>
            <span>needs at least</span>
            <b className="num" dir="ltr">
              {awg} AWG
            </b>
            <i className="el-core" aria-hidden="true">
              <i style={{ width: `${mm * 1.7}rem`, height: `${mm * 1.7}rem` }} />
            </i>
          </li>
        ))}
      </ul>
      <p className="soft">
        A self-resetting breaker between 5 and 10 A needs 18 AWG. Battery cables are 6 AWG or thicker. From{' '}
        <a href="https://www.frcmanual.com/2026/robot-construction-rules-(r)" target="_blank" rel="noopener">
          rules R609 and R622, 2026
        </a>
        .
      </p>
      <section>
        <h2 className="el-h2">What each part needs</h2>
        <ul className="rows">
          {NEEDS.map(([t, name, fuse, awg, where]) => (
            <li key={t} className="row el-need">
              <span className="el-need__pic">{pics[t] && <img src={pics[t]} alt="" />}</span>
              <span className="row__main">
                <span>{name}</span>
                <span className="soft small">{plug[where]}</span>
              </span>
              <b dir="ltr" className={`el-fuse el-fuse--${fuse}`}>{fuse} A</b>
              <span className="el-awg num" dir="ltr">
                {awg} AWG
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
