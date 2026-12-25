// The Claude features of Steamhub, done by people's own Claude instead of the paid API
// (CLAUDE_IN_STEAMHUB.md). Each feature's rules and data are put together here, the job waits in
// claude_work, and the chat takes it and answers through the connector (mcp/work.ts).
//
// From the site, as the signed-in member. Each gives { job }, and the site reads the row until it's done:
//   POST { feature: 'ask', question }                 SteamLab: a question about the synced CAD data
//   POST { feature: 'cots_match', part_id, image? }   which catalog item a bought part is
//   POST { feature: 'meeting_changes', text | doc_id, doc_key?, doc_name? }
//   POST { feature: 'kick', job }                     nobody took it: open a new chat
// From cron, with the Vault key (x-claude-key):
//   POST { feature: 'reject_reports' }                one report per subsystem, on an admin's Claude
// From the connector, as the person whose Claude it is:
//   POST { action: 'take', job? | listen? }   POST { action: 'done', answers }
// The nightly recap starts in steamlab-recap and is saved here.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { background, begin, must, Say, start, wrong, type Work } from '../_shared/work.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CLAUDE = Deno.env.get('CLAUDE_URL') ?? 'https://api.anthropic.com'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-claude-key',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
// deno-lint-ignore no-explicit-any
type Any = any
const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)
const first = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0] || 'Someone'

interface Caller { id: string | null; name: string; admin: boolean; steamlab: boolean; cron: boolean }

async function caller(req: Request): Promise<Caller | null> {
  const key = req.headers.get('x-claude-key')
  if (key) {
    const { data } = await db.rpc('claude_key_ok', { k: key })
    return data === true ? { id: null, name: 'Scheduled run', admin: true, steamlab: true, cron: true } : null
  }
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data } = await db.auth.getUser(token)
  if (!data.user) return null
  const { data: p } = await db.from('profiles').select('id, name, is_admin, captain, mentor, banned').eq('id', data.user.id).maybeSingle()
  if (!p || p.banned) return null
  let steamlab = !!(p.is_admin || p.captain || p.mentor)
  if (!steamlab) {
    const [{ data: s }, { data: g }] = await Promise.all([
      db.from('subsystems').select('id').eq('lead_id', p.id).limit(1),
      db.from('cal_groups').select('id').eq('lead_id', p.id).limit(1),
    ])
    steamlab = !!(s?.length || g?.length)
  }
  return { id: p.id, name: p.name ?? 'Someone', admin: !!p.is_admin, steamlab, cron: false }
}

// ---------- Bought parts: which catalog item is this? (CATALOG.md, phase D) ----------

const MATCH_SYSTEM = `You match one bought part from an FRC robot's CAD to the item a vendor sells, so the team knows what to order and what to take from the shelf. You get the part's name from CAD, its bounding box in mm, sometimes a picture of its shape, and a numbered list of catalog candidates (vendor, SKU, title).

Rules.
- Pick the candidate that is the same item: same kind of thing, same size numbers (teeth, width, bore, outer diameter, durometer, length). 25.4 mm is 1 inch; check the bounding box against the sizes in the title (a 4" wheel is about 101.6 mm across).
- CAD names often copy the vendor's title with the words in another order. "-Mirrored" and "Legacy" in a CAD name mean nothing.
- When two vendors sell the same item, prefer the one whose title matches the CAD name's wording, since that is where the CAD came from.
- A name like "Part 3" says nothing: judge from the picture and the size only, and say "low".
- sure: "high" when the numbers all agree, "medium" when the kind is right but a number is unclear, "low" when it's a guess.
- "pick" is the candidate's number. If no candidate is the same item, pick 0 and write "search": a few words to search the catalog with (kind and sizes, like "4 in omni wheel 1.125 bearing bore"). Otherwise "search" is an empty string.
- "why": one short sentence a student can check, like "36 teeth, 9 mm wide, 1/2 in hex bore, as in the name."`

const MATCH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pick', 'sure', 'why', 'search'],
  properties: {
    pick: { type: 'integer' },
    sure: { type: 'string', enum: ['high', 'medium', 'low'] },
    why: { type: 'string' },
    search: { type: 'string' },
  },
}
const SURE: Record<string, number> = { high: 0.95, medium: 0.7, low: 0.4 }

