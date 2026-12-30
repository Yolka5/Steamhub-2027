import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { Ic, type BbIcon } from './icons'
import { Liquid } from './liquid'
import type { Shape } from './view'

export type Tool = 'select' | 'board' | 'note' | 'todo' | 'column' | 'heading' | 'arrow' | 'draw' | 'comment'
export type Addable = Exclude<Tool, 'select' | 'arrow' | 'draw' | 'comment'> | 'doc' | 'table' | 'sketch' | 'color' | 'image' | 'file' | 'video' | 'audio' | 'link' | 'map' | 'google' | 'part' | 'subsystem' | 'proto' | 'task' | 'changes'
export type Pen = 'pen' | 'marker' | 'eraser'
export type Ink = 'ink' | 'orange' | 'blue' | 'green' | 'red'
export interface Picks {
  arrow: Shape
  pen: Pen
  color: Ink
}
type Menu = 'arrow' | 'draw' | 'add'

const TOOLS: ([Tool, string, string, string] | 0)[] = [
  ['select', 'Select', 'V', 'poke'], 0,
  ['board', 'Board', 'B', 'poke'],
  ['note', 'Note', 'N', 'flip'],
  ['todo', 'To-do', 'T', 'tick'],
  ['column', 'Column', 'K', 'poke'],
  ['heading', 'Heading', 'H', 'flip'], 0,
  ['arrow', 'Arrow', 'A', 'fly'],
  ['draw', 'Draw', 'D', 'write'],
  ['comment', 'Comment', 'C', 'poke'], 0,
]
export const KEYS = Object.fromEntries(TOOLS.flatMap((t) => (t ? [[`Key${t[2]}`, t[0]]] : []))) as Record<string, Tool>
const ARROWS: [Shape, string][] = [['curve', 'Curved'], ['line', 'Straight'], ['elbow', 'Elbow']]
const PENS: [Pen, string][] = [['pen', 'Pen'], ['marker', 'Highlighter'], ['eraser', 'Eraser']]
const INKS: [Ink, string][] = [['ink', 'Ink'], ['orange', 'Orange'], ['blue', 'Steel blue'], ['green', 'Green'], ['red', 'Red']]
const ADD: ([Addable, string] | string)[] = [
  ['note', 'Note'], ['todo', 'To-do list'], ['doc', 'Document'], ['table', 'Table'], ['heading', 'Heading'], ['column', 'Column'], ['board', 'Board'], ['sketch', 'Sketch'], ['color', 'Color'], ['link', 'Link'],
  ['image', 'Picture'], ['file', 'File'], ['video', 'Video'], ['audio', 'Audio'], ['map', 'Map'], ['google', 'Google file'],
  'From Steamhub', ['part', 'Part'], ['subsystem', 'Subsystem'], ['proto', 'Prototype'], ['changes', 'Changes'], ['task', 'Task'],
]

export interface DockHandle {
  close(): boolean
}

