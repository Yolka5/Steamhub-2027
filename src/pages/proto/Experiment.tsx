// The experiment sections of a prototype page (PROTO_DRIVE.md, "Experiment page"), from the approved
// demo: the answer line, the chart, results by setting, proof, every try with its video, the plan
// and the conclusion. All of it is worked out here from the tests.

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { TestVideo } from '../../components/proto'
import {
  analyse,
  conclusionOf,
  deadlineOf,
  driveIdOf,
  fmtMeasure,
  fmtNum,
  moreInARow,
  STAGES,
  STAGE_WORD,
  stageOf,
  wilsonLower,
  type Analysis,
  type ExpTest,
  type Setting,
} from '../../lib/experiment'
import { clipsOf, fmtValue, keyLines, type ParamDef, type Prototype, type Test } from '../../lib/proto'
import { Indicator } from '../../components/Indicator'
import { Sheet, useBusy, useToast } from '../../components/ui'
import { useWho } from '../../lib/auth'
import { groupByNumber, groupOfSubsystem, sendToList } from '../../lib/cad'
import { splitLines } from '../../lib/changes'

const pct = (x: number) => `${Math.round(x * 100)}%`

export function Experiment({ proto, tests, params, leadName }: { proto: Prototype; tests: Test[]; params: ParamDef[]; leadName: string | null }) {
  const a = useMemo(() => analyse(proto, tests, params), [proto, tests, params])
  const [sel, setSel] = useState<string | null>(null)
  const picked = a.all.find((t) => t.id === sel) ?? a.zone?.list[0]?.good[0] ?? a.runs[0] ?? a.all[0] ?? null
  const detailRef = useRef<HTMLElement>(null)
  const pick = (t: ExpTest, scroll = false) => {
    setSel(t.id)
    if (scroll) detailRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  const stage = stageOf(proto)
  const deadline = deadlineOf(proto)
  const target = [a.targetRate != null ? `${pct(a.targetRate)} ${a.okWord.toLowerCase()}` : '', a.targetValue != null ? `${a.lower ? 'under' : 'over'} ${fmtMeasure(a.targetValue, a.unit)}` : '']
    .filter(Boolean)
    .join(', ')
  const drive = a.all.filter((t) => driveIdOf(t)).length

  return (
    <div className="ex">
      <div className="ex-meta soft small">
        {stage && (
          <span className="ex-stages" aria-label="Stage">
            {STAGES.map((s) => (
              <span key={s} aria-current={s === stage ? 'step' : undefined}>
                {STAGE_WORD[s]}
              </span>
            ))}
          </span>
        )}
        {leadName && <span>Owner {leadName}</span>}
        {deadline && <span>Due {new Date(deadline + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
        {drive > 0 && <span>{drive} videos from Drive</span>}
        {target && <span>Target {target}</span>}
      </div>

      {a.runs.length > 0 && <Answer a={a} />}

      {a.runs.length > 0 && (
        <div className="ex-two">
          <section className="ex-card">
            <h2 className="section__title">{a.measure ? `${a.measure} by ${a.vary?.name.toLowerCase() ?? 'try'}` : `Results by ${a.vary?.name.toLowerCase() ?? 'try'}`}</h2>
            <Chart a={a} sel={picked?.id ?? null} onPick={pick} />
          </section>
          <section className="ex-card" ref={detailRef} aria-live="polite">
            {picked ? <Detail a={a} t={picked} params={params} protoId={proto.id} /> : null}
          </section>
        </div>
      )}

      {a.settings.length > 0 && <BySetting a={a} />}
      {a.settings.length > 0 && a.targetRate != null && <Proof a={a} />}
      {a.all.length > 0 && <Tries a={a} sel={picked?.id ?? null} onPick={(t) => pick(t, true)} />}
      <PlanCard proto={proto} a={a} />
      <ConclusionCard proto={proto} />
    </div>
  )
}

// ---------- Answer ----------

function settingLabel(a: Analysis, s: Setting | string) {
  const key = typeof s === 'string' ? s : s.key
  if (!a.vary) return key
  return a.numeric ? fmtValue(a.vary, Number(key)).replace(/(\d+(\.\d+)?)/, (m) => fmtNum(Number(m))) : fmtValue(a.vary, key)
}

function Answer({ a }: { a: Analysis }) {
  const ok = a.okWord.toLowerCase()
  if (a.zone) {
    const z = a.zone
    const vals = z.list.flatMap((s) => s.good.map(a.value)).filter((v): v is number => v != null)
    const unitOfVary = a.vary?.unit ?? ''
    const big = a.numeric && z.from !== z.to ? `${fmtNum(z.from.num!)}–${fmtNum(z.to.num!)}` : a.numeric ? fmtNum(z.from.num!) : settingLabel(a, z.from)
    const m = a.targetRate != null ? moreInARow(z.n, z.n, a.targetRate) : null
    const lb = wilsonLower(z.n, z.n)
    return (
      <section className="ex-card ex-answer" aria-label="Answer">
        <div className="ex-big num">
          {big}
          {a.numeric && unitOfVary && <small>{unitOfVary}</small>}
        </div>
        <div>
          <p>
            {z.n} of {z.n} tries {ok}
            {vals.length ? `, in ${fmtMeasure(Math.min(...vals), a.unit)} to ${fmtMeasure(Math.max(...vals), a.unit)}` : ''}.
            {a.targetValue != null ? ` Every one ${a.lower ? 'under' : 'over'} the ${fmtMeasure(a.targetValue, a.unit)} target.` : ''}
          </p>
          {a.targetRate != null &&
            (lb >= a.targetRate ? (
              <span className="tag tag--ok">Proven: sure above {pct(lb)}</span>
            ) : (
              <span className="tag tag--reserved">
                Not proven yet{m != null ? `: ${m} more successes in a row to show ${pct(a.targetRate)}` : ''}
              </span>
            ))}
        </div>
      </section>
    )
  }
  // No setting where every try passed: the best so far, or the whole count.
  const best = a.settings.slice().sort((x, y) => y.good.length / y.n - x.good.length / x.n || y.n - x.n)[0]
  const k = a.runs.filter(a.meets).length
  return (
    <section className="ex-card ex-answer" aria-label="Answer">
      <div className="ex-big num">
        {k}
        <small>of {a.runs.length}</small>
      </div>
      <div>
        <p>
          {k} of {a.runs.length} tries {ok}
          {a.targetValue != null ? ` ${a.lower ? 'under' : 'over'} ${fmtMeasure(a.targetValue, a.unit)}` : ''}.
          {best ? ` Best so far: ${settingLabel(a, best)}, ${best.good.length} of ${best.n}.` : ''}
        </p>
        <span className="tag">No setting passed every try yet</span>
      </div>
    </section>
  )
}

// ---------- Chart ----------

function ticks(min: number, max: number, count = 6) {
  const span = max - min || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => span / s <= count) ?? 10 * mag
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}

function Chart({ a, sel, onPick }: { a: Analysis; sel: string | null; onPick: (t: ExpTest) => void }) {
  const ref = useRef<SVGSVGElement>(null)
  const [W, setW] = useState(600)
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const H = 340, L = 56, R = 14, TOP = 12, B = 40
  const failY = TOP + 14
  const y0 = TOP + 48
  const shown = a.vary ? a.runs.filter((t) => t.values[a.vary!.id] != null && t.values[a.vary!.id] !== '') : a.runs
  const vals = shown.filter((t) => t.result === 'worked').map(a.value).filter((v): v is number => v != null)
  const hasY = vals.length > 0
  let Y0 = hasY ? Math.min(...vals, a.targetValue ?? Infinity) : 0
  let Y1 = hasY ? Math.max(...vals, a.targetValue ?? -Infinity) : 1
  const padY = (Y1 - Y0) * 0.12 || Math.abs(Y1) * 0.1 || 1
  Y0 = Math.max(0, Y0 - padY)
  Y1 = Y1 + padY
  const y = (v: number) => y0 + ((Y1 - v) / (Y1 - Y0)) * (H - B - y0)
  const okRowY = (y0 + H - B) / 2

  // x: a line for numbers, bands for words, try number when nothing varies.
  const cats = a.vary ? a.settings.map((s) => s.key) : shown.map((t) => String(t.n))
  let X0 = 0, X1 = 1
  if (a.numeric && a.settings.length) {
    const nums = a.settings.map((s) => s.num!)
    const pad = (Math.max(...nums) - Math.min(...nums)) * 0.08 || Math.max(1, Math.abs(nums[0]) * 0.1)
    X0 = Math.min(...nums) - pad
    X1 = Math.max(...nums) + pad
  }
  const band = (W - L - R) / Math.max(1, cats.length)
  const x = (key: string) => (a.numeric ? L + ((Number(key) - X0) / (X1 - X0)) * (W - L - R) : L + band * (cats.indexOf(key) + 0.5))
  const keyOf = (t: ExpTest) => (a.vary ? String(t.values[a.vary.id]) : String(t.n))

  const zoneRect = a.zone
    ? (() => {
        const half = a.numeric ? Math.max(4, Math.min(30, ((W - L - R) / Math.max(1, a.settings.length)) * 0.35)) : band * 0.45
        const x1 = x(a.zone.from.key) - half
        const x2 = x(a.zone.to.key) + half
        return { x1, x2 }
      })()
    : null

  const seen: Record<string, number> = {}
  const unsureOf = (t: ExpTest) => !!a.vary && (t.unsure ?? []).some((u) => u.toLowerCase() === a.vary!.name.toLowerCase())
  const marks = shown.map((t) => {
    const v = a.value(t)
    const ok = t.result === 'worked'
    const cy = ok ? (hasY && v != null ? y(v) : okRowY) : failY
    const spot = `${keyOf(t)}|${ok ? (v ?? 'ok') : 'f'}`
    const k = (seen[spot] = (seen[spot] ?? -1) + 1)
    const cx = x(keyOf(t)) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 9
    const setting = a.vary ? `${settingLabel(a, keyOf(t))}${unsureOf(t) ? ' (not clear on the video)' : ''}` : ''
    const label = `Try ${t.n}${setting ? `, ${setting}` : ''}: ${ok ? (v != null ? fmtMeasure(v, a.unit) : a.okWord.toLowerCase()) : `${t.result === 'partly' ? 'partly' : 'failed'}${t.fail_reason ? `, ${t.fail_reason.toLowerCase()}` : ''}`}`
    return { t, cx, cy, ok, unsure: unsureOf(t), label }
  })
  const avgs = a.settings.filter((s) => s.avg != null)
  const yt = hasY ? ticks(Y0, Y1, 5) : []
  const xt = a.numeric ? ticks(X0, X1, Math.max(3, Math.min(8, Math.floor((W - L - R) / 70)))) : []
  const noSet = a.noSetting.length
  const unsure = shown.filter(unsureOf).length

  return (
    <>
      <svg ref={ref} className="ex-chart" height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Every try, by setting" onPointerLeave={() => setTip(null)}>
        {zoneRect && (
          <>
            <rect x={zoneRect.x1} y={y0 - 6} width={zoneRect.x2 - zoneRect.x1} height={H - B - y0 + 6} rx={8} className="ex-zone" />
            <text x={(zoneRect.x1 + zoneRect.x2) / 2} y={H - B - 8} textAnchor="middle" className="ex-zone-t">
              Every try {a.okWord.toLowerCase()}
            </text>
          </>
        )}
        {yt.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="ex-grid" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end">
              {fmtMeasure(v, a.unit)}
            </text>
          </g>
        ))}
        {!hasY && (
          <text x={L - 8} y={okRowY + 4} textAnchor="end">
            {a.okWord}
          </text>
        )}
        {a.numeric
          ? xt.map((v) => (
              <text key={v} x={x(String(v))} y={H - B + 20} textAnchor="middle">
                {fmtNum(v)}
              </text>
            ))
          : cats.map((c) => (
              <text key={c} x={x(c)} y={H - B + 20} textAnchor="middle">
                {(a.vary ? settingLabel(a, c) : c).slice(0, Math.max(4, Math.floor(band / 7)))}
              </text>
            ))}
        <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle">
          {a.vary ? `${a.vary.name}${a.vary.unit ? `, ${a.vary.unit}` : ''}` : 'Try'}
        </text>
        <text x={L - 8} y={failY + 4} textAnchor="end" className="ex-fail-t">
          Failed
        </text>
        <line x1={L} x2={W - R} y1={failY + 12} y2={failY + 12} className="ex-grid" strokeDasharray="2 4" />
        {hasY && a.targetValue != null && (
          <>
            <line x1={L} x2={W - R} y1={y(a.targetValue)} y2={y(a.targetValue)} className="ex-target" />
            <text x={W - R} y={y(a.targetValue) - 7} textAnchor="end" className="ex-target-t">
              Target {fmtMeasure(a.targetValue, a.unit)}
            </text>
          </>
        )}
        {hasY && a.numeric && avgs.length > 1 && <polyline className="ex-avg" points={avgs.map((s) => `${x(s.key)},${y(s.avg!)}`).join(' ')} />}
        {hasY &&
          (W - L - R) / Math.max(1, a.settings.length) >= 46 &&
          avgs.map((s) => (
            <text key={s.key} x={x(s.key)} y={y(a.lower ? s.min! : s.max!) - 14} textAnchor="middle" className="ex-avg-t">
              {fmtMeasure(s.avg!, a.unit)}
            </text>
          ))}
        {marks.map((m) => (
          <g
            key={m.t.id}
            className={`ex-mark${m.t.id === sel ? ' is-sel' : ''}`}
            tabIndex={0}
            role="button"
            aria-label={m.label}
            onClick={() => onPick(m.t)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onPick(m.t)
              }
            }}
            onPointerMove={(e) => setTip({ x: e.clientX + 14, y: e.clientY + 14, text: m.label })}
          >
            <circle className="ex-ring" cx={m.cx} cy={m.cy} r={11} />
            {m.ok ? (
              <circle cx={m.cx} cy={m.cy} r={6} className={m.unsure ? 'ex-dot ex-dot--hollow' : 'ex-dot'} />
            ) : (
              <path
                d={`M${m.cx - 6} ${m.cy - 6}L${m.cx + 6} ${m.cy + 6}M${m.cx + 6} ${m.cy - 6}L${m.cx - 6} ${m.cy + 6}`}
                className={m.t.result === 'partly' ? 'ex-x ex-x--partly' : 'ex-x'}
              />
            )}
            <circle cx={m.cx} cy={m.cy} r={13} fill="transparent" />
          </g>
        ))}
      </svg>
      {tip && (
        <div className="ex-tip" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </div>
      )}
      <p className="soft small ex-note">
        {a.vary ? 'Filled dot: worked. ' : ''}
        {unsure ? `Hollow dot: the ${a.vary!.name.toLowerCase()} wasn't clear on the video (${unsure} ${unsure === 1 ? 'try' : 'tries'}). ` : ''}
        {noSet ? `${noSet} ${noSet === 1 ? 'try has' : 'tries have'} no ${a.vary!.name.toLowerCase()} and ${noSet === 1 ? "isn't" : "aren't"} drawn. ` : ''}
        Click a mark to see its try.
      </p>
    </>
  )
}

