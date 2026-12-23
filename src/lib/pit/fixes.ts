import type { CalGroup } from '../cal'
import { addChanges, changeStatus, createReview, type Change } from '../changes'
import type { Who } from '../mfg'
import { putRows, type Cal } from '../useCal'

// From match to fix: what broke, written in a debrief, becomes a change in the subsystem that has
// to fix it, on a list named after the event. Each line says its match, which is also how a
// debrief finds its fixes again.

/** Subsystems a problem can go to: the season's, or any group with a design to change. */
export const fixGroups = (groups: CalGroup[]) =>
  groups.filter((g) => g.kind === 'subsystem' && g.subsystem_number != null).sort((a, b) => a.subsystem_number! - b.subsystem_number!)

/** The changes that came out of one match. `list` is the event's name, the title of its lists. */
export function fixesOf(cal: Pick<Cal, 'changes' | 'reviews' | 'groups' | 'tasks'>, list: string, matchLabel: string) {
  const mine = new Set(cal.reviews.filter((r) => r.source === 'competition' && r.title === list).map((r) => r.id))
  return cal.changes
    .filter((c) => c.review_id && mine.has(c.review_id) && c.text.startsWith(`${matchLabel}: `))
    .map((c) => ({ c, group: cal.groups.find((g) => g.id === c.group_id) ?? null, done: changeStatus(c, cal.tasks) === 'done' }))
}

const textOf = (matchLabel: string, line: string) => `${matchLabel}: ${line}`.slice(0, 500)

/** The group a line already went to. */
export const sentTo = (fixes: ReturnType<typeof fixesOf>, matchLabel: string, line: string) => fixes.find((f) => f.c.text === textOf(matchLabel, line))?.c.group_id ?? null

/** Sends these lines to the subsystem. Lines already there are left alone, so saving a debrief twice adds nothing. */
export async function sendFixes(cal: Cal, group: CalGroup, list: string, matchLabel: string, broke: string[], who: Who): Promise<{ data?: Change[]; error?: string }> {
  const have = new Set(fixesOf(cal, list, matchLabel).filter((f) => f.c.group_id === group.id).map((f) => f.c.text))
  const lines = broke.map((t) => textOf(matchLabel, t)).filter((t) => !have.has(t))
  if (!lines.length) return { data: [] }
  let review = cal.reviews.find((r) => r.group_id === group.id && r.source === 'competition' && r.title === list)
  if (!review) {
    const made = await createReview({ group_id: group.id, title: list, source: 'competition' })
    if (made.error) return { error: made.error }
    review = made.data!
    putRows('change_reviews', [review])
  }
  const res = await addChanges(group, review.id, lines, who, { reviewTitle: list })
  if (res.data) putRows('changes', res.data)
  return res
}
