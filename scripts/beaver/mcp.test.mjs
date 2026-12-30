// Claude's four board tools on a throwaway Postgres in memory: what they read, write and refuse.
// node --experimental-strip-types --no-warnings scripts/beaver/mcp.test.mjs
import { createRequire } from 'node:module'
import { beaverTools } from '../../supabase/functions/mcp/beaver.ts'
import { BASE_SQL, SQL } from './cloud.mjs'

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')
const db = await PGlite.create()
let bad = 0
const ok = (name, v, more = '') => {
  if (!v) bad++
  console.log(`${v ? 'pass' : 'FAIL'}  ${name}${v ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more)}`.slice(0, 900)}`)
}
await db.exec(BASE_SQL + SQL)
await db.exec('alter table public.profiles add column name text; grant select on public.profiles to authenticated')
const [ME, OTHER] = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002']
await db.exec(`insert into public.profiles (id, name) values ('${ME}', 'Dana'), ('${OTHER}', 'Tal')`)
const run = async (uid, sql, args) => {
  await db.exec(`reset role; select set_config('app.uid', '${uid}', false); set role authenticated`)
  try {
    return { data: (await db.query(sql, args)).rows, error: null }
  } catch (e) {
    return { data: null, error: { code: e.code, message: e.message } }
  } finally {
    await db.exec('reset role')
  }
}
/** The little of supabase-js the tools use. */
const as = (id) => ({ id, name: 'x', db: {
  rpc: (fn, a) => run(id, `select * from ${fn}(${Object.keys(a).map((k, i) => `${k} => $${i + 1}`)})`, Object.values(a).map((v) => (typeof v === 'object' ? JSON.stringify(v) : v))),
  from: (t) => ({ select: (c) => ({ order: () => ({ range: (x, y) => run(id, `select ${c} from ${t} order by id offset ${x} limit ${y - x + 1}`) }), in: (k, v) => run(id, `select ${c} from ${t} where ${k} = any($1)`, [v]) }) }),
} })
const call = async (name, a, who = ME) => {
  try {
    return await beaverTools[name].run(as(who), a)
  } catch (e) {
    return { error: e.message, kind: e.constructor.name }
  }
}

const p = await call('add_to_board', { new_project: 'Climber', cards: [
  { kind: 'heading', text: 'Climber ideas' },
  { kind: 'column', key: 'c', title: 'Concepts' },
  { kind: 'note', key: 'n', in: 'c', text: 'Hooks on <b>arms</b>', color: 'yellow' },
  { kind: 'todo', key: 't', title: 'Next', items: [{ text: 'Sketch' }, { text: 'Measure', done: true }] },
  { kind: 'table', key: 'w', title: 'Weights', rows: [['Part', 'kg'], ['Arm', 2.4]] },
  { kind: 'doc', key: 'd', title: 'Rules', text: '# Limits\nNo **more** than [this](https://a.com/x)\n- one\n- [x] two\n<script>alert(1)</script>' },
  { kind: 'link', url: 'https://www.team254.com', title: '254' },
  { kind: 'board', key: 'b', title: 'Hooks' },
  { kind: 'arrow', from: 'n', to: 't', label: 'then' },
  { kind: 'comment', on: 'n', text: 'Check the size' },
] })
ok('a project with one of every kind', p.added?.length === 10, p)
const id = Object.fromEntries((p.added ?? []).filter((x) => x.key).map((x) => [x.key, x.card]))
let r = await call('read_board', { board: 'climber' })
const find = (c) => r.cards?.find((x) => x.card === c)
ok('it reads back the same', find(id.n)?.text === '«Hooks on <b>arms</b>»' && find(id.n).in === id.c && find(id.t).items.map((x) => `${x.text}${x.done}`).join() === '«Sketch»false,«Measure»true' && find(id.w).rows[1][1] === '«2.4»' && find(id.b).name === '«Hooks»', r)
ok('a document, with its markup', /# Limits\nNo \*\*more\*\* than \[this\]\(https:\/\/a\.com\/x\)\n- one\n- \[x\] two\n<script>/.test(find(id.d)?.text ?? ''), find(id.d))
const raw = Object.values((await db.query('select f from bb_things where id = $1', [id.d])).rows[0].f).join()
ok('nothing in a document can run', !/<script/.test(raw) && /&lt;script/.test(raw), raw)
ok('arrows and comments', r.arrows?.[0]?.label === '«then»' && r.comments?.[0]?.by === 'Dana' && r.comments[0].on === id.n, r.comments)
const at = r.cards.filter((x) => x.x !== undefined)
ok('laid out apart', new Set(at.map((x) => `${x.x},${x.y}`)).size === at.length && at.every((x) => Number.isFinite(x.x) && Number.isFinite(x.y)), at)
const right = Math.max(...at.map((x) => x.x))
const more = await call('add_to_board', { board: p.board, cards: [{ kind: 'note', text: 'Later' }, { kind: 'note', text: 'In it', in: id.c }] })
r = await call('read_board', { board: p.board })
ok('added next to what’s there, not on it', find(more.added[0].card).x > right && find(more.added[1].card).in === id.c)
const line = find(id.t).items[0].item
const c = await call('change_board', { board: 'Climber', changes: [
  { card: id.n, append: 'and a winch', color: 'none' },
  { card: id.t, items: [{ item: line, done: true }, { text: 'Print' }] },
  { card: id.w, cells: [{ row: 2, column: 2, value: '2.1' }, { row: 4, column: 3, value: 'new' }] },
  { card: id.d, text: 'Only this' },
  { card: more.added[0].card, delete: true },
] })
r = await call('read_board', { board: p.board })
ok('changes', c.changed === 5 && find(id.n).text === '«Hooks on <b>arms</b>\nand a winch»' && !find(id.n).color && find(id.t).items.map((x) => x.done).join() === 'true,true,false' && find(id.w).rows[1][1] === '«2.1»' && find(id.w).rows[3][2] === '«new»' && find(id.d).text === '«Only this»' && !find(more.added[0].card), [c, r])
ok('an old version is kept', (await db.query("select 1 from bb_log where thing = $1", [id.n])).rows.length >= 1)
const f = await call('list_boards', { find: 'winch' })
ok('found by its words', f.found?.length === 1 && f.found[0].card === id.n, f)
const l = await call('list_boards', {})
ok('projects with what’s in them', l.projects?.length === 1 && l.projects[0].boards_inside?.[0]?.name === '«Hooks»', l)
// Refusals
const says = async (n, a, re, who) => {
  const e = await call(n, a, who)
  ok(`${n} refuses: ${re.source}`, e.kind === 'BeaverSay' && re.test(e.error), e)
}
await says('read_board', { board: 'Nothing' }, /no board called/)
await says('add_to_board', { board: 'Climber', cards: [{ kind: 'link', url: 'javascript:alert(1)' }] }, /web address/)
await says('add_to_board', { board: 'Climber', cards: [{ kind: 'note', in: id.n }] }, /isn't a column/)
await says('change_board', { board: 'Climber', changes: [{ card: 'nope', text: 'x' }] }, /no card nope/)
await run(ME, 'select * from bb_apply($1, $2)', [p.board, JSON.stringify([{ id: id.w, kind: 'table', f: { lock: true }, at: `${(Date.now() + 1000).toString(36).padStart(9, '0')}.a` }, { id: id.t, kind: 'todo', f: { [`k:${line}`]: 'task-1' }, at: `${(Date.now() + 1000).toString(36).padStart(9, '0')}.a` }])])
await says('change_board', { board: 'Climber', changes: [{ card: id.w, title: 'x' }] }, /locked/)
await says('change_board', { board: 'Climber', changes: [{ card: id.t, items: [{ item: line, done: false }] }] }, /update_task/)
await run(ME, 'select * from bb_apply($1, $2)', [p.board, JSON.stringify([{ id: id.t, kind: 'todo', f: { [`k:${line}`]: 'change:chg-1' }, at: `${(Date.now() + 2000).toString(36).padStart(9, '0')}.a` }])])
await says('change_board', { board: 'Climber', changes: [{ card: id.t, items: [{ item: line, done: false }] }] }, /mark_change/)
ok('a line that is a change says which', JSON.stringify(await call('read_board', { board: 'Climber' })).includes('"steamhub_change":"chg-1"'))
ok('open to the team: someone else can read it', (await call('read_board', { board: 'Climber' }, OTHER)).cards?.length > 5)
await run(ME, 'select * from bb_shelf($1)', [JSON.stringify([{ id: p.board, kind: 'board', f: { open: false, [`p:${OTHER}`]: 'viewer' }, at: `${(Date.now() + 1000).toString(36).padStart(9, '0')}.a` }])])
await says('change_board', { board: 'Climber', changes: [{ card: id.n, text: 'x' }] }, /can't change this board/, OTHER)
await run(ME, 'select * from bb_shelf($1)', [JSON.stringify([{ id: p.board, kind: 'board', f: { [`p:${OTHER}`]: null }, at: `${(Date.now() + 2000).toString(36).padStart(9, '0')}.a` }])])
await says('read_board', { board: p.board }, /no board called/, OTHER)
ok('private: not found, not listed', !(await call('list_boards', { find: 'winch' }, OTHER)).found?.length && !(await call('list_boards', {}, OTHER)).projects?.length)
console.log(bad ? `${bad} to look at` : 'all good')
process.exitCode = bad ? 1 : 0
