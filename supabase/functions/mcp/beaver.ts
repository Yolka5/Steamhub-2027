// BeaverBoard for Claude: which boards there are, what's on one, adding to it and changing it. Everything
// goes through the same database functions as the app (bb_read, bb_apply, bb_shelf), as the signed-in
// person, so Claude opens and changes only what that person can. What changes shows up live on the board,
// and its history keeps the version from before.
//
// Claude can't see a board, so the sizes, the rows and the picture of it are worked out in layout.ts and
// boardpic.ts. No packages in here, so scripts/beaver/mcp.test.mjs can run it: the web and the picture
// maker come in through `outside`.

import { drawBoard } from './boardpic.ts'
import { arrange, boxes, overlaps, pairs, rowsFor, settle, type Box } from './layout.ts'
import { drawingOf, shapeOf } from './pictures.ts'
import { readPage } from '../link/read.ts'

// deno-lint-ignore no-explicit-any
type Any = any
/** What index.ts gives: reading a public address, and turning an SVG into a PNG. */
export const outside: {
  read: (address: string, accept: string, most: number, signal: AbortSignal) => Promise<{ bytes: Uint8Array; over: boolean; type: string; url: string } | null>
  png: (svg: string) => Promise<string | null>
} = { read: () => Promise.resolve(null), png: () => Promise.resolve(null) }
export class BeaverSay extends Error {}
interface Me { id: string; name: string; db: Any }
type Value = string | number | boolean | null
type Fields = Record<string, Value>
interface Thing { id: string; kind: string; f: Fields; s: Record<string, string> }

const SITE = 'https://steamhub1577.com'
const COLORS = ['orange', 'yellow', 'lime', 'green', 'teal', 'blue', 'purple', 'pink', 'red', 'steel']
const said = (s: unknown, most = 4000) => {
  const t = String(s ?? '')
  return t ? `«${t.length > most ? `${t.slice(0, most)}… (${t.length} characters)` : t}»` : undefined
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => (x % 36).toString(36)).join('')
const short = () => newId().slice(0, 8)

let last = 0
/** Newer than every stamp these things already have. */
function stamp(things: Thing[] = []) {
  last = Math.max(last + 1, Date.now())
  for (const t of things) for (const at of Object.values(t.s ?? {})) last = Math.max(last, parseInt(at.slice(0, 9), 36) + 1)
  return `${last.toString(36).padStart(9, '0')}.claude`
}
async function rpc(me: Me, fn: string, args: Any): Promise<Any[]> {
  const { data, error } = await me.db.rpc(fn, args)
  if (error) throw new BeaverSay(/PGRST202|42883/.test(error.code ?? '') ? 'This part of BeaverBoard isn’t in the database yet.' : error.message)
  return data ?? []
}

// ---------- boards ----------

interface Board { id: string; project: string; owner: string; f: Fields; updated_at?: string }
async function boards(me: Me): Promise<Board[]> {
  const all: Board[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await me.db.from('bb_boards').select('id, project, owner, f, updated_at').order('id').range(from, from + 999)
    if (error) throw new BeaverSay(error.message)
    all.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  const by = new Map(all.map((b) => [b.id, b]))
  const off = (b: Board | undefined, deep = 0): boolean => !!b && deep < 50 && (b.f.gone === true || b.f.out === true || b.f.tpl === true || (!!b.f.parent && off(by.get(String(b.f.parent)), deep + 1)))
  return all.filter((b) => !off(b))
}
const nameOf = (b: Board) => String(b.f.title || 'New board')
async function boardOf(me: Me, q: unknown): Promise<{ board: Board; all: Board[] }> {
  const all = await boards(me)
  const s = String(q ?? '').trim().replace(/^.*\/beaverboard\/([0-9a-z]+).*$/, '$1')
  if (!s) throw new BeaverSay('Which board? Give its name or id.')
  const low = s.toLowerCase()
  const same = all.filter((b) => b.id === s || nameOf(b).toLowerCase() === low)
  const hits = same.length ? same : all.filter((b) => nameOf(b).toLowerCase().includes(low))
  if (!hits.length) throw new BeaverSay(`There's no board called "${s}" that this person can open. list_boards shows them all.`)
  if (hits.length > 1) throw new BeaverSay(`More than one board fits "${s}": ${hits.slice(0, 8).map((b) => `"${nameOf(b)}" (${b.id})`).join(', ')}. Use the id.`)
  return { board: hits[0], all }
}
const link = (id: string) => `${SITE}/beaverboard/${id}`

// ---------- words of a document ----------

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (t: string) =>
  esc(t)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^\w*])\*(\S(?:.*?\S)?)\*(?![\w*])/g, '$1<i>$2</i>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
