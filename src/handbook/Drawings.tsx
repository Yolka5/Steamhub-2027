import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { reducedMotion } from '../lib/motion'
import { nav } from '../lab/state'
import { MOST, TOOTH, beltdrive } from './beltdrive'
import type { DrawingId, Lang, Words } from './catalog'
import { Pick, Slide } from './controls'
import { READY, clamp, spring, useDrawing, type Model } from './drawing'
import { LIFT, elevator, partsAt, pullAt, type Rig } from './elevator'
import { TRAVEL, gearbox, moveAt, pushAt } from './gearbox'
import type { Spec } from './kit'
import { apart } from './models/apart'
import { arm } from './models/arm'
import { book } from './models/book'
import { cabinet } from './models/cabinet'
import { claw } from './models/claw'
import { conveyor } from './models/conveyor'
import { plateSteps } from './models/plate'
import { proto } from './models/proto'
import { seasons } from './models/seasons'
import { shooter } from './models/shooter'
import { slapdown } from './models/slapdown'
import { winch } from './models/winch'
import type { Scene } from './scene'
import { SpecHero, specCard, useNear } from './Spec'

// Every drawing: big ones you work with at the top of an article, small ones on the cards. The first
// three are written out here; the others only say what they are, in models/.

const SPECS: Partial<Record<DrawingId, Spec>> = { apart, arm, book, cabinet, claw, conveyor, plate: plateSteps, proto, seasons, shooter, slapdown, winch }

interface HeroProps {
  t: Words
  ready: boolean
}

// ---------- Elevator ----------