function matchInput(p: Any, cands: Any[], image?: string): Work['input'] {
  const list = cands.map((c, i) => `${i + 1}. ${c.vendor} ${c.sku ?? ''} | ${c.title}${c.variant ? ` / ${c.variant}` : ''}`).join('\n')
  return {
    how: MATCH_SYSTEM,
    text: `CAD name: ${p.name}\nBounding box: ${(p.size ?? []).map((v: number) => Math.round(v * 10) / 10).join(' x ')} mm\nQuantity in the robot: ${p.qty}\n\nCandidates:\n${list || '(none found from the name)'}`,
    ...(image ? { image } : {}),
    schema: MATCH_SCHEMA,
  }
}

async function cotsMatch(who: Caller, b: Any) {
  const { data: p } = await db.from('parts').select('id, name, qty, size, machine').eq('id', String(b.part_id)).maybeSingle()
  if (!p) throw new Say("That part isn't there anymore.")
  if (p.machine !== 'Bought') throw new Say('Only bought parts are matched to the catalog.')
  const image = String(b.image ?? '')
  const ok = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image)
  if (ok && image.length > 3_000_000) throw new Say('The picture is too big.')
  const generic = /^\s*part\s*\d+\s*$/i.test(p.name)
  const cands = generic ? [] : (((await db.rpc('cots_rank', { p_name: p.name, lim: 8 })).data ?? []) as Any[])
  return begin(db, CLAUDE, who.id!, 'bought', matchInput(p, cands, ok ? image : undefined), { part: p, cands })
}

/** Saves the guess. Nothing fit: one more look with Claude's own search words, as a new round of the same job. */
async function cotsDone(w: Work, out: Any) {
  const { part: p, cands, again } = w.ctx
  if (!cands[out.pick - 1] && out.search.trim() && !again) {
    const seen = new Set(cands.map((c: Any) => c.key))
    const more = (((await db.rpc('cots_rank', { p_name: out.search, lim: 10 })).data ?? []) as Any[]).filter((c) => !seen.has(c.key)).slice(0, 8)
    if (more.length) return { round: { input: matchInput(p, more, w.input.image), ctx: { part: p, cands: more, again: true } } }
  }
  const pick = cands[out.pick - 1] ?? null
  const guess = {
    key: pick?.key ?? null,
    by: 'claude',
    sure: pick ? SURE[out.sure] ?? 0.4 : 0,
    why: out.why.slice(0, 300),
    for: p.name,
    alts: cands.filter((c: Any) => c.key !== pick?.key).slice(0, 3).map((c: Any) => c.key),
  }
  // A person may have confirmed it meanwhile: never overwrite that.
  must(await db.from('parts').update({ cots_guess: guess }).eq('id', p.id).is('cots_key', null).select('id'))
  return { result: { guess } }
}

// ---------- Ask: a question about the synced CAD and parts data ----------

const ASK_SYSTEM = `You answer questions from the mentors and leads of FRC team 1577 Steampunk about their robot. You get a JSON snapshot of Steamhub: robots, subsystems with their leads, how many parts are made, and what the last sync from Onshape (the CAD) found: weights, materials, flags and recent changes.

Rules.
- Use only the snapshot. If it doesn't hold the answer, say so in one sentence and say what would be needed (for example "that subsystem isn't linked to Onshape yet").
- Lead with the answer. Plain English, short sentences, no headings, no lists unless the answer is a list. At most about 120 words.
- Weights are CAD weights in kg, to two decimals, with the unit. They leave out 3D-printed parts and parts with no material; mention that only when it changes the answer.
- No blame. Name a part by its number and name.
- "numbers" holds the figures you used, each with a short label and a value with its unit, so the reader can check you. Leave it empty when you used none.`

const ASK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'numbers'],
  properties: {
    answer: { type: 'string' },
    numbers: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'value'], properties: { label: { type: 'string' }, value: { type: 'string' } } } },
  },
}

