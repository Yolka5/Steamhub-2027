import type { ExpTest } from './experiment'
import { fileSafe, saveFile } from './mfg'
import { clipsOf, RESULT_WORD, type ParamDef, type Prototype, type Test } from './proto'
import { writeXlsx, type Cell } from './xlsx'
import { inEnglish } from './i18n'

// A prototype's tests to a spreadsheet: one row per test, one column per parameter and measured
// number, for charts of your own or a report. Linked videos come as links; the rest play in Steamhub.

const filled = (v: unknown) => v !== undefined && v !== null && v !== ''

export function testRows(tests: Test[], params: ParamDef[]): Cell[][] {
  const list = (tests as ExpTest[]).slice().sort((a, b) => a.n - b.n)
  const used = params.filter((d) => list.some((t) => filled(t.values[d.id])))
  const measures = [...new Set(list.flatMap((t) => [filled(t.measure_value) ? t.measure_name || 'Measured' : null, ...Object.keys(t.measures ?? {})]))].filter((m): m is string => !!m)
  const measured = (t: ExpTest, m: string): Cell => t.measures?.[m] ?? ((t.measure_name || 'Measured') === m ? t.measure_value : null)
  const value = (t: ExpTest, d: ParamDef): Cell => {
    const v = t.values[d.id]
    if (!filled(v)) return null
    if (d.kind === 'bool') return v ? 'Yes' : 'No'
    return d.kind === 'number' && Number.isFinite(Number(v)) ? Number(v) : String(v)
  }
  const reasons = list.some((t) => t.fail_reason)
  return [
    ['Test', 'Day', 'By', ...used.map((d) => (d.unit ? `${d.name} (${d.unit})` : d.name)), 'Result', 'Score', ...measures, ...(reasons ? ['Why it failed'] : []), 'Note', 'Video'],
    ...list.map((t): Cell[] => [
      t.n,
      t.at.slice(0, 10),
      t.by_name,
      ...used.map((d) => value(t, d)),
      t.result ? RESULT_WORD[t.result] : null,
      t.score,
      ...measures.map((m) => measured(t, m)),
      ...(reasons ? [t.fail_reason ?? null] : []),
      t.note,
      clipsOf(t).map((c) => c.link).filter(Boolean).join(' '),
    ]),
  ]
}

export function saveTestsFile(proto: Prototype, tests: Test[], params: ParamDef[]) {
  const rows = inEnglish(() => testRows(tests, params))
  const widths = rows[0].map((h, i) => Math.min(44, Math.max(String(h ?? '').length + 3, ...rows.slice(1).map((r) => String(r[i] ?? '').length + 1))))
  saveFile(`${fileSafe(`${proto.name} tests ${new Date().toISOString().slice(0, 10)}`)}.xlsx`, writeXlsx([{ name: 'Tests', rows, widths, filter: true }]))
}
