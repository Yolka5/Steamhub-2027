// Steamhub's one door to Claude (ONSHAPE.md phase 4). The API key lives only here, as the secret
// ANTHROPIC_API_KEY. Each feature has its prompt on the server, so the browser can't send its own:
// it names a feature and hands over ids, a question or a drawing.
//
//   POST { feature: 'part_review', part_id, image }   checks one part's drawing and route
//   POST { feature: 'part_review', example_id, image } the same, on a drawing-training example
//   POST { feature: 'drawing_notes' }                 admin: turn training feedback into rules
//   POST { feature: 'ask', question }                 SteamLab: a question about the synced CAD data
//   POST { feature: 'cots_match', part_id, image? }   which catalog item a bought part is
//   POST { feature: 'drawing', part_id | example_id, image, candidates, geometry, engine }
//                                                     which of the engine's dimensions to draw, where
//   POST { feature: 'drawing_edit', part_id, request, image, current, candidates, views, now_views, note }
//                                                     a change to a part's drawing, asked in plain words
//   POST { feature: 'reject_reports' }                the 5-minute run: one report per subsystem
//   POST { feature: 'meeting_changes', text | doc_id, doc_key?, doc_name? }
//                                                     a meeting summary split into changes per group
//
// Deployed with verify_jwt off, because the reject run has no user token. A call needs a signed-in
// member or the Vault key cron sends (x-claude-key). Every call is written to ai_calls with its
// tokens and cost, and each person has a daily cap per feature.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import Anthropic from 'npm:@anthropic-ai/sdk'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const MODEL = 'claude-opus-5-5'
// $ per million tokens, for the cost column. Opus 5.5.
const PRICE = { input: 4, output: 20 }
const CAP: Record<string, number> = { part_review: 600, ask: 40, drawing_notes: 20, meeting_changes: 20, cots_match: 400, drawing: 400, drawing_edit: 300 }

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-claude-key',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class Say extends Error {}
// deno-lint-ignore no-explicit-any
type Any = any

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

async function underCap(who: Caller, feature: string) {
  if (!who.id || !CAP[feature]) return
  const since = new Date(Date.now() - 24 * 3600_000).toISOString()
  const { count } = await db.from('ai_calls').select('id', { count: 'exact', head: true }).eq('user_id', who.id).eq('feature', feature).gte('at', since)
  if ((count ?? 0) >= CAP[feature])
    throw new Say(
      feature === 'ask'
        ? "That's today's limit of questions. It resets tomorrow."
        : feature === 'meeting_changes'
          ? "That's today's limit of meeting imports. It resets tomorrow."
          : feature === 'drawing_edit'
            ? "That's today's limit of drawing changes. It resets tomorrow."
            : "That's today's limit of drawing checks. The rest can wait until tomorrow.",
    )
}

/** One request to Claude that must come back as JSON matching `schema`. */
async function claude<T>(who: Caller, feature: string, effort: 'low' | 'medium', system: string, content: Any, schema: Any): Promise<{ out: T; model: string }> {
  const client = new Anthropic()
  // Server-side fallback: if the model declines, the API re-runs the request on another model.
  const params: Record<string, unknown> = {
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort, format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content }],
  }
  let res: Any
  try {
    res = await client.beta.messages.create(params as never)
  } catch (e) {
    await db.from('ai_calls').insert({ user_id: who.id, feature, model: MODEL, ok: false })
    if (e instanceof Anthropic.RateLimitError) throw new Say('Claude is busy right now. Try again in a minute.')
    if (e instanceof Anthropic.APIError) {
      console.error('claude', feature, e.status, e.message)
      throw new Say("Claude didn't answer. Try again in a minute.")
    }
    throw e
  }
  const u = res.usage ?? {}
  const input = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
  const output = u.output_tokens ?? 0
  const text = res.content.find((b: { type: string }) => b.type === 'text') as { text: string } | undefined
  const ok = res.stop_reason !== 'refusal' && res.stop_reason !== 'max_tokens' && !!text
  await db.from('ai_calls').insert({ user_id: who.id, feature, model: res.model, input_tokens: input, output_tokens: output, cost_usd: (input * PRICE.input + output * PRICE.output) / 1e6, ok })
  if (!ok) throw new Say("Claude couldn't answer that one.")
  return { out: JSON.parse(text!.text) as T, model: res.model }
}

const first = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0] || 'Someone'

// ---------- Part review: is the drawing usable, and is the route right? ----------

