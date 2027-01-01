import { useCallback, useEffect, useMemo, useState } from 'react'
import { staying, useLeaving } from './later'
import { supabase } from './supabase'
import { useReloadOnReturn } from './useReturn'
import type { CotsItem } from './cots'

// The COTS shelf (CATALOG.md, phase E): counted bought things that aren't bearings. Every row is a
// catalog item (or a 3D printed pulley, or an old item the admin adds), picked, never typed. Sizes
// for the picker's chips and the drawing are read from the catalog title (`specsOf`).

export type ShelfKind = 'wheel' | 'belt' | 'pulley' | 'sprocket' | 'pinion' | 'gear' | 'motor' | 'maxplanetary' | 'other'

export const SHELF_KINDS: { key: ShelfKind; label: string; one: string }[] = [
  { key: 'wheel', label: 'Wheels', one: 'wheel' },
  { key: 'belt', label: 'Belts', one: 'belt' },
  { key: 'pulley', label: 'Pulleys', one: 'pulley' },
  { key: 'sprocket', label: 'Sprockets', one: 'sprocket' },
  { key: 'pinion', label: 'Pinions', one: 'pinion' },
  { key: 'gear', label: 'Gears', one: 'gear' },
  { key: 'motor', label: 'Motors', one: 'motor' },
  { key: 'maxplanetary', label: 'MAXPlanetary', one: 'MAXPlanetary part' },
  { key: 'other', label: 'Other', one: 'item' },
]
export const kindLabel = (k: ShelfKind) => SHELF_KINDS.find((x) => x.key === k)?.label ?? k

export interface Specs {
  teeth?: number
  /** Belt or pulley width, "9mm", or a wheel's "1\"". */
  width?: string
  /** HTD 5mm, GT2 3mm, RT25, #25, #35. */
  pitch?: string
  bore?: string
  /** Wheel diameter in inches. */
  dia?: number
  durometer?: string
  color?: string
  type?: string
  motor?: string
  ratio?: string
}

export interface ShelfItem {
  id: string
  kind: ShelfKind
  cots_key: string | null
  name: string
  specs: Specs
  printed: boolean
  qty: number
  min_qty: number
  notes: string | null
  updated_by_name: string | null
  updated_at: string
}

// ---------- Reading sizes from a catalog title ----------

const MOTORS: [RegExp, string][] = [
  [/kraken x60/, 'Kraken X60'],
  [/kraken x44/, 'Kraken X44'],
  [/neo vortex|\bvortex\b/, 'NEO Vortex'],
  [/neo 550/, 'NEO 550'],
  [/neo 2\.0/, 'NEO 2.0'],
  [/\bneo\b/, 'NEO'],
  [/minion/, 'Minion'],
  [/falcon 500/, 'Falcon 500'],
  [/\bcim\b/, 'CIM'],
  [/\b775\b/, '775'],
  [/bag motor/, 'BAG'],
]
const ACCESSORY = /pinion|plate|spacer|adapter|mount|bracket|cable|wire|magnet|kit|pack|gear|pulley|cover|shaft|coupler|encoder|riser|block|screw|hardware|fan|cool|bundle|terminal|actuator|servo/

