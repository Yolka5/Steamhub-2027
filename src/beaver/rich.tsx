// A note with a shape: "# " makes a title, "- " and "1. " lists, **bold**. It's kept as it's typed and only
// shown this way, so a note without any of it looks as it always did. Claude writes notes like this, and
// supabase/functions/mcp/layout.ts works out their size by the same rules: change both together.
import { Fragment, type ReactNode } from 'react'

const SHAPED = /^(#{1,3}|[-*•]|\d{1,3}[.)])\s+\S|\*\*\S/m
const bold = (text: string): ReactNode => text.split(/\*\*(\S(?:.*?\S)?)\*\*/g).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : <Fragment key={i}>{t}</Fragment>))

export function Rich({ text }: { text: string }) {
  if (!SHAPED.test(text)) return <p dir="auto">{text}</p>
  return (
    <div className="bb-rich">
      {text.split('\n').map((l, i) => {
        const m = /^\s*(#{1,3}|[-*•]|\d{1,3}[.)])\s+(\S.*)$/.exec(l)
        if (!m) return l.trim() ? <p key={i} dir="auto">{bold(l)}</p> : <div key={i} className="bb-gap" />
        if (m[1][0] === '#') return <h3 key={i} dir="auto">{bold(m[2])}</h3>
        return <p key={i} dir="auto" className="bb-item"><span>{/\d/.test(m[1]) ? m[1] : '•'}</span>{bold(m[2])}</p>
      })}
    </div>
  )
}
