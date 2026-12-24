import { supabase } from './supabase'

// The workshop PC's file service (SERVER.md step 2): big files live on the PC's own disk and are
// reached from anywhere through a Cloudflare Tunnel at files.steamhub1577.com. A stored path that
// starts with "ws:" is a file there; every other path is still in Supabase Storage. When the PC
// doesn't answer, new files go to Supabase as before, so nothing waits on the workshop.

export const WORKSHOP = (import.meta.env.VITE_WORKSHOP_URL as string | undefined) ?? 'https://files.steamhub1577.com'
export const WS = 'ws:'
/** Cloudflare's free plan refuses request bodies over 100 MB, so one PUT stays under that. */
export const WORKSHOP_MAX_PUT = 95 * 1024 * 1024

export const isWs = (path: string | null | undefined): path is string => !!path && path.startsWith(WS)
const keyOf = (path: string) => path.slice(WS.length)
const enc = (key: string) => key.split('/').map(encodeURIComponent).join('/')

// ---------- Is the PC there ----------

type State = 'unknown' | 'up' | 'down'
let state: State = 'unknown'
let checkedAt = 0
let checking: Promise<boolean> | null = null
const watchers = new Set<() => void>()

function setState(s: State) {
  checkedAt = Date.now()
  if (s === state) return
  state = s
  watchers.forEach((w) => w())
}

/** AbortSignal.timeout, which iPhones on iOS 15 don't have. */
function within(ms: number) {
  const c = new AbortController()
  window.setTimeout(() => c.abort(), ms)
  return c.signal
}

/** Whether the workshop PC answered recently. Asks again after a minute (10 s after a miss). */
export function workshopReady(): Promise<boolean> {
  const fresh = Date.now() - checkedAt < (state === 'up' ? 60_000 : 10_000)
  if (state !== 'unknown' && fresh) return Promise.resolve(state === 'up')
  if (checking) return checking
  checking = (async () => {
    try {
      const r = await fetch(`${WORKSHOP}/health`, { signal: within(4000), cache: 'no-store' })
      const j = r.ok ? await r.json() : null
      setState(j?.ok ? 'up' : 'down')
    } catch {
      setState('down')
    } finally {
      checking = null
    }
    return state === 'up'
  })()
  return checking
}

/** True once the PC has been tried and didn't answer (files there can't be shown right now). */
export const workshopDown = () => state === 'down'
export function onWorkshopChange(fn: () => void) {
  watchers.add(fn)
  return () => {
    watchers.delete(fn)
  }
}

async function token() {
  const { data } = await supabase.auth.getSession()
  const t = data.session?.access_token
  if (!t) throw new Error('Sign in again to save files.')
  return t
}

// ---------- Files ----------

/**
 * Stores a file on the workshop PC and returns its "ws:" path. Uses XHR for the upload progress,
 * which fetch can't report.
 */
export async function putWorkshop(name: string, blob: Blob, onProgress?: (p: number) => void): Promise<string> {
  // Cloudflare's free plan refuses request bodies over 100 MB before they reach the PC.
  if (blob.size > WORKSHOP_MAX_PUT) throw new Error('Too big for the workshop PC link (100 MB).')
  // NTFS ignores case, so "A.mp4" and "a.mp4" would be one file with two different links.
  const key = name.toLowerCase()
  const t = await token()
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('PUT', `${WORKSHOP}/files/${enc(key)}`)
    x.setRequestHeader('Authorization', `Bearer ${t}`)
    x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream')
    if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total)
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`The workshop PC refused the file (${x.status}).`)))
    x.onerror = () => reject(new Error('The workshop PC stopped answering during the upload.'))
    x.ontimeout = x.onerror
    x.send(blob)
  }).catch((e) => {
    setState('down')
    throw e
  })
  return WS + key
}

/** Links that play or download "ws:" files for six hours, keyed by the stored path. */
export async function signWorkshop(paths: string[]): Promise<Record<string, string>> {
  const want = paths.filter(isWs)
  if (!want.length || !(await workshopReady())) return {}
  try {
    const r = await fetch(`${WORKSHOP}/sign`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ keys: want.map(keyOf) }),
      signal: within(8000),
    })
    if (!r.ok) return {}
    const { urls } = (await r.json()) as { urls: Record<string, string> }
    const out: Record<string, string> = {}
    for (const p of want) if (urls[keyOf(p)]) out[p] = WORKSHOP + urls[keyOf(p)]
    return out
  } catch {
    setState('down')
    return {}
  }
}

/**
 * Deletes stored files wherever they are: "ws:" paths on the workshop PC, the rest from the
 * Supabase bucket. A file the PC can't delete right now stays there (harmless, just disk space).
 */
export async function removeStored(bucket: string, paths: (string | null | undefined)[]) {
  const all = paths.filter((p): p is string => !!p)
  const ws = all.filter(isWs)
  const rest = all.filter((p) => !isWs(p))
  for (let i = 0; i < rest.length; i += 100) await supabase.storage.from(bucket).remove(rest.slice(i, i + 100))
  if (!ws.length) return
  try {
    const t = await token()
    await Promise.all(
      ws.map((p) =>
        fetch(`${WORKSHOP}/files/${enc(keyOf(p))}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` }, signal: within(8000) }).catch(() => null),
      ),
    )
  } catch {
    /* signed out: the files stay on the PC */
  }
}
