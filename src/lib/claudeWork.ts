// Features done by the signed-in person's own Claude (CLAUDE_IN_STEAMHUB.md). The claude-work function
// starts their chat and gives back a job; the answer comes into that job's row.
import { supabase } from './supabase'

export type Res<T> = { data?: T; error?: string; code?: string }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** A new chat takes about half a minute to start. Past this nobody is coming, so another one is opened. */
const KICK = 60_000
const GIVE_UP = 6 * 60_000

async function call(body: Record<string, unknown>): Promise<Res<Record<string, unknown>>> {
  const { data, error } = await supabase.functions.invoke('claude-work', { body })
  if (error) return { error: navigator.onLine ? "Couldn't reach Claude. Try again." : 'No connection.' }
  if (data?.error) return { error: String(data.error), code: typeof data.code === 'string' ? data.code : undefined }
  return { data }
}

export async function ownClaude<T>(body: Record<string, unknown>): Promise<Res<T>> {
  const got = await call(body)
  if (got.error || !got.data) return { error: got.error ?? "Claude didn't answer. Try again.", code: got.code }
  const job = String(got.data.job)
  const from = Date.now()
  let kicked = false
  while (Date.now() - from < GIVE_UP) {
    await sleep(1500)
    const { data } = await supabase.from('claude_work').select('status, result, error').eq('id', job).maybeSingle()
    if (data?.status === 'done' && data.result) return { data: data.result as T }
    if (data?.status === 'error') return { error: data.error ?? "Claude didn't answer. Try again." }
    if (!kicked && data?.status === 'queued' && Date.now() - from > KICK) {
      kicked = true
      const again = await call({ feature: 'kick', job })
      if (again.error) return { error: again.error }
    }
  }
  return { error: "Your Claude didn't finish. Look at its chat in claude.ai, or try again." }
}
