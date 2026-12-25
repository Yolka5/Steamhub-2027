// Claude draws the parts by itself (DRAWING_RULES.md, "The flow"): starting the person's own Claude
// chat, and the jobs the pages show progress from. The work happens in that chat, through the connector.
import { useCallback, useEffect, useState } from 'react'
import { canDraw, hasDrawing } from './drawing'
import type { Part } from './mfg'
import { supabase } from './supabase'

export interface DrawItem {
  part_id: string
  state: 'waiting' | 'drawn' | 'skipped'
  question: string | null
  answer: string | null
  note: string | null
  updated_at: string
}
export interface DrawJob {
  id: string
  user_id: string
  by_name: string | null
  kind: 'upload' | 'change'
  request: string | null
  status: 'queued' | 'working' | 'done' | 'stopped' | 'error'
  step: string | null
  result: string | null
  created_at: string
  updated_at: string
  chat: { url: string | null } | null
  items: DrawItem[]
}

type Res = { data?: { job?: string; url?: string | null }; error?: string }
export async function claudeChat(body: Record<string, unknown>): Promise<Res> {
  const { data, error } = await supabase.functions.invoke('claude-chat', { body })
  if (error) return { error: navigator.onLine ? "Couldn't start Claude through Steamhub. Try again." : 'No connection.' }
  if (data?.error) return { error: String(data.error) }
  return { data }
}

/**
 * Parts that wait for Claude's drawing: made, not finished, and not drawn in this shape. A part
 * that's only cut on the CNC has the engine's plate drawing.
 */
export const needsDrawing = (parts: Part[]) => parts.filter((p) => p.status !== 'cancelled' && p.status !== 'done' && !p.bad && canDraw(p) && !hasDrawing(p))

export const isRunning = (j: DrawJob) => j.status === 'queued' || j.status === 'working'
/** Nothing moved for too long: the chat never took it, or it was closed in the middle. */
export const isStuck = (j: DrawJob, now = Date.now(), others: DrawJob[] = []): boolean =>
  // A comment sent while Claude draws waits in the same chat until it's done.
  !(j.status === 'queued' && others.some((o) => o.status === 'working' && !isStuck(o, now))) && isRunning(j) && now - Date.parse(j.updated_at) > (j.status === 'queued' ? 4 : 12) * 60_000

let mine: Promise<boolean> | null = null
const listeners = new Set<(v: boolean) => void>()
const load = async () => !!(await supabase.from('claude_tasks').select('user_id').maybeSingle()).data
/** Whether the signed-in person connected their own Claude. null while it loads. */
export function useMyClaude() {
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => {
    listeners.add(setOn)
    ;(mine ??= load()).then(setOn)
    return () => void listeners.delete(setOn)
  }, [])
  const reload = useCallback(async () => {
    mine = load()
    const v = await mine
    listeners.forEach((f) => f(v))
  }, [])
  return { on, reload }
}

/** The latest drawing jobs of a subsystem, or the ones that had this part. Looks again while one runs. */
export function useDrawJobs({ subId, partId }: { subId?: string; partId?: string }) {
  const [jobs, setJobs] = useState<DrawJob[]>([])
  const reload = useCallback(async () => {
    const cols = '*, chat:draw_chats(url), items:draw_items'
    const q = partId ? supabase.from('draw_jobs').select(`${cols}!inner(*)`).eq('items.part_id', partId) : supabase.from('draw_jobs').select(`${cols}(*)`).eq('subsystem_id', subId ?? '')
    const { data, error } = await q.order('created_at', { ascending: false }).limit(12)
    // Before the migration ran the table doesn't exist; the page then shows nothing about it.
    if (!error) setJobs((data as unknown as DrawJob[]) ?? [])
  }, [subId, partId])
  useEffect(() => {
    reload()
  }, [reload])
  const running = jobs.some(isRunning)
  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => document.visibilityState === 'visible' && reload(), 5000)
    return () => window.clearInterval(t)
  }, [running, reload])
  return { jobs, reload }
}
