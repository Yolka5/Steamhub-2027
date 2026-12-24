import { download } from '../mfg'
import type { Mesh } from './mesh'

// The part's solid, from the geometry file every upload already saves. Kept for the last parts
// looked at; a list shows small pictures of them (pictures.ts), so it doesn't hold them all.

const KEEP = 24
const kept = new Map<string, Promise<Mesh>>()

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { ok: (m: Mesh) => void; no: (e: Error) => void }>()

function build(blob: Blob): Promise<Mesh> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; mesh?: Mesh; error?: string }>) => {
      const w = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if (e.data.mesh) w?.ok(e.data.mesh)
      else w?.no(new Error(e.data.error))
    }
    worker.onerror = () => {
      // The worker itself failed to start: everyone waiting hears about it, and the next ask tries again
      for (const w of waiting.values()) w.no(new Error("This device couldn't build the 3D view"))
      waiting.clear()
      worker?.terminate()
      worker = null
    }
  }
  return new Promise((ok, no) => {
    waiting.set(++seq, { ok, no })
    worker!.postMessage({ id: seq, blob })
  })
}

export function loadSolid(path: string): Promise<Mesh> {
  const have = kept.get(path)
  if (have) {
    // Newest last, so the least recently used goes first
    kept.delete(path)
    kept.set(path, have)
    return have
  }
  const p = download('parts', path).then(build)
  kept.set(path, p)
  p.catch(() => kept.delete(path))
  for (const old of kept.keys()) {
    if (kept.size <= KEEP) break
    kept.delete(old)
  }
  return p
}