const REVIEW_SYSTEM = `You check one part of an FRC robot before it goes to the team's student workshop. You get the part's drawing as an image and a few facts about it. Find only problems that would waste a student's time at a machine. Most parts are fine: then return no findings.

Check two things.
1. Can the part be made from this drawing? The views must show the part clearly. A part made on the Lathe or Mill needs the dimensions its features depend on: a diameter and a length for a turned step, a width and a depth for a slot, a size and a position for a hole. A dimension label must point at the feature it measures.
2. Is the route right? "machine" is where the part is made: CNC (flat plates cut on a router), Mill, Lathe, Gerong (the saw: cuts bar and tube to length), 3D print, or Bought (not made at all). Flag a part that is clearly a bought item (motor, bearing, bolt, belt, sensor, gear from a vendor) but routed to a machine, a part routed to a machine that can't make its shape (a round shaft on the CNC, a flat plate on the lathe), or a material that doesn't fit the machine (a sheet thickness on a turned part).

Rules.
- The title block (robot, subsystem, part number, material, version, drawn by) is printed by Steamhub, not drawn by the student. Never comment on it: not its layout, not overlapping or cut-off text, not whether it is readable.
- The part number is Steamhub's own. A number at the start of the part's name, as in "3022 - Front Plate", is an older number from CAD and may differ. Never flag that.
- CNC plate drawings are minimal on purpose: they show the outline, the plate width and bearing holes only, because the router cuts from a DXF. Never flag missing hole sizes or missing dimensions on a CNC part.
- 3D-printed parts are printed from the STEP file. Never flag missing dimensions on them.
- A name like "Part 7" is flagged elsewhere. Don't flag names.
- Don't judge the design: not strength, not weight, not whether it could be made more easily.
- Don't repeat the facts back, and don't praise.
- At most two findings. Each is one or two plain sentences a 16-year-old can act on, saying what is wrong and what to do, like "No length is shown for the shaft. Add the overall length." No part numbers in the text.
- kind is "drawing" for a drawing problem, "route" for a wrong machine or material, "bought" when it should be Bought.
- If you are not sure, return no finding.`

const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['kind', 'text'], properties: { kind: { type: 'string', enum: ['drawing', 'route', 'bought'] }, text: { type: 'string' } } },
    },
  },
}

/**
 * Rules learned from drawing training (DRAWING_TRAINING.md), approved by an admin. They come from
 * real corrections, so they win over the two general checks, but never over the fixed Rules. They
 * go in the request, right before the answer: at the end of the system prompt they were ignored.
 */
async function reviewNotes(): Promise<string | null> {
  const { data } = await db.from('drawing_lessons').select('text, kind').eq('status', 'live').order('approved_at').limit(30)
  if (!data?.length) return null
  const lines = (data as Any[]).map((l) => `- ${l.kind === 'engine_gap' ? "(Steamhub draws this, the student can't fix it) " : ''}${l.text}`)
  return `Notes from the team's mentor, learned from drawings they corrected. They take priority over "Check two things": before you answer, drop every finding a note says not to make, even if the checks would make it, and look for what a note says to flag. They never override the Rules.
${lines.join('\n')}`
}

