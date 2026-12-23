import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CountField } from '../components/CountField'
import { LoadError, Sheet, useBusy, useToast } from '../components/ui'
import { useWho } from '../lib/auth'
import { deleteLater } from '../lib/later'
import { useEndMills, type EndMill } from '../lib/plates'
import { supabase } from '../lib/supabase'
import { askToBuyOnce } from '../lib/wish'
import { Indicator } from '../components/Indicator'

// The CNC team's end mills, by flutes and diameter, counted and kept here. A tap on one opens it.

const isLow = (m: EndMill) => (m.min_qty ?? 0) > 0 && m.qty < m.min_qty!
const nameOf = (m: EndMill) => `Ø${m.diameter} ${m.flutes} flute`

export default function EndMills() {
  const { mills, loading, error, setMills, reload } = useEndMills()
  const toast = useToast()
  const groups = [...new Set(mills.map((m) => m.flutes))].sort((a, b) => a - b)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<EndMill | null>(null)
  const who = useWho()
  const buy = async (m: EndMill) => {
    if (who) toast((await askToBuyOnce({ item: `End mill Ø${m.diameter} mm, ${m.flutes} flute`, qty: Math.max(1, m.min_qty! * 2 - m.qty) }, who)).said)
  }
  const remove = (m: EndMill) => {
    const go = async () => ({ error: (await supabase.from('end_mills').delete().eq('id', m.id)).error?.message })
    const undo = deleteLater([m.id], go, { gone: () => setMills((cur) => cur.filter((x) => x.id !== m.id)), failed: toast })
    setOpen(null)
    toast(`${nameOf(m)} deleted`, { undo: () => toast(undo() ? `${nameOf(m)} is back` : 'It was already deleted') })
  }

  // Counts from the latest tap, not the render the button was drawn in, so quick taps add up.
  const latest = useRef(mills)
  latest.current = mills
  const bump = async (m: EndMill, d: number) => {
    const qty = Math.max(0, (latest.current.find((x) => x.id === m.id)?.qty ?? m.qty) + d)
    latest.current = latest.current.map((x) => (x.id === m.id ? { ...x, qty } : x))
    setMills(latest.current)
    const { error } = await supabase.from('end_mills').update({ qty }).eq('id', m.id)
    if (error) {
      toast(error.message)
      reload()
    }
  }

  return (
    <div className="page page--narrow">
      <div className="page__head">
        <h1 className="page__title">End mills</h1>
        <div className="page__actions">
          <Link to="/stock/plates" className="q-btn">
            Plates
          </Link>
          <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
            Add end mill
          </button>
        </div>
      </div>
      {error && !mills.length ? (
        <LoadError onRetry={reload} />
      ) : loading ? (
        <p className="soft">Loading</p>
      ) : mills.length === 0 ? (
        <p className="soft">None yet. Add them as you count them.</p>
      ) : (
        groups.map((f) => (
          <section key={f} className="section">
            <h2 className="section__title">
              {f} {f === 1 ? 'flute' : 'flutes'}
            </h2>
            <ul className="rows">
              {mills
                .filter((m) => m.flutes === f)
                .map((m) => (
                  <li key={m.id} className="row bearing-row" data-low={isLow(m) || undefined}>
                    <button type="button" className="plate-row__size mill-size num" onClick={() => setOpen(m)}>
                      <strong>
                        Ø{m.diameter} mm
                        {isLow(m) && <span className="tag bearing-row__low">Low</span>}
                      </strong>
                    </button>
                    <span className="row__end mill-qty">
                      {isLow(m) && (
                        <button type="button" className="q-btn q-btn--small mill-qty__buy" onClick={() => buy(m)}>
                          Ask to buy
                        </button>
                      )}
                      <button type="button" className="q-btn q-btn--small" aria-label={`One less Ø${m.diameter}`} onClick={() => bump(m, -1)}>
                        −
                      </button>
                      <CountField value={m.qty} label={`How many Ø${m.diameter}`} onChange={(n) => bump(m, n - m.qty)} />
                      <button type="button" className="q-btn q-btn--small" aria-label={`One more Ø${m.diameter}`} onClick={() => bump(m, 1)}>
                        +
                      </button>
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add end mill">
        <MillForm
          mills={mills}
          onDone={() => {
            setAdding(false)
            reload()
          }}
        />
      </Sheet>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? nameOf(open) : ''}>
        {open && (
          <MillForm
            key={open.id}
            mill={open}
            mills={mills}
            onDelete={() => remove(open)}
            onDone={() => {
              setOpen(null)
              reload()
            }}
          />
        )}
      </Sheet>
    </div>
  )
}

/** Add or edit one. Adding a size that's already listed adds the count to it. */
function MillForm({ mill, mills, onDone, onDelete }: { mill?: EndMill; mills: EndMill[]; onDone: () => void; onDelete?: () => void }) {
  const toast = useToast()
  const [flutes, setFlutes] = useState(mill?.flutes ?? 2)
  const [diameter, setDiameter] = useState(mill ? String(mill.diameter) : '')
  const [qty, setQty] = useState(String(mill?.qty ?? 1))
  const [min, setMin] = useState(String(mill?.min_qty ?? 0))
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      const d = Number(diameter.replace(',', '.'))
      const n = Math.max(0, Math.round(Number(qty) || 0))
      if (!d || d <= 0) return toast('Type the diameter')
      const low = Math.max(0, Math.round(Number(min) || 0))
      const have = mills.find((m) => m.id !== mill?.id && m.flutes === flutes && m.diameter === d)
      if (mill) {
        if (have) return toast(`Ø${d} ${flutes} flute is already on the list, with ${have.qty}`)
        const was = { flutes: mill.flutes, diameter: mill.diameter, qty: mill.qty, min_qty: mill.min_qty ?? 0 }
        const { error } = await supabase.from('end_mills').update({ flutes, diameter: d, qty: n, min_qty: low }).eq('id', mill.id)
        if (error) return toast(error.message)
        toast('Saved', {
          undo: async () => {
            const { error } = await supabase.from('end_mills').update(was).eq('id', mill.id)
            toast(error?.message ?? 'Back as it was')
            onDone()
          },
        })
        return onDone()
      }
      const { error } = have
        ? await supabase.from('end_mills').update({ qty: have.qty + n }).eq('id', have.id)
        : await supabase.from('end_mills').insert({ flutes, diameter: d, qty: n, min_qty: low })
      if (error) return toast(error.message)
      toast(have ? `Ø${d} ${flutes} flute: now ${have.qty + n}` : `Ø${d} ${flutes} flute added`)
      onDone()
    })
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="picks picks--seg" role="radiogroup" aria-label="Flutes">
        <Indicator />
        {[...new Set([1, 2, 3, 4, flutes])].map((f) => (
          <button key={f} type="button" role="radio" className="pick" aria-checked={flutes === f} onClick={() => setFlutes(f)}>
            {f} {f === 1 ? 'flute' : 'flutes'}
          </button>
        ))}
      </div>
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Diameter (mm)</span>
          <input className="field num" inputMode="decimal" data-autofocus={!mill || undefined} value={diameter} onChange={(e) => setDiameter(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">How many</span>
          <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label className="ctl">
          <span className="ctl__name">Low under</span>
          <input className="field num" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />
        </label>
      </div>
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy}>
        {busy ? 'Saving' : mill ? 'Save' : 'Add'}
      </button>
      {onDelete && (
        <button type="button" className="text-btn text-btn--danger" onClick={onDelete}>
          Delete this end mill
        </button>
      )}
    </form>
  )
}
