// Motor lab: one motor (or a few on one gearbox) with every input that moves its curve.
// Same DC motor model as the rest of the calculator (calc.ts motorConsts), plus three things the
// robot tabs leave out: battery and wiring resistance (voltage sag), the controller's stator
// and supply current limits, and constants typed by hand.
// A sandbox: nothing here is saved or touches the team robot.

import { motorConsts, type Motor } from './calc'

export interface LabParams {
  motor: string // preset it started from
  freeRpm: number
  stallTorque: number // Nm
  stallCurrent: number // A
  freeCurrent: number // A
  datasheetV: number // V the datasheet numbers were measured at
  /** Type Kv, Kt and R by hand instead of working them out from the datasheet. */
  custom: boolean
  kv: number // RPM per V
  kt: number // Nm per A
  r: number // ohm
  batteryV: number // V, resting
  batteryR: number // ohm, battery + wires + PDH + breaker, the whole path
  duty: number // 0-1, percent output from code
  statorOn: boolean
  statorLimit: number // A per motor
  supplyOn: boolean
  supplyLimit: number // A per motor
  ratio: number // :1 reduction
  efficiency: number // gearbox, 0-1
  motors: number // on the gearbox
}

export type LabView = 'motor' | 'output'

/** Phoenix 6 defaults for a Kraken, the "Real robot" button. Check them against your own config. */
export const ROBOT_SETUP = { batteryR: 0.02, statorOn: true, statorLimit: 120, supplyOn: true, supplyLimit: 70 }

export function fromMotor(m: Motor, keep?: Partial<LabParams>): LabParams {
  const c = motorConsts(m)
  return {
    batteryV: 12,
    batteryR: 0,
    duty: 1,
    statorOn: false,
    statorLimit: 120,
    supplyOn: false,
    supplyLimit: 70,
    ratio: 1,
    efficiency: 1,
    motors: 1,
    ...keep,
    motor: m.name,
    freeRpm: m.freeRpm,
    stallTorque: m.stallTorque,
    stallCurrent: m.stallCurrent,
    freeCurrent: m.freeCurrent,
    datasheetV: 12,
    custom: false,
    kv: c.kv,
    kt: c.kt,
    r: c.r,
  }
}

/** Kv, Kt and R in use: typed by hand, or from the datasheet as the other tabs do it. */
export function labConsts(p: LabParams) {
  if (p.custom) return { kv: p.kv, kt: p.kt, r: p.r }
  return motorConsts({ name: p.motor, freeRpm: p.freeRpm, stallTorque: p.stallTorque, stallCurrent: p.stallCurrent, freeCurrent: p.freeCurrent }, p.datasheetV)
}

export interface LabPoint {
  motorRpm: number
  /** Duty the controller really gives after the current limits, 0-1. */
  duty: number
  limit: 'stator' | 'supply' | null
  stator: number // A per motor
  supply: number // A per motor, out of the PDH
  battery: number // A, all motors
  busV: number // V at the PDH after sag
  motorV: number // V at the motor windings
  torque: number // Nm per motor
}

/**
 * Stator current at a motor speed and duty, with the battery sagging under every motor:
 * I = (D Vb - n/Kv) / (R + N D² Rb). The N D² Rb term is the battery resistance seen through the
 * controller: each motor pulls D I from the battery, and D times that sag reaches the windings.
 */
function statorAt(p: LabParams, c: { kv: number; r: number }, n: number, d: number) {
  return Math.max(0, (d * p.batteryV - n / c.kv) / (c.r + p.motors * d * d * p.batteryR))
}

