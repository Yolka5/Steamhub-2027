// Drawings through the connector (DRAWING_TRAINING.md, "Claude draws through the connector").
//
// The person's own Claude lays out a part's drawing freehand: views, where they sit, scale, every
// dimension and note. Steamhub measures every number from the part's geometry (free.js), draws the
// sheet, and sends Claude the picture so it can see what it made and fix it. Nothing here calls the
// Claude API: the thinking happens on the person's seat.
//
// The engine is imported straight from src/lib/step, the same files the website draws with. The
// function is deployed as a one-line entry that imports this folder from GitHub at a commit (see
// CLAUDE_IN_STEAMHUB.md, "Deploying the connector"), so those relative paths resolve there too.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4'
import { initWasm, Resvg } from 'npm:@resvg/resvg-wasm@2.6.2'
import { classifyPart, computeViews, makeDrawing } from '../../../src/lib/step/engine.js'
import { drawingFacts, engineLayout, FreeLayoutError, makeFreeDrawing } from '../../../src/lib/step/free.js'

import { itemOf, jobOf, mark, step } from './drawjobs.ts'

// deno-lint-ignore no-explicit-any
type Any = any
export class DrawSay extends Error {}

const SITE = 'https://steamhub1577.com'
const NO_DRAWING = new Set(['Bought', '3D print'])

// ---------- SVG to PNG, so Claude sees the sheet ----------

/** One file out of an npm package, read from the registry's tarball (a gzipped tar). */
async function fromNpm(pkg: string, version: string, file: string) {
  const name = pkg.split('/').pop()
  const r = await fetch(`https://registry.npmjs.org/${pkg}/-/${name}-${version}.tgz`)
  if (!r.ok || !r.body) throw new Error(`npm ${pkg}: ${r.status}`)
  const tar = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const dec = new TextDecoder()
  for (let at = 0; at + 512 <= tar.length; ) {
    const path = dec.decode(tar.subarray(at, at + 100)).replace(/\0.*$/s, '')
    if (!path) break
    const size = parseInt(dec.decode(tar.subarray(at + 124, at + 136)).replace(/\0.*$/s, '').trim() || '0', 8)
    if (path === `package/${file}`) return tar.slice(at + 512, at + 512 + size)
    at += 512 + Math.ceil(size / 512) * 512
  }
  throw new Error(`npm ${pkg}: no ${file}`)
}
let ready: Promise<Uint8Array> | null = null
function renderer() {
  if (!ready) {
    ready = (async () => {
      const [wasm, font] = await Promise.all([fromNpm('@resvg/resvg-wasm', '2.6.2', 'index_bg.wasm'), fromNpm('dejavu-fonts-ttf', '2.37.3', 'ttf/DejaVuSans.ttf')])
      await initWasm(wasm)
      return font
    })()
    ready.catch(() => (ready = null))
  }
  return ready
}
async function png(svg: string, width = 1600): Promise<string | null> {
  try {
    const font = await renderer()
    // The engine writes Helvetica; DejaVu has the same shapes for what matters here, and the Ø.
    const r = new Resvg(svg.replace(/font-family="[^"]*"/g, 'font-family="DejaVu Sans"'), {
      fitTo: { mode: 'width', value: width },
      background: 'white',
      font: { fontBuffers: [font], defaultFontFamily: 'DejaVu Sans', sansSerifFamily: 'DejaVu Sans', loadSystemFonts: false },
    })
    const bytes = r.render().asPng()
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  } catch (e) {
    console.error('png', e)
    return null
  }
}

// ---------- The part and its geometry ----------

const geo = new Map<string, Promise<Any>>()
async function geometry(db: SupabaseClient, path: string) {
  let p = geo.get(path)
  if (!p) {
    p = (async () => {
      const { data, error } = await db.storage.from('parts').download(path)
      if (error || !data) throw new DrawSay("The part's geometry file can't be read. Drop the STEP again on the subsystem page.")
      const text = await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text()
      return JSON.parse(text)
    })()
    p.catch(() => geo.delete(path))
    if (geo.size > 40) geo.clear()
    geo.set(path, p)
  }
  return p
}

/** The name the drawing shows: "3035 - Wheels Shaft" numbered 3035 is just "Wheels Shaft". */
function shownName(p: Any) {
  const m = /^\s*(\d{3,5})\s*[-–_. ]\s*(\S.*)$/.exec(p.name ?? '')
  return m && Number(m[1]) % 1000 === Number(p.part_no) % 1000 ? m[2].trim() : p.name
}

