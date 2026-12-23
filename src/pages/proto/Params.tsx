import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Sheet, useToast } from '../../components/ui'
import { Select } from '../../components/Select'
import {
  addLibItems,
  addParam,
  defsToItem,
  deleteParam,
  fmtValue,
  labelField,
  libPresent,
  libRepeats,
  libSuggestions,
  nextLabel,
  paramsOf,
  saveLibItem,
  scopeOf,
  subLabel,
  updateParam,
  useLibrary,
  usePrototypes,
  useSeasons,
  type LibItem,
  type ParamDef,
  type ParamKind,
  type Prototype,
  type Value,
} from '../../lib/proto'
import { Indicator } from '../../components/Indicator'

// The parameters panel on a prototype. Shared ones belong to the subsystem, so every prototype of
// it shows the same names and lines up in Compare. Own ones belong to this prototype only.

const KINDS: { value: ParamKind; label: string }[] = [
  { value: 'number', label: 'Number' },
  { value: 'choice', label: 'Choice' },
  { value: 'text', label: 'Text' },
  { value: 'bool', label: 'Yes / no' },
]

export function ParamsPanel({ proto, params, current, subName }: { proto: Prototype; params: ParamDef[]; current: Record<string, Value>; subName: string | null }) {
  const toast = useToast()
  const [editing, setEditing] = useState<ParamDef | 'new' | null>(null)
  const [another, setAnother] = useState<LibItem | 'pick' | null>(null)
  const [tool, setTool] = useState<'copy' | 'save' | null>(null)
  const shared = params.filter((d) => !d.prototype_id)
  const own = params.filter((d) => d.prototype_id)
  const library = useLibrary().items
  const suggestions = libSuggestions(library, params).slice(0, 6)
  const repeats = libRepeats(library, params)
  const hasSub = proto.subsystem_number != null || !!proto.project_sub
  const nameOf = (id: string) => params.find((d) => d.id === id)?.name ?? 'another parameter'

  const quickAdd = async (item: (typeof library)[number]) => {
    const res = await addLibItems(proto, [item], params)
    if (res.error) toast(res.error)
  }

  const row = (d: ParamDef) => (
    <li key={d.id}>
      <button type="button" className="row pt-param" onClick={() => setEditing(d)}>
        <span className="row__main">
          <span className="pt-param__name">
            {d.name}
            {d.key && <span className="tag tag--reserved">Key</span>}
          </span>
          <span className="soft small">
            {d.kind === 'choice' ? d.options.join(', ') : (KINDS.find((k) => k.value === d.kind)?.label ?? '') + (d.unit ? `, ${d.unit}` : '')}
            {d.only_if ? ` · only when ${nameOf(d.only_if.def)} is ${d.only_if.is.join(' or ')}` : ''}
          </span>
        </span>
        <span className="row__end num">{fmtValue(d, current[d.id])}</span>
      </button>
    </li>
  )

  return (
    <section className="pt-panel">
      <div className="mfg-bar-head">
        <h2 className="section__title">Parameters</h2>
        <button type="button" className="q-btn q-btn--small" onClick={() => setEditing('new')}>
          <Icon name="plus" size={18} /> Add
        </button>
      </div>
      {params.length === 0 && <p className="soft small">What you change between tests: compression, roller size, wheels, speed. Values shown are from the last test.</p>}
      {shared.length > 0 && (
        <>
          {own.length > 0 && <p className="soft small pt-panel__label">Shared with every {subName ?? 'subsystem'} prototype</p>}
          <ul className="rows">{shared.map(row)}</ul>
        </>
      )}
      {own.length > 0 && (
        <>
          <p className="soft small pt-panel__label">Only this prototype</p>
          <ul className="rows">{own.map(row)}</ul>
        </>
      )}
      {suggestions.length + repeats.length > 0 && (
        <div className="chips pt-suggest">
          {suggestions.map((item) => (
            <button key={item.id} type="button" className="chip" onClick={() => quickAdd(item)} title={item.fields.map((f) => f.name).join(', ')}>
              + {item.name}
            </button>
          ))}
          {repeats.map((item) => (
            <button key={`again-${item.id}`} type="button" className="chip" onClick={() => setAnother(item)} title={`A second set: ${item.fields.map((f) => f.name.toLowerCase()).join(', ')}`}>
              + Another {item.name.toLowerCase()}
            </button>
          ))}
        </div>
      )}
      <div className="pt-param-tools">
        {libPresent(library, params).length > 0 && (
          <button type="button" className="text-btn" onClick={() => setAnother('pick')}>
            Another set of…
          </button>
        )}
        <button type="button" className="text-btn" onClick={() => setTool('copy')}>
          Copy from a prototype
        </button>
        {params.length > 0 && (
          <button type="button" className="text-btn" onClick={() => setTool('save')}>
            Save as a library set
          </button>
        )}
      </div>
      <p className="soft small">
        <Link to="/prototypes/library">Parameter library</Link>: what these buttons add and what new subsystems start with.
      </p>
      {hasSub && params.length > 0 && <p className="soft small">Parameters you add are shared with every {subName ?? 'subsystem'} prototype, so they line up in Compare.</p>}

      <Sheet open={another != null} onClose={() => setAnother(null)} title={another && another !== 'pick' ? `Another ${another.name.toLowerCase()}` : 'Another set'}>
        {another && <AnotherForm proto={proto} item={another === 'pick' ? null : another} choices={libPresent(library, params)} params={params} onDone={() => setAnother(null)} />}
      </Sheet>
      <Sheet open={tool === 'copy'} onClose={() => setTool(null)} title="Copy parameters">
        {tool === 'copy' && <CopyForm proto={proto} params={params} onDone={() => setTool(null)} />}
      </Sheet>
      <Sheet open={tool === 'save'} onClose={() => setTool(null)} title="Save as a library set">
        {tool === 'save' && <SaveSetForm params={params} library={library} onDone={() => setTool(null)} />}
      </Sheet>
      <Sheet open={editing != null} onClose={() => setEditing(null)} title={editing === 'new' ? 'New parameter' : 'Parameter'}>
        {editing && <ParamForm proto={proto} def={editing === 'new' ? null : editing} params={params} subName={subName} onDone={() => setEditing(null)} />}
      </Sheet>
    </section>
  )
}

