import { drawSolid, fitScale, restTurn, tintOf } from './draw'
import { loadSolid } from './load'

// The small 3D pictures in lists. Made once from the part's solid, then kept on the device, so
// opening a list again doesn't fetch the shapes again.

const CACHE = 'steamhub-solids-1'
/** Bump when the look changes, so old pictures are made again. */
const LOOK = 1
const SIDE = 160
const memory = new Map<string, Promise<string>>()

const store = async () => {
  try {
    return await caches.open(CACHE)
  } catch {
    return null // a private window may not allow it: memory only
  }
}

// One at a time, newest ask first: what's on screen now matters more than what was scrolled past
const queue: (() => Promise<void>)[] = []
let busy = 0
function next() {
  while (busy < 2 && queue.length) {
    busy++
    queue
      .pop()!()
      .finally(() => {
        busy--
        next()
      })
  }
}

export interface Solid {
  geometry_path: string
  material?: string | null
  machine?: string | null
}

export function solidPicture(part: Solid): Promise<string> {
  const [tint, shine] = tintOf(part.material ?? '', part.machine ?? '')
  const key = `/solid/${LOOK}/${encodeURIComponent(part.geometry_path)}?${tint.join('-')}`
  const have = memory.get(key)
  if (have) return have
  const p = (async () => {
    const box = await store()
    const saved = await box?.match(key).catch(() => undefined)
    if (saved) return URL.createObjectURL(await saved.blob())
    return new Promise<string>((ok, no) => {
      queue.push(async () => {
        try {
          const mesh = await loadSolid(part.geometry_path)
          const c = document.createElement('canvas')
          c.width = c.height = SIDE
          const turn = restTurn(mesh)
          if (!drawSolid(c, mesh, { turn, scale: fitScale(mesh, turn, SIDE, SIDE, 0.94), tint, shine })) throw new Error('No 3D here')
          const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
          if (!blob) throw new Error('No picture')
          box?.put(key, new Response(blob)).catch(() => {})
          ok(URL.createObjectURL(blob))
        } catch (e) {
          no(e as Error)
        }
      })
      next()
    })
  })()
  memory.set(key, p)
  p.catch(() => memory.delete(key))
  return p
}

/** Signing out clears them with everything else kept on the device. */
export const forgetPictures = () => {
  memory.clear()
  if ('caches' in window) caches.delete(CACHE).catch(() => {})
}

/** People who asked their phone to save data keep the line pictures; a tap still opens the 3D. */
export const savesData = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData
