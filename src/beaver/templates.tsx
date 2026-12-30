import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sheet, useBusy, useToast } from '../components/ui'
import { copyBoard } from './arrange'
import { boardPath, newBoard, roleOf, shelf, Tile, useShelf } from './boards'
import { choose } from './files'
import { Ic } from './icons'
import { runImport } from './importing'
import { Mini, MiniView } from './Mini'
import { newId, type Fields, type Kind, type Thing } from './model'
import type { Store } from './store'

// Starting a project: empty, from one of these, from a board someone saved as a template, or from files.

type Made = { id: string; kind: Kind; f: Fields }
interface Template {
  name: string
  line: string
  icon: string
  color: string
  things: Made[]
}
const col = (id: string, x: number, title: string, y = 90): Made => ({ id, kind: 'column', f: { x, y, title } })
const inCol = (at: string, o: number, kind: Kind, f: Fields): Made => ({ id: `${at}${o}`, kind, f: { in: at, o, ...f } })
const todo = (title: string, ...l: string[]): Fields => Object.assign({ title }, ...l.map((t, i) => ({ [`t:l${i}`]: t, [`d:l${i}`]: false, [`o:l${i}`]: i + 1 })))
const table = (title: string, rows: string[][]): Fields => Object.assign({ title }, ...rows[0].map((_, i) => ({ [`k:c${i}`]: i + 1 })), ...rows.flatMap((r, i) => [{ [`r:r${i}`]: i + 1 }, ...r.map((v, j) => ({ [`c:r${i}:c${j}`]: v }))]))
const head = (text: string): Made => ({ id: 'head', kind: 'heading', f: { x: 0, y: 0, text } })

const TEMPLATES: Template[] = [
  { name: 'Brainstorm', line: 'Throw in ideas, then sort them', icon: 'lightbulb', color: 'yellow', things: [
    head('What are we trying to solve?'), col('a', 0, 'Ideas'), col('b', 310, 'Worth trying'), col('c', 620, 'Not now'),
    inCol('a', 1, 'note', { text: 'Anything goes here. One idea per note.', color: 'yellow' }), inCol('a', 2, 'note', { text: '' }),
    inCol('b', 1, 'note', { text: 'Drag the good ones here, and say what to test first.', color: 'green' }), inCol('c', 1, 'note', { text: 'Kept, with the reason it waits.', color: 'steel' }),
  ] },
  { name: 'Subsystem', line: 'Requirements, concepts, decisions', icon: 'gear-six', color: 'steel', things: [
    head('Subsystem'), col('a', 0, 'What it has to do'), col('b', 310, 'Concepts'), col('c', 620, 'Decided'),
    inCol('a', 1, 'note', { text: 'Must: ' }), inCol('a', 2, 'note', { text: 'Nice to have: ' }), inCol('b', 1, 'note', { text: 'Concept 1' }), inCol('b', 2, 'note', { text: 'Concept 2' }), inCol('c', 1, 'note', { text: 'What we chose, and why', color: 'green' }),
    { id: 't', kind: 'table', f: { x: 0, y: 330, ...table('Numbers', [['', 'Goal', 'Now'], ['Weight, kg', '', ''], ['Speed', '', ''], ['Motors', '', '']]) } },
    { id: 'n', kind: 'todo', f: { x: 620, y: 330, ...todo('Next', 'Sketch both concepts', 'Prototype the risky part', 'Review with a mentor') } },
  ] },
  { name: 'Prototype test', line: 'The question, the tries, the answer', icon: 'flask', color: 'teal', things: [
    head('What do we want to find out?'),
    { id: 'q', kind: 'note', f: { x: 0, y: 90, text: 'The question:\n\nIt works if: ', color: 'teal' } }, { id: 's', kind: 'todo', f: { x: 290, y: 90, ...todo('Before testing', 'Build it', 'Decide what to measure', 'Set up the camera') } },
    { id: 't', kind: 'table', f: { x: 0, y: 330, ...table('Tries', [['Try', 'What changed', 'Result'], ['1', '', ''], ['2', '', ''], ['3', '', '']]) } },
    { id: 'c', kind: 'note', f: { x: 580, y: 90, text: 'What we learned:\n\nWhat we do next: ', color: 'green' } },
  ] },
  { name: 'This week', line: 'To do, doing, done', icon: 'calendar-check', color: 'orange', things: [
    head('This week'), col('a', 0, 'To do'), col('b', 310, 'Doing'), col('c', 620, 'Done'),
    inCol('a', 1, 'todo', todo('', 'First thing', 'Second thing')), inCol('b', 1, 'note', { text: 'What’s being worked on, and by whom' }), inCol('c', 1, 'note', { text: 'Drag it here when it’s finished', color: 'green' }),
  ] },
  { name: 'Meeting', line: 'Notes, decisions, who does what', icon: 'chats-circle', color: 'blue', things: [
    head('Meeting'), { id: 'd', kind: 'doc', f: { x: 0, y: 90, title: 'Notes', 'b:a': 'What we talked about', 'bk:a': 'h2', 'bo:a': 1, 'b:b': '', 'bk:b': 'bullet', 'bo:b': 2 } },
    { id: 'e', kind: 'note', f: { x: 290, y: 90, text: 'Decided:', color: 'blue' } }, { id: 't', kind: 'todo', f: { x: 580, y: 90, ...todo('Who does what', 'Someone: something') } },
  ] },
  { name: 'Compare options', line: 'Score them side by side', icon: 'scales', color: 'purple', things: [
    head('Which one do we choose?'),
    { id: 't', kind: 'table', f: { x: 0, y: 90, ...table('Scores, 1 to 5', [['', 'Option A', 'Option B', 'Option C'], ['Simple to build', '', '', ''], ['Weight', '', '', ''], ['Speed', '', '', ''], ['Total', '=SUM(B2:B4)', '=SUM(C2:C4)', '=SUM(D2:D4)']]) } },
    { id: 'n', kind: 'note', f: { x: 480, y: 90, text: 'We chose:\n\nBecause: ', color: 'purple' } },
  ] },
]
const asThings = (t: Made[]): Thing[] => t.map((x) => ({ ...x, s: {} }))

