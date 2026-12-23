import { useSyncExternalStore } from 'react'

// Deleting with a way back. The thing leaves every list at once, but the real delete waits until
// the Undo button is gone, so Undo loses nothing: history, comments and links were never touched.
// Leaving the page (or locking the phone) deletes right away, so a delete is never forgotten.

/** A little longer than the toast with Undo stays up (6 s, ui.tsx). */
const WAIT = 6500

interface Entry {
  timer: number
  run: () => Promise<void>
}

const waiting = new Map<string, Entry>()
let hidden: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()
const change = (fn: (s: Set<string>) => void) => {
  const next = new Set(hidden)
  fn(next)
  hidden = next
  listeners.forEach((l) => l())
}

/** Ids on their way out. Lists leave these rows out. */
export const useLeaving = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => hidden,
  )

/** The same list without the rows that are on their way out. */
export const staying = <T extends { id: string }>(list: T[], leaving: ReadonlySet<string>) =>
  leaving.size && list.some((x) => leaving.has(x.id)) ? list.filter((x) => !leaving.has(x.id)) : list

/**
 * Hides `ids` now and runs `go` once Undo is gone. Returns the undo: false when it's too late.
 * `gone` runs after a delete that worked (take the rows out of the page's own list), `failed`
 * when the database said no; the rows are back by then.
 */
export function deleteLater(ids: string[], go: () => Promise<{ error?: string | null } | void>, on: { gone?: () => void; failed: (why: string) => void }): () => boolean {
  const key = ids.join()
  const run = async () => {
    const e = waiting.get(key)
    if (!e) return
    window.clearTimeout(e.timer)
    waiting.delete(key)
    const res = await go().catch((x) => ({ error: x instanceof Error ? x.message : String(x) }))
    if (res && res.error) {
      change((s) => ids.forEach((i) => s.delete(i)))
      return on.failed(res.error)
    }
    on.gone?.()
    // Lists that reload on their own catch up within a moment. After that the id may be used again.
    window.setTimeout(() => change((s) => ids.forEach((i) => s.delete(i))), 4000)
  }
  waiting.set(key, { timer: window.setTimeout(run, WAIT), run })
  change((s) => ids.forEach((i) => s.add(i)))
  return () => {
    const e = waiting.get(key)
    if (!e) return false
    window.clearTimeout(e.timer)
    waiting.delete(key)
    change((s) => ids.forEach((i) => s.delete(i)))
    return true
  }
}

/** Finishes every waiting delete now, for a save that could land on a row that's on its way out. */
export const settle = () => Promise.all([...waiting.values()].map((e) => e.run()))

const flush = () => void settle()
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
  window.addEventListener('pagehide', flush)
}