/** One motor speed. The controller lowers its duty until both current limits hold, the way a Talon FX does. */
export function labPoint(p: LabParams, n: number): LabPoint {
  const c = labConsts(p)
  const ok = (d: number) => {
    const i = statorAt(p, c, n, d)
    return (!p.statorOn || i <= p.statorLimit + 1e-9) && (!p.supplyOn || d * i <= p.supplyLimit + 1e-9)
  }
  let d = p.duty
  let limit: LabPoint['limit'] = null
  if (!ok(d)) {
    let lo = 0
    let hi = d
    for (let k = 0; k < 50; k++) {
      const mid = (lo + hi) / 2
      if (ok(mid)) lo = mid
      else hi = mid
    }
    d = lo
    const i = statorAt(p, c, n, d)
    limit = p.statorOn && i >= p.statorLimit - 0.5 ? 'stator' : 'supply'
  }
  const stator = statorAt(p, c, n, d)
  const supply = d * stator
  const battery = supply * p.motors
  const busV = p.batteryV - battery * p.batteryR
  return { motorRpm: n, duty: d, limit, stator, supply, battery, busV, motorV: d * busV, torque: Math.max(0, c.kt * (stator - p.freeCurrent)) }
}

/** No-load motor speed: the motor still draws its free current through R and the battery. */
export function labFreeRpm(p: LabParams) {
  const c = labConsts(p)
  return Math.max(0, c.kv * (p.duty * p.batteryV - p.freeCurrent * (c.r + p.motors * p.duty * p.duty * p.batteryR)))
}

/** Speed, torque and power in the view's terms: one motor at its shaft, or every motor through the gearbox. */
export function inView(p: LabParams, pt: LabPoint, view: LabView) {
  const atOut = view === 'output'
  const rpm = atOut ? pt.motorRpm / p.ratio : pt.motorRpm
  const torque = atOut ? pt.torque * p.motors * p.ratio * p.efficiency : pt.torque
  const power = (torque * rpm * 2 * Math.PI) / 60
  // Efficiency counts the power taken from the battery, so sag and the gearbox show up in it.
  const out = atOut ? power : power * p.motors
  const input = p.batteryV * pt.battery
  return { rpm, torque, power, efficiency: input > 0 ? out / input : 0 }
}

export type LabRow = LabPoint & ReturnType<typeof inView>

/** Rows on a shared speed grid in view units, so several curves can share one chart and tooltip. NaN past this curve's free speed. */
export function labCurve(p: LabParams, view: LabView, grid: number[]): (LabRow | null)[] {
  const top = labFreeRpm(p)
  const scale = view === 'output' ? p.ratio : 1
  return grid.map((x) => {
    const n = x * scale
    if (n > top + 1e-6) return null
    const pt = labPoint(p, n)
    return { ...pt, ...inView(p, pt, view) }
  })
}

/** Top of the speed axis in view units. */
export const labTop = (p: LabParams, view: LabView) => labFreeRpm(p) / (view === 'output' ? p.ratio : 1)

export const labGrid = (top: number, points = 121) => Array.from({ length: points }, (_, i) => (top * i) / (points - 1))

export interface LabSummary {
  stallTorque: number
  freeRpm: number
  peakPower: number
  peakPowerRpm: number
  peakEff: number
  peakEffRpm: number
  maxBattery: number
  lowestBusV: number
  /** Speeds, in view units, where each limit holds the current. Null if it never bites. */
  stator: [number, number] | null
  supply: [number, number] | null
}

export function summarize(p: LabParams, view: LabView): LabSummary | null {
  const top = labTop(p, view)
  if (!(top > 0)) return null
  const rows = labCurve(p, view, labGrid(top, 401)).filter((r): r is LabRow => r != null)
  const pk = (get: (r: LabRow) => number) => rows.reduce((a, b) => (get(b) > get(a) ? b : a))
  const pw = pk((r) => r.power)
  const ef = pk((r) => r.efficiency)
  const span = (kind: LabPoint['limit']): [number, number] | null => {
    const hit = rows.filter((r) => r.limit === kind)
    return hit.length ? [hit[0].rpm, hit[hit.length - 1].rpm] : null
  }
  return {
    stallTorque: rows[0].torque,
    freeRpm: top,
    peakPower: pw.power,
    peakPowerRpm: pw.rpm,
    peakEff: ef.efficiency,
    peakEffRpm: ef.rpm,
    maxBattery: Math.max(...rows.map((r) => r.battery)),
    lowestBusV: Math.min(...rows.map((r) => r.busV)),
    stator: span('stator'),
    supply: span('supply'),
  }
}

