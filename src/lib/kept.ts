import { useCallback, useEffect, useRef, useState } from 'react'

// What a page loaded, remembered while the app is open. Going back to Manufacturing or Prototypes
// shows the last list at once and loads the new one behind it, instead of saying "Loading" again.
// Only for lists on screen: forms that copy a value (a new test) still wait for the fresh one.

const kept = new Map<string, unknown>()

/** Signing out forgets everything, so the next person on a shared PC starts empty. */
export const forgetKept = () => kept.clear()

/** What's remembered under every key that starts like this, newest list last. */
export const keptLike = <T,>(start: string) => [...kept].filter(([k]) => k.startsWith(start)).map(([, v]) => v as T)

type Next<T> = T | ((cur: T) => T)
interface Held<T> {
  key: string | null
  value: T
}

/**
 * useState for loaded data. `had` says there is something to show for this key already.
 * Setting with an old key (an answer that came after the page moved on) changes nothing on screen.
 * `key` null: a plain useState, nothing remembered.
 */
export function useKept<T>(key: string | null, empty: T): [T, (next: Next<T>) => void, boolean] {
  const [held, setHeld] = useState<Held<T>>({ key: null, value: empty })
  const now = useRef(key)
  now.current = key
  const mine = held.key === key
  const known = key != null && kept.has(key)
  const value = mine ? held.value : known ? (kept.get(key!) as T) : held.value

  useEffect(() => {
    if (key != null && held.key === key) kept.set(key, held.value)
  }, [key, held])

  const set = useCallback(
    (next: Next<T>) => {
      if (now.current !== key) return
      setHeld((h) => {
        const cur = h.key === key ? h.value : key != null && kept.has(key) ? (kept.get(key) as T) : h.value
        return { key, value: typeof next === 'function' ? (next as (cur: T) => T)(cur) : next }
      })
    },
    [key],
  )
  return [value, set, known || (key != null && mine)]
}
