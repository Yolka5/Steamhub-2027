import { useEffect, useMemo, useState } from 'react'
import { MATERIAL_KINDS, materialText, readMaterial, type MaterialKind, type MaterialPick } from './mfg'
import { supabase } from './supabase'

// Part materials the team grows (CATALOG.md, phase A). The built-in kinds live in code (MATERIAL_KINDS);
// `part_materials` adds new names ("Foam", "Bumper"), extra thicknesses ("Wood · 25 mm") and hides
// kinds the team doesn't use. Anyone adds by typing in the material picker; admins and mentors rename,
// merge and hide on the People page.

export interface TeamMaterial {
  id: string
  name: string
  thick: number[]
  hidden: boolean
  added_by_name: string | null
  created_at: string
}

// One list for the whole app, kept live by realtime, so every picker shows a new material at once.
let rows: TeamMaterial[] = []
let loaded = false
let asking = false
const listeners = new Set<(r: TeamMaterial[]) => void>()
let channel: ReturnType<typeof supabase.channel> | null = null

const tell = () => listeners.forEach((f) => f(rows))

async function load() {
  const { data } = await supabase.from('part_materials').select('id, name, thick, hidden, added_by_name, created_at').order('name')
  if (data) {
    rows = (data as TeamMaterial[]).map((r) => ({ ...r, thick: (r.thick ?? []).map(Number) }))
    loaded = true
    tell()
  }
}

export function useTeamMaterials(): { list: TeamMaterial[]; loaded: boolean; reload: () => Promise<void> } {
  const [list, setList] = useState(rows)
  const [ok, setOk] = useState(loaded)
  useEffect(() => {
    const f = (r: TeamMaterial[]) => {
      setList(r)
      setOk(true)
    }
    listeners.add(f)
    // Once for the whole page, not once per row: a full subsystem asked the server 270 times.
    if (listeners.size === 1 || (!loaded && !asking)) {
      asking = true
      load().finally(() => (asking = false))
    } else if (loaded) f(rows)
    if (!channel)
      channel = supabase
        .channel('part-materials')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'part_materials' }, () => load())
        .subscribe()
    return () => {
      listeners.delete(f)
    }
  }, [])
  return { list, loaded: ok, reload: load }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** For ilike: a name with % or _ in it matches only itself. */
const exact = (name: string) => name.trim().replace(/[\\%_]/g, (c) => `\\${c}`)
const sortNum = (xs: number[]) => [...new Set(xs.map(Number))].filter((x) => x > 0).sort((a, b) => a - b)

/** Built-in kinds with the team's extra thicknesses, minus hidden ones, then the team's own kinds. */
export function teamKinds(team: TeamMaterial[]): MaterialKind[] {
  const out: MaterialKind[] = []
  for (const k of MATERIAL_KINDS) {
    const row = team.find((t) => same(t.name, k.name))
    if (row?.hidden) continue
    out.push(row && k.shapes.includes('Plate') ? { ...k, thick: sortNum([...k.thick, ...row.thick]) } : k)
  }
  for (const t of team)
    if (!t.hidden && !MATERIAL_KINDS.some((k) => same(k.name, t.name))) out.push({ name: t.name, shapes: ['Plate'], thick: sortNum(t.thick), custom: true })
  return out
}

export function useMaterialKinds() {
  const { list } = useTeamMaterials()
  return useMemo(() => teamKinds(list), [list])
}

// ---------- Tidy typing ----------

const ALIASES: [RegExp, string][] = [
  [/^(al|alu|alum|aluminum|aluminium|alluminum|aluminium alloy)$/, 'Aluminum'],
  [/^(poly|polly|polycarb|polycarbonate|lexan|pc|makrolon)$/, 'Polycarb'],
  [/^(wood|woods|plywood|ply|mdf|birch|timber)$/, 'Wood'],
  [/^(steel|st|stainless|stainless steel|ss)$/, 'Steel'],
  [/^(delrin|pom|acetal)$/, 'Delrin'],
  [/^(hdpe|pe)$/, 'HDPE'],
  [/^(pla|pla\+|pla plus)$/, 'PLA'],
  [/^(petg|pet-g)$/, 'PETG'],
  [/^(pa-?cf|pacf|pa cf|nylon-?cf|nylon cf|cf nylon|carbon nylon)$/, 'PA-CF'],
  [/^(tpu|flex)$/, 'TPU'],
]

const SHAPES: [RegExp, string][] = [
  [/\b(box tube|square tube|rect(angle|angular)? tube|tube|tubing|pipe)\b/, 'Tube'],
  [/\b(profile|extrusion|80\/20|8020)\b/, 'Profile'],
  [/\b(block|billet|stock block)\b/, 'Block'],
  [/\b(round|rod|round bar|bar)\b/, 'Round'],
  [/\b(hex|hex bar|hex shaft)\b/, 'Hex'],
  [/\b(plate|sheet)\b/, 'Plate'],
]

export interface Tidy {
  /** What gets saved: "Wood · 18 mm", "Foam", "Aluminum tube". */
  text: string
  /** The material's name ("Wood", "Foam"). */
  kind: string
  /** A name nobody has used yet: saving it adds it for everyone. */
  isNew: boolean
  /** A thickness this material hasn't had before: saving it adds the chip for everyone. */
  newThick: boolean
  changed: boolean
}