async function snapshot() {
  const [{ data: robots }, { data: subs }, { data: links }, { data: syncs }, { data: people }] = await Promise.all([
    db.from('robots').select('id, name, season, version, archived').eq('archived', false),
    db.from('subsystems').select('id, robot_id, number, name, lead_id, assembled'),
    db.from('onshape_links').select('id, subsystem_id, robot_id, doc_name, mass_g, target_g, centroid, summary, flags, unmatched, last_sync_at'),
    db.from('onshape_syncs').select('link_id, mass_g, rows, matched, note, at').order('at', { ascending: false }).limit(60),
    db.from('profiles').select('id, name'),
  ])
  const nameOf = (id: string | null) => first(((people ?? []) as Any[]).find((p) => p.id === id)?.name)
  const live = new Set(((robots ?? []) as Any[]).map((r) => r.id))
  const mySubs = ((subs ?? []) as Any[]).filter((s) => live.has(s.robot_id))
  const ids = mySubs.map((s) => s.id)
  const parts: Any[] = []
  for (let i = 0; i < ids.length; i += 40) {
    const { data } = await db.from('parts').select('subsystem_id, part_no, name, qty, machine, material, status, released_at, os_mass_g, os_bought, urgent').in('subsystem_id', ids.slice(i, i + 40)).neq('status', 'cancelled').limit(3000)
    parts.push(...(data ?? []))
  }
  const kg = (g: Any) => (g == null ? null : Math.round(Number(g) / 10) / 100)
  const linkOf = (k: string, id: string) => ((links ?? []) as Any[]).find((l) => l[k] === id)
  const onshape = (l: Any) =>
    l && {
      document: l.doc_name,
      cad_weight_kg: kg(l.mass_g),
      target_kg: kg(l.target_g),
      last_sync: l.last_sync_at,
      not_counted: { printed_parts: l.summary?.prints ?? 0, no_material_or_mass: l.summary?.no_mass ?? 0 },
      flags: l.flags,
      unmatched_parts: (l.unmatched?.onshape_n ?? 0) + (l.unmatched?.steamhub_n ?? 0),
      history: ((syncs ?? []) as Any[]).filter((s) => s.link_id === l.id).slice(0, 8).map((s) => ({ at: s.at, cad_weight_kg: kg(s.mass_g), note: s.note })),
    }
  return {
    now: new Date().toISOString(),
    robots: ((robots ?? []) as Any[]).map((r) => {
      const l = linkOf('robot_id', r.id)
      return {
        name: r.name,
        season: r.season,
        onshape: l && { ...onshape(l), centre_of_mass_m: l.centroid, groups: (l.summary?.groups ?? []).map((g: Any) => ({ name: g.name, cad_weight_kg: kg(g.mass_g) })), heaviest_parts: l.summary?.heavy ?? [] },
        subsystems: mySubs
          .filter((s) => s.robot_id === r.id)
          .map((s) => {
            const mine = parts.filter((p) => p.subsystem_id === s.id)
            const made = mine.filter((p) => p.machine !== 'Bought')
            return {
              number: s.number,
              name: s.name,
              lead: s.lead_id ? nameOf(s.lead_id) : null,
              assembled: s.assembled,
              made_parts: { total: made.length, in_design: made.filter((p) => !p.released_at).length, released: made.filter((p) => p.released_at).length, done: made.filter((p) => p.status === 'done').length },
              bought_parts: mine.length - made.length,
              onshape: onshape(linkOf('subsystem_id', s.id)) ?? 'not linked',
              parts: mine.map((p) => [p.part_no, p.name, p.machine, p.material || null, p.qty, p.status, p.os_mass_g == null ? null : Math.round(p.os_mass_g * 10) / 10]),
            }
          }),
      }
    }),
    parts_columns: ['part_no', 'name', 'machine', 'material', 'qty', 'status', 'cad_grams_each'],
  }
}

async function ask(who: Caller, b: Any) {
  if (!who.steamlab) throw new Say('Questions are for mentors and leads.')
  const q = String(b.question ?? '').trim()
  if (q.length < 3) throw new Say('Write a question first.')
  if (q.length > 400) throw new Say('Make the question shorter, under 400 letters.')
  return begin(db, CLAUDE, who.id!, 'ask', { how: ASK_SYSTEM, text: `Snapshot:\n${JSON.stringify(await snapshot())}\n\nQuestion from ${first(who.name)}: ${q}`, schema: ASK_SCHEMA }, {})
}

// ---------- Reject reports: one per subsystem, for its lead ----------

