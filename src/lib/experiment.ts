// The experiment page's maths (PROTO_DRIVE.md, "Experiment page"). Claude sends facts through the
// connector (the plan, each try's settings, measurements, result); everything here is worked out
// from the tests, so adding or fixing a try redraws it all.

import type { ParamDef, Prototype, Test, Value } from './proto'

export type Stage = 'play' | 'compare' | 'prove'
export const STAGES: Stage[] = ['play', 'compare', 'prove']
export const STAGE_WORD: Record<Stage, string> = { play: 'Play', compare: 'Compare', prove: 'Prove' }

export interface Plan {
  question?: string
  requirement?: string
  setup?: string
  steps?: string[]
  success?: string
  decision?: string
  /** The parameter being compared, by name ("Roller speed"). */
  vary?: string
  /** The main measure, by name ("Collection time"), and its unit. */
  measure?: string
  unit?: string
  lower_is_better?: boolean
  /** 0..1 */
  target_rate?: number
  target_value?: number
  /** The word for a try that worked, like "Collected". */
  ok_word?: string
  by_name?: string
  via?: string
  at?: string
}

export interface Conclusion {
  text: string
  by_name?: string
  via?: string
  at?: string
}

type Exp = Prototype & { plan?: Plan | null; stage?: Stage | null; deadline?: string | null; conclusion?: Conclusion | null }
export type ExpTest = Test & {
  measures?: Record<string, number> | null
  moments?: Record<string, number> | null
  fail_reason?: string | null
  unsure?: string[] | null
  drive_id?: string | null
  round?: string | null
  via?: string | null
}

export const planOf = (p: Prototype): Plan => ((p as Exp).plan ?? {}) as Plan
export const stageOf = (p: Prototype) => (p as Exp).stage ?? null
export const deadlineOf = (p: Prototype) => (p as Exp).deadline ?? null
export const conclusionOf = (p: Prototype) => (p as Exp).conclusion ?? null

const filled = (o: object | null | undefined) => !!o && Object.values(o).some((v) => v != null && v !== '' && !(Array.isArray(v) && !v.length))

/** Whether to show the experiment sections: a plan, a conclusion, or tries recorded the experiment way. */
export function hasExperiment(p: Prototype, tests: Test[]) {
  if (filled(planOf(p)) || conclusionOf(p)?.text) return true
  return (tests as ExpTest[]).some((t) => t.result === 'not_run' || t.fail_reason || t.drive_id || filled(t.moments) || filled(t.measures))
}

/** The Drive file id in a Drive link, or the id itself. */
export function driveIdOf(t: ExpTest) {
  if (t.drive_id) return t.drive_id
  const l = t.video_link ?? ''
  return /drive\.google\.com/.test(l) ? (/\/d\/([\w-]{10,})/.exec(l)?.[1] ?? /[?&]id=([\w-]{10,})/.exec(l)?.[1] ?? null) : null
}

// ---------- Proof ----------

const Z = 1.96

/** The Wilson score lower bound at 95%: the success rate we can be sure of from k of n. */
export function wilsonLower(k: number, n: number) {
  if (!n) return 0
  const p = k / n
  const z2 = Z * Z
  return (p + z2 / (2 * n) - Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n)
}

/** How many more successes in a row bring the lower bound up to the target, or null past 500. */
export function moreInARow(k: number, n: number, rate: number) {
  for (let m = 0; m <= 500; m++) if (wilsonLower(k + m, n + m) >= rate) return m
  return null
}

// ---------- Analysis ----------

export interface Setting {
  key: string
  value: Value
  num: number | null
  tries: ExpTest[]
  /** Worked. */
  ok: ExpTest[]
  /** Worked and met the target value (all that worked, with no target value). */
  good: ExpTest[]
  n: number
  avg: number | null
  min: number | null
  max: number | null
  unsure: boolean
  why: string[]
  pass: boolean
}

export interface Analysis {
  plan: Plan
  vary: ParamDef | null
  measure: string
  unit: string
  lower: boolean
  targetRate: number | null
  targetValue: number | null
  okWord: string
  all: ExpTest[]
  runs: ExpTest[]
  notRun: ExpTest[]
  noSetting: ExpTest[]
  settings: Setting[]
  numeric: boolean
  zone: { from: Setting; to: Setting; list: Setting[]; n: number } | null
  value: (t: ExpTest) => number | null
  meets: (t: ExpTest) => boolean
}

const lowerByName = (name: string) => /\b(time|times|sec|secs|seconds|cycle|ms)\b|\(s\)/i.test(name)
const isNum = (v: Value | undefined) => v != null && v !== '' && Number.isFinite(Number(v))

