import { useMemo, useState } from 'react'
import { Help } from '../../components/Help'
import { LineChart, type Series } from '../../components/LineChart'
import { NumField } from '../../components/NumField'
import { Select } from '../../components/Select'
import { Working } from '../../components/Working'
import { MOTORS } from '../../lib/calcDefaults'
import { HELP } from '../../lib/calcHelp'
import { describeDiff, fromMotor, labConsts, labCurve, labGrid, labTop, ROBOT_SETUP, summarize, type LabParams, type LabRow, type LabView } from '../../lib/motorLab'
import { labWorking } from '../../lib/workings'
import { f, Seg, Stat } from './shared'

// The motor lab: every input that moves a motor's curve, on one screen, in a sandbox.

const whole = (n: number) => String(Math.round(n))

type Metric = 'torque' | 'power' | 'stator' | 'supply' | 'efficiency' | 'busV'

const METRICS: { id: Metric; name: string; slot: number; unit: string; get: (r: LabRow) => number; fmt?: (n: number) => string }[] = [
  { id: 'torque', name: 'Torque', slot: 1, unit: 'Nm', get: (r) => r.torque },
  { id: 'power', name: 'Power', slot: 3, unit: 'W', get: (r) => r.power },
  { id: 'stator', name: 'Stator A', slot: 2, unit: 'A', get: (r) => r.stator },
  { id: 'supply', name: 'Supply A', slot: 5, unit: 'A', get: (r) => r.supply },
  { id: 'efficiency', name: 'Efficiency', slot: 6, unit: '%', get: (r) => r.efficiency * 100, fmt: whole },
  { id: 'busV', name: 'Battery V', slot: 4, unit: 'V', get: (r) => r.busV },
]

const MAX_PINS = 3

interface Pin {
  n: number
  params: LabParams
}

export function MotorLabTab() {
  const [p, setP] = useState<LabParams>(() => fromMotor(MOTORS[0]))
  const [view, setView] = useState<LabView>('motor')
  const [pins, setPins] = useState<Pin[]>([])
  const [pinMetric, setPinMetric] = useState<Metric>('torque')
  const [note, setNote] = useState<string | null>(null)
  const edit = (patch: Partial<LabParams>) => setP((x) => ({ ...x, ...patch }))
  const c = labConsts(p)

  const sum = useMemo(() => summarize(p, view), [p, view])
  const top = Math.max(labTop(p, view), ...pins.map((pin) => labTop(pin.params, view)))
  const grid = useMemo(() => labGrid(top > 0 ? top : 1), [top])
  const rows = useMemo(() => labCurve(p, view, grid), [p, view, grid])
  const metric = METRICS.find((m) => m.id === pinMetric)!

  const pts = (rs: (LabRow | null)[], get: (r: LabRow) => number) => rs.map((r, i) => [grid[i], r ? get(r) : NaN] as [number, number])
  const series: Series[] = [
    ...METRICS.map((m) => ({
      name: m.id === 'supply' ? 'Supply A per motor' : m.id === 'stator' ? 'Stator A per motor' : m.name,
      slot: m.slot,
      unit: m.unit,
      fmt: m.fmt,
      off: m.id !== 'torque' && m.id !== 'power',
      points: pts(rows, m.get),
    })),
    ...pins.map((pin) => ({
      name: `${metric.name}, pin ${pin.n}`,
      slot: metric.slot,
      unit: metric.unit,
      fmt: metric.fmt,
      dashed: true,
      points: pts(labCurve(pin.params, view, grid), metric.get),
    })),
  ]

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
  const xLabel = atOut ? 'Output RPM' : 'Motor RPM'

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
          markerX={sum?.peakPowerRpm}
          markerLabel="Peak power"
          empty="Nothing to draw at these settings."
        />

        <h2 className="section__title">Pinned curves</h2>
        <Help text={HELP.labPins} className="help--block" />
        {pins.length === 0 ? (
          <p className="soft">Pin this curve, then change something to see the difference.</p>
        ) : (
          <>
            <div className="lab-pinmetric">
              <Seg label="Pinned curves show" value={pinMetric} onChange={setPinMetric} options={METRICS.map((m) => ({ value: m.id, label: m.name }))} />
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
