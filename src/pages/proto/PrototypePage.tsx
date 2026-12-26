import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Gone } from '../../components/Gone'
import { copyText } from '../../lib/copy'
import { Icon } from '../../components/Icon'
import { JobLine, ResultTag, Swatch, TestVideo } from '../../components/proto'
import { Select } from '../../components/Select'
import { LoadError, Sheet, useToast } from '../../components/ui'
import { useAuth, useWho } from '../../lib/auth'
import { ago, saveFile } from '../../lib/mfg'
import {
  changedSince,
  clipsOf,
  deletePrototype,
  duplicatePrototype,
  deleteTest,
  fmtValue,
  keyLines,
  leadOf,
  moveTest,
  RESULT_WORD,
  saveLayout,
  scopeColumns,
  scopeOf,
  setProtoStatus,
  signedUrl,
  STATUS_WORD,
  STATUSES,
  subLabel,
  subOptions,
  updatePrototype,
  usePrototype,
  usePrototypes,
  useSeasons,
  type ParamDef,
  type Prototype,
  type ProtoStatus,
  type ProtoSub,
  type Test,
} from '../../lib/proto'
import { deleteLater, staying, useLeaving } from '../../lib/later'
import { usePeople } from '../../lib/useMfg'
import { hasExperiment } from '../../lib/experiment'
import { Blocks } from './Blocks'
import { Experiment } from './Experiment'
import { ParamsPanel } from './Params'
import { Indicator } from '../../components/Indicator'
import { arrow } from '../../lib/i18n'

// One prototype: what it is, every test as video + parameters + result, and its blocks.

