// BeaverBoard for Claude: which boards there are, what's on one, adding to it and changing it. Everything
// goes through the same database functions as the app (bb_read, bb_apply, bb_shelf), as the signed-in
// person, so Claude opens and changes only what that person can. What changes shows up live on the board,
// and its history keeps the version from before.
//
// No packages in here, so scripts/beaver/mcp.test.mjs can run it.

// deno-lint-ignore no-explicit-any
type Any = any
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
    case 'link': return { ...base, title: said(f.title), url: said(f.url), about: said(f.about), note: said(f.note), cells: said(f.cells) }
    default: return { ...base, title: said(f.title), text: said(f.text), name: said(f.name), url: said(f.url), place: said(f.place), hex: said(f.hex), note: said(f.note) }
  }
}

// ---------- where new cards go ----------

const wide = (t: { kind: string; f: Fields }) => Number(t.f.w) || ({ column: 280, table: 420, board: 156, heading: 300, image: 340, video: 340, map: 340, sketch: 340 }[t.kind] ?? 260)
const lettersHigh = (s: unknown, w = 226) => String(s ?? '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 7.6) / w)), 0) * 23
function high(t: { kind: string; f: Fields }, inside: { kind: string; f: Fields }[] = []): number {
  const f = t.f
  if (Number(f.h)) return Number(f.h)
  switch (t.kind) {
    case 'column': return Math.max(128, 60 + inside.reduce((n, x) => n + high(x) + 8, 0))
    case 'todo': return 80 + keys(f, 't:').reduce((n, i) => n + lettersHigh(f[`t:${i}`], 190) + 10, 0)
    case 'table': return 50 + keys(f, 'r:').length * 36
    case 'doc': return 250
    case 'image': case 'video': case 'map': case 'sketch': return 300
    case 'board': return 150
    case 'heading': return 52
    case 'link': return f.pic ? 340 : 90
    default: return 40 + lettersHigh(f.text ?? f.note)
  }
}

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

const KINDS = ['note', 'todo', 'heading', 'column', 'doc', 'table', 'link', 'board', 'arrow', 'comment']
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
    description: 'Everything on one BeaverBoard board: its cards with their text, to-dos, tables and documents, what is in which column, the arrows between them and the comments. x and y are pixels, right and down.',
    input: { board: { type: 'string', description: 'Board name, id or link.' } },
    required: ['board'],
    run: async (me: Me, a: Any) => {
      const { board, all } = await boardOf(me, a.board)
      const things = ((await rpc(me, 'bb_read', { b: board.id })) as Thing[]).filter((t) => t.f.gone !== true)
      const name = (id: unknown) => all.find((b) => b.id === id)
      const talk = things.filter((t) => t.kind === 'comment' && t.f.text)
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
        cards: order.map((t) => (t.kind === 'board' ? { ...card(t), name: name(t.f.board) ? said(nameOf(name(t.f.board)!)) : 'A board this person can’t open' } : card(t))),
        arrows: things.filter((t) => t.kind === 'arrow').map(card),
        comments: talk.map((t) => ({ comment: t.id, on: t.f.on ?? undefined, answers: t.f.re ?? undefined, by: people.get(String(t.f.by)) ?? 'Someone', text: said(t.f.text), done: t.f.done === true })),
      }
    },
  },

  add_to_board: {
    description: `Put cards on a BeaverBoard board, or start a new project. ${CONFIRM}Kinds: note (text), todo (title, items), heading (text), column (title), doc (title, text in Markdown), table (title, rows, first row the headings), link (url, title), board (title: a new board inside this one), arrow (from, to, label), comment (text, on). Give a card a key to put others in it (in, for a column) or point arrows at it in the same call. Leave x and y out and they are laid out in free space. Group related cards in columns.`,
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
            url: { type: 'string' },
            color: { type: 'string', enum: COLORS },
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
      const inner: { id: string; title: string }[] = []
      for (const c of list) {
        if (!KINDS.includes(c?.kind)) throw new BeaverSay(`Kinds are ${KINDS.join(', ')}.`)
        const id = newId()
        if (c.key) {
          if (ids.has(c.key)) throw new BeaverSay(`Two cards have the key "${c.key}".`)
          ids.set(c.key, id)
        }
        made.push({ id, kind: c.kind, f: {}, s: {} })
      }
      const find = (k: unknown, what: string, kind?: string) => {
        const id = ids.get(String(k)) ?? String(k)
        const t = made.find((x) => x.id === id) ?? old.find((x) => x.id === id)
        if (!t || (kind && t.kind !== kind)) throw new BeaverSay(`${what} "${k}" isn't ${kind ? `a ${kind}` : 'a card'} on this board.`)
        return t
      }
      list.forEach((c, i) => {
        const t = made[i]
        const f = t.f
        const title = String(c.title ?? '').slice(0, 300)
        const text = String(c.text ?? '').slice(0, 100_000)
        if (c.color && !['heading', 'arrow', 'comment'].includes(c.kind)) f.color = colorOf(c.color)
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
        else if (c.kind === 'board') {
          f.board = newId()
          inner.push({ id: String(f.board), title: title || text || 'New board' })
        }
        if (c.in) {
          const col = find(c.in, 'in', 'column')
          if (c.kind === 'column') throw new BeaverSay('A column can’t go in a column.')
          f.in = col.id
          f.o = Math.max(0, ...[...old, ...made].filter((x) => x.f.in === col.id && x !== t).map((x) => Number(x.f.o ?? 0))) + 1
        }
      })
      // To the right of what's there, in lanes from the top
      const flat = old.filter((t) => !t.f.in && typeof t.f.x === 'number' && !['arrow', 'ink', 'comment'].includes(t.kind))
      let x = flat.length ? Math.max(...flat.map((t) => Number(t.f.x) + wide(t))) + 60 : 0
      const top = flat.length ? Math.min(...flat.map((t) => Number(t.f.y))) : 0
      let y = top
      let lane = 0
      list.forEach((c, i) => {
        const t = made[i]
        if (t.f.in || c.kind === 'arrow' || c.kind === 'comment') return
        if (typeof c.x === 'number' && typeof c.y === 'number') return Object.assign(t.f, { x: Math.round(c.x), y: Math.round(c.y) })
        const h = high(t, made.filter((k) => k.f.in === t.id))
        // Columns stand side by side; the rest go under each other until a lane is full
        if (y > top && (c.kind === 'column' || y + h > top + 760)) {
          x += lane + 30
          y = top
          lane = 0
        }
        Object.assign(t.f, { x: Math.round(x), y: Math.round(y) })
        y += h + 30
        lane = Math.max(lane, wide(t))
        if (c.kind === 'column') y = top + 1e6
      })
      const shelf: Any[] = []
      if (!there) shelf.push({ id: board, kind: 'board', at: stamp(), f: { title: String(a.new_project).slice(0, 200), icon: 'squares-four', color: 'steel', parent: null, made: Date.now(), n: made.length, out: false, gone: false } })
      inner.forEach((b) => shelf.push({ id: b.id, kind: 'board', at: stamp(), f: { title: b.title.slice(0, 200), icon: 'squares-four', color: 'steel', parent: board, made: Date.now(), n: 0, out: false, gone: false } }))
      if (shelf.length) await rpc(me, 'bb_shelf', { ops: shelf })
      if (made.length) await rpc(me, 'bb_apply', { b: board, ops: made.map((t) => ({ id: t.id, kind: t.kind, f: { gone: false, ...t.f }, at: stamp() })) })
      if (there) {
        const n = [...old, ...made].filter((t) => !['arrow', 'ink', 'comment'].includes(t.kind)).length
        await rpc(me, 'bb_shelf', { ops: [{ id: board, kind: 'board', f: { n }, at: stamp() }] }).catch(() => {})
      }
      return { added: made.map((t, i) => ({ card: t.id, kind: t.kind, ...(list[i].key && { key: list[i].key }), ...(t.f.board && { board: t.f.board }) })), board, link: link(board) }
    },
  },

  change_board: {
    description: `Change cards on a BeaverBoard board: text, titles, ticks, table cells, color, place, or delete them. Read the board first for the ids. ${CONFIRM}Ask before deleting anything; the board's History can bring it back. A to-do line with a steamhub_task is ticked with update_task instead, one with a steamhub_change with mark_change.`,
    input: {
      board: { type: 'string', description: 'Board name, id or link.' },
      changes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            card: { type: 'string', description: 'The card id, from read_board.' },
            text: { type: 'string', description: 'New text. For a doc: all of it, in Markdown.' },
            append: { type: 'string', description: 'Text to add at the end of a note or a doc.' },
            title: { type: 'string' },
            url: { type: 'string' },
            label: { type: 'string', description: "An arrow's label." },
            color: { type: 'string', description: `${COLORS.join(', ')}, or none.` },
            items: { type: 'array', description: 'To-do lines: with item to change one, without it to add one.', items: { type: 'object', properties: { item: { type: 'string' }, text: { type: 'string' }, done: { type: 'boolean' }, remove: { type: 'boolean' } } } },
            cells: { type: 'array', description: 'Table cells, counted from 1. A row or column past the end is added.', items: { type: 'object', properties: { row: { type: 'number' }, column: { type: 'number' }, value: { type: 'string' } }, required: ['row', 'column', 'value'] } },
            in: { type: 'string', description: 'Move it into this column, or "out" of its column.' },
            x: { type: 'number' },
            y: { type: 'number' },
            delete: { type: 'boolean' },
          },
          required: ['card'],
        },
      },
    },
    required: ['board', 'changes'],
    change: true,
    run: async (me: Me, a: Any) => {
      const { board } = await boardOf(me, a.board)
      const list: Any[] = Array.isArray(a.changes) ? a.changes : []
      if (!list.length || list.length > 100) throw new BeaverSay('Give between 1 and 100 changes.')
      const things = ((await rpc(me, 'bb_read', { b: board.id })) as Thing[]).filter((t) => t.f.gone !== true)
      const by = new Map(things.map((t) => [t.id, t]))
      const ops: Any[] = []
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
          if (!['note', 'heading', 'comment', 'link'].includes(t.kind)) throw new BeaverSay(`Card ${t.id} is a ${t.kind}: it has no text to change that way.`)
          const field = t.kind === 'link' ? 'note' : 'text'
          f[field] = [text ?? now[field], c.append].filter(Boolean).join('\n')
        }
        if (c.url !== undefined) {
          if (!['link', 'video'].includes(t.kind)) throw new BeaverSay(`Card ${t.id} has no address.`)
          Object.assign(f, { url: webUrl(c.url), ...(t.kind === 'link' && { pic: null, about: null, cells: null, range: null }) })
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
        if (!Object.keys(f).length) throw new BeaverSay(`Nothing to change was given for card ${t.id}.`)
        ops.push({ id: t.id, kind: t.kind, f, at: stamp([t]) })
      }
      await rpc(me, 'bb_apply', { b: board.id, ops })
      return { changed: list.length, link: link(board.id), undo: "The board's History has the version from before." }
    },
  },
}
