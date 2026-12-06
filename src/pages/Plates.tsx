import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AddPlate, PlateRows } from '../components/PlateStock'
import { LoadError, Sheet } from '../components/ui'
import { codeMatches, codeQuery, MATERIALS, plateArea, tText, usePlates, useSheetSetting } from '../lib/plates'

// CNC plate stock. Every plate has a number written on it (AL07, PC02, WD13), given when it's
// added, like tube stock. Found by number, or by material, thickness and size. The CNC team taps
// Partly used or Gone after a cut. A photo of each plate is optional, taken straight from the camera.

export default function Plates() {
  const { plates, loading, error, setPlates, reload } = usePlates()
  const { setting } = useSheetSetting()
  const [params, setParams] = useSearchParams()
  const t = params.get('t')
  const material = params.get('mat')
  const showGone = params.get('gone') === '1'
  const search = params.get('q') ?? ''
  const [adding, setAdding] = useState(false)

  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }

  const materials = useMemo(() => [...new Set(plates.map((p) => p.material))].sort(), [plates])
  const inMaterial = plates.filter((p) => !material || p.material === material)

  // One card per material and thickness: how many usable plates and how much area.
  const sums = useMemo(() => {
    const by = new Map<string, { mat: string; t: number; n: number; partly: number; m2: number }>()
    for (const p of inMaterial) {
      if (p.state === 'gone') continue
      const k = `${p.material}|${p.thickness}`
      const s = by.get(k) ?? { mat: p.material, t: p.thickness, n: 0, partly: 0, m2: 0 }
      s.n++
      if (p.state === 'partly_used') s.partly++
      // A partly used plate counts for half: there's some left, nobody knows how much.
      s.m2 += plateArea(p) * (p.state === 'partly_used' ? 0.5 : 1)
      by.set(k, s)
    }
    return [...by.values()].sort((a, b) => MATERIALS.indexOf(a.mat as never) - MATERIALS.indexOf(b.mat as never) || a.t - b.t)
  }, [inMaterial])

  // A number typed in the search finds that plate wherever it is, gone ones too.
  const cq = codeQuery(search)
  const list = cq
    ? plates.filter((p) => codeMatches(p.code, cq))
    : inMaterial
        .filter((p) => !t || p.thickness === Number(t))
        .filter((p) => showGone || p.state !== 'gone')
        .sort((a, b) => a.thickness - b.thickness || plateArea(a) - plateArea(b) || (a.code ?? '').localeCompare(b.code ?? ''))

  const low = setting?.low_m2 ?? 0.5

  return (
    <div className="page">
      <div className="page__head">
        <h1 className="page__title">Plates</h1>
        <div className="page__actions">
          <Link to="/stock/end-mills" className="q-btn">
            End mills
          </Link>
          <button type="button" className="q-btn q-btn--main" onClick={() => setAdding(true)}>
            Add plate
          </button>
        </div>
      </div>

      {plates.length > 0 && (
        <input
          className="field plates-search num"
          type="search"
          enterKeyHint="search"
          placeholder="Plate number, like AL07"
          aria-label="Find a plate by its number"
          value={search}
          onChange={(e) => set('q', e.target.value)}
        />
      )}

      {!cq && materials.length > 1 && (
        <div className="picks picks--seg plates-mat" role="radiogroup" aria-label="Material">
          {[null, ...materials].map((m) => (
            <button key={m ?? 'all'} type="button" role="radio" className="pick" aria-checked={material === m} onClick={() => set('mat', m)}>
              {m ?? 'All'}
            </button>
          ))}
        </div>
      )}

      {error && !plates.length ? (
        <LoadError onRetry={reload} />
      ) : loading ? (
        <p className="soft">Loading</p>
      ) : plates.length === 0 ? (
        <div className="mfg-empty">
          <p className="empty">No plates yet.</p>
          <p className="soft">Add plates as you count them. Each gets a number to write on it; a photo is optional.</p>
        </div>
      ) : (
        <>
          {!cq && (
            <div className="plate-sums">
              {sums.map((s) => (
                <button
                  key={`${s.mat}|${s.t}`}
                  type="button"
                  className="plate-sum"
                  aria-pressed={t === String(s.t) && (!material || material === s.mat)}
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    if (t === String(s.t)) next.delete('t')
                    else {
                      next.set('t', String(s.t))
                      if (materials.length > 1) next.set('mat', s.mat)
                    }
                    setParams(next, { replace: true })
                  }}
                >
                  <span className="plate-sum__t num">{tText(s.t)} mm</span>
                  {!material && materials.length > 1 && <span className="small strong">{s.mat}</span>}
                  <span className="soft small num">
                    {s.n} {s.n === 1 ? 'plate' : 'plates'}
                    {s.partly ? `, ${s.partly} partly used` : ''}
                  </span>
                  <span className="plate-sum__m2 num">{s.m2.toFixed(2)} m²</span>
                  {s.m2 < low && <span className="tag tag--reserved">Low stock</span>}
                </button>
              ))}
            </div>
          )}

          <div className="mfg-bar-head plates-head">
            <h2 className="section__title">
              {cq ? 'Found' : t ? `${tText(Number(t))} mm${material ? ` ${material}` : ''}` : material ? `All ${material.toLowerCase()}` : 'All plates'}
            </h2>
            {!cq && (
              <label className="check">
                <input type="checkbox" checked={showGone} onChange={(e) => set('gone', e.target.checked ? '1' : null)} />
                Show gone
              </label>
            )}
          </div>
          {cq && list.length === 0 && <p className="empty">No plate with that number.</p>}
          <PlateRows list={list} setPlates={setPlates} />
        </>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add plates">
        {adding && (
          <AddPlate
            plates={plates}
            start={material && MATERIALS.includes(material as never) ? material : 'Aluminum'}
            onSaved={(p) => setPlates((cur) => [...cur.filter((x) => x.id !== p.id), p])}
            onRemoved={(id) => setPlates((cur) => cur.filter((x) => x.id !== id))}
            onDone={() => setAdding(false)}
          />
        )}
      </Sheet>
    </div>
  )
}
