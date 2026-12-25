// Starts a person's own Claude chat to draw parts (DRAWING_RULES.md, "The flow"). Nothing here uses
// the paid Claude API: it presses the "run" button of a task in that person's Claude account, and
// the chat then works through Steamhub's connector (mcp/drawjobs.ts).
//
//   POST { action, ... }
//     connect { url, token }              keeps the person's task in Vault
//     disconnect
//     draw { subsystem_id, part_ids }     draws these parts
//     change { part_id, request }         a comment on one part's drawing
//     again { job_id }                    a job that stopped in the middle, in a new chat
//     stop { job_id }

import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CLAUDE = Deno.env.get('CLAUDE_URL') ?? 'https://api.anthropic.com'
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class Say extends Error {}
// deno-lint-ignore no-explicit-any
type Any = any
const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const must = <T>(r: { data: T; error: Any }) => {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

async function caller(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data } = await db.auth.getUser(token)
  if (!data.user) return null
  const { data: p } = await db.from('profiles').select('id, name, is_admin, banned, shared').eq('id', data.user.id).maybeSingle()
  return p && !p.banned ? (p as { id: string; name: string; is_admin: boolean; shared: boolean }) : null
}

/** Opens a new Claude chat for a job. */
async function fire(userId: string, job: Any) {
  const { data: k } = await db.rpc('claude_task_get', { uid: userId })
  if (!k?.task || !k?.token) throw new Say("Your Claude isn't connected yet. Connect it from the account menu.")
  const r = await fetch(`${CLAUDE}/v1/claude_code/routines/${k.task}/fire`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${k.token}`, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `Workshop drawings are waiting in Steamhub. Call Steamhub's draw_start with job ${job.id} and follow what it says.` }),
  }).catch(() => null)
  if (!r) throw new Say("Couldn't reach Claude. Try again in a minute.")
  const out = await r.json().catch(() => ({}))
  if (!r.ok) throw new Say(({ 400: 'Claude refused to start. Check that the task is not paused in Claude.', 403: "Your Claude plan doesn't allow this. It needs Pro or higher.", 401: "Claude didn't accept your token. Connect your Claude again with a new one.", 404: "That Claude task doesn't exist any more. Connect your Claude again.", 429: 'Your Claude was started too many times this hour. Try again later.' } as Record<number, string>)[r.status] ?? `Claude answered ${r.status}. Try again in a minute.`)
  await db.from('claude_tasks').update({ last_used_at: new Date().toISOString() }).eq('user_id', userId)
  const url = typeof out.claude_code_session_url === 'string' && out.claude_code_session_url.startsWith('https://') ? out.claude_code_session_url : null
  await db.from('draw_chats').update({ url }).eq('id', job.chat_id)
  return url
}

/** A new job. It goes to the chat that's still open for this subsystem, or to a new one. */
async function give(who: { id: string; name: string }, subsystem: string, kind: 'upload' | 'change', parts: string[], request: string | null, fresh = false) {
  const has = must(await db.from('claude_tasks').select('user_id').eq('user_id', who.id).maybeSingle())
  if (!has) throw new Say("Your Claude isn't connected yet. Connect it from the account menu.")
  const old = must(await db.from('draw_chats').select('id, url, listening_at').eq('user_id', who.id).eq('subsystem_id', subsystem).order('created_at', { ascending: false }).limit(1)) as Any[]
  const alive = !fresh && old[0]?.listening_at && Date.now() - Date.parse(old[0].listening_at) < 25_000
  // Still drawing for this subsystem: the comment waits in the same chat, which takes it when it's done.
  // Same for a chat that's just starting, so a few answers in a row don't open a chat each.
  const { data: open } = old[0] && !fresh && !alive ? await db.from('draw_jobs').select('id, status, created_at, updated_at').eq('chat_id', old[0].id).in('status', ['queued', 'working']) : { data: [] }
  const young = (at: string, min: number) => Date.now() - Date.parse(at) < min * 60_000
  const busy = ((open ?? []) as Any[]).filter((j) => (j.status === 'working' ? young(j.updated_at, 10) : young(j.created_at, 3)))
  const chat = alive || busy.length ? old[0] : (must(await db.from('draw_chats').insert({ user_id: who.id, subsystem_id: subsystem }).select('id, url').single()) as Any)
  const job = must(await db.from('draw_jobs').insert({ chat_id: chat.id, subsystem_id: subsystem, user_id: who.id, by_name: who.name, kind, request }).select('*').single()) as Any
  must(await db.from('draw_items').insert(parts.map((part_id) => ({ job_id: job.id, part_id }))).select('part_id'))
  if (busy.length) return { job: job.id, url: chat.url }
  try {
    if (alive) {
      for (let i = 0; i < 10; i++) {
        await sleep(1000)
        const now = must(await db.from('draw_jobs').select('status').eq('id', job.id).single()) as Any
        if (now.status !== 'queued') return { job: job.id, url: chat.url }
      }
      // It stopped listening after all. A new chat takes the job, and the old one can't any more.
      const next = must(await db.from('draw_chats').insert({ user_id: who.id, subsystem_id: subsystem }).select('id').single()) as Any
      const moved = must(await db.from('draw_jobs').update({ chat_id: next.id }).eq('id', job.id).eq('status', 'queued').select('id')) as Any[]
      if (!moved.length) return { job: job.id, url: chat.url }
      job.chat_id = next.id
    }
    return { job: job.id, url: await fire(who.id, job) }
  } catch (e) {
    await db.from('draw_jobs').update({ status: 'error', result: e instanceof Say ? e.message : 'Something went wrong while starting Claude.' }).eq('id', job.id)
    throw e
  }
}