async function partReview(who: Caller, b: Any) {
  await underCap(who, 'part_review')
  const image = String(b.image ?? '')
  const m = image.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
  if (!m) throw new Say('The drawing picture is missing.')
  if (m[2].length > 4_000_000) throw new Say('The drawing picture is too big to check.')
  const notes = await reviewNotes()
  const check = (facts: Any) => claude<{ findings: { kind: string; text: string }[] }>(who, 'part_review', 'low', REVIEW_SYSTEM, [
    { type: 'image', source: { type: 'base64', media_type: `image/${m[1]}`, data: m[2] } },
    { type: 'text', text: `Facts about this part:\n${JSON.stringify(facts)}${notes ? `\n\n${notes}` : ''}` },
  ], REVIEW_SCHEMA)

  // A drawing-training example: admin only, findings stored on the example.
  if (b.example_id) {
    if (!who.admin) throw new Say('Drawing training is for the admin.')
    const { data: e } = await db.from('drawing_examples').select('id, name, qty, machine, route, why, material, size, cls').eq('id', String(b.example_id)).maybeSingle()
    if (!e) throw new Say("That example isn't there anymore.")
    const { out, model } = await check({
      name: e.name,
      subsystem: null,
      machine: e.machine,
      route: e.route?.length > 1 ? `${e.route.join(' → ')}${e.why ? ` (${e.why})` : ''}` : null,
      material: e.material || null,
      size_mm: e.size,
      shape_class: e.cls,
      quantity: e.qty,
      onshape_says_bought: null,
      onshape_material: null,
    })
    const findings = (out.findings ?? []).slice(0, 2).filter((f) => f.text?.trim())
    await db.from('drawing_examples').update({ claude_findings: findings, claude_at: new Date().toISOString(), claude_engine: model }).eq('id', e.id)
    return { findings }
  }

  const { data: p } = await db.from('parts').select('id, sig, part_no, name, qty, machine, material, size, cls, notes, os_bought, os_material, subsystem_id').eq('id', String(b.part_id)).maybeSingle()
  if (!p) throw new Say("That part isn't there anymore.")
  const { data: sub } = await db.from('subsystems').select('number, name').eq('id', p.subsystem_id).maybeSingle()
  const route = /^Route: (.+?)(?: \(|$)/m.exec(p.notes ?? '')?.[1] ?? null
  const { out, model } = await check({
    name: p.name,
    subsystem: sub ? `${sub.number} ${sub.name}` : null,
    machine: p.machine,
    route,
    material: p.material || null,
    size_mm: p.size,
    shape_class: p.cls,
    quantity: p.qty,
    onshape_says_bought: p.os_bought ?? null,
    onshape_material: p.os_material ?? null,
  })
  const findings = (out.findings ?? []).slice(0, 2).filter((f) => f.text?.trim())
  await db.from('part_reviews').upsert({ part_id: p.id, sig: p.sig, findings, dismissed: [], model, reviewed_at: new Date().toISOString() }, { onConflict: 'part_id' })
  return { findings }
}

// ---------- COTS match: which catalog item is this bought part? (CATALOG.md, phase D) ----------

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

async function cotsMatch(who: Caller, b: Any) {
  await underCap(who, 'cots_match')
  const { data: p } = await db.from('parts').select('id, name, qty, size, machine, cots_key, subsystem_id').eq('id', String(b.part_id)).maybeSingle()
  if (!p) throw new Say("That part isn't there anymore.")
  if (p.machine !== 'Bought') throw new Say('Only bought parts are matched to the catalog.')
  const image = String(b.image ?? '')
  const m = image.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
  if (m && m[2].length > 3_000_000) throw new Say('The picture is too big.')
  const generic = /^\s*part\s*\d+\s*$/i.test(p.name)

  const ask = async (cands: Any[]) => {
    const list = cands.map((c, i) => `${i + 1}. ${c.vendor} ${c.sku ?? ''} | ${c.title}${c.variant ? ` / ${c.variant}` : ''}`).join('\n')
    const content: Any[] = []
    if (m) content.push({ type: 'image', source: { type: 'base64', media_type: `image/${m[1]}`, data: m[2] } })
    content.push({ type: 'text', text: `CAD name: ${p.name}\nBounding box: ${(p.size ?? []).map((v: number) => Math.round(v * 10) / 10).join(' x ')} mm\nQuantity in the robot: ${p.qty}\n\nCandidates:\n${list || '(none found from the name)'}` })
    return (await claude<{ pick: number; sure: string; why: string; search: string }>(who, 'cots_match', 'low', MATCH_SYSTEM, content, MATCH_SCHEMA)).out
  }

  const fromName = generic ? [] : (((await db.rpc('cots_rank', { p_name: p.name, lim: 8 })).data ?? []) as Any[])
  let cands = fromName
  let out = await ask(cands)
  // Nothing fit: one more look with Claude's own search words.
  if (!cands[out.pick - 1] && out.search?.trim()) {
    const seen = new Set(cands.map((c) => c.key))
    const more = (((await db.rpc('cots_rank', { p_name: out.search, lim: 10 })).data ?? []) as Any[]).filter((c) => !seen.has(c.key)).slice(0, 8)
    if (more.length) {
      cands = more
      out = await ask(cands)
    }
  }
  const pick = cands[out.pick - 1] ?? null
  const guess = {
    key: pick?.key ?? null,
    by: 'claude',
    sure: pick ? SURE[out.sure] ?? 0.4 : 0,
    why: (out.why ?? '').slice(0, 300),
    for: p.name,
    alts: cands.filter((c) => c.key !== pick?.key).slice(0, 3).map((c) => c.key),
  }
  // A person may have confirmed it meanwhile: never overwrite that.
  await db.from('parts').update({ cots_guess: guess }).eq('id', p.id).is('cots_key', null)
  return { guess }
}

// ---------- Claude drawings: which of the engine's dimensions to keep, and where (CATALOG.md, phase G) ----------

const DRAW_SYSTEM = `You lay out the dimensions on one workshop drawing for FRC team 1577 Steampunk. High-school students make the part on a manual Lathe or Mill from this drawing alone. Steamhub's engine has already measured the part from its STEP file and drawn every dimension it could, each numbered like "[7] 25.4" in the image. Some views it added only as options. You choose which numbered dimensions stay, which side each goes on, and which views are drawn. You never invent, change or move a number: the engine redraws with your choice.

How to choose.
- The student needs every size the part's features depend on, once. A turned step: its diameter and its length. A hole: its size (the leader) and its position. A slot or pocket: width, length and position. The overall length, width and height.
- Each length appears once on the whole sheet. Drop the copies: the same length in two views, the same span measured twice, and widths that differ only by a fillet or chamfer (keep the outer, overall one).
- Hole positions are measured from one edge in each direction, the same edge for all of them (a baseline). Keep ordinates when there are many holes; keep plain dimensions when there are a few.
- Holes that are the same size share one leader (it says "x3"). Keep one leader per size.
- A diameter on a round part goes on the side view or the end view, not both.
- Fewer is better, as long as nothing the student needs is missing. A drawing with 4 to 10 dimensions is normal. A 3D-printed or CNC part never reaches you.
- Views: keep the main view. Keep another view only if a dimension you keep is on it, or it shows a shape the others hide (the hex or round end of a shaft, a slot seen from above). Drop optional views with nothing kept.
- Sides: dimensions must not sit on top of each other or on the part. "horizontal" dimensions go "top" or "bottom", "vertical" ones "left" or "right". Spread them: at most 3 on one side of a view; a short one near the feature it measures. Give a side only when you move a dimension; otherwise leave it out.
- note: a short line in capitals for the drawing's SPECIAL line, only when something can't be shown by the kept dimensions (like "BOTH ENDS THE SAME"). Usually an empty string.
- why: one plain sentence on what you changed from a plain layout, like "Dropped the inner width around the fillet and moved the hole positions below."`

const DRAW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['views', 'keep', 'sides', 'note', 'why'],
  properties: {
    views: { type: 'array', items: { type: 'string' } },
    keep: { type: 'array', items: { type: 'integer' } },
    sides: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['n', 'side'], properties: { n: { type: 'integer' }, side: { type: 'string', enum: ['top', 'bottom', 'left', 'right'] } } },
    },
    note: { type: 'string' },
    why: { type: 'string' },
  },
}