const REJECT_SYSTEM = `The workshop lead of FRC team 1577 Steampunk sent some parts back to design before making them. You write a short report for the students who designed them, so they know what to fix. You get each part with the lead's note, its history, and what stock the workshop has.

Rules.
- "why": one or two plain sentences on why it was sent back, in your own words. The lead's exact note is shown next to yours, so don't quote it.
- "fix": one concrete thing to change, like "Add the missing 5 mm hole and release it again." If the note doesn't say enough to know, say what to ask the workshop lead.
- "stock": only when the reason is material or size. Say what the workshop has that would work, from the stock list, like "There's no 6 mm plate, but 4 plates of 6.35 mm are in stock." Otherwise an empty string.
- "headline": one sentence for a phone notification, like "3 Intake parts came back: two need a different plate, one is missing a hole."
- Plain English, short, no blame, no praise. Facts only from what you were given. Units with a space: "5 mm".
- Return every part you were given, by its part_no, in the same order.`

const REJECT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'parts'],
  properties: {
    headline: { type: 'string' },
    parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['part_no', 'why', 'fix', 'stock'], properties: { part_no: { type: 'integer' }, why: { type: 'string' }, fix: { type: 'string' }, stock: { type: 'string' } } } },
  },
}

async function rejectReports(who: Caller) {
  if (!who.cron && !who.admin) throw new Say('Only the scheduled run or an admin starts this.')
  // Ten minutes after a reject, so a lead who sends back several parts gets one report.
  const before = new Date(Date.now() - 10 * 60_000).toISOString()
  const { data } = await db.from('parts').select('id, subsystem_id, part_no, name, qty, machine, material, size, released_by, rejected_note, rejected_by, rejected_at, reject_reported_at').not('rejected_note', 'is', null).not('rejected_at', 'is', null).is('released_at', null).lt('rejected_at', before).limit(200)
  const due = ((data ?? []) as Any[]).filter((p) => !p.reject_reported_at || p.reject_reported_at < p.rejected_at)
  // Waiting on Claude already. After half an hour the people hear about it in the lead's own words.
  const { data: open } = await db.from('claude_work').select('id, ctx, created_at').eq('kind', 'rejects').in('status', ['queued', 'working'])
  const asked = new Set<string>()
  for (const w of (open ?? []) as Any[]) {
    if (Date.now() - Date.parse(w.created_at) < 30 * 60_000) { for (const i of w.ctx.items) asked.add(i.part_id); continue }
    const { data: mine } = await db.from('claude_work').update({ status: 'error', error: "Claude didn't answer in time." }).eq('id', w.id).in('status', ['queued', 'working']).select('id')
    if (mine?.length) await rejectSave(w.ctx, null)
    for (const i of w.ctx.items) asked.add(i.part_id)
  }
  const todo = due.filter((p) => !asked.has(p.id))
  if (!todo.length) return { ok: true, reports: 0 }

  const [{ data: plates }, { data: pieces }, { data: people }] = await Promise.all([
    db.from('plates').select('material, thickness, length, width, state').neq('state', 'gone'),
    db.from('pieces').select('kind, material, a, b, wall, inner_d, length, status').eq('status', 'available').limit(300),
    db.from('profiles').select('id, name'),
  ])
  const nameOf = (id: string | null) => first(((people ?? []) as Any[]).find((p) => p.id === id)?.name)
  // Plates as "material thickness: how many", the way someone would say it.
  const plateCount = new Map<string, number>()
  for (const p of (plates ?? []) as Any[]) plateCount.set(`${p.material} ${Number(p.thickness)} mm`, (plateCount.get(`${p.material} ${Number(p.thickness)} mm`) ?? 0) + 1)
  const stock = {
    plates: [...plateCount].map(([k, n]) => `${k}: ${n}`),
    bars_and_tubes: ((pieces ?? []) as Any[]).map((p) => [p.kind, p.material, p.a, p.b, p.wall, p.inner_d, p.length].filter((x) => x != null && x !== '').join(' ')),
    bars_columns: 'kind material side_a side_b wall inner_diameter length, in mm',
  }

  const runner = await background(db)
  let asks = 0
  const bySub = new Map<string, Any[]>()
  for (const p of todo) bySub.set(p.subsystem_id, [...(bySub.get(p.subsystem_id) ?? []), p])
  for (const [subId, parts] of bySub) {
    const { data: sub } = await db.from('subsystems').select('id, number, name, lead_id').eq('id', subId).maybeSingle()
    if (!sub) continue
    const { data: reqs } = await db.from('part_requests').select('part_id, kind, note, by_name, status, answer, answered_by_name, created_at').in('part_id', parts.map((p) => p.id)).order('created_at')
    const label = `${sub.number} ${sub.name}`
    const ctx = {
      sub: sub.id,
      headline: `${parts.length} ${label} ${parts.length === 1 ? 'part was' : 'parts were'} sent back to design.`,
      to: [...new Set([sub.lead_id, ...parts.map((p) => p.released_by)].filter((x): x is string => !!x))],
      items: parts.map((p) => ({ part_id: p.id, part_no: p.part_no, name: p.name, note: p.rejected_note, by: nameOf(p.rejected_by), at: p.rejected_at })),
    }
    const input = {
      subsystem: label,
      parts: parts.map((p) => ({
        part_no: p.part_no,
        name: p.name,
        machine: p.machine,
        material: p.material || null,
        size_mm: p.size,
        quantity: p.qty,
        rejected_by: nameOf(p.rejected_by),
        lead_note: p.rejected_note,
        history: ((reqs ?? []) as Any[]).filter((r) => r.part_id === p.id).map((r) => ({ kind: r.kind, note: r.note, by: first(r.by_name), status: r.status, answer: r.answer, answered_by: r.answered_by_name ? first(r.answered_by_name) : null })),
      })),
      workshop_stock: stock,
    }
    try {
      if (!runner) throw new Say('No admin has connected a Claude.')
      await begin(db, CLAUDE, runner, 'rejects', { how: REJECT_SYSTEM, text: JSON.stringify(input), schema: REJECT_SCHEMA }, ctx)
    } catch (e) {
      // Claude can't be started: the people still hear about it, with the lead's own words.
      console.error('reject report without Claude', (e as Error).message)
      await rejectSave(ctx, null)
    }
    asks += 1
  }
  return { ok: true, reports: asks }
}