/** Plain names and units for the fields, for the list of what a pin changed. */
export const LAB_FIELDS: { key: keyof LabParams; label: string; unit?: string; fmt?: (v: number) => string }[] = [
  { key: 'freeRpm', label: 'free speed', unit: 'RPM' },
  { key: 'stallTorque', label: 'stall torque', unit: 'Nm' },
  { key: 'stallCurrent', label: 'stall current', unit: 'A' },
  { key: 'freeCurrent', label: 'free current', unit: 'A' },
  { key: 'datasheetV', label: 'datasheet voltage', unit: 'V' },
  { key: 'kv', label: 'Kv', unit: 'RPM/V' },
  { key: 'kt', label: 'Kt', unit: 'Nm/A' },
  { key: 'r', label: 'R', unit: 'Ω' },
  { key: 'batteryV', label: 'battery', unit: 'V' },
  { key: 'batteryR', label: 'battery resistance', unit: 'Ω' },
  { key: 'duty', label: 'output', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'statorLimit', label: 'stator limit', unit: 'A' },
  { key: 'supplyLimit', label: 'supply limit', unit: 'A' },
  { key: 'ratio', label: 'ratio', fmt: (v) => `${+v.toFixed(2)}:1` },
  { key: 'efficiency', label: 'gearbox efficiency', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'motors', label: 'motors' },
]

/** How a pinned setup differs from now, in words: "output 50%, stator limit off". */
export function describeDiff(pin: LabParams, now: LabParams): string[] {
  const out: string[] = []
  if (pin.motor !== now.motor) out.push(pin.motor)
  if (pin.custom !== now.custom) out.push(pin.custom ? 'constants by hand' : 'constants from datasheet')
  const show = (f: (typeof LAB_FIELDS)[number], v: number) => (f.fmt ? f.fmt(v) : `${+v.toFixed(4)}${f.unit ? ` ${f.unit}` : ''}`)
  for (const f of LAB_FIELDS) {
    if ((f.key === 'kv' || f.key === 'kt' || f.key === 'r') && !pin.custom) continue
    if (f.key === 'statorLimit' && !pin.statorOn) continue
    if (f.key === 'supplyLimit' && !pin.supplyOn) continue
    const a = pin[f.key] as number
    const b = now[f.key] as number
    if (Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(b))) out.push(`${f.label} ${show(f, a)}`)
  }
  if (pin.statorOn !== now.statorOn) out.push(pin.statorOn ? `stator limit ${pin.statorLimit} A` : 'no stator limit')
  if (pin.supplyOn !== now.supplyOn) out.push(pin.supplyOn ? `supply limit ${pin.supplyLimit} A` : 'no supply limit')
  return [...new Set(out)]
}

/**
 * Motor speed where the current limit lets go: below it the controller cuts its duty to hold the
 * limit, above it the motor gets the full percent output you asked for. Exact, from the stator
 * current formula solved for speed: n = Kv (D Vb - I (R + N D² Rb)), with I the tighter of the
 * stator limit and the supply limit seen in the motor (supply limit / D). Null if no limit bites.
 */
export function limitKnee(p: LabParams): { rpm: number; kind: 'stator' | 'supply'; stator: number } | null {
  const c = labConsts(p)
  const stator = p.statorOn ? p.statorLimit : Infinity
  const supply = p.supplyOn ? p.supplyLimit / p.duty : Infinity
  const i = Math.min(stator, supply)
  if (!Number.isFinite(i)) return null
  const rpm = c.kv * (p.duty * p.batteryV - i * (c.r + p.motors * p.duty * p.duty * p.batteryR))
  if (!(rpm > 0)) return null
  return { rpm, kind: stator <= supply ? 'stator' : 'supply', stator: i }
}
