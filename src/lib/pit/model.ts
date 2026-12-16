import type { Alliance, Battery, BattStatus, Check, EventData, Level, Match, NexusMatch, RankRow, Side } from './types'

// The pit app's sums, ported from Tom Moyal's steampunk-pit: our matches and the next one, queue
// times, the playoff bracket and where we stand in it, and a Statbotics-style projected finish.

// ---------- Formatting ----------

const pad = (n: number) => String(n).padStart(2, '0')
export const hm = (ts: number | null | undefined) => (ts ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '-')
/** Countdown text, like 4:05 or 1:02:30. */
export function fmtCD(ms: number) {
  if (ms <= 0) return 'now'
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const x = s % 60
  return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`
}
/** Elapsed time, like 12m or 1h 05m. */
export function fmtEl(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`
}
export const shortLabel = (l: string) =>
  String(l || '')
    .replace('Qualification ', 'Q')
    .replace('Qual ', 'Q')
    .replace('Playoff ', 'P')
    .replace('Match ', 'M')
    .replace('Final ', 'F')
    .replace('Practice ', 'PR')
export const pct = (p: number) => `${Math.round(p * 100)}%`
export const f1 = (x: number | null | undefined) => (x == null ? '-' : Number(x).toFixed(1))

export const LEVEL: Record<Level, number> = { pm: 0, qm: 1, ef: 2, qf: 3, sf: 4, f: 5 }
export function matchLabel(l: Level, s: number, n: number) {
  if (l === 'qm') return `Qual ${n}`
  if (l === 'pm') return `Practice ${n}`
  if (l === 'sf') return `Match ${s}${n > 1 ? ` (replay ${n})` : ''}`
  if (l === 'f') return `Final ${n}`
  return `${l.toUpperCase()} ${s}-${n}`
}

// ---------- Playoffs: 8-alliance double elimination ----------

export const BRACKET: Record<string, { feeds: [string, string]; round: string }> = {
  1: { feeds: ['A1', 'A8'], round: 'Upper round 1' },
  2: { feeds: ['A4', 'A5'], round: 'Upper round 1' },
  3: { feeds: ['A2', 'A7'], round: 'Upper round 1' },
  4: { feeds: ['A3', 'A6'], round: 'Upper round 1' },
  5: { feeds: ['L1', 'L2'], round: 'Lower round 2' },
  6: { feeds: ['L3', 'L4'], round: 'Lower round 2' },
  7: { feeds: ['W1', 'W2'], round: 'Upper round 2' },
  8: { feeds: ['W3', 'W4'], round: 'Upper round 2' },
  9: { feeds: ['L7', 'W6'], round: 'Lower round 3' },
  10: { feeds: ['L8', 'W5'], round: 'Lower round 3' },
  11: { feeds: ['W7', 'W8'], round: 'Upper final' },
  12: { feeds: ['W10', 'W9'], round: 'Lower round 4' },
  13: { feeds: ['L11', 'W12'], round: 'Lower final' },
  F: { feeds: ['W11', 'W13'], round: 'Finals' },
}
const LOWER = [5, 6, 9, 10, 12, 13]

export interface BracketMatch {
  n: number | 'F'
  feeds: [string, string]
  round: string
  m: PMatch | null
  dec?: PMatch
  ra: number | null
  ba: number | null
  elim: boolean
  winA?: number | null
  loseA?: number | null
  rs?: number
  bs?: number
}
export interface Finals extends BracketMatch {
  games: PMatch[]
  wins: Record<number, number>
  champ: number | null
}
export interface Playoffs {
  A: Alliance[]
  our: Alliance | null
  E: Record<string, BracketMatch> & { F: Finals }
  aNum: (list: number[]) => number | null
  st: {
    state: 'won' | 'out' | 'finals' | 'lower' | 'upper'
    text: string
    nextE: BracketMatch | null
    path: { win: BracketMatch | null; lose: BracketMatch | null } | null
    record: string
  } | null
  started: boolean
}

export const eName = (e: BracketMatch | null | undefined) => (e ? (e.n === 'F' ? 'Finals' : `M${e.n}`) : '')
export const sideLbl = (e: BracketMatch, i: 0 | 1) => {
  const a = i ? e.ba : e.ra
  return a ? `A${a}` : e.feeds[i]
}

