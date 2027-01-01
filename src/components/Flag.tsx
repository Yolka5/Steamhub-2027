import type { Lang } from '../lib/i18n'

// The flags on the language changer, drawn square so a circle can cut them. English has the Union
// Jack, since the globe goes to London for it.

const DRAWN: Record<Lang, React.ReactNode> = {
  en: (
    <>
      <path fill="#012169" d="M0 0h24v24H0z" />
      <path stroke="#fff" strokeWidth="4.6" d="M0 0l24 24M24 0L0 24" />
      <path stroke="#c8102e" strokeWidth="1.6" d="M-.6.6l12 12M23.4-.6l-12 12M24.6 23.4l-12-12M.6 24.6l12-12" />
      <path stroke="#fff" strokeWidth="7.4" d="M12 0v24M0 12h24" />
      <path stroke="#c8102e" strokeWidth="4.4" d="M12 0v24M0 12h24" />
    </>
  ),
  fr: (
    <>
      <path fill="#fff" d="M0 0h24v24H0z" />
      <path fill="#000091" d="M0 0h8v24H0z" />
      <path fill="#e1000f" d="M16 0h8v24h-8z" />
    </>
  ),
  nb: (
    <>
      <path fill="#ba0c2f" d="M0 0h24v24H0z" />
      <path stroke="#fff" strokeWidth="6.4" d="M10 0v24M0 12h24" />
      <path stroke="#00205b" strokeWidth="3.2" d="M10 0v24M0 12h24" />
    </>
  ),
  ru: (
    <>
      <path fill="#fff" d="M0 0h24v8H0z" />
      <path fill="#0039a6" d="M0 8h24v8H0z" />
      <path fill="#d52b1e" d="M0 16h24v8H0z" />
    </>
  ),
  he: (
    <>
      <path fill="#fff" d="M0 0h24v24H0z" />
      <path stroke="#0038b8" strokeWidth="2.8" d="M0 4.6h24M0 19.4h24" />
      <path stroke="#0038b8" strokeWidth="1.15" strokeLinejoin="miter" d="M12 7.6l3.8 6.6H8.2zM12 16.4l3.8-6.6H8.2z" />
    </>
  ),
}

export function Flag({ lang }: { lang: Lang }) {
  return (
    <svg className="flag" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {DRAWN[lang]}
    </svg>
  )
}
