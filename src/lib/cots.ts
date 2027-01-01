import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// The vendors' catalog (CATALOG.md, phase C). `catalog-sync` reads the FRC stores every week into
// `cots_items`; `cots_search` finds items by any words of SKU, vendor, title and variant.
// Prices are stored in USD; NIS is shown with the Bank of Israel rate, read every workday.

export interface CotsItem {
  key: string
  vendor: string
  sku: string | null
  title: string
  variant: string | null
  category: string
  price_usd: number | null
  price_from: boolean
  image: string | null
  url: string | null
  available: boolean | null
  discontinued: boolean
  hidden: string | null
  gone_at: string | null
  /** When the store was last read: `available` is as of then. */
  seen_at: string
}

export const COTS_COLS = 'key, vendor, sku, title, variant, category, price_usd, price_from, image, url, available, discontinued, hidden, gone_at, seen_at'

/** The categories in the order the catalog page lists them, with the words people use. */
export const COTS_CATEGORIES: { key: string; label: string }[] = [
  { key: 'wheels', label: 'Wheels' },
  { key: 'pulleys', label: 'Pulleys' },
  { key: 'belts', label: 'Belts' },
  { key: 'sprockets', label: 'Sprockets' },
  { key: 'chain', label: 'Chain' },
  { key: 'gears', label: 'Gears' },
  { key: 'bearings', label: 'Bearings' },
  { key: 'hubs & spacers', label: 'Hubs and spacers' },
  { key: 'shafts', label: 'Shafts' },
  { key: 'motors', label: 'Motors' },
  { key: 'gearboxes', label: 'Gearboxes' },
  { key: 'swerve', label: 'Swerve' },
  { key: 'mechanisms', label: 'Mechanisms' },
  { key: 'structure', label: 'Structure' },
  { key: 'hardware', label: 'Hardware' },
  { key: 'electronics', label: 'Electronics' },
  { key: 'wiring', label: 'Wiring' },
  { key: 'sensors', label: 'Sensors' },
  { key: 'vision', label: 'Vision' },
  { key: 'pneumatics', label: 'Pneumatics' },
  { key: 'bumpers', label: 'Bumpers' },
  { key: 'tools', label: 'Tools' },
  { key: 'other', label: 'Other' },
]
export const catLabel = (k: string) => COTS_CATEGORIES.find((c) => c.key === k)?.label ?? k

/** Empty words list everything (by name), `off` items in. */
export async function searchCots(q: string, opts: { lim?: number; cat?: string | null; hidden?: boolean; off?: number } = {}): Promise<{ items: CotsItem[]; error: string | null }> {
  const { data, error } = await supabase.rpc('cots_search', { q, lim: opts.lim ?? 30, cat: opts.cat ?? null, include_hidden: opts.hidden ?? false, off: opts.off ?? 0 })
  return { items: (data ?? []) as CotsItem[], error: error?.message ?? null }
}

export async function getCots(key: string): Promise<CotsItem | null> {
  const { data } = await supabase.from('cots_items').select(COTS_COLS).eq('key', key).maybeSingle()
  return (data as CotsItem | null) ?? null
}

/** "WCP-0991 · 18T HTD pulley, 9 mm wide": the name people read. */
export const cotsName = (c: Pick<CotsItem, 'title' | 'variant'>) => (c.variant && !/default title/i.test(c.variant) ? `${c.title}, ${c.variant}` : c.title)

/** Shopify pictures can be asked for at a size; others come as they are. */
export function cotsImage(url: string | null, width = 160): string | null {
  if (!url) return null
  if (/cdn\.shopify\.com|\/cdn\/shop\//.test(url)) return url + (url.includes('?') ? '&' : '?') + `width=${width}`
  // REV (BigCommerce) keeps every size under /stencil/WxH/.
  if (url.includes('/stencil/')) return url.replace(/\/stencil\/\d+x\d+\//, `/stencil/${width * 2}x${width * 2}/`)
  return url
}

// ---------- Money ----------

let rate: number | null = null
let rateDay: string | null = null
let ratePromise: Promise<void> | null = null

function loadRate() {
  ratePromise ??= (async () => {
    const { data } = await supabase.from('fx_rates').select('day, usd_ils').order('day', { ascending: false }).limit(1).maybeSingle()
    if (data) {
      rate = Number(data.usd_ils)
      rateDay = data.day as string
    }
  })()
  return ratePromise
}

/** The latest Bank of Israel dollar rate (null until it loads, or if none was read yet). */
export function useUsdRate(): { rate: number | null; day: string | null } {
  const [, tick] = useState(0)
  useEffect(() => {
    if (rate == null) loadRate().then(() => tick((n) => n + 1))
  }, [])
  return { rate, day: rateDay }
}

const usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
const ilsFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export const usd = (n: number) => usdFmt.format(n).replace(/\.00$/, '')
// The ₪ is drawn from Heebo (the 'Shekel' face in fonts.css): Instrument Sans has none.
export const ils = (n: number) => `₪${ilsFmt.format(Math.round(n))}`

/** "$12.99 · ₪43", or "from $12.99 · ₪43". */
export function priceText(usdPrice: number | null | undefined, r: number | null, from = false): string {
  if (usdPrice == null) return ''
  const both = r ? `${usd(usdPrice)} · ${ils(usdPrice * r)}` : usd(usdPrice)
  return from ? `from ${both}` : both
}

// ---------- Bought parts matched to the catalog (phase D) ----------

/** The guess on a bought part, waiting for a person to confirm. */
export interface CotsGuess {
  key: string | null
  by: 'memory' | 'name' | 'claude' | 'person'
  /** 0 to 1. 0.85 and up counts as sure. */
  sure: number
  why?: string
  /** The CAD name the guess was made for: a renamed part gets a new guess. */
  for: string
  /** A person said it's right. */
  ok?: boolean
  /** A person said it isn't in the catalog. */
  none?: boolean
  alts?: string[]
}

export const SURE = 0.85

/** Bought parts that still wait for a person: no item yet, and nobody said "not in the catalog". */
export const needsConfirm = (p: { machine: string; status: string; cots_key?: string | null; cots_guess?: CotsGuess | null }) =>
  p.machine === 'Bought' && p.status !== 'cancelled' && !p.cots_key && !p.cots_guess?.none

/** The catalog rows for a set of keys, kept while the page is open. */
const known = new Map<string, CotsItem>()
export function useCotsItems(keys: (string | null | undefined)[]): Map<string, CotsItem> {
  const want = [...new Set(keys.filter((k): k is string => !!k))].sort()
  const sig = want.join('|')
  const [, tick] = useState(0)
  useEffect(() => {
    const missing = want.filter((k) => !known.has(k))
    if (!missing.length) return
    let live = true
    ;(async () => {
      for (let i = 0; i < missing.length; i += 100) {
        const { data } = await supabase.from('cots_items').select(COTS_COLS).in('key', missing.slice(i, i + 100))
        for (const c of (data ?? []) as CotsItem[]) known.set(c.key, c)
      }
      if (live) tick((n) => n + 1)
    })()
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])
  return new Map(want.filter((k) => known.has(k)).map((k) => [k, known.get(k)!]))
}

export async function confirmCots(partId: string, key: string | null): Promise<string | null> {
  const { error } = await supabase.rpc('cots_confirm', { p_part: partId, p_key: key })
  return error?.message ?? null
}
