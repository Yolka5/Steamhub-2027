import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ic, type BbIcon } from './icons'
import { webUrl } from './links'
import { newId, type Edit, type Fields } from './model'
import { Field, useThing } from './parts'
import type { Store } from './store'

// A document: a small page on the board, and the whole page once it's opened.
//
// Every paragraph is a block with three fields: b:<id> its text (a little HTML), bk:<id> what it is,
// bo:<id> its order. So two people writing in different paragraphs never touch each other's words. The
// page itself is one editable field, which is what makes selecting, deleting and pasting across
// paragraphs feel like any word processor; after each change the blocks are read back from it.

type Kind = 'p' | 'h1' | 'h2' | 'bullet' | 'number' | 'box' | 'done' | 'quote' | 'code' | 'rule'
interface Block {
  id: string
  kind: Kind
  html: string
  order: number
}
const KINDS: [Kind, BbIcon, string, string][] = [
  ['p', 'para', 'Text', ''], ['h1', 'h1', 'Big heading', '#'], ['h2', 'h2', 'Small heading', '##'], ['bullet', 'bullet', 'List', '-'], ['number', 'number', 'Numbered list', '1.'],
  ['box', 'box', 'To-do', '[]'], ['quote', 'quote', 'Quote', '>'], ['code', 'code', 'Code', '```'], ['rule', 'rule', 'Line', '---'],
]
const MARKS: [string, BbIcon, string, string][] = [['bold', 'bold', 'Bold', 'Ctrl B'], ['italic', 'italic', 'Italic', 'Ctrl I'], ['strikeThrough', 'strike', 'Strikethrough', 'Ctrl Shift X']]
const SHORT: Record<string, Kind> = { '#': 'h1', '##': 'h2', '###': 'h2', '-': 'bullet', '*': 'bullet', '1.': 'number', '[]': 'box', '[ ]': 'box', '>': 'quote', '```': 'code', '---': 'rule' }
/** What a new line after this one is. */
const NEXT: Partial<Record<Kind, Kind>> = { h1: 'p', h2: 'p', done: 'box', quote: 'p', rule: 'p' }
const LISTS: Kind[] = ['bullet', 'number', 'box', 'done']

const blocksOf = (f: Fields): Block[] =>
  Object.keys(f)
    .filter((k) => k.startsWith('bk:') && f[k])
    .map((k) => k.slice(3))
    .map((id) => ({ id, kind: f[`bk:${id}`] as Kind, html: String(f[`b:${id}`] ?? ''), order: Number(f[`bo:${id}`] ?? 0) }))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))

