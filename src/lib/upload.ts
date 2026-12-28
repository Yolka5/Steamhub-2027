import { bentThickness, fileSafe, fromMethod, guessMaterial, gzip, isScrew, logPart, MACHINES, notify, partName, routeNote, withRoute, type CadScrew, type Part, type Subsystem, type UploadSummary, type Who } from './mfg'
import type { Analysis, Res, WorkerMsg, WorkerPart } from './step/worker'
import { matchReserved } from './stockLinks'
import { supabase } from './supabase'
import { putWorkshop, removeStored, workshopReady, WORKSHOP_MAX_PUT } from './workshop'

// One STEP upload for a subsystem: parse in a worker, store the file, then match the parts
// against what's already there.
//  - same geometry signature: unchanged
//  - same name, new geometry: changed. Keeps its number; if it was released, the lead and maker hear about it
//  - new name: a new part with the next free number, in design
//  - missing from the file: cancelled. The lead hears about it if it was in progress or done
// Numbers are never reused or reshuffled.
// Screws, nuts, washers and rivets don't become parts: they go to the subsystem's Screws list
// (hardware rows "screw:<name>"), replaced on every upload. Ones that came in as bought parts before
// are moved there too.

export interface UploadResult {
  summary?: UploadSummary
  error?: string
}

interface Parsed {
  items: WorkerPart[]
  rootName: string
  skipped: string[]
  /** Works out the screw table's joints with Steamhub's numbers. Single assembly files only. */
  analyze: (parts: Record<string, { no: string; method: string }>, stock: unknown) => Promise<{ analysis: Analysis; chunks: Res[][] }>
  close: () => void
}

/** The worker stays open after parsing, so the analysis can use the parse it already has. */
function parse(files: File[], onProgress: (t: string) => void): Promise<Parsed> {
  const worker = new Worker(new URL('./step/worker.ts', import.meta.url), { type: 'module' })
  let waiting: { resolve: (m: WorkerMsg) => void; reject: (e: Error) => void } | null = null
  worker.onmessage = (e: MessageEvent<WorkerMsg>) => {
    const m = e.data
    if (m.type === 'progress') onProgress(m.text)
    else if (m.type === 'error') waiting?.reject(new Error(m.message))
    else waiting?.resolve(m)
  }
  // No message usually means the reader's file didn't load: a tab left open across a deploy.
  worker.onerror = (e) => waiting?.reject(new Error(e.message || "The STEP reader didn't start. If Steamhub just updated, tap Refresh at the top and drop the file again."))
  const ask = (msg: unknown, transfer: Transferable[] = []) =>
    new Promise<WorkerMsg>((resolve, reject) => {
      waiting = { resolve, reject }
      worker.postMessage(msg, transfer)
    })
  const close = () => worker.terminate()
  return Promise.all(files.map(async (f) => ({ name: f.name, buf: await f.arrayBuffer() })))
    .then((list) => ask({ files: list }, list.map((x) => x.buf)))
    .then((m) => {
      if (m.type !== 'done') throw new Error('Unexpected reply from the STEP reader')
      return {
        items: m.items,
        rootName: m.rootName,
        skipped: m.skipped,
        close,
        analyze: async (parts: Record<string, { no: string; method: string }>, stock: unknown) => {
          const r = await ask({ analyze: { parts, stock } })
          if (r.type !== 'analysis') throw new Error('Unexpected reply from the STEP reader')
          return { analysis: r.analysis, chunks: r.chunks }
        },
      }
    })
    .catch((e) => {
      close()
      throw e
    })
}

const half = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 2) / 2 : v)
const TOM_METHOD: Record<string, string> = { CNC: 'CNC', Mill: 'Milling', Lathe: 'Lathe', '3D print': '3D print', Bought: 'Bought' }

