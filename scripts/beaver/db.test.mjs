// Runs supabase/migrations/20261230144224_beaverboard.sql on a throwaway Postgres in memory and checks who can do what.
// Never touches the real database.   node --experimental-strip-types --no-warnings scripts/beaver/db.test.mjs
import { createRequire } from 'node:module'
import { merge } from '../../src/beaver/model.ts'
import { BASE_SQL, SQL } from './cloud.mjs'

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')
const db = await PGlite.create()
let bad = 0
const ok = (name, v, more = '') => {
  if (!v) bad++
  console.log(`${v ? 'pass' : 'FAIL'}  ${name}${v ? '' : `  ${more}`}`)
}
const P = Object.fromEntries(['owner', 'member', 'friend', 'viewer', 'admin', 'banned', 'talker'].map((n, i) => [n, `00000000-0000-4000-8000-00000000000${i + 1}`]))
await db.exec(BASE_SQL + SQL)
await db.exec(`insert into public.profiles values ${Object.entries(P).map(([n, id]) => `('${id}', ${n === 'banned'}, ${n === 'admin'})`).join()}`)

const as = async (who, sql, args = [], topic = '') => {
  await db.exec(`reset role; select set_config('app.uid', '${P[who] ?? ''}', false), set_config('app.topic', '${topic}', false); set role ${who === 'anon' ? 'anon' : 'authenticated'}`)
  try {
    return (await db.query(sql, args)).rows
  } catch (e) {
    return String(e.message)
  } finally {
    await db.exec('reset role')
  }
}
const no = (r) => typeof r === 'string' || r.length === 0
const T = (ms, me = 'a') => `${ms.toString(36).padStart(9, '0')}.${me}`
const now = Date.now()
const op = (f, at, id = 'card') => ({ id, kind: 'note', f, at })
const apply = (who, board, ops) => as(who, 'select * from bb_apply($1, $2)', [board, JSON.stringify(ops)])

const shelf = (who, id, f, at = T(Date.now())) => as(who, 'select * from bb_shelf($1)', [JSON.stringify([{ id, kind: 'board', f, at }])])
const sees = async (who, id) => (await as(who, 'select id from bb_boards where id = $1', [id])).length === 1
let clock = now - 5000
const next = () => T((clock += 1))
const SHOOT = 'shooter00001', board = 'climber00001', inside = 'climber00002', loose = 'climber00003'

ok('any member can make a project, and owns it', (await shelf('member', SHOOT, { title: 'Shooter', parent: null }, next()))[0]?.owner === P.member)
ok('a banned person cannot', no(await shelf('banned', 'banned000001', { title: 'x', parent: null }, next())))
await shelf('owner', board, { title: 'Climber', parent: null }, next())
await shelf('friend', inside, { title: 'Hooks', parent: board }, next())
await shelf('friend', loose, { title: 'Winch', parent: inside }, next())
ok('open: anyone on the team edits', (await apply('member', board, [op({ text: 'hi', x: 1 }, next())])).length === 1 && (await shelf('member', board, { title: 'Climb' }, next()))[0]?.f.title === 'Climb')
ok('signed out: nothing', no(await as('anon', 'select * from bb_boards')) && no(await as('anon', 'select * from bb_apply($1, $2)', [board, '[]'])) && no(await as('anon', 'select * from bb_shelf($1)', ['[]'])))
ok('banned: nothing', no(await as('banned', 'select * from bb_things')) && no(await apply('banned', board, [op({ x: 2 }, next())])) && no(await as('banned', 'select * from bb_read($1)', [board])))
ok('only the owner decides who opens it', no(await shelf('member', board, { open: false }, next())) && no(await shelf('member', board, { [`p:${P.member}`]: 'editor' }, next())) && no(await shelf('member', board, { out: true }, next())))
ok('a made-up role is refused', no(await shelf('owner', board, { [`p:${P.friend}`]: 'owner' }, next())) && no(await shelf('owner', board, { open: 'no' }, next())))
ok("a board inside can't have its own people", no(await shelf('owner', inside, { open: true }, next())))

await shelf('owner', board, { open: false, [`p:${P.friend}`]: 'editor', [`p:${P.viewer}`]: 'viewer', [`p:${P.talker}`]: 'commenter' }, next())
await apply('owner', inside, [op({ text: 'in' }, next())])
for (const who of ['member', 'admin']) {
  for (const t of ['bb_boards', 'bb_things', 'bb_log']) ok(`private: ${who} sees nothing in ${t}`, no(await as(who, `select * from ${t} ${t === 'bb_boards' ? `where project = '${board}'` : ''}`)))
  ok(`private: ${who} can't read or change it, nor what's inside`, no(await as(who, 'select * from bb_read($1)', [inside])) && no(await apply(who, inside, [op({ x: 5 }, next())])) && no(await shelf(who, inside, { title: 'x' }, next())))
  ok(`private: ${who} can't put a board in it`, no(await shelf(who, 'sneaky000001', { parent: board }, next())))
}
ok('an invited editor can', (await apply('friend', board, [op({ x: 7 }, next())]))[0]?.f.x === 7)
ok('a viewer reads, and cannot change it', (await as('viewer', 'select * from bb_read($1)', [board])).length === 1 && no(await apply('viewer', board, [op({ x: 9 }, next())])) && no(await shelf('viewer', board, { title: 'x' }, next())))

