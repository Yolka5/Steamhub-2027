import { useState } from 'react'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { Icon } from './Icon'
import { useToast } from './ui'

/**
 * Add, rename, reorder and remove the places stock can live. A rename moves everything stored there
 * to the new name. Removing a place only takes it off this list; pieces there keep their text.
 */
export function LocationsEditor() {
  const { locations, reload } = useStore()
  const toast = useToast()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<{ was: string; text: string } | null>(null)

  const add = async () => {
    const n = name.trim()
    if (!n || locations.includes(n)) return
    setBusy(true)
    const { error } = await supabase.from('locations').insert({ name: n, sort: locations.length + 1 })
    setBusy(false)
    if (error) return toast(error.message)
    setName('')
    await reload()
  }

  const remove = async (n: string) => {
    const { error } = await supabase.from('locations').delete().eq('name', n)
    if (error) return toast(error.message)
    const at = locations.indexOf(n)
    await reload()
    toast(`${n} removed`, {
      undo: async () => {
        const { error } = await supabase.from('locations').insert({ name: n, sort: at + 1 })
        if (error) toast(error.message)
        await reload()
      },
    })
  }

  const rename = async (from: string, text: string, quiet = false): Promise<void> => {
    const to = text.trim()
    setEditing(null)
    if (!to || to === from) return
    if (locations.includes(to)) return toast(`${to} is already on the list`)
    const { error } = await supabase.from('locations').update({ name: to }).eq('name', from)
    if (error) return toast(error.message)
    const moved = await Promise.all([
      supabase.from('pieces').update({ location: to }).eq('location', from),
      supabase.from('plates').update({ location: to }).eq('location', from),
    ])
    const bad = moved.find((r) => r.error)?.error
    await reload()
    if (bad) return toast(`Renamed, but some things kept the old name: ${bad.message}`)
    toast(`${from} is now ${to}`, quiet ? undefined : { undo: () => void rename(to, from, true) })
  }

  /** One step up or down. Every place gets a clean number, since old ones can share one. */
  const move = async (i: number, d: number) => {
    const next = [...locations]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    const res = await Promise.all(next.map((n, k) => supabase.from('locations').update({ sort: k + 1 }).eq('name', n)))
    const bad = res.find((r) => r.error)?.error
    if (bad) toast(bad.message)
    await reload()
  }

  return (
    <div className="places">
      <ul className="places__list">
        {locations.map((l, i) => (
          <li key={l} className="places__row">
            {editing?.was === l ? (
              <input
                className="field"
                autoFocus
                aria-label={`New name for ${l}`}
                value={editing.text}
                onChange={(e) => setEditing({ was: l, text: e.target.value })}
                onBlur={() => rename(l, editing.text)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    e.currentTarget.blur()
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setEditing(null)
                  }
                }}
              />
            ) : (
              <button type="button" className="places__name" title="Rename" onClick={() => setEditing({ was: l, text: l })}>
                {l}
              </button>
            )}
            {i > 0 && (
              <button type="button" className="places__x" aria-label={`Move ${l} up`} onClick={() => move(i, -1)}>
                ↑
              </button>
            )}
            {i < locations.length - 1 && (
              <button type="button" className="places__x" aria-label={`Move ${l} down`} onClick={() => move(i, 1)}>
                ↓
              </button>
            )}
            <button type="button" className="places__x" aria-label={`Remove ${l}`} onClick={() => remove(l)}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
      </ul>
      <div className="inline-form">
        <input
          className="field"
          placeholder="New place, like Rack C"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <button type="button" className="q-btn" disabled={busy || !name.trim()} onClick={add}>
          Add
        </button>
      </div>
    </div>
  )
}
