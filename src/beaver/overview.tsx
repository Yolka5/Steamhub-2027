import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadError, Sheet } from '../components/ui'
import { dayLabel, firstName, isClosed, isoDay, type CalGroup, type Task } from '../lib/cal'
import { changesPath } from '../lib/changes'
import { PartStatusTag } from '../components/mfg'
import { partName } from '../lib/mfg'
import type { Part, Subsystem } from '../lib/mfg'
import type { Prototype } from '../lib/proto'
import { selectAll, supabase } from '../lib/supabase'
import { usePeople } from '../lib/useMfg'
import { boardPath, projectOf, shelf, Tile, trail, useShelf } from './boards'
import { nameOfCard, timeOf } from './history'
import { useRow, type What } from './hub'
import { Ic, type BbIcon } from './icons'
import { lines, type Fields, type Kind } from './model'
import { Avatar } from './who'

interface Card {
  board: string
  id: string
  kind: Kind
  f: Fields
}
const shown = (id: string) => {
  const t = shelf.things.get(id)
  return !!t && t.f.gone !== true && t.f.tpl !== true && [id, ...trail(id).map((b) => b.id)].every((b) => shelf.things.get(b)?.f.out !== true)
}

/** Cards of some kinds, from every board I can open. Read when it's opened and when the window is looked at again. */
function useCards(kinds: Kind[]) {
  const [cards, setCards] = useState<Card[] | null>(null)
  const [failed, setFailed] = useState(false)
  const what = kinds.join()
  const read = useCallback(async () => {
    // What this device still has to send goes first
    await shelf.cloud?.flush()
    const { data } = await selectAll<Card>(() => supabase.from('bb_things').select('board, id, kind, f').in('kind', what.split(',')).order('board').order('id'))
    setFailed(!data)
    if (data) setCards(data.filter((c) => c.f.gone !== true))
  }, [what])
  useEffect(() => {
    read()
    const seen = () => !document.hidden && read()
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [read])
  return { cards, failed, read }
}

// ---------- a project at a glance ----------

interface Change {
  n: number
  board: string
  thing: string
  who: string
  at: string
}

export function Overview({ id, onClose }: { id: string; onClose: () => void }) {
  useShelf()
  const project = projectOf(id)
  const { nameOf } = usePeople()
  const { cards, failed, read } = useCards(['todo', 'hub'])
  const [last, setLast] = useState<Change[] | null>(null)
  const boards = [...shelf.things.values()].filter((t) => projectOf(t.id) === project && shown(t.id))
  const ids = boards.map((b) => b.id).join()
  useEffect(() => {
    let off = false
    supabase.from('bb_log').select('n, board, thing, who, at').in('board', ids.split(',')).order('n', { ascending: false }).limit(300).then(({ data }) => !off && setLast((data ?? []) as Change[]))
    return () => {
      off = true
    }
  }, [ids])
  const mine = (cards ?? []).filter((c) => ids.split(',').includes(c.board))
  const todos = (b?: string) => {
    const l = mine.filter((c) => c.kind === 'todo' && (!b || c.board === b)).flatMap((c) => lines(c.f).filter((x) => x.text))
    return { all: l.length, done: l.filter((x) => x.done).length }
  }
  const hubs = [...new Map(mine.filter((c) => c.kind === 'hub').map((c) => [`${c.f.what}:${c.f.ref}`, c])).values()]
  const n = boards.reduce((a, b) => a + Number(b.f.n ?? 0), 0)
  const t = todos()
  // One line per person, board and day
  const seen = new Map<string, Change & { things: Set<string> }>()
  for (const c of last ?? []) {
    const k = `${c.who}${c.board}${isoDay(new Date(c.at))}`
    if (!seen.has(k)) seen.set(k, { ...c, things: new Set() })
    seen.get(k)!.things.add(c.thing)
  }
  const order = [...boards].sort((a, b) => [...trail(a.id).map((x) => x.title), a.f.title].join('/').localeCompare([...trail(b.id).map((x) => x.title), b.f.title].join('/')))
  return (
    <Sheet open onClose={onClose} title={String(shelf.things.get(project)?.f.title || 'New board')} wide>
      {failed && !cards ? <LoadError onRetry={read} /> : (
        <div className="bb-over">
          <p className="bb-over__sum"><b>{boards.length}</b> {boards.length === 1 ? 'board' : 'boards'}, <b>{n}</b> {n === 1 ? 'card' : 'cards'}{t.all > 0 && <>, <b>{t.done} of {t.all}</b> to-dos done</>}</p>
          {t.all > 0 && <span className="bb-bar" role="img" aria-label={`${Math.round((t.done / t.all) * 100)}% of the to-dos are done`}><i style={{ width: `${(t.done / t.all) * 100}%` }} /></span>}
          <h3>Boards</h3>
          <ul className="bb-over__boards">
            {order.map((b) => {
              const d = todos(b.id)
              return (
                <li key={b.id} style={{ paddingInlineStart: `${trail(b.id).length * 1.25}rem` }}>
                  <Link to={boardPath(b.id)} onClick={onClose}><Tile info={b.f} /><b dir="auto">{String(b.f.title || 'New board')}</b><small className="soft">{Number(b.f.n ?? 0) === 1 ? '1 card' : `${b.f.n ?? 0} cards`}{d.all > 0 && `, ${d.done} of ${d.all} to-dos`}</small></Link>
                </li>
              )
            })}
          </ul>
          {hubs.length > 0 && <><h3>From Steamhub</h3><ul className="bb-over__hubs">{hubs.map((c) => <HubRow key={c.id + c.board} f={c.f} />)}</ul></>}
          <h3>Latest changes</h3>
          {!last ? <p className="soft" role="status">Loading</p> : !seen.size ? <p className="soft">Nothing yet.</p> : (
            <ul className="bb-over__last">
              {[...seen.values()].slice(0, 12).map((c) => (
                <li key={c.n}><Avatar id={c.who} name={nameOf(c.who) ?? ''} /><span><b>{firstName(nameOf(c.who)) || 'Someone'}</b> changed {c.things.size === 1 ? '1 card' : `${c.things.size} cards`} on <Link to={boardPath(c.board)} onClick={onClose} dir="auto">{String(shelf.things.get(c.board)?.f.title || 'New board')}</Link></span><small className="soft">{dayLabel(isoDay(new Date(c.at)))}, {timeOf(c.at)}</small></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  )
}
function HubRow({ f }: { f: Fields }) {
  const what = f.what as What
  const got = useRow(what, String(f.ref))
  const [name, state, to] = !got || got === 'gone' ? [nameOfCard('hub', f), got ? 'Deleted' : '', null]
    : what === 'part' ? [partName(got.row as Part), <PartStatusTag key="s" part={got.row as Part} />, `/manufacturing/p/${got.row.id}`]
    : what === 'subsystem' ? [(got.row as Subsystem).name, got.counts?.made ? `${got.counts.done} of ${got.counts.made} made` : 'No parts yet', `/manufacturing/s/${got.row.id}`]
    : what === 'proto' ? [(got.row as Prototype).name, got.tests?.length === 1 ? '1 test' : `${got.tests?.length ?? 0} tests`, `/prototypes/${got.row.id}`]
    : what === 'changes' ? [`${(got.row as CalGroup).name} changes`, `${got.open?.length ?? 0} to do`, changesPath(got.row.id)]
    : [(got.row as Task).title, isClosed((got.row as Task).status) ? 'Done' : 'Open', `/calendar?task=${got.row.id}`]
  return <li><Ic name={what as BbIcon} />{to ? <Link to={to} dir="auto">{name}</Link> : <span dir="auto">{name}</span>}<small className="soft">{state}</small></li>
}
