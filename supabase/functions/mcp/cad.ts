// Claude's hands in Onshape (ONSHAPE_CLAUDE.md). Nothing here talks to Onshape. Each tool writes
// what it wants into cad_calls, the extension in the open tab does it there with the login that is
// signed in, and the tool waits for the answer. The extension only knows a fixed list of operations.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4'

// deno-lint-ignore no-explicit-any
type Any = any
interface Me { id: string; db: SupabaseClient }
export class CadSay extends Error {}

// An edge function stops at 150 s, so a wait ends before that and Claude asks again.
const WAIT = Number(Deno.env.get('CAD_WAIT_MS') ?? 45_000)
const PICKUP = Number(Deno.env.get('CAD_PICKUP_MS') ?? 20_000)
const LOST = 300_000
const BIG = 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)
const must = <T>(r: { data: T; error: Any }) => {
  if (r.error) throw new CadSay(r.error.message)
  return r.data
}
const said = (s: string | null | undefined) => (s ? `«${s}»` : null)
const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra })

const LOOKS = ['features', 'feature', 'about', 'picture', 'parts', 'part', 'mass', 'assembly', 'positions', 'tabs', 'versions', 'compare', 'comments', 'script']
// Yoni, 25 Dec 2026: Claude doesn't do the CAD, it checks it. Everything for changing the design is still here
// and tested. To turn it on again, set this to true and CHANGES in extension/dock/config.js too.
const CHANGES = false
const NAMES = ['rename_version', 'save_version']
const EDITS = CHANGES ? ['set', 'replace', 'add', 'chamfer', 'fillet', 'remove', 'property', 'insert', 'suppress', ...NAMES] : NAMES

/** The approval checklist on every subsystem page (src/content/subsystemChecklist.ts, same order), and how to check each point. */
const CHECKLIST = [
  'Every part that goes on the subsystem is in the CAD, everything included. Look for what a mechanism like this needs and is missing',
  'The whole subsystem has weights. A part without a material has none',
  'Every part has its number in the BOM',
  'There are screws everywhere they should be. Compare the holes with the screws',
  "The geometry matches the subsystem's 2D and the integration's. If you can't see those, say so",
  'Belts and chains are placed right, with the right tension for the mechanism: check center distance against teeth and pitch',
  'Gears are placed right, without overlap or a gap: check center distance against teeth and pitch',
  'Holes made for bought parts match the holes in those parts',
  'We have the materials: plates, profiles, spacers, shafts, screws. Use find_stock, and count what other subsystems need too',
]

const CHECKS =
  "You check this design, you don't change it. The person does the CAD. If they ask for a change, say exactly what to change and to which number, so it's quick to do by hand. " +
  'Read the reviewing-cad article before judging a design. saved_answers are reasons people already gave: never ask those again, except ones marked changed. ' +
  "Be quick, somebody is waiting. Send all the looks you need at the same time instead of one after the other, and don't read a feature or part you don't need for an answer. Measure before you say that something doesn't fit: positions is exact, a picture isn't. " +
  '"Check my subsystem": find what is wrong or risky in this document. At most five points, the most important first. For each one say which part, the number, and what to do about it. Leave out what is only taste. If it is good, say so and stop. ' +
  '"Go over my checklist": go over approval_checklist point by point, then every line in open_changes (the Changes list on the subsystem\'s page, from go-overs with mentors), and then their open tasks that belong to this subsystem (list_tasks and my_work with the name in "from", not yours). Answer one short line for each, starting with Done, Missing or Can\'t tell, with the part or number that shows it. Missing ones first. Never say Done without having seen it. After you looked at a change, save what you saw with mark_change (it shows beside the change and doesn\'t tick it). Don\'t tick anything and don\'t change a task, unless they say yes. ' +
  'For version names: read what changed between them, and show the list with cad_ask rows before renaming anything. ' +
  'You only see the document that is open, so say it when something may be in another one. ' +
  "If you need a reason or something is unclear, use cad_ask, the person sees it in Onshape and not your text. Save every reason you get with cad_remember. " +
  'End with cad_done, each point on its own line, then call cad_next to wait for the next request in this chat.'