// ---------- Detail ----------

function Detail({ a, t, params, protoId }: { a: Analysis; t: ExpTest; params: ParamDef[]; protoId: string }) {
  const driveId = driveIdOf(t)
  const clip = clipsOf(t)[0]
  const moments = Object.entries(t.moments ?? {})
    .filter(([, v]) => Number.isFinite(Number(v)))
    .sort((x, y) => Number(x[1]) - Number(y[1]))
  const dur = moments.length ? Math.max(...moments.map(([, v]) => Number(v))) + 1 : 0
  const pos = (v: number) => `${Math.min(100, (v / dur) * 100)}%`
  const others = keyLines(
    params.filter((d) => d.id !== a.vary?.id),
    t.values,
    true,
  )
  const v = a.value(t)
  const measures = Object.entries(t.measures ?? {}).filter(([k]) => k !== a.measure)
  const unsure = a.vary && (t.unsure ?? []).some((u) => u.toLowerCase() === a.vary!.name.toLowerCase())
  return (
    <>
      <h2 className="section__title">Try {t.n}</h2>
      <div className="ex-player">
        {driveId ? (
          <div className="pt-video pt-video--embed">
            <iframe key={driveId} src={`https://drive.google.com/file/d/${driveId}/preview`} title={`Try ${t.n}`} allow="autoplay; fullscreen" allowFullScreen />
          </div>
        ) : clip ? (
          <TestVideo test={t} params={params} clip={clip} />
        ) : (
          <p className="soft small ex-novideo">No video on this try.</p>
        )}
        {moments.length > 0 && (
          <div className="ex-tl" aria-label="Moments in the video">
            <div className="ex-tl__bar" />
            {moments.length >= 2 && <div className="ex-tl__win" style={{ left: pos(Number(moments[0][1])), width: `calc(${pos(Number(moments[moments.length - 1][1]))} - ${pos(Number(moments[0][1]))})` }} />}
            {moments.map(([name, s], i) => (
              <span key={name} className="ex-tl__lab num" style={{ left: pos(Number(s)), top: i % 2 ? 22 : 0 }}>
                {name} {Number(s).toFixed(2)} s
              </span>
            ))}
          </div>
        )}
        {driveId && (
          <a className="small" href={`https://drive.google.com/file/d/${driveId}/view`} target="_blank" rel="noopener noreferrer">
            Open in Drive ↗
          </a>
        )}
      </div>
      <dl className="ex-facts">
        <dt>Result</dt>
        <dd>
          <ResultPill a={a} t={t} />
        </dd>
        {a.vary && (
          <>
            <dt>{a.vary.name}</dt>
            <dd>
              {t.values[a.vary.id] != null && t.values[a.vary.id] !== '' ? settingLabel(a, String(t.values[a.vary.id])) : 'Not said'}
              {unsure && <span className="tag tag--reserved ex-ml">not clear on the video</span>}
            </dd>
          </>
        )}
        {v != null && a.measure && (
          <>
            <dt>{a.measure}</dt>
            <dd>
              <strong className="num">{fmtMeasure(v, a.unit)}</strong>
            </dd>
          </>
        )}
        {measures.map(([k, mv]) => (
          <Fragment key={k}>
            <dt>{k}</dt>
            <dd className="num">{fmtNum(Number(mv))}</dd>
          </Fragment>
        ))}
        {others.length > 0 && (
          <>
            <dt>Settings</dt>
            <dd>{others.join(', ')}</dd>
          </>
        )}
        {t.fail_reason && (
          <>
            <dt>Why it failed</dt>
            <dd dir="auto">{t.fail_reason}</dd>
          </>
        )}
        {t.note && (
          <>
            <dt>What happened</dt>
            <dd dir="auto">{t.note}</dd>
          </>
        )}
        {t.round && (
          <>
            <dt>Round</dt>
            <dd>{t.round}</dd>
          </>
        )}
      </dl>
      <p className="soft small ex-by">
        {t.via === 'claude' ? 'Added through Claude' : 'Added'}
        {t.by_name ? ` by ${t.by_name}` : ''} · <Link to={`/prototypes/${protoId}/test/${t.id}`}>Fix this try</Link>
      </p>
    </>
  )
}

