import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useKept } from './kept'
import { notify, type Who } from './mfg'
import { supabase } from './supabase'
import { useRobots } from './useMfg'
import { useReloadOnReturn } from './useReturn'
import { isWs, putWorkshop, removeStored, signWorkshop, workshopReady, WORKSHOP_MAX_PUT } from './workshop'
import { inEnglish, ltr } from './i18n'

// Prototypes: see PROTOTYPES.md. A prototype hangs off a subsystem by season + number, so one
// intake prototype shows on the 2027 V1 and V2 intake alike. A test is its videos (one or more)
// plus the value of every parameter it ran with.

/** Longer clips keep only their start; past this, paste a link instead. */
export const MAX_SECONDS = 90

export type ProtoStatus = 'idea' | 'building' | 'testing' | 'chosen' | 'dropped'
export type Result = 'worked' | 'partly' | 'failed' | 'not_run'
export type ParamKind = 'number' | 'text' | 'choice' | 'bool'
export type BlockKind = 'notes' | 'photos' | 'checklist' | 'proscons' | 'links' | 'calc' | 'stock' | 'chart' | 'table'
export type Value = string | number | boolean | null

export const STATUSES: ProtoStatus[] = ['idea', 'building', 'testing', 'chosen', 'dropped']
export const STATUS_WORD: Record<ProtoStatus, string> = { idea: 'Idea', building: 'Building', testing: 'Testing', chosen: 'Chosen', dropped: 'Dropped' }
export const STATUS_TAG: Record<ProtoStatus, string> = { idea: 'tag tag--design', building: 'tag', testing: 'tag tag--reserved', chosen: 'tag tag--ok', dropped: 'tag tag--gone' }

export const RESULTS: Result[] = ['worked', 'partly', 'failed']
export const RESULT_WORD: Record<Result, string> = { worked: 'Worked', partly: 'Partly', failed: 'Failed', not_run: 'Not run' }
export const RESULT_TAG: Record<Result, string> = { worked: 'tag tag--ok', partly: 'tag tag--reserved', failed: 'tag tag--bad', not_run: 'tag tag--gone' }

export const BLOCK_WORD: Record<BlockKind, { name: string; what: string }> = {
  notes: { name: 'Notes', what: 'Free text' },
  photos: { name: 'Photos', what: 'Pictures of the build' },
  checklist: { name: 'Checklist', what: "What's left to build or try" },
  proscons: { name: 'Pros and cons', what: 'Two lists, side by side' },
  links: { name: 'Links', what: 'Onshape, Chief Delphi, reveal videos' },
  calc: { name: 'Calculator mechanism', what: 'Ratio and current from the team robot' },
  stock: { name: 'Stock used', what: 'Pieces reserved for this prototype' },
  chart: { name: 'Parameter chart', what: 'One parameter against the results' },
  table: { name: 'Table', what: 'Your own columns and rows' },
}

/** What a new prototype starts with when its subsystem has no saved layout. */
export const DEFAULT_LAYOUT: { kind: BlockKind; title: string }[] = [
  { kind: 'notes', title: 'Notes' },
  { kind: 'checklist', title: 'To do' },
  { kind: 'links', title: 'Links' },
]

/** One field of a library item, as the team edits it on /prototypes/library. */
export interface LibField {
  name: string
  unit: string
  kind: ParamKind
  /** Choices, or for a number the sizes offered as one tap ("2, 2.25, 3"). */
  options: string[]
  /** Shown only when another field of the same item has one of these values. */
  only_if?: { field: string; is: string[] } | null
}

/** A library item: one parameter, or a group of them added together (Wheel: type, diameter, color). */
export interface LibItem {
  id: string
  name: string
  fields: LibField[]
  /** Words in a subsystem's name that start it with this item; "*" is every subsystem. */
  starter_for: string[]
  position: number
  updated_at: string
}

export interface Prototype {
  id: string
  season: number
  subsystem_number: number | null
  /** An off-season project's subsystem (its number is in subsystem_number). Null: a season subsystem. */
  project_sub?: string | null
  name: string
  concept: string
  status: ProtoStatus
  status_note: string
  owner_id: string | null
  cover_path: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface ParamDef {
  id: string
  season: number
  subsystem_number: number | null
  project_sub?: string | null
  prototype_id: string | null
  name: string
  unit: string
  kind: ParamKind
  options: string[]
  key: boolean
  position: number
  /** Shown only when another parameter has one of these values: Compliant color when Wheel type is Compliant. */
  only_if: { def: string; is: string[] } | null
  created_at: string
}

export interface Test {
  id: string
  prototype_id: string
  n: number
  values: Record<string, Value>
  result: Result | null
  score: number | null
  measure_name: string
  measure_value: number | null
  note: string
  video_path: string | null
  poster_path: string | null
  video_link: string | null
  duration_s: number | null
  video_size: number | null
  /** The first clip's untouched phone file, on the workshop PC ("ws:" path). Null when only the shrunk copy exists. */
  video_original?: string | null
  /** Every clip after the first. The first lives in the video_* columns above. Use clipsOf. */
  more_videos?: Clip[] | null
  by_id: string | null
  by_name: string | null
  at: string
}

/** One video of a test: an uploaded file (path + poster) or a link, never both. */
export interface Clip {
  path: string | null
  poster: string | null
  link: string | null
  duration_s: number | null
  size: number | null
  /**
   * The untouched phone file, kept on the workshop PC when it answered at upload (SERVER.md step 2).
   * `path` is the shrunk 720p copy every phone plays; this is for watching or downloading in full.
   */
  original?: string | null
}

/** All of a test's videos, in order. The first is the one covers, Compare and the summary show. */
export function clipsOf(t: Test): Clip[] {
  const out: Clip[] = []
  if (t.video_path) out.push({ path: t.video_path, poster: t.poster_path, link: null, duration_s: t.duration_s, size: t.video_size, original: t.video_original ?? null })
  // Older tests could have a file and a link at once: both count.
  if (t.video_link) out.push({ path: null, poster: null, link: t.video_link, duration_s: null, size: null })
  return [...out, ...(t.more_videos ?? [])]
}

/**
 * The columns that store a list of clips: the first in video_*, the rest in more_videos.
 * more_videos is left out when there's nothing to put in it and `row` (the test as read) doesn't
 * have it, so one-video tests still save on a database without that column yet.
 */
export function clipColumns(clips: Clip[], row?: Test): Partial<Pick<Test, 'video_path' | 'poster_path' | 'video_link' | 'duration_s' | 'video_size' | 'more_videos' | 'video_original'>> {
  const [a, ...rest] = clips
  const original = a?.path ? (a.original ?? null) : null
  return {
    // Like more_videos: only sent when there's one, or the row read already has the column.
    ...(original || (row && row.video_original !== undefined) ? { video_original: original } : {}),
    video_path: a?.path ?? null,
    poster_path: a?.path ? a.poster : null,
    video_link: a?.path ? null : (a?.link ?? null),
    duration_s: a?.path ? a.duration_s : null,
    video_size: a?.path ? a.size : null,
    ...(rest.length || (row && row.more_videos !== undefined) ? { more_videos: rest } : {}),
  }
}

export const linkClip = (link: string): Clip => ({ path: null, poster: null, link, duration_s: null, size: null })
const sameClip = (a: Clip, b: Clip) => (a.path ? a.path === b.path : !b.path && a.link === b.link)
const clipFiles = (clips: Clip[]) => clips.flatMap((c) => [c.path, c.poster, c.original]).filter((x): x is string => !!x)

export interface Block {
  id: string
  prototype_id: string
  kind: BlockKind
  title: string
  data: Record<string, unknown>
  position: number
  collapsed: boolean
  updated_by: string | null
  updated_at: string
}

type Res<T> = { data?: T; error?: string }

// ---------- Seasons and subsystems ----------

/** The season people are working on: the newest robot's, or next year's from September (kickoff is in January). */
export function useSeasons() {
  const { robots, subs, loading } = useRobots()
  const now = new Date()
  const fallback = now.getFullYear() + (now.getMonth() >= 8 ? 1 : 0)
  // Off-season projects don't start or pick a season.
  const seasonRobots = robots.filter((r) => !r.offseason)
  const seasons = useMemo(() => [...new Set([fallback, ...robots.filter((r) => !r.offseason).map((r) => r.season)])].sort((a, b) => b - a), [robots, fallback])
  // The newest year any live robot or project is in, so an older-season test robot can't pull the
  // Calendar back a year away from the off-season project.
  const live = robots.filter((r) => !r.archived)
  const current = live.length ? Math.max(...live.map((r) => r.season)) : seasonRobots.length ? Math.max(...seasonRobots.map((r) => r.season)) : fallback
  /**
   * Subsystems prototypes can hang off in a season: the season's, one per number (active robots win
   * over archived ones), then each off-season project's own, which have numbers of their own.
   */
  const subsystemsOf = useCallback(
    (season: number): ProtoSub[] => {
      const byNo = new Map<number, ProtoSub>()
      const rs = robots.filter((r) => r.season === season && !r.offseason).sort((a, b) => Number(a.archived) - Number(b.archived) || b.created_at.localeCompare(a.created_at))
      for (const r of rs)
        for (const s of subs.filter((x) => x.robot_id === r.id))
          if (!byNo.has(s.number)) byNo.set(s.number, { key: String(s.number), number: s.number, name: s.name, lead_id: s.lead_id, id: s.id, robotName: r.name, project_sub: null })
      const projects = robots.filter((r) => r.season === season && r.offseason && !r.archived).sort((a, b) => a.name.localeCompare(b.name))
      const own = projects.flatMap((r) =>
        subs
          .filter((x) => x.robot_id === r.id)
          .sort((a, b) => a.number - b.number)
          .map((s) => ({ key: s.id, number: s.number, name: s.name, lead_id: s.lead_id, id: s.id, robotName: r.name, project_sub: s.id })),
      )
      return [...[...byNo.values()].sort((a, b) => a.number - b.number), ...own]
    },
    [robots, subs],
  )
  return { seasons, current, subsystemsOf, loading, robots, subs }
}

/** A subsystem prototypes hang off: a season one (key is its number) or a project's (key is its id). */
export interface ProtoSub {
  key: string
  number: number
  name: string
  lead_id: string | null
  id: string
  robotName: string
  project_sub: string | null
}

/** Which subsystem a prototype or parameter belongs to, as one string: "3", a project subsystem's id, or "none". */
export const scopeOf = (x: { subsystem_number: number | null; project_sub?: string | null }) =>
  x.project_sub ? x.project_sub : x.subsystem_number != null ? String(x.subsystem_number) : 'none'

/** The columns that put a row on a subsystem, from a key (scopeOf) and the list it came from. */
export const scopeColumns = (key: string, list: ProtoSub[]): { subsystem_number: number | null; project_sub: string | null } => {
  const s = list.find((x) => x.key === key)
  if (s) return { subsystem_number: s.number, project_sub: s.project_sub }
  return /^\d+$/.test(key) ? { subsystem_number: Number(key), project_sub: null } : { subsystem_number: null, project_sub: null }
}

/** "3 Intake", "3 Prototypes - Yoni" for a project's, or "No subsystem yet". Takes a key or a prototype. */
export const subLabel = (k: string | { subsystem_number: number | null; project_sub?: string | null }, list: ProtoSub[], withProject = false) => {
  const key = typeof k === 'string' ? k : scopeOf(k)
  if (key === 'none') return 'No subsystem yet'
  const s = list.find((x) => x.key === key)
  if (!s) return /^\d+$/.test(key) ? `Subsystem ${key}` : 'Off-season subsystem'
  return ltr(`${s.number} ${s.name}${withProject && s.project_sub ? ` (${s.robotName})` : ''}`)
}

/** Picker options: season subsystems, then each project's, named with the project. */
export const subOptions = (list: ProtoSub[]) => list.map((s) => ({ value: s.key, label: s.project_sub ? `${s.number} ${s.name} · ${s.robotName}` : ltr(`${s.number} ${s.name}`) }))

/** The PostgREST filter for a subsystem's shared rows (param_defs, layouts). */
const scopeFilter = (x: { season: number; subsystem_number: number | null; project_sub?: string | null }) =>
  x.project_sub ? `season.eq.${x.season},project_sub.eq.${x.project_sub}` : `season.eq.${x.season},subsystem_number.eq.${x.subsystem_number},project_sub.is.null`

// ---------- Signed links to private files ----------

const signed = new Map<string, { url: string; until: number }>()
const HOUR = 3600

// Every card asks for its own picture, so asks made in the same moment are collected and sent as
// one request: a list of 20 prototypes signs its 20 posters in one round trip, not 20.
const asked = new Set<string>()
const signers = new Set<() => void>()
let flushing = 0
function askSigned(paths: string[]) {
  for (const p of paths) asked.add(p)
  if (flushing) return
  flushing = window.setTimeout(async () => {
    const want = [...asked]
    asked.clear()
    flushing = 0
    const here = want.filter((p) => !isWs(p))
    const [{ data }, ws] = await Promise.all([
      here.length ? supabase.storage.from('prototypes').createSignedUrls(here, HOUR) : Promise.resolve({ data: [] }),
      signWorkshop(want),
    ])
    for (const d of data ?? []) if (d.signedUrl && d.path) signed.set(d.path, { url: d.signedUrl, until: Date.now() + HOUR * 1000 })
    for (const [p, url] of Object.entries(ws)) signed.set(p, { url, until: Date.now() + HOUR * 1000 })
    signers.forEach((s) => s())
  }, 0)
}

/** Signed links for files in the private prototypes bucket, cached for most of an hour. */
export function useSigned(paths: (string | null | undefined)[]) {
  const key = paths.filter(Boolean).join('|')
  const [, bump] = useState(0)
  useEffect(() => {
    const again = () => bump((n) => n + 1)
    signers.add(again)
    const want = [...new Set(key ? key.split('|') : [])].filter((p) => (signed.get(p)?.until ?? 0) < Date.now() + 60_000)
    if (want.length) askSigned(want)
    return () => {
      signers.delete(again)
    }
  }, [key])
  return (path: string | null | undefined) => (path ? (signed.get(path)?.url ?? null) : null)
}

export async function signedUrl(path: string) {
  const hit = signed.get(path)
  if (hit && hit.until > Date.now() + 60_000) return hit.url
  if (isWs(path)) {
    const url = (await signWorkshop([path]))[path] ?? null
    if (url) signed.set(path, { url, until: Date.now() + HOUR * 1000 })
    return url
  }
  const { data } = await supabase.storage.from('prototypes').createSignedUrl(path, HOUR)
  if (data?.signedUrl) signed.set(path, { url: data.signedUrl, until: Date.now() + HOUR * 1000 })
  return data?.signedUrl ?? null
}

// ---------- Loading ----------

/**
 * Live list of a table's rows, reloaded on any change. Lists here are small. key changes when the
 * query does; `skip` waits for what the query needs (the prototype's season).
 */
function useLive<T>(table: string, key: string, load: () => PromiseLike<{ data: unknown; error?: { message: string } | null }>, skip = false) {
  // The lists are remembered between visits. One prototype's own rows aren't: its forms copy values.
  const [rows, setRows, had] = useKept<T[]>(key.startsWith('one-') ? null : `${table}-${key}`, [])
  const [loading, setLoading] = useState(!had)
  const [error, setError] = useState<string | null>(null)
  const loader = useRef(load)
  loader.current = load
  const latest = useRef(0)
  const reload = useCallback(async () => {
    if (skip) return
    const ticket = ++latest.current
    const { data, error } = await loader.current()
    // An older query that answers late (the key changed meanwhile) mustn't overwrite the newer one.
    if (ticket !== latest.current) return
    // A failed reload keeps what's on screen.
    if (!error) setRows((data as T[]) ?? [])
    setError(error?.message ?? null)
    setLoading(false)
    // key stands for the query, which lives in the loader
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, skip, setRows])
  useReloadOnReturn(reload)
  useEffect(() => {
    if (skip) return
    reload()
    const ch = supabase
      .channel(`${table}-${Math.random().toString(36).slice(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, () => reload())
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [reload, table, skip])
  return { rows, setRows, loading, error, reload }
}

/** Every prototype of a season. With no season yet (a prototype page still loading), nothing is fetched. */
export function usePrototypes(season: number | null) {
  const none = season == null
  const protos = useLive<Prototype>('prototypes', `list-${season}`, () => supabase.from('prototypes').select('*').eq('season', season ?? 0).order('created_at'), none)
  const ids = protos.rows.map((p) => p.id)
  const tests = useLive<Test>(
    'prototype_tests',
    `list-${ids.join(',')}`,
    () => (ids.length ? supabase.from('prototype_tests').select('*').in('prototype_id', ids).order('n') : Promise.resolve({ data: [] })),
    none,
  )
  const params = useLive<ParamDef>('param_defs', `list-${season}`, () => supabase.from('param_defs').select('*').eq('season', season ?? 0).order('position'), none)
  return { prototypes: protos.rows, tests: tests.rows, params: params.rows, loading: protos.loading, error: protos.error, reload: protos.reload }
}

export function usePrototype(id: string) {
  const proto = useLive<Prototype>('prototypes', `one-${id}`, () => supabase.from('prototypes').select('*').eq('id', id))
  const p = proto.rows[0] ?? null
  const tests = useLive<Test>('prototype_tests', `one-${id}`, () => supabase.from('prototype_tests').select('*').eq('prototype_id', id).order('n'))
  const blocks = useLive<Block>('prototype_blocks', `one-${id}`, () => supabase.from('prototype_blocks').select('*').eq('prototype_id', id).order('position'))
  const season = p?.season ?? 0
  const sub = p ? scopeOf(p) : 'none'
  // Waits for the prototype: before it loads there's no season or subsystem, and a query without
  // them finds no shared parameters, so the forms offered "+ Compression" for one already there.
  const params = useLive<ParamDef>(
    'param_defs',
    `one-${id}-${season}-${sub}`,
    () =>
      supabase
        .from('param_defs')
        .select('*')
        .or(p && sub !== 'none' ? `prototype_id.eq.${id},and(prototype_id.is.null,${scopeFilter(p)})` : `prototype_id.eq.${id}`)
        .order('position'),
    !p,
  )
  return {
    proto: p,
    loading: proto.loading,
    error: proto.error,
    /** Tests load after the prototype; forms that copy the last test's values wait for this. */
    testsLoading: tests.loading,
    tests: tests.rows,
    blocks: blocks.rows,
    setBlocks: blocks.setRows,
    params: params.rows,
    paramsLoading: params.loading,
    reload: () => Promise.all([proto.reload(), tests.reload(), blocks.reload(), params.reload()]),
    reloadParams: params.reload,
  }
}

/**
 * Who leads a prototype: someone picked by hand (owner_id), else its subsystem's lead from
 * Manufacturing, read live so a new lead there takes over every prototype of the subsystem, else
 * whoever made it.
 */
export function leadOf(p: Pick<Prototype, 'owner_id' | 'subsystem_number' | 'project_sub' | 'created_by'>, subs: ProtoSub[]) {
  return p.owner_id ?? subs.find((s) => s.key === scopeOf(p))?.lead_id ?? p.created_by
}

/** Parameters of one prototype: its subsystem's set first, then its own. */
export function paramsOf(p: Pick<Prototype, 'id' | 'season' | 'subsystem_number' | 'project_sub'>, all: ParamDef[]) {
  const key = scopeOf(p)
  const shared = key === 'none' ? [] : all.filter((d) => !d.prototype_id && d.season === p.season && scopeOf(d) === key)
  const own = all.filter((d) => d.prototype_id === p.id)
  return [...shared.sort((a, b) => a.position - b.position), ...own.sort((a, b) => a.position - b.position)]
}

// ---------- Parameter library ----------

/** The team's parameter library: what the + chips add and what a new subsystem starts with. */
export function useLibrary() {
  const lib = useLive<LibItem>('param_library', 'all', () => supabase.from('param_library').select('*').order('position'))
  return { items: lib.rows, loading: lib.loading, error: lib.error, reload: lib.reload }
}

/** Library items with none of their fields on the prototype yet, for the + chips. */
export function libSuggestions(items: LibItem[], params: Pick<ParamDef, 'name'>[]) {
  const have = new Set(params.map((d) => d.name.toLowerCase()))
  return items.filter((i) => i.fields.length && !i.fields.some((f) => have.has(f.name.toLowerCase())))
}

/**
 * Library items already on the prototype that make sense twice (2026-12-06): two kinds of wheels,
 * a second motor. Any item with more than one field, plus Motor.
 */
export function libRepeats(items: LibItem[], params: Pick<ParamDef, 'name'>[]) {
  const have = new Set(params.map((d) => d.name.toLowerCase()))
  return items.filter((i) => (i.fields.length > 1 || /motor/i.test(i.name)) && i.fields.some((f) => have.has(f.name.toLowerCase())))
}

/**
 * A field's name in a repeated set: "Wheel type" with "Top roller" is "Top roller type", and a
 * field not named after the item takes the label in front: "Top roller compliant color".
 */
export function labelField(item: Pick<LibItem, 'name'>, field: string, label: string) {
  const l = label.trim()
  if (!l) return field
  const base = item.name.trim().toLowerCase()
  if (field.toLowerCase() === base) return l
  if (field.toLowerCase().startsWith(base + ' ')) return `${l} ${field.slice(base.length + 1)}`
  return `${l} ${field.charAt(0).toLowerCase()}${field.slice(1)}`
}

/** The next free name for another set of an item: Wheel 2, Wheel 3… */
export function nextLabel(item: Pick<LibItem, 'name' | 'fields'>, params: Pick<ParamDef, 'name'>[]) {
  const have = new Set(params.map((d) => d.name.toLowerCase()))
  for (let n = 2; ; n++) {
    const l = `${item.name} ${n}`
    if (!item.fields.some((f) => have.has(labelField(item, f.name, l).toLowerCase()))) return l
  }
}

/** Items a subsystem (or a prototype with none yet) starts with, by the words in its name. */
export function startersFor(items: LibItem[], name: string) {
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  return items.filter((i) => i.starter_for.some((w) => w === '*' || words.some((x) => x === w.toLowerCase() || x === `${w.toLowerCase()}s`)))
}

/**
 * Adds library items' fields as parameters: to the subsystem's set, or to the prototype alone
 * when it has no subsystem. Fields already there (same name) are skipped; "only when" links are
 * turned from field names into the new parameter ids.
 */
/**
 * Parameters turned back into a library item: for "Save as a library set" and for copying
 * parameters from another prototype. "Only when" links go from parameter ids to field names.
 */
export function defsToItem(defs: ParamDef[], name: string): LibItem {
  const nameOf = new Map(defs.map((d) => [d.id, d.name]))
  return {
    id: '',
    name,
    starter_for: [],
    position: 0,
    updated_at: '',
    fields: defs.map((d) => ({
      name: d.name,
      unit: d.unit,
      kind: d.kind,
      options: d.options ?? [],
      only_if: d.only_if && nameOf.has(d.only_if.def) ? { field: nameOf.get(d.only_if.def)!, is: d.only_if.is } : null,
    })),
  }
}

/** Every library item with a field on the prototype: what "Another set of…" offers. */
export function libPresent(items: LibItem[], params: Pick<ParamDef, 'name'>[]) {
  const have = new Set(params.map((d) => d.name.toLowerCase()))
  return items.filter((i) => i.fields.some((f) => have.has(f.name.toLowerCase())))
}

export function addLibItems(
  p: Pick<Prototype, 'id' | 'season' | 'subsystem_number' | 'project_sub'>,
  items: LibItem[],
  existing: ParamDef[],
  label?: string,
  /** Force them onto this prototype alone, not its subsystem's shared set. */
  forceOwn = false,
): Promise<{ error?: string }> {
  // A label adds another set of the item under its own names: "Top roller type", "Top roller diameter".
  const named = label?.trim()
    ? items.map((i) => ({
        ...i,
        fields: i.fields.map((f) => ({
          ...f,
          name: labelField(i, f.name, label),
          only_if: f.only_if ? { ...f.only_if, field: labelField(i, f.only_if.field, label) } : f.only_if,
        })),
      }))
    : items
  // Another set goes where the first set is: on this prototype alone if the first one is.
  const first = label?.trim() ? existing.find((d) => items.some((i) => i.fields.some((f) => f.name.toLowerCase() === d.name.toLowerCase()))) : undefined
  const own = forceOwn || !!first?.prototype_id
  // One at a time, so a double tap waits for the first add and then skips what it added.
  const run = addQueue.then(() => addLibItemsNow(p, named, existing, own))
  addQueue = run.catch(() => undefined)
  return run
}
let addQueue: Promise<unknown> = Promise.resolve()

async function addLibItemsNow(p: Pick<Prototype, 'id' | 'season' | 'subsystem_number' | 'project_sub'>, items: LibItem[], given: ParamDef[], own = false): Promise<{ error?: string }> {
  // What's on screen can be behind the database (still loading, or someone else just added it),
  // so read the current set before adding.
  const shared = scopeOf(p) !== 'none' && !own
  const { data: now, error: readError } = shared
    ? await supabase.from('param_defs').select('*').or(`prototype_id.eq.${p.id},and(prototype_id.is.null,${scopeFilter(p)})`)
    : await supabase.from('param_defs').select('*').eq('prototype_id', p.id)
  if (readError) return { error: readError.message }
  const existing = [...given, ...((now ?? []) as ParamDef[]).filter((d) => !given.some((g) => g.id === d.id))]
  const have = new Map(existing.map((d) => [d.name.toLowerCase(), d.id]))
  let keys = existing.filter((d) => d.key).length
  let position = Math.max(0, ...existing.map((d) => d.position))
  for (const item of items) {
    // Plain fields first, so the ones that depend on them can point at their ids.
    const order = [...item.fields].sort((a, b) => Number(!!a.only_if) - Number(!!b.only_if))
    for (const f of order) {
      if (have.has(f.name.toLowerCase())) continue
      const on = f.only_if ? have.get(f.only_if.field.toLowerCase()) : undefined
      const key = !f.only_if && keys < 3
      const { data, error } = await supabase
        .from('param_defs')
        .insert({
          season: p.season,
          subsystem_number: p.subsystem_number,
          ...(p.project_sub ? { project_sub: p.project_sub } : {}),
          prototype_id: shared ? null : p.id,
          name: f.name,
          unit: f.kind === 'number' ? f.unit : '',
          kind: f.kind,
          options: f.options ?? [],
          // The first three plain ones are key: shown on cards and on the video.
          key,
          only_if: on && f.only_if ? { def: on, is: f.only_if.is } : null,
          position: position + 1 + item.fields.indexOf(f) / 100,
        })
        .select('id')
        .single()
      if (error) return { error: error.message }
      have.set(f.name.toLowerCase(), data.id)
      if (key) keys++
    }
    position += 1
  }
  return {}
}

/** Whether a parameter is in use, given the values: one with "only when" hides otherwise. */
export function shown(d: ParamDef, values: Record<string, Value>) {
  if (!d.only_if) return true
  const v = values[d.only_if.def]
  return v != null && d.only_if.is.includes(String(v))
}

/**
 * A choice typed in that isn't on the list yet joins it, here and in the library, so lists grow
 * from use and the next person taps it.
 */
export async function growChoices(params: ParamDef[], values: Record<string, Value>, library: LibItem[]) {
  for (const d of params) {
    const v = values[d.id]
    if (d.kind !== 'choice' || v == null || v === '' || d.options.includes(String(v))) continue
    await supabase.from('param_defs').update({ options: [...d.options, String(v)] }).eq('id', d.id)
    const same = (f: LibField) => f.name.toLowerCase() === d.name.toLowerCase()
    const item = library.find((i) => i.fields.some(same))
    if (!item) continue
    const fields = item.fields.map((f) => (same(f) && !f.options.includes(String(v)) ? { ...f, options: [...f.options, String(v)] } : f))
    await supabase.from('param_library').update({ fields, updated_at: new Date().toISOString() }).eq('id', item.id)
  }
}

export async function saveLibItem(item: Pick<LibItem, 'name' | 'fields' | 'starter_for'> & { id?: string; position?: number }) {
  const row = { name: item.name, fields: item.fields, starter_for: item.starter_for, updated_at: new Date().toISOString() }
  const { error } = item.id
    ? await supabase.from('param_library').update(row).eq('id', item.id)
    : await supabase.from('param_library').insert({ ...row, position: item.position ?? 1000 })
  return error ? { error: error.message } : {}
}

export async function deleteLibItem(id: string) {
  const { error } = await supabase.from('param_library').delete().eq('id', id)
  return error ? { error: error.message } : {}
}

// ---------- Values ----------

export function fmtValue(d: ParamDef, v: Value | undefined): string {
  if (v === undefined || v === null || v === '') return '–'
  if (d.kind === 'bool') return v ? 'Yes' : 'No'
  if (d.kind === 'number') {
    const n = Number(v)
    const s = Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : String(v)
    return d.unit ? (d.unit === ':1' ? `${s}:1` : d.unit === '°' ? `${s}°` : ltr(`${s} ${d.unit}`)) : s
  }
  return String(v)
}

const same = (a: Value | undefined, b: Value | undefined) => (a ?? null) === (b ?? null) || String(a ?? '') === String(b ?? '')

/** Parameters whose value differs from the test before. */
export function changedSince(test: Test, tests: Test[], params: ParamDef[]) {
  const prev = tests.filter((t) => t.n < test.n).sort((a, b) => b.n - a.n)[0]
  // A test with nothing filled in hasn't changed everything to blank: it just wasn't filled in.
  const has = (t: Test) => Object.values(t.values).some((v) => v !== undefined && v !== null && v !== '')
  if (!prev || !has(test) || !has(prev)) return []
  return params.filter((d) => !same(test.values[d.id], prev.values[d.id])).map((d) => ({ def: d, from: prev.values[d.id], to: test.values[d.id] }))
}

/** Key parameters as "Compression 15 mm" lines, for cards, the overlay and the WhatsApp copy. */
export function keyLines(params: ParamDef[], values: Record<string, Value>, all = false) {
  const keys = params.filter((d) => d.key)
  return (all || !keys.length ? params : keys)
    .filter((d) => values[d.id] !== undefined && values[d.id] !== null && values[d.id] !== '')
    .map((d) => `${d.name} ${fmtValue(d, values[d.id])}`)
}

export const resultScore = (t: Pick<Test, 'result'>) => (t.result === 'worked' ? 1 : t.result === 'partly' ? 0.5 : t.result === 'failed' ? 0 : null)

/**
 * Whether a smaller measured number is the better one. Times are (cycle time, seconds to intake);
 * counts and distances aren't (balls in out of 10, shot distance). Read from the measure's name,
 * so nobody has to fill in another field.
 */
export const lowerIsBetter = (name: string | null | undefined) => /\b(time|times|sec|secs|seconds|cycle|ms)\b|\(s\)/i.test(name ?? '')

/** The measured number as a score where bigger is always better, or null when there's none. */
export const measureScore = (t: Pick<Test, 'measure_value' | 'measure_name'>) =>
  t.measure_value == null ? null : lowerIsBetter(t.measure_name) ? -t.measure_value : t.measure_value

/** The test that best shows a prototype: worked over partly over failed, then score, then measured, then newest. */
export function bestTest(tests: Test[]) {
  return tests
    .slice()
    .sort((a, b) => (resultScore(b) ?? -1) - (resultScore(a) ?? -1) || (b.score ?? 0) - (a.score ?? 0) || (measureScore(b) ?? -1e9) - (measureScore(a) ?? -1e9) || b.n - a.n)[0]
}

// ---------- Actions ----------

/** A subsystem's saved layout row: by number for a season subsystem, by id for a project's. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const layoutQuery = (q: any, x: { season: number; subsystem_number: number | null; project_sub?: string | null }) =>
  x.project_sub ? q.eq('season', x.season).eq('project_sub', x.project_sub) : q.eq('season', x.season).eq('subsystem_number', x.subsystem_number).is('project_sub', null)

export async function createPrototype(
  row: { season: number; subsystem_number: number | null; project_sub?: string | null; name: string; concept: string },
  who: Who,
  /** The subsystem's name, which picks the starter parameters. */
  subName?: string | null,
): Promise<Res<Prototype>> {
  const { data, error } = await supabase
    .from('prototypes')
    // No owner: the lead follows the subsystem's lead (leadOf).
    .insert({ ...row, project_sub: row.project_sub || undefined, owner_id: null, created_by: who.userId, status: 'idea' })
    .select()
    .single()
  if (error) return { error: error.message }
  // Start from the subsystem's saved layout, or the default one.
  let layout = DEFAULT_LAYOUT
  const scoped = scopeOf(row) !== 'none'
  if (scoped) {
    const { data: l } = await layoutQuery(supabase.from('subsystem_layouts').select('layout'), row).maybeSingle()
    if (Array.isArray(l?.layout) && l.layout.length) layout = l.layout as typeof DEFAULT_LAYOUT
  }
  await supabase.from('prototype_blocks').insert(inEnglish(() => layout.map((b, i) => ({ prototype_id: data.id, kind: b.kind, title: b.title, position: i + 1, updated_by: who.userId }))))
  // Starter parameters from the library, by the subsystem's name (or the prototype's, with none
  // yet), unless the subsystem already has its set.
  const had =
    scoped
      ? (await supabase.from('param_defs').select('id').is('prototype_id', null).or(`and(${scopeFilter(row)})`).limit(1)).data
      : []
  if (!had?.length) {
    const { data: lib } = await supabase.from('param_library').select('*').order('position')
    const items = startersFor((lib ?? []) as LibItem[], subName ?? row.name)
    if (items.length) await addLibItems(data as Prototype, items, [])
  }
  return { data: data as Prototype }
}

/**
 * A copy of a prototype to start the next idea from (2026-12-06): same subsystem, the same blocks
 * with what's written in them, and its own parameters. Tests, videos and photos stay with the
 * original; shared parameters come along anyway, from the subsystem.
 */
export async function duplicatePrototype(src: Prototype, blocks: Block[], params: ParamDef[], who: Who, name: string): Promise<Res<Prototype>> {
  const { data, error } = await supabase
    .from('prototypes')
    .insert({
      season: src.season,
      subsystem_number: src.subsystem_number,
      project_sub: src.project_sub || undefined,
      name,
      concept: src.concept,
      owner_id: null,
      created_by: who.userId,
      status: 'idea',
    })
    .select()
    .single()
  if (error) return { error: error.message }
  const copy = data as Prototype
  if (blocks.length) {
    const { error: e } = await supabase.from('prototype_blocks').insert(
      blocks.map((b) => ({
        prototype_id: copy.id,
        kind: b.kind,
        title: b.title,
        // Photos point at files that belong to the original: the copy starts with none.
        data: b.kind === 'photos' ? {} : b.data,
        position: b.position,
        collapsed: b.collapsed,
        updated_by: who.userId,
      })),
    )
    if (e) return { error: e.message }
  }
  const own = params.filter((d) => d.prototype_id === src.id)
  if (own.length) {
    const res = await addLibItems(copy, [defsToItem(own, 'copy')], [], undefined, true)
    if (res.error) return { error: res.error }
  }
  return { data: copy }
}

export async function updatePrototype(id: string, patch: Partial<Prototype>) {
  const { error } = await supabase.from('prototypes').update(patch).eq('id', id)
  return error ? { error: error.message } : {}
}

export async function deletePrototype(p: Prototype, tests: Test[], blocks: Block[]) {
  const files = [
    ...tests.flatMap((t) => clipFiles(clipsOf(t))),
    ...blocks.flatMap((b) => (b.kind === 'photos' ? ((b.data.photos as { path: string }[]) ?? []).map((x) => x.path) : [])),
  ].filter((x): x is string => !!x)
  const { error } = await supabase.from('prototypes').delete().eq('id', p.id)
  if (error) return { error: error.message }
  if (files.length) await removeStored('prototypes', files)
  return {}
}

export async function addParam(def: Omit<ParamDef, 'id' | 'created_at' | 'position'>, after: ParamDef[]) {
  const position = Math.max(0, ...after.map((d) => d.position)) + 1
  const { data, error } = await supabase.from('param_defs').insert({ ...def, position }).select().single()
  return error ? { error: error.message } : { data: data as ParamDef }
}

export async function updateParam(id: string, patch: Partial<ParamDef>) {
  const { error } = await supabase.from('param_defs').update(patch).eq('id', id)
  return error ? { error: error.message } : {}
}

export async function deleteParam(id: string) {
  const { error } = await supabase.from('param_defs').delete().eq('id', id)
  return error ? { error: error.message } : {}
}

export interface TestInput {
  values: Record<string, Value>
  result: Result | null
  score: number | null
  measure_name: string
  measure_value: number | null
  note: string
  /** Only when the day was changed by hand. */
  at?: string
}

/** Videos taken off a test and links added to it in the form. Files picked go through queueVideo. */
export interface ClipChange {
  remove: Clip[]
  addLinks: string[]
}

/** `followers`: the lead and everyone who filmed a test before hear about a new one. */
export async function saveTest(
  p: Prototype,
  input: TestInput,
  clips: ClipChange,
  who: Who,
  followers: (string | null)[],
  existing?: Test,
): Promise<Res<Test>> {
  if (existing) {
    let patch: TestInput & Partial<ReturnType<typeof clipColumns>> = input
    if (clips.remove.length || clips.addLinks.length) {
      // From the row as it is now, not as the form loaded it: a clip may have finished uploading since.
      const { data: fresh, error: e } = await supabase.from('prototype_tests').select('*').eq('id', existing.id).single()
      if (e) return { error: e.message }
      const kept = clipsOf(fresh as Test).filter((c) => !clips.remove.some((r) => sameClip(r, c)))
      patch = { ...input, ...clipColumns([...kept, ...clips.addLinks.map(linkClip)], fresh as Test) }
    }
    const { data, error } = await supabase.from('prototype_tests').update(patch).eq('id', existing.id).select().single()
    if (error) return { error: error.message }
    const gone = clipFiles(clips.remove)
    if (gone.length) {
      await removeStored('prototypes', gone)
      await fixCover(existing.prototype_id, gone)
    }
    return { data: data as Test }
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: last } = await supabase.from('prototype_tests').select('n').eq('prototype_id', p.id).order('n', { ascending: false }).limit(1)
    const n = (last?.[0]?.n ?? 0) + 1
    const { data, error } = await supabase
      .from('prototype_tests')
      .insert({ ...input, ...clipColumns(clips.addLinks.map(linkClip)), prototype_id: p.id, n, by_id: who.userId, by_name: who.name })
      .select()
      .single()
    if (error?.code === '23505') continue // two people saved at once: take the next number
    if (error) return { error: error.message }
    // A first test moves an idea or build into testing.
    if (p.status === 'idea' || p.status === 'building') await updatePrototype(p.id, { status: 'testing' })
    await notify(followers, 'proto_test', `${who.name} added test ${n} to ${p.name}`, `/prototypes/${p.id}#test-${n}`, who.userId)
    return { data: data as Test }
  }
  return { error: 'Someone else is saving tests right now. Try again.' }
}

/**
 * Moves a test, logged under the wrong prototype, to another one (2026-12-23): next free number
 * there, videos and result as they are. Values follow their parameter: the same shared one, or
 * the one with the same name, and a parameter the other prototype doesn't have goes along with it.
 */
export async function moveTest(t: Test, from: Prototype, to: Prototype, fromParams: ParamDef[]): Promise<Res<Test> & { undo?: () => Promise<{ error?: string }> }> {
  const defsOfTo = async () => {
    const own = `prototype_id.eq.${to.id}`
    const { data, error } = await supabase
      .from('param_defs')
      .select('*')
      .or(scopeOf(to) !== 'none' ? `${own},and(prototype_id.is.null,${scopeFilter(to)})` : own)
    return { defs: (data ?? []) as ParamDef[], error: error?.message }
  }
  const before = await defsOfTo()
  if (before.error) return { error: before.error }
  const low = (d: ParamDef) => d.name.toLowerCase()
  const has = (defs: ParamDef[], d: ParamDef) => defs.find((x) => x.id === d.id) ?? defs.find((x) => low(x) === low(d))
  const used = fromParams.filter((d) => t.values[d.id] !== undefined && t.values[d.id] !== null && t.values[d.id] !== '')
  const missing = used.filter((d) => !has(before.defs, d))
  let defs = before.defs
  if (missing.length) {
    const res = await addLibItems(to, [defsToItem(missing, 'moved')], before.defs, undefined, true)
    if (res.error) return { error: res.error }
    const now = await defsOfTo()
    if (now.error) return { error: now.error }
    defs = now.defs
  }
  const values: Record<string, Value> = { ...t.values }
  for (const d of used) {
    const x = has(defs, d)
    if (!x || x.id === d.id) continue
    delete values[d.id]
    values[x.id] = t.values[d.id]
  }
  const files = clipFiles(clipsOf(t))
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: last } = await supabase.from('prototype_tests').select('n').eq('prototype_id', to.id).order('n', { ascending: false }).limit(1)
    const n = (last?.[0]?.n ?? 0) + 1
    const { data, error } = await supabase.from('prototype_tests').update({ prototype_id: to.id, n, values }).eq('id', t.id).select().maybeSingle()
    if (error?.code === '23505') continue
    if (error) return { error: error.message }
    if (!data) return { error: 'This test was deleted.' }
    await fixCover(from.id, files)
    if (!to.cover_path && t.poster_path) await updatePrototype(to.id, { cover_path: t.poster_path })
    if (to.status === 'idea' || to.status === 'building') await updatePrototype(to.id, { status: 'testing' })
    const undo = async () => {
      const back = await supabase.from('prototype_tests').update({ prototype_id: from.id, n: t.n, values: t.values }).eq('id', t.id)
      if (back.error) return { error: back.error.code === '23505' ? `There's a new test ${t.n} there already` : back.error.message }
      await updatePrototype(from.id, { cover_path: from.cover_path })
      await updatePrototype(to.id, { cover_path: to.cover_path, status: to.status })
      const added = defs.filter((d) => !before.defs.some((b) => b.id === d.id)).map((d) => d.id)
      if (added.length) await supabase.from('param_defs').delete().in('id', added)
      return {}
    }
    return { data: data as Test, undo }
  }
  return { error: 'Someone else is saving tests right now. Try again.' }
}

export async function deleteTest(t: Test) {
  const { error } = await supabase.from('prototype_tests').delete().eq('id', t.id)
  if (error) return { error: error.message }
  const files = clipFiles(clipsOf(t))
  if (files.length) {
    await removeStored('prototypes', files)
    await fixCover(t.prototype_id, files)
  }
  return {}
}

/** The cover was one of these (now deleted) pictures: take the newest test's first picture, or none. */
async function fixCover(protoId: string, gone: string[]) {
  const { data: p } = await supabase.from('prototypes').select('cover_path').eq('id', protoId).single()
  if (!p?.cover_path || !gone.includes(p.cover_path)) return
  const { data: next } = await supabase.from('prototype_tests').select('poster_path').eq('prototype_id', protoId).not('poster_path', 'is', null).order('n', { ascending: false }).limit(1)
  await updatePrototype(protoId, { cover_path: next?.[0]?.poster_path ?? null })
}

export async function addBlock(protoId: string, kind: BlockKind, blocks: Block[], who: Who, from?: Pick<Block, 'title' | 'data'>) {
  const position = Math.max(0, ...blocks.map((b) => b.position)) + 1
  const { data, error } = await supabase
    .from('prototype_blocks')
    .insert({ prototype_id: protoId, kind, title: from?.title ?? inEnglish(() => BLOCK_WORD[kind].name), data: from?.data ?? {}, position, updated_by: who.userId })
    .select()
    .single()
  return error ? { error: error.message } : { data: data as Block }
}

export async function updateBlock(id: string, patch: Partial<Block>, who: Who | null) {
  const { error } = await supabase
    .from('prototype_blocks')
    .update({ ...patch, updated_by: who?.userId ?? null })
    .eq('id', id)
  return error ? { error: error.message } : {}
}

export async function deleteBlock(b: Block) {
  const { error } = await supabase.from('prototype_blocks').delete().eq('id', b.id)
  if (error) return { error: error.message }
  if (b.kind === 'photos') {
    const paths = ((b.data.photos as { path: string }[]) ?? []).map((x) => x.path)
    if (paths.length) await removeStored('prototypes', paths)
  }
  return {}
}

export async function saveLayout(p: Pick<Prototype, 'season' | 'subsystem_number' | 'project_sub'>, blocks: Block[]) {
  const layout = blocks.sort((a, b) => a.position - b.position).map((b) => ({ kind: b.kind, title: b.title }))
  const { error } = await supabase
    .from('subsystem_layouts')
    .upsert({ season: p.season, subsystem_number: p.subsystem_number, project_sub: p.project_sub ?? null, layout }, { onConflict: 'season,subsystem_number,project_sub' })
  return error ? { error: error.message } : {}
}

/** Chosen tells the subsystem's leads; the subsystem page shows it at the top. */
export async function setProtoStatus(p: Prototype, status: ProtoStatus, note: string, who: Who, leads: (string | null)[]) {
  const res = await updatePrototype(p.id, { status, status_note: note })
  if (!res.error && status === 'chosen') await notify(leads, 'proto_chosen', `${p.name} was chosen${note ? `: ${note}` : ''}`, `/prototypes/${p.id}`, who.userId)
  return res
}

// ---------- Video uploads in the background ----------

// Saving a test never waits for the video. The test row is saved at once, then the clip is
// shrunk and uploaded here while the person moves on. Pages read the progress from this store.

export interface Job {
  /** One job per clip: a test can have several uploading. */
  key: string
  testId: string
  protoId: string
  stage: 'shrinking' | 'uploading' | 'done' | 'failed'
  progress: number
  error?: string
  note?: string
}

let jobs: Job[] = []
const listeners = new Set<() => void>()
const emit = () => {
  jobs = jobs.slice()
  listeners.forEach((l) => l())
}
const setJob = (key: string, patch: Partial<Job>) => {
  jobs = jobs.map((j) => (j.key === key ? { ...j, ...patch } : j))
  emit()
}

export function useJobs() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => jobs,
  )
}

