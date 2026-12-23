import { useState } from 'react'
import { releasePiece, reservePiece, updatePiece } from '../lib/actions'
import { useWho } from '../lib/auth'
import type { Piece } from '../lib/stock'
import { useStore } from '../lib/store'
import { count } from '../lib/words'
import { Select } from './Select'
import { useBusy, useToast } from './ui'

type Result = { piece?: Piece; error?: string }

/** The bar for several picked pieces: set their place or material, or release them, with one Undo for all. */
export function PieceBulk({ picked, onDone }: { picked: Piece[]; onDone: () => void }) {
  const { locations, materials, upsertLocal } = useStore()
  const who = useWho()
  const toast = useToast()
  const [busy, run] = useBusy()
  // Only so the menus fall back to their titles after a pick.
  const [n, setN] = useState(0)

  const apply = (list: Piece[], change: (p: Piece) => Promise<Result>, back: (p: Piece) => Promise<Result>, done: string) =>
    run(async () => {
      const ok: Piece[] = []
      let why = ''
      for (const p of list) {
        const res = await change(p)
        if (res.piece) {
          upsertLocal(res.piece)
          ok.push(p)
        } else why = res.error ?? 'Not saved'
      }
      setN((x) => x + 1)
      if (!ok.length) return toast(why)
      toast(`${count(ok.length, 'piece')} ${done}${why ? `, ${list.length - ok.length} not: ${why}` : ''}`, {
        undo: async () => {
          let bad = ''
          for (const p of ok) {
            const res = await back(p)
            if (res.piece) upsertLocal(res.piece)
            else bad = res.error ?? 'Not saved'
          }
          toast(bad || 'Back as they were')
        },
      })
    })

  if (!who) return null
  const set = (key: 'location' | 'material', v: string) => {
    if (!picked.length) return toast('Tick some pieces first')
    apply(
      picked,
      (p) => updatePiece(p.id, { [key]: v }, who),
      (p) => updatePiece(p.id, { [key]: p[key] }, who),
      key === 'location' ? `moved to ${v}` : `set to ${v}`,
    )
  }
  const release = () => {
    const held = picked.filter((p) => p.status === 'reserved')
    if (!held.length) return toast(picked.length ? 'None of these is reserved' : 'Tick some pieces first')
    apply(
      held,
      (p) => releasePiece(p.id, who),
      (p) => reservePiece(p.id, who, p.reserved_for ?? '', p.planned_length, p.subsystem_id ?? null),
      'released',
    )
  }
  return (
    <div className="tbar" role="region" aria-label="Picked pieces">
      <span className="tbar__count num">{busy ? 'Saving' : `${picked.length} picked`}</span>
      <Select key={`l${n}`} label="Set place" value="" placeholder="Set place" onChange={(v) => set('location', v)} options={locations.map((l) => ({ value: l, label: l }))} />
      <Select key={`m${n}`} label="Set material" value="" placeholder="Set material" onChange={(v) => set('material', v)} options={materials.map((m) => ({ value: m.name, label: m.name }))} />
      <button type="button" className="q-btn" onClick={release}>
        Release
      </button>
      <button type="button" className="q-btn" onClick={onDone}>
        Done
      </button>
    </div>
  )
}
