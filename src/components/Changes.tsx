import { createContext, useCallback, useContext, useEffect, useRef, useState, type ClipboardEvent, type ReactNode, type RefObject } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { copyText } from '../lib/copy'
import { Icon } from './Icon'
import { useCalSeason, useOpenTask } from './cal'
import { EditPhotos } from './UpdatePhotos'
import { Select } from './Select'
import { Glide } from '../lab/Glide'
import { Indicator } from './Indicator'
import { Sheet, useBusy, useToast } from './ui'
import { useAuth, useWho } from '../lib/auth'
import { shrink } from '../lib/actions'
import { createTask, currentPhase, dayLabel, firstName, setTaskStatus, type CalGroup } from '../lib/cal'
import {
  addChanges,
  CHANGE_PHOTOS_MAX,
  changeOrder,
  changeStatus,
  doneOn,
  findParts,
  openChangesOf,
  createReview,
  defaultReviewTitle,
  deleteChange,
  deleteReview,
  partNumbersIn,
  removeChangePhotos,
  reviewOrder,
  splitLines,
  tellAssignee,
  tellLead,
  updateChange,
  updateReview,
  uploadChangePhoto,
  changesPath,
  type Change,
  type ChangeReview,
  type ChangeStatus,
  type ReviewSource,
} from '../lib/changes'
import { checkPrompt, isMine, MARK_LABEL, SOURCES, sourceLabel, useCadMarks, useCadPeople, type CadMark } from '../lib/cad'
import { applyRow, putRows, useCal, type Cal } from '../lib/useCal'
import { useSigned } from '../lib/proto'
import { supabase } from '../lib/supabase'
import { usePeople } from '../lib/useMfg'
import { count } from '../lib/words'

// A group's Changes (CHANGES.md): small fixes from a review, kept as a checklist (to do or done)
// under the review they came from. One line at the top is always ready: Enter saves and stays for the next,
// pasting several lines makes one change per line. A review folds away once everything in it is done.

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

// ---------- What the CAD shows ----------

const Marks = createContext<Map<string, CadMark>>(new Map())
/** Wraps a list so its rows show Looks done, Not yet or Can't tell. */
export function CadMarks({ changes, children }: { changes: Change[]; children: ReactNode }) {
  return <Marks.Provider value={useCadMarks(changes)}>{children}</Marks.Provider>
}

// ---------- One change ----------

export function ChangeRow({ change, cal, open, onOpen, meta }: { change: Change; cal: Cal; open?: boolean; onOpen?: (id: string | null) => void; meta?: string }) {
  const status = changeStatus(change, cal.tasks)
  const task = change.task_id ? cal.tasks.find((t) => t.id === change.task_id) : null
  const editable = !!onOpen
  const { nameOf } = usePeople()
  const found = useContext(Marks).get(change.id)
  const mark = status === 'done' ? undefined : found
  const given = change.assignee_id ? firstName(nameOf(change.assignee_id)) || 'Someone' : null
  const under = (meta || (mark && mark.state !== 'done')) && (
    <span className="soft small chg__meta">
      {[meta, mark && mark.state !== 'done' ? `${MARK_LABEL[mark.state]}: ${mark.why}` : null].filter(Boolean).join(' · ')}
    </span>
  )
  const body = (
    <>
      <span className="chg__text" dir="auto">
        <ChangeText change={change} />
      </span>
      {under}
      {!open && drafts.has(change.id) && <span className="tag tag--warn chg__draft">Not saved yet</span>}
      {mark?.state === 'done' && (
        <span className="chg__looks small">
          <Icon name="check" size={14} />
          <span>Looks done: {mark.why}</span>
        </span>
      )}
    </>
  )
  return (
    <li className="chg" data-glide={change.id} data-status={status} data-open={open || undefined}>
      <div className="chg__line">
        <Tick change={change} cal={cal} />
        {editable ? (
          <button type="button" className="chg__main" aria-expanded={!!open} onClick={() => onOpen(open ? null : change.id)}>
            {body}
          </button>
        ) : (
          <span className="chg__main">{body}</span>
        )}
        <span className="chg__end">
          {!open && <Thumbs paths={change.photos} />}
          {task && <span className="tag">Task</span>}
          {given && (
            <span className="avatar avatar--soft" title={`For ${given}`} role="img" aria-label={`For ${given}`}>
              {given[0].toUpperCase()}
            </span>
          )}
        </span>
      </div>
      {open && onOpen && <ChangeEditor change={change} cal={cal} task={task ?? null} onClose={() => onOpen(null)} />}
    </li>
  )
}

