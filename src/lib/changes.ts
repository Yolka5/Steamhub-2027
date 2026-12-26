import type { CalGroup, Task } from './cal'
import { notify, type Who } from './mfg'
import { supabase } from './supabase'
import { inEnglish } from './i18n'

// Changes (CHANGES.md): small design changes a group has to make, kept as a checklist under the
// review they came from. Same groups as the Calendar, never on the Board or the Gantt.

/** A checklist: to do or done (Yoni, 2026-12-02: no In progress). */
export type ChangeStatus = 'todo' | 'done'
/** Where a review's list came from. */
export type ReviewSource = 'review' | 'meeting' | 'workshop' | 'test' | 'competition'

export interface ChangeReview {
  id: string
  group_id: string
  title: string
  held_on: string
  doc_key: string | null
  doc_name: string | null
  /** Missing until the cad_list migration runs. */
  source?: ReviewSource
  sort: number
  created_by: string | null
  created_at: string
}

export interface Change {
  id: string
  group_id: string
  review_id: string | null
  text: string
  status: ChangeStatus
  part_id: string | null
  /** Paths in the private 'prototypes' bucket, under changes/<group id>/. */
  photos: string[]
  /** Turned into a Calendar task: the change shows and sets the task's status. */
  task_id: string | null
  sort: number
  done_at: string | null
  done_by: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  // The CAD list (src/lib/cad.ts). All missing until the cad_list migration runs.
  /** Empty: the lead's. */
  assignee_id?: string | null
  /** The part when this was written. */
  baseline?: { material?: string; size?: number[]; qty?: number; sig?: string; mass?: number | null; status?: string } | null
  /** What someone, or their Claude, saw in Onshape. */
  check_state?: 'done' | 'not_yet' | 'unsure' | null
  check_note?: string | null
  check_by?: string | null
  check_at?: string | null
}

/** The database doesn't have the cad_list columns yet. */
const noColumn = (e: { code?: string } | null) => e?.code === 'PGRST204' || e?.code === '42703'
const needsUpdate = () => "Steamhub's database needs its CAD list update first."

type Res<T> = { data?: T; error?: string }

export const CHANGE_PHOTOS_MAX = 3

/** A change's status, following its task once it was turned into one. */
export function changeStatus(c: Pick<Change, 'status' | 'task_id'>, tasks: Pick<Task, 'id' | 'status'>[]): ChangeStatus {
  if (!c.task_id) return c.status
  const t = tasks.find((x) => x.id === c.task_id)
  if (!t) return c.status
  return t.status === 'done' || t.status === 'cancelled' ? 'done' : 'todo'
}

export const isOpenChange = (c: Pick<Change, 'status' | 'task_id'>, tasks: Pick<Task, 'id' | 'status'>[]) => changeStatus(c, tasks) !== 'done'

/** Order inside a review: as added, unless moved. */
export const changeOrder = (a: Change, b: Change) => a.sort - b.sort || a.created_at.localeCompare(b.created_at)

/** Newest review first. */
export const reviewOrder = (a: ChangeReview, b: ChangeReview) => b.held_on.localeCompare(a.held_on) || b.created_at.localeCompare(a.created_at)

/** Oldest review first: what's been waiting longest. */
export function openChangesOf(cal: { changes: Change[]; reviews: ChangeReview[]; tasks: Pick<Task, 'id' | 'status'>[] }, groupIds: string[]) {
  const held = (c: Change) => cal.reviews.find((r) => r.id === c.review_id)?.held_on ?? c.created_at.slice(0, 10)
  return cal.changes
    .filter((c) => groupIds.includes(c.group_id) && changeStatus(c, cal.tasks) !== 'done')
    .sort((a, b) => held(a).localeCompare(held(b)) || changeOrder(a, b))
}

// ---------- Reading pasted text ----------

/**
 * One change per line, with the list marks a doc or chat adds taken off: "1.", "2)", "-", "•",
 * "[ ]", "☐". A number on its own ("3001 from 5 to 3") stays, since it's a part.
 */
export function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•·▪◦‣–—>]+|\d{1,2}\s*[.)\]:]|\(\d{1,2}\)|[a-zא-ת]\s*[.)]|\[\s?[xX ]?\s?\]|[☐☑✓✔])\s*/u, '')
        .replace(/^\s*(?:\[\s?[xX ]?\s?\]|[☐☑])\s*/u, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((l) => l.length > 0)
    .map((l) => l.slice(0, 500))
}

