import { createContext, use, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Lang } from './catalog'
import { WORDS } from './catalog'
import { reducedMotion } from '../lib/motion'
import { supabase } from '../lib/supabase'
import { plain, rich } from './rich'

// The pictures of an article. They're other teams' as well as ours, so they aren't in this repo: they
// sit in the private bucket 'handbook', with an index.json that gives each one's size. A picture that
// isn't in it is left out, and the text reads on without it.

type Sizes = Record<string, { w: number; h: number; url: string }>
const HOURS = 12
let known: Promise<Sizes> | null = null
let until = 0
async function load(): Promise<Sizes> {
  const bucket = supabase.storage.from('handbook')
  const { data: index } = await bucket.download('index.json')
  if (!index) throw new Error('no pictures')
  const size = JSON.parse(await index.text()) as Record<string, { w: number; h: number }>
  const { data: links } = await bucket.createSignedUrls(Object.keys(size), HOURS * 3600)
  if (!links) throw new Error('no links')
  return Object.fromEntries(links.flatMap((l) => (l.path && l.signedUrl ? [[l.path, { ...size[l.path], url: l.signedUrl }]] : [])))
}
/** One request for all their links, kept until they're about to run out. Without them the text still opens. */
const sizes = () => {
  if (!known || Date.now() > until) {
    until = Date.now() + (HOURS - 1) * 3600_000
    known = load().catch(() => {
      known = null
      return {}
    })
  }
  return known
}

const Sizes = createContext<Sizes>({})
export function Pictures({ children }: { children: ReactNode }) {
  const [at, setAt] = useState<Sizes>({})
  useEffect(() => {
    sizes().then(setAt)
  }, [])
  return <Sizes value={at}>{children}</Sizes>
}
/** Settled before the first text shows, so nothing jumps when pictures come in. */
export const picturesReady = sizes

const EASE = 'cubic-bezier(0.25, 1, 0.35, 1)'

function Picture({ file, alt, lang, style }: { file: string; alt: string; lang: Lang; style?: CSSProperties }) {
  const size = use(Sizes)[file]
  const box = useRef<HTMLButtonElement>(null)
  const big = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const el = box.current!
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      el.dataset.seen = ''
      io.disconnect()
    }, { threshold: 0.2 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  // The picture itself grows to the middle of the screen, and goes back to where it was
  const travel = (back: boolean) => {
    const to = big.current!.querySelector('img')!
    const [a, b] = [box.current!.getBoundingClientRect(), to.getBoundingClientRect()]
    const away = { transform: `translate(${a.x + a.width / 2 - b.x - b.width / 2}px, ${a.y + a.height / 2 - b.y - b.height / 2}px) scale(${a.width / b.width})` }
    return to.animate(back ? [{ transform: 'none' }, away] : [away, { transform: 'none' }], { duration: reducedMotion() ? 0 : back ? 280 : 420, easing: EASE, fill: back ? 'forwards' : 'none' })
  }
  useEffect(() => {
    if (!open) return
    const el = big.current!
    el.showModal()
    travel(false)
  }, [open])
  const close = () => {
    big.current!.dataset.going = ''
    travel(true).finished.then(() => setOpen(false))
  }
  const src = size.url
  return (
    <>
      <button ref={box} type="button" className="hbx-pic" data-away={open || undefined} style={{ aspectRatio: `${size.w} / ${size.h}`, ...style }} onClick={() => setOpen(true)}>
        <img src={src} alt={alt} width={size.w} height={size.h} loading="lazy" draggable={false} />
      </button>
      {open && (
        <dialog ref={big} className="hbx-big" aria-label={WORDS[lang].bigger} onClick={close} onCancel={(e) => { e.preventDefault(); close() }}>
          <img src={src} alt={alt} style={{ aspectRatio: `${size.w} / ${size.h}`, width: `min(94vw, ${(86 * size.w) / size.h}dvh, ${size.w * 1.6}px)` }} />
        </dialog>
      )}
    </>
  )
}

type Pic = { file: string; text: string }
/** Splits a run of pictures into rows of about one height, so none is left alone and huge. */
function rows(pics: Pic[], ratio: (p: Pic) => number): Pic[][] {
  let best: Pic[][] = [pics]
  let least = Infinity
  for (let cuts = 0; cuts < 1 << (pics.length - 1); cuts++) {
    const split: Pic[][] = [[pics[0]]]
    pics.slice(1).forEach((p, i) => ((cuts >> i) & 1 ? split.push([p]) : split[split.length - 1].push(p)))
    const off = split.reduce((sum, row) => sum + Math.log(row.reduce((r, p) => r + ratio(p), 0) / 2.9) ** 2 + (pics.length > 1 && row.length === 1 ? 0.15 : 0), 0) / split.length
    if (off < least) [least, best] = [off, split]
  }
  return best
}

/** One picture, or a few of one height next to each other. */
export function Gallery({ pics, lang }: { pics: Pic[]; lang: Lang }) {
  const all = use(Sizes)
  const here = pics.filter((p) => all[p.file])
  if (!here.length) return null
  return (
    <div className="hbx-gallery" data-roll="">
      {rows(here, ({ file }) => all[file].w / all[file].h).map((row) => {
        // As big as its smallest picture allows, or one would stop growing and the others wouldn't
        const most = Math.min(...row.map(({ file }) => all[file].h * 1.25))
        return (
        <div key={row[0].file} className="hbx-gallery__row" data-one={row.length === 1 || undefined}>
          {row.map(({ file, text }) => {
            const { w, h } = all[file]
            return (
              <figure key={file} style={{ ['--ratio' as string]: w / h, ['--most' as string]: `${Math.round((most * w) / h)}px` }}>
                <Picture file={file} alt={plain(text)} lang={lang} />
                <figcaption>{rich(text)}</figcaption>
              </figure>
            )
          })}
        </div>
        )
      })}
    </div>
  )
}

/** A picture with its story beside it. */
export function Beside({ file, name, text, lang }: { file: string; name: string; text: string; lang: Lang }) {
  const has = use(Sizes)[file]
  return (
    <article className="hbx-beside" data-roll="" data-pic={!!has || undefined}>
      {has && <Picture file={file} alt={name} lang={lang} />}
      <div>
        <h3>{name}</h3>
        <p>{rich(text)}</p>
      </div>
    </article>
  )
}
