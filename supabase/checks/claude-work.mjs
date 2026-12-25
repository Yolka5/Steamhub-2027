// Everything that runs on people's own Claude, start to finish, against a pretend database and a
// pretend Claude: node supabase/checks/claude-work.mjs
import { build } from 'esbuild'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..'), out = await mkdtemp(join(tmpdir(), 'cw-')), fakeUrl = pathToFileURL(join(root, 'checks/fake-db.mjs')).href
const load = async (f, serve) => {
  await build({ entryPoints: [join(root, f)], bundle: true, format: 'esm', platform: 'node', outfile: join(out, f.replaceAll('/', '_') + '.mjs'), logLevel: 'error', plugins: [{ name: 'npm', setup: (b) => b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: fakeUrl, external: true })) }] })
  globalThis.Deno.serve = serve
  return import(pathToFileURL(join(out, f.replaceAll('/', '_') + '.mjs')).href)
}
globalThis.Deno = { env: { get: (k) => (k === 'CLAUDE_URL' ? 'http://claude' : k === 'CAD_WAIT_MS' ? '10' : 'x') } }
const { T, RPC } = await import(fakeUrl)
let work, recap
await load('functions/claude-work/index.ts', (h) => { work = h })
await load('functions/steamlab-recap/index.ts', (h) => { recap = h })
const { workTools } = await load('functions/mcp/work.ts', () => {})

let fires = [], refuse = 0
globalThis.fetch = async (_u, o) => { if (refuse) return new Response('{}', { status: refuse }); fires.push(JSON.parse(o.body).text); return Response.json({ claude_code_session_url: 'https://claude.ai/x' }) }
let ok = 0, bad = 0
const is = (what, a, b = true) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log('FAILED', what, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)) } }
const post = async (h, body, head) => (await h(new Request('http://x', { method: 'POST', body: JSON.stringify(body), headers: head }))).json()
const site = (id, body) => post(work, body, { authorization: `Bearer ${id}` })
const cron = (body) => post(work, body, { 'x-claude-key': 'k' })
const night = (body = {}) => post(recap, body, { 'x-steamlab-key': 'k' })
const me = (id) => ({ id, db: { functions: { invoke: async (_n, { body }) => ({ data: await site(id, body) }) } } })
const tool = (id, name, a = {}) => workTools[name].run(me(id), a)
const row = (id) => T.claude_work.find((w) => w.id === id)
const U = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const YONI = U(1), LEAD = U(2), KID = U(3), SUB = U(20)
const reset = () => {
  for (const k of Object.keys(T)) delete T[k]
  fires = []; refuse = 0
  T.profiles = [{ id: YONI, name: 'Yoni S', is_admin: true, banned: false, shared: false }, { id: LEAD, name: 'Dana L', is_admin: false, banned: false }, { id: KID, name: 'Noa K', is_admin: false, banned: false }]
  T.claude_tasks = [{ user_id: LEAD, connected_at: '2026-01-01' }, { user_id: YONI, connected_at: '2026-02-01' }]
  T.robots = [{ id: U(10), name: 'R', season: 2027, archived: false }]
  T.subsystems = [{ id: SUB, robot_id: U(10), number: 2, name: 'Intake', lead_id: LEAD }]
  T.parts = []; T.cal_groups = [{ id: U(30), season: 2027, team: 'mech', kind: 'subsystem', name: 'Intake', subsystem_number: 2, sort: 1 }]
}
Object.assign(RPC, { claude_task_get: () => ({ task: 'trig_1', token: 't' }), claude_key_ok: () => true, steamlab_key_ok: () => true, cots_rank: ({ p_name }) => (p_name === 'nothing' ? [] : [{ key: `${p_name}-a`, vendor: 'V', title: 'A' }, { key: `${p_name}-b`, vendor: 'V', title: 'B' }]) })

