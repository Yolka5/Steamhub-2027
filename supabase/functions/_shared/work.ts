// Work for a person's own Claude (CLAUDE_IN_STEAMHUB.md, "Everything runs on your own Claude"). No
// paid API: a job is a row in claude_work, Steamhub presses "run" on that person's Claude task, and
// the chat takes the job and hands the answer back through the connector (mcp/work.ts).

// deno-lint-ignore no-explicit-any
type Any = any
export class Say extends Error {}
export type Kind = 'recap' | 'rejects' | 'meeting' | 'bought' | 'ask'
export interface Work { id: string; user_id: string; kind: Kind; input: { how: string; text: string; image?: string; schema: Any }; ctx: Any; status: string; result: Any; created_at: string; updated_at: string }

const young = (at: string | null | undefined, sec: number) => !!at && Date.now() - Date.parse(at) < sec * 1000
export const must = <T>(r: { data: T; error: Any }) => {
  if (r.error) throw new Error(r.error.message)
  return r.data
}
const NOT_ON = "Your Claude isn't connected yet. Connect it from the account menu."

/** Whose Claude does the nightly recap and the reject reports: the first admin who connected one. */
export async function background(db: Any): Promise<string | null> {
  const [{ data: on }, { data: admins }] = await Promise.all([
    db.from('claude_tasks').select('user_id, connected_at').order('connected_at'),
    db.from('profiles').select('id').eq('is_admin', true).eq('banned', false),
  ])
  const ok = new Set(((admins ?? []) as Any[]).map((a) => a.id))
  return ((on ?? []) as Any[]).find((t) => ok.has(t.user_id))?.user_id ?? null
}

/** Opens a new chat in the person's Claude for a job. */
export async function fire(db: Any, claude: string, job: { id: string; user_id: string }) {
  const { data: k } = await db.rpc('claude_task_get', { uid: job.user_id })
  if (!k?.task || !k?.token) throw new Say(NOT_ON)
  const r = await fetch(`${claude}/v1/claude_code/routines/${k.task}/fire`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${k.token}`, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `Work is waiting in Steamhub. Call Steamhub's work_start with job ${job.id} and follow what it says.` }),
  }).catch(() => null)
  if (!r) throw new Say("Couldn't reach Claude. Try again in a minute.")
  const out = await r.json().catch(() => ({}))
  if (!r.ok) throw new Say(({ 400: 'Claude refused to start. Check that the task is not paused in Claude.', 401: "Claude didn't accept your token. Connect your Claude again with a new one.", 403: "Your Claude plan doesn't allow this. It needs Pro or higher.", 404: "That Claude task doesn't exist any more. Connect your Claude again.", 429: "Your Claude is out of usage or was started too many times this hour. Try again later." } as Record<number, string>)[r.status] ?? `Claude answered ${r.status}. Try again in a minute.`)
  const url = typeof out.claude_code_session_url === 'string' && out.claude_code_session_url.startsWith('https://') ? out.claude_code_session_url : null
  await Promise.all([
    db.from('claude_tasks').update({ last_used_at: new Date().toISOString() }).eq('user_id', job.user_id),
    db.from('claude_work').update({ url }).eq('id', job.id),
  ])
}

/** Queues a job. A chat of this person that's awake or about to be takes it, otherwise a new one opens. */
export async function begin(db: Any, claude: string, userId: string, kind: Kind, input: Work['input'], ctx: Any): Promise<{ job: string }> {
  const on = must(await db.from('claude_tasks').select('listening_at').eq('user_id', userId).maybeSingle()) as Any
  if (!on) throw new Say(NOT_ON)
  const { data: open } = await db.from('claude_work').select('updated_at').eq('user_id', userId).eq('status', 'working')
  const awake = young(on.listening_at, 25) || ((open ?? []) as Any[]).some((w) => young(w.updated_at, 300))
  const job = must(await db.from('claude_work').insert({ user_id: userId, kind, input, ctx }).select('id, user_id').single()) as Any
  // Old jobs hold pictures and whole meetings. A month is enough.
  await db.from('claude_work').delete().lt('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
  if (awake) return { job: job.id }
  // One start at a time: with eight bought parts at once, the first opens the chat and it takes them all.
  const now = Date.now()
  const { data: mine } = await db.from('claude_tasks').update({ starting_at: new Date(now).toISOString() }).eq('user_id', userId).or(`starting_at.is.null,starting_at.lt.${new Date(now - 90_000).toISOString()}`).select('user_id')
  if (mine?.length) await start(db, claude, job)
  return { job: job.id }
}

export async function start(db: Any, claude: string, job: { id: string; user_id: string }) {
  try {
    await fire(db, claude, job)
  } catch (e) {
    await db.from('claude_tasks').update({ starting_at: null }).eq('user_id', job.user_id)
    await db.from('claude_work').update({ status: 'error', error: e instanceof Say ? e.message : 'Something went wrong while starting Claude.' }).eq('id', job.id).eq('status', 'queued')
    throw e
  }
}

/** What's wrong with an answer, in words Claude can fix, or null. Knows only what our schemas use. */
export function wrong(v: Any, s: Any, at = 'answer'): string | null {
  const t = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v
  if (s.type === 'integer') return Number.isInteger(v) ? null : `${at} has to be a whole number`
  if (t !== s.type) return `${at} has to be ${s.type}, not ${t}`
  if (s.enum && !s.enum.includes(v)) return `${at} has to be one of ${s.enum.join(', ')}`
  if (t === 'array') for (let i = 0; i < v.length; i++) { const w = wrong(v[i], s.items, `${at}[${i}]`); if (w) return w }
  if (t === 'object') {
    for (const k of s.required ?? []) if (!(k in v)) return `${at}.${k} is missing`
    for (const k of Object.keys(v)) { if (!s.properties[k]) return `${at}.${k} doesn't belong there`; const w = wrong(v[k], s.properties[k], `${at}.${k}`); if (w) return w }
  }
  return null
}
