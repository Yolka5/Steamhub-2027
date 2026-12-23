import { useState } from 'react'
import { useBusy, Sheet, useToast } from './ui'
import type { Part } from '../lib/mfg'
import { updateChange, type Change } from '../lib/changes'
import { supabase } from '../lib/supabase'
import { putRows } from '../lib/useCal'
import { count } from '../lib/words'

/** Before a part goes to the workshop: does it still have a change waiting (CHANGES.md)? Asks only then. */
export function useReleaseGuard() {
  const toast = useToast()
  const [ask, setAsk] = useState<{ open: Change[]; go: () => unknown } | null>(null)
  const [shown, setShown] = useState(false)
  const [busy, run] = useBusy()

  const guard = async (parts: Part[], go: () => unknown) => {
    const ids = parts.map((p) => p.id)
    if (!ids.length) return go()
    const { data } = await supabase.from('changes').select('*').eq('status', 'todo').in('part_id', ids.slice(0, 200))
    const open = (data as Change[] | null) ?? []
    if (!open.length) return go()
    setAsk({ open, go })
    setShown(true)
  }
  const finish = () =>
    run(async () => {
      for (const c of ask!.open) {
        const r = await updateChange(c.id, { status: 'done' })
        if (r.error) return toast(r.error)
        putRows('changes', [r.data!])
      }
      setShown(false)
      ask!.go()
    })

  const guardSheet = (
    <Sheet open={shown} onClose={() => setShown(false)} title={ask ? `${count(ask.open.length, 'change')} still open` : 'Open changes'}>
      {ask && (
        <div className="form">
          <ul className="chg-list">
            {ask.open.slice(0, 8).map((c) => (
              <li key={c.id} className="chg chg--plain" dir="auto">
                {c.text}
              </li>
            ))}
          </ul>
          {ask.open.length > 8 && <p className="soft small">And {ask.open.length - 8} more.</p>}
          <div className="chg__actions">
            <button type="button" className="q-btn q-btn--main" onClick={finish}>
              {busy ? 'Saving…' : "They're done, release"}
            </button>
            <button
              type="button"
              className="q-btn"
              onClick={() => {
                setShown(false)
                ask.go()
              }}
            >
              Release anyway
            </button>
            <button type="button" className="q-btn" onClick={() => setShown(false)}>
              Not yet
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
  return { guard, guardSheet }
}
