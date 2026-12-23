import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Poster, ProtoStatusTag, ResultTag } from '../../components/proto'
import { Select } from '../../components/Select'
import { LoadError, Sheet, useBusy, useToast } from '../../components/ui'
import { useWho } from '../../lib/auth'
import { ago } from '../../lib/mfg'
import { createPrototype, keyLines, paramsOf, scopeColumns, scopeOf, STATUS_WORD, STATUSES, subLabel, subOptions, usePrototypes, useSeasons, type Prototype, type ProtoStatus, type ProtoSub, type Test } from '../../lib/proto'
import { Indicator } from '../../components/Indicator'

// Every prototype of the season, grouped by subsystem. Filters live in the URL.

export default function Prototypes() {
  const [q, setQ] = useSearchParams()
  const { seasons, current, subsystemsOf } = useSeasons()
  const season = Number(q.get('season')) || current
  const { prototypes, tests, params, loading, error, reload } = usePrototypes(season)
  const subs = subsystemsOf(season)
  // ?new=1 opens New prototype straight away (from the season card on Home).
  const [adding, setAdding] = useState(q.get('new') === '1')
  const navigate = useNavigate()

  const subFilter = q.get('sub') // a subsystem key (scopeOf), "none" or null for all
  const status = (q.get('status') as ProtoStatus | null) ?? null
  const showDropped = q.get('dropped') === '1'
  const set = (k: string, v: string | null) => {
    const n = new URLSearchParams(q)
    if (v == null || v === '') n.delete(k)
    else n.set(k, v)
    setQ(n, { replace: true })
  }

  const find = (q.get('q') ?? '').trim().toLowerCase()
  const shown = prototypes.filter(
    (p) =>
      (!find || [p.name, p.concept, subLabel(scopeOf(p), subs)].some((x) => x.toLowerCase().includes(find))) &&
      (status ? p.status === status : showDropped || p.status !== 'dropped') &&
      (subFilter == null || scopeOf(p) === subFilter),
  )
  // Season subsystems in number order, then the projects' in the picker's order, then no subsystem.
  const rank = (k: string) => (k === 'none' ? 1e9 : (subs.findIndex((s) => s.key === k) + 1 || 1e8))
  const groupKeys = [...new Set(shown.map(scopeOf))].sort((a, b) => rank(a) - rank(b))
  const testsOf = (id: string) => tests.filter((t) => t.prototype_id === id).sort((a, b) => b.n - a.n)
  const dropped = prototypes.filter((p) => p.status === 'dropped').length

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Prototypes</h1>
        <div className="page__actions">
          <Link to="/prototypes/record" className="q-btn">
            <Icon name="video" size={18} /> Record a test
          </Link>
          <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
            New prototype
          </button>
        </div>
      </div>

      <div className="mfg-filters">
        {prototypes.length > 1 && (
          <input className="field mfg-find" type="search" placeholder="Name, idea or subsystem" aria-label="Search the prototypes" value={q.get('q') ?? ''} onChange={(e) => set('q', e.target.value)} />
        )}
        {seasons.length > 1 && (
          <Select className="field--inline" value={String(season)} onChange={(v) => set('season', v === String(current) ? null : v)} options={seasons.map((s) => ({ value: String(s), label: `${s} season` }))} />
        )}
        <Select
          className="field--inline"
          value={subFilter ?? ''}
          onChange={(v) => set('sub', v)}
          options={[{ value: '', label: 'All subsystems' }, ...subOptions(subs), { value: 'none', label: 'No subsystem yet' }]}
        />
        <div className="picks picks--seg picks--wrap" role="radiogroup" aria-label="Status">
          <Indicator />
          {[null, ...STATUSES.filter((s) => s !== 'dropped')].map((s) => (
            <button key={s ?? 'all'} type="button" role="radio" className="pick" aria-checked={status === s} onClick={() => set('status', s)}>
              {s ? STATUS_WORD[s] : 'All'}
            </button>
          ))}
        </div>
        {dropped > 0 && !status && (
          <label className="check">
            <input type="checkbox" checked={showDropped} onChange={(e) => set('dropped', e.target.checked ? '1' : null)} />
            Show dropped ({dropped})
          </label>
        )}
      </div>

      {error && !prototypes.length ? (
        <LoadError onRetry={reload} />
      ) : loading ? (
        <p className="soft">Loading</p>
      ) : prototypes.length === 0 ? (
        <div className="mfg-empty">
          <h2 className="section__title">Start your first prototype</h2>
          <p className="soft">One prototype per idea you build, like "2 rollers over the bumper". Each test is a video with the parameters it ran with.</p>
          <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
            New prototype
          </button>
        </div>
      ) : shown.length === 0 ? (
        <p className="soft">No prototypes match these filters.</p>
      ) : (
        groupKeys.map((n) => {
          const list = shown.filter((p) => scopeOf(p) === n)
          const tested = list.filter((p) => testsOf(p.id).length > 0)
          const sub = subs.find((s) => s.key === n)
          return (
            <section key={n} className="mfg-group">
              <div className="mfg-group__head">
                <h2 className="section__title">{subLabel(n, subs)}</h2>
                {sub?.project_sub && <span className="soft small">{sub.robotName}</span>}
                <Link className="soft small" to={`/prototypes/summary?sub=${n}${season !== current ? `&season=${season}` : ''}`}>
                  Season summary
                </Link>
                {sub && (
                  <Link className="soft small" to={`/manufacturing/s/${sub.id}`}>
                    In Manufacturing
                  </Link>
                )}
                {tested.length >= 2 && (
                  <Link className="q-btn q-btn--small mfg-group__print" to={`/prototypes/compare?ids=${tested.slice(0, 4).map((p) => p.id).join(',')}`}>
                    <Icon name="compare" size={18} /> Compare
                  </Link>
                )}
              </div>
              <div className="pt-cards">
                {list.map((p) => (
                  <ProtoCard key={p.id} p={p} tests={testsOf(p.id)} lines={keyLinesFor(p, testsOf(p.id)[0], params)} />
                ))}
              </div>
            </section>
          )
        })
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="New prototype">
        <NewPrototype
          season={season}
          subs={subs}
          defaultSub={subFilter && subFilter !== 'none' ? subFilter : null}
          onDone={(p) => {
            setAdding(false)
            navigate(`/prototypes/${p.id}`)
          }}
        />
      </Sheet>
    </div>
  )
}

const keyLinesFor = (p: Prototype, last: Test | undefined, params: Parameters<typeof paramsOf>[1]) => (last ? keyLines(paramsOf(p, params), last.values).slice(0, 3) : [])

function ProtoCard({ p, tests, lines }: { p: Prototype; tests: Test[]; lines: string[] }) {
  const last = tests[0]
  return (
    <Link to={`/prototypes/${p.id}`} className="pt-card">
      <Poster path={p.cover_path ?? tests.find((t) => t.poster_path)?.poster_path} />
      <span className="pt-card__body">
        <span className="pt-card__top">
          <span className="pt-card__name">{p.name}</span>
          <ProtoStatusTag status={p.status} />
        </span>
        {p.concept && <span className="soft small pt-card__concept">{p.concept}</span>}
        {last ? (
          <span className="small pt-card__last">
            <span className="soft num">
              Test {last.n} · {ago(last.at)}
            </span>{' '}
            <ResultTag result={last.result} />
          </span>
        ) : (
          <span className="soft small">No tests yet</span>
        )}
        {lines.length > 0 && <span className="soft small num pt-card__lines">{lines.join(' · ')}</span>}
      </span>
    </Link>
  )
}

export function NewPrototype({
  season,
  subs,
  defaultSub,
  onDone,
}: {
  season: number
  subs: ProtoSub[]
  /** A subsystem key (scopeOf). */
  defaultSub: string | null
  onDone: (p: Prototype) => void
}) {
  const who = useWho()
  const toast = useToast()
  const [name, setName] = useState('')
  const [sub, setSub] = useState(defaultSub ?? '')
  const [concept, setConcept] = useState('')
  const [busy, run] = useBusy()

  const save = () =>
    run(async () => {
      if (!who) return
      if (!name.trim()) return toast('Give it a name, like "Double roller"')
      const res = await createPrototype({ season, ...scopeColumns(sub || 'none', subs), name: name.trim(), concept: concept.trim() }, who, subs.find((s) => s.key === sub)?.name)
      if (res.error) return toast(res.error)
      onDone(res.data!)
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
        <input className="field" data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Double roller" />
      </label>
      <label className="ctl">
        <span className="ctl__name">Subsystem</span>
        <Select value={sub} onChange={setSub} options={[{ value: '', label: 'No subsystem yet' }, ...subOptions(subs)]} />
        <span className="soft small">
          {subs.length ? "It starts with the subsystem's parameters, so its tests line up with the others." : 'No subsystems this season yet. Add them under Manufacturing → Robots, or pick one later.'}
        </span>
      </label>
      <label className="ctl">
        <span className="ctl__name">Concept</span>
        <input className="field" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="2 rollers, over the bumper" />
      </label>
      <button type="submit" className="q-btn q-btn--main q-btn--wide">
        {busy ? 'Creating' : 'Create prototype'}
      </button>
    </form>
  )
}
