// Pictures, rows and Claude's view of a board, on a throwaway Postgres in memory.
// node --experimental-strip-types --no-warnings scripts/beaver/looks.test.mjs
// The last checks draw the real picture, when @resvg/resvg-wasm is on NODE_PATH too.
import { readFileSync } from 'node:fs'
import { drawingOf, shapeOf } from '../../supabase/functions/mcp/pictures.ts'
import { outside } from '../../supabase/functions/mcp/beaver.ts'
import { arrange, boxes, overlaps } from '../../supabase/functions/mcp/layout.ts'
import { cloud } from './cloud.mjs'
import { claudeOn, realPng } from './tools.mjs'

let bad = 0
const ok = (name, v, more = '') => {
  if (!v) bad++
  console.log(`${v ? 'pass' : 'FAIL'}  ${name}${v ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`.slice(0, 900)}`)
}
const file = (f) => readFileSync(new URL(`../../public/${f}`, import.meta.url))

// What a file is comes from its bytes, never from what the site says
const png = shapeOf(new Uint8Array(file('logo.png')))
ok('a png and its size', png?.type === 'image/png' && png.w > 100 && png.h > 100, png)
ok('a webp and its size', shapeOf(new Uint8Array(file('guide/cal-board.webp')))?.type === 'image/webp')
ok('a page that says it’s a picture isn’t one', shapeOf(new TextEncoder().encode('<html><body>Not found</body></html>'.padEnd(400))) === null)
ok('half a file doesn’t break it', [0, 3, 11, 20].every((n) => shapeOf(new Uint8Array(file('logo.png')).slice(0, n)) === null))

// Drawings
const svg = (inside, head = 'viewBox="0 0 200 100"') => drawingOf(`<svg ${head}>${inside}</svg>`)
const text = (d) => (typeof d === 'string' ? d : new TextDecoder().decode(d.bytes))
ok('a drawing gets what browsers need', /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="200" height="100" viewBox/.test(text(svg('<rect width="9" height="9"/>'))), text(svg('<rect width="9" height="9"/>')))
ok('styles, gradients and comments are fine', typeof svg('<!-- a > b --><style>text > tspan { fill: red }</style><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect fill="url(#g)" width="5" height="5"/><text>a &amp; b &#8364;</text>') !== 'string', svg('<!-- a > b --><style>text > tspan { fill: red }</style><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect fill="url(#g)" width="5" height="5"/><text>a &amp; b &#8364;</text>'))
for (const [what, inside] of Object.entries({
  'a script': '<script>alert(1)</script>',
  'a handler': '<rect onclick="x()" width="1" height="1"/>',
  'a picture from outside': '<image href="https://evil.com/a.png"/>',
  'a style from outside': '<style>@import "https://evil.com/a.css"</style>',
  'a fill from outside': '<rect fill="url(https://evil.com/a)"/>',
  'a page in it': '<foreignObject><p>hi</p></foreignObject>',
  'a tag never closed': '<g><rect width="1" height="1"/>',
  'tags closed in the wrong order': '<g><text>a</g></text>',
  'a loose &': '<text>nuts & bolts</text>',
  'a loose <': '<text>a < b</text>',
  'an attribute without quotes': '<rect width=5 />',
})) ok(`refused: ${what}`, typeof svg(inside) === 'string', text(svg(inside)))
ok('refused: no size', typeof svg('<rect/>', '') === 'string')

// Rows
const note = (id, n = 30) => ({ id, kind: 'note', f: { text: 'word '.repeat(n) }, s: {} })
const pic = (id, w, h) => ({ id, kind: 'image', f: { path: 'x/y.png', iw: w, ih: h }, s: {} })
const rows = [[pic('a', 1600, 900), pic('b', 900, 1600), pic('c', 1000, 1000)], [note('d'), note('e', 60)], [note('f'), note('g'), note('h')]]
arrange(rows, () => [], [100, 50])
const at = boxes(rows.flat())
const end = (r) => Math.max(...r.map((t) => at.get(t.id).x + at.get(t.id).w))
ok('nothing on top of anything', !overlaps(rows.flat()).length)
ok('rows start and end on one line', rows.every((r) => at.get(r[0].id).x === 100) && Math.abs(end(rows[1]) - end(rows[2])) < 4, rows.map(end))
ok('pictures in a row are equally high', Math.max(...rows[0].map((t) => at.get(t.id).h)) - Math.min(...rows[0].map((t) => at.get(t.id).h)) < 4, rows[0].map((t) => at.get(t.id)))

// On a board
const c = await cloud()
const me = '00000000-0000-4000-8000-000000000001'
const page = (html) => ({ type: 'text/html', bytes: Buffer.from(html) })
const call = claudeOn(c, me, {
  'https://a.com/logo.png': { type: 'image/png', bytes: file('logo.png') },
  'https://a.com/liar.png': { type: 'image/png', bytes: Buffer.from('<html>blocked</html>'.padEnd(300)) },
  'https://a.com/page': page('<title>Team</title><meta property="og:image" content="/logo.png">'),
})
const tries = async (n, a) => call(n, a).catch((e) => ({ error: e.message, kind: e.constructor.name }))
const p = await tries('add_to_board', { new_project: 'Pictures', cards: [
  { kind: 'heading', key: 'h', text: 'Pictures' },
  { kind: 'image', key: 'web', url: 'https://a.com/logo.png', text: 'Logo' },
  { kind: 'image', key: 'page', url: 'https://a.com/page' },
  { kind: 'image', key: 'svg', svg: '<svg viewBox="0 0 400 200"><style>.a{fill:#fe6a00}</style><rect class="a" width="400" height="200"/><text x="20" y="60" font-size="30">Torque</text></svg>' },
  { kind: 'image', key: 'gone', url: 'https://a.com/gone.png' },
  { kind: 'image', key: 'liar', url: 'https://a.com/liar.png' },
  { kind: 'image', key: 'bad', svg: '<svg viewBox="0 0 4 4"><g></svg>' },
  { kind: 'arrow', from: 'gone', to: 'web' },
] })
ok('pictures go on, what fails is said', p.added?.filter((x) => x.kind === 'image').map((x) => x.key).join() === 'web,page,svg' && p.left_out?.map((x) => x.key ?? x.kind).join() === 'gone,liar,bad,arrow' && p.left_out.every((x) => x.why), p)
const id = Object.fromEntries((p.added ?? []).map((x) => [x.key, x.card]))
ok('the files are on the board’s own shelf', [...c.files.keys()].length === 3 && [...c.files.keys()].every((k) => k.startsWith(`${p.board}/`)), [...c.files.keys()])
const up = await tries('board_upload', { board: p.board, name: 'render.PNG' })
ok('an address to send a file to', up.file?.startsWith(`${p.board}/`) && up.file.endsWith('.png') && /curl/.test(up.send), up)
c.files.set(up.file, { type: 'image/png', body: file('logo.png') })
await c.as(me, "insert into storage.objects values ('boards', $1)", [up.file])
const sent = await tries('add_to_board', { board: p.board, cards: [{ kind: 'image', file: up.file }, { kind: 'image', file: 'otherboard1/abc.png' }] })
ok('the sent file as a card, never one from another board', sent.added?.length === 1 && sent.left_out?.length === 1, sent)
const b = await tries('read_board', { board: p.board })
ok('reading says sizes, and nothing overlaps', b.cards?.every((x) => x.in || (x.w > 0 && x.h > 0)) && !b.on_top_of_each_other, b)
const two = await tries('change_board', { board: p.board, changes: [{ card: id.svg, x: b.cards.find((x) => x.card === id.web).x, y: b.cards.find((x) => x.card === id.web).y }] })
const seen = await tries('read_board', { board: p.board })
ok('a card moved onto another makes room', !two.error && (seen.on_top_of_each_other?.length ?? 0) === 0, [two, seen.on_top_of_each_other])
let drawn = true
try { await realPng() } catch { drawn = false }
if (!drawn) console.log('      no @resvg/resvg-wasm here: the picture itself isn’t checked')
else {
  const see = await tries('see_board', { board: p.board })
  ok('Claude sees the board', shapeOf(new Uint8Array(Buffer.from(see.__content?.[0]?.data ?? '', 'base64')))?.type === 'image/png', see)
  const close = await tries('see_board', { board: p.board, card: id.web })
  ok('and one picture on its own', close.__content?.[0]?.mimeType === 'image/png')
  // A drawing the picture maker chokes on must not cost the rest
  const real = outside.png
  outside.png = async (s) => (s.includes('Torque') ? null : real(s))
  ok('a drawing it can’t read doesn’t cost the rest', (await tries('see_board', { board: p.board })).__content?.[0]?.type === 'image')
  outside.png = async () => null
  ok('no picture at all is said', /couldn't be made/.test((await tries('see_board', { board: p.board })).__content?.[0]?.text))
}
console.log(bad ? `${bad} to look at` : 'all good')
process.exitCode = bad ? 1 : 0
