import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from 'react'
import { Face } from './cards'
import { Ic } from './icons'
import { lines, newId, type Fields, type Kind } from './model'
import { Field, useThing, useVisit } from './parts'
import { Rich } from './rich'
import type { Store } from './store'
import { RealInfo, RealMaker, RealName, tickReal, useReal } from './tasks'
import { useAuth } from '../lib/auth'
import { useToast } from '../components/ui'
import { Tile, useBoardInfo } from './boards'
import { route, type Box, type Shape } from './view'
import { calm, come, go } from './motion'

// Cards, arrows and drawings. Each one listens to its own thing in the store, so a change redraws one
// card, not the board. Positions are set by hand (see store.ts).

/** How a card looks apart from its content: chosen, being typed in, in someone's hand. */
function useLook(store: Store, id: string) {
  return useSyncExternalStore(
    useCallback((fn) => store.on(id, fn), [store, id]),
    () => `${store.selected.has(id) ? 1 : 0}|${store.editing === id ? 1 : 0}|${store.holder(id)?.color ?? ''}`,
  ).split('|')
}

let watch: ResizeObserver | null = null
const watched = new WeakMap<Element, { store: Store; id: string }>()
function sizes() {
  return (watch ??= new ResizeObserver((all) => {
    for (const e of all) {
      const w = watched.get(e.target)
      const el = e.target as HTMLElement
      if (!w || !el.offsetWidth) continue
      w.store.sized(w.id, [el.offsetWidth, el.offsetHeight])
    }
  }))
}

/** How small each card can get, and which ones fill a height you give them. The rest never get lower than their words. */
export const LEAST: Partial<Record<Kind, [number, number]>> = { heading: [60, 30], image: [60, 60], video: [160, 100], map: [160, 120], sketch: [140, 100], color: [90, 80], board: [100, 100], table: [120, 60], column: [160, 100], note: [100, 40], doc: [140, 80] }
export const leastOf = (kind: Kind) => LEAST[kind] ?? [140, 40]
export const FILLS: Kind[] = ['image', 'video', 'map', 'sketch', 'color', 'doc', 'board']