async function act(who: { id: string; name: string; is_admin: boolean; shared: boolean }, b: Any) {
  switch (b.action) {
    case 'connect': {
      if (who.shared) throw new Say('This is the shared account. Sign in as yourself to connect your Claude.')
      const task = /routines\/(trig_[A-Za-z0-9_-]+)/.exec(String(b.url ?? ''))?.[1] ?? /^\s*(trig_[A-Za-z0-9_-]+)\s*$/.exec(String(b.url ?? ''))?.[1]
      const token = String(b.token ?? '').trim()
      if (!task) throw new Say("That isn't the task's address. It ends with trig_… and then /fire.")
      if (!/^sk-ant-\S{10,}$/.test(token)) throw new Say("That isn't the task's token. It starts with sk-ant-.")
      must(await db.rpc('claude_task_set', { uid: who.id, task, token }))
      must(await db.from('claude_tasks').upsert({ user_id: who.id, connected_at: new Date().toISOString() }, { onConflict: 'user_id' }).select('user_id'))
      return { ok: true }
    }
    case 'disconnect':
      must(await db.rpc('claude_task_del', { uid: who.id }))
      must(await db.from('claude_tasks').delete().eq('user_id', who.id).select('user_id'))
      return { ok: true }
    case 'draw': {
      const ids = (Array.isArray(b.part_ids) ? b.part_ids : []).filter(uuid).slice(0, 120)
      if (!uuid(b.subsystem_id) || !ids.length) throw new Say('There is nothing to draw.')
      const parts = must(await db.from('parts').select('id').eq('subsystem_id', b.subsystem_id).in('id', ids).neq('status', 'cancelled').not('geometry_path', 'is', null)) as Any[]
      if (!parts.length) throw new Say('There is nothing to draw.')
      return give(who, b.subsystem_id, 'upload', parts.map((p) => p.id), null)
    }
    case 'change': {
      const request = String(b.request ?? '').trim().slice(0, 2000)
      if (!uuid(b.part_id) || !request) throw new Say('Write what to change first.')
      const p = must(await db.from('parts').select('id, subsystem_id, geometry_path').eq('id', b.part_id).maybeSingle()) as Any
      if (!p?.geometry_path) throw new Say('This part has no drawing to change.')
      // Words on a part Claude asked about are the answer to its question.
      const { data: asked } = await db.from('draw_items').select('job_id').eq('part_id', p.id).not('question', 'is', null).is('answer', null)
      if (asked?.length) await db.from('draw_items').update({ answer: request }).eq('part_id', p.id).not('question', 'is', null).is('answer', null)
      return give(who, p.subsystem_id, 'change', [p.id], request)
    }
    case 'again': {
      const j = uuid(b.job_id) ? (must(await db.from('draw_jobs').select('*, items:draw_items(part_id, state)').eq('id', b.job_id).maybeSingle()) as Any) : null
      if (!j) throw new Say('That job is gone.')
      const left = j.items.filter((i: Any) => i.state === 'waiting').map((i: Any) => i.part_id)
      if (!left.length) throw new Say('Everything in it is drawn already.')
      if (['queued', 'working'].includes(j.status)) await db.from('draw_jobs').update({ status: 'stopped', result: 'Continued in a new chat' }).eq('id', j.id)
      return give(who, j.subsystem_id, j.kind, left, j.request, true)
    }
    case 'stop': {
      const q = uuid(b.job_id) ? db.from('draw_jobs').update({ status: 'stopped', step: null }).eq('id', b.job_id).in('status', ['queued', 'working']) : null
      if (!q) throw new Say('That job is gone.')
      must(await (who.is_admin ? q : q.eq('user_id', who.id)).select('id'))
      return { ok: true }
    }
  }
  throw new Say('Unknown action.')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const who = await caller(req)
  if (!who) return json({ error: 'Sign in first.' }, 401)
  let b: Any
  try { b = await req.json() } catch { return json({ error: 'Nothing to do.' }, 400) }
  try {
    return json(await act(who, b))
  } catch (e) {
    if (e instanceof Say) return json({ error: e.message })
    console.error('claude-chat failed', b?.action, (e as Error).message)
    return json({ error: 'Something went wrong while starting Claude. Try again.' }, 500)
  }
})
