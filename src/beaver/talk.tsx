import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { calm, go } from './motion'
import { NoteText, Writer } from '../components/Comments'
import { Sheet, useToast } from '../components/ui'
import { useAuth } from '../lib/auth'
import { firstName } from '../lib/cal'
import { ago, notify } from '../lib/mfg'
import { usePeople } from '../lib/useMfg'
import { boardPath, canOpen } from './boards'
import { Ic } from './icons'
import { newId, type Fields, type Thing } from './model'
import type { Point, Store } from './store'
import type { View } from './view'
import { Avatar, Photo } from './who'

// Comments: on a card, or on a spot on the board. The first one starts the conversation and carries
// whether it's done; replies point at it (re). A comment is only ever changed by who wrote it, which
// the database checks too.

/** A conversation's place: a card, or a comment that stands on the board, or a new spot. */
export type Place = { card: string } | { pin: string } | { at: Point }

const alive = (t: Thing | undefined) => !!t && t.f.gone !== true
const comments = (store: Store) => [...store.things.values()].filter((t) => t.kind === 'comment' && !t.f.emoji && alive(t))
const roots = (store: Store, all: Thing[]) => all.filter((t) => !t.f.re && t.f.done !== true && (typeof t.f.on !== 'string' || (alive(store.things.get(t.f.on)) && !store.hidden(t.f.on))))

function useComments(store: Store) {
  const v = useSyncExternalStore(useCallback((fn) => store.on('any', fn), [store]), () => store.version)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => comments(store), [store, v])
}

/** The round marks on the board, one per conversation place. */
export function Pins({ store, open, onOpen }: { store: Store; open: Place | null; onOpen: (p: Place) => void }) {
  const all = useComments(store)
  const { nameOf } = usePeople()
  const marks = new Map<string, { place: Place; all: Thing[] }>()
  for (const r of roots(store, all)) {
    const card = typeof r.f.on === 'string' ? r.f.on : null
    const key = card ?? r.id
    const m = marks.get(key) ?? { place: card ? { card } : { pin: r.id }, all: [] }
    m.all.push(r, ...all.filter((t) => t.f.re === r.id))
    marks.set(key, m)
  }
  const on = open && ('card' in open ? open.card : 'pin' in open ? open.pin : null)
  return [...marks].map(([key, m]) => (
    <Pin key={key} store={store} id={key} card={'card' in m.place} on={on === key} n={m.all.filter((t) => t.f.text).length} who={String(m.all[0].f.by)} name={nameOf(String(m.all[0].f.by)) ?? ''} onOpen={() => onOpen(m.place)} />
  ))
}
function Pin({ store, id, card, on, n, who, name, onOpen }: { store: Store; id: string; card: boolean; on: boolean; n: number; who: string; name: string; onOpen: () => void }) {
  const el = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const place = () => {
      const [x, y] = store.pos(id)
      el.current!.style.translate = `${x + (card ? store.size(id)[0] : 0)}px ${y}px`
    }
    place()
    return store.onMove(id, place)
  }, [store, id, card])
  return (
    <button ref={el} type="button" className={on ? 'bb-pin on' : 'bb-pin'} data-pin={id} aria-label={n === 1 ? '1 comment' : `${n} comments`} onClick={onOpen}>
      <span><Photo id={who} name={name} />{n > 1 && <b>{n}</b>}</span>
    </button>
  )
}

const phone = () => matchMedia('(max-width: 700px)').matches

/** A first comment turns the box for a spot into the one for its pin: the same box to the eye, so it stays still. */
let sent: string | null = null

