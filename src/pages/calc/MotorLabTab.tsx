import { useMemo, useState } from 'react'
import { Help } from '../../components/Help'
import { LineChart, type Series } from '../../components/LineChart'
import { NumField } from '../../components/NumField'
import { Select } from '../../components/Select'
import { Working } from '../../components/Working'
import { MOTORS } from '../../lib/calcDefaults'
import { HELP } from '../../lib/calcHelp'
import { describeDiff, fromMotor, inView, labConsts, labCurve, labFreeRpm, labGrid, labPoint, labTop, limitKnee, ROBOT_SETUP, summarize, type LabParams, type LabRow, type LabView } from '../../lib/motorLab'
import { labWorking } from '../../lib/workings'
import { f, Seg, Stat } from './shared'
import { Indicator } from '../../components/Indicator'

// The motor lab: every input that moves a motor's curve, on one screen, in a sandbox.

const whole = (n: number) => String(Math.round(n))

type Metric = 'torque' | 'power' | 'stator' | 'supply' | 'efficiency' | 'busV' | 'rpm'

/** What the chart runs along: speed, or one of the currents, to see torque against the current that makes it. */
type XAxis = 'speed' | 'battery' | 'stator'

interface MetricDef {
  id: Metric
  name: string
  slot: number
  unit: string
  get: (r: LabRow) => number
  fmt?: (n: number) => string
}

const METRICS: MetricDef[] = [
  { id: 'torque', name: 'Torque', slot: 1, unit: 'Nm', get: (r) => r.torque },
  { id: 'power', name: 'Power', slot: 3, unit: 'W', get: (r) => r.power },
  { id: 'stator', name: 'Stator A', slot: 2, unit: 'A', get: (r) => r.stator },
  { id: 'supply', name: 'Supply A', slot: 5, unit: 'A', get: (r) => r.supply },
  { id: 'efficiency', name: 'Efficiency', slot: 6, unit: '%', get: (r) => r.efficiency * 100, fmt: whole },
  { id: 'busV', name: 'Battery V', slot: 4, unit: 'V', get: (r) => r.busV },
]

/** Speed as a line, for the views that run along a current. Takes the stator slot; stator moves to the supply slot, which those views don't need. */
const SPEED: MetricDef = { id: 'rpm', name: 'Speed', slot: 2, unit: 'RPM', get: (r) => r.rpm, fmt: whole }

/** The lines for one x axis, in legend order. */
function metricsFor(x: XAxis): MetricDef[] {
  if (x === 'speed') return METRICS
  const drop: Metric = x === 'battery' ? 'supply' : 'stator'
  return [METRICS[0], SPEED, ...METRICS.slice(1).filter((m) => m.id !== drop).map((m) => (m.id === 'stator' ? { ...m, slot: 5 } : m))]
}

const xOf = (x: XAxis, r: LabRow) => (x === 'battery' ? r.battery : r.stator)

const MAX_PINS = 3

interface Pin {
  n: number
  params: LabParams
}

const DEFAULT_MOTOR = MOTORS.find((m) => m.name === 'Kraken X60 FOC') ?? MOTORS[0]

