import { buildPDFz, buildZip, classifyPart, computeViews, makeDrawing, numberCandidates, Svg, type Candidate, type DrawChoice, type Framed, type Info, type TitleBlock } from './step/engine'
import { plateDxf } from './step/dxf'
import { makeFreeDrawing, type FreeSpec } from './step/free'
import { download, fileSafe, gunzip, logPart, partName, partNo, saveFile, updatePart, type Part, type Robot, type Subsystem, type Who } from './mfg'
import { parseDxf } from './nest/dxf'
import { supabase } from './supabase'

// Drawings are built in the browser from each part's small geometry file, so the title block
// (material, maker) is always current and a phone never has to parse a whole assembly.

export interface Ctx {
  robot: Pick<Robot, 'name'>
  sub: Pick<Subsystem, 'number' | 'name'>
}

const geo = new Map<string, Promise<Framed>>()
const views = new Map<string, { info: Info; pre: unknown }>()

export function loadGeometry(path: string): Promise<Framed> {
  let p = geo.get(path)
  if (!p) {
    p = download('parts', path)
      .then(gunzip)
      .then((t) => JSON.parse(t) as Framed)
    p.catch(() => geo.delete(path))
    geo.set(path, p)
  }
  return p
}

// 3D prints are printed from the STEP file: no drawing (CATALOG.md, 2026-12-04).
export const canDraw = (p: Part) => !!p.geometry_path && p.machine !== 'Bought' && p.machine !== '3D print'

/** Claude's pick of the engine's dimensions (CATALOG.md phase G), stored on the part or example. */
export interface AiDrawing extends DrawChoice {
  geometry: string
  engine: string
  note: string
  why: string
  model: string
  at: string
  /** The machine it was made for: CNC draws a part differently, so a choice only fits its machine. */
  machine?: string
  /** Changes asked for on the part page, oldest first (Change the drawing). */
  edits?: DrawEdit[]
  /**
   * A freehand layout Claude made through the connector (free.js): its own views, places, scale
   * and dimensions, every number measured from the geometry. When set, `keep` and `sides` are unused.
   */
  free?: FreeSpec
  /** Who had it drawn, for a freehand layout ("Dana, through Claude"). */
  by?: string
}
export interface DrawEdit {
  text: string
  reply: string
  done: 'all' | 'some' | 'none'
  by: string
  at: string
}
/** Lathe and Mill parts get Claude drawings; CNC stays minimal and prints get none. */
export const claudeDraws = (machine: string) => machine === 'Lathe' || machine === 'Mill'
/** A stored choice still fits: same geometry file, so the candidate ids mean the same dimensions. */
export const aiFits = (a: AiDrawing | null | undefined, geometryPath: string | null | undefined): a is AiDrawing => !!a && !!geometryPath && a.geometry === geometryPath && (a.keep?.length > 0 || !!a.free)
/**
 * The layout a part is drawn with, when it has one that still fits: same geometry, and made for the
 * part's machine. Layouts from before `machine` was stored were all Lathe or Mill.
 */
export function aiFor(p: Pick<Part, 'ai_drawing' | 'geometry_path' | 'machine'>): AiDrawing | null {
  const a = p.ai_drawing as AiDrawing | null | undefined
  if (!aiFits(a, p.geometry_path)) return null
  return (a.machine ? a.machine === p.machine : claudeDraws(p.machine)) ? a : null
}

function titleBlock(p: Part, ctx: Ctx): TitleBlock {
  return {
    team: 'STEAMPUNK 1577',
    subsystem: `${ctx.sub.number} ${ctx.sub.name}`.toUpperCase(),
    name: partName(p),
    partNo: partNo(p),
    version: ctx.robot.name,
    material: p.material,
    tolerance: p.machine === '3D print' ? '±0.15' : '',
    drawnBy: p.drawn_by ?? '',
    maker: p.maker_name ?? '',
    qty: p.qty,
    revision: p.revision ?? undefined,
  }
}

/**
 * Stamped on every drawing-training review (DRAWING_TRAINING.md). Bump it with every change to how
 * drawings or routes come out of the engine, so the training page can show before and after.
 */
export const ENGINE_VERSION = '2026-12-25'

async function prepared(p: Pick<Part, 'geometry_path' | 'machine' | 'name'>) {
  const G = await loadGeometry(p.geometry_path!)
  // CNC parts are cut from the file, so they all get the plate drawing (width and bearing checks),
  // even a long bar. The machine is part of the key: changing it redraws the part.
  const key = p.geometry_path! + '|' + p.machine
  let v = views.get(key)
  if (!v) {
    const info = p.machine === 'CNC' ? { cls: 'plate' as const } : classifyPart(G, p.name)
    v = { info, pre: computeViews(G, info) }
    views.set(key, v)
  }
  return { G, ...v }
}