export function Talk({ store, view, place, onPlace, title }: { store: Store; view: View; place: Place; onPlace: (p: Place | null) => void; title: string }) {
  const box = useRef<HTMLDivElement>(null)
  const small = phone()
  const close = () => onPlace(null)
  useLayoutEffect(() => {
    if (small) return
    const el = box.current!
    const id = 'card' in place ? place.card : 'pin' in place ? place.pin : null
    const put = () => {
      const [x, y] = id ? store.pos(id) : (place as { at: Point }).at
      const w = 'card' in place ? store.size(place.card)[0] : 0
      const r = view.el!.getBoundingClientRect()
      const [sx, sy] = [view.x + (x + w) * view.z + 24, view.y + y * view.z - 12]
      // To the left of the card when there's no room on the right
      const left = Math.max(8, sx + 340 > r.width ? Math.min(view.x + x * view.z - 348, r.width - 348) : sx)
      const top = Math.max(64, Math.min(r.height - el.offsetHeight - 84, sy))
      el.style.translate = `${left}px ${top}px`
      // It grows out of the spot, and goes back into it
      el.style.transformOrigin = `${view.x + (x + w) * view.z - left}px ${view.y + y * view.z - top}px`
    }
    put()
    const offs = [view.on(put), id ? store.onMove(id, put) : () => {}]
    const size = new ResizeObserver(put)
    size.observe(el)
    return () => {
      offs.forEach((o) => o())
      size.disconnect()
    }
  }, [store, view, place, small])
  useLayoutEffect(() => {
    const el = box.current
    if (!el || calm()) return
    if (!('pin' in place && place.pin === sent)) {
      el.animate({ scale: [0.2, 1], borderRadius: ['60px', '18px'] }, { duration: 340, easing: 'cubic-bezier(0.22, 1.25, 0.36, 1)' })
      el.animate({ opacity: [0, 1] }, { duration: 120, easing: 'ease-out' })
    }
    // Not when another box took its place
    return () => go(el, { opacity: 0, scale: 0.3 }, 150, (home) => !!home.querySelector('.bb-talk:not(.bb-ghost)'))
  // The box is made anew for every place
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const body = <Thread store={store} place={place} onPlace={onPlace} title={title} />
  if (small) return <Sheet open onClose={close} title="Comments">{body}</Sheet>
  return (
    <div className="bb-talk" ref={box} role="dialog" aria-label="Comments" onKeyDown={(e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }}>
      {body}
    </div>
  )
}

function Thread({ store, place, onPlace, title }: { store: Store; place: Place; onPlace: (p: Place | null) => void; title: string }) {
  const { userId, name } = useAuth()
  const { people, nameOf } = usePeople()
  const toast = useToast()
  const all = useComments(store)
  const [editing, setEditing] = useState<string | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const heads = 'at' in place ? [] : roots(store, all).filter((r) => ('card' in place ? r.f.on === place.card : r.id === place.pin))
  const ids = new Set(heads.map((r) => r.id))
  const said = all.filter((t) => ids.has(t.id) || ids.has(String(t.f.re))).sort((a, b) => Number(a.f.made) - Number(b.f.made))
  const may = people.filter((p) => canOpen(store.board, p.id))
  const n = said.length
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [n])

  const send = async (text: string, mentions: string[]) => {
    if (!text || !userId) return false
    const root = heads[0]
    const id = newId()
    const where: Fields = root ? { re: root.id } : 'card' in place ? { on: place.card } : 'at' in place ? { x: Math.round(place.at[0]), y: Math.round(place.at[1]) } : {}
    store.change([{ id, kind: 'comment', f: { by: userId, text, made: Date.now(), done: false, gone: false, z: 0, ...where } }], true)
    if (!root && 'at' in place) {
      sent = id
      setTimeout(() => (sent = null), 500)
      onPlace({ pin: id })
    }
    const link = `${boardPath(store.board)}?c=${root?.id ?? id}`
    const words = text.length > 90 ? `${text.slice(0, 90)}…` : text
    const told = mentions.filter((p) => canOpen(store.board, p))
    // And everyone already talking here
    const others = said.map((t) => String(t.f.by)).filter((p) => !told.includes(p) && canOpen(store.board, p))
    // It has to be in the database before anyone opens the link
    const up = store.cloud?.flush() ?? Promise.resolve()
    up.then(() => Promise.all([
      notify(told, 'mention', `${firstName(name)} mentioned you on ${title}: “${words}”`, link, userId),
      notify(others, 'comment', `${firstName(name)} replied on ${title}: “${words}”`, link, userId),
    ])).catch(() => {})
    return true
  }
  const done = () => {
    const edits = heads.map((r) => ({ id: r.id, kind: 'comment' as const, f: { done: true } }))
    store.change(edits)
    onPlace(null)
    toast('Conversation done', { undo: () => store.change(edits.map((e) => ({ ...e, f: { done: false } })), true) })
  }
  const remove = (t: Thing) => {
    // The first one holds the conversation, so while there are answers only its words go
    const holds = said.some((x) => x.f.re === t.id)
    const f: Fields = holds ? { text: '' } : { gone: true }
    const back: Fields = holds ? { text: t.f.text } : { gone: false }
    store.change([{ id: t.id, kind: 'comment', f }], true)
    toast('Comment deleted', { undo: () => store.change([{ id: t.id, kind: 'comment', f: back }], true) })
    if (said.length === 1 && 'pin' in place) onPlace(null)
  }

  return (
    <div className="cal-thread--compact">
      {n > 0 && (
        <>
          <div className="bb-talk__head">
            <b>{n === 1 ? '1 comment' : `${n} comments`}</b>
            {store.canComment && <button type="button" className="q-btn" onClick={done}><Ic name="check" />Done</button>}
          </div>
          <ol className="cal-notes__list" ref={list}>
            {said.map((t) => (
              <li key={t.id} className="cal-note">
                <Avatar id={String(t.f.by)} name={nameOf(String(t.f.by)) ?? ''} className="cal-av" />
                <div className="cal-note__body">
                  <div className="cal-note__who small">
                    <span className="strong">{firstName(nameOf(String(t.f.by))) || 'Someone'}</span>
                    <span className="soft"> · {ago(new Date(Number(t.f.made)).toISOString())}</span>
                  </div>
                  {editing === t.id ? (
                    <Writer targetId={t.id} people={may} placeholder="Edit the comment" initial={String(t.f.text)} photosAllowed={false} autoFocus cta="Save" onCancel={() => setEditing(null)} send={async (text) => {
                      if (!text) return false
                      store.change([{ id: t.id, kind: 'comment', f: { text } }], true)
                      setEditing(null)
                      return true
                    }} />
                  ) : t.f.text ? <NoteText text={String(t.f.text)} /> : <p className="soft">Deleted</p>}
                  {t.f.by === userId && t.f.text && editing !== t.id && (
                    <div className="cal-note__acts">
                      <button type="button" className="text-btn small" onClick={() => setEditing(t.id)}>Edit</button>
                      <button type="button" className="text-btn small" onClick={() => remove(t)}>Delete</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      {store.canComment ? (
        <Writer key={heads[0]?.id ?? 'new'} targetId={store.board} people={may} placeholder={n ? 'Reply' : 'Write a comment'} photosAllowed={false} autoFocus={!phone()} send={(text, _p, mentions) => send(text, mentions)} />
      ) : !n && <p className="soft">No comments yet</p>}
    </div>
  )
}

/** Where a link to a comment leads. */
export function placeOfComment(store: Store, id: string): Place | null {
  const t = store.things.get(id)
  if (!t || t.kind !== 'comment') return null
  const root = typeof t.f.re === 'string' ? store.things.get(t.f.re) : t
  if (!root) return null
  return typeof root.f.on === 'string' ? { card: root.f.on } : { pin: root.id }
}
