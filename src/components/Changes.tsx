import { useEffect, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { useCalSeason, useOpenTask } from './cal'
import { EditPhotos } from './UpdatePhotos'
import { useBusy, useToast } from './ui'
import { useAuth, useWho } from '../lib/auth'
import { shrink } from '../lib/actions'
import { createTask, currentPhase, dayLabel, firstName, setTaskStatus, type CalGroup } from '../lib/cal'
import {
  addChanges,
  CHANGE_PHOTOS_MAX,
  changeOrder,
  changeStatus,
  doneOn,
  openChangesOf,
  createReview,
  defaultReviewTitle,
  deleteChange,
  deleteReview,
  partNumbersIn,
  removeChangePhotos,
  reviewOrder,
  splitLines,
  tellLead,
  updateChange,
  updateReview,
  uploadChangePhoto,
  type Change,
  type ChangeReview,
  type ChangeStatus,
} from '../lib/changes'
import { applyRow, putRows, useCal, type Cal } from '../lib/useCal'
import { usePeople } from '../lib/useMfg'
import { count } from '../lib/words'

// A group's Changes (CHANGES.md): small fixes from a review, kept as a checklist (to do or done)
// under the review they came from. Typing live: Enter saves a line and opens the next. Pasting several lines makes
// one change per line. A review folds away once everything in it is done.

// ---------- Folding, remembered on this device ----------

const FOLD_KEY = 'changes-fold'
function readFolds(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') as Record<string, boolean>
  } catch {
    return {}
  }
}
function useFolds() {
  const [folds, setFolds] = useState(readFolds)
  const set = (id: string, open: boolean) => {
    setFolds((f) => {
      const next = { ...f, [id]: open }
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(next))
      } catch {
        /* private window: it just isn't remembered */
      }
      return next
    })
  }
  return [folds, set] as const
}

// ---------- Status ----------

/** Tick for done (with Undo), untick for to do. A change made into a task moves the task too. */
function useChangeStatus(cal: Cal) {
  const who = useWho()
  const toast = useToast()
  const go = async (c: Change, to: ChangeStatus) => {
    if (!who) return
    const before = c
    putRows('changes', [{ ...c, status: to, done_at: to === 'done' ? new Date().toISOString() : null }])
    const res = await updateChange(c.id, { status: to })
    if (res.error) {
      putRows('changes', [before])
      return toast(res.error)
    }
    putRows('changes', [res.data!])
    const task = c.task_id ? cal.tasks.find((t) => t.id === c.task_id) : null
    if (task) {
      const r = await setTaskStatus(task, to, who, cal)
      if (r.data) putRows('tasks', [r.data])
    }
    if (to === 'done') toast(`Done: ${short(c.text)}`, { undo: () => go({ ...res.data!, status: 'done' }, changeStatus(before, cal.tasks)) })
  }
  return go
}

const short = (s: string) => (s.length > 40 ? `${s.slice(0, 38)}…` : s)

function Tick({ change, cal }: { change: Change; cal: Cal }) {
  const go = useChangeStatus(cal)
  const done = changeStatus(change, cal.tasks) === 'done'
  return (
    <label className="chg__tick" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={done} onChange={(e) => go(change, e.target.checked ? 'done' : 'todo')} aria-label={`Done: ${change.text}`} />
    </label>
  )
}

/** The text, with its part number as a link to the part. */
export function ChangeText({ change }: { change: Pick<Change, 'text' | 'part_id'> }) {
  const n = change.part_id ? partNumbersIn(change.text)[0] : undefined
  if (n == null) return <>{change.text}</>
  const i = change.text.indexOf(String(n))
  return (
    <>
      {change.text.slice(0, i)}
      <Link to={`/manufacturing/p/${change.part_id}`} className="chg-part num" onClick={(e) => e.stopPropagation()}>
        {n}
      </Link>
      {change.text.slice(i + 4)}
    </>
  )
}

// ---------- One change ----------