const BORES: [RegExp, string][] = [
  [/splinexl/, 'SplineXL'],
  [/splinexs|splinex\b|spline xs/, 'SplineXS'],
  [/maxspline/, 'MAXSpline'],
  [/kraken spline/, 'Kraken spline'],
  [/falcon (?:spline|bore)/, 'Falcon spline'],
  [/8mm key/, '8mm key'],
  [/\bhxl\b/, 'HXL'],
  [/0\.5" rounded hex|rounded 0\.5" hex|13\.75mm/, '1/2" rounded hex'],
  [/0\.5" hex|0\.5 hex|hex 0\.5"/, '1/2" hex'],
  [/0\.375"? hex|hex 0\.375"/, '3/8" hex'],
  [/5mm hex/, '5mm hex'],
  [/1\.125" bearing|bearing bore/, 'Bearing bore'],
  [/0\.25" round/, '1/4" round'],
  [/0\.875" round/, '7/8" round'],
  [/1\.25" round/, '1-1/4" round'],
  [/8mm round/, '8mm round'],
  [/7mm hex/, '7mm hex'],
  [/nub bore/, 'Nub bore'],
]
const COLORS: [RegExp, string][] = [
  [/\bgreen\b/, 'Green'],
  [/\borange\b/, 'Orange'],
  [/\bblue\b/, 'Blue'],
  [/\bblack\b|\bblk\b/, 'Black'],
  [/\bred\b/, 'Red'],
  [/\bpurple\b/, 'Purple'],
  [/\bwhite\b/, 'White'],
  [/\byellow\b/, 'Yellow'],
  [/\bgr[ae]y\b/, 'Grey'],
]
/** Compliant wheels are remembered by colour; durometer is what the colour means. */
export const DURO_COLOR: Record<string, string> = { '30a': 'Purple', '35a': 'Green', '40a': 'Orange', '45a': 'Red', '50a': 'Blue', '60a': 'Black' }
const WHEEL_TYPES: [RegExp, string][] = [
  [/omni|dualie/, 'Omni'],
  [/mecanum/, 'Mecanum'],
  [/vector(?:ed)? intake/, 'Vectored'],
  [/\bstar\b/, 'Star'],
  [/compliant/, 'Compliant'],
  [/stealth|sushi/, 'Stealth'],
  [/flex wheel|flex\b|squish/, 'Flex'],
  [/colson/, 'Colson'],
  [/traction|higrip|plaction|performance wheel/, 'Traction'],
  [/flywheel/, 'Flywheel'],
  [/intake wheel|roller/, 'Intake'],
]

const pick = <T,>(rules: [RegExp, T][], s: string) => rules.find(([r]) => r.test(s))?.[1]

/** The shelf kind a catalog item belongs to. */
export function kindOfCots(c: Pick<CotsItem, 'category'> & { norm?: string | null; title: string }): ShelfKind {
  const n = (c.norm ?? c.title.toLowerCase()).replace(/no pinion/, '')
  if (/maxplanetary/.test(n)) return 'maxplanetary'
  if (c.category === 'wheels') return 'wheel'
  if (c.category === 'belts' || (c.category === 'motors' && /timing belt/.test(n))) return 'belt'
  if (c.category === 'pulleys' || (c.category === 'motors' && /aluminum (?:htd )?pulley/.test(n))) return 'pulley'
  if (c.category === 'sprockets') return 'sprocket'
  if (/pinion/.test(n) && (c.category === 'gears' || c.category === 'motors')) return 'pinion'
  if (c.category === 'gears' || (c.category === 'motors' && /spur gear/.test(n))) return 'gear'
  if (c.category === 'motors' && pick(MOTORS, n) && !ACCESSORY.test(n)) return 'motor'
  return 'other'
}

/** Sizes read from a catalog item's normalised title (`cots_items.norm`) and its raw title. */
export function specsOf(norm: string, raw = ''): Specs {
  const s: Specs = {}
  const n = ` ${norm} `
  // "15t spline" is the bore. RT25 belts, 25 serie sprockets and AndyMark gears give their teeth without a t
  const teeth = / (\d{1,3})t(?= )/.exec(n.replace(/ 15t spline\w*/g, '')) ?? /rt25 belt .*? width (\d{2,3}) /.exec(n) ?? /gear stock .* pa (\d{1,3}) /.exec(n) ?? /timing belt (?:gate|generic) (\d{2,3}) /.exec(n) ?? /dp gear .* (\d{2,3}) (?:yes |no |am-|$)/.exec(n) ?? /(?:dp pinion gear|serie .*sprocket) .*?(\d{1,2}) (?:black |am-|$)/.exec(n)
  if (teeth) s.teeth = Number(teeth[1])
  const w = /(\d+(?:\.\d+)?)mm wid(?:e|th)|wid(?:e|th) (\d+(?:\.\d+)?)mm|(\d+(?:\.\d+)?)mm width/.exec(n)
  if (w) s.width = `${w[1] ?? w[2] ?? w[3]}mm`
  else {
    const wi = /(\d+(?:\.\d+)?)" wid(?:e|th)|(?:^| )(\d+(?:\.\d+)?)" wd(?= )/.exec(n)
    const htd = /htd.* (9|15|18)mm(?= )/.exec(n)
    if (wi) s.width = `${inch(Number(wi[1] ?? wi[2]))}`
    else if (htd) s.width = `${htd[1]}mm`
  }
  if (/htd/.test(n)) s.pitch = 'HTD 5mm'
  else if (/gt2|2gt/.test(n)) s.pitch = /3mm/.test(n) ? 'GT2 3mm' : 'GT2 2mm'
  else if (/\brt25\b/.test(n)) s.pitch = 'RT25'
  else if (/#25|\b25 serie|25 chain/.test(n)) s.pitch = '#25'
  else if (/#35|\b35 serie|35 chain/.test(n)) s.pitch = '#35'
  s.bore = pick(BORES, n)
  const duro = /(?:^| )(\d{2}a)(?= )/.exec(n)
  if (duro) s.durometer = duro[1].toUpperCase()
  // Flex and squish wheels are black however hard they are
  s.color = pick(COLORS, n) ?? (duro && !/flex|squish|urethane/.test(n) ? DURO_COLOR[duro[1]] : undefined)
  s.type = pick(WHEEL_TYPES, n)
  s.motor = pick(MOTORS, n)
  // A wheel's diameter: an inch size that isn't the bore or the width.
  const cleaned = n.replace(/0\.5" (?:rounded )?hex|0\.375" hex|1\.125" bearing|\d+(?:\.\d+)?" wid(?:e|th)|\d+(?:\.\d+)?" long|\d+(?:\.\d+)?" l(?= )|0\.25" round|0\.875" round/g, ' ')
  const sushi = /sushi .*(?:hex|bore) (1)" /.exec(n)
  const dias = [...cleaned.matchAll(/(\d+(?:\.\d+)?)"/g)].map((m) => Number(m[1])).filter((v) => v >= 1.5 && v <= 8)
  if (sushi) s.dia = 1
  else if (dias.length) s.dia = Math.max(...dias)
  const ratio = /(\d+(?:\.\d+)?)\s*:\s*1/.exec(raw)
  if (ratio) s.ratio = `${ratio[1]}:1`
  for (const k of Object.keys(s) as (keyof Specs)[]) if (s[k] == null) delete s[k]
  return s
}

/** 0.5 -> 1/2", 1.125 -> 1-1/8", 4 -> 4". */
export function inch(v: number): string {
  const whole = Math.floor(v + 1e-6)
  const frac = v - whole
  const F: [number, string][] = [[0.125, '1/8'], [0.25, '1/4'], [0.375, '3/8'], [0.5, '1/2'], [0.625, '5/8'], [0.75, '3/4'], [0.875, '7/8'], [0.3125, '5/16'], [0.1875, '3/16']]
  if (frac < 0.01) return `${whole}"`
  const f = F.find(([x]) => Math.abs(x - frac) < 0.01)
  if (!f) return `${v}"`
  return whole ? `${whole}-${f[1]}"` : `${f[1]}"`
}

/** The few words a shelf row shows under its name. */
export function specsText(kind: ShelfKind, s: Specs): string {
  const parts: (string | undefined)[] =
    kind === 'wheel'
      ? [s.type, s.dia ? inch(s.dia) : undefined, s.width ? `${s.width} wide` : undefined, s.durometer ? `${s.durometer}${s.color ? ` ${s.color.toLowerCase()}` : ''}` : s.color, s.bore]
      : kind === 'belt'
        ? [s.pitch, s.teeth ? `${s.teeth}t` : undefined, s.teeth && s.pitch === 'HTD 5mm' ? `${s.teeth * 5} mm long` : undefined, s.width]
        : kind === 'pulley' || kind === 'sprocket' || kind === 'gear' || kind === 'pinion'
          ? [s.teeth ? `${s.teeth}t` : undefined, s.pitch, s.width, s.bore]
          : kind === 'motor'
            ? [s.motor]
            : [s.ratio, s.bore]
  return parts.filter(Boolean).join(' · ')
}

// ---------- The shelf ----------

export function useShelf() {
  const [all, setItems] = useState<ShelfItem[]>([])
  const leaving = useLeaving()
  const items = useMemo(() => staying(all, leaving), [all, leaving])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('shelf_items').select('*').order('kind').order('name')
    if (data) setItems(data as ShelfItem[])
    setError(error?.message ?? null)
    setLoading(false)
  }, [])
  useReloadOnReturn(reload)
  useEffect(() => {
    reload()
    const ch = supabase
      .channel('shelf')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shelf_items' }, () => reload())
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [reload])
  return { items, setItems, loading, error, reload }
}

export async function shelfChange(id: string, delta: number, reason: 'count' | 'added' | 'arrived' = 'count', extra: { wish?: string } = {}): Promise<string | null> {
  const { error } = await supabase.rpc('shelf_change', { p_shelf: id, p_delta: delta, p_reason: reason, p_wish: extra.wish ?? null })
  return error?.message ?? null
}

/** Put a catalog item on the shelf (or add to its count if it's there). */
export async function addCotsToShelf(c: CotsItem & { norm?: string | null }, qty: number, who: { userId: string; name: string }): Promise<{ id?: string; error?: string }> {
  const { data: have } = await supabase.from('shelf_items').select('id').eq('cots_key', c.key).maybeSingle()
  let id = have?.id as string | undefined
  if (!id) {
    // Search results carry no norm: read it, so the sizes come out the same as from the picker.
    if (c.norm === undefined) {
      const { data: n } = await supabase.from('cots_items').select('norm').eq('key', c.key).maybeSingle()
      c = { ...c, norm: (n?.norm as string | null) ?? null }
    }
    const name = c.variant && !/default title/i.test(c.variant) ? `${c.title}, ${c.variant}` : c.title
    const { data, error } = await supabase
      .from('shelf_items')
      .insert({ kind: kindOfCots(c), cots_key: c.key, name, specs: specsOf(c.norm ?? name.toLowerCase(), `${c.title} ${c.variant ?? ''}`), updated_by: who.userId, updated_by_name: who.name })
      .select('id')
      .single()
    if (error) return { error: error.message }
    id = data.id as string
  }
  if (qty > 0) {
    const err = await shelfChange(id, qty, 'added')
    if (err) return { error: err }
  }
  return { id }
}

/** Every counted catalog item on our shelf. Read whole: the shelf is short, the catalog's list isn't. */
export function useShelfByCots(): Map<string, number> {
  const [map, setMap] = useState<Map<string, number>>(new Map())
  useEffect(() => {
    let live = true
    supabase
      .from('shelf_items')
      .select('cots_key, qty')
      .not('cots_key', 'is', null)
      .then(({ data }) => {
        if (live) setMap(new Map(((data ?? []) as { cots_key: string; qty: number }[]).map((r) => [r.cots_key, r.qty])))
      })
    return () => {
      live = false
    }
  }, [])
  return map
}

/** Shelf counts for catalog keys, for "Have 12 on the shelf". */
export function useShelfCounts(keys: (string | null | undefined)[]): Map<string, number> {
  const want = [...new Set(keys.filter((k): k is string => !!k))].sort().join('|')
  const [map, setMap] = useState<Map<string, number>>(new Map())
  useEffect(() => {
    if (!want) return setMap(new Map())
    let live = true
    supabase
      .from('shelf_items')
      .select('cots_key, qty')
      .in('cots_key', want.split('|'))
      .then(({ data }) => {
        if (live) setMap(new Map(((data ?? []) as { cots_key: string; qty: number }[]).map((r) => [r.cots_key, r.qty])))
      })
    return () => {
      live = false
    }
  }, [want])
  return map
}