/**
 * What the mentor taught about drawings: approved lessons, and their notes on earlier Claude layouts
 * (the Claude drawings tab of drawing training), newest first, so a correction counts the next time.
 */
async function drawingLessons(): Promise<string> {
  const [{ data }, { data: notes }] = await Promise.all([
    db.from('drawing_lessons').select('text, kind').eq('status', 'live').in('kind', ['drawing', 'engine_gap']).order('approved_at').limit(30),
    db.from('drawing_examples').select('machine, ai_verdict, ai_note').not('ai_note', 'is', null).order('ai_verdict_at', { ascending: false, nullsFirst: false }).limit(25),
  ])
  const VERDICT: Record<string, string> = { claude: 'yours was better', engine: "the engine's was better", same: 'about the same' }
  let out = ''
  if (data?.length) out += `\n\nNotes from the team's mentor about their drawings. Follow them:\n${(data as Any[]).map((l) => `- ${l.text}`).join('\n')}`
  if (notes?.length)
    out += `\n\nThe mentor's comments on your earlier layouts of other parts (apply what fits this part):\n${(notes as Any[])
      .map((n) => `- ${n.machine} part, ${VERDICT[n.ai_verdict] ?? 'not judged'}: ${String(n.ai_note).slice(0, 300)}`)
      .join('\n')}`
  return out
}