function buildPlayoffs(data: EventData, all: PMatch[], T: number): Playoffs | null {
  const A = data.alliances
  if (!A || !A.length) return null
  const allyOf = new Map<number, number>()
  A.forEach((a) => a.teams.forEach((t) => allyOf.set(t, a.num)))
  const aNum = (list: number[]) => {
    for (const t of list || []) if (allyOf.has(t)) return allyOf.get(t)!
    return null
  }
  const our = A.find((a) => a.teams.includes(T)) ?? null
  const E = {} as Playoffs['E']
  const W: Record<string, number | null | undefined> = {}
  const L: Record<string, number | null | undefined> = {}
  const resolve = (f: string) => (f[0] === 'A' ? +f.slice(1) : ((f[0] === 'W' ? W : L)[f.slice(1)] ?? null))
  for (let n = 1; n <= 13; n++) {
    const ms = all.filter((m) => m.level === 'sf' && m.set === n).sort((a, b) => a.num - b.num)
    const dec = [...ms].reverse().find((m) => m.played && (m.winner === 'red' || m.winner === 'blue'))
    const cur = ms.find((m) => !m.played) ?? dec ?? ms[ms.length - 1] ?? null
    const ref = dec ?? cur
    const ra = ref ? aNum(ref.red) : resolve(BRACKET[n].feeds[0])
    const ba = ref ? aNum(ref.blue) : resolve(BRACKET[n].feeds[1])
    const e: BracketMatch = { n, ...BRACKET[n], m: cur, dec, ra, ba, elim: LOWER.includes(n) }
    if (dec) {
      const rw = dec.winner === 'red'
      e.winA = rw ? aNum(dec.red) : aNum(dec.blue)
      e.loseA = rw ? aNum(dec.blue) : aNum(dec.red)
      e.rs = dec.rs
      e.bs = dec.bs
      W[n] = e.winA
      L[n] = e.loseA
    }
    E[n] = e
  }
  const fms = all.filter((m) => m.level === 'f').sort((a, b) => a.num - b.num)
  const F: Finals = {
    n: 'F',
    ...BRACKET.F,
    games: fms,
    ra: fms[0] ? aNum(fms[0].red) : resolve('W11'),
    ba: fms[0] ? aNum(fms[0].blue) : resolve('W13'),
    wins: {},
    champ: null,
    m: fms.find((m) => !m.played) ?? null,
    elim: false,
  }
  fms.forEach((m) => {
    if (m.played && (m.winner === 'red' || m.winner === 'blue')) {
      const a = aNum(m.winner === 'red' ? m.red : m.blue)
      if (a) F.wins[a] = (F.wins[a] ?? 0) + 1
    }
  })
  const champ = Object.keys(F.wins).find((a) => F.wins[+a] >= 2)
  F.champ = champ ? +champ : null
  F.elim = Object.values(F.wins).some((w) => w >= 1)
  E.F = F

  let st: Playoffs['st'] = null
  if (our) {
    const n = our.num
    const sfLoss = Object.values(E).filter((e) => e.n !== 'F' && e.loseA === n).length
    const inF = F.ra === n || F.ba === n
    const fLoss = inF ? Object.entries(F.wins).filter(([a]) => +a !== n).reduce((x, [, w]) => x + w, 0) : 0
    const fWin = F.wins[n] ?? 0
    let state: NonNullable<Playoffs['st']>['state']
    let text: string
    if (F.champ === n) [state, text] = ['won', 'Event champions']
    else if (F.champ && inF) [state, text] = ['out', 'Event finalists']
    else if (sfLoss >= 2) [state, text] = ['out', 'Eliminated']
    else if (inF) [state, text] = ['finals', `Finals, series ${fWin}-${fLoss}`]
    else if (sfLoss === 1) [state, text] = ['lower', 'Lower bracket: the next loss is out']
    else [state, text] = ['upper', 'Upper bracket, unbeaten']
    let nextE: BracketMatch | null = null
    if (state !== 'out' && state !== 'won') {
      for (let k = 1; k <= 13; k++) {
        const e = E[k]
        if (!e.dec && (e.ra === n || e.ba === n)) {
          nextE = e
          break
        }
      }
      if (!nextE && inF) nextE = F
    }
    const goes = (k: number | 'F', pre: string) => Object.values(E).find((e) => e.feeds.includes(pre + k)) ?? null
    const path = nextE && nextE.n !== 'F' ? { win: goes(nextE.n, 'W'), lose: goes(nextE.n, 'L') } : null
    const wins = Object.values(E).filter((e) => e.n !== 'F' && e.winA === n).length + fWin
    st = { state, text, nextE, path, record: `${wins}-${sfLoss + fLoss}` }
  }
  const started = Object.values(E).some((e) => e.m || e.dec) || fms.length > 0
  return { A, our, E, aNum, st, started }
}

