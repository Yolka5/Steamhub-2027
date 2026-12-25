import { buildPDFz, buildZip, classifyPart, computeViews, makeDrawing, Svg, type Framed, type Info, type TitleBlock } from './step/engine'
import { plateDxf } from './step/dxf'
import { makeFreeDrawing, type FreeSpec } from './step/free'
import { download, fileSafe, gunzip, logPart, partName, partNo, saveFile, updatePart, type Part, type Robot, type Subsystem, type Who } from './mfg'
import { parseDxf } from './nest/dxf'
import { supabase } from './supabase'

// Who draws (Yoni, 2026-12-25): the engine draws parts made only on the CNC, Claude lays out every
// other part from the person's own chat (DRAWING_RULES.md, "The flow").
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
/** The part gets a workshop drawing. Whether it has one yet: `hasDrawing`. */
export const canDraw = (p: Part) => !!p.geometry_path && p.machine !== 'Bought' && p.machine !== '3D print'
/** Made only on the CNC: the engine's plate drawing. One that goes to another machine after is Claude's. */
export const engineDraws = (p: Pick<Part, 'machine' | 'notes'>) => p.machine === 'CNC' && !/^Route: .*→/m.test(p.notes ?? '')
export const hasDrawing = (p: Part) => canDraw(p) && (engineDraws(p) || !!aiFor(p))

/** The layout Claude made for a part, through the connector. Stored on the part. */
export interface AiDrawing {
  geometry: string
  why: string
  at: string
  /** The machine it was made for: a layout only fits its machine. */
  machine?: string
  /** Its views, places, scale and dimensions (free.js). Every number is measured from the geometry. */
  free?: FreeSpec
  /** Who had it drawn. */
  by?: string
}
/** Claude's layout, when it still fits: same geometry and same machine. */
export function aiFor(p: Pick<Part, 'ai_drawing' | 'geometry_path' | 'machine'>): (AiDrawing & { free: FreeSpec }) | null {
  const a = p.ai_drawing as AiDrawing | null | undefined
  if (!a?.free || !p.geometry_path || a.geometry !== p.geometry_path) return null
  return !a.machine || a.machine === p.machine ? (a as AiDrawing & { free: FreeSpec }) : null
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

/** The part's drawing: Claude's layout, or the engine's for a part made only on the CNC. */
export async function partDrawing(p: Part, ctx: Ctx) {
  const { G, info, pre } = await prepared(p)
  const ai = aiFor(p)
  if (ai) {
    try {
      return makeFreeDrawing(G, info, titleBlock(p, ctx), ai.free)
    } catch (e) {
      if (!engineDraws(p)) throw e
      console.warn('Claude’s layout did not draw', e)
    }
  }
  if (!engineDraws(p)) throw new Error('Claude has not drawn it yet')
  return makeDrawing(G, info, titleBlock(p, ctx), pre)
}

/** A drawing-training example, drawn exactly as a real part with the same machine would be. */
export async function trainingDrawing(x: { geometry_path: string; machine: string; name: string; material: string; qty: number }) {
  const { G, info, pre } = await prepared(x as Pick<Part, 'geometry_path' | 'machine' | 'name'>)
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
  d.text(20, 125, p.machine === 'Bought' ? 'Bought part, no drawing.' : p.machine === '3D print' ? '3D printed from the STEP file, no drawing.' : canDraw(p) ? 'No drawing yet: Claude has not drawn this part.' : 'No drawing: drop the STEP file again on the subsystem page.', 5)
  return d
}

export async function batchPdf(parts: Part[], ctx: Ctx, onProgress?: (done: number, total: number) => void) {
  const pages = []
  let i = 0
  for (const p of parts) {
    pages.push(hasDrawing(p) ? (await partDrawing(p, ctx)).doc : placeholder(p))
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
