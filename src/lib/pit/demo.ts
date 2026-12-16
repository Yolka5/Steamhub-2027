import { BRACKET, LEVEL, matchLabel } from './model'
import type { Alliance, Breakdown, EventData, Level, Match, MatchPred, NexusMatch, RankRow, TeamHistory, TeamStats } from './types'

// A made-up district event to try every part of the Pit on, before a real event is picked or when
// the server can't be reached. Every stat here is invented. The event runs on the clock: quals
// started 50 minutes ago, so the next match, the queue and the alerts all move for real.

export type DemoPhase = 'quals' | 'selection' | 'playoffs'

const LS_BASE = 'pit.demo.base'
function stamp(key: string, maxAgeMs: number, backMs: number, now: number) {
  let base = 0
  try {
    base = Number(localStorage.getItem(key)) || 0
  } catch {
    /* private mode */
  }
  if (!base || now - base > maxAgeMs || base > now) {
    base = now - backMs
    try {
      localStorage.setItem(key, String(base))
    } catch {
      /* private mode */
    }
  }
  return base
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const TEAMS = [1577, 1690, 2231, 1574, 3339, 4590, 5654, 1937, 2630, 3075, 4338, 1942, 5990, 6738, 7039, 4744, 3083, 2212, 5951, 8175, 6230, 1943, 3211, 4661]
const EG: Record<string, number> = { Climb: 12, Park: 2, None: 0 }

function teamStats(n: number) {
  const r = rng(n * 7 + 3)
  const epa = n === 1577 ? 54 : Math.round(20 + rng(n)() * 50)
  const auto = epa * (0.18 + r() * 0.1)
  const endgame = epa * (0.12 + r() * 0.12)
  const teleop = epa - auto - endgame
  const start = epa * (0.72 + r() * 0.4)
  const noise = Array.from({ length: 13 }, () => (r() - 0.5) * 6)
  const trend = (p: number) =>
    Array.from({ length: p + 1 }, (_, i) => (i === p ? epa : Math.max(5, start + (epa - start) * (i / Math.max(1, p)) + (i ? noise[i] : 0))))
  const opr = epa * (0.9 + r() * 0.2)
  const dpr = 18 + r() * 26
  return { epa, auto, teleop, endgame, trend, climbP: Math.min(0.95, endgame / 14), opr, dpr, ccwm: opr - dpr }
}

function history(n: number): TeamHistory {
  const r = rng(n * 13 + 1)
  const evs = ['District event 1', 'District event 2', 'District championship']
  const names = ['Excellence in Engineering', 'Quality', 'Industrial Design', 'Innovation in Control', 'Creativity', 'Autonomous', 'Engineering Inspiration', 'Team Spirit', 'Gracious Professionalism']
  const played = n === 1577 ? 2 : 1 + Math.floor(r() * 2)
  const events: TeamHistory['events'] = []
  for (let i = 0; i < played; i++) {
    const of = 30 + Math.floor(r() * 16)
    const rank = 1 + Math.floor(r() * of)
    const w = 3 + Math.floor(r() * 7)
    events.push({
      name: evs[i],
      week: i * 2 + 1,
      rank,
      of,
      record: `${w}-${11 - w}-0`,
      award: r() < 0.35 ? names[Math.floor(r() * names.length)] : null,
      playoffs: rank <= 8 || r() < 0.5 ? ['Won event', 'Finalist', 'Lost upper final', 'Lost in round 2', 'Lost in round 1'][Math.floor(r() * 5)] : 'Not picked',
    })
  }
  const awards: TeamHistory['awards'] = []
  for (let y = 2026; y >= 2023; y--) if (r() < 0.45) awards.push({ name: names[Math.floor(r() * names.length)], event: evs[Math.floor(r() * 3)], year: y })
  return { rookie: 2000 + Math.floor(r() * 23), events, awards }
}

export function demoEvent(phase: DemoPhase, now = Date.now()): EventData {
  const po = phase === 'playoffs'
  const sel = phase === 'selection'
  let base = stamp(LS_BASE, 6 * 3600e3, 50 * 60000, now)
  if (po || sel) base = now - (54 * 7 + 90) * 60000 // every qual played
  const r = rng(1577)
  const others = TEAMS.filter((x) => x !== 1577)
  const gap = 7 * 60000
  const TS = Object.fromEntries(TEAMS.map((n) => [n, teamStats(n)]))
  const sumE = (list: number[], k: 'epa' | 'auto' | 'teleop' | 'endgame' = 'epa') => list.reduce((s, n) => s + TS[n][k], 0)
  const winP = (rs: number, bs: number) => 1 / (1 + Math.exp(-(rs - bs) / 18))
  const matches: Match[] = []
  const sbm: Record<string, MatchPred> = {}

  const splitBd = (list: number[], total: number, foul: number, rr: () => number): Breakdown => {
    const robots = list.map((n) => {
      const p = TS[n].climbP
      const x = rr()
      return x < p ? 'Climb' : x < p + 0.3 ? 'Park' : 'None'
    })
    const endgame = robots.reduce((s, x) => s + EG[x], 0)
    const leave = list.filter(() => rr() < 0.9).length * 3
    const auto = Math.max(leave, Math.round(total * (0.18 + rr() * 0.08)))
    const teleop = Math.max(0, total - auto - endgame - foul)
    return {
      auto,
      teleop,
      endgame,
      fouls: foul,
      robots,
      bonuses: [
        { name: 'Auto', got: auto >= 28 },
        { name: 'Scoring', got: teleop >= 62 },
        { name: 'Endgame', got: endgame >= 26 },
      ],
    }
  }
  const predBd = (list: number[]) => ({ auto: sumE(list, 'auto'), teleop: sumE(list, 'teleop'), endgame: sumE(list, 'endgame') })

  for (let i = 1; i <= 54; i++) {
    const pool = others
      .map((n) => [r(), n] as const)
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1])
    const six = pool.slice(0, 6)
    if (i % 6 === 3) six[i % 4 === 1 ? 1 : 4] = 1577
    const red = six.slice(0, 3)
    const blue = six.slice(3)
    const sched = base + (i - 1) * gap
    const start = sched + Math.min(i, 25) * 24000
    const played = start + 3 * 60000 < now
    const pr = sumE(red)
    const pb = sumE(blue)
    const rr = rng(i * 101 + 7)
    const fr = i % 5 === 0 ? 6 : 0
    const fb = i % 7 === 0 ? 3 : 0
    const a = Math.max(20, Math.round(pr + (rr() - 0.5) * 40)) + fr
    const b = Math.max(20, Math.round(pb + (rr() - 0.5) * 40)) + fb
    const m: Match = {
      key: `demo_qm${i}`,
      level: 'qm',
      num: i,
      set: 1,
      label: `Qual ${i}`,
      red,
      blue,
      rs: played ? a : -1,
      bs: played ? b : -1,
      winner: played ? (a > b ? 'red' : a < b ? 'blue' : '') : '',
      played,
      sched,
      pred: start,
      actual: played ? start : null,
      order: 10100 + i,
    }
    if (played) {
      m.bd = { red: splitBd(red, a, fr, rr), blue: splitBd(blue, b, fb, rr) }
      for (const s of ['red', 'blue'] as const) {
        const x = m.bd[s]
        x.rp = (m.winner === s ? 3 : !m.winner ? 1 : 0) + (x.bonuses ?? []).filter((y) => y.got).length
      }
    }
    matches.push(m)
    sbm[m.key] = { redWin: winP(pr, pb), redScore: pr, blueScore: pb, redBd: predBd(red), blueBd: predBd(blue) }
  }

  const st = Object.fromEntries(TEAMS.map((n) => [n, { w: 0, l: 0, t: 0, rp: 0, p: 0 }]))
  for (const m of matches) {
    if (!m.played) continue
    for (const [side, list] of [['red', m.red], ['blue', m.blue]] as const) {
      const us = side === 'red' ? m.rs : m.bs
      const them = side === 'red' ? m.bs : m.rs
      for (const n of list) {
        const s = st[n]
        s.p++
        if (us > them) s.w++
        else if (us < them) s.l++
        else s.t++
        s.rp += m.bd![side].rp ?? 0
      }
    }
  }
  const rows: RankRow[] = TEAMS.map((n) => {
    const s = st[n]
    return { team: n, w: s.w, l: s.l, t: s.t, rs: s.p ? s.rp / s.p : 0, played: s.p, extra: s.rp, rank: 0 }
  })
    .sort((x, y) => y.rs - x.rs || y.extra - x.extra)
    .map((x, i) => ({ ...x, rank: i + 1 }))

  let alliances: Alliance[] | null = null
  if (po || sel) {
    const avail = rows.map((x) => x.team)
    const al = avail.splice(0, 8).map((c) => [c])
    for (let i = 0; i < 8; i++) al[i].push(avail.shift()!)
    for (let i = 7; i >= 0; i--) al[i].push(avail.shift()!)
    if (!al.some((a) => a.includes(1577))) al[3][1] = 1577
    alliances = al.map((teams, i) => ({ num: i + 1, name: `Alliance ${i + 1}`, teams }))
    if (sel) {
      // The draft plays out live: one pick every 15 seconds.
      const sb = stamp('pit.demo.sel', 12 * 60000, 40000, now)
      const seq: [number, number][] = []
      for (let i = 0; i < 8; i++) seq.push([i, 0], [i, 1])
      for (let i = 7; i >= 0; i--) seq.push([i, 2])
      const shown = Math.min(seq.length, 1 + Math.floor((now - sb) / 15000))
      const vis: number[][] = al.map(() => [])
      seq.slice(0, shown).forEach(([i, k]) => (vis[i][k] = al[i][k]))
      alliances = vis.filter((v) => v.length).map((v, i) => ({ num: i + 1, name: `Alliance ${i + 1}`, teams: v.filter(Boolean) }))
    }
  }

  if (po && alliances) {
    const pb = stamp('pit.demo.po', 3 * 3600e3, 38 * 60000, now)
    const W: Record<string, number> = {}
    const L: Record<string, number> = {}
    const res = (f: string) => (f[0] === 'A' ? +f.slice(1) : f[0] === 'W' ? W[f.slice(1)] : L[f.slice(1)])
    const al = alliances
    const push = (key: string, level: Level, set: number, num: number, ra: number, ba: number, start: number) => {
      const rr = rng(1577 * 31 + set * 7 + num)
      const red = al[ra - 1].teams.slice(0, 3)
      const blue = al[ba - 1].teams.slice(0, 3)
      const er = sumE(red)
      const eb = sumE(blue)
      const p = winP(er, eb)
      const played = start + 3 * 60000 < now
      const redWins = rr() < p
      const hi = Math.round(Math.max(er, eb) + 8 + rr() * 20)
      const lo = Math.round(Math.min(er, eb) - rr() * 15)
      const rs = played ? (redWins ? hi : lo) : -1
      const bs = played ? (redWins ? lo : hi) : -1
      const m: Match = {
        key,
        level,
        num,
        set,
        label: matchLabel(level, set, num),
        red,
        blue,
        rs,
        bs,
        winner: played ? (redWins ? 'red' : 'blue') : '',
        played,
        sched: start,
        pred: start,
        actual: played ? start : null,
        order: LEVEL[level] * 10000 + set * 100 + num,
      }
      if (played) m.bd = { red: splitBd(red, rs, 0, rr), blue: splitBd(blue, bs, 0, rr) }
      matches.push(m)
      sbm[key] = { redWin: p, redScore: er, blueScore: eb, redBd: predBd(red), blueBd: predBd(blue) }
      return played ? (redWins ? [ra, ba] : [ba, ra]) : null
    }
    for (let n = 1; n <= 13; n++) {
      const [fr, fb] = BRACKET[n].feeds
      const ra = res(fr)
      const ba = res(fb)
      if (!ra || !ba) continue
      const out = push(`demo_sf${n}m1`, 'sf', n, 1, ra, ba, pb + (n - 1) * 9 * 60000)
      if (out) [W[n], L[n]] = out
    }
    if (W[11] && W[13]) {
      const wins: Record<number, number> = {}
      for (let g = 1; g <= 3; g++) {
        const out = push(`demo_f1m${g}`, 'f', 1, g, W[11], W[13], pb + (13 + g - 1) * 9 * 60000)
        if (!out) break
        wins[out[0]] = (wins[out[0]] ?? 0) + 1
        if (wins[out[0]] >= 2) break
      }
    }
  }

  // Nexus: every queue state with its estimated times, and the field's announcements.
  const nx: NexusMatch[] = matches.map((m) => {
    const d = m.pred! - now
    let status: string | null = null
    if (!m.played) status = d < 0 ? 'On field' : d < 7 * 60000 ? 'On deck' : d < 18 * 60000 ? 'Now queuing' : d < 30 * 60000 ? 'Queuing soon' : null
    return {
      label: m.level === 'qm' ? m.label.replace('Qual', 'Qualification') : m.level === 'sf' ? `Playoff ${m.set}` : `Final ${m.num}`,
      status,
      red: m.red,
      blue: m.blue,
      t: { estimatedQueueTime: m.pred! - 20 * 60000, estimatedOnDeckTime: m.pred! - 7 * 60000, estimatedOnFieldTime: m.pred! - 3 * 60000, estimatedStartTime: m.pred! },
    }
  })
  const announcements = (
    [
      [-95, 'Robot inspection is open in the pit admin area until 12:00.'],
      [-62, 'Field reset took longer than planned. Matches are running about 8 minutes behind.'],
      [-34, 'Drive teams for the next 6 qualification matches, please head to the queue.'],
      [-12, 'Lunch break after the last match before 13:00. Queue restarts 20 minutes before.'],
      [-3, 'Safety glasses are required in the pits and the queue at all times.'],
    ] as const
  ).map(([min, text]) => ({ t: now + min * 60000, text }))

  const sbTeams: Record<number, TeamStats> = Object.fromEntries(
    TEAMS.map((n) => {
      const x = TS[n]
      return [n, { epa: x.epa, auto: x.auto, teleop: x.teleop, endgame: x.endgame, trend: x.trend(st[n].p), opr: x.opr, dpr: x.dpr, ccwm: x.ccwm }]
    }),
  )
  return {
    eventKey: 'demo',
    demo: true,
    event: { key: 'demo', name: 'Demo district event', webcasts: [{ type: 'twitch', channel: 'firstinspires' }] },
    teams: { 1577: 'Steampunk' },
    matches,
    alliances,
    rankings: { rsName: 'Ranking score', rsPrec: 2, rows },
    nexus: { matches: nx, announcements },
    sb: { matches: sbm, teams: sbTeams },
    hist: Object.fromEntries(TEAMS.map((n) => [n, history(n)])),
    pits: Object.fromEntries(TEAMS.map((n, i) => [n, `${'ABC'[i % 3]}${Math.floor(i / 3) + 1}`])),
    updated: { tba: now, nexus: now, sb: now },
    errors: {},
  }
}
