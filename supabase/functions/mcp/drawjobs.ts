// The drawing chat (DRAWING_RULES.md, "The flow"). Steamhub starts the person's own Claude after an
// upload (claude-chat), the chat takes the job here, draws each part with draw_part, and then waits
// for comments people write on the parts.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4'

// deno-lint-ignore no-explicit-any
type Any = any
interface Me { id: string; name: string; db: SupabaseClient }
export class JobSay extends Error {}

const WAIT = Number(Deno.env.get('CAD_WAIT_MS') ?? 45_000)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)
const must = <T>(r: { data: T; error: Any }) => {
  if (r.error) throw new JobSay(r.error.message)
  return r.data
}
const said = (s: string | null | undefined) => (s ? `«${s}»` : undefined)
const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })

const HOW =
  'First read the knowledge article drawing-rules, once per chat, and follow it. Then take the parts one at a time: get_drawing (one call at a time), work out what the part is and what the person making it needs, ' +
  'and send draw_part with this job. Use preview until warnings and missing are both empty and the picture reads well, then send it again without preview: it goes to the workshop page by itself, nobody has to approve it. ' +
  'Look at the picture every time and ask yourself if a student could make the part from it without a calculator. ' +
  "Check the stock with find_stock before you write STOCK. When something doesn't add up (an odd number like 11.98, a tap or a screw hole that isn't clear, a bearing seat, a tolerance), draw it as well as you can and put your question in draw_part's question. The CAD person sees it on the part and answers there. Never guess silently and never round. " +
  "Steamhub draws only the parts made only on the CNC. Every other part has no drawing until you make one, so don't skip a part because something is unclear: draw it and ask. draw_skip is only for a part that needs no drawing, like one made only on the CNC or a bought part. " +
  'When every part is drawn or skipped, call draw_done, then draw_next to wait for comments.'

export async function jobOf(me: Me, id: unknown): Promise<Any> {
  if (!uuid(id)) throw new JobSay('Give the job id from draw_start or draw_next.')
  const j = must(await me.db.from('draw_jobs').select('*').eq('id', id).eq('user_id', me.id).maybeSingle()) as Any
  if (!j) throw new JobSay('No drawing job with that id in this account.')
  if (j.status === 'stopped') throw new JobSay("The person stopped this job. Don't draw anything else for it. Call draw_next.")
  if (j.status !== 'working') throw new JobSay(`That job is ${j.status}. Call draw_next for a new one.`)
  return j
}

/** Checks before drawing that the part belongs to the job. */
export async function itemOf(me: Me, job: Any, partId: string) {
  const i = must(await me.db.from('draw_items').select('*').eq('job_id', job.id).eq('part_id', partId).maybeSingle())
  if (!i) throw new JobSay("That part isn't in this job. Leave out job to change another part, and only when the person asked for it.")
  return i
}

export async function step(me: Me, job: Any, text: string) {
  must(await me.db.from('draw_jobs').update({ step: text }).eq('id', job.id).eq('status', 'working').select('id'))
}

/** Marks a part and says what's left. */
export async function mark(me: Me, job: Any, partId: string, patch: Any) {
  must(await me.db.from('draw_items').update(patch).eq('job_id', job.id).eq('part_id', partId).select('part_id'))
  const left = must(await me.db.from('draw_items').select('part:parts(part_no)').eq('job_id', job.id).eq('state', 'waiting')) as Any[]
  await step(me, job, left.length ? 'Drawing the next part' : 'Finishing')
  return left.length ? { still_to_draw: left.map((l) => l.part?.part_no).sort((a, b) => a - b) } : { still_to_draw: [], next: 'Call draw_done.' }
}

async function brief(me: Me, job: Any) {
  const [{ data: sub }, items] = await Promise.all([
    me.db.from('subsystems').select('id, number, name, lead:profiles!subsystems_lead_id_fkey(name), robot:robots(name)').eq('id', job.subsystem_id).maybeSingle(),
    me.db.from('draw_items').select('state, part:parts(id, part_no, name, shown_name, machine, material, qty, size, notes, status, released_at, status)').eq('job_id', job.id).then(must) as Promise<Any[]>,
  ])
  const s = sub as Any
  const { data: talk } = await me.db.from('draw_items').select('part_id, question, answer').in('part_id', items.map((i) => i.part?.id).filter(Boolean)).not('question', 'is', null).order('updated_at', { ascending: false }).limit(60)
  return {
    job: job.id,
    chat: job.chat_id,
    what: job.kind === 'upload' ? 'A new STEP came in. Draw these parts.' : 'Someone wrote about the drawing of this part. Change what they ask and leave the rest as it is.',
    ...(job.request ? { comment: said(job.request), from: job.by_name } : {}),
    robot: said(s?.robot?.name),
    subsystem: s ? { number: s.number, name: said(s.name), lead: s.lead?.name } : undefined,
    parts: items
      .filter((i) => i.state === 'waiting' && i.part)
      .sort((a, b) => a.part.part_no - b.part.part_no)
      .map((i) => ({
        id: i.part.id, number: i.part.part_no, name: said(i.part.shown_name || i.part.name), machine: i.part.machine, material: i.part.material, qty: i.part.qty, size_mm: i.part.size, notes: said(i.part.notes),
        ...(i.part.released_at ? { released: 'Already out to the workshop. A new drawing gets the next revision number by itself.' } : {}),
        ...(() => { const t = (talk ?? []).filter((x: Any) => x.part_id === i.part.id); return t.length ? { asked_before: t.map((x: Any) => ({ question: said(x.question), answer: said(x.answer) ?? 'no answer yet' })) } : {} })(),
      })),
    how: HOW,
  }
}

