import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Sheet, useBusy, useToast } from '../../components/ui'
import { longDay } from '../../lib/cal'
import { hm, type PMatch } from '../../lib/pit/model'
import type { LogEntry } from '../../lib/pit/types'
import { useView } from './parts'

// The fix log (PIT.md): what we did to the robot, written down on the spot. One field and Add;
// the name, the time and the match before it come by themselves.

const dayOf = (t: number) => new Date(t).toLocaleDateString('en-CA')

/** The last match we'd played that day when this was done. */
function matchBefore(ours: PMatch[], t: number) {
  const at = (m: PMatch) => m.actual ?? m.start ?? 0
  return ours.filter((m) => m.played && at(m) <= t && dayOf(at(m)) === dayOf(t)).sort((a, b) => at(b) - at(a))[0]
}

// Kept while the page is open: looking at another tab halfway through a line doesn't lose it.
let draft = ''

function AddFix() {
  const { store, me } = useView()
  const toast = useToast()
  const [busy, run] = useBusy()
  const [text, setText] = useState(draft)
  const [err, setErr] = useState<string | null>(null)
  const type = (t: string) => {
    draft = t
    setText(t)
    setErr(null)
  }
  const add = () =>
    run(async () => {
      const line = text.trim()
      if (!line) return setErr('Write what you did first.')
      type('')
      const e = await store.addLog({ id: crypto.randomUUID(), text: line, by: me.name, t: Date.now() })
      if (!e) return toast('Added to the fix log')
      // Not saved: the words go back in the field, unless the next line is already being typed
      if (!draft) type(line)
      setErr(`Couldn't save "${line}": ${e}`)
    })
  return (
    <form
      className="fixlog__add"
      onSubmit={(e) => {
        e.preventDefault()
        void add()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">What did you do to the robot?</span>
        <textarea
          className="field"
          dir="auto"
          rows={1}
          maxLength={1000}
          enterKeyHint="done"
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            void add()
          }}
          placeholder="Swapped the intake belt"
        />
      </label>
      <button type="submit" className="q-btn" aria-busy={busy}>
        Add
      </button>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </form>
  )
}

function Row({ e, onEdit }: { e: LogEntry; onEdit: () => void }) {
  const { M } = useView()
  const m = matchBefore(M.ours, e.t)
  return (
    <li>
      <button type="button" className="fixlog__row" onClick={onEdit}>
        <span className="num fixlog__time">{hm(e.t)}</span>
        <span className="fixlog__what">
          <span className="fixlog__text" dir="auto">
            {e.text}
          </span>
          <span className="small">
            {e.by || 'Someone'}
            {m && `, after ${m.label}`}
          </span>
        </span>
        <Icon name="edit" size={16} />
      </button>
    </li>
  )
}

function EditForm({ e, onDone }: { e: LogEntry; onDone: () => void }) {
  const { store } = useView()
  const toast = useToast()
  const [busy, run] = useBusy()
  const [text, setText] = useState(e.text)
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="pit-form">
      <label className="ctl">
        <span className="ctl__name">What was done</span>
        <textarea className="field" dir="auto" maxLength={1000} value={text} onChange={(x) => (setText(x.target.value), setErr(null))} />
      </label>
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
      <div className="pit-card__foot">
        <button
          type="button"
          className="q-btn"
          onClick={() =>
            run(async () => {
              const x = await store.deleteLog(e.id)
              if (x) return setErr(x)
              onDone()
              toast('Deleted from the fix log', { undo: () => void store.addLog(e).then((bad) => bad && toast(bad)) })
            })
          }
        >
          Delete
        </button>
        <span className="grow" />
        <button
          type="button"
          className="q-btn q-btn--main"
          aria-busy={busy}
          onClick={() =>
            run(async () => {
              const line = text.trim()
              if (!line) return setErr('Write what was done, or delete it.')
              const x = line === e.text ? null : await store.editLog(e.id, line)
              if (x) return setErr(x)
              onDone()
            })
          }
        >
          Save
        </button>
      </div>
    </div>
  )
}

function Rows({ list }: { list: LogEntry[] }) {
  const { store } = useView()
  const [open, setOpen] = useState<string | null>(null)
  const e = store.log.find((x) => x.id === open)
  return (
    <>
      <ul className="fixlog__list">
        {list.map((x) => (
          <Row key={x.id} e={x} onEdit={() => setOpen(x.id)} />
        ))}
      </ul>
      <Sheet open={!!e} onClose={() => setOpen(null)} title="Edit fix">
        {e && <EditForm key={e.id} e={e} onDone={() => setOpen(null)} />}
      </Sheet>
    </>
  )
}

/** On the Pit's first page: the field, and the last thing done. */
export function FixLogCard() {
  const { store } = useView()
  const n = store.log.length
  return (
    <section className="pit-card fixlog">
      <AddFix />
      {n > 0 && <Rows list={store.log.slice(0, 1)} />}
      {n > 1 && (
        <Link to="/pit/log" className="fixlog__all small">
          All {n} in the fix log
        </Link>
      )}
    </section>
  )
}

export function FixLogView() {
  const { store, now } = useView()
  const days = [...new Set(store.log.map((e) => dayOf(e.t)))]
  return (
    <>
      <section className="pit-card fixlog">
        <AddFix />
      </section>
      {days.map((d) => (
        <section key={d} className="pit-card fixlog">
          <h2 className="pit-h">{d === dayOf(now) ? 'Today' : longDay(d)}</h2>
          <Rows list={store.log.filter((e) => dayOf(e.t) === d)} />
        </section>
      ))}
      {!days.length && <p className="soft">Nothing yet. Write down each thing you fix, change or check on the robot, right when you do it.</p>}
    </>
  )
}