const say = (who, id, f, b = board) => as(who, 'select * from bb_apply($1, $2)', [b, JSON.stringify([{ id, kind: 'comment', f, at: next() }])])
ok('a commenter comments', (await say('talker', 'c1', { by: P.talker, text: 'Nice', on: 'card' })).length === 1)
ok('and nothing else', no(await apply('talker', board, [op({ x: 1 }, next())])) && no(await apply('talker', board, [op({ x: 1 }, next(), 'new')])) && no(await say('talker', 'card', { by: P.talker, text: 'x' })))
ok('a viewer cannot comment', no(await say('viewer', 'c2', { by: P.viewer, text: 'x' })))
ok("nobody signs with someone else's name", no(await say('friend', 'c3', { by: P.talker, text: 'x' })) && no(await say('friend', 'c4', { text: 'x' })) && no(await say('talker', 'c1', { by: P.friend })))
ok("nobody rewrites someone else's comment", no(await say('owner', 'c1', { text: 'Bad' })))
ok('anyone who can comment closes one', (await say('owner', 'c1', { done: true })).length === 1)
await say('owner', 'c5', { by: P.owner, text: 'mine' })
ok("a commenter can't delete another's, an editor can", no(await say('talker', 'c5', { gone: true })) && (await say('friend', 'c5', { gone: true })).length === 1)

await shelf('friend', loose, { parent: null }, next())
ok('taken out of a private project it stays private', !(await sees('member', loose)) && (await sees('friend', loose)) && (await as('owner', 'select owner, project from bb_boards where id = $1', [loose]))[0]?.owner === P.owner)
ok("it can't go inside itself", no(await shelf('owner', board, { parent: inside }, next())))
await shelf('owner', board, { parent: SHOOT }, next())
ok('put in an open project it opens, with what is inside', (await sees('member', board)) && (await sees('admin', inside)))
await shelf('owner', board, { parent: null }, next())
await shelf('owner', board, { open: false, [`p:${P.friend}`]: 'editor', [`p:${P.viewer}`]: 'viewer' }, next())
ok('someone taken off loses it', (await sees('friend', inside)) && (await shelf('owner', board, { [`p:${P.friend}`]: null }, next())).length === 1 && !(await sees('friend', inside)))
await shelf('owner', board, { [`p:${P.friend}`]: 'editor' }, next())

ok('nobody writes past the two functions', no(await as('owner', "update bb_things set f = '{}' returning id")) && no(await as('owner', "update bb_boards set f = '{}' returning id")) && no(await as('owner', 'delete from bb_log returning n')))
const log = await as('owner', "select who from bb_log where board = $1 and thing = 'card' order by n", [board])
ok('the log says who', log.map((r) => r.who).join() === [P.member, P.friend].join(), JSON.stringify(log))

const hear = (who, t) => as(who, 'select 1 from (select bb_hears($1) h) x where h', [t])
const speak = (who, t) => as(who, "insert into realtime.messages (extension, payload) values ('broadcast', 'x')", [], t).then((r) => typeof r !== 'string')
ok('live: people on the project', !no(await hear('friend', `bb:${board}`)) && !no(await hear('viewer', `bb:${board}:here`)) && (await speak('viewer', `bb:${board}:here`)))
ok('live: nobody else', no(await hear('member', `bb:${board}`)) && no(await hear('admin', `bb:${inside}:here`)) && !(await speak('member', `bb:${board}:here`)))
ok('live: only the database says something was saved', !(await speak('owner', `bb:${board}`)) && !(await speak('owner', 'bb:shelf')))
ok("live: other channels aren't touched", !(await speak('owner', 'inventory')) && !(await speak('owner', 'bb:nope:here')))
ok('live: changes are told', (await db.query("select count(*)::int n from realtime.sent where topic = $1 and event = 'ops'", [`bb:${board}`])).rows[0].n > 3)

