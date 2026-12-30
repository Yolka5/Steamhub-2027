// A table card's rows, columns and sums. No browser in here (scripts/beaver/model.test.mjs).
//
// Every cell is its own field, c:<row>:<column>, so two people can fill one table at once. r:<row> and
// k:<column> hold the order; null takes one off.
import type { Fields } from './model'

const list = (f: Fields, p: 'r:' | 'k:') =>
  Object.keys(f)
    .filter((k) => k.startsWith(p) && typeof f[k] === 'number')
    .sort((a, b) => Number(f[a]) - Number(f[b]) || (a < b ? -1 : 1))
    .map((k) => k.slice(2))
export const gridOf = (f: Fields) => ({ rows: list(f, 'r:'), cols: list(f, 'k:') })
export const letter = (i: number): string => (i > 25 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const column = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

const number = (s: string) => {
  const t = s.trim().replace(/(\d),(?=\d{3})/g, '$1')
  return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null
}
export const isNumber = (s: string) => number(s) !== null

/** What a cell shows: its text, or the answer when it starts with "=". */
export function shows(f: Fields, r: number, c: number, grid = gridOf(f), seen: ReadonlySet<string> = new Set()): string {
  const raw = String(f[`c:${grid.rows[r]}:${grid.cols[c]}`] ?? '')
  if (!raw.startsWith('=')) return raw
  const me = `${r}:${c}`
  if (seen.has(me)) return 'Loop'
  const deeper = new Set(seen).add(me)
  const cell = (ref: string) => {
    const [, l, n] = /^([a-z]+)(\d+)$/i.exec(ref)!
    const [y, x] = [Number(n) - 1, column(l)]
    if (!grid.rows[y] || !grid.cols[x]) throw new Error('No such cell')
    return shows(f, y, x, grid, deeper)
  }
  const values = (from: string, to: string) => {
    const [a, b] = [from, to].map((s) => /^([a-z]+)(\d+)$/i.exec(s)!)
    const [x0, x1] = [column(a[1]), column(b[1])].sort((p, q) => p - q)
    const [y0, y1] = [Number(a[2]) - 1, Number(b[2]) - 1].sort((p, q) => p - q)
    const out: string[] = []
    for (let y = Math.max(0, y0); y <= Math.min(y1, grid.rows.length - 1); y++) for (let x = Math.max(0, x0); x <= Math.min(x1, grid.cols.length - 1); x++) out.push(shows(f, y, x, grid, deeper))
    return out
  }
  const all = raw.slice(1).match(/\d+\.?\d*|\.\d+|[a-z]+\d+|[a-z]+|[-+*/^():,%]/gi) ?? []
  if (all.join('') !== raw.slice(1).replace(/\s/g, '')) return 'Check it'
  let i = 0
  const loop = (s: string) => {
    if (s === 'Loop') throw new Error('Loop')
    return s
  }
  const isRef = (t?: string) => !!t && /^[a-z]+\d+$/i.test(t)
  const one = (): number => {
    const t = all[i++]
    if (t === undefined) throw new Error('Check it')
    if (t === '-') return -power()
    if (t === '+') return power()
    if (t === '(') {
      const v = sum()
      if (all[i++] !== ')') throw new Error('Check it')
      return v
    }
    if (/^[\d.]/.test(t)) return Number(t)
    if (isRef(t)) {
      const s = loop(cell(t))
      const v = s.trim() === '' ? 0 : number(s)
      if (v === null) throw new Error('Not a number')
      return v
    }
    if (all[i++] !== '(') throw new Error('Check it')
    const got: number[] = []
    while (all[i] !== ')') {
      if (i >= all.length) throw new Error('Check it')
      if (isRef(all[i]) && all[i + 1] === ':' && isRef(all[i + 2])) {
        for (const s of values(all[i], all[i + 2])) {
          const v = number(loop(s))
          if (v !== null) got.push(v)
        }
        i += 3
      } else got.push(sum())
      if (all[i] === ',') i++
    }
    i++
    const total = got.reduce((a, b) => a + b, 0)
    switch (t.toUpperCase()) {
      case 'SUM': return total
      case 'AVERAGE':
      case 'AVG': if (!got.length) throw new Error('No numbers'); return total / got.length
      case 'MIN': return got.length ? Math.min(...got) : 0
      case 'MAX': return got.length ? Math.max(...got) : 0
      case 'COUNT': return got.length
      case 'ROUND': { const k = 10 ** (got[1] ?? 0); return Math.round(got[0] * k) / k }
      case 'SQRT': return Math.sqrt(got[0])
      case 'ABS': return Math.abs(got[0])
    }
    throw new Error('Check it')
  }
  const percent = () => {
    let v = one()
    while (all[i] === '%') {
      i++
      v /= 100
    }
    return v
  }
  const power = (): number => {
    const v = percent()
    if (all[i] !== '^') return v
    i++
    return v ** power()
  }
  const times = () => {
    let v = power()
    while (all[i] === '*' || all[i] === '/') v = all[i++] === '*' ? v * power() : v / power()
    return v
  }
  const sum = (): number => {
    let v = times()
    while (all[i] === '+' || all[i] === '-') v = all[i++] === '+' ? v + times() : v - times()
    return v
  }
  try {
    const v = sum()
    if (i < all.length) return 'Check it'
    if (!Number.isFinite(v)) return 'Divided by 0'
    return String(Math.round(v * 1e6) / 1e6)
  } catch (e) {
    return (e as Error).message
  }
}