async function rejectSave(ctx: Any, out: Any) {
  const items = ctx.items.map((x: Any) => ({ ...x, ...(out?.parts.find((r: Any) => r.part_no === x.part_no) ?? { why: '', fix: '', stock: '' }) }))
  const headline = out?.headline || ctx.headline
  must(await db.from('reject_reports').insert({ subsystem_id: ctx.sub, headline, items, model: out ? 'own-claude' : null }).select('id'))
  await db.from('parts').update({ reject_reported_at: new Date().toISOString() }).in('id', ctx.items.map((i: Any) => i.part_id))
  if (ctx.to.length) await db.from('notifications').insert(ctx.to.map((user_id: string) => ({ user_id, kind: 'part_rejected', text: headline, link: `/manufacturing/s/${ctx.sub}` })))
  return { result: { ok: true } }
}

// ---------- Meeting changes: a meeting summary split into each group's Changes (CHANGES.md) ----------

const MEETING_SYSTEM = `You read the summary of a meeting of FRC team 1577 Steampunk, often in Hebrew, sometimes mixed with English. Mentors went over the robot and asked the groups for changes. You pull out the changes and put each under the group that has to make it, so they become checklists.

You get the doc's text and the team's groups. Each group has a key (g1, g2...), a name, its section (Mechanics, Electronics, Programming, Strategy...), a subsystem number for robot subsystems, and its lead's first name.

What counts as a change: something a group has to do, fix, check, add, move, order or decide after the meeting. "Plate 3001 from 5 mm to 3", "Add a hole for the zip tie", "Check the belt tension", "לבדוק מלאי פלטות 6.35". Skip what isn't work: who attended, general talk, things already done, praise, dates of the next meeting.

Rules.
- Keep the doc's own language and words. Never translate. Fix nothing but obvious typos.
- One line per change, short, at most about 150 characters. Keep numbers, units and part numbers exactly. Drop list marks and the group's name when the group is already clear.
- Don't merge two changes into one line, and don't split one change into two.
- Never invent a change, a number or a detail that isn't in the doc.
- Pick the group from what the doc says: a subsystem's name or number (Hebrew names too: אינטייק is Intake, שוטר is Shooter, שלדה or צ'אסי is Chassis or Drivetrain, מעלית is Elevator), a section, CNC, Workshop, or a lead's name. A heading in the doc applies to the lines under it.
- A change for a whole section with no narrower group goes to that section's own group (kind "team").
- When you can't tell which group, put the change in "unsure". Never guess.
- "already" lists lines already brought in from this doc. Leave out any change that says the same thing.
- "title": a short name for the meeting, from the doc, like "CDR" or "Mentor meeting 2 Dec". In the doc's language.
- "held_on": the meeting's date as YYYY-MM-DD when the doc says it, otherwise an empty string.`

