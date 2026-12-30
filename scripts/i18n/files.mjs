// Files whose text stays English: exports and drawings (read by machines or other teams), search words,
// the demo data, and the workbench for comparing animations.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const ENGLISH = [/^lab\//, /^i18n\//, /^handbook\//, /^beaver\//, /^lib\/i18n/, /^lib\/(step|solid|nest)\//, /^lib\/pit\/demo\.ts$/, /^lib\/(xlsx|stockExport|partsExport|testsExport|smartSearch|cotsMatch|meeting|monday|stockDraw|plateShape|thumb|video|roomKit)\.ts$/, /\.d\.ts$/, /\.js$/]
export const isEnglish = (file) => ENGLISH.some((r) => r.test(file))

export const readJson = (p, or) => (existsSync(join(ROOT, p)) ? JSON.parse(readFileSync(join(ROOT, p), 'utf8')) : or)
export const sources = (dir = join(ROOT, 'src')) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") ? [join(dir, e.name)] : []))