async function drawing(who: Caller, b: Any) {
  await underCap(who, 'drawing')
  const image = String(b.image ?? '')
  const m = image.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
  if (!m) throw new Say('The drawing picture is missing.')
  if (m[2].length > 5_000_000) throw new Say('The drawing picture is too big.')
  const cands = (Array.isArray(b.candidates) ? b.candidates : []).slice(0, 400) as { n: number; id: string; view: string; kind: string; text: string; what?: string | null; engine?: boolean }[]
  if (!cands.length) throw new Say('The engine found nothing to dimension.')
  const views = [...new Set(cands.map((c) => String(c.view)))]
  const allViews = (Array.isArray(b.views) ? b.views : views).map(String)

  let facts: Any
  let save: (choice: Any) => Promise<unknown>
  if (b.example_id) {
    if (!who.admin) throw new Say('Drawing training is for the admin.')
    const { data: e } = await db.from('drawing_examples').select('id, name, qty, machine, material, size, cls').eq('id', String(b.example_id)).maybeSingle()
    if (!e) throw new Say("That example isn't there anymore.")
    facts = { name: e.name, machine: e.machine, material: e.material, size_mm: e.size, shape_class: e.cls, quantity: e.qty }
    save = (choice) => db.from('drawing_examples').update({ ai_drawing: choice, ai_verdict: null, ai_verdict_at: null }).eq('id', e.id)
  } else {
    const { data: p } = await db.from('parts').select('id, name, qty, machine, material, size, cls').eq('id', String(b.part_id)).maybeSingle()
    if (!p) throw new Say("That part isn't there anymore.")
    if (p.machine === 'CNC' || p.machine === '3D print' || p.machine === 'Bought') throw new Say('Only Lathe and Mill parts get a Claude drawing.')
    facts = { name: p.name, machine: p.machine, material: p.material, size_mm: p.size, shape_class: p.cls, quantity: p.qty }
    save = (choice) => db.from('parts').update({ ai_drawing: { ...choice, machine: p.machine } }).eq('id', p.id)
  }

  const list = cands
    .map((c) => `[${c.n}] ${c.view} view, ${c.kind}${c.what ? ` (${c.what})` : ''}: ${String(c.text).replace(/^\[\d+\]\s*/, '')}${c.engine ? ' (in the plain layout)' : ''}`)
    .join('\n')
  const { out, model } = await claude<{ views: string[]; keep: number[]; sides: { n: number; side: string }[]; note: string; why: string }>(
    who,
    'drawing',
    'medium',
    DRAW_SYSTEM,
    [
      { type: 'image', source: { type: 'base64', media_type: `image/${m[1]}`, data: m[2] } },
      { type: 'text', text: `The part:\n${JSON.stringify(facts)}\n\nViews on the sheet: ${allViews.join(', ')}\n\nThe numbered dimensions:\n${list}${await drawingLessons()}` },
    ],
    DRAW_SCHEMA,
  )
  const byN = new Map(cands.map((c) => [c.n, c]))
  const keep = [...new Set((out.keep ?? []).map((n) => byN.get(n)?.id).filter(Boolean))] as string[]
  if (!keep.length) throw new Say("Claude didn't keep any dimension. The engine's drawing stays.")
  const sides: Record<string, string> = {}
  for (const s of out.sides ?? []) {
    const c = byN.get(s.n)
    if (c && keep.includes(c.id)) sides[c.id] = s.side
  }
  const kViews = (out.views ?? []).filter((v) => allViews.includes(v))
  // A view with a kept dimension always stays.
  for (const c of cands) if (keep.includes(c.id) && !kViews.includes(c.view)) kViews.push(c.view)
  const choice = {
    geometry: String(b.geometry ?? ''),
    engine: String(b.engine ?? ''),
    views: kViews,
    keep,
    sides,
    note: (out.note ?? '').trim().toUpperCase().slice(0, 60),
    why: (out.why ?? '').trim().slice(0, 300),
    model,
    at: new Date().toISOString(),
  }
  await save(choice)
  return { choice }
}

// ---------- Change the drawing: a request in plain words, done live on the part page ----------

const EDIT_SYSTEM = `You change one workshop drawing for FRC team 1577 Steampunk, the way a student or mentor asks. High-school students make the part from this drawing. Steamhub's engine measured the part from its STEP file; you only choose what it shows.

You get two pictures. The first is the drawing as it is now. The second shows every dimension the engine measured, each numbered like "[7] 25.4", on every view it can draw. The list says which numbers are on the drawing now ("on") and on which side, which views are drawn now, and the note.

You return the whole new layout: the views to draw, every number to keep, sides for the ones whose side is set, and the note.

What you can do:
- Add a numbered dimension (it's measured but not on the drawing), remove one, or move one to another side: horizontal ones go "top" or "bottom", vertical ones "left" or "right".
- Add or drop a view. A view with a kept dimension is always drawn.
- Set the note: one short line in English capitals for the drawing's SPECIAL line, like "BREAK ALL SHARP EDGES". Empty for none.

What you can't do: write a new number, change a value, add a dimension the engine didn't measure, move a view, change the scale, the title block, the material, the quantity or the tolerance. When the request needs one of those, do the part you can and say in the reply what you couldn't. Say where it goes instead: threads, taps and anything the drawing can't show go in the part's notes on the part page; material and quantity are changed on the part page too.

Rules.
- Do what was asked and nothing more. Everything the request doesn't mention stays exactly as it is now: the same numbers on, the same sides, the same views, the same note.
- Find the dimension the request means by its value ("the 25.4", "the 38"), by what it measures ("the overall length", "the bore"), by its view, and from the pictures. If two numbers fit, use the one on the drawing now.
- If you can't tell what is meant, change nothing and ask one short question in the reply.
- The request may be in Hebrew. Reply in the request's language.
- reply: one or two short sentences saying what you changed, like "Moved the 25.4 below the side view and dropped the top view." No praise.
- done: "all" when everything asked is done, "some" when part of it, "none" when nothing changed.`

const EDIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['views', 'keep', 'sides', 'note', 'reply', 'done'],
  properties: {
    views: { type: 'array', items: { type: 'string' } },
    keep: { type: 'array', items: { type: 'integer' } },
    sides: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['n', 'side'], properties: { n: { type: 'integer' }, side: { type: 'string', enum: ['top', 'bottom', 'left', 'right'] } } },
    },
    note: { type: 'string' },
    reply: { type: 'string' },
    done: { type: 'string', enum: ['all', 'some', 'none'] },
  },
}