const MEETING_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'held_on', 'groups', 'unsure'],
  properties: {
    title: { type: 'string' },
    held_on: { type: 'string' },
    groups: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['key', 'changes'], properties: { key: { type: 'string' }, changes: { type: 'array', items: { type: 'string' } } } },
    },
    unsure: { type: 'array', items: { type: 'string' } },
  },
}

/** A Google Doc shared as "anyone with the link", read as plain text. Private docs come from the picker instead. */
async function publicDoc(id: string) {
  if (!/^[\w-]{20,80}$/.test(id)) throw new Say("That doesn't look like a Google Docs link.")
  const res = await fetch(`https://docs.google.com/document/d/${id}/export?format=txt`, { redirect: 'follow' })
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok || !type.startsWith('text/plain')) return null
  return (await res.text()).replace(/^\uFEFF/, '')
}

async function meetingChanges(who: Caller, b: Any) {
  let text = typeof b.text === 'string' ? b.text : ''
  if (!text && b.doc_id) {
    const got = await publicDoc(String(b.doc_id))
    if (got == null) return { error: "That doc isn't open to anyone with the link, so Steamhub can't read it.", code: 'not_public' }
    text = got
  }
  text = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
  if (text.length < 10) throw new Say('The doc is empty. Check you picked the right one.')
  if (text.length > 80_000) throw new Say('That doc is too long to read at once. Paste only the part with the changes.')

  const { data: seasonRow } = await db.from('cal_groups').select('season').order('season', { ascending: false }).limit(1).maybeSingle()
  const season = Number(b.season) || seasonRow?.season
  const [{ data: groups }, { data: sections }, { data: people }] = await Promise.all([
    db.from('cal_groups').select('id, team, kind, name, subsystem_number, lead_id, sort').eq('season', season),
    db.from('cal_sections').select('key, name'),
    db.from('profiles').select('id, name'),
  ])
  const list = ((groups ?? []) as Any[]).sort((a, b2) => String(a.team).localeCompare(String(b2.team)) || a.sort - b2.sort)
  if (!list.length) throw new Say("This season's Calendar has no groups yet.")
  const secName = (k: string) => ((sections ?? []) as Any[]).find((x) => x.key === k)?.name ?? k
  const nameOf = (id: string | null) => (id ? first(((people ?? []) as Any[]).find((p) => p.id === id)?.name) : null)
  const keyed = list.map((g, i) => ({ key: `g${i + 1}`, id: g.id }))
  const forClaude = list.map((g, i) => ({ key: `g${i + 1}`, name: g.name, section: secName(g.team), kind: g.kind, subsystem_number: g.subsystem_number, lead: nameOf(g.lead_id) }))

  // What this doc already gave, so importing it again brings only what's new.
  let already: string[] = []
  const docKey = typeof b.doc_key === 'string' ? b.doc_key.slice(0, 200) : ''
  if (docKey) {
    const { data: revs } = await db.from('change_reviews').select('id').eq('doc_key', docKey)
    const ids = ((revs ?? []) as Any[]).map((r) => r.id)
    if (ids.length) {
      const { data: ch } = await db.from('changes').select('text').in('review_id', ids).limit(500)
      already = ((ch ?? []) as Any[]).map((c) => c.text)
    }
  }

  return begin(db, CLAUDE, who.id!, 'meeting', { how: MEETING_SYSTEM, text: `Groups:\n${JSON.stringify(forClaude)}\n\nAlready brought in from this doc:\n${JSON.stringify(already)}\n\nToday is ${new Date().toISOString().slice(0, 10)}.${b.doc_name ? ` The doc is called "${String(b.doc_name).slice(0, 120)}".` : ''}\n\nThe doc:\n${text}`, schema: MEETING_SCHEMA }, { keyed, chars: text.length })
}