function ElevatorHero({ t, ready }: HeroProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const grip = useRef<HTMLDivElement>(null)
  const dims = useRef<SVGSVGElement>(null)
  const knob = useRef<HTMLSpanElement>(null)
  const pull = useRef<HTMLSpanElement>(null)
  const [rig, setRig] = useState<Rig>('cascade')
  const s = useRef({ rig: 'cascade' as Rig, shown: 1, want: 0, x: ready ? LIFT * 0.3 : 0, v: 0, stage: 0, held: false, touched: false })

  const { failed, handle, turning } = useDrawing(
    canvas,
    (scene) => {
      const model = elevator(scene)
      const st = s.current
      return {
        high: 1850,
        wide: 1290,
        yaw: -0.56,
        pitch: 0.21,
        step: (dt, time, still) => {
          if (!st.touched) st.want = still ? LIFT * 0.55 : time < READY ? 0 : LIFT * 0.62
          if (still) st.x = st.want
          else spring(st, st.want, st.held ? 840 : st.touched ? 210 : 26, dt)
          st.x = clamp(st.x, 0, LIFT)
          // Between the two riggings the stage slides to where the other one would hold it
          const to = partsAt(st.rig, st.x).stage
          const gap = to - st.stage
          st.stage = Math.abs(gap) < 0.4 || still || st.shown >= 1 ? to : st.stage + gap * Math.min(1, dt * 9)
          st.shown = still ? 1 : Math.min(1, st.shown + dt / 1.15)
          const drawn = Math.min(clamp((time - 2.1) / 1.1, 0, 1), st.shown)
          return { belts: model.pose(st.rig, st.stage, st.x - st.stage, 1 - (1 - drawn) ** 3), busy: st.shown < 1 || st.v !== 0 || st.x !== st.want }
        },
        after: (scene, on, perPx) => {
          const [y0, y1] = [105, 105 + st.x]
          const g = dims.current!
          const line = (id: string, p: number[], q: number[]) => {
            const l = g.querySelector<SVGLineElement>(`[data-l=${id}]`)!
            l.setAttribute('x1', p[0].toFixed(1))
            l.setAttribute('y1', p[1].toFixed(1))
            l.setAttribute('x2', q[0].toFixed(1))
            l.setAttribute('y2', q[1].toFixed(1))
          }
          const [a, b] = [scene.spot([-430, y0, 0]), scene.spot([-430, y1, 0])]
          const [a2, b2] = [scene.spot([-200, y0, 0]), scene.spot([-200, y1, 0])]
          line('main', a, b)
          line('low', a, [a2[0] - 70 / perPx, a2[1]])
          line('high', b, [b2[0] - 70 / perPx, b2[1]])
          const w = canvas.current!.clientWidth
          const pt = pull.current!
          const out = scene.spot([430, 330, 44])
          const px = Math.min(out[0] + 14, w - pt.offsetWidth)
          line('pull', scene.spot([285, 125, 44]), out)
          line('pull2', out, [px, out[1]])
          g.style.opacity = String(on)
          pt.style.opacity = String(on)
          pt.style.transform = `translate(${px}px, ${out[1]}px) translateY(-50%)`
          pt.querySelector('b')!.textContent = String(Math.round(pullAt(st.rig, st.x)))
          const k = knob.current!
          k.style.opacity = String(on)
          k.style.transform = `translate(${Math.max(b[0] + 16, k.offsetWidth)}px, ${b[1]}px) translate(-100%, -50%)`
          k.querySelector('b')!.textContent = String(Math.round(st.x / 5) * 5)
          const h = grip.current!
          const m = scene.spot([0, y1 + 100, 40])
          h.style.transform = `translate(${m[0]}px, ${m[1]}px) translate(-50%, -50%)`
          h.style.setProperty('--size', `${460 / perPx}px`)
          h.setAttribute('aria-valuenow', String(Math.round(st.x)))
        },
      }
    },
    { ready },
  )

  const from = useRef<{ y: number; lift: number } | null>(null)
  const down = (e: PointerEvent) => {
    const st = s.current
    e.currentTarget.setPointerCapture(e.pointerId)
    from.current = { y: e.clientY, lift: st.x }
    Object.assign(st, { held: true, touched: true, want: st.x })
    for (const el of [grip, knob]) el.current!.dataset.held = ''
    handle.wake()
  }
  const move = (e: PointerEvent) => {
    if (!from.current) return
    s.current.want = clamp(from.current.lift - (e.clientY - from.current.y) * handle.perPx, 0, LIFT)
    handle.wake()
  }
  const up = () => {
    from.current = null
    s.current.held = false
    for (const el of [grip, knob]) delete el.current!.dataset.held
    handle.wake()
  }
  const lifting = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up }
  const key = (e: KeyboardEvent) => {
    const by = { ArrowUp: 100, ArrowDown: -100, PageUp: 350, PageDown: -350, Home: -LIFT, End: LIFT }[e.key]
    if (!by) return
    e.preventDefault()
    s.current.touched = true
    s.current.want = clamp(s.current.want + by, 0, LIFT)
    handle.wake()
  }
  const pickRig = (r: Rig) => {
    if (r === rig) return
    setRig(r)
    Object.assign(s.current, { rig: r, shown: 0.001 })
    handle.wake()
  }

  return (
    <>
      <div className="hbx-draw hbx-hero" data-tall="" dir="ltr">
        {failed && <p className="hbx-draw__none">{t.no3d}</p>}
        <canvas ref={canvas} {...turning} />
        <svg ref={dims} className="hbx-draw__dims" aria-hidden="true">
          <defs>
            <marker id="hbx-tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0 1.6 L10 5 L0 8.4 Z" />
            </marker>
          </defs>
          <line data-l="low" />
          <line data-l="high" />
          <line data-l="main" markerStart="url(#hbx-tip)" />
          <line data-l="pull" />
          <line data-l="pull2" />
        </svg>
        <span ref={pull} className="hbx-draw__label" dir={t.dir}>
          {t.pull}
          <br />
          <b /> {t.n}
        </span>
        <div ref={grip} className="hbx-draw__grip" role="slider" tabIndex={0} aria-label={t.lift} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={LIFT} onKeyDown={key} {...lifting} />
        <span ref={knob} className="hbx-draw__knob" {...lifting}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />
          </svg>
          <span dir={t.dir}>
            <b /> {t.mm}
          </span>
        </span>
      </div>
      <div className="hbx-ctl" data-roll="">
        <Pick label={t.rig} value={rig} options={[['cascade', t.cascade], ['continuous', t.continuous]]} onPick={pickRig} />
        <p key={rig} className="hbx-ctl__line">
          {rig === 'cascade' ? t.cascadeLine : t.continuousLine}
        </p>
        <p className="hbx-ctl__note">
          {t.dragLift} {t.liftNote}
        </p>
      </div>
    </>
  )
}