const busy = () => jobs.some((j) => j.stage === 'shrinking' || j.stage === 'uploading')

if (typeof window !== 'undefined')
  window.addEventListener('beforeunload', (e) => {
    if (busy()) e.preventDefault()
  })

let chain: Promise<unknown> = Promise.resolve()
/** The clip of each job, kept until it's uploaded so a failed upload can be tried again. */
const pending = new Map<string, { test: Test; file: File }>()
let seq = 0

/** One clip at a time, so a phone doesn't encode three videos at once. Each clip is added to the test's videos. */
export function queueVideo(test: Test, file: File, key = `${test.id}:${++seq}`) {
  pending.set(key, { test, file })
  jobs = [...jobs.filter((j) => j.key !== key), { key, testId: test.id, protoId: test.prototype_id, stage: 'shrinking', progress: 0 }]
  emit()
  chain = chain.then(() => runJob(key, test, file)).catch(() => {})
}

/** Try a failed upload again with the same clip (the connection dropped, the app was updated). */
export function retryVideo(key: string) {
  const c = pending.get(key)
  if (c) queueVideo(c.test, c.file, key)
}

async function runJob(key: string, test: Test, file: File) {
  try {
    // The video library is big, so it only loads when a clip is actually processed.
    const { prepareVideo } = await import('./video')
    const prepared = await prepareVideo(file, (p) => setJob(key, { progress: p }))
    setJob(key, { stage: 'uploading', progress: 1, note: prepared.trimmed ? `${file.name}: only the first ${MAX_SECONDS} s were kept.` : undefined })
    const base = `tests/${test.prototype_id}/${test.id}-${Date.now()}`
    const ext = prepared.compressed || prepared.video.type === 'video/mp4' ? 'mp4' : (file.name.split('.').pop() ?? 'mp4')
    // On the workshop PC when it answers (Supabase's free storage is only 1 GB); otherwise Supabase as before.
    let path: string | null = null
    let poster: string | null = null
    let original: string | null = null
    if (await workshopReady()) {
      try {
        path = await putWorkshop(`prototypes/${base}.${ext}`, prepared.video)
        if (prepared.poster) poster = await putWorkshop(`prototypes/${base}.jpg`, prepared.poster).catch(() => null)
        // The phone's own file too, full quality, when it was shrunk and fits the tunnel's 100 MB.
        if (prepared.compressed && file.size <= WORKSHOP_MAX_PUT) {
          const origExt = (file.name.split('.').pop() ?? 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4'
          original = await putWorkshop(`prototypes/${base}-original.${origExt}`, file).catch((e) => {
            console.warn('Full-quality original not kept:', e)
            return null
          })
        }
      } catch (e) {
        console.warn('Workshop PC upload failed, using Supabase:', e)
        path = null
      }
    }
    if (!path) {
      const up = await supabase.storage.from('prototypes').upload(`${base}.${ext}`, prepared.video, { contentType: prepared.video.type || 'video/mp4' })
      if (up.error) throw new Error(up.error.message)
      path = `${base}.${ext}`
      if (prepared.poster) {
        const r = await supabase.storage.from('prototypes').upload(`${base}.jpg`, prepared.poster, { contentType: 'image/jpeg' })
        if (!r.error) poster = `${base}.jpg`
      }
    }
    const clip: Clip = { path, poster, link: null, duration_s: Math.round(prepared.duration * 10) / 10, size: prepared.video.size, original }
    // Appended to the row as it is now, so clips uploaded one after another all stay.
    const { data: fresh, error: e } = await supabase.from('prototype_tests').select('*').eq('id', test.id).single()
    if (e) throw new Error(e.code === 'PGRST116' ? 'The test was deleted.' : e.message)
    const { error } = await supabase.from('prototype_tests').update(clipColumns([...clipsOf(fresh as Test), clip], fresh as Test)).eq('id', test.id)
    if (error) throw new Error(error.message)
    // The first picture a prototype gets becomes its cover.
    if (poster) {
      const { data: p } = await supabase.from('prototypes').select('cover_path').eq('id', test.prototype_id).single()
      if (!p?.cover_path) await updatePrototype(test.prototype_id, { cover_path: poster })
    }
    setJob(key, { stage: 'done' })
    pending.delete(key)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // A tab left open across a deploy can't load the video tools any more: say what fixes it.
    const stale = /dynamically imported module|Importing a module script failed|error loading/i.test(msg)
    setJob(key, { stage: 'failed', error: stale ? 'Steamhub was updated. Tap Refresh at the top, then try again.' : msg })
  }
}

export async function uploadPhotoFile(protoId: string, blob: Blob) {
  const path = `photos/${protoId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`
  const { error } = await supabase.storage.from('prototypes').upload(path, blob, { contentType: 'image/jpeg' })
  return error ? { error: error.message } : { path }
}

/** "youtube.com", "cad.onshape.com": where a link goes. */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** YouTube links play inside the page. Anything else opens in a new tab. */
export function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/)
  return m?.[1] ?? null
}