/** Only plain letters, bold, italic, strikethrough, code and web links ever get in or out. */
export function clean(html: string): string {
  const from = new DOMParser().parseFromString(html, 'text/html').body
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const names: Record<string, string> = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', S: 's', STRIKE: 's', DEL: 's', CODE: 'code' }
  const walk = (n: Node): string => {
    if (n.nodeType === 3) return esc((n.textContent ?? '').replace(/\u200b/g, '').replace(/\u00a0/g, ' '))
    if (!(n instanceof Element) && n.nodeType !== 1) return ''
    const el = n as Element
    if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(el.tagName)) return ''
    const inside = [...el.childNodes].map(walk).join('')
    if (el.tagName === 'BR') return '<br>'
    if (el.tagName === 'A') {
      const url = webUrl(el.getAttribute('href'))
      return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${inside}</a>` : inside
    }
    const t = names[el.tagName]
    return t && inside ? `<${t}>${inside}</${t}>` : inside
  }
  return [...from.childNodes].map(walk).join('').replace(/<br>$/, '')
}
const plain = (html: string) => new DOMParser().parseFromString(html.replace(/<br>/g, '\n'), 'text/html').body.textContent ?? ''

/** On the board: its name and how it starts. */
export function DocFace({ store, id, editing, onGoogle }: { store: Store; id: string; editing: boolean; onGoogle?: () => void }) {
  const { f } = useThing(store, id)
  const [home, setHome] = useState<Element | null>(null)
  const face = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => setHome(face.current!.closest('.bb')), [])
  const all = blocksOf(f).filter((b) => b.kind !== 'rule' && plain(b.html).trim())
  return (
    <div ref={face}>
      <h3 dir="auto" className={f.title ? undefined : 'bb-empty'}>{String(f.title || 'Untitled')}</h3>
      <div className="bb-lead">
        {all.slice(0, 7).map((b) => <p key={b.id} dir="auto" data-k={b.kind}>{plain(b.html)}</p>)}
        {!all.length && <p className="bb-empty">Press to write</p>}
      </div>
      {editing && home && createPortal(<Page store={store} id={id} onGoogle={onGoogle} />, home)}
    </div>
  )
}

const caretBlock = (root: HTMLElement) => {
  const s = getSelection()
  let n: Node | null = s?.anchorNode ?? null
  if (!n || !root.contains(n)) return null
  while (n && n.parentNode !== root) n = n.parentNode
  return n as HTMLElement | null
}
const picked = (root: HTMLElement) => {
  const s = getSelection()
  if (!s?.rangeCount || !root.contains(s.anchorNode)) return []
  const r = s.getRangeAt(0)
  return ([...root.children] as HTMLElement[]).filter((c) => r.intersectsNode(c))
}
/** The words from the start of the block to the caret. */
const before = (el: HTMLElement) => {
  const s = getSelection()!
  const r = document.createRange()
  r.selectNodeContents(el)
  r.setEnd(s.anchorNode!, s.anchorOffset)
  return r.toString()
}
const put = (el: Node, end = false) => {
  const s = getSelection()!
  const r = document.createRange()
  r.selectNodeContents(el)
  r.collapse(!end)
  s.removeAllRanges()
  s.addRange(r)
}

function Page({ store, id, onGoogle }: { store: Store; id: string; onGoogle?: () => void }) {
  const { f } = useThing(store, id)
  const root = useRef<HTMLDivElement>(null)
  const canEdit = store.canEdit
  const [now, setNow] = useState<{ kind: Kind; marks: string }>({ kind: 'p', marks: '' })
  const [slash, setSlash] = useState<{ find: string; at: number; x: number; y: number } | null>(null)
  const [link, setLink] = useState<{ range: Range; url: string } | null>(null)

  // ---------- undo: a step per pause ----------
  const step = useRef<Edit>({ id, kind: 'doc', before: {}, after: {} })
  const steps = useRef(0)
  const pause = useRef(0)
  const flush = useCallback(() => {
    clearTimeout(pause.current)
    const s = step.current
    if (!Object.keys(s.after).length) return
    store.remember([s])
    steps.current++
    step.current = { id, kind: 'doc', before: {}, after: {} }
  }, [store, id])
  const set = useCallback((g: Fields) => {
    if (!Object.keys(g).length) return
    const was = store.things.get(id)!.f
    for (const k of Object.keys(g)) {
      if (!(k in step.current.before)) step.current.before[k] = was[k] ?? null
      step.current.after[k] = g[k]
    }
    store.change([{ id, kind: 'doc', f: g }], true)
    clearTimeout(pause.current)
    pause.current = window.setTimeout(flush, 700)
  }, [store, id, flush])
  useEffect(() => flush, [flush])

  // ---------- the page and the blocks ----------
  /** Puts the saved blocks on the page. The paragraph being typed in stays alone unless `all`. */
  const draw = useCallback((all = false) => {
    const el = root.current!
    const want = blocksOf(store.things.get(id)?.f ?? {})
    const have = new Map(([...el.children] as HTMLElement[]).map((c) => [c.dataset.b, c]))
    const mine = !all && document.activeElement === el ? caretBlock(el) : null
    let spot: Element | null = el.firstElementChild
    for (const b of want) {
      let c = have.get(b.id)
      have.delete(b.id)
      if (!c) {
        c = document.createElement('div')
        c.dataset.b = b.id
        c.dir = 'auto'
      }
      if (c !== mine) {
        if (c.dataset.k !== b.kind) c.dataset.k = b.kind
        if (clean(c.innerHTML) !== b.html || !c.firstChild) c.innerHTML = b.html || '<br>'
      }
      if (c === spot) spot = spot.nextElementSibling
      else el.insertBefore(c, spot)
    }
    for (const c of have.values()) if (c !== mine) c.remove()
  }, [store, id])

  /** Reads the page back and saves what's different. */
  const read = useCallback(() => {
    const el = root.current!
    const f = store.things.get(id)!.f
    const was = new Map(blocksOf(f).map((b) => [b.id, b]))
    const g: Fields = {}
    const used = new Set<string>()
    // Bare text, from deleting everything
    for (const n of [...el.childNodes])
      if (n.nodeType === 3 || (n as Element).tagName !== 'DIV') {
        const d = document.createElement('div')
        el.insertBefore(d, n)
        d.append(n)
        if (n.nodeType === 3) put(d, true)
      }
    if (!el.children.length) {
      el.append(document.createElement('div'))
      el.firstElementChild!.innerHTML = '<br>'
      put(el.firstElementChild!)
    }
    const kids = [...el.children] as HTMLElement[]
    kids.forEach((c) => {
      // Splitting a paragraph copies its name: the second one gets its own
      if (!c.dataset.b || used.has(c.dataset.b)) {
        const from = c.dataset.b ? ((c.dataset.k ?? 'p') as Kind) : 'p'
        c.dataset.b = newId().slice(0, 8)
        c.dataset.k = NEXT[from] ?? from
        c.dir = 'auto'
      }
      c.dataset.k ||= 'p'
      used.add(c.dataset.b)
      // Joining paragraphs makes Chrome write their looks into the text
      c.querySelectorAll('span, font').forEach((s) => s.replaceWith(...s.childNodes))
      c.querySelectorAll('[style]').forEach((s) => s.removeAttribute('style'))
      c.removeAttribute('style')
    })
    // Orders: keep what still goes up, give the rest a place in between
    let last = -Infinity
    kids.forEach((c, i) => {
      const b = was.get(c.dataset.b!)
      let o = b?.order
      if (o === undefined || o <= last) {
        const next = kids.slice(i + 1).map((k) => was.get(k.dataset.b!)?.order).find((v) => v !== undefined && v > last)
        const from = last === -Infinity ? (next ?? 1) - 1 : last
        o = next === undefined ? from + 1 : last === -Infinity ? from : (from + next) / 2
      }
      last = o
      const html = clean(c.innerHTML)
      const n = c.dataset.b!
      if (b?.order !== o) g[`bo:${n}`] = o
      if (b?.kind !== c.dataset.k) g[`bk:${n}`] = c.dataset.k!
      if (b?.html !== html) g[`b:${n}`] = html
    })
    for (const n of was.keys()) if (!used.has(n)) g[`bk:${n}`] = null
    set(g)
  }, [store, id, set])

  useLayoutEffect(() => draw(), [f, draw])
  useEffect(() => {
    const el = root.current!
    // A new document always has a line to write on
    if (canEdit && !el.children.length) read()
    if (canEdit && store.things.get(id)!.f.title) {
      el.focus({ preventScroll: true })
      put(el.lastElementChild!, true)
    }
    flush()
  }, [canEdit, read, flush, store, id])

  // ---------- where the caret is ----------
  useEffect(() => {
    const look = () => {
      const el = root.current
      const b = el && caretBlock(el)
      if (!b) return
      // A ticked line is struck through by its look, which isn't the mark
      const at = getSelection()!.anchorNode
      const marks = MARKS.map(([m]) => ((m === 'strikeThrough' ? (at?.nodeType === 1 ? (at as Element) : at?.parentElement)?.closest('s, strike') : document.queryCommandState(m)) ? 1 : 0)).join('')
      setNow((n) => (n.kind === b.dataset.k && n.marks === marks ? n : { kind: (b.dataset.k ?? 'p') as Kind, marks }))
    }
    document.addEventListener('selectionchange', look)
    return () => document.removeEventListener('selectionchange', look)
  }, [])

  const turn = (kind: Kind) => {
    const el = root.current!
    const all = picked(el)
    if (kind === 'rule') {
      const at = all[all.length - 1] ?? el.lastElementChild
      const line = document.createElement('div')
      line.dataset.b = newId().slice(0, 8)
      line.dataset.k = 'rule'
      line.innerHTML = '<br>'
      const next = document.createElement('div')
      next.innerHTML = '<br>'
      if (at.textContent) at.after(line, next)
      else at.replaceWith(line, next)
      put(next)
    } else {
      const same = all.every((c) => c.dataset.k === kind)
      all.forEach((c) => (c.dataset.k = same ? 'p' : kind))
      setNow((n) => ({ ...n, kind: same ? 'p' : kind }))
    }
    read()
    flush()
  }
  const mark = (m: string) => {
    document.execCommand(m)
    read()
  }
  const askLink = () => {
    const s = getSelection()
    if (!s?.rangeCount || !root.current!.contains(s.anchorNode)) return
    const a = (s.anchorNode as Node).parentElement?.closest('a')
    const range = s.getRangeAt(0).cloneRange()
    if (a) range.selectNodeContents(a)
    setLink({ range, url: a?.getAttribute('href') ?? '' })
  }
  const setHref = () => {
    if (!link) return
    const s = getSelection()!
    root.current!.focus({ preventScroll: true })
    s.removeAllRanges()
    s.addRange(link.range)
    const url = webUrl(link.url)
    if (!link.url.trim()) document.execCommand('unlink')
    else if (url && link.range.collapsed) document.execCommand('insertHTML', false, clean(`<a href="${url.replace(/"/g, '%22')}">${url.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a>`))
    else if (url) document.execCommand('createLink', false, url)
    setLink(null)
    read()
  }

  const hits = slash ? KINDS.filter(([k, , name]) => `${name} ${k}`.toLowerCase().includes(slash.find.toLowerCase())) : []
  const choose = (kind: Kind) => {
    const b = caretBlock(root.current!)!
    // Takes off the "/" and what was typed after it
    const text = before(b)
    for (let i = text.length - text.lastIndexOf('/'); i > 0; i--) document.execCommand('delete')
    setSlash(null)
    const at = caretBlock(root.current!)
    if (at && at.dataset.k !== kind) turn(kind)
  }

  const onInput = () => {
    const el = root.current!
    read()
    const b = caretBlock(el)
    if (!b) return
    const text = before(b)
    const m = b.dataset.k === 'code' ? null : /(?:^|\s)\/([a-z ]{0,14})$/i.exec(text)
    if (m) {
      const r = getSelection()!.getRangeAt(0).getBoundingClientRect()
      const box = r.height ? r : b.getBoundingClientRect()
      setSlash({ find: m[1], at: 0, x: Math.min(box.left, innerWidth - 240), y: box.bottom > innerHeight - 330 ? box.top - 320 : box.bottom + 6 })
    } else setSlash(null)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = root.current!
    const b = caretBlock(el)
    const ctrl = e.ctrlKey || e.metaKey
    e.stopPropagation()
    if (slash && hits.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        return setSlash({ ...slash, at: (slash.at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length })
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        return choose(hits[Math.min(slash.at, hits.length - 1)][0])
      }
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      return slash ? setSlash(null) : store.edit(null)
    }
    if (ctrl && !e.altKey && /^Key[ZY]$/.test(e.code)) {
      e.preventDefault()
      flush()
      const redo = e.code === 'KeyY' || e.shiftKey
      // Only what was done in here: the board's own steps wait until the page is closed
      if (redo ? !store.canRedo : !steps.current) return
      steps.current += redo ? 1 : -1
      if (redo) store.redo()
      else store.undo()
      const n = b?.dataset.b
      draw(true)
      const back = el.querySelector(`[data-b="${n}"]`) ?? el.lastElementChild
      return back && put(back, true)
    }
    if (ctrl && e.code === 'KeyK') {
      e.preventDefault()
      return askLink()
    }
    if (ctrl && e.shiftKey && e.code === 'KeyX') {
      e.preventDefault()
      return mark('strikeThrough')
    }
    if (!b || !getSelection()!.isCollapsed) return
    const kind = b.dataset.k as Kind
    if (e.key === ' ') {
      const k = SHORT[before(b)]
      if (!k || kind !== 'p') return
      e.preventDefault()
      const r = getSelection()!.getRangeAt(0)
      r.setStart(b, 0)
      r.deleteContents()
      if (!b.firstChild || !b.textContent) b.innerHTML = '<br>'
      put(b)
      turn(k)
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      if (['---', '```'].includes(b.textContent ?? '') && kind === 'p') {
        e.preventDefault()
        const k = SHORT[b.textContent!]
        b.innerHTML = '<br>'
        put(b)
        return turn(k)
      }
      // Enter on an empty line of a list ends the list; in code it's a line of the same code
      if (!b.textContent && (LISTS.includes(kind) || kind === 'quote' || kind === 'code')) {
        e.preventDefault()
        b.dataset.k = 'p'
        read()
      } else if (kind === 'code') {
        e.preventDefault()
        document.execCommand('insertLineBreak')
      }
    } else if (e.key === 'Backspace' && !before(b)) {
      if (kind !== 'p') {
        e.preventDefault()
        b.dataset.k = 'p'
        read()
      } else if ((b.previousElementSibling as HTMLElement | null)?.dataset.k === 'rule') {
        e.preventDefault()
        b.previousElementSibling!.remove()
        read()
      }
    }
  }

  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault()
    const html = e.clipboardData.getData('text/html')
    const text = e.clipboardData.getData('text/plain').replace(/\r/g, '')
    const url = webUrl(text.trim())
    if (url && !getSelection()!.isCollapsed) document.execCommand('createLink', false, url)
    else {
      const parts = html ? fromHtml(html) : text.split(/\n+/).map((t) => ({ kind: 'p' as Kind, html: t.replace(/&/g, '&amp;').replace(/</g, '&lt;') }))
      if (parts.length < 2) document.execCommand('insertHTML', false, url && !html ? clean(`<a href="${url.replace(/"/g, '%22')}">${text.trim().replace(/&/g, '&amp;')}</a>`) : (parts[0]?.html ?? ''))
      else {
        if (!getSelection()!.isCollapsed) document.execCommand('delete')
        let at = caretBlock(root.current!) ?? (root.current!.lastElementChild as HTMLElement)
        const empty = !at.textContent
        for (const p of parts) {
          const d = document.createElement('div')
          d.dataset.b = newId().slice(0, 8)
          d.dataset.k = p.kind
          d.dir = 'auto'
          d.innerHTML = p.html || '<br>'
          at.after(d)
          if (empty && p === parts[0]) at.remove()
          at = d
        }
        put(at, true)
      }
    }
    read()
  }

  const title = String(f.title ?? '')
  const box = useRef<HTMLDivElement>(null)
  const close = () => store.edit(null)
  return (
    <div className="bb-doc" role="dialog" aria-modal="true" aria-label={title || 'Document'} ref={box} onPointerDown={(e) => e.target === e.currentTarget && close()} onKeyDown={(e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }}>
      <article>
        <header className="bb-docbar" role="toolbar" aria-label="Writing">
          {canEdit && (
            <div className="bb-docbar__tools">
              {KINDS.map(([k, ic, name, short]) => (
                <button key={k} type="button" aria-label={name} title={short ? `${name}  ${short}` : name} aria-pressed={now.kind === k || (k === 'box' && now.kind === 'done')} onMouseDown={(e) => e.preventDefault()} onClick={() => turn(k)}><Ic name={ic} /></button>
              ))}
              <hr />
              {MARKS.map(([m, ic, name, key], i) => (
                <button key={m} type="button" aria-label={name} title={`${name}  ${key}`} aria-pressed={now.marks[i] === '1'} onMouseDown={(e) => e.preventDefault()} onClick={() => mark(m)}><Ic name={ic} /></button>
              ))}
              <button type="button" aria-label="Link" title="Link  Ctrl K" onMouseDown={(e) => e.preventDefault()} onClick={askLink}><Ic name="link" /></button>
            </div>
          )}
          {canEdit && onGoogle && <button type="button" aria-label="Copy to Google Docs" title="Copy to Google Docs" onClick={onGoogle}><Ic name="google" /></button>}
          <button type="button" className="bb-docbar__close" aria-label="Close" onClick={close}><Ic name="close" /></button>
          {link && (
            <form className="bb-ask" onSubmit={(e) => {
              e.preventDefault()
              setHref()
            }}>
              <input className="field" autoFocus value={link.url} placeholder="Paste an address" aria-label="Address" onChange={(e) => setLink({ ...link, url: e.target.value })} onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                e.stopPropagation()
                setLink(null)
              }} />
              <button type="submit" className="q-btn">{link.url.trim() ? 'Link' : 'Take off'}</button>
            </form>
          )}
        </header>
        <div className="bb-paper">
          {canEdit ? (
            <Field className="bb-doctitle" value={title} onText={(t) => set({ title: t.replace(/\n/g, ' ') })} label="Untitled" focus={!title} onKey={(e) => {
              if (e.key !== 'Enter' && e.key !== 'ArrowDown') return
              e.preventDefault()
              root.current!.focus({ preventScroll: true })
              put(root.current!.firstElementChild!)
            }} />
          ) : <h1 className="bb-doctitle" dir="auto">{title || 'Untitled'}</h1>}
          <div ref={root} className="bb-text" contentEditable={canEdit} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Text" spellCheck
            onInput={onInput} onKeyDown={onKeyDown} onPaste={onPaste}
            onClick={(e) => {
              const t = e.target as HTMLElement
              const a = t.closest('a')
              if (a && (!canEdit || e.ctrlKey || e.metaKey)) return void window.open(a.href, '_blank', 'noopener')
              // The box is drawn before the text, in the space it leaves
              const b = t.closest<HTMLElement>('[data-k="box"], [data-k="done"]')
              if (!b || !canEdit) return
              const r = b.getBoundingClientRect()
              const rtl = getComputedStyle(b).direction === 'rtl'
              if (rtl ? e.clientX < r.right - 30 : e.clientX > r.left + 30) return
              b.dataset.k = b.dataset.k === 'done' ? 'box' : 'done'
              read()
            }} />
        </div>
      </article>
      {slash && hits.length > 0 && (
        <div className="bb-slash" role="listbox" aria-label="Turn into" style={{ left: slash.x, top: slash.y }}>
          {hits.map(([k, ic, name], i) => (
            <button key={k} type="button" role="option" aria-selected={i === Math.min(slash.at, hits.length - 1)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(k)}><Ic name={ic} />{name}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** A page of HTML as a document's fields. Google says bold in a list of styles at the top. */
export function docFields(html: string, title = ''): Fields {
  const page = new DOMParser().parseFromString(html, 'text/html')
  const styles = new Map([...(page.querySelector('style')?.textContent ?? '').matchAll(/\.(c\d+)\s*\{([^}]*)\}/g)].map((m) => [m[1], m[2]]))
  page.querySelectorAll<HTMLElement>('span[class]').forEach((e) => (e.style.cssText += [...e.classList].map((c) => styles.get(c) ?? '').join(';')))
  page.querySelectorAll<HTMLAnchorElement>('a[href*="google.com/url?"]').forEach((a) => a.setAttribute('href', new URL(a.getAttribute('href')!).searchParams.get('q') ?? ''))
  page.querySelectorAll('p.title').forEach((p) => {
    const h = page.createElement('h1')
    h.append(...p.childNodes)
    p.replaceWith(h)
  })
  return Object.assign({}, ...fromHtml(page.body.innerHTML).filter((b, i) => i || plain(b.html).trim() !== title.trim()).slice(0, 2000).map((b, i) => {
    const id = newId().slice(0, 8)
    return { [`b:${id}`]: b.html, [`bk:${id}`]: b.kind, [`bo:${id}`]: i + 1 }
  }))
}
/** A document as a page of HTML, for Google Docs. */
export function docHtml(f: Fields): string {
  const tag: Partial<Record<Kind, string>> = { h1: 'h1', h2: 'h2', quote: 'blockquote', code: 'pre' }
  let list = ''
  let out = ''
  for (const b of blocksOf(f)) {
    const need = b.kind === 'bullet' ? 'ul' : b.kind === 'number' ? 'ol' : ''
    if (need !== list) out += `${list && `</${list}>`}${need && `<${need}>`}`
    list = need
    const t = need ? 'li' : (tag[b.kind] ?? 'p')
    out += b.kind === 'rule' ? '<hr>' : `<${t}>${b.kind === 'box' ? '\u2610 ' : b.kind === 'done' ? '\u2611 ' : ''}${clean(b.html)}</${t}>`
  }
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>${out}${list && `</${list}>`}</body></html>`
}

/** Paragraphs from another program: Google Docs, Word, a web page. */
function fromHtml(html: string): { kind: Kind; html: string }[] {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  // Google Docs says bold with a style, and wraps everything in a <b> that isn't
  body.querySelectorAll('b[style*="font-weight:normal"], b[style*="font-weight: normal"]').forEach((b) => b.replaceWith(...b.childNodes))
  body.querySelectorAll<HTMLElement>('span[style]').forEach((s) => {
    const names = [/^(bold|[6-9]00)$/.test(s.style.fontWeight) && 'b', s.style.fontStyle === 'italic' && 'i', s.style.textDecoration.includes('line-through') && 's'].filter(Boolean) as string[]
    for (const n of names) {
      const w = document.createElement(n)
      w.append(...s.childNodes)
      s.append(w)
    }
  })
  const out: { kind: Kind; html: string }[] = []
  let run = ''
  const end = () => {
    if (plain(run).trim()) out.push({ kind: 'p', html: clean(run) })
    run = ''
  }
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      if (n.textContent?.trim() || run) run += clean(`<i></i>${(n.textContent ?? '').replace(/\s+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;')}`)
      return
    }
    if (n.nodeType !== 1) return
    const el = n as HTMLElement
    const t = el.tagName
    const kind: Kind | null = t === 'H1' ? 'h1' : /^H[2-6]$/.test(t) ? 'h2' : t === 'LI' ? (el.parentElement?.tagName === 'OL' ? 'number' : 'bullet') : t === 'BLOCKQUOTE' ? 'quote' : t === 'PRE' ? 'code' : t === 'P' ? 'p' : null
    if (t === 'HR') {
      end()
      out.push({ kind: 'rule', html: '' })
    } else if (kind && !(kind === 'p' && el.querySelector('p, li'))) {
      end()
      const nested = t === 'LI' ? [...el.querySelectorAll(':scope > ul, :scope > ol')] : []
      nested.forEach((x) => x.remove())
      const inner = clean(el.innerHTML.replace(/\n/g, kind === 'code' ? '<br>' : ' ')).trim()
      if (inner) out.push({ kind, html: inner })
      nested.forEach(walk)
    } else if (/^(UL|OL|DIV|SECTION|ARTICLE|MAIN|TABLE|TBODY|TR|HEADER|FOOTER|BODY)$/.test(t)) {
      end()
      el.childNodes.forEach(walk)
      end()
    } else if (t === 'BR') end()
    else if (!/^(SCRIPT|STYLE|META|TITLE)$/.test(t)) run += clean(el.outerHTML)
  }
  body.childNodes.forEach(walk)
  end()
  return out
}