// ---------- Gearbox ----------

const SLOWEST = moveAt(12, true).length * 2 // ms
const STRONGEST = pushAt(12)

function GearHero({ t, ready }: HeroProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const clock = useRef<HTMLElement>(null)
  const [ratio, setRatio] = useState(8)
  const s = useRef({ ratio: 8, x: 8, v: 0, far: 0, path: null as number[] | null, at: 0, out: false, shown: false })

  const run = () => {
    const st = s.current
    st.out = !st.out
    st.path = moveAt(st.ratio, st.out)
    st.at = 0
    handle.wake()
  }
  const { failed, handle, turning } = useDrawing(
    canvas,
    (scene) => {
      const model = gearbox(scene)
      const st = s.current
      return {
        high: 460,
        wide: 1080,
        middle: 65,
        reach: 620,
        yaw: 0.46,
        pitch: 0.3,
        step: (dt, time, still) => {
          if (!st.shown && time > READY + 0.6) {
            st.shown = true
            st.out = true
            st.path = moveAt(st.ratio, true)
            st.at = 0
          }
          if (still) st.x = st.ratio
          else spring(st, st.ratio, 260, dt)
          if (st.path) {
            st.at += dt * 1000
            const total = (st.path.length - 1) * 2
            const i = Math.min(st.path.length - 1, Math.floor(st.at / 2))
            st.far = st.out ? st.path[i] : TRAVEL - st.path[i]
            if (clock.current) clock.current.textContent = (Math.min(st.at, total) / 1000).toFixed(2)
            if (st.at >= total || still) {
              st.far = st.out ? TRAVEL : 0
              st.path = null
              if (clock.current) clock.current.textContent = (total / 1000).toFixed(2)
            }
          }
          model.pose(st.ratio, st.far, st.x)
          return { belts: [], busy: !!st.path || st.v !== 0 || !st.shown }
        },
      }
    },
    { ready },
  )

  const pick = (r: number) => {
    setRatio(r)
    const st = s.current
    st.ratio = r
    st.shown = true
    if (st.path) {
      st.path = null
      st.far = st.out ? TRAVEL : 0
    }
    if (clock.current) clock.current.textContent = (((moveAt(r, true).length - 1) * 2) / 1000).toFixed(2)
    handle.wake()
  }
  const time = (moveAt(ratio, true).length - 1) * 2
  const push = pushAt(ratio)
  return (
    <>
      <div className="hbx-draw hbx-hero" dir="ltr">
        {failed && <p className="hbx-draw__none">{t.no3d}</p>}
        <canvas ref={canvas} {...turning} />
      </div>
      <div className="hbx-ctl" data-roll="">
        <Slide label={t.ratio} value={ratio} min={4} max={12} step={0.5} shown={`${ratio}:1`} onChange={pick} />
        <div className="hbx-meters">
          <span>{t.time}</span>
          <i style={{ ['--to' as string]: time / SLOWEST }} />
          <span dir={t.dir}>
            <b ref={clock}>{(time / 1000).toFixed(2)}</b> {t.s}
          </span>
          <span>{t.push}</span>
          <i style={{ ['--to' as string]: push / STRONGEST }} />
          <span dir={t.dir}>
            <b>{Math.round(push)}</b> {t.n}
          </span>
        </div>
        <button type="button" className="hbx-run" onClick={run}>
          {t.run}
        </button>
        <p className="hbx-ctl__note">{t.runNote}</p>
      </div>
    </>
  )
}

// ---------- Belt ----------

