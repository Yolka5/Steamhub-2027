import { useEffect, useRef, useState } from 'react'
import { partThumb } from '../lib/thumb'
import { Icon } from './Icon'
import { openSolid, type OpenPart } from './Solid'

/**
 * A small line picture of the part, built when the row scrolls into view. A tap opens the part big
 * in 3D. `still`: only the picture, for rows where a tap already means something else.
 */
export function PartThumb({ part, still = false }: { part: OpenPart; still?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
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
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => {
      stop = true
      io.disconnect()
    }
  }, [path, part.name])

  if (!path || failed)
    return (
      <span className="thumb thumb--empty" title={part.machine === 'Bought' ? 'Bought part' : failed ? "The picture didn't load" : 'No picture yet'}>
        <Icon name={part.machine === 'Bought' ? 'stock' : 'gear'} size={18} />
      </span>
    )
  // Inside a row that is a link: the picture opens the part in 3D, the rest of the row its page
  const open = still
    ? undefined
    : (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        openSolid(part)
      }
  const cls = `thumb${still ? '' : ' thumb--open'}`
  return svg ? <span ref={ref} className={cls} onClick={open} dangerouslySetInnerHTML={{ __html: svg }} /> : <span ref={ref} className={`${cls} thumb--loading`} onClick={open} />
}