async function drawingEdit(who: Caller, b: Any) {
  if (who.cron || !who.id) throw new Say('Drawing changes are for people.')
  await underCap(who, 'drawing_edit')
  const request = String(b.request ?? '').trim()
  if (request.length < 2) throw new Say('Write what to change first.')
  if (request.length > 600) throw new Say('Make it shorter, under 600 letters.')
  const pic = (x: unknown) => String(x ?? '').match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
  const sheet = pic(b.image)
  const now = pic(b.current)
  if (!sheet || !now) throw new Say('The drawing picture is missing.')
  if (sheet[2].length + now[2].length > 8_000_000) throw new Say('The drawing picture is too big.')
  const cands = (Array.isArray(b.candidates) ? b.candidates : []).slice(0, 400) as { n: number; id: string; view: string; kind: string; text: string; what?: string | null; on?: boolean; side?: string | null }[]
  if (!cands.length) throw new Say('The engine found nothing to dimension.')
  const allViews = (Array.isArray(b.views) ? b.views : [...new Set(cands.map((c) => c.view))]).map(String)
  const nowViews = (Array.isArray(b.now_views) ? b.now_views : allViews).map(String)

  const { data: p } = await db.from('parts').select('id, name, qty, machine, material, size, cls, ai_drawing').eq('id', String(b.part_id)).maybeSingle()
  if (!p) throw new Say("That part isn't there anymore.")
  if (p.machine === '3D print' || p.machine === 'Bought') throw new Say('This part has no drawing to change.')
  const prev = (p.ai_drawing ?? null) as Any
  const history = (Array.isArray(prev?.edits) && prev.geometry === String(b.geometry ?? '') ? prev.edits : []) as Any[]

  const list = cands
    .map((c) => `[${c.n}] ${c.view} view, ${c.kind}${c.what ? ` (${c.what})` : ''}: ${String(c.text).replace(/^\[\d+\]\s*/, '')}${c.on ? ` (on now${c.side ? `, ${c.side}` : ''})` : ''}`)
    .join('\n')
  const earlier = history.slice(-6).map((h) => `- "${String(h.text).slice(0, 200)}" -> ${String(h.reply).slice(0, 200)}`).join('\n')
  const { out, model } = await claude<{ views: string[]; keep: number[]; sides: { n: number; side: string }[]; note: string; reply: string; done: string }>(
    who,
    'drawing_edit',
    'low',
    EDIT_SYSTEM,
    [
      { type: 'image', source: { type: 'base64', media_type: `image/${now[1]}`, data: now[2] } },
      { type: 'image', source: { type: 'base64', media_type: `image/${sheet[1]}`, data: sheet[2] } },
      {
        type: 'text',
        text: `The part: ${JSON.stringify({ name: p.name, machine: p.machine, material: p.material, size_mm: p.size, quantity: p.qty })}\n\nAll views: ${allViews.join(', ')}\nDrawn now: ${nowViews.join(', ')}\nNote now: ${String(b.note ?? '') || '(none)'}\n\nThe numbered dimensions:\n${list}${earlier ? `\n\nEarlier changes to this drawing, oldest first:\n${earlier}` : ''}\n\nThe request from ${first(who.name)}: ${request}`,
      },
    ],
    EDIT_SCHEMA,
  )
  const reply = String(out.reply ?? '').trim().slice(0, 400)
  const done = ['all', 'some', 'none'].includes(out.done) ? out.done : 'some'
  const edit = { text: request, reply, done, by: first(who.name), at: new Date().toISOString() }
  const byN = new Map(cands.map((c) => [c.n, c]))
  const keep = [...new Set((out.keep ?? []).map((n) => byN.get(n)?.id).filter(Boolean))] as string[]
  if (done === 'none' || !keep.length) {
    await db.from('drawing_edits').insert({ part_id: p.id, request, reply, done: 'none', by_id: who.id, by_name: who.name, model })
    return { choice: null, reply: reply || "Claude didn't change anything.", done: 'none' }
  }
  const sides: Record<string, string> = {}
  for (const x of out.sides ?? []) {
    const c = byN.get(x.n)
    if (c && keep.includes(c.id)) sides[c.id] = x.side
  }
  const kViews = (out.views ?? []).filter((v) => allViews.includes(v))
  for (const c of cands) if (keep.includes(c.id) && !kViews.includes(c.view)) kViews.push(c.view)
  const choice = {
    geometry: String(b.geometry ?? ''),
    engine: String(b.engine ?? ''),
    machine: p.machine,
    views: kViews,
    keep,
    sides,
    note: (out.note ?? '').trim().toUpperCase().slice(0, 60),
    why: reply,
    model,
    at: edit.at,
    edits: [...history, edit].slice(-20),
  }
  await db.from('parts').update({ ai_drawing: choice }).eq('id', p.id)
  await db.from('drawing_edits').insert({ part_id: p.id, request, reply, done, by_id: who.id, by_name: who.name, model, choice })
  return { choice, reply, done }
}

