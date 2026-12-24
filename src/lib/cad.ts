import { useEffect, useMemo, useState } from 'react'
import { addChanges, createReview, partNumbersIn, type Change, type ChangeReview, type ReviewSource } from './changes'
import type { CalGroup } from './cal'
import type { Part, Who } from './mfg'
import { supabase } from './supabase'

// The CAD list (CHANGES.md): whose changes they are, and whether the CAD shows them done. A change
// remembers its part as it was when it was written (`baseline`, a database trigger). The nightly
// Onshape sync and STEP uploads keep the part current, so comparing the two costs nothing.
// A mark is only a hint: a person ticks the change.

export const SOURCES: { value: ReviewSource; label: string }[] = [
  { value: 'review', label: 'CAD go-over' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'workshop', label: 'Workshop' },
  { value: 'test', label: 'Test' },
  { value: 'competition', label: 'Competition' },
]
export const sourceLabel = (s: ReviewSource | undefined) => SOURCES.find((x) => x.value === (s ?? 'review'))!.label

/** Yours: given to you, or to nobody in a group you lead. */
export const isMine = (c: Pick<Change, 'assignee_id' | 'group_id'>, groups: Pick<CalGroup, 'id' | 'lead_id'>[], me: string | null) =>
  !!me && (c.assignee_id ? c.assignee_id === me : groups.find((g) => g.id === c.group_id)?.lead_id === me)

export interface CadMark {
  state: 'done' | 'not_yet' | 'unsure'
  why: string
}
export const MARK_LABEL: Record<CadMark['state'], string> = { done: 'Looks done', not_yet: 'Not yet', unsure: "Can't tell" }

type PartNow = Pick<Part, 'id' | 'part_no' | 'material' | 'size' | 'qty' | 'sig' | 'status' | 'subsystem_id'> & { os_mass_g?: number | null }

const nums = (s: string) => [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))
const near = (a: number, b: number) => Math.abs(a - b) < 0.051
const round = (n: number) => String(Math.round(n * 100) / 100)
const sorted = (s: number[]) => [...s].map(Number).sort((a, b) => b - a)

/** What moved in the CAD since the change was written, against what the change asked for. */
export function cadMark(c: Pick<Change, 'text' | 'baseline' | 'check_state' | 'check_note' | 'check_at' | 'created_at'>, part: PartNow | undefined, readAt: string | undefined): CadMark | null {
  const checked: CadMark | null = c.check_state ? { state: c.check_state, why: c.check_note || 'Checked in Onshape' } : null
  const b = c.baseline
  if (!part || !b) return checked
  const no = part.part_no
  if (part.status === 'cancelled' && b.status !== 'cancelled') {
    const asked = /\b(delete|remove|drop|cancel|no need)\b|למחוק|להוריד|לבטל/i.test(c.text)
    return { state: asked ? 'done' : 'unsure', why: `${no} is no longer in the CAD` }
  }
  // The numbers the change asks for, without the part numbers it names.
  const skip = partNumbersIn(c.text)
  const want = nums(c.text).filter((n) => !skip.includes(n))
  const moved: { what: string; hit: boolean }[] = []
  const was = sorted(b.size ?? []), is = sorted(part.size ?? [])
  is.forEach((n, i) => {
    if (was[i] == null || near(n, was[i])) return
    moved.push({ what: `${round(was[i])} mm became ${round(n)} mm`, hit: want.some((w) => near(w, n)) })
  })
  if (b.material && part.material !== b.material) {
    const before = nums(b.material)
    moved.push({ what: `${b.material} became ${part.material}`, hit: nums(part.material).some((n) => !before.includes(n) && want.some((w) => near(w, n))) || c.text.toLowerCase().includes(part.material.toLowerCase()) })
  }
  if (b.qty != null && part.qty !== b.qty) moved.push({ what: `×${b.qty} became ×${part.qty}`, hit: want.includes(part.qty) })
  const hit = moved.find((m) => m.hit)
  if (hit) return { state: 'done', why: `${no}: ${hit.what}` }
  // Someone looked, and nothing here says otherwise.
  if (checked) return checked
  if (moved.length) return { state: 'unsure', why: `${no}: ${moved.map((m) => m.what).join(', ')}` }
  if (b.sig && part.sig !== b.sig) return { state: 'unsure', why: `${no} has a new shape in the CAD` }
  if (b.mass && part.os_mass_g && Math.abs(part.os_mass_g / b.mass - 1) > 0.01) return { state: 'unsure', why: `${no}: ${Math.round(b.mass)} g became ${Math.round(part.os_mass_g)} g` }
  // Only when the CAD was read again after the change was written; before that nobody knows.
  if (readAt && readAt > c.created_at) return { state: 'not_yet', why: `${no} is the same in the CAD` }
  return null
}

