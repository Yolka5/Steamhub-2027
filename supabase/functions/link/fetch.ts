// Reading a public address safely, for link previews and for pictures Claude puts on a board (mcp).
import { allowed, inside } from './read.ts'

/** Whether a name leads to the internet. A name that can't be looked up is refused. */
async function open(u: URL) {
  const got = await Promise.allSettled([Deno.resolveDns(u.hostname, 'A'), Deno.resolveDns(u.hostname, 'AAAA')])
  const all = got.flatMap((g) => (g.status === 'fulfilled' ? g.value : []))
  return all.length > 0 && !all.some(inside)
}

export interface Got { bytes: Uint8Array; over: boolean; type: string; url: string }
/** At most `most` bytes of a page or a picture, or null when it can't be read. Each step of a redirect is checked. */
export async function read(address: string, accept: string, most: number, signal: AbortSignal): Promise<Got | null> {
  let u = allowed(address)
  for (let hop = 0; u && hop < 5; hop++) {
    if (!(await open(u))) return null
    const r = await fetch(u, { redirect: 'manual', signal, headers: { Accept: accept, 'Accept-Language': 'en', 'User-Agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)' } })
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel()
      u = allowed(r.headers.get('location') ?? '', u.href)
      continue
    }
    if (!r.ok || !r.body) {
      await r.body?.cancel()
      return null
    }
    const parts: Uint8Array[] = []
    let size = 0
    const reader = r.body.getReader()
    while (size <= most) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
      size += value.length
    }
    if (size > most) await reader.cancel()
    const bytes = new Uint8Array(size)
    let at = 0
    for (const p of parts) {
      bytes.set(p, at)
      at += p.length
    }
    return { bytes, over: size > most, type: (r.headers.get('content-type') ?? '').toLowerCase(), url: u.href }
  }
  return null
}
