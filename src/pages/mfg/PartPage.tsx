import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { SolidView, openSolid } from '../../components/Solid'
import { Gone } from '../../components/Gone'
import { Icon } from '../../components/Icon'
import { PartStatusTag, UrgentTag } from '../../components/mfg'
import { PartStock } from '../../components/PartStock'
import { PartSteps } from '../../components/PartSteps'
import { editReservation } from '../../lib/actions'
import { useFinish } from '../../components/FinishPart'
import { useStore } from '../../lib/store'
import { Copy, LoadError, Sheet, useBusy, useToast } from '../../components/ui'
import { useAuth, useWho } from '../../lib/auth'
import { useClaimAs, usePickPerson } from '../../components/WhoPicker'
import { usePlateAsk } from '../../components/PlateAsk'
import { knownPart } from '../../lib/useMfg'
import { NOTE, useNames, useTaskRules } from '../../lib/useTasks'
import { useNote } from '../../components/NoteSheet'
import { aiFor, attachDxf, canDraw, canDxf, claudeDraws, partDrawing, saveDxf, savePdf, saveStep, setOwnDxf, type AiDrawing, type Ctx } from '../../lib/drawing'
import { changeDrawing, drawPart } from '../../lib/claude'
import { useMyClaude } from '../../lib/drawJobs'
import { DrawComments } from '../../components/ClaudeDrawings'
import {
  ago,
  answerAsk,
  askFirst,
  assignParts,
  claimPart,
  partRequests,
  rejectPart,
  giveBack,
  unassignParts,
  logPart,
  MACHINES,
  partName,
  partNo,
  releaseParts,
  setStatus,
  sizeText,
  restoreParts,
  stockLength,
  takeBackParts,
  undoGiveBack,
  undoHandOut,
  updatePart,
  type Machine,
  type Part,
  type PartRequest,
  type PartStatus,
  type Robot,
  type Subsystem,
} from '../../lib/mfg'
import { massText } from '../../lib/onshape'
import { supabase } from '../../lib/supabase'
import { Select } from '../../components/Select'
import { MaterialPicker } from '../../components/MaterialPicker'
import { PartChanges } from '../../components/Changes'
import { useReleaseGuard } from '../../components/ReleaseGuard'
import { Indicator } from '../../components/Indicator'

// One part: its drawing, one main action for where it stands, the files, and its history.

/**
 * Saves a second after typing stops, and when the field is left, so a note survives swiping back.
 * Someone else's saved note replaces it only while this person isn't typing.
 */
function NotesField({ value, placeholder, onSave }: { value: string; placeholder: string; onSave: (v: string) => Promise<unknown> }) {
  const [text, setText] = useState(value)
  const typing = useRef(false)
  const timer = useRef(0)
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
    if (!typing.current) setText(value)
  }, [value])
  const pending = useRef(value)
  const save = useRef(onSave)
  save.current = onSave
  const flush = (v: string) => {
    window.clearTimeout(timer.current)
    typing.current = false
    if (v !== latest.current) {
      latest.current = v
      save.current(v)
    }
  }
  // Leaving the page mid-sentence still saves.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      if (typing.current && pending.current !== latest.current) save.current(pending.current)
    },
    [],
  )
  return (
    <label className="ctl">
      <span className="ctl__name">Notes</span>
      <textarea
        className="field part__notes"
        rows={3}
        value={text ?? ''}
        placeholder={placeholder}
        onChange={(e) => {
          const v = e.target.value
          setText(v)
          pending.current = v
          typing.current = true
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => flush(v), 1000)
        }}
        onBlur={(e) => flush(e.target.value)}
      />
    </label>
  )
}

interface Event {
  id: number
  action: string
  by_name: string | null
  at: string
  details: Record<string, unknown> | null
}

const WORDS: Record<string, string> = {
  added: 'Added from STEP',
  changed: 'Changed in CAD',
  cancelled: 'Cancelled',
  released: 'Released to the workshop',
  claimed: 'Started making it',
  status_todo: 'Back to to do',
  status_doing: 'In progress',
  status_done: 'Done',
  clearance: 'Made, waiting for clearance',
  cleared: 'Cleared after a CAD change',
  status_missing: 'Marked missing',
  urgent: 'Marked urgent',
  not_urgent: 'No longer urgent',
  remake: 'Remake after a CAD change',
  rejected: 'Rejected by the workshop',
  asked: 'Asked before starting',
  ask_approved: 'Go ahead',
  ask_denied: 'Make it as drawn',
  keep: 'Kept after a CAD change',
  cad_changed: 'Changed in Onshape',
  edited: 'Edited',
  drawing_changed: 'Drawing changed',
  dxf_attached: 'DXF attached by hand',
  dxf_removed: 'Back to the DXF from the STEP',
  assigned: 'Handed out',
  unassigned: 'Unassigned',
  gave_back: 'Given back',
  moved_top: 'Moved to the top of the list',
  taken_back: 'Taken back to design',
  undone: 'Undone',
  stock_linked: 'Matched with reserved stock',
  note: 'Note',
}