/**
 * Turns what someone typed into the team's way of writing it: "wood18" and "Wood 18mm" become
 * "Wood · 18 mm", "alu 5" becomes "Aluminum 6061 · 5 mm", "foam 25" becomes "Foam · 25 mm".
 * Null when there's nothing to read.
 */
export function tidyMaterial(raw: string, kinds: MaterialKind[]): Tidy | null {
  const input = raw.trim()
  if (!input) return null
  let s = input
    .toLowerCase()
    .replace(/·/g, ' ')
    .replace(/(\d),(\d)/g, '$1.$2')
    // "wood18" → "wood 18", "18mm" → "18 mm"
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()

  let alloy: string | null = null
  s = s.replace(/\b(6061|5052|7075|6063)(-?t ?\d+)?\b/, (_, a: string) => {
    alloy = a
    return ' '
  })

  let t: number | null = null
  s = s.replace(/\b(\d+(?:\.\d+)?)\s*(mm)?\s*$/, (_, n: string) => {
    const v = Number(n)
    if (v > 0 && v < 300) t = v
    return ' '
  })
  // A thickness written with mm in the middle ("wood 18mm thick")
  if (t == null)
    s = s.replace(/\b(\d+(?:\.\d+)?)\s*mm\b/, (_, n: string) => {
      const v = Number(n)
      if (v > 0 && v < 300) t = v
      return ' '
    })

  let shape: string | null = null
  for (const [re, name] of SHAPES)
    if (re.test(s)) {
      shape = name
      s = s.replace(re, ' ')
      break
    }
  s = s.replace(/\b(thick|thickness|mm)\b/g, ' ').replace(/[^a-z0-9+/ -]/g, ' ').replace(/\s+/g, ' ').trim()

  // The material's name: an alias, a known kind (the team's too), or a new one written tidily.
  let kindName: string | null = null
  for (const [re, name] of ALIASES) if (re.test(s)) kindName = name
  // Only a number or a shape was typed: not a material on its own.
  if (!kindName && !s) return null
  const known = kinds.find((k) => same(k.name, kindName ?? s))
  const name = known?.name ?? kindName ?? s.charAt(0).toUpperCase() + s.slice(1)
  const kind: MaterialKind = known ?? MATERIAL_KINDS.find((k) => k.name === name) ?? { name, shapes: ['Plate'], thick: [], custom: true }
  const isNew = !kinds.some((k) => same(k.name, kind.name)) && !MATERIAL_KINDS.some((k) => same(k.name, kind.name))

  const pick: MaterialPick = { kind: kind.name, alloy: null, shape: null, t: null }
  if (kind.custom) pick.t = t
  else if (kind.shapes.length) {
    if (shape && shape !== 'Plate' && kind.shapes.includes(shape)) pick.shape = shape
    else if (t != null && kind.shapes.includes('Plate')) {
      pick.shape = 'Plate'
      pick.t = t
      if (kind.alloys) pick.alloy = alloy && kind.alloys.includes(alloy) ? alloy : kind.alloys[0]
    }
  }
  const text = materialText(pick, isNew ? [...kinds, kind] : kinds) ?? kind.name
  const newThick = pick.t != null && !kind.thick.some((x) => Math.abs(x - pick.t!) < 0.001)
  return { text, kind: kind.name, isNew, newThick, changed: text !== input }
}

/**
 * After someone saves a material: a new name, or a thickness the chips don't have yet, is added
 * to the team's list so the next person finds it. Built-in names with built-in thicknesses add nothing.
 */
export async function rememberMaterial(text: string, kinds: MaterialKind[], who: { userId: string; name: string } | null) {
  const tidy = tidyMaterial(text, kinds)
  if (!tidy) return
  const p = readMaterial(tidy.text, tidy.isNew ? [...kinds, { name: tidy.kind, shapes: ['Plate'], thick: [], custom: true }] : kinds)
  const builtIn = MATERIAL_KINDS.find((k) => same(k.name, tidy.kind))
  const addT = p.t != null && !(builtIn?.thick ?? []).some((x) => Math.abs(x - p.t!) < 0.001) ? p.t : null
  if (builtIn && addT == null) return
  const { data: row } = await supabase.from('part_materials').select('id, thick').ilike('name', exact(tidy.kind)).maybeSingle()
  if (row) {
    const thick = (row.thick ?? []).map(Number)
    if (addT == null || thick.some((x: number) => Math.abs(x - addT) < 0.001)) return
    await supabase.from('part_materials').update({ thick: sortNum([...thick, addT]) }).eq('id', row.id)
  } else {
    await supabase.from('part_materials').insert({ name: tidy.kind, thick: addT != null ? [addT] : [], added_by: who?.userId ?? null, added_by_name: who?.name ?? null })
  }
}

// ---------- Admin ----------

export async function renameMaterial(from: string, to: string): Promise<{ n?: number; error?: string }> {
  const { data, error } = await supabase.rpc('rename_part_material', { src: from, dst: to })
  return error ? { error: error.message } : { n: Number(data ?? 0) }
}

/** Hides a material from the picker (built-in or the team's). Parts that use it keep it. */
export async function setMaterialHidden(name: string, hidden: boolean) {
  const { data: row } = await supabase.from('part_materials').select('id').ilike('name', exact(name)).maybeSingle()
  if (row) return supabase.from('part_materials').update({ hidden }).eq('id', row.id)
  return supabase.from('part_materials').insert({ name, hidden })
}