export function MotorLabTab() {
  const [p, setP] = useState<LabParams>(() => fromMotor(DEFAULT_MOTOR))
  const [view, setView] = useState<LabView>('motor')
  const [xAxis, setXAxis] = useState<XAxis>('speed')
  const [pins, setPins] = useState<Pin[]>([])
  const [pinMetric, setPinMetric] = useState<Metric>('torque')
  const [note, setNote] = useState<string | null>(null)
  const edit = (patch: Partial<LabParams>) => setP((x) => ({ ...x, ...patch }))
  const c = labConsts(p)

  const sum = useMemo(() => summarize(p, view), [p, view])
  const top = Math.max(labTop(p, view), ...pins.map((pin) => labTop(pin.params, view)))
  const grid = useMemo(() => labGrid(top > 0 ? top : 1), [top])
  const metrics = metricsFor(xAxis)
  const metric = metrics.find((m) => m.id === pinMetric) ?? metrics[0]

  // Along speed every curve shares one grid, so the tooltip reads them all at once. Along a current each
  // curve keeps its own speed steps: the live lines share theirs, and pins draw without a tooltip.
  const ownRows = (q: LabParams) => labCurve(q, view, labGrid(labTop(q, view), 241)).filter((r): r is LabRow => r != null)
  const curve = (q: LabParams, get: (r: LabRow) => number): [number, number][] =>
    xAxis === 'speed' ? labCurve(q, view, grid).map((r, i) => [grid[i], r ? get(r) : NaN]) : ownRows(q).map((r) => [xOf(xAxis, r), get(r)])
  const series: Series[] = [
    ...metrics.map((m) => ({
      name: m.id === 'supply' ? 'Supply A per motor' : m.id === 'stator' ? 'Stator A per motor' : m.name,
      slot: m.slot,
      unit: m.unit,
      fmt: m.fmt,
      off: !(m.id === 'torque' || (xAxis === 'speed' ? m.id === 'power' : m.id === 'rpm')),
      points: curve(p, m.get),
    })),
    ...pins.map((pin) => ({
      name: `${metric.name}, pin ${pin.n}`,
      slot: metric.slot,
      unit: metric.unit,
      fmt: metric.fmt,
      dashed: true,
      ownX: xAxis !== 'speed',
      points: curve(pin.params, metric.get),
    })),
  ]
  const xLabel =
    xAxis === 'battery' ? `Battery current${p.motors > 1 ? ', all motors' : ''} (A)` : xAxis === 'stator' ? 'Stator current per motor (A)' : view === 'output' ? 'Output RPM' : 'Motor RPM'
  const marker =
    xAxis === 'speed'
      ? sum && { x: sum.peakPowerRpm, label: 'Peak power' }
      : xAxis === 'battery'
        ? p.supplyOn && { x: p.supplyLimit * p.motors, label: 'Supply limit' }
        : p.statorOn && { x: p.statorLimit, label: 'Stator limit' }

  const pin = () => {
    if (pins.length >= MAX_PINS) {
      setNote(`Up to ${MAX_PINS} pins. Remove one to pin this.`)
      return
    }
    const n = [1, 2, 3].find((k) => !pins.some((x) => x.n === k))!
    setPins((ps) => [...ps, { n, params: p }])
    setNote(null)
  }

  const pickMotor = (name: string) => {
    const m = MOTORS.find((x) => x.name === name) ?? MOTORS[0]
    // Keep the battery, limits and gearing; only the motor's own numbers change.
    setP((x) => fromMotor(m, { batteryV: x.batteryV, batteryR: x.batteryR, duty: x.duty, statorOn: x.statorOn, statorLimit: x.statorLimit, supplyOn: x.supplyOn, supplyLimit: x.supplyLimit, ratio: x.ratio, efficiency: x.efficiency, motors: x.motors }))
  }

  const atOut = view === 'output'
  const pctOut = Math.round(p.duty * 100)

  const assumptions = [
    `${f(p.batteryV, 1)} V battery`,
    p.batteryR > 0 ? `${p.batteryR} Ω to the battery` : 'no voltage sag',
    `${pctOut}% output`,
    p.statorOn ? `${p.statorLimit} A stator limit` : 'no stator limit',
    p.supplyOn ? `${p.supplyLimit} A supply limit` : 'no supply limit',
    atOut ? `${p.motors} motor${p.motors > 1 ? 's' : ''} through ${+p.ratio.toFixed(2)}:1 at ${Math.round(p.efficiency * 100)}%` : 'one motor at its shaft',
  ]

  return (
    <div className="calc-two">
      <div className="fields-col">
        <div className="fields" role="group">
          <h3 className="fields__title">Motor</h3>
          <label className="num-field">
            <span className="num-field__label">Start from</span>
            <Select value={p.motor} onChange={pickMotor} options={MOTORS.map((m) => ({ value: m.name, label: m.name }))} />
            <Help text={HELP.labMotor} />
          </label>
          <NumField help={HELP.labFreeRpm} label="Free speed" unit="RPM" value={p.freeRpm} min={1} step={50} onChange={(v) => edit({ freeRpm: v })} />
          <NumField help={HELP.labStallTorque} label="Stall torque" unit="Nm" value={p.stallTorque} min={0.01} step={0.1} onChange={(v) => edit({ stallTorque: v })} />
          <NumField help={HELP.labStallCurrent} label="Stall current" unit="A" value={p.stallCurrent} min={p.freeCurrent + 1} step={5} onChange={(v) => edit({ stallCurrent: v })} />
          <NumField help={HELP.labFreeCurrent} label="Free current" unit="A" value={p.freeCurrent} min={0} max={p.stallCurrent - 1} step={0.1} onChange={(v) => edit({ freeCurrent: v })} />
          <NumField help={HELP.labSheetV} label="Datasheet voltage" unit="V" value={p.datasheetV} min={1} step={0.5} onChange={(v) => edit({ datasheetV: v })} />
        </div>

        <div className="fields" role="group">
          <h3 className="fields__title">Motor constants</h3>
          <label className="check lab-wide">
            <input type="checkbox" checked={p.custom} onChange={(e) => edit(e.target.checked ? { custom: true, ...labConsts(p) } : { custom: false })} />
            Type them by hand
          </label>
          <Help text={HELP.labCustom} className="help--block lab-wide" />
          {p.custom ? (
            <>
              <NumField help={HELP.labKv} label="Kv" unit="RPM/V" value={+p.kv.toFixed(2)} min={1} step={10} onChange={(v) => edit({ kv: v })} />
              <NumField help={HELP.labKt} label="Kt" unit="Nm/A" value={+p.kt.toFixed(5)} min={0.0001} step={0.001} onChange={(v) => edit({ kt: v })} />
              <NumField help={HELP.labR} label="Winding resistance" unit="Ω" value={+p.r.toFixed(5)} min={0.0001} step={0.001} onChange={(v) => edit({ r: v })} />
            </>
          ) : (
            <div className="stats lab-wide">
              <Stat help={HELP.labKv} label="Kv" value={f(c.kv, 1)} unit="RPM/V" />
              <Stat help={HELP.labKt} label="Kt" value={f(c.kt, 4)} unit="Nm/A" />
              <Stat help={HELP.labR} label="Resistance" value={f(c.r, 4)} unit="Ω" />
            </div>
          )}
        </div>

        <div className="fields" role="group">
          <h3 className="fields__title">Battery and output</h3>
          <NumField help={HELP.labBatteryV} label="Battery voltage" unit="V" value={p.batteryV} min={0.5} max={20} step={0.1} onChange={(v) => edit({ batteryV: v })} />
          <NumField help={HELP.labBatteryR} label="Battery and wiring resistance" unit="Ω" value={p.batteryR} min={0} max={1} step={0.005} onChange={(v) => edit({ batteryR: v })} />
          <NumField help={HELP.labDuty} label="Percent output" unit="%" value={pctOut} min={1} max={100} step={5} whole onChange={(v) => edit({ duty: Math.min(1, Math.max(0.01, v / 100)) })} />
          <div className="picks picks--seg lab-wide" role="radiogroup" aria-label="Percent output">
            <Indicator />
            {[25, 50, 75, 100].map((x) => (
              <button key={x} type="button" role="radio" className="pick num" aria-checked={pctOut === x} onClick={() => edit({ duty: x / 100 })}>
                {x}%
              </button>
            ))}
          </div>
        </div>

        <div className="fields" role="group">
          <h3 className="fields__title">Current limits</h3>
          <div className="lab-limit">
            <label className="check">
              <input type="checkbox" checked={p.statorOn} onChange={(e) => edit({ statorOn: e.target.checked })} />
              Stator limit
            </label>
            {p.statorOn && <NumField help={HELP.labStator} label="Stator limit" unit="A" value={p.statorLimit} min={1} step={5} onChange={(v) => edit({ statorLimit: v })} />}
          </div>
          <div className="lab-limit">
            <label className="check">
              <input type="checkbox" checked={p.supplyOn} onChange={(e) => edit({ supplyOn: e.target.checked })} />
              Supply limit
            </label>
            {p.supplyOn && <NumField help={HELP.labSupply} label="Supply limit" unit="A" value={p.supplyLimit} min={1} step={5} onChange={(v) => edit({ supplyLimit: v })} />}
          </div>
          <p className="soft small">Both are per motor, set on the motor controller.</p>
        </div>

        <div className="fields" role="group">
          <h3 className="fields__title">Gearbox</h3>
          <NumField help={HELP.labRatio} label="Gear ratio" unit=":1" value={p.ratio} min={0.05} step={1} onChange={(v) => edit({ ratio: v })} />
          <NumField help={HELP.labEff} label="Gearbox efficiency" unit="%" value={Math.round(p.efficiency * 1000) / 10} min={1} max={100} step={1} onChange={(v) => edit({ efficiency: v / 100 })} />
          <NumField help={HELP.labMotors} label="Motors on the gearbox" value={p.motors} min={1} max={8} whole step={1} onChange={(v) => edit({ motors: v })} />
        </div>

        <div className="lab-resets">
          <button type="button" className="q-btn" onClick={() => setP((x) => fromMotor(MOTORS.find((m) => m.name === x.motor) ?? MOTORS[0]))}>
            Reset to datasheet
          </button>
          <button type="button" className="q-btn" onClick={() => edit(ROBOT_SETUP)}>
            Real robot setup
          </button>
        </div>
        <p className="soft small">Real robot setup turns on 0.02 Ω of battery resistance and the Phoenix 6 default limits, 120 A stator and 70 A supply. Check them against your own config.</p>
      </div>

      <div>
        <Help text={HELP.labIntro} className="help--block" />
        <div className="lab-head">
          <Seg
            label="Where to look"
            value={view}
            onChange={setView}
            options={[
              { value: 'motor', label: 'At the motor' },
              { value: 'output', label: 'At the output' },
            ]}
          />
          <button type="button" className="q-btn q-btn--main" onClick={pin}>
            Pin this curve
          </button>
        </div>
        <Help text={HELP.labView} className="help--block" />

        {sum ? (
          <>
            <div className="stats lab-stats">
              <Stat label={atOut ? 'Stall torque, output' : 'Stall torque'} value={f(sum.stallTorque, atOut ? 1 : 2)} unit="Nm" />
              <Stat label="Free speed" value={f(sum.freeRpm, 0)} unit="RPM" />
              <Stat label="Peak power" value={f(sum.peakPower, 0)} unit="W" />
              <Stat label="Peak efficiency" value={f(sum.peakEff * 100, 0)} unit="%" />
              <Stat label="Most battery current" value={f(sum.maxBattery, 0)} unit="A" />
              <Stat label="Lowest battery voltage" value={f(sum.lowestBusV, 2)} unit="V" />
            </div>
            <p className="calc-note soft">
              {sum.stator && `The stator limit holds the torque flat from ${f(sum.stator[0], 0)} to ${f(sum.stator[1], 0)} RPM. `}
              {sum.supply && `The supply limit caps the battery current from ${f(sum.supply[0], 0)} to ${f(sum.supply[1], 0)} RPM. `}
              Peak power at {f(sum.peakPowerRpm, 0)} RPM, peak efficiency at {f(sum.peakEffRpm, 0)} RPM. With {assumptions.join(', ')}.
            </p>
          </>
        ) : (
          <p className="calc-note soft">At these settings the motor can't turn: the free current uses up all the voltage. Raise the output or the battery voltage.</p>
        )}

        <LineChart
          title={`${p.motor}${atOut ? `, ${p.motors > 1 ? `${p.motors} motors ` : ''}through ${+p.ratio.toFixed(2)}:1` : ''}`}
          series={series}
          xLabel={xLabel}
          markerX={marker ? marker.x : undefined}
          markerLabel={marker ? marker.label : undefined}
          empty="Nothing to draw at these settings."
          controls={
            <Seg
              label="Along the bottom"
              value={xAxis}
              onChange={setXAxis}
              options={[
                { value: 'speed', label: 'Speed' },
                { value: 'battery', label: 'Battery current' },
                { value: 'stator', label: 'Stator current' },
              ]}
            />
          }
        />
        <Help text={HELP.labXAxis} className="help--block" />
        {xAxis !== 'speed' && pins.length > 0 && <p className="calc-note soft">Pinned lines draw without numbers on this view. Load a pin to read its numbers.</p>}

        {sum && <PointChain p={p} view={view} peakRpm={sum.peakPowerRpm} />}

        <h2 className="section__title">Pinned curves</h2>
        <Help text={HELP.labPins} className="help--block" />
        {pins.length === 0 ? (
          <p className="soft">Pin this curve, then change something to see the difference.</p>
        ) : (
          <>
            <div className="lab-pinmetric">
              <Seg label="Pinned curves show" value={metric.id} onChange={setPinMetric} options={metrics.map((m) => ({ value: m.id, label: m.name }))} />
            </div>
            <ul className="rows lab-pins">
              {pins.map((x) => {
                const diff = describeDiff(x.params, p)
                return (
                  <li key={x.n} className="lab-pin">
                    <span>
                      <strong>Pin {x.n}</strong> <span className="soft">{diff.length ? `differs: ${diff.join(', ')}` : 'same as now'}</span>
                    </span>
                    <span className="lab-pin__acts">
                      <button type="button" className="text-btn" onClick={() => setP(x.params)}>
                        Load
                      </button>
                      <button type="button" className="text-btn" onClick={() => setPins((ps) => ps.filter((y) => y.n !== x.n))}>
                        Remove
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        {note && <p className="calc-note soft">{note}</p>}

        {sum && <Working id="motor-lab" lines={labWorking(p, view, sum.peakPowerRpm)} />}
      </div>
    </div>
  )
}

// ---------- One point, step by step ----------

type PointAt = 'knee' | 'stall' | 'peak' | 'speed'

/**
 * One operating point followed from the battery to the output, with volts, amps, speed, torque
 * and watts at each stage. Shows the controller trading volts for amps the way the gearbox trades
 * speed for torque, and where the power goes.
 */
function PointChain({ p, view, peakRpm }: { p: LabParams; view: LabView; peakRpm: number }) {
  const knee = limitKnee(p)
  const [at, setAt] = useState<PointAt>('knee')
  const [typed, setTyped] = useState(1000)
  const scale = view === 'output' ? p.ratio : 1
  const free = labFreeRpm(p)
  const pick: PointAt = at === 'knee' && !knee ? 'peak' : at
  const n = Math.min(free, Math.max(0, pick === 'knee' ? knee!.rpm : pick === 'stall' ? 0 : pick === 'peak' ? peakRpm * scale : typed * scale))
  const pt = labPoint(p, n)
  const v = inView(p, pt, view)
  const c = labConsts(p)
  const each = p.motors > 1 ? 'each motor' : 'the motor'
  const shaftP = (pt.torque * n * 2 * Math.PI) / 60
  const showOut = view === 'output' || p.ratio !== 1 || p.motors > 1
  const heat = pt.stator * pt.stator * c.r
  const asked = Math.round(p.duty * 100)
  const real = pt.duty * 100

  const rows: { stage: string; volts?: number; amps?: number; rpm?: number; torque?: number; watts: number }[] = [
    { stage: 'Battery', volts: p.batteryV, amps: pt.battery, watts: p.batteryV * pt.battery },
    ...(p.batteryR > 0 ? [{ stage: 'After battery and wiring', volts: pt.busV, amps: pt.battery, watts: pt.busV * pt.battery }] : []),
    { stage: `Controller at ${f(real, 1)}%, into ${each}`, volts: pt.motorV, amps: pt.stator, watts: pt.motorV * pt.stator },
    { stage: `Shaft of ${each}`, rpm: n, torque: pt.torque, watts: shaftP },
    ...(showOut ? [{ stage: `Output, ${p.motors > 1 ? `${p.motors} motors ` : ''}through ${+p.ratio.toFixed(2)}:1`, rpm: n / p.ratio, torque: pt.torque * p.motors * p.ratio * p.efficiency, watts: shaftP * p.motors * p.efficiency }] : []),
  ]

  return (
    <div className="lab-point">
      <h2 className="section__title">One point, step by step</h2>
      <Help text={HELP.labPoint} className="help--block" />
      <div className="lab-point__pick">
        <Seg
          label="Which point"
          value={pick}
          onChange={setAt}
          options={[
            ...(knee ? [{ value: 'knee' as PointAt, label: `Where the ${knee.kind} limit lets go` }] : []),
            { value: 'stall', label: 'Stall' },
            { value: 'peak', label: 'Peak power' },
            { value: 'speed', label: 'A speed I type' },
          ]}
        />
        {pick === 'speed' && (
          <NumField label={view === 'output' ? 'Output speed' : 'Motor speed'} unit="RPM" value={typed} min={0} step={100} onChange={setTyped} />
        )}
      </div>
      <div className="table-wrap">
        <table className="ctable num">
          <thead>
            <tr>
              <th>Stage</th>
              <th>Volts</th>
              <th>Amps</th>
              <th>RPM</th>
              <th>Torque (Nm)</th>
              <th>Watts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.stage}>
                <td>{r.stage}</td>
                <td>{r.volts == null ? '' : f(r.volts, 2)}</td>
                <td>{r.amps == null ? '' : f(r.amps, 1)}</td>
                <td>{r.rpm == null ? '' : f(r.rpm, 0)}</td>
                <td>{r.torque == null ? '' : f(r.torque, r.torque >= 10 ? 1 : 3)}</td>
                <td>{f(r.watts, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="calc-note soft">
        {pt.limit
          ? `You asked for ${asked}%, but the ${pt.limit} limit makes the controller run at ${f(real, 1)}% here. `
          : `The controller gives the ${asked}% you asked for. `}
        {pt.duty > 0 && pt.supply > 0
          ? `So ${f(pt.supply, 1)} A from the battery becomes ${f(pt.stator, 1)} A in ${each}, ${f(pt.stator / pt.supply, 2)} times as much at ${f(pt.motorV, 2)} V instead of ${f(pt.busV, 2)} V: the same trade a gearbox makes, volts for amps instead of speed for torque. `
          : ''}
        {pt.stator > 0 && `${f(heat, 0)} W turns into heat in the windings (I² R)${p.batteryR > 0 ? ` and ${f(pt.battery * pt.battery * p.batteryR, 0)} W in the battery and wires` : ''}.`}
        {v.rpm === 0 && pt.torque > 0 ? ' At stall nothing moves, so no power comes out.' : ''}
      </p>
    </div>
  )
}