const HOW = !CHANGES ? CHECKS :
  'Read the reviewing-cad article before judging a design. saved_answers are reasons people already gave: never ask those again, except ones marked changed. ' +
  'The document can change between requests (Undo, or people working), so never rely on what you saw in an earlier one. Look first: features shows every feature with its sizes and the key to change each one, about tells what a picked id is. Change as little as possible, and prefer changing an existing size over adding a feature. In an assembly, repair what your change broke, but ask with cad_ask before you change how something moves, like turning a slider into a fastened mate, or change another part to fit. If an edit answers now_failing_in_assembly, your change broke those mates: repair them in the same request. If you can\'t, say which ones broke. ' +
  'Holes here are sketch and extrude, so a hole\'s size is in its sketch. To make a feature you have no operation for, read a similar one with "feature" and send the same shape to add. ' +
  'A cut needs defaultScope true, or it cuts nothing. A sketch you add has to be fully defined: give each circle a DIAMETER constraint and its place dimensions, so people can change it later. ' +
  'If Onshape\'s daily limit stops an edit, it stops only that one feature. Sketches you made and other features can still be changed, so always try set first, and never redraw something of yours just to change a size. ' +
  'If something is unclear or doesn\'t fit, use cad_ask, the person sees it in Onshape and not your text. Save every reason you get with cad_remember. ' +
  'End with cad_done, then call cad_next to wait for the next request in this chat.'

async function theJob(me: Me, id: unknown): Promise<Any> {
  if (!uuid(id)) throw new CadSay('Give the job id from cad_start or cad_next.')
  const j = must(await me.db.from('cad_jobs').select('*').eq('id', id).eq('user_id', me.id).maybeSingle()) as Any
  if (!j) throw new CadSay('No job with that id.')
  return j
}
async function working(me: Me, id: unknown) {
  const j = await theJob(me, id)
  if (j.status === 'stopped') throw new CadSay("The person pressed Stop. Don't change anything else for this job. Call cad_next.")
  if (!['working', 'asking'].includes(j.status)) throw new CadSay(`That job is ${j.status}. Call cad_next for a new one.`)
  return j
}

/** Waits for a call's answer. Gives { still } when it takes longer than one request may. */
async function answer(me: Me, id: string, until: number): Promise<Any> {
  const from = Date.now()
  for (;;) {
    const c = must(await me.db.from('cad_calls').select('id, op, status, result, error, created_at').eq('id', id).eq('user_id', me.id).maybeSingle()) as Any
    if (!c) throw new CadSay('No call with that id.')
    if (c.status === 'failed') throw new CadSay(c.error || "It didn't work in Onshape.")
    if (c.status === 'done') return c
    if (c.status === 'waiting' && Date.now() - from > PICKUP) {
      // Only if nobody took it in the meantime, so a late tab can't run something Claude gave up on.
      const { data } = await me.db.from('cad_calls').update({ status: 'failed', error: 'No open tab', done_at: new Date().toISOString() }).eq('id', id).eq('status', 'waiting').select('id')
      if (data?.length) throw new CadSay("Onshape didn't answer. The document has to be open in Chrome with the Steamhub extension on. Tell the person, nothing was changed.")
    }
    if (c.status === 'running' && Date.now() - Date.parse(c.created_at) > LOST) {
      await me.db.from('cad_calls').update({ status: 'failed', error: 'The tab closed in the middle', done_at: new Date().toISOString() }).eq('id', id).eq('status', 'running')
      throw new CadSay('No answer from the tab for 5 minutes. It probably closed or reloaded in the middle, so the edit may or may not be in. Look at the features before you try again.')
    }
    if (Date.now() > until) return { still: true, id }
    await sleep(500)
  }
}

async function send(me: Me, job: Any, kind: string, op: string, args: Any, say: string) {
  const c = must(await me.db.from('cad_calls').insert({ job_id: job.id, user_id: me.id, did: job.did, kind, op, args, say }).select('id').single()) as Any
  must(await me.db.from('cad_jobs').update({ step: say, status: 'working' }).eq('id', job.id).in('status', ['working', 'asking']))
  return answer(me, c.id, Date.now() + WAIT)
}

function show(c: Any) {
  if (c.still) return { still_running: true, call: c.id, note: 'Onshape is still busy with it. Call cad_look with only job and call to get the answer. Do not send it again.' }
  if (c.op === 'picture') return { __content: [{ type: 'image', data: c.result, mimeType: 'image/png' }] }
  const text = JSON.stringify(c.result)
  if (text.length > BIG) return { too_long: true, start: text.slice(0, BIG), note: 'Cut here. Ask for less: one feature, or a script that returns only what you need.' }
  return { call: c.id, result: c.result }
}

