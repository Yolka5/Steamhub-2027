import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '../../lib/auth'
import { currentLang } from '../../lib/i18n'
import { loadPack, type Done, type Facts, type Plan, type RobotPlan } from '../../lib/wiring'
import type { Lesson } from './data'

// The planner (public/planner) in a frame. Both ends talk through one object on the iframe: host.js reads it.

interface Inside {
  theme: (dark: boolean) => void
  flush: () => void
  show: (hash: string) => void
}
type FrameEl = HTMLIFrameElement & { host?: Record<string, unknown> }
const isDark = () => document.documentElement.dataset.theme === 'dark'

interface Props {
  /** A robot's plan to work on, or a lesson. */
  plan?: RobotPlan
  lesson?: Lesson
  flat?: boolean
  student?: boolean
  done?: Done
  onProgress?: (k: '2d' | '3d', d: Record<string, number>) => void
  onExit?: () => void
}

export function PlannerFrame({ plan, lesson, flat = false, student = false, done, onProgress, onExit }: Props) {
  const ref = useRef<FrameEl>(null)
  const { name } = useAuth()
  const [up, setUp] = useState(false)
  const [wrong, setWrong] = useState<'load' | 'cad' | null>(null)
  const [again, setAgain] = useState(0)
  const calls = useRef({ onProgress, onExit })
  calls.current = { onProgress, onExit }
  const inside = () => (ref.current?.contentWindow as (Window & { __host?: Inside }) | null)?.__host

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setUp(false)
    setWrong(null)
    el.host = {
      mode: lesson ? 'learn' : 'robot',
      dark: isDark(),
      lang: currentLang() === 'he' ? 'he' : 'en',
      name: name ?? '',
      plan: plan?.plan ?? null,
      hasCad: !!plan?.hasCad,
      done,
      lesson: lesson && { kind: lesson.kind, n: lesson.n },
      student,
      // The planner changes the shapes it's given, so it gets its own copy
      pack: async () => {
        const p = await loadPack()
        return { ...p, shapes: p.shapes.slice(0) }
      },
      cad: (say: (v: number) => void) => plan?.readCad(say) ?? Promise.resolve(null),
      keepCad: (bytes: Promise<Uint8Array> | null, cadName: string) => plan?.setCad(bytes, cadName),
      save: (p: Plan, facts: Facts | null) => plan?.save(p, facts),
      progress: (k: '2d' | '3d', d: Record<string, number>) => calls.current.onProgress?.(k, d),
      exit: () => calls.current.onExit?.(),
      ready: () => setUp(true),
      fail: (what: 'load' | 'cad') => setWrong(what),
    }
    el.src = `/planner/frame.html${lesson ? (lesson.kind === '3d' ? '#lessons' : '#lesson-2d') : flat ? '#diagram' : '#planner'}`
    return () => inside()?.flush()
    // A new plan, lesson or language is a new key outside; the rest only matters when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again])

  useEffect(() => {
    const o = new MutationObserver(() => inside()?.theme(isDark()))
    o.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => o.disconnect()
  }, [])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    else inside()?.show(flat ? '#diagram' : '#planner')
  }, [flat])

  return (
    <div className="el-frame">
      <iframe ref={ref} title={lesson ? 'Lesson' : 'Wiring planner'} allow="clipboard-write" />
      {!up && !wrong && (
        <p className="el-frame__wait" role="status">
          {lesson ? 'Opening the lesson' : 'Opening the planner'}
        </p>
      )}
      {wrong && (
        <div className="el-frame__wrong" role="alert">
          <p className="strong">{wrong === 'cad' ? "Couldn't load the robot's CAD" : "Couldn't open the planner"}</p>
          <p className="soft">{wrong === 'cad' ? 'The plan is safe. Check the connection and try again.' : 'Check the connection and try again. It needs a computer or phone that can show 3D.'}</p>
          <button type="button" className="q-btn q-btn--main" onClick={() => setAgain((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
    </div>
  )
}