const LEVEL = 0.2
/** Adds up the bend, the skipping and the falling arm. Shared by the article and its card. */
function skipping(load: () => number, both: () => boolean, onSkip: (n: number) => void) {
  const bend = { x: 0, v: 0 }
  const arm = { x: LEVEL, v: 0 }
  const plates = { x: load(), v: 0 }
  const guard = { x: both() ? 1 : 0, v: 0 }
  let [want, wait, count] = [LEVEL, 0, 0]
  return (dt: number, moving: boolean, still: boolean) => {
    const kg = load()
    const free = !both()
    const over = moving && free && kg > 4
    if (over && want > -1.02) {
      wait += dt * (0.4 + (kg - 4) * 0.45)
      if (wait > 0.8) {
        wait = 0
        want -= TOOTH
        onSkip(++count)
        bend.v += 90
      }
    } else if (!over && want !== LEVEL) {
      want = LEVEL
      count = wait = 0
      onSkip(0)
    }
    const lean = free && moving ? kg * 2 : 0
    const rest = want - (free && moving ? kg * 0.008 : 0)
    if (still) for (const [q, x] of [[bend, lean], [arm, rest], [plates, kg], [guard, free ? 0 : 1]] as const) Object.assign(q, { x, v: 0 })
    else {
      spring(bend, lean, 420, dt)
      spring(arm, rest, over ? 700 : 60, dt)
      spring(plates, kg, 160, dt)
      spring(guard, free ? 0 : 1, 110, dt)
    }
    return { bend: bend.x, angle: arm.x, turn: (arm.x - want) * 2.4, plates: plates.x, both: guard.x, busy: (over && want > -1.02) || [bend, arm, plates, guard].some((q) => q.v !== 0) }
  }
}

function BeltHero({ t, ready }: HeroProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [load, setLoad] = useState(3)
  const [held, setHeld] = useState<'one' | 'both'>('one')
  const [skips, setSkips] = useState(0)
  const s = useRef({ load: 3, both: false })
  const { failed, handle, turning } = useDrawing(
    canvas,
    (scene) => {
      const model = beltdrive(scene)
      const sim = skipping(() => s.current.load, () => s.current.both, setSkips)
      return {
        high: 480,
        wide: 830,
        middle: 10,
        reach: 480,
        yaw: 0.42,
        pitch: 0.2,
        step: (dt, time, still) => {
          const p = sim(dt, time > READY, still)
          return { belts: model.pose(p.bend, p.angle, p.turn, p.plates, p.both), busy: p.busy }
        },
      }
    },
    { ready },
  )
  return (
    <>
      <div className="hbx-draw hbx-hero" dir="ltr">
        {failed && <p className="hbx-draw__none">{t.no3d}</p>}
        <canvas ref={canvas} {...turning} />
        <span className="hbx-skips" dir={t.dir} data-on={skips > 0 || undefined} aria-live="polite">
          {skips > 0 && (
            <>
              <b key={skips}>{skips}</b> {skips === 1 ? t.skipped1 : t.skipped}
            </>
          )}
        </span>
      </div>
      <div className="hbx-ctl" data-roll="">
        <Slide
          label={t.load}
          value={load}
          min={1}
          max={MOST}
          step={1}
          shown={<bdi>{`${load} ${t.kg}`}</bdi>}
          onChange={(v) => {
            setLoad(v)
            s.current.load = v
            handle.wake()
          }}
        />
        <Pick
          label={t.support}
          value={held}
          options={[['one', t.oneSide], ['both', t.bothSides]]}
          onPick={(v) => {
            setHeld(v)
            s.current.both = v === 'both'
            handle.wake()
          }}
        />
        <p key={held} className="hbx-ctl__line">
          {held === 'one' ? t.skipLine : t.holdLine}
        </p>
        <p className="hbx-ctl__note">{t.skipNote}</p>
      </div>
    </>
  )
}

export function Hero({ id, lang, ...p }: HeroProps & { id: DrawingId; lang: Lang }) {
  const spec = SPECS[id]
  if (spec) return <SpecHero spec={spec} lang={lang} {...p} />
  return id === 'elevator' ? <ElevatorHero {...p} /> : id === 'gearbox' ? <GearHero {...p} /> : <BeltHero {...p} />
}