// ---------- Event stage ----------

export type Stage = 'pre' | 'quals' | 'selection' | 'playoffs' | 'done'
export const STAGE_LABEL: Record<Stage, string> = {
  pre: 'Before quals',
  quals: 'Qualifications',
  selection: 'Alliance selection',
  playoffs: 'Playoffs',
  done: 'Event complete',
}

// ---------- The model ----------

/** A match with our side of it worked out. */
export interface PMatch extends Match {
  nx?: NexusMatch
  start: number | null
  queue: number | null
  color: Side | null
  station?: number
  allies: number[]
  opps: number[]
  us?: number
  them?: number
  result?: 'W' | 'L' | 'T'
  winProb?: number
}

export interface Model {
  T: number
  all: PMatch[]
  ours: PMatch[]
  next: PMatch | null
  last: PMatch | null
  /** How far the field runs behind its schedule now, and how much worse than ~an hour ago. */
  delay: number | null
  delayTrend: number | null
  myRank: RankRow | null
  remainingQ: PMatch[]
  expWins: number | null
  proj: Record<number, { rank: number; rs: number }>
  epaRank: Record<number, number>
  P: Playoffs | null
  stage: Stage
}

const teamsKey = (r: number[], b: number[]) => {
  const a = [...r, ...b].filter(Boolean)
  return a.length === 6 ? [...a].sort((x, y) => x - y).join(',') : ''
}

export function buildModel(data: EventData, T: number, queueLeadMin: number, now = Date.now()): Model {
  const all: PMatch[] = data.matches.map((m) => ({ ...m, start: null, queue: null, color: null, allies: [], opps: [] }))
  if (data.nexus) {
    const idx = new Map<string, PMatch>()
    all.forEach((m) => {
      const k = teamsKey(m.red, m.blue)
      if (k) idx.set(k, m)
    })
    data.nexus.matches.forEach((nm) => {
      const m = idx.get(teamsKey(nm.red, nm.blue))
      if (m) m.nx = nm
    })
  }
  for (const m of all) {
    const nt = m.nx?.t ?? {}
    m.start = nt.estimatedStartTime ?? nt.estimatedOnFieldTime ?? m.pred ?? m.sched ?? null
    m.queue = nt.estimatedQueueTime ?? (m.start ? m.start - queueLeadMin * 60000 : null)
    m.color = m.red.includes(T) ? 'red' : m.blue.includes(T) ? 'blue' : null
    if (!m.color) continue
    const mine = m.color === 'red' ? m.red : m.blue
    m.station = mine.indexOf(T) + 1
    m.allies = mine
    m.opps = m.color === 'red' ? m.blue : m.red
    if (m.played && m.rs >= 0) {
      m.us = m.color === 'red' ? m.rs : m.bs
      m.them = m.color === 'red' ? m.bs : m.rs
      m.result = m.winner ? (m.winner === m.color ? 'W' : 'L') : m.us > m.them ? 'W' : m.us < m.them ? 'L' : 'T'
    }
    const p = data.sb.matches[m.key]?.redWin
    if (p != null) m.winProb = m.color === 'red' ? p : 1 - p
  }
  all.sort((a, b) => a.order - b.order)
  const ours = all.filter((m) => m.color)
  const next = ours.find((m) => !m.played) ?? null
  const last = [...ours].reverse().find((m) => m.played) ?? null
  const onField = all.find((m) => !m.played && m.sched)
  const delay = onField?.start && onField.sched ? onField.start - onField.sched : null
  const timed = all.filter((m) => m.played && m.sched && m.actual)
  const lastPlayed = timed[timed.length - 1]
  const hourAgo = timed.filter((m) => m.actual! < now - 50 * 60000).pop()
  const delayTrend = lastPlayed && hourAgo ? lastPlayed.actual! - lastPlayed.sched! - (hourAgo.actual! - hourAgo.sched!) : null
  const myRank = data.rankings?.rows.find((r) => r.team === T) ?? null
  const remainingQ = ours.filter((m) => !m.played && m.level === 'qm')
  const expWins = remainingQ.length && remainingQ.every((m) => m.winProb != null) ? remainingQ.reduce((s, m) => s + m.winProb!, 0) : null

  // Statbotics-style projection: ranking points so far, plus ~3 per expected win and ~1.1 in
  // bonus points for each qual left, divided by matches.
  const proj: Model['proj'] = {}
  if (data.rankings) {
    const exp: Record<number, { rp: number; n: number }> = Object.fromEntries(data.rankings.rows.map((r) => [r.team, { rp: r.extra || 0, n: r.played }]))
    for (const m of all) {
      if (m.level !== 'qm' || m.played) continue
      const p = data.sb.matches[m.key]?.redWin ?? 0.5
      m.red.forEach((n) => exp[n] && ((exp[n].rp += p * 3 + 1.1), exp[n].n++))
      m.blue.forEach((n) => exp[n] && ((exp[n].rp += (1 - p) * 3 + 1.1), exp[n].n++))
    }
    Object.entries(exp)
      .map(([n, x]) => [+n, x.n ? x.rp / x.n : 0] as const)
      .sort((a, b) => b[1] - a[1])
      .forEach(([n, rs], i) => (proj[n] = { rank: i + 1, rs }))
  }
  const epaRank: Record<number, number> = {}
  Object.entries(data.sb.teams)
    .sort((a, b) => b[1].epa - a[1].epa)
    .forEach(([n], i) => (epaRank[+n] = i + 1))

  const P = buildPlayoffs(data, all, T)
  const q = all.filter((m) => m.level === 'qm')
  const stage: Stage = P?.E.F.champ
    ? 'done'
    : P?.started
      ? 'playoffs'
      : data.alliances || (q.length && q.every((m) => m.played))
        ? 'selection'
        : q.length
          ? 'quals'
          : 'pre'
  return { T, all, ours, next, last, delay, delayTrend, myRank, remainingQ, expWins, proj, epaRank, P, stage }
}