function meetingDone(out: Any, { keyed, chars }: { keyed: { key: string; id: string }[]; chars: number }) {
  const clean = (xs: unknown) => (Array.isArray(xs) ? xs.map((x) => String(x).replace(/\s+/g, ' ').trim().slice(0, 500)).filter(Boolean) : [])
  const unsure = clean(out.unsure)
  const byGroup: { group_id: string; changes: string[] }[] = []
  for (const g of out.groups ?? []) {
    const id = keyed.find((k) => k.key === g.key)?.id
    const lines = clean(g.changes)
    if (!lines.length) continue
    if (!id) {
      unsure.push(...lines)
      continue
    }
    const at = byGroup.find((x) => x.group_id === id)
    if (at) at.changes.push(...lines)
    else byGroup.push({ group_id: id, changes: lines })
  }
  const heldOn = /^\d{4}-\d{2}-\d{2}$/.test(out.held_on ?? '') ? out.held_on : ''
  return { title: String(out.title ?? '').trim().slice(0, 120), held_on: heldOn, groups: byGroup, unsure, chars }
}

// ---------- SteamLab's nightly recap (collected and started by steamlab-recap) ----------

interface RecapCtx { day: string; weekday: string; events: number; subs: { id: string; name: string; lead_id: string | null }[]; peek?: boolean; dry?: boolean }

async function recapDone(ctx: RecapCtx, out: Any) {
  if (ctx.peek) return { result: out }
  const { day, events, subs } = ctx
  const row = (scope: string, r: Any) => ({ day, scope, headline: r.headline, paragraphs: r.paragraphs, look: r.look.slice(0, 3), events, model: 'own-claude' })
  const rows = [row('team', out.team), ...out.subsystems.filter((s: Any) => subs.some((x) => x.id === s.subsystem_id)).map((s: Any) => row(s.subsystem_id, s))]
  must(await db.from('steamlab_recaps').upsert(rows, { onConflict: 'day,scope' }).select('day'))
  if (!ctx.dry) {
    const { data: mentors } = await db.from('profiles').select('id').or('mentor.eq.true,is_admin.eq.true').eq('banned', false).eq('shared', false)
    const mentorIds = new Set(((mentors ?? []) as { id: string }[]).map((m) => m.id))
    const notes = [...mentorIds].map((user_id) => ({ user_id, kind: 'steamlab', text: `SteamLab, ${ctx.weekday}: ${out.team.headline}`, link: `/steamlab?day=${day}` }))
    for (const r of rows.slice(1)) {
      const sub = subs.find((s) => s.id === r.scope)!
      if (sub.lead_id && !mentorIds.has(sub.lead_id)) notes.push({ user_id: sub.lead_id, kind: 'steamlab', text: `SteamLab, ${ctx.weekday}, ${sub.name}: ${r.headline}`, link: `/steamlab?day=${day}&scope=${r.scope}` })
    }
    if (notes.length) {
      const { error } = await db.from('notifications').insert(notes)
      if (error) console.error('steamlab push failed', error.message)
    }
  }
  return { result: { recaps: rows.length } }
}

// ---------- The chat's side ----------

const finish = async (w: Work, out: Any): Promise<{ result?: Any; round?: { input: Work['input']; ctx: Any } }> => {
  switch (w.kind) {
    case 'ask': return { result: { answer: out.answer, numbers: out.numbers.slice(0, 8) } }
    case 'bought': return cotsDone(w, out)
    case 'meeting': return { result: meetingDone(out, w.ctx) }
    case 'rejects': return rejectSave(w.ctx, out)
    case 'recap': return recapDone(w.ctx, out)
  }
}