/** The same line, for spotting doubles: case, spaces and marks don't count. */
export const sameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Part numbers in a change's text: four digits standing alone, like 3001. */
export function partNumbersIn(text: string): number[] {
  const out: number[] = []
  // No lookbehind, (?<!...): an iPhone below iOS 16.4 can't read it, and then the whole app is blank.
  for (const m of text.matchAll(/(^|[^\d.,])(\d{4})(?!\d|[.,]\d|\s?mm)/g)) {
    const n = Number(m[2])
    if (n >= 1001 && n <= 9999 && n % 1000 !== 0 && !out.includes(n)) out.push(n)
  }
  return out
}

interface PartHit {
  id: string
  part_no: number
  subsystem_id: string
  created_at: string
  sub: { number: number; robot_id: string; robot: { season: number; version: number | null; archived: boolean } | null } | null
}

/**
 * The part a change is about, from the first part number in its text, among the group's own
 * subsystem's parts (newest robot first). Groups with no subsystem (CNC, Electronics) match only
 * when the number means one part in the season.
 */
export async function findParts(texts: string[], group: Pick<CalGroup, 'kind' | 'season' | 'subsystem_number' | 'subsystem_id'>): Promise<(string | null)[]> {
  const firsts = texts.map((t) => partNumbersIn(t)[0] ?? null)
  const nums = [...new Set(firsts.filter((n): n is number => n != null))]
  if (!nums.length) return firsts.map(() => null)
  const { data, error } = await supabase
    .from('parts')
    .select('id, part_no, subsystem_id, created_at, sub:subsystems(number, robot_id, robot:robots(season, version, archived))')
    .in('part_no', nums)
  if (error || !data) return firsts.map(() => null)
  const hits = (data as unknown as PartHit[]).filter((p) => p.sub?.robot && !p.sub.robot.archived && p.sub.robot.season === group.season)
  const pick = (n: number) => {
    const same = hits.filter((p) => p.part_no === n)
    const mine =
      group.kind === 'project' && group.subsystem_id
        ? same.filter((p) => p.subsystem_id === group.subsystem_id)
        : group.subsystem_number != null
          ? same.filter((p) => p.sub!.number === group.subsystem_number)
          : same.length === 1
            ? same
            : []
    mine.sort((a, b) => (b.sub!.robot!.version ?? 0) - (a.sub!.robot!.version ?? 0) || b.created_at.localeCompare(a.created_at))
    return mine[0]?.id ?? null
  }
  return firsts.map((n) => (n == null ? null : pick(n)))
}

// ---------- Saving ----------

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })

export function defaultReviewTitle(day = today()) {
  const d = new Date(`${day}T12:00:00`)
  return inEnglish(() => `Review · ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`)
}

export async function createReview(input: { group_id: string; title: string; held_on?: string; doc_key?: string | null; doc_name?: string | null; source?: ReviewSource }): Promise<Res<ChangeReview>> {
  const title = input.title.trim()
  if (!title) return { error: 'Name the review first, like CDR with Omer' }
  const row: Partial<ChangeReview> = { held_on: today(), sort: Date.now() / 1000, doc_key: null, doc_name: null, ...input, title: title.slice(0, 120) }
  const add = () => supabase.from('change_reviews').insert(row).select().single()
  let { data, error } = await add()
  if (noColumn(error)) {
    delete row.source
    ;({ data, error } = await add())
  }
  return error ? { error: error.message } : { data: data as ChangeReview }
}

export async function updateReview(id: string, patch: Partial<Pick<ChangeReview, 'title' | 'held_on' | 'source'>>): Promise<Res<ChangeReview>> {
  const { data, error } = await supabase.from('change_reviews').update(patch).eq('id', id).select().maybeSingle()
  if (noColumn(error)) return { error: needsUpdate() }
  if (error) return { error: error.message.includes('check') ? 'Give the review a name.' : error.message }
  if (!data) return { error: 'This review was deleted.' }
  return { data: data as ChangeReview }
}

/** Deletes the review and the changes under it. */
export async function deleteReview(r: ChangeReview, changes: Change[]) {
  const photos = changes.filter((c) => c.review_id === r.id).flatMap((c) => c.photos)
  const { error } = await supabase.from('change_reviews').delete().eq('id', r.id)
  if (!error && photos.length) await supabase.storage.from('prototypes').remove(photos)
  return { error: error?.message }
}

