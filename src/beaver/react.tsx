import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useAuth } from '../lib/auth'
import { firstName } from '../lib/cal'
import { usePeople } from '../lib/useMfg'
import { newId, type Thing } from './model'
import type { Store } from './store'

// Reactions on cards. Each is a tiny comment (kind comment, with emoji), so people who may only comment
// can react too, and the database holds everyone to their own.

export const EMOJI = ['👍', '❤️', '🎉', '😂', '👀', '❓']

export function react(store: Store, card: string, emoji: string, me: string) {
  const mine = [...store.things.values()].find((t) => t.kind === 'comment' && t.f.emoji === emoji && t.f.on === card && t.f.by === me)
  if (mine) store.change([{ id: mine.id, kind: 'comment', f: { gone: mine.f.gone !== true } }], true)
  else store.change([{ id: newId(), kind: 'comment', f: { by: me, emoji, on: card, made: Date.now(), gone: false, z: 0 } }], true)
}

export function Reactions({ store }: { store: Store }) {
  const v = useSyncExternalStore(useCallback((fn) => store.on('any', fn), [store]), () => store.version)
  const by = useMemo(() => {
    const m = new Map<string, Thing[]>()
    for (const t of store.things.values()) {
      if (t.kind !== 'comment' || !t.f.emoji || t.f.gone === true) continue
      const on = String(t.f.on)
      if (!store.things.get(on) || store.things.get(on)!.f.gone === true || store.hidden(on)) continue
      m.set(on, [...(m.get(on) ?? []), t])
    }
    return [...m]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, v])
  return by.map(([card, all]) => <Row key={card} store={store} card={card} all={all} />)
}
function Row({ store, card, all }: { store: Store; card: string; all: Thing[] }) {
  const el = useRef<HTMLDivElement>(null)
  const { userId } = useAuth()
  const { nameOf } = usePeople()
  useLayoutEffect(() => {
    const place = () => {
      const [x, y] = store.pos(card)
      el.current!.style.translate = `${x + 10}px ${y + store.size(card)[1] - 11}px`
    }
    place()
    return store.onMove(card, place)
  }, [store, card])
  return (
    <div className="bb-reacts" ref={el} data-pin="">
      {EMOJI.map((e) => [e, all.filter((t) => t.f.emoji === e)] as const).filter(([, l]) => l.length).map(([e, l]) => {
        const who = l.map((t) => firstName(nameOf(String(t.f.by)))).join(', ')
        return <button key={e} type="button" aria-pressed={l.some((t) => t.f.by === userId)} aria-label={`${e} ${l.length}, ${who}`} title={who} onClick={() => store.canComment && userId && react(store, card, e, userId)}>{e}{l.length > 1 && <b>{l.length}</b>}</button>
      })}
    </div>
  )
}
