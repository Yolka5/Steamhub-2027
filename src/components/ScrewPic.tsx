import { useEffect, useMemo, useRef, useState } from 'react'
import { drawSolid, fitScale, restTurn, tintOf } from '../lib/solid/draw'
import { screwSolid } from '../lib/solid/screwSolid'
import { Icon } from './Icon'
import { openSolid } from './Solid'

/** A screw in 3D, small, for a list. A tap opens it big, to turn it and see its head. */
export function ScrewPic({ name, line }: { name: string; line: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const make = useMemo(() => screwSolid(name), [name])

  useEffect(() => {
    const c = canvas.current
    if (!c || !make) return
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return
        io.disconnect()
        const d = Math.min(devicePixelRatio || 1, 2)
        c.width = Math.round(c.clientWidth * d)
        c.height = Math.round(c.clientHeight * d)
        const mesh = make()
        const turn = restTurn(mesh)
        const [tint, shine] = tintOf()
        if (!drawSolid(c, mesh, { turn, scale: fitScale(mesh, turn, c.width, c.height, 0.9), tint, shine })) setFailed(true)
      },
      { rootMargin: '200px' },
    )
    io.observe(c)
    return () => io.disconnect()
  }, [make])

  if (!make || failed)
    return (
      <span className="thumb thumb--empty screw-pic" title="No picture: the name doesn't say its size">
        <Icon name="gear" size={18} />
      </span>
    )
  return (
    <button
      type="button"
      className="thumb thumb--open screw-pic"
      aria-label={`${name} in 3D`}
      onClick={() => openSolid({ geometry_path: null, make, id: `screw:${name}`, name, line, note: 'Built from the sizes in its name. Small details can differ.' })}
    >
      <canvas ref={canvas} />
    </button>
  )
}
