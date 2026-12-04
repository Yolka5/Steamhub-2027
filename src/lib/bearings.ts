import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useReloadOnReturn } from './useReturn'
import { uploadPhoto } from './actions'

// Bearing stock: one row per kind of bearing, counted. Shown in Stock under the Bearings button.
// Sizes are mm; size_text keeps how the team writes it (3/8" x 7/8"). Any member can change counts.

export interface Bearing {
  id: string
  /** The bearing's name when known: R8 / FR8, 608, 6801. */
  name: string | null
  size_text: string | null
  bore: number
  od: number
  width: number | null
  flanged: boolean
  flange_od: number | null
  flange_width: number | null
  /** Hex bore (for hex shaft) instead of round. */
  hex: boolean
  qty: number
  min_qty: number
  photo_url: string | null
  notes: string | null
  updated_by_name: string | null
  updated_at: string
}

export interface KnownBearing {
  name: string
  bore: number
  od: number
  width: number | null
  flange_od: number | null
  flange_width: number | null
  hex?: boolean
  /** How it's usually written, for inch bearings. */
  text?: string
}

/**
 * Sizes Steamhub knows, from the Tap drills cheat sheet (vendor drawings: NSK, SKDIN, QTEC; brands
 * differ by a tenth). Flange sizes are the flanged version's. Hex bearing widths change by vendor.
 */
export const KNOWN: KnownBearing[] = [
  { name: 'R6 / FR6', text: '3/8" x 7/8"', bore: 9.525, od: 22.225, width: 7.142, flange_od: 24.613, flange_width: 1.575 },
  { name: 'R8 / FR8', text: '1/2" x 1-1/8"', bore: 12.7, od: 28.575, width: 7.938, flange_od: 31.115, flange_width: 1.575 },
  { name: '3/8" hex', text: '3/8" hex x 7/8"', bore: 9.525, od: 22.23, width: null, flange_od: null, flange_width: null, hex: true },
  { name: '1/2" hex', text: '1/2" hex x 1-1/8"', bore: 12.7, od: 28.58, width: null, flange_od: null, flange_width: null, hex: true },
  { name: '608 / F608', bore: 8, od: 22, width: 7, flange_od: 25, flange_width: 1.5 },
  { name: '6800 / F6800', bore: 10, od: 19, width: 5, flange_od: 21, flange_width: 1 },
  { name: '6801 / F6801', bore: 12, od: 21, width: 5, flange_od: 23, flange_width: 1.1 },
  { name: '6802 / F6802', bore: 15, od: 24, width: 5, flange_od: 26, flange_width: 1.1 },
  { name: '6803 / F6803', bore: 17, od: 26, width: 5, flange_od: 28, flange_width: 1.1 },
  { name: '6804 / F6804', bore: 20, od: 32, width: 7, flange_od: 35, flange_width: 1.5 },
  { name: '6805 / F6805', bore: 25, od: 37, width: 7, flange_od: 40, flange_width: 1.5 },
  { name: '6806 / F6806', bore: 30, od: 42, width: 7, flange_od: 45, flange_width: 1.5 },
  { name: '6000', bore: 10, od: 26, width: 8, flange_od: null, flange_width: null },
  { name: '6001', bore: 12, od: 28, width: 8, flange_od: null, flange_width: null },
  { name: '6002', bore: 15, od: 32, width: 9, flange_od: null, flange_width: null },
  { name: '6003', bore: 17, od: 35, width: 10, flange_od: null, flange_width: null },
  { name: '6004', bore: 20, od: 42, width: 12, flange_od: null, flange_width: null },
]

const near = (a: number, b: number, tol = 0.15) => Math.abs(a - b) <= tol

/** The known bearing with this bore and OD (and bore shape), if Steamhub has its sizes. */
export function knownFor(bore: number | undefined, od: number | undefined, hex: boolean): KnownBearing | null {
  if (!bore || !od) return null
  return KNOWN.find((k) => !!k.hex === hex && near(k.bore, bore) && near(k.od, od)) ?? null
}

/**
 * A size as typed: "12", "12mm", "3/8\"", "1-1/8\"", "1.125 in", "7/8". Inch marks (or a fraction,
 * which is always inches here) make it inches. Returns mm, or undefined.
 */
