import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent } from 'react'
import type { Edit, Fields } from './model'
import type { Store } from './store'

// What every kind of card is made with.

export function useThing(store: Store, id: string) {
  return useSyncExternalStore(
    useCallback((fn) => store.on(id, fn), [store, id]),
    () => store.things.get(id)!,
  )
}

/**
 * Changes made while a card is open. Every letter is saved and sent as it's typed; undo takes the whole
 * visit back in one step once you leave the card.
 */
export function useVisit(store: Store, id: string) {
  const start = useRef<Fields>(store.things.get(id)!.f)
  const touched = useRef(new Set<string>())
  const { kind } = store.things.get(id)!
  useEffect(() => {
    const before = start.current
    const keys = touched.current
    return () => {
      const now = store.things.get(id)?.f ?? {}
      const step: Edit = { id, kind, before: {}, after: {} }
      for (const k of keys) {
        step.before[k] = before[k] ?? null
        step.after[k] = now[k] ?? null
      }
      keys.clear()
      start.current = now
      store.remember([step])
    }
  }, [store, id, kind])
  return useCallback(
    (f: Fields) => {
      Object.keys(f).forEach((k) => touched.current.add(k))
      store.change([{ id, kind, f }], true)
    },
    [store, id, kind],
  )
}

/** A text field as tall as its text. */
export function Field({ value, onText, label, className, onKey, focus, name }: { value: string; onText: (v: string) => void; label: string; className?: string; onKey?: (e: KeyboardEvent<HTMLTextAreaElement>) => void; focus?: boolean; name?: string }) {
  const el = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const e = el.current!
    e.style.height = '0'
    e.style.height = `${e.scrollHeight}px`
  }, [value])
  // Before the next key can arrive
  useLayoutEffect(() => {
    if (!focus) return
    const e = el.current!
    e.focus({ preventScroll: true })
    e.setSelectionRange(e.value.length, e.value.length)
  }, [focus])
  return <textarea ref={el} rows={1} dir="auto" data-field={name} className={className} aria-label={label} placeholder={label} value={value} onChange={(e) => onText(e.target.value)} onKeyDown={onKey} />
}