/** The job this chat was started for, plus what else waits for the same person: bought parts come in dozens. */
async function take(who: Caller, b: Any) {
  if (b.listen) must(await db.from('claude_tasks').update({ listening_at: new Date().toISOString() }).eq('user_id', who.id).select('user_id'))
  const { data: waiting } = await db.from('claude_work').select('id, kind').eq('user_id', who.id).eq('status', 'queued').order('created_at').limit(40)
  const all = (waiting ?? []) as Any[]
  const lead = uuid(b.job) ? all.find((w) => w.id === b.job) : all[0]
  if (!lead && uuid(b.job)) {
    const old = must(await db.from('claude_work').select('status').eq('id', b.job).eq('user_id', who.id).maybeSingle()) as Any
    if (!old) throw new Say("That job isn't in this account. The Steamhub connector has to be signed in as the person who started it.")
    if (!all.length) return { jobs: [], note: 'Another chat already took that job. There is nothing to do here, so stop.' }
  }
  const head = lead ?? all[0]
  if (!head) return { jobs: [] }
  const ids = head.kind === 'bought' ? [head, ...all.filter((w) => w.kind === 'bought' && w.id !== head.id)].slice(0, 8).map((w) => w.id) : [head.id]
  const mine = must(await db.from('claude_work').update({ status: 'working' }).in('id', ids).eq('status', 'queued').select('id, kind, input')) as Any[]
  if (mine.length) await db.from('claude_tasks').update({ listening_at: null, starting_at: null }).eq('user_id', who.id)
  return { jobs: mine.map((w) => ({ job: w.id, kind: w.kind, how: w.input.how, text: w.input.text, image: w.input.image, schema: w.input.schema })) }
}

async function done(who: Caller, b: Any) {
  const saved: string[] = []
  const bad: { job: string; problem: string }[] = []
  let wait = false
  for (const a of (Array.isArray(b.answers) ? b.answers : []).slice(0, 40)) {
    const no = (problem: string) => bad.push({ job: String(a?.job), problem })
    const w = uuid(a?.job) ? (must(await db.from('claude_work').select('*').eq('id', a.job).eq('user_id', who.id).maybeSingle()) as Work | null) : null
    if (!w) { no('No job with that id in this account'); continue }
    if (w.status !== 'working') { saved.push(w.id); continue }
    const answer = typeof a.answer === 'string' ? (() => { try { return JSON.parse(a.answer) } catch { return null } })() : a.answer
    const w1 = wrong(answer, w.input.schema)
    if (w1) { no(w1); continue }
    // Claimed first, so an answer sent twice is saved once.
    const mine = must(await db.from('claude_work').update({ status: 'done' }).eq('id', w.id).eq('status', 'working').select('id')) as Any[]
    if (!mine.length) { saved.push(w.id); continue }
    try {
      const r = await finish(w, answer)
      must(await db.from('claude_work').update(r.round ? { status: 'queued', ...r.round } : { result: r.result, input: {} }).eq('id', w.id).select('id'))
      saved.push(w.id)
      if (r.round || w.kind === 'ask' || w.kind === 'bought') wait = true
    } catch (e) {
      console.error('claude-work not saved', w.kind, (e as Error).message)
      await db.from('claude_work').update({ status: 'working' }).eq('id', w.id)
      no("Steamhub couldn't save this one. Send it once more.")
    }
  }
  const { count } = await db.from('claude_work').select('id', { count: 'exact', head: true }).eq('user_id', who.id).eq('status', 'queued')
  return { saved, wrong: bad, wait: wait || !!count }
}

/** The site waited and no chat took the job: the one that should have is gone. */
async function kick(who: Caller, b: Any) {
  const w = uuid(b.job) ? (must(await db.from('claude_work').select('id, user_id, status').eq('id', b.job).eq('user_id', who.id).maybeSingle()) as Any) : null
  if (w?.status === 'queued') await start(db, CLAUDE, w)
  return { ok: true }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const who = await caller(req)
  if (!who) return json({ error: 'Sign in first.' }, 401)
  let b: Any
  try { b = await req.json() } catch { return json({ error: 'Nothing to do.' }, 400) }
  try {
    if (b.feature === 'reject_reports') return json(await rejectReports(who))
    if (who.cron) return json({ error: 'That one is for people.' })
    if (b.action === 'take') return json(await take(who, b))
    if (b.action === 'done') return json(await done(who, b))
    if (b.feature === 'ask') return json(await ask(who, b))
    if (b.feature === 'cots_match') return json(await cotsMatch(who, b))
    if (b.feature === 'meeting_changes') return json(await meetingChanges(who, b))
    if (b.feature === 'kick') return json(await kick(who, b))
    return json({ error: "Steamhub doesn't know that Claude feature." })
  } catch (e) {
    if (e instanceof Say) return json({ error: e.message })
    console.error('claude-work failed', b?.feature ?? b?.action, (e as Error).message)
    return json({ error: 'Something went wrong on the way to Claude. Try again.' }, 500)
  }
})