function ResultPill({ a, t }: { a: Analysis; t: ExpTest }) {
  if (t.result === 'worked') return <span className="tag tag--ok">{a.okWord}</span>
  if (t.result === 'partly') return <span className="tag tag--reserved">Partly</span>
  if (t.result === 'failed') return <span className="tag tag--bad">Failed</span>
  if (t.result === 'not_run') return <span className="tag tag--gone">Not run</span>
  return <span className="tag">No result</span>
}

// ---------- Results by setting ----------

function BySetting({ a }: { a: Analysis }) {
  const ok = a.okWord
  return (
    <section className="ex-card">
      <h2 className="section__title">Results by {a.vary!.name.toLowerCase()}</h2>
      <div className="ex-tablewrap">
        <table className="ex-table">
          <thead>
            <tr>
              <th>{a.vary!.name}</th>
              <th className="n">Tries</th>
              <th className="n">{ok}</th>
              <th className="n">Rate</th>
              {a.measure && <th className="n">Average</th>}
              {a.measure && <th className="n">Range</th>}
              <th>Why it failed</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {a.settings.map((s) => (
              <tr key={s.key}>
                <td>
                  {settingLabel(a, s)}
                  {s.unsure && <span className="soft"> ?</span>}
                </td>
                <td className="n num">{s.n}</td>
                <td className="n num">{s.ok.length}</td>
                <td className="n num">{pct(s.ok.length / s.n)}</td>
                {a.measure && <td className="n num">{s.avg != null ? fmtMeasure(s.avg, a.unit) : '–'}</td>}
                {a.measure && <td className="n num">{s.min != null && s.max != null && s.min !== s.max ? `${fmtMeasure(s.min, '')}–${fmtMeasure(s.max, a.unit)}` : '–'}</td>}
                <td dir="auto">{s.why.length ? s.why.join(', ') : <span className="soft">None</span>}</td>
                <td>
                  {s.pass && s.n < 2 ? (
                    <span className="tag tag--reserved">1 try, too few</span>
                  ) : s.pass ? (
                    <span className="tag tag--ok">Meets target</span>
                  ) : (
                    <span className="tag tag--bad">Below target</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="soft small ex-note">
        {a.settings.some((s) => s.unsure) ? `?: at least one try's ${a.vary!.name.toLowerCase()} wasn't clear on the video. ` : ''}
        {a.targetValue != null ? `Meets target: every try ${ok.toLowerCase()}, ${a.lower ? 'under' : 'over'} ${fmtMeasure(a.targetValue, a.unit)}. ` : ''}
        {a.notRun.length || a.noSetting.length
          ? `Not counted: ${[a.notRun.length ? `${a.notRun.length} ${a.notRun.length === 1 ? 'try' : 'tries'} that never ran` : '', a.noSetting.length ? `${a.noSetting.length} with no ${a.vary!.name.toLowerCase()}` : ''].filter(Boolean).join(', ')}.`
          : ''}
      </p>
    </section>
  )
}

// ---------- Proof ----------

function Proof({ a }: { a: Analysis }) {
  const rate = a.targetRate!
  const start = () => new Set((a.zone?.list ?? a.settings.filter((s) => s.pass)).map((s) => s.key))
  const [on, setOn] = useState<Set<string>>(start)
  // A new setting from a new try isn't picked by itself; one that disappeared drops out.
  const keys = a.settings.map((s) => s.key).join('|')
  useEffect(() => setOn((cur) => new Set([...cur].filter((k) => a.settings.some((s) => s.key === k)))), [keys]) // eslint-disable-line react-hooks/exhaustive-deps
  const ss = a.settings.filter((s) => on.has(s.key))
  const n = ss.reduce((x, s) => x + s.n, 0)
  const k = ss.reduce((x, s) => x + s.good.length, 0)
  const lb = wilsonLower(k, n)
  const m = k === n ? moreInARow(k, n, rate) : null
  const word = a.okWord.toLowerCase()
  let big = '–', lab = `Pick at least one ${a.vary!.name.toLowerCase()}`, text = ''
  if (n && lb >= rate) {
    big = 'Proven'
    lab = `${pct(rate)} target`
    text = `${k} of ${n} ${word}. Even at the unlucky end, the rate is above ${pct(lb)}.`
  } else if (n && m != null) {
    big = String(m)
    lab = 'more successes in a row'
    text = `${k} of ${n} ${word} so far. With only ${n} ${n === 1 ? 'try' : 'tries'}, we can be sure the real rate is above ${pct(lb)}, not yet ${pct(rate)}. ${m} more in a row, with no failure, would prove it.`
  } else if (n) {
    big = 'Restart'
    lab = 'a failure counts'
    text = `${k} of ${n} ${word}. With ${n - k} ${n - k === 1 ? 'failure' : 'failures'} in the set, we can only be sure the rate is above ${pct(lb)}. Fix the cause, then prove it with a fresh run.`
  }
  return (
    <section className="ex-card">
      <h2 className="section__title">Proof</h2>
      <p className="soft small ex-flat">Which settings count toward the proof. Steamhub works out how sure the success rate is (95% Wilson lower bound).</p>
      <div className="ex-chips">
        {a.settings.map((s) => (
          <button
            key={s.key}
            type="button"
            className="ex-chip"
            aria-pressed={on.has(s.key)}
            onClick={() =>
              setOn((cur) => {
                const nx = new Set(cur)
                if (nx.has(s.key)) nx.delete(s.key)
                else nx.add(s.key)
                return nx
              })
            }
          >
            {settingLabel(a, s)}
          </button>
        ))}
      </div>
      <div className="ex-proof">
        <div>
          <div className="ex-proofnum num">{big}</div>
          <div className="soft small">{lab}</div>
        </div>
        <p className="small ex-flat">{text}</p>
      </div>
      <div className="ex-meter" aria-hidden="true">
        <div className="ex-meter__fill" style={{ width: `${n ? (k / n) * 100 : 0}%` }} />
        <div className="ex-meter__tg" style={{ left: `calc(${rate * 100}% - 1px)` }} />
        <div className="ex-meter__lb" style={{ left: `calc(${lb * 100}% - 2px)` }} />
        <span className="ex-meter__tag ex-meter__tag--tg" style={{ left: `${rate * 100}%` }}>
          Target {pct(rate)}
        </span>
        <span className="ex-meter__tag ex-meter__tag--lb" style={{ left: `${lb * 100}%` }}>
          Sure above {pct(lb)}
        </span>
      </div>
    </section>
  )
}

// ---------- Every try ----------

type Filter = 'all' | 'worked' | 'failed' | 'not_run'

function Tries({ a, sel, onPick }: { a: Analysis; sel: string | null; onPick: (t: ExpTest) => void }) {
  const [f, setF] = useState<Filter>('all')
  const isFail = (t: ExpTest) => t.result === 'failed' || t.result === 'partly'
  const match = (t: ExpTest) => f === 'all' || (f === 'failed' ? isFail(t) : t.result === f)
  const count = (x: Filter) => (x === 'all' ? a.all.length : a.all.filter((t) => (x === 'failed' ? isFail(t) : t.result === x)).length)
  const filters: [Filter, string][] = [
    ['all', 'All'],
    ['worked', a.okWord],
    ['failed', 'Failed'],
    ['not_run', 'Not run'],
  ]
  return (
    <section className="ex-card">
      <h2 className="section__title">Every try</h2>
      <div className="picks picks--seg ex-seg" role="radiogroup" aria-label="Show">
        <Indicator />
        {filters
          .filter(([x]) => x === 'all' || count(x) > 0)
          .map(([x, l]) => (
            <button key={x} type="button" role="radio" className="pick" aria-checked={f === x} onClick={() => setF(x)}>
              {l} <span className="soft">{count(x)}</span>
            </button>
          ))}
      </div>
      <ul className="ex-rows">
        {a.all.filter(match).map((t) => {
          const v = a.value(t)
          const setting = a.vary ? t.values[a.vary.id] : null
          const unsure = a.vary && (t.unsure ?? []).some((u) => u.toLowerCase() === a.vary!.name.toLowerCase())
          return (
            <li key={t.id}>
              <button type="button" aria-current={t.id === sel} onClick={() => onPick(t)}>
                <span className="soft num">{t.n}</span>
                <span>
                  <ResultPill a={a} t={t} />
                </span>
                <span>{a.vary ? (setting != null && setting !== '' ? `${settingLabel(a, String(setting))}${unsure ? ' ?' : ''}` : <span className="soft">Not said</span>) : null}</span>
                <span className="num ex-rng">{v != null ? fmtMeasure(v, a.unit) : <span className="soft">–</span>}</span>
                <span className="ex-what" dir="auto">
                  {t.fail_reason ? `${t.fail_reason}. ` : ''}
                  {t.note}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ---------- Plan and conclusion ----------

function PlanCard({ proto, a }: { proto: Prototype; a: Analysis }) {
  const p = a.plan
  const parts: [string, ReactNode][] = []
  if (p.question) parts.push(['Question', p.question])
  if (p.requirement) parts.push(['Requirement', p.requirement])
  if (p.setup) parts.push(['Setup and fixed values', p.setup])
  if (p.steps?.length)
    parts.push([
      'One try, step by step',
      <ol key="s">
        {p.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>,
    ])
  if (p.success) parts.push(['What counts as success', p.success])
  if (p.decision) parts.push(["What we'll do with the answer", p.decision])
  if (!parts.length) return null
  return (
    <section className="ex-card">
      <h2 className="section__title">Plan</h2>
      <div className="ex-plan" dir="auto">
        {parts.map(([h, body]) => (
          <div key={h}>
            <h3>{h}</h3>
            {typeof body === 'string' ? <p>{body}</p> : body}
          </div>
        ))}
      </div>
      {p.via === 'claude' && (
        <p className="soft small ex-by">
          Written through Claude{p.by_name ? ` by ${p.by_name}` : ''}
          {p.at ? `, ${p.at}` : ''} · {proto.name}
        </p>
      )}
    </section>
  )
}

function ConclusionCard({ proto }: { proto: Prototype }) {
  const c = conclusionOf(proto)
  const [asking, setAsking] = useState(false)
  if (!c?.text) return null
  return (
    <section className="ex-card">
      <div className="your-tasks__head">
        <h2 className="section__title">Conclusion</h2>
        <button type="button" className="q-btn q-btn--small" onClick={() => setAsking(true)}>
          Add to the CAD list
        </button>
      </div>
      <ToCad proto={proto} open={asking} onClose={() => setAsking(false)} />
      <div className="ex-claude small" dir="auto">
        {c.text.split(/\n{2,}/).map((para, i) => (
          <p key={i}>{para}</p>
        ))}
        <p className="soft ex-by">
          {c.via === 'claude' ? 'Written through Claude' : 'Written'}
          {c.by_name ? ` by ${c.by_name}` : ''}
          {c.at ? `, ${c.at}` : ''}
        </p>
      </div>
    </section>
  )
}

/** What the test decided becomes a change on the real subsystem, so the CAD follows it (CHANGES.md). */
function ToCad({ proto, open, onClose }: { proto: Prototype; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const who = useWho()
  const [text, setText] = useState('')
  const [busy, run] = useBusy()
  const send = () =>
    run(async () => {
      const lines = splitLines(text)
      if (!lines.length) return toast('Type what to change in the CAD')
      if (!who) return
      const g = proto.project_sub ? await groupOfSubsystem(proto.project_sub) : proto.subsystem_number != null ? await groupByNumber(proto.season, proto.subsystem_number) : null
      if (!g) return toast("This prototype's subsystem has no list in the Calendar")
      const r = await sendToList(g, 'test', `Test: ${proto.name}`.slice(0, 120), lines, who)
      if (r.error) return toast(r.error)
      setText('')
      onClose()
      toast(`${r.data!.length === 1 ? 'Added' : `${r.data!.length} added`} to ${g.name}'s CAD list`)
    })
  return (
    <Sheet open={open} onClose={onClose} title="Add to the CAD list">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <label className="label">
          What to change in the CAD
          <textarea className="field" rows={3} dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder="Compression to 40 mm" data-autofocus />
        </label>
        <p className="soft small">One line per change.</p>
        <button type="submit" className="q-btn q-btn--main">
          {busy ? 'Adding…' : 'Add'}
        </button>
      </form>
    </Sheet>
  )
}
