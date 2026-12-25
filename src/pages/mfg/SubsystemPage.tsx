import { Gone } from '../../components/Gone'
import { useReleaseGuard } from '../../components/ReleaseGuard'
import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { isPickClick, pickClick } from '../../lib/pick'
import { PartThumb } from '../../components/PartThumb'
import { createPortal } from 'react-dom'
import { Link, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { PartStatusTag, UrgentTag } from '../../components/mfg'
import { PrintSheet } from '../../components/PrintSheet'
import { LoadError, Sheet, useBusy, useToast } from '../../components/ui'
import { useAuth, useWho } from '../../lib/auth'
import { usePickPerson } from '../../components/WhoPicker'
import { canDraw, canDxf, saveDxf, savePdf } from '../../lib/drawing'
import { MoveSubsystem } from '../../components/MoveSubsystem'
import { BoughtMatch, CotsLine } from '../../components/BoughtMatch'
import { needsConfirm } from '../../lib/cots'
import { guessBought } from '../../lib/cotsMatch'
import { countParts, subStatus } from '../../lib/counts'
import {
  ago,
  guessMaterial,
  logPart,
  MACHINES,
  assignParts,
  bentThickness,
  partHit,
  partName,
  partNo,
  plateThickness,
  restoreParts,
  takeBackParts,
  undoHandOut,
  releaseParts,
  setStatus,
  sizeText,
  updatePart,
  updateParts,
  type Machine,
  type Part,
  type PartStatus,
  type UploadSummary,
} from '../../lib/mfg'
import { weight } from '../../lib/stock'
import { useStore } from '../../lib/store'
import { supabase } from '../../lib/supabase'
import { uploadStep } from '../../lib/upload'
import { useParts, usePeople, useSubsystem } from '../../lib/useMfg'
import { Select } from '../../components/Select'
import { MaterialPicker } from '../../components/MaterialPicker'
import { SubsystemPrototypes } from '../proto/SubsystemPrototypes'
import { SubsystemCalendar } from '../../components/SubsystemCalendar'
import { SubsystemChecklist } from '../../components/SubsystemChecklist'
import { OnshapePanel } from '../../components/Onshape'
import { massText } from '../../lib/onshape'
import { claudeChat, needsDrawing, isRunning, useDrawJobs, useMyClaude } from '../../lib/drawJobs'
import { DrawProgress } from '../../components/ClaudeDrawings'
import { needsReview, openFindings, reviewParts, usePartReviews, useRejectReports, type PartReview } from '../../lib/claude'

// Where CAD works: drop the STEP, check machine and material, release parts to the workshop.

export default function SubsystemPage() {
  const { id = '' } = useParams()
  const { sub, robot, uploads, loading, error, reload, setSub } = useSubsystem(id)
  const { parts, put, reload: reloadParts, error: partsError } = useParts({ subsystemId: id })
  const { people, nameOf } = usePeople()
  const who = useWho()
  const toast = useToast()
  const { guard, guardSheet } = useReleaseGuard()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  // The last row clicked, where a Shift-click range starts.
  const anchor = useRef<string | null>(null)
  const [printing, setPrinting] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [moving, setMoving] = useState(false)
  const { canDeleteRobots, canAssign } = useAuth()
  const { ask, sheet: personSheet } = usePickPerson()
  const [find, setFind] = useState('')
  const [making, setMaking] = useState<string | null>(null)
  const [busy, run] = useBusy()
  const { pieces, densities } = useStore()
  const { reviews, reload: reloadReviews, dismiss } = usePartReviews(id)
  const { reports, close: closeReport } = useRejectReports(id)
  const [checking, setChecking] = useState<string | null>(null)
  const { on: hasClaude } = useMyClaude()
  const { jobs: drawJobs, reload: reloadJobs } = useDrawJobs({ subId: id })
  // Bought parts matched to the catalog (CATALOG.md, phase D).
  const [matching, setMatching] = useState<string | null>(null)
  const [matchOpen, setMatchOpen] = useState(false)
  const matchBought = async () => {
    const res = await guessBought(id, (done, total) => setMatching(`Claude is matching bought parts ${done}/${total}`))
    setMatching(null)
    if (res.asked || res.error === undefined) reloadParts()
    if (res.error) toast(res.error)
  }
  // Once per visit: new bought parts, or ones from before the catalog, get their guess.
  const guessedFor = useRef<string | null>(null)
  useEffect(() => {
    if (guessedFor.current === id || !parts.length) return
    if (!parts.some((p) => needsConfirm(p) && (!p.cots_guess || p.cots_guess.for !== p.name || p.cots_guess.by === 'name'))) return
    guessedFor.current = id
    matchBought()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, parts])
  const [sort, setSort] = usePartSort()
  const sorter = SORTS[sort].by

  if ((!sub || !robot) && !error && !loading)
    return (
      <Gone to="/manufacturing/robots" label="Robots">
        This subsystem was deleted.
      </Gone>
    )
  if (!sub || !robot) return <div className="page">{error ? <LoadError onRetry={reload} /> : <p className="soft">Loading</p>}</div>

  const all = parts.filter((p) => p.status !== 'cancelled').sort(sorter)
  const live = all.filter((p) => partHit(p, find))
  const design = live.filter((p) => p.machine !== 'Bought' && !p.released_at)
  const released = live.filter((p) => p.machine !== 'Bought' && p.released_at)
  const bought = live.filter((p) => p.machine === 'Bought')
  const cancelled = parts.filter((p) => p.status === 'cancelled')
  const pickedParts = parts.filter((p) => picked.has(p.id))
  const c = countParts(parts)
  const status = subStatus(c, sub.assembled)
  // Raw stock reserved for this subsystem: picked from the list, or typed with the same name.
  const label = `${sub.number} ${sub.name}`.toLowerCase()
  const stock = pieces.filter((p) => p.status !== 'available' && (p.subsystem_id === sub.id || p.reserved_for?.trim().toLowerCase() === label))
  const grams = stock.reduce((s, p) => s + (weight({ ...p, length: p.planned_length && p.planned_length <= p.length ? p.planned_length : p.length }, densities) ?? 0), 0)

  const setAssembled = async (assembled: boolean) => {
    const { error } = await supabase.from('subsystems').update({ assembled }).eq('id', sub.id)
    if (error) return toast(error.message)
    setSub({ ...sub, assembled })
    toast(assembled ? 'Marked assembled' : 'No longer assembled')
  }

  // Rows in the order they show, for Shift-click ranges across the lists.
  const order = [...design, ...released, ...bought].map((p) => p.id)
  const toggle = (pid: string, shift = false) => {
    // Read the anchor now: React runs the update later, after it has moved on to this row.
    const from = anchor.current
    setPicked((s) => pickClick(s, pid, shift, order, from))
    anchor.current = pid
  }

  const collect = (list: Part[]) =>
    run(async () => {
      if (!who) return
      const todo = list.filter((p) => p.machine === 'Bought' && p.status !== 'done')
      let fromShelf = 0
      for (const p of todo) {
        const res = await setStatus(p, 'done', who)
        if (res.error) return toast(res.error)
        put(res.data!)
        if (res.shelf) fromShelf++
      }
      setPicked(new Set())
      toast(`${todo.length} collected${fromShelf ? `, ${fromShelf} taken from the COTS shelf` : ''}`)
    })

  const release = (list: Part[]) => guard(list.filter((p) => !p.released_at && p.machine !== 'Bought'), () => releaseNow(list))
  const releaseNow = (list: Part[]) =>
    run(async () => {
      if (!who) return
      const todo = list.filter((p) => !p.released_at && p.machine !== 'Bought')
      if (!todo.length) return toast('Those are already released')
      const res = await releaseParts(todo, who)
      if (res.error) return toast(res.error)
      put(res.data!)
      setPicked(new Set())
      toast(`${todo.length} released to the workshop`, {
        undo: async () => {
          const back = await takeBackParts(res.data!, who)
          if (back.data?.length) put(back.data)
          toast(back.error ?? `${back.data!.length} back in design`)
        },
      })
    })

  // Many parts at once from the picked bar: the same rules as each row's own dropdowns.
  const undoOf = (before: Part[], keys: (keyof Part)[]) => ({
    undo: async () => {
      if (!who) return
      const res = await restoreParts(before, keys, who)
      if (res.data?.length) put(res.data)
      toast(res.error ?? 'Back as it was')
    },
  })
  const setMachine = (machine: Machine) =>
    run(async () => {
      const todo = pickedParts.filter((p) => p.machine !== machine)
      if (!todo.length) return toast(`Already ${machine}`)
      const res = await Promise.all(todo.map((p) => updatePart(p.id, machinePatch(p, machine))))
      const saved = res.flatMap((r) => (r.data ? [r.data] : []))
      if (saved.length) put(saved)
      const why = res.find((r) => r.error)?.error
      toast(why ?? `${saved.length} set to ${machine}`, undoOf(todo.filter((p) => saved.some((s) => s.id === p.id)), ['machine', 'material']))
    })
  const setMaterial = (material: string) =>
    run(async () => {
      const todo = pickedParts.filter((p) => p.machine !== 'Bought')
      if (!todo.length) return toast('Bought parts have no material')
      const res = await updateParts(
        todo.map((p) => p.id),
        { material, material_by: 'person' },
      )
      if (res.error) return toast(res.error)
      put(res.data!)
      toast(`${todo.length} set to ${material}`, undoOf(todo, ['material', 'material_by']))
    })

  const setUrgent = (urgent: boolean) =>
    run(async () => {
      const before = pickedParts
      const ids = before.map((p) => p.id)
      const res = await updateParts(ids, { urgent })
      if (res.error) return toast(res.error)
      put(res.data!)
      setPicked(new Set())
      toast(urgent ? 'Marked urgent' : 'No longer urgent', undoOf(before, ['urgent']))
      if (who) await logPart(ids, urgent ? 'urgent' : 'not_urgent', who)
    })

  // Handing out from here, so releasing and giving to someone is one visit (leads).
  const handable = pickedParts.filter((p) => p.released_at && p.machine !== 'Bought' && (p.status === 'todo' || p.status === 'doing'))
  const assign = async () => {
    if (!who) return
    const person = await ask(handable.length === 1 ? `Who makes ${handable[0].part_no}?` : `Who makes these ${handable.length} parts?`)
    if (!person) return
    await run(async () => {
      const res = await assignParts(handable, person, who)
      const saved = res.data ?? []
      if (saved.length) put(saved)
      if (res.error) return toast(res.error)
      if (!saved.length) return toast(`Already ${person.name.split(' ')[0]}'s`)
      setPicked(new Set())
      toast(`${saved.length} to ${person.name.split(' ')[0]}`, {
        undo: async () => {
          const back = await undoHandOut(handable.filter((p) => saved.some((s) => s.id === p.id)), saved, who)
          if (back.data?.length) put(back.data)
          toast(back.error ?? 'Back as it was')
        },
      })
    })
  }
  const files = async (what: 'pdf' | 'dxf') => {
    if (making) return
    const list = pickedParts.filter(what === 'pdf' ? canDraw : canDxf).sort(byNumber)
    try {
      setMaking(what === 'pdf' ? `Drawing 0 of ${list.length}` : 'Writing the DXFs')
      if (what === 'pdf') await savePdf(list, { robot, sub }, (d, t) => setMaking(`Drawing ${d} of ${t}`))
      else await saveDxf(list, { robot, sub })
    } catch (e) {
      toast(`Couldn't make the file: ${e instanceof Error ? e.message : e}`)
    } finally {
      setMaking(null)
    }
  }
  const excel = async () => {
    const { savePartsFile } = await import('../../lib/partsExport')
    savePartsFile(live, { robot, sub }, nameOf)
  }

  const rename = (name: string) =>
    run(async () => {
      const { data, error } = await supabase.from('subsystems').update({ name }).eq('id', sub.id).select().single()
      if (error) return toast(error.message)
      setSub(data as typeof sub)
      setRenaming(false)
      toast('Saved. New drawings use the new name.')
    })

  const setLead = async (leadId: string) => {
    const { error } = await supabase.from('subsystems').update({ lead_id: leadId || null }).eq('id', sub.id)
    if (error) return toast(error.message)
    setSub({ ...sub, lead_id: leadId || null })
    toast('Lead saved')
  }

  /** Sends the parts that need a drawing to the person's own Claude (DRAWING_RULES.md, "The flow"). */
  const startDrawing = async () => {
    const { data } = await supabase.from('parts').select('*').eq('subsystem_id', sub.id)
    const taken = new Set(drawJobs.filter(isRunning).flatMap((j) => j.items.filter((i) => i.state === 'waiting').map((i) => i.part_id)))
    // A part that changed again while it waits is drawn from its new shape anyway.
    const todo = needsDrawing((data as Part[]) ?? []).filter((p) => !taken.has(p.id))
    if (!todo.length) return
    toast(`Starting Claude for ${todo.length} ${todo.length === 1 ? 'drawing' : 'drawings'}`)
    const res = await claudeChat({ action: 'draw', subsystem_id: sub.id, part_ids: todo.map((p) => p.id) })
    if (res.error) toast(res.error)
    await reloadJobs()
  }
  const afterUpload = () => {
    if (hasClaude) startDrawing()
    else checkDrawings()
  }
  /**
   * Claude looks at the drawing and route of every part still in design that it hasn't seen in
   * this shape (ONSHAPE.md phase 4). Runs by itself after an upload, so only new and changed parts cost anything.
   */
  const checkDrawings = async () => {
    if (checking) return toast('Claude is still checking')
    // Straight from the database: right after an upload the list on screen isn't the new one yet.
    const { data } = await supabase.from('parts').select('*').eq('subsystem_id', sub.id)
    const todo = needsReview((data as Part[]) ?? [], reviews)
    if (!todo.length) return
    setChecking(`Claude is checking the drawings 0/${todo.length}`)
    const res = await reviewParts(todo, { robot, sub }, (done, total) => setChecking(`Claude is checking the drawings ${done}/${total}`))
    setChecking(null)
    await reloadReviews()
    if (res.error) toast(res.error)
  }
  const toDraw = needsDrawing(parts.filter((p) => !p.released_at)).length
  // With their own Claude drawing the parts, the separate check of the engine's drawings has nothing to add.
  const unchecked = hasClaude || drawJobs.length ? 0 : needsReview(parts, reviews).length

  const last = uploads[0]

  return (
    <div className="page">
      {guardSheet}
      <div className="page__head">
        <div>
          <h1 className="page__title">
            <span className="num">{sub.number}</span> {sub.name}
          </h1>
          {renaming && <Rename name={sub.name} label="Subsystem name" busy={busy} onSave={rename} onCancel={() => setRenaming(false)} />}
          <p className="soft sub-meta">
            <Link to={`/manufacturing/r/${robot.id}`}>{robot.name}</Link> · {status}
            {c.made ? ` · ${c.done} of ${c.made} made` : ''}
            {c.bought ? ` · ${c.got} of ${c.bought} bought parts collected` : ''}
            {stock.length ? ` · ${(grams / 1000).toFixed(2)} kg of stock reserved` : ''}
            {!renaming && (
              <>
                {' · '}
                <button type="button" className="text-btn" onClick={() => setRenaming(true)}>
                  Rename
                </button>
                {canDeleteRobots && (
                  <>
                    {' · '}
                    <button type="button" className="text-btn" onClick={() => setMoving(true)}>
                      Move or renumber
                    </button>
                  </>
                )}
              </>
            )}
            {(status === 'Ready for assembly' || sub.assembled) && (
              <>
                {' · '}
                <button type="button" className="text-btn" onClick={() => setAssembled(!sub.assembled)}>
                  {sub.assembled ? 'Not assembled yet' : 'Mark assembled'}
                </button>
              </>
            )}
          </p>
        </div>
        <div className="sub-side">
          <div className="page__actions">
            <Link to={`/manufacturing/s/${sub.id}/screws`} className="q-btn">
              <Icon name="screw" size={18} /> Screws
            </Link>
          </div>
        <label className="ctl sub-lead">
          <span className="ctl__name">Lead</span>
          <Select className="field--inline" value={sub.lead_id ?? ''} onChange={setLead} options={[{ value: '', label: 'No lead' }, ...people.map((p) => ({ value: p.id, label: p.name }))]} />
        </label>
        </div>
      </div>

      <Sheet open={moving} onClose={() => setMoving(false)} title={`Move ${sub.number} ${sub.name}`}>
        {moving && (
          <MoveSubsystem
            sub={sub}
            robot={robot}
            parts={parts}
            onDone={() => {
              setMoving(false)
              reload()
              reloadParts()
            }}
          />
        )}
      </Sheet>

      {/* Prototypes belong to the season's subsystem numbers, which an off-season project doesn't share. */}
      <SubsystemPrototypes season={robot.season} number={sub.number} name={sub.name} projectSub={robot.offseason ? sub.id : undefined} />
      {robot.version != null && <SubsystemCalendar season={robot.season} number={sub.number} />}
      {robot.offseason && <SubsystemCalendar season={robot.season} number={sub.number} projectSub={sub.id} />}
      <SubsystemChecklist subId={sub.id} />

      <OnshapePanel
        sub={sub}
        onSynced={reloadParts}
        onStep={async (file, progress) => {
          // The same path as a dropped file, so numbers, change warnings and drawings behave the same.
          if (!who) return toast('Sign in first')
          const res = await uploadStep([file], sub, parts, who, progress)
          await Promise.all([reload(), reloadParts()])
          matchBought()
          if (res.error) return toast(res.error)
          afterUpload()
          const u = res.summary
          toast(u ? [u.added && `${u.added} new`, u.changed && `${u.changed} changed`, u.gone && `${u.gone} gone`, u.same && `${u.same} unchanged`].filter(Boolean).join(', ') || 'STEP read' : 'STEP read')
        }}
      />

      <Drop
        onFile={async (files, progress) => {
          if (!who) {
            toast('Sign in first')
            return null
          }
          const res = await uploadStep(files, sub, parts, who, progress)
          await Promise.all([reload(), reloadParts()])
          matchBought()
          if (res.error) toast(res.error)
          else afterUpload()
          return res.summary ?? null
        }}
        last={last ? `Last upload: ${last.filename}, ${last.uploaded_by_name ?? 'someone'}, ${ago(last.uploaded_at)}` : null}
      />

      <DrawProgress jobs={drawJobs} reload={reloadJobs} parts={parts} waiting={toDraw} onStart={startDrawing} />

      {checking ? (
        <p className="mfg-note num os-note">{checking}</p>
      ) : (
        unchecked > 0 && (
          <p className="soft small ai-pending">
            Claude hasn't looked at {unchecked} {unchecked === 1 ? 'drawing' : 'drawings'} yet.{' '}
            <button type="button" className="text-btn" onClick={checkDrawings}>
              Check {unchecked === 1 ? 'it' : 'them'}
            </button>
          </p>
        )
      )}

      {reports.map((r) => (
        <section key={r.id} className="os rj" aria-label="Sent back by the workshop">
          <div className="os__head">
            <span className="os__title">Sent back by the workshop</span>
            <button type="button" className="q-btn q-btn--small" onClick={() => closeReport(r.id, who?.userId ?? null)}>
              Done with this
            </button>
          </div>
          <p>{r.headline}</p>
          <ul className="os-flags">
            {r.items.map((it) => (
              <li key={it.part_id}>
                <span className="os-flags__text">
                  <Link to={`/manufacturing/p/${it.part_id}`} className="strong num">
                    {it.part_no}
                  </Link>{' '}
                  <span className="strong">{it.name}</span>
                  {it.why && (
                    <>
                      <br />
                      {it.why}
                    </>
                  )}
                  {it.fix && (
                    <>
                      <br />
                      <span className="strong">Try:</span> {it.fix}
                    </>
                  )}
                  {it.stock && (
                    <>
                      <br />
                      <span className="strong">Stock:</span> {it.stock}
                    </>
                  )}
                  <br />
                  <span className="soft small">
                    {it.by} wrote: “{it.note}”
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="soft small num">Written by Claude {ago(r.created_at)}. The workshop lead's own words are quoted under each part.</p>
        </section>
      ))}

      {partsError && !parts.length ? (
        <LoadError onRetry={reloadParts} />
      ) : parts.length === 0 ? (
        <div className="mfg-help">
          <h2 className="section__title">Getting the STEP from Onshape</h2>
          <ol>
            <li>Open the subsystem's Assembly tab, not a Part Studio.</li>
            <li>Right-click the tab, choose Export, pick STEP and millimeters, one file.</li>
            <li>Drop or choose the file above. Every part gets a number from {sub.number}001, a machine, a material and a drawing.</li>
          </ol>
          <p className="soft">Nothing reaches the workshop until you release it.</p>
        </div>
      ) : (
        <>
          <div className="sp-sort">
            <input className="field mfg-find" type="search" placeholder="Part number, name or material" aria-label="Search the parts" value={find} onChange={(e) => setFind(e.target.value)} />
            <span className="soft small">Order</span>
            <Select className="field--inline" label="Order parts by" value={sort} onChange={(v) => setSort(v as PartSort)} options={(Object.keys(SORTS) as PartSort[]).map((k) => ({ value: k, label: SORTS[k].label }))} />
            <button type="button" className="q-btn q-btn--small sp-sort__end" onClick={excel}>
              <Icon name="download" size={18} /> {find.trim() ? `Excel, these ${live.length}` : 'Excel'}
            </button>
          </div>
          {!live.length && all.length > 0 && <p className="empty">No parts like that here.</p>}
          <PartList
            title="In design"
            hint="Not on the workshop list yet. Check machine and material, then release."
            parts={design}
            picked={picked}
            toggle={toggle}
            put={put}
            reviews={reviews}
            dismiss={dismiss}
            action={
              design.length > 0 && (
                <button type="button" className="q-btn q-btn--small" disabled={busy} onClick={() => release(design)}>
                  Release all {design.length}
                </button>
              )
            }
          />
          <PartList
            title="Released"
            hint="On the workshop list."
            parts={released}
            picked={picked}
            toggle={toggle}
            put={put}
            action={
              released.length > 0 && (
                <button type="button" className="q-btn q-btn--small" onClick={() => setPrinting(true)}>
                  <Icon name="print" size={18} /> Drawings
                </button>
              )
            }
          />
          <PartList
            title="Bought"
            hint="Collected from the shelves, never on the workshop list."
            parts={bought}
            picked={picked}
            toggle={toggle}
            put={put}
            onCheckBought={() => setMatchOpen(true)}
            action={
              (bought.some(needsConfirm) || matching) && (
                <button type="button" className="q-btn q-btn--small" onClick={() => setMatchOpen(true)}>
                  {matching ? 'Matching to the catalog' : `Check ${bought.filter(needsConfirm).length} in the catalog`}
                </button>
              )
            }
          />
          <Sheet open={matchOpen} onClose={() => setMatchOpen(false)} title="Bought parts in the catalog">
            <BoughtMatch parts={all.filter((p) => p.machine === 'Bought')} checking={matching} onChanged={reloadParts} />
          </Sheet>
          {cancelled.length > 0 && (
            <details className="more mfg-archived">
              <summary>Cancelled ({cancelled.length})</summary>
              <ul className="rows">
                {cancelled.map((p) => (
                  <li key={p.id}>
                    <Link to={`/manufacturing/p/${p.id}`} className="row">
                      <span className="num strong">{partNo(p)}</span>
                      <span className="soft">{partName(p)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {/* In the body: the page's entrance animation leaves a transform that would pin a fixed bar to the page. */}
      {picked.size > 0 &&
        createPortal(
            <div className="mfg-actionbar" role="toolbar" aria-label="Picked parts">
              <span className="num">{picked.size} picked</span>
              {pickedParts.some((p) => !p.released_at && p.machine !== 'Bought') && (
                <button type="button" className="q-btn q-btn--main" disabled={busy} onClick={() => release(pickedParts)}>
                  Release
                </button>
              )}
              <Select
                className="field--inline mfg-actionbar__pick"
                label="Machine for the picked parts"
                value=""
                placeholder="Machine"
                options={MACHINES.map((m) => ({ value: m, label: m }))}
                onChange={(v) => v && setMachine(v as Machine)}
              />
              {pickedParts.some((p) => p.machine !== 'Bought') && (
                <MaterialPicker className="field--inline mfg-actionbar__pick" label="Material for the picked parts" value="" onPick={setMaterial} />
              )}
              {pickedParts.some((p) => p.machine === 'Bought' && p.status !== 'done') && (
                <button type="button" className="q-btn" disabled={busy} onClick={() => collect(pickedParts)}>
                  <Icon name="check" size={18} /> Got it
                </button>
              )}
              {pickedParts.some((p) => !p.urgent) ? (
                <button type="button" className="q-btn" disabled={busy} onClick={() => setUrgent(true)}>
                  <Icon name="flag" size={18} /> Urgent
                </button>
              ) : (
                <button type="button" className="q-btn" disabled={busy} onClick={() => setUrgent(false)}>
                  Not urgent
                </button>
              )}
              {canAssign && handable.length > 0 && (
                <button type="button" className="q-btn" disabled={busy} onClick={assign}>
                  <Icon name="people" size={18} /> Give to
                </button>
              )}
              {pickedParts.some(canDraw) && (
                <button type="button" className="q-btn" onClick={() => files('pdf')}>
                  <Icon name="print" size={18} /> {making ?? 'Drawings'}
                </button>
              )}
              {pickedParts.some(canDxf) && (
                <button type="button" className="q-btn" onClick={() => files('dxf')}>
                  <Icon name="download" size={18} /> DXF
                </button>
              )}
              <button type="button" className="q-btn" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            </div>,
          document.body,
        )}

      {personSheet}
      <PrintSheet open={printing} parts={released} ctx={{ robot, sub }} onClose={() => setPrinting(false)} />
    </div>
  )
}

type PartSort = 'number' | 'status' | 'machine' | 'material' | 'thickness'
const SORT_KEY = 'subsystem-part-sort'

/** Kept per browser, so the order you like stays across subsystems. */
function usePartSort(): [PartSort, (s: PartSort) => void] {
  const [sort, set] = useState<PartSort>(() => {
    try {
      return (localStorage.getItem(SORT_KEY) ?? '') in SORTS ? (localStorage.getItem(SORT_KEY) as PartSort) : 'number'
    } catch {
      return 'number'
    }
  })
  return [
    sort,
    (s) => {
      set(s)
      try {
        localStorage.setItem(SORT_KEY, s)
      } catch {
        // Private mode: this visit only.
      }
    },
  ]
}

const byNumber = (a: Part, b: Part) => a.part_no - b.part_no
// Done first, then in progress, then to do; missing bought parts after; numbers inside each.
const STATUS_RANK: Record<PartStatus, number> = { done: 0, doing: 1, todo: 2, missing: 3, cancelled: 4 }
const byStatus = (a: Part, b: Part) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byNumber(a, b)
const thick = (p: Part) => bentThickness(p) ?? plateThickness(p.size.map(Number))
const SORTS: Record<PartSort, { label: string; by: (a: Part, b: Part) => number }> = {
  number: { label: 'Number', by: byNumber },
  status: { label: 'Done, in progress, to do', by: byStatus },
  machine: { label: 'Machine', by: (a, b) => MACHINES.indexOf(a.machine) - MACHINES.indexOf(b.machine) || a.material.localeCompare(b.material, undefined, { numeric: true }) || byNumber(a, b) },
  // "Aluminum 6061 · 5 mm" sorts by its thickness inside each material; empty ones go last.
  material: { label: 'Material', by: (a, b) => Number(!a.material) - Number(!b.material) || a.material.localeCompare(b.material, undefined, { numeric: true }) || byNumber(a, b) },
  thickness: { label: 'Thickness', by: (a, b) => thick(a) - thick(b) || byNumber(a, b) },
}

/** A new machine, and the material that goes with it when the old one no longer fits. */
function machinePatch(part: Part, machine: Machine): Partial<Part> {
  const patch: Partial<Part> = { machine }
  if (machine === 'Bought') patch.material = ''
  else if (!part.material || part.machine === 'Bought' || machine === '3D print' || part.machine === '3D print') patch.material = guessMaterial(machine, part.cls, part.size, part.name)
  return patch
}

/**
 * A typo in a subsystem name prints on every drawing, so it can be fixed in place. Only the name:
 * the number is in every part number and links the prototypes, so it stays.
 */
export function Rename({ name, label, busy, onSave, onCancel }: { name: string; label: string; busy: boolean; onSave: (name: string) => void; onCancel: () => void }) {
  const [t, setT] = useState(name)
  return (
    <form
      className="rename"
      onSubmit={(e) => {
        e.preventDefault()
        if (t.trim()) onSave(t.trim())
      }}
    >
      <input className="field" aria-label={label} autoFocus value={t} onChange={(e) => setT(e.target.value)} />
      <button type="submit" className="q-btn" disabled={busy || !t.trim()}>
        Save
      </button>
      <button type="button" className="q-btn" onClick={onCancel}>
        Cancel
      </button>
    </form>
  )
}

/** Files from a drop, walking into dropped folders. */
async function droppedFiles(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return [...dt.files]
  const out: File[] = []
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) out.push(await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej)))
    else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader()
      // readEntries hands out at most ~100 at a time, so keep asking until it's empty.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
        if (!batch.length) break
        for (const c of batch) await walk(c)
      }
    }
  }
  for (const e of entries) await walk(e)
  return out
}

function Drop({ onFile, last }: { onFile: (f: File[], progress: (t: string) => void) => Promise<UploadSummary | null>; last: string | null }) {
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [summary, setSummary] = useState<UploadSummary | null>(null)

  const take = async (files: File[]) => {
    if (!files.length || busy) return
    setSummary(null)
    setBusy('Starting')
    const s = await onFile(files, setBusy)
    setBusy(null)
    setSummary(s)
  }

  const onDrop = async (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    take(await droppedFiles(e.dataTransfer))
  }

  return (
    <div className="mfg-drop-wrap">
      <label
        className="mfg-drop"
        data-over={over || undefined}
        data-busy={busy ? true : undefined}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <input type="file" accept=".step,.stp,.STEP,.STP" multiple hidden onChange={(e) => take([...(e.target.files ?? [])])} />
        <Icon name="upload" size={22} />
        <span className="mfg-drop__text">
          {busy ? (
            <span className="num">{busy}</span>
          ) : (
            <>
              <span className="mouse-only"><strong>Drop the assembly STEP here</strong> or choose the file</span>
              <strong className="touch-only">Choose the assembly STEP</strong>
            </>
          )}
        </span>
        {!busy && last && <span className="soft small">{last}</span>}
      </label>
      {summary && (
        <p className="mfg-note num">
          {[
            summary.added && `${summary.added} new`,
            summary.changed && `${summary.changed} changed`,
            summary.gone && `${summary.gone} gone (cancelled)`,
            summary.same && `${summary.same} unchanged`,
            summary.screws && `${summary.screws} screws moved to Screws`,
            summary.stock && `${summary.stock} matched with reserved stock`,
          ]
            .filter(Boolean)
            .join(', ')}
          .{summary.bad ? ` ${summary.bad} couldn't be read; they're marked.` : ''}
          {summary.skipped ? ` ${summary.skipped} ${summary.skipped === 1 ? "file wasn't" : "files weren't"} STEP and got skipped.` : ''}
        </p>
      )}
    </div>
  )
}

function PartList({
  title,
  hint,
  parts,
  picked,
  toggle,
  put,
  action,
  reviews,
  dismiss,
  onCheckBought,
}: {
  title: string
  hint: string
  parts: Part[]
  picked: Set<string>
  toggle: (id: string, shift?: boolean) => void
  put: (p: Part) => void
  action?: ReactNode
  reviews?: Map<string, PartReview>
  dismiss?: (r: PartReview, text: string) => void
  onCheckBought?: () => void
}) {
  if (!parts.length) return null
  return (
    <section className="section">
      <div className="mfg-bar-head">
        <h2 className="section__title">
          {title} <span className="soft num">{parts.length}</span>
        </h2>
        {action}
      </div>
      <p className="soft small sp-hint">{hint}</p>
      <ul className="sp-list">
        {parts.map((p) => (
          <SubPartRow key={p.id} part={p} picked={picked.has(p.id)} toggle={(shift) => toggle(p.id, shift)} put={put} review={reviews?.get(p.id)} dismiss={dismiss} onCheckBought={onCheckBought} />
        ))}
      </ul>
    </section>
  )
}

function SubPartRow({
  part,
  picked,
  toggle,
  put,
  review,
  dismiss,
  onCheckBought,
}: {
  part: Part
  picked: boolean
  toggle: (shift: boolean) => void
  put: (p: Part) => void
  review?: PartReview
  dismiss?: (r: PartReview, text: string) => void
  onCheckBought?: () => void
}) {
  const toast = useToast()
  const who = useWho()
  const save = async (patch: Partial<Part>, said?: string) => {
    const res = await updatePart(part.id, patch)
    if (res.error) return toast(res.error)
    put(res.data!)
    if (!said) return
    toast(said, {
      undo: async () => {
        if (!who) return
        const back = await restoreParts([part], Object.keys(patch) as (keyof Part)[], who)
        if (back.data?.length) put(back.data[0])
        if (back.error) toast(back.error)
      },
    })
  }
  const collected = async (status: PartStatus) => {
    if (!who) return
    const res = await setStatus(part, status, who)
    if (res.error) return toast(res.error)
    put(res.data!)
    if (res.shelf) toast(res.shelf)
    else if (status === 'missing') toast('Added to the wishlist')
  }
  // Pressing the lit button again puts the part back to Needed, so any state is one press away.
  const mark = (status: PartStatus) => collected(part.status === status ? 'todo' : status)
  // Ctrl or Shift on the row picks it instead of opening it. The machine and material fields keep their clicks.
  const onRowClick = (e: MouseEvent) => {
    if (!isPickClick(e) || (e.target as HTMLElement).closest('select, button, .field, .menu-pop, input:not(.sp-row__pick)')) return
    e.preventDefault()
    e.stopPropagation()
    toggle(e.shiftKey)
  }
  const link = `/manufacturing/p/${part.id}`
  const route = /^Route: (.+?)(?: \(|$)/m.exec(part.notes ?? '')?.[1]
  return (
    <li
      className="sp-row"
      data-picked={picked || undefined}
      onClickCapture={onRowClick}
      // Shift-click would otherwise select the row's text.
      onMouseDown={(e) => e.shiftKey && e.preventDefault()}
    >
      <input
        type="checkbox"
        className="sp-row__pick"
        checked={picked}
        onChange={() => {}}
        onClick={(e) => toggle(e.shiftKey)}
        aria-label={`Pick ${partNo(part)}`}
      />
      <Link to={link} className="sp-row__thumb" tabIndex={-1} aria-hidden="true">
        <PartThumb part={part} />
      </Link>
      <Link to={link} className="sp-row__no num">
        {partNo(part)}
      </Link>
      <Link to={link} className="sp-row__name">
        <span>{partName(part)}</span>
        <span className="soft small num">
          {sizeText(part.size)} mm · ×{part.qty}
          {part.os_mass_g != null && part.machine !== '3D print' && <> · {massText(part.os_mass_g * part.qty)}</>}
          {/* More than one machine, as guessed at upload ("Route: Lathe → Mill (why)" in the notes). */}
          {route && part.machine !== 'Bought' && <> · {route}</>}
        </span>
        {/* Why the workshop lead sent it back, or what was made differently, right where the fix happens. */}
        {part.rejected_note && !part.released_at && <span className="small sp-row__why sp-row__why--bad">Rejected: {part.rejected_note}</span>}
        {part.made_differently && part.status === 'done' && <span className="small sp-row__why">Made differently: {part.made_differently}</span>}
      </Link>
      <Select
        className="field--inline sp-row__machine"
        value={part.machine}
        label="Machine"
        options={MACHINES.map((m) => ({ value: m, label: m }))}
        // Taking a part Onshape calls bought back to a machine is a decision; a sync leaves it alone after.
        onChange={(v) => save({ ...machinePatch(part, v as Machine), ...(part.os_bought && v !== 'Bought' ? { os_keep: true } : {}) }, `${part.part_no} is ${v}`)}
      />
      {part.machine === 'Bought' ? (
        <span className="sp-row__mat sp-got" role="group" aria-label="Collected">
          <button type="button" className="q-btn q-btn--small sp-got__btn" data-kind="got" aria-pressed={part.status === 'done'} onClick={() => mark('done')}>
            <Icon name="check" size={16} /> Got it
          </button>
          <button type="button" className="q-btn q-btn--small sp-got__btn" data-kind="missing" aria-pressed={part.status === 'missing'} onClick={() => mark('missing')}>
            Missing
          </button>
        </span>
      ) : (
        <MaterialPicker className="field--inline sp-row__mat" value={part.material} onPick={(v) => save({ material: v, material_by: 'person' }, `${part.part_no} is ${v}`)} />
      )}
      <span className="sp-row__tags">
        {part.bad && <span className="tag tag--bad">Unreadable</span>}
        {part.os_part_id && !part.os_material && !part.os_bought && part.machine !== 'Bought' && part.machine !== '3D print' && <span className="tag tag--warn">No material in Onshape</span>}
        {part.cad_changed_at && <span className="tag tag--bad">CAD changed</span>}
        {part.changed && <span className="tag tag--reserved">Changed</span>}
        {part.rejected_note && !part.released_at && <span className="tag tag--bad">Rejected</span>}
        {part.asking && part.status !== 'done' && <span className="tag tag--warn">Waiting for an answer</span>}
        {part.made_differently && part.status === 'done' && <span className="tag tag--warn">Made differently</span>}
        {part.urgent && part.status !== 'done' && <UrgentTag />}
        {/* The In design section says it already. */}
        {/* Bought parts show their state on the Got it and Missing buttons. */}
        {part.released_at && part.machine !== 'Bought' && <PartStatusTag part={part} />}
      </span>
      {part.machine === 'Bought' && onCheckBought && (
        <span className="sp-row__os">
          <CotsLine part={part} onCheck={onCheckBought} />
        </span>
      )}
      {/* What Claude noticed on the drawing or the route, before the part is released. */}
      {openFindings(part, review).map((f) => (
        <span key={f.text} className="small sp-row__why sp-row__why--os sp-row__os">
          Worth a look: {f.text}{' '}
          <button type="button" className="text-btn" onClick={() => review && dismiss?.(review, f.text)}>
            Dismiss
          </button>
        </span>
      ))}
      {/* Onshape says a released part is bought. In design it would have moved by itself; here a person decides. */}
      {part.os_bought && part.machine !== 'Bought' && !part.os_keep && (
        <span className="small sp-row__why sp-row__why--os sp-row__os">
          Onshape says it's bought: it comes from {part.os_bought === 'standard' ? "Onshape's standard parts" : 'a parts library'}.{' '}
          <button type="button" className="text-btn" onClick={() => save({ machine: 'Bought', material: '' })}>
            Make it bought
          </button>
          {' · '}
          <button type="button" className="text-btn" onClick={() => save({ os_keep: true })}>
            Keep as made
          </button>
        </span>
      )}
    </li>
  )
}