/** The screw table's joints for a single assembly file, saved next to the part files. */
async function saveAnalysis(parsed: Parsed, sub: Subsystem, uploadId: string, onProgress: (t: string) => void) {
  const [{ data: rows }, { data: stock }] = await Promise.all([
    supabase.from('parts').select('sig, part_no, machine').eq('subsystem_id', sub.id),
    supabase.from('settings').select('value').eq('key', 'hardware_stock').maybeSingle(),
  ])
  const parts: Record<string, { no: string; method: string }> = {}
  for (const r of rows ?? []) parts[r.sig] = { no: String(r.part_no), method: TOM_METHOD[r.machine] ?? 'Milling' }
  const { analysis } = await parsed.analyze(parts, stock?.value ?? null)
  onProgress('Saving the screw table')
  const dir = `${sub.id}/${uploadId}`
  const path = `${dir}/analysis.json.gz`
  const up = await supabase.storage.from('parts').upload(path, await gzip(JSON.stringify(analysis, half)), { contentType: 'application/gzip' })
  if (up.error) throw new Error(up.error.message)
  await supabase.from('step_uploads').update({ analysis_path: path }).eq('id', uploadId)
}

/** Runs a few uploads at a time. */
async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        await fn(items[i], i)
      }
    }),
  )
}

