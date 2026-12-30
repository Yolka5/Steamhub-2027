import { useEffect, useMemo, useState } from 'react'
import { Indicator } from '../components/Indicator'
import { Sheet, useToast } from '../components/ui'
import { dayLabel, firstName, isoDay } from '../lib/cal'
import { selectAll, supabase } from '../lib/supabase'
import { usePeople } from '../lib/useMfg'
import { inCloud, shelf } from './boards'
import { MiniView } from './Mini'
import { lines, type Fields, type Kind, type Thing } from './model'
import type { Store } from './store'
import { Avatar } from './who'

// Every change is kept in bb_log, so the board can be shown as it was after any of them, and put back.

export interface Row {
  n: number
  thing: string
  who: string
  f: Fields
  at: string
}
/** What one person did without a longer break. */
interface Moment {
  last: number
  who: string
  at: string
  rows: Row[]
}
const BREAK = 10 * 60_000
const WORD: Partial<Record<Kind, string>> = { note: 'Note', todo: 'To-do', heading: 'Text', link: 'Link', image: 'Picture', video: 'Video', file: 'File', audio: 'Recording', map: 'Map', table: 'Table', color: 'Color', sketch: 'Sketch', column: 'Column', doc: 'Document', board: 'Board', hub: 'From Steamhub', arrow: 'Arrow', ink: 'Drawing' }