export function ChangeRow({ change, cal, open, onOpen, meta }: { change: Change; cal: Cal; open?: boolean; onOpen?: (id: string | null) => void; meta?: ReactNode }) {
  const status = changeStatus(change, cal.tasks)
  const task = change.task_id ? cal.tasks.find((t) => t.id === change.task_id) : null
  const editable = !!onOpen
  return (
    <li className="chg" data-status={status} data-open={open || undefined}>
      <div className="chg__line">
        <Tick change={change} cal={cal} />
        {editable ? (
          <button type="button" className="chg__main" aria-expanded={!!open} onClick={() => onOpen(open ? null : change.id)}>
            <span className="chg__text" dir="auto">
              <ChangeText change={change} />
            </span>
            {meta && <span className="soft small chg__meta">{meta}</span>}
          </button>
        ) : (
          <span className="chg__main">
            <span className="chg__text" dir="auto">
              <ChangeText change={change} />
            </span>
            {meta && <span className="soft small chg__meta">{meta}</span>}
          </span>
        )}
        <span className="chg__end">
          {change.photos.length > 0 && !open && (
            <span className="soft small chg__count" aria-label={count(change.photos.length, 'photo')}>
              <Icon name="camera" size={14} />
              {change.photos.length}
            </span>
          )}
          {task && <span className="tag">Task</span>}
        </span>
      </div>
      {open && onOpen && <ChangeEditor change={change} cal={cal} task={task ?? null} onClose={() => onOpen(null)} />}
    </li>
  )
}

function ChangeEditor({ change, cal, task, onClose }: { change: Change; cal: Cal; task: Cal['tasks'][number] | null; onClose: () => void }) {
  const toast = useToast()
  const who = useWho()
  const openTask = useOpenTask()
  const { nameOf } = usePeople()
  const [text, setText] = useState(change.text)
  const [busy, run] = useBusy()
  const [uploading, setUploading] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const group = cal.groups.find((g) => g.id === change.group_id)
  const review = cal.reviews.find((r) => r.id === change.review_id)

  const save = (patch: Partial<Change>, then?: () => void) =>
    run(async () => {
      const before = change
      putRows('changes', [{ ...change, ...patch }])
      const res = await updateChange(change.id, patch)
      if (res.error) {
        putRows('changes', [before])
        return toast(res.error)
      }
      putRows('changes', [res.data!])
      then?.()
    })

  const saveText = () => {
    const t = text.trim()
    if (!t) return toast('A change needs some text. To drop it, use Delete.')
    if (t === change.text) return onClose()
    save({ text: t }, onClose)
  }

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    const room = CHANGE_PHOTOS_MAX - change.photos.length - uploading
    if (room <= 0) return toast(`A change takes ${CHANGE_PHOTOS_MAX} photos at most`)
    const list = [...files].slice(0, room)
    if (files.length > room) toast(`Only the first ${room} fit, a change takes ${CHANGE_PHOTOS_MAX} at most`)
    const added: string[] = []
    for (const f of list) {
      setUploading((n) => n + 1)
      try {
        const res = await uploadChangePhoto(change.group_id, await shrink(f, 1600))
        if (res.error) toast(res.error)
        else added.push(res.path!)
      } catch {
        toast("That photo couldn't be read")
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (!added.length) return
    const res = await updateChange(change.id, { photos: [...change.photos, ...added] })
    if (res.error) {
      removeChangePhotos(added)
      return toast(res.error)
    }
    putRows('changes', [res.data!])
  }

  const removePhoto = async (p: string) => {
    const res = await updateChange(change.id, { photos: change.photos.filter((x) => x !== p) })
    if (res.error) return toast(res.error)
    putRows('changes', [res.data!])
    removeChangePhotos([p])
  }

  const makeTask = () =>
    run(async () => {
      if (!who || !group) return
      if (task) return openTask(task.id)
      const res = await createTask(
        { group_id: group.id, title: change.text.slice(0, 200), phase_id: currentPhase(cal.phases, group.id)?.id ?? null, part_id: change.part_id },
        [],
        who,
      )
      if (res.error) return toast(res.error)
      putRows('tasks', [res.data!])
      const st = changeStatus(change, cal.tasks)
      if (st !== 'todo') {
        const r = await setTaskStatus(res.data!, st, who, cal)
        if (r.data) putRows('tasks', [r.data])
      }
      const linked = await updateChange(change.id, { task_id: res.data!.id })
      if (linked.data) putRows('changes', [linked.data])
      toast('Moved to the Calendar. Set its dates.')
      openTask(res.data!.id)
    })

  const remove = () =>
    run(async () => {
      applyRow('changes', 'delete', change)
      const res = await deleteChange(change)
      if (res.error) {
        putRows('changes', [change])
        return toast(res.error)
      }
      onClose()
      toast('Change deleted')
    })

  return (
    <div className="chg__edit">
      <textarea
        className="field chg__field"
        value={text}
        dir="auto"
        rows={2}
        autoFocus
        aria-label="Change"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            saveText()
          } else if (e.key === 'Escape') onClose()
        }}
      />
      <EditPhotos photos={change.photos} uploading={uploading} remove={removePhoto} />
      <p className="soft small chg__who">
        {[review ? review.title : 'On its own', change.created_by ? `added by ${firstName(nameOf(change.created_by)) || 'someone'}` : null, change.done_at && changeStatus(change, cal.tasks) === 'done' ? `done ${dayLabel(change.done_at.slice(0, 10))}` : null]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="chg__actions">
        <button type="button" className="q-btn q-btn--main" onClick={saveText}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <label className="q-btn">
          <Icon name="camera" size={18} />
          Photo
          <input type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos(e.target.files).then(() => (e.target.value = ''))} />
        </label>
        <button type="button" className="q-btn" onClick={makeTask}>
          <Icon name="calendar" size={18} />
          {task ? 'Open task' : 'Make it a task'}
        </button>
        {confirm ? (
          <span className="chg__confirm">
            <button type="button" className="q-btn" onClick={() => setConfirm(false)}>
              Keep it
            </button>
            <button type="button" className="q-btn q-btn--danger" onClick={remove}>
              Delete change
            </button>
          </span>
        ) : (
          <button type="button" className="q-btn chg__delete" onClick={() => setConfirm(true)}>
            <Icon name="trash" size={18} /> Delete
          </button>
        )}
      </div>
    </div>
  )
}