const ORDER = (m: string) => MACHINES.indexOf(fromMethod(m))
export async function uploadStep(fileList: File[], sub: Subsystem, existing: Part[], who: Who, onProgress: (t: string) => void): Promise<UploadResult> {
  const steps = fileList.filter((f) => /\.(step|stp)$/i.test(f.name))
  if (!steps.length) return { error: 'No STEP files there. Export the assembly from Onshape as STEP.' }
  let parsed: Parsed
  try {
    parsed = await parse(steps, onProgress)
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
  try {
    return await afterParse(parsed, steps, sub, existing, who, onProgress)
  } finally {
    parsed.close()
  }
}

async function afterParse(parsed: Parsed, steps: File[], sub: Subsystem, allExisting: Part[], who: Who, onProgress: (t: string) => void): Promise<UploadResult> {
  const { skipped } = parsed
  const screwItems = parsed.items.filter((i) => !i.custom && isScrew(i.name))
  const items = parsed.items.filter((i) => !screwItems.includes(i))
  // Screws brought in as bought parts by an older upload: they move to Screws.
  const oldScrews = allExisting.filter((p) => p.machine === 'Bought' && isScrew(p.name))
  const existing = allExisting.filter((p) => !oldScrews.includes(p))
  if (!parsed.items.length) return { error: skipped.length ? "None of these files could be read as STEP." : 'No parts found in this file. Export the assembly, not a single Part Studio.' }

  // One assembly file is kept for the screw table's joints later. Loose part files are
  // not: they carry no positions, so those two can't use them anyway.
  const single = steps.length === 1 ? steps[0] : null
  const label = single ? single.name : `${steps.length} part files`
  let stepPath = ''
  if (single) {
    onProgress('Saving the STEP file')
    const path = `${sub.id}/${Date.now()}-${fileSafe(single.name)}`
    // On the workshop PC when it answers (SERVER.md step 2): these are the biggest files in Supabase.
    if (single.size <= WORKSHOP_MAX_PUT && (await workshopReady())) stepPath = await putWorkshop(`step/${path}`, single).catch(() => '')
    if (!stepPath) {
      const up = await supabase.storage.from('step').upload(path, single, { contentType: 'application/step' })
      if (!up.error) stepPath = path
    }
  }
  const file = { name: label }
  const { data: upload, error: upErr } = await supabase
    .from('step_uploads')
    .insert({ subsystem_id: sub.id, path: stepPath, filename: label, size: steps.reduce((s, f) => s + f.size, 0), uploaded_by: who.userId, uploaded_by_name: who.name, part_count: items.length })
    .select()
    .single()
  if (upErr) return { error: upErr.message }

  // ----- Screws -----
  const screwErr = await saveScrews(sub.id, screwItems, who)
  if (!screwErr && oldScrews.length) await supabase.from('parts').delete().in('id', oldScrews.map((p) => p.id))

  // ----- Match -----
  const live = existing.slice()
  const used = new Set<string>()
  const bySig = new Map(live.map((p) => [p.sig, p]))
  const byName = new Map<string, Part[]>()
  for (const p of live) {
    const k = p.name.trim().toLowerCase()
    byName.set(k, [...(byName.get(k) ?? []), p])
  }

  type Plan = { item: WorkerPart; part?: Part; kind: 'same' | 'changed' | 'new' }
  const plans: Plan[] = items.map((item) => {
    const s = bySig.get(item.sig)
    if (s && !used.has(s.id)) {
      used.add(s.id)
      return { item, part: s, kind: cadCount(s) !== item.qty ? 'changed' : 'same' }
    }
    const n = (byName.get(item.name.trim().toLowerCase()) ?? []).find((p) => !used.has(p.id))
    if (n) {
      used.add(n.id)
      return { item, part: n, kind: 'changed' }
    }
    return { item, kind: 'new' }
  })
  const gone = live.filter((p) => !used.has(p.id) && p.status !== 'cancelled')

  // New parts: the number CAD already gave it ("3035 - Wheels Shaft" is 3035), so the drawing and
  // the CAD agree. Anything unnumbered, or a number that's taken, gets the next free one after
  // every number in use, by machine then size, as Tom's tool numbers them.
  const base = sub.number * 1000
  const fresh = plans
    .filter((p) => p.kind === 'new')
    .sort((a, b) => ORDER(a.item.method) - ORDER(b.item.method) || (b.item.size[0] ?? 0) - (a.item.size[0] ?? 0) || a.item.name.localeCompare(b.item.name))
  const numbers = new Map<Plan, number>()
  const taken = new Set(live.map((p) => p.part_no))
  for (const p of fresh) {
    // Only numbers in the subsystem's own range: "1577 Spacer" is the team, "2026 ..." a year.
    const n = cadNumber(p.item.name)
    if (n != null && n > base && n < base + 1000 && !taken.has(n)) {
      numbers.set(p, n)
      taken.add(n)
    }
  }
  let nextNo = Math.max(base, ...taken) + 1
  for (const p of fresh) if (!numbers.has(p)) numbers.set(p, nextNo++)

  // ----- Files: geometry for drawings, STEP for printed parts -----
  const files = new Map<Plan, { geometry?: string; step?: string }>()
  const needFiles = plans.filter((p) => p.kind !== 'same' || !p.part?.geometry_path)
  let done = 0
  // Storage refusing a file (usually because it's full) used to leave parts without a drawing silently.
  let refused = 0
  let refusedWhy = ''
  await pool(needFiles, 6, async (p, i) => {
    const out: { geometry?: string; step?: string } = {}
    const key = `${sub.id}/${upload.id}/${i}`
    if (p.item.geometry) {
      const r = await supabase.storage.from('parts').upload(`${key}.json.gz`, await gzip(p.item.geometry), { contentType: 'application/gzip' })
      if (!r.error) out.geometry = `${key}.json.gz`
      else {
        refused++
        refusedWhy = r.error.message
      }
    }
    if (p.item.step) {
      const r = await supabase.storage.from('parts').upload(`${key}.step`, new Blob([p.item.step], { type: 'application/step' }))
      if (!r.error) out.step = `${key}.step`
    }
    files.set(p, out)
    onProgress(`Saving parts ${++done}/${needFiles.length}`)
  })

  // ----- Database -----
  onProgress('Updating the part list')
  const link = (id: string) => `/manufacturing/p/${id}`
  const subLink = `/manufacturing/s/${sub.id}`
  const errors: string[] = []
  if (refused) errors.push(`${refused} ${refused === 1 ? 'part was' : 'parts were'} saved without a drawing: file storage refused it (${refusedWhy}). Storage may be full.`)
  // Files the new ones replace, removed once the part list points at the new ones.
  const replaced: string[] = []

  const newRows = fresh.map((p) => {
    const machine = p.item.custom ? fromMethod(p.item.method) : 'Bought'
    const f = files.get(p) ?? {}
    return {
      subsystem_id: sub.id,
      part_no: numbers.get(p)!,
      sig: p.item.sig,
      name: p.item.name,
      qty: p.item.qty,
      machine,
      material: guessMaterial(machine, p.item.cls, p.item.size, p.item.name, p.item.why),
      size: p.item.size.map((v) => Math.round(v * 100) / 100),
      cls: p.item.cls,
      bad: p.item.bad,
      notes: p.item.bad ? 'Geometry could not be read' : routeNote(p.item),
      drawn_by: who.name,
      geometry_path: f.geometry ?? null,
      step_path: f.step ?? null,
      last_upload_id: upload.id,
    }
  })
  if (newRows.length) {
    const { data, error } = await supabase.from('parts').insert(newRows).select('id')
    if (error) errors.push(error.message)
    else
      await logPart(
        (data ?? []).map((r) => r.id as string),
        'added',
        who,
        { file: file.name },
      )
  }

  const toLead: string[] = []
  await pool(
    plans.filter((p) => p.part),
    6,
    async (p) => {
      const part = p.part!
      const f = files.get(p) ?? {}
      const patch: Partial<Part> = { last_upload_id: upload.id, drawn_by: who.name }
      if (f.geometry) patch.geometry_path = f.geometry
      if (f.step) patch.step_path = f.step
      if (part.status === 'cancelled') patch.status = 'todo'
      if (p.kind === 'changed') {
        Object.assign(patch, { sig: p.item.sig, size: p.item.size.map((v) => Math.round(v * 100) / 100), cls: p.item.cls, bad: p.item.bad })
        // The old shape's route (and the plate guessed from it) would mislead whoever makes the new one.
        if (part.sig !== p.item.sig && !p.item.bad) {
          const notes = withRoute(part.notes, p.item.custom ? routeNote(p.item) : '')
          if (notes !== (part.notes ?? '')) patch.notes = notes
          if (bentThickness(part) && part.material_by === 'guess' && part.machine !== 'Bought') patch.material = guessMaterial(part.machine, p.item.cls, p.item.size, p.item.name, p.item.why)
        }
        // A count changed by hand stays until the CAD's own count changes.
        if (cadCount(part) !== p.item.qty) Object.assign(patch, { qty: p.item.qty, ...(part.cad_qty != null ? { cad_qty: null } : {}) })
        if (part.released_at) {
          patch.changed = true
          toLead.push(`${part.part_no} ${partName(part)}`)
          await notify([part.maker_id, part.assignee_id, sub.lead_id], 'part_changed', `${part.part_no} ${partName(part)} changed in CAD after it was released`, link(part.id), who.userId)
        }
        await logPart(part.id, 'changed', who, { file: file.name, qty: p.item.qty !== cadCount(part) ? [part.qty, p.item.qty] : undefined })
      }
      const { error } = await supabase.from('parts').update(patch).eq('id', part.id)
      if (error) errors.push(error.message)
      else {
        if (f.geometry && part.geometry_path && part.geometry_path !== f.geometry) replaced.push(part.geometry_path)
        if (f.step && part.step_path && part.step_path !== f.step) replaced.push(part.step_path)
      }
    },
  )

  if (gone.length) {
    const { error } = await supabase
      .from('parts')
      .update({ status: 'cancelled' })
      .in(
        'id',
        gone.map((p) => p.id),
      )
    if (error) errors.push(error.message)
    await logPart(
      gone.map((p) => p.id),
      'cancelled',
      who,
      { reason: 'not in the new STEP', file: file.name },
    )
    for (const p of gone) {
      if (p.status === 'doing' || p.status === 'done')
        await notify([sub.lead_id, p.maker_id, p.assignee_id], 'part_gone', `${p.part_no} ${p.name} is gone from the CAD but was ${p.status === 'done' ? 'already made' : 'in progress'}`, link(p.id), who.userId)
    }
  }

  let stock = 0
  try {
    stock = await matchReserved(sub, who)
  } catch {
    // The parts are saved; stock can still be picked on each part's page.
  }

  const summary: UploadSummary = {
    stock,
    added: fresh.length,
    changed: plans.filter((p) => p.kind === 'changed').length,
    same: plans.filter((p) => p.kind === 'same').length,
    gone: gone.length,
    bad: items.filter((i) => i.bad).length,
    skipped: skipped.length,
    screws: screwItems.reduce((n, i) => n + i.qty, 0),
  }
  await supabase.from('step_uploads').update({ summary }).eq('id', upload.id)
  if (toLead.length > 3) await notify([sub.lead_id], 'upload', `${toLead.length} released parts changed in the new STEP`, subLink, who.userId)
  if (single) {
    try {
      await saveAnalysis(parsed, sub, upload.id, onProgress)
      await removeOldAnalyses(sub.id, upload.id)
    } catch (e) {
      errors.push(`Parts saved, but the screw table's joints failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  // Storage is the free plan's tightest limit: every upload used to leave its files behind.
  await removeQuietly('parts', replaced)
  if (stepPath) await removeOldSteps(sub.id, stepPath)
  if (screwErr) errors.push(`Parts saved, but the screw list failed: ${screwErr}`)
  if (errors.length) return { summary, error: errors[0] }
  return { summary }
}

/** The CAD's screws, one row per name with the total count, in place of the last upload's. */
async function saveScrews(subId: string, list: { name: string; qty: number }[], who: Who) {
  const by = new Map<string, CadScrew>()
  for (const i of list) {
    const name = i.name.trim()
    const k = name.toLowerCase()
    const cur = by.get(k)
    if (cur) cur.qty += i.qty
    else by.set(k, { name, qty: i.qty })
  }
  const del = await supabase.from('hardware').delete().eq('subsystem_id', subId).like('key', 'screw:%')
  if (del.error) return del.error.message
  if (!by.size) return null
  const now = new Date().toISOString()
  const rows = [...by.values()].map((x) => ({ subsystem_id: subId, key: `screw:${x.name}`, value: x, updated_by_name: who.name, updated_at: now }))
  const { error } = await supabase.from('hardware').upsert(rows)
  return error?.message ?? null
}

/** How many the CAD had last time, whatever was typed by hand since. */
const cadCount = (p: Part) => p.cad_qty ?? p.qty

/** The part number at the start of a CAD name: "3035 - Wheels Shaft", "3035_Bracket", "3035 Spacer". */
export function cadNumber(name: string): number | null {
  const m = /^\s*(\d{3,5})\s*[-–_. ]\s*\S/.exec(name)
  return m ? Number(m[1]) : null
}

async function removeQuietly(bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) await supabase.storage.from(bucket).remove(paths.slice(i, i + 100))
}

/** Only the newest assembly STEP of a subsystem is kept, in Supabase or on the workshop PC. Nothing reads the older ones. */
async function removeOldSteps(subId: string, keep: string) {
  const { data } = await supabase.storage.from('step').list(subId, { limit: 1000 })
  await removeQuietly(
    'step',
    (data ?? []).map((f) => `${subId}/${f.name}`).filter((p) => p !== keep),
  )
  const { data: ups } = await supabase.from('step_uploads').select('path').eq('subsystem_id', subId).like('path', 'ws:%')
  const old = (ups ?? []).map((u) => u.path as string).filter((p) => p !== keep)
  if (old.length) await removeStored('step', old)
}

/** The screw tables of older uploads (and their old guide pictures), once the new one is saved. */
async function removeOldAnalyses(subId: string, keepUpload: string) {
  const { data: old } = await supabase.from('step_uploads').select('id').eq('subsystem_id', subId).neq('id', keepUpload).not('analysis_path', 'is', null)
  for (const u of old ?? []) {
    const dir = `${subId}/${u.id}`
    const { data: list } = await supabase.storage.from('parts').list(dir, { limit: 1000 })
    const gone = (list ?? []).filter((f) => f.name === 'analysis.json.gz' || f.name.startsWith('guide-')).map((f) => `${dir}/${f.name}`)
    await removeQuietly('parts', gone)
    await supabase.from('step_uploads').update({ analysis_path: null }).eq('id', u.id)
  }
}