/**
 * Several changes in one group at once (typed, pasted or imported), linked to their parts.
 * Tells the group's lead, once, when someone else added them.
 */
export async function addChanges(
  group: CalGroup,
  reviewId: string | null,
  texts: string[],
  who: Who,
  opts: { reviewTitle?: string; quiet?: boolean } = {},
): Promise<Res<Change[]>> {
  const clean = texts.map((t) => t.trim().slice(0, 500)).filter(Boolean)
  if (!clean.length) return { error: 'Type the change first, like Plate 3001 from 5 mm to 3' }
  const parts = await findParts(clean, group)
  const base = Date.now() / 1000
  const { data, error } = await supabase
    .from('changes')
    .insert(clean.map((text, i) => ({ group_id: group.id, review_id: reviewId, text, status: 'todo', photos: [], task_id: null, part_id: parts[i], sort: base + i / 1000 })))
    .select()
  if (error) return { error: error.message }
  if (!opts.quiet) await tellLead(group, clean.length, who, opts.reviewTitle)
  return { data: data as Change[] }
}

/** Where a group's changes live: a subsystem's on its Robots page, others on the Calendar group (pages/cal/ChangesLink.tsx). */
export const changesPath = (groupId: string) => `/changes/${groupId}`

/** One notification to the group's lead per save, unless the lead added them. */
export async function tellLead(group: Pick<CalGroup, 'id' | 'name' | 'lead_id'>, n: number, who: Who, from?: string) {
  if (!group.lead_id || group.lead_id === who.userId || n < 1) return
  const name = who.name.split(' ')[0] || 'Someone'
  const what = n === 1 ? 'a change' : `${n} changes`
  await notify([group.lead_id], 'changes_added', `${name} added ${what} to ${group.name}${from ? ` from ${from}` : ''}`, changesPath(group.id), who.userId)
}

export async function updateChange(id: string, patch: Partial<Pick<Change, 'text' | 'status' | 'part_id' | 'photos' | 'task_id' | 'review_id' | 'group_id' | 'sort' | 'assignee_id'>>): Promise<Res<Change>> {
  const { data, error } = await supabase.from('changes').update(patch).eq('id', id).select().maybeSingle()
  if (noColumn(error)) return { error: needsUpdate() }
  if (error) return { error: error.message.includes('changes_text_check') ? 'A change needs some text.' : error.message }
  if (!data) return { error: 'This change was deleted.' }
  return { data: data as Change }
}

/** Someone was given a change: they hear about it, unless they took it themselves. */
export async function tellAssignee(c: Change, group: Pick<CalGroup, 'name'> | undefined, who: Who) {
  if (!c.assignee_id || c.assignee_id === who.userId) return
  const name = who.name.split(' ')[0] || 'Someone'
  await notify([c.assignee_id], 'changes_added', `${name} gave you a change${group ? ` in ${group.name}` : ''}: ${c.text.slice(0, 80)}`, changesPath(c.group_id), who.userId)
}

export async function deleteChange(c: Change) {
  const { error } = await supabase.from('changes').delete().eq('id', c.id)
  if (!error && c.photos.length) await supabase.storage.from('prototypes').remove(c.photos)
  return { error: error?.message }
}

export async function uploadChangePhoto(groupId: string, blob: Blob) {
  const path = `changes/${groupId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`
  const { error } = await supabase.storage.from('prototypes').upload(path, blob, { contentType: 'image/jpeg' })
  return error ? { error: error.message } : { path }
}

export async function removeChangePhotos(paths: string[]) {
  if (paths.length) await supabase.storage.from('prototypes').remove(paths)
}

/** When it was finished: a change that became a task is finished when its task is. */
const finishedAt = (c: Change, tasks: Pick<Task, 'id' | 'done_at'>[]) => (c.task_id && tasks.find((t) => t.id === c.task_id)?.done_at) || c.done_at

/** Changes finished on a day in a group, for its daily update. */
export function doneOn(changes: Change[], groupId: string, day: string, tasks: Pick<Task, 'id' | 'status' | 'done_at'>[]) {
  return changes.filter((c) => {
    if (c.group_id !== groupId || changeStatus(c, tasks) !== 'done') return false
    const at = finishedAt(c, tasks)
    return !!at && new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) === day
  })
}
