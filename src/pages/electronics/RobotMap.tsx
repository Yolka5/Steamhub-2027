import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CableKind, Facts } from '../../lib/wiring'
import { usePics } from '../../lib/wiring'

type Map = NonNullable<Facts['map']>
type Box = [number, number, number, number]

const colour = (kind: CableKind, pole: string | null) => (pole === '-' ? 'var(--el-neg)' : `var(--el-${kind === 'main' || kind === 'power' || kind === 'phase' ? 'red' : kind === 'can4' ? 'can' : kind})`)
const thick = (kind: CableKind) => (kind === 'main' ? 11 : kind === 'power' || kind === 'phase' ? 8 : 6)

/** Two lines at most, cut where the words allow. */
function lines(name: string, width: number) {
  const max = Math.max(8, Math.floor(width / 12.5))
  if (name.length <= max) return [name]
  const words = name.split(' ')
  let a = ''
  while (words.length && (a + ' ' + words[0]).trim().length <= max) a = `${a} ${words.shift()}`.trim()
  if (!a) a = words.shift()!
  const b = words.join(' ')
  return b ? [a, b.length > max ? `${b.slice(0, max - 1)}…` : b] : [a]
}

/**
 * The robot's wiring from the planner's 2D diagram. The frame moves to the parts a question is about
 * and the rest fades, so nobody hunts for them.
 */
export function RobotMap({ map, parts, kinds }: { map: Map; parts: string[]; kinds?: CableKind[] }) {
  const pics = usePics()
  const clip = useId()
  const hot = useMemo(() => new Set(map.c.filter((c) => parts.includes(c[1])).map((c) => c[0])), [map, parts])
  const cables = useMemo(() => new Set(map.w.filter((w) => (!kinds || kinds.includes(w[1])) && (hot.has(w[3]) || hot.has(w[4]))).map((w) => w[0])), [map, hot, kinds])

  /** Parts at the other end of those cables: plain, not outlined. */
  const ends = useMemo(() => new Set(map.w.filter((w) => kinds && cables.has(w[0])).flatMap((w) => [w[3], w[4]])), [map, cables, kinds])

  // What the picture has to show: the parts, and where their cables go when that's what the question is about
  const key = useMemo(() => {
    const near = new Set(hot.size < 4 ? [...hot, ...ends] : hot)
    const b = map.c.filter((c) => near.has(c[0]))
    const all = b.length ? b : map.c
    const pad = 60
    const x0 = Math.min(...all.map((c) => c[3])) - pad
    const y0 = Math.min(...all.map((c) => c[4])) - pad
    return [x0, y0, Math.max(...all.map((c) => c[3] + c[5])) + pad - x0, Math.max(...all.map((c) => c[4] + c[6])) + pad - y0].join()
  }, [map, hot, ends])
  const [box, setBox] = useState<Box>(() => key.split(',').map(Number) as Box)
  const now = useRef(box)
  useEffect(() => {
    const from = now.current
    const to = key.split(',').map(Number)
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now()
    let id = 0
    const step = (t: number) => {
      const k = still ? 1 : Math.min(1, (t - t0) / 420)
      const e = 1 - (1 - k) ** 4
      now.current = from.map((v, i) => v + (to[i] - v) * e) as Box
      setBox(now.current)
      if (k < 1) id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [key])

  return (
    <svg className="el-map" viewBox={box.join(' ')} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Where it is on your robot">
      {[...map.w]
        .sort((a, b) => Number(cables.has(a[0])) - Number(cables.has(b[0])))
        .map(([id, kind, pole, , , pts]) => (
          <g key={`${id}${pole}`} className={cables.has(id) ? undefined : 'el-map__dim'}>
            <polyline points={pts.join(' ')} stroke="var(--el-stage)" strokeWidth={thick(kind) + 7} />
            <polyline points={pts.join(' ')} stroke={colour(kind, pole)} strokeWidth={thick(kind)} />
            {(kind === 'can' || kind === 'can4') && <polyline points={pts.join(' ')} stroke="#2f9b57" strokeWidth={thick(kind)} strokeDasharray="12 14" />}
          </g>
        ))}
      {map.c.map(([id, t, name, x, y, w, h], i) => {
        const text = lines(name, w)
        const room = h - 18 - text.length * 24
        return (
          <g key={id} className={hot.has(id) ? 'el-map__hot' : ends.has(id) ? undefined : 'el-map__dim'}>
            <clipPath id={`${clip}${i}`}>
              <rect x={x} y={y} width={w} height={h} rx="16" />
            </clipPath>
            <rect x={x} y={y} width={w} height={h} rx="16" className="el-map__box" />
            {pics[t] && room > 24 && <image href={pics[t]} x={x + 8} y={y + 8} width={w - 16} height={room} clipPath={`url(#${clip}${i})`} />}
            {text.map((l, n) => (
              <text key={l + n} x={x + w / 2} y={y + h - 14 - (text.length - 1 - n) * 24} textAnchor="middle">
                {l}
              </text>
            ))}
          </g>
        )
      })}
    </svg>
  )
}