export default function PrototypePage() {
  const { id = '' } = useParams()
  const { proto, loading, error, tests: allTests, blocks, setBlocks, params, reload } = usePrototype(id)
  const leaving = useLeaving()
  const tests = staying(allTests, leaving)
  const { subsystemsOf } = useSeasons()
  const { nameOf } = usePeople()
  const { isAdmin, userId } = useAuth()
  const who = useWho()
  const toast = useToast()
  const navigate = useNavigate()
  const [statusAsk, setStatusAsk] = useState<ProtoStatus | null>(null)
  const [editing, setEditing] = useState(false)
  const [duping, setDuping] = useState(false)
  const [cards, setCards] = useState(false)
  const siblings = usePrototypes(proto?.season ?? null)

  // Jump to a test from a notification link (#test-4) once the tests are in.
  useEffect(() => {
    const h = window.location.hash
    if (!h.startsWith('#test-') || !tests.length) return
    setCards(true)
    const t = window.setTimeout(() => document.getElementById(h.slice(1))?.scrollIntoView({ block: 'start' }), 80)
    return () => window.clearTimeout(t)
  }, [tests.length])

  if (!proto && !error && !loading) return <Gone to="/prototypes" label="Prototypes">This prototype was deleted.</Gone>
  if (!proto) return <div className="page">{error ? <LoadError /> : <p className="soft">Loading</p>}</div>

  const subs = subsystemsOf(proto.season)
  const key = scopeOf(proto)
  const sub = subs.find((s) => s.key === key)
  const subName = key !== 'none' ? subLabel(key, subs) : null
  const newest = tests.slice().sort((a, b) => b.n - a.n)
  const current = newest[0]?.values ?? {}
  const others = siblings.prototypes.filter((p) => p.id !== proto.id && key !== 'none' && scopeOf(p) === key)
  const lead = leadOf(proto, subs)
  const canDelete = isAdmin || lead === userId || proto.created_by === userId
  const leads = [sub?.lead_id ?? null]
  const exp = hasExperiment(proto, tests)

  const excel = async () => (await import('../../lib/testsExport')).saveTestsFile(proto, tests, params)

  const pickStatus = async (s: ProtoStatus) => {
    if (s === proto.status) return
    if (s === 'chosen' || s === 'dropped') return setStatusAsk(s)
    if (!who) return
    const res = await setProtoStatus(proto, s, '', who, leads)
    if (res.error) toast(res.error)
  }

  return (
    <div className="page">
      <div className="page__head pt-head">
        <div>
          <h1 className="page__title" dir="auto">
            {proto.name}
          </h1>
          <p className="soft sub-meta">
            {sub ? <Link to={`/prototypes?sub=${sub.key}`}>{subName}</Link> : subName ?? 'No subsystem yet'}
            {sub?.project_sub ? ` · ${sub.robotName}` : null}
            {proto.concept ? <> · <span dir="auto">{proto.concept}</span></> : null}
            {nameOf(lead) ? ` · ${nameOf(lead)}` : ''}
            {' · '}
            <button type="button" className="text-btn" onClick={() => setEditing(true)}>
              Edit
            </button>
            {' · '}
            <button type="button" className="text-btn" onClick={() => setDuping(true)}>
              Duplicate
            </button>
          </p>
          {proto.status_note && (proto.status === 'chosen' || proto.status === 'dropped') && (
            <p className={`pt-verdict ${proto.status === 'chosen' ? 'pt-verdict--ok' : ''}`} dir="auto">
              {STATUS_WORD[proto.status]}: {proto.status_note}
            </p>
          )}
        </div>
        <div className="page__actions">
          {others.some((o) => siblings.tests.some((t) => t.prototype_id === o.id)) && (
            <Link to={`/prototypes/compare?ids=${[proto.id, ...others.map((o) => o.id)].slice(0, 4).join(',')}`} className="q-btn">
              <Icon name="compare" size={18} /> Compare
            </Link>
          )}
          <Link to={`/prototypes/${proto.id}/test`} className="q-btn q-btn--main">
            <Icon name="video" size={18} /> New test
          </Link>
        </div>
      </div>

      <div className="picks picks--seg picks--wrap pt-status" role="radiogroup" aria-label="Status">
        <Indicator />
        {STATUSES.map((s) => (
          <button key={s} type="button" role="radio" className="pick" aria-checked={proto.status === s} onClick={() => pickStatus(s)}>
            {STATUS_WORD[s]}
          </button>
        ))}
      </div>

      <div className="pt-layout">
        <div className="pt-main">
          {exp && <Experiment proto={proto} tests={tests} params={params} leadName={nameOf(lead) || null} />}

          {exp && !cards ? (
            <p className="soft small">
              <button type="button" className="text-btn" onClick={() => setCards(true)}>
                Show the {tests.length} test cards
              </button>{' '}
              to edit videos and values one by one, or{' '}
              <button type="button" className="text-btn" onClick={excel}>
                save them to Excel
              </button>
              .
            </p>
          ) : (
          <section>
            <div className="pt-tests__head">
              <h2 className="section__title">Tests</h2>
              {newest.length >= 2 && (
                <Link to={`/prototypes/${proto.id}/compare`} className="q-btn q-btn--small">
                  <Icon name="compare" size={18} /> Compare tests
                </Link>
              )}
              {newest.length > 0 && (
                <button type="button" className="q-btn q-btn--small" onClick={excel}>
                  <Icon name="download" size={18} /> Excel
                </button>
              )}
            </div>
            {newest.length === 0 ? (
              <div className="mfg-empty">
                <p>Film the prototype running. The parameters you set are saved with the video, so you can compare tries later.</p>
                <Link to={`/prototypes/${proto.id}/test`} className="q-btn">
                  <Icon name="video" size={18} /> Record the first test
                </Link>
              </div>
            ) : (
              <div className="pt-tests">
                {newest.map((t) => (
                  <TestCard key={t.id} others={siblings.prototypes.filter((p) => p.id !== proto.id)} subs={subs} onMoved={reload} proto={proto} test={t} tests={tests} params={params} canDelete={isAdmin || t.by_id === userId || lead === userId} />
                ))}
              </div>
            )}
          </section>
          )}

          <Blocks proto={proto} blocks={blocks} setBlocks={setBlocks} tests={tests} params={params} />

          {key !== 'none' && blocks.length > 0 && (
            <p className="mfg-foot soft small">
              <button
                type="button"
                className="text-btn"
                onClick={async () => {
                  const res = await saveLayout(proto, blocks)
                  toast(res.error ?? `New ${subName} prototypes start with these blocks`)
                }}
              >
                Use these blocks for new {subName} prototypes
              </button>
            </p>
          )}
        </div>

        <aside className="pt-aside">
          <ParamsPanel proto={proto} params={params} current={current} subName={subName} />
        </aside>
      </div>

      <Sheet open={statusAsk != null} onClose={() => setStatusAsk(null)} title={statusAsk === 'chosen' ? 'Choose this prototype' : 'Drop this prototype'}>
        {statusAsk && (
          <StatusReason
            status={statusAsk}
            onDone={async (note) => {
              if (!who) return
              const res = await setProtoStatus(proto, statusAsk, note, who, leads)
              setStatusAsk(null)
              if (res.error) toast(res.error)
              else toast(statusAsk === 'chosen' ? `Chosen. It shows first on the ${subName ?? 'subsystem'} page.` : 'Dropped. It stays in the list under Show dropped.')
            }}
          />
        )}
      </Sheet>

      <Sheet open={duping} onClose={() => setDuping(false)} title="Duplicate prototype">
        {duping && who && (
          <DuplicateForm
            proto={proto}
            onSave={async (name) => {
              const res = await duplicatePrototype(proto, blocks, params, who, name)
              if (res.error) return toast(res.error)
              setDuping(false)
              toast(`${name} made`)
              navigate(`/prototypes/${res.data!.id}`)
            }}
          />
        )}
      </Sheet>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Prototype details">
        {editing && (
          <EditDetails
            proto={proto}
            subs={subs}
            canDelete={canDelete}
            onDone={() => setEditing(false)}
            onDelete={async () => {
              const res = await deletePrototype(proto, tests, blocks)
              if (res.error) return toast(res.error)
              toast(`${proto.name} deleted`)
              navigate('/prototypes')
            }}
          />
        )}
      </Sheet>
    </div>
  )
}

