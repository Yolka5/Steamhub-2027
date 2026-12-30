// Boards from somewhere else. Milanote exports a board as Markdown, Word, text, PDF or a zip with its pictures.
// Headings become columns, checkboxes a to-do, a line that is only an address a link, pictures pictures.
import { startOf } from './add'
import { kindOf, putFile } from './files'
import { playerOf, webUrl } from './links'
import { newId, type Fields, type Kind } from './model'
import { preview } from './preview'
import type { Store } from './store'

export type Piece =
  | { t: 'head'; text: string; level: number }
  | { t: 'text' | 'item'; text: string }
  | { t: 'todo'; text: string; done: boolean }
  | { t: 'image'; src: string; text: string }
  | { t: 'link'; url: string; text: string }

const bare = (s: string) => s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_, a, b) => (a && a !== b ? `${a} (${b})` : b)).replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|\W)[*_](\S.*?)[*_](?=\W|$)/g, '$1$2').replace(/`([^`]+)`/g, '$1').replace(/\\([\\`*_{}[\]()#+.!-])/g, '$1').trim()

export function readMarkdown(md: string): Piece[] {
  const out: Piece[] = []
  let run: string[] = []
  const end = () => {
    const text = bare(run.join('\n'))
    run = []
    if (text) out.push({ t: 'text', text })
  }
  const put = (p: Piece) => {
    end()
    out.push(p)
  }
  let code = false
  for (const raw of md.replace(/\r/g, '').split('\n')) {
    const l = raw.trim()
    if (/^```/.test(l)) {
      code = !code
      if (!code) end()
      continue
    }
    if (code) {
      run.push(raw)
      continue
    }
    const image = /^!\[([^\]]*)\]\(<?([^)>]+?)>?(?:\s+"[^"]*")?\)$/.exec(l)
    const link = /^(?:[-*+]\s+)?\[([^\]]*)\]\((\S+?)\)$/.exec(l)
    const head = /^(#{1,6})\s+(.+?)\s*#*$/.exec(l)
    const box = /^(?:[-*+]\s+)?\[([ xX]?)\]\s+(.*)$/.exec(l) ?? /^(?:[-*+]\s+)?([☐☑☒✓✔])\s*(.*)$/.exec(l)
    const item = /^(?:[-*+•]|\d+[.)])\s+(.+)$/.exec(l)
    if (!l || /^([-*_])(\s*\1){2,}$/.test(l)) end()
    else if (head) put({ t: 'head', level: head[1].length, text: bare(head[2]) })
    else if (image) put({ t: 'image', text: image[1], src: image[2] })
    else if (box) put({ t: 'todo', done: /[xX☑☒✓✔]/.test(box[1]), text: bare(box[2]) })
    else if (link && webUrl(link[2])) put({ t: 'link', url: webUrl(link[2])!, text: link[1] })
    else if (/^<?https?:\/\/\S+>?$/.test(l) && webUrl(l.replace(/[<>]/g, ''))) put({ t: 'link', url: webUrl(l.replace(/[<>]/g, ''))!, text: '' })
    else if (item) put({ t: 'item', text: bare(item[1]) })
    else run.push(l.replace(/^>\s?/, ''))
  }
  end()
  return out
}

/** A Word file, by way of its structure. Its pictures come along as files. */
async function readWord(data: ArrayBuffer): Promise<{ pieces: Piece[]; files: Map<string, File> }> {
  const mammoth = (await import('mammoth/mammoth.browser.js')).default
  const { value } = await mammoth.convertToHtml({ arrayBuffer: data })
  const files = new Map<string, File>()
  const pieces: Piece[] = []
  const body = new DOMParser().parseFromString(value, 'text/html').body
  const text = (e: Element) => (e.textContent ?? '').replace(/[ \t\n]+/g, ' ').trim()
  for (const e of body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, img')) {
    if (e.tagName === 'IMG') {
      const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(e.getAttribute('src') ?? '')
      if (!m) continue
      const name = `picture-${files.size + 1}.${m[1].split('/')[1].replace('jpeg', 'jpg')}`
      files.set(name, new File([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], name, { type: m[1] }))
      pieces.push({ t: 'image', src: name, text: '' })
      continue
    }
    const s = text(e)
    if (!s || (e.tagName === 'P' && e.closest('li, h1, h2, h3'))) continue
    const url = webUrl(e.querySelector('a')?.getAttribute('href'))
    const box = /^([☐☑☒✓✔])\s*(.*)$/.exec(s)
    if (/^H/.test(e.tagName)) pieces.push({ t: 'head', level: Number(e.tagName[1]), text: s })
    else if (box) pieces.push({ t: 'todo', done: box[1] !== '☐', text: box[2] })
    else if (url && text(e.querySelector('a')!) === s) pieces.push({ t: 'link', url, text: s === url ? '' : s })
    else if (e.tagName === 'LI') pieces.push({ t: 'item', text: s })
    else pieces.push({ t: 'text', text: s })
  }
  return { pieces, files }
}

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain' }
const MOST = 200 * 1024 * 1024

/** The files in a zip, read here so nothing leaves the device. */
export async function unzip(file: Blob): Promise<File[]> {
  const b = new DataView(await file.arrayBuffer())
  let e = b.byteLength - 22
  while (e >= 0 && b.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new Error('That zip file can’t be read')
  const out: File[] = []
  let at = b.getUint32(e + 16, true)
  let total = 0
  for (let i = 0, n = Math.min(b.getUint16(e + 10, true), 2000); i < n; i++) {
    if (b.getUint32(at, true) !== 0x02014b50) break
    const [how, packed, size, nameLen, extra, note, from] = [b.getUint16(at + 10, true), b.getUint32(at + 20, true), b.getUint32(at + 24, true), b.getUint16(at + 28, true), b.getUint16(at + 30, true), b.getUint16(at + 32, true), b.getUint32(at + 42, true)]
    const path = new TextDecoder().decode(new Uint8Array(b.buffer, at + 46, nameLen))
    at += 46 + nameLen + extra + note
    const name = path.split('/').pop()!
    if (!name || name.startsWith('.') || path.startsWith('__MACOSX')) continue
    total += size
    if (total > MOST) throw new Error('That zip file is too big. Import it in parts.')
    const start = from + 30 + b.getUint16(from + 26, true) + b.getUint16(from + 28, true)
    const part = new Blob([new Uint8Array(b.buffer, start, packed)])
    if (how !== 0 && how !== 8) continue
    // Stops at the size it says, so a small file can't unpack into a huge one
    const chunks: Uint8Array<ArrayBuffer>[] = []
    let got = 0
    const reader = (how === 8 ? part.stream().pipeThrough(new DecompressionStream('deflate-raw')) : part.stream()).getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      got += value.byteLength
      if (got > size) {
        await reader.cancel()
        throw new Error('That zip file can’t be read')
      }
      chunks.push(value as Uint8Array<ArrayBuffer>)
    }
    out.push(new File(chunks, name, { type: TYPES[name.split('.').pop()!.toLowerCase()] ?? '' }))
  }
  return out
}

const baseName = (s: string) => {
  const last = s.split(/[\\/]/).pop()!.split('?')[0]
  try {
    return decodeURIComponent(last).toLowerCase()
  } catch {
    return last.toLowerCase()
  }
}

/** Pieces as cards: each heading a column, side by side, and the same things in a row as one card. */
export function layOut(pieces: Piece[], has: (src: string) => boolean) {
  const things: { id: string; kind: Kind; f: Fields; src?: string }[] = []
  let title = ''
  const first = pieces[0]
  // One big heading at the start is the board's name
  if (first?.t === 'head' && pieces.filter((p) => p.t === 'head' && p.level === first.level).length === 1) {
    title = first.text
    pieces = pieces.slice(1)
  }
  let col = ''
  let cols = 0
  let o = 0
  const column = (name: string) => {
    col = newId()
    things.push({ id: col, kind: 'column', f: { title: name, x: (cols % 8) * 310, y: Math.floor(cols / 8) * 900 } })
    cols++
    o = 0
  }
  const card = (kind: Kind, f: Fields, src?: string) => {
    if (!col) column('Notes')
    things.push({ id: newId(), kind, f: { ...f, in: col, o: ++o }, ...(src && { src }) })
  }
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]
    if (p.t === 'head') column(p.text)
    else if (p.t === 'todo') {
      const f: Fields = { title: '' }
      let n = 0
      for (; pieces[i]?.t === 'todo'; i++) {
        const l = newId().slice(0, 8)
        const x = pieces[i] as Extract<Piece, { t: 'todo' }>
        Object.assign(f, { [`t:${l}`]: x.text, [`d:${l}`]: x.done, [`o:${l}`]: ++n })
      }
      i--
      card('todo', f)
    } else if (p.t === 'item') {
      const all: string[] = []
      for (; pieces[i]?.t === 'item'; i++) all.push(`• ${(pieces[i] as { text: string }).text}`)
      i--
      card('note', { text: all.join('\n') })
    } else if (p.t === 'image') {
      if (has(p.src)) card('image', { note: p.text, name: p.text || p.src }, p.src)
      else if (webUrl(p.src) && /^https?:/i.test(p.src)) card('link', { url: webUrl(p.src), title: p.text, note: '' })
    } else if (p.t === 'link') card(playerOf(p.url) ? 'video' : 'link', { url: p.url, title: p.text, note: '' })
    else card('note', { text: p.text.slice(0, 50_000) })
  }
  return { title, things }
}

/** Reads the files and puts what's in them on this board. */
export async function runImport(store: Store, chosen: File[], say: (why: string) => void) {
  try {
    say('Importing')
    const files: File[] = []
    for (const f of chosen) files.push(...(/\.zip$/i.test(f.name) ? await unzip(f) : [f]))
    const byName = new Map(files.map((f) => [baseName(f.name), f]))
    const pieces: Piece[] = []
    const used = new Set<string>()
    for (const f of files) {
      const word = /\.docx$/i.test(f.name)
      if (!word && !/\.(md|markdown|txt)$/i.test(f.name)) continue
      used.add(baseName(f.name))
      const got = word ? await readWord(await f.arrayBuffer()) : { pieces: readMarkdown(await f.text()), files: new Map<string, File>() }
      got.files.forEach((v, k) => byName.set(`${baseName(f.name)}-${k}`, v))
      const mine = got.pieces.map((p) => (p.t === 'image' && got.files.has(p.src) ? { ...p, src: `${baseName(f.name)}-${p.src}` } : p))
      // Several texts: each one is its own column
      if (files.filter((x) => /\.(md|markdown|txt|docx)$/i.test(x.name)).length > 1 && mine[0]?.t !== 'head') pieces.push({ t: 'head', level: 9, text: f.name.replace(/\.[^.]+$/, '') })
      pieces.push(...mine)
    }
    const { title, things } = layOut(pieces, (src) => byName.has(baseName(src)))
    for (const t of things) if (t.src) used.add(baseName(t.src))
    const right = Math.min(8, things.filter((t) => t.kind === 'column').length) * 310
    const rest = files.filter((f) => !used.has(baseName(f.name)))
    const loose = rest.map((file, i) => {
      const kind = kindOf(file)
      return { id: newId(), file, kind, f: { ...startOf(kind), name: file.name, x: right + (i % 4) * 364, y: Math.floor(i / 4) * 300 } as Fields }
    })
    if (!things.length && !loose.length) return say('There was nothing to import in those files')
    const ups: [string, File][] = [...things.flatMap((t): [string, File][] => (t.src ? [[t.id, byName.get(baseName(t.src))!]] : [])), ...loose.map((l): [string, File] => [l.id, l.file])]
    store.addAll([...things.map(({ id, kind, f }) => ({ id, kind, f })), ...loose.map(({ id, kind, f }) => ({ id, kind, f }))])
    store.onTitle?.(title || chosen[0].name.replace(/\.[^.]+$/, ''))
    say(`${things.length + loose.length - things.filter((t) => t.kind === 'column').length} cards imported`)
    let next = 0
    const go = async () => {
      while (next < ups.length) {
        const [id, file] = ups[next++]
        await putFile(store, id, file, say)
      }
    }
    await Promise.all([go(), go()])
    for (const t of things) if (t.kind === 'link') await preview(store, t.id)
  } catch (e) {
    say((e as Error).message || 'Those files can’t be read')
  }
}