/** Markdown as paragraphs, numbered after `from`. */
export function blocks(md: string, from = 0): Fields {
  const f: Fields = {}
  let n = from
  let code: string[] | null = null
  const put = (kind: string, html: string) => {
    const id = short()
    Object.assign(f, { [`b:${id}`]: html, [`bk:${id}`]: kind, [`bo:${id}`]: ++n })
  }
  for (const raw of md.replace(/\r/g, '').split('\n').slice(0, 3000)) {
    const l = raw.trim()
    if (l.startsWith('```')) {
      if (code) put('code', code.map(esc).join('<br>'))
      code = code ? null : []
    } else if (code) code.push(raw)
    else if (l) {
      const m = /^(#{1,6}|[-*+]\s+\[[ xX]\]|[-*+]|\d+[.)]|>)\s+(.*)$/.exec(l)
      if (/^(---+|\*\*\*+)$/.test(l)) put('rule', '')
      else if (!m) put('p', inline(l))
      else put(m[1] === '#' ? 'h1' : m[1][0] === '#' ? 'h2' : /\[ \]/.test(m[1]) ? 'box' : /\[/.test(m[1]) ? 'done' : m[1] === '>' ? 'quote' : /\d/.test(m[1]) ? 'number' : 'bullet', inline(m[2]))
    }
  }
  if (code?.length) put('code', code.map(esc).join('<br>'))
  return f
}
const b64 = (bytes: Uint8Array) => {
  let t = ''
  for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(t)
}
const plain = (html: unknown) => String(html ?? '').replace(/<br>/g, '\n').replace(/<b>|<\/b>/g, '**').replace(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/g, '[$2]($1)').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
const BEFORE: Record<string, string> = { h1: '# ', h2: '## ', bullet: '- ', number: '1. ', box: '- [ ] ', done: '- [x] ', quote: '> ', rule: '---' }
const keys = (f: Fields, p: string, order: (id: string) => unknown = (id) => f[p + id]) =>
  Object.keys(f).filter((k) => k.startsWith(p) && f[k] !== null).map((k) => k.slice(p.length)).sort((a, b) => Number(order(a) ?? 0) - Number(order(b) ?? 0) || (a < b ? -1 : 1))
const docText = (f: Fields) => keys(f, 'bk:', (i) => f[`bo:${i}`]).map((i) => (f[`bk:${i}`] === 'code' ? `\`\`\`\n${plain(f[`b:${i}`])}\n\`\`\`` : (BEFORE[String(f[`bk:${i}`])] ?? '') + plain(f[`b:${i}`]))).join('\n')

// ---------- a card, as Claude reads it ----------

/** A line that is a real task, or a real change (change:<id>, src/beaver/tasks.tsx). */
const linkOf = (k: unknown) => (typeof k !== 'string' ? {} : k.startsWith('change:') ? { steamhub_change: k.slice(7) } : { steamhub_task: k })

function card(t: Thing): Any {
  const f = t.f
  const base = { card: t.id, kind: t.kind, ...(f.in ? { in: f.in } : { x: f.x, y: f.y }), ...(f.color && { color: f.color }), ...(f.lock === true && { locked: true }) }
  switch (t.kind) {
    case 'todo':
      return { ...base, title: said(f.title), items: keys(f, 't:', (i) => f[`o:${i}`]).map((i) => ({ item: i, text: said(f[`t:${i}`]), done: f[`d:${i}`] === true, ...linkOf(f[`k:${i}`]) })) }
    case 'table': {
      const [rows, cols] = [keys(f, 'r:'), keys(f, 'k:')]
      return { ...base, title: said(f.title), rows: rows.slice(0, 200).map((r) => cols.map((c) => said(f[`c:${r}:${c}`], 300) ?? '')), ...(rows.length > 200 && { more_rows: rows.length - 200 }) }
    }
    case 'doc': return { ...base, title: said(f.title), text: said(docText(f), 20_000) }
    case 'board': return { ...base, board: f.board }
    case 'arrow': return { arrow: t.id, from: f.a, to: f.b, label: said(f.label) }
    case 'hub': return { ...base, steamhub: f.what, id: f.ref, title: said(f.title) }
    case 'link': return { ...base, title: said(f.title), url: said(f.url), about: said(f.about), note: said(f.note), cells: said(f.cells), ...(f.pic && { has_picture: true }) }
    case 'image': return { ...base, caption: said(f.note), name: said(f.name), from: said(f.url), ...(!f.path && { empty: true }) }
    default: return { ...base, title: said(f.title), text: said(f.text), name: said(f.name), url: said(f.url), place: said(f.place), hex: said(f.hex), note: said(f.note) }
  }
}

// ---------- what's given ----------

const colorOf = (c: unknown) => {
  if (c === null || c === 'none' || c === '') return null
  if (!COLORS.includes(String(c))) throw new BeaverSay(`Colors are ${COLORS.join(', ')}, or none.`)
  return String(c)
}
const webUrl = (s: unknown) => {
  try {
    const u = new URL(String(s))
    if (/^https?:$/.test(u.protocol)) return u.href
  } catch { /* said below */ }
  throw new BeaverSay(`"${s}" isn't a web address.`)
}
function todoLines(items: Any[], from = 0): Fields {
  const f: Fields = {}
  items.slice(0, 200).forEach((x, i) => {
    const l = short()
    Object.assign(f, { [`t:${l}`]: String(typeof x === 'string' ? x : (x?.text ?? '')), [`d:${l}`]: x?.done === true, [`o:${l}`]: from + i + 1 })
  })
  return f
}
function tableRows(rows: Any[][], cols: string[], from = 0): Fields {
  const f: Fields = {}
  rows.slice(0, 500).forEach((r, i) => {
    const id = short().slice(0, 5)
    f[`r:${id}`] = from + i + 1
    r.slice(0, cols.length).forEach((v, j) => (f[`c:${id}:${cols[j]}`] = String(v ?? '')))
  })
  return f
}

// ---------- pictures ----------

const MB = 1024 * 1024
const KINDLY = 'image/jpeg,image/png,image/gif,image/webp;q=0.8,image/avif;q=0.7,text/html;q=0.5'
interface Pic { bytes: Uint8Array; type: string; ext: string; w: number; h: number; title?: string; about?: string }
/** A picture from the web. A page's address gives the picture that page shows of itself. Says why when it can't. */
async function webPicture(url: string, most = 6 * MB): Promise<Pic | string> {
  const signal = AbortSignal.timeout(12_000)
  try {
    let got = await outside.read(url, KINDLY, most, signal)
    let page: { title: string; about: string } | undefined
    if (got && !shapeOf(got.bytes) && /html/.test(got.type)) {
      const said = readPage(new TextDecoder().decode(got.bytes), got.url)
      page = said
      if (!said.image) return 'That page has no picture of its own. Give the address of the picture itself.'
      got = await outside.read(said.image, KINDLY, most, signal)
    }
    if (!got) return "The site didn't give it. Try the same picture from another site."
    if (got.over) return `It's over ${most / MB} MB. Find a smaller one.`
    const shape = shapeOf(got.bytes)
    return shape ? { ...shape, bytes: got.bytes, title: page?.title, about: page?.about } : "What's at that address isn't a picture (JPEG, PNG, WebP, GIF or AVIF)."
  } catch {
    return "The site took too long or can't be reached. Try the same picture from another site."
  }
}
/** What a page says about itself, and its picture when that works. */
async function webPage(url: string): Promise<{ title?: string; about?: string; pic?: Pic }> {
  const signal = AbortSignal.timeout(9_000)
  try {
    const got = await outside.read(url, 'text/html,application/xhtml+xml,image/*;q=0.8', 2 * MB, signal)
    if (!got) return {}
    const shape = got.over ? null : shapeOf(got.bytes)
    if (shape) return { pic: { ...shape, bytes: got.bytes } }
    if (!/html/.test(got.type)) return {}
    const said = readPage(new TextDecoder().decode(got.bytes), got.url)
    const pic = said.image ? await webPicture(said.image, 2 * MB) : ''
    return { title: said.title, about: said.about, ...(typeof pic !== 'string' && { pic }) }
  } catch {
    return {}
  }
}
/** A few at a time: a site that's asked for twenty things at once stops answering. */
async function each<T>(list: T[], fn: (x: T) => Promise<void>, many = 5) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(many, list.length) }, async () => {
    while (next < list.length) await fn(list[next++])
  }))
}
async function keep(me: Me, board: string, pic: Pic): Promise<string> {
  const path = `${board}/${newId()}.${pic.ext}`
  const { error } = await me.db.storage.from('boards').upload(path, pic.bytes, { contentType: pic.type, cacheControl: '31536000' })
  if (error) throw new BeaverSay(`The picture couldn't be saved on the board: ${error.message}`)
  return path
}
/** A file sent up with board_upload, and what it is. */
async function sent(me: Me, board: string, file: string): Promise<Fields | string> {
  if (!file.startsWith(`${board}/`) || !/^[0-9a-z]+\/[0-9a-z]+\.[0-9a-z]{1,8}$/.test(file)) return "That isn't a file from board_upload on this board."
  const { data, error } = await me.db.storage.from('boards').download(file)
  if (error || !data) return "The file isn't there. Send it to the upload address first, and check that it answered 200."
  const bytes = new Uint8Array(await data.arrayBuffer())
  const shape = shapeOf(bytes) ?? (file.endsWith('.svg') ? svgShape(bytes) : null)
  return { path: file, size: bytes.length, type: shape?.type ?? (data.type || 'application/octet-stream'), ...(shape && { rw: shape.w, rh: shape.h }) }
}
const svgShape = (b: Uint8Array) => {
  const d = drawingOf(new TextDecoder().decode(b))
  return typeof d === 'string' ? null : d.shape
}
const picFields = (pic: Pic, path: string): Fields => ({ path, rw: pic.w, rh: pic.h, size: pic.bytes.length, type: pic.type })