/** What to call a card in a list. */
export function nameOfCard(kind: Kind, f: Fields): string {
  const own = kind === 'board' ? shelf.things.get(String(f.board))?.f.title : (f.title || f.text || f.name || f.note || f.label || f.url || (kind === 'todo' && lines(f)[0]?.text))
  const s = String(own || '').replace(/\s+/g, ' ').trim()
  return s ? (s.length > 60 ? `${s.slice(0, 58)}…` : s) : (WORD[kind] ?? 'Card')
}
export const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export function History({ store, onClose }: { store: Store; onClose: () => void }) {
  const { nameOf } = usePeople()
  const toast = useToast()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [why, setWhy] = useState('')
  const [tab, setTab] = useState<'then' | 'gone'>('then')
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    let off = false
    if (!inCloud(store.board)) return setWhy('History starts once the board is saved online.')
    selectAll<Row>(() => supabase.from('bb_log').select('n, thing, who, f, at').eq('board', store.board).order('n', { ascending: false })).then(({ data }) => {
      if (off) return
      if (data) setRows(data)
      else setWhy('The history didn’t load. Check the connection and try again.')
    })
    return () => {
      off = true
    }
  }, [store])
  const moments = useMemo(() => {
    const out: Moment[] = []
    for (const r of rows ?? []) {
      if (store.things.get(r.thing)?.kind === 'comment') continue
      const m = out[out.length - 1]
      if (m && m.who === r.who && Date.parse(m.rows[m.rows.length - 1].at) - Date.parse(r.at) < BREAK) m.rows.push(r)
      else out.push({ last: r.n, who: r.who, at: r.at, rows: [r] })
    }
    return out
  }, [rows, store])
  const chosen = moments.find((m) => m.last === at) ?? moments[0]
  /** The board after everything up to this change. */
  const then = useMemo(() => {
    if (!chosen || !rows) return []
    const f = new Map<string, Fields>()
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].n <= chosen.last) f.set(rows[i].thing, { ...f.get(rows[i].thing), ...rows[i].f })
    return [...f].flatMap(([id, x]): Thing[] => (store.things.has(id) && x.gone !== true ? [{ id, kind: store.things.get(id)!.kind, f: x, s: {} }] : []))
  }, [chosen, rows, store])

  const say = (m: Moment) => {
    const first = new Map<string, Fields>()
    for (const r of m.rows) first.set(r.thing, { ...r.f, ...first.get(r.thing) })
    const [made, gone, other]: string[][] = [[], [], []]
    for (const [id, f] of first) {
      const t = store.things.get(id)
      if (!t) continue
      const name = nameOfCard(t.kind, t.f)
      if (f.gone === true) gone.push(name)
      else if (f.gone === false && 'z' in f) made.push(name)
      else other.push(name)
    }
    const part = (word: string, l: string[]) => l.length ? [`${word} ${l.length === 1 ? l[0] : `${l.length} cards`}`] : []
    return [...part('Added', made), ...part('Changed', other), ...part('Deleted', gone)].map((x, i) => (i ? x.replace(/^(Added|Changed|Deleted) /, (w) => w.toLowerCase()) : x)).join(', ') || 'Small changes'
  }
  const back = () => {
    const want = new Map(then.map((t) => [t.id, t]))
    const edits = [...store.things.values()].flatMap((t) => {
      if (t.kind === 'comment') return []
      const old = want.get(t.id)
      if (!old) return t.f.gone === true ? [] : [{ id: t.id, kind: t.kind, f: { gone: true } as Fields }]
      const f: Fields = {}
      for (const k of new Set([...Object.keys(t.f), ...Object.keys(old.f)])) if (JSON.stringify(t.f[k] ?? null) !== JSON.stringify(old.f[k] ?? null)) f[k] = old.f[k] ?? null
      if (t.f.gone === true) f.gone = false
      return Object.keys(f).length ? [{ id: t.id, kind: t.kind, f }] : []
    })
    if (!edits.length) return toast('The board is already like this')
    store.change(edits)
    toast('The board is back to how it was', { undo: () => store.undo() })
    onClose()
  }
  const gone = [...store.things.values()].filter((t) => t.f.gone === true && !['comment', 'arrow', 'ink'].includes(t.kind)).map((t) => ({ t, by: rows?.find((r) => r.thing === t.id && r.f.gone === true) })).sort((a, b) => (b.by?.n ?? 0) - (a.by?.n ?? 0))
  let day = ''
  return (
    <Sheet open onClose={onClose} title="History" wide>
      <div className="form">
        <div className="picks picks--seg bb-access" role="radiogroup" aria-label="What to look at">
          <Indicator />
          <button type="button" role="radio" className="pick" aria-checked={tab === 'then'} onClick={() => setTab('then')}>Versions</button>
          <button type="button" role="radio" className="pick" aria-checked={tab === 'gone'} onClick={() => setTab('gone')}>Deleted cards</button>
        </div>
        {tab === 'then' ? (
          why || (rows && !moments.length) ? <p className="soft">{why || 'Nothing has changed yet.'}</p> : !rows ? <p className="soft" role="status">Loading</p> : (
            <div className="bb-history">
              <ol className="bb-pick" aria-label="Versions">
                {moments.map((m) => {
                  const d = dayLabel(isoDay(new Date(m.at)))
                  const head = d !== day && (day = d)
                  return (
                    <li key={m.last}>
                      {head && <h3>{head}</h3>}
                      <button type="button" aria-current={m === chosen || undefined} onClick={() => setAt(m.last)}>
                        <Avatar id={m.who} name={nameOf(m.who) ?? ''} />
                        <span><b>{firstName(nameOf(m.who)) || 'Someone'}, {timeOf(m.at)}</b><small className="soft" dir="auto">{say(m)}</small></span>
                        <span />
                      </button>
                    </li>
                  )
                })}
              </ol>
              <div className="bb-then">
                <MiniView things={then} />
                <p className="soft small">{chosen === moments[0] ? 'This is how it is now.' : `The board after ${firstName(nameOf(chosen?.who)) || 'this'}’s changes, ${dayLabel(isoDay(new Date(chosen.at)))} at ${timeOf(chosen.at)}.`}</p>
                {store.canEdit && chosen !== moments[0] && <button type="button" className="q-btn q-btn--main q-btn--wide" onClick={back}>Put the board back to this</button>}
              </div>
            </div>
          )
        ) : gone.length ? (
          <ul className="bb-pick">
            {gone.map(({ t, by }) => (
              <li key={t.id} className="bb-gonecard">
                <span><b dir="auto">{nameOfCard(t.kind, t.f)}</b><small className="soft">{WORD[t.kind]}{by && `, deleted by ${firstName(nameOf(by.who)) || 'someone'} ${dayLabel(isoDay(new Date(by.at)))}`}</small></span>
                {store.canEdit && <button type="button" className="q-btn q-btn--small" onClick={() => {
                  // Its column may be gone too: then it lies on the board by itself
                  const home = typeof t.f.in === 'string' && store.things.get(t.f.in)?.f.gone !== true
                  store.change([{ id: t.id, kind: t.kind, f: { gone: false, ...(!home && { in: null }) } }])
                  toast(`${nameOfCard(t.kind, t.f)} is back`)
                  onClose()
                }}>Put back</button>}
              </li>
            ))}
          </ul>
        ) : <p className="soft">No card was deleted here.</p>}
      </div>
    </Sheet>
  )
}
