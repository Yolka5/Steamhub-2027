import { fileSafe, partName, saveFile, sizeText, statusWord, type Part, type Robot, type Subsystem } from './mfg'
import { writeXlsx, type Cell, type Sheet } from './xlsx'
import { inEnglish } from './i18n'

// A subsystem's parts to a spreadsheet: the made ones and the bought ones on a tab each, in the
// order they're shown on the page, with filter arrows on the header.

type Col = [head: string, width: number, value: (p: Part) => Cell]
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '')

const table = (name: string, cols: Col[], items: Part[]): Sheet => ({
  name,
  rows: [cols.map((c) => c[0]), ...items.map((p) => cols.map((c) => c[2](p)))],
  widths: cols.map((c) => c[1]),
  filter: true,
})

export function partSheets(parts: Part[], nameOf: (id: string | null) => string | null | undefined): Sheet[] {
  const head: Col[] = [
    ['Part', 8, (p) => p.part_no],
    ['Name', 34, (p) => partName(p)],
    ['Qty', 6, (p) => p.qty],
  ]
  const made: Col[] = [
    ...head,
    ['Machine', 10, (p) => p.machine],
    ['Material', 24, (p) => p.material],
    ['Size (mm)', 22, (p) => (p.size?.length ? sizeText(p.size.map(Number)) : '')],
    ['Status', 12, (p) => (p.released_at ? statusWord(p) : 'In design')],
    ['Urgent', 8, (p) => (p.urgent ? 'Yes' : '')],
    ['Assigned to', 18, (p) => (p.assignee_id ? nameOf(p.assignee_id) : '')],
    ['Made by', 18, (p) => p.maker_name],
    ['Released', 11, (p) => day(p.released_at)],
    ['Done', 11, (p) => day(p.done_at)],
    ['Weight each (g)', 14, (p) => (p.os_mass_g == null ? null : Math.round(Number(p.os_mass_g)))],
    ['Notes', 40, (p) => p.notes],
  ]
  const bought: Col[] = [...head, ['Status', 12, (p) => statusWord(p)], ['Collected by', 18, (p) => p.maker_name], ['Notes', 40, (p) => p.notes]]
  const a = parts.filter((p) => p.machine !== 'Bought')
  const b = parts.filter((p) => p.machine === 'Bought')
  const out: Sheet[] = []
  if (a.length || !b.length) out.push(table('Made', made, a))
  if (b.length) out.push(table('Bought', bought, b))
  return out
}

export function savePartsFile(parts: Part[], ctx: { robot: Robot; sub: Subsystem }, nameOf: (id: string | null) => string | null | undefined) {
  saveFile(`${fileSafe(`${ctx.robot.name} ${ctx.sub.number} ${ctx.sub.name} parts ${new Date().toISOString().slice(0, 10)}`)}.xlsx`, writeXlsx(inEnglish(() => partSheets(parts, nameOf))))
}