// ---------- things from the rest of Steamhub ----------

const HUB: Record<string, [string, string]> = { part: ['parts', 'name'], subsystem: ['subsystems', 'name'], proto: ['prototypes', 'name'], task: ['tasks', 'title'], changes: ['cal_groups', 'name'] }
async function hubFields(me: Me, what: unknown, id: unknown): Promise<Fields> {
  const w = what === 'prototype' ? 'proto' : String(what ?? '')
  const from = HUB[w]
  if (!from) throw new BeaverSay('A steamhub card needs what: part, subsystem, prototype, task or changes.')
  const { data } = /^[\w-]{1,64}$/.test(String(id ?? '')) ? await me.db.from(from[0]).select(`id, ${from[1]}`).in('id', [String(id)]) : { data: null }
  if (!data?.length) throw new BeaverSay(`There's no ${what} with the id "${id}". Use the long id from get_part, get_subsystem, get_prototype, list_tasks or search, not the number.`)
  return { what: w, ref: data[0].id, title: String(data[0][from[1]] ?? '') }
}

/** A width or height someone asked for, or null for the card's own. */
const sizeOf = (v: unknown, least: number) => (v === 0 || v === null ? null : Number.isFinite(Number(v)) ? Math.round(Math.min(2400, Math.max(least, Number(v)))) : null)
const inside = (things: Thing[], id: string) => things.filter((t) => t.f.in === id && t.f.gone !== true).sort((a, b) => Number(a.f.o ?? 0) - Number(b.f.o ?? 0))
/** Said back after every change, so Claude checks its work instead of guessing. */
const LOOK = 'Call see_board now and look at it before you tell the person it is done. Fix what looks wrong.'

const KINDS = ['note', 'todo', 'heading', 'column', 'doc', 'table', 'link', 'image', 'file', 'video', 'map', 'color', 'steamhub', 'board', 'arrow', 'comment']
const LAYOUT = 'Rows from top to bottom, each a list of cards from left to right, by key or card id. Cards in a row share its width and every row ends on the same line. Cards inside a column are left out: they follow their column.'
const CONFIRM = 'Show the person what you will write and where before the first change, unless they already said exactly that. '

