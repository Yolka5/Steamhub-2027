// The Pit section (PIT.md): one event as the pit app sees it. The pit-data edge function builds
// this from The Blue Alliance, Statbotics and Nexus; demo.ts makes a made-up one to try things on.
// Times are epoch milliseconds.

export type Side = 'red' | 'blue'
export type Level = 'pm' | 'qm' | 'ef' | 'qf' | 'sf' | 'f'

/** One alliance's score breakdown, the parts every game has. */
export interface Breakdown {
  auto: number
  teleop: number
  endgame: number
  fouls: number
  /** Each robot's endgame, in station order, like "Climb", "Park" or "None". */
  robots?: string[]
  /** Bonus ranking points by name ("Auto", "Scoring", "Endgame"), when the game has them. */
  bonuses?: { name: string; got: boolean }[]
  rp?: number
}

export interface Match {
  key: string
  level: Level
  set: number
  num: number
  label: string
  red: number[]
  blue: number[]
  /** -1 until played. */
  rs: number
  bs: number
  winner: Side | ''
  played: boolean
  sched: number | null
  pred: number | null
  actual: number | null
  order: number
  bd?: { red: Breakdown; blue: Breakdown }
}

export interface NexusTimes {
  estimatedQueueTime?: number
  estimatedOnDeckTime?: number
  estimatedOnFieldTime?: number
  estimatedStartTime?: number
}

export interface NexusMatch {
  label: string
  status: string | null
  red: number[]
  blue: number[]
  t: NexusTimes
}

export interface Alliance {
  num: number
  name: string
  teams: number[]
}

export interface RankRow {
  team: number
  rank: number
  w: number
  l: number
  t: number
  /** Ranking score, the first sort order. */
  rs: number
  played: number
  /** Total ranking points, for the projection. */
  extra: number
}

export interface TeamStats {
  epa: number
  auto: number
  teleop: number
  endgame: number
  /** EPA after each match at this event, ending on the current one. */
  trend: number[]
  opr?: number
  dpr?: number
  ccwm?: number
}

export interface MatchPred {
  redWin: number
  redScore: number
  blueScore: number
  redBd?: { auto: number; teleop: number; endgame: number }
  blueBd?: { auto: number; teleop: number; endgame: number }
}

export interface TeamHistory {
  rookie: number | null
  events: { name: string; week: number | null; rank: number | null; of: number | null; record: string; award: string | null; playoffs: string }[]
  awards: { name: string; event: string; year: number }[]
}

export interface EventData {
  eventKey: string
  demo: boolean
  event: { key: string; name: string; webcasts: { type: string; channel: string }[] }
  /** Team nicknames. */
  teams: Record<number, string>
  matches: Match[]
  alliances: Alliance[] | null
  rankings: { rsName: string; rsPrec: number; rows: RankRow[] } | null
  nexus: { matches: NexusMatch[]; announcements: { t: number; text: string }[] } | null
  sb: { matches: Record<string, MatchPred>; teams: Record<number, TeamStats> }
  /** Pits from the Nexus pit map. */
  pits: Record<number, string>
  /** Only in the demo; live history loads per team. */
  hist?: Record<number, TeamHistory>
  updated: { tba?: number; nexus?: number; sb?: number }
  /** A source that failed this time, by name, with what it said. */
  errors: Record<string, string>
}

// ---------- Shared team data (Supabase, pit_* tables) ----------

export type BattStatus = 'robot' | 'ready' | 'charging' | 'resting' | 'retired'

export interface Reading {
  t: number
  v: number | null
  ir: number | null
  by: string
}

export interface Battery {
  id: string
  name: string
  notes: string
  status: BattStatus
  since: number
  readings: Reading[]
  /** Matches it went into: event and match key, label, time. */
  uses: { ev: string; m: string; label: string; t: number }[]
}

export interface Check {
  match_key: string
  /** Item index to who ticked it and when. */
  items: Record<string, { by: string; t: number }>
  battery: string | null
}

export interface Debrief {
  match_key: string
  rating: number | null
  worked: string
  broke: string
  driver: string
  by: string
  t: number
}

/** One thing we did to the robot, written down when it was done. */
export interface LogEntry {
  id: string
  text: string
  by: string
  t: number
}

export interface Call {
  id: string
  /** Who was called. Null on a call from before 24 Dec 2026, which was for everyone. */
  to_users: string[] | null
  to_name: string
  reason: string
  by_name: string
  created: number
  /** Each person's own answer, by id. */
  acks: Record<string, { name: string; coming: boolean }>
  done: boolean
}

export interface PitConfig {
  event_key: string
  team: number
  checklist: string[]
  charge_min: number
  queue_lead: number
}
