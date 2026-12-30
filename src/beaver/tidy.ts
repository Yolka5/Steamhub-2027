// Files nobody can reach any more: their card was deleted, or got another file, over 30 days ago. Until
// then the board's History can bring a card back whole. Runs at most once a day on a device, quietly.
import { supabase } from '../lib/supabase'
import type { Store } from './store'

const DAY = 86_400_000
const KEEP = 30 * DAY
const PLACES = ['path', 'poster', 'pic']

export async function tidy(store: Store) {
  const key = `beaverboard.tidy.${store.board}`
  try {
    if (Date.now() - Number(localStorage.getItem(key) ?? 0) < DAY) return
    localStorage.setItem(key, String(Date.now()))
  } catch {
    return
  }
  const old: string[] = []
  for (let from = 0; ; from += 100) {
    const { data, error } = await supabase.storage.from('boards').list(store.board, { limit: 100, offset: from, sortBy: { column: 'name', order: 'asc' } })
    if (error || !data) return
    for (const o of data) if (o.id && Date.parse(o.created_at ?? '') < Date.now() - KEEP) old.push(`${store.board}/${o.name}`)
    if (data.length < 100) break
  }
  if (!old.length) return
  // What's on the board now, or was deleted lately
  const used = new Set<unknown>()
  for (const t of store.things.values()) if (t.f.gone !== true || parseInt(t.s.gone, 36) > Date.now() - KEEP) for (const p of PLACES) used.add(t.f[p])
  let spare = old.filter((p) => !used.has(p))
  if (!spare.length) return
  // A card that got another file lately still has the one before in its history
  const since = new Date(Date.now() - KEEP).toISOString()
  const { data: late, error } = await supabase.from('bb_log').select('thing, f').eq('board', store.board).gte('at', since).order('n', { ascending: false }).limit(1000)
  if (error || !late || late.length === 1000) return
  const changed = [...new Set((late as { thing: string; f: Record<string, unknown> }[]).filter((l) => PLACES.some((p) => p in l.f)).map((l) => l.thing))]
  if (changed.length) {
    if (changed.length > 200) return
    const { data: all, error: no } = await supabase.from('bb_log').select('f').eq('board', store.board).in('thing', changed).limit(1000)
    if (no || !all || all.length === 1000) return
    for (const l of all as { f: Record<string, unknown> }[]) for (const p of PLACES) used.add(l.f[p])
    spare = spare.filter((p) => !used.has(p))
  }
  for (let i = 0; i < spare.length; i += 100) await supabase.storage.from('boards').remove(spare.slice(i, i + 100))
}