export function toMm(text: string): number | undefined {
  const s = text.trim().toLowerCase().replace(',', '.')
  if (!s) return undefined
  const inch = /("|''|in\b|inch)/.test(s) || /\d\/\d/.test(s)
  const body = s.replace(/("|''|inch(es)?|in\b|mm|hex)/g, '').trim()
  const m = /^(\d+(?:\.\d+)?)?(?:[\s-]*(\d+)\/(\d+))?$/.exec(body)
  if (!m || (!m[1] && !m[2])) return undefined
  const v = (m[1] ? Number(m[1]) : 0) + (m[2] ? Number(m[2]) / Number(m[3]) : 0)
  if (!(v > 0)) return undefined
  return Math.round((inch ? v * 25.4 : v) * 1000) / 1000
}

/** "12" for whole numbers, "9.53" otherwise. */
export const mmText = (v: number | null | undefined) => (v == null ? '' : String(+Number(v).toFixed(2)))

/** How a bearing is written: the team's own text when there is one, else bore x OD in mm. */
export const sizeOf = (b: Pick<Bearing, 'size_text' | 'bore' | 'od'>) => b.size_text || `${mmText(b.bore)} x ${mmText(b.od)}`

export const isLow = (b: Pick<Bearing, 'qty' | 'min_qty'>) => b.qty < b.min_qty

/** What to write on the Wishlist: enough to get back to twice the minimum. */
export function buyLine(b: Bearing): { item: string; qty: number } {
  const size = b.size_text || `${mmText(b.bore)} x ${mmText(b.od)} mm`
  const what = [b.name, size, b.hex ? 'hex bore' : null, b.flanged ? 'flanged' : null].filter(Boolean)
  return { item: `Bearing ${what.join(', ')}`, qty: Math.max(1, b.min_qty * 2 - b.qty) }
}

const num = (b: Bearing): Bearing => ({
  ...b,
  bore: Number(b.bore),
  od: Number(b.od),
  width: b.width == null ? null : Number(b.width),
  flange_od: b.flange_od == null ? null : Number(b.flange_od),
  flange_width: b.flange_width == null ? null : Number(b.flange_width),
})

export function useBearings() {
  const [bearings, setBearings] = useState<Bearing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('bearings').select('*').order('bore').order('od').order('flanged')
    if (data) setBearings((data as Bearing[]).map(num))
    setError(error?.message ?? null)
    setLoading(false)
  }, [])
  useReloadOnReturn(reload)
  useEffect(() => {
    reload()
    const channel = supabase
      .channel('bearings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bearings' }, () => reload())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [reload])
  return { bearings, loading, error, reload, setBearings }
}

type Who = { userId: string; name: string }
const by = (who: Who) => ({ updated_by: who.userId, updated_by_name: who.name, updated_at: new Date().toISOString() })

export async function saveBearing(id: string | null, row: Partial<Bearing>, who: Who): Promise<{ bearing?: Bearing; error?: string }> {
  const q = id ? supabase.from('bearings').update({ ...row, ...by(who) }).eq('id', id) : supabase.from('bearings').insert({ ...row, ...by(who) })
  const { data, error } = await q.select().single()
  return error ? { error: error.message } : { bearing: num(data as Bearing) }
}

export async function setBearingQty(id: string, qty: number, who: Who) {
  const { error } = await supabase.from('bearings').update({ qty: Math.max(0, qty), ...by(who) }).eq('id', id)
  return error ? { error: error.message } : {}
}

export async function deleteBearing(id: string) {
  const { error } = await supabase.from('bearings').delete().eq('id', id)
  return error ? { error: error.message } : {}
}

export async function setBearingPhoto(id: string, file: File, who: Who) {
  const up = await uploadPhoto(`bearing-${id}`, file).catch((e) => ({ url: undefined, error: e instanceof Error ? e.message : "That photo couldn't be read" }))
  if (!up.url) return { error: up.error ?? 'Upload failed' }
  const { error } = await supabase.from('bearings').update({ photo_url: up.url, ...by(who) }).eq('id', id)
  return error ? { error: error.message } : { url: up.url }
}

export async function askToBuy(b: Bearing, who: Who) {
  const { item, qty } = buyLine(b)
  const { error } = await supabase.from('wishlist').insert({ item, qty, asked_by: who.userId, asked_by_name: who.name })
  return error ? { error: error.message } : { item, qty }
}
