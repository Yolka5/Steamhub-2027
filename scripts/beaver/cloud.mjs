// BeaverBoard's side of the database for the browser checks: the real migration on a throwaway
// Postgres in memory, and a live channel like Supabase's. Nothing real is ever reached.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')
const sql = (f) => readFileSync(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')
export const SQL = sql('20261230144224_beaverboard') + sql('20261230201955_beaverboard_2')
/** The bits of Supabase and Steamhub the migration leans on. */
export const BASE_SQL = `
  create role anon; create role authenticated;
  create schema auth; create schema realtime; create schema storage;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('app.topic', true), '') $$;
  create table realtime.messages (id bigint generated always as identity, extension text, payload text);
  alter table realtime.messages enable row level security;
  create table realtime.sent (n bigint generated always as identity, topic text, event text, payload jsonb);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql security definer as $$ insert into realtime.sent (topic, event, payload) values (topic, event, payload) $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  create table public.profiles (id uuid primary key, banned boolean default false, is_admin boolean default false);
  create function public.is_member() returns boolean language sql stable security definer set search_path = public as $$
    select auth.uid() is not null and not exists (select 1 from public.profiles where id = auth.uid() and banned) $$;
  grant usage on schema public, auth, realtime, storage to anon, authenticated;
  grant all on realtime.messages, storage.objects to authenticated;
  grant all on storage.objects to authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`

export async function cloud() {
  const db = await PGlite.create()
  await db.exec(BASE_SQL + SQL)
  let line = Promise.resolve()
  let told = 0
  const socks = new Set()
  const files = new Map()
  /** One at a time, as this person, like PostgREST does. */
  const as = (uid, sql, args = [], topic = '') => {
    const run = line.then(async () => {
      await db.exec(`reset role; insert into public.profiles (id) values ('${uid}') on conflict do nothing; select set_config('app.uid', '${uid}', false), set_config('app.topic', '${topic}', false); set role authenticated`)
      try {
        return { rows: (await db.query(sql, args)).rows }
      } catch (e) {
        return { error: { code: e.code, message: e.message } }
      } finally {
        await db.exec('reset role')
        const { rows } = await db.query('select * from realtime.sent where n > $1 order by n', [told])
        for (const m of rows) {
          told = m.n
          for (const s of socks) s.give(m.topic, { event: 'broadcast', payload: { type: 'broadcast', event: m.event, payload: m.payload } })
        }
      }
    })
    line = run.then(() => {})
    return run
  }
  /** Everyone else on the team, as Supabase would show them: who's there, and cursors that move. */
  function crowd(topic, n) {
    const names = Array.from({ length: n }, (_, i) => `crowd${i}`)
    for (const [i, k] of names.entries()) socks.add({ give() {}, mine: new Map([[topic, { key: k, meta: { name: `Member ${i + 1}`, color: ['#7cc5ff', '#ff9ebb', '#8ee28e', '#ffd166'][i % 4] } }]]) })
    const tell = (m) => socks.forEach((s) => s.give(topic, m))
    tell({ event: 'presence_diff', payload: { joins: Object.fromEntries(names.map((k, i) => [k, { metas: [{ phx_ref: k, name: `Member ${i + 1}`, color: '#7cc5ff' }] }])), leaves: {} } })
    return (i, x, y, every) => tell({ event: 'broadcast', payload: { type: 'broadcast', event: 'at', payload: { t: 'at', from: names[i], name: `Member ${i + 1}`, color: '#7cc5ff', x, y, touch: false, hold: [], say: '', every } } })
  }
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' }

  /** Gives a browser (from site.mjs) this database, as one person. `net.down` cuts it. */
  async function join(ctx, uid, net = {}) {
    const json = (route, r) => route.fulfill({ status: r.error ? (r.error.code === '42501' ? 403 : 400) : 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.error ?? r.rows) })
    const page = (u) => [Number(u.searchParams.get('offset') ?? 0), Number(u.searchParams.get('limit') ?? 1000)]
    await ctx.route(/\/rest\/v1\/(rpc\/bb_|bb_)/, async (route) => {
      const q = route.request()
      if (net.down) return route.abort().catch(() => {})
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors })
      const u = new URL(q.url())
      const name = u.pathname.split('/rest/v1/')[1]
      const b = q.postDataJSON?.() ?? {}
      const [off, lim] = page(u)
      if (name === 'bb_boards') return json(route, await as(uid, `select id, project, owner, f, s from bb_boards order by id offset ${off} limit ${lim}`))
      if (name === 'rpc/bb_read') return json(route, await as(uid, `select * from bb_read($1) offset ${off} limit ${lim}`, [b.b]))
      if (name === 'rpc/bb_apply') return json(route, await as(uid, 'select * from bb_apply($1, $2)', [b.b, JSON.stringify(b.ops)]))
      if (name === 'rpc/bb_shelf') return json(route, await as(uid, 'select * from bb_shelf($1)', [JSON.stringify(b.ops)]))
      if (name === 'rpc/bb_delete') return json(route, net.old ? { error: { code: 'PGRST202', message: 'no such function' } } : await as(uid, 'select bb_delete($1)', [b.b]))
      if (name === 'rpc/bb_find') return json(route, net.old ? { error: { code: 'PGRST202', message: 'no such function' } } : await as(uid, 'select * from bb_find($1)', [b.q]))
      // PostgREST's eq. and in.()
      const only = (k) => {
        const v = u.searchParams.get(k)
        return v ? v.replace(/^eq\.|^in\.\(|\)$/g, '').split(',').map((x) => x.replace(/"/g, '')) : null
      }
      if (name === 'bb_log') return json(route, await as(uid, `select n, board, thing, who, f, at from bb_log where board = any($1) and ($2::text[] is null or thing = any($2)) and ($3::timestamptz is null or at >= $3) order by n desc offset ${off} limit ${lim}`, [only('board'), only('thing'), u.searchParams.get('at')?.replace('gte.', '') ?? null]))
      if (name === 'bb_things') return json(route, await as(uid, `select board, id, kind, f from bb_things where kind = any($1) order by board, id offset ${off} limit ${lim}`, [only('kind')]))
      return route.fulfill({ status: 404, headers: cors })
    })
    await ctx.route(/\/storage\/v1\/object\/copy/, async (route) => {
      const q = route.request()
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors })
      const { sourceKey, destinationKey } = q.postDataJSON()
      const may = await as(uid, "select 1 from storage.objects where bucket_id = 'boards' and name = $1", [sourceKey])
      const r = may.rows?.length ? await as(uid, "insert into storage.objects values ('boards', $1)", [destinationKey]) : { error: { code: '404', message: 'Object not found' } }
      if (!r.error) files.set(destinationKey, files.get(sourceKey))
      return json(route, r.error ? r : { rows: { Key: destinationKey } })
    })
    await ctx.route(/\/storage\/v1\/object\/(sign\/|list\/)?boards/, async (route) => {
      const q = route.request()
      if (net.down) return route.abort().catch(() => {})
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors })
      // Listing a folder, taking files away, copying one
      if (q.method() === 'POST' && q.url().includes('/object/list/')) return json(route, { rows: ((await as(uid, "select name from storage.objects where bucket_id = 'boards' and name like $1", [`${q.postDataJSON().prefix}/%`])).rows ?? []).slice(0, q.postDataJSON().limit).map((x) => ({ name: x.name.split('/')[1], id: x.name, created_at: files.get(x.name)?.at ?? new Date().toISOString() })) })
      if (q.method() === 'DELETE') {
        const r = await as(uid, "delete from storage.objects where bucket_id = 'boards' and name = any($1) returning name", [q.postDataJSON().prefixes])
        for (const x of r.rows ?? []) files.delete(x.name)
        return json(route, r)
      }
      const path = decodeURIComponent(new URL(q.url()).pathname.split(/\/boards\/?/)[1] ?? '')
      if (q.method() === 'GET') return files.has(path) ? route.fulfill({ status: 200, headers: { ...cors, 'content-type': files.get(path).type }, body: files.get(path).body }) : route.fulfill({ status: 404, headers: cors })
      if (q.url().includes('/sign/')) {
        const r = await as(uid, "select name from storage.objects where bucket_id = 'boards'")
        const may = new Set((r.rows ?? []).map((x) => x.name))
        const sign = (p) => (may.has(p) ? { path: p, signedURL: `/object/sign/boards/${p}?token=demo`, error: null } : { path: p, signedURL: null, error: 'Object not found' })
        const many = q.postDataJSON()?.paths
        return json(route, { rows: many ? many.map(sign) : sign(path) })
      }
      const r = await as(uid, "insert into storage.objects values ('boards', $1)", [path])
      if (!r.error) {
        // A form when it comes from a File: keep the part after its headers
        let body = q.postDataBuffer() ?? Buffer.alloc(0)
        let type = q.headers()['content-type'] ?? ''
        const cut = /boundary=(.+)$/.exec(type)
        if (cut) {
          const at = body.lastIndexOf(Buffer.from('Content-Type:'))
          const from = body.indexOf('\r\n\r\n', at) + 4
          type = body.subarray(at + 13, body.indexOf('\r\n', at)).toString().trim()
          body = body.subarray(from, body.lastIndexOf(Buffer.from(`\r\n--${cut[1]}`)))
        }
        files.set(path, { type, body })
      }
      return json(route, r.error ? r : { rows: { Key: path, Id: 'x' } })
    })
    await ctx.routeWebSocket(/realtime/, (ws) => {
      const mine = new Map()
      const send = (o) => ws.send(JSON.stringify({ ref: null, ...o }))
      const sock = {
        give(topic, m) {
          if (mine.has(topic) && !net.down) send({ topic: `realtime:${topic}`, ...m })
        },
        mine,
      }
      socks.add(sock)
      const state = (topic) => Object.fromEntries([...socks].flatMap((s) => (s.mine.get(topic)?.meta ? [[s.mine.get(topic).key, { metas: [{ phx_ref: s.mine.get(topic).key, ...s.mine.get(topic).meta }] }]] : [])))
      const tell = (topic, m, but) => socks.forEach((s) => s !== but && s.give(topic, m))
      const leave = (topic) => {
        const was = mine.get(topic)
        mine.delete(topic)
        if (was?.meta) tell(topic, { event: 'presence_diff', payload: { joins: {}, leaves: { [was.key]: { metas: [{ phx_ref: was.key, ...was.meta }] } } } })
      }
      ws.onMessage(async (raw) => {
        const m = JSON.parse(raw)
        const topic = m.topic.replace(/^realtime:/, '')
        const reply = (status, response = {}) => send({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status, response } })
        if (m.event === 'heartbeat') return reply('ok')
        if (m.event === 'phx_leave') {
          leave(topic)
          return reply('ok')
        }
        if (m.event === 'phx_join') {
          if (!topic.startsWith('bb:')) return reply('ok', { postgres_changes: [] })
          const r = await as(uid, 'select bb_hears($1) h', [topic], topic)
          if (!r.rows?.[0]?.h) return reply('error', { reason: 'Unauthorized' })
          mine.set(topic, { key: m.payload.config?.presence?.key ?? '' })
          reply('ok', { postgres_changes: [] })
          return send({ topic: m.topic, event: 'presence_state', payload: state(topic) })
        }
        if (!topic.endsWith(':here') || !mine.has(topic)) return
        if (m.event === 'presence' && m.payload.event === 'track') {
          const me = mine.get(topic)
          me.meta = m.payload.payload
          reply('ok')
          return tell(topic, { event: 'presence_diff', payload: { joins: { [me.key]: { metas: [{ phx_ref: me.key, ...me.meta }] } }, leaves: {} } })
        }
        if (m.event === 'broadcast') tell(topic, { event: 'broadcast', payload: m.payload }, sock)
      })
      ws.onClose(() => {
        for (const t of [...mine.keys()]) leave(t)
        socks.delete(sock)
      })
    })
  }
  return { db, as, join, files, crowd }
}