export const beaverTools: Record<string, Any> = {
  list_boards: {
    description: "BeaverBoard, the team's visual boards for brainstorming, research, to-dos and project data: the projects and the boards inside them that this person can open. With find, the cards that say something, or that show a part, subsystem, prototype or task by its id.",
    input: { find: { type: 'string', description: 'Words to look for on the cards of every board.' } },
    run: async (me: Me, a: Any) => {
      const all = await boards(me)
      const by = new Map(all.map((b) => [b.id, b]))
      if (a.find) {
        const hits = (await rpc(me, 'bb_find', { q: String(a.find) })).filter((h) => by.has(h.board))
        return { found: hits.map((h) => ({ board: h.board, board_name: said(nameOf(by.get(h.board)!)), card: h.id, kind: h.kind, text: said(h.text) })) }
      }
      const inside = (parent: string): Any[] => all.filter((b) => b.f.parent === parent && b.id !== parent).map(show)
      const show = (b: Board): Any => {
        const kids = inside(b.id)
        return { board: b.id, name: said(nameOf(b)), cards: b.f.n ?? 0, ...(b.id === b.project && { private: b.f.open === false, mine: b.owner === me.id }), changed: b.updated_at, ...(kids.length && { boards_inside: kids }) }
      }
      return { projects: all.filter((b) => !b.f.parent || !by.has(String(b.f.parent))).map(show), link: `${SITE}/beaverboard` }
    },
  },

  read_board: {
    description: 'Everything on one BeaverBoard board: its cards with their text, to-dos, tables and documents, what is in which column, the arrows between them and the comments. x, y, w and h are pixels, right and down. To see how it looks, use see_board.',
    input: { board: { type: 'string', description: 'Board name, id or link.' } },
    required: ['board'],
    run: async (me: Me, a: Any) => {
      const { board, all } = await boardOf(me, a.board)
      const things = ((await rpc(me, 'bb_read', { b: board.id })) as Thing[]).filter((t) => t.f.gone !== true)
      const name = (id: unknown) => all.find((b) => b.id === id)
      const talk = things.filter((t) => t.kind === 'comment' && t.f.text)
      const at = boxes(things)
      const big = (t: Thing) => (t.f.in || !at.has(t.id) ? {} : { w: Math.round(at.get(t.id)!.w), h: Math.round(at.get(t.id)!.h) })
      const lie = overlaps(things)
      const people = new Map<string, string>()
      if (talk.length) {
        const { data } = await me.db.from('profiles').select('id, name').in('id', [...new Set(talk.map((t) => t.f.by))])
        for (const p of data ?? []) people.set(p.id, p.name)
      }
      const order = things.filter((t) => !['comment', 'ink', 'arrow'].includes(t.kind)).sort((p, q) => (p.f.in && p.f.in === q.f.in ? Number(p.f.o ?? 0) - Number(q.f.o ?? 0) : Number(p.f.y ?? 0) - Number(q.f.y ?? 0) || Number(p.f.x ?? 0) - Number(q.f.x ?? 0)))
      return {
        board: board.id,
        name: said(nameOf(board)),
        inside: name(board.f.parent) && said(nameOf(name(board.f.parent)!)),
        link: link(board.id),
        cards: order.map((t) => (t.kind === 'board' ? { ...card(t), ...big(t), name: name(t.f.board) ? said(nameOf(name(t.f.board)!)) : 'A board this person can’t open' } : { ...card(t), ...big(t) })),
        ...(lie.length && { on_top_of_each_other: lie }),
        arrows: things.filter((t) => t.kind === 'arrow').map(card),
        comments: talk.map((t) => ({ comment: t.id, on: t.f.on ?? undefined, answers: t.f.re ?? undefined, by: people.get(String(t.f.by)) ?? 'Someone', text: said(t.f.text), done: t.f.done === true })),
      }
    },
  },

  add_to_board: {
    description: `Put cards on a BeaverBoard board, or start a new project. ${CONFIRM}Kinds: note (text), todo (title, items), heading (text), column (title), doc (title, text in Markdown, for long reading), table (title, rows, first row the headings), link (url, title), image (a real picture: url, svg or file; text is its caption), file (file, title), video (url, YouTube or Vimeo), map (text: the place), color (hex, title), steamhub (what, id: a live card of a part, subsystem, prototype, task, or a group's changes), board (title, icon: a new board inside this one), arrow (from, to, label), comment (text, on).
Making it look good:
- Show, don't list. Anything you can see goes on as an image, never as a link to a picture. Find real ones on the web by their address. For a diagram, chart or comparison, draw an svg: it needs a viewBox, its own background, text of 14 or more, and to read well on a light and a dark board.
- Notes take "# " for a title, "- " and "1. " for lists and **bold**. Title every note that has more than one thought, and never write titles in capitals. One thought a note, under about 60 words; longer goes in a doc.
- Give layout: a heading row, then the thing that matters most, then details. Two to four cards a row, pictures of one subject together in one row, a table in a row of its own. Columns are for lists that grow, like to-dos or sources, not for everything. Put sources last, in one column or doc.
- Color means something: at most two or three on a board, on what should stand out. Leave the rest plain, and don't color cards inside a colored column.
- Afterwards look with see_board.`,
    input: {
      board: { type: 'string', description: 'Board name, id or link.' },
      new_project: { type: 'string', description: 'Instead of board: the name of a new project. The whole team can open it.' },
      cards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: KINDS },
            key: { type: 'string', description: 'Your own name for it, for in, from, to and on.' },
            text: { type: 'string' },
            title: { type: 'string' },
            items: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, done: { type: 'boolean' } }, required: ['text'] } },
            rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
            url: { type: 'string', description: 'For a link or video, its address. For an image, the address of the picture, or of a page whose main picture you want. Steamhub keeps its own copy.' },
            svg: { type: 'string', description: 'For an image you draw: one whole <svg> with a viewBox.' },
            file: { type: 'string', description: 'For an image or file you have on disk: the file name that board_upload gave.' },
            preview: { type: 'boolean', description: "For a link: also show the page's picture and summary. For the few that matter, not for a list of sources." },
            what: { type: 'string', enum: ['part', 'subsystem', 'prototype', 'task', 'changes'] },
            id: { type: 'string', description: 'For steamhub: the long id of the part, subsystem, prototype or task, or of the group for changes.' },
            hex: { type: 'string' },
            icon: { type: 'string', description: "A board's icon, a Phosphor name like rocket, wrench, camera or lightning." },
            color: { type: 'string', enum: COLORS },
            w: { type: 'number', description: 'Width, only when a card needs its own. Usually leave it to layout.' },
            in: { type: 'string', description: 'The column it goes in: its card id, or a key from this call.' },
            from: { type: 'string' },
            to: { type: 'string' },
            label: { type: 'string' },
            on: { type: 'string', description: 'For a comment: the card it is about.' },
            x: { type: 'number' },
            y: { type: 'number' },
          },
          required: ['kind'],
        },
      },
      layout: { type: 'array', description: `${LAYOUT} New cards you leave out get rows of their own after these. It all goes under what is already on the board.`, items: { type: 'array', items: { type: 'string' } } },
    },
    required: ['cards'],
    change: true,
    run: async (me: Me, a: Any) => {
      const list: Any[] = Array.isArray(a.cards) ? a.cards : []
      if (!list.length && !a.new_project) throw new BeaverSay('Give at least one card.')
      if (list.length > 100) throw new BeaverSay('At most 100 cards at a time.')
      const there = a.new_project ? null : (await boardOf(me, a.board)).board
      const board = there?.id ?? newId()
      const old = there ? ((await rpc(me, 'bb_read', { b: board })) as Thing[]).filter((t) => t.f.gone !== true) : []
      const ids = new Map<string, string>()
      const made: Thing[] = []
      const inner: { id: string; title: string; icon: string; color: string }[] = []
      for (const c of list) {
        if (!KINDS.includes(c?.kind)) throw new BeaverSay(`Kinds are ${KINDS.join(', ')}.`)
        const id = newId()
        if (c.key) {
          if (ids.has(c.key)) throw new BeaverSay(`Two cards have the key "${c.key}".`)
          ids.set(c.key, id)
        }
        made.push({ id, kind: c.kind === 'steamhub' ? 'hub' : c.kind, f: {}, s: {} })
      }
      const find = (k: unknown, what: string, kind?: string) => {
        const id = ids.get(String(k)) ?? String(k)
        const t = made.find((x) => x.id === id) ?? old.find((x) => x.id === id)
        if (!t || (kind && t.kind !== kind)) throw new BeaverSay(`${what} "${k}" isn't ${kind ? `a ${kind}` : 'a card'} on this board.`)
        return t
      }
      const hubs = new Map<Any, Fields>()
      await each(list.filter((c) => c.kind === 'steamhub'), async (c) => void hubs.set(c, await hubFields(me, c.what, c.id)))
      list.forEach((c, i) => {
        const t = made[i]
        const f = t.f
        const title = String(c.title ?? '').slice(0, 300)
        const text = String(c.text ?? '').slice(0, 100_000)
        if (c.color && !['arrow', 'comment', 'board'].includes(c.kind)) f.color = colorOf(c.color)
        if (c.w && !['arrow', 'comment'].includes(c.kind) && !c.in) f.w = sizeOf(c.w, 100)
        if (c.kind === 'arrow') return Object.assign(f, { a: find(c.from, 'from').id, b: find(c.to, 'to').id, ...(c.label && { label: String(c.label).slice(0, 120) }) })
        if (c.kind === 'comment') {
          if (!text) throw new BeaverSay('A comment needs text.')
          return Object.assign(f, { by: me.id, text, made: Date.now(), done: false, gone: false, z: 0, on: find(c.on, 'on').id })
        }
        if (c.kind === 'note' || c.kind === 'heading') f.text = text || title
        else if (c.kind === 'todo') Object.assign(f, { title }, todoLines(Array.isArray(c.items) && c.items.length ? c.items : ['']))
        else if (c.kind === 'column') f.title = title || text
        else if (c.kind === 'doc') Object.assign(f, { title }, blocks(text))
        else if (c.kind === 'table') {
          const rows: Any[][] = (Array.isArray(c.rows) ? c.rows : []).filter(Array.isArray)
          if (!rows.length) throw new BeaverSay('A table needs rows.')
          const cols = Array.from({ length: Math.min(26, Math.max(...rows.map((r) => r.length), 1)) }, () => short().slice(0, 5))
          Object.assign(f, { title }, ...cols.map((k, j) => ({ [`k:${k}`]: j + 1 })), tableRows(rows, cols))
        } else if (c.kind === 'link') Object.assign(f, { url: webUrl(c.url), title, note: text })
        else if (c.kind === 'video') Object.assign(f, { url: webUrl(c.url), note: text || title })
        else if (c.kind === 'image') {
          if ([c.url, c.svg, c.file].filter(Boolean).length !== 1) throw new BeaverSay('An image needs one of url, svg or file.')
          Object.assign(f, { note: text || title, name: (title || text || 'Picture').slice(0, 120), ...(c.url && { url: webUrl(c.url) }) })
        } else if (c.kind === 'file') {
          if (!c.file) throw new BeaverSay('A file card needs file, from board_upload.')
          Object.assign(f, { name: (title || 'File').slice(0, 200), note: text })
        } else if (c.kind === 'map') Object.assign(f, { q: (text || title).slice(0, 300), note: text ? title : '' })
        else if (c.kind === 'color') {
          if (!/^#[\da-f]{6}$/i.test(String(c.hex))) throw new BeaverSay('A color card needs hex, like #FE6A00.')
          Object.assign(f, { title: title || text, hex: String(c.hex).toUpperCase() })
        } else if (c.kind === 'steamhub') Object.assign(f, hubs.get(c))
        else if (c.kind === 'board') {
          f.board = newId()
          inner.push({ id: String(f.board), title: title || text || 'New board', icon: /^[a-z-]{2,40}$/.test(String(c.icon)) ? c.icon : 'squares-four', color: (c.color && colorOf(c.color)) || 'steel' })
        }
        if (c.in) {
          const col = find(c.in, 'in', 'column')
          if (c.kind === 'column') throw new BeaverSay('A column can’t go in a column.')
          f.in = col.id
          // The same color on both only makes the words harder to read
          if (f.color && f.color === col.f.color) delete f.color
          f.o = Math.max(0, ...[...old, ...made].filter((x) => x.f.in === col.id && x !== t).map((x) => Number(x.f.o ?? 0))) + 1
        }
      })
      // Everything from outside first: a picture that can't be had is left out and said, the rest still goes on
      const why = new Map<string, string>()
      const pics = new Map<string, { as: 'path' | 'pic'; pic: Pic }>()
      await each(list.map((c, i) => ({ c, t: made[i] })).filter(({ c }) => c.kind === 'image' || c.kind === 'file' || c.kind === 'link'), async ({ c, t }) => {
        if (c.kind === 'link') {
          if (!c.preview && t.f.title) return
          const page = await webPage(String(t.f.url))
          t.f.title ||= page.title ?? ''
          if (!c.preview) return
          t.f.about = page.about || null
          if (page.pic) pics.set(t.id, { as: 'pic', pic: page.pic })
        } else if (c.file) {
          const got = there ? await sent(me, board, String(c.file)) : 'Make the project first, then send the file to one of its boards.'
          if (typeof got === 'string') why.set(t.id, got)
          else if (c.kind === 'image' && !got.rw) why.set(t.id, "That file isn't a picture a board can show. Put it on as kind file.")
          else Object.assign(t.f, got)
        } else {
          const drawn = c.svg ? drawingOf(String(c.svg)) : null
          const got = drawn === null ? await webPicture(String(t.f.url)) : typeof drawn === 'string' ? drawn : { ...drawn.shape, bytes: drawn.bytes }
          if (typeof got === 'string') why.set(t.id, got)
          else {
            pics.set(t.id, { as: 'path', pic: got })
            Object.assign(t.f, { rw: got.w, rh: got.h })
          }
        }
      })
      for (const [id, { as, pic }] of pics) if (as === 'pic') Object.assign(made.find((t) => t.id === id)!.f, { pic: 'soon', rw: pic.w, rh: pic.h })
      const left = list.map((c, i) => ({ c, t: made[i] })).filter(({ t }) => why.has(t.id) || [t.f.a, t.f.b, t.f.on].some((k) => why.has(String(k))))
      const stay = made.filter((t) => !left.some((l) => l.t === t))
      const left_out = left.map(({ c, t }) => ({ kind: c.kind, ...(c.key && { key: c.key }), ...(c.url && { url: c.url }), why: why.get(t.id) ?? 'The card it belongs to was left out.' }))
      if (!stay.length && !a.new_project) return { added: [], left_out, board, link: link(board) }

      // Under what's there, in rows. What has a place of its own keeps it, unless something is already there.
      const before = pairs(old)
      const loose = stay.filter((t) => !t.f.in && t.kind !== 'arrow' && t.kind !== 'comment')
      const placed = loose.filter((t) => {
        const c = list[made.indexOf(t)]
        if (typeof c.x !== 'number' || typeof c.y !== 'number') return false
        Object.assign(t.f, { x: Math.round(c.x), y: Math.round(c.y) })
        return true
      })
      // A column that got a card may now reach what's under it
      const grown = new Set(stay.filter((t) => old.some((o) => o.id === t.f.in)).map((t) => String(t.f.in)))
      const shoved = new Set(settle([...old, ...stay.filter((t) => t.f.in)], before, grown))
      const free = loose.filter((t) => !placed.includes(t))
      const rows: Thing[][] = []
      for (const row of Array.isArray(a.layout) ? a.layout : []) {
        rows.push((Array.isArray(row) ? row : [row]).flatMap((k: unknown) => {
          const id = ids.get(String(k))
          if (!id) throw new BeaverSay(`layout: no new card has the key "${k}". Cards that are already on the board are arranged with change_board.`)
          const t = free.find((x) => x.id === id)
          return t && !rows.some((r) => r.includes(t)) ? [t] : []
        }))
      }
      rows.push(...(rowsFor(free.filter((t) => !rows.some((r) => r.includes(t)))) as Thing[][]))
      const now = [...boxes([...old, ...placed]).values()]
      const from: [number, number] = now.length ? [Math.min(...now.map((b) => b.x)), Math.max(...now.map((b) => b.y + b.h)) + 64] : [0, 0]
      arrange(rows, (id) => inside(stay, id), from)
      // Placed by hand on top of something: under it instead
      for (const t of placed) {
        for (let turn = 0; turn < 200; turn++) {
          const at = boxes([...old, ...stay])
          const b = at.get(t.id)!
          const hit = [...old, ...placed.slice(0, placed.indexOf(t))].filter((o) => !o.f.in && at.has(o.id)).map((o) => at.get(o.id)!).find((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)
          if (!hit) break
          t.f.y = Math.ceil(hit.y + hit.h + 24)
        }
      }

      const shelf: Any[] = []
      if (!there) shelf.push({ id: board, kind: 'board', at: stamp(), f: { title: String(a.new_project).slice(0, 200), icon: 'squares-four', color: 'steel', parent: null, made: Date.now(), n: stay.length, out: false, gone: false } })
      inner.forEach((b) => shelf.push({ id: b.id, kind: 'board', at: stamp(), f: { title: b.title.slice(0, 200), icon: b.icon, color: b.color, parent: board, made: Date.now(), n: 0, out: false, gone: false } }))
      if (shelf.length) await rpc(me, 'bb_shelf', { ops: shelf })
      await each([...pics].filter(([id]) => stay.some((t) => t.id === id)), async ([id, { as, pic }]) => {
        const t = stay.find((x) => x.id === id)!
        const path = await keep(me, board, pic)
        Object.assign(t.f, as === 'path' ? picFields(pic, path) : { pic: path })
      })
      const ops: { id: string; kind: string; f: Fields; at: string }[] = stay.map((t) => ({ id: t.id, kind: t.kind, f: { gone: false, ...t.f }, at: stamp() }))
      for (const o of old) if (shoved.has(o.id)) ops.push({ id: o.id, kind: o.kind, f: { y: o.f.y }, at: stamp([o]) })
      if (ops.length) await rpc(me, 'bb_apply', { b: board, ops })
      if (there) {
        const n = [...old, ...stay].filter((t) => !['arrow', 'ink', 'comment'].includes(t.kind)).length
        await rpc(me, 'bb_shelf', { ops: [{ id: board, kind: 'board', f: { n }, at: stamp() }] }).catch(() => {})
      }
      return {
        added: stay.map((t) => ({ card: t.id, kind: t.kind, ...(list[made.indexOf(t)].key && { key: list[made.indexOf(t)].key }), ...(t.f.board && { board: t.f.board }) })),
        ...(left_out.length && { left_out }),
        ...(shoved.size && { moved_down_to_make_room: [...shoved] }),
        board,
        link: link(board),
        next: LOOK,
      }
    },
  },

  change_board: {
    description: `Change cards on a BeaverBoard board: text, titles, ticks, table cells, pictures, color, size, place, or delete them, and lay the board out again with layout. Read the board first for the ids. ${CONFIRM}Ask before deleting anything; the board's History can bring it back. A to-do line with a steamhub_task is ticked with update_task instead, one with a steamhub_change with mark_change.`,
    input: {
      board: { type: 'string', description: 'Board name, id or link.' },
      changes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            card: { type: 'string', description: 'The card id, from read_board.' },
            text: { type: 'string', description: 'New text. For a doc: all of it, in Markdown. For an image, video, map or file: its caption. Notes take "# " titles, "- " lists and **bold**.' },
            append: { type: 'string', description: 'Text to add at the end of a note or a doc.' },
            title: { type: 'string' },
            url: { type: 'string', description: "A link's or video's new address, or another picture for an image." },
            svg: { type: 'string', description: 'For an image: a new drawing, one whole <svg> with a viewBox.' },
            preview: { type: 'boolean', description: "For a link: show the page's picture and summary, or false to take them off." },
            label: { type: 'string', description: "An arrow's label." },
            color: { type: 'string', description: `${COLORS.join(', ')}, or none.` },
            items: { type: 'array', description: 'To-do lines: with item to change one, without it to add one.', items: { type: 'object', properties: { item: { type: 'string' }, text: { type: 'string' }, done: { type: 'boolean' }, remove: { type: 'boolean' } } } },
            cells: { type: 'array', description: 'Table cells, counted from 1. A row or column past the end is added.', items: { type: 'object', properties: { row: { type: 'number' }, column: { type: 'number' }, value: { type: 'string' } }, required: ['row', 'column', 'value'] } },
            in: { type: 'string', description: 'Move it into this column, or "out" of its column.' },
            x: { type: 'number' },
            y: { type: 'number' },
            w: { type: 'number', description: 'Width, or 0 for its own.' },
            h: { type: 'number', description: 'Height, or 0 for its own.' },
            delete: { type: 'boolean' },
          },
          required: ['card'],
        },
      },
      layout: { type: 'array', description: `${LAYOUT} Sizes are worked out again. Cards you leave out stay where they are, and move down if these need the room, so name them all to tidy a whole board.`, items: { type: 'array', items: { type: 'string' } } },
    },
    required: ['board'],
    change: true,
    run: async (me: Me, a: Any) => {
      const { board } = await boardOf(me, a.board)
      const list: Any[] = Array.isArray(a.changes) ? a.changes : []
      const rows: Any[] = Array.isArray(a.layout) ? a.layout : []
      if ((!list.length && !rows.length) || list.length > 100) throw new BeaverSay('Give between 1 and 100 changes, or a layout.')
      const things = ((await rpc(me, 'bb_read', { b: board.id })) as Thing[]).filter((t) => t.f.gone !== true)
      const by = new Map(things.map((t) => [t.id, t]))
      const before = pairs(things)
      const ops: { id: string; kind: string; f: Fields; at: string }[] = []
      const not_done: Any[] = []
      for (const c of list) {
        const t = by.get(c.card)
        if (!t) throw new BeaverSay(`There's no card ${c.card} on this board. Read it again.`)
        if (t.f.lock === true) throw new BeaverSay(`Card ${t.id} is locked. Someone has to unlock it on the board first.`)
        const f: Fields = {}
        const now = t.f
        const text = c.text === undefined ? undefined : String(c.text).slice(0, 100_000)
        if (c.delete === true) {
          if (things.some((o) => o.f.in === t.id && o.f.lock === true)) throw new BeaverSay(`Something in ${t.id} is locked. Someone has to unlock it on the board first.`)
          f.gone = true
          // Its arrows go with it, and a column's cards
          for (const o of things) if ((o.kind === 'arrow' && (o.f.a === t.id || o.f.b === t.id)) || (t.kind === 'column' && o.f.in === t.id)) ops.push({ id: o.id, kind: o.kind, f: { gone: true }, at: stamp([o]) })
        }
        if (c.title !== undefined) {
          if (t.kind === 'board') throw new BeaverSay('Boards are renamed in BeaverBoard itself.')
          f.title = String(c.title).slice(0, 300)
        }
        if (t.kind === 'doc') {
          const at = keys(now, 'bk:', (i) => now[`bo:${i}`])
          if (text !== undefined) for (const i of at) Object.assign(f, { [`b:${i}`]: null, [`bk:${i}`]: null, [`bo:${i}`]: null })
          const end = text !== undefined || !at.length ? 0 : Number(now[`bo:${at[at.length - 1]}`] ?? 0)
          if (text !== undefined || c.append) Object.assign(f, blocks([text, c.append].filter((v) => v !== undefined).join('\n'), end))
        } else if (text !== undefined || c.append) {
          if (!['note', 'heading', 'comment', 'link', 'image', 'video', 'map', 'file'].includes(t.kind)) throw new BeaverSay(`Card ${t.id} is a ${t.kind}: it has no text to change that way.`)
          const field = ['note', 'heading', 'comment'].includes(t.kind) ? 'text' : 'note'
          f[field] = [text ?? now[field], c.append].filter(Boolean).join('\n')
        }
        if (c.svg !== undefined && t.kind !== 'image') throw new BeaverSay(`Card ${t.id} isn't an image.`)
        if (c.url !== undefined && !['link', 'video', 'image'].includes(t.kind)) throw new BeaverSay(`Card ${t.id} has no address.`)
        if (c.preview !== undefined && t.kind !== 'link') throw new BeaverSay('Only a link has a preview.')
        if (t.kind === 'image' && (c.url !== undefined || c.svg !== undefined)) {
          const drawn = c.svg !== undefined ? drawingOf(String(c.svg)) : null
          const url = drawn === null ? webUrl(c.url) : null
          const got = drawn === null ? await webPicture(url!) : typeof drawn === 'string' ? drawn : { ...drawn.shape, bytes: drawn.bytes }
          if (typeof got === 'string') not_done.push({ card: t.id, what: 'picture', why: got })
          else Object.assign(f, picFields(got, await keep(me, board.id, got)), { url })
        } else if (c.url !== undefined) Object.assign(f, { url: webUrl(c.url), ...(t.kind === 'link' && { pic: null, about: null, cells: null, range: null }) })
        if (c.preview === false) Object.assign(f, { pic: null, about: null })
        if (c.preview === true) {
          const page = await webPage(String(f.url ?? now.url))
          if (!page.pic && !page.about) not_done.push({ card: t.id, what: 'preview', why: "The page didn't give a picture or a summary." })
          Object.assign(f, { about: page.about || null, ...(page.pic && { pic: await keep(me, board.id, page.pic), rw: page.pic.w, rh: page.pic.h }) })
        }
        if (c.label !== undefined) {
          if (t.kind !== 'arrow') throw new BeaverSay('Only arrows have a label.')
          f.label = String(c.label).slice(0, 120) || null
        }
        if (c.color !== undefined) f.color = colorOf(c.color)
        if (c.items) {
          if (t.kind !== 'todo') throw new BeaverSay(`Card ${t.id} isn't a to-do.`)
          const at = keys(now, 't:', (i) => now[`o:${i}`])
          const fresh: Any[] = []
          for (const x of c.items) {
            if (!x.item) fresh.push(x)
            else if (!at.includes(x.item)) throw new BeaverSay(`There's no line ${x.item} on card ${t.id}.`)
            else if (String(now[`k:${x.item}`] ?? '').startsWith('change:')) throw new BeaverSay(`Line ${x.item} is Steamhub change ${String(now[`k:${x.item}`]).slice(7)}. Tick it with mark_change or reword it with update_change.`)
            else if (now[`k:${x.item}`]) throw new BeaverSay(`Line ${x.item} is Steamhub task ${now[`k:${x.item}`]}. Change it with update_task.`)
            else Object.assign(f, x.remove ? { [`t:${x.item}`]: null } : { ...(x.text !== undefined && { [`t:${x.item}`]: String(x.text) }), ...(x.done !== undefined && { [`d:${x.item}`]: x.done === true }) })
          }
          Object.assign(f, todoLines(fresh, at.length ? Number(now[`o:${at[at.length - 1]}`] ?? 0) : 0))
        }
        if (c.cells) {
          if (t.kind !== 'table') throw new BeaverSay(`Card ${t.id} isn't a table.`)
          const [rows, cols] = [keys(now, 'r:'), keys(now, 'k:')]
          const more = (line: string[], p: 'r:' | 'k:', n: number, most: number) => {
            if (!(n >= 1 && n <= most)) throw new BeaverSay('Rows go up to 500 and columns up to 26, counted from 1.')
            while (line.length < n) {
              const id = short().slice(0, 5)
              f[p + id] = line.length ? Number(f[p + line[line.length - 1]] ?? now[p + line[line.length - 1]] ?? 0) + 1 : 1
              line.push(id)
            }
            return line[Math.floor(n) - 1]
          }
          for (const x of c.cells) f[`c:${more(rows, 'r:', x.row, 500)}:${more(cols, 'k:', x.column, 26)}`] = String(x.value ?? '')
        }
        if (c.in !== undefined) {
          if (['column', 'arrow', 'comment', 'ink'].includes(t.kind)) throw new BeaverSay(`A ${t.kind} can't go in a column.`)
          const col = by.get(c.in)
          if (c.in === 'out') {
            const from = by.get(String(now.in))
            if (from) Object.assign(f, { in: null, x: c.x ?? Number(from.f.x) + 310, y: c.y ?? Number(from.f.y) })
          } else if (col?.kind !== 'column') throw new BeaverSay(`"${c.in}" isn't a column on this board.`)
          else Object.assign(f, { in: col.id, o: Math.max(0, ...things.filter((o) => o.f.in === col.id).map((o) => Number(o.f.o ?? 0))) + 1 })
        }
        if (typeof c.x === 'number') f.x = Math.round(c.x)
        if (typeof c.y === 'number') f.y = Math.round(c.y)
        for (const [k, least] of [['w', 100], ['h', 40]] as const) if (c[k] !== undefined) f[k] = sizeOf(c[k], least)
        if (!Object.keys(f).length && not_done.some((n) => n.card === t.id)) continue
        if (!Object.keys(f).length) throw new BeaverSay(`Nothing to change was given for card ${t.id}.`)
        ops.push({ id: t.id, kind: t.kind, f, at: stamp([t]) })
      }
      // The board as it will be, to find what now needs more room
      const next: Thing[] = things.map((t) => ({ ...t, f: { ...t.f } }))
      const then = new Map(next.map((t) => [t.id, t]))
      for (const o of ops) Object.assign(then.get(o.id)!.f, o.f)
      const here = next.filter((t) => t.f.gone !== true)
      const touched = new Set(ops.map((o) => o.id).flatMap((id) => [id, String(then.get(id)?.f.in ?? '')]))
      if (rows.length) {
        const seen = new Set<string>()
        const real = rows.map((row) => (Array.isArray(row) ? row : [row]).map((k: unknown) => {
          const t = here.find((x) => x.id === k)
          if (!t || ['arrow', 'ink', 'comment'].includes(t.kind)) throw new BeaverSay(`layout: there's no card ${k} on this board. Read it again.`)
          if (t.f.in) throw new BeaverSay(`layout: ${k} is inside a column. Name the column, or take the card out first.`)
          if (t.f.lock === true) throw new BeaverSay(`layout: ${k} is locked. Someone has to unlock it on the board first.`)
          if (seen.has(t.id)) throw new BeaverSay(`layout: ${k} is there twice.`)
          seen.add(t.id)
          return t
        }))
        const all = real.flat()
        const was = boxes(here)
        for (const t of all) {
          const c = list.find((x) => x.card === t.id)
          if (!c?.w) t.f.w = null
          if (!c?.h) t.f.h = null
        }
        arrange(real, (id) => inside(here, id), [Math.min(...all.map((t) => was.get(t.id)!.x)), Math.min(...all.map((t) => was.get(t.id)!.y))])
        // What isn't in the layout makes room for it
        before.clear()
        for (const t of all) touched.add(t.id)
      }
      const moved = settle(here, before, touched)
      // Places and sizes that came out different, on top of what was asked
      for (const t of here) {
        const was = by.get(t.id)!
        const op = ops.find((o) => o.id === t.id)
        const f: Fields = {}
        for (const k of ['x', 'y', 'w', 'h']) if ((t.f[k] ?? null) !== ((op?.f[k] !== undefined ? op.f[k] : was.f[k]) ?? null)) f[k] = t.f[k] ?? null
        if (!Object.keys(f).length) continue
        if (op) Object.assign(op.f, f)
        else ops.push({ id: t.id, kind: t.kind, f, at: stamp([t]) })
      }
      for (let i = 0; i < ops.length; i += 400) await rpc(me, 'bb_apply', { b: board.id, ops: ops.slice(i, i + 400) })
      return {
        changed: list.length - new Set(not_done.map((n) => n.card)).size,
        ...(rows.length && { laid_out: rows.flat().length }),
        ...(not_done.length && { not_done }),
        ...(moved.length && { moved_down_to_make_room: moved }),
        link: link(board.id),
        undo: "The board's History has the version from before.",
        next: LOOK,
      }
    },
  },

  see_board: {
    description: "A picture of a BeaverBoard board, close to how people see it (bold words don't come out bold here). Look after every change, and before you redo someone's board: is anything cut off, crowded, lopsided or empty? With card, one part of it big enough to read; for an image card that is the picture itself.",
    input: {
      board: { type: 'string', description: 'Board name, id or link.' },
      card: { type: 'string', description: 'Only this card or column, with a little around it.' },
      dark: { type: 'boolean', description: 'As it looks in dark mode.' },
    },
    required: ['board'],
    run: async (me: Me, a: Any) => {
      const { board, all } = await boardOf(me, a.board)
      const things = ((await rpc(me, 'bb_read', { b: board.id })) as Thing[]).filter((t) => t.f.gone !== true)
      const at = boxes(things)
      const one = a.card ? things.find((t) => t.id === a.card) : undefined
      if (a.card && (!one || !at.has(one.id))) throw new BeaverSay(`There's no card ${a.card} to look at on this board.`)
      if (!at.size) return { board: board.id, empty: 'Nothing is on this board yet.' }
      const load = async (path: string) => {
        const { data } = await me.db.storage.from('boards').download(path)
        return data ? new Uint8Array(await data.arrayBuffer()) : null
      }
      if (one && one.kind === 'image' && one.f.path && Number(one.f.size) < 3.5 * MB) {
        const bytes = await load(String(one.f.path))
        const shape = bytes && shapeOf(bytes)
        if (shape && shape.type !== 'image/avif') return { __content: [{ type: 'image', data: b64(bytes), mimeType: shape.type }, { type: 'text', text: JSON.stringify(card(one)) }] }
      }
      const around: Box | undefined = one && at.get(one.id)
      const near = (b: Box) => !around || (b.x < around.x + around.w + 40 && around.x - 40 < b.x + b.w && b.y < around.y + around.h + 40 && around.y - 40 < b.y + b.h)
      // Turning pictures into dots is what costs time here, so the big ones and the last ones stay grey
      const pictures = new Map<string, string>()
      const want = things.filter((t) => at.has(t.id) && near(at.get(t.id)!)).map((t) => String((t.kind === 'video' ? t.f.poster : t.kind === 'image' ? t.f.path : t.f.pic) ?? '')).filter(Boolean).slice(0, 24)
      let room = 5 * MB
      await each(want, async (path) => {
        const bytes = await load(path)
        const type = bytes && (shapeOf(bytes)?.type ?? (path.endsWith('.svg') ? 'image/svg+xml' : ''))
        if (!bytes || !/png|jpeg|gif|svg/.test(type || '') || bytes.length > 2 * MB || (room -= bytes.length) < 0) return
        if (type !== 'image/svg+xml') return void pictures.set(path, `data:${type};base64,${b64(bytes)}`)
        // Checked again: people can put any svg on a board
        const drawing = drawingOf(new TextDecoder().decode(bytes))
        if (typeof drawing !== 'string') pictures.set(path, new TextDecoder().decode(drawing.bytes))
      })
      const names = (t: Pick<Thing, 'kind' | 'f'>) => {
        const b = t.kind === 'board' && all.find((x) => x.id === t.f.board)
        return b ? nameOf(b) : String(t.f.title ?? 'A board')
      }
      const draw = () => drawBoard(things, { dark: a.dark === true, around, pictures, names })
      const drawn = draw()
      let png = await outside.png(drawn.svg)
      if (!png) {
        // Most likely a drawing it can't read: the rest is still worth seeing
        for (const [path, src] of pictures) if (src.startsWith('<svg')) pictures.delete(path)
        png = await outside.png(draw().svg)
      }
      const lie = overlaps(things)
      const grey = want.filter((p) => !pictures.has(p)).length
      const about = {
        board: board.id,
        ...(drawn.scale < 0.55 && !one && { small: 'The words are too small to read here. Look at one card or column with card.' }),
        ...(grey && { grey: `${grey} pictures are on the board but couldn't be drawn here (too big, or WebP). People see them. Look at one with card.` }),
        ...(lie.length && { on_top_of_each_other: lie }),
      }
      return { __content: [...(png ? [{ type: 'image', data: png, mimeType: 'image/png' }] : [{ type: 'text', text: "The picture couldn't be made this time. read_board still says where everything is." }]), { type: 'text', text: JSON.stringify(about) }] }
    },
  },

  board_upload: {
    description: 'Put a picture or file you have on disk on a BeaverBoard board: this gives an address to send it to, good for two hours. Send it with the command it gives, then add_to_board with kind image or file and that file name. Needs a shell that can reach Supabase. For a picture that is on the web, skip this and give add_to_board its url.',
    input: {
      board: { type: 'string', description: 'Board name, id or link.' },
      name: { type: 'string', description: 'The file name with its ending, like render.png. 25 MB at most.' },
    },
    required: ['board', 'name'],
    change: true,
    run: async (me: Me, a: Any) => {
      const { board } = await boardOf(me, a.board)
      const ext = /\.([a-z0-9]{1,8})$/i.exec(String(a.name))?.[1].toLowerCase()
      if (!ext) throw new BeaverSay('The name needs an ending, like render.png.')
      const file = `${board.id}/${newId()}.${ext}`
      const { data, error } = await me.db.storage.from('boards').createSignedUploadUrl(file)
      if (error || !data) throw new BeaverSay("You can't add files to this board.")
      const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', pdf: 'application/pdf' }[ext] ?? 'application/octet-stream'
      return { file, send: `curl -f -X PUT -H 'content-type: ${type}' -H 'cache-control: max-age=31536000' --data-binary @YOUR_FILE '${data.signedUrl}'`, then: `add_to_board with { "kind": "image", "file": "${file}", "text": "a caption" }` }
    },
  },
}