// ---------- Drawing notes: training feedback turned into rules for the part review ----------

const NOTES_SYSTEM = `You help improve an automatic drawing check for FRC team 1577 Steampunk. Steamhub turns each uploaded STEP part into a workshop drawing with its own engine, and guesses whether the part is made or bought, its machine route (CNC, Lathe, Mill, Gerong saw, 3D print, Bend) and its material. Then Claude checks each drawing with a fixed prompt (below, under "The check's prompt").

The team's mentor reviewed training drawings: they marked fix chips, put notes on the drawing, corrected the engine's guesses, and marked each of the check's findings right or wrong. You get those reviews as JSON, and the rules already in use.

Write new short rules for the check, so it stops repeating mistakes they already corrected:
- A finding marked wrong again and again means the check should stop saying it. Write a "don't flag" rule.
- A problem they marked that the check missed means it should look for it. Write a "flag" rule, only for things a student can fix in CAD (a wrong material, a part that should be bought) or that a workshop student must be warned about.
- A problem the drawing engine causes (a missing flat pattern, a view chosen badly, overlapping dimension text) is not the student's to fix. Write it as kind "engine_gap": a rule that tells the check not to blame the student for it.
- Route or made/bought corrections that follow a pattern become "route" or "bought" rules.

Rules:
- Only rules backed by at least two reviews, unless one review is unmistakable. Say how many reviews back each one in "sources".
- Never repeat or contradict a rule already in use; never contradict the check's prompt (CNC drawings are minimal on purpose; 3D prints need no dimensions; never comment on the title block).
- Each rule is one or two plain sentences, at most 40 words, general (no part names or numbers).
- At most 8 rules. Return none if nothing new is worth a rule.`

const NOTES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rules'],
  properties: {
    rules: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'kind', 'sources'],
        properties: { text: { type: 'string' }, kind: { type: 'string', enum: ['drawing', 'route', 'bought', 'engine_gap'] }, sources: { type: 'integer' } },
      },
    },
  },
}