// ---------- Adding: one line, Enter for the next ----------

function AddLine({ group, review, onClose, autoFocus = true }: { group: CalGroup; review: ChangeReview | null; onClose: () => void; autoFocus?: boolean }) {
  const who = useWho()
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  // The lead hears once, when the typing is over, not per line.
  const added = useRef(0)
  const whoRef = useRef(who)
  whoRef.current = who
  useEffect(
    () => () => {
      if (added.current && whoRef.current) tellLead(group, added.current, whoRef.current, review?.title)
    },
    [group, review],
  )

  const add = async (lines: string[]) => {
    if (!who || busy) return
    setBusy(true)
    const res = await addChanges(group, review?.id ?? null, lines, who, { quiet: true })
    setBusy(false)
    if (res.error) return toast(res.error)
    putRows('changes', res.data!)
    added.current += res.data!.length
    return res.data!
  }

  const submit = async () => {
    const t = text.trim()
    if (!t) return onClose()
    const ok = await add([t])
    if (ok) setText('')
    field.current?.focus()
  }

  const paste = async (e: ClipboardEvent<HTMLInputElement>) => {
    const raw = e.clipboardData.getData('text')
    if (!/\n/.test(raw.trim())) return
    e.preventDefault()
    const lines = splitLines(raw)
    if (!lines.length) return
    const made = await add(lines)
    if (!made) return
    setText('')
    toast(`${count(made.length, 'change')} added`, {
      undo: async () => {
        for (const c of made) {
          applyRow('changes', 'delete', c)
          await deleteChange(c)
        }
        added.current -= made.length
      },
    })
  }

  return (
    <form
      className="cal-quick chg-add"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="cal-quick__row">
        <input
          ref={field}
          className="field"
          autoFocus={autoFocus}
          dir="auto"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={paste}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setText('')
              onClose()
            }
          }}
          placeholder="Plate 3001 from 5 mm to 3"
          aria-label={review ? `New change in ${review.title}` : `New change in ${group.name}`}
          enterKeyHint="next"
        />
        <button type="submit" className="q-btn">
          {busy ? 'Adding…' : text.trim() ? 'Add' : 'Done'}
        </button>
      </div>
      <p className="soft small cal-quick__hint">Enter adds the next one. Paste a list and each line becomes a change.</p>
    </form>
  )
}

