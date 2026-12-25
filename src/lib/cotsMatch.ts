import { matchCotsPart, svgToPng } from './claude'
import { supabase } from './supabase'
import { partThumb } from './thumb'

// Guessing which catalog item each bought part of a subsystem is (CATALOG.md, phase D).
// The database does team memory and the name's numbers (cots_guess_sub); Claude looks at what's
// still unsure, with a picture of the part's shape. Runs after an upload and when the page opens,
// and costs nothing when every bought part already has a guess.

const running = new Set<string>()

export async function guessBought(subId: string, onProgress?: (done: number, total: number) => void): Promise<{ asked: number; error?: string }> {
  if (running.has(subId)) return { asked: 0 }
  running.add(subId)
  try {
    const { data, error } = await supabase.rpc('cots_guess_sub', { p_sub: subId })
    if (error) return { asked: 0, error: error.message }
    const todo = ((data ?? []) as { part_id: string }[]).map((r) => r.part_id).slice(0, 60)
    if (!todo.length) return { asked: 0 }
    const { data: parts } = await supabase.from('parts').select('id, name, geometry_path').in('id', todo)
    const queue = [...((parts ?? []) as { id: string; name: string; geometry_path: string | null }[])]
    let done = 0
    let stop: string | undefined
    onProgress?.(0, queue.length)
    const next = async () => {
      for (;;) {
        const p = queue.shift()
        if (!p || stop) return
        let image: string | undefined
        try {
          const svg = p.geometry_path ? await partThumb(p.geometry_path, p.name) : null
          if (svg) image = await svgToPng(svg, 600)
        } catch {
          // No picture: Claude still has the name and the size.
        }
        const res = await matchCotsPart(p.id, image)
        if (res.error && /connected|usage|plan|token|refused|task|Sign in|reach Claude|No connection|didn't finish/.test(res.error)) stop = res.error
        onProgress?.(++done, done + queue.length)
      }
    }
    // Eight at a time: the chat takes that many bought parts in one go.
    await Promise.all(Array.from({ length: 8 }, next))
    return { asked: done, error: stop }
  } finally {
    running.delete(subId)
  }
}
