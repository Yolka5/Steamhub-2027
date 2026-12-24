import { useEffect, useRef, useState } from 'react'
import { partThumb } from '../lib/thumb'
import { reducedMotion } from '../lib/motion'
import { drawSolid, fitScale, restTurn, tintOf, turned } from '../lib/solid/draw'
import { loadSolid } from '../lib/solid/load'
import { savesData, solidPicture } from '../lib/solid/pictures'
import { Icon } from './Icon'
import { openSolid, type OpenPart } from './Solid'

/**
 * A small 3D picture of the part, made when the row scrolls into view (a line drawing stands in
 * until then). A mouse over it turns the part; a tap opens it big. `still`: only the picture, for
 * rows where a tap already means something else, like ticking the part.
 */
export function PartThumb({ part, still = false }: { part: OpenPart; still?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [svg, setSvg] = useState<string | null>(null)
  const [pic, setPic] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [spin, setSpin] = useState(false)
  const path = part.geometry_path

  useEffect(() => {
    const el = ref.current
    if (!el || !path) return
    let stop = false
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        partThumb(path, part.name).then((s) => {
          if (stop) return
          if (s) setSvg(s)
          else setFailed(true)
        })
        if (!savesData())
          solidPicture({ geometry_path: path, material: part.material, machine: part.machine }).then(
            (u) => !stop && setPic(u),
            () => {}, // the line picture stays
          )
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => {
      stop = true
      io.disconnect()
    }
  }, [path, part.name, part.material, part.machine])

  if (!path || (failed && !pic))
    return (
      <span className="thumb thumb--empty" title={part.machine === 'Bought' ? 'Bought part' : failed ? "The picture didn't load" : 'No picture yet'}>
        <Icon name={part.machine === 'Bought' ? 'stock' : 'gear'} size={18} />
      </span>
    )
  return (
    <span
      ref={ref}
      className={`thumb${pic || svg ? '' : ' thumb--loading'}${pic ? ' thumb--solid' : ''}${still ? '' : ' thumb--open'}`}
      onClick={
        still
          ? undefined
          : (e) => {
              // Inside a row that is a link: the picture opens the part in 3D, the rest of the row the page
              e.preventDefault()
              e.stopPropagation()
              openSolid(part)
            }
      }
      onPointerEnter={(e) => e.pointerType === 'mouse' && pic && !reducedMotion() && setSpin(true)}
      onPointerLeave={() => setSpin(false)}
    >
      {pic ? <img src={pic} alt="" draggable={false} /> : svg && <span className="thumb__line" dangerouslySetInnerHTML={{ __html: svg }} />}
      {spin && <Spin part={part} />}
    </span>
  )
}

/** The part turning over its picture, for as long as the mouse is on it. */
function Spin({ part }: { part: OpenPart }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0
    let stop = false
    loadSolid(part.geometry_path!).then((mesh) => {
      const c = ref.current
      if (stop || !c) return
      c.width = c.height = Math.round(c.clientWidth * Math.min(devicePixelRatio || 1, 2))
      const [tint, shine] = tintOf(part.material ?? '', part.machine ?? '')
      const rest = restTurn(mesh)
      const full = fitScale(mesh, rest, c.width, c.height, 0.94)
      const from = performance.now()
      const step = (now: number) => {
        const t = (now - from) / 1000
        // Starts from the picture's own angle and gathers speed
        const turn = turned(rest, t < 0.5 ? t * t * 1.4 : 0.35 + (t - 0.5) * 1.4, 0)
        drawSolid(c, mesh, { turn, scale: Math.min(full, fitScale(mesh, turn, c.width, c.height, 0.94)), tint, shine })
        c.dataset.on = ''
        raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }, () => {})
    return () => {
      stop = true
      cancelAnimationFrame(raf)
    }
  }, [part.geometry_path, part.material, part.machine])
  return <canvas ref={ref} className="thumb__spin" />
}