/** Duplicate: a new prototype to start the next idea from, with this one's blocks and parameters. */
function DuplicateForm({ proto, onSave }: { proto: Prototype; onSave: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState(`${proto.name} 2`)
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim() || busy) return
        setBusy(true)
        await onSave(name.trim())
        setBusy(false)
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Name</span>
        <input className="field" dir="auto" data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="soft small">Same subsystem, the same blocks with what's written in them, and its own parameters. Tests, videos and photos stay with {proto.name}.</p>
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy || !name.trim()}>
        {busy ? 'Making it' : 'Duplicate'}
      </button>
    </form>
  )
}

function StatusReason({ status, onDone }: { status: ProtoStatus; onDone: (note: string) => void }) {
  const [note, setNote] = useState('')
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        onDone(note.trim())
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Why, in one line</span>
        <input
          className="field"
          dir="auto"
          data-autofocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={status === 'chosen' ? 'Fastest intake, 9/10 from the side' : 'Jams on balls that come in at an angle'}
        />
        <span className="soft small">The most useful thing to read next season.</span>
      </label>
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {status === 'chosen' ? 'Choose prototype' : 'Drop prototype'}
      </button>
    </form>
  )
}

function EditDetails({
  proto,
  subs,
  canDelete,
  onDone,
  onDelete,
}: {
  proto: Prototype
  subs: ProtoSub[]
  canDelete: boolean
  onDone: () => void
  onDelete: () => void
}) {
  const toast = useToast()
  const { people, nameOf } = usePeople()
  const [name, setName] = useState(proto.name)
  const [concept, setConcept] = useState(proto.concept)
  const [sub, setSub] = useState(scopeOf(proto) === 'none' ? '' : scopeOf(proto))
  const [owner, setOwner] = useState(proto.owner_id ?? '')
  const [note, setNote] = useState(proto.status_note)
  const [confirm, setConfirm] = useState(false)
  // Left empty, the lead follows the subsystem's lead (or whoever made it, with no subsystem).
  const subLead = (sub && subs.find((s) => s.key === sub)?.lead_id) || null
  const autoLead = sub ? `Subsystem lead${nameOf(subLead) ? ` (${nameOf(subLead)})` : ''}` : `Whoever made it${nameOf(proto.created_by) ? ` (${nameOf(proto.created_by)})` : ''}`
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return toast('Give it a name')
        const res = await updatePrototype(proto.id, { name: name.trim(), concept: concept.trim(), ...scopeColumns(sub || 'none', subs), owner_id: owner || null, status_note: note.trim() })
        if (res.error) return toast(res.error)
        onDone()
      }}
    >
      <label className="ctl">
        <span className="ctl__name">Name</span>
        <input className="field" dir="auto" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="ctl">
        <span className="ctl__name">Concept</span>
        <input className="field" dir="auto" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="2 rollers, over the bumper" />
      </label>
      <label className="ctl">
        <span className="ctl__name">Subsystem</span>
        <Select value={sub} onChange={setSub} options={[{ value: '', label: 'No subsystem yet' }, ...subOptions(subs)]} />
        {(scopeOf(proto) === 'none' ? '' : scopeOf(proto)) !== sub && <span className="soft small">Shared parameters come from the new subsystem. Its own parameters stay.</span>}
      </label>
      <label className="ctl">
        <span className="ctl__name">Lead</span>
        <Select value={owner} onChange={setOwner} options={[{ value: '', label: autoLead }, ...people.filter((p) => !p.banned).map((p) => ({ value: p.id, label: p.name }))]} />
      </label>
      {(proto.status === 'chosen' || proto.status === 'dropped') && (
        <label className="ctl">
          <span className="ctl__name">Why {proto.status}</span>
          <input className="field" dir="auto" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        Save details
      </button>
      {canDelete && (
        <div className="pt-form-foot">
          {confirm ? (
            <>
              <span className="soft small">Its tests, videos and blocks go too. This can't be undone.</span>
              <button type="button" className="q-btn q-btn--small q-btn--danger" onClick={onDelete}>
                Delete prototype
              </button>
            </>
          ) : (
            <button type="button" className="text-btn" onClick={() => setConfirm(true)}>
              Delete this prototype
            </button>
          )}
        </div>
      )}
    </form>
  )
}

