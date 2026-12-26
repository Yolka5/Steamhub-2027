import { useEffect, useRef, useState } from 'react'
import { nav } from '../lab/state'
import type { Lang, Words } from './catalog'
import { Pick, Slide, Tabs } from './controls'
import { READY, useDrawing, type Model } from './drawing'
import type { Spec, Tag, Vals } from './kit'
import type { Scene } from './scene'

// Turns what a drawing says about itself (kit.ts) into the big one at the top of an article, with its
// controls, and the small one on a card.

function model(spec: Spec, scene: Scene, now: { v: Vals; runs: number; first: boolean }, card: boolean, show?: (scene: Scene, tags: Tag[]) => void): Model {
  const step = spec.make(scene)
  let tags: Tag[] = []
  return {
    ...spec.view,
    ...(card ? spec.card : {}),
    step: (dt, time, still) => {
      const starting = now.first && !still
      if (now.first && time > READY + 0.5) {
        now.first = false
        if (!still) now.runs++
      }
      const r = step({ dt, time, still, v: now.v, runs: now.runs })
      tags = r.tags ?? []
      return { belts: r.belts ?? [], busy: r.busy || starting }
    },
    after: show && ((s) => show(s, tags)),
  }
}

export function SpecHero({ spec, t, lang, ready }: { spec: Spec; t: Words; lang: Lang; ready: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [v, setV] = useState(spec.start)
  const now = useRef({ v: spec.start, runs: 0, first: !!spec.first })
  const w = spec.words[lang]
  const { failed, handle, turning } = useDrawing(
    canvas,
    (scene) =>
      model(spec, scene, now.current, false, (s, tags) => {
        for (const tag of tags) {
          const el = box.current?.querySelector<HTMLElement>(`[data-tag="${tag.id}"]`)
          if (!el) continue
          const [x, y] = s.spot(tag.at)
          el.style.opacity = String(tag.on)
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${0.8 + tag.on * 0.2})`
        }
      }),
    { ready },
  )
  const set = (id: string, x: number) => {
    const next = { ...now.current.v, [id]: x }
    now.current.v = next
    setV(next)
    handle.wake()
  }
  const line = spec.line?.(v, w)
  const meters = spec.meters?.(v, w)
  return (
    <>
      <div ref={box} className="hbx-draw hbx-hero" dir="ltr">
        {failed && <p className="hbx-draw__none">{t.no3d}</p>}
        <canvas ref={canvas} {...turning} />
        {spec.tags?.map((id) => (
          <span key={id} data-tag={id} data-on={String(v.year) === id || undefined} className="hbx-tag" dir={t.dir}>
            {w[id]}
          </span>
        ))}
      </div>
      <div className="hbx-ctl" data-roll="">
        {spec.controls.map((c) => {
          if (c.kind === 'slide') return <Slide key={c.id} label={w[c.id]} value={v[c.id]} min={c.min} max={c.max} step={c.step} shown={<bdi>{c.show(v[c.id], w)}</bdi>} onChange={(x) => set(c.id, x)} />
          if (c.kind === 'run')
            return (
              <button
                key="run"
                type="button"
                className="hbx-run"
                onClick={() => {
                  now.current.first = false
                  now.current.runs++
                  handle.wake()
                }}
              >
                {w.run}
              </button>
            )
          const names = Array.from({ length: c.n }, (_, i) => w[c.id + i])
          if (c.kind === 'tabs') return <Tabs key={c.id} label={w[c.id]} names={names} at={v[c.id]} onPick={(i) => set(c.id, i)} />
          return <Pick key={c.id} label={w[c.id]} value={String(v[c.id])} options={names.map((n, i) => [String(i), n])} onPick={(x) => set(c.id, +x)} />
        })}
        {meters && (
          <div className="hbx-meters">
            {meters.map((m) => (
              <div key={m.name}>
                <span>{m.name}</span>
                <i style={{ ['--to' as string]: m.to }} />
                <span dir={t.dir}>
                  <b>{m.value}</b> {m.unit}
                </span>
              </div>
            ))}
          </div>
        )}
        {line && (
          <p key={line} className="hbx-ctl__line">
            {line}
          </p>
        )}
        <p className="hbx-ctl__note">{w.note}</p>
      </div>
    </>
  )
}

/** The same drawing on a card: it plays while somebody points at it. */
export function specCard(spec: Spec) {
  return (scene: Scene): Model => {
    const now = { v: spec.start, runs: 0, first: false }
    return {
      ...model(spec, scene, now, true),
      play: (on) => {
        now.v = on ? { ...spec.start, ...spec.play.v } : spec.start
        if (on && spec.play.run) now.runs++
      },
    }
  }
}

/** Starting the drawings is heavy, so they wait until the laser is through the page's title. */
export function useNear(ref: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && nav.cut.then(() => setNear(true)), { rootMargin: '500px' })
    io.observe(ref.current!)
    return () => io.disconnect()
  }, [near, ref])
  return near
}