// ---------- Nexus queue ----------

export const QSTEPS: [string, keyof NonNullable<NexusMatch['t']>, number][] = [
  ['Queuing soon', 'estimatedQueueTime', -10],
  ['Now queuing', 'estimatedQueueTime', 0],
  ['On deck', 'estimatedOnDeckTime', 0],
  ['On field', 'estimatedOnFieldTime', 0],
]
export const isHot = (m: PMatch, now = Date.now()) => /now queuing|on deck|on field/i.test(m.nx?.status ?? '') || (m.queue != null && now >= m.queue)

// ---------- Checklist and batteries ----------

export function checkProgress(m: { key: string } | null, checks: Record<string, Check>, list: string[]) {
  const doc = (m && checks[m.key]) || null
  const items = doc?.items ?? {}
  const total = list.length
  const n = list.filter((_, i) => items[`c${i}`]).length
  return { n, total, done: total > 0 && n === total, battery: doc?.battery ?? null, items }
}

export const BATT_WORD: Record<BattStatus, string> = { robot: 'In robot', ready: 'Ready', charging: 'Charging', resting: 'Resting', retired: 'Retired' }
const BORDER: Record<BattStatus, number> = { robot: 0, ready: 1, charging: 2, resting: 3, retired: 4 }
export const sortBatteries = (list: Battery[]) =>
  [...list].sort((a, b) => BORDER[a.status] - BORDER[b.status] || a.name.localeCompare(b.name, undefined, { numeric: true }))

export function battWarn(b: Battery, chargeMin: number, now = Date.now()) {
  const w: string[] = []
  const last = b.readings[b.readings.length - 1]
  if (b.status === 'charging' && now - b.since < chargeMin * 60000) w.push(`Only ${fmtEl(now - b.since)} on the charger, aim for ${chargeMin}m`)
  if (last?.v && last.v < 12.8) w.push(`Low voltage, ${last.v} V`)
  if (last?.ir && last.ir > 0.02) w.push(`High resistance, ${last.ir} Ω`)
  return w
}
export const battLabel = (b: Battery, chargeMin: number, now = Date.now()) =>
  b.status === 'charging' && now - b.since >= chargeMin * 60000 ? 'Charged' : BATT_WORD[b.status]
