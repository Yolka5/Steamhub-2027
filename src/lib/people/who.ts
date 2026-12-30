// Whose model stands at the machine. Accounts by id only: this repo is public, so no names here.
// A model is made with build.py (WORKSHOP_MAP.md, Phase 7). Anyone without one gets worker.json.
import type { Part } from '../mfg'
import worker from './worker.json?url'

const files = import.meta.glob<string>('./models/*.json', { query: '?url', import: 'default', eager: true })

const MODEL: Record<string, string> = {
  'c8ae45fc-5ef0-4b60-b94b-b4594e9551c7': 'p1',
  'bdc332e5-20e8-40d5-a268-e36c23cdb448': 'p2',
  'e8608bab-e07d-41b2-9113-1a11df15321a': 'p3',
  'e6cbdc7a-40dd-4375-8849-b2316102e235': 'p5',
  'bf04f77b-2509-4c5b-aabd-32574a6ae7f6': 'p6',
  '4b582a48-1f7e-4a6b-a027-35688dc746de': 'p7',
  '7a26dcd0-d70b-4a47-b877-ea79adade6a4': 'p8',
}
/** Someone with a model but no account: the workshop PC types their name on Start. The last name's hash, not the name. */
const TYPED: Record<number, string> = { 746402501: 'p4', 120615: 'p5', 3392962: 'p7', 105950736: 'p8' }
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 4294967296, 0)
const typed = (name?: string | null) => TYPED[hash((name ?? '').trim().toLowerCase().split(/\s+/).pop()!)]
const keyOf = (makerId: string | null, name?: string | null) => (makerId ? MODEL[makerId] : typed(name))

/**
 * For fun: /manufacturing?map=1&crew=A,B,C,D draws those four at the lathe, mill, saw and CNC, on that
 * screen only. The names come from the link, nothing is saved, and no real part is started or finished.
 */
const SPOTS = ['Lathe', 'Mill', 'Gerong', 'CNC'] as const
export const CREW = (new URLSearchParams(location.search).get('crew') ?? '').split(',').slice(0, SPOTS.length).map((n) => n.trim().slice(0, 20))
export const hasCrew = CREW.some(Boolean)
export function withCrew(parts: Part[], at: string): Part[] {
  if (!parts.length) return parts
  const made = CREW.flatMap((name, i) => {
    if (!name) return []
    const p = parts.find((x) => x.machine === SPOTS[i] && x.status !== 'cancelled') ?? parts[0]
    return [{ ...p, id: p.machine === SPOTS[i] ? p.id : `crew-${i}`, machine: SPOTS[i], status: 'doing' as const, maker_id: null, maker_name: name, started_at: at }]
  })
  const ids = new Set(made.map((p) => p.id))
  return [...parts.filter((p) => !ids.has(p.id) && !(p.status === 'doing' && made.some((m) => m.machine === p.machine))), ...made]
}

/** The workshop lead, who is also around between parts (roam.js). */
export const LEAD = 'bdc332e5-20e8-40d5-a268-e36c23cdb448'

/** The model file for a maker. */
export const modelOf = (makerId: string | null, name?: string | null) => files[`./models/${keyOf(makerId, name)}.json`] ?? worker

/** These trip and drop things (asked for by the team, on their own map). */
export const CLUMSY = new Set([files['./models/p4.json']])

/** What the map calls someone: the first name, but some of the team go by their last name here,
 *  the workshop lead's shortened the way everybody says it. */
export function mapName(makerId: string | null, name: string | null | undefined) {
  const [first, ...rest] = (name ?? '').split(' ')
  const last = rest[rest.length - 1] ?? ''
  if (makerId === LEAD && last.length > 4) return last.slice(0, 3) + last[4]
  return ['p1', 'p4'].includes(keyOf(makerId, name) ?? '') && last ? last : first
}