/** The part's drawing: Claude's layout when it has one that fits (unless `engine`), else the engine's. */
export async function partDrawing(p: Part, ctx: Ctx, opts: { engine?: boolean } = {}) {
  const { G, info, pre } = await prepared(p)
  const ai = aiFor(p)
  if (!opts.engine && ai) return { ...chosen(G, info, titleBlock(p, ctx), ai), claude: true }
  return { ...makeDrawing(G, info, titleBlock(p, ctx), pre), claude: false }
}

function chosen(G: Framed, info: Info, tb: TitleBlock, ai: AiDrawing) {
  if (ai.free) {
    // A layout that no longer draws (a changed engine) falls back to the engine's own drawing.
    try {
      return makeFreeDrawing(G, info, tb, ai.free)
    } catch (e) {
      console.warn('Freehand layout did not draw', e)
      return makeDrawing(G, info, tb, computeViews(G, info))
    }
  }
  return makeDrawing(G, info, { ...tb, special: ai.note || undefined }, computeViews(G, info, { choice: ai }))
}

/**
 * The sheet Claude reads: every dimension the engine could draw, numbered, with the list. `engine`
 * marks the ones the engine's own drawing has, so Claude knows the plain layout.
 */
async function candidates(G: Framed, info: Info, tb: TitleBlock, plain: unknown) {
  const pre = computeViews(G, info, { candidates: true }) as { items: { key: string; D: Dims }[] }
  const list = numberCandidates(pre)
  const base = new Map(((plain as { items: { key: string; D: Dims }[] }).items ?? []).map((it) => [it.key, it.D]))
  const near = (a: number, b: number) => Math.abs(a - b) < 0.05
  const byId = new Map<string, { kind: string; o: Record<string, unknown> }>()
  for (const it of pre.items) {
    for (const d of it.D.dims) byId.set(d.id as string, { kind: 'dim', o: d })
    for (const l of it.D.leaders) byId.set(l.id as string, { kind: 'leader', o: l })
    for (const o of [...it.D.ordX, ...it.D.ordY, ...(it.D.ordXE ?? [])]) byId.set(o.id as string, { kind: 'ord', o })
  }
  const out = list.map((c) => {
    const B = base.get(c.view)
    const x = byId.get(c.id)
    let engine = false
    if (B && x) {
      const o = x.o as { t?: string; a?: number; b?: number; c?: number[]; v?: number; text?: string }
      if (x.kind === 'dim') engine = B.dims.some((d) => d.t === o.t && near(Math.min(d.a as number, d.b as number), Math.min(o.a!, o.b!)) && near(Math.max(d.a as number, d.b as number), Math.max(o.a!, o.b!)))
      else if (x.kind === 'leader') engine = B.leaders.some((l) => String(o.text).endsWith(String(l.text)))
      else engine = [...B.ordX, ...B.ordY, ...(B.ordXE ?? [])].some((q) => near(q.v as number, o.v!))
    }
    return { ...c, engine }
  })
  const d = makeDrawing(G, info, tb, pre)
  return { svg: d.svg, list: out, views: pre.items.map((it) => it.key), plainViews: ((plain as { items: { key: string }[] }).items ?? []).map((it) => it.key) }
}
type Dims = { dims: Record<string, unknown>[]; leaders: Record<string, unknown>[]; ordX: Record<string, unknown>[]; ordY: Record<string, unknown>[]; ordXE?: Record<string, unknown>[] }

export async function partCandidates(p: Part, ctx: Ctx) {
  const { G, info, pre } = await prepared(p)
  return candidates(G, info, titleBlock(p, ctx), pre)
}
export type { Candidate }

/** A drawing-training example, drawn exactly as a real part with the same machine would be. */
export async function trainingDrawing(x: { geometry_path: string; machine: string; name: string; material: string; qty: number }, opts: { ai?: AiDrawing | null; candidates?: boolean } = {}) {
  const { G, info, pre } = await prepared(x as Pick<Part, 'geometry_path' | 'machine' | 'name'>)
  const tb: TitleBlock = {
    team: 'STEAMPUNK 1577',
    subsystem: 'DRAWING TRAINING',
    name: x.name,
    partNo: '',
    version: 'Training',
    material: x.material,
    tolerance: x.machine === '3D print' ? '±0.15' : '',
    qty: x.qty,
  }
  if (opts.ai && aiFits(opts.ai, x.geometry_path)) return chosen(G, info, tb, opts.ai)
  return makeDrawing(G, info, {
    team: 'STEAMPUNK 1577',
    subsystem: 'DRAWING TRAINING',
    name: x.name,
    partNo: '',
    version: 'Training',
    material: x.material,
    tolerance: x.machine === '3D print' ? '±0.15' : '',
    qty: x.qty,
  }, pre)
}

/** A page that stands in for a part with no drawing, so the printed stack stays complete. */
function placeholder(p: Part) {
  const d = new Svg()
  d.text(20, 140, `${partNo(p)}  ${partName(p)}  x${p.qty}`, 9)
  d.text(20, 125, p.machine === 'Bought' ? 'Bought part, no drawing.' : p.machine === '3D print' ? '3D printed from the STEP file, no drawing.' : 'No drawing: drop the STEP file again on the subsystem page.', 5)
  return d
}

