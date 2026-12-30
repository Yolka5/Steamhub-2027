// The title and picture of a web page, for a link on a BeaverBoard board.
//
//   POST { url }   ->  { title, about, site, image: "data:image/..." | null }   or  { error }
//
// Only for signed-in members. It reads public pages only: addresses inside a network are refused, also
// when a page sends it on to one, and everything has a size and a time limit. Nothing is kept here; the
// board keeps the picture with its own files.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { allowed, charset, inside, readPage } from './read.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const PAGE = 600_000
const PICTURE = 2_000_000
const PICTURES = /^image\/(png|jpe?g|webp|gif|avif)$/

async function member(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return false
  const { data } = await db.auth.getUser(token)
  if (!data.user) return false
  const { data: p } = await db.from('profiles').select('banned').eq('id', data.user.id).maybeSingle()
  return !!p && !p.banned
}

/** Whether a name leads to the internet. A name that can't be looked up is refused. */
async function open(u: URL) {
  const got = await Promise.allSettled([Deno.resolveDns(u.hostname, 'A'), Deno.resolveDns(u.hostname, 'AAAA')])
  const all = got.flatMap((g) => (g.status === 'fulfilled' ? g.value : []))
  return all.length > 0 && !all.some(inside)
}

async function read(address: string, accept: string, most: number, signal: AbortSignal) {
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
const data = (type: string, b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return `data:${type};base64,${btoa(s)}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  if (!(await member(req))) return json({ error: 'Sign in first' }, 401)
  const { url } = await req.json().catch(() => ({}))
  if (typeof url !== 'string' || url.length > 2000) return json({ error: 'No address' }, 400)
  const signal = AbortSignal.timeout(9000)
  try {
    const page = await read(url, 'text/html,application/xhtml+xml', PAGE, signal)
    if (!page) return json({ error: 'That page can’t be read' })
    const kind = page.type.split(';')[0].trim()
    if (PICTURES.test(kind)) return json({ title: '', about: '', site: '', image: page.over ? null : data(kind, page.bytes) })
    if (!/html/.test(kind)) return json({ title: '', about: '', site: '', image: null })
    const start = new TextDecoder().decode(page.bytes.subarray(0, 2000))
    let text: string
    try {
      text = new TextDecoder(charset(page.type, start)).decode(page.bytes)
    } catch {
      text = new TextDecoder().decode(page.bytes)
    }
    const got = readPage(text, page.url)
    const pic = got.image ? await read(got.image, 'image/*', PICTURE, signal).catch(() => null) : null
    const type = pic?.type.split(';')[0].trim() ?? ''
    return json({ ...got, image: pic && !pic.over && PICTURES.test(type) ? data(type, pic.bytes) : null })
  } catch {
    return json({ error: 'That page can’t be read' })
  }
})