const put = (who, b) => as(who, `insert into storage.objects values ('boards', '${b}/a.webp')`).then((r) => typeof r !== 'string')
ok('files: editors add', (await put('friend', board)) && !(await put('viewer', board)) && !(await put('member', board)) && !(await put('owner', 'nowhere')))
ok('files: people on the project see them', (await as('viewer', 'select * from storage.objects')).length === 1 && no(await as('admin', 'select * from storage.objects')) && no(await as('viewer', 'delete from storage.objects returning name')))

ok('a clock far ahead is refused', typeof (await apply('owner', board, [op({ x: 1 }, T(now + 3.6e6))])) === 'string')
ok('nonsense is refused', typeof (await apply('owner', board, [{ id: 'q', kind: 'note', f: 3, at: 'zzz' }])) === 'string' && typeof (await apply('owner', board, [op({ x: 1 }, null)])) === 'string')

// The database and the screens must agree on every merge, whatever the order
let same = true
for (let n = 0; n < 40 && same; n++) {
  const ops = Array.from({ length: 12 }, () => op({ [['x', 'y', 'text'][Math.floor(Math.random() * 3)]]: Math.floor(Math.random() * 100), gone: Math.random() < 0.2 }, T(now - Math.floor(Math.random() * 6), 'abc'[Math.floor(Math.random() * 3)]), `r${n}`))
  // One stamp is one change, so the same stamp never carries two values
  const once = [...new Map(ops.map((o) => [o.at, o])).values()]
  let here
  for (const o of [...once].sort(() => Math.random() - 0.5)) here = merge(here, o)
  await apply('owner', board, once.slice(0, 5))
  await apply('owner', board, once.slice(3))
  const [there] = await apply('owner', board, once)
  const flat = (o) => JSON.stringify(Object.entries(o).sort())
  same = flat(here.f) === flat(there.f) && flat(here.s) === flat(there.s)
}
ok('the database merges like the screens do', same)
// Deleting for good, and finding
{
  const [top, kid, theirs] = ['deleteme0001', 'deleteme0002', 'deleteme0003']
  await shelf('owner', top, { title: 'Old', parent: null }, next())
  await shelf('member', kid, { title: 'Kid', parent: top }, next())
  await shelf('friend', theirs, { title: 'Theirs', parent: kid }, next())
  await apply('owner', kid, [{ id: 'findme', kind: 'note', f: { text: 'A 100% unusual_word' }, at: next() }, { id: 'parthub', kind: 'hub', f: { what: 'part', ref: 'p-1577' }, at: next() }])
  const find = async (who, q) => (await as(who, 'select * from bb_find($1)', [q]))
  ok('finds words on any board', (await find('member', 'unusual'))[0]?.id === 'findme')
  ok('% and _ are only letters', (await find('member', '100% un')).length === 1 && (await find('member', 'l_w')).length === 1 && (await find('member', 'u%l')).length === 0)
  ok('finds the boards with a part on them', (await find('member', 'p-1577'))[0]?.board === kid)
  await shelf('owner', top, { open: false }, next())
  ok('never what I can’t open', (await find('member', 'unusual')).length === 0 && (await find('banned', 'unusual')).length === 0 && no(await find('anon', 'unusual')))
  await shelf('owner', top, { open: true }, next())
  const del = (who, b) => as(who, 'select bb_delete($1)', [b])
  ok('only what was removed first', no(await del('owner', top)) && typeof (await del('owner', top)) === 'string')
  await shelf('member', kid, { out: true }, next())
  ok('not with someone else’s board inside', typeof (await del('member', kid)) === 'string')
  await shelf('friend', theirs, { out: true }, next())
  ok('whoever made it can', typeof (await del('friend', theirs)) !== 'string' && (await db.query('select 1 from bb_boards where id = $1', [theirs])).rows.length === 0)
  ok('a viewer or a stranger can’t', typeof (await del('banned', kid)) === 'string' && typeof (await del('anon', kid)) === 'string')
  await shelf('owner', top, { out: true }, next())
  ok('another editor can’t delete a project', typeof (await del('member', top)) === 'string')
  ok('its owner can, with everything in it', typeof (await del('owner', top)) !== 'string' && (await db.query("select 1 from bb_boards where id like 'deleteme%'")).rows.length === 0 && (await db.query("select 1 from bb_things where id = 'findme'")).rows.length === 0 && (await db.query('select 1 from bb_log where board = $1', [kid])).rows.length === 0)
  ok('a device that still had it can’t bring it back', no(await shelf('owner', top, { n: 3 }, next())) && no(await shelf('member', kid, { title: 'Back', parent: null }, next())))
  ok('the list of deleted boards is closed', no(await as('owner', 'select * from bb_deleted')) && no(await as('owner', "insert into bb_deleted values ('x', auth.uid())")))
}
await db.close()
console.log(bad ? `${bad} to look at` : 'all good')
process.exit(bad ? 1 : 0)