// ---------- Cards ----------

const CARDS: Partial<Record<DrawingId, (scene: Scene) => Model>> = {
  elevator: (scene) => {
    const m = elevator(scene)
    const s = { x: 0, v: 0 }
    let on = false
    return {
      high: 1850,
      wide: 900,
      yaw: -0.56,
      pitch: 0.21,
      play: (v) => (on = v),
      step: (dt, t, still) => {
        const want = t < READY ? 0 : LIFT * (on ? 0.98 : 0.55)
        if (still) s.x = want
        else spring(s, want, on ? 34 : 26, dt)
        const p = partsAt('cascade', clamp(s.x, 0, LIFT))
        return { belts: m.pose('cascade', p.stage, p.car, clamp((t - 2.1) / 1.1, 0, 1)), busy: s.v !== 0 || t < READY }
      },
    }
  },
  gearbox: (scene) => {
    const m = gearbox(scene)
    const s = { x: 0, v: 0 }
    let on = false
    return {
      high: 660,
      wide: 960,
      middle: 70,
      reach: 620,
      yaw: 0.46,
      pitch: 0.3,
      play: (v) => (on = v),
      step: (dt, t, still) => {
        const want = t < READY ? 0 : on ? TRAVEL : 60
        if (still) s.x = want
        else spring(s, want, 40, dt)
        m.pose(8, clamp(s.x, 0, TRAVEL), 8)
        return { belts: [], busy: s.v !== 0 || t < READY }
      },
    }
  },
  belt: (scene) => {
    const m = beltdrive(scene)
    let on = false
    const sim = skipping(() => (on ? 7 : 3), () => false, () => {})
    return {
      high: 600,
      wide: 900,
      middle: 10,
      reach: 480,
      yaw: 0.42,
      pitch: 0.2,
      play: (v) => (on = v),
      step: (dt, t, still) => {
        const p = sim(dt, t > READY, still)
        return { belts: m.pose(p.bend, p.angle, p.turn, p.plates, p.both), busy: p.busy || t < READY }
      },
    }
  },
}

const forCard = (id: DrawingId) => CARDS[id] ?? specCard(SPECS[id]!)

/** How each card's drawing looked when you left, so it's there at once when you come back. */
const kept = new Map<DrawingId, HTMLCanvasElement>()

function useCopy(canvas: RefObject<HTMLCanvasElement | null>, was?: HTMLCanvasElement) {
  useLayoutEffect(() => {
    if (!was?.width || !was.height) return
    const c = canvas.current!
    c.width = was.width
    c.height = was.height
    c.getContext('2d')!.drawImage(was, 0, 0)
  }, [canvas, was])
}

function Drawn({ id, playing, was }: { id: DrawingId; playing: boolean; was?: HTMLCanvasElement }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useCopy(canvas, was)
  const { handle, failed } = useDrawing(canvas, (scene) => forCard(id)(scene), { ready: !!was || reducedMotion(), turns: false })
  useEffect(() => {
    handle.model?.play?.(playing)
    handle.wake()
  }, [playing, handle])
  useEffect(() => {
    const c = canvas.current!
    return () => void kept.set(id, c)
  }, [id])
  return <canvas ref={canvas} hidden={failed} aria-hidden="true" />
}

function Kept({ was }: { was: HTMLCanvasElement }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useCopy(canvas, was)
  return <canvas ref={canvas} aria-hidden="true" />
}

/** Built only when you're about to reach it: fifteen at once would hold up the page. */
export function CardDrawing({ id, playing }: { id: DrawingId; playing: boolean }) {
  const box = useRef<HTMLSpanElement>(null)
  const near = useNear(box)
  const [was] = useState(() => (nav.back && nav.moving ? kept.get(id) : undefined))
  return (
    <span ref={box} className="hbx-card__pic">
      {near ? <Drawn id={id} playing={playing} was={was} /> : was && <Kept was={was} />}
    </span>
  )
}
