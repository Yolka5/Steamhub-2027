import { useCallback, useEffect, useMemo, useState } from 'react'
import { selectAll, supabase } from './supabase'
import { useReloadOnReturn } from './useReturn'
import { updatePart, type Part, type Who } from './mfg'
import { uploadPhoto } from './actions'
import { staying, useLeaving } from './later'

// CNC plate stock and end mills. Plates have no labels; they're found by size. One row per
// physical plate, so each can be Available, Partly used (someone cut from it, there may be enough
// left) or Gone. See MANUFACTURING.md, phase 3.

export type PlateState = 'available' | 'partly_used' | 'gone'

export interface Plate {
  id: string
  /** The number written on the plate: AL07, PC02, WD13. */
  code: string | null
  material: string
  thickness: number
  length: number
  width: number
  state: PlateState
  source: 'sheet' | 'manual'
  notes: string | null
  photo_url: string | null
  /** Where it stands, from the same places as the pieces. Missing before its migration. */
  location?: string | null
  updated_by_name: string | null
  updated_at: string
  /** Spots already cut out of it (Nest parts), so the next layout goes around them. */
  used: UsedArea[]
}

/** One spot cut out of a plate: an outline in mm from its corner, x along the long side. */
export interface UsedArea {
  poly: [number, number][]
  /** Part numbers cut there; empty for a spot marked by hand. */
  parts: string[]
  at: string
  by: string
}

export interface EndMill {
  id: string
  flutes: number
  diameter: number
  qty: number
  /** What the sheet said at the last sync; differs from qty when Steamhub changed it since. */
  sheet_qty: number | null
  /** Low under this many; 0 when nobody asked to be told. */
  min_qty?: number
}

export interface SheetSetting {
  url: string
  /** The sheet that was linked before it was detached. */
  previous_url?: string
  endmill_tab: string
  low_m2: number
  synced_at: string | null
  synced_by?: string
  /** Set by the merging sync. Only then is it safe to sync on every page open. */
  merges?: boolean
}

export const MATERIALS = ['Aluminum', 'Polycarb', 'Wood'] as const

/** Each material counts its own plates: AL01, PC01, WD01 (AL100 after AL99). */
export const CODE_PREFIX: Record<string, string> = { Aluminum: 'AL', Polycarb: 'PC', Wood: 'WD' }