async function take(me: Me, id: string) {
  const { data } = await me.db.from('draw_jobs').update({ status: 'working', step: 'Reading the parts' }).eq('id', id).eq('user_id', me.id).eq('status', 'queued').select('*')
  return data?.[0] as Any
}

export const jobTools: Record<string, Any> = {
  draw_start: {
    description: 'Take a drawing job that Steamhub started this chat for: the parts of an upload, or a comment on a drawing. Gives the parts and how to work.',
    input: { job: str('The job id you were started with.') },
    required: ['job'],
    change: true,
    run: async (me: Me, a: Any) => {
      if (!uuid(a.job)) throw new JobSay('Give the job id you were started with.')
      const j = await take(me, a.job)
      if (j) return brief(me, j)
      const old = must(await me.db.from('draw_jobs').select('status').eq('id', a.job).eq('user_id', me.id).maybeSingle()) as Any
      if (!old) throw new JobSay("That job isn't in this account. The Steamhub connector has to be signed in as the person who started it.")
      throw new JobSay(old.status === 'stopped' ? 'The person stopped it. There is nothing to do.' : 'Another chat already has that job. There is nothing to do here, so stop.')
    },
  },

  draw_next: {
    description: 'Wait for the next comment on the drawings of this subsystem. Call it after draw_done. If nothing came, call it again, up to 12 times in a row, then stop: a later comment starts a new chat by itself.',
    input: { chat: str('The chat id from draw_start.') },
    required: ['chat'],
    change: true,
    run: async (me: Me, a: Any) => {
      if (!uuid(a.chat)) throw new JobSay('Give the chat id from draw_start.')
      const listen = async (at: string | null) => must(await me.db.from('draw_chats').update({ listening_at: at }).eq('id', a.chat).eq('user_id', me.id).select('id')) as Any[]
      if (!(await listen(new Date().toISOString())).length) throw new JobSay('No chat with that id.')
      // A job this chat took but never finished: the answer that carried it may have got lost on the way.
      const { data: lost } = await me.db.from('draw_jobs').select('*').eq('chat_id', a.chat).eq('user_id', me.id).eq('status', 'working').order('created_at').limit(1)
      if (lost?.[0]) { await listen(null); return { note: "This job isn't finished yet. If you did finish it, call draw_done.", ...(await brief(me, lost[0])) } }
      const until = Date.now() + WAIT
      let beat = Date.now()
      while (Date.now() < until) {
        const { data } = await me.db.from('draw_jobs').select('id').eq('chat_id', a.chat).eq('user_id', me.id).eq('status', 'queued').order('created_at').limit(1)
        const j = data?.[0] && (await take(me, data[0].id))
        if (j) { await listen(null); return brief(me, j) }
        await sleep(1000)
        if (Date.now() - beat > 8000) { beat = Date.now(); await listen(new Date().toISOString()) }
      }
      await listen(new Date().toISOString())
      return { nothing_yet: true }
    },
  },

  draw_skip: {
    description: "Leave out a part that needs no drawing from you: made only on the CNC (Steamhub draws those) or bought. Any other part stays without a drawing, so draw it and ask what's unclear.",
    input: { job: str('The job id.'), part: str('The part id from the job.'), why: str('Why, in a few words. People see it.', { maxLength: 300 }) },
    required: ['job', 'part', 'why'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await jobOf(me, a.job)
      if (!uuid(a.part)) throw new JobSay('Give the part id from the job.')
      await itemOf(me, j, a.part)
      return mark(me, j, a.part, { state: 'skipped', note: String(a.why).slice(0, 1000) })
    },
  },

  draw_done: {
    description: 'Finish a drawing job. The person gets a notification with your summary.',
    input: { job: str('The job id.'), summary: str('What you drew or changed and what you need answers on, in one or two short sentences.', { maxLength: 600 }) },
    required: ['job', 'summary'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await jobOf(me, a.job)
      const items = must(await me.db.from('draw_items').select('state, question, answer, part:parts(id, part_no)').eq('job_id', j.id)) as Any[]
      const left = items.filter((i) => i.state === 'waiting')
      if (left.length) throw new JobSay(`Not finished: ${left.map((l) => l.part?.part_no).join(', ')} still wait. Draw each one or draw_skip it with a reason.`)
      must(await me.db.from('draw_jobs').update({ status: 'done', step: null, result: String(a.summary) }).eq('id', j.id).eq('status', 'working').select('id'))
      const drawn = items.filter((i) => i.state === 'drawn').length, asks = items.filter((i) => i.question && !i.answer).length
      const text = j.kind === 'upload' ? `Claude drew ${drawn} ${drawn === 1 ? 'part' : 'parts'}${asks ? `, with ${asks} ${asks === 1 ? 'question' : 'questions'} for you` : ''}` : `Claude answered your comment on ${items[0]?.part?.part_no}`
      await me.db.from('notifications').insert({ user_id: j.user_id, kind: 'drawings', text, link: j.kind === 'upload' || !items[0]?.part ? `/manufacturing/s/${j.subsystem_id}` : `/manufacturing/p/${items[0].part.id}` })
      return { done: true, next: `Call draw_next with chat ${j.chat_id}.` }
    },
  },
}