async function prepare(db: SupabaseClient, p: Any) {
  if (NO_DRAWING.has(p.machine)) throw new DrawSay(p.machine === 'Bought' ? 'A bought part has no drawing.' : '3D prints are printed from the STEP file and have no drawing.')
  if (!p.geometry_path) throw new DrawSay('This part has no geometry yet: drop its STEP file on the subsystem page first.')
  const G = await geometry(db, p.geometry_path)
  // Same as the website (drawing.ts): every CNC part gets the plate drawing.
  const info = p.machine === 'CNC' ? { cls: 'plate' } : classifyPart(G, p.name)
  const tb = {
    team: 'STEAMPUNK 1577',
    subsystem: p.sub ? `${p.sub.number} ${p.sub.name}`.toUpperCase() : '',
    name: shownName(p),
    partNo: String(p.part_no),
    version: p.sub?.robot?.name ?? '',
    material: p.material,
    tolerance: '',
    drawnBy: p.drawn_by ?? '',
    maker: p.maker_name ?? '',
    qty: p.qty,
    revision: p.revision ?? undefined,
  }
  return { G, info, tb }
}

/** Made only on the CNC: Steamhub's plate drawing (drawing.ts engineDraws). Claude draws every other part. */
const engineDraws = (p: Any) => p.machine === 'CNC' && !/^Route: .*→/m.test(p.notes ?? '')

/** What the workshop sees now (drawing.ts aiFor): Claude's layout, the plate drawing, or nothing yet. */
function current(p: Any) {
  const a = p.ai_drawing
  if (a?.free && a.geometry === p.geometry_path && (!a.machine || a.machine === p.machine)) return { kind: 'claude' as const, a }
  return { kind: engineDraws(p) ? ('plate' as const) : ('none' as const), a: null }
}

/** The drawing, or the measured starting layout for a part that has none yet. */
function draw(G: Any, info: Any, tb: Any, p: Any): { d: Any; cur: { kind: 'claude' | 'plate' | 'none'; a: Any } } {
  const cur = current(p)
  if (cur.kind === 'claude') {
    try {
      return { d: makeFreeDrawing(G, info, { ...tb, special: cur.a.free.special }, cur.a.free), cur }
    } catch {
      return { d: makeDrawing(G, info, tb, computeViews(G, info)), cur: { kind: engineDraws(p) ? 'plate' : 'none', a: null } }
    }
  }
  return { d: makeDrawing(G, info, tb, computeViews(G, info)), cur }
}

async function lessons(db: SupabaseClient) {
  const { data } = await db.from('drawing_lessons').select('text').eq('status', 'live').in('kind', ['drawing', 'engine_gap']).order('approved_at').limit(30)
  return (data ?? []).map((l: Any) => l.text as string)
}

const image = (b64: string | null) => (b64 ? [{ type: 'image', data: b64, mimeType: 'image/png' }] : [{ type: 'text', text: "(The picture couldn't be made this time; the layout below is still right.)" }])

// ---------- Tools ----------

interface Me { id: string; name: string; db: SupabaseClient }

export async function getDrawing(me: Me, p: Any, a: Any) {
  const { G, info, tb } = await prepare(me.db, p)
  const { d, cur } = draw(G, info, tb, p)
  const layout = cur.kind === 'claude' ? cur.a.free : engineLayout(G, info, computeViews(G, info))
  const out: Any = {
    part: { number: p.part_no, name: tb.name, machine: p.machine, material: p.material, qty: p.qty, size_mm: p.size, shape_class: info.cls, link: `${SITE}/manufacturing/p/${p.id}` },
    drawn_now_with:
      cur.kind === 'claude'
        ? `Claude's layout${cur.a.by ? `, by ${cur.a.by}` : ''}${cur.a.why ? `: «${String(cur.a.why).slice(0, 200)}»` : ''}`
        : cur.kind === 'plate'
          ? "Steamhub's plate drawing, for a part made only on the CNC. The layout below is the same drawing written as a layout."
          : 'Nothing: the workshop has no drawing of this part until you save one. The picture and the layout below are only a rough start.',
    layout,
  }
  if (a.facts !== false) out.geometry = drawingFacts(G, info)
  const ls = await lessons(me.db)
  if (ls.length) out.mentor_notes = ls.map((t) => `«${t}»`)
  out.next = "Read the knowledge article drawing-rules once per conversation. Change the layout and send it whole to draw_part (preview first if you're unsure). Every number is measured by Steamhub from the geometry."
  return { __content: [{ type: 'text', text: cur.kind === 'none' ? `Part ${p.part_no} ${tb.name} has no drawing yet. A rough start:` : `Part ${p.part_no} ${tb.name}, as the workshop sees it now:` }, ...image(await png(d.svg)), { type: 'text', text: JSON.stringify(out) }] }
}