export const Card = memo(function Card({ store, id }: { store: Store; id: string }) {
  const el = useRef<HTMLElement>(null)
  const thing = useThing(store, id)
  const [chosen, editing, taken] = useLook(store, id)
  useLayoutEffect(() => {
    const e = el.current!
    if (store.lively) come(e, { opacity: 0, scale: 0.86 })
    return () => {
      if (!store.lively) return
      go(e, { opacity: 0, scale: 0.86 }, 140, () => {
        e.classList.remove('chosen', 'held', 'editing', 'taken')
        return false
      })
    }
  }, [store])
  useLayoutEffect(() => {
    const e = el.current!
    const place = () => {
      const [x, y] = store.pos(id)
      e.style.translate = `${x}px ${y}px`
      if (thing.kind === 'column') e.style.height = `${store.tall.get(id) ?? 128}px`
    }
    place()
    store.sized(id, [e.offsetWidth, e.offsetHeight])
    watched.set(e, { store, id })
    sizes().observe(e)
    const off = store.onMove(id, place)
    return () => {
      off()
      sizes().unobserve(e)
    }
  }, [store, id, thing.kind])
  const f = thing.f
  // A column folds and opens smoothly; its cards go and come by themselves
  const shut = f.shut === true
  const was = useRef(shut)
  useLayoutEffect(() => {
    if (was.current === shut) return
    was.current = shut
    const [from, to] = [store.size(id)[1], store.tall.get(id)]
    if (thing.kind === 'column' && to && !calm()) el.current!.animate({ height: [`${from}px`, `${to}px`] }, { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
  }, [store, id, shut, thing.kind])
  const col = store.colOf(id)
  const room = useSyncExternalStore(
    useCallback((fn) => (col ? store.on(col, fn) : () => {}), [store, col]),
    () => (col ? store.roomIn(col) : 0),
  )
  const [w, h] = [col ? room : typeof f.w === 'number' ? f.w : null, typeof f.h === 'number' ? f.h : null]
  const lock = f.lock === true
  const cls = `bb-card bb-card--${thing.kind}${chosen === '1' ? ' chosen' : ''}${taken ? ' taken' : ''}${editing === '1' ? ' editing' : ''}${col ? ' in-col' : ''}${w ? ' has-w' : ''}${h && thing.kind !== 'column' ? ' has-h' : ''}${f.shut === true ? ' shut' : ''}${f.color ? ' tinted' : ''}`
  const own = !['note', 'todo', 'heading', 'board'].includes(thing.kind)
  const style = { ...(taken && { '--who': taken }), ...(w && { width: w, maxWidth: 'none' }), ...(h && thing.kind !== 'column' && { minHeight: h, '--h': `${h}px` }), ...(f.color && { '--c': `var(--bt-${f.color})` }), ...(thing.kind === 'board' && (w || h) && { '--t': `${Math.max(40, Math.min((w ?? 156) - 20, (h ?? store.size(id)[1]) - 74))}px` }) } as CSSProperties
  return (
    <article ref={el} className={cls} data-card={id} style={style}>
      {own ? <Face store={store} id={id} editing={editing === '1'} chosen={chosen === '1'} /> : thing.kind === 'board' ? <BoardFace store={store} id={id} editing={editing === '1'} /> : editing === '1' ? <Editor store={store} id={id} /> : thing.kind === 'todo' ? <Todo store={store} id={id} f={f} /> : <Words kind={thing.kind} text={String(f.text ?? '')} />}
      {chosen === '1' && lock && <span className="bb-locked" title="Locked"><Ic name="lock" /></span>}
      {chosen === '1' && store.canEdit && !lock && f.shut !== true && (
        <>
          {!col && <span className="bb-size bb-size--x" data-size={id} data-side="x" aria-hidden="true" />}
          <span className="bb-size bb-size--y" data-size={id} data-side="y" aria-hidden="true" />
          {!col && <span className="bb-size" data-size={id} data-side="xy" aria-hidden="true" />}
        </>
      )}
    </article>
  )
})

/** A board on a board. Its name and icon belong to the board itself, so they're the same everywhere. */
function BoardFace({ store, id, editing }: { store: Store; id: string; editing: boolean }) {
  const { info, set } = useBoardInfo(String(store.things.get(id)!.f.board))
  const n = Number(info.n ?? 0)
  return (
    <>
      <Tile info={info} />
      {editing ? (
        <Field value={String(info.title ?? '')} onText={(title) => set({ title: title.replace(/\n/g, ' ') })} label="Name this board" focus
          onKey={(e) => {
            if (e.key !== 'Escape' && (e.key !== 'Enter' || e.nativeEvent.isComposing)) return
            e.preventDefault()
            e.stopPropagation()
            store.edit(null)
          }} />
      ) : (
        <h3 dir="auto">{String(info.title || 'New board')}</h3>
      )}
      <p className="bb-count">{n === 1 ? '1 card' : `${n} cards`}</p>
    </>
  )
}

function Words({ kind, text }: { kind: string; text: string }) {
  if (kind === 'heading') return <h2 dir="auto">{text || 'Heading'}</h2>
  return text ? <Rich text={text} /> : <p className="bb-empty">Write something</p>
}

function Tick({ store, id, line, done, text, k }: { store: Store; id: string; line: string; done: boolean; text: string; k: string | null }) {
  const real = useReal(k)
  const { userId, name } = useAuth()
  const toast = useToast()
  const on = real.done ?? done
  const press = () => {
    if (!store.canEdit || store.locked(id)) return
    store.change([{ id, kind: 'todo', f: { [`d:${line}`]: !on } }])
    if (real.done !== null && userId) tickReal(real, !on, { userId, name: name ?? '' }).then((why) => why && toast(why))
  }
  // Ticked in the Calendar or in Changes: the board's own copy follows, for when that can't be read
  const now = real.done
  useEffect(() => {
    if (now !== null && store.canEdit && done !== now) {
      const t = setTimeout(() => store.change([{ id, kind: 'todo', f: { [`d:${line}`]: now } }], true), 1500)
      return () => clearTimeout(t)
    }
  }, [now, done, store, id, line])
  return (
    <button type="button" className="bb-tick" role="checkbox" aria-checked={on} aria-label={text || 'To-do'} onClick={press}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </button>
  )
}
const realOf = (f: Fields, line: string) => (typeof f[`k:${line}`] === 'string' ? String(f[`k:${line}`]) : null)
function LineText({ f, line, text }: { f: Fields; line: string; text: string }) {
  const k = realOf(f, line)
  const words = useReal(k).text ?? text
  return <span dir="auto" className={words ? undefined : 'bb-empty'}><span className="bb-linetext">{words || 'To-do'}</span>{k && <RealInfo k={k} />}</span>
}

function Todo({ store, id, f }: { store: Store; id: string; f: Fields }) {
  const all = lines(f)
  return (
    <>
      <h3 dir="auto" className={f.title ? undefined : 'bb-empty'}>{String(f.title || 'To-do')}</h3>
      <ul>
        {all.map((l) => (
          <li key={l.id} className={l.done ? 'done' : undefined}>
            <Tick store={store} id={id} line={l.id} done={l.done} text={l.text} k={realOf(f, l.id)} />
            <LineText f={f} line={l.id} text={l.text} />
          </li>
        ))}
      </ul>
    </>
  )
}

/**
 * Typing in a card. Every letter is saved and sent as it's typed; undo takes the whole visit back in
 * one step once you leave the card.
 */
function Editor({ store, id }: { store: Store; id: string }) {
  const thing = useThing(store, id)
  const { kind, f } = thing
  const box = useRef<HTMLDivElement>(null)
  const [go, setGo] = useState<string | null>(null)
  const [making, setMaking] = useState<string | null>(null)
  const set = useVisit(store, id)
  useEffect(() => {
    if (!go) return
    box.current?.querySelector<HTMLTextAreaElement>(`[data-field="${go}"]`)?.focus({ preventScroll: true })
    setGo(null)
  }, [go])
  const leave = (e: { key: string; stopPropagation(): void }) => {
    if (e.key !== 'Escape') return false
    e.stopPropagation()
    store.edit(null)
    return true
  }
  if (kind !== 'todo')
    return (
      <div ref={box}>
        <Field value={String(f.text ?? '')} onText={(text) => set({ text })} label={kind === 'heading' ? 'Heading' : 'Write something'} focus
          onKey={(e) => {
            if (leave(e)) return
            if (kind === 'heading' && e.key === 'Enter') {
              e.preventDefault()
              store.edit(null)
            }
          }} />
      </div>
    )
  const all = lines(f)
  const addAfter = (i: number) => {
    const a = i < 0 ? (all[0]?.order ?? 1) - 1 : all[i].order
    const b = all[i + 1]?.order ?? a + 2
    const line = newId().slice(0, 8)
    set({ [`t:${line}`]: '', [`d:${line}`]: false, [`o:${line}`]: (a + b) / 2 })
    setGo(line)
  }
  const lineKey = (e: KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    const l = all[i]
    if (leave(e)) return
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      addAfter(i)
    } else if (e.key === 'Backspace' && !l.text && all.length > 1) {
      e.preventDefault()
      set({ [`t:${l.id}`]: null })
      setGo(all[i ? i - 1 : 1].id)
    }
  }
  return (
    <div ref={box}>
      <Field className="bb-title" value={String(f.title ?? '')} onText={(title) => set({ title })} label="To-do" focus={!!f.title || all.length === 0}
        onKey={(e) => {
          if (leave(e) || e.key !== 'Enter') return
          e.preventDefault()
          if (all.length) setGo(all[0].id)
          else addAfter(-1)
        }} />
      <ul>
        {all.map((l, i) => (
          <li key={l.id} className={l.done ? 'done' : undefined}>
            <Tick store={store} id={id} line={l.id} done={l.done} text={l.text} k={realOf(f, l.id)} />
            {realOf(f, l.id) ? (
              <div className="bb-taskline">
                <RealName k={realOf(f, l.id)!} name={l.id} text={l.text} onText={(t) => set({ [`t:${l.id}`]: t })} onKey={(e) => lineKey(e, i)} />
                <RealInfo k={realOf(f, l.id)!} />
              </div>
            ) : (
              <>
                <Field name={l.id} value={l.text} onText={(t) => set({ [`t:${l.id}`]: t })} label="To-do" focus={!f.title && i === 0} onKey={(e) => lineKey(e, i)} />
                <button type="button" className="bb-maketask" aria-label="Put it in Changes or the Calendar" title="Put it in Changes or the Calendar" onClick={() => setMaking(l.id)}><Ic name="task" /></button>
              </>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="bb-more" onClick={() => addAfter(all.length - 1)}>Add to-do</button>
      {making && <RealMaker store={store} id={id} line={making} onClose={() => setMaking(null)} />}
    </div>
  )
}

const boxOf = (store: Store, id: string): Box => {
  // A card in a folded column: the arrow holds on to the column
  if (store.hidden(id)) return boxOf(store, store.colOf(id)!)
  const [x, y] = store.pos(id)
  const [w, h] = store.size(id)
  return { x, y, w, h }
}
const endOf = (store: Store, f: Fields, end: 'a' | 'b'): Box => {
  const id = f[end]
  if (typeof id === 'string' && store.things.get(id)?.f.gone === false) return boxOf(store, id)
  return { x: Number(f[`${end}x`] ?? 0), y: Number(f[`${end}y`] ?? 0), w: 0, h: 0 }
}

/** How an arrow runs now, with whatever is being pulled on it. */
export function runOf(store: Store, id: string) {
  const f = { ...store.things.get(id)!.f, ...store.pulled.get(id) }
  const bend = typeof f.mx === 'number' && typeof f.my === 'number' ? ([f.mx, f.my] as [number, number]) : null
  const [a, b] = [endOf(store, f, 'a'), endOf(store, f, 'b')]
  return { ...route(a, b, (f.shape as Shape) ?? 'curve', bend), half: [(a.x + a.w / 2 + b.x + b.w / 2) / 2, (a.y + a.h / 2 + b.y + b.h / 2) / 2] }
}

export const Arrow = memo(function Arrow({ store, id }: { store: Store; id: string }) {
  const f = useThing(store, id).f
  const [chosen] = useLook(store, id)
  const g = useRef<SVGGElement>(null)
  useLayoutEffect(() => {
    const e = g.current!
    if (store.lively) come(e, { opacity: 0 })
    return () => {
      if (store.lively) go(e, { opacity: 0 }, 140)
    }
  }, [store])
  useLayoutEffect(() => {
    // Whichever cards it's tied to at the moment, also halfway through moving an end
    let ends = ''
    let offs: (() => void)[] = []
    const draw = () => {
      const r = runOf(store, id)
      const [hit, ln, ...grips] = g.current!.children
      hit.setAttribute('d', r.d)
      ln.setAttribute('d', r.d)
      ;[r.a, r.m, r.b].forEach((p, i) => grips[i].setAttribute('transform', `translate(${p[0]} ${p[1]})`))
      const now = { ...store.things.get(id)!.f, ...store.pulled.get(id) }
      const tied = [now.a, now.b].filter((x) => typeof x === 'string')
      if (tied.join() === ends) return
      ends = tied.join()
      offs.forEach((o) => o())
      offs = tied.map((x) => store.onMove(x, draw))
      tied.forEach((x) => store.colOf(x) && offs.push(store.onMove(store.colOf(x)!, draw)))
    }
    draw()
    const own = store.onMove(id, draw)
    return () => {
      own()
      offs.forEach((o) => o())
    }
  }, [store, id, f])
  return (
    <g ref={g} className={`bb-arrow${chosen === '1' ? ' chosen' : ''}${f.color ? ' tinted' : ''}`} data-arrow={id} style={f.color ? ({ '--c': `var(--bt-${f.color})` } as CSSProperties) : undefined}>
      <path className="hit" />
      <path className="ln" />
      {(['a', 'm', 'b'] as const).map((grip) => (
        <g key={grip} className="bb-grip" data-grip={grip}>
          <circle className="reach" r="15" />
          <circle className="dot" r="6" />
        </g>
      ))}
    </g>
  )
})

/** Words on an arrow, just under its middle. */
export const Label = memo(function Label({ store, id }: { store: Store; id: string }) {
  const f = useThing(store, id).f
  const [chosen, editing] = useLook(store, id)
  const el = useRef<HTMLDivElement>(null)
  const show = editing === '1' || !!f.label
  useLayoutEffect(() => {
    if (!show) return
    const place = () => {
      if (!el.current || !store.things.get(id)) return
      const { m } = runOf(store, id)
      el.current.style.translate = `${m[0]}px ${m[1]}px`
    }
    place()
    const offs = [store.onMove(id, place), ...[f.a, f.b].filter((x) => typeof x === 'string').map((x) => store.onMove(x as string, place))]
    return () => offs.forEach((o) => o())
  }, [store, id, f, show])
  if (!show) return null
  return (
    <div ref={el} className={chosen === '1' ? 'bb-label chosen' : 'bb-label'} data-arrow={id}>
      {editing === '1' ? <LabelEdit store={store} id={id} /> : <span dir="auto">{String(f.label)}</span>}
    </div>
  )
})
function LabelEdit({ store, id }: { store: Store; id: string }) {
  const f = useThing(store, id).f
  const set = useVisit(store, id)
  return <input dir="auto" data-live autoFocus maxLength={80} size={Math.max(8, String(f.label ?? '').length)} value={String(f.label ?? '')} placeholder="Label" aria-label="Label" onChange={(e) => set({ label: e.target.value })} onBlur={() => store.edit(null)} onKeyDown={(e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return
    e.stopPropagation()
    store.edit(null)
  }} />
}

export const Ink = memo(function Ink({ store, id }: { store: Store; id: string }) {
  const f = useThing(store, id).f
  return <path d={String(f.d)} data-ink={id} className={f.pen === 'marker' ? 'bb-ink bb-ink--marker' : 'bb-ink'} style={{ stroke: `var(--bb-${f.color})` }} />
})