// ---------- A review: heading, its changes, done folded ----------

function ReviewBlock({
  review,
  changes,
  cal,
  group,
  openId,
  onOpen,
  adding,
  setAdding,
  folded,
  setFolded,
}: {
  review: ChangeReview
  changes: Change[]
  cal: Cal
  group: CalGroup
  openId: string | null
  onOpen: (id: string | null) => void
  adding: boolean
  setAdding: (on: boolean) => void
  folded: boolean
  setFolded: (folded: boolean) => void
}) {
  const [doneOpen, setDoneOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const open = changes.filter((c) => changeStatus(c, cal.tasks) !== 'done')
  const done = changes.filter((c) => changeStatus(c, cal.tasks) === 'done')
  const all = changes.length
  const finished = all > 0 && open.length === 0
  return (
    <section className="chg-review" data-done={finished || undefined}>
      <div className="chg-review__head">
        <button type="button" className="chg-review__fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>
          <Icon name={folded ? 'next' : 'down'} size={16} />
          <span className="chg-review__title" dir="auto">
            {review.title}
          </span>
          <span className="soft small num chg-review__day">{dayLabel(review.held_on)}</span>
        </button>
        <span className="soft small num chg-review__count">{finished ? 'All done' : all ? `${all - open.length} of ${all}` : 'Empty'}</span>
        <button type="button" className="icon-btn" aria-label={`Edit ${review.title}`} onClick={() => setEditing((e) => !e)}>
          <Icon name="edit" size={15} />
        </button>
      </div>
      {editing && <ReviewEditor review={review} changes={changes} cal={cal} onClose={() => setEditing(false)} />}
      {!folded && (
        <div className="chg-review__body">
          {open.length > 0 && (
            <ul className="chg-list">
              {open.map((c) => (
                <ChangeRow key={c.id} change={c} cal={cal} open={openId === c.id} onOpen={onOpen} />
              ))}
            </ul>
          )}
          {done.length > 0 && (
            <>
              {doneOpen && (
                <ul className="chg-list">
                  {done.map((c) => (
                    <ChangeRow key={c.id} change={c} cal={cal} open={openId === c.id} onOpen={onOpen} />
                  ))}
                </ul>
              )}
              <button type="button" className="cal-done-fold" aria-expanded={doneOpen} onClick={() => setDoneOpen((o) => !o)}>
                {doneOpen ? 'Hide done' : `${done.length} done`}
              </button>
            </>
          )}
          {adding ? (
            <AddLine group={group} review={review} onClose={() => setAdding(false)} />
          ) : (
            <button type="button" className="q-btn q-btn--small cal-add-btn" onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} /> Change
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function ReviewEditor({ review, changes, cal, onClose }: { review: ChangeReview; changes: Change[]; cal: Cal; onClose: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState(review.title)
  const [day, setDay] = useState(review.held_on)
  const [confirm, setConfirm] = useState(false)
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      if (!title.trim()) return toast('Give the review a name')
      const res = await updateReview(review.id, { title: title.trim(), held_on: day || review.held_on })
      if (res.error) return toast(res.error)
      putRows('change_reviews', [res.data!])
      onClose()
    })
  const remove = () =>
    run(async () => {
      const res = await deleteReview(review, changes)
      if (res.error) return toast(res.error)
      for (const c of cal.changes.filter((x) => x.review_id === review.id)) applyRow('changes', 'delete', c)
      applyRow('change_reviews', 'delete', review)
      toast(`${review.title} deleted`)
    })
  return (
    <form
      className="chg-review__edit"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <label className="chg-review__label">
        <span className="soft small">Name</span>
        <input className="field" value={title} dir="auto" onChange={(e) => setTitle(e.target.value)} autoFocus />
      </label>
      <label className="chg-review__label chg-review__label--day">
        <span className="soft small">Day</span>
        <input className="field" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
      </label>
      <div className="chg__actions">
        <button type="submit" className="q-btn q-btn--main">
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="q-btn" onClick={onClose}>
          Cancel
        </button>
        {confirm ? (
          <span className="chg__confirm">
            <button type="button" className="q-btn" onClick={() => setConfirm(false)}>
              Keep it
            </button>
            <button type="button" className="q-btn q-btn--danger" onClick={remove}>
              {changes.length ? `Delete with ${count(changes.length, 'change')}` : 'Delete review'}
            </button>
          </span>
        ) : (
          <button type="button" className="q-btn chg__delete" onClick={() => setConfirm(true)}>
            <Icon name="trash" size={18} /> Delete
          </button>
        )}
      </div>
    </form>
  )
}

// ---------- The whole panel on a group page ----------

export function ChangesPanel({ group, cal }: { group: CalGroup; cal: Cal }) {
  const who = useWho()
  const toast = useToast()
  const [openId, setOpenId] = useState<string | null>(null)
  const [addingTo, setAddingTo] = useState<string | null>(null)
  const [naming, setNaming] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, run] = useBusy()
  const [folds, setFold] = useFolds()

  const mine = cal.changes.filter((c) => c.group_id === group.id)
  const reviews = cal.reviews.filter((r) => r.group_id === group.id).sort(reviewOrder)
  const loose = mine.filter((c) => !c.review_id || !reviews.some((r) => r.id === c.review_id)).sort(changeOrder)
  const openCount = mine.filter((c) => changeStatus(c, cal.tasks) !== 'done').length

  const startReview = () =>
    run(async () => {
      if (!who) return
      const res = await createReview({ group_id: group.id, title: title.trim() || defaultReviewTitle() })
      if (res.error) return toast(res.error)
      putRows('change_reviews', [res.data!])
      setNaming(false)
      setTitle('')
      setFold(res.data!.id, true)
      setAddingTo(res.data!.id)
    })

  return (
    <section className="section chg-panel" id={`changes-${group.id}`}>
      <div className="your-tasks__head">
        <h2 className="section__title">
          Changes{openCount > 0 && <span className="soft num chg-panel__n"> {openCount}</span>}
        </h2>
        <Link to={`/calendar/changes/import?g=${group.id}`} className="q-btn q-btn--small">
          <Icon name="upload" size={16} /> Import meeting
        </Link>
      </div>

      {mine.length === 0 && reviews.length === 0 && !naming && (
        <p className="soft chg-panel__empty">Small fixes from a review, like a plate thickness or a hole to move. Start a review and type them as the mentor goes over the CAD.</p>
      )}

      {naming ? (
        <form
          className="cal-quick chg-add"
          onSubmit={(e) => {
            e.preventDefault()
            startReview()
          }}
        >
          <div className="cal-quick__row">
            <input
              className="field"
              autoFocus
              dir="auto"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setNaming(false)}
              placeholder={defaultReviewTitle()}
              aria-label="Review name"
              enterKeyHint="go"
            />
            <button type="submit" className="q-btn q-btn--main">
              {busy ? 'Starting…' : 'Start'}
            </button>
          </div>
          <p className="soft small cal-quick__hint">Who's reviewing, or which review: "CDR with Omer". Leave it empty for today's date.</p>
        </form>
      ) : null}

      {reviews.map((r) => {
        const list = mine.filter((c) => c.review_id === r.id).sort(changeOrder)
        const allDone = list.length > 0 && list.every((c) => changeStatus(c, cal.tasks) === 'done')
        const folded = r.id in folds ? !folds[r.id] : allDone
        return (
          <ReviewBlock
            key={r.id}
            review={r}
            changes={list}
            cal={cal}
            group={group}
            openId={openId}
            onOpen={setOpenId}
            adding={addingTo === r.id}
            setAdding={(on) => setAddingTo(on ? r.id : null)}
            folded={folded}
            setFolded={(f) => setFold(r.id, !f)}
          />
        )
      })}

      {(loose.length > 0 || addingTo === 'loose') && (
        <section className="chg-review chg-review--loose">
          {reviews.length > 0 && <h3 className="chg-review__plain">On their own</h3>}
          <LooseList changes={loose} cal={cal} openId={openId} onOpen={setOpenId} />
          {addingTo === 'loose' && <AddLine group={group} review={null} onClose={() => setAddingTo(null)} />}
        </section>
      )}

      {!naming && (
        <div className="chg-panel__foot">
          <button type="button" className="q-btn" onClick={() => setNaming(true)}>
            <Icon name="plus" size={16} /> New review
          </button>
          {addingTo !== 'loose' && (
            <button type="button" className="q-btn" onClick={() => setAddingTo('loose')}>
              <Icon name="plus" size={16} /> Change
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function LooseList({ changes, cal, openId, onOpen }: { changes: Change[]; cal: Cal; openId: string | null; onOpen: (id: string | null) => void }) {
  const [doneOpen, setDoneOpen] = useState(false)
  const open = changes.filter((c) => changeStatus(c, cal.tasks) !== 'done')
  const done = changes.filter((c) => changeStatus(c, cal.tasks) === 'done')
  return (
    <>
      {open.length > 0 && (
        <ul className="chg-list">
          {open.map((c) => (
            <ChangeRow key={c.id} change={c} cal={cal} open={openId === c.id} onOpen={onOpen} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <>
          {doneOpen && (
            <ul className="chg-list">
              {done.map((c) => (
                <ChangeRow key={c.id} change={c} cal={cal} open={openId === c.id} onOpen={onOpen} />
              ))}
            </ul>
          )}
          <button type="button" className="cal-done-fold" aria-expanded={doneOpen} onClick={() => setDoneOpen((o) => !o)}>
            {doneOpen ? 'Hide done' : `${done.length} done`}
          </button>
        </>
      )}
    </>
  )
}

// ---------- Short versions for Home, the subsystem page and mentors ----------

/** Open changes of some groups, with where each is from. Ticking works here too. */
export function OpenChanges({ cal, groupIds, max = 6, showGroup }: { cal: Cal; groupIds: string[]; max?: number; showGroup?: boolean }) {
  const list = openChangesOf(cal, groupIds)
  if (!list.length) return null
  return (
    <ul className="chg-list chg-list--short">
      {list.slice(0, max).map((c) => {
        const g = cal.groups.find((x) => x.id === c.group_id)
        const r = cal.reviews.find((x) => x.id === c.review_id)
        const meta = [showGroup ? g?.name : null, r?.title].filter(Boolean).join(' · ')
        return <ChangeRow key={c.id} change={c} cal={cal} meta={meta || undefined} />
      })}
    </ul>
  )
}


/** Home, for leads: the open changes of the groups they lead. Nothing when there are none. */
export function YourChanges() {
  const season = useCalSeason()
  const cal = useCal(season)
  const { userId } = useAuth()
  if (!userId || cal.loading) return null
  const led = cal.groups.filter((g) => g.lead_id === userId)
  const ids = led.map((g) => g.id)
  const list = openChangesOf(cal, ids)
  if (!list.length) return null
  const per = led
    .map((g) => ({ g, n: list.filter((c) => c.group_id === g.id).length }))
    .filter((x) => x.n > 0)
  return (
    <section className="section your-tasks">
      <div className="your-tasks__head">
        <h2 className="section__title">Your changes</h2>
        <span className="chg-home__links">
          {per.map(({ g, n }) => (
            <Link key={g.id} to={`/calendar/g/${g.id}?s=changes`} className="soft small">
              {per.length > 1 ? `${g.name} ${n}` : `All ${n} open`}
            </Link>
          ))}
        </span>
      </div>
      <OpenChanges cal={cal} groupIds={ids} showGroup={per.length > 1} />
    </section>
  )
}

/** One line on a subsystem's page: how many changes are open, from which review, and a link. */
export function ChangesLine({ cal, groupId }: { cal: Cal; groupId: string }) {
  const list = openChangesOf(cal, [groupId])
  const all = cal.changes.filter((c) => c.group_id === groupId)
  if (!all.length) return null
  const reviews = [...new Set(list.map((c) => c.review_id).filter(Boolean))].map((id) => cal.reviews.find((r) => r.id === id)?.title).filter(Boolean)
  return (
    <Link to={`/calendar/g/${groupId}?s=changes`} className="row chg-line">
      <span className="row__main">
        <span className="strong">{list.length ? `${count(list.length, 'change')} open` : 'Every change done'}</span>
        {reviews.length > 0 && <span className="soft small">From {reviews.slice(0, 3).join(', ')}</span>}
      </span>
      <span className="q-btn q-btn--small">Changes</span>
    </Link>
  )
}

/** Mentor Home: every group with open changes, how many and from which review, oldest first. */
export function ChangesBlock() {
  const season = useCalSeason()
  const cal = useCal(season)
  const groups = cal.groups
    .map((g) => {
      const list = openChangesOf(cal, [g.id])
      const oldest = list.map((c) => cal.reviews.find((r) => r.id === c.review_id)).filter((r): r is ChangeReview => !!r).sort((a, b) => a.held_on.localeCompare(b.held_on))[0]
      return { g, n: list.length, oldest }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => (a.oldest?.held_on ?? '9').localeCompare(b.oldest?.held_on ?? '9') || b.n - a.n)
  const total = groups.reduce((s, x) => s + x.n, 0)
  return (
    <section className="section mblock">
      <div className="mfg-bar-head">
        <h2 className="section__title">
          Open changes {!cal.loading && total > 0 && <span className="soft num">{total}</span>}
        </h2>
      </div>
      {cal.loading ? (
        <p className="soft small">Loading</p>
      ) : !groups.length ? (
        <p className="soft">Every change from the reviews is done.</p>
      ) : (
        <ul className="rows">
          {groups.map(({ g, n, oldest }) => (
            <li key={g.id}>
              <Link to={`/calendar/g/${g.id}?s=changes`} className="row">
                <span className="row__main">
                  <span className="strong">{g.name}</span>
                  <span className="soft small">
                    {[count(n, 'open change'), oldest ? `oldest from ${oldest.title}, ${dayLabel(oldest.held_on)}` : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Under a daily update: the changes the group ticked done that day, so nobody types them again. */
export function DoneChanges({ cal, groupId, day, label }: { cal: Cal; groupId: string; day: string; label?: string }) {
  const list = doneOn(cal.changes, groupId, day, cal.tasks).sort(changeOrder)
  if (!list.length) return null
  return (
    <div className="chg-done">
      <span className="soft small">{label ?? `Changes done (${list.length})`}</span>
      <ul className="chg-done__list">
        {list.map((c) => (
          <li key={c.id} dir="auto">
            <ChangeText change={c} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** On a part's page: the open changes that name it, so whoever re-releases it sees them. */
export function PartChanges({ partId }: { partId: string }) {
  const season = useCalSeason()
  const cal = useCal(season)
  if (cal.loading) return null
  const list = cal.changes.filter((c) => c.part_id === partId && changeStatus(c, cal.tasks) !== 'done').sort(changeOrder)
  if (!list.length) return null
  return (
    <section className="section">
      <h2 className="section__title">Changes</h2>
      <ul className="chg-list chg-list--short">
        {list.map((c) => {
          const g = cal.groups.find((x) => x.id === c.group_id)
          const r = cal.reviews.find((x) => x.id === c.review_id)
          return <ChangeRow key={c.id} change={c} cal={cal} meta={[g?.name, r?.title].filter(Boolean).join(' · ') || undefined} />
        })}
      </ul>
    </section>
  )
}