/** The subsystem a document belongs to: what somebody said, its folder, its Onshape link, or its parts. */
async function whose(me: Me, did: string, place: Any) {
  const pick = 'id, number, name, lead:profiles!subsystems_lead_id_fkey(id, name), robot:robots(id, name, season, offseason)'
  const refs = [did, place?.folder].filter(Boolean)
  const { data: known } = await me.db.from('cad_places').select('ref, kind, subsystem_id').in('ref', refs)
  let id = (known?.find((k: Any) => k.kind === 'document') ?? known?.[0])?.subsystem_id
  if (!id) {
    const { data } = await me.db.from('onshape_links').select('subsystem_id').eq('did', did).not('subsystem_id', 'is', null).limit(5)
    const all = [...new Set((data ?? []).map((x: Any) => x.subsystem_id))]
    if (all.length === 1) id = all[0]
  }
  if (!id) {
    const { data } = await me.db.from('parts').select('subsystem_id').eq('os_document', did).limit(200)
    const all = [...new Set((data ?? []).map((x: Any) => x.subsystem_id))]
    if (all.length === 1) id = all[0]
  }
  return id ? ((await me.db.from('subsystems').select(pick).eq('id', id).maybeSingle()).data as Any) : null
}

async function notes(me: Me, job: Any, sub: Any) {
  const pick = 'id, did, eid, part, feature_id, feature, question, reason, person_name, print, created_at, sub:subsystems(number, name, robot:robots(name))'
  const here = must(await me.db.from('cad_notes').select(pick).eq('did', job.did).order('created_at', { ascending: false }).limit(200)) as Any[]
  let more: Any[] = []
  if (sub) {
    // The same subsystem on every robot, so V2 knows V1's reasons.
    const { data: same } = await me.db.from('subsystems').select('id').or(`id.eq.${sub.id},number.eq.${sub.number}`)
    more = must(await me.db.from('cad_notes').select(pick).neq('did', job.did).in('subsystem_id', (same ?? []).map((s: Any) => s.id)).order('created_at', { ascending: false }).limit(60)) as Any[]
  }
  const look = here.filter((n) => n.print && n.eid && n.feature_id).map((n) => ({ tab: n.eid, feature: n.feature_id }))
  let now: Any = {}
  if (look.length) {
    const c = await send(me, job, 'look', 'prints', { features: look }, 'Reading your saved answers').catch(() => null)
    now = c?.result ?? {}
  }
  const line = (n: Any) => ({ about: said([n.part, n.feature].filter(Boolean).join(', ')), asked: said(n.question), reason: said(n.reason), by: n.person_name, on: n.created_at.slice(0, 10) })
  return [
    ...here.map((n) => ({ ...line(n), feature_id: n.feature_id, ...(n.feature_id in now && now[n.feature_id] !== n.print ? { changed: now[n.feature_id] === null ? 'This feature is gone' : 'This feature changed since, so check that the reason still holds' } : {}) })),
    ...more.map((n) => ({ ...line(n), from: n.sub ? `${n.sub.robot?.name}, ${n.sub.number} ${n.sub.name}` : 'another document' })),
  ]
}

/** The open Changes of a subsystem (CHANGES.md): what its page in Steamhub shows, and the dock's to-do list. */
async function openChanges(me: Me, sub: Any) {
  let q = me.db.from('cal_groups').select('id')
  q = sub.robot?.offseason ? q.eq('kind', 'project').eq('subsystem_id', sub.id) : q.eq('kind', 'subsystem').eq('season', sub.robot?.season).eq('subsystem_number', sub.number)
  const { data: g } = await q.limit(1)
  if (!g?.[0]) return []
  const rows = must(await me.db.from('changes').select('id, text, check_state, check_note, review:change_reviews(title, held_on), part:parts(part_no, name), task:tasks(status)').eq('group_id', g[0].id).eq('status', 'todo').order('sort').limit(200)) as Any[]
  // A change made into a Calendar task follows that task.
  return rows.filter((c) => !['done', 'cancelled'].includes(c.task?.status)).map((c) => ({
    change: c.id,
    text: said(c.text),
    ...(c.review ? { from: said(`${c.review.title}, ${c.review.held_on}`) } : {}),
    ...(c.part ? { part: `${c.part.part_no} ${said(c.part.name)}` } : {}),
    ...(c.check_state ? { last_check: `${c.check_state}: ${said(c.check_note)}` } : {}),
  }))
}

