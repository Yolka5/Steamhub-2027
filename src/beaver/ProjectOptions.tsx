import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { usePeople } from '../lib/useMfg'
import { Icon } from '../components/Icon'
import { Indicator } from '../components/Indicator'
import { Select } from '../components/Select'
import { Sheet, useToast } from '../components/ui'
import { ownerOf, roleOf, shelf, Tile, useBoardInfo } from './boards'
import { LookBody } from './IconPicker'
import { Avatar } from './who'

const ROLES = [
  { value: 'editor', label: 'Can edit' },
  { value: 'commenter', label: 'Can comment' },
  { value: 'viewer', label: 'Can view' },
  { value: '', label: 'Remove' },
]

/**
 * A project's name, look and who can open it. People are kept on the project as `p:<person>`: role.
 * Only its owner decides that and can remove it; the database holds everyone to it.
 */
export function ProjectOptions({ id, onClose }: { id: string; onClose: () => void }) {
  const { info, set } = useBoardInfo(id)
  const { userId, name } = useAuth()
  const { people, nameOf } = usePeople()
  const toast = useToast()
  const [look, setLook] = useState(false)
  const open = info.open !== false
  const owner = ownerOf(id)
  const mine = owner === userId
  const canEdit = mine || roleOf(id) === 'editor'
  const ownerName = mine ? name : nameOf(owner)
  const role = (p: string) => (info[`p:${p}`] as string | null | undefined) ?? null
  const others = people.filter((p) => p.id !== owner && !p.banned && !p.shared)
  const invited = others.filter((p) => role(p.id))
  const put = (out: boolean) => shelf.change([{ id, kind: 'board', f: { out } }], true)

  if (look)
    return (
      <Sheet open onClose={onClose} title="Icon and color">
        <LookBody id={id} />
        <button type="button" className="q-btn q-btn--wide bb-look__done" onClick={() => setLook(false)}>
          Back to the project
        </button>
      </Sheet>
    )
  return (
    <Sheet open onClose={onClose} title="Project">
      <div className="form">
        <div className="bb-opt-name">
          <button type="button" className="bb-opt-tile" aria-label="Change the icon and color" title="Change the icon and color" disabled={!canEdit} onClick={() => setLook(true)}>
            <Tile info={info} />
          </button>
          <input className="field" dir="auto" data-saves value={String(info.title ?? '')} placeholder="Name this project" aria-label="Project name" readOnly={!canEdit} maxLength={200} autoComplete="off" onChange={(e) => set({ title: e.target.value })} />
        </div>

        <div className="ctl">
          <span className="ctl__name">Who can open it</span>
{mine ? (
          <div className="picks picks--seg bb-access" role="radiogroup" aria-label="Who can open it">
            <Indicator />
            <button type="button" role="radio" className="pick" aria-checked={open} onClick={() => set({ open: true })}>
              The whole team
            </button>
            <button type="button" role="radio" className="pick" aria-checked={!open} onClick={() => set({ open: false })}>
              Chosen people
            </button>
          </div>
          ) : null}
          <span className="soft small">{open ? 'Any member can open and edit it.' : mine ? 'Nobody else sees it, admins included.' : 'Only these people see it.'}{!mine && ownerName ? ` ${ownerName} made it and decides who opens it.` : ''}</span>
        </div>

        {!open && (
          <div className="ctl">
            <ul className="bb-people-list">
              <li>
                <Avatar id={owner} name={ownerName ?? ''} />
                <span className="strong" dir="auto">{ownerName}</span>
                <span className="soft small">Owner</span>
              </li>
              {invited.map((p) => (
                <li key={p.id}>
                  <Avatar id={p.id} name={p.name} />
                  <span className="strong" dir="auto">{p.name}</span>
                  {!mine ? <span className="soft small">{ROLES.find((r) => r.value === role(p.id))?.label}</span> : <Select label={`What ${p.name} can do`} value={role(p.id)!} options={ROLES} onChange={(v) => set({ [`p:${p.id}`]: v || null })} />}
                </li>
              ))}
            </ul>
            {mine && <Select label="Add someone" placeholder="Add someone" value="" options={others.filter((p) => !role(p.id)).map((p) => ({ value: p.id, label: p.name }))} onChange={(v) => v && set({ [`p:${v}`]: 'editor' })} />}
          </div>
        )}

        {mine && (
        <button type="button" className="q-btn bb-opt-remove"
          onClick={() => {
            put(true)
            onClose()
            toast(`${info.title || 'The project'} removed`, { undo: () => put(false) })
          }}>
          <Icon name="trash" size={18} />
          Remove project
        </button>
        )}
      </div>
    </Sheet>
  )
}