// Ask
reset()
is('kid may not ask', (await site(KID, { feature: 'ask', question: 'How heavy?' })).error, 'Questions are for mentors and leads.')
let { job } = await site(LEAD, { feature: 'ask', question: 'How heavy is the intake?' })
is('one chat opened, for that job', fires, [`Work is waiting in Steamhub. Call Steamhub's work_start with job ${job} and follow what it says.`])
let got = await tool(LEAD, 'work_start', { job })
is('gets the question', got.__content[1].text.includes('How heavy is the intake?'))
is("someone else can't take it", await tool(YONI, 'work_start', { job }).catch((e) => e.message.startsWith("That job isn't in this account")))
let d = await tool(LEAD, 'work_done', { answers: [{ job, answer: { answer: 5 } }] })
is('a wrong answer goes back', [d.saved, d.fix_and_send_again[0].problem, row(job).status], [[], 'answer.numbers is missing', 'working'])
d = await tool(LEAD, 'work_done', { answers: [{ job, answer: { answer: '3 kg', numbers: [{ label: 'Intake', value: '3 kg' }] } }] })
is('a right one is saved', [d.saved, row(job).status, row(job).result.answer, row(job).input], [[job], 'done', '3 kg', {}])
is('nothing more', await tool(LEAD, 'work_next'), { nothing_yet: true })
const second = (await site(LEAD, { feature: 'ask', question: 'And the shooter?' })).job
is('a listening chat gets the next one, no new chat', [fires.length, (await tool(LEAD, 'work_next')).__content[1].text.includes(second)], [1, true])

// Not connected, out of usage
reset()
T.profiles[2].mentor = true
is('not connected', (await site(KID, { feature: 'ask', question: 'How heavy?' })).error, "Your Claude isn't connected yet. Connect it from the account menu.")
refuse = 429
is('out of usage is said', (await site(LEAD, { feature: 'ask', question: 'How heavy?' })).error.startsWith('Your Claude is out of usage'))
refuse = 0
await site(LEAD, { feature: 'ask', question: 'How heavy?' })
is('works again after that', fires.length, 1)

// Bought parts: many at once, one chat
reset()
for (let i = 0; i < 12; i++) T.parts.push({ id: U(100 + i), name: i ? `gear ${i}` : 'nothing', qty: 1, size: [10, 20, 30], machine: 'Bought', cots_key: null })
const jobs = (await Promise.all(T.parts.map((p) => site(KID, { feature: 'cots_match', part_id: p.id })))).map((x) => x.error)
is('kid without Claude is told', jobs[0], "Your Claude isn't connected yet. Connect it from the account menu.")
const js = (await Promise.all(T.parts.map((p, i) => site(LEAD, { feature: 'cots_match', part_id: p.id, image: i === 1 ? 'data:image/png;base64,AAAA' : undefined })))).map((x) => x.job)
is('twelve parts, one chat', fires.length, 1)
got = await tool(LEAD, 'work_start', { job: js[0] })
is('eight in one go, with the picture', [got.__content.filter((c) => c.text?.startsWith('Job')).length, got.__content.filter((c) => c.type === 'image').length], [8, 1])
T.parts[2].cots_key = 'person-said'
const taken = T.claude_work.filter((w) => w.status === 'working')
d = await tool(LEAD, 'work_done', { answers: taken.map((w) => ({ job: w.id, answer: w.id === js[0] ? { pick: 0, sure: 'low', why: 'None', search: 'wheel' } : { pick: 1, sure: 'high', why: 'Same', search: '' } })) })
is('guess saved', [T.parts[1].cots_guess.key, T.parts[1].cots_guess.sure], ['gear 1-a', 0.95])
is("a person's choice is kept", T.parts[2].cots_guess === undefined)
is('nothing fit: a second look with its own words', [row(js[0]).status, row(js[0]).ctx.cands[0].key], ['queued', 'wheel-a'])
await tool(LEAD, 'work_next')
d = await tool(LEAD, 'work_done', { answers: T.claude_work.filter((w) => w.status === 'working').map((w) => ({ job: w.id, answer: { pick: 0, sure: 'low', why: 'None', search: 'again' } })) })
is('only one second look', [row(js[0]).status, T.parts[0].cots_guess.key], ['done', null])

