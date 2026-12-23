import { Icon } from './Icon'
import { useToast } from './ui'
import { deleteUpdate, type Update } from '../lib/cal'
import { deleteLater } from '../lib/later'
import { applyRow } from '../lib/useCal'

/** Takes back a daily update sent to the wrong group or day. Only its author and the group's lead see it. */
export function DeleteUpdate({ update, group, onDone }: { update: Update; group: string; onDone?: () => void }) {
  const toast = useToast()
  return (
    <button
      type="button"
      className="q-btn"
      onClick={() => {
        const undo = deleteLater([update.id], () => deleteUpdate(update), { gone: () => applyRow('cal_updates', 'delete', update), failed: toast })
        onDone?.()
        toast(`${group} update deleted`, { undo: () => toast(undo() ? 'The update is back' : 'Already deleted') })
      }}
    >
      <Icon name="trash" size={18} /> Delete
    </button>
  )
}