/** The next number for a material from the plates loaded here, shown on the button before saving. */
export function localNextCode(plates: Plate[], material: string) {
  const prefix = CODE_PREFIX[material] ?? 'PL'
  let max = 0
  const re = new RegExp(`^${prefix}(\\d+)$`)
  for (const p of plates) {
    const m = p.code?.match(re)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${prefix}${String(max + 1).padStart(2, '0')}`
}

/** "al7", "AL07", "al-7", "al 7" → AL07; "7" → number 7 in any material. Null when it isn't a number. */
export function codeQuery(text: string): { prefix: string | null; n: number } | null {
  const m = text.trim().toUpperCase().match(/^([A-Z]{2})?[\s-]*0*(\d{1,4})$/)
  return m ? { prefix: m[1] ?? null, n: Number(m[2]) } : null
}

export function codeMatches(code: string | null, q: { prefix: string | null; n: number }) {
  const m = code?.match(/^([A-Z]+)-?(\d+)$/)
  return !!m && Number(m[2]) === q.n && (!q.prefix || m[1] === q.prefix)
}

/** Saves one plate under the next free number. Someone else may take the shown number a moment earlier. */
export async function addPlate(row: Partial<Plate>, code: string): Promise<{ plate?: Plate; error?: string }> {
  const insert = (c: string) => supabase.from('plates').insert({ ...row, code: c }).select().single()
  let res = await insert(code)
  if (res.error?.code === '23505') {
    const { data } = await supabase.rpc('next_plate_code', { prefix: code.replace(/\d+$/, '') })
    res = await insert((data as string) ?? code)
  }
  if (res.error) return { error: res.error.message }
  const p = res.data as Plate
  return { plate: plateRow(p) }
}

/**
 * Removes a plate for good: a typo, a duplicate, a test. A plate that was used up is Gone instead.
 * Parts cut from it keep the part and lose the link (plate_id is set null).
 */
/** "al19", "AL-19", "19" (keeps this plate's letters) → AL19. Null when it isn't a plate number. */
export function normalCode(text: string, current: string | null): string | null {
  const q = codeQuery(text)
  if (!q) return null
  const prefix = q.prefix ?? current?.match(/^[A-Z]+/)?.[0] ?? null
  return prefix ? `${prefix}${String(q.n).padStart(2, '0')}` : null
}

/** Numbers come back from Postgres numeric as strings; used is missing before its migration. */
export const plateRow = (p: Plate): Plate => ({ ...p, thickness: Number(p.thickness), length: Number(p.length), width: Number(p.width), used: Array.isArray(p.used) ? p.used : [] })

const stamp = (who: { userId: string; name: string }) => ({ updated_by: who.userId, updated_by_name: who.name, updated_at: new Date().toISOString() })

/** Gives a plate a new number. taken: another plate already has it (then swapPlateCodes). */
export async function renamePlate(id: string, code: string, who: { userId: string; name: string }): Promise<{ data?: Plate; taken?: Plate; error?: string }> {
  const { data: other } = await supabase.from('plates').select('*').eq('code', code).neq('id', id).maybeSingle()
  if (other) return { taken: plateRow(other as Plate) }
  const { data, error } = await supabase.from('plates').update({ code, ...stamp(who) }).eq('id', id).select().single()
  if (error) return { error: error.code === '23505' ? `${code} was just taken by another plate.` : error.message }
  return { data: plateRow(data as Plate) }
}

/** Swaps two plates' numbers, through a free placeholder because each number may be on one plate only. */
export async function swapPlateCodes(a: Plate, b: Plate, who: { userId: string; name: string }): Promise<{ data?: Plate[]; error?: string }> {
  const temp = `SWAP-${a.id.slice(0, 8)}`
  const step = (id: string, code: string | null) => supabase.from('plates').update({ code, ...stamp(who) }).eq('id', id).select().single()
  const r1 = await step(b.id, temp)
  if (r1.error) return { error: r1.error.message }
  const r2 = await step(a.id, b.code)
  if (r2.error) {
    await step(b.id, b.code)
    return { error: r2.error.message }
  }
  const r3 = await step(b.id, a.code)
  if (r3.error) return { error: `${b.code ? `${a.code} took ${b.code}, but the other plate is left as ${temp}` : r3.error.message}. Rename it by hand.` }
  return { data: [plateRow(r2.data as Plate), plateRow(r3.data as Plate)] }
}

export async function deletePlate(id: string): Promise<{ error?: string }> {
  const { error } = await supabase.from('plates').delete().eq('id', id)
  return error ? { error: error.message } : {}
}

/**
 * The plate material a part needs, from its material text ("Polycarb · 3 mm", "Aluminum 6061 · 5 mm",
 * "Plywood 6 mm"). Null when the text doesn't say, so any plate of the right size fits.
 */
export function plateMaterialOf(text: string | null | undefined): string | null {
  const t = (text ?? '').toLowerCase()
  if (/poly|lexan|פוליקרב/.test(t)) return 'Polycarb'
  if (/wood|ply|mdf|עץ|דיקט/.test(t)) return 'Wood'
  if (/alu|6061|7075|אלומיניום/.test(t)) return 'Aluminum'
  return null
}

export const STATE_WORD: Record<PlateState, string> = { available: 'Available', partly_used: 'Partly used', gone: 'Gone' }

export const plateArea = (p: Pick<Plate, 'length' | 'width'>) => (p.length * p.width) / 1e6

/** "6.35" for a plate thickness, "5" for whole numbers. */
export const tText = (t: number) => String(+Number(t).toFixed(3))

export function usePlates() {
  const [all, setPlates] = useState<Plate[]>([])
  const leaving = useLeaving()
  const plates = useMemo(() => staying(all, leaving), [all, leaving])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await selectAll<Plate>(() => supabase.from('plates').select('*').order('thickness').order('length', { ascending: false }).order('id'))
    if (data) setPlates(data.map(plateRow))
    setError(error?.message ?? null)
    setLoading(false)
  }, [])
  useReloadOnReturn(reload)
  useEffect(() => {
    reload()
    const channel = supabase
      .channel('plates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plates' }, () => reload())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [reload])
  return { plates, loading, error, reload, setPlates }
}

export async function setPlateState(id: string, state: PlateState, who: { userId: string; name: string }) {
  const { data, error } = await supabase
    .from('plates')
    .update({ state, updated_by: who.userId, updated_by_name: who.name, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  return error ? { error: error.message } : { data: plateRow(data as Plate) }
}

export function useSheetSetting() {
  const [setting, setSetting] = useState<SheetSetting | null>(null)
  const reload = useCallback(async () => {
    const { data } = await supabase.from('settings').select('value').eq('key', 'plate_sheet').maybeSingle()
    setSetting((data?.value as SheetSetting) ?? null)
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  return { setting, reload }
}

export async function saveSheetSetting(value: SheetSetting) {
  const { error } = await supabase.from('settings').upsert({ key: 'plate_sheet', value, updated_at: new Date().toISOString() })
  return error ? { error: error.message } : {}
}

export async function syncSheet(): Promise<{ plates?: number; added?: number; adopted?: number; removed?: number; mills?: number; error?: string }> {
  const { data, error } = await supabase.functions.invoke('sync-sheet', { body: {} })
  if (error) {
    // The function's own message is in the response body.
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    return { error: body?.error ?? error.message }
  }
  return data
}

/**
 * Plates a part can be cut from: same thickness (±0.2 mm), big enough either way round with
 * 5 mm to spare on each side. Partly used ones first (use them up), then smallest first. A partly
 * used plate counts by its biggest clean piece when its cut spots are known, else by its whole size
 * (it may have enough left, never more).
 */
export function platesFor(plates: Plate[], size: number[], material?: string | null): Plate[] {
  const [x, y, t] = size.slice().sort((a, b) => b - a)
  if (!t) return []
  const m = 10
  return plates
    .filter((p) => p.state !== 'gone' && Math.abs(p.thickness - t) <= 0.2)
    .filter((p) => !material || p.material === material)
    .filter((p) => {
      // A partly used plate fits by its biggest clean piece when the cut spots are known.
      const [L, W] = plateLeft(p) ?? plateSides(p)
      return L >= x + m && W >= y + m
    })
    .sort((a, b) => (a.state === b.state ? plateArea(a) - plateArea(b) : a.state === 'partly_used' ? -1 : 1))
}

/** A clean rectangle left on a plate, in mm from its corner, x along the long side. */
export interface Piece {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The biggest clean rectangle on an L × W plate once the given spots are cut out, keeping `clear`
 * mm off each spot (the end mill's path runs outside the part). Spots that are all square boxes
 * (typed or marked by hand) are worked out exactly. Otherwise a grid of about 100k cells:
 * a cell is taken when its centre is inside a spot, then every taken cell grows by `clear`.
 * Then the biggest all-free rectangle, row by row (largest rectangle in a histogram).
 */
export function biggestPiece(L: number, W: number, spots: [number, number][][], clear = 3): Piece | null {
  if (!(L > 0 && W > 0)) return null
  if (!spots.length) return { x: 0, y: 0, w: L, h: W }
  if (spots.length <= 40 && spots.every(isBox)) return biggestBetweenBoxes(L, W, spots, clear)
  const c = Math.max(1, Math.sqrt((L * W) / 100000))
  const nx = Math.max(1, Math.floor(L / c))
  const ny = Math.max(1, Math.floor(W / c))
  const cx = L / nx
  const cy = W / ny
  const taken = new Uint8Array(nx * ny)
  for (const poly of spots) {
    if (poly.length < 3) continue
    let y0 = Infinity
    let y1 = -Infinity
    for (const q of poly) {
      y0 = Math.min(y0, q[1])
      y1 = Math.max(y1, q[1])
    }
    const j0 = Math.max(0, Math.floor(y0 / cy))
    const j1 = Math.min(ny - 1, Math.floor(y1 / cy))
    for (let j = j0; j <= j1; j++) {
      // Even-odd crossings of the row's centre line, then fill between pairs.
      const yc = (j + 0.5) * cy
      const xs: number[] = []
      for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
        const [ax, ay] = poly[m]
        const [bx, by] = poly[k]
        if (ay > yc !== by > yc) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax))
      }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil(xs[k] / cx - 0.5))
        const i1 = Math.min(nx - 1, Math.floor(xs[k + 1] / cx - 0.5))
        for (let i = i0; i <= i1; i++) taken[j * nx + i] = 1
      }
      // A thin spot can miss every centre: mark the cells its edges pass through too.
    }
    for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
      const [ax, ay] = poly[m]
      const [bx, by] = poly[k]
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (Math.min(cx, cy) / 2)) + 1
      for (let t = 0; t <= n; t++) {
        const i = Math.floor((ax + ((bx - ax) * t) / n) / cx)
        const j = Math.floor((ay + ((by - ay) * t) / n) / cy)
        if (i >= 0 && i < nx && j >= 0 && j < ny) taken[j * nx + i] = 1
      }
    }
  }
  // Grow by the clearance: a square around each taken cell, done as two 1D passes.
  const gx = Math.ceil(clear / cx)
  const gy = Math.ceil(clear / cy)
  const grow = (src: Uint8Array, r: number, along: 'x' | 'y') => {
    if (r <= 0) return src
    const out = new Uint8Array(src.length)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!src[j * nx + i]) continue
        if (along === 'x') for (let d = Math.max(0, i - r); d <= Math.min(nx - 1, i + r); d++) out[j * nx + d] = 1
        else for (let d = Math.max(0, j - r); d <= Math.min(ny - 1, j + r); d++) out[d * nx + i] = 1
      }
    return out
  }
  const grid = grow(grow(taken, gx, 'x'), gy, 'y')
  const hist = new Int32Array(nx)
  let best: { a: number; i: number; j: number; w: number; h: number } | null = null
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) hist[i] = grid[j * nx + i] ? 0 : hist[i] + 1
    const stack: number[] = []
    for (let i = 0; i <= nx; i++) {
      const hgt = i < nx ? hist[i] : 0
      while (stack.length && hist[stack[stack.length - 1]] >= hgt) {
        const top = stack.pop()!
        const h = hist[top]
        const left = stack.length ? stack[stack.length - 1] + 1 : 0
        const w = i - left
        const a = w * cx * h * cy
        if (h > 0 && (!best || a > best.a)) best = { a, i: left, j: j - h + 1, w, h }
      }
      stack.push(i)
    }
  }
  if (!best) return null
  return { x: best.i * cx, y: best.j * cy, w: best.w * cx, h: best.h * cy }
}

const isBox = (poly: [number, number][]) => {
  if (poly.length !== 4) return false
  const xs = new Set(poly.map((q) => q[0]))
  const ys = new Set(poly.map((q) => q[1]))
  return xs.size === 2 && ys.size === 2
}

/** Exact biggest rectangle among a few boxes: try every box edge as a side (few boxes, so it's quick). */
function biggestBetweenBoxes(L: number, W: number, spots: [number, number][][], clear: number): Piece | null {
  const boxes = spots.map((poly) => {
    const xs = poly.map((q) => q[0])
    const ys = poly.map((q) => q[1])
    return [Math.min(...xs) - clear, Math.min(...ys) - clear, Math.max(...xs) + clear, Math.max(...ys) + clear]
  })
  const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v))
  const xs = [...new Set([0, L, ...boxes.flatMap((b) => [clamp(b[0], L), clamp(b[2], L)])])].sort((a, b) => a - b)
  const ys = [...new Set([0, W, ...boxes.flatMap((b) => [clamp(b[1], W), clamp(b[3], W)])])].sort((a, b) => a - b)
  const hits = (x0: number, y0: number, x1: number, y1: number) => boxes.some((b) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0)
  let best: Piece | null = null
  for (let a = 0; a < xs.length; a++)
    for (let b = a + 1; b < xs.length; b++)
      for (let c = 0; c < ys.length; c++)
        for (let d = c + 1; d < ys.length; d++) {
          const w = xs[b] - xs[a]
          const h = ys[d] - ys[c]
          if (best && w * h <= best.w * best.h) continue
          if (hits(xs[a], ys[c], xs[b], ys[d])) break
          best = { x: xs[a], y: ys[c], w, h }
        }
  return best
}

/** The plate's long and short side, the way Nest parts lays it out. */
export const plateSides = (p: Pick<Plate, 'length' | 'width'>): [number, number] => [Math.max(p.length, p.width), Math.min(p.length, p.width)]

/**
 * What a plate has left to cut from, long side first: the whole plate when nothing's cut, the
 * biggest clean piece when the cut spots are known, and null for a partly used plate nobody
 * marked (could be anything up to the whole plate).
 */
export function plateLeft(p: Plate): [number, number] | null {
  const [L, W] = plateSides(p)
  if (!p.used.length) return p.state === 'partly_used' ? null : [L, W]
  // Lists ask for every plate on every render; the answer only changes with the spots.
  const hit = leftCache.get(p.used)
  if (hit && hit.L === L && hit.W === W) return hit.left
  // Spots typed or marked by hand are the edge of what's left; cut parts keep the end mill's room.
  const clear = p.used.some((u) => u.parts.length) ? 3 : 0
  const b = biggestPiece(L, W, p.used.map((u) => u.poly), clear)
  const left = (b ? [Math.max(b.w, b.h), Math.min(b.w, b.h)].map((v) => Math.floor(v + 1e-6)) : [0, 0]) as [number, number]
  leftCache.set(p.used, { L, W, left })
  return left
}
const leftCache = new WeakMap<UsedArea[], { L: number; W: number; left: [number, number] }>()

/** "1000 × 377 left" for a partly used plate whose cut spots are known. */
export function leftText(p: Plate): string | null {
  if (p.state !== 'partly_used') return null
  const left = plateLeft(p)
  return left ? `${left[0]} × ${left[1]} left` : null
}

/**
 * Spots for a plate cut before Nest parts kept them: the team types the clean piece that's left
 * (anchored at the plate's corner), and everything outside it becomes cut.
 */
export function spotsOutside(L: number, W: number, a: number, b: number, by: string): UsedArea[] {
  const at = new Date().toISOString()
  const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
  const out: UsedArea[] = []
  if (a < L) out.push({ poly: box(a, 0, L, W), parts: [], at, by })
  if (b < W) out.push({ poly: box(0, b, Math.min(a, L), W), parts: [], at, by })
  return out
}

/** The plates that fit. Old plates without a number, identical and in the same state, are shown once and counted. */
export function fitGroups(plates: Plate[], size: number[], material?: string | null, max = 6): { plate: Plate; n: number }[] {
  const groups = new Map<string, { plate: Plate; n: number }>()
  for (const pl of platesFor(plates, size, material)) {
    // A numbered plate is its own row: the number says which one on the shelf to take.
    const k = pl.code ?? `${pl.material}|${pl.length}|${pl.width}|${pl.state}|${plateLeft(pl)?.join('x') ?? ''}`
    const g = groups.get(k)
    if (g) g.n++
    else groups.set(k, { plate: pl, n: 1 })
  }
  return [...groups.values()].slice(0, max)
}

/** Plates of this thickness that aren't gone, fresh from the database. */
export async function platesAt(thickness: number): Promise<Plate[]> {
  const { data } = await supabase.from('plates').select('*').neq('state', 'gone').gte('thickness', thickness - 0.2).lte('thickness', thickness + 0.2)
  return ((data as Plate[] | null) ?? []).map(plateRow)
}

/**
 * A part was cut from this plate: the plate is now Partly used or Gone, and the part remembers it.
 * `undo` puts both back.
 */
export async function cutFromPlate(part: Part, plate: Plate, state: PlateState, who: Who): Promise<{ part?: Part; error?: string; undo?: () => Promise<Part | undefined> }> {
  const before = plate.state
  const res = await setPlateState(plate.id, state, who)
  if (res.error) return { error: res.error }
  const r2 = await updatePart(part.id, { plate_id: plate.id })
  if (r2.error) return { error: r2.error }
  return {
    part: r2.data,
    undo: async () => {
      await setPlateState(plate.id, before, who)
      const r3 = await updatePart(part.id, { plate_id: part.plate_id })
      return r3.data
    },
  }
}

/** A plate's photo, taken on the phone. Same bucket and shrinking as tube stock. */
export async function setPlatePhoto(id: string, file: File, who: { userId: string; name: string }) {
  const up = await uploadPhoto(`plate-${id}`, file).catch((e) => ({ url: undefined, error: e instanceof Error ? e.message : "That photo couldn't be read" }))
  if (!up.url) return { error: up.error ?? 'Upload failed' }
  const { data, error } = await supabase
    .from('plates')
    .update({ photo_url: up.url, updated_by: who.userId, updated_by_name: who.name, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  return error ? { error: error.message } : { data: plateRow(data as Plate) }
}

export function useEndMills() {
  const [all, setMills] = useState<EndMill[]>([])
  const leaving = useLeaving()
  const mills = useMemo(() => staying(all, leaving), [all, leaving])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('end_mills').select('*').order('flutes').order('diameter')
    if (data) setMills((data as EndMill[]).map((m) => ({ ...m, diameter: Number(m.diameter) })))
    setError(error?.message ?? null)
    setLoading(false)
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  useReloadOnReturn(reload)
  return { mills, loading, error, reload, setMills }
}

/**
 * Plates and End mills read the sheet in the background each time they open, so nobody has to
 * remember Sync. Quiet: no toast, the lists just update. Only once the sync merges (see sync-sheet).
 */
export function useAutoSync(setting: SheetSetting | null, after: () => void) {
  const [ran, setRan] = useState(false)
  useEffect(() => {
    if (ran || !setting?.url || !setting.merges) return
    setRan(true)
    syncSheet().then((res) => {
      if (!res.error) after()
    })
  }, [ran, setting, after])
}

/** Changes made in Steamhub that the sheet doesn't have yet, as lines to paste or type in. */
export function notInSheet(plates: Plate[]): { remove: Plate[]; add: Plate[] } {
  return {
    remove: plates.filter((p) => p.source === 'sheet' && p.state === 'gone'),
    add: plates.filter((p) => p.source !== 'sheet' && p.state !== 'gone'),
  }
}

/** Fixes a plate's material, size or notes (a typo, a wrong measurement). */
export async function editPlate(
  id: string,
  patch: Partial<Pick<Plate, 'material' | 'thickness' | 'length' | 'width' | 'notes' | 'location' | 'photo_url'>>,
  who: { userId: string; name: string },
): Promise<{ data?: Plate; error?: string }> {
  const { data, error } = await supabase.from('plates').update({ ...patch, ...stamp(who) }).eq('id', id).select().single()
  return error ? { error: error.message } : { data: plateRow(data as Plate) }
}

/** Saves the spots already cut out of a plate (marked by hand on Nest parts). */
export async function setPlateUsed(id: string, used: UsedArea[], who: { userId: string; name: string }): Promise<{ data?: Plate; error?: string }> {
  const { data, error } = await supabase.from('plates').update({ used, ...stamp(who) }).eq('id', id).select().single()
  return error ? { error: error.message } : { data: plateRow(data as Plate) }
}

/**
 * A nest was cut from this plate: the plate becomes Partly used (keeping where the parts came out,
 * so the next layout goes around them) or Gone, and each Steamhub part on it remembers the plate.
 * `undo` puts all of it back.
 */
export async function cutNest(
  plate: Plate,
  state: Exclude<PlateState, 'available'>,
  cut: UsedArea[],
  parts: { id: string; plate_id: string | null }[],
  who: Who,
): Promise<{ plate?: Plate; error?: string; undo?: () => Promise<string | null> }> {
  const before = { state: plate.state, used: plate.used }
  const used = state === 'gone' ? [] : [...plate.used, ...cut]
  const { data, error } = await supabase.from('plates').update({ state, used, ...stamp(who) }).eq('id', plate.id).select().single()
  if (error) return { error: error.message }
  const linked: { id: string; plate_id: string | null }[] = []
  for (const p of parts) {
    const r = await updatePart(p.id, { plate_id: plate.id })
    if (r.error) return { plate: plateRow(data as Plate), error: `The plate is marked, but part links stopped: ${r.error}` }
    linked.push(p)
  }
  return {
    plate: plateRow(data as Plate),
    undo: async () => {
      const r = await supabase.from('plates').update({ ...before, ...stamp(who) }).eq('id', plate.id)
      for (const p of linked) await updatePart(p.id, { plate_id: p.plate_id })
      return r.error?.message ?? null
    },
  }
}