export function ParamForm({ proto, def, params, subName, onDone }: { proto: Prototype; def: ParamDef | null; params: ParamDef[]; subName: string | null; onDone: () => void }) {
  const toast = useToast()
  const hasSub = proto.subsystem_number != null || !!proto.project_sub
  const [name, setName] = useState(def?.name ?? '')
  const [unit, setUnit] = useState(def?.unit ?? '')
  const [kind, setKind] = useState<ParamKind>(def?.kind ?? 'number')
  const [options, setOptions] = useState(def?.options.join(', ') ?? '')
  const [key, setKey] = useState(def?.key ?? params.filter((d) => d.key).length < 3)
  const [shared, setShared] = useState(def ? !def.prototype_id : hasSub)
  const [whenDef, setWhenDef] = useState(def?.only_if?.def ?? '')
  const [whenIs, setWhenIs] = useState(def?.only_if?.is[0] ?? '')
  const choices = params.filter((d) => d.kind === 'choice' && d.id !== def?.id)
  const whenOptions = choices.find((d) => d.id === whenDef)?.options ?? []
  const [confirm, setConfirm] = useState(false)

  const save = async () => {
    if (!name.trim()) return toast('Give it a name, like Compression')
    const opts = options
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
    if (kind === 'choice' && opts.length < 2) return toast('List at least two choices, split by commas')
    if (kind === 'number' && opts.some((o) => !Number.isFinite(Number(o)))) return toast('Sizes are numbers, split by commas: 2, 2.25, 3')
    const row = {
      name: name.trim(),
      unit: kind === 'number' ? unit.trim() : '',
      kind,
      options: kind === 'choice' || kind === 'number' ? opts : [],
      only_if: whenDef && whenIs ? { def: whenDef, is: [whenIs] } : null,
      key,
      prototype_id: shared && hasSub ? null : proto.id,
      season: proto.season,
      subsystem_number: proto.subsystem_number,
      ...(proto.project_sub ? { project_sub: proto.project_sub } : {}),
    }
    const res = def ? await updateParam(def.id, row) : await addParam(row, params)
    if (res.error) return toast(res.error)
    onDone()
  }

  const move = async (dir: -1 | 1) => {
    if (!def) return
    const group = params.filter((d) => !!d.prototype_id === !!def.prototype_id)
    // From the list as it is now: `def` is how it was when the window opened, before earlier moves.
    const i = group.findIndex((d) => d.id === def.id)
    const other = group[i + dir]
    if (!other) return toast(dir < 0 ? 'Already first' : 'Already last')
    const res = await Promise.all([updateParam(def.id, { position: other.position }), updateParam(other.id, { position: group[i].position })])
    const why = res.find((r) => r.error)?.error
    if (why) toast(why)
  }

  const line = params.filter((d) => !!d.prototype_id === !!def?.prototype_id)
  const place = line.findIndex((d) => d.id === def?.id) + 1

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="dims">
        <label className="ctl">
          <span className="ctl__name">Name</span>
          <input className="field" data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Compression" />
        </label>
        {kind === 'number' && (
          <label className="ctl">
            <span className="ctl__name">Unit</span>
            <input className="field" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="mm" />
          </label>
        )}
      </div>
      <div className="ctl">
        <span className="ctl__name">Kind</span>
        <div className="picks picks--seg" role="radiogroup" aria-label="Kind">
          <Indicator />
          {KINDS.map((k) => (
            <button key={k.value} type="button" role="radio" className="pick" aria-checked={kind === k.value} onClick={() => setKind(k.value)}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      {kind === 'choice' && (
        <label className="ctl">
          <span className="ctl__name">Choices</span>
          <input className="field" value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Green 35A, Orange 40A, Blue 50A" />
          <span className="soft small">Split by commas. A test can type a new one, and it joins this list.</span>
        </label>
      )}
      {kind === 'number' && (
        <label className="ctl">
          <span className="ctl__name">Sizes to tap (optional)</span>
          <input className="field num" value={options} onChange={(e) => setOptions(e.target.value)} placeholder="2, 2.25, 2.5, 3, 4" />
          <span className="soft small">Shown as buttons on a test. Any other number can still be typed.</span>
        </label>
      )}
      {choices.length > 0 && (
        <div className="ctl">
          <span className="ctl__name">Show only when (optional)</span>
          <div className="dims">
            <Select
              value={whenDef}
              onChange={(v) => {
                setWhenDef(v)
                setWhenIs('')
              }}
              options={[{ value: '', label: 'Always shown' }, ...choices.map((d) => ({ value: d.id, label: d.name }))]}
            />
            {whenDef && <Select value={whenIs} onChange={setWhenIs} placeholder="is…" options={whenOptions.map((o) => ({ value: o, label: `is ${o}` }))} />}
          </div>
          <span className="soft small">Like Compliant color, shown only when Wheel type is Compliant.</span>
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={key} onChange={(e) => setKey(e.target.checked)} />
        Key parameter: shown on cards and on the video
      </label>
      {hasSub && (
        <label className="check">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          Shared with every {subName ?? 'subsystem'} prototype
        </label>
      )}
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {def ? 'Save parameter' : 'Add parameter'}
      </button>
      {def && (
        <div className="pt-form-foot">
          <button type="button" className="q-btn q-btn--small" onClick={() => move(-1)}>
            <Icon name="up" size={18} /> Move up
          </button>
          <button type="button" className="q-btn q-btn--small" onClick={() => move(1)}>
            <Icon name="down" size={18} /> Move down
          </button>
          {place > 0 && (
            <span className="soft small num" role="status">
              {place} of {line.length}
            </span>
          )}
          {confirm ? (
            <button
              type="button"
              className="q-btn q-btn--small q-btn--danger"
              onClick={async () => {
                const res = await deleteParam(def.id)
                if (res.error) return toast(res.error)
                onDone()
              }}
            >
              Delete parameter
            </button>
          ) : (
            <button type="button" className="text-btn" onClick={() => setConfirm(true)}>
              Delete
            </button>
          )}
        </div>
      )}
      {def && confirm && !def.prototype_id && <p className="soft small">It goes from every {subName ?? 'subsystem'} prototype, and tests stop showing its values.</p>}
    </form>
  )
}

/**
 * Another set of a library item on one prototype (2026-12-06): a second kind of wheel, a second
 * motor. It gets its own name, so each set has its own values on a test and its own line in Compare.
 */
function AnotherForm({ proto, item: given, choices, params, onDone }: { proto: Prototype; item: LibItem | null; choices: LibItem[]; params: ParamDef[]; onDone: () => void }) {
  const [picked, setPicked] = useState<LibItem>(given ?? choices[0])
  const item = given ?? picked
  return (
    <>
      {!given && (
        <div className="ctl">
          <span className="ctl__name">Which set</span>
          <Select value={item.id} onChange={(v) => setPicked(choices.find((c) => c.id === v) ?? choices[0])} options={choices.map((c) => ({ value: c.id, label: c.name }))} />
        </div>
      )}
      <AnotherName key={item.id} proto={proto} item={item} params={params} onDone={onDone} />
    </>
  )
}

function AnotherName({ proto, item, params, onDone }: { proto: Prototype; item: LibItem; params: ParamDef[]; onDone: () => void }) {
  const toast = useToast()
  const [label, setLabel] = useState(() => nextLabel(item, params))
  const [busy, setBusy] = useState(false)
  const names = item.fields.map((f) => labelField(item, f.name, label || item.name))
  const taken = names.filter((n) => params.some((d) => d.name.toLowerCase() === n.toLowerCase()))

  const save = async () => {
    if (!label.trim()) return toast(`Give it a name, like ${/wheel/i.test(item.name) ? 'Top roller' : `${item.name} 2`}`)
    if (taken.length === names.length) return toast('That name is already on this prototype')
    setBusy(true)
    const res = await addLibItems(proto, [item], params, label)
    setBusy(false)
    if (res.error) return toast(res.error)
    onDone()
  }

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
        <input className="field" data-autofocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder={/wheel/i.test(item.name) ? 'Top roller' : `${item.name} 2`} />
        <span className="soft small">Where it is or what it does: {/motor/i.test(item.name) ? 'Feeder motor, Shooter motor' : /wheel/i.test(item.name) ? 'Top roller, Back wheels' : 'Top roller, Left side, Stage 2'}.</span>
      </label>
      <p className="soft small">Adds {names.join(', ')}.</p>
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy}>
        {busy ? 'Adding' : `Add ${label.trim() || item.name.toLowerCase()}`}
      </button>
    </form>
  )
}

/**
 * Copy parameters from another prototype (2026-12-06): pick one, tick what to bring, and they're
 * added here the way + chips add them. Names already here are skipped.
 */
function CopyForm({ proto, params, onDone }: { proto: Prototype; params: ParamDef[]; onDone: () => void }) {
  const toast = useToast()
  const { prototypes, params: all } = usePrototypes(proto.season)
  const { subsystemsOf } = useSeasons()
  const subs = subsystemsOf(proto.season)
  const [from, setFrom] = useState('')
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const have = new Set(params.map((d) => d.name.toLowerCase()))
  const others = prototypes.filter((p) => p.id !== proto.id && paramsOf(p, all).some((d) => !have.has(d.name.toLowerCase())))
  const src = others.find((p) => p.id === from)
  const defs = src ? paramsOf(src, all).filter((d) => !have.has(d.name.toLowerCase())) : []
  const chosen = defs.filter((d) => !skip.has(d.id))

  const save = async () => {
    if (!chosen.length) return toast('Tick at least one')
    setBusy(true)
    // A ticked "only when" parameter brings the one it depends on, or it would never show.
    const ids = new Set(chosen.map((d) => d.id))
    const take = defs.filter((d) => ids.has(d.id) || chosen.some((c) => c.only_if?.def === d.id))
    const res = await addLibItems(proto, [defsToItem(take, 'copy')], params)
    setBusy(false)
    if (res.error) return toast(res.error)
    toast(`${take.length} ${take.length === 1 ? 'parameter' : 'parameters'} copied`)
    onDone()
  }

  if (!others.length) return <p className="soft">No other prototype this season has parameters this one doesn't.</p>
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="ctl">
        <span className="ctl__name">From</span>
        <Select
          value={from}
          placeholder="Pick a prototype"
          onChange={(v) => {
            setFrom(v)
            setSkip(new Set())
          }}
          options={others.map((p) => ({ value: p.id, label: `${p.name}${scopeOf(p) !== 'none' ? ` · ${subLabel(scopeOf(p), subs)}` : ''}` }))}
        />
      </div>
      {defs.length > 0 && (
        <div className="ctl">
          <span className="ctl__name">Parameters</span>
          <div className="pt-ticks">
            {defs.map((d) => (
              <label key={d.id} className="check">
                <input
                  type="checkbox"
                  checked={!skip.has(d.id)}
                  onChange={() =>
                    setSkip((cur) => {
                      const n = new Set(cur)
                      if (n.has(d.id)) n.delete(d.id)
                      else n.add(d.id)
                      return n
                    })
                  }
                />
                <span>
                  {d.name}
                  <span className="soft small">{d.kind === 'choice' ? ` · ${d.options.join(', ')}` : d.unit ? ` · ${d.unit}` : ''}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy || !chosen.length}>
        {busy ? 'Copying' : chosen.length ? `Copy ${chosen.length} ${chosen.length === 1 ? 'parameter' : 'parameters'}` : 'Copy'}
      </button>
    </form>
  )
}

/**
 * Save some of this prototype's parameters as a library set (2026-12-06), so the next prototype
 * adds them with one tap, or a subsystem starts with them.
 */
function SaveSetForm({ params, library, onDone }: { params: ParamDef[]; library: LibItem[]; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [starter, setStarter] = useState('')
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!name.trim()) return toast('Give the set a name, like Pneumatics')
    if (library.some((i) => i.name.toLowerCase() === name.trim().toLowerCase())) return toast('The library has a set with that name')
    const chosen = params.filter((d) => pick.has(d.id))
    if (!chosen.length) return toast('Tick at least one parameter')
    setBusy(true)
    const item = defsToItem(chosen, name.trim())
    const res = await saveLibItem({
      name: name.trim(),
      fields: item.fields.map((f) => ({ ...f, only_if: f.only_if ?? null })),
      starter_for: starter
        .split(',')
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean),
      position: Math.max(0, ...library.map((i) => i.position)) + 1,
    })
    setBusy(false)
    if (res.error) return toast(res.error)
    toast(`${name.trim()} is in the library`)
    onDone()
  }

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
        <input className="field" data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Pneumatics" />
      </label>
      <div className="ctl">
        <span className="ctl__name">Parameters in it</span>
        <div className="pt-ticks">
          {params.map((d) => (
            <label key={d.id} className="check">
              <input
                type="checkbox"
                checked={pick.has(d.id)}
                onChange={() =>
                  setPick((cur) => {
                    const n = new Set(cur)
                    if (n.has(d.id)) n.delete(d.id)
                    else n.add(d.id)
                    return n
                  })
                }
              />
              {d.name}
            </label>
          ))}
        </div>
      </div>
      <label className="ctl">
        <span className="ctl__name">New subsystems start with it (optional)</span>
        <input className="field" value={starter} onChange={(e) => setStarter(e.target.value)} placeholder="intake, climber" />
        <span className="soft small">Words in a subsystem's name, split by commas. Empty: added only with its + button.</span>
      </label>
      <button type="submit" className="q-btn q-btn--main q-btn--wide" disabled={busy}>
        {busy ? 'Saving' : 'Save to the library'}
      </button>
    </form>
  )
}

