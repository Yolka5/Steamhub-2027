// The title and picture of a web page, for a link on a BeaverBoard board.
//
//   POST { url }   ->  { title, about, site, image: "data:image/..." | null }   or  { error }
//
// Only for signed-in members. It reads public pages only: addresses inside a network are refused, also
// when a page sends it on to one, and everything has a size and a time limit. Nothing is kept here; the
// board keeps the picture with its own files.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { read } from './fetch.ts'
import { charset, readPage } from './read.ts'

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