const REQUEST_WORD: Record<PartRequest['kind'], string> = { ask: 'Asked first', done_note: 'Made differently', reject: 'Rejected' }

export default function PartPage() {
  const { id = '' } = useParams()
  const who = useWho()
  const toast = useToast()
  const { guard, guardSheet } = useReleaseGuard()
  const [known] = useState(() => knownPart(id))
  const [part, setPart] = useState<Part | null>(known?.part ?? null)
  const [ctx, setCtx] = useState<(Ctx & { robot: Robot; sub: Subsystem }) | null>(known)
  const [missing, setMissing] = useState(false)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [events, setEvents] = useState<Event[]>([])
  const [svg, setSvg] = useState<string | null>(null)
  const [drawErr, setDrawErr] = useState<string | null>(null)
  // Claude drawings (CATALOG.md phase G): Claude's layout of the engine's dimensions, or the engine's own.
  const [engineView, setEngineView] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const { on: hasClaude } = useMyClaude()
  const [busy, setBusy] = useState<string | null>(null)
  const busyRef = useRef(false)
  const { finish, sheet: finishSheet } = useFinish()
  const [editing, setEditing] = useState(false)
  const { pick: pickMaker, picker } = useClaimAs()
  const plateAsk = usePlateAsk()
  const { ask, sheet: personSheet } = usePickPerson()
  const rules = useTaskRules()
  const nameOf = useNames()
  const shared = !!useAuth().profile?.shared

  useEffect(() => {
    supabase
      .from('parts')
      .select('*, sub:subsystems(*, robot:robots(*))')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return setLoadErr(error.message)
        if (!data) return setMissing(true)
        const { sub, ...p } = data as Part & { sub: Subsystem & { robot: Robot } }
        const { robot, ...s } = sub
        setPart(p)
        setCtx({ robot, sub: s })
      })
    const channel = supabase
      .channel(`part-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'parts', filter: `id=eq.${id}` }, (msg) => setPart((cur) => (cur ? { ...cur, ...(msg.new as Part) } : cur)))
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [id])

  // Questions and notes. Every pushback action also changes the part, so updated_at reloads them.
  const [requests, setRequests] = useState<PartRequest[]>([])
  useEffect(() => {
    partRequests(id).then(setRequests)
  }, [id, part?.updated_at])
  const { write, sheet: noteSheet } = useNote()
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    supabase
      .from('part_events')
      .select('id, action, by_name, at, details')
      .eq('part_id', id)
      .order('at', { ascending: false })
      .limit(30)
      .then(({ data }) => setEvents((data as Event[]) ?? []))
  }, [id, part?.updated_at])

  // The drawing redraws when anything on its title block changes.
  const ai = part ? aiFor(part) : null
  const drawKey = part && ctx ? [part.geometry_path, part.name, part.shown_name, part.material, part.qty, part.maker_name, part.machine, part.drawn_by, part.revision, ai?.at, engineView].join('|') : ''
  useEffect(() => {
    if (!part || !ctx || !canDraw(part)) return
    let stop = false
    setDrawErr(null)
    partDrawing(part, ctx, { engine: engineView })
      .then((d) => !stop && setSvg(d.svg))
      .catch((e) => !stop && setDrawErr(e instanceof Error ? e.message : String(e)))
    return () => {
      stop = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey])

  if ((!part || !ctx) && missing && !loadErr)
    return (
      <Gone to="/manufacturing" label="Workshop list">
        This part was deleted.
      </Gone>
    )
  if (!part || !ctx) return <div className="page page--narrow">{loadErr ? <LoadError /> : <p className="soft">Loading</p>}</div>

  const askClaude = async () => {
    if (drawing) return
    setDrawing(true)
    const res = await drawPart(part, ctx)
    setDrawing(false)
    if (res.error) return toast(res.error)
    setEngineView(false)
    setPart({ ...part, ai_drawing: res.data!.choice })
  }

  /** With `said`, the toast offers Undo, which puts back exactly the fields that changed. */
  const save = async (patch: Partial<Part>, action?: string, details?: Record<string, unknown>, said?: string) => {
    const res = await updatePart(part.id, patch)
    if (res.error) {
      toast(res.error)
      return false
    }
    setPart(res.data!)
    if (said && who) toast(said, { undo: undoFields(part, Object.keys(patch) as (keyof Part)[]) })
    if (action && who) await logPart(part.id, action, who, details)
    return true
  }
  const undoFields = (before: Part, keys: (keyof Part)[]) => () => act(() => restoreParts([before], keys, who!), 'Back as it was')

  /** Runs one action at a time; a second tap while saving does nothing. The saved part (or true) when it saved. */
  const act = async (fn: () => Promise<{ data?: Part | Part[]; error?: string }>, msg: string, undo?: (after: Part) => Promise<{ data?: Part[]; error?: string }>): Promise<Part | boolean> => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy('saving')
    try {
      const res = await fn()
      if (res.error) {
        toast(res.error)
        return false
      }
      const row = Array.isArray(res.data) ? res.data[0] : res.data
      if (row) setPart(row)
      toast(msg, undo && row ? { undo: () => act(() => undo(row), 'Back as it was') } : undefined)
      return row ?? true
    } finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  const file = async (what: 'pdf' | 'dxf' | 'step') => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(what)
    try {
      if (what === 'pdf') await savePdf([part], ctx)
      if (what === 'dxf') await saveDxf([part], ctx)
      if (what === 'step') await saveStep(part)
    } catch (e) {
      toast(`Couldn't make the file: ${e instanceof Error ? e.message : e}`)
    }
    busyRef.current = false
    setBusy(null)
  }

  // A DXF attached by hand wins over the one made from the STEP, everywhere a DXF is made.
  const ownDxf = async (f: File | undefined) => {
    if (!f || busyRef.current) return
    if (!who) return toast('Sign in to attach a DXF.')
    busyRef.current = true
    setBusy('attach')
    const before = part.own_dxf_path ?? null
    const res = await attachDxf(part, f, who)
    busyRef.current = false
    setBusy(null)
    if (res.error || !res.data) return toast(res.error ?? 'Attaching failed')
    setPart(res.data)
    toast(`${f.name} attached. The DXF, CNC Home and Nest parts use it now.`, {
      undo: async () => {
        const r = await setOwnDxf(res.data!, before, who)
        if (r.data) setPart(r.data)
        else if (r.error) toast(r.error)
      },
    })
  }
  const dropOwnDxf = async () => {
    if (!who || !part.own_dxf_path || busyRef.current) return
    const before = part.own_dxf_path
    const res = await setOwnDxf(part, null, who)
    if (res.error || !res.data) return toast(res.error ?? 'Saving failed')
    setPart(res.data)
    toast(canDraw(part) ? 'Back to the DXF made from the STEP.' : 'Attached DXF removed.', {
      undo: async () => {
        const r = await setOwnDxf(res.data!, before, who)
        if (r.data) setPart(r.data)
      },
    })
  }

  const bought = part.machine === 'Bought'
  const status = async (s: PartStatus, msg: string) => {
    if (!who) return
    if (s === 'done' && !bought) {
      if (busyRef.current) return
      busyRef.current = true
      const saved = await finish(part, setPart)
      busyRef.current = false
      if (saved) plateAsk.after(saved, setPart)
      return
    }
    let shelf: string | undefined
    const ok = await act(async () => {
      const r = await setStatus(part, s, who)
      shelf = r.shelf
      return r
    }, msg)
    if (!ok) return
    if (shelf) toast(shelf)
  }

  // On the shared workshop PC this first asks who's making it.
  const claim = async () => {
    if (!who) return
    // A lead starting someone else's part starts it for them.
    const maker = part.assignee_id && part.assignee_id !== who.userId && !shared ? { id: part.assignee_id, name: nameOf(part.assignee_id) } : await pickMaker(part)
    if (maker === null) return
    // CNC: which plate goes on the machine, checked before cutting. Closing it doesn't start.
    const plate = await plateAsk.choose(part)
    if (plate === null) return
    const ok = await act(() => claimPart(part, who, maker), maker ? `Started by ${maker.name.split(' ')[0]}` : 'It’s yours')
    if (typeof ok === 'object') await plateAsk.link(ok, plate, setPart)
  }

  let main: { label: string; run: () => void } | null = null
  const others: { label: string; run: () => void }[] = []
  if (part.status === 'cancelled') main = null
  else if (bought) {
    if (part.status !== 'done') main = { label: 'Got it', run: () => status('done', 'Marked as collected') }
    if (part.status !== 'missing') others.push({ label: 'Missing', run: () => status('missing', 'Marked missing') })
    if (part.status !== 'todo') others.push({ label: 'Still needed', run: () => status('todo', 'Back to needed') })
  } else if (!part.released_at) {
    main = { label: 'Release to the workshop', run: () => who && guard([part], () => act(() => releaseParts([part], who), 'Released')) }
  } else if (!rules.canWork(part)) {
    // Someone else's part: it's theirs to start and finish (WORKSHOP_TASKS.md).
    main = null
  } else if (part.status === 'todo') {
    main = { label: part.assignee_id && part.assignee_id !== who?.userId && !shared ? `Start for ${nameOf(part.assignee_id).split(' ')[0]}` : "I'll make it", run: claim }
    others.push({ label: 'Done', run: () => status('done', 'Done') })
  } else if (part.clearance_at) {
    // Made; the CAD lead decides below.
    main = null
  } else if (part.status === 'doing') {
    main = { label: 'Done', run: () => status('done', 'Done') }
    if (who && !part.assignee_id && (part.maker_id !== who.userId || shared)) others.push({ label: "I'll make it instead", run: claim })
    others.push({ label: 'Back to to do', run: () => save({ status: 'todo', maker_id: null, maker_name: null }, 'status_todo', undefined, 'Back to to do') })
  } else if (part.status === 'done') {
    others.push({ label: 'Not done yet', run: () => status('doing', 'Back in progress') })
  }
  // Pushback: ask before starting, finish with a note, or (the lead) send it back to design.
  const pushback = async (kind: 'ask' | 'doneNote' | 'reject') => {
    if (!who) return
    const by = kind === 'ask' ? await pickMaker(part) : undefined
    if (by === null) return
    const note = await write(NOTE[kind](part))
    if (!note) return
    if (kind === 'ask') act(() => askFirst(part, note, who, by), 'Question sent. You get a notification with the answer.')
    if (kind === 'doneNote') {
      const saved = await finish(part, setPart, note)
      if (saved) plateAsk.after(saved, setPart)
    }
    if (kind === 'reject') act(() => rejectPart(part, note, who), 'Sent back to design')
  }
  if (part.released_at && !bought && rules.canWork(part) && part.status === 'todo') others.push({ label: 'Ask first…', run: () => pushback('ask') })
  if (part.released_at && !bought && rules.canWork(part) && part.status === 'doing' && !part.clearance_at) others.push({ label: 'Done, with a note…', run: () => pushback('doneNote') })
  if (part.released_at && !bought && rules.canAssign && part.status === 'todo') others.push({ label: 'Reject…', run: () => pushback('reject') })
  // Released too early, or by mistake: off the workshop's list until it's released again.
  if (part.released_at && !bought && part.status === 'todo')
    others.push({
      label: 'Take back',
      run: () => who && act(() => takeBackParts([part], who), 'Taken back. It’s in design again.', () => restoreParts([part], ['released_at'], who)),
    })
  // Who answers a question: leads, whoever released it, the subsystem lead.
  const canAnswer = rules.canAssign || (!!who && (who.userId === part.released_by || who.userId === ctx.sub.lead_id))
  const open = requests.filter((r) => r.status === 'open')
  const reply = (r: PartRequest, ok: boolean) =>
    who &&
    act(async () => {
      const res = await answerAsk(part, r, ok, answer.trim(), who)
      if (!res.error) setAnswer('')
      return res
    }, ok ? 'Told them to go ahead' : 'Told them to make it as drawn')

  // Handing out: the lead gives, takes away; the person it's assigned to can give it back.
  const handable = !bought && !!part.released_at && !part.clearance_at && (part.status === 'todo' || part.status === 'doing')
  if (handable && rules.canAssign) {
    others.push({
      label: part.assignee_id ? 'Give to someone else' : 'Give to someone',
      run: async () => {
        if (!who) return
        const person = await ask(`Who makes ${part.part_no}?`)
        if (person) act(() => assignParts([part], person, who), `${part.part_no} is ${person.name.split(' ')[0]}'s`, (after) => undoHandOut([part], [after], who))
      },
    })
    if (part.assignee_id) others.push({ label: 'Unassign', run: () => who && act(() => unassignParts([part], who), 'Unassigned', (after) => undoHandOut([part], [after], who)) })
  } else if (handable && rules.canGiveBack(part)) {
    others.push({ label: 'Give back', run: () => who && act(() => giveBack(part, who), 'Given back to the workshop lead', () => undoGiveBack([part], who)) })
  }

  return (
    <div className="page part">
      <PartSteps partId={part.id} subId={part.subsystem_id} />
      <div className="part__head">
        <div className="part__title">
          <h1 className="piece__id num">
            <Copy value={partNo(part)} />
          </h1>
          <p className="part__name">
            {partName(part)}{' '}
            <button type="button" className="icon-btn part__edit" aria-label="Change the name or quantity" onClick={() => setEditing(true)}>
              <Icon name="edit" size={16} />
            </button>
          </p>
          <p className="part__tags">
            <PartStatusTag part={part} />
            {part.urgent && part.status !== 'done' && <UrgentTag />}
            <span className="tag">{part.machine}</span>
            <span className="soft num">×{part.qty}</span>
          </p>
        </div>
        <div className="piece__actions part__actions">
          {main && (
            <button type="button" className="q-btn q-btn--main q-btn--big" onClick={main.run}>
              {main.label}
            </button>
          )}
          {others.map((o) => (
            <button key={o.label} type="button" className="q-btn" onClick={o.run}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {part.rejected_note && !part.released_at && (
        <div className="mfg-note mfg-note--bad">
          <p>
            <strong>Rejected by {nameOf(part.rejected_by) || 'the workshop'}</strong>
            {part.rejected_at ? `, ${ago(part.rejected_at)}` : ''}: {part.rejected_note}
          </p>
          <p className="small">Fix it, then release it again. That clears this note.</p>
        </div>
      )}

      {part.made_differently && part.status === 'done' && (
        <p className="mfg-note mfg-note--warn">
          <strong>Made differently:</strong> {part.made_differently}
        </p>
      )}

      {open.map((r) => (
        <div key={r.id} className="preq">
          <p className="preq__head">
            <span className="tag tag--warn">Waiting for an answer</span>
            <strong>{r.by_name}</strong>
            <span className="soft small">asked {ago(r.created_at)}</span>
          </p>
          <p dir="auto">{r.note}</p>
          {canAnswer ? (
            <div className="preq__form">
              <input className="field" dir="auto" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Add a note (optional)" aria-label="Your answer" />
              <div className="preq__acts">
                <button type="button" className="q-btn q-btn--main" onClick={() => reply(r, true)}>
                  Go ahead
                </button>
                <button type="button" className="q-btn" onClick={() => reply(r, false)}>
                  No, make it as drawn
                </button>
              </div>
            </div>
          ) : (
            <p className="soft small">Whoever released it, the subsystem lead or the workshop lead answers. You get a notification.</p>
          )}
        </div>
      ))}

      {part.status === 'cancelled' && <p className="mfg-note mfg-note--bad">Cancelled: this part is no longer in the CAD. If it comes back in a new STEP, it returns here with the same number.</p>}

      {part.clearance_at && (
        <div className="mfg-note mfg-note--warn">
          <p>
            <strong>Made, and waiting for clearance.</strong> The CAD changed while it was being made{part.cad_change ? `: ${part.cad_change}` : ''}. Compare the made part with the drawing below, revision {part.revision ?? 1}.
          </p>
          {canAnswer ? (
            <div className="page__actions">
              <button type="button" className="q-btn q-btn--main" onClick={() => save({ changed: false, cad_changed_at: null, cad_change: null, cad_print: part.cad_print ? { base: part.cad_print.seen, seen: part.cad_print.seen } : null }, 'cleared')}>
                It's fine, mark it done
              </button>
              <button type="button" className="q-btn" onClick={() => save({ changed: false, status: 'todo', maker_id: null, maker_name: null }, 'remake')}>
                Make it again
              </button>
            </div>
          ) : (
            <p className="soft small">The subsystem lead, whoever released it, or the workshop lead decides. They got a notification.</p>
          )}
        </div>
      )}

      {part.cad_changed_at && !part.clearance_at && (
        <div className="mfg-note mfg-note--bad">
          <p>
            <strong>Changed in Onshape after it was released, {ago(part.cad_changed_at)}.</strong> Compared with the released part, {part.cad_change}.
          </p>
          <p className="small">{part.status === 'done' ? 'The made one may not fit.' : 'Nobody can start it until this is settled.'} Upload the new STEP, or say it doesn't matter for this part.</p>
          {canAnswer && (
            <div className="page__actions">
              {part.status === 'done' && (
                <button type="button" className="q-btn" onClick={() => save({ status: 'todo' }, 'remake')}>
                  Remake
                </button>
              )}
              <button type="button" className="q-btn" onClick={() => save({ cad_changed_at: null, cad_change: null, cad_print: part.cad_print ? { base: part.cad_print.seen, seen: part.cad_print.seen } : null }, 'keep')}>
                The drawing is still right
              </button>
            </div>
          )}
        </div>
      )}

      {part.changed && !part.clearance_at && (
        <div className="mfg-note mfg-note--warn">
          <p>
            <strong>Changed in CAD after it was released.</strong> Check the drawing before making it. The subsystem lead decides whether made ones need remaking.
          </p>
          <div className="page__actions">
            <button type="button" className="q-btn" onClick={() => save({ changed: false, status: part.status === 'done' ? 'todo' : part.status }, 'remake')}>
              Remake
            </button>
            <button type="button" className="q-btn" onClick={() => save({ changed: false }, 'keep')}>
              Keep as is
            </button>
          </div>
        </div>
      )}

      <div className="part__grid">
        {/* Beside the drawing, or in its place when there is none */}
        {part.geometry_path && canDraw(part) && <SolidView part={{ ...part, name: partName(part) }} className="part__solid" onExpand={() => openSolid(part)} />}
        <div className="part__drawing">
          {canDraw(part) && ((claudeDraws(part.machine) && !hasClaude) || ai) && (
            <div className="part__claude">
              {ai ? (
                <>
                  <div className="picks picks--seg" role="radiogroup" aria-label="Which drawing">
                    <Indicator />
                    <button type="button" role="radio" className="pick" aria-checked={!engineView} onClick={() => setEngineView(false)}>
                      {ai.free ? 'Drawn by Claude' : ai.edits?.length ? 'Changed' : "Claude's layout"}
                    </button>
                    <button type="button" role="radio" className="pick" aria-checked={engineView} onClick={() => setEngineView(true)}>
                      Engine's
                    </button>
                  </div>
                  {!engineView && ai.why && <span className="soft small">{ai.why}</span>}
                </>
              ) : (
                <span className="soft small">Claude can lay out this drawing's dimensions: fewer, no repeats, nothing on top of each other.</span>
              )}
              {claudeDraws(part.machine) && !hasClaude && (
                <button type="button" className="q-btn q-btn--small" disabled={drawing} onClick={askClaude}>
                  {drawing ? 'Claude is laying it out' : ai ? 'Again' : 'Claude drawing'}
                </button>
              )}
            </div>
          )}
          {canDraw(part) ? (
            svg ? (
              <>
                <div className="paper" dangerouslySetInnerHTML={{ __html: svg }} />
                {part.status !== 'cancelled' && hasClaude && <DrawComments part={part} />}
                {part.status !== 'cancelled' && !hasClaude && (
                  <ChangeDrawing
                    part={part}
                    ctx={ctx}
                    onChange={(choice, request) => {
                      setEngineView(false)
                      setPart((cur) => (cur && cur.id === part.id ? { ...cur, ai_drawing: choice } : cur))
                      if (who && request) logPart(part.id, 'drawing_changed', who, { request })
                    }}
                  />
                )}
              </>
            ) : (
              <div className="paper paper--empty soft">{drawErr ? `Couldn't draw this part: ${drawErr}` : 'Drawing'}</div>
            )
          ) : part.geometry_path ? (
            <>
              <SolidView part={{ ...part, name: partName(part) }} className="part__solid part__solid--alone" onExpand={() => openSolid(part)} />
              <p className="soft small">{bought ? 'Bought part, no drawing.' : '3D printed from the STEP file, no drawing.'}</p>
            </>
          ) : (
            <div className="paper paper--empty soft">
              {bought ? 'Bought part, no drawing.' : part.machine === '3D print' ? '3D printed from the STEP file, no drawing.' : part.bad ? 'The geometry of this part could not be read from the STEP.' : 'No geometry saved for this part. Drop the STEP again on the subsystem page.'}
            </div>
          )}
          <div className="page__actions">
            {canDraw(part) && (
              <button type="button" className="q-btn" onClick={() => file('pdf')}>
                <Icon name="download" size={18} /> {busy === 'pdf' ? 'Drawing' : 'Drawing PDF'}
              </button>
            )}
            {canDxf(part) && (
              <button type="button" className="q-btn" onClick={() => file('dxf')}>
                <Icon name="download" size={18} /> {part.own_dxf_path ? 'Attached DXF' : 'DXF'}
              </button>
            )}
            {part.machine === 'CNC' && part.status !== 'cancelled' && (
              <label className="q-btn part__attach">
                <input type="file" accept=".dxf" hidden onChange={(e) => (ownDxf(e.target.files?.[0]), (e.target.value = ''))} />
                <Icon name="upload" size={18} /> {busy === 'attach' ? 'Attaching' : part.own_dxf_path ? 'Replace the DXF' : 'Attach a DXF'}
              </label>
            )}
            {part.own_dxf_path && (
              <button type="button" className="q-btn" onClick={dropOwnDxf}>
                {canDraw(part) ? 'Use the DXF from the STEP' : 'Remove the DXF'}
              </button>
            )}
            {part.step_path && (
              <button type="button" className="q-btn" onClick={() => file('step')}>
                <Icon name="download" size={18} /> STEP for printing
              </button>
            )}
          </div>
          {part.own_dxf_path && <p className="soft small">The DXF was attached by hand. Downloads, CNC Home and Nest parts use it instead of the one made from the STEP.</p>}
        </div>

        <div className="part__side">
          <PartStock part={part} sub={ctx.sub} onPart={setPart} />
          <dl className="facts num">
            <dt>Subsystem</dt>
            <dd>
              <Link to={`/manufacturing/s/${ctx.sub.id}`}>
                {ctx.sub.number} {ctx.sub.name}
              </Link>
              <span className="soft"> · {ctx.robot.name}</span>
            </dd>
            {!bought && part.released_at && part.revision != null && (
              <>
                <dt>Drawing revision</dt>
                <dd>{part.revision}</dd>
              </>
            )}
            <dt>Machine</dt>
            <dd>
              <Select className="field--inline" label="Machine" value={part.machine} onChange={(v) => save({ machine: v as Machine }, 'edited', { machine: v }, `Machine is ${v}`)} options={MACHINES.map((m) => ({ value: m, label: m }))} />
            </dd>
            {!bought && (
              <>
                <dt>Material</dt>
                <dd>
                  <MaterialPicker className="field--inline" value={part.material} onPick={(v) => save({ material: v, material_by: 'person' }, 'edited', { material: v }, `Material is ${v}`)} />
                  {part.material_by === 'onshape' && <span className="soft small"> from Onshape</span>}
                </dd>
              </>
            )}
            {part.os_mass_g != null && part.machine !== '3D print' && (
              <>
                <dt>CAD weight</dt>
                <dd>
                  {massText(part.os_mass_g)}
                  {part.qty > 1 && <span className="soft"> each</span>}
                </dd>
              </>
            )}
            {part.os_href && (
              <>
                <dt>Onshape</dt>
                <dd>
                  <a href={part.os_href} target="_blank" rel="noreferrer">
                    Open in Onshape
                  </a>
                </dd>
              </>
            )}
            <dt>Size</dt>
            <dd>{sizeText(part.size)} mm</dd>
            <dt>Quantity</dt>
            <dd>
              {part.qty}
              {part.cad_qty != null && part.cad_qty !== part.qty && <span className="soft"> · {part.cad_qty} in the CAD</span>}
            </dd>
            {!bought && part.released_at && part.status !== 'cancelled' && (
              <>
                <dt>Assigned to</dt>
                <dd>{part.assignee_id ? nameOf(part.assignee_id) : <span className="soft">Nobody yet</span>}</dd>
              </>
            )}
            {part.maker_name && (
              <>
                <dt>{bought ? 'Collected by' : 'Made by'}</dt>
                <dd>{part.maker_name}</dd>
              </>
            )}
            {part.drawn_by && (
              <>
                <dt>Uploaded by</dt>
                <dd>{part.drawn_by}</dd>
              </>
            )}
            {part.released_at && (
              <>
                <dt>Released</dt>
                <dd>{ago(part.released_at)}</dd>
              </>
            )}
            {part.status !== 'cancelled' && !bought && (
              <>
                <dt>Urgent</dt>
                <dd>
                  <button
                    type="button"
                    className="q-btn q-btn--small part-urgent"
                    aria-pressed={part.urgent}
                    onClick={() => save({ urgent: !part.urgent }, part.urgent ? 'not_urgent' : 'urgent', undefined, part.urgent ? 'No longer urgent' : 'Urgent, made first')}
                  >
                    <Icon name="flag" size={16} /> {part.urgent ? 'Urgent, made first' : 'Make it urgent'}
                  </button>
                </dd>
              </>
            )}
          </dl>

          <NotesField value={part.notes} placeholder={bought ? 'Where it is, what to order' : 'Taps, pockets, anything the drawing misses'} onSave={(notes) => save({ notes })} />
        </div>
      </div>

      <PartChanges partId={part.id} />
      {guardSheet}

      {requests.some((r) => r.status !== 'open') && (
        <section className="section">
          <h2 className="section__title">Questions and notes</h2>
          <ul className="preqs">
            {requests
              .filter((r) => r.status !== 'open')
              .map((r) => (
                <li key={r.id} className="preq">
                  <p className="preq__head">
                    <span className={r.kind === 'reject' ? 'tag tag--bad' : 'tag'}>{REQUEST_WORD[r.kind]}</span>
                    <strong>{r.by_name}</strong>
                    <span className="soft small">{ago(r.created_at)}</span>
                  </p>
                  <p dir="auto">{r.note}</p>
                  {r.answered_at && (
                    <p className="preq__answer" dir="auto">
                      <strong>{r.status === 'approved' ? 'Go ahead' : 'Make it as drawn'}</strong>, {r.answered_by_name}
                      {r.answer ? `: ${r.answer}` : ''}
                    </p>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      {events.length > 0 && (
        <section className="section">
          <h2 className="section__title">History</h2>
          <ul className="rows">
            {events.map((e) => (
              <li key={e.id} className="row">
                <span>
                  {WORDS[e.action] ?? e.action}
                  {typeof e.details?.to === 'string' ? ` to ${e.details.to}` : ''}
                  {typeof e.details?.text === 'string' ? `: ${e.details.text}` : ''}
                  {e.details?.via === 'claude' ? ' (through Claude)' : ''}
                </span>
                <span className="soft">{typeof e.details?.for === 'string' ? `${e.details.for}, on ${e.by_name}` : e.by_name}</span>
                <span className="soft num row__end">{ago(e.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {picker}
      {plateAsk.sheet}
      {finishSheet}
      <Sheet open={editing} onClose={() => setEditing(false)} title={`Change ${part.part_no}`}>
        {editing && <EditPart part={part} onSave={(patch, text) => save(patch, 'edited', { text }, 'Saved')} onDone={() => setEditing(false)} />}
      </Sheet>
      {personSheet}
      {noteSheet}
    </div>
  )
}

/** The name people see, and how many to make. The CAD's own name and count are kept for the next upload. */
function EditPart({ part, onSave, onDone }: { part: Part; onSave: (patch: Partial<Part>, text: string) => Promise<boolean>; onDone: () => void }) {
  const toast = useToast()
  const who = useWho()
  const { byId, upsertLocal } = useStore()
  const own = partName({ ...part, shown_name: null })
  const [name, setName] = useState(partName(part))
  const [qty, setQty] = useState(String(part.qty))
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      const n = Math.round(Number(qty))
      if (!(n >= 1)) return toast('How many to make has to be 1 or more')
      const text = name.trim()
      const shown = !text || text === own ? null : text
      const cad = part.cad_qty ?? part.qty
      const patch: Partial<Part> = {}
      if (shown !== (part.shown_name ?? null)) patch.shown_name = shown
      if (n !== part.qty) Object.assign(patch, { qty: n, cad_qty: n === cad ? null : cad })
      if (!Object.keys(patch).length) return onDone()
      const said = [patch.shown_name !== undefined && (shown ?? own), patch.qty && `×${part.qty} to ×${n}`].filter(Boolean).join(', ')
      if (!(await onSave(patch, said))) return
      onDone()
      // The bar reserved for it: the cut follows the new count.
      const held = patch.qty && part.piece_id ? byId(part.piece_id) : undefined
      if (held?.status === 'reserved' && who) {
        const need = stockLength({ size: part.size, qty: n })
        const r = await editReservation(held.id, who, held.reserved_for ?? '', need, held.subsystem_id ?? null)
        if (r.piece) upsertLocal(r.piece)
        if (need > held.length) toast(`${held.id} is too short for ${n}: it needs ${need} mm. Change it under Stock.`)
      }
    })
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Name</span>
        <input className="field" dir="auto" data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
        <span className="soft small">New STEP files still find it by its CAD name, {part.name}.</span>
      </label>
      <label className="ctl">
        <span className="ctl__name">Quantity</span>
        <input className="field num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        <span className="soft small">Stays until the count in the CAD changes.</span>
      </label>
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {busy ? 'Saving' : 'Save'}
      </button>
    </form>
  )
}

/**
 * Change the drawing (2026-12-06): say what to change, Claude redraws it from the engine's
 * measurements in a few seconds. Undo steps back through this visit's changes; Start over goes back to
 * the engine's own drawing.
 */
function ChangeDrawing({ part, ctx, onChange }: { part: Part; ctx: Ctx; onChange: (choice: AiDrawing | null, request?: string) => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [reply, setReply] = useState<{ text: string; done: string } | null>(null)
  const [undo, setUndo] = useState<(AiDrawing | null)[]>([])
  const cur = aiFor(part)
  const edits = cur?.edits ?? []

  const put = async (choice: AiDrawing | null) => {
    const res = await updatePart(part.id, { ai_drawing: choice } as Partial<Part>)
    if (res.error) return toast(res.error)
    onChange(choice)
  }
  const send = async () => {
    const request = text.trim()
    if (!request || busy) return
    setBusy(true)
    setReply(null)
    const before = (part.ai_drawing as AiDrawing | null) ?? null
    const res = await changeDrawing(part, ctx, request).catch((e) => ({ error: e instanceof Error ? e.message : String(e), data: undefined }))
    setBusy(false)
    if (res.error || !res.data) return toast(res.error ?? "Claude didn't answer")
    setReply({ text: res.data.reply, done: res.data.done })
    if (res.data.choice) {
      setUndo((u) => [...u, before])
      setText('')
      onChange(res.data.choice, request)
    }
  }

  return (
    <form
      className="draw-change"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Change the drawing</span>
        <textarea
          className="field"
          rows={2}
          value={text}
          disabled={busy}
          placeholder="Move the 25.4 below, drop the top view, show the hole position…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
      </label>
      <div className="draw-change__bar">
        <button type="submit" className="q-btn q-btn--main q-btn--small" disabled={busy || !text.trim()}>
          {busy ? 'Claude is changing it' : 'Change'}
        </button>
        {undo.length > 0 && !busy && (
          <button
            type="button"
            className="q-btn q-btn--small"
            onClick={async () => {
              const prev = undo[undo.length - 1]
              setUndo((u) => u.slice(0, -1))
              setReply(null)
              await put(prev)
            }}
          >
            Undo
          </button>
        )}
        {cur && !busy && (
          <button
            type="button"
            className="text-btn"
            onClick={async () => {
              setUndo((u) => [...u, (part.ai_drawing as AiDrawing | null) ?? null])
              setReply(null)
              await put(null)
            }}
          >
            Start over from the engine's drawing
          </button>
        )}
      </div>
      {cur?.free && !reply && (
        <p className="draw-change__reply soft">
          {cur.by ? `${cur.by} had Claude draw this` : 'Claude drew this'} through the connector. A change here starts again from the engine's dimensions; ask in Claude to keep this layout.
        </p>
      )}
      {reply && <p className={reply.done === 'none' ? 'draw-change__reply soft' : 'draw-change__reply'}>{reply.text}</p>}
      {edits.length > 0 && (
        <details className="draw-change__log">
          <summary className="soft small">
            {edits.length} {edits.length === 1 ? 'change' : 'changes'} so far
          </summary>
          <ol className="small">
            {edits.map((x, i) => (
              <li key={i}>
                <strong>{x.by}:</strong> {x.text} <span className="soft">→ {x.reply}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </form>
  )
}