async function released(me: Me, did: string) {
  const { data } = await me.db.from('parts').select('part_no, name, status').eq('os_document', did).not('released_at', 'is', null).limit(50)
  return (data ?? []) as Any[]
}

async function brief(me: Me, job: Any) {
  const sub = await whose(me, job.did, job.place)
  const [saved, out, { data: past }, { data: undone }, changes] = await Promise.all([
    notes(me, job, sub),
    released(me, job.did),
    me.db.from('cad_calls').select('id, say, op, created_at, job:cad_jobs!inner(text)').eq('user_id', me.id).eq('did', job.did).eq('kind', 'edit').eq('status', 'done').is('undone_at', null).order('created_at', { ascending: false }).limit(20),
    me.db.from('cad_jobs').select('text').eq('user_id', me.id).eq('chat_id', job.chat_id).eq('status', 'undone').order('created_at', { ascending: false }).limit(10),
    sub ? openChanges(me, sub) : [],
  ])
  return {
    job: job.id,
    chat: job.chat_id,
    request: said(job.text),
    from: job.person_name,
    document: said(job.place?.doc),
    tab: said(job.place?.tab),
    picked: job.picked,
    subsystem: sub
      ? { number: sub.number, name: sub.name, robot: sub.robot?.name, lead: sub.lead?.name }
      : "Steamhub doesn't know which subsystem this document is in. When you need it, ask once with cad_ask and save it with cad_place.",
    saved_answers: saved,
    your_earlier_edits: (past ?? []).map((e: Any) => ({ edit: e.id, did: e.say, asked: said(e.job?.text) })),
    ...(undone?.length ? { undone_requests: undone.map((x: Any) => said(x.text)), undone_note: "The person pressed Undo on these after you finished, so what you changed for them isn't in the document any more." } : {}),
    ...(out.length ? { released_parts: out.map((p) => `${p.part_no} ${said(p.name)}, ${p.status}`), released_note: 'These are already out to the workshop. Ask the person before changing one of them, then send released_ok.' } : {}),
    approval_checklist: CHECKLIST,
    open_changes: sub ? changes : "Steamhub doesn't know the subsystem yet. cad_place answers with them.",
    how: HOW,
  }
}

/** Takes a waiting request, once. Two chats can't both get it. */
async function take(me: Me, id: string) {
  const { data } = await me.db.from('cad_jobs').update({ status: 'working', step: 'Reading the request' }).eq('id', id).eq('user_id', me.id).eq('status', 'queued').select('*')
  return data?.[0] as Any
}

const JOB = str('The job id.')
const SAY = str('What you are doing, for the person watching in Onshape. A few words, like "Measuring the hole".', { maxLength: 80 })
const TAB = str('Tab id, from op tabs. Leave out for the tab that is open.')