export function Dock({ tool, canEdit, onTool, picks, onPick, onAdd, ref }: {
  tool: Tool
  /** Without it only choosing and commenting are here. */
  canEdit: boolean
  onTool: (t: Tool) => void
  picks: Picks
  onPick: (p: Partial<Picks>) => void
  onAdd: (kind: Addable) => void
  ref: Ref<DockHandle>
}) {
  const bar = useRef<HTMLElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const liquid = useRef<Liquid | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  // The board's element. Its own ref isn't set yet when the dock first measures.
  const home = () => bar.current!.parentElement!
  const byKey = useRef(false)
  const first = useRef(true)

  const button = (m: string) => bar.current!.querySelector<HTMLElement>(`[data-menu="${m}"], [data-tool="${m}"]`)!

  useLayoutEffect(() => {
    const L = (liquid.current = new Liquid(home(), bar.current!, svg.current!))
    const lay = () => L.layout(bar.current!.querySelector('[aria-pressed="true"]'))
    L.paintTheme()
    lay()
    const size = new ResizeObserver(lay)
    size.observe(home())
    size.observe(bar.current!)
    const theme = new MutationObserver(() => L.paintTheme())
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => {
      size.disconnect()
      theme.disconnect()
      L.stop()
    }
  }, [])

  useEffect(() => {
    const b = button(tool)
    liquid.current!.select(b)
    if (first.current) return void (first.current = false)
    const duo = b.querySelector('.bb-duo')!
    duo.classList.remove('go')
    void (duo as HTMLElement).offsetWidth
    duo.classList.add('go')
  }, [tool])

  useEffect(() => {
    if (!menu) return liquid.current!.hide()
    const el = home().querySelector<HTMLElement>(`#bb-menu-${menu}`)!
    liquid.current!.show(button(menu), el, () => byKey.current && el.querySelector('button')!.focus())
  }, [menu])

  const close = (focus = false) => {
    if (!menu) return false
    if (focus) button(menu).focus()
    setMenu(null)
    return true
  }
  useImperativeHandle(ref, () => ({ close: () => close() }))

  const press = (t: Tool, key: boolean) => {
    byKey.current = key
    onTool(t)
    setMenu((m) => ((t === 'arrow' || t === 'draw') && m !== t ? t : null))
  }
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      byKey.current = true
      return close(true)
    }
    const all = [...e.currentTarget.querySelectorAll('button')]
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    const n = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key]
    if (n === undefined) return
    e.preventDefault()
    e.stopPropagation()
    all[(n + all.length) % all.length].focus()
  }

  return (
    <>
      <svg className="bb-liquid" aria-hidden="true" ref={svg}>
        <defs>
          <filter id="bb-goo" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="7" result="b" />
            <feColorMatrix in="b" result="body" />
            <feColorMatrix in="b" result="edge" />
            <feGaussianBlur in="edge" stdDeviation="13" result="s" />
            <feOffset in="s" dy="10" result="s2" />
            <feColorMatrix in="s2" result="shadow" />
            <feMerge>
              <feMergeNode in="shadow" />
              <feMergeNode in="edge" />
              <feMergeNode in="body" />
            </feMerge>
          </filter>
          <filter id="bb-goo2" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="4" />
            <feColorMatrix />
          </filter>
        </defs>
        <g filter="url(#bb-goo)">
          <rect data-g="dock" />
          <rect data-g="neck" />
          <rect data-g="panel" />
        </g>
        <g filter="url(#bb-goo2)">
          <rect data-g="lead" />
          <rect data-g="tail" />
          <rect data-g="link" />
        </g>
      </svg>

      <nav className="bb-dock" ref={bar} aria-label="Tools">
        {(canEdit ? TOOLS : TOOLS.filter((t) => t && (t[0] === 'select' || t[0] === 'comment'))).map((t, i) => {
          if (!t) return <hr key={i} />
          const [id, name, key, act] = t
          const has = id === 'arrow' || id === 'draw'
          return (
            <button key={id} type="button" data-tool={id} aria-label={name} title={`${name}  ${key}`} aria-pressed={tool === id} className={has ? 'has-menu' : undefined}
              {...(has ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': menu === id } : {})} onClick={(e) => press(id, e.detail === 0)}>
              <span className="bb-duo" style={{ '--act': `bb-${act}` } as React.CSSProperties}>
                <Ic name={id as BbIcon} className="thin" />
                <Ic name={id as BbIcon} full className="full" />
              </span>
              {has && <Ic name="caret" className="bb-caret" />}
            </button>
          )
        })}
        {canEdit && <button type="button" className="bb-add" data-menu="add" aria-label="Add" aria-haspopup="menu" aria-expanded={menu === 'add'}
          onClick={(e) => {
            byKey.current = e.detail === 0
            setMenu((m) => (m === 'add' ? null : 'add'))
          }}>
          <Ic name="plus" />
          <b>Add</b>
        </button>}
      </nav>

      <div className="bb-panel bb-panel--row" id="bb-menu-arrow" role="menu" aria-label="Arrow style" onKeyDown={walk}>
        {ARROWS.map(([v, name], n) => (
          <button key={v} type="button" className="bb-opt" role="menuitemradio" aria-checked={picks.arrow === v} aria-label={name} title={name} style={{ '--n': n } as React.CSSProperties} onClick={() => onPick({ arrow: v })}>
            <Ic name={v} />
          </button>
        ))}
      </div>
      <div className="bb-panel bb-panel--row" id="bb-menu-draw" role="menu" aria-label="Pen" onKeyDown={walk}>
        {PENS.map(([v, name], n) => (
          <button key={v} type="button" className="bb-opt" role="menuitemradio" aria-checked={picks.pen === v} aria-label={name} title={name} style={{ '--n': n } as React.CSSProperties} onClick={() => onPick({ pen: v })}>
            <Ic name={v} />
          </button>
        ))}
        <span className="bb-sep" />
        {INKS.map(([v, name], n) => (
          <button key={v} type="button" className="bb-inkpick" role="menuitemradio" aria-checked={picks.color === v} aria-label={name} title={name} style={{ '--n': n + 4, '--v': `var(--bb-${v})` } as React.CSSProperties} onClick={() => onPick({ color: v, ...(picks.pen === 'eraser' ? { pen: 'pen' as const } : {}) })} />
        ))}
      </div>
      <div className="bb-panel bb-panel--add" id="bb-menu-add" role="menu" aria-label="Add to the board" onKeyDown={walk}>
        {ADD.map((a, n) => typeof a === 'string' ? <p key={a} style={{ '--n': n } as React.CSSProperties}>{a}</p> : [a].map(([v, name]) => (
          <button key={v} type="button" role="menuitem" style={{ '--n': n } as React.CSSProperties}
            onClick={() => {
              setMenu(null)
              onAdd(v)
            }}>
            <Ic name={v as BbIcon} />
            {name}
          </button>
        )))}
      </div>
    </>
  )
}