/** The pictures on a change, small, each opening full size. */
function Thumbs({ paths }: { paths: string[] }) {
  const url = useSigned(paths)
  return (
    <>
      {paths.map((p, i) => {
        const u = url(p)
        return u ? (
          <a key={p} className="chg__thumb" href={u} target="_blank" rel="noreferrer" aria-label={`Open picture ${i + 1}`}>
            <img src={u} alt="" loading="lazy" />
          </a>
        ) : null
      })}
    </>
  )
}

/** Text typed in an open change and not saved: tapping another change, or another page, doesn't throw it away. */
const drafts = new Map<string, string>()

function ChangeEditor({ change, cal, task, onClose }: { change: Change; cal: Cal; task: Cal['tasks'][number] | null; onClose: () => void }) {
  const toast = useToast()
  const who = useWho()
  const openTask = useOpenTask()
  const { people, nameOf } = usePeople()
  const [text, setTyped] = useState(drafts.get(change.id) ?? change.text)
  const setText = (t: string) => {
    setTyped(t)
    if (t === change.text) drafts.delete(change.id)
    else drafts.set(change.id, t)
  }
  /** Saved or let go on purpose. */
  const close = () => {
    drafts.delete(change.id)
    onClose()
  }
  const [busy, run] = useBusy()
  const [uploading, setUploading] = useState(0)
  const [confirm, setConfirm] = useState(false)
  // Photos upload for a while: by then the change may have others.
  const latest = useRef(change)
  latest.current = change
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
    if (t === change.text) return close()
    save({ text: t }, close)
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
    const res = await updateChange(change.id, { photos: [...latest.current.photos, ...added] })
    if (res.error) {
      removeChangePhotos(added)
      return toast(res.error)
    }
    putRows('changes', [res.data!])
  }

  const removePhoto = async (p: string) => {
    const res = await updateChange(change.id, { photos: latest.current.photos.filter((x) => x !== p) })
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
      close()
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
          } else if (e.key === 'Escape') close()
        }}
      />
      <label className="chg__for">
        <span className="soft small">For</span>
        <Select
          className="field--inline"
          label="Who does it"
          value={change.assignee_id ?? ''}
          onChange={(v) =>
            save({ assignee_id: v || null }, () => {
              if (who) void tellAssignee({ ...change, assignee_id: v || null }, group, who)
            })
          }
          options={[{ value: '', label: group?.lead_id ? `The lead, ${firstName(nameOf(group.lead_id)) || 'someone'}` : 'Nobody yet' }, ...people.filter((p) => !p.banned && !p.shared).map((p) => ({ value: p.id, label: p.name }))]}
        />
      </label>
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

// ---------- Adding: one line that's always ready ----------

/** The part a line is about, found while it's typed, so a wrong number shows before it's saved. */
function usePartIn(text: string, group: CalGroup) {
  const no = partNumbersIn(text)[0]
  const [hit, setHit] = useState<{ no: number; line: string | null } | null>(null)
  useEffect(() => {
    if (no == null) return
    let live = true
    const wait = setTimeout(async () => {
      const [id] = await findParts([String(no)], group)
      const { data } = id ? await supabase.from('parts').select('name, material, qty').eq('id', id).maybeSingle() : { data: null }
      const part = data as { name: string | null; material: string | null; qty: number | null } | null
      if (live) setHit({ no, line: part ? [part.name, part.material, part.qty != null && part.qty > 1 ? `×${part.qty}` : null].filter(Boolean).join(', ') : null })
    }, 200)
    return () => {
      live = false
      clearTimeout(wait)
    }
  }, [no, group])
  return no != null && hit?.no === no ? hit : null
}

const NEW = 'new'

interface Shot {
  file: File
  url: string
}
/** A review that's made when its first line saves. */
interface Fresh {
  title: string
  source: ReviewSource
  review?: ChangeReview
}
/** Lines on their way, with what was picked when they were typed. */
interface Job {
  key: string
  lines: string[]
  pics: Shot[]
  to: ChangeReview | null
  fresh: Fresh | null
  forId: string
}