async function drawingNotes(who: Caller) {
  if (!who.admin || who.cron) throw new Say('Drawing training is for the admin.')
  await underCap(who, 'drawing_notes')
  const { data: lessons } = await db.from('drawing_lessons').select('text, kind, status, created_at').neq('status', 'dropped').order('created_at', { ascending: false })
  const since = (lessons as Any[] | null)?.[0]?.created_at ?? '1970-01-01'
  const { data: reviews } = await db
    .from('drawing_reviews')
    .select('verdict, fixes, marks, made, route, material, cls, claude_marks, note, engine_version, at, drawing_examples(name, machine, route, why, material, cls, size, custom)')
    .gt('at', since)
    .order('at', { ascending: false })
    .limit(300)
  const useful = ((reviews ?? []) as Any[]).filter((r) => r.verdict !== 'skipped' && (r.verdict !== 'right' || r.claude_marks?.length))
  if (!useful.length) return { added: 0 }
  const rows = useful.map((r) => ({
    verdict: r.verdict,
    engine_picked: r.drawing_examples ? { name: r.drawing_examples.name, made: r.drawing_examples.custom ? 'made' : 'bought', machine: r.drawing_examples.machine, route: r.drawing_examples.route, why: r.drawing_examples.why, material: r.drawing_examples.material, shape: r.drawing_examples.cls, size_mm: r.drawing_examples.size } : null,
    corrected: { made: r.made, route: r.route, material: r.material, shape: r.cls },
    fixes: r.fixes,
    marks: (r.marks ?? []).map((m: Any) => [m.note, m.fix].filter(Boolean).join(' · ')).filter(Boolean),
    note: r.note || undefined,
    claude_findings_marked: r.claude_marks,
  }))
  const inUse = ((lessons ?? []) as Any[]).map((l) => `- [${l.status}] ${l.text}`).join('\n') || '(none)'
  const { out } = await claude<{ rules: { text: string; kind: string; sources: number }[] }>(who, 'drawing_notes', 'medium', NOTES_SYSTEM, [
    { type: 'text', text: `The check's prompt:\n${REVIEW_SYSTEM}\n\nRules already in use or waiting for approval:\n${inUse}\n\nReviews since the last notes:\n${JSON.stringify(rows)}` },
  ], NOTES_SCHEMA)
  const add = (out.rules ?? []).filter((r) => r.text?.trim()).slice(0, 8)
  if (add.length) await db.from('drawing_lessons').insert(add.map((r) => ({ text: r.text.trim(), kind: r.kind, sources: Math.max(0, r.sources | 0), status: 'proposed' })))
  return { added: add.length }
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
  await underCap(who, 'ask')
  const q = String(b.question ?? '').trim()
  if (q.length < 3) throw new Say('Write a question first.')
  if (q.length > 400) throw new Say('Make the question shorter, under 400 letters.')
  const snap = await snapshot()
  const { out } = await claude<{ answer: string; numbers: { label: string; value: string }[] }>(who, 'ask', 'medium', ASK_SYSTEM, `Snapshot:\n${JSON.stringify(snap)}\n\nQuestion from ${first(who.name)}: ${q}`, ASK_SCHEMA)
  return { answer: out.answer, numbers: (out.numbers ?? []).slice(0, 8) }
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
  if (!due.length) return { ok: true, reports: 0 }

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

  let made = 0
  const bySub = new Map<string, Any[]>()
  for (const p of due) bySub.set(p.subsystem_id, [...(bySub.get(p.subsystem_id) ?? []), p])
  for (const [subId, parts] of bySub) {
    const { data: sub } = await db.from('subsystems').select('id, number, name, lead_id').eq('id', subId).maybeSingle()
    if (!sub) continue
    const ids = parts.map((p) => p.id)
    const { data: reqs } = await db.from('part_requests').select('part_id, kind, note, by_name, status, answer, answered_by_name, created_at').in('part_id', ids).order('created_at')
    const label = `${sub.number} ${sub.name}`
    const linkTo = `/manufacturing/s/${sub.id}`
    const to = [...new Set([sub.lead_id, ...parts.map((p) => p.released_by)].filter((x): x is string => !!x))]
    const base = parts.map((p) => ({ part_id: p.id, part_no: p.part_no, name: p.name, note: p.rejected_note, by: nameOf(p.rejected_by), at: p.rejected_at }))
    let items: Any[] = base.map((x) => ({ ...x, why: '', fix: '', stock: '' }))
    let headline = `${parts.length} ${label} ${parts.length === 1 ? 'part was' : 'parts were'} sent back to design.`
    let model: string | null = null
    try {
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
      const res = await claude<{ headline: string; parts: { part_no: number; why: string; fix: string; stock: string }[] }>(who, 'reject_report', 'medium', REJECT_SYSTEM, JSON.stringify(input), REJECT_SCHEMA)
      model = res.model
      headline = res.out.headline || headline
      items = base.map((x) => ({ ...x, ...(res.out.parts.find((r) => r.part_no === x.part_no) ?? { why: '', fix: '', stock: '' }) }))
    } catch (e) {
      // Claude didn't answer: the people still hear about it, with the lead's own words.
      console.error('reject report without Claude', (e as Error).message)
    }
    const { error } = await db.from('reject_reports').insert({ subsystem_id: sub.id, headline, items, model })
    if (error) {
      console.error('reject report not saved', error.message)
      continue
    }
    await db.from('parts').update({ reject_reported_at: new Date().toISOString() }).in('id', ids)
    if (to.length) await db.from('notifications').insert(to.map((user_id) => ({ user_id, kind: 'part_rejected', text: headline, link: linkTo })))
    made += 1
  }
  return { ok: true, reports: made }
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
  if (who.cron) throw new Say('Meeting imports are for people.')
  await underCap(who, 'meeting_changes')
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

  const { out } = await claude<{ title: string; held_on: string; groups: { key: string; changes: string[] }[]; unsure: string[] }>(
    who,
    'meeting_changes',
    'medium',
    MEETING_SYSTEM,
    `Groups:\n${JSON.stringify(forClaude)}\n\nAlready brought in from this doc:\n${JSON.stringify(already)}\n\nToday is ${new Date().toISOString().slice(0, 10)}.${b.doc_name ? ` The doc is called "${String(b.doc_name).slice(0, 120)}".` : ''}\n\nThe doc:\n${text}`,
    MEETING_SCHEMA,
  )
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
  return { title: String(out.title ?? '').trim().slice(0, 120), held_on: heldOn, groups: byGroup, unsure, chars: text.length }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const who = await caller(req)
  if (!who) return json({ error: 'Sign in first.' }, 401)
  let body: Any = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Nothing to do.' }, 400)
  }
  try {
    if (body.feature === 'part_review') return json(await partReview(who, body))
    if (body.feature === 'ask') return json(await ask(who, body))
    if (body.feature === 'cots_match') return json(await cotsMatch(who, body))
    if (body.feature === 'drawing') return json(await drawing(who, body))
    if (body.feature === 'drawing_edit') return json(await drawingEdit(who, body))
    if (body.feature === 'drawing_notes') return json(await drawingNotes(who))
    if (body.feature === 'reject_reports') return json(await rejectReports(who))
    if (body.feature === 'meeting_changes') return json(await meetingChanges(who, body))
    return json({ error: "Steamhub doesn't know that Claude feature." })
  } catch (e) {
    if (e instanceof Say) return json({ error: e.message })
    console.error('claude failed', body?.feature, (e as Error).message)
    return json({ error: 'Something went wrong on the way to Claude. Try again.' }, 500)
  }
})