/** Put on a new board as soon as it's open. */
const waiting = new Map<string, (store: Store) => void>()
export const whenOpen = (board: string, fn: (store: Store) => void) => waiting.set(board, fn)
export function begin(store: Store) {
  const fn = waiting.get(store.board)
  waiting.delete(store.board)
  fn?.(store)
}
function lay(store: Store, things: Made[]) {
  const names = new Map(things.map((t) => [t.id, newId()]))
  store.addAll(things.map(({ id, kind, f }) => ({ id: names.get(id), kind, f: { ...f, ...(f.in ? { in: names.get(String(f.in))! } : {}) } })))
}

export function NewProject({ onClose }: { onClose: () => void }) {
  useShelf()
  const nav = useNavigate()
  const toast = useToast()
  const [name, setName] = useState('')
  const [busy, run] = useBusy()
  const saved = [...shelf.things.values()].filter((t) => t.f.tpl === true && t.f.gone !== true && t.f.out !== true && t.f.parent === null)
  const go = (look: Fields, fill?: (store: Store) => void) => {
    const id = newBoard(null)
    shelf.change([{ id, kind: 'board', f: { ...look, title: name.trim() || String(look.title ?? '') } }], true)
    if (fill) whenOpen(id, fill)
    nav(boardPath(id))
  }
  return (
    <Sheet open onClose={onClose} title="New project" wide>
      <div className="form">
        <label className="ctl">
          <span className="ctl__name">Name</span>
          <input className="field" dir="auto" data-autofocus data-saves value={name} maxLength={200} placeholder="You can name it later" autoComplete="off" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go({})} />
        </label>
        <ul className="bb-starts">
          <li><button type="button" onClick={() => go({})}><span className="bb-mini"><Ic name="plus" /></span><b>Empty</b><small className="soft">Start from nothing</small></button></li>
          {TEMPLATES.map((t) => (
            <li key={t.name}><button type="button" style={{ '--c': `var(--bt-${t.color})` } as React.CSSProperties} onClick={() => go({ title: t.name, icon: t.icon, color: t.color }, (s) => lay(s, t.things))}><MiniView things={asThings(t.things)} /><b>{t.name}</b><small className="soft">{t.line}</small></button></li>
          ))}
        </ul>
        {saved.length > 0 && (
          <>
            <h3 className="ctl__name">Your team’s templates</h3>
            <ul className="bb-starts" aria-busy={busy}>
              {saved.map((t) => (
                <li key={t.id}>
                  <button type="button" style={{ '--c': `var(--bt-${t.f.color ?? 'steel'})` } as React.CSSProperties} onClick={() => run(async () => {
                    try {
                      nav(boardPath(await copyBoard(t.id, { title: name.trim() || String(t.f.title ?? ''), open: t.f.open ?? true }, true)))
                    } catch (e) {
                      toast((e as Error).message)
                    }
                  })}><Mini id={t.id} /><b dir="auto">{String(t.f.title || 'New board')}</b></button>
                  {roleOf(t.id) === 'owner' && <button type="button" className="icon-btn bb-forget" aria-label={`Remove the template ${t.f.title}`} title="Remove" onClick={() => {
                    const put = (out: boolean) => shelf.change([{ id: t.id, kind: 'board', f: { out } }], true)
                    put(true)
                    toast('Template removed', { undo: () => put(false) })
                  }}><Ic name="trash" /></button>}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="bb-importline">
          <Tile info={{ icon: 'download-simple', color: 'lime' }} />
          <span><b>Import</b><small className="soft">A board exported from Milanote, or any Markdown, Word, text, picture or zip files</small></span>
          <button type="button" className="q-btn" onClick={() => choose('', true, (files) => go({}, (s) => runImport(s, files, toast)))}>Choose files</button>
        </div>
      </div>
    </Sheet>
  )
}

/** Makes a copy of a board that new projects can start from. */
export function SaveTemplate({ id, onClose }: { id: string; onClose: () => void }) {
  const f = shelf.things.get(id)?.f ?? {}
  const toast = useToast()
  const [name, setName] = useState(String(f.title ?? ''))
  const [busy, run] = useBusy()
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.select(), [])
  const closed = shelf.things.get(id)?.f.open === false
  return (
    <Sheet open onClose={onClose} title="Save as a template">
      <form className="form" onSubmit={(e) => {
        e.preventDefault()
        run(async () => {
          try {
            await copyBoard(id, { title: name.trim() || 'Template', tpl: true, ...(closed && { open: false }) }, true)
            toast('Saved. It’s under New project')
            onClose()
          } catch (err) {
            toast((err as Error).message)
          }
        })
      }}>
        <label className="ctl">
          <span className="ctl__name">Name</span>
          <input ref={field} className="field" dir="auto" data-autofocus data-saves value={name} maxLength={200} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="soft small">A copy of this board as it is now, with every to-do open again and no comments. {closed ? 'Only you see it, like this project.' : 'The whole team can start projects from it.'}</p>
        <button type="submit" className="q-btn q-btn--main q-btn--wide" aria-busy={busy}>Save the template</button>
      </form>
    </Sheet>
  )
}