function Composer({ group, reviews, target, setTarget, field }: { group: CalGroup; reviews: ChangeReview[]; target: string; setTarget: (id: string) => void; field: RefObject<HTMLInputElement | null> }) {
  const who = useWho()
  const toast = useToast()
  const { people, nameOf } = usePeople()
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [source, setSource] = useState<ReviewSource>('review')
  const [forId, setForId] = useState('')
  // Pictures pasted or picked go with the change being typed.
  const [shots, setShots] = useState<Shot[]>([])
  const part = usePartIn(text, group)
  const review = reviews.find((r) => r.id === target) ?? null

  // The lead hears once, when the typing has stopped, not per line.
  const added = useRef({ n: 0, group, from: undefined as string | undefined })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const whoRef = useRef(who)
  whoRef.current = who
  const tell = useCallback(() => {
    clearTimeout(timer.current)
    if (added.current.n > 0 && whoRef.current) void tellLead(added.current.group, added.current.n, whoRef.current, added.current.from)
    added.current = { ...added.current, n: 0, from: undefined }
  }, [])
  useEffect(() => tell, [tell])

  // Lines save one after another, in the order they were typed: on slow internet the next ones are
  // already typed, or pasted, while the first is still on its way.
  const line = useRef<Promise<unknown>>(Promise.resolve())
  const [waiting, setWaiting] = useState(0)
  // Lines that didn't save stay here to try again, apart from what's being typed now.
  const [failed, setFailed] = useState<Job[]>([])
  // A new review is made once, by the first of the lines typed for it.
  const fresh = useRef<Fresh | null>(null)
  useEffect(() => {
    if (target !== NEW) fresh.current = null
  }, [target])

  const jobFor = (lines: string[], pics: Shot[] = []): Job => {
    if (target === NEW) {
      fresh.current ??= { title: '', source }
      // One that didn't save takes the name as it's typed now.
      Object.assign(fresh.current, { title: title.trim() || defaultReviewTitle(), source })
    }
    return { key: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, lines, pics, to: review, fresh: target === NEW ? fresh.current : null, forId }
  }

  const add = (job: Job): Promise<Change[] | undefined> => {
    setWaiting((n) => n + 1)
    const run = line.current
      .then(() => save(job))
      .catch(() => void toast('Not saved.'))
      .then((rows) => {
        if (!rows) setFailed((f) => [...f, job])
        return rows ?? undefined
      })
      .finally(() => setWaiting((n) => n - 1))
    line.current = run
    return run
  }

  const save = async (job: Job): Promise<Change[] | undefined> => {
    if (!who) return
    let to = job.to
    if (job.fresh) {
      if (!job.fresh.review) {
        const made = await createReview({ group_id: group.id, title: job.fresh.title, source: job.fresh.source })
        if (made.error) return void toast(made.error)
        job.fresh.review = made.data!
        putRows('change_reviews', [made.data!])
        // Unless another review was picked meanwhile.
        if (fresh.current === job.fresh) {
          setTarget(made.data!.id)
          setTitle('')
        }
      }
      to = job.fresh.review
    }
    const res = await addChanges(group, to?.id ?? null, job.lines, who, { quiet: true })
    if (res.error) return void toast(res.error)
    let rows = res.data!
    if (job.forId) {
      const given = await Promise.all(rows.map((c) => updateChange(c.id, { assignee_id: job.forId })))
      const wrong = given.find((g) => g.error)
      if (wrong) toast(wrong.error!)
      rows = rows.map((c, i) => given[i].data ?? c)
      if (rows[0].assignee_id) void tellAssignee(rows.length > 1 ? { ...rows[0], text: `${rows[0].text}, and ${rows.length - 1} more` } : rows[0], group, who)
    }
    putRows('changes', rows)
    added.current = { n: added.current.n + rows.length, group, from: to?.title }
    clearTimeout(timer.current)
    timer.current = setTimeout(tell, 60_000)
    // Pictures go up on their own, so they don't hold the next line.
    if (job.pics.length) void addPictures(rows[0], job.pics)
    return rows
  }

  const addPictures = async (c: Change, pics: Shot[]) => {
    const paths: string[] = []
    for (const s of pics) {
      const up = await shrink(s.file, 1600).then((b) => uploadChangePhoto(group.id, b)).catch(() => ({ error: "That picture couldn't be read", path: undefined }))
      if (up.path) paths.push(up.path)
      else toast(up.error ?? "The picture didn't upload")
      URL.revokeObjectURL(s.url)
    }
    const saved = paths.length ? await updateChange(c.id, { photos: paths }) : null
    if (saved?.data) putRows('changes', [saved.data])
    else if (saved?.error) toast(saved.error)
  }

  const submit = () => {
    const typed = text.trim()
    field.current?.focus()
    if (!typed) return toast(shots.length ? 'Type what to change next to the picture' : 'Type the change first, like Plate 3001 from 5 mm to 3')
    // The line clears at once, so the next one can be typed while this one saves.
    setText('')
    setShots([])
    void add(jobFor([typed], shots))
  }

  const letGo = (job: Job) => {
    job.pics.forEach((p) => URL.revokeObjectURL(p.url))
    setFailed((f) => f.filter((j) => j !== job))
  }

  const addShots = (files: File[]) => {
    const pics = files.filter((f) => f.type.startsWith('image/'))
    const room = CHANGE_PHOTOS_MAX - shots.length
    if (pics.length > room) toast(`A change takes ${CHANGE_PHOTOS_MAX} photos at most`)
    setShots((x) => [...x, ...pics.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))])
    field.current?.focus()
  }

  const paste = async (e: ClipboardEvent<HTMLInputElement>) => {
    const pics = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    if (pics.length) {
      e.preventDefault()
      return addShots(pics)
    }
    const raw = e.clipboardData.getData('text')
    if (!/\n/.test(raw.trim())) return
    e.preventDefault()
    const lines = splitLines(raw)
    if (!lines.length) return
    // What was typed before the paste stays in the box.
    const made = await add(jobFor(lines))
    if (!made) return
    toast(`${count(made.length, 'change')} added`, {
      undo: async () => {
        for (const c of made) {
          applyRow('changes', 'delete', c)
          await deleteChange(c)
        }
        added.current.n = Math.max(0, added.current.n - made.length)
      },
    })
  }

  return (
    <form
      className="chg-new"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {target === NEW && (
        <div className="chg-new__review">
          <input className="field" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name it, like CDR with Omer" aria-label="Review name" />
          <Select label="Where it comes from" value={source} onChange={(v) => setSource(v as ReviewSource)} options={SOURCES} />
        </div>
      )}
      <div className="chg-new__box">
        <input
          ref={field}
          className="chg-new__field"
          dir="auto"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={paste}
          onKeyDown={(e) => e.key === 'Escape' && setText('')}
          placeholder="What needs to change?"
          aria-label={review ? `New change in ${review.title}` : `New change in ${group.name}`}
          enterKeyHint="next"
        />
        {part && (
          <p className="chg-new__part small">
            <Icon name={part.line ? 'check' : 'close'} size={14} />
            {part.line ? (
              <>
                <b className="num">{part.no}</b> {part.line}
              </>
            ) : (
              <>
                No part <b className="num">{part.no}</b> in {group.name}
              </>
            )}
          </p>
        )}
        {shots.length > 0 && (
          <div className="chg-new__shots">
            {shots.map((x) => (
              <span key={x.url} className="cal-note__photo">
                <img src={x.url} alt="" />
                <button
                  type="button"
                  className="cal-note__unphoto"
                  aria-label="Remove picture"
                  onClick={() => {
                    URL.revokeObjectURL(x.url)
                    setShots((l) => l.filter((y) => y !== x))
                  }}
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="chg-new__bar">
          <Select
            className="field--inline"
            label="Which review it goes under"
            value={target}
            onChange={setTarget}
            options={[...reviews.map((r) => ({ value: r.id, label: r.title })), { value: '', label: 'No review' }, { value: NEW, label: 'New review' }]}
          />
          <Select
            className="field--inline"
            label="Who does it"
            value={forId}
            onChange={setForId}
            options={[{ value: '', label: group.lead_id ? `For the lead, ${firstName(nameOf(group.lead_id)) || 'someone'}` : 'For anyone' }, ...people.filter((p) => !p.banned && !p.shared).map((p) => ({ value: p.id, label: `For ${p.name}` }))]}
          />
          <label className="icon-btn chg-new__pic" title="Add a picture">
            <Icon name="camera" size={18} />
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              aria-label="Add a picture"
              onChange={(e) => {
                addShots([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
          </label>
          <button type="submit" className="q-btn q-btn--main">
            {waiting > 0 ? 'Adding…' : 'Add'}
          </button>
        </div>
      </div>
      {failed.length > 0 && (
        <ul className="chg-list">
          {failed.map((job) => (
            <li key={job.key} className="chg chg-new__failed">
              <span className="chg__text" dir="auto">
                {job.lines.join(', ')}
              </span>
              <span className="tag tag--warn">Not saved yet</span>
              <button
                type="button"
                className="q-btn q-btn--small"
                onClick={() => {
                  setFailed((f) => f.filter((j) => j !== job))
                  void add(job)
                }}
              >
                Try again
              </button>
              <button type="button" className="icon-btn" aria-label="Delete" onClick={() => letGo(job)}>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

/** A thin bar: how much of it is done. */
function Progress({ done, all }: { done: number; all: number }) {
  return (
    <span className="chg-bar" aria-hidden="true">
      <span style={{ transform: `scaleX(${all ? done / all : 0})` }} />
    </span>
  )
}

// ---------- A review: heading, its changes, done folded ----------

function ReviewBlock({
  review,
  changes,
  cal,
  openId,
  onOpen,
  onAdd,
  folded,
  setFolded,
}: {
  review: ChangeReview
  changes: Change[]
  cal: Cal
  openId: string | null
  onOpen: (id: string | null) => void
  onAdd: () => void
  folded: boolean
  setFolded: (folded: boolean) => void
}) {
  const [editing, setEditing] = useState(false)
  const all = changes.length
  const done = changes.filter((c) => changeStatus(c, cal.tasks) === 'done').length
  const finished = all > 0 && done === all
  return (
    <section className="chg-review" data-done={finished || undefined}>
      <div className="chg-review__head">
        <button type="button" className="chg-review__fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>
          <Icon name={folded ? 'next' : 'down'} size={16} />
          <span className="chg-review__name">
            <span className="chg-review__title" dir="auto">
              {review.title}
            </span>
            <span className="soft small">
              {review.source ? `${sourceLabel(review.source)}, ` : ''}
              {dayLabel(review.held_on)}
            </span>
          </span>
        </button>
        <span className="small num chg-review__count">
          {finished ? 'All done' : all ? `${done} of ${all}` : 'Empty'}
          {all > 0 && !finished && <Progress done={done} all={all} />}
        </span>
        <button type="button" className="icon-btn" aria-label={`Add to ${review.title}`} title="Add a change here" onClick={onAdd}>
          <Icon name="plus" size={16} />
        </button>
        <button type="button" className="icon-btn" aria-label={`Edit ${review.title}`} title="Edit" onClick={() => setEditing((e) => !e)}>
          <Icon name="edit" size={15} />
        </button>
      </div>
      {editing && <ReviewEditor review={review} changes={changes} cal={cal} onClose={() => setEditing(false)} />}
      {!folded && <ChangeList changes={changes} cal={cal} openId={openId} onOpen={onOpen} />}
    </section>
  )
}

function ReviewEditor({ review, changes, cal, onClose }: { review: ChangeReview; changes: Change[]; cal: Cal; onClose: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState(review.title)
  const [day, setDay] = useState(review.held_on)
  const [source, setSource] = useState<ReviewSource | undefined>(review.source)
  const [confirm, setConfirm] = useState(false)
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      if (!title.trim()) return toast('Give the review a name')
      const res = await updateReview(review.id, { title: title.trim(), held_on: day || review.held_on, ...(source && source !== review.source ? { source } : {}) })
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
      {source && (
        <label className="chg-review__label">
          <span className="soft small">From</span>
          <Select label="Where it came from" value={source} onChange={(v) => setSource(v as ReviewSource)} options={SOURCES} />
        </label>
      )}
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
  const [openId, setOpenId] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [picked, setTarget] = useState<string | null>(null)
  const [folds, setFold] = useFolds()
  const field = useRef<HTMLInputElement>(null)

  const mine = cal.changes.filter((c) => c.group_id === group.id)
  const reviews = cal.reviews.filter((r) => r.group_id === group.id).sort(reviewOrder)
  const loose = mine.filter((c) => !reviews.some((r) => r.id === c.review_id)).sort(changeOrder)
  const done = mine.filter((c) => changeStatus(c, cal.tasks) === 'done').length
  // A new line goes to today's review when there is one, until someone picks another.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })
  const target = picked != null && (picked === '' || picked === NEW || reviews.some((r) => r.id === picked)) ? picked : (reviews.find((r) => r.held_on === today)?.id ?? '')

  return (
    <CadMarks changes={mine}>
      <section className="section chg-panel" id={`changes-${group.id}`}>
        <div className="chg-panel__head">
          <h2 className="section__title">Changes</h2>
          {mine.length > 0 && (
            <span className="chg-panel__sum num">
              {done === mine.length ? 'All done' : `${done} of ${mine.length} done`}
              <Progress done={done} all={mine.length} />
            </span>
          )}
          <span className="chg-panel__acts">
            {done < mine.length && (
              <button type="button" className="q-btn q-btn--small" onClick={() => setChecking(true)}>
                Check in Onshape
              </button>
            )}
            <Link to={`/calendar/changes/import?g=${group.id}`} className="q-btn q-btn--small">
              <Icon name="upload" size={16} /> Import meeting
            </Link>
          </span>
        </div>

        <Composer group={group} reviews={reviews} target={target} setTarget={setTarget} field={field} />

        {mine.length === 0 && reviews.length === 0 && (
          <p className="soft chg-panel__empty">Type each fix as the mentor goes over the CAD, like "Plate 3001 from 5 mm to 3". Enter saves it. You can paste a whole list or a screenshot too.</p>
        )}

        {reviews.map((r) => {
          const list = mine.filter((c) => c.review_id === r.id).sort(changeOrder)
          const allDone = list.length > 0 && list.every((c) => changeStatus(c, cal.tasks) === 'done')
          return (
            <ReviewBlock
              key={r.id}
              review={r}
              changes={list}
              cal={cal}
              openId={openId}
              onOpen={setOpenId}
              onAdd={() => {
                setTarget(r.id)
                setFold(r.id, true)
                field.current?.focus()
              }}
              folded={r.id in folds ? !folds[r.id] : allDone}
              setFolded={(f) => setFold(r.id, !f)}
            />
          )
        })}
        {loose.length > 0 && (
          <section className="chg-review">
            {reviews.length > 0 && <h3 className="chg-review__plain">On their own</h3>}
            <ChangeList changes={loose} cal={cal} openId={openId} onOpen={setOpenId} />
          </section>
        )}
      </section>
      <CheckSheet open={checking} onClose={() => setChecking(false)} where={group.name} />
    </CadMarks>
  )
}

/** Open changes, then the done ones behind a button. */
function ChangeList({ changes, cal, openId, onOpen }: { changes: Change[]; cal: Cal; openId: string | null; onOpen: (id: string | null) => void }) {
  const [doneOpen, setDoneOpen] = useState(false)
  const done = changes.filter((c) => changeStatus(c, cal.tasks) === 'done')
  const open = changes.filter((c) => !done.includes(c))
  const rows = (list: Change[]) => (
    <ul className="chg-list">
      {list.map((c) => (
        <ChangeRow key={c.id} change={c} cal={cal} open={openId === c.id} onOpen={onOpen} />
      ))}
    </ul>
  )
  return (
    <Glide order={[...open, null, ...done].map((c) => c?.id).join()}>
      {open.length > 0 && rows(open)}
      {done.length > 0 && (
        <>
          {doneOpen && rows(done)}
          <button type="button" className="cal-done-fold" aria-expanded={doneOpen} onClick={() => setDoneOpen((o) => !o)}>
            {doneOpen ? 'Hide done' : `${done.length} done`}
          </button>
        </>
      )}
    </Glide>
  )
}

/** The marks cover material, size and quantity. For the rest, a prompt for the person's own Claude. */
function CheckSheet({ open, onClose, where }: { open: boolean; onClose: () => void; where: string | null }) {
  const toast = useToast()
  const text = checkPrompt(where)
  return (
    <Sheet open={open} onClose={onClose} title="Check in Onshape">
      <div className="form">
        <p>Material, size and quantity are compared by themselves after every Onshape sync and STEP upload. For the rest, ask your own Claude. It needs the Steamhub connector and Claude in Chrome, signed in to Onshape.</p>
        <pre className="chg-prompt">{text}</pre>
        <button
          type="button"
          className="q-btn q-btn--main"
          onClick={() =>
            copyText(text).then((ok) => {
              if (!ok) return toast("Couldn't copy. Select the text and copy it.")
              toast('Copied. Paste it to Claude.')
              onClose()
            })
          }
        >
          <Icon name="copy" size={18} /> Copy for Claude
        </button>
      </div>
    </Sheet>
  )
}

// ---------- Short versions for Home, the subsystem page and mentors ----------

const HOME_ROWS = 6

/** Home: your open changes, and everyone's for CAD people. `?changes=1` opens the whole list. */
export function YourChanges() {
  const season = useCalSeason()
  const cal = useCal(season)
  const { userId } = useAuth()
  const { ids: cadIds } = useCadPeople()
  const [params] = useSearchParams()
  const asked = params.has('changes')
  const [every, setEvery] = useState<boolean | null>(null)
  const [more, setMore] = useState(asked)
  const [checking, setChecking] = useState(false)
  const box = useRef<HTMLElement>(null)
  const ready = !cal.loading
  useEffect(() => {
    if (asked && ready) box.current?.scrollIntoView({ block: 'start' })
  }, [asked, ready])
  if (!userId || cal.loading) return null
  const all = asked || cadIds.includes(userId)
  const open = openChangesOf(cal, cal.groups.map((g) => g.id))
  const mine = open.filter((c) => isMine(c, cal.groups, userId))
  if (!asked && !(all ? open : mine).length) return null
  const everyone = all && (every ?? !mine.length)
  const list = everyone ? open : mine
  return (
    <CadMarks changes={list}>
      <section className="section your-tasks" ref={box}>
        <div className="your-tasks__head">
          <h2 className="section__title">Changes</h2>
          {all ? (
            <div className="picks picks--seg" role="radiogroup" aria-label="Whose changes">
              <Indicator />
              <button type="button" role="radio" className="pick" aria-checked={!everyone} onClick={() => setEvery(false)}>
                Yours <span className="num">{mine.length}</span>
              </button>
              <button type="button" role="radio" className="pick" aria-checked={everyone} onClick={() => setEvery(true)}>
                Everyone <span className="num">{open.length}</span>
              </button>
            </div>
          ) : (
            <span className="soft num">{list.length} open</span>
          )}
        </div>
        {list.length > 0 ? (
          <Glide order={list.map((c) => c.id).join()}>
            <ul className="chg-list chg-list--short">
              {(more ? list : list.slice(0, HOME_ROWS)).map((c) => (
                <ChangeRow key={c.id} change={c} cal={cal} meta={from(c, cal)} />
              ))}
            </ul>
          </Glide>
        ) : (
          <p className="soft">{open.length ? 'None are yours.' : 'No open changes. Each subsystem has its own Changes on its page.'}</p>
        )}
        {list.length > 0 && (
          <div className="chg-panel__foot">
            {list.length > HOME_ROWS && (
              <button type="button" className="q-btn q-btn--small" onClick={() => setMore((m) => !m)}>
                {more ? 'Show less' : `Show all ${list.length}`}
              </button>
            )}
            <button type="button" className="q-btn q-btn--small" onClick={() => setChecking(true)}>
              Check in Onshape
            </button>
          </div>
        )}
      </section>
      <CheckSheet open={checking} onClose={() => setChecking(false)} where={null} />
    </CadMarks>
  )
}

/** Where a change came from: its group, then the review. */
const from = (c: Change, cal: Cal) => [cal.groups.find((g) => g.id === c.group_id)?.name, cal.reviews.find((r) => r.id === c.review_id)?.title].filter(Boolean).join(' · ') || undefined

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
              <Link to={changesPath(g.id)} className="row">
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
          <li key={c.id}>
            <bdi dir="auto">
              <ChangeText change={c} />
            </bdi>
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
    <CadMarks changes={list}>
    <section className="section">
      <h2 className="section__title">Changes</h2>
      <ul className="chg-list chg-list--short">
        {list.map((c) => (
          <ChangeRow key={c.id} change={c} cal={cal} meta={from(c, cal)} />
        ))}
      </ul>
    </section>
    </CadMarks>
  )
}