export function analyse(p: Prototype, tests: Test[], params: ParamDef[]): Analysis {
  const plan = planOf(p)
  const all = (tests as ExpTest[]).slice().sort((a, b) => a.n - b.n)
  const runs = all.filter((t) => t.result && t.result !== 'not_run')
  const notRun = all.filter((t) => t.result === 'not_run')

  // The main measure: the plan's, else the name most tests used.
  const counts = new Map<string, number>()
  for (const t of runs) if (t.measure_name && t.measure_value != null) counts.set(t.measure_name, (counts.get(t.measure_name) ?? 0) + 1)
  const measure = plan.measure || [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const lower = plan.lower_is_better ?? lowerByName(measure)
  const value = (t: ExpTest): number | null => {
    if (measure && t.measures && t.measures[measure] != null && Number.isFinite(Number(t.measures[measure]))) return Number(t.measures[measure])
    if (t.measure_value != null && (!measure || !t.measure_name || t.measure_name === measure)) return Number(t.measure_value)
    return null
  }
  const targetValue = plan.target_value ?? null
  const meets = (t: ExpTest) => {
    if (t.result !== 'worked') return false
    if (targetValue == null) return true
    const v = value(t)
    return v != null && (lower ? v <= targetValue : v >= targetValue)
  }

  // The parameter compared: the plan's, else the one with the most different values across tries.
  const byName = (n: string) => params.find((d) => d.name.toLowerCase() === n.toLowerCase()) ?? null
  let vary = plan.vary ? byName(plan.vary) : null
  if (!vary) {
    let best = 1
    for (const d of params) {
      const vals = new Set(runs.map((t) => t.values[d.id]).filter((v) => v != null && v !== '').map(String))
      if (vals.size > best || (vals.size === best && vals.size > 1 && d.key && !vary?.key)) {
        best = vals.size
        vary = d
      }
    }
  }

  const noSetting = vary ? runs.filter((t) => t.values[vary!.id] == null || t.values[vary!.id] === '') : []
  const groups = new Map<string, ExpTest[]>()
  if (vary) for (const t of runs) {
    const v = t.values[vary.id]
    if (v == null || v === '') continue
    const k = String(v)
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  const numeric = vary ? [...groups.keys()].every((k) => isNum(k)) && groups.size > 0 : false
  const settings: Setting[] = [...groups].map(([key, tries]) => {
    const ok = tries.filter((t) => t.result === 'worked')
    const good = tries.filter(meets)
    const vals = ok.map(value).filter((v): v is number => v != null)
    return {
      key,
      value: tries[0].values[vary!.id],
      num: numeric ? Number(key) : null,
      tries,
      ok,
      good,
      n: tries.length,
      avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
      min: vals.length ? Math.min(...vals) : null,
      max: vals.length ? Math.max(...vals) : null,
      unsure: tries.some((t) => (t.unsure ?? []).some((u) => u.toLowerCase() === vary!.name.toLowerCase())),
      why: tries.filter((t) => t.result === 'failed' || t.result === 'partly').map((t) => t.fail_reason || '').filter(Boolean),
      pass: tries.length > 0 && good.length === tries.length,
    }
  })
  if (numeric) settings.sort((a, b) => a.num! - b.num!)
  else if (vary?.kind === 'choice') settings.sort((a, b) => vary!.options.indexOf(a.key) - vary!.options.indexOf(b.key))

  // The zone: neighbouring settings where every try passed, the most tries in all. For settings
  // that aren't numbers it's the single passing setting with the most tries.
  let zone: Analysis['zone'] = null
  let cur: Setting[] = []
  for (const s of settings) {
    if (!s.pass) {
      cur = []
      continue
    }
    cur = numeric ? [...cur, s] : [s]
    const n = cur.reduce((a, b) => a + b.n, 0)
    if (!zone || n > zone.n) zone = { from: cur[0], to: s, list: [...cur], n }
  }

  return {
    plan,
    vary,
    measure,
    unit: plan.unit ?? '',
    lower,
    targetRate: plan.target_rate ?? null,
    targetValue,
    okWord: plan.ok_word?.trim() || 'Worked',
    all,
    runs,
    notRun,
    noSetting,
    settings,
    numeric,
    zone,
    value,
    meets,
  }
}

export const fmtNum = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 1000) / 1000))
export const fmtMeasure = (v: number, unit: string) => {
  const s = Math.abs(v) < 10 ? v.toFixed(2) : fmtNum(v)
  return unit ? `${s} ${unit}` : s
}