export async function batchPdf(parts: Part[], ctx: Ctx, onProgress?: (done: number, total: number) => void) {
  const pages = []
  let i = 0
  for (const p of parts) {
    pages.push(canDraw(p) ? (await partDrawing(p, ctx)).doc : placeholder(p))
    onProgress?.(++i, parts.length)
    // Give the page a breath between heavy parts so the progress text updates.
    await new Promise((r) => setTimeout(r, 0))
  }
  return buildPDFz(pages, `${ctx.robot.name} ${ctx.sub.number} ${ctx.sub.name}`)
}

const stamp = () => new Date().toISOString().slice(0, 10)

export async function savePdf(parts: Part[], ctx: Ctx, onProgress?: (done: number, total: number) => void) {
  const bytes = await batchPdf(parts, ctx, onProgress)
  const name = parts.length === 1 ? `${partNo(parts[0])} ${partName(parts[0])}` : `${ctx.robot.name} ${ctx.sub.number} ${ctx.sub.name} ${stamp()}`
  saveFile(`${fileSafe(name)}.pdf`, bytes, 'application/pdf')
}

/** A CNC part has a DXF: one attached by hand, or one made from its STEP. */
export const canDxf = (p: Part) => p.machine === 'CNC' && (!!p.own_dxf_path || canDraw(p))

/** The part's DXF: the one attached by hand when there is one, else made from the STEP. */
export async function partDxfText(p: Part) {
  if (p.own_dxf_path) return (await download('parts', p.own_dxf_path)).text()
  const G = await loadGeometry(p.geometry_path!)
  return plateDxf(G)
}

/**
 * Attaches a DXF to a part by hand, for when the one made from the STEP is wrong or there's no
 * STEP at all. Checked first: it has to hold lines. The old file stays in storage, so undo works.
 */
export async function attachDxf(p: Part, file: File, who: Who): Promise<{ data?: Part; error?: string }> {
  if (!/\.dxf$/i.test(file.name)) return { error: `${file.name} isn't a DXF.` }
  const text = await file.text()
  if (!parseDxf(text).ents.length) return { error: `No lines found in ${file.name}. Save it again as a DXF (R12 or newer) and try once more.` }
  const path = `own-dxf/${p.id}/${Date.now()}.dxf`
  const up = await supabase.storage.from('parts').upload(path, new Blob([text], { type: 'application/dxf' }))
  if (up.error) return { error: `Upload failed: ${up.error.message}` }
  const res = await updatePart(p.id, { own_dxf_path: path })
  if (res.error) return { error: res.error }
  await logPart(p.id, 'dxf_attached', who, { file: file.name })
  return { data: res.data }
}

/** Back to the DXF made from the STEP (or to a DXF attached before). */
export async function setOwnDxf(p: Part, path: string | null, who: Who): Promise<{ data?: Part; error?: string }> {
  const res = await updatePart(p.id, { own_dxf_path: path })
  if (res.error) return { error: res.error }
  await logPart(p.id, path ? 'dxf_attached' : 'dxf_removed', who)
  return { data: res.data }
}

export async function saveDxf(parts: Part[], ctx: Ctx) {
  return saveDxfAs(parts, `${ctx.robot.name} ${ctx.sub.number} ${ctx.sub.name}`)
}

/** One DXF, or a zip named `${name} DXF <date>` when there are several (the CNC Home zips by plate). */
export async function saveDxfAs(parts: Part[], name: string) {
  if (parts.length === 1) {
    saveFile(`${fileSafe(`${partNo(parts[0])} ${partName(parts[0])}`)}.dxf`, await partDxfText(parts[0]), 'application/dxf')
    return
  }
  const files = []
  for (const p of parts) files.push({ name: `${fileSafe(`${partNo(p)} ${partName(p)}${p.qty > 1 ? ` x${p.qty}` : ''}`)}.dxf`, data: await partDxfText(p) })
  saveFile(`${fileSafe(`${name} DXF ${stamp()}`)}.zip`, buildZip(files), 'application/zip')
}

export async function saveStep(p: Part) {
  const blob = await download('parts', p.step_path!)
  saveFile(`${fileSafe(`${partNo(p)} ${partName(p)}`)}.step`, blob, 'application/step')
}

/** The sheet Claude reads for a training example. */
export async function trainingCandidates(x: { geometry_path: string; machine: string; name: string; material: string; qty: number }) {
  const { G, info, pre } = await prepared(x as Pick<Part, 'geometry_path' | 'machine' | 'name'>)
  return candidates(G, info, { team: 'STEAMPUNK 1577', subsystem: 'DRAWING TRAINING', name: x.name, partNo: '', version: 'Training', material: x.material, qty: x.qty }, pre)
}