// Meeting
reset()
is('empty doc', (await site(LEAD, { feature: 'meeting_changes', text: 'x' })).error, 'The doc is empty. Check you picked the right one.')
job = (await site(LEAD, { feature: 'meeting_changes', text: 'Intake: plate from 5 mm to 3 mm', season: 2027 })).job
await tool(LEAD, 'work_start', { job })
await tool(LEAD, 'work_done', { answers: [{ job, answer: { title: 'CDR', held_on: 'soon', groups: [{ key: 'g1', changes: ['Plate from 5 mm to 3 mm'] }, { key: 'g9', changes: ['Lost'] }], unsure: [] } }] })
is('split by group', row(job).result, { title: 'CDR', held_on: '', groups: [{ group_id: U(30), changes: ['Plate from 5 mm to 3 mm'] }], unsure: ['Lost'], chars: 31 })

// Rejected parts
reset()
const part = { id: U(200), subsystem_id: SUB, part_no: 3001, name: 'Plate', qty: 1, machine: 'CNC', released_by: KID, released_at: null, rejected_note: 'no 6 mm', rejected_by: LEAD, rejected_at: ago(20) }
T.parts = [{ ...part }]
await cron({ feature: 'reject_reports' }); await cron({ feature: 'reject_reports' })
is('asked once, on the admin\'s Claude', [T.claude_work.length, T.claude_work[0].user_id, T.reject_reports], [1, YONI, undefined])
job = T.claude_work[0].id
await tool(YONI, 'work_start', { job })
d = await tool(YONI, 'work_done', { answers: [{ job, answer: { headline: '1 part came back', parts: [{ part_no: 3001, why: 'W', fix: 'F', stock: 'S' }] } }] })
is('report and pushes', [T.reject_reports[0].headline, T.reject_reports[0].items[0].fix, T.notifications.length, d.next], ['1 part came back', 'F', 2, 'Nothing else to do. Stop here.'])
await cron({ feature: 'reject_reports' })
is('not again', T.claude_work.length, 1)
reset(); T.parts = [{ ...part }]
await cron({ feature: 'reject_reports' }); T.claude_work[0].created_at = ago(40); await cron({ feature: 'reject_reports' })
is("Claude never answered: the lead's own note goes out", [T.reject_reports.length, T.reject_reports[0].items[0].note, T.claude_work[0].status], [1, 'no 6 mm', 'error'])
reset(); T.parts = [{ ...part }]; refuse = 429
await cron({ feature: 'reject_reports' })
is('same when it is out of usage', T.reject_reports.length, 1)

// The nightly recap
const quiet = async () => { reset(); T.cal_updates = [{ group_id: U(30), text: 'Built it', day: new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) }] }
reset()
is('a quiet day asks nobody', [(await night()).skipped, fires.length], ['no activity', 0])
await quiet()
job = (await night()).job
is('on the admin\'s Claude', row(job).user_id, YONI)
is('next hour waits for it', (await night()).skipped, 'Claude is on it')
await tool(YONI, 'work_start', { job })
const R = { headline: 'H', paragraphs: ['P'], look: ['1', '2', '3', '4'] }
await tool(YONI, 'work_done', { answers: [{ job, answer: { team: R, subsystems: [{ subsystem_id: SUB, ...R }, { subsystem_id: 'nope', ...R }] } }] })
is('saved, with pushes', [T.steamlab_recaps.length, T.steamlab_recaps[0].look.length, T.notifications.length], [2, 3, 2])
is('done for the night', (await night()).skipped, 'already written')
await quiet()
const first = (await night()).job; await tool(YONI, 'work_start', { job: first }); row(first).created_at = ago(60)
await night()
await tool(YONI, 'work_done', { answers: [{ job: first, answer: { team: R, subsystems: [] } }] })
is("a try that's given up can't save", (T.steamlab_recaps ?? []).length, 0)
await quiet(); refuse = 429
for (let i = 0; i < 5; i++) await night()
is('three tries, then the admin hears it once', [T.claude_work.length, T.notifications.length, T.notifications[0].text.includes('out of usage')], [3, 1, true])
await quiet()
const day = T.cal_updates[0].day
job = (await night({ day, peek: true })).job
await tool(YONI, 'work_start', { job }); await tool(YONI, 'work_done', { answers: [{ job, answer: { team: R, subsystems: [] } }] })
is('a trial saves nothing', [(T.steamlab_recaps ?? []).length, (T.notifications ?? []).length, row(job).result.team.headline], [0, 0, "H"])

console.log(`${ok} ok, ${bad} failed`)
process.exit(bad ? 1 : 0)