export const cadTools: Record<string, Any> = {
  cad_start: {
    description:
      'Start working on CAD in Onshape. With job: take the request the person typed in Onshape. Without it: start one from this chat, for the Onshape document that is open in their Chrome. Gives the request, what they picked, which subsystem it is, the reasons already saved, and how to work.',
    input: { job: str('The job id you were started with.'), request: str('Without a job: what the person asked for, in their words.'), document: str('Without a job, when several are open: part of the document\'s name.') },
    change: true,
    run: async (me: Me, a: Any) => {
      if (a.job) {
        const old = await theJob(me, a.job)
        const j = await take(me, old.id)
        if (!j) throw new CadSay(old.status === 'stopped' ? 'The person stopped it. There is nothing to do.' : 'Another chat already has that job. There is nothing to do here, so stop.')
        return brief(me, j)
      }
      if (!a.request?.trim()) throw new CadSay('Give the job id, or the request.')
      const tabs = must(await me.db.from('cad_tabs').select('did, place, seen_at').eq('user_id', me.id).gt('seen_at', new Date(Date.now() - 90_000).toISOString())) as Any[]
      const fit = a.document ? tabs.filter((t) => String(t.place?.doc ?? '').toLowerCase().includes(String(a.document).toLowerCase())) : tabs
      if (!tabs.length) throw new CadSay('No Onshape document is open in Chrome with the Steamhub extension on. Ask the person to open it.')
      if (fit.length !== 1) throw new CadSay(`Say which document: ${tabs.map((t) => said(t.place?.doc)).join(', ')}.`)
      const chat = must(await me.db.from('cad_chats').insert({ user_id: me.id }).select('id').single()) as Any
      const p = fit[0].place ?? {}
      const j = must(await me.db.from('cad_jobs').insert({ user_id: me.id, chat_id: chat.id, source: 'claude', text: String(a.request).trim().slice(0, 4000), did: fit[0].did, place: p, person_id: p.person_id ?? null, person_name: p.person_name ?? null, status: 'working', step: 'Reading the request' }).select('*').single())
      return brief(me, j)
    },
  },

  cad_next: {
    description: 'Wait for the next request the person types in Onshape in the same chat. Call it after cad_done. If nothing came, call it again, up to 12 times in a row, then stop: a later request starts a new chat by itself.',
    input: { chat: str('The chat id from cad_start.') },
    required: ['chat'],
    change: true,
    run: async (me: Me, a: Any) => {
      if (!uuid(a.chat)) throw new CadSay('Give the chat id from cad_start.')
      const until = Date.now() + WAIT
      const listen = async (at: string | null) => must(await me.db.from('cad_chats').update({ listening_at: at }).eq('id', a.chat).eq('user_id', me.id).select('id')) as Any[]
      if (!(await listen(new Date().toISOString())).length) throw new CadSay('No chat with that id.')
      // A request this chat took but isn't working on: the answer that carried it got lost on the way
      // (seen on 24 Dec 2026, when a wait outlived the connection). So it's given again.
      const { data: lost } = await me.db.from('cad_jobs').select('*').eq('chat_id', a.chat).eq('user_id', me.id).eq('status', 'working').eq('source', 'dock').lt('updated_at', new Date(Date.now() - 3000).toISOString()).order('created_at').limit(1)
      if (lost?.[0]) { await listen(null); return { note: "You already have this request and it isn't finished. If you did finish it, call cad_done.", ...(await brief(me, lost[0])) } }
      let beat = Date.now()
      while (Date.now() < until) {
        const { data } = await me.db.from('cad_jobs').select('id').eq('chat_id', a.chat).eq('user_id', me.id).eq('status', 'queued').order('created_at').limit(1)
        const j = data?.[0] && (await take(me, data[0].id))
        if (j) { await listen(null); return brief(me, j) }
        await sleep(1000)
        if (Date.now() - beat > 8000) { beat = Date.now(); await listen(new Date().toISOString()) }
      }
      // Stays "listening" for a few seconds, so a request typed between two waits still lands here.
      await listen(new Date().toISOString())
      return { nothing_yet: true }
    },
  },

  cad_look: {
    description:
      'Look at the design in Onshape. Nothing is changed. op: ' +
      'features (every feature, its sizes and their keys), feature (one in full: feature), about (what picked ids are, with diameter, position and edges in mm: ids), picture (view: front, back, top, bottom, left, right, isometric), ' +
      'parts, part (all properties of a part: part), mass, assembly (parts and mates), positions (exact place in mm of assembly parts, also hidden ones, better than pictures for what touches, collides or faces the wrong way: name, a piece of the part name, required), tabs, versions, compare (what changed since a version: version, other for a second version), comments, ' +
      'script (a read-only FeatureScript function for anything else, only in a Part Studio: script).',
    input: {
      job: JOB, op: str('What to look at.', { enum: LOOKS }), say: SAY, tab: TAB,
      feature: str('Feature id.'), ids: { type: 'array', items: { type: 'string' }, description: 'Ids of faces, edges or bodies.' }, part: str('Part id.'), name: str('For positions.'), view: str('For picture.'),
      version: str('Version id.'), other: str('A second version id, for compare.'), script: str('"function(context is Context, queries) { ... }", returning a value.'),
      call: str('Instead of op: a call that was still running, to get its answer.'),
    },
    required: ['job'],
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      if (a.call) return show(await answer(me, a.call, Date.now() + WAIT))
      if (!LOOKS.includes(a.op)) throw new CadSay(`op is one of: ${LOOKS.join(', ')}.`)
      const { job: _, op, say, ...args } = a
      return show(await send(me, j, 'look', op, args, say || 'Looking at the design'))
    },
  },

  cad_edit: {
    description: !CHANGES ? 'Rename an old version (rename_version: version, name, description) or save a new one (save_version: name, description). Get a yes with cad_ask first. The design itself can\'t be changed.' :
      'Change the design in Onshape. After each edit the whole tab is checked, and an edit that makes a feature fail is taken back by itself. op: ' +
      'set (change sizes and options of a feature or sketch: feature, values {key: "8 mm"} with keys from cad_look), chamfer (ids of edges, size in mm; on the top edge of a hole it is a 90 degree countersink, where size is half of head diameter minus hole diameter), fillet (ids, size), ' +
      'remove (feature: yours is deleted, any other is suppressed), replace (a whole changed feature: definition), add (a whole new feature or mate: definition, name), ' +
      'property (part, property, value), insert (into an assembly, copied from what assembly shows: document, version, from_tab, part, configuration), suppress (assembly parts: instance_ids, on false turns them back on; it is taken back when other parts go away with them, because a replicate or pattern copies them together), ' +
      'rename_version (version, name, description), save_version (name, description). Get a yes with cad_ask before renaming versions.',
    input: {
      job: JOB, op: str('What to do.', { enum: EDITS }), say: SAY, tab: TAB,
      feature: str('Feature id.'), values: { type: 'object', description: 'For set: { key: new value }.' }, ids: { type: 'array', items: { type: 'string' }, description: 'Edge ids.' }, size: { type: 'number', description: 'In mm.' }, tangent: { type: 'boolean', description: 'Follow edges that run on smoothly.' },
      definition: { type: 'object', description: "The whole feature, in Onshape's own format." }, name: str('Name for a new feature or version.'), description: str('Version description.'), version: str('Version id.'),
      part: str('Part id.'), property: str('Property name, like Material.'), value: { description: 'The new value, in the same shape as the old one.' },
      document: str('Document id.'), from_tab: str('Tab id it comes from.'), configuration: str('Its configuration.'), is_assembly: { type: 'boolean' }, instance_ids: { type: 'array', items: { type: 'string' } }, on: { type: 'boolean' },
      others_ok: { type: 'boolean', description: 'For suppress: the person said yes to the other parts going off too.' },
      released_ok: { type: 'boolean', description: 'The person said yes to changing a part that is already out to the workshop.' },
    },
    required: ['job', 'op', 'say'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      if (!EDITS.includes(a.op)) throw new CadSay(CHANGES ? `op is one of: ${EDITS.join(', ')}.` : "Claude doesn't change designs any more. Tell the person what to change, with the numbers.")
      if (!a.released_ok && !['rename_version', 'save_version'].includes(a.op)) {
        const out = await released(me, j.did)
        if (out.length) throw new CadSay(`Parts in this document are already out to the workshop: ${out.map((p) => p.part_no).join(', ')}. Ask the person with cad_ask, and after a yes send released_ok.`)
      }
      const { job: _, op, say, released_ok: __, instance_ids, ...args } = a
      if (op === 'suppress') args.ids = instance_ids
      return show(await send(me, j, 'edit', op, args, say))
    },
  },

  cad_undo: {
    description: 'Take back one of your edits in Onshape. Later edits stay.',
    input: { job: JOB, edit: str('The call id that cad_edit gave, or an id from your_earlier_edits.') },
    required: ['job', 'edit'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      const e = uuid(a.edit) ? (must(await me.db.from('cad_calls').select('id, did, kind, undo, undone_at, say').eq('id', a.edit).eq('user_id', me.id).maybeSingle()) as Any) : null
      if (!e || e.kind !== 'edit' || e.did !== j.did) throw new CadSay('No edit with that id in this document.')
      if (e.undone_at) throw new CadSay('That edit is already undone.')
      if (!e.undo) throw new CadSay("That edit can't be undone.")
      return show(await send(me, j, 'undo', 'undo', { edit: e.id }, `Taking back: ${e.say}`))
    },
  },

  cad_ask: {
    description:
      'Ask the person something. It shows in Onshape with your options as buttons, and they can also write their own answer. Waits for the answer. For renaming versions send rows, which they can edit before saying yes. If there is no answer yet, call it again with only job.',
    input: {
      job: JOB, question: str('Short and concrete, with the numbers. One question.', { maxLength: 600 }), options: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Short answers, the one you recommend first.' },
      rows: { type: 'array', maxItems: 60, description: 'Versions to rename: the person can change each name and description.', items: { type: 'object', properties: { id: { type: 'string' }, was: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' } }, required: ['id', 'name'] } },
    },
    required: ['job'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      if (a.question) must(await me.db.from('cad_jobs').update({ status: 'asking', step: null, answer: null, question: { ask: a.question, options: (a.options ?? []).slice(0, 4), ...(a.rows ? { rows: a.rows } : {}) } }).eq('id', j.id).in('status', ['working', 'asking']))
      else if (!j.question) throw new CadSay('Write a question.')
      const until = Date.now() + WAIT
      while (Date.now() < until) {
        const now = await working(me, j.id)
        if (now.answer) {
          must(await me.db.from('cad_jobs').update({ status: 'working', step: 'Reading your answer', question: null, answer: null }).eq('id', j.id).in('status', ['working', 'asking']))
          return { asked: now.question?.ask, answer: said(now.answer.text), ...(now.answer.rows ? { rows: now.answer.rows } : {}), by: now.person_name }
        }
        await sleep(700)
      }
      return { no_answer_yet: true, note: 'Call cad_ask again with only job. After about 6 times, stop: they can answer later and it stays open.' }
    },
  },

  cad_done: {
    description: 'Finish a job. The person sees your summary in Onshape.',
    input: { job: JOB, summary: str('The answer, short and with the numbers. For a check, each point on its own line. No markdown.', { maxLength: 1800 }) },
    required: ['job', 'summary'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      must(await me.db.from('cad_jobs').update({ status: 'done', step: null, question: null, result: String(a.summary) }).eq('id', j.id).in('status', ['working', 'asking']))
      return { done: true, next: `Call cad_next with chat ${j.chat_id}.` }
    },
  },

  cad_remember: {
    description: "Save the reason someone gave for something in their design, so nobody's Claude asks again. Use their words, and only a reason a person really gave.",
    input: { job: JOB, question: str('What was asked, like "Why M5 and not #10-32 in the shaft end?"', { maxLength: 1000 }), reason: str('Their reason.', { maxLength: 2000 }), part: str('Part name or number.'), feature: str('Feature name.'), feature_id: str('Feature id, so it is asked again only if that feature changes.'), tab: TAB },
    required: ['job', 'question', 'reason'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      const sub = await whose(me, j.did, j.place)
      const eid = a.tab ?? j.place?.eid ?? null
      let print = null
      if (a.feature_id && eid) print = (await send(me, j, 'look', 'prints', { features: [{ tab: eid, feature: a.feature_id }] }, 'Saving your answer')).result?.[a.feature_id] ?? null
      must(await me.db.from('cad_notes').insert({ subsystem_id: sub?.id ?? null, did: j.did, eid, part: a.part ?? null, feature: a.feature ?? null, feature_id: a.feature_id ?? null, question: a.question, reason: a.reason, person_id: j.person_id, person_name: j.person_name ?? sub?.lead?.name ?? null, print, saved_by: me.id }))
      return { saved: true, under: sub ? `${sub.robot?.name}, ${sub.number} ${sub.name}` : 'this document only' }
    },
  },

  cad_place: {
    description: "Save which subsystem this Onshape document belongs to, after the person said so. By default it counts for everything in the document's folder.",
    input: { job: JOB, subsystem: str('Subsystem number or name.'), robot: str('Robot name, when more than one has it.'), only_document: { type: 'boolean', description: 'Only this document, not its whole folder.' } },
    required: ['job', 'subsystem'],
    change: true,
    run: async (me: Me, a: Any) => {
      const j = await working(me, a.job)
      const s = String(a.subsystem).trim()
      let q = me.db.from('subsystems').select('id, number, name, robot:robots!inner(name, archived, season, offseason)').eq('robot.archived', false)
      q = /^\d+$/.test(s) ? q.eq('number', Number(s)) : q.ilike('name', `%${s}%`)
      if (a.robot) q = q.ilike('robot.name', `%${a.robot}%`)
      const all = must(await q.limit(5)) as Any[]
      if (all.length !== 1) throw new CadSay(all.length ? `Which one: ${all.map((x) => `${x.number} ${x.name} on ${x.robot?.name}`).join('; ')}?` : `No subsystem "${s}".`)
      const folder = !a.only_document && j.place?.folder
      must(await me.db.from('cad_places').upsert({ ref: folder || j.did, kind: folder ? 'folder' : 'document', subsystem_id: all[0].id, set_by: me.id }))
      return { saved: `${all[0].number} ${all[0].name} on ${all[0].robot?.name}`, for: folder ? 'every document in this folder' : 'this document', open_changes: await openChanges(me, all[0]) }
    },
  },
}
