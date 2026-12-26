import { useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { reducedMotion } from '../lib/motion'
import { HEBREW, WORDS, type Lang } from './catalog'

const KEY = 'handbook-lang'
const first = (): Lang => {
  if (!HEBREW) return 'en'
  try {
    const was = localStorage.getItem(KEY)
    if (was === 'en' || was === 'he') return was
  } catch {
    /* private mode */
  }
  return document.documentElement.lang === 'he' ? 'he' : 'en'
}

/**
 * The Handbook's own language. Switching rolls every line on the screen over to the other one, the
 * page turns around, and the drawing slides across to its new side without stopping.
 */
export function useLang(root: RefObject<HTMLElement | null>) {
  const [lang, setLang] = useState<Lang>(first)
  const busy = useRef(false)

  const flip = async () => {
    if (busy.current) return
    const next: Lang = lang === 'en' ? 'he' : 'en'
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* this visit only */
    }
    const box = root.current
    if (!box || reducedMotion()) return setLang(next)
    busy.current = true
    // The place you were reading stays where it was
    const text = [...box.querySelectorAll<HTMLElement>('.hbx-text > *')]
    const at = text.findIndex((e) => e.getBoundingClientRect().bottom > 90)
    const was = scrollY > 200 && at >= 0 ? text[at].getBoundingClientRect().top : null
    const lines = () => [...box.querySelectorAll<HTMLElement>('[data-roll]')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.bottom > 0 && r.top < innerHeight && r.height
    })
    const old = lines().map((e, i) => e.animate({ transform: ['perspective(900px) rotateX(0deg)', 'perspective(900px) rotateX(82deg)'], opacity: [1, 0] }, { duration: 200, delay: i * 20, easing: 'cubic-bezier(0.5, 0, 0.9, 0.4)', fill: 'forwards' }))
    await Promise.all(old.map((a) => a.finished))
    const things = [...box.querySelectorAll<HTMLElement>('[data-slide]')]
    const from = things.map((e) => e.getBoundingClientRect())
    flushSync(() => setLang(next))
    old.forEach((a) => a.cancel())
    if (was !== null) scrollBy({ top: box.querySelectorAll('.hbx-text > *')[at].getBoundingClientRect().top - was, behavior: 'instant' })
    things.forEach((e, i) => {
      const r = e.getBoundingClientRect()
      const [dx, dy] = [from[i].left - r.left, was === null ? from[i].top - r.top : 0]
      if (Math.abs(dx) + Math.abs(dy) > 1) e.animate({ transform: [`translate(${dx}px, ${dy}px)`, 'none'] }, { duration: 720, easing: 'cubic-bezier(0.3, 0.9, 0.2, 1)' })
    })
    lines().forEach((e, i) => e.animate({ transform: ['perspective(900px) rotateX(-82deg)', 'perspective(900px) rotateX(0deg)'], opacity: [0, 1] }, { duration: 460, delay: 40 + i * 26, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)', fill: 'backwards' }))
    busy.current = false
  }
  return { lang, t: WORDS[lang], flip }
}
