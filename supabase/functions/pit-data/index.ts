// The Pit's event data (PIT.md), from The Blue Alliance, Statbotics and Nexus, shaped the way
// src/lib/pit/types.ts expects. The TBA and Nexus keys live here as secrets (TBA_KEY, NEXUS_KEY),
// so no phone ever holds one. Statbotics needs no key.
//
//   { event, team }    everything for one event: matches, rankings, alliances, EPA, Nexus queue
//   { history, year }  one team's season and awards, for its scouting card
//   { events, year }   our team's events this season, for the Pit's settings. Our own are also kept in
//                      team_events, which Home counts down to and calls to the pit check
//
// Deployed with verify_jwt on: only signed-in team members can call it. Answers are kept for 20
// seconds per instance, so a pit full of phones refreshing doesn't hammer the APIs.

const TBA = 'https://www.thebluealliance.com/api/v3'
const SB = 'https://api.statbotics.io/v3'
const NEXUS = 'https://frc.nexus/api/v1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const cache = new Map<string, { t: number; v: unknown }>()
async function get(url: string, headers: Record<string, string> = {}, ttl = 20_000): Promise<unknown> {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.t < ttl) return hit.v
  const r = await fetch(url, { headers: { accept: 'application/json', ...headers } })
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`)
  const v = await r.json()
  cache.set(url, { t: Date.now(), v })
  return v
}
const tba = (path: string, ttl?: number) => {
  const key = Deno.env.get('TBA_KEY')
  if (!key) throw new Error("The Blue Alliance key isn't set on the server (TBA_KEY).")
  return get(`${TBA}${path}`, { 'X-TBA-Auth-Key': key }, ttl)
}

// deno-lint-ignore no-explicit-any
type Any = any
const num = (x: Any): number | null => (typeof x === 'number' ? x : typeof x?.mean === 'number' ? x.mean : null)
const teamNo = (k: string) => Number(String(k).replace('frc', '')) || 0
const ms = (s: number | null | undefined) => (s ? s * 1000 : null)
const LEVEL: Record<string, number> = { pm: 0, qm: 1, ef: 2, qf: 3, sf: 4, f: 5 }
function label(l: string, s: number, n: number) {
  if (l === 'qm') return `Qual ${n}`
  if (l === 'sf') return `Match ${s}${n > 1 ? ` (replay ${n})` : ''}`
  if (l === 'f') return `Final ${n}`
  return `${l.toUpperCase()} ${s}-${n}`
}
const words = (k: string) => {
  const w = k
    .replace(/BonusAchieved$|Bonus$|RankingPoint$|Achieved$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
  return w.charAt(0).toUpperCase() + w.slice(1)
}

/** The parts of a breakdown every game has, whatever this year's field names are. */
function breakdown(b: Any) {
  if (!b) return null
  const pick = (...keys: string[]) => {
    for (const k of keys) if (typeof b[k] === 'number') return b[k] as number
    return 0
  }
  const robots = [1, 2, 3].map((i) => b[`endGameRobot${i}`] ?? b[`endgameRobot${i}`]).filter((x) => typeof x === 'string')
  const bonuses = Object.keys(b)
    .filter((k) => typeof b[k] === 'boolean' && /Bonus/.test(k))
    .map((k) => ({ name: words(k), got: !!b[k] }))
  return {
    auto: pick('autoPoints', 'totalAutoPoints', 'autoPointsTotal'),
    teleop: pick('teleopPoints', 'totalTeleopPoints', 'teleopPointsTotal'),
    endgame: pick('endGamePoints', 'endgamePoints', 'endGameBargePoints', 'endGameTotalStagePoints', 'endgamePointsTotal'),
    fouls: pick('foulPoints'),
    robots: robots.length === 3 ? robots : undefined,
    bonuses: bonuses.length ? bonuses : undefined,
    rp: typeof b.rp === 'number' ? b.rp : undefined,
  }
}

async function eventBundle(ev: string) {
  const errors: Record<string, string> = {}
  const safe = async <T>(name: string, p: Promise<T>): Promise<T | null> => {
    try {
      return await p
    } catch (e) {
      errors[name] = (e as Error).message
      return null
    }
  }
  const nexusKey = Deno.env.get('NEXUS_KEY')
  const [event, matches, teams, rankings, alliances, oprs, sbTeams, sbMatches, sbTeamMatches, nexus, nexusPits] = await Promise.all([
    tba(`/event/${ev}`, 3600_000),
    safe('The Blue Alliance', tba(`/event/${ev}/matches`) as Promise<Any[]>),
    safe('team names', tba(`/event/${ev}/teams/simple`, 3600_000) as Promise<Any[]>),
    safe('rankings', tba(`/event/${ev}/rankings`) as Promise<Any>),
    safe('alliances', tba(`/event/${ev}/alliances`) as Promise<Any[] | null>),
    safe('OPR', tba(`/event/${ev}/oprs`, 120_000) as Promise<Any>),
    safe('Statbotics', get(`${SB}/team_events?event=${ev}&limit=200`, {}, 60_000) as Promise<Any[]>),
    safe('Statbotics', get(`${SB}/matches?event=${ev}&limit=1000`, {}, 60_000) as Promise<Any[]>),
    safe('Statbotics', get(`${SB}/team_matches?event=${ev}&limit=2000`, {}, 60_000) as Promise<Any[]>),
    nexusKey ? safe('Nexus', get(`${NEXUS}/event/${ev}`, { 'Nexus-Api-Key': nexusKey }, 15_000) as Promise<Any>) : Promise.resolve(null),
    nexusKey ? safe('Nexus pits', get(`${NEXUS}/event/${ev}/pits`, { 'Nexus-Api-Key': nexusKey }, 300_000) as Promise<Any>) : Promise.resolve(null),
  ])
  const e = event as Any

  const out = {
    eventKey: ev,
    event: {
      key: ev,
      name: e?.short_name ? `${e.short_name}${e.event_type_string ? ` ${e.event_type_string}` : ''}` : (e?.name ?? ev),
      webcasts: ((e?.webcasts ?? []) as Any[]).map((w) => ({ type: w.type, channel: w.channel })),
    },
    teams: Object.fromEntries(((teams ?? []) as Any[]).map((t) => [t.team_number, t.nickname])),
    matches: ((matches ?? []) as Any[]).map((m) => {
      const red = m.alliances.red.team_keys.map(teamNo)
      const blue = m.alliances.blue.team_keys.map(teamNo)
      const rb = breakdown(m.score_breakdown?.red)
      const bb = breakdown(m.score_breakdown?.blue)
      return {
        key: m.key,
        level: m.comp_level,
        set: m.set_number,
        num: m.match_number,
        label: label(m.comp_level, m.set_number, m.match_number),
        red,
        blue,
        rs: m.alliances.red.score ?? -1,
        bs: m.alliances.blue.score ?? -1,
        winner: m.winning_alliance || '',
        played: m.alliances.red.score >= 0,
        sched: ms(m.time),
        pred: ms(m.predicted_time),
        actual: ms(m.actual_time),
        order: (LEVEL[m.comp_level] ?? 9) * 10000 + m.set_number * 100 + m.match_number,
        bd: rb && bb ? { red: rb, blue: bb } : undefined,
      }
    }),
    alliances: alliances?.length ? (alliances as Any[]).map((a, i) => ({ num: i + 1, name: a.name ?? `Alliance ${i + 1}`, teams: (a.picks ?? []).map(teamNo) })) : null,
    rankings: null as Any,
    nexus: null as Any,
    sb: { matches: {} as Record<string, Any>, teams: {} as Record<number, Any> },
    pits: {} as Record<number, string>,
    updated: { tba: Date.now(), nexus: nexus ? Date.now() : undefined, sb: sbTeams ? Date.now() : undefined },
    errors,
  }

  const R = rankings as Any
  if (R?.rankings?.length) {
    const extraName = R.extra_stats_info?.[0]?.name ?? ''
    out.rankings = {
      rsName: R.sort_order_info?.[0]?.name ?? 'Ranking score',
      rsPrec: R.sort_order_info?.[0]?.precision ?? 2,
      rows: (R.rankings as Any[]).map((r) => {
        const rs = r.sort_orders?.[0] ?? 0
        return {
          team: teamNo(r.team_key),
          rank: r.rank,
          w: r.record?.wins ?? 0,
          l: r.record?.losses ?? 0,
          t: r.record?.ties ?? 0,
          rs,
          played: r.matches_played ?? 0,
          extra: /ranking points/i.test(extraName) && typeof r.extra_stats?.[0] === 'number' ? r.extra_stats[0] : rs * (r.matches_played ?? 0),
        }
      }),
    }
  }

  // Statbotics: each team's EPA and its parts, its EPA after each match here, and predictions.
  const trend = new Map<number, number[]>()
  for (const tm of ((sbTeamMatches ?? []) as Any[]).slice().sort((a, b) => (a.time ?? 0) - (b.time ?? 0))) {
    const v = num(tm.epa?.post) ?? num(tm.epa?.post?.total_points) ?? num(tm.epa?.total_points)
    if (v == null || tm.status === 'Upcoming') continue
    trend.set(tm.team, [...(trend.get(tm.team) ?? []), v])
  }
  const O = oprs as Any
  for (const t of (sbTeams ?? []) as Any[]) {
    const b = t.epa?.breakdown ?? {}
    const epa = num(t.epa?.total_points) ?? num(b.total_points) ?? 0
    const k = `frc${t.team}`
    const tr = trend.get(t.team) ?? []
    out.sb.teams[t.team] = {
      epa,
      auto: num(b.auto_points) ?? 0,
      teleop: num(b.teleop_points) ?? 0,
      endgame: num(b.endgame_points) ?? 0,
      trend: tr.length ? [...tr.slice(0, -1), epa] : [epa],
      opr: O?.oprs?.[k],
      dpr: O?.dprs?.[k],
      ccwm: O?.ccwms?.[k],
    }
  }
  for (const m of (sbMatches ?? []) as Any[]) {
    const p = m.pred ?? {}
    if (typeof p.red_win_prob !== 'number') continue
    const side = (s: 'red' | 'blue') =>
      typeof p[`${s}_auto_points`] === 'number' ? { auto: p[`${s}_auto_points`], teleop: p[`${s}_teleop_points`] ?? 0, endgame: p[`${s}_endgame_points`] ?? 0 } : undefined
    out.sb.matches[m.key] = { redWin: p.red_win_prob, redScore: p.red_score ?? 0, blueScore: p.blue_score ?? 0, redBd: side('red'), blueBd: side('blue') }
  }

  // Nexus: the queue, with every estimated time, and the field's announcements.
  const N = nexus as Any
  if (N) {
    const t = (x: Any) => (typeof x === 'number' ? x : undefined)
    out.nexus = {
      matches: ((N.matches ?? []) as Any[]).map((m) => ({
        label: m.label,
        status: m.status ?? null,
        red: (m.redTeams ?? []).map(Number),
        blue: (m.blueTeams ?? []).map(Number),
        t: {
          estimatedQueueTime: t(m.times?.estimatedQueueTime),
          estimatedOnDeckTime: t(m.times?.estimatedOnDeckTime),
          estimatedOnFieldTime: t(m.times?.estimatedOnFieldTime),
          estimatedStartTime: t(m.times?.estimatedStartTime),
        },
      })),
      announcements: ((N.announcements ?? []) as Any[]).map((a) => ({ t: a.postedTime, text: a.announcement })),
    }
  }
  const P = nexusPits as Any
  if (P && typeof P === 'object') for (const [team, pit] of Object.entries(P)) if (typeof pit === 'string') out.pits[Number(team)] = pit
  return out
}

async function teamHistory(team: number, year: number) {
  const k = `frc${team}`
  const [info, events, statuses, awards] = await Promise.all([
    tba(`/team/${k}/simple`, 86400_000) as Promise<Any>,
    tba(`/team/${k}/events/${year}/simple`, 3600_000) as Promise<Any[]>,
    tba(`/team/${k}/events/${year}/statuses`, 300_000).catch(() => ({})) as Promise<Any>,
    tba(`/team/${k}/awards`, 3600_000).catch(() => []) as Promise<Any[]>,
  ])
  const done = (events ?? []).filter((e) => e.start_date && new Date(e.start_date) <= new Date()).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const LEVELS: Record<string, string> = { f: 'the finals', sf: 'the playoffs', qf: 'the quarterfinals', ef: 'the eighthfinals' }
  return {
    rookie: info?.rookie_year ?? null,
    events: done.map((e) => {
      const st = statuses?.[e.key]
      const q = st?.qual?.ranking
      const pl = st?.playoff
      const rec = q?.record ?? st?.qual?.ranking?.record
      const award = (awards ?? []).find((a) => a.event_key === e.key)
      return {
        name: e.name,
        week: e.week != null ? e.week + 1 : null,
        rank: q?.rank ?? null,
        of: st?.qual?.num_teams ?? null,
        record: rec ? `${rec.wins}-${rec.losses}-${rec.ties}` : '-',
        award: award?.name ?? null,
        playoffs: pl ? (pl.status === 'won' && pl.level === 'f' ? 'Won event' : pl.status === 'won' ? `Won in ${LEVELS[pl.level] ?? pl.level}` : `Lost in ${LEVELS[pl.level] ?? pl.level}`) : st?.alliance ? 'On an alliance' : 'Not picked',
      }
    }),
    awards: (awards ?? [])
      .filter((a) => a.year >= year - 3)
      .sort((a, b) => b.year - a.year)
      .map((a) => ({ name: a.name, event: a.event_key, year: a.year })),
  }
}

async function teamEvents(team: number, year: number) {
  const list = (await tba(`/team/frc${team}/events/${year}/simple`, 3600_000)) as Any[]
  const events = (list ?? [])
    .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''))
    .map((e) => ({ key: e.key, name: e.name, start: e.start_date, end: e.end_date }))
  if (team === OURS) await keepEvents(events, year).catch((e) => console.error('team_events', (e as Error).message))
  return events
}

const OURS = 1577

/** Our events of a year as The Blue Alliance has them now; one it no longer lists goes. */
async function keepEvents(events: { key: string; name: string; start: string; end: string }[], year: number) {
  const rows = events.filter((e) => e.start && e.end).map((e) => ({ key: e.key, name: e.name, starts_on: e.start, ends_on: e.end, checked_at: new Date().toISOString() }))
  // An empty answer is more likely a hiccup than a cancelled season
  if (!rows.length) return
  const url = `${Deno.env.get('SUPABASE_URL')}/rest/v1/team_events`
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const put = await fetch(url, { method: 'POST', headers: { ...headers, prefer: 'resolution=merge-duplicates' }, body: JSON.stringify(rows) })
  if (!put.ok) throw new Error(await put.text())
  const gone = await fetch(`${url}?key=like.${year}*&key=not.in.(${rows.map((r) => r.key).join(',')})`, { method: 'DELETE', headers })
  if (!gone.ok) throw new Error(await gone.text())
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let body: { event?: string; team?: number; history?: number; events?: number; year?: number }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Send JSON' }, 400)
  }
  const year = Number(body.year) || new Date().getFullYear()
  try {
    if (body.event) {
      if (!/^\d{4}[a-z0-9]+$/.test(body.event)) return json({ error: "That doesn't look like an event key." }, 400)
      return json(await eventBundle(body.event))
    }
    if (body.history) return json(await teamHistory(Number(body.history), year))
    if (body.events) return json(await teamEvents(Number(body.events), year))
    return json({ error: 'Nothing asked' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 502)
  }
})