/** Marks for a list of changes, from the parts they name and when their CAD was last read. */
export function useCadMarks(changes: Change[]) {
  const ids = [...new Set(changes.map((c) => c.part_id).filter((x): x is string => !!x))].sort().join(',')
  const [data, setData] = useState<{ parts: Map<string, PartNow>; read: Map<string, string> }>({ parts: new Map(), read: new Map() })
  useEffect(() => {
    if (!ids) return
    let live = true
    void (async () => {
      const list = ids.split(',')
      const rows: PartNow[] = []
      for (let i = 0; i < list.length; i += 100) {
        const { data } = await supabase.from('parts').select('id, part_no, material, size, qty, sig, status, subsystem_id, os_mass_g').in('id', list.slice(i, i + 100))
        rows.push(...((data as PartNow[] | null) ?? []))
      }
      const subs = [...new Set(rows.map((p) => p.subsystem_id))]
      const read = new Map<string, string>()
      const keep = (id: string | null, at: string | null) => {
        if (id && at && at > (read.get(id) ?? '')) read.set(id, at)
      }
      if (subs.length) {
        const [links, ups] = await Promise.all([
          supabase.from('onshape_links').select('subsystem_id, last_checked_at, last_sync_at').in('subsystem_id', subs),
          supabase.from('step_uploads').select('subsystem_id, uploaded_at').in('subsystem_id', subs).order('uploaded_at', { ascending: false }).limit(200),
        ])
        for (const l of links.data ?? []) {
          keep(l.subsystem_id, l.last_checked_at)
          keep(l.subsystem_id, l.last_sync_at)
        }
        for (const u of ups.data ?? []) keep(u.subsystem_id, u.uploaded_at)
      }
      if (live) setData({ parts: new Map(rows.map((p) => [p.id, p])), read })
    })()
    return () => {
      live = false
    }
  }, [ids])
  return useMemo(() => {
    const out = new Map<string, CadMark>()
    for (const c of changes) {
      const p = c.part_id ? data.parts.get(c.part_id) : undefined
      const m = cadMark(c, p, p && data.read.get(p.subsystem_id))
      if (m) out.set(c.id, m)
    }
    return out
  }, [changes, data])
}

/** Who has a mark on People: CAD people get the CAD list, pit people get called to the pit. */
const marked: Partial<Record<'cad' | 'pit', Promise<string[]>>> = {}
const loadMarked = (mark: 'cad' | 'pit') =>
  (marked[mark] = Promise.resolve(supabase.from('profiles').select('id').eq(mark, true)).then(({ data }) => {
    // Didn't load: the next page asks again
    if (!data) delete marked[mark]
    return ((data as { id: string }[] | null) ?? []).map((p) => p.id)
  }))
function useMarked(mark: 'cad' | 'pit') {
  const [ids, setIds] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    void (marked[mark] ?? loadMarked(mark)).then((x) => (setIds(x), setReady(true)))
  }, [mark])
  const reload = async () => setIds(await loadMarked(mark))
  return { ids, ready, reload }
}
export const useCadPeople = () => useMarked('cad')
export const usePitPeople = () => useMarked('pit')

/** What to paste to a Claude that has both the Steamhub connector and Chrome: one group's changes, or the person's own. */
export const checkPrompt = (where: string | null) =>
  `Check ${where ? `the open changes of ${where}` : 'my open changes'} in Steamhub against Onshape.

1. Call list_changes in the Steamhub connector${where ? ` for ${where}` : ' with mine set to true'}.
2. For each open change, open its Onshape link in Chrome and look at the part or assembly it's about. Read a real dimension, material or mate whenever you can. Only read: don't edit anything in Onshape.
3. Call mark_change for each one: done, not_yet or unsure, with one short sentence saying what you saw and the number you read. If you can't measure it, say unsure.
4. End with a short list of what's still not done.

Don't tick any change as done yourself.`

export const reviewOf = (c: Change, reviews: ChangeReview[]) => reviews.find((r) => r.id === c.review_id)

// ---------- From other places into the list ----------

/** The Calendar group whose changes a subsystem's are: an off-season project's own, or the season's by number. */
export async function groupOfSubsystem(subsystemId: string): Promise<CalGroup | null> {
  const own = await supabase.from('cal_groups').select('*').eq('subsystem_id', subsystemId).limit(1)
  if (own.data?.length) return own.data[0] as CalGroup
  const { data: sub } = await supabase.from('subsystems').select('number, robot:robots(season, offseason)').eq('id', subsystemId).maybeSingle()
  const robot = (sub as unknown as { number: number; robot: { season: number; offseason?: boolean } | null } | null)?.robot
  return robot && !robot.offseason ? groupByNumber(robot.season, sub!.number) : null
}
export async function groupByNumber(season: number, number: number): Promise<CalGroup | null> {
  const { data } = await supabase.from('cal_groups').select('*').eq('kind', 'subsystem').eq('season', season).eq('subsystem_number', number).limit(1)
  return (data?.[0] as CalGroup | undefined) ?? null
}

/** Puts lines in a group's list under one heading per source, made the first time it's needed. */
export async function sendToList(group: CalGroup, source: ReviewSource, title: string, texts: string[], who: Who) {
  const { data } = await supabase.from('change_reviews').select('*').eq('group_id', group.id).eq('title', title).order('created_at', { ascending: false }).limit(1)
  const old = data?.[0] as ChangeReview | undefined
  const review = old ? { data: old, error: undefined } : await createReview({ group_id: group.id, title, source })
  if (review.error) return { error: review.error }
  return addChanges(group, review.data!.id, texts, who, { reviewTitle: title })
}
