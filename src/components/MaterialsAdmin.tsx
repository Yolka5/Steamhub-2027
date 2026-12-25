import { useEffect, useMemo, useState } from 'react'
import { MATERIAL_KINDS } from '../lib/mfg'
import { renameMaterial, setMaterialHidden, useTeamMaterials } from '../lib/partMaterials'
import { selectAll, supabase } from '../lib/supabase'
import { Select } from './Select'
import { useToast } from './ui'

// People → Part materials (admin and mentors): every material in the picker, how many parts use it, and
// Rename, Merge into another, Hide. Built-in ones can be hidden but keep their name.

export function MaterialsAdmin({ edits }: { edits: boolean }) {
  const toast = useToast()
  const { list, reload } = useTeamMaterials()
  const [uses, setUses] = useState<Record<string, number>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)

  const count = async () => {
    const { data } = await selectAll<{ material: string | null }>(() => supabase.from('parts').select('material'))
    const by: Record<string, number> = {}
    for (const r of data ?? []) {
      const m = (r.material ?? '').trim()
      if (m) by[m] = (by[m] ?? 0) + 1
    }
    setUses(by)
  }
  useEffect(() => {
    count()
  }, [])

  // Every name: built-in, the team's, and anything parts use that's on neither list.
  const names = useMemo(() => {
    const out = new Map<string, { name: string; builtIn: boolean; hidden: boolean; by: string | null; thick: number[] }>()
    for (const k of MATERIAL_KINDS) out.set(k.name.toLowerCase(), { name: k.name, builtIn: true, hidden: false, by: null, thick: [] })
    for (const t of list) {
      const cur = out.get(t.name.toLowerCase())
      out.set(t.name.toLowerCase(), { name: cur?.name ?? t.name, builtIn: !!cur?.builtIn, hidden: t.hidden, by: t.added_by_name, thick: t.thick })
    }
    return [...out.values()]
  }, [list])

  const partsOf = (name: string) =>
    Object.entries(uses)
      .filter(([m]) => m === name || m.startsWith(`${name} `))
      .reduce((n, [, c]) => n + c, 0)

  // Texts parts use that no material in the list starts with: "wood", old typos.
  const strays = useMemo(
    () =>
      Object.entries(uses)
        .filter(([m]) => !names.some((n) => m === n.name || m.startsWith(`${n.name} `)))
        .sort((a, b) => b[1] - a[1]),
    [uses, names],
  )

  const rename = async (from: string, dst: string) => {
    const target = dst.trim()
    if (!target) return toast('Type the new name first')
    if (target === from) return setOpen(null)
    if (busy) return
    setBusy(true)
    const res = await renameMaterial(from, target)
    setBusy(false)
    if (res.error) return toast(res.error)
    toast(`${from} is now ${target}${res.n ? ` on ${res.n} ${res.n === 1 ? 'part' : 'parts'}` : ''}`)
    setOpen(null)
    await Promise.all([reload(), count()])
  }

  const hide = async (name: string, hidden: boolean) => {
    const { error } = await setMaterialHidden(name, hidden)
    if (error) return toast(error.message)
    toast(hidden ? `${name} is hidden from the picker. Parts that use it keep it.` : `${name} is back in the picker`)
    await reload()
  }

  const row = (n: { name: string; builtIn: boolean; hidden: boolean; by: string | null; thick: number[] }, stray = false) => {
    const used = stray ? uses[n.name] ?? 0 : partsOf(n.name)
    const others = names.filter((x) => x.name !== n.name && !x.hidden)
    return (
      <li key={n.name} className="row mat-admin__row">
        <span className="row__main">
          <span className="strong">{n.name}</span>
          <span className="soft small">
            {stray ? 'Not in the picker' : n.builtIn ? 'Built in' : `Added${n.by ? ` by ${n.by}` : ''}`}
            {n.thick.length > 0 && ` · ${n.thick.join(', ')} mm`}
            {` · ${used} ${used === 1 ? 'part' : 'parts'}`}
            {n.hidden && ' · hidden'}
          </span>
        </span>
        {edits && (
          <span className="row__end">
            <button type="button" className="q-btn q-btn--small" onClick={() => (setOpen(open === n.name ? null : n.name), setTo(''))}>
              {stray || n.builtIn ? 'Move parts' : 'Rename or merge'}
            </button>
            {!stray && (
              <button type="button" className="q-btn q-btn--small" onClick={() => hide(n.name, !n.hidden)}>
                {n.hidden ? 'Show' : 'Hide'}
              </button>
            )}
          </span>
        )}
        {open === n.name && (
          <form
            className="mat-admin__edit"
            onSubmit={(e) => {
              e.preventDefault()
              rename(n.name, to)
            }}
          >
            {!n.builtIn && !stray && (
              <input className="field" value={to} onChange={(e) => setTo(e.target.value)} placeholder={`New name for ${n.name}`} aria-label="New name" />
            )}
            <Select value="" label="Merge into" placeholder="Or merge into…" options={others.map((x) => ({ value: x.name, label: x.name }))} onChange={(v) => v && rename(n.name, v)} />
            {!n.builtIn && !stray && (
              <button type="submit" className="q-btn">
                Rename
              </button>
            )}
            <p className="soft small">Every part using “{n.name}” changes with it, thicknesses kept: “{n.name} · 18 mm” becomes “{to.trim() || 'the new name'} · 18 mm”.</p>
          </form>
        )}
      </li>
    )
  }

  return (
    <section className="section">
      <h2 className="section__title">Part materials</h2>
      <p className="soft small">What the material picker offers. Anyone adds a new one by typing it; here you rename, merge or hide.</p>
      <ul className="rows">{names.map((n) => row(n))}</ul>
      {strays.length > 0 && (
        <>
          <h3 className="mat-admin__h">Written another way on parts</h3>
          <ul className="rows">{strays.map(([m]) => row({ name: m, builtIn: false, hidden: false, by: null, thick: [] }, true))}</ul>
        </>
      )}
    </section>
  )
}