export async function drawPart(me: Me, p: Any, a: Any) {
  const job = a.job ? await jobOf(me, a.job) : null
  if (job) {
    await itemOf(me, job, p.id)
    await step(me, job, `Drawing ${p.part_no}`)
  }
  const { G, info, tb } = await prepare(me.db, p)
  let spec = a.layout
  if (typeof spec === 'string') {
    try {
      spec = JSON.parse(spec)
    } catch {
      throw new DrawSay('layout is not valid JSON.')
    }
  }
  if (!spec || typeof spec !== 'object') throw new DrawSay('Send the whole layout (views, dims, scale, special).')
  let d: Any
  try {
    d = makeFreeDrawing(G, info, { ...tb, special: spec.special }, spec)
  } catch (e) {
    if (e instanceof FreeLayoutError) throw new DrawSay(`Nothing saved. ${e.message}`)
    throw e
  }
  const why = String(a.why ?? '').trim().slice(0, 300)
  const res: Any = { measured: d.values, warnings: d.warnings, missing: d.missing, scale: d.spec.scale, placed: d.boxes }
  if (a.preview) {
    res.saved = false
    res.next = d.warnings.length || d.missing.length ? 'Fix the warnings and add the missing sizes, then send it again.' : 'Looks clean. Send it again without preview to save it.'
  } else {
    const before = p.ai_drawing ?? { none: true }
    const now = new Date().toISOString()
    const choice = {
      geometry: p.geometry_path,
      engine: 'free-' + (d.spec.version ?? 1),
      machine: p.machine,
      views: d.spec.views.map((v: Any) => v.view),
      keep: [],
      sides: {},
      note: d.spec.special,
      why,
      model: 'connector',
      by: me.name,
      at: now,
      free: d.spec,
    }
    const { error } = await me.db.from('parts').update({ ai_drawing: choice }).eq('id', p.id)
    if (error) throw new DrawSay(error.message)
    await Promise.all([
      me.db.from('part_events').insert({ part_id: p.id, action: 'drawing_changed', by_id: me.id, by_name: me.name, details: { request: why || 'Freehand layout', via: 'claude' } }),
      me.db.from('drawing_edits').insert({ part_id: p.id, request: why || 'Freehand layout', reply: d.warnings.join(' ') || 'Drawn', done: d.warnings.length ? 'some' : 'all', by_id: me.id, by_name: me.name, model: 'connector', choice, before, via: 'claude' }),
    ])
    if (job) res.job = await mark(me, job, p.id, { state: 'drawn', note: why || null, ...(a.question ? { question: String(a.question).trim().slice(0, 1000), answer: null } : {}) })
    res.saved = true
    res.live = `The workshop sees this drawing now: ${SITE}/manufacturing/p/${p.id}. undo_drawing puts back the one before.`
  }
  return { __content: [...image(await png(d.svg)), { type: 'text', text: JSON.stringify(res) }] }
}

export async function setLayout(me: Me, p: Any, layout: Any, request: string) {
  const before = p.ai_drawing ?? { none: true }
  const { error } = await me.db.from('parts').update({ ai_drawing: layout }).eq('id', p.id)
  if (error) throw new DrawSay(error.message)
  await Promise.all([
    me.db.from('part_events').insert({ part_id: p.id, action: 'drawing_changed', by_id: me.id, by_name: me.name, details: { request, via: 'claude' } }),
    me.db.from('drawing_edits').insert({ part_id: p.id, request, reply: request, done: 'all', by_id: me.id, by_name: me.name, model: 'connector', choice: layout, before, via: 'claude' }),
  ])
  const { G, info, tb } = await prepare(me.db, p)
  const { d, cur } = draw(G, info, tb, { ...p, ai_drawing: layout })
  const none = cur.kind === 'none'
  return { __content: [...(none ? [] : image(await png(d.svg))), { type: 'text', text: JSON.stringify({ saved: true, drawn_with: none ? 'nothing: this part has no drawing now' : cur.kind, link: `${SITE}/manufacturing/p/${p.id}` }) }] }
}

export async function undoDrawing(me: Me, p: Any) {
  // Steps back over the newest change. Changes made through the connector remember what was there
  // before; the website's box keeps its own Undo on the part page.
  const { data } = await me.db.from('drawing_edits').select('before, request').eq('part_id', p.id).order('at', { ascending: false }).limit(1)
  const e = data?.[0]
  if (!e) throw new DrawSay("Claude hasn't drawn this part, so there is nothing to undo.")
  if (!e.before) throw new DrawSay("The last change was made on the website, so it can't be stepped back from here. Use Undo on the part page, or reset_drawing to drop Claude's drawing.")
  return setLayout(me, p, e.before.none ? null : e.before, `Undo: «${String(e.request).slice(0, 80)}»`)
}

export const resetDrawing = (me: Me, p: Any) => setLayout(me, p, null, "Claude's drawing dropped")
