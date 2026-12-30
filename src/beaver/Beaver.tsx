import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Board } from './Board'
import { useAuth } from '../lib/auth'
import { Sheet, useBusy, useToast } from '../components/ui'
import { deleteBoard, under } from './arrange'
import { NewProject } from './templates'
import { boardPath, canDelete, openShelf, ownerOf, roleOf, shelf, Tile, useShelf } from './boards'
import { Icon } from '../components/Icon'
import { Ic } from './icons'
import { Mini } from './Mini'
import { ProjectOptions } from './ProjectOptions'
import './beaver.css'

/** /beaverboard: every project. A project is a board that isn't on another one. /beaverboard/<id>: that board. */
export default function Beaver({ name }: { name: string }) {
  const { id } = useParams()
  useEffect(() => {
    shelf.name = name
  }, [name])
  const { userId } = useAuth()
  const toast = useToast()
  useEffect(() => (userId ? openShelf(userId) : undefined), [userId])
  useEffect(() => {
    shelf.onRefused = (why) => toast(why)
  }, [toast])
  const ready = useSyncExternalStore((fn) => shelf.on('board', fn), () => shelf.ready)
  useShelf()
  if (!ready) return <div className={id ? 'bb' : 'bb bb-home'} />
  if (!id) return <Home />
  if (!shelf.things.has(id) && !shelf.read) return <div className="bb" />
  if (!shelf.things.has(id))
    return (
      <div className="bb bb-home" dir="ltr">
        <h1 className="page__title">You can’t open this board</h1>
        <p>It’s in a private project, or it was removed. Ask whoever sent you the link to add you.</p>
        <Link to="/beaverboard" className="q-btn q-btn--main">See your projects</Link>
      </div>
    )
  return <Board key={id} id={id} name={name} />
}

function Home() {
  const [options, setOptions] = useState<string | null>(null)
  const [making, setMaking] = useState(false)
  const [going, setGoing] = useState<string | null>(null)
  const all = [...shelf.things.values()].filter((t) => t.f.gone !== true).sort((a, b) => Number(a.f.made ?? 0) - Number(b.f.made ?? 0))
  const top = all.filter((t) => t.f.parent === null && t.f.out !== true && t.f.tpl !== true)
  const mine = (id: string) => (shelf.things.get(id)?.f.parent === null ? roleOf(id) === 'owner' : ['owner', 'editor'].includes(roleOf(id)))
  const out = all.filter((t) => t.f.out === true && mine(t.id))
  const inside = (id: string) => all.filter((t) => t.f.parent === id && t.f.out !== true).length
  const line = (id: string, n: number) => {
    const b = inside(id)
    return [n === 1 ? '1 card' : `${n} cards`, b && (b === 1 ? '1 board inside' : `${b} boards inside`)].filter(Boolean).join(', ')
  }
  return (
    <div className="bb bb-home" dir="ltr">
      <header>
        <h1 className="page__title">BeaverBoard</h1>
        <div className="bb-homebar">
          <button type="button" className="q-btn q-btn--main" onClick={() => setMaking(true)}>
            <Icon name="plus" size={18} />
            New project
          </button>
        </div>
      </header>
      {top.length ? (
        <ul className="bb-projects">
          {top.map((t) => (
            <li key={t.id}>
              <Link to={boardPath(t.id)} style={{ '--c': `var(--bt-${t.f.color ?? 'steel'})` } as CSSProperties}>
                <Mini key={ownerOf(t.id)} id={t.id} />
                <Tile info={t.f} />
                <span>
                  <b dir="auto">{String(t.f.title || 'New board')}</b>
                  <small>{t.f.open === false && 'Private, '}{line(t.id, Number(t.f.n ?? 0))}</small>
                </span>
              </Link>
              <button type="button" className="bb-dots" aria-label={`Options for ${t.f.title || 'New project'}`} title="Options" onClick={() => setOptions(t.id)}>
                <Ic name="dots" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No projects yet. Make one, then put notes, to-dos and more boards on it.</p>
      )}
      {out.length > 0 && (
        <section>
          <h2>Removed</h2>
          <p>Everything on these boards is kept. Put one back on this page, or delete it for good.</p>
          <ul className="bb-grid">
            {out.map((t) => (
              <li key={t.id} className="bb-out">
                <Tile info={t.f} />
                <span>
                  <b dir="auto">{String(t.f.title || 'New board')}</b>
                  <small>{line(t.id, Number(t.f.n ?? 0))}</small>
                </span>
                <button type="button" className="q-btn q-btn--small" onClick={() => shelf.change([{ id: t.id, kind: 'board', f: { out: false, parent: null } }], true)}>Put back</button>
                {canDelete(t.id) && <button type="button" className="icon-btn bb-forget" aria-label={`Delete ${t.f.title || 'New board'} for good`} title="Delete for good" onClick={() => setGoing(t.id)}><Icon name="trash" size={18} /></button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {making && <NewProject onClose={() => setMaking(false)} />}
      {going && <DeleteSheet id={going} onClose={() => setGoing(null)} />}
      {options && <ProjectOptions id={options} onClose={() => setOptions(null)} />}
    </div>
  )
}

function DeleteSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const toast = useToast()
  const [busy, run] = useBusy()
  // What it says stays put while the board goes
  const [{ name, boards, cards }] = useState(() => {
    const all = under(id).filter((b) => shelf.things.get(b)?.f.gone !== true)
    return { name: String(shelf.things.get(id)?.f.title || 'New board'), boards: all.length - 1, cards: all.reduce((n, b) => n + Number(shelf.things.get(b)?.f.n ?? 0), 0) }
  })
  const things = [cards && (cards === 1 ? 'its card' : `its ${cards} cards`), boards && (boards === 1 ? 'the board inside it' : `the ${boards} boards inside it`), 'its files and history'].filter(Boolean) as string[]
  const what = things.length > 1 ? `${things.slice(0, -1).join(', ')} and ${things[things.length - 1]}` : things[0]
  return (
    <Sheet open onClose={onClose} title={`Delete ${name} for good?`}>
      <div className="form">
        <p>This deletes the board with {what}, for everyone. It can’t be undone.</p>
        <button type="button" className="q-btn q-btn--main q-btn--wide" aria-busy={busy} onClick={() => run(async () => {
          try {
            await deleteBoard(id)
            toast(`${name} deleted`)
            onClose()
          } catch (e) {
            toast((e as Error).message)
          }
        })}>Delete for good</button>
        <button type="button" className="q-btn q-btn--wide" onClick={onClose}>Keep it</button>
      </div>
    </Sheet>
  )
}