function TestCard({
  proto,
  test,
  tests,
  params,
  canDelete,
  others,
  subs,
  onMoved,
}: {
  proto: Prototype
  test: Test
  tests: Test[]
  params: ParamDef[]
  canDelete: boolean
  others: Prototype[]
  subs: ProtoSub[]
  onMoved: () => unknown
}) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [moving, setMoving] = useState(false)
  const [sharing, setSharing] = useState<number | null>(null)
  /** The finished video, when making it took longer than the phone keeps a tap valid for sharing. */
  const [made, setMade] = useState<{ clip: string; data: ShareData } | null>(null)
  const changes = changedSince(test, tests, params)
  const changedIds = new Set(changes.map((c) => c.def.id))
  const filled = params.filter((d) => test.values[d.id] !== undefined && test.values[d.id] !== null && test.values[d.id] !== '')
  const prev = tests.filter((t) => t.n < test.n).sort((a, b) => b.n - a.n)[0]
  const clips = clipsOf(test)
  const [pick, setPick] = useState(0)
  const clip = clips[Math.min(pick, clips.length - 1)]
  const many = clips.length > 1

  const ready = !!clip?.path && made?.clip === clip.path

  /** Opens the share sheet. Too long after the tap the phone says no: then the button waits for one more. */
  const send = async (data: ShareData, of: string) => {
    try {
      await navigator.share(data)
      setMade(null)
    } catch (e) {
      const name = e instanceof Error ? e.name : ''
      if (name === 'NotAllowedError' && made?.clip !== of) setMade({ clip: of, data })
      else if (name !== 'AbortError') toast("This device didn't open sharing. Try again.")
    }
  }

  /** The clip shown, with the parameters burned in, through the phone's share sheet or as a download. */
  const share = async () => {
    if (!clip?.path || sharing != null) return
    if (made && ready) return void send(made.data, clip.path)
    try {
      setSharing(0)
      const url = await signedUrl(clip.path)
      if (!url) throw new Error('The video link expired. Reload and try again.')
      const blob = await (await fetch(url)).blob()
      const lines = [...keyLines(params, test.values, true), test.result ? RESULT_WORD[test.result] : '', test.measure_value != null ? `${test.measure_name || 'Measured'} ${test.measure_value}` : ''].filter(Boolean)
      const { burnIn } = await import('../../lib/video')
      const which = many ? ` video ${clips.indexOf(clip) + 1}` : ''
      const out = await burnIn(blob, `${proto.name} · test ${test.n}${which}`, lines, (p) => setSharing(p))
      const name = `${proto.name} test ${test.n}${which}.mp4`.replace(/[^\w.\- ]+/g, '_')
      const file = new File([out], name, { type: 'video/mp4' })
      const text = `${proto.name}, test ${test.n}: ${lines.join(', ')}`
      if (navigator.canShare?.({ files: [file] })) await send({ files: [file], text }, clip.path)
      else {
        saveFile(name, out)
        toast((await copyText(text)) ? 'Video saved. The parameters are copied too.' : 'Video saved')
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      setSharing(null)
    }
  }

  const remove = () => {
    const undo = deleteLater([test.id], () => deleteTest(test), { gone: onMoved, failed: toast })
    toast(`Test ${test.n} deleted`, { undo: () => toast(undo() ? `Test ${test.n} is back` : 'Already deleted') })
  }
  const move = async (toId: string) => {
    const to = others.find((p) => p.id === toId)
    if (!to) return
    setMoving(false)
    setOpen(false)
    const res = await moveTest(test, proto, to, params)
    if (res.error) return toast(res.error)
    onMoved()
    toast(`Now test ${res.data!.n} of ${to.name}`, {
      undo: async () => {
        const back = await res.undo!()
        onMoved()
        toast(back.error ?? `Back here as test ${test.n}`)
      },
    })
  }

  return (
    <article id={`test-${test.n}`} className="pt-test">
      {clip && <TestVideo test={test} params={params} clip={clip} />}
      {many && (
        <div className="picks picks--seg picks--wrap pt-clips" role="radiogroup" aria-label="Videos of this test">
          <Indicator />
          {clips.map((c, i) => (
            <button key={c.path ?? c.link ?? i} type="button" role="radio" className="pick num" aria-checked={c === clip} onClick={() => setPick(i)}>
              Video {i + 1}
              {c.link && !c.path ? ' (link)' : ''}
            </button>
          ))}
        </div>
      )}
      <JobLine testId={test.id} />
      <div className="pt-test__head">
        <span className="pt-test__n">Test {test.n}</span>
        <ResultTag result={test.result} />
        {test.score != null && <span className="tag num">{test.score}/5</span>}
        {test.measure_value != null && (
          <span className="tag num">
            {test.measure_name || 'Measured'}: {test.measure_value}
          </span>
        )}
        <span className="soft small pt-test__who">
          {test.by_name} · {ago(test.at)}
        </span>
      </div>
      {changes.length > 0 && (
        <p className="pt-test__changes small num">
          {changes.map((c) => (
            <span key={c.def.id}>
              {c.def.name} {fmtValue(c.def, c.from)} {arrow()} <strong>{fmtValue(c.def, c.to)}</strong>
            </span>
          ))}
        </p>
      )}
      {test.note && (
        <p className="pt-test__note" dir="auto">
          {test.note}
        </p>
      )}
      {filled.length === 0 && params.length > 0 && (
        <p className="soft small">
          No parameters filled in.{' '}
          <Link to={`/prototypes/${proto.id}/test/${test.id}`}>Add what this test ran with</Link>
        </p>
      )}
      {filled.length > 0 && (
        <dl className="pt-values num">
          {filled.map((d) => (
            <div key={d.id} data-changed={changedIds.has(d.id) || undefined}>
              <dt>{d.name}</dt>
              <dd>
                {d.kind === 'choice' && <Swatch option={String(test.values[d.id])} />}
                {fmtValue(d, test.values[d.id])}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="pt-test__actions">
        <Link to={`/prototypes/${proto.id}/test/${test.id}`} className="q-btn q-btn--small">
          <Icon name="edit" size={18} /> Edit
        </Link>
        {prev && (
          <Link to={`/prototypes/${proto.id}/compare?n=${prev.n},${test.n}`} className="q-btn q-btn--small">
            <Icon name="compare" size={18} /> vs test {prev.n}
          </Link>
        )}
        {clip?.path && (
          <button type="button" className={`q-btn q-btn--small${ready ? ' q-btn--main' : ''}`} onClick={share}>
            <Icon name="share" size={18} /> {sharing != null ? `Making the video ${Math.round(sharing * 100)}%` : ready ? 'Video ready, share it' : 'Share with parameters'}
          </button>
        )}
        {canDelete && (
          <button type="button" className="icon-btn" aria-label="More" aria-expanded={open} onClick={() => (setOpen(!open), setMoving(false))}>
            <Icon name="more" />
          </button>
        )}
        {open && others.length > 0 && !moving && (
          <button type="button" className="q-btn q-btn--small" onClick={() => setMoving(true)}>
            Move to another prototype
          </button>
        )}
        {open && moving && (
          <Select
            className="field--inline"
            label="Move the test to"
            placeholder="Move it to…"
            value=""
            onChange={move}
            options={others.map((p) => ({ value: p.id, label: p.name, group: scopeOf(p) === 'none' ? 'No subsystem yet' : subLabel(scopeOf(p), subs) }))}
          />
        )}
        {open && (
          <button type="button" className="q-btn q-btn--small" onClick={remove}>
            <Icon name="trash" size={18} /> Delete
          </button>
        )}
      </div>
    </article>
  )
}
