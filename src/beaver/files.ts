// Pictures, recordings and files on a board. They're kept in the private `boards` storage, in a folder
// per board, so whoever can open the board can open them and nobody else can.
import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { shelf } from './boards'
import { newId, type Kind } from './model'
import type { Store } from './store'

const LIMIT = 25 * 1024 * 1024
const HOUR = 3600
export const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

/** What's going up from this device, shown from the file itself until it's there. */
interface Going {
  url: string
  file: File
  share: number
  why?: string
}
const going = new Map<string, Going>()
const links = new Map<string, { url: string | null; until: number }>()
const heard = new Set<() => void>()
let turn = 0
const tell = () => {
  turn++
  heard.forEach((fn) => fn())
}
const listen = (fn: () => void) => {
  heard.add(fn)
  return () => void heard.delete(fn)
}

let asked: string[] = []
function ask(path: string) {
  if (asked.includes(path)) return
  asked.push(path)
  if (asked.length > 1) return
  setTimeout(async () => {
    const all = asked
    const { data } = await supabase.storage.from('boards').createSignedUrls(all, HOUR)
    asked = asked.filter((p) => !all.includes(p))
    for (const d of data ?? []) if (d.path) links.set(d.path, { url: d.signedUrl || null, until: Date.now() + (d.signedUrl ? HOUR * 1000 : 15_000) })
    tell()
  }, 20)
}
const fresh = (path: string) => (links.get(path)?.until ?? 0) > Date.now() + 60_000

/** A file's address for now, and how its upload is going. */
export function useFile(id: string, path: unknown) {
  useSyncExternalStore(listen, () => turn)
  const p = typeof path === 'string' && path ? path : null
  const ok = p ? fresh(p) : true
  useEffect(() => {
    if (p && !ok) ask(p)
  }, [p, ok])
  const g = going.get(id)
  return { url: g?.url ?? (p ? (links.get(p)?.url ?? null) : null), going: g ?? null }
}
export const downloadUrl = (url: string, name: string) => `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`

export function kindOf(file: File): Kind {
  if (/^image\/(png|jpe?g|webp|gif|avif|svg\+xml)$/.test(file.type)) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('audio/')) return 'audio'
  return 'file'
}

/** At most 2000 pixels, as WebP where the browser can make it: a phone photo is 4 MB, this is about 300 KB. */
async function smaller(file: File): Promise<{ blob: Blob; w: number; h: number }> {
  const img = new Image()
  img.src = URL.createObjectURL(file)
  try {
    await img.decode()
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight))
    const [w, h] = [Math.max(1, Math.round((img.naturalWidth || 600) * k)), Math.max(1, Math.round((img.naturalHeight || 400) * k))]
    // Moving pictures and drawings stay as they are
    if (/gif|svg/.test(file.type) || (k === 1 && file.size < 400_000)) return { blob: file, w, h }
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.getContext('2d')!.drawImage(img, 0, 0, w, h)
    const make = (type: string) => new Promise<Blob | null>((r) => c.toBlob(r, type, 0.85))
    let blob = await make('image/webp')
    if (blob?.type !== 'image/webp') blob = file.type === 'image/png' ? file : await make('image/jpeg')
    return { blob: blob && blob.size < file.size ? blob : file, w, h }
  } finally {
    URL.revokeObjectURL(img.src)
  }
}
const seconds = (url: string) =>
  new Promise<number>((r) => {
    const a = document.createElement('audio')
    a.preload = 'metadata'
    a.onloadedmetadata = () => r(Number.isFinite(a.duration) ? a.duration : 0)
    a.onerror = () => r(0)
    a.src = url
  })

const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'audio/webm': 'webm', 'audio/mp4': 'm4a' }

/** Puts a file on a card. The card shows it at once; the upload goes on behind it. */
export async function putFile(store: Store, id: string, file: File, say: (why: string) => void) {
  const { kind } = store.things.get(id)!
  const g: Going = { url: URL.createObjectURL(file), file, share: 0 }
  going.set(id, g)
  tell()
  const set = (f: Record<string, string | number | null>) => store.change([{ id, kind, f }], true)
  const up = async (blob: Blob, ext: string) => {
    const path = `${store.board}/${newId()}.${ext}`
    const { error } = await supabase.storage.from('boards').upload(path, blob, { contentType: blob.type || 'application/octet-stream', cacheControl: '31536000' })
    if (error) throw new Error(/fetch|network/i.test(error.message) ? 'No connection' : error.message)
    return path
  }
  try {
    let blob: Blob = file
    let poster: Blob | null = null
    if (kind === 'image') {
      const s = await smaller(file).catch(() => {
        throw new Error('This picture can’t be read here')
      })
      blob = s.blob
      set({ rw: s.w, rh: s.h })
    } else if (kind === 'video') {
      const { prepareVideo } = await import('../lib/video')
      const v = await prepareVideo(file, (p) => {
        g.share = p * 0.8
        tell()
      })
      blob = v.video
      poster = v.poster
      set({ secs: Math.round(v.duration) })
      if (v.trimmed) say('That video is long, so only its first 90 seconds were kept.')
    } else if (kind === 'audio' && !store.things.get(id)?.f.secs) set({ secs: Math.round(await seconds(g.url)) })
    if (blob.size > LIMIT) throw new Error(`That file is ${mb(blob.size)}. The limit is 25 MB`)
    set({ name: file.name, size: blob.size, type: blob.type || file.type })
    g.share = Math.max(g.share, 0.3)
    tell()
    // A board made a second ago has to be in the database before it can hold files
    await shelf.cloud?.flush()
    const type = blob.type.split(';')[0]
    const path = await up(blob, EXT[type] ?? (/\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1].toLowerCase() || 'bin'))
    if (poster) set({ poster: await up(poster, 'jpg').catch(() => null) })
    // Shown from the device until the page closes, so it never blinks
    links.set(path, { url: g.url, until: Infinity })
    set({ path })
    going.delete(id)
  } catch (e) {
    g.why = (e as Error).message
    say(`${g.why}. It isn’t on the board for the others yet.`)
  }
  tell()
}
/** A picture that belongs to a card without being the card: a link's preview. */
export async function putPic(store: Store, id: string, blob: Blob) {
  const s = await smaller(new File([blob], 'preview', { type: blob.type }))
  await shelf.cloud?.flush()
  const path = `${store.board}/${newId()}.${EXT[s.blob.type.split(';')[0]] ?? 'bin'}`
  const { error } = await supabase.storage.from('boards').upload(path, s.blob, { contentType: s.blob.type, cacheControl: '31536000' })
  if (error) throw new Error(error.message)
  const t = store.things.get(id)
  if (t && t.f.gone !== true) store.change([{ id, kind: t.kind, f: { pic: path } }], true)
}
export function again(store: Store, id: string, say: (why: string) => void) {
  const g = going.get(id)
  if (g) putFile(store, id, g.file, say)
}

/** Lets someone choose files. */
export function choose(accept: string, many: boolean, got: (files: File[]) => void) {
  const i = document.createElement('input')
  i.type = 'file'
  i.accept = accept
  i.multiple = many
  i.onchange = () => i.files?.length && got([...i.files])
  i.click()
}
